/**
 * Sector colour theme helpers. The palettes come from the server (/api/config ->
 * sectorThemes) so there is a single source of truth. Pure colour maths lives here
 * so charts and the PDF use exactly the same shades as the CSS.
 */

function hexToRgb(hex) {
  const h = String(hex).replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function rgbToHex([r, g, b]) {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

/** Mixes `hex` with `withHex` (pct = share of `withHex`, 0..1) in sRGB. */
export function mixHex(hex, withHex, pct) {
  const a = hexToRgb(hex);
  const b = hexToRgb(withHex);
  return rgbToHex(a.map((v, i) => v * (1 - pct) + b[i] * pct));
}

/** Derived shades used by charts / PDF (the CSS derives the same ones with color-mix). */
export function buildThemeColors({ primary, secondary, accent }) {
  return {
    primary,
    secondary,
    accent,
    deep: mixHex(primary, '#000000', 0.55), // darkest: banners, headings
    dark: mixHex(primary, '#000000', 0.3), // hover / gradient start
    soft: mixHex(secondary, '#ffffff', 0.55), // inactive chart bars
    track: mixHex(accent, secondary, 0.35), // chart track
    tint: mixHex(accent, '#ffffff', 0.5), // light panels
  };
}

/** Converts #rrggbb to a PDF "r g b" colour string (0..1). */
export function hexToPdfColor(hex) {
  return hexToRgb(hex)
    .map((v) => (v / 255).toFixed(3))
    .join(' ');
}

/** Neutral white palette = base theme shown before a sector is selected. */
export const DEFAULT_THEME_DEF = {
  id: 'default',
  primary: '#3F4B57',
  secondary: '#C9D0D7',
  accent: '#FFFFFF',
};
export const FALLBACK_THEME = buildThemeColors(DEFAULT_THEME_DEF);

/**
 * Applies a sector theme to the document (CSS variables + data-sector hook).
 * @returns {object} the derived theme colours
 */
export function applySectorTheme(themeDef) {
  const colors = buildThemeColors(themeDef);
  const root = document.documentElement;
  root.style.setProperty('--t-primary', colors.primary);
  root.style.setProperty('--t-secondary', colors.secondary);
  root.style.setProperty('--t-accent', colors.accent);
  root.dataset.sector = themeDef.id;
  return colors;
}
