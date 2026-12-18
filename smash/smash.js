/* 🖐️💥 손 파괴 — 팟게임 별도 칸 (메인 로딩에 영향 없음, 이 페이지를 열 때만 받아요)
   소드월드(우리 코드·MIT) 흡수: village/realms 맵 구성(성벽 마을·거리·풍차·탑·강)을
   절차 생성으로 가볍게 재해석 + skills.js의 "base 효과 + 배율·색 변형" 스킬 표 구조.
   Small Magic v2.2.1 MIT 고지: ../battle/LICENSE-small-magic.txt (원본 코드 복사 없음)
   폭발 연출: 참고 영상(DfJ9wwroK76)의 원리만 재현 — 흰 코어 섬광→불규칙 화염 조각→
   어두운 연기→이중 충격 링→파편 중력 낙하. 원본 에셋·코드 복제 없음.
   성능: 인스턴싱(건물 몸통/지붕/나무/파편), 파티클 풀 상한, 고정 라이트 1개 재사용,
   새 텍스처·모델 0, DPR·픽셀 예산 캡 + 자동 품질 하향. */
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
let seed = 20261219;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const rr = (a, b) => a + rnd() * (b - a);

/* ── 스킬 표: base 효과 + 변형 (소드월드 skills.js 구조 흡수) ── */
const SKILLS = [
  { key: 'fist',    em: '✊', kr: '내려찍기', base: 'smash',     col: 0xffb74d, col2: 0x8d6e63, r: 7,  pow: 1.0, cd: 0.35 },
  { key: 'fire',    em: '🔥', kr: '화염 폭발', base: 'explosion', col: 0xff5722, col2: 0xffc107, r: 10, pow: 1.5, cd: 0.8 },
  { key: 'frost',   em: '❄️', kr: '서리 가시', base: 'frost',     col: 0x4fc3f7, col2: 0xe1f5fe, r: 9,  pow: 1.1, cd: 0.8 },
  { key: 'tornado', em: '🌪️', kr: '회오리',   base: 'tornado',   col: 0x80cbc4, col2: 0xe0f2f1, r: 9,  pow: 1.2, cd: 1.2 },
  { key: 'void',    em: '🕳️', kr: '특이점',   base: 'singularity', col: 0x7e57c2, col2: 0x311b92, r: 11, pow: 1.4, cd: 1.6 },
  { key: 'thunder', em: '⚡', kr: '천둥',     base: 'thunder',   col: 0xffeb3b, col2: 0xfff9c4, r: 6,  pow: 1.6, cd: 0.9 },
  { key: 'cleave',  em: '🗡️', kr: '차원 베기', base: 'cleave',   col: 0x26c6da, col2: 0x7e57c2, r: 12, pow: 1.3, cd: 0.9 },
  { key: 'sun',     em: '☀️', kr: '태양 낙하', base: 'explosion', col: 0xff9800, col2: 0xffe082, r: 15, pow: 2.4, cd: 2.4 },
];

/* ── 렌더러·장면 ── */
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let quality = 1; // 1 보통 · 0.7 가볍게 (자동 하향)
function fitRenderer() {
  const w = innerWidth, h = innerHeight;
  const budget = 2100000 * quality;
  let dpr = Math.min(devicePixelRatio || 1, 1.8);
  dpr = Math.min(dpr, Math.sqrt(budget / Math.max(1, w * h)));
  renderer.setPixelRatio(Math.max(0.75, dpr));
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd7ea);
scene.fog = new THREE.Fog(0x9fd7ea, 130, 300);
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 600);
scene.add(new THREE.HemisphereLight(0xcfefff, 0x7a9a5a, 0.72));
const sun = new THREE.DirectionalLight(0xfff2d8, 0.92); sun.position.set(60, 90, 40); scene.add(sun);
const boomLight = new THREE.PointLight(0xff8a2a, 0, 70, 1.6); boomLight.position.set(0, 12, 0); scene.add(boomLight); // 고정 1개 재사용

const M = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const dummy = new THREE.Object3D();
const tmpC = new THREE.Color();

/* ── 소드월드 마을 맵 재해석: 성벽·거리·집·풍차·탑·강·산·나무 (전부 절차 생성) ── */
const WORLD_R = 62;
{ // 땅 + 거리 격자
  const ground = new THREE.Mesh(new THREE.CircleGeometry(150, 40), M(0x7cab58));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(WORLD_R + 4, 40), M(0xbd9c6e));
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.03; scene.add(plaza);
  const roadMat = M(0xa08b68);
  for (let i = -2; i <= 2; i++) {
    const a = new THREE.Mesh(new THREE.PlaneGeometry(7, WORLD_R * 2), roadMat);
    a.rotation.x = -Math.PI / 2; a.position.set(i * 24, 0.06, 0); scene.add(a);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_R * 2, 7), roadMat);
    b.rotation.x = -Math.PI / 2; b.position.set(0, 0.06, i * 24); scene.add(b);
  }
  const river = new THREE.Mesh(new THREE.PlaneGeometry(220, 13), M(0x4fa8d8, { transparent: true, opacity: 0.85 }));
  river.rotation.x = -Math.PI / 2; river.rotation.z = 0.5; river.position.set(-30, 0.05, 95); scene.add(river);
}
{ // 성벽 (인스턴싱) + 망루
  const wallGeo = new THREE.BoxGeometry(9.5, 9, 3.4);
  const wall = new THREE.InstancedMesh(wallGeo, M(0xb0a696), 40);
  let wi = 0;
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    if (Math.abs(Math.sin(a)) < 0.09 && Math.cos(a) > 0) continue; // 남문 자리 비우기
    dummy.position.set(Math.cos(a) * (WORLD_R + 8), 4.5, Math.sin(a) * (WORLD_R + 8));
    dummy.rotation.set(0, -a + Math.PI / 2, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    wall.setMatrixAt(wi++, dummy.matrix);
  }
  wall.count = wi; scene.add(wall);
  const towerGeo = new THREE.CylinderGeometry(4.2, 5, 17, 8);
  const towers = new THREE.InstancedMesh(towerGeo, M(0x9c9182), 8);
  const coneGeo = new THREE.ConeGeometry(5.4, 6, 8);
  const cones = new THREE.InstancedMesh(coneGeo, M(0x8e4a3a), 8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.39;
    const x = Math.cos(a) * (WORLD_R + 8), z = Math.sin(a) * (WORLD_R + 8);
    dummy.position.set(x, 8.5, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    towers.setMatrixAt(i, dummy.matrix);
    dummy.position.y = 20; dummy.updateMatrix(); cones.setMatrixAt(i, dummy.matrix);
  }
  scene.add(towers, cones);
}
{ // 산·나무·구름 (인스턴싱)
  const mts = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 6), M(0x7d9bb3), 26);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rr(-0.08, 0.08), d = rr(150, 210), hgt = rr(34, 72);
    dummy.position.set(Math.cos(a) * d, hgt / 2 - 2, Math.sin(a) * d);
    dummy.rotation.set(0, rr(0, 3), 0); dummy.scale.set(rr(26, 44), hgt, rr(26, 44)); dummy.updateMatrix();
    mts.setMatrixAt(i, dummy.matrix);
  }
  scene.add(mts);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.5, 2.4, 6), M(0x7a5230), 90);
  const leaves = new THREE.InstancedMesh(new THREE.ConeGeometry(2.1, 5.2, 7), M(0x4e8f46), 90);
  for (let i = 0; i < 90; i++) {
    const a = rr(0, Math.PI * 2), d = rr(WORLD_R + 16, 135);
    const x = Math.cos(a) * d, z = Math.sin(a) * d, s = rr(0.8, 1.5);
    dummy.rotation.set(0, rr(0, 3), 0); dummy.scale.set(s, s, s);
    dummy.position.set(x, 1.2 * s, z); dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.y = (2.4 + 2.4) * s; dummy.updateMatrix(); leaves.setMatrixAt(i, dummy.matrix);
  }
  scene.add(trunks, leaves);
  const clouds = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), M(0xffffff, { transparent: true, opacity: 0.82 }), 22);
  for (let i = 0; i < 22; i++) {
    dummy.position.set(rr(-170, 170), rr(58, 92), rr(-170, 170));
    dummy.rotation.set(0, 0, 0); dummy.scale.set(rr(11, 24), rr(2.6, 4.4), rr(6, 11)); dummy.updateMatrix();
    clouds.setMatrixAt(i, dummy.matrix);
  }
  scene.add(clouds);
}
let windmillBlades = null;
{ // 풍차 + 중앙 탑 (마을 랜드마크)
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.6, 16, 8), M(0xe8dcc4)); body.position.y = 8; g.add(body);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 5, 8), M(0x8e4a3a)); roof.position.y = 18.5; g.add(roof);
  windmillBlades = new THREE.Group(); windmillBlades.position.set(0, 14.5, 4.4);
  for (let i = 0; i < 4; i++) {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(1.5, 9, 0.25), M(0xf5ecd8));
    bl.position.y = 4.5;
    const holder = new THREE.Group(); holder.rotation.z = (i / 4) * Math.PI * 2; holder.add(bl);
    windmillBlades.add(holder);
  }
  g.add(windmillBlades); g.position.set(-38, 0, -38); scene.add(g);
  const keep = new THREE.Group();
  const kb = new THREE.Mesh(new THREE.BoxGeometry(13, 24, 13), M(0xcbbfa5)); kb.position.y = 12; keep.add(kb);
  const kr = new THREE.Mesh(new THREE.ConeGeometry(10.5, 9, 4), M(0x5a6fa8)); kr.position.y = 28.5; kr.rotation.y = Math.PI / 4; keep.add(kr);
  keep.position.set(0, 0, -6); scene.add(keep);
  window.__keep = keep;
}

/* ── 부술 수 있는 건물: 몸통·지붕·창문 인스턴싱, 개체별 HP ── */
const HOUSE_N = 36;
const bodyGeo = new THREE.BoxGeometry(1, 1, 1); bodyGeo.translate(0, 0.5, 0);
const roofGeo = new THREE.ConeGeometry(0.78, 0.55, 4); roofGeo.translate(0, 0.27, 0); roofGeo.rotateY(Math.PI / 4);
const winGeo = new THREE.PlaneGeometry(0.16, 0.2);
const bodies = new THREE.InstancedMesh(bodyGeo, M(0xffffff), HOUSE_N);
const roofs = new THREE.InstancedMesh(roofGeo, M(0xffffff), HOUSE_N);
const wins = new THREE.InstancedMesh(winGeo, new THREE.MeshBasicMaterial({ color: 0xffe082 }), HOUSE_N * 4);
scene.add(bodies, roofs, wins);
const BODY_COLS = [0xe6cfa3, 0xdfc096, 0xecd8b4, 0xd9b98a, 0xe2c69e];
const ROOF_COLS = [0xa8442a, 0x8c3a26, 0x65458f, 0x35617f, 0xb25430];
const houses = [];
let wave = 1;
function layoutHouses() {
  houses.length = 0; seed = 20261219 + wave * 777;
  let placed = 0, guard = 0;
  while (placed < HOUSE_N && guard++ < 900) {
    const gx = Math.round(rr(-2.4, 2.4)) * 24 + rr(-7.5, 7.5);
    const gz = Math.round(rr(-2.4, 2.4)) * 24 + rr(-7.5, 7.5);
    if (Math.hypot(gx, gz) > WORLD_R - 4) continue;
    if (Math.abs(gx) < 9 && Math.abs(gz + 6) < 11) continue;      // 중앙 탑 자리
    if (Math.hypot(gx + 38, gz + 38) < 11) continue;              // 풍차 자리
    if (houses.some((h) => Math.hypot(h.x - gx, h.z - gz) < 11.5)) continue;
    const w = rr(6, 8.6), d = rr(6, 8.6), hgt = rr(5.5, 11) * (1 + (wave - 1) * 0.08);
    houses.push({
      i: placed, x: gx, z: gz, w, d, h: hgt, rot: Math.round(rr(0, 3)) * Math.PI / 2 + rr(-0.08, 0.08),
      hp: 100 * (1 + (wave - 1) * 0.35), maxHp: 100 * (1 + (wave - 1) * 0.35), dead: false, tilt: 0, sink: 0,
      bodyCol: BODY_COLS[(rnd() * BODY_COLS.length) | 0], roofCol: ROOF_COLS[(rnd() * ROOF_COLS.length) | 0],
    });
    placed++;
  }
  bodies.count = roofs.count = houses.length; wins.count = houses.length * 4;
  houses.forEach(drawHouse);
  bodies.instanceMatrix.needsUpdate = roofs.instanceMatrix.needsUpdate = wins.instanceMatrix.needsUpdate = true;
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true;
  updateHud();
}
function drawHouse(h) {
  const hpFrac = clamp(h.hp / h.maxHp, 0, 1);
  const squash = h.dead ? 0.16 : 1;
  dummy.position.set(h.x, -h.sink, h.z);
  dummy.rotation.set(h.tilt, h.rot, h.tilt * 0.7);
  dummy.scale.set(h.w, h.h * squash, h.d); dummy.updateMatrix();
  bodies.setMatrixAt(h.i, dummy.matrix);
  tmpC.setHex(h.bodyCol).multiplyScalar(0.45 + 0.55 * hpFrac); // 깨질수록 그을림
  bodies.setColorAt(h.i, tmpC);
  dummy.position.y = h.h * squash - h.sink;
  dummy.scale.set(h.w * 0.94, h.h * 0.95 * (h.dead ? 0.25 : 1), h.d * 0.94); dummy.updateMatrix();
  roofs.setMatrixAt(h.i, dummy.matrix);
  tmpC.setHex(h.roofCol).multiplyScalar(0.5 + 0.5 * hpFrac);
  roofs.setColorAt(h.i, tmpC);
  for (let k = 0; k < 4; k++) {
    const side = k % 2 === 0 ? 1 : -1, lvl = k < 2 ? 0.38 : 0.68;
    const lx = side * h.w * 0.26, lz = h.d / 2 + 0.06;
    const cos = Math.cos(h.rot), sin = Math.sin(h.rot);
    dummy.position.set(h.x + lx * cos + lz * sin, h.h * lvl * squash - h.sink, h.z - lx * sin + lz * cos);
    dummy.rotation.set(0, h.rot, 0);
    const ws = h.dead ? 0.001 : Math.min(h.w, h.d) * 2.4;
    dummy.scale.set(ws, ws, 1); dummy.updateMatrix();
    wins.setMatrixAt(h.i * 4 + k, dummy.matrix);
  }
}
function damageArea(x, z, radius, power) {
  let hit = 0;
  for (const h of houses) {
    if (h.dead) continue;
    const dist = Math.hypot(h.x - x, h.z - z);
    const reach = radius + Math.max(h.w, h.d) * 0.42;
    if (dist > reach) continue;
    const fall = 1 - 0.55 * (dist / reach);
    h.hp -= power * 62 * fall;
    h.tilt = clamp(h.tilt + rr(-0.05, 0.05) * power, -0.16, 0.16);
    hit++;
    if (h.hp <= 0 && !h.dead) {
      h.dead = true; h.sink = 0.4;
      debrisBurst(h.x, h.h * 0.4, h.z, 16, 0xcbbfa5, 13);
      debrisBurst(h.x, h.h * 0.7, h.z, 8, h.roofCol, 11);
      score++; comboUp();
      if (score >= houses.length) setTimeout(nextWave, 1400);
    } else {
      debrisBurst(x, rr(2, h.h * 0.7), z, 5, h.bodyCol, 8);
    }
    drawHouse(h);
  }
  if (hit) {
    bodies.instanceMatrix.needsUpdate = roofs.instanceMatrix.needsUpdate = wins.instanceMatrix.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true;
    updateHud();
  }
  return hit;
}

/* ── 거대한 마법 손 (절차 생성, 손가락 관절) ── */
const hand = new THREE.Group();
const skinMat = M(0xf2c49b), sleeveMat = M(0x5a4632), cuffMat = M(0xf2b84b);
const fingers = [];
{
  const palm = new THREE.Mesh(new THREE.SphereGeometry(2.6, 14, 12), skinMat);
  palm.scale.set(1.05, 0.42, 1.25); hand.add(palm);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.5, 3.6, 12), sleeveMat);
  cuff.position.set(0, 2.5, 5.3); cuff.rotation.x = 1.05; hand.add(cuff);
  const trim = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.3, 8, 20), cuffMat);
  trim.position.set(0, 1.7, 4.4); trim.rotation.x = 1.05; hand.add(trim);
  const FING = [
    { x: -2.5, z: 0.4, len: 0.72, spread: 0.85 },  // 엄지
    { x: -1.65, z: -2.6, len: 1.0, spread: 0.14 },
    { x: -0.55, z: -2.85, len: 1.12, spread: 0.04 },
    { x: 0.55, z: -2.7, len: 1.0, spread: -0.08 },
    { x: 1.6, z: -2.35, len: 0.8, spread: -0.2 },
  ];
  for (const f of FING) {
    const root = new THREE.Group(); root.position.set(f.x, 0, f.z); root.rotation.y = f.spread;
    let parent = root, segLen = 1.9 * f.len;
    const joints = [];
    for (let s = 0; s < 3; s++) {
      const j = new THREE.Group(); if (s) j.position.z = -segLen;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.52 - s * 0.09, 0.58 - s * 0.09, segLen, 9), skinMat);
      seg.rotation.x = Math.PI / 2; seg.position.z = -segLen / 2; j.add(seg);
      const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.56 - s * 0.09, 9, 8), skinMat); j.add(knuckle);
      parent.add(j); joints.push(j); parent = j; segLen *= 0.78;
    }
    hand.add(root); fingers.push(joints);
  }
  const glow = new THREE.Mesh(new THREE.SphereGeometry(3.4, 14, 12),
    new THREE.MeshBasicMaterial({ color: 0xffb74d, transparent: true, opacity: 0.16, depthWrite: false }));
  glow.scale.set(1.1, 0.5, 1.3); hand.add(glow); hand.userData.glow = glow;
  hand.position.set(0, 16, 18); scene.add(hand);
}
const handState = {
  target: new THREE.Vector3(0, 16, 18), pos: new THREE.Vector3(0, 16, 18),
  vel: new THREE.Vector3(), curl: 0.25, curlTarget: 0.25, slam: 0, charge: 0, charging: false,
  swipeCd: 0,
};
const aimRing = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.1, 36),
  new THREE.MeshBasicMaterial({ color: 0xe65100, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
aimRing.rotation.x = -Math.PI / 2; aimRing.position.y = 0.12; scene.add(aimRing);

/* ── 파티클 풀 (인스턴싱, 상한 고정) ── */
const P_N = 320;
const pMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.55),
  new THREE.MeshBasicMaterial({ color: 0xffffff }), P_N);
pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(pMesh);
const parts = Array.from({ length: P_N }, () => ({ life: 0, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, s: 1, grav: 22, spin: 0, rot: 0 }));
let pCursor = 0;
function spawnP(x, y, z, vx, vy, vz, life, size, color, grav = 22) {
  const p = parts[pCursor]; const idx = pCursor; pCursor = (pCursor + 1) % P_N;
  Object.assign(p, { life, maxLife: life, x, y, z, vx, vy, vz, s: size, grav, rot: rr(0, 6), spin: rr(-9, 9) });
  tmpC.setHex(color); pMesh.setColorAt(idx, tmpC);
  if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
}
const S_N = 70;
const sMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 9, 7),
  new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }), S_N);
sMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(sMesh);
const smokes = Array.from({ length: S_N }, () => ({ life: 0, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, s: 1, grow: 2 }));
let sCursor = 0;
function spawnSmoke(x, y, z, size, color, life = 1.6) {
  const p = smokes[sCursor]; const idx = sCursor; sCursor = (sCursor + 1) % S_N;
  Object.assign(p, { life, maxLife: life, x, y, z, vx: rr(-1.6, 1.6), vy: rr(3.2, 6), vz: rr(-1.6, 1.6), s: size, grow: rr(2.2, 4) });
  tmpC.setHex(color); sMesh.setColorAt(idx, tmpC);
  if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;
}
const rings = [];
for (let i = 0; i < 14; i++) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 44),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m);
  rings.push({ m, life: 0, max: 1, r: 10 });
}
function spawnRing(x, y, z, radius, color, life = 0.55) {
  const r = rings.find((q) => q.life <= 0) || rings[0];
  r.life = r.max = life; r.r = radius;
  r.m.position.set(x, Math.max(0.18, y), z); r.m.material.color.setHex(color); r.m.visible = true;
}
const flashes = [];
for (let i = 0; i < 6; i++) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 12),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
  m.visible = false; scene.add(m); flashes.push({ m, life: 0, max: 1, r: 5 });
}
function spawnFlash(x, y, z, radius, color, life = 0.22) {
  const f = flashes.find((q) => q.life <= 0) || flashes[0];
  f.life = f.max = life; f.r = radius;
  f.m.position.set(x, y, z); f.m.material.color.setHex(color); f.m.visible = true;
}
function debrisBurst(x, y, z, n, color, speed) {
  const count = Math.round(n * quality);
  for (let i = 0; i < count; i++) {
    const a = rr(0, Math.PI * 2), sp = rr(0.3, 1) * speed;
    spawnP(x + rr(-2, 2), y + rr(-1, 1), z + rr(-2, 2),
      Math.cos(a) * sp, rr(6, 15), Math.sin(a) * sp, rr(0.8, 1.7), rr(0.7, 1.9), color);
  }
}

/* ── 폭발: 영상 느낌 원리 재현 ──
   ① 흰 코어 섬광(짧게) ② 불규칙 화염 조각(주황→빨강) ③ 어두운 연기 기둥
   ④ 이중 충격 링(지면) ⑤ 파편 중력 낙하 ⑥ 고정 라이트 펄스+히트스톱+흔들림 */
let shake = 0, hitstop = 0;
function explosion(x, y, z, radius, power, col = 0xff5722, col2 = 0xffc107) {
  spawnFlash(x, y, z, radius * 0.62, 0xffffff, 0.16);
  spawnFlash(x, y, z, radius * 0.95, col2, 0.3);
  const n = Math.round(42 * quality * clamp(power, 0.6, 2.2));
  for (let i = 0; i < n; i++) {
    const a = rr(0, Math.PI * 2), el = rr(-0.15, 1.15), sp = rr(7, 20) * clamp(power, 0.7, 1.9);
    const c = rnd() < 0.4 ? 0xffe082 : (rnd() < 0.55 ? col2 : col);
    spawnP(x, y, z, Math.cos(a) * Math.cos(el) * sp, Math.sin(el) * sp + 5, Math.sin(a) * Math.cos(el) * sp,
      rr(0.4, 1.05), rr(1.1, 2.6), c, 13);
  }
  for (let i = 0; i < Math.round(9 * quality); i++)
    spawnSmoke(x + rr(-radius * 0.3, radius * 0.3), y + rr(0, 3), z + rr(-radius * 0.3, radius * 0.3),
      rr(2, 4.2) * clamp(power, 0.7, 1.7), rnd() < 0.5 ? 0x4a4038 : 0x6b5d4f, rr(1.3, 2.3));
  spawnRing(x, 0.25, z, radius * 1.5, col2, 0.5);
  setTimeout(() => spawnRing(x, 0.3, z, radius * 2.1, col, 0.65), 90);
  debrisBurst(x, Math.max(1.5, y * 0.5), z, Math.round(14 * power), 0x8d7a63, 15);
  boomLight.position.set(x, y + 5, z); boomLight.color.setHex(col);
  boomLight.intensity = 2.6 * clamp(power, 0.6, 2);
  shake = Math.min(1.1, shake + 0.34 * power);
  hitstop = Math.max(hitstop, 0.055);
  boomSound(power);
  vibrate(power > 1.4 ? [45, 30, 70] : 35);
  return damageArea(x, z, radius, power);
}

/* ── 소리 (절차 생성, 파일 0) ── */
let AC = null;
function audio() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (AC && AC.state === 'suspended') AC.resume(); return AC; }
function boomSound(power = 1) {
  const ac = audio(); if (!ac) return;
  const t = ac.currentTime, dur = 0.55 + power * 0.22;
  const buf = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 1.7);
  const src = ac.createBufferSource(); src.buffer = buf;
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass';
  lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(70, t + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(Math.min(0.75, 0.34 * power), t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(lp).connect(g).connect(ac.destination); src.start();
  const osc = ac.createOscillator(), og = ac.createGain();
  osc.frequency.setValueAtTime(120, t); osc.frequency.exponentialRampToValueAtTime(36, t + dur * 0.8);
  og.gain.setValueAtTime(Math.min(0.5, 0.26 * power), t); og.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(og).connect(ac.destination); osc.start(); osc.stop(t + dur);
}
function whoosh() {
  const ac = audio(); if (!ac) return;
  const t = ac.currentTime, dur = 0.28;
  const buf = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / d.length);
  const src = ac.createBufferSource(); src.buffer = buf;
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
  bp.frequency.setValueAtTime(500, t); bp.frequency.exponentialRampToValueAtTime(1800, t + dur);
  const g = ac.createGain(); g.gain.value = 0.16;
  src.connect(bp).connect(g).connect(ac.destination); src.start();
}
function vibrate(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} }

/* ── 스킬 시전 ── */
let curSkill = 1, score = 0, combo = 1, comboAt = 0, started = false;
const cdUntil = SKILLS.map(() => 0);
const projectiles = []; // {mesh, vx,vy,vz, tx,tz, skill, power, kind}
const zones = [];       // 회오리·특이점 지속 영역
const spikes = [];      // 서리 가시
const bolts = [];       // 천둥·베기 잔상
function comboUp() {
  const now = performance.now();
  combo = now - comboAt < 2600 ? Math.min(9, combo + 1) : 1;
  comboAt = now; updateHud();
}
function updateHud() {
  $('score').textContent = `${score} / ${houses.length}`;
  $('combo').textContent = 'x' + combo;
  $('wave').textContent = wave + '마을';
}
let toastTimer = 0;
function toast(msg, ms = 1800) {
  const t = $('toast'); t.textContent = msg; t.style.opacity = 1;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.style.opacity = 0; }, ms);
}
function castSkill(idx, charge = 0) {
  if (!started) return;
  const sk = SKILLS[idx], now = performance.now();
  if (now < cdUntil[idx]) return;
  cdUntil[idx] = now + sk.cd * 1000;
  const x = handState.pos.x, z = handState.pos.z;
  const power = sk.pow * (1 + charge * 1.15);
  const radius = sk.r * (1 + charge * 0.55);
  handState.curlTarget = sk.base === 'smash' ? 1 : 0.08;
  setTimeout(() => { handState.curlTarget = 0.25; }, 420);
  // 시전 마법진 (손 아래·대상 지점 이중 링)
  spawnRing(x, 0.22, z, radius * 0.9, sk.col, 0.7);
  spawnRing(x, 0.3, z, radius * 0.55, sk.col2, 0.9);
  switch (sk.base) {
    case 'smash': {
      handState.slam = 1;
      setTimeout(() => {
        explosion(x, 2.2, z, radius, power, 0xff8a2a, 0xffd54f);
        toast('✊ 쾅! 건물 ' + score + '채 파괴');
      }, 190);
      break;
    }
    case 'explosion': { // 화염 유성 / 태양 낙하 — 하늘에서 떨어져 폭발
      const big = sk.key === 'sun';
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(big ? 4.6 : 2.1, 16, 14),
        new THREE.MeshBasicMaterial({ color: sk.col2 }));
      const halo = new THREE.Mesh(new THREE.SphereGeometry(big ? 6.4 : 3.1, 16, 14),
        new THREE.MeshBasicMaterial({ color: sk.col, transparent: true, opacity: 0.35, depthWrite: false }));
      mesh.add(halo);
      mesh.position.set(x + rr(-14, 14), big ? 74 : 56, z + rr(-10, 10));
      scene.add(mesh);
      projectiles.push({ mesh, tx: x, tz: z, skill: sk, power, radius, speed: big ? 30 : 52, trail: 0 });
      whoosh();
      break;
    }
    case 'frost': {
      for (let i = 0; i < 15; i++) {
        const a = rr(0, Math.PI * 2), d = rr(0, radius);
        const hgt = rr(4.5, 11) * (1 + charge * 0.5);
        const spike = new THREE.Mesh(new THREE.ConeGeometry(rr(0.9, 1.7), hgt, 6),
          M(i % 2 ? sk.col : sk.col2, { transparent: true, opacity: 0.92 }));
        spike.position.set(x + Math.cos(a) * d, -hgt / 2, z + Math.sin(a) * d);
        spike.rotation.set(rr(-0.24, 0.24), 0, rr(-0.24, 0.24));
        scene.add(spike);
        spikes.push({ mesh: spike, h: hgt, t: -i * 0.045, life: 1.5 });
      }
      spawnFlash(x, 3, z, radius * 0.7, 0xe1f5fe, 0.25);
      damageArea(x, z, radius, power);
      boomSound(0.7); vibrate(30); shake = Math.min(1, shake + 0.2);
      break;
    }
    case 'tornado': {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.72, 24, 20, 1, true),
        new THREE.MeshBasicMaterial({ color: sk.col, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false }));
      cone.rotation.x = Math.PI; cone.position.set(x, 12, z); scene.add(cone);
      zones.push({ kind: 'tornado', mesh: cone, x, z, r: radius, power, life: 3.2, tick: 0 });
      whoosh(); vibrate(25);
      break;
    }
    case 'singularity': {
      const core = new THREE.Mesh(new THREE.SphereGeometry(2.6, 18, 16), new THREE.MeshBasicMaterial({ color: 0x12081f }));
      const disc = new THREE.Mesh(new THREE.RingGeometry(3.1, 6.4, 40),
        new THREE.MeshBasicMaterial({ color: sk.col, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
      disc.rotation.x = -Math.PI / 2.4; core.add(disc);
      core.position.set(x, 7, z); scene.add(core);
      zones.push({ kind: 'void', mesh: core, disc, x, z, r: radius, power, life: 2.1, tick: 0, skill: sk });
      boomSound(0.6); vibrate([30, 40, 30]);
      break;
    }
    case 'thunder': {
      for (let b = 0; b < 3; b++) {
        const bx = x + rr(-radius * 0.5, radius * 0.5), bz = z + rr(-radius * 0.5, radius * 0.5);
        const pts = []; let px = bx, pz = bz;
        for (let s = 0; s <= 7; s++) { pts.push(new THREE.Vector3(px, 52 - s * 7.4, pz)); px += rr(-2.4, 2.4); pz += rr(-2.4, 2.4); }
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xfff59d, transparent: true, opacity: 1 }));
        scene.add(line); bolts.push({ mesh: line, life: 0.34 });
        spawnFlash(bx, 4, bz, 6, 0xfff9c4, 0.2);
      }
      explosion(x, 3, z, radius, power * 0.75, 0xffd600, 0xfff9c4);
      break;
    }
    case 'cleave': {
      const dir = Math.atan2(handState.vel.x, handState.vel.z) || rr(0, 6.28);
      for (let s = 0; s < 3; s++) {
        const arc = new THREE.Mesh(new THREE.TorusGeometry(radius * (0.55 + s * 0.24), 0.34, 8, 40, Math.PI * 1.25),
          new THREE.MeshBasicMaterial({ color: s % 2 ? sk.col2 : sk.col, transparent: true, opacity: 0.95, depthWrite: false }));
        arc.position.set(x, 3.5 + s * 1.6, z);
        arc.rotation.set(Math.PI / 2.25, 0, dir + s * 0.5);
        scene.add(arc); bolts.push({ mesh: arc, life: 0.42, spin: 7 });
      }
      spawnRing(x, 0.28, z, radius * 1.25, sk.col, 0.6);
      damageArea(x, z, radius, power);
      debrisBurst(x, 4, z, 20, 0xb2ebf2, 16);
      whoosh(); vibrate(35); shake = Math.min(1, shake + 0.24); hitstop = Math.max(hitstop, 0.04);
      break;
    }
  }
  refreshDock();
}
function nextWave() {
  wave++; score = 0; combo = 1;
  layoutHouses();
  toast(`🏘️ ${wave}마을 등장! 건물이 더 튼튼해졌어요`, 2600);
  vibrate([60, 40, 60]);
}

/* ── 스킬 도크 ── */
const dock = $('dock');
SKILLS.forEach((sk, i) => {
  const b = document.createElement('button');
  b.className = 'sk' + (i === curSkill ? ' on' : '');
  b.innerHTML = `${sk.em}<small>${i + 1} ${sk.kr}</small><span class="cd"></span>`;
  b.title = sk.kr;
  b.addEventListener('pointerdown', (e) => { e.stopPropagation(); selectSkill(i); });
  b.addEventListener('dblclick', () => castSkill(i));
  dock.appendChild(b);
});
function selectSkill(i) {
  curSkill = i;
  [...dock.children].forEach((b, k) => b.classList.toggle('on', k === i));
  aimRing.material.color.setHex(SKILLS[i].col);
  toast(`${SKILLS[i].em} ${SKILLS[i].kr} 선택 · 꾹 눌렀다 떼면 발사`, 1300);
}
function refreshDock() {
  const now = performance.now();
  [...dock.children].forEach((b, i) => {
    const left = clamp((cdUntil[i] - now) / (SKILLS[i].cd * 1000), 0, 1);
    b.querySelector('.cd').style.height = (left * 100) + '%';
  });
}

/* ── 입력: 포인터 = 거대한 손 ── */
const ray = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitP = new THREE.Vector3();
let pointerDown = false, downAt = 0, lastPointer = null, camYaw = 0.0, camAuto = true;
function pointerToGround(cx, cy) {
  ray.setFromCamera(new THREE.Vector2((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1), camera);
  if (ray.ray.intersectPlane(groundPlane, hitP)) {
    handState.target.set(clamp(hitP.x, -WORLD_R - 6, WORLD_R + 6), 15, clamp(hitP.z, -WORLD_R - 6, WORLD_R + 6));
  }
}
canvas.addEventListener('pointerdown', (e) => {
  if (!started) return;
  audio(); pointerDown = true; downAt = performance.now(); lastPointer = { x: e.clientX, y: e.clientY };
  pointerToGround(e.clientX, e.clientY);
  handState.charging = true; handState.charge = 0;
  $('charge').style.display = 'block';
});
canvas.addEventListener('pointermove', (e) => {
  if (!started) return;
  pointerToGround(e.clientX, e.clientY);
  lastPointer = { x: e.clientX, y: e.clientY };
});
function pointerUp() {
  if (!pointerDown) return;
  pointerDown = false; handState.charging = false;
  $('charge').style.display = 'none';
  const held = (performance.now() - downAt) / 1000;
  castSkill(curSkill, clamp(handState.charge, 0, 1));
  handState.charge = 0;
  void held;
}
canvas.addEventListener('pointerup', pointerUp);
canvas.addEventListener('pointercancel', () => { pointerDown = false; handState.charging = false; $('charge').style.display = 'none'; });
addEventListener('keydown', (e) => {
  if (!started) return;
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= SKILLS.length) selectSkill(n - 1);
  else if (e.code === 'Space') { e.preventDefault(); castSkill(curSkill, 0.35); }
  else if (e.key === 'r' || e.key === 'R') rebuild();
});
function rebuild() { score = 0; combo = 1; layoutHouses(); toast('🏘️ 마을을 다시 지었어요'); }
$('rebuildBtn').addEventListener('click', rebuild);
$('camBtn').addEventListener('click', () => {
  camAuto = !camAuto;
  $('camBtn').classList.toggle('on', camAuto);
  toast(camAuto ? '🔄 카메라 자동 회전 켬' : '🔄 카메라 고정');
});
$('camBtn').classList.add('on');
$('closeBtn').addEventListener('click', () => {
  try { handApi && handApi.stop(); } catch (e) {}
  if (window.parent !== window) parent.postMessage({ type: 'smash-close' }, '*');
  else location.href = '../?v=2026.12.19.81';
});
$('startBtn').addEventListener('click', () => {
  started = true; audio();
  $('start').style.display = 'none';
  toast('🖐️ 손을 움직이고 꾹 눌렀다 떼서 스킬을 터뜨려요!', 2800);
});

/* ── 카메라 손 인식 (기존 battle 손 인식 재사용, 켤 때만 지연 로딩) ── */
let handApi = null, handOn = false, lastFistAt = 0;
$('handBtn').addEventListener('click', async () => {
  try {
    if (!handApi) {
      const mod = await import('../battle/gesture.js?v=2026.12.19.81');
      handApi = mod.createHands({
        frameMs: () => 16,
        onLog: (msg) => { $('handState').textContent = msg; },
        onCam: (kind, msg) => { if (msg) toast(msg, 3000); },
        onLoad: (slot) => { if (slot >= 0 && slot < 4) selectSkill(slot + 1); }, // 손가락 1~4 → 스킬 2~5 선택
        onCast: () => castSkill(curSkill, 0.45),
        onState: (st) => {
          const h = st.right.present ? st.right : st.left;
          if (h.present && typeof h.sx === 'number') {
            // 손 화면 위치 → 마을 좌표 (거울 좌표라 그대로)
            handState.target.set(
              clamp((h.sx - 0.5) * 2 * (WORLD_R - 6), -WORLD_R, WORLD_R), 15,
              clamp((h.sy - 0.5) * 2 * (WORLD_R - 14), -WORLD_R + 8, WORLD_R));
            $('handState').textContent = `손가락 ${h.fingers}개 · 주먹=내려찍기`;
            const now = performance.now();
            if (h.fingers === 0 && now - lastFistAt > 900) { lastFistAt = now; castSkill(0, 0.5); }
          } else if (handOn) $('handState').textContent = '손을 보여 주세요';
        },
      });
      handApi.video($('handVideo'));
    }
    handOn = await handApi.toggle();
    $('handBtn').classList.toggle('on', handOn);
    $('handBox').classList.toggle('on', handOn);
    if (handOn) toast('✋ 손 켜짐 · 움직이면 거대한 손 · 주먹 쥐면 내려찍기 · 손가락 1~4 스킬 선택', 3400);
  } catch (e) {
    toast('손 인식을 켜지 못했어요 · 터치로 계속해요', 2600);
  }
});

/* ── 메인 루프 ── */
layoutHouses();
fitRenderer();
addEventListener('resize', fitRenderer);
let last = performance.now(), fpsAcc = 0, fpsN = 0, fpsAt = performance.now();
function animate(nowMs) {
  requestAnimationFrame(animate);
  let dt = Math.min(0.05, (nowMs - last) / 1000); last = nowMs;
  // 자동 품질 하향 (패드·모바일 쾌적함 우선)
  fpsAcc += dt; fpsN++;
  if (nowMs - fpsAt > 2400) {
    const avg = fpsAcc / Math.max(1, fpsN);
    if (avg > 0.026 && quality > 0.55) { quality = Math.max(0.55, quality - 0.2); fitRenderer(); }
    fpsAcc = 0; fpsN = 0; fpsAt = nowMs;
  }
  if (hitstop > 0) { hitstop -= dt; dt *= 0.12; } // 임팩트 히트스톱
  const t = nowMs / 1000;

  /* 손 이동·휘두르기 판정 */
  const prev = handState.pos.clone();
  const k = 1 - Math.exp(-dt * 7.5);
  handState.pos.lerp(handState.target, k);
  handState.vel.copy(handState.pos).sub(prev).divideScalar(Math.max(dt, 0.001));
  const speed = handState.vel.length();
  handState.swipeCd -= dt;
  if (started && speed > 46 && handState.swipeCd <= 0) {
    handState.swipeCd = 0.32;
    const hit = damageArea(handState.pos.x, handState.pos.z, 8.5, clamp(speed / 55, 0.7, 1.7));
    if (hit) {
      debrisBurst(handState.pos.x, 4, handState.pos.z, 14, 0xd8c49a, 13);
      spawnRing(handState.pos.x, 0.25, handState.pos.z, 11, 0xffb74d, 0.45);
      shake = Math.min(1, shake + 0.22); boomSound(0.75); vibrate(30);
      toast('💨 후려치기! 콤보 x' + combo, 900);
    } else whoosh();
  }
  if (handState.charging) {
    handState.charge = clamp(handState.charge + dt / 1.15, 0, 1);
    $('charge').firstElementChild.style.width = (handState.charge * 100) + '%';
    handState.curlTarget = 0.25 + handState.charge * 0.55;
  }
  handState.slam = Math.max(0, handState.slam - dt * 3.2);
  const slamY = Math.sin(clamp(handState.slam, 0, 1) * Math.PI) * 11;
  hand.position.set(handState.pos.x, handState.pos.y - slamY + Math.sin(t * 1.7) * 0.7, handState.pos.z);
  hand.rotation.y = lerp(hand.rotation.y, clamp(-handState.vel.x * 0.006, -0.5, 0.5), 0.12);
  hand.rotation.z = lerp(hand.rotation.z, clamp(handState.vel.x * 0.004, -0.4, 0.4), 0.12);
  hand.rotation.x = 0.32 + handState.charge * 0.24;
  const hs = 1.55 + handState.charge * 0.35;
  hand.scale.set(hs, hs, hs);
  hand.userData.glow.material.opacity = 0.13 + handState.charge * 0.3;
  hand.userData.glow.material.color.setHex(SKILLS[curSkill].col);
  handState.curl = lerp(handState.curl, handState.curlTarget, 1 - Math.exp(-dt * 10));
  fingers.forEach((joints, fi) => joints.forEach((j, s) => {
    j.rotation.x = handState.curl * (0.55 + s * 0.42) + Math.sin(t * 2.1 + fi + s) * 0.045;
  }));
  aimRing.position.x = handState.pos.x; aimRing.position.z = handState.pos.z;
  const ar = SKILLS[curSkill].r * (1 + handState.charge * 0.55);
  aimRing.scale.set(ar / 3, ar / 3, 1);
  aimRing.material.opacity = 0.55 + Math.sin(t * 5) * 0.22;

  /* 투사체 (유성·태양) */
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    const target = new THREE.Vector3(p.tx, 2.5, p.tz);
    const dir = target.clone().sub(p.mesh.position);
    const dist = dir.length();
    p.mesh.position.addScaledVector(dir.normalize(), Math.min(dist, p.speed * dt));
    p.trail -= dt;
    if (p.trail <= 0) {
      p.trail = 0.028;
      spawnP(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z,
        rr(-2, 2), rr(1, 4), rr(-2, 2), rr(0.35, 0.7), rr(1.4, 2.6), rnd() < 0.5 ? p.skill.col : p.skill.col2, -2);
      spawnSmoke(p.mesh.position.x, p.mesh.position.y + 1, p.mesh.position.z, 2.2, 0x5a4a3a, 1.1);
    }
    if (dist < 3.2) {
      scene.remove(p.mesh);
      explosion(p.tx, 3.2, p.tz, p.radius, p.power, p.skill.col, p.skill.col2);
      projectiles.splice(i, 1);
    }
  }
  /* 지속 영역 (회오리·특이점) */
  for (let i = zones.length - 1; i >= 0; i--) {
    const zn = zones[i]; zn.life -= dt; zn.tick -= dt;
    if (zn.kind === 'tornado') {
      zn.mesh.rotation.y += dt * 9;
      zn.x += Math.sin(t * 0.9 + i) * dt * 7; zn.z += Math.cos(t * 0.7 + i) * dt * 7;
      zn.mesh.position.x = zn.x; zn.mesh.position.z = zn.z;
      if (rnd() < 0.75) {
        const a = rr(0, Math.PI * 2);
        spawnP(zn.x + Math.cos(a) * zn.r * 0.6, rr(0.5, 9), zn.z + Math.sin(a) * zn.r * 0.6,
          -Math.sin(a) * 17, rr(7, 15), Math.cos(a) * 17, rr(0.5, 1), rr(0.8, 1.7), 0xa7c4a0, 4);
      }
      if (zn.tick <= 0) { zn.tick = 0.42; damageArea(zn.x, zn.z, zn.r, zn.power * 0.34); }
    } else {
      zn.mesh.rotation.y += dt * 3.4; if (zn.disc) zn.disc.rotation.z += dt * 5;
      const s = 1 + Math.sin(t * 7) * 0.12; zn.mesh.scale.set(s, s, s);
      for (const p of parts) { // 파편 빨아들이기
        if (p.life <= 0) continue;
        const dx = zn.x - p.x, dy = 7 - p.y, dz = zn.z - p.z;
        const d = Math.hypot(dx, dy, dz);
        if (d < zn.r * 2.1 && d > 1.5) { p.vx += dx / d * dt * 46; p.vy += dy / d * dt * 46; p.vz += dz / d * dt * 46; }
      }
      if (rnd() < 0.8) {
        const a = rr(0, Math.PI * 2);
        spawnP(zn.x + Math.cos(a) * zn.r * 1.5, rr(1, 8), zn.z + Math.sin(a) * zn.r * 1.5,
          -Math.cos(a) * 15, rr(1, 4), -Math.sin(a) * 15, 0.65, 1.3, 0xb39ddb, 0);
      }
      if (zn.tick <= 0) { zn.tick = 0.5; damageArea(zn.x, zn.z, zn.r, zn.power * 0.3); }
      if (zn.life <= 0) explosion(zn.x, 5, zn.z, zn.r, zn.power * 1.05, 0x7e57c2, 0xb39ddb);
    }
    if (zn.life <= 0) { scene.remove(zn.mesh); zones.splice(i, 1); }
  }
  /* 서리 가시 */
  for (let i = spikes.length - 1; i >= 0; i--) {
    const sp = spikes[i]; sp.t += dt;
    if (sp.t > 0) {
      sp.life -= dt;
      const up = clamp(sp.t / 0.16, 0, 1);
      const down = sp.life < 0.4 ? clamp(sp.life / 0.4, 0, 1) : 1;
      sp.mesh.position.y = -sp.h / 2 + sp.h * up * down;
    }
    if (sp.life <= 0) { scene.remove(sp.mesh); spikes.splice(i, 1); }
  }
  /* 번개·베기 잔상 */
  for (let i = bolts.length - 1; i >= 0; i--) {
    const b = bolts[i]; b.life -= dt;
    if (b.spin) b.mesh.rotation.z += dt * b.spin;
    if (b.mesh.material) b.mesh.material.opacity = clamp(b.life / 0.34, 0, 1);
    if (b.life <= 0) { scene.remove(b.mesh); bolts.splice(i, 1); }
  }
  /* 파티클·연기·링·섬광 */
  parts.forEach((p, idx) => {
    if (p.life > 0) {
      p.life -= dt; p.vy -= p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt;
      if (p.y < 0.35) { p.y = 0.35; p.vy *= -0.42; p.vx *= 0.72; p.vz *= 0.72; }
    }
    const s = p.life > 0 ? p.s * clamp(p.life / (p.maxLife || 1), 0.15, 1) : 0.001;
    dummy.position.set(p.x, p.life > 0 ? p.y : -99, p.z);
    dummy.rotation.set(p.rot, p.rot * 1.3, 0); dummy.scale.set(s, s, s); dummy.updateMatrix();
    pMesh.setMatrixAt(idx, dummy.matrix);
  });
  pMesh.instanceMatrix.needsUpdate = true;
  smokes.forEach((p, idx) => {
    if (p.life > 0) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.s += p.grow * dt;
    }
    const s = p.life > 0 ? p.s : 0.001;
    dummy.position.set(p.x, p.life > 0 ? p.y : -99, p.z);
    dummy.rotation.set(0, 0, 0); dummy.scale.set(s, s * 0.78, s); dummy.updateMatrix();
    sMesh.setMatrixAt(idx, dummy.matrix);
  });
  sMesh.instanceMatrix.needsUpdate = true;
  for (const r of rings) {
    if (r.life <= 0) continue;
    r.life -= dt;
    const f = 1 - clamp(r.life / r.max, 0, 1);
    const s = Math.max(0.01, r.r * (0.18 + f * 0.95));
    r.m.scale.set(s, s, 1);
    r.m.material.opacity = (1 - f) * 0.9;
    if (r.life <= 0) r.m.visible = false;
  }
  for (const f of flashes) {
    if (f.life <= 0) continue;
    f.life -= dt;
    const k2 = 1 - clamp(f.life / f.max, 0, 1);
    const s = Math.max(0.01, f.r * (0.35 + k2 * 0.9));
    f.m.scale.set(s, s * 0.82, s);
    f.m.material.opacity = (1 - k2) * 0.95;
    if (f.life <= 0) f.m.visible = false;
  }
  boomLight.intensity = Math.max(0, boomLight.intensity - dt * 9);
  if (windmillBlades) windmillBlades.rotation.z += dt * 0.55;
  if (performance.now() - comboAt > 2600 && combo !== 1) { combo = 1; updateHud(); }
  refreshDock();

  /* 카메라: 마을 전체가 보이는 높은 각도 + 느린 자동 회전 + 흔들림 */
  if (camAuto && started) camYaw += dt * 0.045;
  shake = Math.max(0, shake - dt * 2.6);
  const camDist = innerWidth < innerHeight ? 134 : 102;
  const shX = (Math.random() - 0.5) * shake * 1.6, shY = (Math.random() - 0.5) * shake * 1.2;
  camera.position.set(Math.sin(camYaw) * camDist + shX, (innerWidth < innerHeight ? 92 : 78) + shY, Math.cos(camYaw) * camDist);
  camera.lookAt(handState.pos.x * 0.16, 2, handState.pos.z * 0.16);
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
window.__potState = () => ({
  mode: 'smash', version: '2026.12.19.81', started, score, wave, combo,
  houses: houses.length, dead: houses.filter((h) => h.dead).length,
  skill: SKILLS[curSkill].key, hand: [handState.pos.x, handState.pos.z], quality,
});
if (new URLSearchParams(location.search).has('cast')) {
  const raw = parseInt(new URLSearchParams(location.search).get('cast'), 10);
  const ci = clamp(Number.isNaN(raw) ? 1 : raw, 0, SKILLS.length - 1);
  setTimeout(() => window.__smashCast(ci, 0.8), 700);
}
window.__smashCast = (i, charge = 0.6) => { started = true; $('start').style.display = 'none'; castSkill(i, charge); };
