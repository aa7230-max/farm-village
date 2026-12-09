/* ⚔️ 1:1 마법 배틀 — 투기장 v2 (소드 월드 village.js · arena.js의 '부서지는 블록 건물'을 흡수한 판)
   ────────────────────────────────────────────────────────────────────────
   · 소드 월드처럼 집·풍차·망루·성벽·결계석을 **블록 하나하나**(InstancedMesh)로 쌓아요.
     마법이 닿으면 맞은 자리의 블록이 실제로 튕겨 나가고(부분 파괴), 그 위 블록은 받침을 잃고 떨어져요.
     HP가 다 닳으면 위에서부터 차례로 무너지며 잔해가 땅에 남아요.
   · 블랙홀(pull) · 폭발(blast) · 바람(gust)을 블록에 그대로 걸 수 있어요 (소드 월드와 같은 식).
   · 양 진영 6채씩 — 이전보다 1.5~1.9배 큰 크기로 세워요.
   · 텍스처는 파일 없이 캔버스로 그려요(벽돌·회벽·나무결·기와). 그리는 호출은 재질당 1번(인스턴스).
   · 모바일: 움직이는 블록 수 상한(budget)·그림자 끔·나무/꽃 인스턴스로 그리기 호출을 크게 줄였어요.
   three는 팜월드가 이미 불러 둔 전역 THREE(r128)를 써요. */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = (a, b) => a + Math.random() * (b - a);

export const ARENA_R = 21;          // 걸어 다닐 수 있는 원
export const FIELD_Z = 36;          // 진영 끝(성벽)까지

/* 한 진영의 건물 배치 (플레이어 쪽 z>0, 적 쪽은 z를 뒤집어요) */
const LAYOUT = [
  { key: 'manor', type: 'MANOR', name: '대저택', em: '🏰', x: -14, z: 27, hp: 460, s: 1.75 },
  { key: 'mill', type: 'MILL', name: '풍차', em: '🌬️', x: 14.5, z: 27, hp: 380, s: 1.6 },
  { key: 'hut', type: 'HUT', name: '오두막', em: '🏠', x: 0, z: 25.5, hp: 300, s: 1.55 },
  { key: 'tower', type: 'TOWER', name: '망루', em: '🗼', x: -25, z: 13.5, hp: 320, s: 1.6 },
  { key: 'cairn', type: 'CAIRN', name: '결계석 탑', em: '🗿', x: 25, z: 13.5, hp: 260, s: 1.9 },
  { key: 'wall', type: 'WALL', name: '성벽', em: '🧱', x: 0, z: 35, hp: 520, s: 1.6 },
];

export const BUILDING_DEFS = [];
for (const side of ['player', 'enemy']) {
  for (const L of LAYOUT) {
    BUILDING_DEFS.push({
      ...L, id: `${L.key}_${side === 'player' ? 'p' : 'e'}`, side,
      name: (side === 'player' ? '내 ' : '적의 ') + L.name,
      z: side === 'player' ? L.z : -L.z,
      ry: side === 'player' ? Math.PI : 0,      // 문이 투기장 쪽을 보게
    });
  }
}

/* ── 캔버스 텍스처 (파일 0개) ── */
function canvasTex(THREE, draw, size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 2;
  return t;
}
function makeTextures(THREE) {
  const noise = (g, s, a) => {
    for (let i = 0; i < s * 3; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`;
      g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    }
  };
  return {
    stone: canvasTex(THREE, (g, s) => {
      g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(60,50,40,.55)'; g.lineWidth = 2;
      for (let y = 0; y < s; y += s / 4) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke();
        const off = (y / (s / 4)) % 2 ? s / 4 : 0;
        for (let x = off; x < s; x += s / 2) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + s / 4); g.stroke(); }
      }
      noise(g, s, 0.16);
    }),
    plaster: canvasTex(THREE, (g, s) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
      noise(g, s, 0.08);
      g.strokeStyle = 'rgba(120,90,60,.25)'; g.lineWidth = 3; g.strokeRect(1, 1, s - 2, s - 2);
    }),
    timber: canvasTex(THREE, (g, s) => {
      g.fillStyle = '#f4ece2'; g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(70,40,20,.35)'; g.lineWidth = 1.5;
      for (let y = 4; y < s; y += 7) {
        g.beginPath(); g.moveTo(0, y);
        for (let x = 0; x <= s; x += 8) g.lineTo(x, y + Math.sin(x * 0.3 + y) * 1.6);
        g.stroke();
      }
    }),
    tile: canvasTex(THREE, (g, s) => {
      g.fillStyle = '#fff4ee'; g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(90,30,10,.28)';
      for (let y = 0; y < s; y += s / 4) for (let x = 0; x < s; x += s / 4) {
        g.beginPath(); g.arc(x + s / 8 + ((y / (s / 4)) % 2) * s / 8, y + s / 4, s / 8, Math.PI, 0); g.fill();
      }
    }),
  };
}

const PALETTE = {
  stone: ['#a49d90', '#9a9488', '#b0a897', '#8f8a80', '#aba293'],
  plaster: ['#ece2c8', '#e4d9bd', '#f2e9d3'],
  timber: ['#8a6440', '#7a5634', '#96704a', '#6e4c2e'],
  tile: { player: ['#5f8fd8', '#4f7fc8', '#6a9ae0'], enemy: ['#c2643a', '#b45a34', '#cc7042'] },
  hay: ['#d8b85a', '#cfae4f'],
  banner: { player: ['#7fd0ff'], enemy: ['#ff8f8f'] },
};

export function buildArena(THREE, opts = {}) {
  const lite = !!opts.lite;
  const group = new THREE.Group();
  const disposables = [];
  const loader = new THREE.TextureLoader();
  const tex = (file, repeat) => {
    const t = loader.load('assets/world/' + file);
    t.encoding = THREE.sRGBEncoding;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
    disposables.push(t);
    return t;
  };

  /* ── 하늘 ── */
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(190, 24, 14),
    new THREE.MeshBasicMaterial({ map: tex('day.webp'), side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  sky.renderOrder = -10;
  group.add(sky);
  const clouds = [];
  const cloudTex = tex('cloud.webp');
  for (let i = 0; i < (lite ? 7 : 12); i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, opacity: rnd(0.55, 0.92), fog: false }));
    const w = rnd(16, 30);
    s.scale.set(w, w * 0.4, 1);
    s.position.set(rnd(-110, 110), rnd(40, 58), rnd(-100, 100));
    s.userData.v = rnd(0.25, 0.9);
    group.add(s);
    clouds.push(s);
  }

  /* ── 땅 ── */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(360, 360), new THREE.MeshLambertMaterial({ map: tex('grass.webp', 48) }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  const plaza = new THREE.Mesh(
    new THREE.CircleGeometry(ARENA_R + 0.8, 72),
    new THREE.MeshLambertMaterial({ map: tex('stone_path.webp', 8), color: 0xdccfb4 }),
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = 0.012;
  plaza.receiveShadow = true;
  group.add(plaza);
  const lineMat = (c, o = 0.55) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false });
  const mid = new THREE.Mesh(new THREE.PlaneGeometry(2 * ARENA_R + 2, 0.4), lineMat(0xffffff));
  mid.rotation.x = -Math.PI / 2; mid.position.y = 0.02;
  group.add(mid);
  for (const [c, z] of [[0x7fd0ff, 3], [0xff9f9f, -3]]) {
    const band = new THREE.Mesh(new THREE.PlaneGeometry(2 * ARENA_R, 2), lineMat(c, 0.4));
    band.rotation.x = -Math.PI / 2; band.position.set(0, 0.018, z);
    group.add(band);
  }
  // 투기장 가장자리 돌 고리
  const rim = new THREE.Mesh(new THREE.RingGeometry(ARENA_R + 0.5, ARENA_R + 1.1, 72), new THREE.MeshLambertMaterial({ color: 0x9a9080 }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = 0.03;
  group.add(rim);

  /* ── 나무·꽃·바위: 전부 인스턴스로 (그리기 호출 ≈ 6번) ── */
  const dummy = new THREE.Object3D();
  const trees = [];
  for (let i = 0; i < (lite ? 34 : 54); i++) {
    const a = (i / (lite ? 34 : 54)) * TAU + rnd(-0.05, 0.05);
    const r = rnd(43, 62);
    trees.push({ x: Math.cos(a) * r, z: Math.sin(a) * r * 0.95, s: rnd(1.1, 1.9), ry: rnd(0, TAU) });
  }
  for (let i = 0; i < 10; i++) {   // 양옆 숲
    const sx = i % 2 ? 1 : -1;
    trees.push({ x: sx * rnd(31, 40), z: rnd(-30, 30), s: rnd(1.1, 1.7), ry: rnd(0, TAU) });
  }
  const trunkI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.3, 1.8, 6), new THREE.MeshLambertMaterial({ color: 0x8a5f3c }), trees.length);
  const leafI = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.4, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), trees.length * 2);
  const leafCols = [0x4f9243, 0x6bb35a, 0x3f7a38, 0x84c96a].map((c) => new THREE.Color(c));
  trees.forEach((t, i) => {
    dummy.position.set(t.x, 0.9 * t.s, t.z); dummy.rotation.set(0, t.ry, 0); dummy.scale.setScalar(t.s); dummy.updateMatrix();
    trunkI.setMatrixAt(i, dummy.matrix);
    for (let k = 0; k < 2; k++) {
      dummy.position.set(t.x + rnd(-0.5, 0.5) * t.s, (2.1 + k * 0.75) * t.s, t.z + rnd(-0.5, 0.5) * t.s);
      dummy.scale.setScalar(t.s * (k ? 0.8 : 1.05)); dummy.updateMatrix();
      leafI.setMatrixAt(i * 2 + k, dummy.matrix);
      leafI.setColorAt(i * 2 + k, leafCols[(i + k) % 4]);
    }
  });
  trunkI.castShadow = leafI.castShadow = !lite;
  group.add(trunkI, leafI);

  const flowerN = lite ? 120 : 260;
  const flowerI = new THREE.InstancedMesh(new THREE.CircleGeometry(0.16, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), flowerN);
  const flowerCols = [0xffd34d, 0xff8fb8, 0xffffff, 0xb99cff, 0xff9f5a].map((c) => new THREE.Color(c));
  for (let i = 0; i < flowerN; i++) {
    let x, z;
    do { const a = rnd(0, TAU), r = rnd(ARENA_R + 2, 58); x = Math.cos(a) * r; z = Math.sin(a) * r; }
    while (Math.abs(x) < 30 && Math.abs(z) > 10 && Math.abs(z) < 40);   // 건물 자리는 비워요
    dummy.position.set(x, 0.05, z); dummy.rotation.set(-Math.PI / 2 + rnd(-0.2, 0.2), 0, 0); dummy.scale.setScalar(rnd(0.8, 1.3)); dummy.updateMatrix();
    flowerI.setMatrixAt(i, dummy.matrix);
    flowerI.setColorAt(i, flowerCols[i % 5]);
  }
  group.add(flowerI);

  const rockN = 22;
  const rockI = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.7, 0), new THREE.MeshLambertMaterial({ color: 0x9aa0a6 }), rockN);
  for (let i = 0; i < rockN; i++) {
    const a = rnd(0, TAU), r = rnd(ARENA_R + 2.5, 50);
    dummy.position.set(Math.cos(a) * r, 0.25, Math.sin(a) * r);
    dummy.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
    dummy.scale.set(rnd(0.6, 1.6), rnd(0.4, 1), rnd(0.6, 1.6)); dummy.updateMatrix();
    rockI.setMatrixAt(i, dummy.matrix);
  }
  rockI.castShadow = !lite;
  group.add(rockI);

  /* ── 조명 ── */
  const hemi = new THREE.HemisphereLight(0xdff3ff, 0x6b8f4a, 0.95);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2d6, 1.05);
  sun.position.set(-18, 34, -12);
  sun.castShadow = !lite;
  if (!lite) {
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 120 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0008;
  }
  group.add(sun);
  group.add(sun.target);

  /* ══════════════ 블록 건물 (소드 월드 방식) ══════════════ */
  const T = makeTextures(THREE);
  Object.values(T).forEach((t) => disposables.push(t));
  const blocks = [];
  let curB = null;   // 지금 쌓고 있는 건물

  // 로컬 좌표(건물 중심 기준, 앞 = +z)를 월드로 돌려 블록을 쌓아요. 크기도 s배.
  function add(lx, ly, lz, w, h, d, mat, lry = 0, tilt = 0, roll = 0) {
    const b = curB; const s = b.s;
    const c = Math.cos(b.ry), sn = Math.sin(b.ry);
    const x = b.x + (lx * c + lz * sn) * s, z = b.z + (-lx * sn + lz * c) * s, y = ly * s;
    const pal = mat === 'tile' || mat === 'banner' ? PALETTE[mat][b.side] : PALETTE[mat];
    const blk = {
      bid: b.id, mat, w: w * s, h: h * s, d: d * s,
      home: { x, y, z, ry: b.ry + lry, tilt, roll },
      pos: { x, y, z }, ry: b.ry + lry, tilt, roll,
      vel: { x: 0, y: 0, z: 0 }, spin: 0, awake: false, loose: false,
      colour: pal[Math.floor(Math.random() * pal.length)], tint: null,
    };
    blocks.push(blk);
    b.blocks.push(blk);
    if (y + blk.h / 2 > b.top) b.top = y + blk.h / 2;
    return blk;
  }
  const SP = 0.9 * 0.97;
  function hut(sx, sz, rows) {
    const wh = 0.44, wd = 0.5;
    const door = 0.72;
    for (let r = 0; r < rows; r++) {
      const y = 0.24 + (wh + 0.02) * r;
      const mat = r < 2 ? 'stone' : 'plaster';
      for (let x = -sx / 2; x <= sx / 2 + 0.001; x += SP) {
        const inDoor = Math.abs(x) < door && r >= 0 && r < 3;
        if (!inDoor) add(x, y, sz / 2, 0.86, wh, wd, mat);
        add(x, y, -sz / 2, 0.86, wh, wd, mat);
      }
      for (let z = -sz / 2 + SP; z <= sz / 2 - SP + 0.001; z += SP) {
        add(-sx / 2, y, z, 0.86, wh, wd, mat, Math.PI / 2);
        add(sx / 2, y, z, 0.86, wh, wd, mat, Math.PI / 2);
      }
    }
    // 창문 틀 · 문틀
    const top = 0.24 + (wh + 0.02) * rows;
    add(-0.82, 0.24 + 0.7, sz / 2, 0.16, 1.4, 0.58, 'timber');
    add(0.82, 0.24 + 0.7, sz / 2, 0.16, 1.4, 0.58, 'timber');
    add(0, 0.24 + 1.42, sz / 2, 1.8, 0.18, 0.58, 'timber');
    // 기와 두 물매
    const slope = 0.46;
    for (let k = 0; k < 3; k++) {
      const t = k / 2;
      add(0, top + 0.22 + t * 0.62, (sz * 0.3) * (1 - t * 0.55), sx + 0.9 - t * 0.5, 0.16, sz * 0.72, 'tile', 0, slope);
      add(0, top + 0.22 + t * 0.62, -(sz * 0.3) * (1 - t * 0.55), sx + 0.9 - t * 0.5, 0.16, sz * 0.72, 'tile', 0, -slope);
    }
    add(0, top + 0.9, 0, sx + 0.4, 0.22, 0.55, 'tile');
    add(sx * 0.28, top + 1.15, -sz * 0.16, 0.5, 0.9, 0.5, 'stone');
  }
  function manor() {
    hut(6.4, 4.6, 6);
    // 양쪽 굴뚝탑 · 깃발
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 4; i++) add(sx * 3.6, 0.3 + i * 0.6, -1.2, 0.8, 0.58, 0.8, 'stone');
      add(sx * 3.6, 2.9, -1.2, 0.08, 1.4, 0.08, 'timber');
      add(sx * 3.6 + 0.4 * sx, 3.3, -1.2, 0.8, 0.5, 0.05, 'banner');
    }
  }
  function windmill() {
    const n = 8, stepA = TAU / n;
    let y = 0.3, r = 2.0;
    for (let lv = 0; lv < 4; lv++) {
      for (let i = 0; i < n; i++) {
        const a = i * stepA;
        add(Math.cos(a) * r, y, Math.sin(a) * r, 1.32, 0.92, 0.52, lv < 3 ? 'stone' : 'timber', -a + Math.PI / 2);
      }
      y += 0.98; r *= 0.93;
    }
    for (let i = 0; i < n; i++) { const a = i * stepA; add(Math.cos(a) * r * 0.92, y, Math.sin(a) * r * 0.92, 1.2, 0.55, 0.5, 'timber', -a + Math.PI / 2); }
    const capY = y + 0.55;
    add(0, capY, 0, 2.5, 0.4, 2.5, 'tile');
    const hubY = capY + 1.1, reach = r * 0.92 + 0.35;
    add(0, hubY, reach, 0.55, 0.55, 0.55, 'timber');
    for (let k = 1; k <= 5; k++) {
      const d = k * 0.62;
      add(d, hubY, reach, 0.62, 0.26, 0.2, 'timber');
      add(-d, hubY, reach, 0.62, 0.26, 0.2, 'timber');
      add(0, hubY + d, reach, 0.26, 0.62, 0.2, 'timber');
      add(0, hubY - d, reach, 0.26, 0.62, 0.2, 'timber');
    }
    for (let k = 0; k < 3; k++) {
      const d = 1.4 + k * 0.66;
      add(d, hubY + 0.42, reach, 1.05, 0.5, 0.09, 'hay');
      add(-d, hubY - 0.42, reach, 1.05, 0.5, 0.09, 'hay');
      add(0.42, hubY + d, reach, 0.5, 1.05, 0.09, 'hay');
      add(-0.42, hubY - d, reach, 0.5, 1.05, 0.09, 'hay');
    }
  }
  function tower() {
    const n = 8, stepA = TAU / n;
    let y = 0.32, r = 1.55;
    for (let lv = 0; lv < 7; lv++) {
      for (let i = 0; i < n; i++) {
        const a = i * stepA + (lv % 2) * stepA / 2;
        add(Math.cos(a) * r, y, Math.sin(a) * r, 1.22, 0.6, 0.55, 'stone', -a + Math.PI / 2);
      }
      y += 0.62; r *= 0.985;
    }
    add(0, y + 0.05, 0, 3.6, 0.3, 3.6, 'timber');
    for (let i = 0; i < n; i++) {   // 성가퀴
      const a = i * stepA;
      if (i % 2) continue;
      add(Math.cos(a) * 1.6, y + 0.55, Math.sin(a) * 1.6, 0.6, 0.7, 0.5, 'stone', -a + Math.PI / 2);
    }
    for (let k = 0; k < 3; k++) add(0, y + 1.0 + k * 0.42, 0, 3.0 - k * 0.9, 0.42, 3.0 - k * 0.9, 'tile', Math.PI / 4);
    add(0, y + 2.6, 0, 0.08, 1.6, 0.08, 'timber');
    add(0.45, y + 3.0, 0, 0.9, 0.5, 0.05, 'banner');
  }
  function cairn() {
    let y = 0.25, r = 0.9;
    for (let i = 0; i < 9; i++) {
      add((i % 2 ? 0.07 : -0.05), y, 0, r * 2, 0.42, r * 1.85, 'stone', i * 0.5);
      y += 0.46; r *= 0.86;
    }
    add(0, y + 0.3, 0, 0.5, 0.6, 0.5, 'banner', 0.6);
  }
  function wall() {
    const len = 13, step = 1.3;
    for (let r = 0; r < 3; r++) {
      for (let x = -len / 2; x <= len / 2 + 0.001; x += step) {
        if (Math.abs(x) < 1.2 && r < 2) continue;           // 가운데 성문
        add(x + (r % 2) * 0.3, 0.38 + r * 0.74, 0, 1.24, 0.72, 0.9, 'stone');
      }
    }
    for (let x = -len / 2; x <= len / 2 + 0.001; x += step * 2) add(x, 2.6, 0, 0.62, 0.62, 0.9, 'stone');
    add(0, 1.4, 0, 2.6, 0.3, 1.0, 'timber');
    for (const sx of [-1, 1]) {   // 양 끝 작은 탑
      for (let i = 0; i < 5; i++) add(sx * (len / 2 + 0.9), 0.4 + i * 0.74, 0, 1.4, 0.72, 1.4, 'stone');
      add(sx * (len / 2 + 0.9), 4.1, 0, 1.7, 0.3, 1.7, 'tile');
    }
    add(0, 3.4, 0.5, 1.2, 0.8, 0.05, 'banner');
  }

  const buildings = [];
  for (const def of BUILDING_DEFS) {
    const b = {
      ...def, max: def.hp, alive: true, blocks: [], top: 0, hitFlash: 0, falling: 0,
      pos: new THREE.Vector3(def.x, 0, def.z),
    };
    curB = b;
    if (def.type === 'MANOR') manor();
    else if (def.type === 'MILL') windmill();
    else if (def.type === 'HUT') hut(4.2, 3.4, 4);
    else if (def.type === 'TOWER') tower();
    else if (def.type === 'CAIRN') cairn();
    else wall();
    b.pos.y = Math.min(b.top * 0.5, 4.5);
    b.hpY = b.top + 0.8;
    // 반경: 블록이 퍼진 범위
    let rad = 0;
    for (const k of b.blocks) rad = Math.max(rad, Math.hypot(k.home.x - b.x, k.home.z - b.z) + Math.max(k.w, k.d) * 0.5);
    b.radius = rad;
    // 조준(탭)용 보이지 않는 상자
    const hit = new THREE.Mesh(new THREE.BoxGeometry(rad * 1.6, b.top, rad * 1.6), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(b.x, b.top / 2, b.z);
    hit.userData.bid = b.id;
    group.add(hit);
    b.mesh = hit;
    buildings.push(b);
  }
  curB = null;

  // 재질별 인스턴스 메시
  const meshes = {};
  const counts = {};
  for (const k of blocks) counts[k.mat] = (counts[k.mat] || 0) + 1;
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const texFor = { stone: T.stone, plaster: T.plaster, timber: T.timber, tile: T.tile, hay: T.timber, banner: null };
  for (const key of Object.keys(counts)) {
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, map: texFor[key] || null });
    const inst = new THREE.InstancedMesh(unit, m, counts[key]);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.castShadow = !lite && key !== 'banner';
    inst.receiveShadow = !lite;
    inst.frustumCulled = false;
    group.add(inst);
    meshes[key] = inst;
  }
  const used = {};
  for (const k of blocks) { k.mesh = meshes[k.mat]; k.index = (used[k.mat] = (used[k.mat] ?? -1) + 1); }

  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  const col = new THREE.Color();
  const dirty = new Set();
  function write(k) {
    e3.set(k.tilt || 0, k.ry || 0, k.roll || 0, 'YXZ');
    q4.setFromEuler(e3);
    const sc = k.gone ? 0.0001 : 1;
    s3.set(k.w * sc, k.h * sc, k.d * sc);
    m4.compose(v3.set(k.pos.x, k.pos.y, k.pos.z), q4, s3);
    k.mesh.setMatrixAt(k.index, m4);
    dirty.add(k.mat);
  }
  function repaint(k) {
    col.set(k.tint || k.colour);
    k.mesh.setColorAt(k.index, col);
    if (k.mesh.instanceColor) k.mesh.instanceColor.needsUpdate = true;
  }
  function flush() {
    for (const key of dirty) meshes[key].instanceMatrix.needsUpdate = true;
    dirty.clear();
  }
  blocks.forEach((k) => { write(k); repaint(k); });
  flush();

  /* ── 블록 물리 (소드 월드 step과 같은 식 + 모바일 상한) ── */
  const GRAV = 22;
  const budget = lite ? 200 : 460;
  let awakeN = 0;
  function wake(k) { if (!k.awake) { k.awake = true; awakeN++; } k.loose = true; }
  function stepBlocks(dt) {
    if (!awakeN) return;
    let n = 0;
    for (const k of blocks) {
      if (!k.awake) continue;
      if (n++ > budget) {   // 너무 많이 움직이면 오래된 것부터 그 자리에서 멈춰요
        k.awake = false; awakeN--; continue;
      }
      k.vel.y -= GRAV * dt;
      k.pos.x += k.vel.x * dt; k.pos.y += k.vel.y * dt; k.pos.z += k.vel.z * dt;
      k.ry += k.spin * dt;
      k.roll = (k.roll || 0) + k.spin * dt * 0.6;
      k.spin *= Math.max(0, 1 - 1.6 * dt);
      const floor = k.h * 0.5;
      if (k.pos.y <= floor) {
        k.pos.y = floor;
        if (k.vel.y < 0) k.vel.y = -k.vel.y * 0.22;
        k.vel.x *= Math.max(0, 1 - 5 * dt); k.vel.z *= Math.max(0, 1 - 5 * dt);
        k.spin *= Math.max(0, 1 - 6 * dt);
        // 눕히기: 땅에 닿으면 기울기를 천천히 0 또는 90°로
        k.tilt += (Math.round(k.tilt / (Math.PI / 2)) * (Math.PI / 2) - k.tilt) * Math.min(1, dt * 6);
        k.roll += (Math.round(k.roll / (Math.PI / 2)) * (Math.PI / 2) - k.roll) * Math.min(1, dt * 6);
        const sp = Math.abs(k.vel.x) + Math.abs(k.vel.y) + Math.abs(k.vel.z) + Math.abs(k.spin);
        if (sp < 0.4) { k.awake = false; awakeN--; k.vel.x = k.vel.y = k.vel.z = 0; k.spin = 0; }
      }
      // 투기장 밖 아주 멀리 날아가면 사라지게
      if (Math.abs(k.pos.x) > 140 || Math.abs(k.pos.z) > 140) { k.gone = true; k.awake = false; awakeN--; }
      write(k);
    }
    if (awakeN < 0) awakeN = 0;
    flush();
  }

  /* 받침을 잃은 블록: 같은 건물에서 맞은 블록 위(가로로 가까운)에 있던 블록은 떨어져요 */
  function unsupport(b, knocked) {
    if (!knocked.length) return;
    for (const k of b.blocks) {
      if (k.loose) continue;
      for (const q of knocked) {
        if (k.home.y <= q.home.y + 0.05) continue;
        if (Math.abs(k.home.x - q.home.x) < (k.w + q.w) * 0.5 && Math.abs(k.home.z - q.home.z) < (k.d + q.d) * 0.6) {
          wake(k); k.vel.x += rnd(-0.6, 0.6); k.vel.z += rnd(-0.6, 0.6); k.spin += rnd(-1, 1);
          break;
        }
      }
    }
  }

  /** 폭발: 반경 안 블록을 밖으로 튕겨요. 반환: 움직인 블록 수 */
  function blast(x, y, z, radius, power = 1, onlyBid = null, limit = 1e9, looseOnly = false) {
    const r2 = radius * radius;
    const lim = Math.min(limit, lite ? 70 : 140);
    let n = 0;
    const byB = new Map();
    for (const k of blocks) {
      if (n >= lim) break;
      if (k.gone) continue;
      if (onlyBid && k.bid !== onlyBid) continue;
      if (looseOnly && !k.loose) continue;
      const dx = k.pos.x - x, dy = k.pos.y - y, dz = k.pos.z - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2);
      const f = (1 - d / radius) ** 1.4 * power;
      const inv = 1 / Math.max(0.35, d);
      k.vel.x += dx * inv * f * 13;
      k.vel.z += dz * inv * f * 13;
      k.vel.y += (0.6 + 0.5 * Math.random()) * f * 11 + dy * inv * f * 5;
      k.spin += (Math.random() - 0.5) * f * 9;
      if (!k.loose) { if (!byB.has(k.bid)) byB.set(k.bid, []); byB.get(k.bid).push(k); }
      wake(k); n++;
      if (!k.tint && power > 0.5 && Math.random() < 0.6) { k.tint = '#5a4a3e'; repaint(k); }
    }
    for (const [bid, list] of byB) { const b = buildings.find((q) => q.id === bid); if (b) unsupport(b, list); }
    return n;
  }

  /** 블랙홀: 중심으로 끌어당겨요 (dt마다) */
  function pull(x, y, z, radius, power, dt) {
    const r2 = radius * radius;
    let n = 0;
    const byB = new Map();
    for (const k of blocks) {
      if (k.gone) continue;
      const dx = x - k.pos.x, dy = y - k.pos.y, dz = z - k.pos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2 || d2 < 0.09) continue;
      const d = Math.sqrt(d2);
      const f = (1 - d / radius) ** 1.5 * power * dt * 26;
      // 끌려가는 동시에 소용돌이처럼 돌아요
      k.vel.x += (dx / d) * f + (-dz / d) * f * 0.55;
      k.vel.y += (dy / d) * f + f * 0.18;
      k.vel.z += (dz / d) * f + (dx / d) * f * 0.55;
      // 중심 근처에선 속도를 줄여 뭉치게
      if (d < 1.6) { k.vel.x *= 0.86; k.vel.y *= 0.86; k.vel.z *= 0.86; }
      k.spin += 3 * dt;
      if (!k.loose) { if (!byB.has(k.bid)) byB.set(k.bid, []); byB.get(k.bid).push(k); }
      wake(k); n++;
    }
    for (const [bid, list] of byB) { const b = buildings.find((q) => q.id === bid); if (b) unsupport(b, list); }
    return n;
  }

  /** 바람(관통 화살·검기): (x,z)에서 (dx,dz) 방향 띠 안의 블록을 밀어요 */
  function gust(x, z, dx, dz, wide, power, reach = 14) {
    let n = 0;
    const byB = new Map();
    for (const k of blocks) {
      if (k.gone) continue;
      const along = (k.pos.x - x) * dx + (k.pos.z - z) * dz;
      if (along < -1 || along > reach) continue;
      const side = Math.abs((k.pos.x - x) * -dz + (k.pos.z - z) * dx);
      if (side > wide) continue;
      const f = (1 - side / wide) * power;
      k.vel.x += dx * f * 9; k.vel.z += dz * f * 9; k.vel.y += f * 3.5;
      k.spin += (Math.random() - 0.5) * f * 5;
      if (!k.loose) { if (!byB.has(k.bid)) byB.set(k.bid, []); byB.get(k.bid).push(k); }
      wake(k); n++;
      if (n > (lite ? 60 : 120)) break;
    }
    for (const [bid, list] of byB) { const b = buildings.find((q) => q.id === bid); if (b) unsupport(b, list); }
    return n;
  }

  /** 맞은 자리 블록을 조금 떼어내요(부분 파괴). HP 비율만큼 더 크게 부서져요 */
  function chip(b, pos, power = 1, from = null) {
    const lost = 1 - b.hp / b.max;
    const r = (1.2 + lost * 1.8) * Math.max(0.6, power) * (b.s / 1.6);
    // 맞은 면: 쏜 사람 쪽 벽(속이 빈 집도 앞벽에 구멍이 나요). 쏜 자리를 모르면 착탄점 방향
    const p = pos.clone();
    const sx = from ? from.x : p.x, sz = from ? from.z : p.z;
    let dx = sx - b.x, dz = sz - b.z, d = Math.hypot(dx, dz);
    if (d < 0.01) { dx = 0; dz = b.z > 0 ? -1 : 1; d = 1; }
    const rr = b.radius * (0.72 + Math.random() * 0.12);
    const jit = (Math.random() - 0.5) * b.radius * 0.6;
    p.x = b.x + (dx / d) * rr + (-dz / d) * jit;
    p.z = b.z + (dz / d) * rr + (dx / d) * jit;
    p.y = clamp(Number.isFinite(pos.y) ? pos.y : 1, 0.5, b.top * 0.9) * (0.6 + Math.random() * 0.6);
    return blast(p.x, p.y, p.z, r, 0.55 + power * 0.5, b.id, 22 + Math.round(lost * 30));
  }

  /** 무너짐: 위에서부터 순서대로 블록을 흩어 떨어뜨려요 (붕괴 애니메이션) */
  function collapse(b) {
    b.alive = false;
    b.falling = 1.6;
    const list = b.blocks.filter((k) => !k.gone).sort((a, q) => q.home.y - a.home.y);
    list.forEach((k, i) => {
      k._delay = (i / Math.max(1, list.length)) * 0.9;
      k._pending = true;
    });
    b._collapse = list;
  }
  function stepCollapse(dt) {
    for (const b of buildings) {
      if (!b._collapse) continue;
      b.falling = Math.max(0, b.falling - dt);
      let left = 0;
      for (const k of b._collapse) {
        if (!k._pending) continue;
        k._delay -= dt;
        if (k._delay > 0) { left++; continue; }
        k._pending = false;
        const ox = k.home.x - b.x, oz = k.home.z - b.z, od = Math.hypot(ox, oz) || 1;
        k.vel.x += (ox / od) * rnd(1, 4) + rnd(-1, 1);
        k.vel.z += (oz / od) * rnd(1, 4) + rnd(-1, 1);
        k.vel.y += rnd(0, 3);
        k.spin += rnd(-4, 4);
        if (!k.tint) { k.tint = Math.random() < 0.5 ? '#6a5a4c' : null; if (k.tint) repaint(k); }
        wake(k);
      }
      if (!left) b._collapse = null;
    }
  }

  function reset() {
    for (const k of blocks) {
      k.pos.x = k.home.x; k.pos.y = k.home.y; k.pos.z = k.home.z;
      k.ry = k.home.ry; k.tilt = k.home.tilt; k.roll = k.home.roll;
      k.vel.x = k.vel.y = k.vel.z = 0; k.spin = 0;
      k.awake = false; k.loose = false; k.gone = false; k._pending = false;
      if (k.tint) { k.tint = null; repaint(k); }
      write(k);
    }
    awakeN = 0;
    flush();
    for (const b of buildings) { b.hp = b.max; b.alive = true; b.hitFlash = 0; b._collapse = null; b.falling = 0; }
  }

  /* ── 매 프레임 ── */
  function update(dt) {
    for (const c of clouds) { c.position.x += c.userData.v * dt; if (c.position.x > 120) c.position.x = -120; }
    stepCollapse(dt);
    stepBlocks(dt);
  }

  function dispose() {
    group.traverse((o) => {
      if (o.isMesh || o.isSprite || o.isInstancedMesh) {
        if (o.geometry) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => { if (m) m.dispose(); });
      }
    });
    unit.dispose();
    disposables.forEach((t) => t.dispose && t.dispose());
  }

  const stats = () => ({ blocks: blocks.length, awake: awakeN, loose: blocks.filter((k) => k.loose).length });
  return Promise.resolve({
    group, buildings, blocks, ARENA_R, FIELD_Z,
    update, dispose, reset, blast, pull, gust, chip, collapse, stats, sky, sun, hemi,
  });
}
