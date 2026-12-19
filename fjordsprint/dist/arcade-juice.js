/**
 * Arcade combo, fever, drift-release mini-turbo, air-time trick bonuses,
 * and floating callout queue for Fjordsprint.
 * Pure state module — zero DOM or Three.js dependencies.
 */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const COMBO_TIERS = [1, 2, 3, 4, 5, 8];
export const FEVER_THRESHOLD = 4;
export const COMBO_DURATION = 6.5;

export function createArcadeJuice() {
  return {
    combo: 0,
    multiplier: 1,
    maxCombo: 0,
    comboTimer: 0,
    fever: false,
    feverTime: 0,
    driftCharge: 0,       // seconds of clean drift held
    driftStage: 0,        // 0 = none, 1 = blue, 2 = orange, 3 = cyan
    airPeak: 0,           // peak air height during current jump
    airDuration: 0,       // elapsed seconds airborne
    bonusJuice: 0,        // extra juice awarded by tricks/combos
    bonusScore: 0,        // arcade style score bonus
    shake: 0,             // camera micro-shake intensity (0..1)
    flash: 0,             // screen accent flash (0..1)
    flashKind: 'cyan',    // 'cyan' | 'gold' | 'fever' | 'hit'
    callouts: [],         // [{ id, text, sub, kind, life, maxLife }]
    _nextId: 1,
  };
}

export function multiplierForCombo(combo) {
  if (combo <= 0) return 1;
  const idx = Math.min(COMBO_TIERS.length - 1, Math.floor(combo / 2));
  return COMBO_TIERS[idx];
}

export function pushCallout(state, text, sub = '', kind = 'cyan', duration = 1.6) {
  if (!state) return;
  state.callouts.push({
    id: state._nextId++,
    text,
    sub,
    kind,
    life: duration,
    maxLife: duration,
  });
  if (state.callouts.length > 4) state.callouts.shift();
}

export function registerAction(state, { label, juice = 0, score = 100, shake = 0.18, kind = 'cyan', audioCue = 'combo' } = {}) {
  if (!state) return { events: [] };
  const events = [];
  const wasFever = state.fever;

  state.combo++;
  if (state.combo > state.maxCombo) state.maxCombo = state.combo;
  state.multiplier = multiplierForCombo(state.combo);
  state.comboTimer = COMBO_DURATION;
  state.fever = state.multiplier >= FEVER_THRESHOLD;

  const bonusJ = juice > 0 ? juice : 0;
  state.bonusJuice += bonusJ;
  state.bonusScore += Math.round(score * state.multiplier);
  state.shake = Math.min(1, Math.max(state.shake, shake));
  state.flash = Math.min(1, Math.max(state.flash, kind === 'gold' ? 0.65 : 0.35));
  state.flashKind = state.fever ? 'fever' : kind;

  if (label) {
    const sub = state.multiplier > 1 ? `x${state.multiplier} KOMBO` : '';
    pushCallout(state, label, sub, state.fever ? 'fever' : kind, 1.65);
  }
  if (audioCue) events.push({ type: audioCue, multiplier: state.multiplier });

  if (!wasFever && state.fever) {
    state.feverTime = Math.max(state.feverTime, 0.01);
    pushCallout(state, 'FLYTFEBER!', `x${state.multiplier} POENG & BOOST`, 'fever', 2.2);
    state.shake = Math.min(1, Math.max(state.shake, 0.55));
    state.flash = 0.85;
    state.flashKind = 'fever';
    events.push({ type: 'fever', multiplier: state.multiplier });
  }

  return { events, multiplier: state.multiplier, fever: state.fever };
}

export function registerCrash(state) {
  if (!state) return;
  state.shake = Math.min(1, Math.max(state.shake, 0.65));
  state.flash = 0.45;
  state.flashKind = 'hit';
  if (state.combo > 0) {
    state.combo = Math.floor(state.combo * 0.5);
    state.multiplier = multiplierForCombo(state.combo);
    state.fever = state.multiplier >= FEVER_THRESHOLD;
    state.comboTimer = state.combo > 0 ? COMBO_DURATION * 0.6 : 0;
  }
  state.driftCharge = 0;
  state.driftStage = 0;
}

export function stepArcadeJuice(state, car, before, dt) {
  const events = [];
  if (!state || !Number.isFinite(dt) || dt <= 0) return events;

  // Decay screen effects & floating callouts
  state.shake = Math.max(0, state.shake - dt * 2.8);
  state.flash = Math.max(0, state.flash - dt * 2.2);
  for (let i = state.callouts.length - 1; i >= 0; i--) {
    state.callouts[i].life -= dt;
    if (state.callouts[i].life <= 0) state.callouts.splice(i, 1);
  }

  // Combo decay timer
  if (state.comboTimer > 0) {
    state.comboTimer = Math.max(0, state.comboTimer - dt);
    if (state.comboTimer <= 0) {
      state.combo = 0;
      state.multiplier = 1;
      state.fever = false;
    }
  }
  if (state.fever) state.feverTime += dt;

  // Drift-release mini-turbo charge
  const driftingNow = car.drift > 0.32 && car.air < 0.15 && car.speed > 18;
  if (driftingNow) {
    state.driftCharge = Math.min(2.4, state.driftCharge + dt);
    state.driftStage = state.driftCharge >= 1.6 ? 3 : state.driftCharge >= 0.95 ? 2 : state.driftCharge >= 0.45 ? 1 : 0;
  } else if (state.driftCharge >= 0.55) {
    const stage = state.driftStage;
    const boostAdd = stage === 3 ? 22 : stage === 2 ? 15 : 9;
    const turboSec = stage === 3 ? 1.45 : stage === 2 ? 0.95 : 0.45;
    const juiceAdd = stage === 3 ? 3 : stage === 2 ? 2 : 1;
    car.boost = Math.min(100, (car.boost || 0) + boostAdd);
    car.turbo = Math.max(car.turbo || 0, turboSec);
    const res = registerAction(state, {
      label: stage === 3 ? `SUPERDRIFT! +${boostAdd}%` : stage === 2 ? `DRIFT-BOOST! +${boostAdd}%` : `GLID! +${boostAdd}%`,
      juice: juiceAdd,
      score: 120 * stage,
      shake: 0.22 + stage * 0.08,
      kind: stage >= 2 ? 'gold' : 'cyan',
      audioCue: 'driftBoost',
    });
    events.push({ type: 'drift-boost', stage, juice: juiceAdd, boostAdd }, ...res.events);
    state.driftCharge = 0;
    state.driftStage = 0;
  } else {
    state.driftCharge = Math.max(0, state.driftCharge - dt * 1.5);
    state.driftStage = 0;
  }

  // Air-time tracking & clean landing trick bonus
  if (car.air > 0.18) {
    state.airDuration += dt;
    state.airPeak = Math.max(state.airPeak, car.air);
  } else if (before && before.air > 0.18 && state.airDuration >= 0.42) {
    const bigAir = state.airDuration >= 0.95 || state.airPeak >= 4.5;
    const juiceAdd = bigAir ? 4 : 2;
    const boostAdd = bigAir ? 16 : 8;
    car.boost = Math.min(100, (car.boost || 0) + boostAdd);
    const res = registerAction(state, {
      label: bigAir ? `STORT HOPP! ${state.airDuration.toFixed(1)} s` : `LUFTSVEV! ${state.airDuration.toFixed(1)} s`,
      juice: juiceAdd,
      score: bigAir ? 260 : 130,
      shake: bigAir ? 0.42 : 0.24,
      kind: bigAir ? 'gold' : 'cyan',
      audioCue: 'combo',
    });
    events.push({ type: 'air-bonus', bigAir, duration: state.airDuration, juice: juiceAdd }, ...res.events);
    state.airDuration = 0;
    state.airPeak = 0;
  } else if (car.air <= 0.18) {
    state.airDuration = 0;
    state.airPeak = 0;
  }

  return events;
}
