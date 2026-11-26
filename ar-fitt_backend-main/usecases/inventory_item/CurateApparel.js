const sizeAliases = {
  XXS: 'XXS', EXTRAEXTRASMALL: 'XXS', XS: 'XS', EXTRASMALL: 'XS',
  S: 'S', SMALL: 'S', M: 'M', MEDIUM: 'M', L: 'L', LARGE: 'L',
  XL: 'XL', EXTRALARGE: 'XL', XXL: 'XXL', '2XL': 'XXL', EXTRAEXTRALARGE: 'XXL',
  XXXL: 'XXXL', '3XL': 'XXXL', EXTRAEXTRAEXTRALARGE: 'XXXL',
  ONESIZE: 'ONE', ONESIZEFITSALL: 'ONE', FREESIZE: 'ONE', OS: 'ONE', OSFA: 'ONE',
};
export const normalizeSize = value => sizeAliases[String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '')] || null;
const clean = value => String(value || '').toLowerCase().replace(/\bgrey\b/g, 'gray').replace(/[^a-z0-9]+/g, ' ').trim();
export const recommendationValues = value => [...new Set(String(value || '').split(/[,;\n]/).map(v => v.trim()).filter(v => v && !/^(none|unknown|n\/a)$/i.test(v)))];

// Use saved scan signals and current catalogue availability. Size mismatches
// never become suggestions, even when an older scan explicitly named them.
export function curateApparel(products, profile, limit = 4) {
  if (!profile) return { items: [], eligibleCount: 0 };
  const size = normalizeSize(profile.recommended_size);
  const colors = recommendationValues(profile.recommended_colors);
  const ids = recommendationValues(profile.recommended_shirts);
  const ranked = products.flatMap(product => {
    const sizes = product.sizes.map(s => normalizeSize(s.size)).filter(Boolean);
    if (size && !sizes.includes(size) && !sizes.includes('ONE')) return [];
    const exactSize = Boolean(size && sizes.includes(size));
    const oneSize = sizes.includes('ONE');
    const colorText = ` ${clean([product.name, ...product.colors.map(c => c.color)].join(' '))} `;
    const matchedColors = colors.filter(color => {
      const phrase = clean(color);
      return phrase && colorText.includes(` ${phrase} `);
    });
    const namedIndex = ids.indexOf(product.id);
    // Missing size/color/ID evidence is not a personalized match.
    if (!exactSize && !oneSize && !matchedColors.length && namedIndex < 0) return [];
    const score = (exactSize ? 40 : oneSize ? 10 : 0)
      + (matchedColors.length ? 30 - Math.min(colors.indexOf(matchedColors[0]), 8) * 2 + (matchedColors.length - 1) * 2 : 0)
      + (namedIndex >= 0 ? 60 - Math.min(namedIndex, 12) * 3 : 0);
    const matchReasons = [
      ...(exactSize ? [`Available in ${size}`] : oneSize ? ['One size'] : ['Check available sizes']),
      ...(matchedColors.length ? [`${matchedColors.join(', ')} matches your recommended colours`] : []),
      ...(namedIndex >= 0 ? ['Recommended by your scan'] : []),
    ];
    return [{ product, score, matchedColors, matchReasons }];
  });
  const selected = [];
  const colorCounts = new Map();
  while (ranked.length && selected.length < Math.max(0, Math.min(4, limit))) {
    // Prefer a little colour variety when similarly strong matches exist.
    const adjustedScore = entry => entry.score - entry.matchedColors.reduce((sum, c) => sum + (colorCounts.get(c) || 0) * 8, 0);
    ranked.sort((a, b) => adjustedScore(b) - adjustedScore(a) || a.product.name.localeCompare(b.product.name) || a.product.id.localeCompare(b.product.id));
    const chosen = ranked.shift();
    selected.push(chosen);
    for (const color of chosen.matchedColors) colorCounts.set(color, (colorCounts.get(color) || 0) + 1);
  }
  return { items: selected.map(({ product, matchReasons }) => ({ ...product, matchReasons })), eligibleCount: selected.length + ranked.length };
}
