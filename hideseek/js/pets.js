/* NEON CITY — wild pets: five species, three evolution stages, procedural toon models. */
(function () {
  'use strict';
  const AGP = (window.AGP = window.AGP || {});
  const U = AGP.U;

  const SPECIES = [
    {
      id: 'pyfox', name: '파이폭스', element: 'fire', emoji: '🔥', rarity: 1.0,
      color: 0xff7a3c, accent: 0xffd166, eye: 0xffe08a,
      desc: '꼬리 끝에 작은 불씨를 달고 다니는 여우. 화가 나면 꼬리가 활활 탄다.',
      sound: '파이!'
    },
    {
      id: 'aquaring', name: '아쿠아링', element: 'water', emoji: '💧', rarity: 1.0,
      color: 0x49b8ff, accent: 0xa8ecff, eye: 0x0b3a55,
      desc: '골목의 물웅덩이에서 태어난 물방울 슬라임. 기분이 좋으면 몸이 반짝인다.',
      sound: '아쿠~'
    },
    {
      id: 'voltcat', name: '볼트캣', element: 'electric', emoji: '⚡', rarity: 1.15,
      color: 0xffd23f, accent: 0x2b2b3a, eye: 0x1a1a26,
      desc: '가로등 아래에서 정전기를 모으는 고양이. 꼬리가 번개 모양이다.',
      sound: '냐아!'
    },
    {
      id: 'leaffowl', name: '리프올', element: 'grass', emoji: '🌿', rarity: 1.0,
      color: 0x6fce7a, accent: 0xe4ff9a, eye: 0x2a4a1c,
      desc: '공원 나무 위에 사는 부엉이. 날개 대신 나뭇잎이 달려 있다.',
      sound: '부엉!'
    },
    {
      id: 'shadowwolf', name: '섀도우울프', element: 'dark', emoji: '🌙', rarity: 1.4,
      color: 0x7b5aa8, accent: 0x2a1c3c, eye: 0xff5f8f,
      desc: '뒷골목 그림자에서 나오는 늑대. 눈빛만으로도 도시의 개들이 짖는다.',
      sound: '크르르…'
    }
  ];
  const BY_ID = {};
  SPECIES.forEach((s) => { BY_ID[s.id] = s; });

  const ELEMENTS = {
    fire: { name: '불꽃', color: 0xff6b35, css: '#ff8a4c', strong: ['grass'], weak: ['water'] },
    water: { name: '물', color: 0x3fb6ff, css: '#5cc8ff', strong: ['fire'], weak: ['grass'] },
    grass: { name: '풀', color: 0x54d17a, css: '#7ce59a', strong: ['water'], weak: ['fire'] },
    electric: { name: '번개', color: 0xffd23f, css: '#ffdf6b', strong: ['water', 'dark'], weak: ['grass'] },
    dark: { name: '어둠', color: 0xa06bff, css: '#b98cff', strong: ['grass', 'electric'], weak: ['fire'] }
  };

  function typeMultiplier(atk, def) {
    const a = ELEMENTS[atk], d = ELEMENTS[def];
    if (!a || !d) return 1;
    if (a.strong.indexOf(def) >= 0) return 1.6;
    if (a.weak.indexOf(def) >= 0) return 0.65;
    if ((atk === 'electric' && def === 'dark') || (atk === 'dark' && def === 'electric')) return 1.45;
    return 1;
  }

  const STAGE_SCALE = [0.62, 0.86, 1.12];
  const STAGE_NAME = ['', '성장기', '각성기'];

  function toon(color, emissive, ei) {
    const m = U.toon(color);
    if (emissive) { m.emissive = new THREE.Color(emissive); m.emissiveIntensity = ei == null ? 0.6 : ei; }
    return m;
  }

  const DOT_INK = new THREE.MeshBasicMaterial({ color: 0x241a1e });
  const DOT_SHINE = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const BLUSH = new THREE.MeshBasicMaterial({ color: 0xff7f9f, transparent: true, opacity: 0.65, depthWrite: false });
  function eyePair(parent, tex, y, z, spread, size, rotY) {
    // simple dot eyes with one shine dot: same face language as the trainer
    const dots = [], shines = [];
    [-1, 1].forEach((sx) => {
      const x = sx * spread * 1.08;
      const m = new THREE.Matrix4().makeScale(1, 1.1, 0.5);
      m.setPosition(x, y, z);
      dots.push({ geo: new THREE.SphereGeometry(size * 0.3, 12, 9), matrix: m });
      shines.push({ geo: new THREE.SphereGeometry(size * 0.1, 8, 6), matrix: new THREE.Matrix4().makeTranslation(x - size * 0.1, y + size * 0.12, z + size * 0.14) });
    });
    parent.add(new THREE.Mesh(U.mergeGeoms(dots), DOT_INK));
    parent.add(new THREE.Mesh(U.mergeGeoms(shines), DOT_SHINE));
    size *= 1.3;
    const cheeks = [-1, 1].map((sx) => {
      const m = new THREE.Matrix4().makeRotationY(sx * ((rotY || 0.25) + 0.25));
      m.scale(new THREE.Vector3(1, 0.6, 1));
      m.setPosition(sx * (spread * 1.08 + size * 0.55), y - size * 0.62, z - 0.02);
      return { geo: new THREE.CircleGeometry(size * 0.32, 12), matrix: m };
    });
    parent.add(new THREE.Mesh(U.mergeGeoms(cheeks), BLUSH));
  }

  let _eyeTex = null;
  function petEyeTexture(color) {
    const key = color.toString(16);
    if (_eyeTex && _eyeTex[key]) return _eyeTex[key];
    const c = new THREE.Color(color);
    const cv = U.canvas(64, 72, (ctx) => {
      ctx.clearRect(0, 0, 64, 72);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.ellipse(32, 38, 22, 30, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = `rgb(${Math.floor(c.r * 255)},${Math.floor(c.g * 255)},${Math.floor(c.b * 255)})`;
      ctx.beginPath(); ctx.ellipse(32, 42, 16, 22, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(10,6,16,0.92)';
      ctx.beginPath(); ctx.ellipse(32, 44, 9, 14, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath(); ctx.ellipse(25, 30, 6, 8, -0.4, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.ellipse(38, 54, 3.5, 4.5, 0, 0, 6.283); ctx.fill();
    });
    _eyeTex = _eyeTex || {};
    _eyeTex[key] = U.texture(cv);
    return _eyeTex[key];
  }

  function auraSprite(color, size, opacity) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: U.glowTexture(200, 200, 255), color: color, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: opacity
    }));
    s.scale.set(size, size, 1);
    return s;
  }

  function flameParticles(color) {
    const n = 18;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 0.5;
      pos[i * 3 + 1] = Math.random() * 1.2;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      map: U.glowTexture(255, 150, 80), color: color, size: 0.55, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, opacity: 0.85
    });
    return new THREE.Points(geo, mat);
  }

  function buildPet(speciesId, stage, opts) {
    opts = opts || {};
    const sp = BY_ID[speciesId] || SPECIES[0];
    stage = U.clamp(stage || 1, 1, 3);
    const g = new THREE.Group();
    const mat = toon(sp.color);
    const accent = toon(sp.accent);
    const dark = toon(0x241c30);
    const eyeTex = petEyeTexture(sp.eye);
    let bobT = Math.random() * 6;
    const parts = {};

    if (sp.id === 'pyfox') {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.44, 16, 12), mat);
      body.scale.set(0.95, 0.9, 1.25);
      body.position.y = 0.46;
      g.add(body);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), accent);
      belly.scale.set(1, 0.9, 0.7);
      belly.position.set(0, 0.4, 0.3);
      g.add(belly);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), mat);
      head.position.set(0, 0.86, 0.26);
      g.add(head);
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 8), accent);
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, 0.79, 0.56);
      g.add(snout);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), dark);
      nose.position.set(0, 0.8, 0.7);
      g.add(nose);
      const earItems = [], earInItems = [];
      for (const sx of [-1, 1]) {
        const m = new THREE.Matrix4().makeRotationZ(sx * -0.2);
        m.setPosition(sx * 0.18, 1.12, 0.2);
        earItems.push({ geo: new THREE.ConeGeometry(0.13, 0.34, 4), matrix: m.clone() });
        const m2 = new THREE.Matrix4().makeRotationZ(sx * -0.2);
        m2.setPosition(sx * 0.18, 1.1, 0.24);
        earInItems.push({ geo: new THREE.ConeGeometry(0.07, 0.2, 4), matrix: m2 });
      }
      g.add(new THREE.Mesh(U.mergeGeoms(earItems), mat));
      g.add(new THREE.Mesh(U.mergeGeoms(earInItems), accent));
      eyePair(head, eyeTex, 0.06, 0.265, 0.11, 0.16, 0.3);
      // tails
      const tails = [];
      const tailCount = stage;
      for (let i = 0; i < tailCount; i++) {
        const pivot = new THREE.Group();
        pivot.position.set(0, 0.5, -0.4);
        const tl = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.7, 8), mat);
        tl.rotation.x = -1.15;
        tl.position.set(0, 0.16, -0.3);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), accent);
        tip.position.set(0, 0.34, -0.62);
        pivot.add(tl); pivot.add(tip);
        pivot.rotation.y = (i - (tailCount - 1) / 2) * 0.5;
        g.add(pivot);
        tails.push(pivot);
      }
      parts.tails = tails;
      // legs (merged into one mesh)
      g.add(new THREE.Mesh(U.mergeGeoms([[-1, 0.24], [1, 0.24], [-1, -0.16], [1, -0.16]].map(([sx, sz]) => ({
        geo: new THREE.CylinderGeometry(0.075, 0.07, 0.3, 6),
        matrix: new THREE.Matrix4().makeTranslation(sx * 0.2, 0.16, sz)
      }))), mat));
      if (stage >= 2) {
        const crest = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.34, 4), toon(0xff9a3c, 0xff5a1a, 1.2));
        crest.position.set(0, 1.16, 0.16);
        crest.rotation.x = -0.3;
        g.add(crest);
      }
      if (stage >= 3) {
        const fire = flameParticles(0xff8a3c);
        fire.position.set(0, 0.9, -0.5);
        g.add(fire);
        parts.fire = fire;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.03, 6, 32), new THREE.MeshBasicMaterial({ color: 0xffa15c, transparent: true, opacity: 0.75, toneMapped: false }));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.06;
        g.add(ring);
        parts.ring = ring;
        const horns = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 4), toon(0xffcf6a, 0xff9a1a, 1.0));
        horns.position.set(0, 1.2, 0.05);
        horns.rotation.x = 0.5;
        g.add(horns);
      }
      parts.head = head;
    } else if (sp.id === 'aquaring') {
      const bodyMat = new THREE.MeshStandardMaterial({
        color: sp.color, transparent: true, opacity: 0.86, roughness: 0.15, metalness: 0.2,
        emissive: new THREE.Color(0x1a5a8a), emissiveIntensity: 0.5
      });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), bodyMat);
      body.position.y = 0.5;
      body.scale.set(1, 1, 1);
      g.add(body);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshBasicMaterial({ color: 0xd8f8ff, toneMapped: false, transparent: true, opacity: 0.8 }));
      core.position.set(0, 0.42, 0.1);
      g.add(core);
      eyePair(g, eyeTex, 0.6, 0.455, 0.175, 0.19, 0.3);
      const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.018, 4, 12, Math.PI), new THREE.MeshBasicMaterial({ color: 0x1a4a66 }));
      mouth.position.set(0, 0.47, 0.49);
      mouth.rotation.set(0, 0, Math.PI);
      g.add(mouth);
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), bodyMat);
      drop.position.set(0, 1.06, 0.04);
      drop.scale.set(0.7, 1.2, 0.7);
      g.add(drop);
      parts.body = body;
      if (stage >= 2) {
        g.add(new THREE.Mesh(U.mergeGeoms([-1, 1].map((sx) => {
          const m = new THREE.Matrix4().makeRotationZ(sx * 1.0);
          m.setPosition(sx * 0.46, 0.42, -0.1);
          return { geo: new THREE.ConeGeometry(0.16, 0.4, 4), matrix: m };
        })), toon(sp.accent, 0x2a6a9a, 0.6)));
      }
      if (stage >= 3) {
        const crown = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xa8f0ff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, toneMapped: false }));
        crown.position.set(0, 1.2, 0);
        g.add(crown);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.035, 6, 28), new THREE.MeshBasicMaterial({ color: 0x8fe4ff, transparent: true, opacity: 0.8, toneMapped: false }));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.12;
        g.add(ring);
        parts.ring = ring;
        const bubbles = [];
        for (let i = 0; i < 8; i++) {
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.05 + Math.random() * 0.05, 6, 5), new THREE.MeshBasicMaterial({ color: 0xcff6ff, transparent: true, opacity: 0.55 }));
          b.position.set((Math.random() - 0.5) * 0.9, 0.2 + Math.random() * 1.1, (Math.random() - 0.5) * 0.9);
          g.add(b);
          bubbles.push(b);
        }
        parts.bubbles = bubbles;
      }
    } else if (sp.id === 'voltcat') {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), mat);
      body.scale.set(0.9, 0.85, 1.3);
      body.position.y = 0.44;
      g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.29, 16, 12), mat);
      head.position.set(0, 0.86, 0.28);
      g.add(head);
      g.add(new THREE.Mesh(U.mergeGeoms([[-1, 1], [1, 1]].map(([sx]) => ({
        geo: new THREE.ConeGeometry(0.15, 0.32, 3),
        matrix: new THREE.Matrix4().makeTranslation(sx * 0.17, 1.13, 0.26)
      }))), mat));
      eyePair(head, eyeTex, 0.04, 0.26, 0.115, 0.17, 0.3);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), toon(0xff9db0));
      nose.position.set(0, 0.78, 0.55);
      g.add(nose);
      const whiskMat = new THREE.MeshBasicMaterial({ color: 0x22222e });
      const whiskItems = [];
      for (const sx of [-1, 1]) for (let i = 0; i < 2; i++) {
        const m = new THREE.Matrix4().makeRotationZ(sx * (0.1 + i * 0.1));
        m.setPosition(sx * 0.32, 0.78 + i * 0.05, 0.45);
        whiskItems.push({ geo: new THREE.BoxGeometry(0.34, 0.012, 0.012), matrix: m });
      }
      g.add(new THREE.Mesh(U.mergeGeoms(whiskItems), whiskMat));
      // stripes
      const stripeItems = [];
      for (let i = 0; i < 3; i++) {
        const m = new THREE.Matrix4().makeRotationX(0.2);
        m.setPosition(0, 0.52 + i * 0.12, -0.24 + i * 0.02);
        stripeItems.push({ geo: new THREE.BoxGeometry(0.42, 0.04, 0.16), matrix: m });
      }
      g.add(new THREE.Mesh(U.mergeGeoms(stripeItems), toon(sp.accent, 0x111118, 0.2)));
      // zigzag tail
      const tail = new THREE.Group();
      tail.position.set(0, 0.55, -0.48);
      for (let i = 0; i < 3; i++) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.24, 0.07), toon(sp.accent, 0x8a7a10, 0.6));
        seg.position.set(0, 0.1 + i * 0.2, -0.03 - i * 0.06);
        seg.rotation.x = (i % 2 === 0 ? 1 : -1) * 0.5;
        tail.add(seg);
      }
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 4), new THREE.MeshBasicMaterial({ color: 0xfff07a, toneMapped: false }));
      tip.position.set(0, 0.68, -0.2);
      tail.add(tip);
      g.add(tail);
      parts.tail = tail;
      g.add(new THREE.Mesh(U.mergeGeoms([[-1, 0.22], [1, 0.22], [-1, -0.16], [1, -0.16]].map(([sx, sz]) => ({
        geo: new THREE.CylinderGeometry(0.07, 0.065, 0.28, 6),
        matrix: new THREE.Matrix4().makeTranslation(sx * 0.19, 0.15, sz)
      }))), mat));
      if (stage >= 2) {
        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.035, 6, 16), toon(0x2a2a38, 0x444466, 0.3));
        collar.position.set(0, 0.66, 0.12);
        collar.rotation.x = Math.PI / 2 - 0.2;
        g.add(collar);
      }
      if (stage >= 3) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.03, 6, 32), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.75, toneMapped: false }));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.08;
        g.add(ring);
        parts.ring = ring;
        const bolts = new THREE.Group();
        for (let i = 0; i < 7; i++) {
          const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.03), new THREE.MeshBasicMaterial({ color: 0xfff7a8, toneMapped: false }));
          const a = (i / 7) * Math.PI * 2;
          b.position.set(Math.cos(a) * 0.62, 0.5 + Math.random() * 0.5, Math.sin(a) * 0.62);
          b.rotation.z = Math.random() * 2;
          bolts.add(b);
        }
        g.add(bolts);
        parts.bolts = bolts;
        const ears2 = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.26, 3), new THREE.MeshBasicMaterial({ color: 0xfff07a, toneMapped: false }));
        ears2.position.set(0.2, 1.3, 0.22);
        g.add(ears2);
      }
      parts.head = head;
    } else if (sp.id === 'leaffowl') {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), mat);
      body.scale.set(1, 1.05, 0.95);
      body.position.y = 0.54;
      g.add(body);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), toon(0xe8ffcf));
      belly.scale.set(1, 1.1, 0.6);
      belly.position.set(0, 0.46, 0.3);
      g.add(belly);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), mat);
      head.position.set(0, 1.02, 0.04);
      g.add(head);
      // big owl eye discs
      const discItems = [], pupilItems = [], glintItems = [];
      for (const sx of [-1, 1]) {
        const md = new THREE.Matrix4().makeRotationY(sx * 0.2);
        md.setPosition(sx * 0.15, 1.06, 0.34);
        discItems.push({ geo: new THREE.CircleGeometry(0.17, 16), matrix: md });
        pupilItems.push({ geo: new THREE.SphereGeometry(0.09, 10, 8), matrix: new THREE.Matrix4().makeTranslation(sx * 0.15, 1.06, 0.38) });
        glintItems.push({ geo: new THREE.SphereGeometry(0.026, 6, 5), matrix: new THREE.Matrix4().makeTranslation(sx * 0.12 + 0.03, 1.1, 0.44) });
      }
      g.add(new THREE.Mesh(U.mergeGeoms(discItems), toon(0xf2ffe0)));
      g.add(new THREE.Mesh(U.mergeGeoms(pupilItems), new THREE.MeshBasicMaterial({ color: 0x22331a })));
      g.add(new THREE.Mesh(U.mergeGeoms(glintItems), new THREE.MeshBasicMaterial({ color: 0xffffff })));
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 4), toon(0xffbf5a));
      beak.rotation.x = Math.PI / 2;
      beak.position.set(0, 0.96, 0.42);
      g.add(beak);
      // leaf wings
      const wingItems = [-1, 1].map((sx) => {
        const m = new THREE.Matrix4().makeRotationZ(sx * 1.5);
        m.setPosition(sx * 0.46, 0.62, 0);
        return { geo: new THREE.ConeGeometry(0.16, 0.5, 4), matrix: m };
      });
      g.add(new THREE.Mesh(U.mergeGeoms(wingItems), toon(0x54c07a)));
      // tuft leaves
      const tuftItems = [];
      for (let i = 0; i < 3; i++) {
        const m = new THREE.Matrix4().makeRotationZ((i - 1) * 0.4);
        m.setPosition((i - 1) * 0.09, 1.42, 0);
        tuftItems.push({ geo: new THREE.ConeGeometry(0.06, 0.34, 4), matrix: m });
      }
      g.add(new THREE.Mesh(U.mergeGeoms(tuftItems), toon(0x8ce88f)));
      const fl = [];
      for (const [sx, sz] of [[-1, 0.12], [1, 0.12]]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.22, 6), toon(0xffbf5a));
        leg.position.set(sx * 0.16, 0.18, sz);
        g.add(leg);
      }
      parts.head = head;
      if (stage >= 2) {
        for (const sx of [-1, 1]) {
          const bigLeaf = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.7, 4), toon(0x3fae67));
          bigLeaf.position.set(sx * 0.55, 0.75, -0.05);
          bigLeaf.rotation.z = sx * 1.15;
          g.add(bigLeaf);
        }
      }
      if (stage >= 3) {
        const crown = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 6, 20), new THREE.MeshBasicMaterial({ color: 0xd8ffa0, transparent: true, opacity: 0.85, toneMapped: false }));
        crown.rotation.x = Math.PI / 2;
        crown.position.y = 1.36;
        g.add(crown);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.03, 6, 30), new THREE.MeshBasicMaterial({ color: 0x9dffb0, transparent: true, opacity: 0.7, toneMapped: false }));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.06;
        g.add(ring);
        parts.ring = ring;
        const leaves = [];
        for (let i = 0; i < 7; i++) {
          const lf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 4), toon(0xa8f090));
          const a = (i / 7) * Math.PI * 2;
          lf.position.set(Math.cos(a) * 0.8, 0.5 + Math.random() * 0.8, Math.sin(a) * 0.8);
          lf.rotation.z = Math.random() * 2;
          g.add(lf);
          leaves.push(lf);
        }
        parts.leaves = leaves;
      }
    } else {
      // shadowwolf
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.44, 16, 12), mat);
      body.scale.set(0.85, 0.8, 1.45);
      body.position.y = 0.5;
      g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 12), mat);
      head.position.set(0, 0.8, 0.6);
      g.add(head);
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.44, 6), mat);
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, 0.72, 0.92);
      g.add(snout);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), toon(0x120c1c));
      nose.position.set(0, 0.75, 1.12);
      g.add(nose);
      g.add(new THREE.Mesh(U.mergeGeoms([[-1, 1], [1, 1]].map(([sx]) => {
        const m = new THREE.Matrix4().makeRotationZ(sx * -0.18);
        m.setPosition(sx * 0.19, 1.1, 0.52);
        return { geo: new THREE.ConeGeometry(0.13, 0.4, 3), matrix: m };
      })), mat));
      // glowing eyes
      const eyeMat = new THREE.MeshBasicMaterial({ color: sp.eye, toneMapped: false });
      g.add(new THREE.Mesh(U.mergeGeoms([-1, 1].map((sx) => {
        const m = new THREE.Matrix4().makeScale(1.3, 0.8, 0.7);
        m.setPosition(sx * 0.12, 0.85, 0.86);
        return { geo: new THREE.SphereGeometry(0.055, 8, 6), matrix: m };
      })), eyeMat));
      const mane = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), toon(sp.accent));
      mane.scale.set(0.9, 1.0, 0.6);
      mane.position.set(0, 0.9, 0.36);
      g.add(mane);
      const tail = new THREE.Group();
      tail.position.set(0, 0.6, -0.6);
      const tl = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.8, 6), mat);
      tl.rotation.x = -1.0;
      tl.position.set(0, 0.1, -0.36);
      tail.add(tl);
      g.add(tail);
      parts.tail = tail;
      g.add(new THREE.Mesh(U.mergeGeoms([[-1, 0.34], [1, 0.34], [-1, -0.22], [1, -0.22]].map(([sx, sz]) => ({
        geo: new THREE.CylinderGeometry(0.08, 0.07, 0.34, 6),
        matrix: new THREE.Matrix4().makeTranslation(sx * 0.24, 0.18, sz)
      }))), mat));
      if (stage >= 2) {
        for (let i = 0; i < 4; i++) {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.26, 4), toon(sp.accent));
          spike.position.set(0, 0.72 + i * 0.04, 0.1 - i * 0.16);
          spike.rotation.x = -0.4;
          g.add(spike);
        }
      }
      if (stage >= 3) {
        const aura = auraSprite(0xb06bff, 2.6, 0.5);
        aura.position.y = 0.75;
        g.add(aura);
        parts.aura = aura;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.035, 6, 30), new THREE.MeshBasicMaterial({ color: 0xc08cff, transparent: true, opacity: 0.8, toneMapped: false }));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.06;
        g.add(ring);
        parts.ring = ring;
        const horns = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.34, 4), new THREE.MeshBasicMaterial({ color: 0xff7aa8, toneMapped: false }));
        horns.position.set(0, 1.03, 0.44);
        horns.rotation.x = 0.3;
        g.add(horns);
      }
      parts.head = head;
    }

    // evolution crown glow for stage 3
    g.scale.setScalar(STAGE_SCALE[stage - 1] * (opts.scale || 1));
    g.userData = {
      species: sp.id, stage, element: sp.element, parts,
      baseScale: STAGE_SCALE[stage - 1]
    };

    let t0 = bobT;
    g.userData.update = function (dt, t) {
      t0 += dt;
      const moving = g.userData.moving;
      const hop = moving ? Math.abs(Math.sin(t0 * 9)) : 0;
      const bob = moving ? hop * 0.18 : Math.sin(t0 * 3.2) * 0.035;
      g.position.y = (opts.baseY || 0) + bob;
      const base = STAGE_SCALE[stage - 1] * (opts.scale || 1);
      const sq = moving ? (hop - 0.5) * 0.12 : Math.sin(t0 * 3.2) * 0.02;
      g.scale.set(base * (1 - sq * 0.5), base * (1 + sq), base * (1 - sq * 0.5));
      if (parts.tail) parts.tail.rotation.y = Math.sin(t0 * 2.2) * 0.35;
      if (parts.tails) parts.tails.forEach((p, i) => { p.rotation.y = (i - 1) * 0.3 + Math.sin(t0 * 2.4 + i) * 0.25; });
      if (parts.ring) { parts.ring.rotation.z = t0 * 0.8; }
      if (parts.fire) {
        const ps = parts.fire.geometry.attributes.position;
        for (let i = 0; i < ps.count; i++) {
          let y = ps.getY(i) + dt * 0.9;
          if (y > 1.5) y = 0.4;
          ps.setY(i, y);
        }
        ps.needsUpdate = true;
      }
      if (parts.bubbles) parts.bubbles.forEach((b, i) => {
        b.position.y += dt * (0.25 + i * 0.02);
        if (b.position.y > 1.5) b.position.y = 0.15;
        b.position.x += Math.sin(t0 * 2 + i) * dt * 0.08;
      });
      if (parts.bolts) parts.bolts.rotation.y = t0 * 0.9;
      if (parts.leaves) parts.leaves.forEach((l, i) => {
        l.position.y = 0.5 + Math.sin(t0 * 1.4 + i) * 0.25 + 0.35;
        l.rotation.z += dt * 0.6;
      });
      if (parts.aura) parts.aura.material.opacity = 0.35 + Math.sin(t0 * 2.4) * 0.12;
      if (parts.head) parts.head.rotation.z = Math.sin(t0 * 1.6) * 0.03;
    };
    return g;
  }

  AGP.Pets = {
    SPECIES, BY_ID, ELEMENTS, buildPet, typeMultiplier, STAGE_SCALE,
    stageLabel(stage) { return STAGE_NAME[stage - 1] || ''; },
    titleOf(pet) {
      const sp = BY_ID[pet.species] || SPECIES[0];
      return sp.name + (pet.stage > 1 ? ' · ' + STAGE_NAME[pet.stage - 1] : '');
    }
  };
})();

