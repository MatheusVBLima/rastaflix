// Tema original em lá menor. Cada compasso tem dezesseis passos, com
// contratempos de órgão, baixo sincopado e respostas de marimba.
type Chord = [number, number, number, number];
const Am: Chord = [33, 60, 64, 67];
const Dm: Chord = [38, 60, 65, 69];
const F: Chord = [29, 60, 64, 69];
const G: Chord = [31, 59, 62, 67];
const C: Chord = [36, 60, 64, 67];
const E: Chord = [40, 59, 62, 68];
const verse = [Am, G, F, G, Am, Dm, F, E];
const bridge = [C, G, Dm, Am, F, C, Dm, E];
const chase = [Am, Am, F, E, Dm, F, E, E];

// Menu em dó maior, com acordes de sétima e uma resposta mais baixa na segunda volta.
const menuChords: Chord[] = [
  [36, 59, 64, 67], [33, 60, 64, 67], [38, 60, 65, 69], [31, 59, 62, 65],
  [40, 59, 62, 67], [33, 60, 64, 67], [29, 60, 64, 69], [31, 59, 62, 65],
];
const menuMelody: [step: number, note: number, beats: number][][] = [
  [[0, 76, 1.3], [3, 79, 1], [6, 81, 1.5], [12, 79, 1.2]],
  [[2, 76, 1.8], [8, 72, 1.6]],
  [[0, 74, 1.3], [3, 77, 1], [6, 81, 1.5], [11, 79, 1], [14, 77, 1]],
  [[2, 74, 1.6], [8, 71, 1], [11, 72, 1], [14, 74, 1]],
  [[0, 76, 1.4], [6, 79, 1.6], [12, 83, 1]],
  [[0, 81, 2], [7, 79, 1.1], [10, 76, 1.4]],
  [[0, 72, 1], [3, 76, 1], [6, 77, 2.2], [14, 76, 0.8]],
  [[0, 74, 1.8], [8, 67, 1], [11, 71, 1], [14, 74, 0.9]],
];
const motifs: [number, number][][] = [
  [[0, 1], [3, 2], [6, 3], [11, 2], [14, 1]],
  [[2, 2], [5, 1], [10, 3]],
  [[0, 3], [4, 2], [7, 1], [10, 2], [12, 3]],
  [[3, 2], [6, 1]],
  [[2, 3], [4, 2], [7, 1], [11, 2]],
  [[0, 1], [7, 2], [10, 3], [14, 2]],
  [[0, 3], [3, 2], [6, 1], [9, 2]],
  [[0, 1], [6, 3], [12, 2], [14, 3]],
];

const hz = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

export class IslandScore {
  private step = 0;
  private next = 0;
  private timer: number | null = null;
  private stage = 1;
  private boss = false;
  private readonly bus: GainNode;
  private readonly bass: PeriodicWave;
  private readonly keys: PeriodicWave;
  private readonly mallet: PeriodicWave;
  private readonly echo: DelayNode;
  private readonly ctx: AudioContext;
  private readonly noise: AudioBuffer;

  constructor(ctx: AudioContext, out: GainNode, noise: AudioBuffer, private readonly menu = false) {
    this.ctx = ctx;
    this.noise = noise;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(out);
    const wave = (partials: number[]) => ctx.createPeriodicWave(new Float32Array(partials.length), partials);
    this.bass = wave([0, 1, 0.37, 0.13, 0.04]);
    this.keys = wave([0, 1, 0.58, 0.22, 0.3, 0.07, 0.08, 0.03]);
    this.mallet = wave([0, 1, 0.09, 0.025, 0.25, 0, 0.05]);
    this.echo = ctx.createDelay();
    const wet = ctx.createGain();
    wet.gain.value = 0.16;
    this.echo.connect(wet).connect(this.bus);
  }

  setPlaying(playing: boolean, stage: number, boss: boolean, restart = false) {
    this.stage = stage;
    this.boss = boss;
    if (restart) this.step = 0;
    if (playing === (this.timer !== null) && !restart) return;
    const now = this.ctx.currentTime;
    this.bus.gain.setTargetAtTime(playing ? 1 : 0, now, playing ? 0.08 : this.menu ? 0.055 : 0.022);
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    if (playing) {
      this.next = now + 0.045;
      this.schedule();
      this.timer = window.setInterval(this.schedule, 55);
    }
  }

  // Agenda pelo relógio do áudio, inclusive se o WebGL atrasar um quadro.
  private schedule = () => {
    const now = this.ctx.currentTime;
    if (this.next < now) this.next = now + 0.012;
    const bpm = this.menu ? 88 : [103, 108, 114, 100, 110][this.stage - 1]! + (this.boss ? 15 : 0);
    const beat = 60 / bpm;
    if (Math.abs(this.echo.delayTime.value - beat * 0.75) > 0.01) this.echo.delayTime.setTargetAtTime(beat * 0.75, now, 0.08);
    while (this.next < now + 0.23) {
      const bar = Math.floor(this.step / 16);
      const s = this.step % 16;
      const t = this.next + (s % 2) * beat * 0.027;
      if (this.menu) this.playMenuStep(bar, s, t, beat);
      else this.playStep(bar, s, t, beat);
      this.step = (this.step + 1) % (32 * 16);
      this.next += beat / 4;
    }
  };

  private playMenuStep(bar: number, s: number, t: number, beat: number) {
    const index = bar % menuChords.length;
    const chord = menuChords[index]!;
    const response = bar % 16 >= 8;
    if (s === 0 || s === 8) {
      this.tone(t, hz(chord[0] + (s === 8 ? 7 : 0)), beat * 1.7, 0.178, this.bass);
      this.tone(t, 113, 0.21, 0.14, null, 51);
    }
    if (s === 2 || s === 6 || s === 11 || (response && s === 14)) {
      for (let i = 1; i < 4; i++) {
        this.tone(t + i * 0.012, hz(chord[i]!), beat * (s === 6 ? 0.92 : 0.56), 0.052, this.keys);
      }
    }
    if (s % 2 === 0) this.drum(t, 6350, 0.075, s % 4 === 2 ? 0.06 : 0.025);
    if (s === 4 || s === 12) this.tone(t, 535, 0.085, 0.053, null, 368);
    for (const [step, pitch, length] of menuMelody[index]!) {
      if (step !== s) continue;
      const note = response && index % 2 ? pitch - 12 : pitch;
      this.tone(t, hz(note), beat * length, 0.128, this.mallet, undefined, true);
      this.tone(t + 0.009, hz(note - 12), beat * length, 0.052, null);
    }
  }

  private playStep(bar: number, s: number, t: number, beat: number) {
    const phrase = Math.floor(bar / 8);
    const chords = this.boss ? chase : phrase % 2 ? bridge : verse;
    const chord = chords[bar % 8]!;
    const root = chord[0];
    const kick = s === 0 || s === 10 || (bar % 2 === 1 && s === 7) || (this.boss && s === 8);
    if (kick) this.tone(t, 148, 0.3, 0.44, null, 47);
    if (s === 4 || s === 12) {
      this.drum(t, 1850, 0.22, 0.245);
      this.drum(t + 0.016, 3600, 0.13, 0.116);
      this.tone(t, 242, 0.105, 0.16, null, 148);
    }
    if (s % 2 === 0 || (this.stage === 3 && s % 4 === 3) || this.boss) {
      this.drum(t, 7400, s === 14 ? 0.115 : 0.045, s % 4 === 2 ? 0.1 : 0.054);
    }
    if (s === 3 || s === 9 || (bar % 4 === 3 && s === 15)) {
      this.tone(t, s === 9 ? 433 : 355, 0.12, 0.081, null, s === 9 ? 312 : 228);
    }
    if ([0, 3, 6, 10, 13].includes(s) || (this.boss && s === 8)) {
      const note = root + (s === 3 || s === 13 ? 7 : s === 6 ? 12 : 0);
      this.tone(t, hz(note), beat * (s === 0 ? 1.5 : 0.97), 0.241, this.bass);
    }
    if (s % 4 === 2 && (s !== 14 || bar % 2 === 0)) {
      for (let j = 1; j <= 3; j++) {
        this.tone(t + j * 0.006, hz(chord[j]!), beat * 0.38, 0.077, this.keys);
      }
    }
    if (phrase !== 2 || bar % 2 === 0 || this.boss) {
      const motif = motifs[(bar + (this.stage - 1) * 2 + phrase) % motifs.length]!;
      for (const [step, index] of motif) {
        if (s !== step) continue;
        const note = chord[index]! + (this.boss || phrase === 2 ? 0 : 12);
        this.tone(t, hz(note), beat * 1.32, 0.113, this.mallet, undefined, true);
        if (phrase === 3 || this.boss) this.tone(t + 0.012, hz(note - 12), beat * 1.55, 0.085, this.keys);
      }
    }
  }

  private tone(t: number, freq: number, duration: number, level: number, wave: PeriodicWave | null, end?: number, echo = false) {
    const osc = this.ctx.createOscillator();
    if (wave) osc.setPeriodicWave(wave);
    osc.frequency.setValueAtTime(freq, t);
    if (end) osc.frequency.exponentialRampToValueAtTime(end, t + duration * 0.48);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + 0.006);
    const sustain = wave === this.bass ? 0.45 : wave === this.keys ? 0.3 : 0.14;
    gain.gain.exponentialRampToValueAtTime(level * (wave ? 0.4 : 0.25), t + duration * sustain);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(this.bus);
    if (echo) gain.connect(this.echo);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    osc.start(t);
    osc.stop(t + duration);
  }

  private drum(t: number, freq: number, duration: number, level: number) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(gain).connect(this.bus);
    src.onended = () => { src.disconnect(); filter.disconnect(); gain.disconnect(); };
    src.start(t, (this.step % 7) * 0.04, duration);
  }

  dispose() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.echo.disconnect();
    this.bus.disconnect();
  }
}
