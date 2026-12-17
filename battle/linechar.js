/* 🎩 뮤즈 미니멀 라인 2.5D 캐릭터 — 텍스처·모델 0, 가벼운 도형만으로 그려요.
   흰 둥근 머리 · 갈색 페도라 · 검은 모노클 · 갈색 코트 · 졸라맨 팔 · 지팡이를 기본 모습으로 남기고,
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
  const ink = mat(0x17110d), col = mat(color), skin = mat(0xffffff), cream = mat(0xffffff);   // 첨부 뮤즈: 흰 얼굴·흰 손, 검은 윤곽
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
  // 다리·신발: 코트 아래 졸라맨 다리 + 검은 구두 (2.5D 그림자 층 포함)
  seg(-0.13, 0.5, -0.2, 0.13, 0.045, ink, -0.025); seg(0.13, 0.5, 0.22, 0.13, 0.045, ink, -0.025);
  disc(-0.24, 0.08, 0.13, ink, 0.01, null, 0.4); disc(0.26, 0.08, 0.13, ink, 0.01, null, 0.4);
  // 갈색 코트: 첨부 그림처럼 단순한 사다리꼴 + 검은 나비넥타이. 뒤 그림자 층으로 2.5D 깊이
  shape([[-0.24, 1.24], [0.3, 1.24], [0.38, 0.42], [-0.34, 0.42]], mat(0x2c1a0e,{transparent:true,opacity:.35,side:THREE.DoubleSide}), -0.045);
  const coat = shape([[-0.27, 1.26], [0.27, 1.26], [0.34, 0.44], [0.1, 0.5], [0, 0.43], [-0.1, 0.5], [-0.34, 0.44]], brown, 0);
  seg(-0.27, 1.26, -0.34, 0.44, 0.025, ink, 0.018); seg(0.27, 1.26, 0.34, 0.44, 0.025, ink, 0.018);
  shape([[-0.13, 1.2], [-0.02, 1.15], [-0.13, 1.09]], ink, 0.025); shape([[0.13, 1.2], [0.02, 1.15], [0.13, 1.09]], ink, 0.025); disc(0, 1.145, 0.032, ink, 0.03);
  // 팔: 검은 졸라맨 팔 + 흰 손(손가락 선 3개) — 첨부 뮤즈 그대로
  seg(-0.26, 1.14, -0.54, 0.82, 0.038, ink, 0.02, 'back'); seg(0.26, 1.14, 0.56, 0.92, 0.038, ink, 0.02, 'weapon');
  disc(-0.56, 0.8, 0.085, ink, 0.03, 'back'); disc(-0.56, 0.8, 0.07, skin, 0.04, 'back');
  disc(0.58, 0.94, 0.085, ink, 0.03, 'weapon'); disc(0.58, 0.94, 0.07, skin, 0.04, 'weapon');
  for (const [hx,hy,part] of [[-0.56,0.8,'back'],[0.58,0.94,'weapon']]) for (let i=-1;i<=1;i++) seg(hx+i*0.035,hy-0.01,hx+i*0.05,hy-0.085,0.012,ink,0.05,part);
  // 🦯 지팡이: 왼손에서 바닥까지, 금 손잡이 + 굽은 머리 (항상 남아요)
  seg(-0.56, 0.82, -0.68, 0.07, 0.028, ink, 0.035, 'back');
  const caneTop = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.024, 6, 14, Math.PI * 1.15), ink);
  caneTop.position.set(-0.62, 0.84, 0.04); caneTop.rotation.z = 2.5; add(caneTop, 'back'); sway.push([caneTop, 2.5, 0.06, 1.2]);
  
  // 머리: 흰 둥근 얼굴 + 검은 윤곽 + 점 눈 하나 (첨부 뮤즈). 뒤 그림자로 2.5D
  disc(0.035, 1.475, 0.3, mat(0x2c1a0e,{transparent:true,opacity:.28,side:THREE.DoubleSide}), -0.035, 'head');
  disc(0, 1.5, 0.3, mat(0xffffff, { side: THREE.DoubleSide }), 0.01, 'head');
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.285, 0.312, 32), ink);
  rim.position.set(0, 1.5, 0.02); add(rim, 'head');
  disc(0.16, 1.52, 0.032, ink, 0.035, 'head');   // 점 눈
  seg(-0.24, 1.62, -0.08, 1.65, 0.02, ink, 0.035, 'head');   // 모노클 쪽 눈썹
  // 🧐 모노클: 오른쪽 눈 금테 + 유리 + 코트 단추까지 이어지는 줄 (살랑살랑)
  const mono = new THREE.Group(); mono.position.set(-0.16, 1.52, 0.045); mono.userData.part = 'head'; inner.add(mono);
  const monoGlass = new THREE.Mesh(new THREE.CircleGeometry(0.1, 24), mat(0xbfe6ff, { transparent: true, opacity: 0.28, depthWrite: false }));
  mono.add(monoGlass);
  mono.add(new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.022, 6, 28), ink));
  seg(-0.16, 1.41, -0.16, 1.33, 0.014, ink, 0.04, 'head');
  shape([[-0.2, 1.34], [-0.12, 1.34], [-0.16, 1.25]], ink, 0.04, 'head');   // 모노클 아래 작은 삼각 장식
  sway.push([mono, 0, 0.045, 2.4]);
  // 🎩 모자: 기본은 갈색 신사 모자(챙+높은 크라운+띠), 커스터마이징은 그 위에 선택
  const hat = acc.hat || 'class';
  if (hat === 'crown') { seg(-0.24, 1.74, -0.24, 1.94, 0.045, gold, 0.03, 'hat'); seg(-0.24, 1.94, -0.08, 1.8, 0.045, gold, 0.03, 'hat'); seg(-0.08, 1.8, 0.02, 2.0, 0.045, gold, 0.03, 'hat'); seg(0.02, 2.0, 0.14, 1.8, 0.045, gold, 0.03, 'hat'); seg(0.14, 1.8, 0.26, 1.94, 0.045, gold, 0.03, 'hat'); seg(0.26, 1.94, 0.26, 1.74, 0.045, gold, 0.03, 'hat'); seg(-0.26, 1.74, 0.28, 1.74, 0.05, gold, 0.03, 'hat'); }
  else if (hat === 'horn') { for (const sx of [-1, 1]) { seg(sx * 0.18, 1.7, sx * 0.42, 2.02, 0.055, ink, 0.02, 'hat'); seg(sx * 0.3, 1.88, sx * 0.5, 1.86, 0.04, ink, 0.02, 'hat'); } }
  else if (hat === 'halo') { const halo = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 28), mat(0xffd34d)); halo.position.set(0, 1.98, 0.02); halo.rotation.x = Math.PI / 2.4; add(halo, 'hat'); sway.push([halo, 0, 0.05, 0.6]); }
  else if (hat === 'class') {
    const hatG = new THREE.Group(); hatG.position.set(0.01, 1.74, 0.03); hatG.rotation.z = -0.045; hatG.userData.part = 'hat'; inner.add(hatG);
    const brimShadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), mat(0x2c1a0e,{transparent:true,opacity:.3,side:THREE.DoubleSide})); brimShadow.scale.y = 0.24; brimShadow.position.set(0.025,-0.025,-0.01); hatG.add(brimShadow);
    const brim = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), mat(0x6b4423, { side: THREE.DoubleSide })); brim.scale.y = 0.24; hatG.add(brim);
    const brimRim = new THREE.Mesh(new THREE.RingGeometry(0.475, 0.5, 32), ink); brimRim.scale.y = 0.24; brimRim.position.z = 0.006; hatG.add(brimRim);
    const crownShape = new THREE.Shape();
    crownShape.moveTo(-0.27, 0); crownShape.lineTo(-0.23, 0.3); crownShape.quadraticCurveTo(-0.1, 0.4, 0, 0.31); crownShape.quadraticCurveTo(0.1, 0.4, 0.23, 0.3); crownShape.lineTo(0.27, 0); crownShape.closePath();
    const crown = new THREE.Mesh(new THREE.ShapeGeometry(crownShape), mat(0x7a4c26, { side: THREE.DoubleSide })); crown.position.z = 0.01; hatG.add(crown);
    const band = new THREE.Mesh(new THREE.PlaneGeometry(0.53, 0.085), mat(0x472a14, { side: THREE.DoubleSide })); band.position.set(0, 0.045, 0.02); hatG.add(band);
    sway.push([hatG, -0.045, 0.035, 0.9]);   // 모자는 숨보다 한 박자 늦게 들썩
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
