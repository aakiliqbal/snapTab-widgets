export type PlatformMode = "both" | "github" | "leetcode";
export type SnakeSource = "combined" | "github" | "leetcode";
export type SnakeSpeed = "slow" | "normal" | "fast";
export type SnakeFpsMode = "auto" | "30" | "15";
export type SnakeTheme = "auto" | "emerald" | "amber" | "ocean" | "violet";

export type DevPulseSettings = {
  platformMode: PlatformMode;
  githubUsername: string;
  leetcodeUsername: string;
  showSnake: boolean;
  snakeSource: SnakeSource;
  snakeSpeed: SnakeSpeed;
  snakeFps: SnakeFpsMode;
  snakeTheme: SnakeTheme;
  showStats: boolean;
  showDifficultyBars: boolean;
  showDemoWhenEmpty: boolean;
  refreshMinutes: number;
};

export type ContributionDay = {
  date: string; // YYYY-MM-DD
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
};

export type GitHubStats = {
  username: string;
  name?: string;
  avatarUrl?: string;
  publicRepos?: number;
  followers?: number;
  totalContributions: number;
  currentStreak: number;
  longestStreak: number;
  activeDays: number;
  contributions: ContributionDay[];
  fetchedAt: number;
};

export type LeetCodeStats = {
  username: string;
  totalSolved: number;
  totalQuestions: number;
  easySolved: number;
  totalEasy: number;
  mediumSolved: number;
  totalMedium: number;
  hardSolved: number;
  totalHard: number;
  acceptanceRate?: number;
  ranking?: number;
  currentStreak: number;
  longestStreak: number;
  activeDays: number;
  totalSubmissionsLastYear: number;
  contributions: ContributionDay[];
  fetchedAt: number;
};

export const defaultSettings: DevPulseSettings = {
  platformMode: "both",
  githubUsername: "",
  leetcodeUsername: "",
  showSnake: true,
  snakeSource: "combined",
  snakeSpeed: "normal",
  snakeFps: "auto",
  snakeTheme: "auto",
  showStats: true,
  showDifficultyBars: true,
  showDemoWhenEmpty: true,
  refreshMinutes: 30
};

export function toDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function computeStreaks(days: ContributionDay[]): {
  currentStreak: number;
  longestStreak: number;
  activeDays: number;
} {
  if (days.length === 0) {
    return { currentStreak: 0, longestStreak: 0, activeDays: 0 };
  }

  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  let activeDays = 0;
  let longest = 0;
  let run = 0;

  for (const day of sorted) {
    if (day.count > 0) {
      activeDays += 1;
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 0;
    }
  }

  // Current streak allows today to still be 0 if yesterday was active.
  let current = 0;
  let idx = sorted.length - 1;
  if (idx >= 0 && sorted[idx].count === 0) {
    idx -= 1;
  }
  while (idx >= 0 && sorted[idx].count > 0) {
    current += 1;
    idx -= 1;
  }

  return { currentStreak: current, longestStreak: longest, activeDays };
}

export function countToLevel(count: number, thresholds: [number, number, number, number] = [1, 3, 6, 10]): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count < thresholds[1]) return 1;
  if (count < thresholds[2]) return 2;
  if (count < thresholds[3]) return 3;
  return 4;
}

export function buildRollingYearDays(countsByDate: Map<string, number>, totalDays = 365): ContributionDay[] {
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (totalDays - 1));

  // Align start back to Sunday so columns match standard GitHub week rows (Sun..Sat).
  const dayOfWeek = start.getUTCDay();
  start.setUTCDate(start.getUTCDate() - dayOfWeek);

  const days: ContributionDay[] = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    const key = toDateKey(cursor);
    const count = countsByDate.get(key) ?? 0;
    days.push({ date: key, count, level: countToLevel(count) });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

export function mergeContributions(a: ContributionDay[], b: ContributionDay[]): ContributionDay[] {
  const map = new Map<string, number>();
  for (const d of a) {
    map.set(d.date, (map.get(d.date) ?? 0) + d.count);
  }
  for (const d of b) {
    map.set(d.date, (map.get(d.date) ?? 0) + d.count);
  }
  return buildRollingYearDays(map, 365);
}

/** Deterministic, pleasing demo heatmap so users can see the snake animation before entering usernames. */
export function buildDemoContributions(): ContributionDay[] {
  const counts = new Map<string, number>();
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 365; i += 1) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    const wave = 0.45 + 0.35 * Math.sin(i / 14);
    const r = rand();
    if (r < wave) {
      counts.set(toDateKey(d), Math.floor(rand() * 11) + 1);
    } else {
      counts.set(toDateKey(d), 0);
    }
  }
  return buildRollingYearDays(counts, 365);
}

export function formatCompactNumber(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}k`;
  return value.toLocaleString("en-US");
}
