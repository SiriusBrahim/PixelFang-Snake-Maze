import { ThemeColors } from '../types.ts';
import { STORAGE_KEYS } from './storage.ts';

export type UiTheme = 'classic' | 'modern';

export const COLOR_KEYS = [
  'snakeHead',
  'snakeBody',
  'food',
  'map',
  'obstacle',
  'bonusOuter',
  'bonusInner',
  'grid',
  'particle',
] as const satisfies readonly (keyof ThemeColors)[];

export type CustomColorOverrides = Partial<ThemeColors>;

/**
 * Palettes owned by the 2027 visual system. Classic keeps the original Nokia
 * LCD look; Modern is the premium graphite/turquoise/lime language described in
 * docs/PIXELFANG_2027_THEME_CONCEPT.md.
 */
export const UI_THEME_COLORS: Record<UiTheme, ThemeColors> = {
  classic: {
    snakeHead: '#555555',
    snakeBody: '#202820',
    food: '#D32F2F',
    map: '#C7F0D8',
    obstacle: '#3A3F44',
    bonusOuter: '#FFD700',
    bonusInner: '#E91E63',
    grid: '#A2C5B1',
    particle: '#2E7D32',
  },
  modern: {
    snakeHead: '#75F3C5',
    snakeBody: '#16A085',
    food: '#FF6B8A',
    map: '#101A20',
    obstacle: '#33434B',
    bonusOuter: '#F9D65C',
    bonusInner: '#7C5CFF',
    grid: '#263A42',
    particle: '#55E6C1',
  },
};

/**
 * Storage key per colour. The first four keys are the original customisation
 * surface and must keep working for existing installs; the remaining five make
 * presets and the colour picker actually survive a restart.
 */
export const CUSTOM_COLOR_STORAGE_KEYS: Record<keyof ThemeColors, string> = {
  snakeHead: STORAGE_KEYS.customSnakeHeadColor,
  snakeBody: STORAGE_KEYS.customSnakeBodyColor,
  food: STORAGE_KEYS.customFoodColor,
  map: STORAGE_KEYS.customMapColor,
  obstacle: STORAGE_KEYS.customObstacleColor,
  bonusOuter: STORAGE_KEYS.customBonusOuterColor,
  bonusInner: STORAGE_KEYS.customBonusInnerColor,
  grid: STORAGE_KEYS.customGridColor,
  particle: STORAGE_KEYS.customParticleColor,
};

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function isValidThemeColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value.trim());
}

/**
 * Resolve the palette actually painted on the board: the selected theme is the
 * base, and every persisted custom colour overrides it. Before this merge the
 * picker stored values that the game never read, so customisation looked broken.
 */
export function resolveThemeColors(
  theme: UiTheme,
  overrides?: CustomColorOverrides | null
): ThemeColors {
  const resolved: ThemeColors = { ...UI_THEME_COLORS[theme] };
  if (!overrides) return resolved;

  for (const key of COLOR_KEYS) {
    const candidate = overrides[key];
    if (isValidThemeColor(candidate)) resolved[key] = candidate.trim();
  }
  return resolved;
}

export function hasCustomColors(overrides?: CustomColorOverrides | null): boolean {
  if (!overrides) return false;
  return COLOR_KEYS.some((key) => isValidThemeColor(overrides[key]));
}

export function readCustomColorOverrides(
  getItem: (key: string) => string | null
): CustomColorOverrides {
  const overrides: CustomColorOverrides = {};
  for (const key of COLOR_KEYS) {
    const value = getItem(CUSTOM_COLOR_STORAGE_KEYS[key]);
    if (isValidThemeColor(value)) overrides[key] = value.trim();
  }
  return overrides;
}

export function persistCustomColorOverrides(
  colors: ThemeColors,
  setItem: (key: string, value: string) => void
): void {
  for (const key of COLOR_KEYS) {
    if (isValidThemeColor(colors[key])) setItem(CUSTOM_COLOR_STORAGE_KEYS[key], colors[key]);
  }
}

export function clearCustomColorOverrides(removeItem: (key: string) => void): void {
  for (const key of COLOR_KEYS) removeItem(CUSTOM_COLOR_STORAGE_KEYS[key]);
}
