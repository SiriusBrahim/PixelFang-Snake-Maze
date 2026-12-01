import { GameLogic } from '../constants/gameConstants.ts';
import { Direction, FoodType, GameMode, Point } from '../types.ts';
import { GAME_MODES, GameModeConfig } from '../constants/gameModes.ts';
import { applyFoodEffect } from './foodTypes.ts';
import { getReachableCells, isPathAvailable } from './pathfinding.ts';
import { DIFFICULTY_PROFILES, DifficultyProfile, rollFoodType } from './difficultyManager.ts';
import { isGameMode } from './gameSession.ts';

export interface GameEngineState {
  snake: Point[];
  direction: Direction;
  directionQueue: Direction[];
  food: Point;
  bonusFood: Point | null;
  obstacles: Point[];
  score: number;
  gameSpeed: number;
  lastNarrowCell: Point | null;
  eventId: number;
  event: GameEvent | null;
  difficultyProfile?: DifficultyProfile;
  mode: GameMode;
  modeConfig: GameModeConfig;
  foodType: FoodType;
  timeRemainingMs?: number;
  foodsSinceSpecial: number;
  specialFoodCooldownMs: number;
  nextSpecialFoodAt: number;
  foodsSinceMystery: number;
  foodsSinceBonus: number;
  foodRemainingMs: number;
  baseGameSpeed: number;
  speedEffectMultiplier: number;
  speedEffectRemainingMs: number;
  ghostRemainingMs: number;
}

export interface GameEvent {
  type: 'move' | 'regular-food' | 'bonus-food' | 'collision' | 'victory' | 'time_up';
  score: number;
  directionChanged: Direction | null;
  wallHit: boolean;
  narrowPass: boolean;
  diedToOwnTail: boolean;
  gameSpeed: number;
  gameSpeedBefore: number;
  foodType?: FoodType;
  bonusSpawned?: boolean;
  sound?: 'regular' | 'bonus' | 'golden' | 'ice' | 'poison' | 'ghost' | 'mystery';
}

export type GameAction =
  | { type: 'RESET'; state?: GameEngineState; randomSeed: number; mode?: GameMode; customObstacles?: Point[] }
  | { type: 'RESTORE'; state: GameEngineState }
  | { type: 'QUEUE_DIRECTION'; direction: Direction }
  | { type: 'CLEAR_BONUS' }
  | { type: 'SET_DIFFICULTY_PROFILE'; profile: DifficultyProfile }
  | { type: 'TICK'; randomSeed: number; elapsedMs?: number };

export function createInitialGameState(
  mode: GameMode = 'maze',
  customObstacles: Point[] = [],
  difficultyProfile: DifficultyProfile = 'modern'
): GameEngineState {
  const midX = Math.floor(GameLogic.DEFAULT_GRID_SIZE / 2);
  const midY = Math.floor(GameLogic.DEFAULT_GRID_HEIGHT / 2);
  const safeMode: GameMode = isGameMode(mode) ? mode : 'maze';
  const modeConfig = GAME_MODES[safeMode];

  return {
    snake: [[midX, midY], [midX, midY + 1], [midX, midY + 2]],
    direction: 'UP',
    directionQueue: [],
    food: [midX, midY - 4],
    bonusFood: null,
    obstacles: modeConfig.hasObstacles ? [...customObstacles] : [],
    score: 0,
    gameSpeed: modeConfig.initialSpeed ?? DIFFICULTY_PROFILES[difficultyProfile].initialSpeed,
    lastNarrowCell: null,
    eventId: 0,
    event: null,
    difficultyProfile,
    mode: safeMode,
    modeConfig,
    foodType: 'regular',
    foodsSinceSpecial: 0,
    specialFoodCooldownMs: 0,
    nextSpecialFoodAt: 5,
    foodsSinceMystery: 0,
    foodsSinceBonus: 0,
    foodRemainingMs: 0,
    baseGameSpeed: modeConfig.initialSpeed ?? DIFFICULTY_PROFILES[difficultyProfile].initialSpeed,
    speedEffectMultiplier: 1,
    speedEffectRemainingMs: 0,
    ghostRemainingMs: 0,
    timeRemainingMs: modeConfig.timeLimitSeconds ? modeConfig.timeLimitSeconds * 1000 : undefined,
  };
}

function isValidDirectionChange(current: Direction, next: Direction) {
  return !(
    (current === 'UP' && next === 'DOWN') ||
    (current === 'DOWN' && next === 'UP') ||
    (current === 'LEFT' && next === 'RIGHT') ||
    (current === 'RIGHT' && next === 'LEFT')
  );
}

function nextRandom(seed: number) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function getDifficultyConfig(state: GameEngineState) {
  return DIFFICULTY_PROFILES[state.difficultyProfile ?? 'modern'];
}

function freeCells(
  snake: Point[],
  obstacles: Point[],
  exclude: Array<Point | null>,
  random: () => number,
  reachableFrom?: Point
): Point | null {
  const occupied = new Set<string>();
  for (const [sx, sy] of snake) occupied.add(`${sx},${sy}`);
  for (const [ox, oy] of obstacles) occupied.add(`${ox},${oy}`);
  for (const point of exclude) {
    if (point !== null) occupied.add(`${point[0]},${point[1]}`);
  }

  const free: Point[] = [];
  for (let x = 0; x < GameLogic.DEFAULT_GRID_SIZE; x += 1) {
    for (let y = 0; y < GameLogic.DEFAULT_GRID_HEIGHT; y += 1) {
      if (!occupied.has(`${x},${y}`)) free.push([x, y]);
    }
  }
  const reachableCells = reachableFrom
    ? getReachableCells(
        reachableFrom,
        obstacles,
        GameLogic.DEFAULT_GRID_SIZE,
        GameLogic.DEFAULT_GRID_HEIGHT,
        snake.slice(1)
      )
    : null;
  const candidates = reachableCells
    ? free.filter(([x, y]) => reachableCells.has(`${x},${y}`))
    : free;
  return candidates.length ? candidates[Math.floor(random() * candidates.length)] : null;
}

function addObstacle(
  obstacles: Point[],
  snake: Point[],
  food: Point,
  bonusFood: Point | null,
  random: () => number
): Point[] {
  const head = snake[0];
  const occupied = new Set<string>();
  for (const [sx, sy] of snake) occupied.add(`${sx},${sy}`);
  for (const [ox, oy] of obstacles) occupied.add(`${ox},${oy}`);
  occupied.add(`${food[0]},${food[1]}`);
  if (bonusFood) occupied.add(`${bonusFood[0]},${bonusFood[1]}`);

  for (let attempt = 0; attempt < 80; attempt += 1) {
    const startX = Math.floor(random() * (GameLogic.DEFAULT_GRID_SIZE - 4)) + 2;
    const startY = Math.floor(random() * (GameLogic.DEFAULT_GRID_HEIGHT - 4)) + 2;
    const cells: Point[] = [
      [startX, startY],
      [startX + 1, startY],
      [startX, startY + 1],
      [startX + 1, startY + 1],
    ];

    const isClear = cells.every(([x, y]) => !occupied.has(`${x},${y}`));
    if (isClear) {
      const candidateObstacles = [...obstacles, ...cells];
      // BFR-20: BFS verification - ensure path from head to food remains accessible
      const pathOk = isPathAvailable(
        head,
        food,
        candidateObstacles,
        GameLogic.DEFAULT_GRID_SIZE,
        GameLogic.DEFAULT_GRID_HEIGHT,
        snake.slice(1) // exclude head itself as obstacle for path check
      );
      if (pathOk) {
        return candidateObstacles;
      }
    }
  }
  return obstacles;
}

function isNarrowPass(cell: Point, obstaclesSet: Set<string>) {
  const blocked = (x: number, y: number) =>
    x < 0 ||
    x >= GameLogic.DEFAULT_GRID_SIZE ||
    y < 0 ||
    y >= GameLogic.DEFAULT_GRID_HEIGHT ||
    obstaclesSet.has(`${x},${y}`);

  return (
    (blocked(cell[0] - 1, cell[1]) && blocked(cell[0] + 1, cell[1])) ||
    (blocked(cell[0], cell[1] - 1) && blocked(cell[0], cell[1] + 1))
  );
}

function withEvent(
  state: GameEngineState,
  event: Omit<GameEvent, 'gameSpeed' | 'gameSpeedBefore'>,
  gameSpeedBefore = state.gameSpeed
): GameEngineState {
  return {
    ...state,
    eventId: state.eventId + 1,
    event: { ...event, gameSpeed: state.gameSpeed, gameSpeedBefore },
  };
}

export function gameReducer(state: GameEngineState, action: GameAction): GameEngineState {
  // A terminal event must be consumed exactly once by App.tsx. The interval
  // can dispatch another TICK before React switches to the game-over screen;
  // do not move the snake or emit another terminal event during that window.
  const isTerminalEvent =
    state.event?.type === 'collision' ||
    state.event?.type === 'victory' ||
    state.event?.type === 'time_up';
  if (isTerminalEvent && action.type !== 'RESET' && action.type !== 'RESTORE') {
    return state;
  }

  switch (action.type) {
    case 'RESET': {
      const random = nextRandom(action.randomSeed);
      const requestedMode = action.mode ?? action.state?.mode ?? state.mode ?? 'maze';
      const mode: GameMode = isGameMode(requestedMode) ? requestedMode : 'maze';
      const customObs = action.customObstacles ?? action.state?.obstacles ?? [];
      const baseState = action.state ?? createInitialGameState(mode, customObs, state.difficultyProfile);
      const modeConfig = GAME_MODES[mode];
      const initialState = {
        ...baseState,
        mode,
        modeConfig,
        difficultyProfile: baseState.difficultyProfile ?? state.difficultyProfile ?? 'modern',
        foodsSinceSpecial: baseState.foodsSinceSpecial ?? 0,
        specialFoodCooldownMs: 0,
        nextSpecialFoodAt: baseState.nextSpecialFoodAt ?? 5,
        foodsSinceMystery: baseState.foodsSinceMystery ?? 0,
        foodsSinceBonus: baseState.foodsSinceBonus ?? 0,
        foodRemainingMs: baseState.foodRemainingMs ?? 0,
        baseGameSpeed: baseState.baseGameSpeed ?? baseState.gameSpeed,
        speedEffectMultiplier: baseState.speedEffectMultiplier ?? 1,
        speedEffectRemainingMs: baseState.speedEffectRemainingMs ?? 0,
        ghostRemainingMs: baseState.ghostRemainingMs ?? 0,
        obstacles: modeConfig.hasObstacles ? [...customObs] : [],
      };
      initialState.food = freeCells(initialState.snake, initialState.obstacles, [], random, initialState.snake[0]) ?? initialState.food;
      return { ...initialState, directionQueue: [], eventId: state.eventId, event: null };
    }
    case 'RESTORE': {
      const mode: GameMode = isGameMode(action.state.mode) ? action.state.mode : 'maze';
      return {
        ...action.state,
        mode,
        modeConfig: GAME_MODES[mode],
        foodType: action.state.foodType || 'regular',
        foodsSinceSpecial: action.state.foodsSinceSpecial ?? 0,
        specialFoodCooldownMs: 0,
        nextSpecialFoodAt: action.state.nextSpecialFoodAt ?? 5,
        foodsSinceMystery: action.state.foodsSinceMystery ?? 0,
        foodsSinceBonus: action.state.foodsSinceBonus ?? 0,
        foodRemainingMs: action.state.foodRemainingMs ?? 0,
        baseGameSpeed: action.state.baseGameSpeed ?? action.state.gameSpeed,
        speedEffectMultiplier: action.state.speedEffectMultiplier ?? 1,
        speedEffectRemainingMs: action.state.speedEffectRemainingMs ?? 0,
        ghostRemainingMs: action.state.ghostRemainingMs ?? 0,
        directionQueue: [],
        eventId: state.eventId,
        event: null,
      };
    }
    case 'QUEUE_DIRECTION': {
      const lastDirection = state.directionQueue[state.directionQueue.length - 1] ?? state.direction;
      if (
        state.directionQueue.length >= 3 ||
        lastDirection === action.direction ||
        !isValidDirectionChange(lastDirection, action.direction)
      ) {
        return state;
      }
      return { ...state, directionQueue: [...state.directionQueue, action.direction] };
    }
    case 'CLEAR_BONUS':
      return state.bonusFood ? { ...state, bonusFood: null } : state;
    case 'SET_DIFFICULTY_PROFILE':
      return state.difficultyProfile === action.profile
        ? state
        : { ...state, difficultyProfile: action.profile };
    case 'TICK': {
      const random = nextRandom(action.randomSeed);

      const elapsed = Math.max(0, action.elapsedMs ?? state.gameSpeed);
      const nextSpecialFoodCooldownMs = 0;
      const foodRemainingMs = Math.max(0, (state.foodRemainingMs ?? 0) - elapsed);
      const foodExpired = state.foodType !== 'regular' && foodRemainingMs <= 0;
      const activeFoodType: FoodType = foodExpired ? 'regular' : state.foodType;
      const activeFood = foodExpired
        ? (freeCells(state.snake, state.obstacles, [state.food, state.bonusFood], random, state.snake[0]) ?? state.food)
        : state.food;
      const baseGameSpeed = state.baseGameSpeed ?? state.gameSpeed / (state.speedEffectMultiplier || 1);
      const speedEffectRemainingMs = Math.max(0, (state.speedEffectRemainingMs ?? 0) - elapsed);
      const speedEffectMultiplier = speedEffectRemainingMs > 0 ? (state.speedEffectMultiplier ?? 1) : 1;
      const gameSpeedAtTick = baseGameSpeed * speedEffectMultiplier;
      const ghostRemainingMs = Math.max(0, (state.ghostRemainingMs ?? 0) - elapsed);

      // FR-13-R: Time Attack countdown
      let nextTimeRemaining = state.timeRemainingMs;
      if (state.modeConfig.timeLimitSeconds !== undefined) {
        nextTimeRemaining = Math.max(
          0,
          (state.timeRemainingMs ?? state.modeConfig.timeLimitSeconds * 1000) - elapsed
        );
        if (nextTimeRemaining <= 0) {
          return withEvent(
            { ...state, timeRemainingMs: 0 },
            {
              type: 'time_up',
              score: state.score,
              directionChanged: null,
              wallHit: false,
              narrowPass: false,
              diedToOwnTail: false,
            }
          );
        }
      }

      const requestedDirection = state.directionQueue[0];
      const directionChanged =
        requestedDirection && isValidDirectionChange(state.direction, requestedDirection)
          ? requestedDirection
          : null;
      const direction = directionChanged ?? state.direction;
      const directionQueue = requestedDirection ? state.directionQueue.slice(1) : state.directionQueue;
      const [headX, headY] = state.snake[0];
      let nextX = headX + (direction === 'RIGHT' ? 1 : direction === 'LEFT' ? -1 : 0);
      let nextY = headY + (direction === 'DOWN' ? 1 : direction === 'UP' ? -1 : 0);
      const wallHit =
        nextX < 0 ||
        nextX >= GameLogic.DEFAULT_GRID_SIZE ||
        nextY < 0 ||
        nextY >= GameLogic.DEFAULT_GRID_HEIGHT;

      if (nextX < 0) nextX = GameLogic.DEFAULT_GRID_SIZE - 1;
      else if (nextX >= GameLogic.DEFAULT_GRID_SIZE) nextX = 0;
      if (nextY < 0) nextY = GameLogic.DEFAULT_GRID_HEIGHT - 1;
      else if (nextY >= GameLogic.DEFAULT_GRID_HEIGHT) nextY = 0;

      const head: Point = [nextX, nextY];
      const headKey = `${nextX},${nextY}`;

      // Set-based O(1) obstacles lookup
      const obstaclesSet = new Set<string>();
      for (const [ox, oy] of state.obstacles) obstaclesSet.add(`${ox},${oy}`);

      const isNarrow =
        state.snake.length > GameLogic.MIN_SNAKE_LENGTH_FOR_NARROW_PASS &&
        isNarrowPass(head, obstaclesSet);
      const narrowPass =
        isNarrow &&
        (!state.lastNarrowCell ||
          state.lastNarrowCell[0] !== head[0] ||
          state.lastNarrowCell[1] !== head[1]);
      const lastNarrowCell = isNarrow ? head : null;

      // Check whether this tick eats food
      const eatsRegularFood = head[0] === activeFood[0] && head[1] === activeFood[1];
      const eatsBonusFood = Boolean(
        state.bonusFood && head[0] === state.bonusFood[0] && head[1] === state.bonusFood[1]
      );
      const ghostTailPass = ghostRemainingMs > 0 && (eatsRegularFood || eatsBonusFood) &&
        head[0] === state.snake[state.snake.length - 1][0] && head[1] === state.snake[state.snake.length - 1][1];
      const growsThisTick = (eatsRegularFood || eatsBonusFood) && !ghostTailPass;

      // BFR-18: Tail-Follow collision logic (P0)
      const bodyToCheck = growsThisTick ? state.snake : state.snake.slice(0, -1);
      const collisionBody = bodyToCheck;
      const bodySet = new Set<string>();
      for (const [bx, by] of collisionBody) bodySet.add(`${bx},${by}`);

      const hitOwnTail = bodySet.has(headKey);
      const hitObstacle = obstaclesSet.has(headKey);

      const snake = [head, ...state.snake];
      if (ghostTailPass) snake.pop(); // The tail vacates its cell; do not overlap the head.
      const movedState = {
        ...state,
        direction,
        directionQueue,
        lastNarrowCell,
        timeRemainingMs: nextTimeRemaining,
        specialFoodCooldownMs: nextSpecialFoodCooldownMs,
        food: activeFood,
        foodType: activeFoodType,
        foodRemainingMs: foodExpired ? 0 : foodRemainingMs,
        baseGameSpeed,
        speedEffectMultiplier,
        speedEffectRemainingMs,
        gameSpeed: gameSpeedAtTick,
        ghostRemainingMs,
      };

      if (hitOwnTail || hitObstacle) {
        return withEvent(movedState, {
          type: 'collision',
          score: state.score,
          directionChanged,
          wallHit,
          narrowPass,
          diedToOwnTail: hitOwnTail,
        });
      }

      // Bonus Food eaten
      if (eatsBonusFood) {
        const score = state.score + 10;

        // Obstacles only spawn in modes with hasObstacles === true
        const difficulty = getDifficultyConfig(state);
        const maxObs = difficulty.calculateMaxObstacles(score);
        const obstacles =
          state.modeConfig.hasObstacles &&
          score >= difficulty.obstacleStartScore &&
          state.obstacles.length < maxObs
            ? addObstacle(state.obstacles, snake, state.food, null, random)
            : state.obstacles;

        return withEvent(
          {
            ...movedState,
            snake,
            obstacles,
            bonusFood: null,
            score,
          },
          {
            type: 'bonus-food',
            score,
            directionChanged,
            wallHit,
            narrowPass,
            diedToOwnTail: false,
            foodType: 'bonus',
            sound: 'bonus',
          }
        );
      }

      // Regular / Specialized Food eaten (FR-14-R)
      if (eatsRegularFood) {
        const effect = applyFoodEffect(activeFoodType, random);
        const score = Math.max(0, state.score + effect.scoreDelta);

        // Adjust speed using mode speedIncrement + difficulty profile + food effect
        const speedInc = state.modeConfig.speedIncrement;
        const difficulty = getDifficultyConfig(state);
        const nextBaseGameSpeed = Math.min(
          difficulty.initialSpeed,
          Math.max(difficulty.minSpeed, baseGameSpeed - speedInc)
        );
        const nextSpeedMultiplier = effect.speedMultiplier !== 1 ? effect.speedMultiplier : speedEffectMultiplier;
        const nextSpeedEffectRemainingMs = effect.durationMs > 0 ? effect.durationMs : speedEffectRemainingMs;
        const gameSpeed = nextBaseGameSpeed * nextSpeedMultiplier;

        // Adjust snake segments
        if (effect.segmentsDelta < 0) {
          for (let i = 0; i < Math.abs(effect.segmentsDelta) + 1; i += 1) {
            if (snake.length > 3) snake.pop();
          }
        } else if (effect.segmentsDelta > 1) {
          const tail = state.snake[state.snake.length - 1];
          for (let i = 1; i < effect.segmentsDelta; i++) snake.push(tail);
        }

        // Bonus Food only in modes with hasBonusFood === true.
        const isNormalPickup = activeFoodType === 'regular';
        const foodsSinceBonus = (state.foodsSinceBonus ?? 0) + (isNormalPickup ? 1 : 0);
        const shouldSpawnBonus = isNormalPickup && score >= 50 && foodsSinceBonus >= 10 && state.bonusFood === null;
        const bonusFood = shouldSpawnBonus && state.modeConfig.hasBonusFood
          ? freeCells(snake, state.obstacles, [state.food], random, snake[0])
          : state.bonusFood;
        const nextFoodsSinceBonus = shouldSpawnBonus ? 0 : foodsSinceBonus;

        // Resolve the next target before obstacle placement; otherwise pathfinding
        // can accidentally validate the cell the snake just ate.
        const nextFood = freeCells(snake, state.obstacles, [bonusFood], random, snake[0]);
        if (!nextFood) {
          return withEvent(
            { ...movedState, snake, bonusFood, score, gameSpeed },
            {
              type: 'victory',
              score,
              directionChanged,
              wallHit,
              narrowPass,
              diedToOwnTail: false,
              foodType: activeFoodType,
              sound: effect.sound,
            },
            state.gameSpeed
          );
        }

        const maxObs = difficulty.calculateMaxObstacles(score);
        const obstacles =
          state.modeConfig.hasObstacles &&
          score >= difficulty.obstacleStartScore &&
          state.obstacles.length < maxObs
            ? addObstacle(state.obstacles, snake, nextFood, bonusFood, random)
            : state.obstacles;

        // Special food is paced by both pickup count and active gameplay time.
        // A failed random roll also requires a fresh pickup batch and short cooldown.
        const isNormalFoodForSpecial = activeFoodType === 'regular';
        const foodsSinceSpecial = (state.foodsSinceSpecial ?? 0) + (isNormalFoodForSpecial ? 1 : 0);
        const foodsSinceMystery = (state.foodsSinceMystery ?? 0) + (isNormalFoodForSpecial ? 1 : 0);
        let nextFoodsSinceSpecial = foodsSinceSpecial;
        let nextFoodsSinceMystery = foodsSinceMystery;
        let nextFoodType: FoodType = 'regular';
        let nextSpecialFoodAt = state.nextSpecialFoodAt ?? 5;
        if (isNormalFoodForSpecial && state.modeConfig.hasObstacles && score >= 15) {
          if (foodsSinceMystery >= 20) {
            nextFoodType = 'mystery';
            nextFoodsSinceMystery = 0;
            // Mystery takes the spawn slot. If an ordinary special was also due,
            // restart its interval so the two specials cannot appear back-to-back.
            if (foodsSinceSpecial >= nextSpecialFoodAt) {
              nextFoodsSinceSpecial = 0;
              nextSpecialFoodAt = 5 + Math.floor(random() * 6);
            }
          } else if (foodsSinceSpecial >= nextSpecialFoodAt) {
            nextFoodType = rollFoodType(random, false, score);
            nextFoodsSinceSpecial = 0;
            nextSpecialFoodAt = 5 + Math.floor(random() * 6);
          }
        }
        const specialFoodCooldownMs = 0;
        const nextFoodDisplayMs = nextFoodType === 'regular' ? 0 : ({ regular: 0, bonus: 5000, golden: 8000, ice: 9000, poison: 12000, ghost: 7000, mystery: 7000 }[nextFoodType]);
        return withEvent(
          { ...movedState, snake, obstacles, bonusFood, food: nextFood, score, gameSpeed, baseGameSpeed: nextBaseGameSpeed, speedEffectMultiplier: nextSpeedMultiplier, speedEffectRemainingMs: nextSpeedEffectRemainingMs, ghostRemainingMs: effect.ghostDurationMs > 0 ? effect.ghostDurationMs : ghostRemainingMs, foodType: nextFoodType, foodRemainingMs: nextFoodDisplayMs, foodsSinceSpecial: nextFoodsSinceSpecial, foodsSinceMystery: nextFoodsSinceMystery, foodsSinceBonus: nextFoodsSinceBonus, nextSpecialFoodAt, specialFoodCooldownMs },
          {
            type: 'regular-food',
            score,
            directionChanged,
            wallHit,
            narrowPass,
            diedToOwnTail: false,
            foodType: activeFoodType,
            bonusSpawned: shouldSpawnBonus && bonusFood !== null,
            sound: effect.sound,
          },
          state.gameSpeed
        );
      }

      // Normal movement: pop tail
      snake.pop();
      if (directionChanged || wallHit || narrowPass) {
        return withEvent(
          { ...movedState, snake },
          {
            type: 'move',
            score: state.score,
            directionChanged,
            wallHit,
            narrowPass,
            diedToOwnTail: false,
          }
        );
      }
      return { ...movedState, snake };
    }
    default:
      return state;
  }
}
