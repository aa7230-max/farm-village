/* 🧶 원소 위빙 1인칭 손 — 뮤즈 졸라맨 흰 손으로 스킬을 빚어요.
   현실적인 손이 아니라 흰 손바닥 + 검은 윤곽 다섯 손가락 + 갈색 코트 소매.
   카메라에 붙는 뷰모델이라 1인칭에서만 보이고, 차징 중 양손이 원소를 감싸 빚다가
   놓으면 밀어내듯 발사해요. 기하·재질은 한 번만 만들어 공유해요(패드 가볍게). */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

export function createWeaveHands(THREE, camera, scene) {
  if (camera && !camera.parent && scene) scene.add(camera);
  const root = new THREE.Group();
  root.name = 'weave-hands';
  root.visible = false;
  camera.add(root);

  const geo = {
    ball: new THREE.SphereGeometry(1, 14, 10),
    sleeve: new THREE.CylinderGeometry(0.62, 1.05, 1, 12, 1, true),
    cuff: new THREE.TorusGeometry(0.66, 0.16, 8, 18),
    leaf: new THREE.ConeGeometry(0.32, 1, 5),
    rock: new THREE.DodecahedronGeometry(1, 0),
  };
  const mat = (color, emissive = 0) => new THREE.MeshLambertMaterial({
    color, emissive, transparent: true, opacity: 0, depthTest: false, depthWrite: false,
  });
  const M = {
    skin: mat(0xffffff, 0x222222),        // 뮤즈 흰 손
    skinShade: mat(0xf4f4f4, 0x1a1a1a),
    pad: mat(0x17110d, 0x000000),         // 검은 윤곽선
    robe: mat(0x6b4423, 0x1d0f05),        // 갈색 코트 소매
    robeIn: mat(0x472a14, 0x120800),
    trim: mat(0xffffff, 0x222222),        // 흰 커프스
    leaf: mat(0x7ed957, 0x0d2a08),
    leaf2: mat(0xb8e986, 0x142a08),
    rock: mat(0x9a8f85, 0x100d0a),
  };
  const mats = Object.values(M);
  const mesh = (g, m, parent, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.renderOrder = 900;
    o.frustumCulled = false;
    parent.add(o);
    return o;
  };

  function makeHand(side) {   // side: -1 왼손 · +1 오른손
    const hand = new THREE.Group();
    // 소매: 손목 뒤에서 화면 바깥 아래로 벌어지는 로브 소매 + 금테 커프
    const sleeve = mesh(geo.sleeve, M.robe, hand, side * 0.055, -0.20, 0.05);
    sleeve.scale.set(0.052, 0.17, 0.052);
    sleeve.rotation.set(0.55, 0, side * -0.5);
    const cuff = mesh(geo.cuff, M.trim, hand, side * 0.035, -0.145, 0.055);
    cuff.scale.setScalar(0.068);
    cuff.rotation.set(Math.PI / 2 - 0.55, 0, side * -0.5);
    const cuffIn = mesh(geo.ball, M.robeIn, hand, side * 0.03, -0.15, 0.06);
    cuffIn.scale.set(0.052, 0.035, 0.052);
    // 흰 손바닥(검은 윤곽 층으로 2.5D)
    const palmOutline = mesh(geo.ball, M.pad, hand, 0, 0, -0.014);
    palmOutline.scale.set(0.082, 0.07, 0.08);
    const palm = mesh(geo.ball, M.skin, hand, 0, 0, 0);
    palm.scale.set(0.074, 0.063, 0.08);
    // 손가락 4개 + 엄지 = 다섯 손가락, 검은 윤곽
    const fingers = [];
    for (let i = 0; i < 4; i++) {
      const fx = (i - 1.5) * 0.052;
      const len = [0.78, 1, 0.94, 0.72][i];          // 가운데가 제일 길어요(그래도 짧아요)
      const fg = new THREE.Group();
      fg.position.set(fx, 0.062, -0.055);
      hand.add(fg);
      const outline = mesh(geo.ball, M.pad, fg, 0, 0.052 * len, -0.026);
      outline.scale.set(0.025, 0.078 * len, 0.026);
      const seg = mesh(geo.ball, M.skin, fg, 0, 0.052 * len, -0.014);
      seg.scale.set(0.019, 0.072 * len, 0.024);
      const tip = mesh(geo.ball, M.skinShade, fg, 0, 0.112 * len, -0.03);
      tip.scale.set(0.018, 0.032, 0.022);
      fingers.push({ g: fg, seg, tip, phase: i * 0.9, baseX: fx });
    }
    // 엄지: 안쪽 엄지까지 다섯 손가락 완성
    const thumb = new THREE.Group();
    thumb.position.set(side * -0.095, -0.01, -0.045);
    hand.add(thumb);
    const tOutline = mesh(geo.ball, M.pad, thumb, side * -0.02, 0.045, -0.028);
    tOutline.scale.set(0.027, 0.068, 0.028);
    const tSeg = mesh(geo.ball, M.skin, thumb, side * -0.02, 0.045, -0.016);
    tSeg.scale.set(0.02, 0.062, 0.024);
    root.add(hand);
    return { g: hand, side, palm, fingers, thumb, sleeve, pos: new THREE.Vector3(), vel: new THREE.Vector3() };
  }
  const hands = [makeHand(-1), makeHand(1)];

  // 빚기 소품 풀: 바람 잎 · 땅 바위 (차징/발사 때 손 주위를 돌아요)
  const leaves = [], rocks = [];
  for (let i = 0; i < 12; i++) {
    const l = mesh(geo.leaf, i % 2 ? M.leaf : M.leaf2, root);
    l.scale.set(0.035, 0.09, 0.012); l.visible = false; leaves.push(l);
  }
  for (let i = 0; i < 8; i++) {
    const r = mesh(geo.rock, M.rock, root);
    r.scale.setScalar(0.03 + (i % 3) * 0.014); r.visible = false; rocks.push(r);
  }

  let t = 0, pushT = 0, pushKey = '', shown = 0, lastKey = '', weaveK = 0;
  const dbg = { visible: false, charging: false, key: '', level: 0, handSpread: 0, push: 0 };

  function burst(key) { pushT = 0.42; pushKey = key || ''; }

  function update(dt, s = {}) {
    dt = Math.min(dt || 0.016, 0.05);
    t += dt;
    const fp = clamp(s.fp ?? 0, 0, 1);
    shown += (fp - shown) * Math.min(1, dt * 10);
    const charging = !!s.charging;
    const lv = clamp(s.level || 0, 0, 1);
    const key = s.key || '';
    if (key) lastKey = key;
    weaveK += ((charging ? 1 : 0) - weaveK) * Math.min(1, dt * (charging ? 7 : 9));
    if (pushT > 0) pushT = Math.max(0, pushT - dt);
    const push = pushT > 0 ? Math.sin((1 - pushT / 0.42) * Math.PI) : 0;
    root.visible = shown > 0.02;
    dbg.visible = root.visible; dbg.charging = charging; dbg.key = key; dbg.level = lv; dbg.push = +push.toFixed(2);
    if (!root.visible) return;
    const op = ease(shown);
    for (const m of mats) m.opacity = op;

    const aspect = camera.aspect || 1;
    const idleX = clamp(0.13 + aspect * 0.15, 0.20, 0.44);
    const handIn = s.hand && s.hand.on ? s.hand : null;
    // 카메라 손이 켜져 있으면 손 위치·벌어짐이 빚기에 반영돼요 (없으면 버튼 홀드 연출 그대로)
    const spreadIn = handIn ? clamp(handIn.spread ?? 0.5, 0, 1) : 0.5;
    const offX = handIn ? clamp(handIn.x || 0, -1, 1) * 0.09 : 0;
    const offY = handIn ? clamp(handIn.y || 0, -1, 1) * 0.06 : 0;
    const e = ease(lv);
    const weaveX = 0.125 + 0.07 * e + (spreadIn - 0.5) * 0.07;   // 구체가 클수록 손이 벌어져 감싸요
    dbg.handSpread = +(weaveX * 2).toFixed(3);
    const bob = Math.sin(t * 1.9) * 0.012 + (s.moving ? Math.abs(Math.sin(t * 8.5)) * 0.02 : 0);
    const knead = t * (5.5 + 6 * e);                            // 빚는 속도: 풀차징일수록 빨라져요

    for (const h of hands) {
      const ph = knead + (h.side > 0 ? Math.PI : 0);           // 양손이 번갈아 감싸는 원운동
      const idle = { x: h.side * idleX, y: -0.42 + bob, z: -0.95 };
      const weave = {
        x: h.side * weaveX + Math.cos(ph) * 0.035 + offX,
        y: -0.30 + Math.sin(ph) * 0.035 + offY,
        z: -1.12 - 0.06 * e + Math.sin(ph * 0.5) * 0.02,
      };
      const k = ease(weaveK);
      const tx = lerp(idle.x, weave.x, k);
      const ty = lerp(idle.y, weave.y, k) + push * 0.10;
      const tz = lerp(idle.z, weave.z, k) - push * 0.30;       // 놓으면 밀어내듯 앞으로
      // 부위 지연: 목표를 스프링으로 따라가 딱딱하지 않게
      const stiff = charging ? 90 : 55, damp = 13;
      h.vel.x += ((tx - h.pos.x) * stiff - h.vel.x * damp) * dt;
      h.vel.y += ((ty - h.pos.y) * stiff - h.vel.y * damp) * dt;
      h.vel.z += ((tz - h.pos.z) * stiff - h.vel.z * damp) * dt;
      if (h.pos.lengthSq() === 0) h.pos.set(tx, ty, tz);
      h.pos.addScaledVector(h.vel, dt);
      h.g.position.copy(h.pos);
      const squeeze = 1 + Math.sin(ph) * 0.07 * k + push * 0.08;
      h.palm.scale.set(0.074 * squeeze, 0.063 / squeeze, 0.08);
      h.g.rotation.set(
        lerp(-0.12, -0.42, k) + Math.sin(ph) * 0.16 * k - push * 0.35,   // 손가락이 위로 보이게
        h.side * lerp(-0.25, -0.55, k),
        h.side * lerp(0.35, 0.55, k) + Math.cos(ph) * 0.18 * k,
      );
      // 손가락: 빚을 땐 오므렸다 폈다 물결처럼, 발사 땐 활짝
      for (const f of h.fingers) {
        const curl = charging
          ? 0.55 + 0.45 * Math.sin(knead * 1.15 + f.phase + (h.side > 0 ? Math.PI : 0))
          : 0.25 + 0.12 * Math.sin(t * 2.2 + f.phase);
        f.g.rotation.x = -curl * 0.95 * k + push * 0.55;
        f.g.rotation.z = (f.baseX * 2.2) * (0.4 + push * 0.9);
      }
      h.thumb.rotation.x = -(charging ? 0.5 + 0.3 * Math.sin(knead + 1.2) : 0.2) * k + push * 0.4;
      h.thumb.rotation.z = h.side * (0.5 + push * 0.35);
    }

    // 바람 잎 / 땅 바위 빚기 소품
    const showLeaves = (charging && (key === 'tidal' || key === 'whirl')) || (push > 0 && (pushKey === 'tidal' || pushKey === 'whirl'));
    const showRocks = (charging && (key === 'terra' || key === 'slam' || key === 'meteor')) || (push > 0 && (pushKey === 'terra' || pushKey === 'slam' || pushKey === 'meteor'));
    leaves.forEach((l, i) => {
      l.visible = showLeaves;
      if (!showLeaves) return;
      const a = t * (3.2 + e * 3) + i / leaves.length * Math.PI * 2;
      const r = 0.20 + 0.13 * e + Math.sin(t * 2 + i) * 0.03;
      l.position.set(Math.cos(a) * r + offX, -0.22 + Math.sin(a * 1.7) * 0.10 + offY, -0.95 + Math.sin(a) * 0.08);
      l.rotation.set(t * 4 + i, a, t * 3);
    });
    rocks.forEach((r, i) => {
      r.visible = showRocks;
      if (!showRocks) return;
      const a = i / rocks.length * Math.PI * 2 + t * 0.9;
      const rise = ease(clamp(lv * 1.4 - i * 0.05, 0, 1));
      r.position.set(Math.cos(a) * (0.24 + 0.08 * e) + offX, -0.38 + rise * 0.30 + Math.sin(t * 2.4 + i * 1.7) * 0.015, -0.95 + Math.sin(a) * 0.07);
      r.rotation.set(t * 0.7 + i, t * 0.5, i);
    });
  }

  function dispose() {
    camera.remove(root);
    for (const g of Object.values(geo)) g.dispose();
    for (const m of mats) m.dispose();
  }
  return { update, burst, dispose, group: root, debug: () => ({ ...dbg, lastKey }) };
}
