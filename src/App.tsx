import React, { useState, useEffect, useRef, useCallback, useReducer, useMemo } from 'react';
import {
  Direction,
  Point,
  ControlMode,
  Language,
  ThemeColors,
  GameOverData,
  GameData,
  ButtonSize,
  HandOrientation,
  DifficultyProfile,
  GameMode,
  FoodType,
} from './types.ts';
import { GameLogic } from './constants/gameConstants.ts';
import {
  clearCustomColorOverrides,
  hasCustomColors,
  persistCustomColorOverrides,
  readCustomColorOverrides,
  resolveThemeColors,
  type CustomColorOverrides,
  type UiTheme,
} from './utils/themeColors.ts';
import {
  GameOverTransition,
  runGameOverStages,
  shouldPauseForBackground,
  type GameOutcome,
} from './utils/gameOverTransition.ts';
import {
  gameOverMark,
  gameOverMeasure,
  logGameOverDiagnostics,
  nowMs,
} from './utils/diagnostics.ts';
import { MenuScreen } from './components/MenuScreen.tsx';
import { GameScreen } from './components/GameScreen.tsx';
import { PauseScreen } from './components/PauseScreen.tsx';
import { GameOverScreen } from './components/GameOverScreen.tsx';
import { CareerModal } from './components/CareerModal.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { MazeEditorScreen } from './components/MazeEditorScreen.tsx';
import { Toast, ToastMessage } from './components/Toast.tsx';
import { soundManager } from './utils/soundManager.ts';
import { achievementsManager, type AchievementItem } from './utils/achievementsManager.ts';
import { DIFFICULTY_PROFILES } from './utils/difficultyManager.ts';
import { particleSystem } from './utils/particles.ts';
import { careerManager } from './utils/career.ts';
import { questManager } from './utils/quests.ts';
import { setVibrationEnabled as persistVibrationEnabled, vibrate } from './utils/haptics.ts';
import { t } from './utils/translations.ts';
import { flushStorage, STORAGE_KEYS, storage, getModeHighScore, setModeHighScore } from './utils/storage.ts';
import { createInitialGameState, gameReducer } from './utils/gameReducer.ts';
import { parseSavedGameSnapshot } from './utils/savedGame.ts';
import { createRandomSeed, currentTimeMs } from './utils/time.ts';
import { InputController } from './utils/inputController.ts';
import { mazeEditorService } from './utils/mazeEditor.ts';
import { resolveNewGameRequest } from './utils/gameSession.ts';
import { isCapacitor } from './utils/platform.ts';
import { adService } from './utils/ads.ts';
import confetti from 'canvas-confetti';

type Screen = 'menu' | 'game' | 'pause' | 'game_over' | 'maze_editor';

export const App: React.FC = () => {
  const [uiTheme, setUiTheme] = useState<UiTheme>(() =>
    storage.getItem('ui_theme') === 'modern' ? 'modern' : 'classic'
  );
  const handleSelectUiTheme = (theme: UiTheme) => {
    setUiTheme(theme);
    storage.setItem('ui_theme', theme);
  };
  // Localization & Settings
  const [lang, setLang] = useState<Language>(() => {
    const saved = storage.getItem(STORAGE_KEYS.language);
    return (saved === 'en' || saved === 'tr') ? saved : 'en';
  });

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    return soundManager.getSoundEnabled();
  });
  const [vibrationEnabled, setVibrationEnabled] = useState<boolean>(() => {
    return storage.getItem(STORAGE_KEYS.vibrationEnabled) !== 'false';
  });
  const [difficultyProfile, setDifficultyProfile] = useState<DifficultyProfile>(() => {
    const saved = storage.getItem(STORAGE_KEYS.difficultyProfile);
    return saved === 'retro' || saved === 'modern' ? saved : 'modern';
  });
  const [buttonSize, setButtonSize] = useState<ButtonSize>(() => {
    const saved = storage.getItem(STORAGE_KEYS.buttonSize);
    return (saved === 'small' || saved === 'medium' || saved === 'large') ? saved : 'medium';
  });
  const [handOrientation, setHandOrientation] = useState<HandOrientation>(() => {
    const saved = storage.getItem(STORAGE_KEYS.handOrientation);
    return (saved === 'right' || saved === 'left') ? saved : 'right';
  });
  const [selectedMode, setSelectedMode] = useState<GameMode>(() => {
    const saved = storage.getItem(STORAGE_KEYS.selectedMode);
    return (saved === 'classic' || saved === 'maze' || saved === 'time_attack' || saved === 'survival')
      ? saved
      : 'maze';
  });

  const [lcdEffectsEnabled, setLcdEffectsEnabled] = useState(
    () => storage.getItem(STORAGE_KEYS.lcdEffectsEnabled) !== 'false'
  );
  const [smoothMotionEnabled, setSmoothMotionEnabled] = useState(
    () => storage.getItem(STORAGE_KEYS.smoothMotionEnabled) === 'true'
  );
  const [musicEnabled, setMusicEnabled] = useState(() => soundManager.getMusicEnabled());
  const [rankDecorationsEnabled, setRankDecorationsEnabled] = useState(
    () => storage.getItem(STORAGE_KEYS.rankDecorationsEnabled) !== 'false'
  );

  const [controlMode, setControlMode] = useState<ControlMode>(() => {
    const saved = storage.getItem(STORAGE_KEYS.controlMode);
    return saved === 'classic' || saved === 'alternative' || saved === 'swipe'
      ? saved
      : 'classic';
  });

  // Custom colours are stored as overrides on top of the selected UI theme, so
  // switching Classic/Modern still restyles a board the player customised.
  const [customColors, setCustomColors] = useState<CustomColorOverrides>(() =>
    readCustomColorOverrides((key) => storage.getItem(key))
  );

  const renderedColors = useMemo(
    () => resolveThemeColors(uiTheme, customColors),
    [uiTheme, customColors]
  );
  const canResetColors = useMemo(() => hasCustomColors(customColors), [customColors]);

  const [bonusRemainingMs, setBonusRemainingMs] = useState<number>(0);

  // Modals
  const [isCareerOpen, setIsCareerOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage[]>([]);
  const [foodEffect, setFoodEffect] = useState<FoodType | null>(null);
  // A game can unlock several achievements and quests at once. Keep a short
  // queue instead of replacing the visible toast, so the player sees each one.
  const enqueueToast = useCallback((message: ToastMessage) => {
    setToast((current) => [
      ...current.filter((item) => item.id !== message.id),
      message,
    ].slice(-3));
  }, []);
  const dismissToast = useCallback(() => setToast((current) => current.slice(1)), []);
  const handleAchievementUnlocked = useCallback((unlockedAch: AchievementItem) => {
    soundManager.playBonusEat();
    enqueueToast({
      id: unlockedAch.id,
      type: 'achievement',
      title: t(lang, 'achievement_unlocked'),
      message: t(lang, unlockedAch.nameKey),
    });
  }, [enqueueToast, lang]);

  const [selectedCustomMazeId, setSelectedCustomMazeId] = useState<string>(() => {
    return storage.getItem(STORAGE_KEYS.selectedCustomMaze) || '';
  });

  const handleSelectCustomMaze = (mazeId: string) => {
    setSelectedCustomMazeId(mazeId);
    storage.setItem(STORAGE_KEYS.selectedCustomMaze, mazeId);
  };

  // Stats
  const [highScore, setHighScore] = useState<number>(() => {
    return getModeHighScore(selectedMode);
  });
  const [totalFood, setTotalFood] = useState<number>(() => {
    return storage.getNumber(STORAGE_KEYS.totalFood, 0);
  });
  const [totalPlayTime, setTotalPlayTime] = useState<number>(() => {
    return storage.getNumber(STORAGE_KEYS.totalPlayTime, 0);
  });

  // Screen
  const [screen, setScreen] = useState<Screen>('menu');
  const [gameOutcome, setGameOutcome] = useState<'lost' | 'won' | 'time_up'>('lost');
  const [isNewHighScore, setIsNewHighScore] = useState(false);

  // Game Core State
  const gridSize = GameLogic.DEFAULT_GRID_SIZE;
  const gridHeight = GameLogic.DEFAULT_GRID_HEIGHT;

  const [gameState, dispatch] = useReducer(
    gameReducer,
    undefined,
    () => createInitialGameState(selectedMode, [], difficultyProfile)
  );
  const { snake, direction, food, bonusFood, obstacles, score, gameSpeed } = gameState;

  // Countdown
  const [countdown, setCountdown] = useState<number | null>(null);

  // Session tracking
  const bonusSpawnTimeRef = useRef<number>(0);
  const bonusDeadlineRef = useRef<number>(0);
  const bonusRemainingRef = useRef<number>(0);
  const bonusTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const gameStartTimeRef = useRef<number>(0);
  const sessionFoodEatenRef = useRef<number>(0);
  const bonusFoodEatenRef = useRef<number>(0);
  const foodTypeCountsRef = useRef({ golden: 0, ice: 0, poison: 0, ghost: 0, mystery: 0 });
  const playedCustomMazeRef = useRef(false);
  const longestSnakeRef = useRef(3);
  const foodWithoutWallRef = useRef<number>(0);
  const foodAtMaxSpeedRef = useRef<number>(0);
  const bonusEatenFastRef = useRef<boolean>(false);
  const wallHitRef = useRef<boolean>(false);
  const mazePassesRef = useRef<number>(0);
  const directionsUsedRef = useRef<Set<Direction>>(new Set(['UP']));
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const processedGameEventRef = useRef(0);
  // One-shot terminal guard: the interval, the visibility handler and deferred
  // timers can all observe the same death, but Game Over is entered once.
  const gameOverTransitionRef = useRef<GameOverTransition>(new GameOverTransition());
  const gameLoopIntervalRef = useRef<number | null>(null);
  const lastGameTickAtRef = useRef(0);
  const postGameTimeoutRef = useRef<number | null>(null);
  const lastCheckpointAtRef = useRef(0);

  // Check saved game presence
  const [hasSavedGame, setHasSavedGame] = useState<boolean>(() => {
    return storage.getItem(STORAGE_KEYS.savedCheckpoint) !== null ||
      storage.getItem(STORAGE_KEYS.savedGameRunning) === 'true';
  });

  // Handle language switch
  const handleToggleLang = () => {
    soundManager.playButtonClick();
    const nextLang: Language = lang === 'en' ? 'tr' : 'en';
    setLang(nextLang);
    storage.setItem(STORAGE_KEYS.language, nextLang);
  };

  // Sound toggle
  const handleToggleSound = (enabled: boolean) => {
    setSoundEnabled(enabled);
    soundManager.setSoundEnabled(enabled);
  };

  const handleToggleLcdEffects = (enabled: boolean) => {
    setLcdEffectsEnabled(enabled);
    storage.setItem(STORAGE_KEYS.lcdEffectsEnabled, String(enabled));
  };

  const handleToggleSmoothMotion = (enabled: boolean) => {
    setSmoothMotionEnabled(enabled);
    storage.setItem(STORAGE_KEYS.smoothMotionEnabled, String(enabled));
  };

  const handleToggleMusic = (enabled: boolean) => {
    setMusicEnabled(enabled);
    soundManager.setMusicEnabled(enabled);
  };

  const handleToggleRankDecorations = (enabled: boolean) => {
    setRankDecorationsEnabled(enabled);
    storage.setItem(STORAGE_KEYS.rankDecorationsEnabled, String(enabled));
  };

  const handleShowAdPrivacyOptions = () => {
    void adService.showPrivacyOptions().catch((error: unknown) => {
      console.error('Unable to open ad privacy options:', error);
    });
  };

  // Color updates: the whole palette is persisted so presets survive a restart.
  const handleUpdateColors = (newColors: ThemeColors) => {
    setCustomColors({ ...newColors });
    persistCustomColorOverrides(newColors, (key, value) => storage.setItem(key, value));
  };

  // Back to the active theme's own palette.
  const handleResetColors = () => {
    setCustomColors({});
    clearCustomColorOverrides((key) => storage.removeItem(key));
  };

  // Control mode
  const handleSelectControlMode = (mode: ControlMode) => {
    setControlMode(mode);
    storage.setItem(STORAGE_KEYS.controlMode, mode);
  };

  const handleToggleVibration = (enabled: boolean) => {
    setVibrationEnabled(enabled);
    // The haptics module caches the flag at import time. Without this call the
    // switch never reached vibrate() and every haptic stayed enabled.
    persistVibrationEnabled(enabled);
  };

  const handleSelectDifficultyProfile = (profile: DifficultyProfile) => {
    setDifficultyProfile(profile);
    storage.setItem(STORAGE_KEYS.difficultyProfile, profile);
    dispatch({ type: 'SET_DIFFICULTY_PROFILE', profile });
  };

  const handleSelectButtonSize = (size: ButtonSize) => {
    setButtonSize(size);
    storage.setItem(STORAGE_KEYS.buttonSize, size);
  };

  const handleSelectHandOrientation = (orientation: HandOrientation) => {
    setHandOrientation(orientation);
    storage.setItem(STORAGE_KEYS.handOrientation, orientation);
  };

  const handleSelectMode = (mode: GameMode) => {
    setSelectedMode(mode);
    storage.setItem(STORAGE_KEYS.selectedMode, mode);
    setHighScore(getModeHighScore(mode));
  };

  // Unified Input Controller layer (FR-12-R)
  const inputControllerRef = useRef<InputController>(
    new InputController(direction, controlMode)
  );

  useEffect(() => {
    inputControllerRef.current.setCurrentDirection(direction);
    inputControllerRef.current.setPendingDirections(gameState.directionQueue);
  }, [direction, gameState.directionQueue]);

  useEffect(() => inputControllerRef.current.setControlMode(controlMode), [controlMode]);

  // Queue direction change through input controller layer (FR-12-R)
  const queueDirection = useCallback((newDir: Direction) => {
    if (countdown !== null && countdown > 0) {
      setCountdown(null);
      return;
    }
    const added = inputControllerRef.current.handleDirection(newDir);
    if (added) dispatch({ type: 'QUEUE_DIRECTION', direction: newDir });
  }, [countdown]);

  // Direction turn actions
  const turnUp = () => queueDirection('UP');
  const turnDown = () => queueDirection('DOWN');
  const turnLeft = () => queueDirection('LEFT');
  const turnRight = () => queueDirection('RIGHT');

  // Nokia 2-button zig-zag logic routed via inputController (FR-12-R)
  const turnZigZagLeft = () => {
    if (countdown !== null && countdown > 0) {
      setCountdown(null);
      return;
    }
    const dir = inputControllerRef.current.handleZigZag('left');
    if (dir) dispatch({ type: 'QUEUE_DIRECTION', direction: dir });
  };

  const turnZigZagRight = () => {
    if (countdown !== null && countdown > 0) {
      setCountdown(null);
      return;
    }
    const dir = inputControllerRef.current.handleZigZag('right');
    if (dir) dispatch({ type: 'QUEUE_DIRECTION', direction: dir });
  };

  // Clear saved game
  const clearSavedGame = useCallback(() => {
    Object.values(STORAGE_KEYS)
      .filter((key) => key.startsWith('saved_'))
      .forEach((key) => storage.removeItem(key));
    setHasSavedGame(false);
  }, []);

  // Save one atomic checkpoint so a process kill cannot leave a mixed set of old/new fields.
  const saveGameState = useCallback(() => {
    if (gameState.event?.type === 'collision' || gameState.event?.type === 'victory' ||
      gameState.event?.type === 'time_up') return;

    const sessionStats = {
      sessionFoodEaten: sessionFoodEatenRef.current,
      bonusFoodEaten: bonusFoodEatenRef.current,
      foodTypeCounts: { ...foodTypeCountsRef.current },
      playedCustomMaze: playedCustomMazeRef.current,
      longestSnake: longestSnakeRef.current,
      foodWithoutWall: foodWithoutWallRef.current,
      foodAtMaxSpeed: foodAtMaxSpeedRef.current,
      bonusEatenFast: bonusEatenFastRef.current,
      wallHit: wallHitRef.current,
      mazePasses: mazePassesRef.current,
      directionsUsed: [...directionsUsedRef.current],
      elapsedSessionMs: Math.max(0, currentTimeMs() - gameStartTimeRef.current),
    };

    const checkpoint = {
      version: 3,
      savedAt: Date.now(),
      state: {
        ...gameState,
        directionQueue: [],
        lastNarrowCell: null,
        event: null,
      },
      bonusRemainingMs: bonusFood
        ? Math.max(0, bonusTimeoutRef.current
          ? bonusDeadlineRef.current - currentTimeMs()
          : bonusRemainingRef.current)
        : 0,
      sessionStats,
    };

    try {
      lastCheckpointAtRef.current = currentTimeMs();
      storage.setItem(STORAGE_KEYS.savedCheckpoint, JSON.stringify(checkpoint));
      storage.setItem(STORAGE_KEYS.savedGameRunning, 'true');
      setHasSavedGame(true);
    } catch (error) {
      console.error('Unable to write game checkpoint:', error);
    }
  }, [gameState, bonusFood]);

  // Restore saved game
  const restoreGameState = (): boolean => {
    try {
      if (storage.getItem(STORAGE_KEYS.savedCheckpoint) === null &&
        storage.getItem(STORAGE_KEYS.savedGameRunning) !== 'true') return false;

      const restored = parseSavedGameSnapshot(
        (key) => storage.getItem(key),
        difficultyProfile
      );
      if (!restored) {
        clearSavedGame();
        return false;
      }

      bonusRemainingRef.current = restored.bonusRemainingMs;
      if (restored.sessionStats) {
        sessionFoodEatenRef.current = restored.sessionStats.sessionFoodEaten;
        bonusFoodEatenRef.current = restored.sessionStats.bonusFoodEaten;
        const savedFoodCounts = restored.sessionStats.foodTypeCounts as Partial<typeof foodTypeCountsRef.current>;
        foodTypeCountsRef.current = {
          golden: savedFoodCounts.golden ?? 0,
          ice: savedFoodCounts.ice ?? 0,
          poison: savedFoodCounts.poison ?? 0,
          ghost: savedFoodCounts.ghost ?? 0,
          mystery: savedFoodCounts.mystery ?? 0,
        };
        playedCustomMazeRef.current = restored.sessionStats.playedCustomMaze;
        longestSnakeRef.current = restored.sessionStats.longestSnake;
        foodWithoutWallRef.current = restored.sessionStats.foodWithoutWall;
        foodAtMaxSpeedRef.current = restored.sessionStats.foodAtMaxSpeed;
        bonusEatenFastRef.current = restored.sessionStats.bonusEatenFast;
        wallHitRef.current = restored.sessionStats.wallHit;
        mazePassesRef.current = restored.sessionStats.mazePasses;
        directionsUsedRef.current = new Set(restored.sessionStats.directionsUsed);
        gameStartTimeRef.current = currentTimeMs() - restored.sessionStats.elapsedSessionMs;
      }
      setSelectedMode(restored.state.mode);
      setHighScore(getModeHighScore(restored.state.mode));
      setDifficultyProfile(restored.state.difficultyProfile ?? difficultyProfile);
      processedGameEventRef.current = restored.state.eventId;
      dispatch({ type: 'RESTORE', state: restored.state });
      return true;
    } catch (error) {
      console.warn('Unable to restore saved game:', error);
      clearSavedGame();
      return false;
    }
  };

  // Start new game
  // React handlers pass their click event as the first argument, so the request
  // is resolved defensively instead of trusting the argument to be a GameMode.
  const startNewGame = (
    requestedModeArg?: unknown,
    requestedMazeIdArg?: unknown
  ) => {
    const { mode: requestedMode, mazeId: requestedMazeId } = resolveNewGameRequest(
      requestedModeArg,
      requestedMazeIdArg,
      selectedMode,
      selectedCustomMazeId
    );
    gameOverTransitionRef.current.startSession();
    if (gameLoopIntervalRef.current !== null) {
      window.clearInterval(gameLoopIntervalRef.current);
      gameLoopIntervalRef.current = null;
    }
    if (postGameTimeoutRef.current !== null) {
      window.clearTimeout(postGameTimeoutRef.current);
      postGameTimeoutRef.current = null;
    }
    void soundManager.unlockAudio();
    soundManager.playButtonClick();
    setSelectedMode(requestedMode);
    storage.setItem(STORAGE_KEYS.selectedMode, requestedMode);
    setSelectedCustomMazeId(requestedMazeId);
    storage.setItem(STORAGE_KEYS.selectedCustomMaze, requestedMazeId);
    setHighScore(getModeHighScore(requestedMode));
    clearSavedGame();
    soundManager.setMusicMode(musicEnabled ? 'playing' : 'stopped');

    const totalGames = storage.getNumber(STORAGE_KEYS.totalGamesStarted, 0) + 1;
    storage.setItem(STORAGE_KEYS.totalGamesStarted, String(totalGames));

    const midX = Math.floor(gridSize / 2);
    const midY = Math.floor(gridHeight / 2);
    const initialSnake: Point[] = [
      [midX, midY],
      [midX, midY + 1],
      [midX, midY + 2],
    ];

    let customObstacles: Point[] = [];
    if (requestedMode === 'maze' && requestedMazeId) {
      const found = mazeEditorService.getCustomMazes().find((m) => m.id === requestedMazeId);
      if (found) {
        customObstacles = [...found.obstacles];
      }
    }
    playedCustomMazeRef.current = requestedMode === 'maze' &&
      mazeEditorService.getCustomMazes().some((maze) => maze.id === requestedMazeId);
    foodTypeCountsRef.current = { golden: 0, ice: 0, poison: 0, ghost: 0, mystery: 0 };
    longestSnakeRef.current = initialSnake.length;
    setFoodEffect(null);
    inputControllerRef.current.setCurrentDirection('UP');
    inputControllerRef.current.setPendingDirections([]);

    dispatch({
      type: 'RESET',
      state: {
        ...createInitialGameState(requestedMode, customObstacles, difficultyProfile),
        snake: initialSnake,
        food: [midX, midY - 4],
      },
      mode: requestedMode,
      customObstacles,
      randomSeed: createRandomSeed(),
    });

    sessionFoodEatenRef.current = 0;
    bonusFoodEatenRef.current = 0;
    foodWithoutWallRef.current = 0;
    foodAtMaxSpeedRef.current = 0;
    bonusEatenFastRef.current = false;
    wallHitRef.current = false;
    mazePassesRef.current = 0;
    directionsUsedRef.current = new Set(['UP']);

    setScreen('game');
    gameStartTimeRef.current = currentTimeMs();
    startCountdown();

    const selectedMaze = requestedMode === 'maze' && requestedMazeId
      ? mazeEditorService.getCustomMazes().find((maze) => maze.id === requestedMazeId)
      : undefined;
    const modeToast = selectedMaze
      ? t(lang, 'mode_start_toast_custom_maze', { name: selectedMaze.name })
      : t(lang, `mode_start_toast_${requestedMode}` as
        'mode_start_toast_classic' | 'mode_start_toast_maze' |
        'mode_start_toast_survival' | 'mode_start_toast_time_attack');
    enqueueToast({
      id: `mode_start_${requestedMode}_${gameStartTimeRef.current}`,
      type: 'info',
      message: modeToast,
    });
  };

  // Resume saved game
  const resumeSavedGame = () => {
    void soundManager.unlockAudio();
    soundManager.playButtonClick();
    gameOverTransitionRef.current.startSession();
    if (restoreGameState()) {
      setScreen('game');
      if (gameStartTimeRef.current <= 0) gameStartTimeRef.current = currentTimeMs();
      startCountdown();
    } else {
      setScreen('menu');
    }
  };

  // Countdown timer on start/resume
  const startCountdown = useCallback(() => {
    setCountdown(GameLogic.COUNTDOWN_SECONDS);
  }, []);

  useEffect(() => {
    if (countdown === null) return;
    const timer = setTimeout(() => {
      setCountdown(countdown <= 1 ? null : countdown - 1);
    }, GameLogic.COUNTDOWN_DELAY_MS);

    return () => clearTimeout(timer);
  }, [countdown]);

  // Finish Game (Game Over)
  //
  // Exactly one terminal transition per session, in a fixed order:
  //   1. claim the transition and stop the game loop synchronously,
  //   2. flip the screen so React paints Game Over immediately,
  //   3. run analytics/plugin/storage side effects afterwards, each isolated,
  //      so no failure can block or replace the Game Over screen.
  const finishGame = useCallback((
    diedToOwnTail: boolean,
    finalScore = score,
    outcome: GameOutcome = 'lost'
  ) => {
    const transition = gameOverTransitionRef.current;
    const ticket = transition.begin();
    if (!ticket) {
      if (import.meta.env.DEV) {
        console.warn('[Pixelfang] Duplicate terminal event ignored; Game Over already shown.');
      }
      return;
    }

    const syncStartedAt = nowMs();
    gameOverMark('trigger');

    // 1. No TICK may be dispatched once Game Over is requested. Clearing the
    //    interval here (instead of waiting for the effect cleanup after the
    //    commit) removes the window where a dead snake keeps moving.
    if (gameLoopIntervalRef.current !== null) {
      window.clearInterval(gameLoopIntervalRef.current);
      gameLoopIntervalRef.current = null;
    }
    if (bonusTimeoutRef.current !== null) {
      window.clearTimeout(bonusTimeoutRef.current);
      bonusTimeoutRef.current = null;
    }
    bonusRemainingRef.current = 0;
    gameOverMark('loop-stopped');

    // 2. Terminal screen state only. Game Over renders from the score, the
    //    outcome and the rank; nothing below is needed for its first paint.
    setCountdown(null);
    setBonusRemainingMs(0);
    setGameOutcome(outcome);
    setIsNewHighScore(false);
    setScreen('game_over');
    gameOverMark('screen-requested');

    // Snapshot the finished session. Deferred work reads this snapshot, never
    // live state, so a restart cannot mix two games together.
    const sessionDurationSeconds = Math.max(
      1,
      Math.floor((currentTimeMs() - gameStartTimeRef.current) / 1000)
    );
    const currentHigh = getModeHighScore(selectedMode);
    const isNewHigh = finalScore > currentHigh;
    const finalHigh = Math.max(finalScore, currentHigh);
    const finalTotalFood = totalFood + sessionFoodEatenRef.current;
    const finalTotalTime = totalPlayTime + sessionDurationSeconds;

    const gameOverData: GameOverData = {
      score: finalScore,
      sessionFoodEaten: sessionFoodEatenRef.current,
      bonusFoodEatenInGame: bonusFoodEatenRef.current,
      foodEatenWithoutWall: foodWithoutWallRef.current,
      foodEatenAtMaxSpeed: foodAtMaxSpeedRef.current,
      bonusEatenFast: bonusEatenFastRef.current,
      diedToOwnTail,
      wallHit: wallHitRef.current,
      mazePasses: mazePassesRef.current,
      usedSingleDirection: directionsUsedRef.current.size === 1,
      mode: selectedMode,
    };

    const fullGameData: GameData = {
      score: gameOverData.score,
      sessionPlayTime: sessionDurationSeconds,
      totalPlayTime: finalTotalTime,
      totalFoodEaten: finalTotalFood,
      totalGamesStarted: storage.getNumber(STORAGE_KEYS.totalGamesStarted, 0),
      foodEatenWithoutWall: gameOverData.foodEatenWithoutWall,
      bonusFoodEatenInGame: gameOverData.bonusFoodEatenInGame,
      foodEatenAtMaxSpeed: gameOverData.foodEatenAtMaxSpeed,
      mazePasses: gameOverData.mazePasses,
      usedSingleDirection: gameOverData.usedSingleDirection,
      usedAllThemes: storage.getItem(STORAGE_KEYS.usedAllThemes) === 'true',
      usedCustomTheme: storage.getItem(STORAGE_KEYS.usedCustomTheme) === 'true',
      diedToOwnTail: gameOverData.diedToOwnTail,
      diedNearHighScore: finalScore > 0 && finalScore === currentHigh - 1,
      diedFast:
        currentTimeMs() - gameStartTimeRef.current < GameLogic.FAST_DEATH_THRESHOLD_MS &&
        !diedToOwnTail,
      mode: selectedMode,
      goldenFoodsThisGame: foodTypeCountsRef.current.golden,
      iceFoodsThisGame: foodTypeCountsRef.current.ice,
      poisonFoodsThisGame: foodTypeCountsRef.current.poison,
      mysteryFoodsThisGame: foodTypeCountsRef.current.mystery,
      ghostFoodsThisGame: foodTypeCountsRef.current.ghost,
      playedCustomMaze: playedCustomMazeRef.current,
      longestSnakeThisGame: longestSnakeRef.current,
    };

    const syncTransitionMs = gameOverMeasure('sync-transition', syncStartedAt);

    // 3. Post-game work. Each stage is independent: a failing plugin, ad call
    //    or storage write is logged and the remaining stages still run.
    postGameTimeoutRef.current = window.setTimeout(() => {
      postGameTimeoutRef.current = null;
      // A restart bumps the session id: stale work must never touch it.
      if (!gameOverTransitionRef.current.isCurrent(ticket)) return;

      gameOverMark('side-effects-start');
      const sideEffectsStartedAt = nowMs();
      const stageResults = runGameOverStages(
        [
          {
            name: 'feedback',
            run: () => {
              if (outcome === 'time_up') {
                vibrate(100);
              } else {
                soundManager.playCrash();
                vibrate(400);
              }
            },
          },
          { name: 'checkpoint', run: () => clearSavedGame() },
          { name: 'ads', run: () => adService.onGameFinished() },
          {
            name: 'stats',
            run: () => {
              setModeHighScore(selectedMode, finalHigh);
              storage.setItem(STORAGE_KEYS.totalFood, String(finalTotalFood));
              storage.setItem(STORAGE_KEYS.totalPlayTime, String(finalTotalTime));
              setHighScore(finalHigh);
              setTotalFood(finalTotalFood);
              setTotalPlayTime(finalTotalTime);
              setIsNewHighScore(isNewHigh && finalScore > 0);
            },
          },
          {
            name: 'achievements',
            run: () => achievementsManager.checkAchievements(
              fullGameData,
              handleAchievementUnlocked
            ),
          },
          {
            name: 'career',
            run: () => {
              const level = DIFFICULTY_PROFILES[difficultyProfile].getLevel(finalScore);
              const activeTheme = storage.getItem(STORAGE_KEYS.customMapColor)
                ? 'Custom'
                : 'Nokia 3310 (Original)';
              careerManager.recordSession(
                gameOverData,
                sessionDurationSeconds,
                longestSnakeRef.current,
                level,
                activeTheme,
                bonusFoodEatenRef.current
              );
            },
          },
          {
            name: 'quests',
            run: () => questManager.processGameSession(gameOverData, (unlockedQuest) => {
              soundManager.playBonusEat();
              enqueueToast({
                id: unlockedQuest.id,
                type: 'achievement',
                title: lang === 'tr' ? 'Görev Tamamlandı!' : 'Quest Completed!',
                message: t(lang, unlockedQuest.titleKey),
              });
            }),
          },
          {
            name: 'celebration',
            run: () => {
              if (isNewHigh && finalScore > 0) {
                confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
              }
            },
          },
        ],
        (stage, error) => {
          console.warn(
            `Post-game stage "${stage}" failed; Game Over remains available:`,
            error
          );
        }
      );
      const sideEffectsMs = gameOverMeasure('side-effects', sideEffectsStartedAt);
      logGameOverDiagnostics('Game Over transition complete', {
        score: finalScore,
        outcome,
        syncTransitionMs: Math.round(syncTransitionMs * 10) / 10,
        sideEffectsMs: Math.round(sideEffectsMs * 10) / 10,
        stages: stageResults.map(
          (result) =>
            `${result.name}:${result.durationMs.toFixed(1)}ms${result.error ? ' (failed)' : ''}`
        ),
      });
    }, 0);
  }, [
    clearSavedGame,
    handleAchievementUnlocked,
    score,
    totalFood,
    totalPlayTime,
    selectedMode,
    difficultyProfile,
    enqueueToast,
    lang,
  ]);

  // Dev-only: mark when the Game Over screen has actually been painted, so the
  // trigger → paint gap is readable from a performance profile.
  useEffect(() => {
    if (screen === 'game_over') gameOverMark('rendered');
  }, [screen]);

  useEffect(() => () => {
    if (postGameTimeoutRef.current !== null) {
      window.clearTimeout(postGameTimeoutRef.current);
      postGameTimeoutRef.current = null;
    }
  }, []);

  // Process reducer events outside the pure game transition.
  useEffect(() => {
    const event = gameState.event;
    if (!event || processedGameEventRef.current === gameState.eventId) return;
    processedGameEventRef.current = gameState.eventId;

    if (event.directionChanged) directionsUsedRef.current.add(event.directionChanged);
    if (event.wallHit) wallHitRef.current = true;
    if (event.narrowPass) {
      mazePassesRef.current += 1;
      particleSystem.triggerNarrowPassSparks(
        snake[0],
        20,
        renderedColors.particle || renderedColors.snakeHead
      );
    }

    if (event.type === 'regular-food' || event.type === 'bonus-food') {
      sessionFoodEatenRef.current += 1;
      longestSnakeRef.current = Math.max(longestSnakeRef.current, snake.length);
      particleSystem.triggerHeadSquash();
      particleSystem.triggerBitePulse();

      if (event.type === 'bonus-food') {
        setFoodEffect('bonus');
        bonusFoodEatenRef.current += 1;
        bonusEatenFastRef.current ||= currentTimeMs() - bonusSpawnTimeRef.current <
          GameLogic.BONUS_FOOD_FAST_EAT_TIMEOUT_MS;
        bonusRemainingRef.current = 0;
        setBonusRemainingMs(0);
        if (bonusTimeoutRef.current) clearTimeout(bonusTimeoutRef.current);
        bonusTimeoutRef.current = null;
        soundManager.playBonusEat();
      } else {
        const effectType: FoodType =
          event.sound === 'golden' ? 'golden' :
          event.sound === 'ice' ? 'ice' :
          event.sound === 'poison' ? 'poison' :
          event.sound === 'ghost' ? 'ghost' :
          event.sound === 'bonus' ? 'bonus' :
          event.foodType === 'mystery' ? 'mystery' : 'regular';
        setFoodEffect(effectType);
        if (event.foodType === 'golden' || event.foodType === 'ice' ||
          event.foodType === 'poison' || event.foodType === 'ghost' || event.foodType === 'mystery') {
          foodTypeCountsRef.current[event.foodType] += 1;
        }
        if (!wallHitRef.current) foodWithoutWallRef.current += 1;
        if (event.gameSpeedBefore === GameLogic.MIN_SPEED) foodAtMaxSpeedRef.current += 1;

        // Distinct food sounds (FR-14-R)
        if (event.sound === 'golden') {
          soundManager.playGoldenEat();
        } else if (event.sound === 'ice') {
          soundManager.playIceEat();
        } else if (event.sound === 'poison') {
          soundManager.playPoisonEat();
        } else if (event.sound === 'mystery') {
          soundManager.playMysteryEat();
        } else {
          soundManager.playEat();
        }

        if (event.bonusSpawned && bonusFood) {
          bonusSpawnTimeRef.current = currentTimeMs();
          bonusRemainingRef.current = GameLogic.BONUS_FOOD_DISPLAY_TIMEOUT_MS;
          setBonusRemainingMs(GameLogic.BONUS_FOOD_DISPLAY_TIMEOUT_MS);
        }
      }

      achievementsManager.checkScoreAchievements(event.score, handleAchievementUnlocked);
      saveGameState();
    }

    if (event.type === 'time_up') {
      soundManager.playBonusEat();
      finishGame(false, event.score, 'time_up');
    }

    if (event.type === 'collision' || event.type === 'victory') {
      if (event.type === 'collision') {
        try {
          particleSystem.triggerCrashExplosion(
            snake,
            20,
            renderedColors.particle || renderedColors.snakeHead
          );
        } catch (error) {
          // Rendering effects are non-critical; never let them block the terminal transition.
          console.error('Crash particle effect failed:', error);
        }
      }
      finishGame(
        event.diedToOwnTail,
        event.score,
        event.type === 'victory' ? 'won' : 'lost'
      );
    }
  }, [
    gameState.eventId,
    gameState.event,
    bonusFood,
    finishGame,
    handleAchievementUnlocked,
    saveGameState,
    snake,
    renderedColors.snakeHead,
    renderedColors.particle,
    direction,
  ]);

  useEffect(() => {
    if (!foodEffect) return;
    const timer = setTimeout(() => {
      setFoodEffect(null);
    }, 1800);
    return () => clearTimeout(timer);
  }, [foodEffect]);

  // Throttled checkpointing: save at most once per second while gameplay advances.
  // This is a throttle, not a debounce; a timer reset on every TICK would never fire.
  useEffect(() => {
    if (screen !== 'game' || countdown !== null ||
      gameState.event?.type === 'collision' || gameState.event?.type === 'victory' ||
      gameState.event?.type === 'time_up') return;
    const now = currentTimeMs();
    if (now - lastCheckpointAtRef.current < 1000) return;
    saveGameState();
  }, [screen, countdown, gameState, saveGameState]);

  useEffect(() => {
    if (screen !== 'game' || countdown !== null) return;
    const readMonotonicTime = () =>
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    lastGameTickAtRef.current = readMonotonicTime();
    const interval = window.setInterval(() => {
      const now = readMonotonicTime();
      const elapsedMs = Math.max(0, now - lastGameTickAtRef.current);
      lastGameTickAtRef.current = now;
      dispatch({ type: 'TICK', randomSeed: createRandomSeed(), elapsedMs });
    }, gameSpeed);
    // Tracked so the terminal transition can stop the loop synchronously
    // instead of waiting for React to unmount the game screen.
    gameLoopIntervalRef.current = interval;
    return () => {
      window.clearInterval(interval);
      lastGameTickAtRef.current = 0;
      if (gameLoopIntervalRef.current === interval) gameLoopIntervalRef.current = null;
    };
  }, [screen, countdown, gameSpeed]);

  useEffect(() => {
    soundManager.setMusicMode(
      screen === 'game' ? 'playing' : screen === 'pause' ? 'paused' : 'stopped'
    );
  }, [screen, musicEnabled]);

  useEffect(() => {
    if (screen !== 'game' || countdown !== null || !bonusFood) return;
    if (bonusRemainingRef.current <= 0) {
      dispatch({ type: 'CLEAR_BONUS' });
      return;
    }

    bonusDeadlineRef.current = currentTimeMs() + bonusRemainingRef.current;
    bonusTimeoutRef.current = setTimeout(() => {
      bonusRemainingRef.current = 0;
      bonusTimeoutRef.current = null;
      dispatch({ type: 'CLEAR_BONUS' });
    }, bonusRemainingRef.current);
    return () => {
      if (bonusTimeoutRef.current) {
        bonusRemainingRef.current = Math.max(0, bonusDeadlineRef.current - currentTimeMs());
        clearTimeout(bonusTimeoutRef.current);
        bonusTimeoutRef.current = null;
      }
    };
  }, [screen, countdown, bonusFood]);



  // BFR-04-R: Update bonusRemainingMs smoothly for bonus countdown bar
  useEffect(() => {
    if (screen !== 'game' || countdown !== null || !bonusFood) {
      setBonusRemainingMs(0);
      return;
    }
    const timer = setInterval(() => {
      const remaining = Math.max(0, bonusDeadlineRef.current - currentTimeMs());
      setBonusRemainingMs(remaining);
    }, 50);
    return () => clearInterval(timer);
  }, [screen, countdown, bonusFood]);



  // Back button in Game -> Pause menu
  const handleBackInGame = useCallback(() => {
    // A background/back event may arrive before React refreshes the screen ref
    // after finishGame(). Never let that stale event overwrite Game Over.
    if (gameOverTransitionRef.current.isConsumed()) return;
    soundManager.playButtonClick();
    if (bonusFood && bonusTimeoutRef.current) {
      bonusRemainingRef.current = Math.max(0, bonusDeadlineRef.current - currentTimeMs());
      clearTimeout(bonusTimeoutRef.current);
      bonusTimeoutRef.current = null;
    }
    saveGameState();
    setHasSavedGame(true);
    setScreen('pause');
  }, [bonusFood, saveGameState]);

  // Pause menu actions
  const handleResumeFromPause = () => {
    void soundManager.unlockAudio();
    soundManager.playButtonClick();
    setScreen('game');
    startCountdown();
  };

  const handleHomeFromPause = () => {
    soundManager.playButtonClick();
    saveGameState();
    setHasSavedGame(true);
    setScreen('menu');
  };

  const handleSwipeStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleSwipeEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (countdown !== null && countdown > 0) {
      setCountdown(null);
      return;
    }
    const dir = inputControllerRef.current.handleSwipe(dx, dy);
    if (dir) {
      soundManager.playButtonClick();
      vibrate(40);
      dispatch({ type: 'QUEUE_DIRECTION', direction: dir });
    }
  };



  // Share score
  const handleShareScore = () => {
    soundManager.playButtonClick();
    const shareText = t(lang, 'share_text', { score });
    if (typeof navigator !== 'undefined' && navigator.share) {
      navigator
        .share({
          title: t(lang, 'title_name'),
          text: shareText,
          url: window.location.href,
        })
        .catch(() => {});
    } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(shareText)
        .then(() => {
          enqueueToast({
            id: 'share_copied',
            type: 'info',
            message: t(lang, 'score_copied'),
          });
        })
        .catch(() => {
          // Clipboard access can be denied inside the Android WebView.
          enqueueToast({ id: 'share_failed', type: 'info', message: shareText });
        });
    } else {
      enqueueToast({ id: 'share_failed', type: 'info', message: shareText });
    }
  };

  const openCareer = () => {
    soundManager.playButtonClick();
    setIsCareerOpen(true);
  };

  const openSettings = () => {
    soundManager.playButtonClick();
    setIsSettingsOpen(true);
  };

  const lastTickedSecondRef = useRef<number | null>(null);

  // Time Attack countdown audio ticking in the last 10 seconds
  useEffect(() => {
    if (screen !== 'game' || countdown !== null || gameState.timeRemainingMs === undefined) {
      lastTickedSecondRef.current = null;
      return;
    }
    if (gameState.timeRemainingMs <= 10000 && gameState.timeRemainingMs > 0) {
      const currentSec = Math.ceil(gameState.timeRemainingMs / 1000);
      if (lastTickedSecondRef.current !== currentSec) {
        lastTickedSecondRef.current = currentSec;
        soundManager.playTick();
      }
    }
  }, [screen, countdown, gameState.timeRemainingMs]);

  const handleHomeFromGameOver = useCallback(async () => {
    soundManager.playButtonClick();
    setScreen('menu');
    try {
      // The interstitial is optional: navigation already happened above, and a
      // failing ad must never trap the player on the Game Over screen.
      await adService.maybeShowInterstitial();
    } catch (error) {
      console.warn('Unable to show the post-game interstitial:', error);
    }
  }, []);

  // Keep event handlers current without tearing down native/browser listeners on every game tick.
  const appEventStateRef = useRef({
    screen,
    isCareerOpen,
    isSettingsOpen,
    bonusFood,
    saveGameState,
    handleBackInGame,
    handleHomeFromGameOver,
    startCountdown,
  });
  const backgroundPauseHandledRef = useRef(false);

  useEffect(() => {
    appEventStateRef.current = {
      screen,
      isCareerOpen,
      isSettingsOpen,
      bonusFood,
      saveGameState,
      handleBackInGame,
      handleHomeFromGameOver,
      startCountdown,
    };
  }, [
    screen,
    isCareerOpen,
    isSettingsOpen,
    bonusFood,
    saveGameState,
    handleBackInGame,
    handleHomeFromGameOver,
    startCountdown,
  ]);

  // One stable browser listener set handles visibility, persistence, and keyboard pause/resume.
  useEffect(() => {
    const handleVisibilityChange = () => {
      const current = appEventStateRef.current;
      if (document.visibilityState === 'hidden') {
        void soundManager.suspendAudio();
      } else {
        backgroundPauseHandledRef.current = false;
      }
      if (document.visibilityState !== 'hidden' ||
        !shouldPauseForBackground(current.screen, gameOverTransitionRef.current.isConsumed()) ||
        backgroundPauseHandledRef.current) return;

      backgroundPauseHandledRef.current = true;
      if (current.bonusFood && bonusTimeoutRef.current) {
        bonusRemainingRef.current = Math.max(0, bonusDeadlineRef.current - currentTimeMs());
        clearTimeout(bonusTimeoutRef.current);
        bonusTimeoutRef.current = null;
      }
      current.saveGameState();
      setHasSavedGame(true);
      void flushStorage().catch((error: unknown) => {
        console.error('Unable to flush checkpoint on visibility change:', error);
      });
      setScreen('pause');
    };

    const handlePersist = () => {
      const current = appEventStateRef.current;
      if (current.screen !== 'game' && current.screen !== 'pause') return;
      if (current.bonusFood && bonusTimeoutRef.current) {
        bonusRemainingRef.current = Math.max(0, bonusDeadlineRef.current - currentTimeMs());
      }
      current.saveGameState();
      setHasSavedGame(true);
    };

    const handleSpace = (event: KeyboardEvent) => {
      const current = appEventStateRef.current;
      if ((current.screen !== 'game' && current.screen !== 'pause') ||
        event.code !== 'Space' ||
        (event.target instanceof HTMLElement &&
          ['INPUT', 'TEXTAREA', 'BUTTON'].includes(event.target.tagName))) return;

      event.preventDefault();
      soundManager.playButtonClick();
      if (current.screen === 'game') {
        if (current.bonusFood && bonusTimeoutRef.current) {
          bonusRemainingRef.current = Math.max(0, bonusDeadlineRef.current - currentTimeMs());
          clearTimeout(bonusTimeoutRef.current);
          bonusTimeoutRef.current = null;
        }
        current.saveGameState();
        setHasSavedGame(true);
        setScreen('pause');
      } else {
        setScreen('game');
        current.startCountdown();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handlePersist);
    window.addEventListener('pagehide', handlePersist);
    window.addEventListener('keydown', handleSpace);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handlePersist);
      window.removeEventListener('pagehide', handlePersist);
      window.removeEventListener('keydown', handleSpace);
    };
  }, []);

  // Ad initialization is app-scoped, not coupled to screen or game-state updates.
  useEffect(() => {
    void adService.initialize();
  }, []);

  // Native Android Capacitor listeners are registered once and read current state through a ref.
  useEffect(() => {
    if (!isCapacitor()) return;

    let disposed = false;
    let backHandle: { remove: () => Promise<void> } | undefined;
    let stateHandle: { remove: () => Promise<void> } | undefined;

    const registerListeners = async () => {
      try {
        const { App: CapApp } = await import('@capacitor/app');
        if (disposed) return;

        backHandle = await CapApp.addListener('backButton', () => {
          const current = appEventStateRef.current;
          if (current.isCareerOpen) {
            setIsCareerOpen(false);
            return;
          }
          if (current.isSettingsOpen) {
            setIsSettingsOpen(false);
            return;
          }
          if (current.screen === 'game') {
            current.handleBackInGame();
            return;
          }
          if (current.screen === 'pause' || current.screen === 'maze_editor') {
            setScreen('menu');
            return;
          }
          if (current.screen === 'game_over') {
            void current.handleHomeFromGameOver();
            return;
          }
          if (current.screen === 'menu') {
            void CapApp.exitApp();
          }
        });

        if (disposed) {
          await backHandle.remove();
          backHandle = undefined;
          return;
        }

        stateHandle = await CapApp.addListener('appStateChange', (state) => {
          if (state.isActive) {
            backgroundPauseHandledRef.current = false;
            return;
          }
          void soundManager.suspendAudio();

          const current = appEventStateRef.current;
          if (shouldPauseForBackground(current.screen, gameOverTransitionRef.current.isConsumed()) &&
            !backgroundPauseHandledRef.current) {
            backgroundPauseHandledRef.current = true;
            current.handleBackInGame();
          }
          void flushStorage().catch((error: unknown) => {
            console.error('Unable to flush saved game checkpoint before backgrounding:', error);
          });
        });

        if (disposed) {
          const handles = [stateHandle, backHandle].filter(
            (handle): handle is { remove: () => Promise<void> } => handle !== undefined
          );
          stateHandle = undefined;
          backHandle = undefined;
          await Promise.allSettled(handles.map((handle) => handle.remove()));
        }
      } catch (error) {
        const handles = [stateHandle, backHandle].filter(
          (handle): handle is { remove: () => Promise<void> } => handle !== undefined
        );
        stateHandle = undefined;
        backHandle = undefined;
        await Promise.allSettled(handles.map((handle) => handle.remove()));
        if (!disposed) {
          console.error('Unable to register native app lifecycle listeners:', error);
        }
      }
    };

    void registerListeners();

    return () => {
      disposed = true;
      const handles = [backHandle, stateHandle].filter(
        (handle): handle is { remove: () => Promise<void> } => handle !== undefined
      );
      backHandle = undefined;
      stateHandle = undefined;
      for (const handle of handles) {
        void handle.remove().catch((error: unknown) => {
          console.warn('Unable to remove native app lifecycle listener:', error);
        });
      }
    };
  }, []);

  const handleSupportRewarded = () => {
    soundManager.playBonusEat();
    confetti({ particleCount: 50, spread: 60, origin: { y: 0.7 } });
    enqueueToast({
      id: 'support_reward',
      type: 'achievement',
      title: t(lang, 'thank_you_for_support'),
      message: t(lang, 'ad_support_desc'),
    });
  };

  const handleAdNotReady = () => {
    enqueueToast({
      id: 'ad_not_ready',
      type: 'info',
      message: t(lang, 'ad_not_ready'),
    });
  };

  return (
    <div className={`app-shell theme-${uiTheme} w-full flex flex-col items-center justify-between bg-nokia-grid overflow-hidden select-none`}>
      <Toast toast={toast} onDismiss={dismissToast} />
      <CareerModal
        isOpen={isCareerOpen}
        onClose={() => setIsCareerOpen(false)}
        lang={lang}
        highScore={highScore}
        totalFood={totalFood}
        totalPlayTime={totalPlayTime}
      />
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        lang={lang}
        onToggleLang={handleToggleLang}
        uiTheme={uiTheme}
        onSelectUiTheme={handleSelectUiTheme}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        vibrationEnabled={vibrationEnabled}
        onToggleVibration={handleToggleVibration}
        difficultyProfile={difficultyProfile}
        onSelectDifficultyProfile={handleSelectDifficultyProfile}
        buttonSize={buttonSize}
        onSelectButtonSize={handleSelectButtonSize}
        handOrientation={handOrientation}
        onSelectHandOrientation={handleSelectHandOrientation}
        lcdEffectsEnabled={lcdEffectsEnabled}
        onToggleLcdEffects={handleToggleLcdEffects}
        smoothMotionEnabled={smoothMotionEnabled}
        onToggleSmoothMotion={handleToggleSmoothMotion}
        musicEnabled={musicEnabled}
        onToggleMusic={handleToggleMusic}
        rankDecorationsEnabled={rankDecorationsEnabled}
        onToggleRankDecorations={handleToggleRankDecorations}
        onShowPrivacyOptions={handleShowAdPrivacyOptions}
        controlMode={controlMode}
        onSelectControlMode={handleSelectControlMode}
        colors={renderedColors}
        onUpdateColors={handleUpdateColors}
        onResetColors={handleResetColors}
        canResetColors={canResetColors}
      />

      {screen === 'menu' && (
        <MenuScreen
          lang={lang}
          highScore={highScore}
          hasSavedGame={hasSavedGame}
          selectedMode={selectedMode}
          onSelectMode={handleSelectMode}
          selectedCustomMazeId={selectedCustomMazeId}
          onSelectCustomMaze={handleSelectCustomMaze}
          onNewGame={() => startNewGame()}
          onResume={resumeSavedGame}
          onCareer={openCareer}
          onSettings={openSettings}
          onMazeEditor={() => setScreen('maze_editor')}
          onSupportRewarded={handleSupportRewarded}
          onAdNotReady={handleAdNotReady}
        />
      )}
      {screen === 'maze_editor' && (
        <MazeEditorScreen
          lang={lang}
          onBack={() => {
            if (
              selectedCustomMazeId &&
              !mazeEditorService.getCustomMazes().some((maze) => maze.id === selectedCustomMazeId)
            ) {
              setSelectedCustomMazeId('');
              storage.removeItem(STORAGE_KEYS.selectedCustomMaze);
            }
            setScreen('menu');
          }}
          onPlayMaze={(mazeId) => startNewGame('maze', mazeId)}
        />
      )}
      {screen === 'game' && (
        <GameScreen
          lang={lang}
          mode={selectedMode}
          controlMode={controlMode}
          buttonSize={buttonSize}
          handOrientation={handOrientation}
          snake={snake}
          obstacles={obstacles}
          food={food}
          bonusFood={bonusFood}
          bonusRemainingMs={bonusRemainingMs}
          foodRemainingMs={gameState.foodRemainingMs}
          timeRemainingMs={gameState.timeRemainingMs}
          foodType={gameState.foodType}
          direction={direction}
          colors={renderedColors}
          visualTheme={uiTheme}
          score={score}
          foodEffect={foodEffect}
          level={DIFFICULTY_PROFILES[difficultyProfile].getLevel(score)}
          countdown={countdown}
          gameSpeed={gameSpeed}
          lcdEffectsEnabled={lcdEffectsEnabled}
          smoothMotionEnabled={smoothMotionEnabled}
          rankDecorationsEnabled={rankDecorationsEnabled}
          rankDecoration={achievementsManager.getRankKey(highScore)}
          onBack={handleBackInGame}
          onTurnUp={turnUp}
          onTurnDown={turnDown}
          onTurnLeft={turnLeft}
          onTurnRight={turnRight}
          onZigZagLeft={turnZigZagLeft}
          onZigZagRight={turnZigZagRight}
          onSwipeStart={handleSwipeStart}
          onSwipeMove={(event) => event.preventDefault()}
          onSwipeEnd={handleSwipeEnd}
        />
      )}
      {screen === 'pause' && (
        <PauseScreen
          lang={lang}
          score={score}
          onResume={handleResumeFromPause}
          onHome={handleHomeFromPause}
        />
      )}
      {screen === 'game_over' && (
        <GameOverScreen
          lang={lang}
          score={score}
          rank={achievementsManager.getRank(score, lang)}
          won={gameOutcome === 'won'}
          outcome={gameOutcome}
          isNewHighScore={isNewHighScore}
          mode={selectedMode}
          onTryAgain={() => startNewGame()}
          onShare={handleShareScore}
          onHome={handleHomeFromGameOver}
        />
      )}
    </div>
  );
};
export default App;
