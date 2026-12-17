/* 🌤️ 전투 하늘 연출 — 3분 30초 동안 맑은 낮 → 따뜻한 노을 → 별빛 밤으로 서서히.
   ────────────────────────────────────────────────────────────────────────
   · 하늘(텍스처) 색조 · 안개 색/거리 · 햇빛/환광 색·세기 · 노출을 시간에 맞춰 보간해요.
   · 밤에는 별(Points)이 서서히 떠오르고 달이 걸려요 — 하늘을 올려다볼 맛을 살리려고요.
   · 아레나(arena.js)의 sky·sun·hemi를 그대로 빌려 쓰고, battle.js는 진행도(0=시작, 1=끝)만 넘겨요. */

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a || 1)); return t * t * (3 - 2 * t); };
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const MOTE_R = 26;   // 카메라 둘레 이만큼 안에서만 떠다녀요(멀리 있는 건 어차피 안 보여요)
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/* 세 가지 하늘 (r,g,b 0~255 / 세기) */
const KEYS = [
  { t: 0.00, sky: 0xffffff, fog: 0xcfe9f5, fogA: 125, fogB: 330, hemiSky: 0xdff3ff, hemiGnd: 0x6b8f4a, hemiI: 0.95, sun: 0xfff2d6, sunI: 1.05, sunPos: [-24, 44, -16], exp: 1.02, tint: 0xffffff, tintA: 0 },
  { t: 0.45, sky: 0xffffff, fog: 0xcfe9f5, fogA: 125, fogB: 330, hemiSky: 0xdff3ff, hemiGnd: 0x6b8f4a, hemiI: 0.95, sun: 0xfff2d6, sunI: 1.05, sunPos: [-24, 44, -16], exp: 1.02, tint: 0xffffff, tintA: 0 },
  { t: 0.75, sky: 0xffb184, fog: 0xf7a878, fogA: 110, fogB: 300, hemiSky: 0xffc48c, hemiGnd: 0x7a5236, hemiI: 0.78, sun: 0xff7f2e, sunI: 1.0, sunPos: [-58, 14, -30], exp: 1.03, tint: 0xff7a34, tintA: 0.40 },
  // v6: 밤을 조금 더 밝게 — 어두워도 차징·스킬 탄·캐릭터가 보이도록 (전투 가시성)
  { t: 1.00, sky: 0x1b2848, fog: 0x121b33, fogA: 92, fogB: 265, hemiSky: 0x6c86c8, hemiGnd: 0x232a38, hemiI: 0.46, sun: 0xa8bdff, sunI: 0.34, sunPos: [34, 52, 26], exp: 1.0, tint: 0x0a1226, tintA: 0.56 },
];
const K = KEYS.map((k) => ({
  ...k,
  sky: hex(k.sky), fog: hex(k.fog), hemiSky: hex(k.hemiSky), hemiGnd: hex(k.hemiGnd), sun: hex(k.sun), tint: hex(k.tint),
}));

export function createAtmos(THREE, { scene, arena, renderer, motes: moteN = 120 }) {
  let stars = null, moon = null, glow = null, veil = null;
  let lastT = -1;
  let motes = null, moteSeed = null, moteT = 0;

  /* ✨ 떠다니는 빛가루 — 낮엔 꽃가루·민들레 씨, 밤엔 반딧불. Points 1개(그리기 1번)라 폰에서도 가벼워요 */
  function buildMotes() {
    if (moteN <= 0) return;
    const cv = document.createElement('canvas'); cv.width = cv.height = 32;
    const cx = cv.getContext('2d'), gr = cx.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = gr; cx.fillRect(0, 0, 32, 32);
    const pos = new Float32Array(moteN * 3);
    moteSeed = new Float32Array(moteN * 4);
    for (let i = 0; i < moteN; i++) {
      moteSeed[i * 4] = (Math.random() - 0.5) * 2 * MOTE_R;
      moteSeed[i * 4 + 1] = 0.4 + Math.random() * 5.5;
      moteSeed[i * 4 + 2] = (Math.random() - 0.5) * 2 * MOTE_R;
      moteSeed[i * 4 + 3] = Math.random() * 6.28;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    motes = new THREE.Points(geo, new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(cv), size: 0.22, sizeAttenuation: true, color: 0xfff3b0,
      transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    motes.frustumCulled = false;
    scene.add(motes);
  }

  function build() {
    // 🌇 하늘 색 덮개 — 파란 낮 하늘 위에 노을/밤 색을 입혀 확실히 물들여요(별보다 먼저 그려요)
    veil = new THREE.Mesh(
      new THREE.SphereGeometry(246, 20, 12),
      new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false, fog: false }),
    );
    veil.renderOrder = -9.5;
    scene.add(veil);

    // ⭐ 별 — 하늘 구(250) 안쪽, 안개 영향 없이
    const N = 620, pos = new Float32Array(N * 3), size = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2;
      const y = Math.random() * 0.9 + 0.08;               // 지평선 위주로
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      pos[i * 3] = Math.cos(a) * r * 236;
      pos[i * 3 + 1] = y * 236;
      pos[i * 3 + 2] = Math.sin(a) * r * 236;
      size[i] = 0.7 + Math.random() * 1.9;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    stars = new THREE.Points(g, new THREE.PointsMaterial({
      color: 0xffffff, size: 2.2, sizeAttenuation: false,
      transparent: true, opacity: 0, depthWrite: false, fog: false,
    }));
    stars.renderOrder = -9;
    stars.frustumCulled = false;
    scene.add(stars);

    // 🌇 노을 빛 — 해가 지는 쪽(적 진영 쪽) 지평선에 번지는 따뜻한 빛
    const gc = document.createElement('canvas'); gc.width = 256; gc.height = 128;
    const gg = gc.getContext('2d');
    const gr = gg.createRadialGradient(128, 128, 6, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,214,150,1)');
    gr.addColorStop(0.35, 'rgba(255,150,80,.62)');
    gr.addColorStop(0.7, 'rgba(255,110,70,.18)');
    gr.addColorStop(1, 'rgba(255,110,70,0)');
    gg.fillStyle = gr; gg.fillRect(0, 0, 256, 128);
    const gtx = new THREE.CanvasTexture(gc);
    glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: gtx, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false,
      blending: THREE.AdditiveBlending,
    }));
    glow.position.set(0, 6, -228);
    glow.scale.set(430, 190, 1);
    glow.renderOrder = -8;
    scene.add(glow);

    // 🌙 달 — 밤에만 둥실 (부드러운 원형 텍스처를 그 자리에서 만들어요)
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g2 = cv.getContext('2d');
    const grd = g2.createRadialGradient(32, 32, 3, 32, 32, 30);
    grd.addColorStop(0, 'rgba(255,252,236,1)');
    grd.addColorStop(0.52, 'rgba(255,246,214,.95)');
    grd.addColorStop(1, 'rgba(255,240,200,0)');
    g2.fillStyle = grd; g2.fillRect(0, 0, 64, 64);
    const mtex = new THREE.CanvasTexture(cv);
    moon = new THREE.Sprite(new THREE.SpriteMaterial({
      map: mtex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false,
    }));
    moon.scale.set(16, 16, 1);
    moon.position.set(120, 150, -90);
    moon.renderOrder = -8;
    scene.add(moon);
  }

  function keyAt(p) {
    let i = 0;
    while (i < K.length - 2 && p > K[i + 1].t) i++;
    const a = K[i], b = K[i + 1];
    const t = smooth(a.t, b.t, p);
    return { a, b, t };
  }

  function apply(p) {
    const { a, b, t } = keyAt(clamp01(p));
    const L = (ka, kb) => mix(ka, kb, t);
    if (arena.sky && arena.sky.material) {
      const c = L(a.sky, b.sky);
      arena.sky.material.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255);
    }
    if (veil) {
      const v = L(a.tint, b.tint);
      veil.material.color.setRGB(v[0] / 255, v[1] / 255, v[2] / 255);
      veil.material.opacity = a.tintA + (b.tintA - a.tintA) * t;
    }
    if (scene.fog) {
      const f = L(a.fog, b.fog);
      scene.fog.color.setRGB(f[0] / 255, f[1] / 255, f[2] / 255);
      scene.fog.near = a.fogA + (b.fogA - a.fogA) * t;
      scene.fog.far = a.fogB + (b.fogB - a.fogB) * t;
    }
    if (arena.hemi) {
      const hs = L(a.hemiSky, b.hemiSky), hg = L(a.hemiGnd, b.hemiGnd);
      arena.hemi.color.setRGB(hs[0] / 255, hs[1] / 255, hs[2] / 255);
      arena.hemi.groundColor.setRGB(hg[0] / 255, hg[1] / 255, hg[2] / 255);
      arena.hemi.intensity = a.hemiI + (b.hemiI - a.hemiI) * t;
    }
    if (arena.sun) {
      const sc = L(a.sun, b.sun);
      arena.sun.color.setRGB(sc[0] / 255, sc[1] / 255, sc[2] / 255);
      arena.sun.intensity = a.sunI + (b.sunI - a.sunI) * t;
      arena.sun.position.set(
        a.sunPos[0] + (b.sunPos[0] - a.sunPos[0]) * t,
        a.sunPos[1] + (b.sunPos[1] - a.sunPos[1]) * t,
        a.sunPos[2] + (b.sunPos[2] - a.sunPos[2]) * t,
      );
    }
    if (renderer) renderer.toneMappingExposure = Math.min(1.0, (a.exp + (b.exp - a.exp) * t) * 0.97);   // 🌑 v49 노출 캡
    // 구름도 밤엔 어두워지고 노을엔 물들어요 (원래 투명도는 cloud 별로 기억)
    if (arena.clouds) {
      const cc = L(a.sun, b.sun);
      for (const c of arena.clouds) {
        if (!c.material) continue;
        if (c.userData.o0 === undefined) c.userData.o0 = c.material.opacity;
        c.material.color.setRGB(0.72 + (cc[0] / 255) * 0.28, 0.72 + (cc[1] / 255) * 0.28, 0.72 + (cc[2] / 255) * 0.28);
        c.material.opacity = c.userData.o0 * (1 - 0.42 * (a.tintA + (b.tintA - a.tintA) * t));
      }
    }
    const night = smooth(0.62, 0.95, p);
    if (stars) stars.material.opacity = night;
    if (moon) moon.material.opacity = night * 0.9;
    if (glow) glow.material.opacity = smooth(0.38, 0.7, p) * (1 - smooth(0.84, 1, p) * 0.85) * 0.95;
  }

  return {
    build() { if (!stars) { build(); buildMotes(); } },
    // 매 프레임: 빛가루를 카메라 둘레에서 살랑살랑 흔들어요
    tick(dt, cam) {
      if (!motes || !cam) return;
      moteT += dt;
      const n = smooth(0.55, 0.95, clamp01(lastT < 0 ? 0 : lastT));
      const a = motes.geometry.attributes.position.array, S = moteSeed, R2 = MOTE_R * 2;
      const ox = cam.x, oz = cam.z;
      for (let i = 0, j = 0; i < moteN; i++, j += 3) {
        const k = i * 4, ph = S[k + 3];
        const wx = S[k] + Math.sin(moteT * 0.31 + ph) * 1.6 + moteT * 0.35;   // 바람 따라 천천히 흘러가요
        const wz = S[k + 2] + Math.cos(moteT * 0.27 + ph * 1.3) * 1.6;
        // 카메라 둘레 상자 안으로 감싸 돌려요(끊김 없이 계속 보이게)
        a[j] = ox + ((((wx - ox) % R2) + R2 * 1.5) % R2) - MOTE_R;
        a[j + 1] = S[k + 1] + Math.sin(moteT * (0.6 + n * 0.9) + ph * 2) * (0.35 + n * 0.5);
        a[j + 2] = oz + ((((wz - oz) % R2) + R2 * 1.5) % R2) - MOTE_R;
      }
      motes.geometry.attributes.position.needsUpdate = true;
      const m = motes.material;
      // 낮: 은은한 금빛 꽃가루 · 밤: 밝게 깜빡이는 연두 반딧불
      m.color.setRGB(1 - n * 0.35, 0.95, 0.69 - n * 0.35);
      m.opacity = (0.42 + n * 0.5) * (0.82 + 0.18 * Math.sin(moteT * 3.1));
      m.size = 0.18 + n * 0.16;
    },
    update(progress) {
      const p = clamp01(progress);
      if (Math.abs(p - lastT) < 0.002) return;      // 0.2% 넘게 변할 때만 색을 다시 계산
      lastT = p;
      apply(p);
    },
    // 🌙 지금 얼마나 밤인가 (0=한낮, 1=한밤) — 밤 조명·가시성 보정에 써요
    night() { return smooth(0.55, 0.95, clamp01(lastT < 0 ? 0 : lastT)); },
    reset() { lastT = -1; apply(0); },
  };
}
