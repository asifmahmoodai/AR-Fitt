import { PerspectiveCamera, Vector3 } from 'three';
import { estimateEyewearLighting, unprojectEyewearPoint } from './eyewearAppearance';

test('perspective face points stay on the original camera pixels across depth', () => {
  const width = 640, height = 480, focal = 540;
  const camera = new PerspectiveCamera(2 * Math.atan(height / (2 * focal)) * 180 / Math.PI, width / height, .1, 5000);
  camera.position.z = focal;
  camera.updateMatrixWorld(true);
  for (const z of [-30, 0, 45]) {
    const pixel = unprojectEyewearPoint(new Vector3(), -76, 38, z, focal).project(camera);
    expect(pixel.x * width / 2).toBeCloseTo(-76);
    expect(pixel.y * height / 2).toBeCloseTo(38);
  }
});

test('webcam light follows the brighter side and rejects a single hot pixel', () => {
  const pixels = new Uint8ClampedArray([
    255,255,255,255, 32,32,32,255, 200,200,200,255, 200,200,200,255,
    32,32,32,255, 32,32,32,255, 200,200,200,255, 200,200,200,255,
  ]);
  const estimate = estimateEyewearLighting(pixels, 4);
  expect(estimate.keyX).toBeGreaterThan(.5);
  expect(estimate.exposure).toBeCloseTo(1.025, 2);
});
