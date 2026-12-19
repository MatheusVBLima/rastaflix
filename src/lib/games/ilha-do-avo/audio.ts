import { createSeededRandom } from "./rng";
import { IslandScore } from "./score";
import { WEAPON_LIST } from "./content";

const SOUND_KEY = "rastaflix_survivors_audio";
const DEFAULT_VOLUME = { music: 0.54, effects: 0.76 };

export const SOUND_GROUPS = [
  { name: "Habilidades", sounds: WEAPON_LIST },
  { name: "Partida", sounds: [
    { id: "hit", name: "Impacto no inimigo" },
    { id: "kill", name: "Inimigo derrotado" },
    { id: "player_hit", name: "Dano recebido" },
    { id: "combo", name: "Combo" },
    { id: "xp", name: "Cristal de XP" },
    { id: "redbull", name: "Red Boy" },
    { id: "powerup", name: "Bônus e melhorias" },
    { id: "levelup", name: "Subida de nível" },
    { id: "revive", name: "Segunda chance" },
    { id: "gameover", name: "Fim de partida" },
  ] },
  { name: "Chefes", sounds: [
    { id: "boss_warn", name: "Chegada do chefe" },
    { id: "boss_charge", name: "Aviso de ataque" },
    { id: "boss_dash", name: "Investida" },
    { id: "boss_down", name: "Chefe ou horda derrotada" },
  ] },
] as const;

export type SoundCue = (typeof SOUND_GROUPS)[number]["sounds"][number]["id"];
export type AudioChannel = keyof typeof DEFAULT_VOLUME | SoundCue;
export type CueLevels = Readonly<Partial<Record<SoundCue, number>>>;

/**
 * Motor de SFX 100% procedural (Web Audio API) — zero DMCA, unlock no primeiro gesto,
 * controle de volume/mute, variação de pitch determinística e limite de vozes simultâneas.
 */
export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private effectsGain: GainNode | null = null;
  private muted = false;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private score: IslandScore | null = null;
  private menuScore: IslandScore | null = null;
  private noise: AudioBuffer | null = null;
  private levels = { ...DEFAULT_VOLUME };
  private cues: CueLevels = {};
  private readonly cueBuses = new Map<SoundCue, GainNode>();
  private readonly previousVolume = new Map<AudioChannel, number>();
  private readonly variation = createSeededRandom(2708);
  private activeVoices = 0;
  private readonly maxVoices = 16;
  private xpComboStep = 0;
  private lastXpTime = 0;
  private lastCueTime = new Map<SoundCue, number>();

  constructor(private readonly onStateChange: () => void) {
    try {
      const saved = JSON.parse(localStorage.getItem(SOUND_KEY) ?? "{}");
      this.muted = saved.muted === true;
      for (const key of ["music", "effects"] as const) {
        if (Number.isFinite(saved[key])) this.levels[key] = Math.max(0, Math.min(1, saved[key]));
      }
      const cues: Partial<Record<SoundCue, number>> = {};
      for (const group of SOUND_GROUPS) {
        for (const { id } of group.sounds) {
          const value = saved.cues?.[id];
          if (Number.isFinite(value)) cues[id] = Math.max(0, Math.min(1, value));
        }
      }
      this.cues = cues;
    } catch { /* O jogo também funciona sem armazenamento local. */ }
    if (new URLSearchParams(window.location.search).get("muted") === "1") this.muted = true;
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
    }
  }

  private readonly handleVisibilityChange = (): void => {
    if (!this.ctx) return;
    if (document.hidden) {
      this.menuScore?.setPlaying(false, 1, false);
      this.score?.setPlaying(false, 1, false);
      if (this.ctx.state === "running") {
        void this.ctx.suspend().catch(() => { /* ignora erro ao suspender em segundo plano */ });
      }
    } else if (!this.muted && this.ctx.state !== "running") {
      void this.ctx.resume().catch(() => { /* tenta de novo no próximo gesto */ });
    }
  };

  private save() {
    try {
      localStorage.setItem(SOUND_KEY, JSON.stringify({ ...this.levels, muted: this.muted, cues: this.cues }));
    } catch { /* Preferências apenas nesta sessão. */ }
  }

  getCueLevels(): CueLevels {
    return this.cues;
  }

  getVolume(channel: AudioChannel): number {
    return channel === "music" || channel === "effects" ? this.levels[channel] : this.cues[channel] ?? 1;
  }

  toggleChannel(channel: AudioChannel) {
    const fallback = channel === "music" || channel === "effects" ? DEFAULT_VOLUME[channel] : 1;
    this.setVolume(channel, this.getVolume(channel) > 0 ? 0 : this.previousVolume.get(channel) ?? fallback);
  }

  setVolume(channel: AudioChannel, level: number) {
    if (!Number.isFinite(level)) return;
    const value = Math.min(1, Math.max(0, level));
    const previous = this.getVolume(channel);
    if (previous === value) return;
    if (value === 0) this.previousVolume.set(channel, previous);
    let bus;
    if (channel === "music" || channel === "effects") {
      this.levels[channel] = value;
      bus = channel === "music" ? this.musicGain : this.effectsGain;
    } else {
      this.cues = { ...this.cues, [channel]: value };
      bus = this.cueBuses.get(channel);
    }
    if (bus && this.ctx) bus.gain.setTargetAtTime(value, this.ctx.currentTime, 0.012);
    this.save();
  }

  sync(playing: boolean, stage: number | "title", boss: boolean, restart = false) {
    const audible = playing && !this.muted && this.levels.music > 0 && this.ctx?.state === "running";
    this.menuScore?.setPlaying(audible && stage === "title", 1, false);
    if (stage === "title") this.score?.setPlaying(false, 1, false);
    else this.score?.setPlaying(audible, stage, boss, restart);
  }

  needsGesture(): boolean {
    return this.ctx?.state !== "running";
  }

  unlock(): void {
    if (typeof window === "undefined" || this.muted) return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
      } catch {
        // O navegador pode restringir a criação até o primeiro gesto.
        return;
      }
      const ctx = this.ctx;
      ctx.onstatechange = this.onStateChange;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.78;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -13;
      compressor.knee.value = 9;
      compressor.ratio.value = 5;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.16;
      this.master.connect(compressor).connect(ctx.destination);
      this.effectsGain = ctx.createGain();
      this.effectsGain.gain.value = this.levels.effects;
      this.effectsGain.connect(this.master);
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = this.levels.music;
      this.musicGain.connect(this.master);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = this.variation.range(-1, 1);
      this.score = new IslandScore(ctx, this.musicGain, this.noise);
      this.menuScore = new IslandScore(ctx, this.musicGain, this.noise, true);
    }
    // No iOS Safari, retornar de bloqueio/ligação deixa o contexto em "interrupted" (não "suspended").
    if (this.ctx.state !== "running") {
      void this.ctx.resume().catch(() => { /* tenta de novo no próximo gesto */ });
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.save();
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(
        muted ? 0 : 0.78,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  play(cue: SoundCue): void {
    if (this.muted || !this.levels.effects || !this.ctx || !this.effectsGain || this.ctx.state !== "running") return;
    const volume = this.getVolume(cue);
    if (volume === 0) return;
    const now = this.ctx.currentTime;
    const priority = cue.startsWith("boss") || ["levelup", "gameover", "player_hit", "revive"].includes(cue);
    const minInterval = cue === "hit" || cue === "kill" ? 0.103 : cue === "xp" ? 0.062 : 0.085;
    if (now - (this.lastCueTime.get(cue) ?? -1) < minInterval) return;
    if (this.activeVoices >= (priority ? this.maxVoices + 6 : this.maxVoices - 2)) return;
    this.lastCueTime.set(cue, now);
    const jitter = this.variation.range(0.93, 1.07);

    // Todas as camadas do mesmo efeito passam pelo seu próprio controle de volume.
    let bus = this.cueBuses.get(cue);
    if (!bus) {
      bus = this.ctx.createGain();
      bus.gain.value = volume;
      bus.connect(this.effectsGain);
      this.cueBuses.set(cue, bus);
    }
    switch (cue) {
      case "cadeira":
        this.playNoise(bus, 0.14, 0.12, 520 * jitter);
        this.playTone(bus, 192, 69, 0.14, "triangle", 0.1);
        break;
      case "bilu":
        this.playTone(bus, 520 * jitter, 1180, 0.19, "sine", 0.053);
        break;
      case "muro":
        this.playTone(bus, 230 * jitter, 92, 0.24, "triangle", 0.104);
        break;
      case "raid":
        this.playTone(bus, 392, 784, 0.15, "sine", 0.067);
        this.playTone(bus, 493, 987, 0.17, "sine", 0.045);
        break;
      case "pedra":
        this.playNoise(bus, 0.13, 0.13, 1280 * jitter);
        this.playTone(bus, 355 * jitter, 155, 0.11, "sine", 0.056);
        break;
      case "surto":
        this.playTone(bus, 180 * jitter, 42, 0.41, "sine", 0.37);
        this.playNoise(bus, 0.31, 0.29, 660);
        break;
      case "engrossar_voz":
        this.playTone(bus, 136 * jitter, 53, 0.46, "triangle", 0.21);
        this.playTone(bus, 70, 39, 0.52, "sine", 0.25);
        this.playNoise(bus, 0.32, 0.14, 395);
        break;
      case "professor_maconha":
        this.playNoise(bus, 0.43, 0.17, 3700);
        this.playTone(bus, 245 * jitter, 420, 0.29, "sine", 0.064);
        break;
      case "chuva_tempero":
        this.playTone(bus, 680 * jitter, 180, 0.25, "sine", 0.084);
        this.playNoise(bus, 0.3, 0.17, 2100);
        break;
      case "esculacho":
        this.playTone(bus, 410 * jitter, 860, 0.16, "triangle", 0.084);
        break;
      case "brasao":
        this.playTone(bus, 620 * jitter, 930, 0.17, "triangle", 0.09);
        this.playTone(bus, 1240 * jitter, 880, 0.21, "sine", 0.06, 0.03);
        this.playNoise(bus, 0.08, 0.06, 2600 * jitter);
        break;
      case "bot_live":
        this.playTone(bus, 740 * jitter, 980, 0.09, "triangle", 0.075);
        this.playTone(bus, 1180 * jitter, 1480, 0.11, "sine", 0.055, 0.045);
        break;
      case "revive":
        this.playTone(bus, 261.63, 523.25, 0.34, "triangle", 0.24, 0);
        this.playTone(bus, 523.25, 523.25, 0.14, "sine", 0.22, 0.05);
        this.playTone(bus, 659.25, 659.25, 0.14, "sine", 0.22, 0.14);
        this.playTone(bus, 783.99, 1046.5, 0.36, "sine", 0.28, 0.23);
        break;
      case "hit":
        this.playTone(bus, 175 * jitter, 66, 0.11, "sine", 0.23);
        this.playNoise(bus, 0.062, 0.18, 2200 * jitter);
        break;
      case "kill":
        this.playTone(bus, 273 * jitter, 72, 0.162, "triangle", 0.19);
        this.playNoise(bus, 0.104, 0.21, 990 * jitter);
        break;
      case "xp": {
        this.xpComboStep = now - this.lastXpTime > 0.72 ? 0 : (this.xpComboStep + 1) % 8;
        this.lastXpTime = now;
        const f = [440, 523.25, 587.33, 659.25, 784, 880, 1046.5, 1174.66][this.xpComboStep]!;
        this.playTone(bus, f, f, 0.21, "sine", 0.117);
        this.playTone(bus, f * 2, f * 2, 0.08, "sine", 0.034);
        break;
      }
      case "combo":
        this.playTone(bus, 659, 659, 0.25, "sine", 0.16);
        this.playTone(bus, 988, 988, 0.35, "sine", 0.14, 0.08);
        break;
      case "boss_charge":
        this.playTone(bus, 145, 422, 0.76, "triangle", 0.24);
        this.playTone(bus, 187, 524, 0.62, "sine", 0.19, 0.17);
        break;
      case "redbull":
        // Lata abrindo + chime energético
        this.playNoise(bus, 0.09, 0.2, 4200);
        this.playTone(bus, 523.25, 659.25, 0.11, "triangle", 0.24, 0.05);
        this.playTone(bus, 783.99, 1046.5, 0.16, "sine", 0.24, 0.13);
        break;
      case "powerup":
        this.playTone(bus, 440, 880, 0.14, "triangle", 0.24);
        this.playTone(bus, 660, 1320, 0.2, "sine", 0.22, 0.08);
        break;
      case "levelup":
        this.playTone(bus, 523.25, 523.25, 0.12, "triangle", 0.26, 0);
        this.playTone(bus, 659.25, 659.25, 0.12, "triangle", 0.26, 0.09);
        this.playTone(bus, 783.99, 783.99, 0.14, "triangle", 0.26, 0.18);
        this.playTone(bus, 1046.5, 1046.5, 0.28, "sine", 0.3, 0.27);
        break;
      case "player_hit":
        this.playTone(bus, 150, 55, 0.18, "triangle", 0.32);
        this.playNoise(bus, 0.12, 0.18, 700);
        break;
      case "boss_warn":
        this.playTone(bus, 220, 180, 0.25, "triangle", 0.28, 0);
        this.playTone(bus, 220, 165, 0.32, "triangle", 0.3, 0.28);
        break;
      case "boss_dash":
        this.playTone(bus, 340, 110, 0.22, "triangle", 0.22);
        break;
      case "boss_down":
        this.playTone(bus, 392, 392, 0.13, "triangle", 0.28, 0);
        this.playTone(bus, 523.25, 523.25, 0.13, "triangle", 0.28, 0.1);
        this.playTone(bus, 659.25, 659.25, 0.15, "triangle", 0.28, 0.2);
        this.playTone(bus, 783.99, 1046.5, 0.36, "sine", 0.32, 0.32);
        break;
      case "gameover":
        this.playTone(bus, 330, 260, 0.2, "triangle", 0.26, 0);
        this.playTone(bus, 247, 196, 0.24, "triangle", 0.26, 0.18);
        this.playTone(bus, 174, 110, 0.42, "triangle", 0.24, 0.38);
        break;
    }
  }

  playRevive(): void {
    this.play("revive");
  }

  private playTone(
    bus: GainNode,
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    peakGain: number,
    delay = 0
  ): void {
    if (!this.ctx || !this.effectsGain || this.activeVoices >= this.maxVoices + 10) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(25, startFreq), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(bus);

    this.activeVoices += 1;
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoise(bus: GainNode, duration: number, peakGain: number, filterFreq: number): void {
    if (!this.ctx || !this.effectsGain || !this.noise) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.1;

    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    gain.gain.setValueAtTime(peakGain, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(bus);

    this.activeVoices += 1;
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    src.start(now, this.variation.range(0, 0.42), duration);
  }

  dispose(): void {
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
    for (const bus of this.cueBuses.values()) bus.disconnect();
    this.cueBuses.clear();
    this.menuScore?.dispose();
    this.menuScore = null;
    this.score?.dispose();
    this.score = null;
    this.noise = null;
    if (this.ctx) {
      this.ctx.onstatechange = null;
      void this.ctx.close();
      this.ctx = null;
      this.master = null;
      this.musicGain = null;
      this.effectsGain = null;
    }
  }
}
