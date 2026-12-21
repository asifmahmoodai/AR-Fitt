import { render, screen } from '@testing-library/react';
import CameraPopUp from './cameraPopUp';
import { getAccessoryPreview } from '../utils/accessoryTryOn';
import { tryOnPrompt } from '../utils/ikawnMirror';

jest.mock('./ThreeGarmentCamera', () => ({
  __esModule: true,
  default: ({ preparedPhoto, onGraphicsUnavailable }: {
    preparedPhoto?: HTMLCanvasElement;
    onGraphicsUnavailable: () => void;
  }) => <button onClick={onGraphicsUnavailable}>3D garment texture: {preparedPhoto?.width}</button>,
}));
jest.mock('./CatalogPhotoCamera', () => ({
  __esModule: true,
  default: ({ preparedPhoto }: { preparedPhoto?: HTMLCanvasElement }) => (
    <div>Photo fallback: {preparedPhoto?.width}</div>
  ),
}));
jest.mock('./IKawnGarmentCamera', () => ({
  __esModule: true,
  default: ({ productId }: { productId: string }) => <div>Cloud preview for {productId}</div>,
}));
jest.mock('./AccessoryCamera', () => ({ __esModule: true, default: () => null }));

test.each(['shirt-1', undefined])('clothing opens iKawn for catalog and personal references (%s)', productId => {
  const preparedPhoto = document.createElement('canvas');
  render(<CameraPopUp open fit="top" productName="Shirt" cloudProductId={productId} photos={[]}
    preparedPhoto={preparedPhoto} onClose={jest.fn()} onUnavailable={jest.fn()} />);
  expect(screen.getByText(productId ? 'Cloud preview for shirt-1' : 'Cloud preview for')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /3D garment texture/ })).toBeNull();
  expect(screen.queryByText(/Photo fallback/)).toBeNull();
});

test('catalog glasses prefer iKawn even when a local eyewear configuration exists', () => {
  render(<CameraPopUp open fit="glasses" productName="Rectangle Frames" cloudProductId="frames-1"
    accessory={getAccessoryPreview('glasses', 'Rectangle Frames', 'Glasses')}
    photos={['https://example.test/frames.jpg']} onClose={jest.fn()} />);
  expect(screen.getByText('Cloud preview for frames-1')).toBeTruthy();
  expect(tryOnPrompt('glasses', false)).toMatch(/lens transparency/);
});


test.each([
  ['Black Wool Beanie', /Never add a brim or visor/],
  ['SHS Snapback', /visor facing forward/],
  ['Los Angelas Hat', /full gold Los Angeles script, and white floral visor top/],
])('keeps the reference headwear silhouette for %s', (name, instruction) => {
  expect(tryOnPrompt('hat', false, name, 'Hats')).toMatch(instruction);
});

test('uses separate wearable placements for pearl huggies and a pendant set', () => {
  const pair = tryOnPrompt('earrings', false, 'Pearl Drop Earring Pair', 'Earrings Combination');
  expect(pair).toMatch(/small huggie hoop snugly around each pierced earlobe/);
  expect(pair).toMatch(/Do not add a necklace/);
  const set = tryOnPrompt('earrings', false, 'Pearl Pendant and Earring Set', 'Sets');
  expect(set).toMatch(/visible earlobe piercing/);
  expect(set).toMatch(/pendant centered just below the collarbone/);
  expect(set).not.toMatch(/Do not add a necklace/);
});


test('keeps the V-neck open and the inner back label out of sight for the frock', () => {
  const prompt = tryOnPrompt('dress', false, 'V-Neck Frock', 'Dresses');
  expect(prompt).toMatch(/wearer visible inside the V opening/);
  expect(prompt).toMatch(/labels behind the neck and out of sight/);
});


test('preserves the Black Heals design in live try-on', () => {
  const prompt = tryOnPrompt('shoes', false, 'Black Heals', 'Shoes');
  expect(prompt).toMatch(/heel height and shape/);
  expect(prompt).toMatch(/black strap layout and blue jeweled ornaments/);
});
