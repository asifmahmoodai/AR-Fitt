import type { DressDrape } from './longGarmentMesh';
import type { CatalogFit } from './catalogFit';
import { inferShirtSleeves, loadCatalogFabric } from './catalogFabric';
import { loadGarmentPhotoReference } from './garmentPhotoReference';

export const fabricPatterns = {
  solid: 'Solid',
  vertical: 'Vertical stripes',
  horizontal: 'Horizontal stripes',
  dots: 'Dots',
  custom: 'Uploaded seamless swatch',
} as const;

export type FabricSettings = {
  pattern: keyof typeof fabricPatterns | 'auto';
  sleeves?: 'short' | 'long';
  neckline?: 'shirt' | 'tee' | 'open neck' | 'stand collar';
  color: string;
  accent: string;
  repeat: number;
  angle: number;
  swatch?: string;
  grain?: 'vertical';
  originalLens?: string;
};

const prefix = 'local-fabric:';
export const defaultFabric: FabricSettings = { pattern: 'solid', color: '#556275', accent: '#d3dbe0', repeat: 7, angle: 0 };

export function isFabricFit(fit?: CatalogFit) {
  return fit === 'top' || fit === 'dress' || fit === 'skirt' || fit === 'pants' || fit === 'shorts';
}

export function readFabricSettings(value?: string | null): FabricSettings | undefined {
  if (!value?.startsWith(prefix)) return;
  try {
    const data = JSON.parse(value.slice(prefix.length)) as FabricSettings;
    const hex = /^#[0-9a-f]{6}$/i;
    if ((data.pattern !== 'auto' && !Object.prototype.hasOwnProperty.call(fabricPatterns, data.pattern)) || !hex.test(data.color) || !hex.test(data.accent) ||
        !Number.isFinite(data.repeat) || data.repeat < 1 || data.repeat > 30 || !Number.isFinite(data.angle) || Math.abs(data.angle) > 90) return;
    if (data.sleeves !== undefined && !['short', 'long'].includes(data.sleeves)) return;
    if (data.neckline !== undefined && !['shirt', 'tee', 'open neck', 'stand collar'].includes(data.neckline)) return;
    if (data.grain !== undefined && data.grain !== 'vertical') return;
    if (data.pattern === 'custom' && (!data.swatch || data.swatch.length > 100000 ||
        !/^data:image\/(?:png|webp|jpeg);base64,[a-z0-9+/]+={0,2}$/i.test(data.swatch))) return;
    return data;
  } catch {
    return;
  }
}

export function writeFabricSettings(settings: FabricSettings) {
  return prefix + JSON.stringify(settings);
}

async function decodeSwatch(url: string, signal?: AbortSignal) {
  const image = new Image();
  image.src = url;
  await image.decode();
  signal?.throwIfAborted();
  return image;
}

export async function encodeSeamlessSwatch(file: File) {
  if (file.size > 8 * 1024 * 1024) throw new Error('Choose a square swatch under 8 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = await decodeSwatch(url);
    if (image.width !== image.height || image.width < 32) throw new Error('Use a square seamless swatch at least 32 pixels wide.');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0, 128, 128);
    return canvas.toDataURL('image/webp', .9);
  } finally { URL.revokeObjectURL(url); }
}

export const hexColor = (rgb: number[]) => '#' + rgb.map(value => Math.round(value).toString(16).padStart(2, '0')).join('');

function makeSampleSeamless(tile: HTMLCanvasElement) {
  const ctx = tile.getContext('2d');
  if (!ctx) return;
  const { width, height } = tile;
  const image = ctx.getImageData(0, 0, width, height);
  const feather = (horizontal: boolean) => {
    const span = horizontal ? width : height;
    const across = horizontal ? height : width;
    const border = Math.max(1, Math.floor(span * .075));
    for (let row = 0; row < across; row++) {
      for (let i = 0; i < border; i++) {
        const a = (horizontal ? row * width + i : i * width + row) * 4;
        const b = (horizontal ? row * width + width - 1 - i : (height - 1 - i) * width + row) * 4;
        for (let channel = 0; channel < 3; channel++) {
          const correction = (image.data[b + channel] - image.data[a + channel]) * .5 * (1 - i / border);
          image.data[a + channel] += correction;
          image.data[b + channel] -= correction;
        }
      }
    }
  };
  feather(true);
  feather(false);
  ctx.putImageData(image, 0, 0);
  return tile;
}

function opaqueRow(data: Uint8ClampedArray, width: number, row: number) {
  let left = width, right = -1, visible = 0;
  for (let x = 0; x < width; x++) {
    if (data[(row * width + x) * 4 + 3] < 128) continue;
    left = Math.min(left, x);
    right = x;
    visible++;
  }
  return { left, right, span: Math.max(0, right + 1 - left), visible };
}

/** Estimate the flare below the arms. Median row widths ignore stray hem tips and gaps. */
export function measureDressDrape(photo: HTMLCanvasElement): DressDrape | undefined {
  const context = photo.getContext('2d');
  const { width, height } = photo;
  if (!context || width < 24 || height < 48) return;
  const { data } = context.getImageData(0, 0, width, height);
  const medianWidth = (fractions: number[]) => {
    const widths = fractions.map(y => opaqueRow(data, width, Math.floor(height * y)))
      .filter(row => row.span > width * .18 && row.visible / row.span > .52)
      .map(row => row.span).sort((a, b) => a - b);
    return widths.length >= 3 ? widths[widths.length >> 1] : undefined;
  };
  const waist = medianWidth([.52, .55, .58, .61, .64, .67]);
  const hem = medianWidth([.77, .80, .83, .86, .89, .92]);
  if (!waist || !hem) return;
  return { hemWidth: .46 * Math.max(.93, Math.min(1.52, hem / waist)) };
}

function softenShoulderSpill(context: CanvasRenderingContext2D, width: number, height: number, color: string) {
  const channels = /^#([0-9a-f]{6})$/i.exec(color);
  if (!channels) return;
  const rgb = channels[1].match(/../g)!.map(channel => Number.parseInt(channel, 16));
  const brightest = Math.max(...rgb);
  if (brightest < 65 || brightest - Math.min(...rgb) < 30) return;
  const rows = Math.round(height * .25);
  const image = context.getImageData(0, 0, width, rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < width; x++) {
      if (x > width * .28 && x < width * .72) continue;
      const i = (y * width + x) * 4;
      const r = image.data[i], g = image.data[i + 1], b = image.data[i + 2];
      const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
      if (hi < brightest * .57 && hi - lo < 20) image.data[i + 3] *= .22;
    }
  }
  context.putImageData(image, 0, 0);
}

function collaredFrontCrop(photo: HTMLCanvasElement) {
  const { width, height } = photo;
  const data = photo.getContext('2d')?.getImageData(0, 0, width, height).data;
  if (!data) return;
  const center = Math.floor(width * .5);
  const runs = [.51, .59, .67, .73].flatMap(fraction => {
    const row = Math.floor((height - 1) * fraction);
    const visible = (x: number) => data[(row * width + x) * 4 + 3] >= 128;
    if (!visible(center)) return [];
    let left = center, right = center;
    while (left > 0 && visible(left - 1)) left--;
    while (right + 1 < width && visible(right + 1)) right++;
    const span = right - left + 1;
    return span >= width * .24 && span <= width * .82 ? [{ left, span }] : [];
  }).sort((a, b) => a.span - b.span);
  const middle = runs[Math.floor(runs.length / 2)];
  if (!middle) return;
  const padding = Math.round(middle.span * .10);
  const left = Math.max(0, middle.left - padding);
  return { left, width: Math.min(width - left, middle.span + 2 * padding) };
}

/** Keep the print in its photographed position across the front of a 3D top. */
export function createCutoutFrontPanel(photo: HTMLCanvasElement, fullLength = false, trimDressSleeves = false, garmentColor?: string, includeCollar = false) {
  const { width, height } = photo;
  const collarCrop = includeCollar && !fullLength ? collaredFrontCrop(photo) : undefined;
  const cropLeft = collarCrop?.left ?? width * (fullLength ? .02 : .18);
  const cropTop = height * (fullLength || includeCollar ? 0 : .06);
  const cropWidth = collarCrop?.width ?? width * (fullLength ? .96 : .64);
  const cropHeight = height * (fullLength ? 1 : includeCollar ? .96 : .90);
  const panel = document.createElement('canvas');
  panel.width = Math.max(1, Math.round(cropWidth));
  panel.height = Math.max(1, Math.round(cropHeight));
  const context = panel.getContext('2d');
  if (!context) return;
  if (fullLength) {
    const source = photo.getContext('2d');
    if (!source) return;
    const { data } = source.getImageData(0, 0, width, height);
    const rows = Array.from({ length: height }, (_, row) => opaqueRow(data, width, row));
    const nearby = Math.max(1, Math.round(height * .006));
    const bodyRows = rows.slice(Math.round(height * .56), Math.round(height * .67)).filter(row => row.span);
    const bodyWidths = bodyRows.map(row => row.span).sort((a, b) => a - b);
    const bodyWidth = bodyWidths[Math.floor(bodyWidths.length / 2)];
    const center = bodyRows.reduce((sum, row) => sum + (row.left + row.right) / 2, 0) / bodyRows.length;
    for (let row = 0; row < height; row++) {
      if (!rows[row].span) continue;
      const neighbors = rows.slice(Math.max(0, row - nearby), row + nearby + 1).filter(edge => edge.span);
      let left = Math.min(...neighbors.map(edge => edge.left));
      let right = Math.max(...neighbors.map(edge => edge.right));
      if (trimDressSleeves && bodyWidth && row < height * .55) {
        // Sleeves and the dress front share a mask. Keep the torso panel centered
        // on the dress body so an outer sleeve cannot widen the chest texture.
        const margin = bodyWidth * (.48 + .09 * Math.min(1, row / (height * .25)));
        left = Math.max(left, Math.floor(center - margin));
        right = Math.min(right, Math.ceil(center + margin));
      }
      if (right >= left) context.drawImage(photo, left, row, right + 1 - left, 1, 0, row, panel.width, 1);
    }
  } else {
    context.drawImage(photo, cropLeft, cropTop, cropWidth, cropHeight, 0, 0, panel.width, panel.height);
  }
  if (fullLength && trimDressSleeves && garmentColor) softenShoulderSpill(context, panel.width, panel.height, garmentColor);
  // Feather only the side edges, leaving the center print at full opacity.
  context.globalCompositeOperation = 'destination-in';
  const edge = context.createLinearGradient(0, 0, panel.width, 0);
  edge.addColorStop(0, 'transparent');
  edge.addColorStop(.09, 'black');
  edge.addColorStop(.91, 'black');
  edge.addColorStop(1, 'transparent');
  context.fillStyle = edge;
  context.fillRect(0, 0, panel.width, panel.height);
  return panel;
}

/** Isolate the upper garment before estimating sleeve length. A flared skirt is not part of that measurement. */
export function inferDressSleeves(photo: HTMLCanvasElement) {
  const context = photo.getContext('2d');
  const width = photo.width;
  const height = Math.round(photo.height * .58);
  if (!context || width < 12 || height < 20) return;
  const { data } = context.getImageData(0, 0, width, height);
  return inferShirtSleeves(data, width, { left: 0, top: 0, width, height });
}

/** Straps leave open skin or backdrop between two thin runs of fabric above the bodice. */
export function hasDressStraps(photo: HTMLCanvasElement) {
  const context = photo.getContext('2d');
  const { width, height } = photo;
  if (!context || width < 12 || height < 20) return false;

  const { data } = context.getImageData(0, 0, width, Math.ceil(height * .30));
  const measure = (fraction: number) => {
    const { span, visible } = opaqueRow(data, width, Math.floor(height * fraction));
    return { span, coverage: span ? visible / span : 0 };
  };
  // A flared skirt can be several times wider than the shoulder straps.
  // Compare their span to the filled bodice rather than the entire cutout.
  const bodice = [.15, .19, .23, .27].map(measure).filter(row => row.coverage > .73);
  if (bodice.length < 2) return false;
  const bodiceWidth = Math.max(...bodice.map(row => row.span));
  if (bodiceWidth < width * .13) return false;
  return [.025, .04, .055, .07, .085, .10].map(measure).filter(({ span, coverage }) =>
    span > bodiceWidth * .48 && coverage >= .06 && coverage < .57
  ).length >= 2;
}

/** Use the isolated garment's interior when detail is detected but no repeat tile was found. */
export function sampleCutoutFabric(photo: HTMLCanvasElement, color: string, bottoms: boolean, awayFromPlacket = false) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 128;
  const context = tile.getContext('2d');
  if (!context) return;
  const size = Math.min(photo.width, photo.height) * .28;
  const x = photo.width * (bottoms ? .27 : awayFromPlacket ? .38 : .5) - size / 2;
  const y = photo.height * .60 - size / 2;
  context.fillStyle = color;
  context.fillRect(0, 0, tile.width, tile.height);
  context.drawImage(photo, x, y, size, size, 0, 0, tile.width, tile.height);
  return makeSampleSeamless(tile);
}

export async function detectFabric(photos: readonly string[], signal: AbortSignal, bottoms = false, structuredFront: boolean | 'pattern' = false, usePhotoReference = false) {
  const reference = usePhotoReference && await loadGarmentPhotoReference(photos, signal, bottoms);
  if (reference) {
    const sampledTile = makeSampleSeamless(reference.tile);
    if (sampledTile) {
      return { ...defaultFabric, repeat: reference.repeat, sleeves: reference.sleeves,
        sampledTile, front: reference.panel, registeredFront: true, vest: reference.vest, cut: reference.cut,
        sleeveColor: reference.sleeveColor, collarColor: reference.collarColor, ribbing: reference.ribbing };
    }
  }
  if (signal.aborted) return;
  const photoInfo = await loadCatalogFabric(photos, signal, bottoms ? 'bottoms' : 'apparel', true, false, true, structuredFront);
  if (!photoInfo) return;
  const sampledTile = photoInfo.pattern && makeSampleSeamless(photoInfo.pattern);
  return { ...defaultFabric, repeat: sampledTile ? 5 : defaultFabric.repeat,
    color: hexColor(photoInfo.color), sleeves: photoInfo.sleeves, sampledTile, front: photoInfo.front,
    registeredFront: false, vest: undefined, cut: undefined, sleeveColor: undefined, ribbing: undefined,
    collarColor: photoInfo.collar && hexColor(photoInfo.collar) };
}

export async function buildFabricTile(settings: FabricSettings & { secondary?: string }, signal: AbortSignal) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = settings.color;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = settings.accent;
  switch (settings.pattern) {
    case 'vertical': ctx.fillRect(56, 0, 12, 128); break;
    case 'horizontal':
      ctx.fillRect(0, 48, 128, 44);
      if (settings.secondary) {
        ctx.fillStyle = settings.secondary;
        ctx.fillRect(0, 92, 128, 27);
      }
      break;
    case 'dots':
      ctx.beginPath(); ctx.arc(64, 64, 12, 0, 2 * Math.PI); ctx.fill(); break;
    case 'custom':
      if (!settings.swatch) throw new Error('Upload a seamless fabric swatch.');
      ctx.drawImage(await decodeSwatch(settings.swatch, signal), 0, 0, 128, 128);
      break;
  }
  return canvas;
}
