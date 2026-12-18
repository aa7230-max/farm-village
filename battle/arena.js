import { mergedBoxEdges, inkTone, blendHex } from './harmony.js?v=2026.12.19.83';
/* ⚔️ 1:1 마법 배틀 — 투기장 v2 (소드 월드 village.js · arena.js의 '부서지는 블록 건물'을 흡수한 판)
   ────────────────────────────────────────────────────────────────────────
   · 소드 월드처럼 집·풍차·망루·성벽·결계석을 **블록 하나하나**(InstancedMesh)로 쌓아요.
     마법이 닿으면 맞은 자리의 블록이 실제로 튕겨 나가고(부분 파괴), 그 위 블록은 받침을 잃고 떨어져요.
     HP가 다 닳으면 위에서부터 차례로 무너지며 잔해가 땅에 남아요.
   · 블랙홀(pull) · 폭발(blast) · 바람(gust)을 블록에 그대로 걸 수 있어요 (소드 월드와 같은 식).
   · 양 진영 10채씩 (대저택·풍차·오두막·망루·결계석 탑·성벽·예배당·헛간·대장간·곡물 창고).
   · 텍스처는 파일 없이 캔버스로 그려요(벽돌·회벽·나무결·기와). 그리는 호출은 재질당 1번(인스턴스).
   · 모바일: 움직이는 블록 수 상한(budget)·그림자 끔·나무/꽃 인스턴스로 그리기 호출을 크게 줄였어요.
   three는 팜월드가 이미 불러 둔 전역 THREE(r128)를 써요. */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = (a, b) => a + Math.random() * (b - a);

/* 🗺️ 필드 확장 배율 — 중앙 광장·건물·엄폐물·소품 좌표를 한 번에 넓혀요(1.45배).
   건물 크기(s)는 그대로 두고 '자리'만 넓혀서 건물 사이 거리·은신·추격 공간이 함께 늘어나요. */
export const FIELD_SCALE = 1.82; // v20 맵 더 크게 (건물 자리만 넓혀 패드 부담 없이)
export const ARENA_R = 25 * FIELD_SCALE;          // 걸어 다닐 수 있는 원(투기장 돌바닥)
export const FIELD_Z = 46 * FIELD_SCALE;          // 진영 끝(성벽)까지
export const WALK_RX = 42 * FIELD_SCALE, WALK_RZ = 48 * FIELD_SCALE;   // 울타리 안: 타원으로 걸을 수 있어요

/* 한 진영의 건물 배치 (플레이어 쪽 z>0, 적 쪽은 z를 뒤집어요) */
const LAYOUT = [
  // hp: 스킬 데미지를 낮춘 만큼 건물도 함께 낮춰 목표(건물 파괴)가 210초 안에 끝나게 했어요
  { key: 'manor', type: 'MANOR', name: '대저택', em: '🏰', x: -17, z: 34, hp: 340, s: 1.75 },
  { key: 'mill', type: 'MILL', name: '풍차', em: '🌬️', x: 18, z: 34, hp: 280, s: 1.6 },
  { key: 'hut', type: 'HUT', name: '오두막', em: '🏠', x: 0, z: 31, hp: 220, s: 1.55 },
  { key: 'tower', type: 'TOWER', name: '망루', em: '🗼', x: -31, z: 17, hp: 235, s: 1.6 },
  { key: 'cairn', type: 'CAIRN', name: '결계석 탑', em: '🗿', x: 31, z: 17, hp: 190, s: 1.9 },
  { key: 'wall', type: 'WALL', name: '성벽', em: '🧱', x: 0, z: 45, hp: 380, s: 1.6 },
  { key: 'chapel', type: 'CHAPEL', name: '종탑 예배당', em: '⛪', x: -33, z: 30, hp: 310, s: 1.45 },
  { key: 'barn', type: 'BARN', name: '붉은 헛간', em: '🐄', x: 33, z: 30, hp: 265, s: 1.45 },
  { key: 'forge', type: 'FORGE', name: '대장간', em: '⚒️', x: -15, z: 20, hp: 225, s: 1.45 },
  { key: 'granary', type: 'GRANARY', name: '곡물 창고', em: '🌾', x: 15, z: 20, hp: 205, s: 1.5 },
];

export const BUILDING_DEFS = [];
for (const side of ['player', 'enemy']) {
  for (const L of LAYOUT) {
    BUILDING_DEFS.push({
      ...L, id: `${L.key}_${side === 'player' ? 'p' : 'e'}`, side,
      name: (side === 'player' ? '내 ' : '적의 ') + L.name,
      x: L.x * FIELD_SCALE,
      z: (side === 'player' ? L.z : -L.z) * FIELD_SCALE,
      ry: side === 'player' ? Math.PI : 0,      // 문이 투기장 쪽을 보게
      enter: L.type === 'HUT' || L.type === 'FORGE',   // 🏠 안에 들어가 숨을 수 있는 건물
    });
  }
}

/* 🏚️ v6 소형 은신 가옥 — 필드 곳곳에 작은 집을 여러 채 풀어, 숨고 이동하며 기습하는 재미를 살려요.
   큰 건물 사이 빈 자리에 놓았고, 문이 있어 드나들어 숨을 수 있어요(110hp — 쉽게 부서지지만 숨기엔 좋아요). */
const SHACKS = [
  { key: 'shackA', x: -8, z: 38 },
  { key: 'shackB', x: 8, z: 38 },
  { key: 'shackC', x: -25, z: 20 },
  { key: 'shackD', x: 25, z: 20 },
];
for (const side of ['player', 'enemy']) {
  for (const S of SHACKS) {
    BUILDING_DEFS.push({
      ...S, type: 'SHACK', em: '🏚️', hp: 110, s: 1, cover: false,
      name: (side === 'player' ? '내 ' : '적의 ') + '작은 오두막',
      id: `${S.key}_${side === 'player' ? 'p' : 'e'}`, side, enter: true,
      x: S.x * FIELD_SCALE,
      z: (side === 'player' ? S.z : -S.z) * FIELD_SCALE,
      ry: side === 'player' ? Math.PI : 0,
    });
  }
}
/* 🏚️ 중앙에도 작은 집 두 채 — 서로 숨는 자리를 바꾸며 기습해요 (승패 숫자에는 안 들어감) */
for (const S of [{ key: 'shackM1', x: -11, z: -0.5 }, { key: 'shackM2', x: 11, z: 0.5 }]) {
  BUILDING_DEFS.push({
    ...S, type: 'SHACK', name: '작은 오두막', em: '🏚️', hp: 110, s: 1,
    id: S.key + '_c', side: 'neutral', own: 'player', enter: true, ry: S.x < 0 ? Math.PI / 2 : -Math.PI / 2,
    x: S.x * FIELD_SCALE, z: S.z * FIELD_SCALE,
  });
}

/* 엄폐물: 숨고 피하는 지형. 부서지지만 승패에는 세지 않아요(side 'neutral').
   z>0 쪽은 내 것(own 'player'), z<0 쪽은 상대 것 — 온라인에서 체력을 누가 정할지 나누려고요. */
const COVERS = [
  { key: 'wallL', type: 'C_WALL', name: '돌담', em: '🪨', x: -8, z: 5, hp: 240 },
  { key: 'wallR', type: 'C_WALL', name: '돌담', em: '🪨', x: 8, z: 5, hp: 240 },
  { key: 'rockL', type: 'C_ROCK', name: '바위', em: '🪨', x: -17, z: 3.5, hp: 320 },
  { key: 'rockR', type: 'C_ROCK', name: '바위', em: '🪨', x: 17, z: 3.5, hp: 320 },
  { key: 'crate', type: 'C_CRATE', name: '나무 상자', em: '📦', x: 0, z: 15.5, hp: 160 },
  { key: 'pilL', type: 'C_PILLAR', name: '부서진 기둥', em: '🏛️', x: -11.5, z: 13, hp: 200 },
  { key: 'pilR', type: 'C_PILLAR', name: '부서진 기둥', em: '🏛️', x: 11.5, z: 13, hp: 200 },
  // 🪜 단차(낮은 발판): 걸어 올라서서 고지대처럼 써요
  { key: 'stepL', type: 'C_STEP', name: '돌 단', em: '🪨', x: -23, z: 8, hp: 420, low: true },
  { key: 'stepR', type: 'C_STEP', name: '돌 단', em: '🪨', x: 23, z: 8, hp: 420, low: true },
  { key: 'crate2', type: 'C_CRATE', name: '나무 상자', em: '📦', x: -4, z: 22, hp: 160 },
];
for (const side of ['player', 'enemy']) {
  for (const C of COVERS) {
    BUILDING_DEFS.push({
      ...C, s: 1, cover: true, side: 'neutral', own: side,
      id: `cv_${C.key}_${side === 'player' ? 'p' : 'e'}`,
      x: C.x * FIELD_SCALE,
      z: (side === 'player' ? C.z : -C.z) * FIELD_SCALE,
      ry: side === 'player' ? Math.PI : 0,
    });
  }
}
/* 🪨 맵 중앙 엄폐물 (양쪽 공통 — 한 번만) */
const CENTER = [
  { key: 'midL', type: 'C_ROCK', name: '바위', em: '🪨', x: -6.2, z: 0.4, hp: 340 },
  { key: 'midR', type: 'C_ROCK', name: '바위', em: '🪨', x: 6.2, z: -0.4, hp: 340 },
  { key: 'dais', type: 'C_STEP', name: '돌 단상', em: '🪨', x: 0, z: 0, hp: 460, low: true },
];
for (const C of CENTER) {
  BUILDING_DEFS.push({
    ...C, s: 1, cover: true, side: 'neutral', own: 'player',
    id: `cv_${C.key}_c`, ry: 0,
    x: C.x * FIELD_SCALE, z: C.z * FIELD_SCALE,
  });
}

/* 🎯 기술 연습장 배치 — 아파트·건물 표적을 앞쪽(z<0)에 줄지어 세워요.
   side 'enemy' = 조준·피해·체력 막대가 그대로 동작하는 표적, 승패는 연습 모드에서 끕니다.
   새 표적 종류를 늘리려면 여기에 한 줄 + 아래 생성 함수 하나면 돼요(절차적 블록, 외부 에셋 0). */
export const PRACTICE_DEFS = [
  { key:'aptA', type:'APART', name:'연습 아파트 A', em:'🏢', x:-25, z:-32, hp:900,  s:1.25, floors:6, side:'enemy', ry:0 },
  { key:'aptB', type:'APART', name:'연습 아파트 B', em:'🏢', x:0,   z:-38, hp:1250, s:1.35, floors:8, side:'enemy', ry:0 },
  { key:'aptC', type:'APART', name:'연습 아파트 C', em:'🏢', x:25,  z:-32, hp:760,  s:1.2,  floors:5, side:'enemy', ry:0 },
  { key:'pmanor', type:'MANOR', name:'연습 대저택', em:'🏰', x:-39, z:-15, hp:520, s:1.6, side:'enemy', ry:0 },
  { key:'ptower', type:'TOWER', name:'연습 망루', em:'🗼', x:39,  z:-15, hp:380, s:1.6, side:'enemy', ry:0 },
  { key:'phut',   type:'HUT',   name:'연습 오두막', em:'🏠', x:-15, z:-17, hp:260, s:1.55, side:'enemy', ry:0 },
  { key:'pbarn',  type:'BARN',  name:'연습 헛간', em:'🐄', x:15,  z:-17, hp:340, s:1.45, side:'enemy', ry:0 },
  { key:'pwall',  type:'WALL',  name:'연습 성벽', em:'🧱', x:0,   z:-20, hp:560, s:1.35, side:'enemy', ry:0 },
  { key:'pcrate', type:'C_CRATE', name:'표적 상자', em:'📦', x:-8, z:-7, hp:150, s:1.2, cover:true, side:'neutral', own:'enemy', ry:0 },
  { key:'prock',  type:'C_ROCK',  name:'표적 바위', em:'🪨', x:8,  z:-7, hp:300, s:1.2, cover:true, side:'neutral', own:'enemy', ry:0 },
  { key:'ppil',   type:'C_PILLAR',name:'표적 기둥', em:'🏛️', x:0,  z:-9, hp:220, s:1.2, cover:true, side:'neutral', own:'enemy', ry:0 },
].map(d=>({ ...d, id:'pr_'+d.key }));

/* ── 캔버스 텍스처 (파일 0개) ── */
function canvasTex(THREE, draw, size = 128) {   // v65 텍스처 해상도 2배
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 16;   // v83 비스듬한 바닥 선명도 최대 (GPU 샘플링이라 렉 영향 작음)   // v65 비스듬히 봐도 선명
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
    crate: canvasTex(THREE, (g, s) => {
      g.fillStyle = '#f4ece2'; g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(70,40,20,.55)'; g.lineWidth = 5; g.strokeRect(3, 3, s - 6, s - 6);
      g.beginPath(); g.moveTo(5, 5); g.lineTo(s - 5, s - 5); g.stroke();
      noise(g, s, 0.1);
    }),
    glow: canvasTex(THREE, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    }),
    tile: canvasTex(THREE, (g, s) => {
      g.fillStyle = '#fff4ee'; g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(90,30,10,.28)';
      for (let y = 0; y < s; y += s / 4) for (let x = 0; x < s; x += s / 4) {
        g.beginPath(); g.arc(x + s / 8 + ((y / (s / 4)) % 2) * s / 8, y + s / 4, s / 8, Math.PI, 0); g.fill();
      }
    }),
    /* 🕳 크레이터 한 장 — 가운데가 까맣게 꺼지고 테두리로 갈수록 퍼지는 자국 */
    crater: canvasTex(THREE, (g, s) => {
      const c = s / 2;
      const gr = g.createRadialGradient(c, c, 0, c, c, c);
      gr.addColorStop(0, 'rgba(6,5,4,1)');
      gr.addColorStop(0.45, 'rgba(16,11,7,.98)');
      gr.addColorStop(0.7, 'rgba(42,30,20,.92)');
      gr.addColorStop(0.86, 'rgba(96,74,50,.55)');
      gr.addColorStop(1, 'rgba(120,96,66,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 90; i++) {   // 부서진 바닥의 결
        const a = Math.random() * Math.PI * 2, r = Math.random() * c * 0.92;
        g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '150,124,90'},${Math.random() * 0.35})`;
        g.beginPath(); g.arc(c + Math.cos(a) * r, c + Math.sin(a) * r, Math.random() * 2.6 + 0.5, 0, Math.PI * 2); g.fill();
      }
    }, 128),
    scorch: canvasTex(THREE, (g, s) => {
      const c = s / 2;
      const gr = g.createRadialGradient(c, c, 0, c, c, c);
      gr.addColorStop(0, 'rgba(10,8,6,.85)');
      gr.addColorStop(0.6, 'rgba(24,18,12,.55)');
      gr.addColorStop(1, 'rgba(30,22,14,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    }, 96),
  };
}

const PALETTE = {
  stone: ['#a49d90', '#9a9488', '#b0a897', '#8f8a80', '#aba293'],
  plaster: ['#ece2c8', '#e4d9bd', '#f2e9d3'],
  timber: ['#8a6440', '#7a5634', '#96704a', '#6e4c2e'],
  tile: { player: ['#5f8fd8', '#4f7fc8', '#6a9ae0'], enemy: ['#c2643a', '#b45a34', '#cc7042'], neutral: ['#8a8f7a', '#7d8270', '#969b84'] },
  hay: ['#d8b85a', '#cfae4f'],
  banner: { player: ['#7fd0ff'], enemy: ['#ff8f8f'], neutral: ['#e8e4d0'] },
  glass: ['#3f5f86', '#4a6c94', '#36557a'],
  plank: ['#b0463a', '#a23f35', '#bb5244'],
  iron: ['#4a4d55', '#3e4148'],
  ember: ['#ff8a2a', '#ffb347'],
  gold: ['#f0c65a'],
  flower: ['#ff8fb8', '#ffd34d', '#ffffff', '#b99cff'],
};

export function buildArena(THREE, opts = {}) {
  const lite = !!opts.lite;
  const DEFS = opts.practice ? PRACTICE_DEFS : opts.sky ? BUILDING_DEFS.filter(d=>d.cover) : BUILDING_DEFS; // v69 하늘은 마을 없이 블록 엄폐물만   // 🎯 연습장은 표적 배치만 바꿔요
  const group = new THREE.Group();
  const disposables = [];
  const loader = new THREE.TextureLoader();
  const tex = (file, repeat) => {
    const t = loader.load('assets/world/' + file);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 16;   // v83 비스듬한 바닥 선명도 최대 (GPU 샘플링이라 렉 영향 작음)   // v65 땅 텍스처 비스듬한 각도 선명도
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
    disposables.push(t);
    return t;
  };

  /* ── 하늘 ── */
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(250, 24, 14),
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
    s.position.set(rnd(-150, 150), rnd(40, 58), rnd(-140, 140));
    s.userData.v = rnd(0.25, 0.9);
    group.add(s);
    clouds.push(s);
  }

  const flags = [];
  const T = makeTextures(THREE);
  Object.values(T).forEach((t) => disposables.push(t));
  const T0 = (k) => T[k];

  /* ── 땅 ── */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), new THREE.MeshLambertMaterial({ map: tex('grass.webp', 48) }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  const plaza = new THREE.Mesh(
    new THREE.CircleGeometry(ARENA_R + 0.8, 72),
    new THREE.MeshLambertMaterial({ map: tex('stone_path.webp', 12), color: 0x4a5262 }),   // 캐릭터(밝은 색)가 잘 보이게 바닥은 차분한 회청색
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
  { // v53 넓은 하늘·격자 대지 재해석: 마을 광장 위에 옅은 마법 격자 1개 드로우콜
    const pts = [], R = ARENA_R + 18, step = 6;
    for (let x = -R; x <= R; x += step) pts.push(x, 0.028, -R, x, 0.028, R);
    for (let z = -R; z <= R; z += step) pts.push(-R, 0.028, z, R, 0.028, z);
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const grid = new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.13, depthWrite: false }));
    group.add(grid);
  }
  for (const [r, c, o] of [[ARENA_R * 0.42, 0x57b6ff, 0.3], [ARENA_R * 0.68, 0x8a5cff, 0.22], [ARENA_R * 0.9, 0xff8a2a, 0.26]]) {
    const inlay = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.42, 72), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false }));
    inlay.rotation.x = -Math.PI / 2; inlay.position.y = 0.045; group.add(inlay); disposables.push(inlay.geometry, inlay.material);
  }   // v76 광장 상감 고리
  const rim = new THREE.Mesh(new THREE.RingGeometry(ARENA_R + 0.5, ARENA_R + 1.1, 72), new THREE.MeshLambertMaterial({ color: 0x9a9080 }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = 0.03;
  group.add(rim);
  if (opts.sky) { // v69 영상 원리 재해석: 물 위 회색 격자 플랫폼 + 블록 탑/벽 (원본 에셋·코드 복제 없음)
    const water = new THREE.Mesh(new THREE.PlaneGeometry(620,620), new THREE.MeshLambertMaterial({color:0x2f7fb8,transparent:true,opacity:0.92}));
    water.rotation.x=-Math.PI/2; water.position.y=-0.55; group.add(water); disposables.push(water.geometry,water.material);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(190,1.1,190), new THREE.MeshLambertMaterial({color:0x39424e}));
    deck.position.y=-0.52; deck.receiveShadow=true; group.add(deck); disposables.push(deck.geometry,deck.material);
    // v76 고급 바닥면: 체커 타일 패널(인스턴스 1번) + 테두리 빛줄기 + 중앙 문양 고리 — 드로우콜 최소
    { const tileN=20, tileI=new THREE.InstancedMesh(new THREE.BoxGeometry(9.1,0.07,9.1),new THREE.MeshLambertMaterial({color:0xffffff}),tileN*tileN);
      const cols=[0x4e5966,0x414b58,0x5a6574,0x47525f].map(c=>new THREE.Color(c)); const d3=new THREE.Object3D(); let ti2=0;
      for(let ix=0;ix<tileN;ix++) for(let iz=0;iz<tileN;iz++){ d3.position.set(-90.25+ix*9.5,0.035,-90.25+iz*9.5); d3.rotation.set(0,0,0); d3.scale.set(1,1,1); d3.updateMatrix();
        tileI.setMatrixAt(ti2,d3.matrix); tileI.setColorAt(ti2,cols[(ix+iz)%2?0:1]); if((ix*7+iz*13)%17===0) tileI.setColorAt(ti2,cols[2]); ti2++; }
      tileI.receiveShadow=true; group.add(tileI); disposables.push(tileI.geometry,tileI.material);
      const trimMat=new THREE.MeshBasicMaterial({color:0x57b6ff,transparent:true,opacity:0.75});
      for(const [x,z,w,d] of [[0,-94.6,190,0.55],[0,94.6,190,0.55],[-94.6,0,0.55,190],[94.6,0,0.55,190]]){
        const trim=new THREE.Mesh(new THREE.BoxGeometry(w,0.16,d),trimMat); trim.position.set(x,0.08,z); group.add(trim); disposables.push(trim.geometry); }
      disposables.push(trimMat);
      for(const [r,c,o] of [[30,0x57b6ff,0.28],[38,0x8a5cff,0.2],[12,0xff8a2a,0.3]]){
        const ring=new THREE.Mesh(new THREE.RingGeometry(r,r+0.5,72),new THREE.MeshBasicMaterial({color:c,transparent:true,opacity:o,side:THREE.DoubleSide,depthWrite:false}));
        ring.rotation.x=-Math.PI/2; ring.position.y=0.1; group.add(ring); disposables.push(ring.geometry,ring.material); } }
    const pts=[]; for(let x=-95;x<=95;x+=9.5){pts.push(x,0.09,-95,x,0.09,95,-95,0.09,x,95,0.09,x);}
    const gg=new THREE.BufferGeometry(); gg.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));
    group.add(new THREE.LineSegments(gg,new THREE.LineBasicMaterial({color:0xaeb8c4,transparent:true,opacity:0.5})));
    const towerI=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshLambertMaterial({color:0xffffff,flatShading:true}),42);
    const cols=[0x9aa1ab,0xb7bdc7,0x878f9b,0xc6ccd6].map(c=>new THREE.Color(c)); const d2=new THREE.Object3D();
    const spots=[[-62,-58,10,34],[-38,-70,8,24],[42,-64,11,38],[68,-42,8,26],[-70,30,9,28],[64,52,10,32],[-48,68,8,22],[38,72,9,27],[-78,-8,7,20],[78,8,7,22],[0,-84,13,30],[0,84,13,26]];
    let ti=0; for(const [x,z,w,h] of spots){ for(let k=0;k<3 && ti<42;k++){ d2.position.set(x+(k-1)*w*0.55,h*(0.28+k*0.24),z+(k%2?w*0.3:-w*0.2)); d2.rotation.set(0,k*0.18,0); d2.scale.set(w,h*(0.55+k*0.28),w); d2.updateMatrix(); towerI.setMatrixAt(ti,d2.matrix); towerI.setColorAt(ti,cols[ti%4]); ti++; } }
    towerI.count=ti; towerI.castShadow=!lite; group.add(towerI);
    // v82 아티팩트식 맵: 떠 있는 바위섬·빛 기둥(인스턴스 2번, 가볍게) — 공중전 깊이감
    { const rockI=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshLambertMaterial({color:0xffffff,flatShading:true}),26);
      const rc=[0x8d99a8,0xa7b2c0,0x778391].map(c=>new THREE.Color(c)); const d4=new THREE.Object3D();
      for(let i=0;i<26;i++){ const a=i/26*Math.PI*2, r=52+(i%4)*16; d4.position.set(Math.cos(a)*r,7+(i%5)*5.5,Math.sin(a)*r); d4.rotation.set(i*0.7,i*1.3,0); const s=2.2+(i%3)*1.4; d4.scale.set(s,s*0.62,s); d4.updateMatrix(); rockI.setMatrixAt(i,d4.matrix); rockI.setColorAt(i,rc[i%3]); }
      group.add(rockI); disposables.push(rockI.geometry,rockI.material);
      const pilI=new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32,0.55,26,6),new THREE.MeshBasicMaterial({color:0x9fe4ff,transparent:true,opacity:0.34,depthWrite:false}),12);
      for(let i=0;i<12;i++){ const a=i/12*Math.PI*2; d4.position.set(Math.cos(a)*44,13,Math.sin(a)*44); d4.rotation.set(0,0,0); d4.scale.set(1,1,1); d4.updateMatrix(); pilI.setMatrixAt(i,d4.matrix); }
      group.add(pilI); disposables.push(pilI.geometry,pilI.material); }
    // 육각 결계 느낌의 얇은 파란 고리 장식(중앙)
    for(const [r,c,o] of [[18,0x57b6ff,0.5],[24,0x8a5cff,0.35]]){ const ring=new THREE.Mesh(new THREE.RingGeometry(r,r+0.45,6),new THREE.MeshBasicMaterial({color:c,transparent:true,opacity:o,side:THREE.DoubleSide,depthWrite:false})); ring.rotation.x=-Math.PI/2; ring.rotation.z=Math.PI/6; ring.position.y=0.09; group.add(ring); }
  }

  /* ── 나무·꽃·바위: 전부 인스턴스로 (그리기 호출 ≈ 6번) ── */
  const dummy = new THREE.Object3D();
  const trees = [];
  const ringN = lite ? 96 : 220;   // 🌲 GPU 인스턴싱 흡수: 나무를 늘려도 드로우콜은 그대로(인스턴스 3번)
  for (let i = 0; i < ringN; i++) {   // 울타리 밖 두 겹 숲
    const a = (i / ringN) * TAU + rnd(-0.04, 0.04);
    const k = 1.18 + (i % 2) * 0.16 + rnd(0, 0.18);
    trees.push({ x: Math.cos(a) * WALK_RX * k, z: Math.sin(a) * WALK_RZ * k, s: rnd(1.2, 2.1), ry: rnd(0, TAU) });
  }
  for (let i = 0; i < (lite ? 60 : 160); i++) {   // 멀리 흩어진 숲 — 인스턴싱이라 만 그루 원리대로 개수만 늘려요
    const a = rnd(0, TAU), r = rnd(104, 152);
    trees.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, s: rnd(1.6, 2.6), ry: rnd(0, TAU) });
  }
  for (let i = 0; i < 8; i++) {   // 투기장 옆 작은 숲 (건물 사이 빈자리)
    const sx = i % 2 ? 1 : -1;
    trees.push({ x: sx * rnd(48, 56), z: rnd(-9, 9), s: rnd(1.0, 1.4), ry: rnd(0, TAU) });
  }
  if (opts.practice) {   // 🎯 연습장 표적 사이 나무 — 콘 궁극기로 쓰러뜨리고 그을려요
    for (const [tx, tz] of [[-18,-26],[-7,-30],[8,-29],[18,-25],[-32,-22],[32,-22],[-12,-12],[12,-12],[-20,-36],[20,-36],[0,-47],[-38,-32],[38,-32]])
      trees.push({ x: tx, z: tz, s: rnd(1.3, 1.9), ry: rnd(0, TAU) });
  }
  const trunkI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.3, 1.8, 6), new THREE.MeshLambertMaterial({ color: 0x8a5f3c }), trees.length);
  const leafI = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.4, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), trees.length * 2);
  const leafCols = [0x4f9243, 0x6bb35a, 0x3f7a38, 0x84c96a].map((c) => new THREE.Color(c));
  trees.forEach((t, i) => {
    dummy.position.set(t.x, 0.9 * t.s, t.z); dummy.rotation.set(0, t.ry, 0); dummy.scale.setScalar(t.s); dummy.updateMatrix();
    trunkI.setMatrixAt(i, dummy.matrix);
    t.leaves = [];
    for (let k = 0; k < 2; k++) {
      const lx = t.x + rnd(-0.5, 0.5) * t.s, ly = (2.1 + k * 0.75) * t.s, lz = t.z + rnd(-0.5, 0.5) * t.s;
      t.leaves.push([lx, ly, lz]);
      dummy.position.set(lx, ly, lz);
      dummy.scale.setScalar(t.s * (k ? 0.8 : 1.05)); dummy.updateMatrix();
      leafI.setMatrixAt(i * 2 + k, dummy.matrix);
      leafI.setColorAt(i * 2 + k, leafCols[(i + k) % 4]);
    }
  });
  trunkI.castShadow = leafI.castShadow = !lite;
  group.add(trunkI, leafI);
  // 🎨 나무 접지 그림자: 바닥색 섞은 타원이 나무를 땅에 붙여요 (인스턴스 1번)
  const treeShadowI = new THREE.InstancedMesh(new THREE.CircleGeometry(1.5, 18),
    new THREE.MeshBasicMaterial({ color: blendHex(0x2e4423, 0xcfe9f5, 0.12), transparent: true, opacity: 0.28, depthWrite: false }), trees.length);
  trees.forEach((t, i) => {
    dummy.position.set(t.x + 0.4 * t.s, 0.025, t.z + 0.3 * t.s); dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.scale.set(t.s, t.s * 0.62, 1); dummy.updateMatrix(); treeShadowI.setMatrixAt(i, dummy.matrix);
  });
  group.add(treeShadowI);

  const flowerN = lite ? 240 : 560;
  const flowerI = new THREE.InstancedMesh(new THREE.CircleGeometry(0.16, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), flowerN);
  const flowerCols = [0xffd34d, 0xff8fb8, 0xffffff, 0xb99cff, 0xff9f5a].map((c) => new THREE.Color(c));
  for (let i = 0; i < flowerN; i++) {
    let x, z;
    do { const a = rnd(0, TAU), r = rnd(ARENA_R + 2, 100); x = Math.cos(a) * r; z = Math.sin(a) * r; }
    while (BUILDING_DEFS.some((d) => Math.hypot(d.x - x, d.z - z) < 8));   // 건물 자리는 비워요
    dummy.position.set(x, 0.05, z); dummy.rotation.set(-Math.PI / 2 + rnd(-0.2, 0.2), 0, 0); dummy.scale.setScalar(rnd(0.8, 1.3)); dummy.updateMatrix();
    flowerI.setMatrixAt(i, dummy.matrix);
    flowerI.setColorAt(i, flowerCols[i % 5]);
  }
  group.add(flowerI);

  const rockN = 58;
  const rockI = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.7, 0), new THREE.MeshLambertMaterial({ color: 0x9aa0a6 }), rockN);
  for (let i = 0; i < rockN; i++) {
    let x, z;
    do { const a = rnd(0, TAU), r = rnd(ARENA_R + 2.5, 104); x = Math.cos(a) * r; z = Math.sin(a) * r; }
    while (BUILDING_DEFS.some((d) => Math.hypot(d.x - x, d.z - z) < 7));
    dummy.position.set(x, 0.25, z);
    dummy.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
    dummy.scale.set(rnd(0.6, 1.6), rnd(0.4, 1), rnd(0.6, 1.6)); dummy.updateMatrix();
    rockI.setMatrixAt(i, dummy.matrix);
  }
  rockI.castShadow = !lite;
  group.add(rockI);

  /* ── 먼 산맥 (안개에 묻혀 깊이감) ── */
  const mtnN = lite ? 16 : 26;
  const mtnI = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), mtnN);
  const capI = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), new THREE.MeshLambertMaterial({ color: 0xf4f8ff, flatShading: true }), mtnN);
  const mtnCols = [0x6f8f7a, 0x7d9a86, 0x65826f, 0x8aa48f].map((c) => new THREE.Color(c));
  for (let i = 0; i < mtnN; i++) {
    const a = (i / mtnN) * TAU + rnd(-0.08, 0.08), r = rnd(170, 215);
    const h = rnd(26, 52), w = rnd(22, 36);
    dummy.position.set(Math.cos(a) * r, h / 2 - 1, Math.sin(a) * r); dummy.rotation.set(0, rnd(0, TAU), 0);
    dummy.scale.set(w, h, w); dummy.updateMatrix();
    mtnI.setMatrixAt(i, dummy.matrix); mtnI.setColorAt(i, mtnCols[i % 4]);
    const ch = h * 0.3;
    dummy.position.y = h - 1 - ch / 2 + 0.2; dummy.scale.set(w * 0.3 + 0.4, ch, w * 0.3 + 0.4); dummy.updateMatrix();
    capI.setMatrixAt(i, dummy.matrix);
  }
  group.add(mtnI, capI);

  /* 🏔️ v54 절차 지형 (릴스 DeWntyXxGzh 원리만 — 무거운 에셋 대신 인스턴싱·LOD):
     언덕(납작한 원뿔 인스턴스)·강(굽은 띠 1메시)·바위 무리(인스턴스)를 울타리 밖에만 깔아요.
     드로우콜 +3, 텍스처·모델 0, lite는 개수 절반. 걸어 다니는 광장은 평평하게 유지. */
  {
    const hillN = lite ? 14 : 26;
    const hillI = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 9), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), hillN);
    const hillCols = [0x5d8a4c, 0x6f9a55, 0x527a42, 0x7fae62].map((c) => new THREE.Color(c));
    for (let i = 0; i < hillN; i++) {
      const a = (i / hillN) * TAU + rnd(-0.12, 0.12), r = rnd(112, 158);
      const w = rnd(16, 34), h = rnd(4, 11);
      dummy.position.set(Math.cos(a) * r, h / 2 - 0.4, Math.sin(a) * r);
      dummy.rotation.set(0, rnd(0, TAU), 0); dummy.scale.set(w, h, w * rnd(0.7, 1)); dummy.updateMatrix();
      hillI.setMatrixAt(i, dummy.matrix); hillI.setColorAt(i, hillCols[i % 4]);
    }
    group.add(hillI);
    // 강: 울타리 밖을 굽어 도는 띠 — 정점 색 그라데이션 1메시, 애니메이션 없음(가볍게)
    const riverPts = [], riverCol = [], seg = lite ? 36 : 60;
    const cDeep = new THREE.Color(0x3a7ca8), cShallow = new THREE.Color(0x8fd0e8);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU * 0.82 + 2.2, r = 118 + Math.sin(a * 3.1) * 14;
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r, wdt = 5.5 + Math.sin(a * 5) * 1.6;
      const nx = Math.cos(a), nz = Math.sin(a);
      riverPts.push(cx - nx * wdt, 0.045, cz - nz * wdt, cx + nx * wdt, 0.045, cz + nz * wdt);
      const cc = cDeep.clone().lerp(cShallow, 0.5 + 0.5 * Math.sin(a * 7));
      riverCol.push(cc.r, cc.g, cc.b, cc.r, cc.g, cc.b);
    }
    const riverGeo = new THREE.BufferGeometry();
    riverGeo.setAttribute('position', new THREE.Float32BufferAttribute(riverPts, 3));
    riverGeo.setAttribute('color', new THREE.Float32BufferAttribute(riverCol, 3));
    const riverIdx = [];
    for (let i = 0; i < seg; i++) { const b = i * 2; riverIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    riverGeo.setIndex(riverIdx); riverGeo.computeVertexNormals();
    const river = new THREE.Mesh(riverGeo, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.88 }));
    group.add(river); disposables.push(riverGeo, river.material);
    // v62 연못: 들어갈 수 있는 물 (수면 1메시 + 모래 테두리)
    const pond = new THREE.Mesh(new THREE.CircleGeometry(11, 28), new THREE.MeshLambertMaterial({ color: 0x3d9fd8, transparent: true, opacity: 0.82 }));
    pond.rotation.x = -Math.PI / 2; pond.position.set(-38, 0.07, 0); group.add(pond); disposables.push(pond.geometry, pond.material);
    const pondRim = new THREE.Mesh(new THREE.RingGeometry(10.6, 12.2, 28), new THREE.MeshLambertMaterial({ color: 0xd8c49a }));
    pondRim.rotation.x = -Math.PI / 2; pondRim.position.set(-38, 0.05, 0); group.add(pondRim); disposables.push(pondRim.geometry, pondRim.material);
    // 바위 무리: 강가·언덕 아래 큰 바위 인스턴스 (기존 작은 바위와 별개, 상한 고정)
    const boulderN = lite ? 18 : 34;
    const boulderI = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), boulderN);
    const bCols = [0x8a8f96, 0x9aa0a6, 0x7c828a].map((c) => new THREE.Color(c));
    for (let i = 0; i < boulderN; i++) {
      const a = rnd(0, TAU), r = rnd(96, 150), sc = rnd(1.2, 3.4);
      dummy.position.set(Math.cos(a) * r, sc * 0.32, Math.sin(a) * r);
      dummy.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
      dummy.scale.set(sc, sc * rnd(0.55, 0.85), sc); dummy.updateMatrix();
      boulderI.setMatrixAt(i, dummy.matrix); boulderI.setColorAt(i, bCols[i % 3]);
    }
    group.add(boulderI);
    // 🗺️ 거대 지형 청크/LOD: 중거리 고원 청크 + 원거리 거대 능선 청크를 시드 고정 배치.
    // 청크마다 인스턴스 1개씩만 더해 드로우콜 +2, lite는 절반. 하늘 비행(240m)에서 지평선이 넓어 보여요.
    const seedRnd = (() => { let seed = 20261218; return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; })();
    const plateauN = lite ? 12 : 24;
    const plateauI = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.25, 1, 7), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), plateauN);
    const plateauCols = [0x6f9a55, 0x7fae62, 0x5d8a4c, 0x8aa48f].map((c) => new THREE.Color(c)); // 팔레트 4톤
    for (let i = 0; i < plateauN; i++) {
      const a = (i / plateauN) * TAU + seedRnd() * 0.18, r = 168 + seedRnd() * 58;
      const w = 20 + seedRnd() * 26, h = 7 + seedRnd() * 13;
      dummy.position.set(Math.cos(a) * r, h / 2 - 0.6, Math.sin(a) * r);
      dummy.rotation.set(0, seedRnd() * TAU, 0); dummy.scale.set(w, h, w * (0.72 + seedRnd() * 0.4)); dummy.updateMatrix();
      plateauI.setMatrixAt(i, dummy.matrix); plateauI.setColorAt(i, plateauCols[i % 4]);
    }
    group.add(plateauI);
    const ridgeN = lite ? 18 : 36;
    const ridgeI = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 6), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), ridgeN);
    const ridgeCols = [0x65826f, 0x7d9a86, 0x8aa48f, 0x5a7268].map((c) => new THREE.Color(c));
    for (let i = 0; i < ridgeN; i++) {
      const a = (i / ridgeN) * TAU + seedRnd() * 0.12, r = 238 + seedRnd() * 92;
      const w = 38 + seedRnd() * 44, h = 42 + seedRnd() * 52;
      dummy.position.set(Math.cos(a) * r, h / 2 - 1.5, Math.sin(a) * r);
      dummy.rotation.set(0, seedRnd() * TAU, 0); dummy.scale.set(w, h, w * (0.68 + seedRnd() * 0.45)); dummy.updateMatrix();
      ridgeI.setMatrixAt(i, dummy.matrix); ridgeI.setColorAt(i, ridgeCols[i % 4]);
    }
    group.add(ridgeI);
    // 🍌 TerraBanana 원리 흡수: 색칠 지도처럼 높이·비탈로 색을 입혀요(바위 회색·숲 초록·호수 파랑·눈 흰색).
    // 실제 높이맵 파일 없이 시드 고정 절차 배치, 인스턴스 2번(색 띠 지형 + 빗물 침식 자국)만 추가.
    const bandN = lite ? 40 : 90;
    const bandI = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), bandN);
    const bandCols = [0x3d9fd8, 0x5d8a4c, 0x6f9a55, 0x8a8f96, 0xf4f8ff].map((c) => new THREE.Color(c)); // 물·풀·숲·바위·눈
    for (let i = 0; i < bandN; i++) {
      const a = seedRnd() * TAU, r = 150 + seedRnd() * 150, h = 3 + Math.pow(seedRnd(), 1.6) * 46, w = 14 + seedRnd() * 30;
      dummy.position.set(Math.cos(a) * r, h / 2 - 0.8, Math.sin(a) * r);
      dummy.rotation.set(0, seedRnd() * TAU, 0); dummy.scale.set(w, h, w * (0.7 + seedRnd() * 0.5)); dummy.updateMatrix();
      bandI.setMatrixAt(i, dummy.matrix);
      bandI.setColorAt(i, bandCols[h < 5 ? 0 : h < 14 ? 1 : h < 26 ? 2 : h < 38 ? 3 : 4]);   // 높이로 색 결정
    }
    group.add(bandI);
    const eroN = lite ? 24 : 56;   // 빗물에 깎인 자국: 비탈에 얇은 어두운 줄 인스턴스
    const eroI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 1, 0.18), new THREE.MeshLambertMaterial({ color: 0x4c5a44, flatShading: true }), eroN);
    for (let i = 0; i < eroN; i++) {
      const a = seedRnd() * TAU, r = 160 + seedRnd() * 130, h = 8 + seedRnd() * 22;
      dummy.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      dummy.rotation.set(0.5 + seedRnd() * 0.3, seedRnd() * TAU, 0); dummy.scale.set(1, h, 1); dummy.updateMatrix();
      eroI.setMatrixAt(i, dummy.matrix);
    }
    group.add(eroI);
  }

  /* ── 울타리: 걸을 수 있는 타원 경계 ── */
  const fenceN = lite ? 130 : 200;
  const postI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 1.2, 0.22), new THREE.MeshLambertMaterial({ color: 0x8a6440, map: T0('timber') }), fenceN);
  const railI = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.12, 0.08), new THREE.MeshLambertMaterial({ color: 0xa47a52, map: T0('timber') }), fenceN * 2);
  const ex = (t) => [Math.cos(t) * (WALK_RX + 1.5), Math.sin(t) * (WALK_RZ + 1.5)];
  for (let i = 0; i < fenceN; i++) {
    const t0 = (i / fenceN) * TAU, t1 = ((i + 1) / fenceN) * TAU;
    const [x0, z0] = ex(t0), [x1, z1] = ex(t1);
    dummy.position.set(x0, 0.6, z0); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    postI.setMatrixAt(i, dummy.matrix);
    const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(-(z1 - z0), x1 - x0);
    for (let k = 0; k < 2; k++) {
      dummy.position.set((x0 + x1) / 2, 0.45 + k * 0.42, (z0 + z1) / 2); dummy.rotation.set(0, ang, 0); dummy.scale.set(len, 1, 1); dummy.updateMatrix();
      railI.setMatrixAt(i * 2 + k, dummy.matrix);
    }
  }
  postI.castShadow = railI.castShadow = !lite;
  group.add(postI, railI);

  /* ── 투기장 가로등 (따뜻한 등불) ── */
  const lampN = 16;
  const poleI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.13, 3.4, 6), new THREE.MeshLambertMaterial({ color: 0x3e4148 }), lampN);
  const capL = new THREE.InstancedMesh(new THREE.ConeGeometry(0.42, 0.4, 4), new THREE.MeshLambertMaterial({ color: 0x3e4148 }), lampN);
  const bulbI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.5, 0.42), new THREE.MeshBasicMaterial({ color: 0xffd58a }), lampN);
  const glowTex = T0('glow');
  for (let i = 0; i < lampN; i++) {
    const a = (i / lampN) * TAU + TAU / 24, r = ARENA_R + 1.6;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    dummy.rotation.set(0, Math.PI / 4, 0); dummy.scale.set(1, 1, 1);
    dummy.position.set(x, 1.7, z); dummy.updateMatrix(); poleI.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, 3.6, z); dummy.updateMatrix(); bulbI.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, 4.05, z); dummy.updateMatrix(); capL.setMatrixAt(i, dummy.matrix);
    const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffc46a, transparent: true, opacity: 0.55, depthWrite: false }));
    g.position.set(x, 3.6, z); g.scale.set(2.2, 2.2, 1);
    group.add(g);
  }
  group.add(poleI, capL, bulbI);

  /* ── 마을 소품: 우물·나무통·상자·건초·덤불·수레 ── */
  const propList = { barrel: [], crate: [], hay: [], bush: [] };
  const near = (x, z, m) => BUILDING_DEFS.some((d) => Math.hypot(d.x - x, d.z - z) < m);
  for (const sd of [1, -1]) {
    for (const [x, z] of [[-9.4, 37.7], [9.4, 37.7], [-34.8, 37.7], [34.8, 37.7], [-11.6, 58], [11.6, 58], [-36.3, 58], [36.3, 58], [-58, 14.5], [58, 14.5]]) {
      const zz = z * sd;
      propList.barrel.push([x + rnd(-0.6, 0.6), zz + rnd(-0.6, 0.6)], [x + 0.9, zz + 0.3]);
      propList.crate.push([x - 1.1, zz - 0.4 * sd]);
      if (Math.random() < 0.6) propList.hay.push([x + rnd(-2, 2), zz + 2 * sd]);
    }
  }
  for (let i = 0; i < (lite ? 58 : 130); i++) {
    let x, z, tries = 0;
    do { const a = rnd(0, TAU), k = rnd(0.62, 1.05); x = Math.cos(a) * WALK_RX * k; z = Math.sin(a) * WALK_RZ * k; tries++; }
    while ((Math.hypot(x, z) < ARENA_R + 3 || near(x, z, 7.5)) && tries < 20);
    propList.bush.push([x, z]);
  }
  // 🗺️ 넓어진 광장 둘레에 통·상자·건초를 드문드문 — 가운데는 넓게 비워 둬요(공중전·추격 공간)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.27, r = ARENA_R * (0.62 + (i % 3) * 0.08);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (near(x, z, 7)) continue;
    propList.barrel.push([x, z]);
    if (i % 2) propList.crate.push([x + 1.1, z + 0.5 * (i % 4 ? 1 : -1)]);
    if (i % 3 === 0) propList.hay.push([x - 1.5, z - 0.9]);
  }
  const barrelI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.42, 0.42, 0.95, 10), new THREE.MeshLambertMaterial({ color: 0x9a6a3e, map: T0('timber') }), propList.barrel.length);
  const hoopI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 10), new THREE.MeshLambertMaterial({ color: 0x3e4148 }), propList.barrel.length * 2);
  propList.barrel.forEach(([x, z], i) => {
    dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
    dummy.position.set(x, 0.48, z); dummy.updateMatrix(); barrelI.setMatrixAt(i, dummy.matrix);
    for (let k = 0; k < 2; k++) { dummy.position.y = 0.2 + k * 0.56; dummy.updateMatrix(); hoopI.setMatrixAt(i * 2 + k, dummy.matrix); }
  });
  const crateI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.85, 0.85, 0.85), new THREE.MeshLambertMaterial({ color: 0xc09062, map: T0('crate') }), propList.crate.length);
  propList.crate.forEach(([x, z], i) => { dummy.position.set(x, 0.43, z); dummy.rotation.set(0, rnd(0, 1), 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); crateI.setMatrixAt(i, dummy.matrix); });
  const hayI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 0.7, 1.1, 12), new THREE.MeshLambertMaterial({ color: 0xdcbc5e, map: T0('timber') }), Math.max(1, propList.hay.length));
  propList.hay.forEach(([x, z], i) => { dummy.position.set(x, 0.7, z); dummy.rotation.set(Math.PI / 2, rnd(0, 3), 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); hayI.setMatrixAt(i, dummy.matrix); });
  hayI.count = propList.hay.length;
  const bushI = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.8, 0), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), propList.bush.length);
  propList.bush.forEach(([x, z], i) => {
    dummy.position.set(x, 0.4, z); dummy.rotation.set(0, rnd(0, 3), 0); dummy.scale.set(rnd(0.8, 1.6), rnd(0.6, 1.0), rnd(0.8, 1.6)); dummy.updateMatrix();
    bushI.setMatrixAt(i, dummy.matrix); bushI.setColorAt(i, leafCols[i % 4]);
  });
  for (const m of [barrelI, hoopI, crateI, hayI, bushI]) { m.castShadow = !lite; m.receiveShadow = !lite; }
  group.add(barrelI, hoopI, crateI, hayI, bushI);

  // 우물 두 개 (양 진영 앞마당) + 수레
  const stoneM = new THREE.MeshLambertMaterial({ color: 0xb0a897, map: T0('stone') });
  const woodM = new THREE.MeshLambertMaterial({ color: 0x8a6440, map: T0('timber') });
  for (const sd of [1, -1]) {
    const w = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.9, 12, 1, true), stoneM);
    ring.material.side = THREE.DoubleSide; ring.position.y = 0.45;
    const water = new THREE.Mesh(new THREE.CircleGeometry(1.0, 12), new THREE.MeshLambertMaterial({ color: 0x3d7fb8 }));
    water.rotation.x = -Math.PI / 2; water.position.y = 0.5;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.6, 0.9, 4), new THREE.MeshLambertMaterial({ color: sd > 0 ? 0x5f8fd8 : 0xc2643a }));
    roof.position.y = 2.75; roof.rotation.y = Math.PI / 4;
    w.add(ring, water, roof);
    for (const px of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.3, 0.16), woodM); post.position.set(px * 1.05, 1.4, 0); w.add(post); }
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 6), woodM); axle.rotation.z = Math.PI / 2; axle.position.y = 1.9; w.add(axle);
    w.position.set(-54, 0, 9 * sd);
    w.traverse((o) => { if (o.isMesh) { o.castShadow = !lite; o.receiveShadow = !lite; } });
    group.add(w);
    // 수레
    const cart = new THREE.Group();
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 1.3), woodM); bed.position.y = 0.85;
    cart.add(bed);
    for (const [wx, wz] of [[-0.7, 0.75], [0.7, 0.75], [-0.7, -0.75], [0.7, -0.75]]) {
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.12, 10), woodM); wh.rotation.x = Math.PI / 2; wh.position.set(wx, 0.45, wz); cart.add(wh);
    }
    const load = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 1.0), new THREE.MeshLambertMaterial({ color: 0xdcbc5e })); load.position.y = 1.3; cart.add(load);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.1), woodM); shaft.position.set(1.8, 0.7, 0); shaft.rotation.z = 0.25; cart.add(shaft);
    cart.position.set(57, 0, -6 * sd); cart.rotation.y = sd * 0.6;
    cart.traverse((o) => { if (o.isMesh) o.castShadow = !lite; });
    group.add(cart);
  }

  /* ── 양 진영 깃발 기둥 (투기장 입구) ── */
  for (const sd of [1, -1]) for (const sx of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 6, 6), new THREE.MeshLambertMaterial({ color: 0xdcd6c8 }));
    pole.position.set(sx * 10, 3, sd * (ARENA_R + 1.4));
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1), new THREE.MeshLambertMaterial({ color: sd > 0 ? 0x7fd0ff : 0xff8f8f, side: THREE.DoubleSide }));
    flag.position.set(sx * 10 + 0.95, 5.3, sd * (ARENA_R + 1.4));
    flag.userData.flag = true; flag.userData.ph = rnd(0, TAU);
    group.add(pole, flag);
    flags.push(flag);
  }

  /* ── 조명 ── */
  const hemi = new THREE.HemisphereLight(0xdff3ff, 0x6b8f4a, 0.95);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2d6, 1.05);
  sun.position.set(-24, 44, -16);
  sun.castShadow = !lite;
  if (!lite) {
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -115, right: 115, top: 115, bottom: -115, near: 1, far: 300 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0008;
  }
  group.add(sun);
  group.add(sun.target);

  /* ══════════════ 블록 건물 (소드 월드 방식) ══════════════ */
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
      cut: 1, cutT: 1,   // 🏠 숨을 집은 지붕·높은 벽을 숨기는 커트어웨이 값(1=보임, 0=사라짐)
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
        const inBack = curB && curB.backDoor && Math.abs(x) < door * 0.95 && r >= 0 && r < 3;
        if (!inBack) add(x, y, -sz / 2, 0.86, wh, wd, mat);
      }
      for (let z = -sz / 2 + SP; z <= sz / 2 - SP + 0.001; z += SP) {
        add(-sx / 2, y, z, 0.86, wh, wd, mat, Math.PI / 2);
        add(sx / 2, y, z, 0.86, wh, wd, mat, Math.PI / 2);
      }
    }
    // 창문: 유리 + 나무틀 + 진영색 덧문
    const wy = 0.24 + (wh + 0.02) * Math.min(rows - 1, 3) - 0.05;
    const win = (lx, lz, rot) => {
      const off = 0.29, c = Math.cos(rot), sn = Math.sin(rot);
      const px = (dx, dz) => [lx + dx * c + dz * sn, lz - dx * sn + dz * c];
      let q = px(0, off); add(q[0], wy, q[1], 0.62, 0.62, 0.06, 'glass', rot);
      q = px(0, off + 0.03); add(q[0], wy + 0.36, q[1], 0.86, 0.1, 0.12, 'timber', rot);
      add(q[0], wy - 0.36, q[1], 0.86, 0.1, 0.16, 'timber', rot);
      add(q[0], wy - 0.46, q[1] , 0.7, 0.12, 0.14, 'flower', rot);
      for (const sd of [-1, 1]) { q = px(sd * 0.47, off + 0.02); add(q[0], wy, q[1], 0.26, 0.64, 0.05, 'tile', rot); }
    };
    if (rows >= 4) {
      const fx = sx / 2 - 0.95;
      if (fx > 1.1) { win(-fx, sz / 2, 0); win(fx, sz / 2, 0); }
      win(0, -sz / 2, Math.PI);
      win(-sx / 2, 0, -Math.PI / 2); win(sx / 2, 0, Math.PI / 2);
    }
    // 나무 문 — 🏠 들어가 숨을 수 있는 집은 문을 안쪽으로 활짝 열어 둬요 (+ 뒷문도 뚫어 앞/뒤 우회)
    if (curB && curB.enter) {
      add(-0.68, 0.24 + 0.5, sz / 2 - 0.34, 0.56, 1.1, 0.09, 'timber', -1.05);
      add(0.68, 0.24 + 0.5, -sz / 2 + 0.34, 0.56, 1.1, 0.09, 'timber', 1.05);
    } else {
      add(-0.3, 0.24 + 0.5, sz / 2 - 0.05, 0.56, 1.1, 0.1, 'timber', 0);
      add(0.3, 0.24 + 0.5, sz / 2 - 0.05, 0.56, 1.1, 0.1, 'timber', 0);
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

  function chapel() {
    hut(4.2, 6.2, 6);   // 본당
    // 앞쪽 종탑: 돌 기둥 → 종루 → 첨탑
    const fz = 3.9;
    let y = 0.3;
    for (let lv = 0; lv < 9; lv++) {
      for (const [dx, dz] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) add(dx, y, fz + dz, 0.8, 0.6, 0.8, 'stone', 0);
      if (lv % 3 === 1) { add(0, y, fz + 0.75, 0.75, 0.6, 0.8, 'stone'); add(0, y, fz - 0.75, 0.75, 0.6, 0.8, 'stone'); }
      y += 0.62;
    }
    add(0, y - 0.2, fz + 1.18, 0.7, 0.7, 0.06, 'glass');           // 둥근 장미창 자리
    add(0, y + 0.1, fz, 2.4, 0.22, 2.4, 'timber');
    for (const [dx, dz] of [[-0.95, -0.95], [0.95, -0.95], [-0.95, 0.95], [0.95, 0.95]]) add(dx, y + 0.75, fz + dz, 0.26, 1.2, 0.26, 'stone');
    add(0, y + 0.7, fz, 0.6, 0.6, 0.6, 'gold');                    // 종
    add(0, y + 1.42, fz, 2.5, 0.22, 2.5, 'stone');
    for (let k = 0; k < 6; k++) add(0, y + 1.75 + k * 0.42, fz, 2.2 - k * 0.36, 0.44, 2.2 - k * 0.36, 'tile', Math.PI / 4);
    add(0, y + 4.5, fz, 0.1, 0.9, 0.1, 'gold');
    add(0, y + 4.65, fz, 0.5, 0.1, 0.1, 'gold');
    // 옆 버팀벽
    for (const sd of [-1, 1]) for (const z of [-1.8, 0.2]) {
      add(sd * 2.4, 0.5, z, 0.45, 1.0, 0.6, 'stone');
      add(sd * 2.3, 1.3, z, 0.35, 0.6, 0.5, 'stone');
    }
  }
  function barn() {
    const sx = 5.2, sz = 4.4, wh = 0.5;
    for (let r = 0; r < 6; r++) {
      const y = 0.26 + (wh + 0.02) * r, mat = r < 1 ? 'stone' : 'plank';
      for (let x = -sx / 2; x <= sx / 2 + 0.001; x += SP) {
        if (!(Math.abs(x) < 1.3 && r < 5)) add(x, y, sz / 2, 0.86, wh, 0.42, mat);
        add(x, y, -sz / 2, 0.86, wh, 0.42, mat);
      }
      for (let z = -sz / 2 + SP; z <= sz / 2 - SP + 0.001; z += SP) {
        add(-sx / 2, y, z, 0.86, wh, 0.42, mat, Math.PI / 2);
        add(sx / 2, y, z, 0.86, wh, 0.42, mat, Math.PI / 2);
      }
    }
    // 큰 문 (흰 X자 띠)
    for (const sd of [-1, 1]) {
      add(sd * 0.62, 1.35, sz / 2 + 0.06, 1.15, 2.6, 0.1, 'plank');
      add(sd * 0.62, 1.35, sz / 2 + 0.13, 0.14, 2.8, 0.06, 'plaster', 0, 0, 0.42);
      add(sd * 0.62, 1.35, sz / 2 + 0.13, 0.14, 2.8, 0.06, 'plaster', 0, 0, -0.42);
    }
    add(0, 2.82, sz / 2 + 0.1, 2.8, 0.16, 0.14, 'plaster');
    const top = 0.26 + (wh + 0.02) * 6;
    // 박공 삼각벽
    for (let k = 0; k < 4; k++) for (const zz of [sz / 2, -sz / 2]) add(0, top + 0.25 + k * 0.48, zz, sx - k * 1.25, 0.46, 0.4, 'plank');
    add(0, top + 1.0, sz / 2 + 0.22, 0.7, 0.7, 0.06, 'hay');       // 건초 다락문
    // 지붕 (진영 색 기와)
    for (let k = 0; k < 4; k++) {
      const t = k / 3;
      add(-(sx * 0.27) * (1 - t * 0.8), top + 0.3 + t * 1.55, 0, sx * 0.62, 0.16, sz + 0.9, 'tile', 0, 0, -0.62);
      add((sx * 0.27) * (1 - t * 0.8), top + 0.3 + t * 1.55, 0, sx * 0.62, 0.16, sz + 0.9, 'tile', 0, 0, 0.62);
    }
    add(0, top + 2.05, 0, 0.42, 0.22, sz + 1.0, 'timber');
    add(0, top + 2.45, 0, 0.5, 0.5, 0.5, 'gold', Math.PI / 4);      // 풍향계
    // 문 앞 건초 더미
    for (const [x, z] of [[-2.2, 3.2], [-1.4, 3.6], [2.3, 3.3], [-1.9, 3.3]]) add(x, 0.35 + (x === -1.9 ? 0.7 : 0), z, 0.9, 0.7, 0.7, 'hay', 0.3);
  }
  function forge() {
    const sx = 4.0, sz = 3.4;
    for (let r = 0; r < 4; r++) {
      const y = 0.24 + 0.46 * r;
      for (let x = -sx / 2; x <= sx / 2 + 0.001; x += SP) add(x, y, -sz / 2, 0.86, 0.44, 0.5, 'stone');
      for (let z = -sz / 2 + SP; z <= sz / 2 + 0.001; z += SP) {
        add(-sx / 2, y, z, 0.86, 0.44, 0.5, 'stone', Math.PI / 2);
        add(sx / 2, y, z, 0.86, 0.44, 0.5, 'stone', Math.PI / 2);
      }
    }
    // 앞이 트인 처마: 나무 기둥 + 기울어진 지붕
    for (const sd of [-1, 1]) add(sd * (sx / 2), 1.0, sz / 2 + 0.9, 0.24, 2.0, 0.24, 'timber');
    for (let k = 0; k < 4; k++) add(0, 2.25 + k * 0.18, sz / 2 + 0.8 - k * 1.2, sx + 0.8, 0.16, 1.3, 'tile', 0, 0.28);
    // 큰 굴뚝 + 화덕
    for (let i = 0; i < 9; i++) add(-1.0, 0.3 + i * 0.6, -0.9, 1.1, 0.58, 1.1, 'stone');
    add(-1.0, 0.55, -0.3, 0.8, 0.5, 0.2, 'ember');
    add(-1.0, 5.75, -0.9, 1.3, 0.2, 1.3, 'iron');
    // 모루 · 숫돌 · 무기 진열
    add(0.8, 0.35, 1.6, 0.5, 0.7, 0.4, 'timber');
    add(0.8, 0.82, 1.6, 0.9, 0.26, 0.34, 'iron');
    add(-0.4, 0.4, 2.3, 0.6, 0.6, 0.6, 'timber');
    add(-0.4, 0.75, 2.3, 0.5, 0.1, 0.5, 'ember');
    for (let k = 0; k < 4; k++) add(sx / 2 + 0.35, 0.9, -1.0 + k * 0.55, 0.06, 1.6, 0.14, 'iron', 0, 0.12);
    add(sx / 2 + 0.35, 1.5, -0.2, 0.12, 0.12, 2.4, 'timber');
  }
  function granary() {
    const n = 10, stepA = TAU / n;
    let y = 0.3, r = 1.7;
    for (let lv = 0; lv < 7; lv++) {
      for (let i = 0; i < n; i++) {
        const a = i * stepA + (lv % 2) * stepA / 2;
        add(Math.cos(a) * r, y, Math.sin(a) * r, 1.08, 0.6, 0.4, lv < 1 ? 'stone' : (lv % 3 === 2 ? 'timber' : 'plaster'), -a + Math.PI / 2);
      }
      y += 0.62;
    }
    for (let k = 0; k < 5; k++) add(0, y + 0.1 + k * 0.36, 0, 4.0 - k * 0.8, 0.36, 4.0 - k * 0.8, 'tile', k * 0.31);
    add(0, y + 2.0, 0, 0.2, 0.5, 0.2, 'gold');
    // 옆 창고 + 자루 더미
    for (let r2 = 0; r2 < 3; r2++) for (let x = -0.9; x <= 0.91; x += 0.9) add(2.7, 0.24 + r2 * 0.46, x, 1.4, 0.44, 0.86, 'timber', Math.PI / 2);
    add(2.7, 1.7, 0, 1.9, 0.16, 2.6, 'tile', 0, 0, 0.35);
    for (const [x, z] of [[1.4, 2.2], [0.6, 2.4], [1.0, 2.5]]) add(x, 0.3 + (z === 2.5 ? 0.5 : 0), z, 0.6, 0.55, 0.5, 'hay', 0.4);
  }

  function coverWall() {
    for (let r = 0; r < 3; r++) {
      for (let x = -2.4; x <= 2.41; x += 1.2) add(x + (r % 2) * 0.3 - 0.15, 0.38 + r * 0.74, 0, 1.18, 0.72, 0.9, 'stone');
    }
    add(-2.4, 2.45, 0, 0.9, 0.5, 0.9, 'stone', 0.2);
    add(1.6, 2.4, 0, 1.0, 0.4, 0.9, 'stone', -0.15);
    add(2.9, 0.3, 0.7, 0.7, 0.6, 0.7, 'stone', 0.6);
  }
  function coverRock() {
    const P = [[0, 0.55, 0, 2.6, 1.1, 2.2, 0.2], [0.3, 1.5, -0.1, 2.0, 0.9, 1.7, -0.3], [-0.2, 2.3, 0.1, 1.3, 0.8, 1.2, 0.5], [1.5, 0.4, 0.9, 1.0, 0.8, 1.0, 0.8], [-1.6, 0.35, -0.6, 1.1, 0.7, 1.0, 1.2]];
    for (const [x, y, z, w, h, d, r] of P) add(x, y, z, w, h, d, 'stone', r, 0.06, -0.05);
  }
  function coverCrate() {
    for (const [x, z] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) add(x, 0.5, z, 1.0, 1.0, 1.0, 'timber', 0.08);
    add(-0.3, 1.5, 0, 1.0, 1.0, 1.0, 'timber', 0.3);
    add(0.7, 1.45, 0.2, 0.9, 0.9, 0.9, 'timber', -0.2);
    add(-1.4, 0.45, 0.6, 0.9, 0.9, 0.9, 'plank', 0.5);
    add(0, 2.12, 0, 1.2, 0.12, 0.3, 'iron', 0.3);
  }
  function coverPillar() {
    for (let i = 0; i < 5; i++) add(0, 0.38 + i * 0.72, 0, 1.0, 0.7, 1.0, 'stone', i * 0.4);
    add(0.1, 3.95, 0, 1.3, 0.3, 1.3, 'stone', 0.2, 0.25);
    add(1.4, 0.4, 0.3, 0.8, 0.8, 1.9, 'stone', 0.9, 0, Math.PI / 2);   // 쓰러진 토막
    add(-0.9, 0.2, -0.7, 0.6, 0.4, 0.6, 'stone', 0.4);
  }
  /* 🪜 단차: 낮은 돌 단 — 걸어 올라설 수 있어요(고지대 사격·엄폐) */
  function coverStep() {
    add(0, 0.22, 0, 3.8, 0.44, 3.8, 'stone');
    add(0.25, 0.6, -0.2, 3.1, 0.36, 3.1, 'stone', 0.1);
    add(-0.2, 0.94, 0.25, 2.3, 0.32, 2.3, 'stone', -0.08);
    add(1.9, 0.28, 1.8, 0.9, 0.56, 0.9, 'stone', 0.5);   // 옆 디딤돌
  }

  /* 🏢 아파트: 층마다 창문·베란다를 단 절차적 블록 건물 (파일 에셋 0, InstancedMesh 그대로) */
  function apartment(floors = 6) {
    const W = 7.2, D = 4.4, fh = 1.12;
    for (let f = 0; f < floors; f++) {
      const y0 = 0.28 + f * fh;
      const wallMat = f === 0 ? 'stone' : 'plaster';
      for (let r = 0; r < 2; r++) {
        const y = y0 + r * 0.54;
        for (let x = -W / 2; x <= W / 2 + 0.001; x += SP) {
          if (!(f === 0 && r === 0 && Math.abs(x) < 0.8)) add(x, y, D / 2, 0.86, 0.52, 0.46, wallMat);
          add(x, y, -D / 2, 0.86, 0.52, 0.46, wallMat);
        }
        for (let z = -D / 2 + SP; z <= D / 2 - SP + 0.001; z += SP) {
          add(-W / 2, y, z, 0.86, 0.52, 0.46, wallMat, Math.PI / 2);
          add(W / 2, y, z, 0.86, 0.52, 0.46, wallMat, Math.PI / 2);
        }
      }
      // 창문 4개 + 베란다(앞면) — 층이 쌓일수록 아파트처럼 보여요
      for (const wx of [-2.7, -0.9, 0.9, 2.7]) {
        add(wx, y0 + 0.32, D / 2 + 0.26, 0.66, 0.66, 0.07, 'glass');
        add(wx, y0 + 0.72, D / 2 + 0.27, 0.8, 0.09, 0.1, 'timber');
      }
      if (f > 0) for (const bx of [-1.8, 1.8]) {
        add(bx, y0 - 0.06, D / 2 + 0.55, 2.4, 0.12, 0.95, 'stone');
        add(bx, y0 + 0.28, D / 2 + 0.98, 2.4, 0.09, 0.08, 'iron');
      }
      add(0, y0 + fh - 0.04, D / 2 + 0.05, W + 0.3, 0.1, 0.55, 'tile');   // 층 띠
    }
    const topY = 0.28 + floors * fh;
    add(0, topY + 0.12, 0, W + 0.7, 0.24, D + 0.7, 'tile');               // 옥상 슬래브
    add(-W / 4, topY + 0.55, 0, 1.4, 0.7, 1.6, 'stone');                  // 옥탑
    add(W / 4, topY + 0.45, -0.6, 0.9, 0.5, 0.9, 'iron');                 // 물탱크 자리
    add(0, 0.62, D / 2 + 0.04, 1.3, 1.15, 0.1, 'timber');                 // 현관문
    add(0, 1.32, D / 2 + 0.35, 2.2, 0.12, 0.8, 'tile');                   // 현관 지붕
    add(0, topY - 0.35, D / 2 + 0.28, 2.6, 0.5, 0.06, 'banner');          // 간판 띠
  }

  const buildings = [];
  for (const def of DEFS) {
    const b = {
      ...def, max: def.hp, alive: true, blocks: [], top: 0, hitFlash: 0, falling: 0,
      pos: new THREE.Vector3(def.x, 0, def.z),
    };
    curB = b;
    if (def.type === 'APART') apartment(def.floors || 6);
    else if (def.type === 'MANOR') manor();
    else if (def.type === 'MILL') windmill();
    else if (def.type === 'HUT') hut(4.2, 3.4, 4);
    else if (def.type === 'SHACK') hut(2.9, 2.4, 3);
    else if (def.type === 'TOWER') tower();
    else if (def.type === 'CAIRN') cairn();
    else if (def.type === 'CHAPEL') chapel();
    else if (def.type === 'BARN') barn();
    else if (def.type === 'FORGE') forge();
    else if (def.type === 'GRANARY') granary();
    else if (def.type === 'C_WALL') coverWall();
    else if (def.type === 'C_ROCK') coverRock();
    else if (def.type === 'C_CRATE') coverCrate();
    else if (def.type === 'C_PILLAR') coverPillar();
    else if (def.type === 'C_STEP') coverStep();
    else wall();
    b.pos.y = Math.min(b.top * 0.5, 4.5);
    b.hpY = b.top + 0.8;
    // 반경: 블록이 퍼진 범위
    let rad = 0;
    for (const k of b.blocks) rad = Math.max(rad, Math.hypot(k.home.x - b.x, k.home.z - b.z) + Math.max(k.w, k.d) * 0.5);
    b.radius = rad;
    // 🏠 들어가 숨을 수 있는 건물: 문(투기장 쪽) 방향과 안쪽 반경을 정해 둡니다 — 뒷문도 뚫렸어요
    if (b.enter) {
      const fx = Math.sin(b.ry), fz = Math.cos(b.ry);    // rx=π → (0,-1) 투기장 쪽
      b.front = new THREE.Vector3(fx, 0, fz);
      b.back = new THREE.Vector3(-fx, 0, -fz);
      b.backDoor = true;
      b.inner = Math.max(1.2, b.radius * 0.45);
      b.doorHalf = Math.max(0.8, b.radius * 0.2);      // 출입구 폭의 절반
      b.door = new THREE.Vector3(b.x + b.front.x * b.radius * 0.92, 0, b.z + b.front.z * b.radius * 0.92);
      b.doorBack = new THREE.Vector3(b.x + b.back.x * b.radius * 0.92, 0, b.z + b.back.z * b.radius * 0.92);
    }
    // 조준(탭)용 보이지 않는 상자
    const hit = new THREE.Mesh(new THREE.BoxGeometry(rad * 1.6, b.top, rad * 1.6), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(b.x, b.top / 2, b.z);
    hit.userData.bid = b.id;
    group.add(hit);
    b.mesh = hit;
    buildings.push(b);
  }
  curB = null;

  // 🎨 건물 모서리 먹선 외곽: 캐릭터 라인과 같은 세계로 (병합 1번, 옅게)
  group.add(mergedBoxEdges(THREE,
    buildings.map((b) => ({ x: b.x, z: b.z, w: b.radius * 1.25, d: b.radius * 1.25, h: b.top, ry: b.ry || 0 })),
    inkTone(0xcfe9f5, 0x6b8f4a), 0.28));
  // 재질별 인스턴스 메시
  const meshes = {};
  const counts = {};
  for (const k of blocks) counts[k.mat] = (counts[k.mat] || 0) + 1;
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const texFor = { stone: T.stone, plaster: T.plaster, timber: T.timber, tile: T.tile, hay: T.timber, plank: T.timber, banner: null };
  for (const key of Object.keys(counts)) {
    const m = key === 'ember' || key === 'gold'
      ? new THREE.MeshBasicMaterial({ color: 0xffffff })
      : new THREE.MeshLambertMaterial({ color: 0xffffff, map: texFor[key] || null });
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
    const sc = (k.gone ? 0.0001 : 1) * (k.cut == null ? 1 : k.cut);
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

  /** 🕸️ 파괴 단계: 체력이 줄면 금이 간 것처럼 블록이 어두워져요 (70%↓ 금 · 40%↓ 짙은 금 → 부분 붕괴 → 잔해) */
  function crackStage(b) {
    if (!b || !b.max) return 0;
    const r = b.hp / b.max;
    const stage = r <= 0 ? 3 : r < 0.4 ? 2 : r < 0.7 ? 1 : 0;
    if (b._crack === stage) return stage;
    b._crack = stage;
    if (stage > 0) b.blocks.forEach((k, i) => {
      if (k.loose || k.gone) return;
      if (stage === 1 && i % 5 === 0 && !k.tint) { k.tint = '#8a7a66'; repaint(k); }
      if (stage >= 2 && i % 3 === 0) { k.tint = '#5a4a3e'; repaint(k); }
    });
    return stage;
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
        k.vel.x += (ox / od) * rnd(2.5, 7) + rnd(-2, 2);
        k.vel.z += (oz / od) * rnd(2.5, 7) + rnd(-2, 2);
        k.vel.y += rnd(1, 5.5);
        k.spin += rnd(-8, 8);
        if (!k.tint) { k.tint = Math.random() < 0.5 ? '#6a5a4c' : null; if (k.tint) repaint(k); }
        wake(k);
      }
      if (!left) b._collapse = null;
    }
  }

  /* ══════════════ 지형 파괴 흔적: 크레이터 · 그을림 · 바닥 파편 ══════════════
     폭발이 땅에 닿으면 ①꾸륵 패인 자국(검은 바닥 + 돌려진테두리) ②그을림 ③튀어오른 바닥 조각이 남아요.
     그리는 호출을 아끼려고 흔적은 고정 개수만 만들고 가장 오래된 것부터 다시 써요. */
  const craterGeo = new THREE.CircleGeometry(1, 22);
  const craterRim = new THREE.RingGeometry(0.7, 1, 24);
  const decalGroup = new THREE.Group();
  decalGroup.renderOrder = 1;
  group.add(decalGroup);
  const craterMax = lite ? 8 : 18, scorchMax = lite ? 9 : 20;
  const craters = [], scorches = [];
  function newCrater() {
    const m = new THREE.Mesh(craterGeo, new THREE.MeshBasicMaterial({ map: T0('crater'), transparent: true, opacity: 1, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    const rim = new THREE.Mesh(craterRim, new THREE.MeshBasicMaterial({ color: 0x8a7458, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
    rim.rotation.x = -Math.PI / 2;
    const lip = new THREE.Mesh(craterRim, new THREE.MeshBasicMaterial({ map: T0('scorch'), color: 0x0a0705, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    lip.rotation.x = -Math.PI / 2;
    const crackPts = [];
    for (let i = 0; i < 9; i++) { const ang = i / 9 * Math.PI * 2, len = 1.5 + (i % 3) * 0.45; crackPts.push(0, 0, 0, Math.cos(ang) * len, 0, Math.sin(ang) * len); }
    const crackGeo = new THREE.BufferGeometry(); crackGeo.setAttribute('position', new THREE.Float32BufferAttribute(crackPts, 3));
    const crack = new THREE.LineSegments(crackGeo, new THREE.LineBasicMaterial({ color: 0x241a12, transparent: true, opacity: 0.75, depthWrite: false }));
    decalGroup.add(m, rim, lip, crack);
    return { m, rim, lip, crack, t: 0, seed: rnd(0, 6.28) };
  }
  function newScorch() {
    const m = new THREE.Mesh(craterGeo, new THREE.MeshBasicMaterial({ map: T0('scorch'), transparent: true, opacity: 0.9, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    decalGroup.add(m);
    return { m, t: 0, seed: rnd(0, 6.28) };
  }
  /** ⚡ 크레이터: 땅이 패이고 테두리가 부푸는 자국 (+ 바닥 파편) */
  function crater(x, z, r = 1.4, power = 1) {
    const r0 = clamp(r, 0.4, 6.5);
    let c = craters.find((q) => !q.m.visible);
    if (!c) {
      if (craters.length < craterMax) { c = newCrater(); craters.push(c); }
      else c = craters.reduce((a, q) => (a.t > q.t ? a : q), craters[0]);
    }
    const s = r0 * rnd(0.82, 1.16);
    c.t = 0;
    c.m.visible = c.rim.visible = c.lip.visible = true; if (c.crack) c.crack.visible = true;
    c.m.position.set(x, 0.036, z); c.rim.position.set(x, 0.05, z); c.lip.position.set(x, 0.033, z); if (c.crack) { c.crack.position.set(x, 0.062, z); c.crack.scale.setScalar(s); c.crack.rotation.y = c.seed; }
    c.m.scale.setScalar(s); c.rim.scale.setScalar(s * (1.14 + 0.22 * clamp(power,0,1.6))); c.rim.material.opacity = 0.45 + 0.3 * clamp(power,0,1); c.lip.scale.setScalar(s * 0.74);   // v83 졸트라크식 crater: 세게 터질수록 테두리 흙이 크게 밀려남
    c.m.rotation.z = c.rim.rotation.z = c.lip.rotation.z = c.seed;
    c.m.material.opacity = 0.8 + 0.2 * clamp(power, 0, 1);
    debrisBurst(x, z, Math.round(6 + 14 * clamp(power, 0, 1.6)), s);
    breakTerrain(x, z, s, power);   // v82 지형 입체 파괴
    return c;
  }
  /** 그을림: 검은 자국 (불·전격이 스친 자리) */
  function scorch(x, z, r = 0.8, power = 1) {
    let c = scorches.find((q) => !q.m.visible);
    if (!c) {
      if (scorches.length < scorchMax) { c = newScorch(); scorches.push(c); }
      else c = scorches.reduce((a, q) => (a.t > q.t ? a : q), scorches[0]);
    }
    c.t = 0;
    c.m.visible = true;
    c.m.position.set(x, 0.03, z);
    c.m.scale.setScalar(clamp(r, 0.3, 5) * rnd(0.8, 1.2));
    c.m.rotation.z = c.seed;
    c.m.material.opacity = 0.7 + 0.3 * clamp(power, 0, 1);
    return c;
  }

  /* 바닥 파편: 한 InstancedMesh로 굴러떨어지는 돌조각 */
  const debrisMax = lite ? 40 : 88;   // 풀링 상한 안에서 파편 풍성하게
  const debrisGeo = new THREE.BoxGeometry(1, 1, 1);
  const debrisMesh = new THREE.InstancedMesh(debrisGeo, new THREE.MeshLambertMaterial({ color: 0x7a6a56 }), debrisMax);
  debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  debrisMesh.frustumCulled = false;
  debrisMesh.castShadow = !lite;
  group.add(debrisMesh);
  const debrisPool = [];
  for (let i = 0; i < debrisMax; i++) debrisPool.push({ on: false, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, s: 0.2, rx: 0, ry: 0, rz: 0, spin: 0, life: 0 });
  const _bm = new THREE.Matrix4(), _bq = new THREE.Quaternion(), _be = new THREE.Euler(), _bp = new THREE.Vector3(), _bs = new THREE.Vector3();
  _bm.makeScale(0, 0, 0);
  for (let i = 0; i < debrisMax; i++) debrisMesh.setMatrixAt(i, _bm);
  debrisMesh.instanceMatrix.needsUpdate = true;
  let debrisOn = 0;
  function debrisBurst(x, z, n = 4, spread = 1) {
    for (let i = 0; i < n; i++) {
      const p = debrisPool.find((q) => !q.on);
      if (!p) return;
      const a = rnd(0, TAU), rr = rnd(0, spread * 0.7);
      p.on = true; debrisOn++;
      p.x = x + Math.cos(a) * rr; p.z = z + Math.sin(a) * rr; p.y = rnd(0.1, 0.5);
      p.vx = Math.cos(a) * rnd(2.5, 9); p.vz = Math.sin(a) * rnd(2.5, 9); p.vy = rnd(4.5, 13);
      p.s = rnd(0.16, 0.46) * Math.min(1.7, 0.7 + spread * 0.45);
      p.rx = rnd(0, 6.28); p.ry = rnd(0, 6.28); p.rz = rnd(0, 6.28); p.spin = rnd(-8, 8);
      p.life = rnd(6, 12);
    }
  }
  function stepDebris(dt) {
    if (!debrisOn) return;
    for (let i = 0; i < debrisMax; i++) {
      const p = debrisPool[i];
      if (!p.on) { _bm.makeScale(0, 0, 0); debrisMesh.setMatrixAt(i, _bm); continue; }
      p.life -= dt;
      p.vy -= 20 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rx += p.spin * dt; p.rz += p.spin * 0.7 * dt;
      if (p.y <= p.s * 0.5) {
        p.y = p.s * 0.5;
        if (Math.abs(p.vy) > 1.2) { p.vy = -p.vy * 0.32; p.vx *= 0.6; p.vz *= 0.6; p.spin *= 0.5; }
        else { p.vy = 0; p.vx *= Math.max(0, 1 - 6 * dt); p.vz *= Math.max(0, 1 - 6 * dt); p.spin *= Math.max(0, 1 - 8 * dt); }
      }
      const k = Math.min(1, p.life / 1.2);
      if (p.life <= 0) { p.on = false; debrisOn--; _bm.makeScale(0, 0, 0); debrisMesh.setMatrixAt(i, _bm); continue; }
      _be.set(p.rx, p.ry, p.rz); _bq.setFromEuler(_be);
      _bs.set(p.s * k, p.s * k, p.s * k);
      _bm.compose(_bp.set(p.x, p.y, p.z), _bq, _bs);
      debrisMesh.setMatrixAt(i, _bm);
    }
    debrisMesh.instanceMatrix.needsUpdate = true;
  }

  /* 🧱 v82 지형 입체 파괴: 바닥을 청크(인스턴스 1번)로 나눠 폭발 자리 청크가 패이고 기울고 튀어올라 가라앉아요 */
  const T_N = lite ? 26 : 34, T_SIZE = 5.6, T_OFF = (T_N - 1) * T_SIZE / 2;
  const terrainMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(T_SIZE * 0.96, 0.9, T_SIZE * 0.96),
    new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), T_N * T_N);
  terrainMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  terrainMesh.receiveShadow = true; terrainMesh.frustumCulled = false;
  group.add(terrainMesh);
  const tCols = (opts.sky ? [0x4e5966, 0x414b58, 0x5a6574, 0x47525f] : [0x7fae56, 0x6f9e4a, 0x8fbc62, 0x779f52]).map(c => new THREE.Color(c));
  const tDark = new THREE.Color(0x2c2118);
  const terrain = [];
  const _td = new THREE.Object3D();
  function writeChunk(c) {
    _td.position.set(c.x, -0.36 + c.y, c.z); _td.rotation.set(c.rx, 0, c.rz); _td.scale.set(1, 1, 1); _td.updateMatrix();
    terrainMesh.setMatrixAt(c.i, _td.matrix);
  }
  for (let ix = 0; ix < T_N; ix++) for (let iz = 0; iz < T_N; iz++) {
    const c = { i: terrain.length, x: ix * T_SIZE - T_OFF, z: iz * T_SIZE - T_OFF, y: 0, ty: 0, rx: 0, rz: 0, trx: 0, trz: 0, vy: 0, hp: 2, broken: false, active: false };
    terrain.push(c); writeChunk(c); terrainMesh.setColorAt(c.i, tCols[(ix + iz) % 2 ? 0 : 1]);
  }
  terrainMesh.instanceMatrix.needsUpdate = true;
  if (terrainMesh.instanceColor) terrainMesh.instanceColor.needsUpdate = true;
  let terrainBroken = 0;
  function breakTerrain(x, z, r = 2, power = 1) {
    const R = Math.max(3.2, r * 1.9);
    for (const c of terrain) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d > R) continue;
      const k = Math.max(0, 1 - d / R) * clamp(power, 0.4, 1.8);
      c.hp -= k * 1.6;
      c.ty = Math.min(c.ty, -0.25 - k * 1.5);            // 중심일수록 깊이 패임
      c.trx = clamp(c.trx + (Math.random() - 0.5) * k * 0.55, -0.42, 0.42);
      c.trz = clamp(c.trz + (Math.random() - 0.5) * k * 0.55, -0.42, 0.42);
      if (k > 0.45) c.vy = Math.max(c.vy, k * rnd(2.5, 5.5));   // 튀어올랐다 가라앉음
      if (!c.broken && c.hp <= 0.4) { c.broken = true; terrainBroken++; terrainMesh.setColorAt(c.i, tDark); if (terrainMesh.instanceColor) terrainMesh.instanceColor.needsUpdate = true; }
      c.active = true;
    }
  }
  function stepTerrain(dt) {
    let any = false;
    for (const c of terrain) {
      if (!c.active) continue;
      any = true;
      if (c.vy !== 0 || c.y > c.ty + 0.02) { c.vy -= 18 * dt; c.y += c.vy * dt; if (c.y <= c.ty) { c.y = c.ty; c.vy = Math.abs(c.vy) > 1.4 ? -c.vy * 0.28 : 0; } }
      else c.y += (c.ty - c.y) * Math.min(1, dt * 7);
      c.rx += (c.trx - c.rx) * Math.min(1, dt * 6); c.rz += (c.trz - c.rz) * Math.min(1, dt * 6);
      writeChunk(c);
      if (c.vy === 0 && Math.abs(c.y - c.ty) < 0.015 && Math.abs(c.rx - c.trx) < 0.01) c.active = false;
    }
    if (any) terrainMesh.instanceMatrix.needsUpdate = true;
  }
  function resetTerrain() {
    terrainBroken = 0;
    for (const c of terrain) { c.y = c.ty = c.rx = c.rz = c.trx = c.trz = c.vy = 0; c.hp = 2; c.broken = false; c.active = false; writeChunk(c); terrainMesh.setColorAt(c.i, tCols[((c.x + T_OFF) / T_SIZE + (c.z + T_OFF) / T_SIZE) % 2 ? 0 : 1]); }
    terrainMesh.instanceMatrix.needsUpdate = true;
    if (terrainMesh.instanceColor) terrainMesh.instanceColor.needsUpdate = true;
  }

  /** 폭발 한 번에 흔적을 다 남기는 편의 함수 (지면 적중) */
  function groundHit(x, z, r = 1.4, power = 1) {
    crater(x, z, r, power);
    if (power > 0.7) scorch(x + rnd(-0.6, 0.6), z + rnd(-0.6, 0.6), r * 1.5, power * 0.8);
    return true;
  }

  /* ══════════════ 🏠 커트어웨이: 숨은 집의 지붕·높은 벽만 스르르 사라져 밖이 보여요 ══════════════ */
  const cutList = [];
  let cutB = null;
  const CUT_Y = 1.05;   // 이 높이보다 위의 블록(벽 상단·지붕)은 숨을 때 사라져요
  function setCut(b) {
    if (cutB === b) return;
    if (cutB) for (const k of cutB.blocks) { k.cutT = 1; if (!cutList.includes(k)) cutList.push(k); }
    cutB = b;
    if (b) for (const k of b.blocks) { k.cutT = k.home.y > CUT_Y ? 0.001 : 1; if (!cutList.includes(k)) cutList.push(k); }
  }
  function stepCut(dt) {
    if (!cutList.length) return;
    const kk = Math.min(1, dt * 10);
    for (let i = cutList.length - 1; i >= 0; i--) {
      const k = cutList[i];
      const cur = k.cut == null ? 1 : k.cut;
      const tgt = k.cutT == null ? 1 : k.cutT;
      const nv = cur + (tgt - cur) * kk;
      k.cut = Math.abs(nv - tgt) < 0.012 ? tgt : nv;
      write(k);
      if (k.cut === tgt) cutList.splice(i, 1);
    }
    flush();
  }

  /* 🦊 콘 폭발 지형 파괴 — 범위 안 나무가 바깥쪽으로 쓰러지고 잎이 그을려요. reset()으로 복구. */
  const charCols = [0x241a14, 0x3a2418, 0x17110e].map((c) => new THREE.Color(c));
  function paintTree(t, i, fall, awayA) {
    dummy.position.set(t.x, 0.9 * t.s * (1 - fall * 0.55), t.z);
    dummy.rotation.set(Math.sin(awayA) * fall * 1.25, t.ry, -Math.cos(awayA) * fall * 1.25);
    dummy.scale.setScalar(t.s); dummy.updateMatrix(); trunkI.setMatrixAt(i, dummy.matrix);
    for (let k = 0; k < 2; k++) {
      const [lx, ly, lz] = t.leaves[k];
      dummy.position.set(lx + Math.cos(awayA) * fall * 2.4 * t.s, Math.max(0.5, ly * (1 - fall * 0.78)), lz + Math.sin(awayA) * fall * 2.4 * t.s);
      dummy.rotation.set(fall * 0.9, t.ry, fall * 0.6);
      dummy.scale.setScalar(t.s * (k ? 0.8 : 1.05) * (1 - fall * 0.35)); dummy.updateMatrix();
      leafI.setMatrixAt(i * 2 + k, dummy.matrix);
      leafI.setColorAt(i * 2 + k, fall > 0.05 ? charCols[(i + k) % 3] : leafCols[(i + k) % 4]);
    }
  }
  function burnTrees(x, z, r) {
    let n = 0;
    trees.forEach((t, i) => {
      const d = Math.hypot(t.x - x, t.z - z);
      if (d > r * 1.7) return;
      const fall = Math.max(0.35, 1 - d / (r * 1.7));
      paintTree(t, i, fall, Math.atan2(t.z - z, t.x - x)); t.burnt = true; n++;
    });
    if (n) { trunkI.instanceMatrix.needsUpdate = true; leafI.instanceMatrix.needsUpdate = true; if (leafI.instanceColor) leafI.instanceColor.needsUpdate = true; }
    return n;
  }
  function restoreTrees() {
    let n = 0;
    trees.forEach((t, i) => { if (t.burnt) { paintTree(t, i, 0, 0); t.burnt = false; n++; } });
    if (n) { trunkI.instanceMatrix.needsUpdate = true; leafI.instanceMatrix.needsUpdate = true; if (leafI.instanceColor) leafI.instanceColor.needsUpdate = true; }
  }

  function reset() {
    restoreTrees(); resetTerrain();
    for (const c of craters) { c.m.visible = c.rim.visible = c.lip.visible = false; if (c.crack) c.crack.visible = false; c.t = 99; }
    for (const c of scorches) { c.m.visible = false; c.t = 99; }
    for (let i = 0; i < debrisMax; i++) { debrisPool[i].on = false; _bm.makeScale(0, 0, 0); debrisMesh.setMatrixAt(i, _bm); }
    debrisMesh.instanceMatrix.needsUpdate = true;
    debrisOn = 0;
    for (const k of blocks) {
      k.pos.x = k.home.x; k.pos.y = k.home.y; k.pos.z = k.home.z;
      k.ry = k.home.ry; k.tilt = k.home.tilt; k.roll = k.home.roll;
      k.vel.x = k.vel.y = k.vel.z = 0; k.spin = 0;
      k.awake = false; k.loose = false; k.gone = false; k._pending = false;
      k.cut = 1; k.cutT = 1;
      if (k.tint) { k.tint = null; repaint(k); }
      write(k);
    }
    cutList.length = 0; cutB = null;
    awakeN = 0;
    flush();
    for (const b of buildings) { b.hp = b.max; b.alive = true; b.hitFlash = 0; b._collapse = null; b.falling = 0; b._crack = 0; }
  }

  let flagT = 0;
  /* ── 매 프레임 ── */
  function update(dt) {
    for (const c of clouds) { c.position.x += c.userData.v * dt; if (c.position.x > 160) c.position.x = -160; }
    flagT += dt;
    for (const f of flags) f.rotation.y = Math.sin(flagT * 2.2 + f.userData.ph) * 0.35;
    for (const c of craters) c.t += dt;
    for (const c of scorches) c.t += dt;
    stepCollapse(dt);
    stepBlocks(dt);
    stepCut(dt);
    stepDebris(dt); stepTerrain(dt);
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

  const stats = () => ({ blocks: blocks.length, awake: awakeN, loose: blocks.filter((k) => k.loose).length, terrainBroken, craters: craters.filter((c) => c.m.visible).length, scorch: scorches.filter((c) => c.m.visible).length, debris: debrisOn,
    cut: { id: cutB ? cutB.id : null, anim: cutList.length, hidden: cutB ? cutB.blocks.filter((k) => (k.cut == null ? 1 : k.cut) < 0.5).length : 0, total: cutB ? cutB.blocks.length : 0 } });
  return Promise.resolve({
    group, buildings, blocks, clouds, ARENA_R, FIELD_Z, WALK_RX, WALK_RZ,
    update, dispose, reset, blast, pull, gust, chip, collapse, crackStage, stats, sky, sun, hemi, setCut,
    crater, scorch, groundHit, debrisBurst, breakTerrain, burnTrees, enterables: () => buildings.filter((b) => b.enter),
  });
}
