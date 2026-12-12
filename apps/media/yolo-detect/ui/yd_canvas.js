/**
 * Renders the source image and detected bounding boxes + labels onto a <canvas>.
 */

import { classColor } from '../core/yd_labels.js';

function drawDetectionBoxes(ctx, imgW, imgH, detections) {
  const lineWidth = Math.max(2, Math.round(Math.min(imgW, imgH) / 240));
  const fontSize = Math.max(12, Math.round(Math.min(imgW, imgH) / 38));
  ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
  ctx.textBaseline = 'top';

  for (const det of detections) {
    const color = classColor(det.classId);
    const w = det.x2 - det.x1;
    const h = det.y2 - det.y1;

    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.strokeRect(det.x1, det.y1, w, h);

    const text = `${det.label} ${Math.round(det.score * 100)}%`;
    const padX = 5;
    const padY = 2;
    const textW = ctx.measureText(text).width;
    const boxH = fontSize + padY * 2;
    const labelY = det.y1 - boxH >= 0 ? det.y1 - boxH : det.y1;

    ctx.fillStyle = color;
    ctx.fillRect(det.x1, labelY, textW + padX * 2, boxH);

    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, det.x1 + padX, labelY + padY);
  }
}

/**
 * Draws the image and detection boxes onto canvas.
 * @param {HTMLCanvasElement} canvas
 * @param {CanvasImageSource} image
 * @param {number} imgW
 * @param {number} imgH
 * @param {Array<{classId:number, label:string, score:number, x1:number, y1:number, x2:number, y2:number}>} detections
 */
export function renderDetections(canvas, image, imgW, imgH, detections) {
  canvas.width = imgW;
  canvas.height = imgH;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, imgW, imgH);
  ctx.drawImage(image, 0, 0, imgW, imgH);
  drawDetectionBoxes(ctx, imgW, imgH, detections);
}

/**
 * Draws only bounding boxes + labels on a transparent overlay canvas stacked over <video>.
 * @param {HTMLCanvasElement} canvas
 * @param {number} imgW
 * @param {number} imgH
 * @param {Array<{classId:number, label:string, score:number, x1:number, y1:number, x2:number, y2:number}>} detections
 */
export function renderOverlayBoxes(canvas, imgW, imgH, detections) {
  if (canvas.width !== imgW) canvas.width = imgW;
  if (canvas.height !== imgH) canvas.height = imgH;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, imgW, imgH);
  drawDetectionBoxes(ctx, imgW, imgH, detections);
}
