/* ⚔️ 1:1 마법 배틀 — 이펙트 v2 (소드 월드 스킬 연출을 직업별로 다시 짠 판)
   ────────────────────────────────────────────────────────────────────────
   · 마법사: 화염구(불꼬리)·낙뢰(갈라지는 번개)·유성(불타는 바위)
   · 궁수: 화살(꼬리 빛)·화살비(하늘에서 쏟아짐)·바람 관통(나선 바람 띠)
   · 전사: 검기(초승달 칼날)·회오리 베기(도는 칼날 고리)·대지 강타(균열·충격파·흙먼지)
   · 공통: 🌀 블랙홀(검은 핵 + 빛나는 원반 + 빨려드는 입자 + 마지막 폭발)
   · 경량화: 기하·재질을 한 번만 만들어 공유하고, 빛 입자는 풀(pool)로 재사용해요.
     품질(quality) 0=폰 경량 / 1=보통 — 입자 수·동적 조명을 줄여요. 동시에 켜지는 점광원은 최대 3개.
   three는 팜월드가 이미 불러 둔 전역 THREE(r128)를 써요. */

import { paletteTone, FX_PALETTE, skinForSkill } from './harmony.js?v=2026.12.19.85';
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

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

/* 🔥 소드 월드의 '빛 고리' 결을 가볍게 옮긴 텍스처 — 블랙홀 광자 고리(사건의 지평선 테두리) */
let ringTex = null;
function getRingTex(THREE) {
  if (ringTex) return ringTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const cx = 64;
  // 바깥으로 번지는 옅은 빛
  let grd = g.createRadialGradient(cx, cx, 24, cx, cx, 64);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.62, 'rgba(255,255,255,0.06)');
  grd.addColorStop(0.86, 'rgba(255,255,255,0.30)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  // 사건의 지평선을 감싸는 밝은 테 (얇고 선명하게)
  grd = g.createRadialGradient(cx, cx, 39, cx, cx, 55);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.34, 'rgba(233,214,255,0.55)');
  grd.addColorStop(0.5, 'rgba(255,255,255,1)');
  grd.addColorStop(0.66, 'rgba(190,160,255,0.6)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  ringTex = new THREE.CanvasTexture(c);
  return ringTex;
}

/* 🌀 강착원반 텍스처 — 나선 팔이 도는 원반. 링 지오메트리 UV가 사각으로 펴져서 그대로 맞아요 */
let diskTex = null;
function getDiskTex(THREE) {
  if (diskTex) return diskTex;
  const N = 192;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  const img = g.createImageData(N, N);
  const d = img.data;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1;
      const r = Math.hypot(u, v);
      const a = Math.atan2(v, u);
      const i = (y * N + x) * 4;
      if (r < 0.22 || r > 1) { d[i + 3] = 0; continue; }
      const t = (r - 0.22) / 0.78;
      // 원반 밝기(안쪽이 뜨겁고 바깥으로 부드럽게) — 얇은 나선 팔이 세 번 감겨요
      const arm = 0.55 + 0.45 * Math.sin(a * 3 + Math.log(r + 0.05) * 7.2);
      const edge = Math.min(1, (1 - t) * 2.6) * Math.min(1, t * 6.0 + 0.15);
      const heat = Math.pow(1 - t, 2.2);
      const k = edge * (0.32 + 0.68 * arm);
      // 안쪽은 하얗게 달아오르고 바깥은 보랏빛으로 식어요
      const R = 255 * Math.min(1, 0.44 + heat * 0.48 + k * 0.12);
      const Gc = 255 * Math.min(1, 0.12 + heat * 0.40 + k * 0.07);
      const B = 255 * Math.min(1, 0.34 + heat * 0.22 + k * 0.20);
      d[i] = R; d[i + 1] = Gc; d[i + 2] = B;
      d[i + 3] = 255 * Math.min(1, k * 0.9);
    }
  }
  g.putImageData(img, 0, 0);
  diskTex = new THREE.CanvasTexture(c);
  diskTex.minFilter = THREE.LinearFilter;
  return diskTex;
}

export function createVfx(THREE, scene, opts = {}) {
  /* 🎨 맵 조화: 잉크는 순수 검정 대신 맵 안개색을 섞은 먹색으로 */
  const inkCol = () => {
    const f = scene.fog ? scene.fog.color : null;
    if (!f) return 0x2b1d12;
    const mix = (a, b, t) => Math.round(a + (b - a) * t);
    return (mix(0x2b, f.r * 255, 0.22) << 16) | (mix(0x1d, f.g * 255, 0.22) << 8) | mix(0x12, f.b * 255, 0.22);
  };
  const glow = getGlow(THREE);
  /* 🎨 팔레트 통일: 이펙트 색을 현재 맵 안개색에 맞춰 눌러요 (노을이면 따뜻하게, 밤이면 푸르게) */
  const pal = (c) => paletteTone(c, scene.fog ? scene.fog.color.getHex() : 0xcfe9f5);
  const onShake = opts.onShake || (() => { });
  let Q = opts.quality ?? 1;
  /* 🤫 조용한 조절(화면 효과 밀도): quiet 입자·섬광·메시 이펙트 상한을 낮춰 시끄럽지 않게 */
  let calm = 'normal'; try { const v = localStorage.getItem('mb-calm'); if (['quiet','normal','flashy'].includes(v)) calm = v; } catch (e) {}
  let lineMode = false; try { lineMode = localStorage.getItem('farm-char-style') !== 'sward'; } catch (e) {}
  const calmMul = () => (calm === 'quiet' ? 0.4 : calm === 'flashy' ? 1.1 : 0.85) * (lineMode ? 1.15 : 1);   // v63 파티클 정리 — 깔끔하게   // ✏️ 라인 모드: 캐릭터가 가벼운 만큼 입자·섬광을 더 화려하게(상한은 calmMul로 함께 관리)
  /* 🌑 노출 캡(v49): 가산 블렌딩 이펙트가 겹치면 화면 전체가 하얗게 날아가 캐릭터·맵이 안 보여요.
     밝기 배율을 조용히/보통/화려하게와 접근성 '번쩍임 끄기'에 연동해 모든 섬광·라이트·입자에 상한을 걸어요. */
  let _flashOffCache = { t: 0, v: false };
  const flashOff = () => {
    const now = performance.now();
    if (now - _flashOffCache.t < 1000) return _flashOffCache.v;
    let v = false;
    try { v = document.body.classList.contains('pot-noflash') || !!JSON.parse(localStorage.getItem('pot-access-v1') || '{}').flashOff; } catch (e) {}
    _flashOffCache = { t: now, v };
    return v;
  };
  const fxAlpha = () => (flashOff() ? 0.35 : calm === 'quiet' ? 0.6 : calm === 'flashy' ? 1 : 0.92); // v74 뚜렷하게   // v63 밝기 하향 — 정신없지 않게   // 가산 이펙트 알파 배율 상한
  const lightCap = () => (flashOff() ? 1.8 : calm === 'quiet' ? 2.6 : calm === 'flashy' ? 5.5 : 3.8);   // v63 점광원도 낮춤   // 점광원 세기 상한
  const Q0 = Q; let frameEma = 16, qCool = 0;   // 프레임이 느려지면 자동으로 품질을 낮춰요               // 0 = 경량, 1 = 보통, 2 = 고화질(빛·입자 더 많이)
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
    disk: add(new THREE.RingGeometry(0.3, 1, 72, 3)),
    cyl: add(new THREE.CylinderGeometry(1, 1, 1, 5, 1)),
    cone: add(new THREE.ConeGeometry(1, 1, 6)),
    box: add(new THREE.BoxGeometry(1, 1, 1)),
    // 소드 월드 블랙홀과 같은 두 고리 (반지름 1.25 / 1.7)
    torusA: add(new THREE.TorusGeometry(1.25, 0.055, 5, 40)),
    torusB: add(new THREE.TorusGeometry(1.7, 0.035, 5, 44)),
    icicle: add(new THREE.ConeGeometry(1, 1, 6, 1)),
    spike: add((() => { const g = new THREE.ConeGeometry(1, 1, 5, 1); g.translate(0, 0.5, 0); return g; })()),
    shard: add(new THREE.OctahedronGeometry(1, 0)),
    hex: add(new THREE.CircleGeometry(1, 6)),
    circle: add(new THREE.CircleGeometry(1, 36)),
    // 초승달 칼날: 반쪽 고리
    crescent: add(new THREE.RingGeometry(1.3, 2.0, 24, 1, -Math.PI * 0.42, Math.PI * 0.84)),
    blade: add(new THREE.RingGeometry(2.6, 3.4, 24, 1, 0, Math.PI * 0.7)),
    plane: add(new THREE.PlaneGeometry(2, 2)),   // 셰이더 링용 공유 평면(모델·텍스처 없음)
  };
  const addMat = (o) => add(new THREE.MeshBasicMaterial(Object.assign({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }, o)));
  const chunkMat = add(new THREE.MeshLambertMaterial({ color: 0xb8a892 }));

  /* ── 동적 조명 풀: 처음부터 장면에 넣어 둬요. 스킬 때 광원이 새로 생기면
     모든 재질 셰이더가 다시 컴파일돼 화면이 멈춘 듯해요(링크/웹에서 특히). ── */
  const lightPool = [];
  for (let i = 0; i < 3; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 18, 2);
    l.position.set(0, -50, 0);
    scene.add(l);
    lightPool.push(l);
  }
  let lights = 0;
  function flashLight(pos, color, peak, dist, dur) {
    if (lights >= Math.max(1, Math.round((Q >= 2 ? 3 : Q ? 2 : 1) * calmMul()))) return;
    const l = lightPool.find((x) => x.intensity <= 0.001 && !fx.some((e) => e.kind === 'light' && e.m === x));
    if (!l) return;
    lights++;
    const capped = Math.min(peak, lightCap());   // 🌑 노출 캡: 영역전개 14~15 같은 과한 세기도 상한 안에서
    l.color.setHex(color); l.distance = Math.min(dist, 42); l.intensity = capped;
    l.position.copy(pos);
    fx.push({ kind: 'light', m: l, t: 0, dur, peak: capped });
  }
  /* 첫 스킬 셰이더 컴파일 히치 방지: 대표 재질을 장면에 잠깐 넣고 미리 컴파일 */
  let warmed = false;
  function warmup(renderer, camera) {
    if (warmed || !renderer || !camera) return;
    warmed = true;
    try {
      const g = new THREE.Group();
      const mats = [
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
        new THREE.MeshBasicMaterial({ wireframe: true, transparent: true }),
        new THREE.MeshLambertMaterial({ emissive: 0x221100 }),
        new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
        new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false }),
      ];
      for (const m of mats) {
        const o = m.isSpriteMaterial ? new THREE.Sprite(m) : new THREE.Mesh(G.sphere, m);
        o.position.set(0, -60, 0); o.scale.setScalar(0.01);
        g.add(o);
      }
      scene.add(g);
      const done = () => { scene.remove(g); mats.forEach((m) => m.dispose()); };
      if (renderer.compileAsync) renderer.compileAsync(scene, camera).then(done, done);
      else { renderer.compile(scene, camera); done(); }
    } catch (e) { }
  }

  /* ── 빛 입자 풀 (스프라이트 1종을 재사용) ── */
  const pool = [];
  const live = [];
  function spark(pos, color, o = {}) {
    if (live.length > Math.round((Q >= 2 ? 300 : Q ? 180 : 80) * calmMul())) return null;   // 패드 상한 엄격   // 앱 렉 방지 상한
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
    p.m.material.color.setHex(pal(color));
    p.m.material.blending = o.normal ? THREE.NormalBlending : THREE.AdditiveBlending;
    p.a0 = o.normal ? (o.a ?? 1) : Math.min(o.a ?? 0.8, 0.85) * fxAlpha();   // 🌑 노출 캡
    p.m.material.opacity = p.a0;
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
    n = Math.max(1, Math.round(n * (Q >= 2 ? 1.35 : Q ? 1 : 0.5) * calmMul()));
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
    if (fx.length > Math.round((Q >= 2 ? 84 : Q ? 56 : 34) * calmMul())) return { kind:'mesh', m:{visible:false,position:pos,rotation:{},scale:{setScalar(){}},material:{opacity:0,dispose(){}}}, t:0, dur:0.01, a0:0, grow:0, s0:1, spin:0 };
    const cappedOp = Math.min(matOpts.opacity ?? 0.95, 0.96) * fxAlpha();
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial(Object.assign({ transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide }, matOpts, { opacity: cappedOp, color: pal(matOpts.color ?? 0xffffff) }))); // v74 가산=하늘에서 바램 → 일반 블렌딩 진한 색
    m.position.copy(pos);
    if (o.flat) m.rotation.x = -Math.PI / 2;
    if (o.scale) m.scale.setScalar(o.scale);
    scene.add(m);
    const e = { kind: 'mesh', m, t: 0, dur: o.dur || 0.5, a0: cappedOp, grow: o.grow || 0, s0: o.scale || 1, spin: o.spin || 0, tick: o.tick || null };
    fx.push(e);
    return e;
  }
  /** 🌫️ 연막(먼지 구름): 3.5~4.5초 동안 자리를 지키는 반투명 연기 — 안에 있으면 상대가 날 못 봐요 */
  function smoke(x, z, r = 4.6, dur = 4) {
    const g = new THREE.Group();
    const mats = [];
    const n = Q ? 10 : 6;
    for (let i = 0; i < n; i++) {
      const m = new THREE.SpriteMaterial({ map: glow, color: i % 3 ? 0xe6dfd2 : 0xfff6e8, transparent: true, opacity: 0.42, depthWrite: false });
      const sp = new THREE.Sprite(m);
      const a = Math.random() * TAU, rr = Math.random() * r * 0.72;
      sp.position.set(Math.cos(a) * rr, 0.7 + Math.random() * 2.4, Math.sin(a) * rr);
      sp.scale.setScalar(r * (0.95 + Math.random() * 0.9));
      g.add(sp); mats.push(m);
    }
    g.position.set(x, 0, z);
    scene.add(g);
    const L = { t: 0, dur, r, x, z, group: g };
    L.update = (dt) => {
      L.t += dt;
      const k = L.t / L.dur;
      const fade = k < 0.12 ? k / 0.12 : Math.max(0, 1 - (k - 0.12) / 0.88);
      for (const m of mats) m.opacity = 0.46 * fade;
      g.rotation.y += dt * 0.3;
      g.scale.setScalar(1 + k * 0.06);
      if (L.t >= L.dur) { L.dispose(); return false; }
      return true;
    };
    L.dispose = () => { if (g.parent) scene.remove(g); mats.forEach((m) => m.dispose()); mats.length = 0; };
    return L;
  }

  function ring(pos, color, maxR = 3, dur = 0.5) {
    // v73 하늘에서 링이 땅(0.08)에 깔려 안 보이던 것 수정 — 넘겨준 높이를 지킴
    return meshFx(G.ring, { color: pal(color), opacity: 0.95 }, pos.clone().setY(Math.max(0.08, pos.y || 0)), { flat: true, scale: 0.75, grow: maxR - 0.75, dur });
  }
  function castRing(pos, color) {
    const _cy = Math.max(0.06, pos.y || 0);
    meshFx(G.ring, { color: 0x14081f, opacity: 0.55 }, pos.clone().setY(_cy - 0.02), { flat: true, scale: 1.02, grow: 2.3, dur: 0.55, spin: 3 }); // v74 먹선 테두리   // v73 공중 시전 링은 캐릭터 발밑 높이에
    meshFx(G.ring, { color, opacity: 0.95 }, pos.clone().setY(_cy), { flat: true, scale: 0.9, grow: 2.2, dur: 0.55, spin: 3 });
    meshFx(G.thinRing, { color: 0xff8a2a, opacity: 0.85 }, pos.clone().setY(_cy + 0.02), { flat: true, scale: 1.35, grow: 1.5, dur: 0.62, spin: -4 });
    meshFx(G.hex, { color, opacity: 0.55 }, pos.clone().setY(_cy + 0.01), { flat: true, scale: 1.05, grow: 0.9, dur: 0.6, spin: 2 });   // v75 한 색 계열로 깔끔하게
    if (Q) meshFx(G.disc, { color, opacity: 0.35 }, pos.clone().setY(_cy), { flat: true, scale: 1.2, grow: 0.8, dur: 0.45, spin: -2 });
    if (Q >= 1) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; spark(pos.clone().add(new THREE.Vector3(Math.cos(a) * 1.5, 0.15, Math.sin(a) * 1.5)), i % 2 ? 0xff8a2a : color, { vx: -Math.sin(a) * 2.2, vz: Math.cos(a) * 2.2, vy: rnd(2.4, 3.8), g: 0, life: 0.55, s: 0.3, bounce: false }); } // 나선으로 감아 오르는 룬 불티
    if (Q >= 2) {
      meshFx(G.hex, { color, opacity: 0.55 }, pos.clone().setY(_cy + 0.03), { flat: true, scale: 1.6, grow: 0.6, dur: 0.6, spin: 1.5 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        spark(pos.clone().add(new THREE.Vector3(Math.cos(a) * 1.4, 0.15, Math.sin(a) * 1.4)), color, { vy: rnd(2, 3.4), g: 0, life: 0.5, s: 0.3, bounce: false });
      }
    }
  }
  /* ✨ 깔끔한 실루엣 연출 — 셰이더 링 + 그라데이션 스프라이트 + 얇은 궤적 + 소수 입자.
     무거운 모델·텍스처 없이 강한 대비만으로 스킬마다 다르게 보여요. mode: 0링 1육각 2소용돌이 3발톱 4돔 5번개 */
  let _lastClean = { t: -1e9, x: 0, z: 0 };
  function cleanFx(pos, color, mode = 0, scale = 1, skinKey = null) {
    const skin = skinForSkill(skinKey); if (skin) color = skin.base;
    if (fx.length > Math.round((Q >= 2 ? 84 : Q ? 56 : 34) * calmMul())) return;
    const _nowC = performance.now();
    const _stacked = _nowC - _lastClean.t < 180 && Math.hypot(pos.x - _lastClean.x, pos.z - _lastClean.z) < 9;
    _lastClean = { t: _nowC, x: pos.x, z: pos.z };
    const uA = fxAlpha() * (_stacked ? 0.35 : 1);   // 🌑 같은 자리 연속 시전은 밝기를 확 낮춰 과노출 방지
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide,
      uniforms: { uC: { value: new THREE.Color(pal(color)) }, uT: { value: 0 }, uM: { value: mode }, uA: { value: uA } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec2 vP; uniform vec3 uC; uniform float uT; uniform float uM;
        uniform float uA; float ringAt(float r, float rad, float w){ return smoothstep(w, 0.0, abs(r - rad)); }
        void main(){ float r = length(vP); float a = atan(vP.y, vP.x);
          float spin = a + uT * 2.6; float spin2 = a - uT * 1.7;
          // 다겹 마법진: 바깥·중간·안쪽 고리 + 룬 눈금 + 육각 궤적 (평면 1장 셰이더)
          float outer = ringAt(r, 0.88, 0.035);
          float mid = ringAt(r, 0.66, 0.028);
          float inner = ringAt(r, 0.42, 0.024);
          float core = ringAt(r, 0.66 + 0.20 * uT, 0.045);
          float ticks = step(0.72, abs(sin(spin * 12.0))) * smoothstep(0.055, 0.0, abs(r - 0.77));
          float ticks2 = step(0.78, abs(sin(spin2 * 18.0))) * smoothstep(0.04, 0.0, abs(r - 0.53));
          float hexR = 0.58 / max(0.72, cos(mod(spin2, 1.0472) - 0.5236));
          float hex = smoothstep(0.025, 0.0, abs(r - hexR * 0.82));
          float spokes = step(0.965, abs(sin(spin * 3.0))) * smoothstep(0.9, 0.25, r) * step(0.2, r);
          // ✨ 룬 호: 반대 방향으로 도는 끊긴 호 2겹 (글자처럼 읽히는 마법진 결)
          float arc1 = step(0.35, sin(spin2 * 4.0)) * smoothstep(0.03, 0.0, abs(r - 0.83));
          float arc2 = step(0.45, sin(spin * 6.0 + 1.7)) * smoothstep(0.025, 0.0, abs(r - 0.585));
          // ✨ 방사 광선: 중심에서 뻗는 빛살이 맥동
          float rays = pow(abs(sin(spin * 6.0)), 24.0) * smoothstep(0.95, 0.15, r) * (0.35 + 0.3 * sin(uT * 18.0));
          // ✨ 바깥 후광 고리: 퍼지며 사라지는 빛 테두리
          float halo = smoothstep(0.09, 0.0, abs(r - (0.72 + 0.26 * uT))) * 0.5;
          float pat = 1.0;
          if (uM > 0.5 && uM < 1.5) pat = 0.55 + 0.45 * step(0.0, sin(a * 6.0));
          else if (uM > 1.5 && uM < 2.5) pat = 0.35 + 0.65 * smoothstep(0.0, 1.0, sin(a * 3.0 + r * 14.0 - uT * 9.0));
          else if (uM > 2.5 && uM < 3.5) pat = step(0.25, abs(sin(a * 1.5)));
          else if (uM > 3.5 && uM < 4.5) pat = 0.5 + 0.5 * sin(r * 22.0 - uT * 6.0);
          else if (uM > 4.5) pat = step(0.55, abs(sin(a * 4.0 + r * 6.0)));
          float glow = smoothstep(1.0, 0.0, r) * 0.18;
          float gold = ticks + ticks2 + hex * 0.8 + arc1 + arc2 * 0.8;
          float alpha = min(((outer + mid + inner) * pat * 1.15 + core + gold + spokes * 0.5 + rays * 0.55 + halo * 0.7 + glow * 0.25) * (1.0 - uT * 0.75), 0.92) * uA; // v74 뚜렷한 마법진 // v67 하얀 돔 과노출 방지   // 🌑 노출 캡
          if (alpha < 0.01) discard;
          vec3 col = mix(uC, vec3(1.0, 0.5, 0.1), clamp(gold, 0.0, 1.0) * 0.45);
          if (uC.r > 0.7 && uC.g < 0.75 && uC.b < 0.45) col = mix(vec3(1.0,0.3,0.06), vec3(0.85,0.1,0.04), smoothstep(0.0,1.0,uT));   // v75 불꽃 빨강 유지
          col = mix(col, vec3(1.0,0.62,0.18), core * 0.7);   // v75 코어 주황
          gl_FragColor = vec4(col, alpha); }`,
    });
    const m = new THREE.Mesh(G.plane, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.copy(pos).setY(Math.max(0.1, pos.y || 0));   // v73 공중 마법진 높이 유지
    m.scale.setScalar(2.6 * scale);
    scene.add(m);
    fx.push({ kind: 'clean', m, mat, t: 0, dur: 0.65, s0: 2.6 * scale });
    meshFx(G.ring, { color: 0xff8a2a, opacity: 0.95 }, pos.clone().setY(Math.max(0.12, pos.y || 0)), { flat: true, scale: 0.6 * scale, grow: 2.4 * scale, dur: 0.4 });
    // 6 세로 후광 마법진 — 같은 셰이더 평면을 세워 대상 뒤 후광처럼
    const haloMat = mat.clone(); haloMat.uniforms = { uC: { value: new THREE.Color(pal(color)) }, uT: { value: 0 }, uM: { value: mode }, uA: { value: uA * 0.8 } };
    const halo = new THREE.Mesh(G.plane, haloMat); halo.position.copy(pos).setY((pos.y || 0) + 1.5 * scale); halo.scale.setScalar(1.9 * scale); scene.add(halo);
    fx.push({ kind: 'clean', m: halo, mat: haloMat, t: 0, dur: 0.7, s0: 1.9 * scale });
    // 10 불씨 흡입 → 7 착탄 깨짐 파편
    for (let i = 0; i < (Q ? 6 : 3); i++) { const a = (i / 6) * TAU; spark(pos.clone().add(new THREE.Vector3(Math.cos(a) * 2.2 * scale, 0.8, Math.sin(a) * 2.2 * scale)), color, { vx: -Math.cos(a) * 5, vz: -Math.sin(a) * 5, vy: 0.4, g: 0, life: 0.32, s: 0.3, bounce: false }); }
    for (let i = 0; i < (Q ? 4 : 2); i++) { const a = (i / 4) * TAU; meshFx(G.crescent, { color, opacity: 0.9 }, pos.clone().add(new THREE.Vector3(Math.cos(a) * scale, 0.7, Math.sin(a) * scale)), { scale: 0.35 * scale, grow: 0.4 * scale, dur: 0.45, spin: 6 }); }
    // 9 아지랑이 왜곡 링 (보통 품질 이상만 — 패드 가볍게)
    if (Q >= 1) meshFx(G.thinRing, { color, opacity: 0.35 }, pos.clone().setY(Math.max(0.5, pos.y || 0)), { flat: true, scale: 1.1 * scale, grow: 0.8 * scale, dur: 0.8, spin: 1.2 });
    spark(pos.clone().setY(pos.y + 0.9), color, { g: 0, life: 0.35, s: 1.2 * scale, a: 0.2, bounce: false, shrink: -0.4 });   // 🌑 코어 축소
    const n = Math.round((Q >= 2 ? 12 : Q ? 9 : 6) * (calm === 'quiet' ? 0.5 : calm === 'flashy' ? 1 : 0.8));   // v75 깔끔하게 입자 줄임
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + rnd(-0.2, 0.2); spark(pos.clone().add(new THREE.Vector3(Math.cos(a) * 1.1 * scale, rnd(0.1, 0.9), Math.sin(a) * 1.1 * scale)), (skin ? [skin.base, skin.hi, skin.accent, skin.base] : [color, color, 0xff8a2a, color])[i % 4], { vx: Math.cos(a) * rnd(3.5, 6.5), vy: rnd(2.5, 5.5), vz: Math.sin(a) * rnd(3.5, 6.5), g: 4.5, life: rnd(0.5, 0.95), s: rnd(0.4, 0.75), bounce: true }); }
    for (let i = 0; i < (Q ? 6 : 3); i++) spark(pos.clone().add(new THREE.Vector3(rnd(-1, 1) * scale, rnd(0.2, 1.4), rnd(-1, 1) * scale)), i % 2 ? (skin ? skin.base : color) : (skin ? skin.hi : 0xffc23e), { vx: rnd(-0.8, 0.8), vy: rnd(2, 4), vz: rnd(-0.8, 0.8), g: -0.6, life: rnd(0.8, 1.4), s: rnd(0.3, 0.55), bounce: false });   // 솟구치는 불씨
    pixelFx(pos, color, mode, scale);
    if (mode === 2) for (let i = 0; i < (Q ? 12 : 6); i++) { const a = i / 12 * TAU; spark(pos.clone().add(new THREE.Vector3(Math.cos(a) * 2.4 * scale, 0.5 + i * 0.08, Math.sin(a) * 2.4 * scale)), skin ? skin.hi : 0xd6b8ff, { vx: -Math.sin(a) * 4 - Math.cos(a) * 2, vz: Math.cos(a) * 4 - Math.sin(a) * 2, vy: 1.2, g: 0, life: 0.55, s: 0.32, bounce: false }); } // 🌀 소용돌이 나선
    if (mode === 3) for (let i = -1; i <= 1; i++) meshFx(G.crescent, { color, opacity: 0.85 }, pos.clone().add(new THREE.Vector3(i * 0.9 * scale, 1.1, 0)), { scale: 0.55 * scale, grow: 0.5 * scale, dur: 0.42, spin: i * 2.2 });
    if (mode === 4) {   // v76 필살기 밀도: 이중 나선 룬 + 솟는 기둥 파편(상한 안에서)
      for (let i = 0; i < (Q ? 18 : 9); i++) { const a = i / 18 * TAU * 2;
        spark(pos.clone().add(new THREE.Vector3(Math.cos(a) * 2.6 * scale, 0.2 + i * 0.16 * scale, Math.sin(a) * 2.6 * scale)), i % 2 ? 0xff8a2a : color,
          { vx: -Math.sin(a) * 3, vz: Math.cos(a) * 3, vy: 2.6, g: -1.2, life: 0.8, s: 0.42, bounce: false }); }
      meshFx(G.thinRing, { color: 0xff8a2a, opacity: 0.8 }, pos.clone().setY(Math.max(0.4, pos.y || 0)), { flat: true, scale: 1.6 * scale, grow: 1.6 * scale, dur: 0.9, spin: -1.6 });
    }
  }

  /* 🎮 픽셀 VFX 레이어 — Leira PixelFX 릴스(무료 픽셀 이펙트)의 연출 원리만 재해석.
     원본 에셋은 라이선스가 명확하지 않아 복제하지 않고, 12×12 픽셀 맵을 코드로 그려
     NearestFilter 텍스처를 공유한다. 프레임 스텝(8단계)으로 끊어 움직여 픽셀 애니 느낌,
     속성 팔레트(흰 코어+속성색+금빛) 변형. 스프라이트 풀 상한으로 패드 부담 없음. */
  const PIXEL_MAPS = [
    // 0 별(스피릿/성광)
    ['.....XX.....','.....XX.....','....XXXX....','....XXXX....','XXXXXXXXXXXX','XXXXXXXXXXXX','....XXXX....','....XXXX....','...XX..XX...','..XX....XX..','.XX......XX.','............'],
    // 1 다이아(육각/결정)
    ['.....XX.....','....XXXX....','...XXXXXX...','..XXXXXXXX..','.XXXXXXXXXX.','XXXXXXXXXXXX','.XXXXXXXXXX.','..XXXXXXXX..','...XXXXXX...','....XXXX....','.....XX.....','............'],
    // 2 소용돌이(보이드/흡입)
    ['...XXXXXX...','.XX......XX.','.X..XXXX..X.','X..XX..XX..X','X.X..XX..X.X','X.X.XXXX.X.X','X.X......X.X','X..XXXXXX..X','.X........X.','.XX......XX.','...XXXXXX...','............'],
    // 3 X 베기(크림슨 X 슬래시 결)
    ['XX........XX','XXX......XXX','.XXX....XXX.','..XXX..XXX..','...XXXXXX...','....XXXX....','....XXXX....','...XXXXXX...','..XXX..XXX..','.XXX....XXX.','XXX......XXX','XX........XX'],
    // 4 버블 실드(결계)
    ['....XXXX....','..XX....XX..','.X..XXXX..X.','X..X....X..X','X.X......X.X','X.X......X.X','X.X......X.X','X..X....X..X','.X..XXXX..X.','..XX....XX..','....XXXX....','............'],
    // 5 번개(썬더)
    ['......XXXX..','.....XXXX...','....XXXX....','...XXXXXX...','..XXXXXXXX..','.XXXXXX.....','....XXXX....','...XXXX.....','..XXXX......','.XXXX.......','XXXX........','XX..........'],
  ];
  const pixelTex = PIXEL_MAPS.map((rows) => {
    const c = document.createElement('canvas'); c.width = c.height = 12;
    const g = c.getContext('2d'); g.fillStyle = '#ffffff';
    rows.forEach((row, y) => { for (let x = 0; x < 12; x++) if (row[x] === 'X') g.fillRect(x, y, 1, 1); });
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    return add(t);
  });
  const pixelPool = []; let pixelLive = 0;
  function pixelSprite(pos, color, kind, scale, dur, vx, vy, vz, spin) {
    if (pixelLive >= (Q >= 2 ? 44 : Q ? 32 : 18)) return;
    let sp = pixelPool.pop();
    if (!sp) { sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); scene.add(sp); }
    sp.material.map = pixelTex[kind % pixelTex.length];
    sp.material.color.set(color); sp.material.opacity = 0.72 * fxAlpha(); sp.material.rotation = rnd(-0.4, 0.4);   // 🌑 노출 캡
    sp.position.copy(pos); sp.visible = true; pixelLive++;
    fx.push({ kind: 'pixel', m: sp, t: 0, dur, s0: scale, vx, vy, vz, spin: spin || 0, a0: 0.72 * fxAlpha() });
  }
  function pixelFx(pos, color, mode = 0, scale = 1) {
    const kind = [0, 1, 2, 3, 4, 5][mode] ?? 0;
    const c = pos.clone(); c.y += 1.1 * scale;
    pixelSprite(c, 0xff8a2a, kind, 2.1 * scale, 0.6, 0, 0.6, 0, mode === 2 ? 7 : 1.5);   // 🌑 흰 코어 축소
    pixelSprite(c, mode === 3 ? 0xff102e : color, kind, 3.0 * scale, 0.75, 0, 0.4, 0, mode === 2 ? -5 : -1);
    const n = Q ? 6 : 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      pixelSprite(c.clone().add(new THREE.Vector3(Math.cos(a) * 1.3 * scale, rnd(-0.5, 0.7), Math.sin(a) * 1.3 * scale)),
        i % 3 === 0 ? 0xff8a2a : mode === 3 ? 0xff2038 : color, i % 2 ? 0 : 1, 1.0 * scale, 0.65,
        Math.cos(a) * 2.6, rnd(1.2, 2.4), Math.sin(a) * 2.6, rnd(-6, 6));
    }
  }
  function explosion(pos, color = 0xffb066, power = 1) {
    flashLight(pos.clone().add(new THREE.Vector3(0, 0.8, 0)), color, 9 * power, 18 * power, 0.32);
    burst(pos, color, Math.round(14 * power), power);
    for (let i = 0; i < Math.round((Q ? 14 : 8) * power); i++) spark(pos.clone().add(new THREE.Vector3(rnd(-0.6,0.6)*power, rnd(0.2,1)*power, rnd(-0.6,0.6)*power)), [0xff2a1a,0xff6a1a,0xffb03a][i%3], { vx: rnd(-5,5)*power, vy: rnd(3,7)*power, vz: rnd(-5,5)*power, g: 5, life: rnd(0.5,1), s: rnd(0.35,0.7), bounce: true });   // 🔥 폭발 불티
    burst(pos, 0xff8a2a, Math.round(4 * power), power * 0.8);
    // 💥 스타일라이즈드 폭발(영상 원리 재해석): 흰 코어 섬광→불규칙 화염 조각→어두운 연기→충격 링. 원본 복제 없음, 풀 입자만.
    for (let i = 0; i < Math.round((Q ? 10 : 6) * power); i++) { const a = rnd(0, TAU), sp = rnd(4, 9) * power;
      spark(pos.clone().add(new THREE.Vector3(rnd(-0.4,0.4)*power, rnd(0,0.8)*power, rnd(-0.4,0.4)*power)), i % 3 ? color : 0xff8a2a,
        { vx: Math.cos(a) * sp, vy: rnd(1.5, 6) * power, vz: Math.sin(a) * sp, g: 7, life: rnd(0.35, 0.7), s: rnd(0.5, 1.1) * power, a: 0.95, bounce: true, shrink: 0.6 }); }
    for (let i = 0; i < Math.round((Q ? 6 : 3) * power); i++)
      spark(pos.clone().add(new THREE.Vector3(rnd(-1,1)*power, rnd(0.4,1.6)*power, rnd(-1,1)*power)), 0x2e2620,
        { normal: true, vx: rnd(-1.2,1.2), vy: rnd(1.2,2.6), vz: rnd(-1.2,1.2), g: -0.8, life: rnd(0.7,1.2), s: rnd(1.1,2.0) * power, a: 0.34, bounce: false, shrink: -1.1 });
    meshFx(G.sphere, { color, opacity: 0.55 }, pos, { scale: 0.4 * power, grow: 2.2 * power, dur: 0.28 });
    ring(pos, color, 3.4 + 3.6 * power, 0.62);
    ring(pos, 0xff8a2a, 2.2 + 2.6 * power, 0.45);   // v67 주황 충격파
    if (Q >= 1) {   // ✨ 보통 품질부터: 하얀 충격파 + 빛기둥 (풀·동시 상한 안에서만)
      meshFx(G.thinRing, { color, opacity: 0.8 }, pos.clone().setY(0.12), { flat: true, scale: 0.5, grow: 3.6 * power, dur: 0.36 });
      spark(pos.clone().setY(pos.y + 0.9), color, { g: 0, life: 0.34, s: 1.5 * power, a: 0.24, bounce: false, shrink: -0.3 });   // 🌑 노출 캡
    }
    if (Q >= 2) {
      // ✨ 고화질: 하얀 충격파 고리 + 솟구치는 빛기둥 + 천천히 떠오르는 불씨
      meshFx(G.thinRing, { color: 0xff6a1a, opacity: 0.9 }, pos.clone().setY(0.12), { flat: true, scale: 0.5, grow: 4.2 * power, dur: 0.38 });
      spark(pos.clone().setY(pos.y + 1.1), 0xff8a2a, { g: 0, life: 0.22, s: 2.2 * power, a: 0.45, bounce: false, shrink: -0.6 });
      spark(pos.clone().setY(pos.y + 0.9), color, { g: 0, life: 0.42, s: 2.8 * power, a: 0.42, bounce: false, shrink: -0.3 });
      for (let i = 0; i < Math.round(8 * power); i++) {
        spark(pos.clone().add(new THREE.Vector3(rnd(-1, 1) * power, rnd(0.2, 1.2), rnd(-1, 1) * power)), color,
          { vx: rnd(-0.6, 0.6), vy: rnd(1.2, 2.6), vz: rnd(-0.6, 0.6), g: -0.4, life: rnd(0.9, 1.6), s: rnd(0.18, 0.34), bounce: false, shrink: 0.3 });
      }
    }
    if (calm !== 'quiet') for (let i = 0; i < (Q ? 5 : 3); i++) { const a = rnd(0, TAU); spark(pos.clone().add(new THREE.Vector3(Math.cos(a)*0.4*power, 0.5, Math.sin(a)*0.4*power)), i % 2 ? 0xff8a2a : color, { vx: Math.cos(a)*rnd(4,8)*power, vy: rnd(5,9)*power, vz: Math.sin(a)*rnd(4,8)*power, g: 3, life: rnd(0.3,0.55), s: rnd(0.8,1.4)*power, a: 0.38, bounce: false, shrink: -0.4 }); } // 빛줄기, 노출 캡
    if (pos.y < 2.2) groundCrack(pos, power); // v70 공중 폭발에 땅 균열 금지
    debrisChunks(pos, color, power);   // 🧱 폭발 파편: 풀링·동시 상한
    onShake(0.35 + 0.45 * power);
  }
  /* 🧱 폭발 파편 풀: 블록 조각이 튀어 굴러요. 동시 상한(조용히/품질 연동) 안에서 재사용. */
  const chunkPool = []; let chunkLive = 0;
  function debrisChunks(pos, color = 0xb8a892, power = 1) {
    const cap = Math.round((Q >= 2 ? 30 : Q ? 20 : 10) * (calm === 'quiet' ? 0.5 : calm === 'flashy' ? 1.15 : 1));
    const n = Math.min(Math.round((Q ? 9 : 5) * power), Math.max(0, cap - chunkLive));
    for (let i = 0; i < n; i++) {
      let m = chunkPool.pop();
      if (!m) { m = new THREE.Mesh(G.box, chunkMat); scene.add(m); }
      m.visible = true;
      const sc = rnd(0.14, 0.42) * (0.7 + power * 0.5);
      m.position.copy(pos).add(new THREE.Vector3(rnd(-0.5, 0.5), rnd(0.1, 0.7), rnd(-0.5, 0.5)));
      m.scale.set(sc, sc * 0.7, sc); m.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
      const a = rnd(0, TAU), sp = rnd(2.5, 7) * power;
      fx.push({ kind: 'chunk', m, pooled: true, v: new THREE.Vector3(Math.cos(a) * sp, rnd(3.5, 8) * power, Math.sin(a) * sp), t: 0, dur: rnd(0.8, 1.3), s: sc });
      chunkLive++;
    }
  }
  /* 🎨 착탄이 바닥과 연결되게: 먹색 균열 선 + 흙먼지 링 (맵 위에 뜬 이펙트 방지) */
  function groundCrack(pos, power = 1) {
    const base = pos.clone().setY(0.04);
    inkGroup(base, 0.9, (g, bas) => {
      const m = bas(inkCol(), 0.55);
      const n = inkN(7);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rnd(-0.3, 0.3), len = (1.6 + rnd(0, 1.6)) * power;
        const segm = new THREE.Mesh(G.box, m);
        segm.scale.set(len, 0.02, 0.09);
        segm.position.set(Math.cos(a) * len / 2, 0, Math.sin(a) * len / 2);
        segm.rotation.y = -a; g.add(segm);
      }
      const dust = new THREE.Mesh(G.thinRing, bas(0x8a7a68, 0.35));
      dust.rotation.x = -Math.PI / 2; dust.scale.setScalar(1.8 * power); g.add(dust);
    });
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
    // ⬡ 육각 결계: 구 표면에 육각 패널을 붙여 막이 보이게 (공유 기하, 패널 14개 상한)
    const hexMat = new THREE.MeshBasicMaterial({ color: 0x9fe4ff, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide });
    const hexes = new THREE.Group();
    for (let i = 0; i < 14; i++) {
      const y = 1 - (i / 13) * 2, rr = Math.sqrt(Math.max(0, 1 - y * y)), th = i * 2.39996;
      const panel = new THREE.Mesh(G.hex, hexMat);
      panel.position.set(Math.cos(th) * rr * radius * 1.02, y * radius * 1.02, Math.sin(th) * rr * radius * 1.02);
      panel.scale.setScalar(radius * 0.42);
      panel.lookAt(panel.position.clone().multiplyScalar(2));
      hexes.add(panel);
    }
    m.add(hexes);
    /* 🛡️ v54 Arcane Shield 재해석 (릴스 Dg4L2Z4N7i7 원리만 — 에셋 복사 없음):
       육각 패널 + 서로 반대로 도는 룬 고리 2겹(눈금 셰이더 재사용 없이 얇은 고리+룬 점 인스턴스 상한) */
    const runeMat = new THREE.MeshBasicMaterial({ color: FX_PALETTE.rune, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
    const runes = new THREE.Group();
    for (let ringI = 0; ringI < 2; ringI++) {
      const rr = radius * (1.12 + ringI * 0.16);
      const hoop = new THREE.Mesh(G.thinRing, runeMat);
      hoop.scale.setScalar(rr); hoop.rotation.x = Math.PI / 2 + (ringI ? 0.5 : -0.35); hoop.rotation.y = ringI * 1.1;
      runes.add(hoop);
      const dots = ringI ? 12 : 18;
      for (let i = 0; i < dots; i++) {
        const a = (i / dots) * TAU;
        const dot = new THREE.Mesh(i % 3 ? G.hex : G.shard, runeMat);
        dot.position.set(Math.cos(a) * rr, Math.sin(a) * rr * 0.32, Math.sin(a) * rr * 0.9);
        dot.scale.setScalar(radius * (i % 3 ? 0.07 : 0.05));
        runes.add(dot);
      }
    }
    m.add(runes);
    m.visible = false;
    scene.add(m);
    ward = { m, wire, hexes, hexMat, runes, runeMat, on: 0, hit: 0, radius };
    return ward;
  }
  function setWard(on) { if (ward) ward.target = on ? 1 : 0; }
  function wardPulse(color = 0xbfeaff) {
    if (!ward) return;
    ward.hit = 1;
    ward.wire.material.color.setHex(color);
    if (ward.hexMat) ward.hexMat.color.setHex(color);
    ring(ward.m.position.clone(), color, 2.2, 0.4);
    meshFx(G.thinRing, { color: 0xff8a2a, opacity: 0.85 }, ward.m.position.clone().setY(0.12), { flat: true, scale: 0.7, grow: 3.2, dur: 0.55 }); // 🛡️ 베리어 파동
    meshFx(G.hex, { color, opacity: 0.5 }, ward.m.position.clone().add(new THREE.Vector3(0, 0.5, 0)), { scale: 1.1, grow: 1.8, dur: 0.5, spin: 2.4 });
    hexShatter(ward.m.position.clone().add(new THREE.Vector3(0, 0.4, 0)), color, 7);   // ⬡ 맞은 자리 육각 조각이 깨져 날아가요
  }
  /* ⬡ 육각 조각 풀: 동시 상한 안에서만, 끝나면 재사용 */
  const hexPool = []; let hexLive = 0;
  function hexShatter(pos, color = 0x9fe4ff, n = 10) {
    const cap = Q >= 2 ? 26 : Q ? 18 : 10;
    for (let i = 0; i < n && hexLive < cap; i++) {
      let m = hexPool.pop();
      if (!m) { m = new THREE.Mesh(G.hex, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })); scene.add(m); }
      m.visible = true; m.material.color.setHex(i % 3 ? color : 0xff8a2a); m.material.opacity = 0.85 * fxAlpha() + 0.15;
      m.position.copy(pos).add(new THREE.Vector3(rnd(-0.7, 0.7), rnd(-0.5, 0.8), rnd(-0.7, 0.7)));
      m.scale.setScalar(rnd(0.16, 0.4)); m.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
      const a = rnd(0, TAU);
      fx.push({ kind: 'hexshard', m, vx: Math.cos(a) * rnd(2, 6), vy: rnd(1, 5), vz: Math.sin(a) * rnd(2, 6), spin: rnd(-9, 9), t: 0, dur: rnd(0.45, 0.8) });
      hexLive++;
    }
  }

  /* 🕰️ 시계 마법진 (릴스 DhBTRYky4_M 원리만): 금빛 링·눈금·바늘 회전 + 스파크 충격파.
     슬로우/14번 시간 정지 연출 공용. 메시 몇 개만, 풀 상한 안에서 1개만 살아 있어요. */
  let clockLive = null;
  function clockCircle(pos, R = 4.2, dur = 3.6) {
    if (clockLive) clockLive.t = clockLive.dur;
    const g = new THREE.Group(); g.position.copy(pos).setY(Math.max(0.12, pos.y)); g.rotation.x = -Math.PI / 2;
    const mats = [];
    const mat = (c, op = 0.9) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    const rings = [];
    [[0xff8a2a, 1], [0x8a5cff, 0.78], [0xff5a1e, 0.52]].forEach(([c, rr], i) => { const r = new THREE.Mesh(i % 2 ? G.torusB : G.torusA, mat(c)); r.scale.setScalar(R * rr); g.add(r); rings.push(r); });
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; const tick = new THREE.Mesh(G.box, mat(i % 3 ? 0xff8a2a : 0x8a5cff)); tick.scale.set(0.09, R * (i % 3 ? 0.12 : 0.2), 0.03); tick.position.set(Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9, 0.02); tick.rotation.z = a + Math.PI / 2; g.add(tick); }
    const hands = new THREE.Group();
    const hour = new THREE.Mesh(G.box, mat(0x8a5cff)); hour.scale.set(0.12, R * 0.52, 0.04); hour.position.y = R * 0.24; hands.add(hour);
    const minute = new THREE.Mesh(G.box, mat(0xff6a1a)); minute.scale.set(0.08, R * 0.78, 0.04); minute.position.y = R * 0.36; const minutePivot = new THREE.Group(); minutePivot.add(minute); hands.add(minutePivot);
    const center = new THREE.Mesh(G.hex, mat(0xff8a2a)); center.scale.setScalar(R * 0.16); hands.add(center);
    g.add(hands); scene.add(g);
    const e = { kind: 'clock', m: g, mats, rings, hands, minutePivot, t: 0, dur, R, pos: pos.clone() };
    fx.push(e); clockLive = e;
    ring(pos.clone().setY(0.14), 0xff8a2a, R * 2.1, 0.7);
    for (let i = 0; i < (Q ? 16 : 8); i++) { const a = i / 16 * TAU; spark(pos.clone().add(new THREE.Vector3(Math.cos(a) * R, 0.25, Math.sin(a) * R)), i % 2 ? 0xff8a2a : 0x8a5cff, { vx: Math.cos(a) * 3.2, vz: Math.sin(a) * 3.2, vy: 1.4, g: 2, life: 0.55, s: 0.3, bounce: false }); }
    flashLight(pos.clone().add(new THREE.Vector3(0, 1.2, 0)), 0xff8a2a, 7, 18, 0.5); // 강한 점광원도 노출 캡 안
    return e;
  }
  function stepClock(e, dt) {
    const k = e.t / e.dur;
    e.rings.forEach((r, i) => { r.rotation.z += dt * (i % 2 ? -1.6 : 1.1) * (1 - k * 0.55); });
    e.hands.rotation.z -= dt * 0.55;               // 시침은 느리게
    e.minutePivot.rotation.z -= dt * 4.2 * (1 - k * 0.7); // 분침은 빠르게 돌다 시간 왜곡처럼 느려져요
    e.m.scale.setScalar(0.72 + Math.min(1, e.t / 0.35) * 0.28);
    e.mats.forEach((m) => { m.opacity = 0.9 * Math.min(1, e.t / 0.25) * (1 - Math.max(0, k - 0.78) / 0.22); });
    if (Q && Math.random() < dt * 22) { const a = rnd(0, TAU); spark(e.pos.clone().add(new THREE.Vector3(Math.cos(a) * e.R, 0.2, Math.sin(a) * e.R)), 0xff8a2a, { vy: rnd(1, 2.6), g: 1.5, life: 0.5, s: 0.22, bounce: false }); }
    if (e.t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); if (clockLive === e) clockLive = null; return true; }
    return false;
  }


  /* ✋ 손 출발 빔·차원 포털·실 줄기 (v61): 스킬이 내 손/내 뒤 차원에서 시작되는 게 보이게.
     원통 2겹(흰 코어+색 외피)+손바닥 빛+마법진 고리만, 풀 상한·노출 캡 안. */
  const _up = new THREE.Vector3(0, 1, 0);
  function beamMesh(a, dir, len, radius, color, opacity, additive = true) {
    const m = new THREE.Mesh(G.cyl, new THREE.MeshBasicMaterial({ color: pal(color), transparent: true, opacity: opacity * fxAlpha(), depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide }));
    m.scale.set(radius, Math.max(0.01, len), radius);
    m.position.copy(a).addScaledVector(dir, len / 2);
    m.quaternion.setFromUnitVectors(_up, dir.clone().normalize());
    return m;
  }
  function handBeam(from, to, color = 0x9fe4ff, o = {}) {
    if (fx.length > Math.round((Q >= 2 ? 84 : Q ? 56 : 34) * calmMul())) return null;
    const a = from.clone(), dir = to.clone().sub(a); const total = dir.length() || 1; dir.divideScalar(total);
    const len = Math.min(total, o.maxLen || 26);
    const g = new THREE.Group(); const mats = [];
    const outer = beamMesh(a, dir, len, o.radius || 0.16, color, 0.88, false); // v67 보통 섞기
    const core = beamMesh(a, dir, len, (o.radius || 0.16) * 0.5, o.coreColor ?? 0xff6a1a, 0.98, false); // v84 졸트라크는 흰 코어
    if (o.solid) { outer.material.opacity = 0.92; core.material.opacity = 1; } // v70 에너지파 줄기는 노출 캡에 바래지 않게
    mats.push(outer.material, core.material);
    const palm = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: pal(color), transparent: true, opacity: 0.95 * fxAlpha(), depthWrite: false, blending: THREE.AdditiveBlending }));
    palm.position.copy(a); palm.scale.setScalar(o.palm || 1.5); mats.push(palm.material);
    const ringM = new THREE.Mesh(G.thinRing, new THREE.MeshBasicMaterial({ color: pal(color), transparent: true, opacity: 0.9 * fxAlpha(), depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    ringM.position.copy(a).addScaledVector(dir, 0.25); ringM.scale.setScalar(o.ring || 0.85);
    ringM.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir); mats.push(ringM.material);
    g.add(outer, core, palm, ringM);
    if (o.rings > 1) for (let i = 1; i < o.rings; i++) { const rm = new THREE.Mesh(G.thinRing, new THREE.MeshBasicMaterial({ color: pal(i % 2 ? 0xffffff : color), transparent: true, opacity: 0.92 * fxAlpha(), depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); rm.position.copy(a).addScaledVector(dir, 0.25 + i * 0.55); rm.scale.setScalar((o.ring || 0.85) * (1 - i * 0.18)); rm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir); mats.push(rm.material); g.add(rm); }   // v84 졸트라크 3겹 룬 마법진
    scene.add(g);
    const e = { kind: 'handbeam', m: g, mats, outer, core, palm, ringM, a, dir, len, radius: o.radius || 0.16, t: 0, dur: o.dur || 0.55 };
    fx.push(e);
    for (let i = 0; i < (Q ? 5 : 3); i++) { const p = a.clone().addScaledVector(dir, 0.4 + i * 0.55); spark(p, i % 2 ? 0xff8a2a : color, { vx: dir.x * 5, vy: dir.y * 5, vz: dir.z * 5, g: 0, life: 0.4, s: 0.3, bounce: false }); }
    return e;
  }
  function stepHandBeam(e, dt) {
    const k = e.t / e.dur, grow = Math.min(1, e.t / 0.12), fade = 1 - Math.max(0, (k - 0.45) / 0.55);
    const len = e.len * grow;
    for (const [mesh, r] of [[e.outer, e.radius], [e.core, e.radius * 0.45]]) {
      mesh.scale.set(r * (0.7 + 0.5 * fade), Math.max(0.01, len), r * (0.7 + 0.5 * fade));
      mesh.position.copy(e.a).addScaledVector(e.dir, len / 2);
    }
    e.mats.forEach((m, i) => { m.opacity = (i === 0 ? 0.92 : i === 1 ? 1 : i === 2 ? 0.95 : 0.9) * (i < 2 ? 1 : fxAlpha()) * fade; });
    e.palm.scale.setScalar(1.5 * (0.75 + 0.45 * fade));
    e.ringM.rotation.z += dt * 7;
    if (e.t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); return true; }
    return false;
  }
  /* 🌀 내 뒤 차원 포털: 검은 원+보라/붉은 고리 2겹이 열리며 소환물이 길게 뻗어 나와요 */
  function dimensionPortal(pos, lookAt, color = 0x8a5cff, o = {}) {
    if (fx.length > Math.round((Q >= 2 ? 84 : Q ? 56 : 34) * calmMul())) return null;
    const g = new THREE.Group(); g.position.copy(pos); const mats = [];
    const disc = new THREE.Mesh(G.circle, new THREE.MeshBasicMaterial({ color: 0x07030f, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide })); mats.push(disc.material);
    const r1 = new THREE.Mesh(G.thinRing, new THREE.MeshBasicMaterial({ color: pal(color), transparent: true, opacity: 0.95 * fxAlpha(), depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); mats.push(r1.material);
    const r2 = new THREE.Mesh(G.thinRing, new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85 * fxAlpha(), depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); r2.scale.setScalar(0.78); mats.push(r2.material);
    const shards = new THREE.Group();
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; const s = new THREE.Mesh(G.shard, r1.material); s.position.set(Math.cos(a) * 1.12, Math.sin(a) * 1.12, 0); s.scale.set(0.09, 0.3, 0.09); s.rotation.z = a; shards.add(s); }
    g.add(disc, r1, r2, shards); g.scale.setScalar(0.01);
    if (lookAt) g.lookAt(lookAt); scene.add(g);
    const e = { kind: 'portal', m: g, mats, r1, r2, shards, t: 0, dur: o.dur || 1.6, R: o.R || 2.6 };
    fx.push(e); flashLight(pos.clone(), color, 4.5, 16, 0.5);
    return e;
  }
  function stepPortal(e, dt) {
    const k = e.t / e.dur, open = Math.min(1, e.t / 0.22), close = 1 - Math.max(0, (k - 0.78) / 0.22);
    e.m.scale.setScalar(Math.max(0.01, e.R * (0.25 + 0.75 * open) * close));
    e.r1.rotation.z += dt * 2.6; e.r2.rotation.z -= dt * 3.8; e.shards.rotation.z -= dt * 1.4;
    e.mats.forEach((m, i) => { if (i) m.opacity = (i === 1 ? 0.95 : 0.7) * fxAlpha() * close; });
    if (e.t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); return true; }
    return false;
  }
  /* 🧵 실 줄기: 손에서 땅/상대까지 곡선으로 뻗는 보라 실 여러 가닥 — 시작점이 손인 게 보여요 */
  function tetherThreads(from, to, color = 0xa06bff, o = {}) {
    if (fx.length > Math.round((Q >= 2 ? 84 : Q ? 56 : 34) * calmMul())) return null;
    const g = new THREE.Group(); const mats = [];
    const n = o.n || (Q ? 5 : 3), segs = 9;
    const dir = to.clone().sub(from); const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    for (let j = 0; j < n; j++) {
      const mat = new THREE.MeshBasicMaterial({ color: pal(j === 0 ? 0xff8a2a : color), transparent: true, opacity: (j === 0 ? 0.95 : 0.75) * fxAlpha(), depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      mats.push(mat);
      const off = (j - (n - 1) / 2) * 0.34, sag = (o.sag ?? 1.6) * (0.7 + Math.abs(off));
      let prev = from.clone();
      for (let i = 1; i <= segs; i++) {
        const t = i / segs, bend = Math.sin(t * Math.PI);
        const p = from.clone().lerp(to, t).addScaledVector(side, off * bend); p.y -= sag * bend * 0.35; p.y += Math.sin(t * 9 + j * 2.1) * 0.12 * bend;
        const d = p.clone().sub(prev), len = d.length() || 0.01;
        const seg = beamMesh(prev, d.normalize(), len, j === 0 ? 0.055 : 0.04, j === 0 ? 0xff8a2a : color, 1);
        seg.material.dispose(); seg.material = mat; g.add(seg); prev = p;
      }
    }
    const palm = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: pal(color), transparent: true, opacity: 0.95 * fxAlpha(), depthWrite: false, blending: THREE.AdditiveBlending }));
    palm.position.copy(from); palm.scale.setScalar(1.6); mats.push(palm.material); g.add(palm);
    scene.add(g);
    const e = { kind: 'threads', m: g, mats, palm, t: 0, dur: o.dur || 1.15 };
    fx.push(e); return e;
  }
  function stepThreads(e, dt) {
    const k = e.t / e.dur, fade = Math.min(1, e.t / 0.1) * (1 - Math.max(0, (k - 0.55) / 0.45));
    e.mats.forEach((m, i) => { m.opacity = (i === e.mats.length - 1 ? 0.95 : i === 0 ? 0.95 : 0.75) * fxAlpha() * fade * (0.82 + 0.18 * Math.sin(e.t * 22 + i)); });
    e.palm.scale.setScalar(1.6 * (0.8 + 0.35 * fade));
    if (e.t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); return true; }
    return false;
  }

  /* ══════════════ 탄 계열 ══════════════ */
  /** 일반 유도 탄: 화염구·화살·관통 화살·블랙홀 씨앗 */
  function projectile(skill, from, target, onArrive, o = {}) {
    const style = o.style || skill.vis || (skill.kind === 'pierce' ? 'pierce' : skill.kind === 'volley' ? 'arrow' : 'orb');
    const skin = skinForSkill(skill.key); if (skin) skill = { ...skill, glow: skin.base, col: skin.base };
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
    } else if (style === 'fire') {
      // 🔥 화염구: 하얀 심 + 노란 불꽃 + 주황 겉불(일렁임) — 꼬리는 불혀·불티·연기 입자
      const heart = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ color: 0xfff6d8 }));
      heart.scale.setScalar(skill.size * 0.42);
      const inner = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff4a1a, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
      // 바깥 불꽃은 '보통 섞기' — 밝은 낮 배경에서도 주황 불빛이 하얗게 타 버리지 않아요
      const outer = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff2a1a, transparent: true, opacity: 0.85, depthWrite: false }));   // v75 불꽃 빨강
      // 뒤로 길게 끌리는 불꼬리(플룸) — 소드 월드 불의 결을 가볍게
      const plume = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xe81e0c, transparent: true, opacity: 0.7, depthWrite: false }));
      plume.position.z = -skill.size * 1.05;
      core.add(outer, inner, heart, plume); mats.push(heart.material, inner.material, outer.material, plume.material);
      core.userData.fl = { inner, outer, plume };
      // 🔥 차징 촉수: 풀차징일수록 길고 굵은 불꽃 촉수가 소용돌이쳐요 (공유 기하, 개수 고정)
      const chg = clamp(skill.charge || 0, 0, 1);
      if (chg > 0.05) {
        const tend = new THREE.Group();
        const tMat = new THREE.MeshBasicMaterial({ color: 0xd81a08, transparent: true, opacity: 0.8, depthWrite: false });   // 보통 섞기 — 밝은 배경에서도 주황 촉수로 보여요
        mats.push(tMat);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          const cone = new THREE.Mesh(G.spike, tMat);
          cone.scale.set(skill.size * (0.16 + 0.22 * chg), skill.size * (1.1 + 1.9 * chg), skill.size * (0.16 + 0.22 * chg));
          cone.position.set(Math.cos(a) * skill.size * 0.55, Math.sin(a) * skill.size * 0.55, -skill.size * 0.4);
          cone.rotation.set(Math.PI / 2 + Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55);
          tend.add(cone);
        }
        core.add(tend); core.userData.tend = tend;
      }
    } else if (style === 'frost') {
      // ❄️ 서리 창: 육각 고드름 + 속빛 + 주위를 도는 얼음 조각, 꼬리는 눈가루·냉기
      const ice = new THREE.Mesh(G.icicle, new THREE.MeshBasicMaterial({ color: 0xcdefff, transparent: true, opacity: 0.92 }));
      ice.scale.set(skill.size * 0.42, skill.size * 2.6, skill.size * 0.42); ice.rotation.x = Math.PI / 2;
      const glint = new THREE.Mesh(G.icicle, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
      glint.scale.set(skill.size * 0.18, skill.size * 2.2, skill.size * 0.18); glint.rotation.x = Math.PI / 2;
      const tailCone = new THREE.Mesh(G.icicle, new THREE.MeshBasicMaterial({ color: 0x8fd8ff, transparent: true, opacity: 0.6, depthWrite: false }));
      tailCone.scale.set(skill.size * 0.34, skill.size * 1.1, skill.size * 0.34); tailCone.rotation.x = -Math.PI / 2; tailCone.position.z = -skill.size * 1.55;
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0x9fe4ff, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.setScalar(skill.size * 2.6);
      core.add(halo, ice, glint, tailCone); mats.push(ice.material, glint.material, tailCone.material, halo.material);
      const orbit = new THREE.Group();
      const shardMat = new THREE.MeshBasicMaterial({ color: 0xe8f9ff, transparent: true, opacity: 0.9 });
      mats.push(shardMat);
      const chgF = clamp(skill.charge || 0, 0, 1);   // ❄️ 차징할수록 궤도 결정이 크고 많아져요
      const shardN = chgF > 0.55 ? 7 : chgF > 0.2 ? 5 : 3;
      for (let i = 0; i < shardN; i++) {
        const sh = new THREE.Mesh(G.shard, shardMat);
        sh.scale.set(0.08 + 0.16 * chgF, 0.2 + 0.55 * chgF, 0.08 + 0.16 * chgF);
        const a = (i / shardN) * TAU;
        sh.position.set(Math.cos(a) * skill.size * (0.9 + 0.5 * chgF), Math.sin(a) * skill.size * (0.9 + 0.5 * chgF), -0.2);
        sh.rotation.z = a;
        orbit.add(sh);
      }
      core.add(orbit);
      core.userData.orbit = orbit;
      /* ❄️ juicy ice 8단계 중 ①②: 발사 순간 결정 팝(스쿼시→스트레치) + 냉기 링 */
      core.userData.frostPop = 0;
      ring(from.clone(), FX_PALETTE.frost, skill.size * 2.2, 0.35);
      for (let i = 0; i < (Q ? 6 : 3); i++) { const a = (i / 6) * TAU; spark(from.clone(), i % 2 ? 0xffffff : FX_PALETTE.frost, { vx: Math.cos(a) * 2.4, vy: rnd(0.5, 2), vz: Math.sin(a) * 2.4, g: 2, life: 0.4, s: 0.22, bounce: false }); }
    } else if (style === 'zoltraak') {
      // ⚡ v84 졸트라크: 흰 코어 + 하늘색 외피 + 룬 고리 3겹 — 밝은 하늘 배경에서도 또렷하게 (보통 섞기)
      const head = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      head.scale.set(skill.size * 0.62, skill.size * 0.62, skill.size * 1.5);
      const coreBeam = new THREE.Mesh(G.cyl, new THREE.MeshBasicMaterial({ color: 0xeaf7ff, transparent: true, opacity: 1, depthWrite: false }));
      coreBeam.scale.set(skill.size * 0.30, skill.size * 16, skill.size * 0.30); coreBeam.rotation.x = Math.PI / 2; coreBeam.position.z = -skill.size * 8.2;
      const outerBeam = new THREE.Mesh(G.cyl, new THREE.MeshBasicMaterial({ color: skill.col, transparent: true, opacity: 0.88, depthWrite: false, side: THREE.DoubleSide }));
      outerBeam.scale.set(skill.size * 0.58, skill.size * 17, skill.size * 0.58); outerBeam.rotation.x = Math.PI / 2; outerBeam.position.z = -skill.size * 8.7;
      const ink = new THREE.Mesh(G.cyl, new THREE.MeshBasicMaterial({ color: 0x0b2a5e, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
      ink.scale.set(skill.size * 0.72, skill.size * 17, skill.size * 0.72); ink.rotation.x = Math.PI / 2; ink.position.z = -skill.size * 8.7;
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: skill.glow, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.setScalar(skill.size * 4.2);
      const rings = new THREE.Group();
      for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(G.torusA, new THREE.MeshBasicMaterial({ color: i === 1 ? 0xffffff : skill.col, transparent: true, opacity: 0.95, depthWrite: false })); r.scale.setScalar(skill.size * (1.15 - i * 0.22)); r.position.z = -skill.size * (0.7 + i * 1.15); rings.add(r); mats.push(r.material); }
      core.add(ink, outerBeam, coreBeam, head, halo, rings); mats.push(head.material, coreBeam.material, outerBeam.material, ink.material, halo.material);
      core.userData.beam = { coreBeam, outerBeam, rings, halo };
    } else if (style === 'beam') {
      // 🌟 에너지파: 굵은 빔 머리 + 길게 끌리는 코어/외피 (양손 차징 뒤 발사)
      const head = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ color: 0xff8a2a })); // v67 에너지파 머리 주황
      head.scale.set(skill.size * 0.72, skill.size * 0.72, skill.size * 1.15);
      const coreBeam = new THREE.Mesh(G.cyl, new THREE.MeshBasicMaterial({ color: 0xffb03a, transparent: true, opacity: 0.98, depthWrite: false }));   // v75 밝은 주황 코어
      coreBeam.scale.set(skill.size * 0.34, skill.size * 11, skill.size * 0.34); coreBeam.rotation.x = Math.PI / 2; coreBeam.position.z = -skill.size * 5.55;
      const outerBeam = new THREE.Mesh(G.cyl, new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide }));   // v75 에너지파 주황 외피
      outerBeam.scale.set(skill.size * 0.66, skill.size * 12, skill.size * 0.66); outerBeam.rotation.x = Math.PI / 2; outerBeam.position.z = -skill.size * 6.05;
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: skill.glow, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.setScalar(skill.size * 3.1);
      const rings = new THREE.Group();
      for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(G.torusA, new THREE.MeshBasicMaterial({ color: i ? skill.glow : 0xff8a2a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })); r.scale.setScalar(skill.size * (0.72 + i * 0.2)); r.position.z = -skill.size * (0.8 + i * 3.2); rings.add(r); mats.push(r.material); }
      core.add(outerBeam, coreBeam, head, halo, rings); mats.push(head.material, coreBeam.material, outerBeam.material, halo.material);
      core.userData.beam = { coreBeam, outerBeam, rings, halo };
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
    // 🌈 곡선 투사체: 직선이 아니라 옆으로 휘고 살짝 솟았다가 목표에 수렴해요 (충돌 판정은 곡선 위치 그대로)
    const _from = from.clone(), _total = Math.max(1, from.distanceTo(target));
    const _fwd = target.clone().sub(from).normalize();
    const _side = new THREE.Vector3(-_fwd.z, 0, _fwd.x).normalize();
    const _curveAmp = o.curve !== undefined ? o.curve : (style === 'beam' ? 0 : style === 'arrow' ? 0.7 : style === 'pierce' ? 0.35 : style === 'frost' ? 1.5 : 1.9) * clamp(_total / 22, 0.35, 1.25) * (Math.random() < 0.5 ? -1 : 1);
    const _arcH = style === 'beam' ? 0 : (style === 'fire' || style === 'orb') ? clamp(_total * 0.045, 0.3, 1.6) : 0.35;
    let _travel = 0;
    L.update = (dt) => {
      if (L.dead) return false;
      L.t += dt;
      dir.copy(L.to).sub(core.position);
      const d = dir.length();
      if (d < 0.7) { L.dead = true; onArrive(core.position.clone()); return false; }
      _travel = Math.min(_total, _travel + L.speed * dt);
      const prog = _travel / _total;
      const bend = Math.sin(Math.min(1, prog) * Math.PI);   // 중간에서 가장 휘고 착탄에서 0으로 수렴
      const base = _from.clone().lerp(L.to, prog);
      const next = base.addScaledVector(_side, _curveAmp * bend);
      next.y += _arcH * bend;
      if (prog >= 1) next.copy(L.to);
      dir.copy(next).sub(core.position);
      if (dir.lengthSq() < 0.0001) dir.copy(_fwd); else dir.normalize();
      core.lookAt(core.position.clone().add(dir));
      L.last.copy(core.position);
      core.position.copy(next);
      if (o.onStep && o.onStep(core.position, dir, dt, L.last) === false) { L.dead = true; onArrive(core.position.clone()); return false; }
      // 꼬리: 풀 입자
      const tailN = Q ? 2 : 1;
      if (style === 'fire') {
        const fl = core.userData.fl, sz = skill.size;
        if (core.userData.tend) core.userData.tend.rotation.z += dt * (7 + 9 * clamp(skill.charge || 0, 0, 1));
        const w = 0.85 + 0.18 * Math.sin(L.t * 37) + 0.1 * Math.random();
        fl.inner.scale.setScalar(sz * 1.5 * w); fl.outer.scale.setScalar(sz * 2.9 * (1.05 - 0.12 * w));
        if (fl.plume) { fl.plume.scale.set(sz * 1.35 * w, sz * (1.5 + 0.35 * Math.sin(L.t * 29)), 1); fl.plume.material.opacity = 0.5 + 0.18 * w; }
        const back = core.position.clone().addScaledVector(dir, -sz * 0.5);
        const cols = [0xffffff, 0xff7a24, 0xff2a1a, 0xd81a08];
        for (let i = 0; i < tailN + 2; i++) {
          spark(back.clone().add(new THREE.Vector3(rnd(-0.18, 0.18), rnd(-0.18, 0.18), rnd(-0.18, 0.18)).multiplyScalar(sz * 2)), cols[(Math.random() * 4) | 0],
            { vx: -dir.x * rnd(2, 5) + rnd(-0.8, 0.8), vy: rnd(0.6, 2.4), vz: -dir.z * rnd(2, 5) + rnd(-0.8, 0.8), g: -3.5, life: rnd(0.38, 0.62), s: sz * rnd(1.1, 2.1), a: 0.85, bounce: false, shrink: 0.85 });
        }
        if (Math.random() < 0.6) spark(core.position, 0xff6a1a, { vx: rnd(-2.5, 2.5), vy: rnd(1, 3.5), vz: rnd(-2.5, 2.5), g: 3, life: rnd(0.5, 0.8), s: rnd(0.12, 0.22), a: 1, bounce: false, shrink: 0.2 });
        if (Q && Math.random() < 0.4) spark(back, 0x3e342e, { normal: true, vx: rnd(-0.4, 0.4), vy: rnd(0.6, 1.4), vz: rnd(-0.4, 0.4), g: -0.6, life: rnd(0.6, 0.9), s: sz * rnd(1.2, 1.8), a: 0.32, bounce: false, shrink: -1.3 });
      } else if (style === 'frost') {
        core.userData.orbit.rotation.z += dt * (9 + 7 * clamp(skill.charge || 0, 0, 1));
        /* ❄️ ③ 비행 스트레치 맥동 + ④ 궤도 결정 잔상(픽셀 다이아, 풀 상한) */
        core.userData.frostPop = Math.min(1, (core.userData.frostPop || 0) + dt * 5);
        const fp = core.userData.frostPop, stretch = 1 + Math.sin(fp * Math.PI) * 0.35 + Math.sin(L.t * 22) * 0.05;
        core.scale.set(2 - stretch > 0.72 ? 2 - stretch : 0.72, 2 - stretch > 0.72 ? 2 - stretch : 0.72, stretch);
        if (Q && Math.random() < 0.5) pixelSprite(core.position.clone(), FX_PALETTE.frostHi, 1, skill.size * 1.5, 0.32, -dir.x * 1.5, 0.3, -dir.z * 1.5, 4);
        const back = core.position.clone().addScaledVector(dir, -skill.size * 1.2);
        for (let i = 0; i < tailN; i++) {
          spark(back.clone().add(new THREE.Vector3(rnd(-0.25, 0.25), rnd(-0.25, 0.25), rnd(-0.25, 0.25))), Math.random() < 0.5 ? 0xffffff : 0xbfeaff, { vx: rnd(-0.6, 0.6), vy: rnd(-0.2, 0.6), vz: rnd(-0.6, 0.6), g: 3.2, life: rnd(0.45, 0.75), s: rnd(0.1, 0.2), a: 1, bounce: false, shrink: 0.1 });
          spark(back, 0xa8e2ff, { vx: -dir.x * 1.2, vy: 0.2, vz: -dir.z * 1.2, g: 0, life: 0.45, s: skill.size * rnd(1.4, 2.2), a: 0.35, bounce: false, shrink: -0.6 });
        }
      } else
      for (let i = 0; i < tailN; i++) {
        if (style === 'orb') { spark(core.position, skill.glow, { life: 0.8, s: skill.size * rnd(1.8, 3.0), g: -1.5, a: 0.9, bounce: false }); spark(core.position.clone().addScaledVector(dir, -skill.size * 1.6), 0xff8a2a, { life: 0.5, s: skill.size * 1.1, g: 0, a: 0.85, bounce: false }); }
        else if (style === 'pierce') spark(core.position.clone().add(new THREE.Vector3(rnd(-0.3, 0.3), rnd(-0.3, 0.3), rnd(-0.3, 0.3))), skill.glow, { life: 0.65, s: rnd(0.4, 0.9), g: 0, a: 0.8, bounce: false });
        else if (style === 'beam' || style === 'zoltraak') { const bm = core.userData.beam; if (bm) { const w = 0.9 + Math.sin(L.t * 42) * 0.14; bm.outerBeam.scale.x = bm.outerBeam.scale.z = skill.size * 0.62 * w; bm.rings.rotation.z += dt * 9; } spark(core.position.clone().addScaledVector(dir, -skill.size * rnd(1, 4)), style === 'zoltraak' ? (Math.random() < 0.5 ? 0xffffff : skill.col) : (Math.random() < 0.5 ? 0xff8a2a : 0x8a5cff), { life: 0.32, s: skill.size * rnd(0.7, 1.3), g: 0, a: 0.8, bounce: false }); } else spark(core.position, skill.glow, { life: 0.45, s: 0.65, g: 0, a: 0.9, bounce: false });
      }
      if (L.t > 3.4) { L.dead = true; return false; }
      return true;
    };
    L.kill = () => { L.dead = true; };
    L.dispose = () => { scene.remove(core); mats.forEach((m) => m.dispose()); };
    return L;
  }

  /** ⚡ 전격 기본 공격 적중: 하늘에서 내리꽂는 번개 + 사방으로 튀는 전기 아크 + 작은 충격파 */
  function zap(pos, color = 0x9fe6ff, power = 1) {
    const p = pos.clone();
    p.y = Math.max(0.5, Math.min(p.y, 2.2));
    bolt(p, color);
    const n = Math.round((Q ? 7 : 3) * Math.max(0.5, power));
    for (let i = 0; i < n; i++) {
      const a = rnd(0, TAU), len = rnd(0.5, 2.0) * (0.6 + power);
      const mat = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xffffff : color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
      const m = new THREE.Mesh(G.cyl, mat);
      m.scale.set(0.035, len, 0.035);
      m.position.copy(p).addScaledVector(new THREE.Vector3(Math.cos(a), rnd(0.1, 0.6), Math.sin(a)).normalize(), len * 0.5);
      m.lookAt(p.clone().addScaledVector(new THREE.Vector3(Math.cos(a), 0.25, Math.sin(a)), len));
      m.rotateX(Math.PI / 2);
      scene.add(m);
      fx.push({ kind: 'bolt', m, mat, t: 0, dur: rnd(0.12, 0.24) });
    }
    meshFx(G.thinRing, { color, opacity: 0.85 }, p.clone().setY(0.1), { flat: true, scale: 0.4, grow: 1.6 + 2.0 * power, dur: 0.3 });
    for (let i = 0; i < (Q ? 10 : 4); i++) spark(p, i % 2 ? color : 0xffffff, { vx: rnd(-7, 7), vy: rnd(2, 8), vz: rnd(-7, 7), g: 14, life: rnd(0.2, 0.45), s: rnd(0.12, 0.3), a: 1, shrink: 0.4 });
  }

  /** 낙뢰: 갈라지는 빛줄기(가지 포함) */
  function bolt(pos, color = 0xe8f4ff) {
    const grp = new THREE.Group(); const segs = [];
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
        m.visible = false; grp.add(m); segs.push(m); // ⚡ 번개 순차 점등
        if (Q && i === 3 && Math.random() < 0.8) zig(p, p.clone().add(new THREE.Vector3(rnd(-3, 3), -rnd(3, 6), rnd(-3, 3))), 3, w * 0.55);
        prev = p;
      }
    };
    zig(pos.clone().setY(pos.y + 22), pos, 7, 0.09);
    scene.add(grp);
    fx.push({ kind: 'bolt', m: grp, mat, segs, t: 0, dur: 0.34 });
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
    // ☄️ 대기권 불꽃 꼬리: 진행 반대 방향으로 길게 늘어나는 화염 콘 + 하얗게 달아오른 앞면
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xff7a24, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const tail = new THREE.Mesh(G.cone, tailMat);
    tail.scale.set(skill.size * 0.85, skill.size * 7.5, skill.size * 0.85);
    const tailInMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const tailIn = new THREE.Mesh(G.cone, tailInMat);
    tailIn.scale.set(skill.size * 0.45, skill.size * 5, skill.size * 0.45);
    const noseMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const nose = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xfff6d8, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
    nose.scale.setScalar(skill.size * 1.9);
    scene.add(tail, tailIn, nose);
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
      { // 꼬리는 속도 방향 반대로, 떨어질수록 길고 밝게
        const dir = target.clone().sub(start).normalize();
        const back = dir.clone().multiplyScalar(-1);
        const flick = 0.85 + Math.random() * 0.35;
        for (const [tm, len] of [[tail, 7.5], [tailIn, 5]]) {
          tm.position.copy(rock.position).addScaledVector(back, skill.size * len * 0.42 * flick);
          tm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), back);
          tm.scale.y = skill.size * len * flick * (0.55 + k * 0.75);
        }
        tailMat.opacity = 0.35 + k * 0.35; tailInMat.opacity = 0.55 + k * 0.4;
        nose.position.copy(rock.position).addScaledVector(dir, skill.size * 0.7);
        nose.material.opacity = 0.6 + k * 0.4;
      }
      const cols = [0xffffff, 0xff7a24, 0xff2a1a, 0xd81a08];
      for (let i = 0; i < (Q ? 3 : 1); i++) spark(rock.position.clone().add(new THREE.Vector3(rnd(-0.4, 0.4), rnd(-0.4, 0.4), rnd(-0.4, 0.4))), cols[(Math.random() * 4) | 0], { vx: rnd(-1, 1), vy: rnd(0, 2), vz: rnd(-1, 1), life: rnd(0.3, 0.5), s: rnd(1.2, 2.4), g: -2, a: 0.85, bounce: false, shrink: 0.8 });
      if (Math.random() < 0.6) spark(rock.position, 0xffd27a, { vx: rnd(-3, 3), vy: rnd(0, 3), vz: rnd(-3, 3), g: 6, life: 0.7, s: 0.2, a: 1, bounce: false, shrink: 0.2 });
      if (Q) spark(rock.position, 0x3e342e, { normal: true, life: 0.9, s: rnd(1.4, 2.2), g: -1, a: 0.35, bounce: false, shrink: -0.8 });
      if (k >= 1) {
        scene.remove(rock); scene.remove(tail, tailIn, nose); rock.material.dispose(); halo.material.dispose(); tailMat.dispose(); tailInMat.dispose(); nose.material.dispose();
        warn.t = warn.dur;
        onArrive(target.clone());
        return false;
      }
      return true;
    };
    L.kill = () => { L.t = L.dur; };
    L.dispose = () => { scene.remove(rock); scene.remove(tail, tailIn, nose); };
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
    g.position.copy(from); if (g.position.y < 1.1) g.position.y = 1.1; // 공중/거인 높이에서도 참격이 그 높이로 날아가요
    g.rotation.y = Math.atan2(dir.x, dir.z);
    m.rotation.x = m2.rotation.x = -Math.PI / 2 + 0.25;
    m.rotation.z = m2.rotation.z = Math.PI / 2;
    scene.add(g);
    inkStroke(from.clone().setY(Math.max(1.1, from.y)), dir, 4.5); juicySwipe(from.clone().setY(Math.max(1.1, from.y)), 3.4, { yaw: Math.atan2(dir.x, dir.z), color: skill.glow });   // ✏️ 잉크 붓 획 + JUICY 아크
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


  /** 🔥 남아 타는 불길 — 땅에 붙어 일렁이는 불혀·불티·연기 (소드 월드 불의 결을 가볍게)
      · 스프라이트 몇 장을 한 번만 만들고, 매 프레임 크기·밝기만 흔들어요(입자 풀과 같은 결).
      · 동시에 타는 자리는 화질에 따라 2~4곳까지만 (폰에서 렉이 없게) */
  const flamesLive = [];
  function flamePatch(pos, power = 1, dur = 2.2) {
    const cap = Q >= 2 ? 4 : Q ? 3 : 2;
    while (flamesLive.length >= cap) { const old = flamesLive.shift(); old.t = old.dur; }
    const n = Q >= 2 ? 11 : Q ? 8 : 5;
    const R = Math.min(3.8, 1.4 + 1.1 * power);
    const g = new THREE.Group();
    g.position.set(pos.x, 0.02, pos.z);
    const cols = [0xffc258, 0xff8a2a, 0xff5a14, 0xffb040, 0xff7a22];
    const sprites = [], mats = [];
    for (let i = 0; i < n; i++) {
      const m = new THREE.SpriteMaterial({
        map: glow, color: cols[i % cols.length], transparent: true, opacity: 0,
        depthWrite: false, blending: i === 0 ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const sp = new THREE.Sprite(m);
      const a = rnd(0, TAU), rr = Math.sqrt(Math.random()) * R;
      sp.userData = { bx: Math.cos(a) * rr, bz: Math.sin(a) * rr, sc: rnd(0.95, 2.1) * (0.55 + power * 0.45), ph: rnd(0, TAU), rise: rnd(0.35, 1.15) };
      sp.position.set(sp.userData.bx, 0.25, sp.userData.bz);
      sp.scale.setScalar(0.01);
      g.add(sp); sprites.push(sp); mats.push(m);
    }
    scene.add(g);
    const e = { kind: 'flame', m: g, t: 0, dur, sprites, mats, emberT: 0, x: pos.x, z: pos.z, R };
    fx.push(e); flamesLive.push(e);
    return e;
  }

  /** 🔥 화염 폭발: 불기둥 + 불혀가 위로 솟고, 타는 자리가 남아 일렁여요 */
  function fireBurst(pos, power = 1) {
    flashLight(pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xff8a3a, 11 * power, 20 * power, 0.4);
    meshFx(G.sphere, { color: 0xffc04a, opacity: 0.3 }, pos, { scale: 0.3 * power, grow: 1.1 * power, dur: 0.2 });
    meshFx(G.sphere, { color: 0xff5a1a, opacity: 0.4, blending: THREE.NormalBlending }, pos, { scale: 0.5 * power, grow: 1.4 * power, dur: 0.3 });
    meshFx(G.circle, { color: 0x2a1a10, opacity: 0.35, blending: THREE.NormalBlending }, pos.clone().setY(_cy), { flat: true, scale: 1.2 * power, grow: 0.6, dur: 1.6 });
    ring(pos, 0xffa040, 3 + 2.5 * power, 0.5);
    // 흰 충격 고리 + 뜨거운 김 — 맞는 순간이 또렷하게 보여요
    meshFx(G.thinRing, { color: 0xfff4d8, opacity: 0.85 }, pos.clone().setY(0.12), { flat: true, scale: 0.5, grow: 3.4 * power, dur: 0.34 });
    spark(pos.clone().setY(pos.y + 0.7), 0xfff0c0, { g: 0, life: 0.24, s: 1.9 * power, a: 0.34, bounce: false, shrink: -1.4 });
    spark(pos.clone().setY(pos.y + 1.1), 0xff9a3a, { g: 0, life: 0.46, s: 1.4 * power, a: 0.3, bounce: false, shrink: -1.1 });
    // 타는 자리는 잠깐 남아 불혀가 일렁여요 (불 퀄리티의 핵심)
    if (Q > 0) flamePatch(pos, power, 1.7 + 0.5 * power);
    const cols = [0xffffff, 0xff7a24, 0xff2a1a, 0xd81a08];
    const n = Math.round((Q ? 34 : 14) * power);
    for (let i = 0; i < n; i++) {
      const a = rnd(0, TAU), r = rnd(0, 1.2 * power);
      spark(pos.clone().add(new THREE.Vector3(Math.cos(a) * r, rnd(0, 0.6), Math.sin(a) * r)), cols[(Math.random() * 4) | 0],
        { vx: Math.cos(a) * rnd(1, 4), vy: rnd(3, 8) * power, vz: Math.sin(a) * rnd(1, 4), g: -1, life: rnd(0.35, 0.7), s: rnd(0.6, 1.4) * power, a: 0.9, bounce: false, shrink: 0.8 });
    }
    for (let i = 0; i < (Q ? 18 : 6); i++) spark(pos, 0xffd27a, { vx: rnd(-6, 6), vy: rnd(3, 9), vz: rnd(-6, 6), g: 9, life: rnd(0.6, 1.1), s: rnd(0.12, 0.25), a: 1, shrink: 0.2 });
    if (Q) for (let i = 0; i < 8; i++) spark(pos.clone().add(new THREE.Vector3(rnd(-1, 1), rnd(0.5, 1.5), rnd(-1, 1))), 0x40362f, { normal: true, vx: rnd(-0.6, 0.6), vy: rnd(1, 2.2), vz: rnd(-0.6, 0.6), g: -0.4, life: rnd(1, 1.6), s: rnd(1.4, 2.4) * power, a: 0.3, bounce: false, shrink: -1.2 });
    onShake(0.4 + 0.45 * power);
  }

  /** ❄️ 서리 폭발 juicy 8단계 (릴스 DetoueoNkIr/Deff1_AtlFi 원리만):
      ⑤ 착탄 플래시·히트 링 ⑥ 가시 솟음(오버슈트) ⑦ 결정 번짐 물결 ⑧ 산산조각+냉기 잔류.
      발사 팝·스트레치·잔상은 projectile frost 쪽 ①~④. 전부 풀·상한·노출 캡 안. */
  function frostBurst(pos, radius = 2.6) {
    flashLight(pos.clone().add(new THREE.Vector3(0, 1, 0)), pal(FX_PALETTE.arcane), 9, 16, 0.35);
    meshFx(G.thinRing, { color: 0xffffff, opacity: 0.85 }, pos.clone().setY(0.14), { flat: true, scale: 0.4, grow: radius * 1.5, dur: 0.32, spin: 2 });
    pixelSprite(pos.clone().add(new THREE.Vector3(0, 1.1, 0)), FX_PALETTE.frostHi, 1, radius * 1.7, 0.45, 0, 0.8, 0, 3);
    for (let i = 0; i < (Q ? 10 : 5); i++) { const a = rnd(0, TAU); spark(pos.clone().add(new THREE.Vector3(Math.cos(a) * radius * 0.5, rnd(0.2, 1), Math.sin(a) * radius * 0.5)), i % 2 ? 0xffffff : FX_PALETTE.frost, { vx: Math.cos(a) * rnd(3, 6), vy: rnd(2.5, 5.5), vz: Math.sin(a) * rnd(3, 6), g: 7, life: rnd(0.4, 0.8), s: rnd(0.14, 0.3), bounce: true }); }
    const ground = pos.clone().setY(0.06);
    const frost = meshFx(G.circle, { color: 0x8fd4ff, opacity: 0.5, blending: THREE.NormalBlending }, ground, { flat: true, scale: radius * 0.4, grow: radius * 0.75, dur: 1.6 });
    frost.m.renderOrder = 1;
    ring(pos, 0xbfeaff, radius + 1.6, 0.45);
    ring(pos, 0xffffff, radius * 2.3, 0.6); // v69 ④ 충격파
    // v69 아이스 릴스 4단계 ① 땅에 먼저 금: 부채꼴+두 갈래 금이 가시보다 먼저 갈라져요
    { const pts=[]; for(let i=0;i<9;i++){ const a=(i/9)*TAU+rnd(-0.2,0.2), L=radius*rnd(1.1,1.9);
        pts.push(0,0,0, Math.cos(a)*L,0,Math.sin(a)*L);
        const fx=Math.cos(a)*L*0.55, fz=Math.sin(a)*L*0.55, fa=a+rnd(0.4,0.7)*(i%2?1:-1);
        pts.push(fx,0,fz, fx+Math.cos(fa)*L*0.45,0,fz+Math.sin(fa)*L*0.45); }
      const cg=new THREE.BufferGeometry(); cg.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));
      const cracks=new THREE.LineSegments(cg,new THREE.LineBasicMaterial({color:0xeaf7ff,transparent:true,opacity:0.9}));
      cracks.position.copy(pos).setY(0.09); scene.add(cracks);
      fx.push({kind:'cracks',m:cracks,mat:cracks.material,t:0,dur:1.1}); }
    const grp = new THREE.Group();
    grp.position.copy(ground);
    const mat = new THREE.MeshLambertMaterial({ color: 0x5ec4ff, emissive: 0x1a5a8a, transparent: true, opacity: 0.9 });
    const matHi = new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.85, depthWrite: false });
    const n = Q ? 9 : 6;
    const spikes = [];
    for (let i = 0; i <= n; i++) {
      const c = i === n;
      const a = (i / n) * TAU + rnd(-0.2, 0.2), r = c ? 0 : rnd(radius * 0.35, radius * 0.85);
      const h = c ? rnd(2.6, 3.2) : rnd(1.3, 2.2), w = c ? 0.55 : rnd(0.26, 0.4);
      const sp = new THREE.Mesh(G.spike, mat);
      sp.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      sp.rotation.set(c ? 0 : Math.sin(a) * 0.45, rnd(0, TAU), c ? 0 : -Math.cos(a) * 0.45);
      const hi = new THREE.Mesh(G.spike, matHi);
      hi.scale.set(0.45, 0.92, 0.45);
      sp.add(hi);
      sp.userData.full = new THREE.Vector3(w, h * rnd(0.75, 1.35), w); sp.userData.delay = 0.07 + (r / Math.max(0.1, radius)) * 0.28; // v69 ② 가까운 가시부터 차례로 ③ 키 엇갈림
      sp.scale.set(w, 0.01, w);
      grp.add(sp); spikes.push(sp);
    }
    // ❄️ 결정 번짐: 작은 결정들이 물결처럼 바깥으로 차례로 솟아 번져요
    const creep = [];
    const cn = inkN(16);
    for (let i = 0; i < cn; i++) {
      const a = (i / cn) * TAU + rnd(-0.15, 0.15), rr = radius * rnd(0.95, 1.75);
      const cr = new THREE.Mesh(G.spike, i % 3 ? mat : matHi);
      cr.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr);
      cr.rotation.set(Math.sin(a) * 0.55, rnd(0, TAU), -Math.cos(a) * 0.55);
      cr.userData = { h: rnd(0.5, 1.15), w: rnd(0.12, 0.22), delay: (rr / radius - 0.9) * 0.55 };
      cr.scale.set(cr.userData.w, 0.01, cr.userData.w);
      grp.add(cr); creep.push(cr);
    }
    scene.add(grp);
    fx.push({ kind: 'spikes', m: grp, mat, mat2: matHi, spikes, creep, t: 0, dur: 1.5, at: pos.clone() });
    burst(pos, 0xe8f9ff, 14, 0.9);
    onShake(0.55);
  }
  function shatter(at) {
    for (let i = 0; i < (Q ? 18 : 8); i++) spark(at.clone().add(new THREE.Vector3(rnd(-1.6, 1.6), rnd(0.2, 1.8), rnd(-1.6, 1.6))), Math.random() < 0.5 ? 0xffffff : 0xbfeaff, { vx: rnd(-4, 4), vy: rnd(1, 5), vz: rnd(-4, 4), g: 12, life: rnd(0.4, 0.8), s: rnd(0.12, 0.3), a: 1, shrink: 0.3 });
  }

  /** 🛡️ 결계에 맞고 튕겨 나가는 순간: 육각 막이 번쩍이고 불꽃이 반사 방향으로 튀어요 */
  function wardDeflect(pos, out, color = 0xbfeaff) {
    const hex = meshFx(G.hex, { color: pal(color), opacity: 0.85 }, pos, { scale: 0.5, grow: 1.4, dur: 0.32 });
    const hex2 = meshFx(G.hex, { color: FX_PALETTE.rune, opacity: 0.6 }, pos, { scale: 0.32, grow: 1.9, dur: 0.42, spin: 3 }); hex2.m.lookAt(pos.clone().add(out));
    hex.m.lookAt(pos.clone().add(out));
    const rim = meshFx(G.thinRing, { color: 0xffffff, opacity: 0.9 }, pos, { scale: 0.4, grow: 1.8, dur: 0.28 });
    rim.m.lookAt(pos.clone().add(out));
    for (let i = 0; i < (Q ? 16 : 7); i++) {
      const sp = rnd(5, 11);
      spark(pos, Math.random() < 0.4 ? 0xffffff : color, { vx: out.x * sp + rnd(-3, 3), vy: out.y * sp + rnd(0, 4), vz: out.z * sp + rnd(-3, 3), g: 6, life: rnd(0.25, 0.5), s: rnd(0.2, 0.45), a: 1, shrink: 0.5 });
    }
    flashLight(pos, color, 7, 10, 0.2);
    if (ward) wardPulse(color);
    onShake(0.3);
  }

  /** 💨 대시: 지나간 자리에 잔상 빛줄기 */
  function dashTrail(from, to, color = 0xdff6ff) {
    const n = Q ? 14 : 6;
    for (let i = 0; i < n; i++) {
      const k = i / n;
      spark(new THREE.Vector3().lerpVectors(from, to, k).add(new THREE.Vector3(rnd(-0.3, 0.3), rnd(0.3, 1.6), rnd(-0.3, 0.3))), color, { g: 0, life: 0.35 + k * 0.2, s: rnd(0.4, 0.8), a: 0.75, bounce: false, shrink: 0.6 });
    }
    ring(from, color, 2, 0.3);
    focusLines(from.clone().add(new THREE.Vector3(0, 1.1, 0)), color, 2.6, 0.35);   // ✏️ 속도선
    const dn = Q ? 5 : 3;   // 그림자 대시 잔상(픽셀 다이아)
    for (let i = 0; i < dn; i++) { const k = i / dn; pixelSprite(new THREE.Vector3().lerpVectors(from, to, k).add(new THREE.Vector3(0, 1, 0)), color, 1, 1.1 - k * 0.5, 0.4, 0, 0.2, 0, 2); }
  }

  /* ✏️ 만화 잉크 연출 — 선 몇 개로만, calm 단계 상한 안에서 (조용히=절반, 화려하게=더) */
  const inkN = (n) => Math.max(2, Math.round(n * (calm === 'quiet' ? 0.45 : calm === 'flashy' ? 1.3 : 1) * (Q ? 1 : 0.6)));
  function inkGroup(pos, dur, build, spin = 0) {
    if (fx.length > Math.round((Q >= 2 ? 84 : Q ? 56 : 34) * calmMul())) return null;
    const g = new THREE.Group(); g.position.copy(pos);
    const mats = [];
    const bas = (c, op = 0.92) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    build(g, bas);
    scene.add(g);
    const e = { kind: 'ink', m: g, mats, t: 0, dur, spin };
    fx.push(e); return e;
  }
  // 집중선·속도선: 중심에서 뻗는 얇은 검은 선
  function focusLines(pos, color = null, R = 4, dur = 0.45) { color = color ?? inkCol();
    return inkGroup(pos, dur, (g, bas) => {
      const n = inkN(12);   // v61 더 얇고 뾰족하게, 화면 덮지 않게
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rnd(-0.08, 0.08), len = R * rnd(0.5, 1);
        const line = new THREE.Mesh(G.spike, bas(i % 4 === 0 ? color : inkCol(), 0.62));   // 뾰족한 삼각 선
        line.scale.set(0.022, len, 0.014);
        line.position.set(Math.cos(a) * (R * 0.55 + len / 2), Math.sin(a) * (R * 0.55 + len / 2), 0);
        line.rotation.z = a - Math.PI / 2; g.add(line);
      }
    });
  }
  // 만화 컷 프레임: 큰 공격 순간 검은 테두리 사각 컷
  function cutFrame(pos, R = 5, dur = 0.5) {
    if (calm === 'quiet') return null;
    return inkGroup(pos, dur, (g, bas) => {
      const m = bas(inkCol(), 0.88);
      for (const [x, y, w, h] of [[0, R, R * 2.2, 0.05], [0, -R, R * 2.2, 0.05], [-R * 1.1, 0, 0.05, R * 2.1], [R * 1.1, 0, 0.05, R * 2.1]]) {
        const bar = new THREE.Mesh(G.box, m); bar.scale.set(w, h, 0.02); bar.position.set(x, y, 0); g.add(bar);
      }
    });
  }
  // 잉크 붓 획: 굵게 시작해 가늘어지는 먹 궤적 + 먹 번짐 방울
  function inkStroke(pos, dir, len = 5, color = null) { color = color ?? inkCol();
    const e = inkGroup(pos, 0.55, (g, bas) => {
      const n = inkN(7);
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1);
        const segm = new THREE.Mesh(G.box, bas(color, 0.92 - k * 0.4));
        segm.scale.set(len / n * 1.3, 0.34 * (1 - k * 0.85), 0.03);
        segm.position.set((k - 0.5) * len, Math.sin(k * Math.PI) * 0.5, 0);
        segm.rotation.z = 0.35 * (1 - k * 2); g.add(segm);
      }
    });
    if (e) e.m.rotation.y = Math.atan2(dir.x, dir.z) + Math.PI / 2;
    for (let i = 0; i < inkN(6); i++) spark(pos.clone().add(new THREE.Vector3(rnd(-1.6, 1.6), rnd(-0.4, 1), rnd(-1.6, 1.6))), inkCol(), { normal: true, g: 2, life: rnd(0.4, 0.8), s: rnd(0.25, 0.6), a: 0.75, bounce: false, shrink: -0.6 });
    return e;
  }

  /* 🗡️ JUICY 스와이프 (릴스 DemlZDhNoFi 5단계 원리만 재해석, 원본 에셋 없음):
     ① 칼끝 궤적을 스윙 전체 따라가고 ② 손잡이~칼끝 아크를 ③ 리본 메쉬로 채우고
     ④ 꼬리 알파를 0으로 페이드하고 ⑤ 셰이더 줄무늬 타일링+패닝으로 흐르게 해요. 텍스처 파일 0. */
  function juicySwipe(pos, R = 5, o = {}) {
    if (calm === 'quiet' && Math.random() < 0.4) return null;
    const segN = Q ? 28 : 18, a0 = o.a0 ?? -0.4, sweep = o.sweep ?? 2.3;
    const posArr = [], uvArr = [], idx = [];
    for (let i = 0; i <= segN; i++) {
      const u = i / segN, a = a0 + sweep * u;
      const rIn = R * 0.32, rOut = R * (0.92 + Math.sin(u * Math.PI) * 0.18);   // 칼끝이 가장 멀리
      posArr.push(Math.cos(a) * rIn, Math.sin(a) * rIn, 0, Math.cos(a) * rOut, Math.sin(a) * rOut, 0);
      uvArr.push(u, 0, u, 1);
      if (i < segN) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    geo.setIndex(idx);
    const col = new THREE.Color(o.color ?? 0xffb03a), ink = new THREE.Color(inkCol());
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 }, uCol: { value: col }, uInk: { value: ink } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float uT; uniform vec3 uCol; uniform vec3 uInk;
        void main(){
          float head = smoothstep(uT, uT - 0.25, vUv.x);            // 스윙 진행: 머리가 먼저
          float tail = pow(vUv.x, 1.6);                              // 꼬리 알파 0 페이드
          float edge = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
          float flow = 0.72 + 0.28 * sin((vUv.x * 7.0 - uT * 5.0) * 6.2831);   // 타일링+패닝 흐름
          float a = head * tail * edge * flow * (1.0 - uT * 0.55);
          vec3 c = mix(uInk, uCol, vUv.y);                           // 안쪽 먹색→칼끝 빛색 (맵 조화)
          gl_FragColor = vec4(c, a * 0.85);
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos); mesh.rotation.y = o.yaw || 0; mesh.rotation.z = o.roll || 0;
    scene.add(mesh);
    const e = { kind: 'juicy', m: mesh, mats: [mat], geo, t: 0, dur: o.dur ?? 0.42 };
    fx.push(e); return e;
  }
  /* ── 차징: 손(주인공) 쪽으로 빛이 모이고, 발밑 마법진이 커지며, 떨어질 자리에 조준 원 + 포물선 ── */
  const AIM_N = 24;
  const aimArr = new Float32Array(AIM_N * 3);
  const aimGeo = add(new THREE.BufferGeometry());
  aimGeo.setAttribute('position', new THREE.BufferAttribute(aimArr, 3));
  const aimLine = new THREE.Line(aimGeo, add(new THREE.LineDashedMaterial({ color: 0xffe6b0, dashSize: 0.45, gapSize: 0.3, transparent: true, opacity: 0.9, depthWrite: false })));
  aimLine.visible = false; aimLine.frustumCulled = false; scene.add(aimLine);
  const aimRing = new THREE.Mesh(G.thinRing, add(new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide })));
  aimRing.rotation.x = -Math.PI / 2; aimRing.visible = false; scene.add(aimRing);
  const aimDot = new THREE.Mesh(G.circle, add(new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })));
  aimDot.rotation.x = -Math.PI / 2; aimDot.visible = false; scene.add(aimDot);
  const chRing = new THREE.Mesh(G.thinRing, add(new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide })));
  chRing.rotation.x = -Math.PI / 2; chRing.visible = false; scene.add(chRing);
  const chRing2 = new THREE.Mesh(G.disc, add(new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide })));
  chRing2.rotation.x = -Math.PI / 2; chRing2.visible = false; scene.add(chRing2);
  let chT = 0, chFull = false, chLv = 0;
  // 🔥❄️ 차징 구체 리그 — 한 번만 만들어 재사용해요(스킬 멈춤 재발 방지).
  //    불꽃=코어+겉불 셸+촉수, 얼음=결정 코어+궤도 파편+서리 셸. 룬 링은 서로 반대로 돌아요.
  const orb = new THREE.Group(); orb.visible = false; scene.add(orb);
  const orbCore = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ color: 0xfff6d8 }));
  const orbWire = new THREE.Mesh(G.ico, new THREE.MeshBasicMaterial({ color: 0xff7a2a, wireframe: true, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  const orbShell = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff6a1a, transparent: true, opacity: 0.8, depthWrite: false }));
  const orbRingA = new THREE.Mesh(G.torusA, new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
  const orbRingB = new THREE.Mesh(G.torusB, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
  const orbOrbit = new THREE.Group();
  const orbShardMat = new THREE.MeshBasicMaterial({ color: 0xff5a14, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending });
  const orbShards = [];
  for (let i = 0; i < 7; i++) {
    const sh = new THREE.Mesh(G.spike, orbShardMat);
    orbOrbit.add(sh); orbShards.push(sh);
  }
  const orbSun = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffd23e, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); orb.add(orbShell, orbWire, orbRingA, orbRingB, orbOrbit, orbCore, orbSun); // v74 햇빛 반응
  function charge(dt, o) {
    const on = !!(o && o.on);
    aimLine.visible = aimRing.visible = aimDot.visible = chRing.visible = chRing2.visible = on;
    if (!on) { chT = 0; chFull = false; chLv = 0; orb.visible = false; return; }
    chT += dt;
    const lv = o.level, col = o.col || 0xffe6b0;
    const deep = new THREE.Color(col).multiplyScalar(0.8);
    [aimLine, aimRing, aimDot, chRing, chRing2].forEach((m) => m.material.color.copy(lv >= 0.999 ? new THREE.Color(0xff6a2a) : deep));
    // 발밑 마법진
    const hand = o.from.clone().setY(o.from.y + 1.4); // v74 hand 먼저(기존 TDZ 오류) + 공중 높이 유지
    chRing.position.set(o.from.x, Math.max(0.07, o.from.y + 0.07), o.from.z); chRing2.position.copy(chRing.position);
    chRing.scale.setScalar(0.9 + lv * 1.1 + Math.sin(chT * 10) * 0.05); chRing.rotation.z += dt * (2 + lv * 6);
    chRing.material.opacity = 0.55 + lv * 0.45;   // ✏️ 차징할수록 선이 굵고 진하게 (링 스케일+불투명도)
    if (lv > 0.55 && Math.random() < dt * (calm === 'quiet' ? 3 : 7)) spark(hand.clone().add(new THREE.Vector3(rnd(-0.9, 0.9), rnd(-0.5, 0.9), rnd(-0.9, 0.9))), inkCol(), { normal: true, g: 0, life: 0.32, s: 0.16 + lv * 0.3, a: 0.8, bounce: false, shrink: 0.2 }); // 떨리는 먹선
    chRing2.scale.setScalar(0.8 + lv * 1.0); chRing2.rotation.z -= dt * (1.5 + lv * 4);
    chRing2.material.opacity = 0.12 + lv * 0.25;
    // 빛이 손 쪽으로 모여요
    const n = (Q ? 2 : 1) + Math.round(lv * (Q ? 3 : 1));
    for (let i = 0; i < n; i++) {
      const a = rnd(0, TAU), r = rnd(1.4, 2.4);
      spark(hand.clone().add(new THREE.Vector3(Math.cos(a) * r, rnd(-1, 1.2), Math.sin(a) * r)), Math.random() < 0.3 ? 0xffffff : col, { life: 0.5, s: rnd(0.18, 0.36) * (1 + lv), a: 0.9, attract: hand, bounce: false, shrink: 0.2 });
    }
    if (lv >= 0.999 && !chFull) { chFull = true; burst(hand, 0xffffff, 10, 0.6); ring(o.from, col, 3.2, 0.35); }
    // 구체: 손 앞에 떠서 단계적으로 커져요 (delta-time 보간이라 프레임이 흔들려도 부드러워요)
    if (o.key === 'fire' || o.key === 'frost') {
      const fire = o.key === 'fire';
      chLv += (lv - chLv) * Math.min(1, dt * 9);
      const e = chLv * chLv * (3 - 2 * chLv);
      const dirv = o.to.clone().sub(hand).setY(0);
      if (dirv.lengthSq() < 0.01) dirv.set(0, 0, -1); dirv.normalize();
      const fpK0 = clamp(o.fp || 0, 0, 1); const R = (0.3 + 0.68 * e) * (1 - 0.72 * fpK0);
      orb.visible = true;
      const fpK = clamp(o.fp || 0, 0, 1);
      orb.position.copy(hand).addScaledVector(dirv, 0.75 + 0.35 * e + fpK * 0.85);
      orb.position.y += 0.22 - fpK * 0.16 + Math.sin(chT * 6) * 0.05 + (fire ? 0 : 0.08);
      orbCore.scale.setScalar(R * (fire ? 0.34 + 0.3 * e : 0.16 + 0.34 * e) * (1 + 0.07 * Math.sin(chT * (10 + 14 * e))));   // 빚기 단계 완성
      orbCore.material.color.setHex(fire ? 0xffa63e : 0x9fdcff);
      orbWire.scale.setScalar(R * 1.12);
      orbWire.rotation.y += dt * (1.6 + 4.5 * e); orbWire.rotation.x += dt * (0.9 + 2.4 * e);
      orbWire.material.color.setHex(fire ? 0xff7a2a : 0x7fd0ff);
      orbWire.material.opacity = 0.35 + 0.4 * e;
      orbShell.scale.setScalar(R * (fire ? 3.4 : 2.7) * (1 - 0.55 * fpK));
      orbShell.material.color.setHex(fire ? 0xff6a1a : 0x9fe4ff);
      orbShell.material.opacity = (fire ? 0.62 + 0.3 * e : 0.4 + 0.35 * e) * (1 - 0.45 * fpK);
      orbRingA.scale.setScalar(R * (fire ? 0.8 + 0.25 * e : 1.55 - 0.55 * e)); orbRingB.scale.setScalar(R * (fire ? 0.62 + 0.2 * e : 1.25 - 0.4 * e));   // ❄️ 고리→결정
      orbRingA.rotation.x += dt * (2.2 + 5 * e); orbRingA.rotation.y -= dt * (1.4 + 3 * e);
      orbRingB.rotation.x -= dt * (1.8 + 4 * e); orbRingB.rotation.z += dt * (2.6 + 5 * e);
      orbRingA.material.color.setHex(fire ? 0xffd27a : 0xbfeaff);
      orbOrbit.rotation.z += dt * (3 + 8 * e); orbOrbit.rotation.x = 0.5;
      orbShardMat.color.setHex(fire ? 0xe8480c : 0xe8f9ff);
      const wantBlend = fire ? THREE.NormalBlending : THREE.AdditiveBlending;
      if (orbShardMat.blending !== wantBlend) { orbShardMat.blending = wantBlend; orbShardMat.needsUpdate = true; }
      orbShardMat.opacity = 0.45 + 0.45 * e;
      orbShards.forEach((sh, i) => {
        const a = (i / orbShards.length) * TAU;
        const rr = R * (1.05 + 0.35 * e);
        sh.position.set(Math.cos(a) * rr, Math.sin(a) * rr, fire ? -R * 0.3 : 0);
        if (fire) { sh.scale.set(R * 0.2, R * (0.7 + 1.05 * e), R * 0.2); sh.rotation.set(Math.PI / 2 + Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6); }
        else { sh.scale.set(R * 0.2, R * (0.55 + 0.9 * e), R * 0.2); sh.rotation.set(0, 0, a - Math.PI / 2); }
      });
      orbSun.scale.setScalar(R * (2.2 + 3.2 * e) * (1 + 0.18 * Math.sin(chT * 16))); orbSun.material.opacity = 0.25 + 0.65 * e; orbSun.material.color.setHex(fire ? 0xffb02e : 0xbfeaff); if (e > 0.65) onShake(0.012 * e);
    } else orb.visible = false;
    // 조준: 떨어질 자리 + 포물선
    const to = o.to, r0 = o.radius || 2;
    aimRing.position.set(to.x, Math.max(0.09, to.y - 0.95), to.z); // v74 조준 링은 상대 발밑 높이 aimRing.scale.setScalar(r0 * (0.9 + 0.1 * Math.sin(chT * 8)));
    aimDot.position.set(to.x, Math.max(0.08, to.y - 0.96), to.z); aimDot.scale.setScalar(r0 * 0.85); aimDot.rotation.z += dt;
    const from = hand, h = 1.5 + from.distanceTo(to) * 0.12;
    for (let i = 0; i < AIM_N; i++) {
      const k = i / (AIM_N - 1);
      aimArr[i * 3] = from.x + (to.x - from.x) * k;
      aimArr[i * 3 + 1] = from.y + (to.y - from.y) * k + Math.sin(k * Math.PI) * h * 0.45; // v74 궤적이 땅으로 떨어지지 않고 상대에게 직접
      aimArr[i * 3 + 2] = from.z + (to.z - from.z) * k;
    }
    aimGeo.attributes.position.needsUpdate = true;
    aimLine.computeLineDistances();
  }

  /** 블랙홀: 검은 사건의 지평선 + 광자 고리 + 도는 강착원반 + 빨려드는 입자. 끝나면 boom()
      · 소드 월드의 검은 핵 + 두 빛 고리 결에, 강착원반(가벼운 텍스처 한 장)과 광자 고리를 더했어요.
      · 텍스처·기하는 한 번만 만들고 재질만 시전마다 새로 만들어 버려요(쌓이지 않아요). */
  function blackhole(center, skill, hold, onTick, onBoom) {
    const sz = clamp((skill.splash || 7.5) / 5.6, 1, 1.9);
    const grp = new THREE.Group();
    grp.position.copy(center);
    const mats = [];
    const mat = (o) => { const m = new THREE.MeshBasicMaterial(Object.assign({ transparent: true, depthWrite: false, side: THREE.DoubleSide }, o)); mats.push(m); return m; };
    const smat = (o) => { const m = new THREE.SpriteMaterial(Object.assign({ map: glow, transparent: true, depthWrite: false }, o)); mats.push(m); return m; };
    // 사건의 지평선 — 빛도 못 나오는 검은 핵
    const core = new THREE.Mesh(G.sphere, mat({ color: 0x05020b }));
    core.scale.setScalar(1.05 * sz);
    // 사건의 지평선을 감싸 도는 광자 고리 (늘 카메라를 보는 스프라이트라 어느 각도에서도 링으로 보여요)
    const photon = new THREE.Sprite(smat({ map: getRingTex(THREE), color: 0xdcc4ff, opacity: 0, blending: THREE.AdditiveBlending }));
    photon.scale.setScalar(3.5 * sz);
    // 강착원반 두 장 — 안쪽은 뜨겁게(흰·주황), 바깥은 보랏빛으로 기울어 돌아요
    const diskA = new THREE.Mesh(G.disk, mat({ map: getDiskTex(THREE), color: 0xffa060, opacity: 0, blending: THREE.NormalBlending }));
    diskA.rotation.set(-Math.PI / 2 + 0.5, 0, 0);
    diskA.scale.setScalar(3.4 * sz);
    const diskB = new THREE.Mesh(G.disk, mat({ map: getDiskTex(THREE), color: 0x7a4cff, opacity: 0, blending: THREE.NormalBlending }));
    diskB.rotation.set(-Math.PI / 2 - 0.44, 0, 1.3);
    diskB.scale.setScalar(2.5 * sz);
    // 소드 월드와 같은 두 빛 고리 (보라 1.25 · 하늘 1.7)
    const r1 = new THREE.Mesh(G.torusA, mat({ color: 0xc9a2ff, opacity: 0.85, blending: THREE.AdditiveBlending }));
    const r2 = new THREE.Mesh(G.torusB, mat({ color: 0x9fe4ff, opacity: 0.55, blending: THREE.AdditiveBlending }));
    r1.rotation.x = Math.PI / 2.6; r2.rotation.x = -Math.PI / 3.1;
    r1.scale.setScalar(1.35 * sz); r2.scale.setScalar(1.3 * sz);
    // 주위를 삼키는 어두운 기운 + 보랏빛 테
    const aura = new THREE.Sprite(smat({ color: 0x1a0830, opacity: 0.8 }));
    aura.scale.setScalar(6.2 * sz);
    const rim = new THREE.Sprite(smat({ map: getRingTex(THREE), color: 0xc9a2ff, opacity: 0.35, blending: THREE.AdditiveBlending }));
    rim.scale.setScalar(4.4 * sz);
    // 다겹 마법진 — 금·보라·하늘 고리와 룬 눈금이 서로 반대로 돌아요
    const magic = new THREE.Group(); magic.rotation.x = Math.PI / 2.35;
    const magicRings = [];
    [[0xffd27a, 1.9], [0xb89bff, 1.55], [0x9fe4ff, 1.18]].forEach(([c, rr], i) => {
      const mr = new THREE.Mesh(i % 2 ? G.torusB : G.torusA, mat({ color: c, opacity: 0.85, blending: THREE.AdditiveBlending }));
      mr.scale.setScalar(rr * sz); magic.add(mr); magicRings.push(mr);
    });
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * TAU, rune = new THREE.Mesh(G.box, mat({ color: i % 2 ? 0xffe9a8 : 0xffffff, opacity: 0.9, blending: THREE.AdditiveBlending }));
      rune.scale.set(0.07 * sz, 0.24 * sz, 0.04);
      rune.position.set(Math.cos(a) * 2.15 * sz, Math.sin(a) * 2.15 * sz, 0); rune.rotation.z = a + Math.PI / 2;
      magic.add(rune);
    }
    // ✏️ 먹물 소용돌이 팔 — 검은 먹 선이 나선으로 감겨 들어가요
    const inkArms = new THREE.Group();
    for (let i = 0; i < inkN(10); i++) {
      const a = (i / 10) * TAU;
      const arm = new THREE.Mesh(G.box, mat({ color: 0x0a0614, opacity: 0.9 }));
      arm.scale.set(2.4 * sz, 0.09 * sz, 0.03);
      arm.position.set(Math.cos(a) * 2.5 * sz, Math.sin(a) * 2.5 * sz, 0.1);
      arm.rotation.z = a + 0.85; inkArms.add(arm);
    }
    grp.add(aura, rim, diskB, diskA, photon, r1, r2, magic, inkArms, core);
    // 🪨 주변 잔해가 나선으로 빨려 들어가며 찌그러져 압축돼요 (바위·나무·보라 결정)
    const chunkMats = [0x8a7a68, 0x6a4a32, 0x9b6bff, 0x5a4632].map((c) => { const m = new THREE.MeshLambertMaterial({ color: c, emissive: c === 0x9b6bff ? 0x2a0a55 : 0x000000 }); mats.push(m); return m; });
    const chunks = [];
    for (let i = 0; i < inkN(15); i++) {
      const m = new THREE.Mesh(G.ico, chunkMats[i % chunkMats.length]);
      grp.add(m);
      chunks.push({ m, a: rnd(0, TAU), r: rnd(2.2, 5.2), y: rnd(-1.6, 1.6), sp: rnd(1.6, 3.2), s: rnd(0.14, 0.42) * sz, ph: rnd(0, TAU) });
    }
    let suckRingT = 0;
    grp.scale.setScalar(0.4);
    scene.add(grp);
    // 땅에 드리운 그림자(어디에 생겼는지 보이게)
    const shadow = new THREE.Mesh(G.circle, new THREE.MeshBasicMaterial({ color: 0x1a0a2a, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.set(center.x, 0.07, center.z);
    scene.add(shadow);
    const swirl = meshFx(G.disc, { color: 0x4a2288, opacity: 0.28, blending: THREE.NormalBlending }, center.clone().setY(0.09), { flat: true, scale: skill.splash, dur: hold + 0.2, spin: 3 });
    const attract = center.clone();
    const L = { t: 0, boomed: false, rig: { mats, sz } };
    // 열릴 때 한 번 번쩍 — '열렸다'는 게 또렷하게
    flashLight(center.clone(), 0xb98cff, 16, 26, 0.35);
    meshFx(G.thinRing, { color: 0xe8d8ff, opacity: 0.8 }, center.clone(), { scale: 0.6, grow: 2.6 * sz, dur: 0.32 });
    L.update = (dt) => {
      L.t += dt;
      const k = Math.min(1, L.t / hold);
      const grow = Math.min(1, L.t / 0.35);
      const gs = 0.42 + grow * 0.6;
      grp.scale.setScalar(gs * (1 + 0.03 * Math.sin(L.t * 11)));
      photon.scale.setScalar((3.3 + 0.22 * Math.sin(L.t * 7.5)) * sz);
      photon.material.opacity = (0.5 + 0.22 * Math.sin(L.t * 5.2) + k * 0.18) * (0.7 + grow * 0.3);
      diskA.rotation.z += dt * (2.6 + k * 3.4);
      diskB.rotation.z -= dt * (1.7 + k * 2.4);
      diskA.material.opacity = 0.8 + 0.08 * Math.sin(L.t * 6.1);
      diskB.material.opacity = 0.5 + 0.08 * Math.sin(L.t * 4.3 + 1.1);
      r1.rotation.z += dt * (3.4 + k * 4); r2.rotation.z -= dt * (2.2 + k * 3);
      magic.rotation.z += dt * (1.6 + k * 2.2);
      inkArms.rotation.z -= dt * (2.4 + k * 3.6);   // 먹물 소용돌이 회전
      magicRings.forEach((mr, i) => { mr.rotation.z += dt * (i % 2 ? -2.8 : 2.1) * (1 + k); mr.material.opacity = 0.55 + 0.35 * grow; });
      core.rotation.y += dt * 1.2;
      rim.material.opacity = 0.28 + 0.16 * (0.5 + 0.5 * Math.sin(L.t * 9)) + k * 0.2;
      shadow.material.opacity = 0.35 * grow; shadow.scale.setScalar(skill.splash * 0.55 * grow);
      // 나선 팔: 바깥(공중·땅)에서 핵으로 휘감겨 들어가는 빛
      const n = Q ? 6 : 3;
      for (let i = 0; i < n; i++) {
        const a = L.t * 5 + (i / n) * TAU + rnd(-0.3, 0.3), r = rnd(skill.splash * 0.45, skill.splash * 1.05);
        const low = Math.random() < 0.4;
        const c = [0xc9a2ff, 0x9fe4ff, 0xffd8a8, 0xffffff][(Math.random() * 4) | 0];
        spark(new THREE.Vector3(center.x + Math.cos(a) * r, low ? rnd(0.1, 0.6) : center.y + rnd(-1.8, 1.8), center.z + Math.sin(a) * r), c,
          { life: 1.1, s: rnd(0.2, 0.5), a: 0.95, attract, bounce: false, shrink: 0.4 });
      }
      // 땅에서 흙먼지가 빨려 올라가요
      if (Math.random() < (Q ? 0.6 : 0.25)) spark(new THREE.Vector3(center.x + rnd(-2.4, 2.4), 0.2, center.z + rnd(-2.4, 2.4)), 0x8a7a68, { normal: true, life: 0.9, s: rnd(0.5, 1), a: 0.4, attract, bounce: false, shrink: 0.5 });
      // 가끔 테두리가 번쩍 — 중력 렌즈로 빛이 휘는 느낌
      if (Math.random() < dt * 3.5) spark(new THREE.Vector3(center.x + rnd(-1.2, 1.2) * sz, center.y + rnd(-1, 1) * sz, center.z + rnd(-1.2, 1.2) * sz), 0xffffff, { g: 0, life: 0.16, s: rnd(1.4, 2.6) * sz, a: 0.5, bounce: false, shrink: 0.6 });
      // 잔해 소용돌이: 가까워질수록 빨라지고 납작하게 찌그러지며 핵에 삼켜져요
      for (const c of chunks) {
        c.a += dt * c.sp * (1.1 + (5.2 - c.r) * 0.55 + k * 1.6);
        c.r -= dt * (0.55 + k * 1.5 + (5.2 - c.r) * 0.35);
        c.y *= Math.max(0, 1 - dt * 0.9);
        if (c.r < 0.55) { c.r = rnd(4.2, 5.6); c.a = rnd(0, TAU); c.y = rnd(-1.8, 1.8); }
        const sq = clamp(c.r / 5.2, 0.08, 1);   // 압축률
        c.m.position.set(Math.cos(c.a) * c.r * sz, c.y * sz + Math.sin(L.t * 3 + c.ph) * 0.12, Math.sin(c.a) * c.r * sz);
        c.m.scale.set(c.s * (0.3 + sq * 0.7) * (1.9 - sq), c.s * (0.22 + sq * 0.78), c.s * (0.3 + sq * 0.7));
        c.m.rotation.x += dt * 4; c.m.rotation.y += dt * 3.2;
        c.m.visible = grow > 0.15;
      }
      // 압축 링: 바깥 고리가 안으로 오그라들며 삼켜져요
      suckRingT -= dt;
      if (suckRingT <= 0 && grow > 0.4) {
        suckRingT = calm === 'quiet' ? 0.8 : 0.45;
        const rr = meshFx(G.thinRing, { color: 0xc9a2ff, opacity: 0.55 }, center.clone(), { scale: skill.splash * 0.95, grow: -skill.splash * 0.8, dur: 0.55, spin: 5 });
        rr.m.rotation.x = Math.PI / 2.4;
      }
      if (onTick) onTick(dt, k);
      if (L.t >= hold && !L.boomed) {
        L.boomed = true;
        L.dispose();
        flashLight(center.clone(), skill.col, 22, 34, 0.5);
        meshFx(G.sphere, { color: 0xffffff, opacity: 0.85 }, center, { scale: 0.4, grow: 2.2, dur: 0.18 });
        meshFx(G.sphere, { color: skill.col, opacity: 0.6 }, center, { scale: 0.6, grow: skill.splash * 0.9, dur: 0.4 });
        const air = meshFx(G.thinRing, { color: 0x9fe4ff, opacity: 0.9 }, center.clone(), { scale: 0.8, grow: skill.splash * 1.8, dur: 0.5 });
        air.m.rotation.x = Math.PI / 2.6;
        meshFx(G.ring, { color: 0xffffff, opacity: 0.9 }, center.clone().setY(0.15), { flat: true, scale: 0.8, grow: skill.splash * 1.7, dur: 0.6 });
        burst(center, skill.col, 40, 2);
        burst(center, 0x9fe4ff, 18, 1.6);
        burst(center, 0xffffff, 14, 1.3);
        onShake(1.5);
        if (onBoom) onBoom(center.clone());
        return false;
      }
      return true;
    };
    L.kill = () => { L.t = hold; };
    L.dispose = () => {
      if (!grp.parent) return;
      scene.remove(grp); scene.remove(shadow);
      shadow.material.dispose();
      mats.forEach((m) => m.dispose()); mats.length = 0;
      swirl.t = swirl.dur;
    };
    return L;
  }

  /** 건물 파편 먼지 (블록이 실제로 날아가니 여기선 먼지·불티만) */
  function debris(pos, color = 0xb8a892, n = 22) {
    burst(pos, color, Math.round(n * 1.05), 1.9);
    if (Q) for (let i = 0; i < 8; i++) spark(pos.clone().add(new THREE.Vector3(rnd(-2, 2), rnd(0, 2), rnd(-2, 2))), 0x9a8a78, { vy: rnd(0.5, 2), g: -0.5, life: 1.4, s: rnd(1.5, 3), a: 0.35, shrink: -0.8, bounce: false });
    ring(pos, 0xffe0a8, 8.5, 0.85);
    ring(pos, 0xffffff, 5.5, 0.55);
    onShake(1);
  }

  /* ── 매 프레임 ── */
  /* 🪟 차원 균열 — 공간이 살짝 깨진 듯한 지그재그 균열선 + 떠다니는 유리 조각.
     움켜쥠(보라)·콘(붉음)이 공유해요. 절차적 얇은 막대·팔면체만, 조용히 단계에선 개수 축소. */
  function dimCrack(R, col, mats) {
    const g = new THREE.Group();
    const lineM = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const darkM = new THREE.MeshBasicMaterial({ color: 0x05030d, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
    const shardM = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    mats.push(lineM, darkM, shardM);
    const n = inkN(9);
    for (let i = 0; i < n; i++) {
      let a = (i / n) * TAU + rnd(-0.25, 0.25), r = R * rnd(0.5, 0.72);
      let x = Math.cos(a) * r, y = Math.sin(a) * r;
      const segs = 3;
      for (let j = 0; j < segs; j++) {
        const len = R * rnd(0.16, 0.3) * (1 - j * 0.22);
        const na = a + rnd(-0.55, 0.55);
        const nx = x + Math.cos(na) * len, ny = y + Math.sin(na) * len;
        for (const [m, w] of [[darkM, 0.045], [lineM, 0.018]]) {
          const seg = new THREE.Mesh(G.box, m);
          seg.scale.set(len, R * w, 0.02);
          seg.position.set((x + nx) / 2, (y + ny) / 2, j === 0 ? 0.03 : 0.02);
          seg.rotation.z = Math.atan2(ny - y, nx - x);
          g.add(seg);
        }
        if (j === 1 && Math.random() < 0.7) {   // 가지 균열
          const ba = na + (Math.random() < 0.5 ? 0.9 : -0.9), bl = len * 0.55;
          const br = new THREE.Mesh(G.box, lineM);
          br.scale.set(bl, R * 0.012, 0.02);
          br.position.set(x + Math.cos(ba) * bl / 2, y + Math.sin(ba) * bl / 2, 0.02);
          br.rotation.z = ba; g.add(br);
        }
        x = nx; y = ny; a = na;
      }
    }
    const shards = [];
    for (let i = 0; i < inkN(11); i++) {
      const sh = new THREE.Mesh(G.shard, i % 3 ? shardM : lineM);
      const sc = R * rnd(0.05, 0.13);
      sh.scale.set(sc, sc * rnd(1.4, 2.2), sc * 0.25);
      sh.userData = { a: rnd(0, TAU), r: R * rnd(0.75, 1.3), sp: rnd(0.15, 0.5) * (Math.random() < 0.5 ? -1 : 1), ph: rnd(0, TAU), sc };
      g.add(sh); shards.push(sh);
    }
    return { g, shards, lineM, shardM };
  }
  function stepDimCrack(dc, dt, t, open) {
    if (!dc) return;
    dc.g.visible = open > 0.02;
    dc.lineM.opacity = 0.9 * open * (0.75 + 0.25 * Math.sin(t * 13));
    dc.shardM.opacity = 0.55 * open;
    for (const sh of dc.shards) {
      const u = sh.userData; u.a += dt * u.sp;
      sh.position.set(Math.cos(u.a) * u.r, Math.sin(u.a) * u.r + Math.sin(t * 2.2 + u.ph) * u.sc * 0.6, Math.sin(u.ph + t * 0.7) * u.sc * 1.6);
      sh.rotation.x += dt * 1.4; sh.rotation.y += dt * 1.1;
      const k = Math.max(0.01, open); sh.scale.set(u.sc * k, u.sc * 1.8 * k, u.sc * 0.25 * k);
    }
  }

  /* 🌑 공허의 움켜쥠 — 검은 포털 + 거대한 팔(상완·전완·손바닥·손가락 마디, 절차적 도형만)
     동시 1개 상한, 파티클은 풀 상한 안에서만. onGrip(세기)은 조이는 순간 두 번 불려요. */
  let voidLive = null;
  function voidGrip(pos, R = 4, o = {}) {
    if (voidLive) { voidLive.t = voidLive.dur; }
    const g = new THREE.Group(); g.position.copy(pos);
    const mats = [];
    const mat = (c, op = 1) => { const m = new THREE.MeshLambertMaterial({ color: c, transparent: op < 1, opacity: op }); mats.push(m); return m; };
    const skin = mat(0xd9a077), skin2 = mat(0xc98a5e), claw = mat(0xf3e2d4), sleeve = mat(0x2a1a4a), tendon = mat(0xb57a52);
    const portal = new THREE.Group();
    portal.position.set(-R * 1.15, R * 1.55, -R * 0.4);
    const disc = new THREE.Mesh(G.circle, new THREE.MeshBasicMaterial({ color: 0x05030d, transparent: true, opacity: 0.96, side: THREE.DoubleSide, depthWrite: false }));
    mats.push(disc.material); disc.scale.setScalar(R * 0.95);
    const ring1 = new THREE.Mesh(G.torusA, new THREE.MeshBasicMaterial({ color: 0x9b6bff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    mats.push(ring1.material); ring1.scale.setScalar(R * 0.78);
    const ring2 = new THREE.Mesh(G.torusB, ring1.material); ring2.scale.setScalar(R * 0.62); ring2.rotation.x = 0.7;
    portal.add(disc, ring1, ring2);
    const dc = dimCrack(R * 0.95, 0xb98cff, mats);   // 🪟 차원이 살짝 깨지며 조각이 떠다녀요
    portal.add(dc.g);
    portal.rotation.set(0.5, 0.65, 0.2);
    g.add(portal);
    // 팔: 포털에서 대상 위 손바닥까지 두 마디
    const arm = new THREE.Group(); g.add(arm);
    const limb = (a, b, r, m) => {
      const d = b.clone().sub(a), len = d.length();
      const mesh = new THREE.Mesh(G.cyl, m);
      mesh.scale.set(r, len, r);
      mesh.position.copy(a).addScaledVector(d, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      arm.add(mesh); return mesh;
    };
    const shoulder = portal.position.clone();
    const elbow = new THREE.Vector3(-R * 0.55, R * 1.25, -R * 0.15);
    const wrist = new THREE.Vector3(0, R * 0.92, 0);
    limb(shoulder, elbow, R * 0.34, sleeve);   // 소매
    limb(elbow, wrist, R * 0.25, skin);
    limb(elbow.clone().lerp(wrist, 0.12), elbow.clone().lerp(wrist, 0.3), R * 0.3, sleeve);   // 소매 끝단
    const joint = (p, r, m) => { const s = new THREE.Mesh(G.sphere, m); s.scale.setScalar(r); s.position.copy(p); arm.add(s); return s; };
    joint(elbow, R * 0.32, skin); joint(wrist, R * 0.27, skin2);
    const palm = new THREE.Mesh(G.sphere, skin2);
    palm.scale.set(R * 0.62, R * 0.34, R * 0.62); palm.position.set(0, R * 0.82, 0); arm.add(palm);
    for (let i = 0; i < 4; i++) {   // 손등 힘줄 음영선
      const td = new THREE.Mesh(G.cyl, tendon);
      td.scale.set(R * 0.035, R * 0.55, R * 0.035);
      td.position.set((i - 1.5) * R * 0.18, R * 1.08, (i - 1.5) * R * 0.1);
      td.rotation.z = 0.5; td.rotation.x = (i - 1.5) * 0.22; arm.add(td);
    }
    // 손가락 5개 × 2마디 — 조일 때 안쪽으로 말려요
    const fingers = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.5;
      const base = new THREE.Group();
      base.position.set(Math.cos(a) * R * 0.52, R * 0.78, Math.sin(a) * R * 0.52);
      base.rotation.y = -a;
      const seg1 = new THREE.Mesh(G.cyl, skin);
      seg1.scale.set(R * 0.13, R * 0.62, R * 0.13); seg1.position.set(R * 0.28, -R * 0.28, 0); seg1.rotation.z = 0.85;
      const knuckle = new THREE.Group(); knuckle.position.set(R * 0.52, -R * 0.55, 0);
      const seg2 = new THREE.Mesh(G.cyl, skin2);
      seg2.scale.set(R * 0.11, R * 0.55, R * 0.11); seg2.position.set(R * 0.1, -R * 0.26, 0); seg2.rotation.z = 0.35;
      const kn = new THREE.Mesh(G.sphere, skin2); kn.scale.setScalar(R * 0.14); kn.position.set(0, 0, 0); knuckle.add(kn);
      const tip = new THREE.Mesh(G.sphere, skin);   // 손가락 끝
      tip.scale.set(R * 0.11, R * 0.16, R * 0.11); tip.position.set(R * 0.02, -R * 0.58, 0);
      const nail = new THREE.Mesh(G.box, claw);   // 손톱
      nail.scale.set(R * 0.09, R * 0.16, R * 0.03); nail.position.set(R * 0.1, -R * 0.6, 0); nail.rotation.z = 0.3; knuckle.add(nail);
      const clawTip = new THREE.Mesh(G.cone, tendon);   // 무서운 발톱 끝
      clawTip.scale.set(R * 0.07, R * 0.3, R * 0.07); clawTip.position.set(R * 0.04, -R * 0.78, 0); clawTip.rotation.x = Math.PI; knuckle.add(clawTip);
      const vein = new THREE.Mesh(G.cyl, tendon);   // 손가락 핏줄 음영
      vein.scale.set(R * 0.03, R * 0.5, R * 0.03); vein.position.set(R * 0.34, -R * 0.24, R * 0.08); vein.rotation.z = 0.85; base.add(vein);
      knuckle.add(seg2, tip); base.add(seg1, knuckle); arm.add(base);
      fingers.push({ base, knuckle, i });
    }
    scene.add(g);
    for (let i = 0; i < 5; i++) {   // 손등 관절 혹
      const a = (i / 5) * TAU + 0.5;
      const bump = new THREE.Mesh(G.sphere, skin2);
      bump.scale.setScalar(R * 0.15); bump.position.set(Math.cos(a) * R * 0.5, R * 1.02, Math.sin(a) * R * 0.5); arm.add(bump);
    }
    const e = { kind: 'voidgrip', m: g, mats, portal, ring1, ring2, arm, fingers, dc, t: 0, dur: 2.7, R, pos: pos.clone(), grips: 0, onGrip: o.onGrip || null };
    fx.push(e); voidLive = e;
    flashLight(pos.clone().add(new THREE.Vector3(0, R, 0)), 0x9b6bff, 7, 20, 0.5);
    return e;
  }
  function stepVoidGrip(e, dt) {
    const t = e.t, R = e.R;
    const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const open = ease(t / 0.45), reach = ease((t - 0.35) / 0.75);
    const squeeze = ease((t - 1.1) / 0.55) * (t > 2.05 ? Math.max(0, 1 - (t - 2.05) / 0.4) : 1);
    const fade = t > 2.3 ? Math.max(0, 1 - (t - 2.3) / 0.4) : 1;
    e.portal.scale.setScalar(Math.max(0.01, open * fade * 2.3));   // 포털 훨씬 크게
    e.ring1.rotation.z += dt * 2.6; e.ring2.rotation.z -= dt * 3.4;
    stepDimCrack(e.dc, dt, t, open * fade);   // 균열 조각이 떠다니며 반짝여요
    // 팔은 포털 쪽에서 밀려 나와 대상을 덮어요 (예비동작 → 뻗기)
    const back = (1 - reach) * R * 1.6;
    e.arm.position.set(-back * 0.8, back * 0.75 + Math.sin(t * 9) * 0.03 * squeeze, -back * 0.3);
    e.arm.scale.setScalar(Math.max(0.01, (0.35 + 0.65 * reach) * (0.6 + 0.4 * fade) * 2.7));   // 차원 손 5배급 크기(부피 기준)
    for (const f of e.fingers) {
      // 🖐️ 관절이 하나씩 펴지며 나와요: 웅크린 손가락이 순서대로 펼쳐진 뒤 움켜쥐어요
      const unfold = ease((t - 0.42 - f.i * 0.15) / 0.5);
      const tremble = Math.sin(t * 17 + f.i * 2.1) * 0.03 * squeeze;   // 조일 때 부들부들
      f.base.rotation.z = -1.45 + unfold * 1.2 - squeeze * 0.85 + tremble;
      f.knuckle.rotation.z = -1.5 + unfold * 1.5 - squeeze * 1.15 + tremble * 1.6;
    }
    if (squeeze > 0.35 && e.grips < 1) { e.grips = 1; if (e.onGrip) e.onGrip(0.6); }
    if (squeeze > 0.9 && e.grips < 2) { e.grips = 2; if (e.onGrip) e.onGrip(1); }
    if (Q && squeeze > 0.2 && Math.random() < dt * 14) {
      const a = rnd(0, TAU);
      spark(e.pos.clone().add(new THREE.Vector3(Math.cos(a) * R * 0.8, rnd(0.2, R * 0.7), Math.sin(a) * R * 0.8)),
        Math.random() < 0.5 ? 0x9b6bff : 0x8a7a66, { vy: rnd(0.5, 2), g: -2, life: rnd(0.5, 1), s: rnd(0.15, 0.4), a: 0.8, bounce: false });
    }
    if (t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); if (voidLive === e) voidLive = null; return true; }
    return false;
  }

  /* 🦊 궁극기 '콘' — 수인 네온 손 → 붉은 사슬 → 차원 균열에서 거대 여우 머리가 튀어나와
     대상을 한입에 물고 조인 뒤 폭발하고 다시 차원으로 사라져요. 동시 1개, 절차적 도형만. */
  let konLive = null;
  function konFox(pos, R = 6, o = {}) {
    if (konLive) konLive.t = konLive.dur;
    const g = new THREE.Group(); g.position.copy(pos); // v74 상대 고도에서 나타남(땅 강제 제거)
    const mats = [];
    const lam = (c, e = 0) => { const m = new THREE.MeshLambertMaterial({ color: c, emissive: e }); mats.push(m); return m; };
    const bas = (c, op = 0.95) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    const white = lam(0xf6f1ea), red = lam(0xc22a2a, 0x40060a), dark = lam(0x2a1420), toothM = lam(0xffffff);
    const eyeM = bas(0xff2233, 1), neon = bas(0x7ff3ff, 0.95), neonP = bas(0xff7ad9, 0.9), chainM = lam(0x3a3f4a, 0x1a0508);
    const mesh = (geo, m, x, y, z, sx, sy, sz, parent) => {
      const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.scale.set(sx, sy, sz); (parent || g).add(q); return q;
    };
    // ✋ 하늘 네온 손 윤곽 (수인) — 손바닥 고리 + 손가락 5개가 원형으로 말려요
    const hand = new THREE.Group(); hand.position.set(0, R * 2.5, -R * 0.3); hand.rotation.x = 0.5; g.add(hand);
    mesh(G.torusA, neon, 0, 0, 0, R * 0.42, R * 0.42, R * 0.42, hand);
    mesh(G.torusB, neonP, 0, 0, 0, R * 0.3, R * 0.3, R * 0.3, hand);
    const handFingers = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU - Math.PI / 2;
      const fg = new THREE.Group(); fg.position.set(Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5, 0); fg.rotation.z = a + Math.PI / 2; hand.add(fg);
      mesh(G.cyl, i % 2 ? neonP : neon, 0, R * 0.3, 0, R * 0.045, R * 0.6, R * 0.045, fg);
      mesh(G.sphere, neon, 0, R * 0.62, 0, R * 0.07, R * 0.07, R * 0.07, fg);
      handFingers.push(fg);
    }
    // ⛓️ 붉은 사슬 4줄 — 하늘에서 내려와 대상을 감아요
    const chains = [];
    for (let c = 0; c < 4; c++) {
      const a = c / 4 * TAU + 0.4, ch = new THREE.Group();
      ch.position.set(Math.cos(a) * R * 0.95, R * 2.6, Math.sin(a) * R * 0.95); g.add(ch);
      const links = Q ? 9 : 6;
      for (let i = 0; i < links; i++) {
        const lk = mesh(G.torusB, i % 3 === 0 ? red : chainM, 0, -i * R * 0.24, 0, R * 0.09, R * 0.13, R * 0.09, ch);
        lk.rotation.y = (i % 2) * Math.PI / 2;
      }
      chains.push(ch);
    }
    // 🌌 차원 균열/포털 — 대상 뒤 하늘에 검은 균열과 붉은 테
    const portal = new THREE.Group(); portal.position.set(0, R * 1.25, -R * 1.35); g.add(portal);
    const crack = mesh(G.circle, bas(0x0a0210, 0.97), 0, 0, 0, R * 1.05, R * 1.3, 1, portal);
    crack.material.blending = THREE.NormalBlending;
    const prim = mesh(G.torusA, bas(0xff2a3a, 0.95), 0, 0, 0.05, R * 0.85, R * 1.05, R * 0.85, portal);
    mesh(G.torusB, neonP, 0, 0, 0.08, R * 0.62, R * 0.8, R * 0.62, portal);
    for (let i = 0; i < 8; i++) {   // 균열 가시
      const a = i / 8 * TAU;
      const sp = mesh(G.cone, bas(0xff5a6a, 0.85), Math.cos(a) * R * 1.05, Math.sin(a) * R * 1.3, 0, R * 0.07, R * 0.42, R * 0.07, portal);
      sp.rotation.z = a - Math.PI / 2;
    }
    const dc = dimCrack(R * 1.05, 0xff5a6a, mats);   // 🪟 차원이 깨지며 붉은 조각이 떠다녀요
    portal.add(dc.g);
    const flames = [];   // 🔥 균열 테두리에서 붉은 불길이 일렁여요
    for (let i = 0; i < inkN(14); i++) {
      const a = (i / 14) * TAU;
      const fl = mesh(G.cone, bas(i % 2 ? 0xff5a2a : 0xff2a3a, 0.75), Math.cos(a) * R * 0.98, Math.sin(a) * R * 1.22, -0.06, R * 0.13, R * 0.5, R * 0.13, portal);
      fl.rotation.z = a - Math.PI / 2; fl.userData = { a, ph: rnd(0, TAU) };
      flames.push(fl);
    }
    // 🦊 거대 여우 머리 — 흰 얼굴·붉은 갈기/귀끝·붉은 눈·송곳니, 아래턱이 따로 움직여요
    const head = new THREE.Group(); g.add(head);
    mesh(G.sphere, white, 0, 0, 0, R * 0.62, R * 0.55, R * 0.66, head);                       // 머리통
    const snout = mesh(G.cone, white, 0, -R * 0.12, R * 0.72, R * 0.34, R * 0.85, R * 0.3, head);
    snout.rotation.x = Math.PI / 2 + 0.18;                                                    // 주둥이
    mesh(G.sphere, dark, 0, -R * 0.2, R * 1.08, R * 0.11, R * 0.09, R * 0.11, head);           // 코
    for (const sx of [-1, 1]) {
      const ear = mesh(G.cone, white, sx * R * 0.38, R * 0.72, -R * 0.08, R * 0.24, R * 0.85, R * 0.16, head);
      ear.rotation.z = -sx * 0.22;
      const tip = mesh(G.cone, red, sx * R * 0.46, R * 1.08, -R * 0.08, R * 0.13, R * 0.42, R * 0.09, head);
      tip.rotation.z = -sx * 0.22;
      mesh(G.sphere, eyeM, sx * R * 0.3, R * 0.14, R * 0.52, R * 0.11, R * 0.16, R * 0.06, head); // 붉은 눈 (더 크게)
      mesh(G.sphere, bas(0xffffff, 1), sx * R * 0.3, R * 0.14, R * 0.58, R * 0.035, R * 0.09, R * 0.03, head); // 하얗게 달아오른 동공
      const brow = mesh(G.box, dark, sx * R * 0.3, R * 0.32, R * 0.5, R * 0.36, R * 0.09, R * 0.06, head);
      brow.rotation.z = sx * 0.62;   // 사납게 치켜뜬 눈썹
      for (let i = 0; i < 3; i++) {   // 볼 갈기 가시
        const msp = mesh(G.cone, i % 2 ? red : white, sx * R * (0.58 + i * 0.1), -R * (0.05 + i * 0.22), -R * 0.1, R * 0.13, R * 0.55, R * 0.1, head);
        msp.rotation.z = sx * (1.9 - i * 0.25);
      }
      const fang = mesh(G.cone, toothM, sx * R * 0.2, -R * 0.46, R * 0.78, R * 0.08, R * 0.55, R * 0.08, head);
      fang.rotation.x = Math.PI;                                                              // 위 송곳니 (더 길고 날카롭게)
    }
    for (let i = 0; i < 7; i++) {   // 🦷 위턱 이빨 줄 — 전부 뾰족하게
      const tx = (i - 3) * R * 0.085;
      const tooth = mesh(G.cone, toothM, tx, -R * 0.4, R * (0.86 - Math.abs(i - 3) * 0.045), R * 0.04, R * (i % 2 ? 0.3 : 0.22), R * 0.04, head);
      tooth.rotation.x = Math.PI;
    }
    const eyeGlow = [];   // 👁️ 눈빛 번짐
    for (const sx of [-1, 1]) {
      const sm = new THREE.SpriteMaterial({ map: glow, color: 0xff2233, transparent: true, opacity: 0.65, depthWrite: false, blending: THREE.AdditiveBlending });
      mats.push(sm);
      const sp = new THREE.Sprite(sm); sp.position.set(sx * R * 0.3, R * 0.14, R * 0.6); sp.scale.setScalar(R * 0.42); head.add(sp); eyeGlow.push(sp);
    }
    for (let i = 0; i < 5; i++) {   // 이마 붉은 갈기
      const a = (i - 2) * 0.42;
      const msp = mesh(G.cone, red, Math.sin(a) * R * 0.5, R * 0.58, -R * 0.3, R * 0.13, R * 0.6, R * 0.1, head);
      msp.rotation.set(-0.7, 0, -a * 0.8);
    }
    const jaw = new THREE.Group(); jaw.position.set(0, -R * 0.34, -R * 0.1); head.add(jaw);
    const jawMesh = mesh(G.cone, white, 0, -R * 0.08, R * 0.55, R * 0.26, R * 0.8, R * 0.2, jaw);
    jawMesh.rotation.x = Math.PI / 2 + 0.1;
    mesh(G.box, red, 0, -R * 0.02, R * 0.5, R * 0.3, R * 0.05, R * 0.7, jaw);                 // 혀/입속
    for (const sx of [-1, 1]) {
      const fang = mesh(G.cone, toothM, sx * R * 0.16, R * 0.12, R * 0.8, R * 0.07, R * 0.44, R * 0.07, jaw);
    }
    for (let i = 0; i < 5; i++) {   // 아래턱 이빨 줄
      const tooth = mesh(G.cone, toothM, (i - 2) * R * 0.085, R * 0.08, R * (0.84 - Math.abs(i - 2) * 0.04), R * 0.035, R * 0.24, R * 0.035, jaw);
    }
    scene.add(g);
    const e = { kind: 'konfox', m: g, mats, hand, handFingers, chains, portal, prim, head, jaw, dc, flames, eyeGlow, t: 0, dur: 3.9, R, pos: pos.clone(), stage: 0, onBite: o.onBite || null, onBlast: o.onBlast || null };
    fx.push(e); konLive = e;
    flashLight(pos.clone().add(new THREE.Vector3(0, R * 1.6, 0)), 0xff3040, 9, 34, 1.4);
    return e;
  }
  function stepKonFox(e, dt) {
    const t = e.t, R = e.R;
    const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const seg = (a, b) => ease((t - a) / (b - a));
    // 수인 손: 0~0.9 떠올라 손가락이 원형으로 말리고, 1.6에 흩어져요
    const handIn = seg(0, 0.55) * (1 - seg(1.25, 1.7));
    e.hand.scale.setScalar(Math.max(0.01, handIn * 1.5));
    e.hand.rotation.z += dt * (0.6 + seg(0.4, 1.2) * 2.2);
    e.handFingers.forEach((fg, i) => { fg.rotation.x = -seg(0.35, 1.1) * 1.15; });
    // 사슬: 0.5~1.4 하강, 물린 뒤 조여들고 폭발 뒤 올라가요
    const drop = seg(0.5, 1.4), lift = seg(2.8, 3.6);
    e.chains.forEach((ch, i) => {
      ch.position.y = R * (2.6 - drop * 1.15 + lift * 1.6);
      const pull = 1 - seg(2.0, 2.5) * 0.35 + lift * 0.5;
      const a = i / 4 * TAU + 0.4 + Math.sin(t * 2.4 + i) * 0.05;
      ch.position.x = Math.cos(a) * R * 0.95 * pull; ch.position.z = Math.sin(a) * R * 0.95 * pull;
      ch.rotation.z = Math.sin(t * 3 + i * 1.7) * 0.08;
    });
    // 포털: 0.8~1.5 열리고 3.1~3.8 닫혀요
    const open = seg(0.8, 1.5) * (1 - seg(3.05, 3.8));
    e.portal.scale.setScalar(Math.max(0.01, open * 1.55));   // 콘 포털 크게
    e.portal.rotation.z += dt * 0.7;
    e.prim.rotation.z -= dt * 1.6;
    stepDimCrack(e.dc, dt, t, open);
    for (const fl of (e.flames || [])) {   // 붉은 불길 일렁임
      const w = 0.75 + 0.45 * Math.sin(t * 11 + fl.userData.ph) + 0.2 * Math.random();
      fl.scale.y = R * 0.5 * w * open; fl.material.opacity = 0.75 * open;
    }
    // 머리: 포털에서 나와(1.1~1.8) 돌진해 물고(1.8~2.05) 조인 뒤(2.05~2.55) 물러나 사라져요
    const emerge = seg(1.1, 1.8), lunge = seg(1.8, 2.05), retreat = seg(2.7, 3.5);
    const hx = 0, hy = R * (1.25 - emerge * 0.35 - lunge * 0.42 + retreat * 0.55);
    const hz = -R * 1.35 + emerge * R * 0.75 + lunge * R * 0.62 - retreat * R * 1.5;
    e.head.position.set(hx + Math.sin(t * 22) * R * 0.012 * seg(2.05, 2.2) * (1 - seg(2.4, 2.6)), hy, hz);
    e.head.scale.setScalar(Math.max(0.01, (0.35 + emerge * 0.75) * (1 - retreat * 0.75) * 1.85));   // 콘 머리 훨씬 크게
    e.head.rotation.x = 0.25 + lunge * 0.5 - retreat * 0.3;   // 고개 숙여 물어요
    e.head.rotation.y = Math.sin(t * 1.8) * 0.06 * (1 - lunge);
    const jawOpen = seg(1.45, 1.95) * (1 - seg(2.0, 2.14)) + seg(2.55, 2.8) * 0.7 * (1 - retreat);
    e.jaw.rotation.x = jawOpen * 0.85;
    for (const sp of (e.eyeGlow || [])) {   // 돌진·물기 순간 눈빛이 확 번져요
      const flare = 0.45 + lunge * 0.9 + seg(2.0, 2.1) * (1 - seg(2.3, 2.7)) * 0.8;
      sp.material.opacity = Math.min(1, flare) * emerge; sp.scale.setScalar(R * (0.36 + flare * 0.3));
    }
    if (t >= 2.08 && e.stage < 1) { e.stage = 1; if (e.onBite) e.onBite(1); onShake(1.4); }
    if (t >= 2.55 && e.stage < 2) {
      e.stage = 2;
      explosion(e.pos.clone().setY(R * 0.45), 0xff6a3a, 2.2);
      burst(e.pos.clone().setY(R * 0.5), 0xff4a3a, 34, 2.4);
      burst(e.pos.clone().setY(R * 0.4), 0xffd27a, 22, 1.9);
      ring(e.pos.clone().setY(0.15), 0xff5a4a, R * 2.1, 0.8);
      flamePatch(e.pos.clone(), 2.4, 3.2);
      flashLight(e.pos.clone().add(new THREE.Vector3(0, R, 0)), 0xff5030, 12, 40, 0.9);
      if (e.onBlast) e.onBlast(1);
      onShake(2.2);
    }
    if (Q && t > 0.8 && t < 3.4 && Math.random() < dt * 26) {   // 붉은 불티·연기 (풀 상한 안)
      const a = rnd(0, TAU), r = rnd(0.2, 1) * R;
      const smoke = Math.random() < 0.35;
      spark(e.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, rnd(0.2, R * 0.9), Math.sin(a) * r)),
        smoke ? 0x3a2a28 : (Math.random() < 0.5 ? 0xff5a3a : 0xffb648),
        { vy: rnd(0.8, 2.6), g: -0.7, life: rnd(0.7, 1.5), s: smoke ? rnd(1.2, 2.2) : rnd(0.15, 0.45), a: smoke ? 0.3 : 0.9, normal: smoke, bounce: false, shrink: smoke ? -0.9 : 0.5 });
    }
    if (t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); if (konLive === e) konLive = null; return true; }
    return false;
  }

  /* 🕳️ 싱크홀 포털 — 바닥 균열 포털과 하늘 포털이 쌍으로 열려요.
     빨려 들어가면 하늘에서 떨어지고 다시 바닥 포털로 들어가 3회 낙하 루프,
     회차마다 낙하 속도와 데미지가 커져요. onSwallow(loop)/onDrop(loop), 동시 1개.
     공유 도형·기존 은하 원반 텍스처·입자 풀만 써서 파일 추가 없이 가볍게. */
  let sinkLive = null;
  function sinkhole(pos, R = 5, o = {}) {
    if (sinkLive) sinkLive.t = sinkLive.dur;
    const g = new THREE.Group(); g.position.copy(pos); g.position.y = 0;
    const mats = [];
    const bas = (c, op = 0.95, add = true) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    const lam = (c) => { const m = new THREE.MeshLambertMaterial({ color: c }); mats.push(m); return m; };
    const galaxyMat = () => { const m = new THREE.MeshBasicMaterial({ map: getDiskTex(THREE), color: 0x7a3a1a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    const skyY = R * 3.1;
    const hole = new THREE.Mesh(G.circle, bas(0x07030f, 0.98, false));
    hole.rotation.x = -Math.PI / 2; hole.position.y = 0.06; hole.scale.setScalar(R); g.add(hole);
    const galaxy = new THREE.Mesh(G.circle, galaxyMat());
    galaxy.rotation.x = -Math.PI / 2; galaxy.position.y = 0.12; galaxy.scale.setScalar(R * 1.02); g.add(galaxy);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.92, R * 0.35, R * 1.1, 18, 1, true), bas(0x1a0d2e, 0.5, false));
    mats.push(shaft.geometry); shaft.position.y = -R * 0.5; g.add(shaft);
    const rings = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(G.thinRing, bas([0xff6a1a, 0xff2a1a, 0xffb03a][i], 0.95 - i * 0.15));   // 🔥 불타는 림 다층 링
      r.rotation.x = -Math.PI / 2; r.position.y = 0.16 + i * 0.07; r.scale.setScalar(R * (1 - i * 0.24));
      g.add(r); rings.push(r);
    }
    // 찢어진 균열 가장자리 — 톱니 빛 조각이 바닥·하늘 포털을 감싸요 (공유 shard 도형)
    const rimN = Q ? 12 : 8;
    for (let i = 0; i < rimN; i++) {
      const a = (i / rimN) * TAU;
      for (const [yy, rr, ss] of [[0.18, R * 1.02, 1], [skyY, R * 0.82, 0.8]]) {
        const tooth = new THREE.Mesh(G.shard, bas(i % 3 === 0 ? 0xffe9b0 : i % 2 ? 0xff7a24 : 0xff3a1a, 0.95));   // 찢어진 불꽃 테두리
        tooth.scale.set(R * 0.07 * ss, R * 0.19 * ss, R * 0.04 * ss);
        tooth.position.set(Math.cos(a) * rr, yy, Math.sin(a) * rr);
        tooth.rotation.set(0, -a, (i % 2 ? 0.5 : -0.5));
        g.add(tooth);
      }
    }
    // 하늘 포털 — 떨어지는 입구. 아래를 향해 은하 소용돌이가 돌아요
    const sky = new THREE.Group(); sky.position.y = skyY; g.add(sky);
    const skyHole = new THREE.Mesh(G.circle, bas(0x07030f, 0.96, false));
    skyHole.rotation.x = Math.PI / 2; skyHole.scale.setScalar(R * 0.8); sky.add(skyHole);
    const skyGalaxy = new THREE.Mesh(G.circle, galaxyMat());
    skyGalaxy.rotation.x = Math.PI / 2; skyGalaxy.position.y = -0.08; skyGalaxy.scale.setScalar(R * 0.84); sky.add(skyGalaxy);
    for (let i = 0; i < 2; i++) {
      const r = new THREE.Mesh(G.thinRing, bas(i ? 0xff3a1a : 0xffb03a, 0.95 - i * 0.15));
      r.rotation.x = Math.PI / 2; r.position.y = -0.12 - i * 0.08; r.scale.setScalar(R * (0.86 - i * 0.2));
      sky.add(r); rings.push(r);
    }
    // 🔥 반대 회전 룬 링 이중 — 바닥은 시계, 하늘은 반시계로 돌아 깊이감이 생겨요(공유 도형)
    const runeRings = [];
    for (const [yy, rr, flip] of [[0.24, R * 1.14, 1], [skyY - 0.2, R * 0.94, -1]]) {
      const rrG = new THREE.Group(); rrG.position.y = yy; g.add(rrG);
      const n = Q ? 16 : 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const rune = new THREE.Mesh(G.box, bas(i % 2 ? 0xffb03a : 0xff5a1a, 0.9));
        rune.scale.set(R * 0.045, 0.05, R * (i % 3 ? 0.1 : 0.17));
        rune.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr);
        rune.rotation.y = -a + Math.PI / 2;
        rrG.add(rune);
      }
      runeRings.push({ g: rrG, flip });
    }
    const arms = new THREE.Group(); g.add(arms);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Mesh(G.box, bas(i % 2 ? 0x8a1a08 : 0xff6a1a, 0.75));   // 어둠 속 불꽃 팔
      arm.scale.set(R * 0.85, 0.09, R * 0.16);
      const a = (i / 4) * TAU;
      arm.position.set(Math.cos(a) * R * 0.55, 0.2, Math.sin(a) * R * 0.55);
      arm.rotation.y = -a + 0.7;
      arms.add(arm);
    }
    for (let i = 0; i < (Q ? 10 : 6); i++) {
      const a = (i / 10) * TAU + rnd(-0.15, 0.15);
      const crack = new THREE.Mesh(G.box, bas(0x140a20, 0.9, false));
      crack.scale.set(R * rnd(0.35, 0.7), 0.03, R * 0.045);
      crack.position.set(Math.cos(a) * R * 1.14, 0.045, Math.sin(a) * R * 1.14);
      crack.rotation.y = -a; g.add(crack);
    }
    const rocks = [];
    for (let i = 0; i < (Q ? 8 : 5); i++) {
      const rock = new THREE.Mesh(G.ico, lam(i % 2 ? 0x6a5a48 : 0x8a7a66));
      rock.scale.setScalar(rnd(R * 0.07, R * 0.14));
      g.add(rock);
      rocks.push({ m: rock, a: rnd(0, TAU), r: rnd(R * 0.75, R * 1.15), sp: rnd(1.6, 2.6), y: rnd(0.1, 0.7) });
    }
    // 잔해·별이 두 포털 사이를 계속 루프해요 (메시 재사용, 입자 추가 없음)
    const loopers = [];
    for (let i = 0; i < (Q ? 14 : 8); i++) {
      const star = new THREE.Mesh(G.shard, bas(i % 3 === 0 ? 0xffe9b0 : i % 3 === 1 ? 0xff7a24 : 0xff3a1a, 0.95));   // 불티·별 루프 밀도감
      star.scale.setScalar(R * (i % 3 ? 0.055 : 0.085));
      g.add(star);
      const trail = new THREE.Mesh(G.box, bas(0xff6a1a, 0.5));   // 낙하 궤적 트레일(공유 도형, 풀 상한 안)
      trail.scale.set(R * 0.03, R * 0.34, R * 0.03); g.add(trail);
      loopers.push({ m: star, trail, a: rnd(0, TAU), ph: i / 14, sp: rnd(0.32, 0.48) });
    }
    // ✏️ 종이 찢김 — 포털 가장자리에서 종이 조각이 말려 올라가요 (어둠+불꽃 유지)
    const flaps = [];
    for (let i = 0; i < inkN(9); i++) {
      const a = (i / 9) * TAU + rnd(-0.15, 0.15);
      const flap = new THREE.Mesh(G.box, bas(i % 3 ? 0xf5eeda : 0xffe9b0, 0.95, false));
      flap.scale.set(R * 0.34, 0.03, R * 0.22);
      flap.position.set(Math.cos(a) * R * 1.08, 0.22, Math.sin(a) * R * 1.08);
      flap.rotation.set(rnd(-0.9, -0.4), -a, rnd(-0.3, 0.3));
      g.add(flap); flaps.push(flap);
    }
    scene.add(g);
    const e = { kind: 'sinkhole', m: g, mats, hole, galaxy, sky, skyGalaxy, skyY, shaft, rings, runeRings, arms, rocks, loopers, flaps, t: 0, dur: 6.1, R, pos: pos.clone().setY(0), stage: 0, onSwallow: o.onSwallow || null, onDrop: o.onDrop || null, onHit: o.onHit || null, dropPos: o.dropPos ? o.dropPos.clone().setY(0) : pos.clone().setY(0) };
    fx.push(e); sinkLive = e;
    flashLight(pos.clone().add(new THREE.Vector3(0, 2, 0)), 0xff6a1a, 8, 26, 0.8);
    return e;
  }
  const SINK_EVENTS = [[0.62, 'swallow', 1], [1.72, 'drop', 1], [2.42, 'swallow', 2], [3.52, 'drop', 2], [4.22, 'swallow', 3], [5.32, 'drop', 3]];
  function stepSinkhole(e, dt) {
    const t = e.t, R = e.R;
    const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const seg = (a, b) => ease((t - a) / (b - a));
    // 예고 열림 0~0.62(대쉬 회피) → 삼킴/낙하 3루프 → 닫힘 5.5~6.0
    const open = seg(0, 0.55) * (1 - seg(5.5, 6.0));
    e.m.scale.set(Math.max(0.01, open), 1, Math.max(0.01, open));
    const loopBoost = 1 + Math.min(2, Math.floor(Math.max(0, t - 0.6) / 1.8)) * 0.45;   // 회차마다 빨라져요
    e.arms.rotation.y -= dt * (2.4 + seg(0.4, 1.2) * 5) * loopBoost;
    (e.flaps || []).forEach((f, i) => { f.rotation.x = -0.65 + Math.sin(t * 5 + i * 1.7) * 0.28 * open; });   // 종이 말림 흔들림
    e.galaxy.rotation.z -= dt * 2.8 * loopBoost;
    e.skyGalaxy.rotation.z += dt * 3.4 * loopBoost;
    e.sky.rotation.y += dt * 0.9 * loopBoost;
    e.rings.forEach((r, i) => { r.rotation.z += dt * (i % 2 ? -3.2 : 2.5) * loopBoost; });
    e.shaft.rotation.y += dt * 1.8;
    for (const rr of e.runeRings || []) rr.g.rotation.y += dt * 1.7 * rr.flip * loopBoost;   // 반대 회전 룬 링
    for (const rk of e.rocks) {
      rk.a += dt * rk.sp * 1.5 * loopBoost;
      rk.r -= dt * R * 0.3;
      if (rk.r < R * 0.14) rk.r = R * 1.12;   // 빨려 들어가면 가장자리에서 다시
      rk.m.position.set(Math.cos(rk.a) * rk.r, rk.y * (0.4 + rk.r / R) + Math.sin(t * 7 + rk.a) * 0.08, Math.sin(rk.a) * rk.r);
      rk.m.rotation.x += dt * 4; rk.m.rotation.y += dt * 3;
    }
    for (const lp of e.loopers) {
      const k = (t * lp.sp * loopBoost + lp.ph) % 1;   // 바닥→하늘→낙하 루프
      const y = k < 0.5 ? (k * 2) * e.skyY : (1 - (k - 0.5) * 2) * e.skyY;
      const rr = R * (0.25 + 0.55 * Math.sin(k * Math.PI));
      lp.a += dt * (2 + loopBoost);
      lp.m.position.set(Math.cos(lp.a) * rr, Math.max(0.25, y), Math.sin(lp.a) * rr);
      lp.m.rotation.x += dt * 5; lp.m.rotation.y += dt * 4;
      if (lp.trail) { lp.trail.position.copy(lp.m.position); lp.trail.position.y += (k < 0.5 ? -1 : 1) * R * 0.2; lp.trail.material.opacity = 0.28 + 0.3 * Math.sin(k * Math.PI); }
    }
    while (e.stage < SINK_EVENTS.length && t >= SINK_EVENTS[e.stage][0]) {
      const [, kind, loop] = SINK_EVENTS[e.stage]; e.stage++;
      if (kind === 'swallow') {
        if (e.onSwallow) e.onSwallow(loop);
        onShake(0.9 + loop * 0.25);
        flashLight(e.pos.clone().add(new THREE.Vector3(0, 2, 0)), 0xff5a1a, 7 + loop * 2, 26, 0.5);
        burst(e.pos.clone().setY(0.6), 0xff7a24, 12, 2.2);   // 삼킬 때 불티 흡입
      } else {
        const at = loop >= 3 ? e.dropPos : e.pos;
        explosion(at.clone().setY(0.7), 0xff6a1a, 1.7 + loop * 0.5);
        burst(at.clone().setY(0.5), loop >= 3 ? 0x8a7a66 : 0xffb03a, loop >= 3 ? 30 : 16, 2 + loop * 0.5);
        ring(at.clone(), 0xff7a24, R * (1.6 + loop * 0.4), 0.8);   // 착지 충격파 이중 링
        ring(at.clone(), 0xffe9b0, R * (1.05 + loop * 0.3), 0.55);
        flashLight(at.clone().add(new THREE.Vector3(0, 3, 0)), 0xff7a24, 9 + loop * 3, 36, 0.6);
        if (e.onDrop) e.onDrop(loop);
        else if (loop >= 3 && e.onHit) e.onHit(loop);   // 온라인 재생도 마지막 낙하에 판정
        onShake(1.1 + loop * 0.45);
      }
    }
    if (Q && t > 0.3 && t < 5.5 && Math.random() < dt * 27) {   // 불티 밀도감(풀 상한 안)   // 흡입 빛 (풀 상한 안, 쾌적 우선)
      const a = rnd(0, TAU), r = rnd(R * 0.7, R * 1.25);
      spark(e.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, rnd(0.15, 1.4), Math.sin(a) * r)),
        Math.random() < 0.55 ? 0xff7a24 : Math.random() < 0.8 ? 0xffb03a : 0xff3a1a, { life: rnd(0.5, 0.9), s: rnd(0.16, 0.42), a: 0.9, bounce: false, attract: e.pos.clone().setY(0.25) });
    }
    if (t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); if (sinkLive === e) sinkLive = null; return true; }
    return false;
  }

  /* 🗡️ 베기 균열 슬래시 — 참격 궤적이 길쭉한 에너지 균열로 열려요.
     톱니 흰 외곽선 + 파랑·보라 은하 소용돌이가 중심에서 입자를 빨아들인 뒤 닫히고,
     작은 균열 조각·모션 라인·별 스파크가 흩어져요. 싱크홀과 같은 균열 언어.
     onCut(단계)는 각 베기마다, 동시 1개, 공유 도형·기존 은하 텍스처만 사용. */
  let slashLive = null;
  function bigSlash(pos, R = 6, o = {}) {
    if (slashLive) slashLive.t = slashLive.dur;
    inkStroke(pos.clone(), new THREE.Vector3(1, 0, 0), R * 2.2); juicySwipe(pos.clone(), R * 1.5, { yaw: o.yaw || 0, roll: 0.72, color: 0xffb03a }); juicySwipe(pos.clone(), R * 1.3, { yaw: o.yaw || 0, roll: -0.72, a0: 2.6, sweep: -2.1, color: 0xff5a1a, dur: 0.5 }); cutFrame(pos.clone(), R * 1.15, 0.55); focusLines(pos.clone(), 0xff6a1a, R * 1.2, 0.5);   // ✏️ 잉크 베기+만화 컷+집중선
    const g = new THREE.Group(); g.position.copy(pos);
    const mats = [];
    const bas = (c, op = 0.95, add = true) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    const galaxyMat = (op) => { const m = new THREE.MeshBasicMaterial({ map: getDiskTex(THREE), color: 0x6a3a22, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    const cuts = [];
    for (let c = 0; c < 6; c++) {   // X자 2연(균열 상세) + 변형 4연(가볍게)
      const cut = new THREE.Group();
      const main = c < 2;
      const glow = new THREE.Mesh(G.box, bas(0x3a0d04, 0.5));   // 검은 후광(어둠 레이어)
      glow.scale.set(R * 3.7, R * 0.5, 0.03); cut.add(glow);   // 보라 후광
      const dark = new THREE.Mesh(G.circle, bas(0x050208, 0.96, false));
      dark.scale.set(R * 1.95, R * 0.36, 1); dark.position.z = -0.015; cut.add(dark);   // 검은 중심 이중 레이어
      const galaxy = new THREE.Mesh(G.circle, galaxyMat(0.72));
      galaxy.scale.set(R * 1.85, R * 0.3, 1); cut.add(galaxy);   // 길쭉한 어두운 은하 균열
      const rim = new THREE.Mesh(G.box, bas(0xff6a1a, 0.85));
      rim.scale.set(R * (main ? 3.55 : 3.05), R * 0.16, 0.02); rim.position.z = -0.01; cut.add(rim);   // 불타는 가장자리
      const core = new THREE.Mesh(G.box, bas(0xffffff, 0.98));
      core.scale.set(R * (main ? 3.5 : 3.0), R * (main ? 0.07 : 0.045), 0.05); cut.add(core);   // 흰 코어
      if (main) {
        // 톱니 흰 외곽선 — 위아래로 번갈아 솟은 빛 조각
        const teeth = Q ? 9 : 6;
        for (let i = 0; i < teeth; i++) {
          const tooth = new THREE.Mesh(G.shard, bas(i % 3 === 0 ? 0xffe9b0 : i % 2 ? 0xff7a24 : 0xff3a1a, 0.95));
          const x = (i / (teeth - 1) - 0.5) * R * 3.3;
          tooth.scale.set(R * 0.07, R * (0.22 + (i % 3) * 0.09), 0.04);
          tooth.position.set(x, (i % 2 ? 1 : -1) * R * 0.3, 0.02);
          tooth.rotation.z = (i % 2 ? 1 : -1) * 0.55;
          cut.add(tooth);
        }
        // 모션 라인 — 균열과 평행하게 흐르는 얇은 빛줄기
        for (let i = 0; i < 3; i++) {
          const line = new THREE.Mesh(G.box, bas(i % 2 ? 0xffb03a : 0xff5a1a, 0.8));
          line.scale.set(R * (1.7 + i * 0.6), R * 0.035, 0.03);
          line.position.set((i - 1) * R * 0.7, (i - 1) * R * 0.52, -0.02);
          cut.add(line);
        }
      }
      const arc = new THREE.Mesh(G.blade, bas(c ? 0xff5a1a : 0xffb03a, 0.45));
      arc.scale.setScalar(R * 0.34); arc.rotation.z = c ? 2.4 : 0.4; cut.add(arc);
      cut.rotation.z = [0.72, -0.72, 0.18, -1.25, 1.35, -0.3][c];
      cut.rotation.y = (o.yaw || 0) + (c ? 0.35 : -0.1);
      cut.visible = false;
      cut.userData.galaxy = galaxy;
      g.add(cut); cuts.push(cut);
    }
    // 중심 소용돌이 — 입자를 빨아들이는 은하 핵
    const vortex = new THREE.Mesh(G.circle, galaxyMat(0.55));
    vortex.scale.setScalar(R * 0.85); vortex.position.y = R * 0.55; vortex.rotation.y = o.yaw || 0; g.add(vortex);
    const starShards = [];
    for (let i = 0; i < (Q ? 7 : 4); i++) {
      const st = new THREE.Mesh(G.shard, bas(i % 2 ? 0xffe9b0 : 0xff7a24, 0.95));
      st.scale.setScalar(R * 0.09);
      g.add(st);
      starShards.push({ m: st, a: rnd(0, TAU), r: rnd(R * 0.7, R * 1.5), sp: rnd(2.2, 3.6) });
    }
    // 갈라진 틈 빛 — 균열색 십자선
    const seamV = new THREE.Mesh(G.box, bas(0xff7a24, 1, false)); seamV.scale.set(0.3, R * 3.4, 0.08); seamV.visible = false; g.add(seamV);
    const seamH = new THREE.Mesh(G.box, bas(0xff3a1a, 1, false)); seamH.scale.set(R * 3.8, 0.3, 0.08); seamH.visible = false; g.add(seamH);
    const magic = new THREE.Group(); magic.position.y = R * 0.55; magic.rotation.y = o.yaw || 0; g.add(magic);
    const magicRings = [];
    [[0xff7a24, 1.05], [0xff3a1a, 0.82], [0xffb03a, 0.58]].forEach(([c, rr], i) => {
      const mr = new THREE.Mesh(i % 2 ? G.torusB : G.torusA, bas(c, 0.45));
      mr.scale.setScalar(R * rr * 0.62); magic.add(mr); magicRings.push(mr);
    });
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU, rune = new THREE.Mesh(G.box, bas(i % 2 ? 0xff5a1a : 0xffb03a, 0.85));
      rune.scale.set(R * 0.035, R * 0.13, 0.04);
      rune.position.set(Math.cos(a) * R * 0.85, Math.sin(a) * R * 0.85, 0); rune.rotation.z = a + Math.PI / 2;
      magic.add(rune);
    }
    scene.add(g);
    const e = { kind: 'bigslash', m: g, mats, cuts, seamV, seamH, magic, magicRings, vortex, starShards, t: 0, dur: 2.1, R, pos: pos.clone(), stage: 0, onCut: o.onCut || null, onHit: o.onHit || null };
    fx.push(e); slashLive = e;
    flashLight(pos.clone().add(new THREE.Vector3(0, R * 0.6, 0)), 0xff7a24, 10, 34, 0.7);
    return e;
  }
  function stepBigSlash(e, dt) {
    const t = e.t, R = e.R;
    const ease = (x) => { x = clamp(x, 0, 1); return 1 - (1 - x) * (1 - x) * (1 - x); };
    const center = e.pos.clone().add(new THREE.Vector3(0, R * 0.55, 0));
    e.cuts.forEach((cut, c) => {
      const a = [0.05, 0.42, 0.58, 0.72, 0.86, 1.0][c] ?? 0.05, k = ease((t - a) / (c < 2 ? 0.34 : 0.16));
      cut.visible = t >= a && t < a + (c < 2 ? 1.05 : 0.55);
      if (!cut.visible) return;
      const sweep = (k - 0.5) * R * 1.5;
      cut.position.set(c ? sweep * 0.7 : -sweep * 0.7, R * 0.55 - k * R * 0.25, 0);
      // 균열이 열렸다가 닫혀요 — 세로 폭이 부풀고 줄어들어요
      const openK = Math.sin(clamp((t - a) / (c < 2 ? 1.05 : 0.55), 0, 1) * Math.PI);
      cut.scale.set(0.55 + k * 0.6, (0.55 + k * 0.6) * (0.35 + openK * 0.9), 1);
      if (cut.userData.galaxy) cut.userData.galaxy.rotation.z += dt * (c % 2 ? -2.6 : 2.6);
      cut.children.forEach((ch) => { if (ch.material) { if (ch.userData.o0 === undefined) ch.userData.o0 = ch.material.opacity; ch.material.opacity = ch.userData.o0 * (1 - Math.max(0, (t - a - 0.55) / 0.5) * 0.85); } });
      if (Q && c < 2 && Math.random() < dt * 22) {   // 별 스파크가 중심으로 빨려 들어가요 (풀 상한 안)
        spark(e.pos.clone().add(new THREE.Vector3(rnd(-R, R) * 1.1, rnd(0, R * 1.2), rnd(-1.5, 1.5))),
          Math.random() < 0.4 ? 0xffe9b0 : Math.random() < 0.75 ? 0xff7a24 : 0xff3a1a,
          { life: rnd(0.4, 0.8), s: rnd(0.22, 0.5), bounce: false, attract: center });
      }
    });
    e.vortex.rotation.z -= dt * 4.2;
    const vk = Math.min(1, t / 0.3) * (t > 1.3 ? Math.max(0, 1 - (t - 1.3) / 0.7) : 1);
    e.vortex.scale.setScalar(Math.max(0.01, R * 0.85 * vk));
    e.vortex.material.opacity = 0.55 * vk;
    for (const st of e.starShards) {
      st.a += dt * st.sp; st.r = Math.max(R * 0.18, st.r - dt * R * 0.55);
      st.m.position.set(Math.cos(st.a) * st.r, R * 0.55 + Math.sin(st.a * 1.7) * R * 0.3, Math.sin(st.a) * st.r * 0.4);
      st.m.rotation.x += dt * 6; st.m.rotation.y += dt * 5;
    }
    if (t >= 0.3 && e.stage < 1) { e.stage = 1; e.seamV.visible = true; if (e.onCut) e.onCut(1); onShake(1.2); }
    if (t >= 0.68 && e.stage < 2) {
      e.stage = 2; e.seamH.visible = true;
      explosion(center, 0xff7a24, 1.7);
      burst(center, 0xffb03a, 22, 2.2);
      ring(e.pos.clone(), 0xff7a24, R * 1.8, 0.7);
      ring(e.pos.clone(), 0xffe9b0, R * 1.15, 0.5);   // 닫힐 때 섬광 이중 링
      pixelFx(e.pos.clone().setY(R * 0.4), 0xff6a1a, 3, 1.5);
      flashLight(center, 0xff7a24, 9, 30, 0.4);
      if (e.onCut) e.onCut(2);
      else if (e.onHit) e.onHit(2);   // 온라인 재생 판정
      onShake(1.8);
    }
    if (e.magic) {
      e.magic.rotation.z += dt * 2.6;
      const mk = Math.min(1, t / 0.3) * (t > 1.35 ? Math.max(0, 1 - (t - 1.35) / 0.65) : 1);
      e.magic.scale.setScalar(0.55 + mk * 0.6);
      e.magicRings.forEach((mr, i) => { mr.rotation.z += dt * (i % 2 ? -3.4 : 2.4); mr.material.opacity = 0.45 * mk; });
    }
    const seamFade = t > 1.25 ? Math.max(0, 1 - (t - 1.25) / 0.8) : 1;
    e.seamV.material.opacity = 0.9 * seamFade; e.seamH.material.opacity = 0.9 * seamFade;
    if (t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); if (slashLive === e) slashLive = null; return true; }
    return false;
  }


  /* 🏢 9번 아파트 낙하 — 거대한 아파트 블록이 하늘에서 떨어져 부숴져요 */
  let aptLive = null;
  function aptDrop(pos, R = 8, o = {}) {
    if (aptLive) aptLive.t = aptLive.dur;
    const g = new THREE.Group(); g.position.copy(pos).setY(0);
    const mats = [];
    const lam = (c, e = 0) => { const m = new THREE.MeshLambertMaterial({ color: c, emissive: e }); mats.push(m); return m; };
    const bas = (c, op = 0.95) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    const apt = new THREE.Group(); apt.position.y = 46; apt.rotation.z = 0.16; g.add(apt);
    const W = R * 1.15, H = R * 2.5, D = R * 0.8;
    const body = new THREE.Mesh(G.box, lam(0xe8ddc8)); body.scale.set(W, H, D); apt.add(body);
    const roof = new THREE.Mesh(G.box, lam(0x8a4a3a)); roof.scale.set(W * 1.06, R * 0.22, D * 1.08); roof.position.y = H / 2; apt.add(roof);
    const winM = lam(0x3a6a9a, 0x11283a), winL = lam(0xffe9a8, 0x664411);
    const cols = Q ? 5 : 4, rows = Q ? 8 : 6;
    for (let r2 = 0; r2 < rows; r2++) for (let c2 = 0; c2 < cols; c2++) {
      const w = new THREE.Mesh(G.box, (r2 * cols + c2) % 3 ? winM : winL);
      w.scale.set(W / cols * 0.55, H / rows * 0.5, 0.08);
      w.position.set(-W / 2 + W / cols * (c2 + 0.5), -H / 2 + H / rows * (r2 + 0.5), D / 2 + 0.03);
      apt.add(w);
    }
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(G.box, lam(0xd8c8ae)); b.scale.set(W * 0.9, R * 0.1, R * 0.3); b.position.set(0, -H / 2 + H / 6 * i, D / 2 + R * 0.14); apt.add(b); }
    const shadow = new THREE.Mesh(G.circle, bas(0x000000, 0.4)); shadow.material.blending = THREE.NormalBlending;
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.06; shadow.scale.setScalar(R * 0.4); g.add(shadow);
    const warn = new THREE.Mesh(G.thinRing, bas(0xff5a3a, 0.9)); warn.rotation.x = -Math.PI / 2; warn.position.y = 0.1; warn.scale.setScalar(R); g.add(warn);
    const brackets = [];   // 🎯 떨어질 자리 모서리 표시가 안으로 좁혀져요
    for (const [bx, bz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const br = new THREE.Group();
      for (const rot of [0, Math.PI / 2]) {
        const bar = new THREE.Mesh(G.box, bas(0xffd27a, 0.95));
        bar.scale.set(R * 0.34, 0.05, R * 0.07); bar.rotation.y = rot;
        bar.position.set(rot ? 0 : -bx * R * 0.15, 0, rot ? -bz * R * 0.15 : 0);
        br.add(bar);
      }
      br.position.set(bx * R * 1.25, 0.12, bz * R * 1.25); br.userData = { bx, bz };
      g.add(br); brackets.push(br);
    }
    scene.add(g);
    const e = { kind: 'aptdrop', m: g, mats, apt, shadow, warn, brackets, t: 0, dur: 2.6, R, pos: pos.clone(), stage: 0, onHit: o.onHit || null, H };
    fx.push(e); aptLive = e;
    flashLight(pos.clone().add(new THREE.Vector3(0, 14, 0)), 0xffb066, 8, 40, 1.2);
    return e;
  }
  function stepAptDrop(e, dt) {
    const t = e.t, R = e.R;
    const fall = clamp((t - 0.55) / 0.85, 0, 1);
    const y = 46 - fall * fall * (46 - e.H / 2 - 0.4);
    e.apt.position.y = Math.max(e.H / 2 - 1.2, y);
    e.apt.rotation.z = 0.16 * (1 - fall) + (t > 1.4 ? Math.sin((t - 1.4) * 9) * 0.03 * Math.max(0, 1 - (t - 1.4)) : 0);
    e.shadow.scale.setScalar(R * (0.4 + fall * 0.85)); e.shadow.material.opacity = 0.18 + fall * 0.4;
    e.warn.material.opacity = t < 1.4 ? 0.45 + 0.45 * Math.sin(t * 16) : Math.max(0, 0.9 - (t - 1.4) * 2);
    e.warn.scale.setScalar(R * (1.15 - fall * 0.15));
    for (const br of (e.brackets || [])) {   // 모서리가 건물 크기로 좁혀지고 착지 후 사라져요
      const d = R * (1.3 - fall * 0.55);
      br.position.set(br.userData.bx * d, 0.12, br.userData.bz * d * 0.78);
      br.visible = t < 1.45;
      br.children.forEach((bar) => { bar.material.opacity = t < 1.4 ? 0.55 + 0.45 * Math.sin(t * 16) : 0; });
    }
    if (Q && fall > 0 && fall < 1 && Math.random() < dt * 30)
      spark(e.pos.clone().add(new THREE.Vector3(rnd(-R, R) * 0.5, e.apt.position.y + e.H * 0.4, rnd(-R, R) * 0.4)), 0xffd9a0, { vy: 6, g: 2, life: 0.5, s: 0.3, bounce: false });
    if (t >= 1.4 && e.stage < 1) {
      e.stage = 1;
      explosion(e.pos.clone().setY(1.6), 0xffa04a, 3.0);
      burst(e.pos.clone().setY(1.2), 0xd8c8ae, 44, 3.0);
      debris(e.pos.clone().setY(1), 0xcbb694, Q ? 40 : 22);
      ring(e.pos.clone().setY(0.15), 0xff8a3a, R * 2.3, 0.9);
      // 💨 먼지 링이 바닥을 타고 바깥으로 퍼져요
      meshFx(G.disk, { color: 0xd8c8ae, opacity: 0.5, blending: THREE.NormalBlending }, e.pos.clone().setY(0.14), { flat: true, scale: R * 0.7, grow: R * 2.1, dur: 1.0 });
      meshFx(G.thinRing, { color: 0xffffff, opacity: 0.8 }, e.pos.clone().setY(0.18), { flat: true, scale: R * 0.8, grow: R * 2.6, dur: 0.7 });
      smoke(e.pos.x, e.pos.z, R * 1.1, 3.2);
      flashLight(e.pos.clone().add(new THREE.Vector3(0, 5, 0)), 0xff9040, 14, 46, 1.0);
      if (e.onHit) e.onHit(1);
      onShake(2.6);
    }
    if (t > 1.4) { const k = clamp((t - 1.4) / 1.1, 0, 1); e.apt.position.y = e.H / 2 - 1.2 - k * k * e.H * 0.55; e.apt.rotation.x = k * 0.22; }
    if (t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); if (aptLive === e) aptLive = null; return true; }
    return false;
  }

  /* 🌊 10번 차원 파도 — 균열에서 파도가 쏟아져 물 회오리로 날려버려요 */
  let tidalLive = null;
  function tidalWave(pos, R = 9, o = {}) {
    if (tidalLive) tidalLive.t = tidalLive.dur;
    const g = new THREE.Group(); g.position.copy(pos).setY(0);
    const mats = [];
    const bas = (c, op = 0.8) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    const portal = new THREE.Group(); portal.position.set(0, R * 1.15, -R * 0.9); g.add(portal);
    const crack = new THREE.Mesh(G.circle, bas(0x06283a, 0.95)); crack.material.blending = THREE.NormalBlending;
    crack.scale.set(R * 1.1, R * 0.75, 1); portal.add(crack);
    const prim = new THREE.Mesh(G.torusA, bas(0x2ac8ff, 0.95)); prim.scale.set(R * 0.9, R * 0.62, R * 0.9); portal.add(prim);
    const wave = new THREE.Group(); g.add(wave);
    const sheets = [];
    for (let i = 0; i < (Q ? 7 : 5); i++) {
      const sh = new THREE.Mesh(G.crescent, bas(i % 2 ? 0x7fe0ff : 0x1a9fff, 0.55));
      sh.position.set(0, R * 0.28, -R * 0.7 + i * R * 0.24);
      sh.scale.setScalar(R * (0.62 + i * 0.05)); sh.rotation.z = 0.4;
      wave.add(sh); sheets.push(sh);
    }
    const vortex = new THREE.Group(); vortex.position.set(0, 0, R * 0.25); g.add(vortex);
    const rings = [];
    for (let i = 0; i < 6; i++) {
      const r2 = new THREE.Mesh(G.torusB, bas(i % 2 ? 0xbff2ff : 0x2ac8ff, 0.8));
      r2.rotation.x = Math.PI / 2; r2.position.y = 0.4 + i * R * 0.3;
      r2.scale.setScalar(R * (0.55 - i * 0.055));
      vortex.add(r2); rings.push(r2);
    }
    const foam = new THREE.Mesh(G.disk, bas(0xe8fbff, 0.5)); foam.rotation.x = -Math.PI / 2; foam.position.y = 0.12; foam.scale.setScalar(R * 0.2); g.add(foam);
    const ripples = [];   // 🌊 바닥 물결 링이 왜곡되듯 퍼져나가요
    for (let i = 0; i < 4; i++) {
      const rp = new THREE.Mesh(G.thinRing, bas(i % 2 ? 0xbff2ff : 0x2ac8ff, 0.6));
      rp.rotation.x = -Math.PI / 2; rp.position.y = 0.1 + i * 0.02; rp.userData = { ph: i / 4 };
      g.add(rp); ripples.push(rp);
    }
    scene.add(g);
    const e = { kind: 'tidal', m: g, mats, portal, prim, wave, sheets, vortex, rings, foam, ripples, t: 0, dur: 3.0, R, pos: pos.clone(), stage: 0, onHit: o.onHit || null };
    fx.push(e); tidalLive = e;
    flashLight(pos.clone().add(new THREE.Vector3(0, R, 0)), 0x2ac8ff, 10, 42, 1.4);
    return e;
  }
  function stepTidal(e, dt) {
    const t = e.t, R = e.R;
    const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const open = ease(t / 0.6) * (1 - ease((t - 2.4) / 0.55));
    e.portal.scale.setScalar(Math.max(0.01, open * 1.5)); e.portal.rotation.z += dt * 0.9; e.prim.rotation.z -= dt * 2;
    const surge = ease((t - 0.45) / 0.8), drain = ease((t - 2.35) / 0.6);
    e.wave.position.z = surge * R * 0.85; e.wave.position.y = Math.sin(Math.min(1, surge) * Math.PI) * R * 0.32 * (1 - drain);
    e.sheets.forEach((sh, i) => { sh.rotation.z = 0.4 + t * (1.4 + i * 0.18); sh.material.opacity = 0.55 * surge * (1 - drain); sh.scale.setScalar(R * (0.62 + i * 0.05) * (0.5 + surge * 0.7)); });
    const spin = ease((t - 0.9) / 0.6) * (1 - drain);
    e.vortex.rotation.y += dt * (3 + spin * 9);
    e.vortex.scale.setScalar(Math.max(0.01, spin * 1.35));
    e.rings.forEach((r2, i) => { r2.rotation.z += dt * (2 + i); r2.material.opacity = 0.8 * spin; });
    e.foam.scale.setScalar(R * (0.2 + surge * 1.15)); e.foam.material.opacity = 0.5 * surge * (1 - drain);
    for (const rp of (e.ripples || [])) {
      const k = ((t * 0.55 + rp.userData.ph) % 1);
      rp.scale.set(R * (0.4 + k * 1.9), R * (0.3 + k * 1.45), 1);   // 타원으로 일그러진 물결
      rp.material.opacity = 0.6 * (1 - k) * surge * (1 - drain);
      rp.rotation.z = t * 0.35 + rp.userData.ph * 2;
    }
    if (Q && surge > 0.2 && drain < 0.6 && Math.random() < dt * 55)
      spark(e.pos.clone().add(new THREE.Vector3(rnd(-R, R) * 0.8, rnd(0.2, R * 0.7), rnd(-R, R) * 0.7)), Math.random() < 0.5 ? 0xbff2ff : 0x2ac8ff, { vx: rnd(-5, 5), vy: rnd(2, 8), vz: rnd(2, 9), g: 7, life: rnd(0.4, 0.9), s: rnd(0.16, 0.4), bounce: false });
    if (t >= 1.25 && e.stage < 1) {
      e.stage = 1;
      ring(e.pos.clone().setY(0.15), 0x2ac8ff, R * 2.2, 0.9);
      burst(e.pos.clone().setY(1.4), 0x9fe8ff, 40, 2.8);
      if (e.onHit) e.onHit(1);
      onShake(2.0);
    }
    if (t >= 2.0 && e.stage < 2) { e.stage = 2; if (e.onHit) e.onHit(2); onShake(1.4); }
    if (t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); if (tidalLive === e) tidalLive = null; return true; }
    return false;
  }

  /* 💀 영역전개 최종필살기 — 조각난 하늘에서 최종형 거인 실루엣(해골·긴 척추·갈비뼈)이 내려와 물어 으깨요. 원리만 재해석, 절차적 부위만 사용 */
  let domainLive = null;
  function domainSkull(pos, R = 12, o = {}) {
    focusLines(pos.clone().setY(2.2), 0xff2a4a, R * 0.85, 0.8); cutFrame(pos.clone().setY(2.2), R * 0.8, 0.8);   // ✏️ 영역전개 집중선+만화 컷
    if (domainLive) domainLive.t = domainLive.dur;
    const g = new THREE.Group(); g.position.copy(pos).setY(0);
    const mats = [];
    const lam = (c, e2 = 0) => { const m = new THREE.MeshLambertMaterial({ color: c, emissive: e2 }); mats.push(m); return m; };
    const bas = (c, op = 0.95) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    // 🌌 조각나는 하늘 — 거대한 어둠 돔 + 균열선 + 떨어지는 하늘 파편
    const dome = new THREE.Mesh(G.sphere, bas(0x07020f, 0.95)); dome.material.blending = THREE.NormalBlending; dome.material.side = THREE.BackSide;
    dome.scale.setScalar(R * 4.2); dome.position.y = R * 0.4; g.add(dome);
    const cracks = [];
    for (let i = 0; i < (Q ? 22 : 14); i++) {
      const a = i / 14 * TAU + rnd(-0.2, 0.2);
      const cr = new THREE.Mesh(G.box, bas(0xff2a4a, 0.95));
      cr.scale.set(R * rnd(1.2, 2.4), 0.09, 0.09);
      cr.position.set(Math.cos(a) * R * 1.7, R * rnd(1.6, 2.6), Math.sin(a) * R * 1.7);
      cr.rotation.set(rnd(-0.5, 0.5), -a, rnd(-0.7, 0.7));
      cr.visible = false; g.add(cr); cracks.push(cr);
    }
    for (let i = 0; i < (Q ? 18 : 10); i++) {   // 가지 균열 — 하늘이 거미줄처럼 갈라져요
      const a = rnd(0, TAU);
      const cr = new THREE.Mesh(G.box, bas(i % 3 ? 0xff8aa0 : 0xffe9a8, 0.8));
      cr.scale.set(R * rnd(0.5, 1.3), 0.045, 0.045);
      cr.position.set(Math.cos(a) * R * rnd(1.1, 2.3), R * rnd(1.4, 3.0), Math.sin(a) * R * rnd(1.1, 2.3));
      cr.rotation.set(rnd(-0.8, 0.8), -a + rnd(-0.6, 0.6), rnd(-1, 1));
      cr.visible = false; g.add(cr); cracks.push(cr);
    }
    const shards = [];
    for (let i = 0; i < (Q ? 16 : 10); i++) {
      const sh = new THREE.Mesh(G.shard, bas(i % 3 ? 0x8a5cff : 0xff5a7a, 0.9));
      const a = rnd(0, TAU), rr = rnd(R * 0.5, R * 2.1);
      sh.position.set(Math.cos(a) * rr, R * rnd(2.2, 3.4), Math.sin(a) * rr);
      sh.scale.setScalar(rnd(R * 0.1, R * 0.3)); sh.userData = { vy: rnd(2, 6), rot: rnd(1, 4) };
      sh.visible = false; g.add(sh); shards.push(sh);
    }
    // 💀 거대 해골 — 두개골·눈구멍(붉은 눈)·코·이빨·아래턱
    const bone = lam(0xf2ead8), boneD = lam(0xcbbfa4), dark = lam(0x12060d), eyeM = bas(0xff1a2a, 1);
    const skull = new THREE.Group(); g.add(skull); const eyeGlows = [];
    const mesh = (geo, m, x, y, z, sx, sy, sz, parent) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.scale.set(sx, sy, sz); (parent || skull).add(q); return q; };
    mesh(G.sphere, bone, 0, 0, 0, R * 0.95, R * 1.05, R * 1.0);                                  // 두개골
    mesh(G.box, bone, 0, -R * 0.78, R * 0.42, R * 1.05, R * 0.62, R * 0.72);                      // 얼굴 아래
    for (const sx of [-1, 1]) {
      mesh(G.sphere, dark, sx * R * 0.38, R * 0.02, R * 0.86, R * 0.3, R * 0.36, R * 0.2);        // 눈구멍
      mesh(G.sphere, eyeM, sx * R * 0.38, R * 0.0, R * 0.98, R * 0.16, R * 0.2, R * 0.09);      // 붉은 눈
      const eyeGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xff1a2a, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
      eyeGlow.position.set(sx * R * 0.38, 0, R * 1.02); eyeGlow.scale.setScalar(R * 0.85); skull.add(eyeGlow); mats.push(eyeGlow.material); eyeGlows.push(eyeGlow);
      const cheek = mesh(G.cone, boneD, sx * R * 0.82, -R * 0.55, R * 0.35, R * 0.18, R * 0.7, R * 0.14);
      cheek.rotation.z = sx * 0.5;
      for (let i = 0; i < 4; i++) { const horn = mesh(G.cone, boneD, sx * R * (0.55 + i * 0.2), R * (0.85 - i * 0.1), -R * 0.2, R * 0.11, R * 0.6, R * 0.09); horn.rotation.z = -sx * (0.5 + i * 0.3); }
    }
    const nose = mesh(G.cone, dark, 0, -R * 0.42, R * 0.82, R * 0.16, R * 0.4, R * 0.1); nose.rotation.x = Math.PI;
    const teeth = Q ? 9 : 7;
    for (let i = 0; i < teeth; i++) {   // 위 이빨
      const x = (i / (teeth - 1) - 0.5) * R * 1.05;
      const th = mesh(G.cone, bone, x, -R * 1.18, R * 0.66, R * 0.085, R * (i % 2 ? 0.34 : 0.5), R * 0.07);
      th.rotation.x = Math.PI;
    }
    const jaw = new THREE.Group(); jaw.position.set(0, -R * 1.05, -R * 0.15); skull.add(jaw);
    mesh(G.box, bone, 0, -R * 0.22, R * 0.42, R * 1.0, R * 0.34, R * 0.85, jaw);
    for (let i = 0; i < teeth; i++) {
      const x = (i / (teeth - 1) - 0.5) * R * 0.95;
      mesh(G.cone, bone, x, R * 0.08, R * 0.72, R * 0.075, R * (i % 2 ? 0.4 : 0.28), R * 0.065, jaw);
    }
    mesh(G.box, lam(0x7a0a18, 0x2a0206), 0, -R * 0.95, R * 0.3, R * 0.85, R * 0.4, R * 0.6);      // 입속 어둠
    // 🦴 최종형 거인 실루엣 — 긴 척추·갈비뼈·늘어진 팔·긴 머리칼 (전부 절차적 부위)
    const titan = new THREE.Group(); skull.add(titan);
    const spineSegs = [], ribs = [], arms = [], hairStrands = [];
    const hairM = lam(0x17100c);
    for (let i = 0; i < (Q ? 14 : 10); i++) {   // 머리칼 — 얼굴 양옆·뒤로 길게 늘어져요
      const sx = i % 2 ? 1 : -1, lane = Math.floor(i / 2);
      const hair = mesh(G.cone, hairM, sx * R * (0.55 + lane * 0.14), -R * (0.55 + lane * 0.12), R * (0.25 - lane * 0.22), R * 0.09, R * (1.7 + lane * 0.22), R * 0.07, titan);
      hair.rotation.x = Math.PI; hair.rotation.z = sx * (0.12 + lane * 0.05);
      hairStrands.push(hair);
    }
    for (let i = 0; i < 11; i++) {   // 척추 — 머리 뒤에서 하늘로 길게 이어져요
      const k = i / 10;
      const seg = new THREE.Group();
      seg.position.set(Math.sin(k * 2.4) * R * 0.35, R * (0.75 + i * 0.62), -R * (0.55 + i * 0.34));
      const vert = mesh(G.box, i % 2 ? boneD : bone, 0, 0, 0, R * (0.52 - k * 0.2), R * 0.34, R * 0.42, seg);
      vert.rotation.x = 0.35;
      const spike = mesh(G.cone, boneD, 0, R * 0.34, -R * 0.22, R * 0.1, R * (0.75 - k * 0.3), R * 0.08, seg);
      spike.rotation.x = -0.7;
      titan.add(seg); spineSegs.push(seg);
      if (i >= 1 && i <= 8) {   // 갈비뼈 — 척추에서 양쪽으로 크게 휘어 내려와요
        const rib = new THREE.Mesh(G.torusA, i % 2 ? boneD : bone);
        const rw = R * (1.55 - Math.abs(i - 4.5) * 0.16);
        rib.scale.set(rw / 1.25, R * (1.15 - Math.abs(i - 4.5) * 0.08) / 1.25, 1);
        rib.position.set(seg.position.x, seg.position.y - R * 0.55, seg.position.z + R * 0.25);
        rib.rotation.x = 0.25;
        titan.add(rib); ribs.push(rib);
      }
    }
    for (const sx of [-1, 1]) {   // 늘어진 긴 팔 + 손가락 발톱
      const arm = new THREE.Group(); arm.position.set(sx * R * 1.65, R * 2.1, -R * 1.15); titan.add(arm);
      const upper = mesh(G.cyl, boneD, 0, -R * 1.15, 0, R * 0.17, R * 2.3, R * 0.17, arm); upper.rotation.z = sx * 0.14;
      const fore = mesh(G.cyl, bone, sx * R * 0.32, -R * 3.35, R * 0.12, R * 0.13, R * 2.2, R * 0.13, arm); fore.rotation.z = -sx * 0.1;
      mesh(G.sphere, bone, sx * R * 0.42, -R * 4.5, R * 0.18, R * 0.34, R * 0.42, R * 0.2, arm);
      for (let f = 0; f < 4; f++) {
        const claw = mesh(G.cone, bone, sx * R * (0.2 + f * 0.16), -R * 5.05, R * 0.2, R * 0.07, R * 0.72, R * 0.06, arm);
        claw.rotation.x = Math.PI; claw.rotation.z = sx * (f - 1.5) * 0.16;
      }
      arms.push(arm);
    }
    // 🔮 하늘·땅 다겹 마법진 — 붉은 어둠에 금빛 룬이 대비돼요
    const magicSky = new THREE.Group(); magicSky.position.y = R * 3.15; magicSky.rotation.x = Math.PI / 2.25; g.add(magicSky);
    const magicGround = new THREE.Group(); magicGround.position.y = 0.14; magicGround.rotation.x = Math.PI / 2; g.add(magicGround);
    const magicRings = [];
    [[magicSky, 0xffd27a, 2.15], [magicSky, 0xff2a4a, 1.72], [magicSky, 0xffffff, 1.3], [magicGround, 0xffd27a, 1.5], [magicGround, 0xff2a4a, 1.18], [magicGround, 0xb89bff, 0.86]].forEach(([parent, c, rr], i) => {
      const mr = new THREE.Mesh(i % 2 ? G.torusB : G.torusA, bas(c, 0.9));
      mr.scale.setScalar(R * rr * 0.62); parent.add(mr); magicRings.push(mr);
    });
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * TAU, rune = new THREE.Mesh(G.box, bas(i % 2 ? 0xffe9a8 : 0xff8aa0, 0.95));
      rune.scale.set(R * 0.045, R * 0.16, 0.05);
      rune.position.set(Math.cos(a) * R * 2.55, Math.sin(a) * R * 2.55, 0); rune.rotation.z = a + Math.PI / 2;
      magicSky.add(rune);
    }
    skull.position.y = R * 4.6; skull.scale.setScalar(0.01);
    const ringM = new THREE.Mesh(G.torusA, bas(0xff2a4a, 0.95)); ringM.rotation.x = Math.PI / 2; ringM.position.y = 0.2; ringM.scale.setScalar(R * 1.4); g.add(ringM);
    scene.add(g);
    const e = { kind: 'domainult', m: g, mats, dome, cracks, shards, skull, jaw, ringM, titan, spineSegs, ribs, arms, hairStrands, eyeGlows, magicSky, magicGround, magicRings, t: 0, dur: 4.6, R, pos: pos.clone(), stage: 0, onBite: o.onBite || null, onEnd: o.onEnd || null };
    fx.push(e); domainLive = e;
    flashLight(pos.clone().add(new THREE.Vector3(0, R * 2, 0)), 0xff2a4a, 14, 60, 2.2);
    return e;
  }
  function stepDomainSkull(e, dt) {
    const t = e.t, R = e.R;
    const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const seg = (a, b) => ease((t - a) / (b - a));
    const dark = seg(0, 0.7) * (1 - seg(3.9, 4.55));
    e.dome.material.opacity = 0.95 * dark;
    e.dome.scale.setScalar(R * (4.6 - seg(0, 0.9) * 0.5 + seg(3.9, 4.55) * 0.8));
    e.cracks.forEach((cr, i) => { cr.visible = t > 0.35 + i * 0.06 && t < 4.1; cr.material.opacity = 0.95 * dark; });
    e.shards.forEach((sh) => {
      sh.visible = t > 0.6 && t < 4.2;
      if (!sh.visible) return;
      sh.position.y -= sh.userData.vy * dt; sh.rotation.x += dt * sh.userData.rot; sh.rotation.y += dt * sh.userData.rot * 0.7;
      if (sh.position.y < 0.3) sh.position.y = R * 3.2;
      sh.material.opacity = 0.9 * dark;
    });
    // 해골: 하늘에서 내려와(0.7~1.7) 입 벌리고(1.5~2.1) 물어 으깨고(2.15) 조인 뒤(2.15~3.0) 올라가 사라져요
    const descend = seg(0.7, 1.75), bite = seg(2.02, 2.18), rise = seg(3.25, 4.3);
    e.skull.scale.setScalar(Math.max(0.01, (0.25 + descend * 1.05) * (1 - rise * 0.85)));
    e.skull.position.y = R * (4.6 - descend * 3.05 + rise * 3.4) + Math.sin(t * 26) * R * 0.015 * seg(2.18, 2.35) * (1 - seg(2.9, 3.2));
    e.skull.rotation.x = 0.18 + bite * 0.34 - rise * 0.2;
    e.skull.rotation.y = Math.sin(t * 1.4) * 0.05 * (1 - bite);
    const jawOpen = seg(1.45, 2.02) * (1 - seg(2.1, 2.24)) + seg(3.0, 3.35) * 0.55 * (1 - rise);
    e.jaw.rotation.x = jawOpen * 0.62;
    e.ringM.scale.setScalar(R * (1.4 + seg(0, 1) * 0.5 + Math.sin(t * 6) * 0.05));
    e.ringM.material.opacity = 0.95 * dark;
    // 거인 몸짓 — 척추 물결, 갈비뼈 호흡, 팔 흔들림, 머리칼, 붉은 눈 맥동
    if (e.spineSegs) e.spineSegs.forEach((seg2, i) => { seg2.rotation.z = Math.sin(t * 1.7 - i * 0.55) * 0.07 * descend; seg2.position.x = Math.sin(i / 10 * 2.4 + t * 0.9) * R * 0.35; });
    if (e.ribs) e.ribs.forEach((rib, i) => { const br = 1 + Math.sin(t * 2.2 - i * 0.5) * 0.045; rib.scale.x = rib.userData.sx ? rib.userData.sx * br : (rib.userData.sx = rib.scale.x); });
    if (e.arms) e.arms.forEach((arm, i) => { arm.rotation.z = (i ? -1 : 1) * (0.06 + Math.sin(t * 1.3 + i * 2) * 0.09) * descend; arm.rotation.x = Math.sin(t * 1.1 + i) * 0.08 * descend; });
    if (e.hairStrands) e.hairStrands.forEach((hair, i) => { hair.rotation.z += Math.sin(t * 3 + i) * dt * 0.12; });
    if (e.eyeGlows) e.eyeGlows.forEach((eg) => { eg.scale.setScalar(R * (0.8 + Math.sin(t * 9) * 0.14 + bite * 0.35)); eg.material.opacity = 0.75 + bite * 0.25; });
    if (e.magicSky) { e.magicSky.rotation.z += dt * 1.5; e.magicSky.scale.setScalar(Math.max(0.01, dark)); }
    if (e.magicGround) { e.magicGround.rotation.z -= dt * 1.1; e.magicGround.scale.setScalar(Math.max(0.01, dark)); }
    if (e.magicRings) e.magicRings.forEach((mr, i) => { mr.rotation.z += dt * (i % 2 ? -2.2 : 1.7); mr.material.opacity = 0.9 * dark; });
    if (Q && t > 0.7 && t < 3.6 && Math.random() < dt * 36)
      spark(e.pos.clone().add(new THREE.Vector3(rnd(-R, R) * 1.2, rnd(0.3, R * 1.6), rnd(-R, R) * 1.2)), [0xff5a7a, 0xffe9a8, 0xb89bff, 0xffffff][(Math.random() * 4) | 0], { vy: rnd(1, 5), g: 2, life: rnd(0.5, 1.1), s: rnd(0.2, 0.5), bounce: false });
    if (t >= 2.2 && e.stage < 1) {
      e.stage = 1;
      explosion(e.pos.clone().setY(R * 0.5), 0xff2a4a, 3.4);
      burst(e.pos.clone().setY(R * 0.4), 0xf2ead8, 46, 3.2);
      debris(e.pos.clone().setY(1), 0x9a8a76, Q ? 44 : 24);
      ring(e.pos.clone().setY(0.15), 0xff2a4a, R * 2.4, 1.1);
      smoke(e.pos.x, e.pos.z, R * 1.2, 3.6);
      if (e.onBite) e.onBite(1);
      onShake(3.2);
    }
    if (t >= 3.0 && e.stage < 2) { e.stage = 2; if (e.onBite) e.onBite(2); onShake(1.8); }
    if (t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); if (domainLive === e) domainLive = null; if (e.onEnd) e.onEnd(); return true; }
    return false;
  }


  /* 🏹 궁수 영역전개 — 하늘 전체 소용돌이 + 우박 다단 낙하 */
  function domainArcher(pos, R = 12, o = {}) {
    focusLines(pos.clone().setY(2.2), 0xff2a4a, R * 0.85, 0.8); cutFrame(pos.clone().setY(2.2), R * 0.8, 0.8);   // ✏️ 영역전개 집중선+만화 컷
    if (domainLive) domainLive.t = domainLive.dur;
    const g = new THREE.Group(); g.position.copy(pos).setY(0);
    const mats = [];
    const bas = (c, op = 0.9) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    const dome = new THREE.Mesh(G.sphere, bas(0x061826, 0.9)); dome.material.blending = THREE.NormalBlending; dome.material.side = THREE.BackSide;
    dome.scale.setScalar(R * 4.4); dome.position.y = R * 0.4; g.add(dome);
    const vortex = new THREE.Group(); vortex.position.y = R * 2.5; g.add(vortex);
    const rings = [];
    for (let i = 0; i < 6; i++) {
      const mr = new THREE.Mesh(i % 2 ? G.torusB : G.torusA, bas([0x9fe4ff, 0xffffff, 0xffd27a, 0x7fd0ff][i % 4], 0.9));
      mr.rotation.x = Math.PI / 2; mr.position.y = -i * R * 0.34; mr.scale.setScalar(R * (2.3 - i * 0.3));
      vortex.add(mr); rings.push(mr);
    }
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * TAU, rune = new THREE.Mesh(G.box, bas(i % 2 ? 0xffe9a8 : 0xbfefff, 0.95));
      rune.scale.set(R * 0.04, R * 0.15, 0.05);
      rune.position.set(Math.cos(a) * R * 2.75, Math.sin(a) * R * 2.75, 0); rune.rotation.z = a + Math.PI / 2;
      const holder = new THREE.Group(); holder.rotation.x = Math.PI / 2; holder.add(rune); vortex.add(holder); rings.push(holder);
    }
    const hail = [];
    const hailM = bas(0xdff6ff, 0.95), hailCore = bas(0xffffff, 0.98);
    for (let i = 0; i < (Q ? 42 : 26); i++) {
      const h = new THREE.Mesh(G.icicle, i % 3 ? hailM : hailCore);
      const a = rnd(0, TAU), rr = rnd(0, R * 1.15);
      h.userData = { x: Math.cos(a) * rr, z: Math.sin(a) * rr, delay: rnd(0.55, 3.1), speed: rnd(16, 26), spin: rnd(2, 6) };
      h.scale.set(R * rnd(0.06, 0.12), R * rnd(0.4, 0.75), R * rnd(0.06, 0.12));
      h.rotation.x = Math.PI; h.visible = false; g.add(h); hail.push(h);
    }
    const ground = new THREE.Group(); ground.position.y = 0.14; ground.rotation.x = Math.PI / 2; g.add(ground);
    [[0x9fe4ff, 1.5], [0xffd27a, 1.15], [0xffffff, 0.8]].forEach(([c, rr], i) => {
      const mr = new THREE.Mesh(i % 2 ? G.torusB : G.torusA, bas(c, 0.85)); mr.scale.setScalar(R * rr * 0.62); ground.add(mr); rings.push(mr);
    });
    scene.add(g);
    const e = { kind: 'domainarcher', m: g, mats, dome, vortex, rings, hail, ground, t: 0, dur: 4.6, R, pos: pos.clone(), stage: 0, onHit: o.onHit || o.onBite || null, onEnd: o.onEnd || null };
    fx.push(e); domainLive = e;
    flashLight(pos.clone().add(new THREE.Vector3(0, R * 2, 0)), 0x9fe4ff, 14, 60, 2.2);
    return e;
  }
  function stepDomainArcher(e, dt) {
    const t = e.t, R = e.R;
    const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const seg = (a, b) => ease((t - a) / (b - a));
    const dark = seg(0, 0.7) * (1 - seg(3.9, 4.55));
    e.dome.material.opacity = 0.9 * dark;
    e.vortex.rotation.y += dt * (2.2 + seg(0.5, 1.5) * 3.5);
    e.vortex.scale.setScalar(Math.max(0.01, seg(0, 0.9) * (1 - seg(3.8, 4.5) * 0.7)));
    e.rings.forEach((mr, i) => { mr.rotation.z += dt * (i % 2 ? -2.6 : 2.0); if (mr.material) mr.material.opacity = 0.9 * dark; });
    e.ground.rotation.z -= dt * 1.4; e.ground.scale.setScalar(Math.max(0.01, dark));
    e.hail.forEach((h) => {
      const lt = t - h.userData.delay;
      h.visible = lt > 0 && lt < 1.15;
      if (!h.visible) return;
      h.position.set(h.userData.x + Math.sin(lt * 9) * 0.3, R * 2.45 - lt * h.userData.speed, h.userData.z);
      h.rotation.y += dt * h.userData.spin;
      if (h.position.y < 0.4 && !h.userData.hit) {
        h.userData.hit = true;
        ring(e.pos.clone().add(new THREE.Vector3(h.userData.x, 0.12, h.userData.z)), 0x9fe4ff, R * 0.35, 0.4);
        if (Q) burst(e.pos.clone().add(new THREE.Vector3(h.userData.x, 0.5, h.userData.z)), 0xdff6ff, 5, 1.2);
      }
    });
    if (Q && t > 0.6 && t < 3.8 && Math.random() < dt * 42)
      spark(e.pos.clone().add(new THREE.Vector3(rnd(-R, R) * 1.3, rnd(0.3, R * 1.8), rnd(-R, R) * 1.3)), [0x9fe4ff, 0xffffff, 0xffe9a8][(Math.random() * 3) | 0], { vy: rnd(-6, -2), g: 0, life: rnd(0.4, 0.9), s: rnd(0.18, 0.42), bounce: false });
    [1.15, 1.85, 2.55, 3.25].forEach((at, i) => {
      if (t >= at && e.stage < i + 1) { e.stage = i + 1; explosion(e.pos.clone().setY(R * 0.35), 0x9fe4ff, 1.8); ring(e.pos.clone().setY(0.15), 0xffffff, R * (1.4 + i * 0.3), 0.8); if (e.onHit) e.onHit(i + 1); onShake(1.7); }
    });
    if (t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); if (domainLive === e) domainLive = null; if (e.onEnd) e.onEnd(); return true; }
    return false;
  }

  /* ⚔️ 전사 영역전개 — 맵 절반이 갈라지고 갈라진 공간이 검게 그을려요 */
  function domainWarrior(pos, R = 12, o = {}) {
    focusLines(pos.clone().setY(2.2), 0xff2a4a, R * 0.85, 0.8); cutFrame(pos.clone().setY(2.2), R * 0.8, 0.8);   // ✏️ 영역전개 집중선+만화 컷
    if (domainLive) domainLive.t = domainLive.dur;
    const g = new THREE.Group(); g.position.copy(pos).setY(0); g.rotation.y = o.yaw || 0;
    const mats = [];
    const bas = (c, op = 0.92) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    const lam = (c, e2 = 0) => { const m = new THREE.MeshLambertMaterial({ color: c, emissive: e2 }); mats.push(m); return m; };
    const dome = new THREE.Mesh(G.sphere, bas(0x160806, 0.88)); dome.material.blending = THREE.NormalBlending; dome.material.side = THREE.BackSide;
    dome.scale.setScalar(R * 4.4); dome.position.y = R * 0.4; g.add(dome);
    // 갈라진 두 지형판 — 좌우로 벌어지며 기울어요 (가짜 레이어, 복구 쉬움)
    const halves = [];
    for (const sx of [-1, 1]) {
      const half = new THREE.Group(); g.add(half);
      const top = new THREE.Mesh(G.box, lam(0x6a7a4a)); top.scale.set(R * 2.6, R * 0.28, R * 3.4); top.position.set(sx * R * 1.3, -R * 0.12, 0); half.add(top);
      const soil = new THREE.Mesh(G.box, lam(0x5a3a22)); soil.scale.set(R * 2.6, R * 0.55, R * 3.4); soil.position.set(sx * R * 1.3, -R * 0.55, 0); half.add(soil);
      const rock = new THREE.Mesh(G.box, lam(0x3a3230)); rock.scale.set(R * 2.6, R * 0.8, R * 3.4); rock.position.set(sx * R * 1.3, -R * 1.2, 0); half.add(rock);
      const scorchEdge = new THREE.Mesh(G.box, lam(0x0a0505, 0x1a0202)); scorchEdge.scale.set(R * 0.22, R * 1.7, R * 3.4); scorchEdge.position.set(sx * R * 0.08, -R * 0.75, 0); half.add(scorchEdge);
      half.userData.sx = sx; halves.push(half);
    }
    // 검게 그을린 갈라진 공간 + 불빛 균열
    const voidBox = new THREE.Mesh(G.box, bas(0x000000, 0.96)); voidBox.material.blending = THREE.NormalBlending;
    voidBox.scale.set(R * 0.1, R * 2.2, R * 3.5); voidBox.position.y = -R * 0.7; g.add(voidBox);
    const seams = [];
    for (let i = 0; i < 9; i++) {
      const seam = new THREE.Mesh(G.box, bas(i % 2 ? 0xff5a2a : 0xffd27a, 0.95));
      seam.scale.set(0.09, R * rnd(0.7, 1.8), R * rnd(0.25, 0.7));
      seam.position.set(rnd(-0.2, 0.2), -R * rnd(0.3, 1.1), -R * 1.6 + i * R * 0.4);
      seam.rotation.x = rnd(-0.4, 0.4); g.add(seam); seams.push(seam);
    }
    // 십자 섬광 + 다겹 마법진
    const cross = new THREE.Group(); cross.position.y = R * 0.9; g.add(cross);
    const cv = new THREE.Mesh(G.box, bas(0xffffff, 0.98)); cv.scale.set(0.14, R * 3.6, 0.08); cross.add(cv);
    const ch = new THREE.Mesh(G.box, bas(0xffe9a8, 0.95)); ch.scale.set(R * 4.2, 0.14, 0.08); cross.add(ch);
    const magic = new THREE.Group(); magic.position.y = 0.16; magic.rotation.x = Math.PI / 2; g.add(magic);
    const rings = [];
    [[0xffd27a, 1.9], [0xff5a2a, 1.45], [0xffffff, 1.0]].forEach(([c, rr], i) => {
      const mr = new THREE.Mesh(i % 2 ? G.torusB : G.torusA, bas(c, 0.9)); mr.scale.setScalar(R * rr * 0.62); magic.add(mr); rings.push(mr);
    });
    for (let i = 0; i < 20; i++) {
      const a = i / 20 * TAU, rune = new THREE.Mesh(G.box, bas(i % 2 ? 0xffe9a8 : 0xff8a5a, 0.95));
      rune.scale.set(R * 0.04, R * 0.15, 0.05);
      rune.position.set(Math.cos(a) * R * 2.25, Math.sin(a) * R * 2.25, 0); rune.rotation.z = a + Math.PI / 2;
      magic.add(rune);
    }
    scene.add(g);
    const e = { kind: 'domainwarrior', m: g, mats, dome, halves, voidBox, seams, cross, magic, rings, t: 0, dur: 4.6, R, pos: pos.clone(), stage: 0, onHit: o.onHit || o.onBite || null, onEnd: o.onEnd || null };
    fx.push(e); domainLive = e;
    flashLight(pos.clone().add(new THREE.Vector3(0, R * 1.4, 0)), 0xff8a3a, 15, 60, 2.0);
    return e;
  }
  function stepDomainWarrior(e, dt) {
    const t = e.t, R = e.R;
    const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const seg = (a, b) => ease((t - a) / (b - a));
    const dark = seg(0, 0.6) * (1 - seg(3.9, 4.55));
    const split = seg(0.55, 1.45) * (1 - seg(3.55, 4.45));
    e.dome.material.opacity = 0.88 * dark;
    e.halves.forEach((half) => {
      const sx = half.userData.sx;
      half.position.x = sx * split * R * 0.95;
      half.position.y = -split * R * 0.35 + Math.sin(t * 7 + sx) * R * 0.015 * split;
      half.rotation.z = sx * split * 0.16;
    });
    e.voidBox.scale.x = R * (0.1 + split * 1.75);
    e.voidBox.material.opacity = 0.96 * Math.max(dark, split);
    e.seams.forEach((seam, i) => { seam.material.opacity = (0.55 + 0.45 * Math.sin(t * 8 + i * 1.7)) * split; seam.visible = split > 0.03; });
    const crossK = seg(0.35, 0.8) * (1 - seg(1.7, 2.5));
    e.cross.scale.setScalar(Math.max(0.01, 0.4 + crossK * 1.1));
    e.cross.children.forEach((c) => { c.material.opacity = 0.98 * crossK; });
    e.magic.rotation.z += dt * 1.7; e.magic.scale.setScalar(Math.max(0.01, dark));
    e.rings.forEach((mr, i) => { mr.rotation.z += dt * (i % 2 ? -2.4 : 1.8); mr.material.opacity = 0.9 * dark; });
    if (Q && t > 0.7 && t < 3.7 && Math.random() < dt * 38)
      spark(e.pos.clone().add(new THREE.Vector3(rnd(-R, R) * 0.5, rnd(0.2, R * 0.9), rnd(-R, R) * 1.5)), [0xff8a3a, 0xffe9a8, 0x2a1a12][(Math.random() * 3) | 0], { vy: rnd(2, 7), g: 5, life: rnd(0.5, 1.1), s: rnd(0.2, 0.5), bounce: false });
    if (t >= 1.0 && e.stage < 1) { e.stage = 1; explosion(e.pos.clone().setY(R * 0.4), 0xff8a3a, 2.6); debris(e.pos.clone().setY(1), 0x4a3828, Q ? 40 : 22); ring(e.pos.clone().setY(0.15), 0xffd27a, R * 2.3, 1.0); if (e.onHit) e.onHit(1); onShake(3.0); }
    if (t >= 2.4 && e.stage < 2) { e.stage = 2; if (e.onHit) e.onHit(2); onShake(1.8); }
    if (t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); if (domainLive === e) domainLive = null; if (e.onEnd) e.onEnd(); return true; }
    return false;
  }


  /* 🔮 11번 룬 빔 — 하늘 룬 원이 열리고 에너지 빔이 내리꽂혀요 (릴스 연출 원리 재해석) */
  let runeLive = null;
  function runeBeam(pos, R = 7, o = {}) {
    if (runeLive) runeLive.t = runeLive.dur;
    const g = new THREE.Group(); g.position.copy(pos).setY(0);
    const mats = [];
    const bas = (c, op = 0.95) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    const circle = new THREE.Group(); circle.position.y = R * 2.1; circle.rotation.x = Math.PI / 2.6; g.add(circle);
    const rings = [];
    const ringCols = [0xff8a2a, 0x8a5cff, 0xff5a1e, 0xb44dff, 0xff6a1a]; // v67 주황/보라 마법진
    for (let i = 0; i < 5; i++) {
      const r2 = new THREE.Mesh(i % 2 ? G.torusB : G.torusA, bas(ringCols[i], 0.95));
      r2.scale.setScalar(R * (0.34 + i * 0.19)); circle.add(r2); rings.push(r2);
    }
    const hexM = new THREE.Mesh(G.hex, bas(0xff8a2a, 0.45)); hexM.scale.setScalar(R * 0.72); circle.add(hexM); rings.push(hexM);
    for (let layer = 0; layer < 2; layer++) for (let i = 0; i < 16; i++) {
      const a = i / 16 * TAU + layer * 0.2, rune = new THREE.Mesh(G.box, bas(layer ? 0x8a5cff : 0xff8a2a, 0.98));
      rune.scale.set(R * 0.06, R * (layer ? 0.14 : 0.2), 0.05);
      const rr = R * (layer ? 0.62 : 1.02);
      rune.position.set(Math.cos(a) * rr, Math.sin(a) * rr, 0); rune.rotation.z = a + Math.PI / 2;
      circle.add(rune);
    }
    // 땅에도 마법진이 겹쳐 열려요
    const groundMagic = new THREE.Group(); groundMagic.position.y = 0.12; groundMagic.rotation.x = Math.PI / 2; g.add(groundMagic);
    [[0xff8a2a, 1.15], [0x8a5cff, 0.88], [0xff5a1e, 0.6]].forEach(([c, rr], i) => {
      const mr = new THREE.Mesh(i % 2 ? G.torusB : G.torusA, bas(c, 0.8));
      mr.scale.setScalar(R * rr * 0.62); groundMagic.add(mr); rings.push(mr);
    });
    const beamOuter = new THREE.Mesh(G.cyl, bas(0x8a5cff, 0.55));
    beamOuter.scale.set(R * 0.5, R * 2.1, R * 0.5); beamOuter.position.y = R * 1.05; beamOuter.visible = false; g.add(beamOuter);
    const beam = new THREE.Mesh(G.cyl, bas(0x8a5cff, 0.9));
    beam.scale.set(R * 0.34, R * 2.1, R * 0.34); beam.position.y = R * 1.05; beam.visible = false; g.add(beam);
    const core = new THREE.Mesh(G.cyl, bas(0xff8a2a, 0.98)); // v67 코어 주황
    core.scale.set(R * 0.15, R * 2.1, R * 0.15); core.position.y = R * 1.05; core.visible = false; g.add(core);
    // 🔆 렌즈 플레어: 착탄점 가로 빛줄기 + 육각 고스트가 빔을 따라 떠요
    const flareM = new THREE.SpriteMaterial({ map: glow, color: 0xff8a2a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    mats.push(flareM);
    const flare = new THREE.Sprite(flareM); flare.position.y = R * 0.35; flare.scale.set(R * 3.4, R * 0.5, 1); g.add(flare);
    const ghosts = [];
    for (let i = 0; i < 3; i++) {
      const gh = new THREE.Mesh(G.hex, bas([0x8a5cff, 0xff8a2a, 0xb44dff][i], 0));
      gh.position.y = R * (0.7 + i * 0.55); gh.scale.setScalar(R * (0.3 - i * 0.06));
      g.add(gh); ghosts.push(gh);
    }
    scene.add(g);
    const e = { kind: 'runebeam', m: g, mats, circle, rings, beam, beamOuter, core, groundMagic, flare, ghosts, t: 0, dur: 2.4, R, pos: pos.clone(), stage: 0, onHit: o.onHit || null };
    fx.push(e); runeLive = e;
    flashLight(pos.clone().add(new THREE.Vector3(0, R * 1.6, 0)), 0xb89bff, 11, 42, 1.4);
    return e;
  }
  function stepRuneBeam(e, dt) {
    const t = e.t, R = e.R;
    const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const open = ease(t / 0.55) * (1 - ease((t - 1.9) / 0.45));
    e.circle.scale.setScalar(Math.max(0.01, open * 1.35));
    e.circle.rotation.z += dt * 2.4;
    e.rings.forEach((r2, i) => { r2.rotation.z += dt * (i % 2 ? -3 : 3); });
    const firing = t >= 0.75 && t < 1.85;
    e.beam.visible = e.core.visible = firing; if (e.beamOuter) e.beamOuter.visible = firing;
    if (e.groundMagic) { e.groundMagic.rotation.z -= dt * 1.8; e.groundMagic.scale.setScalar(Math.max(0.01, open)); }
    if (e.flare) {
      e.flare.material.opacity = firing ? 0.55 + Math.random() * 0.3 : Math.max(0, e.flare.material.opacity - dt * 3);
      e.flare.scale.x = R * (3.0 + Math.sin(t * 23) * 0.7);
      (e.ghosts || []).forEach((gh, i) => { gh.material.opacity = firing ? 0.4 - i * 0.1 : 0; gh.rotation.z += dt * (1.5 + i); gh.position.x = Math.sin(t * 2.4 + i * 2.1) * R * 0.35; });
    }
    if (firing) {
      const flick = 0.85 + Math.random() * 0.35;
      e.beam.scale.x = e.beam.scale.z = R * 0.34 * flick;
      if (e.beamOuter) e.beamOuter.scale.x = e.beamOuter.scale.z = R * 0.5 * (2 - flick);
      e.core.scale.x = e.core.scale.z = R * 0.15 * flick;
      if (Q && Math.random() < dt * 50)
        spark(e.pos.clone().add(new THREE.Vector3(rnd(-R, R) * 0.4, rnd(0.2, R * 0.5), rnd(-R, R) * 0.4)), Math.random() < 0.5 ? 0x8a5cff : 0xff8a2a, { vx: rnd(-6, 6), vy: rnd(2, 9), vz: rnd(-6, 6), g: 8, life: rnd(0.35, 0.8), s: rnd(0.16, 0.42), bounce: false });
    }
    if (t >= 0.8 && e.stage < 1) {
      e.stage = 1;
      explosion(e.pos.clone().setY(1), 0xb89bff, 2.4);
      ring(e.pos.clone().setY(0.15), 0xb89bff, R * 2.0, 0.8);
      if (e.onHit) e.onHit(1);
      onShake(1.9);
    }
    if (t >= 1.45 && e.stage < 2) { e.stage = 2; if (e.onHit) e.onHit(2); onShake(1.2); }
    if (t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); if (runeLive === e) runeLive = null; return true; }
    return false;
  }

  /* 🔥 12번 화염 파도 — 붉은 하늘 아래 화염 물결이 쓸고 지나가요 */
  let fireWaveLive = null;
  function fireWave(pos, R = 9, o = {}) {
    if (fireWaveLive) fireWaveLive.t = fireWaveLive.dur;
    const g = new THREE.Group(); g.position.copy(pos).setY(0);
    const mats = [];
    const bas = (c, op = 0.8) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    const sheets = [];
    for (let i = 0; i < (Q ? 8 : 6); i++) {
      const sh = new THREE.Mesh(G.crescent, bas(i % 2 ? 0xffd27a : 0xff5a2a, 0.6));
      sh.position.set(0, R * 0.3, -R * 0.85 + i * R * 0.26);
      sh.scale.setScalar(R * (0.6 + i * 0.05)); sh.rotation.z = 0.5;
      g.add(sh); sheets.push(sh);
    }
    const ground = new THREE.Mesh(G.disk, bas(0xff7a2a, 0.45));
    ground.rotation.x = -Math.PI / 2; ground.position.y = 0.12; ground.scale.setScalar(R * 0.2); g.add(ground);
    scene.add(g);
    const e = { kind: 'firewave', m: g, mats, sheets, ground, t: 0, dur: 2.8, R, pos: pos.clone(), stage: 0, onHit: o.onHit || null };
    fx.push(e); fireWaveLive = e;
    flashLight(pos.clone().add(new THREE.Vector3(0, R * 0.8, 0)), 0xff7a2a, 12, 44, 1.5);
    return e;
  }
  function stepFireWave(e, dt) {
    const t = e.t, R = e.R;
    const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const surge = ease(t / 0.85), drain = ease((t - 2.2) / 0.55);
    e.sheets.forEach((sh, i) => {
      sh.position.z = -R * 0.85 + i * R * 0.26 + surge * R * 0.95;
      sh.position.y = R * 0.3 + Math.sin(Math.min(1, surge) * Math.PI) * R * 0.3 * (1 - drain);
      sh.rotation.z = 0.5 + t * (1.6 + i * 0.2);
      sh.material.opacity = 0.6 * surge * (1 - drain);
      sh.scale.setScalar(R * (0.6 + i * 0.05) * (0.45 + surge * 0.8));
    });
    e.ground.scale.setScalar(R * (0.2 + surge * 1.2)); e.ground.material.opacity = 0.45 * surge * (1 - drain);
    if (Q && surge > 0.2 && drain < 0.6 && Math.random() < dt * 55)
      spark(e.pos.clone().add(new THREE.Vector3(rnd(-R, R) * 0.85, rnd(0.2, R * 0.65), rnd(-R, R) * 0.8)), Math.random() < 0.5 ? 0xffd27a : 0xff5a2a, { vx: rnd(-4, 4), vy: rnd(2, 8), vz: rnd(2, 8), g: 6, life: rnd(0.4, 0.9), s: rnd(0.18, 0.45), bounce: false });
    if (t >= 0.9 && e.stage < 1) {
      e.stage = 1;
      ring(e.pos.clone().setY(0.15), 0xff7a2a, R * 2.1, 0.85);
      burst(e.pos.clone().setY(1.2), 0xffa04a, 38, 2.7);
      flamePatch(e.pos.clone(), 2.2, 3.0);
      if (e.onHit) e.onHit(1);
      onShake(1.9);
    }
    if (t >= 1.7 && e.stage < 2) { e.stage = 2; if (e.onHit) e.onHit(2); onShake(1.1); }
    if (t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); if (fireWaveLive === e) fireWaveLive = null; return true; }
    return false;
  }


  /* 🌍 13번 지형 가르기 — 홍해 가르듯 땅이 여러 겹 레이어로 갈라지고 무너져요 (가짜 레이어, 끝나면 복구) */
  let terraLive = null;
  function terraSplit(pos, R = 10, o = {}) {
    if (terraLive) terraLive.t = terraLive.dur;
    const g = new THREE.Group(); g.position.copy(pos).setY(0);
    const mats = [];
    const lam = (c, op = 1) => { const m = new THREE.MeshLambertMaterial({ color: c, transparent: op < 1, opacity: op }); mats.push(m); return m; };
    const bas = (c, op = 0.9) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); mats.push(m); return m; };
    /* 갈라진 틈 속 붉은 빛 */
    const glow = new THREE.Mesh(G.box, bas(0xff5a2a, 0.85));
    glow.scale.set(R * 0.06, 0.1, R * 2.1); glow.position.y = 0.06; g.add(glow);
    const abyss = new THREE.Mesh(G.box, lam(0x1a0d08));
    abyss.scale.set(R * 0.06, 1.6, R * 2.1); abyss.position.y = -0.8; g.add(abyss);
    /* 양쪽 지형 레이어: 겹겹이 쌓인 판들이 바깥으로 벌어지고 기울어요 */
    const layers = [];
    const cols = [0x7a9a4a, 0x8a6a3a, 0x6a4a2a, 0x4a3a2a, 0x2e241c];
    for (const side of [-1, 1]) {
      for (let i = 0; i < cols.length; i++) {
        const slab = new THREE.Mesh(G.box, lam(cols[i]));
        const w = R * (1.15 - i * 0.13), thick = 0.55 - i * 0.06;
        slab.scale.set(w, thick, R * 2.1);
        slab.position.set(side * w / 2, -i * 0.5 + 0.28, 0);
        slab.userData = { side, i, w, y0: slab.position.y };
        g.add(slab); layers.push(slab);
      }
      /* 가장자리 바위 덩어리들 */
      for (let i = 0; i < (Q ? 7 : 5); i++) {
        const rock = new THREE.Mesh(G.ico, lam(0x5a4632));
        const s2 = rnd(R * 0.1, R * 0.26);
        rock.scale.set(s2, s2 * rnd(0.7, 1.3), s2);
        rock.position.set(side * rnd(R * 0.15, R * 0.9), s2 * 0.3, rnd(-R, R));
        rock.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
        rock.userData = { side, i: 2, w: 0, y0: rock.position.y, rock: true, x0: rock.position.x };
        g.add(rock); layers.push(rock);
      }
    }
    scene.add(g);
    const e = { kind: 'terrasplit', m: g, mats, layers, glow, abyss, t: 0, dur: 4.2, R, pos: pos.clone(), stage: 0, onHit: o.onHit || null };
    fx.push(e); terraLive = e;
    flashLight(pos.clone().add(new THREE.Vector3(0, R * 0.5, 0)), 0xff7a2a, 10, 40, 1.2);
    return e;
  }
  function stepTerraSplit(e, dt) {
    const t = e.t, R = e.R;
    const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const open = ease(t / 0.8) * (1 - ease((t - 3.3) / 0.8));       /* 벌어짐 → 복구 */
    const heave = Math.sin(Math.min(1, t / 0.9) * Math.PI) * (1 - ease((t - 3.3) / 0.8));
    e.glow.scale.x = R * (0.06 + open * 0.62) * (1 + Math.sin(t * 6.5) * 0.14 * open);   // 땅속 빛이 맥동해요
    e.glow.material.opacity = 0.85 * open * (0.8 + 0.2 * Math.sin(t * 9));
    e.abyss.scale.x = R * (0.06 + open * 0.6);
    if (Q && open > 0.4 && t < 3.3 && Math.random() < dt * 30)   // 틈에서 불씨가 솟아올라요
      spark(e.pos.clone().add(new THREE.Vector3(rnd(-R * 0.22, R * 0.22), 0.25, rnd(-R, R))), Math.random() < 0.6 ? 0xffa04a : 0xff5a2a, { vy: rnd(3, 7), g: -1.5, life: rnd(0.7, 1.3), s: rnd(0.14, 0.3), a: 0.95, bounce: false, shrink: 0.4 });
    e.layers.forEach((L) => {
      const u = L.userData;
      if (u.rock) {
        L.position.x = u.x0 + u.side * open * R * 0.34;
        L.position.y = u.y0 + heave * R * 0.16 - open * 0.2;
        L.rotation.z = u.side * open * 0.35;
      } else {
        L.position.x = u.side * (u.w / 2 + open * R * (0.3 + u.i * 0.05));
        L.position.y = u.y0 + heave * (0.5 - u.i * 0.08) - open * u.i * 0.14;
        L.rotation.z = -u.side * open * (0.16 + u.i * 0.05);
      }
    });
    if (Q && open > 0.25 && t < 3.3 && Math.random() < dt * 45)
      spark(e.pos.clone().add(new THREE.Vector3(rnd(-R * 0.3, R * 0.3), rnd(0.2, R * 0.3), rnd(-R, R))), Math.random() < 0.5 ? 0xffa04a : 0x8a6a4a, { vx: rnd(-5, 5), vy: rnd(3, 10), vz: rnd(-3, 3), g: 12, life: rnd(0.5, 1.1), s: rnd(0.2, 0.5), bounce: true });
    if (t >= 0.75 && e.stage < 1) {
      e.stage = 1;
      ring(e.pos.clone().setY(0.15), 0xffa04a, R * 2.2, 0.9);
      burst(e.pos.clone().setY(1), 0x8a6a4a, 44, 3);
      if (e.onHit) e.onHit(1);
      onShake(2.4);
    }
    if (t >= 1.8 && e.stage < 2) { e.stage = 2; if (e.onHit) e.onHit(2); onShake(1.4); }
    if (t >= 3.9 && e.stage < 3) { e.stage = 3; ring(e.pos.clone().setY(0.15), 0xffe9a8, R * 1.6, 0.7); }
    if (t >= e.dur) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); if (terraLive === e) terraLive = null; return true; }
    return false;
  }


  function update(dt) {
    // ⚙️ 자동 품질: 느린 프레임이 이어지면 입자·빛을 줄이고, 여유가 생기면 원래 품질로 천천히 복귀
    frameEma = frameEma * 0.92 + Math.min(80, dt * 1000) * 0.08;
    qCool -= dt;
    if (qCool <= 0) {
      if ((frameEma > 24 || fx.length > 60 || live.length > 200) && Q > 0) { Q--; qCool = 1.6; }
      else if (frameEma < 15 && fx.length < 24 && Q < Q0) { Q++; qCool = 5; }
    }
    stepSparks(dt);
    for (let i = fx.length - 1; i >= 0; i--) {
      const e = fx[i];
      e.t += dt;
      const k = Math.min(1, e.t / e.dur);
      let done = k >= 1;
      if (e.kind === 'clean') {
        e.mat.uniforms.uT.value = k;
        e.m.scale.setScalar(e.s0 * (1 + k * 0.9));
        e.m.rotation.z += dt * 1.6;
        if (done) { scene.remove(e.m); e.mat.dispose(); }
      } else if (e.kind === 'pixel') {
        const step = Math.floor(k * 8) / 8;   // 8프레임 스텝 — 픽셀 애니처럼 끊어 움직임
        e.m.position.x += e.vx * dt; e.m.position.y += e.vy * dt; e.m.position.z += e.vz * dt;
        const sc = e.s0 * (0.55 + step * 0.9);
        e.m.scale.set(sc, sc, 1);
        e.m.material.rotation += e.spin * dt;
        e.m.material.opacity = e.a0 * (1 - step);
        if (done) { e.m.visible = false; pixelPool.push(e.m); pixelLive--; }
      } else if (e.kind === 'mesh') {
        e.m.scale.setScalar(e.s0 + e.grow * (1 - (1 - k) * (1 - k)));
        e.m.material.opacity = e.a0 * (1 - k);
        if (e.spin) e.m.rotation.z += e.spin * dt;
        if (done) { scene.remove(e.m); e.m.material.dispose(); }
      } else if (e.kind === 'light') {
        e.m.intensity = e.peak * (1 - k) * (1 - k);
        if (done) { e.m.intensity = 0; e.m.position.set(0, -50, 0); lights--; }
      } else if (e.kind === 'handbeam') {
        if (stepHandBeam(e, dt)) done = true;
      } else if (e.kind === 'portal') {
        if (stepPortal(e, dt)) done = true;
      } else if (e.kind === 'threads') {
        if (stepThreads(e, dt)) done = true;
      } else if (e.kind === 'clock') {
        if (stepClock(e, dt)) done = true;
      } else if (e.kind === 'bolt') {
        e.mat.opacity = 0.9 * (1 - k) * (1 - k); if (e.segs) e.segs.forEach((m, i) => { m.visible = k >= i / Math.max(1, e.segs.length) * 0.55; });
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
        if (done) { if (e.pooled) { e.m.visible = false; chunkPool.push(e.m); chunkLive--; } else scene.remove(e.m); }
      } else if (e.kind === 'spikes') {
        const out = e.t > e.dur - 0.25 ? (e.dur - e.t) / 0.25 : 1;
        for (const sp of e.spikes) { const lt = Math.max(0, e.t - (sp.userData.delay || 0)); const grow = Math.min(1.18, lt / 0.12) * (lt > 0.2 ? 1 - Math.min(0.18, (lt - 0.2) * 0.9) : 1); sp.scale.set(sp.userData.full.x * Math.max(0.01, out), Math.max(0.01, sp.userData.full.y * grow * out), sp.userData.full.z * Math.max(0.01, out)); } // v69 순차 솟음
        for (const cr of (e.creep || [])) { const cg = clamp((e.t - 0.08 - cr.userData.delay) / 0.16, 0, 1); cr.scale.set(cr.userData.w * Math.max(0.01, out), Math.max(0.01, cr.userData.h * cg * out), cr.userData.w * Math.max(0.01, out)); }
        if (!e.broke && e.t > e.dur - 0.25) { e.broke = true; shatter(e.at); }
        if (done) { scene.remove(e.m); e.mat.dispose(); e.mat2.dispose(); }
      } else if (e.kind === 'flame') {
        // 불혀: 스프라이트 크기·밝기만 흔들어 일렁임을 만들어요 (새로 만들지 않음)
        const fade = Math.min(1, e.t / 0.16) * (1 - Math.max(0, (k - 0.5) / 0.5));
        for (let n = 0; n < e.sprites.length; n++) {
          const sp = e.sprites[n], u = sp.userData;
          const fl = 0.72 + 0.28 * Math.sin(e.t * 15 + u.ph) + 0.12 * Math.sin(e.t * 31 + u.ph * 1.7);
          const s = u.sc * fl * (0.55 + 0.45 * fade);
          sp.scale.set(s * 0.92, s * 1.3, s);
          sp.position.set(
            u.bx + Math.sin(e.t * 1.7 + u.ph) * 0.22,
            0.2 + u.rise * (0.25 + 0.55 * (0.5 + 0.5 * Math.sin(e.t * 2.1 + u.ph))) + 0.3 * u.sc,
            u.bz + Math.cos(e.t * 1.4 + u.ph) * 0.22,
          );
          sp.material.opacity = (n === 0 ? 0.5 : 0.62) * fade * (0.75 + 0.25 * fl);
        }
        e.emberT += dt;
        if (e.emberT > 0.085 && fade > 0.25) {
          e.emberT = 0;
          const a = rnd(0, TAU), r = Math.random() * e.R;
          // 🔥 회오리 불티: 접선 방향으로 감아 오르며 가끔 하얗게 타는 심 불티
          spark(new THREE.Vector3(e.x + Math.cos(a) * r, rnd(0.15, 0.5), e.z + Math.sin(a) * r), Math.random() < 0.18 ? 0xfff6d8 : Math.random() < 0.45 ? 0xffe08a : 0xff8a2a,
            { vx: -Math.sin(a) * rnd(0.8, 1.8), vy: rnd(1.2, 3.0), vz: Math.cos(a) * rnd(0.8, 1.8), g: -0.8, life: rnd(0.7, 1.4), s: rnd(0.08, 0.22), a: 0.95, bounce: false, shrink: 0.1 });
          if (Math.random() < (Q ? 0.45 : 0.2)) spark(new THREE.Vector3(e.x + rnd(-1, 1), 0.9, e.z + rnd(-1, 1)), 0x3e342e, { normal: true, vy: rnd(0.8, 1.8), g: -0.5, life: rnd(1.0, 1.7), s: rnd(0.9, 1.6), a: 0.24, bounce: false, shrink: -1.1 });
        }
        if (done) {
          scene.remove(e.m); e.mats.forEach((m) => m.dispose());
          const j = flamesLive.indexOf(e); if (j >= 0) flamesLive.splice(j, 1);
        }
      } else if (e.kind === 'voidgrip') {
        if (stepVoidGrip(e, dt)) done = true;
      } else if (e.kind === 'konfox') {
        if (stepKonFox(e, dt)) done = true;
      } else if (e.kind === 'sinkhole') {
        if (stepSinkhole(e, dt)) done = true;
      } else if (e.kind === 'bigslash') {
        if (stepBigSlash(e, dt)) done = true;
      } else if (e.kind === 'aptdrop') {
        if (stepAptDrop(e, dt)) done = true;
      } else if (e.kind === 'tidal') {
        if (stepTidal(e, dt)) done = true;
      } else if (e.kind === 'domainult') {
        if (stepDomainSkull(e, dt)) done = true;
      } else if (e.kind === 'domainarcher') {
        if (stepDomainArcher(e, dt)) done = true;
      } else if (e.kind === 'domainwarrior') {
        if (stepDomainWarrior(e, dt)) done = true;
      } else if (e.kind === 'runebeam') {
        if (stepRuneBeam(e, dt)) done = true;
      } else if (e.kind === 'firewave') {
        if (stepFireWave(e, dt)) done = true;
      } else if (e.kind === 'terrasplit') {
        if (stepTerraSplit(e, dt)) done = true;
      } else if (e.kind === 'juicy') {
        e.m.material.uniforms.uT.value = Math.min(1.25, e.t / e.dur * 1.25);
        if (e.t >= e.dur) { scene.remove(e.m); e.geo.dispose(); e.m.material.dispose(); done = true; }
      } else if (e.kind === 'ink') {
        const fade = Math.min(1, e.t / 0.07) * (1 - Math.max(0, (k - 0.45) / 0.55));
        e.mats.forEach((m) => { m.opacity = 0.92 * fade; });
        e.m.scale.setScalar(1 + k * 0.35);
        if (e.spin) e.m.rotation.z += e.spin * dt;
        if (done) { scene.remove(e.m); e.mats.forEach((m) => m.dispose()); }
      } else if (e.kind === 'hexshard') {
        e.vy -= 9 * dt;
        e.m.position.x += e.vx * dt; e.m.position.y += e.vy * dt; e.m.position.z += e.vz * dt;
        e.m.rotation.x += e.spin * dt; e.m.rotation.z += e.spin * 0.7 * dt;
        e.m.material.opacity = 0.85 * (1 - k);
        if (done) { e.m.visible = false; hexPool.push(e.m); hexLive--; }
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
        if (ward.hexes) { ward.hexes.rotation.y -= dt * 0.35; ward.hexMat.opacity = (0.1 * ward.on + 0.42 * ward.hit) * fxAlpha() + 0.04 * ward.on; }
        if (ward.runes) {   // 🛡️ 룬 고리 반대 회전 + 맞으면 확 밝아지며 파동
          ward.runes.rotation.y += dt * (0.9 + ward.hit * 3.2);
          ward.runes.rotation.x = Math.sin(performance.now() / 1400) * 0.22;
          ward.runes.scale.setScalar(1 + ward.hit * 0.14);
          ward.runeMat.opacity = (0.34 * ward.on + 0.55 * ward.hit) * fxAlpha();
        }
      }
      ward.hit = Math.max(0, ward.hit - dt * 3.2);
    }
  }

  function clear() {
    for (const e of fx) {
      if (e.kind === 'delay') continue;
      if (e.m) scene.remove(e.m);
      if (e.kind === 'light') { e.m.intensity = 0; lights--; }
      if (e.kind === 'pixel') { e.m.visible = false; pixelPool.push(e.m); pixelLive--; continue; }
      if (e.kind === 'hexshard') { e.m.visible = false; hexPool.push(e.m); hexLive--; continue; }
      if (e.kind === 'chunk' && e.pooled) { e.m.visible = false; chunkPool.push(e.m); chunkLive--; continue; }
      if (e.kind === 'mesh') e.m.material.dispose();
      if (e.kind === 'ink' || e.kind === 'handbeam' || e.kind === 'portal' || e.kind === 'threads') (e.mats || []).forEach((m) => m.dispose());
      if (e.kind === 'flame' || e.kind === 'voidgrip' || e.kind === 'konfox' || e.kind === 'sinkhole' || e.kind === 'bigslash' || e.kind === 'aptdrop' || e.kind === 'tidal' || e.kind === 'domainult' || e.kind === 'domainarcher' || e.kind === 'domainwarrior' || e.kind === 'runebeam' || e.kind === 'firewave' || e.kind === 'terrasplit') (e.mats || []).forEach((m) => m.dispose());
      if (e.mat) e.mat.dispose();
      if (e.mat2) e.mat2.dispose();
    }
    fx.length = 0;
    flamesLive.length = 0; clockLive = null;
    voidLive = null; konLive = null; sinkLive = null; slashLive = null; aptLive = null; tidalLive = null; domainLive = null; runeLive = null; fireWaveLive = null; terraLive = null;
    charge(0, null);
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
    projectile, bolt, meteor, arrowRain, slashWave, whirl, slam, blackhole, zap, smoke,
    fireBurst, frostBurst, wardDeflect, dashTrail, charge,
    explosion, castRing, cleanFx, handBeam, dimensionPortal, tetherThreads, clockCircle, hexShatter, debrisChunks, focusLines, cutFrame, inkStroke, juicySwipe, pixelFx, debris, burst, ring, spark, flamePatch, makeWard, setWard, wardPulse, voidGrip, konFox, sinkhole, bigSlash, aptDrop, tidalWave, domainSkull, domainArcher, domainWarrior, runeBeam, fireWave, terraSplit, update, clear, dispose, warmup,
    setQuality(q) { Q = Math.max(0, Math.min(2, q | 0)); }, get quality() { return Q; }, setCalm(v) { if (['quiet','normal','flashy'].includes(v)) calm = v; }, get calm() { return calm; }, fxState() { return { calm, live: live.length, fx: fx.length, lights }; },
    stats: () => ({ fx: fx.length, sparks: live.length, lights }),
    get ward() { return ward; },
  };
}
