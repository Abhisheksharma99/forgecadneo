/**
 * useAssemblyCompiler -- Compiles each assembly part separately via WASM OpenSCAD.
 *
 * Takes a ParsedAssembly and compiles each part's compileCode through OpenSCAD
 * WASM workers. Optimized for the browser:
 * - Identical compileCode is compiled ONCE (repeated module instances like
 *   two pistons or four hinge knuckles share a single compile + STL buffer)
 * - Unique parts compile in PARALLEL through a small worker pool (WASM
 *   instances are memory-heavy, so concurrency is capped)
 *
 * Results are stored in the assembly store as ViewerAssemblyPart objects.
 */
import { useCallback, useRef } from 'react';
import { useAssemblyStore } from '../components/assembly/useAssemblyStore';
import type { ParsedAssembly } from '../lib/assemblyParser';
import { toViewerPart } from '../lib/assemblyParser';
import type { AssemblyPart } from '../types/assembly';
import { WorkerMessageType } from '../worker/types';

/**
 * Compile all parts in a parsed assembly sequentially.
 * Returns the compiled ViewerAssemblyPart array once all parts are done.
 */
export function useAssemblyCompiler() {
  const setParts = useAssemblyStore((s) => s.setParts);
  // Generation counter: if a new compilation starts while one is running,
  // the stale one detects the mismatch and discards its results.
  const generationRef = useRef(0);

  const compileAssembly = useCallback(
    async (parsed: ParsedAssembly): Promise<AssemblyPart[]> => {
      const gen = ++generationRef.current;

      // Dedupe: repeated instances of the same module share one compile
      const uniqueCodes = [...new Set(parsed.parts.map((p) => p.compileCode))];
      const results = new Map<string, ArrayBuffer | null>();

      const concurrency = Math.min(
        3,
        Math.max(1, (navigator.hardwareConcurrency || 4) - 1),
        uniqueCodes.length,
      );

      let nextIndex = 0;
      const workerLoop = async () => {
        while (nextIndex < uniqueCodes.length) {
          const code = uniqueCodes[nextIndex++];
          // Bail out if a newer compilation has started
          if (generationRef.current !== gen) return;
          results.set(code, await compilePartCode(code));
        }
      };
      await Promise.all(Array.from({ length: concurrency }, workerLoop));

      if (generationRef.current !== gen) return [];

      const viewerParts: AssemblyPart[] = [];
      for (let i = 0; i < parsed.parts.length; i++) {
        const part = parsed.parts[i];
        const stlData = results.get(part.compileCode);
        if (stlData) {
          viewerParts.push(toViewerPart(part, stlData));
        } else {
          console.warn(`[AssemblyCompiler] Part ${i + 1}/${parsed.parts.length} "${part.moduleName}" failed to compile`);
        }
      }

      // Only commit to store if this is still the latest compilation
      if (generationRef.current === gen && viewerParts.length > 0) {
        setParts(viewerParts);
      }

      return viewerParts;
    },
    [setParts],
  );

  return { compileAssembly };
}

/**
 * Compile a single part's OpenSCAD code to STL using a dedicated web worker.
 * Returns the STL ArrayBuffer or null on failure.
 */
function compilePartCode(code: string): Promise<ArrayBuffer | null> {
  return new Promise((resolve) => {
    const worker = new Worker(
      new URL('../worker/worker.ts', import.meta.url),
      { type: 'module' },
    );

    const timeout = setTimeout(() => {
      console.warn('[AssemblyCompiler] Part compilation timed out');
      worker.terminate();
      resolve(null);
    }, 60000); // 60s timeout per part (complex assemblies need more time)

    worker.addEventListener('message', (event) => {
      const { type, err, data } = event.data;

      if (type === WorkerMessageType.PREVIEW || type === WorkerMessageType.EXPORT) {
        clearTimeout(timeout);
        worker.terminate();

        if (err || !data?.output) {
          console.warn(`[AssemblyCompiler] Part compilation failed:`, err?.message);
          resolve(null);
        } else {
          // Worker returns Uint8Array; convert to ArrayBuffer for STLLoader
          const output = data.output;
          const buffer = output instanceof Uint8Array ? output.buffer : output;
          resolve(buffer as ArrayBuffer);
        }
      }
    });

    worker.addEventListener('error', () => {
      clearTimeout(timeout);
      worker.terminate();
      resolve(null);
    });

    worker.postMessage({
      type: WorkerMessageType.PREVIEW,
      data: {
        code,
        params: [],
        fileType: 'stl',
      },
    });
  });
}
