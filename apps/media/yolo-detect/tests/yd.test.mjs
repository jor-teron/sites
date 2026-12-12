import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  computeLetterbox,
  rgbaToNchwFloat32,
  computePacedDelayMs,
  MODEL_INPUT_SIZE
} from '../core/yd_preprocess.js';
import { YOLO_MODELS, DEFAULT_MODEL_ID, getModelById } from '../core/yd_models.js';
import { parseDetections, sigmoid } from '../core/yd_postprocess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(__dirname, '..');

test('computeLetterbox preserves aspect ratio for 640 and 320 fast mode', () => {
  const lb = computeLetterbox(1280, 640, 640, 640);
  assert.equal(lb.scale, 0.5);
  assert.equal(lb.newW, 640);
  assert.equal(lb.newH, 320);
  assert.equal(lb.padX, 0);
  assert.equal(lb.padY, 160);

  const fastLb = computeLetterbox(1280, 640, 320, 640);
  assert.equal(fastLb.scale, 0.25);
  assert.equal(fastLb.newW, 320);
  assert.equal(fastLb.newH, 160);
  assert.equal(fastLb.padX, 160);
  assert.equal(fastLb.padY, 240);
});

test('rgbaToNchwFloat32 packs planar RGB normalized to [0, 1]', () => {
  const size = 2;
  const rgba = new Uint8ClampedArray([
    255, 0, 0, 255,
    0, 255, 0, 255,
    0, 0, 255, 255,
    255, 255, 255, 255
  ]);
  const nchw = rgbaToNchwFloat32(rgba, size);
  assert.equal(nchw.length, 12);
  // R plane: [1, 0, 0, 1]
  assert.equal(nchw[0], 1);
  assert.equal(nchw[1], 0);
  assert.equal(nchw[3], 1);
  // G plane: [0, 1, 0, 1]
  assert.equal(nchw[4], 0);
  assert.equal(nchw[5], 1);
  // B plane: [0, 0, 1, 1]
  assert.equal(nchw[10], 1);
});

test('parseDetections decodes logits + normalized cxcywh boxes and un-letterboxes', () => {
  const numQueries = 2;
  const numClasses = 80;
  const logits = new Float32Array(numQueries * numClasses).fill(-10);
  // Query 0: class 2 ('car') with high logit
  logits[2] = 3.0; // sigmoid(3) ~= 0.9526
  // Query 1: overlapping duplicate class 2 with slightly lower logit -> suppressed by NMS
  logits[numClasses + 2] = 2.0;

  const boxes = new Float32Array([
    0.5, 0.5, 0.5, 0.25, // 640*0.5 = 320, 320, w=320, h=160 -> [160..480, 240..400] in 640x640
    0.5, 0.5, 0.5, 0.25
  ]);

  const lb = computeLetterbox(1280, 640, 640); // scale=0.5, padX=0, padY=160
  const dets = parseDetections({
    logits,
    boxes,
    numQueries,
    numClasses,
    confThresh: 0.25,
    iouThresh: 0.65,
    letterbox: lb
  });

  assert.equal(dets.length, 1);
  assert.equal(dets[0].label, 'car');
  assert.ok(Math.abs(dets[0].score - sigmoid(3.0)) < 1e-5);
  assert.equal(Math.round(dets[0].x1), 320);
  assert.equal(Math.round(dets[0].x2), 960);
  assert.equal(Math.round(dets[0].y1), 160);
  assert.equal(Math.round(dets[0].y2), 480);
});

test('computePacedDelayMs prevents frame queue pileup on slow devices', () => {
  assert.equal(computePacedDelayMs(1000, 350), 650);
  assert.equal(computePacedDelayMs(1000, 1400), 0);
  assert.equal(computePacedDelayMs(0, 300), 0);
});

test('YOLO_MODELS lists all 7 models up to 25 MB and getModelById resolves default', () => {
  assert.equal(YOLO_MODELS.length, 7);
  for (const m of YOLO_MODELS) {
    assert.ok(m.sizeMb > 0 && m.sizeMb <= 25, `${m.id} size ${m.sizeMb} should be <= 25 MB`);
  }
  assert.equal(getModelById('unknown-id').id, DEFAULT_MODEL_ID);
});

test('vendored onnxruntime-web JSEP files, all 7 models, and offline sw.js exist', async () => {
  const files = [
    'sw.js',
    'ui/yd_camera.js',
    'core/yd_models.js',
    'vendor/ort/ort.webgpu.min.js',
    'vendor/ort/ort-wasm-simd-threaded.jsep.mjs',
    'vendor/ort/ort-wasm-simd-threaded.jsep.wasm',
    ...YOLO_MODELS.map((m) => m.workerUrl.replace('../', ''))
  ];
  for (const rel of files) {
    const stat = await fs.stat(path.join(appRoot, rel));
    assert.ok(stat.size > 0, `${rel} should be non-empty`);
  }
  assert.equal(MODEL_INPUT_SIZE, 640);
});
