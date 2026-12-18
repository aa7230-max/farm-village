'use strict';
/* 팟 게임 v5 — 마을을 지켜라
 * 구성: 로그인/시작 · 3D 마을 · 전투(히트스톱·흔들림·넉백·진동) · 레벨업 스킬 선택 · 스테이지 유물 · 5일마다 보스 · 저장
 */
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const DEBUG = /debug/.test(location.search);
function showErr(m) { if (!DEBUG) return; const d = $('err'); d.style.display = 'block'; d.textContent += m + '\n'; }
window.addEventListener('error', e => showErr('ERR: ' + e.message + ' ' + (e.filename || '') + ':' + (e.lineno || '')));

/* ================= 상수 · 데이터 ================= */
const DAY_LEN = 56, NIGHT_LEN = 40, CYCLE = DAY_LEN + NIGHT_LEN;
let BUILD_R = 11, LIM = 22, SPAWN_R = 26;
const LAKE = { x: -17, z: -11, r: 4.6 }, MAYOR = { x: 3, z: -3 };
const RUN_KEY = 'farm-v5-run', PROF_KEY = 'farm-v5-profile', SET_KEY = 'farm-v5-set';

const CLS = {
  mage:    { name: '마법사', icon: '🧙', skill: '☄ 운석 낙하', short: '☄ 운석', cd: 9, rng: 4.6, rate: .75, dmg: 1.0, skillName: 'chain' },
  archer:  { name: '궁수',   icon: '🏹', skill: '🏹 불화살',   short: '🔥 불화살', cd: 12, rng: 5.6, rate: .85, dmg: .9,  skillName: 'rain' },
  warrior: { name: '전사',   icon: '⚔',  skill: '🌀 꼬리치기', short: '🌀 꼬리치기', cd: 10.5, rng: 2.4, rate: .6,  dmg: 1.25, skillName: 'spin' }
};
const BUILD = {
  HOUSE: { wood: 8, stone: 5, name: '집', hp: 30 },
  TOWER: { wood: 10, stone: 8, name: '망루', hp: 40 },
  APT:   { wood: 13, stone: 10, name: '아파트', hp: 60 },
  MINE:  { wood: 7, stone: 7, name: '광산', hp: 24 },
  WALL:  { wood: 2, stone: 3, name: '성벽', hp: 45 },
  LAMP:  { wood: 2, stone: 2, name: '전등', hp: 10 },
  TRAP:  { wood: 3, stone: 3, name: '가시 덫', hp: 10 },
  WEAVE: { wood: 6, stone: 4, fiber: 5, name: '직조 집', hp: 24 }
};
const MODEL3D = {};   // 3D 동물 모델 (펫·적)
const MON = {
  skeleton:   { unlock: 1, hp: 4, spd: 1.35, rng: 0, sc: 3.1, dmg: 7, xp: 1, w: 35 },
  goblin:     { unlock: 2, hp: 3, spd: 2.25, rng: 0, sc: 2.7, dmg: 5, xp: 1, w: 25 },
  mushroom:   { unlock: 3, hp: 5, spd: 1.0,  rng: 4.2, sc: 2.9, dmg: 4, xp: 2, w: 18, proj: 'mushroom', cool: 1.9 },
  flying_eye: { unlock: 4, hp: 4, spd: 1.5,  rng: 4.8, sc: 3.0, dmg: 4, xp: 2, w: 18, proj: 'flying_eye', cool: 1.7, fly: 2.2 },
  sky_bat:    { unlock: 3, hp: 3, spd: 2.5,  rng: 0, sc: 2.6, dmg: 5, xp: 2, w: 16, fly: 3.4, sprite: 'flying_eye', tint: [.7, .92, 1.3] },
  wolf:       { unlock: 2, hp: 1, spd: 2.2,  rng: 0, sc: 2.6, dmg: 6, xp: 2, w: 14, model: 'wolf', walk: 'Walking' },
  dragon:     { unlock: 5, hp: 1, spd: 1.3,  rng: 0, sc: 4.2, dmg: 12, xp: 5, w: 6, model: 'dragon', walk: 'Dragon_Flying', atk: 'Dragon_Attack', hit: 'Dragon_Hit', death: 'Dragon_Death', fly: 2.2 }
};
const BOSS = {
  skeleton_king:  { name: '해골 대왕',   sprite: 'skeleton', sc: 4.0, hp: 60,  spd: .95, dmg: 12, xp: 12, ring: true },
  mushroom_queen: { name: '독버섯 여왕', sprite: 'mushroom', sc: 4.3, hp: 90,  spd: .8,  dmg: 10, xp: 16, ring: true },
  zombie_king:    { name: '거대 좀비 왕', sprite: 'skeleton', sc: 6.4, hp: 150, spd: .72, dmg: 16, xp: 20, ring: true, tint: [.6, 1, .55] }
};
BOSS.snow_wolf = { name: '눈 늑대왕', model: 'wolf', walk: 'Walking', sc: 4.4, hp: 90, spd: .95, dmg: 12, xp: 16, ring: true, tint: [.82, .95, 1.25] };
const SPR_FILES = {
  skeleton: ['move', 'atk', 'atk2', 'atk3', 'hit', 'death'],
  goblin: ['move', 'atk', 'atk2', 'atk3', 'hit', 'death'],
  mushroom: ['move', 'atk', 'atk2', 'atk3', 'hit', 'death', 'proj'],
  flying_eye: ['move', 'atk', 'atk2', 'atk3', 'hit', 'death', 'proj']
};
// 레벨업 선택지 (중복 가능, 상한 있음)
const UPGRADES = [
  { id: 'dmg',  ic: '🗡', t: '공격력 +25%',      d: '모든 공격이 더 아파요' },
  { id: 'rate', ic: '⚡', t: '공격 속도 +18%',   d: '자동 공격이 더 자주 나가요' },
  { id: 'spd',  ic: '👟', t: '이동 속도 +12%',   d: '마을을 더 빨리 달려요' },
  { id: 'hp',   ic: '❤',  t: '최대 체력 +20',    d: '회복도 함께 돼요' },
  { id: 'cd',   ic: '⏱', t: '스킬 쿨다운 -15%', d: '스킬을 더 자주 써요' },
  { id: 'mag',  ic: '🧲', t: '보석 줍기 범위 +', d: '떨어진 보석을 멀리서도 주워요' },
  { id: 'crit',  ic: '💥', t: '치명타 확률 +15%', d: '가끔 피해가 두 배로 들어가요' },
  { id: 'regen', ic: '💚', t: '초당 체력 회복 +0.8', d: '싸우는 중에도 천천히 회복돼요' },
  { id: 'aura',  ic: '🌀', t: '주변 기운 링', d: '가까운 적에게 주기적으로 피해를 줘요' },
  { id: 'skill', ic: '✨', t: '스킬 강화', d: '', special: true }
];
const SKILL_UP = {
  mage:    { t: '체인 +1 · 피해 +', d: '번개가 더 많은 적에게 튀어요' },
  archer:  { t: '화살 +6 · 범위 +', d: '화살비가 더 넓고 촘촘해요' },
  warrior: { t: '회전 범위 +',      d: '베기 반경이 더 넓어져요' }
};
const RELICS = [
  { id: 'charm',  ic: '🔮', t: '수정 부적',   rar: 'rare', d: '광산 보석 +1' },
  { id: 'feather',ic: '🪶', t: '바람 깃털',   rar: 'common', d: '이동 속도 +10%' },
  { id: 'glove',  ic: '🥊', t: '강철 장갑',   rar: 'common', d: '공격력 +1' },
  { id: 'fire',   ic: '🔥', t: '불꽃 구슬',   rar: 'epic', d: '스킬 피해 +40%' },
  { id: 'stone',  ic: '🪨', t: '수호 돌',     rar: 'rare', d: '집 내구도 +10' },
  { id: 'seed',   ic: '🌰', t: '황금 씨앗',   rar: 'epic', d: '나무·돌 채집 +1' },
  { id: 'bell',   ic: '🔔', t: '행운의 종',   rar: 'rare', d: '경험치 +20%' },
  { id: 'horn',   ic: '📯', t: '고대 뿔',     rar: 'epic', d: '보스 피해 +30%' }
];
const STORY = {
  0: ['촌장님: 여기는 작은 농장 마을이에요. 마을 한가운데 수정 다이아몬드를 품은 신비한 나무가 있어요.', '촌장님: 이 나무가 이 세계를 땅에 붙잡고 있어요. 그런데 해골 좀비 무리가 다이아몬드를 빼앗으려 해요!', '촌장님: 나무가 쓰러지면 행성이 이 세계로 떨어져 내려요. 우리가 꼭 나무를 지켜야 해요!'],
  1: ['촌장님: 밤마다 그림자 떼가 몰려와요. 집 안의 보석을 꼭 지켜요.'],
  2: ['촌장님: 고블린 도둑이 나타났어요. 도망치는 도둑은 보석을 가져가요.'],
  3: ['촌장님: 독버섯 포자가 날아다녀요. 망루를 세우면 도움이 될 거예요.'],
  4: ['촌장님: 눈알 박쥐가 하늘에서 내려와요. 높은 곳을 조심해요.'],
  5: ['촌장님: 오래된 해골 대왕이 깨어났어요! 마을의 가장 큰 시련이에요.'],
  6: ['촌장님: 고블린이 이제 대시로 파고들어요. 붉은 예고 원을 보면 옆으로 비켜요.', '촌장님: 마법 배틀에서 배운 1~4번 기술을 모험에서도 쓸 수 있어요.'],
  7: ['촌장님: 독버섯 포자는 닿으면 느려져요. 서리 창으로 적을 묶고 거리를 벌려요.'],
  8: ['촌장님: 눈알 박쥐가 짧게 순간이동해요. 착지 빛을 보고 블랙홀로 모아요.'],
  9: ['촌장님: 늑대 무리가 돌진 자세를 취해요. 예고 뒤에는 곧장 달려오니 검기·화살로 끊어요.'],
  10: ['촌장님: 독버섯 여왕이 숲에서 나왔어요. 이 밤만 버티면 우리 마을은 한숨 돌릴 수 있어요.'],
  11: ['촌장님: 설원의 바람이 적을 빠르게 몰아요. 마을 등불과 망루를 먼저 지켜요.'],
  12: ['촌장님: 해골이 방패를 들고 와요. 범위 기술과 블랙홀로 진형을 무너뜨려요.'],
  13: ['촌장님: 드래곤의 숨결 예고가 보이면 원 밖으로 나가요.'],
  14: ['촌장님: 내일은 거대한 왕이 다시 와요. 오늘 자원과 체력을 아껴 둬요.'],
  15: ['촌장님: 거대 좀비 왕의 마지막 진격이에요. 다이아와 마을을 끝까지 지켜요!']
};
const NIGHT_OBJECTIVE = { 1:'집과 다이아 지키기', 2:'도둑이 보석을 들고 도망치기 전에 처치', 3:'망루로 포자 적 막기', 4:'하늘 적 우선 처치', 5:'해골 대왕 처치', 10:'독버섯 여왕 처치', 15:'거대 좀비 왕 처치' };
const GENERIC = ['촌장님: 무사히 아침을 맞았네요. 고마워요.', '촌장님: 오늘 얻은 보물을 잘 써 봐요.'];

/* ================= 상태 ================= */
function newRun(cls) {
  return {
    cls, lvl: 1, xp: 0, need: 5, pendingLvl: 0, hp: 100, maxHp: 100,
    day: 1, res: { wood: 20, stone: 20, fiber: 20, gems: 20 }, b: { '-3,-3': { t: 'HOUSE', hp: 30, g: 0 } },
    up: { dmg: 0, rate: 0, spd: 0, hp: 0, cd: 0, mag: 0 }, skillLv: 0, relics: {}, kills: 0,
    cycT: 0, px: 0, pz: 5, relicsPicked: 0, bossKills: 0
  };
}
let G = null;               // 현재 런 상태
const PAL_COL = [0xffd34d, 0xff8fb8, 0x7fd0ff, 0x8fe08a, 0xb99cff, 0xff9f5a];
let profile = { nick: '', cls: 'mage', color: 0 };
let settings = { sfx: true, vib: true, bgm: 50, sfxVol: 100, camDist: 19, animSlow: false };   // bgm·sfxVol: 0~100
let world, scene, camera, renderer, cv, app;
let xhOn = true;
let coreObj = null, coreRing = null, coreHalo = null, coreGem = null, coreHit = 0;
function ensureCore() {
  if (coreObj || !scene) return;
  coreObj = new THREE.Group();
  // 수정 다이아몬드 한 개: 브릴리언트 컷(위·아래 면이 많은 다이아 모양), 빛을 받아 반짝여요
  const prof = [[0, -1.25], [.95, -.3], [1.05, .05], [.66, .5], [.3, .62], [0, .62]].map(([r, y]) => new THREE.Vector2(r, y));
  const cutGeo = new THREE.LatheGeometry(prof, 8);
  coreGem = new THREE.Mesh(cutGeo, new THREE.MeshPhongMaterial({ color: 0xff8fe6, emissive: 0x7a1a6a, specular: 0xffffff, shininess: 140, flatShading: true, transparent: true, opacity: .95 }));
  coreGem.scale.setScalar(1.05); coreGem.position.set(0, 2.4, 0); coreObj.add(coreGem);
  // 다이아 주변을 도는 작은 반짝이 조각들
  coreSpk = new THREE.Group(); coreSpk.position.set(0, 2.4, 0); coreObj.add(coreSpk);
  for (let i = 0; i < 6; i++) {
    const sh = new THREE.Mesh(new THREE.OctahedronGeometry(.16, 0), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xbff4ff : 0xffe9ff, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false }));
    const a2 = i / 6 * Math.PI * 2; sh.position.set(Math.cos(a2) * 1.9, Math.sin(i * 1.7) * .5, Math.sin(a2) * 1.9); coreSpk.add(sh);
  }
  // 기울어진 두 고리가 다이아를 감싸며 돌아요
  coreRing2 = new THREE.Mesh(new THREE.TorusGeometry(1.7, .035, 6, 48), new THREE.MeshBasicMaterial({ color: 0xbff4ff, transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false }));
  coreRing2.position.set(0, 2.4, 0); coreRing2.rotation.x = Math.PI / 2.6; coreObj.add(coreRing2);
  coreRing3 = new THREE.Mesh(new THREE.TorusGeometry(2.1, .03, 6, 48), new THREE.MeshBasicMaterial({ color: 0xffd0f5, transparent: true, opacity: .6, blending: THREE.AdditiveBlending, depthWrite: false }));
  coreRing3.position.set(0, 2.4, 0); coreRing3.rotation.z = Math.PI / 3; coreObj.add(coreRing3);
  coreRing = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.2, 48), new THREE.MeshBasicMaterial({ color: 0xff8fe0, transparent: true, opacity: .75, side: THREE.DoubleSide, depthWrite: false }));
  coreRing.rotation.x = -Math.PI / 2; coreRing.position.y = .06; coreObj.add(coreRing);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, 9, 8), new THREE.MeshBasicMaterial({ color: 0xffb3ec, transparent: true, opacity: .3, depthWrite: false }));
  beam.position.y = 4.5; coreObj.add(beam);
  coreHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTex('ring'), color: 0xff8fe0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  coreHalo.scale.set(7, 7, 1); coreHalo.position.y = 2.4; coreHalo.position.z = .6; coreObj.add(coreHalo);
  scene.add(coreObj);
}
let crackGroup = null, lastCoreFx = 0, coreSpk = null, coreRing2 = null, coreRing3 = null;
let coreToastT = 0;
function coreHitFx() {   // 보석이 맞으면 번쩍, 흔들림, 금 가기, 불꽃
  if (!coreGem || performance.now() - lastCoreFx < 280) return; lastCoreFx = performance.now();
  tweenTo(1.5, 1, .38, v => coreGem.scale.setScalar(v), 'back');
  puff(0, 0, 18, 0xff8fe6); shake = Math.max(shake, .5);
  if (performance.now() - (coreToastT || 0) > 1500) { coreToastT = performance.now(); toast('💥 보석이 금이 갔어요! 지켜 주세요'); }
  if (!crackGroup) { crackGroup = new THREE.Group(); coreGem.add(crackGroup); }
  const cr = new THREE.Mesh(new THREE.BoxGeometry(.08, .85, .08), new THREE.MeshBasicMaterial({ color: 0x2a0a1a }));
  cr.position.set(rnd(-.45, .45), rnd(-.45, .45), rnd(-.45, .45)); cr.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
  crackGroup.add(cr); if (crackGroup.children.length > 14) crackGroup.remove(crackGroup.children[0]);
  const gx = 0, gy = coreGem.position.y, gz = 0;
  glowAt(gx, gy, gz, 2.6, 0xff7a2a, .3);
  for (let i = 0; i < 7; i++) {
    const sp = new THREE.Mesh(new THREE.SphereGeometry(.07, 6, 5), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffb347 : 0xff5a1f, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.position.set(gx, gy, gz); scene.add(sp);
    const a = rnd(0, Math.PI * 2), up = rnd(1.2, 2.6), out = rnd(1.2, 2.2);
    tweenTo(0, 1, .55, v => { sp.position.set(gx + Math.cos(a) * out * v, gy + up * v - 1.6 * v * v, gz + Math.sin(a) * out * v); sp.material.opacity = 1 - v; }, 'out', i * .02, () => { scene.remove(sp); sp.geometry.dispose(); sp.material.dispose(); });
  }
}
function coreAnim(t) {
  if (!coreObj) return;
  coreGem.rotation.y = t * .9; coreGem.position.y = 2.4 + Math.sin(t * 2) * .2;
  if (coreSpk) { coreSpk.rotation.y = t * 1.4; coreSpk.position.y = 2.4 + Math.sin(t * 2) * .2; }
  if (coreRing2) { coreRing2.rotation.z = t * .9; coreRing2.position.y = coreGem.position.y; }
  if (coreRing3) { coreRing3.rotation.x = t * .5; coreRing3.position.y = coreGem.position.y; }
  const p = Math.sin(t * 3);
  coreHalo.material.opacity = .6 + p * .2; coreRing.material.opacity = .5 + p * .25; coreRing.scale.setScalar(1 + p * .03);
  coreGem.material.emissive.setRGB(coreHit > 0 ? .8 : .6, .1, .4);
}
let player = null, playerModel = null, mayor = null, ring = null, blobPlayer = null;
let creatureProto = null, mayorProto = null, antlersProto = null;
let running = false, freeze = false, modalOpen = false, walking = false, gameT = 0, last = performance.now();
let px = 0, pz = 5, rotY = 0, vx = 0, vz = 0, facing = 0, runKey = false, runLock = false;
const IS_COARSE = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
const PERCH_H = 7.4;
let py = 0, perchKey = null, sniper = false, snipeCd = 0, aimRing = null;
let scopeHold = false, scopeLock = false, scopeBlend = 0;
const scopeOn = () => scopeHold || scopeLock;
let camYaw = 0, camPitch = .12, lastDrag = -10, autoCam = true, shake = 0, hitstop = 0, invul = 0;
let attackHeld = false, pointerFired = false;
let atkCd = 0, skillCd = 0, spawnQ = 0, spawnT = 0, prevNight = false, bossSpawned = false;
let flameTex = null; const flamePool = [];
let perfTier = (() => { try { return localStorage.getItem('farm-quality') === 'light' ? 2 : 0; } catch (e) { return 0; } })(), perfAcc = 0, perfFrames = 0, perfCooldown = 0, castPoseT = 0, advFly = false, advGatherBtn = false, advGatherHand = false;
const advGathering = () => advGatherBtn || advGatherHand;   // 버튼·손 어느 쪽이든 기 모으기 (서로 안 끔)
let midGiantDone = false, giantRef = null, camYawT = null;
let pendingRelicDay = null, storyQueue = [], lineIdx = 0, mode = 'FIELD';
let buildMode = false, selType = 'HOUSE', buildTarget = null, ghostB = null, ghost = null;
let fpMode = false, fpBlend = 0;
const joy = { x: 0, z: 0 }, keys = {};
const mons = [], projs = [], drops = [], bmesh = {}, partPool = [], fxList = [];
const nodes = { tree: [], rock: [], bush: [] };
let bossRef = null;
let auraT = 0;
// ===== v7 신규 시스템 =====
let weather = 'clear', rainObj = null, pet = null, villagers = [], comboCd = 0, waveT = 0;
const PET_DEF = {
  cat: { ic: '🐱', model: 'cat', name: '고양이', cd: 1.0, dmg: 1.0, rng: 3.0 },
  pig: { ic: '🐷', model: 'pig', name: '돼지', cd: 1.3, dmg: .9, rng: 2.6 },
  fox: { ic: '🦊', model: 'fox', name: '여우', cd: .8, dmg: 1.1, rng: 3.4 },
  sheep: { ic: '🐑', model: 'sheep', name: '양', cd: 1.5, dmg: .8, rng: 2.2 },
  llama: { ic: '🦙', model: 'llama', name: '라마', cd: 1.2, dmg: .95, rng: 3.2 }
};
const PROMO = {
  mage:    { a: { ic: '⚡', t: '뇌신 전직', d: '번개 체인이 4마리 더 튀고 모든 피해 +30%' }, b: { ic: '❄', t: '빙결 전직', d: '스킬에 맞은 적이 1.5초 동안 느려져요' } },
  archer:  { a: { ic: '🔥', t: '화염 전직', d: '화살이 불타 모든 피해 +30%' }, b: { ic: '🎯', t: '관통 전직', d: '화살비가 1.5배 많이 떨어져요' } },
  warrior: { a: { ic: '🛡', t: '강철 전직', d: '회전 베기 반경 +1.5, 모든 피해 +30%' }, b: { ic: '🌪', t: '광풍 전직', d: '스킬 쿨다운이 30% 짧아져요' } }
};
const PROMO2 = [
  { id: 'p2a', ic: '🌟', t: '정점 각성', d: '스킬 피해 +50%' },
  { id: 'p2b', ic: '💠', t: '신비의 가호', d: '최대 체력 +40, 체력 회복' }
];
const MILESTONES = [[10, 5], [30, 10], [60, 15], [100, 25]];
const KC_NAMES = { skeleton: '해골', goblin: '고블린', mushroom: '버섯', flying_eye: '날개눈', sky_bat: '하늘박쥐', skeleton_king: '해골 대왕', mushroom_queen: '독버섯 여왕' };
function promoMul() { return G && G.promo === 'a' ? 1.3 : 1; }
function emojiSprite(e, scale) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'); x.font = '96px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(e, 64, 70);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  sp.scale.setScalar(scale || 1.2); return sp;
}
// 동료 펫: 따라다니며 적을 공격하고 보석을 물어 옴
function petObj(d) {   // 펫은 3D 동물 모델로 보여줘요 (모델이 없으면 이모지)
  const P = d.model && MODEL3D[d.model];
  if (!P) return emojiSprite(d.ic, 1.1);
  const g = new THREE.Group(); const root = THREE.SkeletonUtils.clone(P.obj); root.scale.setScalar(1.05); g.add(root); return g;
}
function ensurePet() {
  if (G && G.pet && !pet) { const d = PET_DEF[G.pet]; pet = { def: d, obj: petObj(d), x: px, z: pz, cd: 0, ph: 0 }; scene.add(pet.obj); }
  else if (pet && (!G || !G.pet)) { scene.remove(pet.obj); pet = null; }
}
function updPet(dt) {
  ensurePet(); if (!pet) return;
  pet.ph += dt;
  let gx = px - Math.sin(rotY) * 1.3 + Math.cos(rotY) * .9, gz = pz - Math.cos(rotY) * 1.3 - Math.sin(rotY) * .9;
  let best = null, bd = 7;
  drops.forEach(d => { const dd = Math.hypot(d.m.position.x - pet.x, d.m.position.z - pet.z); if (dd < bd) { bd = dd; best = d; } });
  if (best && bd < .9) {
    scene.remove(best.m); drops.splice(drops.indexOf(best), 1); G.res.gems += 1;
    puff(pet.x, pet.z, 4, 0xa6e6ff); toast(pet.def.ic + ' 보석을 물어 왔어요!'); persistRun();
  } else if (best) { gx = best.m.position.x; gz = best.m.position.z; }
  const dx = gx - pet.x, dz = gz - pet.z, dd = Math.hypot(dx, dz);
  if (dd > .05) { const st = Math.min(dd, (best ? 6 : 4.5) * dt); pet.x += dx / dd * st; pet.z += dz / dd * st; }
  pet.obj.position.set(pet.x, .75 + Math.abs(Math.sin(pet.ph * 8)) * .15, pet.z);
  pet.cd -= dt;
  if (pet.cd <= 0) {
    const t = nearestMon(pet.def.rng, pet.x, pet.z);
    if (t) { hitEnemy(t, (1 + .15 * (G.lvl || 1)) * pet.def.dmg, { kb: .25 }); pet.cd = pet.def.cd; glowAt(pet.x, .5, pet.z, 1.2, 0xfff1a0, .2); }
    else pet.cd = .15;
  }
}
// 합동 콤보 (1인 플레이: 쌍둥이 동료가 대신 합을 맞춤 / 2인 온라인은 M2에서 실제 파트너와 연동)
function comboStrike() {
  const t = nearestMon(7); if (!t) return false;
  comboCd = 20;
  const o = t.obj.position;
  glowAt(o.x, 1, o.z, 3, 0xff9ad5, .4);
  hitEnemy(t, baseHit(t) * 1.8);
  popup(o.x, 1.6, o.z, '💞 합동!', '#ffc2e6');
  toast('💞 합동 콤보!');
  return true;
}
// 건물 강화
const UPG_COST = [null, null, { wood: 3, stone: 2 }, { wood: 5, stone: 4 }];
const _kxy = new Map();
function keyXY(k) { let v = _kxy.get(k); if (!v) { const p = k.split(','); v = [+p[0], +p[1]]; _kxy.set(k, v); } return v; }
function nearBuilding(maxD) {
  let best = null, bd = maxD;
  for (const k in G.b) { const [bx, bz] = keyXY(k); const d = Math.hypot(bx - px, bz - pz); if (d < bd) { bd = d; best = { k, b: G.b[k] }; } }
  return best;
}
function upgradeBuilding(k) {
  const b = G.b[k]; const lv = b.lv || 1; if (lv >= 3) return;
  const c = UPG_COST[lv + 1];
  if (G.res.wood < c.wood || G.res.stone < c.stone) { toast('🪵 나무 ' + c.wood + ' · 🪨 돌 ' + c.stone + '이 필요해요'); return; }
  G.res.wood -= c.wood; G.res.stone -= c.stone; b.lv = lv + 1;
  { const bonus = BUILD[b.t].hp * (b.t === 'WALL' ? .6 : .4); b.hp = (b.hp || BUILD[b.t].hp) + bonus; }
  if (b.t === 'APT') { const old = bmesh[k]; if (old) { world.remove(old); delete bmesh[k]; } addBuildingMesh(k, b); if (sniper && perchKey === k) py = aptH(b.lv) + .32; }
  const m = bmesh[k];
  if (m) { const base = m.userData.baseS || (m.userData.baseS = m.scale.x); tweenTo(base, base * 1.14, .22, v => m.scale.setScalar(v), 'back', 0, () => tweenTo(base * 1.14, base, .2, v => m.scale.setScalar(v), 'out')); }
  const [bx, bz] = k.split(',').map(Number);
  glowAt(bx, 1.4, bz, 3.2, 0xffe08a, .5); puff(bx, bz, 10, 0xffe9a8); popup(bx, 2.6, bz, '⬆ ' + b.lv + '단계!', '#ffe76a'); sfx('lvl');
  toast('⬆ ' + BUILD[b.t].name + ' ' + b.lv + '단계로 강화!'); persistRun();
}
// 날씨: 비 입자 (LineSegments)
function updRain(dt) {
  if (!rainObj) {
    const g = new THREE.BufferGeometry(); const n = 260;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
    rainObj = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: .55, depthWrite: false }));
    rainObj.frustumCulled = false; scene.add(rainObj);
    rainObj.userData.seed = []; for (let i = 0; i < n; i++) rainObj.userData.seed.push([rnd(-14, 14), rnd(0, 9), rnd(-14, 14)]);
  }
  rainObj.visible = weather === 'rain'; if (!rainObj.visible) return;
  const arr = rainObj.geometry.attributes.position.array, seed = rainObj.userData.seed;
  for (let i = 0; i < seed.length; i++) {
    seed[i][1] -= dt * 14; if (seed[i][1] < 0) { seed[i][1] = 9; seed[i][0] = rnd(-14, 14); seed[i][2] = rnd(-14, 14); }
    const x = px + seed[i][0], z = pz + seed[i][2], y = seed[i][1];
    arr[i * 6] = x; arr[i * 6 + 1] = y + .6; arr[i * 6 + 2] = z; arr[i * 6 + 3] = x - .1; arr[i * 6 + 4] = y; arr[i * 6 + 5] = z;
  }
  rainObj.geometry.attributes.position.needsUpdate = true;
}
// 마을 주민 (거래)
const VIL_DEF = [
  { name: '대장장이', ic: '🔨', col: 0x8a5a3c, x: 12, z: 4, trade: 'stone' },
  { name: '농부', ic: '🌾', col: 0x6fb35a, x: -11, z: 8, trade: 'wood' },
  { name: '약사', ic: '🧪', col: 0xa67bd6, x: 2, z: 13, trade: 'heal' }
];
function makeVillagers() {
  if (villagers.length) return;
  VIL_DEF.forEach(d => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(.32, .4, 1.1, 10), new THREE.MeshStandardMaterial({ color: d.col, roughness: .7 }));
    body.position.y = .55; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(.3, 12, 10), new THREE.MeshStandardMaterial({ color: 0xffd9b8, roughness: .8 }));
    head.position.y = 1.4; head.userData.part = 'head'; g.add(head);
    const lbl = emojiSprite(d.ic, .9); lbl.position.y = 2.2; g.add(lbl);
    g.position.set(d.x, 0, d.z); world.add(g);
    villagers.push({ def: d, g, ph: rnd(0, 6), body, lbl, rig: rigParts(g) });
  });
}
function nearVillager(maxD) {
  let best = null, bd = maxD;
  villagers.forEach(v => { const dd = Math.hypot(v.g.position.x - px, v.g.position.z - pz); if (dd < bd) { bd = dd; best = v; } });
  return best;
}
function tradeWith(v) {
  const t = v.def.trade;
  if (t === 'heal') {
    if (G.res.gems < 3) { toast('💎 보석 3개가 필요해요'); return; }
    G.res.gems -= 3; G.hp = Math.min(G.maxHp, G.hp + 30); toast('🧪 약사: 기운을 채워 드릴게요!');
  } else {
    if (G.res.gems < 2) { toast('💎 보석 2개가 필요해요'); return; }
    G.res.gems -= 2;
    if (t === 'stone') { G.res.stone += 3; toast('🔨 대장장이: 돌 3개 드릴게요!'); }
    else { G.res.wood += 3; toast('🌾 농부: 나무 3개 드릴게요!'); }
  }
  puff(v.g.position.x, v.g.position.z, 8, 0xfff1c2); sfx('gem'); persistRun();
}
// 도감
function openCodex() {
  freeze = true; modalOpen = true;
  const kc = G.kc || {};
  const cells = Object.keys(MON).concat(Object.keys(BOSS)).map(k => {
    const n = kc[k] || 0;
    return '<div class="cdx">' + (n ? '✅ <b>' + KC_NAMES[k] + '</b>' : '❔ <b>???</b>') + '<small>처치 ' + n + '</small></div>';
  }).join('');
  const relics = RELICS.map(r => '<span title="' + r.t + '" style="opacity:' + ((G.relics || {})[r.id] ? 1 : .3) + '">' + r.ic + '</span>').join('');
  const tot = G.kills || 0; const next = MILESTONES.find(m => tot < m[0]);
  $('codexBody').innerHTML = '<div class="cdx-grid">' + cells + '</div>' +
    '<div style="margin-top:8px"><b>유물 ' + Object.keys(G.relics || {}).length + '/' + RELICS.length + '</b></div><div class="relics">' + relics + '</div>' +
    '<div style="margin-top:8px;font-size:12px">총 처치 ' + tot + '마리 · ' + (next ? '다음 보상: ' + next[0] + '마리 → 💎 ' + next[1] : '모든 도감 보상을 받았어요!') + '</div>';
  $('codexModal').classList.add('show');
}
function closeCodex() { $('codexModal').classList.remove('show'); freeze = false; modalOpen = false; }
const VILLAGE = {};

/* ================= 저장 ================= */
function persistRun() {
  if (!G || !running) return;
  try {
    const g = Object.assign({}, G, { px, pz, cycT: G.cycT });
    localStorage.setItem(RUN_KEY, JSON.stringify(g));
  } catch (e) { }
}
function loadRun() { try { return JSON.parse(localStorage.getItem(RUN_KEY) || 'null'); } catch (e) { return null; } }
function loadProfile() { try { Object.assign(profile, JSON.parse(localStorage.getItem(PROF_KEY) || '{}')); } catch (e) { } }
function saveProfile() { try { localStorage.setItem(PROF_KEY, JSON.stringify(profile)); } catch (e) { } }
function loadSettings() { try { Object.assign(settings, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) { } }
function saveSettings() { try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch (e) { } }


/* ================= 배경음악: 코드로 만든 잔잔한 마을 곡 · 전투 곡 (파일 없이 바로 재생) ================= */
const MOODS = {
  // 잔잔한 곡들 (마을·준비 시간)
  field: [
    { name: 'C 잔잔', bpm: 84, sets: [[[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]], [[60, 64, 67], [53, 57, 60], [57, 60, 64], [55, 59, 62]]], pats: [[0, 1, 2, 1, 0, 2, 1, 2], [0, 2, 1, 2, 0, 1, 2, 1], [0, 1, 0, 2, 1, 2, 1, 0]], lead: 'triangle', leadVol: .07, pad: true, drums: false, bass: false },
    { name: 'A 몽환', bpm: 74, sets: [[[57, 60, 64], [53, 57, 60], [60, 64, 67], [52, 55, 59]], [[57, 60, 64], [52, 55, 59], [53, 57, 60], [55, 59, 62]]], pats: [[0, 1, 2, 1, 2, 1, 0, 1], [0, 2, 1, 0, 2, 1, 2, 0]], lead: 'sine', leadVol: .06, pad: true, drums: false, bass: false },
    { name: 'F 여유', bpm: 96, sets: [[[53, 57, 60], [48, 52, 55], [50, 53, 57], [55, 59, 62]], [[53, 57, 60], [57, 60, 64], [50, 53, 57], [48, 52, 55]]], pats: [[0, 2, 1, 2, 0, 1, 2, 1], [0, 1, 2, 2, 1, 0, 1, 2]], lead: 'triangle', leadVol: .07, pad: false, drums: true, bass: false }
  ],
  // 전투 곡들 (적이 살아 있을 때)
  battle: [
    { name: 'A 긴박', bpm: 140, sets: [[[57, 60, 64], [53, 57, 60], [48, 52, 55], [52, 56, 59]], [[57, 60, 64], [48, 52, 55], [53, 57, 60], [52, 56, 59]]], pats: [[0, 2, 1, 2, 0, 2, 1, 2], [0, 1, 2, 1, 0, 2, 0, 2]], lead: 'square', leadVol: .03, pad: false, drums: true, bass: true },
    { name: 'D 긴장', bpm: 150, sets: [[[50, 53, 57], [58, 62, 65], [53, 57, 60], [57, 61, 64]], [[50, 53, 57], [53, 57, 60], [58, 62, 65], [57, 61, 64]]], pats: [[0, 1, 2, 1, 0, 2, 1, 2], [0, 2, 0, 2, 1, 2, 1, 0]], lead: 'sawtooth', leadVol: .025, pad: false, drums: true, bass: true },
    { name: 'E 질주', bpm: 128, sets: [[[52, 55, 59], [48, 52, 55], [57, 60, 64], [59, 62, 66]], [[52, 55, 59], [57, 60, 64], [48, 52, 55], [59, 62, 66]]], pats: [[0, 2, 1, 2, 0, 2, 1, 2]], lead: 'square', leadVol: .03, pad: false, drums: true, bass: true }
  ]
};
const KICKS = [[0, 4], [0, 2, 4, 6], [0, 3, 4, 6], [0, 4, 6]];
const MUS = { cur: null, track: null, gain: null, timer: null, swap: null, next: 0, step: 0, noise: null, last: null, set: 0, pat: null, oct: 0, padOn: true, kicks: [0, 4], hatAll: false };
const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
function calmLevel(){try{var v=localStorage.getItem('mb-calm');return['quiet','normal','flashy'].includes(v)?v:'normal';}catch(e){return'normal';}}
function musVol() { return settings.bgm / 100 * .22 * (calmLevel()==='quiet'?.45:calmLevel()==='flashy'?1:.8) * (window.__potMicDuck ? .75 : 1); } // 🎙️ 음성 중 BGM 덕킹
function musGain() {
  const a = audio(); if (!a) return null;
  if (!MUS.gain) { MUS.gain = a.createGain(); MUS.gain.gain.value = 0; MUS.gain.connect(a.destination); }
  return MUS.gain;
}
function musNote(t, midi, dur, type, vol, dest) {
  const a = AC, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = midiHz(midi);
  g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .025); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(dest); o.start(t); o.stop(t + dur + .05);
}
function musKick(t, dest) {
  const a = AC, o = a.createOscillator(), g = a.createGain();
  o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + .12);
  g.gain.setValueAtTime(.8, t); g.gain.exponentialRampToValueAtTime(.0001, t + .18);
  o.connect(g).connect(dest); o.start(t); o.stop(t + .2);
}
function musHat(t, dest) {
  const a = AC;
  if (!MUS.noise) { const b = a.createBuffer(1, a.sampleRate * .1 | 0, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; MUS.noise = b; }
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = MUS.noise; f.type = 'highpass'; f.frequency.value = 7000;
  g.gain.setValueAtTime(.22, t); g.gain.exponentialRampToValueAtTime(.0001, t + .05);
  src.connect(f).connect(g).connect(dest); src.start(t); src.stop(t + .06);
}
function pickTrack(name) {   // 같은 곡이 연달아 나오지 않게 골라요
  const L = MOODS[name]; let T;
  do { T = L[(Math.random() * L.length) | 0]; } while (L.length > 1 && T === MUS.last);
  MUS.last = T; return T;
}
function musTick() { if (window.__farmPaused) return;
  const T = MUS.track; if (!T || !AC) return;
  const dest = musGain(); if (!dest) return;
  const sd = 60 / T.bpm / 2;   // 8분음표 한 칸
  while (MUS.next < AC.currentTime + .15) {
    const s = MUS.step % 8, bar = Math.floor(MUS.step / 8), t = MUS.next;
    if (s === 0) {   // 마디마다 조금씩 바뀌는 리믹스
      if (bar % 4 === 0) MUS.set = (Math.random() * T.sets.length) | 0;
      MUS.pat = T.pats[(Math.random() * T.pats.length) | 0];
      const r = Math.random(); MUS.oct = r < .15 ? -12 : r < .3 ? 12 : 0;
      MUS.padOn = Math.random() < .8;
      MUS.kicks = KICKS[(Math.random() * KICKS.length) | 0];
      MUS.hatAll = Math.random() < .3;
    }
    const ch = T.sets[MUS.set || 0][bar % 4];
    if (s === 0 && T.pad && MUS.padOn) ch.forEach(n => musNote(t, n - 12, sd * 8 * 1.1, 'sine', .05, dest));
    musNote(t, ch[MUS.pat[s]] + 12 + MUS.oct, sd * 1.8, T.lead, T.leadVol, dest);
    if (T.bass && s % 2 === 0) musNote(t, ch[0] - 24, sd * 1.9, 'sawtooth', .045, dest);
    if (T.drums) { if (MUS.kicks.includes(s)) musKick(t, dest); if (s % 2 === 1 || MUS.hatAll) musHat(t, dest); }
    MUS.next += sd; MUS.step++;
  }
}
function setTrack(name) {   // 'field' | 'battle' | null, 부드럽게 바꿔요
  if (MUS.cur === name) return; MUS.cur = name;
  const a = audio(); if (!a) return;   // 아직 소리가 허용되지 않았으면 조용히 기다려요
  const g = musGain(); if (!g) return;
  g.gain.cancelScheduledValues(a.currentTime); g.gain.setTargetAtTime(0, a.currentTime, .08);
  clearTimeout(MUS.swap);
  MUS.swap = setTimeout(() => {
    MUS.track = name ? pickTrack(name) : null; MUS.step = 0; MUS.next = AC.currentTime + .1;
    g.gain.setTargetAtTime(name ? musVol() : 0, AC.currentTime, .3);
  }, 350);
  if (!MUS.timer) MUS.timer = setInterval(musTick, 40);
}
function applyMusicVol() { const a = AC, g = MUS.gain; if (g && a && MUS.track) g.gain.setTargetAtTime(musVol(), a.currentTime, .1); }

/* ================= 사운드 · 진동 ================= */
let AC = null;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } }
  if (AC && AC.state === 'suspended' && !window.__farmPaused) AC.resume();
  return AC;
}
let toneVoices=0; const toneLast={};
function tone(freq, dur, type, vol, slide, delay) {
  if (!settings.sfx) return;
  const calm=calmLevel(), cap=calm==='quiet'?4:calm==='flashy'?14:8;
  const key=Math.round(freq/40)+':'+(type||'sine'), now=performance.now();
  if(toneVoices>=cap)return; if(now-(toneLast[key]||0)<(calm==='quiet'?170:90))return; toneLast[key]=now;
  toneVoices++; setTimeout(()=>toneVoices--,dur*1000+80);
  const a = audio(); if (!a) return;
  const t0 = a.currentTime + (delay || 0);
  const o = a.createOscillator(), g = a.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t0 + dur);
  g.gain.setValueAtTime(vol * (settings.sfxVol / 100) * (calm==='quiet'?.55:calm==='flashy'?1:.85) / (1+Math.max(0,toneVoices-2)*.25), t0);
  g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0); o.stop(t0 + dur + .03);
}
const SFX = {
  hit:   () => tone(560, .08, 'square', .045, 240),
  kill:  () => { tone(660, .1, 'triangle', .08, 1100); tone(990, .12, 'sine', .05, 1400, .05); },
  hurt:  () => tone(170, .28, 'sawtooth', .09, 60),
  lvl:   () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, .18, 'triangle', .08, 0, i * .09)); },
  boss:  () => { tone(90, .7, 'sine', .3, 40); tone(140, .4, 'triangle', .12, 60, .1); },
  place: () => tone(320, .08, 'sine', .08, 460),
  skill: () => tone(880, .22, 'sine', .07, 220),
  fire:  () => { tone(220, .35, 'sawtooth', .06, 60); tone(90, .3, 'sine', .12, 45, .05); },
  frost: () => { tone(1560, .18, 'triangle', .06, 2400); tone(2090, .22, 'sine', .05, 1180, .06); },
  meteor:() => { tone(70, .6, 'sine', .22, 34); tone(160, .4, 'sawtooth', .07, 50, .08); },
  hole:  () => { tone(55, .9, 'sine', .2, 220); tone(440, .7, 'triangle', .05, 55, .15); },
  arrow: () => tone(1250, .12, 'triangle', .05, 620),
  wave:  () => tone(740, .2, 'triangle', .07, 1500),
  whirl: () => { tone(300, .4, 'triangle', .07, 900); tone(900, .35, 'triangle', .05, 300, .12); },
  slam:  () => { tone(80, .45, 'sine', .2, 38); tone(200, .25, 'square', .06, 70, .04); },
  relic: () => { [660, 880, 1320].forEach((f, i) => tone(f, .16, 'sine', .07, 0, i * .07)); },
  gem:   () => tone(1200, .09, 'sine', .05, 1600)
};
const VIB = { key: [6], hit: [10], kill: [22], boss: [60, 40, 90], hurt: [70, 40, 70], lvl: [25, 35, 25], place: [8], relic: [30, 30, 30], skill: [18, 25, 28], ult: [45, 35, 70, 35, 90], dash: [12, 20, 18], land: [16], warn: [28, 35, 28], gather: [8, 45, 8] };
function vib(k) { if (!settings.vib || !navigator.vibrate) return; try { navigator.vibrate(VIB[k]); } catch (e) { } }
function sfx(k) { if (SFX[k]) SFX[k](); }

/* ================= 텍스처 · 공용 재료 ================= */
function makeRadialTex(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
}
const glowTex = makeRadialTex('rgba(255,255,230,1)', 'rgba(255,200,0,0)');
const blobTex = makeRadialTex('rgba(40,30,20,.55)', 'rgba(40,30,20,0)');
const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: .9 });
const blobGeo = new THREE.PlaneGeometry(1.6, 1.6);
const dmgCache = {};
function dmgTex(txt, col) {
  const key = txt + col; if (dmgCache[key]) return dmgCache[key];
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const q = c.getContext('2d');
  q.font = '900 46px sans-serif'; q.textAlign = 'center'; q.lineWidth = 9; q.strokeStyle = '#4a2a10'; q.strokeText(txt, 64, 50);
  q.fillStyle = col; q.fillText(txt, 64, 50);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; dmgCache[key] = t; return t;
}
const partGeo = new THREE.SphereGeometry(.12, 6, 5);
const partMats = {};
function partMat(col) { if (!partMats[col]) partMats[col] = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1, fog: false }); return partMats[col]; }

/* ================= 텍스처 · 로딩 ================= */
function loadTex(url) {
  return new Promise(res => new THREE.TextureLoader().load(url, tx => {
    tx.magFilter = THREE.NearestFilter; tx.minFilter = THREE.NearestFilter; tx.encoding = THREE.sRGBEncoding;
    tx.frames = Math.max(1, Math.round(tx.image.width / tx.image.height)); res(tx);
  }, undefined, () => res(null)));
}
const SPR = {};
async function loadSprites() {
  const jobs = [];
  for (const k in SPR_FILES) { SPR[k] = {}; for (const n of SPR_FILES[k]) jobs.push(loadTex(`assets/monsters/${k}/${n}.png`).then(tx => { SPR[k][n] = tx; })); }
  await Promise.all(jobs);
}
function cloneTex(base) { const t = base.clone(); t.needsUpdate = true; t.repeat.set(1 / base.frames, 1); t.offset.set(0, 0); t.frames = base.frames; return t; }
function loadFBX(b64, resPath) {
  if (!b64 || !THREE.FBXLoader) return null;
  try {
    const bin = atob(b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new THREE.FBXLoader().parse(u.buffer, resPath || '');
  } catch (e) { showErr('FBX: ' + e.message); return null; }
}
function glbBuf(b64) { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
function parseGLB(b64) { return new Promise((res, rej) => { try { new THREE.GLTFLoader().parse(glbBuf(b64), '', g => res(g.scene), e => rej(e)); } catch (e) { rej(e); } }); }
function fitTo(obj, maxDim) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj), sz = new THREE.Vector3(), c = new THREE.Vector3();
  box.getSize(sz); box.getCenter(c);
  const m = Math.max(sz.x, sz.y, sz.z) || 1, s = maxDim / m;
  obj.scale.multiplyScalar(s);
  obj.position.set(-c.x * s, -box.min.y * s, -c.z * s);
  const g = new THREE.Group(); g.add(obj);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  return g;
}
function dropBase(root) {
  root.updateMatrixWorld(true);
  const full = new THREE.Box3().setFromObject(root), sz = full.getSize(new THREE.Vector3());
  const md = Math.max(sz.x, sz.y, sz.z) || 1, drop = [];
  root.traverse(o => { if (o.isMesh) { const b = new THREE.Box3().setFromObject(o), s2 = b.getSize(new THREE.Vector3()); if (s2.y < md * .06 && Math.max(s2.x, s2.z) > md * .5) drop.push(o); } });
  drop.forEach(o => o.parent && o.parent.remove(o));
  return root;
}
function loadGLBUrl(url) {
  return fetch(url).then(r => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.arrayBuffer(); })
    .then(buf => new Promise((res, rej) => new THREE.GLTFLoader().parse(buf, '', res, rej)));
}
async function loadAnimalModels() {   // 구름 앱의 3D 동물: 고양이·돼지(펫), 늑대·드래곤(적)
  const jobs = ['cat', 'pig', 'fox', 'sheep', 'llama', 'wolf', 'dragon'].map(k => loadGLBUrl('assets/animals/' + k + '.glb').then(g => { MODEL3D[k] = { obj: fitTo(g.scene, 1), clips: g.animations }; }));
  await Promise.all(jobs.map(p => p.catch(e => showErr('animal ' + (e.message || e)))));
}
async function loadModels() {
  await loadAnimalModels();
  const VIL_SIZE = { house_a: 2.5, house_b: 2.5, torii: 2.6, lamp: 2.2, fountain: 1.5, bamboo: 2.4, rock: 1.1 };
  if (window.VILLAGE_GLB && THREE.GLTFLoader) {
    await Promise.all(Object.keys(VIL_SIZE).filter(k => window.VILLAGE_GLB[k]).map(k =>
      parseGLB(window.VILLAGE_GLB[k]).then(o => { VILLAGE[k] = fitTo(k.startsWith('house') ? dropBase(o) : o, VIL_SIZE[k]); })
        .catch(e => showErr('village ' + k + ': ' + (e.message || e)))));
  }
  try { const mj = loadFBX(window.HINYO_FBX); if (mj) mayorProto = fitTo(mj, 1.6); } catch (e) { showErr('mayor ' + e.message); }
  try { const an = loadFBX(window.ANTLERS_FBX); if (an) antlersProto = fitTo(an, .9); } catch (e) { showErr('antlers ' + e.message); }

  try {
    const obj = loadFBX(window.PLAYER_FBX, 'assets/player_tex/');
    if (obj) {
      creatureProto = fitTo(obj, 1.15);
      creatureProto.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m) { m.side = THREE.DoubleSide; m.alphaTest = 0; m.transparent = false; } }); });
    }
  } catch (e) { showErr('player ' + e.message); }
}

/* ================= 성능: 패드도 모바일처럼 가볍게 =================
   화면이 커도 실제 그리는 픽셀 총량을 제한하고, 프레임이 떨어지면 단계적으로 낮춰요.
   외부 모델을 더 받지 않으므로 로딩 용량은 늘지 않아요. */
/* 🎨 품질 단계 — 자동/가볍게(모바일·패드)/고품질(노트북 선택 시만). 같은 저장값(farm-quality)을
   홈·설정·1:1·연습장·모험이 함께 써요. 패드(터치+큰 화면)는 해상도·그림자·파티클 상한을 엄격히. */
const IS_PAD = IS_COARSE && Math.min(window.innerWidth || 0, window.innerHeight || 0) >= 600;
function qualityMode() { try { const v = localStorage.getItem('farm-quality'); return ['auto', 'light', 'high'].includes(v) ? v : 'auto'; } catch (e) { return 'auto'; } }
function qualityLabel() { return { auto: '🤖 자동', light: '🔋 가볍게', high: '✨ 고품질' }[qualityMode()]; }
function perfPixelRatio() {
  const w = Math.max(1, window.innerWidth || 1), h = Math.max(1, window.innerHeight || 1);
  const q = qualityMode();
  let budget, cap;
  if (q === 'high' && !IS_COARSE) { budget = [2800000, 2200000, 1700000, 1200000][perfTier]; cap = 2; }        // 노트북 고품질
  else if (q === 'light') { budget = [1100000, 900000, 700000, 550000][perfTier]; cap = IS_PAD ? 1.1 : 1.25; }  // 가볍게(v65 선명)
  else if (IS_PAD) { budget = [1600000, 1300000, 1000000, 750000][perfTier]; cap = 1.35; }                          // 패드 자동(v65)
  else if (IS_COARSE) { budget = [2000000, 1600000, 1200000, 900000][perfTier]; cap = 1.6; }   // v65 모바일 화질 상향
  else { budget = [1900000, 1500000, 1150000, 850000][perfTier]; cap = 1.6; }
  return clamp(Math.sqrt(budget / (w * h)), .75, Math.min(window.devicePixelRatio || 1, cap));   // v65 바닥 0.75
}
function shadowOn() {
  const q = qualityMode();
  if (q === 'light') return false;
  if (IS_PAD && q !== 'high') return perfTier < 1;
  return perfTier < 3;
}
function applyPerfTier() {
  if (!renderer) return;
  renderer.setPixelRatio(perfPixelRatio());
  renderer.shadowMap.enabled = shadowOn();
  if (window.sun) window.sun.castShadow = shadowOn();
  resize();
}
function perfGovernor(rawDt) {
  if (!renderer || document.hidden) return;
  perfCooldown = Math.max(0, perfCooldown - rawDt);
  perfAcc += rawDt; perfFrames++;
  if (perfAcc < 1.4) return;
  const fps = perfFrames / perfAcc; perfAcc = 0; perfFrames = 0;
  if (perfCooldown > 0) return;
  const q = qualityMode(), minTier = q === 'light' ? 2 : 0;
  if (fps < (IS_PAD ? 52 : 42) && perfTier < 3) { perfTier++; perfCooldown = 3; applyPerfTier(); }
  else if (fps > 57 && perfTier > minTier && !IS_COARSE) { perfTier--; perfCooldown = 8; applyPerfTier(); }
}
/* ================= 씬 · 렌더러 · 조명 ================= */
function initScene() {
  cv = $('c'); app = $('app');
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });   // v65 AA
  // 화면이 검게 멈추면(그래픽 문맥 손실) 자동으로 다시 그려요
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); toast('화면을 다시 그리는 중이에요…'); setTimeout(() => location.reload(), 600); }, false);
  const big = window.innerWidth > 900;
  renderer.setPixelRatio(perfPixelRatio());
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = IS_COARSE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(new THREE.Color(0xcde9f2), 52, 152);
  camera = new THREE.PerspectiveCamera(50, 1, .1, 400);
  world = new THREE.Group(); scene.add(world);
  window.addEventListener('resize', resize); resize();

  // 조명: 반구광 + 태양광(그림자 범위를 마을 크기에 맞춤)
  scene.add(new THREE.HemisphereLight(0xdff3ff, 0x6b8f4a, .85));
  window.sun = new THREE.DirectionalLight(0xfff0d2, 1);
  sun.castShadow = true;
  const shadowSize = IS_COARSE ? 1024 : (big ? 1536 : 1024); sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 160 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; sun.shadow.radius = 3;
  scene.add(sun); scene.add(sun.target);

  // 하늘 · 구름 · 별
  const sl = new THREE.TextureLoader();
  const skyTex = f => { const t = sl.load('assets/world/' + f + '.webp'); t.encoding = THREE.sRGBEncoding; return t; };
  window.skyDay = new THREE.MeshBasicMaterial({ map: skyTex('day'), side: THREE.BackSide, fog: false, depthWrite: false, transparent: true });
  window.skyDusk = new THREE.MeshBasicMaterial({ map: skyTex('dusk'), side: THREE.BackSide, fog: false, depthWrite: false, transparent: true, opacity: 0 });
  window.skyNight = new THREE.MeshBasicMaterial({ map: skyTex('night'), side: THREE.BackSide, fog: false, depthWrite: false, transparent: true, opacity: 0 });
  [skyDay, skyDusk, skyNight].forEach((m, i) => { const d = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), m); d.renderOrder = -10 - i; scene.add(d); });
  window.sunMesh = new THREE.Mesh(new THREE.SphereGeometry(4.5, 20, 16), new THREE.MeshBasicMaterial({ color: 0xfff1b8, fog: false }));
  window.moonMesh = new THREE.Mesh(new THREE.SphereGeometry(3.2, 20, 16), new THREE.MeshBasicMaterial({ color: 0xeaf0ff, fog: false }));
  scene.add(sunMesh, moonMesh);
  const sp = []; for (let i = 0; i < 420; i++) { const a = rnd(0, Math.PI * 2), e = rnd(.1, 1.4); sp.push(Math.cos(a) * Math.cos(e) * 130, Math.sin(e) * 130, Math.sin(a) * Math.cos(e) * 130); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  window.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, transparent: true, opacity: 0, fog: false, depthWrite: false });
  scene.add(new THREE.Points(sg, starMat));
  const ct = sl.load('assets/world/cloud.webp'); ct.encoding = THREE.sRGBEncoding;
  window.clouds = [];
  for (let i = 0; i < 16; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ct, transparent: true, depthWrite: false, opacity: .55 }));
    const w = rnd(16, 30); s.scale.set(w, w * .45, 1); s.position.set(rnd(-75, 75), rnd(30, 42), rnd(-70, 70)); s.userData.v = rnd(.4, 1.1);
    scene.add(s); clouds.push(s);
  }

  // 땅 · 광장 · 호수
  const gt = sl.load('assets/world/grass.webp'); gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.encoding = THREE.sRGBEncoding; gt.repeat.set(34, 34);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ map: gt }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  window.groundMesh = ground;   // 맵 테마 교체용 (아래 setGroundTheme)
  const pt = sl.load('assets/world/stone_path.webp'); pt.wrapS = pt.wrapT = THREE.RepeatWrapping; pt.encoding = THREE.sRGBEncoding; pt.repeat.set(6, 6);
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(BUILD_R * 2 + 2, BUILD_R * 2 + 2), new THREE.MeshLambertMaterial({ map: pt, color: 0xfff6e6, transparent: true, opacity: .8 }));
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = .004; plaza.receiveShadow = true; plaza.material.depthWrite = false; plaza.renderOrder = -2; world.add(plaza);
  const lake = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r, 48), new THREE.MeshPhongMaterial({ color: 0x8fd6f2, shininess: 110, transparent: true, opacity: .94 }));
  lake.rotation.x = -Math.PI / 2; lake.position.set(LAKE.x, .03, LAKE.z); scene.add(lake);
  const shore = new THREE.Mesh(new THREE.RingGeometry(LAKE.r, LAKE.r + .5, 48), new THREE.MeshLambertMaterial({ color: 0xf2e2a6 }));
  shore.rotation.x = -Math.PI / 2; shore.position.set(LAKE.x, .02, LAKE.z); scene.add(shore);

  // 공용 재료
  window.GEM_GEO = new THREE.OctahedronGeometry(.22, 0);
  window.GEM_MAT = new THREE.MeshPhongMaterial({ color: 0x7fd8ff, emissive: 0x1f6e9e, shininess: 110, flatShading: true });
  ghost = new THREE.Mesh(new THREE.RingGeometry(.52, .66, 30), new THREE.MeshBasicMaterial({ color: 0x7bd389, transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false }));
  ghost.rotation.x = -Math.PI / 2; ghost.visible = false; scene.add(ghost);
  window.ring = null;
  eclipseRing = new THREE.Mesh(new THREE.TorusGeometry(5.4, .32, 8, 48), new THREE.MeshBasicMaterial({ color: 0xff7a24, transparent: true, opacity: 0, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
  eclipseRing.visible = false; scene.add(eclipseRing);
  buildHorizon();   // 🏔️ 먼 산맥·탑·수정 (광활한 지평선)
}
function resize() {
  const w = app.clientWidth || innerWidth, h = app.clientHeight || innerHeight;
  if (renderer) renderer.setPixelRatio(perfPixelRatio());
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}

/* ================= 바깥 자원 · 장식 ================= */
function makeNodeMesh(kind) {
  const g = new THREE.Group();
  if (kind === 'tree') {
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(.14, .2, .9, 7), new THREE.MeshLambertMaterial({ color: 0x9b7b58 })); tr.position.y = .45; tr.castShadow = true;
    const cn = new THREE.Mesh(new THREE.IcosahedronGeometry(.95, 1), new THREE.MeshLambertMaterial({ color: [0x7bbf5c, 0x8fcf66, 0x6aad52][(Math.random() * 3) | 0] })); cn.position.y = 1.4; cn.scale.set(1, rnd(.85, 1.15), 1); cn.castShadow = true;
    g.add(tr, cn); g.userData.cn = cn;
  } else if (kind === 'rock') {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(.42, 0), new THREE.MeshLambertMaterial({ color: 0x9e978c })); r.scale.y = .7; r.position.y = .25; r.castShadow = true; g.add(r);
  } else {
    for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(.3, 10, 8), new THREE.MeshLambertMaterial({ color: 0x5fa84c })); b.position.set(rnd(-.3, .3), .25, rnd(-.3, .3)); b.castShadow = true; g.add(b); }
  }
  return g;
}
function freeSpot() {
  for (let i = 0; i < 60; i++) {
    const x = rnd(-LIM + 2, LIM - 2), z = rnd(-LIM + 2, LIM - 2);
    if (Math.abs(x) < BUILD_R + 1.5 && Math.abs(z) < BUILD_R + 1.5) continue;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 1.5) continue;
    return { x, z };
  }
  return null;
}
function addNode(kind) { const p = freeSpot(); if (!p) return; const g = makeNodeMesh(kind); g.position.set(p.x, 0, p.z); g.rotation.y = rnd(0, 6.28); world.add(g); nodes[kind].push({ g, alive: true, rt: 0, kind }); }
function buildNodes() {
  for (let i = 0; i < 110; i++) addNode('tree');
  for (let i = 0; i < 40; i++) addNode('rock');
  for (let i = 0; i < 35; i++) addNode('bush');
  for (let i = 0; i < 80; i++) {
    const x = rnd(-LIM + 2, LIM - 2), z = rnd(-LIM + 2, LIM - 2);
    if (Math.abs(x) < BUILD_R && Math.abs(z) < BUILD_R) continue;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 1) continue;
    const f = new THREE.Mesh(new THREE.SphereGeometry(.09, 6, 6), new THREE.MeshLambertMaterial({ color: [0xff9eb8, 0xffe27a, 0xc7a9ef, 0xffffff][i % 4] }));
    f.position.set(x, .08, z); world.add(f);
  }
}
// 마을 바깥을 둘러싼 숲: 나무 줄기 + 두 겹의 잎 덩어리를 인스턴스로 묶어 가볍게 그려요
/* ================= 설원 모드: 눈 덮인 소나무 · 눈보라 · 차가운 안개 ================= */
const SNOW_FOG = new THREE.Color(0xe4f2ff);
let snowOn = false, snowGroup = null, snowPts = null, snowPos = null;
function buildSnowDecor() {
  const N = 700, R1 = 30, R2 = 90;
  snowGroup = new THREE.Group(); snowGroup.visible = false; scene.add(snowGroup);
  const trunkG = new THREE.CylinderGeometry(.14, .22, 1.2, 6); trunkG.translate(0, .6, 0);
  const layerG = new THREE.ConeGeometry(1, 1.4, 7); layerG.translate(0, .7, 0);   // 초록빛 파란 솔잎 층
  const capG = new THREE.ConeGeometry(.62, .7, 7); capG.translate(0, .35, 0);      // 위에 쌓인 눈
  const mk = (g, col) => new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: col, flatShading: true }), N);
  const trunks = mk(trunkG, 0x5a4330), low = mk(layerG, 0x7fb3a4), mid = mk(layerG, 0x8cc2b0), top = mk(layerG, 0x9dcfbd), c1 = mk(capG, 0xffffff), c2 = mk(capG, 0xffffff), c3 = mk(capG, 0xffffff);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), yA = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random() * (R2 * R2 - R1 * R1) + R1 * R1);
    p.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    const k = .8 + Math.random() * .5;
    q.setFromAxisAngle(yA, Math.random() * 6);
    const put = (mesh, sx, sy, sz, oy) => { sc.set(sx * k, sy * k, sz * k); m.compose(new THREE.Vector3(p.x, oy * k, p.z), q, sc); mesh.setMatrixAt(i, m); };
    put(trunks, 1, 1, 1, 0);
    put(low, 1.5, 1, 1.5, .9);  put(c1, 1.1, 1, 1.1, 1.85);
    put(mid, 1.15, 1, 1.15, 1.6); put(c2, .8, 1, .8, 2.45);
    put(top, .75, 1, .75, 2.3); put(c3, .5, 1, .5, 3.0);
  }
  for (const mesh of [trunks, low, mid, top, c1, c2, c3]) { mesh.instanceMatrix.needsUpdate = true; snowGroup.add(mesh); }
  // 눈송이: 플레이어 주변에서 천천히 내려요
  const SN = 500; snowPos = new Float32Array(SN * 3);
  for (let i = 0; i < SN; i++) { snowPos[i * 3] = (Math.random() - .5) * 60; snowPos[i * 3 + 1] = Math.random() * 22; snowPos[i * 3 + 2] = (Math.random() - .5) * 60; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  snowPts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: .16, transparent: true, opacity: .9, depthWrite: false }));
  snowPts.visible = false; scene.add(snowPts);
}
function setSnowMode(on) {
  if (!snowGroup) return;
  snowOn = on;
  snowGroup.visible = on; snowPts.visible = on;
  (window.forestMeshes || []).forEach(mesh => { mesh.visible = !on; });
  setGroundTheme(on ? 'snow' : null);
}
function updSnow(dt) {   // 매 프레임: 눈 내리기 + 설원 모드 맞추기
  if (!snowGroup) return;
  const want = !!(G && G.day >= 10);
  if (want !== snowOn) setSnowMode(want);
  if (!snowOn || !snowPts) return;
  const cx = px, cz = pz;
  for (let i = 0; i < snowPos.length; i += 3) {
    snowPos[i + 1] -= dt * (1.6 + (i % 7) * .08);
    snowPos[i] += Math.sin(gameT * .8 + i) * dt * .3;
    if (snowPos[i + 1] < 0) { snowPos[i + 1] = 20 + Math.random() * 3; snowPos[i] = (Math.random() - .5) * 60; snowPos[i + 2] = (Math.random() - .5) * 60; }
  }
  snowPts.geometry.attributes.position.needsUpdate = true;
  snowPts.position.set(cx, 0, cz);
  snowPts.position.y = 0;
}
function addForest() {
  const N = 2000, R1 = 30, R2 = 90;
  const trunkG = new THREE.CylinderGeometry(.16, .26, 1.7, 6); trunkG.translate(0, .85, 0);
  const leafG = new THREE.IcosahedronGeometry(1, 1);
  const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshLambertMaterial({ color: 0x6e4f33 }), N);
  const big = new THREE.InstancedMesh(leafG, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), N);
  const small = new THREE.InstancedMesh(leafG, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), N);
  const pal = [0x3c8a38, 0x4a9a44, 0x56a64c, 0x2f7433, 0x6cb55a, 0x2a6a3a, 0x7fbf5e].map(h => new THREE.Color(h));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc3 = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(rnd(R1 * R1, R2 * R2));
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const hidden = Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 1;
    const sc = hidden ? 0 : rnd(.9, 1.8);
    q.setFromAxisAngle(yAxis, rnd(0, 6.28));
    p.set(x, 0, z); sc3.set(sc, sc, sc); m.compose(p, q, sc3); trunks.setMatrixAt(i, m);
    const cy = 1.9 * sc; sc3.set(sc * rnd(1.1, 1.5), sc * rnd(1.0, 1.35), sc * rnd(1.1, 1.5));
    p.set(x, cy, z); m.compose(p, q, sc3); big.setMatrixAt(i, m); big.setColorAt(i, pal[(Math.random() * pal.length) | 0]);
    sc3.set(sc * rnd(.6, .9), sc * rnd(.6, .8), sc * rnd(.6, .9));
    p.set(x + rnd(-.6, .6) * sc, cy + .7 * sc, z + rnd(-.6, .6) * sc); m.compose(p, q, sc3); small.setMatrixAt(i, m); small.setColorAt(i, pal[(Math.random() * pal.length) | 0]);
  }
  window.forestMeshes = [trunks, big, small];
  for (const mesh of [trunks, big, small]) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; scene.add(mesh); }
}
// 모서리 전등(노란 등)은 공격을 맞힐수록 충전되고, 10번 차면 폭발해 주변 적에게 피해를 줘요
const CANISTERS = [];
function registerCanister(o, x, z) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.6, 40), new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, .08, z); scene.add(ring);
  CANISTERS.push({ x, z, o, ring, charge: 0 });
}
function chargeCanisterAt(x, z) {
  for (const c of CANISTERS) {
    if (Math.hypot(c.x - x, c.z - z) > 1.8) continue;
    c.charge++;
    c.ring.material.opacity = .15 + .6 * c.charge / 10;
    glowAt(c.x, 1.9, c.z, 1.4 + c.charge * .08, 0xffc040, .18);
    popup(c.x, 2.8, c.z, '⚡ ' + c.charge + '/10', '#ffe76a');
    if (c.charge >= 10) explodeCanister(c);
    return;
  }
}
function explodeCanister(c) {
  c.charge = 0; c.ring.material.opacity = 0;
  const x = c.x, z = c.z, R = 4.6, dmg = (3 + G.skillLv * .5) * skillDmgMul();
  for (const m of mons) {
    if (m.dead) continue;
    if (Math.hypot(m.obj.position.x - x, m.obj.position.z - z) < R) hitEnemy(m, dmg * bossDmgMul(m), { kb: .8 });
  }
  // 충격파
  const shock = new THREE.Mesh(new THREE.RingGeometry(.4, .6, 48), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: .95, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  shock.rotation.x = -Math.PI / 2; shock.position.set(x, .1, z); scene.add(shock);
  tweenTo(1, R * 2.2, .45, v => shock.scale.setScalar(v), 'out');
  tweenTo(.95, 0, .55, v => { shock.material.opacity = v; }, 'in', 0, () => { scene.remove(shock); shock.material.dispose(); });
  // 불기둥: 가운데에서 불꽃이 솟구쳐요
  if (!flameTex) flameTex = makeRadialTex('rgba(255,250,200,1)', 'rgba(255,90,10,0)');
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.SpriteMaterial({ map: flameTex, color: i % 2 ? 0xff7a1a : 0xffd060, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const sp = new THREE.Sprite(mat); sp.position.set(x + rnd(-.8, .8), .5, z + rnd(-.8, .8)); scene.add(sp);
    tweenTo(.6, 4 + rnd(0, 2.5), 1.1, v => { sp.position.y = v; sp.scale.setScalar(2.2 - v * .25); }, 'out', i * .05);
    tweenTo(1, 0, .9, v => { mat.opacity = v; }, 'in', .35 + i * .05, () => { scene.remove(sp); mat.dispose(); });
  }
  // 불바다: 0.3초마다 주변에 불이 번지며 약 3초 동안 타요
  for (let i = 0; i < 14; i++) {
    tweenTo(0, 1, .001, () => {}, 'out', i * .22, () => {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * R * .9;
      igniteAt(x + Math.cos(a) * r, z + Math.sin(a) * r);
      puff(x + Math.cos(a) * r, z + Math.sin(a) * r, 5, 0xff9a3a);
    });
  }
  // 불덩이 폭발 빛
  glowAt(x, 1.4, z, 6, 0xffa030, .6); glowAt(x, 1, z, 3, 0xfff0a0, .4);
  puff(x, z, 24, 0xffb347);
  igniteAt(x, z);
  screenFlash('#ffd9a0', .3, .35); hitStop(.07); sfx('skill'); vib('hit');
  toast('💥 전등 폭발! 불이 번지고 있어요');
}
function addVillageDecor() {
  const put = (k, x, z, ry) => { const pv = VILLAGE[k]; if (!pv) return null; const o = pv.clone(); o.position.set(x, 0, z); o.rotation.y = ry || 0; world.add(o); return o; };
  const E = BUILD_R + 1.2;
  CANISTERS.length = 0;
  for (const [x, z] of [[E, E], [-E, E], [E, -E], [-E, -E]]) { const o = put('lamp', x, z); if (o) registerCanister(o, x, z); }
  put('torii', 0, BUILD_R + 3.4, 0); put('fountain', -(BUILD_R + 3.5), 0, Math.PI / 2);
  for (let i = 0; i < 12; i++) { const p = freeSpot(); if (p) put('bamboo', p.x, p.z, rnd(0, 6.28)); }
  for (let i = 0; i < 8; i++) { const p = freeSpot(); if (p) put('rock', p.x, p.z, rnd(0, 6.28)); }
  addLightProps();
}
// Kenney식 로우폴리 소품을 파일 없이 절차적으로 만들어 InstancedMesh 몇 개로만 그려요.
// 울타리·상자·통·꽃·등불 기둥을 더해도 추가 다운로드와 드로우콜 증가가 거의 없어요.
function addLightProps() {
  if (!world || world.userData.lightProps) return; world.userData.lightProps = true;
  const spots = [];
  for (let i = 0; i < 72; i++) { const p = freeSpot(); if (p) spots.push(p); }
  const dummy = new THREE.Object3D();
  const inst = (geo, color, list, y, s0, s1) => {
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color, flatShading: true }), list.length);
    list.forEach((p, i) => { const sc = rnd(s0, s1); dummy.position.set(p.x, y * sc, p.z); dummy.rotation.set(0, rnd(0, 6.28), 0); dummy.scale.setScalar(sc); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
    mesh.instanceMatrix.needsUpdate = true; mesh.castShadow = false; mesh.receiveShadow = true; world.add(mesh); return mesh;
  };
  inst(new THREE.BoxGeometry(.72, .58, .72), 0xb9824e, spots.slice(0, 18), .29, .8, 1.15);       // 상자
  inst(new THREE.CylinderGeometry(.3, .34, .72, 9), 0x8a5a34, spots.slice(18, 34), .36, .8, 1.1); // 통
  inst(new THREE.BoxGeometry(1.15, .12, .12), 0xd8b878, spots.slice(34, 54), .48, .85, 1.2);      // 울타리 가로대
  inst(new THREE.BoxGeometry(.13, .72, .13), 0xa9743f, spots.slice(34, 54), .36, .85, 1.2);       // 울타리 기둥
  const flowers = inst(new THREE.IcosahedronGeometry(.16, 0), 0xffffff, spots.slice(54), .28, .8, 1.5);
  const cols = [0xff7fa8, 0xffd34d, 0xb99cff, 0xff8a5a, 0xffffff].map(c => new THREE.Color(c));
  spots.slice(54).forEach((p, i) => flowers.setColorAt(i, cols[i % cols.length]));
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
}

/* ================= 캐릭터 · 촌장 ================= */
function fallbackChar() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.3, .36, .75, 14), new THREE.MeshLambertMaterial({ color: 0x4fc3f7 })); body.position.y = .45; body.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(.3, 16, 14), new THREE.MeshLambertMaterial({ color: 0xffe1c2 })); head.position.y = 1.1; head.castShadow = true; head.userData.part = 'head';
  g.add(body, head); return g;
}
function gear(cls) {
  const g = new THREE.Group(); const std = c => new THREE.MeshLambertMaterial({ color: c });
  { // 🌑 후드 로브 실루엣: 어두운 로브 + 후드 + 펄럭이는 망토(부위 지연으로 따라와요)
    const robeCol = cls === 'mage' ? 0x2c2450 : cls === 'archer' ? 0x24382a : 0x33262e;
    const robe = new THREE.Mesh(new THREE.ConeGeometry(.5, 1.12, 12, 1, true), new THREE.MeshLambertMaterial({ color: robeCol, side: THREE.DoubleSide }));
    robe.position.y = .56; g.add(robe);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(.49, .035, 6, 20), std(cls === 'mage' ? 0x9fe6ff : cls === 'archer' ? 0xffd166 : 0xff8a7a));
    trim.rotation.x = Math.PI / 2; trim.position.y = .06; g.add(trim);
    const hood = new THREE.Mesh(new THREE.SphereGeometry(.36, 14, 10, 0, Math.PI * 2, 0, Math.PI * .62), new THREE.MeshLambertMaterial({ color: robeCol, side: THREE.DoubleSide }));
    hood.position.set(0, 1.14, -.05); hood.rotation.x = -.28; hood.userData.part = 'hat'; g.add(hood);
    const cape = new THREE.Mesh(new THREE.PlaneGeometry(.64, 1.0, 1, 3), new THREE.MeshLambertMaterial({ color: robeCol, side: THREE.DoubleSide }));
    cape.position.set(0, .72, -.36); cape.rotation.x = .22; cape.userData.part = 'cape'; g.add(cape);
  }
  if (cls === 'mage') {
    const hat = new THREE.Mesh(new THREE.ConeGeometry(.34, .85, 12), std(0x4b3f9e)); hat.position.y = 1.42; hat.userData.hat = true;
    hat.userData.part = 'hat';
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, .06, 14), std(0x4b3f9e)); brim.position.y = 1.0; brim.userData.hat = true;
    brim.userData.part = 'hat';
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(.07), new THREE.MeshStandardMaterial({ color: 0xffe27a, emissive: 0xffb347, emissiveIntensity: .8 })); star.position.y = 1.9;
    star.userData.part = 'top';
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 1.4, 6), std(0x7a5636)); staff.position.set(.5, .75, .12);
    staff.userData.part = 'weapon';
    const orb = new THREE.Mesh(new THREE.SphereGeometry(.1, 12, 10), new THREE.MeshStandardMaterial({ color: 0x9fe6ff, emissive: 0x6fd3ff, emissiveIntensity: 1.2 })); orb.position.set(.5, 1.5, .12);
    orb.userData.part = 'weapon';
    g.add(hat, brim, star, staff, orb);
  } else if (cls === 'archer') {
    const hood = new THREE.Mesh(new THREE.SphereGeometry(.3, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0x3f7d3a)); hood.position.y = 1.1; hood.userData.hat = true;
    hood.userData.part = 'hat';
    const feather = new THREE.Mesh(new THREE.ConeGeometry(.07, .25, 6), std(0xffd166)); feather.position.set(-.18, 1.42, -.1); feather.rotation.z = .4;
    feather.userData.part = 'top';
    const bow = new THREE.Mesh(new THREE.TorusGeometry(.5, .03, 6, 16, Math.PI), std(0x8b5e3c)); bow.position.set(.5, .8, .12); bow.rotation.z = Math.PI / 2;
    bow.userData.part = 'weapon';
    const quiver = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .6, 8), std(0x6b4a2b)); quiver.position.set(-.3, .9, -.18); quiver.rotation.z = .3;
    quiver.userData.part = 'back';
    g.add(hood, feather, bow, quiver);
  } else {
    const helm = new THREE.Mesh(new THREE.SphereGeometry(.31, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0xc9d3df)); helm.position.y = 1.12; helm.userData.hat = true;
    helm.userData.part = 'hat';
    const plume = new THREE.Mesh(new THREE.ConeGeometry(.08, .35, 6), std(0xe05a4f)); plume.position.set(0, 1.45, 0);
    plume.userData.part = 'top';
    const blade = new THREE.Mesh(new THREE.BoxGeometry(.07, .85, .03), std(0xdfe6ee)); blade.position.set(.52, .75, .12);
    blade.userData.part = 'weapon';
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(.2, .06, .06), std(0x8b5e3c)); hilt.position.set(.52, .32, .12);
    hilt.userData.part = 'weapon';
    const shield = new THREE.Mesh(new THREE.BoxGeometry(.06, .55, .42), std(0x3f7fc2)); shield.position.set(-.42, .65, 0);
    shield.userData.part = 'back';
    g.add(helm, plume, blade, hilt, shield);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/* ===== 🐾 애니메이션 원칙 5개: 부위 피벗 · 겹치고 따라오기 · 미리 웅크리기 · 찌그러짐 · ease · 딸린 움직임 =====
   모델 한 덩어리를 통째로 같은 박자로 흔들지 않아요. 모자·무기·장식 같은 부위를 붙는 자리(피벗) 기준으로
   조금씩 늦게 따라오게 하고(스프링-감쇠), 몸이 멈추면 부위가 반대쪽으로 넘어갔다 3~4번 작게 흔들리며 멈춰요.
   찌그러짐은 가로·세로 110~120% 안쪽, 부피는 유지해요. 새 파일·다운로드 없이 계산만으로 해요. */
const animK = () => settings.animSlow ? .5 : 1;   // 🐢 0.5배속 토글: 움직임만 느리게, 게임 속도는 그대로
function lagSpring(stiff, damp) { return { x: 0, v: 0, step(t, dt) { const h = Math.min(Math.max(dt, 0), .033); this.v += ((t - this.x) * stiff - this.v * damp) * h; this.x += this.v * h; return this.x; } }; }
const PART_PIVOT = { head: [0, .88, 0], hat: [0, 1.02, 0], top: [0, 1.32, 0], weapon: [.42, .95, .12], back: [-.3, .95, -.1], cape: [0, 1.15, -.3] };   // 회전 중심 = 붙는 자리(목·모자 밑·어깨·등)
const PART_LAG = { head: [95, 12], weapon: [70, 10], hat: [52, 8.5], back: [45, 7.5], top: [36, 6.2], cape: [28, 5.2] };   // 머리 +0.03 → 무기 +0.05 → 모자 +0.06 → 장식/망토 +0.08~0.12초쯤 늦게
function rigParts(root) {
  const found = [];
  root.traverse(o => { if (o.userData && o.userData.part && PART_PIVOT[o.userData.part] && o.parent) found.push(o); });
  return found.map(o => {
    const p = PART_PIVOT[o.userData.part], piv = new THREE.Group();
    piv.position.set(p[0], p[1], p[2]); o.parent.add(piv);
    o.position.x -= p[0]; o.position.y -= p[1]; o.position.z -= p[2];
    piv.add(o);
    const [st, da] = PART_LAG[o.userData.part];
    return { piv, kind: o.userData.part, rz: lagSpring(st, da), rx: lagSpring(st, da), ph: Math.random() * 6.28 };
  });
}
function stepRig(parts, dt, drive) {   // drive: {leanZ, leanX, t}
  if (!parts || !parts.length) return;
  const h = dt * animK();
  for (const pt of parts) {
    const mul = pt.kind === 'head' ? .55 : pt.kind === 'weapon' ? .85 : pt.kind === 'hat' ? 1 : 1.4;
    const idle = Math.sin(drive.t * 1.7 + pt.ph) * .016 * (pt.kind === 'top' || pt.kind === 'cape' ? 2 : 1);   // 딸린 움직임: 살랑 (메인보다 작게)
    pt.piv.rotation.z = pt.rz.step(drive.leanZ * mul + idle, h);
    pt.piv.rotation.x = pt.rx.step(drive.leanX * mul + Math.sin(drive.t * 1.3 + pt.ph) * .011, h);
  }
}
const easeOut = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
let playerRig = null;
const pAnim = { crouch: 0, pend: false, land: 0, ph: 0, pvx: 0, pvz: 0, leanZ: lagSpring(60, 10.5), leanX: lagSpring(60, 10.5) };
function applyMonSquash(m, dt) {   // 적: 예고 웅크리기 → 공격 뻗기 → 피격 반동, 발바닥 기준·부피 유지
  const o = m.obj; if (!o) return;
  if (m.sq0 === undefined) { m.sq0 = o.scale.x; m.sqY0 = o.scale.y; m.sh0 = m.shadow ? m.shadow.scale.x : 1; m.sqSpring = lagSpring(75, 9.5); }
  let sy;
  if (m.dead) sy = .92;
  else if (m.windup > 0) sy = .84 + .16 * clamp(m.windup / .45, 0, 1);   // 공격 전 눌림(미리 웅크리기)
  else if (m.flash > 0) sy = .9;                                          // 맞은 반동
  else if (m.cur === 'atk') sy = 1.1;                                     // 공격할 때 길쭉
  else sy = 1 + Math.sin(m.ph * 7) * .035;                                // 걷는 통통·숨쉬기
  const k = m.sqSpring.step(sy, dt * animK()), sx = 1 - (k - 1) * .8;
  o.scale.set(m.sq0 * sx, m.sqY0 * k, o.scale.z);
  if (m.shadow) m.shadow.scale.setScalar(m.sh0 * (1 - clamp((m.fly || 0) / 3, 0, 1) * .4));   // 높이 오를수록 그림자 작게
}

// 내 캐릭터 색: 같은 모델이라도 색을 살짝 입혀서 친구와 헷갈리지 않게 해요
const TINT_BASE = new WeakMap();   // 메쉬별 원래 색 (복제된 재질만 건드려요: 세계·다른 캐릭터 재질은 그대로)
function tintPlayer() {
  if (!playerModel) return;
  const pal = new THREE.Color(PAL_COL[(profile.color | 0) % PAL_COL.length]);
  const k = new THREE.Color(1, 1, 1).lerp(pal, .8);
  playerModel.traverse(o => {
    if (!o.isMesh || !o.material) return;
    if (!TINT_BASE.has(o)) {
      const src = Array.isArray(o.material) ? o.material : [o.material];
      TINT_BASE.set(o, src.map(m => (m.color ? m.color.clone() : null)));
      o.material = Array.isArray(o.material) ? src.map(m => m.clone()) : src[0].clone();
    }
    const base = TINT_BASE.get(o), cur = Array.isArray(o.material) ? o.material : [o.material];
    cur.forEach((m, i) => { if (m.color && base[i]) m.color.copy(base[i]).multiply(k); });
  });
  if (ring) ring.material.color.copy(pal);
  paintHat(playerModel, pal);
}
function makePlayer() {
  if (player) scene.remove(player);
  player = new THREE.Group();
  playerModel = new THREE.Group();
  const lineMode = (() => { try { return localStorage.getItem('farm-char-style') !== 'sward'; } catch (e) { return false; } })();
  if (lineMode && window.FarmLine) {
    playerModel.add(window.FarmLine.createLineHero(THREE, PAL_COL[(profile.color | 0) % PAL_COL.length], profile.cls, 0.82));
  } else {
    const body = (creatureProto && THREE.SkeletonUtils) ? THREE.SkeletonUtils.clone(creatureProto) : fallbackChar();
    playerModel.add(body);
    playerModel.add(gear(profile.cls));
  }
  if (profile.cls === 'archer' && antlersProto) { const an = antlersProto.clone(); an.position.set(0, 1.3, 0); an.userData.part = 'top'; playerModel.add(an); }
  playerRig = rigParts(playerModel);   // 모자·무기·장식을 피벗으로 쪼개 늦게 따라오게 해요
  player.add(playerModel);
  blobPlayer = new THREE.Mesh(blobGeo, blobMat); blobPlayer.rotation.x = -Math.PI / 2; blobPlayer.position.y = .02; player.add(blobPlayer);
  ring = new THREE.Mesh(new THREE.RingGeometry(.38, .46, 32), new THREE.MeshBasicMaterial({ color: 0x7bd389, transparent: true, opacity: .7, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .03; player.add(ring);
  player.position.set(px, 0, pz);
  tintPlayer();
  scene.add(player);
}
function makeMayor() {
  mayor = mayorProto ? mayorProto.clone() : fallbackChar();
  mayor.visible = false;   // 안내자(하얀 물체)는 숨겨요
  mayor.position.set(MAYOR.x, 0, MAYOR.z); mayor.rotation.y = -.8;
  world.add(mayor);
}

/* ================= 건물 ================= */
const WALLS = [0xf3c99a, 0x9fd3e6, 0xe9b3c8, 0xb9dd9a, 0xf6e28a];
function winMat() { return new THREE.MeshStandardMaterial({ color: 0xbfe9ff, emissive: 0xffd26b, emissiveIntensity: 0 }); }
const winMats = [], towerLamps = [];
function makeBuilding(tp, x, z, lv) {
  const g = new THREE.Group();
  if (tp === 'HOUSE' && VILLAGE.house_a) {
    const body = VILLAGE[(Math.abs(x * 3 + z * 5) % 2) ? 'house_b' : 'house_a'].clone(); g.add(body);
    const h = new THREE.Box3().setFromObject(body).max.y;
    const gems = new THREE.Group(); gems.position.set(0, h + .25, 0); g.add(gems);
    for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(GEM_GEO, GEM_MAT); c.position.set((i - 1) * .3, 0, 0); c.visible = false; gems.add(c); }
    g.userData.gems = gems; g.userData.gemY = h + .25;
  } else if (tp === 'HOUSE' || tp === 'WEAVE') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.3), new THREE.MeshLambertMaterial({ color: WALLS[Math.abs(x * 3 + z * 5) % WALLS.length] })); body.position.y = .55;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.2, .9, 4), new THREE.MeshLambertMaterial({ color: 0xd9765f })); roof.position.y = 1.55; roof.rotation.y = Math.PI / 4;
    const door = new THREE.Mesh(new THREE.BoxGeometry(.35, .6, .06), new THREE.MeshLambertMaterial({ color: 0x8d6b4f })); door.position.set(0, .3, .67);
    const wm = winMat(); winMats.push(wm);
    const win = new THREE.Mesh(new THREE.BoxGeometry(.3, .3, .06), wm); win.position.set(.45, .65, .67);
    g.add(body, roof, door, win);
    const gems = new THREE.Group(); gems.position.set(0, 2.35, 0); g.add(gems);
    for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(GEM_GEO, GEM_MAT); c.position.set((i - 1) * .36, 0, 0); c.visible = false; gems.add(c); }
    g.userData.gems = gems;
  } else if (tp === 'APT') {
    const H = aptH(lv || 1);
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, H, 2.5), new THREE.MeshLambertMaterial({ color: WALLS[Math.abs(x * 7 + z * 3) % WALLS.length] })); body.position.y = H / 2;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.8, .3, 2.8), new THREE.MeshLambertMaterial({ color: 0x8a6f5a })); roof.position.y = H + .15;
    const wm = winMat(); winMats.push(wm);
    const wg = new THREE.BoxGeometry(.28, .32, .05);
    const nf = Math.floor((H - 1) / 1.5);
    for (let f = 0; f < nf; f++) for (let c = 0; c < 2; c++) { const w = new THREE.Mesh(wg, wm); w.position.set(-.62 + c * 1.24, 1.1 + f * 1.5, 1.27); g.add(w); }
    g.add(body, roof);
    // 계단: 아파트 +x 쪽에서 6단으로 지붕까지 올라갑니다
    for (let st = 0; st < 6; st++) {
      const sh = H * (1 - st / 6), sb = new THREE.Mesh(new THREE.BoxGeometry(4 / 6 - .02, Math.max(.05, sh), 1.4), new THREE.MeshLambertMaterial({ color: 0xc9bfae }));
      sb.position.set(1.5 + (st + .5) * (4 / 6), sh / 2, 0); g.add(sb);
    }
  } else if (tp === 'TOWER') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.6, .75, 2, 8), new THREE.MeshLambertMaterial({ color: 0xcfc6b5 })); base.position.y = 1;
    const top = new THREE.Mesh(new THREE.ConeGeometry(.9, .8, 8), new THREE.MeshLambertMaterial({ color: 0xc96f5e })); top.position.y = 2.4;
    const lm = new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0xffb347, emissiveIntensity: 0 }); towerLamps.push(lm);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(.18, 10, 10), lm); lamp.position.y = 1.9;
    const flag = new THREE.Mesh(new THREE.BoxGeometry(.5, .25, .04), new THREE.MeshLambertMaterial({ color: 0xffd54f })); flag.position.set(.3, 2.9, 0);
    g.add(base, top, lamp, flag); g.userData.flag = flag;
  } else if (tp === 'WALL') {
    const wm2 = new THREE.MeshLambertMaterial({ color: 0xbdb5a3 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(.96, 1.0, .96), wm2); body.position.y = .5;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.0, .16, 1.0), new THREE.MeshLambertMaterial({ color: 0x9c9482 })); cap.position.y = 1.08;
    g.add(body, cap);
  } else if (tp === 'LAMP') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.05, .07, 1.7, 6), new THREE.MeshLambertMaterial({ color: 0x5d4a3a })); pole.position.y = .85;
    const bm = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffc860, emissiveIntensity: 0 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(.2, 10, 10), bm); bulb.position.y = 1.85;
    const halo = new THREE.Mesh(new THREE.CircleGeometry(2.6, 28), new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.rotation.x = -Math.PI / 2; halo.position.y = .05;
    g.add(pole, bulb, halo); g.userData.bulb = bm; g.userData.halo = halo;
  } else if (tp === 'TRAP') {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(.9, .08, .9), new THREE.MeshLambertMaterial({ color: 0x7a6a5a })); plate.position.y = .04;
    const sp = new THREE.Group(); sp.position.y = .08; sp.scale.y = .35; g.add(plate, sp); g.userData.spikes = sp;
    const sm = new THREE.MeshLambertMaterial({ color: 0xc9d1d9 });
    for (const [ox, oz] of [[-.25, -.25], [.25, -.25], [-.25, .25], [.25, .25]]) { const c = new THREE.Mesh(new THREE.ConeGeometry(.08, .5, 5), sm); c.position.set(ox, .25, oz); sp.add(c); }
  } else {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(.9, 0), new THREE.MeshLambertMaterial({ color: 0xb8b0a6 })); rock.scale.y = .6; rock.position.y = .4;
    const crys = new THREE.Group(); crys.position.y = .9; g.add(rock, crys);
    for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(GEM_GEO, GEM_MAT); c.scale.setScalar(1.3); const a = i / 4 * Math.PI * 2; c.position.set(Math.cos(a) * .45, (i % 2) * .3, Math.sin(a) * .45); c.rotation.y = a; crys.add(c); }
    g.userData.crys = crys;
  }
  g.position.set(x, 0, z);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
const bkey = (x, z) => x + ',' + z;
function addBuildingMesh(k, b) {
  const [x, z] = k.split(',').map(Number);
  const m = makeBuilding(b.t, x, z, b.lv); world.add(m); bmesh[k] = m;
  if (b.t === 'HOUSE') updateGems(k);
  if (b.t === 'APT') mapExpand();
}
function updateGems(k) {
  const b = G.b[k], m = bmesh[k]; if (!b || !m || !m.userData.gems) return;
  m.userData.gems.children.forEach((c, i) => { c.visible = i < (b.g || 0); });
}
function removeBuildingMesh(k, done) {
  const m = bmesh[k]; if (!m) { done && done(); return; }
  delete bmesh[k];
  tweenTo(1, 0, .25, v => m.scale.setScalar(Math.max(.001, v)), 'in', 0, () => { world.remove(m); done && done(); });
}

/* ================= 트윈 · 파티클 · 이펙트 ================= */
const EASE = { linear: t => t, out: t => 1 - Math.pow(1 - t, 3), in: t => t * t, back: t => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); } };
const tweens = [];
function tweenTo(from, to, dur, set, ease, delay, done) { tweens.push({ from, to, dur, set, ease: EASE[ease] || EASE.out, delay: delay || 0, done, t: 0 }); }
function stepTweens(dt) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const k = tweens[i]; k.t += dt; if (k.t < k.delay) continue;
    const p = clamp((k.t - k.delay) / k.dur, 0, 1); k.set(lerp(k.from, k.to, k.ease(p)));
    if (p >= 1) { tweens.splice(i, 1); k.done && k.done(); }
  }
}
function puff(x, z, n, col) {
  for (let i = 0; i < (n || 6); i++) {
    if (partPool.length > 160) break;
    const m = new THREE.Mesh(partGeo, partMat(col || 0xf6ecd2));
    m.position.set(x + rnd(-.2, .2), .35, z + rnd(-.2, .2)); scene.add(m);
    partPool.push({ m, vx: rnd(-1.8, 1.8), vy: rnd(1.6, 3.2), vz: rnd(-1.8, 1.8), life: rnd(.45, .85), max: 0.85 });
  }
}
function stepParts(dt) {
  for (let i = partPool.length - 1; i >= 0; i--) {
    const p = partPool[i]; p.life -= dt;
    p.m.position.x += p.vx * dt; p.m.position.z += p.vz * dt; p.m.position.y += p.vy * dt; p.vy -= 5 * dt;
    const s = Math.max(.05, p.life / p.max); p.m.scale.setScalar(s);
    if (p.life <= 0) { scene.remove(p.m); partPool.splice(i, 1); }
  }
}
function glowAt(x, y, z, scale, color, life) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: color || 0xffe44d, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  sp.position.set(x, y, z); sp.scale.setScalar(scale); scene.add(sp);
  tweenTo(1, 0, life || .3, v => { sp.material.opacity = v; sp.scale.setScalar(scale * (.6 + v * .5)); }, 'in', 0, () => { scene.remove(sp); sp.material.dispose(); });
}
function popup(x, y, z, txt, col) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: dmgTex(txt, col || '#fff6c2'), transparent: true, depthWrite: false, fog: false }));
  sp.position.set(x, y + 1.2, z); sp.scale.set(1.3, .65, 1); scene.add(sp);
  tweenTo(0, 1, .7, v => { sp.position.y = y + 1.2 + v * .9; }, 'out');
  tweenTo(1, 0, .7, v => { sp.material.opacity = v; }, 'in', .2, () => { scene.remove(sp); sp.material.dispose(); });
}
// 노란 번개: 흰 코어 + 노란 외곽 (선 3가닥, 깜빡임)
function bolt(pts, col) {
  const group = new THREE.Group(); scene.add(group); const mats = [];
  [{ c: 0xffffff, a: .05 }, { c: col || 0x33c2ff, a: .13 }, { c: 0x9fe6ff, a: .2 }].forEach(L => {
    const jit = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], seg = Math.max(4, Math.round(a.distanceTo(b) * 4));
      for (let s = 0; s < seg; s++) { const f = s / seg; jit.push(new THREE.Vector3(lerp(a.x, b.x, f) + rnd(-L.a, L.a), lerp(a.y, b.y, f) + rnd(-L.a, L.a), lerp(a.z, b.z, f) + rnd(-L.a, L.a))); }
    }
    jit.push(pts[pts.length - 1].clone());
    const mat = new THREE.LineBasicMaterial({ color: L.c, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    mats.push(mat); group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(jit), mat));
  });
  pts.forEach((p, i) => { if (i > 0) glowAt(p.x, p.y, p.z, 1.0, 0x5ad8ff, .25); });
  for (let k = 0; k < 4; k++) { const a = pts[0], b = pts[pts.length - 1], f = (k + .5) / 4 + rnd(-.08, .08); glowAt(lerp(a.x, b.x, f), lerp(a.y, b.y, f) + rnd(-.1, .1), lerp(a.z, b.z, f), .55, 0x7fe4ff, .16); }
  let flick = 0;
  tweenTo(1, 0, .48, v => { flick += 1; mats.forEach((m, i) => m.opacity = v * (i % 2 ? .6 + .4 * Math.abs(Math.sin(flick + i)) : 1)); }, 'in', 0, () => {
    scene.remove(group); group.children.forEach(l => { l.geometry.dispose(); l.material.dispose(); });
  });
}
function dropGems(x, z, n) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(GEM_GEO, GEM_MAT); m.position.set(x + rnd(-.5, .5), .4, z + rnd(-.5, .5)); m.castShadow = true; scene.add(m);
    drops.push({ m, t: rnd(0, 6) });
    tweenTo(0, 1, .4, v => m.scale.setScalar(v), 'back', i * .08);
  }
}
// 화면 흔들림 · 히트스톱
function hitFx(strength) { if (window.PotPolish && window.PotPolish.access.shakeOff) strength = 0; shake = Math.min(.3, Math.max(shake, strength * .35)); if (strength >= .95 && window.mangaFx) mangaFx(strength>=1.15?'쿠와아 !':'쾅 !', strength>=1.15?1:.6); }
let hitStopCd = 0;
function hitStop(sec) { const now = performance.now(); if (now < hitStopCd) return; hitStopCd = now + 450; hitstop = Math.min(0.045, sec); if (sec >= 0.05 && window.PotImpact) PotImpact.impactFrame(sec >= 0.08 ? 1 : 0.7); }   // ⚡ 임팩트 프레임 전 모드 공통   // 연속 스킬에도 시야 안 멈추게

/* ================= 몬스터 · 보스 ================= */
function pickKind() {
  const dayE = G.endless ? Math.max(G.day, Math.ceil((G.wave || 1) / 2)) : G.day;
  const ks = Object.keys(MON).filter(k => MON[k].unlock <= dayE && (!MON[k].model || MODEL3D[MON[k].model]));
  const kw = k => MON[k].w * (MON[k].fly ? 1 + Math.max(0, dayE - 2) * .5 : 1);
  const tot = ks.reduce((s, k) => s + kw(k), 0); let r = Math.random() * tot;
  for (const k of ks) { r -= kw(k); if (r <= 0) return k; }
  return ks[0];
}
function diffMul() { return 1 + (G.day - 1) * .12 + (G.endless ? (G.wave || 1) * .1 : 0); }
const SPR_PAD = {};
function spritePadFrac(k) {   // 그림 맨 아래 투명 여백 비율 (발이 얼마나 떠 있는지)
  if (SPR_PAD[k] !== undefined) return SPR_PAD[k];
  const tx = SPR[k] && SPR[k].move, im = tx && tx.image;
  if (!im || !im.width) return 0;
  const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
  const g = cv.getContext('2d'); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, cv.width, cv.height).data; let bot = -1;
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 40) bot = y;
  SPR_PAD[k] = bot < 0 ? 0 : (cv.height - 1 - bot) / cv.height;
  return SPR_PAD[k];
}
const ENEMY_TRAIT = {
  skeleton: { name: '방패 해골', col: 0xd8e6ff }, goblin: { name: '대시 고블린', col: 0x9fe07a },
  mushroom: { name: '독포자 버섯', col: 0xc77dff }, flying_eye: { name: '순간이동 눈알', col: 0xff8fb0 },
  sky_bat: { name: '급강하 박쥐', col: 0x7fd0ff }, wolf: { name: '돌진 늑대', col: 0xffb347 },
  dragon: { name: '화염 드래곤', col: 0xff6a2a }
};
let enemyRingGeo = null;
function makeEnemyAura(kind, boss, scale) {
  if (!enemyRingGeo) enemyRingGeo = new THREE.RingGeometry(.72, .86, 36);
  const col = boss ? 0xff5a8a : ((ENEMY_TRAIT[kind] || {}).col || 0xffffff);
  const ring = new THREE.Mesh(enemyRingGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: boss ? .72 : .34, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .045; ring.scale.setScalar(scale * .62); world.add(ring);
  // ✏️ 해칭 그림자 — 적 발밑 빗금 선(만화책 그림자), 공유 도형·재질 1개
  if (!makeEnemyAura._hatchGeo) { makeEnemyAura._hatchGeo = new THREE.PlaneGeometry(.07, 1); makeEnemyAura._hatchMat = new THREE.MeshBasicMaterial({ color: 0x3d4a2e, transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide }); makeEnemyAura._discGeo = new THREE.CircleGeometry(.85, 20); makeEnemyAura._discMat = new THREE.MeshBasicMaterial({ color: 0x3d4a2e, transparent: true, opacity: .18, depthWrite: false }); }
  const hatch = new THREE.Group();
  for (let i = -3; i <= 3; i++) { const h = new THREE.Mesh(makeEnemyAura._hatchGeo, makeEnemyAura._hatchMat); h.position.set(i * .18, 0, 0); h.rotation.z = .6; h.scale.y = 1.15 - Math.abs(i) * .15; hatch.add(h); }
  const _disc = new THREE.Mesh(makeEnemyAura._discGeo, makeEnemyAura._discMat); _disc.scale.y = .62; hatch.add(_disc);   // 🎨 부드러운 접지 타원
  hatch.rotation.x = -Math.PI / 2; hatch.position.y = .03; hatch.scale.setScalar(scale * .62);
  ring.add ? null : null; hatch.userData.followRing = ring; world.add(hatch); ring.userData.hatch = hatch;
  return ring;
}
/* ☀️ Small Magic풍 재해석 — 보스=태양 머리 거인, 정예=마법사 (절차적 부위만, 가볍게) */
const _partGeo = {};
function makeEnemyParts(boss, elite, sc, kind) {
  if (!boss && !elite) return null;
  if (boss && (kind === 'skeleton_king' || kind === 'zombie_king')) return makeSkeletonKingParts(sc);
  _partGeo.disc = _partGeo.disc || new THREE.CircleGeometry(.5, 28);
  _partGeo.ray = _partGeo.ray || new THREE.ConeGeometry(.09, .5, 4);
  _partGeo.robe = _partGeo.robe || new THREE.ConeGeometry(.8, 1.9, 9, 1, true);
  _partGeo.hat = _partGeo.hat || new THREE.ConeGeometry(.42, .9, 9);
  _partGeo.orb = _partGeo.orb || new THREE.SphereGeometry(.17, 12, 9);
  const gold = new THREE.MeshBasicMaterial({ color: 0xffc83a, transparent: true, opacity: .92, side: THREE.DoubleSide });
  const dark = new THREE.MeshLambertMaterial({ color: 0x241430, emissive: 0x1a0a2e });
  const g = new THREE.Group();
  if (boss) {
    const sun = new THREE.Group(); sun.position.y = sc * 1.02;
    sun.add(new THREE.Mesh(_partGeo.disc, gold));
    const face = new THREE.Mesh(new THREE.CircleGeometry(.3, 24), new THREE.MeshBasicMaterial({ color: 0x2a1408, side: THREE.DoubleSide }));
    face.position.z = .015; sun.add(face);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, ray = new THREE.Mesh(_partGeo.ray, gold); ray.position.set(Math.cos(a) * .68, Math.sin(a) * .68, 0); ray.rotation.z = a - Math.PI / 2; sun.add(ray); }
    sun.scale.setScalar(sc * .62); g.add(sun); g.userData.sun = sun;
    const robe = new THREE.Mesh(_partGeo.robe, dark); robe.position.y = sc * .42; robe.scale.setScalar(sc * .62); g.add(robe);
  } else {
    const hat = new THREE.Mesh(_partGeo.hat, dark); hat.position.y = sc * .98; hat.rotation.z = .18; g.add(hat);
    const orb = new THREE.Mesh(_partGeo.orb, new THREE.MeshBasicMaterial({ color: 0xb98cff })); orb.position.set(sc * .42, sc * .72, 0); g.add(orb); g.userData.orb = orb;
  }
  world.add(g);
  return g;
}
function makeMon(kind, x, z, opts) {
  const d = opts && opts.boss ? BOSS[kind] : MON[kind];
  if (d.model) return makeMon3D(kind, x, z, d, opts);
  const skey = opts && opts.boss ? d.sprite : (d.sprite || kind);
  const sp = SPR[skey];
  if (!sp || !sp.move) return null;
  const atkKeys = ['atk', 'atk2', 'atk3'].filter(k => sp[k]);
  const ak = atkKeys.length ? atkKeys[(Math.random() * atkKeys.length) | 0] : 'move';
  const A = { move: cloneTex(sp.move), atk: cloneTex(sp[ak] || sp.move), hit: cloneTex(sp.hit || sp.move), death: cloneTex(sp.death || sp.move) };
  const obj = new THREE.Sprite(new THREE.SpriteMaterial({ map: A.move, transparent: true, alphaTest: .05, depthWrite: false, toneMapped: false }));
  const sc = d.sc * (opts && opts.boss ? 1 : 1.2);
  const padY = spritePadFrac(d.sprite || kind) * sc;
  obj.center.set(.5, 0); obj.scale.set(sc, sc, 1); obj.position.set(x, d.fly || 0, z); world.add(obj);
  const shadow = new THREE.Mesh(blobGeo, blobMat); shadow.rotation.x = -Math.PI / 2; shadow.scale.setScalar(sc * .55); shadow.position.set(x, .02, z); world.add(shadow);
  const aura = makeEnemyAura(kind, !!(opts && opts.boss), sc); aura.position.set(x, .045, z);
  const elite = !(opts && opts.boss) && G && G.day >= 3 && Math.random() < .12;
  const hpMax = opts && opts.boss ? Math.round(d.hp * diffMul() * (1 + (G.day - 5) * .18)) : (elite ? 5 : 1);
  const m = {
    kind, boss: !!(opts && opts.boss), d, obj, shadow, padY, A, cur: null, loop: false, at: 0, done: false, face: 1,
    hp: hpMax, hpMax, state: 'walk', tk: pickTarget(x, z, kind), carry: 0, cd: rnd(.4, 1.2), hitLock: 0, dead: false,
    fly: d.fly || 0, ph: rnd(0, 6), kx: 0, kz: 0, flash: 0, touchCd: 0, ringCd: 2.4, aura, elite, abilityCd: rnd(2.2, 4.2), windup: 0, animAcc: 0, baseScale: sc, texs: [A.move, A.atk, A.hit, A.death]
  };
  if (elite) { m.obj.scale.multiplyScalar(1.22); m.shadow.scale.multiplyScalar(1.22); aura.material.opacity = .78; popup(x, 2.2, z, '★ 정예', '#ffd34d'); }
  m.parts = makeEnemyParts(m.boss, elite, sc, kind);
  setAnim(m, 'move', true);
  return m;
}
function makeMon3D(kind, x, z, d, opts) {
  const P = MODEL3D[d.model]; if (!P) return null;
  const boss = !!(opts && opts.boss);
  const root = THREE.SkeletonUtils.clone(P.obj);
  root.scale.setScalar(d.sc);
  if (boss) root.traverse(o => { if (o.isMesh && o.material) { o.material = o.material.clone(); if (o.material.color) o.material.color.setRGB(d.tint[0], d.tint[1], d.tint[2]); } });
  const obj = new THREE.Group(); obj.add(root);
  obj.position.set(x, d.fly || 0, z); world.add(obj);
  const shadow = new THREE.Mesh(blobGeo, blobMat); shadow.rotation.x = -Math.PI / 2; shadow.scale.setScalar(d.sc * .55); shadow.position.set(x, .02, z); world.add(shadow);
  const aura = makeEnemyAura(kind, boss, d.sc); aura.position.set(x, .045, z);
  const elite = !boss && G && G.day >= 3 && Math.random() < .12;
  const find = n => n && P.clips.find(c => c.name.split('|').pop() === n);
  const clips = { walk: find(d.walk), atk: find(d.atk), hit: find(d.hit), death: find(d.death) };
  const hpMax = boss ? Math.round(d.hp * diffMul() * (1 + (G.day - 5) * .18)) : (elite ? 6 : 1);
  const m = { kind, boss, d, obj, shadow, padY: 0, A: null, mx: new THREE.AnimationMixer(root), clips, clipNow: null, cur: null, loop: false, at: 0, done: false, face: 1,
    hp: hpMax, hpMax, state: 'walk', tk: pickTarget(x, z, kind), carry: 0, cd: rnd(.4, 1.2), hitLock: 0, dead: false,
    fly: d.fly || 0, ph: rnd(0, 6), kx: 0, kz: 0, flash: 0, touchCd: 0, ringCd: 2.4, aura, elite, abilityCd: rnd(2.2, 4.2), windup: 0, animAcc: 0, baseScale: d.sc, texs: [] };
  if (elite) { m.obj.scale.multiplyScalar(1.2); m.shadow.scale.multiplyScalar(1.2); aura.material.opacity = .78; popup(x, 2.4, z, '★ 정예', '#ffd34d'); }
  m.parts = makeEnemyParts(boss, elite, d.sc, kind);
  setAnim(m, 'move', true);
  return m;
}
function set3DClip(m, name) {
  const c = m.clips, want = name === 'atk' ? (c.atk || c.walk) : name === 'hit' ? (c.hit || c.walk) : name === 'death' ? c.death : c.walk;
  if (!m.mx || !want || m.clipNow === want) return;
  const act = m.mx.clipAction(want); act.reset(); act.setLoop(m.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); act.clampWhenFinished = true; act.fadeIn(.15).play();
  if (m.clipNow) m.mx.clipAction(m.clipNow).fadeOut(.15);
  m.clipNow = want;
}
function setAnim(m, name, loop) {
  if (m.A === null) {   // 3D 몬스터는 애니메이션 클립으로 움직여요
    if (m.cur === name && m.loop === loop) return;
    m.cur = name; m.loop = loop; m.at = 0; m.done = false; set3DClip(m, name); return;
  }
  if (m.cur === name && m.loop === loop) return;
  m.cur = name; m.loop = loop; m.at = 0; m.done = false;
  m.obj.material.map = m.A[name]; m.obj.material.needsUpdate = true;
}
function stepAnim(m, dt) {
  const farD = Math.hypot(m.obj.position.x - px, m.obj.position.z - pz);
  if (farD > 30 && !m.dead) { m.animAcc = (m.animAcc || 0) + dt; if (m.animAcc < .12) return; dt = m.animAcc; m.animAcc = 0; }
  if (m.A === null) {
    m.at += dt; if (m.mx) m.mx.update(dt);
    if (m.cur === 'death') { m.obj.rotation.z = Math.PI / 2 * easeOut(m.at / .8); if (m.at > 1) m.done = true; }   // 쓰러짐도 ease로
    else { m.obj.rotation.y = m.face > 0 ? Math.PI / 2 : -Math.PI / 2; if (!m.loop && m.at > .5) m.done = true; }
    return;
  }
  const tx = m.A[m.cur], n = tx.frames;
  m.at += dt; let f = Math.floor(m.at * 9);
  if (m.loop) f = f % n; else if (f >= n) { f = n - 1; m.done = true; }
  tx.offset.x = m.face > 0 ? f / n : (f + 1) / n;
  tx.repeat.x = m.face > 0 ? 1 / n : -1 / n;
}
function removeMon(m) {
  world.remove(m.obj); if (m.parts) world.remove(m.parts); if (m.obj.material) m.obj.material.dispose(); if (m.mx) m.mx.stopAllAction(); world.remove(m.shadow); if (m.aura) { if (m.aura.userData.hatch) world.remove(m.aura.userData.hatch); world.remove(m.aura); m.aura.material.dispose(); }
  if (m.texs) { m.texs.forEach(t => t.dispose()); m.texs = null; }
  const i = mons.indexOf(m); if (i >= 0) mons.splice(i, 1);
  if (m.themeBoss) eclipseTarget = 0;
  if (m.boss && bossRef === m) { bossRef = null; $('bossBar').style.display = 'none'; }
  if (giantRef === m) giantRef = null;
}
function pickTarget(x, z, kind) {
  let best = null, bd = Infinity;
  for (const k in G.b) {
    if (G.b[k].t !== 'HOUSE') continue;
    const [bx, bz] = k.split(',').map(Number);
    const d = Math.hypot(bx - x, bz - z) - ((G.b[k].g || 0) > 0 ? (kind === 'dragon' ? 30 : 6) : 0);
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}
function spawnGiant(kind) {
  if (guestMode()) return;
  const a = rnd(0, Math.PI * 2), x = Math.sin(a) * SPAWN_R, z = Math.cos(a) * SPAWN_R;
  const m = makeMon(kind, x, z, { boss: true }); if (!m) return;
  mons.push(m); m.kingGate = true; giantRef = m; puff(x, z, 10, 0x9fe07a); glowAt(x, 1, z, 4, 0x9fe07a, .5);
  toast('👑 거대 좀비 왕이 나타났어요!'); sfx('boss'); vib('boss');
}
// 매 밤 중간에 한 마리: 크기 1.9배, 체력 3배, HP 바 표시 (처치 보상 있음, 새벽 게이트는 아님)
function spawnMidGiant() {
  if (guestMode()) return;
  const a = rnd(0, Math.PI * 2), x = Math.sin(a) * SPAWN_R, z = Math.cos(a) * SPAWN_R;
  const m = makeMon(pickKind(), x, z, {}); if (!m) return;
  m.giant = true; m.hp = m.hpMax = Math.round(m.hp * 12);   // 10번 이상 맞아야 쓰러져요
  m.obj.scale.multiplyScalar(1.9); m.shadow.scale.multiplyScalar(1.9);
  mons.push(m); if (!giantRef || giantRef.dead) giantRef = m;
  puff(x, z, 8, 0xffd0a0); toast('🧟 거대한 좀비가 나타났어요! 처치해 주세요.'); vib('boss');
}
// 난이도: 적의 공격력을 조금 올려요
for (const k in MON) MON[k].dmg = Math.round(MON[k].dmg * 1.25 * 10) / 10;
function spawnMon(kind, boss) {
  if (guestMode()) return;
  const a = rnd(0, Math.PI * 2), x = Math.sin(a) * SPAWN_R, z = Math.cos(a) * SPAWN_R;
  const m = makeMon(boss ? kind : (kind || pickKind()), x, z, { boss });
  if (!m) return;
  mons.push(m); puff(x, z, 6, 0xd9f0c0);
  if (boss) { bossRef = m; $('bossBar').style.display = 'block'; $('bossName').textContent = BOSS[kind].name + ' · ' + G.day + '일차'; sfx('boss'); vib('boss'); if (kind === 'skeleton_king') startBossTheme(m); }
}

/* ===== 🌑 잿빛 해골왕 테마 (Should) — 일식·화염 원·얼음 지형·잔상. 원리만 재해석한 오리지널 절차 생성 ===== */
let eclipseK = 0, eclipseTarget = 0, eclipseRing = null;
const ECLIPSE_FOG = new THREE.Color(0x2a1e3f), ECLIPSE_HEMI = new THREE.Color(0x8a6fd8);
function makeSkeletonKingParts(sc) {   // 거대한 해골형 보스: 로브·갈비·해골·왕관·화염 링 (공유 지오메트리, 가볍게)
  _partGeo.robe = _partGeo.robe || new THREE.ConeGeometry(.8, 1.9, 9, 1, true);
  _partGeo.skull = _partGeo.skull || new THREE.SphereGeometry(.5, 18, 14);
  _partGeo.jaw = _partGeo.jaw || new THREE.BoxGeometry(.52, .3, .5);
  _partGeo.eye = _partGeo.eye || new THREE.SphereGeometry(.085, 10, 8);
  _partGeo.spike = _partGeo.spike || new THREE.ConeGeometry(.09, .55, 5);
  _partGeo.rib = _partGeo.rib || new THREE.TorusGeometry(.42, .045, 6, 18, Math.PI);
  _partGeo.arm = _partGeo.arm || new THREE.CylinderGeometry(.09, .13, 1.15, 7);
  _partGeo.shoulder = _partGeo.shoulder || new THREE.SphereGeometry(.3, 12, 9);
  _partGeo.flameRing = _partGeo.flameRing || new THREE.TorusGeometry(.78, .07, 8, 36);
  const bone = new THREE.MeshLambertMaterial({ color: 0xe8e2d2, emissive: 0x2a2418 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x1c1226, emissive: 0x12081f, side: THREE.DoubleSide });
  const gold = new THREE.MeshBasicMaterial({ color: 0xffc83a });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3b1f });
  const g = new THREE.Group(), u = sc / 4;   // sc=4 기준 설계
  const robe = new THREE.Mesh(_partGeo.robe, dark); robe.position.y = 1.55 * u; robe.scale.set(2.5 * u, 1.9 * u, 2.5 * u); g.add(robe);
  for (let i = 0; i < 3; i++) { const rib = new THREE.Mesh(_partGeo.rib, bone); rib.position.set(0, (2.95 - i * .34) * u, .52 * u); rib.rotation.z = Math.PI; rib.scale.setScalar((1.5 - i * .16) * u); g.add(rib); }
  const skull = new THREE.Mesh(_partGeo.skull, bone); skull.position.y = 3.85 * u; skull.scale.set(1.25 * u, 1.45 * u, 1.2 * u); g.add(skull);
  const jaw = new THREE.Mesh(_partGeo.jaw, bone); jaw.position.set(0, 3.28 * u, .18 * u); jaw.scale.setScalar(1.3 * u); g.add(jaw);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(_partGeo.eye, eyeMat); eye.position.set(sx * .24 * u, 3.92 * u, .52 * u); eye.scale.setScalar(1.6 * u); g.add(eye);
    const sh = new THREE.Mesh(_partGeo.shoulder, dark); sh.position.set(sx * 1.05 * u, 3.05 * u, 0); sh.scale.set(1.5 * u, 1.1 * u, 1.5 * u); g.add(sh);
    const arm = new THREE.Mesh(_partGeo.arm, bone); arm.position.set(sx * 1.35 * u, 2.25 * u, .1 * u); arm.rotation.z = sx * .5; arm.scale.setScalar(1.7 * u); g.add(arm);
    const claw = new THREE.Mesh(_partGeo.spike, bone); claw.position.set(sx * 1.75 * u, 1.45 * u, .25 * u); claw.rotation.x = Math.PI; claw.scale.setScalar(1.6 * u); g.add(claw);
  }
  for (let i = 0; i < 5; i++) { const a = (i / 4 - .5) * 1.5, sp = new THREE.Mesh(_partGeo.spike, gold); sp.position.set(Math.sin(a) * .52 * u, 4.62 * u, Math.cos(a) * .18 * u - .1 * u); sp.rotation.z = -Math.sin(a) * .45; sp.scale.setScalar((i === 2 ? 1.9 : 1.4) * u); g.add(sp); }
  const ring = new THREE.Mesh(_partGeo.flameRing, new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.position.set(0, 3.9 * u, -.55 * u); ring.scale.setScalar(1.9 * u); g.add(ring); g.userData.flameRing = ring;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff5a1a, transparent: true, opacity: .35, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.position.set(0, 3.9 * u, -.4 * u); halo.scale.setScalar(5.2 * u); g.add(halo);
  world.add(g);
  return g;
}
let bossPlateEl = null, bossPlateT = null;
function bossNameplate(name, sub) {   // 이름표 한 줄: 화면 위쪽에 크게 떴다 사라져요
  if (!bossPlateEl) {
    bossPlateEl = document.createElement('div');
    bossPlateEl.style.cssText = 'position:fixed;left:50%;top:16%;transform:translateX(-50%);z-index:66;text-align:center;pointer-events:none;opacity:0;transition:opacity .5s;font-family:inherit;white-space:nowrap;width:max-content;max-width:96vw';
    bossPlateEl.innerHTML = '<div style="font-size:min(34px,8vw);font-weight:900;letter-spacing:.14em;color:#ffe9d2;text-shadow:0 2px 0 #3a0d05,0 0 26px rgba(255,90,26,.85)"></div><div style="font-size:14px;font-weight:800;color:#ffb98a;text-shadow:0 1px 6px rgba(0,0,0,.8);margin-top:2px"></div>';
    document.body.appendChild(bossPlateEl);
  }
  bossPlateEl.children[0].textContent = name; bossPlateEl.children[1].textContent = sub || '';
  bossPlateEl.style.opacity = '1'; clearTimeout(bossPlateT);
  bossPlateT = setTimeout(() => { if (bossPlateEl) bossPlateEl.style.opacity = '0'; }, 3200);
}
function startBossTheme(m) {   // 등장: 일식 + 땅에서 솟기 + 이름표
  m.themeBoss = true; m.rise = 0; m.fireCd = 2.6; m.enraged = false; m.phase = 1; if (m.aura) m.aura.material.color.setHex(0xff5a1a);
  eclipseTarget = 1;
  bossNameplate('🌑 잿빛 해골왕', '“누가 내 잠을 깨웠느냐.”');
  screenFlash('#1a0b2e', .5, 1.1); hitFx(.55); if(window.mangaSfx)mangaSfx('두둥 !',true); sfx('boss'); vib('boss');
  const x = m.obj.position.x, z = m.obj.position.z;
  puff(x, z, 26, 0x6b5a48); puff(x, z, 14, 0xff8a3d); glowAt(x, 1.4, z, 9, 0xff6a1a, .8); shockwave(x, z, 4.5);
}
function endBossTheme(m) { if (m && m.themeBoss) { eclipseTarget = 0; toast('☀ 일식이 걷히고 하늘이 밝아져요'); } }
/* 🔥 바닥 화염 원: 예고(붉은 원이 차오름) → 폭발 기둥. 대쉬로 빠져나가면 안 맞아요 */
const flameCircles = [], flameCirclePool = [];
function spawnFlameCircle(x, z, r, dmg, warnT) {
  let c = flameCirclePool.pop();
  if (!c) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: 0xd81f05, transparent: true, opacity: .34, depthWrite: false, side: THREE.DoubleSide }));
    disc.rotation.x = -Math.PI / 2;
    const ring = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 40), new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: .95, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    ring.rotation.x = -Math.PI / 2;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(.82, 1, 3.4, 18, 1, true), new THREE.MeshBasicMaterial({ color: 0xff7a24, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    c = { disc, ring, pillar }; scene.add(disc, ring, pillar);
  }
  c.x = x; c.z = z; c.r = r; c.dmg = dmg; c.t = 0; c.warn = warnT || 1.1; c.boom = false;
  c.disc.position.set(x, .07, z); c.disc.scale.setScalar(r); c.disc.visible = true; c.disc.material.opacity = .22;
  c.ring.position.set(x, .09, z); c.ring.scale.setScalar(r * .15); c.ring.visible = true; c.ring.material.opacity = .95;
  c.pillar.position.set(x, 1.7, z); c.pillar.scale.set(r, .01, r); c.pillar.visible = false; c.pillar.material.opacity = 0;
  flameCircles.push(c);
  return c;
}
function stepFlameCircles(dt) {
  for (let i = flameCircles.length - 1; i >= 0; i--) {
    const c = flameCircles[i]; c.t += dt;
    if (!c.boom) {
      const k = clamp(c.t / c.warn, 0, 1);
      c.ring.scale.setScalar(c.r * (.15 + .85 * k));
      c.disc.material.opacity = .3 + .35 * k + .08 * Math.sin(gameT * 18);
      if (k >= 1) {
        c.boom = true; c.t = 0; c.disc.visible = false; c.ring.visible = false; c.pillar.visible = true;
        puff(c.x, c.z, 18, 0xff7a24); puff(c.x, c.z, 8, 0xffd27a); glowAt(c.x, 1.2, c.z, c.r * 2.4, 0xff8a2a, .5);
        shockwave(c.x, c.z, c.r); igniteAt(c.x, c.z); sfx('fire'); hitFx(.3);
        if (Math.hypot(px - c.x, pz - c.z) < c.r && py < 2) hurtPlayer(c.dmg, { x: c.x, z: c.z });
        const bk = Math.round(c.x) + ',' + Math.round(c.z);
        if (G && G.b[bk] && G.b[bk].t !== 'LAMP') hurtBuildingAt(bk, 4, null);
      }
    } else {
      const k = clamp(c.t / .55, 0, 1);
      c.pillar.scale.y = Math.sin(Math.min(1, k * 1.6) * Math.PI * .5) * (1 - k * .55);
      c.pillar.material.opacity = .75 * (1 - k);
      c.pillar.rotation.y += dt * 7;
      if (k >= 1) { c.pillar.visible = false; flameCircles.splice(i, 1); flameCirclePool.push(c); }
    }
  }
}
function bossFirePattern(m, dt) {   // 체력 단계별 화염 원 패턴
  if (!m.themeBoss || m.dead || (m.rise !== undefined && m.rise < 1)) return;
  const frac = m.hp / Math.max(1, m.hpMax);
  const phase = frac > .66 ? 1 : frac > .33 ? 2 : 3;
  if (phase !== m.phase) {
    m.phase = phase;
    if (phase === 2) { toast('🔥 해골왕이 화염 원을 두 개씩 그려요!'); bossNameplate('🔥 잿빛 해골왕', '“불길이 너를 삼키리라.”'); }
    if (phase === 3 && !m.enraged) { m.enraged = true; toast('💢 해골왕 폭주! 더 빠르고 뜨거워요'); bossNameplate('💢 잿빛 해골왕 폭주', '“잿더미가 되어라!”'); if (m.aura) m.aura.material.color.setHex(0xff2a1a); hitFx(.5); sfx('boss'); vib('boss'); }
  }
  m.fireCd -= dt;
  if (m.fireCd > 0) return;
  const dmg = Math.round(m.d.dmg * (phase === 3 ? 1.25 : 1));
  const warn = phase === 3 ? .9 : 1.1, r = phase === 3 ? 2.5 : 2.3;
  spawnFlameCircle(px, pz, r, dmg, warn);   // 지금 서 있는 자리 — 움직이면 피해요
  if (phase >= 2) { const a = rnd(0, Math.PI * 2); spawnFlameCircle(px + Math.cos(a) * 3.4, pz + Math.sin(a) * 3.4, r, dmg, warn + .15); }
  if (phase >= 3) { const a = rnd(0, Math.PI * 2); spawnFlameCircle(px + Math.cos(a) * 5.2, pz + Math.sin(a) * 5.2, r * 1.1, dmg, warn + .3); }
  m.fireCd = phase === 1 ? 3.4 : phase === 2 ? 2.8 : 2.3;
  setAnim(m, 'atk', false); glowAt(m.obj.position.x, 2.2, m.obj.position.z, 4, 0xff6a1a, .45);
}
/* ❄️ 얼음 지형: 착탄 자리가 결정 지대로 변했다가 녹아 복귀. 안의 적은 느려지고, 플레이어는 미끄러져요 */
const frostZones = [], frostPool = [];
let frostSlip = false;
function spawnFrostZone(x, z, r, charge) {
  let f = frostPool.pop();
  if (!f) {
    const grp = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 36), new THREE.MeshBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = .06; grp.add(disc);
    const cryGeo = new THREE.ConeGeometry(.22, 1.4, 6);
    const cryMat = new THREE.MeshBasicMaterial({ color: 0xcdf2ff, transparent: true, opacity: .9 });
    const crys = [];
    for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(cryGeo, cryMat); grp.add(c); crys.push(c); }
    f = { grp, disc, crys }; scene.add(grp);
  }
  f.x = x; f.z = z; f.r = Math.max(1.8, r); f.t = 0; f.hold = 3.2 + 2.4 * (charge || 0);
  f.grp.position.set(x, 0, z); f.grp.visible = true; f.grp.scale.setScalar(1);
  f.crys.forEach((c, i) => {
    const a = i / 9 * Math.PI * 2 + rnd(-.2, .2), rr = i === 0 ? 0 : rnd(.45, .92) * f.r;
    c.position.set(Math.cos(a) * rr, .35, Math.sin(a) * rr);
    c.rotation.set(Math.sin(a) * .45, 0, -Math.cos(a) * .45);
    const s = (i === 0 ? 1.7 : rnd(.7, 1.25)) * (1 + .5 * (charge || 0)); c.scale.set(s, s, s);
  });
  frostZones.push(f);
  return f;
}
function stepFrostZones(dt) {
  frostSlip = false;
  for (let i = frostZones.length - 1; i >= 0; i--) {
    const f = frostZones[i]; f.t += dt;
    const grow = clamp(f.t / .35, 0, 1), melt = clamp((f.t - f.hold) / 1.6, 0, 1);
    const k = grow * (1 - melt);
    f.disc.scale.setScalar(Math.max(.01, f.r * (0.25 + .75 * grow) * (1 - .35 * melt)));
    f.disc.material.opacity = .5 * k;
    f.crys.forEach((c, j) => { c.position.y = .35 * k + Math.sin(gameT * 2 + j) * .02; c.visible = k > .03; });
    if (melt < 1) {
      if (Math.hypot(px - f.x, pz - f.z) < f.r && py < 1.5) frostSlip = true;
      for (const m of mons) if (!m.dead && !m.fly && Math.hypot(m.obj.position.x - f.x, m.obj.position.z - f.z) < f.r) m.slow = Math.max(m.slow || 0, .45);
    }
    if (melt >= 1) { f.grp.visible = false; frostZones.splice(i, 1); frostPool.push(f); }
  }
}
/* 💨 대쉬 잔상: 실루엣 스프라이트 풀 */
const dashGhosts = [];
let dashT = 0, dashGhostCd = 0, dashFovK = 0;
function stepDashFx(dt) {
  dashT = Math.max(0, dashT - dt); dashGhostCd -= dt;
  const sp = Math.hypot(vx, vz);
  if ((dashT > 0 || sp > 9.5) && dashGhostCd <= 0 && player && mode === 'FIELD') {
    dashGhostCd = .035;
    let gh = dashGhosts.find(o => !o.visible);
    if (!gh && dashGhosts.length < 16) {
      gh = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x9fe6ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      gh.scale.set(1.15, 2.1, 1); scene.add(gh); dashGhosts.push(gh);
    }
    if (gh) { gh.position.set(px, py + .95, pz); gh.material.opacity = .5; gh.visible = true; gh.userData.t = 0; }
  }
  for (const gh of dashGhosts) if (gh.visible) { gh.userData.t += dt; gh.material.opacity = .5 * Math.max(0, 1 - gh.userData.t / .38); gh.scale.y = 2.1 * (1 - gh.userData.t * .5); if (gh.userData.t > .38) gh.visible = false; }
  const want = clamp((sp - 6) / 11, 0, 1) * 9 + (dashT > 0 ? 5 : 0);
  dashFovK = lerp(dashFovK, want, 1 - Math.pow(.01, dt));
}
/* 🏔️ 광활한 지평선: 먼 산맥·탑·수정 랜드마크를 인스턴스로 가볍게 (드로우콜 4개) */
function buildHorizon() {
  if (!scene || scene.userData.horizon) return; scene.userData.horizon = true;
  const dummy = new THREE.Object3D();
  const mk = (geo, col, list, place) => {
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: col, flatShading: true }), list.length);
    list.forEach((it, i) => { place(it, dummy); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
    mesh.instanceMatrix.needsUpdate = true; mesh.frustumCulled = false; scene.add(mesh); return mesh;
  };
  const peaks = [], caps = [];
  for (let i = 0; i < 46; i++) { const a = i / 46 * Math.PI * 2 + rnd(-.05, .05), r = rnd(92, 118), h = rnd(22, 44); peaks.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, h, w: rnd(17, 30), rot: rnd(0, 6.28) }); if (h > 23) caps.push(peaks[peaks.length - 1]); }
  mk(new THREE.ConeGeometry(1, 1, 6), 0x54688f, peaks, (p, d) => { d.position.set(p.x, p.h / 2 - 1, p.z); d.rotation.set(0, p.rot, 0); d.scale.set(p.w, p.h, p.w); });
  mk(new THREE.ConeGeometry(1, 1, 6), 0xeaf4ff, caps, (p, d) => { d.position.set(p.x, p.h - p.h * .16 - 1, p.z); d.rotation.set(0, p.rot, 0); d.scale.set(p.w * .34, p.h * .34, p.w * .34); });
  const towers = [0.6, 2.2, 3.7, 5.3].map(a => ({ x: Math.cos(a) * 76, z: Math.sin(a) * 76, h: rnd(11, 16) }));
  mk(new THREE.CylinderGeometry(1.6, 2.2, 1, 8), 0x8d99ad, towers, (p, d) => { d.position.set(p.x, p.h / 2, p.z); d.rotation.set(0, 0, 0); d.scale.set(1, p.h, 1); });
  mk(new THREE.ConeGeometry(2.6, 4.5, 8), 0x4a5f8a, towers, (p, d) => { d.position.set(p.x, p.h + 2.2, p.z); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(5, 0), new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: .55, fog: true }));
  crystal.position.set(-62, 9, -72); crystal.rotation.z = .3; scene.add(crystal);
  const crystalGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x7fd8ff, transparent: true, opacity: .4, depthWrite: false, blending: THREE.AdditiveBlending }));
  crystalGlow.position.copy(crystal.position); crystalGlow.scale.setScalar(26); scene.add(crystalGlow);
  scene.userData.horizonCrystal = crystal;
}


if (DEBUG) window.__BOSS_DEBUG = {   // 개발용: ?debug 에서만
  spawnBoss: () => { spawnMon('skeleton_king', true); const m = bossRef; if (m) { m.obj.position.set(px + 7, m.obj.position.y, pz - 8); } return !!m; },
  flame: () => { spawnFlameCircle(px + 2.5, pz - 4, 2.4, 10, 1.6); return flameCircles.length; },
  frost: () => { spawnFrostZone(px, pz - 4.5, 3.6, 1); return frostZones.length; },
  dash: () => { advDash(); return dashT; },
  closeTalk: () => { mode = 'FIELD'; const d = document.getElementById('dialog'); if (d) d.style.display = 'none'; return mode; },
  finishRise: () => { if (bossRef) bossRef.rise = 1; eclipseK = 1; return eclipseK; },
  hurtBoss: f => { if (bossRef) { bossRef.hp = Math.max(1, bossRef.hpMax * f); } return bossRef ? bossRef.hp / bossRef.hpMax : null; },
  state: () => ({ eclipseK, eclipseTarget, flame: flameCircles.length, frost: frostZones.length, frostSlip, dashT, fov: camera ? camera.fov : null,
    boss: bossRef ? { hp: bossRef.hp, hpMax: bossRef.hpMax, rise: bossRef.rise, phase: bossRef.phase, enraged: !!bossRef.enraged, theme: !!bossRef.themeBoss } : null,
    hp: G ? G.hp : null, px, pz, running, mode, charge: advChg ? advChgLv : null, ghosts: dashGhosts.filter(o=>o.visible).length, horizon: !!(scene && scene.userData.horizon), fogFar: scene ? scene.fog.far : null })
};

function electricBurst(bx, bz, R, n) {   // 전기 아크가 사방으로 튀어요
  const cy = 1.9;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + rnd(-.25, .25), rr = R * rnd(.65, 1);
    bolt([new THREE.Vector3(bx, cy, bz), new THREE.Vector3(bx + Math.cos(a) * rr, rnd(.3, 1.1), bz + Math.sin(a) * rr)], 0x6fe0ff);
  }
  glowAt(bx, cy, bz, R * 1.5, 0xd8f8ff, .35);
}
function lampBlast(bx, bz) {   // 전등이 부서지면 전기가 크게 터지고, 주변 적과 건물이 맞아요
  const R = 2.6;
  electricBurst(bx, bz, R * 1.2, 12); electricBurst(bx, bz, R * .6, 6);
  hitFx(.5); hitStop(.07); sfx('boss');
  for (const k2 of Object.keys(G.b)) {
    const [x2, z2] = k2.split(',').map(Number);
    if (G.b[k2] && G.b[k2].t !== 'LAMP' && Math.hypot(x2 - bx, z2 - bz) <= R) hurtBuildingAt(k2, 4, null);
  }
  for (const m of mons.slice()) if (!m.dead && Math.hypot(m.obj.position.x - bx, m.obj.position.z - bz) <= R) hitEnemy(m, m.boss ? 30 : 9999, { kb: 1.4 });
  toast('⚡ 전등이 전기 폭발을 일으켰어요!');
}
function lampZap(k) {   // 공격이 전등에 닿으면 전기가 튀고, 전등이 찌그러지며 번쩍여요
  const [bx, bz] = k.split(',').map(Number);
  const mesh = bmesh[k];
  electricBurst(bx, bz, 1.6, 5); sfx('hit'); sfx('skill'); hitFx(.22); hitStop(.05); vib('hit');
  if (mesh) {
    tweenTo(1.3, 1, .3, v => { mesh.scale.set(v, 1 / v, v); }, 'back');
    tweenTo(.6, 1, .25, v => { if (mesh.userData.halo) mesh.userData.halo.scale.setScalar(2.2 * v); }, 'out');
  }
  glowAt(bx, 1.9, bz, 2.2, 0xffffff, .2);
  hurtBuildingAt(k, 2, null, true);
}
function hurtBuildingAt(k, dmg, m, zap) {
  const b = G.b[k]; if (!b) return;
  if (b.t === 'LAMP') dmg = zap ? 2 : 1;   // 전등은 적에게 10번, 플레이어 공격에는 5번 맞으면 부서져요
  else if (m && !zap) dmg *= 1 + .6 * weakDefense();   // 건물이 적으면 적이 더 쉽게 뚫고 들어와요
  b.hp -= dmg;
  const mesh = bmesh[k]; if (mesh) tweenTo(1.08, 1, .2, v => mesh.scale.set(v, 1 / v, v), 'out');
  const [bx, bz] = k.split(',').map(Number);
  puff(bx, bz, 4, 0xd9b98a);
  if (b.hp <= 0) {
    const g = b.g || 0, wasLamp = b.t === 'LAMP';
    removeBuildingMesh(k); delete G.b[k]; netSend('remove', { k });
    if (wasLamp) lampBlast(bx, bz);
    if (m) { m.carry = (m.carry || 0) + g; m.state = 'flee'; m.tk = null; toast('🏚 집이 무너졌어요! 도둑이 보석을 훔쳐 가요!'); }
    else { if (g) dropGems(bx, bz, g); toast('🏚 집이 무너졌어요! 보석이 떨어졌어요.'); }
    puff(bx, bz, 14, 0xc9a27a); hitFx(.35); persistRun();
  }
}
function spawnProj(kind, x, z, opts) {
  const base = SPR[kind] && SPR[kind].proj; if (!base) return;
  const tx = cloneTex(base);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthWrite: false }));
  sp.scale.set(.7, .7, 1); sp.position.set(x, kind === 'flying_eye' ? 2.1 : .9, z); scene.add(sp);
  projs.push({ sp, tx, n: tx.frames, tk: opts.tk || null, vx: opts.vx || 0, vz: opts.vz || 0, at: 0, toPlayer: !!opts.toPlayer, dmg: opts.dmg || 4, life: opts.life || 3 });
}
function updProjs(dt) {
  for (let i = projs.length - 1; i >= 0; i--) {
    const p = projs[i]; p.at += dt;
    const f = Math.floor(p.at * 12) % p.n; p.tx.offset.x = f / p.n; p.tx.repeat.x = 1 / p.n;
    if (p.toPlayer) {
      p.sp.position.x += p.vx * dt; p.sp.position.z += p.vz * dt;
      if (Math.hypot(p.sp.position.x - px, p.sp.position.z - pz) < .7) { hurtPlayer(p.dmg, { x: p.sp.position.x, z: p.sp.position.z }); scene.remove(p.sp); p.sp.material.dispose(); p.tx.dispose(); projs.splice(i, 1); continue; }
      if (p.at > p.life) { scene.remove(p.sp); p.sp.material.dispose(); p.tx.dispose(); projs.splice(i, 1); }
      continue;
    }
    const [tx, tz] = p.tk.split(',').map(Number);
    const dx = tx - p.sp.position.x, dz = tz - p.sp.position.z, dd = Math.hypot(dx, dz);
    if (dd < .5 || p.at > 3) { hurtBuildingAt(p.tk, 3, null); scene.remove(p.sp); p.sp.material.dispose(); p.tx.dispose(); projs.splice(i, 1); }
    else { p.sp.position.x += dx / dd * 6 * dt; p.sp.position.z += dz / dd * 6 * dt; }
  }
}
let advBarrierUntil = 0, advStunUntil = 0, advSpinV = 0, advSpinA = 0;
let advPhys = null, advBlock = null, advRecoilT = 0;   // 🥊 피격·막기·반동 물리 (전 모드 공통 규칙)
function advBlockPush(d, src) {   // 🛡️ 결계로 막으면 공격이 사라질 때까지 밀려나고 발이 땅을 긁어요
  const kp = Math.min(1.3, Math.max(.2, d / 14));
  let dx = src ? px - src.x : -Math.sin(rotY), dz = src ? pz - src.z : -Math.cos(rotY);
  const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
  advBlock = { t: 0, dur: .45 + .7 * kp, vx: dx * (3 + 6 * kp), vz: dz * (3 + 6 * kp), dx, dz, kp };
  advPhys = { tier: 1, t: 0, dur: advBlock.dur, dx, dz, down: 0, block: true };
}
function advRecoil(strength) {   // 🌊 강한 스킬 반동: 파동에 밀리고 옷·모자가 날려요
  if (strength < .55) return;
  const k = Math.min(1, (strength - .55) / .9);
  vx -= Math.sin(rotY) * (2.2 + 4.6 * k); vz -= Math.cos(rotY) * (2.2 + 4.6 * k);
  advRecoilT = .55 + .3 * k;
  advPhys = advPhys && advPhys.t < advPhys.dur ? advPhys : { tier: 1, t: 0, dur: .55, dx: -Math.sin(rotY), dz: -Math.cos(rotY), down: 0, recoil: true };
  if (calmLevel() !== 'quiet') { puff(px, pz, Math.round(4 + 6 * k), 0xe8dcc4); shockwave(px, pz, 1.6 + 1.8 * k); }
}
function hurtPlayer(d, src) {
  if (performance.now() < advBarrierUntil) { advBlockPush(d, src); popup(px, py + 1.9, pz, '🛡️ 막음!', '#9fe4ff'); glowAt(px, py + 1.2, pz, 3.4, 0x57b6ff, .35); return; }
  if (invul > 0 || !G || G.down) return;
  const dmg = Math.max(1, Math.round(d));
  G.hp = Math.max(0, G.hp - dmg);
  invul = .8; hitFx(.8); hitStop(.09); sfx('hurt'); vib('hurt'); screenFlash('rgba(255,50,50,1)', .45, .45);
  popup(px, py + 1.7, pz, '-' + dmg, '#ff5a5a');
  advStunUntil = performance.now() + 450 + Math.min(650, dmg * 45); advSpinV += (5 + dmg * 1.6) * (Math.random() < .5 ? -1 : 1);   // 🥴 경직+🌀 회전
  { const tier = dmg < 4 ? 0 : dmg < 9 ? 1 : 2;   // 🥊 약하면 움찔, 중간이면 미끄러짐, 세면 날아가 눕고 굴러 일어나요
    let dx = src ? px - src.x : -Math.sin(rotY), dz = src ? pz - src.z : -Math.cos(rotY);
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const kp = tier === 0 ? 2.4 : tier === 1 ? 5.5 + dmg * .5 : 8 + Math.min(11, dmg * 1.2);
    vx += dx * kp; vz += dz * kp;
    if (tier === 2 && !advFly) jv = Math.max(jv, 5.2); else if (tier === 1 && !advFly) jv = Math.max(jv, 1.4);
    advPhys = { tier, t: 0, dur: tier === 0 ? .32 : tier === 1 ? .75 : 1.5, dx, dz, down: 0 };
    if (tier >= 1 && calmLevel() !== 'quiet') puff(px, pz, tier === 2 ? 8 : 4, 0xe8dcc4);
  }
  if (player) tweenTo(.8, 1, .3, v => player.scale.setScalar(v), 'back');   // 몸이 찌그러졌다 돌아와요
  if (G.hp <= 0) { popup(px, py + 2.4, pz, '쓰러짐', '#ff5a5a'); playerDown(); }
}
// 체력이 0이 되면 보석(다이아)이 깨져요.
// 방에 살아 있는 친구가 있으면 쓰러진 채로 기다리다가 다음 스테이지를 클리어하면 절반 체력으로 살아나요.
// 혼자이거나 모두 쓰러지면 모험이 끝나요.
function friendsAlive() {
  if (!NET.ch) return 0;
  let n = 0; const st = NET.ch.presenceState();
  for (const k in st) { if (k === NET.me) continue; const e = (st[k] || [])[0]; if (e && !e.d) n++; }
  return n;
}
function playerDown() {
  if (G.down) return;
  const coop = friendsAlive() > 0;
  G.down = true; if (!coop) freeze = true; sfx('boss'); vib('boss'); screenFlash('rgba(255,80,80,1)', .6, .8);
  G.res.gems = 0; persistRun(); trackMe();
  if (coop) {
    modalOpen = false;
    const ov = document.createElement('div'); ov.id = 'downOv';
    ov.style.cssText = 'position:fixed;inset:0;z-index:90;background:rgba(10,8,20,.7);display:flex;align-items:center;justify-content:center;padding:20px;pointer-events:none';
    ov.innerHTML = '<div style="background:var(--paper);border:3px solid var(--line);border-radius:20px;padding:22px 26px;text-align:center;font-weight:900;color:#4a3320;max-width:320px"><div style="font-size:48px">💎💥</div><div style="font-size:20px;margin:6px 0">쓰러졌어요</div><div style="font-size:13px;font-weight:700">보석이 깨졌어요. 친구가 다음 스테이지를 클리어하면 다시 일어나요.</div></div>';
    document.body.appendChild(ov);
    return;
  }
  modalOpen = true;
  const ov = document.createElement('div'); ov.id = 'downOv';
  ov.style.cssText = 'position:fixed;inset:0;z-index:90;background:rgba(10,8,20,.8);display:flex;align-items:center;justify-content:center;padding:20px';
  ov.innerHTML = '<div style="background:var(--paper);border:3px solid var(--line);border-radius:20px;padding:22px 26px;text-align:center;font-weight:900;color:#4a3320;max-width:320px"><div style="font-size:48px">💎💥</div><div style="font-size:20px;margin:6px 0">보석이 깨졌어요</div><div style="font-size:13px;font-weight:700;margin-bottom:14px">캐릭터가 쓰러져서 모험이 끝났어요.</div></div>';
  const box = ov.firstChild;
  const home = document.createElement('button'); home.className = 'btn primary'; home.textContent = '🏠 홈으로';
  home.onclick = () => { ov.remove(); G.down = false; freeze = false; modalOpen = false; goHome(); };
  box.append(home); document.body.appendChild(ov);
}
/* ================= 친구 방 (Supabase Realtime) ================= */
const SB_URL = 'https://jozajkvlihkzdngstwgl.supabase.co';
const SB_KEY = 'sb_publishable_Vs4P0TfjQ9qCvSYUs-tmaA_CKRVis_D';
const ROOM_RE = /^\d{6}$/;
const NET = { sb: null, ch: null, code: null, me: null, remotes: {}, sendT: 0, started: false, greeted: false, waitList: {}, wantAdmit: false, joinT: null, ready: false, mirrors: {}, monSeq: 0, monT: 0 };
// 친구 화면: 방장이 계산한 적을 그대로 그려요 (적 AI·생성·피해는 방장 쪽에서만 계산해요)
function guestMode() { return !!(NET.ch && !NET.host); }
// 친구 쪽 공격은 mons 목록을 훑으니, 행동 중에만 친구 화면의 적(거울)을 잠깐 목록에 넣어요
function mirrorsIn() {
  const arr = Object.values(NET.mirrors).filter(m => m && !mons.includes(m));
  arr.forEach(m => mons.push(m));
  return arr;
}
function mirrorsOut(arr) { (arr || []).forEach(m => { const i = mons.indexOf(m); if (i >= 0) mons.splice(i, 1); }); }
function withMirrors(fn) {
  if (!guestMode()) return fn();
  const arr = mirrorsIn();
  try { return fn(); }
  finally { mirrorsOut(arr); }
}
function applyMirrors(list) {
  const seen = {};
  for (const [id, x, z, hp, hpMax, kind, boss, giant] of (list || [])) {
    seen[id] = 1;
    let m = NET.mirrors[id];
    if (!m) {
      m = makeMon(kind, x, z, { boss: !!boss }); if (!m) continue;
      m.nid = id; m.mirror = true;
      if (giant) { m.obj.scale.multiplyScalar(1.9); m.shadow.scale.multiplyScalar(1.9); }
      NET.mirrors[id] = m;
    }
    m.obj.position.x = x; m.obj.position.z = z; m.shadow.position.x = x; m.shadow.position.z = z;
    m.hp = hp; m.hpMax = hpMax;
  }
  for (const id in NET.mirrors) if (!seen[id]) { removeMon(NET.mirrors[id]); delete NET.mirrors[id]; }
}
function nearestMirror(range) {
  let best = null, bd = range;
  for (const id in NET.mirrors) {
    const m = NET.mirrors[id]; if (!m || !m.obj) continue;
    const d = Math.hypot(m.obj.position.x - px, m.obj.position.z - pz);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}
function sendMons() {
  const list = [];
  for (const m of mons) {
    if (m.dead || !m.obj) continue;
    if (!m.nid) m.nid = (NET.me || 'h') + '-' + (++NET.monSeq);
    list.push([m.nid, +m.obj.position.x.toFixed(2), +m.obj.position.z.toFixed(2), Math.max(0, Math.round(m.hp)), m.hpMax || 1, m.kind, m.boss ? 1 : 0, m.giant ? 1 : 0]);
  }
  netSend('mons', { l: list });
}
const NET_MAX = 4; // 한 방의 최대 인원 (나 포함)
let netPending = ((location.hash.match(/room=(\d{6})/) || [])[1]) || null;
function netClient() {
  if (!NET.sb && window.supabase) NET.sb = window.supabase.createClient(SB_URL, SB_KEY, { realtime: { params: { eventsPerSecond: 20 } } });
  return NET.sb;
}
function nickOf() { return (profile.nick || '').trim().slice(0, 10); }
function needId() {
  if (nickOf()) return false;
  toast('먼저 로그인 아이디를 입력해 주세요'); const n = $('nick'); if (n) { n.focus(); n.classList.add('need'); setTimeout(() => n.classList.remove('need'), 1500); }
  return true;
}
function netId() { if (!NET.me) NET.me = 'p' + Math.random().toString(36).slice(2, 10); return NET.me; }
function netCreateRoom(code) {
  const sb = netClient(); if (!sb) return Promise.resolve(false);
  return sb.from('farm_rooms').upsert({ code, host_nick: (profile.nick || '촌장').slice(0, 10) }, { onConflict: 'code', ignoreDuplicates: true })
    .then(r => !r.error, () => false);
}
function makeRemote(id, p) {
  const g = new THREE.Group();
  const model = new THREE.Group();
  const body = (creatureProto && THREE.SkeletonUtils) ? THREE.SkeletonUtils.clone(creatureProto) : fallbackChar();
  model.add(body); model.add(gear(p.k || 'mage'));
  if (p.k === 'archer' && antlersProto) { const an = antlersProto.clone(); an.position.set(0, 1.3, 0); model.add(an); }
  g.add(model);
  tintObj(model, PAL_COL[(p.c | 0) % PAL_COL.length]);   // 같은 캐릭터, 색만 다르게
  paintHat(model, PAL_COL[(p.c | 0) % PAL_COL.length]);   // 모자 색으로 구별
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
  const cx = cv.getContext('2d'); cx.fillStyle = '#' + PAL_COL[(p.c | 0) % PAL_COL.length].toString(16).padStart(6, '0'); cx.fillRect(0, 0, 256, 64);   // 이름표 색 = 친구 색
  cx.fillStyle = '#2b1d12'; cx.font = 'bold 30px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
  cx.fillText((p.n || '친구').slice(0, 10), 128, 34);
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false }));
  label.scale.set(1.8, .45, 1); label.position.y = 2.0;
  g.add(label);
  g.position.set(p.x, 0, p.z); world.add(g);
  return { g, tx: p.x, tz: p.z, rot: p.r || 0, seen: performance.now() };
}
function paintHat(root, hex) {   // 친구와 구별하려고 모자·투구 색을 바꿔요
  root.traverse(o => {
    if (!o.isMesh || !o.userData.hat || !o.material || !o.material.color) return;
    if (!o.userData.ownMat) { o.material = o.material.clone(); o.userData.ownMat = true; }
    o.material.color.set(hex);
  });
}
function tintObj(root, hex) {   // 캐릭터 몸 색을 입혀요 (복제된 재질만 건드려요)
  const pal = new THREE.Color(hex), k = new THREE.Color(1, 1, 1).lerp(pal, .8);
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    if (!TINT_BASE.has(o)) {
      const src = Array.isArray(o.material) ? o.material : [o.material];
      TINT_BASE.set(o, src.map(m => (m.color ? m.color.clone() : null)));
      o.material = Array.isArray(o.material) ? src.map(m => m.clone()) : src[0].clone();
    }
    const base = TINT_BASE.get(o), cur = Array.isArray(o.material) ? o.material : [o.material];
    cur.forEach((m, i) => { if (m.color && base[i]) m.color.copy(base[i]).multiply(k); });
  });
}

function updFriendChip() {
  const el = $('friendChip'); if (!el) return;
  el.style.display = NET.ch ? '' : 'none';
  const n = NET.ch ? Math.min(NET_MAX, Object.keys(NET.ch.presenceState()).length) : 0;
  el.textContent = '👥 ' + n + '/' + NET_MAX; el.title = NET.code || '';
  const cb = $('chatBox'); if (cb) cb.style.display = NET.ch ? 'flex' : 'none';
}
// 입장 순서(at)로 정렬해 앞의 NET_MAX명만 남기고, 늦게 들어온 사람은 나간다.
// 모든 클라이언트가 같은 presence 상태를 보므로 같은 결론에 도달한다.
function netCheckCapacity(ch) {
  if (NET.ch !== ch) return;
  const st = ch.presenceState(); const list = [];
  for (const key in st) for (const m of st[key]) list.push({ key, at: m.at || 0 });
  list.sort((a, b) => (a.at - b.at) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const idx = list.findIndex(e => e.key === NET.me);
  if (idx < 0) return; // 아직 내 track이 반영되기 전
  if (idx >= NET_MAX) { toast('방이 가득 찼어요. 최대 ' + NET_MAX + '명까지 함께할 수 있어요.'); netLeave(); return; }
  if (!NET.greeted) { NET.greeted = true; netSend('hello', {}); if (NET.wantAdmit) netSend('join', { n: nickOf() || '모험가' }); else toast('👥 방 ' + NET.code + ' 에 연결됐어요!'); }
  updFriendChip(); renderLobby();
}
function netLeave() {
  const sb = netClient();
  if (NET.ch) { if (sb) sb.removeChannel(NET.ch); NET.ch = null; }
  for (const id in NET.remotes) world.remove(NET.remotes[id].g);
  NET.remotes = {}; NET.code = null; NET.greeted = false; NET.host = false; NET.ready = false;
  for (const id in NET.mirrors) removeMon(NET.mirrors[id]); NET.mirrors = {};
  closeLobby();
  updFriendChip();
}
function netConnect(code) {
  const sb = netClient(); if (!sb) { toast('온라인 연결을 준비할 수 없어요.'); return; }
  if (NET.code === code && NET.ch) return;
  if (NET.ch) { sb.removeChannel(NET.ch); NET.ch = null; }
  for (const id in NET.remotes) world.remove(NET.remotes[id].g);
  NET.remotes = {};
  NET.code = code; NET.greeted = false; netId();
  const ch = sb.channel('room:' + code, { config: { broadcast: { self: false }, presence: { key: NET.me } } });
  ch.on('broadcast', { event: 'pos' }, ({ payload }) => {
    if (!payload || payload.id === NET.me) return;
    let r = NET.remotes[payload.id];
    if (!r) { r = NET.remotes[payload.id] = makeRemote(payload.id, payload); updFriendChip(); }
    r.tx = payload.x; r.tz = payload.z; r.rot = payload.r; r.seen = performance.now();
  });
  ch.on('broadcast', { event: 'b' }, ({ payload }) => netRecv(payload));
  ch.on('broadcast', { event: 'chat' }, ({ payload }) => { if (payload && payload.t) addChat(String(payload.n || '친구').slice(0, 10), String(payload.t).slice(0, 40), false); });
  ch.on('presence', { event: 'sync' }, () => { netCheckCapacity(ch); renderLobby(); updFriendChip(); });
  ch.subscribe(status => {
    if (status === 'SUBSCRIBED') { NET.at = Date.now(); ch.track(presenceMeta()); }
    const n = $('lobbyNote');
    if (status === 'SUBSCRIBED' && n) n.textContent = '방에 연결됐어요! 방장이 시작하면 함께 들어가요.';
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { if (n) n.textContent = '방 연결이 끊겼어요 (' + status + '). 네트워크를 확인하고 다시 참가해 주세요.'; toast('방 연결에 실패했어요. 네트워크를 확인해 주세요.'); }
  });
  NET.ch = ch; updFriendChip();
}
async function netStartUp() {
  const code = netPending || (G && G.room);
  if (!code || !ROOM_RE.test(code)) return;
  if (netPending) {
    const sb = netClient(); if (!sb) { toast('온라인 연결을 준비할 수 없어요.'); return; }
    const r = await sb.from('farm_rooms').select('code').eq('code', code).maybeSingle();
    if (r.error || !r.data) { toast('이 초대 방은 없거나 만료됐어요.'); return; }
  }
  netConnect(code);
}
function enterWaiting() {
  // 초대 링크로 들어온 친구: 대기실에서 방장이 시작을 누를 때까지 기다려요 (진행 중인 모험이면 방장이 들여보내 줘요)
  NET.wantAdmit = true; NET.host = false; LOBBY.open = true; LOBBY.seenHost = false;
  showLobby();
  const sb = netClient(); if (!sb) { toast('온라인 연결을 준비할 수 없어요.'); closeLobby(); return; }
  const say = m => { const n = $('lobbyNote'); if (n) n.textContent = m; };
  say('방을 찾는 중이에요…');
  sb.from('farm_rooms').select('code').eq('code', netPending).maybeSingle().then(r => {
    if (r.error) { say('서버 연결 오류: ' + (r.error.message || r.error.code || '알 수 없음') + ' · 다시 참가해 주세요.'); toast('서버에 연결하지 못했어요.'); return; }
    if (!r.data) { say('이 코드의 방을 찾지 못했어요. 코드를 다시 확인해 주세요.'); toast('이 초대 방은 없거나 만료됐어요.'); return; }
    say('방에 연결하는 중이에요…');
    netConnect(netPending);
    NET.joinT = setInterval(() => { if (NET.wantAdmit && NET.ch) netSend('join', { n: nickOf() || '모험가' }); }, 2500);
  });
}
// 채팅: 짧은 문장과 빠른 말풍선만 보내요. 음성은 말을 글자로 바꿔서 보내요
let chatLastT = -1e9, voiceRec = null;
function addChat(n, t, mine) {
  const log = $('chatLog'); if (!log) return;
  const d = document.createElement('div');
  const who = document.createElement('b'); who.textContent = (mine ? '나' : n) + ': '; who.style.color = mine ? '#1f6b3a' : '#8a4b00';
  d.append(who, document.createTextNode(t)); log.appendChild(d);
  while (log.children.length > 8) log.removeChild(log.firstChild);
}
function sendChat(text) {
  text = String(text || '').trim().slice(0, 40);
  if (!text || !NET.ch) return;
  const now = performance.now();
  if (now - chatLastT < 800) { toast('조금 천천히 보내 주세요.'); return; }
  chatLastT = now;
  NET.ch.send({ type: 'broadcast', event: 'chat', payload: { n: nickOf() || '모험가', t: text } });
  addChat('', text, true);
}
function netSend(ev, payload) {
  if (!NET.ch) return;
  NET.ch.send({ type: 'broadcast', event: 'b', payload: Object.assign({ ev, from: NET.me }, payload || {}) });
}
function canAdmitNow() { return !!G; } // 진행 중인 게임에도 초대 코드·링크로 바로 들어올 수 있어요
function updWaitChip() {
  const ids = Object.keys(NET.waitList), el = $('waitChip'); if (!el) return;
  el.style.display = ids.length ? '' : 'none'; el.textContent = '⏳ ' + ids.length + ' 입장';
}
function admitMe() {
  closeLobby();
  if (!running) { startGame(!!loadRun()); trackMe(); }
  setTimeout(() => netSend('hello', {}), 400);   // 방장 마을의 건물 목록을 다시 받아요
  toast('🌿 방장이 들여보내 줬어요! 함께 시작해요');
}
function netRecv(p) {
  if (!p || p.from === NET.me) return;
  if (typeof p.ev === 'string' && p.ev.slice(0, 2) === 'mb') { if (window.MagBattle && window.MagBattle.onNet) window.MagBattle.onNet(p); return; }   // 🔮 마법 배틀 초대·수락
  if (p.ev === 'admit') { if (p.to === NET.me) admitMe(); return; }
  if (p.ev === 'fx') { showRemoteFx(p); return; }
  if (p.ev === 'join') {
    if (!G || !running) return;
    if (canAdmitNow()) netSend('admit', { to: p.from });
    else { NET.waitList[p.from] = (p.n || '친구').slice(0, 10); updWaitChip(); toast('⏳ ' + (p.n || '친구') + '님이 대기 명단에 올라갔어요'); }
    return;
  }
  if (p.ev === 'cd') { if (LOBBY.open && !LOBBY.cd) startCountdown(p.ms || 5000, NET.host ? beginCoopRun : beginCoopJoin); return; }
  if (p.ev === 'duel') { duelNet(p); return; }   // 아파트 대결 신청·던지기
  if (p.ev === 'hsinv') { hsInvitePrompt(p); return; }   // 숨바꼭질 초대
  if (p.ev === 'mons') { if (!NET.host && G) applyMirrors(p.l); return; }
  if (p.ev === 'hit') { if (NET.host && G) { const t = mons.find(m => m.nid === p.id); if (t && !t.dead) hitEnemy(t, +p.d || 1, { kb: .6 }); } return; }
  if (!G) return;
  if (p.ev === 'build') {
    if (G.b[p.k]) return;
    G.b[p.k] = { t: p.t, hp: p.hp, g: 0, lv: 1 }; addBuildingMesh(p.k, G.b[p.k]);
  } else if (p.ev === 'remove') {
    if (!G.b[p.k]) return;
    removeBuildingMesh(p.k); delete G.b[p.k];
  } else if (p.ev === 'hello') {
    netSend('snap', { day: G.day, list: Object.keys(G.b).map(k => [k, G.b[k].t, G.b[k].hp, G.b[k].lv || 1]) });
  } else if (p.ev === 'snap') {
    // 친구는 방장의 마을을 그대로 받아요 (같은 맵·같은 건물). 방장은 자기 마을을 유지해요.
    if (NET.host || !G) return;
    for (const k in G.b) { if (bmesh[k]) { world.remove(bmesh[k]); delete bmesh[k]; } }
    G.b = {};
    for (const [k, t, hp, lv] of (p.list || [])) { G.b[k] = { t, hp, g: 0, lv: lv || 1 }; addBuildingMesh(k, G.b[k]); }
    if (p.day) G.day = p.day;
  }
}
function netUpdate(dt) {
  if (!NET.started && running) { NET.started = true; netStartUp(); }
  const now = performance.now();
  if (NET.ch && running && NET.host) {
    NET.monT -= dt;
    if (NET.monT <= 0) { NET.monT = .25; sendMons(); }
  }
  if (NET.ch && running) {
    NET.sendT -= dt;
    if (NET.sendT <= 0) {
      NET.sendT = .1;
      NET.ch.send({ type: 'broadcast', event: 'pos', payload: { id: netId(), x: +px.toFixed(2), z: +pz.toFixed(2), r: +rotY.toFixed(2), c: profile.color | 0, k: G.cls, n: (profile.nick || '모험가').slice(0, 10) } });
    }
  }
  for (const id in NET.remotes) {
    const r = NET.remotes[id];
    if (now - r.seen > 6000) { world.remove(r.g); delete NET.remotes[id]; updFriendChip(); continue; }
    const k = 1 - Math.exp(-dt * 10);
    r.g.position.x += (r.tx - r.g.position.x) * k; r.g.position.z += (r.tz - r.g.position.z) * k; r.g.rotation.y = r.rot;
  }
}

/* ================= 길찾기 · 벽 ================= */
let FN = 2 * LIM + 1, DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BLOCKING = { HOUSE: 1, TOWER: 1, APT: 1, MINE: 1, WALL: 1, WEAVE: 1 };
let flowD = new Float32Array(FN * FN), flowT = 0;
const inGrid = (x, z) => x >= -LIM && x <= LIM && z >= -LIM && z <= LIM;
function computeFlow() {
  flowD.fill(1e9);
  const heap = [];
  const hpush = (d, i) => { heap.push([d, i]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const hpop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let s = i; if (l < heap.length && heap[l][0] < heap[s][0]) s = l; if (r < heap.length && heap[r][0] < heap[s][0]) s = r; if (s === i) break; [heap[s], heap[i]] = [heap[i], heap[s]]; i = s; } }
    return top;
  };
  let any = false;
  // 좀비의 목표는 중앙 보석(0,0). 집·벽은 길을 막는 장애물이 됩니다.
  { const i = (0 + LIM) * FN + (0 + LIM); flowD[i] = 0; hpush(0, i); any = true; }
  if (!any) { const x = clamp(Math.round(px), -LIM, LIM), z = clamp(Math.round(pz), -LIM, LIM); const i = (z + LIM) * FN + (x + LIM); flowD[i] = 0; hpush(0, i); }
  while (heap.length) {
    const [d, i] = hpop(); if (d > flowD[i]) continue;
    const cx = i % FN - LIM, cz = Math.floor(i / FN) - LIM;
    for (const [dx, dz] of DIRS4) {
      const nx = cx + dx, nz = cz + dz; if (!inGrid(nx, nz)) continue;
      const b = G.b[nx + ',' + nz];
      const nd = d + 1 + (b && BLOCKING[b.t] ? 12 : 0);
      const ni = (nz + LIM) * FN + (nx + LIM);
      if (nd < flowD[ni]) { flowD[ni] = nd; hpush(nd, ni); }
    }
  }
}
function flowStep(x, z) {
  const cx = Math.round(x), cz = Math.round(z); if (!inGrid(cx, cz)) return null;
  let best = flowD[(cz + LIM) * FN + (cx + LIM)], bx = cx, bz = cz;
  for (const [dx, dz] of DIRS4) {
    const nx = cx + dx, nz = cz + dz; if (!inGrid(nx, nz)) continue;
    const v = flowD[(nz + LIM) * FN + (nx + LIM)]; if (v < best) { best = v; bx = nx; bz = nz; }
  }
  return (bx === cx && bz === cz) ? null : { x: bx, z: bz };
}
// 바닥 높이: 아파트 지붕(이미 위에 있을 때만) 또는 계단 위, 아니면 0
function groundAt(x, z) {
  let h = 0;
  if (!G || !G.b) return 0;
  for (const k in G.b) {
    const b = G.b[k]; if (b.t !== 'APT') continue;
    const [ax, az] = k.split(',').map(Number), H = aptH(b.lv || 1);
    const dx = x - ax, dz = z - az;
    if (Math.abs(dx) <= 1.4 && Math.abs(dz) <= 1.4) { if (py > H * .5) h = Math.max(h, H + .3); }   // 지붕 윗면
    else if (dx >= 1.5 && dx < 5.5 && Math.abs(dz) <= .7) { const st = Math.min(5, Math.floor((dx - 1.5) / (4 / 6))); h = Math.max(h, H * (1 - st / 6)); }
  }
  return h;
}
// 지상에서 플레이어(반경 .35)가 막힌 건물 칸과 겹치는지 검사. 지붕 위(py>=1)는 통과
function blockedAt(x, z) {
  if (py >= 1 || !G || !G.b) return false;
  for (const ox of [-.35, .35]) for (const oz of [-.35, .35]) {
    const b = G.b[Math.round(x + ox) + ',' + Math.round(z + oz)];
    if (b && BLOCKING[b.t]) return true;
  }
  return false;
}
function updMon(m, dt) {
  const o = m.obj;
  if (!isFinite(o.position.x) || !isFinite(o.position.z)) { removeMon(m); return; }
  m.flash = Math.max(0, m.flash - dt);
  if (m.slow > 0) m.slow -= dt;
  const tn = m.d.tint || [1.14, 1.08, 1.08]; if (o.material) o.material.color.setRGB(tn[0], tn[1] * (1 - m.flash * 2.2), tn[2] * (1 - m.flash * 2.2));
  // 넉백 감쇠
  if (Math.abs(m.kx) + Math.abs(m.kz) > .001) { o.position.x += m.kx * dt * 4; o.position.z += m.kz * dt * 4; m.kx *= Math.pow(.02, dt); m.kz *= Math.pow(.02, dt); }
  if (o.center) o.center.set(.5, 0); o.position.y = (m.fly ? m.fly : .09) - (m.padY || 0); m.shadow.position.set(o.position.x, .02, o.position.z);   // 발이 땅에 붙도록 기준점을 아래로   // 날개 있는 몬스터만 떠 있어요
  if (m.spinV) { m.spinA = (m.spinA || 0) + m.spinV * dt; m.spinV *= Math.pow(.04, dt); if (Math.abs(m.spinV) < .4) { m.spinV = 0; m.spinA = 0; } if (o.material && 'rotation' in o.material) o.material.rotation = m.spinA; }
  if (m.parts) { m.parts.position.set(o.position.x, o.position.y, o.position.z); m.parts.rotation.y = Math.atan2(px - o.position.x, pz - o.position.z) + (m.spinA || 0); if (m.parts.userData.sun) m.parts.userData.sun.rotation.z = gameT * .35; if (m.parts.userData.orb) m.parts.userData.orb.position.y = (m.baseScale || 2) * .72 + Math.sin(gameT * 2.4 + m.ph) * .08; m.parts.visible = !m.dead; }
  if (m.lineHit > 0) { m.lineHit = Math.max(0, m.lineHit - dt * 3.2); if (o.material && o.material.rotation !== undefined) o.material.rotation = Math.sin(gameT * 46 + m.ph) * .09 * m.lineHit; o.rotation.z = Math.sin(gameT * 40 + m.ph) * .05 * m.lineHit; }   // ✏️ 선 흔들림
  if (m.phys && !m.dead) { const ph = m.phys; ph.t += dt;
    if (ph.tier >= 1 && Math.random() < dt * (calmLevel() === 'quiet' ? 6 : 15)) puff(o.position.x - ph.dx * .5, o.position.z - ph.dz * .5, 1, 0xe0d2b4);
    if (ph.tier === 2 && !ph.down && ph.t > .38) { ph.down = .0001; ph.t = 0; m.hitLock = Math.max(m.hitLock || 0, .8); }
    if (ph.down) { ph.down += dt; const k = Math.min(1, ph.down / .95), lie = Math.sin(Math.min(1, k * 1.25) * Math.PI * .5) * (k > .62 ? Math.max(0, 1 - (k - .62) / .38) : 1);
      o.rotation.z = lie * 1.25 + Math.sin(k * Math.PI * 2) * .3 * lie; if (m.parts) m.parts.rotation.x = -lie * 1.15;
      if (ph.down >= .95) { m.phys = null; o.rotation.z = 0; if (m.parts) m.parts.rotation.x = 0; } }
    else { const k = Math.sin(Math.min(1, ph.t / ph.dur) * Math.PI); o.rotation.z = (o.rotation.z || 0) + k * (ph.tier === 0 ? .14 : .34) * (ph.dx >= 0 ? 1 : -1);
      if (m.parts) m.parts.rotation.x = -k * (ph.tier === 0 ? .18 : .45);
      if (ph.t >= ph.dur) { m.phys = null; if (m.parts) m.parts.rotation.x = 0; } }
  }
  if (m.aura) { m.aura.position.set(o.position.x, .045, o.position.z); const pulse = 1 + Math.sin(gameT * (m.windup > 0 ? 18 : 5) + m.ph) * (m.windup > 0 ? .16 : .05); m.aura.scale.setScalar((m.baseScale || 3) * .62 * pulse); m.aura.material.opacity = m.dead ? 0 : (m.windup > 0 ? .9 : (m.elite || m.boss ? .68 : .3)); if (m.aura.userData.hatch) { m.aura.userData.hatch.position.set(o.position.x, .03, o.position.z); m.aura.userData.hatch.visible = !m.dead; } }
  if (m.parts && m.parts.userData.flameRing) m.parts.userData.flameRing.rotation.z = gameT * 1.4;
  if (m.rise !== undefined && m.rise < 1 && !m.dead) {   // 🌑 땅에서 솟아오르는 등장 (이 동안 공격 안 함)
    m.rise = Math.min(1, m.rise + dt / 2.2);
    const off = (1 - easeOut(m.rise)) * (m.baseScale || 4) * 1.02;
    o.position.y -= off; if (m.parts) m.parts.position.y -= off;
    if (Math.random() < dt * 24) puff(o.position.x + rnd(-1.7, 1.7), o.position.z + rnd(-1.7, 1.7), 2, Math.random() < .4 ? 0xff8a3d : 0x8a7358);
    if (m.rise >= 1) { hitFx(.45); shockwave(o.position.x, o.position.z, 3.6); puff(o.position.x, o.position.z, 16, 0xffa03d); }
    stepAnim(m, dt); return;
  }
  applyMonSquash(m, dt);
  if (m.dead) { stepAnim(m, dt); if (m.done) removeMon(m); return; }
  const x = o.position.x, z = o.position.z;
  m.ph += dt;
  if (m.state === 'flee') {
    const dd = Math.hypot(x, z) || 1, sp = 2.8 * dt;
    o.position.x += x / dd * sp; o.position.z += z / dd * sp;
    m.face = x >= 0 ? 1 : -1; setAnim(m, 'move', true); stepAnim(m, dt);
    if (dd > SPAWN_R + 1) {
      if (m.carry > 0) { G.lostGems = (G.lostGems || 0) + m.carry; toast(`도둑이 보석 ${m.carry}개를 가지고 도망쳤어요!`); }
      removeMon(m);
    }
    return;
  }
  m.hitLock = Math.max(0, m.hitLock - dt);
  m.touchCd = Math.max(0, m.touchCd - dt);
  if (m.hitLock > 0) { stepAnim(m, dt); return; }
  if (!m.tk || !G.b[m.tk]) m.tk = pickTarget(x, z);
  let tx = px, tz = pz;
  if (m.tk) { [tx, tz] = m.tk.split(',').map(Number); }
  let dx = tx - x, dz = tz - z, dd = Math.hypot(dx, dz);
  const tdist = dd;   // 실제 목표(집·플레이어)까지의 거리. 아래에서 dd는 길 찾기용 '다음 칸까지 거리'로 바뀌어요
  // 벽·건물은 길을 막아요. 날개 달린 적은 넘어오고, 플레이어 근처에서는 직진
  let blockK = null, nxt = null;
  if (!m.fly && Math.hypot(px - x, pz - z) > 3.5) {
    nxt = flowStep(x, z);
    if (nxt) {
      const k2 = nxt.x + ',' + nxt.z; const bb = G.b[k2];
      if (bb && BLOCKING[bb.t]) blockK = k2;
      dx = nxt.x - x; dz = nxt.z - z; dd = Math.hypot(dx, dz);
    }
  }
  if (Math.abs(dx) > .05) m.face = dx >= 0 ? 1 : -1;
  // 플레이어 접촉 피해
  const pd = Math.hypot(px - x, pz - z);
  if (pd < (m.boss ? 1.8 : 1.1) && m.touchCd <= 0 && (py < 2 || m.d.rng > 0)) { hurtPlayer(m.d.dmg * .8 * (m.boss ? 1.5 : 1), { x: m.obj.position.x, z: m.obj.position.z }); m.touchCd = .6; }
  // 적 고유 행동: 예고(붉은 고리·웅크림) 뒤 대시/돌진/순간이동/숨결을 써요.
  m.abilityCd = Math.max(0, (m.abilityCd || 3) - dt); m.windup = Math.max(0, (m.windup || 0) - dt);
  if (!m.boss && m.abilityCd <= 0 && pd > 2.4 && pd < 9 && m.hitLock <= 0) {
    const kind = m.kind;
    if (kind === 'goblin' || kind === 'wolf' || kind === 'sky_bat') {
      m.windup = .42; m.abilityCd = rnd(3.2, 4.8); glowAt(x, .8, z, 2.2, 0xff5a5a, .42); vib('warn');
      const dxp = px - x, dzp = pz - z, dl = Math.hypot(dxp, dzp) || 1;
      tweenTo(0, 1, .001, () => {}, 'out', .42, () => { if (!m.dead) { m.kx += dxp / dl * (kind === 'wolf' ? 2.6 : 2.1); m.kz += dzp / dl * (kind === 'wolf' ? 2.6 : 2.1); setAnim(m, 'atk', false); puff(o.position.x, o.position.z, 5, 0xffd0a0); } });
    } else if (kind === 'flying_eye') {
      m.windup = .35; m.abilityCd = rnd(3.6, 5.2); glowAt(x, 1.4, z, 2.4, 0xff8fb0, .4);
      tweenTo(0, 1, .001, () => {}, 'out', .35, () => { if (!m.dead) { const a = Math.atan2(px - x, pz - z) + rnd(-1.2, 1.2); o.position.x = clamp(px + Math.sin(a) * 3.4, -LIM, LIM); o.position.z = clamp(pz + Math.cos(a) * 3.4, -LIM, LIM); puff(o.position.x, o.position.z, 7, 0xffc0d8); } });
    } else if (kind === 'dragon') {
      m.windup = .65; m.abilityCd = rnd(4.2, 5.6); glowAt(x, 1.6, z, 3.6, 0xff6a2a, .65); vib('warn');
      tweenTo(0, 1, .001, () => {}, 'out', .65, () => { if (!m.dead) { igniteAt(px, pz); glowAt(px, 1, pz, 4, 0xff7a2a, .5); if (Math.hypot(px - o.position.x, pz - o.position.z) < 8) hurtPlayer(9, { x: o.position.x, z: o.position.z }); } });
    } else m.abilityCd = 1.2;
  }
  m.cd -= dt;
  const inRange = m.d.rng > 0 ? tdist < m.d.rng : tdist < (m.boss ? 1.8 : 1.25);   // 목표에 실제로 가까울 때만 공격 (멀리서 집을 부수던 버그 수정)
  if (m.boss) {
    // 보스 링 공격: 사방으로 탄 발사
    m.ringCd -= dt;
    if (m.ringCd <= 0) {
      m.ringCd = m.themeBoss ? (m.phase >= 3 ? 1.9 : m.phase === 2 ? 2.2 : 2.6) : 2.6; setAnim(m, 'atk', false); glowAt(x, 1.2, z, 2.4, 0xff8fb0, .4);
      const n = 8, off = rnd(0, 6.28);
      for (let i = 0; i < n; i++) { const a = off + i / n * Math.PI * 2; spawnProj(m.kind === 'mushroom_queen' ? 'mushroom' : 'skeleton', x, z, { toPlayer: true, vx: Math.cos(a) * 4.2, vz: Math.sin(a) * 4.2, dmg: 6, life: 3.2 }); }
      hitFx(.2);
    }
    bossFirePattern(m, dt);
  }
  if ((inRange || blockK) && m.cd < .45 && m.cd > 0) m.windup = Math.max(m.windup || 0, .2);
  const wallHit = !!blockK && Math.hypot(nxt.x - x, nxt.z - z) < 1.15;
  if (wallHit && !inRange) {
    if (m.cd <= 0) { m.cd = 1.1; setAnim(m, 'atk', false); const bb = G.b[blockK]; hurtBuildingAt(blockK, m.boss ? 10 : 6, bb && bb.t === 'HOUSE' ? m : null); }
    if (m.cur === 'atk' && m.done) setAnim(m, 'move', true);
    stepAnim(m, dt);
  } else if (inRange && m.tk) {
    if (m.cd <= 0) {
      m.cd = m.d.rng > 0 ? (m.d.cool || 1.9) : 1.1;
      setAnim(m, 'atk', false);
      if (m.d.rng > 0) spawnProj(m.kind, x, z, { tk: m.tk, dmg: m.d.dmg });
      else if (!m.boss || tdist < 2.2) hurtBuildingAt(m.tk, m.boss ? 10 : 6, m);
    }
    if (m.cur === 'atk' && m.done) setAnim(m, 'move', true);
    stepAnim(m, dt);
  } else {
    const sp = m.d.spd * dt * (1 + (G.day - 1) * .02) * (weather === 'rain' ? .85 : 1) * (m.slow > 0 ? .5 : 1) * (sniper ? .4 : 1) * (m.giant ? .6 : 1) * (m.enraged ? 1.35 : 1);
    if (dd > 0) { o.position.x += dx / dd * sp; o.position.z += dz / dd * sp; }
    setAnim(m, 'move', true); stepAnim(m, dt);
  }
  if (m.fly) o.position.y = m.fly + Math.sin(m.ph * 4) * .12 - (m.padY || 0); else o.position.y = .09 - (m.padY || 0);   // 걷는 몬스터는 땅 위
  if (!Number.isFinite(o.position.y)) o.position.y = .09;   // 오류 방지
}
function deathBurst(x, y, z, col) {   // 적이 터지듯이 조각으로 흩어져요
  glowAt(x, y + .6, z, m0Size(col), col, .3); puff(x, z, 8, col);
  for (let i = 0; i < 12; i++) {
    const sh = new THREE.Mesh(new THREE.BoxGeometry(.14, .14, .14), new THREE.MeshBasicMaterial({ color: i % 3 ? col : 0xffffff, transparent: true, depthWrite: false }));
    sh.position.set(x, y + .8, z); scene.add(sh);
    const a = rnd(0, Math.PI * 2), out = rnd(1.2, 2.8), up = rnd(1.5, 3.2), spin = rnd(4, 9);
    tweenTo(0, 1, .55, v => { sh.position.set(x + Math.cos(a) * out * v, y + .8 + up * v - 3.2 * v * v, z + Math.sin(a) * out * v); sh.rotation.x += spin * .02; sh.rotation.y += spin * .02; sh.material.opacity = 1 - v * v; sh.scale.setScalar(1 - v * .6); }, 'out', i * .01, () => { scene.remove(sh); sh.geometry.dispose(); sh.material.dispose(); });
  }
}
function m0Size(col) { return col === 0xffd0ff ? 3.2 : 2; }
function hitEnemy(m, dmg, opt) {
  if (!m || m.dead) return;
  if (m.mirror) { if (guestMode() && m.nid) netSend('hit', { id: m.nid, d: Math.max(1, Math.round(dmg)) }); return; }
  opt = opt || {};
  const o = m.obj, d = Math.hypot(o.position.x - px, o.position.z - pz) || 1;
  m.hp -= dmg; m.flash = .14; m.lineHit = 1;   // ✏️ 피격 선 흔들림
  if (opt.slow) m.slow = opt.slow;
  const kb = (opt.kb !== undefined ? opt.kb : .5) * (1 + Math.min(1.6, dmg / 22)) * (m.boss ? .3 : 1);   // 세면 멀리 날아가요
  { const tier = m.boss ? (dmg >= 55 ? 1 : 0) : dmg < 12 ? 0 : dmg < 30 ? 1 : 2;   // 보스는 무거워 덜 밀리고 비틀거려요
    m.phys = { tier, t: 0, dur: tier === 0 ? .32 : tier === 1 ? .75 : 1.35, dx: (o.position.x - px) / d, dz: (o.position.z - pz) / d, down: 0 };
    if (tier >= 1 && calmLevel() !== 'quiet') puff(o.position.x, o.position.z, tier === 2 ? 7 : 4, 0xe8dcc4);
  }
  m.spinV = (m.spinV || 0) + (5 + Math.min(16, dmg * .8)) * (Math.random() < .5 ? -1 : 1) * (m.boss ? .35 : 1);   // 🌀 빙글빙글
  m.kx += (o.position.x - px) / d * kb; m.kz += (o.position.z - pz) / d * kb;
  const bossHit = m.boss;
  popup(o.position.x, .6, o.position.z, '-' + Math.max(1, Math.round(dmg)), bossHit ? '#ffd0ff' : '#fff6c2');
  fxBurst(o.position.x, .9, o.position.z, bossHit ? 1.8 : 1.1); glowAt(o.position.x, .5, o.position.z, bossHit ? 2.8 : 1.6, bossHit ? 0xffb3ec : 0xfff1a0, .18);
  if (m.hp > 0) { m.hitLock = Math.max(m.hitLock || 0, (bossHit ? .22 : .42) + Math.min(.8, dmg / 45)); setAnim(m, 'hit', false); sfx('hit'); vib(dmg >= 25 ? 'ult' : 'hit'); hitStop(bossHit ? .04 : .025); hitFx(bossHit ? .18 : .08); return; }   // 🥴 경직: 맞는 동안 공격 못 함, 상대 맞으면 햅틱
  // 처치
  m.dead = true; setAnim(m, 'death', false); m.shadow.visible = false;
  deathBurst(o.position.x, o.position.y, o.position.z, m.boss ? 0xffd0ff : 0xfff1a0); fxBurst(o.position.x, 1.1, o.position.z, m.boss ? 3.4 : 2.2); screenFlash('#fff3c0', .14, .18);
  if (m.carry > 0) dropGems(o.position.x, o.position.z, m.carry);
  m.carry = 0; G.kills = (G.kills || 0) + 1;
  G.kc = G.kc || {}; G.kc[m.kind] = (G.kc[m.kind] || 0) + 1;
  G.ms = G.ms || 0;
  while (G.ms < MILESTONES.length && G.kills >= MILESTONES[G.ms][0]) { G.res.gems += MILESTONES[G.ms][1]; toast('📖 도감 보상! 💎 +' + MILESTONES[G.ms][1]); G.ms++; }
  if (m.boss) { endBossTheme(m); G.bossKills = (G.bossKills || 0) + 1; hitFx(.7); hitStop(.12); puff(o.position.x, o.position.z, 22, 0xffd0ff); sfx('boss'); vib('boss'); toast(`👑 ${BOSS[m.kind].name} 쓰러졌어요!`); }
  else { hitStop(.04); hitFx(.12); puff(o.position.x, o.position.z, 10, 0xbfe6a6); sfx('kill'); vib('kill'); }
  if (m.kind === 'mushroom') { puff(o.position.x, o.position.z, 14, 0xc77dff); glowAt(o.position.x, .8, o.position.z, 3.2, 0xc77dff, .5); }
  gainXp(((m.boss ? BOSS[m.kind].xp : MON[m.kind].xp) + (m.elite ? 4 : 0)) * (1 + .2 * relicCount('bell')));
  if (m.giant) { gainXp(6); toast('🧟 거대한 좀비 처치! 보상 +XP'); }
  if (bossRef === m) { $('bossBar').style.display = 'none'; bossRef = null; }
}
function nearestMon(maxD, fx, fz, ex) {
  const ax = fx === undefined ? px : fx, az = fz === undefined ? pz : fz;
  let best = null, bd = maxD;
  for (const m of mons) {
    if (m.dead || (ex && ex.includes(m))) continue;
    const d = Math.hypot(m.obj.position.x - ax, m.obj.position.z - az);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}

/* ================= 공격 · 스킬 ================= */
function relicCount(id) { return (G && G.relics && G.relics[id]) || 0; }
function dmgMul() { return (1 + .25 * G.up.dmg) * CLS[G.cls].dmg * (1 + .25 * 0); }
function flatDmg() { return relicCount('glove'); }
function rateMul() { return 1 + .18 * G.up.rate; }
function skillDmgMul() { return (1 + .4 * relicCount('fire') + (G.promo2 === 'p2a' ? .5 : 0)) * promoMul(); }
function bossDmgMul(m) { return m && m.boss ? 1 + .3 * relicCount('horn') : 1; }
function baseHit(m) { return (1 * dmgMul() + flatDmg()) * bossDmgMul(m) * promoMul() * (Math.random() < .15 * (G.up.crit || 0) ? 2 : 1); }
function c0Range() { return CLS[G.cls] ? CLS[G.cls].rng : 3; }
// 자동 조준 보조: 근처(3.6칸 안) 가장 가까운 적을 향해 몸을 돌려요
function assistAim() {
  let best = null, bd = 3.6;
  for (const m of mons) {
    if (m.dead) continue;
    const d = Math.hypot(m.obj.position.x - px, m.obj.position.z - pz);
    if (d < bd) { bd = d; best = m; }
  }
  if (best) rotY = Math.atan2(best.obj.position.x - px, best.obj.position.z - pz);
}
// 조준: 카메라(시선)가 가리키는 방향. 조준점에 가장 가까운 적을 고르고, 없으면 시선 끝에 쏴요
function aimRay() {
  const o = camera.position.clone(), d = new THREE.Vector3(); camera.getWorldDirection(d);
  return { o, d };
}
// 조준: 화면 중앙 조준점에 보이는 적을 고릅니다. 거리가 멀어도 화면에서 겹치면 맞아요.
function aimTarget(maxD) {
  const W = innerWidth, H = innerHeight, o = camera.position, v = new THREE.Vector3();
  let best = null, bs = 1e9;
  for (const m of mons) {
    if (m.dead || !m.obj) continue;
    v.set(m.obj.position.x, m.obj.position.y + 1, m.obj.position.z);
    const dist = v.distanceTo(o);
    if (dist > maxD || dist < .5) continue;
    v.project(camera);
    if (v.z > 1 || v.z < -1) continue;
    const sx = (v.x + 1) / 2 * W, sy = (1 - v.y) / 2 * H;
    const d = Math.hypot(sx - W / 2, sy - H / 2);
    const R = 40 + Math.min(40, 220 / Math.max(1, dist));   // 가까우면 조금 관대, 멀면 조준선 근처만
    if (d > R) continue;
    const sc = d + dist * 1.5;
    if (sc < bs) { bs = sc; best = m; }
  }
  return best;
}
function aimPoint(dist) {
  const { o, d } = aimRay();
  let sl = dist;
  if (d.y < -.05) { const gs = (.5 - o.y) / d.y; if (gs > 0 && gs < sl) sl = gs; }
  return o.clone().addScaledVector(d, sl);
}
function camFwd() { return new THREE.Vector3(-Math.sin(camYaw) * Math.cos(camPitch), Math.sin(camPitch), -Math.cos(camYaw) * Math.cos(camPitch)); }
// 카메라가 보는 쪽에 있는 가장 가까운 적만 고릅니다 (뒤에 있는 적은 제외)
function fwdMon(maxD) {
  const d = camFwd(), L = Math.hypot(d.x, d.z) || 1; let best = null, bd = 1e9;
  for (const m of mons) {
    if (m.dead || !m.obj) continue;
    const dx = m.obj.position.x - px, dz = m.obj.position.z - pz, dist = Math.hypot(dx, dz);
    if (dist > maxD || dist < .01) continue;
    if ((dx * d.x + dz * d.z) / (dist * L) < .5) continue;
    if (dist < bd) { bd = dist; best = m; }
  }
  return best;
}
let chargeOn = false, holdStart = 0, chargeRing = null;
let jv = 0;
function doJump() { if (mode !== 'FIELD' || modalOpen || sniper) return; if (Math.abs(py - groundAt(px, pz)) < .05 && !pAnim.pend) { pAnim.crouch = .13; pAnim.pend = true; } }   // 뛰기 전 0.13초 웅크렸다 출발해요
let chargeEl = null;
let aimOverride = null, chargePid = null, chargeSX = 0, chargeSY = 0, chargeMoved = false;
function lungeForward(d, dur) {   // 공격하면 바라보는 방향으로 앞으로 나감
  const ox = px, oz = pz, tx = clamp(px + Math.sin(rotY) * d, -LIM, LIM), tz = clamp(pz + Math.cos(rotY) * d, -LIM, LIM);
  tweenTo(0, 1, dur, v => { px = ox + (tx - ox) * v; pz = oz + (tz - oz) * v; }, 'out');
}
function shockwave(x, z, R) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(.3, .4, 48), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, .08, z); scene.add(ring);
  tweenTo(1, R, .35, v => ring.scale.setScalar(v), 'out');
  tweenTo(.9, 0, .45, v => ring.material.opacity = v, 'in', 0, () => { scene.remove(ring); ring.geometry.dispose(); ring.material.dispose(); });
}
let chargeAssist = false;
function chargeRadius(lv) { return .9 + .8 * lv; }
// 1인칭 조준선(화면 가운데)을 따라 가장 가까이 맞는 적
function aimedMonRay(maxD) {
  const { o, d } = aimRay(); let best = null, bt = 1e9; const c = new THREE.Vector3();
  for (const m of mons) {
    if (m.dead || !m.obj) continue;
    c.set(m.obj.position.x, 1.0, m.obj.position.z);
    const t = c.clone().sub(o).dot(d);
    if (t < 0 || t > maxD || t >= bt) continue;
    if (o.clone().addScaledVector(d, t).distanceTo(c) < .8) { bt = t; best = m; }
  }
  return best;
}
function fpShot(c) { return withMirrors(() => fpShotRaw(c)); }
function fpShotRaw(c) {   // 1인칭 공격: 조준선으로 곧장 나가서, 처음 맞는 적이 쓰러져요
  const range = c.rng * 1.6 + 4, m = aimedMonRay(range);
  const tp = m ? new THREE.Vector3(m.obj.position.x, 1.0, m.obj.position.z) : aimPoint(range);
  const mz = muzzle();
  sendFx(0, mz, tp);
  throwOrb(mz, new THREE.Vector3(tp.x, m ? 1.0 : Math.max(.3, tp.y), tp.z), 0, () => {
    if (m && !m.dead) hitEnemy(m, baseHit(m), { kb: .6 });
    breakNodesAt(tp.x, tp.z, 1.1);
    scorchAt(tp.x, tp.z, .35);
    puff(tp.x, tp.z, 4, 0x3a2a1a);
  }, G.cls, true);
}
function aimFocus(range) {   // 드래그로 찍은 자리 > 1인칭 조준선의 적 > 화면 조준점 > 가까운 적(3인칭)
  if (aimOverride) return new THREE.Vector3(aimOverride.x, .6, aimOverride.z);
  if (fpMode || scopeOn()) { const m = aimedMonRay(range); if (m) return new THREE.Vector3(m.obj.position.x, .6, m.obj.position.z); return aimPoint(range); }
  const t = aimTarget(range + 8) || fwdMon(range);
  return t ? new THREE.Vector3(t.obj.position.x, .6, t.obj.position.z) : aimPoint(range);
}
// 곡선 번개: 손에서 목표까지 휘어서 뻗어요
function curveBolt(a, b, col, thick) {
  const dir = b.clone().sub(a), side = new THREE.Vector3(-dir.z, 0, dir.x);
  if (side.lengthSq() > 1e-6) side.normalize().multiplyScalar(Math.min(1.6, dir.length() * .18));
  const ctrl = a.clone().lerp(b, .5).add(side); ctrl.y += .6;
  for (let w = 0; w < (thick || 1); w++) {
    const off = ((w - ((thick || 1) - 1) / 2) * .12);
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, u = 1 - t;
      pts.push(new THREE.Vector3(u * u * a.x + 2 * u * t * ctrl.x + t * t * b.x + off, u * u * a.y + 2 * u * t * ctrl.y + t * t * b.y, u * u * a.z + 2 * u * t * ctrl.z + t * t * b.z + off * .6));
    }
    bolt(pts, col);
  }
}
let aimLineObj = null, gaugeEl = null;
function muzzle() { return new THREE.Vector3(px + Math.sin(rotY) * .8, (py || 0) + 1.4, pz + Math.cos(rotY) * .8); }   // 지붕 위면 지붕 높이에서 쏴요   // 얼굴·손 앞에서 나가요
function ensureGauge() {
  if (gaugeEl) return gaugeEl;
  if (!document.getElementById('chgCss')) { const st = document.createElement('style'); st.id = 'chgCss'; st.textContent = '#chgGauge{position:fixed;left:50%;bottom:118px;transform:translateX(-50%);width:min(260px,64vw);z-index:9;pointer-events:none;display:none;text-align:center;font-weight:900;font-size:13px;color:#fff;text-shadow:0 2px 6px rgba(0,0,0,.5)}#chgGauge .bar{height:16px;border-radius:12px;background:rgba(0,0,0,.45);border:2px solid #fff;overflow:hidden;margin-top:4px}#chgGauge .fill{height:100%;width:0;background:linear-gradient(90deg,#9fe6ff,#ffd34d);transition:width .05s linear}#chgGauge.lv1 .fill{background:linear-gradient(90deg,#ffd34d,#ff9f3d)}#chgGauge.lv2 .fill{background:linear-gradient(90deg,#ff8a3d,#ff3d3d)}#chgGauge.lv2{animation:chgPulse .25s ease-in-out infinite alternate}@keyframes chgPulse{to{transform:translateX(-50%) scale(1.06)}}'; document.head.appendChild(st); }
  gaugeEl = document.createElement('div'); gaugeEl.id = 'chgGauge';
  gaugeEl.innerHTML = '<div class="lbl">🔋 기 모으는 중</div><div class="bar"><div class="fill"></div></div>';
  document.body.appendChild(gaugeEl); return gaugeEl;
}
// 오른쪽 공격: 누르고 있으면 가장 가까운 몬스터에게 자동 조준 (직접 끌어서 조준하면 그쪽을 따라요)
function autoAimUpdate() {
  if (!chargeOn || !chargeEl || chargeEl.id !== 'bHit' || chargeMoved) return;
  const t = nearestMon(CLS[G.cls].rng * 2.6 + 4);
  aimOverride = t ? { x: t.obj.position.x, z: t.obj.position.z } : null;
}
function updateChargeRing() {   // 꾹 누르는 동안: 게이지 + 조준선 + 범위 원
  autoAimUpdate();
  if (!chargeRing) { chargeRing = new THREE.Mesh(new THREE.RingGeometry(.6, .72, 48), new THREE.MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: .6, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); chargeRing.rotation.x = -Math.PI / 2; scene.add(chargeRing); }
  if (!aimLineObj) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3)); aimLineObj = new THREE.Line(g, new THREE.LineDashedMaterial({ color: 0xfff3a0, dashSize: .3, gapSize: .2, transparent: true, opacity: .85, depthWrite: false })); aimLineObj.frustumCulled = false; scene.add(aimLineObj); }
  const gauge = ensureGauge();
  const held = chargeOn ? (performance.now() - holdStart) / 1000 : 0;
  const on = chargeOn && held > .08 && mode === 'FIELD' && !buildMode && !modalOpen && !sniper;
  chargeRing.visible = on; aimLineObj.visible = on; gauge.style.display = on ? 'block' : 'none';
  if (!on) return;
  const lv = Math.min(held, 2.5), R = chargeRadius(lv), f = aimFocus(CLS[G.cls].rng * (1 + .25 * lv) + 1), m = muzzle();
  chargeRing.position.set(f.x, .09, f.z); chargeRing.scale.setScalar(R / .66);
  chargeRing.material.color.setHex(lv >= 2 ? 0xff8a3d : lv >= 1 ? 0xffd34d : 0xbfe9ff);
  chargeRing.material.opacity = .45 + .4 * (lv / 2.5);
  const pa = aimLineObj.geometry.attributes.position; pa.setXYZ(0, m.x, m.y, m.z); pa.setXYZ(1, f.x, .3, f.z); pa.needsUpdate = true; aimLineObj.computeLineDistances();
  const pct = Math.round(Math.min(1, held / 2.5) * 100);
  gauge.querySelector('.fill').style.width = pct + '%';
  gauge.className = lv >= 2 ? 'lv2' : lv >= 1 ? 'lv1' : '';
  gauge.querySelector('.lbl').textContent = lv >= 2 ? '💥 최대 강타 준비!' : lv >= 1 ? '⚡ 강타 준비 중' : '🔋 기 모으는 중';
}
function screenToGround(cx, cy) {   // 화면 좌표 → 땅 위의 점
  const r = renderer.domElement.getBoundingClientRect(), ndc = new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, camera);
  const hp = new THREE.Vector3(); return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hp) ? { x: hp.x, z: hp.z } : null;
}
function chargeStart(assist) { chargeOn = !modalOpen && mode === 'FIELD' && !buildMode; chargeAssist = !!assist; holdStart = performance.now(); aimOverride = null; chargeMoved = false; }
// 레이저: 왼쪽 버튼을 누르고 있는 동안 조준점 방향으로 빔이 나가요
let laserMesh = null, laserCd = 0;
function laserAim() {   // 조준선(1인칭·3인칭 공통): 처음 맞는 적과 빔 끝
  const cam = aimRay(), range = CLS[G.cls].rng * 1.8 + 4;
  const mz = muzzle();
  let o = cam.o, dir = cam.d.clone();
  if (aimOverride) { const hx = aimOverride.x - px, hz = aimOverride.z - pz, L = Math.hypot(hx, hz) || 1; dir = new THREE.Vector3(hx / L, dir.y, hz / L).normalize(); o = mz; }
  const fx = dir.x, fz = dir.z, FL = Math.hypot(fx, fz) || 1;
  let best = null, bt = 1e9, bc = null;
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  for (const m of mons) {
    if (m.dead || !m.obj) continue;
    const hx = m.obj.position.x - px, hz = m.obj.position.z - pz;
    if (Math.hypot(hx, hz) < .6) continue;
    if ((hx * fx + hz * fz) / (Math.hypot(hx, hz) * FL) < .2) continue;
    c.set(m.obj.position.x, m.fly ? m.fly + .6 : .9, m.obj.position.z);
    v.copy(c).sub(o);
    const t = v.dot(dir);
    if (t < .2 || t > range + 12 || t >= bt) continue;
    if (v.clone().addScaledVector(dir, -t).length() < .7) { bt = t; best = m; bc = c.clone(); }
  }
  const far = aimRay().o.clone().addScaledVector(dir, aimRay().o.distanceTo(mz) + range);   // 조준선 위의 먼 점 → 화면 가운데로 곧게
  const end = best ? bc : far;
  return { mz, end, best };
}
function fireLightningLine() { return withMirrors(() => fireLightningLineRaw()); }
function fireLightningLineRaw() {   // 왼쪽 공격: 포물선 없이 조준선을 따라 곧게 뻗어나가요. 지나가는 적을 모두 관통해요
  if (sniper) { fireSniper(); return; }   // 지붕 위에서는 저격 판정으로 맞아요
  const cam = aimRay(), range = CLS[G.cls].rng * 2.4 + 6, mz = muzzle();
  let o = cam.o, dir = cam.d.clone();
  const reach = o.distanceTo(mz) + range;
  const far = o.clone().addScaledVector(dir, reach);
  const hits = [], c = new THREE.Vector3(), v = new THREE.Vector3();
  for (const m of mons) {
    if (m.dead || !m.obj) continue;
    const hx = m.obj.position.x - px, hz = m.obj.position.z - pz;
    if (Math.hypot(hx, hz) < .6) continue;
    c.set(m.obj.position.x, m.fly ? m.fly + .6 : .9, m.obj.position.z);
    v.copy(c).sub(o);
    const t = v.dot(dir);
    if (t < 0 || t > reach) continue;
    if (v.clone().addScaledVector(dir, -t).length() < .8 + t * .06) hits.push({ m, t });
  }
  const lampHits = [];
  for (const k of Object.keys(G.b)) {   // 조준선에 전등이 걸리면 전기가 튀어요
    if (!G.b[k] || G.b[k].t !== 'LAMP') continue;
    const [lx, lz] = k.split(',').map(Number);
    c.set(lx, 1.6, lz); v.copy(c).sub(o);
    const t = v.dot(dir);
    if (t < 0 || t > reach) continue;
    if (v.clone().addScaledVector(dir, -t).length() < 1 + t * .05) lampHits.push(k);
  }
  hits.sort((a, b) => a.t - b.t);
  const col = G.cls === 'archer' ? 0xfff1a0 : 0x9fe6ff;
  sendFx(0, mz, { x: far.x, z: far.z });
  throwOrb(mz, far, 0, () => {
    bolt([mz.clone(), far.clone()], col);
    for (const h of hits) if (!h.m.dead) hitEnemy(h.m, h.m.boss ? baseHit(h.m) * 2 : 9999, { kb: .4 });
    for (const k of lampHits) lampZap(k);
    breakNodesAt(far.x, far.z, 1.1);
    sfx('skill'); hitFx(.1);
  }, G.cls, true);
}
function chargeRelease(assist) { return withMirrors(() => chargeReleaseRaw(assist)); }
function chargeReleaseRaw(assist) {
  if (!chargeOn) return;
  const held = (performance.now() - holdStart) / 1000; chargeOn = false; chargePid = null;
  if (mode !== 'FIELD' || modalOpen || buildMode) { aimOverride = null; return; }
  if (sniper) { fireSniper(); return; }
  if (chargeEl && chargeEl.id === 'bPadAtk') {   // 왼쪽 버튼: 조준한 방향으로 곧게 쏴요
    fireLightningLine(); aimOverride = null; chargeEl = null; return;   // 왼쪽 버튼: 번개가 조준선과 영점이 맞게 곧장 나가요
  }
  if (aimOverride) { const lv = Math.min(Math.max(held, .3), 2.5); chargedZap(lv); aimOverride = null; return; }   // 드래그한 자리에 떨어뜨려요
  if (assist || chargeAssist) assistAim();
  if (held < .35) { attackNow(true); atkCd = Math.max(atkCd, .2 / rateMul() / CLS[G.cls].rate); return; }   // 짧게 누르면 일반 공격
  chargedZap(Math.min(held, 2.5));
}
// 강타: 모은 시간만큼 번개가 굵어지고, 범위가 넓어지고, 세져요
function chargedZap(lv) {
  const c = CLS[G.cls], range = c.rng * (1 + .25 * lv) + 1;
  const focus = aimFocus(range);
  const thick = 1 + Math.min(3, Math.floor(lv * 1.5));
  const mz = muzzle();
  sendFx(lv, mz, focus);
  throwOrb(mz, new THREE.Vector3(focus.x, .6, focus.z), lv, () => {
    breakNodesAt(focus.x, focus.z, chargeRadius(lv) + .3);
    for (let w = 0; w < thick; w++) bolt([new THREE.Vector3(focus.x + (w - (thick - 1) / 2) * .14, 9, focus.z), new THREE.Vector3(focus.x, .6, focus.z)], lv >= 1.5 ? 0xff8a3d : (lv >= .8 ? 0xbff4ff : undefined));
    const R = chargeRadius(lv);
    glowAt(focus.x, .4, focus.z, R * 1.6, 0x9fe6ff, .35);
    shockwave(focus.x, focus.z, R * 2.2);
    for (const m of mons) { if (!m.dead && Math.hypot(m.obj.position.x - focus.x, m.obj.position.z - focus.z) < R * 1.8 + .6) m.slow = Math.max(m.slow || 0, 1.2 + lv * 1.8); }   // 강하게 모을수록 적이 더 오래 느려져요
    scorchAt(focus.x, focus.z, R * .5);
    mons.slice().forEach(m => {
      if (m.dead) return;
      if (Math.hypot(m.obj.position.x - focus.x, m.obj.position.z - focus.z) <= R) hitEnemy(m, baseHit(m) * (1 + .8 * lv) + lv, { kb: .6 + .5 * lv });
    });
    hitFx(.2 + .15 * lv); hitStop(.03 + .02 * lv); sfx('skill'); vib('hit');
  });
  atkCd = Math.max(atkCd, .25);
}

function attackNow(manual, power) { return withMirrors(() => attackNowRaw(manual, power)); }
function attackNowRaw(manual, power) {
  const c = CLS[G.cls], chg = (power || 1) > 1;
  if (manual && !chg && (fpMode || scopeOn()) && !sniper) { fpShot(c); return true; }
  if (manual && !scopeOn()) { const d = camFwd(); if (Math.hypot(d.x, d.z) > .05) rotY = Math.atan2(d.x, d.z); }  // 캐릭터가 조준 방향을 봐요
  const t = scopeOn() ? scopeTarget()
    : (manual ? (aimTarget(c.rng + 14) || (fpMode ? null : fwdMon(c.rng))) : nearestMon(c.rng));
  if (!t && guestMode()) {   // 친구 화면: 가까운 적을 때리면 방장에게 알려요 (피해 계산은 방장 쪽)
    const mm = nearestMirror(c.rng + 1.5);
    if (mm) { const dm = baseHit(mm); zapFx(mm.obj.position, () => netSend('hit', { id: mm.nid, d: dm }), mm); return true; }
  }
  if (!t) {
    if (!manual) return false;              // 자동 공격은 적이 있을 때만 나가요
    const nd = mode === 'FIELD' && !fpMode ? aimNode(5) : null;
    if (nd) { harvest(nd); return true; }   // 앞의 나무·돌을 멀리서 쓰러뜨려요
    zapFx(aimPoint(c.rng * 1.6));           // 조준한 곳으로 번개를 쏴요 (맞은 자리는 그을려요)
    if (scopeOn()) toast('조준점에 좀비를 맞춰 주세요.');
    return true;
  }
  const mt = t.obj.position;
  const dmgT = chg ? baseHit(t) * 3.5 + 2 : baseHit(t);
  zapFx(mt, () => { if (!t.dead) hitEnemy(t, dmgT, { kb: chg ? 1.6 : .6 }); }, t);
  if (G.cls === 'warrior') glowAt(px + Math.sin(rotY) * 1.2, 1, pz + Math.cos(rotY) * 1.2, 2.4, 0xffe9b0, .2);
  if (chg) { shockwave(px, pz, 2.2 * c.rng * .5); hitFx(.45); hitStop(.06); }
  return true;
}
// 일반 공격: 손끝에서 전기가 뻗어 나가고, 튄 자리와 발밑이 그을려요
let scorchGeo = null; const scorchQ = [], scorchPool = [];
// 그을림 자국은 재질을 다시 만들지 않고 풀에서 꺼내 써요 (연속 공격 때 끊김 방지)
function releaseScorch(m) {
  scene.remove(m); const i = scorchQ.indexOf(m); if (i >= 0) scorchQ.splice(i, 1);
  m.userData.tk = (m.userData.tk || 0) + 1; scorchPool.push(m);
}
function scorchAt(x, z, r) {
  if (!scorchGeo) scorchGeo = new THREE.CircleGeometry(1, 14);
  let m = scorchPool.pop();
  if (!m) { m = new THREE.Mesh(scorchGeo, new THREE.MeshBasicMaterial({ color: 0x1b1108, transparent: true, opacity: .8, depthWrite: false })); m.rotation.x = -Math.PI / 2; }
  m.material.opacity = .8; m.position.set(x, .04, z); m.scale.setScalar(r * (.75 + Math.random() * .5));
  scene.add(m); scorchQ.push(m);
  if (scorchQ.length > 40) releaseScorch(scorchQ[0]);
  const tk = m.userData.tk = (m.userData.tk || 0) + 1;
  tweenTo(.8, 0, 6, v => { if (m.userData.tk === tk) m.material.opacity = v; }, 'in', 8, () => { if (m.userData.tk === tk) releaseScorch(m); });
}
function sendFx(lv, a, b) { netSend('fx', { f: [+a.x.toFixed(2), +a.y.toFixed(2), +a.z.toFixed(2)], t: [+b.x.toFixed(2), +b.z.toFixed(2)], lv, k: G.cls }); }
function showRemoteFx(p) {   // 친구가 쏜 공격을 똑같이 보여 줘요
  if (!scene || !p.f || !p.t) return;
  const from = new THREE.Vector3(p.f[0], p.f[1], p.f[2]), to = new THREE.Vector3(p.t[0], .6, p.t[1]), lv = p.lv || 0;
  throwOrb(from, to, lv, () => {
    bolt([new THREE.Vector3(to.x + rnd(-.4, .4), 9, to.z + rnd(-.4, .4)), new THREE.Vector3(to.x, .6, to.z)], (p.k || 'mage') === 'archer' ? 0xfff1a0 : 0x9fe6ff);
    scorchAt(to.x, to.z, .42 + lv * .2);
    puff(to.x, to.z, 4, 0x3a2a1a);
  }, p.k || 'mage');
}
function throwOrb(from, to, lv, onHit, cls, flat) {   // 얼굴 앞에서 던진 번개 구슬: 거리에 따라 날아가는 시간이 달라요 (flat이면 직선)
  const dist = from.distanceTo(to), dur = flat ? .05 + dist * .02 : .16 + dist * .035 + lv * .05, h = flat ? 0 : 1 + dist * .12 + lv * .4;
  const col = lv >= 1.5 ? 0xff8a3d : (lv >= .8 ? 0xbff4ff : ((cls || G.cls) === 'archer' ? 0xfff1a0 : 0x9fe6ff));
  const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(.16 + lv * .07, 12, 10), mat); orb.position.copy(from); scene.add(orb);
  let lastTrail = 0;
  tweenTo(0, 1, dur, v => {
    const x = from.x + (to.x - from.x) * v, z = from.z + (to.z - from.z) * v;
    const y = from.y + (to.y - from.y) * v + 4 * h * v * (1 - v);   // 포물선
    orb.position.set(x, y, z);
    if (v - lastTrail > .12) { lastTrail = v; glowAt(x, y, z, .6 + lv * .3, col, .22); }
  }, 'out', 0, () => {
    scene.remove(orb); orb.geometry.dispose(); mat.dispose();
    glowAt(to.x, .5, to.z, 1.4 + lv * .6, col, .25);
    if (onHit) onHit();
  });
}
function breakNodesAt(x, z, R) {   // 떨어진 자리 근처의 나무·돌·풀을 부숴요
  for (const kind in nodes) for (const n of nodes[kind]) {
    if (!n.alive) continue;
    if (Math.hypot(n.g.position.x - x, n.g.position.z - z) <= R) harvest(n);
  }
}
function zapFx(mt, onHit, tgt) {   // 얼굴 앞에서 던져서, 도착한 자리에 번개가 떨어져요
  const ty = mt.y != null && mt.y > .5 ? mt.y + .6 : .6;
  const mz = muzzle();
  sendFx(0, mz, mt);
  throwOrb(mz, new THREE.Vector3(mt.x, ty, mt.z), 0, () => {
    const lx = tgt && !tgt.dead ? tgt.obj.position.x : mt.x, lz = tgt && !tgt.dead ? tgt.obj.position.z : mt.z;   // 도착 순간 적이 있는 곳
    breakNodesAt(lx, lz, 1.1);
    bolt([new THREE.Vector3(lx + rnd(-.4, .4), 9, lz + rnd(-.4, .4)), new THREE.Vector3(lx, .6, lz)], G.cls === 'archer' ? 0xfff1a0 : 0x9fe6ff);
    scorchAt(lx, lz, .42);
    chargeCanisterAt(lx, lz);
    puff(lx, lz, 4, 0x3a2a1a);
    igniteAt(lx, lz);
    if (onHit) onHit();
  });
}

function igniteAt(x, z) {
  if (!flameTex) flameTex = makeRadialTex('rgba(255,250,200,1)', 'rgba(255,90,10,0)');
  for (let i = 0; i < 5; i++) {
    let sp = flamePool.pop();
    if (!sp) sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    sp.material.color.setHex(i % 2 ? 0xffa030 : 0xffd060); sp.material.opacity = 1;
    const ox = rnd(-.3, .3), oz = rnd(-.3, .3), h = rnd(.6, 1.1), sc0 = rnd(.35, .55);
    sp.position.set(x + ox, .25, z + oz); sp.scale.setScalar(sc0); scene.add(sp);
    const tk = sp.userData.tk = (sp.userData.tk || 0) + 1;
    const back = () => { if (sp.userData.tk !== tk) return; scene.remove(sp); flamePool.push(sp); sp.userData.tk++; };
    tweenTo(0, h, rnd(.45, .7), v => { if (sp.userData.tk === tk) { sp.position.y = .25 + v; sp.scale.setScalar(sc0 * (1 - v / 2.2)); } }, 'out', i * .03);
    tweenTo(1, 0, .6, v => { if (sp.userData.tk === tk) sp.material.opacity = v; }, 'in', .15 + i * .03, back);
  }
  glowAt(x, .5, z, .9, 0xff8a2a, .3);
}
// 스킬: 하늘에서 낙뢰가 떨어져요. 넓은 범위에 여러 줄기가 차례로 내리치고, 맞은 적과 땅이 불타요
// ===== 레벨업으로 얻는 추가 스킬 (스킬 버튼 아래 작은 버튼) =====
const XSKILLS = {
  meteor: { ic: '☄', name: '운석 떨어뜨리기', btn: '☄ 운석', d: '조준한 곳에 운석이 떨어져 큰 불을 내요' },
  water:  { ic: '💦', name: '물대포 쏘기',     btn: '💦 물대포', d: '앞으로 물줄기를 쏘아 적을 밀어내요' },
  laser:  { ic: '🔴', name: '레이저빔',        btn: '🔴 레이저', d: '조준한 방향으로 긴 빔을 쏘아 꿰뚫어요' }
};
const XCD = { meteor: 9, water: 5, laser: 3 };
const XMAX = 3;
let xCd = {}, xGeo = null, xMat = null;
function xLv(k) { return (G && G.xs && G.xs[k]) || 0; }
function xHit(m, dmg, kb, inside) { if (!m || m.dead || !m.obj) return; hitEnemy(m, dmg * bossDmgMul(m), { kb: kb || .6 }); }
function meteorStrike(lv, dmg) {
  const p = aimPoint(14), x = p.x, z = p.z, R = 2.6 + lv * .5;
  const ring = new THREE.Mesh(new THREE.RingGeometry(R * .55, R, 40), new THREE.MeshBasicMaterial({ color: 0xff5a1a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, .08, z); scene.add(ring);
  tweenTo(0, .8, .6, v => { ring.material.opacity = v; });
  if (!flameTex) flameTex = makeRadialTex('rgba(255,250,200,1)', 'rgba(255,90,10,0)');
  const mat = new THREE.SpriteMaterial({ map: flameTex, color: 0xff8a2a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const sp = new THREE.Sprite(mat); sp.position.set(x, 22, z); sp.scale.setScalar(2.4 + lv * .3); scene.add(sp);
  tweenTo(22, .7, .65, v => { sp.position.y = v; }, 'in', .4, () => {
    scene.remove(sp); mat.dispose(); scene.remove(ring); ring.geometry.dispose(); ring.material.dispose();
    for (const m of mons) if (!m.dead && m.obj && Math.hypot(m.obj.position.x - x, m.obj.position.z - z) < R) xHit(m, dmg * 1.7, 1.2);
    igniteAt(x, z); for (let i = 0; i < 6; i++) igniteAt(x + rnd(-R, R) * .7, z + rnd(-R, R) * .7);
    puff(x, z, 22, 0xff8a2a); glowAt(x, 1.2, z, 6, 0xffa030, .6);
    screenFlash('#ffb070', .25, .3); hitStop(.05); sfx('skill'); vib('hit');
  });
}
function waterCannon(lv, dmg, d) {
  const L = Math.hypot(d.x, d.z) || 1, dx = d.x / L, dz = d.z / L, len = 6 + lv * 1.3, half = 1.2 + lv * .2;
  const hx = px + dx * .6, hz = pz + dz * .6;
  for (const m of mons) {
    if (m.dead || !m.obj) continue;
    const ex = m.obj.position.x - hx, ez = m.obj.position.z - hz, a = ex * dx + ez * dz, perp = Math.abs(-ex * dz + ez * dx);
    if (a > 0 && a < len && perp < half) xHit(m, dmg * 1.2, 1.3);
  }
  if (!xGeo) { xGeo = new THREE.SphereGeometry(.13, 6, 6); xMat = new THREE.MeshBasicMaterial({ color: 0x7fd6ff, transparent: true, opacity: .9 }); }
  for (let i = 0; i < 26; i++) {
    const g = new THREE.Mesh(xGeo, xMat); scene.add(g);
    const side = rnd(-half, half) * .6, up = rnd(-.2, .5), dur = .42 + rnd(0, .12);
    tweenTo(0, 1, dur, t => {
      const s = len * t;
      g.position.set(hx + dx * s - dz * side * t, 1.3 + up * t - 2.2 * t * t + .3, hz + dz * s + dx * side * t);
    }, 'out', i * .01, () => { scene.remove(g); });
  }
  puff(hx + dx * 2, hz + dz * 2, 6, 0xa8e6ff); sfx('hit');
}
function laserBeam(lv, dmg, d) {
  const dir = new THREE.Vector3(d.x, d.y, d.z).normalize(), start = new THREE.Vector3(px, 1.4, pz), L = 18, w = .14 + lv * .04;
  const geo = new THREE.CylinderGeometry(w, w, L, 10);
  const mat = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false });
  const beam = new THREE.Mesh(geo, mat);
  beam.position.copy(start).addScaledVector(dir, L / 2); beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  scene.add(beam);
  tweenTo(1, 0, .45, v => { mat.opacity = .9 * v; }, 'in', 0, () => { scene.remove(beam); geo.dispose(); mat.dispose(); });
  const p = new THREE.Vector3(), cl = new THREE.Vector3();
  for (const m of mons) {
    if (m.dead || !m.obj) continue;
    p.set(m.obj.position.x, m.obj.position.y + 1, m.obj.position.z).sub(start);
    const t = p.dot(dir); if (t < 0 || t > L) continue;
    cl.copy(start).addScaledVector(dir, t);
    if (p.add(start).distanceTo(cl) < 1.1 + lv * .2) xHit(m, dmg * 1.4, .5);
  }
  const end = start.clone().addScaledVector(dir, L);
  glowAt(end.x, end.y, end.z, 3, 0xff4040, .3); sfx('hit');
}
function useXSkill(k) {
  if (!G || mode !== 'FIELD' || modalOpen || buildMode || sniper || (xCd[k] || 0) > 0 || !xLv(k)) return;
  const lv = xLv(k), d = camFwd(), dmg = (3 + G.skillLv * .5 + lv * 2) * skillDmgMul();
  if (Math.hypot(d.x, d.z) > .05) rotY = Math.atan2(d.x, d.z);
  xCd[k] = Math.max(2.5, XCD[k] * (1 - .08 * (lv - 1)) * (1 - .15 * G.up.cd));
  if (k === 'meteor') meteorStrike(lv, dmg);
  else if (k === 'water') waterCannon(lv, dmg, d);
  else laserBeam(lv, dmg, d);
  persistRun();
}
function renderXSkills() {
  const box = $('xSkills'); if (!box || !G) return; box.innerHTML = '';
  for (const k in XSKILLS) {
    if (!xLv(k)) continue;
    const b = document.createElement('button'); b.className = 'xs'; b.dataset.k = k; b.id = 'xs_' + k;
    b.title = XSKILLS[k].name + ' (Lv ' + xLv(k) + ')';
    b.onclick = () => useXSkill(k);
    box.appendChild(b); wireMovableBtn(b);
  }
  updXSkillsCd();
}
function updXSkillsCd() {
  document.querySelectorAll('#xSkills .xs').forEach(b => {
    const k = b.dataset.k, cd = xCd[k] || 0, label = XSKILLS[k].btn + ' Lv' + xLv(k);
    const txt = cd > 0 ? label + ' ' + Math.ceil(cd) : label;
    if (b.textContent !== txt) b.textContent = txt;
    b.style.opacity = cd > 0 ? .55 : 1;
  });
}
/* ================= 모험에서도 1:1 마법 배틀 스킬 + 손 시뮬레이션 =================
   battle/skills.js의 직업 스킬 3개 + 블랙홀을 모험 적에게 맞게 옮겼어요.
   새 모델·이미지를 받지 않고 기존 도형·파티클을 재사용해 로딩이 늘지 않아요. */
const ADV_SKILLS = {
  mage: [
    { key:'fire', kr:'화염구', em:'🔥', kind:'projectile', dmg:5, splash:2.8, cd:3, col:0xff7a2a, range:24 },
    { key:'frost', kr:'서리 창', em:'❄️', kind:'projectile', dmg:5, splash:2.4, cd:3.5, col:0x7fd0ff, range:24, slow:2.2 },
    { key:'meteor', kr:'유성', em:'☄️', kind:'meteor', dmg:11, splash:4.6, cd:4, col:0xff8f4a, range:26 }
  ],
  archer: [
    { key:'volley', kr:'삼연사', em:'🏹', kind:'volley', dmg:3, splash:1.5, cd:3, col:0xffd27a, range:26 },
    { key:'rain', kr:'화살비', em:'🌧️', kind:'rain', dmg:2.4, splash:4.4, cd:3.5, col:0x9fd8ff, range:26 },
    { key:'pierce', kr:'관통', em:'💨', kind:'pierce', dmg:7, splash:1.8, cd:3.5, col:0x5fe8b0, range:28 }
  ],
  warrior: [
    { key:'wave', kr:'검기', em:'⚔️', kind:'wave', dmg:6, splash:2.6, cd:3, col:0xffc86a, range:20 },
    { key:'whirl', kr:'회오리', em:'🌪️', kind:'whirl', dmg:5, splash:5.2, cd:3.5, col:0x9ad8ff, range:6 },
    { key:'slam', kr:'강타', em:'💥', kind:'slam', dmg:9, splash:5, cd:4, col:0xff9a4a, range:16 }
  ]
};
const ADV_BLACKHOLE = { key:'blackhole', kr:'블랙홀', em:'🌀', kind:'blackhole', dmg:9, splash:7.5, cd:6, col:0x9b6bff, range:26 };
let advCd = [0,0,0,0], advLoaded = -1, advHoles = [], advHands = null, advHandOn = false, advHandBusy = false;
let advVoidCd = 0, advSinkCd = 0, advSlashCd = 0, advVoice = null;
let advSlowUntil = 0, advSlowCdUntil = 0;
function advSlowOn() { return performance.now() < advSlowUntil; }
function toggleAdvSlow() {
  const now = performance.now();
  if (advSlowOn()) { advSlowUntil = 0; toast('🐌 슬로우 해제'); return; }
  if (now < advSlowCdUntil) { toast('🐌 슬로우 충전 중…'); return; }
  advSlowUntil = now + 3600; advSlowCdUntil = now + 6000;
  toast(projs.some(p => p.toPlayer) ? '🐌 슬로우! 지금 스킬로 날아오는 공격을 부수세요!' : '🐌 슬로우! 큰 공격이 오면 스킬로 부수세요');
  vib('skill');
}
function advCounterIncoming() {
  if (!advSlowOn()) return false;
  let best = null, bd = 22;
  for (const p of projs) { if (!p.toPlayer) continue; const d = Math.hypot(p.sp.position.x - px, p.sp.position.z - pz); if (d < bd) { bd = d; best = p; } }
  if (!best) return false;
  const bx = best.sp.position.x, bz = best.sp.position.z;
  scene.remove(best.sp); best.sp.material.dispose(); best.tx.dispose();
  projs.splice(projs.indexOf(best), 1);
  puff(bx, bz, 34, 0x9fe8ff); glowAt(bx, 1.4, bz, 5, 0xffdd88, .7); shockwave(bx, bz, 4);
  popup(bx, 2.2, bz, '💥 스킬로 잘라냄!', '#9fe8ff'); hitFx(.5); vib('skill');
  advSlowUntil = Math.min(advSlowUntil, performance.now() + 700);
  return true;
}   // advKonCd는 castAdvKon 옆에 선언   // 🌑 공허의 움켜쥠 · 🎙️ 음성 공격 (연습장·1:1과 같은 정의/모듈)
let advIntents = [], advLookBase = null, advFocus = false, advSealPrep = null;
function advSkills() { return [...(ADV_SKILLS[G && G.cls] || ADV_SKILLS.mage), ADV_BLACKHOLE]; }
/* 🔥❄️ 차징 (모험) — battle/skills.js chargeScale과 같은 배율표. 꾹 누르면 손 앞 구체가 커지고 떼면 발사. */
function advChargeScale(level) { const lv = clamp(+level || 0, 0, 1), e = lv * lv * (3 - 2 * lv);
  return { level: lv, stage: lv >= .999 ? 3 : lv >= .62 ? 2 : lv >= .25 ? 1 : 0, size: 1 + .95 * e, speed: 1 + .35 * e, splash: 1 + .9 * e, dmg: 1 + 1.1 * e, knock: 1 + .8 * e }; }
const advIsChargeKey = k => k === 'fire' || k === 'frost';
let advChg = null, advChgOrb = null, advChgLv = 0, advWeave = null;
function advWeaveHands() {   // 🧶 1인칭 귀여운 손 (battle/weave.js 공유, boot 모듈이 노출)
  if (!advWeave && window.FarmWeave && camera && scene) advWeave = window.FarmWeave.createWeaveHands(THREE, camera, scene);
  return advWeave;
}
function advChargeOrb() {
  if (advChgOrb) return advChgOrb;
  const g = new THREE.Group(); g.visible = false; scene.add(g);
  const core = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfff6d8 }));
  const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xff7a2a, wireframe: true, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending }));
  const shell = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff6a1a, transparent: true, opacity: .75, depthWrite: false }));
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.25, .055, 5, 40), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: .85, depthWrite: false, blending: THREE.AdditiveBlending }));
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.7, .035, 5, 44), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .6, depthWrite: false, blending: THREE.AdditiveBlending }));
  const orbit = new THREE.Group(), shardMat = new THREE.MeshBasicMaterial({ color: 0xff5a14, transparent: true, opacity: .8, depthWrite: false, blending: THREE.AdditiveBlending });
  const spikeGeo = new THREE.ConeGeometry(1, 1, 5); spikeGeo.translate(0, .5, 0);
  const shards = [];
  for (let i = 0; i < 7; i++) { const sh = new THREE.Mesh(spikeGeo, shardMat); orbit.add(sh); shards.push(sh); }
  g.add(shell, wire, ringA, ringB, orbit, core);
  advChgOrb = { g, core, wire, shell, ringA, ringB, orbit, shards, shardMat };
  return advChgOrb;
}
function advChargeGauge() {
  let el = $('advChargeGauge');
  if (!el) { el = document.createElement('div'); el.id = 'advChargeGauge';
    el.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 118px);transform:translateX(-50%);z-index:65;min-width:200px;max-width:74vw;padding:6px 12px;border-radius:15px;background:rgba(18,24,40,.66);border:1.5px solid rgba(255,255,255,.45);color:#fff8ea;text-align:center;pointer-events:none;display:none;font-weight:900;font-size:13px';
    el.innerHTML = '<b></b><div style="height:10px;border-radius:6px;background:rgba(255,255,255,.18);overflow:hidden;margin-top:5px"><i style="display:block;height:100%;transform-origin:left;transform:scaleX(0);background:linear-gradient(90deg,#ffd27a,#ff8a3a,#fff3b0)"></i></div>';
    document.body.appendChild(el); }
  return el;
}
function beginAdvCharge(slot, src, pid, ev) {
  const sk = advSkills()[slot]; if (!sk || !advIsChargeKey(sk.key)) return false;
  if (!G || !running || mode !== 'FIELD' || modalOpen || buildMode || window.__MB_ON) return false;
  if (performance.now() < advStunUntil || advCd[slot] > 0) return false;
  advChg = { slot, src, pid, t0: performance.now(), key: sk.key, x0: ev ? ev.clientX : 0, y0: ev ? ev.clientY : 0, dx: 0, dy: 0, aimOn: false }; advChgLv = 0;
  advChargeOrb(); advChargeGauge().style.display = 'block';
  return true;
}
let advAimMark = null;
function advChargeAim() {
  if (!advChg || !advChg.aimOn) return null;
  const sk = advSkills()[advChg.slot], tp = advTargetPoint(sk, 0);
  const d = camFwd(), L = Math.hypot(d.x, d.z) || 1, fx = d.x / L, fz = d.z / L;
  const rx = -fz, rz = fx;   // 화면 오른쪽
  const baseDist = Math.hypot(tp.x - px, tp.z - pz) || sk.range * .55;
  const lat = clamp(advChg.dx / 118, -1.4, 1.4) * (5 + baseDist * .42);
  const fwdOff = clamp(-advChg.dy / 118, -1.4, 1.4) * sk.range * .8;   // 위로 밀면 멀리, 아래로 당기면 가까이
  let x = tp.x + rx * lat + fx * fwdOff, z = tp.z + rz * lat + fz * fwdOff;
  const dd = Math.hypot(x - px, z - pz), maxD = Math.max(10, sk.range);
  if (dd > maxD) { x = px + (x - px) / dd * maxD; z = pz + (z - pz) / dd * maxD; }
  if (dd < 3 && dd > .01) { x = px + (x - px) / dd * 3; z = pz + (z - pz) / dd * 3; }
  return { x: clamp(x, -LIM, LIM), z: clamp(z, -LIM, LIM), dist: Math.round(Math.hypot(x - px, z - pz)) };
}
function cancelAdvCharge() { advChg = null; advChgLv = 0; if (advChgOrb) advChgOrb.g.visible = false; if (advAimMark) advAimMark.visible = false; const el = $('advChargeGauge'); if (el) el.style.display = 'none'; }
function releaseAdvCharge(src, cancel) {
  const c = advChg; if (!c || c.src !== src) return false;
  const held = (performance.now() - c.t0) / 1000, lv = clamp(held / 1.2, 0, 1);
  const aim = (!cancel && c.aimOn) ? advChargeAim() : null;
  cancelAdvCharge();
  if (cancel) return true;
  return castAdvSkill(c.slot, held < .2 ? .6 : .35 + lv * .65, 0, held < .2 ? 0 : lv, aim);
}
function stepAdvCharge(dt) {
  if (!advChg) return;
  if (performance.now() < advStunUntil || !running || window.__MB_ON) { cancelAdvCharge(); return; }   // 피격 경직이면 차징 취소
  const sk = advSkills()[advChg.slot], fire = advChg.key === 'fire';
  const lv = clamp((performance.now() - advChg.t0) / 1200, 0, 1);
  advChgLv += (lv - advChgLv) * Math.min(1, dt * 9);   // delta-time 보간
  const e = advChgLv * advChgLv * (3 - 2 * advChgLv), R = (.28 + .62 * e) * (1 - .72 * (fpBlend || 0)), o = advChargeOrb(), m = muzzle(), d = camFwd(), L = Math.hypot(d.x, d.z) || 1;
  o.g.visible = true;
  const fpK = fpBlend || 0;
  o.g.position.set(m.x + d.x / L * (.8 + .5 * e + fpK * .85), m.y - fpK * .1 + Math.sin(performance.now() / 160) * .05, m.z + d.z / L * (.8 + .5 * e + fpK * .85));
  o.core.scale.setScalar(R * (fire ? .34 + .3 * e : .16 + .34 * e));   // 빚기 단계 완성
  o.core.material.color.setHex(fire ? 0xffa63e : 0x9fdcff);
  o.wire.scale.setScalar(R * 1.12); o.wire.rotation.y += dt * (1.6 + 4.5 * e); o.wire.rotation.x += dt * (.9 + 2.4 * e);
  o.wire.material.color.setHex(fire ? 0xff7a2a : 0x7fd0ff);
  o.shell.scale.setScalar(R * (fire ? 3.4 : 2.7) * (1 - .55 * fpK)); o.shell.material.color.setHex(fire ? 0xff6a1a : 0x9fe4ff); o.shell.material.opacity = (.55 + .35 * e) * (1 - .45 * fpK);
  o.ringA.scale.setScalar(R * (fire ? .8 + .25 * e : 1.55 - .55 * e)); o.ringB.scale.setScalar(R * (fire ? .62 + .2 * e : 1.25 - .4 * e));   // ❄️ 물 고리가 돌며 결정으로 굳어요
  o.ringA.rotation.x += dt * (2.2 + 5 * e); o.ringB.rotation.x -= dt * (1.8 + 4 * e); o.ringB.rotation.z += dt * (2.6 + 5 * e);
  o.ringA.material.color.setHex(fire ? 0xffd27a : 0xbfeaff);
  o.orbit.rotation.z += dt * (3 + 8 * e); o.orbit.rotation.x = .5;
  o.shardMat.color.setHex(fire ? 0xff5a14 : 0xe8f9ff);
  o.shards.forEach((sh, i) => { const a = i / o.shards.length * Math.PI * 2, rr = R * (1.05 + .35 * e);
    sh.position.set(Math.cos(a) * rr, Math.sin(a) * rr, fire ? -R * .3 : 0);
    if (fire) { sh.scale.set(R * .2, R * (.9 + 1.5 * e), R * .2); sh.rotation.set(Math.PI / 2 + Math.sin(a) * .6, 0, -Math.cos(a) * .6); }
    else { sh.scale.set(R * .2, R * (.55 + .9 * e), R * .2); sh.rotation.set(0, 0, a - Math.PI / 2); } });
  if (Math.random() < .75) { const a = rnd(0, 6.28); glowAt(o.g.position.x + Math.cos(a) * 1.6, o.g.position.y + rnd(-.8, .8), o.g.position.z + Math.sin(a) * 1.6, .55, fire ? 0xffb648 : 0xbfeaff, .5); }   // 입자 흡입 느낌
  const el = advChargeGauge(), sc = advChargeScale(lv);
  const aim = advChargeAim();
  if (aim) {
    if (!advAimMark) { advAimMark = new THREE.Mesh(new THREE.RingGeometry(.8, 1.05, 36), new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); advAimMark.rotation.x = -Math.PI / 2; scene.add(advAimMark); }
    advAimMark.visible = true; advAimMark.position.set(aim.x, .09, aim.z);
    advAimMark.material.color.setHex(fire ? 0xffb648 : 0x9fe4ff);
    const s = 1 + .12 * Math.sin(performance.now() / 140); advAimMark.scale.setScalar(s);
  } else if (advAimMark) advAimMark.visible = false;
  el.querySelector('b').textContent = `${sk.em} ${sk.kr} ${sc.stage >= 3 ? '풀차징!' : sc.stage ? sc.stage + '단 ' : ''}${sc.stage >= 3 ? '' : Math.round(lv * 100) + '%'}${aim ? ' · 🎯' + aim.dist + 'm' : ' · 드래그 조준'} · 떼면 발사`;
  el.querySelector('i').style.transform = `scaleX(${lv.toFixed(3)})`;
}
function renderAdvSkills() {
  const box = $('advSkills'); if (!box || !G) return;
  box.innerHTML = ''; box.classList.add('show');
  advSkills().forEach((sk, i) => {
    const b = document.createElement('button'); b.className = 'advSk'; b.dataset.slot = i;
    b.title = `${i + 1}번 ${sk.kr} (숫자키 ${i + 1} · 손가락 ${i + 1}개 · 음성 “${sk.kr}”)`;
    b.innerHTML = `<span class="cd"></span><b>${sk.em}</b><small>${sk.kr}</small>`;
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation();
      if (advIsChargeKey(sk.key) && beginAdvCharge(i, 'button', e.pointerId, e)) { try { b.setPointerCapture(e.pointerId); } catch (_) {} }
      else castAdvSkill(i, .85, 0); });
    b.addEventListener('pointermove', e => { if (advChg && advChg.src === 'button' && advChg.pid === e.pointerId) { advChg.dx = e.clientX - advChg.x0; advChg.dy = e.clientY - advChg.y0; if (Math.hypot(advChg.dx, advChg.dy) > 10) advChg.aimOn = true; } });
    b.addEventListener('pointerup', e => { if (advChg && advChg.src === 'button' && advChg.pid === e.pointerId) { advChg.dx = e.clientX - advChg.x0; advChg.dy = e.clientY - advChg.y0; releaseAdvCharge('button'); } });
    b.addEventListener('pointercancel', e => { if (advChg && advChg.src === 'button' && advChg.pid === e.pointerId) releaseAdvCharge('button', true); });
    box.appendChild(b);
  });
  // 🌑 공허의 움켜쥠 + 🎙️ 음성 공격 (연습장 아이디어 1호 — 모험에서도 같은 기술)
  const vb = document.createElement('button'); vb.className = 'advSk'; vb.id = 'advVoid';
  vb.title = '공허의 움켜쥠 (5키 · 음성 “움켜쥐어”)';
  vb.innerHTML = `<b>🌑</b><small>움켜쥠</small>`;
  vb.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); castAdvTen('voidgrip'); });
  box.appendChild(vb);
  const kb = document.createElement('button'); kb.className = 'advSk'; kb.id = 'advKon';
  kb.title = '콘 — 차원 여우 궁극기 (6키 · 음성 “콘”)';
  kb.innerHTML = `<b>🦊</b><small>콘</small>`;
  kb.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); castAdvTen('kon'); });
  box.appendChild(kb);
  const sb = document.createElement('button'); sb.className = 'advSk'; sb.id = 'advSink';
  sb.title = '싱크홀 (7키 · 음성 “싱크홀”)';
  sb.innerHTML = `<b>🕳️</b><small>싱크홀</small>`;
  sb.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); castAdvTen('sinkhole'); });
  box.appendChild(sb);
  const bb = document.createElement('button'); bb.className = 'advSk'; bb.id = 'advSlash';
  bb.title = '베기 — 네 조각으로 베기 (8키 · 음성 “베기”)';
  bb.innerHTML = `<b>🗡️</b><small>베기</small>`;
  bb.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); castAdvTen('bigslash'); });
  box.appendChild(bb);

  // 🛡️결계 + 9~13번 + ⚡기 모으기 + 접기 — 1:1과 같은 스킬 전부 아래 바에
  const mkAdv=(em,kr,title,fn,id)=>{const b=document.createElement('button');b.className='advSk';if(id)b.id=id;b.title=title;b.innerHTML=`<b>${em}</b><small>${kr}</small>`;b.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();fn(b,e);});box.appendChild(b);return b;};
  mkAdv('🐌','슬로우','슬로우 (T키 · 음성 “슬로우”) — 큰 공격을 스킬로 부수기',()=>toggleAdvSlow(),'advSlowBtn');
  mkAdv('🛡️','결계','결계 (음성 “결계”)',()=>castAdvTen('barrier'));
  mkAdv('🏢','9 아파트','9번 아파트 낙하',()=>castAdvTen('aptdrop'));
  mkAdv('🌊','10 파도','10번 차원 파도',()=>castAdvTen('tidal'));
  mkAdv('🌟','11 에너지파','11번 에너지파 — 양손 차징 후 굵은 빔',()=>castAdvTen('runebeam'));
  mkAdv('🔥','12 화염파도','12번 화염 파도',()=>castAdvTen('firewave'));
  mkAdv('⛰️','13 지형','13번 지형 가르기',()=>castAdvTen('terra'));
  mkAdv('🌑','18 그림자','18번 그림자 이동 (스토리 1장 해금)',()=>castAdvTen('shadow'));
  const gb=mkAdv('⚡','기 모으기','누르고 있으면 기 모으기 (영역전개는 4칸)',()=>{},'advGatherBtn');
  let gPid=null; const gOn=e=>{e.preventDefault();e.stopPropagation();gPid=e.pointerId;advGatherBtn=true;gb.classList.add('loaded');try{gb.setPointerCapture(e.pointerId);}catch(_){}};
  const gOff=e=>{if(e&&gPid!==null&&e.pointerId!==gPid)return;gPid=null;advGatherBtn=false;gb.classList.toggle('loaded',advGathering());};   // 다른 손가락 떼도 기 모으기 유지 (멀티터치 동시 사용)
  gb.addEventListener('pointerdown',gOn);gb.addEventListener('pointerup',gOff);gb.addEventListener('pointerleave',gOff);gb.addEventListener('pointercancel',gOff);
  const fb=mkAdv('▾','접기','스킬 바 접기/펴기',()=>{const f=box.classList.toggle('folded');try{localStorage.setItem('adv-dock-fold',f?'1':'0');}catch(e){}fb.querySelector('b').textContent=f?'▸':'▾';fb.querySelector('small').textContent=f?'펴기':'접기';},'advFoldBtn');
  try{if(localStorage.getItem('adv-dock-fold')==='1'){box.classList.add('folded');fb.querySelector('b').textContent='▸';fb.querySelector('small').textContent='펴기';}}catch(e){}
  const mb = document.createElement('button'); mb.className = 'advSk'; mb.id = 'advMic';
  mb.title = '음성 공격 켜기/끄기 — 스킬 이름을 말해요';
  mb.innerHTML = `<b>🎙️</b><small>음성</small>`; mb.style.background='rgba(160,30,50,.92)'; mb.style.borderColor='#ffd34d'; mb.style.color='#fff';
  mb.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); toggleAdvVoice(); });
  box.appendChild(mb);
  const db = document.createElement('button'); db.id = 'advDomainUlt';
  db.textContent = '💀 영역전개';
  db.title = '영역전개 — 기 칸 4개 다에서만 (음성 “영역전개”)';
  db.style.cssText = 'position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 150px);transform:translateX(-50%);z-index:60;display:none;border:2.5px solid #ff5a7a;background:linear-gradient(160deg,#3a0512,#14041f);color:#ffe9ee;border-radius:999px;padding:11px 22px;font-family:inherit;font-weight:900;font-size:17px;cursor:pointer;box-shadow:0 0 22px rgba(255,42,74,.8)';
  db.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); castAdvDomainUlt(); });
  box.appendChild(gb);   // ⚡ 기 모으기는 제일 오른쪽 끝 (오른손 조작)
  const oldDb=$('advDomainUlt'); if(oldDb&&oldDb!==db)oldDb.remove();
  let kg=$('advKiGauge'); if(!kg){kg=document.createElement('div');kg.id='advKiGauge';kg.innerHTML='⚡ 기 <span class="cell"><i></i></span><span class="cell"><i></i></span><span class="cell"><i></i></span><span class="cell"><i></i></span><b></b>';document.body.appendChild(kg);}
  document.body.appendChild(db); paintAdvDomainBtn();
  paintAdvVoice();
  updAdvSkills();
}
function updAdvSkills() {
  const box = $('advSkills'); if (!box) return;
  box.querySelectorAll('.advSk[data-slot]').forEach((b, i) => {
    const sk = advSkills()[i], cd = advCd[i] || 0;
    b.classList.toggle('loaded', advLoaded === i);
    b.style.opacity = cd > 0 ? .58 : 1;
    const p = cd > 0 ? Math.min(100, cd / sk.cd * 100) : 0;
    const cdEl = b.querySelector('.cd'); if (cdEl) cdEl.style.setProperty('--p', p + '%');
    const small = b.querySelector('small'); const txt = cd > 0 ? `${sk.kr} ${Math.ceil(cd)}` : sk.kr;
    if (small && small.textContent !== txt) small.textContent = txt;
  });
}
function advTargetPoint(sk, depth) {
  const t = aimTarget(sk.range + 8) || (advFocus ? nearestMon(30) : null);
  if (t) return { x:t.obj.position.x, z:t.obj.position.z, mon:t };
  const d = camFwd(), L = Math.hypot(d.x, d.z) || 1;
  const dist = clamp(sk.range * (.55 + .35 * clamp(depth || 0, -1, 1)), 4, sk.range);
  return { x:clamp(px + d.x / L * dist, -LIM, LIM), z:clamp(pz + d.z / L * dist, -LIM, LIM), mon:null };
}
function advDamageAt(x, z, R, dmg, opt) {
  let hits = 0;
  for (const m of mons.slice()) {
    if (m.dead || !m.obj) continue;
    if (opt && opt.ground && m.obj.position.y > 1.6) continue;   // 🌍 지면형은 하늘에 떠 있으면 데미지 없음
    if (Math.hypot(m.obj.position.x - x, m.obj.position.z - z) <= R) { hitEnemy(m, dmg * bossDmgMul(m), opt || { kb:.7 }); hits++; }
  }
  return hits;
}
function advCastPose(sk) {
  castPoseT = .42; vib(sk.kind === 'blackhole' ? 'ult' : 'skill'); sfx(sk.key === 'blackhole' ? 'hole' : sk.key === 'meteor' ? 'meteor' : sk.key === 'fire' ? 'fire' : sk.key === 'frost' ? 'frost' : sk.kind === 'volley' || sk.kind === 'rain' || sk.kind === 'pierce' ? 'arrow' : sk.kind === 'wave' ? 'wave' : sk.kind === 'whirl' ? 'whirl' : sk.kind === 'slam' ? 'slam' : 'skill');
  const ring = new THREE.Mesh(new THREE.RingGeometry(.55, .72, 40), new THREE.MeshBasicMaterial({ color:sk.col, transparent:true, opacity:.9, side:THREE.DoubleSide, depthWrite:false, blending:THREE.AdditiveBlending }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(px, .09, pz); scene.add(ring);
  tweenTo(1, 2.4, .38, v => ring.scale.setScalar(v), 'out');
  tweenTo(.9, 0, .42, v => ring.material.opacity = v, 'in', 0, () => { scene.remove(ring); ring.geometry.dispose(); ring.material.dispose(); });
  // KayKit식 격투 동작을 가볍게 흉내 낸 무기 궤적(추가 모델 없음)
  const arc = new THREE.Mesh(new THREE.TorusGeometry(1.15, .045, 6, 28, Math.PI * 1.25), new THREE.MeshBasicMaterial({ color:sk.col, transparent:true, opacity:.95, depthWrite:false, blending:THREE.AdditiveBlending }));
  arc.position.set(px, py + 1.05, pz); arc.rotation.set(.25, rotY, -.7); scene.add(arc);
  tweenTo(0, 1, .34, v => { arc.rotation.z = -.7 + v * 2.5; arc.material.opacity = .95 * (1 - v); arc.scale.setScalar(1 + v * .35); }, 'out', 0, () => { scene.remove(arc); arc.geometry.dispose(); arc.material.dispose(); });
}
function advProjectile(sk, tx, tz, dmg, delay, spread) {
  /* 1:1 마법 배틀(battle/vfx.js)과 같은 결로 스킬마다 다르게 그려요.
     화염구=하얀 심+노란 불꽃+주황 겉불+불꼬리, 서리 창=육각 고드름+도는 얼음 조각,
     삼연사=화살(대+촉), 그 외=빛 구슬. */
  const from = muzzle(), to = new THREE.Vector3(tx + (spread || 0), .75, tz + (spread ? rnd(-.5,.5) : 0));
  const grp = new THREE.Group(); grp.position.copy(from); scene.add(grp);
  const mats = [], geos = [];
  const M = (o) => { const m = new THREE.MeshBasicMaterial(o); mats.push(m); return m; };
  const SM = (o) => { const m = new THREE.SpriteMaterial(Object.assign({ map: glowTex, transparent: true, depthWrite: false }, o)); mats.push(m); return m; };
  let fl = null, orbit = null;
  if (sk.key === 'fire') {
    const heartGeo = new THREE.SphereGeometry(.17, 12, 10); geos.push(heartGeo);
    const heart = new THREE.Mesh(heartGeo, M({ color: 0xfff6d8 }));
    const inner = new THREE.Sprite(SM({ color: 0xffd25a, opacity: .95, blending: THREE.AdditiveBlending }));
    const outer = new THREE.Sprite(SM({ color: 0xff6a1a, opacity: .85 }));
    const plume = new THREE.Sprite(SM({ color: 0xff5210, opacity: .7 }));
    plume.position.z = -.5;
    grp.add(outer, inner, heart, plume); fl = { inner, outer, plume };
  } else if (sk.key === 'frost') {
    const iceGeo = new THREE.ConeGeometry(.17, 1.55, 6); geos.push(iceGeo);
    const ice = new THREE.Mesh(iceGeo, M({ color: 0xcdefff, transparent: true, opacity: .92 }));
    ice.rotation.x = Math.PI / 2;
    const glintGeo = new THREE.ConeGeometry(.08, 1.3, 6); geos.push(glintGeo);
    const glint = new THREE.Mesh(glintGeo, M({ color: 0xffffff, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false }));
    glint.rotation.x = Math.PI / 2;
    const halo = new THREE.Sprite(SM({ color: 0x9fe4ff, opacity: .6, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(1.7);
    grp.add(halo, ice, glint);
    orbit = new THREE.Group();
    const shardGeo = new THREE.TetrahedronGeometry(.11); geos.push(shardGeo);
    const shardMat = M({ color: 0xe8f9ff, transparent: true, opacity: .9 });
    for (let i = 0; i < 3; i++) {
      const sh = new THREE.Mesh(shardGeo, shardMat);
      const ang = i / 3 * Math.PI * 2;
      sh.position.set(Math.cos(ang) * .42, Math.sin(ang) * .42, -.15);
      orbit.add(sh);
    }
    grp.add(orbit);
  } else if (sk.kind === 'volley') {
    const shaftGeo = new THREE.CylinderGeometry(.035, .035, 1.05, 6); geos.push(shaftGeo);
    const shaft = new THREE.Mesh(shaftGeo, M({ color: 0xdcc4a0 }));
    shaft.rotation.x = Math.PI / 2;
    const headGeo = new THREE.ConeGeometry(.11, .32, 8); geos.push(headGeo);
    const head = new THREE.Mesh(headGeo, M({ color: 0xe8eef6 }));
    head.rotation.x = Math.PI / 2; head.position.z = .66;
    const halo = new THREE.Sprite(SM({ color: sk.col, opacity: .55, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(.9);
    grp.add(shaft, head, halo);
  } else {
    const ballGeo = new THREE.SphereGeometry(.2, 12, 10); geos.push(ballGeo);
    grp.add(new THREE.Mesh(ballGeo, M({ color: sk.col, transparent: true, opacity: .96, blending: THREE.AdditiveBlending, depthWrite: false })));
  }
  const chLv2 = clamp(sk.charge || 0, 0, 1); grp.scale.setScalar(1 + .85 * chLv2 * chLv2);
  const dist = from.distanceTo(to), dur = clamp(dist / (30 * (1 + .35 * chLv2)), .18, .9);
  const dir = to.clone().sub(from).normalize();
  const _side = new THREE.Vector3(-dir.z, 0, dir.x), _amp = (sk.key === 'frost' ? 1.4 : sk.kind === 'volley' ? .6 : 1.8) * clamp(dist / 22, .35, 1.2) * (Math.random() < .5 ? -1 : 1);
  tweenTo(0, 1, dur, v => {
    grp.position.lerpVectors(from, to, v); grp.position.y += Math.sin(v * Math.PI) * .9;
    grp.position.addScaledVector(_side, _amp * Math.sin(v * Math.PI));   // 🌈 곡선 투사체 전 모드 공통
    grp.lookAt(grp.position.clone().add(dir));
    const p = grp.position;
    if (fl) { // 불꽃 일렁임 + 불티·연기 꼬리
      const w = .85 + .18 * Math.sin(v * 40) + .1 * Math.random();
      fl.inner.scale.setScalar(1.05 * w); fl.outer.scale.setScalar(2.1 * (1.05 - .12 * w));
      fl.plume.scale.set(1.0 * w, 1.5 + .35 * Math.sin(v * 32), 1);
      puff(p.x - dir.x * .4, p.z - dir.z * .4, 2, [0xfff0a0, 0xffb648, 0xff7a24, 0xff4a14][(Math.random() * 4) | 0]);
      if (Math.random() < .4) glowAt(p.x, p.y + .3, p.z, 1.1, 0x4a3a30, .5);
    } else if (orbit) { // 도는 얼음 조각 + 눈가루 꼬리
      orbit.rotation.z += .35;
      puff(p.x - dir.x * .6, p.z - dir.z * .6, 2, Math.random() < .5 ? 0xffffff : 0xbfeaff);
      if (Math.random() < .6) glowAt(p.x, p.y, p.z, 1.2, 0xa8e2ff, .3);
    } else if (Math.random() < .7) glowAt(p.x, p.y, p.z, .7, sk.col, .18);
  }, 'out', delay || 0, () => {
    scene.remove(grp); geos.forEach(g => g.dispose()); mats.forEach(m => m.dispose());
    if (sk.key === 'fire') { // 폭발 + 번지는 불 + 연기
      glowAt(to.x, .9, to.z, sk.splash * 2.2, 0xff8a2a, .45);
      puff(to.x, to.z, Math.round(18 * (1 + chLv2)), 0xff7a24); puff(to.x, to.z, Math.round(10 * (1 + chLv2)), 0xffd27a); puff(to.x, to.z, 8, 0x4a3a30);
      shockwave(to.x, to.z, sk.splash); igniteAt(to.x, to.z); igniteAt(to.x + rnd(-1,1), to.z + rnd(-1,1));
      screenFlash('#ffb070', .22, .3); hitFx(.34);
    } else if (sk.key === 'frost') { // 얼음 가시가 솟았다가 부서져요
      glowAt(to.x, .8, to.z, sk.splash * 1.8, 0x9fe4ff, .4);
      puff(to.x, to.z, Math.round(14 * (1 + chLv2)), 0xe8f9ff); shockwave(to.x, to.z, sk.splash);
      const spikeMat = new THREE.MeshBasicMaterial({ color: 0x8fd8ff, transparent: true, opacity: .92 });
      for (let i = 0; i < 8; i++) {
        const c = i === 0, ang = i / 7 * Math.PI * 2, r = c ? 0 : rnd(.5, 1.5), h = c ? 2.6 : rnd(1.1, 1.9);
        const geo = new THREE.ConeGeometry(c ? .34 : .2, h, 6);
        const sp = new THREE.Mesh(geo, spikeMat);
        sp.position.set(to.x + Math.cos(ang) * r, 0, to.z + Math.sin(ang) * r);
        if (!c) sp.rotation.set(Math.sin(ang) * .4, 0, -Math.cos(ang) * .4);
        sp.scale.y = .01; scene.add(sp);
        tweenTo(.01, 1, .16, vv => { sp.scale.y = vv; sp.position.y = h * vv / 2; }, 'out');
        tweenTo(1, 0, .5, vv => { sp.scale.y = Math.max(.01, vv); sp.position.y = h * vv / 2; }, 'in', .55, () => { scene.remove(sp); geo.dispose(); if (i === 7) spikeMat.dispose(); });
      }
      spawnFrostZone(to.x, to.z, sk.splash * (1 + .55 * chLv2), chLv2);   // ❄️ 결정 지대로 변했다 녹아요
      hitFx(.26);
    } else {
      glowAt(to.x, .8, to.z, sk.splash * 1.5, sk.col, .38); puff(to.x, to.z, 12, sk.col); shockwave(to.x, to.z, sk.splash);
      hitFx(.28);
    }
    advDamageAt(to.x, to.z, sk.splash, dmg, { kb:.9 * (1 + .8 * chLv2), slow:sk.slow || 0 });
    hitStop(.035);
  });
}
/* 🪟 차원 균열 조각 (모험판) — 공간이 깨진 지그재그 선 + 떠다니는 유리 조각 */
function advDimCrack(R, col) {
  const g = new THREE.Group();
  const lineM = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const shardM = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const n = calmLevel() === 'quiet' ? 5 : 9;
  for (let i = 0; i < n; i++) {
    let a = i / n * Math.PI * 2 + rnd(-.25, .25), x = Math.cos(a) * R * .62, y = Math.sin(a) * R * .62;
    for (let j = 0; j < 3; j++) {
      const len = R * rnd(.16, .3) * (1 - j * .22), na = a + rnd(-.55, .55);
      const nx = x + Math.cos(na) * len, ny = y + Math.sin(na) * len;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(len, R * .02, .02), lineM);
      seg.position.set((x + nx) / 2, (y + ny) / 2, .03); seg.rotation.z = Math.atan2(ny - y, nx - x);
      g.add(seg); x = nx; y = ny; a = na;
    }
  }
  const shards = [];
  for (let i = 0; i < (calmLevel() === 'quiet' ? 6 : 11); i++) {
    const sc = R * rnd(.05, .13);
    const sh = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), i % 3 ? shardM : lineM);
    sh.scale.set(sc, sc * 1.8, sc * .25);
    sh.userData = { a: rnd(0, 6.28), r: R * rnd(.75, 1.3), sp: rnd(.15, .5) * (Math.random() < .5 ? -1 : 1), ph: rnd(0, 6.28) };
    g.add(sh); shards.push(sh);
  }
  g.userData.shards = shards;
  return g;
}
function advStepDimCrack(g, t) {
  for (const sh of g.userData.shards) {
    const u = sh.userData, a = u.a + t * u.sp;
    sh.position.set(Math.cos(a) * u.r, Math.sin(a) * u.r + Math.sin(t * 2.2 + u.ph) * .12, Math.sin(u.ph + t * .7) * .2);
    sh.rotation.x = t * 1.4 + u.ph; sh.rotation.y = t * 1.1;
  }
}
/* 🌑 공허의 움켜쥠 (모험판) — 검은 포털에서 거대한 팔이 나와 적 무리를 움켜쥐고 조여요.
   정의는 battle/skills.js VOID_GRIP과 같은 값, 연출은 가벼운 절차적 도형만. */
function castAdvVoidGrip() {
  if (!G || !running || mode !== 'FIELD' || modalOpen || buildMode || window.__MB_ON) return false;
  if (advVoidCd > 0) { toast(`🌑 공허의 움켜쥠 · ${advVoidCd.toFixed(1)}초 뒤에 다시`); return false; }
  advVoidCd = 5;
  const tp = advTargetPoint({ range: 26 }, 0), R = 4.2;
  toast('🌑 공허의 움켜쥠!'); vib('ult'); sfx('hole');
  const grp = new THREE.Group(); grp.position.set(tp.x, 0, tp.z); scene.add(grp);
  const skin = new THREE.MeshLambertMaterial({ color: 0x3a2a55 });
  const skin2 = new THREE.MeshLambertMaterial({ color: 0x4a3670 });
  const portal = new THREE.Group(); portal.position.set(-R * 1.1, R * 1.6, -R * .4); portal.rotation.set(.5, .65, .2);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(R * .95, 36), new THREE.MeshBasicMaterial({ color: 0x05030d, transparent: true, opacity: .96, side: THREE.DoubleSide, depthWrite: false }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R * .8, .09, 6, 40), new THREE.MeshBasicMaterial({ color: 0x9b6bff, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false }));
  portal.add(disc, ring);
  const dc = advDimCrack(R * .95, 0xb98cff); portal.add(dc);   // 🪟 차원이 살짝 깨져요
  grp.add(portal);
  const arm = new THREE.Group(); grp.add(arm);
  const limb = (a, b, r, m) => { const d = b.clone().sub(a), len = d.length(); const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 7), m);
    mesh.position.copy(a).addScaledVector(d, .5); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), d.normalize()); arm.add(mesh); };
  limb(portal.position.clone(), new THREE.Vector3(-R*.55, R*1.25, -R*.15), R*.3, skin);
  limb(new THREE.Vector3(-R*.55, R*1.25, -R*.15), new THREE.Vector3(0, R*.92, 0), R*.24, skin2);
  const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), skin2);
  palm.scale.set(R*.62, R*.34, R*.62); palm.position.set(0, R*.82, 0); arm.add(palm);
  const fingers = [];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + .5, base = new THREE.Group();
    base.position.set(Math.cos(a)*R*.52, R*.78, Math.sin(a)*R*.52); base.rotation.y = -a;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(R*.12, R*.1, R*.85, 6), skin);
    seg.position.set(R*.3, -R*.36, 0); seg.rotation.z = .8; base.add(seg);
    const claw = new THREE.Mesh(new THREE.ConeGeometry(R*.07, R*.34, 6), skin2);   // 발톱 끝
    claw.position.set(R*.52, -R*.78, 0); claw.rotation.x = Math.PI; base.add(claw);
    arm.add(base); fingers.push(base);
  }
  let grips = 0;
  tweenTo(0, 1, 2.7, v => {
    const t = v * 2.7, ease = x => { x = clamp(x, 0, 1); return x*x*(3-2*x); };
    portal.scale.setScalar(Math.max(.01, 2.3 * ease(t/.45) * (t > 2.3 ? Math.max(0, 1-(t-2.3)/.4) : 1)));
    ring.rotation.z += .06;
    const reach = ease((t-.35)/.75), squeeze = ease((t-1.1)/.55) * (t > 2.05 ? Math.max(0, 1-(t-2.05)/.4) : 1);
    arm.position.set(-(1-reach)*R*.72, (1-reach)*R*.68, -(1-reach)*R*.27);
    arm.scale.setScalar(Math.max(.01, (.35 + .65*reach) * 2.7));   // 차원 손 5배급
    advStepDimCrack(dc, t);
    fingers.forEach((f, i) => {   // 🖐️ 관절이 하나씩 펴지며 나와 움켜쥐어요
      const unfold = ease((t - .42 - i * .15) / .5);
      f.rotation.z = -1.5 + unfold * 1.25 - squeeze * 1.1 + Math.sin(t * 17 + i * 2.1) * .03 * squeeze;
    });
    if (squeeze > .4 && grips < 1) { grips = 1; advDamageAt(tp.x, tp.z, R, 9 * skillDmgMul(), { kb:.4, slow:1 }); puff(tp.x, tp.z, 14, 0x9b6bff); hitFx(.5); }
    if (squeeze > .92 && grips < 2) { grips = 2; advDamageAt(tp.x, tp.z, R, 14 * skillDmgMul(), { kb:1.2, slow:1.4 }); shockwave(tp.x, tp.z, R*1.6); puff(tp.x, tp.z, 20, 0x8a7a66); hitFx(.7); hitStop(.06); }
  }, 'linear', 0, () => { scene.remove(grp); grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); });
  return true;
}
/* 🦊 콘 — 차원 여우 궁극기 (모험판) — battle/skills.js KON_ULT와 같은 정의.
   수인 네온 손 → 붉은 색조·사슬 → 차원 균열에서 거대 여우가 물어버리고 폭발해요. */
let advKonCd = 0;
function castAdvKon() {
  if (!G || !running || mode !== 'FIELD' || modalOpen || buildMode || window.__MB_ON) return false;
  if (advKonCd > 0) { toast(`🦊 콘 · ${advKonCd.toFixed(1)}초 뒤에 다시`); return false; }
  advKonCd = 12;
  const tp = advTargetPoint({ range: 26 }, 0), R = 6.5;
  toast('🦊 콘! 다른 차원의 여우가 와요'); vib('ult'); sfx('hole');
  screenFlash('#ff2a3a', .34, 1.6);
  const grp = new THREE.Group(); grp.position.set(tp.x, 0, tp.z); scene.add(grp);
  const lam = c => new THREE.MeshLambertMaterial({ color: c });
  const bas = (c, op) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op ?? .95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const white = lam(0xf6f1ea), red = lam(0xc22a2a), dark = lam(0x2a1420);
  const mesh = (geo, m, x, y, z, parent) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); (parent || grp).add(q); return q; };
  // 하늘 네온 손 수인
  const hand = new THREE.Group(); hand.position.set(0, R * 2.5, -R * .3); hand.rotation.x = .5; grp.add(hand);
  mesh(new THREE.TorusGeometry(R * .52, .07, 6, 40), bas(0x7ff3ff), 0, 0, 0, hand);
  const handFingers = [];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 - Math.PI / 2, fg = new THREE.Group();
    fg.position.set(Math.cos(a) * R * .5, Math.sin(a) * R * .5, 0); fg.rotation.z = a + Math.PI / 2; hand.add(fg);
    mesh(new THREE.CylinderGeometry(.09, .09, R * .6, 6), bas(i % 2 ? 0xff7ad9 : 0x7ff3ff), 0, R * .3, 0, fg);
    handFingers.push(fg);
  }
  // 사슬 4줄
  const chains = [];
  for (let c = 0; c < 4; c++) {
    const a = c / 4 * Math.PI * 2 + .4, ch = new THREE.Group();
    ch.position.set(Math.cos(a) * R * .95, R * 2.6, Math.sin(a) * R * .95); grp.add(ch);
    for (let i = 0; i < 7; i++) { const lk = mesh(new THREE.TorusGeometry(.22, .06, 5, 12), i % 3 ? lam(0x3a3f4a) : red, 0, -i * R * .24, 0, ch); lk.rotation.y = (i % 2) * Math.PI / 2; }
    chains.push(ch);
  }
  // 차원 균열 포털
  const portal = new THREE.Group(); portal.position.set(0, R * 1.25, -R * 1.35); grp.add(portal);
  const crack = mesh(new THREE.CircleGeometry(R * 1.05, 36), new THREE.MeshBasicMaterial({ color: 0x0a0210, transparent: true, opacity: .97, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0, portal);
  crack.scale.y = 1.25;
  mesh(new THREE.TorusGeometry(R * .92, .1, 6, 44), bas(0xff2a3a), 0, 0, .05, portal).scale.y = 1.2;
  const dc = advDimCrack(R * 1.05, 0xff5a6a); portal.add(dc);   // 🪟 붉은 차원 균열
  const flames = [];   // 🔥 균열 테두리 붉은 불길
  for (let i = 0; i < (calmLevel() === 'quiet' ? 8 : 14); i++) {
    const a = i / 14 * Math.PI * 2;
    const fl = mesh(new THREE.ConeGeometry(R * .13, R * .5, 6), bas(i % 2 ? 0xff5a2a : 0xff2a3a, .75), Math.cos(a) * R * .98, Math.sin(a) * R * 1.22, -.06, portal);
    fl.rotation.z = a - Math.PI / 2; fl.userData = { ph: rnd(0, 6.28) }; flames.push(fl);
  }
  // 거대 여우 머리
  const head = new THREE.Group(); grp.add(head);
  const skull = mesh(new THREE.SphereGeometry(1, 16, 12), white, 0, 0, 0, head); skull.scale.set(R * .62, R * .55, R * .66);
  const snout = mesh(new THREE.ConeGeometry(R * .34, R * .85, 10), white, 0, -R * .12, R * .72, head); snout.rotation.x = Math.PI / 2 + .18;
  mesh(new THREE.SphereGeometry(R * .11, 10, 8), dark, 0, -R * .2, R * 1.08, head);
  for (const sx of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(R * .24, R * .85, 8), white, sx * R * .38, R * .72, -R * .08, head); ear.rotation.z = -sx * .22;
    const tip = mesh(new THREE.ConeGeometry(R * .13, R * .42, 8), red, sx * R * .46, R * 1.08, -R * .08, head); tip.rotation.z = -sx * .22;
    const eye = mesh(new THREE.SphereGeometry(R * .11, 10, 8), bas(0xff2233, 1), sx * R * .3, R * .14, R * .52, head); eye.scale.y = 1.5;
    mesh(new THREE.SphereGeometry(R * .035, 8, 6), bas(0xffffff, 1), sx * R * .3, R * .14, R * .6, head).scale.y = 2.4;   // 하얀 동공
    const brow = mesh(new THREE.BoxGeometry(R * .36, R * .09, R * .06), dark, sx * R * .3, R * .32, R * .5, head); brow.rotation.z = sx * .62;
    const fang = mesh(new THREE.ConeGeometry(R * .08, R * .55, 6), lam(0xffffff), sx * R * .2, -R * .46, R * .78, head); fang.rotation.x = Math.PI;
    for (let i = 0; i < 3; i++) { const msp = mesh(new THREE.ConeGeometry(R * .13, R * .55, 6), i % 2 ? red : white, sx * R * (.58 + i * .1), -R * (.05 + i * .22), -R * .1, head); msp.rotation.z = sx * (1.9 - i * .25); }
  }
  const jaw = new THREE.Group(); jaw.position.set(0, -R * .34, -R * .1); head.add(jaw);
  const jawMesh = mesh(new THREE.ConeGeometry(R * .26, R * .8, 10), white, 0, -R * .08, R * .55, jaw); jawMesh.rotation.x = Math.PI / 2 + .1;
  mesh(new THREE.BoxGeometry(R * .3, R * .05, R * .7), red, 0, -R * .02, R * .5, jaw);
  for (let i = 0; i < 7; i++) {   // 🦷 위턱 이빨 줄
    const tooth = mesh(new THREE.ConeGeometry(R * .04, R * (i % 2 ? .3 : .22), 5), lam(0xffffff), (i - 3) * R * .085, -R * .4, R * (.86 - Math.abs(i - 3) * .045), head);
    tooth.rotation.x = Math.PI;
  }
  for (let i = 0; i < 5; i++) mesh(new THREE.ConeGeometry(R * .035, R * .24, 5), lam(0xffffff), (i - 2) * R * .085, R * .08, R * (.84 - Math.abs(i - 2) * .04), jaw);   // 아래턱 이빨
  const eyeGlow = [];
  for (const sx of [-1, 1]) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff2233, transparent: true, opacity: .6, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.position.set(sx * R * .3, R * .14, R * .62); sp.scale.setScalar(R * .42); head.add(sp); eyeGlow.push(sp);
  }
  let stage = 0;
  tweenTo(0, 1, 3.9, v => {
    const t = v * 3.9, ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, seg = (a, b) => ease((t - a) / (b - a));
    hand.scale.setScalar(Math.max(.01, 1.5 * seg(0, .55) * (1 - seg(1.25, 1.7))));
    hand.rotation.z += .03 + seg(.4, 1.2) * .06;
    handFingers.forEach(fg => { fg.rotation.x = -seg(.35, 1.1) * 1.15; });
    const drop = seg(.5, 1.4), lift = seg(2.8, 3.6);
    chains.forEach((ch, i) => { ch.position.y = R * (2.6 - drop * 1.15 + lift * 1.6); ch.rotation.z = Math.sin(t * 3 + i * 1.7) * .08; });
    portal.scale.setScalar(Math.max(.01, seg(.8, 1.5) * (1 - seg(3.05, 3.8))));
    portal.rotation.z += .012;
    advStepDimCrack(dc, t);
    flames.forEach(fl => { fl.scale.y = .75 + .45 * Math.sin(t * 11 + fl.userData.ph) + .2 * Math.random(); });
    const emerge = seg(1.1, 1.8), lunge = seg(1.8, 2.05), retreat = seg(2.7, 3.5);
    head.position.set(0, R * (1.25 - emerge * .35 - lunge * .42 + retreat * .55), -R * 1.35 + emerge * R * .75 + lunge * R * .62 - retreat * R * 1.5);
    head.scale.setScalar(Math.max(.01, (.35 + emerge * .75) * (1 - retreat * .75) * 1.85));   // 콘 머리 크게
    head.rotation.x = .25 + lunge * .5 - retreat * .3;
    jaw.rotation.x = (seg(1.45, 1.95) * (1 - seg(2.0, 2.14)) + seg(2.55, 2.8) * .7 * (1 - retreat)) * .85;
    eyeGlow.forEach(sp => { const flare = .45 + lunge * .9; sp.material.opacity = Math.min(1, flare) * emerge; sp.scale.setScalar(R * (.36 + flare * .3)); });
    if (t >= 2.08 && stage < 1) {   // 물어버리는 순간
      stage = 1; advDamageAt(tp.x, tp.z, 11, 26 * skillDmgMul(), { kb: 1.4, slow: 1.2 });
      puff(tp.x, tp.z, 26, 0xff5a3a); puff(tp.x, tp.z, 14, 0x8a7a66); shockwave(tp.x, tp.z, 8); hitFx(.9); hitStop(.07); vib('ult');
    }
    if (t >= 2.55 && stage < 2) {   // 폭발·지형 불태우기
      stage = 2; advDamageAt(tp.x, tp.z, 11, 18 * skillDmgMul(), { kb: 1.8 });
      glowAt(tp.x, 1.2, tp.z, 16, 0xff5030, .55); puff(tp.x, tp.z, 30, 0xff7a24); puff(tp.x, tp.z, 16, 0x4a3a30);
      shockwave(tp.x, tp.z, 11); igniteAt(tp.x, tp.z); igniteAt(tp.x + 2, tp.z + 1); igniteAt(tp.x - 2, tp.z - 1);
      screenFlash('#ff6a4a', .4, .5); hitFx(1); hitStop(.08);
    }
  }, 'linear', 0, () => { scene.remove(grp); grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); });
  return true;
}

/* 🕳️ 싱크홀 포털 (모험판) — battle/vfx.js와 같은 균열 언어.
   바닥·하늘 포털 쌍으로 적이 3회 낙하 루프, 회차마다 낙하 데미지 증가. 도형만·입자 상한. */
function castAdvSinkhole() {
  if (!G || !running || mode !== 'FIELD' || modalOpen || buildMode || window.__MB_ON) return false;
  if (advSinkCd > 0) { toast(`🕳️ 싱크홀 · ${advSinkCd.toFixed(1)}초 뒤에 다시`); return false; }
  advSinkCd = 6;
  const tp = advTargetPoint({ range: 26 }, 0), R = 5.2, skyY = R * 3.1;
  toast('🕳️ 싱크홀 포털! 바닥과 하늘에 균열이 열려요'); vib('ult'); sfx('hole');
  const grp = new THREE.Group(); grp.position.set(tp.x, 0, tp.z); scene.add(grp);
  const bas = (c, op, add) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: add === false ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const hole = new THREE.Mesh(new THREE.CircleGeometry(R, 36), bas(0x07030f, .98, false));
  hole.rotation.x = -Math.PI / 2; hole.position.y = .06; grp.add(hole);
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.RingGeometry(R * (.72 - i * .2), R * (.8 - i * .2), 40), bas(i % 2 ? 0xb06bff : 0x7fe8ff, .9 - i * .18));
    r.rotation.x = -Math.PI / 2; r.position.y = .1 + i * .07; grp.add(r); rings.push(r);
  }
  // 하늘 포털 + 찢어진 톱니 가장자리 (공유 개념, 메시 소수)
  const sky = new THREE.Group(); sky.position.y = skyY; grp.add(sky);
  const skyHole = new THREE.Mesh(new THREE.CircleGeometry(R * .8, 36), bas(0x07030f, .96, false));
  skyHole.rotation.x = Math.PI / 2; sky.add(skyHole);
  for (let i = 0; i < 2; i++) {
    const r = new THREE.Mesh(new THREE.RingGeometry(R * (.58 - i * .16), R * (.66 - i * .16), 40), bas(i ? 0xb06bff : 0xffffff, .9 - i * .2));
    r.rotation.x = Math.PI / 2; r.position.y = -.1 - i * .08; sky.add(r); rings.push(r);
  }
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    for (const [yy, rr] of [[.18, R * 1.02], [skyY, R * .82]]) {
      const tooth = new THREE.Mesh(new THREE.OctahedronGeometry(R * .13, 0), bas(i % 2 ? 0xffffff : 0x8fd8ff, .92));
      tooth.scale.y = 2.4; tooth.position.set(Math.cos(a) * rr, yy, Math.sin(a) * rr); tooth.rotation.z = i % 2 ? .5 : -.5; grp.add(tooth);
    }
  }
  const arms = new THREE.Group(); grp.add(arms);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(R * .85, .09, R * .16), bas(i % 2 ? 0x9b6bff : 0x3a7bff, .7));
    const a = i / 4 * Math.PI * 2;
    arm.position.set(Math.cos(a) * R * .55, .2, Math.sin(a) * R * .55); arm.rotation.y = -a + .7; arms.add(arm);
  }
  const loopers = [];
  for (let i = 0; i < 7; i++) {
    const st = new THREE.Mesh(new THREE.OctahedronGeometry(R * .07, 0), bas(i % 3 ? 0xbfd9ff : 0xffffff, .95));
    grp.add(st); loopers.push({ m: st, a: rnd(0, 6.28), ph: i / 7 });
  }
  const caught = mons.filter(m => !m.dead && m.obj && Math.hypot(m.obj.position.x - tp.x, m.obj.position.z - tp.z) <= 6.8);
  const events = [[.62,'s',1],[1.72,'d',1],[2.42,'s',2],[3.52,'d',2],[4.22,'s',3],[5.32,'d',3]];
  let stage = 0;
  tweenTo(0, 1, 6.1, v => {
    const t = v * 6.1, ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, seg = (a, b) => ease((t - a) / (b - a));
    const open = seg(0, .55) * (1 - seg(5.5, 6.0));
    grp.scale.set(Math.max(.01, open), 1, Math.max(.01, open));
    arms.rotation.y -= .06; sky.rotation.y += .03;
    rings.forEach((r, i) => { r.rotation.z += (i % 2 ? -.07 : .05); });
    for (const lp of loopers) {
      const k = (t * .42 + lp.ph) % 1;
      lp.a += .05;
      const rr = R * (.25 + .55 * Math.sin(k * Math.PI));
      lp.m.position.set(Math.cos(lp.a) * rr, Math.max(.25, (k < .5 ? k * 2 : (1 - (k - .5) * 2)) * skyY), Math.sin(lp.a) * rr);
      lp.m.rotation.x += .12;
    }
    if (t > .3 && t < 5.5 && Math.random() < .45) puff(tp.x + rnd(-R, R), tp.z + rnd(-R, R), 1, Math.random() < .5 ? 0xb06bff : 0x7fe8ff);
    while (stage < events.length && t >= events[stage][0]) {
      const [, kind, loop] = events[stage]; stage++;
      if (kind === 's') {
        hitFx(.5 + loop * .15); shockwave(tp.x, tp.z, R * 1.3);
        for (const m of caught) { if (!m.dead) { m.obj.position.x = tp.x + rnd(-1, 1); m.obj.position.z = tp.z + rnd(-1, 1); m.obj.visible = false; } }
      } else {
        for (const m of caught) {
          if (m.dead) continue;
          m.obj.visible = true; m.obj.position.y = 13;
          const dmg = [7, 11, 18][loop - 1] * skillDmgMul() * bossDmgMul(m);
          tweenTo(13, 0, .62 - loop * .1, vv => { m.obj.position.y = vv; }, 'in', 0, () => {
            m.obj.position.y = 0;
            hitEnemy(m, dmg, { kb: loop >= 3 ? 1.8 : .8, slow: 1 });
          });
        }
        advDamageAt(tp.x, tp.z, 6.8, (loop >= 3 ? 9 : 4) * skillDmgMul(), { kb: 1.2 });
        glowAt(tp.x, 1, tp.z, 12 + loop * 2, 0xb06bff, .5); puff(tp.x, tp.z, 14 + loop * 6, 0x8a7a66);
        shockwave(tp.x, tp.z, 7 + loop * 1.5); hitFx(.6 + loop * .2); vib('ult');
        if (loop >= 3) { screenFlash('#b06bff', .3, .4); hitStop(.07); }
      }
    }
  }, 'linear', 0, () => { scene.remove(grp); grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); });
  return true;
}
/* 🗡️ 베기 균열 (모험판) — 참격이 은하 균열로 열리고 톱니 흰 외곽선·별 스파크.
   battle/vfx.js와 같은 균열 언어, 도형 소수·입자 상한으로 쾌적하게. */
function castAdvBigSlash() {
  if (!G || !running || mode !== 'FIELD' || modalOpen || buildMode || window.__MB_ON) return false;
  if (advSlashCd > 0) { toast(`🗡️ 베기 · ${advSlashCd.toFixed(1)}초 뒤에 다시`); return false; }
  advSlashCd = 5;
  const tp = advTargetPoint({ range: 26 }, 0), R = 6;
  toast('🗡️ 베기 균열! 공간을 갈라요'); vib('ult'); sfx('wave');
  const grp = new THREE.Group(); grp.position.set(tp.x, 2.2, tp.z); scene.add(grp);
  const bas = (c, op) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const cuts = [];
  for (let c = 0; c < 2; c++) {
    const cut = new THREE.Group();
    const glow = new THREE.Mesh(new THREE.BoxGeometry(R * 2.9, R * .62, .05), bas(0x4a3fd8, .26)); cut.add(glow);
    const galaxy = new THREE.Mesh(new THREE.CircleGeometry(R * .5, 28), bas(c ? 0x7a3cff : 0x2a6bff, .55));
    galaxy.scale.set(2.9, .68, 1); cut.add(galaxy);
    const core = new THREE.Mesh(new THREE.BoxGeometry(R * 2.7, R * .09, .08), bas(0xffffff, .98)); cut.add(core);
    for (let i = 0; i < 8; i++) {
      const tooth = new THREE.Mesh(new THREE.OctahedronGeometry(R * .11, 0), bas(i % 2 ? 0xffffff : 0x9fd8ff, .95));
      tooth.scale.y = 2.2;
      tooth.position.set((i / 7 - .5) * R * 2.6, (i % 2 ? 1 : -1) * R * .3, .03);
      tooth.rotation.z = i % 2 ? .55 : -.55; cut.add(tooth);
    }
    for (let i = 0; i < 3; i++) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(R * (1.4 + i * .5), R * .04, .03), bas(i % 2 ? 0x7fe8ff : 0xb98cff, .75));
      line.position.set((i - 1) * R * .4, (i - 1) * R * .52, -.02); cut.add(line);
    }
    cut.rotation.z = c ? -.72 : .72; cut.visible = false; cut.userData.galaxy = galaxy; grp.add(cut); cuts.push(cut);
  }
  const vortex = new THREE.Mesh(new THREE.CircleGeometry(R * .45, 28), bas(0x6a4cff, .45));
  grp.add(vortex);
  const seamV = new THREE.Mesh(new THREE.BoxGeometry(.14, R * 1.7, .08), bas(0x9fd8ff, .9)); seamV.visible = false; grp.add(seamV);
  const seamH = new THREE.Mesh(new THREE.BoxGeometry(R * 1.9, .14, .08), bas(0xb98cff, .9)); seamH.visible = false; grp.add(seamH);
  let stage = 0;
  tweenTo(0, 1, 2.1, v => {
    const t = v * 2.1;
    cuts.forEach((cut, c) => {
      const a = c ? .42 : .05, k = clamp((t - a) / .34, 0, 1);
      cut.visible = t >= a && t < a + 1.05;
      if (!cut.visible) return;
      const openK = Math.sin(clamp((t - a) / 1.05, 0, 1) * Math.PI);
      cut.position.set((c ? 1 : -1) * (k - .5) * R * .9, R * .3 - k * R * .2, 0);
      cut.scale.set(.55 + k * .6, (.55 + k * .6) * (.35 + openK * .9), 1);
      cut.userData.galaxy.rotation.z += c ? -.07 : .07;
      cut.children.forEach(ch => { if (ch.userData.o0 === undefined) ch.userData.o0 = ch.material.opacity; ch.material.opacity = ch.userData.o0 * (1 - Math.max(0, (t - a - .55) / .5) * .85); });
      if (Math.random() < .5) puff(tp.x + rnd(-R, R) * .9, tp.z + rnd(-1, 1), 1, Math.random() < .5 ? 0xffffff : 0x7fe8ff);
    });
    vortex.rotation.z -= .1;
    const vk = Math.min(1, t / .3) * (t > 1.3 ? Math.max(0, 1 - (t - 1.3) / .7) : 1);
    vortex.scale.setScalar(Math.max(.01, vk)); vortex.material.opacity = .45 * vk;
    if (t >= .3 && stage < 1) { stage = 1; seamV.visible = true; hitFx(.5); }
    if (t >= .68 && stage < 2) {
      stage = 2; seamH.visible = true;
      advDamageAt(tp.x, tp.z, 8.5, 18 * skillDmgMul(), { kb: 3.6 });
      glowAt(tp.x, 1.4, tp.z, 15, 0x8a7bff, .5); puff(tp.x, tp.z, 20, 0xffffff); puff(tp.x, tp.z, 10, 0x7fe8ff);
      shockwave(tp.x, tp.z, 10); screenFlash('#8a7bff', .32, .35); hitFx(.95); hitStop(.08); vib('ult');
    }
    const fade = t > 1.25 ? Math.max(0, 1 - (t - 1.25) / .8) : 1;
    seamV.material.opacity = .9 * fade; seamH.material.opacity = .9 * fade;
  }, 'linear', 0, () => { scene.remove(grp); grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); });
  return true;
}
/* 🎙️ 음성 공격 (모험) — battle/voice.js 공유 모듈, 스킬 이름을 말하면 발동 */
function paintAdvVoice() {
  const b = $('advMic'); if (!b) return;
  const st = advVoice ? advVoice.state() : { status: 'idle' };
  const on = !!(advVoice && advVoice.on);
  b.style.background = on ? 'rgba(210,58,74,.85)' : (st.status === 'denied' || st.status === 'unsupported' || st.status === 'error') ? 'rgba(160,84,30,.85)' : '';
  const sm = b.querySelector('small');
  if (sm) sm.textContent = on && st.lastMatch ? st.lastMatch.label : on ? '듣는 중' : st.status === 'requesting' ? '권한…' : (st.status === 'denied' || st.status === 'unsupported' || st.status === 'error') ? '재시도' : '음성';
}

/* 🔟 핵심 스킬 14종 (모험) — 음성 결계·1~13번, 연습장·1:1과 같은 스킬 */
const ADV_TEN = ['fire','frost','meteor','blackhole','voidgrip','kon','sinkhole','bigslash','aptdrop','tidal','runebeam','firewave','terra','shadow'];
let advKiCells = 3, advDomainUsed = 0, advKiCombo = 0;   // 영역전개 한 게임 두 번   // 1:1과 동기화: 기 75 시작 = 3칸 (100=4칸), 자연 회복   // 💀 영역전개 조건: 기 모으기로 칸 4개 다
const advTenCd = {};
/* 🛡️ 결계 (모험) — 3.5초 동안 모든 데미지를 막아요 */
function castAdvShadow(){
  if(!G||!running||window.__MB_ON) return false;
  const now=performance.now(); if((advTenCd.shadow||0)>now){toast('🌑 그림자 이동 · 쿨타임 중');return false;} advTenCd.shadow=now+4000;
  const tp=advTargetPoint({range:26},0), ox=px, oz=pz;
  const dx=tp.x-ox, dz=tp.z-oz, L=Math.hypot(dx,dz)||1;
  for(let i=0;i<5;i++){ const x=ox+dx*i/4, z=oz+dz*i/4; advCleanFx(x,z,i%2?0x8a5cff:0x1a1030,true); puff(x,z,16,i%2?0xb98cff:0x2a1a4a); glowAt(x,1.1,z,4.5,0x8a5cff,.55); }
  px=clamp(tp.x+dx/L*2.2,-LIM,LIM); pz=clamp(tp.z+dz/L*2.2,-LIM,LIM); rotY=Math.atan2(tp.x-px,tp.z-pz);
  toast('🌑 18번 그림자 이동!'); sfx('skill'); vib('ult'); screenFlash('#8a5cff',.32,.3); shockwave(tp.x,tp.z,7);
  if(window.mangaSfx)mangaSfx('스윽… 서걱!');
  setTimeout(()=>{ advDamageAt(tp.x,tp.z,4.2,54*skillDmgMul(),{kb:2.0}); puff(tp.x,tp.z,36,0xb98cff); glowAt(tp.x,1.4,tp.z,7,0x8a5cff,.8); },160);
  return true;
}
function castAdvBarrier() {
  if (!G || !running || window.__MB_ON) return false;
  const now = performance.now();
  if ((advTenCd.barrier || 0) > now) { toast(`🛡️ 결계 · ${Math.ceil((advTenCd.barrier - now) / 1000)}초 뒤`); return false; }
  advTenCd.barrier = now + 8000;
  advBarrierUntil = now + 3500;
  toast('🛡️ 결계! 3.5초 동안 데미지를 막아요'); sfx('hole'); vib('skill');
  const grp = new THREE.Group(); scene.add(grp);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.7, 20, 14), new THREE.MeshBasicMaterial({ color: 0x57b6ff, transparent: true, opacity: .18, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.76, 1), new THREE.MeshBasicMaterial({ color: 0xbfeaff, wireframe: true, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending }));
  grp.add(dome, wire);
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.9 + i * .45, .07, 6, 44), new THREE.MeshBasicMaterial({ color: [0x9fe4ff, 0xffd27a, 0xffffff][i], transparent: true, opacity: .95, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    r2.rotation.x = Math.PI / 2; r2.position.y = -1 + i * .18; grp.add(r2); rings.push(r2);
  }
  advCleanFx(px, pz, 0x57b6ff, true);
  glowAt(px, py + 1.2, pz, 6, 0x57b6ff, .6); shockwave(px, pz, 5);
  let t = 0;
  const iv = setInterval(() => {
    t += .05;
    grp.position.set(px, py + 1.05, pz);
    wire.rotation.y += .09; wire.rotation.x += .04;
    rings.forEach((r2, i) => { r2.rotation.z += (i % 2 ? -.12 : .09); const s = 1 + Math.sin(t * 7 + i) * .05; r2.scale.setScalar(s); });
    const fade = t > 3.0 ? Math.max(0, 1 - (t - 3.0) / .5) : Math.min(1, t / .18);
    dome.material.opacity = .18 * fade; wire.material.opacity = .55 * fade;
    rings.forEach((r2) => { r2.material.opacity = .95 * fade; });
    if (t >= 3.5) { clearInterval(iv); scene.remove(grp); toast('🛡️ 결계가 풀렸어요'); }
  }, 50);
  return true;
}
function castAdvAptDrop() {
  if (!G || !running || window.__MB_ON) return false;
  const now = performance.now();
  if ((advTenCd.aptdrop || 0) > now) { toast(`🏢 아파트 낙하 · ${Math.ceil((advTenCd.aptdrop - now) / 1000)}초 뒤`); return false; }
  advTenCd.aptdrop = now + 8000;
  const tp = advTargetPoint({ range: 26 }, 0);
  toast('🏢 9번 아파트 낙하!'); sfx('meteor'); vib('ult');
  const apt = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(7, 15, 5), new THREE.MeshLambertMaterial({ color: 0xe8ddc8 })); apt.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(7.4, 1.2, 5.4), new THREE.MeshLambertMaterial({ color: 0x8a4a3a })); roof.position.y = 8; apt.add(roof);
  for (let r2 = 0; r2 < 6; r2++) for (let c2 = 0; c2 < 4; c2++) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(1, 1.4, .1), new THREE.MeshLambertMaterial({ color: (r2 + c2) % 3 ? 0x3a6a9a : 0xffe9a8 }));
    w.position.set(-2.6 + c2 * 1.75, -6 + r2 * 2.4, 2.55); apt.add(w);
  }
  apt.position.set(tp.x, 34, tp.z); apt.rotation.z = .16; scene.add(apt);
  glowAt(tp.x, .4, tp.z, 9, 0xff8a3a, .7); shockwave(tp.x, tp.z, 8);
  tweenTo(34, 6.2, .95, v => { apt.position.y = v; apt.rotation.z = .16 * Math.max(0, (v - 6.2) / 28); }, 'in', .45, () => {
    advDamageAt(tp.x, tp.z, 10.5, 46 * skillDmgMul(), { kb: 2.2, ground: true }); puff(tp.x, tp.z, 60, 0xd8c8ae); glowAt(tp.x, 2, tp.z, 13, 0xff8a3a, .8);
    shockwave(tp.x, tp.z, 15); screenFlash('#ffd9a0', .4, .4); hitFx(1); vib('ult');
    tweenTo(6.2, -4, 1.1, v => { apt.position.y = v; apt.rotation.x += .004; }, 'in', .5, () => scene.remove(apt));
  });
  return true;
}
function castAdvTidal() {
  if (!G || !running || window.__MB_ON) return false;
  const now = performance.now();
  if ((advTenCd.tidal || 0) > now) { toast(`🌊 차원 파도 · ${Math.ceil((advTenCd.tidal - now) / 1000)}초 뒤`); return false; }
  advTenCd.tidal = now + 8000;
  const tp = advTargetPoint({ range: 26 }, 0);
  toast('🌊 10번 차원 파도!'); sfx('hole'); vib('ult');
  const grp = new THREE.Group(); grp.position.set(tp.x, 0, tp.z); scene.add(grp);
  const rings = [];
  for (let i = 0; i < 6; i++) {
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(3.4 - i * .35, .28, 6, 36), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xbff2ff : 0x1a9fff, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false }));
    r2.rotation.x = Math.PI / 2; r2.position.y = .5 + i * 1.5; grp.add(r2); rings.push(r2);
  }
  const foam = new THREE.Mesh(new THREE.RingGeometry(.3, 1, 40), new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  foam.rotation.x = -Math.PI / 2; foam.position.y = .12; grp.add(foam);
  glowAt(tp.x, 2, tp.z, 12, 0x1a9fff, .7); shockwave(tp.x, tp.z, 11); screenFlash('#9fe8ff', .3, .35);
  let t = 0;
  const iv = setInterval(() => {
    t += .05; grp.rotation.y += .45; foam.scale.setScalar(2 + t * 6);
    rings.forEach((r2, i) => { r2.rotation.z += .3 + i * .08; r2.scale.setScalar(.4 + Math.min(1, t / .7) * .9); });
    puff(tp.x + rnd(-4, 4), tp.z + rnd(-4, 4), 4, 0x9fe8ff);
    if (t > 1.1 && t < 1.2) advDamageAt(tp.x, tp.z, 11, 38 * skillDmgMul(), { kb: 2.6, slow: 1.2, ground: true });
    if (t >= 2.2) { clearInterval(iv); scene.remove(grp); }
  }, 50);
  return true;
}
/* 🌟11 에너지파 · 🔥12 화염 파도 · 🌍13 지형 가르기 (모험) */
function castAdvExtra(key) {
  if (!G || !running || window.__MB_ON) return false;
  const meta = { runebeam: [11, '🌟', '에너지파', 7000, 0xd6b8ff, 40], firewave: [12, '🔥', '화염 파도', 7000, 0xffa04a, 38], terra: [13, '🌍', '지형 가르기', 8000, 0xffa04a, 44] }[key];
  const now = performance.now();
  if ((advTenCd[key] || 0) > now) { toast(`${meta[1]} ${meta[2]} · ${Math.ceil((advTenCd[key] - now) / 1000)}초 뒤`); return false; }
  advTenCd[key] = now + meta[3];
  const tp = advTargetPoint({ range: 26 }, 0);
  toast(`${meta[1]} ${meta[0]}번 ${meta[2]}!`); sfx('hole'); vib('ult');
  if (key === 'runebeam') {
    // 🌟 에너지파(모험): 양손 모아 차징 → 굵은 빔 + 반동. 빔 길 위 적 투사체는 상쇄돼요.
    const from = muzzle(), to = new THREE.Vector3(tp.x, 1.1, tp.z);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(.42, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false }));
    orb.position.copy(from); scene.add(orb); glowAt(from.x, from.y, from.z, 3.2, 0xd6b8ff, .8);
    toast('🌟 에너지파 차징… 양손을 모아요!');
    tweenTo(.42, 1.05, .65, v => { orb.scale.setScalar(v); orb.position.copy(muzzle()); }, 'out', 0, () => {
      scene.remove(orb); orb.geometry.dispose(); orb.material.dispose();
      const dir = to.clone().sub(from), len = Math.max(1, dir.length()); dir.normalize();
      vx -= dir.x * 7.5; vz -= dir.z * 7.5; hitFx(.65); screenFlash('#d6b8ff', .28, .35);
      const beamGrp = new THREE.Group(); scene.add(beamGrp);
      const mkBeam = (r, col, op) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.25, len, 14, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.position.copy(from).lerp(to, .5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), dir); beamGrp.add(m); return m; };
      const outer = mkBeam(.85, 0x8a5cff, .62), coreB = mkBeam(.42, 0xffffff, .96);
      for (let i = 1; i <= 4; i++) { const ringM = new THREE.Mesh(new THREE.TorusGeometry(.95 + i * .16, .07, 6, 28), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffffff : 0xd6b8ff, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false })); ringM.position.copy(from).lerp(to, i / 5); ringM.lookAt(to); beamGrp.add(ringM); }
      let clashed = 0;
      for (let i = projs.length - 1; i >= 0; i--) { const pr = projs[i]; if (!pr.toPlayer) continue; const pp = pr.sp.position; const tt = clamp((pp.x - from.x) * dir.x + (pp.z - from.z) * dir.z, 0, len); const cx = from.x + dir.x * tt, cz = from.z + dir.z * tt; if (Math.hypot(pp.x - cx, pp.z - cz) < 2.3) { puff(pp.x, pp.z, 26, 0x9fe8ff); scene.remove(pr.sp); pr.sp.material.dispose(); pr.tx.dispose(); projs.splice(i, 1); clashed++; } }
      if (clashed) popup(tp.x, 2.4, tp.z, '💥 빔 상쇄!', '#fff3b0');
      glowAt(tp.x, 1.4, tp.z, 12, 0xd6b8ff, .8); shockwave(tp.x, tp.z, 11); puff(tp.x, tp.z, 42, 0xd6b8ff);
      advDamageAt(tp.x, tp.z, 9, meta[5] * skillDmgMul(), { kb: 2.8, ground: false });
      tweenTo(1, 0, .55, v => { outer.material.opacity = .62 * v; coreB.material.opacity = .96 * v; beamGrp.scale.set(1, 1, 1); }, 'out', .25, () => { scene.remove(beamGrp); beamGrp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); });
    });
    return true;
  }
  const grp = new THREE.Group(); grp.position.set(tp.x, 0, tp.z); scene.add(grp);
  const layers = [];
  if (key === 'runebeam') {
    for (let i = 0; i < 3; i++) {
      const r2 = new THREE.Mesh(new THREE.TorusGeometry(2.6 + i * 1.15, .16, 6, 40), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffd27a : 0xb89bff, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false }));
      r2.rotation.x = Math.PI / 2.6; r2.position.y = 13; grp.add(r2); layers.push(r2);
    }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.6, 13, 18, 1, true), new THREE.MeshBasicMaterial({ color: 0xd6b8ff, transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 6.5; beam.visible = false; grp.add(beam); layers.push(beam);
  } else if (key === 'firewave') {
    for (let i = 0; i < 6; i++) {
      const sh = new THREE.Mesh(new THREE.TorusGeometry(3.2 + i * .5, .5, 6, 24, Math.PI * .85), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffd27a : 0xff5a2a, transparent: true, opacity: .6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      sh.position.set(0, 2.4, -7 + i * 2.4); grp.add(sh); layers.push(sh);
    }
  } else {
    const cols = [0x7a9a4a, 0x8a6a3a, 0x6a4a2a, 0x4a3a2a, 0x2e241c];
    const glow = new THREE.Mesh(new THREE.BoxGeometry(.6, .12, 21), new THREE.MeshBasicMaterial({ color: 0xff5a2a, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.y = .07; grp.add(glow); layers.push(glow);
    for (const side of [-1, 1]) for (let i = 0; i < cols.length; i++) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(11 - i * 1.2, .55 - i * .06, 21), new THREE.MeshLambertMaterial({ color: cols[i] }));
      slab.position.set(side * (5.5 - i * .6), .28 - i * .5, 0);
      slab.userData = { side, i, w: 11 - i * 1.2, y0: slab.position.y };
      grp.add(slab); layers.push(slab);
    }
  }
  glowAt(tp.x, 2, tp.z, 12, meta[4], .75); shockwave(tp.x, tp.z, 12);
  let t = 0, hit1 = false, hit2 = false;
  const dur = key === 'terra' ? 4.2 : 2.7;
  const iv = setInterval(() => {
    t += .05;
    if (key === 'runebeam') {
      layers.forEach((r2, i) => { if (i < 3) { r2.rotation.z += .14 * (i % 2 ? -1 : 1); r2.scale.setScalar(Math.min(1, t / .55) * 1.3); } else r2.visible = t > .75 && t < 1.85; });
    } else if (key === 'firewave') {
      layers.forEach((sh, i) => { sh.position.z = -7 + i * 2.4 + Math.min(1, t / .85) * 9; sh.rotation.z += .12; sh.material.opacity = .6 * Math.min(1, t / .5) * (t > 2.2 ? Math.max(0, 1 - (t - 2.2) / .5) : 1); });
    } else {
      const open = Math.min(1, t / .8) * (t > 3.3 ? Math.max(0, 1 - (t - 3.3) / .8) : 1);
      layers.forEach((L) => {
        if (!L.userData.side) { L.scale.x = .2 + open * 5; return; }
        const u = L.userData;
        L.position.x = u.side * (u.w / 2 + open * (3 + u.i * .5));
        L.position.y = u.y0 - open * u.i * .14;
        L.rotation.z = -u.side * open * (.16 + u.i * .05);
      });
    }
    puff(tp.x + rnd(-5, 5), tp.z + rnd(-5, 5), 4, meta[4]);
    if (t >= .85 && !hit1) { hit1 = true; advDamageAt(tp.x, tp.z, 11, meta[5] * skillDmgMul(), { kb: 2.4, slow: key === 'terra' ? 1.2 : .6, ground: key !== 'runebeam' }); shockwave(tp.x, tp.z, 15); hitFx(1); }
    if (t >= 1.7 && !hit2) { hit2 = true; advDamageAt(tp.x, tp.z, 10, meta[5] * .55 * skillDmgMul(), { kb: 1.8, ground: key !== 'runebeam' }); }
    if (t >= dur) { clearInterval(iv); scene.remove(grp); if (key === 'terra') toast('🌍 지형이 원래대로 복구됐어요'); }
  }, 50);
  return true;
}
/* 💀 영역전개 (모험) — 기 칸 4개 다에서만, 하늘이 조각나고 거대 해골이 물어 으깨요 */
const ADV_DOMAIN_RANGE = 28;
function castAdvDomainUlt() {
  if (!G || !running || window.__MB_ON) return false;
  if (advDomainUsed >= 2) { toast('💀 영역전개는 한 게임에 두 번만 쓸 수 있어요 (남은 0회)'); vib('skill'); paintAdvDomainBtn(); return false; }
  const _near = nearestMon(ADV_DOMAIN_RANGE);
  if (!_near) { const _any = nearestMon(999); toast(_any ? `💀 상대가 사거리 밖이에요 (${Math.round(Math.hypot(_any.obj.position.x-px,_any.obj.position.z-pz))}m / 사거리 ${ADV_DOMAIN_RANGE}m) — 가까이 가서 써요 · 남은 ${2-advDomainUsed}회` : '💀 사거리 안에 상대가 없어요'); vib('skill'); return false; }
  if (advKiCells < 4) { toast(`💀 영역전개는 기 칸 4개 다에서 열려요 (지금 ${Math.floor(advKiCells)}칸) — 기 모으기로 채워요`); vib('skill'); return false; }
  const now = performance.now();
  if ((advTenCd.domain || 0) > now) { toast(`💀 영역전개 · ${Math.ceil((advTenCd.domain - now) / 1000)}초 뒤`); return false; }
  advTenCd.domain = now + 30000; advKiCells = 0; advKiCombo = 0; advDomainUsed++; paintAdvDomainBtn();
  const tp = advTargetPoint({ range: 28 }, 0);
  toast('💀 영역전개!'); window.mangaFx && mangaFx('영역전개',1); if(window.mangaLine)mangaLine('나: “하늘이 조각나는 걸 봐라!”'); sfx('hole'); vib('ult'); screenFlash('#2a0512', .55, .9);
  const advCls = (G && G.cls) || profile.cls || 'mage';
  if (advCls === 'archer' || advCls === 'warrior') {
    const grp2 = new THREE.Group(); grp2.position.set(tp.x, 0, tp.z); scene.add(grp2);
    const dome2 = new THREE.Mesh(new THREE.SphereGeometry(48, 20, 12), new THREE.MeshBasicMaterial({ color: advCls === 'archer' ? 0x061826 : 0x160806, transparent: true, opacity: .88, side: THREE.BackSide, depthWrite: false }));
    dome2.position.y = 6; grp2.add(dome2);
    const rings2 = [];
    for (let i = 0; i < 5; i++) {
      const mr = new THREE.Mesh(new THREE.TorusGeometry(10 + i * 3.2, .16, 5, 44), new THREE.MeshBasicMaterial({ color: advCls === 'archer' ? [0x9fe4ff, 0xffffff, 0xffd27a][i % 3] : [0xffd27a, 0xff5a2a, 0xffffff][i % 3], transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false }));
      mr.rotation.x = Math.PI / 2; mr.position.y = advCls === 'archer' ? 26 - i * 3 : .3 + i * .12; grp2.add(mr); rings2.push(mr);
    }
    const pieces = [];
    if (advCls === 'archer') {
      for (let i = 0; i < 34; i++) {
        const h = new THREE.Mesh(new THREE.ConeGeometry(.55, 3.4, 6), new THREE.MeshBasicMaterial({ color: i % 3 ? 0xdff6ff : 0xffffff, transparent: true, opacity: .95 }));
        h.rotation.x = Math.PI; h.userData = { x: rnd(-11, 11), z: rnd(-11, 11), delay: rnd(.5, 3), speed: rnd(17, 27) };
        h.visible = false; grp2.add(h); pieces.push(h);
      }
    } else {
      for (const sx of [-1, 1]) {
        const half = new THREE.Group(); grp2.add(half);
        const top = new THREE.Mesh(new THREE.BoxGeometry(26, 2.4, 34), new THREE.MeshLambertMaterial({ color: 0x6a7a4a })); top.position.set(sx * 13, -1.2, 0); half.add(top);
        const soil = new THREE.Mesh(new THREE.BoxGeometry(26, 5, 34), new THREE.MeshLambertMaterial({ color: 0x3a2418 })); soil.position.set(sx * 13, -4.8, 0); half.add(soil);
        const edge = new THREE.Mesh(new THREE.BoxGeometry(2, 14, 34), new THREE.MeshLambertMaterial({ color: 0x0a0505 })); edge.position.set(sx * .8, -6, 0); half.add(edge);
        half.userData.sx = sx; pieces.push(half);
      }
      const voidBox = new THREE.Mesh(new THREE.BoxGeometry(1, 18, 35), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .96 }));
      voidBox.position.y = -6; grp2.add(voidBox); pieces.push(voidBox);
    }
    let t2 = 0, stage2 = 0;
    const iv2 = setInterval(() => {
      t2 += .05;
      rings2.forEach((mr, i) => { mr.rotation.z += (i % 2 ? -.06 : .045); });
      const split = Math.min(1, Math.max(0, (t2 - .55) / .9)) * (1 - Math.min(1, Math.max(0, (t2 - 3.55) / .9)));
      if (advCls === 'archer') pieces.forEach((h) => { const lt = t2 - h.userData.delay; h.visible = lt > 0 && lt < 1.15; if (h.visible) h.position.set(h.userData.x, 27 - lt * h.userData.speed, h.userData.z); });
      else pieces.forEach((pc) => { if (pc.userData.sx) { pc.position.x = pc.userData.sx * split * 9.5; pc.rotation.z = pc.userData.sx * split * .16; } else pc.scale.x = 1 + split * 17; });
      const hits = advCls === 'archer' ? [1.15, 1.85, 2.55, 3.25] : [1, 2.4];
      hits.forEach((at, i) => {
        if (t2 >= at && stage2 < i + 1) {
          stage2 = i + 1;
          advDamageAt(tp.x, tp.z, 14, (advCls === 'archer' ? 30 : i === 0 ? 72 : 36) * skillDmgMul(), { kb: 2.2, slow: 1.2 });
          puff(tp.x, tp.z, 50, advCls === 'archer' ? 0xdff6ff : 0xff8a3a); glowAt(tp.x, 3, tp.z, 15, advCls === 'archer' ? 0x9fe4ff : 0xff8a3a, .9); shockwave(tp.x, tp.z, 17); hitFx(1.1); vib('ult');
          if (i === 0) toast(advCls === 'archer' ? '🏹 하늘 소용돌이에서 우박이 쏟아져요!' : '⚔️ 지형이 반으로 갈라져 검게 그을려요!');
        }
      });
      if (t2 >= 4.6) { clearInterval(iv2); scene.remove(grp2); toast(advCls === 'warrior' ? '🌍 갈라진 지형이 원래대로 복구됐어요' : '🌤️ 하늘이 원래대로 돌아왔어요'); }
    }, 50);
    return true;
  }
  const grp = new THREE.Group(); grp.position.set(tp.x, 0, tp.z); scene.add(grp);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(46, 20, 12), new THREE.MeshBasicMaterial({ color: 0x14041f, transparent: true, opacity: .82, side: THREE.BackSide, depthWrite: false }));
  dome.position.y = 6; grp.add(dome);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * 6.28, cr = new THREE.Mesh(new THREE.BoxGeometry(rnd(10, 20), .14, .14), new THREE.MeshBasicMaterial({ color: 0xff2a4a, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false }));
    cr.position.set(Math.cos(a) * 17, rnd(15, 25), Math.sin(a) * 17); cr.rotation.set(rnd(-.5, .5), -a, rnd(-.7, .7)); grp.add(cr);
  }
  const bone = new THREE.MeshLambertMaterial({ color: 0xf2ead8 }), dark = new THREE.MeshLambertMaterial({ color: 0x12060d });
  const skull = new THREE.Group(); grp.add(skull);
  const add = (geo, m, x, y, z, parent) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); (parent || skull).add(q); return q; };
  const cranium = add(new THREE.SphereGeometry(7.5, 18, 14), bone, 0, 0, 0); cranium.scale.set(.95, 1.05, 1);
  add(new THREE.BoxGeometry(8.4, 4.6, 5.6), bone, 0, -5.8, 3.2);
  for (const sx of [-1, 1]) {
    add(new THREE.SphereGeometry(2.3, 12, 10), dark, sx * 3, .1, 6.6);
    const eye = add(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff1a2a }), sx * 3, 0, 7.6); eye.scale.z = .5;
    for (let i = 0; i < 3; i++) { const h = add(new THREE.ConeGeometry(.85, 4.6, 6), bone, sx * (4.4 + i * 1.5), 6.4 - i * .8, -1.4); h.rotation.z = -sx * (.5 + i * .3); }
  }
  for (let i = 0; i < 8; i++) { const th = add(new THREE.ConeGeometry(.62, i % 2 ? 2.6 : 3.8, 6), bone, -4.2 + i * 1.2, -9.2, 5.2); th.rotation.x = Math.PI; }
  const jaw = new THREE.Group(); jaw.position.set(0, -8.2, -1); skull.add(jaw);
  add(new THREE.BoxGeometry(8, 2.6, 6.6), bone, 0, -1.6, 3.2, jaw);
  for (let i = 0; i < 8; i++) add(new THREE.ConeGeometry(.55, i % 2 ? 3 : 2.1, 6), bone, -4 + i * 1.15, .7, 5.6, jaw);
  skull.position.y = 40; skull.scale.setScalar(.3);
  let t = 0, bit = false;
  const iv = setInterval(() => {
    t += .05;
    const descend = Math.min(1, Math.max(0, (t - .6) / 1.1)), rise = Math.min(1, Math.max(0, (t - 3.2) / 1.1));
    skull.scale.setScalar(Math.max(.05, (.3 + descend) * (1 - rise * .85)));
    skull.position.y = 40 - descend * 25 + rise * 28;
    jaw.rotation.x = (t > 1.4 && t < 2.05 ? Math.min(1, (t - 1.4) / .6) : t >= 2.05 && t < 3 ? Math.max(0, 1 - (t - 2.05) / .15) : 0) * .6;
    if (t >= 2.15 && !bit) {
      bit = true; advDamageAt(tp.x, tp.z, 14, 72 * skillDmgMul(), { kb: 2.4, slow: 1.6 });
      puff(tp.x, tp.z, 70, 0xf2ead8); glowAt(tp.x, 3, tp.z, 16, 0xff2a4a, .9); shockwave(tp.x, tp.z, 18);
      screenFlash('#ff2a4a', .45, .45); hitFx(1.2); vib('ult'); toast('💀 해골이 이빨로 물어 으깨요!');
    }
    if (t >= 4.5) { clearInterval(iv); scene.remove(grp); toast('🌤️ 하늘이 원래대로 돌아왔어요'); }
  }, 50);
  return true;
}
function paintAdvKi(){
  const kg=$('advKiGauge'); if(!kg)return;
  kg.classList.toggle('show',!!($('advSkills')&&$('advSkills').classList.contains('show')));
  kg.classList.toggle('full',advKiCells>=4);
  kg.querySelectorAll('.cell i').forEach((el,i)=>{el.style.width=Math.round(Math.max(0,Math.min(1,advKiCells-i))*100)+'%';});
  const t=kg.querySelector('b'); if(t)t.textContent=`${Math.floor(advKiCells*25)}/100 · ${Math.floor(advKiCells)}칸${advKiCombo>0?` · 연속 ${advKiCombo}회`:''}`;
}
function paintAdvDomainBtn() {
  paintAdvKi();
  let b = $('advDomainUlt');
  if (!b) return;
  b.textContent = `💀 영역전개 · 남은 ${Math.max(0, 2 - advDomainUsed)}회`;   // 버튼 옆 남은 횟수
  b.style.display = advKiCells >= 4 && advDomainUsed < 2 ? 'block' : 'none';
}
function advFingerSkills() {
  try { const a = JSON.parse(localStorage.getItem('mb-finger-skills-v1') || 'null'); if (Array.isArray(a) && a.length === 5 && a.every(k => ADV_TEN.includes(k))) return a; } catch (e) { }
  return ['fire', 'frost', 'meteor', 'blackhole', 'voidgrip'];
}
function advCleanFx(x, z, col, big) {
  // ✨ 마법진 아이디어 6~10: 세로 후광·착탄 깨짐·불꽃 식음·아지랑이·불씨 흡입 (가볍게, 패드 상한)
  const R = big ? 9 : 5.5, warm = [0xff7a2a,0xffb04a,0xff8a3a,0xffa04a,0xff5a6a].includes(col);
  const ring = new THREE.Mesh(new THREE.RingGeometry(.92, 1, 48), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, .12, z); scene.add(ring);
  tweenTo(1, R, .55, v => { ring.scale.setScalar(v); if (warm) ring.material.color.setHSL(.13 - .13 * (v / R), 1, .72 - .22 * (v / R)); }, 'out');   // 8 불꽃 색 식음
  tweenTo(.9, 0, .55, v => ring.material.opacity = v, 'in', 0, () => { scene.remove(ring); ring.geometry.dispose(); ring.material.dispose(); });
  const halo = new THREE.Group(); halo.position.set(x, big ? 3.4 : 2.2, z); halo.rotation.y = Math.atan2(px - x, pz - z); scene.add(halo);   // 6 세로 후광 마법진
  const haloRings = [];
  for (let i = 0; i < 3; i++) { const hr = new THREE.Mesh(new THREE.TorusGeometry((big ? 3.2 : 2) - i * .55, .05, 6, 44), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffd27a : col, transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); halo.add(hr); haloRings.push(hr); }
  tweenTo(0, 1, .7, v => { haloRings.forEach((hr, i) => { hr.rotation.z = v * (i % 2 ? -3.2 : 2.4); hr.material.opacity = .9 * (1 - v); hr.scale.setScalar(.55 + v * .75); }); }, 'out', 0, () => { scene.remove(halo); haloRings.forEach(hr => { hr.geometry.dispose(); hr.material.dispose(); }); });
  for (let i = 0; i < (perfTier >= 2 ? 5 : 10); i++) { const a = i / 10 * 6.283; glowAt(x + Math.cos(a) * R * .55, 1 + (i % 3) * .5, z + Math.sin(a) * R * .55, .8, warm ? 0xffc86a : col, .3); }   // 10 불씨 흡입
  tweenTo(0, 1, .001, () => {}, 'out', .16, () => glowAt(x, 1.4, z, big ? 7 : 4.5, warm ? 0xffffff : col, .35));
  for (let i = 0; i < (perfTier >= 2 ? 4 : 8); i++) { const a = i / 8 * 6.283, sh = new THREE.Mesh(new THREE.ConeGeometry(.16, 1.1, 3), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffffff : col, transparent: true, opacity: .95, depthWrite: false, blending: THREE.AdditiveBlending })); sh.position.set(x, .5, z); sh.rotation.z = Math.PI / 2; sh.rotation.y = -a; scene.add(sh);   // 7 착탄 깨짐
    tweenTo(0, 1, .5, v => { sh.position.set(x + Math.cos(a) * v * R * .8, .5 + v * 1.6 - v * v * 1.2, z + Math.sin(a) * v * R * .8); sh.rotation.x = v * 7; sh.material.opacity = .95 * (1 - v); }, 'out', .12, () => { scene.remove(sh); sh.geometry.dispose(); sh.material.dispose(); }); }
  if (perfTier < 2) for (let i = 0; i < 2; i++) { const hz = new THREE.Mesh(new THREE.TorusGeometry(R * .34, .09, 6, 36), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .28, depthWrite: false, blending: THREE.AdditiveBlending })); hz.rotation.x = Math.PI / 2; hz.position.set(x, .4, z); scene.add(hz);   // 9 아지랑이 (저품질 생략)
    tweenTo(0, 1, .8, v => { hz.position.y = .4 + v * 2.6; hz.scale.set(1 + v * .5 + Math.sin(v * 14 + i * 2) * .06, 1 + v * .5, 1); hz.material.opacity = .28 * (1 - v); }, 'out', i * .14, () => { scene.remove(hz); hz.geometry.dispose(); hz.material.dispose(); }); }
  const arc = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.05, 28, 1, 0, Math.PI * .8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .85, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  arc.position.set(x, 1.2, z); scene.add(arc);
  tweenTo(0, 2.4, .42, v => { arc.rotation.z = v; arc.material.opacity = .85 * (1 - v / 2.4); }, 'out', 0, () => { scene.remove(arc); arc.geometry.dispose(); arc.material.dispose(); });
}
const ADV_KI_COST = { barrier:.4, voidgrip:.72, kon:1.4, sinkhole:.8, bigslash:.8, aptdrop:1, tidal:1, runebeam:.8, firewave:.8, terra:1, shadow:.48 };   // v55 1:1 기 소모/25
/* ⚡ 풀충전 연속 3회(모험): 기 4칸을 다 모으면 비싼 스킬도 3번 이어 쓸 수 있어요. */
function armAdvKiCombo(showToast = true) {
  if (advKiCells < 3.999 || advKiCombo > 0) return false;
  advKiCombo = 3; paintAdvDomainBtn();
  if (showToast) toast('⚡ 기 풀충전! 스킬 연속 3회 가능 · 영역전개도 열렸어요');
  return true;
}
function advSkillReady(key) {
  const now = performance.now();
  if (key === 'voidgrip') return advVoidCd <= 0;
  if (key === 'kon') return advKonCd <= 0;
  if (key === 'sinkhole') return advSinkCd <= 0;
  if (key === 'bigslash') return advSlashCd <= 0;
  return (advTenCd[key] || 0) <= now;
}
function canPayAdvKi(cost) { armAdvKiCombo(); return advKiCombo > 0 || advKiCells >= cost; }
function payAdvKi(cost) {
  armAdvKiCombo(false);
  if (advKiCombo > 0) {
    advKiCombo--; advKiCells = advKiCombo * 4 / 3; paintAdvDomainBtn();
    if (advKiCombo > 0) toast(`⚡ 풀충전 연속 스킬 ${advKiCombo}회 남았어요`);
    return;
  }
  advKiCells -= cost; paintAdvDomainBtn();
}
const _advCastGuard = {};
function advMotion() {   // 🎭 라인 히어로 모션 신호 찾기
  if (!playerModel) return null;
  for (const c of playerModel.children) if (c.userData && c.userData.motion) return c.userData.motion;
  return null;
}
function castAdvTen(key) { if(key==='shadow' && !((JSON.parse(localStorage.getItem('pot-story-v1')||'{}').unlocked||[]).includes('shadow'))){ toast('🔒 18번 그림자 이동 — 스토리 1장 보스를 깨야만 얻을 수 있어요'); return false; }
  const _now = performance.now();
  if (_now - (_advCastGuard[key] || 0) < 750) return false;   // 버튼+음성+손 동시 입력도 한 번만
  _advCastGuard[key] = _now;
  if (performance.now() < advStunUntil) { toast('🥴 경직 중! 맞고 있어 스킬을 못 써요'); return false; }
  advCounterIncoming(); // 슬로우 중 스킬 = 날아오는 공격 파괴
  const _cost = ADV_KI_COST[key] || 0;
  if (_cost && advSkillReady(key)) {   // 쿨타임 중이면 기를 빼지 않아요
    if (!canPayAdvKi(_cost)) { toast(`⚡ 기가 모자라요 (${Math.floor(advKiCells * 25)}/${Math.round(_cost * 25)}) — ⚡ 버튼을 눌러 기를 모아요`); vib('skill'); return false; }
    payAdvKi(_cost);
  }
  { const w = advWeaveHands(); if (w) w.burst(key); }   // 🧶 파도=잎 소용돌이 · 지형=바위 들어올리기 손짓
  { const _m = advMotion(); if (_m) { _m.castKey = key; _m.castAt = performance.now() * .001; } }
  if (key === 'shadow') return castAdvShadow();
  if (key === 'barrier') return castAdvBarrier();
  const _tp = advTargetPoint({ range: 26 }, 0);
  const _cols = { fire: 0xff7a2a, frost: 0x7fd0ff, meteor: 0xffb04a, blackhole: 0x7a3cff, voidgrip: 0x9b6bff, kon: 0xff5a6a, sinkhole: 0xb06bff, bigslash: 0x7fe8ff, aptdrop: 0xff8a3a, tidal: 0x1a9fff, runebeam: 0xd6b8ff, firewave: 0xffa04a, terra: 0xffa04a, domain: 0xff2a4a };
  if(window.mangaSfx){const _mw={fire:'화르륵!',frost:'쩌저적!',meteor:'슈우웅!',blackhole:'우우웅…',voidgrip:'콰직!',kon:'크르릉!',sinkhole:'쿠구구…',bigslash:'슉! 서걱!',aptdrop:'쿠구구구!',tidal:'콰아아!',runebeam:'콰아아앙!',firewave:'화아아악!',terra:'쩌어억!',barrier:'우웅!'}[key];if(_mw)mangaSfx(_mw);}
  advCleanFx(_tp.x, _tp.z, _cols[key] || 0xffffff, key === 'kon' || key === 'domain' || key === 'aptdrop' || key === 'tidal');
  advRecoil(key === 'domain' ? 1.6 : key === 'kon' || key === 'aptdrop' || key === 'tidal' ? 1.15 : key === 'bigslash' || key === 'terra' ? .95 : .72);
  if (key === 'voidgrip') return castAdvVoidGrip();
  if (key === 'kon') return castAdvKon();
  if (key === 'sinkhole') return castAdvSinkhole();
  if (key === 'bigslash') return castAdvBigSlash();
  if (key === 'aptdrop') return castAdvAptDrop();
  if (key === 'tidal') return castAdvTidal();
  if (key === 'runebeam' || key === 'firewave' || key === 'terra') return castAdvExtra(key);
  if (key === 'domain') return castAdvDomainUlt();
  const i = advSkills().findIndex(sk => sk.key === key);
  if (i >= 0) return castAdvSkill(i, advIsChargeKey(key) ? .55 : .95, 0, advIsChargeKey(key) ? .3 : null);
  // 다른 직업이어도 1~4번은 같은 번호로 나가요
  const mage = [...ADV_SKILLS.mage, ADV_BLACKHOLE];
  const sk = mage.find(x => x.key === key); if (!sk || !G || !running) return false;
  const tp = advTargetPoint(sk, 0);
  toast(`${sk.em} ${ADV_TEN.indexOf(key) + 1}번 ${sk.kr}!`); sfx('meteor'); vib('skill');
  advDamageAt(tp.x, tp.z, sk.splash, sk.dmg * skillDmgMul(), { kb: 1.2, slow: sk.slow || 0 });
  puff(tp.x, tp.z, 30, sk.col); glowAt(tp.x, 1.4, tp.z, 4 + sk.splash, sk.glow, .7); shockwave(tp.x, tp.z, sk.splash * 1.5);
  return true;
}

async function toggleAdvVoice() {
  if (!advVoice) {
    try {
      const mod = await import('./battle/voice.js?v=2026.12.18.73');
      advVoice = mod.createVoice({
        allowedKeys: () => [...new Set([...advSkills().map(s => s.key), ...ADV_TEN, 'barrier', 'domain', 'dash', 'slow'])],
        onSkill: (key, text) => {
          if (advHands && advHands.confirmSealVoice && advSealPrep && advSealPrep.key === key && advHands.confirmSealVoice(key)) { processAdvIntents(); return; }
          if (key === 'slow') { toggleAdvSlow(); return; }
          if (key === 'dash') { advDash(); return; }
          if (key === 'barrier') { castAdvTen('barrier'); return; }
          castAdvTen(key);   // 앞에 상대 없어도 바라보는 쪽으로 발동
        },
        onDuck: (v) => { window.__potMicDuck = !!v; },
        onError: (kind, msg) => { toast('🎙️ ' + msg); paintAdvVoice(); },
        onState: () => paintAdvVoice(),
      });
    } catch (e) { toast('🎙️ 음성 모듈을 못 불러왔어요. 버튼으로 공격해 주세요.'); return; }
  }
  paintAdvVoice();
  const on = await advVoice.toggle();   // v67 계속 켜짐 유지
  try { localStorage.setItem('pot-voice-always', on ? '1' : '0'); } catch (e) {}
  if (on) toast('🎙️ 음성 계속 켜짐 — “결계”, “1번”~“13번”, “대쉬”, “영역전개”라고 말해 보세요');
  else if (advVoice.state().status === 'idle') toast('🎙️ 음성 공격 꺼짐');
  paintAdvVoice();
}
function castAdvSkill(slot, power, depth, chargeLv, aimOverride) {
  const _now = performance.now();
  if (_now - (_advCastGuard['slot' + slot] || 0) < 550) return false;
  _advCastGuard['slot' + slot] = _now;
  if (performance.now() < advStunUntil) return false;   // 🥴 경직 중 스킬 불가
  advCounterIncoming();
  if (!G || !running || mode !== 'FIELD' || modalOpen || buildMode || window.__MB_ON) return false;
  const sk0 = advSkills()[slot]; if (!sk0 || advCd[slot] > 0) return false;
  power = clamp(power == null ? .85 : power, .35, 1.6);
  const chSc = advIsChargeKey(sk0.key) ? advChargeScale(chargeLv == null ? clamp((power - .35) / .65, 0, 1) : chargeLv) : null;
  const sk = chSc ? { ...sk0, charge: chSc.level, splash: sk0.splash * chSc.splash, slow: sk0.slow ? sk0.slow * (1 + chSc.level * .7) : sk0.slow } : sk0;
  advCd[slot] = sk.cd * (advGathering() ? .72 : 1); advLoaded = -1;
  const dmg = sk.dmg * power * (chSc ? chSc.dmg : 1) * skillDmgMul() * (1 + .08 * (G.skillLv || 0));
  const d = camFwd(); if (Math.hypot(d.x, d.z) > .05) rotY = Math.atan2(d.x, d.z);
  const tp = aimOverride ? { x: aimOverride.x, z: aimOverride.z, mon: null } : advTargetPoint(sk, depth);   // 🎯 드래그 조준 착탄 지점
  advCastPose(sk); advRecoil((sk.dmg / 62) * power + (chSc ? chSc.level * .55 : 0)); { const w = advWeaveHands(); if (w) w.burst(sk.key); } toast(`${sk.em} ${sk.kr}${chSc && chSc.stage >= 3 ? ' 풀차징!' : chSc && chSc.stage ? ' ' + chSc.stage + '단!' : ''}`);
  if (sk.kind === 'projectile') advProjectile(sk, tp.x, tp.z, dmg, 0, 0);
  else if (sk.kind === 'volley') for (let i = 0; i < 3; i++) advProjectile(sk, tp.x, tp.z, dmg, i * .13, (i - 1) * .55);
  else if (sk.kind === 'meteor') {
    const warn = new THREE.Mesh(new THREE.RingGeometry(sk.splash * .82, sk.splash, 48), new THREE.MeshBasicMaterial({ color:0xff5a1a, transparent:true, opacity:.8, side:THREE.DoubleSide, depthWrite:false, blending:THREE.AdditiveBlending }));
    warn.rotation.x = -Math.PI / 2; warn.position.set(tp.x, .08, tp.z); scene.add(warn);
    tweenTo(.8, .15, .65, v => warn.material.opacity = v, 'out', 0, () => { scene.remove(warn); warn.geometry.dispose(); warn.material.dispose(); });
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(.85, 0), new THREE.MeshStandardMaterial({ color:0x6a3a22, emissive:0xff6a2a, emissiveIntensity:1.6, flatShading:true }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff8f4a, transparent: true, opacity: .95, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(4.6); rock.add(halo);
    rock.position.set(tp.x - 7, 20, tp.z - 5); scene.add(rock);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(.72, 6.4, 8), new THREE.MeshBasicMaterial({ color:0xff7a24, transparent:true, opacity:.55, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide }));
    const tailIn = new THREE.Mesh(new THREE.ConeGeometry(.38, 4.2, 8), new THREE.MeshBasicMaterial({ color:0xffe9a8, transparent:true, opacity:.8, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide }));
    scene.add(tail, tailIn);
    const mDir = new THREE.Vector3(7, -19.3, 5).normalize(), mBack = mDir.clone().multiplyScalar(-1);
    tweenTo(0, 1, .8, v => { rock.position.set(tp.x - 7 * (1-v), 20 - 19.3 * v, tp.z - 5 * (1-v)); rock.rotation.x += .22; rock.rotation.z += .14;
      const flick = .85 + Math.random() * .35;   // ☄️ 대기권 불꽃 꼬리
      for (const [tm, len] of [[tail, 6.4], [tailIn, 4.2]]) {
        tm.position.copy(rock.position).addScaledVector(mBack, len * .42 * flick);
        tm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), mBack);
        tm.scale.y = flick * (.55 + v * .75);
      }
      tail.material.opacity = .35 + v * .35;
      puff(rock.position.x, rock.position.z, 3, [0xfff0a0,0xffb648,0xff7a24,0xff4a14][(Math.random()*4)|0]);
      glowAt(rock.position.x, rock.position.y, rock.position.z, 2.6, 0xff8f4a, .25);
      if (Math.random() < .6) glowAt(rock.position.x, rock.position.y + .5, rock.position.z, 2.2, 0x3e342e, .6);
    }, 'in', .2, () => {
      scene.remove(rock); rock.geometry.dispose(); rock.material.dispose(); halo.material.dispose();
      scene.remove(tail, tailIn); tail.geometry.dispose(); tail.material.dispose(); tailIn.geometry.dispose(); tailIn.material.dispose();
      advDamageAt(tp.x, tp.z, sk.splash, dmg, { kb:1.6 });
      igniteAt(tp.x, tp.z); igniteAt(tp.x + 1.2, tp.z); igniteAt(tp.x - 1.2, tp.z + .8);
      puff(tp.x, tp.z, 26, 0xff7a24); puff(tp.x, tp.z, 14, 0xffd27a); puff(tp.x, tp.z, 12, 0x3e342e);
      glowAt(tp.x, 1.2, tp.z, sk.splash * 2.6, 0xff8a2a, .5);
      shockwave(tp.x, tp.z, sk.splash * 1.9); screenFlash('#ffb070', .3, .35); hitFx(.6); hitStop(.07); vib('ult');
    });
  } else if (sk.kind === 'rain') {
    for (let i = 0; i < 14; i++) { const a = rnd(0, 6.28), r = Math.sqrt(Math.random()) * sk.splash; tweenTo(0,1,.001,()=>{},'out',i*.07,()=>dropArrow(tp.x + Math.cos(a)*r, tp.z + Math.sin(a)*r, dmg)); }
    glowAt(tp.x, 1.2, tp.z, 6, sk.col, .5); shockwave(tp.x, tp.z, sk.splash);
  } else if (sk.kind === 'pierce' || sk.kind === 'wave') {
    const L = Math.hypot(d.x, d.z) || 1, dx = d.x / L, dz = d.z / L;
    if (sk.kind === 'wave') { // 초승달 검기가 앞으로 날아가요 (배틀과 같은 결)
      const cres = new THREE.Group();
      const arcGeo = new THREE.TorusGeometry(1.35, .16, 8, 26, Math.PI * 1.15);
      const arc1 = new THREE.Mesh(arcGeo, new THREE.MeshBasicMaterial({ color: 0xfff6d6, transparent: true, opacity: .95, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      const arc2 = new THREE.Mesh(arcGeo, new THREE.MeshBasicMaterial({ color: sk.col, transparent: true, opacity: .5, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      arc2.scale.setScalar(1.3); cres.add(arc1, arc2);
      cres.position.set(px + dx, py + 1.1, pz + dz); cres.rotation.y = Math.atan2(dx, dz); cres.rotation.z = -.5;
      scene.add(cres);
      tweenTo(0, 1, .55, v => { cres.position.set(px + dx * (1 + v * sk.range * .8), py + 1.1, pz + dz * (1 + v * sk.range * .8)); cres.rotation.z = -.5 + v * 1.2;
        arc1.material.opacity = .95 * (1 - v * .6); puff(cres.position.x, cres.position.z, 1, 0xffc86a); }, 'out', 0,
        () => { scene.remove(cres); arcGeo.dispose(); arc1.material.dispose(); arc2.material.dispose(); });
    } else { // 바람 관통: 가느다란 빛줄기 + 바람 결
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(.11, .11, sk.range, 8), new THREE.MeshBasicMaterial({ color:sk.col, transparent:true, opacity:.9, blending:THREE.AdditiveBlending, depthWrite:false }));
      beam.position.set(px + dx * sk.range / 2, py + 1, pz + dz * sk.range / 2);
      beam.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), new THREE.Vector3(dx,0,dz)); scene.add(beam);
      for (let i = 1; i <= 6; i++) puff(px + dx * i * 3.5 + rnd(-.5,.5), pz + dz * i * 3.5 + rnd(-.5,.5), 2, 0xb8ffe0);
      tweenTo(.9, 0, .38, v => beam.material.opacity = v, 'in', 0, () => { scene.remove(beam); beam.geometry.dispose(); beam.material.dispose(); });
    }
    for (const m of mons.slice()) { if (m.dead) continue; const ex = m.obj.position.x - px, ez = m.obj.position.z - pz, a = ex*dx + ez*dz, perp = Math.abs(-ex*dz + ez*dx); if (a > 0 && a < sk.range && perp < sk.splash) hitEnemy(m, dmg * bossDmgMul(m), { kb:1 }); }
    lungeForward(sk.kind === 'wave' ? .8 : .35, .22);
  } else if (sk.kind === 'whirl' || sk.kind === 'slam') {
    const cx = sk.kind === 'slam' ? tp.x : px, cz = sk.kind === 'slam' ? tp.z : pz;
    if (sk.kind === 'slam') { jv = Math.max(jv, 5.5); lungeForward(2.2, .3); }
    if (sk.kind === 'whirl') { // 회오리: 내 주위를 도는 칼날 고리 3개
      for (let i = 0; i < 3; i++) {
        const geo = new THREE.TorusGeometry(1.6 + i * .9, .07, 6, 40, Math.PI * 1.4);
        const arc = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: i % 2 ? 0xe6f6ff : sk.col, transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        arc.rotation.x = Math.PI / 2; arc.position.set(px, .5 + i * .55, pz); scene.add(arc);
        tweenTo(0, 1, .6, v => { arc.rotation.z = v * (9 + i * 3) * (i % 2 ? -1 : 1); arc.position.set(px, .5 + i * .55 + v * .8, pz); arc.material.opacity = .9 * (1 - v); }, 'out', i * .08,
          () => { scene.remove(arc); geo.dispose(); arc.material.dispose(); });
      }
      puff(px, pz, 16, 0x9ad8ff);
    } else { // 대지 강타: 땅이 갈라지는 충격 + 흙먼지
      for (let i = 0; i < 3; i++) tweenTo(0,1,.001,()=>{},'out',i*.14,()=>{ shockwave(cx, cz, sk.splash * (1 + i*.3)); glowAt(cx, .8, cz, sk.splash * 1.7, sk.col, .35); });
      puff(cx, cz, 22, 0x8a6a4a); puff(cx, cz, 12, 0xff9a4a);
      screenFlash('#ffd9a0', .2, .3);
    }
    advDamageAt(cx, cz, sk.splash, dmg, { kb:1.35 }); hitFx(.42); hitStop(.05);
  } else if (sk.kind === 'blackhole') {
    const grp = new THREE.Group(); grp.position.set(tp.x, 1.5, tp.z); scene.add(grp);
    const core = new THREE.Mesh(new THREE.SphereGeometry(.62, 20, 16), new THREE.MeshBasicMaterial({ color:0x05020b }));
    const photon = new THREE.Mesh(new THREE.TorusGeometry(.92, .07, 8, 48), new THREE.MeshBasicMaterial({ color:0xdcc4ff, transparent:true, opacity:.95, blending:THREE.AdditiveBlending, depthWrite:false }));
    photon.rotation.x = Math.PI / 2.4;
    const diskA = new THREE.Mesh(new THREE.TorusGeometry(1.55, .22, 8, 48), new THREE.MeshBasicMaterial({ color:0xffa060, transparent:true, opacity:.8, depthWrite:false, side:THREE.DoubleSide }));
    diskA.rotation.x = Math.PI / 2 - .5; diskA.scale.z = .35;
    const diskB = new THREE.Mesh(new THREE.TorusGeometry(2.15, .16, 8, 48), new THREE.MeshBasicMaterial({ color:0x7a4cff, transparent:true, opacity:.55, depthWrite:false, side:THREE.DoubleSide }));
    diskB.rotation.x = Math.PI / 2 + .44; diskB.scale.z = .3;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, .05, 8, 42), new THREE.MeshBasicMaterial({ color:0x9fe4ff, transparent:true, opacity:.6, blending:THREE.AdditiveBlending, depthWrite:false }));
    ring.rotation.x = -Math.PI / 3.1;
    const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x1a0830, transparent: true, opacity: .8, depthWrite: false }));
    aura.scale.setScalar(6.5);
    grp.add(aura, diskB, diskA, photon, ring, core);
    const chunks = [];   // 🪨 잔해가 나선으로 빨려 들어가며 찌그러져요
    const chunkCols = [0x8a7a68, 0x6a4a32, 0x9b6bff, 0x5a4632];
    for (let i = 0; i < (calmLevel() === 'quiet' ? 7 : 14); i++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: chunkCols[i % 4] }));
      grp.add(m);
      chunks.push({ m, a: rnd(0, 6.28), r: rnd(2.2, 5), y: rnd(-1.6, 1.6), sp: rnd(1.6, 3.2), s: rnd(.16, .45), ph: rnd(0, 6.28) });
    }
    grp.scale.setScalar(.4);
    advHoles.push({ x:tp.x, z:tp.z, t:0, life:2.2, dmg, grp, core, photon, diskA, diskB, ring, aura, chunks, R:sk.splash });
    glowAt(tp.x, 1.5, tp.z, 7, 0xb98cff, .7); shockwave(tp.x, tp.z, 3); hitFx(.5);
  }
  updAdvSkills(); return true;
}
function updateAdv(dt) {
  if (advKiCells < 4) { const _beforeKi = advKiCells; advKiCells = Math.min(4, advKiCells + dt * (advGathering() ? 1.68 : .28)); if (_beforeKi < 3.999 && advKiCells >= 3.999) armAdvKiCombo(true); else paintAdvDomainBtn(); }   // v55 자연 회복 7/초 + 기 모으기 42/초
  for (let i = 0; i < advCd.length; i++) advCd[i] = Math.max(0, advCd[i] - dt);   // 같은 스킬 쿨타임은 기 모으기로 줄지 않아요
  stepAdvCharge(dt);   // 🔥❄️ 차징 구체·게이지
  { const _m = advMotion(); if (_m) _m.chargeLv = advChg ? clamp((performance.now() - advChg.t0) / 1200, 0, 1) : 0; }
  { const w = advWeaveHands(); if (w) { const ci = advHandOn && advHands && advHands.chargeInfo ? advHands.chargeInfo() : null;
    w.update(dt, { fp: fpBlend, charging: !!advChg, key: advChg ? advChg.key : '', level: advChg ? clamp((performance.now() - advChg.t0) / 1200, 0, 1) : 0,
      hand: ci ? { on: true, x: ci.ax || 0, y: ci.ay || 0, spread: clamp(.5 + (ci.depth || 0) * .35, 0, 1) } : (advHands && advHands.followInfo && advHands.followInfo().on ? (() => { const f = advHands.followInfo(); return { on: true, x: f.x, y: f.y, spread: clamp(.5 + (f.depth || 0) * .35, 0, 1) }; })() : null),
      moving: Math.hypot(vx, vz) > .5 }); } }
  if (advVoidCd > 0) advVoidCd = Math.max(0, advVoidCd - dt);
  if (advKonCd > 0) { advKonCd = Math.max(0, advKonCd - dt); const kb = $('advKon'); if (kb) kb.style.opacity = advKonCd > 0 ? .55 : 1; }
  if (advSinkCd > 0) { advSinkCd = Math.max(0, advSinkCd - dt); const sb = $('advSink'); if (sb) sb.style.opacity = advSinkCd > 0 ? .55 : 1; }
  if (advSlashCd > 0) { advSlashCd = Math.max(0, advSlashCd - dt); const bb = $('advSlash'); if (bb) bb.style.opacity = advSlashCd > 0 ? .55 : 1; }
  if (advHoles.length) {
    for (let i = advHoles.length - 1; i >= 0; i--) {
      const h = advHoles[i]; h.t += dt;
      const grow = Math.min(1, h.t / .35);
      h.grp.scale.setScalar((.42 + grow * .62) * (1 + .03 * Math.sin(h.t * 11)));
      h.diskA.rotation.z += dt * (3 + h.t * 3); h.diskB.rotation.z -= dt * (2 + h.t * 2.4);
      h.photon.rotation.z += dt * 4; h.ring.rotation.z -= dt * 3;
      h.core.rotation.y += dt * 1.2;
      for (const c of (h.chunks || [])) {
        c.a += dt * c.sp * (1.1 + (5 - c.r) * .55 + h.t);
        c.r -= dt * (.6 + h.t * .8 + (5 - c.r) * .35);
        c.y *= Math.max(0, 1 - dt * .9);
        if (c.r < .55) { c.r = rnd(4, 5.4); c.a = rnd(0, 6.28); c.y = rnd(-1.8, 1.8); }
        const sq = clamp(c.r / 5, .08, 1);
        c.m.position.set(Math.cos(c.a) * c.r, c.y + Math.sin(h.t * 3 + c.ph) * .12, Math.sin(c.a) * c.r);
        c.m.scale.set(c.s * (.3 + sq * .7) * (1.9 - sq), c.s * (.22 + sq * .78), c.s * (.3 + sq * .7));
        c.m.rotation.x += dt * 4; c.m.rotation.y += dt * 3.2;
      }
      for (let k = 0; k < 3; k++) {
        const ang = h.t * 6 + k * 2.1 + rnd(-.3,.3), rr = rnd(h.R * .4, h.R * .95);
        glowAt(h.x + Math.cos(ang) * rr, 1.5 + rnd(-1.2,1.2), h.z + Math.sin(ang) * rr, .55, [0xc9a2ff,0x9fe4ff,0xffd8a8,0xffffff][(Math.random()*4)|0], .45);
      }
      if (Math.random() < .5) puff(h.x + rnd(-2.4,2.4), h.z + rnd(-2.4,2.4), 1, 0x8a7a68);
      for (const m of mons) {
        if (m.dead || !m.obj) continue;
        const dx = h.x - m.obj.position.x, dz = h.z - m.obj.position.z, dd = Math.hypot(dx, dz);
        if (dd < h.R && dd > .25) { m.kx += dx / dd * dt * 5.5; m.kz += dz / dd * dt * 5.5; }
      }
      if (h.t >= h.life) {
        advDamageAt(h.x, h.z, h.R * .82, h.dmg, { kb:2.2 }); shockwave(h.x, h.z, h.R * 1.8);
        glowAt(h.x, 1.5, h.z, 10, 0xffffff, .4); glowAt(h.x, 1.5, h.z, 13, 0xb98cff, .7);
        puff(h.x, h.z, 28, 0xb98cff); puff(h.x, h.z, 16, 0x9fe4ff); puff(h.x, h.z, 12, 0xffffff);
        screenFlash('#dcc4ff', .28, .35); hitFx(.75); hitStop(.08); vib('ult'); sfx('hole');
        scene.remove(h.grp);
        h.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        advHoles.splice(i, 1);
      }
    }
  }
  processAdvIntents();
  if (window.__MB_ON && advHandOn) stopAdvHands();
}
function advDash() {
  if (advChg) cancelAdvCharge();   // 대쉬하면 차징 취소
  if (!running || mode !== 'FIELD' || modalOpen) return;
  const d = camFwd(), L = Math.hypot(d.x, d.z) || 1;
  const _dashSpd = advFly ? 19 : 16.5; vx += d.x / L * _dashSpd; vz += d.z / L * _dashSpd; dashT = .5; if (window.PotImpact) PotImpact.speedLinesFx(0.9, 420);   // 대쉬 더 멀리 + 잔상·FOV if (advFly) jv = 0; castPoseT = .3; vib('dash'); puff(px, pz, 10, 0xbfe6ff); glowAt(px, 1, pz, 2.6, 0x7fd0ff, .3); toast('💨 대시!');
}
function advZap() {
  if (!running || mode !== 'FIELD' || modalOpen) return;
  const t = aimTarget(30) || nearestMon(24), x = t ? t.obj.position.x : px + Math.sin(rotY) * 8, z = t ? t.obj.position.z : pz + Math.cos(rotY) * 8;
  bolt([new THREE.Vector3(x, 11, z), new THREE.Vector3(x, .7, z)], 0x9ff3ff);
  advDamageAt(x, z, 2.2, 6 * skillDmgMul(), { kb:.8, slow:1.2 }); vib('skill'); hitFx(.35);
}
function processAdvIntents() {
  if (!advIntents.length) return;
  const list = advIntents.splice(0, advIntents.length);
  for (const it of list) {
    if (window.__MB_ON) continue;
    if (it.k === 'load') { advLoaded = it.slot; updAdvSkills(); const fk = advFingerSkills()[it.slot]; toast(`🖐️ 손가락 ${it.slot + 1}개 = ${ADV_TEN.indexOf(fk) + 1}번 장전 · ✊ 쥐고 펴면 발동`); }
    else if (it.k === 'cast') castAdvTen(advFingerSkills()[it.slot]);
    else if (it.k === 'basicCast') chargedZap(clamp(.35 + (it.power || 0) * 1.4, .35, 1.8));
    else if (it.k === 'seal') {
      const e = it.e || {};
      if (e.kind === 'prepare') { advSealPrep = e; toast(`${e.pose} 수인 · ${e.em} ${e.kr} 준비 — 밀거나 이름 외치면 시전!`); if (window.mangaSfx) mangaSfx(`${e.kr} !`); glowAt(px, 1.4, pz, 3.2, 0xffe9a8, .5); }
      else if (e.kind === 'cast') { advSealPrep = null; if (window.mangaFx) mangaFx(e.kr, e.power >= .85 ? 1 : .6); if (e.seal !== 'fist') castAdvTen(e.key); }
      else if (e.kind === 'cancel' && advSealPrep && advSealPrep.seal === e.seal) advSealPrep = null;
    }
    else if (it.k === 'dash') advDash();
    else if (it.k === 'zap') advZap();
    else if (it.k === 'land') { advFly = false; vib('land'); toast('🪂 하강'); }
    else if (it.k === 'focus') advFocus = !!it.on;
    else if (it.k === 'look') {
      const d = it.d || {};
      if (!d.active) advLookBase = null;
      else if (d.start || !advLookBase) advLookBase = { yaw:camYaw, pitch:camPitch, y:d.yaw || 0, p:d.pitch || 0 };
      else { camYaw = advLookBase.yaw - ((d.yaw || 0) - advLookBase.y); camPitch = clamp(advLookBase.pitch + ((d.pitch || 0) - advLookBase.p), -.5, 1.25); lastDrag = gameT; }
    }
  }
}
async function toggleAdvHands() {
  if (advHandBusy) return;
  if (advHandOn) { stopAdvHands(); return; }
  if (!running) { toast('모험을 시작한 뒤 ✋ 손 버튼을 눌러 주세요.'); return; }
  advHandBusy = true;
  try {
    if (!advHands) {
      const mod = await import('./battle/gesture.js?v=2026.12.18.73');
      advHands = mod.createHands({
        onLoad: slot => advIntents.push({ k:'load', slot }),
        onCharge: slot => { advLoaded = slot; updAdvSkills(); },
        onCast: (slot, power, side, depth) => advIntents.push({ k:'cast', slot, power, depth }),
        onBasicCast: (power, side, depth) => advIntents.push({ k:'basicCast', power, depth }),
        onDash: () => advIntents.push({ k:'dash' }),
        onZap: () => advIntents.push({ k:'zap' }),
        onLand: () => advIntents.push({ k:'land' }),
        onFocus: on => advIntents.push({ k:'focus', on }),
        onSeal: e => advIntents.push({ k:'seal', e }),
        onLook: d => advIntents.push({ k:'look', d }),
        onFly: on => { advFly = !!on; if (on) { vib('dash'); toast('✋ 날개·비행'); } },
        onGather: on => { advGatherHand = !!on; const gb2=$('advGatherBtn'); if(gb2)gb2.classList.toggle('loaded',advGathering()); if (on) { vib('gather'); toast('👌 손으로 기 모으기 · 기 칸이 차올라요'); } },
        onCam: (kind, msg) => { if (msg) toast(msg); },
        onState: st => { const el = $('advHandState'); if (el && st) { const h = st.right.present ? st.right : st.left; el.textContent = h.present ? `손 인식 중 · 손가락 ${h.fingers}개` : '손을 보여 주세요'; } }
      });
      advHands.video($('advHandVideo')); if (advHands.overlay) advHands.overlay($('advHandDraw'));
    }
    const ok = await advHands.enable();
    advHandOn = !!ok;
    $('advHandCard').classList.toggle('show', advHandOn);
    $('advHandBtn').classList.toggle('on', advHandOn);
    $('advHandBtn').textContent = advHandOn ? '✋ 손 켬' : '✋ 손';
    if (advHandOn) toast('✋ 모험 손 조작 켬 · 손가락 1~5 장전, ✊ 쥐고 펴면 발동 · 👌 기 모으기 · 🤟 비행 · ✋ 대시');
  } catch (e) { toast('손 조작을 불러오지 못했어요. 버튼으로 놀아 주세요.'); }
  advHandBusy = false;
}
function stopAdvHands() {
  try { if (advHands) advHands.stop(); } catch (e) {}
  advHandOn = false; advFly = false; advGatherHand = false; advFocus = false; advLoaded = -1;
  const card = $('advHandCard'), btn = $('advHandBtn');
  if (card) card.classList.remove('show');
  if (btn) { btn.classList.remove('on'); btn.textContent = '✋ 손'; }
  updAdvSkills();
}

function useSkill() { return withMirrors(() => useSkillRaw()); }
function useSkillRaw() {
  if (mode !== 'FIELD' || skillCd > 0 || modalOpen) return;
  if (G.cls === 'archer') fireArrowRain(); else if (G.cls === 'warrior') tailSweep(); else meteorStrike();
}
// 운석 낙하: 불타는 돌이 하늘에서 떨어져 주변을 쓸어요. 맞은 적은 크게 다쳐요
let meteorZone = null;
const rocks = [];
function spawnRock(x, z, tx, tz, dmg) {   // 해골이 던진 돌: 포물선으로 날아와요
  const g = new THREE.Mesh(new THREE.DodecahedronGeometry(.24, 0), new THREE.MeshStandardMaterial({ color: 0x8a7a68, flatShading: true, emissive: 0x221100 }));
  g.castShadow = true; g.position.set(x, 1.2, z); scene.add(g);
  rocks.push({ g, sx: x, sz: z, tx, tz, t: 0, dur: .9, dmg });
}
function updRocks(dt) {
  for (let i = rocks.length - 1; i >= 0; i--) {
    const r = rocks[i]; r.t += dt;
    const k = Math.min(1, r.t / r.dur), x = r.sx + (r.tx - r.sx) * k, z = r.sz + (r.tz - r.sz) * k;
    r.g.position.set(x, Math.max(.2, 1.2 + 9 * k * (1 - k) - 1.2 * k), z);
    r.g.rotation.x += dt * 9; r.g.rotation.z += dt * 7;
    if (k >= 1) {
      scene.remove(r.g); r.g.geometry.dispose(); r.g.material.dispose(); rocks.splice(i, 1);
      puff(x, z, 5, 0x9a8a78);
      if (Math.hypot(x - px, z - pz) < .9 && (py || 0) < 1.5) hurtPlayer(r.dmg, { x: r.sx, z: r.sz });
    }
  }
}
function throwRocks(dt) {
  if (!G || (G.day || 1) < 3 || mode !== 'FIELD' || modalOpen || freeze) return;
  for (const m of mons) {
    if (m.dead || m.fly || m.boss || m.kind !== 'skeleton' || !m.obj) continue;
    if (m.rockCd === undefined) m.rockCd = rnd(2, 4);
    m.rockCd -= dt;
    if (m.rockCd > 0) continue;
    const d = Math.hypot(px - m.obj.position.x, pz - m.obj.position.z);
    if (d < 10 && d > 2.5) {
      glowAt(m.obj.position.x, 2, m.obj.position.z, 1.4, 0xffb347, .3);   // 던지기 전 예고
      spawnRock(m.obj.position.x, m.obj.position.z, px, pz, 3 + (G.day || 1) * .5);
      m.rockCd = rnd(3, 4.5);
    } else m.rockCd = .4;
  }
}
function meteorStrike() {
  if (mode !== 'FIELD' || modalOpen) return;
  const dayUp = (G.day || 1) - 1, k = skillDmgMul() * (1 + .15 * dayUp), R = 6.5 + G.skillLv * .6 + dayUp * .5, N = 9 + G.skillLv * 2 + Math.floor(dayUp / 2), dmg = (6 + G.skillLv * 1.5) * k;
  const tierCol = G.day >= 8 ? 0x9fe6ff : G.day >= 5 ? 0xc77dff : G.day >= 3 ? 0xffd34d : 0xff8a3d;   // 단계별 색이 바뀌어요
  const cx = px, cz = pz;
  meteorZone = { x: cx, z: cz, R, until: performance.now() + 2600 };
  const warn = new THREE.Mesh(new THREE.RingGeometry(R - .15, R, 64), new THREE.MeshBasicMaterial({ color: tierCol, transparent: true, opacity: .75, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  warn.rotation.x = -Math.PI / 2; warn.position.set(cx, .07, cz); scene.add(warn);
  tweenTo(.75, .3, 1.4, v => { warn.material.opacity = v; }, 'out', 0, () => { scene.remove(warn); warn.material.dispose(); warn.geometry.dispose(); });
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * R;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    tweenTo(0, 1, .001, () => {}, 'out', .3 + i * (1.0 / N) + rnd(0, .06), () => dropMeteor(x, z, dmg));
  }
  sfx('skill'); vib('hit'); hitStop(.05); toast('☄ 운석 낙하!');
  skillCd = Math.max(3, CLS[G.cls].cd * (1 - .15 * G.up.cd)) * (G.promo === 'b' ? .7 : 1);
  persistRun();
}
function dropMeteor(x, z, dmg) {   // 불붙은 돌이 하늘에서 떨어져요
  const geo = new THREE.DodecahedronGeometry(.2, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x8a6a4a, emissive: 0xff6a2a, emissiveIntensity: 1.6, flatShading: true });
  const m = new THREE.Mesh(geo, mat); m.position.set(x, 16, z); m.castShadow = true; scene.add(m);
  tweenTo(16, .4, .6, v => {
    m.position.y = v; m.rotation.x += .25; m.rotation.z += .18;
    glowAt(x, v + .3, z, 1.1, 0xff7a2a, .2);   // 불꼬리
  }, 'in', 0, () => {
    scene.remove(m); geo.dispose(); mat.dispose();
    impactMeteor(x, z, dmg);
  });
}
function impactMeteor(x, z, dmg) {
  glowAt(x, .6, z, 3.6, 0xffb347, .5);
  glowAt(x, .4, z, 2.2, 0xff5a1f, .4);
  scorchAt(x, z, 1.5);
  puff(x, z, 16, 0xff8a3d);
  hitFx(.4); hitStop(.04); sfx('skill'); vib('hit');
  for (let i = 0; i < 10; i++) {   // 불씨가 사방으로 튀어요
    const sp = new THREE.Mesh(new THREE.SphereGeometry(.08, 6, 5), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffb347 : 0xff5a1f, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.position.set(x, .3, z); scene.add(sp);
    const a = rnd(0, Math.PI * 2), out = rnd(1.2, 2.6), up = rnd(1, 2.4);
    tweenTo(0, 1, .6, v => { sp.position.set(x + Math.cos(a) * out * v, .3 + up * v - 2 * v * v, z + Math.sin(a) * out * v); sp.material.opacity = 1 - v; }, 'out', 0, () => { scene.remove(sp); sp.geometry.dispose(); sp.material.dispose(); });
  }
  let hits = 0;
  mons.slice().forEach(m => {
    if (m.dead) return;
    if (Math.hypot(m.obj.position.x - x, m.obj.position.z - z) < 2.2) { hitEnemy(m, m.boss ? dmg : 9999, { kb: 1.8 }); hits++; }
  });
  breakNodesAt(x, z, 2.2);
  if (hits) toast('☄ 운석에 맞은 적 ' + hits + '마리!');
}
function setSkillCd() { const c = CLS[G.cls]; skillCd = Math.max(3, c.cd * (1 - .15 * G.up.cd)) * (G.promo === 'b' ? .7 : 1); persistRun(); }
function lightningStorm() {
  const c = CLS[G.cls], k = skillDmgMul();
  const R = 7 + G.skillLv * .5, N = 10 + G.skillLv * 2, dmg = (2.5 + G.skillLv * .6) * k;
  const cx = px, cz = pz;
  // 예고: 낙뢰가 떨어질 범위를 먼저 보여줘요
  const warn = new THREE.Mesh(new THREE.RingGeometry(R - .15, R, 64), new THREE.MeshBasicMaterial({ color: 0x9fe6ff, transparent: true, opacity: .8, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  warn.rotation.x = -Math.PI / 2; warn.position.set(cx, .07, cz); scene.add(warn);
  tweenTo(.8, .25, .6, v => { warn.material.opacity = v; }, 'out', 0, () => { scene.remove(warn); warn.material.dispose(); });
  screenFlash('#e6f6ff', .22, .35);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * R;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    tweenTo(0, 1, .001, () => {}, 'out', .25 + i * (.9 / N) + rnd(0, .05), () => strikeAt(x, z, dmg));
  }
  tweenTo(0, 1, .001, () => {}, 'out', .25 + .9 + .35, () => {
    const dome = new THREE.Mesh(new THREE.RingGeometry(.3, .5, 48), new THREE.MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    dome.rotation.x = -Math.PI / 2; dome.position.set(cx, .08, cz); scene.add(dome);
    tweenTo(1, R * 2, .35, v => dome.scale.setScalar(v));
    tweenTo(.9, 0, .4, v => dome.material.opacity = v, 'in', 0, () => { scene.remove(dome); dome.material.dispose(); });
  });
  sfx('skill'); vib('hit'); hitStop(.04);
  toast('⚡ 낙뢰!');
  skillCd = Math.max(3, c.cd * (1 - .15 * G.up.cd)) * (G.promo === 'b' ? .7 : 1);
  persistRun();
}
// 궁수 스킬: 불화살이 하늘에서 비처럼 떨어져요. 떨어진 자리는 불이 붙어요
let arrowGeo = null, arrowMat = null;
function fireArrowRain() {
  const R = 6.5 + G.skillLv * .5, N = 12 + G.skillLv * 2, dmg = (2.2 + G.skillLv * .5) * skillDmgMul();
  const cx = px, cz = pz;
  const warn = new THREE.Mesh(new THREE.RingGeometry(R - .15, R, 64), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: .8, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  warn.rotation.x = -Math.PI / 2; warn.position.set(cx, .07, cz); scene.add(warn);
  tweenTo(.8, .25, .6, v => { warn.material.opacity = v; }, 'out', 0, () => { scene.remove(warn); warn.material.dispose(); });
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * R;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    tweenTo(0, 1, .001, () => {}, 'out', .2 + i * (.9 / N) + rnd(0, .05), () => dropArrow(x, z, dmg));
  }
  const dome = new THREE.Mesh(new THREE.RingGeometry(.3, .5, 48), new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: .8, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  dome.rotation.x = -Math.PI / 2; dome.position.set(cx, .08, cz);
  tweenTo(0, 1, .001, () => { scene.add(dome); }, 'out', 1.2, () => {});
  tweenTo(1, R * 2, .35, v => dome.scale.setScalar(v), 'out', 1.2);
  tweenTo(.8, 0, .4, v => { dome.material.opacity = v; }, 'in', 1.2, () => { scene.remove(dome); dome.material.dispose(); });
  sfx('skill'); vib('hit'); hitStop(.03);
  toast('🔥 불화살!');
  setSkillCd();
}
function dropArrow(x, z, dmg) {
  if (!flameTex) flameTex = makeRadialTex('rgba(255,250,200,1)', 'rgba(255,90,10,0)');
  if (!arrowGeo) { arrowGeo = new THREE.CylinderGeometry(.035, .035, 1.5, 5); arrowGeo.rotateX(Math.PI / 2); arrowMat = new THREE.MeshBasicMaterial({ color: 0x8a5a2b }); }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(arrowGeo, arrowMat));
  const fmat = new THREE.SpriteMaterial({ map: flameTex, color: 0xff8a2a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const fire = new THREE.Sprite(fmat); fire.scale.setScalar(.8); fire.position.z = -.85; g.add(fire);
  const start = new THREE.Vector3(x + rnd(-.6, .6), 20, z + rnd(-.6, .6)), end = new THREE.Vector3(x, .4, z);
  g.position.copy(start); g.lookAt(end); scene.add(g);
  tweenTo(0, 1, .55, v => { g.position.lerpVectors(start, end, v); }, 'in', 0, () => {
    scene.remove(g); fmat.dispose();
    for (const m of mons) { if (!m.dead && Math.hypot(m.obj.position.x - x, m.obj.position.z - z) < 1.5) hitEnemy(m, dmg * bossDmgMul(m), { kb: .3 }); }
    igniteAt(x, z); puff(x, z, 5, 0xffb347); glowAt(x, .5, z, 1.1, 0xff8a2a, .25);
  });
}
// 전사 스킬: 앞으로 대시하며 지나가는 적을 치고, 몸을 돌려 꼬리로 넓게 휩쓸어요
function tailSweep() {
  const R = 4.6 + G.skillLv * .2, dmg = (3 + G.skillLv * .6) * skillDmgMul();
  const sx = px, sz = pz, D = 4.5;
  const tx = clamp(sx + Math.sin(rotY) * D, -LIM, LIM), tz = clamp(sz + Math.cos(rotY) * D, -LIM, LIM);
  const rammed = new Set();
  const ram = () => {
    for (const m of mons) {
      if (m.dead || rammed.has(m)) continue;
      if (Math.hypot(m.obj.position.x - px, m.obj.position.z - pz) < 1.8) { rammed.add(m); hitEnemy(m, dmg * .6 * bossDmgMul(m), { kb: .8 }); }
    }
  };
  tweenTo(0, 1, .22, t => { px = sx + (tx - sx) * t; pz = sz + (tz - sz) * t; ram(); }, 'out', 0, () => {
    const pivot = new THREE.Group(); pivot.position.set(px, .6, pz); scene.add(pivot);
    const arc = new THREE.Mesh(new THREE.RingGeometry(R * .4, R, 40, 1, 0, Math.PI * 1.1), new THREE.MeshBasicMaterial({ color: 0xfff1c2, transparent: true, opacity: .85, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    arc.rotation.x = -Math.PI / 2; pivot.add(arc);
    tweenTo(-Math.PI * .9, Math.PI * .9, .35, v => { pivot.rotation.y = v; }, 'out', 0, () => {});
    tweenTo(.9, 0, .4, v => { arc.material.opacity = v; }, 'in', .15, () => { scene.remove(pivot); arc.geometry.dispose(); arc.material.dispose(); });
    for (const m of mons) { if (!m.dead && Math.hypot(m.obj.position.x - px, m.obj.position.z - pz) < R) hitEnemy(m, dmg * bossDmgMul(m), { kb: 1.1 }); }
    puff(px, pz, 14, 0xfff1c2); glowAt(px, 1, pz, R * .8, 0xffe9b0, .3);
    screenFlash('#fff4d6', .18, .25); hitStop(.05); sfx('skill'); vib('hit');
  });
  toast('🌀 꼬리치기!');
  setSkillCd();
}
// 한 줄기 낙뢰: 하늘에서 떨어져 땅을 치고, 근처의 적에게 피해를 주고 불을 남겨요
function strikeAt(x, z, dmg) {
  const top = new THREE.Vector3(x + rnd(-1.2, 1.2), 24, z + rnd(-1.2, 1.2)), gnd = new THREE.Vector3(x, .6, z);
  bolt([top, gnd], 0x33c2ff);
  bolt([top.clone().add(new THREE.Vector3(.25, 0, .15)), gnd.clone().add(new THREE.Vector3(.2, 0, 0))], 0xbfeaff);
  glowAt(x, .8, z, 4.2, 0x9fe6ff, .35);
  glowAt(x, .4, z, 2.4, 0xffb040, .5);
  scorchAt(x, z, 1.25);
  igniteAt(x, z);
  puff(x, z, 6, 0x3a2a1a);
  for (const m of mons.slice()) {
    if (m.dead) continue;
    const d = Math.hypot(m.obj.position.x - x, m.obj.position.z - z);
    if (d < 2.3) hitEnemy(m, dmg * bossDmgMul(m) * (1 - d / 4), { kb: .8 });
  }
}

/* ================= 경험치 · 레벨업 · 유물 ================= */
const FX_COLS = [0xffd84d, 0xff8ad8, 0x7de8ff, 0xb8ff7a, 0xffffff];
function screenFlash(bg, alpha, dur) {
  // 🌑 v49 노출 캡: 조용히/보통/화려하게 + 번쩍임 끄기에 연동해 화면 플래시 상한
  try {
    const calm = localStorage.getItem('mb-calm') || 'normal';
    const noFlash = document.body.classList.contains('pot-noflash') || !!JSON.parse(localStorage.getItem('pot-access-v1') || '{}').flashOff;
    alpha = Math.min(alpha, noFlash ? 0.08 : calm === 'quiet' ? 0.16 : calm === 'flashy' ? 0.42 : 0.28);
  } catch (e) { alpha = Math.min(alpha, 0.28); }
  const f = document.createElement('div');
  f.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:50;mix-blend-mode:screen;background:' + bg + ';opacity:' + alpha;
  document.body.appendChild(f);
  const t0 = performance.now();
  const step = () => { const k = (performance.now() - t0) / (dur * 1000); if (k >= 1) { f.remove(); return; } f.style.opacity = alpha * (1 - k); requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function levelFx(lvl) {
  const x = px, z = pz;
  screenFlash('radial-gradient(circle,rgba(255,240,160,.95),rgba(255,130,220,.4) 55%,transparent 85%)', .9, .8);
  hitStop(.09); hitFx(.5); sfx('lvl'); vib('lvl');
  for (let r = 0; r < 3; r++) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(.25, .34, 48), new THREE.MeshBasicMaterial({ color: FX_COLS[r % FX_COLS.length], transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, .08 + r * .05, z); scene.add(ring);
    tweenTo(.6, 4.6 + r * 1.5, .6 + r * .14, v => ring.scale.setScalar(v), 'out', r * .08);
    tweenTo(1, 0, .65 + r * .14, v => ring.material.opacity = v, 'in', r * .08, () => { scene.remove(ring); ring.geometry.dispose(); ring.material.dispose(); });
  }
  for (let i = 0; i < 44; i++) {
    const m = new THREE.Mesh(partGeo, partMat(FX_COLS[i % FX_COLS.length]));
    m.position.set(x, 1.2, z); scene.add(m);
    const a = rnd(0, 6.283), sp = rnd(2.5, 6.5);
    partPool.push({ m, vx: Math.cos(a) * sp, vy: rnd(4, 8), vz: Math.sin(a) * sp, life: rnd(.9, 1.4), max: 1.4 });
  }
  for (let i = 0; i < 7; i++) glowAt(x + rnd(-2.2, 2.2), rnd(.6, 2.6), z + rnd(-2.2, 2.2), rnd(1.2, 2.4), FX_COLS[i % FX_COLS.length], .55);
  popup(x, 2.4, z, 'LEVEL ' + lvl + '!', '#ffe76a');
}
function gainXp(v) {
  G.xp += v;
  while (G.xp >= G.need) { G.xp -= G.need; G.lvl += 1; G.need = 5 + G.lvl * 4; G.pendingLvl += 1; levelFx(G.lvl); mapExpand(); if (G.lvl === 5) G.promoDue = true; if (G.lvl === 10) G.promo2Due = true; }
}
function levelChoices() {
  if (G.promoDue && !G.promo && PROMO[G.cls]) return { forced: true, list: [Object.assign({ kind: 'promo', key: 'a' }, PROMO[G.cls].a), Object.assign({ kind: 'promo', key: 'b' }, PROMO[G.cls].b)] };
  if (G.promo2Due && G.promo) return { forced: true, list: PROMO2.map(p => Object.assign({ kind: 'p2' }, p)) };
  const pool = UPGRADES.filter(u => !u.special || G.skillLv < 5).map(u => Object.assign({ kind: 'up' }, u));
  if (G.lvl >= 2) for (const k in XSKILLS) {
    const lv = xLv(k); if (lv >= XMAX) continue;
    pool.push({ kind: 'xskill', key: k, ic: XSKILLS[k].ic, t: lv ? XSKILLS[k].name + ' 강화 → Lv ' + (lv + 1) : '✨ ' + XSKILLS[k].name + ' 배우기', d: XSKILLS[k].d });
  }
  if (G.lvl >= 3 && !G.pet) {
    // 입양 후보 3마리를 매번 다르게 골라요 (고양이·돼지·여우·양·라마)
    const PETS = [
      { key: 'cat', ic: '🐱', t: '고양이 입양', d: '가까이 있는 적을 할퀴고 보석을 물어 와요' },
      { key: 'pig', ic: '🐷', t: '돼지 입양', d: '튼튼하게 적을 받아치고 보석을 모아요' },
      { key: 'fox', ic: '🦊', t: '여우 입양', d: '빠르게 달려가 적을 물고 보석을 찾아요' },
      { key: 'sheep', ic: '🐑', t: '양 입양', d: '느리지만 든든하게 보석을 지켜요' },
      { key: 'llama', ic: '🦙', t: '라마 입양', d: '멀리 침을 뱉어 적을 쓰러뜨려요' }
    ];
    for (const p of PETS.slice().sort(() => Math.random() - .5).slice(0, 3)) pool.push(Object.assign({ kind: 'pet' }, p));
  }
  return { forced: false, list: pool };
}
function applyChoice(u) {
  if (u.kind === 'promo') { G.promo = u.key; G.promoDue = false; }
  else if (u.kind === 'p2') { G.promo2 = u.id; G.promo2Due = false; if (u.id === 'p2b') { G.maxHp += 40; G.hp = Math.min(G.maxHp, G.hp + 40); } }
  else if (u.kind === 'pet') { G.pet = u.key; ensurePet(); }
  else if (u.kind === 'xskill') { G.xs = G.xs || {}; G.xs[u.key] = xLv(u.key) + 1; renderXSkills(); }
  else if (u.special) G.skillLv += 1;
  else { G.up[u.id] = (G.up[u.id] || 0) + 1; if (u.id === 'hp') { G.maxHp += 20; G.hp = Math.min(G.maxHp, G.hp + 20); } }
}
function showLevelUp() {
  if (G.pendingLvl <= 0 || modalOpen) return;
  G.pendingLvl -= 1;
  const ch = levelChoices();
  let picks;
  if (ch.forced) picks = ch.list.slice(0, 2);
  else { const copy = ch.list.slice(); picks = []; while (picks.length < 3 && copy.length) { const i = (Math.random() * copy.length) | 0; picks.push(copy.splice(i, 1)[0]); } }
  $('lvlNew').textContent = G.lvl;
  const box = $('lvlOpts'); box.innerHTML = '';
  picks.forEach(u => {
    const b = document.createElement('button');
    b.className = 'opt' + (u.kind === 'promo' || u.kind === 'p2' ? ' epic' : u.kind === 'pet' ? ' rare' : '');
    const t = u.kind === 'up' && u.special ? SKILL_UP[G.cls].t + (G.skillLv + 1) : u.t;
    const d = u.kind === 'up' && u.special ? SKILL_UP[G.cls].d : u.d;
    b.innerHTML = `<span class="ic">${u.ic}</span><span>${t}<small>${d}</small></span>`;
    b.onclick = () => {
      applyChoice(u);
      sfx('lvl'); vib('lvl'); $('lvlModal').classList.remove('show'); modalOpen = false;
      toast(`⭐ ${t}`); persistRun();
      setTimeout(() => showLevelUp(), 120);
    };
    box.appendChild(b);
  });
  $('lvlModal').classList.add('show'); modalOpen = true;
}
function showRelics(day) {
  const pool = RELICS.slice(); const picks = [];
  // 희귀도 가중치: common 3 / rare 2 / epic 1
  const w = r => r.rar === 'epic' ? 1 : r.rar === 'rare' ? 2 : 3;
  while (picks.length < 3 && pool.length) {
    const tot = pool.reduce((s, r) => s + w(r), 0); let x = Math.random() * tot, idx = 0;
    for (let i = 0; i < pool.length; i++) { x -= w(pool[i]); if (x <= 0) { idx = i; break; } }
    picks.push(pool.splice(idx, 1)[0]);
  }
  $('relicDay').textContent = day;
  const box = $('relicOpts'); box.innerHTML = '';
  picks.forEach(r => {
    const b = document.createElement('button'); b.className = 'opt ' + (r.rar === 'epic' ? 'epic' : r.rar === 'rare' ? 'rare' : '');
    const tag = r.rar === 'epic' ? '전설' : r.rar === 'rare' ? '희귀' : '일반';
    b.innerHTML = `<span class="ic">${r.ic}</span><span>${r.t}<small>${r.d}</small></span><span class="tagN">${tag}</span>`;
    b.onclick = () => {
      G.relics[r.id] = (G.relics[r.id] || 0) + 1; G.relicsPicked += 1;
      sfx('relic'); vib('relic'); $('relicModal').classList.remove('show'); modalOpen = false;
      toast(`${r.ic} ${r.t} 획득!`); updateRelicChip(); persistRun();
      setTimeout(() => afterRelic(), 200);
    };
    box.appendChild(b);
  });
  $('relicModal').classList.add('show'); modalOpen = true;
}
function afterRelic() { if (G.pendingLvl > 0) showLevelUp(); else startStory(); }
function updateRelicChip() {
  const ids = Object.keys(G.relics || {}); const c = $('relicChip');
  if (!ids.length) { c.style.display = 'none'; return; }
  c.style.display = 'block';
  c.innerHTML = ids.map(id => { const r = RELICS.find(x => x.id === id); return r ? `${r.ic}×${G.relics[id]}` : ''; }).join(' ');
}
function startStory() {
  const lines = STORY[G.day] || GENERIC;
  storyQueue = lines.slice(); openDialog();
}
function openDialog() {
  if (!storyQueue.length) { closeDialog(); return; }
  mode = 'TALK'; $('dialog').style.display = 'block'; $('line').textContent = storyQueue.shift();
}
function closeDialog() { mode = 'FIELD'; $('dialog').style.display = 'none'; }

/* ================= 밤낮 · 웨이브 ================= */
// 새 맵 테마 바닥 (눈·사막·용암). 스테이지 전환 때 호출해요.
const THEME_TEX = { snow: 'assets/maps/snow-ground.jpg', sand: 'assets/maps/sand-ground.jpg', lava: 'assets/maps/lava-ground.jpg' };
const themeCache = {};
function setGroundTheme(name) {
  const g = window.groundMesh; if (!g) return;
  if (!g.userData.homeMap) g.userData.homeMap = g.material.map;   // 처음 바닥(마을 잔디)을 기억해요
  if (!name || !THEME_TEX[name]) { g.material.map = g.userData.homeMap; g.material.needsUpdate = true; return; }
  const tex = themeCache[name] || (themeCache[name] = new THREE.TextureLoader().load(THEME_TEX[name], t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(34, 34); }));
  g.material.map = tex; g.material.needsUpdate = true;
}
// 10일차부터 설원 스테이지: 눈 바닥, 보스는 눈 늑대왕 (9일차 이하는 마을)
function applyStageTheme() {
  if (G.day >= 10) { setGroundTheme('snow'); if (G.day === 10) toast('❄ 설원 스테이지 시작! 눈 늑대왕이 나타나요'); }
  else setGroundTheme(null);
}
function nightF(c) { return sstep(DAY_LEN - 4, DAY_LEN + 6, c) * (1 - sstep(CYCLE - 8, CYCLE, c)); }
function sunTheta(c) { return c < DAY_LEN ? (c / DAY_LEN) * Math.PI : Math.PI + ((c - DAY_LEN) / NIGHT_LEN) * Math.PI; }
const DAY_HEMI = new THREE.Color(0xdff3ff), NIGHT_HEMI = new THREE.Color(0x3b4d7f);
const DAY_FOG = new THREE.Color(0xcde9f2), NIGHT_FOG = new THREE.Color(0x1b2a4d);
// 허술함: 건물이 8개 이상이면 0, 하나도 없으면 1. 건물이 적을수록 적이 더 몰리고 더 쉽게 뚫고 들어와요
function weakDefense() { return clamp((8 - Object.keys(G.b || {}).length) / 8, 0, 1); }
function startNight() {
  const isBoss = G.day % 5 === 0;
  const wk = weakDefense();
  const cnt = Math.min(90, Math.round((9 + G.day * 5) * (1 + .5 * wk)));
  spawnQ = cnt; spawnT = .2;
  const wr = Math.random(); weather = wr < .35 ? 'rain' : wr < .55 ? 'fog' : 'clear'; bossSpawned = false; midGiantDone = false;
  toast(`🌙 ${G.day}일차 밤! 적 ${cnt}마리가 와요.${wk > .3 ? '\n🕳 건물이 부족해서 더 많이 몰려와요!' : ''}${isBoss ? '\n⚠ 보스 등장!' : ''}`);
  stageBanner(`🌙 ${G.day}일차 밤`, '🎯 ' + (NIGHT_OBJECTIVE[G.day] || '다이아와 마을 지키기'));
  vib(isBoss ? 'boss' : 'warn');
  sfx('boss');
}
// 우주 연출: 'intro' = 시작할 때 운석이 행성으로 날아옴 / 'finale' = 스테이지 10 클리어 시 우주에서 운석이 깨짐
function spaceFx(kind, onDone) {
  if (!document.getElementById('spaceFxCss')) {
    const st = document.createElement('style'); st.id = 'spaceFxCss';
    st.textContent = '#spaceFx{position:fixed;inset:0;z-index:45;pointer-events:none;overflow:hidden;background:radial-gradient(ellipse at 50% 130%,#22346e,#060a1a 72%);opacity:0;transition:opacity .5s}' +
      '#spaceFx.on{opacity:1}' +
      '#spaceFx .s{position:absolute;width:2px;height:2px;background:#fff;border-radius:50%;animation:sfTw 1.4s infinite alternate}' +
      '#spaceFx .pl{position:absolute;left:50%;top:70vh;width:150vmin;height:150vmin;margin:-75vmin 0 0 -75vmin;border-radius:50%;background:radial-gradient(circle at 35% 28%,#b9f2b0,#3f9a62 55%,#1c4a35);box-shadow:0 0 70px 14px rgba(140,230,255,.35)}' +
      '#spaceFx .rk{position:absolute;left:0;top:0;width:58px;height:58px;margin:-29px 0 0 -29px;border-radius:42% 58% 52% 48%;background:radial-gradient(circle at 35% 35%,#9b8a78,#4a3d33);box-shadow:0 0 26px 8px rgba(255,130,50,.85);animation:sfFly var(--t) ease-in forwards}' +
      '#spaceFx .fg{position:absolute;left:50%;top:40%;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:30%;background:#9b8a78;box-shadow:0 0 10px 3px rgba(255,160,70,.8);animation:sfBurst 1.6s ease-out forwards}' +
      '#spaceFx .fl{position:absolute;left:50%;top:40%;width:50vmin;height:50vmin;margin:-25vmin 0 0 -25vmin;border-radius:50%;background:radial-gradient(#fff,rgba(255,220,140,0) 70%);animation:sfFlash .9s ease-out forwards}' +
      '#spaceFx .msg{position:absolute;left:0;right:0;top:12%;text-align:center;color:#fff;font:900 21px/1.5 system-ui,sans-serif;text-shadow:0 2px 10px #000;opacity:0;animation:sfMsg .6s ease-out .2s forwards}' +
      '@keyframes sfTw{from{opacity:.2}to{opacity:1}}' +
      '@keyframes sfFly{from{transform:translate(82vw,6vh) scale(.5)}to{transform:translate(50vw,38vh) scale(1.1)}}' +
      '@keyframes sfBurst{from{transform:translate(0,0) scale(1);opacity:1}to{transform:translate(var(--dx),var(--dy)) scale(.4) rotate(200deg);opacity:0}}' +
      '@keyframes sfFlash{from{transform:scale(.2);opacity:1}to{transform:scale(2.2);opacity:0}}' +
      '@keyframes sfMsg{to{opacity:1}}';
    document.head.appendChild(st);
  }
  document.getElementById('spaceFx')?.remove();
  const ov = document.createElement('div'); ov.id = 'spaceFx';
  for (let i = 0; i < 70; i++) { const s = document.createElement('span'); s.className = 's'; s.style.left = rnd(0, 100) + '%'; s.style.top = rnd(0, 100) + '%'; s.style.animationDelay = rnd(0, 1.4).toFixed(2) + 's'; ov.appendChild(s); }
  const pl = document.createElement('div'); pl.className = 'pl'; ov.appendChild(pl);
  const msg = document.createElement('div'); msg.className = 'msg'; ov.appendChild(msg);
  const rk = document.createElement('div'); rk.className = 'rk'; ov.appendChild(rk);
  document.body.appendChild(ov);
  requestAnimationFrame(() => ov.classList.add('on'));
  const end = (ms, fn) => setTimeout(fn, ms);
  const close = (ms) => end(ms, () => { ov.classList.remove('on'); end(600, () => { ov.remove(); if (onDone) onDone(); }); });
  if (kind === 'intro') {
    rk.style.setProperty('--t', '3s'); msg.textContent = '☄ 운석이 우리 다이아를 노리고 있어요! 막아 주세요!';
    close(3600);
  } else {
    rk.style.setProperty('--t', '2.2s'); msg.textContent = '🌟 우주에서 운석을 부숴 버렸어요!';
    end(2200, () => {
      rk.remove();
      const fl = document.createElement('div'); fl.className = 'fl'; ov.appendChild(fl);
      for (let i = 0; i < 12; i++) { const f = document.createElement('div'); f.className = 'fg';
        const a = i / 12 * Math.PI * 2; f.style.setProperty('--dx', (Math.cos(a) * rnd(90, 170)).toFixed(0) + 'px'); f.style.setProperty('--dy', (Math.sin(a) * rnd(90, 170)).toFixed(0) + 'px');
        ov.appendChild(f); }
    });
    close(5000);
  }
}
function stageBanner(title, sub) {   // 크게 "클리어!" 문구를 띄워요
  let el = document.getElementById('stageBanner');
  if (!el) {
    const st = document.createElement('style');
    st.textContent = '#stageBanner{position:fixed;left:50%;top:38%;transform:translate(-50%,-50%) scale(.6);z-index:40;text-align:center;pointer-events:none;opacity:0;transition:opacity .35s,transform .45s cubic-bezier(.2,1.4,.4,1);background:linear-gradient(#fff8dc,#ffe08a);border:4px solid #d9a93a;border-radius:24px;padding:14px 26px;box-shadow:0 10px 0 #b8862a,0 18px 30px rgba(60,30,0,.35)} #stageBanner.show{opacity:1;transform:translate(-50%,-50%) scale(1)} #stageBanner b{display:block;font-size:26px;font-weight:900;color:#5a3a00} #stageBanner small{display:block;font-size:14px;font-weight:700;color:#7a5a20;margin-top:4px}';
    document.head.appendChild(st);
    el = document.createElement('div'); el.id = 'stageBanner'; document.body.appendChild(el);
  }
  el.innerHTML = '<b>' + title + '</b><small>' + sub + '</small>';
  el.classList.add('show'); clearTimeout(stageBanner._t);
  stageBanner._t = setTimeout(() => el.classList.remove('show'), 2600);
}
function dawn() {
  spawnQ = 0;   // 밤에 다 못 나온 적이 아침에 튀어나오지 않게
  mons.forEach(m => { if (!m.dead) { m.state = 'flee'; } });
  bossRef = null; $('bossBar').style.display = 'none';
  if (G.day === 10) spaceFx('finale');
  G.day += 1; mapExpand(); applyStageTheme();
  if (G.down) {   // 쓰러졌던 캐릭터가 스테이지 클리어와 함께 절반 체력으로 살아나요
    G.down = false; freeze = false; G.hp = Math.max(1, Math.ceil(G.maxHp / 2));
    const dov = $('downOv'); if (dov) dov.remove();
    toast('💚 친구 덕분에 다시 일어났어요!'); trackMe();
  }
  stageBanner(`☀ ${G.day - 1}일차 클리어!`, `${G.day}일차 아침이 밝았어요`);
  screenFlash('#ffe9a0', .45, .9); glowAt(px, 2.5, pz, 9, 0xffe9a0, 1.2); hitStop(.1);
  weather = 'clear';
  profile.maxDay = Math.max(profile.maxDay || 0, G.day - 1); saveProfile();
  G.lostGems = 0;
  persistRun();
  toast(`☀ ${G.day}일차 아침이에요!`);
  pendingRelicDay = G.day - 1;
  setTimeout(() => { if (!modalOpen) showRelics(G.day - 1); }, 350);
}
function updateCycle(dt) {
  G.cycT += dt; if (G.cycT >= CYCLE) G.cycT -= CYCLE;
  if (G.endless) G.cycT = DAY_LEN + 4;
  const nf = nightF(G.cycT), now = nf > .5;
  if (now && !prevNight) startNight();
  let holdNight = false;
  if (!now && prevNight && giantRef && giantRef.kingGate && giantRef.hp > 0 && !giantRef.dead) {
    G.cycT = DAY_LEN + 10; holdNight = true; // 거대 좀비 왕을 쓰러뜨리기 전까지 새벽이 오지 않는다
    if (!updateCycle.warned) { updateCycle.warned = true; toast('👑 거대 좀비 왕을 쓰러뜨려야 다음 날로 넘어가요!'); }
  } else if (!now && prevNight) { dawn(); updateCycle.warned = false; }
  prevNight = holdNight ? true : now;
  const th = sunTheta(G.cycT);
  const sunPos = new THREE.Vector3(-Math.cos(th) * 70, Math.sin(th) * 70, -24);   // ☀️ 그림자 방향 통일
  sun.position.copy(sunPos); sun.target.position.set(0, 0, 0);
  const sunUp = clamp(Math.sin(th) * 1.4 + .15, 0, 1);
  eclipseK = lerp(eclipseK, eclipseTarget, 1 - Math.pow(.3, Math.max(dt, .0001)));   // 🌑 일식: 보스 등장 때 서서히 어두워져요
  const ek = eclipseK;
  sun.intensity = lerp(sunUp * 1.05, .06, nf) * (1 - .9 * ek); renderer.toneMappingExposure = 1 - .52 * ek;
  scene.children.forEach(c => { if (c.isHemisphereLight) { c.intensity = lerp(.85, .34, nf) * (1 - .75 * ek); c.color.copy(DAY_HEMI).lerp(NIGHT_HEMI, nf).lerp(ECLIPSE_HEMI, ek * .55); } });
  const dayW = sstep(.15, .5, sunUp);
  skyDay.opacity = (1 - nf) * dayW * (1 - ek);
  skyDusk.opacity = clamp((1 - nf) * (1 - dayW) + ek * .6 * (1 - nf), 0, 1);
  skyNight.opacity = clamp(nf + ek * .5 * (1 - nf), 0, 1);
  scene.fog.color.copy(snowOn ? SNOW_FOG : DAY_FOG).lerp(NIGHT_FOG, nf).lerp(ECLIPSE_FOG, ek * .8);
  if (makeEnemyAura._hatchMat) { const _fc = scene.fog.color; const _mix = (a, b) => a + (b - a) * .18; const _tone = new THREE.Color(_mix(.24, _fc.r), _mix(.29, _fc.g), _mix(.18, _fc.b)); makeEnemyAura._hatchMat.color.copy(_tone); makeEnemyAura._discMat.color.copy(_tone); }   // 🎨 그림자 톤이 낮·밤 안개에 녹아요
  const fk = 1 - Math.pow(.05, Math.max(dt, .0001));
  scene.fog.near = lerp(scene.fog.near, weather === 'fog' ? 8 : 52, fk);
  scene.fog.far = lerp(scene.fog.far, weather === 'fog' ? 62 : 152, fk);   // 🏔️ 지평선까지 보이게 (안개로 깊이감)
  starMat.opacity = Math.max(nf * .9, ek * .75);
  sunMesh.position.copy(sunPos.clone().normalize().multiplyScalar(120)); sunMesh.visible = sunUp > .05;
  sunMesh.material.color.setHex(0xfff1b8).lerp(new THREE.Color(0x30160a), ek);   // 해가 검게 가려져요
  if (eclipseRing) { eclipseRing.visible = ek > .03 && sunUp > .05; eclipseRing.position.copy(sunMesh.position); eclipseRing.lookAt(camera.position); eclipseRing.material.opacity = ek * .95; const rs = 1 + Math.sin(gameT * 2.2) * .04; eclipseRing.scale.setScalar(rs); }
  if (scene.userData.horizonCrystal) scene.userData.horizonCrystal.rotation.y = gameT * .15;
  moonMesh.position.copy(sunPos.clone().normalize().multiplyScalar(-120)); moonMesh.visible = nf > .25;
  $('dayChip').textContent = (G.endless ? '♾ ' + (G.wave || 1) + '웨이브' : G.day + '일차') + ' · ' + (now ? '🌙 밤' + (weather === 'rain' ? ' 🌧' : weather === 'fog' ? ' 🌫' : '') : '☀ 낮') + ' · 🌳 ' + Math.ceil(G.coreHp == null ? 200 : G.coreHp) + '/200 · 적 ' + mons.length;
  winMats.forEach(m => m.emissiveIntensity = nf * 1.1);
  towerLamps.forEach(m => m.emissiveIntensity = nf * 1.4);
  for (const k in G.b) { if (G.b[k].t !== 'LAMP') continue; const lm = bmesh[k]; if (!lm || !lm.userData.bulb) continue; lm.userData.bulb.emissiveIntensity = nf * 1.8 + .2; lm.userData.halo.material.opacity = nf * .6; }
  if (G.endless) {
    waveT -= dt;
    if (spawnQ <= 0 && waveT <= 0) {
      G.wave = (G.wave || 1) + 1; spawnQ = Math.min(60, 6 + G.wave * 3); spawnT = .2; waveT = 26;
      toast('🌊 ' + G.wave + '웨이브! 적 ' + spawnQ + '마리');
      if (G.wave > (profile.bestWave || 0)) { profile.bestWave = G.wave; saveProfile(); }
    }
  }
  if (spawnQ > 0) {
    spawnT -= dt;
    if (spawnT <= 0) {
      const boss = !G.endless && G.day % 5 === 0 && !bossSpawned && spawnQ === Math.min(40, 6 + G.day * 3);
      if (boss) { bossSpawned = true; spawnMon(G.day % 10 === 5 ? 'skeleton_king' : (G.day >= 10 ? 'snow_wolf' : 'mushroom_queen'), true); if (G.day < 10) spawnGiant('zombie_king'); }
      else if (!G.endless && !midGiantDone && spawnQ === Math.floor(Math.min(40, 6 + G.day * 3) / 2)) { midGiantDone = true; const gn = Math.min(7, 1 + aptLvSum()); for (let gi = 0; gi < gn; gi++) spawnMidGiant(); }
      else spawnMon();
      spawnQ -= 1; spawnT = Math.max(.14, .6 - G.day * .05);
    }
  }
  return nf;
}

/* ================= 건설 ================= */
function setBuildTarget(x, z) { buildTarget = { x: Math.round(x), z: Math.round(z) }; }
function canBuildAt(x, z) {
  if (Math.abs(x) > BUILD_R || Math.abs(z) > BUILD_R) return false;
  if (Math.hypot(x - MAYOR.x, z - MAYOR.z) < 1.5 || Math.hypot(x - px, z - pz) < 1.1) return false;
  const has = !!G.b[bkey(x, z)];
  if (selType === 'MOVE') return G.carry ? (!has && G.carry !== bkey(x, z)) : (has && G.b[bkey(x, z)].t === 'LAMP');
  return selType === 'REMOVE' ? has : !has;
}
let ghostMats = [];   // 미리보기에서 만든 복사 재질 (다시 만들 때 버려요)
function refreshGhostB() {
  if (ghostB) { scene.remove(ghostB); ghostB = null; }
  ghostMats.forEach(m => { try { m.dispose(); } catch (e) { } }); ghostMats = [];
  if (selType === 'REMOVE') return;
  try { ghostB = makeBuilding(selType === 'MOVE' ? 'LAMP' : selType, 0, 0); }
  catch (e) { ghostB = null; toast('⚠ 건물 미리보기를 만들지 못했어요'); return; }
  ghostB.traverse(o => { if (o.isMesh) { const m = o.material.clone(); m.transparent = true; m.opacity = .5; m.depthWrite = false; o.material = m; ghostMats.push(m); o.castShadow = false; o.receiveShadow = false; } });
  ghostB.visible = false; scene.add(ghostB);
}
function canPay(c) { return G.res.wood >= c.wood && G.res.stone >= (c.stone || 0) && (G.res.fiber || 0) >= (c.fiber || 0); }
function pay(c) { G.res.wood -= c.wood; G.res.stone -= (c.stone || 0); G.res.fiber -= (c.fiber || 0); }
const buildQueue=[];let persistT=null;
function persistSoon(){clearTimeout(persistT);persistT=setTimeout(()=>persistRun(),800);}   // 저장(JSON 직렬화)이 입력 프레임을 막지 않게
function queueBuilding(tp,x,z,k){buildQueue.push({tp,x,z,k});}   // 메쉬 생성은 프레임당 1개씩 분할
function processBuildQueue(){const q=buildQueue.shift();if(!q)return;try{const m=makeBuilding(q.tp,q.x,q.z);world.add(m);bmesh[q.k]=m;m.scale.setScalar(.01);m.position.y=2.2;tweenTo(.01,1,.5,v=>m.scale.setScalar(v),'back');tweenTo(2.2,0,.5,v=>{m.position.y=v;},'out');}catch(e){}}
function placeAt(x, z) {
  if (!buildTarget) return;
  if (Math.abs(x) > BUILD_R || Math.abs(z) > BUILD_R) { toast('이 땅에는 지을 수 없어요.'); return; }
  const k = bkey(x, z);
  if (Math.hypot(x - MAYOR.x, z - MAYOR.z) < 1.5 || Math.hypot(x - px, z - pz) < 1.1) { toast('이 자리에는 지을 수 없어요.'); return; }
  if (selType !== 'REMOVE' && (Math.hypot(x, z) < 4.3 || (selType === 'APT' && Math.hypot(x + 3.5, z) < 4.6))) { toast('보석 근처에는 지을 수 없어요.'); return; }
  if (selType === 'MINE' && Object.values(G.b).filter(b => b.t === 'MINE').length >= 3) { toast('광산은 최대 3개까지 지을 수 있어요.'); return; }
  if (selType === 'WEAVE' && Object.values(G.b).filter(b => b.t === 'WEAVE').length >= 3) { toast('직조 집은 최대 3개까지 지을 수 있어요.'); return; }
  if (selType === 'MOVE') {   // 🚚 전등 옮기기: 전등을 집고, 원하는 빈 땅에 내려놓아요
    if (!G.carry) {
      if (!G.b[k] || G.b[k].t !== 'LAMP') { toast('옮길 전등을 눌러 주세요.'); return; }
      G.carry = k; puff(x, z, 6, 0xffe08a); sfx('place'); vib('place');
      toast('🏮 전등을 들었어요. 원하는 빈 땅을 눌러 내려놓으세요.'); return;
    }
    if (G.carry === k) { G.carry = null; toast('전등을 그 자리에 두었어요.'); return; }
    if (G.b[k]) { toast('이미 지어진 땅이에요.'); return; }
    const from = G.carry, old = G.b[from]; G.carry = null;
    if (!old) return;
    delete G.b[from]; removeBuildingMesh(from); netSend('remove', { k: from });
    G.b[k] = old; netSend('build', { k, t: 'LAMP', hp: old.hp });
    queueBuilding('LAMP', x, z, k);
    puff(x, z, 10, 0xffe08a); sfx('place'); vib('place'); toast('🏮 전등을 옮겼어요!'); persistSoon(); return;
  }
  if (selType === 'REMOVE') {
    if (!G.b[k]) { toast('철거할 것이 없어요.'); return; }
    const g = G.b[k].g || 0; G.res.gems += g;
    removeBuildingMesh(k); delete G.b[k]; netSend('remove', { k });
    puff(x, z, 8); toast(g ? `철거했어요. 보석 ${g}개를 돌려받았어요.` : '철거했어요.');
    persistSoon(); return;
  }
  if (G.b[k]) { toast('이미 지어진 땅이에요. 🧹로 먼저 철거하세요.'); return; }
  const c = BUILD[selType];
  if (!canPay(c)) { toast(`재료가 부족해요. 🪵${c.wood} 🪨${c.stone}${c.fiber ? ' 🌿' + c.fiber : ''} 필요해요.`); return; }
  pay(c);
  const b = { t: selType, hp: c.hp + relicCount('stone') * 10, g: 0 }; G.b[k] = b;
  netSend('build', { k, t: selType, hp: b.hp });
  queueBuilding(selType, x, z, k);
  puff(x, z, 10, 0xf6e6c0); sfx('place'); vib('place');
  toast(`${c.name}을(를) 지었어요!`); persistSoon();
}

/* ================= 입력 ================= */
function twoTap(btn, msg, fn) {
  const label = btn.textContent; let armed = false;
  btn.onclick = () => {
    if (!loadRun() || armed) { armed = false; btn.textContent = label; fn(); return; }
    armed = true; btn.textContent = msg;
    setTimeout(() => { if (armed) { armed = false; btn.textContent = label; } }, 4000);
  };
}
function setupInput() {
  const pad = $('pad'), knob = $('knob');
  const joyMove = (cx, cy) => {
    const r = pad.getBoundingClientRect(); let dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy), m = 48; if (d > m) { dx = dx / d * m; dy = dy / d * m; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    const k = Math.hypot(dx, dy) / m, ang = Math.atan2(dy, dx), kk = k < .12 ? 0 : (k - .12) / .88;
    joy.x = Math.cos(ang) * kk; joy.z = Math.sin(ang) * kk;
  };
  let joyId = null;
  pad.addEventListener('pointerdown', e => { e.stopPropagation(); joyId = e.pointerId; pad.setPointerCapture && pad.setPointerCapture(e.pointerId); joyMove(e.clientX, e.clientY); });
  pad.addEventListener('pointermove', e => { if (e.pointerId === joyId) joyMove(e.clientX, e.clientY); });
  const joyEnd = e => { if (e.pointerId !== joyId) return; joyId = null; joy.x = 0; joy.z = 0; knob.style.transform = 'translate(0px,0px)'; };
  pad.addEventListener('pointerup', joyEnd); pad.addEventListener('pointercancel', joyEnd);
  window.addEventListener('keydown', e => { if (e.key.startsWith('Arrow')) e.preventDefault(); keys[e.key.toLowerCase()] = true; });
  document.addEventListener('pointerdown', e => { if (!e.target.closest || !e.target.closest('input,textarea')) { const a = document.activeElement; if (a && a.blur && a !== document.body && !a.closest('input,textarea')) a.blur(); } }, true);
  window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; if (e.code === 'KeyA' || e.code === 'KeyE') { attackHeld = false; chargeRelease(false); } if (advChg && advChg.src === 'key' && advChg.pid === e.code) releaseAdvCharge('key'); });
  // 왼손 행동 키: A 공격 · S 스킬 · D 건설 · Z 채집 · X 대화/거래 · Space 건물 놓기
  const KEY_ACT = { KeyA: 'bHit', KeyE: 'bHit', KeyS: 'bSkill', KeyD: 'bBuild', KeyZ: 'bGather', KeyX: 'bTalk', KeyF: 'bSnipe' };
  window.addEventListener('keydown', e => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (!running || modalOpen || e.repeat) return;
    if (e.code === 'KeyQ') { e.preventDefault(); camTurn(-1); return; }
    if (/^Digit[1-4]$/.test(e.code)) { e.preventDefault(); const slot = +e.code.slice(5) - 1; flashKey(String(slot + 1), advSkills()[slot].kr);
      if (advIsChargeKey(advSkills()[slot].key) && beginAdvCharge(slot, 'key', e.code)) return;
      castAdvSkill(slot, .9, 0); return; }
    if (e.code === 'Digit5') { e.preventDefault(); castAdvTen('voidgrip'); return; }
    if (e.code === 'Digit6') { e.preventDefault(); castAdvTen('kon'); return; }
    if (e.code === 'Digit7') { e.preventDefault(); castAdvTen('sinkhole'); return; }
    if (e.code === 'Digit8') { e.preventDefault(); castAdvTen('bigslash'); return; }
    if (e.code === 'Digit9') { e.preventDefault(); castAdvTen('aptdrop'); return; }
    if (e.code === 'Digit0') { e.preventDefault(); castAdvTen('barrier'); return; }   // 0번 완전 결계 (10번 파도는 음성)
    if (e.code === 'KeyH') { e.preventDefault(); toggleAdvHands(); return; }
    if (e.code === 'KeyT') { e.preventDefault(); toggleAdvSlow(); return; }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { flashKey('Shift', '달리기'); return; }
    if (e.code === 'F3') { e.preventDefault(); toggleFps(); return; }
    if (e.code === 'KeyC') { scopeLock = !scopeLock; flashKey('C', scopeLock ? '줌 조준' : '줌 끔'); return; }
    if (e.code === 'Space' && sniper) { e.preventDefault(); fireSniper(); return; }
    if (e.code === 'Space' && !buildMode) { e.preventDefault(); doJump(); return; }   // 건설 중 Space=놓기, 점프는 버튼
         if (e.code === 'Space' && buildMode && buildTarget) { e.preventDefault(); flashKey('Space', '건물 놓기'); placeAt(buildTarget.x, buildTarget.z); return; }
    const id = KEY_ACT[e.code]; if (!id) return;
    const el = $(id); if (!el || el.classList.contains('hide-btn') || el.offsetParent === null) return;
    e.preventDefault();
    el.classList.add('kpress'); setTimeout(() => el.classList.remove('kpress'), 140);
    flashKey(e.code.replace('Key', ''), (el.title || '').replace(/\s*\(.*\)$/, ''));
    if (id === 'bHit') { if (!e.repeat) { chargeEl = $('bHit'); chargeStart(false); } return; }
    el.click();
  });
  { const bs = document.createElement('button'); bs.id = 'bSnipe'; bs.className = 'rb skill hide-btn'; bs.innerHTML = '<span id="snipeTxt">🎯 저격</span>'; bs.title = '저격 (F)'; $('bSkill').insertAdjacentElement('afterend', bs); bs.onclick = toggleSniper; wireMovableBtn(bs); }
  [['bHit', 'A'], ['bSkill', 'S'], ['bBuild', 'D'], ['bGather', 'Z'], ['bTalk', 'X'], ['bSnipe', 'F']].forEach(([id, k]) => { $(id).dataset.key = k; });
  // 시선 회전 키 안내는 Q/E 입력 시 표시
  // 건축 중에 다른 버튼을 누르면 건축 모드가 꺼져요
  ['bHit', 'bPadAtk', 'bSkill', 'bJump', 'bRun', 'bTalk', 'bGather', 'bUp', 'bSnipe', 'pause', 'topTog', 'bFp', 'bXh', 'bRunLock', 'bCodex'].forEach(id => {
    const el = document.getElementById(id); if (!el) return;
    el.addEventListener('pointerdown', () => { if (buildMode) { buildMode = false; $('palette').style.display = 'none'; $('bBuild').classList.remove('on'); $('bBuild').textContent = '🔨 건설'; ghost.visible = false; if (ghostB) ghostB.visible = false; } }, true);
  });
  $('bJump').addEventListener('pointerdown', e => { if (e.button > 0) return; e.preventDefault(); doJump(); });
  $('bJump').onclick = () => {}; setupHitGrip();
  $('bHit').title = '공격 (A · E)'; $('bSkill').title = '스킬 (S)'; $('bBuild').title = '건설 (D) · 놓기 Space';
  $('bGather').title = '채집 (Z)'; $('bTalk').title = '대화/거래 (X)';
  // 화면 드래그로 카메라, 짧게 누르면 공격/건설
  let ptr = null; const camPtrs = new Map(); let pinchD = 0;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitP = new THREE.Vector3();
  const pickGround = (cx, cy) => { const r = cv.getBoundingClientRect(); ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); return ray.ray.intersectPlane(plane, hitP) ? { x: hitP.x, z: hitP.z } : null; };
  app.addEventListener('contextmenu', e => e.preventDefault());
  app.addEventListener('wheel', e => { if (mode === 'FIELD' && !modalOpen) { settings.camDist = clamp((settings.camDist || 19) + Math.sign(e.deltaY) * 1.6, 10, 32); lastDrag = gameT; } }, { passive: true });   // 🖱️ 휠 줌
window.addEventListener('pointerup', e => { if (e.button === 2) scopeHold = false; });
window.addEventListener('pointercancel', () => { scopeHold = false; });
app.addEventListener('pointerdown', e => {
  if (e.button === 2) { scopeHold = true; e.preventDefault(); return; }
  if (e.button === 0 && scopeOn() && e.target && e.target.tagName === 'CANVAS' && mode === 'FIELD' && !modalOpen) { attackNow(true); }
    if (e.target.closest('button,#palette,#dialog,.modal,#pad,input')) return;
    camPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (camPtrs.size === 2) { const [a,b] = [...camPtrs.values()]; pinchD = Math.hypot(a.x-b.x, a.y-b.y); ptr = null; return; }   // 🤏 두 손가락 핀치 = 카메라 줌
    ptr = { id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, t0: performance.now(), mv: false };
    if (buildMode && !fpMode) { const p = pickGround(e.clientX, e.clientY); if (p) setBuildTarget(p.x, p.z); }
  });
  window.addEventListener('pointermove', e => {
    if (camPtrs.has(e.pointerId)) { camPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (camPtrs.size === 2) { const [a,b] = [...camPtrs.values()]; const d2 = Math.hypot(a.x-b.x, a.y-b.y);
        if (pinchD > 0 && d2 > 0) { settings.camDist = clamp((settings.camDist || 19) * pinchD / d2, 10, 32); lastDrag = gameT; }
        pinchD = d2; return; } }
    if (buildMode && !fpMode && e.pointerType === 'mouse') { const p = pickGround(e.clientX, e.clientY); if (p) setBuildTarget(p.x, p.z); }
    if (!ptr || e.pointerId !== ptr.id) return;
    const dx = e.clientX - ptr.lx, dy = e.clientY - ptr.ly;
    if (Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy) > 8) ptr.mv = true;
    if (ptr.mv) { camYawT = null; camYaw -= dx * .0065; camPitch = clamp(camPitch - dy * .0045, -.5, 1.25); lastDrag = gameT; }
    ptr.lx = e.clientX; ptr.ly = e.clientY;
  });
  window.addEventListener('pointerup', e => {
    camPtrs.delete(e.pointerId); if (camPtrs.size < 2) pinchD = 0;
    if (!ptr || e.pointerId !== ptr.id) return;
    const tap = !ptr.mv && performance.now() - ptr.t0 < 350;
    if (tap && mode === 'FIELD' && !modalOpen) {
      if (buildMode) { if (buildTarget) placeAt(buildTarget.x, buildTarget.z); }
      else { attackNow(true); }
    }
    ptr = null;
  });
  // 버튼
  const runBtn = $('bRun');
  let runPid = null;
  runBtn.addEventListener('pointerdown', e => { e.stopPropagation(); runPid = e.pointerId; runKey = true; runBtn.classList.add('on'); });
  const runOff = e => { if (e && runPid !== null && e.pointerId !== runPid) return; runPid = null; runKey = false; runBtn.classList.remove('on'); };   // 다른 터치 떼도 달리기 유지
  const rl = $('bRunLock');
  if (rl) rl.onclick = () => { runLock = !runLock; rl.textContent = runLock ? '🏃 고정 켬' : '🏃 고정 끔'; rl.style.background = runLock ? '#ffe2a8' : ''; };
  window.addEventListener('pointerup', runOff); window.addEventListener('pointercancel', runOff);
  // 공격 버튼: 누르고 있으면 기를 모으고, 떼면 발사 (짧게 누르면 일반 공격)
  // 공격 버튼을 누른 채 손가락(마우스)을 움직이면, 그 자리에 번개가 떨어져요
  window.addEventListener('pointermove', e => {
    if (!chargeOn || chargePid === null || e.pointerId !== chargePid) return;
    const hb = chargeEl || $('bHit'), r = hb ? hb.getBoundingClientRect() : null;
    const cx = r ? r.left + r.width / 2 : chargeSX, cy = r ? r.top + r.height / 2 : chargeSY;
    const dx = e.clientX - cx, dy = e.clientY - cy, L = Math.hypot(dx, dy);
    if (L < 6) { aimOverride = null; return; }
    chargeMoved = true;
    // 방향키처럼: 끌어간 방향 = 화면 기준 방향, 많이 끌수록 멀리 떨어뜨려요
    const c = CLS[G.cls], dist = Math.min(1, L / 60) * c.rng * 1.4 + 1.2;
    const nx = dx / L, ny = dy / L;
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    const wx = rx * nx + fx * (-ny), wz = rz * nx + fz * (-ny);
    aimOverride = { x: px + wx * dist, z: pz + wz * dist };
  });
  const wireAttack = (id, assist) => {
    const el = $(id);
    el.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      if (document.body.classList.contains('btn-edit')) return;   // 위치 조작 중에는 공격하지 않아요
      e.preventDefault(); pointerFired = true;
      if (id === 'bPadAtk') { if (mode === 'FIELD' && !modalOpen && !buildMode) { aimOverride = null; fireLightningLine(); } return; }   // 왼쪽: 누르는 순간 조준선으로 곧장 (기 모으기·끌기 없음)
      chargePid = e.pointerId; chargeEl = el; chargeSX = e.clientX; chargeSY = e.clientY; chargeStart(assist);
    });
    const rel = () => { chargeRelease(assist); setTimeout(() => { pointerFired = false; }, 60); };
    el.addEventListener('pointerup', rel); el.addEventListener('pointercancel', rel);
    el.onclick = () => { if (document.body.classList.contains('btn-edit')) return; if (pointerFired) { pointerFired = false; return; } if (id === 'bPadAtk') { fireLightningLine(); return; } chargeEl = el; chargeStart(assist); chargeRelease(assist); };
  };
  wireAttack('bHit', false); wireAttack('bPadAtk', true);
  // 채팅 입력 · 빠른 말풍선 · 음성 입력
  const sendIn = () => { const inp = $('chatIn'); sendChat(inp.value); inp.value = ''; };
  $('bChatSend').onclick = sendIn;
  $('chatTog').onclick = () => { const b = $('chatBody'); const open = b.style.display === 'none'; b.style.display = open ? 'flex' : 'none'; $('chatTog').textContent = open ? '💬 채팅 ▴' : '💬 채팅 ▾'; };
  $('chatIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendIn(); } });
  document.querySelectorAll('#chatBox .qk').forEach(b => b.onclick = () => sendChat(b.dataset.q));
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  $('bVoice').onclick = () => {
    if (voiceRec) { voiceRec.stop(); return; }
    if (!SR) { toast('이 브라우저는 음성 입력을 지원하지 않아요. 글자로 입력해 주세요.'); return; }
    const rec = new SR(); rec.lang = 'ko-KR'; rec.interimResults = false; rec.maxAlternatives = 1; rec.continuous = false;
    voiceRec = rec; $('bVoice').textContent = '🔴';
    rec.onresult = e => { const t = e.results[0] && e.results[0][0].transcript; sendChat(t); };
    rec.onerror = e => {
      const msg = { 'not-allowed': '마이크 권한이 막혀 있어요. 주소창의 권한을 허용하거나 새 탭에서 열어 주세요.', 'service-not-allowed': '이 화면에서는 음성 인식을 쓸 수 없어요. 새 탭에서 열어 주세요.', 'no-speech': '말소리가 들리지 않았어요. 다시 눌러 말해 주세요.', 'audio-capture': '마이크를 찾을 수 없어요.', 'network': '음성 인식 서버에 연결할 수 없어요.' }[e.error] || '음성을 알아듣지 못했어요.';
      toast(msg);
    };
    rec.onend = () => { voiceRec = null; $('bVoice').textContent = '🎤'; };
    try { rec.start(); } catch (e) { voiceRec = null; $('bVoice').textContent = '🎤'; }
  };
  $('bSkill').onclick = useSkill;
  const advHandBtn = $('advHandBtn'); if (advHandBtn) advHandBtn.onclick = () => toggleAdvHands();
  $('bBuild').onclick = () => {
    buildMode = !buildMode;
    $('palette').style.display = buildMode ? 'flex' : 'none';
    $('bBuild').classList.toggle('on', buildMode);
    $('bBuild').textContent = buildMode ? '✅ 건설 끝' : '🔨 건설';
    if (buildMode && !buildTarget) setBuildTarget(px + Math.sin(rotY) * 3, pz + Math.cos(rotY) * 3);
    if (!buildMode) { ghost.visible = false; if (ghostB) ghostB.visible = false; }
    else { refreshGhostB(); toast('건물을 고르고 땅을 톡 누르면 바로 지어져요.'); }
  };
  (function palSetup() {
    const pal = $('palette'), h = $('palGrip'), op = $('palOp'); if (!pal || !h || !op) return;
    let st = {}; try { st = JSON.parse(localStorage.getItem('farm_pal') || '{}'); } catch (e) { }
    const save = () => { try { localStorage.setItem('farm_pal', JSON.stringify(st)); } catch (e) { } };
    const apply = () => {
      pal.style.opacity = (st.op || 100) / 100; op.value = st.op || 100;
      if (st.x != null) {
        pal.style.left = Math.max(0, Math.min(innerWidth - 80, st.x)) + 'px'; pal.style.top = Math.max(0, Math.min(innerHeight - 60, st.y)) + 'px';
        pal.style.right = 'auto'; pal.style.bottom = 'auto'; pal.style.transform = 'none'; pal.style.width = 'max-content'; pal.style.maxWidth = '92vw';
      }
    };
    apply();
    op.addEventListener('input', () => { st.op = +op.value; apply(); save(); });
    op.addEventListener('pointerdown', e => e.stopPropagation());
    let dr = null;
    h.addEventListener('pointerdown', e => { const r = pal.getBoundingClientRect(); dr = { sx: e.clientX, sy: e.clientY, x: r.left, y: r.top }; h.setPointerCapture(e.pointerId); e.preventDefault(); });
    h.addEventListener('pointermove', e => {
      if (!dr) return;
      st.x = Math.round(dr.x + e.clientX - dr.sx); st.y = Math.round(dr.y + e.clientY - dr.sy); apply();
    });
    const end = () => { if (dr) { dr = null; save(); } };
    h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
  })();
  document.querySelectorAll('.pi').forEach((el, i) => { if (i < 9 && !el.querySelector('.kn')) { const b = document.createElement('b'); b.className = 'kn'; b.textContent = String(i + 1); b.style.cssText = 'position:absolute;top:-6px;left:-4px;background:#3a2f36;color:#fff;border-radius:8px;padding:0 5px;font-size:11px;line-height:16px'; el.style.position = 'relative'; el.prepend(b); } });
  window.addEventListener('keydown', e => {   // 건설 모드에서 1~8 숫자 키로 건물을 골라요
    if (!buildMode || modalOpen || !/^[1-9]$/.test(e.key) || (e.target && e.target.closest && e.target.closest('input,textarea'))) return;
    const el = document.querySelectorAll('.pi')[+e.key - 1]; if (el) { e.preventDefault(); el.click(); flashKey(e.key, el.textContent.replace(/\d+/, '').trim().slice(0, 6)); }
  });
  document.querySelectorAll('.pi').forEach(el => { el.onclick = () => { selType = el.dataset.t; document.querySelectorAll('.pi').forEach(x => x.classList.toggle('on', x === el)); if (buildMode) refreshGhostB(); }; });
  $('bGather').onclick = () => { const n = nearestNode(2.6); if (n) harvest(n); };
  $('bTalk').onclick = () => {
    if (mode !== 'FIELD') return;
    const nm = Math.hypot(px - MAYOR.x, pz - MAYOR.z) < 2.8, nv = nearVillager(3.2);
    if (nm || !nv) { storyQueue = (STORY[G.day] || GENERIC).slice(); openDialog(); } else tradeWith(nv);
  };
  $('bUp').onclick = () => { const nb = nearBuilding(3.2); if (nb && mode === 'FIELD') upgradeBuilding(nb.k); };
  $('bCodex').onclick = () => { if (mode === 'FIELD' && !modalOpen) openCodex(); };
  $('bCodexClose').onclick = closeCodex;

  $('bNext').onclick = () => { if (storyQueue.length) openDialog(); else closeDialog(); };
  // 대화 중에는 화면(대화창)을 누르거나 Enter·Space로 다음 줄로 넘어가요
  $('dialog').addEventListener('click', e => { if (e.target.closest('button')) return; $('bNext').click(); });
  window.addEventListener('keydown', e => {
    if (mode !== 'TALK' || (e.key !== 'Enter' && e.key !== ' ')) return;
    if (e.target && e.target.closest && e.target.closest('input,textarea')) return;
    e.preventDefault(); $('bNext').click();
  });
  $('pause').onclick = () => { if (!modalOpen) openPause(); };
  $('bResume').onclick = closePause;
  $('bReset').onclick = () => { if (confirm('처음부터 다시 시작할까요?')) { localStorage.removeItem(RUN_KEY); location.reload(); } };
  $('bFp').onclick = () => { fpMode = !fpMode; syncSettingsBtns(); toast(fpMode ? '1인칭 시점이에요. 몰입해 보세요!' : '3인칭 시점으로 돌아왔어요.'); };
  const advZoom = (d) => { if (fpMode && d > 0) { fpMode = false; syncSettingsBtns(); toast('3인칭 시점으로 돌아왔어요.'); return; } settings.camDist = clamp((settings.camDist || 19) + d, 10, 32); if (settings.camDist <= 10.01 && d < 0) { fpMode = true; syncSettingsBtns(); toast('1인칭 시점이에요.'); } lastDrag = gameT; saveSettings(); };
  if ($('bZoomIn')) $('bZoomIn').onclick = () => advZoom(-2.4);
  if ($('bZoomOut')) $('bZoomOut').onclick = () => advZoom(2.4);
  $('bCodex').onclick = () => { if (mode === 'FIELD' && !modalOpen) openCodex(); };
  $('bInvite').onclick = openInvite; $('bCopy').onclick = copyInvite; $('bShare').onclick = shareInvite;
  $('friendChip').onclick = () => (NET.ch && !LOBBY.open && !running ? showLobby() : openInvite());
  $('bLobbyClose').onclick = closeLobby; $('waitChip').onclick = () => { const ids = Object.keys(NET.waitList); if (!ids.length) return; ids.forEach(id => netSend('admit', { to: id })); NET.waitList = {}; updWaitChip(); toast('🌿 대기 중인 친구들을 들여보냈어요'); };
  $('hudTog').onclick = () => { try { $('hud').classList.toggle('collapsed'); } catch (e) { showErr('접기: ' + e.message); } };
  $('bXh').onclick = () => { xhOn = !xhOn; $('bXh').textContent = xhOn ? '🎯 조준점 켬' : '🎯 조준점 끔'; };
  $('topTog').onclick = () => { const f = $('topR').classList.toggle('folded'); $('topTog').textContent = f ? '☰' : '✕'; };
  $('bSound').onclick = () => { settings.sfx = !settings.sfx; saveSettings(); syncSettingsBtns(); if (settings.sfx) { audio(); sfx('place'); } };
  $('bVib').onclick = () => { settings.vib = !settings.vib; saveSettings(); syncSettingsBtns(); if (settings.vib) vib('place'); };
  $('bAgain').onclick = () => { localStorage.removeItem(RUN_KEY); location.reload(); };
  $('bMenu').onclick = () => { location.reload(); };
  // 이름 · 직업 · 시작
  document.querySelectorAll('#colorPick .sw').forEach(x => x.classList.toggle('on', +x.dataset.k === (profile.color | 0)));
  const heroCols = ['#ffd34d','#ff8fb8','#7fd0ff','#8fe08a','#b99cff','#ff9f5a'];
  const paintHero = () => {
    const f = $('heroFace'), n = $('heroName'), d = $('heroDesc'); if (!f) return;
    f.textContent = { mage: '🧙', archer: '🏹', warrior: '⚔️' }[profile.cls] || '🧙';
    f.style.borderColor = heroCols[profile.color | 0] || heroCols[0];
    if (n) n.textContent = profile.nick || '모험가';
    if (d) d.innerHTML = ({ mage: '마법사 · 번개로 여럿을 한 번에 묶어요.', archer: '궁수 · 화살비로 넓은 곳을 쓸어요.', warrior: '전사 · 가까이서 회전 베기로 밀어내요.' }[profile.cls] || '') + '<br>스킬은 음성으로 “결계”, “1번”부터 “13번”, “영역전개”라고 외치면 나가요.';
  };
  document.querySelectorAll('#colorPick .sw').forEach(b => b.onclick = () => {
    profile.color = +b.dataset.k; saveProfile(); tintPlayer(); paintHero();
    document.querySelectorAll('#colorPick .sw').forEach(x => x.classList.toggle('on', x === b));
  });
  document.querySelectorAll('#classPick .cbtn').forEach(b => b.onclick = () => {
    profile.cls = b.dataset.c; saveProfile();
    document.querySelectorAll('#classPick .cbtn').forEach(x => x.classList.toggle('on', x === b));
    $('storyLine').textContent = { mage: '마법사: 번개로 여럿을 한 번에 묶어요.', archer: '궁수: 화살비로 넓은 곳을 쓸어요.', warrior: '전사: 가까이서 회전 베기로 밀어내요.' }[profile.cls]; paintHero();
  });
  // 모험 시작: 저장된 모험이 있으면 이어서, 없으면 새로 시작
  $('bStart').onclick = () => startGame(!!loadRun());
  // 새로 시작 / 함께하기: 저장 기록이 있으면 한 번 더 눌러야 실행 (확인창 confirm()은 샌드박스에서 막힐 수 있어 사용하지 않음)
  twoTap($('bNew'), '⚠ 한 번 더 누르면 기록이 지워져요', () => { localStorage.removeItem(RUN_KEY); startGame(false); });
  $('bCoop').onclick = () => openLobby();   // 👥 함께하기: 먼저 대기실(방)을 만들고, 방장이 시작하면 5초 뒤에 함께 시작해요
  $('bHome').onclick = goHome;
  $('bLobbyStart').onclick = () => (NET.host ? hostStart() : guestStart());
  $('bReady').onclick = () => {
    NET.ready = !NET.ready; if (NET.ch) NET.ch.track(presenceMeta());
    toast(NET.ready ? '✅ 준비 완료! 방장 화면의 시작 버튼에 불이 들어와요' : '준비를 취소했어요');
    renderLobby();
  };
  $('bLobbyShare').onclick = shareLink;
  $('bLobbyCopy').onclick = copyInvite;
  $('bLobbyHome').onclick = goHome;
  $('bLobbyDuel').onclick = lobbyDuel;
  $('bContinue').onclick = () => startGame(true);
  // 홈 화면의 업데이트 확인: 설정의 업데이트 확인과 같은 기능을 바로 실행해요
  $('bHomeUpd').onclick = () => { try { const sb = $('bSettings'); if (sb) sb.click(); } catch (e) { } setTimeout(() => { try { checkUpdate(); } catch (e) { } }, 50); };
  // 설정 > 공격·스킬 버튼 위치 조작: 끌어서 옮기고 완료를 누르면 이 기기에 저장돼요
  $('bBtnEdit').onclick = () => {
    const pm = $('pauseModal'); if (pm && pm.classList.contains('show') && typeof closePause === 'function') closePause();
    document.querySelectorAll('.modal.show').forEach(m => m.classList.remove('show'));
    document.body.classList.add('btn-edit'); $('btnEditBar').style.display = 'flex';
    toast('공격·스킬 버튼을 끌어서 원하는 자리에 두세요');
  };
  $('bBtnEditDone').onclick = () => { document.body.classList.remove('btn-edit'); $('btnEditBar').style.display = 'none'; toast('버튼 위치를 저장했어요'); };
  $('bBtnReset').onclick = () => {
    ['bHit', 'bPadAtk', 'bSkill', 'bJump', 'bRun', 'bSnipe'].forEach(id => { try { localStorage.removeItem('farm-btnpos-' + id); } catch (e) { } });
    layoutByOrientation(); toast('버튼을 기본 위치로 되돌렸어요');
  };
  setupInAppBrowser();
  $('bInviteJoin').onclick = () => {
    const code = (($('inviteJoinCode').value || '').match(/\d{6}/) || [])[0] || '';
    if (!ROOM_RE.test(code)) { toast('6자리 방 코드를 입력해 주세요'); return; }
    const nk = (($('inviteNick').value || '').trim() || nickOf()).slice(0, 10);
    if (!nk) { toast('아이디를 입력해 주세요'); $('inviteNick').focus(); return; }
    profile.nick = nk; saveProfile(); $('nick').value = nk; $('joinNick').value = nk;
    netPending = code; enterWaiting();
  };
  $('bJoin').onclick = () => {
    // 초대 링크를 통째로 붙여넣어도 6자리 코드만 골라내요
    const code = (($('joinCode').value || '').match(/\d{6}/) || [])[0] || '';
    if (!ROOM_RE.test(code)) { toast('초대 링크나 6자리 코드를 붙여넣어 주세요'); return; }
    const nk = (($('joinNick').value || '').trim() || nickOf()).slice(0, 10);
    if (!nk) { toast('아이디를 입력해 주세요'); $('joinNick').focus(); return; }
    profile.nick = nk; saveProfile(); $('nick').value = nk; $('joinNick').value = nk;
    netPending = code; enterWaiting();
  };
  $('nick').value = profile.nick || ''; $('joinNick').value = profile.nick || '';
  $('nick').addEventListener('input', () => { profile.nick = $('nick').value.trim().slice(0, 10); saveProfile(); paintHero(); }); paintHero();
}
// 나무·돌·덤불을 쓰러뜨려 아이템을 얻습니다 (벌목 버튼, 공격 키 모두 이 함수를 씀)
function harvest(n) {
  n.alive = false;
  const gain = 1 + relicCount('seed');
  if (n.kind === 'tree') { G.res.wood += gain; n.rt = 40; toast('🪵 나무 +' + gain); }
  else if (n.kind === 'rock') { G.res.stone += gain; n.rt = 60; toast('🪨 돌 +' + gain); }
  else { G.res.fiber += 1; n.rt = 30; toast('🌿 섬유 +1'); }
  tweenTo(1, 0, .3, v => n.g.scale.setScalar(Math.max(.001, v)), 'in');
  puff(n.g.position.x, n.g.position.z, 6, n.kind === 'rock' ? 0xd9d4c8 : 0xc9e6a2);
  persistRun();
}
// 조준(카메라 방향 또는 캐릭터 정면)에 있는 가장 가까운 채집물 — 멀리서도 쓰러뜨릴 수 있어요
function aimNode(maxD) {
  let best = null, bs = 1e9;
  const aiming = scopeOn() || sniper;
  const fx = aiming ? -Math.sin(camYaw) : Math.sin(rotY), fz = aiming ? -Math.cos(camYaw) : Math.cos(rotY);
  for (const kind in nodes) for (const n of nodes[kind]) {
    if (!n.alive) continue;
    const dx = n.g.position.x - px, dz = n.g.position.z - pz, d = Math.hypot(dx, dz);
    if (d > maxD || d < .01) continue;
    const dot = (dx * fx + dz * fz) / d; if (dot < .55) continue;
    const sc = d * (2 - dot); if (sc < bs) { bs = sc; best = n; }
  }
  return best;
}
function nearestNode(maxD) {
  let best = null, bd = maxD;
  for (const kind in nodes) for (const n of nodes[kind]) {
    if (!n.alive) continue;
    const d = Math.hypot(n.g.position.x - px, n.g.position.z - pz);
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}
function syncSettingsBtns() { $('bFp').textContent = fpMode ? '👁 1인칭' : '👁 3인칭'; $('bSound').textContent = settings.sfx ? '🔊 소리 켬' : '🔇 소리 끔'; $('bVib').textContent = settings.vib ? '📳 진동 켬' : '📴 진동 끔'; }
function ensureRoom() {
  if (NET.code && NET.ch) return Promise.resolve(true);   // 이미 방에 있으면 그 방을 그대로 써요
  if (!G.room) G.room = makeRoomCode();
  persistRun();
  return netCreateRoom(G.room).then(ok => {
    if (!ok) { toast('방 만들기에 실패했어요. 잠시 후 다시 눌러 주세요.'); return false; }
    netConnect(G.room); return true;
  });
}
/* 🌐 초대·공유 링크의 '공개 주소'
   ── 앱(APK)은 게임을 http://127.0.0.1:포트 로 띄워요. 그 주소를 그대로 복사하면 친구 폰에서는
      ERR_CONNECTION_REFUSED 로 안 열리기 때문에, 내부 주소(localhost·127.0.0.1·file:)일 때는
      항상 공개 주소(GitHub Pages)로 만들어 링크를 보냅니다. */
const PUBLIC_SITE = 'https://aa7230-max.github.io/pot-game/';
// 📱 앱(APK)으로 켰는지 — 앱이면 웹 새로고침 대신 새 APK를 받아 덮어 설치해요
const IS_APP = /[?&]src=apk\b/.test(location.search) || !!window.Capacitor || location.hostname === 'farmgame.local' || !!window.FarmNativeVoice || !!window.FarmAndroid;
// 📱 앱 전용 다리(MainActivity 의 window.FarmAndroid) — 있으면 앱 안에서 바로 핫패치해요
const FARM_APP = (typeof window.FarmAndroid !== 'undefined' && window.FarmAndroid) ? window.FarmAndroid : null;
const APP_PATCH_READY = IS_APP && !!FARM_APP && typeof FARM_APP.applyPatch === 'function';
try { window.__farmApp = { isApp: IS_APP, patchReady: APP_PATCH_READY }; } catch (e) { }
const LOCAL_HOST_RE = /^(127\.|localhost$|0\.0\.0\.0$|\[::1\]$)/i;
function publicBase() {
  const h = String(location.hostname || '').toLowerCase();
  const priv = !h || LOCAL_HOST_RE.test(h) || location.protocol === 'file:' || !/^https?:$/.test(location.protocol);
  if (priv || IS_APP) return PUBLIC_SITE;
  const path = location.pathname && location.pathname !== '/index.html' ? location.pathname : '/';
  return location.origin + path;
}
// 초대 링크: claude.ai 안에서는 아티팩트 주소, 그 밖에는 '공개 주소'를 써요
const PUBLIC_APP_URL = /claude\.ai$/i.test(location.hostname) ? 'https://claude.ai/artifact/7Yvq77hcn7N4UBNfpBqaB1' : publicBase();
function inviteLink() {
  const code = NET.code || (G && G.room);
  return PUBLIC_APP_URL + (code ? '#room=' + code : '');
}
// 복사: 보안 연결이면 클립보드, 아니면 임시 입력칸으로 복사. 그래도 안 되면 링크를 화면에 띄워요
function copyText(t) {
  const fallback = () => {
    const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove();
    if (ok) toast('📋 초대 링크를 복사했어요'); else showLinkBox(t);
  };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(() => toast('📋 초대 링크를 복사했어요'), fallback);
  else fallback();
}
function showLinkBox(t) { const b = $('inviteBox'); if ($('inviteLink')) $('inviteLink').textContent = t; if (b) b.style.display = 'block'; if ($('inviteCode')) $('inviteCode').textContent = NET.code || ''; }
function copyInvite() { copyText(inviteLink()); }
// 카카오톡 안 브라우저는 접속이 자주 끊겨요. 들어오면 바깥 브라우저로 열도록 안내해요
function setupInAppBrowser() {
  if (!/KAKAOTALK/i.test(navigator.userAgent || '')) return;
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;left:8px;right:8px;top:8px;z-index:200;background:#fff6e0;border:2px solid #c9a46a;border-radius:14px;padding:8px 10px;font:800 12px system-ui,sans-serif;color:#4a3320;box-shadow:0 4px 12px rgba(0,0,0,.25);display:flex;gap:8px;align-items:center;justify-content:space-between';
  const t = document.createElement('span'); t.textContent = '카카오톡 안에서는 접속이 불안정해요. 다른 브라우저로 열어 주세요';
  const b = document.createElement('button'); b.textContent = '열기';
  b.style.cssText = 'border:0;border-radius:10px;padding:6px 10px;background:#ffd166;font-weight:900;white-space:nowrap';
  const isAnd = /android/i.test(navigator.userAgent || '');
  b.onclick = () => {
    if (isAnd) { location.href = 'intent://' + location.host + location.pathname + location.search + location.hash + '#Intent;scheme=https;package=com.android.chrome;end'; }
    else { copyText(location.href.split('#')[0] + location.hash); }
  };
  bar.append(t, b); document.body.appendChild(bar);
}
function openInvite() {
  if (needId()) return;
  openPause();
  ensureRoom().then(ok => { if (!ok) return; $('inviteCode').textContent = NET.code || G.room; $('inviteLink').textContent = inviteLink(); $('inviteBox').style.display = 'block'; });
}
// 공유: 버튼을 누른 그 순간(사용자 제스처 안)에 공유창을 띄워야 모바일에서 열려요
function shareNow() {
  const link = inviteLink(), nm = nickOf() || '모험가';
  const data = { title: '팟 게임 함께하기', text: nm + '님이 마을을 같이 지켜 달라고 해요! 초대 코드 ' + (NET.code || ''), url: link };
  if (navigator.share) { navigator.share(data).catch(err => { if (err && err.name === 'AbortError') return; copyText(link); }); return; }
  copyText(link);
}
function shareLink() { shareNow(); }
function shareInvite() {
  if (needId()) return;
  if (NET.code || (G && G.room)) { showLinkBox(inviteLink()); shareNow(); return; }   // 방이 이미 있으면 바로 공유창
  ensureRoom().then(ok => { if (ok) { showLinkBox(inviteLink()); toast('링크가 준비됐어요. 📤 공유를 한 번 더 눌러 주세요'); } });
}
function openPause() {
  freeze = true; modalOpen = true;
  $('pauseStat').textContent = `${G.day}일차 · Lv ${G.lvl} · 처치 ${G.kills || 0}마리`;
  $('pauseRelics').innerHTML = Object.keys(G.relics || {}).map(id => { const r = RELICS.find(x => x.id === id); return r ? `<span>${r.ic} ${r.t} ×${G.relics[id]}</span>` : ''; }).join('') || '<span>아직 유물이 없어요</span>';
  syncSettingsBtns(); $('inviteBox').style.display = 'none';
  $('pauseModal').classList.add('show');
}
function closePause() { freeze = false; modalOpen = false; $('pauseModal').classList.remove('show'); }

/* ================= 카메라 ================= */
const tpP = new THREE.Vector3(), tpL = new THREE.Vector3(), fpP = new THREE.Vector3(), fpL = new THREE.Vector3(), camL = new THREE.Vector3();
let camSmooth = null;
function updateCam(dt, moving) {
  if (camYawT !== null) {
    let d = camYawT - camYaw; while (d < -Math.PI) d += Math.PI * 2; while (d > Math.PI) d -= Math.PI * 2;
    camYaw += d * Math.min(1, dt * 9);
    if (Math.abs(d) < .002) { camYaw = camYawT; camYawT = null; }
  }
  if (autoCam && moving && gameT - lastDrag > 2.2) {
    const ty = Math.atan2(-vx, -vz); let d = ty - camYaw;
    while (d < -Math.PI) d += Math.PI * 2; while (d > Math.PI) d -= Math.PI * 2;
    camYaw += d * Math.min(1, dt * 2.2);
  }
  fpBlend = lerp(fpBlend, fpMode ? 1 : 0, 1 - Math.pow(.02, dt));
  { const vg = $('vig'), xh = $('xhair'); if (vg) vg.style.opacity = fpBlend * (G && G.hp / G.maxHp < .35 ? 1 : .6);
    if (xh) {
      const play = mode === 'FIELD' && !modalOpen && !buildMode;
      xh.style.opacity = !xhOn && !sniper && !scopeOn() ? 0 : (sniper || scopeOn()) ? 1 : (play ? .8 : 0);
      xh.classList.toggle('lock', !!(play && G && CLS[G.cls] && aimTarget(CLS[G.cls].rng + 14)));
    } }
  const el = sniper ? .32 : clamp(.55 - camPitch * .6, .3, 1.25), dist = sniper ? 6.5 : clamp(settings.camDist || 19, 12, 30);   // 3인칭 거리는 설정에서 조절
  tpP.set(px + Math.sin(camYaw) * Math.cos(el) * dist, py + 1.2 + Math.sin(el) * dist, pz + Math.cos(camYaw) * Math.cos(el) * dist);
  { const lk = (sniper ? 3 : 0) + 6 * scopeBlend, lh = lk * Math.cos(camPitch), lv = lk * Math.sin(camPitch) + (sniper ? 0 : Math.max(0, camPitch - .3) * 9); tpL.set(px - Math.sin(camYaw) * lh, py + 1 - .2 * scopeBlend + lv, pz - Math.cos(camYaw) * lh); }
  const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
  const moveAmt = clamp(Math.hypot(vx, vz) / 6, 0, 1);
  const bobY = fpBlend * (moving ? Math.abs(Math.sin(gameT * 11)) * .09 * moveAmt : Math.sin(gameT * 1.8) * .02);
  const side = fpBlend * (moving ? Math.sin(gameT * 5.5) * .05 * moveAmt : 0);
  fpP.set(px + Math.cos(camYaw) * side, py + 1.5 + bobY, pz - Math.sin(camYaw) * side);
  fpL.set(px - Math.sin(camYaw) * cp * 10, py + 1.5 + bobY * .5 + sp * 10, pz - Math.cos(camYaw) * cp * 10);
  const target = new THREE.Vector3().lerpVectors(tpP, fpP, fpBlend);
  if (!camSmooth) camSmooth = target.clone(); else camSmooth.lerp(target, 1 - Math.pow(.001, dt));
  camera.position.copy(camSmooth);
  camL.lerpVectors(tpL, fpL, fpBlend);
  camera.lookAt(camL);
  scopeBlend = lerp(scopeBlend, scopeOn() ? 1 : 0, 1 - Math.pow(.001, dt));
  const fov = (50 + 24 * fpBlend + (fpBlend > .5 ? 2 * moveAmt : 0) + dashFovK) * (1 - .58 * scopeBlend);   // 💨 빠를수록 시야가 넓어져요
  if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  if (playerModel) playerModel.visible = fpBlend < .55;
}

/* ================= 토스트 · HUD ================= */
let toastT = 0;
function toast(m) { const el = $('toast'); el.textContent = m; el.classList.remove('hidden'); el.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => { el.style.display = 'none'; }, 2600); }
// 값이 그대로면 DOM을 건드리지 않는다 (매 프레임 레이아웃 재계산 방지)
const _lastDom = {};
function setTxt(id, v) { const t = String(v); if (_lastDom[id] !== t) { _lastDom[id] = t; $(id).textContent = t; } }
function setStyleW(id, w) { const k = 'w:' + id; if (_lastDom[k] !== w) { _lastDom[k] = w; $(id).style.width = w; } }
function setStyleProp(id, prop, v) { const k = 'p:' + id + prop; if (_lastDom[k] !== v) { _lastDom[k] = v; $(id).style.setProperty(prop, v); } }
function updateHud() {
  const stored = Object.values(G.b).reduce((s, b) => s + (b.g || 0), 0);
  setTxt('resTxt', `🪵 ${G.res.wood}  🪨 ${G.res.stone}  🌿 ${G.res.fiber}  💎 ${G.res.gems}  🏠 ${stored}`);
  setTxt('hpTxt', Math.ceil(G.hp)); setStyleW('hpFill', (G.hp / G.maxHp * 100) + '%');
  setTxt('lvLbl', G.lvl); setStyleW('xpFill', (G.xp / G.need * 100) + '%');
  setTxt('clsLbl', CLS[G.cls].icon + ' ' + CLS[G.cls].name);
  const cdP = skillCd > 0 ? Math.min(100, skillCd / Math.max(3, CLS[G.cls].cd * (1 - .15 * G.up.cd)) * 100) : 0;
  setStyleProp('skillCd', '--p', cdP + '%');
  setTxt('skillTxt', (CLS[G.cls].short || CLS[G.cls].skill) + (skillCd > 0 ? ` ${Math.ceil(skillCd)}` : ''));
  updXSkillsCd(); updAdvSkills();
  const gr = giantRef && giantRef.hp > 0 && !giantRef.dead ? giantRef : null;
  const br = gr || (bossRef && bossRef.hp > 0 ? bossRef : null);
  $('bossBar').style.display = br ? 'block' : 'none';
  if (br) {
    if (gr) setTxt('bossName', (gr.kingGate ? '👑 거대 좀비 왕' : '🧟 거대한 좀비') + ' · ' + G.day + '일차');
    setStyleW('bossFill', Math.max(0, br.hp / br.hpMax * 100) + '%');
  }
  updateRelicChip();
}

/* ================= 함께하기 대기실 · 5초 카운트다운 · 홈 화면 ================= */
const LOBBY = { open: false, cd: false, iv: null, seenHost: false };
function makeRoomCode() {
  let c = ''; for (let i = 0; i < 6; i++) c += Math.floor(Math.random() * 10);   // 6자리 숫자 초대 코드
  return c;
}
// 방 명단(presence)에 실리는 정보: 이름, 입장 순서, 방장 여부, 모험 시작 여부
function presenceMeta() {
  return { n: (profile.nick || '모험가').slice(0, 10), at: NET.at || Date.now(), h: NET.host ? 1 : 0, g: (G && running) ? 1 : 0, r: NET.ready ? 1 : 0, d: (G && G.down) ? 1 : 0 };
}
function trackMe() { if (NET.ch) NET.ch.track(presenceMeta()); }
function showLobby() {
  LOBBY.open = true;
  // 아파트 대결 화면(최상위)보다 위에 떠야 닫기·버튼이 눌려요. 마을 화면 안에 갇혀 있으면 터치가 막혀서 옮겨 줘요
  const m = $('lobbyModal'); if (m.parentNode !== document.body) document.body.appendChild(m);
  m.style.position = 'fixed'; m.style.zIndex = '120';
  m.classList.add('show'); renderLobby();
}
function closeLobby() {
  LOBBY.open = false; LOBBY.seenHost = false;
  $('lobbyModal').classList.remove('show');
  NET.wantAdmit = false; clearInterval(NET.joinT);
}
function renderLobby() {
  if (!LOBBY.open || !NET.ch) return;
  const st = NET.ch.presenceState(), list = [];
  for (const k in st) for (const m of st[k]) list.push({ k, n: m.n || '친구', h: !!m.h, g: !!m.g, r: !!m.r, at: m.at || 0 });
  list.sort((a, b) => (a.at - b.at) || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
  $('lobbyCode').textContent = NET.code || '';
  $('lobbyLink').textContent = inviteLink();
  const box = $('lobbyList'); box.textContent = '';
  list.slice(0, NET_MAX).forEach((p, i) => {
    const d = document.createElement('div');
    d.textContent = (i + 1) + '. ' + p.n + (p.h ? ' 👑 방장' : (p.r ? ' ✅ 준비' : '')) + (p.k === NET.me ? ' (나)' : '');
    box.appendChild(d);
  });
  const hostP = list.find(p => p.h);
  if (hostP) LOBBY.seenHost = true;
  if (!NET.host && LOBBY.seenHost && !hostP) { toast('방장이 방을 나갔어요'); goHome(); return; }
  const guestsReady = list.filter(p => !p.h).length > 0 && list.filter(p => !p.h).every(p => p.r);
  $('bLobbyStart').style.display = (NET.host || NET.ready) ? '' : 'none';
  // 친구가 준비하기를 누르면 방장의 시작 버튼에 불이 들어와요
  const readyN = list.filter(p => p.r && !p.h).length;
  const ls = $('bLobbyStart'); ls.classList.toggle('glow', NET.host ? readyN > 0 : guestsReady);
  ls.textContent = readyN > 0 ? '▶ 시작 (준비 ' + readyN + '명 · 5초 뒤)' : '▶ 시작 (5초 뒤)';
  const ld = $('bLobbyDuel'); if (ld) ld.style.display = '';
  const rb = $('bReady'); if (rb) { rb.style.display = NET.host ? 'none' : ''; rb.textContent = NET.ready ? '↩ 준비 취소' : '✅ 준비하기'; }
  const sb = $('bLobbyShare');
  if (sb) {
    sb.textContent = NET.host ? '📤 초대 보내기' : '👥 같이하기';
    sb.onclick = NET.host ? shareLink : () => { netSend('join', { n: nickOf() || '모험가' }); $('lobbyNote').textContent = '같이하기 요청을 보냈어요. 방장이 들여보내면 바로 들어가요.'; toast('👥 같이하기 요청을 보냈어요'); };
  }
  $('lobbyNote').textContent = NET.host
    ? (list.length < 2 ? '친구가 들어오면 같이 시작해요. 혼자서도 시작할 수 있어요.' : '준비되면 시작을 눌러 주세요. 5초 뒤에 모두 함께 시작해요.')
    : (hostP && hostP.g ? '진행 중인 모험이에요. 방장이 들여보내면 바로 들어가요.' : '방장이 시작하면 5초 뒤에 함께 시작해요.');
}
function openLobby() {
  if (!nickOf()) { profile.nick = '모험가' + Math.floor(10 + Math.random() * 89); saveProfile(); const n = $('nick'); if (n) n.value = profile.nick; }   // 이름이 없으면 자동으로 붙여 줘요
  if (NET.ch) netLeave();
  netPending = null;
  NET.host = true;
  const code = makeRoomCode();
  netCreateRoom(code).then(ok => {
    if (!ok) { NET.host = false; toast('방 만들기에 실패했어요. 잠시 후 다시 눌러 주세요.'); return; }
    netConnect(code);
    showLobby();
  });
}
// 방장이 아닌 친구도, 같이 온 친구들이 모두 준비되어 있으면 시작할 수 있어요
function guestStart() {
  if (!LOBBY.open || NET.host || LOBBY.cd || !NET.ch) return;
  const st = NET.ch.presenceState(), others = [];
  for (const k in st) for (const m of st[k]) if (!m.h) others.push(!!m.r);
  if (!others.length || !others.every(Boolean)) { toast('모두 준비 완료되면 시작할 수 있어요'); return; }
  netSend('cd', { ms: 5000 });
  startCountdown(5000, beginCoopJoin);
}
function hostStart() {
  if (!LOBBY.open || !NET.host || LOBBY.cd || !NET.ch) return;
  netSend('cd', { ms: 5000 });            // 친구들 화면에도 같은 카운트다운을 띄워요
  startCountdown(5000, beginCoopRun);
}
function startCountdown(ms, done) {
  if (LOBBY.cd) return;
  LOBBY.cd = true;
  const ov = $('cdOverlay'), num = $('cdNum');
  let left = Math.max(1, Math.round(ms / 1000));
  ov.style.display = 'flex'; num.textContent = left;
  LOBBY.iv = setInterval(() => {
    left--;
    if (left > 0) { num.textContent = left; return; }
    clearInterval(LOBBY.iv); LOBBY.iv = null; LOBBY.cd = false;
    ov.style.display = 'none';
    done();
  }, 1000);
}
function beginCoopRun() {
  if (!NET.ch) return;
  const code = NET.code;
  closeLobby();
  startGame(!!loadRun());
  if (!G) return;
  G.room = code; persistRun();
  trackMe();
  toast('🌿 함께 시작해요! 같이 마을을 지켜요');
}
function beginCoopJoin() {
  if (!NET.ch) return;
  closeLobby();
  startGame(!!loadRun());
  trackMe();
  setTimeout(() => netSend('hello', {}), 400);   // 방장 마을의 건물 목록을 받아요
  toast('🌿 함께 시작해요! 같이 마을을 지켜요');
}
/* 🏠 혼자 게임하기 — 초대 링크(?room=)로 들어와 방장을 기다리는 중이어도,
   방에서 나와 곧바로 혼자(모험 또는 AI 1:1 마법 배틀) 시작할 수 있게 해요. */
function leaveRoomForSolo() {
  try { closeLobby(); } catch (e) { }
  clearInterval(NET.joinT); NET.wantAdmit = false; LOBBY.open = false;
  netPending = null;
  try { if (G && G.room) { G.room = null; persistRun(); } } catch (e) { }
  try { netLeave(); } catch (e) { }
  // 주소에 남은 초대 표시(#room=·?room=)를 지워 새로고침해도 다시 대기하지 않게
  try {
    const clean = location.pathname + location.search.replace(/([?&])room=\d{6}&?/, '$1').replace(/[?&]$/, '');
    if (location.hash.includes('room=') || /room=\d{6}/.test(location.search)) history.replaceState(null, '', clean);
  } catch (e) { }
  const bar = $('updBar'); if (bar) bar.classList.remove('on');   // 대기 화면 위 안내 띠는 닫아요
}
function soloStart() {
  audio();
  if (!nickOf()) { profile.nick = '모험가'; try { saveProfile(); } catch (e) { } }
  leaveRoomForSolo();
  const hasRun = !!loadRun();
  if (hasRun) { toast('🏠 혼자 이어서 해요'); startGame(true); }
  else startGame(false);
}
function soloBattle() {
  leaveRoomForSolo();
  const b = $('bMagBattle');
  if (b) { b.click(); return; }
  // 버튼이 없으면 주소로 바로 배틀 화면
  location.href = location.pathname + '?battle=1&cls=' + encodeURIComponent((profile && profile.cls) || 'mage');
}
function setupSoloButtons() {
  const home = $('bSoloHome'), lob = $('bLobbySolo'), lobB = $('bLobbySoloBattle'), wait = $('bWaitSolo');
  if (home) home.onclick = soloStart;
  if (lob) lob.onclick = soloStart;
  if (lobB) lobB.onclick = soloBattle;
  if (wait) wait.onclick = soloStart;
  if (home && netPending) home.classList.add('pulse');   // 초대 링크로 들어왔으면 눈에 띄게
}

// 🏠 홈 화면: 모험은 저장하고, 방에서 나와 시작 화면으로 돌아가요
function goHome() {
  clearInterval(LOBBY.iv); LOBBY.iv = null; LOBBY.cd = false;
  $('cdOverlay').style.display = 'none';
  if (running && G) { G.room = null; persistRun(); }
  netPending = null;
  netLeave();
  closePause();
  running = false; NET.started = false; buildMode = false; stopAdvHands(); const advBox = $('advSkills'); if (advBox) advBox.classList.remove('show'); const kg=$('advKiGauge'); if(kg)kg.classList.remove('show'); const db2=$('advDomainUlt'); if(db2)db2.style.display='none';
  ['hud', 'topR', 'actions', 'pad', 'bPadAtk'].forEach(id => $(id).classList.add('hidden'));
  $('palette').style.display = 'none';
  $('login').classList.remove('hidden');
  const sh = $('bSoloHome'); if (sh) sh.classList.toggle('pulse', !!netPending);
}

/* ================= 게임 흐름 ================= */
function startGame(cont) {
  audio();
  const savedRun = loadRun();
  if (cont) {
    if (!savedRun) { toast('이어할 모험이 없어요. 새로 시작해 주세요.'); return; }
    G = savedRun; G.cls = G.cls || profile.cls;
  } else {
    if (savedRun && !confirm('이전 모험이 있어요. 새로 시작하면 지워져요. 계속할까요?')) return;
    G = newRun(profile.cls);
  }
  profile.cls = G.cls; saveProfile();
  if (!cont) G.endless = !!($('endless').checked && (profile.maxDay || 0) >= 10);
  if (G.endless) { G.wave = G.wave || 1; waveT = 26; }
  G.up = Object.assign({ dmg: 0, rate: 0, spd: 0, hp: 0, cd: 0, mag: 0 }, G.up || {});
  G.relics = G.relics || {}; G.skillLv = G.skillLv || 0; G.xs = G.xs || {}; xCd = {}; advCd = [0,0,0,0]; advLoaded = -1; renderXSkills(); renderAdvSkills();
  px = G.px !== undefined ? G.px : 0; pz = G.pz !== undefined ? G.pz : 5;
  $('login').classList.add('hidden');
  $('topR').classList.remove('hidden'); $('hud').classList.remove('hidden'); $('pad').classList.remove('hidden'); $('bPadAtk').classList.remove('hidden'); $('actions').classList.remove('hidden');
  advDomainUsed = 0; advKiCells = 3; advKiCombo = 0;   // 새 게임: 영역전개 두 번 리셋
  running = true;
  buildWorld();
  if (!cont) spaceFx('intro', () => { storyQueue = (STORY[0]).slice(); openDialog(); });
  else toast('다시 왔군요! 🌿');
}
function buildWorld() {
  ensureCore();
  // 기존 씬 오브젝트 정리 후 새로 구성
  for (const k in bmesh) { world.remove(bmesh[k]); }
  for (const k in bmesh) delete bmesh[k];
  for (const k in G.b) addBuildingMesh(k, G.b[k]);
  if (!mayor) makeMayor();
  makeVillagers();
  makePlayer();
  updateCycle(0);
  $('bGather').classList.add('hide-btn');
}

// 누른 키를 화면에 보여주고 짧게 진동
function flashKey(k, label) {
  vib('key');
  let hud = document.getElementById('keyHud');
  if (!hud) {
    const st = document.createElement('style');
    st.textContent = '.kpress{transform:scale(.9)!important;filter:brightness(1.25)}' +
      '#keyHud{position:fixed;left:14px;bottom:14px;z-index:40;pointer-events:none;background:rgba(255,250,238,.95);border:2px solid #ecd3a2;border-radius:12px;padding:6px 10px;font-weight:900;font-size:13px;color:#4a3424;box-shadow:0 3px 8px rgba(60,40,20,.2);opacity:0;transition:opacity .25s}' +
      '#keyHud kbd{display:inline-block;min-width:26px;text-align:center;background:#fff;border:2px solid #ecd3a2;border-bottom-width:4px;border-radius:7px;padding:1px 6px;margin-right:6px;font-family:inherit}' +
      '.rb[data-key]::after{content:attr(data-key);position:absolute;top:4px;right:6px;font-size:10px;font-weight:900;color:#4a3424;opacity:.75}';
    document.head.appendChild(st);
    hud = document.createElement('div'); hud.id = 'keyHud'; document.body.appendChild(hud);
  }
  hud.innerHTML = '<kbd>' + k + '</kbd>' + label; hud.style.opacity = 1;
  clearTimeout(flashKey.t); flashKey.t = setTimeout(() => { hud.style.opacity = 0; }, 900);
}
function camTurn(dir) {
  camYawT = (camYawT === null ? camYaw : camYawT) + dir * Math.PI / 4; lastDrag = gameT;
  flashKey(dir < 0 ? 'Q' : 'E', '시선 회전');
}

/* ================= 메인 루프 ================= */
let frameErrors = 0, hudAcc = 0, frameNo = 0;
// ---- 보석 패배 연출: 달이 떨어져 마을을 부숴요 ----
let doomAnim = null, doomLast = 0;
const DOOM_T = 3.2;
// 게임 오버 연출: 불타는 거대한 달이 떨어지고, 충돌 뒤 마을 전체가 불바다가 돼요
let doomFlameTex = null, doomFireTex = null, moonTexCache = null;
function moonTex() {
  if (moonTexCache) return moonTexCache;
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#b9b2a2'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 80; i++) {
    const r = 2 + Math.random() * 18, cx = Math.random() * 256, cy = Math.random() * 256;
    x.fillStyle = 'rgba(90,84,74,' + (.25 + Math.random() * .35).toFixed(2) + ')'; x.beginPath(); x.arc(cx, cy, r, 0, 6.283); x.fill();
    x.fillStyle = 'rgba(255,255,255,.12)'; x.beginPath(); x.arc(cx + r * .25, cy - r * .25, r * .6, 0, 6.283); x.fill();
  }
  moonTexCache = new THREE.CanvasTexture(c); return moonTexCache;
}
function spawnDoomFlame(d, x, y, z, big) {
  if (d.fx.length > 260) return;
  if (!doomFlameTex) doomFlameTex = makeRadialTex('rgba(255,250,210,1)', 'rgba(255,80,10,0)');
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: doomFlameTex, color: Math.random() < .5 ? 0xffb040 : 0xff6a1a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  const s0 = (big ? 4.2 : 2.4) * (.6 + Math.random() * .8);
  sp.position.set(x, y, z); sp.scale.setScalar(s0); scene.add(sp);
  const life = (big ? .8 : 1.1) + Math.random() * (big ? 1.2 : 1.6);
  d.fx.push({ s: sp, life, max: life, s0, vx: rnd(-1, 1) * (big ? 3 : 1.2), vy: rnd(2, 5) * (big ? 1.2 : 1), vz: rnd(-1, 1) * (big ? 3 : 1.2) });
}
function stepDoomFx(d, dt) {
  for (let i = d.fx.length - 1; i >= 0; i--) {
    const f = d.fx[i]; f.life -= dt; const p = Math.max(0, f.life / f.max);
    f.s.position.x += f.vx * dt; f.s.position.y += f.vy * dt; f.s.position.z += f.vz * dt;
    f.s.material.opacity = Math.min(1, p * 1.6) * (.8 + .2 * Math.sin(f.life * 30));   // 깜빡이는 불꽃
    f.s.scale.setScalar(f.s0 * (.5 + p * .7));
    if (f.life <= 0) { scene.remove(f.s); f.s.material.dispose(); d.fx.splice(i, 1); }
  }
}
function startDoom(done) {
  if (doomAnim || !scene) { done(); return; }
  const moon = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 24), new THREE.MeshLambertMaterial({ map: moonTex(), color: 0xffffff, emissive: 0xff5a1a, emissiveIntensity: .25 }));
  const halo = new THREE.Mesh(new THREE.SphereGeometry(5.9, 24, 16), new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false }));
  moon.add(halo);
  moon.position.set(0, 70, -60); scene.add(moon);
  doomAnim = { t: 0, moon, halo, done, impacted: false, shock: null, debris: [], bld: [], fx: [], fire: null, acc: 0 };
}
function doomUpdate(dt) {
  const d = doomAnim; if (!d) return;
  d.t += dt;
  const k = Math.min(1, d.t / DOOM_T), e = k * k * k;   // 점점 빨라지며 떨어짐
  const sc = 1 + 2.4 * e;                                // 가까워질수록 달이 거대해져요
  d.moon.scale.setScalar(sc);
  d.moon.position.set(0, 70 + (14 - 70) * e, -60 + 60 * e);
  d.moon.rotation.y += dt * .8; d.moon.rotation.x += dt * .3;
  d.halo.scale.setScalar(1.06 + .05 * Math.sin(d.t * 14));
  d.halo.material.opacity = .25 + .2 * e;
  if (!d.impacted) {
    d.acc += dt * (30 + 160 * k);                        // 떨어지며 꼬리 불꽃을 뿌려요
    while (d.acc > 1) { d.acc -= 1; const a = Math.random() * 6.283, rr = 5 * sc * .95; spawnDoomFlame(d, d.moon.position.x + Math.cos(a) * rr, d.moon.position.y + rnd(-1, 1) * rr, d.moon.position.z + Math.sin(a) * rr, true); }
  }
  if (!d.impacted && k >= 1) {
    d.impacted = true;
    const sh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false }));
    sh.position.set(0, 2, 0); scene.add(sh); d.shock = sh;
    const fire = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), new THREE.MeshBasicMaterial({ map: doomFireTex || (doomFireTex = makeRadialTex('rgba(255,180,70,1)', 'rgba(255,40,0,0)')), color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    fire.rotation.x = -Math.PI / 2; fire.position.y = .09; scene.add(fire); d.fire = fire;
    for (let i = 0; i < 34; i++) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(.5 + Math.random() * .6, 0), new THREE.MeshLambertMaterial({ color: 0xd8d2c4, emissive: 0xff6a1a, emissiveIntensity: .6 }));
      r.position.set(0, 14, 0); scene.add(r);
      const a = Math.random() * Math.PI * 2, sp = 6 + Math.random() * 12;
      d.debris.push({ m: r, vx: Math.cos(a) * sp, vy: 8 + Math.random() * 12, vz: Math.sin(a) * sp });
    }
    for (const kk in bmesh) { const [bx, bz] = kk.split(',').map(Number); d.bld.push({ m: bmesh[kk], t0: d.t + Math.hypot(bx, bz) * .05, rx: bz * .1 }); }
    shake = 0;
  }
  let jx = 0, jy = 0;
  if (d.impacted) {
    const after = d.t - DOOM_T, amp = Math.max(0, 1 - after) * .5;
    jx = (Math.random() - .5) * amp; jy = (Math.random() - .5) * amp;
    d.shock.scale.setScalar(1 + Math.max(0, after) * 14); d.shock.material.opacity = Math.max(0, .9 - after * .8);
    d.fire.material.opacity = Math.min(.9, after * .9);      // 땅에 번지는 불바다
    d.moon.material.emissiveIntensity = .3 + .2 * Math.sin(d.t * 6);
    d.acc += dt * 110;                                       // 사방으로 불이 번져요
    while (d.acc > 1) { d.acc -= 1; const a = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * 34; spawnDoomFlame(d, Math.cos(a) * rr, .3, Math.sin(a) * rr, false); }
    for (const r of d.debris) {
      r.vy -= 22 * dt; r.m.position.x += r.vx * dt; r.m.position.z += r.vz * dt; r.m.position.y += r.vy * dt;
      if (r.m.position.y < 0) { r.m.position.y = 0; r.vy = -r.vy * .3; r.vx *= .6; r.vz *= .6; }
      r.m.rotation.x += dt * 5;
      if (r.m.position.y > .5 && Math.random() < .25) spawnDoomFlame(d, r.m.position.x, r.m.position.y + .3, r.m.position.z, false);
    }
    for (const b of d.bld) {
      const q = Math.min(1, Math.max(0, (d.t - b.t0) / .9));
      b.m.position.y = -q * 3; b.m.rotation.x = q * .7 * (b.rx ? 1 : -1); b.m.scale.setScalar(1 - q * .35);
    }
  }
  stepDoomFx(d, dt);
  camera.position.set(22 + jx, 12 + jy, 26);
  if (d.impacted) camera.lookAt(0, 2.5 + jy, 0); else camera.lookAt(d.moon.position);   // 떨어지는 달을 따라 봐요
  renderer.render(scene, camera);
  if (d.t > DOOM_T + 3.4) {
    scene.remove(d.moon); if (d.shock) scene.remove(d.shock); if (d.fire) { scene.remove(d.fire); d.fire.material.dispose(); }
    for (const r of d.debris) scene.remove(r.m);
    for (const f of d.fx) { scene.remove(f.s); f.s.material.dispose(); }
    doomAnim = null; d.done();
  }
}
function frame(now) {
  if (window.__farmPaused) { requestAnimationFrame(frame); last = now; return; }   // ⏸️ 백그라운드 일시정지
  fpsUpdate(now);
  coreAnim(now / 1000);
  requestAnimationFrame(frame);
  if (window.__MB_ON) return;   // ⚔️ 1:1 마법 배틀 중에는 배틀 화면만 그려요 (battle/battle.js)
  if (DUEL.open) return;   // 아파트 대결 중에는 대결 화면만 그려요
  if (HS.open) return;     // 거인 진격 중에는 거인 진격 화면만 그려요
  try { tick(now); } catch (e) { frameErrors++; if (frameErrors < 5) showErr('FRAME: ' + (e.stack || e.message)); }
  if (doomAnim) { const dd = doomLast ? Math.max(.008, Math.min(.05, (now - doomLast) / 1000)) : .016; doomLast = now; try { doomUpdate(dd); } catch (e) { showErr('DOOM: ' + (e.stack || e.message)); doomAnim = null; } }
  else doomLast = 0;
}
const aptH = lv => 3.5 + 3.5 * lv;
function aptLvSum() { let t = 0; for (const k in G.b) if (G.b[k].t === 'APT') t += G.b[k].lv || 1; return t; }
// 아파트 층수가 올라갈수록 마을(짓는 땅·지킬 땅·적 출현 반경)이 넓어져요
function mapExpand() {
  let ml = 0; for (const k in G.b) if (G.b[k].t === 'APT') ml = Math.max(ml, G.b[k].lv || 1);
  const prog = (G.day || 1) - 1 + Math.floor(((G.lvl || 1) - 1) / 3);   // 스테이지·레벨이 오를수록 부지가 넓어져요
  const e = Math.min(4, Math.max(Math.max(0, ml - 1), prog)), nb = 14 + 4 * e, nl = 29 + 6 * e; // v20 모험 맵 더 크게
  if (nl === LIM) return;
  const grew = nl > LIM;
  BUILD_R = nb; LIM = nl; SPAWN_R = LIM + 4; FN = 2 * LIM + 1; flowD = new Float32Array(FN * FN);
  computeFlow();
  if (grew && G) toast('🏘 마을이 넓어졌어요! 지킬 땅이 늘었어요.');
}
// 전기 스킬 이펙트 외형 설정 (값만 바꿔서 조정)
const FX_CFG = {
  spark: { color: 0xbff7ff, size: 2.6, sniperSize: 2.2, life: .35, grow: .5 }, // 스파크 버스트
  ring:  { color: 0xbff7ff, opacity: .95, grow: 6, life: .45 },                 // 충격파 링
};
const FX = {};
function fxTex(n) { if (!FX[n]) { const t = new THREE.TextureLoader().load('assets/fx/' + n + '.svg'); t.encoding = THREE.sRGBEncoding; FX[n] = t; } return FX[n]; }
function fxBurst(x, y, z, sc) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTex('spark'), color: FX_CFG.spark.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  sp.position.set(x, y, z); scene.add(sp);
  tweenTo(0, 1, FX_CFG.spark.life, v => { sp.scale.setScalar(sc * (FX_CFG.spark.grow + v)); sp.material.opacity = 1 - v; }, 'out', 0, () => { scene.remove(sp); sp.material.dispose(); });
}
// F3: FPS · 드로우콜 · 좀비 수 표시 (기본 꺼짐, 성능 확인용)
let fpsOn = false, fpsEl = null, fpsT = 0, fpsF = 0;
function toggleFps() {
  fpsOn = !fpsOn;
  if (!fpsEl) { fpsEl = document.createElement('div'); fpsEl.id = 'fpsHud'; fpsEl.style.cssText = 'position:fixed;top:6px;right:6px;z-index:50;background:rgba(0,0,0,.55);color:#fff;font:700 12px/1.3 monospace;padding:4px 8px;border-radius:8px;pointer-events:none'; document.body.appendChild(fpsEl); }
  fpsEl.style.display = fpsOn ? 'block' : 'none';
  toast(fpsOn ? '📊 FPS 표시 켬 (F3)' : 'FPS 표시 끔 (F3)');
}
function fpsUpdate(now) {
  if (!fpsOn || !renderer) return;
  fpsF++;
  if (now - fpsT >= 500) { const fps = fpsF * 1000 / (now - fpsT); fpsEl.textContent = 'FPS ' + fps.toFixed(0) + ' · 드로우 ' + renderer.info.render.calls + ' · 좀비 ' + mons.length; fpsT = now; fpsF = 0; }
}
function nearPerch() {
  let best = null, bd = 2.6;
  for (const k in G.b) { if (G.b[k].t !== 'APT') continue; const [x, z] = k.split(',').map(Number); const d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; best = k; } }
  return best;
}
let hitMoved = false;
function syncHitGrip() {   // 손잡이는 공격 버튼 오른쪽 위에 붙어 다녀요 (옮기기 전까지)
  return;
}
let mvDrag = null;
function wireMovableBtn(el) {   // 버튼을 길게(끌어서) 옮길 수 있게 해요. 옮긴 위치는 기기에 저장돼요
  if (!isLand()) try { const sv = JSON.parse(localStorage.getItem('farm-btnpos-' + el.id) || 'null'); if (sv) btnPlace(el, clamp(sv.l, 0, innerWidth - 70), clamp(sv.t, 0, innerHeight - 70)); } catch (e) {}
  el.addEventListener('click', e => { if (el._supp) { el._supp = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  el.addEventListener('pointerdown', e => { if (e.button > 0) return; const r = el.getBoundingClientRect(); mvDrag = { el, id: el.id, pid: e.pointerId, sx: e.clientX, sy: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, moved: false, t0: performance.now() }; });
}
const LAND_Q = '(orientation: landscape) and (max-height: 560px)';
const isLand = () => window.matchMedia(LAND_Q).matches;
const MOVABLE_IDS = ['bHit', 'bPadAtk', 'bSkill', 'bJump', 'bRun', 'bSnipe'];
const GRID_IDS = ['bHit', 'bSkill', 'bJump', 'bRun'];   // 오른쪽 묶음 버튼은 항상 정렬된 자리에 둬요 (끌어서 흩어지지 않게)
GRID_IDS.forEach(id => { try { localStorage.removeItem('farm-btnpos-' + id); } catch (e) { } });
try { localStorage.removeItem('farm-act-pos'); } catch (e) { }   // 예전 묶음 위치 기록만 지워요 (버튼별 위치는 설정에서 조작)
function storeBaseStyles() {   // 처음 HTML에 적힌 기본 자리를 기억해요 (세로·가로 전환 때 되돌리려고)
  MOVABLE_IDS.concat(['actions']).forEach(id => {
    const el = document.getElementById(id); if (el && el.dataset.base === undefined) el.dataset.base = el.getAttribute('style') || '';
  });
}
function layoutByOrientation() {   // 가로면 기본 배치(CSS)만 쓰고, 세로면 옮겨 둔 위치를 써요
  storeBaseStyles();
  const land = isLand();
  MOVABLE_IDS.forEach(id => {
    const el = document.getElementById(id); if (!el) return;
    el.setAttribute('style', el.dataset.base || '');
    if (land || GRID_IDS.includes(id)) return;
    try { const sv = JSON.parse(localStorage.getItem('farm-btnpos-' + id) || 'null'); if (sv) btnPlace(el, clamp(sv.l, 0, innerWidth - 70), clamp(sv.t, 0, innerHeight - 70)); } catch (e) { }
  });
  const box = document.getElementById('actions');
  if (box) box.setAttribute('style', box.dataset.base || '');   // 오른쪽 묶음은 기본 자리(오른쪽 아래)에 고정
}
window.addEventListener('resize', layoutByOrientation);
window.addEventListener('orientationchange', () => setTimeout(layoutByOrientation, 200));
function btnPlace(el, l, t) { el.style.position = 'fixed'; el.style.left = l + 'px'; el.style.top = t + 'px'; el.style.right = 'auto'; el.style.bottom = 'auto'; el.style.zIndex = 6; }
function setupHitGrip() {   // 버튼 위치 불러오기 + 끌어서 옮기기
  const g = document.getElementById('hitGrip'); if (g) g.remove();
  storeBaseStyles();
  ['bHit', 'bPadAtk', 'bSkill', 'bJump', 'bRun'].forEach(id => {
    const el = document.getElementById(id); if (!el) return;
    if (!isLand() && !GRID_IDS.includes(id)) try { const sv = JSON.parse(localStorage.getItem('farm-btnpos-' + id) || 'null'); if (sv) btnPlace(el, clamp(sv.l, 0, innerWidth - 70), clamp(sv.t, 0, innerHeight - 70)); } catch (e) {}
    el.addEventListener('click', e => { if (el._supp) { el._supp = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    el.addEventListener('pointerdown', e => { if (e.button > 0) return; const r = el.getBoundingClientRect(); mvDrag = { el, id, pid: e.pointerId, sx: e.clientX, sy: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, moved: false, t0: performance.now() }; });
  });
  window.addEventListener('pointermove', e => {
    const d = mvDrag; if (!d || e.pointerId !== d.pid || d.moved) return;
    const L = Math.hypot(e.clientX - d.sx, e.clientY - d.sy); if (L < 12) return;
    const attack = d.id === 'bHit' || d.id === 'bPadAtk';
    if (attack && !document.body.classList.contains('btn-edit') && (aimOverride || performance.now() - d.t0 < 500)) return;   // 공격 버튼: 바로 끌면 조준, 오래 누르고 끌면 옮기기
    d.moved = true; chargeOn = false; aimOverride = null;
  });
  window.addEventListener('pointermove', e => {
    const d = mvDrag; if (!d || e.pointerId !== d.pid || !d.moved) return;
    btnPlace(d.el, clamp(e.clientX - d.ox, 0, innerWidth - 70), clamp(e.clientY - d.oy, 0, innerHeight - 70));
  });
  const end = e => {
    const d = mvDrag; if (!d || e.pointerId !== d.pid) return;
    if (d.moved && GRID_IDS.includes(d.id)) { d.el._supp = true; d.el.style.transform = ''; try { layoutByOrientation(); } catch (x) { } }
    else if (d.moved) { d.el._supp = true; try { localStorage.setItem('farm-btnpos-' + d.id, JSON.stringify({ l: parseInt(d.el.style.left, 10) || 0, t: parseInt(d.el.style.top, 10) || 0 })); } catch (x) {} }
    mvDrag = null;
  };
  window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
}
function setupActGrip() {
  const box = $('actions'), grip = $('actGrip'); if (!box || !grip) return;   // 오른쪽 공격 묶음은 옮기지 않아요
  return;
  storeBaseStyles();
  let gid = null, ox = 0, oy = 0;
  grip.addEventListener('pointerdown', e => { gid = e.pointerId; const r = box.getBoundingClientRect(); ox = e.clientX - r.left; oy = e.clientY - r.top; grip.setPointerCapture && grip.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation(); });
  grip.addEventListener('pointermove', e => { if (e.pointerId !== gid) return; const l = clamp(e.clientX - ox, 0, innerWidth - box.offsetWidth), t = clamp(e.clientY - oy, 0, innerHeight - box.offsetHeight); box.style.left = l + 'px'; box.style.top = t + 'px'; box.style.right = 'auto'; box.style.bottom = 'auto'; });
  const end = e => { if (e.pointerId !== gid) return; gid = null; try { localStorage.setItem('farm-act-pos', JSON.stringify({ l: parseInt(box.style.left, 10) || 0, t: parseInt(box.style.top, 10) || 0 })); } catch (x) {} };
  grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
}
function toggleSniper() {
  if (mode !== 'FIELD' || modalOpen || buildMode) return;
  if (sniper) {
    sniper = false; perchKey = null;
    // 지상 복귀: 아파트 옆의 빈 칸으로 내려놓기
    for (const [ax, az] of [[-1.6, 0], [0, 1.6], [0, -1.6], [1.6, 0]]) {
      const b = G.b[Math.round(px + ax) + ',' + Math.round(pz + az)];
      if (!(b && BLOCKING[b.t])) { px += ax; pz += az; break; }
    }
    py = 0; toast('⬇ 지상으로 내려왔어요.'); return;
  }
  const k = nearPerch(); if (!k) { toast('아파트 옆에서 ⬆ 위로 올라가기를 누르세요.'); return; }
  const [x, z] = k.split(',').map(Number);
  perchKey = k; sniper = true; px = x; pz = z; py = aptH(G.b[k].lv || 1) + .32; vx = 0; vz = 0; camYawT = null;
  puff(x, z, 8, 0xffffff); toast('🎯 지붕 위! 화면을 드래그해 조준하고 공격/A를 누르세요.');
}
// 수동 조준: 화면 가운데 조준점에 가장 가까운 좀비 (줌 상태에서만)
function scopeTarget() {
  let best = null, bd = .22;
  const v = new THREE.Vector3();
  for (const m of mons) {
    if (m.dead) continue;
    v.set(m.obj.position.x, .8, m.obj.position.z).project(camera);
    if (v.z > 1) continue;
    const d = Math.hypot(v.x, v.y);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}
function sniperAim() {
  if (scopeOn()) { const st = scopeTarget(); if (st) return st; }
  // 옥상에서는 조준이 쉽도록: 넓은 시야각(약 37도), 긴 사거리, 그래도 없으면 가까운 적을 자동으로 골라요
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw); let best = null, bc = .8, near = null, nd = 22;
  for (const m of mons) {
    if (m.dead) continue;
    const dx = m.obj.position.x - px, dz = m.obj.position.z - pz, d = Math.hypot(dx, dz);
    if (d < 1 || d > 40) continue;
    const c = (dx * fx + dz * fz) / d;
    if (c > bc) { bc = c; best = m; }
    if (d < nd) { nd = d; near = m; }
  }
  return best || near;
}
function updateSniperAim(dt) {
  snipeCd = Math.max(0, snipeCd - dt);
  if (!sniper) { if (aimRing) aimRing.visible = false; return; }
  const t = sniperAim();
  if (!aimRing) { aimRing = new THREE.Mesh(new THREE.RingGeometry(.45, .6, 28), new THREE.MeshBasicMaterial({ color: 0xff5c5c, transparent: true, opacity: .85, depthWrite: false })); aimRing.rotation.x = -Math.PI / 2; scene.add(aimRing); }
  aimRing.visible = !!t;
  if (t) aimRing.position.set(t.obj.position.x, .08, t.obj.position.z);
}
function fireSniper() {
  if (!sniper || snipeCd > 0 || mode !== 'FIELD' || modalOpen) return;
  snipeCd = .7;
  const t = sniperAim(), fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
  const end = t ? new THREE.Vector3(t.obj.position.x, 1.1, t.obj.position.z) : new THREE.Vector3(px + fx * 22, 1.2, pz + fz * 22);
  bolt([new THREE.Vector3(px, py + 1.7, pz), end], 0x9ff3ff);
  hitFx(.2);
  if (t) {
    const dmg = t.boss ? (6 + G.skillLv * 2 + (G.day || 1) * 1.5) * skillDmgMul() * bossDmgMul(t) : 9999;   // 일반 적은 한 발에 쓰러져요
    hitEnemy(t, dmg, { kb: .4, slow: 1.4 });
    glowAt(end.x, 1, end.z, 1.8, 0x9ff3ff, .3); fxBurst(end.x, 1, end.z, FX_CFG.spark.sniperSize); puff(end.x, end.z, 5, 0xbff7ff);
  }
}
function tick(now) {
  processBuildQueue();   // 건설 메쉬 분할 생성 (프레임당 1개)
  const rawDt = Math.min(.05, (now - last) / 1000); last = now;
  perfGovernor(rawDt);
  let dt = rawDt;
  if (hitstop > 0) { hitstop -= rawDt; dt = rawDt * .45; }   // 예전 .08배속은 화면이 멈춘 듯했음
  if (running && !freeze && !modalOpen) gameT += dt;
  // 입력 → 목표 속도 (부드럽게 가감속)
  // 줌·저격 중에는 방향키로 시선을 돌립니다(드래그와 같은 방향). 이때 방향키는 이동에 쓰지 않아요.
  const lookMode = scopeOn() || sniper;
  if (lookMode) {
    camYaw -= ((keys.arrowright ? 1 : 0) - (keys.arrowleft ? 1 : 0)) * dt * 1.6;
    camPitch = clamp(camPitch + ((keys.arrowup ? 1 : 0) - (keys.arrowdown ? 1 : 0)) * dt * 1.2, -.5, 1.25);
    lastDrag = gameT;
  }
  let ix = joy.x + (!lookMode && keys.arrowright ? 1 : 0) - (!lookMode && keys.arrowleft ? 1 : 0);
  let iz = joy.z + (!lookMode && keys.arrowdown ? 1 : 0) - (!lookMode && keys.arrowup ? 1 : 0);
  const il = Math.hypot(ix, iz); const inMag = Math.min(1, il);
  const canMove = running && mode === 'FIELD' && !modalOpen && !freeze && !(G && G.down);
  let tvx = 0, tvz = 0;
  if (canMove && inMag > .05) {
    const nx = ix / (il || 1), nz = iz / (il || 1);
    const fX = -Math.sin(camYaw), fZ = -Math.cos(camYaw), rX = Math.cos(camYaw), rZ = -Math.sin(camYaw);
    let mx = rX * nx + fX * (-nz), mz = rZ * nx + fZ * (-nz);
    const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    const spd = (runKey || keys.shift || runLock ? 5.4 : 3.4) * (()=>{try{return {slow:.72,normal:1,fast:1.22}[localStorage.getItem('pot-speed')]||1}catch(e){return 1}})() * (1 + .12 * (G ? relicCount('feather') : 0) + .12 * (G ? G.up.spd : 0)) * inMag;
    tvx = mx * spd; tvz = mz * spd;
  }
  const dampK = frostSlip ? 3.2 : 12;   // ❄️ 얼음 지형 위에서는 미끄러져요
  vx += (tvx - vx) * (1 - Math.exp(-dt * dampK)); vz += (tvz - vz) * (1 - Math.exp(-dt * dampK));
  walking = Math.hypot(vx, vz) > .4;
  if (running) {
    const nx = clamp(px + vx * dt, -LIM, LIM), nz = clamp(pz + vz * dt, -LIM, LIM);
    if (!blockedAt(nx, pz)) px = nx; else vx = 0;
    if (!blockedAt(px, nz)) pz = nz; else vz = 0;
    if (walking) { const tgt = Math.atan2(vx, vz); let df = tgt - rotY; while (df < -Math.PI) df += Math.PI * 2; while (df > Math.PI) df -= Math.PI * 2; rotY += df * Math.min(1, dt * 11); }
    if (walking && (runKey || keys.shift || runLock) && Math.random() < dt * 8) puff(px, pz, 1, 0xf6ecd2);
  }
  if (!sniper && !advFly) {
    const gh = groundAt(px, pz);
    if (jv !== 0 || py > gh + .01) { const pv = jv; py += jv * dt; jv -= 24 * dt; if (py <= gh) { py = gh; if (pv < -3) pAnim.land = 1; jv = 0; } }   // 점프·낙하 (착지하면 납작하게 눌려요)
    else { const d = gh - py; py += Math.sign(d) * Math.min(Math.abs(d), (d > 0 ? 7 : 14) * dt); }   // 계단은 부드럽게 올라가요
  }
  if (sniper) { const pc = perchKey && G.b[perchKey] ? perchKey.split(',').map(Number) : null; if (!pc) { sniper = false; perchKey = null; py = 0; toast('건물이 사라져서 지상으로 내려왔어요.'); } else { px = clamp(px, pc[0] - 1.3, pc[0] + 1.3); pz = clamp(pz, pc[1] - 1.3, pc[1] + 1.3); } }
  if (advFly && running && mode === 'FIELD' && !sniper) { const targetY = groundAt(px, pz) + 4.4; py += (targetY - py) * Math.min(1, dt * 5.5); jv = 0; vx *= Math.max(0,1-dt*.25); vz *= Math.max(0,1-dt*.25); if (Math.random() < dt * 14) puff(px, pz, 1, 0xd8f4ff); if (window.PotImpact && Math.hypot(vx, vz) > 7 && Math.random() < dt * 6) PotImpact.speedLinesFx(0.65, 380); }   // 🤟 비행: 중력 없이 높이·속도 유지 + 속도선
  updateSniperAim(dt);
  if (advBlock) { const bl = advBlock; bl.t += dt; const fade = Math.max(0, 1 - bl.t / bl.dur);
    px = clamp(px + bl.vx * fade * dt, -LIM, LIM); pz = clamp(pz + bl.vz * fade * dt, -LIM, LIM);
    if (Math.random() < dt * (calmLevel() === 'quiet' ? 7 : 18)) puff(px - bl.dx * .4, pz - bl.dz * .4, 1, 0xd8cbb2);
    if (bl.t >= bl.dur) advBlock = null; }
  if (advPhys) { const ph = advPhys; ph.t += dt;
    if (ph.tier >= 1 && !ph.down && py <= groundAt(px, pz) + .05 && Math.random() < dt * (calmLevel() === 'quiet' ? 6 : 16)) puff(px - ph.dx * .45, pz - ph.dz * .45, 1, 0xe0d2b4);
    if (ph.tier === 2 && !ph.down && ph.t > .3 && py <= groundAt(px, pz) + .03 && jv === 0) { ph.down = .0001; ph.t = 0; advStunUntil = Math.max(advStunUntil, performance.now() + 800); pAnim.land = 1; if (calmLevel() !== 'quiet') { puff(px, pz, 9, 0xe8dcc4); shockwave(px, pz, 2.4); } }
    if (ph.down) { ph.down += dt; if (ph.down >= .95) advPhys = null; }
    else if (ph.t >= ph.dur && !advBlock) advPhys = null; }
  if (advRecoilT > 0) advRecoilT = Math.max(0, advRecoilT - dt);
  if (player) {
    player.position.set(px, py, pz);
    if (advSpinV) { advSpinA += advSpinV * dt; advSpinV *= Math.max(0, 1 - 2.6 * dt); if (Math.abs(advSpinV) < .4) { advSpinV = 0; advSpinA = 0; } }
    player.rotation.y = rotY + advSpinA;
    const sp = Math.hypot(vx, vz);
    const adt = dt * animK();   // 🐢 0.5배속이면 움직임만 느려져요
    pAnim.ph += adt * (6 + sp * 1.2);
    const ph = pAnim.ph;
    if (pAnim.crouch > 0) { pAnim.crouch -= dt; if (pAnim.crouch <= 0 && pAnim.pend) { pAnim.pend = false; jv = 7.5; } }
    if (playerModel) {
      const gh2 = groundAt(px, pz), airH = Math.max(0, py - gh2);
      const ax = dt > 0 ? (vx - pAnim.pvx) / dt : 0, az = dt > 0 ? (vz - pAnim.pvz) / dt : 0;
      pAnim.pvx = vx; pAnim.pvz = vz;
      const sinR = Math.sin(rotY), cosR = Math.cos(rotY);
      const accF = ax * sinR + az * cosR, accS = ax * cosR - az * sinR;   // 가속 방향 → 몸이 먼저 기울고 부위가 따라와요
      let sy = 1, sx = 1;
      if (pAnim.crouch > 0) { const k = Math.sin((1 - pAnim.crouch / .13) * Math.PI * .5); sy = 1 - .16 * k; sx = 1 + .14 * k; }        // 미리 웅크리기 114%·84%
      else if (airH > .03 || jv !== 0) { sy = 1 + clamp(jv * .014, -.1, .13); sx = 1 - (sy - 1) * .75; }                               // 오를 땐 길쭉(90%·113%)
      if (pAnim.land > 0) { pAnim.land = Math.max(0, pAnim.land - adt * 4.5); const k = Math.sin(pAnim.land * Math.PI); sy *= 1 - .18 * k; sx *= 1 + .16 * k; }   // 착지 116%·82%
      const breathe = walking ? 0 : Math.sin(gameT * Math.PI) * .015;   // 숨쉬기 2초 주기
      const bob = walking ? Math.abs(Math.sin(ph)) * .07 : Math.sin(gameT * 2) * .02;
      playerModel.position.y = bob;
      playerModel.scale.set(sx * (1 + (walking ? .03 * Math.sin(ph * 2) : 0)), sy * (1 + breathe - (walking ? .03 * Math.sin(ph * 2) : 0)), sx);
      playerModel.rotation.x = pAnim.leanX.step(clamp(-sp * .012 - accF * .006, -.22, .18), adt);
      playerModel.rotation.z = pAnim.leanZ.step((walking ? Math.sin(ph) * .05 : 0) + clamp(accS * .008, -.18, .18), adt);
      let castK = 0;
      if (castPoseT > 0) { castPoseT = Math.max(0, castPoseT - dt); castK = Math.sin((.42 - castPoseT) / .42 * Math.PI); playerModel.rotation.z += castK * .38; playerModel.rotation.x -= castK * .22; playerModel.position.y += castK * .12; playerModel.scale.y *= 1 + castK * .08; }
      let physK = 0;
      if (advPhys) { const ph = advPhys, rel = Math.atan2(ph.dx, ph.dz) - rotY, back = -Math.cos(rel), sideK = Math.sin(rel);
        if (ph.down) { const k = Math.min(1, ph.down / .95), lie = Math.sin(Math.min(1, k * 1.25) * Math.PI * .5) * (k > .62 ? Math.max(0, 1 - (k - .62) / .38) : 1);
          playerModel.rotation.x += back * 1.32 * lie; playerModel.rotation.z += sideK * 1.1 * lie + Math.sin(k * Math.PI * 2) * .35 * lie; playerModel.position.y += .12 * lie; physK = lie; }
        else { physK = Math.sin(Math.min(1, ph.t / Math.max(.01, ph.dur)) * Math.PI);
          const lean = (ph.tier === 0 ? .22 : ph.block ? .5 : ph.recoil ? .42 : .55) * physK;
          playerModel.rotation.x += back * lean; playerModel.rotation.z += sideK * lean * .8; } }
      const recK = advRecoilT > 0 ? Math.sin(Math.min(1, 1 - advRecoilT / .8) * Math.PI) : 0;
      stepRig(playerRig, dt, { leanZ: playerModel.rotation.z + clamp(accS * .01, -.2, .2) + castK * .45 + physK * .5 + recK * .8, leanX: playerModel.rotation.x - castK * .3 - physK * .35 - recK * .7, t: gameT });
      if (blobPlayer) { blobPlayer.position.y = gh2 - py + .02; blobPlayer.scale.setScalar((1 + (walking ? .05 : 0)) * (1 - clamp(airH / 3, 0, 1) * .45)); }   // 그림자는 땅에 남고 높이 오를수록 작아져요
      if (ring) ring.position.y = gh2 - py + .03;
    }
    if (ring) ring.material.opacity = .5 + Math.sin(gameT * 3) * .15;
  }
  if (mayor) mayor.position.y = Math.sin(gameT * 2.2) * .03;
  if (G && running && !modalOpen && !freeze) {
    withMirrors(() => updPet(dt)); updSnow(dt);
    comboCd -= dt; if (comboCd <= 0) comboStrike();
  }
  villagers.forEach(v => { const sway = Math.sin(gameT * .8 + v.ph); v.g.rotation.y = sway * .4; if (v.body) v.body.scale.set(1, 1 + Math.sin(gameT * Math.PI + v.ph) * .02, 1); if (v.lbl) v.lbl.position.y = 2.2 + Math.sin(gameT * 1.6 + v.ph + .7) * .05; stepRig(v.rig, dt, { leanZ: sway * .12, leanX: 0, t: gameT + v.ph }); });
  updRain(rawDt);
  if (G && running && !modalOpen && !freeze) {
    if (G.up.regen && G.hp > 0 && G.hp < G.maxHp) G.hp = Math.min(G.maxHp, G.hp + G.up.regen * .8 * dt);
    if (G.up.aura) {
      auraT -= dt;
      if (auraT <= 0) {
        auraT = 1.4; const R = 2.2 + .35 * G.up.aura;
        glowAt(px, .3, pz, R * 2, 0xbfe6ff, .3);
        mons.slice().forEach(m => { if (!m.dead && Math.hypot(m.obj.position.x - px, m.obj.position.z - pz) < R) hitEnemy(m, .8 * G.up.aura, { kb: .4 }); });
      }
    }
  }
  // 환경
  clouds.forEach(c => { c.position.x += dt * c.userData.v; if (c.position.x > 85) c.position.x = -85; });
  for (const kind in nodes) for (const n of nodes[kind]) {
    if (kind === 'tree' && n.g.userData.cn) n.g.userData.cn.rotation.z = Math.sin(gameT * 1.3 + n.g.position.x) * .025;
    if (!n.alive) { n.rt -= dt; if (n.rt <= 0) { n.alive = true; tweenTo(0, 1, .6, v => n.g.scale.setScalar(Math.max(.001, v)), 'back'); } }
  }
  if (running) {
    const nf = updateCycle(dt);
    flowT -= dt; if (flowT <= 0) { computeFlow(); flowT = .4; }
    netUpdate(dt);
    mons.slice().forEach(m => updMon(m, dt));
    // 중앙 보석(수정) 방어: 보석 근처 좀비가 보석 HP를 깎음
    if (G.coreHp == null) G.coreHp = 200;
    for (const m of mons) { if (m.dead) continue; if (Math.hypot(m.obj.position.x, m.obj.position.z) < 2.2) { G.coreHp = Math.max(0, G.coreHp - m.d.dmg * dt * .6); coreHit = .25; coreHitFx(); } }
    if (coreHit > 0) coreHit -= dt;
    if (nightF(G.cycT) < .5 && G.coreHp < 200 && !mons.some(m => !m.dead && Math.hypot(m.obj.position.x, m.obj.position.z) < 2.2)) G.coreHp = Math.min(200, G.coreHp + 2 * dt);
    updProjs(dt * (advSlowOn() ? .26 : 1)); stepParts(dt); stepFlameCircles(dt); stepFrostZones(dt); stepDashFx(dt); // 슬로우: 적 공격만 크게 느리게
    atkCd -= dt;
    if (atkCd <= 0 && !modalOpen && mode === 'FIELD' && !buildMode) { if (attackNow(false)) atkCd = .7 / rateMul() / CLS[G.cls].rate; else atkCd = .15; }
    updateChargeRing(); syncHitGrip(); updRocks(dt); throwRocks(dt);
    if (meteorZone && performance.now() < meteorZone.until) {
      for (const m of mons) {
        if (m.dead || !m.fly || !m.obj) continue;
        if (Math.hypot(m.obj.position.x - meteorZone.x, m.obj.position.z - meteorZone.z) <= meteorZone.R) hitEnemy(m, 9999, { kb: 0 });
      }
    }
    if (attackHeld && atkCd <= 0 && !modalOpen && mode === 'FIELD' && !buildMode && !sniper) { attackNow(true); atkCd = .2 / rateMul() / CLS[G.cls].rate; }
    if (skillCd > 0) skillCd -= dt;
    updateAdv(dt);
    for (const k in xCd) if (xCd[k] > 0) xCd[k] -= dt;
    invul = Math.max(0, invul - dt);
    if (player) player.visible = invul <= 0 || Math.floor(invul * 14) % 2 === 0;
    // 건물 동작 (친구 화면에서도 탑·덫이 화면의 적을 맞혀요)
    const _mIn = guestMode() ? mirrorsIn() : null;
    for (const k in G.b) {
      const b = G.b[k], [bx, bz] = k.split(',').map(Number);
      if (b.t === 'TOWER') {
        b.cd = (b.cd || 0) - dt;
        if (b.cd <= 0) { const best = nearestMon(6.5 + 1.5 * ((b.lv || 1) - 1), bx, bz); if (best) { hitEnemy(best, 1.1 * (1 + .5 * ((b.lv || 1) - 1)), { kb: .15 }); b.cd = 1.2; } else b.cd = .2; }
        const m = bmesh[k]; if (m && m.userData.flag) m.userData.flag.rotation.z = Math.sin(gameT * 4) * .25;
      } else if (b.t === 'TRAP') {
        b.cd = (b.cd || 0) - dt;
        const spk = bmesh[k] && bmesh[k].userData.spikes;
        if (b.cd <= 0) {
          const hit = mons.find(mm => !mm.dead && !mm.fly && Math.hypot(mm.obj.position.x - bx, mm.obj.position.z - bz) < .7);
          if (hit) {
            b.cd = 3.5; hitEnemy(hit, 2.4 * (1 + .25 * ((b.lv || 1) - 1)), { kb: .2 }); hit.slow = 2.5; puff(bx, bz, 6, 0xd9c08a);
            if (spk) tweenTo(.35, 1, .1, v => spk.scale.y = v, 'out', 0, () => tweenTo(1, .35, .35, v => spk.scale.y = v, 'in'));
          } else b.cd = .15;
        }
      } else if (b.t === 'WEAVE') {
        b.tw = (b.tw || 0) + dt;
        if (b.tw >= 14 / (1 + .3 * ((b.lv || 1) - 1))) { b.tw = 0; G.res.fiber = (G.res.fiber || 0) + (b.lv || 1); puff(bx, bz, 4, 0xfff0c0); toast('🌿 직조 집에서 섬유를 짰어요'); persistRun(); }
      } else if (b.t === 'MINE') {
        b.tm = (b.tm || 0) + dt;
        if (b.tm >= 11 / (1 + .4 * ((b.lv || 1) - 1))) { b.tm = 0; G.res.gems += (b.lv || 1) + relicCount('charm'); puff(bx, bz, 5, 0xa6e6ff); toast('💎 광산에서 보석을 캤어요!'); persistRun(); }
        const m = bmesh[k]; if (m && m.userData.crys) m.userData.crys.rotation.y += dt * .8;
      } else if (b.t === 'HOUSE') {
        b.dep = (b.dep || 0) + dt;
        if (Math.hypot(bx - px, bz - pz) < 2.4 && G.res.gems > 0 && (b.g || 0) < 1 + 2 * (b.lv || 1) && b.dep > .6) { b.dep = 0; G.res.gems -= 1; b.g = (b.g || 0) + 1; updateGems(k); puff(bx, bz, 3, 0xa6e6ff); sfx('gem'); persistRun(); }
        const m = bmesh[k]; if (m && m.userData.gems) m.userData.gems.position.y = (m.userData.gemY || 2.35) + Math.sin(gameT * 2 + bx) * .05;
      }
    }
    mirrorsOut(_mIn);
    // 보석 줍기 (자석 범위 포함)
    const magR = 1.3 + .4 * G.up.mag;
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i]; d.t += dt; d.m.rotation.y += dt * 2; d.m.position.y = .5 + Math.sin(d.t * 3) * .1;
      if (Math.hypot(d.m.position.x - px, d.m.position.z - pz) < magR) {
        G.res.gems += 1; scene.remove(d.m); drops.splice(i, 1); puff(px, pz, 4, 0xa6e6ff); sfx('gem'); toast('💎 보석을 되찾았어요!'); persistRun();
      }
    }
    // 버튼
    const nearMayor = Math.hypot(px - MAYOR.x, pz - MAYOR.z) < 2.8;
    const nn = nearestNode(2.6);
    const nv = nearVillager(3), nb = nearBuilding(3);
    $('bTalk').classList.toggle('hide-btn', !((nearMayor || nv) && mode === 'FIELD' && !buildMode));
    { const sOk = false; /* 올라가기 버튼 제거: 계단으로 걸어서 올라가요 */ const bsn = $('bSnipe'); if (bsn) { bsn.classList.toggle('hide-btn', !(sOk && mode === 'FIELD' && !buildMode)); const lbl = sniper ? '⬇ 내려가기' : '⬆ 위로 올라가기'; const st = $('snipeTxt'); if (st && st.textContent !== lbl) st.textContent = lbl; } }
    setTxt('bTalk', nearMayor || !nv ? '💬 대화' : '🛒 거래');
    $('bUp').classList.toggle('hide-btn', !(nb && (nb.b.lv || 1) < 3 && mode === 'FIELD' && !buildMode));
    if (nb) setTxt('bUp', '⬆ ' + ((nb.b.lv || 1) + 1) + '단계');
    $('bCodex').classList.toggle('hide-btn', !(mode === 'FIELD' && !buildMode));
    $('bGather').classList.toggle('hide-btn', !(nn && !buildMode));
    if (nn) setTxt('bGather', nn.kind === 'tree' ? '🪓 벌목' : nn.kind === 'rock' ? '⛏ 돌 캐기' : '🌿 채집');
    { const rc = $('recChip'); if (rc) {
      const far = (!nn && !nearestMon(c0Range())) ? (aimNode(6) || nearestNode(6)) : null;
      const rec = mode === 'FIELD' && !buildMode ? recommendNext() : null;
      const show = !!far && mode === 'FIELD' && !buildMode;
      rc.style.display = (rec || show) ? '' : 'none';
      if (rec) rc.textContent = '💡 추천: ' + rec;
      else if (show) rc.textContent = '💡 추천: ' + (far.kind === 'tree' ? '🪵 나무' : far.kind === 'rock' ? '🪨 돌' : '🌿 덤불') + ' — 공격(A)으로 멀리서 쓰러뜨리면 아이템을 얻어요';
    } }
    // 건설 미리보기
    if (buildMode) {
      if (fpMode) { const p = pickGround(innerWidth / 2, innerHeight / 2); if (p) setBuildTarget(p.x, p.z); }
      if (!buildTarget) setBuildTarget(px + Math.sin(rotY) * 3, pz + Math.cos(rotY) * 3);
      const ok = canBuildAt(buildTarget.x, buildTarget.z);
      ghost.visible = true; ghost.position.set(buildTarget.x, .05, buildTarget.z);
      ghost.material.color.setHex(ok ? 0x7bd389 : 0xef7a6a);
      ghost.scale.setScalar(1 + Math.sin(gameT * 6) * .06);
      if (ghostB) {
        const can = ok && canPay(BUILD[selType] || {});
        ghostB.visible = true; ghostB.position.set(buildTarget.x, Math.sin(gameT * 3) * .03, buildTarget.z);
        if (ghostB.userData.can !== can) { ghostB.userData.can = can; for (const m of ghostMats) if (m.emissive) { m.emissive.setHex(can ? 0x3cff7a : 0xff4d3c); m.emissiveIntensity = .35; } }   // 매 프레임 전체 순회 금지
      }
    } else { ghost.visible = false; if (ghostB) ghostB.visible = false; }
    // 집이 있으면 20초마다 최대 체력의 1%를 회복해요 (쓰러진 상태에서는 회복하지 않아요)
    if (G && running && !G.down && G.hp > 0 && G.hp < G.maxHp && Object.values(G.b).some(b => b.t === 'HOUSE')) {
      G.regT = (G.regT || 0) + dt;
      if (G.regT >= 20) { G.regT = 0; G.hp = Math.min(G.maxHp, G.hp + Math.max(1, Math.round(G.maxHp * .01))); }
    } else if (G) G.regT = 0;
    // 게임 오버: 보석이 모두 사라지면
    const stored = Object.values(G.b).reduce((s, b) => s + (b.g || 0), 0);
    const carried = mons.reduce((s, m) => s + (m.carry || 0), 0);
    const total = G.res.gems + stored + carried + drops.length;
    if ((total === 0 || (G.coreHp != null && G.coreHp <= 0)) && !modalOpen) {
      running = false; modalOpen = true;
      const showOver = () => {
        $('overStat').innerHTML = (G.endless ? `<div>♾ ${G.wave || 1}웨이브까지 버텼어요</div>` : `<div>${G.day}일차까지 버텼어요</div>`) + `<div>처치 ${G.kills || 0}마리</div><div>Lv ${G.lvl}</div><div>보스 ${G.bossKills || 0}마리</div>`;
        $('overModal').classList.add('show'); localStorage.removeItem(RUN_KEY);
      };
      if (G.coreHp != null && G.coreHp <= 0) startDoom(showOver); else showOver();
    }
    // 레벨업 · 유물 모달 처리
    if (!modalOpen && G.pendingLvl > 0) showLevelUp();
    hudAcc += rawDt; if (hudAcc >= .1) { hudAcc = 0; updateHud(); }
    if (Math.floor(gameT * 2) !== Math.floor((gameT - dt) * 2)) persistRun();
  }
  stepTweens(dt);
  updateCam(dt, walking);
  if (shake > 0) { camera.position.x += rnd(-1, 1) * shake * .22; camera.position.y += rnd(-1, 1) * shake * .14; shake = Math.max(0, shake - rawDt * 4.5); } // v67
  frameNo++; renderer.shadowMap.needsUpdate = shadowOn() && (frameNo % (perfTier >= 2 ? 6 : IS_COARSE ? 4 : 2) === 0);
  renderer.render(scene, camera);
}

/* ⏸️ 백그라운드 일시정지 — 앱 이탈 시 음악·효과음·루프·음성·카메라 정지, 복귀 시 재개 */
window.__farmPaused = false;
function farmPause() {
  if (window.__farmPaused) return; window.__farmPaused = true;
  try { if (AC && AC.state === 'running') AC.suspend(); } catch (e) { }
  if (MUS.timer) { clearInterval(MUS.timer); MUS.timer = null; }
  clearTimeout(MUS.swap);
  try { advVoice && advVoice.stop(); paintAdvVoice(); } catch (e) { }
  try { window.FarmNativeVoice && window.FarmNativeVoice.stop(); } catch (e) { }
  window.dispatchEvent(new Event('farm-pause'));
}
function farmResume() {
  if (!window.__farmPaused) return; window.__farmPaused = false;
  last = performance.now();
  try { if (AC && AC.state === 'suspended') AC.resume(); } catch (e) { }
  if (MUS.track) { MUS.next = (AC ? AC.currentTime : 0) + .1; if (!MUS.timer) MUS.timer = setInterval(musTick, 40); }
  window.dispatchEvent(new Event('farm-resume'));
}
window.__farmPause = farmPause; window.__farmResume = farmResume;
document.addEventListener('visibilitychange', () => { if (document.hidden) farmPause(); else farmResume(); });
window.addEventListener('pagehide', farmPause);
window.addEventListener('blur', farmPause);
window.addEventListener('focus', farmResume);
window.addEventListener('pageshow', farmResume);

/* ================= 시작 ================= */
(async function boot() {
  loadProfile(); loadSettings();
  initScene();
  buildNodes();
  addForest(); buildSnowDecor();
  await Promise.all([loadSprites(), loadModels()]);
  addVillageDecor();
  makeMayor();
  $('load').classList.add('hidden');
  setupInput();
  if (netPending) enterWaiting();           // 초대 링크로 들어오면 대기 화면에서 방장이 들여보내기를 기다려요
  const hasRun = !!loadRun();
  $('bContinue').disabled = !hasRun;
  document.querySelectorAll('#classPick .cbtn').forEach(x => x.classList.toggle('on', x.dataset.c === profile.cls));
  last = performance.now();
  requestAnimationFrame(frame);
  if (!creatureProto) toast('기본 인형으로 표시해요.');
})().catch(e => showErr('BOOT: ' + (e.stack || e.message)));

/* ================= 설정 · 업데이트 확인 ================= */
const APP_VERSION = '2026.12.18.73';
const UPDATE_URL = 'https://aa7230-max.github.io/pot-game/version.json';
const APK_URL = 'https://github.com/aa7230-max/pot-game/releases/download/apk-latest/pot-game.apk';
let updBusy = false;   // 확인 중에 다시 눌러도 요청이 겹치지 않게 해요
let patchBusy = false; // 패치를 내려받는 중인지
// 버전 비교 (2026.12.10.15 처럼 점으로 나뉜 숫자) — 서버가 '더 새'일 때만 안내해요
function cmpVer(a, b) {
  const x = String(a || '').split(/[^0-9]+/).filter(Boolean).map(Number);
  const y = String(b || '').split(/[^0-9]+/).filter(Boolean).map(Number);
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) { const p = x[i] || 0, q = y[i] || 0; if (p !== q) return p > q ? 1 : -1; }
  return 0;
}

/* 🆕 새 판 안내 띠 — 홈 화면 위에 떠서 '받기' 한 번으로 패치 */
let updVersion = '';
function showUpdateBar(ver, note) {
  if (patchBusy) return;   // 패치를 받는 중에는 진행률 표시를 덮어쓰지 않아요
  const bar = document.getElementById('updBar'); if (!bar) return;
  updVersion = ver || '';
  const t = document.getElementById('ubTitle'), b = document.getElementById('ubSub'), g = document.getElementById('ubGet');
  if (t) t.textContent = `🆕 새 판 ${ver || ''}이 있어요`;
  if (b) b.textContent = note || (APP_PATCH_READY ? '버튼 한 번이면 앱 안에서 바로 최신으로 바뀌어요' : IS_APP ? '앱을 덮어 설치하면 진행이 그대로 남아요' : '지금 받으면 최신으로 다시 열려요');
  if (g) {
    g.disabled = false;
    g.textContent = APP_PATCH_READY ? '🔄 최신 패치 적용' : IS_APP ? '⬇ 받기' : '⬇ 새로고침';
    g.onclick = () => applyUpdate(updVersion);
  }
  bar.classList.add('on');
  try { document.body.classList.add('has-upd'); } catch (e) { }
}
function hideUpdateBar() { document.getElementById('updBar')?.classList.remove('on'); try { document.body.classList.remove('has-upd'); if (updVersion) sessionStorage.setItem('farmUpdDismissed', updVersion); } catch (e) { } }
function applyUpdate(ver) {
  // 📱 앱: 앱 안에서 바로 핫패치(바뀐 웹 파일만 내려받아 새로 고침)
  if (APP_PATCH_READY) { startAppPatch(ver); return; }
  if (IS_APP) { // 옛 APK(핫패치 없음)는 내장본 새로고침으로는 안 바뀌어요 — 최신 웹판을 앱 안에서 바로 열어요(음성 브릿지는 그대로)
    try { location.href = PUBLIC_SITE + '?v=' + encodeURIComponent(ver || Date.now()) + '&src=apk'; } catch (e) { } return; }
  // 웹: 새 버전 번호로 다시 열면 서비스 워커가 새 파일을 받아요
  const msg = document.getElementById('patchMsg'); if (msg) msg.textContent = '⬇ 새 버전을 받는 중...';
  const go = () => location.replace(location.pathname + '?v=' + encodeURIComponent(ver || Date.now()));
  // 옛 캐시를 비우고 다시 열어야 새 스킬칸·효과가 바로 보여요 (손 인식 모델 캐시는 유지)
  if (window.caches) caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('farm-static')).map((k) => caches.delete(k)))).then(go, go);
  else setTimeout(go, 250);
}

/* ================= 📲 앱 안 핫패치(OTA) UI =================
   앱의 [🔄 최신 패치 적용] → FarmAndroid.applyPatch() → PatchManager 가 바뀐 파일만 받아 적용
   → 진행 상황이 window.__farmPatch(...) 로 돌아오고, 끝나면 앱이 웹뷰를 새로 고쳐요. */
function startAppPatch(ver) {
  if (!APP_PATCH_READY) return false;
  if (patchBusy) { toast('이미 패치를 받는 중이에요 — 잠시만 기다려 주세요'); return true; }
  patchBusy = true;
  paintPatch({ state: 'checking', version: ver, message: '새 패치가 있는지 확인하는 중...', pct: 0 });
  try { FARM_APP.applyPatch(); } catch (e) {
    patchBusy = false;
    // 앱 다리(자바)가 고장 나도 막히지 않게 — 새 APK 내려받기를 브라우저로 열어요
    paintPatch({ state: 'error', message: '앱에 패치를 요청하지 못했어요: ' + e });
    openApkViaBrowser();
    return false;
  }
  return true;
}
/* 🔗 앱 다리가 안 되면(자바 예외 등) 새 APK 내려받기를 바깥 브라우저로 열어요 */
function openApkViaBrowser() {
  try { location.href = APK_URL; } catch (e) { }
}
function paintPatch(e) {
  const st = e.state || '';
  const pct = Math.max(0, Math.min(100, +e.pct || 0));
  const bar = document.getElementById('updBar');
  const t = document.getElementById('ubTitle'), b = document.getElementById('ubSub'), g = document.getElementById('ubGet');
  const msg = document.getElementById('patchMsg');
  if (st === 'downloading' || st === 'checking' || st === 'applying') {
    if (!bar || !bar.classList.contains('on')) {
      updVersion = e.version || updVersion;
      bar?.classList.add('on');
      try { document.body.classList.add('has-upd'); } catch (err) { }
    }
    const head = st === 'applying' ? '🔄 적용하는 중' : st === 'checking' ? '🔄 확인하는 중' : `🔄 패치 받는 중 ${pct}%`;
    if (t) t.textContent = head;
    if (b) b.textContent = e.message || '';
    if (g) { g.disabled = true; g.textContent = '...'; }
    if (msg) msg.textContent = head + (e.message ? ' · ' + e.message : '');
    return;
  }
  if (g) g.disabled = false;
  if (st === 'uptodate') {
    patchBusy = false;
    if (msg) msg.textContent = '✅ ' + (e.message || '최신이에요');
    hideUpdateBar();
    toast('✅ ' + (e.message || '이미 최신 버전이에요'));
    return;
  }
  if (st === 'done' || st === 'cleared') {
    if (t) t.textContent = st === 'done' ? '✅ 새 판 적용 완료' : '🧹 내장본으로 돌아갔어요';
    if (b) b.textContent = st === 'done' ? '잠시 뒤 화면이 새로 열려요' : '곧 다시 열려요';
    if (g) { g.disabled = true; g.textContent = '...'; }
    if (msg) msg.textContent = '✅ ' + (e.message || '');
    toast('✅ ' + (e.message || '적용 완료'));
    return;
  }
  if (st === 'busy') return;
  if (st === 'canceled') {
    patchBusy = false;
    if (msg) msg.textContent = e.message || '패치를 그만뒀어요';
    hideUpdateBar();
    toast(e.message || '패치를 그만뒀어요');
    return;
  }
  if (st === 'error') {
    patchBusy = false;
    if (t) t.textContent = '⚠ 패치하지 못했어요';
    if (b) b.textContent = e.message || '';
    if (g) {
      g.textContent = '⬇ 새 APK';
      g.onclick = () => {
        try {
          if (!FARM_APP || typeof FARM_APP.openApkDownload !== 'function') throw new Error('no bridge');
          FARM_APP.openApkDownload();
        } catch (err) { openApkViaBrowser(); }
      };
    }
    if (msg) msg.textContent = '⚠ ' + (e.message || '패치하지 못했어요');
    return;
  }
  if (st === 'available') {   // 앱이 켜질 때 조용히 확인해 둔 새 판
    updVersion = e.version || '';
    if (cmpVer(updVersion, APP_VERSION) > 0) showUpdateBar(updVersion, e.message || '');
  }
}
window.__farmPatch = function (e) {
  try { paintPatch(e || {}); } catch (err) { }
};
function setupUpdateBar() {
  const bar = document.getElementById('updBar'); if (!bar) return;
  document.getElementById('ubX').onclick = hideUpdateBar;
  document.getElementById('ubGet').onclick = () => applyUpdate(updVersion);
}
function checkUpdate() {
  const msg = document.getElementById('patchMsg'); if (!msg || updBusy) return;
  updBusy = true; msg.textContent = '업데이트를 확인하는 중...';
  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const tmo = setTimeout(() => { if (ac) ac.abort(); }, 8000);   // 응답이 없으면 8초 뒤에 멈추고 안내해요
  fetch(UPDATE_URL + '?t=' + Date.now(), { cache: 'no-store', signal: ac ? ac.signal : undefined })
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(j => {
      if (cmpVer(j.version, APP_VERSION) <= 0) { msg.textContent = '✅ 최신 버전이에요 (' + APP_VERSION + ')'; return; }
      msg.innerHTML = '🆕 새 버전 ' + j.version + ' 이 있어요. ' + (j.note || '') + '<br><button class="btn leaf" id="bApplyUpd" style="margin-top:8px">' + (APP_PATCH_READY ? '🔄 최신 패치 적용' : IS_APP ? '⬇ 새 APK 받기' : '⬇ 지금 업데이트') + '</button>';
      document.getElementById('bApplyUpd').onclick = () => applyUpdate(j.version);
    })
    .catch(() => { msg.textContent = '⚠ 업데이트 정보를 가져오지 못했어요. 인터넷 연결을 확인해 주세요.'; })
    .finally(() => { clearTimeout(tmo); updBusy = false; });
}
/* ================= 상점 · 추천 ================= */
const SHOP = [
  { name: '🪵 나무 10개', cost: 4, buy: () => { G.res.wood += 10; } },
  { name: '🪨 돌 10개', cost: 4, buy: () => { G.res.stone += 10; } },
  { name: '🌿 섬유 10개', cost: 4, buy: () => { G.res.fiber = (G.res.fiber || 0) + 10; } },
  { name: '💠 보석나무 회복 +40', cost: 8, buy: () => { G.coreHp = Math.min(200, (G.coreHp == null ? 200 : G.coreHp) + 40); } },
  { name: '❤ 내 체력 회복 +40', cost: 6, buy: () => { G.hp = Math.min(G.maxHp, G.hp + 40); } }
];
function renderShop() {
  const box = document.getElementById('shopList'); if (!box || !G) return;
  box.innerHTML = '';
  const gems = G.res.gems || 0;
  document.getElementById('shopGems').textContent = '💎 ' + gems;
  SHOP.forEach((it, i) => {
    const b = document.createElement('button');
    b.className = 'btn' + (gems >= it.cost ? ' leaf' : '');
    b.style.cssText = 'width:100%;margin:4px 0';
    b.textContent = it.name + '  ·  💎' + it.cost;
    b.disabled = gems < it.cost;
    b.onclick = () => buyItem(i);
    box.appendChild(b);
  });
}
function buyItem(i) {
  const it = SHOP[i];
  if (!G || (G.res.gems || 0) < it.cost) { toast('보석이 부족해요.'); return; }
  G.res.gems -= it.cost; it.buy(); sfx('gem'); vib('place');
  toast('🛒 ' + it.name + ' 구입!'); persistRun(); renderShop();
}
function recommendNext() {   // 지금 상황에서 가장 도움 되는 한 가지를 추천해요
  if (!G) return null;
  const gems = G.res.gems || 0;
  if (G.coreHp != null && G.coreHp < 90 && gems >= 4) return '💠 보석나무가 약해요 — 🛒 상점에서 회복(💎4)을 사세요';
  if (G.hp < G.maxHp * .4 && gems >= 3) return '❤ 체력이 낮아요 — 🛒 상점에서 체력 회복(💎3)을 사세요';
  if (G.res.wood < 5 || G.res.stone < 5) return '🪵 재료가 모자라요 — 나무·돌을 모아 건설 재료를 채우세요';
  if (!Object.values(G.b).some(b => b.t === 'LAMP') && nightF(G.cycT) > .4) return '💡 밤이 와요 — 전등을 놓으면 적을 더 잘 볼 수 있어요';
  return null;
}
function setupShop() {
  const modal = document.getElementById('shopModal'); if (!modal) return;
  document.getElementById('bShop').onclick = () => { renderShop(); modal.classList.add('show'); };
  document.getElementById('bShopClose').onclick = () => modal.classList.remove('show');
}
function setupSettings() {
  const $$ = id => document.getElementById(id);
  const modal = $$('setModal'); if (!modal) return;
  const sync = () => {
    $$('bgmVol').value = settings.bgm; $$('sfxVol').value = settings.sfxVol;
    $$('bgmVal').textContent = settings.bgm + '%'; $$('sfxVal').textContent = settings.sfxVol + '%';
    $$('camDist').value = settings.camDist || 19; $$('camVal').textContent = (settings.camDist || 19) + ' (가까움 12 ~ 멀리 30)';
    $$('bSetSound').textContent = settings.sfx ? '🔊 효과음 켬' : '🔇 효과음 끔';
    $$('bSetVib').textContent = settings.vib ? '📳 진동 켬' : '📴 진동 끔';
    const ba = $$('bSetAnim'); if (ba) ba.textContent = settings.animSlow ? '🐢 애니메이션 0.5배속 켬' : '🐢 애니메이션 0.5배속 끔';
    const acc = window.PotPolish ? window.PotPolish.access : {};
    const bs = $$('bSetShake'); if (bs) bs.textContent = acc.shakeOff ? '📴 화면 흔들림 끔' : '📳 화면 흔들림 켬';
    const bc = $$('bSetColor'); if (bc) bc.textContent = acc.colorblind ? '🎨 색약 보조 켬' : '🎨 색약 보조 끔';
    const bf = $$('bSetFlash'); if (bf) bf.textContent = acc.flashOff ? '🌙 번쩍임 끔' : '💡 번쩍임 켬';
    const bq = $$('bSetQuality'); if (bq) bq.textContent = '🎨 품질: ' + qualityLabel() + (IS_PAD ? ' (패드)' : IS_COARSE ? ' (모바일)' : '');
    const vt = $$('verTxt'); if (vt) vt.textContent = APP_VERSION;
    const pt = $$('patchTxt');
    if (pt) {
      if (APP_PATCH_READY) {
        let info = {}; try { info = JSON.parse(FARM_APP.versionInfo() || '{}'); } catch (e) { info = {}; }
        pt.textContent = info.patched ? ' · 앱 패치 적용됨 (내장 ' + (info.builtin || '') + ')' : ' · 앱 내장본';
      } else pt.textContent = IS_APP ? ' · 앱(핫패치는 새 APK 부터)' : '';
    }
    const rp = $$('bResetPatch');   // 패치 되돌리기 버튼은 앱에서만 보여요
    if (rp) rp.style.display = APP_PATCH_READY ? '' : 'none';
  };
  $$('bSettings').onclick = () => { sync(); modal.classList.add('show'); audio(); };
  $$('bSetClose').onclick = () => modal.classList.remove('show');
  $$('bGuide').onclick = () => $$('guideModal').classList.add('show');
  $$('bGuideClose').onclick = () => $$('guideModal').classList.remove('show');
  $$('bgmVol').oninput = e => { settings.bgm = +e.target.value; saveSettings(); sync(); applyMusicVol(); };
  $$('camDist').oninput = e => { settings.camDist = +e.target.value; saveSettings(); sync(); };
  $$('sfxVol').oninput = e => { settings.sfxVol = +e.target.value; saveSettings(); sync(); };
  $$('sfxVol').onchange = () => sfx('place');
  $$('bSetSound').onclick = () => { settings.sfx = !settings.sfx; saveSettings(); sync(); if (settings.sfx) sfx('place'); };
  $$('bSetVib').onclick = () => { settings.vib = !settings.vib; saveSettings(); sync(); if (settings.vib) vib('place'); };
  const bqBtn = $$('bSetQuality');
  if (bqBtn) bqBtn.onclick = () => {
    const order = ['auto', 'light', 'high'], next = order[(order.indexOf(qualityMode()) + 1) % 3];
    try { localStorage.setItem('farm-quality', next); } catch (e) { }
    const sel = document.getElementById('qualitySel'); if (sel) sel.value = next;
    perfTier = next === 'light' ? 2 : 0; applyPerfTier(); sync();
    toast('🎨 품질 ' + qualityLabel() + (next === 'high' && IS_COARSE ? ' — 모바일·패드는 속도 위해 상한 유지' : ''));
  };
  const baBtn = $$('bSetAnim'); if (baBtn) baBtn.onclick = () => { settings.animSlow = !settings.animSlow; saveSettings(); sync(); toast(settings.animSlow ? '🐢 움직임 0.5배속 — 모자·무기가 늦게 따라오는지 보세요' : '🐢 움직임 원래 속도'); };
  const accToggle = (id, key, label) => { const b = $$(id); if (b) b.onclick = () => { if (!window.PotPolish) return; const v = window.PotPolish.setAccess(key, !window.PotPolish.access[key]); sync(); toast(label + (v ? ' 켰어요' : ' 껐어요')); }; };
  accToggle('bSetShake', 'shakeOff', '📴 화면 흔들림 끄기');
  accToggle('bSetColor', 'colorblind', '🎨 색약 보조');
  accToggle('bSetFlash', 'flashOff', '🌙 번쩍임 끄기');
  const br = $$('bRecords'); if (br) br.onclick = () => { const r = window.PotPolish ? window.PotPolish.records : {}; const m = $$('recMsg'); if (m) m.textContent = `🏆 ${r.wins||0}승 · 처치 ${r.kills||0} · 거인 ${r.titanKills||0} · 영역전개 ${r.domains||0}회 · 패링 ${r.parries||0}회 · 막기 ${r.blocks||0}회 · 최고 ${r.bestCombo||0}콤보 · 업적 ${(r.ach||[]).length}/7`; };
  // 첫 터치에서 바로 반응하도록 누를 때(pointerup)에도 확인해요. 이미 확인 중이면 중복 요청은 막혀요
  $$('bUpdate').onpointerup = e => { if (e.button > 0) return; checkUpdate(); };
  $$('bUpdate').onclick = checkUpdate;
  // 🧹 앱에 적용한 패치를 지우고 처음 담긴 판으로 되돌리기 (문제 생겼을 때 마지막 수단)
  const resetBtn = $$('bResetPatch');
  if (resetBtn) {
    resetBtn.onclick = () => {
      if (!APP_PATCH_READY) return;
      if (!confirm('앱에 받은 최신 패치를 지우고, 앱에 처음 담긴 판으로 돌아갈까요?\n게임 진행(저장)은 그대로 남아요.')) return;
      try { FARM_APP.clearPatch(); } catch (e) { toast('패치를 지우지 못했어요'); }
    };
  }
  // 소리는 사용자가 처음 누를 때부터 나와요 (브라우저 규칙)
  const unlock = () => { audio(); if (AC && AC.state === 'running') document.removeEventListener('pointerdown', unlock); };
  document.addEventListener('pointerdown', unlock);
  // 몬스터가 살아 있으면 전투 곡, 아니면 잔잔한 곡
  setInterval(() => { setTrack(mons.some(m => !m.dead) ? 'battle' : 'field'); }, 500);
  // 앱을 열 때 조용히 새 버전을 확인해서, 있으면 설정 버튼에 🆕 표시를 달아요
  silentUpdateCheck();
}
function silentUpdateCheck() {
  fetch(UPDATE_URL + '?t=' + Date.now(), { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null)
    .then(j => {
      if (!j || !j.version || cmpVer(j.version, APP_VERSION) <= 0) return;
      try { if (sessionStorage.getItem('farmUpdDismissed') === j.version) return; } catch (e) { }
      const b = document.getElementById('bSettings'); if (b) b.textContent = '⚙ 설정 🆕';
      // 홈 화면 위에 '받기' 띠를 바로 띄워요 (설정에 들어갈 필요 없이 한 번에 패치)
      try { showUpdateBar(j.version, j.note); } catch (e) { }
      toast('🆕 새 판 ' + j.version + '이 있어요 — 위 [받기]를 누르면 바로 패치돼요.');
    })
    .catch(() => { });
}
setupSettings();
setupShop();
try { setupUpdateBar(); } catch (e) { }
try { setupSoloButtons(); } catch (e) { }

/* ================= 아파트 대결 (3D 창던지기): 모험 필드 한가운데 아파트 두 채가 앞뒤로 마주 보고,
   한 턴씩 옥상에서 활시위를 당기듯 화면을 아래로 끌어 힘을 정하고 번개를 던져요. AI 또는 같은 방 친구와 겨뤄요 ================= */
const DUEL_DIFF = {
  '쉬움':   { err: .14, perr: .12, yerr: .06, think: 2.2, guide: 1,   comp: 0 },
  '보통':   { err: .08, perr: .07, yerr: .035, think: 1.6, guide: .5,  comp: .6 },
  '어려움': { err: .04, perr: .035, yerr: .018, think: 1.1, guide: .22, comp: 1 }
};
const DUEL_WIN_HITS = 5, DUEL_MAX_LV = 5, DUEL_GRAV = 14, DUEL_DT = .02, DUEL_HALF = 1.75, DUEL_PS = 1.15;
const DUEL_PMIN = 25 * Math.PI / 180, DUEL_PMAX = 1.45;   // 위로는 조금 더 높게 겨눌 수 있어요   // 25도보다 낮게는 못 던져요 (거의 직선으로 맞추는 것을 막아요)
const DUEL_PIL = { w: 1.1, above: 2.3 };   // 가운데 탑: 옥상보다 이만큼만 높고, 이만큼만 두꺼워요
const DUEL_CLS_NAME = { mage: '마법사', archer: '궁수', warrior: '전사' };
// 직업마다 던지는 것이 달라요
const DUEL_PROJ = {
  mage:    { name: '번개 구슬', spd: 1,    hitR: 0,   guide: 1.5, col: 0x9fe6ff, perk: '미리보기 포물선이 1.5배 길어요' },
  archer:  { name: '번개 화살', spd: 1.15, hitR: 0,   guide: 1,   col: 0xa8ffb0, perk: '빨라서 더 곧게 날아가요' },
  warrior: { name: '번개 망치', spd: .92,  hitR: .45, guide: 1,   col: 0xffc27a, perk: '맞는 범위가 넓어요' }
};
// 이긴 횟수로 열리는 옥상 장식과 아파트 색
const DUEL_DECO = [[1, 'flag', '🚩 옥상 깃발'], [3, 'plant', '🪴 옥상 화분'], [5, 'dish', '📡 위성 안테나'], [8, 'lights', '💡 전구 줄'], [12, 'gold', '👑 황금 지붕']];
const DUEL_WALLS = [[0, 0xf2e6d0, '크림'], [2, 0xffd6e0, '벚꽃'], [4, 0xcfe8ff, '하늘'], [6, 0xd8f5c8, '새싹'], [10, 0xe6d6ff, '라벤더'], [15, 0x3a3f55, '밤하늘']];
const DUEL = {
  open: false, lv: 1, round: 1, mode: 'ai', peer: null, first: 'me', flip: 1, seed: 1, oppName: 'AI', pendSeed: null, pendingShot: null,
  windOn: false, obstacleOn: false, sway: 0, cloudsOn: false, cloudObjs: [], roundNote: '', wind: 0, mt: 0, ox: 0, zMe: 6, zAi: -6, diff: '보통', view: 'tp',
  wrap: null, cv2: null, g2: null, W: 0, H: 0, grp: null, hidden: [], loginEl: null, me: null, ai: null, top: 7.75, pillar: null,
  orb: null, projs: {}, trails: [], fx: [], shot: null, replay: null, turn: 'me', hits: { me: 0, ai: 0 }, phase: 'aim',
  hold: false, holdT: 0, pow: 0, prevPow: null, yaw: Math.PI, yaw0: Math.PI, pitch: .75, pull: null, aiYaw: 0, aiT: 0, aiThink: 1,
  over: false, win: null, msg: '', msgT: 0, lastShot: null, tPrev: 0, raf: 0,
  shieldCh: { me: 0, ai: 0 }, shieldUp: { me: false, ai: false }, throws: { me: 0, ai: 0 }, shieldEl: null, rule: 'body',
  camPos: null, camLook: null, shake: 0, keys: {}, fov0: 50, sun0: null, onKey: null, onKeyUp: null, xhair: null, xhairD: ''
};
function duelRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function duelWinHits() { return DUEL.rule === 'balloon' ? 1 : 2; }   // 머리·몸통 룰은 몸통 2번 또는 머리 한 번, 풍선 룰은 먼저 한 개 터뜨리면 이겨요
function duelSep() { return Math.min(30, 12 + 1.5 * (DUEL.round - 1)); }   // 라운드마다 두 아파트 사이가 멀어져요
function duelHead(S) { return new THREE.Vector3(S.root.position.x, S.root.position.y + DUEL.top + 1.3, S.root.position.z); }
function duelDir(yaw, pitch) { return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)); }
function duelProj(v) {   // 화면 뒤쪽 점은 null
  const p = v.clone().project(camera);
  if (p.z > 1 || p.z < -1) return null;
  return { x: (p.x + 1) / 2 * DUEL.W, y: (1 - p.y) / 2 * DUEL.H };
}
function duelWindA() { return DUEL.windOn ? DUEL.wind * 2.6 : 0; }   // 바람은 옆(x)으로 미는 힘이에요
// 친구 대결: 점수를 낼 때마다 장애물 1개를 놓을 수 있어요. 놓은 장애물은 친구 화면에도 같은 자리(반대쪽)에 나타나요
const DUEL_OBS = { wall: { w: 2.4, h: 1.0, name: '낮은 벽' }, tower: { w: 1.3, h: 2.4, name: '높은 탑' } };
let duelTok = { me: 0, ai: 0 }, duelExtra = [], duelObsType = 'wall';
function duelClearExtra() { for (const o of duelExtra) { if (DUEL.grp) DUEL.grp.remove(o.mesh); o.mesh.geometry.dispose(); } duelExtra = []; }
function duelAddObs(x, z, w, h) {
  if (!DUEL.grp) return;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshLambertMaterial({ color: h > 2 ? 0x6a5a7a : 0xb98b5a }));
  mesh.position.set(x, h / 2, z); mesh.castShadow = true; mesh.receiveShadow = true;
  DUEL.grp.add(mesh); duelExtra.push({ x, z, w, h, mesh }); renderer.shadowMap.needsUpdate = true;
}
function duelGrantTok(shooter) { if (DUEL.mode === 'net') { duelTok[shooter] = (duelTok[shooter] || 0) + 1; duelObsRefresh(); } }
function duelObsRefresh() {
  const b = DUEL.wrap && DUEL.wrap.querySelector('#duelObs'); if (!b) return;
  b.style.display = DUEL.mode === 'net' ? '' : 'none';
  b.textContent = '🧱 장애물 추가 (' + (duelTok.me || 0) + ')'; b.style.opacity = duelTok.me > 0 ? '1' : '.55';
}
function duelPlaceObs(ci, ri, type) {
  if (!DUEL.open || DUEL.mode !== 'net' || DUEL.over || !(duelTok.me > 0)) return;
  const x = [-2.6, 0, 2.6][ci], z = [DUEL.zMe * .5, 0, DUEL.zAi * .5][ri], d = DUEL_OBS[type] || DUEL_OBS.wall;
  duelTok.me--; duelAddObs(x, z, d.w, d.h);
  netSend('duel', { t: 'obs', to: DUEL.peer, x, z, w: d.w, h: d.h });
  duelMsg('🧱 ' + d.name + ' 설치! 친구 화면에도 나타나요', 2.5);
  duelObsRefresh(); duelObsRender();
}
function duelObsRender() {
  const pn = DUEL.wrap && DUEL.wrap.querySelector('#duelObsPanel'); if (!pn) return;
  pn.innerHTML = '';
  const head = document.createElement('div'); head.style.cssText = 'text-align:center;margin-bottom:6px';
  head.textContent = duelTok.me > 0 ? '어디에 놓을까요? (남은 ' + duelTok.me + '개)' : '점수를 내면 장애물을 놓을 수 있어요';
  pn.appendChild(head);
  const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:6px;justify-content:center;margin-bottom:8px';
  for (const t of ['wall', 'tower']) {
    const b = document.createElement('button'); b.textContent = (duelObsType === t ? '● ' : '') + DUEL_OBS[t].name;
    b.style.cssText = 'padding:6px 10px;border-radius:999px;border:2px solid #c9a46a;background:' + (duelObsType === t ? '#ffd166' : '#fff');
    b.onclick = () => { duelObsType = t; duelObsRender(); }; row.appendChild(b);
  }
  pn.appendChild(row);
  const grid = document.createElement('div'); grid.style.cssText = 'display:grid;grid-template-columns:auto repeat(3,1fr);gap:4px;align-items:center';
  const rows = ['내 쪽', '가운데', '상대 쪽'], cols = ['왼쪽', '가운데', '오른쪽'];
  grid.appendChild(document.createElement('div'));
  cols.forEach(c => { const h = document.createElement('div'); h.textContent = c; h.style.cssText = 'text-align:center;font-size:12px'; grid.appendChild(h); });
  rows.forEach((rn, ri) => {
    const l = document.createElement('div'); l.textContent = rn; l.style.cssText = 'font-size:12px;padding-right:4px'; grid.appendChild(l);
    cols.forEach((c, ci) => {
      const b = document.createElement('button'); b.textContent = '＋'; b.disabled = !(duelTok.me > 0);
      b.style.cssText = 'height:34px;border-radius:10px;border:2px solid #c9a46a;background:' + (duelTok.me > 0 ? '#fff' : '#eee') + ';font-weight:900';
      b.onclick = () => duelPlaceObs(ci, ri, duelObsType); grid.appendChild(b);
    });
  });
  pn.appendChild(grid);
  const close = document.createElement('button'); close.textContent = '닫기'; close.style.cssText = 'margin-top:8px;width:100%;padding:6px;border-radius:12px;border:2px solid #c9a46a;background:#fff';
  close.onclick = duelObsClose; pn.appendChild(close);
}
function duelObsClose() { const pn = DUEL.wrap && DUEL.wrap.querySelector('#duelObsPanel'); if (pn) pn.style.display = 'none'; }
function duelObsToggle() {
  const pn = DUEL.wrap && DUEL.wrap.querySelector('#duelObsPanel'); if (!pn) return;
  if (pn.style.display === 'block') { duelObsClose(); return; }
  pn.style.display = 'block'; duelObsRender();
}
function duelHazards() { const h = []; if (DUEL.sway) h.push('건물 흔들림'); if (DUEL.windOn) h.push('옆바람'); if (DUEL.obstacleOn) h.push('가운데 탑'); if (DUEL.cloudsOn) h.push('구름'); return h; }
function duelMsg(t, sec) { DUEL.msg = t; DUEL.msgT = sec || 2; }
function duelPillarPos() { return { x: 0, z: 0, h: DUEL.top + DUEL_PIL.above }; }
function duelSwayX(S, t) { return S.baseX + (S.off || 0) + DUEL.sway * S.amp * Math.sin(t * S.w + S.ph); }
const DUEL_SHIELD_EVERY = 3;   // 3발을 던질 때마다 방패 1개가 생겨요 (최대 1개까지 모아 둘 수 있어요)
const DUEL_DODGE = 1.5;   // 피하기: 날아오는 번개를 보고 옆으로 한 걸음 (옥상 안에서만 움직여요)
function duelCanDodge() { const S = DUEL.shot; return DUEL.mode === 'ai' && DUEL.phase === 'shot' && !!S && S.shooter === 'ai' && !S.dodged && S.end === 'char' && S.idx >= 2 && S.idx < S.pts.length - 2; }
function duelRaiseShield() {   // 내 차례에 미리 세워 두면, 상대가 다음에 던지는 한 발을 막아요
  if (!DUEL.open || DUEL.over || DUEL.phase !== 'aim' || DUEL.turn !== 'me' || DUEL.shieldCh.me <= 0 || DUEL.shieldUp.me) return;
  DUEL.shieldCh.me = 0; DUEL.shieldUp.me = true;
  if (DUEL.mode === 'net') netSend('duel', { t: 'shield', to: DUEL.peer });
  sfx('skill'); vib('place'); duelMsg('🛡 방패를 세웠어요. 상대의 다음 한 발을 막아요', 2);
}
function duelDodge(dir) {
  if (!duelCanDodge()) return;
  const S = DUEL.shot; S.dodged = true;
  DUEL.me.offT = DUEL.me.off = dir * DUEL_DODGE;   // 번개 계산에 바로 쓰도록 자리를 바로 옮겨요
  const r = duelTrace(DUEL.ai, S.yaw, S.pitch, S.pow, DUEL.me);   // 옮긴 자리를 기준으로 번개 길을 다시 계산해요
  S.pts = r.pts; S.end = r.end;
  sfx('skill'); vib('place');
  duelMsg(r.end === 'char' ? '😵 못 피했어요!' : '💨 피했어요!', 1.4);
}
function duelUnlockedWalls() { const n = profile.duelWin || 0; return DUEL_WALLS.filter(w => w[0] <= n); }
function duelMyWall() { const u = duelUnlockedWalls(), c = profile.duelWall; return u.some(w => w[1] === c) ? c : u[0][1]; }

// 아파트 한 채: 네 면에 창문, 층 띠, 옥상 난간과 물탱크. 이긴 횟수만큼 옥상이 꾸며져요
function duelApartment(wall, wins) {
  const g = new THREE.Group(), H = 7.5, W = 3.2, n = wins || 0, gold = n >= 12;
  const lam = c => new THREE.MeshLambertMaterial({ color: c });
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, W), lam(wall)); body.position.y = H / 2; g.add(body);
  const night = wall === 0x3a3f55;
  const winM = new THREE.MeshStandardMaterial({ color: night ? 0xfff1b0 : 0xbfe9ff, emissive: night ? 0xffd26b : 0x6fb8d8, emissiveIntensity: night ? .8 : .25, roughness: .3 });
  const winG = new THREE.BoxGeometry(.5, .55, .06), bandM = lam(0xe8dccb), bandG = new THREE.BoxGeometry(W + .08, .1, W + .08);
  for (let f = 0; f < 5; f++) {
    const y = 1.1 + f * 1.35;
    const band = new THREE.Mesh(bandG, bandM); band.position.y = y - .5; g.add(band);
    for (let side = 0; side < 4; side++) for (let c = 0; c < 2; c++) {
      const w = new THREE.Mesh(winG, winM), off = -.7 + c * 1.4, e = W / 2 + .02;
      if (side === 0) w.position.set(off, y, e); else if (side === 1) w.position.set(off, y, -e);
      else { w.rotation.y = Math.PI / 2; w.position.set(side === 2 ? e : -e, y, off); }
      g.add(w);
    }
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(.8, 1.1, .08), lam(0x8d6b4f)); door.position.set(0, .55, W / 2 + .03); g.add(door);
  const roofM = gold ? new THREE.MeshStandardMaterial({ color: 0xffcf4a, emissive: 0x7a5200, emissiveIntensity: .35, metalness: .6, roughness: .35 }) : lam(0x9a8a7a);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W + .3, .25, W + .3), roofM); roof.position.y = H + .125; g.add(roof);
  const parM = gold ? roofM : lam(0xd9cfc0), R = (W + .3) / 2, T = H + .25;
  for (const [x, z, sx, sz] of [[0, R, W + .3, .12], [0, -R, W + .3, .12], [R, 0, .12, W + .3], [-R, 0, .12, W + .3]]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(sx, .45, sz), parM); p.position.set(x, T + .22, z); g.add(p);
  }
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, .7, 12), lam(0x7fa7c9)); tank.position.set(R - .5, T + .35, R - .5); g.add(tank);
  if (n >= 1) {   // 깃발
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 1.8, 6), lam(0xdddddd)); pole.position.set(-R + .3, T + .9, -R + .3);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(.7, .42, .03), lam(0xff5a6e)); flag.position.set(-R + .66, T + 1.55, -R + .3);
    g.add(pole, flag); g.userData.flag = flag;
  }
  if (n >= 3) {   // 화분
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(.22, .17, .32, 10), lam(0xc8714f)); pot.position.set(-R + .4, T + .16, R - .4);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(.32, 10, 8), lam(0x5fbf5a)); leaf.position.set(-R + .4, T + .5, R - .4);
    g.add(pot, leaf);
  }
  if (n >= 5) {   // 위성 안테나
    const st = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, .5, 6), lam(0xb0b0b0)); st.position.set(R - .45, T + .25, -R + .45);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(.34, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.6), new THREE.MeshLambertMaterial({ color: 0xf0f0f0, side: THREE.DoubleSide }));
    dish.position.set(R - .45, T + .55, -R + .45); dish.rotation.x = -.9; g.add(st, dish);
  }
  if (n >= 8) {   // 전구 줄
    const cols = [0xff6b6b, 0xffd166, 0x7fe0a8, 0x7fc8ff, 0xd39bff];
    for (let i = 0; i < 16; i++) {
      const s = i / 16 * 4, side = Math.floor(s), f = s - side, a = -R + f * 2 * R;
      const pos = side === 0 ? [a, R] : side === 1 ? [R, -a] : side === 2 ? [-a, -R] : [-R, a];
      const b = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), new THREE.MeshBasicMaterial({ color: cols[i % cols.length] }));
      b.position.set(pos[0], T + .5, pos[1]); g.add(b);
    }
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.top = T;
  return g;
}
// 모험 캐릭터(직업 옷 포함)를 그대로 옥상에 세워요
function duelChar(cls, tint) {
  const m = new THREE.Group();
  const body = (creatureProto && THREE.SkeletonUtils) ? THREE.SkeletonUtils.clone(creatureProto) : fallbackChar();
  m.add(body); m.add(gear(cls));
  if (cls === 'archer' && antlersProto) { const an = antlersProto.clone(); an.position.set(0, 1.3, 0); m.add(an); }
  if (tint) tintObj(m, tint);
  m.traverse(o => { if (o.isMesh) o.castShadow = true; });
  m.rotation.order = 'YXZ';   // 몸을 앞뒤로 젖히는 동작이 바라보는 방향 기준이 되도록
  return m;
}
// 한쪽 편(아파트 + 캐릭터). me는 덜 흔들리고, 상대는 더 흔들려요
function duelBalloons(r) {   // 아파트 양옆에 풍선 한 개씩 (왼쪽 -2.7, 오른쪽 +2.7)
  const out = [];
  for (const side of [-1, 1]) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.SphereGeometry(.5, 14, 10), new THREE.MeshLambertMaterial({ color: side < 0 ? 0xff7aa2 : 0x7ad7ff, emissive: 0x222222 }));
    b.position.y = .5; g.add(b);
    const str = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, 1.4, 4), new THREE.MeshBasicMaterial({ color: 0x553322 })); str.position.y = -.2; g.add(str);
    g.position.set(side * 2.7, DUEL.top + 1.9, 0); r.add(g); out.push(g);
  }
  return out;
}
function duelResetBalloons() { for (const S of [DUEL.me, DUEL.ai]) if (S && S.balloons) S.balloons.forEach(g => g.visible = DUEL.rule === 'balloon'); }
function duelSide(cls, tint, wall, wins, isMe) {
  const r = new THREE.Group(), apt = duelApartment(wall, wins); r.add(apt); DUEL.top = apt.userData.top;
  const c = duelChar(cls, tint); c.position.y = DUEL.top; r.add(c); DUEL.grp.add(r);
  const balloons = duelBalloons(r);
  return { root: r, apt, char: c, cls, wins: wins || 0, balloons, hitT: 0, lean: 0, throwT: 0, baseX: 0, amp: isMe ? .55 : 1, ph: isMe ? 1.7 : 0, w: isMe ? .9 : .95 };
}
function duelReplaceOpp(cls, tint, wall, wins) {
  if (DUEL.ai) DUEL.grp.remove(DUEL.ai.root);
  DUEL.ai = duelSide(cls, tint, wall, wins, false);
}
function duelRebuildMe() {
  const S = DUEL.me; S.root.remove(S.apt); S.apt = duelApartment(duelMyWall(), profile.duelWin || 0); S.root.add(S.apt);
  S.wins = profile.duelWin || 0;
  S.apt.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
}
function duelRandomOpp() {
  const myCls = profile.cls || 'mage', others = ['mage', 'archer', 'warrior'].filter(c => c !== myCls);
  const w = DUEL_WALLS[1 + Math.floor(Math.random() * 3)][1];
  duelReplaceOpp(others[Math.floor(Math.random() * others.length)], 0xff9ac0, w, Math.floor(Math.random() * 9));   // 상대는 다른 직업·다른 색이에요
}
// 자유월드(나무·호수·마을 장식·하늘)는 그대로 두고, 사람·적·건설물만 잠시 숨겨요
function duelEnterScene() {
  DUEL.hidden = [];
  const hide = o => { if (o && o.visible) { DUEL.hidden.push(o); o.visible = false; } };
  hide(player); hide(ring); hide(ghost); hide(coreObj); hide(mayor); hide(blobPlayer);
  if (typeof pet !== 'undefined' && pet) hide(pet.obj);
  for (const m of mons) { hide(m.obj); hide(m.shadow); }
  for (const id in NET.remotes) hide(NET.remotes[id].g);
  for (const id in NET.mirrors) { hide(NET.mirrors[id].obj); hide(NET.mirrors[id].shadow); }
  for (const k in bmesh) hide(bmesh[k]);
  for (const d of drops) hide(d.m);
  for (const v of villagers) hide(v.g);
  for (const o of [window.sunMesh, window.moonMesh]) if (o && o.position.length() < 60) hide(o);   // 홈 화면에서는 해·달이 땅 가운데에 남아 있어요
  DUEL.fov0 = camera.fov;
  if (window.sun) { DUEL.sun0 = { p: sun.position.clone(), t: sun.target.position.clone() }; sun.position.set(16, 32, 14); sun.target.position.set(0, 0, 0); sun.target.updateMatrixWorld(); }
}
function duelBuild() {
  const grp = new THREE.Group(); scene.add(grp); DUEL.grp = grp; DUEL.projs = {};
  DUEL.me = duelSide(profile.cls || 'mage', PAL_COL[(profile.color | 0) % PAL_COL.length], duelMyWall(), profile.duelWin || 0, true);
  DUEL.ai = null; duelRandomOpp();
  DUEL.pillar = new THREE.Group();
  const ph = DUEL.top + DUEL_PIL.above, pil = new THREE.Mesh(new THREE.BoxGeometry(DUEL_PIL.w, ph, DUEL_PIL.w), new THREE.MeshLambertMaterial({ color: 0x6a5a7a })); pil.position.y = ph / 2; pil.castShadow = true;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(DUEL_PIL.w * .75, .9, 4), new THREE.MeshLambertMaterial({ color: 0xc96f5e })); cap.position.y = ph + .45; cap.rotation.y = Math.PI / 4;
  DUEL.pillar.add(pil, cap); DUEL.pillar.visible = false; grp.add(DUEL.pillar);
  DUEL.camPos = new THREE.Vector3(0, 12, 20); DUEL.camLook = new THREE.Vector3(0, 6, 0);
}
function duelLayout(instant) {
  const sep = duelSep();
  DUEL.zMe = sep / 2; DUEL.zAi = -sep / 2;
  DUEL.me.baseX = -DUEL.ox / 2; DUEL.ai.baseX = DUEL.ox / 2;   // 서로 반대쪽으로 비켜서요 (친구 화면에서도 같은 배치)
  if (instant) { DUEL.me.root.position.set(DUEL.me.baseX, 0, DUEL.zMe); DUEL.ai.root.position.set(DUEL.ai.baseX, 0, DUEL.zAi); }
  DUEL.pillar.position.set(0, 0, 0); DUEL.pillar.visible = DUEL.obstacleOn;
  duelClouds();
}
let _duelPuff = null;
function duelPuffTex() {   // 작은 구름용 부드러운 솜털 무늬
  if (_duelPuff) return _duelPuff;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
  for (const [x, y, r] of [[44, 70, 34], [70, 58, 40], [92, 74, 28], [60, 80, 30]]) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  _duelPuff = new THREE.CanvasTexture(cv); return _duelPuff;
}
function duelClouds() {   // 5라운드부터 작은 구름이 두 아파트 사이를 지나가며 시야를 조금 가려요
  for (const c of DUEL.cloudObjs) { DUEL.grp.remove(c); c.material.dispose(); }
  DUEL.cloudObjs = [];
  if (!DUEL.cloudsOn) return;
  const n = Math.min(7, 2 + (DUEL.round - 5)), sep = duelSep();
  for (let i = 0; i < n; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: duelPuffTex(), transparent: true, opacity: .92, depthWrite: false }));
    const w = rnd(3.5, 6); sp.scale.set(w, w * .55, 1);
    sp.position.set(rnd(-9, 9), DUEL.top + rnd(1.5, 6), rnd(-sep / 2 + 2.5, sep / 2 - 2.5));
    sp.userData.v = rnd(.6, 1.4) * (Math.random() < .5 ? -1 : 1);
    DUEL.grp.add(sp); DUEL.cloudObjs.push(sp);
  }
}

// 던지는 물체: 마법사 번개 구슬 · 궁수 번개 화살 · 전사 번개 망치
function duelProjMesh(cls) {
  for (const k in DUEL.projs) DUEL.projs[k].visible = false;
  let g = DUEL.projs[cls];
  if (!g) {
    const P = DUEL_PROJ[cls] || DUEL_PROJ.mage, add = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    g = new THREE.Group();
    const glow = new THREE.Mesh(new THREE.SphereGeometry(.34, 14, 10), add(P.col)); glow.material.opacity = .3; g.add(glow); g.userData.glow = glow;
    if (cls === 'archer') {
      const lm = c => new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: .35 });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 1.1, 6), lm(0xd8c39a)); shaft.rotation.x = Math.PI / 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(.09, .28, 8), lm(0xbff4ff)); tip.rotation.x = Math.PI / 2; tip.position.z = .68;
      const f1 = new THREE.Mesh(new THREE.BoxGeometry(.22, .02, .2), lm(0x7fe08a)); f1.position.z = -.48;
      const f2 = f1.clone(); f2.rotation.z = Math.PI / 2;
      g.add(shaft, tip, f1, f2);
    } else if (cls === 'warrior') {
      const lm = c => new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: .25 });
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, .75, 6), lm(0x8b5e3c)); handle.position.y = -.2;
      const head = new THREE.Mesh(new THREE.BoxGeometry(.5, .28, .28), lm(0xdfe6ee)); head.position.y = .2;
      g.add(handle, head);
    } else {
      g.add(new THREE.Mesh(new THREE.SphereGeometry(.15, 14, 10), add(0xffffff)));
    }
    DUEL.grp.add(g); DUEL.projs[cls] = g;
  }
  DUEL.orb = g; g.visible = true; g.rotation.set(0, 0, 0);
  return g;
}
function duelOrbAt(pts, i, cls, dt) {   // 물체를 궤적 위에 놓고, 화살은 날아가는 쪽을 보게, 망치는 빙글빙글
  const p = pts[i]; DUEL.orb.position.copy(p);
  if (cls === 'archer') DUEL.orb.lookAt(pts[Math.min(pts.length - 1, i + 1)].x === p.x && pts[Math.min(pts.length - 1, i + 1)].z === p.z ? pts[Math.max(0, i - 1)] : pts[Math.min(pts.length - 1, i + 1)]);
  else if (cls === 'warrior') DUEL.orb.rotation.x += dt * 14;
  const gl = DUEL.orb.userData.glow; if (gl) gl.scale.setScalar(1 + .25 * Math.sin(DUEL.mt * 40));
}

// 한 점이 상대 아파트 어디에 닿았는지: 캐릭터 직격 / 옥상 / 벽 / 없음 (tx: 그 순간 상대 아파트의 x)
function duelTest(p, hitR, tx, tz) {
  const top = DUEL.top, r = hitR || 0;
  if (Math.hypot(p.x - tx, p.y - (top + .8), p.z - tz) < .75 + r * .6) return p.y >= top + 1.2 ? 'head' : 'char';
  if (Math.abs(p.x - tx) <= DUEL_HALF + r && Math.abs(p.z - tz) <= DUEL_HALF + r) {
    if (p.y <= top + .3 && p.y >= top - .7) return 'roof';
    if (p.y < top - .7) return 'wall';
  }
  return null;
}
// 포물선 궤적 (미리보기와 실제 발사가 같은 식). T를 주면 흔들리는 상대 위치까지 계산해서 닿는 곳에서 멈춰요
function duelTrace(S, yaw, pitch, pow, T) {
  const P = DUEL_PROJ[S.cls] || DUEL_PROJ.mage, d = duelDir(yaw, pitch);
  const o = duelHead(S).add(new THREE.Vector3(Math.sin(yaw) * .45, .1, Math.cos(yaw) * .45));
  const sp = (6 + pow / 100 * 16) * P.spd, wa = duelWindA(), pp = duelPillarPos();
  const pts = [o.clone()], res = { pts, end: 'ground' };
  for (let i = 1; i < 900; i++) {
    const t = i * DUEL_DT;
    const p = new THREE.Vector3(o.x + d.x * sp * t + .5 * wa * t * t, o.y + d.y * sp * t - .5 * DUEL_GRAV * t * t, o.z + d.z * sp * t);
    pts.push(p);
    if (DUEL.obstacleOn && Math.abs(p.x - pp.x) <= DUEL_PIL.w / 2 && Math.abs(p.z - pp.z) <= DUEL_PIL.w / 2 && p.y <= pp.h + .6) { res.end = 'blocked'; break; }
    if (duelExtra.some(o => Math.abs(p.x - o.x) <= o.w / 2 && Math.abs(p.z - o.z) <= o.w / 2 && p.y <= o.h + .6)) { res.end = 'blocked'; break; }
    if (T) {
      const tx = duelSwayX(T, DUEL.mt + t / DUEL_PS), tz = T.root.position.z, h = duelTest(p, P.hitR, tx, tz);
      if (h) { res.end = h; break; }
      if (DUEL.rule === 'balloon' && T.balloons) {   // 풍선: 왼쪽(0)·오른쪽(1)
        for (let k = 0; k < 2; k++) {
          if (!T.balloons[k].visible) continue;
          if (Math.hypot(p.x - (tx + (k ? 2.7 : -2.7)), p.y - (DUEL.top + 2.4), p.z - tz) < .6) { res.end = 'balloon'; break; }
        }
        if (res.end === 'balloon') break;
      }
    }
    if (p.y < 0) break;
  }
  return res;
}
function duelFire(shooter, yaw, pitch, pow, forced) {
  const S = shooter === 'me' ? DUEL.me : DUEL.ai, T = shooter === 'me' ? DUEL.ai : DUEL.me, P = DUEL_PROJ[S.cls] || DUEL_PROJ.mage;
  let r;
  if (forced) {   // 친구가 던진 것: 결과는 친구 화면에서 정해진 대로 보여 줘요
    r = duelTrace(S, yaw, pitch, pow, null);
    r.pts = r.pts.slice(0, Math.max(2, Math.min(r.pts.length, (forced.idx | 0) + 1))); r.end = forced.res || 'ground';
  } else r = duelTrace(S, yaw, pitch, pow, T);
  // 방패: 맞으려던 번개를 막아요. 방패는 던지는 쪽이 아니라 맞는 쪽이 미리 세워 둬요 (두 화면이 같은 결과를 봐요)
  const victim = shooter === 'me' ? 'ai' : 'me';
  if (!forced && (r.end === 'char' || r.end === 'head' || r.end === 'roof' || r.end === 'balloon') && DUEL.shieldUp[victim]) r.end = 'shield';
  if (r.end === 'shield') DUEL.shieldUp[victim] = false;
  DUEL.throws[shooter]++; if (DUEL.throws[shooter] % DUEL_SHIELD_EVERY === 0) DUEL.shieldCh[shooter] = 1;
  DUEL.shot = { shooter, t: 0, idx: 0, pts: r.pts, end: r.end, col: P.col, pow, yaw, pitch, cls: S.cls };
  DUEL.phase = 'shot'; DUEL.hold = false; DUEL.pull = null;
  if (shooter === 'me') {
    DUEL.prevPow = pow;
    if (DUEL.mode === 'net') netSend('duel', { t: 'shot', to: DUEL.peer, yaw: +yaw.toFixed(4), pitch: +pitch.toFixed(4), pow: +pow.toFixed(2), res: r.end, idx: r.pts.length - 1 });
  } else DUEL.aiYaw = yaw;
  S.throwT = .35; S.lean = 0;
  duelProjMesh(S.cls); duelOrbAt(r.pts, 0, S.cls, 0);
  sfx('skill'); vib('place');
}
function duelTrail(p, col, size, life) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(size || .1, 8, 6), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.position.copy(p); DUEL.grp.add(m); DUEL.trails.push({ m, life: life || .45, max: life || .45 });
}
function duelBurst(p, col, big) {   // 맞은 자리에 번쩍 퍼지는 빛
  const m = new THREE.Mesh(new THREE.SphereGeometry(.3, 16, 12), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.position.copy(p); DUEL.grp.add(m); DUEL.fx.push({ m, life: .5, max: .5, grow: big ? 9 : 5 });
  for (let i = 0; i < (big ? 14 : 8); i++) duelTrail(p.clone().add(new THREE.Vector3(rnd(-.9, .9), rnd(-.3, 1.1), rnd(-.9, .9))), col, rnd(.06, .14), rnd(.3, .6));
}
function duelAiShoot() {   // AI: 내 옥상 가운데를 노려서 각도·힘을 계산해요 (난이도에 따라 오차·바람 보정이 달라요)
  if (DUEL.shieldCh.ai > 0 && !DUEL.shieldUp.ai && Math.random() < .5) { DUEL.shieldCh.ai = 0; DUEL.shieldUp.ai = true; duelMsg('🛡 ' + DUEL.oppName + '이(가) 방패를 세웠어요', 1.8); }
  const cfg = DUEL_DIFF[DUEL.diff], o = duelHead(DUEL.ai), tp = DUEL.me.root.position, P = DUEL_PROJ[DUEL.ai.cls] || DUEL_PROJ.mage;
  const r2 = () => Math.random() * 2 - 1;
  let tx = tp.x, ty = DUEL.top + .3;
  if (DUEL.rule === 'balloon' && DUEL.me.balloons) { const k = DUEL.me.balloons.findIndex(g => g.visible); if (k >= 0) { tx += k ? 2.7 : -2.7; ty = DUEL.top + 2.4; } }
  const dz = tp.z - o.z, dy = ty - o.y, th = Math.max(DUEL_PMIN, (DUEL.obstacleOn ? 1.05 : .78) + r2() * cfg.err);   // 탑이 있으면 더 높이 던져요
  let d = Math.hypot(tx - o.x, dz), c = Math.cos(th), den = d * Math.tan(th) - dy;
  let v = den > 0 ? Math.sqrt(DUEL_GRAV * d * d / (2 * c * c * den)) : 15;
  if (DUEL.windOn) {   // 바람에 밀릴 만큼 반대쪽을 노려요
    const ft = d / (v * c), drift = .5 * duelWindA() * ft * ft; tx -= drift * cfg.comp;
    d = Math.hypot(tx - o.x, dz); den = d * Math.tan(th) - dy; v = den > 0 ? Math.sqrt(DUEL_GRAV * d * d / (2 * c * c * den)) : v;
  }
  const yaw = Math.atan2(tx - o.x, dz) + r2() * cfg.yerr;
  v *= 1 + r2() * cfg.perr;
  duelFire('ai', yaw, th, clamp((v / P.spd - 6) / 16 * 100, 0, 100));
}
function popBalloon(victim, at) {   // 가장 가까운 살아 있는 풍선을 터뜨려요
  let best = null, bd = 1e9; const v = new THREE.Vector3();
  for (const g of victim.balloons || []) { if (!g.visible) continue; const d = g.getWorldPosition(v).distanceTo(at); if (d < bd) { bd = d; best = g; } }
  if (best) { best.visible = false; duelBurst(best.getWorldPosition(new THREE.Vector3()), 0xffd166, true); sfx('kill'); }
}
function duelAfterShot() {
  const S = DUEL.shot, me = S.shooter === 'me', victim = me ? DUEL.ai : DUEL.me, shooterS = me ? DUEL.me : DUEL.ai;
  const end = S.pts[S.pts.length - 1], res = S.end, opp = DUEL.oppName;
  DUEL.lastShot = { pow: Math.round(S.pow), ang: Math.round(S.pitch * 180 / Math.PI), who: me ? '나' : opp, res };
  DUEL.orb.visible = false;
  if (res === 'shield') { duelBurst(end, 0x9fe6ff, false); sfx('hit'); vib('place'); duelMsg(me ? '🛡 상대 방패에 막혔어요' : '🛡 방패로 막았어요!'); }
  else if (res === 'head' || res === 'char' || res === 'roof' || res === 'balloon') {
    const win = duelWinHits();
    const dmg = res === 'head' || res === 'balloon' ? win : res === 'char' ? 1 : (DUEL.rule === 'balloon' ? 0 : 1);
    if (res === 'balloon') popBalloon(victim, end);
    DUEL.hits[S.shooter] = Math.min(win, DUEL.hits[S.shooter] + dmg);
    if (dmg > 0) duelGrantTok(S.shooter);
    victim.hitT = .6; duelBurst(end, S.col, res === 'char' || res === 'head');
    if (!me) { DUEL.shake = .45; sfx('hurt'); vib('hurt'); } else { sfx('kill'); vib('hit'); }
    const sc = DUEL.hits[S.shooter] + '/' + win;
    duelMsg(res === 'head' ? (me ? '🎯 머리 명중! 한 방에 이겼어요' : '😱 ' + opp + '이(가) 머리를 맞혔어요. 한 방에 졌어요')
      : res === 'balloon' ? (me ? '🎈 풍선을 먼저 터뜨렸어요! 승리' : '😈 ' + opp + '이(가) 내 풍선을 먼저 터뜨렸어요')
      : res === 'char' ? (me ? '💥 몸통 명중! (' + sc + ')' : '😱 몸통을 맞았어요 (' + sc + ')')
      : (me ? '⚡ 옥상 명중!' : '😈 ' + opp + '이(가) 옥상에 맞혔어요'));
  } else {
    duelBurst(end, 0xffe9a0, false); sfx('hit');
    if (res === 'blocked') duelMsg('🏯 가운데 탑에 막혔어요!');
    else if (res === 'wall') duelMsg(me ? '🧱 아파트 벽에 맞았어요. 조금 더 높이!' : opp + '이(가) 내 아파트 벽을 맞혔어요');
    else {   // 얼마나 짧았는지/길었는지, 좌우로 얼마나 벗어났는지 알려 줘요
      const sp = shooterS.root.position, tp = victim.root.position;
      const fx = tp.x - sp.x, fz = tp.z - sp.z, fl = Math.hypot(fx, fz) || 1, ux = fx / fl, uz = fz / fl;
      const rx = end.x - tp.x, rz = end.z - tp.z, along = rx * ux + rz * uz, side = rx * uz - rz * ux;
      const a = Math.max(0, Math.abs(along) - DUEL_HALF), s = Math.max(0, Math.abs(side) - DUEL_HALF);
      let t = me ? '빗나갔어요… ' : opp + '이(가) 빗나갔어요! ';
      if (a > 0) t += a.toFixed(1) + 'm ' + (along < 0 ? '짧았어요' : '길었어요');
      if (s > 0) t += (a > 0 ? ' · ' : '') + (side > 0 ? '왼쪽' : '오른쪽') + '으로 ' + s.toFixed(1) + 'm';
      duelMsg(t);
    }
  }
  if (res === 'char') {   // 직격은 마지막 순간을 느리게 다시 보여 줘요
    DUEL.replay = { pts: S.pts, from: Math.max(0, S.pts.length - 1 - 45), t: 0, col: S.col, cls: S.cls, end, boom: false, hold: 0 };
    DUEL.phase = 'replay'; return;
  }
  duelAdvance(S.shooter);
}
function duelAdvance(shooter) {
  DUEL.me.offT = 0; DUEL.ai.offT = 0;   // 피하기 자리는 다음 차례가 되면 제자리로 돌아와요
  if (DUEL.hits[shooter] >= duelWinHits()) { DUEL.over = true; DUEL.win = shooter; DUEL.phase = 'done'; setTimeout(duelFinish, 900); return; }
  DUEL.turn = shooter === 'me' ? 'ai' : 'me';
  DUEL.phase = 'wait'; DUEL.aiT = 1.1;
  if (shooter !== DUEL.first) { duelNextRound(); DUEL.aiT = 2; }   // 둘 다 한 번씩 던지면 다음 라운드: 아파트가 멀어지는 모습을 잠깐 보여 줘요
}
function duelFinish() {
  if (!DUEL.open || !DUEL.wrap) return;
  const before = profile.duelWin || 0;
  profile.duelPlay = (profile.duelPlay || 0) + 1; if (DUEL.win === 'me') profile.duelWin = before + 1; saveProfile();
  const after = profile.duelWin || 0;
  const unlocked = DUEL_DECO.filter(([n]) => n > before && n <= after).map(d => d[2]).concat(DUEL_WALLS.filter(([n]) => n > before && n <= after).map(w => '🎨 ' + w[2] + ' 색'));
  if (unlocked.length) duelRebuildMe();
  const box = DUEL.wrap.querySelector('#duelEnd'); box.style.display = 'block';
  const title = DUEL.win === 'me' ? (DUEL.mode === 'net' ? '🏆 ' + DUEL.oppName + '님을 이겼어요!' : (DUEL.lv >= DUEL_MAX_LV ? '👑 전 레벨 클리어!' : '🏆 Lv.' + DUEL.lv + ' 승리!')) : (DUEL.mode === 'net' ? '😈 ' + DUEL.oppName + '님이 이겼어요' : '😈 아쉽게 졌어요');
  box.textContent = title;
  const sub = document.createElement('div'); sub.style.cssText = 'font-size:13px;font-weight:700;margin:6px 0 10px';
  sub.textContent = DUEL.hits.me + ' : ' + DUEL.hits.ai + ' · 전적 ' + after + '승 / ' + profile.duelPlay + '판';
  box.appendChild(sub);
  if (unlocked.length) { const u = document.createElement('div'); u.style.cssText = 'font-size:13px;color:#c0392b;margin-bottom:10px'; u.textContent = '🎁 새로 열림: ' + unlocked.join(', '); box.appendChild(u); }
  const out = document.createElement('button'); out.className = 'btn'; out.textContent = '나가기'; out.style.marginLeft = '6px'; out.onclick = closeDuel;
  const again = document.createElement('button'); again.className = 'btn'; again.textContent = DUEL.mode === 'net' ? '한 판 더' : '다시 도전';
  again.onclick = () => { if (DUEL.mode === 'net') { const s = (Math.random() * 1e9) | 0; netSend('duel', { t: 'again', to: DUEL.peer, seed: s }); duelReset(s); } else duelReset(); };
  if (DUEL.mode === 'ai' && DUEL.win === 'me' && DUEL.lv < DUEL_MAX_LV) {
    const next = document.createElement('button'); next.className = 'btn primary'; next.textContent = '다음 레벨 (Lv.' + (DUEL.lv + 1) + ')'; next.onclick = duelNext;
    box.append(next, out, again);
  } else box.append(again, out);
}
function duelSetupRound() {   // 라운드가 오를수록 방해가 하나씩 쌓여요: 2 흔들림 · 3 옆바람 · 4 가운데 탑 · 5 구름
  const r = DUEL.round, R = duelRng(DUEL.seed * 977 + r * 131);   // 친구와 같은 씨앗을 써서 두 화면이 같은 라운드를 만들어요
  DUEL.sway = r >= 2 ? Math.min(1.6, .45 + .25 * (r - 2)) : 0;
  DUEL.windOn = r >= 3;
  const ws = R() < .5 ? -1 : 1, wm = Math.min(1.4, .45 + .15 * (r - 3) + R() * .3);
  DUEL.wind = DUEL.windOn ? ws * wm * DUEL.flip : 0;   // 친구 화면은 반대편에서 보니 바람도 반대로
  DUEL.obstacleOn = r >= 4;
  DUEL.cloudsOn = r >= 5;
  const os = R() < .5 ? -1 : 1, om = R();
  DUEL.ox = r <= 1 ? 0 : os * Math.min(3.2, .6 + om * .35 * r);   // 2라운드부터 서로 옆으로 비켜서 있어요
}
function duelNextRound() {
  const before = duelHazards();
  DUEL.round++; duelSetupRound(); duelLayout(false);
  const fresh = duelHazards().filter(h => !before.includes(h));
  DUEL.roundNote = '🔔 라운드 ' + DUEL.round + ' · 거리 ' + Math.round(duelSep()) + 'm' + (fresh.length ? ' · 새 방해: ' + fresh.join(', ') : '');
}
function duelReset(seed) {
  DUEL.seed = seed != null ? seed : (Math.random() * 1e9) | 0;
  duelClearExtra(); duelObsClose();
  DUEL.round = DUEL.mode === 'net' ? 1 : DUEL.lv; DUEL.mt = 0; DUEL.roundNote = ''; duelSetupRound(); duelLayout(true);
  duelResetBalloons();
  DUEL.lastShot = null; DUEL.hits = { me: 0, ai: 0 }; DUEL.shieldCh = { me: 0, ai: 0 }; DUEL.shieldUp = { me: false, ai: false }; DUEL.throws = { me: 0, ai: 0 }; DUEL.turn = DUEL.first; DUEL.hold = false; DUEL.pull = null; DUEL.pow = 0;
  DUEL.phase = DUEL.first === 'me' ? 'aim' : 'wait'; DUEL.aiT = 1.2; DUEL.pendingShot = null; DUEL.replay = null;
  DUEL.over = false; DUEL.win = null; DUEL.shot = null; DUEL.yaw = Math.PI; DUEL.pitch = .75;
  if (DUEL.orb) DUEL.orb.visible = false;
  for (const S of [DUEL.me, DUEL.ai]) { S.hitT = 0; S.lean = 0; S.throwT = 0; }
  if (DUEL.wrap) { const box = DUEL.wrap.querySelector('#duelEnd'); if (box) { box.style.display = 'none'; box.textContent = ''; } }
  duelMsg('화면을 아래로 당겨 힘을 정하고(좌우로 방향), 손을 떼면 던져요! 각도는 왼쪽 막대', 4);
}
function duelNext() {
  DUEL.lv = Math.min(DUEL_MAX_LV, DUEL.lv + 1);
  duelTopBar(); duelReset();
  duelMsg('Lv.' + DUEL.lv + ' 시작! 라운드 ' + DUEL.round + '부터 더 멀리서 겨뤄요', 3);
}

/* ----- 친구와 대결 (같은 방 친구, Supabase 방송으로 던진 값만 주고받아요) ----- */
// 🔮 마법 배틀(battle/)이 같은 Supabase 방을 쓰도록 열어 둔 다리
window.FarmNet = {
  client: () => netClient(), me: () => netId(), nick: () => nickOf() || '친구', room: () => NET.code,
  inRoom: () => !!NET.ch, peers: () => duelPeers(), send: (ev, payload) => netSend(ev, payload),
  peerList: () => { if (!NET.ch) return []; const st = NET.ch.presenceState(), out = []; for (const k in st) if (k !== NET.me) out.push({ id: k, nick: (st[k][0] && st[k][0].n) || '친구' }); return out; },
  lobby: () => openLobby(), profile: () => ({ cls: profile.cls || 'mage', color: profile.color | 0, nick: nickOf() || '친구' }),
  closeOthers: () => { try { if (DUEL.open) closeDuel(); } catch (e) {} try { if (HS.open) closeHideSeek(); } catch (e) {} try { closeLobby(); } catch (e) {} },
};
function duelPeers() { if (!NET.ch) return 0; return Object.keys(NET.ch.presenceState()).filter(k => k !== NET.me).length; }
function duelMyInfo() { return { rule: DUEL.rule, cls: profile.cls || 'mage', nick: nickOf() || '친구', wins: profile.duelWin || 0, wall: duelMyWall(), color: profile.color | 0 }; }
function lobbyDuel() {
  if (!duelPeers()) { toast('같은 방에 친구가 있어야 해요. 친구가 들어오면 다시 눌러 주세요'); return; }
  if (!DUEL.open) openDuel();
  if (!DUEL.open) return;
  duelInvite();
}
function duelInvite() {
  if (!duelPeers()) { toast('같은 방에 친구가 있어야 해요. 먼저 함께하기로 방에 들어와 주세요'); return; }
  DUEL.pendSeed = (Math.random() * 1e9) | 0;
  netSend('duel', Object.assign({ t: 'inv', seed: DUEL.pendSeed, room: NET.code || (G && G.room) || '' }, duelMyInfo()));
  duelMsg('👥 친구에게 초대를 보냈어요. 친구가 게임을 고르는 중…', 5);
}
function duelStartNet(peer, info, seed, first, rule) {
  DUEL.mode = 'net'; duelTok = { me: 0, ai: 0 }; if (rule) DUEL.rule = rule; DUEL.peer = peer; DUEL.first = first; DUEL.flip = first === 'me' ? 1 : -1;
  DUEL.oppName = String(info.nick || '친구').slice(0, 10);
  const cls = DUEL_PROJ[info.cls] ? info.cls : 'mage', wall = DUEL_WALLS.some(w => w[1] === info.wall) ? info.wall : DUEL_WALLS[0][1];
  duelReplaceOpp(cls, PAL_COL[(info.color | 0) % PAL_COL.length], wall, Math.max(0, info.wins | 0));
  duelTopBar(); duelReset(seed | 0);
  duelMsg('⚔ ' + DUEL.oppName + '님과 대결 시작! ' + (first === 'me' ? '내가 먼저 던져요' : '친구가 먼저 던져요'), 3.5);
}
function duelToAi() {
  DUEL.mode = 'ai'; DUEL.peer = null; DUEL.first = 'me'; DUEL.flip = 1; DUEL.oppName = 'AI'; DUEL.pendSeed = null;
  duelRandomOpp(); duelTopBar(); duelReset();
}
function duelInvitePrompt(p) {
  const old = document.getElementById('duelInv'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'duelInv';
  d.style.cssText = 'position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:95;background:var(--paper);border:3px solid var(--line);border-radius:16px;padding:12px 14px;font-weight:900;color:#4a3320;text-align:center;box-shadow:0 6px 20px rgba(0,0,0,.3);max-width:88vw';
  d.textContent = '👥 ' + String(p.nick || '친구').slice(0, 10) + '님이 초대했어요. 무엇을 같이 할까요?';
  const row = document.createElement('div'); row.style.marginTop = '8px';
  const ok = document.createElement('button'); ok.className = 'btn primary'; ok.textContent = '⚔ 아파트 대결';
  const adv = document.createElement('button'); adv.className = 'btn leaf'; adv.textContent = '🌿 같이 모험'; adv.style.marginLeft = '6px';
  const mag = document.createElement('button'); mag.className = 'btn'; mag.textContent = '🔮 마법 배틀'; mag.style.marginLeft = '6px';
  mag.style.cssText += ';background:linear-gradient(160deg,#7a4bd0,#3b2a7a);color:#fff6dc;border-color:#3b2a7a';
  const hs = document.createElement('button'); hs.className = 'btn'; hs.textContent = '🧱 거인 진격'; hs.style.marginLeft = '6px';
  const no = document.createElement('button'); no.className = 'btn'; no.textContent = '거절'; no.style.marginLeft = '6px';
  mag.onclick = () => {   // 초대한 친구도 자동으로 마법 배틀로 넘어와요
    d.remove();
    if (window.MagBattle && window.MagBattle.acceptFrom) window.MagBattle.acceptFrom(p.from, p);
    else toast('마법 배틀을 불러오는 중이에요. 잠시 후 다시 시도해 주세요');
  };
  hs.onclick = () => { d.remove(); if (DUEL.open) closeDuel(); netSend('duel', { t: 'no', to: p.from }); openHideSeek(false); setTimeout(() => netSend('hsinv', { nick: nickOf() || '친구' }), 900); };
  adv.onclick = () => {
    d.remove();
    if (DUEL.open) closeDuel();
    if (NET.ch) { toast('이미 함께하기 대기실에 있어요'); return; }
    if (!p.room || !ROOM_RE.test(p.room)) { toast('방 코드가 없어 모험에 들어갈 수 없어요'); return; }
    netPending = p.room; enterWaiting();
  };
  ok.onclick = () => {
    d.remove();
    if (!DUEL.open) openDuel();
    if (!DUEL.open) return;
    const acc = Object.assign({ t: 'acc', to: p.from }, duelMyInfo());
    netSend('duel', acc); setTimeout(() => netSend('duel', acc), 700);   // 한 번 빠져도 다시 보내서 대결이 멈추지 않게 해요
    duelStartNet(p.from, p, p.seed, 'ai', p.rule === 'balloon' ? 'balloon' : 'body');
  };
  no.onclick = () => { d.remove(); netSend('duel', { t: 'no', to: p.from }); };
  const row2 = document.createElement('div'); row2.style.marginTop = '6px'; row2.append(mag, hs);
  row.append(ok, adv, no); d.append(row, row2); document.body.appendChild(d);
  setTimeout(() => { if (d.isConnected) d.remove(); }, 25000);
}
function duelNet(p) {
  if (p.t === 'inv') {
    if ((typeof running !== 'undefined' && running) || (DUEL.open && DUEL.mode === 'net')) { netSend('duel', { t: 'busy', to: p.from }); return; }
    duelInvitePrompt(p); return;
  }
  if (p.to && p.to !== NET.me) return;
  if (p.t === 'acc') { if (DUEL.pendSeed == null || DUEL.mode === 'net') return; if (!DUEL.open) { DUEL.pendSeed = null; toast('친구가 수락했지만 대결 화면이 닫혀 있어요. 다시 초대해 주세요'); return; } const s = DUEL.pendSeed; DUEL.pendSeed = null; duelStartNet(p.from, p, s, 'me', DUEL.rule); return; }
  if (p.t === 'busy' || p.t === 'no') { DUEL.pendSeed = null; if (DUEL.open) duelMsg(p.t === 'busy' ? '친구가 지금은 대결할 수 없어요' : '친구가 대결을 거절했어요', 2.5); return; }
  if (!DUEL.open || DUEL.mode !== 'net' || p.from !== DUEL.peer) return;
  if (p.t === 'obs') { duelAddObs(-(+p.x || 0), -(+p.z || 0), +p.w || 2.4, +p.h || 1); duelMsg('🧱 친구가 장애물을 놓았어요', 2.5); return; }
  if (p.t === 'shot') { DUEL.pendingShot = p; return; }
  if (p.t === 'shield') { DUEL.shieldCh.ai = 0; DUEL.shieldUp.ai = true; duelMsg('🛡 ' + DUEL.oppName + '이(가) 방패를 세웠어요', 2); return; }
  if (p.t === 'again') { duelReset(p.seed | 0); duelMsg('⚔ 한 판 더!', 2); return; }
  if (p.t === 'quit') { duelToAi(); duelMsg('친구가 대결을 나갔어요. AI와 계속해요', 3); }
}

function duelSetView(v) {
  DUEL.view = v; camera.fov = v === 'fp' ? 62 : 50; camera.updateProjectionMatrix();
  const b = DUEL.wrap && DUEL.wrap.querySelector('#duelView'); if (b) b.textContent = v === 'fp' ? '👁 1인칭' : '🎥 3인칭';
}
function duelAimClamp() { DUEL.yaw = clamp(DUEL.yaw, Math.PI - 1.6, Math.PI + 1.6); DUEL.pitch = clamp(DUEL.pitch, DUEL_PMIN, DUEL_PMAX); }
function duelCanAim() { return DUEL.open && !DUEL.over && DUEL.turn === 'me' && DUEL.phase === 'aim'; }
// 카메라: 내 차례에는 내 눈(1인칭) 또는 어깨 너머(3인칭), 던지면 번개를 따라가고, 상대 차례에는 상대를 바라봐요
function duelCam(dt) {
  const h = duelHead(DUEL.me), want = new THREE.Vector3(), look = new THREE.Vector3();
  let k = 6;
  const backOf = yaw => new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  if (DUEL.phase === 'done') {
    const a = DUEL.mt * .25, mid = new THREE.Vector3(0, DUEL.top, 0), R = duelSep() * .9;
    want.set(mid.x + Math.sin(a) * R, DUEL.top + 5, Math.cos(a) * R); look.copy(mid); k = 2;
  } else if (DUEL.phase === 'replay' && DUEL.replay) {   // 리플레이: 날아가는 옆에서 느리게
    const R = DUEL.replay, a = R.pts[R.from], fd = R.end.clone().sub(a); fd.y = 0; if (fd.lengthSq() < 1e-4) fd.set(0, 0, -1); fd.normalize();
    const sd = new THREE.Vector3(-fd.z, 0, fd.x);
    want.copy(R.end).addScaledVector(sd, 5).addScaledVector(fd, -2).add(new THREE.Vector3(0, 1.6, 0)); look.copy(DUEL.orb.position); k = 3;
  } else if (DUEL.phase === 'shot' && DUEL.orb) {
    const o = DUEL.orb.position;
    if (DUEL.shot.shooter === 'me') {
      if (DUEL.view === 'fp') { want.copy(h); look.copy(o); k = 20; }
      else {   // 번개 뒤를 따라 날아가요 (창던지기 중계처럼)
        const S = DUEL.shot, a = S.pts[Math.max(0, S.idx - 4)], b = S.pts[Math.min(S.pts.length - 1, S.idx + 4)];
        const v = b.clone().sub(a); v.y = 0; if (v.lengthSq() < 1e-4) v.copy(duelDir(S.yaw, 0)); v.normalize();
        want.copy(o).addScaledVector(v, -4.5); want.y = Math.max(o.y + 1.6, 1.5); look.copy(o).addScaledVector(v, 3); k = 7;
      }
    } else {   // 상대 번개가 날아오는 모습을 내 옆에서 봐요
      want.copy(h).add(new THREE.Vector3(2.6, 1.8, 3.8)); look.copy(o); k = 5;
    }
  } else if (DUEL.turn === 'me') {
    if (DUEL.view === 'fp') { const ld = duelDir(DUEL.yaw, (DUEL.pitch - .62) * .55); want.copy(h).add(new THREE.Vector3(0, .05, 0)); look.copy(want).addScaledVector(ld, 12); k = 22; }   // 하늘만 보이지 않게 시선은 상대 쪽으로
    else {
      const right = new THREE.Vector3(-Math.cos(DUEL.yaw), 0, Math.sin(DUEL.yaw));   // 오른쪽 어깨 너머에서 봐요
      want.copy(h).addScaledVector(backOf(DUEL.yaw), 4.8).addScaledVector(right, 1.3).add(new THREE.Vector3(0, 1.9, 0));
      look.copy(h).addScaledVector(right, .5).add(new THREE.Vector3(Math.sin(DUEL.yaw) * 10, -1.6 + DUEL.pitch * 2.4, Math.cos(DUEL.yaw) * 10)); k = 10;
    }
  } else {   // 상대 차례: 내 뒤 높은 곳에서 상대 옥상을 봐요
    want.copy(h).addScaledVector(backOf(Math.PI), 6.5).add(new THREE.Vector3(2.8, 3.8, 0)); look.copy(duelHead(DUEL.ai)); k = 4;
  }
  const f = 1 - Math.exp(-dt * k);
  DUEL.camPos.lerp(want, f); DUEL.camLook.lerp(look, f);
  camera.position.copy(DUEL.camPos);
  if (DUEL.shake > 0) { DUEL.shake = Math.max(0, DUEL.shake - dt); const s = DUEL.shake * .35; camera.position.add(new THREE.Vector3(rnd(-s, s), rnd(-s, s), rnd(-s, s))); }
  camera.lookAt(DUEL.camLook);
}
function duelUpdate(dt) {
  if (DUEL.msgT > 0) DUEL.msgT -= dt;
  DUEL.mt += dt;
  const zf = 1 - Math.exp(-dt * 2.2);   // 아파트가 새 거리로 천천히 물러나고, 라운드 2부터 흔들려요
  DUEL.me.root.position.z += (DUEL.zMe - DUEL.me.root.position.z) * zf;
  DUEL.ai.root.position.z += (DUEL.zAi - DUEL.ai.root.position.z) * zf;
  for (const S of [DUEL.me, DUEL.ai]) { S.off = (S.off || 0) + ((S.offT || 0) - (S.off || 0)) * Math.min(1, dt * 10); }
  if (DUEL.dodgeEl) DUEL.dodgeEl.style.display = duelCanDodge() ? 'flex' : 'none';
  if (DUEL.stepEl) DUEL.stepEl.style.display = duelCanAim() ? 'block' : 'none';
  if (DUEL.shieldEl) { const my = DUEL.phase === 'aim' && DUEL.turn === 'me' && !DUEL.over; DUEL.shieldEl.style.display = my ? 'block' : 'none';
    const lb = DUEL.shieldUp.me ? '🛡 방패 세움' : DUEL.shieldCh.me > 0 ? '🛡 방패 준비됨' : '🛡 방패 ' + (DUEL_SHIELD_EVERY - DUEL.throws.me % DUEL_SHIELD_EVERY) + '발 뒤';
    if (DUEL.shieldEl.textContent !== lb) DUEL.shieldEl.textContent = lb; DUEL.shieldEl.style.opacity = DUEL.shieldCh.me > 0 && !DUEL.shieldUp.me ? '1' : '.5'; }
  for (const S of [DUEL.me, DUEL.ai]) { S.root.position.x = duelSwayX(S, DUEL.mt); S.root.rotation.z = DUEL.sway * .025 * S.amp * Math.sin(DUEL.mt * S.w + S.ph); }
  for (const c of DUEL.cloudObjs) { c.position.x += c.userData.v * dt; if (c.position.x > 11) c.position.x = -11; else if (c.position.x < -11) c.position.x = 11; }
  for (const S of [DUEL.me, DUEL.ai]) { const fl = S.apt.userData.flag; if (fl) fl.rotation.y = Math.sin(DUEL.mt * 3 + S.ph) * .25; }
  // 키보드 조준 (←→ 방향, ↑↓ 각도). 스페이스를 누르고 있으면 힘이 차올라요
  if (duelCanAim()) {
    const K = DUEL.keys, sp = dt * (DUEL.hold ? .35 : .8);
    if (K.left) DUEL.yaw += sp; if (K.right) DUEL.yaw -= sp;
    if (K.up) DUEL.pitch += sp * .8; if (K.down) DUEL.pitch -= sp * .8;
    duelAimClamp();
    if (DUEL.hold && !DUEL.pull) { DUEL.holdT += dt; DUEL.pow = Math.min(100, DUEL.holdT * 70); }
  }
  // 캐릭터 자세: 바라보는 방향, 당길수록 뒤로 젖히기, 던질 때 앞으로, 맞으면 흔들림
  const face = (A, B) => Math.atan2(B.root.position.x - A.root.position.x, B.root.position.z - A.root.position.z);
  DUEL.me.char.rotation.y = DUEL.turn === 'me' && DUEL.phase !== 'done' ? DUEL.yaw : face(DUEL.me, DUEL.ai);
  DUEL.ai.char.rotation.y = DUEL.phase === 'shot' && DUEL.shot.shooter === 'ai' ? DUEL.aiYaw : face(DUEL.ai, DUEL.me);
  DUEL.me.lean = DUEL.hold ? -.42 * DUEL.pow / 100 : 0;
  DUEL.ai.lean = DUEL.phase === 'ai' ? (DUEL.mode === 'ai' ? -.38 * (1 - DUEL.aiT / DUEL.aiThink) : -.18) : 0;
  for (const S of [DUEL.me, DUEL.ai]) {
    if (S.throwT > 0) S.throwT -= dt;
    const tgt = S.throwT > 0 ? .5 * Math.sin((1 - S.throwT / .35) * Math.PI) : S.lean;
    S.char.rotation.x += (tgt - S.char.rotation.x) * Math.min(1, dt * 14);
    if (S.hitT > 0) { S.hitT -= dt; S.char.rotation.z = Math.sin(S.hitT * 30) * .2 * (S.hitT / .6); } else S.char.rotation.z = 0;
  }
  DUEL.me.char.visible = !(DUEL.view === 'fp' && DUEL.turn === 'me' && (DUEL.phase === 'aim' || DUEL.phase === 'shot'));
  for (let i = DUEL.trails.length - 1; i >= 0; i--) {
    const tr = DUEL.trails[i]; tr.life -= dt; tr.m.material.opacity = Math.max(0, tr.life / tr.max);
    if (tr.life <= 0) { DUEL.grp.remove(tr.m); tr.m.geometry.dispose(); tr.m.material.dispose(); DUEL.trails.splice(i, 1); }
  }
  for (let i = DUEL.fx.length - 1; i >= 0; i--) {
    const f = DUEL.fx[i]; f.life -= dt; const k = 1 - f.life / f.max;
    f.m.scale.setScalar(1 + k * f.grow); f.m.material.opacity = Math.max(0, .9 * (1 - k));
    if (f.life <= 0) { DUEL.grp.remove(f.m); f.m.geometry.dispose(); f.m.material.dispose(); DUEL.fx.splice(i, 1); }
  }
  if (DUEL.phase === 'shot') {   // 미리 계산한 궤적대로 옮겨요
    const S = DUEL.shot; S.t += dt * DUEL_PS;
    S.idx = Math.min(S.pts.length - 1, Math.floor(S.t / DUEL_DT));
    duelOrbAt(S.pts, S.idx, S.cls, dt);
    if (S.idx % 2 === 0) duelTrail(S.pts[S.idx], S.col, .11, .5);
    if (S.idx >= S.pts.length - 1) duelAfterShot();
  } else if (DUEL.phase === 'replay') {   // 직격 리플레이: 0.3배 속도
    const R = DUEL.replay, span = R.pts.length - 1 - R.from;
    R.t += dt;
    const k = Math.min(span, Math.floor(R.t * .3 / DUEL_DT));
    duelProjMesh(R.cls); duelOrbAt(R.pts, R.from + k, R.cls, dt * .3);
    if (k % 2 === 0 && !R.boom) duelTrail(R.pts[R.from + k], R.col, .12, .9);
    if (k >= span && !R.boom) { R.boom = true; duelBurst(R.end, R.col, true); DUEL.shake = .3; sfx('kill'); }
    if (R.boom) { R.hold += dt; if (R.hold > .9) { DUEL.orb.visible = false; DUEL.replay = null; duelAdvance(DUEL.shot.shooter); } }
  } else if (DUEL.phase === 'wait') {
    DUEL.aiT -= dt;
    if (DUEL.aiT <= 0) {
      const note = DUEL.roundNote; DUEL.roundNote = '';
      if (DUEL.turn === 'ai') { DUEL.phase = 'ai'; DUEL.aiThink = DUEL.aiT = DUEL_DIFF[DUEL.diff].think; duelMsg(note || '⏳ ' + DUEL.oppName + ' 차례예요', note ? 2.6 : 1.4); }
      else { DUEL.phase = 'aim'; duelMsg(note || '▶ 내 차례예요', note ? 2.6 : 1.2); }
    }
  } else if (DUEL.phase === 'ai') {
    if (DUEL.mode === 'ai') { DUEL.aiT -= dt; if (DUEL.aiT <= 0) duelAiShoot(); }
    else if (DUEL.pendingShot) { const q = DUEL.pendingShot; DUEL.pendingShot = null; duelFire('ai', q.yaw + Math.PI, q.pitch, q.pow, { res: q.res, idx: q.idx }); }
  }
  duelCam(dt);
}
function duelHud() {   // 글자·당김선·포물선 미리보기는 위에 겹쳐 그려요
  const c = DUEL.g2, W = DUEL.W, H = DUEL.H, cfg = DUEL_DIFF[DUEL.diff], myP = DUEL_PROJ[DUEL.me.cls] || DUEL_PROJ.mage;
  c.clearRect(0, 0, W, H); c.textAlign = 'center';
  const outline = (t, x, y) => { c.strokeStyle = 'rgba(0,0,0,.75)'; c.lineWidth = 4; c.strokeText(t, x, y); c.fillText(t, x, y); };
  // 거리 자: 내 아파트 앞쪽 바닥에 2m마다 눈금을 그어요 (4m마다 굵게)
  if (DUEL.zMe != null) {
    const sep = duelSep();
    for (let m = 0; m <= sep + .01; m += 2) {
      const q = duelProj(new THREE.Vector3(0, .05, DUEL.zMe - m));
      if (!q) continue;
      const big = m % 4 === 0;
      c.strokeStyle = big ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.5)'; c.lineWidth = big ? 2 : 1;
      c.beginPath(); c.moveTo(q.x - (big ? 14 : 8), q.y); c.lineTo(q.x + (big ? 14 : 8), q.y); c.stroke();
      if (big) { c.font = '800 12px system-ui,sans-serif'; c.fillStyle = '#fff'; c.textAlign = 'left'; outline(m + 'm', q.x + 16, q.y + 4); c.textAlign = 'center'; }
    }
  }
  const opp = DUEL.oppName;
  // 상대 머리 위 이름·직업
  {
    const S = DUEL.ai, p = duelProj(duelHead(S).add(new THREE.Vector3(0, 1.3, 0)));
    if (p) { c.font = '900 15px system-ui,sans-serif'; c.fillStyle = '#f5a3c7'; outline(opp + ' · ' + (DUEL_CLS_NAME[S.cls] || ''), p.x, p.y - 4); }
  }
  // 위쪽 정보
  c.font = '800 14px system-ui,sans-serif'; c.fillStyle = '#fff';
  outline('⚔ ' + (DUEL.mode === 'net' ? '친구 대결' : 'Lv.' + DUEL.lv) + ' · 라운드 ' + DUEL.round + ' · 거리 ' + Math.round(duelSep()) + 'm · ' + (DUEL.rule === 'balloon' ? '풍선 먼저 터뜨리기' : '머리 한 방 · 몸통 2번') + (DUEL.mode === 'ai' ? ' · ' + DUEL.diff : ''), W / 2, 158);
  const WH = duelWinHits(), hpMe = WH - DUEL.hits.ai, hpAi = WH - DUEL.hits.me, hs = n => '❤'.repeat(Math.max(0, n)) + '♡'.repeat(Math.max(0, WH - n));
  c.font = '800 14px system-ui,sans-serif'; c.fillStyle = '#ffe08a'; c.textAlign = 'right'; outline('나 ' + hs(hpMe), W / 2 - 14, 180);
  c.fillStyle = '#fff'; c.textAlign = 'center'; outline('vs', W / 2, 180);
  c.fillStyle = '#f5a3c7'; c.textAlign = 'left'; outline(hs(hpAi) + ' ' + opp, W / 2 + 14, 180); c.textAlign = 'center';
  const hz = duelHazards(); if (hz.length) { c.fillStyle = '#ffd166'; c.font = '800 13px system-ui,sans-serif'; outline('방해: ' + hz.join(' · '), W / 2, 202); }
  if (DUEL.windOn) {   // 내가 상대를 보는 방향 기준: +x 바람은 화면 오른쪽
    const n = Math.max(1, Math.round(Math.abs(DUEL.wind) * 6)), arrow = (DUEL.wind > 0 ? '→' : '←').repeat(n);
    c.fillStyle = 'rgba(159,243,255,.95)'; c.font = '800 15px system-ui,sans-serif'; outline('🌬 ' + arrow, W / 2, 222);
  }
  c.textAlign = 'left'; c.font = '800 14px system-ui,sans-serif'; c.fillStyle = DUEL.turn === 'me' ? '#ffd166' : '#c9d3e0';
  outline(DUEL.turn === 'me' ? '▶ 내 차례' : '⏳ ' + opp + ' 차례', 12, 158);
  c.fillStyle = 'rgba(255,255,255,.9)'; c.font = '700 12px system-ui,sans-serif';
  outline('내 무기: ' + myP.name + ' · ' + myP.perk, 12, 246);
  if (DUEL.lastShot) outline('지난 발사(' + DUEL.lastShot.who + ') · 각도 ' + DUEL.lastShot.ang + '° · 힘 ' + DUEL.lastShot.pow + '%', 12, 100);
  c.textAlign = 'center';
  if (DUEL.phase === 'replay') { c.font = '900 26px system-ui,sans-serif'; c.fillStyle = '#ff5a6e'; outline('🎬 직격 리플레이', W / 2, H * .34); }
  // 포물선 미리보기 (난이도가 높을수록 앞부분만, 마법사는 1.5배 길게)
  if (duelCanAim()) {
    const pw = DUEL.hold ? DUEL.pow : (DUEL.prevPow == null ? 50 : DUEL.prevPow), r = duelTrace(DUEL.me, DUEL.yaw, DUEL.pitch, pw, DUEL.ai);
    const gfrac = Math.min(1, (DUEL.mode === 'net' ? .5 : cfg.guide) * myP.guide), n = Math.max(6, Math.floor(r.pts.length * gfrac));
    c.setLineDash([6, 8]); c.strokeStyle = DUEL.hold ? 'rgba(159,243,255,.95)' : 'rgba(255,255,255,.45)'; c.lineWidth = 3; c.beginPath();
    let prev = null;
    for (let i = 0; i < n && i < r.pts.length; i += 2) { const q = duelProj(r.pts[i]); if (q && prev) c.lineTo(q.x, q.y); else if (q) c.moveTo(q.x, q.y); prev = q; }
    c.stroke(); c.setLineDash([]);
    if (gfrac >= 1) { const e = duelProj(r.pts[r.pts.length - 1]); if (e) { c.fillStyle = r.end === 'char' || r.end === 'roof' ? 'rgba(120,255,160,.9)' : 'rgba(255,170,150,.85)'; c.beginPath(); c.arc(e.x, e.y, 7, 0, Math.PI * 2); c.fill(); } }
    if (DUEL.view === 'fp') {   // 1인칭 조준점: 던지는 방향을 가리켜요
      const q = duelProj(duelHead(DUEL.me).addScaledVector(duelDir(DUEL.yaw, DUEL.pitch), 5));
      if (q) {
        c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 2; c.beginPath();
        c.moveTo(q.x - 12, q.y); c.lineTo(q.x - 4, q.y); c.moveTo(q.x + 4, q.y); c.lineTo(q.x + 12, q.y);
        c.moveTo(q.x, q.y - 12); c.lineTo(q.x, q.y - 4); c.moveTo(q.x, q.y + 4); c.lineTo(q.x, q.y + 12); c.stroke();
      }
    }
    // 활시위 당김선: 누른 곳에서 손가락까지, 고무줄처럼
    if (DUEL.pull) {
      const P = DUEL.pull, col = DUEL.pow > 85 ? '#ff6b6b' : DUEL.pow > 55 ? '#ffd166' : '#9fe6ff';
      c.strokeStyle = col; c.lineWidth = 4; c.beginPath(); c.moveTo(P.x0 - 26, P.y0); c.lineTo(P.x, P.y); c.lineTo(P.x0 + 26, P.y0); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(P.x0, P.y0, 6, 0, Math.PI * 2); c.fill();
      c.fillStyle = col; c.beginPath(); c.arc(P.x, P.y, 14, 0, Math.PI * 2); c.fill();
      c.font = '900 16px system-ui,sans-serif'; c.fillStyle = '#fff'; outline(Math.round(DUEL.pow) + '%', P.x, P.y + 36);
    }
    const deg = Math.round(DUEL.pitch * 180 / Math.PI), side = Math.round((Math.PI - DUEL.yaw) * 180 / Math.PI);
    c.font = '800 13px system-ui,sans-serif'; c.fillStyle = '#fff';
    outline('각도 ' + deg + '° · 방향 ' + (side === 0 ? '정면' : (side > 0 ? '오른쪽 ' : '왼쪽 ') + Math.abs(side) + '°'), W / 2, H - 76);
  }
  // 힘 막대: 당긴 만큼만 차요 (움직이는 게이지가 아니에요)
  const bx = W * .2, bw = W * .6, by = H - 46;
  c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(bx - 4, by - 4, bw + 8, 26);
  const g = c.createLinearGradient(bx, 0, bx + bw, 0); g.addColorStop(0, '#9fe6ff'); g.addColorStop(.6, '#ffd166'); g.addColorStop(1, '#ff6b6b');
  c.fillStyle = DUEL.turn === 'me' ? g : '#667788'; c.fillRect(bx, by, bw * (DUEL.hold ? DUEL.pow : 0) / 100, 18);
  c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(bx, by, bw, 18);
  if (DUEL.prevPow != null && DUEL.turn === 'me') { const mx = bx + bw * DUEL.prevPow / 100; c.fillStyle = '#fff'; c.fillRect(mx - 1, by - 6, 2, 30); }
  c.fillStyle = '#fff'; c.font = '800 13px system-ui,sans-serif';
  outline(DUEL.turn !== 'me' ? opp + '이(가) 조준하는 중…' : (DUEL.hold ? '힘 ' + Math.round(DUEL.pow) + '% · 손을 떼면 던져요 (위로 되돌리면 취소)' : '화면을 아래로 당기기 = 힘 · 좌우 = 방향 · 왼쪽 막대 = 각도'), W / 2, by - 10);
  if (DUEL.msgT > 0) {
    c.globalAlpha = Math.min(1, DUEL.msgT); c.font = '900 20px system-ui,sans-serif'; c.fillStyle = '#fff';
    outline(DUEL.msg, W / 2, Math.max(150, H * .24)); c.globalAlpha = 1;
  }
  // 왼쪽 각도 막대 손잡이
  const ang = DUEL.wrap && DUEL.wrap.querySelector('#duelAng');
  if (ang) {
    ang.style.opacity = duelCanAim() ? '1' : '.45';
    const k = ang.firstChild, hh = ang.clientHeight - 40, f = (DUEL_PMAX - DUEL.pitch) / (DUEL_PMAX - DUEL_PMIN);
    k.style.top = Math.round(2 + f * hh) + 'px'; const t = Math.round(DUEL.pitch * 180 / Math.PI) + '°'; if (k.textContent !== t) k.textContent = t;
  }
}
function duelResize() {
  if (!DUEL.cv2) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  DUEL.W = innerWidth; DUEL.H = innerHeight;
  DUEL.cv2.width = Math.round(DUEL.W * dpr); DUEL.cv2.height = Math.round(DUEL.H * dpr);
  DUEL.cv2.style.width = DUEL.W + 'px'; DUEL.cv2.style.height = DUEL.H + 'px';
  DUEL.g2.setTransform(dpr, 0, 0, dpr, 0, 0);
  camera.aspect = DUEL.W / DUEL.H; camera.updateProjectionMatrix();
}
function duelCycleWall() {
  const u = duelUnlockedWalls();
  if (u.length < 2) { toast('🎨 2승을 하면 새 아파트 색이 열려요'); return; }
  const i = u.findIndex(w => w[1] === duelMyWall()), nx = u[(i + 1) % u.length];
  profile.duelWall = nx[1]; saveProfile(); duelRebuildMe(); toast('🎨 아파트 색: ' + nx[2]);
}
function duelTopBar() {
  const top = DUEL.wrap.querySelector('#duelTop'); top.innerHTML = '';
  const left = document.createElement('div'); left.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;pointer-events:auto';
  const chip = (t, fn) => { const b = document.createElement('button'); b.className = 'chip'; b.style.pointerEvents = 'auto'; b.textContent = t; b.onclick = fn; left.appendChild(b); return b; };
  if (DUEL.mode === 'ai') {
    for (const d of Object.keys(DUEL_DIFF)) chip((d === DUEL.diff ? '● ' : '') + d, () => { DUEL.diff = d; duelTopBar(); duelReset(); });
    chip(DUEL.rule === 'balloon' ? '🎈 풍선 룰' : '🎯 머리·몸통 룰', () => { DUEL.rule = DUEL.rule === 'balloon' ? 'body' : 'balloon'; duelTopBar(); duelReset(); });
    if (NET.ch) chip('👥 친구 초대', duelInvite);
  } else chip('👥 ' + DUEL.oppName + '님과 대결 중', () => { });
  const ob = DUEL.wrap.querySelector('#duelObs'); if (ob) ob.onclick = duelObsToggle; duelObsRefresh();
  chip('🎨 꾸미기', duelCycleWall);
  const exit = document.createElement('button'); exit.className = 'chip'; exit.style.pointerEvents = 'auto'; exit.textContent = '✕ 나가기'; exit.style.whiteSpace = 'nowrap'; exit.onclick = closeDuel;
  top.append(left, exit);
}
let duelShadowN = 0;
function duelLoop(now) {
  if (!DUEL.open) return;
  const dt = Math.min(.05, Math.max(0, (now - DUEL.tPrev) / 1000)); DUEL.tPrev = now;
  if (!DUEL.over || DUEL.phase === 'done') duelUpdate(dt);
  // 그림자는 공이 날아갈 때만 자주 갱신하고, 조준 중에는 몇 프레임에 한 번만 갱신해서 끊김을 줄여요
  duelShadowN = (duelShadowN + 1) % 8;
  renderer.shadowMap.needsUpdate = DUEL.phase !== 'aim' || duelShadowN === 0;
  renderer.render(scene, camera);
  duelHud(); DUEL.raf = requestAnimationFrame(duelLoop);
}
function duelStartCharge() { if (!duelCanAim() || DUEL.hold) return; DUEL.hold = true; DUEL.holdT = 0; DUEL.pow = 0; }
function duelRelease() {
  if (!DUEL.hold) return;
  if (DUEL.pow < 6) { DUEL.hold = false; DUEL.pull = null; DUEL.pow = 0; duelMsg('살짝 당겼어요. 아래로 더 당겨 주세요', 1.6); return; }
  duelFire('me', DUEL.yaw, DUEL.pitch, DUEL.pow);
}
function openDuel() {
  if (DUEL.open) return;
  if (!scene || !renderer) { toast('화면을 준비하는 중이에요. 잠시 후 다시 눌러 주세요'); return; }
  DUEL.open = true; DUEL.lv = 1; DUEL.trails = []; DUEL.fx = []; DUEL.keys = {}; DUEL.orb = null;
  DUEL.mode = 'ai'; DUEL.peer = null; DUEL.first = 'me'; DUEL.flip = 1; DUEL.oppName = 'AI'; DUEL.pendSeed = null; DUEL.prevPow = null;
  DUEL.loginEl = document.getElementById('login'); if (DUEL.loginEl) DUEL.loginEl.style.display = 'none';
  // 시작 전 표지(오프닝)가 남아 있으면 대결 화면 뒤로 비쳐 겹쳐요. 대결 동안은 표지와 대화창을 숨겨요
  DUEL.introEl = document.getElementById('intro'); DUEL.introWas = !!(DUEL.introEl && DUEL.introEl.style.display !== 'none');
  if (DUEL.introWas) DUEL.introEl.style.display = 'none';
  closeDialog();
  DUEL.xhair = document.getElementById('xhair'); if (DUEL.xhair) { DUEL.xhairD = DUEL.xhair.style.display; DUEL.xhair.style.display = 'none'; }   // 본편 조준점은 숨겨요
  const wrap = document.createElement('div'); wrap.id = 'duelWrap';
  wrap.style.cssText = 'position:fixed;inset:0;z-index:70;touch-action:none;user-select:none;-webkit-user-select:none;overflow:hidden;background:transparent';
  const btn = 'position:absolute;border:3px solid #fff;color:#fff;font-weight:900;border-radius:999px;box-shadow:0 4px 14px rgba(0,0,0,.35);touch-action:none';
  wrap.innerHTML = '<canvas id="duelCv" style="position:absolute;left:0;top:0"></canvas>' +
    '<div id="duelTop" style="position:absolute;left:0;right:0;top:calc(env(safe-area-inset-top,0px) + 50px);display:flex;justify-content:space-between;align-items:flex-start;gap:6px;padding:8px 10px;pointer-events:none"></div>' +
    '<button id="duelObs" style="display:none;position:absolute;left:12px;top:calc(env(safe-area-inset-top,0px) + 178px);padding:8px 12px;border-radius:999px;border:3px solid #fff;background:rgba(120,80,40,.92);color:#fff;font:900 13px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.35);touch-action:none;pointer-events:auto">🧱 장애물 추가 (0)</button>' +
    '<div id="duelObsPanel" style="display:none;position:absolute;left:10px;right:10px;top:calc(env(safe-area-inset-top,0px) + 220px);background:rgba(255,250,238,.97);border:3px solid #c9a46a;border-radius:16px;padding:10px;font:800 13px system-ui,sans-serif;color:#4a3320;pointer-events:auto;box-shadow:0 6px 20px rgba(0,0,0,.3)"></div>' +
    '<div id="duelAng" style="position:absolute;left:12px;top:30%;height:32%;width:46px;border-radius:23px;background:rgba(30,40,60,.55);border:2px solid rgba(255,255,255,.85);touch-action:none">' +
      '<div style="position:absolute;left:3px;width:36px;height:36px;border-radius:50%;background:#ffd166;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font:800 11px system-ui,sans-serif;color:#4a3320"></div>' +
      '<div style="position:absolute;top:-20px;left:-6px;right:-6px;text-align:center;color:#fff;font:800 12px system-ui,sans-serif;text-shadow:0 1px 2px #000">각도</div></div>' +
    '<div id="duelDodge" style="display:none;position:absolute;left:0;right:0;bottom:24px;justify-content:space-between;padding:0 14px;pointer-events:none">' +
      '<button id="dgL" style="' + btn + ';position:static;pointer-events:auto;padding:14px 16px;font-size:16px;background:rgba(40,120,200,.9)">◀ 왼쪽 피하기</button>' +
      '<button id="dgR" style="' + btn + ';position:static;pointer-events:auto;padding:14px 16px;font-size:16px;background:rgba(40,120,200,.9)">오른쪽 피하기 ▶</button></div>' +
    '<div id="duelStep" style="display:none;position:absolute;right:12px;bottom:150px;width:150px;height:150px;pointer-events:none">' +
      ['up','left','right','down'].map(k => '<button data-k="' + k + '" style="position:absolute;width:50px;height:50px;border-radius:50%;border:3px solid #fff;background:rgba(30,40,60,.72);color:#fff;font:900 20px system-ui,sans-serif;box-shadow:0 4px 12px rgba(0,0,0,.35);touch-action:none;pointer-events:auto;' + ({up:'left:50px;top:0',left:'left:0;top:50px',right:'right:0;top:50px',down:'left:50px;bottom:0'}[k]) + '">' + ({up:'▲',left:'◀',right:'▶',down:'▼'}[k]) + '</button>').join('') +
    '</div>' +
    '<button id="duelShield" style="' + btn + ';right:14px;bottom:84px;padding:10px 14px;font-size:14px;background:rgba(40,120,200,.85);display:none">🛡 방패</button>' +
    '<button id="duelView" style="' + btn + ';left:14px;bottom:84px;padding:10px 14px;font-size:14px;background:rgba(40,50,70,.75)">🎥 3인칭</button>' +
    '<div id="duelEnd" style="display:none;position:absolute;left:50%;top:42%;transform:translate(-50%,-50%);background:var(--paper);border:3px solid var(--line);border-radius:20px;padding:16px 20px;text-align:center;font-weight:900;font-size:18px;color:#4a3320;min-width:240px;max-width:88vw"></div>';
  document.body.appendChild(wrap);
  DUEL.wrap = wrap; DUEL.cv2 = wrap.querySelector('#duelCv'); DUEL.g2 = DUEL.cv2.getContext('2d');
  duelEnterScene(); duelBuild();
  const cv = DUEL.cv2;
  // 활시위 당기기: 누른 곳에서 아래로 끌수록 힘이 세지고, 좌우로 끌면 반대쪽으로 겨눠요 (새총처럼). 손을 떼면 던져요
  cv.addEventListener('pointerdown', e => {
    if (!duelCanAim() || DUEL.pull) return;
    DUEL.pull = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
    DUEL.yaw0 = DUEL.yaw; DUEL.hold = true; DUEL.holdT = 0; DUEL.pow = 0;
    try { cv.setPointerCapture(e.pointerId); } catch (x) { }
  });
  cv.addEventListener('pointermove', e => {
    const P = DUEL.pull; if (!P || P.id !== e.pointerId || !duelCanAim()) return;
    P.x = e.clientX; P.y = e.clientY;
    const full = Math.max(140, DUEL.H * .42);
    const np = clamp((P.y - P.y0) / full * 100, 0, 100);
    if (Math.floor(np / 10) !== Math.floor(DUEL.pow / 10) && np > DUEL.pow) vib('key');   // 당길 때 10%마다 톡톡
    DUEL.pow = np;
    DUEL.yaw = DUEL.yaw0 + (P.x - P.x0) / full * .55; duelAimClamp();
  });
  const endPull = e => { if (DUEL.pull && DUEL.pull.id === e.pointerId) duelRelease(); };
  cv.addEventListener('pointerup', endPull); cv.addEventListener('pointercancel', endPull);
  // 왼쪽 각도 막대
  const ang = wrap.querySelector('#duelAng');
  const setAng = e => { if (!duelCanAim()) return; const r = ang.getBoundingClientRect(); const f = clamp((e.clientY - r.top - 20) / Math.max(1, r.height - 40), 0, 1); DUEL.pitch = DUEL_PMAX - f * (DUEL_PMAX - DUEL_PMIN); duelAimClamp(); };
  ang.addEventListener('pointerdown', e => { e.stopPropagation(); setAng(e); try { ang.setPointerCapture(e.pointerId); } catch (x) { } ang._d = e.pointerId; });
  ang.addEventListener('pointermove', e => { if (ang._d === e.pointerId) setAng(e); });
  const angEnd = e => { if (ang._d === e.pointerId) ang._d = null; };
  ang.addEventListener('pointerup', angEnd); ang.addEventListener('pointercancel', angEnd);
  wrap.querySelector('#duelView').onclick = () => duelSetView(DUEL.view === 'fp' ? 'tp' : 'fp');
  DUEL.dodgeEl = wrap.querySelector('#duelDodge');
  wrap.querySelector('#dgL').onpointerdown = e => { e.stopPropagation(); duelDodge(-1); };
  wrap.querySelector('#dgR').onpointerdown = e => { e.stopPropagation(); duelDodge(1); };
  // 한 발짝씩 조준 버튼: 한 번 누르면 살짝 움직이고, 꾹 누르면 계속 움직여요 (폰에서도 미세 조준 가능)
  DUEL.stepEl = wrap.querySelector('#duelStep');
  const STEP = { left: [.05, 0], right: [-.05, 0], up: [0, .04], down: [0, -.04] };
  DUEL.stepEl.querySelectorAll('button').forEach(b => {
    const k = b.dataset.k; let t1 = null, t2 = null;
    const nudge = () => {
      if (!duelCanAim()) return;
      const [dy, dp] = STEP[k]; DUEL.yaw += dy; DUEL.pitch += dp; duelAimClamp(); vib('key');
    };
    const stop = () => { clearTimeout(t1); clearInterval(t2); t1 = t2 = null; };
    b.onpointerdown = e => {
      e.stopPropagation(); e.preventDefault(); nudge(); stop();
      t1 = setTimeout(() => { t2 = setInterval(nudge, 90); }, 280);
    };
    b.onpointerup = b.onpointercancel = b.onpointerleave = stop;
  });
  DUEL.shieldEl = wrap.querySelector('#duelShield'); DUEL.shieldEl.onpointerdown = e => { e.stopPropagation(); duelRaiseShield(); };
  // 키보드: ←→ 방향, ↑↓ 각도, 스페이스 꾹(힘이 차올라요) 떼면 발사, V 시점 (게임 본편 단축키와 겹치지 않게 먼저 받아요)
  const KM = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down' };
  DUEL.onKey = e => {
    if (!DUEL.open) return;
    if (e.target && e.target.closest && e.target.closest('input,textarea')) return;
    if (duelCanDodge() && (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ArrowRight' || e.code === 'KeyD')) {
      duelDodge(e.code === 'ArrowLeft' || e.code === 'KeyA' ? -1 : 1); e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if (KM[e.code]) DUEL.keys[KM[e.code]] = true;
    else if (e.code === 'Space') { if (!e.repeat) duelStartCharge(); }
    else if (e.code === 'KeyV') { if (!e.repeat) duelSetView(DUEL.view === 'fp' ? 'tp' : 'fp'); }
    else if (e.code === 'KeyQ') { if (!e.repeat) duelRaiseShield(); }
    else if (e.code === 'Escape') closeDuel();
    else return;
    e.preventDefault(); e.stopImmediatePropagation();
  };
  DUEL.onKeyUp = e => {
    if (!DUEL.open) return;
    if (KM[e.code]) DUEL.keys[KM[e.code]] = false; else if (e.code === 'Space') { if (!DUEL.pull) duelRelease(); } else return;
    e.preventDefault(); e.stopImmediatePropagation();
  };
  window.addEventListener('keydown', DUEL.onKey, true); window.addEventListener('keyup', DUEL.onKeyUp, true);
  window.addEventListener('resize', duelResize);
  DUEL.lv = 1; duelResize(); duelSetView(DUEL.view); duelTopBar(); duelReset();
  DUEL.tPrev = performance.now(); DUEL.raf = requestAnimationFrame(duelLoop);
}
function closeDuel() {
  if (!DUEL.open) return;
  if (DUEL.mode === 'net' && DUEL.peer) netSend('duel', { t: 'quit', to: DUEL.peer });
  DUEL.open = false; cancelAnimationFrame(DUEL.raf); window.removeEventListener('resize', duelResize);
  if (DUEL.onKey) { window.removeEventListener('keydown', DUEL.onKey, true); window.removeEventListener('keyup', DUEL.onKeyUp, true); }
  DUEL.hidden.forEach(o => { o.visible = true; }); DUEL.hidden = [];
  if (DUEL.grp) { scene.remove(DUEL.grp); DUEL.grp = null; }   // 캐릭터 복제는 원본과 모양 데이터를 같이 써서 버리지 않아요
  DUEL.trails = []; DUEL.fx = []; DUEL.orb = null; DUEL.projs = {}; DUEL.cloudObjs = []; DUEL.keys = {}; DUEL.pull = null;
  DUEL.mode = 'ai'; DUEL.peer = null; DUEL.pendSeed = null;
  camera.fov = DUEL.fov0 || 50; camera.updateProjectionMatrix();
  if (DUEL.sun0 && window.sun) { sun.position.copy(DUEL.sun0.p); sun.target.position.copy(DUEL.sun0.t); sun.target.updateMatrixWorld(); DUEL.sun0 = null; }
  if (DUEL.loginEl) DUEL.loginEl.style.display = '';
  if (DUEL.introWas && DUEL.introEl) DUEL.introEl.style.display = '';
  if (DUEL.xhair) { DUEL.xhair.style.display = DUEL.xhairD || ''; DUEL.xhair = null; }
  const inv = document.getElementById('duelInv'); if (inv) inv.remove();
  if (DUEL.wrap) DUEL.wrap.remove(); DUEL.wrap = null; DUEL.hold = false;
}
const _bDuel = document.getElementById('bDuel'); if (_bDuel) _bDuel.onclick = openDuel;

/* ================= 거인 진격 =================
   titan/ 폴더의 입체기동 방어 모드를 화면 위에 열어요. 기존 촛불 숨바꼭질 자리를 교체했어요.
   - 처치/웨이브 보석은 지금 하는 모험에 더해져요 (모험 전이면 다음 모험 시작 때). */
const HS = { open: false, frame: null, freeze0: false, modal0: false };
const HS_GEMS_KEY = 'farm-v5-hs-gems';
function openHideSeek(join) {
  if (HS.open) { if (join && HS.frame) HS.frame.contentWindow.postMessage({ type: 'hs-join' }, '*'); return; }
  if (DUEL.open) closeDuel();
  saveProfile();
  HS.open = true; HS.freeze0 = freeze; HS.modal0 = modalOpen; freeze = true; modalOpen = true;
  try { setTrack(null); } catch (e) {}
  const q = new URLSearchParams();
  if (NET.code && ROOM_RE.test(NET.code)) q.set('room', NET.code);
  if (join) q.set('join', '1');
  const f = document.createElement('iframe');
  f.id = 'hsFrame'; f.title = '거인 진격';
  f.src = 'titan/index.html' + (q.toString() ? '?' + q.toString() : '');
  f.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:96;background:#9fc7d8';
  document.body.appendChild(f); HS.frame = f;
}
function closeHideSeek() {
  if (!HS.open) return;
  HS.open = false;
  if (HS.frame) HS.frame.remove(); HS.frame = null;
  freeze = HS.freeze0; modalOpen = HS.modal0;
  last = performance.now();
  try { if (running) setTrack('field'); } catch (e) {}
  hsPayGems();
}
function hsPayGems() {
  let n = 0; try { n = +localStorage.getItem(HS_GEMS_KEY) || 0; } catch (e) {}
  if (!n || !G || !G.res || HS.open) return;
  G.res.gems += n; try { localStorage.removeItem(HS_GEMS_KEY); } catch (e) {}
  persistRun(); toast('🧱 거인 진격 보상: 보석 +' + n);
}
window.addEventListener('message', (e) => {
  if (!HS.frame || e.source !== HS.frame.contentWindow || !e.data || typeof e.data !== 'object') return;
  const d = e.data;
  if (d.type === 'hs-close') closeHideSeek();
  else if (d.type === 'hs-reward') {
    const n = Math.max(0, Math.min(20, d.gems | 0));
    if (n) { try { localStorage.setItem(HS_GEMS_KEY, String((+localStorage.getItem(HS_GEMS_KEY) || 0) + n)); } catch (err) {} }
  } else if (d.type === 'hs-invite') {
    if (NET.ch) netSend('hsinv', { nick: nickOf() || '친구' });
  }
});
function hsInvitePrompt(p) {
  if (HS.open) { HS.frame.contentWindow.postMessage({ type: 'hs-join' }, '*'); return; }
  const old = document.getElementById('hsInv'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'hsInv';
  d.style.cssText = 'position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:95;background:var(--paper);border:3px solid var(--line);border-radius:16px;padding:12px 14px;font-weight:900;color:#4a3320;text-align:center;box-shadow:0 6px 20px rgba(0,0,0,.3);max-width:88vw';
  d.textContent = '🧱 ' + String(p.nick || '친구').slice(0, 10) + '님이 거인 진격에 초대했어요!';
  const row = document.createElement('div'); row.style.marginTop = '8px';
  const ok = document.createElement('button'); ok.className = 'btn primary'; ok.textContent = '🧱 같이 방어';
  const no = document.createElement('button'); no.className = 'btn'; no.textContent = '다음에'; no.style.marginLeft = '6px';
  ok.onclick = () => { d.remove(); openHideSeek(true); };
  no.onclick = () => d.remove();
  row.append(ok, no); d.appendChild(row); document.body.appendChild(d);
  setTimeout(() => { if (d.isConnected) d.remove(); }, 25000);
}
['bHide', 'bLobbyHide', 'bPauseHide'].forEach((id) => {
  const b = document.getElementById(id);
  if (b) b.onclick = () => { if (id === 'bPauseHide') closePause(); openHideSeek(false); };
});
setInterval(hsPayGems, 4000);
