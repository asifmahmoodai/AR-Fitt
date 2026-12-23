import { fileTypeFromBuffer } from "file-type";

export class ProductImageCleanupError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function headwearCleanupPrompt(name = "", category = "") {
  const label = name + " " + category;
  if (!/\b(?:headwear|hats?|caps?|beanies?|toques?|snapbacks?|fedoras?|berets?)\b/i.test(label)) return undefined;
  const beanie = /\b(?:beanies?|toques?|knit caps?|stocking caps?)\b/i.test(label) ||
    (/\b(?:wool|knit(?:ted)?)\b/i.test(label) && !/\b(?:fedora|bucket|cowboy|beret|baseball|snapback|visor|brim)\b/i.test(label));
  const cap = /\b(?:baseball|snapbacks?|caps?|shs|los ang[ea]l[ea]s)\b/i.test(label) && !/\b(?:fedora|bucket|cowboy|beret|picnic)\b/i.test(label);
  const shape = beanie
    ? "This is a brimless knit beanie. Preserve the knit crown, rounded or slouched silhouette, and existing folded cuff. The cuff hugs the opening. Do not add a projecting brim, peak, visor, stiff edge, or felt hat shape. "
    : cap ? "Preserve the cap's structured crown and its visor projecting only at the front. Keep the original depth, length, outline and curvature of the visor. Keep the visor top artwork, underside color, and rim trim distinct. Do not add a brim around the sides or back. "
      : "Match the exact crown and edge silhouette in the source. Preserve a brim only where the original has one. ";
  const view = cap && !beanie
    ? "Use a centered, straight-on front view from slightly above so full front lettering and the decorated top of the visor are both clearly visible. "
    : "Show a centered front view that makes the original silhouette clear. ";
  return "Create a clean, isolated product reference of the exact headwear in the photo. " + view +
    shape + "Keep the entire item centered with white space around it on a plain white background. Remove hands, people and surroundings. " +
    "Preserve the real color, fabric, seams, embroidery, markings and original readable letter orientation. Do not invent a logo, reshape the product, or crop any edges.";
}

function footwearCleanupPrompt(product) {
  const label = [product?.name, product?.category?.name].filter(Boolean).join(" ");
  if (!/\b(?:footwear|shoes?|sandals?|heels?|heals?|pumps?|stilettos?|sneakers?|trainers?|boots?|flats?|loafers?|wedges?)\b/i.test(label)) return undefined;
  return "Background-only cleanup of this exact footwear photo. Keep the photographed shoes in their original positions, angles, orientation and relative size. " +
    "Preserve every shoe boundary, heel shape and height, sole, toe opening, strap path, buckle, ornament and jewel. Keep the original color and number of pieces. " +
    "For embellished straps, retain the exact stone colors, count, shapes and positions visible in the source. Do not re-render, straighten, mirror, retouch or reconstruct any part of either shoe. " +
    "Replace only the surroundings with plain white. Keep all original visible product pixels and leave white space around the full pair.";
}

export async function cleanProductImage(image, apiKey, signal, garmentOnly = false, product) {
  if (!apiKey) throw new ProductImageCleanupError(503, "OpenAI image cleanup is not configured.");
  const kind = await fileTypeFromBuffer(image).catch(() => undefined);
  if (!kind || !["image/jpeg", "image/png", "image/webp"].includes(kind.mime)) {
    throw new ProductImageCleanupError(400, "Choose a JPG, PNG or WebP product photo.");
  }
  const form = new FormData();
  form.set("model", "gpt-image-2.6-flare");
  form.set("image", new Blob([image], { type: kind.mime }), "product." + kind.ext);
  form.set("size", "1024x1024");
  form.set("quality", "medium");
  form.set("output_format", "webp");
  const flatLay = "Make a straight-on, front-facing flat-lay catalog image. Align the neckline over the center of the hem. " +
    "Lay both sleeves naturally down and slightly out with matching angles when the cut is symmetrical. " +
    "Lay the front hem flat so the inside and back hem are out of sight, unless the reference clearly shows an intentional high-low design. " +
    "Smooth incidental folds and correct camera skew. On a striped garment, straighten the stripes across the front without changing their number, spacing, width or colors. " +
    "Keep the garment's actual length, proportions, knit or fabric texture, neckline, cuffs, seams and pattern. Preserve intentional asymmetry. " +
    "Keep the entire item centered with even margins on a plain near-white background. Remove scenery, people, hangers and props. Do not add or replace design details.";
  const catalog = "Prepare the original product as a clean catalog image. Preserve its real shape, colors, texture, branding and details. " +
    "If the main product is a garment, use the following presentation rules. " + flatLay +
    " For other products, keep their photographed orientation and isolate them on a plain white background.";
  form.set("prompt", garmentOnly
    ? "Extract the original garment as a clean reference for clothing try-on. " + flatLay
    : footwearCleanupPrompt(product) ?? headwearCleanupPrompt(product?.name, product?.category?.name) ?? catalog);


  try {
    const upstream = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey },
      body: form,
      signal: AbortSignal.any([signal, AbortSignal.timeout(150_000)]),
    });
    if (upstream.ok) {
      const result = await upstream.json();
      const encoded = result.data?.[0]?.b64_json;
      if (typeof encoded === "string" && encoded.length > 0 && encoded.length <= 14_000_000) {
        return Buffer.from(encoded, "base64");
      }
    }
  } catch {
    // Provider errors may contain private data.
  }
  throw new ProductImageCleanupError(502, "OpenAI could not clean this photo. Please try again.");
}
