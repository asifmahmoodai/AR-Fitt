import { estimateCatalogFabric, inferShirtSleeves } from './catalogFabric';

function photo(paint: (x: number, y: number) => [number, number, number, number?]) {
    const width = 120, height = 120;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const [r, g, b, alpha = 255] = paint(x, y);
            data.set([r, g, b, alpha], (y * width + x) * 4);
        }
    }
    return { width, height, data } as ImageData;
}

test('finds apparel fabric under a high-contrast chest print', () => {
    const image = photo((x, y) => {
        if (x < 22 || x > 97 || y < 12 || y > 108) return [208, 181, 128];
        if (x > 35 && x < 84 && y > 39 && y < 68) return [240, 241, 225];
        return [66, 79, 96];
    });
    expect(estimateCatalogFabric(image, 'apparel')?.color).toEqual([66, 79, 96]);
});

test('rejects glare, deep shadows and translucent backdrop around fabric', () => {
    const image = photo((x, y) => {
        if (x < 20 || x > 100 || y < 12 || y > 108) return [220, 180, 80, 40];
        if (y < 53) return [253, 253, 253];
        if (y > 74) return [10, 10, 11];
        return [92, 44, 130];
    });
    expect(estimateCatalogFabric(image, 'apparel')?.color).toEqual([92, 44, 130]);
});

test.each([12, 249])('keeps the photographed shade of a nearly uniform garment (%i)', shade => {
    const image = photo((x, y) => x < 20 || x > 100 || y < 12 || y > 108
        ? [0, 0, 0, 0] : [shade, shade, shade]);
    expect(estimateCatalogFabric(image, 'apparel', false, true)?.color).toEqual([shade, shade, shade]);
});

test('samples the crown and visor of a new cap with no product metadata', () => {
    const image = photo((x, y) => {
        if (x < 19 || x > 101 || y < 12 || y > 101) return [0, 0, 0, 0];
        if (y > 66) return [222, 190, 149];
        if (x > 47 && x < 70 && y > 38 && y < 58) return [32, 37, 120];
        return [229, 44, 38];
    });
    expect(estimateCatalogFabric(image, 'cap')).toEqual({ color: [229, 44, 38], brim: [222, 190, 149] });
});

test('uses the crown when a visor includes small stickers and no distinct fabric color', () => {
    const image = photo((x, y) => {
        if (x < 19 || x > 101 || y < 12 || y > 101) return [0, 0, 0, 0];
        if (y > 69 && x < 43) return [200, 180, 30];
        return [26, 28, 34];
    });
    expect(estimateCatalogFabric(image, 'cap')).toEqual({ color: [26, 28, 34], brim: [26, 28, 34] });
});

function shirt(short: boolean) {
    return photo((x, y) => {
        const torso = y >= 18 && y <= 105 && x >= 33 && x <= 87;
        const outer = short || y > 52 ? 15 : 24;
        const arm = y >= 23 && y <= (short ? 42 : 94) &&
            (x >= outer && x <= 37 || x >= 83 && x <= 120 - outer);
        const print = torso && y > 41 && y < 55 && x > 48 && x < 73;
        if (print) return [236, 226, 202];
        return torso || arm ? [36, 68, 89] : [0, 0, 0, 0];
    });
}

test.each([[true, 'short'], [false, 'long']])('reads a %s sleeve silhouette independently of logos', (short, expected) => {
    expect(estimateCatalogFabric(shirt(short), 'apparel')).toMatchObject({
        color: [36, 68, 89],
        sleeves: expected,
    });
});

test.each(['chest lettering', 'all-over pattern'])('keeps %s and excludes the photo backdrop', design => {
    const allOver = design === 'all-over pattern';
    const backdrop = [222, 216, 195] as const;
    const image = photo((x, y) => {
        if (x < 15 || x > 105 || y < 12 || y > 108) return [...backdrop];
        const mark = allOver ? x % 11 < 4 && y % 11 < 5 : x > 38 && x < 81 && y > 36 && y < 48;
        return mark ? [213, 169, 77] : [46, 56, 73];
    });
    const putImageData = jest.fn();
    const context = {
        createImageData: (width: number, height: number) => ({
            width, height, data: new Uint8ClampedArray(width * height * 4),
        }),
        putImageData,
    };
    const canvas = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    try {
        const result = estimateCatalogFabric(image, 'apparel', true);
        expect(Boolean(result?.pattern)).toBe(allOver);
        expect(Boolean(result?.front)).toBe(!allOver);
        const pixels: Uint8ClampedArray = putImageData.mock.calls[0][0].data;
        expect(pixels.some((value, index) => index % 4 === 3 && value > 128)).toBe(true);
        expect(pixels.some((value, index) => index % 4 === 0 && value === backdrop[0] && pixels[index + 1] === backdrop[1] && pixels[index + 2] === backdrop[2] && pixels[index + 3] > 0)).toBe(false);
    } finally {
        canvas.mockRestore();
    }
});


test('samples a dark collar independently of the lighter torso', () => {
    const image = photo((x, y) => {
        const collar = x >= 43 && x <= 77 && y >= 10 && y <= 30;
        const torso = x >= 19 && x <= 101 && y >= 26 && y <= 106;
        return collar ? [20, 22, 25] : torso ? [104, 119, 134] : [0, 0, 0, 0];
    });
    const context = {
        createImageData: (width: number, height: number) => ({
            width, height, data: new Uint8ClampedArray(width * height * 4),
        }),
        putImageData: jest.fn(),
    };
    const canvas = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    try {
        expect(estimateCatalogFabric(image, 'apparel', true, false, true)).toMatchObject({
            color: [104, 119, 134],
            collar: [20, 22, 25],
        });
    } finally {
        canvas.mockRestore();
    }
});

test('recognizes a low cuff even if the opposite sleeve is angled inward', () => {
  const width = 200;
  const height = 175;
  const mask = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // A sleeve separates from the body lower down in a three-quarter product photo.
      if ((x >= 48 && x <= 139) || (y >= 110 && y <= 152 && x >= 166 && x <= 193)) {
        mask[(y * width + x) * 4 + 3] = 255;
      }
    }
  }
  expect(inferShirtSleeves(mask, width, { left: 0, top: 0, width, height })).toBe('long');
});

test('detects both cuffs below the empty center of a cropped sweater', () => {
  const width = 200;
  const height = 175;
  const mask = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sweater = y < 119 ? x >= 27 && x < 173 : x < 35 || x >= 165;
      if (sweater) mask[(y * width + x) * 4 + 3] = 255;
    }
  }
  const bounds = { left: 0, top: 0, width, height };
  expect(inferShirtSleeves(mask, width, bounds)).toBe('long');
  for (let y = 119; y < height; y++) mask.fill(0, y * width * 4, (y + 1) * width * 4);
  expect(inferShirtSleeves(mask, width, bounds)).not.toBe('long');
});
