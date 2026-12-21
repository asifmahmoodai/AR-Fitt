import { greyShirtLight } from './greyShirtLighting';

const patch = (left: number[], right = left) => Uint8ClampedArray.from(
  Array.from({ length: 8 }, () => [...left, 255, ...right, 255]).flat(),
);

test('neutral light leaves the catalogue colour neutral and avoids a side bias', () => {
  const result = greyShirtLight(patch([138, 138, 138]), 2);
  expect(result.tint.toArray()).toEqual([1, 1, 1]);
  expect(result.keyX).toBe(0);
});

test('very blue light gives bounded, dimmer blue-lit cloth rather than changing its colour outright', () => {
  const result = greyShirtLight(patch([15, 55, 165]), 2);
  expect(result.tint.z).toBeGreaterThan(result.tint.x);
  expect(result.tint.x).toBeGreaterThan(.30);
  expect(result.tint.z).toBeLessThan(1.45);
});

test('the light direction follows the bright side and a dark frame uses neutral fallback', () => {
  expect(greyShirtLight(patch([60, 60, 60], [200, 200, 200]), 2).keyX).toBeCloseTo(.62);
  expect(greyShirtLight(patch([0, 0, 0]), 2).tint.toArray()).toEqual([1, 1, 1]);
});
