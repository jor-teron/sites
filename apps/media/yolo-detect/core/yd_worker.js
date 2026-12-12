/* global ort, importScripts */
/**
 * Web Worker for local offline YOLO26n inference via vendored onnxruntime-web.
 * Classic worker so importScripts('../vendor/ort/ort.wasm.min.js') works offline without bundlers.
 */

let session = null;
let initPromise = null;

async function fetchModelWithProgress(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch model (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !res.body.getReader) {
    const buf = await res.arrayBuffer();
    self.postMessage({ type: 'progress', loaded: buf.byteLength, total: buf.byteLength });
    return new Uint8Array(buf);
  }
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
  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

async function ensureSession(modelUrl) {
  if (session) return session;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    self.postMessage({ type: 'status', message: 'Loading ONNX Runtime...' });
    importScripts('../vendor/ort/ort.wasm.min.js');
    ort.env.wasm.wasmPaths = '../vendor/ort/';
    ort.env.wasm.numThreads = self.crossOriginIsolated
      ? Math.min(4, navigator.hardwareConcurrency || 2)
      : 1;

    self.postMessage({ type: 'status', message: 'Loading YOLO26n FP16 model...' });
    const bytes = await fetchModelWithProgress(modelUrl);

    self.postMessage({ type: 'status', message: 'Initializing WASM session...' });
    session = await ort.InferenceSession.create(bytes, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all'
    });
    return session;
  })();

  try {
    return await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

self.onmessage = async (ev) => {
  const msg = ev.data || {};
  try {
    if (msg.type === 'init') {
      await ensureSession(msg.modelUrl || '../vendor/models/yolo26n-fp16.onnx');
      self.postMessage({ type: 'ready', backend: 'wasm', threads: ort.env.wasm.numThreads });
      return;
    }

    if (msg.type === 'detect') {
      const sess = await ensureSession(msg.modelUrl || '../vendor/models/yolo26n-fp16.onnx');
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
          elapsedMs
        },
        [logits.buffer, boxes.buffer]
      );
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: msg.id, message: err?.message || String(err) });
  }
};
