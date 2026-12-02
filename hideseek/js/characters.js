/* 팜게임 캐릭터를 숨바꼭질에서 그대로 씁니다.
   - 몸: 팜게임과 같은 3D 플레이어 모델 (../assets/models/player.js, 텍스처는 ../assets/player_tex/)
   - 직업 장비: 마법사 모자·지팡이 / 궁수 두건·활 / 전사 투구·검 (팜게임 gear()와 같은 모양)
   - 색: 팜게임에서 고른 내 색을 그대로 입혀요. 친구는 친구가 고른 색.
   모델에는 뼈 동작이 없어서, 걷기·앉기·구르기·착지는 몸 전체를 통통 튀기고 기울여서 보여 줘요.
   표정은 머리 위 작은 말풍선 이모지로 보여 줘요 (😮 들킴, 😵 잡힘, 😊 통과, 🤫 숨음). */
(function () {
  'use strict';
  const AGP = (window.AGP = window.AGP || {});
  const U = AGP.U;

  const PAL_COL = [0xffd34d, 0xff8fb8, 0x7fd0ff, 0x8fe08a, 0xb99cff, 0xff9f5a];
  const MODEL_H = 1.15;   // 팜게임에서 맞춘 키
  const SCALE = 1.4;      // 숨바꼭질 마을은 더 넓어서 조금 크게
  let proto = null, antlers = null, protoTried = false;

  function fitTo(obj, maxDim) {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj), sz = new THREE.Vector3(), c = new THREE.Vector3();
    box.getSize(sz); box.getCenter(c);
    const m = Math.max(sz.x, sz.y, sz.z) || 1, s = maxDim / m;
    obj.scale.multiplyScalar(s);
    obj.position.set(-c.x * s, -box.min.y * s, -c.z * s);
    const g = new THREE.Group(); g.add(obj);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
    return g;
  }
  function loadFBX(b64, resPath) {
    if (!b64 || !THREE.FBXLoader) return null;
    const bin = atob(b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new THREE.FBXLoader().parse(u.buffer, resPath || '');
  }
  function ensureProto() {
    if (protoTried) return;
    protoTried = true;
    try {
      const obj = loadFBX(window.PLAYER_FBX, AGP.ASSET_BASE + 'assets/player_tex/');
      if (obj) {
        proto = fitTo(obj, MODEL_H);
        proto.traverse((o) => {
          if (!o.isMesh) return;
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
            if (!m) return;
            m.side = THREE.DoubleSide; m.alphaTest = 0; m.transparent = false;
            if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
          });
        });
      }
    } catch (e) { console.warn('player model', e); proto = null; }
    try { const an = loadFBX(window.ANTLERS_FBX); if (an) antlers = fitTo(an, 0.9); } catch (e) { antlers = null; }
  }

  function fallbackChar() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.75, 14), new THREE.MeshLambertMaterial({ color: 0x4fc3f7 })); body.position.y = 0.45; body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 14), new THREE.MeshLambertMaterial({ color: 0xffe1c2 })); head.position.y = 1.1; head.castShadow = true;
    g.add(body, head);
    return g;
  }

  // 팜게임 gear()와 같은 모양
  function gear(cls) {
    const g = new THREE.Group();
    const std = (c) => new THREE.MeshLambertMaterial({ color: c });
    if (cls === 'archer') {
      const hood = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0x3f7d3a)); hood.position.y = 1.1; hood.userData.hat = true;
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.25, 6), std(0xffd166)); feather.position.set(-0.18, 1.42, -0.1); feather.rotation.z = 0.4;
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.03, 6, 16, Math.PI), std(0x8b5e3c)); bow.position.set(0.5, 0.8, 0.12); bow.rotation.z = Math.PI / 2;
      const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.6, 8), std(0x6b4a2b)); quiver.position.set(-0.3, 0.9, -0.18); quiver.rotation.z = 0.3;
      g.add(hood, feather, bow, quiver);
    } else if (cls === 'warrior') {
      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.31, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0xc9d3df)); helm.position.y = 1.12; helm.userData.hat = true;
      const plume = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.35, 6), std(0xe05a4f)); plume.position.set(0, 1.45, 0);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.85, 0.03), std(0xdfe6ee)); blade.position.set(0.52, 0.75, 0.12);
      const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.06), std(0x8b5e3c)); hilt.position.set(0.52, 0.32, 0.12);
      const shield = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.42), std(0x3f7fc2)); shield.position.set(-0.42, 0.65, 0);
      g.add(helm, plume, blade, hilt, shield);
    } else {
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.85, 12), std(0x4b3f9e)); hat.position.y = 1.42; hat.userData.hat = true;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 14), std(0x4b3f9e)); brim.position.y = 1.0; brim.userData.hat = true;
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), new THREE.MeshStandardMaterial({ color: 0xffe27a, emissive: 0xffb347, emissiveIntensity: 0.8 })); star.position.y = 1.9;
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6), std(0x7a5636)); staff.position.set(0.5, 0.75, 0.12);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), new THREE.MeshStandardMaterial({ color: 0x9fe6ff, emissive: 0x6fd3ff, emissiveIntensity: 1.2 })); orb.position.set(0.5, 1.5, 0.12);
      g.add(hat, brim, star, staff, orb);
      g.userData.orb = orb;
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  }

  // 팜게임 tintObj/paintHat과 같은 방식: 복제한 재질에만 색을 입혀요
  function tint(root, hex) {
    const pal = new THREE.Color(hex), k = new THREE.Color(1, 1, 1).lerp(pal, 0.8);
    root.traverse((o) => {
      if (!o.isMesh || !o.material || o.userData.hat || o.userData.acc) return;
      if (!o.userData.tintBase) {
        const src = Array.isArray(o.material) ? o.material : [o.material];
        o.userData.tintBase = src.map((m) => (m.color ? m.color.clone() : null));
        o.material = Array.isArray(o.material) ? src.map((m) => m.clone()) : src[0].clone();
      }
      const cur = Array.isArray(o.material) ? o.material : [o.material];
      cur.forEach((m, i) => { if (m.color && o.userData.tintBase[i]) m.color.copy(o.userData.tintBase[i]).multiply(k); });
    });
    root.traverse((o) => {
      if (!o.isMesh || !o.userData.hat || !o.material || !o.material.color) return;
      if (!o.userData.ownMat) { o.material = o.material.clone(); o.userData.ownMat = true; }
      o.material.color.set(hex);
    });
  }

  const FACE_EMOJI = { surprised: '😮', dizzy: '😵', happy: '😊', hide: '🤫', scared: '😱' };
  function emojiSprite() {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.renderOrder = 10;
    sp.scale.set(0.62, 0.62, 1);
    let cur = '';
    sp.userData.set = (e) => {
      if (e === cur) return;
      cur = e;
      const ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, 128, 128);
      if (e) {
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.beginPath(); ctx.arc(64, 60, 50, 0, 6.283); ctx.fill();
        ctx.beginPath(); ctx.moveTo(52, 104); ctx.lineTo(64, 124); ctx.lineTo(76, 104); ctx.fill();
        ctx.font = '64px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(e, 64, 64);
      }
      tex.needsUpdate = true;
      sp.visible = !!e;
    };
    sp.userData.set('');
    return sp;
  }

  function buildPlayer(opts) {
    opts = opts || {};
    ensureProto();
    const cls = opts.cls || 'mage';
    const color = PAL_COL[(opts.color | 0) % PAL_COL.length];
    const root = new THREE.Group();
    root.name = 'player';
    const body = new THREE.Group();          // 통통 튀고, 기울고, 구르는 부분
    root.add(body);
    const model = new THREE.Group();
    model.scale.setScalar(SCALE);
    body.add(model);
    const mesh = (proto && THREE.SkeletonUtils) ? THREE.SkeletonUtils.clone(proto) : fallbackChar();
    model.add(mesh);
    const kit = gear(cls);
    model.add(kit);
    if (cls === 'archer' && antlers) { const an = antlers.clone(); an.position.set(0, 1.3, 0); model.add(an); }
    tint(model, color);

    // 꾸미기 자리 (팜게임 모델 기준 좌표, 함께 커져요)
    const slots = {};
    [['head', 1.18], ['face', 0.92], ['neck', 0.66], ['back', 0.6]].forEach(([k, y]) => {
      const s = new THREE.Group(); s.position.y = y; model.add(s); slots[k] = s;
    });
    slots.face.position.z = 0.24;
    slots.back.position.z = -0.2;
    const hatParts = [];
    kit.traverse((o) => { if (o.userData.hat) hatParts.push(o); });

    const face = emojiSprite();
    face.position.y = MODEL_H * SCALE + 0.95;
    root.add(face);

    // 부드러운 둥근 그림자
    const shadowTex = U.canvas(64, 64, (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
      g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(0.6, 'rgba(0,0,0,0.18)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    });
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 18), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowTex), transparent: true, depthWrite: false, opacity: 0.8 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.03;
    root.add(shadow);

    let phase = 0, idleT = Math.random() * 10, faceName = '', land = 0, wasGrounded = true;

    const api = {
      root, body, model, slots, shadow, cls, color, face,
      faceTimer: 0,
      height: MODEL_H * SCALE,
      setFace(name) { faceName = name || ''; face.userData.set(FACE_EMOJI[faceName] || ''); },
      showFace(name, t) { this.setFace(name); this.faceTimer = t || 1.5; },
      // 머리 장식을 쓰면 직업 모자는 잠깐 벗어요 (겹치지 않게)
      setHatVisible(on) { hatParts.forEach((o) => { o.visible = on; }); },
      setVisible(on) { body.visible = on; shadow.visible = on; },
      update(dt, o) {
        o = o || {};
        const speed = o.speed || 0;
        const moving = speed > 0.15;
        idleT += dt;
        phase += dt * (moving ? 4.2 + speed * 0.9 : 1.6);
        const hop = moving ? Math.abs(Math.sin(phase)) : 0;
        if (o.grounded && !wasGrounded) land = 1;
        wasGrounded = !!o.grounded;
        land = Math.max(0, land - dt * 5);
        const crouch = !!o.crouch;
        // 걷기: 통통 튀고 좌우로 살짝 흔들려요 (팜게임과 같은 느낌)
        let y = moving ? hop * 0.09 : Math.sin(idleT * 2) * 0.02;
        if (!o.grounded) y = 0;
        const sq = (moving ? (hop - 0.5) * 0.08 : Math.sin(idleT * 1.8) * 0.015) - land * 0.18;
        const sy = (crouch ? 0.68 : 1) * (1 + sq), sxz = (crouch ? 1.12 : 1) * (1 - sq * 0.6);
        model.scale.set(SCALE * sxz, SCALE * sy, SCALE * sxz);
        if (o.roll > 0) {
          const th = o.roll * Math.PI * 2, h = 0.55 * SCALE;
          body.rotation.x = th;
          body.position.y = h - h * Math.cos(th);
          body.position.z = -h * Math.sin(th);
        } else {
          body.position.z = 0;
          body.position.y = U.damp(body.position.y, y, 18, dt);
          body.rotation.x = U.damp(U.wrapAngle(body.rotation.x), crouch ? 0.22 : moving ? 0.08 : 0, 10, dt);
        }
        body.rotation.z = U.damp(body.rotation.z, moving ? Math.sin(phase) * 0.06 : 0, 10, dt);
        if (kit.userData.orb) kit.userData.orb.material.emissiveIntensity = 1 + Math.sin(idleT * 3) * 0.3;
        if (this.faceTimer > 0) this.faceTimer -= dt;
        else this.setFace(o.face || '');
        face.position.y = (crouch ? MODEL_H * SCALE * 0.68 : MODEL_H * SCALE) + 0.95 + body.position.y;
        shadow.material.opacity = U.damp(shadow.material.opacity, o.grounded ? 0.8 : 0.35, 8, dt);
      }
    };
    return api;
  }

  AGP.Characters = { buildPlayer, PAL_COL, ensureProto, hasModel: () => !!proto };
})();
