import { useState, useCallback, useRef, useEffect } from 'react';
import { WorkerMessage, WorkerMessageType } from '@/worker/types';
import OpenSCADError from '@/lib/OpenSCADError';

// Type for pending request resolvers
type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

export function useOpenSCAD() {
  const [isCompiling, setIsCompiling] = useState(false);
  const [error, setError] = useState<OpenSCADError | Error | undefined>();
  const [isError, setIsError] = useState(false);
  const [output, setOutput] = useState<Blob | undefined>();
  const workerRef = useRef<Worker | null>(null);
  // Track files written to the worker filesystem
  const writtenFilesRef = useRef<Set<string>>(new Set());
  // Track pending requests waiting for worker responses
  const pendingRequestsRef = useRef<Map<string, PendingRequest>>(new Map());
  // Track whether we're currently doing a safeMode retry (to avoid infinite loops)
  const retryingRef = useRef(false);
  // Track the last code compiled so we can retry on WASM crash
  const lastCodeRef = useRef<string>('');
  // Track whether a compilation is in-flight (ref for sync access in callbacks)
  const compilingRef = useRef(false);
  // Queue pending code so rapid calls always compile the latest
  const pendingCodeRef = useRef<string | null>(null);

  const createWorker = useCallback(() => {
    return new Worker(
      new URL('../worker/worker.ts', import.meta.url),
      { type: 'module' },
    );
  }, []);

  const getWorker = useCallback(() => {
    if (!workerRef.current) {
      workerRef.current = createWorker();
    }
    return workerRef.current;
  }, [createWorker]);

  /**
   * Terminate the current worker and create a fresh one.
   * This is necessary after WASM crashes (function signature mismatch)
   * because the WASM module state is corrupted and cannot be recovered
   * by simply creating a new Emscripten instance within the same worker.
   */
  const resetWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    writtenFilesRef.current.clear();
    pendingRequestsRef.current.forEach((pending) => {
      pending.reject(new Error('Worker reset'));
    });
    pendingRequestsRef.current.clear();
  }, []);

  const eventHandler = useCallback((event: MessageEvent) => {
    const { id, type, err } = event.data;

    console.log('[useOpenSCAD] Worker message received:', { type, hasError: !!err, hasId: !!id });

    // Check if this is a response to a pending request (fs operations)
    if (id && pendingRequestsRef.current.has(id)) {
      const pending = pendingRequestsRef.current.get(id)!;
      pendingRequestsRef.current.delete(id);

      if (err) {
        pending.reject(new Error(err.message || 'Worker operation failed'));
      } else {
        pending.resolve(event.data.data);
      }
      return;
    }

    // Handle preview/export responses (state-based)
    if (
      type === WorkerMessageType.PREVIEW ||
      type === WorkerMessageType.EXPORT
    ) {
      if (err) {
        const errMsg = err.message || '';
        const stdErr: string[] = err.stdErr || [];
        const stdErrJoined = stdErr.join(' ');

        // Detect errors that can be fixed by retrying without experimental features:
        // 1. WASM crash (function signature mismatch / RuntimeError) — corrupted module
        // 2. Manifold errors — geometry that works with CGAL but not manifold engine
        // 3. Non-manifold mesh — text() and certain operations produce non-manifold geometry
        const isWasmCrash = errMsg.includes('function signature mismatch') || errMsg.includes('RuntimeError');
        const isManifoldError = stdErrJoined.includes('[manifold]') ||
          stdErrJoined.includes('NotManifold') ||
          stdErrJoined.includes('not closed');

        if (
          !retryingRef.current &&
          lastCodeRef.current &&
          (isWasmCrash || isManifoldError)
        ) {
          console.warn(`[useOpenSCAD] ${isWasmCrash ? 'WASM crash' : 'Manifold error'} detected, retrying in safe mode...`);
          retryingRef.current = true;

          if (isWasmCrash) {
            // WASM crash corrupts the worker — need a fresh one
            resetWorker();
            const freshWorker = createWorker();
            workerRef.current = freshWorker;
            freshWorker.addEventListener('message', eventHandler);
          }

          // Retry with safeMode flag (strips manifold/fast-csg/roof)
          const worker = isWasmCrash ? workerRef.current! : getWorker();
          const retryMessage: WorkerMessage = {
            type: WorkerMessageType.PREVIEW,
            data: {
              code: lastCodeRef.current,
              params: [],
              fileType: 'stl',
              safeMode: true,
            },
          };

          console.log('[useOpenSCAD] Sending safe-mode retry to worker');
          worker.postMessage(retryMessage);
          return; // Don't set error/output yet — wait for retry result
        }

        // If we're here, either the retry also failed or it's a non-retryable error
        retryingRef.current = false;
        console.error('[useOpenSCAD] Worker error:', err);
        if (stdErr.length > 0) {
          console.error('[useOpenSCAD] OpenSCAD stderr:', stdErr);
        }
        setError(err);
        setIsError(true);
        setOutput(undefined);
      } else if (event.data.data?.output) {
        retryingRef.current = false;
        console.log('[useOpenSCAD] Worker output received, size:', event.data.data.output.byteLength, 'bytes');
        const blob = new Blob([event.data.data.output], {
          type:
            event.data.data.fileType === 'stl' ? 'model/stl' : 'image/svg+xml',
        });
        console.log('[useOpenSCAD] Created blob, size:', blob.size);
        setOutput(blob);
      } else {
        retryingRef.current = false;
        console.warn('[useOpenSCAD] Worker response has no output!');
        setError(new Error('OpenSCAD compilation produced no output. The code may be invalid.'));
        setIsError(true);
      }
      compilingRef.current = false;
      setIsCompiling(false);
    }
  }, [resetWorker, createWorker]);

  useEffect(() => {
    const worker = getWorker();
    worker.addEventListener('message', eventHandler);

    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
      writtenFilesRef.current.clear();
      // Reject any pending requests on cleanup
      pendingRequestsRef.current.forEach((pending) => {
        pending.reject(new Error('Worker terminated'));
      });
      pendingRequestsRef.current.clear();
    };
  }, [eventHandler, getWorker]);

  // Write a file to the OpenSCAD worker filesystem
  // Returns a promise that resolves when the worker confirms the write
  const writeFile = useCallback(
    async (path: string, content: Blob | File): Promise<void> => {
      const worker = getWorker();

      // Get the ArrayBuffer (this creates a copy)
      const arrayBuffer = await content.arrayBuffer();

      // Generate unique ID for this request
      const requestId = `fs-write-${Date.now()}-${Math.random().toString(36).slice(2)}`;

      // Create promise that will resolve when worker responds
      const responsePromise = new Promise<void>((resolve, reject) => {
        pendingRequestsRef.current.set(requestId, {
          resolve: () => resolve(),
          reject,
        });
      });

      const message: WorkerMessage & { id: string } = {
        id: requestId,
        type: WorkerMessageType.FS_WRITE,
        data: {
          path,
          content: arrayBuffer,
          type: content.type,
        },
      };

      // Transfer the ArrayBuffer to the worker (zero-copy transfer)
      worker.postMessage(message, [arrayBuffer]);

      // Wait for worker to confirm the write
      await responsePromise;
      writtenFilesRef.current.add(path);
    },
    [getWorker],
  );

  // Remove a file from the worker filesystem
  const unlinkFile = useCallback(
    (path: string): void => {
      const worker = getWorker();

      const message: WorkerMessage = {
        type: WorkerMessageType.FS_UNLINK,
        data: { path },
      };

      worker.postMessage(message);
      writtenFilesRef.current.delete(path);
    },
    [getWorker],
  );

  // Check if a file has been written to the worker
  const hasFile = useCallback((path: string): boolean => {
    return writtenFilesRef.current.has(path);
  }, []);

  const doCompile = useCallback(
    (code: string) => {
      compilingRef.current = true;
      setIsCompiling(true);
      setError(undefined);
      setIsError(false);
      retryingRef.current = false;
      lastCodeRef.current = code;

      const worker = getWorker();
      const message: WorkerMessage = {
        type: WorkerMessageType.PREVIEW,
        data: {
          code,
          params: [],
          fileType: 'stl',
        },
      };
      worker.postMessage(message);
    },
    [getWorker],
  );

  // When compilation finishes, check for pending code
  const prevOutputRef = useRef(output);
  useEffect(() => {
    if (output !== prevOutputRef.current) {
      prevOutputRef.current = output;
      // Compilation just finished — check if there's queued code
      if (pendingCodeRef.current && !compilingRef.current) {
        const code = pendingCodeRef.current;
        pendingCodeRef.current = null;
        doCompile(code);
      }
    }
  }, [output, doCompile]);

  // Also flush pending when isCompiling goes false
  useEffect(() => {
    if (!isCompiling && pendingCodeRef.current) {
      const code = pendingCodeRef.current;
      pendingCodeRef.current = null;
      doCompile(code);
    }
  }, [isCompiling, doCompile]);

  const compileScad = useCallback(
    async (code: string) => {
      if (compilingRef.current) {
        // Queue this code — will be compiled when current one finishes
        pendingCodeRef.current = code;
        return;
      }
      doCompile(code);
    },
    [doCompile],
  );

  return {
    compileScad,
    writeFile,
    unlinkFile,
    hasFile,
    isCompiling,
    output,
    error,
    isError,
  };
}
