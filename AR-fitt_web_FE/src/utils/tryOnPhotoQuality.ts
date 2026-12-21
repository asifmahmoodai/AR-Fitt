import { garmentMask, hasGarmentTransparency } from './catalogPhoto';

export type TryOnPhotoIssue = 'unreadable' | 'resolution' | 'background' | 'framing' | 'angle' | 'review';

export const tryOnPhotoAdvice: Record<TryOnPhotoIssue, string> = {
  unreadable: 'The photo could not be opened. Upload a readable JPG, PNG or WebP.',
  resolution: 'The photo is too small for Try On. Use a sharp image at least 240 pixels wide and tall.',
  background: 'The item could not be isolated. Lay it flat on a plain, contrasting background, with no hands, hangers or props.',
  framing: 'The item appears cropped or too small. Center the whole item and leave a margin around the edges.',
  angle: 'The item appears off-center or angled. Photograph it straight on, with both sides visible and sleeves laid flat.',
  review: 'This saved photo produced an unreliable 3D preview. Replace it with a straight-on photo of the whole item on a plain background.',
};

type Result = { usable: string[]; rejected: { url: string; issue: TryOnPhotoIssue }[] };

// This specific catalog image was reviewed after it produced a broken preview.
// A replacement image is assessed independently.
const reviewedPhoto = /(?:266a2553-06ab-47e0-922c-cfe52b3767c5|9bf98990-7cb9-4224-8039-481b9cd3df08)(?:[./?#]|$)/i;

export function inspectTryOnPixels({ data, width, height }: ImageData, upperBody = false): TryOnPhotoIssue | undefined {
  const mask = new Uint8ClampedArray(data);
  const bounds = garmentMask(mask, width, height);
  if (!bounds) return 'background';
  if (hasGarmentTransparency(data, width, height)) return;
  let outside = 0, edges = 0;
  const delta = (a: number, b: number) => Math.hypot(data[a] - data[b], data[a + 1] - data[b + 1], data[a + 2] - data[b + 2]);
  for (let y = 1; y < height - 4; y += 2) {
    for (let x = 1; x < width - 4; x += 2) {
      const i = (y * width + x) * 4;
      const right = i + 16, below = i + width * 16;
      if (mask[i + 3] || mask[right + 3] || mask[below + 3] ||
          data[i + 3] < 240 || data[right + 3] < 240 || data[below + 3] < 240) continue;
      outside++;
      if (Math.max(delta(i, right), delta(i, below)) > 26) edges++;
    }
  }
  if (outside >= width * height * .025 && edges / outside > .36) return 'background';
  const { left, top, width: itemWidth, height: itemHeight } = bounds;
  const right = width - left - itemWidth;
  const bottom = height - top - itemHeight;
  const touches = [left, right, top, bottom].filter(gap => gap < 2).length;
  if (touches >= 2 || itemWidth < width * .32 || itemHeight < height * .37) return 'framing';
  if (Math.abs(left - right) > width * .35 || (upperBody && itemWidth / itemHeight < .42)) return 'angle';
}

async function inspectPhoto(url: string, signal: AbortSignal | undefined, upperBody: boolean): Promise<TryOnPhotoIssue | undefined> {
  if (reviewedPhoto.test(url)) return 'review';
  const img = new Image();
  if (!url.startsWith('blob:')) img.crossOrigin = 'anonymous';
  const cancel = () => { img.removeAttribute('src'); };
  signal?.addEventListener('abort', cancel, { once: true });
  const timeout = window.setTimeout(cancel, 8000);
  try {
    img.src = url;
    await img.decode();
    if (Math.min(img.naturalWidth, img.naturalHeight) < 240) return 'resolution';
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 240 / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'unreadable';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return inspectTryOnPixels(ctx.getImageData(0, 0, canvas.width, canvas.height), upperBody);
  } catch {
    return 'unreadable';
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}

export async function inspectTryOnPhotos(photos: readonly string[], signal?: AbortSignal, upperBody = false): Promise<Result> {
  const result: Result = { usable: [], rejected: [] };
  for (const url of photos) {
    if (signal?.aborted) break;
    const issue = await inspectPhoto(url, signal, upperBody);
    if (issue) result.rejected.push({ url, issue });
    else result.usable.push(url);
  }
  return result;
}
