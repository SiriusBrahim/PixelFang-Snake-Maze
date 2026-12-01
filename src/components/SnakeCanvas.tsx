import React, { useEffect, useRef, useState } from 'react';
import { Direction, FoodType, Point, ThemeColors } from '../types.ts';
import { particleSystem } from '../utils/particles.ts';

interface SnakeCanvasProps {
  gridSize?: number;
  gridHeight?: number;
  snake: Point[];
  obstacles: Point[];
  food: Point;
  bonusFood: Point | null;
  direction: Direction;
  colors: ThemeColors;
  visualTheme?: 'classic' | 'modern';
  foodType?: FoodType;
  isPreview?: boolean;
  className?: string;
  smoothMotion?: boolean;
  gameSpeed?: number;
  rankDecorationsEnabled?: boolean;
  rankDecoration?: string;
}

export const SnakeCanvas: React.FC<SnakeCanvasProps> = ({
  gridSize = 20,
  gridHeight = 20,
  snake,
  obstacles,
  food,
  bonusFood,
  direction,
  colors,
  visualTheme = 'classic',
  foodType = 'regular',
  isPreview = false,
  className = '',
  smoothMotion = false,
  gameSpeed = 300,
  rankDecorationsEnabled = false,
  rankDecoration = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previousSnakeRef = useRef(snake);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const isModern = visualTheme === 'modern';

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => setPrefersReducedMotion(preference.matches);
    updatePreference();
    preference.addEventListener('change', updatePreference);
    return () => preference.removeEventListener('change', updatePreference);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const previousSnake = previousSnakeRef.current;
    previousSnakeRef.current = snake;
    const animationStart = performance.now();
    let previousFrameTime = animationStart;
    let animationFrame = 0;

    const draw = (
      progress = 1,
      now = performance.now(),
      deltaTimeMs = 1000 / 60
    ) => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const cellSize = width / gridSize;
      const isModern = visualTheme === 'modern';

      const shake = prefersReducedMotion
        ? { x: 0, y: 0 }
        : particleSystem.getScreenShakeOffset(now);

      ctx.save();
      if (shake.x !== 0 || shake.y !== 0) {
        ctx.translate(shake.x, shake.y);
      }

      // 1. Background
      if (isModern) {
        const boardGradient = ctx.createRadialGradient(
          width * 0.5,
          height * 0.45,
          width * 0.08,
          width * 0.5,
          height * 0.5,
          width * 0.78
        );
        boardGradient.addColorStop(0, '#162C38');
        boardGradient.addColorStop(0.65, '#0F1F29');
        boardGradient.addColorStop(1, '#09131A');
        ctx.fillStyle = boardGradient;
      } else {
        ctx.fillStyle = colors.map;
      }
      ctx.fillRect(0, 0, width, height);

      // 2. Grid lines
      ctx.strokeStyle = isModern
        ? 'rgba(85, 214, 194, 0.11)'
        : colors.grid || 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 1;

      for (let x = 0; x <= width; x += cellSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y <= height; y += cellSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      const drawRoundedPath = (x: number, y: number, w: number, h: number, r: number) => {
        const radius = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + w, y, x + w, y + h, radius);
        ctx.arcTo(x + w, y + h, x, y + h, radius);
        ctx.arcTo(x, y + h, x, y, radius);
        ctx.arcTo(x, y, x + w, y, radius);
        ctx.closePath();
      };

      const drawRoundedRect = (
        x: number,
        y: number,
        w: number,
        h: number,
        radius: number,
        fillColor: string,
        strokeColor?: string
      ) => {
        drawRoundedPath(x, y, w, h, isModern ? radius * 1.45 : radius);
        ctx.fillStyle = fillColor;
        ctx.fill();

        if (strokeColor) {
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      };

      // Modern 3D Beveled Obstacle (GPU-friendly polygon shading, zero blur cost)
      const drawModernObstacle = (ox: number, oy: number) => {
        const pad = 1.2;
        const x = ox * cellSize + pad;
        const y = oy * cellSize + pad;
        const s = cellSize - pad * 2;
        const cx = x + s / 2;
        const cy = y + s / 2;

        drawRoundedPath(x, y, s, s, 4);
        ctx.fillStyle = '#2B314E';
        ctx.fill();

        ctx.save();
        ctx.clip();

        // Top facet (lightest)
        ctx.fillStyle = '#4B5582';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + s, y);
        ctx.lineTo(cx, cy);
        ctx.closePath();
        ctx.fill();

        // Left facet
        ctx.fillStyle = '#3B4369';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(cx, cy);
        ctx.lineTo(x, y + s);
        ctx.closePath();
        ctx.fill();

        // Right facet
        ctx.fillStyle = '#232842';
        ctx.beginPath();
        ctx.moveTo(x + s, y);
        ctx.lineTo(x + s, y + s);
        ctx.lineTo(cx, cy);
        ctx.closePath();
        ctx.fill();

        // Bottom facet (darkest)
        ctx.fillStyle = '#181C30';
        ctx.beginPath();
        ctx.moveTo(x, y + s);
        ctx.lineTo(cx, cy);
        ctx.lineTo(x + s, y + s);
        ctx.closePath();
        ctx.fill();

        ctx.restore();

        drawRoundedPath(x + 0.5, y + 0.5, s - 1, s - 1, 4);
        ctx.strokeStyle = 'rgba(138, 155, 224, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
      };

      // Modern Neon Glass Snake Segment
      const drawModernSnakeSegment = (
        px: number,
        py: number,
        w: number,
        h: number,
        isHead: boolean,
        baseColor: string
      ) => {
        ctx.save();
        if (isHead) {
          ctx.shadowColor = 'rgba(117, 243, 197, 0.65)';
          ctx.shadowBlur = 10;
        }
        drawRoundedPath(px, py, w, h, isHead ? 7 : 6);

        const grad = ctx.createLinearGradient(px, py, px + w, py + h);
        if (isHead) {
          grad.addColorStop(0, '#9EFFDF');
          grad.addColorStop(0.5, baseColor);
          grad.addColorStop(1, '#26A69A');
        } else {
          grad.addColorStop(0, '#7AF5CE');
          grad.addColorStop(0.55, baseColor);
          grad.addColorStop(1, '#1F8E82');
        }
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();

        // Specular top highlight & crisp neon border
        drawRoundedPath(px + 0.5, py + 0.5, w - 1, h - 1, isHead ? 6.5 : 5.5);
        ctx.strokeStyle = isHead ? 'rgba(235, 255, 248, 0.85)' : 'rgba(168, 255, 232, 0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();

        if (w > 8) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
          ctx.fillRect(px + 3, py + 2, w - 6, Math.max(1.5, h * 0.14));
        }
      };

      // Modern Glossy Apple
      const drawModernApple = (fx: number, fy: number) => {
        const cx = (fx + 0.5) * cellSize;
        const cy = (fy + 0.54) * cellSize;
        const r = cellSize * 0.36;

        ctx.save();
        ctx.shadowColor = 'rgba(255, 68, 68, 0.75)';
        ctx.shadowBlur = 12;

        const appleGrad = ctx.createRadialGradient(
          cx - r * 0.3,
          cy - r * 0.3,
          r * 0.1,
          cx,
          cy,
          r
        );
        appleGrad.addColorStop(0, '#FF8A80');
        appleGrad.addColorStop(0.45, '#FF2E2E');
        appleGrad.addColorStop(1, '#9E0B0B');

        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = appleGrad;
        ctx.fill();
        ctx.restore();

        // Glossy reflection dot
        ctx.beginPath();
        ctx.arc(cx - r * 0.32, cy - r * 0.3, r * 0.22, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.fill();

        // Green leaf
        ctx.beginPath();
        ctx.ellipse(cx + r * 0.22, cy - r * 0.95, r * 0.34, r * 0.18, -0.45, 0, Math.PI * 2);
        ctx.fillStyle = '#76FF03';
        ctx.fill();
      };

      if (isPreview) {
        const midX = Math.floor(gridSize / 2);
        const midY = Math.floor(gridHeight / 2);
        const previewSnake: Point[] = [
          [midX, midY],
          [midX, midY + 1],
          [midX, midY + 2],
        ];
        const previewFood: Point = [midX + 2, midY];

        if (isModern) {
          drawModernObstacle(midX - 2, midY - 1);
          drawModernApple(previewFood[0], previewFood[1]);
          previewSnake.forEach(([x, y], idx) => {
            drawModernSnakeSegment(
              x * cellSize + 1.5,
              y * cellSize + 1.5,
              cellSize - 3,
              cellSize - 3,
              idx === 0,
              idx === 0 ? colors.snakeHead : colors.snakeBody
            );
          });
        } else {
          drawRoundedRect(
            previewFood[0] * cellSize + 2,
            previewFood[1] * cellSize + 2,
            cellSize - 4,
            cellSize - 4,
            6,
            colors.food
          );
          previewSnake.forEach(([x, y], idx) => {
            const color = idx === 0 ? colors.snakeHead : colors.snakeBody;
            drawRoundedRect(
              x * cellSize + 1.5,
              y * cellSize + 1.5,
              cellSize - 3,
              cellSize - 3,
              5,
              color
            );
          });
        }

        ctx.restore();
        return;
      }

      // 1. Obstacles
      const obstacleColor = colors.obstacle || '#424242';
      for (const [ox, oy] of obstacles) {
        if (isModern) {
          drawModernObstacle(ox, oy);
        } else {
          drawRoundedRect(
            ox * cellSize + 1,
            oy * cellSize + 1,
            cellSize - 2,
            cellSize - 2,
            4,
            obstacleColor
          );
        }
      }

      // 2. Bonus food or regular/specialized food
      if (bonusFood) {
        const [bx, by] = bonusFood;
        const midX = (bx + 0.5) * cellSize;
        const midY = (by + 0.5) * cellSize;
        const radius = cellSize * 0.46;

        // Keep the timed reward calm and readable; no alarm-like flashing.

        ctx.save();
        ctx.globalAlpha = 1;
        if (isModern) {
          ctx.shadowColor = '#FFD740';
          ctx.shadowBlur = 14;
        }

        const angleOffset = prefersReducedMotion ? 0 : (now / 400) % (Math.PI * 2);
        ctx.strokeStyle = colors.bonusOuter || '#FFD700';
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 4; i++) {
          const a = angleOffset + (i * Math.PI) / 2;
          const sx = midX + Math.cos(a) * (radius + 2);
          const sy = midY + Math.sin(a) * (radius + 2);
          const ex = midX + Math.cos(a) * (radius + 5);
          const ey = midY + Math.sin(a) * (radius + 5);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(midX, midY, radius, 0, Math.PI * 2);
        ctx.fillStyle = colors.bonusOuter || '#FFFF00';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(midX, midY, radius * 0.7, 0, Math.PI * 2);
        ctx.fillStyle = colors.bonusInner || '#FF00FF';
        ctx.fill();
        ctx.restore();
      } else if (food) {
        const [fx, fy] = food;
        const midX = (fx + 0.5) * cellSize;
        const midY = (fy + 0.5) * cellSize;

        switch (foodType) {
          case 'golden': {
            const spikes = 5;
            const outerR = cellSize * 0.45;
            const innerR = cellSize * 0.22;
            let rot = (Math.PI / 2) * 3;
            const step = Math.PI / spikes;
            ctx.save();
            if (isModern) {
              ctx.shadowColor = '#FFD700';
              ctx.shadowBlur = 12;
            }
            ctx.beginPath();
            ctx.moveTo(midX, midY - outerR);
            for (let i = 0; i < spikes; i++) {
              ctx.lineTo(midX + Math.cos(rot) * outerR, midY + Math.sin(rot) * outerR);
              rot += step;
              ctx.lineTo(midX + Math.cos(rot) * innerR, midY + Math.sin(rot) * innerR);
              rot += step;
            }
            ctx.lineTo(midX, midY - outerR);
            ctx.closePath();
            ctx.fillStyle = '#FFD700';
            ctx.fill();
            ctx.strokeStyle = '#B8860B';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.restore();
            break;
          }
          case 'ice': {
            const r = cellSize * 0.42;
            ctx.save();
            if (isModern) {
              ctx.shadowColor = '#00E5FF';
              ctx.shadowBlur = 12;
            }
            ctx.beginPath();
            ctx.moveTo(midX, midY - r);
            ctx.lineTo(midX + r, midY);
            ctx.lineTo(midX, midY + r);
            ctx.lineTo(midX - r, midY);
            ctx.closePath();
            ctx.fillStyle = '#00E5FF';
            ctx.fill();
            ctx.strokeStyle = '#0097A7';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.restore();
            break;
          }
          case 'poison': {
            const r = cellSize * 0.44;
            ctx.save();
            if (isModern) {
              ctx.shadowColor = '#D500F9';
              ctx.shadowBlur = 12;
            }
            ctx.beginPath();
            ctx.moveTo(midX, midY - r);
            ctx.lineTo(midX + r, midY + r * 0.85);
            ctx.lineTo(midX - r, midY + r * 0.85);
            ctx.closePath();
            ctx.fillStyle = '#9C27B0';
            ctx.fill();
            ctx.strokeStyle = '#4A148C';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.restore();
            break;
          }
          case 'ghost': {
            const r = cellSize * 0.38;
            ctx.save();
            ctx.shadowColor = '#8AD8FF';
            ctx.shadowBlur = isModern ? 14 : 0;
            ctx.beginPath();
            ctx.arc(midX, midY, r, Math.PI, 0);
            ctx.lineTo(midX + r, midY + r * 0.82);
            ctx.lineTo(midX + r * 0.45, midY + r * 0.58);
            ctx.lineTo(midX, midY + r * 0.84);
            ctx.lineTo(midX - r * 0.45, midY + r * 0.58);
            ctx.lineTo(midX - r, midY + r * 0.82);
            ctx.closePath();
            ctx.fillStyle = '#B8E8FF';
            ctx.fill();
            ctx.strokeStyle = '#557A9A';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.restore();
            break;
          }
          case 'mystery': {
            const radius = cellSize * 0.39;
            const orb = ctx.createRadialGradient(
              midX - radius * 0.35,
              midY - radius * 0.4,
              radius * 0.08,
              midX,
              midY,
              radius
            );
            orb.addColorStop(0, '#FFF8C6');
            orb.addColorStop(0.45, '#FFC857');
            orb.addColorStop(1, '#E88A32');
            ctx.beginPath();
            ctx.arc(midX, midY, radius, 0, Math.PI * 2);
            ctx.fillStyle = orb;
            ctx.fill();
            ctx.strokeStyle = '#A85D28';
            ctx.lineWidth = Math.max(1, cellSize * 0.055);
            ctx.stroke();

            // A soft four-point sparkle communicates a reward, not a hazard.
            ctx.save();
            ctx.translate(midX, midY);
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = '#FFFFFF';
            ctx.globalAlpha = 0.9;
            ctx.fillRect(-cellSize * 0.045, -cellSize * 0.2, cellSize * 0.09, cellSize * 0.4);
            ctx.fillRect(-cellSize * 0.2, -cellSize * 0.045, cellSize * 0.4, cellSize * 0.09);
            ctx.restore();
            break;
          }
          case 'regular':
          default:
            if (isModern) {
              drawModernApple(fx, fy);
            } else {
              drawRoundedRect(
                fx * cellSize + 2,
                fy * cellSize + 2,
                cellSize - 4,
                cellSize - 4,
                6,
                colors.food
              );
            }
            break;
        }
      }

      // 3. Draw snake segments
      const headSquash = particleSystem.getHeadSquashScale(now);

      snake.forEach(([rawX, rawY], index) => {
        let sx = rawX;
        let sy = rawY;
        const previous = index === 0 ? previousSnake[0] : previousSnake[index - 1];

        if (smoothMotion && previous) {
          let dx = rawX - previous[0];
          let dy = rawY - previous[1];
          if (dx > gridSize / 2) dx -= gridSize;
          if (dx < -gridSize / 2) dx += gridSize;
          if (dy > gridHeight / 2) dy -= gridHeight;
          if (dy < -gridHeight / 2) dy += gridHeight;
          if (Math.abs(dx) + Math.abs(dy) <= 1) {
            sx = ((previous[0] + dx * progress) % gridSize + gridSize) % gridSize;
            sy = ((previous[1] + dy * progress) % gridHeight + gridHeight) % gridHeight;
          }
        }

        const isHead = index === 0;
        const segmentColor = isHead ? colors.snakeHead : colors.snakeBody;

        const hasPulse = particleSystem.bitePulses.some((p) => p.segmentIndex === index);
        const pulseExpansion = hasPulse ? 2 : 0;

        let w = cellSize - 2 + pulseExpansion;
        let h = cellSize - 2 + pulseExpansion;
        let px = sx * cellSize + 1 - pulseExpansion / 2;
        let py = sy * cellSize + 1 - pulseExpansion / 2;

        if (isHead && (headSquash.scaleX !== 1 || headSquash.scaleY !== 1)) {
          w *= headSquash.scaleX;
          h *= headSquash.scaleY;
          px = (sx + 0.5) * cellSize - w / 2;
          py = (sy + 0.5) * cellSize - h / 2;
        }

        if (isModern) {
          drawModernSnakeSegment(px, py, w, h, isHead, segmentColor);
        } else {
          drawRoundedRect(px, py, w, h, 5, segmentColor);
        }

        // Draw eyes on head
        if (isHead) {
          const eyeRadius = cellSize / 8;
          const pupilRadius = cellSize / 16;
          const offset = cellSize / 4;

          let eye1X = 0;
          let eye1Y = 0;
          let eye2X = 0;
          let eye2Y = 0;

          switch (direction) {
            case 'UP':
              eye1X = sx * cellSize + offset;
              eye1Y = sy * cellSize + offset;
              eye2X = (sx + 1) * cellSize - offset;
              eye2Y = sy * cellSize + offset;
              break;
            case 'DOWN':
              eye1X = sx * cellSize + offset;
              eye1Y = (sy + 1) * cellSize - offset;
              eye2X = (sx + 1) * cellSize - offset;
              eye2Y = (sy + 1) * cellSize - offset;
              break;
            case 'LEFT':
              eye1X = sx * cellSize + offset;
              eye1Y = sy * cellSize + offset;
              eye2X = sx * cellSize + offset;
              eye2Y = (sy + 1) * cellSize - offset;
              break;
            case 'RIGHT':
              eye1X = (sx + 1) * cellSize - offset;
              eye1Y = sy * cellSize + offset;
              eye2X = (sx + 1) * cellSize - offset;
              eye2Y = (sy + 1) * cellSize - offset;
              break;
          }

          if (eye1X > 0) {
            ctx.beginPath();
            ctx.arc(eye1X, eye1Y, eyeRadius, 0, Math.PI * 2);
            ctx.fillStyle = isModern ? '#E8FFF8' : '#FFFFFF';
            ctx.fill();

            ctx.beginPath();
            ctx.arc(eye1X, eye1Y, pupilRadius, 0, Math.PI * 2);
            ctx.fillStyle = '#071318';
            ctx.fill();

            ctx.beginPath();
            ctx.arc(eye2X, eye2Y, eyeRadius, 0, Math.PI * 2);
            ctx.fillStyle = isModern ? '#E8FFF8' : '#FFFFFF';
            ctx.fill();

            ctx.beginPath();
            ctx.arc(eye2X, eye2Y, pupilRadius, 0, Math.PI * 2);
            ctx.fillStyle = '#071318';
            ctx.fill();
          }

          // Rank Head Decorations
          if (rankDecorationsEnabled && rankDecoration === 'rank_maze_master') {
            ctx.fillStyle = '#D84343';
            ctx.fillRect(sx * cellSize + 2, sy * cellSize + cellSize * 0.3, cellSize - 4, 3);
            ctx.fillRect(sx * cellSize + cellSize * 0.72, sy * cellSize + cellSize * 0.38, 4, 3);
          } else if (rankDecorationsEnabled && rankDecoration === 'rank_cobra_king') {
            ctx.fillStyle = '#F2C94C';
            ctx.fillRect(sx * cellSize + 3, sy * cellSize + 2, 4, 4);
            ctx.fillRect(sx * cellSize + cellSize / 2 - 2, sy * cellSize + 1, 4, 6);
            ctx.fillRect(sx * cellSize + cellSize - 7, sy * cellSize + 2, 4, 4);
            ctx.fillRect(sx * cellSize + 3, sy * cellSize + 6, cellSize - 6, 2);
          } else if (rankDecorationsEnabled && rankDecoration === 'rank_mythical_leviathan') {
            ctx.fillStyle = '#FF6B35';
            ctx.fillRect(sx * cellSize + 3, sy * cellSize + 2, 4, 5);
            ctx.fillRect(sx * cellSize + cellSize / 2 - 2, sy * cellSize, 4, 7);
            ctx.fillRect(sx * cellSize + cellSize - 7, sy * cellSize + 2, 4, 5);
            ctx.fillStyle = '#FFD166';
            ctx.fillRect(sx * cellSize + 4, sy * cellSize + 3, 2, 3);
            ctx.fillRect(sx * cellSize + cellSize / 2 - 1, sy * cellSize + 2, 2, 3);
            ctx.fillRect(sx * cellSize + cellSize - 6, sy * cellSize + 3, 2, 3);
          } else if (rankDecorationsEnabled && rankDecoration === 'rank_star_serpent') {
            ctx.fillStyle = '#F9D423';
            ctx.fillRect(sx * cellSize + cellSize / 2 - 2, sy * cellSize + 1, 4, cellSize - 2);
            ctx.fillRect(sx * cellSize + 2, sy * cellSize + cellSize / 2 - 2, cellSize - 4, 4);
          } else if (rankDecorationsEnabled && rankDecoration === 'rank_cosmic_coil') {
            ctx.fillStyle = '#9B5DE5';
            ctx.fillRect(sx * cellSize + 3, sy * cellSize + 3, cellSize - 6, 3);
            ctx.fillStyle = '#00F5D4';
            ctx.fillRect(sx * cellSize + 5, sy * cellSize + cellSize - 6, cellSize - 10, 3);
          } else if (rankDecorationsEnabled && rankDecoration === 'rank_infinity_serpent') {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(sx * cellSize + 3, sy * cellSize + 3, 3, 3);
            ctx.fillRect(sx * cellSize + cellSize - 6, sy * cellSize + cellSize - 6, 3, 3);
            ctx.fillStyle = '#FF6B35';
            ctx.fillRect(sx * cellSize + cellSize / 2 - 2, sy * cellSize + 2, 4, 4);
          }
        }
      });

      // 4. Particle effects layer
      particleSystem.updateAndDraw(ctx, prefersReducedMotion, deltaTimeMs);

      ctx.restore();
    };

    const animate = (now: number) => {
      const progress =
        smoothMotion && !prefersReducedMotion
          ? Math.min((now - animationStart) / gameSpeed, 1)
          : 1;
      const deltaTimeMs = Math.min(Math.max(now - previousFrameTime, 0), 50);
      previousFrameTime = now;
      draw(progress, now, deltaTimeMs);

      const needsAnotherFrame =
        (smoothMotion && !prefersReducedMotion && progress < 1) ||
        particleSystem.hasActiveEffects(now, prefersReducedMotion);
      animationFrame = needsAnotherFrame ? requestAnimationFrame(animate) : 0;
    };

    animationFrame = requestAnimationFrame(animate);
    const resizeObserver = new ResizeObserver(() =>
      draw(
        smoothMotion && !prefersReducedMotion
          ? Math.min((performance.now() - animationStart) / gameSpeed, 1)
          : 1
      )
    );
    resizeObserver.observe(canvas);

    return () => {
      cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
    };
  }, [
    gridSize,
    gridHeight,
    snake,
    obstacles,
    food,
    bonusFood,
    direction,
    colors,
    visualTheme,
    isPreview,
    smoothMotion,
    gameSpeed,
    rankDecorationsEnabled,
    rankDecoration,
    prefersReducedMotion,
    foodType,
  ]);

  return (
    <canvas
      ref={canvasRef}
      width={400}
      height={400}
      className={`rounded-md shadow-inner border border-[#3A3F44]/20 ${className}`}
      style={{
        width: '100%',
        maxWidth: isPreview ? '200px' : '440px',
        aspectRatio: '1/1',
        imageRendering: isModern ? 'auto' : 'pixelated',
      }}
    />
  );
};
