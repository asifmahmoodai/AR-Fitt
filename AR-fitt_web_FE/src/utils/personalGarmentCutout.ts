import type { MPMask } from '@mediapipe/tasks-vision';
import { garmentMask } from './catalogPhoto';

const wasm = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';
const modelRoot = 'https://storage.googleapis.com/mediapipe-models';
const clothesModel = modelRoot + '/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite';
const objectModel = modelRoot + '/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite';

function cropMask(image: HTMLImageElement, mask: MPMask | undefined, category: number, requirePerson = false) {
  if (!mask) return;
  const labels = mask.getAsUint8Array();
  const { width, height } = mask;
  let left = width, top = height, right = -1, bottom = -1, count = 0, skin = 0;
  const alpha = new ImageData(width, height);
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] === 2 || labels[i] === 3) skin++;
    if (labels[i] !== category) continue;
    const x = i % width, y = Math.floor(i / width);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
    alpha.data[i * 4 + 3] = 255;
    count++;
  }
  if ((requirePerson && skin < labels.length * .008) || count < labels.length * .035 || count > labels.length * .9) return;
  if (requirePerson) {
    const garment = garmentMask(alpha.data, width, height, true);
    if (!garment) return;
    ({ left, top } = garment);
    right = left + garment.width - 1;
    bottom = top + garment.height - 1;
  }
  const stencil = document.createElement('canvas');
  stencil.width = width;
  stencil.height = height;
  stencil.getContext('2d')!.putImageData(alpha, 0, 0);

  const sourceX = left * image.naturalWidth / width;
  const sourceY = top * image.naturalHeight / height;
  const sourceWidth = (right + 1 - left) * image.naturalWidth / width;
  const sourceHeight = (bottom + 1 - top) * image.naturalHeight / height;
  const scale = Math.min(1, 960 / Math.max(sourceWidth, sourceHeight));
  const output = document.createElement('canvas');
  output.width = Math.ceil(sourceWidth * scale);
  output.height = Math.ceil(sourceHeight * scale);
  const context = output.getContext('2d')!;
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, output.width, output.height);
  context.globalCompositeOperation = 'destination-in';
  context.drawImage(stencil, left, top, right + 1 - left, bottom + 1 - top, 0, 0, output.width, output.height);
  return output;
}

export async function isolatePersonalGarment(url: string, signal?: AbortSignal, detectClothing = true) {
  const image = new Image();
  if (!url.startsWith('blob:')) image.crossOrigin = 'anonymous';
  image.src = url;
  await image.decode();
  signal?.throwIfAborted();

  const { FilesetResolver, ImageSegmenter, InteractiveSegmenter } = await import('@mediapipe/tasks-vision');
  const vision = await FilesetResolver.forVisionTasks(wasm);
  signal?.throwIfAborted();

  if (detectClothing) {
    try {
      const segmenter = await ImageSegmenter.createFromOptions(vision, {
        baseOptions: { modelAssetPath: clothesModel }, outputCategoryMask: true, outputConfidenceMasks: false,
      });
      try {
        signal?.throwIfAborted();
        let garment: HTMLCanvasElement | undefined;
        segmenter.segment(image, result => { garment = cropMask(image, result.categoryMask, 4, true); });
        if (garment) return garment;
      } finally { segmenter.close(); }
    } catch {
      signal?.throwIfAborted();
    }
  }

  const segmenter = await InteractiveSegmenter.createFromOptions(vision, {
    baseOptions: { modelAssetPath: objectModel }, outputCategoryMask: true, outputConfidenceMasks: false,
  });
  try {
    signal?.throwIfAborted();
    let garment: HTMLCanvasElement | undefined;
    // The upload instructions center the item, so the app supplies the seed.
    segmenter.segment(image, { keypoint: { x: .5, y: .5 } }, result => {
      // This MagicTouch task uses 0 for the selected object and 255 for the background.
      garment = cropMask(image, result.categoryMask, 0);
    });
    return garment;
  } finally { segmenter.close(); }
}
