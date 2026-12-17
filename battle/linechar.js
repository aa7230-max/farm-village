/* 🎩 뮤즈 신사 라인 캐릭터 — 텍스처·모델 0, 가벼운 도형만으로 그려요.
   갈색 신사 모자 · 한쪽 모노클 · 지팡이 · 갈색 코트를 기본 모습으로 남기고,
   숨쉬기(가슴 부풀기)·들썩임(몸통 bob)·모자/모노클 줄/망토의 늦은 따라오기를 자체 애니메이션으로 넣어요.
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
  const inner = new THREE.Group(); inner.name = 'muse-gentleman'; g.add(inner);   // 숨쉬기·들썩임은 inner만, 발밑 고리는 고정
  const mat = (c, o) => new THREE.MeshBasicMaterial({ color: c, ...(o || {}) });
  const ink = mat(0x2a1a10), col = mat(color), skin = mat(0xffd9b3), cream = mat(0xfff3df);
  const brown = mat(0x6b4423), darkBrown = mat(0x472a14), tan = mat(0x9a6a3f), gold = mat(0xd9a441);
  const add = (mesh, part, parent = inner) => { if (part) mesh.userData.part = part; parent.add(mesh); return mesh; };
  const seg = (x1, y1, x2, y2, r = 0.05, m = ink, z = 0, part) => {
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
    const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), m);
    q.position.set((x1 + x2) / 2, (y1 + y2) / 2, z);
    q.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
    return add(q, part);
  };
  const disc = (x, y, r, m, z = 0, part, sy = 1) => {
    const q = new THREE.Mesh(new THREE.CircleGeometry(r, 24), m);
    q.position.set(x, y, z); q.scale.y = sy; return add(q, part);
  };
  const shape = (pts, m, z = 0, part) => {
    const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
    const q = new THREE.Mesh(new THREE.ShapeGeometry(sh), m.side === THREE.DoubleSide ? m : m.clone()); q.material.side = THREE.DoubleSide; q.position.z = z; return add(q, part);   // 뒤에서 봐도 코트·망토가 보여요
  };
  let acc = {}; try { acc = JSON.parse(localStorage.getItem('farm-line-acc') || '{}') || {}; } catch (e) { }
  const auraCol = { fire: 0xff7a2a, ice: 0x7fd8ff, void: 0x9a5cff }[acc.aura];
  const sway = [];   // 늦게 따라오는 장식: [mesh, 기본 rotation.z, 진폭, 위상]
  if (auraCol) {   // ✨ 오라: 이중 링 + 가시 (메시 10개 이하, 가볍게)
    const am = mat(auraCol, { transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const [r, y, rx] of [[0.72, 0.95, 0.35], [0.58, 1.05, -0.3]]) {
      const ringA = new THREE.Mesh(new THREE.TorusGeometry(r, 0.03, 6, 36), am);
      ringA.position.y = y; ringA.rotation.x = Math.PI / 2 + rx; add(ringA, 'top'); sway.push([ringA, 0, 0.05, r * 7]);
    }
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; seg(Math.cos(a) * 0.55, 0.95 + Math.sin(a) * 0.55, Math.cos(a) * 0.78, 0.95 + Math.sin(a) * 0.78, 0.028, am, -0.05); }
  }
  let cape = null;
  if (acc.cape !== 'off') {   // 🧣 망토: 짙은 갈색 판 + 플레이어 색 테두리
    cape = shape([[-0.34, 1.24], [0.34, 1.24], [0.46, 0.34], [0.18, 0.44], [0, 0.3], [-0.2, 0.44], [-0.46, 0.34]],
      mat(0x3d2412, { transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false }), -0.16, 'cape');
    seg(-0.44, 0.36, 0, 0.3, 0.025, gold, -0.15); seg(0, 0.3, 0.44, 0.36, 0.025, gold, -0.15);
  }
  // 다리·신발: 갈색 바지 + 검은 구두 (졸라맨 다리가 아니라 옷 입은 실루엣)
  seg(-0.14, 0.58, -0.23, 0.14, 0.095, darkBrown, -0.01); seg(0.14, 0.58, 0.25, 0.14, 0.095, darkBrown, -0.01);
  disc(-0.27, 0.08, 0.14, ink, 0.01, null, 0.42); disc(0.29, 0.08, 0.14, ink, 0.01, null, 0.42);
  // 갈색 코트: 어깨에서 밑단까지 벌어지는 몸통 + 셔츠·라펠·금단추·행커치프
  const coat = shape([[-0.3, 1.26], [0.3, 1.26], [0.42, 0.46], [0.16, 0.52], [0, 0.44], [-0.16, 0.52], [-0.42, 0.46]], brown, 0);
  shape([[-0.3, 1.26], [-0.05, 1.26], [-0.13, 0.5], [-0.42, 0.46]], tan, 0.005);            // 왼쪽 면 밝게(입체감)
  shape([[-0.13, 1.26], [0.13, 1.26], [0, 0.82]], cream, 0.012);                            // 셔츠
  shape([[-0.3, 1.26], [-0.1, 1.26], [0, 0.84], [-0.2, 0.98]], darkBrown, 0.016);           // 라펠
  shape([[0.3, 1.26], [0.1, 1.26], [0, 0.84], [0.2, 0.98]], darkBrown, 0.016);
  seg(0, 0.84, 0, 0.5, 0.022, darkBrown, 0.02);
  for (const y of [0.76, 0.64]) disc(0, y, 0.032, gold, 0.025);
  shape([[0.17, 1.12], [0.29, 1.12], [0.23, 1.0]], col, 0.02);                              // 행커치프=플레이어 색
  disc(0, 1.18, 0.045, col, 0.022);                                                          // 넥타이/브로치 색점
  // 팔: 갈색 소매 + 크림 커프스 + 손. 왼손은 지팡이, 오른손은 시전 자세
  seg(-0.28, 1.14, -0.52, 0.74, 0.09, brown, 0.01, 'back'); seg(0.28, 1.14, 0.55, 0.94, 0.09, brown, 0.01, 'weapon');
  disc(-0.52, 0.74, 0.075, cream, 0.03, 'back'); disc(0.55, 0.94, 0.075, cream, 0.03, 'weapon');
  disc(-0.55, 0.7, 0.07, skin, 0.04, 'back'); disc(0.59, 0.96, 0.07, skin, 0.04, 'weapon');
  // 🦯 지팡이: 왼손에서 바닥까지, 금 손잡이 + 굽은 머리 (항상 남아요)
  seg(-0.55, 0.78, -0.66, 0.07, 0.035, darkBrown, 0.035, 'back');
  const caneTop = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.028, 6, 14, Math.PI * 1.15), gold);
  caneTop.position.set(-0.62, 0.84, 0.04); caneTop.rotation.z = 2.5; add(caneTop, 'back'); sway.push([caneTop, 2.5, 0.06, 1.2]);
  disc(-0.55, 0.8, 0.05, gold, 0.045, 'back');
  // 머리: 살색 얼굴 + 갈색 옆머리 + 볼터치 + 미소
  disc(0, 1.52, 0.285, mat(0x472a14, { side: THREE.DoubleSide }), -0.02, 'head');   // 뒤통수 갈색 머리(정면에서는 얼굴에 가려져요)
  disc(0, 1.5, 0.29, mat(0xffd9b3, { side: THREE.DoubleSide }), 0.01, 'head');   // 얼굴: 뒤에서 보면 얼굴 요소는 이 원에 가려져요
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.265, 0.3, 28), ink);
  rim.position.set(0, 1.5, 0.015); add(rim, 'head');
  for (const sx of [-1, 1]) {   // 옆머리
    const hair = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.045, 6, 12, 1.15), darkBrown);
    hair.position.set(0, 1.52, 0.02); hair.rotation.z = sx < 0 ? 2.35 : -0.35; add(hair, 'head');
  }
  disc(-0.17, 1.42, 0.055, mat(0xff9d8a, { transparent: true, opacity: 0.65 }), 0.025, 'head', 0.7);
  disc(0.17, 1.42, 0.055, mat(0xff9d8a, { transparent: true, opacity: 0.65 }), 0.025, 'head', 0.7);
  for (const sx of [-1, 1]) {
    disc(sx * 0.105, 1.55, 0.037, ink, 0.03, 'head');
    disc(sx * 0.092, 1.565, 0.012, cream, 0.035, 'head');                                    // 눈 하이라이트
    seg(sx * 0.05, 1.64, sx * 0.16, 1.66, 0.022, darkBrown, 0.03, 'head');                   // 눈썹
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.016, 6, 14, Math.PI * 0.85), ink);
  smile.position.set(0, 1.42, 0.03); smile.rotation.z = Math.PI * 1.08; add(smile, 'head');
  // 🧐 모노클: 오른쪽 눈 금테 + 유리 + 코트 단추까지 이어지는 줄 (살랑살랑)
  const mono = new THREE.Group(); mono.position.set(0.105, 1.55, 0.045); mono.userData.part = 'head'; inner.add(mono);
  const monoGlass = new THREE.Mesh(new THREE.CircleGeometry(0.1, 24), mat(0xbfe6ff, { transparent: true, opacity: 0.28, depthWrite: false }));
  mono.add(monoGlass);
  mono.add(new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.02, 6, 28), gold));
  const chainPts = [[0.2, 1.47], [0.27, 1.34], [0.25, 1.2], [0.14, 1.08], [0.03, 1.02]];
  for (let i = 0; i < chainPts.length - 1; i++)
    seg(chainPts[i][0], chainPts[i][1], chainPts[i + 1][0], chainPts[i + 1][1], 0.013, gold, 0.04, 'head');
  sway.push([mono, 0, 0.045, 2.4]);
  // 🎩 모자: 기본은 갈색 신사 모자(챙+높은 크라운+띠), 커스터마이징은 그 위에 선택
  const hat = acc.hat || 'class';
  if (hat === 'crown') { seg(-0.24, 1.74, -0.24, 1.94, 0.045, gold, 0.03, 'hat'); seg(-0.24, 1.94, -0.08, 1.8, 0.045, gold, 0.03, 'hat'); seg(-0.08, 1.8, 0.02, 2.0, 0.045, gold, 0.03, 'hat'); seg(0.02, 2.0, 0.14, 1.8, 0.045, gold, 0.03, 'hat'); seg(0.14, 1.8, 0.26, 1.94, 0.045, gold, 0.03, 'hat'); seg(0.26, 1.94, 0.26, 1.74, 0.045, gold, 0.03, 'hat'); seg(-0.26, 1.74, 0.28, 1.74, 0.05, gold, 0.03, 'hat'); }
  else if (hat === 'horn') { for (const sx of [-1, 1]) { seg(sx * 0.18, 1.7, sx * 0.42, 2.02, 0.055, ink, 0.02, 'hat'); seg(sx * 0.3, 1.88, sx * 0.5, 1.86, 0.04, ink, 0.02, 'hat'); } }
  else if (hat === 'halo') { const halo = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 28), mat(0xffd34d)); halo.position.set(0, 1.98, 0.02); halo.rotation.x = Math.PI / 2.4; add(halo, 'hat'); sway.push([halo, 0, 0.05, 0.6]); }
  else if (hat === 'class') {
    const hatG = new THREE.Group(); hatG.position.set(0.02, 1.76, 0.03); hatG.rotation.z = -0.06; hatG.userData.part = 'hat'; inner.add(hatG);
    const brim = new THREE.Mesh(new THREE.CircleGeometry(0.42, 28), mat(0x472a14, { side: THREE.DoubleSide })); brim.scale.y = 0.3; hatG.add(brim);
    const crownShape = new THREE.Shape();
    crownShape.moveTo(-0.24, 0); crownShape.lineTo(-0.21, 0.34); crownShape.quadraticCurveTo(0, 0.42, 0.21, 0.34); crownShape.lineTo(0.24, 0); crownShape.closePath();
    const crown = new THREE.Mesh(new THREE.ShapeGeometry(crownShape), mat(0x6b4423, { side: THREE.DoubleSide })); crown.position.z = 0.01; hatG.add(crown);
    const band = new THREE.Mesh(new THREE.PlaneGeometry(0.47, 0.09), mat(color, { side: THREE.DoubleSide })); band.position.set(0, 0.055, 0.02); hatG.add(band);
    const shine = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.26), mat(0xc99a63, { transparent: true, opacity: 0.8 }));
    shine.position.set(-0.12, 0.2, 0.025); shine.rotation.z = 0.08; hatG.add(shine);
    sway.push([hatG, -0.06, 0.035, 0.9]);   // 모자는 숨보다 한 박자 늦게 들썩
  }
  // 🗡️ 무기: 지팡이는 기본, 직업 무기는 오른손에 (마법사는 떠다니는 보석)
  const weapon = acc.weapon || 'class';
  const wkind = weapon === 'class' ? (cls === 'archer' ? 'bow' : cls === 'warrior' ? 'blade' : 'gem') : weapon;
  if (wkind === 'bow') {
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 6, 18, Math.PI * 1.2), darkBrown);
    bow.position.set(0.62, 0.98, 0.05); bow.rotation.z = -0.5; add(bow, 'weapon'); sway.push([bow, -0.5, 0.04, 1.8]);
    seg(0.48, 1.27, 0.48, 0.69, 0.018, cream, 0.06, 'weapon');
  } else if (wkind === 'blade' || wkind === 'staff') {
    if (wkind === 'blade') {
      seg(0.59, 0.96, 0.98, 1.58, 0.055, mat(0xd8dde6), 0.04, 'weapon'); seg(0.59, 0.96, 0.98, 1.58, 0.024, cream, 0.05, 'weapon');
      seg(0.5, 1.06, 0.7, 0.9, 0.04, gold, 0.05, 'weapon');
    } else {
      seg(0.62, 0.35, 0.62, 1.55, 0.038, darkBrown, 0.03, 'weapon');
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), col);
      gem.position.set(0.62, 1.66, 0.04); add(gem, 'top'); sway.push([gem, 0, 0.12, 0]);
    }
  } else {
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), col);
    gem.position.set(0.72, 1.18, 0.06); add(gem, 'top'); sway.push([gem, 0, 0.18, 0]);
    const gemRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.018, 6, 24), gold);
    gemRing.position.copy(gem.position); gemRing.rotation.x = 1.1; add(gemRing, 'top'); sway.push([gemRing, 0, 0.1, 1.4]);
  }
  // 발밑 색 고리 + 그림자 (기존 캐릭터와 같은 식별 표시, 들썩여도 바닥에 고정)
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.68, 32),
    mat(color, { transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; g.add(ring);
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24),
    mat(0x10141c, { transparent: true, opacity: 0.4, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.03; g.add(blob);
  g.userData.ground = [[ring, 0.04], [blob, 0.03]];
  /* 🌬️ 숨쉬기·들썩임: 렌더될 때만 계산(추가 루프 없음, 할당 없음).
     몸통은 2초 주기로 부풀고 살짝 들썩, 모자·모노클·망토·보석은 위상을 늦춰 따라와요.
     rigParts가 부위를 피벗으로 감싸도 inner 기준 움직임은 그대로예요. */
  const ph = Math.random() * 6.28;
  const breatheTick = () => {
    const t = performance.now() * 0.001 + ph;
    const br = Math.sin(t * Math.PI);                 // 2초 숨 주기
    const bob = Math.sin(t * Math.PI * 2) * 0.5 + br * 0.5;
    inner.position.y = 0.028 + bob * 0.028;           // 들썩: 발은 고리에 붙고 몸만 통통
    inner.scale.set(1 - br * 0.012, 1 + br * 0.02, 1);
    inner.rotation.z = Math.sin(t * 1.7) * 0.018;     // 살랑이는 체중 이동
    coat.scale.x = 1 + br * 0.045;                    // 가슴이 부푸는 숨
    if (cape) cape.rotation.x = Math.sin(t * 2.1 - 0.7) * 0.05;
    for (const [o, base, amp, lag] of sway) o.rotation.z = base + Math.sin(t * 2.3 - lag) * amp;
  };
  ring.onBeforeRender = breatheTick; coat.onBeforeRender = breatheTick;   // 그룹이 아닌 메시에 붙여야 렌더 때 불려요(시간 기반이라 중복 호출돼도 같아요)
  g.scale.setScalar(s);
  return g;
}
