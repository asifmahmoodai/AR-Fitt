export interface PublicProduct {
  id: string;
  name: string;
  brand: string;
  categoryName?: string;
  description?: string | null;
  price: string;
  currency: string;
  lensId: string;
  garmentModelUrl?: string | null;
  itemImagesURLs?: { id: string; imageURL: string }[] | null;
  itemColors?: { colorHex?: string | null }[] | null;
  itemSizes?: { id: string; size: string }[] | null;
}

export function getProductSwatch(product?: PublicProduct) {
  return product?.itemColors?.map(swatch => swatch.colorHex?.trim())
    .find(hex => hex && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex));
}

export async function getPublicProduct(id: string): Promise<PublicProduct> {
  const base = (process.env.REACT_APP_NODE_BACKEND_BASE_URL || '').replace(/\/+$/, '');
  const response = await fetch(`${base}/products/${encodeURIComponent(id)}`, { credentials: 'omit' });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message || 'Unable to load this product. Please try again.');
  return body.data;
}
