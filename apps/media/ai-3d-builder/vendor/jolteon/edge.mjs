// Zero-dependency ESM wrapper for `jolteon.wasm` (browser, Web Workers, Node).

const enc = new TextEncoder();
const dec = new TextDecoder();

export async function loadJolteon(wasmSource) {
  let instance;
  if (wasmSource instanceof WebAssembly.Module) {
    instance = await WebAssembly.instantiate(wasmSource, {});
  } else if (wasmSource instanceof ArrayBuffer || ArrayBuffer.isView(wasmSource)) {
    instance = (await WebAssembly.instantiate(wasmSource, {})).instance;
  } else if (typeof Response !== 'undefined' && wasmSource instanceof Response) {
    instance = (await WebAssembly.instantiate(await wasmSource.arrayBuffer(), {})).instance;
  } else {
    throw new Error('loadJolteon expects a WebAssembly.Module, ArrayBuffer, Uint8Array, or Response');
  }

  const ex = instance.exports;
  const mem = () => new Uint8Array(ex.memory.buffer);

  function withBytes(bytes, fn) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const ptr = ex.jolteon_alloc(u8.length);
    if (u8.length > 0) mem().set(u8, ptr);
    try { return fn(ptr, u8.length); }
    finally { ex.jolteon_dealloc(ptr, u8.length); }
  }
  function withStr(str, fn) { return withBytes(enc.encode(String(str ?? '')), fn); }
  function readRes() {
    const ptr = ex.jolteon_result_ptr();
    const len = ex.jolteon_result_len();
    const isErr = ex.jolteon_result_is_err() !== 0;
    return { bytes: mem().slice(ptr, ptr + len), isErr };
  }

  return {
    spec(gbnf = false) {
      ex.jolteon_spec(gbnf ? 1 : 0);
      return dec.decode(readRes().bytes);
    },
    createSession() {
      const id = ex.jolteon_session_new();
      return {
        id,
        loadMesh(name, ext, bytes) {
          withStr(name, (np, nl) =>
            withStr(ext, (ep, el) =>
              withBytes(bytes, (dp, dl) => ex.jolteon_session_load(id, np, nl, ep, el, dp, dl))
            )
          );
          const { bytes: out, isErr } = readRes();
          return { ok: !isErr, text: dec.decode(out) };
        },
        eval(code, { strict = true } = {}) {
          withStr(code, (p, n) => ex.jolteon_session_eval(id, p, n, strict ? 1 : 0));
          const { bytes, isErr } = readRes();
          return { ok: !isErr, text: dec.decode(bytes) };
        },
        inspect() {
          ex.jolteon_session_inspect(id);
          return dec.decode(readRes().bytes);
        },
        exportBytes(format = 'png') {
          withStr(format, (p, n) => ex.jolteon_session_export(id, p, n));
          const { bytes, isErr } = readRes();
          if (isErr) throw new Error(dec.decode(bytes));
          return bytes;
        },
        free() { ex.jolteon_session_free(id); }
      };
    }
  };
}
