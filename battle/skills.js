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
      cd: 0.9, speed: 30, size: 0.9, col: 0xffb066, glow: 0xff7a2a, range: 60,
      desc: '타오르는 불덩이 — 맞으면 주위까지 번지고 벽돌이 튀어요',
    },
    {
      key: 'frost', kr: '서리 창', krShort: '서리', em: '❄️', kind: 'projectile', vis: 'frost', dmg: 22, splash: 2.4, bld: 0.9, slow: 1.8,
      cd: 1.6, speed: 34, size: 0.75, col: 0xbfeaff, glow: 0x7fd0ff, range: 60,
      desc: '고드름 창 — 맞은 자리에 얼음 가시가 솟고, 맞은 상대는 잠깐 느려져요',
    },
    {
      key: 'meteor', kr: '유성 낙하', krShort: '유성', em: '☄️', kind: 'meteor', dmg: 42, splash: 4.6, bld: 1.6,
      cd: 3.6, speed: 18, size: 1.7, col: 0xffd08a, glow: 0xff8f4a, range: 70,
      desc: '하늘에서 떨어지는 별 조각 — 건물을 통째로 부숴요',
    },
  ],
  archer: [
    {
      key: 'volley', kr: '삼연사', krShort: '연사', em: '🏹', kind: 'volley', dmg: 9, splash: 1.4, bld: 0.8, shots: 3,
      cd: 0.8, speed: 46, size: 0.3, col: 0xfff1c8, glow: 0xffd27a, range: 64,
      desc: '화살 세 발을 빠르게 — 정확하고 쿨이 짧아요',
    },
    {
      key: 'rain', kr: '화살비', krShort: '화살비', em: '🌧️', kind: 'rain', dmg: 6, splash: 4.4, bld: 0.7, ticks: 6,
      cd: 3.0, speed: 0, size: 0.3, col: 0xd8f0ff, glow: 0x9fd8ff, range: 64,
      desc: '하늘에서 화살이 쏟아져요 — 넓은 범위를 여러 번 때려요',
    },
    {
      key: 'pierce', kr: '바람 관통', krShort: '관통', em: '💨', kind: 'pierce', dmg: 24, splash: 1.8, bld: 1.3,
      cd: 2.6, speed: 60, size: 0.5, col: 0xb8ffe0, glow: 0x5fe8b0, range: 70,
      desc: '바람을 두른 화살이 일직선으로 꿰뚫어요 — 길 위의 블록을 쓸어가요',
    },
  ],
  warrior: [
    {
      key: 'wave', kr: '검기', krShort: '검기', em: '⚔️', kind: 'wave', dmg: 22, splash: 2.6, bld: 1.2,
      cd: 1.1, speed: 26, size: 1.0, col: 0xfff6d6, glow: 0xffc86a, range: 40,
      desc: '초승달 모양 검기가 앞으로 날아가 길 위를 베어요',
    },
    {
      key: 'whirl', kr: '회오리 베기', krShort: '회오리', em: '🌪️', kind: 'whirl', dmg: 18, splash: 5.2, bld: 1.0,
      cd: 2.4, speed: 0, size: 1.0, col: 0xe6f6ff, glow: 0x9ad8ff, range: 6,
      desc: '내 주위를 크게 휘감아 가까운 적과 건물을 끌어당기며 베어요',
    },
    {
      key: 'slam', kr: '대지 강타', krShort: '강타', em: '💥', kind: 'slam', dmg: 34, splash: 5.0, bld: 1.7,
      cd: 3.4, speed: 0, size: 1.4, col: 0xffd9a0, glow: 0xff9a4a, range: 16,
      desc: '뛰어올라 목표 앞에 내려찍어요 — 땅이 갈라지고 건물이 흔들려요',
    },
  ],
};

export const BLACKHOLE = {
  key: 'blackhole', kr: '블랙홀', krShort: '블랙홀', em: '🌀', kind: 'blackhole', dmg: 7, burst: 30, splash: 7.5, bld: 1.4,
  cd: 9, speed: 22, size: 1.2, col: 0xb98cff, glow: 0x7a3cff, range: 60, hold: 2.4,
  desc: '주변의 적·블록을 중심으로 빨아들였다가 한 번에 튕겨 날려요 (모든 직업 공통 궁극기)',
};

/* 🌑 사용자 아이디어 1호 — 연습장에서 먼저, 같은 정의로 1:1·모험에도 연동해요.
   공중에 검은 포털이 열리고 거대한 팔이 나와 대상을 움켜쥐고 조여요. */
export const VOID_GRIP = {
  key: 'voidgrip', kr: '공허의 움켜쥠', krShort: '움켜쥠', em: '🌑', kind: 'voidgrip',
  dmg: 46, splash: 5.5, bld: 1.8, cd: 6, speed: 0, size: 1.6, col: 0x2a1a4a, glow: 0x9b6bff, range: 64,
  desc: '공중의 검은 포털에서 거대한 팔이 나와 건물·적을 움켜쥐고 조여요 (음성: “움켜쥐어”)',
};

/* 🦊 궁극기 '콘' — 다른 차원의 거대 여우 머리가 균열에서 튀어나와 대상을 한입에 물고 조인 뒤
   폭발·붕괴시키고 다시 차원으로 사라져요. 연습장·1:1·모험 같은 정의 공유, 동시 1개 상한. */
export const KON_ULT = {
  key: 'kon', kr: '콘 — 차원 여우', krShort: '콘', em: '🦊', kind: 'konfox',
  dmg: 95, splash: 11, bld: 2.6, cd: 18, ki: 90, speed: 0, size: 2.2, col: 0xff5a4a, glow: 0xff2a3a, range: 64,
  desc: '수인 → 하늘 네온 손 → 붉은 색조·사슬 → 차원 균열에서 거대 여우가 물어버리고 폭발해요 (6키·음성 “콘”)',
};

/* 🕳️ 싱크홀 — 바닥 소용돌이 구멍이 대상을 삼켰다가 2초 뒤 하늘에서 떨어뜨려요. */
export const SINKHOLE = {
  key: 'sinkhole', kr: '싱크홀', krShort: '싱크홀', em: '🕳️', kind: 'sinkhole',
  dmg: 58, splash: 6.8, bld: 2.0, cd: 8, ki: 40, speed: 0, size: 1.8, col: 0x2a1a3a, glow: 0xb06bff, range: 64,
  desc: '바닥에 소용돌이 구멍이 뚫려 대상이 떨어졌다가 2초 뒤 하늘에서 떨어져요 (7키·음성 “싱크홀”)',
};

/* 🗡️ 베기 — 거대한 빛의 궤적 두 번이 건물을 4조각으로 갈라 무너뜨리고, 맞은 적은 멀리 날아가요. */
export const BIG_SLASH = {
  key: 'bigslash', kr: '베기', krShort: '베기', em: '🗡️', kind: 'bigslash',
  dmg: 66, splash: 8.5, bld: 2.5, cd: 7, ki: 40, speed: 0, size: 2.0, col: 0xfff6d6, glow: 0x7fe8ff, range: 64,
  desc: '거대한 베기 궤적이 건물을 4조각으로 깔끔하게 베어 버리고 적은 멀리 날아가요 (8키·음성 “베기”)',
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

/* 손가락 수 → 칸 (1~4). 5손가락은 방어막, 0(주먹)은 발동, 새끼손가락만은 시선 */
export const slotForFingers = (n) => (n >= 1 && n <= 4 ? n - 1 : -1);

/* 📚 스킬 창 20종 — 만화풍 개념을 팜게임식으로 재해석한 자체 이름·효과(원작 명칭/에셋 복제 아님).
   번호 1~20 음성·이름 음성, 장착 슬롯 8개. kind는 battle.js castBookSkill의 연출 분기. */
export const BOOK_SKILLS = [
  { n:1, key:'book1', kr:'무한 방어막', em:'♾️', kind:'shield', cd:8, dmg:0, splash:0, bld:0, col:0x9fe8ff, glow:0x4ab8ff, desc:'닿기 직전 멈추는 투명 벽 — 잠시 무적+반사' },
  { n:2, key:'book2', kr:'푸른 인력구', em:'🔵', kind:'pull', cd:6, dmg:26, splash:6, bld:1.2, col:0x6ab8ff, glow:0x2a6bff, desc:'푸른 구가 적·블록을 중심으로 끌어당겨요' },
  { n:3, key:'book3', kr:'붉은 척력구', em:'🔴', kind:'push', cd:6, dmg:30, splash:6.5, bld:1.4, col:0xff8a7a, glow:0xff3a2a, desc:'붉은 구가 폭발하며 전부 밀어내요' },
  { n:4, key:'book4', kr:'보라 허식구', em:'🟣', kind:'voidball', cd:12, dmg:70, splash:8, bld:2.4, col:0xc89bff, glow:0x7a2aff, desc:'인력과 척력이 섞인 보라 구가 길을 지워요' },
  { n:5, key:'book5', kr:'검은 섬광', em:'⚡', kind:'flash', cd:5, dmg:44, splash:3, bld:1.5, col:0x2a2a3a, glow:0xff2a4a, desc:'공간이 일그러지는 검붉은 타격 한 방' },
  { n:6, key:'book6', kr:'그림자 소환', em:'🐺', kind:'summon', cd:10, dmg:18, splash:4, bld:1.0, col:0x8a7aff, glow:0x4a3aff, desc:'그림자 개·새·뱀이 차례로 덮쳐요' },
  { n:7, key:'book7', kr:'그림자 이동', em:'🌑', kind:'shadowstep', cd:6, dmg:22, splash:3.5, bld:0.8, col:0x6a5aff, glow:0x2a1a8a, desc:'그림자로 스며들어 목표 뒤에서 베어요' },
  { n:8, key:'book8', kr:'피의 칼날', em:'🩸', kind:'bloodblade', cd:4, dmg:34, splash:2.5, bld:1.3, col:0xff6a7a, glow:0xc81a2a, desc:'압축된 붉은 칼날이 일직선으로 꿰뚫어요' },
  { n:9, key:'book9', kr:'피의 소용돌이', em:'🌪️', kind:'bloodvortex', cd:8, dmg:36, splash:6, bld:1.4, col:0xff8a9a, glow:0xa81a3a, desc:'붉은 소용돌이가 주위를 갈아내요' },
  { n:10, key:'book10', kr:'저주 못 박기', em:'📌', kind:'nail', cd:7, dmg:40, splash:3, bld:1.6, col:0xd8c89a, glow:0x8a6a2a, desc:'거대한 못이 박히며 대상을 고정해요' },
  { n:11, key:'book11', kr:'공간 베기', em:'✂️', kind:'spaceslash', cd:7, dmg:52, splash:7, bld:2.2, col:0xe8f6ff, glow:0x6ad8ff, desc:'공간 자체를 얇게 베어 건물이 갈라져요' },
  { n:12, key:'book12', kr:'영역 전개', em:'🔮', kind:'domain', cd:16, dmg:20, splash:10, bld:1.6, col:0xb89bff, glow:0x5a2aff, desc:'검은 돔이 펼쳐져 안에서 계속 맞아요' },
  { n:13, key:'book13', kr:'정지 영역', em:'🧠', kind:'stasis', cd:14, dmg:16, splash:9, bld:0.6, col:0xfff2c8, glow:0xffc86a, desc:'정보가 쏟아져 적이 멈춰 서요' },
  { n:14, key:'book14', kr:'참격 영역', em:'🗡️', kind:'slashdomain', cd:16, dmg:24, splash:10, bld:2.0, col:0xffd8d8, glow:0xff4a4a, desc:'돔 안에서 보이지 않는 참격이 쏟아져요' },
  { n:15, key:'book15', kr:'얼음 결정', em:'🧊', kind:'ice', cd:6, dmg:36, splash:5, bld:1.2, col:0xcdf2ff, glow:0x6ac8ff, desc:'거대한 얼음 결정이 솟아 얼려요' },
  { n:16, key:'book16', kr:'화염 화살', em:'🏹', kind:'firearrow', cd:6, dmg:48, splash:5.5, bld:1.8, col:0xffc86a, glow:0xff6a1a, desc:'불꽃을 압축한 화살이 폭발해요' },
  { n:17, key:'book17', kr:'번개 창', em:'🔱', kind:'lightning', cd:6, dmg:46, splash:4, bld:1.5, col:0xfff6a8, glow:0xffd81a, desc:'하늘에서 번개 창이 내리꽂혀요' },
  { n:18, key:'book18', kr:'중력 압축', em:'🪨', kind:'gravity', cd:9, dmg:50, splash:7, bld:2.2, col:0xc8b89a, glow:0x6a5a3a, desc:'중력이 짓눌러 건물이 주저앉아요' },
  { n:19, key:'book19', kr:'반중력 도약', em:'🕊️', kind:'antigrav', cd:6, dmg:20, splash:4, bld:0.8, col:0xd8ffe8, glow:0x5ae8a8, desc:'중력을 거슬러 뛰어올라 내려찍어요' },
  { n:20, key:'book20', kr:'반전 회복', em:'💚', kind:'heal', cd:12, dmg:0, splash:0, bld:0, col:0xa8ffc8, glow:0x2ae86a, desc:'상처를 되돌리듯 체력을 회복해요' },
];
export const BOOK_BY_KEY = Object.fromEntries(BOOK_SKILLS.map((s) => [s.key, s]));
