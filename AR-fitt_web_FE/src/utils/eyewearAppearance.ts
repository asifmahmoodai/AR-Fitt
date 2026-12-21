import { MathUtils, Vector3 } from 'three';

// The face tracker returns image-space XY and a nose-relative depth. Put
// each sample on its camera ray so reprojecting it preserves its image XY.
export function unprojectEyewearPoint(target: Vector3, x: number, y: number, z: number, focal: number) {
  const depthScale = 1 - z / focal;
  return target.set(x * depthScale, y * depthScale, z);
}

export function estimateEyewearLighting(pixels: Uint8ClampedArray, width: number) {
  const sides: [number[], number[]] = [[], []];
  for (let i = 0; i < pixels.length; i += 4) {
    const x = (i / 4) % width;
    const luma = (pixels[i] * .2126 + pixels[i + 1] * .7152 + pixels[i + 2] * .0722) / 255;
    sides[x < width / 2 ? 0 : 1].push(luma);
  }
  if (!sides[0].length || !sides[1].length) return { exposure: 1, keyX: 0 };
  const [left, right] = sides.map(values => {
    values.sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  });
  return {
    exposure: MathUtils.clamp(.72 + .67 * (left + right) / 2, .72, 1.3),
    keyX: MathUtils.clamp((right - left) * 2.5, -.8, .8),
  };
}
