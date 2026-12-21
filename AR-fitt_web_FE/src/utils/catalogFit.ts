export type CatalogFit = 'top' | 'pants' | 'shorts' | 'skirt' | 'dress' | 'hat' | 'shoes' | 'bag' | 'glasses' | 'earrings' | 'necklace';

export function getCatalogFit(category?: string, name?: string): CatalogFit | undefined {
  if (/\b(?:shorts|round[ -]up jeans)\b/i.test(name ?? '')) return 'shorts';
  const item = classify(name ?? '', false);
  if (item === 'hat' || item === 'dress' || item === 'skirt' || item === 'pants') return item;
  return classify(category ?? '', false) ?? classify(name ?? '', true) ?? classify(category ?? '', true);
}

function classify(label: string, generic: boolean): CatalogFit | undefined {
  if (/\b(hats?|caps?|beanies?|toques?|snapbacks?|fedoras?|berets?|headwear)\b/i.test(label)) return 'hat';
  if (/\b(shorts)\b/i.test(label)) return 'shorts';
  if (/\b(?:frocks?|frooks?|frouks?|tunics?|dresses|dress(?!\s+(?:shirts?|pants|trousers|shoes|coats?)\b)|gowns?|abayas?|kaftans?|caftans?|maxis?|kurtas?|kurtis?|kameez|anarkali|jalabiyas?|lehengas?|sarees?|saris?|maxi dresses)\b/i.test(label)) return 'dress';
  if (/\b(shirts?|jackets?|hoodies?|sweaters?|sweatshirts?|jumpers?|pullovers?|knitwear|tops?|coats?|polos?|blouses?|v[\s-]*neck|split[\s-]*neck|open[\s-]*(?:neck|collar)|henleys?)\b/i.test(label)) return 'top';
  if (/\b(pants|jeans|trousers|slacks|leggings|chinos|joggers|shalwar|salwar|palazzos?|cargos?)\b/i.test(label)) return 'pants';
  if (/\bskirts?\b/i.test(label)) return 'skirt';
  if (/\b(shoes?|sneakers?|boots?|trainers?|sandals?)\b/i.test(label)) return 'shoes';
  if (/\b(bags?|purses?|handbags?|totes?)\b/i.test(label)) return 'bag';
  if (/\b(glasses|sunglasses|eyeglasses|spectacles|eyewear|optical frames)\b/i.test(label)) return 'glasses';
  if (/\bearrings?\b/i.test(label)) return 'earrings';
  if (/\b(necklaces?|lockets?|pendants?)\b/i.test(label)) return 'necklace';
  if (generic && /\bapparel\b/i.test(label)) return 'top';
}
