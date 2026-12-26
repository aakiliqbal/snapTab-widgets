/**
 * Sample-accurate looping Web Audio engine for real Freesound ambient recordings
 * (rain, thunder, waves, fire) plus a soft completion chime.
 *
 * Recordings are lazy-loaded only when toggled on, cached in memory as decoded
 * AudioBuffers for gapless looping, and smoothly faded on play/pause/volume changes.
 */

export type AmbientSoundId = "rain" | "thunder" | "waves" | "fire";

export const AMBIENT_SOUND_IDS: AmbientSoundId[] = ["rain", "thunder", "waves", "fire"];

export type AmbientSoundStatus = "idle" | "loading" | "playing" | "error";

export const AMBIENT_SOUND_URLS: Record<AmbientSoundId, string> = {
  rain: `${import.meta.env.BASE_URL}audio/pomodoro/rain.mp3?v=2`,
  thunder: `${import.meta.env.BASE_URL}audio/pomodoro/thunder.mp3`,
  waves: `${import.meta.env.BASE_URL}audio/pomodoro/waves.mp3`,
  fire: `${import.meta.env.BASE_URL}audio/pomodoro/fire.mp3`
};

type LoadedChannel = {
  source: AudioBufferSourceNode;
  gain: GainNode;
};

const FADE_TIME_CONSTANT = 0.08;

export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private buffers = new Map<AmbientSoundId, AudioBuffer>();
  private loading = new Map<AmbientSoundId, Promise<AudioBuffer>>();
  private channels = new Map<AmbientSoundId, LoadedChannel>();
  private desiredActive: Record<AmbientSoundId, boolean> = {
    rain: false,
    thunder: false,
    waves: false,
    fire: false
  };
  private desiredVolumes: Record<AmbientSoundId, number> = {
    rain: 50,
    thunder: 40,
    waves: 45,
    fire: 40
  };
  private muted = false;
  private disposed = false;
  private onStatusChange?: (statuses: Record<AmbientSoundId, AmbientSoundStatus>) => void;
  private statuses: Record<AmbientSoundId, AmbientSoundStatus> = {
    rain: "idle",
    thunder: "idle",
    waves: "idle",
    fire: "idle"
  };

  constructor(onStatusChange?: (statuses: Record<AmbientSoundId, AmbientSoundStatus>) => void) {
    this.onStatusChange = onStatusChange;
  }

  private setStatus(id: AmbientSoundId, status: AmbientSoundStatus) {
    if (this.statuses[id] === status) return;
    this.statuses = { ...this.statuses, [id]: status };
    this.onStatusChange?.(this.statuses);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  private loadBuffer(id: AmbientSoundId, ctx: AudioContext): Promise<AudioBuffer> {
    const cached = this.buffers.get(id);
    if (cached) return Promise.resolve(cached);

    const inflight = this.loading.get(id);
    if (inflight) return inflight;

    this.setStatus(id, "loading");
    const promise = fetch(AMBIENT_SOUND_URLS[id])
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Audio returned ${res.status}`);
        }
        return res.arrayBuffer();
      })
      .then((arrayBuffer) => ctx.decodeAudioData(arrayBuffer))
      .then((decoded) => {
        this.loading.delete(id);
        this.buffers.set(id, decoded);
        return decoded;
      })
      .catch((error) => {
        this.loading.delete(id);
        this.setStatus(id, "error");
        throw error;
      });

    this.loading.set(id, promise);
    return promise;
  }

  private ensurePlayingChannel(id: AmbientSoundId, ctx: AudioContext, buffer: AudioBuffer): LoadedChannel {
    const existing = this.channels.get(id);
    if (existing) return existing;

    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(ctx.destination);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start(0);

    const channel: LoadedChannel = { source, gain };
    this.channels.set(id, channel);
    return channel;
  }

  private applyGain(id: AmbientSoundId, ctx: AudioContext) {
    const channel = this.channels.get(id);
    if (!channel) return;

    const shouldPlay = !this.muted && this.desiredActive[id] && this.desiredVolumes[id] > 0;
    const target = shouldPlay ? Math.min(1, Math.max(0, this.desiredVolumes[id] / 100)) : 0;
    const now = ctx.currentTime;
    channel.gain.gain.cancelScheduledValues(now);
    channel.gain.gain.setTargetAtTime(target, now, FADE_TIME_CONSTANT);
    this.setStatus(id, shouldPlay ? "playing" : "idle");
  }

  async syncMix(
    active: Record<AmbientSoundId, boolean>,
    volumes: Record<AmbientSoundId, number>,
    muted = false
  ): Promise<void> {
    if (this.disposed) return;
    this.desiredActive = { ...active };
    this.desiredVolumes = { ...volumes };
    this.muted = muted;

    const anyActive = !muted && AMBIENT_SOUND_IDS.some((id) => active[id]);
    if (!anyActive && !this.ctx) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (anyActive && ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {
        // Browser may block autoplay before a user gesture.
      }
    }

    for (const id of AMBIENT_SOUND_IDS) {
      const shouldPlay = !muted && active[id] && volumes[id] > 0;
      if (!shouldPlay) {
        if (this.channels.has(id)) {
          this.applyGain(id, ctx);
        } else {
          this.setStatus(id, "idle");
        }
        continue;
      }

      const existingChannel = this.channels.get(id);
      if (existingChannel) {
        this.applyGain(id, ctx);
        continue;
      }

      void this.loadBuffer(id, ctx)
        .then((buffer) => {
          if (this.disposed) return;
          this.ensurePlayingChannel(id, ctx, buffer);
          this.applyGain(id, ctx);
        })
        .catch(() => {
          // Status already marked as "error".
        });
    }
  }

  retry(id: AmbientSoundId): void {
    const ctx = this.ensureContext();
    if (!ctx || this.disposed) return;
    this.loading.delete(id);
    void this.syncMix(this.desiredActive, this.desiredVolumes, this.muted);
  }

  async playChime(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx || this.disposed) return;

    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {
        return;
      }
    }

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);

      const overtone = ctx.createOscillator();
      overtone.type = "triangle";
      overtone.frequency.setValueAtTime(freq * 2, now + idx * 0.11);

      const env = ctx.createGain();
      const start = now + idx * 0.11;
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.095 / (idx + 1), start + 0.03);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 1.45);

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.value = 0.15;

      osc.connect(env);
      overtone.connect(overtoneGain);
      overtoneGain.connect(env);
      env.connect(ctx.destination);

      osc.start(start);
      overtone.start(start);
      osc.stop(start + 1.5);
      overtone.stop(start + 1.5);
    });
  }

  dispose(): void {
    this.disposed = true;
    this.channels.forEach(({ source, gain }) => {
      try {
        source.stop();
      } catch {
        // Already stopped
      }
      gain.disconnect();
    });
    this.channels.clear();
    this.loading.clear();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
