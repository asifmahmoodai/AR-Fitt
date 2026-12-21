import { estimateEyewearPhoto } from './eyewearPhoto';

function fixture(dark = false) {
  const width = 160, height = 100;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const left of [24, 85]) {
    for (let y = 34; y < 68; y++) for (let x = left; x < left + 51; x++) {
      const rim = y < 38 || y >= 64 || x < left + 4 || x >= left + 47;
      if (rim || dark) data.set(rim ? [80, 25, 42, 255] : [32, 35, 42, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height, colorSpace: 'srgb' } as ImageData;
}

test.each([false, true])('samples the frame and distinguishes dark lenses (%s)', dark => {
  expect(estimateEyewearPhoto(fixture(dark), 'Demo glasses')).toEqual({
    frame: 'rectangle', color: '#50192a', lens: dark ? 'dark' : 'clear', tint: dark ? '#20232a' : '#000000',
  });
});

test('skips unreliable photos so they do not override catalog settings', () => {
  const photo = fixture();
  photo.data.set([20, 30, 50, 255], 0);
  expect(estimateEyewearPhoto(photo, 'Demo glasses')).toBeUndefined();
});
