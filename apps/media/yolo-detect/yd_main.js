import {
  MODEL_INPUT_SIZE,
  preprocessImageSource,
  createReusablePreprocessor,
  computePacedDelayMs
} from './core/yd_preprocess.js';
import { parseDetections } from './core/yd_postprocess.js';
import { YOLO_MODELS, DEFAULT_MODEL_ID, getModelById } from './core/yd_models.js';
import { renderDetections, renderOverlayBoxes } from './ui/yd_canvas.js';
import { startCamera, stopCamera, captureFrameCanvas } from './ui/yd_camera.js';

const uploadBtn = document.getElementById('uploadBtn');
const fileInput = document.getElementById('fileInput');
const cameraBtn = document.getElementById('cameraBtn');
const cameraWrap = document.getElementById('cameraWrap');
const cameraVideo = document.getElementById('cameraVideo');
const liveOverlayCanvas = document.getElementById('liveOverlayCanvas');
const liveToggleBtn = document.getElementById('liveToggleBtn');
const snapBtn = document.getElementById('snapBtn');
const cancelCamBtn = document.getElementById('cancelCamBtn');
const fpsSelect = document.getElementById('fpsSelect');
const modelSelect = document.getElementById('modelSelect');
const sizeSelect = document.getElementById('sizeSelect');
const confSlider = document.getElementById('confSlider');
const confValue = document.getElementById('confValue');
const downloadBtn = document.getElementById('downloadBtn');
const clearCacheBtn = document.getElementById('clearCacheBtn');
const statusText = document.getElementById('statusText');
const backendBadge = document.getElementById('backendBadge');
const cacheBadge = document.getElementById('cacheBadge');
const timingBadge = document.getElementById('timingBadge');
const progressWrap = document.getElementById('progressWrap');
const progressBar = document.getElementById('progressBar');
const dropZone = document.getElementById('dropZone');
const placeholder = document.getElementById('placeholder');
const canvas = document.getElementById('ydCanvas');
const resultsBox = document.getElementById('resultsBox');
const resultsTitle = document.getElementById('resultsTitle');
const resultsTags = document.getElementById('resultsTags');

const worker = new Worker('core/yd_worker.js');
const pending = new Map();
let nextJobId = 1;
let modelReady = false;
let currentSource = null;
let lastInference = null;
let activeStream = null;
let liveActive = false;
let liveToken = 0;
let liveTimer = null;
const livePreprocess = createReusablePreprocessor(MODEL_INPUT_SIZE);

function setStatus(msg) {
  statusText.textContent = msg;
}

worker.onmessage = (ev) => {
  const msg = ev.data || {};
  if (msg.type === 'status') {
    setStatus(msg.message);
  } else if (msg.type === 'progress') {
    progressWrap.classList.add('active');
    if (msg.total > 0) {
      const pct = Math.min(100, Math.round((msg.loaded / msg.total) * 100));
      progressBar.style.width = `${pct}%`;
      setStatus(`Loading model... ${pct}%`);
    }
  } else if (msg.type === 'ready') {
    modelReady = true;
    progressWrap.classList.remove('active');
    backendBadge.textContent = msg.backend === 'webgpu'
      ? 'Offline · WebGPU'
      : `Offline · WASM (${msg.threads}T)`;
    cacheBadge.textContent = msg.fromCache ? 'Model: Cached' : 'Model: Downloaded & Cached';
    setStatus('Model ready');
    if (currentSource) runDetection(currentSource);
  } else if (msg.type === 'cacheCleared') {
    cacheBadge.textContent = 'Model: Cache Cleared';
    setStatus('Model cache cleared (will re-fetch on next load)');
  } else if (msg.type === 'result') {
    const job = pending.get(msg.id);
    if (!job) return;
    pending.delete(msg.id);
    job.resolve(msg);
  } else if (msg.type === 'error') {
    if (msg.id && pending.has(msg.id)) {
      const job = pending.get(msg.id);
      pending.delete(msg.id);
      job.reject(new Error(msg.message));
    } else {
      setStatus(`Error: ${msg.message}`);
      progressWrap.classList.remove('active');
    }
  }
};

worker.onerror = (err) => {
  setStatus(`Worker error: ${err.message || 'Unknown error'}`);
  progressWrap.classList.remove('active');
};

const MODEL_STORAGE_KEY = 'yolo-detect.model';
let savedModelId = DEFAULT_MODEL_ID;
try {
  savedModelId = localStorage.getItem(MODEL_STORAGE_KEY) || DEFAULT_MODEL_ID;
} catch (_) {
  /* ignore */
}
let activeModel = getModelById(savedModelId);

for (const m of YOLO_MODELS) {
  const opt = document.createElement('option');
  opt.value = m.id;
  opt.textContent = m.label;
  if (m.id === activeModel.id) opt.selected = true;
  modelSelect.appendChild(opt);
}

function loadSelectedModel(modelId) {
  activeModel = getModelById(modelId);
  try {
    localStorage.setItem(MODEL_STORAGE_KEY, activeModel.id);
  } catch (_) {
    /* ignore */
  }
  modelReady = false;
  progressBar.style.width = '0%';
  setStatus(`Loading ${activeModel.label}...`);
  worker.postMessage({ type: 'init', modelUrl: activeModel.workerUrl });
}

loadSelectedModel(activeModel.id);

modelSelect.addEventListener('change', () => {
  loadSelectedModel(modelSelect.value);
});

function runWorkerDetect(tensorData, inputSize) {
  return new Promise((resolve, reject) => {
    const id = nextJobId++;
    pending.set(id, { resolve, reject });
    worker.postMessage(
      {
        type: 'detect',
        id,
        modelUrl: activeModel.workerUrl,
        tensorBuffer: tensorData.buffer,
        inputSize
      },
      [tensorData.buffer]
    );
  });
}

function applyThresholdAndRender() {
  if (!lastInference) return;
  const confThresh = Number(confSlider.value) || 0.25;
  const detections = parseDetections({
    logits: lastInference.logits,
    boxes: lastInference.boxes,
    numQueries: lastInference.numQueries,
    numClasses: lastInference.numClasses,
    confThresh,
    iouThresh: 0.65,
    letterbox: lastInference.letterbox
  });
  if (lastInference.isLive) {
    renderOverlayBoxes(liveOverlayCanvas, lastInference.imgW, lastInference.imgH, detections);
    timingBadge.textContent = `Live · ${lastInference.elapsedMs} ms · ${detections.length} found`;
  } else {
    renderDetections(canvas, lastInference.source, lastInference.imgW, lastInference.imgH, detections);
    downloadBtn.disabled = false;
    timingBadge.textContent = `${lastInference.elapsedMs} ms · ${detections.length} found`;
  }
  renderSummary(detections, confThresh);
}

async function runDetection(source) {
  const imgW = source.naturalWidth || source.videoWidth || source.width;
  const imgH = source.naturalHeight || source.videoHeight || source.height;
  if (!imgW || !imgH) return;

  placeholder.style.display = 'none';
  canvas.classList.add('visible');

  if (!modelReady) {
    renderDetections(canvas, source, imgW, imgH, []);
    setStatus('Waiting for model to finish loading...');
    return;
  }

  setStatus('Detecting objects...');
  try {
    const activeSize = Number(sizeSelect.value) || MODEL_INPUT_SIZE;
    const { tensorData, letterbox } = preprocessImageSource(
      source,
      imgW,
      imgH,
      activeSize,
      MODEL_INPUT_SIZE
    );
    const res = await runWorkerDetect(tensorData, MODEL_INPUT_SIZE);
    lastInference = {
      source,
      imgW,
      imgH,
      logits: new Float32Array(res.logitsBuffer),
      boxes: new Float32Array(res.boxesBuffer),
      numQueries: res.numQueries,
      numClasses: res.numClasses,
      letterbox,
      elapsedMs: res.elapsedMs
    };
    applyThresholdAndRender();
    setStatus('Done');
  } catch (err) {
    setStatus(`Detection failed: ${err.message}`);
  }
}

function renderSummary(detections, confThresh = 0.25) {
  resultsBox.classList.add('visible');
  resultsTitle.textContent = `Detections (${detections.length})`;
  resultsTags.innerHTML = '';
  if (detections.length === 0) {
    const span = document.createElement('span');
    span.className = 'yd-tag';
    span.textContent = `No objects above ${Math.round(confThresh * 100)}% confidence`;
    resultsTags.appendChild(span);
    return;
  }
  const counts = new Map();
  for (const d of detections) {
    counts.set(d.label, (counts.get(d.label) || 0) + 1);
  }
  for (const [label, count] of counts.entries()) {
    const span = document.createElement('span');
    span.className = 'yd-tag';
    span.textContent = `${label} × ${count}`;
    resultsTags.appendChild(span);
  }
}

function handleFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    currentSource = img;
    runDetection(img);
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    setStatus('Could not decode image file');
  };
  img.src = url;
}

uploadBtn.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', (e) => handleFile(e.target.files?.[0]));
sizeSelect.addEventListener('change', () => {
  if (currentSource && modelReady) runDetection(currentSource);
});
confSlider.addEventListener('input', () => {
  confValue.textContent = Number(confSlider.value).toFixed(2);
  applyThresholdAndRender();
});
clearCacheBtn.addEventListener('click', () => {
  worker.postMessage({ type: 'clearCache' });
});

function stopLiveLoop() {
  liveActive = false;
  liveToken++;
  if (liveTimer) {
    clearTimeout(liveTimer);
    liveTimer = null;
  }
  liveToggleBtn.textContent = 'Start Live';
}

async function runLiveStep(token) {
  if (!liveActive || token !== liveToken || !activeStream) return;

  if (document.hidden || !modelReady || cameraVideo.readyState < 2) {
    if (document.hidden) setStatus('Live paused (tab hidden)');
    liveTimer = setTimeout(() => runLiveStep(token), 250);
    return;
  }

  const vW = cameraVideo.videoWidth;
  const vH = cameraVideo.videoHeight;
  if (!vW || !vH) {
    liveTimer = setTimeout(() => runLiveStep(token), 150);
    return;
  }

  const frameStart = performance.now();
  try {
    const activeSize = Number(sizeSelect.value) || MODEL_INPUT_SIZE;
    const { tensorData, letterbox } = livePreprocess(cameraVideo, vW, vH, activeSize);
    const res = await runWorkerDetect(tensorData, MODEL_INPUT_SIZE);
    if (!liveActive || token !== liveToken) return;

    lastInference = {
      isLive: true,
      source: cameraVideo,
      imgW: vW,
      imgH: vH,
      logits: new Float32Array(res.logitsBuffer),
      boxes: new Float32Array(res.boxesBuffer),
      numQueries: res.numQueries,
      numClasses: res.numClasses,
      letterbox,
      elapsedMs: res.elapsedMs
    };
    applyThresholdAndRender();
    setStatus('Live detection active');
  } catch (err) {
    setStatus(`Live error: ${err.message}`);
  }

  if (!liveActive || token !== liveToken) return;
  const intervalMs = Number(fpsSelect.value);
  const delay = computePacedDelayMs(intervalMs, performance.now() - frameStart);
  liveTimer = setTimeout(() => runLiveStep(token), delay);
}

function startLiveLoop() {
  if (!activeStream) return;
  liveActive = true;
  const token = ++liveToken;
  liveToggleBtn.textContent = 'Stop Live';
  setStatus(modelReady ? 'Starting live detection...' : 'Waiting for model...');
  runLiveStep(token);
}

cameraBtn.addEventListener('click', async () => {
  try {
    cameraWrap.hidden = false;
    activeStream = await startCamera(cameraVideo);
    liveOverlayCanvas.width = cameraVideo.videoWidth || 640;
    liveOverlayCanvas.height = cameraVideo.videoHeight || 480;
  } catch (err) {
    cameraWrap.hidden = true;
    setStatus(`Camera error: ${err.message}`);
  }
});

liveToggleBtn.addEventListener('click', () => {
  if (liveActive) {
    stopLiveLoop();
    setStatus('Live detection stopped');
  } else {
    startLiveLoop();
  }
});

snapBtn.addEventListener('click', () => {
  if (!activeStream) return;
  stopLiveLoop();
  const snapCanvas = captureFrameCanvas(cameraVideo);
  stopCamera(cameraVideo, activeStream);
  activeStream = null;
  cameraWrap.hidden = true;
  currentSource = snapCanvas;
  runDetection(snapCanvas);
});

cancelCamBtn.addEventListener('click', () => {
  stopLiveLoop();
  stopCamera(cameraVideo, activeStream);
  activeStream = null;
  cameraWrap.hidden = true;
  renderOverlayBoxes(liveOverlayCanvas, 1, 1, []);
});

window.addEventListener('pagehide', () => {
  stopLiveLoop();
  stopCamera(cameraVideo, activeStream);
  activeStream = null;
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('dragover');
});
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  handleFile(e.dataTransfer?.files?.[0]);
});

downloadBtn.addEventListener('click', () => {
  const a = document.createElement('a');
  a.download = 'yolo26n-detected.png';
  a.href = canvas.toDataURL('image/png');
  a.click();
});

// Sync Hub OS theme changes across tabs
window.addEventListener('storage', (e) => {
  if (e.key === 'sites-hub.theme') {
    document.documentElement.classList.toggle('dark', e.newValue === 'dark');
  }
});
