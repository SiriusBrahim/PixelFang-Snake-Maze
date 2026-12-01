import { FoodType, Point } from '../types.ts';

export interface FoodItem { type: FoodType; position: Point; points: number; durationMs?: number; spawnTime: number; }
export interface FoodDefinition {
  type: FoodType; nameKey: string; points: number;
  shape: 'square' | 'circle' | 'star' | 'diamond' | 'triangle' | 'mystery';
  color: string; borderColor: string; descriptionKey: string; displayDurationMs: number;
}
export const FOOD_DEFINITIONS: Record<FoodType, FoodDefinition> = {
  regular: { type: 'regular', nameKey: 'food_regular', points: 1, shape: 'square', color: '#D32F2F', borderColor: '#B71C1C', descriptionKey: 'food_regular_desc', displayDurationMs: 0 },
  bonus: { type: 'bonus', nameKey: 'food_bonus', points: 10, shape: 'circle', color: '#FFD700', borderColor: '#E91E63', descriptionKey: 'food_bonus_desc', displayDurationMs: 5000 },
  golden: { type: 'golden', nameKey: 'food_golden', points: 5, shape: 'star', color: '#FFD700', borderColor: '#B8860B', descriptionKey: 'food_golden_desc', displayDurationMs: 8000 },
  ice: { type: 'ice', nameKey: 'food_ice', points: 1, shape: 'diamond', color: '#00E5FF', borderColor: '#0097A7', descriptionKey: 'food_ice_desc', displayDurationMs: 9000 },
  poison: { type: 'poison', nameKey: 'food_poison', points: -1, shape: 'triangle', color: '#9C27B0', borderColor: '#4A148C', descriptionKey: 'food_poison_desc', displayDurationMs: 12000 },
  ghost: { type: 'ghost', nameKey: 'food_ghost', points: 2, shape: 'mystery', color: '#B8E8FF', borderColor: '#557A9A', descriptionKey: 'food_ghost_desc', displayDurationMs: 7000 },
  mystery: { type: 'mystery', nameKey: 'food_mystery', points: 0, shape: 'mystery', color: '#FF9800', borderColor: '#E65100', descriptionKey: 'food_mystery_desc', displayDurationMs: 7000 },
};
export interface FoodEffectResult {
  scoreDelta: number; segmentsDelta: number; speedMultiplier: number;
  durationMs: number; ghostDurationMs: number;
  sound: 'regular' | 'bonus' | 'golden' | 'ice' | 'poison' | 'ghost' | 'mystery';
}
function baseEffect(type: 'golden' | 'ice' | 'poison' | 'ghost'): FoodEffectResult {
  switch (type) {
    case 'golden': return { scoreDelta: 5, segmentsDelta: 2, speedMultiplier: 1, durationMs: 0, ghostDurationMs: 0, sound: 'golden' };
    case 'ice': return { scoreDelta: 1, segmentsDelta: 1, speedMultiplier: 1 / 0.75, durationMs: 5000, ghostDurationMs: 0, sound: 'ice' };
    case 'poison': return { scoreDelta: -1, segmentsDelta: -3, speedMultiplier: 1 / 1.2, durationMs: 4000, ghostDurationMs: 0, sound: 'poison' };
    case 'ghost': return { scoreDelta: 2, segmentsDelta: 1, speedMultiplier: 1, durationMs: 0, ghostDurationMs: 5000, sound: 'ghost' };
  }
}
export function applyFoodEffect(type: FoodType, random: () => number = Math.random): FoodEffectResult {
  if (type === 'mystery') {
    const choices = ['golden', 'ice', 'poison', 'ghost'] as const;
    const chosen = choices[Math.min(3, Math.floor(random() * choices.length))];
    const effect = baseEffect(chosen);
    return { ...effect, scoreDelta: effect.scoreDelta * 2, segmentsDelta: effect.segmentsDelta * 2, speedMultiplier: chosen === 'ice' ? 2 : chosen === 'poison' ? 1 / 1.4 : 1, sound: 'mystery' };
  }
  if (type === 'bonus') return { scoreDelta: 10, segmentsDelta: 1, speedMultiplier: 1, durationMs: 0, ghostDurationMs: 0, sound: 'bonus' };
  if (type === 'regular') return { scoreDelta: 1, segmentsDelta: 1, speedMultiplier: 1, durationMs: 0, ghostDurationMs: 0, sound: 'regular' };
  return baseEffect(type);
}
