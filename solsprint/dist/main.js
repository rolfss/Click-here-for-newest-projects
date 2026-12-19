import { SOLAR_SECTORS, SolarCourse, PLANET_FACTS, formatSolarTime } from './solar-courses.js';
import { createShip, stepShip, createSolarAutopilot } from './solar-physics.js';
import { createSolarDeck, drawSolarQuestion } from './solar-questions.js';
import { createSolarArcade, awardEvent, registerShieldHit, stepArcade, computeFinalScore } from './solar-arcade.js';
import { SolarWorld } from './solar-world.js';
import { SolarAudio } from './solar-audio.js';
import { SolarScores, openCodexModal, openBoardModal, updateCockpitHUD } from './solar-ui.js';

const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SAVE_KEY = 'solsprint-save-v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {}; } catch {}

const settings = {
  assist: true,
  quiz: true,
  mouseSteer: true,
  quality: navigator.maxTouchPoints > 0 ? 'low' : 'ultra',
  music: true,
  volume: 0.34,
  motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  ...(saved.settings || {}),
};

let pilot = saved.pilot || 'Kommandør';
const discovered = new Set(Array.isArray(saved.discovered) ? saved.discovered : []);
const bestTimes = saved.bestTimes || {};

if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
  document.body.classList.add('touch-ui');
}

const scores = new SolarScores();
const audio = new SolarAudio();
audio.setVolume(settings.volume);
audio.setMusic(settings.music);

let sectorIdx = 0;
let course = new SolarCourse(SOLAR_SECTORS[sectorIdx]);
let ship = createShip(course);
let arcade = createSolarArcade();
let deck = createSolarDeck(sectorIdx);
const world = new SolarWorld($('#game'), course, settings.quality);
const autopilot = createSolarAutopilot();

let mode = 'menu'; // menu | countdown | race | quiz | paused | results
let demoMode = false;
let countdown = 3;
let lastCount = 4;
let quizState = null;
let answerLog = [];
let discoveryCard = null;
let toastTimer = 0;
let mouseX = 0, mouseY = 0, mouseActive = false;
const keys = {};
const touch = {};

function persist() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      settings, pilot, discovered: [...discovered], bestTimes,
    }));
  } catch {}
}

function toast(msg, sec = 2.1) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  toastTimer = sec;
}

function setMode(next) {
  mode = next;
  const inRace = ['countdown', 'race', 'quiz', 'paused'].includes(next);
  $('#menu').classList.toggle('hidden', next !== 'menu');
  $('#hud').classList.toggle('hidden', !inRace);
  $('#reticle').classList.toggle('hidden', !inRace);
  $('#results').classList.toggle('hidden', next !== 'results');
  if (next !== 'quiz') $('#quiz').classList.add('hidden');
}

function renderMenu() {
  const cfg = SOLAR_SECTORS[sectorIdx];
  $('#sector-tag').textContent = cfg.difficulty;
  $('#sector-title').textContent = cfg.name;
  $('#sector-desc').textContent = cfg.description;
  $('#pilot-foot').textContent = `PILOT: ${pilot.toUpperCase()} · ${discovered.size}/${Object.keys(PLANET_FACTS).length} PLANETER OPPDAGET`;

  $('#sector-list').innerHTML = SOLAR_SECTORS.map((s, i) => {
    const best = bestTimes[s.id];
    return `<button class="sector-btn ${i === sectorIdx ? 'selected' : ''}" data-sec="${i}">
      <div><strong>${esc(s.name)}</strong><span>${esc(s.subtitle)}</span></div>
      <b>${best ? formatSolarTime(best) : 'NY BANE'}</b>
    </button>`;
  }).join('');

  document.querySelectorAll('[data-sec]').forEach((b) => {
    b.onclick = () => {
      sectorIdx = Number(b.dataset.sec);
      course = new SolarCourse(SOLAR_SECTORS[sectorIdx]);
      ship = createShip(course);
      world.build(course);
      audio.cue('chime', 1);
      renderMenu();
    };
  });
}

function startRun(isDemo = false) {
  demoMode = isDemo === true;
  audio.start();
  audio.setSector(SOLAR_SECTORS[sectorIdx].id);
  closeModal(false);

  course = new SolarCourse(SOLAR_SECTORS[sectorIdx]);
  ship = createShip(course);
  arcade = createSolarArcade();
  deck = createSolarDeck(sectorIdx);
  world.build(course);

  quizState = null;
  answerLog = [];
  discoveryCard = null;
  countdown = 2.6;
  lastCount = 3;
  setMode('countdown');
  $('#hud-sector').textContent = SOLAR_SECTORS[sectorIdx].name.toUpperCase();
  audio.cue('countdown');
}

function openModal(title, html) {
  $('#modal-content').innerHTML = `<h2 id="modal-title">${title}</h2>${html}`;
  $('#modal-backdrop').classList.remove('hidden');
  $('#modal').scrollTop = 0;
}

function closeModal(resume = true) {
  $('#modal-backdrop').classList.add('hidden');
  if (resume && mode === 'paused') {
    setMode(quizState ? 'quiz' : 'race');
    audio.start();
  }
}

function openSettings() {
  const prevMode = mode;
  if (['race', 'countdown', 'quiz'].includes(mode)) setMode('paused');
  openModal('Cockpit & Grafikk', `
    <div style="display:grid;gap:14px;margin:16px 0">
      <label style="display:flex;justify-content:space-between;align-items:center">
        <span><b>Grafikk</b><br><small style="color:var(--muted)">Ultra anbefales på RTX 5070 Ti / kraftig PC</small></span>
        <select id="set-qual" style="padding:8px 12px;border-radius:8px;background:#0d233d;color:#fff;border:1px solid var(--border)">
          <option value="ultra">Ultra (PC / RTX)</option>
          <option value="high">Høy</option>
          <option value="low">Ytelse / Mobil</option>
        </select>
      </label>
      <label style="display:flex;justify-content:space-between;align-items:center">
        <span><b>Flyassistent</b><br><small style="color:var(--muted)">Stabilisert horisont &amp; myk port-peiling</small></span>
        <input type="checkbox" id="set-assist">
      </label>
      <label style="display:flex;justify-content:space-between;align-items:center">
        <span><b>Musestyring i 3D</b><br><small style="color:var(--muted)">Styr nese opp/ned/side ved å flytte musen</small></span>
        <input type="checkbox" id="set-mouse">
      </label>
      <label style="display:flex;justify-content:space-between;align-items:center">
        <span><b>Kunnskapsreléer</b><br><small style="color:var(--muted)">Slow-mo spørsmål for warp-boost</small></span>
        <input type="checkbox" id="set-quiz">
      </label>
      <label style="display:flex;justify-content:space-between;align-items:center">
        <span><b>Rommusikk</b></span>
        <input type="checkbox" id="set-music">
      </label>
      <label style="display:flex;justify-content:space-between;align-items:center">
        <span><b>Lydnivå</b></span>
        <input type="range" id="set-vol" min="0" max="1" step="0.05">
      </label>
    </div>
    <button id="set-ok" class="primary">FERDIG</button>
  `);
  $('#set-qual').value = settings.quality;
  $('#set-assist').checked = settings.assist;
  $('#set-mouse').checked = settings.mouseSteer;
  $('#set-quiz').checked = settings.quiz;
  $('#set-music').checked = settings.music;
  $('#set-vol').value = settings.volume;

  $('#set-qual').onchange = (e) => { settings.quality = e.target.value; world.setQuality(settings.quality); persist(); };
  $('#set-assist').onchange = (e) => { settings.assist = e.target.checked; persist(); };
  $('#set-mouse').onchange = (e) => { settings.mouseSteer = e.target.checked; persist(); };
  $('#set-quiz').onchange = (e) => { settings.quiz = e.target.checked; persist(); };
  $('#set-music').onchange = (e) => { settings.music = e.target.checked; audio.setMusic(settings.music); persist(); };
  $('#set-vol').oninput = (e) => { settings.volume = Number(e.target.value); audio.setVolume(settings.volume); persist(); };
  $('#set-ok').onclick = () => {
    closeModal(prevMode !== 'menu');
    if (prevMode === 'menu') setMode('menu');
  };
}

function triggerQuiz(checkpointNum) {
  const expert = checkpointNum === 3;
  const q = drawSolarQuestion(deck, expert);
  if (!q) return;
  quizState = { q, num: checkpointNum, left: 18, max: 18, answered: false, after: 0 };
  setMode('quiz');
  $('#quiz').classList.remove('hidden');
  $('#quiz-title').textContent = `ORBITAL RELÉ 0${checkpointNum} · BULLET-TIME (KLOKKEN STÅR)`;
  $('#quiz-q').textContent = q.question;
  $('#quiz-exp').textContent = '';
  $('#skip-quiz').textContent = 'Hopp over →';
  $('#quiz-answers').innerHTML = q.options.map(
    (opt, i) => `<button data-qans="${i}"><kbd>${i + 1}</kbd><span>${esc(opt)}</span></button>`
  ).join('');
  document.querySelectorAll('[data-qans]').forEach((b) => (b.onclick = () => answerQuiz(+b.dataset.qans)));
}

function answerQuiz(choice) {
  if (mode !== 'quiz' || !quizState || quizState.answered) return;
  quizState.answered = true;
  quizState.after = 2.6;
  const ok = choice === quizState.q.correct;
  arcade.asked++;
  if (ok) {
    arcade.correct++;
    ship.energy = Math.min(100, ship.energy + 45);
    ship.overdrive = Math.max(ship.overdrive, 2.5);
    const cues = awardEvent(arcade, { label: 'RIKTIG! +18 JUICE · WARP!', juice: 18, points: 500, kind: 'gold', shake: 0.3, audio: 'correct' });
    cues.forEach((c) => audio.cue(c.type, c.multiplier));
    toast('RIKTIG SVAR · WARP-OVERDRIVE LADD!', 2.2);
  } else {
    audio.cue('wrong');
    toast('NOTERT TIL LOGGEN · FLY VIDERE', 1.8);
  }
  answerLog.push({ q: quizState.q, ok });
  document.querySelectorAll('[data-qans]').forEach((b, i) => {
    b.disabled = true;
    if (i === quizState.q.correct) b.classList.add('correct');
    else if (i === choice) b.classList.add('wrong');
  });
  $('#quiz-exp').textContent = quizState.q.explanation;
  $('#skip-quiz').textContent = 'Fortsett nå →';
}

function finishSector() {
  audio.cue('finish');
  setMode('results');
  const cfg = SOLAR_SECTORS[sectorIdx];
  const res = computeFinalScore(arcade, ship, cfg.medals[1]);

  if (!demoMode) {
    if (!bestTimes[cfg.id] || ship.time < bestTimes[cfg.id]) bestTimes[cfg.id] = ship.time;
    scores.add({ name: pilot, sector: cfg.id, score: res.total, timeMs: ship.time * 1000, rank: res.rank.name });
    persist();
  }

  $('#res-eye').textContent = `${demoMode ? 'AUTODEMO · ' : ''}${cfg.name.toUpperCase()}`;
  $('#res-title').textContent = ship.time <= cfg.medals[0] ? 'Gulltid gjennom sektoren!' : ship.time <= cfg.medals[1] ? 'Sølvtempo i bane!' : 'Oppdrag fullført!';
  $('#res-stats').innerHTML = `
    <div><strong>${formatSolarTime(ship.time)}</strong><span>TID</span></div>
    <div><strong>${new Intl.NumberFormat('nb-NO').format(res.total)}</strong><span>TOTALPOENG</span></div>
    <div><strong>${arcade.correct}/${arcade.asked}</strong><span>RIKTIGE SVAR</span></div>
    <div><strong>${ship.slingshotsUsed}</strong><span>SLYNGER · x${arcade.maxCombo} KOMBO</span></div>
  `;
  $('#res-rank').innerHTML = `Pilotgrad: <strong style="color:var(--gold)">${esc(res.rank.badge)} ${esc(res.rank.name)}</strong> — ${esc(res.rank.motto)} (${arcade.juice} Juice)`;
  const takeaways = [
    ...arcade.discovered.map((k) => PLANET_FACTS[k]).filter(Boolean).map((f) => `<li><b>${esc(f.name)}:</b> ${esc(f.summary)}</li>`),
    ...answerLog.map((a) => `<li><b>${esc(a.q.factTag)} (${a.ok ? '✓' : 'Logget'}):</b> ${esc(a.q.explanation)}</li>`),
  ];
  $('#res-learned').innerHTML = `<h3>Hva du utforsket og lærte på denne turen</h3>${takeaways.length ? `<ul>${takeaways.join('')}</ul>` : '<p style="margin:0;font-size:12px;color:var(--muted)">Fly forbi planeter og ta relé-spørsmål for å samle astronomiske funn i loggen.</p>'}`;
  $('#res-next').classList.toggle('hidden', sectorIdx >= SOLAR_SECTORS.length - 1);
}

function readInput() {
  let yaw = (keys.KeyD || keys.ArrowRight || touch.right ? 1 : 0) - (keys.KeyA || keys.ArrowLeft || touch.left ? 1 : 0);
  // Up arrow climbs (+1), Down dives (-1). W gives throttle OR mild climb if holding W + no arrows
  let pitch = (keys.ArrowUp || touch.up ? 1 : 0) - (keys.ArrowDown || touch.down ? 1 : 0);
  const throttle = keys.KeyW ? 1 : 0;
  const brake = Number(!!keys.KeyS);
  const boost = !!(keys.ShiftLeft || keys.ShiftRight || touch.boost);
  const fire = !!(keys.KeyE || touch.fire);
  const rollDash = !!(keys.Space || keys.KeyF || touch.roll);

  let aimYaw = 0, aimPitch = 0;
  if (settings.mouseSteer && mouseActive) {
    aimYaw = clamp(mouseX * 1.15, -1, 1);
    aimPitch = clamp(-mouseY * 0.95, -1, 1);
  }
  return { yaw, pitch, throttle, brake, boost, fire, rollDash, aimYaw, aimPitch };
}

function handleShipEvents(evs) {
  for (const ev of evs) {
    if (ev.type === 'gate') {
      const cues = awardEvent(arcade, {
        label: ev.gate.shortcut ? 'SNARVEI-PORT!' : 'WARP-PORT!',
        juice: ev.gate.shortcut ? 4 : 2,
        points: ev.gate.shortcut ? 300 : 140,
        kind: ev.gate.shortcut ? 'gold' : 'cyan',
        shake: ev.gate.shortcut ? 0.35 : 0.16,
        audio: 'chime',
      });
      cues.forEach((c) => audio.cue(c.type, c.multiplier));
    } else if (ev.type === 'slingshot') {
      const name = PLANET_FACTS[ev.body.factKey]?.name || ev.body.id;
      const cues = awardEvent(arcade, {
        label: `GRAVITASJONSSLYNGE · ${name.toUpperCase()}!`,
        juice: 5,
        points: 400,
        kind: 'gold',
        shake: 0.45,
        audio: 'slingshot',
      });
      cues.forEach((c) => audio.cue(c.type, c.multiplier));
    } else if (ev.type === 'drone-kill') {
      const cues = awardEvent(arcade, { label: 'DRONE SKUTT NED!', juice: 3, points: 240, kind: 'gold', shake: 0.32, audio: 'droneKill' });
      cues.forEach((c) => audio.cue(c.type, c.multiplier));
    } else if (ev.type === 'orb') {
      const cues = awardEvent(arcade, {
        label: ev.orb.golden ? 'GULLKAPSSEL · WARP!' : '',
        juice: ev.orb.golden ? 3 : 1,
        points: ev.orb.golden ? 180 : 60,
        kind: ev.orb.golden ? 'gold' : 'cyan',
        shake: ev.orb.golden ? 0.2 : 0.05,
        audio: 'orb',
      });
      cues.forEach((c) => audio.cue(c.type, c.multiplier));
    } else if (ev.type === 'barrel-roll') {
      audio.cue('barrelRoll');
    } else if (ev.type === 'laser') {
      audio.cue('laser');
    } else if (ev.type === 'discover') {
      const key = ev.body.factKey;
      if (!discovered.has(key)) {
        discovered.add(key);
        persist();
      }
      if (!arcade.discovered.includes(key)) arcade.discovered.push(key);
      discoveryCard = { key, left: 5.5 };
      audio.cue('discover');
    } else if (ev.type === 'shield-hit') {
      registerShieldHit(arcade);
      audio.cue('shieldHit');
    } else if (ev.type === 'checkpoint') {
      audio.cue('checkpoint');
      if (settings.quiz) triggerQuiz(ev.checkpoint);
    } else if (ev.type === 'finish') {
      finishSector();
      return;
    }
  }
}

let lastT = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
  lastT = now;

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) $('#toast').classList.remove('show');
  }
  if (discoveryCard && discoveryCard.left > 0) {
    discoveryCard.left -= dt;
  }

  if (mode === 'countdown') {
    countdown -= dt;
    const n = Math.ceil(countdown);
    if (n !== lastCount && n > 0) {
      lastCount = n;
      audio.cue('countdown');
    }
    $('#countdown').textContent = n > 0 ? String(n) : 'WARP!';
    if (countdown <= 0) {
      $('#countdown').textContent = '';
      setMode('race');
      audio.cue('go');
      toast(demoMode ? 'AUTODEMO · SOLSYSTEMET' : 'STYR MED MUS / TASTATUR · SHIFT FOR WARP', 2.6);
    }
  } else if (mode === 'race') {
    stepArcade(arcade, dt);
    const inp = demoMode ? autopilot(ship, course) : readInput();
    const evs = stepShip(ship, inp, dt, course, { assist: settings.assist, fever: arcade.fever });
    handleShipEvents(evs);
  } else if (mode === 'quiz') {
    stepArcade(arcade, dt);
    // Bullet-time smooth scenic slow-motion cruise so the ship & solar vista never freeze!
    const savedTime = ship.time, savedCp = ship.checkpoint, savedS = ship.progressS;
    stepShip(ship, { yaw: 0, pitch: 0, throttle: 0.4, brake: 0, boost: false, fire: false }, dt * 0.14, course, { assist: true });
    ship.time = savedTime;
    ship.checkpoint = savedCp;
    ship.progressS = savedS;
    ship.finished = false;

    if (quizState) {
      if (!quizState.answered) {
        quizState.left -= dt;
        $('#quiz-time').style.width = `${clamp(quizState.left / quizState.max, 0, 1) * 100}%`;
        if (demoMode && quizState.left < quizState.max - 1.6) answerQuiz(quizState.q.correct);
        if (quizState.left <= 0) answerQuiz(-1);
      } else {
        quizState.after -= dt;
        if (quizState.after <= 0) {
          quizState = null;
          setMode('race');
        }
      }
    }
  }

  world.render(ship, dt, mode, { arcade, motion: settings.motion });
  audio.update({ speed: ship.speed, boosting: ship.boosting, active: mode === 'race', mode }, dt);
  updateCockpitHUD({ ship, course, arcade, world, mode, discoveryCard });
  requestAnimationFrame(loop);
}

// Event bindings
$('#play-btn').onclick = () => startRun(false);
$('#demo-btn').onclick = () => startRun(true);
$('#codex-btn').onclick = () => openCodexModal(openModal, discovered);
$('#board-btn').onclick = () => openBoardModal(openModal, scores, SOLAR_SECTORS[sectorIdx].id, Object.fromEntries(SOLAR_SECTORS.map((s) => [s.id, s.name])));
$('#settings-btn').onclick = openSettings;
$('#driver-btn').onclick = () => {
  openModal('Velg Pilotnavn', `
    <p>Navnet ditt vises i poengtavlen (lagres lokalt i 48 timer).</p>
    <form id="pilot-form" style="display:flex;gap:10px;margin-top:16px">
      <input id="pilot-inp" value="${esc(pilot)}" maxlength="20" minlength="2" required style="flex:1;padding:12px;border-radius:10px;background:#0d233d;color:#fff;border:1px solid var(--border)">
      <button class="primary" type="submit">LAGRE</button>
    </form>
  `);
  $('#pilot-inp').focus();
  $('#pilot-form').onsubmit = (e) => {
    e.preventDefault();
    const v = $('#pilot-inp').value.trim();
    if (v.length >= 2) { pilot = v; persist(); closeModal(false); renderMenu(); }
  };
};

$('#help-btn').onclick = () => openModal('Flyhåndbok · SOLSPRINT', `
  <h3>Fritt 3D-rom, ekte fysikk &amp; gravitasjonsslynger</h3>
  <p>I motsetning til en bilbane flyr <b>HELIOS MK-IV</b> fritt i 3D! Du kan dykke under asteroider, stupe over Jupiter eller kutte tvers gjennom valgfrie <b>gull-snarveiporter</b>.</p>
  <ul>
    <li><b>Gravitasjonsslynge:</b> Fly nært en planet eller måne for å lade gravitasjonsbrønnen, og trykk <b>Shift (WARP)</b> for massiv fartsøkning + kombo!</li>
    <li><b>Barrel-Roll (Mellomrom / F):</b> Kaster skipet sidelengs i 360° — unngår asteroider og suger inn plasma-kuler på ekstra avstand!</li>
    <li><b>Plasmakanon (Klikk / E):</b> Skyt røde forstyrrelsesdroner og asteroider ut av banen din.</li>
    <li><b>Bullet-Time Reléer:</b> Ved hvert relé senkes farten til sakte film mens klokken står stille — svar riktig på solsystem-spørsmålet for +18 Juice og 2,5 sek Warp!</li>
  </ul>
`);

$('#pause-btn').onclick = () => {
  if (!['race', 'quiz', 'countdown'].includes(mode)) return;
  setMode('paused');
  audio.suspend();
  openModal('Pause i bane', `
    <p>Skipet svever trygt i null-G mens klokken står.</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px">
      <button id="p-resume" class="primary">FORTSETT</button>
      <button id="p-restart" class="secondary">Start sektor på nytt</button>
      <button id="p-menu" class="text-btn">Til hovedmeny</button>
    </div>
  `);
  $('#p-resume').onclick = () => closeModal(true);
  $('#p-restart').onclick = () => startRun(demoMode);
  $('#p-menu').onclick = () => { closeModal(false); setMode('menu'); audio.setSector(null); renderMenu(); };
};

$('#close-modal').onclick = () => closeModal(true);
$('#skip-quiz').onclick = () => {
  if (quizState?.answered) { quizState = null; setMode('race'); }
  else answerQuiz(-1);
};
$('#fullscreen-btn').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
};

$('#res-retry').onclick = () => startRun(demoMode);
$('#res-next').onclick = () => {
  if (sectorIdx < SOLAR_SECTORS.length - 1) sectorIdx++;
  startRun(demoMode);
};
$('#res-codex').onclick = () => openCodexModal(openModal, discovered);
$('#res-menu').onclick = () => { setMode('menu'); audio.setSector(null); renderMenu(); };

window.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  mouseActive = true;
  mouseX = clamp(((e.clientX / Math.max(1, innerWidth)) - 0.5) * 2, -1, 1);
  mouseY = clamp(((e.clientY / Math.max(1, innerHeight)) - 0.5) * 2, -1, 1);
});
window.addEventListener('pointerdown', (e) => {
  if (e.button === 0 && e.pointerType !== 'touch' && mode === 'race') touch.fire = true;
});
window.addEventListener('pointerup', () => { touch.fire = false; });

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && ['race', 'quiz'].includes(mode)) {
    if (!e.target?.closest('input')) e.preventDefault();
  }
  if (e.code === 'Escape' && !$('#modal-backdrop').classList.contains('hidden')) closeModal(true);
  else if ((e.code === 'Escape' || e.code === 'KeyP') && ['race', 'quiz'].includes(mode)) $('#pause-btn').click();
  else if (mode === 'quiz' && /^Digit[123]$/.test(e.code)) answerQuiz(+e.code.slice(-1) - 1);
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

document.querySelectorAll('[data-t]').forEach((btn) => {
  const k = btn.dataset.t;
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); touch[k] = true; });
  btn.addEventListener('pointerup', () => { touch[k] = false; });
  btn.addEventListener('pointercancel', () => { touch[k] = false; });
});

renderMenu();
setMode('menu');
requestAnimationFrame(loop);
