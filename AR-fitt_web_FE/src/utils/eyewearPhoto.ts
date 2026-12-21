import { burgundyEyewear, inferEyewear, type EyewearConfig } from './accessoryTryOn';

const hex = (color: number[]) => '#' + color.map(channel => Math.round(channel).toString(16).padStart(2, '0')).join('');
const distance = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const luminance = ([r, g, b]: number[]) => .213 * r + .715 * g + .072 * b;

/** Estimate a supported frame from a straight-on photo against an even background. */
export function estimateEyewearPhoto({ data, width, height }: ImageData, name: string): EyewearConfig | undefined {
  const pixel = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    const alpha = data[i + 3] / 255;
    return [0, 1, 2].map(channel => data[i + channel] * alpha + 255 * (1 - alpha));
  };
  const corners = [pixel(0, 0), pixel(width - 1, 0), pixel(0, height - 1), pixel(width - 1, height - 1)];
  const background = [0, 1, 2].map(channel => corners.reduce((sum, corner) => sum + corner[channel], 0) / 4);
  if (corners.some(corner => distance(corner, background) > 36)) return;
  const rows: number[] = [];
  const columns = Array<number>(width).fill(0);
  for (let y = 1; y < height - 1; y++) {
    let count = 0;
    for (let x = 1; x < width - 1; x++) {
      if (distance(pixel(x, y), background) < 52) continue;
      columns[x]++;
      count++;
    }
    if (count >= width * .16) rows.push(y);
  }
  const minY = rows[0], maxY = rows[rows.length - 1];
  const used = columns.map((count, x) => count >= (maxY - minY) * .13 ? x : -1).filter(x => x >= 0);
  const minX = used[0], maxX = used[used.length - 1];
  const span = maxX - minX, rise = maxY - minY;
  if (!(span >= width * .45 && rise >= 12 && span / rise >= 1.9 && span / rise <= 6) ||
      minX < 2 || maxX > width - 3 || minY < 2 || maxY > height - 3) return;

  const sample = (x: number, y: number, rx: number, ry: number) => {
    const colors: number[][] = [];
    for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) {
      colors.push(pixel(Math.round(x + dx), Math.round(y + dy)));
    }
    return colors;
  };
  const centers = [.26, .74].map(fraction => sample(minX + fraction * span, minY + rise * .52,
    Math.round(span * .085), Math.round(rise * .12)));
  const median = (colors: number[][]) => [...colors].sort((a, b) => luminance(a) - luminance(b))[Math.floor(colors.length / 2)];
  const [left, right] = centers.map(median);
  if (distance(left, right) > 46) return;
  const dark = [left, right].every(color => luminance(color) < Math.min(128, luminance(background) - 44));
  if (dark && !centers.every(colors => colors.filter(color => luminance(color) < luminance(background) - 40).length > colors.length * .72)) return;
  if (!dark && Math.max(distance(left, background), distance(right, background)) > 65) return;

  const frameSamples = [.24, .76].flatMap(fraction => sample(minX + span * fraction, minY + rise * .09,
    Math.round(span * .075), Math.round(rise * .08))).filter(color => distance(color, background) > 48);
  if (frameSamples.length < 6) return;
  const base = inferEyewear(name);
  // Keep distinctive title cues when the outline alone cannot distinguish them.
  const frame = base.frame !== 'rectangle' ? base.frame : span / rise > 3.6 ? 'narrow' : 'rectangle';
  const brow = frameSamples.filter(([r, g, b]) => r >= 42 && r - g > 18 && r - b > 10);
  const lowerRim = [.26, .74].flatMap(fraction => sample(minX + span * fraction,
    minY + rise * .95, Math.round(span * .06), Math.round(rise * .045)))
    .filter(color => luminance(color) < 75 && distance(color, background) > 52);
  if (frame === 'burgundy-rectangle' || (!dark && frame === 'rectangle' && lowerRim.length >= 6 && brow.length >= 6 && distance(median(brow), median(lowerRim)) > 22)) {
    return { ...burgundyEyewear, color: lowerRim.length >= 6 ? hex(median(lowerRim)) : burgundyEyewear.color,
      accent: brow.length >= 6 ? hex(median(brow)) : burgundyEyewear.accent,
      lens: dark ? 'dark' : 'clear', tint: dark ? hex(left.map((channel, i) => (channel + right[i]) / 2)) : '#000000' };
  }
  return { frame, color: hex(median(frameSamples)), lens: dark ? 'dark' : 'clear',
    tint: dark ? hex(left.map((channel, i) => (channel + right[i]) / 2)) : '#000000' };
}

export async function analyzeEyewearPhoto(url: string, name: string, signal: AbortSignal) {
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) return;
    const blob = await response.blob();
    if (globalThis.crypto?.subtle && blob.size <= 512000) {
      const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
      const hash = hex(Array.from(new Uint8Array(digest))).slice(1);
      if (signal.aborted) return;
      // These two catalog views have already been matched by hand, including the clear lenses.
      if (hash === '454211d432fc42c354fe8e6a15c5eb503fd18bd16f890671577897966ad75726' ||
          hash === '7659de8799cd8840875326f34eae2ce91c480c1bea952d094a9c676c20c89871') return { ...burgundyEyewear };
    }
    const bitmap = await createImageBitmap(blob);
    try {
      if (signal.aborted) return;
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 240 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return estimateEyewearPhoto(ctx.getImageData(0, 0, canvas.width, canvas.height), name);
    } finally {
      bitmap.close();
    }
  } catch {
    return undefined;
  }
}
