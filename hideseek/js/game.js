/* 팜게임 · 촛불 숨바꼭질 — 팜게임 안에서 열리는 저녁 놀이.
   팜게임 캐릭터(직업·색)로 숲길 마을에 들어가, 그림자 몰래 촛불을 꺼요.
   같은 팜게임 방에 있는 친구와 함께 숨을 수 있어요. */
(function () {
  'use strict';
  const AGP = (window.AGP = window.AGP || {});
  const U = AGP.U;
  const ELEMENTS = AGP.Pets.ELEMENTS;

  const PROF_KEY = 'farm-v5-profile';
  const SET_KEY = 'farm-v5-set';
  const qs = new URLSearchParams(location.search);
  const EMBED = window.parent !== window;

  // 카메라: 원하는 값(yaw/pitch/dist)과 부드럽게 따라가는 값(*S)
  const CAM = { yaw: 0, pitch: 0.95, dist: 16, yawS: 0, pitchS: 0.95, distS: 16, yawVel: 0, extra: 0, fp: false, fpPitch: -0.05, fpBlend: 0,
    PITCH_MIN: 0.17, PITCH_MAX: 1.48, DIST_MIN: 4, DIST_MAX: 30, DEF_PITCH: 0.95, DEF_DIST: 16 };
  AGP.CAM = CAM;

  class FX {
    constructor(scene) { this.scene = scene; this.list = []; this.tex = {}; }
    _tex(color) {
      const k = color.toString();
      if (!this.tex[k]) { const c = new THREE.Color(color); this.tex[k] = U.glowTexture(Math.floor(c.r * 255), Math.floor(c.g * 255), Math.floor(c.b * 255)); }
      return this.tex[k];
    }
    burst(pos, element, count) {
      const el = ELEMENTS[element] || { color: element === 'dark' ? 0xa06bff : 0xffd23f };
      const n = count || 14;
      const geo = new THREE.BufferGeometry();
      const arr = new Float32Array(n * 3);
      const vel = [];
      for (let i = 0; i < n; i++) {
        arr[i * 3] = pos.x; arr[i * 3 + 1] = pos.y; arr[i * 3 + 2] = pos.z;
        const a = Math.random() * Math.PI * 2;
        vel.push(new THREE.Vector3(Math.cos(a) * (1.4 + Math.random() * 2.4), 1.6 + Math.random() * 3, Math.sin(a) * (1.4 + Math.random() * 2.4)));
      }
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const mat = new THREE.PointsMaterial({ map: this._tex(el.color), color: el.color, size: 0.45, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 1 });
      const pts = new THREE.Points(geo, mat);
      this.scene.add(pts);
      this.list.push({ obj: pts, vel, life: 0.8, t: 0 });
    }
    sparkle(pos) {
      this.burst(pos, 'electric', 22);
      this.burst(pos, 'grass', 16);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.5, 24), new THREE.MeshBasicMaterial({ color: 0xffeab0, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.copy(pos); ring.position.y = 0.12;
      this.scene.add(ring);
      this.list.push({ obj: ring, ring: true, life: 0.7, t: 0 });
    }
    update(dt) {
      for (let i = this.list.length - 1; i >= 0; i--) {
        const p = this.list[i];
        p.t += dt;
        const k = p.t / p.life;
        if (k >= 1) { this.scene.remove(p.obj); p.obj.geometry.dispose(); p.obj.material.dispose(); this.list.splice(i, 1); continue; }
        if (p.ring) { const s = 1 + k * 4; p.obj.scale.set(s, s, s); p.obj.material.opacity = 0.9 * (1 - k); }
        else {
          const pos = p.obj.geometry.attributes.position;
          p.vel.forEach((v, j) => { v.y -= 7 * dt; pos.array[j * 3] += v.x * dt; pos.array[j * 3 + 1] += v.y * dt; pos.array[j * 3 + 2] += v.z * dt; });
          pos.needsUpdate = true;
          p.obj.material.opacity = 1 - k;
        }
      }
    }
  }

  class Game {
    constructor() {
      this.labels = [];
      this.mode = 'walk';
      this.started = false;
      this.uiOpen = false;
      this.time = 0;
      this.input = { x: 0, y: 0 };
      this.keys = {};
      this.holdingAction = false;
      this.shake = 0;
      this.remotes = {};
      this.profile = Object.assign({ nick: '', cls: 'mage', color: 0 }, U.store.get(PROF_KEY, {}) || {});
      const set = U.store.get(SET_KEY, {}) || {};
      this.sound = set.sfx !== false;
      this.room = /^\d{6}$/.test(qs.get('room') || '') ? qs.get('room') : null;
      this.invited = qs.get('join') === '1';
    }

    nick() { return (this.profile.nick || '').trim().slice(0, 10) || '나'; }
    partnerName() { const l = this.net.partnerList(); return l.length ? l[0].nick : ''; }

    boot() {
      this.initThree();
      this.world = new AGP.World(this.scene, this.renderer).build();
      this.hideMissionProps();
      this.fx = new FX(this.scene);
      this.growth = new AGP.Growth(this);
      this.buildPlayer();
      this.net = new AGP.Net();
      this.story = new AGP.Story(this);
      this.hs = new AGP.HideSeek(this);
      this.bindUI();
      this.bindInput();
      this.startNet();
      this.updateCard();
      this.updateQuest();
      this.resize();
      window.addEventListener('resize', () => this.resize());
      this.lastTs = performance.now();
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
      this.debug = {
        teleport: (x, z) => { this.player.pos.set(x, 0, z); this.player.vel.set(0, 0, 0); this.snapCamera(); },
        zoom: (d, p, y) => { CAM.dist = CAM.distS = d; if (p != null) CAM.pitch = CAM.pitchS = p; if (y != null) CAM.yaw = CAM.yawS = y; this.snapCamera(); },
        exp: (n) => this.growth.addExp(n || 100, '테스트')
      };
    }

    hideMissionProps() {
      const w = this.world;
      (w.beaconObjects || []).forEach((b) => { Object.values(b).forEach((o) => { if (o && o.isObject3D) o.visible = false; }); });
      if (w.rift && w.rift.group) w.rift.group.visible = false;
      w.beaconObjects = [];
      w.setTimeOfDay('sunset');
    }

    initThree() {
      const canvas = U.el('scene');
      const attempts = [
        { antialias: true, powerPreference: 'high-performance' },
        { antialias: false, powerPreference: 'default', failIfMajorPerformanceCaveat: false },
        { antialias: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: false, precision: 'mediump' }
      ];
      for (const opts of attempts) {
        try { this.renderer = new THREE.WebGLRenderer(Object.assign({ canvas }, opts)); break; } catch (e) { this.renderer = null; }
      }
      if (!this.renderer) throw new Error('WEBGL_UNAVAILABLE');
      const low = !this.renderer.getContext().getContextAttributes().antialias;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1 : 1.75));
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.05;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.shadowMap.enabled = !low;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(42, 1, 0.08, 700);
      this.camSmoothPos = new THREE.Vector3(0, 14, 14);
      this.camLook = new THREE.Vector3();
    }

    buildPlayer() {
      const P = AGP.Characters.buildPlayer({ cls: this.profile.cls, color: this.profile.color });
      this.playerMesh = P;
      this.scene.add(P.root);
      this.player = { pos: new THREE.Vector3(-2, 0, 12), vel: new THREE.Vector3(), facing: Math.PI, grounded: true, speed: 0, stamina: 100, crouch: false, rollT: 0, rollCd: 0, landedT: 0, rollDir: new THREE.Vector3(), hvel: new THREE.Vector3() };
      P.root.position.copy(this.player.pos);
      this.growth.dress(P);
      this.growth.buildPetMesh();
      this.nameLabel = this.makeLabel('name', this.nick());
      this.nameLabel.offset = P.height + 0.55;
      this.snapCamera();
    }

    /* ---------- 친구 (같은 팜게임 방) ---------- */
    startNet() {
      const net = this.net;
      const chip = U.el('partner-name');
      if (!this.room) { U.setText(chip, '혼자 하기'); U.el('sync-dot').className = 'sync-dot'; return; }
      const ok = net.start(this.room, { n: this.nick(), k: this.profile.cls, c: this.profile.color | 0 });
      if (!ok) { U.setText(chip, '연결 준비 안 됨'); return; }
      U.setText(chip, `방 ${this.room} 연결 중…`);
      net.on('open', () => {
        this.updatePartnerChip();
        this.sendLook();
        if (this.invited) this.tryJoinHost();
      });
      net.on('down', () => { U.el('sync-dot').className = 'sync-dot'; U.setText(chip, '연결이 끊겼어요'); });
      net.on('peer_join', (m) => { this.toast(`💞 ${m.nick}님이 숲길 마을에 왔어요`, 2200); this.updatePartnerChip(); this.sendLook(); });
      net.on('peer_left', (m) => { this.dropRemote(m.uid); this.updatePartnerChip(); });
      net.on('bye', (m) => { this.dropRemote(m.from); });
      net.on('pos', (m) => this.onPos(m));
      net.on('look', (m) => this.onLook(m));
      net.on('hello', () => this.sendLook());
      window.addEventListener('pagehide', () => net.stop());
    }

    tryJoinHost() {
      // 팜게임에서 초대를 받고 들어왔어요: 방장의 숨바꼭질에 합류를 계속 요청해요
      let n = 0;
      clearInterval(this.joinTimer);
      this.joinTimer = setInterval(() => {
        n++;
        if (this.hs.active || n > 12) { clearInterval(this.joinTimer); this.joinTimer = null; if (!this.hs.active && n > 12) this.toast('친구의 숨바꼭질을 찾지 못했어요. 🌙으로 새로 시작할 수 있어요', 3000); return; }
        this.net.send('hs_join', {});
      }, 900);
    }

    updatePartnerChip() {
      const list = this.net.partnerList();
      U.el('sync-dot').className = 'sync-dot' + (this.net.open ? ' on' : '');
      U.setText(U.el('partner-name'), list.length ? '💞 ' + list.map((p) => p.nick).join(', ') : `방 ${this.room} · 친구 기다리는 중`);
    }

    sendLook() {
      if (!this.net || !this.net.open) return;
      this.net.send('look', { k: this.profile.cls, c: this.profile.color | 0, eq: this.growth.s.eq, lv: this.growth.s.lv });
    }

    onLook(m) {
      const r = this.ensureRemote(m.from, m);
      if (!r) return;
      const key = (m.k || 'mage') + ':' + (m.c | 0);
      if (key !== r.key) { this.dropRemote(m.from); this.ensureRemote(m.from, m); return; }
      r.eq = m.eq || {};
      this.dressRemote(r);
      r.label.el.textContent = `${m.n || '친구'} Lv.${m.lv || 1}`;
    }

    ensureRemote(id, m) {
      if (this.remotes[id]) return this.remotes[id];
      const P = AGP.Characters.buildPlayer({ cls: m.k || 'mage', color: m.c | 0 });
      P.root.position.set(m.x || 0, 0, m.z || 12);
      this.scene.add(P.root);
      const label = this.makeLabel('name partner', m.n || '친구');
      label.offset = P.height + 0.55;
      const r = { id, P, label, key: (m.k || 'mage') + ':' + (m.c | 0), target: new THREE.Vector3(m.x || 0, 0, m.z || 12), f: 0, sp: 0, cr: false, rl: 0, eq: m.eq || {}, seen: performance.now() };
      this.remotes[id] = r;
      this.dressRemote(r);
      this.net.send('hello', { to: id });
      return r;
    }

    dressRemote(r) {
      const ITEMS = AGP.GROWTH.ITEMS;
      let hide = false;
      ['head', 'face', 'neck', 'back'].forEach((slot) => {
        const holder = r.P.slots[slot];
        while (holder.children.length) holder.remove(holder.children[0]);
        const id = r.eq[slot];
        if (!id || !ITEMS[id] || ITEMS[id].slot !== slot) return;
        const o = ITEMS[id].build(); o.traverse((x) => { if (x.isMesh) x.userData.acc = true; });
        holder.add(o);
        if (ITEMS[id].hideHat) hide = true;
      });
      r.P.setHatVisible(!hide);
      const pid = r.eq.pet;
      if (pid !== r.petId) {
        if (r.pet) this.scene.remove(r.pet);
        r.pet = pid && AGP.Pets.BY_ID[pid] ? AGP.Pets.buildPet(pid, 1, { baseY: 0, scale: 0.8 }) : null;
        if (r.pet) { r.pet.position.copy(r.P.root.position); this.scene.add(r.pet); }
        r.petId = pid;
      }
    }

    dropRemote(id) {
      const r = this.remotes[id];
      if (!r) return;
      this.scene.remove(r.P.root);
      if (r.pet) this.scene.remove(r.pet);
      r.label.el.remove();
      delete this.remotes[id];
    }

    onPos(m) {
      if (typeof m.x !== 'number' || typeof m.z !== 'number' || !isFinite(m.x) || !isFinite(m.z)) return;
      const r = this.ensureRemote(m.from, m);
      r.target.set(U.clamp(m.x, -60, 60), 0, U.clamp(m.z, -60, 60));
      r.f = +m.f || 0; r.sp = +m.sp || 0; r.cr = !!m.cr; r.rl = +m.rl || 0; r.gr = m.gr !== 0;
      r.hid = !!m.hd;
      r.seen = performance.now();
      if (this.hs) this.hs.onRemotePos(m);
    }

    sendPos(dt) {
      if (!this.net.open || !this.net.partnerOnline()) return;
      this.posAcc = (this.posAcc || 0) + dt;
      if (this.posAcc < 0.1) return;
      this.posAcc = 0;
      const P = this.player, pk = this.growth.perk();
      this.net.send('pos', {
        x: +P.pos.x.toFixed(2), z: +P.pos.z.toFixed(2), f: +P.facing.toFixed(2), sp: +P.speed.toFixed(2),
        cr: P.crouch ? 1 : 0, rl: P.rollT > 0 ? +(1 - P.rollT / 0.42).toFixed(2) : 0, gr: P.grounded ? 1 : 0,
        hd: this.hs && this.hs.hidden ? 1 : 0, pk: pk ? pk.id : '', pp: pk ? pk.power : 0, k: this.profile.cls, c: this.profile.color | 0
      });
    }

    updateRemotes(dt) {
      const now = performance.now();
      Object.values(this.remotes).forEach((r) => {
        if (now - r.seen > 8000) { this.dropRemote(r.id); return; }
        const pos = r.P.root.position;
        const d = pos.distanceTo(r.target);
        if (d > 12) pos.copy(r.target);
        else pos.lerp(r.target, 1 - Math.exp(-12 * dt));
        r.P.root.rotation.y = U.dampAngle(r.P.root.rotation.y, r.f, 12, dt);
        r.P.update(dt, { speed: r.sp, grounded: r.gr !== false, crouch: r.cr, roll: r.rl, face: r.hid ? 'hide' : '' });
        r.label.pos.copy(pos);
        if (r.pet) {
          const f = r.f;
          const t = new THREE.Vector3(pos.x + Math.cos(f) * 0.95 - Math.sin(f) * 0.85, 0, pos.z - Math.sin(f) * 0.95 - Math.cos(f) * 0.85);
          r.pet.position.lerp(t, 1 - Math.exp(-6 * dt)); r.pet.position.y = 0;
          r.pet.rotation.y = U.dampAngle(r.pet.rotation.y, f, 5, dt);
          r.pet.userData.moving = r.sp > 0.6;
          r.pet.userData.update(dt, this.time);
        }
      });
    }

    /* ---------- 화면 ---------- */
    bindUI() {
      U.el('startbtn').addEventListener('click', () => {
        U.sfx.init();
        U.sfx.enabled = this.sound;
        U.el('loadingscreen').classList.add('hidden');
        U.el('hud').classList.remove('hidden');
        this.started = true;
        if (!AGP.Characters.hasModel()) this.toast('팜게임 캐릭터 모델을 못 찾아서 기본 인형으로 보여요', 3000);
        if (this.invited) this.toast('💞 친구의 숨바꼭질에 합류하는 중…', 2400);
        else this.story.onStart();
      });
      const act = U.el('btn-action');
      act.addEventListener('pointerdown', (e) => { e.preventDefault(); this.holdingAction = true; this.doAction(); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => act.addEventListener(ev, () => { this.holdingAction = false; }));
      const tap = (id, fn) => { const el = U.el(id); if (el) el.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); }); };
      tap('btn-jump', () => this.jump());
      tap('btn-roll', () => this.roll());
      tap('btn-crouch', () => this.toggleCrouch());
      const bind = (id, fn) => { const el = U.el(id); if (el) el.addEventListener('click', fn); };
      bind('btn-view', () => this.toggleView());
      bind('btn-home', () => this.goHome());
      bind('hs-farm', () => { U.show(U.el('hsresult'), false); this.goHome(); });
      bind('quest-card', () => this.story.talk());
      document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => U.show(U.el(b.dataset.close), false)));
      document.querySelectorAll('.modal').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m && m.id !== 'hsinvite') U.show(m, false); }));
      window.addEventListener('message', (e) => {
        if (e.source !== window.parent || !e.data || typeof e.data !== 'object') return;
        if (e.data.type === 'hs-join' && !this.hs.active) { this.invited = true; this.tryJoinHost(); }
      });
    }

    goHome() {
      if (this.hs.active) { this.hs.end(); return; }
      const reward = { gems: this.pendingGems || 0, lv: this.growth.s.lv };
      this.pendingGems = 0;
      this.net.stop();
      if (EMBED) window.parent.postMessage({ type: 'hs-close', reward }, '*');
      else location.href = '../index.html';
    }

    /* 팜게임 보석으로 보상을 넘겨요 (숨바꼭질을 닫을 때 팜게임이 받아요) */
    giveFarmGems(n) {
      this.pendingGems = (this.pendingGems || 0) + n;
      if (EMBED) window.parent.postMessage({ type: 'hs-reward', gems: n }, '*');
      else U.store.set('farm-v5-hs-gems', (+U.store.get('farm-v5-hs-gems', 0) || 0) + n);   // 따로 열었을 때도 팜게임이 다음에 받아요
    }

    bindInput() {
      const zone = U.el('joyzone'), joy = U.el('joystick'), knob = U.el('stick-knob');
      const home = () => { joy.style.left = ''; joy.style.top = ''; joy.style.bottom = ''; joy.classList.remove('active'); };
      let joyId = null, cx = 0, cy = 0;
      const DEAD = 0.14;
      const setJoy = (e) => {
        const max = joy.offsetWidth * 0.4;
        let dx = e.clientX - cx, dy = e.clientY - cy;
        const len = Math.hypot(dx, dy) || 1;
        if (len > max * 1.6) { cx += dx / len * (len - max * 1.6); cy += dy / len * (len - max * 1.6); dx = e.clientX - cx; dy = e.clientY - cy; joy.style.left = (cx - joy.offsetWidth / 2) + 'px'; joy.style.top = (cy - joy.offsetHeight / 2) + 'px'; }
        const l2 = Math.hypot(dx, dy) || 1, cl = Math.min(l2, max);
        knob.style.transform = `translate(${dx / l2 * cl}px, ${dy / l2 * cl}px)`;
        let mag = cl / max;
        mag = mag < DEAD ? 0 : Math.pow((mag - DEAD) / (1 - DEAD), 1.25);
        this.input.x = dx / l2 * mag;
        this.input.y = -dy / l2 * mag;
      };
      const startJoy = (e) => {
        if (joyId !== null) return;
        e.preventDefault();
        joyId = e.pointerId;
        (e.currentTarget || zone).setPointerCapture(joyId);
        cx = e.clientX; cy = e.clientY;
        joy.style.left = (cx - joy.offsetWidth / 2) + 'px'; joy.style.top = (cy - joy.offsetHeight / 2) + 'px'; joy.style.bottom = 'auto';
        joy.classList.add('active');
        setJoy(e);
      };
      const moveJoy = (e) => { if (joyId === e.pointerId) { e.preventDefault(); setJoy(e); } };
      const endJoy = (e) => { if (joyId !== e.pointerId) return; joyId = null; this.input.x = 0; this.input.y = 0; knob.style.transform = 'translate(0,0)'; home(); };
      [zone, joy].forEach((el) => {
        el.addEventListener('pointerdown', startJoy); el.addEventListener('pointermove', moveJoy);
        el.addEventListener('pointerup', endJoy); el.addEventListener('pointercancel', endJoy); el.addEventListener('lostpointercapture', endJoy);
      });
      this.bindCameraTouch();
      window.addEventListener('keydown', (e) => {
        const k = e.key.toLowerCase();
        this.keys[k] = true;
        if (e.key === ' ') { e.preventDefault(); this.jump(); }
        if (k === 'r') this.roll();
        if (k === 'c') this.toggleCrouch();
        if (k === 'v') this.toggleView();
        if (k === 'e') { this.holdingAction = true; this.doAction(); }
        if (k === 'n') this.hs.askStart();
      });
      window.addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); this.keys[k] = false; if (k === 'e') this.holdingAction = false; });
    }

    /* 오른쪽: 한 손가락 = 돌리기·기울이기, 두 손가락 = 확대/축소, 두 번 톡 = 처음 각도 */
    bindCameraTouch() {
      const cz = U.el('camzone');
      const pts = new Map();
      let pinch0 = 0, dist0 = CAM.dist, lastTap = 0, lastX = 0, lastY = 0, lastT = 0;
      cz.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        cz.setPointerCapture(e.pointerId);
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pts.size > 2) { const keep = [...pts.keys()].slice(-2); for (const k of [...pts.keys()]) if (!keep.includes(k)) pts.delete(k); }
        if (pts.size === 1) {
          const now = performance.now();
          if (now - lastTap < 300) { CAM.yaw = this.player.facing + Math.PI; CAM.yawVel = 0; CAM.pitch = CAM.DEF_PITCH; CAM.dist = CAM.DEF_DIST; CAM.fpPitch = -0.05; this.toast('카메라를 처음 위치로 돌렸어요', 1200); }
          lastTap = now; lastX = e.clientX; lastY = e.clientY; lastT = now;
          this.camDragging = true; CAM.yawVel = 0;
        } else if (pts.size === 2) {
          const [a, b] = [...pts.values()];
          pinch0 = Math.hypot(a.x - b.x, a.y - b.y) || 1; dist0 = CAM.dist;
        }
      });
      cz.addEventListener('pointermove', (e) => {
        if (!pts.has(e.pointerId)) return;
        e.preventDefault();
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pts.size >= 2) {
          if (CAM.fp) return;
          const [a, b] = [...pts.values()];
          const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
          CAM.dist = U.clamp(dist0 * pinch0 / d, CAM.DIST_MIN, CAM.DIST_MAX);
          return;
        }
        const now = performance.now();
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        const k = 0.0061;
        CAM.yaw -= dx * k;
        if (CAM.fp) CAM.fpPitch = U.clamp(CAM.fpPitch - dy * k, -1.1, 0.9);
        else CAM.pitch = U.clamp(CAM.pitch + dy * k, CAM.PITCH_MIN, CAM.PITCH_MAX);
        const dt = Math.max(1, now - lastT) / 1000;
        CAM.yawVel = U.lerp(CAM.yawVel, -dx * k / dt, 0.5);
        lastX = e.clientX; lastY = e.clientY; lastT = now;
      });
      const up = (e) => {
        pts.delete(e.pointerId);
        if (pts.size === 0) { this.camDragging = false; if (performance.now() - lastT > 80) CAM.yawVel = 0; }
        if (pts.size === 1) { const [a] = [...pts.values()]; lastX = a.x; lastY = a.y; lastT = performance.now(); }
      };
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => cz.addEventListener(ev, up));
      // 손가락이 카메라 영역 밖에서 떨어져도 정리되도록 창 전체에서도 받아요 (두 손가락 상태가 남아 줌만 되던 문제)
      const upAny = (e) => { if (pts.has(e.pointerId)) up(e); };
      window.addEventListener('pointerup', upAny);
      window.addEventListener('pointercancel', upAny);
      const reset = () => { pts.clear(); this.camDragging = false; CAM.yawVel = 0; };
      window.addEventListener('blur', reset);
      document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
      window.addEventListener('wheel', (e) => { if (!CAM.fp) CAM.dist = U.clamp(CAM.dist + Math.sign(e.deltaY) * 1.5, CAM.DIST_MIN, CAM.DIST_MAX); }, { passive: true });
    }

    toggleView() {
      CAM.fp = !CAM.fp;
      if (CAM.fp) { CAM.yaw = this.player.facing + Math.PI; CAM.yawS = CAM.yaw; CAM.fpPitch = -0.05; }
      U.setText(U.el('view-label'), CAM.fp ? '1인칭' : '3인칭');
      U.el('btn-view').classList.toggle('on', CAM.fp);
      this.toast(CAM.fp ? '👁 1인칭: 오른쪽을 끌어 둘러보세요' : '🎥 3인칭: 두 손가락으로 확대·축소', 1600);
    }

    resize() {
      const w = window.innerWidth, h = window.innerHeight;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }

    toast(msg, ms) {
      const t = U.el('toast');
      t.textContent = msg;
      U.show(t, true);
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => U.show(t, false), ms || 2600);
    }
    chat() {}

    makeLabel(cls, text) {
      const el = document.createElement('div');
      el.className = 'label ' + (cls || '');
      el.textContent = text || '';
      U.el('labels').appendChild(el);
      const item = { el, pos: new THREE.Vector3(), offset: 1, visible: true };
      this.labels.push(item);
      return item;
    }
    updateLabels() {
      const w = window.innerWidth, h = window.innerHeight, v = new THREE.Vector3();
      for (let i = this.labels.length - 1; i >= 0; i--) {
        const L = this.labels[i];
        if (!L.el.parentNode) { this.labels.splice(i, 1); continue; }
        if (!L.visible) { L.el.style.display = 'none'; continue; }
        v.copy(L.pos); v.y += L.offset;
        v.project(this.camera);
        if (v.z > 1 || v.z < -1) { L.el.style.display = 'none'; continue; }
        L.el.style.display = 'block';
        L.el.style.left = ((v.x * 0.5 + 0.5) * w).toFixed(1) + 'px';
        L.el.style.top = ((-v.y * 0.5 + 0.5) * h).toFixed(1) + 'px';
      }
    }
    fmtTime(sec) { const s = Math.max(0, Math.ceil(sec)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }

    /* ---------- 몸 움직임 ---------- */
    jump() {
      if (this.uiOpen) return;
      const P = this.player;
      if (P.crouch) { this.toggleCrouch(false); return; }
      if (P.grounded && P.rollT <= 0) { P.vel.y = 6.2; P.grounded = false; U.sfx.play('tap'); }
    }
    roll() {
      if (this.uiOpen) return;
      const P = this.player;
      if (!P.grounded || P.rollT > 0 || P.rollCd > 0) return;
      if (P.stamina < 22) { this.toast('숨이 차요! 잠깐 쉬어요', 1000); return; }
      P.crouch = false;
      if (Math.hypot(P.hvel.x, P.hvel.z) > 0.5) P.rollDir.set(P.hvel.x, 0, P.hvel.z).normalize();
      else P.rollDir.set(Math.sin(P.facing), 0, Math.cos(P.facing));
      P.facing = Math.atan2(P.rollDir.x, P.rollDir.z);
      P.rollT = 0.42; P.rollCd = 0.9 * this.growth.rollCdMul(); P.stamina -= 22;
      U.sfx.play('boost');
      this.updateActionButtons();
    }
    toggleCrouch(on) {
      const P = this.player;
      P.crouch = on == null ? !P.crouch : on;
      this.updateActionButtons();
      if (P.crouch) U.sfx.play('tap');
    }
    updateActionButtons() {
      const c = U.el('btn-crouch');
      c.classList.toggle('on', !!this.player.crouch);
      U.setText(U.el('crouch-label'), this.player.crouch ? '일어서기' : '앉기');
    }

    interactionTarget() {
      if (this.hs.active) return this.hs.target();
      const n = AGP.STORY_NPC;
      if (n && Math.hypot(this.player.pos.x - n.x, this.player.pos.z - n.z) < 2.6) return { kind: 'npc' };
      return null;
    }
    doAction() {
      if (this.story.dialogOpen) { this.story.next(); return; }
      const t = this.interactionTarget();
      if (t && t.kind === 'npc') this.story.talk();
    }

    /* ---------- HUD ---------- */
    updateCard() {
      const pr = this.growth.progress();
      U.setText(U.el('trainer-name'), this.nick());
      U.setText(U.el('trainer-level'), `Lv.${pr.lv}${this.growth.s.title ? ' · ' + this.growth.s.title : ''}`);
      U.el('trainer-exp').style.width = Math.min(100, pr.exp / pr.need * 100).toFixed(0) + '%';
      U.setText(U.el('trainer-xp'), `${pr.exp}/${pr.need}`);
      U.setText(U.el('coins'), U.fmt(this.growth.s.coins));
      U.setText(U.el('best-stars'), '★'.repeat(this.growth.s.best || 0) + '☆'.repeat(3 - (this.growth.s.best || 0)));
      const pid = this.growth.s.eq.pet;
      U.setText(U.el('avatar-pet'), pid ? AGP.Pets.BY_ID[pid].emoji : '');
      U.setText(U.el('avatar-face'), { mage: '🧙', archer: '🏹', warrior: '⚔' }[this.profile.cls] || '🧙');
    }
    updateTrainerCard() { this.updateCard(); }
    updateQuest() {
      U.setText(U.el('quest-tag'), this.story.ch.title.split(' · ')[0]);
      U.setText(U.el('quest-1'), this.story.goalText());
      U.setText(U.el('quest-2'), `최고 ${'★'.repeat(this.growth.s.best || 0) || '없음'} · ${this.growth.s.plays || 0}판`);
    }

    updateHud(dt) {
      this.hudAcc = (this.hudAcc || 0) + dt;
      if (this.hudAcc > 0.4) { this.hudAcc = 0; this.drawMinimap(); if (this.room) this.updatePartnerChip(); }
      const target = this.interactionTarget();
      let text = '';
      if (target && target.kind === 'npc') text = '💬 모모 촌장과 이야기';
      if (target && target.kind === 'candle') text = '🕯 촛불 끄기 (꾹 누르기)';
      U.show(U.el('prompt'), !!text && !this.uiOpen && !this.story.dialogOpen);
      if (text) {
        U.setText(U.el('prompt-text'), text);
        U.el('prompt-fill').style.width = (target.kind === 'candle' ? this.hs.holdProg * 100 : 0).toFixed(0) + '%';
      }
      U.setText(U.el('action-label'), target && target.kind === 'candle' ? '끄기' : target && target.kind === 'npc' ? '대화' : (this.hs.active ? (this.hs.hidden ? '숨는 중' : '살금살금') : '상호작용'));
      U.el('stamina-fill').style.width = this.player.stamina + '%';
      this.shake = Math.max(0, this.shake - dt * 1.8);
    }

    drawMinimap() {
      const cv = U.el('minimap');
      if (!this.mmCtx) this.mmCtx = cv.getContext('2d');
      const ctx = this.mmCtx, S = cv.width, SC = S / 120;
      const px = (x) => (x + 60) * SC, pz = (z) => (z + 60) * SC;
      ctx.clearRect(0, 0, S, S);
      ctx.fillStyle = this.hs.active ? '#3a5a3a' : '#8fd36a';
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#7fd0ea';
      ctx.beginPath(); ctx.ellipse(px(AGP.VILLAGE.pond.x), pz(AGP.VILLAGE.pond.z), AGP.VILLAGE.pond.rx * SC, AGP.VILLAGE.pond.rz * SC, 0, 0, 6.283); ctx.fill();
      ctx.strokeStyle = '#e2b77a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      [[0, 6, 0, -14], [0, -14, -8, -16], [-8, -16, -21, -16], [0, 6, 0, 22], [0, 22, 14, 26], [0, 22, 0, 30], [0, 6, 16, 6], [16, 6, 26, 2], [0, 6, -14, 8], [-14, 8, -26, 18]].forEach(([x1, z1, x2, z2]) => {
        ctx.beginPath(); ctx.moveTo(px(x1), pz(z1)); ctx.lineTo(px(x2), pz(z2)); ctx.stroke();
      });
      ctx.fillStyle = '#efe3c8'; ctx.beginPath(); ctx.arc(px(0), pz(6), 8 * SC, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(55,120,60,0.55)';
      (this.world.treePositions || []).forEach((t) => { ctx.beginPath(); ctx.arc(px(t.x), pz(t.z), 1.6 * SC, 0, 6.283); ctx.fill(); });
      this.hs.drawMinimap(ctx, px, pz, SC);
      Object.values(this.remotes).forEach((r) => {
        ctx.fillStyle = '#ff8fd6';
        ctx.beginPath(); ctx.arc(px(r.P.root.position.x), pz(r.P.root.position.z), 3.4, 0, 6.283); ctx.fill();
      });
      const f = new THREE.Vector3(Math.sin(this.player.facing), 0, Math.cos(this.player.facing));
      const rt = new THREE.Vector3(Math.cos(this.player.facing), 0, -Math.sin(this.player.facing));
      const cx = px(this.player.pos.x), cz = pz(this.player.pos.z);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#3f7a4a'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + f.x * 7, cz + f.z * 7);
      ctx.lineTo(cx - f.x * 4 + rt.x * 4, cz - f.z * 4 + rt.z * 4);
      ctx.lineTo(cx - f.x * 4 - rt.x * 4, cz - f.z * 4 - rt.z * 4);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }

    /* ---------- 매 프레임 ---------- */
    loop(ts) {
      requestAnimationFrame(this.loop);
      let raw = (ts - this.lastTs) / 1000;
      this.lastTs = ts;
      if (!isFinite(raw) || raw <= 0) raw = 0.016;
      const dt = Math.min(raw, 0.05);
      this.time += dt;
      if (this.started) this.update(dt);
      else this.updateCamera(dt);
      this.world.update(dt, this.time, this.camera.position);
      this.fx.update(dt);
      this.renderer.render(this.scene, this.camera);
    }

    update(dt) {
      this.uiOpen = !!document.querySelector('.modal:not(.hidden)') || this.story.dialogOpen || this.hs.frozen();
      this.updatePlayer(dt);
      this.growth.updatePet(dt);
      this.story.update(dt);
      if (this.hs.active) this.hs.update(dt);
      else if (this.hs.cine) this.hs.updateCine(dt);   // 시작 전 오프닝 영상
      this.updateRemotes(dt);
      this.sendPos(dt);
      this.updateCamera(dt);
      this.nameLabel.pos.copy(this.player.pos);
      this.nameLabel.visible = !CAM.fp;
      this.updateLabels();
      this.updateHud(dt);
    }

    updatePlayer(dt) {
      const P = this.player;
      if (this.uiOpen) { this.input.x = 0; this.input.y = 0; }
      let kx = 0, ky = 0;
      if (this.keys.w || this.keys.arrowup) ky += 1;
      if (this.keys.s || this.keys.arrowdown) ky -= 1;
      if (this.keys.a || this.keys.arrowleft) kx -= 1;
      if (this.keys.d || this.keys.arrowright) kx += 1;
      let ix = this.input.x + kx, iy = this.input.y + ky;
      const il = Math.hypot(ix, iy);
      if (il > 1) { ix /= il; iy /= il; }
      if (this.hs && this.hs.frozen()) { ix = 0; iy = 0; }   // 영상 장면·감옥에서는 못 움직여요
      // 조이스틱 위 = 카메라가 보는 쪽 (1인칭·3인칭 모두)
      const forward = new THREE.Vector3(-Math.sin(CAM.yawS), 0, -Math.cos(CAM.yawS));
      const right = new THREE.Vector3(Math.cos(CAM.yawS), 0, -Math.sin(CAM.yawS));
      const moveDir = new THREE.Vector3().addScaledVector(forward, iy).addScaledVector(right, ix);
      const mag = Math.min(1, moveDir.length());
      if (mag > 0.05) moveDir.normalize();
      let targetSpeed = mag * (this.keys.shift ? 6.2 : 4.6);
      if (P.crouch) targetSpeed = mag * 2.2;
      P.stamina = U.clamp(P.stamina + dt * 16, 0, 100);
      const hv = P.hvel;
      const tvx = mag > 0.05 ? moveDir.x * targetSpeed : 0, tvz = mag > 0.05 ? moveDir.z * targetSpeed : 0;
      const rate = mag > 0.05 ? 12 : 9;
      P.rollCd = Math.max(0, P.rollCd - dt);
      P.landedT = Math.max(0, P.landedT - dt);
      if (P.rollT > 0) { P.rollT -= dt; hv.x = P.rollDir.x * 9.5; hv.z = P.rollDir.z * 9.5; }
      else { hv.x = U.damp(hv.x, tvx, rate, dt); hv.z = U.damp(hv.z, tvz, rate, dt); }
      P.speed = Math.hypot(hv.x, hv.z);
      if (P.speed > 0.02) { P.pos.x += hv.x * dt; P.pos.z += hv.z * dt; }
      if (CAM.fp && P.rollT <= 0) P.facing = U.dampAngle(P.facing, CAM.yawS + Math.PI, 14, dt);
      else if (P.speed > 0.3) P.facing = U.dampAngle(P.facing, Math.atan2(hv.x, hv.z), 12, dt);
      P.vel.y -= 19 * dt;
      P.pos.y += P.vel.y * dt;
      if (P.pos.y <= 0) { if (!P.grounded) P.landedT = 0.15; P.pos.y = 0; P.vel.y = 0; P.grounded = true; }
      else P.grounded = false;
      P.pos.x = U.clamp(P.pos.x, -56, 56);
      P.pos.z = U.clamp(P.pos.z, -56, 56);
      U.collide(P.pos, 0.42);
      const M = this.playerMesh;
      M.root.position.copy(P.pos);
      M.root.rotation.y = P.facing;
      M.update(dt, { speed: P.rollT > 0 ? 0 : P.speed, grounded: P.grounded, crouch: P.crouch, roll: P.rollT > 0 ? 1 - P.rollT / 0.42 : 0, face: this.hs.playerFace() || (P.rollT > 0 ? 'dizzy' : '') });
      M.setVisible(CAM.fpBlend < 0.5);
    }

    snapCamera() {
      const d = CAM.distS, p = CAM.pitchS, y = CAM.yawS;
      this.camFocus = (this.camFocus || new THREE.Vector3()).set(this.player.pos.x, 0, this.player.pos.z);
      this.camSmoothPos.set(this.player.pos.x + Math.sin(y) * d * Math.cos(p), 1.0 + d * Math.sin(p), this.player.pos.z + Math.cos(y) * d * Math.cos(p));
      this.camLook.set(this.player.pos.x, 0.7, this.player.pos.z);
      this.camera.position.copy(this.camSmoothPos);
      this.camera.lookAt(this.camLook);
    }

    updateCamera(dt) {
      if (!this.camDragging && Math.abs(CAM.yawVel) > 0.001) { CAM.yaw += CAM.yawVel * dt; CAM.yawVel *= Math.exp(-9 * dt); }
      CAM.yawS = U.dampAngle(CAM.yawS, CAM.yaw, 16, dt);
      CAM.pitchS = U.damp(CAM.pitchS, CAM.pitch, 14, dt);
      CAM.extra = U.damp(CAM.extra, this.camPullBack || 0, 2.5, dt);
      CAM.distS = U.damp(CAM.distS, CAM.dist, 12, dt);
      CAM.fpBlend = U.damp(CAM.fpBlend, CAM.fp ? 1 : 0, 8, dt);
      const P = this.player;
      P.hvel = P.hvel || new THREE.Vector3();
      this.camLead = this.camLead || new THREE.Vector3();
      this.camLead.x = U.damp(this.camLead.x, P.hvel.x * 0.32, 2.5, dt);
      this.camLead.z = U.damp(this.camLead.z, P.hvel.z * 0.32, 2.5, dt);
      const D = CAM.distS + CAM.extra, PI = CAM.pitchS, Y = CAM.yawS;
      this.camFocus = this.camFocus || new THREE.Vector3(P.pos.x, 0, P.pos.z);
      this.camFocus.x = U.damp(this.camFocus.x, P.pos.x + this.camLead.x, 6, dt);
      this.camFocus.z = U.damp(this.camFocus.z, P.pos.z + this.camLead.z, 6, dt);
      const fx = this.camFocus.x, fz = this.camFocus.z;
      // 3인칭: 플레이어 뒤에서 내려다봄 (낮게 내리면 거의 눈높이까지)
      const tpPos = new THREE.Vector3(fx + Math.sin(Y) * D * Math.cos(PI), 1.0 + D * Math.sin(PI), fz + Math.cos(Y) * D * Math.cos(PI));
      const tpLook = new THREE.Vector3(fx - Math.sin(Y) * 0.6, 0.7 + (1 - PI / CAM.PITCH_MAX) * 0.8, fz - Math.cos(Y) * 0.6);
      // 1인칭: 눈높이에서 보는 쪽으로
      const eye = (P.crouch ? 0.72 : 1.0) * this.playerMesh.height + P.pos.y;
      const fpPos = new THREE.Vector3(P.pos.x, eye, P.pos.z);
      const fpLook = new THREE.Vector3(P.pos.x - Math.sin(Y) * Math.cos(CAM.fpPitch) * 4, eye + Math.sin(CAM.fpPitch) * 4, P.pos.z - Math.cos(Y) * Math.cos(CAM.fpPitch) * 4);
      const b = CAM.fpBlend;
      const camPos = tpPos.lerp(fpPos, b), lookAt = tpLook.lerp(fpLook, b);
      this.camSmoothPos.lerp(camPos, 1 - Math.exp(-60 * dt));
      this.camLook.lerp(lookAt, 1 - Math.exp(-60 * dt));
      this.camera.position.copy(this.camSmoothPos);
      if (this.shake > 0) { this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.35; this.camera.position.z += (Math.random() - 0.5) * this.shake * 0.35; }
      this.camera.lookAt(this.camLook);
      // 숨바꼭질 영상 장면이 카메라를 잡고 있으면 그쪽을 따라가요
      const cc = this.hs && this.hs.cineCam;
      if (cc) {
        this.camera.position.copy(cc.pos);
        if (this.shake > 0) { this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.35; this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.25; }
        this.camera.lookAt(cc.look);
        this.camera.updateMatrixWorld();   // 이름표·❗ 위치가 이번 프레임 카메라 기준이 되도록
      }
      const fov = cc ? cc.fov : U.lerp(42, 70, b);
      if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = U.damp(this.camera.fov, fov, 8, dt); this.camera.updateProjectionMatrix(); }
    }
  }

  function boot() {
    if (!window.THREE) { U.el('loadingscreen').textContent = '3D 엔진을 불러오지 못했어요.'; return; }
    AGP.ASSET_BASE = AGP.ASSET_BASE || '../';
    const g = new Game();
    AGP.game = g;
    try { g.boot(); }
    catch (err) {
      console.error('boot failed', err);
      const el = U.el('loadingscreen');
      el.textContent = '';
      const box = document.createElement('div');
      box.className = 'ls-inner ls-error';
      const h = document.createElement('h2'), p = document.createElement('p');
      h.textContent = err && err.message === 'WEBGL_UNAVAILABLE' ? '이 앱 안에서는 3D가 꺼져 있어요' : '숨바꼭질을 시작하지 못했어요';
      p.textContent = err && err.message === 'WEBGL_UNAVAILABLE' ? '크롬 같은 일반 브라우저에서 열어 주세요.' : String(err && err.message);
      box.append(h, p);
      el.appendChild(box);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
