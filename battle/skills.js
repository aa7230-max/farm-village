/* ⚔️ 1:1 마법 배틀 — 스킬 목록 (소드 월드의 스킬 도서를 배틀용으로 옮긴 표)
   ────────────────────────────────────────────────────────────────────────
   이 파일은 '무엇을 쓸 수 있는가'만 담아요. 그리는 일은 vfx.js, 피해는 battle.js가 맡아요.
   · kind: projectile(날아가는 탄) / bolt(하늘에서 내리꽂는 번개) / nova(발밑 폭발) / ward(방어막)
   · dmg: 기본 피해 · splash: 착탄 반경(m) · cd: 쿨타임(초) · speed: 탄 속도(m/s)
   · col: 마법진·광선 색 · em: 화면 버튼 그림
   오른손 1~4번 → 칸 0~3, 왼손 5손가락 → 방어막. 화면 버튼도 같은 함수를 불러요. */

export const SKILLS = [
  {
    key: 'fire', kr: '화염구', krShort: '화염', em: '🔥', kind: 'projectile', dmg: 26, splash: 2.6,
    cd: 0.9, speed: 26, size: 0.85, col: 0xffb066, glow: 0xff7a2a,
    desc: '손끝에서 타오르는 불덩이 — 맞으면 주위까지 불이 번져요',
  },
  {
    key: 'frost', kr: '서리 창', krShort: '서리', em: '❄️', kind: 'projectile', dmg: 21, splash: 1.7,
    cd: 0.75, speed: 32, size: 0.7, col: 0xa8e8ff, glow: 0x5fc8ff,
    desc: '얼어붙는 창 한 자루 — 빠르고 정확해요',
  },
  {
    key: 'thunder', kr: '낙뢰', krShort: '낙뢰', em: '⚡', kind: 'bolt', dmg: 34, splash: 2.2,
    cd: 2.2, speed: 0, size: 1.0, col: 0xe8f4ff, glow: 0x8fd0ff,
    desc: '하늘에서 곧장 내리꽂는 번개 — 조준한 곳에 바로 떨어져요',
  },
  {
    key: 'meteor', kr: '유성 낙하', krShort: '유성', em: '☄️', kind: 'meteor', dmg: 48, splash: 4.2,
    cd: 3.4, speed: 18, size: 1.5, col: 0xffd08a, glow: 0xff8f4a,
    desc: '하늘에서 떨어지는 별 조각 — 건물을 부수는 큰 기술',
  },
];

export const SHIELD = {
  key: 'ward', kr: '결계', em: '🛡️', cd: 1.2, reduce: 0.78, reflect: 0.22,
  desc: '손바닥/손등을 보이면 결계가 펴져요 — 닿기 직전에 펴면 반사!',
};

/* AI 봇이 쓰는 기술 — 플레이어와 같은 효과를 조금 약하게 써요 */
export const BOT_SKILLS = ['fire', 'frost', 'thunder'];

export const SKILL_BY_KEY = Object.fromEntries(SKILLS.map((s) => [s.key, s]));
export const SLOT_NUM = [1, 2, 3, 4];

/* 손가락 수 → 칸 (1~4). 5손가락은 방어막, 0(주먹)은 발동 */
export const slotForFingers = (n) => (n >= 1 && n <= 4 ? n - 1 : -1);
