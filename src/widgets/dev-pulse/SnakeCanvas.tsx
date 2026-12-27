import { useEffect, useMemo, useRef, useState } from "react";
import type { ContributionDay, SnakeFpsMode, SnakeSpeed, SnakeTheme } from "./types";

type Palette = {
  emptyDark: string;
  emptyLight: string;
  levels: [string, string, string, string];
  snakeHead: string;
  snakeBody: string;
  snakeTail: string;
  eye: string;
  eatenTrackDark: string;
  eatenTrackLight: string;
};

const PALETTES: Record<Exclude<SnakeTheme, "auto">, Palette> = {
  emerald: {
    emptyDark: "rgba(255, 255, 255, 0.065)",
    emptyLight: "rgba(15, 23, 42, 0.08)",
    levels: ["#0e7a4d", "#16a34a", "#4ade80", "#bbf7d0"],
    snakeHead: "#c084fc",
    snakeBody: "#a855f7",
    snakeTail: "#6b21a8",
    eye: "#0f172a",
    eatenTrackDark: "rgba(168, 85, 247, 0.14)",
    eatenTrackLight: "rgba(147, 51, 234, 0.14)"
  },
  amber: {
    emptyDark: "rgba(255, 255, 255, 0.065)",
    emptyLight: "rgba(15, 23, 42, 0.08)",
    levels: ["#92400e", "#d97706", "#fbbf24", "#fef08a"],
    snakeHead: "#38bdf8",
    snakeBody: "#0ea5e9",
    snakeTail: "#0369a1",
    eye: "#082f49",
    eatenTrackDark: "rgba(56, 189, 248, 0.14)",
    eatenTrackLight: "rgba(14, 165, 233, 0.14)"
  },
  ocean: {
    emptyDark: "rgba(255, 255, 255, 0.065)",
    emptyLight: "rgba(15, 23, 42, 0.08)",
    levels: ["#075985", "#0284c7", "#38bdf8", "#bae6fd"],
    snakeHead: "#fb923c",
    snakeBody: "#f97316",
    snakeTail: "#c2410c",
    eye: "#1f130a",
    eatenTrackDark: "rgba(251, 146, 60, 0.14)",
    eatenTrackLight: "rgba(249, 115, 22, 0.14)"
  },
  violet: {
    emptyDark: "rgba(255, 255, 255, 0.065)",
    emptyLight: "rgba(15, 23, 42, 0.08)",
    levels: ["#5b21b6", "#7c3aed", "#a78bfa", "#ddd6fe"],
    snakeHead: "#2dd4bf",
    snakeBody: "#14b8a6",
    snakeTail: "#0f766e",
    eye: "#042f2e",
    eatenTrackDark: "rgba(45, 212, 191, 0.14)",
    eatenTrackLight: "rgba(20, 184, 166, 0.14)"
  }
};

const SPEED_STEPS_PER_SEC: Record<SnakeSpeed, number> = {
  slow: 5.5,
  normal: 9.5,
  fast: 15
};

type GridCell = {
  col: number;
  row: number;
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
};

type Point = { col: number; row: number };
type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
};

const ROWS = 7;

function buildGrid(days: ContributionDay[], maxWeeks: number): { cols: number; cells: Array<GridCell | null> } {
  if (days.length === 0 || maxWeeks <= 0) {
    return { cols: 0, cells: [] };
  }

  // Group into complete Sunday-aligned week columns, taking the most recent maxWeeks.
  const totalCols = Math.ceil(days.length / ROWS);
  const startCol = Math.max(0, totalCols - maxWeeks);
  const cols = totalCols - startCol;
  const cells: Array<GridCell | null> = new Array(cols * ROWS).fill(null);

  for (let i = 0; i < days.length; i += 1) {
    const absCol = Math.floor(i / ROWS);
    if (absCol < startCol) continue;
    const col = absCol - startCol;
    const row = i % ROWS;
    const day = days[i];
    cells[col * ROWS + row] = {
      col,
      row,
      date: day.date,
      count: day.count,
      level: day.level
    };
  }

  return { cols, cells };
}

function keyOf(p: Point): number {
  return p.col * 100 + p.row;
}

function findNextPath(
  head: Point,
  cols: number,
  remaining: Uint8Array,
  bodySet: Set<number>
): Point[] | null {
  // Prefer eating lower levels first (level 1 -> 4) just like Platane/snk, with BFS shortest path.
  const queue: Point[] = [head];
  const parent = new Map<number, number>();
  const visited = new Set<number>([keyOf(head)]);
  const dirs: Point[] = [
    { col: 1, row: 0 },
    { col: -1, row: 0 },
    { col: 0, row: 1 },
    { col: 0, row: -1 }
  ];

  // Find lowest remaining food level present.
  let minLevel = 5;
  for (let i = 0; i < remaining.length; i += 1) {
    const lvl = remaining[i];
    if (lvl > 0 && lvl < minLevel) {
      minLevel = lvl;
      if (minLevel === 1) break;
    }
  }
  if (minLevel === 5) return null;

  let qIdx = 0;
  let fallbackTarget: Point | null = null;
  let foundTarget: Point | null = null;

  while (qIdx < queue.length) {
    const curr = queue[qIdx++];
    const currIdx = curr.col * ROWS + curr.row;
    if (currIdx !== head.col * ROWS + head.row) {
      const lvl = remaining[currIdx];
      if (lvl === minLevel) {
        foundTarget = curr;
        break;
      }
      if (lvl > 0 && !fallbackTarget) {
        fallbackTarget = curr;
      }
    }

    for (const d of dirs) {
      const nc = curr.col + d.col;
      const nr = curr.row + d.row;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= ROWS) continue;
      const nk = nc * 100 + nr;
      if (visited.has(nk) || bodySet.has(nk)) continue;
      visited.add(nk);
      parent.set(nk, keyOf(curr));
      queue.push({ col: nc, row: nr });
    }
  }

  const target = foundTarget ?? fallbackTarget;
  if (!target) return null;

  const path: Point[] = [];
  let curKey = keyOf(target);
  const startKey = keyOf(head);
  while (curKey !== startKey) {
    path.push({ col: Math.floor(curKey / 100), row: curKey % 100 });
    const prev = parent.get(curKey);
    if (prev === undefined) break;
    curKey = prev;
  }
  path.reverse();
  return path;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function SnakeCanvas({
  contributions,
  playing,
  speed,
  fpsMode = "auto",
  theme,
  resolvedAutoPalette,
  showSnake,
  onTogglePlay
}: {
  contributions: ContributionDay[];
  playing: boolean;
  speed: SnakeSpeed;
  fpsMode?: SnakeFpsMode;
  theme: SnakeTheme;
  resolvedAutoPalette: Exclude<SnakeTheme, "auto">;
  showSnake: boolean;
  onTogglePlay: () => void;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 320, height: 112 });
  const [hoverInfo, setHoverInfo] = useState<{ x: number; y: number; text: string } | null>(null);
  const [progress, setProgress] = useState({ eaten: 0, total: 0 });
  const [reducedMotion, setReducedMotion] = useState(false);

  const palette = PALETTES[theme === "auto" ? resolvedAutoPalette : theme];

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(() => {
    const padX = 4;
    const padY = 4;
    const usableH = Math.max(42, size.height - padY * 2);
    const gap = usableH >= 96 ? 3 : 2;
    const cell = Math.max(6, Math.min(18, Math.floor((usableH - gap * (ROWS - 1)) / ROWS)));
    const step = cell + gap;
    const maxWeeks = Math.max(10, Math.min(53, Math.floor((size.width - padX * 2 + gap) / step)));
    const grid = buildGrid(contributions, maxWeeks);
    const gridW = grid.cols > 0 ? grid.cols * step - gap : 0;
    const gridH = ROWS * step - gap;
    const originX = Math.floor((size.width - gridW) / 2);
    const originY = Math.floor((size.height - gridH) / 2);
    return { cell, gap, step, originX, originY, grid };
  }, [contributions, size.height, size.width]);

  const animRef = useRef<{
    remaining: Uint8Array;
    eatenMask: Uint8Array;
    totalFood: number;
    eatenCount: number;
    snake: Point[];
    prevHead: Point;
    path: Point[];
    stepProgress: number;
    resetTimer: number;
    particles: Particle[];
    lastFrame: number;
    lastReportedEaten: number;
  }>({
    remaining: new Uint8Array(0),
    eatenMask: new Uint8Array(0),
    totalFood: 0,
    eatenCount: 0,
    snake: [],
    prevHead: { col: 0, row: 0 },
    path: [],
    stepProgress: 0,
    resetTimer: 0,
    particles: [],
    lastFrame: 0,
    lastReportedEaten: -1
  });

  // Reset board whenever visible grid changes.
  useEffect(() => {
    const { cols, cells } = layout.grid;
    const count = cols * ROWS;
    const remaining = new Uint8Array(count);
    let totalFood = 0;
    for (let i = 0; i < count; i += 1) {
      const c = cells[i];
      if (c && c.level > 0) {
        remaining[i] = c.level;
        totalFood += 1;
      }
    }
    const startHead: Point = { col: 0, row: 0 };
    const startSnake: Point[] = [startHead];
    animRef.current = {
      remaining,
      eatenMask: new Uint8Array(count),
      totalFood,
      eatenCount: 0,
      snake: startSnake,
      prevHead: startHead,
      path: [],
      stepProgress: 0,
      resetTimer: 0,
      particles: [],
      lastFrame: performance.now(),
      lastReportedEaten: 0
    };
    setProgress({ eaten: 0, total: totalFood });
  }, [layout.grid]);

  const playingRef = useRef(playing);
  playingRef.current = playing;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const showSnakeRef = useRef(showSnake && !reducedMotion);
  showSnakeRef.current = showSnake && !reducedMotion;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const targetFps = fpsMode === "15" ? 15 : fpsMode === "30" ? 30 : 24;
    const minFrameMs = 1000 / targetFps;
    const dpr = Math.min(fpsMode === "15" ? 1 : 2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.floor(size.width * dpr));
    canvas.height = Math.max(1, Math.floor(size.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let alive = true;
    let hasRenderedFirst = false;

    const renderFrame = (now: number) => {
      rafId = 0;
      if (!alive || document.hidden) return;
      const state = animRef.current;
      if (hasRenderedFirst && now - state.lastFrame < minFrameMs - 1.5) {
        if (showSnakeRef.current && layout.grid.cols > 0 && playingRef.current) {
          rafId = requestAnimationFrame(renderFrame);
        }
        return;
      }
      hasRenderedFirst = true;
      const dt = Math.min(0.12, Math.max(0, (now - state.lastFrame) / 1000));
      state.lastFrame = now;

      const { cols, cells } = layout.grid;
      const isLight = document.documentElement.dataset.theme === "light";
      const emptyColor = isLight ? palette.emptyLight : palette.emptyDark;
      const trackColor = isLight ? palette.eatenTrackLight : palette.eatenTrackDark;

      const snakeActive = showSnakeRef.current && cols > 0;
      if (snakeActive && playingRef.current && state.totalFood > 0) {
        if (state.resetTimer > 0) {
          state.resetTimer -= dt;
          if (state.resetTimer <= 0) {
            for (let i = 0; i < cells.length; i += 1) {
              const c = cells[i];
              state.remaining[i] = c && c.level > 0 ? c.level : 0;
              state.eatenMask[i] = 0;
            }
            state.eatenCount = 0;
            state.snake = [{ col: 0, row: 0 }];
            state.prevHead = { col: 0, row: 0 };
            state.path = [];
            state.stepProgress = 0;
            state.lastReportedEaten = 0;
            setProgress({ eaten: 0, total: state.totalFood });
          }
        } else {
          const stepsPerSec = SPEED_STEPS_PER_SEC[speedRef.current];
          state.stepProgress += dt * stepsPerSec;

          while (state.stepProgress >= 1) {
            state.stepProgress -= 1;
            const head = state.snake[0];

            if (state.path.length === 0) {
              const bodySet = new Set<number>();
              // Avoid running into all body segments except tail tip which moves forward.
              for (let b = 1; b < state.snake.length - 1; b += 1) {
                bodySet.add(keyOf(state.snake[b]));
              }
              let nextPath = findNextPath(head, cols, state.remaining, bodySet);
              if (!nextPath) {
                // Retry allowing body pass-through so the snake never gets permanently trapped.
                nextPath = findNextPath(head, cols, state.remaining, new Set());
              }
              if (!nextPath || nextPath.length === 0) {
                state.resetTimer = 1.6;
                break;
              }
              state.path = nextPath;
            }

            const next = state.path.shift()!;
            state.prevHead = head;
            state.snake.unshift(next);

            const cellIdx = next.col * ROWS + next.row;
            const eatenLvl = state.remaining[cellIdx];
            if (eatenLvl > 0) {
              state.remaining[cellIdx] = 0;
              state.eatenMask[cellIdx] = 1;
              state.eatenCount += 1;

              // Spawn subtle color-matched crumb burst.
              const cx = layout.originX + next.col * layout.step + layout.cell / 2;
              const cy = layout.originY + next.row * layout.step + layout.cell / 2;
              const burstColor = palette.levels[Math.min(3, eatenLvl - 1)];
              for (let p = 0; p < 5; p += 1) {
                const angle = Math.random() * Math.PI * 2;
                const spd = 20 + Math.random() * 44;
                state.particles.push({
                  x: cx,
                  y: cy,
                  vx: Math.cos(angle) * spd,
                  vy: Math.sin(angle) * spd,
                  life: 0.35 + Math.random() * 0.25,
                  color: burstColor,
                  size: Math.max(1.8, layout.cell * 0.24)
                });
              }

              // Grow snake smoothly up to a pleasant max length.
              const desiredLen = Math.min(10, 3 + Math.floor(state.eatenCount / 6));
              if (state.snake.length > desiredLen) {
                state.snake.pop();
              }
            } else {
              state.eatenMask[cellIdx] = 1;
              const desiredLen = Math.min(10, Math.max(3, state.snake.length - 1));
              if (state.snake.length > desiredLen) {
                state.snake.pop();
              }
            }

            if (state.eatenCount !== state.lastReportedEaten) {
              state.lastReportedEaten = state.eatenCount;
              setProgress({ eaten: state.eatenCount, total: state.totalFood });
            }
          }
        }
      }

      // Clear canvas
      ctx.clearRect(0, 0, size.width, size.height);

      // Draw contribution grid cells
      const cornerRadius = Math.max(2, layout.cell * 0.24);
      for (let i = 0; i < cells.length; i += 1) {
        const c = cells[i];
        if (!c) continue;
        const x = layout.originX + c.col * layout.step;
        const y = layout.originY + c.row * layout.step;
        const lvl = snakeActive ? state.remaining[i] : c.level;

        if (lvl > 0) {
          ctx.fillStyle = palette.levels[lvl - 1];
        } else if (snakeActive && state.eatenMask[i]) {
          ctx.fillStyle = trackColor;
        } else {
          ctx.fillStyle = emptyColor;
        }

        drawRoundedRect(ctx, x, y, layout.cell, layout.cell, cornerRadius);
        ctx.fill();
      }

      // Draw animated snake
      if (snakeActive && state.snake.length > 0 && state.resetTimer <= 0) {
        const t = Math.min(1, Math.max(0, state.stepProgress));
        const len = state.snake.length;
        for (let b = len - 1; b >= 0; b -= 1) {
          const cur = state.snake[b];
          const prev = b === 0 ? state.prevHead : state.snake[b - 1];
          const interpCol = b === 0 ? prev.col + (cur.col - prev.col) * t : cur.col + (prev.col - cur.col) * t;
          const interpRow = b === 0 ? prev.row + (cur.row - prev.row) * t : cur.row + (prev.row - cur.row) * t;

          const scale = b === 0 ? 1.06 : Math.max(0.58, 1 - (b / Math.max(1, len)) * 0.4);
          const drawSize = layout.cell * scale;
          const offset = (layout.cell - drawSize) / 2;
          const x = layout.originX + interpCol * layout.step + offset;
          const y = layout.originY + interpRow * layout.step + offset;

          ctx.fillStyle =
            b === 0 ? palette.snakeHead : b > len * 0.65 ? palette.snakeTail : palette.snakeBody;
          drawRoundedRect(ctx, x, y, drawSize, drawSize, drawSize * 0.38);
          ctx.fill();

          // Cute directional eyes on the snake head.
          if (b === 0 && layout.cell >= 7) {
            const dx = Math.sign(cur.col - prev.col);
            const dy = Math.sign(cur.row - prev.row);
            const cx = x + drawSize / 2;
            const cy = y + drawSize / 2;
            const eyeR = Math.max(1, drawSize * 0.13);
            const eyeForward = drawSize * 0.18;
            const eyeSide = drawSize * 0.19;
            const fx = dx === 0 && dy === 0 ? 1 : dx;
            const fy = dy;
            ctx.fillStyle = palette.eye;
            ctx.beginPath();
            ctx.arc(cx + fx * eyeForward - fy * eyeSide, cy + fy * eyeForward + fx * eyeSide, eyeR, 0, Math.PI * 2);
            ctx.arc(cx + fx * eyeForward + fy * eyeSide, cy + fy * eyeForward - fx * eyeSide, eyeR, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Draw crumb particles
      for (let i = state.particles.length - 1; i >= 0; i -= 1) {
        const p = state.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          state.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.9;
        p.vy *= 0.9;
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * Math.min(1, p.life * 2.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (snakeActive && playingRef.current) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId && alive && showSnakeRef.current && playingRef.current) {
        animRef.current.lastFrame = performance.now();
        rafId = requestAnimationFrame(renderFrame);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    animRef.current.lastFrame = performance.now();
    renderFrame(animRef.current.lastFrame);

    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisibility);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [layout, palette, playing, showSnake, reducedMotion, fpsMode, size.width, size.height]);

  function handleMouseMove(event: React.MouseEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const mx = event.clientX - rect.left;
    const my = event.clientY - rect.top;
    const col = Math.floor((mx - layout.originX) / layout.step);
    const row = Math.floor((my - layout.originY) / layout.step);
    if (col < 0 || col >= layout.grid.cols || row < 0 || row >= ROWS) {
      setHoverInfo(null);
      return;
    }
    const cell = layout.grid.cells[col * ROWS + row];
    if (!cell) {
      setHoverInfo(null);
      return;
    }
    const label = `${cell.date} · ${cell.count} ${cell.count === 1 ? "entry" : "entries"}`;
    setHoverInfo({
      x: Math.min(Math.max(70, size.width - 70), Math.max(70, mx)),
      y: Math.max(6, my - 26),
      text: label
    });
  }

  return (
    <div className="dp-snake-wrap" ref={wrapRef}>
      <canvas
        aria-label={`Contribution heatmap${showSnake ? " with animated snake" : ""}`}
        className="dp-snake-canvas"
        onClick={showSnake ? onTogglePlay : undefined}
        onMouseLeave={() => setHoverInfo(null)}
        onMouseMove={handleMouseMove}
        ref={canvasRef}
        role="img"
        title={showSnake ? (playing ? "Click to pause snake" : "Click to play snake") : undefined}
      />
      {showSnake && !reducedMotion && progress.total > 0 ? (
        <span className="dp-snake-counter" aria-hidden="true">
          {progress.eaten}/{progress.total}
        </span>
      ) : null}
      {hoverInfo ? (
        <div
          className="dp-tooltip"
          style={{ left: `${hoverInfo.x}px`, top: `${hoverInfo.y}px` }}
          role="tooltip"
        >
          {hoverInfo.text}
        </div>
      ) : null}
    </div>
  );
}
