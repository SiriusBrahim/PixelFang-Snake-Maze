/**
 * One-shot guard for the terminal (Game Over) transition.
 *
 * The game loop, the visibility handler and deferred timers can all observe the
 * same death. Everything downstream — stats, achievements, career, quests, ads,
 * confetti — must run exactly once per session, and a late callback from a
 * finished session must never mutate the next one.
 */

export type GameOutcome = 'lost' | 'won' | 'time_up';

/**
 * A stale screen ref can still say "game" during the same commit that
 * requests Game Over. Background lifecycle events must not replace that
 * terminal transition with a Pause screen.
 */
export function shouldPauseForBackground(
  screen: string,
  terminalTransitionConsumed: boolean
): boolean {
  return screen === 'game' && !terminalTransitionConsumed;
}

export function isTerminalGameEvent(
  event: { type?: string } | null | undefined
): boolean {
  return (
    event?.type === 'collision' || event?.type === 'victory' || event?.type === 'time_up'
  );
}

export interface GameOverTicket {
  sessionId: number;
  startedAt: number;
}

export interface GameOverStage {
  name: string;
  run: () => void;
}

export interface GameOverStageResult {
  name: string;
  durationMs: number;
  error?: unknown;
}

function now(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export class GameOverTransition {
  private sessionId = 0;
  private consumed = false;

  public get currentSessionId(): number {
    return this.sessionId;
  }

  /** Called when a new game (fresh or restored) starts. */
  public startSession(): number {
    this.sessionId += 1;
    this.consumed = false;
    return this.sessionId;
  }

  /**
   * Claim the single terminal transition of the current session.
   * Returns null when a terminal transition has already been claimed.
   */
  public begin(): GameOverTicket | null {
    if (this.consumed) return null;
    this.consumed = true;
    return { sessionId: this.sessionId, startedAt: now() };
  }

  public isConsumed(): boolean {
    return this.consumed;
  }

  /** True while the ticket still belongs to the live session. */
  public isCurrent(ticket: GameOverTicket | null | undefined): boolean {
    return Boolean(ticket) && this.sessionId === ticket?.sessionId;
  }
}

/**
 * Run each post-game stage in isolation: one failing stage (a plugin call, a
 * storage write, an achievement evaluator) must never skip the remaining ones
 * or surface as an unhandled error on top of the Game Over screen.
 */
export function runGameOverStages(
  stages: readonly GameOverStage[],
  onStageError?: (stage: string, error: unknown) => void
): GameOverStageResult[] {
  return stages.map((stage) => {
    const startedAt = now();
    try {
      stage.run();
      return { name: stage.name, durationMs: now() - startedAt };
    } catch (error) {
      onStageError?.(stage.name, error);
      return { name: stage.name, durationMs: now() - startedAt, error };
    }
  });
}
