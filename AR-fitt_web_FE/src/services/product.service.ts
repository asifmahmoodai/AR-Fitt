export interface PublicProduct {
  id: string;
  name: string;
  brand: string;
  description?: string | null;
  price: string;
  currency: string;
  lensId: string;
  itemImagesURLs?: { id: string; imageURL: string }[] | null;
  itemSizes?: { id: string; size: string }[] | null;
}

export async function getPublicProduct(id: string): Promise<PublicProduct> {
  const base = (process.env.REACT_APP_NODE_BACKEND_BASE_URL || '').replace(/\/+$/, '');
  const response = await fetch(`${base}/products/${encodeURIComponent(id)}`, { credentials: 'omit' });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message || 'Unable to load this product. Please try again.');
  return body.data;
}
