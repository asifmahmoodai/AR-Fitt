import type { CatalogFit } from './catalogFit';
export type GlassesFrame = 'round' | 'rectangle' | 'narrow' | 'cat-eye' | 'optical' | 'burgundy-rectangle';

export const burgundyEyewear = { frame: 'burgundy-rectangle', color: '#1a1416',
  accent: '#5c1622', lens: 'clear', tint: '#000000' } as const;

export const eyewearStyles: Record<GlassesFrame, { label: string; color: string; lens: 'clear' | 'dark' }> = {
  round: { label: 'Classic Round', color: '#59382c', lens: 'clear' },
  rectangle: { label: 'Rectangle / Wayfarer', color: '#171719', lens: 'clear' },
  narrow: { label: 'White Narrow Retro', color: '#f1eee8', lens: 'dark' },
  'cat-eye': { label: 'Black Cat-Eye', color: '#19191c', lens: 'dark' },
  'burgundy-rectangle': { label: 'Burgundy Brow Rectangle', color: burgundyEyewear.color, lens: 'clear' },
  optical: { label: 'Black Optical', color: '#111111', lens: 'clear' },
};

export type EyewearConfig = { frame: GlassesFrame; color: string; lens: 'clear' | 'dark'; tint: string; accent?: string };
const eyewearPrefix = 'arfitt-eyewear:';
const validColor = (value: string) => /^#[\da-f]{6}$/i.test(value);

export function readEyewearConfig(value?: string | null): EyewearConfig | undefined {
  if (!value?.startsWith(eyewearPrefix)) return;
  const [frame, color, lens, tint, accent, extra] = value.slice(eyewearPrefix.length).split(',');
  if (extra !== undefined || (accent !== undefined && !validColor(accent)) || !Object.prototype.hasOwnProperty.call(eyewearStyles, frame) ||
      !validColor(color ?? '') || !validColor(tint ?? '') || (lens !== 'clear' && lens !== 'dark')) return;
  if (frame === burgundyEyewear.frame && !accent && color.toLowerCase() === '#60212d') {
    return { ...burgundyEyewear, lens, tint };
  }
  return { frame: frame as GlassesFrame, color, lens, tint, ...(accent ? { accent } : {}) };
}

export function writeEyewearConfig({ frame, color, lens, tint, accent }: EyewearConfig) {
  return eyewearPrefix + [frame, color, lens, tint, ...(accent ? [accent] : [])].join(',');
}

export function inferEyewear(name: string): EyewearConfig {
  const frame: GlassesFrame = /\bburgundy brow\b/i.test(name) ? 'burgundy-rectangle'
    : /\bcat[ -]?eye\b/i.test(name) ? 'cat-eye'
    : /\bnarrow\b/i.test(name) ? 'narrow' : /\bround\b/i.test(name) ? 'round'
      : /\boptical\b/i.test(name) && !/\b(?:rectangle|wayfarer)\b/i.test(name) ? 'optical' : 'rectangle';
  if (frame === burgundyEyewear.frame) return { ...burgundyEyewear };
  const style = eyewearStyles[frame];
  const lens = /sunglasses/i.test(name) ? 'dark' : style.lens;
  return { frame, color: getColor(name, style.color), lens, tint: lens === 'dark' ? '#222128' : '#c7dbe5' };
}

export type HatStyle = 'los-angeles' | 'kenzo' | 'shs' | 'picnic' | 'wool' | 'cap';

export type AccessoryPreview =
  | { kind: 'hat'; crown: string; visor: string; style: HatStyle }
  | ({ kind: 'glasses' } & EyewearConfig)
  | { kind: 'jewelry'; style: 'set' | 'locket' | 'necklace' | 'earrings' };

export function getAccessoryPreview(fit?: CatalogFit, name = '', category = '', lensId?: string | null): AccessoryPreview | undefined {
  if (fit === 'hat' && !/\b(?:fedora|bucket|cowboy|beret)\b/i.test(name)) {
    const style: HatStyle = /los ang(e|a)l/i.test(name) ? 'los-angeles'
      : /\bkenzo\b/i.test(name) ? 'kenzo' : /\bshs\b/i.test(name) ? 'shs'
        : /\bpicnic\b/i.test(name) ? 'picnic' : /\b(?:wool|beanie)\b/i.test(name) ? 'wool' : 'cap';
    const colors = {
      'los-angeles': ['#322467', '#e7dfcc'],
      kenzo: ['#31568e', '#dc6491'],
      shs: ['#df3526', '#d92f22'],
      picnic: ['#f0e6e4', '#eddae2'],
      wool: ['#191e32', '#191e32'],
      cap: [getColor(name, '#272629'), getColor(name, '#272629')],
    }[style];
    return { kind: 'hat', crown: colors[0], visor: colors[1], style };
  }
  if (fit === 'glasses' || /\b(?:eyewear|frames)\b/i.test(category + ' ' + name)) {
    return { kind: 'glasses', ...(readEyewearConfig(lensId) ?? inferEyewear(name)) };
  }
  const matchingSet = /\bset\b/i.test(name) && /\b(?:pearls?|pendants?|necklaces?)\b/i.test(name) && /\bearrings?\b/i.test(name);
  if (matchingSet) return { kind: 'jewelry', style: 'set' };
  if (fit === 'earrings') return { kind: 'jewelry', style: 'earrings' };
  if (fit === 'necklace') return { kind: 'jewelry', style: /locket|heart/i.test(name) ? 'locket' : 'necklace' };
  if (/jewel(?:l)?ry/i.test(category) && /\bset\b/i.test(name) && !/\b(?:ring|bracelet)\b/i.test(name)) {
    return { kind: 'jewelry', style: 'set' };
  }
}

function getColor(name: string, fallback: string) {
  const colors: Record<string, string> = {
    black: '#161618', brown: '#59382c', tortoise: '#65412c', green: '#294e3b', blue: '#233f6b',
    navy: '#171d36', grey: '#555558', gray: '#555558', white: '#dedbd5',
    red: '#83252b', pink: '#bb6f85', beige: '#b19d83',
  };
  const label = name.toLowerCase().match(/\b(black|brown|tortoise|green|blue|navy|grey|gray|white|red|pink|beige)\b/)?.[0];
  return label ? colors[label] : fallback;
}
