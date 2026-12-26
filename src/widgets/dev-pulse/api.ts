import type { SnapTabClient } from "../../shared/WidgetShell";
import {
  buildRollingYearDays,
  computeStreaks,
  countToLevel,
  toDateKey,
  type ContributionDay,
  type GitHubStats,
  type LeetCodeStats
} from "./types";

export function githubCacheKey(username: string): string {
  return `gh:${username.trim().toLowerCase()}`;
}

export function leetcodeCacheKey(username: string): string {
  return `lc:${username.trim().toLowerCase()}`;
}

export function readCachedGitHub(snapshot: Record<string, unknown>, username: string): GitHubStats | null {
  const key = githubCacheKey(username);
  const raw = snapshot[key] as GitHubStats | undefined;
  if (!raw || typeof raw !== "object" || typeof raw.fetchedAt !== "number" || !Array.isArray(raw.contributions)) {
    return null;
  }
  return raw;
}

export function readCachedLeetCode(snapshot: Record<string, unknown>, username: string): LeetCodeStats | null {
  const key = leetcodeCacheKey(username);
  const raw = snapshot[key] as LeetCodeStats | undefined;
  if (!raw || typeof raw !== "object" || typeof raw.fetchedAt !== "number" || !Array.isArray(raw.contributions)) {
    return null;
  }
  return raw;
}

export async function fetchGitHubStats(
  client: SnapTabClient,
  username: string,
  refreshMinutes: number,
  seedCache: GitHubStats | null,
  forceRefresh = false
): Promise<GitHubStats> {
  const cleanUser = username.trim();
  const cacheKey = githubCacheKey(cleanUser);
  const cached = seedCache ?? (await client.storage.get<GitHubStats>(cacheKey).catch(() => undefined)) ?? null;
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < Math.max(5, refreshMinutes) * 60_000) {
    return cached;
  }

  try {
    const contribUrl = `https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(cleanUser)}?y=last`;
    const profileUrl = `https://api.github.com/users/${encodeURIComponent(cleanUser)}`;

    const [contribRes, profileRes] = await Promise.all([
      client.http.fetchJson<{
        total?: Record<string, number>;
        contributions?: Array<{ date: string; count: number; level: number }>;
      }>(contribUrl),
      client.http
        .fetchJson<{
          name?: string | null;
          avatar_url?: string;
          public_repos?: number;
          followers?: number;
        }>(profileUrl)
        .catch(() => null)
    ]);

    if (!contribRes || !Array.isArray(contribRes.contributions)) {
      throw new Error(`GitHub user "${cleanUser}" not found.`);
    }

    const countsMap = new Map<string, number>();
    const rawLevelMap = new Map<string, 0 | 1 | 2 | 3 | 4>();
    for (const entry of contribRes.contributions) {
      if (!entry?.date) continue;
      const count = Number(entry.count) || 0;
      countsMap.set(entry.date, count);
      const lvl = Math.min(4, Math.max(0, Math.round(Number(entry.level) || 0))) as 0 | 1 | 2 | 3 | 4;
      rawLevelMap.set(entry.date, count > 0 ? (lvl === 0 ? 1 : lvl) : 0);
    }

    const contributions: ContributionDay[] = buildRollingYearDays(countsMap, 365).map((day) => ({
      ...day,
      level: rawLevelMap.get(day.date) ?? countToLevel(day.count)
    }));
    const streaks = computeStreaks(contributions);
    const totalFromApi = contribRes.total?.lastYear;
    const totalContributions =
      typeof totalFromApi === "number"
        ? totalFromApi
        : contributions.reduce((sum, day) => sum + day.count, 0);

    const stats: GitHubStats = {
      username: cleanUser,
      name: profileRes?.name ?? undefined,
      avatarUrl: profileRes?.avatar_url,
      publicRepos: typeof profileRes?.public_repos === "number" ? profileRes.public_repos : undefined,
      followers: typeof profileRes?.followers === "number" ? profileRes.followers : undefined,
      totalContributions,
      currentStreak: streaks.currentStreak,
      longestStreak: streaks.longestStreak,
      activeDays: streaks.activeDays,
      contributions,
      fetchedAt: Date.now()
    };

    void client.storage.set(cacheKey, stats).catch(() => {});
    return stats;
  } catch (error) {
    if (cached) return cached;
    throw error;
  }
}

type RawLeetCodePayload = {
  status?: string;
  message?: string;
  totalSolved?: number;
  totalQuestions?: number;
  easySolved?: number;
  totalEasy?: number;
  mediumSolved?: number;
  totalMedium?: number;
  hardSolved?: number;
  totalHard?: number;
  acceptanceRate?: number;
  ranking?: number;
  submissionCalendar?: Record<string, number> | string;
};

function normalizeLeetCodeCalendar(calendar: Record<string, number> | string | undefined): {
  contributions: ContributionDay[];
  totalSubmissions: number;
} {
  let parsed: Record<string, number> = {};
  if (typeof calendar === "string") {
    try {
      parsed = JSON.parse(calendar) as Record<string, number>;
    } catch {
      parsed = {};
    }
  } else if (calendar && typeof calendar === "object") {
    parsed = calendar;
  }

  const byDate = new Map<string, number>();
  let totalSubmissions = 0;
  for (const [epochStr, rawCount] of Object.entries(parsed)) {
    const epochSec = Number(epochStr);
    const count = Number(rawCount) || 0;
    if (!Number.isFinite(epochSec) || count <= 0) continue;
    const key = toDateKey(new Date(epochSec * 1000));
    byDate.set(key, (byDate.get(key) ?? 0) + count);
    totalSubmissions += count;
  }

  return {
    contributions: buildRollingYearDays(byDate, 365),
    totalSubmissions
  };
}

export async function fetchLeetCodeStats(
  client: SnapTabClient,
  username: string,
  refreshMinutes: number,
  seedCache: LeetCodeStats | null,
  forceRefresh = false
): Promise<LeetCodeStats> {
  const cleanUser = username.trim();
  const cacheKey = leetcodeCacheKey(cleanUser);
  const cached = seedCache ?? (await client.storage.get<LeetCodeStats>(cacheKey).catch(() => undefined)) ?? null;
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < Math.max(5, refreshMinutes) * 60_000) {
    return cached;
  }

  const endpoints = [
    `https://leetcode-stats.tashif.codes/${encodeURIComponent(cleanUser)}`,
    `https://leetcode-api-faisalshohag.vercel.app/${encodeURIComponent(cleanUser)}`
  ];

  let lastError: unknown = null;
  for (const url of endpoints) {
    try {
      const data = await client.http.fetchJson<RawLeetCodePayload>(url);
      if (!data || data.status === "error" || typeof data.totalSolved !== "number") {
        throw new Error(data?.message || `LeetCode user "${cleanUser}" not found.`);
      }

      const { contributions, totalSubmissions } = normalizeLeetCodeCalendar(data.submissionCalendar);
      const streaks = computeStreaks(contributions);

      const stats: LeetCodeStats = {
        username: cleanUser,
        totalSolved: data.totalSolved,
        totalQuestions: Number(data.totalQuestions) || 0,
        easySolved: Number(data.easySolved) || 0,
        totalEasy: Number(data.totalEasy) || 0,
        mediumSolved: Number(data.mediumSolved) || 0,
        totalMedium: Number(data.totalMedium) || 0,
        hardSolved: Number(data.hardSolved) || 0,
        totalHard: Number(data.totalHard) || 0,
        acceptanceRate: typeof data.acceptanceRate === "number" ? data.acceptanceRate : undefined,
        ranking: typeof data.ranking === "number" && data.ranking > 0 ? data.ranking : undefined,
        currentStreak: streaks.currentStreak,
        longestStreak: streaks.longestStreak,
        activeDays: streaks.activeDays,
        totalSubmissionsLastYear: totalSubmissions,
        contributions,
        fetchedAt: Date.now()
      };

      void client.storage.set(cacheKey, stats).catch(() => {});
      return stats;
    } catch (error) {
      lastError = error;
    }
  }

  if (cached) return cached;
  throw lastError instanceof Error ? lastError : new Error(`Could not load LeetCode stats for "${cleanUser}".`);
}
