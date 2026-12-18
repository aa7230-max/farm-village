/* 팟 게임 · 거인 진격 (스토리 스테이지)
   마을을 지키면 성벽을 넘어 바깥 마을로 진격해 새로운 벽을 지킵니다. 오리지널 세계관·이름만 사용.
   원본 캐릭터/이미지/에셋은 쓰지 않고 절차적 도형으로만 만들었어요. */
import { createHands } from '../battle/gesture.js?v=2026.12.19.84';
import { parseVoiceCandidates, VOICE_LABEL } from '../battle/voice.js?v=2026.12.19.84';
import { TEN_SKILLS, SKILL_BY_KEY, DOMAIN_ULT, chargeScale, isChargeKey, skillCallLabel, skillNameLabel } from '../battle/skills.js?v=2026.12.19.84';
import { createVfx } from '../battle/vfx.js?v=2026.12.19.84';
import { Sfx } from '../battle/audio.js?v=2026.12.19.84';
import { createWeaveHands } from '../battle/weave.js?v=2026.12.19.84';
import { createLineHero, charStyle } from '../battle/linechar.js?v=2026.12.19.84';
import { inkTone, blendHex, mergedBoxEdges } from '../battle/harmony.js?v=2026.12.19.84';
import { startPolish, record as polishRecord, setPolishToast, shakeScale } from '../battle/polish.js?v=2026.12.19.84';
import { impactFrame, speedLinesFx, startImpact } from '../battle/impact.js?v=2026.12.19.84';
startImpact();   // ⚡ 임팩트 프레임·속도선 전 모드 공통
startPolish();

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
/* 절차 생성 학습 반영: 시드 하나로 같은 마을을 재현하고, ?seed=숫자로 다른 마을을 만들어요.
   건물 배치는 링 구역(BSP처럼 나눈 구역)+시드 흔들림으로 겹침/길을 피해요. */
const MAP_SEED = (() => { const q = Number(new URLSearchParams(location.search).get('seed')); return Number.isFinite(q) && q > 0 ? q >>> 0 : 20261217; })();
let _seedState = MAP_SEED;
const srand = (a, b) => { _seedState |= 0; _seedState = (_seedState + 0x6D2B79F5) | 0; let t = Math.imul(_seedState ^ (_seedState >>> 15), 1 | _seedState); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return a + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (b - a); };
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const WORLD = 310;
const isPad = Math.min(innerWidth, innerHeight) > 700 || /iPad|Tablet/i.test(navigator.userAgent);

const renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true, powerPreference: 'high-performance' });   // v65 AA
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isPad ? 1.5 : 1.75, Math.sqrt(2100000 / Math.max(1, innerWidth * innerHeight))));
renderer.shadowMap.enabled = !isPad;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf2b879); // 석양 성벽 마을 스킨(원본 이미지 복제 없이 분위기만 재해석)
scene.fog = new THREE.Fog(0xd98d63, 190, 700);
const camera = new THREE.PerspectiveCamera(58, 1, .1, 1100);

/* 마법대결 vfx.js를 그대로 공유 — 거인방어도 같은 스킬 연출(맵/적만 다름) */
const vfx = createVfx(THREE, scene, { quality: isPad ? 0 : 1, onShake: (v) => { S.shake = Math.min(0.28, Math.max(S.shake, v * .18)); } }); // v67 흔들림 축소
vfx.warmup(renderer, camera);   // 첫 스킬 멈춤 방지(셰이더 미리 컴파일)
const weave = createWeaveHands(THREE, camera, scene);   // 🧶 1인칭 귀여운 손 원소 빚기
const vfxShots = [];
const hemi = new THREE.HemisphereLight(0xffe2bd, 0x5f4a38, .82); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffc98a, 1.18);
sun.position.set(-72, 132, -48);   // ☀️ 그림자 방향 전 모드 통일
sun.castShadow = !isPad;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -195; sun.shadow.camera.right = 195;
sun.shadow.camera.top = 195; sun.shadow.camera.bottom = -195;
scene.add(sun);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / Math.max(1, innerHeight);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const mat = (color, rough = .9) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: .02 });
const flat = (color) => new THREE.MeshBasicMaterial({ color });
/* 구형 three.min.js에는 CapsuleGeometry가 없어 원통+구로 같은 모양을 만들어요. */
function capsuleMesh(radius, length, material) {
  const group = new THREE.Group();
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 10), material);
  const top = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), material); top.position.y = length / 2;
  const bottom = top.clone(); bottom.position.y = -length / 2;
  group.add(cyl, top, bottom);
  group.traverse((o) => { if (o.isMesh) o.castShadow = !isPad; });
  return group;
}

/* ---------- 큰 마을 맵: 건물/지붕/나무/성벽을 InstancedMesh로 가볍게 ---------- */
const buildings = [];
const pickMeshes = [];
const townMeshes = {};
function buildTown() {
  const ground = new THREE.Mesh(new THREE.CircleGeometry(WORLD + 70, 48), mat(0x6f9a52, 1));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  const plaza = new THREE.Mesh(new THREE.CircleGeometry(34, 40), mat(0xb7a276, 1));
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = .03; plaza.receiveShadow = true; scene.add(plaza);

  // 길
  const roadMat = mat(0x9d8a68, 1);
  for (const rot of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(18, WORLD * 2), roadMat);
    road.rotation.x = -Math.PI / 2; road.rotation.z = rot; road.position.y = .05; road.receiveShadow = true; scene.add(road);
  }

  // 창문 질감은 캔버스로 한 장만 만들어 모든 건물이 공유해요.
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d'); g.fillStyle = '#e8dcc4'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#31465c';
  for (let y = 14; y < 118; y += 28) for (let x = 14; x < 118; x += 28) { g.fillRect(x, y, 15, 18); g.fillStyle = '#ffd98a'; g.fillRect(x + 3, y + 4, 4, 6); g.fillStyle = '#31465c'; }
  g.strokeStyle = 'rgba(92,58,34,.72)'; g.lineWidth = 5;
  g.strokeRect(2, 2, 124, 124); g.beginPath(); g.moveTo(0, 64); g.lineTo(128, 64); g.moveTo(64, 0); g.lineTo(64, 128); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.moveTo(0, 128); g.lineTo(64, 64); g.lineTo(128, 128); g.stroke();
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;

  const spots = [];
  // 건물 사이를 넓게: 링 간격 31m, 건물 폭 10~16m, 개수를 줄여 와이어·비행 길이 시원하게 열려요.
  for (let ring = 0; ring < 8; ring++) {
    const r = 54 + ring * 31;
    const n = 10 + ring * 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring * .37 + srand(-.05, .05);
      const x = Math.cos(a) * r + srand(-3, 3), z = Math.sin(a) * r + srand(-3, 3);
      if (Math.abs(x) < 16 || Math.abs(z) < 16 || Math.abs(Math.abs(x) - Math.abs(z)) < 12) continue;
      spots.push({ x, z, w: srand(10, 16), d: srand(10, 16), h: srand(20, 50 + ring * 2), rot: srand(-.14, .14) + (srand(0,1) < .5 ? 0 : Math.PI / 2) });
    }
  }
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: tex, roughness: .92 }), spots.length);
  const roof = new THREE.InstancedMesh(new THREE.ConeGeometry(.78, .32, 4), mat(0x9b4f35), spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = V3(), p = V3();
  const colors = [0xf2e3c2, 0xe7cfae, 0xd8c7a8, 0xf0d2b8, 0xe3d7bd, 0xcdbb9d];
  spots.forEach((b, i) => {
    e.set(0, b.rot, 0); q.setFromEuler(e);
    p.set(b.x, b.h / 2, b.z); s.set(b.w, b.h, b.d); m.compose(p, q, s); body.setMatrixAt(i, m);
    const bodyColor = colors[i % colors.length];
    body.setColorAt(i, new THREE.Color(bodyColor));
    e.set(0, b.rot + Math.PI / 4, 0); q.setFromEuler(e);
    p.set(b.x, b.h + Math.max(b.w, b.d) * .16, b.z); s.set(b.w * 1.08, Math.max(b.w, b.d) * .62, b.d * 1.08); m.compose(p, q, s); roof.setMatrixAt(i, m);
    const roofColor = [0x9b4f35, 0x7a3f2d, 0x5f6d72, 0xb06a42, 0x8a5a3c][i % 5];
    roof.setColorAt(i, new THREE.Color(roofColor));
    const maxSide = Math.max(b.w, b.d);
    buildings.push({ ...b, index: i, bodyColor, roofColor, hp: 2, damageStage: 0, destroyed: false,
      roofBase: b.h + maxSide * .0608, top: b.h + maxSide * .2592 + .12 }); // 실제 지붕 꼭대기 높이
  });
  body.castShadow = body.receiveShadow = !isPad; roof.castShadow = !isPad;
  body.name = 'pick-building'; roof.name = 'pick-building';
  pickMeshes.push(body, roof);
  townMeshes.body = body; townMeshes.roof = roof;
  scene.add(body, roof); townMeshes.ground=ground; townMeshes.plaza=plaza; townMeshes.roadMat=roadMat;
  // 굴뚝·깃발: 한 번의 InstancedMesh씩만 추가해 패드 부담을 막아요.
  const chimney = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 4.2, 1.4), mat(0x8a6a58), spots.length);
  const banner = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.2, 4.6), new THREE.MeshBasicMaterial({ color: 0x2f6b46, side: THREE.DoubleSide }), Math.ceil(spots.length / 3));
  spots.forEach((b, i) => {
    e.set(0, b.rot, 0); q.setFromEuler(e); s.set(1, 1, 1);
    p.set(b.x + b.w * .24, b.h + 2.4, b.z - b.d * .18); m.compose(p, q, s); chimney.setMatrixAt(i, m);
    if (i % 3 === 0) { p.set(b.x, b.h - 4.5, b.z + b.d / 2 + .12); m.compose(p, q, s); banner.setMatrixAt(i / 3, m); banner.setColorAt(i / 3, new THREE.Color([0x2f6b46, 0xa33b32, 0x315f8a, 0xd9a441][(i / 3) % 4])); }
  });
  townMeshes.chimney = chimney; townMeshes.banner = banner;
  scene.add(chimney, banner);
  // 🎨 맵 조화: 건물 모서리 먹선(병합 1번)+바닥 접지 그림자(인스턴스 1번)로 라인과 같은 세계로
  const edgeLines = mergedBoxEdges(THREE, spots.map((b) => ({ x: b.x, z: b.z, w: b.w, d: b.d, h: b.h, ry: b.rot })), inkTone(0xd98d63, 0x6f9a52), 0.20);
  scene.add(edgeLines); townMeshes.edgeLines = edgeLines;
  const baseShadow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: blendHex(0x3a2c1c, 0x6f9a52, 0.4), transparent: true, opacity: 0.22, depthWrite: false }), spots.length);
  spots.forEach((b, i) => {
    e.set(-Math.PI / 2, 0, -b.rot); q.setFromEuler(e);
    p.set(b.x + 1.6, 0.045, b.z + 1.2); s.set(b.w * 1.25, b.d * 1.25, 1); m.compose(p, q, s); baseShadow.setMatrixAt(i, m);
  });
  scene.add(baseShadow); townMeshes.baseShadow = baseShadow;

  // 중앙 종탑 = 지켜야 할 마을 중심
  const tower = new THREE.Group();
  const tb = new THREE.Mesh(new THREE.BoxGeometry(15, 46, 15), new THREE.MeshStandardMaterial({ map: tex, roughness: .9 }));
  tb.position.y = 23; tb.castShadow = !isPad; tower.add(tb);
  const tr = new THREE.Mesh(new THREE.ConeGeometry(13, 17, 4), mat(0x7c3f2d));
  tr.position.y = 54; tr.rotation.y = Math.PI / 4; tower.add(tr);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(3.2, 14, 10), mat(0xf2c94c, .35));
  bell.position.y = 43; tower.add(bell);
  tb.name = 'pick-tower'; pickMeshes.push(tb); scene.add(tower); townMeshes.towerRoof=tr; townMeshes.bell=bell;
  buildings.push({ x: 0, z: 0, w: 15, d: 15, h: 46, roofBase: 45.5, top: 62.62, rot: 0, tower: true, hp: Infinity, damageStage: 0, destroyed: false });

  // 외벽과 문
  const wall = new THREE.InstancedMesh(new THREE.BoxGeometry(26, 30, 6), mat(0x8d8478), 72);
  for (let i = 0; i < 72; i++) {
    const a = i / 72 * Math.PI * 2;
    e.set(0, -a + Math.PI / 2, 0); q.setFromEuler(e);
    p.set(Math.cos(a) * (WORLD - 8), 15, Math.sin(a) * (WORLD - 8)); s.set(1, 1, 1);
    if (i % 18 === 0) s.y = .25; // 네 방향 문은 낮게
    m.compose(p, q, s); wall.setMatrixAt(i, m);
  }
  wall.castShadow = wall.receiveShadow = !isPad; scene.add(wall); townMeshes.wall=wall;
  // 남쪽 성문: 스테이지 클리어 때 열리며 벽 너머로 진격해요
  const gateMat = mat(0x6b4a2b);
  const gateL = new THREE.Mesh(new THREE.BoxGeometry(13, 24, 2.4), gateMat);
  const gateR = gateL.clone();
  gateL.position.set(-6.6, 12, WORLD - 8); gateR.position.set(6.6, 12, WORLD - 8);
  gateL.castShadow = gateR.castShadow = !isPad; scene.add(gateL, gateR);
  townMeshes.gateL = gateL; townMeshes.gateR = gateR; townMeshes.gateMat = gateMat;
  const wallTower = new THREE.InstancedMesh(new THREE.CylinderGeometry(6.5, 7.5, 34, 10), mat(0x8f8678), 12);
  const wallRoof = new THREE.InstancedMesh(new THREE.ConeGeometry(8.4, 7, 10), mat(0x74402f), 12);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2; e.set(0, 0, 0); q.setFromEuler(e); s.set(1, 1, 1);
    p.set(Math.cos(a) * (WORLD - 8), 17, Math.sin(a) * (WORLD - 8)); m.compose(p, q, s); wallTower.setMatrixAt(i, m);
    p.y = 37.5; m.compose(p, q, s); wallRoof.setMatrixAt(i, m);
  }
  scene.add(wallTower, wallRoof); townMeshes.wallTower=wallTower; townMeshes.wallRoof=wallRoof;
  // 석양·구름·먼 산: 텍스처 없이 도형 몇 개로만 분위기를 내요.
  const sunBall = new THREE.Mesh(new THREE.SphereGeometry(18, 18, 12), flat(0xffd98a));
  sunBall.position.set(-295, 105, -385); scene.add(sunBall); townMeshes.sunBall=sunBall;
  const cloud = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 7), new THREE.MeshBasicMaterial({ color: 0xffe8d2, transparent: true, opacity: .82 }), 34);
  for (let i = 0; i < 34; i++) {
    const a = srand(0, Math.PI * 2), r = srand(200, 380);
    e.set(0, srand(0, 3), 0); q.setFromEuler(e); s.set(srand(18, 42), srand(3.5, 7), srand(8, 16));
    p.set(Math.cos(a) * r, srand(82, 132), Math.sin(a) * r); m.compose(p, q, s); cloud.setMatrixAt(i, m);
  }
  scene.add(cloud); townMeshes.cloud=cloud;
  const mountain = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), mat(0x7a6a72), 18);
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * Math.PI * 2 + srand(-.08, .08), r = srand(335, 430), h = srand(55, 110);
    e.set(0, srand(0, 3), 0); q.setFromEuler(e); s.set(srand(55, 95), h, srand(55, 95));
    p.set(Math.cos(a) * r, h / 2 - 4, Math.sin(a) * r); m.compose(p, q, s); mountain.setMatrixAt(i, m);
  }
  scene.add(mountain); townMeshes.mountain=mountain;

  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(.45, .65, 4, 6), mat(0x6d4a2f), 90);
  const leaf = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(3.2, 1), mat(0x5f9b52), 90);
  for (let i = 0; i < 90; i++) {
    const a = srand(0, Math.PI * 2), r = srand(42, WORLD - 18);
    let x = Math.cos(a) * r; const z = Math.sin(a) * r;
    if (Math.abs(x) < 19 || Math.abs(z) < 19 || Math.abs(Math.abs(x) - Math.abs(z)) < 14) x += x >= 0 ? 27 : -27; // 길·시작 카메라를 나무가 막지 않게
    e.set(0, srand(0, 3), 0); q.setFromEuler(e); s.set(1, srand(.8, 1.5), 1);
    p.set(x, 2, z); m.compose(p, q, s); trunk.setMatrixAt(i, m);
    p.set(x, 6.5 * s.y, z); m.compose(p, q, s); leaf.setMatrixAt(i, m);
  }
  scene.add(trunk, leaf); townMeshes.trunk=trunk; townMeshes.leaf=leaf;
  // 🎨 나무 접지 그림자 (인스턴스 1번)
  const treeShadow = new THREE.InstancedMesh(new THREE.CircleGeometry(3.4, 16),
    new THREE.MeshBasicMaterial({ color: blendHex(0x2e4423, 0xd98d63, 0.15), transparent: true, opacity: 0.26, depthWrite: false }), 90);
  { let ti = 0; const _m = new THREE.Matrix4(), _p = V3(), _q = new THREE.Quaternion(), _s = V3();
    trunk.getMatrixAt && 0;
    for (let i = 0; i < 90; i++) { trunk.getMatrixAt(i, _m); _m.decompose(_p, _q, _s);
      const e2 = new THREE.Euler(-Math.PI / 2, 0, 0); _q.setFromEuler(e2);
      _m.compose(V3(_p.x + 1.2, 0.04, _p.z + 0.9), _q, V3(1, 0.62, 1)); treeShadow.setMatrixAt(ti++, _m); } }
  scene.add(treeShadow); townMeshes.treeShadow = treeShadow;
}
buildTown();

/* ---------- 건물 피해: 큰 공격 1번=균열·기울어짐, 2번=붕괴 잔해 ---------- */
function setBuildingVisual(b) {
  if (!b || b.tower || b.index == null || !townMeshes.body) return;
  const i = b.index, stage = b.destroyed ? 2 : b.damageStage;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = V3(), p = V3();
  const bodyH = b.h * (b.destroyed ? .07 : stage ? .84 : 1);
  e.set(stage ? .045 : 0, b.rot, b.destroyed ? .16 : stage ? .05 : 0); q.setFromEuler(e);
  p.set(b.x, bodyH / 2, b.z); s.set(b.w * (b.destroyed ? 1.14 : 1), bodyH, b.d * (b.destroyed ? 1.14 : 1));
  m.compose(p, q, s); townMeshes.body.setMatrixAt(i, m);
  townMeshes.body.setColorAt(i, new THREE.Color(b.bodyColor).multiplyScalar(b.destroyed ? .46 : stage ? .72 : 1));

  const maxSide = Math.max(b.w, b.d);
  e.set(stage ? .08 : 0, b.rot + Math.PI / 4, stage ? .09 : 0); q.setFromEuler(e);
  if (b.destroyed) { p.set(b.x, -20, b.z); s.set(.001, .001, .001); }
  else { p.set(b.x, (stage ? b.h * .84 : b.h) + maxSide * .16 - (stage ? 1.1 : 0), b.z); s.set(b.w * 1.08, maxSide * .62, b.d * 1.08); }
  m.compose(p, q, s); townMeshes.roof.setMatrixAt(i, m);
  townMeshes.roof.setColorAt(i, new THREE.Color(b.roofColor).multiplyScalar(b.destroyed ? .45 : stage ? .7 : 1));

  e.set(0, b.rot, stage ? .12 : 0); q.setFromEuler(e);
  if (b.destroyed) { p.set(b.x, -20, b.z); s.set(.001, .001, .001); }
  else { p.set(b.x + b.w * .24, (stage ? b.h * .84 : b.h) + 2.4 - (stage ? 1.1 : 0), b.z - b.d * .18); s.set(1, 1, 1); }
  m.compose(p, q, s); townMeshes.chimney.setMatrixAt(i, m);
  if (i % 3 === 0) {
    if (b.destroyed) { p.set(b.x, -20, b.z); s.set(.001, .001, .001); }
    else { p.set(b.x, (stage ? b.h * .84 : b.h) - 4.5, b.z + b.d / 2 + .12); s.set(1, 1, 1); }
    m.compose(p, q, s); townMeshes.banner.setMatrixAt(i / 3, m);
  }
  for (const mesh of [townMeshes.body, townMeshes.roof, townMeshes.chimney, townMeshes.banner]) {
    if (!mesh) continue;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}
function buildingDebris(b, collapsed = false, pullPoint = null) {
  const center = V3(b.x, Math.min(b.h * .62, 24), b.z);
  const cols = [0xd8c7a8, 0x9b4f35, 0x8a6a58, 0xffffff];
  for (let i = 0; i < (isPad ? 10 : 16); i++) {
    const chunk = new THREE.Mesh(new THREE.TetrahedronGeometry(rand(.8, collapsed ? 2.6 : 1.7)), fxMat(cols[i % cols.length], .96));
    chunk.position.copy(center).add(V3(rand(-b.w / 2, b.w / 2), rand(-5, 7), rand(-b.d / 2, b.d / 2)));
    const vel = pullPoint
      ? pullPoint.clone().sub(chunk.position).normalize().multiplyScalar(rand(18, 30)).add(V3(0, rand(5, 12), 0))
      : V3(rand(-16, 16), rand(6, collapsed ? 24 : 16), rand(-16, 16));
    addFx(chunk, rand(.9, 1.45), 1.05, 0, vel);
  }
  burst(center, 0xd8c8ae, collapsed ? 42 : 24, collapsed ? 13 : 9, 1.15, 2.2);
  burst(center.clone().add(V3(0, 3, 0)), 0xffffff, collapsed ? 28 : 14, 6, 1.25, 2.5);
}
function damageBuildings(point, radius, hits = 1, label = '큰 공격', pullPoint = null) {
  if (!point || hits <= 0) return { changed: 0, collapsed: 0 };
  let changed = 0, collapsed = 0;
  for (const b of buildings) {
    if (b.tower || b.destroyed) continue;
    const dx = Math.max(Math.abs(point.x - b.x) - b.w / 2, 0);
    const dz = Math.max(Math.abs(point.z - b.z) - b.d / 2, 0);
    if (Math.hypot(dx, dz) > radius) continue;
    b.hp -= hits; changed++;
    if (b.hp <= 0) {
      b.destroyed = true; b.damageStage = 2; collapsed++;
      buildingDebris(b, true, pullPoint);
      if (S.flyTarget && S.flyTarget.building === b) { S.flyTarget = null; S.wire = null; wireLine.visible = anchorMark.visible = false; }
      if (S.rail && (S.rail.aBuilding === b || S.rail.bBuilding === b)) cancelRail(true);
      if (S.linkA === b) { S.linkA = null; selectMark.visible = false; }
    } else {
      b.damageStage = Math.max(b.damageStage, 1);
      buildingDebris(b, false, pullPoint);
    }
    setBuildingVisual(b);
  }
  if (collapsed) { mangaWord('쿠와아 !', true); toast(`🏚️ ${label}로 건물 ${collapsed}채 붕괴! 잔해가 날아갑니다`, 2200); S.shake = Math.max(S.shake, .95); vibrate([55, 35, 90]); }
  else if (changed) toast(`🏚️ 건물 균열! 큰 공격 한 번 더 맞으면 무너져요`, 1700);
  return { changed, collapsed };
}
function resetBuildings() {
  for (const b of buildings) {
    if (b.tower) continue;
    b.hp = 2; b.damageStage = 0; b.destroyed = false; setBuildingVisual(b);
  }
}

/* ---------- 플레이어: 작은 병사 + 쌍칼 + 가스통 ---------- */
function buildPlayer() {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const coat = capsuleMesh(.42, .85, mat(0x476b4f));
  coat.position.y = 1.05; coat.castShadow = !isPad; body.add(coat);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.38, 14, 10), mat(0xf0c8a0));
  head.position.y = 1.92; body.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(.4, 14, 8, 0, Math.PI * 2, 0, Math.PI * .55), mat(0x3b2a20));
  hair.position.y = 2.0; body.add(hair);
  const cape = new THREE.Mesh(new THREE.PlaneGeometry(.95, 1.35, 1, 4), new THREE.MeshStandardMaterial({ color: 0x2f6b46, side: THREE.DoubleSide, roughness: .9 }));
  cape.position.set(0, 1.15, -.48); cape.rotation.x = .28; body.add(cape);
  const tank = capsuleMesh(.24, .75, mat(0x8b98a3, .45));
  tank.position.set(0, 1.08, -.52); body.add(tank);
  const blades = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(side * .52, 1.48, 0); body.add(arm);
    const a = capsuleMesh(.14, .62, mat(0x476b4f));
    a.position.y = -.38; arm.add(a);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(.07, 1.55, .22), mat(0xe8f4ff, .25));
    blade.position.set(0, -1.25, .08); blade.rotation.x = .18; arm.add(blade);
    arm.rotation.z = side * .45;
    blades.push(arm);
  }
  const legs = [];
  for (const side of [-1, 1]) {
    const leg = capsuleMesh(.16, .62, mat(0xe8e0cf));
    leg.position.set(side * .24, .38, 0); body.add(leg); legs.push(leg);
  }
  scene.add(root);
  return { root, body, blades, legs, cape, procedural: [coat, head, hair, ...legs] };
}
const playerMesh = buildPlayer();
if (charStyle() === 'line') {   // ✏️ 라인 졸라맨 + 쌍칼 유지, 망토·가스통은 그대로
  const prof = (() => { try { return { cls: 'mage', color: 0, ...JSON.parse(localStorage.getItem('farm-v5-profile') || '{}') }; } catch (e) { return { cls: 'mage', color: 0 }; } })();
  const PAL = [0xffd34d, 0xff8fb8, 0x7fd0ff, 0x8fe08a, 0xb99cff, 0xff9f5a];
  const line = createLineHero(THREE, PAL[(prof.color | 0) % PAL.length], prof.cls, 1.25);
  playerMesh.procedural.forEach((o) => { o.visible = false; });
  playerMesh.body.add(line); playerMesh.line = line;
}
/* 기본 팟 게임 캐릭터 동기화: 같은 PLAYER_FBX·직업·색(profile)을 그대로 가져와요.
   로딩 실패 시 위 절차적 병사로 자동 대체돼 게임이 멈추지 않아요. */
(function loadFarmCharacter() {
  if (charStyle() === 'line') return;   // 라인 모드에서는 모델을 안 불러와 가볍게
  const profile = (() => { try { return { cls: 'mage', color: 0, ...JSON.parse(localStorage.getItem('farm-v5-profile') || '{}') }; } catch (e) { return { cls: 'mage', color: 0 }; } })();
  const PAL = [0xffd34d, 0xff8fb8, 0x7fd0ff, 0x8fe08a, 0xb99cff, 0xff9f5a];
  const pal = new THREE.Color(PAL[(profile.color | 0) % PAL.length]);
  setTimeout(() => {
    try {
      if (!window.PLAYER_FBX || !THREE.FBXLoader) return;
      const bin = atob(window.PLAYER_FBX), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const obj = new THREE.FBXLoader().parse(u.buffer, '../assets/player_tex/');
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
      const sc = 2.25 / Math.max(size.x, size.y, size.z, .001);
      obj.scale.multiplyScalar(sc);
      obj.position.set(-center.x * sc, -box.min.y * sc, -center.z * sc);
      const farm = new THREE.Group(); farm.add(obj); farm.position.y = .02;
      const tint = new THREE.Color(1, 1, 1).lerp(pal, .72);
      farm.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = !isPad; o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        o.material = mats.map((m) => { const c = m.clone(); if (c.color) c.color.multiply(tint); c.side = THREE.DoubleSide; return c; });
        if (!Array.isArray(o.material) || o.material.length === 1) o.material = o.material[0];
      });
      // 직업 장비(팟 게임 gear 축약) + 거인 방어 망토/가스통/쌍칼은 함께 유지
      const gearMat = mat(profile.cls === 'mage' ? 0x4b3f9e : profile.cls === 'archer' ? 0x3f7d3a : 0xc9d3df);
      if (profile.cls === 'mage') {
        const hat = new THREE.Mesh(new THREE.ConeGeometry(.58, 1.15, 12), gearMat); hat.position.y = 2.72; farm.add(hat);
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(.72, .72, .09, 14), gearMat); brim.position.y = 2.18; farm.add(brim);
      } else if (profile.cls === 'archer') {
        const hood = new THREE.Mesh(new THREE.SphereGeometry(.52, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), gearMat); hood.position.y = 2.22; farm.add(hood);
        if (window.ANTLERS_FBX) {
          try {
            const ab = atob(window.ANTLERS_FBX), au = new Uint8Array(ab.length);
            for (let i = 0; i < ab.length; i++) au[i] = ab.charCodeAt(i);
            const ant = new THREE.FBXLoader().parse(au.buffer, '');
            ant.scale.setScalar(1.5); ant.position.y = 2.45; farm.add(ant);
          } catch (e) {}
        }
      } else {
        const helm = new THREE.Mesh(new THREE.SphereGeometry(.54, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), gearMat); helm.position.y = 2.24; farm.add(helm);
        const plume = new THREE.Mesh(new THREE.ConeGeometry(.14, .55, 6), mat(0xe05a4f)); plume.position.y = 2.82; farm.add(plume);
      }
      const ring = new THREE.Mesh(new THREE.RingGeometry(.62, .76, 28), new THREE.MeshBasicMaterial({ color: pal, transparent: true, opacity: .75, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = .05; farm.add(ring);
      playerMesh.procedural.forEach((o) => { o.visible = false; });
      playerMesh.body.add(farm);
      playerMesh.farm = farm;
      playerMesh.profile = profile;
    } catch (e) { /* 절차적 캐릭터 유지 */ }
  }, 60);
})();

/* 와이어 두 줄 — 직선이 아니라 장력에 따라 처지고 흔들리는 곡선(각 9구간) */
const WIRE_SEG = 9;
const wireGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: WIRE_SEG * 4 }, () => V3()));
const wireLine = new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x2b2b2b, transparent: true, opacity: .9 }));
wireLine.frustumCulled = false; wireLine.visible = false; scene.add(wireLine);
const anchorMark = new THREE.Mesh(new THREE.SphereGeometry(.42, 10, 8), flat(0xffdd55));
anchorMark.visible = false; scene.add(anchorMark);

/* ---------- 거인: 절차적 몸 + 붉은 목덜미 약점 ---------- */
const titans = [];
function buildTitan(scale = 1, kind = 0) {
  const root = new THREE.Group();
  const skin = mat([0xb97a5c, 0xa96a52, 0xc08a66, 0x8f7a68][kind % 4], 1); // 어둡고 거친 피부
  const dark = mat(0x4a3428, 1);
  const H = 17 * scale;
  const hips = new THREE.Mesh(new THREE.SphereGeometry(2.5 * scale, 12, 9), skin); hips.position.y = H * .48; root.add(hips);
  const torso = capsuleMesh(2.55 * scale, 4.8 * scale, skin);
  torso.position.y = H * .68; torso.scale.z = .72; torso.rotation.x = .16; // 앞으로 굽은 위협 자세 torso.castShadow = !isPad; root.add(torso);
  const head = new THREE.Group(); head.position.y = H * .94; root.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(1.85 * scale, 16, 12), skin);
  skull.scale.set(.88, 1.08, .95); skull.castShadow = !isPad; head.add(skull);
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(2.1 * scale, .75 * scale, 1.5 * scale), skin);
  jaw.position.set(0, -1.25 * scale, .55 * scale); head.add(jaw);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(1.9 * scale, .62 * scale, .18 * scale), flat(0x2a0d0d));
  mouth.position.set(0, -.82 * scale, 1.62 * scale); head.add(mouth);
  for (let i = 0; i < 7; i++) { // 들쭉날쭉한 이빨
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(.13 * scale, (i % 2 ? .62 : .42) * scale, 5), flat(0xf5ead2));
    tooth.position.set((-0.78 + i * .26) * scale, -.98 * scale, 1.74 * scale); tooth.rotation.x = Math.PI; head.add(tooth);
    const tooth2 = tooth.clone(); tooth2.position.y = -.66 * scale; tooth2.rotation.x = 0; tooth2.scale.y = .7; head.add(tooth2);
  }
  for (const side of [-1, 1]) { // 찡그린 눈썹
    const brow = new THREE.Mesh(new THREE.BoxGeometry(.95 * scale, .22 * scale, .2 * scale), dark);
    brow.position.set(side * .62 * scale, .72 * scale, 1.66 * scale); brow.rotation.z = side * -.5; head.add(brow);
  }
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.30 * scale, 10, 8), flat(0xff1a1a)); // 항상 붉게 빛나는 눈
    eye.position.set(side * .62 * scale, .25 * scale, 1.62 * scale); head.add(eye);
    const ear = new THREE.Mesh(new THREE.ConeGeometry(.38 * scale, 1.25 * scale, 7), skin);
    ear.position.set(side * 1.72 * scale, .15 * scale, 0); ear.rotation.z = side * -1.25; head.add(ear);
  }
  const hair = new THREE.Mesh(new THREE.SphereGeometry(1.92 * scale, 14, 8, 0, Math.PI * 2, 0, Math.PI * .48), dark);
  hair.position.y = .28 * scale; head.add(hair);
  const nape = new THREE.Mesh(new THREE.BoxGeometry(2.25 * scale, 1.15 * scale, .42 * scale),
    new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: .92 }));
  nape.position.set(0, -.72 * scale, -1.72 * scale); head.add(nape);
  for (let i = 0; i < 3; i++) {
    const stripe = new THREE.Mesh(new THREE.TorusGeometry((2.35 - i * .28) * scale, .10 * scale, 5, 22), mat(0x9b4a3a, 1));
    stripe.position.y = H * (.60 + i * .09); stripe.rotation.x = Math.PI / 2; stripe.scale.z = .72; root.add(stripe);
  }
  const napeRing = new THREE.Mesh(new THREE.TorusGeometry(1.55 * scale, .09 * scale, 6, 28), flat(0xffdd55));
  napeRing.position.copy(nape.position); napeRing.position.z -= .18 * scale; head.add(napeRing);

  // 더 무서운 몸: 드러난 갈비뼈·등뼈 가시·어깨 뿔·가슴 붉은 균열·긴 머리칼
  const bone = mat(0xe8dcc4, .75);
  for (let i = 0; i < 4; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry((2.75 - i * .22) * scale, .13 * scale, 6, 24, Math.PI * 1.15), bone);
    rib.position.y = H * (.60 + i * .065); rib.rotation.set(Math.PI / 2, 0, Math.PI * .92); rib.scale.z = .72; root.add(rib);
  }
  for (let i = 0; i < 6; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(.34 * scale, (1.7 - i * .14) * scale, 6), bone);
    spike.position.set(0, H * (.86 - i * .075), -(2.15 - i * .12) * scale); spike.rotation.x = -.85; root.add(spike);
  }
  for (const side of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(.5 * scale, 2.6 * scale, 7), bone);
    horn.position.set(side * 3.25 * scale, H * .83, 0); horn.rotation.z = side * -1.05; root.add(horn);
    for (let i = 0; i < 3; i++) { // 얼굴 옆으로 늘어진 머리칼
      const strand = new THREE.Mesh(new THREE.ConeGeometry(.30 * scale, (2.6 + i * .5) * scale, 6), dark);
      strand.position.set(side * (1.55 + i * .22) * scale, -.9 * scale, (.5 - i * .45) * scale);
      strand.rotation.x = Math.PI; strand.rotation.z = side * .12; head.add(strand);
    }
    const socket = new THREE.Mesh(new THREE.SphereGeometry(.46 * scale, 10, 8), flat(0x180606));
    socket.position.set(side * .62 * scale, .25 * scale, 1.52 * scale); head.add(socket);
  }
  for (let i = 0; i < 5; i++) { // 가슴에서 빛나는 붉은 균열
    const crack = new THREE.Mesh(new THREE.BoxGeometry(.16 * scale, (1.5 + (i % 3) * .7) * scale, .12 * scale), flat(0xff2a1a));
    crack.position.set((i - 2) * .55 * scale, H * (.66 + (i % 2) * .045), 1.86 * scale);
    crack.rotation.z = (i - 2) * .38; root.add(crack);
  }
  const chinSpike = new THREE.Mesh(new THREE.ConeGeometry(.34 * scale, 1.5 * scale, 6), bone);
  chinSpike.position.set(0, -1.85 * scale, .8 * scale); chinSpike.rotation.x = Math.PI; head.add(chinSpike);
  // 맞으면 머리 위에 작게 뜨는 HP 바
  const hpBar = new THREE.Group(); hpBar.position.y = H + 3.4 * scale; hpBar.visible = false; root.add(hpBar);
  const hpBg = new THREE.Mesh(new THREE.PlaneGeometry(6.2 * scale, .78 * scale),
    new THREE.MeshBasicMaterial({ color: 0x140a08, transparent: true, opacity: .78, depthTest: false }));
  hpBg.renderOrder = 40; hpBar.add(hpBg);
  const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(5.8 * scale, .48 * scale),
    new THREE.MeshBasicMaterial({ color: 0x59d977, transparent: true, opacity: .96, depthTest: false }));
  hpFill.position.z = .03; hpFill.renderOrder = 41; hpBar.add(hpFill);

  const limbs = { arms: [], legs: [], elbows: [], knees: [] };
  for (const side of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(side * 3.0 * scale, H * .79, 0); root.add(arm);
    const upper = capsuleMesh(.78 * scale, 5.6 * scale, skin);
    upper.position.y = -3.1 * scale; upper.castShadow = !isPad; arm.add(upper);
    const elbow = new THREE.Group(); elbow.position.y = -6.0 * scale; arm.add(elbow); limbs.elbows.push(elbow);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(1.05 * scale, 10, 8), skin);
    hand.position.y = -.4 * scale; hand.scale.set(1, 1.25, 1); elbow.add(hand);
    for (let f = 0; f < 4; f++) { const claw = new THREE.Mesh(new THREE.ConeGeometry(.17 * scale, 1.85 * scale, 6), mat(0xe8dcc4, .6));
      claw.position.set((-0.55 + f * .37) * scale, -2.05 * scale, .25 * scale); claw.rotation.x = Math.PI; elbow.add(claw); }
    arm.rotation.z = side * .16; limbs.arms.push(arm);

    const leg = new THREE.Group(); leg.position.set(side * 1.35 * scale, H * .48, 0); root.add(leg);
    const thigh = capsuleMesh(.92 * scale, 4.7 * scale, skin);
    thigh.position.y = -3.4 * scale; thigh.castShadow = !isPad; leg.add(thigh);
    const knee = new THREE.Group(); knee.position.y = -6.6 * scale; leg.add(knee); limbs.knees.push(knee);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.5 * scale, .65 * scale, 2.7 * scale), skin);
    foot.position.set(0, -.5 * scale, .65 * scale); knee.add(foot);
    limbs.legs.push(leg);
  }
  if (kind % 4 === 3) { // 네 팔 거인: 작은 팔 한 쌍이 더 달려요
    for (const side of [-1, 1]) {
      const arm2 = new THREE.Group(); arm2.position.set(side * 2.7 * scale, H * .66, -.6 * scale); root.add(arm2);
      const upper2 = capsuleMesh(.55 * scale, 4.0 * scale, skin); upper2.position.y = -2.3 * scale; arm2.add(upper2);
      const elbow2 = new THREE.Group(); elbow2.position.y = -4.4 * scale; arm2.add(elbow2); limbs.elbows.push(elbow2);
      const hand2 = new THREE.Mesh(new THREE.SphereGeometry(.8 * scale, 10, 8), skin);
      hand2.position.y = -.4 * scale; elbow2.add(hand2);
      for (let f = 0; f < 3; f++) { const claw2 = new THREE.Mesh(new THREE.ConeGeometry(.13 * scale, 1.3 * scale, 6), mat(0xe8dcc4, .6));
        claw2.position.set((-0.35 + f * .35) * scale, -1.4 * scale, .2 * scale); claw2.rotation.x = Math.PI; elbow2.add(claw2); }
      arm2.rotation.z = side * .5; limbs.arms.push(arm2);
    }
  }
  // ✏️ 라인 실루엣 다양화: 길쭉 / 네발 기는 자세 / 큰 머리 / 네 팔(기존) + 해칭 그림자·얼굴 해칭
  const variant = ['long', 'crawl', 'bighead', 'fourarm'][kind % 4];
  if (variant === 'long') { torso.scale.set(.72, 1.22, .6); head.scale.setScalar(.78); limbs.arms.forEach(a => a.scale.set(.8, 1.3, .8)); }
  else if (variant === 'crawl') { torso.rotation.x = .85; torso.position.y = H * .56; head.position.set(0, H * .72, 2.2 * scale); limbs.arms.forEach(a => { a.rotation.x = -.7; a.scale.set(1, 1.25, 1); }); }
  else if (variant === 'bighead') { head.scale.setScalar(1.45); torso.scale.set(.85, .9, .65); }
  const inkM = flat(inkTone(scene.fog.color.getHex(), 0x6f9a52));   // 🎨 거인 해칭도 맵 안개색 먹색으로
  for (let i = 0; i < 4; i++) for (const side of [-1, 1]) {   // 볼 해칭 선
    const h = new THREE.Mesh(new THREE.BoxGeometry(.55 * scale, .07 * scale, .05 * scale), inkM);
    h.position.set(side * 1.25 * scale, (-.15 - i * .22) * scale, 1.55 * scale); h.rotation.z = side * -.5; head.add(h);
  }
  const hatch = new THREE.Group(); hatch.rotation.x = -Math.PI / 2; hatch.position.y = .06; root.add(hatch);
  const hatchM = new THREE.MeshBasicMaterial({ color: blendHex(0x3a2c1c, 0x6f9a52, 0.45), transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide });
  const softDisc = new THREE.Mesh(new THREE.CircleGeometry(4.6 * scale, 24), new THREE.MeshBasicMaterial({ color: blendHex(0x3a2c1c, 0x6f9a52, 0.45), transparent: true, opacity: .18, depthWrite: false }));
  softDisc.scale.y = .62; hatch.add(softDisc);   // 🎨 부드러운 접지 타원
  for (let i = -4; i <= 4; i++) {
    const h = new THREE.Mesh(new THREE.PlaneGeometry(.22 * scale, (7 - Math.abs(i) * .8) * scale), hatchM);
    h.position.set(i * .85 * scale, 0, 0); h.rotation.z = .6; hatch.add(h);
  }
  scene.add(root);
  return { root, head, nape, napeRing, limbs, scale, height: H, hpBar, hpFill, jaw, torso, variant };
}

/* ---------- 상태 ---------- */
const S = {
  playing: false, over: false, wave: 1, stage: 1, kills: 0, spawnedTotal: 0, totalTitans: 12, grabbed: null, eaten: false, village: 1000, villageMax: 1000,
  hp: 100, gas: 100, blade: 100, pos: V3(0, 2, 58), vel: V3(), yaw: Math.PI, pitch: .18,
  wire: null, wireLen: 0, wireTension: 0, wirePhase: 0, lean: 0, squash: 0, squashV: 0, prevVel: V3(), gasHeld: false, handGas: false, slashAt: 0, hurtAt: 0, spawnLeft: 0, spawnAt: 0,
  joy: { x: 0, y: 0 }, keys: {}, camYaw: Math.PI, camPitch: .18, shake: 0, last: performance.now(),
  ki: 75, kiCombo: 0, domainUsed: 0, barrierUntil: 0, skillCd: {}, gatherHeld: false, gatherHand: false, cameraKick: 0,
  tapMode: 'fly', linkA: null, flyTarget: null, rail: null, slowUntil: 0, slowCdUntil: 0, lockTitan: null, camZoom: 1, fp: false,
  transition: null, introUntil: 0, storyStage: 1,
};
let toastTimer = 0;
function toast(msg, ms = 1800) { setPolishToast(toast);
  const el = $('toast'); el.textContent = msg; el.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), ms);
}
function damageText(text, crit = false) {
  const el = document.createElement('div');
  el.className = 'damage' + (crit ? ' crit' : ''); el.textContent = text;
  el.style.left = rand(42, 56) + '%'; el.style.top = rand(34, 46) + '%';
  $('damageLayer').appendChild(el); setTimeout(() => el.remove(), 900);
}
function vibrate(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} }

/* 가벼운 입자 풀 */
const particles = [];
const particleGeo = new THREE.SphereGeometry(.16, 6, 5);
function burst(pos, color, n = 18, speed = 9, life = .75, size = 1) {
  const cap = isPad ? 90 : 150;
  for (let i = 0; i < n && particles.length < cap; i++) {
    const mesh = new THREE.Mesh(particleGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .95 }));
    mesh.position.copy(pos); mesh.scale.setScalar(size * rand(.7, 1.7));
    scene.add(mesh);
    particles.push({ mesh, vel: V3(rand(-1, 1), rand(-.4, 1), rand(-1, 1)).normalize().multiplyScalar(speed * rand(.35, 1)), life: life * rand(.6, 1.2), age: 0 });
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.age += dt;
    p.vel.y -= 7 * dt; p.mesh.position.addScaledVector(p.vel, dt);
    p.mesh.material.opacity = Math.max(0, .95 * (1 - p.age / p.life));
    if (p.age >= p.life) { scene.remove(p.mesh); p.mesh.material.dispose(); particles.splice(i, 1); }
  }
}


/* ---------- 스킬 모양 VFX: 입자만이 아니라 정확한 도형으로 ----------
   참고 릴들의 원리(마법진→궤적→착탄 섬광→파편/증기)만 재해석, 원본 에셋 복제 없음.
   리믹스 구조: 기존 스킬 정의/입자 풀 위에 모양 레이어를 얹어 가볍게 유지. */
const fxMeshes = [];
function fxMat(color, opacity = .95) { return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthTest: false, side: THREE.DoubleSide }); } // 건물 뒤에서도 스킬 에셋이 보이게
function addFx(mesh, life = .8, grow = 1.6, spin = 0, vel = null, followPlayer = false) {
  mesh.renderOrder = 30; mesh.traverse((o) => { o.renderOrder = 30; }); scene.add(mesh);
  const firstMat = mesh.material || mesh.children.find((o) => o.material)?.material;
  fxMeshes.push({ mesh, life, age: 0, grow, spin, vel, followPlayer, baseScale: mesh.scale.clone(), baseOpacity: firstMat?.opacity ?? .95 });
  if (fxMeshes.length > (isPad ? 46 : 70)) { const old = fxMeshes.shift(); scene.remove(old.mesh); }
  return mesh;
}
function updateFx(dt) {
  for (let i = fxMeshes.length - 1; i >= 0; i--) {
    const f = fxMeshes[i]; f.age += dt; const k = f.age / f.life;
    if (f.followPlayer) f.mesh.position.copy(S.pos).add(V3(0, 1.7, 0));
    if (f.vel) { f.mesh.position.addScaledVector(f.vel, dt); f.vel.y -= 22 * dt; f.mesh.rotation.x += dt * 5; f.mesh.rotation.z += dt * 4; }
    const sc = 1 + (f.grow - 1) * Math.min(1, k * 1.6);
    f.mesh.scale.set(f.baseScale.x * sc, f.baseScale.y * sc, f.baseScale.z * sc);
    if (f.spin) f.mesh.rotation.z += f.spin * dt;
    f.mesh.traverse((o) => { if (o.material && o.material.transparent) o.material.opacity = f.baseOpacity * Math.max(0, 1 - k); });
    if (k >= 1) { scene.remove(f.mesh); fxMeshes.splice(i, 1); }
  }
}
function magicCircle(pos, col, radius = 4.2, flatGround = false) {
  const g = new THREE.Group(); g.position.copy(pos);
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(radius, .14, 6, 40), fxMat(col));
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(radius * .68, .10, 6, 36), fxMat(0xffffff));
  const ring3 = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.18, .07, 6, 44), fxMat(col, .8));
  g.add(ring1, ring2, ring3);
  for (let i = 0; i < 10; i++) { // 룬 조각
    const a = i / 10 * Math.PI * 2;
    const rune = new THREE.Mesh(new THREE.BoxGeometry(.28, .85, .12), fxMat(i % 2 ? 0xffffff : col));
    rune.position.set(Math.cos(a) * radius * .84, Math.sin(a) * radius * .84, 0); rune.rotation.z = a + Math.PI / 2; g.add(rune);
  }
  if (flatGround) g.rotation.x = -Math.PI / 2; else g.lookAt(camera.position);
  return addFx(g, .95, 1.35, 2.6);
}
function beamFx(from, to, col, width = .55) {
  const dir = to.clone().sub(from), len = dir.length();
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.CylinderGeometry(width * .45, width * .45, len, 8), fxMat(0xffffff));
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(width, width * 1.7, len, 10, 1, true), fxMat(col, .75));
  g.add(core, outer);
  g.position.copy(from).lerp(to, .5);
  g.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.normalize());
  return addFx(g, .55, 1.15);
}
function slashArcFx(pos, col = 0xff2222, radius = 6) {
  if (vfx.juicySwipe) vfx.juicySwipe(pos.clone(), radius * 1.15, { color: col });   // 🗡️ JUICY 스와이프 아크
  for (let i = 0; i < 3; i++) {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(radius * (1 + i * .22), .34 - i * .07, 6, 28, Math.PI * 1.25), fxMat(i === 1 ? 0xffffff : col));
    arc.position.copy(pos); arc.rotation.set(rand(-.5, .5), rand(0, 3), i * 1.05);
    addFx(arc, .5, 1.7, 3.5);
  }
}
function skillShapeFx(sk, point, col) {
  const from = S.pos.clone().add(V3(0, 2.2, 0));
  magicCircle(point, col, sk.n >= 5 ? 7.2 : 5.2, ['sinkhole','terra','firewave','tidal'].includes(sk.key)); // 착탄 마법진
  const key = sk.key;
  if (key === 'fire' || key === 'frost') { // 화살/고드름 모양 투사체 궤적
    beamFx(from, point, col, .8);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(1.5, 5, 10), fxMat(col));
    tip.position.copy(point); tip.lookAt(from); tip.rotateX(Math.PI / 2); addFx(tip, .6, 1.9);
    if (key === 'frost') for (let i = 0; i < 6; i++) { const ic = new THREE.Mesh(new THREE.ConeGeometry(.55, 4.5, 6), fxMat(0xdff6ff)); ic.position.copy(point).add(V3(rand(-4,4), 2, rand(-4,4))); ic.rotation.x = Math.PI; addFx(ic, .8, 1.2); }
  } else if (key === 'meteor' || key === 'aptdrop') { // 하늘에서 떨어지는 큰 덩어리
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(key === 'aptdrop' ? 4.6 : 3.2, 0), fxMat(col));
    rock.position.copy(point).add(V3(0, 3, 0)); addFx(rock, .85, 1.5, 2);
    beamFx(point.clone().add(V3(-7, 30, -7)), point, col, 1.5);
    const shock = new THREE.Mesh(new THREE.TorusGeometry(5, .5, 8, 36), fxMat(0xffdd88)); shock.position.copy(point); shock.rotation.x = Math.PI/2; addFx(shock, .8, 3.2);
  } else if (key === 'blackhole') { // 하늘에 열리는 거대한 보라 눈·특이점: 빨아들이고 파편을 날려요
    const eye = new THREE.Group(); eye.position.copy(point).add(V3(0, 7, 0)); eye.lookAt(camera.position);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(4.8, 22, 14), fxMat(0x7a3cff, .92)); iris.scale.set(1.45, .72, .45); eye.add(iris);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(2.15, 18, 12), fxMat(0x09030f, .98)); pupil.scale.set(.72, 1.25, .35); pupil.position.z = 1.65; eye.add(pupil);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(.62, 10, 8), fxMat(0xffffff)); glint.position.set(-1.15, 1.25, 2.15); eye.add(glint);
    for (let i = 0; i < 3; i++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(6.4 + i * 1.7, .34 - i * .06, 8, 44), fxMat(i % 2 ? 0xffffff : 0xb98cff, .9)); ring.rotation.z = i * .55; eye.add(ring); }
    addFx(eye, 1.35, 1.55, 2.2);
    beamFx(point.clone().add(V3(0, 7, 0)), point, 0x7a3cff, 2.2);
  } else if (key === 'sinkhole' || key === 'voidgrip') { // 소용돌이 구
    const orb = new THREE.Mesh(new THREE.SphereGeometry(3.8, 18, 12), fxMat(col, .86)); orb.position.copy(point); addFx(orb, 1.05, 1.9, 4);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(6.2, .5, 8, 40), fxMat(0xffffff, .88)); ring.position.copy(point); ring.rotation.x = 1.1; addFx(ring, 1.0, 1.6, 5);
  } else if (key === 'kon') { // 거대한 여우불/콘 실루엣 대신 뾰족한 화염 콘
    const cone = new THREE.Mesh(new THREE.ConeGeometry(4.8, 13, 12), fxMat(col, .9)); cone.position.copy(point).add(V3(0, 5, 0)); addFx(cone, .95, 1.6, 2.5);
    slashArcFx(point, col, 7);
  } else if (key === 'bigslash') {
    slashArcFx(point, 0xff2222, 7.5); beamFx(from, point, 0xff3333, .5);
  } else if (key === 'tidal' || key === 'firewave' || key === 'terra') { // 앞으로 번지는 파도 벽
    const f = facing();
    for (let i = 0; i < 4; i++) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(13 + i * 3, 5.5, .7), fxMat(col, .72));
      wall.position.copy(S.pos).addScaledVector(f, 7 + i * 7).add(V3(0, 3, 0)); wall.rotation.y = Math.atan2(f.x, f.z); addFx(wall, .85, 1.45);
    }
  } else if (key === 'runebeam') {
    beamFx(from, point, col, 2.35); beamFx(from.clone().add(V3(0, .4, 0)), point, 0xffffff, 1.05);
  } else {
    const orb = new THREE.Mesh(new THREE.SphereGeometry(2.7, 16, 12), fxMat(col, .9)); orb.position.copy(point); addFx(orb, .8, 2.0);
    beamFx(from, point, col, .7);
  }
}
/* ---------- 스킬 공격 에셋: 시전자에서 목표까지 실제로 날아가요 ----------
   다른 모드처럼 모양이 먼저 보이고, 착탄 뒤에야 피해·건물 파괴가 일어나요.
   큰 마법은 카메라 FOV·흔들림·파편으로 무게감을 줍니다(참고 영상의 연출 원리만 재해석). */
const skillShots = [];
function buildSkillAsset(sk, col) {
  const g = new THREE.Group();
  const core = (geo, color = col, opacity = .96) => { const m = new THREE.Mesh(geo, fxMat(color, opacity)); g.add(m); return m; };
  const tail = core(new THREE.ConeGeometry(1.05, 4.8, 10), 0xffffff, .72);
  tail.rotation.x = -Math.PI / 2; tail.position.z = -2.7;
  if (sk.key === 'fire') {
    core(new THREE.SphereGeometry(1.65, 16, 12), 0xff7a2a);
    core(new THREE.SphereGeometry(1.02, 14, 10), 0xffe36e).position.z = .65;
    for (let i = 0; i < 5; i++) { const f = core(new THREE.ConeGeometry(.48, 2.4, 7), i % 2 ? 0xffb04a : 0xff4a14, .9); f.rotation.x = -Math.PI / 2; f.position.set(rand(-.8, .8), rand(-.8, .8), -1.5); }
  } else if (sk.key === 'frost') {
    const c = core(new THREE.ConeGeometry(1.25, 5.2, 6), 0xbfeaff); c.rotation.x = Math.PI / 2;
    for (let i = 0; i < 5; i++) { const ic = core(new THREE.ConeGeometry(.38, 2.6, 5), 0xffffff, .9); ic.rotation.x = Math.PI / 2; ic.position.set(rand(-1, 1), rand(-1, 1), rand(-.8, .8)); }
  } else if (sk.key === 'meteor') {
    core(new THREE.IcosahedronGeometry(2.15, 0), 0x8a4a2a);
    core(new THREE.SphereGeometry(1.35, 14, 10), 0xff8f4a, .82).position.z = .8;
  } else if (sk.key === 'blackhole') {
    const orb = core(new THREE.SphereGeometry(2.25, 20, 14), 0x16082e, .98); orb.scale.set(1.35, .78, .7);
    core(new THREE.SphereGeometry(.82, 14, 10), 0xb98cff).position.z = 1.15;
    for (let i = 0; i < 3; i++) { const ring = core(new THREE.TorusGeometry(3 + i * .75, .22, 7, 36), i % 2 ? 0xffffff : 0x7a3cff, .9); ring.rotation.set(i * .55, i * .35, i * .8); }
  } else if (sk.key === 'voidgrip') {
    core(new THREE.SphereGeometry(1.7, 16, 12), 0x2a1a4a, .94);
    for (let i = 0; i < 5; i++) { const claw = core(new THREE.ConeGeometry(.42, 3.4, 6), 0x9b6bff); const a = i / 5 * Math.PI * 2; claw.position.set(Math.cos(a) * 1.55, Math.sin(a) * 1.55, 1.25); claw.rotation.x = Math.PI / 2; }
  } else if (sk.key === 'kon') {
    const head = core(new THREE.ConeGeometry(2.25, 5.4, 10), 0xff5a4a, .94); head.rotation.x = Math.PI / 2;
    for (const sx of [-1, 1]) { const ear = core(new THREE.ConeGeometry(.62, 2.5, 6), 0xff2a3a); ear.position.set(sx * 1.25, 1.75, -1.2); ear.rotation.z = -sx * .35; }
    core(new THREE.SphereGeometry(.42, 10, 8), 0xffffff).position.set(-.72, .55, 1.55);
    core(new THREE.SphereGeometry(.42, 10, 8), 0xffffff).position.set(.72, .55, 1.55);
  } else if (sk.key === 'sinkhole') {
    const disc = core(new THREE.TorusGeometry(2.5, .62, 8, 32), 0xb06bff, .92);
    core(new THREE.SphereGeometry(1.45, 16, 12), 0x1a0d2e, .96);
  } else if (sk.key === 'bigslash') {
    for (let i = 0; i < 3; i++) { const arc = core(new THREE.TorusGeometry(3.1 + i * .65, .34 - i * .06, 7, 30, Math.PI * 1.3), i === 1 ? 0xffffff : 0xff2222); arc.rotation.z = i * 1.05; }
  } else if (sk.key === 'aptdrop') {
    core(new THREE.BoxGeometry(3.8, 6.2, 3.2), 0xe8ddc8, .97);
    core(new THREE.BoxGeometry(4.2, .8, 3.6), 0x8a4a3a, .97).position.y = 3.45;
    for (let y = -2; y <= 2; y++) for (let x = -1; x <= 1; x++) core(new THREE.BoxGeometry(.62, .72, .12), (x + y) % 2 ? 0xffd98a : 0x31465c, .98).position.set(x * 1.05, y * 1.15, 1.66);
  } else if (sk.key === 'tidal') {
    for (let i = 0; i < 3; i++) { const wave = core(new THREE.TorusGeometry(2.7 + i * .55, .48, 8, 30, Math.PI * 1.25), i % 2 ? 0xbff2ff : 0x1a9fff, .9); wave.rotation.z = i * .65; }
  } else if (sk.key === 'runebeam') {
    const crystal = core(new THREE.OctahedronGeometry(2.15, 0), 0xd6b8ff, .96); crystal.scale.z = 1.65;
    for (let i = 0; i < 2; i++) { const ring = core(new THREE.TorusGeometry(2.8 + i * .7, .2, 7, 36), i ? 0xffd27a : 0x8a5cff, .92); ring.rotation.x = i * .8; }
  } else if (sk.key === 'firewave') {
    for (let i = 0; i < 5; i++) { const f = core(new THREE.ConeGeometry(1.05, 5.2, 8), i % 2 ? 0xffd27a : 0xff5a2a, .9); f.rotation.x = Math.PI / 2; f.position.set((i - 2) * 1.05, Math.sin(i) * .55, 0); }
  } else if (sk.key === 'shadow') {
    core(new THREE.SphereGeometry(1.9,16,12),0x1a1030,.96);
    for(let i=0;i<3;i++){ const arc=core(new THREE.TorusGeometry(2.6+i*.6,.28,7,30,Math.PI*1.25),i===1?0xffffff:0x8a5cff); arc.rotation.z=i*1.05; }
  } else if (sk.key === 'terra') {
    for (let i = 0; i < 6; i++) { const rock = core(new THREE.TetrahedronGeometry(rand(1, 1.9)), i % 2 ? 0x8a6a3a : 0xffa04a, .96); rock.position.set(rand(-1.8, 1.8), rand(-1.4, 1.4), rand(-1.2, 1.2)); rock.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3)); }
  } else {
    core(new THREE.SphereGeometry(1.8, 16, 12), col, .94);
  }
  g.traverse((o) => { o.renderOrder = 32; });
  return g;
}
function launchSkillShot(sk, from, point, col, titan) {
  const group = buildSkillAsset(sk, col);
  group.position.copy(from); group.lookAt(point); scene.add(group);
  const dist = from.distanceTo(point);
  skillShots.push({ sk, col, titan, group, from: from.clone(), point: point.clone(), age: 0,
    dur: clamp(dist / 62, .36, .95), arc: ['meteor', 'aptdrop'].includes(sk.key) ? 18 : sk.n >= 5 ? 7 : 3.5, trail: 0 });
  S.cameraKick = Math.max(S.cameraKick, sk.n >= 5 ? .75 : .38);
  burst(from, col, 18, 7, .45, 1.25);
}
function updateSkillShots(dt) {
  for (let i = skillShots.length - 1; i >= 0; i--) {
    const sh = skillShots[i]; sh.age += dt;
    if (sh.titan && !sh.titan.dead) sh.point.copy(sh.titan.pos).add(V3(0, sh.titan.mesh.height * .72, 0));
    const k = clamp(sh.age / sh.dur, 0, 1), ease = 1 - Math.pow(1 - k, 2.2);
    const pos = sh.from.clone().lerp(sh.point, ease);
    pos.y += Math.sin(k * Math.PI) * sh.arc;
    sh.group.position.copy(pos);
    sh.group.lookAt(sh.point);
    sh.group.rotation.z += dt * (sh.sk.key === 'bigslash' ? 13 : 5);
    sh.group.scale.setScalar(.82 + k * .55);
    sh.trail -= dt;
    if (sh.trail <= 0) { sh.trail = .028; burst(pos, sh.col, 3, 2.2, .42, 1.25); }
    if (k >= 1) {
      scene.remove(sh.group); skillShots.splice(i, 1);
      impactSkill(sh.sk, sh.point.clone(), sh.col, sh.titan);
    }
  }
}

/* 거인 파괴: 몸이 조각나 흩어지고 증기가 솟는 연출 */
function shatterTitan(t) {
  const center = t.pos.clone().add(V3(0, t.mesh.height * .62, 0));
  const cols = [0xb97a5c, 0x8f5a44, 0xd9a37e, 0xff3333, 0xffffff];
  for (let i = 0; i < (isPad ? 20 : 30); i++) {
    const chunk = new THREE.Mesh(new THREE.TetrahedronGeometry(rand(1.1, 2.9)), fxMat(cols[i % cols.length], .96));
    chunk.position.copy(center).add(V3(rand(-3.4, 3.4), rand(-6, 7), rand(-3.4, 3.4)));
    addFx(chunk, rand(1.0, 1.55), 1.05, 0, V3(rand(-17, 17), rand(7, 23), rand(-17, 17)));
  }
  slashArcFx(center, 0xff2222, 8.5);
  burst(center, 0xffffff, 46, 9, 1.5, 2.6);   // 증기
  burst(center, 0xff3333, 30, 15, .8, 1.5);   // 붉은 파편 섬광
  S.shake = Math.max(S.shake, .9); vibrate([50, 40, 90]);
}

/* ---------- 입력: 조이스틱/카메라/버튼/키보드 ---------- */
const joyEl = $('joy'), knob = $('joyKnob');
let joyPointer = null;
function setJoy(e) {
  const r = joyEl.getBoundingClientRect();
  let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
  let y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
  const len = Math.hypot(x, y); if (len > 1) { x /= len; y /= len; }
  S.joy.x = x; S.joy.y = y;
  knob.style.transform = `translate(${x * 34}px,${y * 34}px)`;
}
joyEl.addEventListener('pointerdown', (e) => { joyPointer = e.pointerId; joyEl.setPointerCapture(e.pointerId); setJoy(e); e.preventDefault(); });
joyEl.addEventListener('pointermove', (e) => { if (e.pointerId === joyPointer) setJoy(e); });
const joyEnd = (e) => { if (e.pointerId !== joyPointer) return; joyPointer = null; S.joy.x = S.joy.y = 0; knob.style.transform = ''; };
joyEl.addEventListener('pointerup', joyEnd); joyEl.addEventListener('pointercancel', joyEnd);

let camPointer = null, camLast = null, camStart = null;
const titanAimRet = { x: 0, y: 0, tx: 0, ty: 0 };   // v77 오른손 스나이프 십자선
$('game').addEventListener('pointerdown', (e) => { camPointer = e.pointerId; camLast = { x: e.clientX, y: e.clientY }; camStart = { x: e.clientX, y: e.clientY, at: performance.now(), aim: e.clientX > innerWidth * .52 }; });
addEventListener('pointermove', (e) => {
  if (e.pointerId !== camPointer || !camLast) return;
  const dx = e.clientX - camLast.x, dy = e.clientY - camLast.y;
  if (camStart && camStart.aim) {   // v79 오른손 자유 시선전환, 하얀 점 중간 고정·영점 들어오면 빨강
    titanAimRet.tx = 0; titanAimRet.ty = 0;
    S.camYaw -= dx * .0068; S.camPitch = clamp(S.camPitch - dy * .0058, -1.28, 1.5);
  } else {
    S.camYaw -= dx * .006;
    S.camPitch = clamp(S.camPitch - dy * .0052, -1.28, 1.5);
  }
  camLast = { x: e.clientX, y: e.clientY };
});
addEventListener('pointerup', (e) => {
  if (e.pointerId !== camPointer) return;
  camPointer = null;
  if (camStart && performance.now() - camStart.at < 380 && Math.hypot(e.clientX - camStart.x, e.clientY - camStart.y) < 12) {
    const b = pickBuilding(e.clientX, e.clientY);
    if (b) tapBuilding(b);
  }
  camStart = null;
});
addEventListener('keydown', (e) => {
  S.keys[e.code] = true;
  if (e.repeat) return;   // 키 꾹 눌러도 스킬 한 번만
  if (e.code === 'KeyE' || e.code === 'KeyQ') toggleWire();
  if (e.code === 'KeyF' || e.code === 'KeyJ') slash();
  if (e.code === 'KeyX') dash(); // Shift=달리기
  if (e.code === 'KeyT' || e.code === 'KeyV' || e.code === 'ControlLeft') toggleSlow();
  if (e.code === 'Space') { S.gasHeld = true; e.preventDefault(); }
  if (/^Digit[0-9]$/.test(e.code)) { const n = Number(e.code.slice(5));
    if ((n === 1 || n === 2) && beginTitanCharge(n, 'key', e.code)) return;
    castSkill(n); }
  if (e.code === 'KeyR') castDomain();
  if (e.code === 'KeyC') S.gatherHeld = true;
});
addEventListener('keyup', (e) => { S.keys[e.code] = false; if (e.code === 'Space') S.gasHeld = false; if (e.code === 'KeyC') S.gatherHeld = false; if (titanChg && titanChg.src === 'key' && titanChg.pid === e.code) releaseTitanCharge('key'); });

function holdButton(id, down, up) {
  const el = $(id);
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('held'); down(); });
  const end = () => { el.classList.remove('held'); up && up(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('pointerleave', end);
}
$('wireBtn').addEventListener('click', toggleWire);
$('slashBtn').addEventListener('click', slash);
$('dashBtn').addEventListener('click', dash);
let jumpBufferUntil = 0;
function playerJump(){ if(!S.running||S.over) return; jumpBufferUntil = performance.now() + 220;
  const gy=groundHeight(S.pos);
  if(S.pos.y<=gy+1.25 && S.vel.y<=2.5 && !S.wire && !S.flyTarget){ jumpBufferUntil=0; S.pos.y=Math.max(S.pos.y,gy); S.vel.y=15.5; vibrate(18); burst(S.pos.clone().add(V3(0,.2,0)),0xffffff,12,3,.4,1.2);} }
$('jumpBtn')?.addEventListener('pointerdown', (e)=>{ e.preventDefault(); e.stopPropagation(); playerJump(); });   // v79 click이 씹혀도 바로 점프
holdButton('runBtn',()=>{S.runHeld=true;},()=>{S.runHeld=false;}); // v69 꾹 누르면 달리기
$('slowBtn')?.addEventListener('click', () => toggleSlow());
$('tapFlyBtn').addEventListener('click', () => setTapMode('fly'));
$('tapLinkBtn').addEventListener('click', () => setTapMode('link'));
holdButton('gatherBtn', () => { S.gatherHeld = true; }, () => { S.gatherHeld = false; });
$('domainBtn').addEventListener('click', castDomain);
/* 🔍 상단 줌 + 👁 1인칭 */
function setFp(on) {
  S.fp = !!on;
  const b = $('fpBtn');
  if (b) { b.textContent = S.fp ? '👁 1인칭' : '👁 3인칭'; b.classList.toggle('on', S.fp); }
  toast(S.fp ? '👁 1인칭 시점' : '👁 3인칭 시점');
}
function titanZoom(d) {
  if (S.fp && d > 0) { setFp(false); return; }
  S.camZoom = clamp(S.camZoom + d, .45, 1.9);
  if (S.camZoom <= .46 && d < 0) setFp(true);
}
$('zoomInBtn')?.addEventListener('click', () => titanZoom(-.22));
$('zoomOutBtn')?.addEventListener('click', () => titanZoom(.22));
$('fpBtn')?.addEventListener('click', () => setFp(!S.fp));
addEventListener('keydown', (e) => { if (e.code === 'KeyP' && !e.repeat) setFp(!S.fp); });
$('game').addEventListener('wheel', (e) => { titanZoom(Math.sign(e.deltaY) * .12); }, { passive: true });
const pinchPtrs = new Map(); let pinchD0 = 0;
$('game').addEventListener('pointerdown', (e) => { pinchPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pinchPtrs.size === 2) { const [a, b] = [...pinchPtrs.values()]; pinchD0 = Math.hypot(a.x - b.x, a.y - b.y); camPointer = null; } });
addEventListener('pointermove', (e) => {
  if (!pinchPtrs.has(e.pointerId)) return;
  pinchPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinchPtrs.size === 2 && pinchD0 > 0) {
    const [a, b] = [...pinchPtrs.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (d > 0) { S.camZoom = clamp(S.camZoom * pinchD0 / d, .45, 1.9); pinchD0 = d; }
  }
});
const pinchEnd = (e) => { pinchPtrs.delete(e.pointerId); if (pinchPtrs.size < 2) pinchD0 = 0; };
addEventListener('pointerup', pinchEnd); addEventListener('pointercancel', pinchEnd);

/* ---------- 입체기동 ---------- */
function facing() { return V3(-Math.sin(S.camYaw), 0, -Math.cos(S.camYaw)).normalize(); }
function aimDir() { const cp = Math.cos(S.camPitch); return V3(-Math.sin(S.camYaw) * cp, Math.sin(S.camPitch), -Math.cos(S.camYaw) * cp).normalize(); }
function findAnchor() {
  const f = facing();
  let best = null, bestScore = -1;
  const consider = (point, bonus = 0) => {
    const to = point.clone().sub(S.pos); const dist = to.length();
    if (dist < 9 || dist > 105) return;
    const dot = to.clone().normalize().dot(V3(f.x, .25, f.z).normalize());
    const score = dot * 2 - dist / 130 + bonus;
    if (dot > .18 && score > bestScore) { bestScore = score; best = point.clone(); }
  };
  for (const b of buildings) {
    if (b.destroyed) continue;
    consider(V3(b.x, b.top, b.z), b.tower ? .05 : 0);
    consider(V3(b.x, Math.min(b.top, S.pos.y + 18), b.z));
  }
  for (const t of titans) if (!t.dead) {
    const nape = new THREE.Vector3(); t.mesh.nape.getWorldPosition(nape);
    consider(nape, .65); // 거인 목덜미를 우선 조준
    consider(t.pos.clone().add(V3(0, t.mesh.height * .72, 0)), .3);
  }
  return best || S.pos.clone().addScaledVector(f, 58).add(V3(0, 24, 0));
}
function toggleWire() {
  if (!S.playing || S.over) return;
  if (S.wire) {
    // 🪢 로블록스 거인전 조작감 원리: 놓는 순간 접선 속도를 살리고 가스 한 번 터뜨려 날아가요(목덜미로 파고들기)
    if (!S.flyTarget && S.vel.length() > 9) {
      const fwd = V3(Math.sin(S.yaw), 0, Math.cos(S.yaw));
      S.vel.addScaledVector(fwd, 5.5); S.vel.y += 3.2;
      burst(S.pos.clone().add(V3(0, .8, 0)), 0xffffff, 9, 4, .4, 1.3); vibrate(22);
    }
    S.wire = null; wireLine.visible = anchorMark.visible = false; $('wireBtn').classList.remove('held'); return;
  }
  S.wire = findAnchor(); S.wireLen = Math.max(9, S.wire.distanceTo(S.pos) * .94); S.wireTension = 0;
  wireLine.visible = anchorMark.visible = true;
  anchorMark.position.copy(S.wire);
  $('wireBtn').classList.add('held');
  burst(S.wire, 0xffdd55, 7, 4, .35, .8);
  vibrate(18);
}

/* ---------- 건물 터치 비행 + 건물↔건물 하늘 레일 ----------
   참신안: 단순 와이어보다, 두 지붕을 잇는 빛나는 하늘 레일+증기 부스터 링을 타면
   방향을 잃지 않고 빠르게 이동하고, 중간 링을 지나면 가스가 차요. */
const railGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 33 }, () => V3()));
const railLine = new THREE.Line(railGeo, new THREE.LineBasicMaterial({ color: 0xffd34d, transparent: true, opacity: .95 }));
railLine.frustumCulled = false; railLine.visible = false; scene.add(railLine);
const selectMark = new THREE.Mesh(new THREE.TorusGeometry(3.2, .22, 8, 32), flat(0xffd34d));
selectMark.rotation.x = Math.PI / 2; selectMark.visible = false; scene.add(selectMark);
const railRings = [0, 1].map(() => {
  const r = new THREE.Mesh(new THREE.TorusGeometry(3.4, .28, 8, 28), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: .9 }));
  r.visible = false; scene.add(r); return r;
});
function buildingAnchor(b) { return V3(b.x, b.top + 2.5, b.z); }
function setTapMode(mode) {
  S.tapMode = mode; S.linkA = null; selectMark.visible = false;
  $('tapFlyBtn').classList.toggle('on', mode === 'fly');
  $('tapLinkBtn').classList.toggle('on', mode === 'link');
  toast(mode === 'fly' ? '🏠 건물 터치 = 그 건물로 날아가요' : '🪢 건물 두 개를 차례로 터치하면 하늘 레일이 생겨요', 2200);
}
function flyToBuilding(b, afterRail = false) {
  if (!b || b.destroyed) { toast('무너진 건물로는 날아갈 수 없어요'); return; }
  const anchor = buildingAnchor(b);
  S.flyTarget = { building: b, anchor, afterRail, startedAt: performance.now() };
  S.wire = anchor.clone(); S.wireLen = Math.max(9, anchor.distanceTo(S.pos) * .96); wireLine.visible = anchorMark.visible = true; anchorMark.position.copy(anchor);
  selectMark.position.copy(anchor); selectMark.visible = true;
  const dir = anchor.clone().sub(S.pos); const dist = dir.length();
  S.vel.addScaledVector(dir.normalize(), clamp(dist * .55, 18, 42)); S.vel.y += 7;
  burst(anchor, 0xffd34d, 16, 6, .6, 1.2); vibrate(25);
  toast(afterRail ? '하늘 레일 출발 건물로 이동 중…' : '🏠 선택한 건물로 날아갑니다');
}
function railPoint(rail, t) {
  const a = rail.a, b = rail.b;
  const mid = a.clone().lerp(b, .5); mid.y = Math.max(a.y, b.y) + 7 - Math.min(10, a.distanceTo(b) * .06);
  const p0 = a.clone().lerp(mid, t), p1 = mid.clone().lerp(b, t);
  return p0.lerp(p1, t);
}
function startRail(aBuilding, bBuilding) {
  if (!aBuilding || !bBuilding || aBuilding.destroyed || bBuilding.destroyed) { toast('무너진 건물은 하늘 레일로 이을 수 없어요'); return; }
  const a = buildingAnchor(aBuilding), b = buildingAnchor(bBuilding);
  S.rail = { aBuilding, bBuilding, a, b, t: 0, phase: 'toA', length: a.distanceTo(b), ringHit: [false, false] };
  const pos = railGeo.attributes.position.array;
  for (let i = 0; i < 33; i++) { const pt = railPoint(S.rail, i / 32); pos.set([pt.x, pt.y, pt.z], i * 3); }
  railGeo.attributes.position.needsUpdate = true; railLine.visible = true;
  railRings.forEach((r, i) => { r.position.copy(railPoint(S.rail, i ? .68 : .32)); r.lookAt(railPoint(S.rail, (i ? .68 : .32) + .03)); r.visible = true; });
  selectMark.position.copy(b); selectMark.visible = true;
  toast('🪢 하늘 레일 연결! 증기 링을 지나면 가스가 차요', 2400); vibrate([30, 30, 50]);
  flyToBuilding(aBuilding, true);
}
function cancelRail(keepVelocity = true) {
  if (!S.rail) return;
  if (keepVelocity && S.rail.phase === 'ride') {
    const ahead = railPoint(S.rail, Math.min(1, S.rail.t + .04));
    S.vel.copy(ahead.sub(S.pos).normalize().multiplyScalar(38)); S.vel.y += 4;
  }
  S.rail = null; railLine.visible = false; railRings.forEach((r) => { r.visible = false; });
}
function pickBuilding(clientX, clientY) {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1), camera);
  const hits = ray.intersectObjects(pickMeshes, false);
  if (!hits.length) return null;
  const hit = hits[0];
  if (hit.object.name === 'pick-tower') return buildings[buildings.length - 1];
  if (hit.instanceId != null && buildings[hit.instanceId] && !buildings[hit.instanceId].destroyed) return buildings[hit.instanceId];
  // 인스턴스 번호가 없을 때 가장 가까운 건물로 보정
  let best = null, bd = 1e9;
  for (const b of buildings) { if (b.destroyed) continue; const d = hit.point.distanceTo(buildingAnchor(b)); if (d < bd) { bd = d; best = b; } }
  return bd < 30 ? best : null;
}
function tapBuilding(b) {
  if (!S.playing || S.over || !b || b.destroyed) return;
  if (S.tapMode === 'fly') { cancelRail(false); flyToBuilding(b); return; }
  if (!S.linkA) {
    S.linkA = b; selectMark.position.copy(buildingAnchor(b)); selectMark.visible = true;
    burst(buildingAnchor(b), 0xffd34d, 18, 6, .6, 1.2);
    toast('첫 건물 선택 완료 · 도착할 건물을 터치하세요', 2200); vibrate(25); return;
  }
  if (S.linkA === b) { toast('다른 건물을 골라 주세요'); return; }
  const a = S.linkA; S.linkA = null; startRail(a, b);
}

/* ---------- 슬로우모션: 공중에서 버튼/키/음성 '슬로우' ----------
   세상(거인)은 0.26배, 플레이어는 0.72배로 느려져 조준할 시간이 생겨요.
   슬로우 중 마법은 가장 가까운 거인 목덜미를 자동 조준합니다. */
function isSlow() { return performance.now() < S.slowUntil; }
function toggleSlow(force) {
  if (!S.playing || S.over) return;
  const now = performance.now();
  if (isSlow() && force !== true) { S.slowUntil = 0; document.body.classList.remove('slowmo'); $('slowBtn')?.classList.remove('on'); toast('슬로우 해제'); return; }
  if (now < S.slowCdUntil) { toast('슬로우 충전 중…'); return; }
  S.slowUntil = now + 4200; S.slowCdUntil = now + 6500;
  document.body.classList.add('slowmo'); $('slowBtn')?.classList.add('on');
  const t = nearestTitan(150); S.lockTitan = t;
  toast(t ? '🐌 슬로우! 거인 자동 조준 — 지금 마법! (2타/크리티컬 파괴)' : '🐌 슬로우! 지금 마법 공격!', 2200);
  vibrate([25, 30, 25]);
  setTimeout(() => { if (!isSlow()) { document.body.classList.remove('slowmo'); $('slowBtn')?.classList.remove('on'); } }, 4300);
}
function nearestTitan(maxDist = 150) {
  let best = null, bd = maxDist;
  for (const t of titans) { if (t.dead) continue; const d = t.pos.distanceTo(S.pos); if (d < bd) { bd = d; best = t; } }
  return best;
}
function mangaOn() { try { return localStorage.getItem('farm-manga') !== 'off'; } catch (e) { return true; } }
function mangaWord(word, big = false) {
  if (!mangaOn()) return;
  let calm = 'normal'; try { calm = localStorage.getItem('mb-calm') || 'normal'; } catch (e) {}
  if (calm === 'quiet' && !big) return;   // 조용히: 큰 사건만
  const layer = $('damageLayer');
  const cap = calm === 'quiet' ? 1 : calm === 'flashy' ? 3 : 2;
  if (layer.querySelectorAll('.manga-word').length >= cap) return;
  const now = performance.now();
  if (now - (mangaWord._at || 0) < (calm === 'quiet' ? 900 : 340)) return;
  mangaWord._at = now;
  const el = document.createElement('div');
  el.className = 'manga-word' + (Math.random() < .5 ? ' inv' : ''); el.textContent = word;
  el.style.left = rand(24, 56) + '%'; el.style.top = rand(16, 38) + '%';
  el.style.transform = `rotate(${rand(-8, 8)}deg)`;
  layer.appendChild(el); setTimeout(() => el.remove(), 820);
}
function speedLines(on = true) {
  document.body.classList.toggle('speedlines', on);
  if (on) { clearTimeout(speedLines._t); speedLines._t = setTimeout(() => document.body.classList.remove('speedlines'), 650); }
}
function escapeGrab(kind) {
  if (!S.grabbed) return false;
  const t = S.grabbed.t; S.grabbed = null; t.stunUntil = performance.now() + 2400; t.mode = 'walk';
  const away = S.pos.clone().sub(t.pos).setY(0).normalize(); S.vel.copy(away).multiplyScalar(32); S.vel.y = 16;
  S.slowUntil = 0; document.body.classList.remove('slowmo');
  toast(kind === 'slash' ? '🗡️ 손가락을 베어 빠져나왔어요! 거인이 움찔해요' : '💨 대쉬로 손아귀에서 빠져나왔어요!', 2200);
  burst(S.pos.clone(), 0xffd34d, 26, 10, .7, 1.5); vibrate([40,30,60]); return true;
}
function dash() {
  if (escapeGrab('dash')) return;
  if (titanChg) cancelTitanCharge();   // 대쉬하면 차징 취소
  if (!S.playing || S.over) return;
  cancelRail(true); S.flyTarget = null;
  const f = aimDir(); // 보는 방향으로 먼 거리 대시(하늘 쪽도 가능)
  S.vel.copy(f).multiplyScalar(52); S.vel.y += 3; S.dashUntil = performance.now() + 760;
  S.cameraKick = Math.max(S.cameraKick, .8);
  speedLines(true); mangaWord('푸슝 !');
  burst(S.pos.clone().add(V3(0, 1, 0)), 0xffffff, 26, 9, .55, 1.5);
  burst(S.pos.clone().addScaledVector(f, -3).add(V3(0, 1.2, 0)), 0x9fe8ff, 18, 6, .6, 1.8);
  vibrate(35);
}
function slash() {
  if (!S.playing || S.over) return;
  if (escapeGrab('slash')) return;
  const now = performance.now();
  if (now - S.slashAt < 330) return;
  S.slashAt = now;
  $('slashFlash').classList.remove('on'); void $('slashFlash').offsetWidth; $('slashFlash').classList.add('on'); mangaWord('서걱!');
  playerMesh.blades.forEach((arm, i) => { arm.rotation.x = i ? -2.4 : 2.4; });
  setTimeout(() => playerMesh.blades.forEach((arm) => { arm.rotation.x = 0; }), 180);
  if (S.blade <= 0) { toast('칼날이 다 닳았어요 · 지붕에서 잠시 쉬면 교체돼요'); return; }
  S.blade = Math.max(0, S.blade - 4);

  let best = null, bestDist = 1e9, crit = false;
  for (const t of titans) {
    if (t.dead) continue;
    const nape = new THREE.Vector3(); t.mesh.nape.getWorldPosition(nape);
    const nd = nape.distanceTo(S.pos.clone().add(V3(0, 1.4, 0)));
    const bodyDist = t.pos.clone().add(V3(0, t.mesh.height * .62, 0)).distanceTo(S.pos);
    if (nd < 8.5 * t.mesh.scale && nd < bestDist) { best = t; bestDist = nd; crit = true; }
    else if (!crit && bodyDist < 10 * t.mesh.scale && bodyDist < bestDist) { best = t; bestDist = bodyDist; crit = false; }
  }
  const hitPos = S.pos.clone().addScaledVector(facing(), 3).add(V3(0, 1.5, 0));
  if (!best) {
    // 멀리서도 마법 참격이 날아가 베어요 (8번 베기와 같은 연출)
    const t = nearestTitan(130);
    const point = t ? t.pos.clone().add(V3(0, t.mesh.height * .78, 0)) : S.pos.clone().addScaledVector(facing(), 42).add(V3(0, 6, 0));
    const from = S.pos.clone().add(V3(0, 2.2, 0)).addScaledVector(facing(), 3);
    vfxShots.push(vfx.slashWave(from, point.clone().sub(from).normalize(), { ...SKILL_BY_KEY.bigslash, col: 0xff3333, glow: 0xff6666, speed: 68, size: 2.4, range: Math.max(20, from.distanceTo(point)) }, () => {}));
    slashArcFx(point, 0xff2222, 7);
    Sfx.skill && Sfx.skill('slash');
    if (t) hurtTitan(t, 46, point, false);
    damageBuildings(point, 9, .5, '마법 베기');
    toast(t ? '🗡️ 마법 참격이 날아가 벴어요!' : '🗡️ 마법 참격!', 1000);
    return;
  }
  const speedBonus = clamp(S.vel.length() * 1.15, 0, 55);
  const dmg = Math.round(crit ? 115 + speedBonus : 24 + speedBonus * .35);
  best.hitCount = (best.hitCount || 0) + 1;
  { const away = best.pos.clone().sub(S.pos).setY(0).normalize();
    best.phys = { t: 0, dur: .9, dx: away.x, dz: away.z, kp: clamp(dmg / 80, .3, 1.3) };
    best.pos.addScaledVector(away, 1.3 * best.mesh.scale * clamp(dmg / 70, .3, 1.2));
  }
  best.hp -= dmg; showTitanHp(best);
  if (crit) best.hp = 0; // 목덜미 크리티컬 = 바로 파괴
  const nape = new THREE.Vector3(); best.mesh.nape.getWorldPosition(nape);
  burst(crit ? nape : hitPos, crit ? 0xff2222 : 0xff8866, crit ? 34 : 18, crit ? 13 : 8, .8, crit ? 1.5 : 1);
  damageText((crit ? '목덜미! ' : '') + dmg, crit);
  S.shake = Math.max(S.shake, crit ? .55 : .25);
  vibrate(crit ? [35, 30, 70] : 35);
  if (best.hp <= 0) killTitan(best);
  else if (crit) toast('깊게 벴어요! 한 번 더 목덜미를 노리세요');
}
function killTitan(t) {
  if (t.dead) return;
  polishRecord('titanKills', 1); polishRecord('kills', 1);
  t.dead = true; t.deathAt = performance.now(); S.kills++;
  burst(t.pos.clone().add(V3(0, t.mesh.height * .8, 0)), 0xffffff, 42, 10, 1.25, 2.0);
  burst(t.pos.clone().add(V3(0, t.mesh.height * .8, 0)), 0xff3333, 24, 12, .8, 1.3);
  shatterTitan(t);
  t.mesh.root.visible = false;
  mangaWord('쿠와아 !', true); toast('💥 거인 파괴! 증기가 피어오릅니다');
  parent.postMessage({ type: 'hs-reward', gems: 1 }, '*');
  updateHud();
}

/* ---------- 원래 스킬 동기화: battle/skills.js 정의를 그대로 사용 ---------- */
const SKILL_KI = { barrier: 10, fire: 5, frost: 8, meteor: 12, blackhole: 20, voidgrip: 18, kon: 35, sinkhole: 20, bigslash: 20, aptdrop: 25, tidal: 25, runebeam: 20, firewave: 20, terra: 25, shadow: 12 };
const SKILL_COL = { barrier: 0x57b6ff, fire: 0xff7a2a, frost: 0x7fd0ff, meteor: 0xffb04a, blackhole: 0x7a3cff, voidgrip: 0x9b6bff, kon: 0xff2a3a, sinkhole: 0xb06bff, bigslash: 0xff3333, aptdrop: 0xff8a3a, tidal: 0x1a9fff, runebeam: 0x8a5cff, firewave: 0xff5a2a, terra: 0xffa04a, shadow: 0x8a5cff, domain: 0xff2a4a };
const skillButtons = new Map();
/* 🔥❄️ 차징 (거인방어) — battle/skills.js chargeScale 공통. 꾹 누르면 구체 성장, 떼면 발사. */
let titanChg = null;
function titanChargeGauge() {
  let el = $('titanChargeGauge');
  if (!el) { el = document.createElement('div'); el.id = 'titanChargeGauge';
    el.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 104px);transform:translateX(-50%);z-index:65;min-width:200px;max-width:74vw;padding:6px 12px;border-radius:15px;background:rgba(18,24,40,.66);border:1.5px solid rgba(255,255,255,.45);color:#fff8ea;text-align:center;pointer-events:none;display:none;font-weight:900;font-size:13px';
    el.innerHTML = '<b></b><div style="height:10px;border-radius:6px;background:rgba(255,255,255,.18);overflow:hidden;margin-top:5px"><i style="display:block;height:100%;transform-origin:left;transform:scaleX(0);background:linear-gradient(90deg,#ffd27a,#ff8a3a,#fff3b0)"></i></div>';
    document.body.appendChild(el); }
  return el;
}
function beginTitanCharge(n, src, pid, ev) {
  const sk = TEN_SKILLS.find((x) => x.n === n);
  if (!sk || !isChargeKey(sk.key) || !S.playing || S.over) return false;
  if ((S.skillCd[sk.key] || 0) > performance.now()) { toast(`${skillNameLabel(sk)} · 쿨타임 중`); return false; }
  if (!canPaySkillKi(SKILL_KI[sk.key] ?? 50)) { toast(`기가 부족해요 · ${sk.kr}`); return false; }
  titanChg = { n, src, pid, t0: performance.now(), key: sk.key, x0: ev ? ev.clientX : 0, y0: ev ? ev.clientY : 0, dx: 0, dy: 0, aimOn: false };
  titanChargeGauge().style.display = 'block';
  return true;
}
let titanAimMark = null;
function titanChargeAim() {
  if (!titanChg || !titanChg.aimOn) return null;
  const { point } = skillTargetPoint();
  const f = facing(), rx = -f.z, rz = f.x;   // 화면 오른쪽
  const baseDist = Math.hypot(point.x - S.pos.x, point.z - S.pos.z) || 42;
  const lat = clamp(titanChg.dx / 118, -1.4, 1.4) * (6 + baseDist * .42);
  const fwdOff = clamp(-titanChg.dy / 118, -1.4, 1.4) * 55;   // 위로 밀면 멀리, 아래로 당기면 가까이
  let x = point.x + rx * lat + f.x * fwdOff, z = point.z + rz * lat + f.z * fwdOff;
  const dd = Math.hypot(x - S.pos.x, z - S.pos.z);
  if (dd > 95) { x = S.pos.x + (x - S.pos.x) / dd * 95; z = S.pos.z + (z - S.pos.z) / dd * 95; }
  const p = V3(x, Math.max(1, point.y), z);
  return { point: p, dist: Math.round(Math.hypot(x - S.pos.x, z - S.pos.z)) };
}
function cancelTitanCharge() { titanChg = null; const el = $('titanChargeGauge'); if (el) el.style.display = 'none'; if (titanAimMark) titanAimMark.visible = false; vfx.charge(0, null); }
function releaseTitanCharge(src, cancel) {
  const c = titanChg; if (!c || c.src !== src) return false;
  const held = (performance.now() - c.t0) / 1000, lv = clamp(held / 1.2, 0, 1);
  const aim = (!cancel && c.aimOn) ? titanChargeAim() : null;
  cancelTitanCharge();
  if (cancel) return true;
  return castSkill(c.n, held < .2 ? 0 : lv, aim ? aim.point : null);
}
function stepTitanCharge(dt) {
  if (!titanChg) return;
  if (!S.playing || S.over) { cancelTitanCharge(); return; }
  const sk = TEN_SKILLS.find((x) => x.n === titanChg.n);
  const lv = clamp((performance.now() - titanChg.t0) / 1200, 0, 1), sc = chargeScale(lv);
  const aim = titanChargeAim();
  const { point } = aim ? { point: aim.point } : skillTargetPoint();
  if (aim) {
    if (!titanAimMark) { titanAimMark = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.1, 36), new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); titanAimMark.rotation.x = -Math.PI / 2; scene.add(titanAimMark); }
    titanAimMark.visible = true; titanAimMark.position.set(point.x, Math.max(.12, groundHeight(point) + .12), point.z);
    titanAimMark.material.color.setHex(SKILL_COL[titanChg.key]);
    titanAimMark.scale.setScalar(1 + .12 * Math.sin(performance.now() / 140));
  } else if (titanAimMark) titanAimMark.visible = false;
  vfx.charge(dt, { on: true, key: titanChg.key, fp: S.fp ? 1 : 0, from: S.pos.clone(), to: point, level: lv,
    col: SKILL_COL[titanChg.key], radius: Math.max(3, (SKILL_BY_KEY[titanChg.key].splash || 3) * sc.splash) });
  const el = titanChargeGauge();
  el.querySelector('b').textContent = `${sk.em} ${sk.kr} ${sc.stage >= 3 ? '풀차징!' : sc.stage ? sc.stage + '단 ' : ''}${sc.stage >= 3 ? '' : Math.round(lv * 100) + '%'}${aim ? ' · 🎯' + aim.dist + 'm' : ' · 드래그 조준'} · 떼면 발사`;
  el.querySelector('i').style.transform = `scaleX(${lv.toFixed(3)})`;
}
function buildSkillDock() {
  const dock = $('skillDock');
  for (const sk of TEN_SKILLS) {
    const b = document.createElement('button');
    b.innerHTML = `${sk.em}<small>${sk.key === 'barrier' ? '결계' : sk.n + ' ' + (sk.krShort || sk.kr)}</small>`;
    b.title = `${skillNameLabel(sk)} · 기 ${SKILL_KI[sk.key]} · 쿨 ${sk.cd}초`;
    if (isChargeKey(sk.key)) {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (beginTitanCharge(sk.n, 'button', e.pointerId, e)) { try { b.setPointerCapture(e.pointerId); } catch (_) {} } });
      b.addEventListener('pointermove', (e) => { if (titanChg && titanChg.src === 'button' && titanChg.pid === e.pointerId) { titanChg.dx = e.clientX - titanChg.x0; titanChg.dy = e.clientY - titanChg.y0; if (Math.hypot(titanChg.dx, titanChg.dy) > 10) titanChg.aimOn = true; } });
      b.addEventListener('pointerup', (e) => { if (titanChg && titanChg.src === 'button' && titanChg.pid === e.pointerId) { titanChg.dx = e.clientX - titanChg.x0; titanChg.dy = e.clientY - titanChg.y0; releaseTitanCharge('button'); } });
      b.addEventListener('pointercancel', (e) => { if (titanChg && titanChg.src === 'button' && titanChg.pid === e.pointerId) releaseTitanCharge('button', true); });
    } else b.addEventListener('click', () => castSkill(sk.n));
    dock.appendChild(b); skillButtons.set(sk.key, b);
  }
}
buildSkillDock();
function skillTargetPoint() {
  if (isSlow()) { // 슬로우 중 자동 조준: 방향 상관없이 가장 가까운 거인 목덜미
    const t = (S.lockTitan && !S.lockTitan.dead) ? S.lockTitan : nearestTitan(160);
    if (t) { const point = t.pos.clone().add(V3(0, t.mesh.height * .72, 0)); return { titan: t, point, dist: point.distanceTo(S.pos), locked: true }; } // 몸통 자동 조준(목덜미 크리티컬은 베기/정밀 스킬로)
  }
  const f = aimDir(); // 날아다니면서도 시선이 닿는 거인을 조준(위/아래 포함)
  let best = null, bestScore = -1;
  for (const t of titans) {
    if (t.dead) continue;
    const nape = new THREE.Vector3(); t.mesh.nape.getWorldPosition(nape);
    const body = t.pos.clone().add(V3(0, t.mesh.height * .66, 0));
    for (const cand of [nape, body]) {
      const to = cand.clone().sub(S.pos), dist = to.length();
      if (dist > 185) continue;
      const dot = to.normalize().dot(f);
      // v77 십자선(화면 좌표)에 가까운 목덜미·몸통을 우선, 닿으면 빨간 잠금
      const _v = cand.clone().project(camera);
      const _dPx = _v.z > 1 ? 9 : Math.hypot((_v.x - titanAimRet.x) * innerWidth * .5, (-_v.y - titanAimRet.y) * innerHeight * .5) / Math.max(240, Math.min(innerWidth, innerHeight));
      const _ret = clamp(1 - _dPx / .42, 0, 1);
      const score = dot * 1.6 + _ret * 1.8 - dist / 160 + (cand === nape ? .12 : 0);
      if (dot > .28 && score > bestScore) { bestScore = score; best = { titan: t, point: cand.clone(), dist, locked: dot > .82 || _ret > .82 }; }
    }
  }
  if (best) { S.lockTitan = best.titan; return best; }
  const near = nearestTitan(70); // 시야 밖이어도 가까우면 몸통을 노려요
  if (near) return { titan: near, point: near.pos.clone().add(V3(0, near.mesh.height * .66, 0)), dist: near.pos.distanceTo(S.pos) };
  return { titan: null, point: S.pos.clone().addScaledVector(f, 42), dist: 42 };
}
function showTitanHp(t) {
  if (!t?.mesh?.hpBar) return;
  t.hpBarUntil = performance.now() + 4200;
  t.mesh.hpBar.visible = true;
  const ratio = clamp(t.hp / t.maxHp, 0, 1);
  t.mesh.hpFill.scale.x = Math.max(.001, ratio);
  t.mesh.hpFill.position.x = -(1 - ratio) * 2.9 * t.mesh.scale;
  t.mesh.hpFill.material.color.setHSL(ratio * .33, .92, .52);
}
let titanHitstop = 0;
function hurtTitan(t, dmg, point, crit = false) {
  if (dmg >= 26) impactFrame(crit ? 1.1 : 0.75);
  titanHitstop = Math.max(titanHitstop, crit ? 0.09 : 0.045);   // ① 히트스톱
  polishRecord('titanKills', 0);
  if (!t || t.dead) return;
  t.hitCount = (t.hitCount || 0) + 1; t.lineHitAt = performance.now();   // ✏️ 피격 선 흔들림
  { const away = t.pos.clone().sub(S.pos).setY(0).normalize();   // 거인은 무게 커서 조금만 밀리고 비틀거려요
    t.phys = { t: 0, dur: .9, dx: away.x, dz: away.z, kp: clamp(dmg / 70, .25, 1.2) };
    t.pos.addScaledVector(away, 1.1 * t.mesh.scale * clamp(dmg / 60, .3, 1.2));
    if (titanCalm() !== 'quiet') burst(t.pos.clone().add(V3(0, .4, 0)), 0xd8cbb2, 8, 7, .6, 1.8);
  }
  t.hp -= dmg;
  showTitanHp(t);
  if (crit || t.hitCount >= 2) { // 크리티컬 또는 스킬 2번 맞으면 바로 부서짐
    mangaWord(crit ? '빠지직 !' : '쾅 !', crit);
    damageText(crit ? '💥 크리티컬 파괴!' : '💥 2타 파괴!', true);
    t.hp = 0; killTitan(t); return;
  }
  damageText(`거인 ${t.hitCount}/2타`, false);
  burst(point, crit ? 0xff2222 : 0xffffff, crit ? 30 : 16, crit ? 12 : 8, .75, crit ? 1.4 : 1);
  burst(point.clone().add(V3(0, 2, 0)), 0xffffff, 12, 3.5, 1.1, 2.2); // 증기
  damageText(String(Math.round(dmg)), crit);
  if (t.hp <= 0) killTitan(t);
}
const _titanCastGuard = {};
function armKiCombo(showToast = true) {
  if (S.ki < 99.5 || S.kiCombo > 0) return false;
  S.kiCombo = 3;
  if (showToast) toast('⚡ 기 풀충전! 스킬 연속 3회 가능 · 영역전개도 열렸어요', 2200);
  updateHud(); return true;
}
function canPaySkillKi(cost) { armKiCombo(); return S.kiCombo > 0 || S.ki >= cost; }
function paySkillKi(cost) {
  armKiCombo(false);
  if (S.kiCombo > 0) {
    S.kiCombo--; S.ki = S.kiCombo * 100 / 3;
    if (S.kiCombo > 0) toast(`⚡ 풀충전 연속 스킬 ${S.kiCombo}회 남았어요`, 1100);
  } else S.ki -= cost;
}
function impactSkill(sk, point, col, titan, chargeLv = 0) {
  const def = SKILL_BY_KEY[sk.key] || {};
  const chSc = isChargeKey(sk.key) ? chargeScale(chargeLv) : null;
  const radius = Math.max(7, (def.splash || 5) * 1.55 * (chSc ? chSc.splash : 1));
  // 마법대결 착탄 연출 그대로 (차징할수록 크게)
  if (sk.key === 'fire') vfx.fireBurst(point, 1.6 * (chSc ? 0.75 + 0.85 * chSc.level : 1));
  else if (sk.key === 'frost') vfx.frostBurst(point, Math.max(6, radius * .8));
  else if (!['voidgrip','kon','sinkhole','bigslash','aptdrop','tidal','runebeam','firewave','terra','blackhole'].includes(sk.key)) {
    vfx.explosion(point, col, 1.5); vfx.burst(point, col, 30, 1.2); vfx.ring(point.clone().setY(Math.max(.12, point.y - 6)), col, radius * 1.2, .55);
  }
  const baseDmg = (def.dmg || 30) * (chSc ? chSc.dmg : 1);
  if (['meteor', 'aptdrop', 'runebeam'].includes(sk.key)) {
    for (let i = 0; i < 5; i++) burst(point.clone().add(V3(rand(-2, 2), 14 - i * 3, rand(-2, 2))), col, 10, 5, .55, 1.5);
  } else if (['tidal', 'firewave', 'terra'].includes(sk.key)) {
    const f = facing();
    for (let i = 0; i < 6; i++) burst(S.pos.clone().addScaledVector(f, 5 + i * 5).add(V3(0, 1.5, 0)), col, 12, 7, .7, 1.7);
  } else if (sk.key === 'bigslash') {
    $('slashFlash').classList.remove('on'); void $('slashFlash').offsetWidth; $('slashFlash').classList.add('on');
    burst(point, 0xff2222, 42, 16, .65, 1.5);
  } else if (sk.key === 'blackhole') {
    // 특이점이 거인과 건물 파편을 중심으로 끌어당긴 뒤 터뜨려요.
    for (const t of titans) {
      if (t.dead) continue;
      const d = t.pos.distanceTo(point);
      if (d < radius + 24) t.pos.lerp(point.clone().setY(0), clamp(.34 - d / 180, .08, .3));
    }
    for (let i = 0; i < 7; i++) burst(point.clone().add(V3(rand(-9, 9), rand(-2, 9), rand(-9, 9))), i % 2 ? 0xb98cff : 0xffffff, 14, 5, .95, 1.8);
  } else if (['sinkhole', 'voidgrip', 'kon'].includes(sk.key)) {
    for (let i = 0; i < 4; i++) burst(point.clone().add(V3(rand(-5, 5), rand(-2, 5), rand(-5, 5))), col, 14, 4, .9, 1.8);
  } else {
    burst(point, col, 38, 13, .8, 1.45);
    burst(point.clone().add(V3(0, 2, 0)), 0xffffff, 18, 7, .55, 1.2);
  }

  // 건물: 큰 공격 두 번이면 붕괴. 블랙홀은 파편까지 특이점으로 빨려 들어가요.
  const buildingHits = baseDmg >= 42 ? (chSc && chSc.level >= .85 ? 2 : 1) : baseDmg >= 35 ? .5 : 0;   // 풀차징은 건물 한 방 붕괴급
  damageBuildings(point, (def.splash || 5) * 1.35 + 4, buildingHits, `${sk.n}번 ${sk.kr}`,
    sk.key === 'blackhole' ? point.clone().add(V3(0, 7, 0)) : null);

  let hit = 0;
  for (const t of [...titans]) {
    if (t.dead) continue;
    const nape = new THREE.Vector3(); t.mesh.nape.getWorldPosition(nape);
    const d = Math.min(nape.distanceTo(point), t.pos.clone().add(V3(0, t.mesh.height * .62, 0)).distanceTo(point));
    if (d <= radius + 7 * t.mesh.scale) {
      const crit = nape.distanceTo(point) < 4.2 * t.mesh.scale;
      hurtTitan(t, baseDmg * (crit ? 1.45 : 1), crit ? nape : point, crit);
      if (sk.key === 'voidgrip') t.pos.lerp(point.clone().setY(0), .16);
      if (sk.key === 'frost') t.speed = Math.max(.45, t.speed * (0.72 - 0.3 * (chSc ? chSc.level : 0)));   // 차징 얼음은 더 오래 느려져요
      hit++;
    }
  }
  if (!hit && titan && !titan.dead) hurtTitan(titan, baseDmg * .55, point, false);
  S.shake = Math.max(S.shake, sk.n >= 5 ? .72 : .36);
  S.cameraKick = Math.max(S.cameraKick, sk.n >= 5 ? .9 : .45);
  vibrate(sk.n >= 5 ? [35, 25, 60] : 30);
  updateHud();
}
/* 🥊 피격·막기·반동 물리 (전 모드 공통 규칙, 거인은 무거워 덜 밀리고 비틀거려요) */
function titanCalm() { try { return localStorage.getItem('mb-calm') || 'normal'; } catch (e) { return 'normal'; } }
function playerBlockPush(dmg, srcPos) {
  const kp = clamp(dmg / 30, .25, 1.3);
  const dir = S.pos.clone().sub(srcPos).setY(0); if (dir.lengthSq() < .01) dir.copy(facing()).multiplyScalar(-1); dir.normalize();
  S.block = { t: 0, dur: .5 + .8 * kp, vx: dir.x * (7 + 13 * kp), vz: dir.z * (7 + 13 * kp), dx: dir.x, dz: dir.z, kp };
  S.phys = { tier: 1, t: 0, dur: S.block.dur, dx: dir.x, dz: dir.z, down: 0, block: true };
  burst(S.pos.clone().add(V3(0, .3, 0)), 0x9fe4ff, 10, 5, .5, 1.3);
}
function playerRecoil(strength) {
  if (strength < .55) return;
  const k = clamp((strength - .55) / .9, 0, 1), f = facing();
  S.vel.addScaledVector(f, -(5 + 10 * k)); S.recoilT = .55 + .3 * k;
  S.phys = S.phys && S.phys.t < S.phys.dur ? S.phys : { tier: 1, t: 0, dur: .55, dx: -f.x, dz: -f.z, down: 0, recoil: true };
  if (titanCalm() !== 'quiet') { burst(S.pos.clone().add(V3(0, .25, 0)), 0xe8dcc4, Math.round(5 + 8 * k), 6, .55, 1.4); vfx.ring(S.pos.clone().setY(Math.max(.1, S.pos.y)), 0xe8dcc4, 4 + 4 * k, .45); }
}
function castSkill(n, chargeLv = null, aimPoint = null) { if(n===18 && !((JSON.parse(localStorage.getItem('pot-story-v1')||'{}').unlocked||[]).includes('shadow'))){ toast('🔒 18번 그림자 이동 — 스토리 1장 보스를 깨야만 얻을 수 있어요'); return false; } polishRecord('skills', 1); if (n === 0) polishRecord('blocks', 1);
  if (!S.playing || S.over) return false;
  const _now = performance.now();
  if (_now - (_titanCastGuard[n] || 0) < 750) return false;   // 버튼+음성+키 동시 입력도 한 번만
  _titanCastGuard[n] = _now;
  const sk = TEN_SKILLS.find((x) => x.n === n);
  if (!sk) return false;
  const def = SKILL_BY_KEY[sk.key] || {};
  const now = performance.now();
  if ((S.skillCd[sk.key] || 0) > now) { toast(`${skillNameLabel(sk)} · ${Math.ceil((S.skillCd[sk.key] - now) / 1000)}초 뒤`); return false; }
  const ki = SKILL_KI[sk.key] ?? def.ki ?? 50;
  if (!canPaySkillKi(ki)) { toast(`기가 부족해요 · ${sk.kr} 기 ${ki} 필요 (지금 ${Math.floor(S.ki)}) — ⚡ 기 모으기`); return false; }
  paySkillKi(ki); S.skillCd[sk.key] = now + sk.cd * 1000; weave.burst(sk.key);   // 🧶 손이 밀어내듯 발사
  if (playerMesh.line && playerMesh.line.userData.motion) { playerMesh.line.userData.motion.castKey = sk.key; playerMesh.line.userData.motion.castAt = performance.now() * .001; }
  const col = SKILL_COL[sk.key] || def.glow || 0xffffff;
  const from = S.pos.clone().add(V3(0, 2.2, 0)).addScaledVector(facing(), 3.4);
  // 마법대결 cleanFx 마법진 + castRing 그대로
  const CLEAN_MODE = { barrier: 4, fire: 0, frost: 1, meteor: 0, blackhole: 2, voidgrip: 3, kon: 3, sinkhole: 2, bigslash: 3, aptdrop: 0, tidal: 2, runebeam: 2, firewave: 0, terra: 3 };
  toast(`${sk.em} ${skillNameLabel(sk)}${isChargeKey(sk.key) && chargeLv >= .999 ? ' 풀차징!' : ''}`, 1200); vibrate(35);
  const _tgt = skillTargetPoint(); const titan = _tgt.titan; const point = aimPoint ? aimPoint.clone() : _tgt.point;   // 🎯 드래그 조준 착탄 지점
  const ground = point.clone(); ground.y = Math.max(0, groundHeight(point));
  vfx.cleanFx(ground, col, CLEAN_MODE[sk.key] ?? 0, ['kon','aptdrop','tidal','runebeam','firewave','terra'].includes(sk.key) ? 2.6 : ['voidgrip','bigslash'].includes(sk.key) ? 2.1 : 1.6, sk.key);
  vfx.castRing(S.pos.clone().setY(Math.max(.06, S.pos.y)), col);
  vfx.ring(S.pos.clone().setY(Math.max(.08, S.pos.y)), col, 3.4, .55); vfx.ring(point.clone().setY(Math.max(.1, point.y)), col, 4.2, .5); vfx.burst(point.clone().add(V3(0,1,0)), col, 14, .7);   // v79 하늘 밀도 동기화
  const cl = chargeLv === null ? (isChargeKey(sk.key) ? .3 : 0) : chargeLv;
  const hit = (pt = point, power = 1) => impactSkill(sk, pt.clone ? pt.clone() : point.clone(), col, titan, cl);
  const R = Math.max(6, (def.splash || 6) * 1.15);
  if (sk.key === 'barrier') {
    S.barrierUntil = now + 3500;
    vfx.cleanFx(S.pos.clone().setY(Math.max(0, S.pos.y)), 0x57b6ff, 4, 2.4);
    vfx.castRing(S.pos.clone(), 0x9fe4ff); vfx.ring(S.pos.clone(), 0xffd27a, 5, .6);
    vfx.burst(S.pos.clone().add(V3(0, 1.1, 0)), 0x9fe4ff, 22, .9);
    const dome = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.SphereGeometry(3.1, 20, 14), fxMat(col, .2)); dome.add(shell);
    const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(3.22, 1), new THREE.MeshBasicMaterial({ color: 0xbfeaff, wireframe: true, transparent: true, opacity: .72, depthWrite: false, depthTest: false })); dome.add(wire);
    dome.position.copy(S.pos).add(V3(0, 1.7, 0)); addFx(dome, 3.5, 1.06, 1.4, null, true);
    Sfx.ward && Sfx.ward(true);
    toast('🛡️ 결계 · 3.5초 무적', 1600); updateHud(); return true;
  }
  // ── 마법대결 스킬 연출 그대로 (battle/vfx.js) ──
  if (sk.key === 'fire' || sk.key === 'frost') {
    Sfx.cast && Sfx.cast(sk.key);
    const chSc2 = chargeScale(cl);
    const scaled = { ...def, charge: cl, size: def.size * 2.6 * chSc2.size, speed: 72 * chSc2.speed, splash: def.splash * chSc2.splash };
    vfxShots.push(vfx.projectile(scaled, from, point.clone(), (pt) => hit(pt)));
  } else if (sk.key === 'meteor') {
    Sfx.cast && Sfx.cast('meteor');
    vfxShots.push(vfx.meteor({ ...def, size: def.size * 2.4, splash: R }, ground.clone(), (pt) => hit(point.clone())));
  } else if (sk.key === 'blackhole') {
    Sfx.cast && Sfx.cast('blackhole');
    const center = point.clone().add(V3(0, 4, 0));
    const hole = vfx.blackhole(center, { ...def, size: def.size * 2.2, splash: R }, def.hold || 2.4,
      (dt, k) => { for (const t of titans) { if (!t.dead && t.pos.distanceTo(center) < R + 26) t.pos.lerp(center.clone().setY(0), clamp(dt * .55, 0, .06)); } },
      () => hit(center.clone()));
    if (hole) vfxShots.push(hole);
  } else if (sk.key === 'voidgrip') {
    Sfx.skill && Sfx.skill('portal');
    vfx.voidGrip(point.clone(), R * .8, { onGrip: (power) => { if (power >= 1) { Sfx.skill && Sfx.skill('grip'); hit(point.clone()); } } });
  } else if (sk.key === 'kon') {
    Sfx.skill && Sfx.skill('kon');
    vfx.konFox(ground.clone(), R, { onBite: () => hit(point.clone()), onBlast: () => { damageBuildings(point, R + 6, 1, '콘 폭발'); } });
  } else if (sk.key === 'sinkhole') {
    Sfx.skill && Sfx.skill('sinkhole');
    vfx.sinkhole(ground.clone(), R * .9, { dropPos: ground.clone().add(V3(6, 0, 5)), onSwallow: (loop) => burst(point, 0xb98cff, 10 + loop * 4, 5, .6, 1.4), onDrop: (loop) => { if (loop >= 3) { hit(point.clone()); damageBuildings(point, R + 4, 1, '싱크홀 포털 최종 낙하'); } else damageBuildings(point, R + 2, .5, '싱크홀 포털 낙하'); } });
  } else if (sk.key === 'bigslash') {
    Sfx.skill && Sfx.skill('slash');
    const yaw = Math.atan2(point.x - S.pos.x, point.z - S.pos.z);
    vfx.bigSlash(point.clone(), R, { yaw, onCut: (stage) => { if (stage === 2) hit(point.clone()); } });
  } else if (sk.key === 'aptdrop') {
    Sfx.skill && Sfx.skill('meteor');
    vfx.aptDrop(ground.clone(), R, { onHit: () => hit(point.clone()) });
  } else if (sk.key === 'tidal') {
    Sfx.skill && Sfx.skill('portal');
    vfx.tidalWave(ground.clone(), R, { onHit: (stage) => { if (stage === 1) hit(point.clone()); else damageBuildings(point, R + 4, .5, '차원 파도'); } });
  } else if (sk.key === 'runebeam') {
    // 🌟 에너지파(거인): 양손 차징 뒤 굵은 빔 + 반동
    Sfx.skill && Sfx.skill('portal'); toast('🌟 에너지파 차징… 양손을 모아요!', 900);
    burst(from, col, 24, 6, .55, 1.5); vfx.ring(from.clone().setY(Math.max(.15, S.pos.y)), col, 3.4, .65);
    setTimeout(() => { if (!S.playing || S.over) return; beamFx(from, point, col, 2.5); beamFx(from.clone().add(V3(0,.4,0)), point, 0xffffff, 1.1); burst(point, col, 34, 10, .7, 1.7); playerRecoil(1.35); S.cameraKick = Math.max(S.cameraKick, 1.15); hit(point.clone()); }, 650);
  } else if (sk.key === 'firewave') {
    Sfx.cast && Sfx.cast('fire');
    vfx.fireWave(ground.clone(), R, { onHit: (stage) => { if (stage === 1) hit(point.clone()); } });
  } else if (sk.key === 'shadow') {
    Sfx.skill && Sfx.skill('slash');
    const fromPos=S.pos.clone(), dest=point.clone(); dest.y=Math.max(groundHeight(dest),S.pos.y);
    for(let i=0;i<5;i++){ const pp=fromPos.clone().lerp(dest,i/4); vfx.ring(pp.clone().setY(Math.max(.12,pp.y)),i%2?0x8a5cff:0x1a1030,3.2-i*.3,.55); vfx.burst(pp.clone().add(V3(0,1.2,0)),i%2?0xb98cff:0x2a1a4a,16,1.1); }
    S.pos.copy(dest); if(S.vel)S.vel.set(0,0,0);
    mangaWord('스윽… 서걱!',true);
    setTimeout(()=>{ vfx.bigSlash(point.clone(),5,{yaw:Math.atan2(point.x-dest.x,point.z-dest.z),onCut:(st)=>{if(st===2)hit(point.clone());}}); },160);
  } else if (sk.key === 'terra') {
    Sfx.skill && Sfx.skill('portal');
    vfx.terraSplit(ground.clone(), R, { onHit: (stage) => { if (stage === 1) hit(point.clone()); } });
  } else {
    launchSkillShot(sk, from, point, col, titan);
  }
  playerRecoil(((def.dmg || 30) / 62) + (isChargeKey(sk.key) ? cl * .55 : 0) + (sk.n >= 9 ? .35 : sk.n >= 5 ? .15 : 0));
  S.cameraKick = Math.max(S.cameraKick, sk.n >= 5 ? .8 : .4);
  updateHud(); return true;
}
function castDomain() {
  if (!S.playing || S.over) return false;
  if (S.ki < 100) { toast(`💀 영역전개는 기 풀충전(100)에서만 열려요 (지금 ${Math.floor(S.ki)}) — 기 모으기로 채워요`); return false; }
  let titan = null, dist = 1e9;
  for (const t of titans) { if (t.dead) continue; const d = t.pos.distanceTo(S.pos); if (d < dist) { dist = d; titan = t; } }
  const point = titan ? titan.pos.clone().add(V3(0, titan.mesh.height * .8, 0))
    : S.pos.clone().addScaledVector(facing(), 36).add(V3(0, 8, 0)); // 횟수·거리 제한 없음: 기 풀충전을 다 쓰면 발동
  S.ki = 0; S.kiCombo = 0; S.domainUsed++; S.cameraKick = 1.25; playerRecoil(1.6);
  mangaWord('두둥 !', true); speedLines(true); toast('💀 영역전개! 하늘이 조각납니다', 2400); vibrate([60, 40, 90, 40, 120]);
  S.shake = 1.1;
  const skull = new THREE.Group(); skull.position.copy(point).add(V3(0, 13, 0)); skull.lookAt(camera.position);
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(6.4, 20, 14), fxMat(0xf2ead8, .96)); cranium.scale.set(.95, 1.05, .82); skull.add(cranium);
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.8, 4.8), fxMat(0xf2ead8, .96)); jaw.position.set(0, -6.2, .8); skull.add(jaw);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(1.35, 14, 10), fxMat(0xff1a2a, .98)); eye.position.set(sx * 2.45, .35, 4.65); skull.add(eye);
    const horn = new THREE.Mesh(new THREE.ConeGeometry(.8, 4.8, 7), fxMat(0xf2ead8, .96)); horn.position.set(sx * 4.7, 5.4, -.5); horn.rotation.z = -sx * .55; skull.add(horn);
  }
  for (let i = 0; i < 8; i++) { const tooth = new THREE.Mesh(new THREE.ConeGeometry(.48, i % 2 ? 2.2 : 3.2, 6), fxMat(0xffffff, .98)); tooth.position.set(-3.4 + i * .98, -4.55, 3.25); tooth.rotation.x = Math.PI; skull.add(tooth); }
  for (let i = 0; i < 10; i++) { const crack = new THREE.Mesh(new THREE.BoxGeometry(rand(7, 15), .22, .22), fxMat(0xff2a4a, .95)); const a = i / 10 * Math.PI * 2; crack.position.set(Math.cos(a) * 10, rand(4, 13), Math.sin(a) * 10); crack.rotation.set(rand(-.5, .5), -a, rand(-.7, .7)); skull.add(crack); }
  vfx.domainSkull(point.clone().setY(0), 13, { onBite: () => {}, onEnd: () => {} });
  vfx.cleanFx(point.clone().setY(0), 0xff2a4a, 4, 2.8);
  damageBuildings(point, DOMAIN_ULT.splash + 7, 2, '영역전개');
  for (let i = 0; i < 7; i++) burst(point.clone().add(V3(rand(-9, 9), rand(2, 16), rand(-9, 9))), i % 2 ? 0xff2a4a : 0xf2ead8, 24, 13, 1.1, 2.1);
  for (const t of [...titans]) {
    if (t.dead) continue;
    const d = t.pos.distanceTo(point.clone().setY(0));
    if (d < DOMAIN_ULT.splash + 10) hurtTitan(t, DOMAIN_ULT.dmg * (t === titan ? 1.25 : .65), t.pos.clone().add(V3(0, t.mesh.height * .8, 0)), t === titan);
  }
  updateHud(); return true;
}


/* ---------- 스토리 스테이지: 벽을 넘어 진격 (오리지널 세계관) ---------- */
const STAGES = [
  { name: '해질녘 첫 벽', town: '노을마을', intro: '첫 벽 너머에서 거인이 온다. 노을마을을 지키면 성문이 열린다.', clear: '노을마을을 지켰다! 성문이 열리고, 벽 너머 새벽 강마을이 보인다.',
    sky: 0xf2b879, fog: 0xd98d63, ground: 0x6f9a52, plaza: 0xb7a276, road: 0x9d8a68, wall: 0x8d8478, leaf: 0x5f9b52, sun: 0xffc98a, sunI: 1.18, hemiI: .82,
    body: [0xf2e3c2,0xe7cfae,0xd8c7a8,0xf0d2b8,0xe3d7bd,0xcdbb9d], roof: [0x9b4f35,0x7a3f2d,0x5f6d72,0xb06a42,0x8a5a3c], banner: [0x2f6b46,0xa33b32,0x315f8a,0xd9a441] },
  { name: '새벽 강마을 벽', town: '새벽 강마을', intro: '벽을 넘어 도착한 강마을. 이미 몇 채는 부서져 숨을 지붕이 줄었다.', clear: '강마을을 지켰다! 주민들의 환호 속에 다음 벽, 황혼 도시로 진격한다.',
    sky: 0xbfe3f2, fog: 0xa8c8d8, ground: 0x5f9a6a, plaza: 0xc2b498, road: 0xa89878, wall: 0x9aa4a8, leaf: 0x4f9b62, sun: 0xfff2d8, sunI: 1.25, hemiI: .95,
    body: [0xeef2e4,0xdcead8,0xcfe0e8,0xf2ecd8,0xd8e4d0,0xc8d8e0], roof: [0x3f6d8a,0x2f5a72,0x5a7a8a,0x4a6d5a,0x6d8a9b], banner: [0x2f7a8a,0x3f9b6d,0x315f8a,0xe8c84a] },
  { name: '황혼 도시의 큰 벽', town: '황혼 도시', intro: '더 높고 큰 벽, 더 거대한 거인. 이 도시는 이미 많이 부서져 피할 곳이 적다.', clear: '황혼 도시를 지켰다! 마지막 벽 너머, 밤의 최종 벽이 기다린다.',
    sky: 0xe88a6a, fog: 0xc46a5a, ground: 0x7a8a4f, plaza: 0xb08a68, road: 0x8a6d52, wall: 0x8a6d62, leaf: 0x6d8a3f, sun: 0xff9a5a, sunI: 1.05, hemiI: .72,
    body: [0xf0d0b0,0xe0b898,0xd8a888,0xecc8a8,0xd0a078,0xc89878], roof: [0x8a2f22,0x6d2418,0xa33b32,0x7a3f2d,0x5f2a1a], banner: [0xa33b32,0xd95d28,0x6d2a4a,0xe8a33a] },
  { name: '밤의 최종 벽', town: '별빛 최종 마을', intro: '마지막 벽. 마을은 폐허에 가깝다 — 남은 지붕 몇 개와 하늘 레일로 버텨라.', clear: '최종 벽을 지켰다! 벽 밖 세상이 열렸다.',
    sky: 0x2a3555, fog: 0x3a4466, ground: 0x3f5a4a, plaza: 0x6d6d7a, road: 0x55556a, wall: 0x5a5f72, leaf: 0x2f5a42, sun: 0xbcd2ff, sunI: .55, hemiI: .5,
    body: [0xc8cede,0xb8c0d4,0xaeb6cc,0xd0d4e4,0xb0b8c8,0x9aa4bc], roof: [0x2f3a5a,0x3a2f5a,0x24304a,0x4a3a6d,0x2a4a5a], banner: [0x8a5cff,0x3a9bff,0xffd34d,0x2fbf8a] },
];
const PROGRESS_KEY = 'farmTitanStoryV1';
function loadProgress() {
  try { const v = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
    return { unlocked: clamp(v.unlocked || 1, 1, 4), stage: clamp(v.stage || 1, 1, 4), cleared: !!v.cleared }; }
  catch (e) { return { unlocked: 1, stage: 1, cleared: false }; }
}
function saveProgress(patch) {
  const cur = loadProgress(); const next = { ...cur, ...patch };
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(next)); } catch (e) {}
  return next;
}
let storyTimer = 0;
function showStory(title, body, ms = 3200) {
  const el = $('storyCard'); if (!el) return;
  $('storyTitle').textContent = title; $('storyBody').textContent = body;
  $('storyDots').textContent = STAGES.map((_, i) => i + 1 < S.stage ? '●' : i + 1 === S.stage ? '◉' : '○').join(' ');
  el.classList.add('on'); clearTimeout(storyTimer);
  storyTimer = setTimeout(() => el.classList.remove('on'), ms);
}
function applyStageTheme(stage) {
  const th = STAGES[stage - 1]; if (!th) return;
  scene.background.setHex(th.sky); scene.fog.color.setHex(th.fog);
  if (townMeshes.edgeLines) townMeshes.edgeLines.material.color.setHex(inkTone(th.fog, th.ground));   // 🎨 스테이지 팔레트 먹선
  if (townMeshes.baseShadow) townMeshes.baseShadow.material.color.setHex(blendHex(0x3a2c1c, th.ground, 0.4));
  if (townMeshes.treeShadow) townMeshes.treeShadow.material.color.setHex(blendHex(0x2e4423, th.fog, 0.15));
  hemi.intensity = th.hemiI; sun.intensity = th.sunI; sun.color.setHex(th.sun);
  const set = (mesh, hex) => { if (mesh && mesh.material && mesh.material.color) mesh.material.color.setHex(hex); };
  set(townMeshes.ground, th.ground); set(townMeshes.plaza, th.plaza);
  if (townMeshes.roadMat) townMeshes.roadMat.color.setHex(th.road);
  set(townMeshes.wall, th.wall); set(townMeshes.wallTower, th.wall); set(townMeshes.leaf, th.leaf);
  set(townMeshes.sunBall, stage === 4 ? 0xe8efff : 0xffd98a);
  const wallScale = 1 + (stage - 1) * .16; // 스테이지마다 벽이 더 높아요
  if (townMeshes.wall) townMeshes.wall.scale.y = wallScale;
  if (townMeshes.wallTower) townMeshes.wallTower.scale.y = wallScale;
  if (townMeshes.wallRoof) townMeshes.wallRoof.scale.y = wallScale;
  if (townMeshes.gateL) { townMeshes.gateL.position.x = -6.6; townMeshes.gateR.position.x = 6.6; }
  // 난이도: 스테이지가 오를수록 건물이 줄어 숨을 곳·와이어 걸 곳·지붕 피난처가 적어져요.
  // 최소 건물은 남기고(4스테이지도 약 1/4), 무너진 자리는 잔해로 남아 폐허 느낌을 줘요.
  const keepRatio = [1, .72, .48, .28][stage - 1];
  let aliveBuildings = 0;
  buildings.forEach((b, i) => {
    if (b.tower) return;
    const keep = ((i * 2654435761) % 1000) / 1000 < keepRatio;
    if (!keep && !b.destroyed) { b.destroyed = true; b.damageStage = 2; b.hp = 0; b.ruin = true; }
    if (keep && b.ruin) { b.destroyed = false; b.damageStage = 0; b.hp = 2; b.ruin = false; }
    if (!b.destroyed) aliveBuildings++;
  });
  S.aliveBuildings = aliveBuildings;
  buildings.forEach((b, i) => {
    if (b.tower) return;
    b.bodyColor = th.body[i % th.body.length]; b.roofColor = th.roof[i % th.roof.length];
    setBuildingVisual(b);
    if (i % 3 === 0 && townMeshes.banner) townMeshes.banner.setColorAt(i / 3, new THREE.Color(th.banner[(i / 3) % 4]));
  });
  if (townMeshes.banner && townMeshes.banner.instanceColor) townMeshes.banner.instanceColor.needsUpdate = true;
  document.body.style.background = '#' + th.sky.toString(16).padStart(6, '0');
}
function cheer() { // 주민 환호·종소리 느낌의 가벼운 피드백
  try { Sfx.win && Sfx.win(); } catch (e) {}
  for (let i = 0; i < 5; i++) burst(V3(rand(-30, 30), rand(18, 42), rand(-30, 30)), [0xffd34d, 0x7dff9a, 0x9fe8ff, 0xff9ad5][i % 4], 16, 9, 1.1, 1.5);
  mangaWord('와아아!!');
}
function beginAdvance() {
  const from = S.stage;
  saveProgress({ unlocked: Math.min(4, from + 1), stage: Math.min(4, from + 1) });
  S.transition = { from, to: from + 1, until: performance.now() + 3600, t0: performance.now() };
  parent.postMessage({ type: 'hs-reward', gems: 2 }, '*');
  showStory(`✅ ${STAGES[from - 1].name} 클리어!`, STAGES[from - 1].clear, 3500);
  cheer(); vibrate([60, 40, 90]);
}
function finishAdvance() {
  const to = S.transition.to; S.transition = null;
  const keepHp = Math.min(100, S.hp + 35), keepVillage = Math.min(S.villageMax, S.village + 120);
  resetGame(to, { keepHp, keepVillage });
}

/* ---------- 거인 웨이브 ---------- */
function spawnTitan() {
  const idx = S.spawnedTotal; if (idx >= S.totalTitans) return;
  const stage = Math.floor(idx / 3) + 1; S.stage = stage;
  const side = Math.floor(rand(0, 4));
  const a = side * Math.PI / 2 + rand(-.22, .22);
  // 스테이지마다 확실히 커져요: 1단계 ~0.95배 → 4단계 ~1.85배 (마지막이 가장 큼)
  const scale = 0.72 + stage * 0.24 + (idx % 3) * 0.07 + rand(-.03, .03);
  const mesh = buildTitan(scale, idx % 4);
  const pos = V3(Math.cos(a) * (WORLD - 14), 0, Math.sin(a) * (WORLD - 14));
  mesh.root.position.copy(pos);
  const hp = Math.round(170 + stage * 95 + idx * 16);
  titans.push({
    mesh, pos, hp, maxHp: hp, stage, idx,
    speed: 2.85 + stage * 0.46 + rand(0, .55), phase: rand(0, 9), attackAt: 0, smashAt: 0, dead: false, deathAt: 0,
    hitCount: 0, aggro: false, roarAt: 0, mode: 'walk', climbB: null, stunUntil: 0, bornAt: performance.now(),   // 🎨 안개·땅에서 서서히 솟아 등장
    vel: V3(), yaw: Math.atan2(-pos.x, -pos.z), yawVel: 0, gait: rand(0, 9), seed: rand(0, 100), state: 'stalk', stateAt: 0,
    nextJump: performance.now() + rand(2600, 6200), vy: 0, jumpY: 0, squash: 0, squashV: 0, headYaw: 0, headPitch: 0, prevSpeed: 0,
  });
  S.spawnedTotal++;
  burst(pos.clone().add(V3(0, 2, 0)), 0xd8c8ae, 16, 7, 1.1, 1.8);   // 🎨 등장 흙먼지
  const dirName = ['동쪽 벽', '남쪽 성문', '서쪽 벽', '북쪽 벽'][side];
  toast(`👹 ${dirName}에서 거인 등장! 남은 거인 ${S.totalTitans - S.kills}/12`, 2200); mangaWord('두둥 !', true); S.spawnWarnUntil = performance.now() + 2600;
}
function startWave() { startStage(); }
function startStage() {
  S.stage = Math.min(4, Math.floor(S.spawnedTotal / 3) + 1);
  S.spawnLeft = Math.min(3, S.totalTitans - S.spawnedTotal);
  S.spawnAt = performance.now() + 2600; // 스토리 카드·벽 너머 연출을 볼 시간
  S.introUntil = performance.now() + 2600;
  const th = STAGES[S.stage - 1];
  showStory(`🧱 ${S.stage}스테이지 · ${th.name}`, `${th.intro} (남은 건물 ${S.aliveBuildings || ''}채)`, 3600);
  toast(`👹 ${th.town} · 거인 ${S.spawnLeft}마리 — 죽이거나 잡아먹히거나!`, 3000);
  updateHud();
}
function playerBuilding() {
  if (S.pos.y < 11) return null;
  let best = null, bd = 1e9;
  for (const b of buildings) { if (b.destroyed || b.tower) continue;
    const d = Math.hypot(S.pos.x - b.x, S.pos.z - b.z);
    if (d < Math.max(b.w, b.d) / 2 + 7 && d < bd) { bd = d; best = b; } }
  return best;
}
function grabPlayer(t, now) {
  if (S.grabbed || S.over || now < S.barrierUntil) return;
  S.grabbed = { t, until: now + 1700 }; t.mode = 'grab';
  S.slowUntil = now + 1700; document.body.classList.add('slowmo');
  toast('✋ 잡혔어요!! 대쉬나 베기로 빠져나오세요 — 안 그러면 잡아먹혀요!', 2400);
  mangaWord('꽉 !', true); S.shake = Math.max(S.shake, .8); vibrate([70, 40, 90]);
}
function angleDelta(a, b) { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
function titanSteer(t, dir, targetSpeed, dt, now, accel = 1.15) {
  // 기계처럼 방향을 꺾지 않아요: 속도 벡터가 서서히 돌고, 개체마다 다른 흔들림(호흡·망설임)이 섞여요.
  const side = V3(-dir.z, 0, dir.x);
  const wander = Math.sin(now * .00037 + t.seed) * .16 + Math.sin(now * .00113 + t.seed * 2.7) * .07;
  const desired = dir.clone().multiplyScalar(targetSpeed).addScaledVector(side, wander * targetSpeed);
  for (const o of titans) { if (o !== t && !o.dead) { const d = t.pos.distanceTo(o.pos); if (d > .1 && d < 17 * t.mesh.scale) desired.addScaledVector(t.pos.clone().sub(o.pos).setY(0).normalize(), (17 * t.mesh.scale - d) * .55); } }
  const k = 1 - Math.exp(-dt * accel);
  t.vel.lerp(desired, k);
  t.pos.addScaledVector(t.vel, dt);
  const sp = Math.hypot(t.vel.x, t.vel.z);
  if (sp > .35) {
    const wantYaw = Math.atan2(t.vel.x, t.vel.z);
    const turn = clamp(angleDelta(wantYaw, t.yaw), -dt * (t.state === 'jump' ? .55 : 1.05), dt * (t.state === 'jump' ? .55 : 1.05));
    t.yawVel = t.yawVel * .82 + (turn / Math.max(dt, .001)) * .18;
    t.yaw += turn;
  } else t.yawVel *= .9;
  return sp;
}
function updateTitans(dt, now) {
  if (S.grabbed) {
    const gt = S.grabbed.t;
    if (gt.dead) { S.grabbed = null; }
    else {
      const mouth = gt.pos.clone().add(V3(0, gt.mesh.height * .92, 0));
      S.pos.lerp(mouth, clamp(dt * 3.2, 0, 1)); S.vel.multiplyScalar(.6);
      gt.mesh.jaw.position.y = (-1.7 + Math.sin(now * .02) * .25) * gt.mesh.scale;
      if (now >= S.grabbed.until) { S.grabbed = null; S.eaten = true; S.hp = 0; endGame(false); return; }
    }
  }
  if (S.playing && S.spawnLeft > 0 && now >= S.spawnAt) {
    spawnTitan(); S.spawnLeft--; S.spawnAt = now + Math.max(1300, 3600 - S.wave * 300);
  }
  for (let i = titans.length - 1; i >= 0; i--) {
    const t = titans[i];
    if (t.dead) {
      const k = (now - t.deathAt) / 1000;
      t.mesh.root.rotation.x = -Math.min(Math.PI / 2, k * 1.5);
      t.mesh.root.position.y = -Math.max(0, k - .7) * 2.2;
      if (k > 2.4) { scene.remove(t.mesh.root); titans.splice(i, 1); }
      continue;
    }
    const toCenter = V3(-t.pos.x, 0, -t.pos.z);
    const dist = toCenter.length();
    const playerDist = t.pos.distanceTo(S.pos);
    // 플레이어를 보면(95m 안) 마을보다 먼저 향해 덤벼들어요.
    const seesPlayer = S.playing && playerDist < 155;
    if (seesPlayer && !t.aggro) { t.aggro = true; if (now - t.roarAt > 6000) { t.roarAt = now; toast('👹 거인이 당신을 봤어요! 덤벼듭니다!', 1500); vibrate(45); } }
    if (playerDist > 195) t.aggro = false;
    let dir = S.pos.clone().sub(t.pos).setY(0);
    if (dir.lengthSq() < .01) dir.set(Math.sin(t.yaw), 0, Math.cos(t.yaw)); else dir.normalize();
    const pB = playerBuilding();
    const stunned = now < (t.stunUntil || 0);
    let moveSpeed = 0;
    if (stunned || t.mode === 'grab') {
      t.vel.multiplyScalar(Math.pow(.08, dt)); t.pos.addScaledVector(t.vel, dt);
    } else if (t.state === 'crouch') {
      // 덤벼들기 전 웅크림(예고 동작): 속도를 죽이고 몸을 눌러 힘을 모아요.
      t.mode = 'walk'; moveSpeed = titanSteer(t, dir, 0, dt, now, 3.2);
      if (now - t.stateAt > 430) {
        t.state = 'jump'; t.stateAt = now;
        const flight = clamp(playerDist / 34, .72, 1.45);
        const aim = S.pos.clone().addScaledVector(S.vel, flight * ((S.wire || S.flyTarget) ? .95 : .72));   // 와이어 궤적 예측
        const jumpDir = aim.sub(t.pos).setY(0); const jd = Math.max(1, jumpDir.length()); jumpDir.normalize();
        t.vel.copy(jumpDir).multiplyScalar(clamp(jd / flight, 16, 38));
        t.vy = 13.5 + t.stage * 1.2 + clamp(playerDist * .055, 0, 5) + clamp(S.pos.y * .12, 0, 6);   // 높은 와이어까지 닿게 t.jumpY = Math.max(t.jumpY, .01);
        t.squashV += 2.6; burst(t.pos.clone().add(V3(0, .5, 0)), 0xd8c8ae, 14, 7, .7, 1.6);
        mangaWord('쿵 !', false); vibrate(35);
      }
    } else if (t.state === 'jump') {
      t.mode = 'walk';
      t.vy -= 27 * dt; t.jumpY += t.vy * dt;
      t.pos.addScaledVector(t.vel, dt);
      const wantYaw = Math.atan2(t.vel.x, t.vel.z);
      t.yaw += clamp(angleDelta(wantYaw, t.yaw), -dt * .6, dt * .6);
      moveSpeed = Math.hypot(t.vel.x, t.vel.z);
      if ((S.wire || S.flyTarget) && !S.grabbed && playerDist < 13 * t.mesh.scale && Math.abs((t.pos.y + t.jumpY + t.mesh.height * .85) - S.pos.y) < 11 && now - t.attackAt > 1800 && now >= S.barrierUntil) {
        t.attackAt = now; S.hurtAt = now; S.hp = Math.max(0, S.hp - 12);
        const away = S.pos.clone().sub(t.pos).setY(0).normalize(); S.vel.addScaledVector(away, 26); S.vel.y -= 6;
        S.wire = null; wireLine.visible = anchorMark.visible = false;   // 와이어 끊고 떨어뜨려요
        burst(S.pos.clone().add(V3(0, 1.2, 0)), 0xff5555, 20, 9, .6, 1.3);
        toast('👹 거인이 점프해 와이어를 쳤어요!'); mangaWord('휘익 !', true); vibrate([50, 30, 70]); updateHud();
        if (S.hp <= 0) endGame(false);
      }
      if (t.jumpY <= 0 && t.vy < 0) {
        t.jumpY = 0; t.vy = 0; t.state = 'stalk'; t.stateAt = now; t.nextJump = now + rand(3000, 5600);
        t.squashV -= 3.4; t.vel.multiplyScalar(.42);
        burst(t.pos.clone().add(V3(0, .6, 0)), 0xd8c8ae, 24, 9, .9, 2);
        if (playerDist < 55) S.shake = Math.max(S.shake, .75);
        mangaWord('쿠와앙 !', true); vibrate([45, 25, 60]);
        damageBuildings(t.pos.clone(), .1, 1, '거인 착지');
        if (playerDist < 12.5 * t.mesh.scale && S.pos.y < t.mesh.height * 1.05) grabPlayer(t, now);
      }
    } else if (t.aggro && pB && S.pos.y > t.mesh.height * .72) {
      // 지붕 위 플레이어: 건물 벽을 기어 올라와 잡아먹으려 해요
      const toB = V3(pB.x - t.pos.x, 0, pB.z - t.pos.z); const bd = toB.length();
      dir = toB.normalize();
      const wallDist = Math.max(pB.w, pB.d) / 2 + 4.5 * t.mesh.scale;
      if (bd > wallDist) { t.mode = 'walk'; moveSpeed = titanSteer(t, dir, t.speed * 2.15, dt, now, 1.25); if (t.pos.y > 0) t.pos.y = Math.max(0, t.pos.y - dt * 9); }
      else {
        t.mode = 'climb'; t.climbB = pB; t.vel.multiplyScalar(Math.pow(.02, dt));
        const climbPulse = .78 + Math.max(0, Math.sin(t.gait * 1.7)) * .5;   // 한 팔씩 번갈아 당기는 맥동
        t.pos.y += dt * Math.max(7, pB.top * .16) * (0.85 + t.stage * .12) * climbPulse;
        if (Math.random() < dt * 2.2) burst(t.pos.clone().add(V3(rand(-3,3), t.mesh.height * .55, rand(-3,3))), 0xd8c8ae, 7, 5, .7, 1.4);
        if (t.pos.y + t.mesh.height * .88 >= S.pos.y && playerDist < 17 * t.mesh.scale) grabPlayer(t, now);
      }
    } else if (t.aggro) {
      t.mode = 'walk'; if (t.pos.y > 0) t.pos.y = Math.max(0, t.pos.y - dt * 11);
      // 거리마다 다른 리듬: 멀면 성큼성큼, 가까우면 달리고, 중간 거리에서는 웅크렸다 점프해 덤벼들어요.
      if (playerDist > 18 && playerDist < 88 && (S.pos.y < t.mesh.height * 1.7 || S.wire || S.flyTarget) && now >= t.nextJump) {   // v61 건물 사이 점프해 와이어 플레이어 추격
        t.state = 'crouch'; t.stateAt = now; toast('👹 거인이 웅크렸어요 — 점프해 덤벼듭니다!', 1300); vibrate(40);
      }
      const burstRun = .82 + Math.max(0, Math.sin(now * .00045 + t.seed * 3.1)) * .48;   // 계속 같은 속도가 아니라 몰아 달렸다 숨 고르기
      const target = playerDist > 8.5 * t.mesh.scale ? t.speed * (playerDist < 36 ? 3.05 : 2.25) * burstRun : 0;
      moveSpeed = titanSteer(t, dir, target, dt, now, playerDist < 36 ? 1.7 : 1.15);
      if (playerDist < 7.2 * t.mesh.scale && S.pos.y < t.mesh.height * .8 && now - t.attackAt > 2600) { t.attackAt = now; grabPlayer(t, now); }
    } else {
      t.mode = 'walk'; if (t.pos.y > 0) t.pos.y = Math.max(0, t.pos.y - dt * 11);
      dir = toCenter.clone().normalize();
      moveSpeed = titanSteer(t, dir, dist > 25 ? t.speed * (.85 + Math.sin(now * .0003 + t.seed) * .18) : 0, dt, now, .8);
    }
    t.moveSpeed = moveSpeed;
    // 건물 부수기: 길목 건물을 두 번 때리면 붕괴(1타 균열·기울어짐, 2타 무너짐)
    if (!stunned && t.mode === 'walk' && now - t.smashAt > 1450) {
      for (const b of buildings) {
        if (b.destroyed || b.tower || b === pB) continue;
        if (Math.hypot(t.pos.x - b.x, t.pos.z - b.z) < Math.max(b.w, b.d) / 2 + 6.5 * t.mesh.scale) {
          t.smashAt = now; t.smashAnimAt = now;
          const r = damageBuildings(V3(b.x, 0, b.z), .1, 2, '거인 주먹');
          if (r.changed) { S.village = Math.max(0, S.village - 16); S.shake = Math.max(S.shake, .65);
            toast('🏚️ 거인이 건물을 한 번에 무너뜨렸어요! 막아야 해요!', 1900); updateHud();
            if (S.village <= 0) endGame(false); }
          break;
        }
      }
    }
    // 걸음은 실제 속도에 맞춰요: 빨리 달릴수록 보폭·팔 흔들림·몸통 기울기가 커지고, 멈추면 서서히 가라앉아요.
    const spd = t.moveSpeed || 0;
    const stride = clamp(spd / 13, 0, 1.25);
    t.gait += dt * (1.6 + spd * .62) * (t.state === 'jump' ? .35 : 1);
    t.phase = t.gait;
    // squash 스프링: 웅크림·착지·점프에서 눌렸다 튀는 탄성
    const squashTarget = t.state === 'crouch' ? -.55 : t.state === 'jump' ? .38 : 0;
    t.squashV += ((squashTarget - t.squash) * 42 - t.squashV * 7.5) * dt;
    t.squash = clamp(t.squash + t.squashV * dt, -.8, .8);
    const accelLean = clamp((spd - (t.prevSpeed || 0)) / Math.max(dt, .001) * .006, -.16, .22); t.prevSpeed = spd;
    t.mesh.root.position.copy(t.pos);
    const riseK = Math.min(1, (now - (t.bornAt || 0)) / 2200), riseE = 1 - Math.pow(1 - riseK, 3);
    const bob = t.mode === 'climb' || t.state === 'jump' ? 0 : Math.abs(Math.sin(t.gait)) * (.28 + stride * .75) * t.mesh.scale;
    t.mesh.root.position.y = t.pos.y + t.jumpY + bob - (1 - riseE) * t.mesh.height * .38;
    t.mesh.root.scale.set(1 - t.squash * .10, 1 + t.squash * .14, 1 - t.squash * .10);
    t.mesh.root.rotation.y = t.yaw;
    t.mesh.root.rotation.x = t.mode === 'climb' ? .38 : t.state === 'crouch' ? .34 : t.state === 'jump' ? clamp(-t.vy * .018, -.28, .34) : clamp(stride * .17 + accelLean, -.08, .42);
    t.mesh.root.rotation.z = Math.sin(t.gait + (t.seed||0)) * .055 * (0.4 + stride) + clamp(-t.yawVel * .12, -.22, .22) + Math.sin(now*.0009+(t.seed||0)*3)*.018; // v69 체중 이동·개체별 비대칭
    t.mesh.torso.rotation.y = Math.sin(t.gait + (t.seed||0)) * .14 * (0.3+stride); // 골반과 반대 몸통 비틀림
    // 다리: 허벅지→무릎 체인. 무릎은 다리가 앞으로 나갈 때만 굽어 자연스러운 보행이 돼요.
    t.mesh.limbs.legs.forEach((leg, li) => {
      const ph = t.gait + li * Math.PI;
      leg.rotation.x = t.state === 'jump' ? (li ? -.75 : .55) : t.state === 'crouch' ? -.55 : Math.sin(ph + (li?0.12:-0.05)) * (.28 + stride * .62) * (li?0.94:1.06); leg.rotation.z = (li?1:-1)*(.03+stride*.04);
      const knee = t.mesh.limbs.knees[li];
      if (knee) knee.rotation.x = t.state === 'jump' ? .85 : t.state === 'crouch' ? .95 : Math.max(0, -Math.cos(ph)) * (.25 + stride * .85);
    });
    // 팔: 다리와 반대 위상 + 팔꿈치 지연(follow-through)
    t.mesh.limbs.arms.forEach((arm, ai) => {
      const side = ai % 2 ? 1 : -1;
      arm.rotation.x += ((-Math.sin(t.gait + (ai % 2) * Math.PI + (ai?0.35:-0.15)) * (.22 + stride * .58) * (ai?0.9:1.1) + (t.aggro ? -.55 : 0)) - arm.rotation.x) * Math.min(1, dt*7); // 팔 지연
      arm.rotation.z = side * (.16 + Math.sin(t.gait * .5 + ai) * .07 + stride * .08);
      const elbow = t.mesh.limbs.elbows[ai];
      if (elbow) elbow.rotation.x = -.28 - Math.max(0, Math.sin(t.gait + (ai % 2) * Math.PI - .7)) * (.35 + stride * .55);
    });
    // 머리: 몸보다 늦게 따라오는 시선(플레이어를 노려보되 기계처럼 고정되지 않아요)
    const wantHeadYaw = clamp(angleDelta(Math.atan2(S.pos.x - t.pos.x, S.pos.z - t.pos.z), t.yaw), -.65, .65);
    const wantHeadPitch = clamp(Math.atan2((S.pos.y + 1) - (t.pos.y + t.jumpY + t.mesh.height * .9), Math.max(8, playerDist)), -.35, .45);
    t.headYaw += (wantHeadYaw - t.headYaw) * Math.min(1, dt * 3.2);
    t.headPitch += (wantHeadPitch - t.headPitch) * Math.min(1, dt * 2.6);
    t.mesh.head.rotation.y = t.headYaw;
    t.mesh.head.rotation.x = -t.headPitch + Math.sin(t.gait * 2) * .035 * stride;
    t.mesh.head.rotation.z = Math.sin(t.gait * .55) * .07 + Math.sin(now * .09) * .14 * Math.max(0, 1 - (now - (t.lineHitAt || 0)) / 420);
    t.mesh.napeRing.scale.setScalar(1 + Math.sin(now * .008) * .12);
    if (t.mode === 'climb') {
      t.mesh.limbs.arms.forEach((arm, ai) => { arm.rotation.x = -2.9 + (ai % 2 ? 1 : -1) * Math.sin(t.gait * 1.7) * .85; const e = t.mesh.limbs.elbows[ai]; if (e) e.rotation.x = -.7 + Math.max(0, Math.sin(t.gait * 1.7 + ai * Math.PI)) * .8; });
      t.mesh.limbs.legs.forEach((leg, li) => { leg.rotation.x = (li ? 1 : -1) * Math.sin(t.gait * 1.7) * .9; const k = t.mesh.limbs.knees[li]; if (k) k.rotation.x = .8 + Math.max(0, Math.cos(t.gait * 1.7 + li * Math.PI)) * .7; });
    } else if (t.state === 'crouch') {
      t.mesh.limbs.arms.forEach((arm, ai) => { arm.rotation.x = .85 + Math.sin(now * .02 + ai) * .08; const e = t.mesh.limbs.elbows[ai]; if (e) e.rotation.x = -.9; });
    } else if (t.state === 'jump') {
      // 공중에서 두 팔을 뻗어 잡으려 해요
      t.mesh.limbs.arms.forEach((arm, ai) => { arm.rotation.x = -2.55 + Math.sin(now * .012 + ai * 2) * .22; arm.rotation.z = (ai % 2 ? 1 : -1) * .34; const e = t.mesh.limbs.elbows[ai]; if (e) e.rotation.x = -.35; });
    } else if (now - (t.smashAnimAt || 0) < 520) {
      const k = (now - t.smashAnimAt) / 520;
      t.mesh.limbs.arms.forEach((arm, ai) => { arm.rotation.x = ai === 0 ? -2.6 + k * k * 2.7 : .4; const e = t.mesh.limbs.elbows[ai]; if (e) e.rotation.x = ai === 0 ? -.9 + k * .9 : -.3; });
    } else if (t.mode === 'grab' || (t.aggro && playerDist < 24)) {
      t.mesh.limbs.arms.forEach((arm, ai) => { arm.rotation.x = -2.2 + (ai % 2 ? -1 : 1) * Math.sin(now * .007 + ai) * .42; const e = t.mesh.limbs.elbows[ai]; if (e) e.rotation.x = -.55 + Math.sin(now * .009 + ai * 2) * .3; });
    }
    // 발 디딜 때 먼지(보폭에 맞춰)
    if (t.mode !== 'climb' && t.state !== 'jump' && spd > 4 && Math.sin(t.gait) > .96 && Math.random() < .8)
      burst(t.pos.clone().add(V3(rand(-2, 2), .35, rand(-2, 2))), 0xd8c8ae, 4, 4.5, .55, 1.5);

    if (t.mesh.hpBar.visible) {
      if (now > (t.hpBarUntil || 0)) t.mesh.hpBar.visible = false;
      else t.mesh.hpBar.lookAt(camera.position.clone().sub(t.pos).add(V3(0, t.mesh.height + 3.4 * t.mesh.scale, 0)));
    }
    // 자연스러운 몸짓: 숨쉬기·턱 움직임·몸통 흔들림
    const breathe = Math.sin(now * .0022 + t.phase * 2);
    t.mesh.torso.scale.x = 1 + breathe * .035;
    t.mesh.jaw.position.y = (-1.25 + Math.max(0, Math.sin(now * .0035 + t.phase)) * .22) * t.mesh.scale;
    t.mesh.root.rotation.z += Math.sin(t.gait) * .012;
    if (t.phys) { t.phys.t += dt; const k = Math.sin(clamp(t.phys.t / t.phys.dur, 0, 1) * Math.PI);
      t.mesh.root.rotation.z += Math.sin(t.phys.t * 9) * .09 * k * t.phys.kp;   // 비틀거림
      t.mesh.root.rotation.x += (t.mode === 'climb' ? 0 : -.14 * k * t.phys.kp);
      t.mesh.limbs.arms.forEach((arm, ai) => { arm.rotation.z = (ai % 2 ? -1 : 1) * .8 * k * t.phys.kp; });
      if (Math.random() < dt * (titanCalm() === 'quiet' ? 4 : 10)) burst(t.pos.clone().add(V3(rand(-3, 3), .4, rand(-3, 3))), 0xd8cbb2, 3, 5, .55, 1.6);
      if (t.phys.t >= t.phys.dur) t.phys = null;
    }
    if (dist <= 27 && !t.aggro && now - t.attackAt > 1900) {
      t.attackAt = now;
      S.village = Math.max(0, S.village - (18 + S.wave * 3));
      S.shake = Math.max(S.shake, .7);
      burst(V3(rand(-8, 8), rand(8, 24), rand(-8, 8)), 0xffaa55, 24, 10, .8, 1.5);
      toast('거인이 마을 중심을 때리고 있어요!');
      vibrate([60, 40, 60]);
      updateHud();
      if (S.village <= 0) endGame(false);
    }
    if (!S.grabbed && t.mode !== 'climb' && playerDist < (t.aggro ? 13.5 : 11) * t.mesh.scale && S.pos.y < t.pos.y + t.mesh.height * .9 && now - t.attackAt > 1500 && now - S.hurtAt > 900 && now < S.barrierUntil) {
      t.attackAt = now; S.hurtAt = now; playerBlockPush(34, t.pos);   // 🛡️ 결계로 막으면 데미지 없이 계속 밀려나요
      toast('🛡️ 결계로 막았어요 — 밀려나지만 피해는 없어요'); vibrate([30, 20, 50]);
    }
    if (!S.grabbed && t.mode !== 'climb' && playerDist < (t.aggro ? 13.5 : 11) * t.mesh.scale && S.pos.y < t.pos.y + t.mesh.height * .9 && now - t.attackAt > 1500 && now - S.hurtAt > 900 && now >= S.barrierUntil) {
      t.attackAt = now; S.hurtAt = now;
      S.hp = Math.max(0, S.hp - 16);
      const away = S.pos.clone().sub(t.pos).setY(0).normalize();
      S.vel.addScaledVector(away, 22); S.vel.y += 10;
      S.phys = { tier: 2, t: 0, dur: 1.5, dx: away.x, dz: away.z, down: 0 };   // 세게 맞으면 날아가 눕고 굴러 일어나요
      burst(S.pos.clone().add(V3(0, 1.5, 0)), 0xff5555, 18, 8, .6, 1.2);
      toast('거인 팔에 맞았어요!');
      vibrate([50, 30, 80]); updateHud();
      if (S.hp <= 0) endGame(false);
    }
  }
  if (S.playing && !S.over && !S.transition && S.spawnLeft === 0 && titans.every((t) => t.dead)) {
    if (S.kills >= S.totalTitans) { saveProgress({ unlocked: 4, stage: 4, cleared: true }); endGame(true); return; }
    beginAdvance(); // 성문 열림 → 벽 넘어 다음 마을로 진격
  }
}

/* ---------- 플레이어 물리/카메라 ---------- */
function buildingLocal(b, pos) {
  const dx = pos.x - b.x, dz = pos.z - b.z, c = Math.cos(b.rot || 0), sn = Math.sin(b.rot || 0);
  return { x: dx * c - dz * sn, z: dx * sn + dz * c };
}
function roofHeightAt(b, pos) {
  const l = buildingLocal(b, pos);
  if (b.destroyed) return Math.abs(l.x) <= b.w / 2 + .4 && Math.abs(l.z) <= b.d / 2 + .4 ? 1.35 : 0;
  if (b.tower) {
    const q = Math.max(Math.abs(l.x), Math.abs(l.z)) / 9.19;
    return q <= 1 ? b.top - (b.top - b.roofBase) * q : 0;
  }
  const damaged = b.damageStage > 0;
  const apex = damaged ? b.h * .84 + Math.max(b.w, b.d) * .1592 : b.top;
  const base = damaged ? b.h * .84 - 1.1 + Math.max(b.w, b.d) * .0608 : b.roofBase;
  const q = Math.max(Math.abs(l.x) / (b.w * .54), Math.abs(l.z) / (b.d * .54));
  if (q <= 1) return apex - (apex - base) * q; // 지붕 경사면을 그대로 밟아 캐릭터가 지붕 속에 숨지 않아요
  if (Math.abs(l.x) <= b.w / 2 && Math.abs(l.z) <= b.d / 2) return damaged ? b.h * .84 : b.h;
  return 0;
}
function groundHeight(pos) {
  let y = 0;
  for (const b of buildings) y = Math.max(y, roofHeightAt(b, pos));
  return y;
}
function resolveBuildingCollision(prevPos) {
  if (S.flyTarget || (S.rail && S.rail.phase === 'ride')) return;
  for (const b of buildings) {
    if (b.destroyed) continue;
    const roofY = roofHeightAt(b, S.pos), prevRoofY = roofHeightAt(b, prevPos);
    if (!roofY || S.pos.y >= roofY - .45 || prevPos.y >= prevRoofY - .45) continue; // 위에서 떨어지는 중이면 지붕 착지
    const l = buildingLocal(b, S.pos), hw = b.w / 2 + .55, hd = b.d / 2 + .55;
    if (Math.abs(l.x) >= hw || Math.abs(l.z) >= hd) continue;
    // 건물 옆면을 뚫고 들어가 지붕 속에 숨지 않게 가장 가까운 벽 밖으로 밀어내요.
    if (hw - Math.abs(l.x) < hd - Math.abs(l.z)) l.x = Math.sign(l.x || 1) * hw;
    else l.z = Math.sign(l.z || 1) * hd;
    const c = Math.cos(b.rot || 0), sn = Math.sin(b.rot || 0);
    S.pos.x = b.x + l.x * c + l.z * sn;
    S.pos.z = b.z - l.x * sn + l.z * c;
    const away = S.pos.clone().sub(b.x ? V3(b.x, S.pos.y, b.z) : S.pos).setY(0);
    if (away.lengthSq() > .01) {
      away.normalize();
      const into = S.vel.dot(away);
      if (into < 0) S.vel.addScaledVector(away, -into * 1.08);
    }
  }
}
function updatePlayer(dt) {
  const f = facing();
  const right = V3(-f.z, 0, f.x);
  const ix = S.joy.x + (S.keys.KeyD ? 1 : 0) - (S.keys.KeyA ? 1 : 0);
  const iz = -S.joy.y + (S.keys.KeyW ? 1 : 0) - (S.keys.KeyS ? 1 : 0);
  const move = f.clone().multiplyScalar(iz).addScaledVector(right, ix);
  if (move.lengthSq() > 1) move.normalize();
  const airborne = S.pos.y > groundHeight(S.pos) + .35;
  const gathering = (S.gatherHeld || S.gatherHand) && S.ki < 100;
  if (S.ki < 100) { const _bk = S.ki; S.ki = Math.min(100, S.ki + (gathering ? 55 : 14) * dt); if (_bk < 99.5 && S.ki >= 99.5) armKiCombo(true); } // v61 기 자동 회복 14/초 + 기 모으기 55/초
  if (gathering) {
    const beforeKi = S.ki;
    if (beforeKi < 99.5 && S.ki >= 99.5) armKiCombo(true);
    if (Math.random() < .5) burst(S.pos.clone().add(V3(rand(-1, 1), rand(.2, 2.4), rand(-1, 1))), 0xffd34d, 2, 2, .45, 1.1);
    $('gatherBtn').classList.add('held');
  } else $('gatherBtn').classList.remove('held');
  if (S.rail && S.rail.phase === 'ride') {
    S.rail.t += dt * clamp(34 / Math.max(24, S.rail.length), .16, .62);
    const pt = railPoint(S.rail, Math.min(1, S.rail.t));
    S.vel.copy(pt.clone().sub(S.pos).multiplyScalar(7));
    S.pos.copy(pt).y -= 2.2;
    [0.32, 0.68].forEach((rt, i) => {
      if (!S.rail.ringHit[i] && S.rail.t >= rt) {
        S.rail.ringHit[i] = true; S.gas = 100;
        burst(pt, 0x9fe8ff, 24, 8, .65, 1.5); toast('💨 증기 링 통과 · 부스트!', 1100); vibrate(30);
      }
    });
    if (Math.random() < .65) burst(S.pos.clone().add(V3(0, 1.4, 0)), 0xffffff, 2, 2.5, .4, 1.4);
    if (S.rail.t >= 1) {
      const b = S.rail.bBuilding; cancelRail(true); S.pos.set(b.x + b.w * .18, 0, b.z + b.d * .12); S.pos.y = groundHeight(S.pos) + .15; S.vel.multiplyScalar(.35);
      toast('🏠 하늘 레일 도착!'); updateHud();
    }
  }
  S.vel.addScaledVector(move, (airborne ? 20 : 42) * dt * (gathering ? .25 : 1) * ((S.runHeld||S.keys.ShiftLeft||S.keys.ShiftRight) && !airborne ? 1.85 : 1)); // v69 달리기 버튼

  if (S.wire) {
    const hip = S.pos.clone().add(V3(0, 1.2, 0));
    const to = S.wire.clone().sub(hip);
    const dist = Math.max(.001, to.length());
    const radial = to.clone().divideScalar(dist);           // 앵커 방향
    if (!S.flyTarget) {
      // 🪢 진자 물리: 와이어는 늘어나면 당기고(탄성), 접선 방향 속도는 그대로 남아 흔들려요.
      // 줄 길이보다 멀어지면 스프링+감쇠, 안쪽이면 느슨해져 처지는 느낌.
      S.wireLen = Math.max(7, (S.wireLen || dist) - dt * ((S.gasHeld || S.handGas) ? 11.5 : 1.6));   // 가스면 빠르게 감아 올려 목덜미로 파고들고, 아니면 천천히
      const stretch = dist - S.wireLen;
      S.wireTension = clamp(stretch / 9, -1, 1.6);
      const radialVel = S.vel.dot(radial);
      if (stretch > 0) {
        S.vel.addScaledVector(radial, (stretch * 7.2 - radialVel * 1.65) * dt * 3.4);   // 탄성 복원 + 감쇠
        if (radialVel < -2) S.vel.addScaledVector(radial, -radialVel * Math.min(1, dt * 5.5) * .82);  // 바깥으로 튕기는 성분만 흡수 → 진자
      } else {
        S.vel.addScaledVector(radial, stretch * 1.1 * dt);   // 느슨할 때는 약하게만
      }
      // 옆 입력은 접선 방향으로만 밀어 스윙을 키워요(줄을 거슬러 당기지 않음)
      const tangent = right.clone().addScaledVector(radial, -right.dot(radial));
      if (tangent.lengthSq() > .01) S.vel.addScaledVector(tangent.normalize(), ix * 21 * dt);
      const fwdTangent = f.clone().addScaledVector(radial, -f.dot(radial));
      if (fwdTangent.lengthSq() > .01) S.vel.addScaledVector(fwdTangent.normalize(), iz * 9 * dt);
      S.wirePhase += dt * (2.2 + Math.abs(S.wireTension) * 5);
    } else if (dist > 4) S.vel.addScaledVector(radial, 38 * dt);
    if (S.flyTarget) {
      const desired = to.clone().normalize().multiplyScalar(clamp(dist * 0.85, 16, 34));
      S.vel.lerp(desired, 1 - Math.pow(.0005, dt));   // 선택 건물로 확실히 끌려가요
      S.gas = 100; // 가스 무한
      if (dist < 7 || performance.now() - S.flyTarget.startedAt > 7000) {
        const ft = S.flyTarget; S.flyTarget = null; S.wire = null; wireLine.visible = anchorMark.visible = false;
        S.pos.set(ft.building.x + ft.building.w * .18, 0, ft.building.z + ft.building.d * .12); S.pos.y = groundHeight(S.pos) + .15; S.vel.multiplyScalar(.22);
        selectMark.visible = !!S.rail;
        if (ft.afterRail && S.rail) { S.rail.phase = 'ride'; S.rail.t = 0; toast('🪢 하늘 레일 출발!'); }
        else toast('🏠 건물 도착! 다른 건물을 터치하면 또 날아가요');
        vibrate(35); updateHud();
      }
    } else if (dist < 5.5) toggleWire();
  }
  const gasOn = (S.gasHeld || S.handGas); // 가스 안 떨어짐
  if (gasOn) {
    S.gas = 100;
    const boost = f.clone().multiplyScalar(24); boost.y = 17;
    if (S.wire) boost.add(S.wire.clone().sub(S.pos).normalize().multiplyScalar(18));
    S.vel.addScaledVector(boost, dt);
    if (Math.random() < .75) burst(S.pos.clone().add(V3(rand(-.4, .4), .7, rand(-.4, .4))), 0xffffff, 2, 2.5, .42, 1.5);
  }
  if (!S.flyTarget && !(S.rail && S.rail.phase === 'ride')) S.vel.y -= 27 * dt;
  if (!S.flyTarget) S.vel.multiplyScalar(Math.pow(performance.now() < (S.dashUntil || 0) ? .62 : airborne ? .24 : .015, dt)); // 대시 중엔 마찰을 줄여 먼 거리까지
  const maxSpeed = S.flyTarget ? 36 : S.wire || gasOn ? 40 : 46; // v53 조종 가능한 최고속도
  if (S.vel.length() > maxSpeed) S.vel.setLength(maxSpeed);
  const prevPos = S.pos.clone();
  S.pos.addScaledVector(S.vel, dt);
  S.pos.x = clamp(S.pos.x, -WORLD + 4, WORLD - 4);
  S.pos.z = clamp(S.pos.z, -WORLD + 4, WORLD - 4);
  resolveBuildingCollision(prevPos);
  const gy = groundHeight(S.pos);
  if (S.pos.y <= gy) {
    S.pos.y = gy;
    if (jumpBufferUntil > performance.now() && !S.wire && !S.flyTarget) { jumpBufferUntil = 0; S.vel.y = 15.5; }   // v79 착지 직전 점프 입력 버퍼
    if (S.vel.y < -18) { S.hp = Math.max(0, S.hp - Math.round((-S.vel.y - 18) * .7)); toast('높은 곳에서 떨어졌어요'); updateHud(); if (S.hp <= 0) endGame(false); }
    S.vel.y = Math.max(0, S.vel.y);
    S.gas = 100;
    S.blade = Math.min(100, S.blade + 5 * dt);
  }
  S.pos.y = Math.min(S.pos.y, 105);

  const speed = Math.hypot(S.vel.x, S.vel.z);
  if (speed > 1.2) S.yaw = Math.atan2(S.vel.x, S.vel.z);
  playerMesh.root.position.copy(S.pos);
  playerMesh.root.rotation.y = S.yaw;
  const tNow = performance.now() * .001;
  const bob = airborne ? Math.sin(tNow * 3.1) * .06 : Math.abs(Math.sin(tNow * 9)) * clamp(speed / 14, 0, 1) * .14;
  playerMesh.body.position.y = bob + (sealPrep ? 0.16 + Math.sin(tNow * 3.2) * 0.02 : 0);
  if (playerMesh.line) { const f = hands && hands.followInfo ? hands.followInfo() : null;
    playerMesh.line.userData.handFollow = f && f.on ? { on: true, x: f.x, y: f.y, prepared: !!sealPrep } : null;
    playerMesh.line.userData.sealLev = sealPrep ? 1 : 0;
    if (playerMesh.line.userData.motion) playerMesh.line.userData.motion.chargeLv = titanChg ? clamp((performance.now() - titanChg.t0) / 1200, 0, 1) : 0; }
  // 유연한 몸: 가속·선회·와이어 장력에 늦게 따라오는 기울기(뱅킹)와 탄성 squash
  const accel = S.vel.clone().sub(S.prevVel || S.vel).divideScalar(Math.max(dt, .001)); S.prevVel = S.vel.clone();
  const latAccel = accel.dot(right), fwdAccel = accel.dot(f);
  const leanTarget = clamp(-ix * .24 - latAccel * .011 + (S.wire ? clamp(-S.vel.dot(right) * .016, -.5, .5) : 0), -.72, .72);
  S.lean = (S.lean || 0) + (leanTarget - (S.lean || 0)) * Math.min(1, dt * 5.2);
  const squashTarget = airborne ? clamp(S.vel.y * .010, -.16, .22) : clamp(-fwdAccel * .004, -.1, .12);
  S.squashV = (S.squashV || 0) + ((squashTarget - (S.squash || 0)) * 55 - (S.squashV || 0) * 8.5) * dt;
  S.squash = clamp((S.squash || 0) + S.squashV * dt, -.28, .34);
  playerMesh.body.scale.set(1 - S.squash * .45, 1 + S.squash, 1 - S.squash * .45);
  playerMesh.body.rotation.x = clamp(speed * .012, 0, .55) * (airborne ? 1 : .35) + Math.sin(tNow * 2.3) * .02 + clamp(fwdAccel * .006, -.22, .3) + (S.wire ? clamp(S.wireTension || 0, 0, 1) * .18 : 0);
  playerMesh.body.rotation.z = S.lean + Math.sin(tNow * 1.7) * .025;
  playerMesh.blades.forEach((arm, i) => {
    if (performance.now() - S.slashAt < 220) return; // 베기 모션 유지
    const swing = airborne ? Math.sin(tNow * 2.6 + i * Math.PI) * .38 - .5
      : Math.sin(tNow * 9 + i * Math.PI) * clamp(speed / 12, 0, 1) * .65;
    arm.rotation.x += (swing - arm.rotation.x) * Math.min(1, dt * 10);
  });
  const run = performance.now() * .012;
  // 다리·망토는 몸보다 한 박자 늦게 흔들려요(follow-through)
  const legLag = Math.min(1, dt * 7.5);
  playerMesh.legs[0].rotation.x += ((airborne ? .55 + Math.sin(tNow * 2.4) * .22 : Math.sin(run) * clamp(speed / 12, 0, 1)) - playerMesh.legs[0].rotation.x) * legLag;
  playerMesh.legs[1].rotation.x += ((airborne ? -.35 + Math.cos(tNow * 2.1) * .22 : -Math.sin(run) * clamp(speed / 12, 0, 1)) - playerMesh.legs[1].rotation.x) * legLag;
  playerMesh.cape.rotation.x += ((.28 + clamp(speed * .018, 0, .85) + Math.sin(tNow * 7.3) * .09 + clamp(-S.vel.y * .02, -.25, .45)) - playerMesh.cape.rotation.x) * Math.min(1, dt * 4.6);
  playerMesh.cape.rotation.z += ((Math.sin(tNow * 5.1) * .12 - S.lean * .55) - playerMesh.cape.rotation.z) * Math.min(1, dt * 4.2);
  { // 🥊 피격·막기·반동 진행과 카툰 자세
    if (S.block) { const bl = S.block; bl.t += dt; const fade = Math.max(0, 1 - bl.t / bl.dur);
      S.pos.x += bl.vx * fade * dt; S.pos.z += bl.vz * fade * dt;
      if (Math.random() < dt * (titanCalm() === 'quiet' ? 7 : 18)) burst(S.pos.clone().add(V3(-bl.dx * .8, .25, -bl.dz * .8)), 0xd8cbb2, 2, 4, .45, 1.2);
      if (bl.t >= bl.dur) S.block = null; }
    if (S.recoilT > 0) S.recoilT = Math.max(0, S.recoilT - dt);
    const ph = S.phys;
    if (ph) { ph.t += dt;
      const gh = groundHeight(S.pos);
      if (ph.tier >= 1 && !ph.down && S.pos.y <= gh + .4 && Math.random() < dt * (titanCalm() === 'quiet' ? 6 : 16)) burst(S.pos.clone().add(V3(-ph.dx * .8, .25, -ph.dz * .8)), 0xe0d2b4, 2, 4, .45, 1.2);
      if (ph.tier === 2 && !ph.down && ph.t > .45 && S.pos.y <= gh + .5) { ph.down = .0001; ph.t = 0; if (titanCalm() !== 'quiet') burst(S.pos.clone().add(V3(0, .3, 0)), 0xe8dcc4, 12, 7, .6, 1.5); mangaWord('쿠당 !', false); }
      const rel = Math.atan2(ph.dx, ph.dz) - S.yaw, back = -Math.cos(rel), sideK = Math.sin(rel);
      if (ph.down) { ph.down += dt; const k = clamp(ph.down / .95, 0, 1), lie = Math.sin(Math.min(1, k * 1.25) * Math.PI * .5) * (k > .62 ? Math.max(0, 1 - (k - .62) / .38) : 1);
        playerMesh.body.rotation.x += back * 1.32 * lie; playerMesh.body.rotation.z += sideK * 1.1 * lie + Math.sin(k * Math.PI * 2) * .35 * lie;
        playerMesh.cape.rotation.x += 1.1 * lie;
        if (ph.down >= .95) S.phys = null; }
      else { const k = Math.sin(clamp(ph.t / Math.max(.01, ph.dur), 0, 1) * Math.PI);
        const lean = (ph.tier === 0 ? .22 : ph.block ? .5 : ph.recoil ? .42 : .55) * k;
        playerMesh.body.rotation.x += back * lean; playerMesh.body.rotation.z += sideK * lean * .8;
        playerMesh.cape.rotation.x += (ph.recoil ? 1.15 : .55) * k;   // 파동에 망토가 날려요
        playerMesh.blades.forEach((arm, i) => { arm.rotation.z += (i ? -1 : 1) * .7 * k; });
        if (ph.t >= ph.dur && !S.block) S.phys = null; }
    }
  }
  if (speed > 30) speedLinesFx(clamp(speed / 70, 0.4, 1), 380); // 빠르게 날면 속도선 (공통 모듈)
  if (speed > 46) speedLines(true);

  if (S.wire) {
    // 곡선 와이어: 느슨하면 처지고(sag), 팽팽하면 곧게 + 미세 진동. 두 줄이 서로 다른 위상으로 흔들려요.
    const a = wireGeo.attributes.position.array;
    const slack = clamp(1 - Math.max(0, S.wireTension || 0), .08, 1);
    const sideVec = V3(Math.cos(S.yaw), 0, -Math.sin(S.yaw));
    let ptr = 0;
    for (let w = 0; w < 2; w++) {
      const hip = S.pos.clone().addScaledVector(sideVec, w ? .45 : -.45).add(V3(0, 1.05, 0));
      const mid = hip.clone().lerp(S.wire, .5);
      mid.y -= slack * clamp(hip.distanceTo(S.wire) * .11, .4, 5.2);
      mid.addScaledVector(sideVec, Math.sin(S.wirePhase * 2.1 + w * 2.4) * slack * 1.15);
      mid.x += Math.sin(S.wirePhase * 3.7 + w) * slack * .35;
      let prev = hip;
      for (let i = 1; i <= WIRE_SEG; i++) {
        const t = i / WIRE_SEG;
        const pt = hip.clone().multiplyScalar((1 - t) * (1 - t)).addScaledVector(mid, 2 * (1 - t) * t).addScaledVector(S.wire, t * t);
        a.set([prev.x, prev.y, prev.z, pt.x, pt.y, pt.z], ptr); ptr += 6; prev = pt;
      }
    }
    wireGeo.attributes.position.needsUpdate = true;
    anchorMark.scale.setScalar(1 + Math.sin(performance.now() * .012) * .25 + Math.max(0, S.wireTension || 0) * .3);
  }

  if (performance.now() < S.barrierUntil && Math.random() < .7) burst(S.pos.clone().add(V3(rand(-1.6, 1.6), rand(.4, 3), rand(-1.6, 1.6))), 0x57b6ff, 2, 2, .45, 1.3);
  selectMark.rotation.z += dt * 1.6;
  const camDist = (14.5 + clamp(speed * .1, 0, 5.5)) * S.camZoom;
  playerMesh.root.visible = !S.fp;
  if (S.fp) {
    const eye = S.pos.clone().add(V3(0, 1.72, 0));
    camera.position.copy(eye);
    if (S.shake > 0) { camera.position.x += rand(-S.shake, S.shake) * .16; camera.position.y += rand(-S.shake, S.shake) * .1; S.shake = Math.max(0, S.shake - dt * 4); }
    const cp = Math.cos(S.camPitch);
    camera.lookAt(eye.clone().add(V3(-Math.sin(S.camYaw) * cp * 12, Math.sin(S.camPitch) * 12, -Math.cos(S.camYaw) * cp * 12)));
    S.cameraKick = Math.max(0, S.cameraKick - dt * 2.1);
    camera.fov = 62 + clamp(speed * .3, 0, 14) + S.cameraKick * 9; camera.updateProjectionMatrix();
    return;
  }
  // 시선 방향은 모험·마법대결과 동일: 위로 끌면(camPitch↑) 카메라가 낮아지고 보는 곳이 올라가 하늘을 봐요.
  // 예전엔 camPitch↑일 때 카메라가 올라가 시선이 아래로 가는 반대 방향이었어요.
  const camEl = clamp(.49 - (S.camPitch - .18) * .88, -.72, 1.38);
  const camPos = S.pos.clone().add(V3(
    Math.sin(S.camYaw) * Math.cos(camEl) * camDist,
    Math.sin(camEl) * camDist,
    Math.cos(S.camYaw) * Math.cos(camEl) * camDist,
  ));
  camPos.y = Math.max(camPos.y, groundHeight(camPos) + 1.6, S.camPitch > .75 ? S.pos.y - 6 : S.pos.y + 2.2);
  for (let i = 1; i <= 10; i++) { // 카메라와 캐릭터 사이 지붕이 시야를 막으면 카메라를 들어 올려요
    const t = i / 10, sample = S.pos.clone().lerp(camPos, t), roofY = groundHeight(sample);
    if (sample.y < roofY + 1.7) camPos.y += Math.min(20, (roofY + 1.9 - sample.y) / Math.max(t, .22));
  }
  if (camera.position.distanceTo(camPos) > 42) camera.position.copy(camPos); // 순간이동·착지 뒤 건물 속을 지나오지 않게
  else camera.position.lerp(camPos, 1 - Math.pow(.00001, dt));
  if (S.shake > 0) {
    camera.position.x += rand(-S.shake, S.shake) * .35; camera.position.y += rand(-S.shake, S.shake) * .2;
    S.shake = Math.max(0, S.shake - dt * 4); // v67
  }
  camera.lookAt(S.pos.clone().add(V3(0, 2.6 + (S.camPitch - .18) * 15, 0)).addScaledVector(f, 5.5));
  S.cameraKick = Math.max(0, S.cameraKick - dt * 2.1);
  camera.fov = 58 + clamp(speed * .28, 0, 13) + S.cameraKick * 9; camera.updateProjectionMatrix();
}

function updateHud() {
  $('villageFill').style.width = (S.village / S.villageMax * 100) + '%';
  $('villageText').textContent = `${Math.ceil(S.village)} / ${S.villageMax}`;
  $('waveText').textContent = `${S.stage}스테이지/4 · ${STAGES[S.stage - 1].name}`;
  const alive = titans.filter((t) => !t.dead).length;
  $('titanText').textContent = `남은 거인 ${S.totalTitans - S.kills}/12 · 처치 ${S.kills}`;
  $('hpText').textContent = Math.ceil(S.hp);
  $('bladeFill').style.width = S.blade + '%';
  const cells = Math.floor(S.ki / 25);
  $('kiCells').textContent = '▰'.repeat(cells) + '▱'.repeat(4 - cells);
  $('kiText').textContent = `${Math.floor(S.ki)}/100${S.kiCombo > 0 ? ` · 연속 ${S.kiCombo}회` : ''}`;
  const db = $('domainBtn');
  db.querySelector('span').textContent = S.ki >= 100 ? '영역전개 · 발동 가능!' : '영역전개 · 기 풀충전';
  db.classList.toggle('ready', S.ki >= 100);
  const now = performance.now();
  updateMarkers(now);
  for (const sk of TEN_SKILLS) {
    const b = skillButtons.get(sk.key); if (!b) continue;
    b.classList.toggle('cd', (S.skillCd[sk.key] || 0) > now);
    b.classList.toggle('noKi', S.kiCombo <= 0 && S.ki < (SKILL_KI[sk.key] || 0));
  }
}


function updateMarkers(now) {
  const warn = $('spawnWarn'), mark = $('napeMark'); if (!warn || !mark) return;
  const t = (S.playing && !S.over && !S.transition) ? nearestTitan(999) : null;
  if (!t) { warn.classList.remove('on'); mark.classList.remove('on'); return; }
  // 거인 방향 화살표: 화면 기준 상대 방향
  const dx = t.pos.x - S.pos.x, dz = t.pos.z - S.pos.z;
  const bearing = Math.atan2(dx, dz), rel = bearing - (S.camYaw + Math.PI);
  const dist = Math.round(Math.hypot(dx, dz));
  warn.innerHTML = `<span style="display:inline-block;transform:rotate(${(-rel * 180 / Math.PI).toFixed(0)}deg)">⬆</span> 거인 ${dist}m`;
  warn.classList.toggle('on', dist > 55 || now < (S.spawnWarnUntil || 0));
  // 목덜미 약점 화면 마커
  const nape = new THREE.Vector3(); t.mesh.nape.getWorldPosition(nape);
  const v = nape.clone().project(camera);
  const onScreen = v.z < 1 && Math.abs(v.x) < .96 && Math.abs(v.y) < .92;
  mark.classList.toggle('on', onScreen && dist < 170);
  if (onScreen) { mark.style.left = ((v.x * .5 + .5) * innerWidth) + 'px'; mark.style.top = ((-v.y * .5 + .5) * innerHeight) + 'px';
    mark.textContent = dist < 26 ? '🎯 목덜미!' : '🎯'; }
}

/* ---------- 음성: 와이어/가스/베기/대시 ---------- */
let voiceOn = false, recognition = null, lastVoiceAt = 0, lastVoiceKey = '';
const TITAN_EXTRA = [
  ['gather', /기모으기|기모아|기모|충전/, '기모으기'], ['link', /건물잇기|잇기모드|잇기/, '건물 잇기'],
  ['flymode', /건물로날기|날기모드/, '건물로 날기'], ['wire', /와이어|갈고리|고정|와이야/, '와이어'],
  ['slash', /목덜미|참격/, '베기'], ['gas', /가스|분사|상승/, '가스'],
];
function voiceCommand(cands, isFinal = true) { // 후보 전부 점수화(공유 파서) — 반환: 실행 여부
  const list = (Array.isArray(cands) ? cands : [cands]).map((c) => typeof c === 'string' ? { text: c, confidence: 0 } : c).filter((c) => c && c.text);
  if (!list.length) return false;
  const allowed = ['barrier','fire','frost','meteor','blackhole','voidgrip','kon','sinkhole','bigslash','aptdrop','tidal','runebeam','firewave','terra','domain','dash','slow'];
  const r = parseVoiceCandidates(list, allowed);
  // 거인 전용 명령도 같은 점수판에 올려 비교해요
  let extra = null;
  list.forEach((c, rank) => { const t = String(c.text).replace(/\s/g, '');
    for (const [k, re, label] of TITAN_EXTRA) if (re.test(t)) {
      const score = 88 + Math.max(0, 4 - rank) * 1.5;
      if (!extra || score > extra.score) extra = { key: k, score, label, text: c.text };
    } });
  const useExtra = extra && (!r.key || extra.score > r.score + 4);
  const hit = useExtra ? extra : r;
  const shown = hit.text || list[0].text;
  $('voiceText').textContent = `🎙️ “${shown}”${hit.key ? ' → ' + (hit.label || VOICE_LABEL[hit.key] || hit.key) + (r.ambiguous && !useExtra ? ' ? 애매해요' : r.confirm && !useExtra ? ' ✓확인' : '') : ''}`;
  if (!hit.key || (r.ambiguous && !useExtra)) return false;
  if (!isFinal && hit.score < 68) return false;   // v61 부분 인식 더 빨리 실행
  if (isFinal && hit.score < 50) return false;
  const now = performance.now();
  if (hit.key === lastVoiceKey && now - lastVoiceAt < 450) return true; // 부분→최종 중복 방지
  lastVoiceKey = hit.key; lastVoiceAt = now;
  const NUM = { shadow:18, barrier:0, fire:1, frost:2, meteor:3, blackhole:4, voidgrip:5, kon:6, sinkhole:7, bigslash:8, aptdrop:9, tidal:10, runebeam:11, firewave:12, terra:13, shadow:18 };
  if (hands && hands.confirmSealVoice && sealPrep && sealPrep.key === hit.key && hands.confirmSealVoice(hit.key)) return true;
  if (hit.key === 'slow') toggleSlow(true);
  else if (hit.key === 'domain') castDomain();
  else if (hit.key === 'dash') dash();
  else if (hit.key === 'gather') { S.gatherHeld = true; setTimeout(() => { S.gatherHeld = false; }, 1600); }
  else if (hit.key === 'link') setTapMode('link');
  else if (hit.key === 'flymode') setTapMode('fly');
  else if (hit.key === 'wire') toggleWire();
  else if (hit.key === 'slash') slash();
  else if (hit.key === 'gas') { S.gasHeld = true; setTimeout(() => { S.gasHeld = false; }, 950); }
  else if (hit.key in NUM) castSkill(NUM[hit.key]);
  else return false;
  return true;
}
async function toggleVoice() {
  const btn = $('voiceBtn');
  if (voiceOn) {
    voiceOn = false; btn.classList.remove('on'); try { Sfx.setMicDuck(false); } catch (e) {}
    try { recognition && recognition.abort(); } catch (e) { try { recognition && recognition.stop(); } catch (e2) {} }
    try { (window.FarmNativeVoice || parent.FarmNativeVoice)?.stop(); } catch (e) {}
    $('voiceText').textContent = ''; return;
  }
  const native = window.FarmNativeVoice || (() => { try { return parent.FarmNativeVoice; } catch (e) { return null; } })();
  if (native) {
    window.__farmVoiceResult = (text, isFinal) => { if (voiceOn) voiceCommand(text, isFinal !== false); };
    try { parent.__farmVoiceResult = window.__farmVoiceResult; } catch (e) {}
    try {
      if (native.start() === false) throw new Error('unsupported');
      voiceOn = true; btn.classList.add('on'); try { Sfx.setMicDuck(true); } catch (e) {} toast('음성 켜짐 · “슬로우 / 결계·1번~13번 / 영역전개 / 와이어 / 베기”'); return;
    } catch (e) { /* 웹 인식으로 이어서 시도 */ }
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('이 기기에서는 음성 인식을 쓸 수 없어요 · 버튼/손으로 조작해 주세요', 2800); return; }
  // v65 음악 끊김 방지: getUserMedia로 마이크를 미리 열지 않아요(오디오 포커스/BT 전환으로 음악이 멈춤).
  // 인식기가 직접 권한을 묻고, 거부하면 onerror에서 알려요.
  try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) {}
  recognition = new SR();
  recognition.lang = 'ko-KR'; recognition.continuous = true; recognition.interimResults = true; recognition.maxAlternatives = 5;
  recognition.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const cands = [...e.results[i]].map((r) => ({ text: r.transcript, confidence: r.confidence || 0 }));
      recognition._heard = true; voiceCommand(cands, e.results[i].isFinal); // 후보 5개 동시 점수화 + 부분 인식 조기 실행
    }
  };
  recognition.onend = () => { if (voiceOn) { const w = recognition._heard ? 150 : (recognition._wait || 400); recognition._heard = false; recognition._wait = Math.min(3200, (recognition._wait || 400) * 1.9 + 250); setTimeout(() => { if (voiceOn) try { recognition.start(); } catch (e) {} }, w); } }; // v68 조용하면 간격 늘려 띠롱 줄이기
  recognition.onerror = (e) => { if (e.error === 'not-allowed') { voiceOn = false; btn.classList.remove('on'); toast('마이크 권한이 꺼져 있어요'); } };
  voiceOn = true; btn.classList.add('on'); try { Sfx.setMicDuck(true); } catch (e) {} recognition.start();
  toast('음성 켜짐 · “슬로우 / 결계·1번~13번 / 영역전개 / 와이어 / 베기”');
}
$('voiceBtn').addEventListener('click', toggleVoice);

/* ---------- 손 조작: 기존 battle 손 인식 재사용 ---------- */
let hands = null, handOn = false, sealPrep = null;
function setupHands() {
  if (hands) return hands;
  hands = createHands({
    rightHandSkills: true,
    frameMs: () => 16,
    onLog: (msg) => { $('handState').textContent = msg; },
    onCam: (kind, msg) => { if (msg) toast(msg, 3000); },
    onLoad: (slot) => {
      if (!S.playing) return;
      if (slot === 0) toggleWire();
      else if (slot === 1) { S.handGas = true; setTimeout(() => { S.handGas = false; }, 900); }
      else if (slot === 2) slash();
      else if (slot === 3) dash();
    },
    onCast: () => slash(),
    onWard: () => toggleSlow(true), // 손 결계 동작 = 슬로우
    onDash: () => { if (!S.wire) toggleWire(); S.handGas = true; setTimeout(() => { S.handGas = false; }, 800); },
    onFly: (on) => { S.handGas = !!on; },
    onGather: (on) => { S.gatherHand = !!on; },
    onSeal: (e) => {
      const NUM = { barrier: 0, fire: 1, sinkhole: 7, bigslash: 8 };
      if (e.kind === 'prepare') { sealPrep = e; toast(`${e.pose} 수인 · ${e.em} ${e.kr} 준비 — 밀거나 이름 외치면 시전!`, 1500); if (window.mangaSfx) mangaSfx(`${e.kr} !`); }
      else if (e.kind === 'cast') { sealPrep = null; if (window.mangaFx) mangaFx(e.kr, e.power >= .85 ? 1 : .6); if (e.seal !== 'fist' && NUM[e.key] !== undefined) castSkill(NUM[e.key], e.power); }
      else if (e.kind === 'cancel' && sealPrep && sealPrep.seal === e.seal) sealPrep = null;
    },
    onState: (st) => {
      const r = st.right, l = st.left;
      const h = r.present ? r : l;
      $('handState').textContent = handOn
        ? (h.present ? `손가락 ${h.fingers}개 · 1와이어 2가스 3베기 4대시` : '손을 보여 주세요')
        : '손 조작 꺼짐';
    },
  });
  hands.video($('handVideo'));
  hands.overlay($('handOverlay'));
  return hands;
}
$('handBtn').addEventListener('click', async () => {
  const h = setupHands();
  handOn = await h.toggle();
  $('handBtn').classList.toggle('on', handOn);
  $('handBox').classList.toggle('on', handOn);
  if (handOn) toast('손 켜짐 · 오른손 1 와이어 · 2 가스 · 3 베기 · 4 대시 · 👍 하늘날기(가스) · 🤟 대시', 3200);
});

/* ---------- 시작/종료/루프 ---------- */
function resetGame(stageArg, opts = {}) {
  const stage = clamp(stageArg || loadProgress().stage || 1, 1, 4);
  for (const t of titans) scene.remove(t.mesh.root);
  titans.length = 0; particles.forEach((p) => scene.remove(p.mesh)); particles.length = 0;
  skillShots.forEach((sh) => scene.remove(sh.group)); skillShots.length = 0;
  vfxShots.forEach((sh) => sh.dispose && sh.dispose()); vfxShots.length = 0; vfx.clear();
  fxMeshes.forEach((f) => scene.remove(f.mesh)); fxMeshes.length = 0;
  resetBuildings();
  Object.assign(S, {
    playing: true, over: false, wave: stage, stage, storyStage: stage, transition: null,
    kills: (stage - 1) * 3, spawnedTotal: (stage - 1) * 3, grabbed: null, eaten: false,
    village: opts.keepVillage ?? S.villageMax, hp: opts.keepHp ?? 100, gas: 100, blade: 100,
    pos: V3(0, 2, 58), vel: V3(), wire: null, gasHeld: false, handGas: false, spawnLeft: 0, camYaw: Math.PI, camPitch: .18,
    ki: 75, kiCombo: 0, domainUsed: 0, barrierUntil: 0, skillCd: {}, gatherHeld: false, gatherHand: false, cameraKick: 0, linkA: null, flyTarget: null, rail: null, slowUntil: 0, slowCdUntil: 0, lockTitan: null,
  });
  wireLine.visible = anchorMark.visible = false; railLine.visible = selectMark.visible = false; railRings.forEach((r) => { r.visible = false; });
  $('startPanel').style.display = 'none'; $('endPanel').hidden = true;
  applyStageTheme(stage); saveProgress({ stage });
  camera.position.set(0, 64, WORLD + 90); S.shake = 0; S.cameraKick = 0; S.last = performance.now(); // 벽 너머에서 새 마을을 보며 시작(떨림 방지 초기화)
  startWave(); updateHud(); refreshStageSelect();
}
function endGame(won) {
  if (S.over) return;
  S.over = true; S.playing = false;
  $('endTitle').textContent = won ? '🏆 최종 벽을 지켰어요! 벽 밖 세상이 열렸어요!' : (S.eaten ? '👹 잡아먹혔어요…' : (S.hp <= 0 ? '쓰러졌어요…' : '마을이 무너졌어요…'));
  $('endText').textContent = won ? `4개 마을·벽을 모두 지켰어요 · 거인 12/12마리 처치` : `${S.stage}스테이지 · ${STAGES[S.stage - 1].name}에서 멈췄어요 · 거인 ${S.kills}/12마리 처치 — 이 스테이지부터 다시 도전할 수 있어요`;
  $('restartBtn').textContent = won ? '↻ 처음부터 다시 진격' : `↻ ${S.stage}스테이지 다시 도전`;
  if (won) cheer(); refreshStageSelect();
  $('endPanel').hidden = false;
  vibrate([80, 50, 120]);
}
function closeMode() {
  try { hands && hands.stop(); } catch (e) {}
  if (voiceOn) toggleVoice();
  parent.postMessage({ type: 'hs-close' }, '*');
}
function refreshStageSelect() {
  const prog = loadProgress(); const box = $('stageSelect'); if (!box) return;
  box.innerHTML = '';
  STAGES.forEach((th, i) => {
    const b = document.createElement('button'); const n = i + 1;
    b.textContent = n <= prog.unlocked ? `${n}. ${th.name}` : `🔒 ${n}. ???`;
    b.disabled = n > prog.unlocked; b.className = 'stage-btn' + (n === prog.stage ? ' cur' : '');
    b.addEventListener('click', () => resetGame(n));
    box.appendChild(b);
  });
  const cont = prog.cleared ? 4 : Math.max(prog.stage, prog.unlocked);
  $('startBtn').textContent = cont > 1 ? `▶ 이어하기 · ${cont}스테이지 ${STAGES[cont - 1].name}` : '▶ 진격 시작 · 1스테이지';
  $('startBtn').dataset.stage = cont;
}
$('startBtn').addEventListener('click', () => resetGame(Number($('startBtn').dataset.stage) || loadProgress().stage));
$('freshBtn')?.addEventListener('click', () => { saveProgress({ unlocked: 1, stage: 1, cleared: false }); resetGame(1); });
$('restartBtn').addEventListener('click', () => resetGame(S.over && S.kills >= S.totalTitans ? 1 : S.stage));
$('endFreshBtn')?.addEventListener('click', () => { saveProgress({ unlocked: 1, stage: 1, cleared: false }); resetGame(1); });
$('closeBtn').addEventListener('click', closeMode);
$('panelClose').addEventListener('click', closeMode);
$('endClose').addEventListener('click', closeMode);
addEventListener('message', (e) => { if (e.data && e.data.type === 'hs-join' && !S.playing) resetGame(loadProgress().stage); });

playerMesh.root.position.copy(S.pos);
camera.position.set(0, 11, 40); camera.lookAt(0, 5, 58);
updateHud();

function loop(nowMs) {
  requestAnimationFrame(loop);
  let dt = clamp((nowMs - S.last) / 1000, 0, .05); S.last = nowMs;
  if (titanHitstop > 0) { titanHitstop -= dt; dt *= 0.18; }   // ① 히트스톱: 잠깐 멈칫
  S.shake *= shakeScale();
  if (S.transition) {
    const k = clamp((nowMs - S.transition.t0) / 3600, 0, 1);
    // 성문이 열리고 카메라가 벽을 넘어 다음 마을을 향해 날아가요
    if (townMeshes.gateL) { townMeshes.gateL.position.x = -6.6 - k * 15; townMeshes.gateR.position.x = 6.6 + k * 15; }
    const from = V3(0, 16, 120), over = V3(0, 74, WORLD + 40), to = V3(0, 30, WORLD + 130);
    const p = k < .5 ? from.clone().lerp(over, k * 2) : over.clone().lerp(to, (k - .5) * 2);
    camera.position.lerp(p, .06); camera.lookAt(0, 14, 0);
    playerMesh.root.position.copy(S.pos);
    updateParticles(dt); vfx.update(dt); updateFx(dt);
    if (nowMs >= S.transition.until) finishAdvance();
    renderer.render(scene, camera); return;
  }
  if (S.playing && !S.over) {
    const slow = isSlow();
    updatePlayer(dt * (slow ? .72 : 1));       // 플레이어는 덜 느려져 조준 가능
    updateTitans(dt * (slow ? .26 : 1), nowMs); // 거인은 크게 느려짐
    updateSkillShots(dt * (slow ? .55 : 1));
    stepTitanCharge(dt);
    vfx.update(dt * (slow ? .55 : 1));
    for (let i = vfxShots.length - 1; i >= 0; i--) if (!vfxShots[i].update(dt * (slow ? .55 : 1))) { vfxShots[i].dispose && vfxShots[i].dispose(); vfxShots.splice(i, 1); }
    updateFx(dt * (slow ? .55 : 1));
    if ((nowMs | 0) % 3 === 0) updateHud();
  } else {
    // 시작 화면에서도 큰 맵과 거인 실루엣이 보이게 천천히 둘러봐요.
    const a = nowMs * .000045;
    camera.position.set(Math.sin(a) * 92, 34 + Math.sin(nowMs * .0002) * 5, Math.cos(a) * 92);
    camera.lookAt(0, 12, 0);
    playerMesh.root.position.copy(S.pos);
  }
  if (S.playing && nowMs < S.introUntil) { // v61 인트로 떨림 수정: 프레임률 무관 고정 궤도 + 흔들림 0
    const raw = 1 - clamp((S.introUntil - nowMs) / 2600, 0, 1);
    const k = raw * raw * (3 - 2 * raw);
    S.shake = 0; S.cameraKick = 0;
    camera.position.set(0, 64 - k * 40, WORLD + 90 - k * (WORLD + 52));
    camera.lookAt(0, 16, 0);
  }
  weave.update(dt, { fp: S.fp && S.playing ? 1 : 0, charging: !!titanChg, key: titanChg ? titanChg.key : '',
    level: titanChg ? clamp((performance.now() - titanChg.t0) / 1200, 0, 1) : 0,
    hand: (handOn && hands && hands.chargeInfo && hands.chargeInfo()) ? (() => { const ci = hands.chargeInfo(); return { on: true, x: ci.ax || 0, y: ci.ay || 0, spread: clamp(0.5 + (ci.depth || 0) * 0.35, 0, 1) }; })() : null,
    moving: !!(S.vel && S.vel.length() > 4) });
  { const xh = $('titanXh'); if (xh) { const k = 1 - Math.exp(-dt * 14); titanAimRet.x += (titanAimRet.tx - titanAimRet.x) * k; titanAimRet.y += (titanAimRet.ty - titanAimRet.y) * k;
      xh.style.opacity = S.playing && !S.over ? '1' : '0';
      xh.classList.toggle('lock', !!(S.playing && skillTargetPoint().locked));
      xh.style.transform = `translate(${Math.round(titanAimRet.x * innerWidth * .5)}px,${Math.round(titanAimRet.y * innerHeight * .5)}px)`; } }
  updateParticles(dt * (isSlow() ? .4 : 1));
  if (!(S.playing && !S.over)) vfx.update(dt);
  if (!(S.playing && !S.over)) updateFx(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);

/* 테스트/디버그용 작은 문 */
window.TitanDebug = { STAGES, applyStageTheme, loadProgress, saveProgress, beginAdvance, showStory, startStage, playerBuilding, grabPlayer, escapeGrab, MAP_SEED, S, camera, weave, setFp, titanZoom, titans, buildings, skillShots, fxMeshes, resetGame, resetBuildings, damageBuildings, groundHeight, roofHeightAt, toggleWire, slash, dash, spawnTitan, voiceCommand, castSkill, beginTitanCharge, releaseTitanCharge, castDomain, tapBuilding, flyToBuilding, startRail, setTapMode, pickBuilding, toggleSlow, isSlow, nearestTitan, hurtTitan, WORLD };
refreshStageSelect(); applyStageTheme(loadProgress().stage);
if (new URLSearchParams(location.search).has('autostart')) resetGame(Number(new URLSearchParams(location.search).get('stage')) || loadProgress().stage);
