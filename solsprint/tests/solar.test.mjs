import test from 'node:test';
import assert from 'node:assert/strict';
import { SOLAR_SECTORS, PLANET_FACTS, SolarCourse, formatSolarTime } from '../dist/solar-courses.js';
import { createShip, stepShip, createSolarAutopilot, dronePosition } from '../dist/solar-physics.js';
import { SOLAR_QUESTIONS, SOLAR_SOURCES, createSolarDeck, drawSolarQuestion } from '../dist/solar-questions.js';
import { createSolarArcade, awardEvent, registerShieldHit, stepArcade, computeFinalScore } from '../dist/solar-arcade.js';

test('All 3 solar sectors construct cleanly with planets, gates, asteroids, and drones', () => {
  assert.equal(SOLAR_SECTORS.length, 3);
  assert.ok(Object.keys(PLANET_FACTS).length >= 11);
  for (const cfg of SOLAR_SECTORS) {
    const course = new SolarCourse(cfg);
    assert.ok(course.length > 5000, `${cfg.id} expected length > 5000`);
    assert.equal(course.checkpoints.length, 3);
    assert.ok(course.gates.some((g) => g.shortcut));
    assert.ok(course.bodies.length >= 3);
    assert.ok(course.asteroids.length > 30);
    assert.equal(course.drones.length, 10);
  }
});

test('All 36 astronomy questions have valid sources, explanations, and shuffled decks', () => {
  assert.equal(SOLAR_QUESTIONS.length, 36);
  const srcIds = new Set(SOLAR_SOURCES.map((s) => s.id));
  for (const q of SOLAR_QUESTIONS) {
    assert.equal(q.options.length, 3);
    assert.equal(new Set(q.options).size, 3);
    assert.ok(q.explanation.length > 25);
    assert.ok(srcIds.has(q.source), `Missing source: ${q.source}`);
  }
  const deck = createSolarDeck(1);
  const drawn = drawSolarQuestion(deck, true);
  assert.ok(drawn);
  assert.ok(drawn.correct >= 0 && drawn.correct <= 2);
});

test('Autopilot completes all 3 Solar System sectors cleanly with zero NaNs', () => {
  const dt = 1 / 60;
  const pilot = createSolarAutopilot();
  for (const cfg of SOLAR_SECTORS) {
    const course = new SolarCourse(cfg);
    const ship = createShip(course);
    for (let tick = 0; tick < 60 * 180 && !ship.finished; tick++) {
      stepShip(ship, pilot(ship, course), dt, course, { assist: true });
      assert.ok(ship.pos.every(Number.isFinite));
      assert.ok(Number.isFinite(ship.speed));
    }
    assert.equal(ship.finished, true, `${cfg.id} should finish cleanly`);
    assert.equal(ship.checkpoint, 3, `${cfg.id} should pass all 3 relays`);
    assert.ok(ship.gatesHit >= 8, `${cfg.id} gates hit: ${ship.gatesHit}`);
    assert.ok(course.bodies.some((b) => b.discovered), `${cfg.id} should discover planets`);
  }
});

test('Gravity slingshot charges inside planet well and fires Overdrive velocity', () => {
  const course = new SolarCourse(SOLAR_SECTORS[1]); // Jupiter is in sector 1
  const jup = course.bodies.find((b) => b.id === 'jupiter');
  assert.ok(jup);
  const ship = createShip(course);
  // Position ship inside Jupiter's gravity well
  ship.pos = [jup.pos[0] + jup.radius + 45, jup.pos[1], jup.pos[2]];
  let slung = false;
  for (let i = 0; i < 60; i++) {
    const evs = stepShip(ship, { yaw: 0, pitch: 0, throttle: 1, brake: 0, boost: i > 35 }, 1 / 60, course, { assist: false });
    if (evs.some((e) => e.type === 'slingshot')) slung = true;
  }
  assert.ok(slung, 'Should trigger orbital slingshot inside Jupiter well');
  assert.ok(ship.overdrive > 1.5);
  assert.ok(ship.slingshotsUsed >= 1);
});

test('Plasma cannons destroy patrolling Interference Drones and Barrel-Roll dodges', () => {
  const course = new SolarCourse(SOLAR_SECTORS[0]);
  const ship = createShip(course);
  const target = course.drones[0];
  const dp = dronePosition(target, ship.time);
  ship.pos = [dp[0], dp[1], dp[2] + 55];
  ship.yaw = 0;
  ship.pitch = 0;

  let killed = false;
  for (let i = 0; i < 90; i++) {
    const p = dronePosition(target, ship.time);
    ship.yaw = Math.atan2(-(p[0] - ship.pos[0]), -(p[2] - ship.pos[2]));
    const evs = stepShip(ship, { fire: true, rollDash: i === 5 }, 1 / 60, course, { assist: false });
    if (evs.some((e) => e.type === 'drone-kill')) killed = true;
  }
  assert.ok(killed, 'Plasma bolts should destroy targeted drone');
  assert.equal(target.alive, false);
});

test('SOLSTORM arcade combo escalates, triggers fever, and formats time accurately', () => {
  const arc = createSolarArcade();
  for (let i = 0; i < 6; i++) awardEvent(arc, { label: 'TEST', juice: 2, points: 100 });
  assert.ok(arc.multiplier >= 4);
  assert.equal(arc.fever, true);
  assert.equal(arc.juice, 12);
  const before = arc.combo;
  registerShieldHit(arc);
  assert.equal(arc.combo, Math.floor(before * 0.5));
  stepArcade(arc, 0.5);
  const course = new SolarCourse(SOLAR_SECTORS[0]);
  const ship = createShip(course);
  ship.time = 64.5;
  const summary = computeFinalScore(arc, ship, 88);
  assert.ok(summary.total > 1000);
  assert.equal(formatSolarTime(64.5), '01:04.50');
});
