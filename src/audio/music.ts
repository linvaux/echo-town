/**
 * EchoTown's cozy procedural soundtrack.
 *
 * Everything is synthesized with Web Audio: no samples, no downloads, no
 * licence headaches. A soft Fmaj7–Cmaj7–Dm7–Bbmaj7 pad, sparse felt-piano
 * plucks, a slow pentatonic chime melody and faint rain noise at rainy times.
 * The score reacts to night, rain and the Starfall Festival.
 */

export interface MusicMood {
  night: boolean;
  rain: boolean;
  festival: boolean;
}

interface Chord {
  pad: number[];
  bass: number;
}

const PROGRESSION: Chord[] = [
  { pad: [53, 57, 60, 64], bass: 41 }, // Fmaj7
  { pad: [48, 52, 55, 59], bass: 36 }, // Cmaj7
  { pad: [50, 53, 57, 60], bass: 38 }, // Dm7
  { pad: [46, 50, 53, 57], bass: 46 }, // Bbmaj7
];

const TEMPO = 72;
const STEP_DURATION = 60 / TEMPO / 2; // one eighth note
const STEPS_PER_CHORD = 8;
const ARP_PATTERN: Array<number | null> = [0, null, 2, 1, null, 3, 2, null];
const MELODY: Array<number | null> = [
  72, null, null, 69, null, 72, 74, null,
  76, null, 74, null, 72, null, null, null,
  74, null, 72, null, 69, null, 72, null,
  74, null, 77, null, 76, null, 74, null,
];
const FESTIVAL_SPARKLE: Array<number | null> = [null, 84, null, null, 81, null, null, 79, null, 84, null, 88, null, null, 86, null];

function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class EchoMusic {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private delay: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delayWet: GainNode | null = null;
  private timer: number | null = null;
  private nextStepTime = 0;
  private step = 0;
  private running = false;
  private random = seededRandom(0xec40);
  private mood: MusicMood = { night: false, rain: false, festival: false };

  get isRunning(): boolean {
    return this.running;
  }

  private buildGraph(): void {
    if (this.ctx) return;
    const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0.82;
    master.connect(ctx.destination);
    this.master = master;

    // Gentle low-pass keeps everything felt-like and removes any digital bite.
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 3200;
    tone.Q.value = 0.25;
    tone.connect(master);
    this.padFilter = tone;

    const bus = ctx.createGain();
    bus.gain.value = 0.9;
    bus.connect(tone);
    this.musicBus = bus;

    // A soft ping-pong-ish echo (mono delay with filtered feedback) adds air.
    const delay = ctx.createDelay(1.2);
    delay.delayTime.value = 0.41;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.23;
    const delayTone = ctx.createBiquadFilter();
    delayTone.type = 'lowpass';
    delayTone.frequency.value = 1700;
    const wet = ctx.createGain();
    wet.gain.value = 0.18;
    bus.connect(delay);
    delay.connect(delayTone);
    delayTone.connect(feedback);
    feedback.connect(delay);
    delayTone.connect(wet);
    wet.connect(master);
    this.delay = delay;
    this.delayFeedback = feedback;
    this.delayWet = wet;

    // Filtered noise ↔ rain layer (silent until the town weather turns).
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1900;
    rainFilter.Q.value = 0.55;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.0001;
    noise.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);
    noise.start();
    this.rainSource = noise;
    this.rainGain = rainGain;
  }

  async start(): Promise<boolean> {
    try {
      if (this.running) return true;
      this.buildGraph();
      if (!this.ctx || !this.master) return false;
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      if (this.ctx.state !== 'running') return false;
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(0.82, now, 0.15);
      this.running = true;
      this.step = 0;
      this.nextStepTime = now + 0.12;
      this.applyMoodImmediate();
      this.timer = window.setInterval(() => this.scheduler(), 90);
      this.scheduler();
      return true;
    } catch (error) {
      console.warn('[music] audio could not start:', error);
      this.running = false;
      return false;
    }
  }

  stop(): void {
    this.running = false;
    if (this.timer != null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0.0001, now, 0.08);
    const ctx = this.ctx;
    window.setTimeout(() => {
      if (!this.running && ctx.state === 'running') void ctx.suspend().catch(() => undefined);
    }, 360);
  }

  dispose(): void {
    this.stop();
    try {
      this.rainSource?.stop();
      this.rainSource = null;
      if (this.ctx) void this.ctx.close().catch(() => undefined);
    } catch {
      // AudioContext may already be closed by the browser.
    }
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.padFilter = null;
    this.rainGain = null;
    this.delay = null;
    this.delayFeedback = null;
    this.delayWet = null;
  }

  setMood(mood: MusicMood): void {
    this.mood = { ...mood };
    this.applyMoodImmediate();
  }

  private applyMoodImmediate(): void {
    if (!this.ctx || !this.padFilter || !this.rainGain) return;
    const now = this.ctx.currentTime;
    const targetCutoff = this.mood.night ? 2250 : this.mood.festival ? 4100 : 3200;
    this.padFilter.frequency.setTargetAtTime(targetCutoff, now, 0.8);
    this.rainGain.gain.setTargetAtTime(this.mood.rain && this.running ? 0.021 : 0.0001, now, 0.7);
  }

  private scheduler(): void {
    const ctx = this.ctx;
    if (!ctx || !this.running) return;
    while (this.nextStepTime < ctx.currentTime + 0.24) {
      this.scheduleStep(this.step, this.nextStepTime);
      this.step++;
      this.nextStepTime += STEP_DURATION;
    }
  }

  private scheduleStep(step: number, time: number): void {
    const chord = PROGRESSION[Math.floor(step / STEPS_PER_CHORD) % PROGRESSION.length]!;
    const local = step % STEPS_PER_CHORD;
    const loopIndex = step % 32;
    const jitter = (this.random() - 0.5) * 0.022;

    if (local === 0) {
      for (let i = 0; i < chord.pad.length; i++) {
        this.padNote(midiToHz(chord.pad[i]!), time, STEP_DURATION * STEPS_PER_CHORD, i === 0 ? 0.033 : 0.024);
      }
      this.bassNote(midiToHz(chord.bass), time, STEP_DURATION * STEPS_PER_CHORD * 0.93);
    }

    const arpIndex = ARP_PATTERN[local];
    if (arpIndex != null) {
      const extended = [...chord.pad, chord.pad[0]! + 12, chord.pad[1]! + 12, chord.pad[2]! + 12, chord.pad[3]! + 12];
      const note = extended[arpIndex]!;
      const velocity = 0.032 + this.random() * 0.012 + (this.mood.festival ? 0.007 : 0);
      this.pluckNote(midiToHz(note + 12), time + Math.max(0, jitter), 0.66, velocity, -0.22);
      if (local % 4 === 2) this.pluckNote(midiToHz(note + 24), time + 0.01, 0.42, 0.012, 0.28);
    }

    if (this.mood.festival) {
      const sparkle = FESTIVAL_SPARKLE[loopIndex];
      if (sparkle != null) this.bellNote(midiToHz(sparkle), time + 0.02, 1.5, 0.017, 0.35);
    }

    const melody = MELODY[loopIndex];
    if (melody != null) {
      this.bellNote(midiToHz(melody), time + Math.max(0, jitter * 0.5), 1.65, this.mood.night ? 0.022 : 0.027, -0.12);
    }
  }

  private newGain(value: number): GainNode {
    const gain = this.ctx!.createGain();
    gain.gain.value = value;
    return gain;
  }

  private padNote(freq: number, time: number, duration: number, volume: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const gain = this.newGain(0.0001);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    osc.detune.value = (this.random() - 0.5) * 7;
    const overtone = ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.value = freq * 2.002;
    const overtoneGain = this.newGain(0.17);
    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(this.musicBus);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 1.15);
    gain.gain.setValueAtTime(volume, time + duration * 0.55);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 1.35);
    osc.start(time);
    overtone.start(time);
    osc.stop(time + duration + 1.5);
    overtone.stop(time + duration + 1.5);
  }

  private bassNote(freq: number, time: number, duration: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const gain = this.newGain(0.0001);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = freq * 2;
    const g2 = this.newGain(0.18);
    osc.connect(gain);
    osc2.connect(g2);
    g2.connect(gain);
    gain.connect(this.musicBus);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.055, time + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.016, time + duration * 0.75);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.3);
    osc.start(time);
    osc2.start(time);
    osc.stop(time + duration + 0.4);
    osc2.stop(time + duration + 0.4);
  }

  private pluckNote(freq: number, time: number, decay: number, volume: number, pan: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const gain = this.newGain(0.0001);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const shimmer = ctx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.value = freq * 2;
    const shimmerGain = this.newGain(0.16);
    osc.connect(gain);
    shimmer.connect(shimmerGain);
    shimmerGain.connect(gain);
    let output: AudioNode = gain;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner);
      output = panner;
    }
    output.connect(this.musicBus);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    osc.start(time);
    shimmer.start(time);
    osc.stop(time + decay + 0.08);
    shimmer.stop(time + decay + 0.08);
  }

  private bellNote(freq: number, time: number, decay: number, volume: number, pan: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const gain = this.newGain(0.0001);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const harmonic = ctx.createOscillator();
    harmonic.type = 'sine';
    harmonic.frequency.value = freq * 3.01;
    const harmonicGain = this.newGain(0.12);
    osc.connect(gain);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(gain);
    let output: AudioNode = gain;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner);
      output = panner;
    }
    output.connect(this.musicBus);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    osc.start(time);
    harmonic.start(time);
    osc.stop(time + decay + 0.15);
    harmonic.stop(time + decay + 0.15);
  }
}
