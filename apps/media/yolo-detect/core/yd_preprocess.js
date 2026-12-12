/**
 * Pure-JS image preprocessing for YOLO26n (640x640 RGB, NCHW Float32, 0..1 rescale).
 */

export const MODEL_INPUT_SIZE = 640;

/**
 * Computes aspect-preserving letterbox parameters for fitting (srcW, srcH) into targetSize x targetSize.
 * @param {number} srcW
 * @param {number} srcH
 * @param {number} [targetSize=640]
 */
export function computeLetterbox(srcW, srcH, targetSize = MODEL_INPUT_SIZE) {
  if (!srcW || !srcH || srcW <= 0 || srcH <= 0) {
    throw new Error(`Invalid image dimensions: ${srcW}x${srcH}`);
  }
  const scale = Math.min(targetSize / srcW, targetSize / srcH);
  const newW = Math.round(srcW * scale);
  const newH = Math.round(srcH * scale);
  const padX = Math.floor((targetSize - newW) / 2);
  const padY = Math.floor((targetSize - newH) / 2);
  return { srcW, srcH, targetSize, scale, newW, newH, padX, padY };
}

/**
 * Converts RGBA Uint8ClampedArray (from an already-letterboxed targetSize x targetSize canvas)
 * into a planar NCHW Float32Array normalized to [0, 1].
 * @param {Uint8ClampedArray|Uint8Array} rgba
 * @param {number} [targetSize=640]
 * @returns {Float32Array}
 */
export function rgbaToNchwFloat32(rgba, targetSize = MODEL_INPUT_SIZE) {
  const planeSize = targetSize * targetSize;
  const out = new Float32Array(3 * planeSize);
  const inv255 = 1 / 255;
  for (let i = 0; i < planeSize; i++) {
    const p = i * 4;
    out[i] = rgba[p] * inv255;
    out[planeSize + i] = rgba[p + 1] * inv255;
    out[2 * planeSize + i] = rgba[p + 2] * inv255;
  }
  return out;
}

/**
 * Browser helper: draws an HTMLImageElement / ImageBitmap / HTMLCanvasElement onto an offscreen
 * 640x640 letterboxed canvas (114,114,114 gray pad) and returns { tensorData, letterbox }.
 * @param {CanvasImageSource} source
 * @param {number} srcW
 * @param {number} srcH
 * @param {number} [targetSize=640]
 */
export function preprocessImageSource(source, srcW, srcH, targetSize = MODEL_INPUT_SIZE) {
  const letterbox = computeLetterbox(srcW, srcH, targetSize);
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = 'rgb(114,114,114)';
  ctx.fillRect(0, 0, targetSize, targetSize);
  ctx.drawImage(source, letterbox.padX, letterbox.padY, letterbox.newW, letterbox.newH);
  const { data } = ctx.getImageData(0, 0, targetSize, targetSize);
  const tensorData = rgbaToNchwFloat32(data, targetSize);
  return { tensorData, letterbox };
}
