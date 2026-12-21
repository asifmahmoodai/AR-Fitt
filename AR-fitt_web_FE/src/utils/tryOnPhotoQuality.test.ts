import { inspectTryOnPhotos, inspectTryOnPixels } from './tryOnPhotoQuality';

function image(left: number, right: number, top: number, bottom: number) {
  const width = 100, height = 100;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = x >= left && x <= right && y >= top && y <= bottom ? 40 : 225;
      data.set([value, value, value, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height } as ImageData;
}

test('a complete centered item on a contrasting background is accepted', () => {
  expect(inspectTryOnPixels(image(25, 75, 13, 87), true)).toBeUndefined();
});

test('a small item is flagged for framing advice', () => {
  expect(inspectTryOnPixels(image(42, 58, 35, 66), true)).toBe('framing');
});

test('the reviewed Be Bright image is held for replacement', async () => {
  const url = '/itemImage/531b432b-a899-4a06-a81c-ad5650f4a703/266a2553-06ab-47e0-922c-cfe52b3767c5';
  await expect(inspectTryOnPhotos([url])).resolves.toEqual({ usable: [], rejected: [{ url, issue: 'review' }] });
});
