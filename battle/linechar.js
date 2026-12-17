/* ✏️ 라인(졸라맨) 캐릭터 — 텍스처·모델 0, 굵은 선 실린더 몇 개만으로 그려요.
   홈 설정 farm-char-style='line'이면 이 모습, 'sward'면 기존 후드 아트 캐릭터예요.
   가벼운 만큼 vfx.js가 입자 밀도를 올려 이펙트를 더 화려하게 써요(패드 상한 유지). */
export function charStyle() {
  try { const q = new URLSearchParams(location.search).get('char'); if (q === 'line' || q === 'sward') return q; return localStorage.getItem('farm-char-style') === 'sward' ? 'sward' : 'line'; } catch (e) { return 'line'; }   // 기본은 라인 모드
}
export function setCharStyle(v) {
  try { localStorage.setItem('farm-char-style', v === 'line' ? 'line' : 'sward'); } catch (e) { }
}
export function createLineHero(THREE, color = 0x2b6cff, cls = 'mage', s = 1) {
  const g = new THREE.Group(); g.name = 'line-hero';
  const ink = new THREE.MeshBasicMaterial({ color: 0x14181f });
  const col = new THREE.MeshBasicMaterial({ color });
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const seg = (x1, y1, x2, y2, r = 0.055, m = ink, z = 0) => {
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
    const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), m);
    q.position.set((x1 + x2) / 2, (y1 + y2) / 2, z);
    q.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
    g.add(q); return q;
  };
  let acc = {}; try { acc = JSON.parse(localStorage.getItem('farm-line-acc') || '{}') || {}; } catch (e) { }
  const auraCol = { fire: 0xff7a2a, ice: 0x7fd8ff, void: 0x9a5cff }[acc.aura];
  if (auraCol) {   // ✨ 오라: 이중 링 + 가시 (메시 10개 이하, 가볍게)
    const am = new THREE.MeshBasicMaterial({ color: auraCol, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const [r, y, rx] of [[0.72, 0.95, 0.35], [0.58, 1.05, -0.3]]) {
      const ringA = new THREE.Mesh(new THREE.TorusGeometry(r, 0.03, 6, 36), am);
      ringA.position.y = y; ringA.rotation.x = Math.PI / 2 + rx; ringA.userData.part = 'top'; g.add(ringA);
    }
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; seg(Math.cos(a) * 0.55, 0.95 + Math.sin(a) * 0.55, Math.cos(a) * 0.78, 0.95 + Math.sin(a) * 0.78, 0.028, am, -0.05); }
  }
  if (acc.cape !== 'off') {   // 🧣 망토: 반투명 색 판 + 테두리 선
    const cape = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 1.05, 1, 3),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
    cape.position.set(0, 0.78, -0.16); cape.rotation.x = 0.18; cape.userData.part = 'cape'; g.add(cape);
  }
  // 머리: 흰 원 + 검은 테두리 + 눈·입 (졸라맨 얼굴)
  const head = new THREE.Mesh(new THREE.CircleGeometry(0.27, 24), white);
  head.position.set(0, 1.48, 0.01); head.userData.part = 'head'; g.add(head);
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.3, 24), ink);
  rim.position.set(0, 1.48, 0.02); rim.userData.part = 'head'; g.add(rim);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.035, 10), ink);
    eye.position.set(sx * 0.1, 1.53, 0.03); g.add(eye);
  }
  seg(-0.08, 1.38, 0.08, 1.38, 0.028, ink, 0.03); // 입
  // 몸·팔·다리: 색 선 + 검은 외곽 느낌(두 겹)
  seg(0, 1.22, 0, 0.62, 0.085, ink); seg(0, 1.22, 0, 0.62, 0.055, col, 0.01);
  const armL = seg(0, 1.08, -0.48, 0.78, 0.06, ink); armL.userData.part = 'back';
  const armR = seg(0, 1.08, 0.5, 0.92, 0.06, ink); armR.userData.part = 'weapon';
  seg(0, 0.62, -0.34, 0.04, 0.065, ink); seg(0, 0.62, 0.36, 0.04, 0.065, ink);
  // 🎩 모자 커스터마이징 (기본은 직업 모자)
  const hat = acc.hat || 'class';
  if (hat === 'crown') { seg(-0.24, 1.74, -0.24, 1.94, 0.045, col, 0.03); seg(-0.24, 1.94, -0.08, 1.8, 0.045, col, 0.03); seg(-0.08, 1.8, 0.02, 2.0, 0.045, col, 0.03); seg(0.02, 2.0, 0.14, 1.8, 0.045, col, 0.03); seg(0.14, 1.8, 0.26, 1.94, 0.045, col, 0.03); seg(0.26, 1.94, 0.26, 1.74, 0.045, col, 0.03); seg(-0.26, 1.74, 0.28, 1.74, 0.05, col, 0.03); }
  else if (hat === 'horn') { for (const sx of [-1, 1]) { seg(sx * 0.18, 1.7, sx * 0.42, 2.02, 0.055, ink, 0.02); seg(sx * 0.3, 1.88, sx * 0.5, 1.86, 0.04, ink, 0.02); } }
  else if (hat === 'halo') { const halo = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 28), new THREE.MeshBasicMaterial({ color: 0xffd34d })); halo.position.set(0, 1.98, 0.02); halo.rotation.x = Math.PI / 2.4; halo.userData.part = 'top'; g.add(halo); }
  else if (hat === 'class') {
    if (cls === 'mage') { seg(-0.34, 1.7, 0.34, 1.7, 0.045, col, 0.03); seg(-0.2, 1.7, 0.06, 2.12, 0.05, col, 0.03); seg(0.2, 1.7, 0.06, 2.12, 0.05, col, 0.03); }
    else seg(-0.22, 1.72, 0.22, 1.72, 0.05, col, 0.03);
  }
  // 🗡️ 무기 커스터마이징 (기본은 직업 무기)
  const weapon = acc.weapon || 'class';
  const wkind = weapon === 'class' ? (cls === 'archer' ? 'bow' : cls === 'warrior' ? 'blade' : 'staff') : weapon;
  if (wkind === 'bow') {
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 6, 18, Math.PI * 1.2), col);
    bow.position.set(0.56, 0.95, 0.05); bow.rotation.z = -0.5; bow.userData.part = 'weapon'; g.add(bow);
    seg(0.42, 1.24, 0.42, 0.66, 0.02, white, 0.06);
  } else if (wkind === 'blade') {
    seg(0.5, 0.92, 0.9, 1.56, 0.06, col, 0.04); seg(0.5, 0.92, 0.9, 1.56, 0.028, white, 0.05);
    seg(0.42, 1.02, 0.62, 0.86, 0.04, ink, 0.05);
  } else {
    seg(0.52, 0.35, 0.52, 1.55, 0.04, ink, 0.03);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), col);
    gem.position.set(0.52, 1.66, 0.04); gem.userData.part = 'top'; g.add(gem);
  }
  // 발밑 색 고리 + 그림자 (기존 캐릭터와 같은 식별 표시)
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.68, 32),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; g.add(ring);
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24),
    new THREE.MeshBasicMaterial({ color: 0x10141c, transparent: true, opacity: 0.4, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.03; g.add(blob);
  g.userData.ground = [[ring, 0.04], [blob, 0.03]];
  g.scale.setScalar(s);
  return g;
}
