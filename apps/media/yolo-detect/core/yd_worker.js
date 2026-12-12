/* global ort, importScripts */
/**
 * Web Worker for local offline YOLO26n inference via vendored onnxruntime-web.
 * Prefers WebGPU when available and automatically falls back to WASM.
 * Caches the ONNX model in Cache Storage ('yolo-detect-v1') for instant repeat loads.
 */

const CACHE_NAME = 'yolo-detect-v1';
let ortLoaded = false;
let session = null;
let activeModelUrl = null;
let activeBackend = 'wasm';
let initPromise = null;

async function fetchModelCached(url) {
  let cache = null;
  if (typeof caches !== 'undefined') {
    try {
      cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) {
        const buf = await cached.arrayBuffer();
        self.postMessage({ type: 'progress', loaded: buf.byteLength, total: buf.byteLength });
        return { bytes: new Uint8Array(buf), fromCache: true };
      }
    } catch (_) {
      cache = null;
    }
  }

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch model (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;

  let merged;
  if (!res.body || !res.body.getReader) {
    const buf = await res.arrayBuffer();
    merged = new Uint8Array(buf);
    self.postMessage({ type: 'progress', loaded: merged.byteLength, total: merged.byteLength });
  } else {
    const reader = res.body.getReader();
    const chunks = [];
    let loaded = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      self.postMessage({ type: 'progress', loaded, total });
    }
    merged = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
  }

  if (cache) {
    try {
      await cache.put(
        url,
        new Response(merged, {
          status: 200,
          headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(merged.byteLength) }
        })
      );
    } catch (_) {
      /* Ignore quota/private-mode cache write errors */
    }
  }

  return { bytes: merged, fromCache: false };
}

async function hasWebGpuAdapter() {
  if (typeof navigator === 'undefined' || !navigator.gpu || !navigator.gpu.requestAdapter) {
    return false;
  }
  try {
    const adapter = await navigator.gpu.requestAdapter();
    return !!adapter;
  } catch (_) {
    return false;
  }
}

async function ensureSession(modelUrl) {
  if (session && activeModelUrl === modelUrl) {
    return { session, backend: activeBackend, fromCache: true, modelUrl };
  }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    if (session) {
      try {
        if (typeof session.release === 'function') await session.release();
      } catch (_) {
        /* ignore release errors */
      }
      session = null;
      activeModelUrl = null;
    }

    if (!ortLoaded) {
      self.postMessage({ type: 'status', message: 'Loading ONNX Runtime...' });
      importScripts('../vendor/ort/ort.webgpu.min.js');
      ort.env.wasm.wasmPaths = new URL('../vendor/ort/', self.location.href).href;
      ort.env.wasm.numThreads = self.crossOriginIsolated
        ? Math.min(4, navigator.hardwareConcurrency || 2)
        : 1;
      ortLoaded = true;
    }

    self.postMessage({ type: 'status', message: 'Loading model...' });
    const { bytes, fromCache } = await fetchModelCached(modelUrl);

    const tryWebGpu = await hasWebGpuAdapter();
    if (tryWebGpu) {
      try {
        self.postMessage({ type: 'status', message: 'Initializing WebGPU session...' });
        session = await ort.InferenceSession.create(bytes, {
          executionProviders: ['webgpu'],
          graphOptimizationLevel: 'all'
        });
        activeBackend = 'webgpu';
        activeModelUrl = modelUrl;
        return { session, backend: activeBackend, fromCache, modelUrl };
      } catch (_) {
        /* Automatic fallback to WASM */
      }
    }

    self.postMessage({ type: 'status', message: 'Initializing WASM session...' });
    session = await ort.InferenceSession.create(bytes, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all'
    });
    activeBackend = 'wasm';
    activeModelUrl = modelUrl;
    return { session, backend: activeBackend, fromCache, modelUrl };
  })();

  try {
    return await initPromise;
  } finally {
    initPromise = null;
  }
}

self.onmessage = async (ev) => {
  const msg = ev.data || {};
  try {
    if (msg.type === 'clearCache') {
      if (typeof caches !== 'undefined') {
        await caches.delete(CACHE_NAME);
      }
      self.postMessage({ type: 'cacheCleared' });
      return;
    }

    if (msg.type === 'init') {
      const info = await ensureSession(msg.modelUrl || '../vendor/models/yolo26n-fp16.onnx');
      self.postMessage({
        type: 'ready',
        backend: info.backend,
        threads: ort.env.wasm.numThreads,
        fromCache: info.fromCache,
        modelUrl: info.modelUrl
      });
      return;
    }

    if (msg.type === 'detect') {
      const { session: sess } = await ensureSession(
        msg.modelUrl || activeModelUrl || '../vendor/models/yolo26n-fp16.onnx'
      );
      const t0 = performance.now();
      const inputData = new Float32Array(msg.tensorBuffer);
      const inputTensor = new ort.Tensor('float32', inputData, [1, 3, msg.inputSize, msg.inputSize]);
      const outputs = await sess.run({ pixel_values: inputTensor });
      const elapsedMs = Math.round(performance.now() - t0);

      const logitsTensor = outputs.logits || outputs[sess.outputNames[0]];
      const boxesTensor = outputs.pred_boxes || outputs[sess.outputNames[1]];

      const logits = new Float32Array(logitsTensor.data);
      const boxes = new Float32Array(boxesTensor.data);

      self.postMessage(
        {
          type: 'result',
          id: msg.id,
          logitsBuffer: logits.buffer,
          boxesBuffer: boxes.buffer,
          numQueries: logitsTensor.dims[1] || 300,
          numClasses: logitsTensor.dims[2] || 80,
          elapsedMs,
          backend: activeBackend
        },
        [logits.buffer, boxes.buffer]
      );
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: msg.id, message: err?.message || String(err) });
  }
};
