// One temporary module in a fresh, import-free WebAssembly instance per call.
import { readFileSync } from "node:fs";

const { args, count } = JSON.parse(readFileSync(0, "utf8"));
const compiled = new WebAssembly.Module(readFileSync("module.wasm"));
if (WebAssembly.Module.imports(compiled).length)
  throw Error("Standalone modules cannot use host services");
const wasm = new WebAssembly.Instance(compiled).exports;
wasm.__wasm_call_ctors?.();

const bytes = (args.length + count) * 8;
const ptr = wasm.blood_alloc(bytes, 8) >>> 0;
if (!ptr) throw Error("Cannot allocate the module's arguments");
try {
  new Float64Array(wasm.memory.buffer, ptr, args.length).set(args);
  const out = ptr + 8 * args.length;
  if (wasm.roina_call(ptr, args.length, out, count) !== count)
    throw Error("Module rejected arguments");
  const values = new Float64Array(wasm.memory.buffer, out, count);
  if (!values.every(Number.isFinite)) throw Error("Non-finite module output");
  console.log(JSON.stringify(Array.from(values)));
} finally {
  wasm.blood_free(ptr, bytes);
}
