/* POCKET VILLAGE — "촛불 숨바꼭질" (the main game).
   The four roads from the plaza cut the village into four pizza slices = four stages.
   Each stage lights one slice. Snuff its 3 candles without being caught and the stage clears at once.
   Shadow seekers: stage 1 → 1, stage 2 → 2, stage 3 → 3, stage 4 → 3 and a little faster.
   Seekers: patrol → ❓ suspicious → ❗ chase → search → patrol.

   Modes: 'solo' (all on this device), 'host' (this device runs the seekers for both players and
   streams them), 'guest' (draws what the host streams, sends its own position and actions). */
(function () {
  'use strict';
  const AGP = (window.AGP = window.AGP || {});
  const U = AGP.U;

  const RULES = {
    stages: 4, stageTime: 90, intro: 5, clearPause: 2.5,
    seekersPerStage: [1, 2, 3, 3], speedMulPerStage: [1, 1, 1, 1.08],
    hearts: 3, coopBonusHeart: 1, invuln: 2,
    run: 5.0, walk: 2.6,
    noise: { run: 7, walk: 3, sneak: 1, crouch: 0.6, roll: 3, land: 4, pick: 1.6, snuff: 2 },
    patrol: 3.0, suspicious: 1.8, chase0: 5.0, chaseRamp: 0.15, chaseMax: 5.6, chaseCap: 6.0,
    fovHalf: 35 * Math.PI / 180, sight: 10, near: 1.8, instant: 3, confirm: 1.0,
    huntBias: 0.3, huntRadius: 9, peekBias: 0.35, peekTime: 1.6, callRadius: 22, coneRays: 22,
    crouchSight: 0.65, candleSightBonus: 3, candleLight: 4.5, candleReach: 1.6, candleTime: 1.5,
    candlesPerStage: 3, acornsPerStage: 5, pickDist: 1.0,
    lose: 4, search: 8, searchRadius: 6, catchDist: 0.9, hiddenFind: 1.5,
    outsideGrace: 3, campTime: 30, campRadius: 2.5, stun: 2.0
  };
  const STATES = ['patrol', 'suspicious', 'chase', 'search'];
  const C = { x: 0, z: 6 };
  const R0 = 6.5, R1 = 44;
  const SLICES = [
    { name: '북쪽 오두막길', ang: -Math.PI / 2 },
    { name: '동쪽 연못길', ang: 0 },
    { name: '남쪽 숲 입구', ang: Math.PI / 2 },
    { name: '서쪽 꽃밭길', ang: Math.PI }
  ];
  const PATHS = [[0, 6, 0, -14], [0, -14, -8, -16], [-8, -16, -21, -16], [0, 6, 0, 22], [0, 22, 14, 26], [0, 22, 0, 30],
    [0, 6, 16, 6], [16, 6, 26, 2], [0, 6, -14, 8], [-14, 8, -26, 18]];

  const segDist = (px, pz, x1, z1, x2, z2) => {
    const dx = x2 - x1, dz = z2 - z1, l2 = dx * dx + dz * dz || 1;
    const t = U.clamp(((px - x1) * dx + (pz - z1) * dz) / l2, 0, 1);
    return Math.hypot(px - (x1 + dx * t), pz - (z1 + dz * t));
  };
  const angDiff = (a, b) => Math.abs(U.wrapAngle(a - b));
  function sliceOf(x, z) {
    const r = Math.hypot(x - C.x, z - C.z);
    if (r < R0 || r > R1) return -1;
    const a = Math.atan2(z - C.z, x - C.x);
    for (let i = 0; i < SLICES.length; i++) if (angDiff(a, SLICES[i].ang) <= Math.PI / 4) return i;
    return -1;
  }
  const slicePoint = (i, r, off) => {
    const a = SLICES[i].ang + (off || 0);
    return { x: C.x + Math.cos(a) * r, z: C.z + Math.sin(a) * r };
  };
  function segHitsBox(x0, z0, x1, z1, b) {
    let t0 = 0, t1 = 1;
    const dx = x1 - x0, dz = z1 - z0;
    const clip = (p, q) => {
      if (Math.abs(p) < 1e-9) return q >= 0;
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
      return true;
    };
    return clip(-dx, x0 - b.x0) && clip(dx, b.x1 - x0) && clip(-dz, z0 - b.z0) && clip(dz, b.z1 - z0) && t1 - t0 > 0.02;
  }

  class HideSeek {
    constructor(game) {
      this.g = game;
      this.active = false;
      this.mode = 'solo';
      this.seekers = [];
      this.props = [];
      this.hideSpots = [];
      this.items = [];
      this.rng = U.mulberry(5150);
      this.dom = {
        bar: U.el('hsbar'), turn: U.el('hs-turn'), zone: U.el('hs-zone'), time: U.el('hs-time'),
        hearts: U.el('hs-hearts'), candles: U.el('hs-candles'), acorns: U.el('hs-acorns'), cover: U.el('hs-cover'),
        danger: U.el('danger'), result: U.el('hsresult'), stars: U.el('hs-stars'), stats: U.el('hs-stats'), title: U.el('hs-title'),
        invite: U.el('hsinvite')
      };
      this.buildProps();
      this.buildNightLayer();
      const again = U.el('hs-again'), home = U.el('hs-home'), btn = U.el('btn-hide');
      if (btn) btn.addEventListener('click', () => this.askStart());
      if (again) again.addEventListener('click', () => { U.show(this.dom.result, false); this.askStart(); });
      if (home) home.addEventListener('click', () => U.show(this.dom.result, false));
      const yes = U.el('hsinv-yes'), no = U.el('hsinv-no');
      if (yes) yes.addEventListener('click', () => { U.show(this.dom.invite, false); this.g.net.send('hs_join', {}); this.g.toast('짝꿍의 숨바꼭질에 들어가는 중…', 1500); });
      if (no) no.addEventListener('click', () => U.show(this.dom.invite, false));
      this.bindNet();
    }

    /* ======================= world pieces ======================= */
    clearOf(x, z, gap) {
      if (Math.abs(x) > 52 || Math.abs(z) > 52) return false;
      if (((x - 29) / 16) ** 2 + ((z + 14) / 12) ** 2 < 1) return false;
      if (PATHS.some(([a, b, c, d]) => segDist(x, z, a, b, c, d) < 3)) return false;
      for (const c of AGP.colliders) {
        const cx = U.clamp(x, c.x0, c.x1), cz = U.clamp(z, c.z0, c.z1);
        if (Math.hypot(x - cx, z - cz) < gap) return false;
      }
      return !this.props.some((p) => Math.hypot(p.x - x, p.z - z) < 3.2);
    }

    pickSpot(i, rMin, rMax, gap, rng) {
      rng = rng || this.rng;
      for (let k = 0; k < 60; k++) {
        const r = rMin + rng() * (rMax - rMin);
        const off = (rng() * 2 - 1) * (Math.PI / 4 - 0.1);
        const p = slicePoint(i, r, off);
        if (this.clearOf(p.x, p.z, gap)) return p;
      }
      return null;
    }

    buildProps() {
      const scene = this.g.scene;
      const bushMat = new THREE.MeshLambertMaterial({ color: 0x3f9a45, flatShading: true });
      const bushMat2 = new THREE.MeshLambertMaterial({ color: 0x57b552, flatShading: true });
      const crateMat = new THREE.MeshLambertMaterial({ color: 0xb98450 });
      const crateDark = new THREE.MeshLambertMaterial({ color: 0x8a5a34 });
      const hayMat = new THREE.MeshLambertMaterial({ color: 0xf0c75e });
      const wallMat = new THREE.MeshLambertMaterial({ color: 0xf2dcc0 });
      const roofMats = [0x7a9ad8, 0xe0806e, 0x8ac48a, 0xd8a85a].map((c) => new THREE.MeshLambertMaterial({ color: c }));
      const bushGeo = new THREE.SphereGeometry(1.15, 10, 8);
      SLICES.forEach((s, i) => {
        // a little storage shed in every slice: a solid wall to break the seekers' line of sight
        for (let n = 0; n < 2; n++) {
          const p = this.pickSpot(i, 12, 34, 3.2);
          if (!p) continue;
          const g = new THREE.Group();
          const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 2.6), wallMat); body.position.y = 1.1;
          const roof = new THREE.Mesh(new THREE.ConeGeometry(2.5, 1.3, 4), roofMats[i]); roof.position.y = 2.85; roof.rotation.y = Math.PI / 4; roof.scale.set(1.05, 1, 0.85);
          const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.4, 0.08), crateDark); door.position.set(0, 0.7, 1.32);
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.06), new THREE.MeshLambertMaterial({ color: 0x2a3a5a, emissive: 0x3a5a8a, emissiveIntensity: 0.3 })); win.position.set(1.0, 1.4, 1.32);
          [body, roof].forEach((m) => { m.castShadow = true; m.receiveShadow = true; });
          g.add(body, roof, door, win);
          g.position.set(p.x, 0, p.z);
          const ry = Math.round(this.rng() * 3) * Math.PI / 2;
          g.rotation.y = ry;
          scene.add(g);
          const hx = Math.abs(Math.cos(ry)) > 0.5 ? 1.65 : 1.35, hz = Math.abs(Math.cos(ry)) > 0.5 ? 1.35 : 1.65;
          AGP.addCollider(p.x - hx, p.x + hx, p.z - hz, p.z + hz);
          this.props.push({ kind: 'shed', x: p.x, z: p.z });
        }
        for (let n = 0; n < 6; n++) {
          const p = this.pickSpot(i, 9, 40, 2.0);
          if (!p) continue;
          const g = new THREE.Group();
          const a = new THREE.Mesh(bushGeo, bushMat); a.scale.set(1.25, 0.8, 1.25); a.position.y = 0.6;
          const b = new THREE.Mesh(bushGeo, bushMat2); b.scale.set(0.75, 0.6, 0.75); b.position.set(0.5, 1.05, 0.2);
          a.castShadow = true;
          g.add(a, b);
          g.position.set(p.x, 0, p.z);
          g.rotation.y = this.rng() * 6;
          scene.add(g);
          this.props.push({ kind: 'bush', x: p.x, z: p.z });
          this.hideSpots.push({ x: p.x, z: p.z, r: 1.15, mesh: g });
        }
        for (let n = 0; n < 5; n++) {
          const p = this.pickSpot(i, 10, 38, 2.4);
          if (!p) continue;
          const g = new THREE.Group();
          if (n % 2 === 0) {
            const c1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.4), crateMat); c1.position.y = 0.6;
            const c2 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.9, 1.0), crateMat); c2.position.set(0.15, 1.65, 0.1); c2.rotation.y = 0.5;
            const band = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.14, 1.44), crateDark); band.position.y = 0.6;
            g.add(c1, c2, band);
            AGP.addCollider(p.x - 0.75, p.x + 0.75, p.z - 0.75, p.z + 0.75);
          } else {
            const h1 = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.3, 14), hayMat); h1.rotation.z = Math.PI / 2; h1.position.y = 0.85;
            const h2 = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.3, 14), hayMat); h2.rotation.z = Math.PI / 2; h2.position.set(0, 0.85, 1.75);
            g.add(h1, h2);
            AGP.addCollider(p.x - 0.8, p.x + 0.8, p.z - 0.9, p.z + 2.6);
          }
          g.children.forEach((m) => { m.castShadow = true; });
          g.position.set(p.x, 0, p.z);
          scene.add(g);
          this.props.push({ kind: 'block', x: p.x, z: p.z });
        }
      });
      this.reedRows = (this.g.world.reedRows || []).slice();
      this.boxes = AGP.colliders.filter((c) => (c.x1 - c.x0) > 1.2 || (c.z1 - c.z0) > 1.2);
      this.trees = (this.g.world.treePositions || []).map((t) => ({ x: t.x, z: t.z, r: 0.95 * t.s }));
    }

    buildNightLayer() {
      const scene = this.g.scene;
      this.shades = SLICES.map((s) => {
        const geo = new THREE.RingGeometry(R0, R1 + 12, 24, 1, -(s.ang + Math.PI / 4), Math.PI / 2);
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x050816, transparent: true, opacity: 0.55, depthWrite: false }));
        m.rotation.x = -Math.PI / 2;
        m.position.set(C.x, 0.09, C.z);
        m.renderOrder = 2;
        m.visible = false;
        scene.add(m);
        return m;
      });
      const edgeMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.55, depthWrite: false });
      this.edges = [-1, 1].map(() => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(R1 - R0, 0.22), edgeMat);
        m.rotation.x = -Math.PI / 2;
        m.visible = false;
        scene.add(m);
        return m;
      });
      this.spot = new THREE.SpotLight(0xffe2b0, 0, 90, 0.62, 0.65, 0);
      scene.add(this.spot);
      scene.add(this.spot.target);
    }

    showStage(i) {
      const s = SLICES[i];
      this.shades.forEach((m, k) => { m.visible = k !== i; });
      const r = (R0 + R1) / 2;
      [-1, 1].forEach((side, k) => {
        const a = s.ang + side * Math.PI / 4;
        const e = this.edges[k];
        e.visible = true;
        e.position.set(C.x + Math.cos(a) * r, 0.12, C.z + Math.sin(a) * r);
        e.rotation.z = -a;
      });
      const mid = slicePoint(i, 24, 0);
      this.spot.position.set(mid.x, 34, mid.z);
      this.spot.target.position.set(mid.x, 0, mid.z);
      this.spot.intensity = 1.5;
      const banner = U.el('zone-banner');
      if (banner) {
        U.setText(U.el('zone-banner-name'), `${i + 1}단계 · ${s.name}`);
        banner.classList.remove('hidden');
        banner.style.animation = 'none'; void banner.offsetWidth; banner.style.animation = '';
        clearTimeout(this.bannerTimer);
        this.bannerTimer = setTimeout(() => banner.classList.add('hidden'), 2200);
      }
    }

    /* ======================= flow ======================= */
    askStart() {
      const g = this.g;
      if (this.active || g.uiOpen || g.mode !== 'walk') return;
      if (!g.growth.s.tutorial && g.story) {
        g.growth.s.tutorial = true;
        g.growth.save();
        const M = { name: '모모 촌장', face: '🦉' };
        g.story.say([
          [M, '해가 지면 그림자들이 촛불을 지키러 마을로 내려온다네. 부엉!'],
          [M, '네 갈래길마다 차례로 한 구역씩 불이 들어올 걸세. 그 구역의 촛불 세 개를 몰래 다 끄면 바로 다음 단계라네.'],
          [M, '그림자 머리 위에 ❓가 뜨면 눈치챈 거고, ❗면 쫓아온다네. 바닥의 빛줄기가 그림자의 시야일세.'],
          [M, '창고, 나무, 상자 뒤로 숨어서 시선을 끊게. 덤불과 긴 풀 속에서 살금살금이면 아예 안 보이지.'],
          [M, '촛불 곁은 밝아서 잘 들킨다네. 앉아서 다가가면 조금 낫지. 자, 시작해 보세!']
        ], () => this.begin());
        return;
      }
      this.begin();
    }

    begin() {
      const g = this.g;
      const coop = g.net && g.net.partnerOnline();
      this.start(coop ? 'host' : 'solo');
      if (coop) g.net.send('hs_invite', { nick: g.nick() });
      // 아직 숨바꼭질 화면에 없는 팜게임 방 친구에게도 초대를 보내요 (팜게임이 대신 전해 줘요)
      if (g.room && window.parent !== window) window.parent.postMessage({ type: 'hs-invite' }, '*');
      if (coop || g.room) g.toast('같은 방 친구에게 초대를 보냈어요. 들어오면 바로 합류해요', 2600);
    }

    resetCommon() {
      const g = this.g;
      this.active = true;
      this.stage = -1;
      this.turnT = 0;
      this.time = 0;
      this.hearts = RULES.hearts;
      this.spotted = 0;
      this.cleared = 0;
      this.candlesOut = 0;
      this.acorns = 0;
      this.holdProg = 0;
      this.clearing = 0;
      this.outsideT = 0;
      this.invuln = 0;
      this.shieldUsed = 0;
      this.remotes = {};
      this.coopHeart = 0;
      this.camp = { x: g.player.pos.x, z: g.player.pos.z, t: 0 };
      U.el('hud').classList.add('hs-on');
      U.show(this.dom.bar, true);
      g.player.pos.set(C.x, 0, C.z + 3);
      if (g.player.hvel) g.player.hvel.set(0, 0, 0);
      g.snapCamera();
      g.world.setNight(true);
      U.sfx.play('alert');
    }

    start(mode) {
      this.mode = mode;
      this.resetCommon();
      this.nextStage();
    }

    nextStage() {
      const g = this.g;
      this.clearSeekers();
      this.stage++;
      if (this.stage >= RULES.stages) { this.end(); return; }
      this.turnT = 0;
      this.spawned = false;
      this.clearing = 0;
      this.stageCandles = 0;
      this.spawnItems();
      this.showStage(this.stage);
      const n = RULES.seekersPerStage[this.stage];
      g.toast(`🕯 ${this.stage + 1}단계 · ${SLICES[this.stage].name} — 촛불 3개를 끄면 통과! (그림자 ${n}마리)`, 3200);
      U.sfx.play('unlock');
      if (this.mode === 'host') g.net.send('hs_stage', this.stagePacket());
    }

    stagePacket() {
      return { st: this.stage, items: this.items.map((o) => [o.kind === 'candle' ? 'c' : 'a', +o.x.toFixed(2), +o.z.toFixed(2)]) };
    }

    spawnSeekers() {
      this.spawned = true;
      const n = RULES.seekersPerStage[this.stage];
      for (let k = 0; k < n; k++) {
        const p = slicePoint(this.stage, 36 - k * 5, [-0.3, 0.3, 0][k % 3]);
        this.seekers.push(this.makeSeeker(p.x, p.z));
      }
      this.g.toast(n > 1 ? `그림자 ${n}마리가 나타났어요…` : '그림자가 나타났어요…', 1800);
    }

    makeSeeker(x, z) {
      const g = this.g;
      const grp = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.62, 18, 14), U.toon(0x3a2a5a));
      body.scale.set(1, 1.08, 1);
      body.position.y = 0.72;
      const head = new THREE.Group();
      const ears = new THREE.Mesh(U.mergeGeoms([-1, 1].map((sx) => {
        const m = new THREE.Matrix4().makeRotationZ(sx * -0.35);
        m.setPosition(sx * 0.34, 1.32, 0);
        return { geo: new THREE.ConeGeometry(0.16, 0.36, 6), matrix: m };
      })), U.toon(0x3a2a5a));
      const eyes = new THREE.Mesh(U.mergeGeoms([-1, 1].map((sx) => {
        const m = new THREE.Matrix4().makeScale(1, 1.25, 0.5);
        m.setPosition(sx * 0.2, 0.86, 0.55);
        return { geo: new THREE.SphereGeometry(0.085, 10, 8), matrix: m };
      })), new THREE.MeshBasicMaterial({ color: 0xfff6c8, toneMapped: false }));
      head.add(ears, eyes);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: U.glowTexture(170, 120, 255), color: 0xb08cff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.45 }));
      glow.scale.set(3, 3, 1); glow.position.y = 0.8;
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.05;
      grp.add(body, head, glow, shadow);
      grp.position.set(x, 0, z);
      g.scene.add(grp);
      g.fx.burst(new THREE.Vector3(x, 0.8, z), 'dark', 24);
      const N = RULES.coneRays;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 2) * 3), 3));
      const idx = [];
      for (let i = 1; i <= N; i++) idx.push(0, i, i + 1);
      geo.setIndex(idx);
      const coneMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide });
      const cone = new THREE.Mesh(geo, coneMat);
      cone.frustumCulled = false;
      cone.renderOrder = 3;
      g.scene.add(cone);
      const label = g.makeLabel('hsmark', '');
      label.offset = 2.0;
      const s = {
        mesh: grp, body, head, cone, coneMat, label, pos: grp.position, yaw: Math.PI, look: Math.PI, state: 'patrol', meter: 0,
        target: null, lastSeen: null, lostT: 0, searchT: 0, chaseT: 0, stuckT: 0, t: Math.random() * 6, coneT: 0, peekT: 0, peekSpot: null,
        stunT: 0, net: null
      };
      s.target = this.mode === 'guest' ? { x, z } : this.patrolPoint(s);
      return s;
    }

    clearSeekers() {
      this.seekers.forEach((s) => {
        this.g.fx.burst(s.pos.clone().setY(0.8), 'dark', 16);
        this.g.scene.remove(s.mesh);
        this.g.scene.remove(s.cone);
        s.cone.geometry.dispose();
        s.label.el.remove();
      });
      this.seekers = [];
    }

    /* ---------- candles and acorns ---------- */
    spawnItems(list) {
      this.clearItems();
      const g = this.g;
      if (!list) {
        list = [];
        const used = [];
        const pick = (gap) => {
          for (let k = 0; k < 80; k++) {
            const p = slicePoint(this.stage, R0 + 4 + Math.random() * (R1 - R0 - 9), (Math.random() * 2 - 1) * (Math.PI / 4 - 0.1));
            if (Math.abs(p.x) > 52 || Math.abs(p.z) > 52) continue;
            if (((p.x - 29) / 16) ** 2 + ((p.z + 14) / 12) ** 2 < 1) continue;
            let bad = false;
            for (const c of AGP.colliders) {
              const cx = U.clamp(p.x, c.x0, c.x1), cz = U.clamp(p.z, c.z0, c.z1);
              if (Math.hypot(p.x - cx, p.z - cz) < gap) { bad = true; break; }
            }
            if (bad || used.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 6)) continue;
            used.push(p);
            return p;
          }
          return null;
        };
        for (let n = 0; n < RULES.candlesPerStage; n++) { const p = pick(1.3); if (p) list.push(['c', p.x, p.z]); }
        for (let n = 0; n < RULES.acornsPerStage; n++) { const p = pick(1.0); if (p) list.push(['a', p.x, p.z]); }
      }
      const acornMat = U.toon(0xa0622e), capMat = U.toon(0x6a4422);
      list.forEach(([k, x, z], i) => {
        const m = new THREE.Group();
        if (k === 'a') {
          const nut = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), acornMat); nut.scale.set(1, 1.25, 1); nut.position.y = 0.22;
          const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), capMat); cap.position.y = 0.3;
          const shine = new THREE.Sprite(new THREE.SpriteMaterial({ map: U.glowTexture(255, 220, 140), color: 0xffe0a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5 }));
          shine.scale.set(0.9, 0.9, 1); shine.position.y = 0.3;
          m.add(nut, cap, shine);
          m.position.set(x, 0, z);
          g.scene.add(m);
          this.items.push({ i, kind: 'acorn', x, z, mesh: m, t: Math.random() * 6, got: false });
        } else {
          const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.22, 8), U.toon(0x9a9a8a)); stone.position.y = 0.11;
          const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.42, 10), U.toon(0xfff3e0)); wax.position.y = 0.43;
          const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: U.glowTexture(255, 190, 90), color: 0xffb64a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95 }));
          flame.scale.set(0.5, 0.8, 1); flame.position.y = 0.78;
          const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: U.glowTexture(255, 200, 120), color: 0xffd08a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.35 }));
          halo.scale.set(3.2, 3.2, 1); halo.position.y = 0.8;
          const light = new THREE.PointLight(0xffb05a, 2.2, 7, 1.6); light.position.y = 0.9;
          m.add(stone, wax, flame, halo, light);
          m.position.set(x, 0, z);
          g.scene.add(m);
          this.items.push({ i, kind: 'candle', x, z, mesh: m, flame, halo, light, lit: true, t: Math.random() * 6 });
        }
      });
    }

    clearItems() {
      (this.items || []).forEach((o) => this.g.scene.remove(o.mesh));
      this.items = [];
    }

    snuff(o, who) {
      if (!o || !o.lit) return;
      o.lit = false;
      o.flame.visible = false; o.halo.visible = false; o.light.intensity = 0;
      this.candlesOut++;
      this.stageCandles++;
      this.g.fx.burst(new THREE.Vector3(o.x, 0.8, o.z), 'water', 10);
      U.sfx.play('flee');
      const left = this.items.filter((c) => c.kind === 'candle' && c.lit).length;
      this.g.toast(left ? `🕯 ${who || ''}촛불을 껐어요 · ${left}개 남음` : '🕯 마지막 촛불까지 껐어요!', 1800);
      if (this.mode !== 'guest') this.pulse = { r: RULES.noise.snuff, t: 0.25, x: o.x, z: o.z };
    }

    pick(o) {
      if (!o || o.got) return;
      o.got = true;
      this.acorns++;
      this.g.scene.remove(o.mesh);
      this.g.fx.burst(new THREE.Vector3(o.x, 0.4, o.z), 'grass', 10);
      U.sfx.play('tap');
      if (this.mode !== 'guest') this.pulse = { r: RULES.noise.pick, t: 0.25, x: o.x, z: o.z };
    }

    /* ======================= perception ======================= */
    players() {
      const g = this.g, P = g.player;
      const list = [{ id: 'me', local: true, pos: P.pos, speed: P.speed, crouch: P.crouch, rollT: P.rollT, grounded: P.grounded, landedT: P.landedT, perk: g.growth ? g.growth.perk() : null }];
      if (this.mode === 'host') Object.values(this.remotes).forEach((r) => { if (!r.left && performance.now() - r.t < 2500) list.push(r); });
      return list;
    }

    inLightAt(x, z) {
      return this.items.some((o) => o.kind === 'candle' && o.lit && Math.hypot(o.x - x, o.z - z) < RULES.candleLight);
    }

    noiseOf(pl) {
      let r = 0;
      if (pl.rollT > 0) r = RULES.noise.roll;
      else if (pl.crouch) r = pl.speed > 0.3 ? RULES.noise.crouch : 0;
      else if (pl.speed > RULES.run) r = RULES.noise.run;
      else if (pl.speed > RULES.walk) r = RULES.noise.walk;
      else if (pl.speed > 0.3) r = RULES.noise.sneak;
      if (pl.landedT > 0) r = Math.max(r, RULES.noise.land);
      if (pl.perk && pl.perk.id === 'quiet') r *= 1 - 0.15 * pl.perk.power;
      return r;
    }

    hiddenOf(pl) {
      const leafy = pl.perk && pl.perk.id === 'leaf';
      if (pl.rollT > 0 || !pl.grounded) return false;
      if (pl.speed > (leafy ? RULES.run : RULES.walk)) return false;
      const x = pl.pos.x, z = pl.pos.z;
      if (this.inLightAt(x, z)) return false;
      if (this.hideSpots.some((h) => Math.hypot(h.x - x, h.z - z) < h.r)) return true;
      return this.reedRows.some(([a, b, c, d]) => segDist(x, z, a, b, c, d) < 0.85);
    }

    sightFor(pl) {
      const r = RULES.sight;
      if (this.inLightAt(pl.pos.x, pl.pos.z)) return r + RULES.candleSightBonus;
      if (pl.crouch) return r * (pl.perk && pl.perk.id === 'shade' ? 0.65 - 0.07 * pl.perk.power : RULES.crouchSight);
      return r;
    }

    lineOfSight(x0, z0, x1, z1) {
      for (const b of this.boxes) {
        if (x0 >= b.x0 && x0 <= b.x1 && z0 >= b.z0 && z0 <= b.z1) continue;
        if (segHitsBox(x0, z0, x1, z1, b)) return false;
      }
      for (const t of this.trees) {
        if (Math.hypot(t.x - x1, t.z - z1) < t.r * 0.6) continue;
        if (segDist(t.x, t.z, x0, z0, x1, z1) < t.r) return false;
      }
      return true;
    }

    sees(s, pl, hidden) {
      const p = pl.pos;
      const d = Math.hypot(p.x - s.pos.x, p.z - s.pos.z);
      if (hidden) {
        if (s.peekT > 0 && s.peekSpot && Math.hypot(p.x - s.peekSpot.x, p.z - s.peekSpot.z) < s.peekSpot.r + 0.6 && d < 3) return true;
        return d < RULES.hiddenFind && (s.state === 'search' || s.state === 'suspicious' || s.state === 'chase');
      }
      if (d < RULES.near) return true;
      if (d > this.sightFor(pl)) return false;
      const toward = Math.atan2(p.x - s.pos.x, p.z - s.pos.z);
      if (angDiff(toward, s.look) > RULES.fovHalf) return false;
      return this.lineOfSight(s.pos.x, s.pos.z, p.x, p.z);
    }

    /* cover status for the HUD: can any seeker see this spot right now, or is something in the way? */
    coverOf(x, z) {
      let inView = false, near = false;
      for (const s of this.seekers) {
        const d = Math.hypot(x - s.pos.x, z - s.pos.z);
        if (d > 16) continue;
        near = true;
        const clear = this.lineOfSight(s.pos.x, s.pos.z, x, z);
        if (clear && d < RULES.sight + 3 && angDiff(Math.atan2(x - s.pos.x, z - s.pos.z), s.look) < RULES.fovHalf + 0.15) inView = true;
        if (clear) return inView ? 'view' : 'open';
      }
      return near ? 'cover' : 'far';
    }

    rayLen(x, z, ang, range) {
      const dx = Math.sin(ang), dz = Math.cos(ang);
      let best = range;
      for (const b of this.boxes) {
        if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) continue;
        let t0 = 0, t1 = best, ok = true;
        for (const [d, o, lo, hi] of [[dx, x, b.x0, b.x1], [dz, z, b.z0, b.z1]]) {
          if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { ok = false; break; } continue; }
          let ta = (lo - o) / d, tb = (hi - o) / d;
          if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
          t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
          if (t0 > t1) { ok = false; break; }
        }
        if (ok && t0 < best) best = t0;
      }
      for (const t of this.trees) {
        const ox = t.x - x, oz = t.z - z;
        const along = ox * dx + oz * dz;
        if (along < 0 || along - t.r > best) continue;
        const perp2 = ox * ox + oz * oz - along * along;
        if (perp2 < t.r * t.r) { const hit = along - Math.sqrt(t.r * t.r - perp2); if (hit > 0 && hit < best) best = hit; }
      }
      return best;
    }

    updateCone(s) {
      const N = RULES.coneRays;
      const arr = s.cone.geometry.attributes.position.array;
      const range = RULES.sight;
      arr[0] = s.pos.x; arr[1] = 0.12; arr[2] = s.pos.z;
      for (let i = 0; i <= N; i++) {
        const a = s.look - RULES.fovHalf + (2 * RULES.fovHalf) * (i / N);
        const len = s.stunT > 0 ? 0.01 : this.rayLen(s.pos.x, s.pos.z, a, range);
        arr[(i + 1) * 3] = s.pos.x + Math.sin(a) * len;
        arr[(i + 1) * 3 + 1] = 0.12;
        arr[(i + 1) * 3 + 2] = s.pos.z + Math.cos(a) * len;
      }
      s.cone.geometry.attributes.position.needsUpdate = true;
      s.coneMat.color.setHex(s.state === 'chase' ? 0xff4d6d : (s.state === 'suspicious' || s.state === 'search') ? 0xffd23f : 0xfff3b0);
      s.coneMat.opacity = s.state === 'chase' ? 0.38 : s.state === 'patrol' ? 0.26 : 0.32;
    }

    /* ======================= seeker AI (solo / host) ======================= */
    patrolPoint(s) {
      const pls = this.players();
      const roll = this.rng();
      if (s) s.peekSpot = null;
      const pl = pls[Math.floor(this.rng() * pls.length)];
      if (s && pl && roll < RULES.huntBias && sliceOf(pl.pos.x, pl.pos.z) === this.stage) {
        const a = this.rng() * Math.PI * 2, r = 3 + this.rng() * RULES.huntRadius;
        const q = { x: pl.pos.x + Math.cos(a) * r, z: pl.pos.z + Math.sin(a) * r };
        if (sliceOf(q.x, q.z) === this.stage) return q;
      }
      if (s && roll < RULES.huntBias + RULES.peekBias) {
        const spots = this.spotsIn(this.stage);
        if (spots.length) {
          const h = spots[Math.floor(this.rng() * spots.length)];
          s.peekSpot = h;
          return { x: h.x + U.rand(-0.6, 0.6), z: h.z + U.rand(-0.6, 0.6) };
        }
      }
      // candles are what it guards: often wander back to one
      const lit = this.items.filter((o) => o.kind === 'candle' && o.lit);
      if (s && lit.length && this.rng() < 0.35) {
        const o = lit[Math.floor(this.rng() * lit.length)];
        return { x: o.x + U.rand(-3, 3), z: o.z + U.rand(-3, 3) };
      }
      for (let k = 0; k < 30; k++) {
        const q = slicePoint(this.stage, R0 + 3 + this.rng() * (R1 - R0 - 8), (this.rng() * 2 - 1) * (Math.PI / 4 - 0.08));
        if (this.clearOf(q.x, q.z, 1.2) || k > 25) return q;
      }
      return slicePoint(this.stage, 20, 0);
    }

    spotsIn(stage) {
      this._spots = this._spots || {};
      if (!this._spots[stage]) {
        const list = this.hideSpots.filter((h) => sliceOf(h.x, h.z) === stage);
        this.reedRows.forEach(([a, b, c, d]) => {
          for (let t = 0; t <= 1; t += 0.25) {
            const x = a + (c - a) * t, z = b + (d - b) * t;
            if (sliceOf(x, z) === stage) list.push({ x, z, r: 0.9, reed: true });
          }
        });
        this._spots[stage] = list;
      }
      return this._spots[stage];
    }

    setState(s, st, pl) {
      if (s.state === st) return;
      s.state = st;
      s.peekT = 0;
      if (st === 'chase') {
        s.chaseT = 0; s.lostT = 0;
        this.spotted++;
        this.event('spotted', pl && !pl.local ? pl.id : 'me');
        const p = (pl || this.players()[0]).pos;
        this.seekers.forEach((o) => {
          if (o !== s && o.state !== 'chase' && Math.hypot(o.pos.x - s.pos.x, o.pos.z - s.pos.z) < RULES.callRadius) {
            o.state = 'suspicious'; o.peekT = 0; o.susT = 0; o.meter = Math.max(o.meter, 0.3);
            o.target = { x: p.x + U.rand(-3, 3), z: p.z + U.rand(-3, 3) };
          }
        });
      }
      if (st === 'search') s.searchT = RULES.search;
      if (st === 'patrol') { s.meter = 0; s.focus = null; s.target = this.patrolPoint(s); }
    }

    stepSeeker(s, dt, speed) {
      const tx = s.target.x, tz = s.target.z;
      let dx = tx - s.pos.x, dz = tz - s.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.25) return true;
      dx /= d; dz /= d;
      if (s.sidestep > 0) { s.sidestep -= dt; const sx = -dz * s.side, sz = dx * s.side; dx = dx * 0.4 + sx; dz = dz * 0.4 + sz; }
      const ox = s.pos.x, oz = s.pos.z;
      const step = Math.min(d, speed * dt);
      s.pos.x += dx * step; s.pos.z += dz * step;
      U.collide(s.pos, 0.5);
      const moved = Math.hypot(s.pos.x - ox, s.pos.z - oz);
      s.stuckT = moved < step * 0.3 ? s.stuckT + dt : Math.max(0, s.stuckT - dt);
      if (s.stuckT > 0.6) { s.stuckT = 0; s.sidestep = 0.7; s.side = Math.random() < 0.5 ? -1 : 1; if (s.state === 'patrol') s.target = this.patrolPoint(s); }
      if (moved > 0.001) s.yaw = U.dampAngle(s.yaw, Math.atan2(s.pos.x - ox, s.pos.z - oz), 8, dt);
      return d < 0.6;
    }

    simulate(dt) {
      const g = this.g;
      const pls = this.players();
      const info = pls.map((pl) => ({ pl, hidden: this.hiddenOf(pl), noise: this.noiseOf(pl), inside: sliceOf(pl.pos.x, pl.pos.z) === this.stage }));
      if (this.pulse && this.pulse.t > 0) this.pulse.t -= dt;
      const mul = RULES.speedMulPerStage[this.stage];
      const me = info[0];
      // leaving the lit slice (local player; the guest checks itself and reports via 'outside')
      if (!me.inside && this.spawned) {
        this.outsideT += dt;
        if (this.outsideT > RULES.outsideGrace && this.seekers.length) { this.smell(me.pl); this.outsideT = 0; g.toast('빛 밖은 위험해요! 그림자가 냄새를 맡았어요', 2200); }
      } else this.outsideT = 0;
      const p = me.pl.pos;
      if (Math.hypot(p.x - this.camp.x, p.z - this.camp.z) > RULES.campRadius) { this.camp.x = p.x; this.camp.z = p.z; this.camp.t = 0; }
      else if (this.spawned) {
        this.camp.t += dt;
        if (this.camp.t > RULES.campTime && this.seekers.length) {
          this.camp.t = 0;
          const s = this.nearest(p);
          if (s.state === 'patrol') { this.setState(s, 'suspicious'); s.target = { x: p.x + U.rand(-2, 2), z: p.z + U.rand(-2, 2) }; s.meter = 0.3; s.susT = 0; g.toast('킁킁… 그림자가 이쪽 냄새를 맡은 것 같아요', 2200); }
        }
      }
      this.seekers.forEach((s) => {
        s.t += dt;
        if (s.stunT > 0) { s.stunT -= dt; s.body.rotation.z = Math.sin(s.t * 20) * 0.2; return; }
        s.body.rotation.z = 0;
        // pick who this seeker cares about: someone it sees beats someone it hears; nearer first
        let best = null;
        info.forEach((it) => {
          const inv = it.pl.local ? this.invuln : (it.pl.invuln || 0);
          if (inv > 0) return;
          const d = Math.hypot(it.pl.pos.x - s.pos.x, it.pl.pos.z - s.pos.z);
          const vis = this.sees(s, it.pl, it.hidden);
          const pr = this.pulse && this.pulse.t > 0 && Math.hypot(this.pulse.x - s.pos.x, this.pulse.z - s.pos.z) < this.pulse.r;
          const heard = (it.noise > 0 && d < it.noise) || pr;
          const score = (vis ? 100 : heard ? 50 : 0) - d;
          if ((vis || heard) && (!best || score > best.score)) best = { it, d, vis, heard, score };
        });
        const tgt = best ? best.it.pl : (s.focus || null);
        const vis = !!(best && best.vis), heard = !!(best && best.heard);
        const tp = tgt ? tgt.pos : null;
        const d = tp ? Math.hypot(tp.x - s.pos.x, tp.z - s.pos.z) : 99;
        if (s.state === 'patrol') {
          if (s.peekT > 0) {
            s.peekT -= dt;
            if (s.peekSpot) s.yaw = U.dampAngle(s.yaw, Math.atan2(s.peekSpot.x - s.pos.x, s.peekSpot.z - s.pos.z), 8, dt);
            if (s.peekT <= 0) s.target = this.patrolPoint(s);
          } else if (this.stepSeeker(s, dt, RULES.patrol * mul)) {
            if (s.peekSpot) s.peekT = RULES.peekTime;
            else s.target = this.patrolPoint(s);
          }
          if (vis || heard) { s.focus = tgt; this.setState(s, 'suspicious'); s.target = { x: tp.x, z: tp.z }; s.susT = 0; if (vis && best.it.hidden) s.meter = 1; }
        } else if (s.state === 'suspicious') {
          s.susT = (s.susT || 0) + dt;
          if (vis) { s.focus = tgt; s.meter += dt / RULES.confirm * (d < RULES.instant ? 8 : 1); s.target = { x: tp.x, z: tp.z }; }
          else { s.meter = Math.max(0, s.meter - dt * 0.35); if (heard) s.target = { x: tp.x, z: tp.z }; }
          const there = this.stepSeeker(s, dt, RULES.suspicious * mul);
          if (s.meter >= 1) { this.setState(s, 'chase', s.focus); s.lastSeen = { x: s.focus.pos.x, z: s.focus.pos.z }; }
          else if ((there || s.susT > 6) && s.meter <= 0.05) this.setState(s, 'search');
        } else if (s.state === 'chase') {
          s.chaseT += dt;
          const f = s.focus;
          const seeF = f && best && best.it.pl === f && best.vis;
          if (seeF) { s.lostT = 0; s.lastSeen = { x: f.pos.x, z: f.pos.z }; } else s.lostT += dt;
          s.target = seeF ? { x: f.pos.x, z: f.pos.z } : (s.lastSeen || s.target);
          const sp = Math.min(RULES.chaseCap, Math.min(RULES.chaseMax, RULES.chase0 + RULES.chaseRamp * s.chaseT) * mul);
          this.stepSeeker(s, dt, sp);
          if (s.lostT > RULES.lose) this.setState(s, 'search');
          // a catch: anyone within reach who is not rolling
          info.forEach((it) => {
            const inv = it.pl.local ? this.invuln : (it.pl.invuln || 0);
            if (inv > 0 || it.pl.rollT > 0) return;
            if (Math.hypot(it.pl.pos.x - s.pos.x, it.pl.pos.z - s.pos.z) < RULES.catchDist) this.caught(s, it.pl);
          });
        } else if (s.state === 'search') {
          s.searchT -= dt;
          const c = s.lastSeen || { x: s.pos.x, z: s.pos.z };
          if (this.stepSeeker(s, dt, RULES.patrol * mul)) {
            const a = Math.random() * Math.PI * 2, r = Math.random() * RULES.searchRadius;
            s.target = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r };
          }
          if (vis) { s.focus = tgt; s.meter += dt / 0.6; if (s.meter >= 1) { this.setState(s, 'chase', tgt); s.lastSeen = { x: tp.x, z: tp.z }; } }
          else if (heard) s.target = { x: tp.x, z: tp.z };
          if (s.searchT <= 0) this.setState(s, 'patrol');
        }
        if (!this.active) return;
        const scan = s.state === 'patrol' ? Math.sin(s.t * 1.4) * 0.55 : s.state === 'search' ? Math.sin(s.t * 2.6) * 0.95 : 0;
        s.scan = scan;
        s.look = U.wrapAngle(s.yaw + scan);
      });
    }

    smell(pl) {
      const s = this.nearest(pl.pos);
      if (!s || s.state === 'chase') return;
      s.focus = pl;
      this.setState(s, 'chase', pl);
      s.lastSeen = { x: pl.pos.x, z: pl.pos.z };
    }

    caught(s, pl) {
      const g = this.g;
      // the fox's flame shield blocks a catch (once per game, or once per stage when fully grown)
      if (pl.local && pl.perk && pl.perk.id === 'shield' && this.shieldUsed < (pl.perk.power >= 3 ? 99 : 1) && this.shieldStage !== this.stage) {
        this.shieldUsed++; this.shieldStage = this.stage;
        s.stunT = RULES.stun;
        this.invuln = 1.5;
        g.fx.burst(pl.pos.clone().setY(1), 'fire', 40);
        U.sfx.play('boost');
        g.toast('🔥 파이폭스의 불꽃 방패! 그림자가 깜짝 놀랐어요', 2400);
        this.setState(s, 'search');
        return;
      }
      this.hearts--;
      const far = slicePoint(this.stage, 38, 0);
      s.pos.set(far.x, 0, far.z);
      this.seekers.forEach((o) => this.setState(o, 'patrol'));
      const e = slicePoint(this.stage, R0 + 2.5, 0);
      if (pl.local) {
        g.player.pos.set(e.x, 0, e.z);
        if (g.player.hvel) g.player.hvel.set(0, 0, 0);
        this.invuln = RULES.invuln;
        this.caughtFx('나');
      } else {
        pl.invuln = RULES.invuln;
        g.net.send('hs_caught', { to: pl.id, x: e.x, z: e.z, h: this.hearts });
        g.toast(`포옥! ${pl.nick || '친구'}이(가) 잡혔어요 · 하트 ${this.hearts}개`, 2200);
      }
      if (this.hearts <= 0) this.end();
    }

    caughtFx(who) {
      const g = this.g;
      U.sfx.play('hit');
      g.shake = 0.6;
      g.playerMesh.showFace('dizzy', 2.5);
      g.fx.burst(g.player.pos.clone().setY(1), 'dark', 30);
      g.toast(this.hearts > 0 ? `포옥! 잡혔어요 · 하트 ${this.hearts}개 남음` : '포옥! 마지막 하트를 잃었어요', 2400);
    }

    nearest(p) {
      let best = this.seekers[0], bd = 1e9;
      this.seekers.forEach((s) => { const d = Math.hypot(p.x - s.pos.x, p.z - s.pos.z); if (d < bd) { bd = d; best = s; } });
      return best;
    }

    event(kind, who) {
      const g = this.g;
      if (kind === 'spotted') {
        if (who === 'me') { U.sfx.play('alert'); g.playerMesh.showFace('surprised', 1.4); g.shake = Math.max(g.shake, 0.25); }
        else g.toast('친구가 들켰어요! ❗', 1400);
      }
      if (this.mode === 'host') g.net.send('hs_event', { k: kind, w: who === 'me' ? 'host' : who });
    }

    /* ======================= per frame ======================= */
    update(dt) {
      if (!this.active) return;
      const g = this.g;
      this.time += dt;
      this.invuln = Math.max(0, this.invuln - dt);
      Object.values(this.remotes || {}).forEach((r) => { r.invuln = Math.max(0, (r.invuln || 0) - dt); });
      if (this.mode !== 'guest') {
        this.turnT += dt;
        if (this.clearing > 0) {
          this.clearing -= dt;
          if (this.clearing <= 0) this.nextStage();
          if (!this.active) return;
        } else {
          if (!this.spawned && this.turnT >= RULES.intro) this.spawnSeekers();
          this.simulate(dt);
          if (!this.active) return;
          const left = this.items.filter((o) => o.kind === 'candle' && o.lit).length;
          if (left === 0 && this.spawned !== null) {
            this.cleared++;
            this.clearing = RULES.clearPause;
            this.clearSeekers();
            U.sfx.play('win');
            g.playerMesh.showFace('happy', 2.5);
            g.toast(`✨ ${this.stage + 1}단계 통과!`, 2200);
            if (this.mode === 'host') g.net.send('hs_event', { k: 'clear', st: this.stage });
          } else if (this.turnT >= RULES.stageTime) {
            g.toast('⏰ 시간이 다 됐어요… 다음 길로!', 2200);
            if (this.mode === 'host') g.net.send('hs_event', { k: 'timeout', st: this.stage });
            this.nextStage();
            if (!this.active) return;
          }
        }
        if (this.mode === 'host') {
          this.netT = (this.netT || 0) - dt;
          if (this.netT <= 0) { this.netT = 0.1; g.net.send('hs_state', this.statePacket()); }
        }
      } else {
        this.turnT += dt;
        this.guestFollow(dt);
        if (performance.now() - (this.lastHostMsg || 0) > 6000) { g.toast('짝꿍과 연결이 끊겼어요', 2400); this.end(); return; }
      }
      this.local(dt);
    }

    /* what every mode does for the local player: visuals, items, hold button, tension, HUD */
    local(dt) {
      const g = this.g;
      const me = this.players()[0];
      this.hidden = this.hiddenOf(me);
      this.inLight = this.inLightAt(me.pos.x, me.pos.z);
      this.inside = sliceOf(me.pos.x, me.pos.z) === this.stage;
      if (this.mode === 'guest' && !this.inside && this.seekers.length) {
        this.outsideT += dt;
        if (this.outsideT > RULES.outsideGrace) { g.net.send('hs_outside', {}); this.outsideT = -2; g.toast('빛 밖은 위험해요! 그림자가 냄새를 맡았어요', 2200); }
      } else if (this.mode === 'guest') this.outsideT = Math.min(this.outsideT, 0) + 0;
      let danger = 0;
      this.seekers.forEach((s) => {
        const d = Math.hypot(me.pos.x - s.pos.x, me.pos.z - s.pos.z);
        if (s.state === 'chase') danger = Math.max(danger, U.clamp(1 - d / 14, 0.15, 1));
        else if (s.state === 'suspicious' || s.state === 'search') danger = Math.max(danger, d < 10 ? 0.3 : 0.12);
        s.mesh.rotation.y = s.yaw;
        s.head.rotation.y = s.scan || 0;
        const hop = Math.abs(Math.sin(s.t * (s.state === 'chase' ? 11 : 6)));
        s.body.position.y = 0.72 + hop * (s.state === 'chase' ? 0.22 : 0.1);
        s.body.scale.set(1 - hop * 0.05, 1.08 + hop * 0.08, 1 - hop * 0.05);
        s.label.pos.copy(s.pos);
        const mark = s.stunT > 0 ? '✦' : s.state === 'chase' ? '!' : (s.state === 'suspicious' || s.state === 'search' || s.peekT > 0) ? '?' : '';
        s.label.visible = !!mark;
        if (s.label.el.textContent !== mark) s.label.el.textContent = mark;
        s.label.el.className = 'label hsmark ' + (mark === '!' ? 'alert' : 'doubt');
        s.coneT -= dt;
        if (s.coneT <= 0) { s.coneT = 1 / 20; this.updateCone(s); }
      });
      // items: bob acorns, flicker candles, pick up acorns by touch
      this.items.forEach((o) => {
        o.t += dt;
        if (o.kind === 'acorn' && !o.got) {
          o.mesh.position.y = Math.sin(o.t * 3) * 0.05;
          o.mesh.rotation.y += dt;
          if (Math.hypot(me.pos.x - o.x, me.pos.z - o.z) < RULES.pickDist) {
            if (this.mode === 'guest') { g.net.send('hs_acorn', { i: o.i }); this.pick(o); }
            else this.pick(o);
          }
        } else if (o.kind === 'candle' && o.lit) {
          o.flame.scale.set(0.5 + Math.sin(o.t * 13) * 0.05, 0.8 + Math.sin(o.t * 9) * 0.08, 1);
          o.light.intensity = 2.0 + Math.sin(o.t * 11) * 0.3;
        }
      });
      // hold to snuff
      const t = this.target();
      const key = t ? 'c' + t.item.i : null;
      if (key !== this.holdKey) { this.holdKey = key; this.holdProg = 0; }
      if (t && g.holdingAction) {
        this.holdProg += dt / RULES.candleTime;
        if (this.holdProg >= 1) {
          this.holdProg = 0;
          if (this.mode === 'guest') g.net.send('hs_snuff', { i: t.item.i });
          this.snuff(t.item);
        }
      } else this.holdProg = Math.max(0, (this.holdProg || 0) - dt * 0.8);
      // tension
      this.danger = U.damp(this.danger || 0, danger, 6, dt);
      this.dom.danger.style.opacity = this.danger.toFixed(2);
      g.camPullBack = this.seekers.some((s) => s.state === 'chase') ? 4 : 0;
      this.beatT = (this.beatT || 0) - dt;
      if (this.danger > 0.2 && this.beatT <= 0) {
        U.sfx.tone(62, 0.12, 'sine', 0.12 * this.danger);
        U.sfx.tone(56, 0.12, 'sine', 0.09 * this.danger, null, 0.16);
        this.beatT = U.lerp(1.0, 0.38, this.danger);
      }
      this.coverT = (this.coverT || 0) - dt;
      if (this.coverT <= 0) { this.coverT = 0.15; this.cover = this.coverOf(me.pos.x, me.pos.z); }
      this.hud();
    }

    hud() {
      const d = this.dom;
      const left = Math.max(0, RULES.stageTime - this.turnT);
      U.setText(d.turn, `${this.stage + 1}/${RULES.stages}단계`);
      U.setText(d.zone, SLICES[this.stage].name + (this.inside ? '' : ' · 빛 밖!'));
      d.zone.classList.toggle('warn', !this.inside);
      U.setText(d.time, this.g.fmtTime(left));
      U.setText(d.hearts, '❤'.repeat(Math.max(0, this.hearts)) + (this.mode === 'solo' ? '♡'.repeat(Math.max(0, RULES.hearts - this.hearts)) : ''));
      const lit = this.items.filter((o) => o.kind === 'candle' && o.lit).length;
      const total = this.items.filter((o) => o.kind === 'candle').length;
      U.setText(d.candles, `🕯 ${total - lit}/${total}`);
      U.setText(d.acorns, `🌰 ${this.acorns}`);
      const cv = this.hidden ? ['🌿 숨음', 'safe'] : this.inLight ? ['🕯 밝음', 'warn'] : this.cover === 'view' ? ['👀 시야 안', 'warn'] : this.cover === 'cover' ? ['🧱 가려짐', 'safe'] : ['· 탁 트임', ''];
      if (d.cover) { d.cover.textContent = cv[0]; d.cover.className = 'hs-chip cover ' + cv[1]; }
    }

    target() {
      if (!this.active) return null;
      const p = this.g.player.pos;
      const c = this.items.find((o) => o.kind === 'candle' && o.lit && Math.hypot(p.x - o.x, p.z - o.z) < RULES.candleReach);
      return c ? { kind: 'candle', item: c } : null;
    }
    markerTarget() {
      if (!this.active) return null;
      const p = this.g.player.pos;
      let best = null, bd = 1e9;
      this.items.forEach((o) => { if (o.kind === 'candle' && o.lit) { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < bd) { bd = d; best = o; } } });
      return best ? { x: best.x, z: best.z } : null;
    }
    playerFace() { return this.active && this.hidden ? 'hide' : null; }
    drawMinimap(ctx, px, pz, SC) {
      if (!this.active) return;
      ctx.save();
      ctx.fillStyle = 'rgba(8,10,30,0.55)';
      SLICES.forEach((s, i) => {
        if (i === this.stage) return;
        ctx.beginPath();
        ctx.moveTo(px(C.x), pz(C.z));
        ctx.arc(px(C.x), pz(C.z), 70 * SC, s.ang - Math.PI / 4, s.ang + Math.PI / 4);
        ctx.closePath(); ctx.fill();
      });
      this.items.forEach((o) => {
        if (o.kind !== 'candle') return;
        ctx.fillStyle = o.lit ? '#ffcf4d' : '#6a6a7a';
        ctx.beginPath(); ctx.arc(px(o.x), pz(o.z), 3.4, 0, 6.283); ctx.fill();
      });
      ctx.restore();
    }

    /* ======================= co-op networking ======================= */
    statePacket() {
      let cn = 0, ac = 0;
      this.items.forEach((o) => { if (o.kind === 'candle' && o.lit) cn |= 1 << o.i; if (o.kind === 'acorn' && o.got) ac |= 1 << o.i; });
      return {
        st: this.stage, tt: +this.turnT.toFixed(2), h: this.hearts, cl: this.cleared, sp: this.spotted, co: this.candlesOut, a: this.acorns,
        cr: this.clearing > 0 ? 1 : 0, cn, ac,
        sk: this.seekers.map((s) => [+s.pos.x.toFixed(2), +s.pos.z.toFixed(2), +s.yaw.toFixed(2), +(s.scan || 0).toFixed(2), STATES.indexOf(s.state), s.peekT > 0 ? 1 : 0, s.stunT > 0 ? 1 : 0])
      };
    }

    bindNet() {
      const g = this.g;
      const net = g.net;
      if (!net) return;
      const ALLOWED = new Set(['solo', 'host']);
      net.on('hs_invite', (m) => {
        if (this.active || g.joinTimer) return;
        U.setText(U.el('hsinv-text'), `${m.n || m.nick || '친구'}이(가) 저녁 촛불 숨바꼭질을 시작했어요. 같이 할까요?`);
        U.show(this.dom.invite, true);
      });
      net.on('hs_join', (m) => {
        if (!this.active || !ALLOWED.has(this.mode)) return;
        if (this.mode === 'solo') this.mode = 'host';
        const known = this.remotes[m.from];
        if (!known) {
          if (Object.keys(this.remotes).length >= 3) return;   // 팜게임 방은 최대 4명
          this.remotes[m.from] = { id: m.from, nick: m.n || '친구', local: false, pos: { x: C.x, z: C.z + 3 }, speed: 0, crouch: false, rollT: 0, grounded: true, landedT: 0, t: performance.now(), perk: null, invuln: 0 };
          this.hearts += RULES.coopBonusHeart;
          this.coopHeart++;
          g.toast(`💞 ${m.n || '친구'}이(가) 숨바꼭질에 들어왔어요! 하트 +1`, 2400);
        } else known.left = false;
        net.send('hs_begin', Object.assign({ to: m.from }, this.stagePacket(), this.statePacket()));
      });
      net.on('hs_begin', (m) => {
        if (this.active && this.mode !== 'guest') return;
        if (this.active && this.hostId && this.hostId !== m.from) return;
        clearInterval(g.joinTimer); g.joinTimer = null;
        U.show(this.dom.invite, false);
        this.hostId = m.from;
        this.hostName = m.n || '친구';
        this.mode = 'guest';
        if (!this.active) this.resetCommon();
        this.lastHostMsg = performance.now();
        this.applyStage(m);
        this.applyState(m);
        g.toast(`💞 ${this.hostName}와(과) 함께 숨바꼭질 시작!`, 2200);
      });
      const fromHost = (m) => this.active && this.mode === 'guest' && m.from === this.hostId;
      net.on('hs_stage', (m) => { if (fromHost(m)) { this.lastHostMsg = performance.now(); this.applyStage(m); } });
      net.on('hs_state', (m) => { if (fromHost(m)) { this.lastHostMsg = performance.now(); this.applyState(m); } });
      net.on('hs_event', (m) => {
        if (!fromHost(m)) return;
        if (m.k === 'clear') { U.sfx.play('win'); g.playerMesh.showFace('happy', 2.5); g.toast(`✨ ${m.st + 1}단계 통과!`, 2200); }
        if (m.k === 'timeout') g.toast('⏰ 시간이 다 됐어요… 다음 길로!', 2200);
        if (m.k === 'spotted') { if (m.w === net.me) { U.sfx.play('alert'); g.playerMesh.showFace('surprised', 1.4); } else g.toast('친구가 들켰어요! ❗', 1400); }
      });
      net.on('hs_caught', (m) => {
        if (!fromHost(m)) return;
        this.hearts = m.h;
        g.player.pos.set(m.x, 0, m.z);
        g.player.hvel.set(0, 0, 0);
        this.invuln = RULES.invuln;
        this.caughtFx('나');
      });
      net.on('hs_end', (m) => { if (fromHost(m)) { this.applyState(m); this.end(m); } });
      // 방장 쪽: 친구의 행동 (친구 자리 근처에서만 인정해요)
      const near = (m, x, z, r) => { const p = this.remotes[m.from]; return p && !p.left && Math.hypot(x - p.pos.x, z - p.pos.z) < r; };
      net.on('hs_snuff', (m) => {
        if (!this.active || this.mode !== 'host') return;
        const o = this.items.find((c) => c.i === m.i && c.kind === 'candle');
        if (o && near(m, o.x, o.z, RULES.candleReach + 1.5)) this.snuff(o, `${this.remotes[m.from].nick}이(가) `);
      });
      net.on('hs_acorn', (m) => {
        if (!this.active || this.mode !== 'host') return;
        const o = this.items.find((c) => c.i === m.i && c.kind === 'acorn');
        if (o && near(m, o.x, o.z, RULES.pickDist + 1.5)) this.pick(o);
      });
      net.on('hs_outside', (m) => { const r = this.remotes[m.from]; if (this.active && this.mode === 'host' && r) this.smell(r); });
      const gone = (id, why) => {
        if (!this.active) return;
        const r = this.remotes[id];
        if (this.mode === 'host' && r && !r.left) { r.left = true; g.toast(`${r.nick}이(가) ${why}`, 2200); }
        if (this.mode === 'guest' && id === this.hostId) { g.toast('방장과 연결이 끊겼어요', 2400); this.end(); }
      };
      net.on('hs_leave', (m) => gone(m.from, '숨바꼭질에서 나갔어요'));
      net.on('peer_left', (m) => gone(m.uid, '연결이 끊겼어요. 계속해요'));
    }

    onRemotePos(m) {
      if (this.mode !== 'host') return;
      const r = this.remotes[m.from];
      if (!r) return;
      r.pos.x = m.x; r.pos.z = m.z; r.speed = Math.min(12, +m.sp || 0); r.crouch = !!m.cr; r.rollT = m.rl ? 0.2 : 0;
      r.grounded = m.gr !== 0; r.landedT = 0; r.t = performance.now();
      const ok = ['shield', 'quiet', 'roll', 'leaf', 'shade'];
      r.perk = ok.indexOf(m.pk) >= 0 && m.pk !== 'shield' ? { id: m.pk, power: U.clamp(m.pp | 0, 1, 3) } : null;
    }

    applyStage(m) {
      if (m.st !== this.stage) {
        this.clearSeekers();
        this.stage = m.st;
        this.turnT = 0;
        this.showStage(this.stage);
        g_toastStage(this);
      }
      this.spawnItems(m.items);
    }

    applyState(m) {
      if (m.st !== this.stage) return;
      this.turnT = m.tt; this.hearts = m.h; this.cleared = m.cl; this.spotted = m.sp; this.acorns = m.a;
      const prevOut = this.candlesOut;
      this.candlesOut = m.co;
      this.items.forEach((o) => {
        if (o.kind === 'candle' && o.lit && !(m.cn & (1 << o.i))) { o.lit = false; o.flame.visible = false; o.halo.visible = false; o.light.intensity = 0; if (prevOut !== m.co) this.g.fx.burst(new THREE.Vector3(o.x, 0.8, o.z), 'water', 10); }
        if (o.kind === 'acorn' && !o.got && (m.ac & (1 << o.i))) { o.got = true; this.g.scene.remove(o.mesh); }
      });
      const sk = m.sk || [];
      while (this.seekers.length < sk.length) { const a = sk[this.seekers.length]; this.seekers.push(this.makeSeeker(a[0], a[1])); }
      while (this.seekers.length > sk.length) {
        const s = this.seekers.pop();
        this.g.scene.remove(s.mesh); this.g.scene.remove(s.cone); s.label.el.remove();
      }
      sk.forEach((a, i) => {
        const s = this.seekers[i];
        s.net = { x: a[0], z: a[1], yaw: a[2], scan: a[3] };
        s.state = STATES[a[4]] || 'patrol';
        s.peekT = a[5] ? 1 : 0;
        s.stunT = a[6] ? 1 : 0;
      });
    }

    guestFollow(dt) {
      this.seekers.forEach((s) => {
        s.t += dt;
        if (!s.net) return;
        const k = 1 - Math.exp(-12 * dt);
        s.pos.x += (s.net.x - s.pos.x) * k;
        s.pos.z += (s.net.z - s.pos.z) * k;
        s.yaw = U.dampAngle(s.yaw, s.net.yaw, 12, dt);
        s.scan = s.net.scan;
        s.look = U.wrapAngle(s.yaw + s.scan);
      });
    }

    /* ======================= end ======================= */
    end(fromHost) {
      const g = this.g;
      if (!this.active) return;
      this.active = false;
      if (this.mode === 'host') g.net.send('hs_end', this.statePacket());
      if (this.mode === 'guest' && !fromHost) g.net.send('hs_leave', {});
      this.clearSeekers();
      this.clearItems();
      this.shades.forEach((m) => { m.visible = false; });
      this.edges.forEach((m) => { m.visible = false; });
      this.spot.intensity = 0;
      this.coopHeart = false;
      g.world.setNight(false);
      g.camPullBack = 0;
      g.player.crouch = false;
      if (g.updateActionButtons) g.updateActionButtons();
      U.el('hud').classList.remove('hs-on');
      U.show(this.dom.bar, false);
      this.dom.danger.style.opacity = 0;
      const alive = this.hearts > 0;
      const stars = (this.cleared >= RULES.stages ? 1 : 0) + (this.hearts >= 2 ? 1 : 0) + (this.spotted <= 3 && alive ? 1 : 0);
      const coop = this.mode !== 'solo';
      const exp = this.candlesOut * 15 + this.cleared * 40 + this.acorns * 3 + (this.spotted <= 3 && alive ? 30 : 0) + stars * 20 + (coop ? 30 : 0);
      const coins = this.candlesOut * 10 + this.acorns * 5 + this.cleared * 20;
      const G = g.growth.s;
      G.coins += coins;
      G.best = Math.max(G.best || 0, stars);
      G.plays = (G.plays || 0) + 1;
      G.cleared = (G.cleared || 0) + this.cleared;
      if (this.cleared >= RULES.stages) G.fullClears = (G.fullClears || 0) + 1;
      if (coop) G.coop = (G.coop || 0) + 1;
      G.acorns = (G.acorns || 0) + this.acorns;
      g.growth.save();
      // 팜게임 보석으로도 조금 돌려줘요: 통과한 단계당 2개, 별 하나당 1개
      const gems = this.cleared * 2 + stars;
      if (gems > 0) g.giveFarmGems(gems);
      this.dom.title.textContent = !alive ? '모두 들켜 버렸어요…' : stars === 3 ? '완벽한 저녁이었어요!' : this.cleared >= RULES.stages ? '네 갈래길 촛불을 모두 껐어요!' : '저녁을 무사히 넘겼어요';
      this.dom.stars.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
      this.dom.stats.textContent = '';
      [['통과한 단계', `${this.cleared} / ${RULES.stages}`], ['끈 촛불', `${this.candlesOut}개`], ['주운 도토리', `${this.acorns}개`],
       ['남은 하트', `${Math.max(0, this.hearts)}`], ['들킨 횟수 (❗)', `${this.spotted}번`],
       ['보상', `경험치 ${exp}${coop ? ' (함께 +30)' : ''} · 코인 ${coins} · 팜게임 보석 ${this.cleared * 2 + stars}`]].forEach(([k, v]) => {
        const row = document.createElement('div');
        row.className = 'hs-row';
        const a = document.createElement('span'); a.textContent = k;
        const b = document.createElement('b'); b.textContent = v;
        row.append(a, b);
        this.dom.stats.appendChild(row);
      });
      U.show(this.dom.result, true);
      U.sfx.play(stars >= 2 ? 'win' : 'flee');
      if (stars >= 2) g.playerMesh.showFace('happy', 3);
      this.mode = 'solo';
      this.remotes = {};
      this.hostId = null;
      if (g.growth) setTimeout(() => g.growth.addExp(exp, '숨바꼭질'), 600);
      g.updateTrainerCard();
      g.updateQuest();
    }
  }

  function g_toastStage(hs) {
    const n = RULES.seekersPerStage[hs.stage];
    hs.g.toast(`🕯 ${hs.stage + 1}단계 · ${SLICES[hs.stage].name} — 촛불 3개를 끄면 통과! (그림자 ${n}마리)`, 3000);
    U.sfx.play('unlock');
  }

  AGP.HideSeek = HideSeek;
  AGP.HS_RULES = RULES;
})();
