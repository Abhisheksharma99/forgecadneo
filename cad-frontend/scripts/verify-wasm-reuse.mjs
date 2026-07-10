/**
 * PERF.11 — WASM instance reuse verification
 *
 * WHY THIS CANNOT RUN IN NODE:
 *   The vendored openscad.js (src/vendor/openscad-wasm/openscad.js) is compiled
 *   as a browser/worker-only Emscripten bundle:
 *
 *   1. It uses `import.meta.url` for WASM file discovery (ESM-only).
 *   2. The WASM binary is loaded via `fetch()` + WebAssembly.instantiateStreaming()
 *      (lines 339-384 of openscad.js) — browser/service-worker APIs.
 *   3. The Node branch in the environment detection block (lines 17-81) is
 *      empty (`} else { }`).  Neither `readBinary` nor `readAsync` are defined
 *      for Node, so the WASM binary cannot be loaded.
 *   4. No XHR/fetch polyfill or Node fs.readFile path is present.
 *
 * WHAT THE CHANGE DOES (statically verified):
 *   Before PERF.11: openscad({ noInitialRun: true }) was called on every
 *     compile.  OpenSCAD's exit() → exitJS() → keepRuntimeAlive() returned
 *     false (noExitRuntime defaulted to false) → exitRuntime() called
 *     → FS.quit() destroyed the filesystem.  Re-using the instance was
 *     impossible.
 *
 *   After PERF.11: openscad({ noInitialRun: true, noExitRuntime: true }).
 *     keepRuntimeAlive() now returns true → exitRuntime() / FS.quit() are
 *     never called.  The ExitStatus thrown by quit_() is still caught inside
 *     callMain's handleException() which returns the numeric exit code — no
 *     change to the callMain return contract.  ABORT is not set (it is only
 *     set inside _proc_exit when !keepRuntimeAlive()).
 *
 * RUNTIME QA — flagged for P8.2:
 *   A browser-based integration test should:
 *   1. Import the worker directly in a test harness (Vitest browser mode or
 *      a Playwright worker fixture).
 *   2. Compile `cube(5);` twice on the same OpenSCADWrapper instance.
 *   3. Assert both produce non-empty Uint8Array output (binary STL).
 *   4. Assert the second compile is faster than the first (no WASM init cost).
 *   5. Compile a third time after resetting _compileCount to MAX_COMPILE_COUNT-1
 *      and assert a fresh instance is created (log message check).
 *   6. Simulate a WASM trap by mocking callMain to throw and verify
 *      _cachedInstance is cleared so the next compile gets a fresh instance.
 */

console.error(
  '[verify-wasm-reuse] This script documents why Node verification is not ' +
  'possible for this vendored Emscripten build.  See comments above for the ' +
  'browser QA test plan (P8.2).',
);
process.exit(1);
