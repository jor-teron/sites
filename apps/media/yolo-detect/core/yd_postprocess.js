/**
 * Post-processing for YOLO26n ONNX outputs:
 * - logits: Float32Array [1, 300, 80] (raw logits -> sigmoid)
 * - pred_boxes: Float32Array [1, 300, 4] (normalized [cx, cy, w, h] in 0..1)
 * Maps detections back to original image pixel coordinates [x1, y1, x2, y2].
 */

import { COCO_LABELS } from './yd_labels.js';

/** @param {number} x */
export function sigmoid(x) {
  if (x >= 0) {
    const z = Math.exp(-x);
    return 1 / (1 + z);
  }
  const z = Math.exp(x);
  return z / (1 + z);
}

/**
 * Intersection-over-Union between two [x1, y1, x2, y2] boxes.
 */
export function iou(a, b) {
  const x1 = Math.max(a.x1, b.x1);
  const y1 = Math.max(a.y1, b.y1);
  const x2 = Math.min(a.x2, b.x2);
  const y2 = Math.min(a.y2, b.y2);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const areaA = Math.max(0, a.x2 - a.x1) * Math.max(0, a.y2 - a.y1);
  const areaB = Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);
  return inter / (areaA + areaB - inter + 1e-9);
}

/**
 * Decodes YOLO26n outputs into sorted, un-letterboxed detections.
 * @param {object} params
 * @param {Float32Array} params.logits
 * @param {Float32Array} params.boxes
 * @param {number} [params.numQueries=300]
 * @param {number} [params.numClasses=80]
 * @param {number} [params.confThresh=0.25]
 * @param {number} [params.iouThresh=0.65]
 * @param {{srcW:number, srcH:number, targetSize:number, scale:number, padX:number, padY:number}} params.letterbox
 */
export function parseDetections({
  logits,
  boxes,
  numQueries = 300,
  numClasses = 80,
  confThresh = 0.25,
  iouThresh = 0.65,
  letterbox
}) {
  const { srcW, srcH, targetSize, scale, padX, padY } = letterbox;
  const candidates = [];

  for (let q = 0; q < numQueries; q++) {
    const baseLogit = q * numClasses;
    let bestClass = -1;
    let bestLogit = -Infinity;
    for (let c = 0; c < numClasses; c++) {
      const v = logits[baseLogit + c];
      if (v > bestLogit) {
        bestLogit = v;
        bestClass = c;
      }
    }
    const score = sigmoid(bestLogit);
    if (score < confThresh) continue;

    const b = q * 4;
    const cx = boxes[b] * targetSize;
    const cy = boxes[b + 1] * targetSize;
    const bw = boxes[b + 2] * targetSize;
    const bh = boxes[b + 3] * targetSize;

    const lx1 = cx - bw / 2;
    const ly1 = cy - bh / 2;
    const lx2 = cx + bw / 2;
    const ly2 = cy + bh / 2;

    const x1 = Math.max(0, Math.min(srcW, (lx1 - padX) / scale));
    const y1 = Math.max(0, Math.min(srcH, (ly1 - padY) / scale));
    const x2 = Math.max(0, Math.min(srcW, (lx2 - padX) / scale));
    const y2 = Math.max(0, Math.min(srcH, (ly2 - padY) / scale));

    if (x2 - x1 < 1 || y2 - y1 < 1) continue;

    candidates.push({
      classId: bestClass,
      label: COCO_LABELS[bestClass] || `class_${bestClass}`,
      score,
      x1,
      y1,
      x2,
      y2
    });
  }

  candidates.sort((a, b) => b.score - a.score);

  const kept = [];
  for (const det of candidates) {
    let suppressed = false;
    for (const k of kept) {
      if (k.classId === det.classId && iou(k, det) > iouThresh) {
        suppressed = true;
        break;
      }
    }
    if (!suppressed) kept.push(det);
  }
  return kept;
}
