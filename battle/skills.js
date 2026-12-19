/* ⚔️ 1:1 마법 배틀 — 3직업 × 3스킬 + 공통 궁극기(블랙홀)
   ────────────────────────────────────────────────────────────────────────
   이 파일은 '무엇을 쓸 수 있는가'만 담아요. 그리는 일은 vfx.js, 피해·블록 파괴는 battle.js가 맡아요.
   · 1~3번 칸 = 직업 스킬, 4번 칸 = 🌀 블랙홀(모든 직업 공통 궁극기)
   · kind:
       projectile  날아가는 탄(화염구·서리 창)    bolt     하늘에서 내리꽂는 번개(예비)
       meteor      떨어지는 유성                   volley   여러 발 연사(궁수)
       rain        목표 지점에 쏟아지는 화살비      pierce   일직선으로 꿰뚫는 바람 화살
       wave        앞으로 날아가는 초승달 검기      whirl    내 주위를 휘감는 회오리 베기
       slam        뛰어올라 내려찍는 대지 강타      blackhole 빨아들였다가 튕겨 내는 블랙홀
   · dmg: 기본 피해 · splash: 범위(m) · cd: 쿨타임(초) · speed: 탄 속도(m/s) · bld: 건물 피해 배율
   오른손 1~4 → 칸 0~3, 왼손 5손가락 → 방어막, 새끼손가락만 → 시선 돌리기. 화면 버튼도 같은 함수를 불러요. */

export const CLASS_SKILLS = {
  mage: [
    {
      key: 'fire', kr: '화염구', krShort: '화염', em: '🔥', kind: 'projectile', vis: 'fire', dmg: 20, splash: 2.8, bld: 1,
      cd: 3, speed: 30, size: 0.9, col: 0xff2a1a, glow: 0xd81a08, range: 60,
      desc: '타오르는 불덩이 — 꾹 눌러 차징하면 거대해져 주위까지 번지고 벽돌이 튀어요',
    },
    {
      key: 'frost', kr: '서리 창', krShort: '서리', em: '❄️', kind: 'projectile', vis: 'frost', dmg: 22, splash: 2.4, bld: 0.9, slow: 1.8,
      cd: 3.5, speed: 34, size: 0.75, col: 0xbfeaff, glow: 0x7fd0ff, range: 60,
      desc: '고드름 창 — 꾹 눌러 차징하면 결정이 커져 얼음 가시가 솟고, 맞은 상대는 느려져요',
    },
    {
      key: 'meteor', kr: '유성 낙하', krShort: '유성', em: '☄️', kind: 'meteor', dmg: 42, splash: 4.6, bld: 1.6,
      cd: 4, speed: 18, size: 1.7, col: 0xff2a14, glow: 0xd81a08, range: 70,
      desc: '하늘에서 떨어지는 별 조각 — 건물을 통째로 부숴요',
    },
  ],
  archer: [
    {
      key: 'volley', kr: '삼연사', krShort: '연사', em: '🏹', kind: 'volley', dmg: 9, splash: 1.4, bld: 0.8, shots: 3,
      cd: 3, speed: 46, size: 0.3, col: 0xff8a3a, glow: 0xe86a1a, range: 64,
      desc: '화살 세 발을 빠르게 — 정확하고 쿨이 짧아요',
    },
    {
      key: 'rain', kr: '화살비', krShort: '화살비', em: '🌧️', kind: 'rain', dmg: 6, splash: 4.4, bld: 0.7, ticks: 6,
      cd: 3.5, speed: 0, size: 0.3, col: 0xd8f0ff, glow: 0x9fd8ff, range: 64,
      desc: '하늘에서 화살이 쏟아져요 — 넓은 범위를 여러 번 때려요',
    },
    {
      key: 'pierce', kr: '바람 관통', krShort: '관통', em: '💨', kind: 'pierce', dmg: 24, splash: 1.8, bld: 1.3,
      cd: 3.5, speed: 60, size: 0.5, col: 0xb8ffe0, glow: 0x5fe8b0, range: 70,
      desc: '바람을 두른 화살이 일직선으로 꿰뚫어요 — 길 위의 블록을 쓸어가요',
    },
  ],
  warrior: [
    {
      key: 'wave', kr: '검기', krShort: '검기', em: '⚔️', kind: 'wave', dmg: 22, splash: 2.6, bld: 1.2,
      cd: 3, speed: 26, size: 1.0, col: 0xff7a2a, glow: 0xe85a1a, range: 40,
      desc: '초승달 모양 검기가 앞으로 날아가 길 위를 베어요',
    },
    {
      key: 'whirl', kr: '회오리 베기', krShort: '회오리', em: '🌪️', kind: 'whirl', dmg: 18, splash: 5.2, bld: 1.0,
      cd: 3.5, speed: 0, size: 1.0, col: 0xe6f6ff, glow: 0x9ad8ff, range: 6,
      desc: '내 주위를 크게 휘감아 가까운 적과 건물을 끌어당기며 베어요',
    },
    {
      key: 'slam', kr: '대지 강타', krShort: '강타', em: '💥', kind: 'slam', dmg: 34, splash: 5.0, bld: 1.7,
      cd: 4, speed: 0, size: 1.4, col: 0xff6a2a, glow: 0xe84a1a, range: 16,
      desc: '뛰어올라 목표 앞에 내려찍어요 — 땅이 갈라지고 건물이 흔들려요',
    },
  ],
};

export const BLACKHOLE = {
  key: 'blackhole', kr: '블랙홀', krShort: '블랙홀', em: '🌀', kind: 'blackhole', dmg: 7, burst: 30, splash: 7.5, bld: 1.4,
  cd: 6, speed: 22, size: 1.2, col: 0xb98cff, glow: 0x7a3cff, range: 60, hold: 2.4,
  desc: '주변의 적·블록을 중심으로 빨아들였다가 한 번에 튕겨 날려요 (모든 직업 공통 궁극기)',
};

/* 🌑 사용자 아이디어 1호 — 연습장에서 먼저, 같은 정의로 1:1·모험에도 연동해요.
   공중에 검은 포털이 열리고 거대한 팔이 나와 대상을 움켜쥐고 조여요. */
export const VOID_GRIP = {
  key: 'voidgrip', kr: '공허의 움켜쥠', krShort: '움켜쥠', em: '🌑', kind: 'voidgrip',
  dmg: 46, splash: 5.5, bld: 1.8, cd: 5, ki: 18, speed: 0, size: 1.6, col: 0x2a1a4a, glow: 0x9b6bff, range: 64,
  desc: '공중의 검은 포털에서 거대한 팔이 나와 건물·적을 움켜쥐고 조여요 (음성: “움켜쥐어”)',
};

/* 🦊 궁극기 '콘' — 다른 차원의 거대 여우 머리가 균열에서 튀어나와 대상을 한입에 물고 조인 뒤
   폭발·붕괴시키고 다시 차원으로 사라져요. 연습장·1:1·모험 같은 정의 공유, 동시 1개 상한. */
export const KON_ULT = {
  key: 'kon', kr: '콘 — 차원 여우', krShort: '콘', em: '🦊', kind: 'konfox',
  dmg: 95, splash: 11, bld: 2.6, cd: 12, ki: 35, speed: 0, size: 2.2, col: 0xff5a4a, glow: 0xff2a3a, range: 64,
  desc: '수인 → 하늘 네온 손 → 붉은 색조·사슬 → 차원 균열에서 거대 여우가 물어버리고 폭발해요 (6키·음성 “콘”)',
};

/* 🕳️ 싱크홀 — 바닥 소용돌이 구멍이 대상을 삼켰다가 2초 뒤 하늘에서 떨어뜨려요. */
export const SINKHOLE = {
  key: 'sinkhole', kr: '싱크홀', krShort: '싱크홀', em: '🕳️', kind: 'sinkhole',
  dmg: 58, splash: 6.8, bld: 2.0, cd: 6, ki: 20, speed: 0, size: 1.8, col: 0x2a1a3a, glow: 0xb06bff, range: 64,
  desc: '바닥·하늘 균열 포털 쌍이 열려 대상이 3회 낙하 루프를 돌며 회차마다 더 아프게 떨어져요 (7키·음성 “싱크홀”)',
};

/* 🗡️ 베기 — 거대한 빛의 궤적 두 번이 건물을 4조각으로 갈라 무너뜨리고, 맞은 적은 멀리 날아가요. */
export const BIG_SLASH = {
  key: 'bigslash', kr: '베기', krShort: '베기', em: '🗡️', kind: 'bigslash',
  dmg: 66, splash: 8.5, bld: 2.5, cd: 5, ki: 20, speed: 0, size: 2.0, col: 0x19d7ff, glow: 0x7a3cff, range: 64,
  desc: '참격이 은하 균열로 열려 건물을 4조각으로 가르고 적은 멀리 날아가요 (8키·음성 “베기”)',
};

export const SHIELD = {
  key: 'ward', kr: '결계', em: '🛡️', cd: 1.2, reduce: 0.78, reflect: 0.22,
  desc: '손바닥/손등을 보이면 결계가 펴져요 — 닿기 직전에 펴면 반사!',
};

export const CLASS_LABEL = { mage: '마법사', archer: '궁수', warrior: '전사' };
export const CLASS_EM = { mage: '🧙', archer: '🏹', warrior: '⚔️' };

/** 직업의 4칸: 직업 스킬 3 + 블랙홀 */
export function skillsFor(cls) {
  return [...(CLASS_SKILLS[cls] || CLASS_SKILLS.mage), BLACKHOLE];
}

/* 예전 이름(1판)과의 호환 — 다른 파일이 SKILLS를 읽어도 깨지지 않게 */
export const SKILLS = skillsFor('mage');
export const SKILL_BY_KEY = Object.fromEntries(
  [...CLASS_SKILLS.mage, ...CLASS_SKILLS.archer, ...CLASS_SKILLS.warrior, BLACKHOLE, VOID_GRIP, KON_ULT, SINKHOLE, BIG_SLASH].map((s) => [s.key, s]),
);
export const SLOT_NUM = [1, 2, 3, 4];

/* 손가락 수 → 칸 (1·3·4·5만 스킬, 2=✌️ 브이 비행, 0=주먹 차징, 새끼손가락만은 시선) */
export const slotForFingers = (n) => (n >= 1 && n <= 4 ? n - 1 : -1);

/* 🏢 9번 아파트 낙하 — 하늘에서 거대한 아파트가 떨어져 부숴져요 */
export const APT_DROP = {
  key: 'aptdrop', kr: '아파트 낙하', krShort: '아파트', em: '🏢', kind: 'aptdrop',
  dmg: 88, splash: 10.5, bld: 3.0, cd: 8, ki: 25, speed: 0, size: 2.4, col: 0xff6a2a, glow: 0xe84a1a, range: 64,
  desc: '하늘에서 거대한 아파트가 떨어져 통째로 부숴져요 (9번)',
};
/* 🌊 10번 차원 파도 — 차원에서 파도를 불러내 물 회오리로 날려버려요 */
export const TIDAL = {
  key: 'tidal', kr: '차원 파도', krShort: '파도', em: '🌊', kind: 'tidal',
  dmg: 74, splash: 11, bld: 2.4, cd: 8, ki: 25, speed: 0, size: 2.4, col: 0x9fe8ff, glow: 0x1a9fff, range: 64,
  desc: '차원 균열에서 거대한 파도가 쏟아져 물 회오리로 날려버려요 (10번)',
};
/* 💀 영역전개 — 조건부 최종필살기(번호 없음). 기 칸 4개 다(기 100, 4칸 다) 모으면 버튼이 뜨고,
   버튼 클릭 또는 '영역전개' 음성으로 발동. 하늘이 조각나고 거대 해골이 이빨로 물어 으깨요. */
export const DOMAIN_ULT = {
  key: 'domain', kr: '영역전개', krShort: '영역전개', em: '💀', kind: 'domainult',
  dmg: 165, splash: 14, bld: 4.2, cd: 30, ki: 100, speed: 0, size: 3.2, col: 0xf2ead8, glow: 0xff2a4a, range: 70,
  desc: '기 칸 4개 다에서만 — 하늘이 조각나고 거대 해골이 이빨로 물어 으깨는 최종필살기',
};

/* ⚖️ 밸런스 표 (v55: 기는 천천히 닳고, 같은 스킬은 쿨타임으로 막아요)
   결계 기10·쿨8s / 1~3번 기본 기5·8·12·쿨3~4s / 블랙홀 기20·쿨6s
   5~13번 큰 스킬 기18~35·쿨5~12s / 18번 기12·쿨4s / 영역전개 기100·쿨30s·게임당2회
   기 시작75, 자연회복 초당7, 기 모으기 초당42 — 계속 모으지 않아도 원거리 교환이 이어져요.
   풀충전(기100)에서는 비싼 스킬도 종류를 바꿔 연속 3번 쓸 수 있어요. */
/* 🔟 핵심 스킬 14종 — 음성 명령 중심(결계·1~13번). 이름으로도 불러요.
   Small Magic 연출 원리(모으기·던지기·소용돌이·베기 궤적·창 던지기)를 팟 게임식으로 재해석. */
export const RUNE_BEAM = {
  key: 'runebeam', kr: '에너지파', krShort: '에너지파', em: '🌟', kind: 'energywave',
  dmg: 70, splash: 7.5, bld: 2.1, cd: 7, ki: 20, speed: 0, size: 2.0, col: 0xff7a1a, glow: 0xff5a0a, range: 64,
  desc: '하늘 룬 원이 열리고 에너지 빔이 내리꽂혀요 (11번)',
};
export const FIRE_WAVE = {
  key: 'firewave', kr: '화염 파도', krShort: '화염 파도', em: '🔥', kind: 'firewave',
  dmg: 68, splash: 10, bld: 2.2, cd: 7, ki: 20, speed: 0, size: 2.2, col: 0xff2a1a, glow: 0xd81a08, range: 64,
  desc: '화염 물결이 쓸고 지나가며 건물을 불태워요 (12번)',
};
export const TERRA = {
  key: 'terra', kr: '지형 가르기', krShort: '지형 가르기', em: '🌍', kind: 'terra',
  dmg: 76, splash: 10.5, bld: 2.3, cd: 8, ki: 25, speed: 0, size: 2.2, col: 0xb44dff, glow: 0x6a1fd8, range: 64,
  desc: '땅이 여러 겹으로 갈라져 무너지고, 끝나면 복구돼요 (13번)',
};
export const BARRIER = {
  key: 'barrier', kr: '결계', krShort: '결계', em: '🛡️', kind: 'barrier',
  dmg: 0, splash: 0, bld: 0, cd: 8, ki: 10, dur: 3.5, speed: 0, size: 1.6, col: 0x9fe4ff, glow: 0x57b6ff, range: 0,
  desc: '3.5초 동안 방어막이 모든 데미지를 막아요 (음성 “결계”)',
};
export const TEN_SKILLS = [
  { n:0, key:'barrier', kr:'결계', call:'결계', em:'🛡️', cd:8, desc:'3.5초 동안 모든 데미지를 막는 방어막 — 음성은 “결계”' },
  { n:1, key:'fire', kr:'불꽃', em:'🔥', cd:3, desc:'꾹 눌러 차징해 던지는 화염구 — 풀차징은 거대한 폭발' },
  { n:2, key:'frost', kr:'얼음', em:'❄️', cd:3.5, desc:'꾹 눌러 차징하는 서리 창 — 결정 폭발·동결·둔화' },
  { n:3, key:'meteor', kr:'운석', em:'☄️', cd:4, desc:'하늘에서 떨어지는 별 조각 — 건물 붕괴' },
  { n:4, key:'blackhole', kr:'블랙홀', em:'🌀', cd:6, desc:'빨아들였다가 한 번에 튕겨 날려요' },
  { n:5, key:'voidgrip', kr:'움켜쥠', em:'🌑', cd:5, desc:'차원 포털에서 거대한 팔이 나와 움켜쥐어요' },
  { n:6, key:'kon', kr:'콘', em:'🦊', cd:12, desc:'다른 차원의 거대 여우가 물어버려요' },
  { n:7, key:'sinkhole', kr:'싱크홀', em:'🕳️', cd:6, desc:'바닥·하늘 포털로 3회 낙하 루프' },
  { n:8, key:'bigslash', kr:'베기', em:'🗡️', cd:5, desc:'건물을 4조각으로 베고 적은 멀리 날아가요' },
  { n:9, key:'aptdrop', kr:'아파트 낙하', em:'🏢', cd:8, desc:'하늘에서 거대한 아파트가 떨어져 부숴져요' },
  { n:10, key:'tidal', kr:'차원 파도', em:'🌊', cd:8, desc:'차원 파도가 물 회오리로 날려버려요' },
  { n:11, key:'runebeam', kr:'에너지파', em:'🌟', cd:7, desc:'양손을 모아 차징한 뒤 굵은 에너지 빔을 쏴요 — 반동이 크고 빔끼리 부딪히면 상쇄돼요' },
  { n:12, key:'firewave', kr:'화염 파도', em:'🔥', cd:7, desc:'화염 물결이 쓸고 지나가요' },
  { n:13, key:'terra', kr:'지형 가르기', em:'🌍', cd:8, desc:'땅이 여러 겹으로 갈라져 무너져요' },
  { n:18, key:'shadow', kr:'그림자 이동', em:'🌑', cd:4, desc:'스토리 1장 보스 보상 — 그림자로 녹아 적 뒤에 나타나 베어요' },
];
export const TEN_BY_KEY = Object.fromEntries(TEN_SKILLS.map((s) => [s.key, s]));
/* 🛡️ 결계는 번호로 부르지 않아요 — 영역전개의 첫 음절 '영'과 0번 혼동을 없애기 위해 표시·호칭은 '결계'. */
export const skillCallLabel = (sk) => (!sk ? '' : sk.key === 'barrier' ? '결계' : `${sk.n}번`);
export const skillNameLabel = (sk) => (!sk ? '' : sk.key === 'barrier' ? '결계' : `${sk.n}번 ${sk.kr}`);

export const SHADOW = { key:'shadow', kr:'그림자 이동', krShort:'그림자', em:'🌑', kind:'shadow', dmg:54, splash:4.2, bld:1.2, cd:4, ki:12, speed:0, size:1.8, col:0x1a1030, glow:0x8a5cff, range:64, desc:'그림자로 녹아 적 뒤에 나타나 먹선 잔상과 함께 베어요 (18번 · 스토리 1장 해금)' };
export const STORY_LOCKED = { shadow:18, mirror:15, chain:17, timestop:14 };
export function storyUnlocked(key){ if(!(key in STORY_LOCKED)) return true; try{ return (JSON.parse(localStorage.getItem('pot-story-v1')||'{}').unlocked||[]).includes(key); }catch(e){ return false; } }
Object.assign(SKILL_BY_KEY, { shadow: SHADOW, barrier: BARRIER, aptdrop: APT_DROP, tidal: TIDAL, runebeam: RUNE_BEAM, firewave: FIRE_WAVE, terra: TERRA, domain: DOMAIN_ULT });

/* 🔥❄️ 차징 공통 규칙 (1번 불꽃·2번 얼음) — 모든 모드가 같은 배율표를 써요.
   짧게 탭하면 기존 빠른 약공격(level 0), 길게 누를수록 구체·위력·범위가 부드럽게 커져요.
   기 소모는 기존과 같아요(차징은 시간·빈틈이 대가라 풀기 3연속 체계를 깨지 않아요). */
export const CHARGE = { maxTime: 1.2, tapTime: 0.2, keys: ['fire', 'frost'] };
export function chargeScale(level) {
  const lv = Math.max(0, Math.min(1, +level || 0));
  const e = lv * lv * (3 - 2 * lv);            // smoothstep — 단계가 튀지 않게
  return {
    level: lv, stage: lv >= 0.999 ? 3 : lv >= 0.62 ? 2 : lv >= 0.25 ? 1 : 0,
    size: 1 + 0.95 * e,                         // 구체 크기 최대 약 2배 (화면을 다 가리지 않게)
    speed: 1 + 0.35 * e,
    splash: 1 + 0.9 * e,                        // 폭발/동결 반경 최대 1.9배
    dmg: 1 + 1.1 * e,                           // 피해 최대 2.1배 (power 배율과 별도, 과하지 않게)
    bld: 1 + 1.2 * e,                           // 건물 파괴 최대 2.2배
    knock: 1 + 0.8 * e,
  };
}
export const isChargeKey = (key) => key === 'fire' || key === 'frost';
