import { describe, expect, it } from 'vitest';
import {
  GameOverTransition,
  isTerminalGameEvent,
  runGameOverStages,
  shouldPauseForBackground,
} from './gameOverTransition.ts';

describe('isTerminalGameEvent', () => {
  it('recognises every terminal game event', () => {
    expect(isTerminalGameEvent({ type: 'collision' })).toBe(true);
    expect(isTerminalGameEvent({ type: 'victory' })).toBe(true);
    expect(isTerminalGameEvent({ type: 'time_up' })).toBe(true);
  });

  it('rejects non-terminal events and empty values', () => {
    expect(isTerminalGameEvent({ type: 'move' })).toBe(false);
    expect(isTerminalGameEvent({ type: 'regular-food' })).toBe(false);
    expect(isTerminalGameEvent({ type: 'bonus-food' })).toBe(false);
    expect(isTerminalGameEvent(null)).toBe(false);
    expect(isTerminalGameEvent(undefined)).toBe(false);
  });
});

describe('shouldPauseForBackground', () => {
  it('allows background pause only while a game is active and non-terminal', () => {
    expect(shouldPauseForBackground('game', false)).toBe(true);
    expect(shouldPauseForBackground('game', true)).toBe(false);
    expect(shouldPauseForBackground('game_over', false)).toBe(false);
    expect(shouldPauseForBackground('pause', false)).toBe(false);
  });
});

describe('GameOverTransition', () => {
  it('claims the terminal transition exactly once', () => {
    const transition = new GameOverTransition();
    const ticket = transition.begin();

    expect(ticket).not.toBeNull();
    expect(transition.begin()).toBeNull();
    expect(transition.isConsumed()).toBe(true);
    expect(transition.isCurrent(ticket)).toBe(true);
  });

  it('ignores a duplicated terminal event from the same death', () => {
    const transition = new GameOverTransition();
    transition.begin();

    // The interval, the visibility handler and a deferred timer can all report
    // the same death; only the first claim is allowed to run the transition.
    for (let i = 0; i < 3; i += 1) {
      expect(transition.begin()).toBeNull();
    }
  });

  it('rejects a late callback from a finished session', () => {
    const transition = new GameOverTransition();
    const ticket = transition.begin();

    transition.startSession();

    expect(transition.isCurrent(ticket)).toBe(false);
    expect(transition.isCurrent(null)).toBe(false);
    expect(transition.isCurrent(undefined)).toBe(false);
  });

  it('allows exactly one terminal transition in the next session', () => {
    const transition = new GameOverTransition();
    transition.begin();
    const nextSession = transition.startSession();

    expect(nextSession).toBeGreaterThan(0);
    expect(transition.currentSessionId).toBe(nextSession);
    expect(transition.isConsumed()).toBe(false);
    expect(transition.begin()).not.toBeNull();
    expect(transition.begin()).toBeNull();
  });
});

describe('runGameOverStages', () => {
  it('runs every stage in order even when one throws', () => {
    const executed: string[] = [];
    const failed: string[] = [];

    const results = runGameOverStages(
      [
        { name: 'feedback', run: () => executed.push('feedback') },
        {
          name: 'ads',
          run: () => {
            executed.push('ads');
            throw new Error('ad sdk unavailable');
          },
        },
        { name: 'stats', run: () => executed.push('stats') },
        { name: 'quests', run: () => executed.push('quests') },
      ],
      (stage) => failed.push(stage)
    );

    expect(executed).toEqual(['feedback', 'ads', 'stats', 'quests']);
    expect(failed).toEqual(['ads']);
    expect(results.map((result) => result.name)).toEqual([
      'feedback',
      'ads',
      'stats',
      'quests',
    ]);
    expect(results.map((result) => Boolean(result.error))).toEqual([
      false,
      true,
      false,
      false,
    ]);
    for (const result of results) {
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    }
  });

  it('does not let a storage failure skip achievements or career', () => {
    const executed: string[] = [];

    runGameOverStages([
      { name: 'stats', run: () => { throw new Error('quota exceeded'); } },
      { name: 'achievements', run: () => executed.push('achievements') },
      { name: 'career', run: () => executed.push('career') },
    ]);

    expect(executed).toEqual(['achievements', 'career']);
  });

  it('returns an empty result for an empty plan', () => {
    expect(runGameOverStages([])).toEqual([]);
  });
});
