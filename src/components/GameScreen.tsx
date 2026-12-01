import React from 'react';
import { ArrowLeft, Zap, Sparkles, Star, Snowflake, Skull, Ghost } from 'lucide-react';
import { ControlMode, Direction, Language, Point, ThemeColors, ButtonSize, HandOrientation, GameMode, FoodType } from '../types.ts';
import { GameLogic } from '../constants/gameConstants.ts';
import { SnakeCanvas } from './SnakeCanvas.tsx';
import { Controls } from './Controls.tsx';
import { t } from '../utils/translations.ts';
import { Clock } from 'lucide-react';

interface GameScreenProps {
  lang: Language;
  mode?: GameMode;
  controlMode: ControlMode;
  buttonSize: ButtonSize;
  handOrientation: HandOrientation;
  snake: Point[];
  obstacles: Point[];
  food: Point;
  bonusFood: Point | null;
  bonusRemainingMs?: number;
  foodRemainingMs?: number;
  timeRemainingMs?: number;
  foodType?: FoodType;
  direction: Direction;
  colors: ThemeColors;
  visualTheme?: 'classic' | 'modern';
  score: number;
  foodEffect?: FoodType | null;
  level: number;
  countdown: number | null;
  gameSpeed: number;
  lcdEffectsEnabled: boolean;
  smoothMotionEnabled: boolean;
  rankDecorationsEnabled: boolean;
  rankDecoration: string;
  onBack: () => void;
  onTurnUp: () => void;
  onTurnDown: () => void;
  onTurnLeft: () => void;
  onTurnRight: () => void;
  onZigZagLeft: () => void;
  onZigZagRight: () => void;
  onSwipeStart: (event: React.TouchEvent<HTMLDivElement>) => void;
  onSwipeMove: (event: React.TouchEvent<HTMLDivElement>) => void;
  onSwipeEnd: (event: React.TouchEvent<HTMLDivElement>) => void;
}

export const GameScreen: React.FC<GameScreenProps> = ({
  lang,
  mode,
  controlMode,
  buttonSize,
  handOrientation,
  snake,
  obstacles,
  food,
  bonusFood,
  bonusRemainingMs = 0,
  foodRemainingMs = 0,
  timeRemainingMs,
  foodType = 'regular',
  direction,
  colors,
  visualTheme = 'classic',
  score,
  foodEffect = null,
  level,
  countdown,
  gameSpeed,
  lcdEffectsEnabled,
  smoothMotionEnabled,
  rankDecorationsEnabled,
  rankDecoration,
  onBack,
  onTurnUp,
  onTurnDown,
  onTurnLeft,
  onTurnRight,
  onZigZagLeft,
  onZigZagRight,
  onSwipeStart,
  onSwipeMove,
  onSwipeEnd,
}) => {
  const foodPercent = Math.max(0, Math.min(100, Math.round((foodRemainingMs / ({ regular: 1, bonus: 5000, golden: 8000, ice: 9000, poison: 12000, ghost: 7000, mystery: 7000 }[foodType])) * 100)));
  const bonusPercent = Math.max(
    0,
    Math.min(100, Math.round((bonusRemainingMs / GameLogic.BONUS_FOOD_DISPLAY_TIMEOUT_MS) * 100))
  );
  // The strip below the board is always part of the layout, even when it has
  // nothing to show, so the board never moves when a timer appears.
  const showStatusStrip =
    Boolean(bonusFood && bonusRemainingMs > 0) ||
    (foodType !== 'regular' && foodRemainingMs > 0) ||
    mode === 'time_attack' ||
    timeRemainingMs !== undefined;

  // Show what an active special food does before the player reaches it; after
  // pickup, briefly replace that description with the actual reward/penalty.
  const foodInfoType: FoodType | null =
    foodEffect && foodEffect !== 'regular'
      ? foodEffect
      : foodType !== 'regular' && foodType !== 'bonus'
        ? foodType
        : null;
  const foodInfoIsResult = Boolean(foodEffect && foodEffect !== 'regular');

  return (
    <div
      className={`pf-screen pf-game w-full h-full flex flex-col items-center justify-between p-2 sm:p-4 max-w-md mx-auto console-case ${
        controlMode === 'alternative' ? 'pf-game--dpad' : ''
      }`}
      style={{
        touchAction: controlMode === 'swipe' ? 'none' : 'auto',
        paddingTop: 'max(env(safe-area-inset-top), 0.5rem)',
      }}
      onTouchStart={controlMode === 'swipe' ? onSwipeStart : undefined}
      onTouchMove={controlMode === 'swipe' ? onSwipeMove : undefined}
      onTouchEnd={controlMode === 'swipe' ? onSwipeEnd : undefined}
    >
      {/* Three independent HUD capsules: score, level, and time/speed. */}
      <div className="pf-hud relative z-10 w-full grid grid-cols-[auto_minmax(0,1fr)_minmax(0,0.72fr)_minmax(0,0.9fr)] items-center gap-1.5 px-1 pt-1 pb-1">
        <button type="button" onClick={onBack} aria-label={t(lang, 'back')} className="pf-hud-back p-2 rounded-xl bg-[#3A3F44]/10 hover:bg-[#3A3F44]/20 text-[#3A3F44] transition cursor-pointer shrink-0">
          <ArrowLeft className="w-5 h-5 stroke-[3]" />
        </button>
        <div className="pf-hud-capsule pf-hud-score-capsule min-w-0 flex flex-col items-center justify-center px-1.5 py-1.5">
          <span className="pf-hud-eyebrow text-[8px] font-black font-mono-retro tracking-[0.16em] leading-none uppercase">{lang === 'tr' ? 'SKOR' : 'SCORE'}</span>
          <span className="pf-hud-score text-lg sm:text-xl font-black font-mono-retro tracking-wide leading-tight tabular-nums">{score.toLocaleString()}</span>
        </div>
        <div className="pf-hud-capsule pf-hud-level flex flex-col items-center justify-center px-1.5 py-1.5">
          <span className="pf-hud-eyebrow text-[8px] font-black font-mono-retro tracking-[0.12em] leading-none uppercase">{lang === 'tr' ? 'SEVİYE' : 'LEVEL'}</span>
          <span className="pf-hud-level-val text-lg sm:text-xl font-black font-mono-retro leading-tight tabular-nums">{level}</span>
        </div>
        {timeRemainingMs !== undefined ? (
          <div className={`pf-hud-capsule pf-hud-chip pf-hud-time flex flex-col items-center justify-center px-1.5 py-1.5 tabular-nums ${timeRemainingMs <= 10000 ? 'pf-hud-urgent animate-pulse' : ''}`}>
            <span className="pf-hud-eyebrow text-[8px] font-black font-mono-retro tracking-[0.12em] leading-none uppercase">{lang === 'tr' ? 'SÜRE' : 'TIME'}</span>
            <span className="text-base font-black font-mono-retro leading-tight">{Math.ceil(timeRemainingMs / 1000)}s</span>
          </div>
        ) : (
          <div className="pf-hud-capsule pf-hud-chip pf-hud-speed flex flex-col items-center justify-center px-1.5 py-1.5 tabular-nums" aria-label={t(lang, 'speed_label', { speed: (GameLogic.INITIAL_SPEED / gameSpeed).toFixed(1) })}>
            <span className="pf-hud-eyebrow text-[8px] font-black font-mono-retro tracking-[0.12em] leading-none uppercase">{lang === 'tr' ? 'HIZ' : 'SPEED'}</span>
            <span className="flex items-center gap-1 text-base font-black font-mono-retro leading-tight"><Zap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />x{(GameLogic.INITIAL_SPEED / gameSpeed).toFixed(1)}</span>
          </div>
        )}
      </div>
      <div className="pf-game-hint relative z-10 h-5 flex items-center justify-center" aria-live="polite">
        {foodInfoType ? (
          <span className={`pf-food-effect pf-food-effect-${foodInfoType} inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black font-mono-retro ${foodInfoIsResult ? 'is-result' : 'is-available'}`}>
            {foodInfoType === 'golden' && <Star className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
            {foodInfoType === 'ice' && <Snowflake className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
            {foodInfoType === 'ghost' && <Ghost className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
            {foodInfoType === 'poison' && <Skull className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
            {foodInfoType === 'mystery' && <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
            {foodInfoType === 'bonus' && <Zap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
            <span>{foodInfoIsResult
              ? t(lang, `food_${foodInfoType}_effect`)
              : `${t(lang, `food_${foodInfoType}`)} · ${t(lang, `food_${foodInfoType}_desc`)}`}</span>
          </span>
        ) : null}
      </div>

      {/* Playfield: the LCD treatment belongs to the actual board only. */}
      <div className="pf-playfield relative z-10 w-full flex flex-col items-center justify-center my-auto">
        <div
          className={`pf-board-frame relative w-full max-w-[440px] flex items-center justify-center overflow-hidden rounded-lg border border-[#3A3F44]/30 bg-[#A2C5B1] shadow-inner ${lcdEffectsEnabled ? 'lcd-screen' : ''}`}
        >
          <SnakeCanvas
            snake={snake}
            obstacles={obstacles}
            food={food}
            bonusFood={bonusFood}
            foodType={foodType}
            direction={direction}
            colors={colors}
            visualTheme={visualTheme}
            smoothMotion={smoothMotionEnabled}
            gameSpeed={gameSpeed}
            rankDecorationsEnabled={rankDecorationsEnabled}
            rankDecoration={rankDecoration}
          />
        </div>

        {/* Timers are status UI, not part of the playable grid. The strip keeps
            its space at all times so bonus/mystery food cannot shift the board. */}
        <div
          className={`pf-status-strip w-full max-w-[440px] h-9 mt-2 px-2 flex items-center justify-center rounded-md border border-[#3A3F44]/35 bg-[#3A3F44]/10 shadow-inner ${
            showStatusStrip ? '' : 'invisible'
          }`}
          aria-hidden={!showStatusStrip}
        >
            {foodType !== 'regular' && foodRemainingMs > 0 && bonusFood && bonusRemainingMs > 0 ? (
              <div className="w-full h-full flex flex-col justify-center gap-0.5 px-1">
                <div className="flex w-full items-center gap-1">
                  <Clock className="w-3 h-3 text-[#3A6D88] shrink-0" />
                  <div className="flex-1 h-1.5 bg-black/15 rounded-full overflow-hidden"><div className="h-full bg-[#3A9BC4]" style={{ width: `${foodPercent}%` }} /></div>
                  <span className="text-[9px] font-bold tabular-nums">{Math.ceil(foodRemainingMs / 1000)}s</span>
                </div>
                <div className="flex w-full items-center gap-1">
                  <Sparkles className="w-3 h-3 text-[#8A6B00] shrink-0" />
                  <div className="flex-1 h-1.5 bg-black/15 rounded-full overflow-hidden"><div className="h-full bg-[#C49A00]" style={{ width: `${bonusPercent}%` }} /></div>
                  <span className="text-[9px] font-bold tabular-nums">BONUS {Math.ceil(bonusRemainingMs / 1000)}s</span>
                </div>
              </div>
            ) : foodType !== 'regular' && foodRemainingMs > 0 ? (
              <div className="w-full h-full flex items-center gap-1.5 px-1">
                <Clock className="w-4 h-4 text-[#3A6D88] shrink-0" />
                <div className="flex-1 h-2.5 bg-black/15 rounded-full overflow-hidden border border-[#3A3F44]/25">
                  <div className="h-full rounded-full bg-[#3A9BC4] transition-[width] duration-300" style={{ width: `${foodPercent}%` }} />
                </div>
                <span className="text-[10px] font-bold font-mono-retro tracking-wider text-[#1E2328] min-w-[42px] text-right">{Math.ceil(foodRemainingMs / 1000)}s</span>
              </div>
            ) : bonusFood && bonusRemainingMs > 0 ? (
              <div className="w-full h-full flex items-center gap-1.5 px-1">
                <Sparkles className="w-4 h-4 text-[#8A6B00] shrink-0" />
                <div className="flex-1 h-2.5 bg-black/15 rounded-full overflow-hidden border border-[#3A3F44]/25">
                  <div
                    className="h-full rounded-full bg-[#C49A00] transition-[width] duration-300"
                    style={{ width: `${bonusPercent}%` }}
                  />
                </div>
                <span className="text-[10px] font-bold font-mono-retro tracking-wider text-[#3A3F44] min-w-[42px] text-right">
                  BONUS
                </span>
              </div>
            ) : (
              <div
                className={`w-full h-full flex items-center justify-between px-1 font-mono-retro font-bold text-sm transition-colors ${
                  (timeRemainingMs ?? 0) <= 10000
                    ? 'text-red-700'
                    : 'text-[#1E2328]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Clock
                    className={`w-4 h-4 shrink-0 ${
                      (timeRemainingMs ?? 0) <= 10000 ? 'text-red-600' : 'text-[#3A3F44]'
                    }`}
                  />
                  <span className="tracking-wider uppercase text-xs">
                    {t(lang, 'mode_time_attack')}
                  </span>
                </div>
                <div className="text-lg font-black tracking-widest tabular-nums">
                  {((timeRemainingMs ?? 0) / 1000).toFixed(1)}s
                </div>
              </div>
            )}
        </div>

        {/* Countdown overlay stays aligned with the board and its status strip. */}
        {countdown !== null && countdown > 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/30 backdrop-blur-2xs rounded-lg">
            <span className="text-7xl sm:text-8xl font-black text-white font-mono-retro drop-shadow-lg animate-countdown">
              {countdown}
            </span>
          </div>
        )}
      </div>

      {/* Controls Area */}
      <div className="pf-controls-dock relative z-10 w-full pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <Controls
          mode={controlMode}
          buttonSize={buttonSize}
          handOrientation={handOrientation}
          currentDirection={direction}
          onTurnUp={onTurnUp}
          onTurnDown={onTurnDown}
          onTurnLeft={onTurnLeft}
          onTurnRight={onTurnRight}
          onZigZagLeft={onZigZagLeft}
          onZigZagRight={onZigZagRight}
          lang={lang}
        />
      </div>
    </div>
  );
};
