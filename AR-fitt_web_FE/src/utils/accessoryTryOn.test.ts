import { burgundyEyewear, getAccessoryPreview, inferEyewear, readEyewearConfig, writeEyewearConfig } from './accessoryTryOn';

test.each([
  ['White Narrow Rectangular Sunglasses', 'narrow', 'dark'],
  ['Burgundy Brow Rectangle Frames', 'burgundy-rectangle', 'clear'],
  ['Black Cat-Eye Sunglasses', 'cat-eye', 'dark'],
  ['Classic Black Optical Frames', 'optical', 'clear'],
  ['Warm Brown Round Frames', 'round', 'clear'],
  ['Matte Black Rectangle Frames', 'rectangle', 'clear'],
])('infers settings for %s', (name, frame, lens) => {
  expect(inferEyewear(name)).toMatchObject({ frame, lens });
});

test('saved admin settings override the title and preserve both colors', () => {
  const saved = { frame: 'cat-eye', color: '#65412c', lens: 'dark', tint: '#223344' } as const;
  const value = writeEyewearConfig(saved);
  expect(readEyewearConfig(value)).toEqual(saved);
  expect(getAccessoryPreview('glasses', 'Round Frames', 'Eyewear', value)).toEqual({ kind: 'glasses', ...saved });
});

test('unrelated and malformed legacy lens IDs are ignored', () => {
  expect(readEyewearConfig('local-accessory:black-glasses')).toBeUndefined();
  expect(readEyewearConfig('arfitt-eyewear:cat-eye,invalid,dark,#223344')).toBeUndefined();
});

test('preserves the two-tone finish and upgrades legacy burgundy records', () => {
  expect(readEyewearConfig(writeEyewearConfig(burgundyEyewear))).toEqual(burgundyEyewear);
  expect(readEyewearConfig('arfitt-eyewear:burgundy-rectangle,#60212d,clear,#000000')).toEqual(burgundyEyewear);
});
