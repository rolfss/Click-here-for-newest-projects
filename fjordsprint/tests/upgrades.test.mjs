import test from 'node:test';
import assert from 'node:assert/strict';
import {courses, Track} from '../dist/tracks.js';
import {initialState, stepCar} from '../dist/rally-physics.js';
import {aimTarget, createChallenge, stepChallenge, CANNON_MAX_YAW} from '../dist/rally-rules.js';
import {createFjordEvents, stepFjordEvents} from '../dist/fjord-events.js';
import {createArcadeJuice, registerAction, registerCrash, stepArcadeJuice} from '../dist/arcade-juice.js';

test('All three tracks are scaled ~1.8x longer', () => {
  const fjord = new Track(courses[0]);
  const pass = new Track(courses[1]);
  const aurora = new Track(courses[2]);
  assert.ok(fjord.length > 5000, `Expected fjord > 5000m, got ${fjord.length}`);
  assert.ok(pass.length > 6000, `Expected pass > 6000m, got ${pass.length}`);
  assert.ok(aurora.length > 6000, `Expected aurora > 6000m, got ${aurora.length}`);
});

test('Water cannon supports wide swivel aim and fast tracking', () => {
  const t = new Track(courses[0]);
  const game = createChallenge(t, 0);
  const car = {...initialState(), s: 100, x: 0, heading: 0, speed: 40};
  const troll = game.trolls[0];
  troll.s = 140;
  troll.x = 18; // ~0.42 rad off nose — outside old 0.16 cone, inside new cone!
  troll.phase = 'active';
  assert.equal(aimTarget(game, car, 0)?.id, troll.id);
  const ev = stepChallenge(game, car, {s: 99, x: 0}, {fire: true, aim: 0.4}, 1/60, {assist: true});
  assert.ok(ev.some(e => e.type === 'water'));
  assert.ok(Math.abs(game.aimYaw) <= CANNON_MAX_YAW);
  assert.ok(game.aimYaw > 0.05);
});

test('Natural chassis weight transfer updates rollVel, pitchVel, and roadRipple', () => {
  const t = new Track(courses[0]);
  const car = {...initialState(), s: 200, speed: 55};
  for (let i = 0; i < 30; i++) stepCar(car, {throttle: 1, steer: 0.8}, 1/120, t, {assist: true});
  assert.ok(Math.abs(car.roll) > 0.01);
  assert.ok(Math.abs(car.pitch) > 0.001);
  assert.ok(Math.abs(car.roadRipple) > 0);
});

test('Fjord events reward golden archive capsules and crosswind mastery', () => {
  const t = new Track(courses[0]);
  const fjord = createFjordEvents(t, 42);
  assert.ok(fjord.capsules.length >= 4);
  const cap = fjord.capsules[0];
  const car = {...initialState(), s: cap.s + 0.5, x: cap.x, speed: 40, boost: 20};
  const res = stepFjordEvents(fjord, car, {s: cap.s - 1, x: cap.x}, {steer: 0}, 1/60);
  assert.ok(res.events.some(e => e.type === 'capsule'));
  assert.ok(car.boost >= 60);
  assert.ok(car.turbo >= 2);
  // Test crosswind mastery reward
  fjord.activeWind = {kind: 'crosswind', dir: 1, left: 4, duration: 4, counterTime: 0, rewardGiven: false};
  let mastered = false;
  for (let i = 0; i < 80; i++) {
    const r = stepFjordEvents(fjord, car, {s: car.s}, {steer: -1}, 1/60);
    if (r.events.some(e => e.type === 'wind-mastery')) mastered = true;
  }
  assert.ok(mastered);
});

test('Arcade juice escalates combo, triggers FLYTFEBER, and softens crashes', () => {
  const arcade = createArcadeJuice();
  for (let i = 0; i < 6; i++) registerAction(arcade, {label: 'TEST', juice: 1, score: 100});
  assert.ok(arcade.multiplier >= 4);
  assert.equal(arcade.fever, true);
  assert.ok(arcade.bonusScore > 600);
  assert.ok(arcade.callouts.length > 0);
  const prevCombo = arcade.combo;
  registerCrash(arcade);
  assert.equal(arcade.combo, Math.floor(prevCombo * 0.5));
});

test('Drift-release mini-turbo and air-time bonus fire cleanly', () => {
  const arcade = createArcadeJuice();
  const car = {...initialState(), speed: 45, drift: 0.8, air: 0, boost: 20};
  for (let i = 0; i < 65; i++) stepArcadeJuice(arcade, car, {air: 0}, 1/60);
  assert.ok(arcade.driftStage >= 2);
  car.drift = 0;
  const ev = stepArcadeJuice(arcade, car, {air: 0}, 1/60);
  assert.ok(ev.some(e => e.type === 'drift-boost'));
  assert.ok(car.boost > 20);
  assert.ok(car.turbo > 0);
  // Air-time landing trick bonus
  car.air = 2.5;
  for (let i = 0; i < 40; i++) stepArcadeJuice(arcade, car, {air: 2.5}, 1/60);
  car.air = 0;
  const land = stepArcadeJuice(arcade, car, {air: 2.5}, 1/60);
  assert.ok(land.some(e => e.type === 'air-bonus'));
});
