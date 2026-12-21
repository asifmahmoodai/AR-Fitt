import { garmentMask, hasGarmentTransparency } from './catalogPhoto';

test('keeps the original PNG alpha, including translucent edges and separate fabric details', () => {
  const width = 20, height = 18;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 4; y <= 15; y++) {
    for (let x = 3; x <= 16; x++) {
      rgba[(y * width + x) * 4 + 3] = x === 3 ? 18 : 255;
    }
  }
  rgba[(2 * width + 10) * 4 + 3] = 190;
  const original = rgba.slice();
  expect(hasGarmentTransparency(rgba, width, height)).toBe(true);
  expect(garmentMask(rgba, width, height)).toEqual({ left: 3, top: 2, width: 14, height: 14 });
  expect(rgba).toEqual(original);
});

test('finds existing edge alpha on a tightly cropped image', () => {
  const pixels = new Uint8ClampedArray(100 * 100 * 4).fill(255);
  for (let x = 47; x < 53; x++) pixels[x * 4 + 3] = 115;
  expect(garmentMask(pixels, 100, 100)).toEqual({ left: 0, top: 0, width: 100, height: 100 });
  expect(pixels[49 * 4 + 3]).toBe(115);
});
