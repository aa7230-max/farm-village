/* ⚔️ 1:1 마법 배틀 — 이펙트 v2 (소드 월드 스킬 연출을 직업별로 다시 짠 판)
   ────────────────────────────────────────────────────────────────────────
   · 마법사: 화염구(불꼬리)·낙뢰(갈라지는 번개)·유성(불타는 바위)
   · 궁수: 화살(꼬리 빛)·화살비(하늘에서 쏟아짐)·바람 관통(나선 바람 띠)
   · 전사: 검기(초승달 칼날)·회오리 베기(도는 칼날 고리)·대지 강타(균열·충격파·흙먼지)
   · 공통: 🌀 블랙홀(검은 핵 + 빛나는 원반 + 빨려드는 입자 + 마지막 폭발)
   · 경량화: 기하·재질을 한 번만 만들어 공유하고, 빛 입자는 풀(pool)로 재사용해요.
     품질(quality) 0=폰 경량 / 1=보통 — 입자 수·동적 조명을 줄여요. 동시에 켜지는 점광원은 최대 3개.
   three는 팜월드가 이미 불러 둔 전역 THREE(r128)를 써요. */

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);

let glowTex = null;
function getGlow(THREE) {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,.75)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

export function createVfx(THREE, scene, opts = {}) {
  const glow = getGlow(THREE);
  const onShake = opts.onShake || (() => { });
  let Q = opts.quality ?? 1;               // 0 = 경량, 1 = 보통
  const fx = [];
  const owned = [];                         // dispose 대상(공유 기하·재질)
  const add = (o) => { owned.push(o); return o; };

  /* ── 공유 기하·재질 ── */
  const G = {
    sphere: add(new THREE.SphereGeometry(1, 14, 10)),
    ico: add(new THREE.IcosahedronGeometry(1, 0)),
    ring: add(new THREE.RingGeometry(0.75, 1, 40)),
    thinRing: add(new THREE.RingGeometry(0.9, 1, 48)),
    disc: add(new THREE.RingGeometry(0.35, 1, 48, 2)),
    cyl: add(new THREE.CylinderGeometry(1, 1, 1, 5, 1)),
    cone: add(new THREE.ConeGeometry(1, 1, 6)),
    box: add(new THREE.BoxGeometry(1, 1, 1)),
    // 초승달 칼날: 반쪽 고리
    crescent: add(new THREE.RingGeometry(1.3, 2.0, 24, 1, -Math.PI * 0.42, Math.PI * 0.84)),
    blade: add(new THREE.RingGeometry(2.6, 3.4, 24, 1, 0, Math.PI * 0.7)),
  };
  const addMat = (o) => add(new THREE.MeshBasicMaterial(Object.assign({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }, o)));
  const chunkMat = add(new THREE.MeshLambertMaterial({ color: 0xb8a892 }));

  /* ── 동적 조명 상한 (폰은 1개) ── */
  let lights = 0;
  function flashLight(pos, color, peak, dist, dur) {
    if (lights >= (Q ? 3 : 1)) return;
    lights++;
    const l = new THREE.PointLight(color, peak, dist, 2);
    l.position.copy(pos);
    scene.add(l);
    fx.push({ kind: 'light', m: l, t: 0, dur, peak });
  }

  /* ── 빛 입자 풀 (스프라이트 1종을 재사용) ── */
  const pool = [];
  const live = [];
  function spark(pos, color, o = {}) {
    if (live.length > (Q ? 420 : 160)) return null;
    let p = pool.pop();
    if (!p) {
      p = {
        m: new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })),
        v: new THREE.Vector3(),
      };
      scene.add(p.m);
    }
    p.m.visible = true;
    p.m.position.copy(pos);
    p.m.material.color.setHex(color);
    p.m.material.opacity = o.a ?? 1;
    p.a0 = o.a ?? 1;
    p.s0 = o.s ?? 0.6;
    p.m.scale.setScalar(p.s0);
    p.v.set(o.vx || 0, o.vy || 0, o.vz || 0);
    p.g = o.g ?? 9.5;
    p.t = 0; p.max = o.life ?? 0.7;
    p.shrink = o.shrink ?? 0.6;
    p.bounce = o.bounce ?? true;
    p.attract = o.attract || null;            // 블랙홀로 빨려드는 입자
    live.push(p);
    return p;
  }
  function burst(pos, color, n = 16, power = 1) {
    n = Math.round(n * (Q ? 1 : 0.5));
    for (let i = 0; i < n; i++) {
      const a = rnd(0, TAU), e = rnd(-0.35, 1.05), sp = rnd(2.2, 7.5) * power;
      spark(pos, color, { vx: Math.cos(a) * Math.cos(e) * sp, vy: Math.sin(e) * sp + 1.6, vz: Math.sin(a) * Math.cos(e) * sp, life: rnd(0.45, 0.95), s: rnd(0.35, 0.9) });
    }
  }
  function stepSparks(dt) {
    for (let i = live.length - 1; i >= 0; i--) {
      const p = live[i];
      p.t += dt;
      const k = Math.min(1, p.t / p.max);
      if (p.attract) {
        const c = p.attract;
        const dx = c.x - p.m.position.x, dy = c.y - p.m.position.y, dz = c.z - p.m.position.z;
        const d = Math.hypot(dx, dy, dz) || 1;
        const f = 30 / Math.max(0.6, d);
        p.v.x += (dx / d) * f * dt + (-dz / d) * 8 * dt;
        p.v.y += (dy / d) * f * dt;
        p.v.z += (dz / d) * f * dt + (dx / d) * 8 * dt;
        p.v.multiplyScalar(1 - Math.min(0.9, dt * 2));
        if (d < 0.5) p.t = p.max;
      } else p.v.y -= p.g * dt;
      p.m.position.addScaledVector(p.v, dt);
      if (p.bounce && p.m.position.y < 0.05) { p.m.position.y = 0.05; p.v.y *= -0.35; p.v.x *= 0.7; p.v.z *= 0.7; }
      p.m.material.opacity = p.a0 * (1 - k);
      p.m.scale.setScalar(Math.max(0.01, p.s0 * (1 - k * p.shrink)));
      if (k >= 1) { p.m.visible = false; pool.push(p); live[i] = live[live.length - 1]; live.pop(); }
    }
  }

  /* ── 일반 메시 이펙트 (공유 기하 + 이펙트마다 재질 하나) ── */
  function meshFx(geo, matOpts, pos, o = {}) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial(Object.assign({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }, matOpts)));
    m.position.copy(pos);
    if (o.flat) m.rotation.x = -Math.PI / 2;
    if (o.scale) m.scale.setScalar(o.scale);
    scene.add(m);
    const e = { kind: 'mesh', m, t: 0, dur: o.dur || 0.5, a0: matOpts.opacity ?? 0.9, grow: o.grow || 0, s0: o.scale || 1, spin: o.spin || 0, tick: o.tick || null };
    fx.push(e);
    return e;
  }
  function ring(pos, color, maxR = 3, dur = 0.5) {
    return meshFx(G.ring, { color, opacity: 0.9 }, pos.clone().setY(0.08), { flat: true, scale: 0.75, grow: maxR - 0.75, dur });
  }
  function castRing(pos, color) {
    meshFx(G.thinRing, { color, opacity: 0.85 }, pos.clone().setY(0.06), { flat: true, scale: 0.9, grow: 2.2, dur: 0.55, spin: 3 });
    if (Q) meshFx(G.disc, { color, opacity: 0.35 }, pos.clone().setY(0.05), { flat: true, scale: 1.2, grow: 0.8, dur: 0.45, spin: -2 });
  }
  function explosion(pos, color = 0xffb066, power = 1) {
    flashLight(pos.clone().add(new THREE.Vector3(0, 0.8, 0)), color, 9 * power, 18 * power, 0.32);
    burst(pos, color, Math.round(16 * power), power);
    burst(pos, 0xffffff, Math.round(7 * power), power * 0.8);
    meshFx(G.sphere, { color, opacity: 0.55 }, pos, { scale: 0.4 * power, grow: 2.2 * power, dur: 0.28 });
    ring(pos, color, 2.4 + 2.4 * power, 0.5);
    onShake(0.35 + 0.45 * power);
  }

  /* ── 결계 ── */
  let ward = null;
  function makeWard(radius = 1.35) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 22, 14),
      new THREE.MeshBasicMaterial({ color: 0x7fd0ff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    );
    const wire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(radius * 1.03, 1),
      new THREE.MeshBasicMaterial({ color: 0xa8ecff, wireframe: true, transparent: true, opacity: 0.2, depthWrite: false }),
    );
    m.add(wire);
    m.visible = false;
    scene.add(m);
    ward = { m, wire, on: 0, hit: 0, radius };
    return ward;
  }
  function setWard(on) { if (ward) ward.target = on ? 1 : 0; }
  function wardPulse(color = 0xbfeaff) {
    if (!ward) return;
    ward.hit = 1;
    ward.wire.material.color.setHex(color);
    ring(ward.m.position.clone(), color, 2.2, 0.4);
  }

  /* ══════════════ 탄 계열 ══════════════ */
  /** 일반 유도 탄: 화염구·화살·관통 화살·블랙홀 씨앗 */
  function projectile(skill, from, target, onArrive, o = {}) {
    const style = o.style || (skill.kind === 'pierce' ? 'pierce' : skill.kind === 'volley' ? 'arrow' : 'orb');
    const core = new THREE.Group();
    core.position.copy(from);
    const mats = [];
    if (style === 'arrow' || style === 'pierce') {
      const shaft = new THREE.Mesh(G.cyl, new THREE.MeshBasicMaterial({ color: style === 'pierce' ? 0xe8fff4 : 0xdcc4a0 }));
      shaft.scale.set(0.045, style === 'pierce' ? 1.6 : 1.1, 0.045); shaft.rotation.x = Math.PI / 2;
      const head = new THREE.Mesh(G.cone, new THREE.MeshBasicMaterial({ color: style === 'pierce' ? skill.glow : 0xe8eef6 }));
      head.scale.set(0.12, 0.3, 0.12); head.rotation.x = Math.PI / 2; head.position.z = style === 'pierce' ? 0.9 : 0.65;
      core.add(shaft, head); mats.push(shaft.material, head.material);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: skill.glow, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.setScalar(style === 'pierce' ? 1.8 : 0.9);
      core.add(halo); mats.push(halo.material);
    } else {
      const ball = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ color: skill.col }));
      ball.scale.setScalar(skill.size * 0.8);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: skill.glow, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.setScalar(skill.size * 2.4);
      core.add(ball, halo); mats.push(ball.material, halo.material);
      if (skill.kind === 'blackhole') { ball.material.color.setHex(0x0a0614); halo.material.color.setHex(skill.col); }
    }
    scene.add(core);
    const v = new THREE.Vector3(), dir = new THREE.Vector3();
    const L = { core, dead: false, t: 0, to: target, speed: o.speed || skill.speed || 30, last: from.clone() };
    L.update = (dt) => {
      if (L.dead) return false;
      L.t += dt;
      dir.copy(L.to).sub(core.position);
      const d = dir.length();
      if (d < 0.7) { L.dead = true; onArrive(core.position.clone()); return false; }
      dir.normalize();
      core.lookAt(core.position.clone().add(dir));
      v.copy(dir).multiplyScalar(L.speed * dt);
      if (v.length() > d) v.setLength(d);
      L.last.copy(core.position);
      core.position.add(v);
      if (o.onStep) o.onStep(core.position, dir, dt);
      // 꼬리: 풀 입자
      const tailN = Q ? 2 : 1;
      for (let i = 0; i < tailN; i++) {
        if (style === 'orb') spark(core.position, skill.glow, { life: 0.28, s: skill.size * rnd(1.4, 2.4), g: -1.5, a: 0.75, bounce: false });
        else if (style === 'pierce') spark(core.position.clone().add(new THREE.Vector3(rnd(-0.3, 0.3), rnd(-0.3, 0.3), rnd(-0.3, 0.3))), skill.glow, { life: 0.4, s: rnd(0.4, 0.9), g: 0, a: 0.8, bounce: false });
        else if (Math.random() < 0.6) spark(core.position, skill.glow, { life: 0.18, s: 0.35, g: 0, a: 0.7, bounce: false });
      }
      if (L.t > 3.4) { L.dead = true; return false; }
      return true;
    };
    L.kill = () => { L.dead = true; };
    L.dispose = () => { scene.remove(core); mats.forEach((m) => m.dispose()); };
    return L;
  }

  /** 낙뢰: 갈라지는 빛줄기(가지 포함) */
  function bolt(pos, color = 0xe8f4ff) {
    const grp = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const zig = (from, to, seg, w) => {
      let prev = from.clone();
      for (let i = 1; i <= seg; i++) {
        const k = i / seg;
        const p = new THREE.Vector3().lerpVectors(from, to, k);
        if (i < seg) { p.x += rnd(-0.7, 0.7) * (1 - k * 0.5); p.z += rnd(-0.7, 0.7) * (1 - k * 0.5); }
        const len = p.distanceTo(prev);
        const m = new THREE.Mesh(G.cyl, mat);
        m.scale.set(w, len, w);
        m.position.copy(prev).add(p).multiplyScalar(0.5);
        m.lookAt(p); m.rotateX(Math.PI / 2);
        grp.add(m);
        if (Q && i === 3 && Math.random() < 0.8) zig(p, p.clone().add(new THREE.Vector3(rnd(-3, 3), -rnd(3, 6), rnd(-3, 3))), 3, w * 0.55);
        prev = p;
      }
    };
    zig(pos.clone().setY(pos.y + 22), pos, 7, 0.09);
    scene.add(grp);
    fx.push({ kind: 'bolt', m: grp, mat, t: 0, dur: 0.28 });
    flashLight(pos.clone().add(new THREE.Vector3(0, 2, 0)), color, 16, 26, 0.3);
    explosion(pos, color, 0.9);
    meshFx(G.thinRing, { color, opacity: 0.9 }, pos.clone().setY(0.1), { flat: true, scale: 0.5, grow: 4.5, dur: 0.35 });
  }

  /** 유성: 비스듬히 떨어지는 불바위 + 굵은 불꼬리 */
  function meteor(skill, target, onArrive) {
    const start = target.clone().add(new THREE.Vector3(-11, 28, -8));
    const rock = new THREE.Mesh(G.ico, new THREE.MeshLambertMaterial({ color: 0x6a3a22, emissive: 0x5a1a00 }));
    rock.scale.setScalar(skill.size);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: skill.glow, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(skill.size * 2.8 / skill.size);
    rock.add(halo);
    rock.position.copy(start);
    scene.add(rock);
    // 떨어질 자리 경고 원
    const warn = meshFx(G.ring, { color: 0xff7a3a, opacity: 0.7 }, target.clone().setY(0.1), { flat: true, scale: skill.splash, dur: 1.0, spin: 2 });
    const L = { t: 0, dur: 0.95 };
    L.update = (dt) => {
      L.t += dt;
      const k = Math.min(1, L.t / L.dur);
      rock.position.lerpVectors(start, target, k * k);
      rock.rotation.x += dt * 4; rock.rotation.z += dt * 3;
      spark(rock.position, skill.glow, { life: 0.4, s: rnd(1.2, 2.2), g: -2, a: 0.8, bounce: false });
      if (Q) spark(rock.position, 0x553322, { life: 0.8, s: rnd(1, 1.8), g: -1, a: 0.4, bounce: false, shrink: -0.5 });
      if (k >= 1) {
        scene.remove(rock); rock.material.dispose(); halo.material.dispose();
        warn.t = warn.dur;
        onArrive(target.clone());
        return false;
      }
      return true;
    };
    L.kill = () => { L.t = L.dur; };
    L.dispose = () => { scene.remove(rock); };
    return L;
  }

  /** 화살비: 지점 위에서 화살이 쏟아져요 */
  function arrowRain(center, radius, color, dur = 1.2) {
    meshFx(G.ring, { color, opacity: 0.55 }, center.clone().setY(0.1), { flat: true, scale: radius, dur, spin: 1 });
    const n = Q ? 26 : 12;
    for (let i = 0; i < n; i++) {
      const delay = (i / n) * dur * 0.85;
      const a = rnd(0, TAU), r = Math.sqrt(Math.random()) * radius;
      const x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r;
      fx.push({ kind: 'delay', t: 0, dur: delay, fire: () => {
        const p = spark(new THREE.Vector3(x - 1.2, 14, z - 0.6), 0xfff4d6, { vx: 2.2, vy: -34, vz: 1.1, g: 0, life: 0.42, s: 0.5, a: 1, bounce: false, shrink: 0 });
        if (p) p.m.scale.set(0.18, 1.4, 1);
        fx.push({ kind: 'delay', t: 0, dur: 0.4, fire: () => burst(new THREE.Vector3(x, 0.1, z), color, 3, 0.4) });
      } });
    }
  }

  /** 초승달 검기 (앞으로 날아가는 칼날) */
  function slashWave(from, dir, skill, onStep, onEnd) {
    const m = new THREE.Mesh(G.crescent, new THREE.MeshBasicMaterial({ color: skill.col, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    const m2 = new THREE.Mesh(G.crescent, new THREE.MeshBasicMaterial({ color: skill.glow, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m2.scale.setScalar(1.25);
    const g = new THREE.Group(); g.add(m, m2);
    g.position.copy(from).setY(1.1);
    g.rotation.y = Math.atan2(dir.x, dir.z);
    m.rotation.x = m2.rotation.x = -Math.PI / 2 + 0.25;
    m.rotation.z = m2.rotation.z = Math.PI / 2;
    scene.add(g);
    const L = { t: 0, dur: (skill.range || 30) / (skill.speed || 26) };
    L.update = (dt) => {
      L.t += dt;
      g.position.addScaledVector(dir, (skill.speed || 26) * dt);
      const k = L.t / L.dur;
      g.scale.setScalar(1 + k * 0.9);
      m.material.opacity = 0.95 * (1 - k * 0.7); m2.material.opacity = 0.5 * (1 - k);
      if (Math.random() < (Q ? 0.9 : 0.4)) spark(g.position.clone().add(new THREE.Vector3(rnd(-1.5, 1.5), rnd(-0.3, 0.3), 0)), skill.glow, { life: 0.3, s: 0.5, g: 0, a: 0.7, bounce: false });
      if (onStep && onStep(g.position, dt) === false) L.t = L.dur;
      if (L.t >= L.dur) { onEnd && onEnd(g.position.clone()); L.dispose(); return false; }
      return true;
    };
    L.kill = () => { L.t = L.dur; };
    L.dispose = () => { if (g.parent) { scene.remove(g); m.material.dispose(); m2.material.dispose(); } };
    return L;
  }

  /** 회오리 베기: 내 주위를 도는 칼날 고리 */
  function whirl(center, radius, skill, dur = 0.7) {
    for (let i = 0; i < 3; i++) {
      const e = meshFx(G.blade, { color: i ? skill.glow : skill.col, opacity: i ? 0.5 : 0.9 }, center.clone().setY(0.7 + i * 0.45), { flat: true, scale: radius / 3.2 * (1 - i * 0.12), grow: 0.25, dur, spin: 14 - i * 3 });
      e.m.rotation.z = i * 2;
    }
    const n = Q ? 30 : 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      spark(center.clone().add(new THREE.Vector3(Math.cos(a) * radius * 0.9, rnd(0.3, 1.6), Math.sin(a) * radius * 0.9)), skill.glow, { vx: -Math.sin(a) * 9, vy: rnd(1, 3), vz: Math.cos(a) * 9, g: 3, life: 0.5, s: 0.55 });
    }
    flashLight(center.clone().setY(1.5), skill.glow, 6, 12, 0.3);
    onShake(0.4);
  }

  /** 대지 강타: 균열 + 충격파 + 흙먼지 */
  function slam(center, radius, skill) {
    flashLight(center.clone().setY(1), skill.glow, 12, 20, 0.35);
    meshFx(G.ring, { color: skill.glow, opacity: 0.95 }, center.clone().setY(0.12), { flat: true, scale: 0.8, grow: radius * 1.3, dur: 0.5 });
    meshFx(G.thinRing, { color: 0xffffff, opacity: 0.8 }, center.clone().setY(0.14), { flat: true, scale: 0.5, grow: radius * 0.9, dur: 0.35 });
    // 균열: 바닥에 납작한 검은 막대들
    const crackMat = new THREE.MeshBasicMaterial({ color: 0x2a1c12, transparent: true, opacity: 0.8, depthWrite: false });
    const cracks = new THREE.Group();
    const n = Q ? 9 : 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rnd(-0.2, 0.2), len = rnd(radius * 0.6, radius * 1.1);
      const c = new THREE.Mesh(G.box, crackMat);
      c.scale.set(0.16, 0.02, len);
      c.position.set(Math.cos(a) * len / 2, 0.04, Math.sin(a) * len / 2);
      c.rotation.y = -a + Math.PI / 2;
      cracks.add(c);
    }
    cracks.position.copy(center).setY(0);
    scene.add(cracks);
    fx.push({ kind: 'cracks', m: cracks, mat: crackMat, t: 0, dur: 1.6 });
    // 흙덩이
    const m = Q ? 12 : 6;
    for (let i = 0; i < m; i++) {
      const a = rnd(0, TAU), s = rnd(0.2, 0.5);
      const ch = new THREE.Mesh(G.box, chunkMat);
      ch.scale.set(s, s * 0.7, s);
      ch.position.copy(center).add(new THREE.Vector3(Math.cos(a) * rnd(0.5, radius * 0.6), 0.2, Math.sin(a) * rnd(0.5, radius * 0.6)));
      scene.add(ch);
      fx.push({ kind: 'chunk', m: ch, v: new THREE.Vector3(Math.cos(a) * rnd(1, 4), rnd(5, 10), Math.sin(a) * rnd(1, 4)), t: 0, dur: rnd(0.9, 1.4), s });
    }
    burst(center, 0xd9b98c, 20, 1.2);
    onShake(1.1);
  }

  /** 블랙홀: 검은 핵 + 빛 원반(강착원반) + 빨려드는 입자. 끝나면 boom() */
  function blackhole(center, skill, hold, onTick, onBoom) {
    const grp = new THREE.Group();
    grp.position.copy(center);
    const core = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ color: 0x050208 }));
    core.scale.setScalar(0.2);
    const rim = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0x14041f, transparent: true, opacity: 0.85, depthWrite: false }));
    rim.scale.setScalar(0.5);
    const disc = new THREE.Mesh(G.disc, new THREE.MeshBasicMaterial({ color: 0x4a1a86, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    disc.rotation.x = -Math.PI / 2 + 0.35;
    const disc2 = new THREE.Mesh(G.thinRing, new THREE.MeshBasicMaterial({ color: skill.col, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    disc2.rotation.x = -Math.PI / 2 - 0.2;
    grp.add(rim, disc, disc2, core);
    scene.add(grp);
    // 바닥 소용돌이 표식
    const floor = meshFx(G.disc, { color: skill.glow, opacity: 0.45 }, center.clone().setY(0.08), { flat: true, scale: skill.splash, dur: hold + 0.2, spin: 4 });
    floor.m.material.blending = THREE.NormalBlending;
    floor.m.material.color.setHex(0x2a0a4a);
    const attract = center.clone();
    const L = { t: 0, boomed: false };
    L.update = (dt) => {
      L.t += dt;
      const k = Math.min(1, L.t / hold);
      const grow = Math.min(1, L.t / 0.35);
      core.scale.setScalar(0.2 + 1.1 * grow * (1 + 0.08 * Math.sin(L.t * 30)));
      rim.scale.setScalar((1.2 + 2.6 * grow) * (1 + 0.15 * k));
      disc.scale.setScalar(1.3 + 2.4 * grow); disc2.scale.setScalar(1.4 + 2.5 * grow);
      disc.rotation.z += dt * (6 + k * 10); disc2.rotation.z -= dt * (4 + k * 8);
      // 바깥에서 빨려드는 입자
      const n = Q ? 4 : 2;
      for (let i = 0; i < n; i++) {
        const a = rnd(0, TAU), r = rnd(skill.splash * 0.6, skill.splash * 1.1);
        spark(center.clone().add(new THREE.Vector3(Math.cos(a) * r, rnd(-0.8, 2.2), Math.sin(a) * r)), Math.random() < 0.5 ? skill.col : 0xffffff, { life: 1.0, s: rnd(0.25, 0.55), a: 0.9, attract, bounce: false, shrink: 0.3 });
      }
      if (onTick) onTick(dt, k);
      if (L.t >= hold && !L.boomed) {
        L.boomed = true;
        L.dispose();
        flashLight(center.clone(), skill.col, 20, 30, 0.45);
        meshFx(G.sphere, { color: skill.col, opacity: 0.7 }, center, { scale: 0.6, grow: skill.splash * 0.9, dur: 0.35 });
        meshFx(G.ring, { color: 0xffffff, opacity: 0.95 }, center.clone().setY(0.15), { flat: true, scale: 0.8, grow: skill.splash * 1.6, dur: 0.55 });
        meshFx(G.thinRing, { color: skill.col, opacity: 0.9 }, center.clone(), { scale: 0.8, grow: skill.splash * 1.4, dur: 0.5 });
        burst(center, skill.col, 34, 1.8);
        burst(center, 0xffffff, 14, 1.4);
        onShake(1.4);
        if (onBoom) onBoom(center.clone());
        return false;
      }
      return true;
    };
    L.kill = () => { L.t = hold; };
    L.dispose = () => {
      if (!grp.parent) return;
      scene.remove(grp);
      [core, rim, disc, disc2].forEach((o) => o.material.dispose());
    };
    return L;
  }

  /** 건물 파편 먼지 (블록이 실제로 날아가니 여기선 먼지·불티만) */
  function debris(pos, color = 0xb8a892, n = 22) {
    burst(pos, color, Math.round(n * 0.7), 1.3);
    if (Q) for (let i = 0; i < 8; i++) spark(pos.clone().add(new THREE.Vector3(rnd(-2, 2), rnd(0, 2), rnd(-2, 2))), 0x9a8a78, { vy: rnd(0.5, 2), g: -0.5, life: 1.4, s: rnd(1.5, 3), a: 0.35, shrink: -0.8, bounce: false });
    ring(pos, 0xffe0a8, 5.5, 0.7);
    onShake(1);
  }

  /* ── 매 프레임 ── */
  function update(dt) {
    stepSparks(dt);
    for (let i = fx.length - 1; i >= 0; i--) {
      const e = fx[i];
      e.t += dt;
      const k = Math.min(1, e.t / e.dur);
      let done = k >= 1;
      if (e.kind === 'mesh') {
        e.m.scale.setScalar(e.s0 + e.grow * (1 - (1 - k) * (1 - k)));
        e.m.material.opacity = e.a0 * (1 - k);
        if (e.spin) e.m.rotation.z += e.spin * dt;
        if (done) { scene.remove(e.m); e.m.material.dispose(); }
      } else if (e.kind === 'light') {
        e.m.intensity = e.peak * (1 - k) * (1 - k);
        if (done) { scene.remove(e.m); lights--; }
      } else if (e.kind === 'bolt') {
        e.mat.opacity = 0.9 * (1 - k) * (1 - k);
        if (done) { scene.remove(e.m); e.mat.dispose(); }
      } else if (e.kind === 'cracks') {
        e.mat.opacity = 0.8 * (1 - Math.max(0, k - 0.5) * 2);
        if (done) { scene.remove(e.m); e.mat.dispose(); }
      } else if (e.kind === 'chunk') {
        e.v.y -= 18 * dt;
        e.m.position.addScaledVector(e.v, dt);
        e.m.rotation.x += dt * 6; e.m.rotation.y += dt * 4;
        if (e.m.position.y < 0.12) { e.m.position.y = 0.12; e.v.y *= -0.3; e.v.x *= 0.6; e.v.z *= 0.6; }
        const sc = e.s * Math.max(0.01, 1 - Math.max(0, k - 0.6) / 0.4);
        e.m.scale.set(sc, sc * 0.7, sc);
        if (done) scene.remove(e.m);
      } else if (e.kind === 'delay') {
        if (done) { try { e.fire(); } catch (err) { } }
      }
      if (done) { fx[i] = fx[fx.length - 1]; fx.pop(); }
    }
    if (ward) {
      const target = ward.target || 0;
      ward.on += (target - ward.on) * Math.min(1, dt * 12);
      ward.m.visible = ward.on > 0.02;
      if (ward.m.visible) {
        ward.m.material.opacity = 0.15 * ward.on + 0.2 * ward.hit;
        ward.m.scale.setScalar(1 + 0.05 * Math.sin(performance.now() / 260) + ward.hit * 0.08);
        ward.wire.rotation.y += dt * 0.6;
        ward.wire.material.opacity = 0.18 * ward.on + 0.4 * ward.hit;
      }
      ward.hit = Math.max(0, ward.hit - dt * 3.2);
    }
  }

  function clear() {
    for (const e of fx) {
      if (e.kind === 'delay') continue;
      if (e.m) scene.remove(e.m);
      if (e.kind === 'light') lights--;
      if (e.kind === 'mesh') e.m.material.dispose();
      if (e.mat) e.mat.dispose();
    }
    fx.length = 0;
    lights = Math.max(0, lights);
    for (const p of live) { p.m.visible = false; pool.push(p); }
    live.length = 0;
  }

  function dispose() {
    clear();
    for (const p of pool) { scene.remove(p.m); p.m.material.dispose(); }
    pool.length = 0;
    owned.forEach((o) => o.dispose && o.dispose());
    if (ward) { ward.m.geometry.dispose(); ward.m.material.dispose(); ward.wire.geometry.dispose(); ward.wire.material.dispose(); }
  }

  return {
    projectile, bolt, meteor, arrowRain, slashWave, whirl, slam, blackhole,
    explosion, castRing, debris, burst, ring, spark, makeWard, setWard, wardPulse, update, clear, dispose,
    setQuality(q) { Q = q; }, get quality() { return Q; },
    stats: () => ({ fx: fx.length, sparks: live.length, lights }),
    get ward() { return ward; },
  };
}
