/* ✏️ 팟게임 라인 적 — 도형 덩어리 대신 만화책 선 표현. 텍스처·모델 0, 공유 도형만.
   상대는 귀 없는 오리지널 라인 캐릭터(표정 다르게), 거인·해골왕·마법사 정예도 실루엣으로 구분.
   플레이어 뮤즈 캐릭터(linechar.js)는 건드리지 않아요.
   🎨 맵 조화: 먹색에 맵 안개·바닥색을 섞고(setEnv), 그림자는 부드럽게, 등장은 안개에서 서서히. */
import { inkTone, paperTone, softShadow, blendHex } from './harmony.js?v=2026.12.19.89';
export function createLineFoe(THREE, kind = 'rival', color = 0xff5d5d, s = 1) {
  const g = new THREE.Group(); g.name = 'line-foe-' + kind;
  const inner = new THREE.Group(); g.add(inner);
  const mats = [];
  const mat = (c, o) => { const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, transparent: true, ...(o || {}) }); m.userData.base = c; m.userData.baseOp = m.opacity; mats.push(m); return m; };
  const ink = mat(inkTone()), white = mat(paperTone()), col = mat(color), dark = mat(blendHex(0x2a1420, 0xcfe9f5, 0.08)), bone = mat(paperTone()), red = mat(0xff2a2a);
  const seg = (x1, y1, x2, y2, r = 0.045, m = ink, z = 0.02, part) => {
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 0.01;
    const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), m);
    q.position.set((x1 + x2) / 2, (y1 + y2) / 2, z); q.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
    if (part) q.userData.part = part; inner.add(q); return q;
  };
  const disc = (x, y, r, m, z = 0.01, sy = 1, part) => {
    const q = new THREE.Mesh(new THREE.CircleGeometry(r, 24), m);
    q.position.set(x, y, z); q.scale.y = sy; if (part) q.userData.part = part; inner.add(q); return q;
  };
  const shape = (pts, m, z = 0, part) => {
    const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
    const q = new THREE.Mesh(new THREE.ShapeGeometry(sh), m); q.position.z = z;
    if (part) q.userData.part = part; inner.add(q); return q;
  };
  const ring = (x, y, r, m, z = 0.03, part) => {
    const q = new THREE.Mesh(new THREE.RingGeometry(r * 0.88, r, 28), m);
    q.position.set(x, y, z); if (part) q.userData.part = part; inner.add(q); return q;
  };
  const shadow = softShadow(THREE, 1); g.add(shadow);   // 🎨 바닥색 섞인 부드러운 접지 그림자+옅은 해칭
  const face = (cx, cy, r, angry = true) => {   // 귀 없음, 표정만 다르게
    disc(cx, cy, r, white, 0.01, 1, 'head'); ring(cx, cy, r, ink, 0.02, 'head');
    for (const sx of [-1, 1]) {
      disc(cx + sx * r * 0.36, cy + r * 0.08, r * 0.09, ink, 0.04, 1, 'head');
      seg(cx + sx * r * 0.62, cy + r * (angry ? 0.48 : 0.3), cx + sx * r * 0.14, cy + r * (angry ? 0.22 : 0.38), r * 0.07, ink, 0.04, 'head'); // 찡그린 눈썹
      for (let i = 0; i < 3; i++) seg(cx + sx * r * 0.55, cy - r * (0.18 + i * 0.16), cx + sx * r * 0.85, cy - r * (0.3 + i * 0.16), r * 0.035, ink, 0.035, 'head'); // 볼 해칭
    }
    seg(cx - r * 0.3, cy - r * 0.48, cx + r * 0.3, cy - r * 0.38, r * 0.06, ink, 0.04, 'head'); // 비뚤어진 입
    for (let i = 0; i < 3; i++) seg(cx - r * 0.18 + i * r * 0.18, cy - r * 0.44, cx - r * 0.12 + i * r * 0.18, cy - r * 0.62, r * 0.035, ink, 0.04, 'head'); // 송곳니
  };
  let sun = null, orb = null, runes = null;
  if (kind === 'long') {          // 길쭉한 거인
    seg(-0.16, 1.15, -0.3, 0.1, 0.05); seg(0.16, 1.15, 0.34, 0.1, 0.05);
    shape([[-0.24, 2.0], [0.24, 2.0], [0.3, 1.05], [-0.3, 1.05]], dark, 0);
    seg(-0.24, 1.9, -0.72, 0.55, 0.045, ink, 0.02, 'back'); seg(0.24, 1.9, 0.78, 0.7, 0.045, ink, 0.02, 'weapon');
    for (const [hx, hy] of [[-0.72, 0.55], [0.78, 0.7]]) for (let i = -1; i <= 1; i++) seg(hx, hy, hx + i * 0.12, hy - 0.24, 0.03);
    face(0, 2.32, 0.27);
  } else if (kind === 'crawl') {  // 네발 기는 거인
    shape([[-0.75, 0.95], [0.55, 1.05], [0.85, 0.55], [-0.55, 0.45]], dark, 0);
    seg(-0.55, 0.6, -0.85, 0.08, 0.055); seg(-0.2, 0.5, -0.3, 0.08, 0.055);
    seg(0.45, 0.65, 0.75, 0.08, 0.055, ink, 0.02, 'weapon'); seg(0.7, 0.6, 1.0, 0.08, 0.055, ink, 0.02, 'back');
    for (let i = 0; i < 5; i++) seg(-0.6 + i * 0.3, 1.0, -0.5 + i * 0.3, 1.32 - Math.abs(i - 2) * 0.08, 0.035); // 등 가시
    face(0.95, 0.95, 0.3);
  } else if (kind === 'bighead') { // 큰 머리 거인
    seg(-0.14, 0.62, -0.22, 0.1, 0.05); seg(0.14, 0.62, 0.24, 0.1, 0.05);
    shape([[-0.26, 1.0], [0.26, 1.0], [0.32, 0.55], [-0.32, 0.55]], dark, 0);
    seg(-0.26, 0.92, -0.62, 0.5, 0.045, ink, 0.02, 'back'); seg(0.26, 0.92, 0.66, 0.62, 0.045, ink, 0.02, 'weapon');
    face(0, 1.62, 0.58);
  } else if (kind === 'skullking') { // 해골왕 라인
    shape([[-0.4, 1.25], [0.4, 1.25], [0.55, 0.25], [0.2, 0.42], [0, 0.22], [-0.2, 0.42], [-0.55, 0.25]], dark, -0.02, 'cape');
    for (let i = 0; i < 4; i++) { const y = 1.05 - i * 0.18; seg(-0.3 + i * 0.03, y, 0.3 - i * 0.03, y - 0.08, 0.035, bone, 0.03); } // 갈비뼈
    seg(-0.4, 1.15, -0.78, 0.62, 0.04, bone, 0.02, 'back'); seg(0.4, 1.15, 0.8, 0.78, 0.04, bone, 0.02, 'weapon');
    disc(0, 1.62, 0.4, bone, 0.01, 1.08, 'head'); ring(0, 1.62, 0.4, ink, 0.02, 'head');
    for (const sx of [-1, 1]) { disc(sx * 0.16, 1.68, 0.11, ink, 0.04, 1.2, 'head'); disc(sx * 0.16, 1.66, 0.045, red, 0.05, 1, 'head'); }
    seg(0, 1.5, -0.06, 1.34, 0.035, ink, 0.04, 'head'); seg(0, 1.5, 0.06, 1.34, 0.035, ink, 0.04, 'head');
    for (let i = 0; i < 5; i++) seg(-0.2 + i * 0.1, 1.28, -0.2 + i * 0.1, 1.12, 0.028, ink, 0.04, 'head'); // 이빨
    for (let i = 0; i < 5; i++) seg(-0.34 + i * 0.17, 1.98, -0.26 + i * 0.17, 2.28 - (i % 2) * 0.12, 0.05, mat(0xd9a441), 0.03, 'hat'); // 왕관
    seg(-0.38, 1.98, 0.38, 1.98, 0.05, mat(0xd9a441), 0.03, 'hat');
  } else {                        // rival / mage — 귀 없는 오리지널 상대, 해진 망토·지팡이
    shape([[-0.34, 1.28], [0.34, 1.28], [0.5, 0.3], [0.22, 0.46], [0, 0.26], [-0.24, 0.46], [-0.5, 0.3]], dark, -0.14, 'cape');
    seg(-0.14, 0.52, -0.22, 0.1, 0.045); seg(0.14, 0.52, 0.24, 0.1, 0.045);
    disc(-0.26, 0.08, 0.13, ink, 0.01, 0.4); disc(0.28, 0.08, 0.13, ink, 0.01, 0.4);
    shape([[-0.28, 1.3], [0.28, 1.3], [0.36, 0.44], [-0.36, 0.44]], col, 0);
    for (let i = 0; i < 4; i++) seg(-0.3, 0.62 + i * 0.16, -0.05, 0.54 + i * 0.16, 0.025, ink, 0.03); // 옷 해칭
    seg(-0.28, 1.16, -0.58, 0.8, 0.04, ink, 0.02, 'back'); seg(0.28, 1.16, 0.6, 0.94, 0.04, ink, 0.02, 'weapon');
    disc(-0.6, 0.78, 0.075, white, 0.04, 1, 'back'); disc(0.62, 0.96, 0.075, white, 0.04, 1, 'weapon');
    seg(0.62, 0.2, 0.7, 1.62, 0.032, ink, 0.03, 'weapon');           // 지팡이
    orb = disc(0.71, 1.74, 0.13, mat(0xb98cff), 0.04, 1, 'top'); ring(0.71, 1.74, 0.17, ink, 0.03, 'top');
    face(0, 1.56, 0.31);
    // 태양 머리 장식(단계 색이 바뀌는 자리) — 얼굴 뒤 후광 선
    sun = new THREE.Group(); sun.position.set(0, 1.56, -0.08); inner.add(sun);
    const sunMat = mat(0xffc83a);
    const sd = new THREE.Mesh(new THREE.CircleGeometry(0.44, 28), sunMat); sun.add(sd);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 6), sunMat);
      ray.position.set(Math.cos(a) * 0.58, Math.sin(a) * 0.58, 0); ray.rotation.z = a - Math.PI / 2; sun.add(ray);
    }
    runes = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.7, 36),
      new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false }));
    runes.material.userData.base = 0xffd34d; runes.material.userData.baseOp = 0.65; mats.push(runes.material);
    runes.rotation.x = -Math.PI / 2; runes.position.y = 0.06; g.add(runes);
  }
  g.scale.setScalar(s);
  g.userData.foeParts = { sun, orb, runes };
  g.userData.lineHit = 0;
  g.userData.appear = 0;   // 🎨 등장: 땅·안개에서 서서히 드러남 (팝인 방지)
  g.userData.setEnv = (fogHex, groundHex) => {
    ink.color.setHex(inkTone(fogHex, groundHex));
    white.color.setHex(paperTone(fogHex)); bone.color.setHex(paperTone(fogHex));
    dark.color.setHex(blendHex(0x2a1420, fogHex, 0.14));
    shadow.userData.setTone(fogHex, groundHex);
  };
  // 피격 시 선이 찢어지듯 흔들림 + 평소 숨쉬기(적은 거칠게)
  g.userData.tick = (t, hit) => {
    if (hit) g.userData.lineHit = 1;
    const h = g.userData.lineHit = Math.max(0, g.userData.lineHit - 0.045);
    const ap = g.userData.appear = Math.min(1, g.userData.appear + 0.05);
    const ae = 1 - Math.pow(1 - ap, 3);
    inner.position.y = -0.55 * (1 - ae);
    if (ap < 1) for (const m of mats) m.opacity = (m.userData.baseOp ?? 1) * (0.45 + 0.55 * ae);
    inner.rotation.z = Math.sin(t * 42) * 0.09 * h;
    inner.position.x = Math.sin(t * 55) * 0.05 * h;
    inner.scale.set(1 + Math.sin(t * 2.2) * 0.015 + h * 0.06, 1 + Math.sin(t * 2.2 + 1) * 0.02 - h * 0.05, 1);
    if (sun) sun.rotation.z = t * 0.35;
    if (runes) runes.rotation.z = -t * 0.8;
  };
  return g;
}
export const LINE_FOE_KINDS = ['rival', 'long', 'crawl', 'bighead', 'skullking'];
