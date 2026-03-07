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

/**
 * Compile all parts in a parsed assembly sequentially.
 * Returns the compiled ViewerAssemblyPart array once all parts are done.
 */
export function useAssemblyCompiler() {
  const setParts = useAssemblyStore((s) => s.setParts);
  const compilingRef = useRef(false);

  /**
   * Compile all parts from a parsed assembly definition.
   * Uses a sequential approach: compile each part one at a time,
   * collecting the STL outputs.
   */
  const compileAssembly = useCallback(
    async (parsed: ParsedAssembly): Promise<AssemblyPart[]> => {
      if (compilingRef.current) {
        throw new Error('Assembly compilation already in progress');
      }

      compilingRef.current = true;
      const viewerParts: AssemblyPart[] = [];

      try {
        for (const part of parsed.parts) {
          // Compile each part by creating a fresh worker call
          const stlData = await compilePartCode(part.compileCode);
          if (stlData) {
            viewerParts.push(toViewerPart(part, stlData));
          }
        }

        // Set all compiled parts in the store
        if (viewerParts.length > 0) {
          setParts(viewerParts);
        }

        return viewerParts;
      } finally {
        compilingRef.current = false;
      }
    },
    [setParts],
  );

  return { compileAssembly, isCompiling: compilingRef.current };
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
      worker.terminate();
      resolve(null);
    }, 30000); // 30s timeout per part

    worker.addEventListener('message', (event) => {
      const { type, err, data } = event.data;

      if (type === 'PREVIEW' || type === 'EXPORT') {
        clearTimeout(timeout);
        worker.terminate();

        if (err || !data?.output) {
          console.warn(`[AssemblyCompiler] Part compilation failed:`, err?.message);
          resolve(null);
        } else {
          resolve(data.output as ArrayBuffer);
        }
      }
    });

    worker.addEventListener('error', () => {
      clearTimeout(timeout);
      worker.terminate();
      resolve(null);
    });

    worker.postMessage({
      type: 'PREVIEW',
      data: {
        code,
        params: [],
        fileType: 'stl',
      },
    });
  });
}
