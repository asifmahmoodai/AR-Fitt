import { Color, MathUtils, Vector3 } from 'three';

// An intentionally bounded approximation of the camera's illumination. A
// colourful background can influence the result, but cannot recolour a shirt
// completely. Used only for the calibrated grey shirt.
export function greyShirtLight(pixels: Uint8ClampedArray, width: number): { tint: Vector3; keyX: number } {
  const rgb = new Vector3(), halves = [0, 0], counts = [0, 0];
  let count = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    const light = (r + g + b) / 3;
    if (light < 15 || light > 246 || pixels[i + 3] < 225) continue;
    // Chroma ratios are more stable than absolute intensity on different outfits.
    rgb.x += r / light; rgb.y += g / light; rgb.z += b / light;
    count++;
    const side = (i / 4) % width < width / 2 ? 0 : 1;
    halves[side] += light; counts[side]++;
  }
  if (count < 8) return { tint: new Vector3(1, 1, 1), keyX: -.28 };
  const tint = rgb.divideScalar(count).toArray();
  // Bounded gains in linear light; leave neutrals very close to the catalogue.
  const gains = tint.map(value => MathUtils.clamp(1 + (value - 1) * .83, .46, 1.45));
  const level = MathUtils.clamp((halves[0] + halves[1]) / count / 138, .55, 1.10);
  const keyX = counts.every(n => n > 4)
    ? MathUtils.clamp((halves[1] / counts[1] - halves[0] / counts[0]) / 140, -.62, .62)
    : -.28;
  return { tint: new Vector3(gains[0], gains[1], gains[2]).multiplyScalar(.48 + .52 * level), keyX };
}

export function greyShirtPalette(canvas: HTMLCanvasElement | undefined, neutral: Color) {
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return { dark: neutral.clone().multiplyScalar(.58), light: neutral.clone().multiplyScalar(1.28) };
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const values: { r: number; g: number; b: number; luma: number }[] = [];
  for (let i = 0; i < pixels.length; i += 64) {
    if (pixels[i + 3] < 220) continue;
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    values.push({ r, g, b, luma: r * .21 + g * .72 + b * .07 });
  }
  values.sort((a, b) => a.luma - b.luma);
  const pick = (p: number) => {
    const rgb = values[Math.floor((values.length - 1) * p)];
    return rgb ? new Color().setRGB(rgb.r / 255, rgb.g / 255, rgb.b / 255, 'srgb') : neutral.clone();
  };
  return { dark: pick(.26), light: pick(.74) };
}
