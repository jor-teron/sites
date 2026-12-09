/* AI 3D Builder — core/a3_wasm_pool.js: lazy Web Worker RPC helper for WASM engines. */

/**
 * Create a lazy-booting Web Worker client with request/response matching and transferable support.
 * The worker is only spawned on the first call().
 */
export function createWorkerClient(workerUrl) {
  let worker = null;
  let nextId = 1;
  const pending = new Map();

  function ensureWorker() {
    if (worker) return worker;
    worker = new Worker(workerUrl, { type: 'module' });
    worker.addEventListener('message', function (ev) {
      const msg = ev.data || {};
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.ok) entry.resolve(msg);
      else entry.reject(new Error(msg.error || 'WASM worker error.'));
    });
    worker.addEventListener('error', function (ev) {
      const err = new Error((ev && ev.message) || 'WASM worker failed.');
      pending.forEach(function (entry) { entry.reject(err); });
      pending.clear();
    });
    return worker;
  }

  function call(payload, transfers) {
    const w = ensureWorker();
    return new Promise(function (resolve, reject) {
      const id = nextId++;
      pending.set(id, { resolve: resolve, reject: reject });
      w.postMessage(Object.assign({ id: id }, payload), transfers || []);
    });
  }

  function terminate() {
    pending.forEach(function (entry) { entry.reject(new Error('WASM worker terminated.')); });
    pending.clear();
    if (worker) {
      worker.terminate();
      worker = null;
    }
  }

  return { call: call, terminate: terminate };
}
