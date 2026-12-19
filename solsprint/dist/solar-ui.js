/**
 * Cockpit HUD, 3D Waypoint Projector, Solar Codex Modal & 48h Local Leaderboard UI.
 */
import { PLANET_FACTS, formatSolarTime } from './solar-courses.js';
import { SOLAR_SOURCES, SOLAR_QUESTIONS } from './solar-questions.js';

const SCORE_KEY = 'solsprint-scores-v1';
const TTL_MS = 48 * 3600 * 1000;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtNum = (n) => new Intl.NumberFormat('nb-NO').format(Math.round(n));

export class SolarScores {
  constructor() {
    this.session = [];
  }
  all(now = Date.now()) {
    let rows = this.session;
    try {
      const raw = JSON.parse(localStorage.getItem(SCORE_KEY) || '[]');
      if (Array.isArray(raw)) rows = raw;
    } catch {}
    const active = rows.filter((r) => r && typeof r.expiresAt === 'number' && r.expiresAt > now);
    try { localStorage.setItem(SCORE_KEY, JSON.stringify(active)); } catch {}
    this.session = active;
    return active;
  }
  add(entry, now = Date.now()) {
    const clean = {
      id: entry.id || `sol-${now}-${Math.random().toString(36).slice(2, 7)}`,
      name: String(entry.name || 'Pilot').replace(/[<>]/g, '').trim().slice(0, 20) || 'Pilot',
      sector: entry.sector,
      score: Math.round(entry.score),
      timeMs: Math.round(entry.timeMs),
      rank: entry.rank,
      createdAt: now,
      expiresAt: now + TTL_MS,
    };
    const list = this.all(now).filter((r) => !(r.sector === clean.sector && r.name.toLowerCase() === clean.name.toLowerCase() && r.score <= clean.score));
    if (!list.some((r) => r.sector === clean.sector && r.name.toLowerCase() === clean.name.toLowerCase() && r.score > clean.score)) {
      list.push(clean);
    }
    this.session = list;
    try { localStorage.setItem(SCORE_KEY, JSON.stringify(list)); } catch {}
    return clean;
  }
  forSector(sector) {
    return this.all()
      .filter((r) => r.sector === sector)
      .sort((a, b) => b.score - a.score || a.timeMs - b.timeMs);
  }
  clear() {
    this.session = [];
    try { localStorage.setItem(SCORE_KEY, '[]'); } catch {}
  }
}

export function openCodexModal(openModal, discoveredSet) {
  const keys = Object.keys(PLANET_FACTS);
  const cards = keys.map((k) => {
    const f = PLANET_FACTS[k];
    const found = discoveredSet.has(k);
    return `
      <article class="codex-card ${found ? 'found' : 'locked'}">
        <div class="codex-head">
          <strong>${esc(f.name)}</strong>
          <span>${found ? 'OPPDAGET' : 'UOPPDAGET — FLY FORBI'}</span>
        </div>
        <h4>${esc(f.title)}</h4>
        <p>${esc(f.summary)}</p>
        <small>${esc(f.stat)}</small>
      </article>`;
  }).join('');

  const sourcesHtml = SOLAR_SOURCES.map(
    (s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)} ↗</a></li>`
  ).join('');

  openModal(
    'Solsystem-kodeks & Fakta',
    `<p>Fly forbi planeter og måner for å låse opp observasjoner (${discoveredSet.size} / ${keys.length} oppdaget). Her finner du også alle ${SOLAR_QUESTIONS.length} faktabaserte oppdragsspørsmålene i arkivet.</p>
     <div class="codex-grid">${cards}</div>
     <h3>Faglige kilder (NASA · ESA · KSAT · Norsk Romsenter)</h3>
     <ul class="source-list">${sourcesHtml}</ul>`
  );
}

export function openBoardModal(openModal, scores, activeSector, sectorNames) {
  const renderRows = (sec) => {
    const rows = scores.forSector(sec);
    if (!rows.length) return '<tr><td colspan="5">Ingen registrerte flyvninger enda. Fullfør en sektor!</td></tr>';
    return rows.slice(0, 15).map((r, i) => `
      <tr>
        <td>${i + 1}</td>
        <th scope="row">${esc(r.name)}</th>
        <td class="points-cell">${fmtNum(r.score)}</td>
        <td>${formatSolarTime(r.timeMs / 1000)}</td>
        <td>${esc(r.rank)}</td>
      </tr>`).join('');
  };

  const showSec = (sec) => {
    const tabs = Object.entries(sectorNames).map(
      ([id, label]) => `<button class="secondary" data-board-sec="${id}" aria-pressed="${sec === id}">${esc(label)}</button>`
    ).join('');
    openModal(
      'Poengtavle · 48 timer',
      `<div class="board-tabs">${tabs}</div>
       <div class="table-scroll"><table class="score-table">
         <thead><tr><th>#</th><th>Pilot</th><th>Poeng</th><th>Tid</th><th>Grad</th></tr></thead>
         <tbody>${renderRows(sec)}</tbody>
       </table></div>
       <button id="clear-sol-scores" class="text-btn">Tøm lokal poengtavle</button>`
    );
    document.querySelectorAll('[data-board-sec]').forEach((b) => (b.onclick = () => showSec(b.dataset.boardSec)));
    const clr = document.getElementById('clear-sol-scores');
    if (clr) clr.onclick = () => { scores.clear(); showSec(sec); };
  };
  showSec(activeSector);
}

export function updateCockpitHUD({ ship, course, arcade, world, mode, discoveryCard }) {
  const $ = (s) => document.querySelector(s);
  const racing = ['race', 'quiz'].includes(mode);

  const timeEl = $('#hud-time');
  if (timeEl) timeEl.textContent = formatSolarTime(ship.time);

  const speedKmh = Math.round(ship.speed * 18); // dramatic space telemetry scale
  const speedEl = $('#hud-speed');
  if (speedEl) speedEl.textContent = speedKmh;

  const progEl = $('#hud-progress');
  if (progEl) progEl.style.width = `${Math.min(100, (ship.progressS / course.length) * 100)}%`;

  const cpEl = $('#hud-cp');
  if (cpEl) cpEl.textContent = `RELÉ ${ship.checkpoint} / 3 · PORTER ${ship.gatesHit}`;

  const fuelEl = $('#hud-energy');
  if (fuelEl) fuelEl.style.width = `${Math.max(0, Math.min(100, ship.energy))}%`;
  const fuelTxt = $('#hud-energy-val');
  if (fuelTxt) fuelTxt.textContent = Math.floor(ship.energy);

  const juiceEl = $('#hud-juice');
  if (juiceEl) juiceEl.textContent = arcade?.juice || 0;
  const scoreEl = $('#hud-score');
  if (scoreEl) scoreEl.textContent = fmtNum(arcade?.score || 0);

  // Combo & SOLSTORM badge
  const comboWrap = $('#hud-combo');
  if (comboWrap && arcade) {
    comboWrap.classList.toggle('hidden', !racing || arcade.combo <= 0);
    comboWrap.classList.toggle('fever', !!arcade.fever);
    $('#combo-mult').textContent = 'x' + arcade.multiplier;
    $('#combo-tag').textContent = arcade.fever ? 'SOLSTORM!' : arcade.combo + ' STREAK';
    $('#combo-bar').style.width = `${Math.max(0, Math.min(100, (arcade.comboTimer / 7.0) * 100))}%`;
  }

  // Gravity Slingshot Well indicator
  const slingEl = $('#slingshot-hud');
  if (slingEl) {
    const active = racing && !!ship.slingshotBody && !ship.slingshotBody.slingshotDone;
    slingEl.classList.toggle('hidden', !active);
    if (active) {
      const name = PLANET_FACTS[ship.slingshotBody.factKey]?.name || ship.slingshotBody.id;
      $('#slingshot-name').textContent = `GRAVITASJONSBRØNN · ${name.toUpperCase()}`;
      $('#slingshot-fill').style.width = `${Math.round(ship.slingshotCharge * 100)}%`;
      $('#slingshot-tip').textContent = ship.slingshotCharge >= 0.45 ? 'TRYKK SHIFT NÅ FOR SLYNGE-WARP!' : 'LADER BANE-ENERGI …';
    }
  }

  // Discovery Telemetry Card
  const discEl = $('#discovery-card');
  if (discEl) {
    const show = racing && discoveryCard && discoveryCard.left > 0;
    discEl.classList.toggle('hidden', !show);
    if (show && discEl.dataset.key !== discoveryCard.key) {
      discEl.dataset.key = discoveryCard.key;
      const fact = PLANET_FACTS[discoveryCard.key];
      if (fact) {
        discEl.innerHTML = `<span class="disc-eye">PLANETSKANNING · KODEKS OPPDATERT</span><strong>${esc(fact.name)} — ${esc(fact.title)}</strong><p>${esc(fact.summary)}</p>`;
      }
    }
  }

  // Floating Callouts
  const callEl = $('#arcade-callouts');
  if (callEl && arcade) {
    const html = racing
      ? arcade.callouts.map((c) => {
          const p = 1 - c.life / c.maxLife;
          return `<div class="call-pop kind-${c.kind}" style="opacity:${Math.min(1, (1 - p) * 2.5)};transform:translateY(${-p * 24}px)"><strong>${esc(c.text)}</strong>${c.sub ? `<span>${esc(c.sub)}</span>` : ''}</div>`;
        }).join('')
      : '';
    if (callEl.innerHTML !== html) callEl.innerHTML = html;
  }

  // 3D Projected Next-Gate Diamond Marker
  const marker = $('#gate-marker');
  if (marker && world) {
    const nextGate = course.gates.find((g) => !g.passed && !g.shortcut && g.s > ship.progressS - 10)
      || course.gates.find((g) => !g.passed);
    if (racing && nextGate) {
      const pr = world.projectPoint(nextGate.p);
      let px = pr.x, py = pr.y;
      if (pr.behind) { px = 100 - px; py = 86; }
      px = Math.max(6, Math.min(94, px));
      py = Math.max(10, Math.min(88, py));
      const d = Math.round(Math.hypot(nextGate.p[0] - ship.pos[0], nextGate.p[1] - ship.pos[1], nextGate.p[2] - ship.pos[2]));
      marker.classList.remove('hidden');
      marker.style.left = `${px}%`;
      marker.style.top = `${py}%`;
      marker.querySelector('span').textContent = `${d} M`;
    } else {
      marker.classList.add('hidden');
    }
  }

  // Hyperspace CSS speed lines & screen flash
  const lines = $('#speed-lines');
  if (lines) {
    const intensity = racing ? Math.max(0, Math.min(1, (ship.speed - 115) / 110)) + (ship.boosting ? 0.35 : 0) + (arcade?.fever ? 0.3 : 0) : 0;
    lines.style.opacity = String(Math.min(0.82, intensity * 0.75));
    lines.classList.toggle('fever', !!arcade?.fever);
  }
  const fl = $('#screen-flash');
  if (fl) {
    fl.style.opacity = String(racing ? Math.min(0.5, (arcade?.flash || 0) * 0.5) : 0);
    fl.dataset.kind = arcade?.flashKind || 'cyan';
  }
  document.body.classList.toggle('fever-mode', !!(racing && arcade?.fever));

  // Orbital 3D Radar Minimap
  const radar = $('#radar');
  if (radar && racing && ship && course) {
    const ctx = radar.getContext('2d');
    const w = radar.width, h = radar.height, cx = w / 2, cy = h / 2, scale = 0.095;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(90, 235, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, 34, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 62, 0, Math.PI * 2); ctx.stroke();

    const cosY = Math.cos(-ship.yaw), sinY = Math.sin(-ship.yaw);
    const toRadar = (pos) => {
      const dx = pos[0] - ship.pos[0], dz = pos[2] - ship.pos[2];
      const rx = (dx * cosY - dz * sinY) * scale;
      const ry = (dx * sinY + dz * cosY) * scale;
      return [cx + Math.max(-64, Math.min(64, rx)), cy + Math.max(-64, Math.min(64, ry))];
    };

    // Plot planets + gravity rings
    for (const b of course.bodies) {
      const [px, py] = toRadar(b.pos);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(3, b.radius * scale * 0.45), 0, Math.PI * 2);
      ctx.fillStyle = b.kind === 'sun' ? '#ffbb44' : '#65e8ff';
      ctx.fill();
    }
    // Plot upcoming gates
    for (const g of course.gates) {
      if (g.passed) continue;
      const [gx, gy] = toRadar(g.p);
      ctx.fillStyle = g.shortcut ? '#ffd466' : '#56f6ff';
      ctx.fillRect(gx - 2.5, gy - 2.5, 5, 5);
    }
    // Plot live drones
    for (const d of course.drones) {
      if (!d.alive) continue;
      const [dx, dy] = toRadar(d.baseP);
      ctx.fillStyle = '#ff5470';
      ctx.beginPath(); ctx.arc(dx, dy, 2.2, 0, Math.PI * 2); ctx.fill();
    }
    // Fighter chevron in center
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(cx, cy - 6); ctx.lineTo(cx + 4.5, cy + 5); ctx.lineTo(cx - 4.5, cy + 5); ctx.closePath(); ctx.fill();
  }
}
