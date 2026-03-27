/**
 * useAssemblyCompiler -- Compiles each assembly part separately via WASM OpenSCAD.
 *
 * Takes a ParsedAssembly and sequentially compiles each part's compileCode
 * through the OpenSCAD WASM worker. Results are stored in the assembly store
 * as ViewerAssemblyPart objects ready for the AssemblyViewer.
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
      const viewerParts: AssemblyPart[] = [];

      for (let i = 0; i < parsed.parts.length; i++) {
        const part = parsed.parts[i];
        // Bail out if a newer compilation has started
        if (generationRef.current !== gen) return [];

        const stlData = await compilePartCode(part.compileCode);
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
