import * as T from 'three';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { measureCapPose } from './capPose';

const points: Array<[number, number, number, number]> = [
  [10, 0, 8.261778, 4.481535], [33, -4.445859, 2.663991, 3.173422],
  [263, 4.445859, 2.663991, 3.173422], [127, -7.743095, 2.364999, -2.005167],
  [356, 7.743095, 2.364999, -2.005167], [168, 0, 3.271027, 5.236015],
  [1, 0, -1.126865, 7.475604],
];
const width = 640, height = 480;
const focal = 710;

test.each([[0, 0, false], [-.92, .42, false], [.92, .42, true], [0, .87, true]])(
  'seats the cap with yaw %s, pitch %s, row layout %s', (yaw, pitch, rowMajor) => {
    const rotation = new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, .18, 'YXZ'));
    const world = new T.Matrix4().compose(new T.Vector3(7, -3, -54), rotation, new T.Vector3(1, 1, 1));
    const face: NormalizedLandmark[] = [];
    for (const [index, x, y, z] of points) {
      const p = new T.Vector3(x, y, z).applyMatrix4(world);
      face[index] = { x: .5 + (p.x / -p.z * focal + 21) / width,
        y: .5 - (p.y / -p.z * focal - 10) / height, z: 0, visibility: 1 };
    }
    const matrix = rowMajor ? world.clone().transpose() : world;
    const fit = measureCapPose({ rows: 4, columns: 4, data: matrix.elements }, face, width, height);
    expect(fit?.rotation.angleTo(rotation)).toBeLessThan(1e-6);
    expect(fit?.position.distanceTo(new T.Vector3(0, 6.45, -2.7).applyMatrix4(world))).toBeLessThan(1e-6);
    expect(fit?.focal).toBeCloseTo(focal);
    expect(fit?.principal.x).toBeCloseTo(21);
    expect(fit?.principal.y).toBeCloseTo(-10);
  });

test('missing face matrix suppresses a misaligned preview', () => {
  expect(measureCapPose(undefined, [], width, height)).toBeUndefined();
});
