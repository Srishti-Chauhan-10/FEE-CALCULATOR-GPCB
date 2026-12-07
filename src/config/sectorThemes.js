/**
 * Colour themes for the six sectors (Type of Activity).
 * Keys MUST match the ACTIVITY_TYPES entries exactly. Single source of truth:
 * the frontend receives these through /api/config and applies them as CSS variables.
 *
 *  primary   -> buttons, selected options, active borders, icons, headings
 *  secondary -> supporting accents, borders, decorative elements, chart secondary tones
 *  accent    -> background accent (page tint, panels, subtle fills)
 */
export const SECTOR_THEMES = {
  'Genset as the only source': {
    id: 'genset',
    primary: '#287A50',
    secondary: '#A8CBB4',
    accent: '#EAF3EC',
  },
  'Aqua Culture Activities': {
    id: 'aquaculture',
    primary: '#147D83',
    secondary: '#75C9C2',
    accent: '#E5F5F2',
  },
  'Coffee Pulping Activities': {
    id: 'coffee',
    primary: '#895638',
    secondary: '#C58B60',
    accent: '#F5EDE3',
  },
  'Mining Projects': {
    id: 'mining',
    primary: '#596575',
    secondary: '#D19A45',
    accent: '#ECEFF2',
  },
  'Industrial Sectors': {
    id: 'industrial',
    primary: '#345B78',
    secondary: '#9EAFBD',
    accent: '#EAF0F4',
  },
  'Local Bodies & Infrastructure Projects': {
    id: 'local-bodies',
    primary: '#A15D49',
    secondary: '#D9BD98',
    accent: '#EDE9DD',
  },
};

/** Neutral white theme shown before any sector is chosen. */
export const DEFAULT_THEME = {
  id: 'default',
  primary: '#3F4B57',
  secondary: '#C9D0D7',
  accent: '#FFFFFF',
};

export function getPublicSectorThemes() {
  return {
    defaultTheme: DEFAULT_THEME,
    themes: SECTOR_THEMES,
  };
}
