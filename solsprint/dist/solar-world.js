/**
 * Three.js WebGL 3D renderer for SOLSPRINT:
 * Procedural GLSL planets, boiling Sun with corona halo, Saturn's crystalline rings,
 * Milky Way nebula sky dome, hyperspace star streaks, PMREM reflections,
 * swept-wing Helios starfighter with plasma afterburners & HUD 3D projection.
 */
import * as T from './vendor/three.module.js';
import { dronePosition } from './solar-physics.js';

const clamp = T.MathUtils.clamp;

function makeRand(seed = 777) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function planetShader(body) {
  const c1 = new T.Color(body.color);
  const c2 = new T.Color(body.accent || 0x243b55);
  return new T.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      colA: { value: c1 },
      colB: { value: c2 },
      kind: { value: body.kind === 'earth' ? 1 : body.kind === 'jupiter' ? 2 : body.kind === 'venus' ? 3 : body.kind === 'mars' ? 4 : body.kind === 'saturn' || body.kind === 'uranus' || body.kind === 'neptune' ? 5 : 0 },
      sunPos: { value: new T.Vector3(-400, 120, -200) },
    },
    vertexShader: `
      varying vec3 vNormalW, vWorldPos, vLocal;
      void main() {
        vLocal = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float time;
      uniform vec3 colA, colB, sunPos;
      uniform int kind;
      varying vec3 vNormalW, vWorldPos, vLocal;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i+vec3(0,0,0)), hash(i+vec3(1,0,0)), f.x),
              mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x),
              mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(sunPos - vWorldPos);
        float ndl = max(dot(N, L), 0.0);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);

        vec3 p = vLocal;
        float n = noise(p * 4.5 + vec3(time * 0.02, 0.0, 0.0)) * 0.6 + noise(p * 9.5) * 0.4;
        vec3 albedo = mix(colB, colA, n);
        float spec = 0.0;

        if (kind == 1) { // Earth: continents, oceans, clouds, night city lights
          float land = smoothstep(0.47, 0.56, noise(p * 3.8));
          vec3 ocean = mix(vec3(0.05, 0.22, 0.52), vec3(0.11, 0.44, 0.76), n);
          vec3 ground = mix(vec3(0.16, 0.46, 0.25), vec3(0.68, 0.61, 0.45), smoothstep(0.4, 0.8, abs(p.y) + n * 0.2));
          albedo = mix(ocean, ground, land);
          float cloud = smoothstep(0.50, 0.74, noise(p * 5.2 + vec3(time * 0.04, 0.0, -time * 0.02)));
          albedo = mix(albedo, vec3(0.95, 0.98, 1.0), cloud * 0.78);
          float ice = smoothstep(0.82, 0.94, abs(p.y));
          albedo = mix(albedo, vec3(0.92, 0.97, 1.0), ice);
          vec3 H = normalize(L + V);
          spec = (1.0 - land) * pow(max(dot(N, H), 0.0), 48.0) * 0.55;
        } else if (kind == 2) { // Jupiter: dynamic banded storms + Great Red Spot
          float band = sin(p.y * 19.0 + noise(p * 5.0 + vec3(time * 0.04, 0.0, 0.0)) * 2.4) * 0.5 + 0.5;
          albedo = mix(colB, colA, band);
          float grs = exp(-14.0 * ((p.x - 0.55)*(p.x - 0.55) + (p.y + 0.22)*(p.y + 0.22) * 2.2));
          albedo = mix(albedo, vec3(0.88, 0.34, 0.20), clamp(grs * 1.4, 0.0, 0.95));
        } else if (kind == 5) { // Saturn / Ice giants: smooth zonal bands
          float band = sin(p.y * 14.0 + noise(p * 4.0) * 1.1) * 0.5 + 0.5;
          albedo = mix(colB, colA, 0.25 + 0.75 * band);
        } else if (kind == 4) { // Mars: rust canyons + white polar caps
          float rust = noise(p * 5.0);
          albedo = mix(colB, colA, rust);
          float cap = smoothstep(0.84, 0.94, abs(p.y));
          albedo = mix(albedo, vec3(0.95, 0.96, 0.98), cap);
        }

        vec3 dayLit = albedo * (0.14 + 1.08 * pow(ndl, 0.82)) + vec3(spec);
        // Subtle atmospheric rim glow facing viewer + sunlight side
        vec3 atmoColor = (kind == 1) ? vec3(0.32, 0.72, 1.0) : mix(colA, vec3(0.8, 0.94, 1.0), 0.35);
        dayLit += atmoColor * fres * (0.28 + 0.55 * ndl);

        // Earth city lights on night terminator
        if (kind == 1) {
          float night = smoothstep(0.15, -0.25, dot(N, L));
          float cities = smoothstep(0.72, 0.88, noise(p * 18.0)) * smoothstep(0.49, 0.58, noise(p * 3.8));
          dayLit += vec3(1.0, 0.78, 0.36) * night * cities * 0.9;
        }
        gl_FragColor = vec4(dayLit, 1.0);
      }`,
  });
}

function sunShader() {
  return new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `
      varying vec3 vNormal, vLocal, vView;
      void main() {
        vLocal = normalize(position);
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float time;
      varying vec3 vNormal, vLocal, vView;
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise(vec3 x) {
        vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i+vec3(0,0,0)), hash(i+vec3(1,0,0)), f.x),
              mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x),
              mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        float n = noise(vLocal * 7.5 + vec3(time * 0.28, -time * 0.18, time * 0.22));
        float n2 = noise(vLocal * 15.0 - vec3(time * 0.35));
        float gran = n * 0.65 + n2 * 0.35;
        float rim = 1.0 - max(dot(vNormal, vView), 0.0);
        vec3 core = mix(vec3(1.0, 0.42, 0.04), vec3(1.0, 0.94, 0.56), smoothstep(0.28, 0.85, gran));
        core += vec3(1.0, 0.72, 0.25) * pow(rim, 2.2) * 0.9;
        gl_FragColor = vec4(core * 1.4, 1.0);
      }`,
  });
}

function glowTexture(inner, mid, outer) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(128, 128, 4, 128, 128, 126);
  g.addColorStop(0, inner);
  g.addColorStop(0.35, mid);
  g.addColorStop(1, outer);
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

export class SolarWorld {
  constructor(canvas, course, quality = 'high') {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.camera = new T.PerspectiveCamera(68, innerWidth / innerHeight, 0.5, 22000);
    this.camPos = new T.Vector3();
    this.camTarget = new T.Vector3();
    this.camReady = false;
    this.totalTime = 0;
    this.quality = quality;
    this.envRT = null;
    this.course = null;

    this.build(course);
    this.setQuality(quality);
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
  }

  setQuality(q) {
    this.quality = q;
    const maxDpr = q === 'ultra' ? 2 : q === 'low' ? 1 : 1.75;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, maxDpr));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = q !== 'low';
    if (this.sunLight) {
      const sz = q === 'ultra' ? 4096 : q === 'low' ? 1024 : 2048;
      if (this.sunLight.shadow.mapSize.x !== sz) {
        this.sunLight.shadow.mapSize.set(sz, sz);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
    }
  }

  _dispose() {
    if (!this.scene) return;
    const geos = new Set(), mats = new Set(), texs = new Set();
    this.scene.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) {
        if (!m) continue;
        mats.add(m);
        if (m.map) texs.add(m.map);
      }
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
    if (this.envRT) { this.envRT.dispose(); this.envRT = null; }
  }

  build(course) {
    this.sunLight?.shadow?.map?.dispose();
    this._dispose();
    this.course = course;
    this.camReady = false;
    this.scene = new T.Scene();
    this.scene.background = new T.Color(0x030712);

    // Space lighting + PMREM cosmic reflection environment
    const hemi = new T.HemisphereLight(0x8bc8ff, 0x1a1e38, 1.35);
    this.scene.add(hemi);
    this.sunLight = new T.DirectionalLight(course.config.ambientTone || 0xffe4be, 3.2);
    this.sunLight.position.set(-550, 220, -250);
    this.sunLight.castShadow = true;
    const sz = this.quality === 'ultra' ? 4096 : this.quality === 'low' ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(sz, sz);
    Object.assign(this.sunLight.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 1400 });
    this.scene.add(this.sunLight, this.sunLight.target);

    this._buildEnv(course.config);
    this._addSkybox(course.config);
    this._addBodies(course);
    this._addGates(course);
    this._addOrbs(course);
    this._addAsteroids(course);
    this._addDrones(course);
    this._addStarStreaks();
    this._addLaserMeshes();
    this._addFighter();
  }

  _buildEnv(cfg) {
    const pmrem = new T.PMREMGenerator(this.renderer);
    const es = new T.Scene();
    const neb = cfg.nebulaColor || [0.16, 0.25, 0.44];
    const d = new T.Mesh(
      new T.SphereGeometry(40, 14, 10),
      new T.ShaderMaterial({
        side: T.BackSide,
        uniforms: { neb: { value: new T.Vector3(...neb) } },
        vertexShader: 'varying vec3 v; void main(){v=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'uniform vec3 neb; varying vec3 v; void main(){float b=exp(-abs(v.y+v.x*0.35)*3.2); gl_FragColor=vec4(vec3(0.03,0.06,0.12)+neb*b*1.6,1.);}',
      })
    );
    const sunDot = new T.Mesh(new T.SphereGeometry(3, 8, 8), new T.MeshBasicMaterial({ color: cfg.ambientTone || 0xfff0c8 }));
    sunDot.position.set(-22, 10, -14);
    es.add(d, sunDot);
    this.envRT = pmrem.fromScene(es, 0.04);
    this.scene.environment = this.envRT.texture;
    d.geometry.dispose(); d.material.dispose(); sunDot.geometry.dispose(); sunDot.material.dispose(); pmrem.dispose();
  }

  _addSkybox(cfg) {
    const neb = cfg.nebulaColor || [0.16, 0.25, 0.44];
    this.skyDome = new T.Mesh(
      new T.SphereGeometry(18000, 32, 20),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        uniforms: { neb: { value: new T.Vector3(...neb) }, time: { value: 0 } },
        vertexShader: 'varying vec3 v; void main(){v=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `
          uniform vec3 neb; uniform float time; varying vec3 v;
          void main() {
            float band = exp(-pow((v.y * 0.8 + v.x * 0.45 + sin(v.z * 3.0) * 0.14), 2.0) * 5.2);
            float dust = 0.55 + 0.45 * sin(v.x * 8.0 + v.z * 6.0) * cos(v.y * 7.0);
            vec3 col = vec3(0.015, 0.025, 0.06) + neb * band * dust * 0.85;
            col += vec3(0.18, 0.42, 0.65) * pow(band, 3.0) * 0.25;
            gl_FragColor = vec4(col, 1.0);
          }`,
      })
    );
    this.scene.add(this.skyDome);

    // 2,400 multi-spectral deep-space stars
    const rand = makeRand(919);
    const pos = [], cols = [];
    const palette = [new T.Color(0xcce8ff), new T.Color(0xffffff), new T.Color(0xfff1cf), new T.Color(0xffc99e)];
    for (let i = 0; i < 2400; i++) {
      const th = rand() * Math.PI * 2;
      const ph = Math.acos(2 * rand() - 1);
      const r = 8000 + rand() * 7000;
      pos.push(r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th));
      const c = palette[Math.floor(rand() * palette.length)].clone().multiplyScalar(0.6 + rand() * 0.4);
      cols.push(c.r, c.g, c.b);
    }
    const sg = new T.BufferGeometry();
    sg.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    sg.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
    this.scene.add(new T.Points(sg, new T.PointsMaterial({ size: 22, vertexColors: true, fog: false })));
  }

  _addBodies(course) {
    this.bodyMeshes = [];
    const coronaTex = glowTexture('rgba(255,244,190,1)', 'rgba(255,152,42,0.55)', 'rgba(255,80,10,0)');
    const sunObj = course.bodies.find((b) => b.kind === 'sun');
    const lightAnchor = sunObj ? new T.Vector3(...sunObj.pos) : new T.Vector3(-550, 220, -250);

    for (const body of course.bodies) {
      const grp = new T.Group();
      grp.position.set(...body.pos);

      let mat;
      if (body.kind === 'sun') {
        mat = sunShader();
        const halo = new T.Sprite(new T.SpriteMaterial({ map: coronaTex, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
        halo.scale.setScalar(body.radius * 4.6);
        grp.add(halo);
      } else {
        mat = planetShader(body);
        mat.uniforms.sunPos.value.copy(lightAnchor);
      }
      const sphere = new T.Mesh(new T.SphereGeometry(body.radius, 42, 28), mat);
      grp.add(sphere);

      // Planetary rings (Saturn & Uranus)
      if (body.ringRadius) {
        const ringGeo = new T.RingGeometry(body.radius * 1.28, body.ringRadius, 72);
        const ringMat = new T.ShaderMaterial({
          side: T.DoubleSide,
          transparent: true,
          depthWrite: false,
          uniforms: {
            innerR: { value: body.radius * 1.28 },
            outerR: { value: body.ringRadius },
            tint: { value: new T.Color(body.id === 'uranus' ? 0xaaf5ff : 0xf4dfb4) },
          },
          vertexShader: 'varying vec3 vPos; void main(){ vPos=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
          fragmentShader: `
            uniform float innerR, outerR; uniform vec3 tint; varying vec3 vPos;
            void main() {
              float r = length(vPos.xy);
              float u = clamp((r - innerR) / (outerR - innerR), 0.0, 1.0);
              float stripes = 0.55 + 0.45 * sin(u * 48.0) * cos(u * 19.0);
              float cassini = 1.0 - smoothstep(0.0, 0.045, abs(u - 0.64)) * 0.85;
              float edge = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.88, 1.0, u));
              gl_FragColor = vec4(tint * (0.7 + 0.35 * stripes), clamp(edge * cassini * 0.78, 0.0, 0.9));
            }`,
        });
        const ring = new T.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI * 0.42;
        ring.rotation.y = body.id === 'uranus' ? 1.2 : 0.25;
        grp.add(ring);
      }

      // Gravity Slingshot Boundary Visualizer Ring
      const wellMat = new T.MeshBasicMaterial({
        color: body.kind === 'sun' ? 0xffbb55 : 0x56f6ff,
        transparent: true,
        opacity: 0.22,
        side: T.DoubleSide,
        depthWrite: false,
      });
      const well = new T.Mesh(new T.TorusGeometry(body.gravityRadius * 0.78, 1.6, 8, 56), wellMat);
      well.rotation.x = Math.PI * 0.36;
      grp.add(well);

      // Orbiting landmarks around iconic bodies (ISS over Earth, Voyager near Pluto, Io moon near Jupiter)
      if (body.id === 'earth') {
        const iss = new T.Group();
        const truss = new T.Mesh(new T.BoxGeometry(22, 0.8, 0.8), new T.MeshStandardMaterial({ color: 0xdce6f0, metalness: 0.7, roughness: 0.25 }));
        const panelMat = new T.MeshStandardMaterial({ color: 0x1b4b8a, emissive: 0x0b264d, emissiveIntensity: 0.4, metalness: 0.8, roughness: 0.15 });
        for (const sx of [-7.5, -4, 4, 7.5]) {
          const panel = new T.Mesh(new T.BoxGeometry(2.4, 0.15, 11), panelMat);
          panel.position.x = sx;
          iss.add(panel);
        }
        iss.add(truss);
        iss.position.set(body.radius + 18, 14, 10);
        iss.userData.orbit = { radius: body.radius + 19, speed: 0.35 };
        grp.add(iss);
        grp.userData.sat = iss;
      } else if (body.id === 'pluto') {
        const voy = new T.Group();
        const dish = new T.Mesh(new T.ConeGeometry(4.5, 2.2, 14), new T.MeshStandardMaterial({ color: 0xf4f7fa, metalness: 0.5, roughness: 0.3 }));
        dish.rotation.x = Math.PI / 2;
        const record = new T.Mesh(new T.CylinderGeometry(1.4, 1.4, 0.3, 16), new T.MeshStandardMaterial({ color: 0xffcf48, metalness: 0.9, roughness: 0.15, emissive: 0x704800, emissiveIntensity: 0.4 }));
        record.position.z = 1.4;
        record.rotation.x = Math.PI / 2;
        voy.add(dish, record);
        voy.position.set(body.radius + 18, 12, 16);
        voy.userData.orbit = { radius: body.radius + 20, speed: 0.28 };
        grp.add(voy);
        grp.userData.sat = voy;
      }

      this.scene.add(grp);
      this.bodyMeshes.push({ body, grp, sphere, mat, well });
    }

    // Holographic Orbital Racing Line Guide Motes (keeps free flight readable at hyper-speed!)
    const linePts = [];
    const totalMotes = 90;
    for (let i = 0; i < totalMotes; i++) {
      const sp = course.at((i / (totalMotes - 1)) * course.length);
      linePts.push(sp.p[0], sp.p[1] - 4, sp.p[2]);
    }
    const lg = new T.BufferGeometry();
    lg.setAttribute('position', new T.Float32BufferAttribute(linePts, 3));
    this.scene.add(new T.Points(lg, new T.PointsMaterial({ color: 0x4ee8ff, size: 2.2, transparent: true, opacity: 0.42 })));
  }

  _addGates(course) {
    this.gateMeshes = [];
    const ringGeo = new T.TorusGeometry(1, 0.075, 10, 32);
    const coreGeo = new T.TorusGeometry(0.86, 0.028, 6, 32);
    for (const gate of course.gates) {
      const grp = new T.Group();
      grp.position.set(...gate.p);
      const col = gate.shortcut ? 0xffcf56 : gate.isCheckpoint ? 0x6dffbe : 0x54e8ff;
      const outer = new T.Mesh(
        ringGeo,
        new T.MeshStandardMaterial({ color: 0x1e354d, emissive: col, emissiveIntensity: 0.75, metalness: 0.7, roughness: 0.22 })
      );
      const inner = new T.Mesh(
        coreGeo,
        new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85 })
      );
      outer.scale.setScalar(gate.radius);
      inner.scale.setScalar(gate.radius);
      grp.add(outer, inner);
      // Align gate normal with track tangent
      const look = new T.Vector3(gate.p[0] + gate.forward[0], gate.p[1] + gate.forward[1], gate.p[2] + gate.forward[2]);
      grp.lookAt(look);
      this.scene.add(grp);
      this.gateMeshes.push({ gate, grp, outer, inner });
    }
  }

  _addOrbs(course) {
    const geo = new T.OctahedronGeometry(2.4, 0);
    const cyanMat = new T.MeshBasicMaterial({ color: 0x6ff8ff });
    const goldMat = new T.MeshBasicMaterial({ color: 0xffd862 });
    this.orbMeshes = course.orbs.map((orb) => {
      const m = new T.Mesh(geo, orb.golden ? goldMat : cyanMat);
      m.position.set(...orb.p);
      m.scale.setScalar(orb.golden ? 1.45 : 1.0);
      this.scene.add(m);
      return { orb, m };
    });
  }

  _addAsteroids(course) {
    const count = course.asteroids.length;
    const geo = new T.IcosahedronGeometry(1, 1);
    // Slightly perturb vertices for jagged craggy rocks
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const n = 0.82 + ((i * 37) % 13) * 0.028;
      p.setXYZ(i, p.getX(i) * n, p.getY(i) * n, p.getZ(i) * n);
    }
    geo.computeVertexNormals();
    const mat = new T.MeshStandardMaterial({ color: 0x7d8491, roughness: 0.88, metalness: 0.14, flatShading: true });
    this.asteroidMesh = new T.InstancedMesh(geo, mat, Math.max(1, count));
    this.asteroidMesh.castShadow = true;
    this.asteroidMesh.receiveShadow = true;
    this.asteroidMesh.frustumCulled = false;
    this.scene.add(this.asteroidMesh);
    this.astDummy = new T.Object3D();
  }

  _addDrones(course) {
    const bodyGeo = new T.OctahedronGeometry(4.2, 0);
    const ringGeo = new T.TorusGeometry(6.2, 0.38, 6, 16);
    this.droneMeshes = course.drones.map((d) => {
      const grp = new T.Group();
      const coreMat = new T.MeshStandardMaterial({ color: 0x2a1428, emissive: 0xff496e, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.7 });
      const core = new T.Mesh(bodyGeo, coreMat);
      const ring = new T.Mesh(ringGeo, new T.MeshBasicMaterial({ color: 0xff7043 }));
      grp.add(core, ring);
      this.scene.add(grp);
      return { d, grp, coreMat, ring };
    });
  }

  _addStarStreaks() {
    this.streakCount = 120;
    this.streaks = new T.InstancedMesh(
      new T.BoxGeometry(0.08, 0.08, 1),
      new T.MeshBasicMaterial({ color: 0xbef6ff, transparent: true, opacity: 0.55, depthWrite: false }),
      this.streakCount
    );
    this.streaks.frustumCulled = false;
    this.scene.add(this.streaks);
    const r = makeRand(314);
    this.streakSeeds = Array.from({ length: this.streakCount }, () => ({
      rx: (r() - 0.5) * 120,
      ry: (r() - 0.5) * 84,
      z: r(),
    }));
    this.dummy = new T.Object3D();
  }

  _addLaserMeshes() {
    this.maxLasers = 64;
    this.lasers = new T.InstancedMesh(
      new T.BoxGeometry(0.32, 0.32, 6.5),
      new T.MeshBasicMaterial({ color: 0x70f8ff }),
      this.maxLasers
    );
    this.lasers.frustumCulled = false;
    this.scene.add(this.lasers);
  }

  _addFighter() {
    const g = new T.Group();
    const hull = new T.MeshPhysicalMaterial({ color: 0xf0f5fa, metalness: 0.45, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.08 });
    const trim = new T.MeshStandardMaterial({ color: 0x0f3b78, metalness: 0.65, roughness: 0.25 });
    const accent = new T.MeshBasicMaterial({ color: 0x5df4ff });
    const glass = new T.MeshPhysicalMaterial({ color: 0x102e4a, metalness: 0.9, roughness: 0.06, clearcoat: 1.0 });

    const part = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new T.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      g.add(m);
      return m;
    };

    // Main fuselage & sleek nose
    part(new T.ConeGeometry(1.15, 6.8, 6), hull, 0, 0, -1.2, -Math.PI / 2, 0, 0);
    part(new T.BoxGeometry(1.6, 0.85, 3.2), trim, 0, -0.05, 1.3);
    // Cockpit canopy
    part(new T.SphereGeometry(0.75, 12, 8), glass, 0, 0.48, -0.7).scale.set(0.78, 0.62, 1.9);
    // Swept delta wings & vertical stabilizers
    for (const s of [-1, 1]) {
      const wing = part(new T.BoxGeometry(4.2, 0.14, 2.2), hull, s * 2.15, -0.1, 0.8, 0, s * 0.44, s * -0.08);
      void wing;
      part(new T.BoxGeometry(0.18, 1.25, 1.5), trim, s * 3.85, 0.4, 1.5, 0, 0, s * -0.35);
      // Glowing wingtip strips + laser barrels
      part(new T.BoxGeometry(0.14, 0.14, 1.9), accent, s * 3.9, -0.12, 1.1);
      part(new T.CylinderGeometry(0.11, 0.14, 2.1, 8), trim, s * 2.35, -0.22, -0.8, Math.PI / 2);
      // Engine nacelles
      part(new T.CylinderGeometry(0.45, 0.56, 2.5, 10), trim, s * 0.92, -0.06, 1.95, Math.PI / 2);
    }

    // Volumetric Twin Afterburner Thruster Plumes
    const flameMat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { boost: { value: 0 }, time: { value: 0 }, fever: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `
        uniform float boost, time, fever; varying vec2 vUv;
        void main() {
          float fade = (1.0 - vUv.y) * smoothstep(0.0, 0.18, vUv.y);
          float flicker = 0.85 + 0.15 * sin(time * 55.0 + vUv.y * 18.0);
          vec3 col = mix(vec3(0.25, 0.88, 1.0), vec3(1.0, 0.72, 0.25), clamp(boost * 0.7 + fever * 0.5, 0.0, 1.0));
          gl_FragColor = vec4(col * flicker * 1.35, fade * (0.62 + 0.38 * boost));
        }`,
    });
    const flameGeo = new T.ConeGeometry(0.42, 4.2, 10);
    flameGeo.translate(0, -2.1, 0);
    flameGeo.rotateX(Math.PI / 2);
    this.flames = [];
    for (const s of [-1, 1]) {
      const f = new T.Mesh(flameGeo, flameMat);
      f.position.set(s * 0.92, -0.06, 3.15);
      g.add(f);
      this.flames.push(f);
    }
    this.flameMat = flameMat;

    // Protective energy shield bubble visible on impact
    this.shieldBubble = new T.Mesh(
      new T.SphereGeometry(4.8, 16, 12),
      new T.MeshBasicMaterial({ color: 0x5df4ff, transparent: true, opacity: 0, wireframe: true, depthWrite: false })
    );
    g.add(this.shieldBubble);

    // Wingtip Plasma Contrail Ribbons & Active Gravity Slingshot Tether Beam
    this.trailCount = 48;
    this.trails = new T.InstancedMesh(
      new T.BoxGeometry(0.18, 0.18, 2.2),
      new T.MeshBasicMaterial({ color: 0x62f5ff, transparent: true, opacity: 0.65, depthWrite: false, blending: T.AdditiveBlending }),
      this.trailCount
    );
    this.trails.frustumCulled = false;
    this.scene.add(this.trails);
    this.trailCursor = 0;
    this.trailRing = Array.from({ length: this.trailCount }, () => ({ pos: new T.Vector3(), quat: new T.Quaternion(), life: 0 }));

    this.tetherMat = new T.LineBasicMaterial({ color: 0xffdb66, transparent: true, opacity: 0 });
    this.tetherGeo = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]);
    this.tether = new T.Line(this.tetherGeo, this.tetherMat);
    this.tether.frustumCulled = false;
    this.scene.add(this.tether);

    this.fighter = g;
    this.scene.add(this.fighter);
  }

  projectPoint(pos) {
    const v = new T.Vector3(...pos);
    v.project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * 100,
      y: (-v.y * 0.5 + 0.5) * 100,
      behind: v.z > 1,
    };
  }

  render(ship, dt, mode, { arcade = null, motion = true } = {}) {
    this.totalTime += dt;
    this.skyDome.material.uniforms.time.value = this.totalTime;

    // Position Starfighter with yaw, pitch, roll (YXZ order prevents gimbal wobble)
    this.fighter.position.set(...ship.pos);
    this.fighter.rotation.order = 'YXZ';
    this.fighter.rotation.set(ship.pitch, ship.yaw, ship.roll);

    // Thruster flames
    const boostAmt = ship.boosting ? (ship.overdrive > 0 ? 1.5 : 1.0) : 0.35;
    this.flameMat.uniforms.boost.value = boostAmt;
    this.flameMat.uniforms.time.value = this.totalTime;
    this.flameMat.uniforms.fever.value = arcade?.fever ? 1 : 0;
    for (const f of this.flames) f.scale.set(1, 1, 0.7 + boostAmt * 1.45);
    this.shieldBubble.material.opacity = ship.shieldHit > 0 ? Math.sin(this.totalTime * 35) * 0.25 + 0.35 : 0;

    // Animate Planets, Orbiting Stations & Gravity Wells
    for (const bm of this.bodyMeshes) {
      if (bm.mat.uniforms?.time) bm.mat.uniforms.time.value = this.totalTime;
      bm.sphere.rotation.y += dt * 0.04;
      if (bm.grp.userData.sat) {
        const sat = bm.grp.userData.sat;
        const orb = sat.userData.orbit;
        const a = this.totalTime * orb.speed;
        sat.position.set(Math.cos(a) * orb.radius, 12 + Math.sin(a * 0.7) * 8, Math.sin(a) * orb.radius);
        sat.rotation.y = -a;
      }
      const isActiveWell = ship.slingshotBody?.id === bm.body.id;
      bm.well.rotation.z += dt * (isActiveWell ? 1.8 : 0.25);
      bm.well.material.opacity = isActiveWell ? 0.58 + Math.sin(this.totalTime * 10) * 0.2 : bm.body.slingshotDone ? 0.08 : 0.24;
      bm.well.material.color.setHex(isActiveWell ? 0xffdb6e : bm.body.kind === 'sun' ? 0xffbb55 : 0x56f6ff);
    }

    // Active Gravity Slingshot Energy Tether Beam between Fighter and Planet Core
    if (this.tether && ship.slingshotBody && !ship.slingshotBody.slingshotDone && mode === 'race') {
      const tp = this.tetherGeo.attributes.position.array;
      tp[0] = ship.pos[0]; tp[1] = ship.pos[1]; tp[2] = ship.pos[2];
      tp[3] = ship.slingshotBody.pos[0]; tp[4] = ship.slingshotBody.pos[1]; tp[5] = ship.slingshotBody.pos[2];
      this.tetherGeo.attributes.position.needsUpdate = true;
      this.tetherMat.opacity = 0.35 + ship.slingshotCharge * 0.65;
    } else if (this.tetherMat) {
      this.tetherMat.opacity = 0;
    }

    // Wingtip Ion Contrail Ribbons
    if (this.trails && (mode === 'race' || mode === 'quiz')) {
      for (const s of [-3.85, 3.85]) {
        const slot = this.trailRing[this.trailCursor++ % this.trailCount];
        slot.pos.set(s, -0.1, 1.8).applyQuaternion(this.fighter.quaternion).add(this.fighter.position);
        slot.quat.copy(this.fighter.quaternion);
        slot.life = 1;
      }
    }
    if (this.trails) {
      for (let i = 0; i < this.trailCount; i++) {
        const tr = this.trailRing[i];
        tr.life = Math.max(0, tr.life - dt * 2.2);
        if (tr.life <= 0) {
          this.dummy.scale.setScalar(0);
        } else {
          this.dummy.position.copy(tr.pos);
          this.dummy.quaternion.copy(tr.quat);
          this.dummy.scale.set(tr.life, tr.life, 0.8 + tr.life * 1.4);
        }
        this.dummy.updateMatrix();
        this.trails.setMatrixAt(i, this.dummy.matrix);
      }
      this.trails.instanceMatrix.needsUpdate = true;
    }

    // Animate Gates
    for (const gm of this.gateMeshes) {
      gm.inner.rotation.z = this.totalTime * (gm.gate.shortcut ? 2.8 : 1.2);
      gm.grp.visible = !gm.gate.passed;
    }

    // Animate Collectible Plasma Orbs
    for (const om of this.orbMeshes) {
      om.m.visible = !om.orb.collected;
      if (om.m.visible) {
        om.m.position.set(...om.orb.p);
        om.m.rotation.y = this.totalTime * 2.5 + om.orb.id;
        om.m.rotation.x = this.totalTime * 1.4;
      }
    }

    // Asteroids InstancedMesh
    for (let i = 0; i < this.course.asteroids.length; i++) {
      const a = this.course.asteroids[i];
      if (!a.alive) {
        this.astDummy.scale.setScalar(0);
      } else {
        this.astDummy.position.set(...a.p);
        this.astDummy.rotation.set(this.totalTime * a.rotSpeed[0], this.totalTime * a.rotSpeed[1], 0);
        this.astDummy.scale.setScalar(a.radius);
      }
      this.astDummy.updateMatrix();
      this.asteroidMesh.setMatrixAt(i, this.astDummy.matrix);
    }
    this.asteroidMesh.instanceMatrix.needsUpdate = true;

    // Drones
    for (const dm of this.droneMeshes) {
      dm.grp.visible = dm.d.alive;
      if (!dm.d.alive) continue;
      dm.grp.position.set(...dronePosition(dm.d, this.totalTime));
      dm.grp.rotation.y = this.totalTime * 2.2;
      dm.ring.rotation.x = this.totalTime * 3.1;
      dm.coreMat.emissive.setHex(dm.d.flash > 0 ? 0xffffff : 0xff3f68);
    }

    // Plasma Laser Bolts
    let li = 0;
    for (const s of ship.shots) {
      if (li >= this.maxLasers) break;
      this.dummy.position.set(...s.p);
      this.dummy.lookAt(s.p[0] + s.v[0], s.p[1] + s.v[1], s.p[2] + s.v[2]);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.lasers.setMatrixAt(li++, this.dummy.matrix);
    }
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    while (li < this.maxLasers) this.lasers.setMatrixAt(li++, this.dummy.matrix);
    this.lasers.instanceMatrix.needsUpdate = true;

    // Hyperspace Star Streaks synced cleanly to speed & boost
    const fwd = new T.Vector3(0, 0, -1).applyQuaternion(this.fighter.quaternion);
    const right = new T.Vector3(1, 0, 0).applyQuaternion(this.fighter.quaternion);
    const up = new T.Vector3(0, 1, 0).applyQuaternion(this.fighter.quaternion);
    const streakLen = mode === 'race' ? clamp((ship.speed - 65) * 0.14 + (ship.boosting ? 7 : 0), 0.5, 22) : 1.5;
    for (let i = 0; i < this.streakCount; i++) {
      const sd = this.streakSeeds[i];
      const zc = ((sd.z - this.totalTime * (ship.speed * 0.011)) % 1 + 1) % 1;
      const dist = zc * 190 - 15;
      this.dummy.position.copy(this.fighter.position).addScaledVector(fwd, dist).addScaledVector(right, sd.rx).addScaledVector(up, sd.ry);
      this.dummy.quaternion.copy(this.fighter.quaternion);
      this.dummy.scale.set(1, 1, streakLen);
      this.dummy.updateMatrix();
      this.streaks.setMatrixAt(i, this.dummy.matrix);
    }
    this.streaks.instanceMatrix.needsUpdate = true;

    // Follow Camera (dramatic menu orbit vs nimble 6-DOF combat/race chase)
    const desired = new T.Vector3();
    const target = new T.Vector3();
    if (mode === 'menu') {
      const a = this.totalTime * 0.22;
      desired.copy(this.fighter.position).addScaledVector(fwd, -16).addScaledVector(right, Math.sin(a) * 14).addScaledVector(up, 5.5);
      target.copy(this.fighter.position).addScaledVector(fwd, 32);
    } else {
      const chaseDist = 14.5 + (ship.boosting ? 3.5 : 0);
      desired.copy(this.fighter.position).addScaledVector(fwd, -chaseDist).addScaledVector(up, 4.4);
      target.copy(this.fighter.position).addScaledVector(fwd, 44);
    }

    if (!this.camReady) {
      this.camPos.copy(desired);
      this.camTarget.copy(target);
      this.camReady = true;
    } else {
      this.camPos.lerp(desired, 1 - Math.exp(-dt * 12));
      this.camTarget.lerp(target, 1 - Math.exp(-dt * 16));
    }

    this.camera.position.copy(this.camPos);
    if (motion && arcade?.shake > 0.01 && mode === 'race') {
      this.camera.position.x += Math.sin(this.totalTime * 59) * arcade.shake * 0.45;
      this.camera.position.y += Math.cos(this.totalTime * 67) * arcade.shake * 0.35;
    }
    this.camera.lookAt(this.camTarget);
    const targetFov = mode === 'race' ? 66 + clamp((ship.speed - 80) * 0.14 + (ship.overdrive > 0 ? 11 : 0), 0, 24) : 64;
    this.camera.fov = motion ? T.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-dt * 6)) : 64;
    this.camera.updateProjectionMatrix();

    // Align shadow frustum around fighter
    this.sunLight.target.position.copy(this.fighter.position);
    this.renderer.render(this.scene, this.camera);
  }
}
