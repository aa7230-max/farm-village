/* NEON CITY — shared helpers. All game code written for this mini-app. */
(function () {
  'use strict';
  const AGP = (window.AGP = window.AGP || {});
  const TAU = Math.PI * 2;

  const U = {
    TAU,
    clamp(v, a, b) { return v < a ? a : v > b ? b : v; },
    lerp(a, b, t) { return a + (b - a) * t; },
    damp(a, b, lambda, dt) { return U.lerp(a, b, 1 - Math.exp(-lambda * dt)); },
    smoothstep(a, b, x) { const t = U.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); },
    rand(a, b) { return a + Math.random() * (b - a); },
    randInt(a, b) { return Math.floor(U.rand(a, b + 1)); },
    pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; },
    chance(p) { return Math.random() < p; },
    wrapAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; },
    dampAngle(a, b, lambda, dt) { return a + U.wrapAngle(b - a) * (1 - Math.exp(-lambda * dt)); },
    dist2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; },
    fmt(n) { return Math.round(n).toLocaleString('ko-KR'); },
    // deterministic rng so the city is identical every visit
    mulberry(seed) {
      let t = seed >>> 0;
      return function () {
        t += 0x6D2B79F5;
        let r = t;
        r = Math.imul(r ^ (r >>> 15), r | 1);
        r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
      };
    },
    el(id) { return document.getElementById(id); },
    elc(cls, tag, parent) {
      const e = document.createElement(tag || 'div');
      if (cls) e.className = cls;
      if (parent) parent.appendChild(e);
      return e;
    },
    setText(node, text) { if (node) node.textContent = String(text); },
    show(node, on) { if (node) node.classList.toggle('hidden', !on); },
    isTouch() { return matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window; },
    timeStr(ts) {
      const d = new Date(ts);
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }
  };

  /* ---------- storage (one key per thing, never rewritten on load) ---------- */
  U.store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        if (raw === null || raw === undefined) return fallback;
        return JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; }
      catch (e) { return false; }
    },
    del(key) { try { localStorage.removeItem(key); } catch (e) {} }
  };

  /* ---------- textures ---------- */
  U.canvas = function (w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    draw(ctx, w, h);
    return c;
  };

  U.texture = function (canvas, opts) {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 2;
    if (opts && opts.repeat) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(opts.repeat[0], opts.repeat[1]);
    }
    if (opts && opts.clamp) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
    return t;
  };

  U.glowTexture = function (r, g, b) {
    const cv = U.canvas(64, 64, (ctx) => {
      const grd = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.25, `rgba(${r},${g},${b},0.85)`);
      grd.addColorStop(0.6, `rgba(${r},${g},${b},0.22)`);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd; ctx.fillRect(0, 0, 64, 64);
    });
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  U.softDot = function () {
    const cv = U.canvas(32, 32, (ctx) => {
      const grd = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.4, 'rgba(255,255,255,0.5)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grd; ctx.fillRect(0, 0, 32, 32);
    });
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  let _toonGrad = null;
  U.toonGradient = function () {
    if (_toonGrad) return _toonGrad;
    const data = new Uint8Array([80, 80, 80, 255, 150, 150, 150, 255, 220, 220, 220, 255, 255, 255, 255, 255]);
    const t = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
    t.minFilter = THREE.NearestFilter;
    t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    _toonGrad = t;
    return t;
  };

  U.toon = function (color, opts) {
    const m = new THREE.MeshToonMaterial(Object.assign({
      color: color,
      gradientMap: U.toonGradient()
    }, opts || {}));
    return m;
  };

  U.roundedRect = function (ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  };

  /* ---------- geometry merge (keeps draw calls low) ---------- */
  U.mergeGeoms = function (items) {
    const positions = [], normals = [], uvs = [];
    items.forEach((it) => {
      const geo = it.geo.index ? it.geo.toNonIndexed() : it.geo;
      const arr = geo.attributes.position.array;
      const nor = geo.attributes.normal ? geo.attributes.normal.array : null;
      const uv = geo.attributes.uv ? geo.attributes.uv.array : null;
      const v = new THREE.Vector3();
      const nm = it.matrix ? new THREE.Matrix3().getNormalMatrix(it.matrix) : null;
      const nv = new THREE.Vector3();
      for (let i = 0; i < arr.length; i += 3) {
        v.set(arr[i], arr[i + 1], arr[i + 2]);
        if (it.matrix) v.applyMatrix4(it.matrix);
        positions.push(v.x, v.y, v.z);
        if (nor) {
          nv.set(nor[i], nor[i + 1], nor[i + 2]);
          if (nm) nv.applyMatrix3(nm).normalize();
          normals.push(nv.x, nv.y, nv.z);
        }
      }
      if (uv) for (let i = 0; i < uv.length; i++) uvs.push(uv[i]);
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    if (normals.length) out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    if (uvs.length) out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    return out;
  };

  /* ---------- collision ---------- */
  AGP.colliders = []; // {x0,x1,z0,z1}
  AGP.addCollider = function (x0, x1, z0, z1) {
    AGP.colliders.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) });
  };
  U.collide = function (pos, radius) {
    const list = AGP.colliders;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const cx = U.clamp(pos.x, c.x0, c.x1);
      const cz = U.clamp(pos.z, c.z0, c.z1);
      let dx = pos.x - cx, dz = pos.z - cz;
      let d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        let d = Math.sqrt(d2);
        if (d < 1e-4) {
          // push out along the nearest side
          const dl = pos.x - c.x0, dr = c.x1 - pos.x, db = pos.z - c.z0, dt = c.z1 - pos.z;
          const m = Math.min(dl, dr, db, dt);
          if (m === dl) pos.x = c.x0 - radius;
          else if (m === dr) pos.x = c.x1 + radius;
          else if (m === db) pos.z = c.z0 - radius;
          else pos.z = c.z1 + radius;
        } else {
          const push = (radius - d) / d;
          pos.x += dx * push;
          pos.z += dz * push;
        }
      }
    }
  };

  /* ---------- audio (optional: iPhone has no AudioContext) ---------- */
  const Sfx = {
    ctx: null,
    enabled: true,
    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { this.ctx = null; }
    },
    tone(freq, dur, type, gain, slideTo, delay) {
      if (!this.enabled || !this.ctx) return;
      const t0 = this.ctx.currentTime + (delay || 0);
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain || 0.08, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    },
    noise(dur, gain, filterFreq) {
      if (!this.enabled || !this.ctx) return;
      const len = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = filterFreq || 900;
      const g = this.ctx.createGain(); g.gain.value = gain || 0.1;
      src.connect(f); f.connect(g); g.connect(this.ctx.destination);
      src.start();
    },
    play(name) {
      if (!this.enabled || !this.ctx) return;
      switch (name) {
        case 'tap': this.tone(660, 0.07, 'triangle', 0.05); break;
        case 'hit': this.tone(180, 0.16, 'square', 0.07, 90); this.noise(0.12, 0.06, 1600); break;
        case 'capture': this.tone(523, 0.1, 'sine', 0.07); this.tone(784, 0.12, 'sine', 0.07, null, 0.1); this.tone(1046, 0.24, 'sine', 0.08, null, 0.22); break;
        case 'flee': this.tone(400, 0.2, 'sine', 0.05, 700); break;
        case 'evolve': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.07, null, i * 0.12)); break;
        case 'boost': this.noise(0.5, 0.12, 2400); this.tone(120, 0.5, 'sawtooth', 0.04, 320); break;
        case 'alert': this.tone(880, 0.35, 'square', 0.05, 440); break;
        case 'unlock': this.tone(392, 0.14, 'sine', 0.07); this.tone(587, 0.2, 'sine', 0.07, null, 0.12); break;
        case 'win': [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.06, null, i * 0.1)); break;
      }
    }
  };
  U.sfx = Sfx;

  AGP.U = U;
})();

