/**
 * Pure Arcade Combo, SOLSTORM (Fever), Discovery Codex & Callout Queue for SOLSPRINT.
 * Zero DOM or Three.js dependencies.
 */

const TIERS = [1, 2, 3, 4, 5, 8, 12];
export const SOLSTORM_THRESHOLD = 4;
export const COMBO_DECAY_SEC = 7.0;

export const PILOT_RANKS = [
  { name: 'Kadett', badge: '★', juice: 0, motto: 'Klar for første oppskyting i bane.' },
  { name: 'Navigatør', badge: '★★', juice: 35, motto: 'Leser solvind og banemekanikk med stø hånd.' },
  { name: 'Astropilot', badge: '★★★', juice: 75, motto: 'Tråkler gravitasjonsbrønner på millimeteren.' },
  { name: 'Kommandør', badge: '★★★★', juice: 120, motto: 'Behersker både plasma-skyts og solsystem-kunnskap.' },
  { name: 'Stjernekaptein', badge: '★★★★★', juice: 170, motto: 'Saturns ringer og Kuiperbeltet er som din egen bakgård.' },
  { name: 'Galakse-Legende', badge: '✦✦✦', juice: 230, motto: 'Selv Voyager-arkivet sender æreshelse til loggen din.' },
];

export function rankForJuice(juice) {
  let idx = 0;
  for (let i = 0; i < PILOT_RANKS.length; i++) {
    if (juice >= PILOT_RANKS[i].juice) idx = i;
  }
  return { index: idx, ...PILOT_RANKS[idx] };
}

export function createSolarArcade() {
  return {
    combo: 0,
    multiplier: 1,
    maxCombo: 0,
    comboTimer: 0,
    fever: false,
    score: 0,
    juice: 0,
    correct: 0,
    asked: 0,
    discovered: [],     // array of planet fact keys unlocked this run
    shake: 0,
    flash: 0,
    flashKind: 'cyan',
    callouts: [],
    _nextId: 1,
  };
}

function multFor(combo) {
  if (combo <= 0) return 1;
  return TIERS[Math.min(TIERS.length - 1, Math.floor(combo / 2))];
}

export function pushCallout(arcade, text, sub = '', kind = 'cyan', duration = 1.65) {
  if (!arcade) return;
  arcade.callouts.push({ id: arcade._nextId++, text, sub, kind, life: duration, maxLife: duration });
  if (arcade.callouts.length > 4) arcade.callouts.shift();
}

export function awardEvent(arcade, { label, juice = 0, points = 120, kind = 'cyan', shake = 0.2, audio = 'chime', sub = '' } = {}) {
  if (!arcade) return [];
  const cues = [];
  const wasFever = arcade.fever;

  arcade.combo++;
  if (arcade.combo > arcade.maxCombo) arcade.maxCombo = arcade.combo;
  arcade.multiplier = multFor(arcade.combo);
  arcade.comboTimer = COMBO_DECAY_SEC;
  arcade.fever = arcade.multiplier >= SOLSTORM_THRESHOLD;

  arcade.juice += juice;
  arcade.score += Math.round(points * arcade.multiplier);
  arcade.shake = Math.min(1, Math.max(arcade.shake, shake));
  arcade.flash = Math.min(1, Math.max(arcade.flash, kind === 'gold' ? 0.65 : 0.32));
  arcade.flashKind = arcade.fever ? 'fever' : kind;

  if (label) {
    const tag = sub || (arcade.multiplier > 1 ? `x${arcade.multiplier} KOMBO` : '');
    pushCallout(arcade, label, tag, arcade.fever ? 'fever' : kind, 1.7);
  }
  if (audio) cues.push({ type: audio, multiplier: arcade.multiplier });

  if (!wasFever && arcade.fever) {
    pushCallout(arcade, 'SOLSTORM!', `x${arcade.multiplier} HYPERKOMBO AKTIV`, 'fever', 2.2);
    arcade.shake = Math.min(1, Math.max(arcade.shake, 0.55));
    arcade.flash = 0.9;
    arcade.flashKind = 'fever';
    cues.push({ type: 'fever', multiplier: arcade.multiplier });
  }
  return cues;
}

export function registerShieldHit(arcade) {
  if (!arcade) return;
  arcade.shake = Math.min(1, Math.max(arcade.shake, 0.72));
  arcade.flash = 0.6;
  arcade.flashKind = 'hit';
  if (arcade.combo > 0) {
    arcade.combo = Math.floor(arcade.combo * 0.5);
    arcade.multiplier = multFor(arcade.combo);
    arcade.fever = arcade.multiplier >= SOLSTORM_THRESHOLD;
    arcade.comboTimer = arcade.combo > 0 ? COMBO_DECAY_SEC * 0.65 : 0;
  }
  pushCallout(arcade, 'SKJOLDTREFF', 'KOMBO HALVERT', 'hit', 1.35);
}

export function stepArcade(arcade, dt) {
  if (!arcade || !Number.isFinite(dt) || dt <= 0) return;
  arcade.shake = Math.max(0, arcade.shake - dt * 2.6);
  arcade.flash = Math.max(0, arcade.flash - dt * 2.0);
  for (let i = arcade.callouts.length - 1; i >= 0; i--) {
    arcade.callouts[i].life -= dt;
    if (arcade.callouts[i].life <= 0) arcade.callouts.splice(i, 1);
  }
  if (arcade.comboTimer > 0) {
    arcade.comboTimer = Math.max(0, arcade.comboTimer - dt);
    if (arcade.comboTimer <= 0) {
      arcade.combo = 0;
      arcade.multiplier = 1;
      arcade.fever = false;
    }
  }
}

export function computeFinalScore(arcade, ship, parSec) {
  const paceBonus = Math.max(0, Math.round((parSec - ship.time) * 65 + ship.time * 12));
  const cleanBonus = Math.max(0, 800 - ship.crashes * 200);
  const knowledgeBonus = arcade.correct * 450 + arcade.juice * 15;
  const total = arcade.score + paceBonus + cleanBonus + knowledgeBonus;
  return {
    total,
    rank: rankForJuice(arcade.juice),
    breakdown: {
      arcade: arcade.score,
      knowledge: knowledgeBonus,
      pace: paceBonus,
      clean: cleanBonus,
    },
  };
}
