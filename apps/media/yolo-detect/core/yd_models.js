/**
 * Registry of locally vendored YOLO26 ONNX models (all 640x640 input, logits + pred_boxes).
 * Only the currently selected model is fetched and cached by the browser.
 */

export const DEFAULT_MODEL_ID = 'yolo26n-fp16';

export const YOLO_MODELS = [
  {
    id: 'yolo26n-uint8',
    label: 'YOLO26n UINT8 (2.7 MB · Fast CPU)',
    sizeMb: 2.72,
    workerUrl: '../vendor/models/yolo26n-uint8.onnx'
  },
  {
    id: 'yolo26n-fp16',
    label: 'YOLO26n FP16 (4.8 MB · Default)',
    sizeMb: 4.75,
    workerUrl: '../vendor/models/yolo26n-fp16.onnx'
  },
  {
    id: 'yolo26n-fp32',
    label: 'YOLO26n FP32 (9.4 MB · Full Nano)',
    sizeMb: 9.43,
    workerUrl: '../vendor/models/yolo26n-fp32.onnx'
  },
  {
    id: 'yolo26s-uint8',
    label: 'YOLO26s UINT8 (9.5 MB · Small CPU)',
    sizeMb: 9.50,
    workerUrl: '../vendor/models/yolo26s-uint8.onnx'
  },
  {
    id: 'yolo26s-fp16',
    label: 'YOLO26s FP16 (18.3 MB · Small GPU)',
    sizeMb: 18.27,
    workerUrl: '../vendor/models/yolo26s-fp16.onnx'
  },
  {
    id: 'yolo26m-uint8',
    label: 'YOLO26m UINT8 (20.0 MB · Medium)',
    sizeMb: 19.96,
    workerUrl: '../vendor/models/yolo26m-uint8.onnx'
  },
  {
    id: 'yolo26l-uint8',
    label: 'YOLO26l UINT8 (24.3 MB · Large)',
    sizeMb: 24.32,
    workerUrl: '../vendor/models/yolo26l-uint8.onnx'
  }
];

/**
 * Finds a model entry by id, falling back to DEFAULT_MODEL_ID.
 * @param {string} id
 */
export function getModelById(id) {
  return YOLO_MODELS.find((m) => m.id === id) || YOLO_MODELS.find((m) => m.id === DEFAULT_MODEL_ID);
}
