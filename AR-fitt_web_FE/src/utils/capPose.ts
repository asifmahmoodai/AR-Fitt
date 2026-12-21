import * as T from 'three';
import type { Matrix, NormalizedLandmark } from '@mediapipe/tasks-vision';

// MediaPipe canonical face coordinates, in centimeters.
const anchors = [
  [10, 0, 8.261778, 4.481535],
  [33, -4.445859, 2.663991, 3.173422],
  [263, 4.445859, 2.663991, 3.173422],
  [127, -7.743095, 2.364999, -2.005167],
  [356, 7.743095, 2.364999, -2.005167],
  [168, 0, 3.271027, 5.236015],
  [1, 0, -1.126865, 7.475604],
] as const;

export function measureCapPose(matrix: Matrix | undefined, face: NormalizedLandmark[], width: number, height: number) {
  if (!matrix || matrix.rows !== 4 || matrix.columns !== 4 ||
      matrix.data.length !== 16 || !matrix.data.every(Number.isFinite)) return;
  const pose = new T.Matrix4().fromArray(matrix.data);
  const affineEnd = (indices: number[]) => indices.every(i => Math.abs(matrix.data[i]) < 1e-5);
  if (!affineEnd([3, 7, 11])) {
    if (!affineEnd([12, 13, 14])) return;
    pose.transpose();
  }
  if (Math.abs(matrix.data[15] - 1) > 1e-4 || pose.determinant() < .001) return;
  const position = new T.Vector3(), rotation = new T.Quaternion(), scale = new T.Vector3();
  pose.decompose(position, rotation, scale);
  if (position.z >= -1) return;
  const samples = anchors.flatMap(([index, x, y, z]) => {
    const point = new T.Vector3(x, y, z).applyMatrix4(pose);
    const seen = face[index];
    if (!seen || point.z >= -1 || !Number.isFinite(seen.x) || !Number.isFinite(seen.y)) return [];
    return [{ projected: new T.Vector2(point.x, point.y).divideScalar(-point.z),
      observed: new T.Vector2((seen.x - .5) * width, (.5 - seen.y) * height) }];
  });
  if (samples.length < 4) return;
  const center = new T.Vector2(), pixels = new T.Vector2();
  for (const sample of samples) {
    center.add(sample.projected);
    pixels.add(sample.observed);
  }
  center.divideScalar(samples.length);
  pixels.divideScalar(samples.length);
  let variance = 0, covariance = 0;
  for (const sample of samples) {
    sample.projected.sub(center);
    variance += sample.projected.lengthSq();
    covariance += sample.projected.dot(sample.observed.sub(pixels));
  }
  const focal = covariance / variance;
  if (!Number.isFinite(focal) || focal < height * .45 || focal > height * 4) return;
  const principal = pixels.addScaledVector(center, -focal);
  const capSize = 15.48619 * 1.22 / 1.24;
  position.set(0, 6.45, -2.7).applyMatrix4(pose);
  return { position, rotation, scale: scale.multiplyScalar(capSize), focal, principal };
}
