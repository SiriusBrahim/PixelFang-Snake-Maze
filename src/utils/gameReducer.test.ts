import { describe, expect, it } from 'vitest';
import { GameLogic } from '../constants/gameConstants.ts';
import { createInitialGameState, gameReducer } from './gameReducer.ts';
import { difficultyManager } from './difficultyManager.ts';
import { isPathAvailable } from './pathfinding.ts';

describe('gameReducer', () => {
  it('falls back to maze for inherited object keys passed as a runtime mode', () => {
    const invalidMode = 'toString' as never;
    const initial = createInitialGameState(invalidMode);
    expect(initial.mode).toBe('maze');
    expect(initial.modeConfig.id).toBe('maze');

    const reset = gameReducer(createInitialGameState('classic'), {
      type: 'RESET',
      mode: invalidMode,
      randomSeed: 1,
    });
    expect(reset.mode).toBe('maze');
    expect(reset.modeConfig.id).toBe('maze');
  });

  it('normalizes an invalid mode in a restored snapshot', () => {
    const valid = createInitialGameState('classic');
    const restored = gameReducer(valid, {
      type: 'RESTORE',
      state: { ...valid, mode: 'toString' as never },
    });
    expect(restored.mode).toBe('maze');
    expect(restored.modeConfig.id).toBe('maze');
  });
  it('updates difficulty in state without mutating the shared difficulty manager', () => {
    const state = createInitialGameState('maze', [], 'modern');
    const managerProfile = difficultyManager.getProfile();

    const next = gameReducer(state, { type: 'SET_DIFFICULTY_PROFILE', profile: 'retro' });

    expect(next.difficultyProfile).toBe('retro');
    expect(difficultyManager.getProfile()).toBe(managerProfile);
  });

  it('wraps at the board edge without changing the configured direction', () => {
    const state = {
      ...createInitialGameState(),
      snake: [[0, 0], [1, 0], [2, 0]] as [number, number][],
      direction: 'LEFT' as const,
      food: [10, 10] as [number, number],
    };

    const next = gameReducer(state, { type: 'TICK', randomSeed: 1 });

    expect(next.snake[0]).toEqual([GameLogic.DEFAULT_GRID_SIZE - 1, 0]);
    expect(next.event?.wallHit).toBe(true);
  });

  it('rejects a 180-degree direction reversal', () => {
    const state = createInitialGameState();
    const queued = gameReducer(state, { type: 'QUEUE_DIRECTION', direction: 'DOWN' });
    const next = gameReducer(queued, { type: 'TICK', randomSeed: 2 });

    expect(queued).toBe(state);
    expect(next.direction).toBe('UP');
    expect(next.snake[0]).toEqual([10, 9]);
  });

  it('queues rapid valid turns and rejects duplicate pending directions', () => {
    const initial = createInitialGameState();
    const right = gameReducer(initial, { type: 'QUEUE_DIRECTION', direction: 'RIGHT' });
    const down = gameReducer(right, { type: 'QUEUE_DIRECTION', direction: 'DOWN' });
    const duplicate = gameReducer(down, { type: 'QUEUE_DIRECTION', direction: 'DOWN' });

    expect(down.directionQueue).toEqual(['RIGHT', 'DOWN']);
    expect(duplicate).toBe(down);
  });

  it('spawns replacement food only in a cell reachable from the moved snake', () => {
    const state = {
      ...createInitialGameState('maze'),
      snake: [[5, 5], [5, 6], [5, 7]] as [number, number][],
      direction: 'UP' as const,
      food: [5, 4] as [number, number],
      // A sealed pocket remains empty but must never receive replacement food.
      obstacles: [
        [10, 9], [11, 9], [12, 9],
        [10, 10],       [12, 10],
        [10, 11], [11, 11], [12, 11],
      ] as [number, number][],
    };

    // The ring encloses [11, 10]; toroidal wrapping must not make this pocket reachable.
    expect(isPathAvailable(
      state.snake[0],
      [11, 10],
      state.obstacles,
      GameLogic.DEFAULT_GRID_SIZE,
      GameLogic.DEFAULT_GRID_HEIGHT,
      state.snake.slice(1)
    )).toBe(false);

    for (let seed = 1; seed <= 20; seed += 1) {
      const next = gameReducer(state, { type: 'TICK', randomSeed: seed });
      expect(next.event?.type).toBe('regular-food');
      expect(next.food).not.toEqual([11, 10]);
      expect(isPathAvailable(
        next.snake[0],
        next.food,
        next.obstacles,
        GameLogic.DEFAULT_GRID_SIZE,
        GameLogic.DEFAULT_GRID_HEIGHT,
        next.snake.slice(1)
      )).toBe(true);
    }
  });

  it('declares victory when eating the final reachable food fills every remaining board cell', () => {
    const snake: [number, number][] = [[10, 10], [10, 11], [10, 12]];
    const food: [number, number] = [10, 9];
    const sealedPocket: [number, number] = [11, 10];
    const occupied = new Set([
      ...snake.map(([x, y]) => `${x},${y}`),
      `${food[0]},${food[1]}`,
      `${sealedPocket[0]},${sealedPocket[1]}`,
    ]);
    const obstacles: [number, number][] = [];

    for (let x = 0; x < GameLogic.DEFAULT_GRID_SIZE; x += 1) {
      for (let y = 0; y < GameLogic.DEFAULT_GRID_HEIGHT; y += 1) {
        if (!occupied.has(`${x},${y}`)) obstacles.push([x, y]);
      }
    }

    const state = {
      ...createInitialGameState('maze'),
      snake,
      direction: 'UP' as const,
      food,
      obstacles,
    };

    // After the move, the previous head becomes body and closes the pocket's last entrance.
    expect(isPathAvailable(
      food,
      sealedPocket,
      obstacles,
      GameLogic.DEFAULT_GRID_SIZE,
      GameLogic.DEFAULT_GRID_HEIGHT,
      snake
    )).toBe(false);

    const next = gameReducer(state, { type: 'TICK', randomSeed: 991 });

    expect(next.event?.type).toBe('victory');
    expect(next.score).toBe(1);
    expect(next.snake[0]).toEqual(food);
    expect(next.food).toEqual(food);
  });

  it('scores and grows by one segment when regular food is eaten', () => {
    const state = {
      ...createInitialGameState(),
      snake: [[2, 2], [2, 3], [2, 4]] as [number, number][],
      direction: 'UP' as const,
      food: [2, 1] as [number, number],
    };

    const next = gameReducer(state, { type: 'TICK', randomSeed: 3 });

    expect(next.score).toBe(1);
    expect(next.gameSpeed).toBe(GameLogic.INITIAL_SPEED - GameLogic.SPEED_INCREMENT);
    expect(next.snake).toHaveLength(4);
    expect(next.event?.type).toBe('regular-food');
  });

  it('awards bonus food and adds one segment', () => {
    const state = {
      ...createInitialGameState(),
      snake: [[2, 2], [2, 3], [2, 4]] as [number, number][],
      direction: 'UP' as const,
      food: [10, 10] as [number, number],
      bonusFood: [2, 1] as [number, number],
    };

    const next = gameReducer(state, { type: 'TICK', randomSeed: 4 });

    expect(next.score).toBe(10);
    expect(next.snake).toHaveLength(4);
    expect(next.bonusFood).toBeNull();
    expect(next.event?.type).toBe('bonus-food');
  });

  it('reports obstacle collisions without mutating the board', () => {
    const state = {
      ...createInitialGameState(),
      snake: [[2, 2], [2, 3], [2, 4]] as [number, number][],
      direction: 'UP' as const,
      food: [10, 10] as [number, number],
      obstacles: [[2, 1]] as [number, number][],
    };

    const next = gameReducer(state, { type: 'TICK', randomSeed: 5 });

    expect(next.event?.type).toBe('collision');
    expect(next.event?.diedToOwnTail).toBe(false);
    expect(next.snake).toEqual(state.snake);
  });

  it('freezes gameplay state after a terminal collision until reset', () => {
    const state = {
      ...createInitialGameState(),
      snake: [[2, 2], [2, 3], [2, 4]] as [number, number][],
      direction: 'UP' as const,
      food: [10, 10] as [number, number],
      obstacles: [[2, 1]] as [number, number][],
    };

    const collided = gameReducer(state, { type: 'TICK', randomSeed: 5 });
    expect(collided.event?.type).toBe('collision');

    const repeatedTick = gameReducer(collided, { type: 'TICK', randomSeed: 6 });
    const queuedInput = gameReducer(collided, { type: 'QUEUE_DIRECTION', direction: 'LEFT' });

    expect(repeatedTick).toBe(collided);
    expect(queuedInput).toBe(collided);
    expect(repeatedTick.eventId).toBe(collided.eventId);

    const reset = gameReducer(collided, { type: 'RESET', randomSeed: 7 });
    expect(reset.event).toBeNull();
    expect(reset.eventId).toBe(collided.eventId);
  });

  // ================= BFR-18 TAIL-FOLLOW SCENARIO TESTS (P0) =================
  describe('BFR-18 Tail-Follow Collision Scenarios', () => {
    it('(a) following own tail on normal move survives because tail cell vacates', () => {
      // Loop forming snake: head at [2,2], moving LEFT to [2,1] which is the current tail position
      // Snake: [2,2] (head), [3,2], [3,1], [2,1] (tail)
      const state = {
        ...createInitialGameState(),
        snake: [
          [2, 2],
          [3, 2],
          [3, 1],
          [2, 1],
        ] as [number, number][],
        direction: 'UP' as const, // Next step moves to [2,1]
        food: [15, 15] as [number, number], // Food is far away
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 10 });

      // Tail [2,1] vacated, so moving to [2,1] is NOT collision
      expect(next.event?.type).not.toBe('collision');
      expect(next.snake[0]).toEqual([2, 1]);
      expect(next.snake).toHaveLength(4);
    });

    it('(b) entering tail cell when eating food results in collision (tail remains)', () => {
      // Loop forming snake: head at [2,2], food is on [2,1] which ALSO happens to be tail cell
      const state = {
        ...createInitialGameState(),
        snake: [
          [2, 2],
          [3, 2],
          [3, 1],
          [2, 1],
        ] as [number, number][],
        direction: 'UP' as const, // Moving to [2,1]
        food: [2, 1] as [number, number], // Food is on tail cell!
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 11 });

      // Because it eats food, tail cannot vacate -> collision!
      expect(next.event?.type).toBe('collision');
      expect(next.event?.diedToOwnTail).toBe(true);
    });

    it('(c) entering a non-tail body segment always results in collision', () => {
      // Snake with head [2,2], body [3,2], [3,3], [3,4], [3,5].
      // Snake attempts to turn into [3,2] (which is its neck / non-tail body)
      const state = {
        ...createInitialGameState(),
        snake: [
          [2, 2],
          [3, 2],
          [3, 3],
          [3, 4],
          [3, 5],
        ] as [number, number][],
        direction: 'RIGHT' as const, // Head moves to [3,2] which is neck
        food: [15, 15] as [number, number],
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 12 });

      expect(next.event?.type).toBe('collision');
      expect(next.event?.diedToOwnTail).toBe(true);
    });

    it('(d) tail follow combined with wall wrapping survives', () => {
      // Snake head at [0, 5], moving LEFT -> wraps to [19, 5].
      // Tail is at [19, 5].
      const state = {
        ...createInitialGameState(),
        snake: [
          [0, 5],
          [1, 5],
          [1, 6],
          [19, 6],
          [19, 5], // tail at wrapped boundary
        ] as [number, number][],
        direction: 'LEFT' as const,
        food: [10, 10] as [number, number],
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 13 });

      expect(next.event?.wallHit).toBe(true);
      expect(next.event?.type).not.toBe('collision');
      expect(next.snake[0]).toEqual([19, 5]);
      expect(next.snake).toHaveLength(5);
    });
  });

  // ================= FR-13-R & FR-14-R GAME MODES & FOOD EFFECTS =================
  describe('Game Modes & Food Effects (FR-13-R, FR-14-R)', () => {
    it('classic mode never generates obstacles even after high scores', () => {
      let state = createInitialGameState('classic');
      expect(state.modeConfig.hasObstacles).toBe(false);
      expect(state.obstacles).toHaveLength(0);

      // Simulate eating food multiple times
      for (let i = 0; i < 15; i++) {
        state = {
          ...state,
          snake: [[5, 5], [5, 6], [5, 7]],
          direction: 'UP',
          food: [5, 4],
          score: 50 + i * 2,
        };
        state = gameReducer(state, { type: 'TICK', randomSeed: 100 + i });
        expect(state.obstacles).toHaveLength(0);
      }
    });

    it.each(['classic', 'time_attack'] as const)(
      '%s mode keeps specialized food disabled after the score threshold',
      (mode) => {
        const state = {
          ...createInitialGameState(mode),
          snake: [[5, 5], [5, 6], [5, 7]] as [number, number][],
          direction: 'UP' as const,
          food: [5, 4] as [number, number],
          score: 14,
        };

        const next = gameReducer(state, { type: 'TICK', randomSeed: 100 });

        expect(next.score).toBe(15);
        expect(next.foodType).toBe('regular');
      }
    );

    it('does not spawn bonus food before the 50-point and ten-normal-food gates', () => {
      const state = {
        ...createInitialGameState('maze'),
        snake: [[5, 5], [5, 6], [5, 7]] as [number, number][],
        direction: 'UP' as const,
        food: [5, 4] as [number, number],
        foodType: 'golden' as const,
        foodRemainingMs: 8000,
        score: 7,
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 42 });

      expect(next.score).toBe(12);
      expect(next.bonusFood).toBeNull();
      expect(next.event?.bonusSpawned).toBe(false);
    });

    it('waits for both five food pickups and the active-time cooldown before rolling a special food', () => {
      const state = {
        ...createInitialGameState('maze'),
        snake: [[5, 5], [5, 6], [5, 7]] as [number, number][],
        direction: 'UP' as const,
        food: [5, 4] as [number, number],
        score: 14,
        foodsSinceSpecial: 3,
        specialFoodCooldownMs: 0,
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 2 });

      expect(next.foodType).toBe('regular');
      expect(next.foodsSinceSpecial).toBe(4);
      expect(next.specialFoodCooldownMs).toBe(0);
    });

    it('counts down the special-food cooldown only during active game ticks', () => {
      const state = {
        ...createInitialGameState('maze'),
        snake: [[5, 5], [5, 6], [5, 7]] as [number, number][],
        direction: 'UP' as const,
        food: [5, 4] as [number, number],
        score: 14,
        foodsSinceSpecial: 4,
        specialFoodCooldownMs: 0,
        nextSpecialFoodAt: 10,
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 2, elapsedMs: 300 });

      expect(next.foodType).toBe('regular');
      expect(next.foodsSinceSpecial).toBe(5);
      expect(next.specialFoodCooldownMs).toBe(0);
    });

    it('rolls a special food only after the pickup and timer gates are both satisfied', () => {
      const state = {
        ...createInitialGameState('maze'),
        snake: [[5, 5], [5, 6], [5, 7]] as [number, number][],
        direction: 'UP' as const,
        food: [5, 4] as [number, number],
        score: 14,
        foodsSinceSpecial: 4,
        specialFoodCooldownMs: 0,
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 142 });

      expect(['golden', 'ice', 'poison', 'ghost']).toContain(next.foodType);
      expect(next.foodsSinceSpecial).toBe(0);
      expect(next.specialFoodCooldownMs).toBe(0);
    });

    it('prioritizes mystery at twenty normal pickups without back-to-back specials', () => {
      const state = {
        ...createInitialGameState('maze'),
        snake: [[5, 5], [5, 6], [5, 7]] as [number, number][],
        direction: 'UP' as const,
        food: [5, 4] as [number, number],
        score: 19,
        foodsSinceSpecial: 5,
        nextSpecialFoodAt: 5,
        foodsSinceMystery: 19,
      };
      const next = gameReducer(state, { type: 'TICK', randomSeed: 142 });
      expect(next.foodType).toBe('mystery');
      expect(next.foodRemainingMs).toBe(7000);
      expect(next.foodsSinceMystery).toBe(0);
      expect(next.foodsSinceSpecial).toBe(0);
      expect(next.nextSpecialFoodAt).toBeGreaterThanOrEqual(5);
      expect(next.nextSpecialFoodAt).toBeLessThanOrEqual(10);
    });

    it('does not count a special-food pickup as a normal pickup for the next spawn', () => {
      const state = {
        ...createInitialGameState('maze'),
        snake: [[5, 5], [5, 6], [5, 7]] as [number, number][],
        direction: 'UP' as const,
        food: [5, 4] as [number, number],
        foodType: 'golden' as const,
        foodRemainingMs: 8000,
        score: 20,
        foodsSinceSpecial: 2,
        specialFoodCooldownMs: 0,
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 7 });

      expect(next.foodsSinceSpecial).toBe(2);
      expect(next.foodType).toBe('regular');
    });

    it('never lets ice food slow the movement interval below the baseline speed ratio', () => {
      const state = {
        ...createInitialGameState('maze'),
        snake: [[5, 5], [5, 6], [5, 7]] as [number, number][],
        direction: 'UP' as const,
        food: [5, 4] as [number, number],
        foodType: 'ice' as const,
        foodRemainingMs: 9000,
        gameSpeed: 290,
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 7 });

      expect(next.gameSpeed).toBeCloseTo(298 / 0.75);
      expect(next.speedEffectRemainingMs).toBe(5000);
    });

    it('restores the baseline speed when the temporary ice effect expires', () => {
      const state = {
        ...createInitialGameState('maze'),
        snake: [[5, 5], [5, 6], [5, 7]] as [number, number][],
        direction: 'UP' as const,
        food: [15, 15] as [number, number],
        gameSpeed: 400,
        baseGameSpeed: 300,
        speedEffectMultiplier: 1 / 0.75,
        speedEffectRemainingMs: 100,
      };
      const next = gameReducer(state, { type: 'TICK', randomSeed: 19, elapsedMs: 100 });
      expect(next.speedEffectRemainingMs).toBe(0);
      expect(next.speedEffectMultiplier).toBe(1);
      expect(next.gameSpeed).toBe(300);
    });

    it('removes an expired special food and replaces it at a different free cell', () => {
      const oldFood: [number, number] = [15, 15];
      const state = {
        ...createInitialGameState('maze'),
        snake: [[5, 5], [5, 6], [5, 7]] as [number, number][],
        direction: 'UP' as const,
        food: oldFood,
        foodType: 'ghost' as const,
        foodRemainingMs: 100,
      };
      const next = gameReducer(state, { type: 'TICK', randomSeed: 20, elapsedMs: 100 });
      expect(next.foodType).toBe('regular');
      expect(next.foodRemainingMs).toBe(0);
      expect(next.food).not.toEqual(oldFood);
    });

    it('lets ghost mode pass through the tail when growing into that cell', () => {
      const state = {
        ...createInitialGameState('maze'),
        snake: [[2, 2], [3, 2], [3, 1], [2, 1]] as [number, number][],
        direction: 'UP' as const,
        food: [2, 1] as [number, number],
        ghostRemainingMs: 5000,
      };
      const next = gameReducer(state, { type: 'TICK', randomSeed: 21 });
      expect(next.event?.type).toBe('regular-food');
      expect(next.event?.diedToOwnTail).toBe(false);
      expect(next.snake[0]).toEqual([2, 1]);
    });

    it('time_attack mode triggers time_up preserving score when time expires', () => {
      const state = {
        ...createInitialGameState('time_attack'),
        timeRemainingMs: 100,
        score: 42,
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 1, elapsedMs: 200 });
      expect(next.timeRemainingMs).toBe(0);
      expect(next.event?.type).toBe('time_up');
      expect(next.score).toBe(42);
    });

    it('preserves exact remaining time on time_attack across ticks and state restore', () => {
      const state = {
        ...createInitialGameState('time_attack'),
        timeRemainingMs: 50000,
      };

      const ticked = gameReducer(state, { type: 'TICK', randomSeed: 1, elapsedMs: 300 });
      expect(ticked.timeRemainingMs).toBe(49700);

      const restored = gameReducer(ticked, { type: 'RESTORE', state: ticked });
      expect(restored.timeRemainingMs).toBe(49700);
      expect(restored.mode).toBe('time_attack');
    });

    it('restores the saved food type and difficulty profile with the game state', () => {
      const state = {
        ...createInitialGameState('maze', [], 'retro'),
        foodType: 'ice' as const,
        timeRemainingMs: 12000,
      };

      const restored = gameReducer(createInitialGameState(), { type: 'RESTORE', state });

      expect(restored.foodType).toBe('ice');
      expect(restored.difficultyProfile).toBe('retro');
      expect(restored.timeRemainingMs).toBe(12000);
    });

    it('survival mode uses higher speed increment (4)', () => {
      const state = {
        ...createInitialGameState('survival'),
        snake: [[5, 5], [5, 6], [5, 7]] as [number, number][],
        direction: 'UP' as const,
        food: [5, 4] as [number, number],
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 1 });
      expect(next.event?.type).toBe('regular-food');
      expect(next.gameSpeed).toBe(state.gameSpeed - 4);
    });

    it('handles golden food (+5 score, golden sound)', () => {
      const state = {
        ...createInitialGameState('maze'),
        snake: [[5, 5], [5, 6], [5, 7]] as [number, number][],
        direction: 'UP' as const,
        food: [5, 4] as [number, number],
        foodType: 'golden' as const,
        foodRemainingMs: 8000,
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 1 });
      expect(next.score).toBe(5);
      expect(next.event?.sound).toBe('golden');
    });

    it('handles ice food (+2 score, slows down game speed, ice sound)', () => {
      const state = {
        ...createInitialGameState('maze'),
        snake: [[5, 5], [5, 6], [5, 7]] as [number, number][],
        direction: 'UP' as const,
        food: [5, 4] as [number, number],
        foodType: 'ice' as const,
        foodRemainingMs: 9000,
        gameSpeed: 200,
        baseGameSpeed: 200,
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 1 });
      expect(next.score).toBe(1);
      expect(next.event?.sound).toBe('ice');
      // Base interval advances by 2ms, then 25% slower is applied temporarily.
      expect(next.gameSpeed).toBeCloseTo(198 / 0.75);
      expect(next.speedEffectRemainingMs).toBe(5000);
    });

    it('handles poison food (-1 score, drops 1 segment, poison sound)', () => {
      const state = {
        ...createInitialGameState('maze'),
        snake: [[5, 5], [5, 6], [5, 7], [5, 8], [5, 9]] as [number, number][],
        direction: 'UP' as const,
        food: [5, 4] as [number, number],
        foodType: 'poison' as const,
        foodRemainingMs: 12000,
        score: 10,
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 1 });
      expect(next.score).toBe(9);
      expect(next.event?.sound).toBe('poison');
      expect(next.snake).toHaveLength(3); // poison shrinks three segments, with a minimum length of three
    });

    it('loads custom obstacles on RESET in maze mode', () => {
      const customObs: [number, number][] = [[1, 1], [1, 2]];
      const next = gameReducer(createInitialGameState('maze'), {
        type: 'RESET',
        mode: 'maze',
        customObstacles: customObs,
        randomSeed: 1,
      });

      expect(next.obstacles).toEqual(customObs);
    });

    it('starts on a custom maze without placing the snake or food in a blocked cell', () => {
      const customObs: [number, number][] = [[3, 3], [4, 3], [4, 4]];
      const next = gameReducer(createInitialGameState('maze'), {
        type: 'RESET',
        mode: 'maze',
        customObstacles: customObs,
        randomSeed: 17,
      });

      expect(next.obstacles).toEqual(customObs);
      expect(next.snake.some(([x, y]) => customObs.some(([ox, oy]) => ox === x && oy === y))).toBe(false);
      expect(customObs).not.toContainEqual(next.food);

      const firstMove = gameReducer(next, { type: 'TICK', randomSeed: 18 });
      expect(firstMove.event?.type).not.toBe('collision');
      expect(firstMove.snake[0]).toEqual([10, 9]);
    });

    it('keeps the newly spawned food reachable when dynamic obstacles are added', () => {
      const state = {
        ...createInitialGameState('maze'),
        snake: [[10, 10], [10, 11], [10, 12]] as [number, number][],
        direction: 'UP' as const,
        food: [10, 9] as [number, number],
        score: 39,
      };

      const next = gameReducer(state, { type: 'TICK', randomSeed: 4321 });

      expect(next.event?.type).toBe('regular-food');
      expect(isPathAvailable(
        next.snake[0],
        next.food,
        next.obstacles,
        GameLogic.DEFAULT_GRID_SIZE,
        GameLogic.DEFAULT_GRID_HEIGHT,
        next.snake.slice(1)
      )).toBe(true);
    });
  });
});
