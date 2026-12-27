import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Bell,
  CloudLightning,
  CloudRain,
  Flame,
  Pause,
  Play,
  Radio,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Waves
} from "lucide-react";
import "../../shared/base.css";
import "./pomodoro-widget.css";
import { WidgetShell, type SnapTabClient } from "../../shared/WidgetShell";
import { AMBIENT_SOUND_IDS, AmbientAudioEngine, type AmbientSoundId, type AmbientSoundStatus } from "./audioEngine";

type TimerPhase = "focus" | "shortBreak" | "longBreak";
type RadioStationId =
  | "codeRadio"
  | "lofiJapanese"
  | "lofiStudying"
  | "lofiBox"
  | "jazzBox"
  | "chillhop"
  | "custom";

type PomodoroSettings = {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
  playChime: boolean;
  syncAudioWithTimer: boolean;
  showPhaseTabs: boolean;
  showSoundBar: boolean;
  rainVolume: number;
  thunderVolume: number;
  wavesVolume: number;
  fireVolume: number;
  radioStationId: RadioStationId;
  customRadioUrl: string;
  radioVolume: number;
};

type PersistedTimerState = {
  phase: TimerPhase;
  remainingMs: number;
  isRunning: boolean;
  endsAt: number | null;
  completedSessions: number;
  todayCount: number;
  todayKey: string;
};

type PersistedAudioState = {
  rain: boolean;
  thunder: boolean;
  waves: boolean;
  fire: boolean;
  radio: boolean;
};

const STORAGE_TIMER_KEY = "pomodoro:timer";
const STORAGE_AUDIO_KEY = "pomodoro:audio";

const RADIO_STATIONS: Array<{ id: RadioStationId; name: string; subtitle: string; url: string }> = [
  {
    id: "codeRadio",
    name: "Code Radio",
    subtitle: "freeCodeCamp 24/7 coding & focus beats",
    url: "https://coderadio-admin-v2.freecodecamp.org/listen/coderadio/radio.mp3"
  },
  {
    id: "lofiJapanese",
    name: "Lofi Japanese",
    subtitle: "Calm Japanese lofi beats",
    url: "https://radio.loficafe.net/listen/japanese-lofi/radio.mp3"
  },
  {
    id: "lofiStudying",
    name: "Lofi Studying",
    subtitle: "Soft instrumental study radio",
    url: "https://radio.loficafe.net/listen/studying/radio.mp3"
  },
  {
    id: "lofiBox",
    name: "Lofi Box",
    subtitle: "Smooth chill lofi stream",
    url: "https://boxradio-edge-00.streamafrica.net/lofi"
  },
  {
    id: "jazzBox",
    name: "Jazz Box",
    subtitle: "Warm smooth jazz for focus",
    url: "https://boxradio-edge-01.streamafrica.net/jazz"
  },
  {
    id: "chillhop",
    name: "FluxFM ChillHop",
    subtitle: "24/7 lofi beats & jazzhop",
    url: "https://channels.fluxfm.de/chillhop/externalembedflxhp/stream.mp3"
  },
  {
    id: "custom",
    name: "Custom stream",
    subtitle: "Any HTTPS MP3 / AAC / OGG URL",
    url: ""
  }
];

const AMBIENT_SOUNDS: Array<{
  id: AmbientSoundId;
  label: string;
  settingsLabel: string;
  icon: typeof CloudRain;
  volumeKey: "rainVolume" | "thunderVolume" | "wavesVolume" | "fireVolume";
}> = [
  { id: "rain", label: "Rain", settingsLabel: "Rain volume", icon: CloudRain, volumeKey: "rainVolume" },
  { id: "thunder", label: "Thunder", settingsLabel: "Thunder volume", icon: CloudLightning, volumeKey: "thunderVolume" },
  { id: "waves", label: "Waves", settingsLabel: "Waves volume", icon: Waves, volumeKey: "wavesVolume" },
  { id: "fire", label: "Fire", settingsLabel: "Fire volume", icon: Flame, volumeKey: "fireVolume" }
];

const PHASE_LABELS: Record<TimerPhase, string> = {
  focus: "Focus",
  shortBreak: "Short",
  longBreak: "Long"
};

const PHASE_TITLES: Record<TimerPhase, string> = {
  focus: "Focus session",
  shortBreak: "Short break",
  longBreak: "Long break"
};

const defaultSettings: PomodoroSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsBeforeLongBreak: 4,
  autoStartBreaks: false,
  autoStartFocus: false,
  playChime: true,
  syncAudioWithTimer: false,
  showPhaseTabs: true,
  showSoundBar: true,
  rainVolume: 50,
  thunderVolume: 40,
  wavesVolume: 45,
  fireVolume: 40,
  radioStationId: "codeRadio",
  customRadioUrl: "",
  radioVolume: 40
};

function getTodayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function getPhaseDurationMs(phase: TimerPhase, settings: PomodoroSettings): number {
  const minutes =
    phase === "focus"
      ? settings.focusMinutes
      : phase === "shortBreak"
        ? settings.shortBreakMinutes
        : settings.longBreakMinutes;
  return Math.max(1, Math.round(minutes)) * 60_000;
}

function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function getSafeStreamUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function getActiveStation(settings: PomodoroSettings): { name: string; url: string | null } {
  if (settings.radioStationId === "custom") {
    return { name: "Custom radio", url: getSafeStreamUrl(settings.customRadioUrl) };
  }
  const station = RADIO_STATIONS.find((s) => s.id === settings.radioStationId) ?? RADIO_STATIONS[0];
  return { name: station.name, url: station.url };
}

function readInitialTimer(snapshot: Record<string, unknown>, settings: PomodoroSettings): PersistedTimerState {
  const todayKey = getTodayKey();
  const raw = snapshot[STORAGE_TIMER_KEY] as Partial<PersistedTimerState> | undefined;
  const fallback: PersistedTimerState = {
    phase: "focus",
    remainingMs: getPhaseDurationMs("focus", settings),
    isRunning: false,
    endsAt: null,
    completedSessions: 0,
    todayCount: 0,
    todayKey
  };
  if (!raw || typeof raw !== "object") return fallback;

  const phase: TimerPhase =
    raw.phase === "focus" || raw.phase === "shortBreak" || raw.phase === "longBreak" ? raw.phase : "focus";
  const todayCount = raw.todayKey === todayKey && typeof raw.todayCount === "number" ? raw.todayCount : 0;
  const completedSessions =
    typeof raw.completedSessions === "number" && Number.isFinite(raw.completedSessions) ? raw.completedSessions : 0;

  if (raw.isRunning && typeof raw.endsAt === "number" && Number.isFinite(raw.endsAt)) {
    const left = Math.max(0, raw.endsAt - Date.now());
    return {
      phase,
      remainingMs: left,
      isRunning: left > 0,
      endsAt: left > 0 ? raw.endsAt : null,
      completedSessions,
      todayCount,
      todayKey
    };
  }

  return {
    phase,
    remainingMs:
      typeof raw.remainingMs === "number" && Number.isFinite(raw.remainingMs) && raw.remainingMs >= 0
        ? raw.remainingMs
        : getPhaseDurationMs(phase, settings),
    isRunning: false,
    endsAt: null,
    completedSessions,
    todayCount,
    todayKey
  };
}

function readInitialAudio(snapshot: Record<string, unknown>): PersistedAudioState {
  const raw = snapshot[STORAGE_AUDIO_KEY] as Partial<PersistedAudioState> | undefined;
  return {
    rain: Boolean(raw?.rain),
    thunder: Boolean(raw?.thunder),
    waves: Boolean(raw?.waves),
    fire: Boolean(raw?.fire),
    radio: Boolean(raw?.radio)
  };
}

const DIAL_SIZE = 220;
const DIAL_CENTER = DIAL_SIZE / 2;
const DIAL_RADIUS = 88;
const DIAL_CIRCUMFERENCE = 2 * Math.PI * DIAL_RADIUS;
const TICK_COUNT = 60;

const TICK_MARKS = Array.from({ length: TICK_COUNT }, (_, index) => {
  const angle = (index / TICK_COUNT) * Math.PI * 2 - Math.PI / 2;
  const isMajor = index % 5 === 0;
  const inner = isMajor ? 99 : 102;
  const outer = 107;
  return {
    index,
    isMajor,
    x1: DIAL_CENTER + Math.cos(angle) * inner,
    y1: DIAL_CENTER + Math.sin(angle) * inner,
    x2: DIAL_CENTER + Math.cos(angle) * outer,
    y2: DIAL_CENTER + Math.sin(angle) * outer
  };
});

function PomodoroWidget({
  client,
  settings,
  updateSettings,
  ready,
  storageSnapshot
}: {
  client: SnapTabClient;
  settings: PomodoroSettings;
  updateSettings: (patch: Partial<PomodoroSettings>) => void;
  ready: boolean;
  storageSnapshot: Record<string, unknown>;
}) {
  const [timer, setTimer] = useState<PersistedTimerState>(() => readInitialTimer({}, settings));
  const [audio, setAudio] = useState<PersistedAudioState>({
    rain: false,
    thunder: false,
    waves: false,
    fire: false,
    radio: false
  });
  const [userUnlockedAudio, setUserUnlockedAudio] = useState(false);
  const [pausedByOtherTab, setPausedByOtherTab] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [showMixer, setShowMixer] = useState(false);
  const [radioState, setRadioState] = useState<"idle" | "loading" | "playing" | "error">("idle");
  const [radioError, setRadioError] = useState<string | null>(null);
  const [ambientStatuses, setAmbientStatuses] = useState<Record<AmbientSoundId, AmbientSoundStatus>>({
    rain: "idle",
    thunder: "idle",
    waves: "idle",
    fire: "idle"
  });
  const [justCompleted, setJustCompleted] = useState(false);

  const hydratedRef = useRef(false);
  const engineRef = useRef<AmbientAudioEngine | null>(null);
  const radioRef = useRef<HTMLAudioElement | null>(null);
  const prevDurationsRef = useRef({
    focus: getPhaseDurationMs("focus", settings),
    shortBreak: getPhaseDurationMs("shortBreak", settings),
    longBreak: getPhaseDurationMs("longBreak", settings)
  });

  // Single-active-tab handoff: pause smoothly when another New Tab claims audio.
  useEffect(() => {
    const onVisibility = () => {
      document.body.classList.toggle("is-tab-hidden", document.hidden);
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const unsub = client.onAudioPause(() => {
      setPausedByOtherTab(true);
      setUserUnlockedAudio(false);
      radioRef.current?.pause();
      if (engineRef.current) {
        void engineRef.current.syncMix(
          { rain: false, thunder: false, waves: false, fire: false },
          { rain: 0, thunder: 0, waves: 0, fire: 0 },
          true
        );
      }
    });
    return () => {
      unsub();
    };
  }, [client]);

  function claimPlayback() {
    setPausedByOtherTab(false);
    setUserUnlockedAudio(true);
    client.claimAudio();
  }

  useEffect(() => {
    const engine = new AmbientAudioEngine((nextStatuses) => setAmbientStatuses(nextStatuses));
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
      if (radioRef.current) {
        radioRef.current.pause();
        radioRef.current.src = "";
      }
    };
  }, []);

  useEffect(() => {
    if (!ready || hydratedRef.current) return;
    hydratedRef.current = true;
    const restoredTimer = readInitialTimer(storageSnapshot, settings);
    const restoredAudio = readInitialAudio(storageSnapshot);
    setTimer(restoredTimer);
    setAudio(restoredAudio);
    prevDurationsRef.current = {
      focus: getPhaseDurationMs("focus", settings),
      shortBreak: getPhaseDurationMs("shortBreak", settings),
      longBreak: getPhaseDurationMs("longBreak", settings)
    };
  }, [ready, storageSnapshot, settings]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    const nextDurations = {
      focus: getPhaseDurationMs("focus", settings),
      shortBreak: getPhaseDurationMs("shortBreak", settings),
      longBreak: getPhaseDurationMs("longBreak", settings)
    };
    const prevDuration = prevDurationsRef.current[timer.phase];
    const nextDuration = nextDurations[timer.phase];
    prevDurationsRef.current = nextDurations;

    if (!timer.isRunning && Math.abs(timer.remainingMs - prevDuration) < 1000 && prevDuration !== nextDuration) {
      const nextState: PersistedTimerState = { ...timer, remainingMs: nextDuration, endsAt: null };
      setTimer(nextState);
      void client.storage.set(STORAGE_TIMER_KEY, nextState).catch(() => {});
    }
  }, [settings.focusMinutes, settings.shortBreakMinutes, settings.longBreakMinutes, timer.phase, timer.isRunning]);

  function persistTimer(next: PersistedTimerState) {
    setTimer(next);
    void client.storage.set(STORAGE_TIMER_KEY, next).catch(() => {});
  }

  function advancePhase(current: PersistedTimerState, autoStartAllowed: boolean) {
    const todayKey = getTodayKey();
    const sameDay = current.todayKey === todayKey;
    const cycleSize = Math.max(2, settings.sessionsBeforeLongBreak);

    let nextPhase: TimerPhase;
    let completedSessions = current.completedSessions;
    let todayCount = sameDay ? current.todayCount : 0;

    if (current.phase === "focus") {
      completedSessions += 1;
      todayCount += 1;
      nextPhase = completedSessions % cycleSize === 0 ? "longBreak" : "shortBreak";
    } else {
      nextPhase = "focus";
    }

    const duration = getPhaseDurationMs(nextPhase, settings);
    const shouldAutoStart =
      autoStartAllowed && (nextPhase === "focus" ? settings.autoStartFocus : settings.autoStartBreaks);

    persistTimer({
      phase: nextPhase,
      remainingMs: duration,
      isRunning: shouldAutoStart,
      endsAt: shouldAutoStart ? Date.now() + duration : null,
      completedSessions,
      todayCount,
      todayKey
    });
  }

  useEffect(() => {
    if (!timer.isRunning || !timer.endsAt) return;

    const tick = () => {
      const left = Math.max(0, timer.endsAt! - Date.now());
      if (left <= 0) {
        // Only chime in the tab that owns audio to prevent duplicate chimes across open tabs.
        if (settings.playChime && userUnlockedAudio && !pausedByOtherTab) {
          void engineRef.current?.playChime();
        }
        setJustCompleted(true);
        setTimeout(() => setJustCompleted(false), 1200);
        advancePhase(timer, true);
        return;
      }
      setTimer((curr) => (curr.isRunning ? { ...curr, remainingMs: left } : curr));
    };

    tick();
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [timer.isRunning, timer.endsAt, timer.phase, timer.completedSessions, timer.todayCount, userUnlockedAudio, pausedByOtherTab, settings.playChime, settings.autoStartBreaks, settings.autoStartFocus, settings.sessionsBeforeLongBreak, settings.focusMinutes, settings.shortBreakMinutes, settings.longBreakMinutes]);

  const audioPausedByTimer = settings.syncAudioWithTimer && !timer.isRunning;
  useEffect(() => {
    if (!userUnlockedAudio || !engineRef.current) return;
    void engineRef.current.syncMix(
      { rain: audio.rain, thunder: audio.thunder, waves: audio.waves, fire: audio.fire },
      {
        rain: settings.rainVolume,
        thunder: settings.thunderVolume,
        waves: settings.wavesVolume,
        fire: settings.fireVolume
      },
      isMuted || audioPausedByTimer
    );
  }, [
    userUnlockedAudio,
    audio.rain,
    audio.thunder,
    audio.waves,
    audio.fire,
    settings.rainVolume,
    settings.thunderVolume,
    settings.wavesVolume,
    settings.fireVolume,
    isMuted,
    audioPausedByTimer
  ]);

  const station = useMemo(() => getActiveStation(settings), [settings.radioStationId, settings.customRadioUrl]);

  useEffect(() => {
    const el = radioRef.current;
    if (!el) return;
    el.volume = isMuted ? 0 : Math.min(1, Math.max(0, settings.radioVolume / 100));
  }, [settings.radioVolume, isMuted]);

  useEffect(() => {
    const el = radioRef.current;
    if (!el) return;

    const shouldPlay = userUnlockedAudio && audio.radio && !isMuted && !audioPausedByTimer;
    if (!shouldPlay) {
      el.pause();
      if (!audio.radio) {
        setRadioState("idle");
        setRadioError(null);
      }
      return;
    }

    if (!station.url) {
      el.pause();
      setRadioState("error");
      setRadioError("Enter a valid stream URL in settings.");
      return;
    }

    if (el.src !== station.url) {
      el.src = station.url;
    }
    setRadioState("loading");
    setRadioError(null);
    el.play()
      .then(() => {
        setRadioState("playing");
        setRadioError(null);
      })
      .catch(() => {
        setRadioState("error");
        setRadioError("Stream unavailable. Click radio to retry.");
      });
  }, [userUnlockedAudio, audio.radio, isMuted, audioPausedByTimer, station.url]);

  function toggleRun() {
    if (timer.isRunning) {
      const remaining = timer.endsAt ? Math.max(0, timer.endsAt - Date.now()) : timer.remainingMs;
      persistTimer({ ...timer, isRunning: false, remainingMs: remaining, endsAt: null });
    } else {
      claimPlayback();
      const startMs = timer.remainingMs > 0 ? timer.remainingMs : getPhaseDurationMs(timer.phase, settings);
      persistTimer({ ...timer, isRunning: true, remainingMs: startMs, endsAt: Date.now() + startMs });
    }
  }

  function resetTimer() {
    const duration = getPhaseDurationMs(timer.phase, settings);
    persistTimer({ ...timer, isRunning: false, remainingMs: duration, endsAt: null });
  }

  function switchPhase(phase: TimerPhase) {
    const duration = getPhaseDurationMs(phase, settings);
    persistTimer({ ...timer, phase, isRunning: false, remainingMs: duration, endsAt: null });
  }

  function skipPhase() {
    advancePhase(timer, false);
  }

  function toggleSound(id: AmbientSoundId | "radio") {
    claimPlayback();
    setIsMuted(false);
    setAudio((curr) => {
      const next = { ...curr, [id]: !curr[id] };
      void client.storage.set(STORAGE_AUDIO_KEY, next).catch(() => {});
      return next;
    });
  }

  function retryRadio() {
    claimPlayback();
    setIsMuted(false);
    const el = radioRef.current;
    if (!el || !station.url) return;
    el.src = station.url;
    setRadioState("loading");
    setRadioError(null);
    el.play()
      .then(() => {
        setRadioState("playing");
        setRadioError(null);
      })
      .catch(() => {
        setRadioState("error");
        setRadioError("Stream unavailable.");
      });
  }

  const totalMs = getPhaseDurationMs(timer.phase, settings);
  const progress = totalMs > 0 ? Math.min(1, Math.max(0, 1 - timer.remainingMs / totalMs)) : 0;
  const dashOffset = DIAL_CIRCUMFERENCE * (1 - progress);
  const tipAngle = progress * Math.PI * 2 - Math.PI / 2;
  const tipX = DIAL_CENTER + Math.cos(tipAngle) * DIAL_RADIUS;
  const tipY = DIAL_CENTER + Math.sin(tipAngle) * DIAL_RADIUS;

  const cycleSize = Math.max(2, settings.sessionsBeforeLongBreak);
  const filledDots = timer.completedSessions % cycleSize;
  const activeSoundCount = [...AMBIENT_SOUND_IDS.map((id) => audio[id]), audio.radio].filter(Boolean).length;
  const audioLive = userUnlockedAudio && !isMuted && !audioPausedByTimer && activeSoundCount > 0;
  const loadingAmbients = AMBIENT_SOUNDS.filter((s) => audio[s.id] && ambientStatuses[s.id] === "loading");
  const failedAmbients = AMBIENT_SOUNDS.filter((s) => audio[s.id] && ambientStatuses[s.id] === "error");
  const activeLabels = [
    ...AMBIENT_SOUNDS.filter((s) => audio[s.id] && ambientStatuses[s.id] === "playing").map((s) => s.label),
    ...(audio.radio && radioState === "playing" ? [station.name] : [])
  ];

  if (!ready) {
    return <section className="pomo-widget widget-surface" aria-hidden="true" />;
  }

  return (
    <section
      className={`pomo-widget widget-surface pomo-phase-${timer.phase}${timer.isRunning ? " is-running" : ""}${justCompleted ? " is-complete" : ""}`}
      aria-label={`Pomodoro timer: ${PHASE_TITLES[timer.phase]}`}
    >
      <audio
        aria-hidden="true"
        preload="none"
        ref={radioRef}
        onError={() => {
          if (audio.radio && userUnlockedAudio) {
            setRadioState("error");
            setRadioError("Stream offline.");
          }
        }}
        onPlaying={() => {
          setRadioState("playing");
          setRadioError(null);
        }}
        onWaiting={() => {
          if (audio.radio && userUnlockedAudio && !isMuted && !audioPausedByTimer) {
            setRadioState("loading");
          }
        }}
      />

      {settings.showPhaseTabs ? (
        <nav className="pomo-phase-tabs" aria-label="Timer mode">
          {(["focus", "shortBreak", "longBreak"] as TimerPhase[]).map((phase) => (
            <button
              aria-pressed={timer.phase === phase}
              className={`pomo-phase-tab${timer.phase === phase ? " active" : ""}`}
              key={phase}
              onClick={() => switchPhase(phase)}
              type="button"
            >
              {PHASE_LABELS[phase]}
            </button>
          ))}
        </nav>
      ) : null}

      {/* Self-contained clock container so controls and audio bar never overlap the dial on resize */}
      <div className="pomo-clock-container">
        <div className="pomo-clock-box">
          <svg
            aria-hidden="true"
            className="pomo-dial-svg"
            viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
          >
            <g className="pomo-ticks">
              {TICK_MARKS.map((tick) => (
                <line
                  className={tick.isMajor ? "major" : "minor"}
                  key={tick.index}
                  x1={tick.x1}
                  x2={tick.x2}
                  y1={tick.y1}
                  y2={tick.y2}
                />
              ))}
            </g>
            <circle className="pomo-ring-track" cx={DIAL_CENTER} cy={DIAL_CENTER} r={DIAL_RADIUS} />
            <circle
              className="pomo-ring-progress"
              cx={DIAL_CENTER}
              cy={DIAL_CENTER}
              r={DIAL_RADIUS}
              strokeDasharray={DIAL_CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${DIAL_CENTER} ${DIAL_CENTER})`}
            />
            {progress > 0.002 ? <circle className="pomo-ring-tip" cx={tipX} cy={tipY} r={5} /> : null}
          </svg>

          <div className="pomo-dial-center">
            <span className="pomo-phase-caption">
              <span className="pomo-status-dot" aria-hidden="true" />
              {PHASE_TITLES[timer.phase]}
            </span>
            <strong className="pomo-time" aria-live="off">
              {formatClock(timer.remainingMs)}
            </strong>
            <div className="pomo-cycle-row" aria-label={`${filledDots} of ${cycleSize} focus sessions before long break`}>
              <span className="pomo-dots">
                {Array.from({ length: cycleSize }, (_, i) => (
                  <i
                    className={`pomo-dot${i < filledDots || (filledDots === 0 && timer.phase === "longBreak") ? " filled" : ""}`}
                    key={i}
                  />
                ))}
              </span>
              {timer.todayCount > 0 ? <span className="pomo-today">{timer.todayCount} today</span> : null}
            </div>
          </div>
        </div>
      </div>

      <div className="pomo-controls" role="group" aria-label="Timer controls">
        <button aria-label="Reset timer" className="pomo-icon-btn" onClick={resetTimer} type="button">
          <RotateCcw aria-hidden="true" />
        </button>
        <button
          aria-label={timer.isRunning ? "Pause timer" : "Start timer"}
          className="pomo-play-btn"
          onClick={toggleRun}
          type="button"
        >
          {timer.isRunning ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" className="pomo-play-icon" />}
        </button>
        <button aria-label="Skip to next phase" className="pomo-icon-btn" onClick={skipPhase} type="button">
          <SkipForward aria-hidden="true" />
        </button>
      </div>

      {settings.showSoundBar ? (
        <div className="pomo-audio-dock">
          <div className="pomo-sound-bar" role="group" aria-label="Ambient sounds and lofi radio">
            {AMBIENT_SOUNDS.map((sound) => {
              const Icon = sound.icon;
              const isOn = audio[sound.id];
              return (
                <button
                  aria-label={`Toggle ${sound.label} sound`}
                  aria-pressed={isOn}
                  className={`pomo-sound-btn${isOn ? " active" : ""}${isOn && audioLive ? " playing" : ""}`}
                  key={sound.id}
                  onClick={() => toggleSound(sound.id)}
                  title={sound.label}
                  type="button"
                >
                  <Icon aria-hidden="true" />
                  <span>{sound.label}</span>
                </button>
              );
            })}
            <button
              aria-label={`Toggle ${station.name}`}
              aria-pressed={audio.radio}
              className={`pomo-sound-btn pomo-radio-btn${audio.radio ? " active" : ""}${audio.radio && radioState === "playing" && !isMuted && !audioPausedByTimer ? " playing" : ""}`}
              onClick={() => toggleSound("radio")}
              title={station.name}
              type="button"
            >
              <Radio aria-hidden="true" />
              <span>Lofi</span>
            </button>
            <button
              aria-label={isMuted ? "Unmute audio" : "Mute audio"}
              aria-pressed={isMuted}
              className="pomo-mini-btn"
              onClick={() => {
                claimPlayback();
                setIsMuted((m) => !m);
              }}
              title={isMuted ? "Unmute" : "Mute"}
              type="button"
            >
              {isMuted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
            </button>
            <button
              aria-label="Toggle sound mixer"
              aria-pressed={showMixer}
              className={`pomo-mini-btn${showMixer ? " active" : ""}`}
              onClick={() => setShowMixer((open) => !open)}
              title="Sound mixer"
              type="button"
            >
              <SlidersHorizontal aria-hidden="true" />
            </button>
          </div>

          {failedAmbients.length > 0 ? (
            <div className="pomo-audio-note error" role="status">
              <span>Failed to load {failedAmbients.map((s) => s.label).join(", ")}.</span>
              <button
                onClick={() => {
                  claimPlayback();
                  failedAmbients.forEach((s) => engineRef.current?.retry(s.id));
                }}
                type="button"
              >
                Retry
              </button>
            </div>
          ) : audio.radio && radioError ? (
            <div className="pomo-audio-note error" role="status">
              <span>{radioError}</span>
              <button onClick={retryRadio} type="button">Retry</button>
            </div>
          ) : pausedByOtherTab && activeSoundCount > 0 ? (
            <div className="pomo-audio-note" role="status">
              <span>Playing in another tab. Click to take over.</span>
            </div>
          ) : !userUnlockedAudio && activeSoundCount > 0 ? (
            <div className="pomo-audio-note" role="status">
              <span>Click any sound or play to resume saved audio.</span>
            </div>
          ) : loadingAmbients.length > 0 ? (
            <div className="pomo-audio-note" role="status">
              <span>Loading {loadingAmbients.map((s) => s.label).join(", ")}...</span>
            </div>
          ) : audio.radio && userUnlockedAudio && radioState === "loading" ? (
            <div className="pomo-audio-note" role="status">
              <span>Connecting to {station.name}...</span>
            </div>
          ) : audioLive && activeLabels.length > 0 ? (
            <div className="pomo-eq-strip" aria-hidden="true">
              <span className="pomo-eq-bars"><i /><i /><i /><i /></span>
              <span className="pomo-eq-label">{activeLabels.join(" + ")}</span>
            </div>
          ) : null}

          {showMixer ? (
            <div className="pomo-mixer" aria-label="Volume mixer">
              {AMBIENT_SOUNDS.map((sound) => (
                <label className="pomo-mixer-row" key={sound.id}>
                  <span>{sound.label}</span>
                  <input
                    max={100}
                    min={0}
                    type="range"
                    value={Number(settings[sound.volumeKey])}
                    onChange={(e) => {
                      claimPlayback();
                      updateSettings({ [sound.volumeKey]: Number(e.target.value) } as Partial<PomodoroSettings>);
                    }}
                  />
                  <output>{Number(settings[sound.volumeKey])}%</output>
                </label>
              ))}
              <label className="pomo-mixer-row">
                <span>Lofi</span>
                <input
                  max={100}
                  min={0}
                  type="range"
                  value={settings.radioVolume}
                  onChange={(e) => {
                    claimPlayback();
                    updateSettings({ radioVolume: Number(e.target.value) });
                  }}
                />
                <output>{settings.radioVolume}%</output>
              </label>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function PomodoroSettingsPanel({
  settings,
  updateSettings
}: {
  settings: PomodoroSettings;
  updateSettings: (patch: Partial<PomodoroSettings>) => void;
}) {
  const chimeEngineRef = useRef<AmbientAudioEngine | null>(null);

  useEffect(() => {
    return () => {
      chimeEngineRef.current?.dispose();
      chimeEngineRef.current = null;
    };
  }, []);

  function testChime() {
    if (!chimeEngineRef.current) {
      chimeEngineRef.current = new AmbientAudioEngine();
    }
    void chimeEngineRef.current.playChime();
  }

  return (
    <div className="settings-panel pomo-settings">
      <div className="pomo-settings-group">
        <strong className="pomo-settings-heading">Timer intervals</strong>
        <label className="context-range-row">
          <span>Focus duration</span>
          <output>{settings.focusMinutes} min</output>
          <input
            max={120}
            min={1}
            type="range"
            value={settings.focusMinutes}
            onChange={(e) => updateSettings({ focusMinutes: Number(e.target.value) })}
          />
        </label>
        <label className="context-range-row">
          <span>Short break</span>
          <output>{settings.shortBreakMinutes} min</output>
          <input
            max={30}
            min={1}
            type="range"
            value={settings.shortBreakMinutes}
            onChange={(e) => updateSettings({ shortBreakMinutes: Number(e.target.value) })}
          />
        </label>
        <label className="context-range-row">
          <span>Long break</span>
          <output>{settings.longBreakMinutes} min</output>
          <input
            max={60}
            min={5}
            type="range"
            value={settings.longBreakMinutes}
            onChange={(e) => updateSettings({ longBreakMinutes: Number(e.target.value) })}
          />
        </label>
        <label className="context-range-row">
          <span>Focus sessions per cycle</span>
          <output>{settings.sessionsBeforeLongBreak}</output>
          <input
            max={8}
            min={2}
            type="range"
            value={settings.sessionsBeforeLongBreak}
            onChange={(e) => updateSettings({ sessionsBeforeLongBreak: Number(e.target.value) })}
          />
        </label>
      </div>

      <div className="pomo-settings-group">
        <strong className="pomo-settings-heading">Flow & display</strong>
        <label className="context-toggle-row">
          <span>Auto-start breaks</span>
          <input
            checked={settings.autoStartBreaks}
            onChange={(e) => updateSettings({ autoStartBreaks: e.target.checked })}
            type="checkbox"
          />
        </label>
        <label className="context-toggle-row">
          <span>Auto-start focus after break</span>
          <input
            checked={settings.autoStartFocus}
            onChange={(e) => updateSettings({ autoStartFocus: e.target.checked })}
            type="checkbox"
          />
        </label>
        <label className="context-toggle-row">
          <span>Completion chime</span>
          <input
            checked={settings.playChime}
            onChange={(e) => updateSettings({ playChime: e.target.checked })}
            type="checkbox"
          />
        </label>
        <button className="pomo-settings-btn" onClick={testChime} type="button">
          <Bell size={14} aria-hidden="true" />
          <span>Preview chime</span>
        </button>
        <label className="context-toggle-row">
          <span>Sync audio with timer play/pause</span>
          <input
            checked={settings.syncAudioWithTimer}
            onChange={(e) => updateSettings({ syncAudioWithTimer: e.target.checked })}
            type="checkbox"
          />
        </label>
        <label className="context-toggle-row">
          <span>Show phase switcher</span>
          <input
            checked={settings.showPhaseTabs}
            onChange={(e) => updateSettings({ showPhaseTabs: e.target.checked })}
            type="checkbox"
          />
        </label>
        <label className="context-toggle-row">
          <span>Show sound bar</span>
          <input
            checked={settings.showSoundBar}
            onChange={(e) => updateSettings({ showSoundBar: e.target.checked })}
            type="checkbox"
          />
        </label>
      </div>

      <div className="pomo-settings-group">
        <strong className="pomo-settings-heading">Ambient sound levels</strong>
        {AMBIENT_SOUNDS.map((sound) => (
          <label className="context-range-row" key={sound.id}>
            <span>{sound.settingsLabel}</span>
            <output>{settings[sound.volumeKey]}%</output>
            <input
              max={100}
              min={0}
              type="range"
              value={settings[sound.volumeKey]}
              onChange={(e) => updateSettings({ [sound.volumeKey]: Number(e.target.value) } as Partial<PomodoroSettings>)}
            />
          </label>
        ))}
      </div>

      <div className="pomo-settings-group">
        <strong className="pomo-settings-heading">Lofi music radio</strong>
        <label>
          <span>Station</span>
          <select
            value={settings.radioStationId}
            onChange={(e) => updateSettings({ radioStationId: e.target.value as RadioStationId })}
          >
            {RADIO_STATIONS.map((station) => (
              <option key={station.id} value={station.id}>
                {station.name} — {station.subtitle}
              </option>
            ))}
          </select>
        </label>
        {settings.radioStationId === "custom" ? (
          <label>
            <span>Custom stream URL</span>
            <input
              onChange={(e) => updateSettings({ customRadioUrl: e.target.value })}
              placeholder="https://example.com/stream.mp3"
              spellCheck={false}
              type="url"
              value={settings.customRadioUrl}
            />
          </label>
        ) : null}
        <label className="context-range-row">
          <span>Radio volume</span>
          <output>{settings.radioVolume}%</output>
          <input
            max={100}
            min={0}
            type="range"
            value={settings.radioVolume}
            onChange={(e) => updateSettings({ radioVolume: Number(e.target.value) })}
          />
        </label>
      </div>

      <div className="pomo-credits">
        <span>Audio via Freesound: Rain by DWOBoyle (CC BY 4.0) · Thunder by TRP (CC0) · Waves by SamsterBirdies (CC0) · Fire by inchadney (CC0)</span>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WidgetShell defaults={defaultSettings}>
      {({ settings, updateSettings, mode, client, ready, storageSnapshot }) =>
        mode === "settings" ? (
          <PomodoroSettingsPanel settings={settings} updateSettings={updateSettings} />
        ) : (
          <PomodoroWidget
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
