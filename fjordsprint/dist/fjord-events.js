/** Dynamic random fjord events: Tailwind Surges, Crosswind Gusts, and Golden Archive Capsules.
 * Pure deterministic-when-seeded state module, independent of Three.js and DOM. */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createFjordEvents(track, seed = Date.now()) {
  let state = (seed >>> 0) || 1337;
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const capsules = [];
  const laneOptions = [-6.5, -3.5, 0, 3.5, 6.5];
  // Place golden risk-reward capsules along the 1.8x longer course
  const count = Math.max(4, Math.round(track.length / 850));
  for (let i = 0; i < count; i++) {
    const q = clamp(0.09 + (i * 0.82) / Math.max(1, count - 1) + (rand() - 0.5) * 0.04, 0.06, 0.94);
    const x = laneOptions[Math.floor(rand() * laneOptions.length)];
    capsules.push({ id: i, s: q * track.length, x, collected: false, age: 0 });
  }
  return {
    activeWind: null, // { kind: 'tailwind' | 'crosswind', dir: -1 | 0 | 1, left: number, duration: number, rewardGiven: boolean }
    nextWindAt: 16 + rand() * 10,
    windCount: 0,
    capsules,
    capsulesCollected: 0,
    windBonusCount: 0,
    _rand: rand,
  };
}

export function stepFjordEvents(fjord, car, before, input, dt) {
  const events = [];
  if (!fjord || !Number.isFinite(dt) || dt <= 0) return { events, windLateral: 0, tailwindBoost: 0 };

  let windLateral = 0;
  let tailwindBoost = 0;

  if (fjord.activeWind) {
    const w = fjord.activeWind;
    w.left -= dt;
    if (w.kind === 'tailwind') {
      tailwindBoost = 9.5;
    } else if (w.kind === 'crosswind') {
      windLateral = w.dir * 4.8 * Math.sin(clamp(w.left / w.duration, 0, 1) * Math.PI);
      // Reward countering the crosswind cleanly
      if (!w.rewardGiven && Math.sign(input.steer || 0) === -w.dir && car.speed > 18) {
        w.counterTime = (w.counterTime || 0) + dt;
        if (w.counterTime >= 1.1) {
          w.rewardGiven = true;
          fjord.windBonusCount++;
          car.boost = Math.min(100, car.boost + 25);
          events.push({ type: 'wind-mastery', juice: 4 });
        }
      }
    }
    if (w.left <= 0) {
      events.push({ type: 'wind-end', kind: w.kind });
      fjord.activeWind = null;
      fjord.nextWindAt = car.time + 18 + fjord._rand() * 14;
    }
  } else if (car.time >= fjord.nextWindAt && car.s < car.s + 1 && car.speed > 12) {
    const isTailwind = fjord._rand() < 0.55;
    const duration = isTailwind ? 5.5 + fjord._rand() * 2.5 : 4.5 + fjord._rand() * 2.0;
    const dir = isTailwind ? 0 : (fjord._rand() < 0.5 ? -1 : 1);
    fjord.activeWind = {
      kind: isTailwind ? 'tailwind' : 'crosswind',
      dir,
      left: duration,
      duration,
      counterTime: 0,
      rewardGiven: false,
    };
    fjord.windCount++;
    events.push({ type: 'wind-start', kind: fjord.activeWind.kind, dir });
  }

  for (const cap of fjord.capsules) {
    cap.age += dt;
    if (cap.collected) continue;
    if (before.s <= cap.s + 3.2 && car.s >= cap.s - 3.2 && Math.abs(car.x - cap.x) < 3.6 && car.air < 5) {
      cap.collected = true;
      fjord.capsulesCollected++;
      car.boost = Math.min(100, car.boost + 40);
      car.turbo = Math.max(car.turbo || 0, 2.2);
      events.push({ type: 'capsule', juice: 5, capsule: cap });
    }
  }

  return { events, windLateral, tailwindBoost };
}
