/**
 * Three 3D Solar System Rally sectors with true 3D waypoints, planets with
 * gravity slingshot wells, shortcut split gates, asteroid fields, and drones.
 * Pure deterministic math module — zero DOM or Three.js dependencies.
 */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function catmullPoint(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const out = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    out[k] = 0.5 * (
      2 * p1[k] +
      (-p0[k] + p2[k]) * t +
      (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 +
      (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3
    );
  }
  return out;
}

export const PLANET_FACTS = {
  sun: {
    name: 'Sola (G2V)',
    title: 'Solsystemets gravitasjonsanker',
    summary: '99,86 % av all masse i hele solsystemet finnes i Sola. Kjernen fusjonerer ~600 millioner tonn hydrogen til helium hvert sekund.',
    stat: '15 mill. °C i kjernen · Lys til Jorden: 8 min 20 sek',
  },
  mercury: {
    name: 'Merkur',
    title: 'Ekstrem dag, iskald natt',
    summary: 'Selv om Merkur er nærmest Sola, mangler den atmosfære til å holde på varmen — derfor synker nattemperaturen til −180 °C!',
    stat: '1 Merkur-år = 88 jorddøgn',
  },
  venus: {
    name: 'Venus',
    title: 'Løpsk drivhuseffekt',
    summary: 'Tykk CO₂-atmosfære fanger solvarme så effektivt at Venus når +465 °C — varmere enn Merkur, og nok til å smelte bly.',
    stat: 'Roterer baklengs · 92× jordens lufttrykk',
  },
  earth: {
    name: 'Jorden & Månen',
    title: 'Vår blå oase og tidevannsbremsen',
    summary: 'Månen stabiliserer jordaksens helning (23,4°) og gir oss forutsigbare årstider. Den fjerner seg fortsatt med 3,8 cm i året!',
    stat: 'Unnslipningshastighet: 11,19 km/s',
  },
  mars: {
    name: 'Mars',
    title: 'Solsystemets høyeste vulkan',
    summary: 'Uten bevegelige kontinentalplater kunne lavastrømmer bygge seg opp på samme sted i millioner av år til Olympus Mons nådde 21,9 km høyde.',
    stat: 'Tynn CO₂-atmosfære · 1 døgn = 24 t 37 min',
  },
  ceres: {
    name: 'Asteroidebeltet & Ceres',
    title: 'Langt mellom steinene',
    summary: 'I virkeligheten er asteroidebeltet nesten tomt: gjennomsnittsavstanden mellom store asteroider er over 1 million kilometer!',
    stat: 'Samlet masse ≈ 3 % av Månens masse',
  },
  jupiter: {
    name: 'Jupiter & Io',
    title: 'Gravitasjonsslyngenes konge',
    summary: 'Romsonder bruker Jupiters enorme masse til å «stjele» ørlite banefart via gravitasjonsslynge — et gratis fartshopp ut i det ytre rommet.',
    stat: '1 døgn = under 10 timer · 95+ kjente måner',
  },
  saturn: {
    name: 'Saturn & Ringene',
    title: 'Kosmisk snøstorm på syltynn plate',
    summary: 'Ringene strekker seg over 280 000 km i bredden, men er ofte bare 10–30 meter tykke — og består av 99 % rent vann-is.',
    stat: 'Gjennomsnittstetthet lavere enn vann (0,69 g/cm³)',
  },
  uranus: {
    name: 'Uranus',
    title: 'Isgiganten som ruller på siden',
    summary: 'Med 97,8° aksehelning ruller Uranus nærmest sidelengs rundt Sola, slik at hver pol får 42 år med sammenhengende sommersol og 42 år vinternatt.',
    stat: 'Metanskyer gir cyan-blå farge',
  },
  neptune: {
    name: 'Neptun',
    title: 'Supersoniske orkaner ytterst',
    summary: 'Til tross for svak solinnstråling driver Neptuns indre varme de raskeste vindene i solsystemet — over 2 100 km/t.',
    stat: '1 runde rundt Sola = 164,8 jordår',
  },
  pluto: {
    name: 'Pluto & Kuiperbeltet',
    title: 'Frosset nitrogenhjerte',
    summary: 'Sonden New Horizons viste at Pluto har gigantiske isbreer av frosset nitrogen i Tombaugh Regio — 5,9 milliarder km fra Sola.',
    stat: 'Signal til SvalSat på Svalbard: ~5,5 timer hver vei',
  },
};

export const SOLAR_SECTORS = [
  {
    id: 'inner',
    name: 'Indre Solsystem',
    subtitle: 'Merkur → Venus → Jorden',
    difficulty: '01 / KORONA & TERRA',
    theme: 'Indre planeter & stråling',
    description: 'Slyng deg ut fra Solas glødende korona, dykk gjennom Venus’ gylne skylag og akselerer forbi Månen tilbake mot Jorden.',
    medals: [68, 88, 118],
    checkpoints: [0.26, 0.54, 0.80],
    ambientTone: 0xffd088,
    nebulaColor: [0.42, 0.22, 0.10],
    waypoints: [
      [0, 0, 0],
      [-45, 22, -420],
      [-130, 58, -900],
      [-40, 15, -1420],
      [115, -35, -1960],
      [175, 25, -2520],
      [85, 82, -3100],
      [-85, 50, -3680],
      [-120, -18, -4260],
      [0, 12, -4820],
      [60, 45, -5360],
      [0, 20, -5900],
    ],
    bodies: [
      { id: 'sun', kind: 'sun', pos: [-260, 60, -240], radius: 135, gravityRadius: 340, gravityPull: 0.45, color: 0xffae34 },
      { id: 'mercury', kind: 'rocky', pos: [-240, 75, -1080], radius: 46, gravityRadius: 210, gravityPull: 0.95, color: 0xb2a59b, accent: 0x6f6761 },
      { id: 'venus', kind: 'venus', pos: [260, -10, -2380], radius: 74, gravityRadius: 265, gravityPull: 1.15, color: 0xf4c376, accent: 0xd98a3c },
      { id: 'earth', kind: 'earth', pos: [-225, 25, -4280], radius: 82, gravityRadius: 280, gravityPull: 1.25, color: 0x2a76d4, accent: 0x4fb678 },
      { id: 'moon', kind: 'moon', pos: [85, 95, -4980], radius: 34, gravityRadius: 185, gravityPull: 0.85, color: 0xcdd4dc, factKey: 'earth' },
    ],
    belts: [
      { sFrac: 0.34, count: 38, spread: 130 },
      { sFrac: 0.68, count: 34, spread: 145 },
    ],
  },
  {
    id: 'giants',
    name: 'Gasskjempene',
    subtitle: 'Mars → Asteroidebeltet → Jupiter → Saturn',
    difficulty: '02 / ASTEROIDER & RINGER',
    theme: 'Gasskjemper & banemekanikk',
    description: 'Naviger fritt over og under tette asteroidebelter, stjel fart i Jupiters gravitasjonsbrønn og skjær tvers over Saturns isringer.',
    medals: [80, 102, 134],
    checkpoints: [0.25, 0.53, 0.81],
    ambientTone: 0x86dcff,
    nebulaColor: [0.16, 0.25, 0.44],
    waypoints: [
      [0, 0, 0],
      [75, -18, -460],
      [155, 35, -1020],
      [60, 105, -1620],
      [-95, 70, -2260],
      [-190, -20, -2900],
      [-105, -80, -3560],
      [75, -40, -4200],
      [185, 45, -4880],
      [110, 115, -5580],
      [-60, 60, -6220],
      [0, 25, -6850],
    ],
    bodies: [
      { id: 'mars', kind: 'mars', pos: [245, 20, -960], radius: 58, gravityRadius: 235, gravityPull: 1.0, color: 0xd96b43, accent: 0x8f3920 },
      { id: 'ceres', kind: 'rocky', pos: [145, 135, -2120], radius: 36, gravityRadius: 195, gravityPull: 0.78, color: 0x9aa2a8, accent: 0x5c646b },
      { id: 'jupiter', kind: 'jupiter', pos: [-310, -25, -3350], radius: 128, gravityRadius: 370, gravityPull: 1.48, color: 0xe2b184, accent: 0xb95f3f },
      { id: 'saturn', kind: 'saturn', pos: [295, 75, -5420], radius: 108, ringRadius: 245, gravityRadius: 360, gravityPull: 1.38, color: 0xf1d59c, accent: 0xc2a167 },
    ],
    belts: [
      { sFrac: 0.30, count: 62, spread: 145 },
      { sFrac: 0.44, count: 55, spread: 160 },
      { sFrac: 0.72, count: 48, spread: 150 },
    ],
  },
  {
    id: 'outer',
    name: 'Ytterkanten',
    subtitle: 'Uranus → Neptun → Pluto & Kuiperbeltet',
    difficulty: '03 / ISGIGANTER & ARKIV',
    theme: 'Ytre rom & langtidslagring',
    description: 'Press skrog og etterbrenner gjennom isstormer rundt Uranus og Neptun fram til SvalSat-reléet og Voyagers gylne arkivsignaler ved Pluto.',
    medals: [86, 110, 142],
    checkpoints: [0.25, 0.54, 0.82],
    ambientTone: 0x7effdf,
    nebulaColor: [0.08, 0.24, 0.36],
    waypoints: [
      [0, 0, 0],
      [-85, 35, -480],
      [-175, 115, -1040],
      [-65, 145, -1660],
      [115, 75, -2300],
      [215, -35, -2960],
      [125, -110, -3660],
      [-65, -75, -4340],
      [-205, 15, -5040],
      [-115, 95, -5740],
      [45, 55, -6420],
      [0, 15, -7120],
    ],
    bodies: [
      { id: 'uranus', kind: 'uranus', pos: [-265, 120, -1480], radius: 88, ringRadius: 155, gravityRadius: 295, gravityPull: 1.22, color: 0x86e8f2, accent: 0x52b6cc },
      { id: 'neptune', kind: 'neptune', pos: [305, -55, -3420], radius: 90, gravityRadius: 310, gravityPull: 1.32, color: 0x3b76f6, accent: 0x1a3ea8 },
      { id: 'pluto', kind: 'pluto', pos: [-185, 85, -5780], radius: 48, gravityRadius: 240, gravityPull: 0.96, color: 0xd9c2ac, accent: 0x8b6e5b },
    ],
    belts: [
      { sFrac: 0.22, count: 44, spread: 145 },
      { sFrac: 0.56, count: 64, spread: 155 },
      { sFrac: 0.84, count: 68, spread: 150 },
    ],
  },
];

export class SolarCourse {
  constructor(config, seed = 2026) {
    this.config = config;
    const pts = config.waypoints;
    this.samples = [];
    const segs = pts.length - 1;
    const stepsPerSeg = 32;
    let totalLen = 0;

    for (let s = 0; s < segs; s++) {
      const p0 = pts[Math.max(0, s - 1)];
      const p1 = pts[s];
      const p2 = pts[s + 1];
      const p3 = pts[Math.min(segs, s + 2)];
      for (let i = 0; i < stepsPerSeg; i++) {
        const t = i / stepsPerSeg;
        const p = catmullPoint(p0, p1, p2, p3, t);
        if (this.samples.length > 0) {
          const prev = this.samples[this.samples.length - 1].p;
          totalLen += Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
        }
        this.samples.push({ s: totalLen, p });
      }
    }
    const last = pts[pts.length - 1];
    const prev = this.samples[this.samples.length - 1].p;
    totalLen += Math.hypot(last[0] - prev[0], last[1] - prev[1], last[2] - prev[2]);
    this.samples.push({ s: totalLen, p: [...last] });
    this.length = totalLen;

    // Precompute smooth orthonormal frame (forward, right, up) at each sample
    for (let i = 0; i < this.samples.length; i++) {
      const a = this.samples[Math.max(0, i - 1)].p;
      const b = this.samples[Math.min(this.samples.length - 1, i + 1)].p;
      const forward = norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const right = norm3(cross3(forward, [0, 1, 0]));
      const up = norm3(cross3(right, forward));
      this.samples[i].forward = forward;
      this.samples[i].right = right;
      this.samples[i].up = up;
    }

    // Seeded RNG for reproducible gates, orbs, asteroids, drones
    let st = (seed + config.id.length * 7919) >>> 0;
    const rand = () => {
      st = (Math.imul(st, 1664525) + 1013904223) >>> 0;
      return st / 4294967296;
    };

    this.checkpoints = config.checkpoints.map((q) => q * this.length);

    // 15 main 3D Warp Rings + 4 high-reward Shortcut Rings offset from centerline
    this.gates = [];
    const gateCount = 15;
    for (let i = 0; i < gateCount; i++) {
      const q = 0.055 + (i * 0.89) / (gateCount - 1);
      const isCheckpoint = this.checkpoints.some((cs) => Math.abs(cs - q * this.length) < 160);
      const sp = this.at(q * this.length);
      const offR = isCheckpoint ? 0 : (rand() - 0.5) * 42;
      const offU = isCheckpoint ? 0 : (rand() - 0.5) * 28;
      this.gates.push({
        id: i,
        s: q * this.length,
        p: [
          sp.p[0] + sp.right[0] * offR + sp.up[0] * offU,
          sp.p[1] + sp.right[1] * offR + sp.up[1] * offU,
          sp.p[2] + sp.right[2] * offR + sp.up[2] * offU,
        ],
        forward: sp.forward,
        radius: isCheckpoint ? 24 : 20,
        isCheckpoint,
        shortcut: false,
        passed: false,
      });

      // Add optional off-route Risk/Reward Hyper-Shortcut ring every 4th main gate
      if (!isCheckpoint && i % 4 === 2 && i < gateCount - 1) {
        const altSign = rand() > 0.5 ? 1 : -1;
        const altR = offR + altSign * 56;
        const altU = offU + (rand() - 0.5) * 40;
        this.gates.push({
          id: 100 + i,
          s: q * this.length + 35,
          p: [
            sp.p[0] + sp.right[0] * altR + sp.up[0] * altU,
            sp.p[1] + sp.right[1] * altR + sp.up[1] * altU,
            sp.p[2] + sp.right[2] * altR + sp.up[2] * altU,
          ],
          forward: sp.forward,
          radius: 17,
          isCheckpoint: false,
          shortcut: true,
          passed: false,
        });
      }
    }

    // Floating Plasma Orbs & Quantum Data Cores between gates
    this.orbs = [];
    for (let i = 0; i < 36; i++) {
      const q = 0.04 + (i / 35) * 0.92;
      const sp = this.at(q * this.length);
      const offR = Math.sin(i * 1.1) * 28 + (rand() - 0.5) * 18;
      const offU = Math.cos(i * 0.9) * 18 + (rand() - 0.5) * 14;
      this.orbs.push({
        id: i,
        s: q * this.length,
        p: [
          sp.p[0] + sp.right[0] * offR + sp.up[0] * offU,
          sp.p[1] + sp.right[1] * offR + sp.up[1] * offU,
          sp.p[2] + sp.right[2] * offR + sp.up[2] * offU,
        ],
        golden: i % 5 === 4,
        collected: false,
      });
    }

    // Asteroid clusters along belts (always leave clear flight channels!)
    this.asteroids = [];
    let astId = 0;
    for (const belt of config.belts || []) {
      const centerS = belt.sFrac * this.length;
      const sp = this.at(centerS);
      for (let i = 0; i < belt.count; i++) {
        const along = (rand() - 0.5) * 440;
        const radialAngle = rand() * Math.PI * 2;
        const dist = 24 + rand() * belt.spread;
        const bsp = this.at(clamp(centerS + along, 120, this.length - 120));
        const ox = Math.cos(radialAngle) * dist;
        const oy = Math.sin(radialAngle) * dist * 0.78;
        this.asteroids.push({
          id: astId++,
          p: [
            bsp.p[0] + bsp.right[0] * ox + bsp.up[0] * oy,
            bsp.p[1] + bsp.right[1] * ox + bsp.up[1] * oy,
            bsp.p[2] + bsp.right[2] * ox + bsp.up[2] * oy,
          ],
          radius: 4.5 + rand() * 8.5,
          rotSpeed: [(rand() - 0.5) * 1.4, (rand() - 0.5) * 1.4],
          alive: true,
        });
      }
      void sp;
    }

    // Patrol Interference Drones ("Romstøy-droner") you can blast with Twin Lasers!
    this.drones = [];
    for (let i = 0; i < 10; i++) {
      const q = 0.08 + (i * 0.84) / 9;
      const s = q * this.length;
      const sp = this.at(s);
      this.drones.push({
        id: i,
        s,
        baseP: [...sp.p],
        right: sp.right,
        up: sp.up,
        orbitR: 22 + (i % 3) * 10,
        phase: i * 1.7,
        hp: 2,
        alive: true,
        flash: 0,
      });
    }

    // Normalize bodies with computed s-position & fact key
    this.bodies = (config.bodies || []).map((b) => {
      const nearest = this.nearestProgress(b.pos);
      return {
        ...b,
        s: nearest.s,
        factKey: b.factKey || b.id,
        discovered: false,
        slingshotDone: false,
      };
    });
  }

  at(s) {
    const cs = clamp(s, 0, this.length);
    let lo = 0, hi = this.samples.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (this.samples[mid].s <= cs) lo = mid;
      else hi = mid;
    }
    const a = this.samples[lo];
    const b = this.samples[hi];
    const span = b.s - a.s || 1;
    const t = clamp((cs - a.s) / span, 0, 1);
    const lerpV = (u, v) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];
    return {
      s: cs,
      p: lerpV(a.p, b.p),
      forward: norm3(lerpV(a.forward, b.forward)),
      right: norm3(lerpV(a.right, b.right)),
      up: norm3(lerpV(a.up, b.up)),
    };
  }

  nearestProgress(pos) {
    let bestD = Infinity, bestS = 0;
    for (let i = 0; i < this.samples.length; i += 2) {
      const p = this.samples[i].p;
      const d = (p[0] - pos[0]) ** 2 + (p[1] - pos[1]) ** 2 + (p[2] - pos[2]) ** 2;
      if (d < bestD) { bestD = d; bestS = this.samples[i].s; }
    }
    return { s: bestS, dist: Math.sqrt(bestD) };
  }
}

export function formatSolarTime(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const totalHs = Math.round(safe * 100);
  const mins = Math.floor(totalHs / 6000);
  const secs = Math.floor((totalHs % 6000) / 100);
  const hs = totalHs % 100;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hs).padStart(2, '0')}`;
}
