import type { StoreThemePalette } from '../types/metjar';

/**
 * Storefront theming from the palette the organization manager saved in
 * «بيانات المتجر وشكله». The classic black/gold identity is only the
 * default for stores that never picked colors; a saved palette must be
 * what the customer actually sees.
 */
export const DEFAULT_STORE_PALETTE: StoreThemePalette = {
  primary: '#171512',
  secondary: '#24211C',
  accent: '#C9A227',
  surface: '#FAF7F0',
  acceptedFromLogo: false,
};

const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export const normalizeHex = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string' || !HEX_RE.test(value.trim())) return fallback;
  let hex = value.trim().slice(1);
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  return `#${hex.toUpperCase()}`;
};

export const resolveStorePalette = (
  palette: Partial<StoreThemePalette> | null | undefined
): StoreThemePalette => ({
  primary: normalizeHex(palette?.primary, DEFAULT_STORE_PALETTE.primary),
  secondary: normalizeHex(palette?.secondary, DEFAULT_STORE_PALETTE.secondary),
  accent: normalizeHex(palette?.accent, DEFAULT_STORE_PALETTE.accent),
  surface: normalizeHex(palette?.surface, DEFAULT_STORE_PALETTE.surface),
  acceptedFromLogo: Boolean(palette?.acceptedFromLogo),
});

const rgb = (hex: string): [number, number, number] => {
  const n = normalizeHex(hex, '#000000').slice(1);
  return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16)) as [number, number, number];
};

const luminance = (hex: string): number => {
  const [r, g, b] = rgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrastRatio = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Black or white, whichever stays readable on the given background. */
export const readableTextOn = (background: string): string =>
  contrastRatio(background, '#FFFFFF') >= contrastRatio(background, '#171512')
    ? '#FFFFFF'
    : '#171512';

const shade = (hex: string, factor: number): string => {
  const parts = rgb(hex).map((v) =>
    Math.max(0, Math.min(255, Math.round(v * factor))).toString(16).padStart(2, '0')
  );
  return `#${parts.join('').toUpperCase()}`;
};

/**
 * Accent darkened until it is readable as small text on a light surface
 * (prices, links). Gold #C9A227 on white is ~2.4:1, so classic stores get
 * the deep-gold ink; an already-dark accent passes through unchanged.
 */
export const accentInkOnLight = (accent: string): string => {
  let ink = normalizeHex(accent, DEFAULT_STORE_PALETTE.accent);
  for (let i = 0; i < 12 && contrastRatio(ink, '#FFFFFF') < 4.5; i += 1) {
    ink = shade(ink, 0.82);
  }
  return ink;
};

/** Accent on the primary (hero) background, swapped for readable text if needed. */
export const accentOnPrimary = (palette: StoreThemePalette): string =>
  contrastRatio(palette.accent, palette.primary) >= 3
    ? palette.accent
    : readableTextOn(palette.primary);

/** CSS custom properties consumed by the store-* Tailwind colors. */
export const storePaletteVars = (
  palette: Partial<StoreThemePalette> | null | undefined
): Record<string, string> => {
  const p = resolveStorePalette(palette);
  return {
    '--store-primary': p.primary,
    '--store-secondary': p.secondary,
    '--store-accent': p.accent,
    '--store-surface': p.surface,
    '--store-on-primary': readableTextOn(p.primary),
    '--store-on-accent': readableTextOn(p.accent),
    '--store-accent-ink': accentInkOnLight(p.accent),
    '--store-accent-on-primary': accentOnPrimary(p),
  };
};
