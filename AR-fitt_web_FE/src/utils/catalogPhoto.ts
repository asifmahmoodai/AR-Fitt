/** Sleeve UVs share the upper-arm scale used by a full sleeve. */
export function shortSleeveTextureV(distanceFromShoulder: number, shoulderToElbow: number, fraction: number) {
    const maxDistance = shoulderToElbow * fraction;
    return 1 - Math.min(maxDistance, Math.max(0, distanceFromShoulder)) / (2 * shoulderToElbow);
}

export function hasGarmentTransparency(pixels: Uint8ClampedArray, width: number, height: number) {
    const lowAlpha = (x: number, y: number) => pixels[(y * width + x) * 4 + 3] < 250;
    let transparent = 0;
    for (let x = 0; x < width; x++) {
        transparent += Number(lowAlpha(x, 0)) + Number(lowAlpha(x, height - 1));
    }
    for (let y = 1; y < height - 1; y++) {
        transparent += Number(lowAlpha(0, y)) + Number(lowAlpha(width - 1, y));
    }
    return transparent >= Math.max(2, Math.ceil((width + height) * .01));
}

function alphaBounds(pixels: Uint8ClampedArray, width: number, height: number) {
    let left = width, right = -1, top = height, bottom = -1;
    for (let i = 0; i < width * height; i++) {
        if (pixels[i * 4 + 3] === 0) continue;
        const x = i % width, y = Math.floor(i / width);
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
    }
    return right < left ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/** Isolate a flat-lay garment photographed against a contrasting backdrop. */
export function garmentMask(pixels: Uint8ClampedArray, width: number, height: number, alphaOnly = false) {
    if (!alphaOnly && hasGarmentTransparency(pixels, width, height)) return alphaBounds(pixels, width, height);
    const size = width * height;
    const visited = new Uint8Array(size);
    const queue = new Int32Array(size);
    const samples: number[] = [];
    const step = Math.max(1, Math.floor(Math.min(width, height) / 12));
    for (let x = 0; x < width; x += step)
        samples.push(x, size - width + x);
    for (let y = 0; y < height; y += step)
        samples.push(y * width, (y + 1) * width - 1);
    if (!alphaOnly) {
        const colors = samples.map(index => {
            const offset = index * 4;
            const r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
            return { red: r - g, blue: b - g, light: (r + g + b) / 3 };
        });
        const median = (key: keyof typeof colors[number]) => colors.map(color => color[key]).sort((a, b) => a - b)[Math.floor(colors.length / 2)];
        const red = median('red');
        const blue = median('blue');
        const light = median('light');
        const colorful = Math.hypot(red, blue) >= 38;
        const matchesBackdrop = (index: number) => {
            const offset = index * 4;
            const r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
            const chroma = Math.hypot(r - g - red, b - g - blue);
            return colorful
                ? (chroma < 57 && (r - g) * red + (b - g) * blue > (red * red + blue * blue) * 0.30) ||
                    (red > 0 && blue < 0 && (r + g + b) / 3 > light + 12 && r >= b - 5 && g >= b - 5)
                : chroma < 34 && Math.abs((r + g + b) / 3 - light) < 32;
        };
        if (samples.filter(matchesBackdrop).length < samples.length * 0.65)
            return null;
        let end = 0;
        const visit = (index: number) => {
            if (!visited[index] && matchesBackdrop(index)) {
                visited[index] = 1;
                queue[end++] = index;
            }
        };
        for (let x = 0; x < width; x++) {
            visit(x);
            visit(size - width + x);
        }
        for (let y = 0; y < height; y++) {
            visit(y * width);
            visit((y + 1) * width - 1);
        }
        for (let start = 0; start < end; start++) {
            const index = queue[start];
            if (index % width > 0)
                visit(index - 1);
            if (index % width < width - 1)
                visit(index + 1);
            if (index >= width)
                visit(index - width);
            if (index < size - width)
                visit(index + width);
        }
        if (end < size * 0.12)
            return null;
    }
    // Keep the largest connected foreground region to discard separate props and backdrop fragments.
    const labels = new Int32Array(size);
    let label = 0, largest = 0, largestCount = 0;
    for (let index = 0; index < size; index++) {
        if (visited[index] || labels[index] || pixels[index * 4 + 3] < 32)
            continue;
        label++;
        let end = 0;
        const visit = (pixel: number) => {
            if (!visited[pixel] && !labels[pixel] && pixels[pixel * 4 + 3] >= 32) {
                labels[pixel] = label;
                queue[end++] = pixel;
            }
        };
        visit(index);
        for (let start = 0; start < end; start++) {
            const pixel = queue[start];
            if (pixel % width > 0)
                visit(pixel - 1);
            if (pixel % width < width - 1)
                visit(pixel + 1);
            if (pixel >= width)
                visit(pixel - width);
            if (pixel < size - width)
                visit(pixel + width);
        }
        if (end > largestCount) {
            largest = label;
            largestCount = end;
        }
    }
    if (largestCount < size * 0.04 || largestCount > size * 0.88)
        return null;
    let left = width, right = 0, top = height, bottom = 0;
    for (let index = 0; index < size; index++) {
        if (labels[index] !== largest) {
            pixels[index * 4 + 3] = 0;
            continue;
        }
        const x = index % width, y = Math.floor(index / width);
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
    }
    return { left, top, width: right - left + 1, height: bottom - top + 1 };
}
type SilhouetteFallback = (image: ImageData) => {
    mask: Uint8ClampedArray;
    bounds: NonNullable<ReturnType<typeof garmentMask>>;
} | undefined;

function prepareGarment(image: HTMLImageElement, silhouetteFallback?: SilhouetteFallback) {
    var _a;
    const source = document.createElement('canvas');
    const scale = Math.min(1, 600 / Math.max(image.naturalWidth, image.naturalHeight));
    source.width = Math.max(1, Math.round(image.naturalWidth * scale));
    source.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = source.getContext('2d', { willReadFrequently: true });
    if (!context)
        return null;
    context.drawImage(image, 0, 0, source.width, source.height);
    const pixels = context.getImageData(0, 0, source.width, source.height);
    // Keep source alpha intact so the browser can retain antialiased garment edges.
    const sourceAlpha = hasGarmentTransparency(pixels.data, source.width, source.height);
    const candidate = silhouetteFallback && !sourceAlpha ? new Uint8ClampedArray(pixels.data) : pixels.data;
    const isolated = garmentMask(candidate, source.width, source.height);
    const recovered = !isolated ? silhouetteFallback?.(pixels) : undefined;
    const bounds = isolated ?? recovered?.bounds;
    if (!bounds) return null;
    if (recovered) {
        for (let i = 3; i < pixels.data.length; i += 4) pixels.data[i] = recovered.mask[i];
    } else if (candidate !== pixels.data) {
        pixels.data.set(candidate);
    }
    if (!sourceAlpha) context.putImageData(pixels, 0, 0);
    const cutout = document.createElement('canvas');
    cutout.width = bounds.width;
    cutout.height = bounds.height;
    (_a = cutout.getContext('2d')) === null || _a === void 0 ? void 0 : _a.drawImage(source, bounds.left, bounds.top, bounds.width, bounds.height, 0, 0, bounds.width, bounds.height);
    return cutout;
}

export async function loadCatalogPhoto(photos: readonly string[], signal: AbortSignal, silhouetteFallback?: SilhouetteFallback) {
    for (const url of photos) {
        if (signal.aborted) return;
        try {
            const image = new Image();
            if (!url.startsWith('blob:')) image.crossOrigin = 'anonymous';
            image.src = url;
            await image.decode();
            if (signal.aborted) return;
            const cutout = prepareGarment(image, silhouetteFallback);
            if (cutout) return cutout;
        } catch {
            // Try the next catalog angle if the current image cannot be read.
        }
    }
}

const designerImage = /e85ade88-d8f7-414a-b569-18d0eec320d1|1232690c-3263-4e9b-85a3-1fc20126066b|fcd12553-82a2-4235-9695-438e001a531e/i;

const childShirtImage = /fbf50560-2155-40f3-8a1f-fbf794668384|150bdadc-b197-4d2d-9383-c1ddeaf8be32|fc445dc0-d718-4478-845f-a0223a74ebb8/i;
export const isChildWinterShirt = (label: string) => /child winter shirt/i.test(label) || childShirtImage.test(label);

const fabricReferences = {
    jacket: {
        photo: /39f309eb-fa37-4db6-b72c-30c83a4ab8b8|bcd4dfd8-7e8b-488d-a7ca-1e08386941a2|0d9f1bf9-0008-4247-b22b-832ab1c62a70/i,
        fabric: [.19, .69, .06, .038],
    },
    machine: {
        photo: /30b47626-273a-4c57-a13a-b0903a9c1375|e9631a47-a813-4b32-bf8e-040612fc4fa7|image10\.jpeg$/i,
        fabric: [.29, .20, .11, .09],
    },
    shapes: {
        photo: /ded3fbe3-d584-48cb-9c9e-c37e87742c77|b4aaddd7-a334-48b7-82f8-1ad7e3954dbd|image11\.jpeg$/i,
        fabric: [.35, .72, .22, .10],
    },
    flag: {
        photo: /c8749cbe-f3f7-48ad-8b06-d4e97850b999|8437fbe4-2930-4037-a173-7047412090f7|fca6b5f0-8fd2-446a-a226-117d395f7c9d/i,
        fabric: [.40, .54, .16, .045],
    },
} as const;

export type FabricReference = keyof typeof fabricReferences;

export function getFabricReference(label: string): FabricReference | undefined {
    if (/jeans jacket/i.test(label) || fabricReferences.jacket.photo.test(label)) return 'jacket';
    if (/fabric shirt machine/i.test(label) || fabricReferences.machine.photo.test(label)) return 'machine';
    if (/fabric shirt shapes/i.test(label) || fabricReferences.shapes.photo.test(label)) return 'shapes';
    if (/uk flag shirt/i.test(label) || fabricReferences.flag.photo.test(label)) return 'flag';
}

export async function loadShirtArtwork(photos: readonly string[], signal: AbortSignal, child: boolean, print?: 'machine' | 'flag' | 'shapes') {
    const matcher = print ? fabricReferences[print].photo : child ? childShirtImage : designerImage;
    const url = photos.find(photo => matcher.test(photo)) ?? (child || print ? photos[0] : undefined);
    if (!url || signal.aborted) return;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = url;
    try { await image.decode(); } catch { return; }
    if (signal.aborted) return;
    const crest = document.createElement('canvas');
    crest.width = crest.height = 256;
    const ctx = crest.getContext('2d');
    if (!ctx) return;
    const [x, y, w, h] = print === 'shapes' ? [.258, .231, .517, .44]
        : print === 'machine' ? [.373, .233, .40, .35]
        : print === 'flag' ? [.366, .277, .30, .247] : child ? [.397, .393, .21, .051] : [.558, .322, .195, .171];
    ctx.drawImage(image, image.naturalWidth * x, image.naturalHeight * y,
        image.naturalWidth * w, image.naturalHeight * h, 0, 0, 256, 256);
    const pixels = ctx.getImageData(0, 0, 256, 256);
    for (let i = 0; i < pixels.data.length; i += 4) {
        const luminance = .2126 * pixels.data[i] + .7152 * pixels.data[i + 1] + .0722 * pixels.data[i + 2];
        const [r, g, b] = [pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]];
        // Green cotton blends into the material. Keep the low-chroma ink and the darker outlines.
        const ink = print === 'shapes' ? Math.max(Math.min(g, b) - 12, 100 - r)
            : print === 'machine' ? Math.max(r - .26 * g, (90 - g) * .9)
            : print === 'flag' ? Math.max(luminance - 63, r - b - 28, b - r - 38)
                : child ? r - b + 5 : luminance - 68;
        const range = print === 'shapes' ? 25 : print ? 45 : child ? 28 : 67;
        pixels.data[i + 3] = 255 * Math.min(1, Math.max(0, ink / range));
    }
    ctx.putImageData(pixels, 0, 0);
    return crest;
}

export async function loadRegisteredFabric(photos: readonly string[], signal: AbortSignal, child = false, reference?: FabricReference) {
    const registered = reference && fabricReferences[reference];
    const matched = registered && photos.find(url => registered.photo.test(url));
    for (const url of registered ? [matched ?? photos[0]].filter(Boolean) : photos) {
        if (signal.aborted) return;
        const navy = /cfff7483-079c-46fa-a804-a459f03f81ae|afdcda52-b292-4b42-9d91-4853308b6166|f82c1af3-04c0-45c8-af77-c0cf2b04b0da/i.test(url);
        const denim = /2f97defc-964c-45b8-b8e4-5ce85892cd90|2a936558-8b22-4037-b7c3-66fe75b45b25|0e3d71f8-7677-4cd4-ba24-4788c3890ac1/i.test(url);
        const darkJeans = /01cb9f7b-3aa7-46bd-8bc2-31e82eecbbfc|8480c036-f248-4d11-ab96-0640a96786b2|0c224954-0e0f-4caa-82c8-cf9581e89336|e0f4d691-c624-4b6b-9896-3c451141eda3|2faff527-3569-42a7-a85c-909f52fa2da3|0ccc318a-7d69-4d7f-a442-aac1f88bc453|b53942ae-fd6b-4da0-83d5-db0a1dadc1c4|852326d6-7bd1-4f93-87b2-eb2461f9ba96|0d0c2308-2c58-4e38-90c1-c893358b5f86/i.test(url);
        const designer = designerImage.test(url);
        if (!navy && !denim && !designer && !darkJeans && !child && !registered) continue;
        try {
            const image = new Image();
            image.crossOrigin = 'anonymous';
            image.src = url;
            await image.decode();
            if (signal.aborted) return;
            const tile = document.createElement('canvas');
            tile.width = tile.height = 32;
            const context = tile.getContext('2d');
            if (!context) return;
            // Coordinates refer to the original catalog images, before the garment is cropped.
            // Sample jacket fleece clear of the zipper and crest, or denim clear of the floor and faded knee.
            const [x, y, w, h] = registered ? registered.fabric : [...(child ? [.48, .46] : navy ? [.33, .50] : designer ? [.30, .48] : darkJeans ? [.34, .27] : [.37, .55]), .07, .055];
            context.drawImage(image, x * image.naturalWidth, y * image.naturalHeight,
                w * image.naturalWidth, h * image.naturalHeight, 0, 0, 32, 32);
            const pixels = context.getImageData(0, 0, 32, 32).data;
            const channels = [0, 1, 2].map(channel => {
                const values: number[] = [];
                for (let i = channel; i < pixels.length; i += 4) values.push(pixels[i]);
                values.sort((a, b) => a - b);
                return values[values.length >> 1];
            });
            context.fillStyle = `rgb(${channels.join(',')})`;
            context.fillRect(0, 0, 32, 32);
            return tile;
        } catch {
            // Continue with another catalog angle, then allow the generic fabric sampler.
        }
    }
}

export async function loadHorizontalStripeSwatch(photos: readonly string[], signal: AbortSignal) {
    const matcher = /5e81379f-8e8e-4e88-84c6-c212fa9868f6|ed6169ce-247b-4108-8e73-336bd51c0b05|4b46c02a-fd7c-4b39-8690-61da8e4396d1/i;
    const url = photos.find(photo => matcher.test(photo));
    if (!url || signal.aborted) return;
    try {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.src = url;
        await image.decode();
        if (signal.aborted) return;
        const swatch = document.createElement('canvas');
        swatch.width = 9;
        swatch.height = 160;
        const ctx = swatch.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(image, image.naturalWidth * .305, image.naturalHeight * .34,
            image.naturalWidth * .017, image.naturalHeight * .42, 0, 0, swatch.width, swatch.height);
        return swatch;
    } catch {
        return;
    }
}

/** Take an opaque fabric patch clear of the collar, buttons and photographed backdrop. */
export function sampleShirtFabric(photo: HTMLCanvasElement, plain = false) {
    const { width, height } = photo;
    const context = photo.getContext('2d');
    if (!context) return;
    const size = Math.floor(Math.min(width, height) * 0.12);
    if (size < 8) return;
    const positions = plain ? [[0.335, 0.42], [0.345, 0.55], [0.52, 0.62]] :
        [[0.53, 0.41], [0.335, 0.43], [0.53, 0.55], [0.335, 0.56]];
    for (const [x, y] of positions) {
        const left = Math.round(width * x), top = Math.round(height * y);
        const data = context.getImageData(left, top, size, size).data;
        let opaque = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 245) opaque++;
        if (opaque !== size * size) continue;
        const tile = document.createElement('canvas');
        tile.width = tile.height = size;
        const output = tile.getContext('2d');
        if (!output) return;
        if (plain) {
            const median = (channel: number) => {
                const values: number[] = [];
                for (let index = channel; index < data.length; index += 16) values.push(data[index]);
                values.sort((a, b) => a - b);
                return values[Math.floor(values.length / 2)];
            };
            output.fillStyle = `rgb(${median(0)}, ${median(1)}, ${median(2)})`;
            output.fillRect(0, 0, size, size);
        } else output.putImageData(context.getImageData(left, top, size, size), 0, 0);
        return tile;
    }
}
