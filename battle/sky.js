/* 🪐 광활 하늘 (v51) — 하늘 끝까지 날아오르면 구름층·별·행성이 보이고 땅이 곡률로 조망돼요.
   ────────────────────────────────────────────────────────────────────────
   · 외부 텍스처·모델 0: 구름은 캔버스 스프라이트, 행성은 구체+고리 지오메트리, 별은 Points 1개.
   · 고도에 따라 단계별로만 켜요(LOD): 구름층은 그 층 근처에서, 별·행성은 고고도에서 서서히.
   · 하늘 덮개(veil) 색이 고도 따라 낮 파랑 → 짙은 남색으로, 안개는 battle.js가 멀리 밀어요.
   · 그룹이 카메라 xz를 따라다녀 어느 방향으로 날아도 행성·별이 같은 자리에 있어요. */

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a || 1)); return t * t * (3 - 2 * t); };
export const SKY_MAX = 240;                 // 하늘 끝 고도(m)
export const SKY_ZONES = [                  // 고도계 구간
  { up: 18, label: '마을 위' }, { up: 55, label: '구름층' },
  { up: 120, label: '하늘 끝' }, { up: 9999, label: '행성이 보여요' },
];

export function createSky(THREE, { scene, lite = false }) {
  const group = new THREE.Group();
  group.frustumCulled = false;
  scene.add(group);
  let veil = null, stars = null, planet = null, ring = null, moonlet = null, ground = null, rim = null;
  const cloudLayers = [];                   // { y, sprites[] }
  const circles = [];                       // 🪐 거대 마법진 풀(상한 고정, 재사용)
  let circleQueue = [];                     // 시간차로 열리는 마법진 대기열
  let t = 0;

  function cloudTexture() {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
    const cx = cv.getContext('2d');
    for (const [x, y, r, a] of [[128, 78, 62, .85], [78, 88, 44, .7], [180, 88, 48, .7], [105, 62, 40, .8], [155, 60, 42, .8]]) {
      const g = cx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r, 0, 6.29); cx.fill();
    }
    return new THREE.CanvasTexture(cv);
  }

  function build() {
    // 🌌 고도 하늘 덮개 — 오를수록 짙은 남색으로 물들어요(노출 캡 안에서만)
    veil = new THREE.Mesh(new THREE.SphereGeometry(880, 20, 12),
      new THREE.MeshBasicMaterial({ color: 0x10204a, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    veil.renderOrder = -10; veil.frustumCulled = false; group.add(veil);

    // ⭐ 별 — 고고도에서만 서서히 (Points 1개 = 그리기 1번)
    const N = lite ? 420 : 900, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2, y = Math.random() * 0.95 + 0.03;
      const r = Math.sqrt(Math.max(0, 1 - y * y)) * 820;
      pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = y * 820; pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    stars = new THREE.Points(g, new THREE.PointsMaterial({
      color: 0xffffff, size: 2.4, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    stars.renderOrder = -9; stars.frustumCulled = false; group.add(stars);

    // 🪐 행성 — 구체 + 고리 + 작은 달, 전부 절차 지오메트리. 고고도에서 크게 걸려요
    planet = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(58, 28, 20),
      new THREE.MeshLambertMaterial({ color: 0x7fb4e8, emissive: 0x1c3355, fog: false }));
    planet.add(body);
    for (const [ry, rr, col] of [[16, 55.5, 0x9fd0f2], [-6, 57, 0x5d92c8], [-26, 52, 0xa8d8c8]]) {   // 띠 무늬
      const band = new THREE.Mesh(new THREE.TorusGeometry(rr, 3.2, 6, 40),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .55, fog: false }));
      band.rotation.x = Math.PI / 2; band.position.y = ry; planet.add(band);
    }
    ring = new THREE.Mesh(new THREE.RingGeometry(72, 112, 48),
      new THREE.MeshBasicMaterial({ color: 0xd8e8ff, transparent: true, opacity: .5, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    ring.rotation.x = Math.PI / 2.35; planet.add(ring);
    moonlet = new THREE.Mesh(new THREE.SphereGeometry(13, 16, 12),
      new THREE.MeshLambertMaterial({ color: 0xe8e2d4, emissive: 0x333026, fog: false }));
    moonlet.position.set(150, 46, -30); planet.add(moonlet);
    planet.position.set(-95, 240, -430);
    planet.visible = false; group.add(planet);

    // 🌍 지면 곡률 조망 — 고고도에서 땅 전체가 둥글게 굽어 보여요(큰 원반, 정점 색)
    const gg = new THREE.CircleGeometry(760, 48, 0, Math.PI * 2);
    const pa = gg.attributes.position, cols = new Float32Array(pa.count * 3);
    const cIn = [0.34, 0.5, 0.3], cOut = [0.2, 0.38, 0.5];
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), d = Math.hypot(x, y) / 760;
      pa.setZ(i, -d * d * 130);                       // 가장자리가 아래로 굽어요 = 곡률 느낌
      const c = d < .25 ? cIn : cOut, k = Math.min(1, Math.max(0, (d - .25) / .5));
      cols[i * 3] = cIn[0] + (cOut[0] - cIn[0]) * k;
      cols[i * 3 + 1] = cIn[1] + (cOut[1] - cIn[1]) * k;
      cols[i * 3 + 2] = cIn[2] + (cOut[2] - cIn[2]) * k;
    }
    gg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    gg.computeVertexNormals();
    ground = new THREE.Mesh(gg, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0, fog: false }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -3; ground.renderOrder = -8;
    ground.frustumCulled = false; ground.visible = false; scene.add(ground);
    // 대기 테두리 — 지평선에 번지는 푸른 빛 고리
    rim = new THREE.Mesh(new THREE.RingGeometry(700, 765, 48),
      new THREE.MeshBasicMaterial({ color: 0x7fc4ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    rim.rotation.x = -Math.PI / 2; rim.position.y = -118; rim.renderOrder = -7;
    rim.frustumCulled = false; rim.visible = false; scene.add(rim);

    // 🪐 거대 마법진 풀 — 링 3겹+룬 눈금, 한 번 만들어 재사용해요(동시 상한 22개, LOD로 먼 건 단순)
    const ringGeo = [new THREE.RingGeometry(.92, 1, 48), new THREE.RingGeometry(.68, .72, 40), new THREE.RingGeometry(.4, .44, 32)];
    const tickGeo = new THREE.PlaneGeometry(.05, .16);
    for (let i = 0; i < (lite ? 12 : 22); i++) {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: 0x8a5cff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      for (const geo of ringGeo) g.add(new THREE.Mesh(geo, mat));
      for (let k = 0; k < 12; k++) {
        const tick = new THREE.Mesh(tickGeo, mat);
        const a = k / 12 * Math.PI * 2;
        tick.position.set(Math.cos(a) * .82, Math.sin(a) * .82, 0); tick.rotation.z = a + Math.PI / 2;
        g.add(tick);
      }
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(.06, .16, 1, 8, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      beam.position.y = -.5; g.add(beam);
      g.visible = false; g.frustumCulled = false; scene.add(g);
      circles.push({ g, mat, beam: beam.material, t: 0, dur: 0, delay: 0, size: 10, spin: 1 });
    }

    // ☁️ 구름층 4단 — 층마다 스프라이트 풀, 그 층 근처에서만 보여요(LOD)
    const tex = cloudTexture();
    for (const [y, n, sc] of [[30, 10, 46], [62, 12, 64], [105, 10, 88], [160, 8, 120]]) {
      const sprites = [];
      for (let i = 0; i < (lite ? Math.ceil(n / 2) : n); i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
          map: tex, transparent: true, opacity: 0, depthWrite: false, fog: false }));
        const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 300;
        s.position.set(Math.cos(a) * r, y + (Math.random() - .5) * 10, Math.sin(a) * r);
        const w = sc * (0.7 + Math.random() * 0.8);
        s.scale.set(w, w * 0.42, 1);
        s.userData = { a, r, sp: 0.004 + Math.random() * 0.008, o: 0.5 + Math.random() * 0.4 };
        s.visible = false; group.add(s); sprites.push(s);
      }
      cloudLayers.push({ y, sprites });
    }
  }

  return {
    build() { if (!veil) build(); },
    /* 매 프레임: 고도(air)와 카메라 위치로 단계별 연출. 반환값 = 고고도 비율 0~1 */
    tick(dt, air, cam) {
      if (!veil) return 0;
      t += dt;
      const hi = smooth(24, 190, air);                       // 고고도 비율
      if (cam) { group.position.set(cam.x, 0, cam.z); }      // 하늘은 따라다녀요
      veil.material.opacity = hi * 0.82;
      stars.material.opacity = smooth(70, 180, air) * 0.95;
      const pv = smooth(90, 200, air);
      planet.visible = pv > 0.01;
      if (planet.visible) {
        planet.position.y = 150 + pv * 80 + Math.sin(t * 0.05) * 4;
        planet.rotation.y = t * 0.008;
        const s = 0.5 + pv * 0.6; planet.scale.set(s, s, s);
      }
      const gv = smooth(55, 150, air);
      ground.visible = rim.visible = gv > 0.01;
      if (ground.visible) {
        ground.material.opacity = gv * 0.96;
        rim.material.opacity = gv * 0.5;
        if (cam) { ground.position.x = cam.x * 0.35; ground.position.z = cam.z * 0.35; rim.position.x = ground.position.x; rim.position.z = ground.position.z; }
      }
      for (const L of cloudLayers) {                          // 층 근처 ±55m에서만
        const near = 1 - smooth(38, 78, Math.abs(air - L.y));
        for (const s of L.sprites) {
          s.visible = near > 0.02;
          if (!s.visible) continue;
          s.material.opacity = near * s.userData.o * (1 - hi * 0.35);
          s.userData.a += s.userData.sp * dt;
          s.position.x = Math.cos(s.userData.a) * s.userData.r;
          s.position.z = Math.sin(s.userData.a) * s.userData.r;
        }
      }
      // 🪐 마법진 대기열·풀 갱신
      for (const q of circleQueue) q.delay -= dt;
      const ready = circleQueue.filter((q) => q.delay <= 0);
      circleQueue = circleQueue.filter((q) => q.delay > 0);
      for (const q of ready) {
        const c = circles.find((x) => x.t >= x.dur);
        if (!c) break;
        c.t = 0; c.dur = q.dur; c.size = q.size; c.spin = q.spin;
        c.g.position.copy(q.pos); c.g.visible = true; c.mat.color.setHex(q.color);
      }
      for (const c of circles) {
        if (c.t >= c.dur) { c.g.visible = false; continue; }
        c.t += dt;
        const k = c.t / c.dur;
        const open = Math.min(1, k / .22), fade = k > .78 ? 1 - (k - .78) / .22 : 1;
        const sc = c.size * (0.25 + 0.75 * open * open);
        c.g.scale.set(sc, sc, 1);
        c.g.rotation.z += dt * c.spin;
        if (cam) c.g.lookAt(cam.x, cam.y, cam.z);
        c.mat.opacity = Math.min(.85, open) * fade;          // 노출 캡 안
        c.beam.opacity = (k > .3 && k < .8 ? .5 : 0) * fade;
      }
      return hi;
    },
    /* 🪐 거대 마법진 미리보기/보스 연출 — 하늘에 수십 개가 시간차로 열리며 빛줄기.
       최종기(행성 마법진)는 스토리 최종 해금 전까지 이 미리보기만. 풀·상한으로 렉 방지. */
    magicPreview(center, { count = 18, giant = true, dir = null } = {}) {
      if (!veil) build();
      const cols = [0xc9a6ff, 0x7fe0ff, 0xffd34d, 0xff8fb0];
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * 95;
        const fx = dir ? dir.x * 85 : 0, fz = dir ? dir.z * 85 : 0;   // 바라보는 하늘 쪽에 열려요
        circleQueue.push({
          delay: i * 0.14, dur: 2.6 + Math.random() * 1.6, spin: (Math.random() < .5 ? -1 : 1) * (0.4 + Math.random() * 0.9),
          size: 9 + Math.random() * 22, color: cols[i % cols.length],
          pos: new THREE.Vector3(center.x + fx + Math.cos(a) * r, center.y + (Math.random() - .3) * 80, center.z + fz + Math.sin(a) * r * .6),
        });
      }
      if (giant) circleQueue.push({   // 행성 파괴급 거대 마법진 하나
        delay: count * 0.14, dur: 4.6, spin: 0.22, size: 120, color: 0xffd34d,
        pos: new THREE.Vector3(center.x + (dir ? dir.x * 200 - dir.z * 45 : -90), center.y + 48, center.z + (dir ? dir.z * 200 + dir.x * 45 : -190)),
      });
      return circleQueue.length;
    },
    circlesActive() { return circles.filter((c) => c.t < c.dur).length + circleQueue.length; },
    zone(air) { return SKY_ZONES.find((z) => air < z.up).label; },
  };
}
