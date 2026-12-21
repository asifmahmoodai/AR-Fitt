import { buildFabricTile, createCutoutFrontPanel, hasDressStraps, inferDressSleeves, measureDressDrape, defaultFabric, detectFabric, readFabricSettings, writeFabricSettings } from './fabricSettings';
import { loadCatalogFabric } from './catalogFabric';

jest.mock('./catalogFabric', () => ({
  ...jest.requireActual('./catalogFabric'),
  loadCatalogFabric: jest.fn(), hasHorizontalStripes: jest.fn(), sampleHorizontalBands: jest.fn(),
}));
jest.mock('./catalogPhoto', () => ({ loadCatalogPhoto: jest.fn(async () => undefined) }));

test('product overrides preserve palette, repeat, angle, and the previous lens id', () => {
  const settings = { ...defaultFabric, pattern: 'vertical' as const, repeat: 12, angle: -15, originalLens: 'original' };
  expect(readFabricSettings(writeFabricSettings(settings))).toEqual(settings);
  expect(readFabricSettings(writeFabricSettings({ ...settings, repeat: 0 }))).toBeUndefined();
  expect(readFabricSettings('local-eyewear:{}')).toBeUndefined();
  expect(readFabricSettings(writeFabricSettings({ ...settings, pattern: 'custom', swatch: 'https://invalid.example/image.png' }))).toBeUndefined();
});

test('a saved cut can keep automatic photo fabric enabled', () => {
  const settings = { ...defaultFabric, pattern: 'auto' as const, sleeves: 'short' as const, neckline: 'shirt' as const };
  expect(readFabricSettings(writeFabricSettings(settings))).toEqual(settings);
});

test.each([
  ['Lines Dress Shirt', [197, 198, 197], '#c5c6c5'],
  ['Dot Shirt', [153, 169, 189], '#99a9bd'],
  ['V-Neck Frock', [31, 46, 70], '#1f2e46'],
])('%s keeps the sample tone and defaults to solid fabric', (_name, color, expected) => {
  (loadCatalogFabric as jest.Mock).mockResolvedValue({ color, sleeves: 'short', sparseDots: true });
  return expect(detectFabric(['shirt.png'], new AbortController().signal)).resolves.toMatchObject({
    pattern: 'solid', color: expected, sleeves: 'short',
  });
});

test('vertical stripes are painted in canvas without drawing a photo', async () => {
  const ctx = { fillRect: jest.fn(), drawImage: jest.fn() };
  const getContext = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  try {
    await buildFabricTile({ ...defaultFabric, pattern: 'vertical' }, new AbortController().signal);
    expect(ctx.fillRect).toHaveBeenNthCalledWith(1, 0, 0, 128, 128);
    expect(ctx.fillRect).toHaveBeenNthCalledWith(2, 56, 0, 12, 128);
    expect(ctx.drawImage).not.toHaveBeenCalled();
  } finally { getContext.mockRestore(); }
});

test('auto uses a sampled catalog swatch when extraction finds clean repeating fabric', async () => {
  const width = 16, height = 16;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([i % 251, 46, 70, 255], i);
  const ctx = { getImageData: jest.fn(() => ({ width, height, data })), putImageData: jest.fn() };
  const tile = document.createElement('canvas');
  tile.width = width;
  tile.height = height;
  const getContext = jest.spyOn(tile, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  try {
    const center = (8 * width + 8) * 4;
    const originalCenter = data.slice(center, center + 4);
    (loadCatalogFabric as jest.Mock).mockResolvedValue({ color: [31, 46, 70], pattern: tile });
    const result = await detectFabric(['/catalog/frock.png'], new AbortController().signal);
    expect(result?.sampledTile).toBe(tile);
    expect(result?.color).toBe('#1f2e46');
    expect(data.slice(center, center + 4)).toEqual(originalCenter);
    const left = (8 * width) * 4, right = (9 * width - 1) * 4;
    expect(Math.abs(data[left] - data[right])).toBeLessThanOrEqual(1);
    expect(ctx.putImageData).toHaveBeenCalledTimes(1);
  } finally { getContext.mockRestore(); }
});

test('projects one continuous high-resolution crop of the garment front', () => {
  const photo = document.createElement('canvas');
  photo.width = 600;
  photo.height = 500;
  const drawImage = jest.fn();
  const addColorStop = jest.fn();
  const context = {
    drawImage, createLinearGradient: jest.fn(() => ({ addColorStop })),
    fillRect: jest.fn(), globalCompositeOperation: 'source-over',
  };
  const mockedContext = jest.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(context as unknown as CanvasRenderingContext2D);
  try {
    const panel = createCutoutFrontPanel(photo);
    expect(panel?.width).toBe(384);
    expect(panel?.height).toBe(450);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(drawImage).toHaveBeenCalledWith(photo, 108, 30, 384, 450, 0, 0, 384, 450);
    expect(context.globalCompositeOperation).toBe('destination-in');
  } finally {
    mockedContext.mockRestore();
  }
});

test('frames a collared front by the torso instead of the outer sleeves', () => {
  const photo = document.createElement('canvas');
  photo.width = photo.height = 100;
  const data = new Uint8ClampedArray(100 * 100 * 4);
  for (let y = 0; y < 100; y++) {
    for (let x = 38; x < 78; x++) data[(y * 100 + x) * 4 + 3] = 255;
    for (let x = 2; x < 20; x++) data[(y * 100 + x) * 4 + 3] = 255;
  }
  const drawImage = jest.fn();
  const mockedContext = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    getImageData: () => ({ data }), drawImage, fillRect: jest.fn(),
    createLinearGradient: () => ({ addColorStop: jest.fn() }),
  } as unknown as CanvasRenderingContext2D);
  try {
    createCutoutFrontPanel(photo, false, false, undefined, true);
    expect(drawImage).toHaveBeenCalledWith(photo, 34, 0, 48, 96, 0, 0, 48, 96);
  } finally {
    mockedContext.mockRestore();
  }
});

test('detects two straps above a bodice and ignores a solid upper silhouette', () => {
  const photo = document.createElement('canvas');
  photo.width = photo.height = 100;
  const data = new Uint8ClampedArray(100 * 30 * 4);
  const mark = (row: number, start: number, end: number) => {
    for (let x = start; x < end; x++) data[(row * 100 + x) * 4 + 3] = 255;
  };
  for (let row = 0; row < 30; row++) {
    mark(row, 25, row < 13 ? 31 : 75);
    if (row < 13) mark(row, 69, 75);
  }
  const context = jest.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({ getImageData: () => ({ data }) } as unknown as CanvasRenderingContext2D);
  try {
    expect(hasDressStraps(photo)).toBe(true);
    for (let row = 0; row < 13; row++) mark(row, 31, 69);
    expect(hasDressStraps(photo)).toBe(false);
  } finally {
    context.mockRestore();
  }
});

test('recognizes thin straps on a dress with a much wider flared skirt', () => {
  const photo = document.createElement('canvas');
  photo.width = 278;
  photo.height = 353;
  const data = new Uint8ClampedArray(278 * 106 * 4);
  for (let y = 0; y < 106; y++) {
    for (let x = 80; x < (y < 35 ? 141 : 159); x++) {
      if (y < 35 && x > 83 && x < 137) continue;
      data[(y * 278 + x) * 4 + 3] = 255;
    }
  }
  const context = jest.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({ getImageData: () => ({ data }) } as unknown as CanvasRenderingContext2D);
  try {
    expect(hasDressStraps(photo)).toBe(true);
  } finally {
    context.mockRestore();
  }
});

test('classifies full sleeves above a dress skirt and excludes them from the front panel', () => {
  const photo = document.createElement('canvas');
  const width = photo.width = 180;
  const height = photo.height = 350;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const body = x >= 44 && x < 140;
      const arm = y < 160 && (x >= 6 && x < 25 || x >= 155 && x < 177);
      if (body || arm) data[(y * width + x) * 4 + 3] = 255;
    }
  }
  const drawImage = jest.fn();
  const context = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    getImageData: () => ({ data }),
    drawImage,
    createLinearGradient: () => ({ addColorStop: jest.fn() }),
    fillRect: jest.fn(),
  } as unknown as CanvasRenderingContext2D);
  try {
    expect(inferDressSleeves(photo)).toBe('long');
    createCutoutFrontPanel(photo, true, true);
    const shoulderRow = drawImage.mock.calls.find(call => call[2] === 90);
    expect(shoulderRow?.[1]).toBeGreaterThan(25);
    expect(shoulderRow?.[1] + shoulderRow?.[3]).toBeLessThan(155);
  } finally {
    context.mockRestore();
  }
});

test('a wider photographed skirt increases the inferred 3D hem width', () => {
  const photo = document.createElement('canvas');
  const width = photo.width = 100;
  const height = photo.height = 200;
  const data = new Uint8ClampedArray(width * height * 4);
  const context = jest.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({ getImageData: () => ({ data }) } as unknown as CanvasRenderingContext2D);
  function fillHem(extra: number) {
    data.fill(0);
    for (let y = 0; y < height; y++) {
      const half = 25 + (y > height * .75 ? extra : 0);
      for (let x = 50 - half; x < 50 + half; x++) data[(y * width + x) * 4 + 3] = 255;
    }
  }
  try {
    fillHem(0);
    expect(measureDressDrape(photo)?.hemWidth).toBeCloseTo(.46);
    fillHem(10);
    expect(measureDressDrape(photo)?.hemWidth).toBeCloseTo(.644);
  } finally {
    context.mockRestore();
  }
});
