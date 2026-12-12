/**
 * Lightweight camera snapshot helper for weak devices.
 * Stops all media tracks immediately after capture or cancel to save battery and RAM.
 */

/**
 * Starts the rear camera (if available) and binds it to videoEl.
 * @param {HTMLVideoElement} videoEl
 * @returns {Promise<MediaStream>}
 */
export async function startCamera(videoEl) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Camera API not supported in this browser');
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' } },
    audio: false
  });
  videoEl.srcObject = stream;
  await videoEl.play();
  return stream;
}

/**
 * Stops all tracks on stream and clears videoEl.srcObject.
 * @param {HTMLVideoElement} videoEl
 * @param {MediaStream|null} stream
 */
export function stopCamera(videoEl, stream) {
  if (stream) {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }
  if (videoEl) {
    videoEl.srcObject = null;
  }
}

/**
 * Captures the current video frame onto an offscreen canvas.
 * @param {HTMLVideoElement} videoEl
 * @returns {HTMLCanvasElement}
 */
export function captureFrameCanvas(videoEl) {
  const w = videoEl.videoWidth || 640;
  const h = videoEl.videoHeight || 480;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(videoEl, 0, 0, w, h);
  return c;
}
