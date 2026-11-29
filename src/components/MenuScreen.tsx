import React, { useMemo } from 'react';
import { Play, Sliders, Trophy, Wrench, ChevronDown, Compass } from 'lucide-react';
import { GameMode, Language } from '../types.ts';
import { t } from '../utils/translations.ts';
import { soundManager } from '../utils/soundManager.ts';
import { mazeEditorService } from '../utils/mazeEditor.ts';
import { isCapacitor } from '../utils/platform.ts';
import { adService } from '../utils/ads.ts';
import { BrandLockup } from './BrandLockup.tsx';

interface MenuScreenProps {
  lang: Language;
  highScore: number;
  hasSavedGame: boolean;
  selectedMode: GameMode;
  onSelectMode: (mode: GameMode) => void;
  selectedCustomMazeId?: string;
  onSelectCustomMaze?: (mazeId: string) => void;
  onToggleLang?: () => void; // Ayarlar modalına taşındığı için opsiyonel bırakıldı
  onNewGame: () => void;
  onResume: () => void;
  onCareer: () => void;
  onSettings: () => void;
  onMazeEditor: () => void;
  onSupportRewarded?: () => void;
  onAdNotReady?: () => void;
}

const GAME_MODES: GameMode[] = ['maze', 'classic', 'time_attack', 'survival'];

export const MenuScreen: React.FC<MenuScreenProps> = ({
  lang,
  highScore,
  hasSavedGame,
  selectedMode,
  onSelectMode,
  selectedCustomMazeId = '',
  onSelectCustomMaze,
  onNewGame,
  onResume,
  onCareer,
  onSettings,
  onMazeEditor,
  onSupportRewarded,
  onAdNotReady,
}) => {
  const isNative = isCapacitor();
  const customMazes = useMemo(() => mazeEditorService.getCustomMazes(), []);

  const handleWatchAdClick = async () => {
    soundManager.playButtonClick();
    await adService.showRewarded(
      () => {
        onSupportRewarded?.();
      },
      () => {
        onAdNotReady?.();
      }
    );
  };

  return (
    <div
      className="pf-screen pf-menu relative w-full h-full min-h-0 flex flex-col items-center justify-between px-4 py-2 sm:py-5 max-w-md mx-auto overflow-hidden"
      style={{
        paddingTop: 'max(env(safe-area-inset-top), 0.5rem)',
        paddingBottom: 'max(env(safe-area-inset-bottom), 0.5rem)',
      }}
    >
      {/* Modern Theme Ambient Serpent Eyes & Energy Waves */}
      <div
        className="pf-modern-ambient pointer-events-none absolute inset-x-0 top-0 h-44 overflow-hidden z-0"
        aria-hidden="true"
      >
        <svg viewBox="0 0 400 175" className="w-full h-full object-cover" preserveAspectRatio="xMidYMin slice">
          <defs>
            <radialGradient id="pfEyeGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#a8f06a" stopOpacity="0.5" />
              <stop offset="100%" stopColor="#0d141b" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="pfWaveGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#55d6c2" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#a8f06a" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <path d="M-20,25 Q80,95 160,15 T310,45 L420,10 L420,0 L-20,0 Z" fill="url(#pfWaveGrad)" />
          <path d="M-10,75 Q110,15 220,65 T420,35" fill="none" stroke="#55d6c2" strokeOpacity="0.24" strokeWidth="2" />
          <path d="M-10,94 Q130,35 240,82 T420,55" fill="none" stroke="#a8f06a" strokeOpacity="0.18" strokeWidth="1.5" />
          {/* Glowing Serpent Eyes */}
          <ellipse cx="200" cy="24" rx="64" ry="26" fill="url(#pfEyeGlow)" />
          <path d="M172,21 Q183,14 193,23 Q182,28 172,21 Z" fill="#c6ff75" />
          <ellipse cx="183" cy="21.5" rx="1.7" ry="3.6" fill="#091318" />
          <path d="M228,21 Q217,14 207,23 Q218,28 228,21 Z" fill="#c6ff75" />
          <ellipse cx="217" cy="21.5" rx="1.7" ry="3.6" fill="#091318" />
        </svg>
      </div>

      {/* Classic Theme Corner Pixel Ornaments */}
      <div className="pf-classic-corners pointer-events-none" aria-hidden="true">
        <span className="pf-corner pf-corner-tl" />
        <span className="pf-corner pf-corner-tr" />
        <span className="pf-corner pf-corner-bl" />
        <span className="pf-corner pf-corner-br" />
      </div>

      {/* Top Brand + High Score (Generous breathing room for eyes & title) */}
      <div className="pf-brand relative z-10 text-center pt-5 sm:pt-7 pb-1 shrink-0">
        <h1 className="flex justify-center">
          <BrandLockup />
        </h1>
        <div className="pf-highscore mt-2 inline-flex items-center justify-center gap-2 text-sm sm:text-lg font-bold font-mono-retro tracking-wider text-[#1E2328]">
          <Trophy className="pf-highscore-icon w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t(lang, 'high_score', { score: highScore })}</span>
        </div>
      </div>

      {/* Compact Mode Selector (Dropdown instead of 4 tall tiles) */}
      <div className="pf-mode-select relative z-10 w-full max-w-xs space-y-1.5 shrink-0">
        <div className="relative">
          <Compass
            className="pf-select-lead-icon pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#3A3F44]"
            aria-hidden="true"
          />
          <select
            aria-label={t(lang, 'select_mode')}
            value={selectedMode}
            onChange={(e) => {
              soundManager.playButtonClick();
              onSelectMode(e.target.value as GameMode);
            }}
            className="pf-mode-dropdown w-full appearance-none pl-10 pr-9 py-2.5 rounded-xl border-2 border-[#3A3F44] bg-white/50 text-[#1E2328] font-bold font-mono-retro text-sm sm:text-base tracking-wide cursor-pointer transition focus:outline-hidden"
          >
            {GAME_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {t(lang, `mode_${mode}`)}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pf-select-chevron pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#3A3F44]"
            aria-hidden="true"
          />
        </div>

        {/* Optional Custom Maze dropdown only when Maze mode is active & mazes exist */}
        {selectedMode === 'maze' && customMazes.length > 0 && onSelectCustomMaze && (
          <div className="relative">
            <select
              aria-label={t(lang, 'custom_maze_select')}
              value={selectedCustomMazeId}
              onChange={(e) => {
                soundManager.playButtonClick();
                onSelectCustomMaze(e.target.value);
              }}
              className="pf-mode-dropdown w-full appearance-none px-3.5 py-2 rounded-xl border-2 border-[#3A3F44]/70 bg-white/40 text-[#1E2328] font-bold font-mono-retro text-xs sm:text-sm cursor-pointer transition focus:outline-hidden"
            >
              <option value="">{t(lang, 'default_maze')}</option>
              {customMazes.map((maze) => (
                <option key={maze.id} value={maze.id}>
                  {maze.name}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pf-select-chevron pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#3A3F44]"
              aria-hidden="true"
            />
          </div>
        )}
      </div>

      {/* Primary Action + 2x2 Compact Secondary Grid */}
      <div className="pf-menu-actions relative z-10 w-full max-w-xs flex flex-col gap-2 shrink-0">
        <button
          type="button"
          onClick={onNewGame}
          className="menu-button pf-action pf-action-primary flex items-center justify-center gap-2"
        >
          <Play className="w-5 h-5 fill-current" />
          <span>{t(lang, 'new_game')}</span>
        </button>

        <div className="pf-secondary-grid grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onResume}
            disabled={!hasSavedGame}
            className={`menu-button pf-pill-btn pf-pill-continue flex items-center justify-center gap-1.5 ${
              !hasSavedGame ? 'pf-pill-disabled opacity-45 cursor-not-allowed' : ''
            }`}
          >
            <Play className="pf-pill-icon w-4 h-4 fill-current shrink-0" />
            <span className="truncate">{t(lang, 'resume_game')}</span>
          </button>

          <button
            type="button"
            onClick={onCareer}
            className="menu-button pf-pill-btn pf-pill-career flex items-center justify-center gap-1.5"
          >
            <Trophy className="pf-pill-icon w-4 h-4 shrink-0" />
            <span className="truncate">{t(lang, 'career')}</span>
          </button>

          <button
            type="button"
            onClick={onMazeEditor}
            className="menu-button pf-pill-btn pf-pill-editor flex items-center justify-center gap-1.5"
          >
            <Wrench className="pf-pill-icon w-4 h-4 shrink-0" />
            <span className="truncate">{t(lang, 'maze_editor')}</span>
          </button>

          <button
            type="button"
            onClick={onSettings}
            className="menu-button pf-pill-btn pf-pill-settings flex items-center justify-center gap-1.5"
          >
            <Sliders className="pf-pill-icon w-4 h-4 shrink-0" />
            <span className="truncate">{t(lang, 'settings')}</span>
          </button>
        </div>
      </div>

      {/* Compact Footer */}
      <div className="pf-footer relative z-10 w-full max-w-xs text-center pb-0.5 shrink-0">
        {isNative ? (
          <button
            type="button"
            onClick={handleWatchAdClick}
            aria-label={t(lang, 'watch_rewarded_ad')}
            className="w-full py-1.5 px-3 rounded-xl border-2 border-[#3A3F44]/60 bg-black/5 hover:bg-[#3A3F44] text-[#3A3F44] hover:text-[#C7F0D8] font-bold font-mono-retro text-xs tracking-wider transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span className="truncate">{t(lang, 'watch_rewarded_ad')}</span>
          </button>
        ) : (
          <a
            href="https://github.com/6yildiz9-maker/SnakeMaze2026Android"
            target="_blank"
            rel="noreferrer"
            onClick={() => soundManager.playButtonClick()}
            aria-label={t(lang, 'support_developer')}
            className="w-full py-1.5 px-3 rounded-xl border-2 border-[#3A3F44]/60 bg-black/5 hover:bg-[#3A3F44] text-[#3A3F44] hover:text-[#C7F0D8] font-bold font-mono-retro text-xs tracking-wider transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t(lang, 'support_star')}</span>
          </a>
        )}
      </div>
    </div>
  );
};
