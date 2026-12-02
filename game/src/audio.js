// BOOM BLOOM — audio.js
// WebAudio synthesis ONLY — no audio files, no network. Replaces the tiny
// sfx object in main.js with the same method names (blip, chord, noise,
// pop, boom, bad) plus the full voice set the game needs. Every method is
// a no-op until unlock() runs on the first user gesture, and a no-op when
// the AudioContext cannot be created (headless / muted browsers) — audio
// is cosmetic and must never break the game.
//
// Signal path: voices -> master gain (0.35) -> destination, with a
// feedback DelayNode send (0.28 s, 0.35 feedback) for the bell shimmer.
// Voice cap is 24: the oldest voice is stolen when the cap is hit.

import { COLORS } from './config.js';
import { noteFor, finaleArpeggioNotes, waveClearNotes, houseLostNotes, padNotes, bpmForWave } from './music.js';

const MASTER_GAIN = 0.35;
const VOICE_CAP = 24;
const BELL_RELEASE = 0.6;

export function createAudio() {
  const sfx = {
    ctx: null,
    unlocked: false,
    _muted: false,
    _master: null,
    _delay: null,
    _delayGain: null,
    _voices: [],
    _pad: null, // {oscA, oscB, gain, timer, nextBeat, bpm}
    bpm: 90,

    get muted() {
      return this._muted;
    },
    set muted(v) {
      this._muted = !!v;
      if (this._master && this.ctx) {
        this._master.gain.setTargetAtTime(this._muted ? 0 : MASTER_GAIN, this.ctx.currentTime, 0.02);
      }
    },

    unlock() {
      if (this.unlocked) {
        if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        this.ctx = ctx;
        const master = ctx.createGain();
        master.gain.value = this._muted ? 0 : MASTER_GAIN;
        master.connect(ctx.destination);
        this._master = master;
        // Shimmer send: bell voices feed a short feedback delay.
        const delay = ctx.createDelay(1);
        delay.delayTime.value = 0.28;
        const fb = ctx.createGain();
        fb.gain.value = 0.35;
        const wet = ctx.createGain();
        wet.gain.value = 0.3;
        delay.connect(fb);
        fb.connect(delay);
        delay.connect(wet);
        wet.connect(master);
        this._delay = delay;
        this._delayGain = wet;
        this.unlocked = true;
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        this._startPad();
      } catch {
        this.ctx = null;
      }
    },

    // --- voice plumbing ---
    _track(stopFn) {
      this._voices.push(stopFn);
      if (this._voices.length > VOICE_CAP) {
        const oldest = this._voices.shift();
        try { oldest(); } catch { /* already stopped */ }
      }
    },
    // Bell-like voice: sine fundamental + triangle at 2x, quick attack,
    // exponential release. `shimmer` sends it to the delay line.
    _bell(freq, dur, gain, shimmer) {
      if (!this.ctx || this._muted) return;
      try {
        const ctx = this.ctx;
        const t = ctx.currentTime;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        const o1 = ctx.createOscillator();
        o1.type = 'sine';
        o1.frequency.setValueAtTime(freq, t);
        const o2 = ctx.createOscillator();
        o2.type = 'triangle';
        o2.frequency.setValueAtTime(freq * 2, t);
        const g2 = ctx.createGain();
        g2.gain.value = 0.35;
        o1.connect(g);
        o2.connect(g2);
        g2.connect(g);
        g.connect(this._master);
        if (shimmer && this._delay) g.connect(this._delay);
        o1.start(t);
        o2.start(t);
        o1.stop(t + dur + 0.05);
        o2.stop(t + dur + 0.05);
        const stop = () => {
          try { o1.stop(); o2.stop(); } catch { /* already stopped */ }
        };
        this._track(stop);
        o1.onended = () => {
          const i = this._voices.indexOf(stop);
          if (i >= 0) this._voices.splice(i, 1);
        };
      } catch { /* audio is cosmetic */ }
    },
    _sweep(f0, f1, dur, type, gain) {
      if (!this.ctx || this._muted) return;
      try {
        const ctx = this.ctx;
        const t = ctx.currentTime;
        const o = ctx.createOscillator();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(f0, t);
        o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(gain, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        o.connect(g);
        g.connect(this._master);
        o.start(t);
        o.stop(t + dur + 0.02);
        this._track(() => { try { o.stop(); } catch { /* stopped */ } });
      } catch { /* cosmetic */ }
    },

    // --- the method names main.js already uses ---
    blip(freq, dur, type, gain) {
      this._bell(freq, dur || 0.15, gain || 0.12, false);
      void type;
    },
    chord(freqs) {
      if (!Array.isArray(freqs)) return;
      freqs.forEach((f, i) => {
        setTimeout(() => this._bell(f, 0.5, 0.12, true), i * 40);
      });
    },
    noise(dur) {
      if (!this.ctx || this._muted) return;
      try {
        const ctx = this.ctx;
        const t = ctx.currentTime;
        const len = Math.floor(ctx.sampleRate * (dur || 0.2));
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 900;
        const g = ctx.createGain();
        g.gain.value = 0.22;
        src.connect(lp);
        lp.connect(g);
        g.connect(this._master);
        src.start(t);
      } catch { /* cosmetic */ }
    },
    // Pentatonic pop for one ignition. degree 0..4 is the colour degree;
    // chainIndex climbs the ladder one step per 5 ignitions (music.js).
    pop(degree, chainIndex) {
      const name = (COLORS[degree % 5] && COLORS[degree % 5].name) || 'Coral';
      this._bell(noteFor(name, chainIndex || 1), BELL_RELEASE, 0.14, true);
    },
    boom() {
      this._sweep(130, 48, 0.3, 'sine', 0.22);
      this.noise(0.18);
    },
    bad() {
      // Dull dissonant thud for soot-in-chain.
      this._sweep(170, 90, 0.25, 'sawtooth', 0.07);
      this._sweep(180, 95, 0.25, 'sawtooth', 0.06);
    },

    // --- the rest of the voice set ---
    launch() {
      this._sweep(620, 1250, 0.22, 'sine', 0.06);
    },
    defuse() {
      this._bell(1250, 0.08, 0.08, false);
    },
    finale(chainLength) {
      const notes = finaleArpeggioNotes(chainLength || 12);
      notes.forEach((f, i) => {
        setTimeout(() => this._bell(f, 0.9, 0.13, true), i * 70);
      });
    },
    waveClear() {
      waveClearNotes().forEach((f, i) => {
        setTimeout(() => this._bell(f, 0.5, 0.13, true), i * 90);
      });
    },
    houseLost() {
      houseLostNotes().forEach((f, i) => {
        setTimeout(() => this._sweep(f, f * 0.94, 0.3, 'triangle', 0.12), i * 130);
      });
    },
    crack() {
      this._bell(980, 0.2, 0.1, true);
      this.noise(0.08);
    },
    moonHit() {
      this._sweep(220, 60, 0.5, 'sine', 0.25);
      this.noise(0.3);
    },

    // --- background: warm pad drone + gentle pulse ---
    setWave(wave) {
      this.bpm = bpmForWave(wave);
      if (!this.ctx || !this._pad) return;
      try {
        const [a, b] = padNotes(wave);
        const t = this.ctx.currentTime;
        this._pad.oscA.frequency.setTargetAtTime(a, t, 0.8);
        this._pad.oscB.frequency.setTargetAtTime(b, t, 0.8);
      } catch { /* cosmetic */ }
    },
    _startPad() {
      if (!this.ctx || this._pad) return;
      try {
        const ctx = this.ctx;
        const [a, b] = padNotes(1);
        const gain = ctx.createGain();
        gain.gain.value = 0.045;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 750;
        const oscA = ctx.createOscillator();
        oscA.type = 'triangle';
        oscA.frequency.value = a;
        const oscB = ctx.createOscillator();
        oscB.type = 'triangle';
        oscB.frequency.value = b;
        oscB.detune.value = 4;
        oscA.connect(lp);
        oscB.connect(lp);
        lp.connect(gain);
        gain.connect(this._master);
        oscA.start();
        oscB.start();
        // Slow breathing LFO on the pad gain.
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.08;
        const lfoGain = ctx.createGain();
        lfoGain.gain.value = 0.018;
        lfo.connect(lfoGain);
        lfoGain.connect(gain.gain);
        lfo.start();
        const pad = { oscA, oscB, gain, bpm: this.bpm, nextBeat: ctx.currentTime + 0.5, timer: 0 };
        // Gentle pulse: one soft low note per beat, scheduled ahead.
        pad.timer = setInterval(() => {
          if (!this.ctx || this._muted) return;
          try {
            const ahead = this.ctx.currentTime + 0.35;
            while (pad.nextBeat < ahead) {
              const t = Math.max(pad.nextBeat, this.ctx.currentTime);
              const o = this.ctx.createOscillator();
              o.type = 'sine';
              o.frequency.value = a / 2;
              const g = this.ctx.createGain();
              g.gain.setValueAtTime(0.0001, t);
              g.gain.exponentialRampToValueAtTime(0.05, t + 0.02);
              g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
              o.connect(g);
              g.connect(this._master);
              o.start(t);
              o.stop(t + 0.4);
              pad.nextBeat += 60 / pad.bpm;
            }
            pad.bpm = this.bpm;
          } catch { /* cosmetic */ }
        }, 200);
        this._pad = pad;
      } catch { /* cosmetic */ }
    },
  };
  return sfx;
}
