export const catalogueTypes = ["Apparel", "Cosmetics", "Jewelry", "Glasses"] as const;
export type CatalogueType = typeof catalogueTypes[number];

type CatalogueInterest = { name: string; type: CatalogueType; categories?: readonly string[] };

export const jewelryCategories = ["sets", "lockets", "earrings combination"];

const interests: Record<string, CatalogueInterest> = {
  "apparels-Outwear": { name: "Outerwear", type: "Apparel", categories: ["outerwear", "outwear", "jackets", "warsaw jackets", "hoodies", "zipper hoodies", "coats"] },
  "apparels-Tops": { name: "Tops", type: "Apparel", categories: ["tops", "shirts", "t-shirts", "casual shirts", "dress shirts", "round-neck shirts", "under shirts", "blouses"] },
  "apparels-Pants": { name: "Pants", type: "Apparel", categories: ["pants", "trousers", "slacks"] },
  "apparels-Jeans": { name: "Jeans", type: "Apparel", categories: ["jeans", "denim jeans", "pants", "trousers", "slacks"] },
  "cosmetics-Eye Makeup": {
    name: "Eye Makeup",
    type: "Cosmetics",
    categories: ["eye makeup", "eyeshadow", "eyeshadows", "eyeliner", "eyeliners", "mascara", "mascaras"],
  },
  "cosmetics-Foundation": { name: "Foundation", type: "Cosmetics", categories: ["foundation", "foundations"] },
  "cosmetics-Lipstick": { name: "Lipstick", type: "Cosmetics", categories: ["lipstick", "lipsticks"] },
  "cosmetics-Hair Color": {
    name: "Hair Color",
    type: "Cosmetics",
    categories: ["hair color", "hair colors", "hair colour", "hair colours", "hair dye"],
  },
  "accessories-Jewelry": { name: "Jewelry", type: "Jewelry", categories: jewelryCategories },
  "accessories-Glasses": { name: "Glasses", type: "Glasses" },
};

export function normalizeCatalogueType(value?: string | null): CatalogueType {
  return catalogueTypes.find(type => type.toLowerCase() === value?.toLowerCase()) || "Apparel";
}

export function getCatalogueInterest(key?: string): CatalogueInterest | undefined {
  return key && Object.prototype.hasOwnProperty.call(interests, key) ? interests[key] : undefined;
}

export function lastCatalogueInterest(keys: string[] = []) {
  return keys.slice().reverse().find(getCatalogueInterest);
}

export function interestCataloguePath(key?: string) {
  const interest = getCatalogueInterest(key);
  if (!key || !interest) return undefined;
  return `/home/suggestion?${new URLSearchParams({ type: interest.type, interest: key })}`;
}
