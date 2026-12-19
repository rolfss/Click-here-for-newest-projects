/**
 * Pure 6-DOF Arcade Spaceship Physics, Orbital Gravity Slingshots,
 * Barrel Roll Dash, Magnetic Tractor Beam, and Plasma Bolt simulation.
 * Zero DOM or Three.js dependencies.
 */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function noseVector(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
}

export function createShip(course) {
  const start = course.at(0);
  const f = start.forward;
  const initYaw = Math.atan2(-f[0], -f[2]);
  const initPitch = Math.asin(clamp(f[1], -0.95, 0.95));
  return {
    pos: [start.p[0], start.p[1], start.p[2]],
    vel: [f[0] * 60, f[1] * 60, f[2] * 60],
    yaw: initYaw,
    pitch: initPitch,
    roll: 0,
    yawRate: 0,
    pitchRate: 0,
    speed: 60,
    energy: 80,           // Overdrive boost fuel (0..100)
    boosting: false,
    overdrive: 0,         // Super-speed timer (warp surge)
    barrelCooldown: 0,
    barrelTimer: 0,
    barrelDir: 1,
    slingshotBody: null,
    slingshotCharge: 0,   // 0..1 charging inside planet gravity well
    slingshotPrime: 0,    // window after exiting well
    shieldHit: 0,         // invulnerable flash timer
    progressS: 0,
    nextGateIndex: 0,
    checkpoint: 0,
    time: 0,
    crashes: 0,
    gatesHit: 0,
    shortcutsHit: 0,
    orbsCollected: 0,
    dronesDestroyed: 0,
    slingshotsUsed: 0,
    maxSpeed: 60,
    finished: false,
    shots: [],            // { p:[x,y,z], v:[x,y,z], life }
    fireCooldown: 0,
  };
}

export function stepShip(ship, input, dt, course, settings = {}) {
  const events = [];
  if (!ship || !course || !Number.isFinite(dt) || dt <= 0 || ship.finished) return events;

  const assist = settings.assist !== false;
  const fever = !!settings.fever;
  ship.time += dt;
  ship.barrelCooldown = Math.max(0, ship.barrelCooldown - dt);
  ship.shieldHit = Math.max(0, ship.shieldHit - dt);
  ship.overdrive = Math.max(0, ship.overdrive - dt);
  ship.slingshotPrime = Math.max(0, ship.slingshotPrime - dt);
  ship.fireCooldown = Math.max(0, ship.fireCooldown - dt);

  // Combine keyboard turn + pointer offset
  const rawYaw = clamp((input.yaw || 0) + (input.aimYaw || 0), -1.35, 1.35);
  const rawPitch = clamp((input.pitch || 0) + (input.aimPitch || 0), -1.25, 1.25);

  const yawAccel = 2.65;
  const pitchAccel = 2.15;
  ship.yawRate += (-rawYaw * yawAccel - ship.yawRate) * Math.min(1, dt * 8.5);
  ship.pitchRate += (rawPitch * pitchAccel - ship.pitchRate) * Math.min(1, dt * 8.5);

  // Subtle horizon leveling when player isn't actively pitching (keeps 3D flight intuitive)
  if (Math.abs(rawPitch) < 0.08 && assist) {
    ship.pitch += (0 - ship.pitch) * Math.min(1, dt * 0.45);
  }

  // Soft assist nudge toward upcoming active gate only when assist is enabled and pilot isn't turning hard
  const activeGate = course.gates.find((g) => !g.passed && !g.shortcut && g.s > ship.progressS - 10);
  if (assist && activeGate && Math.abs(rawYaw) < 0.2 && Math.abs(rawPitch) < 0.2) {
    const dx = activeGate.p[0] - ship.pos[0];
    const dy = activeGate.p[1] - ship.pos[1];
    const dz = activeGate.p[2] - ship.pos[2];
    const dist = Math.hypot(dx, dy, dz) || 1;
    if (dist < 420) {
      const targetYaw = Math.atan2(-dx, -dz);
      let dYaw = targetYaw - ship.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      const targetPitch = Math.asin(clamp(dy / dist, -0.9, 0.9));
      ship.yaw += clamp(dYaw, -0.3, 0.3) * dt * 0.9;
      ship.pitch += clamp(targetPitch - ship.pitch, -0.25, 0.25) * dt * 0.9;
    }
  }

  ship.yaw += ship.yawRate * dt;
  ship.pitch = clamp(ship.pitch + ship.pitchRate * dt, -1.12, 1.12);

  // Barrel Roll Dash trigger
  if (input.rollDash && ship.barrelCooldown <= 0 && ship.energy >= 12) {
    ship.barrelTimer = 0.42;
    ship.barrelCooldown = 1.05;
    ship.barrelDir = rawYaw >= 0 ? -1 : 1;
    ship.energy = Math.max(0, ship.energy - 12);
    // Lateral + forward burst impulse
    const n = noseVector(ship.yaw, ship.pitch);
    const rx = Math.cos(ship.yaw), rz = -Math.sin(ship.yaw);
    ship.vel[0] += rx * -ship.barrelDir * 38 + n[0] * 26;
    ship.vel[2] += rz * -ship.barrelDir * 38 + n[2] * 26;
    events.push({ type: 'barrel-roll' });
  }

  // Expressive banking roll
  const targetRoll = -ship.yawRate * 0.46;
  if (ship.barrelTimer > 0) {
    ship.barrelTimer = Math.max(0, ship.barrelTimer - dt);
    const p = 1 - ship.barrelTimer / 0.42;
    ship.roll = targetRoll + ship.barrelDir * Math.PI * 2 * p;
  } else {
    ship.roll += (targetRoll - ship.roll) * Math.min(1, dt * 8);
  }

  // Overdrive / Boost logic
  const wantBoost = !!input.boost && ship.energy > 1;
  ship.boosting = wantBoost || ship.overdrive > 0;
  if (wantBoost && ship.overdrive <= 0) {
    ship.energy = Math.max(0, ship.energy - (fever ? 14 : 21) * dt);
  } else if (!wantBoost) {
    ship.energy = Math.min(100, ship.energy + (fever ? 12 : 7.5) * dt);
  }

  // Engine speed envelope (units ~ m/s scale -> displayed *12 as km/h or *1500 km/t space telemetry!)
  const baseCruise = 92;
  const targetSpeed = ship.overdrive > 0
    ? 235
    : wantBoost
      ? 188
      : input.throttle > 0.1
        ? 136
        : input.brake > 0.1
          ? 48
          : baseCruise;

  const nose = noseVector(ship.yaw, ship.pitch);
  const currentSpd = Math.hypot(ship.vel[0], ship.vel[1], ship.vel[2]) || 1;
  const newSpd = currentSpd + (targetSpeed - currentSpd) * Math.min(1, dt * (ship.boosting ? 4.2 : 2.3));

  // Blend velocity vector smoothly toward nose direction (arcade space drift/grip feel)
  const dirBlend = Math.min(1, dt * (assist ? 5.6 : 4.2));
  const vx = (ship.vel[0] / currentSpd) * (1 - dirBlend) + nose[0] * dirBlend;
  const vy = (ship.vel[1] / currentSpd) * (1 - dirBlend) + nose[1] * dirBlend;
  const vz = (ship.vel[2] / currentSpd) * (1 - dirBlend) + nose[2] * dirBlend;
  const vLen = Math.hypot(vx, vy, vz) || 1;
  ship.vel[0] = (vx / vLen) * newSpd;
  ship.vel[1] = (vy / vLen) * newSpd;
  ship.vel[2] = (vz / vLen) * newSpd;

  // Orbital Gravity Slingshot Physics!
  let insideBody = null;
  for (const body of course.bodies) {
    const dx = body.pos[0] - ship.pos[0];
    const dy = body.pos[1] - ship.pos[1];
    const dz = body.pos[2] - ship.pos[2];
    const dist = Math.hypot(dx, dy, dz);

    // Discover planet for Explorer Codex as pilot approaches!
    if (!body.discovered && dist < body.gravityRadius * 1.45) {
      body.discovered = true;
      events.push({ type: 'discover', body });
    }

    if (dist < body.gravityRadius && dist > body.radius + 6) {
      insideBody = body;
      const strength = (1 - (dist - body.radius) / (body.gravityRadius - body.radius)) * body.gravityPull;
      // Gentle tangential + radial orbital assist curve
      ship.vel[0] += (dx / dist) * strength * 42 * dt;
      ship.vel[1] += (dy / dist) * strength * 42 * dt;
      ship.vel[2] += (dz / dist) * strength * 42 * dt;

      if (!body.slingshotDone) {
        ship.slingshotBody = body;
        ship.slingshotCharge = Math.min(1, ship.slingshotCharge + dt * 0.95);
        ship.energy = Math.min(100, ship.energy + dt * 16);
      }

      // Trigger full Orbital Slingshot when hitting boost insidecharged gravity well!
      if (ship.slingshotCharge >= 0.45 && wantBoost && !body.slingshotDone) {
        body.slingshotDone = true;
        ship.slingshotsUsed++;
        ship.overdrive = Math.max(ship.overdrive, 2.2);
        ship.energy = Math.min(100, ship.energy + 35);
        ship.slingshotCharge = 0;
        ship.slingshotBody = null;
        events.push({ type: 'slingshot', body });
      }
    }

    // Soft atmospheric bounce shield if pilot clips planet surface
    if (dist < body.radius + 7 && ship.shieldHit <= 0) {
      ship.shieldHit = 0.9;
      ship.crashes++;
      const nx = -dx / (dist || 1), ny = -dy / (dist || 1), nz = -dz / (dist || 1);
      ship.pos[0] = body.pos[0] + nx * (body.radius + 10);
      ship.pos[1] = body.pos[1] + ny * (body.radius + 10);
      ship.pos[2] = body.pos[2] + nz * (body.radius + 10);
      ship.vel[0] = nx * 70 + nose[0] * 40;
      ship.vel[1] = ny * 70 + nose[1] * 40;
      ship.vel[2] = nz * 70 + nose[2] * 40;
      events.push({ type: 'shield-hit', reason: body.id });
    }
  }
  if (!insideBody && ship.slingshotCharge > 0) {
    // Exiting well with >55% charge still grants a clean passive slingshot burst!
    if (ship.slingshotCharge >= 0.55 && ship.slingshotBody && !ship.slingshotBody.slingshotDone) {
      ship.slingshotBody.slingshotDone = true;
      ship.slingshotsUsed++;
      ship.overdrive = Math.max(ship.overdrive, 1.55);
      ship.energy = Math.min(100, ship.energy + 22);
      events.push({ type: 'slingshot', body: ship.slingshotBody });
    }
    ship.slingshotCharge = 0;
    ship.slingshotBody = null;
  }

  // Advance position
  const prevPos = [...ship.pos];
  ship.pos[0] += ship.vel[0] * dt;
  ship.pos[1] += ship.vel[1] * dt;
  ship.pos[2] += ship.vel[2] * dt;

  // Soft corridor tether far out of bounds (>480m away from spline) so you never get lost in infinite void
  const nearest = course.nearestProgress(ship.pos);
  ship.progressS = Math.max(ship.progressS, nearest.s);
  if (nearest.dist > 440) {
    const anchor = course.at(ship.progressS);
    const pull = clamp((nearest.dist - 440) / 140, 0, 1) * dt * 2.4;
    ship.vel[0] += (anchor.p[0] - ship.pos[0]) * pull * 1.4;
    ship.vel[1] += (anchor.p[1] - ship.pos[1]) * pull * 1.4;
    ship.vel[2] += (anchor.p[2] - ship.pos[2]) * pull * 1.4;
  }

  ship.speed = Math.hypot(ship.vel[0], ship.vel[1], ship.vel[2]);
  if (ship.speed > ship.maxSpeed) ship.maxSpeed = ship.speed;

  // Fire Twin Plasma Bolts
  if (input.fire && ship.fireCooldown <= 0) {
    ship.fireCooldown = 0.14;
    const rx = Math.cos(ship.yaw), rz = -Math.sin(ship.yaw);
    const boltSpd = ship.speed + 260;
    for (const side of [-2.4, 2.4]) {
      ship.shots.push({
        p: [ship.pos[0] + rx * side + nose[0] * 3, ship.pos[1] - 0.3 + nose[1] * 3, ship.pos[2] + rz * side + nose[2] * 3],
        v: [nose[0] * boltSpd, nose[1] * boltSpd, nose[2] * boltSpd],
        life: 1.35,
      });
    }
    events.push({ type: 'laser' });
  }

  // Update Plasma Bolts & check Drone / Asteroid hits
  for (let i = ship.shots.length - 1; i >= 0; i--) {
    const s = ship.shots[i];
    s.life -= dt;
    s.p[0] += s.v[0] * dt;
    s.p[1] += s.v[1] * dt;
    s.p[2] += s.v[2] * dt;
    let hit = false;
    for (const d of course.drones) {
      if (!d.alive) continue;
      const dp = dronePosition(d, ship.time);
      if (Math.hypot(s.p[0] - dp[0], s.p[1] - dp[1], s.p[2] - dp[2]) < 12) {
        d.hp--;
        d.flash = 0.25;
        hit = true;
        if (d.hp <= 0) {
          d.alive = false;
          ship.dronesDestroyed++;
          ship.energy = Math.min(100, ship.energy + 22);
          events.push({ type: 'drone-kill', drone: d });
        } else {
          events.push({ type: 'drone-hit', drone: d });
        }
        break;
      }
    }
    if (!hit) {
      for (const ast of course.asteroids) {
        if (!ast.alive) continue;
        if (Math.hypot(s.p[0] - ast.p[0], s.p[1] - ast.p[1], s.p[2] - ast.p[2]) < ast.radius + 3.5) {
          ast.alive = false;
          hit = true;
          ship.energy = Math.min(100, ship.energy + 8);
          events.push({ type: 'asteroid-shatter', asteroid: ast });
          break;
        }
      }
    }
    if (hit || s.life <= 0) ship.shots.splice(i, 1);
  }

  // Update Drone flash timers & Asteroid collisions
  for (const d of course.drones) {
    if (d.flash > 0) d.flash = Math.max(0, d.flash - dt);
  }
  if (ship.barrelTimer <= 0 && ship.shieldHit <= 0) {
    for (const ast of course.asteroids) {
      if (!ast.alive) continue;
      const d = Math.hypot(ship.pos[0] - ast.p[0], ship.pos[1] - ast.p[1], ship.pos[2] - ast.p[2]);
      if (d < ast.radius + 3.2) {
        ast.alive = false;
        ship.shieldHit = 0.8;
        ship.crashes++;
        ship.vel[0] *= 0.62;
        ship.vel[1] *= 0.62;
        ship.vel[2] *= 0.62;
        events.push({ type: 'shield-hit', reason: 'asteroid' });
        break;
      }
    }
  }

  // Tractor Beam Orb Collection
  const magnetR = ship.barrelTimer > 0 || fever ? 30 : 18;
  for (const orb of course.orbs) {
    if (orb.collected) continue;
    const dx = ship.pos[0] - orb.p[0];
    const dy = ship.pos[1] - orb.p[1];
    const dz = ship.pos[2] - orb.p[2];
    const d = Math.hypot(dx, dy, dz);
    if (d < magnetR) {
      const pull = clamp(1 - d / magnetR, 0.15, 1) * dt * 11;
      orb.p[0] += dx * pull;
      orb.p[1] += dy * pull;
      orb.p[2] += dz * pull;
      if (d < 8.5) {
        orb.collected = true;
        ship.orbsCollected++;
        ship.energy = Math.min(100, ship.energy + (orb.golden ? 28 : 12));
        if (orb.golden) ship.overdrive = Math.max(ship.overdrive, 1.3);
        events.push({ type: 'orb', orb });
      }
    }
  }

  // Warp Gate Pass Detection (generous ring capture volume along flight segment)
  const midX = (prevPos[0] + ship.pos[0]) * 0.5;
  const midY = (prevPos[1] + ship.pos[1]) * 0.5;
  const midZ = (prevPos[2] + ship.pos[2]) * 0.5;
  for (const gate of course.gates) {
    if (gate.passed) continue;
    const d1 = Math.hypot(ship.pos[0] - gate.p[0], ship.pos[1] - gate.p[1], ship.pos[2] - gate.p[2]);
    const d2 = Math.hypot(midX - gate.p[0], midY - gate.p[1], midZ - gate.p[2]);
    if (Math.min(d1, d2) < gate.radius + 7) {
      gate.passed = true;
      ship.gatesHit++;
      if (gate.shortcut) ship.shortcutsHit++;
      ship.energy = Math.min(100, ship.energy + (gate.shortcut ? 35 : 18));
      ship.overdrive = Math.max(ship.overdrive, gate.shortcut ? 1.8 : 0.75);
      events.push({ type: 'gate', gate });
    }
  }

  // Relay Checkpoint Triggers
  while (ship.checkpoint < course.checkpoints.length && ship.progressS >= course.checkpoints[ship.checkpoint]) {
    ship.checkpoint++;
    events.push({ type: 'checkpoint', checkpoint: ship.checkpoint });
  }

  // Finish Line
  if (ship.progressS >= course.length - 45) {
    ship.finished = true;
    events.push({ type: 'finish' });
  }

  return events;
}

export function dronePosition(d, time) {
  const ang = time * 1.15 + d.phase;
  const ox = Math.cos(ang) * d.orbitR;
  const oy = Math.sin(ang * 1.3) * d.orbitR * 0.65;
  return [
    d.baseP[0] + d.right[0] * ox + d.up[0] * oy,
    d.baseP[1] + d.right[1] * ox + d.up[1] * oy,
    d.baseP[2] + d.right[2] * ox + d.up[2] * oy,
  ];
}

// Deterministic autopilot for automated race simulation & demo flights
export function createSolarAutopilot() {
  return (ship, course) => {
    const nextGate = course.gates.find((g) => !g.passed && !g.shortcut && g.s > ship.progressS - 10);
    const targetPt = nextGate ? nextGate.p : course.at(Math.min(course.length, ship.progressS + 180)).p;
    const dx = targetPt[0] - ship.pos[0];
    const dy = targetPt[1] - ship.pos[1];
    const dz = targetPt[2] - ship.pos[2];
    const dist = Math.hypot(dx, dy, dz) || 1;
    const desiredYaw = Math.atan2(-dx, -dz);
    let dYaw = desiredYaw - ship.yaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const desiredPitch = Math.asin(clamp(dy / dist, -0.9, 0.9));
    return {
      yaw: clamp(-dYaw * 2.2, -1, 1),
      pitch: clamp((desiredPitch - ship.pitch) * 2.4, -1, 1),
      throttle: 1,
      brake: 0,
      boost: ship.energy > 35,
      fire: false,
      rollDash: false,
    };
  };
}
