/**
 * Pure-JS image preprocessing for YOLO26n (640x640 RGB, NCHW Float32, 0..1 rescale).
 */

export const MODEL_INPUT_SIZE = 640;

/**
 * Computes aspect-preserving letterbox parameters for fitting (srcW, srcH) into activeSize x activeSize
 * centered inside modelSize x modelSize (640x640).
 * @param {number} srcW
 * @param {number} srcH
 * @param {number} [activeSize=640]
 * @param {number} [modelSize=640]
 */
export function computeLetterbox(srcW, srcH, activeSize = MODEL_INPUT_SIZE, modelSize = MODEL_INPUT_SIZE) {
  if (!srcW || !srcH || srcW <= 0 || srcH <= 0) {
    throw new Error(`Invalid image dimensions: ${srcW}x${srcH}`);
  }
  const clampedActive = Math.min(activeSize, modelSize);
  const scale = Math.min(clampedActive / srcW, clampedActive / srcH);
  const newW = Math.round(srcW * scale);
  const newH = Math.round(srcH * scale);
  const padX = Math.floor((modelSize - newW) / 2);
  const padY = Math.floor((modelSize - newH) / 2);
  return { srcW, srcH, activeSize: clampedActive, targetSize: modelSize, scale, newW, newH, padX, padY };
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
 * Computes non-overlapping wait time for a paced live-detection loop.
 * @param {number} intervalMs Target period (e.g. 1000 for 1 FPS, 0 for max speed)
 * @param {number} elapsedMs Time taken by the last frame
 * @returns {number}
 */
export function computePacedDelayMs(intervalMs, elapsedMs) {
  if (!intervalMs || intervalMs <= 0) return 0;
  return Math.max(0, Math.round(intervalMs - Math.max(0, elapsedMs)));
}

/**
 * Creates a reusable offscreen preprocessor to avoid allocating a <canvas> every live frame.
 * @param {number} [modelSize=640]
 */
export function createReusablePreprocessor(modelSize = MODEL_INPUT_SIZE) {
  let canvas = null;
  let ctx = null;

  return function preprocess(source, srcW, srcH, activeSize = modelSize) {
    const letterbox = computeLetterbox(srcW, srcH, activeSize, modelSize);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = modelSize;
      canvas.height = modelSize;
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    }
    ctx.fillStyle = 'rgb(114,114,114)';
    ctx.fillRect(0, 0, modelSize, modelSize);
    ctx.drawImage(source, letterbox.padX, letterbox.padY, letterbox.newW, letterbox.newH);
    const { data } = ctx.getImageData(0, 0, modelSize, modelSize);
    const tensorData = rgbaToNchwFloat32(data, modelSize);
    return { tensorData, letterbox };
  };
}

/**
 * Browser helper: draws an HTMLImageElement / ImageBitmap / HTMLCanvasElement onto an offscreen
 * 640x640 letterboxed canvas (114,114,114 gray pad) using activeSize for fast weak-device scaling.
 * @param {CanvasImageSource} source
 * @param {number} srcW
 * @param {number} srcH
 * @param {number} [activeSize=640]
 * @param {number} [modelSize=640]
 */
export function preprocessImageSource(source, srcW, srcH, activeSize = MODEL_INPUT_SIZE, modelSize = MODEL_INPUT_SIZE) {
  return createReusablePreprocessor(modelSize)(source, srcW, srcH, activeSize);
}
