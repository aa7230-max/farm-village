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
  /* 🦵 카툰 관절: 어깨·팔꿈치·손목 / 엉덩이·무릎·발목 그룹으로 나눠 늘어나고 줄어들며 움직여요.
     모습(모자·모노클·지팡이·갈색 코트)은 그대로, 애니메이션만 손그림 카툰처럼. */
  const limbSeg = (parent, x2, y2, r, m = ink, z = 0.02) => {
    const len = Math.hypot(x2, y2) || 0.01;
    const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.85, len, 6), m);
    q.position.set(x2 / 2, y2 / 2, z); q.rotation.z = Math.atan2(y2, x2) - Math.PI / 2;
    parent.add(q); return q;
  };
  const joint = (parent, x, y, z = 0.02) => { const j = new THREE.Group(); j.position.set(x, y, z); parent.add(j); return j; };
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
  // 다리: 엉덩이→무릎→발목 관절 + 검은 구두 (걸음마다 탄성으로 늘었다 줄어요)
  const legs = [];
  for (const sx of [-1, 1]) {
    const hip = joint(inner, sx * 0.13, 0.5, -0.01);
    limbSeg(hip, sx * 0.05, -0.2, 0.045, ink, 0);
    const knee = joint(hip, sx * 0.05, -0.2, 0);
    limbSeg(knee, sx * 0.04, -0.19, 0.04, ink, 0);
    const ankle = joint(knee, sx * 0.04, -0.19, 0.01);
    const shoe = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), ink);
    shoe.position.set(sx * 0.03, -0.03, 0.01); shoe.scale.y = 0.4; ankle.add(shoe);
    legs.push({ hip, knee, ankle, sx });
  }
  // 갈색 코트: 첨부 그림처럼 단순한 사다리꼴 + 검은 나비넥타이. 뒤 그림자 층으로 2.5D 깊이
  shape([[-0.24, 1.24], [0.3, 1.24], [0.38, 0.42], [-0.34, 0.42]], mat(0x2c1a0e,{transparent:true,opacity:.35,side:THREE.DoubleSide}), -0.045);
  const coat = shape([[-0.27, 1.26], [0.27, 1.26], [0.34, 0.44], [0.1, 0.5], [0, 0.43], [-0.1, 0.5], [-0.34, 0.44]], brown, 0);
  seg(-0.27, 1.26, -0.34, 0.44, 0.025, ink, 0.018); seg(0.27, 1.26, 0.34, 0.44, 0.025, ink, 0.018);
  shape([[-0.13, 1.2], [-0.02, 1.15], [-0.13, 1.09]], ink, 0.025); shape([[0.13, 1.2], [0.02, 1.15], [0.13, 1.09]], ink, 0.025); disc(0, 1.145, 0.032, ink, 0.03);
  // 팔: 어깨→팔꿈치→손목 관절, 흰 손(손가락 선 3개). 왼손엔 지팡이가 붙어 함께 흔들려요
  const arms = [];
  for (const sx of [-1, 1]) {
    const sh = joint(inner, sx * 0.26, 1.14, 0.02);
    limbSeg(sh, sx * 0.16, -0.17, 0.038);
    const el = joint(sh, sx * 0.16, -0.17, 0);
    limbSeg(el, sx * 0.14, -0.16, 0.034);
    const wr = joint(el, sx * 0.14, -0.16, 0.01);
    const handOut = new THREE.Mesh(new THREE.CircleGeometry(0.085, 20), ink); wr.add(handOut);
    const handIn = new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), skin); handIn.position.z = 0.012; wr.add(handIn);
    for (let i = -1; i <= 1; i++) limbSeg(wr, i * 0.05, -0.09, 0.012, ink, 0.02).position.x += i * 0.02;
    arms.push({ sh, el, wr, sx });
  }
  // 🦯 지팡이: 왼손 손목에 붙어 바닥까지, 금 손잡이 굽은 머리 (항상 남아요, 팔 따라 늦게 흔들림)
  const cane = new THREE.Group(); cane.position.set(-0.02, 0, 0.015); arms[0].wr.add(cane);
  limbSeg(cane, -0.1, -0.74, 0.028, ink, 0);
  const caneTop = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.024, 6, 14, Math.PI * 1.15), ink);
  caneTop.position.set(-0.05, 0.03, 0.01); caneTop.rotation.z = 2.5; cane.add(caneTop);
  sway.push([cane, 0, 0.05, 1.2]);
  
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
  /* 🎬 카툰 신체 이동: 실제 이동 속도·가속·수직 속도를 읽어
     anticipation(출발 전 웅크림) → stretch(대쉬·점프 늘어남) → squash(착지 눌림),
     팔·다리는 follow-through 스프링으로 늦게 따라오고 늦게 멈춰요. AI 뻣뻣함 없이 손그림 느낌. */
  const anim = { t: 0, px: null, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, sp: 0, phase: 0, squash: 0, land: 0, crouch: 0,
    armSwing: [0, 0], armVel: [0, 0], legSwing: [0, 0], legVel: [0, 0], lean: 0, leanVel: 0 };
  const _wp = new THREE.Vector3();
  const spring = (cur, vel, target, stiff, damp, dt) => {
    vel += ((target - cur) * stiff - vel * damp) * dt;
    return [cur + vel * dt, vel];
  };
  const breatheTick = () => {
    const now = performance.now() * 0.001;
    const dt = Math.min(0.05, Math.max(0.001, now - (anim.t || now))); anim.t = now;
    const t = now + ph;
    g.getWorldPosition(_wp);
    if (anim.px === null) { anim.px = _wp.x; anim.py = _wp.y; anim.pz = _wp.z; }
    const ivx = (_wp.x - anim.px) / dt, ivy = (_wp.y - anim.py) / dt, ivz = (_wp.z - anim.pz) / dt;
    anim.px = _wp.x; anim.py = _wp.y; anim.pz = _wp.z;
    const tele = Math.hypot(ivx, ivz) > 60;   // 순간이동·리스폰은 무시
    if (!tele) {
      anim.vx += (ivx - anim.vx) * Math.min(1, dt * 10);
      anim.vz += (ivz - anim.vz) * Math.min(1, dt * 10);
      const prevVy = anim.vy;
      anim.vy += (ivy - anim.vy) * Math.min(1, dt * 12);
      if (prevVy < -2.2 && anim.vy > -0.6) anim.land = 1;        // 착지 순간
      if (anim.vy > 2.4 && prevVy <= 2.4) anim.crouch = 1;       // 점프 직후 늘어남 준비
    }
    const sp = anim.sp = Math.hypot(anim.vx, anim.vz);
    const moveK = Math.min(1, sp / 5);                            // 걷기 강도
    const dashK = Math.min(1, Math.max(0, (sp - 8) / 10));        // 대쉬 강도
    anim.phase += dt * (2 + sp * 1.55) * (sp > 0.35 ? 1 : 0);
    anim.land = Math.max(0, anim.land - dt * 3.4);
    anim.crouch = Math.max(0, anim.crouch - dt * 2.6);
    const landSq = Math.sin(anim.land * Math.PI);                // 착지 눌림 곡선
    const airStretch = Math.max(-0.10, Math.min(0.16, anim.vy * 0.022));
    // 숨쉬기·들썩임 (유지) + 카툰 squash-and-stretch
    const br = Math.sin(t * Math.PI);
    const bob = Math.sin(t * Math.PI * 2) * 0.5 + br * 0.5;
    const walkBob = Math.abs(Math.sin(anim.phase)) * 0.055 * moveK;
    const sealLev = g.userData.sealLev || 0;   // 🖐️ 수인 준비 중 살짝 떠올라요
    inner.position.y = 0.028 + bob * 0.028 * (1 - moveK * 0.6) + walkBob - landSq * 0.05 + sealLev * (0.16 + Math.sin(t * 3.2) * 0.02);
    const sy = 1 + br * 0.02 + airStretch + dashK * 0.07 - landSq * 0.17 + Math.sin(anim.phase * 2) * 0.028 * moveK;
    const sx = 1 - br * 0.012 - airStretch * 0.65 - dashK * 0.045 + landSq * 0.15;
    inner.scale.set(sx, sy, 1);
    // 기울기: 이동 방향으로 몸이 길어지듯 기울고, 멈추면 스프링으로 늦게 돌아와요
    const leanTarget = dashK * 0.22 + moveK * 0.07;
    [anim.lean, anim.leanVel] = spring(anim.lean, anim.leanVel, leanTarget, 55, 9, dt);
    inner.rotation.x = anim.lean;
    inner.rotation.z = Math.sin(t * 1.7) * 0.018 + Math.sin(anim.phase) * 0.045 * moveK;
    coat.scale.x = 1 + br * 0.045 + landSq * 0.08;
    if (cape) cape.rotation.x = Math.sin(t * 2.1 - 0.7) * 0.05 + dashK * 0.5 + moveK * 0.16;
    for (const [o, base, amp, lag] of sway) o.rotation.z = base + Math.sin(t * 2.3 - lag) * amp - anim.leanVel * 0.04;
    // 팔: 다리와 반대로 스윙, 팔꿈치·손목은 한 박자 늦게, 스윙 끝에서 팔이 살짝 늘어나요
    for (let i = 0; i < 2; i++) {
      const A = arms[i], dir = i === 0 ? 1 : -1;
      const idleSway = Math.sin(t * 1.9 + i * 2.4) * 0.07;
      const target = Math.sin(anim.phase + (i ? Math.PI : 0)) * (0.25 + moveK * 0.75) * moveK
        + idleSway * (1 - moveK) - dashK * 0.55 * dir + airStretch * 2.2 * dir;
      [anim.armSwing[i], anim.armVel[i]] = spring(anim.armSwing[i], anim.armVel[i], target, 68, 8.5, dt);
      const sw = anim.armSwing[i];
      A.sh.rotation.x = sw;
      A.sh.rotation.z = A.sx * (0.10 + Math.abs(sw) * 0.10 + dashK * 0.18);
      A.el.rotation.x = -0.18 - Math.max(0, -sw) * 0.55 - moveK * 0.22 + Math.sin(t * 2.2 + i * 3) * 0.05;
      A.el.scale.y = 1 + Math.abs(anim.armVel[i]) * 0.045;         // 팔 늘어남
      A.wr.rotation.x = Math.sin(t * 2.6 + i * 2.1) * 0.14 - anim.armVel[i] * 0.16;   // 손목 늦은 흔들림
      A.wr.rotation.z = A.sx * Math.sin(t * 1.8 + i) * 0.08;
      // 🖐️ 오른팔이 실제 오른손을 부드럽게 따라가요(수인 준비 땐 더 크게)
      const hf = g.userData.handFollow;
      if (i === 1 && hf && hf.on) {
        const kk = hf.prepared ? 1 : 0.55;
        A.sh.rotation.x += (-0.55 - hf.y * 0.75) * kk;
        A.sh.rotation.z += hf.x * 0.55 * kk;
        A.el.rotation.x += (-0.35 - Math.max(0, hf.y) * 0.4) * kk;
        A.wr.rotation.z += hf.x * 0.3 * kk;
      }
    }
    // 다리: 무릎 굽힘·발목 탄성, 보폭 끝에서 다리가 늘어나고 착지 때 눌려요
    for (let i = 0; i < 2; i++) {
      const L = legs[i];
      const target = Math.sin(anim.phase + (i ? 0 : Math.PI)) * moveK;
      [anim.legSwing[i], anim.legVel[i]] = spring(anim.legSwing[i], anim.legVel[i], target, 85, 10, dt);
      const sw = anim.legSwing[i];
      L.hip.rotation.x = sw * 0.85 - dashK * 0.3;
      L.knee.rotation.x = Math.max(0, -Math.cos(anim.phase + (i ? 0 : Math.PI))) * (0.25 + moveK * 0.85) + landSq * 0.55;
      L.hip.scale.y = 1 + Math.abs(sw) * 0.13 * moveK - landSq * 0.12;   // 다리 늘어남/눌림
      L.ankle.rotation.x = -sw * 0.5 + Math.sin(anim.phase * 2 + i * Math.PI) * 0.18 * moveK - landSq * 0.3;
    }
  };
  ring.onBeforeRender = breatheTick; coat.onBeforeRender = breatheTick;   // 그룹이 아닌 메시에 붙여야 렌더 때 불려요(시간 기반이라 중복 호출돼도 같아요)
  g.scale.setScalar(s);
  return g;
}
