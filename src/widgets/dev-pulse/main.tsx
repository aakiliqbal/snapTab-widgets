import { StrictMode, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { AlertTriangle, Code2, Flame, Pause, Play, RefreshCw, Trophy, Users } from "lucide-react";
import "../../shared/base.css";
import "./dev-pulse-widget.css";
import { WidgetShell, type SnapTabClient } from "../../shared/WidgetShell";
import {
  fetchGitHubStats,
  fetchLeetCodeStats,
  readCachedGitHub,
  readCachedLeetCode
} from "./api";
import { SnakeCanvas } from "./SnakeCanvas";
import {
  buildDemoContributions,
  defaultSettings,
  formatCompactNumber,
  mergeContributions,
  type DevPulseSettings,
  type GitHubStats,
  type LeetCodeStats,
  type PlatformMode,
  type SnakeFpsMode,
  type SnakeSource,
  type SnakeSpeed,
  type SnakeTheme
} from "./types";

function GitHubIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.18-3.37-1.18-.45-1.15-1.11-1.46-1.11-1.46-.9-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.56 9.56 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
    </svg>
  );
}

function DevPulseWidget({
  client,
  settings,
  updateSettings,
  ready,
  storageSnapshot
}: {
  client: SnapTabClient;
  settings: DevPulseSettings;
  updateSettings: (patch: Partial<DevPulseSettings>) => void;
  ready: boolean;
  storageSnapshot: Record<string, unknown>;
}) {
  const [ghStats, setGhStats] = useState<GitHubStats | null>(null);
  const [lcStats, setLcStats] = useState<LeetCodeStats | null>(null);
  const [ghError, setGhError] = useState<string | null>(null);
  const [lcError, setLcError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [snakePlaying, setSnakePlaying] = useState(true);
  const [nonce, setNonce] = useState(0);
  const forceRefreshRef = useRef(false);
  const cacheRef = useRef<{ gh: Record<string, GitHubStats>; lc: Record<string, LeetCodeStats> }>({
    gh: {},
    lc: {}
  });

  const wantGitHub = (settings.platformMode === "both" || settings.platformMode === "github") && Boolean(settings.githubUsername.trim());
  const wantLeetCode = (settings.platformMode === "both" || settings.platformMode === "leetcode") && Boolean(settings.leetcodeUsername.trim());
  const hasAnyConfigured = wantGitHub || wantLeetCode;

  const demoContributions = useMemo(() => buildDemoContributions(), []);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const force = forceRefreshRef.current;
    forceRefreshRef.current = false;

    const tasks: Array<Promise<void>> = [];

    if (wantGitHub) {
      const user = settings.githubUsername.trim();
      const seeded = cacheRef.current.gh[user.toLowerCase()] ?? readCachedGitHub(storageSnapshot, user);
      if (seeded) {
        setGhStats(seeded);
      } else {
        setGhStats(null);
      }
      setGhError(null);
      tasks.push(
        fetchGitHubStats(client, user, settings.refreshMinutes, seeded, force)
          .then((data) => {
            if (!active) return;
            cacheRef.current.gh[user.toLowerCase()] = data;
            setGhStats(data);
            setGhError(null);
          })
          .catch((err: unknown) => {
            if (!active) return;
            setGhError(err instanceof Error ? err.message : "GitHub unavailable");
          })
      );
    } else {
      setGhStats(null);
      setGhError(null);
    }

    if (wantLeetCode) {
      const user = settings.leetcodeUsername.trim();
      const seeded = cacheRef.current.lc[user.toLowerCase()] ?? readCachedLeetCode(storageSnapshot, user);
      if (seeded) {
        setLcStats(seeded);
      } else {
        setLcStats(null);
      }
      setLcError(null);
      tasks.push(
        fetchLeetCodeStats(client, user, settings.refreshMinutes, seeded, force)
          .then((data) => {
            if (!active) return;
            cacheRef.current.lc[user.toLowerCase()] = data;
            setLcStats(data);
            setLcError(null);
          })
          .catch((err: unknown) => {
            if (!active) return;
            setLcError(err instanceof Error ? err.message : "LeetCode unavailable");
          })
      );
    } else {
      setLcStats(null);
      setLcError(null);
    }

    if (tasks.length > 0) {
      setIsRefreshing(true);
      void Promise.all(tasks).finally(() => {
        if (active) setIsRefreshing(false);
      });
    } else {
      setIsRefreshing(false);
    }

    return () => {
      active = false;
    };
  }, [client, ready, storageSnapshot, wantGitHub, wantLeetCode, settings.githubUsername, settings.leetcodeUsername, settings.refreshMinutes, nonce]);

  function refreshNow() {
    forceRefreshRef.current = true;
    setIsRefreshing(true);
    setNonce((n) => n + 1);
  }

  // Determine which contribution dataset feeds the snake canvas.
  const effectiveSnakeSource: SnakeSource = useMemo(() => {
    if (wantGitHub && wantLeetCode) return settings.snakeSource;
    if (wantGitHub) return "github";
    if (wantLeetCode) return "leetcode";
    return "combined";
  }, [wantGitHub, wantLeetCode, settings.snakeSource]);

  const snakeContributions = useMemo(() => {
    if (!hasAnyConfigured) {
      return settings.showDemoWhenEmpty ? demoContributions : [];
    }
    if (effectiveSnakeSource === "github") {
      return ghStats?.contributions ?? [];
    }
    if (effectiveSnakeSource === "leetcode") {
      return lcStats?.contributions ?? [];
    }
    if (ghStats && lcStats) {
      return mergeContributions(ghStats.contributions, lcStats.contributions);
    }
    return ghStats?.contributions ?? lcStats?.contributions ?? [];
  }, [hasAnyConfigured, settings.showDemoWhenEmpty, demoContributions, effectiveSnakeSource, ghStats, lcStats]);

  const autoPalette: Exclude<SnakeTheme, "auto"> =
    effectiveSnakeSource === "leetcode" ? "amber" : effectiveSnakeSource === "combined" && wantGitHub && wantLeetCode ? "emerald" : "emerald";

  const modeLabel =
    settings.platformMode === "github"
      ? "GitHub"
      : settings.platformMode === "leetcode"
        ? "LeetCode"
        : "GitHub & LeetCode";

  if (!ready) {
    return <section className="dp-widget widget-surface" aria-hidden="true" />;
  }

  if (!hasAnyConfigured && !settings.showDemoWhenEmpty) {
    return (
      <section className="dp-widget widget-surface dp-empty" aria-label="Dev Pulse setup">
        <Code2 aria-hidden="true" className="dp-empty-icon" />
        <div>
          <strong>Set up Dev Pulse</strong>
          <span>Add your GitHub or LeetCode username in Edit Mode settings.</span>
        </div>
      </section>
    );
  }

  const easyPct = lcStats && lcStats.totalEasy > 0 ? Math.min(100, (lcStats.easySolved / lcStats.totalEasy) * 100) : 0;
  const medPct = lcStats && lcStats.totalMedium > 0 ? Math.min(100, (lcStats.mediumSolved / lcStats.totalMedium) * 100) : 0;
  const hardPct = lcStats && lcStats.totalHard > 0 ? Math.min(100, (lcStats.hardSolved / lcStats.totalHard) * 100) : 0;

  return (
    <section className="dp-widget widget-surface" aria-label={`Dev Pulse: ${modeLabel}`}>
      <header className="dp-header">
        <div className="dp-identity">
          {ghStats?.avatarUrl && wantGitHub ? (
            <img alt="" className="dp-avatar" src={ghStats.avatarUrl} />
          ) : (
            <span className="dp-badge-icon" aria-hidden="true">
              {settings.platformMode === "github" ? <GitHubIcon /> : <Code2 size={15} />}
            </span>
          )}
          <div className="dp-title-group">
            <strong>{hasAnyConfigured ? (ghStats?.name || ghStats?.username || lcStats?.username || "Dev Pulse") : "Dev Pulse"}</strong>
            <span className="dp-handles">
              {!hasAnyConfigured ? (
                "Preview mode · Add username in settings"
              ) : (
                <>
                  {wantGitHub ? (
                    <button
                      className="dp-handle-link"
                      onClick={() => client.openUrl(`https://github.com/${encodeURIComponent(settings.githubUsername.trim())}`)}
                      type="button"
                    >
                      <GitHubIcon />
                      <span>{settings.githubUsername.trim()}</span>
                    </button>
                  ) : null}
                  {wantLeetCode ? (
                    <button
                      className="dp-handle-link dp-handle-lc"
                      onClick={() => client.openUrl(`https://leetcode.com/u/${encodeURIComponent(settings.leetcodeUsername.trim())}/`)}
                      type="button"
                    >
                      <Code2 size={12} aria-hidden="true" />
                      <span>{settings.leetcodeUsername.trim()}</span>
                    </button>
                  ) : null}
                </>
              )}
            </span>
          </div>
        </div>

        <div className="dp-header-actions">
          {wantGitHub && wantLeetCode && settings.showSnake ? (
            <div className="dp-source-pills" role="group" aria-label="Snake heatmap source">
              {(["combined", "github", "leetcode"] as SnakeSource[]).map((src) => (
                <button
                  aria-pressed={settings.snakeSource === src}
                  className={`dp-pill${settings.snakeSource === src ? " active" : ""}`}
                  key={src}
                  onClick={() => updateSettings({ snakeSource: src })}
                  type="button"
                >
                  {src === "combined" ? "Mix" : src === "github" ? "GH" : "LC"}
                </button>
              ))}
            </div>
          ) : null}
          {settings.showSnake ? (
            <button
              aria-label={snakePlaying ? "Pause snake animation" : "Play snake animation"}
              className="dp-icon-btn"
              onClick={() => setSnakePlaying((p) => !p)}
              title={snakePlaying ? "Pause snake" : "Play snake"}
              type="button"
            >
              {snakePlaying ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
            </button>
          ) : null}
          {hasAnyConfigured ? (
            <button
              aria-label="Refresh stats"
              className="dp-icon-btn"
              disabled={isRefreshing}
              onClick={refreshNow}
              title="Refresh"
              type="button"
            >
              <RefreshCw size={13} className={isRefreshing ? "dp-spin" : undefined} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </header>

      {(ghError || lcError) ? (
        <div className="dp-error-strip" role="status">
          <AlertTriangle size={12} aria-hidden="true" />
          <span>{[ghError ? `GitHub: ${ghError}` : null, lcError ? `LeetCode: ${lcError}` : null].filter(Boolean).join(" · ")}</span>
        </div>
      ) : null}

      {settings.showStats && hasAnyConfigured ? (
        <div className={`dp-stats-grid${wantGitHub && wantLeetCode ? " is-both" : ""}`}>
          {wantGitHub ? (
            <div className="dp-stat-card dp-card-gh">
              <div className="dp-card-head">
                <span className="dp-platform-tag gh">
                  <GitHubIcon />
                  GitHub
                </span>
                {ghStats ? (
                  <span className="dp-streak-pill">
                    <Flame size={11} aria-hidden="true" />
                    {ghStats.currentStreak}d
                  </span>
                ) : null}
              </div>
              <div className="dp-kpi-row">
                <div className="dp-kpi">
                  <strong>{ghStats ? formatCompactNumber(ghStats.totalContributions) : "—"}</strong>
                  <span>Last year</span>
                </div>
                <div className="dp-kpi">
                  <strong>{ghStats ? `${ghStats.longestStreak}d` : "—"}</strong>
                  <span>Longest</span>
                </div>
                <div className="dp-kpi dp-kpi-extra">
                  <strong>{ghStats ? formatCompactNumber(ghStats.publicRepos) : "—"}</strong>
                  <span>Repos</span>
                </div>
                <div className="dp-kpi dp-kpi-extra">
                  <strong>{ghStats ? formatCompactNumber(ghStats.followers) : "—"}</strong>
                  <span>
                    <Users size={10} aria-hidden="true" />
                    Followers
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          {wantLeetCode ? (
            <div className="dp-stat-card dp-card-lc">
              <div className="dp-card-head">
                <span className="dp-platform-tag lc">
                  <Code2 size={12} aria-hidden="true" />
                  LeetCode
                </span>
                {lcStats ? (
                  <span className="dp-streak-pill lc">
                    <Trophy size={11} aria-hidden="true" />
                    {lcStats.ranking ? `#${formatCompactNumber(lcStats.ranking)}` : `${lcStats.currentStreak}d`}
                  </span>
                ) : null}
              </div>
              <div className="dp-kpi-row">
                <div className="dp-kpi">
                  <strong>{lcStats ? formatCompactNumber(lcStats.totalSolved) : "—"}</strong>
                  <span>Solved</span>
                </div>
                <div className="dp-kpi">
                  <strong>{lcStats ? `${lcStats.currentStreak}d` : "—"}</strong>
                  <span>Streak</span>
                </div>
                {lcStats?.acceptanceRate !== undefined ? (
                  <div className="dp-kpi dp-kpi-extra">
                    <strong>{`${Math.round(lcStats.acceptanceRate)}%`}</strong>
                    <span>Accept</span>
                  </div>
                ) : null}
              </div>
              {settings.showDifficultyBars && lcStats ? (
                <div className="dp-diff-bars" aria-label={`Easy ${lcStats.easySolved}, Medium ${lcStats.mediumSolved}, Hard ${lcStats.hardSolved}`}>
                  <span className="dp-diff-item easy">
                    <span className="dp-diff-label">E <b>{lcStats.easySolved}</b></span>
                    <i><em style={{ width: `${easyPct}%` }} /></i>
                  </span>
                  <span className="dp-diff-item med">
                    <span className="dp-diff-label">M <b>{lcStats.mediumSolved}</b></span>
                    <i><em style={{ width: `${medPct}%` }} /></i>
                  </span>
                  <span className="dp-diff-item hard">
                    <span className="dp-diff-label">H <b>{lcStats.hardSolved}</b></span>
                    <i><em style={{ width: `${hardPct}%` }} /></i>
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="dp-heatmap-stage">
        {snakeContributions.length > 0 ? (
          <SnakeCanvas
            contributions={snakeContributions}
            onTogglePlay={() => setSnakePlaying((p) => !p)}
            playing={snakePlaying}
            resolvedAutoPalette={autoPalette}
            fpsMode={settings.snakeFps ?? "auto"}
            showSnake={settings.showSnake}
            speed={settings.snakeSpeed}
            theme={settings.snakeTheme}
          />
        ) : (
          <div className="dp-heatmap-loading">
            {isRefreshing ? "Loading contribution grid..." : "No contribution data yet."}
          </div>
        )}
      </div>
    </section>
  );
}

function DevPulseSettingsPanel({
  settings,
  updateSettings
}: {
  settings: DevPulseSettings;
  updateSettings: (patch: Partial<DevPulseSettings>) => void;
}) {
  const [ghDraft, setGhDraft] = useState(settings.githubUsername);
  const [lcDraft, setLcDraft] = useState(settings.leetcodeUsername);

  useEffect(() => {
    setGhDraft(settings.githubUsername);
  }, [settings.githubUsername]);

  useEffect(() => {
    setLcDraft(settings.leetcodeUsername);
  }, [settings.leetcodeUsername]);

  function saveUsernames(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    updateSettings({
      githubUsername: ghDraft.trim(),
      leetcodeUsername: lcDraft.trim()
    });
  }

  return (
    <div className="settings-panel dp-settings">
      <div className="dp-settings-group">
        <strong className="dp-settings-heading">Platforms</strong>
        <label>
          <span>Display mode</span>
          <select
            value={settings.platformMode}
            onChange={(e) => updateSettings({ platformMode: e.target.value as PlatformMode })}
          >
            <option value="both">Both GitHub & LeetCode</option>
            <option value="github">GitHub only</option>
            <option value="leetcode">LeetCode only</option>
          </select>
        </label>

        <form className="dp-user-form" onSubmit={saveUsernames}>
          {settings.platformMode !== "leetcode" ? (
            <label>
              <span>GitHub username</span>
              <input
                onChange={(e) => setGhDraft(e.target.value)}
                placeholder="e.g. torvalds"
                spellCheck={false}
                type="text"
                value={ghDraft}
              />
            </label>
          ) : null}
          {settings.platformMode !== "github" ? (
            <label>
              <span>LeetCode username</span>
              <input
                onChange={(e) => setLcDraft(e.target.value)}
                placeholder="e.g. lee215"
                spellCheck={false}
                type="text"
                value={lcDraft}
              />
            </label>
          ) : null}
          <button className="dp-save-btn" onClick={() => saveUsernames()} type="button">
            Apply usernames
          </button>
        </form>
      </div>

      <div className="dp-settings-group">
        <strong className="dp-settings-heading">Snake animation</strong>
        <label className="context-toggle-row">
          <span>Enable snake</span>
          <input
            checked={settings.showSnake}
            onChange={(e) => updateSettings({ showSnake: e.target.checked })}
            type="checkbox"
          />
        </label>
        {settings.platformMode === "both" ? (
          <label>
            <span>Snake grid source</span>
            <select
              value={settings.snakeSource}
              onChange={(e) => updateSettings({ snakeSource: e.target.value as SnakeSource })}
            >
              <option value="combined">Combined (GitHub + LeetCode)</option>
              <option value="github">GitHub only</option>
              <option value="leetcode">LeetCode only</option>
            </select>
          </label>
        ) : null}
        <label>
          <span>Snake speed</span>
          <select
            value={settings.snakeSpeed}
            onChange={(e) => updateSettings({ snakeSpeed: e.target.value as SnakeSpeed })}
          >
            <option value="slow">Slow</option>
            <option value="normal">Normal</option>
            <option value="fast">Fast</option>
          </select>
        </label>
        <label>
          <span>Frame rate (power)</span>
          <select
            value={settings.snakeFps ?? "auto"}
            onChange={(e) => updateSettings({ snakeFps: e.target.value as SnakeFpsMode })}
          >
            <option value="auto">Balanced (24 FPS)</option>
            <option value="30">30 FPS (smooth)</option>
            <option value="15">15 FPS (battery saver)</option>
          </select>
        </label>
        <label>
          <span>Grid palette</span>
          <select
            value={settings.snakeTheme}
            onChange={(e) => updateSettings({ snakeTheme: e.target.value as SnakeTheme })}
          >
            <option value="auto">Auto (match platform)</option>
            <option value="emerald">Emerald (GitHub classic)</option>
            <option value="amber">Amber (LeetCode gold)</option>
            <option value="ocean">Ocean blue</option>
            <option value="violet">Violet & teal</option>
          </select>
        </label>
        <label className="context-toggle-row">
          <span>Show demo grid when empty</span>
          <input
            checked={settings.showDemoWhenEmpty}
            onChange={(e) => updateSettings({ showDemoWhenEmpty: e.target.checked })}
            type="checkbox"
          />
        </label>
      </div>

      <div className="dp-settings-group">
        <strong className="dp-settings-heading">Stats & refresh</strong>
        <label className="context-toggle-row">
          <span>Show stats cards</span>
          <input
            checked={settings.showStats}
            onChange={(e) => updateSettings({ showStats: e.target.checked })}
            type="checkbox"
          />
        </label>
        {settings.platformMode !== "github" ? (
          <label className="context-toggle-row">
            <span>Show Easy / Medium / Hard bars</span>
            <input
              checked={settings.showDifficultyBars}
              onChange={(e) => updateSettings({ showDifficultyBars: e.target.checked })}
              type="checkbox"
            />
          </label>
        ) : null}
        <label className="context-range-row">
          <span>Refresh interval</span>
          <output>{settings.refreshMinutes} min</output>
          <input
            max={240}
            min={15}
            step={15}
            type="range"
            value={settings.refreshMinutes}
            onChange={(e) => updateSettings({ refreshMinutes: Number(e.target.value) })}
          />
        </label>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WidgetShell defaults={defaultSettings}>
      {({ settings, updateSettings, mode, client, ready, storageSnapshot }) =>
        mode === "settings" ? (
          <DevPulseSettingsPanel settings={settings} updateSettings={updateSettings} />
        ) : (
          <DevPulseWidget
            client={client}
            ready={ready}
            settings={settings}
            storageSnapshot={storageSnapshot}
            updateSettings={updateSettings}
          />
        )
      }
    </WidgetShell>
  </StrictMode>
);
