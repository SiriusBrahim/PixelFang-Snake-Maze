import { describe, expect, it } from 'vitest';
import { applyFoodEffect, FOOD_DEFINITIONS } from './foodTypes.ts';

describe('revised food effects', () => {
  it('defines playfield lifetimes', () => {
    expect(FOOD_DEFINITIONS.golden.displayDurationMs).toBe(8000);
    expect(FOOD_DEFINITIONS.ice.displayDurationMs).toBe(9000);
    expect(FOOD_DEFINITIONS.poison.displayDurationMs).toBe(12000);
    expect(FOOD_DEFINITIONS.ghost.displayDurationMs).toBe(7000);
    expect(FOOD_DEFINITIONS.mystery.displayDurationMs).toBe(7000);
  });
  it('applies golden and bonus rewards', () => {
    expect(applyFoodEffect('golden')).toMatchObject({ scoreDelta: 5, segmentsDelta: 2 });
    expect(applyFoodEffect('bonus')).toMatchObject({ scoreDelta: 10, segmentsDelta: 1 });
  });
  it('applies temporary ice and poison speed modifiers', () => {
    expect(applyFoodEffect('ice')).toMatchObject({ scoreDelta: 1, segmentsDelta: 1, durationMs: 5000 });
    expect(applyFoodEffect('poison')).toMatchObject({ scoreDelta: -1, segmentsDelta: -3, durationMs: 4000 });
  });
  it('grants five seconds of tail ghosting', () => {
    expect(applyFoodEffect('ghost')).toMatchObject({ scoreDelta: 2, segmentsDelta: 1, ghostDurationMs: 5000 });
  });
  it('doubles mystery score and length values while retaining effect duration', () => {
    expect(applyFoodEffect('mystery', () => 0.1)).toMatchObject({ scoreDelta: 10, segmentsDelta: 4 });
    expect(applyFoodEffect('mystery', () => 0.4)).toMatchObject({ scoreDelta: 2, segmentsDelta: 2, durationMs: 5000 });
    expect(applyFoodEffect('mystery', () => 0.6)).toMatchObject({ scoreDelta: -2, segmentsDelta: -6, durationMs: 4000 });
    expect(applyFoodEffect('mystery', () => 0.9)).toMatchObject({ scoreDelta: 4, segmentsDelta: 2, ghostDurationMs: 5000 });
  });
});
