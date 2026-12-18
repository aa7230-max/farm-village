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
scene.fog = new THREE.Fog(0xa8d8ea, 190, 420);
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 600);
scene.add(new THREE.HemisphereLight(0xcfefff, 0x7a9a5a, 0.72));
const sun = new THREE.DirectionalLight(0xfff2d8, 0.92); sun.position.set(60, 90, 40); scene.add(sun);
const boomLight = new THREE.PointLight(0xff8a2a, 0, 70, 1.6); boomLight.position.set(0, 12, 0); scene.add(boomLight); // 고정 1개 재사용

const M = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
/* ── 절차 질감 텍스처 (파일 0, 캔버스로 그림) — 도형 느낌 제거 ──
   벽돌·기와·자갈·잔디·돌·나무결·잎·바위를 그려서 평면 색 도형이
   실제 재질처럼 보이게 해요. 전부 256px 캔버스라 용량 증가가 없어요. */
function makeTex(draw, rx = 1, ry = 1) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d'); draw(g, 256);
  const tx = new THREE.CanvasTexture(cv);
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(rx, ry);
  tx.anisotropy = 8; if (THREE.sRGBEncoding) tx.encoding = THREE.sRGBEncoding;
  return tx;
}
function grain(g, S, cols, n, aMax = 0.16, sz = 3) {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = 0.04 + rnd() * aMax;
    g.fillStyle = cols[(rnd() * cols.length) | 0];
    const w = 1 + rnd() * sz;
    g.fillRect(rnd() * S, rnd() * S, w, w * (0.5 + rnd()));
  }
  g.globalAlpha = 1;
}
const TEX = {};
TEX.grass = makeTex((g, S) => {
  g.fillStyle = '#79a855'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    g.strokeStyle = ['#5d8f3e', '#8fbf63', '#a8cc77', '#4e7d34'][(rnd() * 4) | 0];
    g.globalAlpha = 0.35 + rnd() * 0.5; g.lineWidth = 1.4;
    const x = rnd() * S, y = rnd() * S;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + rr(-3, 3), y - rr(4, 10)); g.stroke();
  }
  g.globalAlpha = 1; grain(g, S, ['#6b9a48', '#93bd68'], 500, 0.12, 5);
}, 26, 26);
TEX.cobble = makeTex((g, S) => {
  g.fillStyle = '#8a7558'; g.fillRect(0, 0, S, S);
  const cell = 42;
  for (let y = -1; y < S / cell + 1; y++) for (let x = -1; x < S / cell + 1; x++) {
    const cx = x * cell + (y % 2 ? cell / 2 : 0) + rr(-3, 3), cy = y * cell + rr(-3, 3);
    const tone = ['#b49b74', '#a68d64', '#c2aa82', '#9a8260', '#bfae8e'][(rnd() * 5) | 0];
    g.fillStyle = tone;
    g.beginPath(); g.ellipse(cx, cy, cell * 0.46, cell * 0.4, rr(-0.3, 0.3), 0, 7); g.fill();
    g.fillStyle = 'rgba(255,244,214,.28)';
    g.beginPath(); g.ellipse(cx - 5, cy - 6, cell * 0.26, cell * 0.16, -0.5, 0, 7); g.fill();
    g.strokeStyle = 'rgba(70,54,34,.45)'; g.lineWidth = 2;
    g.beginPath(); g.ellipse(cx, cy, cell * 0.46, cell * 0.4, 0, 0, 7); g.stroke();
  }
  grain(g, S, ['#7a6547', '#d8c49c'], 700, 0.14, 3);
}, 16, 16);
TEX.plaster = makeTex((g, S) => {
  g.fillStyle = '#f3e5c8'; g.fillRect(0, 0, S, S);
  grain(g, S, ['#e2cda4', '#fff6de', '#d4ba8c'], 1800, 0.13, 4);
  // 벽돌이 비치는 부분 + 금
  for (let i = 0; i < 26; i++) {
    g.globalAlpha = 0.1 + rnd() * 0.16; g.fillStyle = '#b06a48';
    g.fillRect(rnd() * S, rnd() * S, rr(18, 42), rr(8, 14));
  }
  g.globalAlpha = 0.35; g.strokeStyle = '#9a7f58'; g.lineWidth = 1.2;
  for (let i = 0; i < 9; i++) {
    let x = rnd() * S, y = rnd() * S; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += rr(-14, 14); y += rr(6, 20); g.lineTo(x, y); }
    g.stroke();
  }
  g.globalAlpha = 1;
  // 목조 골조 (반목조 주택 느낌)
  g.fillStyle = 'rgba(96,64,36,.9)';
  g.fillRect(0, 0, 14, S); g.fillRect(S - 14, 0, 14, S); g.fillRect(S / 2 - 7, 0, 14, S);
  g.fillRect(0, 0, S, 14); g.fillRect(0, S - 14, S, 14); g.fillRect(0, S / 2 - 6, S, 12);
  g.save(); g.translate(S / 4, S * 0.75); g.rotate(0.7); g.fillRect(-7, -S * 0.32, 14, S * 0.64); g.restore();
  g.save(); g.translate(S * 0.75, S * 0.25); g.rotate(-0.7); g.fillRect(-7, -S * 0.32, 14, S * 0.64); g.restore();
}, 1, 1);
TEX.roof = makeTex((g, S) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S);
  const rowH = 32, colW = 32;
  for (let y = 0; y < S / rowH + 1; y++) for (let x = -1; x < S / colW + 1; x++) {
    const cx = x * colW + (y % 2 ? colW / 2 : 0), cy = y * rowH;
    const grad = g.createLinearGradient(cx, cy, cx + colW, cy);
    grad.addColorStop(0, '#c9c9c9'); grad.addColorStop(0.45, '#f4f4f4'); grad.addColorStop(1, '#a8a8a8');
    g.fillStyle = grad;
    g.beginPath(); g.arc(cx + colW / 2, cy + rowH, colW / 2, Math.PI, 0); g.lineTo(cx + colW, cy + rowH + 8); g.lineTo(cx, cy + rowH + 8); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(60,30,20,.4)'; g.lineWidth = 2; g.stroke();
  }
  grain(g, S, ['#bdbdbd', '#e8e8e8'], 500, 0.12, 3);
}, 3, 2);
TEX.stone = makeTex((g, S) => {
  g.fillStyle = '#8f867a'; g.fillRect(0, 0, S, S);
  const rowH = 42;
  for (let y = 0; y < S / rowH + 1; y++) {
    let x = (y % 2) * -34;
    while (x < S) {
      const w = rr(52, 92);
      g.fillStyle = ['#a79d8e', '#9a9082', '#b3aa9a', '#8d8478'][(rnd() * 4) | 0];
      g.fillRect(x + 3, y * rowH + 3, w - 6, rowH - 6);
      g.fillStyle = 'rgba(255,250,235,.2)'; g.fillRect(x + 3, y * rowH + 3, w - 6, 6);
      g.fillStyle = 'rgba(50,44,36,.25)'; g.fillRect(x + 3, (y + 1) * rowH - 9, w - 6, 6);
      x += w;
    }
  }
  grain(g, S, ['#6f675c', '#c4bba9'], 1300, 0.15, 3);
}, 3, 1.4);
TEX.wood = makeTex((g, S) => {
  g.fillStyle = '#8a5f36'; g.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 42) {
    g.fillStyle = ['#96683c', '#7d552f', '#a06e40'][(rnd() * 3) | 0];
    g.fillRect(x, 0, 40, S);
    for (let i = 0; i < 22; i++) {
      g.strokeStyle = rnd() < 0.5 ? 'rgba(90,56,26,.5)' : 'rgba(190,140,84,.45)';
      g.lineWidth = 1 + rnd() * 1.6;
      const lx = x + 3 + rnd() * 36;
      g.beginPath(); g.moveTo(lx, 0);
      g.bezierCurveTo(lx + rr(-4, 4), S * 0.33, lx + rr(-4, 4), S * 0.66, lx + rr(-3, 3), S); g.stroke();
    }
    g.fillStyle = 'rgba(50,32,16,.65)'; g.fillRect(x + 40, 0, 2, S);
  }
  grain(g, S, ['#6e4826', '#b9854e'], 500, 0.12, 3);
}, 1, 1);
TEX.leaf = makeTex((g, S) => {
  g.fillStyle = '#4e8f46'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = ['#3d7836', '#5da653', '#77bd63', '#2f612c', '#93cc74'][(rnd() * 5) | 0];
    g.globalAlpha = 0.5 + rnd() * 0.5;
    const x = rnd() * S, y = rnd() * S;
    g.beginPath(); g.ellipse(x, y, rr(4, 10), rr(2.5, 5), rr(0, 3.2), 0, 7); g.fill();
  }
  g.globalAlpha = 1;
}, 2, 2);
TEX.rock = makeTex((g, S) => {
  g.fillStyle = '#7d93a8'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = ['#6d8499', '#8fa5b8', '#5f7589', '#9db2c4'][(rnd() * 4) | 0];
    g.globalAlpha = 0.35 + rnd() * 0.4;
    const x = rnd() * S, y = rnd() * S;
    g.beginPath(); g.moveTo(x, y);
    g.lineTo(x + rr(20, 70), y + rr(-8, 22)); g.lineTo(x + rr(4, 40), y + rr(24, 64)); g.closePath(); g.fill();
  }
  g.globalAlpha = 0.3; g.strokeStyle = '#46586a';
  for (let i = 0; i < 26; i++) { const y = rnd() * S; g.beginPath(); g.moveTo(0, y); g.lineTo(S, y + rr(-26, 26)); g.stroke(); }
  g.globalAlpha = 1; grain(g, S, ['#54687c', '#aec2d2'], 900, 0.14, 3);
}, 3, 3);
TEX.water = makeTex((g, S) => {
  g.fillStyle = '#4fa8d8'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 130; i++) {
    g.strokeStyle = rnd() < 0.5 ? 'rgba(220,245,255,.55)' : 'rgba(40,110,170,.4)';
    g.lineWidth = 1.5 + rnd() * 2;
    const x = rnd() * S, y = rnd() * S, w = rr(16, 54);
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y + rr(-4, 4), x + w, y); g.stroke();
  }
}, 8, 2);
TEX.skin = makeTex((g, S) => {
  g.fillStyle = '#f2c49b'; g.fillRect(0, 0, S, S);
  grain(g, S, ['#e0aa7c', '#ffd9b0', '#d89a68'], 1500, 0.1, 3);
  g.globalAlpha = 0.05; g.strokeStyle = '#b97f4e';
  for (let i = 0; i < 40; i++) { const y = rnd() * S; g.beginPath(); g.moveTo(0, y); g.lineTo(S, y + rr(-18, 18)); g.stroke(); }
  g.globalAlpha = 1;
}, 2, 2);
TEX.cloth = makeTex((g, S) => {
  g.fillStyle = '#5a4632'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < S; i += 5) {
    g.fillStyle = i % 10 ? 'rgba(255,230,190,.07)' : 'rgba(30,20,10,.16)';
    g.fillRect(i, 0, 2, S); g.fillRect(0, i, S, 2);
  }
  grain(g, S, ['#6e5840', '#463626'], 600, 0.12, 3);
}, 3, 3);
const TM = (tex, c = 0xffffff, o = {}) => new THREE.MeshLambertMaterial({ color: c, map: tex, ...o });
const dummy = new THREE.Object3D();
const tmpC = new THREE.Color();

/* ── 소드월드 마을 맵 재해석: 성벽·거리·집·풍차·탑·강·산·나무 (전부 절차 생성) ── */
const WORLD_R = 62;
{ // 땅 + 거리 격자
  const ground = new THREE.Mesh(new THREE.CircleGeometry(150, 40), TM(TEX.grass, 0xbfe0a0));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(WORLD_R + 4, 48), TM(TEX.cobble, 0xf2e6cc));
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.03; scene.add(plaza);
  const roadMat = TM(TEX.cobble, 0xcbb894);
  for (let i = -2; i <= 2; i++) {
    const a = new THREE.Mesh(new THREE.PlaneGeometry(7, WORLD_R * 2), roadMat);
    a.rotation.x = -Math.PI / 2; a.position.set(i * 24, 0.06, 0); scene.add(a);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_R * 2, 7), roadMat);
    b.rotation.x = -Math.PI / 2; b.position.set(0, 0.06, i * 24); scene.add(b);
  }
  const river = new THREE.Mesh(new THREE.PlaneGeometry(220, 13), TM(TEX.water, 0xcfefff, { transparent: true, opacity: 0.9 }));
  window.__riverTex = TEX.water;
  river.rotation.x = -Math.PI / 2; river.rotation.z = 0.5; river.position.set(-30, 0.05, 95); scene.add(river);
}
{ // 성벽 (인스턴싱) + 망루
  const wallGeo = new THREE.BoxGeometry(9.5, 9, 3.4);
  const wall = new THREE.InstancedMesh(wallGeo, TM(TEX.stone, 0xf7f1e2), 40);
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
  const towers = new THREE.InstancedMesh(towerGeo, TM(TEX.stone, 0xf7f1e2), 8);
  const coneGeo = new THREE.ConeGeometry(5.4, 6, 8);
  const cones = new THREE.InstancedMesh(coneGeo, TM(TEX.roof, 0x9a5040), 8);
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
  const mtGeo = new THREE.ConeGeometry(1, 1, 9, 4);
  { const pos = mtGeo.attributes.position; // 봉우리마다 울퉁불퉁하게 — 매끈한 원뿔 도형 느낌 제거
    for (let vi = 0; vi < pos.count; vi++) { const y = pos.getY(vi); if (y < 0.48) { pos.setX(vi, pos.getX(vi) * rr(0.78, 1.22)); pos.setZ(vi, pos.getZ(vi) * rr(0.78, 1.22)); } }
    mtGeo.computeVertexNormals(); }
  const mts = new THREE.InstancedMesh(mtGeo, TM(TEX.rock, 0xc4d6e4), 26);
  const snowCaps = new THREE.InstancedMesh(new THREE.ConeGeometry(0.17, 0.2, 9), M(0xf4f9fc), 26);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rr(-0.08, 0.08), d = rr(150, 210), hgt = rr(34, 72);
    dummy.position.set(Math.cos(a) * d, hgt / 2 - 2, Math.sin(a) * d);
    const mw = rr(26, 44);
    dummy.rotation.set(0, rr(0, 3), 0); dummy.scale.set(mw, hgt, mw * rr(0.8, 1.1)); dummy.updateMatrix();
    mts.setMatrixAt(i, dummy.matrix);
    dummy.position.y = hgt - 2 - hgt * 0.09; dummy.scale.set(mw, hgt, mw); dummy.updateMatrix();
    snowCaps.setMatrixAt(i, dummy.matrix);
  }
  scene.add(mts, snowCaps);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.55, 2.6, 7), TM(TEX.wood, 0xb98a5e), 90);
  const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.5, 1), TM(TEX.leaf, 0xd8f0c8), 90);
  for (let i = 0; i < 90; i++) {
    const a = rr(0, Math.PI * 2), d = rr(WORLD_R + 16, 135);
    const x = Math.cos(a) * d, z = Math.sin(a) * d, s = rr(0.8, 1.5);
    dummy.rotation.set(0, rr(0, 3), 0); dummy.scale.set(s, s, s);
    dummy.position.set(x, 1.3 * s, z); dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.y = 4.6 * s; dummy.scale.set(s * rr(0.85, 1.2), s * rr(1.05, 1.45), s * rr(0.85, 1.2));
    dummy.rotation.set(rr(-0.16, 0.16), rr(0, 3), rr(-0.16, 0.16)); dummy.updateMatrix();
    leaves.setMatrixAt(i, dummy.matrix);
    tmpC.setHSL(0.29 + rnd() * 0.06, 0.42, 0.42 + rnd() * 0.2); leaves.setColorAt(i, tmpC);
  }
  scene.add(trunks, leaves);
  const clouds = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), M(0xffffff, { transparent: true, opacity: 0.82 }), 22);
  for (let i = 0; i < 22; i++) {
    dummy.position.set(rr(-190, 190), rr(84, 118), rr(-190, -60));
    dummy.rotation.set(0, 0, 0); dummy.scale.set(rr(9, 18), rr(2.2, 3.6), rr(5, 9)); dummy.updateMatrix();
    clouds.setMatrixAt(i, dummy.matrix);
  }
  scene.add(clouds);
}
let windmillBlades = null;
{ // 풍차 + 중앙 탑 (마을 랜드마크)
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.6, 16, 12), TM(TEX.plaster, 0xf0e2c4)); body.position.y = 8; g.add(body);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 5, 12), TM(TEX.roof, 0x9a5040)); roof.position.y = 18.5; g.add(roof);
  windmillBlades = new THREE.Group(); windmillBlades.position.set(0, 14.5, 4.4);
  for (let i = 0; i < 4; i++) {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(1.5, 9, 0.25), TM(TEX.wood, 0xe8d8b8));
    bl.position.y = 4.5;
    const holder = new THREE.Group(); holder.rotation.z = (i / 4) * Math.PI * 2; holder.add(bl);
    windmillBlades.add(holder);
  }
  g.add(windmillBlades); g.position.set(-38, 0, -38); scene.add(g);
  const keep = new THREE.Group();
  const kb = new THREE.Mesh(new THREE.BoxGeometry(13, 24, 13), TM(TEX.stone, 0xf7f1e2)); kb.position.y = 12; keep.add(kb);
  const kr = new THREE.Mesh(new THREE.ConeGeometry(10.5, 9, 4), TM(TEX.roof, 0x5a6fa8)); kr.position.y = 28.5; kr.rotation.y = Math.PI / 4; keep.add(kr);
  keep.position.set(0, 0, -6); scene.add(keep);
  window.__keep = keep;
}

/* ── 부술 수 있는 건물: 몸통·지붕·창문 인스턴싱, 개체별 HP ── */
const HOUSE_N = 36;
const bodyGeo = new THREE.BoxGeometry(1, 1, 1); bodyGeo.translate(0, 0.5, 0);
const roofGeo = new THREE.ConeGeometry(0.78, 0.55, 4); roofGeo.translate(0, 0.27, 0); roofGeo.rotateY(Math.PI / 4);
const winGeo = new THREE.PlaneGeometry(0.16, 0.2);
const bodies = new THREE.InstancedMesh(bodyGeo, TM(TEX.plaster, 0xffffff), HOUSE_N);
const roofs = new THREE.InstancedMesh(roofGeo, TM(TEX.roof, 0xffffff), HOUSE_N);
const wins = new THREE.InstancedMesh(winGeo, new THREE.MeshBasicMaterial({ color: 0xffe082 }), HOUSE_N * 4);
scene.add(bodies, roofs, wins);
const doors = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.34), TM(TEX.wood, 0x9a6a42), HOUSE_N);
const chimneys = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.24, 0.09), TM(TEX.stone, 0xf7f1e2), HOUSE_N);
const foundations = new THREE.InstancedMesh(new THREE.BoxGeometry(1.08, 0.09, 1.08), TM(TEX.stone, 0xf7f1e2), HOUSE_N);
const beams = new THREE.InstancedMesh(new THREE.BoxGeometry(0.045, 1, 0.045), TM(TEX.wood, 0x7a5230), HOUSE_N * 4);
scene.add(doors, chimneys, foundations, beams);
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
  doors.count = chimneys.count = foundations.count = houses.length; beams.count = houses.length * 4;
  houses.forEach(drawHouse);
  bodies.instanceMatrix.needsUpdate = roofs.instanceMatrix.needsUpdate = wins.instanceMatrix.needsUpdate = true;
  doors.instanceMatrix.needsUpdate = chimneys.instanceMatrix.needsUpdate = foundations.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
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
    const ws = h.dead ? 0.001 : Math.min(h.w, h.d) * 0.62;
    dummy.scale.set(ws, ws, 1); dummy.updateMatrix();
    wins.setMatrixAt(h.i * 4 + k, dummy.matrix);
  }
  { // 문·굴뚝·기단·모서리 기둥 — 상자 도형 느낌을 집답게
    const cos = Math.cos(h.rot), sin = Math.sin(h.rot);
    const put = (lx, ly, lz) => dummy.position.set(h.x + lx * cos + lz * sin, ly, h.z - lx * sin + lz * cos);
    put(0, h.h * 0.19 * squash - h.sink, h.d / 2 + 0.07);
    dummy.rotation.set(0, h.rot, 0);
    const ds = h.dead ? 0.001 : Math.min(h.w, h.d);
    dummy.scale.set(ds, h.h * (h.dead ? 0.001 : 1), 1); dummy.updateMatrix();
    doors.setMatrixAt(h.i, dummy.matrix);
    put(h.w * 0.27, h.h * (squash + 0.34) - h.sink, -h.d * 0.18);
    dummy.scale.set(h.w, h.h * (h.dead ? 0.2 : 1), h.d); dummy.updateMatrix();
    chimneys.setMatrixAt(h.i, dummy.matrix);
    dummy.position.set(h.x, 0.32 - h.sink, h.z); dummy.rotation.set(h.tilt, h.rot, h.tilt * 0.7);
    dummy.scale.set(h.w, h.h * 0.16, h.d); dummy.updateMatrix();
    foundations.setMatrixAt(h.i, dummy.matrix);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], k) => {
      put(sx * h.w / 2, h.h * 0.5 * squash - h.sink, sz * h.d / 2);
      dummy.rotation.set(h.tilt, h.rot, h.tilt * 0.7);
      dummy.scale.set(Math.min(h.w, h.d), h.h * squash, Math.min(h.w, h.d)); dummy.updateMatrix();
      beams.setMatrixAt(h.i * 4 + k, dummy.matrix);
    });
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
    doors.instanceMatrix.needsUpdate = chimneys.instanceMatrix.needsUpdate = foundations.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
  doors.instanceMatrix.needsUpdate = chimneys.instanceMatrix.needsUpdate = foundations.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true;
    updateHud();
  }
  return hit;
}

{ // 바위·덤불·성벽 톱니 — 빈 땅과 매끈한 벽의 도형 느낌 제거
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), TM(TEX.rock, 0xb8c4cc), 70);
  for (let i = 0; i < 70; i++) {
    const a = rr(0, Math.PI * 2), d = rr(18, 132);
    dummy.position.set(Math.cos(a) * d, rr(0.1, 0.7), Math.sin(a) * d);
    dummy.rotation.set(rr(0, 3), rr(0, 3), rr(0, 3));
    dummy.scale.set(rr(0.7, 2.6), rr(0.5, 1.7), rr(0.7, 2.6)); dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  scene.add(rocks);
  const bushes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.15, 1), TM(TEX.leaf, 0xcfe8b8), 80);
  for (let i = 0; i < 80; i++) {
    const a = rr(0, Math.PI * 2), d = rr(24, 128);
    dummy.position.set(Math.cos(a) * d, 0.75, Math.sin(a) * d);
    dummy.rotation.set(0, rr(0, 3), 0);
    dummy.scale.set(rr(0.8, 1.9), rr(0.6, 1.25), rr(0.8, 1.9)); dummy.updateMatrix();
    bushes.setMatrixAt(i, dummy.matrix);
    tmpC.setHSL(0.3 + rnd() * 0.05, 0.45, 0.36 + rnd() * 0.18); bushes.setColorAt(i, tmpC);
  }
  scene.add(bushes);
  const merlons = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 1.7, 0.9), TM(TEX.stone, 0xf7f1e2), 120);
  let mi = 0;
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2;
    if (Math.abs(Math.sin(a)) < 0.055 && Math.cos(a) > 0) continue;
    dummy.position.set(Math.cos(a) * (WORLD_R + 8), 9.8, Math.sin(a) * (WORLD_R + 8));
    dummy.rotation.set(0, -a + Math.PI / 2, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    merlons.setMatrixAt(mi++, dummy.matrix);
  }
  merlons.count = mi; scene.add(merlons);
}
/* ── 1인칭 양손 시뮬레이션 ──
   화면 아래 양손이 실제 손처럼 자세를 잡고, 손바닥에서 스킬이 나가요.
   스킬마다 손 모양이 달라요: 주먹=내려찍기, 손바닥 펼침=화염,
   손가락 벌림=서리, 손 돌리기=회오리, 오므림=특이점 등. */
const skinMat = TM(TEX.skin, 0xffffff), sleeveMat = TM(TEX.cloth, 0xd8c4a8), cuffMat = M(0xf2b84b);
const nailMat = M(0xeec9b8);
function makeHand(side) { // side -1 왼손 · +1 오른손
  const hand = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.SphereGeometry(1.05, 18, 14), skinMat);
  palm.scale.set(0.92, 1.12, 0.42); hand.add(palm);
  const heel = new THREE.Mesh(new THREE.SphereGeometry(0.72, 14, 12), skinMat);
  heel.position.set(side * -0.28, -0.95, 0.08); heel.scale.set(1, 1.25, 0.55); hand.add(heel);
  // 소매: 화면 아래 모서리에서 뻗어 나오는 팔
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 1.25, 4.6, 14), sleeveMat);
  sleeve.position.set(side * 0.55, -3.1, 0.75); sleeve.rotation.z = side * -0.32; sleeve.rotation.x = 0.35; hand.add(sleeve);
  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.14, 8, 22), cuffMat);
  trim.position.set(side * 0.18, -1.55, 0.32); trim.rotation.x = Math.PI / 2 - 0.35; trim.rotation.z = side * -0.32; hand.add(trim);
  const fingers = [];
  const FING = [ // 엄지부터: x, 길이, 벌림
    { x: side * -1.0, y: -0.25, len: 0.78, spread: side * 0.75, thumb: true },
    { x: -0.62, y: 1.0, len: 1.0, spread: 0.13 },
    { x: -0.21, y: 1.12, len: 1.14, spread: 0.04 },
    { x: 0.21, y: 1.05, len: 1.02, spread: -0.06 },
    { x: 0.6, y: 0.88, len: 0.8, spread: -0.17 },
  ];
  for (const f of FING) {
    const root = new THREE.Group(); root.position.set(f.x, f.y, -0.05);
    root.rotation.z = f.thumb ? side * -0.9 : -f.spread * side;
    let parent = root, segLen = 0.6 * f.len;
    const joints = [];
    for (let sg = 0; sg < 3; sg++) {
      const j = new THREE.Group(); if (sg) j.position.y = segLen;
      const r0 = (f.thumb ? 0.25 : 0.2) - sg * 0.04;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(r0 * 0.88, r0, segLen, 10), skinMat);
      seg.position.y = segLen / 2; j.add(seg);
      const knuckle = new THREE.Mesh(new THREE.SphereGeometry(r0 * 1.02, 10, 8), skinMat); j.add(knuckle);
      if (sg === 2) { // 손톱
        const nail = new THREE.Mesh(new THREE.SphereGeometry(r0 * 0.82, 10, 8), nailMat);
        nail.scale.set(0.72, 1.0, 0.3); nail.position.set(0, segLen * 0.78, r0 * 0.78); j.add(nail);
      }
      parent.add(j); joints.push(j); parent = j; segLen *= 0.76;
    }
    hand.add(root); fingers.push(joints);
  }
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.92, 16, 14),
    new THREE.MeshBasicMaterial({ color: 0xffb74d, transparent: true, opacity: 0.14, depthWrite: false }));
  glow.position.set(0, 0.35, -0.55); glow.scale.set(1, 1.15, 0.7); hand.add(glow);
  hand.userData = { glow, fingers, side, pose: [0.3, 0.3, 0.3, 0.3, 0.3], poseTarget: [0.3, 0.3, 0.3, 0.3, 0.3], punch: 0, spin: 0 };
  return hand;
}
const handL = makeHand(-1), handR = makeHand(1);
scene.add(camera);
camera.add(handL, handR);
handL.position.set(-2.35, -2.05, -5.2); handR.position.set(2.35, -2.05, -5.2);
handL.rotation.set(-0.28, 0.34, 0.16); handR.rotation.set(-0.28, -0.34, -0.16);
// 차징 구슬: 양손 사이에 모이는 에너지
const chargeOrb = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 16),
  new THREE.MeshBasicMaterial({ color: 0xffb74d, transparent: true, opacity: 0, depthWrite: false }));
chargeOrb.position.set(0, -1.15, -5.4); camera.add(chargeOrb);
const chargeHalo = new THREE.Mesh(new THREE.SphereGeometry(0.95, 18, 16),
  new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0, depthWrite: false }));
chargeHalo.position.copy(chargeOrb.position); camera.add(chargeHalo);
// 스킬별 손 모양 (엄지·검지·중지·약지·새끼 굽힘 0=폄 1=주먹)
const HAND_POSES = {
  fist:    [1, 1, 1, 1, 1],          // 주먹
  fire:    [0.15, 0.1, 0.1, 0.12, 0.15], // 손바닥 펼침
  frost:   [0.05, 0.02, 0.02, 0.02, 0.05], // 손가락 활짝
  tornado: [0.45, 0.25, 0.25, 0.3, 0.4],   // 돌리는 손
  void:    [0.85, 0.8, 0.8, 0.82, 0.85],   // 오므린 손
  thunder: [0.7, 0.05, 0.05, 0.85, 0.85],  // 검지·중지 번개 수인
  cleave:  [0.85, 0.05, 0.8, 0.85, 0.85],  // 검지 검
  sun:     [0.1, 0.08, 0.08, 0.1, 0.12],   // 양손 펼침
};
function setHandPose(key) {
  const pose = HAND_POSES[key] || HAND_POSES.fire;
  handL.userData.poseTarget = pose.slice();
  handR.userData.poseTarget = pose.slice();
}
const handState = {
  target: new THREE.Vector3(-16, 15, 2), pos: new THREE.Vector3(-16, 15, 2),
  vel: new THREE.Vector3(), curl: 0.25, curlTarget: 0.25, slam: 0, charge: 0, charging: false,
  swipeCd: 0,
};
const aimRing = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.1, 36),
  new THREE.MeshBasicMaterial({ color: 0xe65100, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
aimRing.rotation.x = -Math.PI / 2; aimRing.position.y = 0.12; scene.add(aimRing);

/* ── 파티클 풀 (인스턴싱, 상한 고정) ── */
const P_N = 320;
const pMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.55),
  new THREE.MeshLambertMaterial({ color: 0xffffff, map: TEX.rock }), P_N);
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
  if (!started) { // 시작 화면에서 스킬을 눌러도 바로 시작해요
    started = true; audio(); $('start').style.display = 'none';
  }
  const sk = SKILLS[idx], now = performance.now();
  if (now < cdUntil[idx]) { toast(`${sk.em} ${sk.kr} 쿨타임 ${Math.ceil((cdUntil[idx] - now) / 100) / 10}초`, 800); return false; }
  cdUntil[idx] = now + sk.cd * 1000;
  const x = handState.target.x, z = handState.target.z; // 누른 자리에서 바로 터져요 (손이 따라오는 중이어도)
  handState.pos.x = lerp(handState.pos.x, x, 0.55); handState.pos.z = lerp(handState.pos.z, z, 0.55);
  const power = sk.pow * (1 + charge * 1.15);
  const radius = sk.r * (1 + charge * 0.55);
  setHandPose(sk.key);
  handR.userData.punch = 1; handL.userData.punch = sk.key === 'sun' || sk.key === 'void' ? 1 : 0.35;
  if (sk.key === 'tornado') { handL.userData.spin = 1; handR.userData.spin = 1; }
  // 손바닥에서 목표까지 스킬 줄기 (스킬이 손에서 나가는 게 보이게)
  {
    const from = new THREE.Vector3(); handR.getWorldPosition(from);
    for (let i = 0; i < 26; i++) {
      const f = i / 26;
      spawnP(lerp(from.x, x, f) + rr(-0.7, 0.7), lerp(from.y, 3.5, f) + Math.sin(f * Math.PI) * 3 + rr(-0.7, 0.7), lerp(from.z, z, f) + rr(-0.7, 0.7),
        rr(-1.5, 1.5), rr(0.5, 2.5), rr(-1.5, 1.5), rr(0.3, 0.65), rr(0.9, 1.9), i % 2 ? sk.col : sk.col2, -1);
    }
  }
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
      if (big) mesh.position.set(x + rr(-14, 14), 74, z + rr(-10, 10));
      else { const fp = new THREE.Vector3(); handR.getWorldPosition(fp); mesh.position.copy(fp); }
      scene.add(mesh);
      projectiles.push({ mesh, tx: x, tz: z, skill: sk, power, radius, speed: big ? 30 : 62, trail: 0 });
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
  toast(`${sk.em} ${sk.kr} 발사!`, 900);
  return true;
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
  // 스킬 버튼을 누르면 선택만 하지 않고 그 자리에서 바로 발사해요.
  // (모바일엔 더블클릭이 없어서 예전엔 스킬이 안 써지는 것처럼 보였어요)
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    selectSkill(i, true);
    audio();
    castSkill(i, 0.45);
  });
  dock.appendChild(b);
});
function selectSkill(i, quiet = false) {
  curSkill = i;
  [...dock.children].forEach((b, k) => b.classList.toggle('on', k === i));
  aimRing.material.color.setHex(SKILLS[i].col);
  setHandPose(SKILLS[i].key); // 고른 스킬의 손 모양 미리보기
  if (!quiet) toast(`${SKILLS[i].em} ${SKILLS[i].kr} · 버튼을 누르면 바로 발사, 화면을 꾹 눌렀다 떼면 차징 발사`, 1600);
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
  try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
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
  // 톡 눌러도 최소 차징으로 확실히 터지게 (약해서 안 쓴 것처럼 보이지 않게)
  castSkill(curSkill, clamp(Math.max(handState.charge, 0.32), 0, 1));
  handState.charge = 0;
  void held;
}
canvas.addEventListener('pointerup', pointerUp);
addEventListener('pointerup', pointerUp); // 손가락이 버튼 위에서 떨어져도 발사돼요
canvas.addEventListener('pointercancel', () => { pointerDown = false; handState.charging = false; $('charge').style.display = 'none'; });
addEventListener('keydown', (e) => {
  if (!started) return;
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= SKILLS.length) { selectSkill(n - 1, true); castSkill(n - 1, 0.45); }
  else if (e.code === 'Space') { e.preventDefault(); castSkill(curSkill, 0.35); }
  else if (e.key === 'r' || e.key === 'R') rebuild();
});
function rebuild() { score = 0; combo = 1; layoutHouses(); toast('🏘️ 마을을 다시 지었어요'); }
$('rebuildBtn').addEventListener('click', rebuild);
$('castBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); audio(); castSkill(curSkill, 0.5); });
$('camBtn').addEventListener('click', () => {
  camAuto = !camAuto;
  $('camBtn').classList.toggle('on', camAuto);
  toast(camAuto ? '🔄 시선 따라가기 켬' : '🔄 시선 고정');
});
$('camBtn').classList.add('on');
$('closeBtn').addEventListener('click', () => {
  try { handApi && handApi.stop(); } catch (e) {}
  if (window.parent !== window) parent.postMessage({ type: 'smash-close' }, '*');
  else location.href = '../?v=2026.12.19.85';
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
      const mod = await import('../battle/gesture.js?v=2026.12.19.85');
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
    if (handOn) toast('✋ 손 켜짐 · 1인칭 양손 · 손모양으로 스킬 · 주먹 쥐면 내려찍기 · 손가락 1~4 스킬 선택', 3400);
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
  /* 1인칭 양손 애니메이션: 숨쉬기·차징 모으기·발사 펀치·손 모양 */
  for (const hand of [handL, handR]) {
    const u = hand.userData, side = u.side;
    u.punch = Math.max(0, u.punch - dt * 3.4);
    u.spin = Math.max(0, u.spin - dt * 0.55);
    const punchF = Math.sin(clamp(u.punch, 0, 1) * Math.PI);
    const gather = handState.charge; // 차징할수록 양손이 가운데로
    const handX = camera.aspect < 0.8 ? 1.08 : 1.95;
    hand.position.set(
      side * lerp(handX, handX * 0.42, gather) + Math.sin(t * 1.6 + side) * 0.04,
      -1.92 + Math.sin(t * 1.9 + side * 2) * 0.06 + gather * 0.5 - punchF * 0.22,
      -5.4 - punchF * 1.4 - gather * 0.3);
    hand.rotation.set(
      -0.28 - gather * 0.35 + punchF * 0.5,
      side * -0.34 + side * gather * 0.5,
      side * -0.16 + (u.spin > 0 ? Math.sin(t * 16) * 0.55 * u.spin : 0));
    const hs = 0.66 + gather * 0.1 + punchF * 0.08;
    hand.scale.set(hs, hs, hs);
    u.glow.material.opacity = 0.045 + gather * 0.2 + punchF * 0.16;
    u.glow.material.color.setHex(SKILLS[curSkill].col);
    // 손가락 자세 보간 (관절마다 굽힘)
    for (let fi = 0; fi < 5; fi++) {
      const want = handState.charging
        ? clamp(u.poseTarget[fi] + gather * 0.45, 0, 1)
        : u.poseTarget[fi];
      u.pose[fi] = lerp(u.pose[fi], want, 1 - Math.exp(-dt * 11));
      u.fingers[fi].forEach((j, sg) => {
        j.rotation.x = -(u.pose[fi] * (0.75 + sg * 0.55)) + Math.sin(t * 2.2 + fi * 1.3 + sg) * 0.03;
      });
    }
  }
  // 차징 구슬
  const orbS = handState.charge * 1.5;
  chargeOrb.scale.set(Math.max(0.001, orbS), Math.max(0.001, orbS), Math.max(0.001, orbS));
  chargeHalo.scale.set(Math.max(0.001, orbS * 1.5), Math.max(0.001, orbS * 1.5), Math.max(0.001, orbS * 1.5));
  chargeOrb.material.opacity = handState.charge * 0.95;
  chargeHalo.material.opacity = handState.charge * 0.32;
  chargeOrb.material.color.setHex(SKILLS[curSkill].col2);
  chargeHalo.material.color.setHex(SKILLS[curSkill].col);
  chargeOrb.position.y = -1.15 + handState.charge * 0.55 + Math.sin(t * 6) * 0.04;
  chargeHalo.position.y = chargeOrb.position.y;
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
  TEX.water.offset.x = (t * 0.018) % 1; // 강물 흐름
  if (performance.now() - comboAt > 2600 && combo !== 1) { combo = 1; updateHud(); }
  refreshDock();

  /* 카메라: 1인칭 — 마을을 내려다보며 양손이 화면 아래에 보여요.
     조준점을 따라 시선이 부드럽게 움직이고, 영점(십자선)은 화면 중앙. */
  shake = Math.max(0, shake - dt * 2.6);
  const shX = (Math.random() - 0.5) * shake * 1.1, shY = (Math.random() - 0.5) * shake * 0.8;
  const camTX = handState.pos.x * 0.32, camTZ = 74;
  camera.position.x = lerp(camera.position.x || 0, camTX, 1 - Math.exp(-dt * 3.2)) + shX;
  camera.position.y = lerp(camera.position.y || 30, 30 + Math.sin(t * 0.9) * 0.5, 1 - Math.exp(-dt * 3.2)) + shY;
  camera.position.z = lerp(camera.position.z || camTZ, camTZ, 1 - Math.exp(-dt * 3.2));
  camera.lookAt(handState.pos.x * 0.72, 2.6, handState.pos.z - 16);
  // 영점 색: 스킬 범위 안에 건물이 들어오면 빨강
  {
    const r = SKILLS[curSkill].r * (1 + handState.charge * 0.55);
    const locked = houses.some((h) => !h.dead && Math.hypot(h.x - handState.target.x, h.z - handState.target.z) < r + 4);
    const dot = $('crosshair');
    if (dot) dot.classList.toggle('lock', locked);
  }
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
window.__potState = () => ({
  mode: 'smash', version: '2026.12.19.85', started, score, wave, combo,
  houses: houses.length, dead: houses.filter((h) => h.dead).length,
  skill: SKILLS[curSkill].key, hand: [handState.pos.x, handState.pos.z], quality,
});
if (new URLSearchParams(location.search).has('cast')) {
  const raw = parseInt(new URLSearchParams(location.search).get('cast'), 10);
  const ci = clamp(Number.isNaN(raw) ? 1 : raw, 0, SKILLS.length - 1);
  setTimeout(() => window.__smashCast(ci, 0.8), 700);
}
window.__smashCast = (i, charge = 0.6) => { started = true; $('start').style.display = 'none'; castSkill(i, charge); };
