import { describe, expect, it } from 'vitest';
import { ThemeColors } from '../types.ts';
import {
  COLOR_KEYS,
  CUSTOM_COLOR_STORAGE_KEYS,
  UI_THEME_COLORS,
  clearCustomColorOverrides,
  hasCustomColors,
  isValidThemeColor,
  persistCustomColorOverrides,
  readCustomColorOverrides,
  resolveThemeColors,
} from './themeColors.ts';

const fullPalette = (overrides: Partial<ThemeColors> = {}): ThemeColors => ({
  ...UI_THEME_COLORS.classic,
  ...overrides,
});

describe('theme palettes', () => {
  it('defines every colour for both themes', () => {
    for (const theme of ['classic', 'modern'] as const) {
      for (const key of COLOR_KEYS) {
        expect(isValidThemeColor(UI_THEME_COLORS[theme][key])).toBe(true);
      }
    }
  });

  it('keeps the original Nokia palette for the Classic theme', () => {
    expect(UI_THEME_COLORS.classic.map).toBe('#C7F0D8');
    expect(UI_THEME_COLORS.classic.snakeBody).toBe('#202820');
    expect(UI_THEME_COLORS.classic.food).toBe('#D32F2F');
  });
});

describe('resolveThemeColors', () => {
  it('returns the selected theme when nothing is customised', () => {
    expect(resolveThemeColors('classic')).toEqual(UI_THEME_COLORS.classic);
    expect(resolveThemeColors('modern', null)).toEqual(UI_THEME_COLORS.modern);
    expect(resolveThemeColors('modern', {})).toEqual(UI_THEME_COLORS.modern);
  });

  it('applies custom colours on top of the selected theme', () => {
    const resolved = resolveThemeColors('modern', {
      snakeHead: '#FF0000',
      food: '#00FF00',
    });

    expect(resolved.snakeHead).toBe('#FF0000');
    expect(resolved.food).toBe('#00FF00');
    // Untouched keys keep coming from the theme.
    expect(resolved.snakeBody).toBe(UI_THEME_COLORS.modern.snakeBody);
    expect(resolved.grid).toBe(UI_THEME_COLORS.modern.grid);
  });

  it('keeps a custom colour when the player switches theme', () => {
    const overrides = { food: '#123456' };

    expect(resolveThemeColors('classic', overrides).food).toBe('#123456');
    expect(resolveThemeColors('modern', overrides).food).toBe('#123456');
    // The surrounding palette still follows the theme.
    expect(resolveThemeColors('classic', overrides).map).toBe(
      UI_THEME_COLORS.classic.map
    );
    expect(resolveThemeColors('modern', overrides).map).toBe(
      UI_THEME_COLORS.modern.map
    );
  });

  it('ignores invalid stored values', () => {
    const resolved = resolveThemeColors('classic', {
      food: 'red',
      map: '#GGGGGG',
      grid: '',
      particle: undefined,
    });

    expect(resolved.food).toBe(UI_THEME_COLORS.classic.food);
    expect(resolved.map).toBe(UI_THEME_COLORS.classic.map);
    expect(resolved.grid).toBe(UI_THEME_COLORS.classic.grid);
    expect(resolved.particle).toBe(UI_THEME_COLORS.classic.particle);
  });

  it('trims stored whitespace', () => {
    expect(resolveThemeColors('classic', { food: '  #ABCDEF ' }).food).toBe('#ABCDEF');
  });
});

describe('custom colour persistence', () => {
  it('round-trips the full palette through storage', () => {
    const store = new Map<string, string>();
    const palette = fullPalette({ snakeHead: '#010203', grid: '#0A0B0C' });

    persistCustomColorOverrides(palette, (key, value) => store.set(key, value));
    const restored = readCustomColorOverrides((key) => store.get(key) ?? null);

    expect(hasCustomColors(restored)).toBe(true);
    for (const key of COLOR_KEYS) {
      expect(restored[key]).toBe(palette[key]);
    }
    expect(resolveThemeColors('modern', restored)).toEqual(palette);
  });

  it('still reads the four keys older builds wrote', () => {
    const store = new Map<string, string>([
      [CUSTOM_COLOR_STORAGE_KEYS.snakeHead, '#111111'],
      [CUSTOM_COLOR_STORAGE_KEYS.snakeBody, '#222222'],
      [CUSTOM_COLOR_STORAGE_KEYS.food, '#333333'],
      [CUSTOM_COLOR_STORAGE_KEYS.map, '#444444'],
    ]);

    const restored = readCustomColorOverrides((key) => store.get(key) ?? null);

    expect(restored).toEqual({
      snakeHead: '#111111',
      snakeBody: '#222222',
      food: '#333333',
      map: '#444444',
    });
    expect(resolveThemeColors('classic', restored).food).toBe('#333333');
  });

  it('reports no customisation for an empty or absent store', () => {
    const store = new Map<string, string>();

    expect(hasCustomColors({})).toBe(false);
    expect(hasCustomColors(null)).toBe(false);
    expect(hasCustomColors(undefined)).toBe(false);
    expect(hasCustomColors(readCustomColorOverrides(() => null))).toBe(false);
    expect(readCustomColorOverrides((key) => store.get(key) ?? null)).toEqual({});
  });

  it('clears every custom colour so the theme palette applies again', () => {
    const store = new Map<string, string>();
    persistCustomColorOverrides(fullPalette(), (key, value) => store.set(key, value));
    expect(store.size).toBe(COLOR_KEYS.length);

    clearCustomColorOverrides((key) => store.delete(key));

    expect(store.size).toBe(0);
    expect(
      resolveThemeColors(
        'modern',
        readCustomColorOverrides((key) => store.get(key) ?? null)
      )
    ).toEqual(UI_THEME_COLORS.modern);
  });
});
