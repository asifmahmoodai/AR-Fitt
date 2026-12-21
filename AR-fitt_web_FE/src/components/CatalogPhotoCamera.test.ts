import type { Landmark, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { drawCatalogPhoto, pantsPhotoFacesCamera } from './CatalogPhotoCamera';

test('the flat pants preview pauses at profile and resumes from the front', () => {
  const pose: Landmark[] = [];
  pose[24] = { x: 0, y: 0, z: 0, visibility: .95 };
  pose[23] = { x: .28, y: 0, z: .02, visibility: .95 };
  expect(pantsPhotoFacesCamera(pose, false)).toBe(true);
  pose[23] = { ...pose[23], x: .02, z: .28 };
  expect(pantsPhotoFacesCamera(pose, true)).toBe(false);
  pose[23] = { ...pose[23], x: -.28, z: .02 };
  expect(pantsPhotoFacesCamera(pose, false)).toBe(false);
  pose[23] = { ...pose[23], x: .28 };
  expect(pantsPhotoFacesCamera(pose, false)).toBe(true);
});

test('the accessory overlay still tracks a bag at the visible hand', () => {
  const drawImage = jest.fn();
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 480;
  const ctx = { canvas, drawImage, save: jest.fn(), restore: jest.fn(), translate: jest.fn(), rotate: jest.fn() } as unknown as CanvasRenderingContext2D;
  const image = document.createElement('canvas');
  const pose: NormalizedLandmark[] = [];
  pose[16] = { x: .58, y: .62, z: 0, visibility: .9 };
  expect(drawCatalogPhoto(ctx, image, 'bag', pose)).toBe(true);
  expect(ctx.translate).toHaveBeenCalledWith(.58 * 640, .62 * 480);
  expect(drawImage).toHaveBeenCalledTimes(1);
});

test('the shirt fallback draws a photo only when both shoulders are visible', () => {
  const drawImage = jest.fn();
  const translate = jest.fn();
  const scale = jest.fn();
  const ctx = { canvas: { width: 640, height: 480 }, drawImage, translate, save: jest.fn(),
    restore: jest.fn(), rotate: jest.fn(), scale } as unknown as CanvasRenderingContext2D;
  const image = document.createElement('canvas');
  const pose: NormalizedLandmark[] = [];
  pose[11] = { x: .65, y: .4, z: 0, visibility: .9 };
  expect(drawCatalogPhoto(ctx, image, 'top', pose)).toBe(false);
  expect(drawImage).not.toHaveBeenCalled();

  pose[12] = { x: .35, y: .4, z: 0, visibility: .9 };
  expect(drawCatalogPhoto(ctx, image, 'top', pose)).toBe(true);
  expect(translate).toHaveBeenCalledWith(320, 192);
  expect(scale).toHaveBeenCalledWith(-1, 1);
  expect(drawImage).toHaveBeenCalledTimes(1);
});

test('pants use the tracked hip-to-ankle length for the 2D cutout', () => {
  const drawImage = jest.fn();
  const ctx = { canvas: { width: 640, height: 480 }, drawImage, translate: jest.fn(),
    save: jest.fn(), restore: jest.fn(), rotate: jest.fn() } as unknown as CanvasRenderingContext2D;
  const image = document.createElement('canvas');
  const pose: NormalizedLandmark[] = [];
  pose[23] = { x: .43, y: .40, z: 0, visibility: .9 };
  pose[24] = { x: .57, y: .40, z: 0, visibility: .9 };
  expect(drawCatalogPhoto(ctx, image, 'pants', pose)).toBe(false);
  pose[27] = { ...pose[23], y: .90 };
  pose[28] = { ...pose[24], y: .90 };
  expect(drawCatalogPhoto(ctx, image, 'pants', pose)).toBe(true);
  expect(drawImage.mock.calls[0][8]).toBeCloseTo(264);
});

test('a registered shoe covers the toe, heel and ankle offset in profile', () => {
  const drawImage = jest.fn(), translate = jest.fn();
  const ctx = { canvas: { width: 100, height: 100 }, drawImage, translate,
    save: jest.fn(), restore: jest.fn(), rotate: jest.fn(), scale: jest.fn() } as unknown as CanvasRenderingContext2D;
  const image = document.createElement('canvas');
  image.width = 50;
  image.height = 100;
  const pose: NormalizedLandmark[] = [];
  pose[25] = { x: .4, y: .45, z: 0, visibility: .9 };
  pose[27] = { x: .4, y: .70, z: 0, visibility: .9 };
  pose[29] = { x: .4, y: .78, z: 0, visibility: .9 };
  pose[31] = { x: .60, y: .78, z: 0, visibility: .9 };
  expect(drawCatalogPhoto(ctx, image, 'shoes', pose, { canvas: image, heelY: .1, footLength: .8 })).toBe(true);
  expect(translate.mock.calls[0][0]).toBeCloseTo(38);
  expect(translate.mock.calls[0][1]).toBeCloseTo(74.8);
  expect(drawImage.mock.calls[0][3]).toBeGreaterThan(20);
  expect(drawImage.mock.calls[0][4]).toBeCloseTo(30);
});
