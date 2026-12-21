import type { CatalogFit } from './catalogFit';

type MirrorConnection = { disconnect(): Promise<unknown> };
type MirrorSDK = {
  prepareMirrorRuntime(): Promise<unknown>;
  createMirrorClient(options: {
    sessionProvider(request: { capability: 'tryon'; queue?: boolean }): Promise<unknown>;
    onError(error: unknown): void;
    onQueue(queue: { position: number; status: string }): void;
  }): {
    connect(camera: MediaStream, options: {
      capability: 'tryon';
      referenceImage: Blob;
      prompt?: string;
      signal: AbortSignal;
      onRemoteStream(stream: MediaStream): void;
    }): Promise<MirrorConnection>;
  };
};

const hostedSDK = 'https://api.ikawn.com/sdk/mirror.js';
let runtime: Promise<MirrorSDK> | undefined;

export function prepareIKawn() {
  if (!runtime) {
    runtime = (import(/* webpackIgnore: true */ hostedSDK) as Promise<MirrorSDK>).then(async sdk => {
      await sdk.prepareMirrorRuntime();
      return sdk;
    }).catch(error => {
      runtime = undefined;
      throw error;
    });
  }
  return runtime;
}

export async function getIKawnReference(photos: string[], signal: AbortSignal, preparedPhoto?: HTMLCanvasElement) {
  const usable = (blob: Blob | null): blob is Blob => Boolean(blob && blob.size > 0 && blob.size <= 10 * 1024 * 1024 &&
    /^image\/(jpeg|png|webp|avif|gif)$/i.test(blob.type));
  if (preparedPhoto) {
    const blob = await new Promise<Blob | null>(resolve => preparedPhoto.toBlob(resolve, 'image/png'));
    if (signal.aborted) throw new DOMException('Preview cancelled.', 'AbortError');
    if (usable(blob)) return blob;
  }
  for (const photo of photos) {
    try {
      const response = await fetch(photo, { signal, credentials: 'omit' });
      if (response.ok) {
        const blob = await response.blob();
        if (usable(blob)) return blob;
      }
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  throw new Error('No supported catalogue image could be loaded for this item.');
}

export function tryOnPrompt(fit: CatalogFit | undefined, outfit: boolean, productName?: string, category?: string): string {
  const preserve = 'Preserve the person, face, hair, skin, body shape, pose, lighting and background. Keep the camera framing and zoom unchanged throughout the video. Keep the result photorealistic.';
  if (outfit) return 'Dress the person in the complete two-piece outfit from the reference. Replace both their top and their bottoms in the same frame: wear the upper reference piece on the torso and the lower reference piece from waist to hem. Match each piece\'s colors, patterns and silhouette. ' + preserve;
  if (fit === 'pants' || fit === 'shorts' || fit === 'skirt') {
    return 'Replace only the lower-body clothing with the reference garment, matching its waist and hem. Keep the existing top. ' + preserve;
  }
  if (fit === 'dress') {
    const neckline = /\bv[ -]?neck\b/i.test(productName ?? '')
      ? 'Fit the original V-neck at the base of the neck, leaving the wearer visible inside the V opening. '
      : 'Fit the original front neckline at the base of the neck and preserve any visible opening. ';
    return 'Apply the reference dress or long ethnic garment from neckline to actual hem. ' + neckline +
      'Keep the inside back collar, hanger loops and labels behind the neck and out of sight. Preserve the actual sleeve length, fastenings, visible embroidery, layers and drape. ' + preserve;
  }
  if (fit === 'top') return 'Replace only the upper-body clothing with the reference garment. Keep the existing bottoms. ' + preserve;
  const keep = 'Keep the existing clothing and unrelated accessories. ' + preserve;
  if (fit === 'glasses') return 'Place only the reference eyewear on the nose bridge and over the ears. Match its frame shape, color and lens transparency. ' + keep;
  if (fit === 'hat') {
    const label = [productName, category].filter(Boolean).join(' ');
    if (/\b(?:beanies?|toques?|knit caps?|stocking caps?)\b/i.test(label) ||
      (/\b(?:wool|knit(?:ted)?)\b/i.test(label) && !/\b(?:fedora|bucket|cowboy|beret|baseball|snapback|visor|brim)\b/i.test(label))) {
      return 'Fit the reference brimless knit beanie snugly over the crown. Its folded cuff follows the head. Match the knit texture, color and crown height. Never add a brim or visor. ' + keep;
    }
    const losAngeles = /\blos ang[ea]l[ea]s\b/i.test(productName ?? '');
    const visor = 'Keep the visor upper-surface print, underside, and edge trim distinct and faithful to the photo. Keep the upper-surface design visible whenever the viewing angle exposes it. ';
    if (losAngeles || (/\b(?:baseball|snapbacks?|caps?|shs)\b/i.test(label) && !/\b(?:fedora|bucket|cowboy|beret|picnic)\b/i.test(label))) {
      const graphics = losAngeles
        ? 'Where shown in the reference, retain the violet crown, full gold Los Angeles script, and white floral visor top with its pink flowers and green leaves. '
        : 'Preserve the front embroidery or plain panels exactly as shown. ';
      return 'Fit the exact reference cap snugly to the head at its original proportions. Keep its visor facing forward, following head rotation. ' +
        graphics + visor + 'At an angle, let the lettering foreshorten naturally with the curved crown. ' + keep;
    }
    return 'Fit the exact reference headwear snugly to the head. Preserve crown height, material, colors and complete markings. Match the reference edge silhouette and keep it brimless if it has no brim. Preserve any visor artwork on the original surface and retain its edge trim. ' + keep;
  }
  if (fit === 'bag') return 'Show the person wearing or carrying only the reference bag in the manner its straps and design support. ' + keep;
  if (fit === 'shoes') {
    const details = /\bblack (?:heels?|heals?)\b/i.test(productName ?? '')
      ? 'For the reference black heels, retain the open toes, black strap layout and blue jeweled ornaments where visible. '
      : '';
    return 'Fit the exact reference left and right shoes onto the corresponding feet at natural foot scale and angle. ' +
      'Preserve the toe opening, heel height and shape, sole, strap paths, buckles and placement of any ornament. ' +
      details + 'Do not add straps, change colors or restyle the shoes. Keep existing clothes and accessories. ' + preserve;
  }
  const jewelry = [productName, category].filter(Boolean).join(' ');
  const earrings = fit === 'earrings' || /\bearrings?\b/i.test(jewelry);
  const necklace = fit === 'necklace' || /\b(?:necklaces?|pendants?|lockets?)\b/i.test(jewelry);
  if (earrings || necklace || /jewell?ry/i.test(category ?? '')) {
    const huggie = /\b(?:huggies?|pearl drop earring pair)\b/i.test(jewelry);
    const earlobes = huggie
      ? 'Fit one small huggie hoop snugly around each pierced earlobe, with a tiny pearl immediately below the lobe. '
      : 'Attach one reference earring to each visible earlobe piercing. Keep the hook at the lobe and the drop close below it. ';
    const chain = 'Drape one reference chain around the neck, with its pendant centered just below the collarbone at a realistic size. ';
    const placement = earrings && necklace ? earlobes + chain
      : earrings ? earlobes + 'Apply only the pair of earrings. Do not add a necklace. '
      : necklace ? chain + 'Apply only the necklace. Do not add earrings. '
      : 'Apply only the jewelry shown, at its intended position and realistic wearable scale. ';
    return placement + 'Match the reference metal, shapes and distinctive details. Scale jewelry to the wearer, ignoring the product-photo zoom. Let the head, hair and beard naturally hide pieces they occlude. ' + keep;
  }
  const cosmetic = category ?? '';
  if (/hair colou?r/i.test(cosmetic)) {
    return 'Change only the existing hair color to the shade indicated by the reference product. Preserve hair shape and texture, face, clothing and background. Keep the camera framing unchanged.';
  }
  const makeupArea = /lipstick|lip gloss/i.test(cosmetic) ? 'the lips'
    : /eye makeup|eyeshadow/i.test(cosmetic) ? 'the eye area'
      : /foundation/i.test(cosmetic) ? 'the face'
        : /cosmetic|makeup|beauty/i.test(cosmetic) ? 'the intended area' : undefined;
  if (makeupArea) {
    return 'Apply only the reference cosmetic to ' + makeupArea + ', matching its shade and finish. Keep existing makeup elsewhere, facial features and clothing unchanged. Preserve camera framing and lighting.';
  }
  if (productName) {
    const item = productName.replace(/[\r\n]/g, ' ').trim().slice(0, 120);
    return 'Apply only the catalog item (' + item + ') depicted in the reference, at its intended position on the person. Keep unrelated clothes and accessories unchanged. ' + preserve;
  }
  return 'Apply the reference garment to its matching body region. For trousers, skirts or shorts keep the existing top. For shirts keep the existing bottoms. For long dresses or ethnic outfits match the reference neckline, layers and hem. ' + preserve;
}

function outfitBounds(image: ImageBitmap) {
  const probe = document.createElement('canvas');
  const scale = Math.min(1, 256 / Math.max(image.width, image.height));
  probe.width = Math.max(1, Math.round(image.width * scale));
  probe.height = Math.max(1, Math.round(image.height * scale));
  const context = probe.getContext('2d');
  const full = { x: 0, y: 0, width: image.width, height: image.height };
  if (!context) return full;
  context.drawImage(image, 0, 0, probe.width, probe.height);
  const { data } = context.getImageData(0, 0, probe.width, probe.height);
  const background = (offset: number) => data[offset + 3] < 16 ||
    Math.min(data[offset], data[offset + 1], data[offset + 2]) >= 247;
  const right = probe.width - 1;
  const bottom = probe.height - 1;
  if (![0, right * 4, bottom * probe.width * 4, (bottom * probe.width + right) * 4].every(background)) return full;
  let leftEdge = probe.width;
  let topEdge = probe.height;
  let rightEdge = -1;
  let bottomEdge = -1;
  for (let y = 0; y < probe.height; y += 1) {
    for (let x = 0; x < probe.width; x += 1) {
      if (background((y * probe.width + x) * 4)) continue;
      leftEdge = Math.min(leftEdge, x);
      topEdge = Math.min(topEdge, y);
      rightEdge = Math.max(rightEdge, x);
      bottomEdge = Math.max(bottomEdge, y);
    }
  }
  if (rightEdge - leftEdge < probe.width * 0.12 || bottomEdge - topEdge < probe.height * 0.12) return full;
  // Keep a margin around pale seams and hems that blend into the white background.
  const margin = Math.ceil(Math.max(probe.width, probe.height) * 0.035);
  const x = Math.max(0, leftEdge - margin);
  const y = Math.max(0, topEdge - margin);
  return {
    x: x * image.width / probe.width, y: y * image.height / probe.height,
    width: (Math.min(probe.width, rightEdge + margin + 1) - x) * image.width / probe.width,
    height: (Math.min(probe.height, bottomEdge + margin + 1) - y) * image.height / probe.height,
  };
}

export async function makeOutfitReference(top: Blob, bottom: Blob, signal: AbortSignal): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare the outfit reference.');
  const checkCancelled = () => {
    if (signal.aborted) throw new DOMException('Preview cancelled.', 'AbortError');
  };
  const pieces = [];
  try {
    for (const [file, maxWidth, maxHeight] of [[top, 680, 560], [bottom, 480, 690]] as const) {
      checkCancelled();
      const image = await createImageBitmap(file);
      try {
        checkCancelled();
        const crop = outfitBounds(image);
        const scale = Math.min(maxWidth / crop.width, maxHeight / crop.height);
        pieces.push({ image, crop, width: crop.width * scale, height: crop.height * scale });
      } catch (error) {
        image.close();
        throw error;
      }
    }
    const margin = 24;
    const gap = 8;
    canvas.width = Math.ceil(Math.max(...pieces.map(piece => piece.width))) + margin * 2;
    canvas.height = Math.ceil(pieces[0].height + pieces[1].height) + margin * 2 + gap;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    let y = margin;
    for (const { image, crop, width, height } of pieces) {
      context.drawImage(image, crop.x, crop.y, crop.width, crop.height, (canvas.width - width) / 2, y, width, height);
      y += height + gap;
    }
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95));
    checkCancelled();
    if (!blob?.size) throw new Error('Could not encode the outfit reference.');
    return blob;
  } finally {
    pieces.forEach(({ image }) => image.close());
  }
}
