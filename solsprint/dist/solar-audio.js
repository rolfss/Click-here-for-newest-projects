/**
 * Procedural Web Audio synthesizer for SOLSPRINT:
 * Deep interstellar synthwave music, velocity-reactive ion thruster,
 * warp afterburner roar, and tactile sci-fi sound effects.
 */

export class SolarAudio {
  constructor() {
    this.volume = 0.34;
    this.musicEnabled = true;
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.fxBus = null;
    this.timer = null;
    this.suspended = true;
    this.step = 0;
    this.nextNote = 0;
    this.sector = 'inner';
    this.lastCue = new Map();
    this.voices = new Set();
    this._speed = 0;
    this._boost = 0;
  }

  async start() {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx) return false;
    try {
      if (!this.ctx) this._build(Ctx);
      if (this.ctx.state !== 'running') await this.ctx.resume();
      this.suspended = false;
      this.nextNote = this.ctx.currentTime + 0.05;
      this._set(this.master.gain, this.volume, 0.08);
      this._set(this.musicBus.gain, this.musicEnabled ? 0.65 : 0, 0.14);
      if (!this.timer) this.timer = setInterval(() => this._tick(), 42);
      return true;
    } catch {
      return false;
    }
  }

  _build(Ctx) {
    const c = this.ctx = new Ctx({ latencyHint: 'interactive' });
    this.master = c.createGain();
    this.master.gain.value = 0;

    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4.5;
    this.master.connect(comp).connect(c.destination);

    this.musicBus = c.createGain();
    this.musicBus.gain.value = this.musicEnabled ? 0.65 : 0;
    this.musicFilter = c.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 3200;
    this.musicBus.connect(this.musicFilter).connect(this.master);

    this.fxBus = c.createGain();
    this.fxBus.gain.value = 0.85;
    this.fxBus.connect(this.master);

    // Stereo shimmer echo for leads & chimes
    this.echoIn = c.createGain();
    this.echoIn.gain.value = 0.25;
    const dl = c.createDelay(1), dr = c.createDelay(1);
    dl.delayTime.value = 0.28; dr.delayTime.value = 0.42;
    const fb = c.createGain(); fb.gain.value = 0.28;
    const lp = c.createBiquadFilter(); lp.frequency.value = 2100;
    this.echoIn.connect(dl).connect(lp).connect(fb).connect(dl);
    lp.connect(this.musicBus);
    this.echoIn.connect(dr).connect(this.musicBus);

    // Reusable space wind / noise buffer
    this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const ch = this.noiseBuf.getChannelData(0);
    let p = 0;
    for (let i = 0; i < ch.length; i++) {
      const w = Math.random() * 2 - 1;
      p = p * 0.92 + w * 0.08;
      ch[i] = w * 0.4 + p * 1.3;
    }

    // Continuous Ion Thruster Bed
    this.thrusterGain = c.createGain();
    this.thrusterGain.gain.value = 0;
    this.thrusterFilter = c.createBiquadFilter();
    this.thrusterFilter.type = 'lowpass';
    this.thrusterFilter.frequency.value = 220;
    this.thrusterOsc1 = c.createOscillator();
    this.thrusterOsc1.type = 'sawtooth';
    this.thrusterOsc1.frequency.value = 55;
    this.thrusterOsc2 = c.createOscillator();
    this.thrusterOsc2.type = 'triangle';
    this.thrusterOsc2.frequency.value = 110;
    this.thrusterOsc1.connect(this.thrusterFilter);
    this.thrusterOsc2.connect(this.thrusterFilter);
    this.thrusterFilter.connect(this.thrusterGain).connect(this.master);
    this.thrusterOsc1.start();
    this.thrusterOsc2.start();

    // Continuous Warp Jet Noise
    const nSrc = c.createBufferSource();
    nSrc.buffer = this.noiseBuf;
    nSrc.loop = true;
    this.warpFilter = c.createBiquadFilter();
    this.warpFilter.type = 'bandpass';
    this.warpFilter.frequency.value = 800;
    this.warpFilter.Q.value = 0.8;
    this.warpGain = c.createGain();
    this.warpGain.gain.value = 0;
    nSrc.connect(this.warpFilter).connect(this.warpGain).connect(this.master);
    nSrc.start();
  }

  _set(param, val, sec = 0.08) {
    if (!this.ctx || !Number.isFinite(val)) return;
    param.setTargetAtTime(val, this.ctx.currentTime, sec);
  }

  setSector(id) {
    this.sector = id || 'inner';
    this.step = 0;
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.master) this._set(this.master.gain, this.volume, 0.05);
  }

  setMusic(on) {
    this.musicEnabled = !!on;
    if (this.musicBus) this._set(this.musicBus.gain, this.musicEnabled ? 0.65 : 0, 0.08);
  }

  update({ speed = 0, boosting = false, active = false, mode = 'menu' } = {}, dt = 1 / 60) {
    const b = 1 - Math.exp(-Math.min(0.1, dt) * 7);
    this._speed += (speed - this._speed) * b;
    this._boost += ((boosting ? 1 : 0) - this._boost) * b;
    if (!this.ctx || this.suspended || this.ctx.state !== 'running') return;

    const on = active && mode === 'race' ? 1 : mode === 'quiz' ? 0.25 : 0;
    const normSpd = Math.min(1, this._speed / 240);
    const freq = 48 + normSpd * 76 + this._boost * 42;

    this._set(this.thrusterOsc1.frequency, freq, 0.08);
    this._set(this.thrusterOsc2.frequency, freq * 2.01, 0.08);
    this._set(this.thrusterFilter.frequency, 180 + normSpd * 480 + this._boost * 950, 0.08);
    this._set(this.thrusterGain.gain, on * (0.04 + normSpd * 0.06 + this._boost * 0.08), 0.08);

    this._set(this.warpGain.gain, on * (normSpd * 0.06 + this._boost * 0.24), 0.06);
    this._set(this.warpFilter.frequency, 520 + normSpd * 900 + this._boost * 1200, 0.07);
    this._set(this.musicFilter.frequency, mode === 'quiz' ? 1100 : 2600 + normSpd * 2200 + this._boost * 1100, 0.25);
  }

  _tick() {
    const c = this.ctx;
    if (!c || this.suspended || c.state !== 'running' || !this.musicEnabled) return;
    if (this.nextNote < c.currentTime) this.nextNote = c.currentTime + 0.03;
    const tempo = this.sector === 'outer' ? 108 : this.sector === 'giants' ? 116 : 112;
    const sixteenth = (60 / tempo) / 4;
    let guard = 0;
    while (this.nextNote < c.currentTime + 0.14 && guard++ < 8) {
      this._score(this.step++, this.nextNote, sixteenth);
      this.nextNote += sixteenth;
    }
  }

  _score(step, t, stepSec) {
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const banks = {
      inner: [
        { bass: 38, notes: [50, 57, 62, 66, 69] },
        { bass: 36, notes: [48, 55, 60, 64, 67] },
        { bass: 34, notes: [46, 53, 58, 62, 65] },
        { bass: 41, notes: [53, 60, 65, 69, 72] },
      ],
      giants: [
        { bass: 41, notes: [53, 60, 65, 69, 72] },
        { bass: 39, notes: [51, 58, 63, 67, 70] },
        { bass: 36, notes: [48, 55, 60, 64, 67] },
        { bass: 43, notes: [55, 62, 67, 71, 74] },
      ],
      outer: [
        { bass: 33, notes: [45, 52, 57, 60, 64] },
        { bass: 36, notes: [48, 55, 60, 64, 67] },
        { bass: 29, notes: [41, 48, 53, 57, 60] },
        { bass: 31, notes: [43, 50, 55, 59, 62] },
      ],
    };
    const prog = banks[this.sector] || banks.inner;
    const ch = prog[Math.floor(bar / 2) % prog.length];

    // Deep cosmic pad at start of every 2 bars
    if (s === 0 && bar % 2 === 0) {
      ch.notes.slice(0, 3).forEach((n, i) => {
        this._tone(n, t, stepSec * 28, 0.024, 'sine', this.musicBus, { attack: 0.5, release: 0.9, detune: (i - 1) * 6 });
      });
    }
    // Pulsing 16th/8th arpeggio
    if (s % 2 === 0) {
      const idx = [0, 2, 4, 3, 1, 4, 2, 3][s / 2];
      this._tone(ch.notes[idx] + 12, t, 0.13, s % 4 === 0 ? 0.044 : 0.028, 'triangle', this.musicBus, {
        attack: 0.008, release: 0.18, echo: true,
      });
    }
    // Driving synthwave offbeat bass
    if (s % 4 === 0 || s % 4 === 2) {
      this._tone(ch.bass + (s % 4 === 2 ? 12 : 0), t, 0.11, s % 4 === 0 ? 0.085 : 0.055, 'sawtooth', this.musicBus, {
        attack: 0.005, release: 0.09, filter: 540,
      });
    }
    // Clean punchy pulse kick & snare
    if (s === 0 || s === 8) {
      const k = this._tone(44, t, 0.04, 0.14, 'sine', this.musicBus, { attack: 0.002, release: 0.16 });
      if (k) { k.frequency.setValueAtTime(118, t); k.frequency.exponentialRampToValueAtTime(42, t + 0.11); }
    }
    if (s === 4 || s === 12) {
      this._noise(t, 0.11, 0.036, 'bandpass', 2100, this.musicBus);
    }
  }

  _tone(midi, time, dur, gain, type = 'sine', dest = this.fxBus, opts = {}) {
    const c = this.ctx;
    if (!c || this.voices.size > 90) return null;
    const at = Math.max(c.currentTime, time);
    const atk = opts.attack ?? 0.006;
    const rel = opts.release ?? 0.12;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(440 * Math.pow(2, (midi - 69) / 12), at);
    if (opts.detune) osc.detune.value = opts.detune;

    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(gain, at + atk);
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur + rel);

    const nodes = [osc, env];
    if (opts.filter) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(typeof opts.filter === 'number' ? opts.filter : opts.filter.start, at);
      if (opts.filter?.end) f.frequency.exponentialRampToValueAtTime(opts.filter.end, at + dur);
      osc.connect(f).connect(env);
      nodes.push(f);
    } else {
      osc.connect(env);
    }
    env.connect(dest);
    if (opts.echo) env.connect(this.echoIn);

    const v = { osc, nodes };
    this.voices.add(v);
    osc.onended = () => {
      nodes.forEach((n) => { try { n.disconnect(); } catch {} });
      this.voices.delete(v);
    };
    osc.start(at);
    osc.stop(at + dur + rel + 0.02);
    return osc;
  }

  _noise(time, dur, gain, type = 'bandpass', freq = 1400, dest = this.fxBus) {
    const c = this.ctx;
    if (!c || this.voices.size > 90) return;
    const at = Math.max(c.currentTime, time);
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(gain, at + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f).connect(env).connect(dest);
    const nodes = [src, f, env];
    const v = { osc: src, nodes };
    this.voices.add(v);
    src.onended = () => {
      nodes.forEach((n) => { try { n.disconnect(); } catch {} });
      this.voices.delete(v);
    };
    src.start(at, Math.random());
    src.stop(at + dur + 0.02);
  }

  cue(name, mult = 1) {
    if (!this.ctx || this.suspended || this.ctx.state !== 'running') return;
    const at = this.ctx.currentTime + 0.004;
    const cd = { laser: 0.08, chime: 0.07, orb: 0.06, shieldHit: 0.25 }[name] || 0.1;
    if (at - (this.lastCue.get(name) ?? -99) < cd) return;
    this.lastCue.set(name, at);

    switch (name) {
      case 'laser': {
        const o = this._tone(84, at, 0.09, 0.075, 'sawtooth', this.fxBus, { attack: 0.002, release: 0.06, filter: 2200 });
        if (o) o.frequency.exponentialRampToValueAtTime(240, at + 0.11);
        break;
      }
      case 'chime': {
        const scale = [74, 76, 78, 81, 83, 86, 88, 90];
        const m = scale[Math.min(scale.length - 1, Math.max(0, mult - 1))];
        this._tone(m, at, 0.14, 0.1, 'sine', this.fxBus, { release: 0.22, echo: true });
        this._tone(m + 7, at + 0.04, 0.14, 0.06, 'triangle', this.fxBus, { release: 0.25, echo: true });
        break;
      }
      case 'orb':
        this._tone(88 + Math.min(8, mult), at, 0.08, 0.075, 'sine', this.fxBus, { release: 0.16, echo: true });
        break;
      case 'slingshot': {
        const s = this._tone(54, at, 0.35, 0.12, 'sawtooth', this.fxBus, { release: 0.3, filter: { start: 400, end: 3200 } });
        if (s) s.frequency.exponentialRampToValueAtTime(420, at + 0.35);
        [74, 81, 86, 93].forEach((n, i) => this._tone(n, at + 0.08 + i * 0.045, 0.2, 0.07, 'triangle', this.fxBus, { echo: true }));
        break;
      }
      case 'barrelRoll':
        this._noise(at, 0.22, 0.09, 'bandpass', 1800, this.fxBus);
        this._tone(69, at, 0.14, 0.06, 'triangle', this.fxBus, { release: 0.12 });
        break;
      case 'droneKill':
        this._noise(at, 0.24, 0.13, 'lowpass', 950, this.fxBus);
        [76, 83, 88].forEach((n, i) => this._tone(n, at + i * 0.035, 0.12, 0.07, 'triangle', this.fxBus, { echo: true }));
        break;
      case 'discover':
        [69, 76, 81, 88].forEach((n, i) => this._tone(n, at + i * 0.06, 0.25, 0.075, 'sine', this.fxBus, { release: 0.35, echo: true }));
        break;
      case 'fever':
        [74, 78, 81, 86, 90, 95].forEach((n, i) => this._tone(n, at + i * 0.04, 0.26, 0.08, 'triangle', this.fxBus, { release: 0.4, echo: true }));
        break;
      case 'checkpoint':
        this._tone(78, at, 0.1, 0.09, 'sine', this.fxBus, { echo: true });
        this._tone(85, at + 0.08, 0.16, 0.09, 'sine', this.fxBus, { echo: true });
        break;
      case 'correct':
        [74, 78, 81, 86].forEach((n, i) => this._tone(n, at + i * 0.055, 0.16, 0.095, 'triangle', this.fxBus, { echo: true }));
        break;
      case 'wrong':
        this._tone(58, at, 0.14, 0.07, 'triangle');
        this._tone(54, at + 0.14, 0.18, 0.06, 'triangle');
        break;
      case 'shieldHit':
        this._noise(at, 0.22, 0.14, 'lowpass', 720, this.fxBus);
        this._tone(36, at, 0.12, 0.11, 'sawtooth');
        break;
      case 'countdown':
        this._tone(76, at, 0.07, 0.09, 'sine');
        break;
      case 'go':
        [74, 81, 86].forEach((n, i) => this._tone(n, at + i * 0.045, 0.22, 0.1, 'triangle', this.fxBus, { echo: true }));
        break;
      case 'finish':
        [74, 78, 81, 86, 90, 93].forEach((n, i) => this._tone(n, at + i * 0.095, 0.28, 0.09, 'triangle', this.fxBus, { release: 0.45, echo: true }));
        break;
      default:
        break;
    }
  }

  suspend() {
    this.suspended = true;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (!this.ctx) return Promise.resolve();
    if (this.thrusterGain) this._set(this.thrusterGain.gain, 0, 0.03);
    if (this.warpGain) this._set(this.warpGain.gain, 0, 0.03);
    return this.ctx.suspend().catch(() => {});
  }
}
