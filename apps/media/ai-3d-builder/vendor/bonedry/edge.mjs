// Zero-dependency ESM wrapper for `bonedry.wasm` (browser, Web Workers, Node).

const enc = new TextEncoder();
const dec = new TextDecoder();

export async function loadBoneDry(wasmSource) {
  let instance;
  if (wasmSource instanceof WebAssembly.Module) {
    instance = await WebAssembly.instantiate(wasmSource, {});
  } else if (wasmSource instanceof ArrayBuffer || ArrayBuffer.isView(wasmSource)) {
    instance = (await WebAssembly.instantiate(wasmSource, {})).instance;
  } else if (typeof Response !== 'undefined' && wasmSource instanceof Response) {
    instance = (await WebAssembly.instantiate(await wasmSource.arrayBuffer(), {})).instance;
  } else {
    throw new Error('loadBoneDry expects a WebAssembly.Module, ArrayBuffer, Uint8Array, or Response');
  }

  const ex = instance.exports;
  const mem = () => new Uint8Array(ex.memory.buffer);

  function passBytes(bytes, fn) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const ptr = ex.bonedry_alloc(u8.length);
    if (u8.length > 0) mem().set(u8, ptr);
    try { return fn(ptr, u8.length); }
    finally { ex.bonedry_dealloc(ptr, u8.length); }
  }

  return {
    createSession() {
      const sid = ex.bonedry_session_new();
      return {
        id: sid,
        mountFile(path, bytes) {
          const pathBytes = enc.encode(String(path));
          const dataBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
          return passBytes(pathBytes, (pp, pl) =>
            passBytes(dataBytes, (dp, dl) => ex.bonedry_mount_file(sid, pp, pl, dp, dl))
          );
        },
        callJson(reqObj) {
          const reqBytes = enc.encode(JSON.stringify(reqObj));
          const rlen = passBytes(reqBytes, (rp, rl) => ex.bonedry_call_json(sid, rp, rl));
          const rptr = ex.bonedry_response_ptr(sid);
          const resp = JSON.parse(dec.decode(mem().slice(rptr, rptr + rlen)));
          const count = ex.bonedry_artifact_count(sid);
          const artifacts = [];
          for (let i = 0; i < count; i++) {
            const pp = ex.bonedry_artifact_path_ptr(sid, i);
            const pl = ex.bonedry_artifact_path_len(sid, i);
            const dp = ex.bonedry_artifact_data_ptr(sid, i);
            const dl = ex.bonedry_artifact_data_len(sid, i);
            artifacts.push({
              path: dec.decode(mem().slice(pp, pp + pl)),
              bytes: mem().slice(dp, dp + dl)
            });
          }
          return { ok: !!resp.ok, result: resp.result, error: resp.error, artifacts: artifacts };
        },
        eval(code, { strict = false, out = ['out.glb'] } = {}) {
          return this.callJson({ cmd: 'eval', code: String(code || ''), strict: !!strict, out: out });
        },
        inspect() {
          return this.callJson({ cmd: 'inspect' });
        }
      };
    }
  };
}
