import { default as openscad } from '@/vendor/openscad-wasm/openscad.js';
import { ZipReader, BlobReader, Uint8ArrayWriter } from '@zip.js/zip.js';
import type { OpenSCAD } from '@/vendor/openscad-wasm/openscad.d.ts';
import WorkspaceFile from '@/lib/WorkspaceFile';

import {
  FileSystemWorkerMessageData,
  OpenSCADWorkerMessageData,
  OpenSCADWorkerResponseData,
} from './types';
import OpenSCADError from '@/lib/OpenSCADError';
import { libraries } from '@/lib/libraries';

const fontsConf = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
  <dir>/fonts</dir>
  <match target="pattern">
    <edit name="family" mode="append_last">
      <string>Geist</string>
    </edit>
  </match>
  <match target="font">
    <edit name="antialias" mode="assign"><bool>true</bool></edit>
  </match>
</fontconfig>`;

// Credit
// https://github.com/seasick/openscad-web-gui/blob/main/src/worker/openSCAD.ts

let defaultFont: ArrayBuffer;

// ---------------------------------------------------------------------------
// PERF.11 — worker-scoped WASM instance reuse
//
// Root cause of the original fresh-instance-per-compile design:
//   OpenSCAD's C++ main() calls exit(), which Emscripten routes through
//   exitJS() → exitRuntime() → FS.quit().  FS.quit() tears down the
//   filesystem, making the instance unusable for a second compile.
//
// Fix: pass noExitRuntime: true when instantiating the module.  This makes
//   keepRuntimeAlive() return true, so exitRuntime() / FS.quit() are never
//   called.  The ExitStatus throw from quit_() is still caught by callMain's
//   handleException() which returns the numeric exit code as before.
//
// Kill-switch: flip REUSE_WASM_INSTANCE to false to revert to the old
//   fresh-instance-per-compile behaviour instantly.
//
// 2026-07-08: DISABLED after in-browser QA. Reused instances raise WASM traps
//   on subsequent callMain runs ("NeoCad exited with an error" with a bare
//   ExitStatus escaping the boundary): OpenSCAD's global C++ state is not
//   safely re-runnable after main() completes, even with the runtime kept
//   alive. Do NOT re-enable without an in-browser test covering >= 3
//   consecutive compiles including a refinement and a 2D (SVG-fallback) run.
// ---------------------------------------------------------------------------
const REUSE_WASM_INSTANCE = false;

// Proactively rebuild after this many successful compiles to bound heap growth.
// Emscripten heaps grow but never shrink; 20 compiles is a pragmatic ceiling
// before the worker's address space is uncomfortably large.
const MAX_COMPILE_COUNT = 20;

// Worker-scoped cached state (module-level so it survives across class method calls).
let _cachedInstance: OpenSCAD | null = null;
let _compileCount = 0;
// Workspace-file paths currently written into _cachedInstance's FS (for sync on reuse).
let _cachedFsPaths: Set<string> = new Set();

class OpenSCADWrapper {
  log: { stdErr: string[]; stdOut: string[] } = {
    stdErr: [],
    stdOut: [],
  };

  files: WorkspaceFile[] = [];

  async getInstance(): Promise<OpenSCAD> {
    // -----------------------------------------------------------------
    // Reuse path — return cached instance after syncing workspace files.
    // -----------------------------------------------------------------
    if (REUSE_WASM_INSTANCE && _cachedInstance !== null && _compileCount < MAX_COMPILE_COUNT) {
      const instance = _cachedInstance;

      // Remove workspace files that were unlinked since the last compile.
      const currentPaths = new Set(
        this.files.map((f) => f.path).filter(Boolean) as string[],
      );
      for (const p of _cachedFsPaths) {
        if (!currentPaths.has(p)) {
          try { instance.FS.unlink(p); } catch { /* already gone */ }
          _cachedFsPaths.delete(p);
        }
      }

      // Write / overwrite current workspace files into the live FS.
      for (const file of this.files) {
        if (file.path) {
          const parts = file.path.split('/');
          parts.pop();
          const dir = parts.join('/');
          if (dir && !this.fileExists(instance, dir)) {
            this.createDirectoryRecursive(instance, dir);
          }
          const content = await file.arrayBuffer();
          instance.FS.writeFile(file.path, new Int8Array(content));
          _cachedFsPaths.add(file.path);
        }
      }

      return instance;
    }

    // -----------------------------------------------------------------
    // Fresh instance path. noExitRuntime is only set when reuse is on:
    // with fresh-instance-per-compile the normal exit path (atexit
    // handlers, stream flushing, FS.quit) must run exactly as it always
    // did — the instance is discarded afterwards anyway.
    // -----------------------------------------------------------------
    const instance = await openscad({
      noInitialRun: true,
      ...(REUSE_WASM_INSTANCE ? { noExitRuntime: true } : {}),
      print: this.logger('stdOut'),
      printErr: this.logger('stdErr'),
    });

    try {
      if (!defaultFont) {
        // Use self.location.origin for worker context, fallback to relative path
        const baseUrl = typeof self !== 'undefined' && self.location ? self.location.origin : '';
        const fontUrl = `${baseUrl}/Geist-Regular.ttf`;
        console.log('[OpenSCAD] Fetching font from:', fontUrl);
        const fontResponse = await fetch(fontUrl);
        if (!fontResponse.ok) {
          throw new Error(`Font fetch failed: ${fontResponse.status}`);
        }
        defaultFont = await fontResponse.arrayBuffer();
        console.log('[OpenSCAD] Font loaded, size:', defaultFont.byteLength);
      }

      // Make sure the root directory exists
      this.createDirectoryRecursive(instance, 'fonts');

      // Write the font.conf file
      instance.FS.writeFile('/fonts/fonts.conf', fontsConf);

      // Add default font
      instance.FS.writeFile(
        '/fonts/Geist-Regular.ttf',
        new Int8Array(defaultFont),
      );
    } catch (error) {
      console.error('Error setting up fonts', error);
      // Continue without fonts - OpenSCAD can still work for most models
    }

    const newPaths: Set<string> = new Set();
    for (const file of this.files) {
      // Make sure the directory of the file exists
      if (file.path) {
        const path = file.path.split('/');
        path.pop();
        const dir = path.join('/');

        if (dir && !this.fileExists(instance, dir)) {
          this.createDirectoryRecursive(instance, dir);
        }

        const content = await file.arrayBuffer();
        instance.FS.writeFile(file.path, new Int8Array(content));
        newPaths.add(file.path);
      }
    }

    // Cache for reuse.
    _cachedInstance = instance;
    _compileCount = 0;
    _cachedFsPaths = newPaths;

    return instance;
  }

  fileExists(instance: OpenSCAD, path: string) {
    try {
      instance.FS.stat(path);
      return true;
    } catch {
      return false;
    }
  }

  createDirectoryRecursive(instance: OpenSCAD, path: string) {
    const parts = path.split('/');
    let currentPath = '';

    for (const part of parts) {
      currentPath += '/' + part;

      if (!this.fileExists(instance, currentPath)) {
        instance.FS.mkdir(currentPath);
      }
    }
  }

  logger = (type: 'stdErr' | 'stdOut') => (text: string) => {
    this.log[type].push(text);
  };

  /**
   *
   * @param data
   * @returns
   */
  async exportFile(
    data: OpenSCADWorkerMessageData,
  ): Promise<OpenSCADWorkerResponseData> {
    const parameters = data.params.map(({ name, type, value }) => {
      if (type === 'string' && typeof value === 'string') {
        value = this.escapeShell(value);
      } else if (type === 'number[]' && Array.isArray(value)) {
        value = `[${value.join(',')}]`;
      } else if (type === 'string[]' && Array.isArray(value)) {
        value = `[${value
          .map((item) => {
            if (typeof item === 'string') return this.escapeShell(item);
          })
          .join(',')}]`;
      }

      return `-D${name}=${value}`;
    });

    parameters.push('--export-format=binstl');
    if (!data.safeMode) {
      parameters.push(`--enable=manifold`);
      parameters.push(`--enable=fast-csg`);
      parameters.push(`--enable=lazy-union`);
    }

    const code = this.sanitizeTextFonts(this.sanitizeLLMCode(data.code));
    return await this.executeOpenscad(code, data.fileType, parameters);
  }

  /**
   * Strip font="..." parameters from text() calls so OpenSCAD uses its
   * default built-in font.  Fonts like "Liberation Sans:style=Bold" are
   * unavailable in the WASM sandbox and cause non-manifold geometry.
   */
  sanitizeTextFonts(code: string): string {
    // Match font parameter in text() calls — handles both named and positional
    // e.g. font="Liberation Sans:style=Bold"  or  font = "Arial"
    return code.replace(
      /,\s*font\s*=\s*"[^"]*"/g,
      '',
    );
  }

  /**
   * Strip common LLM artifacts that cause "Can't parse file" errors.
   * This is the frontend safety net — backend should already clean this,
   * but we double-check in case something slips through.
   */
  sanitizeLLMCode(code: string): string {
    let text = code;

    // Strip markdown code block wrappers
    const blockMatch = text.match(/```(?:openscad|scad)?\s*\n([\s\S]*?)\n```/);
    if (blockMatch) {
      text = blockMatch[1];
    }
    // Also handle full-wrap
    const fullMatch = text.match(/^```(?:openscad|scad)?\s*\n?([\s\S]*?)\n?```\s*$/);
    if (fullMatch) {
      text = fullMatch[1];
    }

    // Remove stray backtick lines
    text = text.replace(/^```\w*\s*$/gm, '');

    // Remove common LLM prefixes like "Here's the code:" or "Here is your OpenSCAD model:"
    text = text.replace(/^(?:Here(?:'s| is) (?:the|your|an?) .*?:)\s*\n/i, '');

    return text.trim();
  }

  /**
   *
   * @param data
   * @returns
   */
  async preview(
    data: OpenSCADWorkerMessageData,
  ): Promise<OpenSCADWorkerResponseData> {
    const parameters = data.params
      .map(({ name, type, value }) => {
        if (type === 'string' && typeof value === 'string') {
          value = this.escapeShell(value);
        } else if (type === 'number[]' && Array.isArray(value)) {
          value = `[${value.join(',')}]`;
        } else if (type === 'string[]' && Array.isArray(value)) {
          value = `[${value
            .map((item) => {
              if (typeof item === 'string') return this.escapeShell(item);
            })
            .join(',')}]`;
        } else if (type === 'boolean[]' && Array.isArray(value)) {
          value = `[${value.join(',')}]`;
        }
        return `-D${name}=${value}`;
      })
      .filter((x) => !!x);

    const exportParams = data.safeMode
      ? ['--export-format=binstl']
      : [
          '--export-format=binstl',
          '--enable=manifold',
          '--enable=fast-csg',
          '--enable=lazy-union',
          '--enable=roof',
        ];

    // Pre-process: strip LLM artifacts and unavailable font references
    const code = this.sanitizeTextFonts(this.sanitizeLLMCode(data.code));

    let render: OpenSCADWorkerResponseData;

    try {
      render = await this.executeOpenscad(
        code,
        data.fileType,
        parameters.concat(exportParams),
      );
    } catch (error) {
      // "function signature mismatch" is a WASM error triggered by experimental
      // features (manifold, roof) on certain OpenSCAD code.
      // In safe mode we already stripped them — just rethrow.
      // Otherwise rethrow so the hook can terminate the worker and retry with safeMode.
      throw error;
    }

    // Check `render.log.stdErr` for "Current top level object is not a 3d object."
    // and if it is, rerun it with exporting the preview as a SVG.
    if (
      render.log.stdErr.includes('Current top level object is not a 3D object.')
    ) {
      // Create the SVG, which will internally be saved as out.svg
      const svgParams = data.safeMode
        ? ['--export-format=svg']
        : [
            '--export-format=svg',
            '--enable=manifold',
            '--enable=fast-csg',
            '--enable=lazy-union',
            '--enable=roof',
          ];
      const svgExport = await this.executeOpenscad(
        code,
        'svg',
        parameters.concat(svgParams),
      );

      if (svgExport.exitCode === 0) {
        return svgExport;
      }

      // If the SVG export failed, return the original error, but add the logs from the SVG export
      render.log.stdErr.push(...svgExport.log.stdErr);
      render.log.stdOut.push(...svgExport.log.stdOut);
    }

    return render;
  }

  async writeFile(data: FileSystemWorkerMessageData) {
    // Filter out any existing file with the same path
    this.files = this.files.filter((file) => file.path !== data.path);

    // Only add the file if content exists
    if (data.content) {
      let workspaceFile: WorkspaceFile;

      if (data.content instanceof ArrayBuffer) {
        // Reconstruct WorkspaceFile from transferred ArrayBuffer
        workspaceFile = new WorkspaceFile([data.content], data.path, {
          path: data.path,
          type: data.type || 'application/octet-stream',
        });
      } else if (data.content instanceof File) {
        // It's a File/WorkspaceFile - wrap it to ensure path is set
        workspaceFile = new WorkspaceFile(
          [data.content],
          data.content.name || data.path,
          {
            path: data.path,
            type: data.content.type || 'application/octet-stream',
          },
        );
      } else {
        // Unknown type, skip
        return false;
      }

      // Ensure the path is set before adding
      if (!workspaceFile.path) {
        workspaceFile.path = data.path;
      }
      this.files.push(workspaceFile);
    }

    return true;
  }

  async readFile(
    data: FileSystemWorkerMessageData,
  ): Promise<FileSystemWorkerMessageData> {
    const found = this.files.find((file) => file.path === data.path);

    return {
      path: data.path,
      content: found,
    };
  }

  async unlinkFile(data: FileSystemWorkerMessageData) {
    this.files = this.files.filter((file) => file.path !== data.path);

    return true; // TODO `boolean` might not be the best thing to return here
  }

  /**
   *
   * @param code Code for the OpenSCAD input file
   * @param fileType e.g. STL, AMF, 3MF, OFF, etc
   * @param parameters array of parameters to pass to OpenSCAD
   * @returns
   */
  async executeOpenscad(
    code: string,
    fileType: string,
    parameters: string[],
  ): Promise<OpenSCADWorkerResponseData> {
    const start = Date.now();

    // Reset log
    this.log.stdErr = [];
    this.log.stdOut = [];

    const inputFile = '/input.scad';
    const outputFile = '/out.' + fileType;
    const instance = await this.getInstance();
    const importLibraries: string[] = [];

    // Write the code to a file
    instance.FS.writeFile(inputFile, code);
    if (!this.fileExists(instance, '/libraries')) {
      instance.FS.mkdir('/libraries');
    }

    for (const library of libraries) {
      if (
        code.includes(library.name) &&
        !importLibraries.includes(library.name)
      ) {
        importLibraries.push(library.name);

        try {
          const response = await fetch(library.url);

          // Unzip the file
          const zip = await response.blob();
          const files = await new ZipReader(new BlobReader(zip)).getEntries();

          // Libraries should go into the library folder
          await Promise.all(
            files
              // We don't want any directories, they are included in the filename anyway
              .filter((f) => f.directory === false)

              // Collect all files into an WorkspaceFile array
              .map(async (f) => {
                const writer = new Uint8ArrayWriter();
                const fileName = f.filename;

                if (!f.getData) throw new Error('getData is not defined');

                const blob = await f.getData(writer);
                const path = '/libraries/' + library.name + '/' + fileName;

                const pathParts = path.split('/');
                pathParts.pop();
                const dir = pathParts.join('/');

                if (dir && !this.fileExists(instance, dir)) {
                  this.createDirectoryRecursive(instance, dir);
                }

                instance.FS.writeFile(path, new Int8Array(blob));
              }),
          );
        } catch (error) {
          console.error('Error importing library', library.name, error);
        }
      }
    }

    const args = [inputFile, '-o', outputFile, ...parameters];
    let exitCode;
    let output;

    try {
      exitCode = instance.callMain(args);
    } catch (error) {
      // callMain only throws on a WASM-level trap (function signature mismatch,
      // RuntimeError, etc.) — not on a normal OpenSCAD exit.  Discard the
      // cached instance because WASM memory may be corrupted.
      _cachedInstance = null;
      _compileCount = 0;
      _cachedFsPaths = new Set();

      if (error instanceof Error) {
        throw new Error('NeoCad exited with an error: ' + error.message);
      } else {
        throw new Error('NeoCad exited with an error');
      }
    }

    if (exitCode === 0) {
      try {
        output = instance.FS.readFile(outputFile, { encoding: 'binary' });
      } catch (error) {
        if (error instanceof Error) {
          throw new Error('NeoCad cannot read created file: ' + error.message);
        } else {
          throw new Error('NeoCad cannot read created file');
        }
      }
    } else {
      throw new OpenSCADError(
        'NeoCad did not exit correctly',
        code,
        this.log.stdErr,
      );
    }

    // Advance the reuse counter on every successful compile.
    if (REUSE_WASM_INSTANCE) _compileCount++;

    return {
      output,
      exitCode,
      duration: Date.now() - start,
      log: this.log,
      fileType,
    };
  }

  escapeShell(cmd: string) {
    return '"' + cmd.replace(/(["'$`\\])/g, '\\$1') + '"';
  }
}

export default OpenSCADWrapper;
