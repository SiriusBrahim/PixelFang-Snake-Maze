import { describe, expect, it } from 'vitest';
import { DifficultyManager, hasCrossedBonusSpawnScore, rollFoodType } from './difficultyManager.ts';

describe('DifficultyManager', () => {
  it('retro profile exactly mirrors v1.0 parameters and thresholds', () => {
    const retro = new DifficultyManager('retro');
    expect(retro.getObstacleThreshold()).toBe(10);
    expect(retro.getBonusInterval()).toBe(10);
    expect(retro.getBonusPoints()).toBe(3);
    expect(retro.getSpeed(0)).toBe(300);
    expect(retro.getSpeed(10)).toBe(280);
    expect(retro.getSpeed(120)).toBe(80); // clamped at 80ms min speed
    expect(retro.getMaxObstacles(0)).toBe(0);
    expect(retro.getMaxObstacles(10)).toBe(4);
    expect(retro.getMaxObstacles(20)).toBe(8);
  });

  it('modern profile delays obstacles until 40 points', () => {
    const modern = new DifficultyManager('modern');
    expect(modern.getObstacleThreshold()).toBe(40);
    expect(modern.getMaxObstacles(10)).toBe(0);
    expect(modern.getMaxObstacles(39)).toBe(0);
    expect(modern.getMaxObstacles(40)).toBe(4);
    expect(modern.getLevel(10)).toBe(1);
    expect(modern.getLevel(50)).toBe(3);
  });

  it('detects bonus checkpoints crossed by multi-point food effects', () => {
    expect(hasCrossedBonusSpawnScore(7, 12, 'modern')).toBe(true);
    expect(hasCrossedBonusSpawnScore(8, 12, 'modern')).toBe(false);
    expect(hasCrossedBonusSpawnScore(9, 10, 'retro')).toBe(true);
    expect(hasCrossedBonusSpawnScore(10, 12, 'retro')).toBe(false);
    expect(hasCrossedBonusSpawnScore(12, 11, 'modern')).toBe(false);
  });

  it('uses a reduced weighted special-food chance and preserves mode gating', () => {
    expect(rollFoodType(() => 0.05, false, 15)).toBe('golden');
    expect(rollFoodType(() => 0.13, false, 15)).toBe('ice');
    expect(rollFoodType(() => 0.18, false, 15)).toBe('poison');
    expect(rollFoodType(() => 0.22, false, 15)).toBe('mystery');
    expect(rollFoodType(() => 0.5, false, 15)).toBe('regular');
    expect(rollFoodType(() => 0.01, true, 50)).toBe('regular');
    expect(rollFoodType(() => 0.01, false, 14)).toBe('regular');
  });

  it('allows switching between profiles at runtime', () => {
    const manager = new DifficultyManager('modern');
    expect(manager.getProfile()).toBe('modern');
    manager.setProfile('retro');
    expect(manager.getProfile()).toBe('retro');
    expect(manager.getObstacleThreshold()).toBe(10);
  });
});
