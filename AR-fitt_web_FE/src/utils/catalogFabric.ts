import { garmentMask } from './catalogPhoto';

export type FabricColor = [number, number, number];
type Sample = { color: FabricColor; x: number; y: number; weight: number };
type Area = readonly [number, number, number, number];

const torso: Area = [.24, .25, .76, .87];
const crown: Area = [.25, .16, .75, .55];
const visor: Area = [.28, .62, .72, .88];
const legs: Area = [.20, .24, .80, .91];
const distance = (a: FabricColor, b: FabricColor) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);


function measure(samples: Sample[], background: FabricColor[], masked: boolean, baseline?: FabricColor) {
    const colors = new Map<string, { color: FabricColor; count: number }>();
    for (const { color, weight } of samples) {
        const key = color.map(channel => Math.round(channel / 20)).join(',');
        const bin = colors.get(key);
        if (bin) bin.count += weight;
        else colors.set(key, { color, count: weight });
    }
    const total = samples.reduce((sum, sample) => sum + sample.weight, 0);
    const ranked = Array.from(colors.values()).sort((a, b) => b.count - a.count).slice(0, 18);
    const candidates = ranked.map(({ color }) => {
        const neighbors = samples.filter(sample => distance(color, sample.color) < 35);
        const support = neighbors.reduce((sum, sample) => sum + sample.weight, 0);
        const cells = new Set(neighbors.map(sample => `${Math.floor(sample.x / .125)},${Math.floor(sample.y / .125)}`));
        const backdrop = !masked && background.some(edge => distance(edge, color) < 30);
        const score = support * (1 + Math.min(12, cells.size) / 20) * (backdrop ? .29 : 1);
        return { neighbors, support, score, backdrop };
    }).sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (!best || best.support < total * .10 || (baseline && (best.support < total * .43 || best.backdrop))) return baseline;
    if (!masked && best.backdrop && best.support < total * .58) return baseline;
    return [0, 1, 2].map(channel => {
        const values = best.neighbors.map(sample => sample.color[channel]).sort((a, b) => a - b);
        return values[values.length >> 1];
    }) as FabricColor;
}

type GarmentBounds = { left: number; top: number; width: number; height: number };

function rowExtent(mask: Uint8ClampedArray, stride: number, bounds: GarmentBounds, fraction: number) {
    const y = bounds.top + Math.round((bounds.height - 1) * fraction);
    const center = bounds.left + (bounds.width - 1) / 2;
    let left = Infinity, right = -Infinity;
    for (let x = bounds.left; x < bounds.left + bounds.width; x++) {
        if (mask[(y * stride + x) * 4 + 3] < 220) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
    }
    return { left, right, l: center - left, r: right - center };
}

function hasLowerSleeve(mask: Uint8ClampedArray, stride: number, bounds: GarmentBounds) {
    const { left, top, width, height } = bounds;
    // Scan outwards from the torso and look for a substantial cuff across a gap.
    // Multiple rows suppress isolated props, shadows, and edge fragments.
    const hasCuff = (fraction: number, side: number) => {
        const y = top + Math.round((height - 1) * fraction);
        const center = Math.round(left + width * .5);
        const gapThreshold = width * .045;
        const cuffThreshold = width * .07;
        let torsoSeen = false, gap = 0, cuff = 0, separated = false;
        for (let x = center; x >= left && x < left + width; x += side) {
            if (mask[(y * stride + x) * 4 + 3] >= 128) {
                if (separated) {
                    if (gap > width * .025 && cuff < cuffThreshold) cuff = 0;
                    if (++cuff >= cuffThreshold) return true;
                } else if (torsoSeen && gap >= gapThreshold) {
                    separated = true;
                    cuff = 1;
                }
                torsoSeen = true;
                gap = 0;
            } else if (torsoSeen) {
                gap++;
            }
        }
        return false;
    };
    const centerLeft = left + Math.round(width * .38);
    const centerRight = left + Math.round(width * .62);
    const lowerEdges = [.77, .81, .85, .89, .93, .96];
    const cuffsBelowHem = lowerEdges.filter(fraction => {
        const y = top + Math.round((height - 1) * fraction);
        const count = (start: number, end: number) => {
            let opaque = 0;
            for (let x = start; x < end; x++) {
                if (mask[(y * stride + x) * 4 + 3] >= 128) opaque++;
            }
            return opaque;
        };
        // Cropped sweaters can have both cuffs below an empty center, with no torso to scan from.
        return count(centerLeft, centerRight) < width * .025 &&
            count(left, centerLeft) >= width * .065 &&
            count(centerRight, left + width) >= width * .065;
    }).length >= 2;

    return cuffsBelowHem || [-1, 1].some(side => [.67, .70, .73, .76, .79, .82, .85]
        .filter(fraction => hasCuff(fraction, side)).length >= 2);
}

export function inferShirtSleeves(mask: Uint8ClampedArray, width: number, bounds: GarmentBounds) {
    if (hasLowerSleeve(mask, width, bounds)) return 'long' as const;
    const widths = (fractions: number[]) => fractions.map(fraction => {
        const row = rowExtent(mask, width, bounds, fraction);
        return (row.l + row.r) / bounds.width;
    });
    const shoulder = Math.max(...widths([.14, .18, .22, .26, .30, .34, .38]));
    const middle = widths([.46, .50, .54, .58]);
    const lower = Math.max(...widths([.67, .72, .77]));
    const narrowing = middle.filter(value => shoulder - value > .115).length;
    // Short sleeves widen the shoulders and end above the middle of the garment.
    const upperRows = [.18, .22, .26, .30, .34, .38].map(y => rowExtent(mask, width, bounds, y));
    const torsoRows = [.49, .54, .59].map(y => rowExtent(mask, width, bounds, y));
    const bothCuffsEnd = (['l', 'r'] as const).every(side => {
        const outer = Math.max(...upperRows.map(row => row[side]));
        return torsoRows.filter(row => outer - row[side] > bounds.width * .052).length >= 2;
    });
    if (shoulder > .57 && narrowing >= 3 && (bounds.width / bounds.height > .73 || bothCuffsEnd)) return 'short' as const;
    // Long sleeves photographed away from the body extend well into the lower half.
    const midWidth = Math.min(...middle);
    const lateNarrowing = midWidth - Math.max(...widths([.74, .78, .82]));
    if (lower - shoulder > .14 || (midWidth > .80 && lateNarrowing > .17) ||
        (lower > .82 && midWidth > .83 && shoulder < .94)) return 'long' as const;
}

function resemblesCloth(color: FabricColor, r: number, g: number, b: number) {
    return distance(color, [r, g, b]) < 61 &&
        Math.hypot(r - g - (color[0] - color[1]), b - g - (color[2] - color[1])) < 25;
}

export function recoverClothSilhouette(data: ImageData, color: FabricColor) {
    const { width, height } = data;
    const mask = new Uint8ClampedArray(data.data);
    let outerMatches = 0, outerPixels = 0;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            const matches = mask[i + 3] > 235 && resemblesCloth(color, mask[i], mask[i + 1], mask[i + 2]);
            mask[i + 3] = matches ? 255 : 0;
            if ((x < width * .1 || x > width * .9) && (y < height * .1 || y > height * .9)) {
                outerPixels++;
                if (matches) outerMatches++;
            }
        }
    }
    if (outerMatches > outerPixels * .26) return;
    // Bridge small gaps left by graphics and contrasting folds before selecting the garment.
    const gap = Math.round(width * .15);
    for (let y = 0; y < height; y++) {
        let previous = -Infinity;
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4 + 3;
            if (!mask[i]) continue;
            if (x - previous <= gap) {
                for (let fill = previous + 1; fill < x; fill++) mask[(y * width + fill) * 4 + 3] = 255;
            }
            previous = x;
        }
    }
    const bounds = garmentMask(mask, width, height);
    if (!bounds || bounds.height < height * .40 || Math.abs(bounds.left + bounds.width / 2 - width / 2) > width * .19) return;
    return { mask, bounds };
}

// Artwork can differ strongly from the fabric. Keep those colors only when the cloth
// separates them from the outside of the source photo, even if the silhouette leaked.
function exteriorPixels(data: ImageData, color: FabricColor) {
    const { width, height } = data;
    const exterior = new Uint8Array(width * height);
    const queue = new Uint32Array(exterior.length);
    let end = 0;
    const visit = (pixel: number) => {
        if (exterior[pixel]) return;
        const i = pixel * 4;
        if (data.data[i + 3] >= 240 && resemblesCloth(color, data.data[i], data.data[i + 1], data.data[i + 2])) return;
        exterior[pixel] = 1;
        queue[end++] = pixel;
    };
    for (let x = 0; x < width; x++) {
        visit(x);
        visit((height - 1) * width + x);
    }
    for (let y = 0; y < height; y++) {
        visit(y * width);
        visit(y * width + width - 1);
    }
    for (let index = 0; index < end; index++) {
        const pixel = queue[index];
        if (pixel % width) visit(pixel - 1);
        if (pixel % width < width - 1) visit(pixel + 1);
        if (pixel >= width) visit(pixel - width);
        if (pixel < exterior.length - width) visit(pixel + width);
    }
    return exterior;
}

export function removePatchLighting(tile: ImageData, whiteBase?: FabricColor) {
    const { width, height, data } = tile;
    const stride = width + 1;
    const integral = new Float64Array(stride * (height + 1));
    for (let y = 1; y <= height; y++) {
        let row = 0;
        for (let x = 1; x <= width; x++) {
            const offset = ((y - 1) * width + x - 1) * 4;
            row += .2126 * data[offset] + .7152 * data[offset + 1] + .0722 * data[offset + 2];
            integral[y * stride + x] = row + integral[(y - 1) * stride + x];
        }
    }
    const average = integral[integral.length - 1] / (width * height);
    const radius = Math.max(4, Math.round(width * .23));
    for (let y = 0; y < height; y++) {
        const top = Math.max(0, y - radius), bottom = Math.min(height, y + radius + 1);
        for (let x = 0; x < width; x++) {
            const left = Math.max(0, x - radius), right = Math.min(width, x + radius + 1);
            const local = (integral[bottom * stride + right] - integral[top * stride + right] -
                integral[bottom * stride + left] + integral[top * stride + left]) / ((right - left) * (bottom - top));
            const i = (y * width + x) * 4;
            const low = Math.min(data[i], data[i + 1], data[i + 2]);
            const high = Math.max(data[i], data[i + 1], data[i + 2]);
            const correction = Math.max(-Math.min(28, low), Math.min(28, 255 - high, (average - local) * .77));
            const pale = whiteBase ? Math.max(0, 1 - edgeContrastToColor(data, i, whiteBase) / 73) : 0;
            for (let channel = 0; channel < 3; channel++) {
                const whiteCorrection = whiteBase ? (246 - whiteBase[channel]) * pale : 0;
                data[i + channel] += correction + whiteCorrection;
            }
        }
    }
}

export function normalizeLightSwatch(tile: HTMLCanvasElement) {
    const context = tile.getContext('2d');
    if (!context) return;
    const pixels = context.getImageData(0, 0, tile.width, tile.height);
    const channels = [0, 1, 2].map(channel => {
        const values: number[] = [];
        for (let i = channel; i < pixels.data.length; i += 4) values.push(pixels.data[i]);
        values.sort((a, b) => a - b);
        return values[Math.floor(values.length / 2)];
    }) as FabricColor;
    if (Math.min(...channels) < 135 || Math.max(...channels) - Math.min(...channels) >= 72) return;
    removePatchLighting(pixels, channels);
    context.putImageData(pixels, 0, 0);
    return tile;
}

function edgeContrast(data: Uint8ClampedArray, a: number, b: number) {
    return Math.hypot(data[a] - data[b], data[a + 1] - data[b + 1], data[a + 2] - data[b + 2]);
}

function fabricPattern(data: ImageData, color: FabricColor, bounds: GarmentBounds, exterior: Uint8Array, whiteBase?: FabricColor, knownPattern = false) {
    const { width } = data;
    const size = Math.floor(Math.min(bounds.width * .15, bounds.height * .17));
    if (size < 12) return;
    const panels = [.30, .38, .62, .70].flatMap(x => [.39, .47, .57, .65, .73].map(y => ({ x, y }))).map(({ x, y }) => {
        const left = Math.round(bounds.left + x * bounds.width - size / 2);
        const top = Math.round(bounds.top + y * bounds.height - size / 2);
        let outside = 0, marked = 0, cloth = 0, detail = 0, fineDetail = 0, subtleEdges = 0;
        for (let row = 0; row < size; row++) {
            for (let col = 0; col < size; col++) {
                const pixel = (top + row) * width + left + col;
                const index = pixel * 4;
                if (exterior[pixel] || data.data[index + 3] < 240) { outside++; continue; }
                const delta = distance(color, [data.data[index], data.data[index + 1], data.data[index + 2]]);
                if (delta > (whiteBase ? 16 : 24)) marked++;
                if (delta < 27) cloth++;
                const across = col > 0 ? edgeContrast(data.data, index, index - 4) : 0;
                const down = row > 0 ? edgeContrast(data.data, index, index - width * 4) : 0;
                if (Math.max(across, down) > (whiteBase ? 13 : 23)) detail++;
                if (across > 12 && down > 12) fineDetail++;
                if (Math.max(across, down) > 10) subtleEdges++;
            }
        }
        const area = size * size;
        const obviousPattern = detail > area * (whiteBase ? .005 : .014) && marked > area * (whiteBase ? .008 : .025);
        // Tiny motifs occupy very little area. Require detail in both
        // directions so gradual shadows do not pass as printed dots.
        const finePrint = fineDetail > area * .005 && detail > area * .008;
        const subtlePattern = subtleEdges > area * .085 && detail > area * .009;
        return { left, top, x, y, clean: outside < area * .015 && cloth > area * .24 && subtleEdges > area * .018, safe: outside < area * .015 && (obviousPattern || finePrint || subtlePattern) && marked < area * .67 && cloth > area * .29, detail };
    });
    const safe = panels.filter(panel => panel.safe);
    let lower = safe.filter(panel => panel.y >= .57);
    if (!lower.some(panel => panel.x < .5) || !lower.some(panel => panel.x > .5) ||
        new Set(lower.map(panel => panel.y)).size < 2 || safe.length < 4) {
        if (!knownPattern) return;
        lower = panels.filter(panel => panel.clean && panel.y >= .57);
        if (!lower.length) return;
    }
    // Prefer a representative patch over the strongest edge, which can be a seam.
    lower.sort((a, b) => a.detail - b.detail);
    const { left, top } = lower[Math.floor(lower.length / 2)];
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const tile = ctx.createImageData(size, size);
    for (let row = 0; row < size; row++) {
        const start = ((top + row) * width + left) * 4;
        for (let col = 0; col < size; col++) {
            const offset = start + col * 4;
            const rgba = exterior[offset / 4] ? [...color, 255] : data.data.subarray(offset, offset + 4);
            tile.data.set(rgba, (row * size + col) * 4);
        }
    }
    removePatchLighting(tile, whiteBase);
    ctx.putImageData(tile, 0, 0);
    return { pattern: canvas, sparseDots: hasSparseDots(tile.data) };
}

function photoFront(data: ImageData, mask: Uint8ClampedArray, bounds: GarmentBounds, color: FabricColor, whiteBase?: FabricColor, patternOnly = false, structuredFront: boolean | 'pattern' = false) {
    const { width } = data;
    const cloth = recoverClothSilhouette(data, color);
    if (cloth) {
        ({ mask, bounds } = cloth);
    }
    const exterior = exteriorPixels(data, color);
    const pattern = fabricPattern(data, color, bounds, exterior, whiteBase, structuredFront === 'pattern');
    const detailedFront = structuredFront === true;
    if (pattern && structuredFront === 'pattern') return pattern;
    if (pattern && !patternOnly) return pattern;

    const rows = [.50, .57, .65, .72, .80].map(y => rowExtent(mask, width, bounds, y));
    const left = Math.max(...rows.map(row => row.left));
    const right = Math.min(...rows.map(row => row.right));
    const panelWidth = right - left;
    if (panelWidth < bounds.width * .28) return pattern;
    const x0 = left + panelWidth * .06;
    const x1 = right - panelWidth * .06;
    const y0 = bounds.top + bounds.height * .21;
    const y1 = bounds.top + bounds.height * .86;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 256 / Math.max(x1 - x0, y1 - y0));
    const panelPixels = Math.max(2, Math.round((x1 - x0) * scale));
    const panelRows = Math.max(2, Math.round((y1 - y0) * scale));
    canvas.width = panelPixels;
    canvas.height = panelRows;
    const ctx = canvas.getContext('2d')!;
    const panel = ctx.createImageData(panelPixels, panelRows);
    let marked = 0, chest = 0, lower = 0;
    for (let y = 0; y < panelRows; y++) {
        for (let x = 0; x < panelPixels; x++) {
            const px = Math.round(x0 + (x1 - x0) * x / (panelPixels - 1));
            const py = Math.round(y0 + (y1 - y0) * y / (panelRows - 1));
            const source = (py * width + px) * 4;
            if (exterior[source / 4] || data.data[source + 3] < 240) continue;
            // The recovered mask excludes contrasting lettering by construction.
            if (!cloth && mask[source + 3] < 240) continue;
            const rgb: FabricColor = [data.data[source], data.data[source + 1], data.data[source + 2]];
            const feather = Math.max(1, Math.min(panelPixels, panelRows) * .055);
            const edge = Math.min(1, x / feather, (panelPixels - 1 - x) / feather, y / feather, (panelRows - 1 - y) / feather);
            if (!detailedFront && patternOnly && Math.max(...color) < 85 && rgb[0] + rgb[1] + rgb[2] <= color[0] + color[1] + color[2]) continue;
            const difference = distance(color, rgb);
            const alpha = edge * Math.max(0, Math.min(1,
                detailedFront ? (difference - 14) / 53 : (difference - 25) / 48));
            if (alpha > .42) {
                marked++;
                if (y < panelRows * .49) chest++;
                else lower++;
            }
            panel.data.set([...rgb, 255 * alpha], (y * panelPixels + x) * 4);
        }
    }
    // Large contrasting regions are ambiguous in a single photo. Keep the fabric swatch
    // if a projected panel would repaint most of the chest.
    if (marked < panelPixels * panelRows * .003 || marked > panelPixels * panelRows * (detailedFront ? .72 : .38)) return pattern;
    // A chest graphic is concentrated above the waist. Repeating fabric stays tiled.
    if (!detailedFront && patternOnly && chest < Math.max(panelPixels * panelRows * .005, lower * 2.6)) return pattern;
    ctx.putImageData(panel, 0, 0);
    return { ...pattern, front: canvas };
}

type CatalogFabric = {
    color: FabricColor;
    brim?: FabricColor;
    collar?: FabricColor;
    sleeves?: 'short' | 'long';
    front?: HTMLCanvasElement;
    pattern?: HTMLCanvasElement;
    sparseDots?: boolean;
};

/** Work in decoded sRGB pixels. Select widely supported cloth colors and exclude trim, logos and edge spill. */
export function estimateCatalogFabric(data: ImageData, kind: 'apparel' | 'bottoms' | 'cap', includeFront = false, whiteFabric = false, patternOnly = false, structuredFront: boolean | 'pattern' = false): CatalogFabric | undefined {
    const { width, height } = data;
    const maskedPixels = new Uint8ClampedArray(data.data);
    const bounds = garmentMask(maskedPixels, width, height);
    const crop = bounds ?? { left: 0, top: 0, width, height };
    const edge: Sample[] = [];
    const body: Sample[] = [];
    const step = Math.max(1, Math.floor(Math.max(width, height) / 124));
    for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
            const offset = (y * width + x) * 4;
            if (data.data[offset + 3] < 240) continue;
            const color: FabricColor = [data.data[offset], data.data[offset + 1], data.data[offset + 2]];
            if (x < width * .075 || x > width * .925 || y < height * .075 || y > height * .925) {
                edge.push({ color, x: x / width, y: y / height, weight: 1 });
            }
            if (bounds && [
                offset, offset - 4 * step, offset + 4 * step, offset - 4 * width * step, offset + 4 * width * step,
            ].some(index => !(maskedPixels[index + 3] > 230))) continue;
            const relativeX = (x - crop.left) / crop.width;
            const relativeY = (y - crop.top) / crop.height;
            const onChest = relativeX > .36 && relativeX < .64 && relativeY > .26 && relativeY < .56;
            body.push({ color, x: relativeX, y: relativeY, weight: kind === 'apparel' && onChest ? .58 : 1 });
        }
    }
    const background = bounds ? [] : [measure(edge, [], true)].filter((color): color is FabricColor => !!color);
    const select = ([x0, y0, x1, y1]: Area, waistGap = false) => body.filter(p =>
        p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1 && (!waistGap || p.y < .47 || Math.abs(p.x - .5) > .12));
    const area = kind === 'cap' ? crown : kind === 'bottoms' ? legs : torso;
    const samples = select(area, kind === 'bottoms');
    const foreground = samples.filter(({ color }) => !background.some(edgeColor => distance(edgeColor, color) < 30));
    const midtones = foreground.filter(({ color: [r, g, b] }) => Math.max(r, g, b) > 20 && Math.min(r, g, b) < 245);
    // Keep genuinely black or white fabric when there is too little midtone coverage.
    const candidates = midtones.length >= Math.max(4, foreground.length * .12) ? midtones : foreground;
    const color = kind === 'cap' ? measure(samples, background, Boolean(bounds)) : measure(candidates, [], true);
    if (!color) return;
    const brim = kind === 'cap' ? measure(select(visor), background, Boolean(bounds), color) : undefined;
    if (kind === 'cap') return { color, brim };
    if (kind === 'bottoms') {
        // Leg panels must remain inside the isolated outline and away from the center gap.
        const pattern = includeFront && bounds ? fabricPattern(data, color, bounds, exteriorPixels(data, color)) : undefined;
        return { color, brim, ...pattern };
    }
    // A contrasting collar occupies both halves of the upper center.
    // Require cloth-colored shoulders and exclude the photo edge palette.
    const collarSides: Area[] = [[.38, .025, .50, .165], [.50, .025, .62, .165]];
    const backdrop = measure(edge, [], true);
    const sides = bounds && includeFront ? collarSides.map(area => {
        const region = select(area);
        const lightness = (rgb: FabricColor) => .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
        const baseLightness = lightness(color);
        const distinct = region.filter(sample => Math.abs(lightness(sample.color) - baseLightness) > 48 &&
            (!backdrop || distance(sample.color, backdrop) > 28));
        return distinct.length >= Math.max(6, region.length * .46) ? measure(distinct, [], true) : undefined;
    }) : [];
    const [leftCollar, rightCollar] = sides;
    const shoulders = [...select([.22, .10, .37, .25]), ...select([.63, .10, .78, .25])];
    const clothShoulders = shoulders.filter(sample => distance(sample.color, color) < 40).length;
    const collar = leftCollar && rightCollar && distance(leftCollar, rightCollar) < 33 &&
        clothShoulders >= Math.max(8, shoulders.length * .33)
        ? leftCollar.map((channel, index) => (channel + rightCollar[index]) / 2) as FabricColor
        : undefined;
    const whiteBase = whiteFabric && Math.min(...color) >= 135 && Math.max(...color) - Math.min(...color) < 72 ? color : undefined;
    const shape = bounds ? { mask: maskedPixels, bounds } : recoverClothSilhouette(data, color);
    const design = includeFront && shape ? photoFront(data, shape.mask, shape.bounds, color, whiteBase, patternOnly, structuredFront) : undefined;
    return {
        color, brim, collar,
        sleeves: shape && inferShirtSleeves(shape.mask, width, shape.bounds),
        ...design,
    };
}

export async function loadCatalogFabric(photos: readonly string[], signal: AbortSignal, kind: 'apparel' | 'bottoms' | 'cap', includeFront = false, whiteFabric = false, patternOnly = false, structuredFront: boolean | 'pattern' = false) {
    for (const url of photos) {
        if (signal.aborted) return;
        try {
            const photo = new Image();
            photo.crossOrigin = 'anonymous';
            photo.src = url;
            await photo.decode();
            if (signal.aborted) return;
            const source = document.createElement('canvas');
            const scale = Math.min(1, 300 / Math.max(photo.naturalWidth, photo.naturalHeight));
            source.width = Math.max(1, Math.round(photo.naturalWidth * scale));
            source.height = Math.max(1, Math.round(photo.naturalHeight * scale));
            const ctx = source.getContext('2d', { willReadFrequently: true });
            if (!ctx) return;
            ctx.drawImage(photo, 0, 0, source.width, source.height);
            const result = estimateCatalogFabric(ctx.getImageData(0, 0, source.width, source.height), kind, includeFront, whiteFabric, patternOnly, structuredFront);
            if (result) return result;
        } catch {
            // Try the next catalog angle.
        }
    }
}

export function sampleHorizontalBands(photo: HTMLCanvasElement) {
    const context = photo.getContext('2d');
    if (!context) return;
    const width = Math.floor(photo.width * .36);
    const height = Math.floor(photo.height * .48);
    if (width < 16 || height < 28) return;
    const pixels = context.getImageData(Math.floor((photo.width - width) / 2), Math.floor(photo.height * .31), width, height);
    const rows: FabricColor[] = [];
    for (let y = 0; y < height; y++) {
        const average: FabricColor = [0, 0, 0];
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            if (pixels.data[i + 3] < 245) return;
            for (let c = 0; c < 3; c++) average[c] += pixels.data[i + c] / width;
        }
        rows.push(average);
    }
    const coherent = rows.filter((color, y) => {
        let close = 0;
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            if (edgeContrastToColor(pixels.data, i, color) < 30) close++;
        }
        return close >= width * .78;
    }).length;
    if (coherent < height * .84) return;

    const transitions = rows.filter((row, y) => y > 0 && distance(row, rows[y - 1]) > 14);
    if (transitions.length < 5 || transitions.length > height * .36) return;
    // Repeated strong changes across an opaque, uniform torso strip indicate bands.
    const tile = document.createElement('canvas');
    tile.width = 1;
    tile.height = height;
    const output = tile.getContext('2d');
    if (!output) return;
    const image = output.createImageData(1, height);
    rows.forEach((color, y) => image.data.set([...color, 255], y * 4));
    output.putImageData(image, 0, 0);
    return tile;
}

function edgeContrastToColor(data: Uint8ClampedArray, offset: number, color: FabricColor) {
    return Math.hypot(data[offset] - color[0], data[offset + 1] - color[1], data[offset + 2] - color[2]);
}

function hasSparseDots(data: Uint8ClampedArray) {
    const center = [0, 1, 2].map(channel => {
        const values = Array.from({ length: data.length / 4 }, (_, index) => data[index * 4 + channel]).sort((a, b) => a - b);
        return values[Math.floor(values.length / 2)];
    }) as FabricColor;
    let accents = 0;
    for (let i = 0; i < data.length; i += 4) {
        if (edgeContrastToColor(data, i, center) > 34) accents++;
    }
    const coverage = accents / (data.length / 4);
    return coverage > .012 && coverage < .095;
}

export function hasHorizontalStripes(tile: HTMLCanvasElement, vertical = false) {
    const { width, height } = tile;
    if (width < 12 || height < 12) return false;
    const data = tile.getContext('2d')?.getImageData(0, 0, width, height).data;
    if (!data) return false;
    const rows = new Float32Array(height), columns = new Float32Array(width);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            const light = .2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2];
            rows[y] += light / width;
            columns[x] += light / height;
        }
    }
    const variation = (values: Float32Array) => values.reduce((sum, value, index) =>
        sum + (index ? Math.abs(value - values[index - 1]) : 0), 0) / values.length;
    const along = vertical ? columns : rows;
    const across = vertical ? rows : columns;
    let sign = 0, turns = 0;
    for (let y = 1; y < along.length; y++) {
        const change = along[y] - along[y - 1];
        if (Math.abs(change) < 5) continue;
        if (sign && sign !== Math.sign(change)) turns++;
        sign = Math.sign(change);
    }
    return turns >= 3 && variation(along) > Math.max(3.8, variation(across) * 2.5);
}

export function makeFabricTile(color: FabricColor, denim: boolean) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 64;
    const ctx = tile.getContext('2d')!;
    const image = ctx.createImageData(64, 64);
    for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
            const offset = (y * 64 + x) * 4;
            const weave = denim ? Math.sin((x + 2 * y) * Math.PI / 2) * 2 + Math.cos(x * Math.PI / 4) : 0;
            for (let channel = 0; channel < 3; channel++) image.data[offset + channel] = color[channel] + weave;
            image.data[offset + 3] = 255;
        }
    }
    ctx.putImageData(image, 0, 0);
    return tile;
}
