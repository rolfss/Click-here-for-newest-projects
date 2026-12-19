import { RaceAudio as BaseAudio } from './audio.js?v=3.3.2';
import { playRaceStep, raceTempo } from './race-music.js';

const musicLevels = { menu: 0.72, countdown: 0.48, race: 0.79, quiz: 0.24, finish: 0.34, results: 0.36 };
const cueTranspose = { fjord: 4, pass: -2, aurora: 3 };

export class RaceAudio extends BaseAudio {
  constructor() {
    super();
    this.raceStage = null;
    this._scene = 'menu';
  }

  setRaceStage(stage) {
    if (stage === null && this.raceStage === null) return;
    this.raceStage = stage;
    this._scene = stage === null ? 'menu' : 'countdown';
    this._beat = 60 / (stage === null ? 98 : raceTempo(stage));
    this._cueTranspose = cueTranspose[stage] ?? 0;
    this._step = 0;
    if (!this.ctx) return;
    this._fadeMusicVoices();
    this._nextNote = this.ctx.currentTime + 0.055;
    this._target(this._echoDelays[0].delayTime, this._beat * 0.75, 0.06);
    this._target(this._echoDelays[1].delayTime, this._beat * 1.25, 0.06);
    this._target(this.musicBus.gain, this._musicLevel(), 0.1);
  }

  update(state = {}, dt) {
    if (state.mode && state.mode !== this._scene) {
      this._scene = state.mode;
      if (this.ctx) this._target(this.musicBus.gain, this._musicLevel(), 0.11);
    }
    super.update(state.mode === 'quiz' ? { ...state, active: false } : state, dt);
  }

  _musicLevel() {
    return this.musicEnabled ? (musicLevels[this._scene] ?? 0.45) : 0;
  }

  _musicCutoff(speed, active) {
    if (this.raceStage === null) return super._musicCutoff(speed, active);
    if (this._scene === 'quiz') return 3800;
    return 5800 + Math.min(speed / 280, 1) * 2300 + this._boost * 850;
  }

  _scoreStep(step, time) {
    if (this.raceStage === null) super._scoreStep(step, time);
    else playRaceStep(this, this.raceStage, step, time);
  }

  cue(name, intensity = 1) {
    if (!['water', 'splash', 'combo', 'fever', 'capsule', 'driftBoost'].includes(name)) return super.cue(name);
    if (!this.ctx || this._suspended || this.ctx.state !== 'running') return;
    const at = this.ctx.currentTime + 0.005;
    const cd = { water: 0.12, splash: 0.12, combo: 0.09, fever: 0.5, capsule: 0.15, driftBoost: 0.18 }[name] || 0.12;
    if (at - (this._lastCue.get(name) ?? -100) < cd) return;
    this._lastCue.set(name, at);
    if (name === 'water' || name === 'splash') {
      this._noiseHit(at, name === 'water' ? 0.12 : 0.19, name === 'water' ? 0.065 : 0.09,
        'bandpass', name === 'water' ? 1700 : 900, this.fxBus);
      return;
    }
    if (name === 'combo') {
      const pent = [74, 77, 79, 81, 84, 86, 89, 93];
      const base = pent[Math.min(pent.length - 1, Math.max(0, Math.round(intensity) - 1))];
      this._tone(base + this._cueTranspose, at, 0.09, 0.095, 'triangle', this.fxBus, { release: 0.18, echo: true });
      this._tone(base + 7 + this._cueTranspose, at + 0.045, 0.11, 0.065, 'sine', this.fxBus, { release: 0.22, echo: true });
      return;
    }
    if (name === 'fever') {
      [74, 78, 81, 86, 90, 93].forEach((n, i) =>
        this._tone(n + this._cueTranspose, at + i * 0.042, 0.24, 0.075, 'triangle', this.fxBus, { release: 0.38, echo: true, pan: (i - 2.5) * 0.2 }));
      return;
    }
    if (name === 'capsule') {
      [79, 83, 86, 91].forEach((n, i) =>
        this._tone(n + this._cueTranspose, at + i * 0.038, 0.18, 0.085, 'sine', this.fxBus, { release: 0.28, echo: true }));
      return;
    }
    if (name === 'driftBoost') {
      const osc = this._tone(52 + this._cueTranspose, at, 0.22, 0.09, 'sawtooth', this.fxBus,
        { release: 0.24, filter: { frequency: 650, endFrequency: 2400, Q: 1.4 } });
      if (osc) osc.frequency.exponentialRampToValueAtTime(340, at + 0.22);
      this._noiseHit(at, 0.24, 0.075, 'bandpass', 1500, this.fxBus);
    }
  }
}
