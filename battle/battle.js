/* ⚔️ 팜월드 1:1 마법 배틀 — 배틀 본체 (v2: 소드 월드 수준 확장)
   ────────────────────────────────────────────────────────────────────────
   · 시작 화면의 '⚔️ 1:1 마법 배틀' 버튼(또는 index.html?battle=1&cls=mage|archer|warrior)으로 들어와요.
   · 직업 3종(마법사·궁수·전사) × 스킬 3개 + 공용 블랙홀(4번 슬롯).
   · 화면 버튼·키보드·손 제스처가 모두 같은 cast()를 불러요. 손 결과는 의도 큐로 쌓였다가
     매 프레임 시작에 처리돼서, 손 인식이 느려도 이동(조이스틱·키)은 절대 멈추지 않아요.
   · 이동은 실제 경과 시간으로 서브스텝 처리 → 손 추적 부하와 분리된 독립 루프. */

import { skillsFor, chargeScale, isChargeKey, SHIELD, CLASS_LABEL, CLASS_EM, VOID_GRIP, KON_ULT, SINKHOLE, BIG_SLASH, APT_DROP, TIDAL, DOMAIN_ULT, BARRIER, TEN_SKILLS, TEN_BY_KEY, SKILL_BY_KEY, SHADOW, storyUnlocked, skillCallLabel, skillNameLabel } from './skills.js?v=2026.12.19.88';
import { createVoice } from './voice.js?v=2026.12.19.88';
import { createVfx } from './vfx.js?v=2026.12.19.88';
import { buildArena, WALK_RX, WALK_RZ, FIELD_Z } from './arena.js?v=2026.12.19.88';
import { createHands } from './gesture.js?v=2026.12.19.88';
import { Sfx } from './audio.js?v=2026.12.19.88';
import { createCompass } from './radar.js?v=2026.12.19.88';
import { createAtmos } from './atmos.js?v=2026.12.19.88';
import { createWeaveHands } from './weave.js?v=2026.12.19.88';
import { createNoTouch } from './notouch.js?v=2026.12.19.88';
import { createLineHero, charStyle } from './linechar.js?v=2026.12.19.88';
import { createLineFoe } from './linefoe.js?v=2026.12.19.88';
import { record as polishRecord, setPolishToast, shakeScale, pop as polishPop } from './polish.js?v=2026.12.19.88';   // ✏️ 라인 적(귀 없는 오리지널 상대)
import { impactFrame, speedLinesFx, startImpact } from './impact.js?v=2026.12.19.88';   // ⚡ 임팩트 프레임·속도선 전 모드 공통
import { createSky, SKY_MAX } from './sky.js?v=2026.12.19.88';   // 🪐 광활 하늘·행성·지면 곡률
import { createDemon, isDemonStage, DEMON_STAGES } from './demon.js?v=2026.12.19.88';   // 🕳️ 검정 구멍 마왕 실루엣

const THREE = window.THREE;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
const el = (id) => document.getElementById(id);
/* 🖐️ 왼쪽 미니 손 기술 가이드 — battle/gesture.js 가 실제로 판정하는 손동작 그대로, 손 이모지 + 한 줄 설명 */
const GEST_GUIDE = [
  ['🤙', '새끼 = 시선전환 · 하얀 점에 상대 들어오면 빨강·명중률↑'],
  ['🖐️', '손가락 1·3·4·5 = 아래 지정 스킬 장전'],
  ['✌️', '브이 유지 = 하늘날기'],
  ['✊', '주먹 차징 · 앞으로 밀면 멀리 · 뒤로 당기면 가까이 · 펴면 발동'],
  ['🤟', '대시 (또는 음성 “대시”)'],
  ['🎙️', '결계·슬로우·번호 스킬은 음성'],
  ['📏', '손날(|) = 하강'],
  ['👌', '맞대면 기 모으기'],
  ['🙌', '왼손 주먹=이동 · 펴면 정지'],
  ['🔺', '양손 삼각형=영역전개 · ⭕ 원=결계'],
  ['✖️', 'X=베기 · 🙏 합장=기 · 👐 벌리기=파도'],
];
const GG_KEY = 'mb-gg-fold-v2';   // 가이드를 접어 뒀는지 기억(기본 = 접힘, 시야 확보)
const GG_HIDE = 'mb-gg-hidden';   // ✕로 가렸는지 (기본 = 보임)
const GG_OP = 'mb-gg-op-v2';      // 가이드 투명도 (기본 0.55 = 반투명)
const GG_POS = 'mb-gg-pos';       // 끌어다 놓은 자리 {l, t}
const GG_OP_DEF = 0.55;           // 게임을 가리지 않는 기본 투명도
/* 🖐️ 손가락 1~5개 지정 스킬 (10종 중 선택·저장) — 손 기술 접기 안에서 바꿔요 */
const FINGER_KEY = 'mb-finger-skills-v1';
const FINGER_DEF = ['fire', 'frost', 'meteor', 'blackhole', 'voidgrip'];
function fingerSkills() {
  try {
    const a = JSON.parse(localStorage.getItem(FINGER_KEY) || 'null');
    if (Array.isArray(a) && a.length === 5 && a.every((k) => TEN_BY_KEY[k])) return a;
  } catch (e) { }
  return [...FINGER_DEF];
}
function setFingerSkill(i, key) {
  if (!TEN_BY_KEY[key] || i < 0 || i > 4) return;
  const a = fingerSkills(); a[i] = key;
  try { localStorage.setItem(FINGER_KEY, JSON.stringify(a)); } catch (e) { }
  paintFingerSet();
}
function paintFingerSet() {
  const box = el('mb-finger-set'); if (!box) return;
  const map = fingerSkills();
  box.innerHTML = '<b>🖐️ 손가락 지정 스킬</b>' + map.map((k, i) => i === 1 ? '<label><span>손가락 2개 ✌️</span><span>하늘날기</span></label>' :
    `<label><span>손가락 ${i + 1}개</span><select data-finger="${i}" aria-label="손가락 ${i + 1}개 스킬">${TEN_SKILLS.map((sk) => `<option value="${sk.key}"${sk.key === k ? ' selected' : ''}>${skillNameLabel(sk)} ${sk.em}</option>`).join('')}</select></label>`).join('') +
    '<small>손가락 1·3·4·5개 펴면 장전 · ✌️ 브이는 하늘날기 · ✊ 쥐면 차징 · 펴면 발동</small>';
  box.querySelectorAll('select[data-finger]').forEach((sel) => {
    sel.addEventListener('pointerdown', (e) => e.stopPropagation());
    sel.addEventListener('change', () => { setFingerSkill(+sel.dataset.finger, sel.value); const sk = TEN_BY_KEY[sel.value]; toast(`🖐️ 손가락 ${+sel.dataset.finger + 1}개 = ${skillNameLabel(sk)} ${sk.em}`, 1300); buzz(HAPTIC.tap); });
  });
}

/* 🖐️ 왼손·오른손 모드 — 조이스틱을 어느 손 엄지로 잡는지에 맞춰 조작부를 좌우로 뒤집어요(수평 미러).
   기본은 오른손 모드(조이스틱 왼쪽 · 스킬·액션 오른쪽). 고른 것은 이 기기에 저장돼 다음에도 그대로예요. */
const HAND_KEY = 'mb-hand';
export function getHandMode() {
  let m = '';
  try { m = localStorage.getItem(HAND_KEY) || ''; } catch (e) { }
  if (m !== 'left' && m !== 'right') {
    const q = new URLSearchParams(location.search).get('hand');
    m = q === 'left' ? 'left' : 'right';
  }
  return m;
}
export function setHandMode(mode, opts = {}) {
  const m = mode === 'left' ? 'left' : 'right';
  try { localStorage.setItem(HAND_KEY, m); } catch (e) { }
  applyHandMode(m, opts);
  return m;
}
function applyHandMode(mode, opts = {}) {
  const m = mode === 'left' ? 'left' : 'right';
  B.handMode = m;
  const root = el('mb');
  if (root) { root.classList.toggle('left', m === 'left'); root.dataset.hand = m; }
  const btn = el('mb-hand');
  if (btn) {
    btn.textContent = m === 'left' ? '🫲 왼손 모드' : '🖐️ 오른손 모드';
    btn.classList.toggle('on', m === 'left');
    btn.setAttribute('aria-pressed', m === 'left' ? 'true' : 'false');
    btn.title = m === 'left'
      ? '왼손 모드 — 조이스틱 오른쪽 · 스킬은 왼쪽 (누르면 오른손 모드로) (L)'
      : '오른손 모드 — 조이스틱 왼쪽 · 스킬은 오른쪽 (누르면 왼손 모드로) (L)';
  }
  if (opts.announce) toast(m === 'left' ? '🫲 왼손 모드 — 조이스틱은 오른쪽, 스킬·액션은 왼쪽 엄지로' : '🖐️ 오른손 모드 — 조이스틱은 왼쪽, 스킬·액션은 오른쪽 엄지로', 1700);
  return m;
}
function toggleHandMode() {
  const m = setHandMode(B.handMode === 'left' ? 'right' : 'left', { announce: true });
  buzz(6);
  return m;
}

const CFG = { playerHp: 420, botHp: 420, playerSpeed: 5.4, botSpeed: 3.0, timeLimit: 210 };
// 🔎 카메라 줌(거리) — 1이 기본. 핀치·🔍 버튼으로 0.62(가까이)~1.75(멀리)까지
const ZOOM = { min: 0.62, max: 1.75, step: 0.16, def: 1 };
const ZOOM_KEY = 'mb-zoom';

/* ══════ 🔎 카메라 줌(거리) — 두 손가락 핀치·🔍 버튼·저장된 값 ══════ */
function zoomLabel(z) {
  if (z <= 0.76) return '가까이';
  if (z < 0.95) return '조금 가까이';
  if (z <= 1.12) return '보통';
  if (z < 1.4) return '조금 멀리';
  return '멀리';
}
function applyZoom(z, opts = {}) {
  B.zoom = clamp(z, ZOOM.min, ZOOM.max);
  // 핀치 중에는 매 프레임 저장하지 않아요(손을 뗄 때 한 번만) — 저장은 가볍게
  if (opts.save !== false) { try { localStorage.setItem(ZOOM_KEY, String(+B.zoom.toFixed(3))); } catch (e) { } }
  const lv = el('mb-zoomlv'); if (lv) lv.textContent = zoomLabel(B.zoom);
  const zi = el('mb-zoomin'), zo = el('mb-zoomout');
  if (zi) {
    zi.classList.toggle('off', !!B.fp);                                          // 1인칭에서는 더 당길 게 없어요
    zi.classList.toggle('fpnext', !B.fp && B.zoom <= ZOOM.min + 0.01);            // 끝까지 당겼어요 → 한 번 더 누르면 1인칭
  }
  if (zo) zo.classList.toggle('off', !B.fp && B.zoom >= ZOOM.max - 0.01);
  if (opts.announce) toast(`🔎 카메라 ${zoomLabel(B.zoom)}`, 700);
  return B.zoom;
}
function zoomBy(d) {
  // 🔍+ = 확대(카메라가 나에게 가까이) · 🔍− = 축소(멀리) — 한 단계씩
  // 🎥 1인칭과 이어져 있어요: 3인칭에서 끝까지 당겨 🔍+를 한 번 더 누르면 1인칭으로 들어가고,
  //    1인칭에서 🔍−를 누르면 3인칭으로 나와요(핀치도 같아요 — 아래 pointermove 참고)
  if (d < 0) {
    if (B.fp) { toast('이미 1인칭이에요', 700); return B.zoom; }
    if (B.zoom <= ZOOM.min + 0.01) { setFp(true); return B.zoom; }
  } else if (d > 0) {
    if (B.fp) { setFp(false); return B.zoom; }
    if (B.zoom >= ZOOM.max - 0.01) return applyZoom(ZOOM.max, { announce: true });
  }
  return applyZoom(B.zoom + d, { announce: true });
}
/* 🔎 두 손가락 핀치 — 줌과 인칭 전환을 한 곳에서 처리해요.
   벌려서 더 확대하면(3인칭 맨 끝) 1인칭으로 들어가고, 1인칭에서 오므리면 3인칭으로 나와요.
   인칭이 바뀌었으면 true — 부른 쪽이 그 자리에서 핀치 기준을 다시 잡아요. */
function pinchZoom(z) {
  if (!Number.isFinite(z)) return false;
  if (B.fp) {
    if (z > ZOOM.min * 1.1) { setFp(false); return true; }
    return false;
  }
  if (z < ZOOM.min - 0.05) { setFp(true); return true; }
  applyZoom(Math.max(z, ZOOM.min), { save: false });
  return false;
}
function loadZoom() {
  let z = ZOOM.def;
  try { z = Number(localStorage.getItem(ZOOM_KEY) || ZOOM.def); } catch (e) { }
  return clamp(Number.isFinite(z) ? z : ZOOM.def, ZOOM.min, ZOOM.max);
}
const SPAWN_Z = 12;   // 🗺️ 넓어진 투기장(1.45배)에 맞춰 양쪽이 서는 자리도 조금 넓게
// 🪽 하늘 날기: 누르는 동안 RISE m/s로 오르고(최대 MAX m), 떼면 GLIDE m/s로 천천히 내려와요.
//    기운(energy 0~1)이 닳으면 더 못 올라가요 — 땅에서 다시 차요.
//    버튼을 톡 누르면 '비행 모드'(순항 고도까지 빠르게 올라 머물러요), 한 번 더 누르면 착륙해요.
const FLY = { rise: 34, max: SKY_MAX, cruise: 8, glide: 30, drain: 0.012, hover: 0.005, regen: 0.3, airRegen: 0.05, land: 64 };
const SKY_CAP = 42, SKY_STAY = 14, SKY_COOL = 4;   // v77 공중전 재밌게 하늘 체류 14초로 연장, 땅 4초 쿨 유지 // v67 상승·하강 급속   // v61 상승·하강 훨씬 빠르게   // 🪐 v55 상승·하강 더 빠르게, 가속 곡선으로 조종감 유지
const SPEED_MODES = { slow: { label: '느리게', mult: 0.72 }, normal: { label: '보통', mult: 1 }, fast: { label: '빠르게', mult: 1.22 } };
function speedMode() { try { const v = localStorage.getItem('pot-speed'); return SPEED_MODES[v] ? v : 'normal'; } catch (e) { return 'normal'; } }
function speedMult() { return SPEED_MODES[speedMode()].mult; }
function setSpeedMode(v) { if (!SPEED_MODES[v]) return speedMode(); try { localStorage.setItem('pot-speed', v); } catch (e) {} paintSpeed(); return v; }
function paintSpeed() { const m = speedMode(); document.querySelectorAll('[data-speed]').forEach((x) => x.classList.toggle('on', x.dataset.speed === m)); }
// 🦘 점프: 땅에서만, 가볍게 1.4m쯤
const HOVER = 10;   // v77 날개를 계속 누르지 않아도 10초는 그 고도에 머물러요
const JUMP = { v: 8.4, g: 24 };
// ⚡ 기: 스킬을 쓰려면 기가 있어야 해요. ⚡ 버튼을 꾹 누르면 초당 +25, 가만히 있어도 조금씩 차요.
const KI = { max: 100, start: 75, gather: 42, passive: 7 };   // v55 자연 회복 7/초 + 기 모으기 42/초 — 계속 모으지 않아도 교환 가능
// 😮‍💨 기 탈진: 기를 0까지 다 쓰면 1초 동안 숨을 고르며 느려지고 기술·공격이 막혀요
const EXHAUST = { dur: 1.0, slow: 0.45, regen: 0.55 };
const KI_COST = [5, 8, 12, 20];   // 1·2·3·4번 스킬 (v55: 기보다 쿨타임 3~4초로 같은 스킬 연속 방지)
// ⚡ 기본 전격 공격(모험 모드의 손끝 전기와 같은 결) — 아주 약한 견제용 (차징해도 최대 4)
const BASIC = { cd: 0.34, base: 8, per: 14, splash: 2.3, range: 34, speed: 58 };   // v84 졸트라크: 탭도 확실히 보이는 빔·차징은 대폭발
const BASIC_CHG = 0.9;               // 이만큼 모으면 최대
const BASIC_KI = 2;                  // ⚡ 한 발마다 기를 조금씩 써요 (무한 난사 방지)
// 🐾 때리기(손 할퀴기): 톡톡 연속 3타 · 꾹 모으면 강타(멀리 날려버려요)
const MELEE = { cd: 0.26, dmg: [5, 6, 7], range: 3.6, arc: 0.15, hold: 0.4, heavy: 18, heavyRange: 4.8 };
// 🏃 달리기
const RUN = { mult: 1.45 };
// ⚡🦘 내려찍기(점프 슬램)
const SLAM = { dmg: 16, splash: 4.4, dur: 0.26, ki: 5 };
// 💥 넉백: 맞은 위력에 따라 뒤·위로 날아가요 (약한 전격은 살짝 밀림, 화염·유성·강타는 크게)
const KNOCK = { g: 26, min: 2.4, max: 17, up: 0.62 };
const PARRY_MS = 420;   // 🛡️ 결계를 켠 뒤 이 시간 안에 막으면 저스트 패링
// 🥊 손 앞뒤 거리 → 사거리·탄속·크기 (손을 카메라에서 멀리하면 더 멀리 도달)
const DEPTH = { range: 0.95, speed: 0.5, size: 0.35, aim: 0.95 };
// 🎯 당겨서 사거리 조준 — 화면 버튼은 제자리에 두고, 누른 채 끈 길이로 사거리를 재요
//   (손 시뮬레이션의 '손 거리 = 사거리'와 같은 결: 짧게 당기면 가까이, 길게 당기면 멀리)
const PULL = { dead: 10, max: 118, min: 0.14, lat: 0.24 };
const FIND_HOLD = 700;               // 👁 상대 찾기: 이만큼 눌러야 락온 (짧게 누르면 안내)
// 🎥 시선(카메라) 상하 각도 — 빈 화면을 끌어 하늘 위부터 발밑 땅까지 둘러봐요 (+ = 아래 보기)
const PITCH = { min: -1.52, max: 1.3 };   // v77 하늘까지 올려다보기(약 87도)
const LOOK_YAW_SENS = 0.0068, LOOK_PITCH_SENS = 0.005;
// 난이도: 상대 AI의 세기
const DIFFS = {
  easy:   { key: 'easy',   label: '쉬움',   dmg: 0.5, think: 1.7, dodge: 0.14, ki: 3,   gather: 18, rest: 0.8, jump: 0.05 },
  normal: { key: 'normal', label: '보통',   dmg: 0.75, think: 1.2, dodge: 0.28, ki: 5,   gather: 27, rest: 0.5, jump: 0.1 },   // v75 전개 느리게·다 피하지 않게
  hard:   { key: 'hard',   label: '어려움', dmg: 0.98, think: 0.85, dodge: 0.48,  ki: 7.5, gather: 34, rest: 0.35, jump: 0.2 },
};
// ⚡ 상대 AI의 기 충전 속도 배율 — 예전의 47%로 늦춰 스킬을 연달아 난사하지 않게 해요(모으는 시간·주기가 길어집니다)
const AI_KI_RATE = 0.66;

const STYLE = `
#mb{position:fixed;inset:0;z-index:80;overflow:hidden;font-family:-apple-system,'Apple SD Gothic Neo','Pretendard','Malgun Gothic',sans-serif;color:#fff8ea;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:none;overscroll-behavior:none;background:#8fd0ee;--sk:34px;--gap:5px;--pad:8px;--btn:32px;--basic:44px;--skill:56px;--melee:40px}
#mb.hidden{display:none!important}
#mb-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;outline:none}
body.mb-open #c,body.mb-open #hud,body.mb-open #topR,body.mb-open #actions,body.mb-open #pad,
body.mb-open #palette,body.mb-open #vig,body.mb-open #xhair,body.mb-open #bossBar,body.mb-open #login,
body.mb-open #intro,body.mb-open #toast,body.mb-open #load,body.mb-open #bPadAtk,body.mb-open #hh{display:none!important}
#mb-top{position:absolute;top:0;left:0;right:0;display:flex;align-items:flex-start;gap:8px;padding:8px 10px;justify-content:center;pointer-events:none;z-index:5}
.mb-hpwrap{flex:1 1 0;max-width:330px;min-width:0;background:rgba(12,20,32,.55);border:2px solid rgba(255,255,255,.22);border-radius:14px;padding:6px 9px;backdrop-filter:blur(6px)}
.mb-hpwrap.p{border-color:rgba(127,208,255,.8)}
.mb-hpwrap.e{border-color:rgba(255,143,143,.8);text-align:right}
.mb-name{font-size:12px;font-weight:900;letter-spacing:.2px;text-shadow:0 1px 2px #0008;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mb-hp{position:relative;height:18px;border-radius:9px;background:rgba(0,0,0,.45);overflow:hidden;margin-top:4px;box-shadow:inset 0 1px 3px #0006}
.mb-hp>b,.mb-ki>b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;color:#fff;text-shadow:0 1px 2px #000d,0 0 4px #0008;letter-spacing:.3px;pointer-events:none}
.mb-ki{position:relative;height:10px;border-radius:6px;background:rgba(0,0,0,.45);overflow:hidden;margin-top:3px;box-shadow:inset 0 1px 3px #0006}
.mb-ki>b{font-size:8.5px}
.mb-ki>i{display:block;height:100%;width:50%;border-radius:6px;background:linear-gradient(90deg,#7a5cff,#d6a8ff);transition:width .08s linear}
.mb-hpwrap.e .mb-ki>i{background:linear-gradient(90deg,#ff7a5c,#ffc09a);margin-left:auto}
.mb-ki.warn{animation:mbWarn .4s ease-out}
@keyframes mbWarn{0%,60%{box-shadow:0 0 0 2px #ff5a5a,0 0 12px #ff5a5a}100%{box-shadow:inset 0 1px 3px #0006}}
.mb-ki.hide{display:none}
.mb-sk .kc{position:absolute;right:-5px;top:-6px;min-width:17px;height:15px;padding:0 4px;border-radius:8px;background:linear-gradient(180deg,#8f6bff,#6a4be0);color:#fff;border:1.5px solid rgba(255,255,255,.95);font-size:9px;font-weight:900;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 3px #0007}
.mb-sk.low{filter:grayscale(.7) brightness(.82)}
.mb-sk.low .kc{background:#c24a4a}
.mb-hp>i{display:block;height:100%;width:100%;border-radius:8px;transition:width .18s ease}
.mb-hpwrap.p .mb-hp>i{background:linear-gradient(90deg,#4fb0ff,#9fe4ff)}
.mb-hpwrap.e .mb-hp>i{background:linear-gradient(90deg,#ff9a7a,#ff6b6b);margin-left:auto}
.mb-sub{font-size:10.5px;font-weight:800;opacity:.85;margin-top:3px;white-space:nowrap;overflow:hidden}
#mb-timer{align-self:center;background:rgba(12,20,32,.6);border:2px solid rgba(255,255,255,.28);border-radius:12px;padding:5px 10px;font-weight:900;font-size:15px;min-width:64px;text-align:center;text-shadow:0 1px 3px #000a}
#mb-obj{position:absolute;top:98px;left:50%;transform:translateX(-50%);z-index:5;background:rgba(12,20,32,.5);border:1.5px solid rgba(255,255,255,.2);border-radius:12px;padding:4px 12px;font-size:11.5px;font-weight:800;pointer-events:none;text-align:center;line-height:1.45}
/* 🧭 나침반 레이더 — 상단 HUD 바로 아래 */
#mb-radar{position:absolute;left:50%;top:74px;transform:translateX(-50%);z-index:6;pointer-events:none;display:flex;justify-content:center}
#mb-radar canvas{display:block;border-radius:9px;box-shadow:0 3px 10px rgba(0,10,25,.28)}
/* 😮‍💨 기 탈진 표시 */
.mb-ki.tired{animation:mbTired .5s ease-in-out infinite}
@keyframes mbTired{0%,100%{box-shadow:inset 0 1px 3px #0006}50%{box-shadow:0 0 0 2px #ffb066,0 0 12px #ff8a4a}}
#mb-top .mb-hpwrap.p .mb-sub.tired{color:#ffd08a}
#mb-bars{position:absolute;inset:0;pointer-events:none;z-index:4}
.mb-bbar{position:absolute;left:0;top:0;will-change:transform;width:86px;text-align:center;font-size:9.5px;font-weight:900;text-shadow:0 1px 2px #000c;transition:opacity .2s}
.mb-bbar>span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:2px}
.mb-bbar>div{height:6px;border-radius:5px;background:rgba(0,0,0,.55);overflow:hidden;border:1px solid rgba(255,255,255,.35)}
.mb-bbar>div>i{display:block;height:100%;background:linear-gradient(90deg,#ffd08a,#ff8f4a)}
.mb-bbar.foe>div>i{background:linear-gradient(90deg,#ffb0b0,#ff5f5f)}
.mb-bbar.mine>div>i{background:linear-gradient(90deg,#9fe4ff,#4fb0ff)}
#mb-nums{position:absolute;inset:0;pointer-events:none;z-index:6;overflow:hidden}
#mb-foeplate{position:absolute;transform:translate(-50%,-100%);z-index:5;pointer-events:none;text-align:center;font-size:10px;font-weight:900;text-shadow:0 1px 3px #000c;display:none}
#mb-foeplate.on{display:block}
#mb-foeplate span{display:block;font-size:9px;color:#ffe1e1}#mb-foeplate>div{width:92px;height:7px;border-radius:5px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.45);overflow:hidden;margin-top:2px}
#mb-foeplate>div>i{display:block;height:100%;background:linear-gradient(90deg,#ff9a7a,#ff4d4d)}
.mb-num{position:absolute;transform:translate(-50%,-50%);font-weight:900;font-size:19px;text-shadow:0 2px 4px #000b,0 0 10px currentColor;animation:mb-num .85s ease-out forwards;white-space:nowrap}
@keyframes mb-num{0%{opacity:0;transform:translate(-50%,-30%) scale(.7)}18%{opacity:1;transform:translate(-50%,-60%) scale(1.15)}100%{opacity:0;transform:translate(-50%,-150%) scale(1)}}
#mb-stick{position:absolute;left:22px;bottom:26px;width:128px;height:128px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.2),rgba(255,255,255,.06));border:2px solid rgba(255,255,255,.35);z-index:7;touch-action:none;box-shadow:0 6px 18px rgba(0,20,40,.3)}
#mb-stick>i{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fffdf5,#bfe6ff);box-shadow:0 3px 10px rgba(0,0,0,.35);pointer-events:none}
#mb-stick.hide{display:none}
/* 🎮 오른엄지 조작부 — 세로로 길게 쌓지 않고 '가로 한 줄'로 묶었어요 (오른손 모드: 오른쪽 아래 / 왼손 모드: 왼쪽 아래)
   [액션 2×2(날기·점프·결계·대시)] [전격+찾기] [스킬 2×2]  ← 엄지가 가로로 한 번에 닿는 폭 */
#mb-dock{position:absolute;right:var(--pad);bottom:var(--pad);z-index:8;display:flex;flex-direction:row;align-items:flex-end;gap:6px}
#mb-acts{position:relative;display:grid;grid-template-columns:repeat(3,var(--btn));grid-template-rows:repeat(2,var(--btn));gap:5px;padding:4px;border-radius:17px;background:linear-gradient(160deg,rgba(255,253,246,.26),rgba(120,160,190,.16));border:1.5px solid rgba(255,255,255,.34);backdrop-filter:blur(8px);box-shadow:0 5px 14px rgba(0,10,25,.2)}
#mb-cast{display:flex;flex-direction:column;align-items:center;gap:5px}
#mb-skillwrap{position:relative;flex:none;align-self:flex-end;display:flex;flex-direction:column;align-items:center;gap:5px}
#mb-palette{position:absolute;right:0;bottom:calc(100% + 6px);display:none;gap:5px;padding:5px;border-radius:16px;background:rgba(12,20,32,.78);border:1.5px solid rgba(255,255,255,.45);box-shadow:0 8px 20px rgba(0,0,0,.35);backdrop-filter:blur(8px);z-index:9}
#mb-palette.on{display:flex}
#mb-palette .ps{position:relative;width:38px;height:38px;border-radius:50%;border:2px solid rgba(255,255,255,.62);background:linear-gradient(160deg,rgba(255,253,245,.96),rgba(255,230,200,.9));color:#5a3a1e;font-size:18px;display:flex;align-items:center;justify-content:center;padding:0;touch-action:none}
#mb-palette .ps small{position:absolute;right:-2px;bottom:-3px;width:14px;height:14px;border-radius:50%;background:#6a4be0;color:#fff;font-size:9px;font-weight:900;display:flex;align-items:center;justify-content:center;border:1.5px solid #fff}
#mb-palette .ps.on{border-color:#ffe28a;box-shadow:0 0 0 2px rgba(255,226,138,.6),0 0 14px rgba(255,211,77,.7)}
#mb-palette .ps.hov{transform:scale(1.14);background:linear-gradient(160deg,#fff8d8,#ffe6a0)}
#mb-skill{position:relative;width:var(--btn);height:var(--btn);border-radius:50%;border:2px solid rgba(255,255,255,.92);background:linear-gradient(160deg,rgba(255,253,245,.97),rgba(255,226,190,.92));color:#5a3a1e;font-weight:900;display:flex;flex-direction:column;align-items:center;justify-content:center;box-shadow:0 3px 0 rgba(120,80,30,.5),inset 0 1px 0 #fff,0 6px 12px rgba(0,0,0,.22);touch-action:none;padding:0;z-index:8}
#mb-skill .em{font-size:15px;line-height:1;filter:drop-shadow(0 1px 1px rgba(0,0,0,.18))}
#mb-skill .nm{font-size:6px;line-height:1.1;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.92}
#mb-skill .kc{position:absolute;right:-4px;top:-4px;min-width:18px;height:15px;padding:0 4px;border-radius:8px;background:linear-gradient(180deg,#8f6bff,#6a4be0);color:#fff;border:1.5px solid rgba(255,255,255,.95);font-size:9px;font-weight:900;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 3px #0007}
#mb-skill .cd{position:absolute;inset:-2px;border-radius:50%;background:rgba(10,20,35,.68);color:#fff;font-size:14px;display:none;align-items:center;justify-content:center;font-weight:900}
#mb-skill.off .cd{display:flex}
#mb-skill.low{filter:grayscale(.6) brightness(.85)}
#mb-skill.low .kc{background:#c24a4a}
#mb-skill.ult{background:linear-gradient(160deg,rgba(243,232,255,.97),rgba(201,166,255,.92));color:#3a1f6a}
#mb-skill.ult .em{filter:drop-shadow(0 0 6px #a070ff)}
#mb-skill.chg{box-shadow:0 0 0 3px rgba(255,243,176,.6),0 0 22px rgba(255,220,120,.85)}
#mb-skills{display:none}
/* 🎯 당겨서 사거리 조준 — 버튼은 제자리에. 손끝에서 나오는 선과 거리 표시만 움직여요 */
#mb-skill.arming,#mb-basic.arming{box-shadow:0 0 0 3px rgba(127,224,255,.8),0 0 24px rgba(127,224,255,.85)}
#mb-pullind{position:fixed;left:0;top:0;width:0;height:0;z-index:11;pointer-events:none;display:none}
#mb-pullind.on{display:block}
#mb-pullind .ln{position:absolute;left:0;top:0;height:3px;border-radius:3px;background:linear-gradient(90deg,rgba(127,224,255,.18),rgba(255,243,176,.95));box-shadow:0 0 10px rgba(127,224,255,.9);transform-origin:0 50%}
#mb-pullind .dot{position:absolute;left:0;top:0;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:#fff3b0;box-shadow:0 0 12px #ffd34d,0 0 3px #fff}
#mb-pullhud{position:fixed;z-index:12;pointer-events:none;display:none;padding:3px 9px;border-radius:11px;background:rgba(10,18,30,.74);border:1.5px solid rgba(127,224,255,.7);color:#eaf7ff;font-weight:900;font-size:12px;line-height:1.25;white-space:nowrap;box-shadow:0 3px 12px rgba(0,0,0,.35);backdrop-filter:blur(4px)}
#mb-pullhud.on{display:block}
#mb-pullhud b{color:#ffe28a;font-size:13px}
#mb-pullhud small{display:block;font-size:9px;font-weight:700;opacity:.82}
.mb-sk{position:relative;width:var(--sk);height:var(--sk);border-radius:13px;border:1.5px solid rgba(255,255,255,.86);background:linear-gradient(160deg,rgba(255,253,245,.96),rgba(255,230,200,.88));color:#5a3a1e;font-weight:900;font-size:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0;box-shadow:0 2px 0 rgba(120,80,30,.5),inset 0 1px 0 #fff,0 4px 9px rgba(0,0,0,.2);touch-action:none;padding:0}
.mb-sk:active{transform:translateY(2px);box-shadow:0 1px 0 rgba(120,80,30,.5)}
.mb-sk .em{font-size:15px;line-height:1;filter:drop-shadow(0 1px 1px rgba(0,0,0,.16))}
.mb-sk .nm{font-size:7.5px;line-height:1.1;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 1px;opacity:.92}
.mb-sk .cd{position:absolute;inset:-1px;border-radius:13px;background:rgba(10,20,35,.66);color:#fff;font-size:13px;display:none;align-items:center;justify-content:center;font-weight:900}
.mb-sk.off .cd{display:flex}
.mb-sk.armed{outline:3px solid #ffe28a;outline-offset:2px}
#mb-ward{position:relative;width:var(--btn);height:var(--btn);border-radius:50%;border:2px solid rgba(255,255,255,.9);background:radial-gradient(circle at 36% 30%,#eafcff,#9fd8ff 72%);font-size:15px;z-index:8;box-shadow:0 3px 0 rgba(40,90,140,.45),inset 0 1px 0 #fff,0 4px 9px rgba(0,0,0,.2);touch-action:none;padding:0;backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center}
#mb-ward.on{background:radial-gradient(circle at 36% 30%,#ffffff,#57b6ff 70%);box-shadow:0 0 0 3px rgba(159,228,255,.55),0 0 22px rgba(120,210,255,.9)}
#mb-ward.off{filter:grayscale(.45) brightness(.85)}
/* ⚡ 기본 전격 — 오른염지 바로 위 */
#mb-basic{position:relative;width:var(--basic);height:var(--basic);border-radius:50%;border:2px solid rgba(255,255,255,.92);font-size:18px;z-index:8;touch-action:none;padding:0;display:flex;align-items:center;justify-content:center;color:#123;background:radial-gradient(circle at 36% 30%,#ffffff,#eef7ff 55%,#bfe0f5);box-shadow:0 3px 0 rgba(30,90,140,.4),inset 0 1px 0 #fff,0 5px 10px rgba(0,0,0,.2)}
#mb-basic .en2{position:absolute;inset:-5px;border-radius:50%;background:conic-gradient(#fff3b0 calc(var(--lv,0)*1turn),rgba(255,255,255,.12) 0);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));opacity:0;pointer-events:none;transition:opacity .1s}
#mb-basic.chg .en2{opacity:1}
#mb-basic.chg{box-shadow:0 0 0 3px rgba(255,243,176,.55),0 0 22px rgba(150,230,255,.85)}
#mb-basic:active{filter:brightness(1.14)}
#mb-basic.tap{animation:mbTap .28s ease-out}
@keyframes mbTap{0%{transform:scale(.86)}60%{transform:scale(1.07)}100%{transform:scale(1)}}
#mb-basic small{position:absolute;left:0;right:0;bottom:4px;font-size:7.5px;font-weight:900;opacity:.85}
/* ✋ 왼쪽 위 통합 컨트롤 — 작은 버튼 하나(✋ ON/OFF)만 떠 있고, 누르면 그 아래로 반투명 패널이 열려요.
   손 조작 켜기/끄기 · 1인칭 · 얼굴 시선 · 시선 초기화 · 소리 · 오른손/왼손 모드 · 가이드 보이기/가리기 · 투명도가 모두 이 패널 하나에 모여 있어요. */
#mb-hubcol{position:absolute;left:12px;top:98px;z-index:8;display:flex;flex-direction:column;align-items:flex-start;gap:6px;max-width:min(58vw,214px)}
#mb-hub{display:flex;align-items:center;gap:5px;padding:6px 8px;border-radius:12px;border:2px solid rgba(255,255,255,.42);background:rgba(12,20,32,.58);color:#fff8ea;font-family:inherit;font-weight:900;font-size:11px;line-height:1;backdrop-filter:blur(6px);touch-action:none;box-shadow:0 3px 10px rgba(0,10,25,.22);cursor:pointer}
#mb-hub .ic{font-size:12px;line-height:1}
#mb-hub .st{font-size:9.5px;letter-spacing:.4px;opacity:.9}
#mb-hub .dot{width:6px;height:6px;border-radius:50%;background:#ff9a9a;box-shadow:0 0 5px rgba(255,120,120,.85)}
#mb-hub .car{font-size:8px;opacity:.7;transition:transform .15s}
#mb-hub.on{border-color:rgba(143,224,255,.85);background:rgba(30,90,130,.7)}
#mb-hub.on .dot{background:#7dffb0;box-shadow:0 0 7px rgba(125,255,176,.9)}
#mb-hub.open .car{transform:rotate(180deg)}
#mb-panel{display:none;flex-direction:column;gap:5px;width:min(196px,52vw);padding:7px 8px 8px;border-radius:14px;background:rgba(9,16,27,.72);border:1.5px solid rgba(255,255,255,.22);backdrop-filter:blur(9px);color:#eaf6ff;box-shadow:0 10px 24px rgba(0,8,20,.32)}
#mb-panel.on{display:flex}
#mb-panel button{border:1.5px solid rgba(255,255,255,.3);background:rgba(255,255,255,.08);color:#fff8ea;border-radius:9px;padding:6px 3px;font-family:inherit;font-weight:900;font-size:10.5px;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;touch-action:none;cursor:pointer}
#mb-panel button:active{background:rgba(143,224,255,.26)}
#mb-panel button.on{border-color:rgba(143,224,255,.9);background:rgba(30,90,130,.72);color:#fff}
#mb-panel .g2{display:grid;grid-template-columns:1fr 1fr;gap:4px}
#mb-panel button.hide{display:none}
#mb-panel .g3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px}
#mb-panel .sect{font-size:9px;font-weight:900;letter-spacing:.2px;opacity:.7;padding:1px 1px 0}
#mb-panel #mb-handtoggle{width:100%;font-size:11.5px;padding:7px 4px}
#mb-panel #mb-hand{width:100%;color:#ffe9b0;border-color:rgba(255,211,77,.6);background:rgba(56,42,14,.68)}
#mb-panel #mb-hand.on{color:#fff6dc;border-color:#ffe28a;background:rgba(96,68,20,.8)}
#mb-panel #mb-gg-show{width:100%;text-align:center}
#mb-panel #mb-gg-show.off{opacity:.68;border-style:dashed}
#mb-handcard{position:static;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:5px 6px;font-size:9.5px;font-weight:800;display:flex;flex-direction:column;gap:2px;color:#dff1ff;white-space:normal;line-height:1.25;overflow:hidden;max-height:56px}
#mb-handcard.on{border-color:rgba(143,224,255,.55)}
#mb-handcard.wide{gap:2px}
#mb-handcard b{font-size:10px;opacity:.95}
#mb-handcard span{font-size:9.5px;font-weight:700;opacity:.86}
#mb-handcard em{font-style:normal;color:#ffe28a}
#mb-video-wrap{position:relative;left:auto;top:auto;width:132px;height:74px;border-radius:11px;overflow:hidden;border:2px solid rgba(255,255,255,.32);background:#0b1420;z-index:8;display:none}
#mb-video-wrap.on{display:block}
#mb-video{width:100%;height:100%;object-fit:contain;transform:scaleX(-1)}
#mb-handdraw{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#mb-notouch{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:7}
#mb-handtoggle{border:2px solid rgba(255,255,255,.4);background:rgba(12,20,32,.62);color:#fff8ea;border-radius:12px;font-weight:900;touch-action:none}
#mb-handtoggle.on{border-color:#8fe0ff;background:rgba(30,90,130,.75)}
/* 🖐️ 왼쪽 미니 손 기술 가이드 — 손 이모지 + 한 줄 설명 · 은은한 반투명(기본 72%) · 끌어서 옮기고 · 접고 · ✕로 가려요 */
#mb-gestguide{position:absolute;left:12px;bottom:calc(162px + var(--btn) + 14px);z-index:8;max-width:min(62vw,216px);max-height:62dvh;overflow-y:auto;display:flex;flex-direction:column;background:rgba(9,16,27,.72);border:1.5px solid rgba(255,255,255,.2);border-radius:12px;padding:3px 7px 5px;backdrop-filter:blur(6px);color:#eaf6ff;font-weight:800;font-size:9.5px;line-height:1.3;pointer-events:auto;opacity:var(--gg-op,.55);transition:opacity .15s,border-color .15s;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none}
#mb-gestguide.on{border-color:rgba(143,224,255,.5)}
#mb-gestguide.drag{cursor:grabbing;opacity:1;border-color:rgba(143,224,255,.85);box-shadow:0 10px 24px rgba(0,10,25,.4)}
#mb-gestguide.gone{display:none}
#mb-gestguide.moved{left:auto;right:auto;bottom:auto}
#mb-gg-head{display:flex;align-items:center;gap:2px}
#mb-gg-tog{display:flex;align-items:center;gap:4px;flex:1 1 auto;min-width:0;background:none;border:0;padding:2px 0 2px;color:#fff8ea;font:inherit;font-weight:900;font-size:10px;letter-spacing:-.2px;cursor:pointer;touch-action:none;text-align:left}
#mb-gg-x{flex:0 0 auto;width:16px;height:16px;border-radius:50%;border:0;background:rgba(255,255,255,.13);color:#dff1ff;font-family:inherit;font-weight:900;font-size:9px;line-height:1;display:flex;align-items:center;justify-content:center;padding:0;cursor:pointer;touch-action:none}
#mb-gg-x:hover{background:rgba(255,120,120,.42)}
#mb-gg-tog .ic{font-size:11px;line-height:1}
#mb-gg-tog b{flex:1 1 auto;font-size:10px}
#mb-gg-tog .car{font-size:8px;opacity:.8;transition:transform .15s}
#mb-gestguide.fold #mb-gg-tog .car{transform:rotate(-90deg)}
#mb-gg-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:1px}
#mb-gestguide.fold #mb-gg-list{display:none}
#mb-finger-set{display:flex;flex-direction:column;gap:3px;margin-top:5px;padding-top:5px;border-top:1px solid rgba(255,255,255,.18);max-width:196px}
#mb-gestguide.fold #mb-finger-set{display:none}
#mb-finger-set label{display:flex;align-items:center;gap:4px;white-space:nowrap}
#mb-finger-set label span{flex:0 0 52px}
#mb-finger-set select{flex:1;min-width:0;background:rgba(12,20,32,.85);color:#fff8ea;border:1px solid rgba(255,255,255,.35);border-radius:7px;padding:3px 2px;font-family:inherit;font-weight:800;font-size:10px}
#mb-finger-set small{opacity:.8;white-space:normal}
.mb-grip{cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;text-align:center;font-weight:900;opacity:.75;padding:1px 6px;border-radius:8px;background:rgba(255,255,255,.12);color:#fff8ea;font-size:11px;flex:0 0 auto}
.mb-grip:active{cursor:grabbing}
.mb-dragging{box-shadow:0 10px 24px rgba(0,10,25,.45)!important}
#mb-gg-list li{display:flex;align-items:center;gap:5px;white-space:nowrap}
#mb-gg-list li em{flex:0 0 15px;width:15px;text-align:center;font-style:normal;font-size:10.5px;line-height:1;filter:drop-shadow(0 1px 1px rgba(0,0,0,.5))}
#mb-gg-list li span{flex:1 1 auto;opacity:.9;letter-spacing:-.3px}
@media (max-width:520px){
  #mb-hubcol{left:10px;top:98px;max-width:min(56vw,198px)}
  #mb-panel{padding:6px 7px 7px;gap:4px}
  #mb-panel button{font-size:10px;padding:5px 2px;border-radius:8px}
  #mb-panel #mb-handtoggle{font-size:11px;padding:6px 3px}
  #mb-video-wrap{width:104px;height:58px}
  #mb-gestguide{left:10px;bottom:calc(162px + var(--btn) + 12px);font-size:9px;padding:2px 6px 4px;max-width:min(48vw,156px)}
  #mb-gg-list li em{flex:0 0 14px;width:14px;font-size:10px}
}
/* 넓은 화면(태블릿·데스크톱)은 미니 가이드를 오른쪽에 두어요 — 왼쪽 위 ✋ 패널이 펼쳐져도 서로 가리지 않게 */
@media (min-width:620px){
  #mb-gestguide{left:auto;right:12px;max-width:min(20vw,168px)}
}
/* 짧은 화면(가로 폰 등): 시야·조작을 가리지 않게 아래 가운데로 내리고, 기본은 접힌 채로 */
@media (max-height:620px){
  #mb-gestguide{left:50%;right:auto;bottom:calc(var(--pad) + 2px);max-width:146px;padding:2px 6px 4px;transform:translateX(-50%)}
  #mb.left #mb-gestguide{left:auto;right:10px;transform:none}
  #mb-gestguide.moved{left:auto;right:auto;transform:none}
}
#mb-exit{position:absolute;right:12px;top:100px;z-index:9;width:34px;height:34px;border-radius:50%;border:2px solid rgba(255,255,255,.45);background:rgba(12,20,32,.6);color:#fff;font-size:15px;font-weight:900;touch-action:none}
/* 🔎 카메라 줌 — 탈출 버튼 바로 아래, 엄지로 가까이·멀리 */
#mb-zoom{position:absolute;right:10px;top:calc(env(safe-area-inset-top,0px) + 148px);z-index:9;display:flex;flex-direction:row;gap:4px;align-items:center}
#mb-zoom button{width:36px;height:32px;border-radius:11px;border:2px solid rgba(255,255,255,.45);background:rgba(12,20,32,.62);color:#fff8ea;font-size:15px;font-weight:900;touch-action:none;padding:0;line-height:1}
#mb-zoom button:active{background:rgba(60,120,170,.8)}
#mb-zoom span{font-size:9px;font-weight:900;color:#dff6ff;text-shadow:0 1px 2px #000;letter-spacing:-.2px;white-space:nowrap}
/* 👤 시점 전환 — 줌 열 맨 아래에 늘 보이게. 누르면 바로 1인칭↔3인칭, 🔍+로 더 당겨도 1인칭 */
#mb-zoom #mb-view{width:58px;height:34px;border-radius:11px;border:2px solid rgba(143,224,255,.5);background:rgba(18,44,64,.72);color:#eaf6ff;font-size:10.5px;font-weight:900;letter-spacing:-.3px;touch-action:none;padding:0;line-height:1.15;white-space:nowrap}
#mb-zoom #mb-view.on{border-color:#ffb48f;background:rgba(110,54,38,.8);color:#fff2e8}
#mb-zoom #mb-view:active{background:rgba(60,120,170,.85)}
#mb-zoom button.fpnext{border-color:rgba(255,180,143,.85);background:rgba(96,50,34,.72);color:#fff2e8}
@media (max-width:520px){#mb-zoom #mb-view{width:52px;height:31px;font-size:9.5px}}
#mb-video-wrap.low #mb-video{filter:brightness(1.5) contrast(1.1) saturate(.9)}
@media (max-width:520px){#mb-zoom{right:8px;top:calc(env(safe-area-inset-top,0px) + 144px)}#mb-zoom button{width:30px;height:28px;font-size:13px}}
#mb-toast{position:absolute;right:8px;top:31%;z-index:9;background:rgba(12,20,32,.42);border:1px solid rgba(255,255,255,.22);border-radius:10px;padding:5px 8px;font-size:10.5px;font-weight:800;opacity:0;transition:opacity .18s;pointer-events:none;text-align:left;max-width:34vw;line-height:1.35;backdrop-filter:blur(3px)} /* v71 중앙 알림→오른쪽 작은 투명 상자, 중간 화면 안 가림 */
#mb.left #mb-toast{right:auto;left:8px}
#mb-toast.on{opacity:1}
#mb-fps{position:absolute;left:50%;bottom:3px;transform:translateX(-50%);z-index:8;background:rgba(10,16,28,.62);border-radius:8px;padding:1px 8px;font:800 10.5px/1.5 ui-monospace,monospace;color:#9dffb0;pointer-events:none;display:none;white-space:nowrap}
#mb-fps.on{display:block}
#mb-wait{position:absolute;left:50%;top:70px;transform:translateX(-50%);z-index:9;background:rgba(59,42,122,.88);border:2px solid rgba(255,255,255,.35);border-radius:14px;padding:8px 16px;font-size:14px;font-weight:900;display:none;pointer-events:none;white-space:nowrap}
#mb-wait.on{display:block;animation:mbPulse 1.2s ease-in-out infinite}
@keyframes mbPulse{50%{opacity:.6}}
#mb-flash{position:absolute;inset:0;z-index:7;pointer-events:none;background:radial-gradient(circle,transparent 40%,rgba(255,80,60,.5));opacity:0;transition:opacity .25s}
#mb-dim{position:absolute;inset:0;z-index:6;pointer-events:none;background:radial-gradient(circle,rgba(0,0,0,.08) 30%,rgba(2,0,8,.78) 100%);opacity:0;transition:opacity .45s}
#mb-over{position:absolute;inset:0;z-index:20;display:none;align-items:center;justify-content:center;background:rgba(6,12,20,.72);backdrop-filter:blur(4px)}
#mb-over.on{display:flex}
#mb-over .card{background:#fff8ea;color:#4a3424;border-radius:22px;padding:22px 20px;width:min(88vw,340px);text-align:center;box-shadow:0 18px 40px rgba(0,0,0,.45)}
#mb-over h2{margin:6px 0 4px;font-size:22px}
#mb-over p{margin:0 0 12px;font-size:12.5px;font-weight:800;line-height:1.5;opacity:.85}
#mb-over .b{display:block;width:100%;border:0;border-radius:14px;padding:13px;margin-top:8px;font-size:15px;font-weight:900;background:linear-gradient(160deg,#8fe08a,#4f9243);color:#fff;box-shadow:0 4px 0 #3a6c31}
#mb-over .b.ghost{background:#fff1d4;color:#4a3424;box-shadow:0 4px 0 #ecd3a2}
/* 🎯 기술 연습장 바 — 두 줄 패널(1줄 직업·기술, 2줄 도구·음성). 나침반·목표줄과 겹치지 않게
   연습장에선 목표줄을 숨기고 나침반을 작게, HP 바도 얇게 줄여요. 버튼은 줄바꿈 없이 한 줄씩. */
#mb.practice #mb-obj{display:none}
#mb.sky #mb-obj{display:none}
#mb.sky #mb-alt{display:block}
#mb.practice #mb-top{padding:5px 8px}
#mb.practice .mb-hpwrap{padding:4px 8px;border-radius:11px;max-width:300px}
#mb.practice .mb-name{font-size:11px}
#mb.practice .mb-hp{height:13px;margin-top:2px}
#mb.practice .mb-ki{height:8px;margin-top:2px}
#mb.practice .mb-sub{font-size:9.5px;margin-top:1px}
#mb.practice #mb-radar{opacity:.82}
#mb-practice{position:absolute;top:calc(env(safe-area-inset-top,0px) + 96px);right:52px;left:auto;transform:none;z-index:9;display:none;flex-direction:column;gap:3px;width:min(58vw,470px);touch-action:none;padding:5px 6px;border-radius:14px;background:rgba(10,16,30,.52);border:1.5px solid rgba(255,255,255,.22);backdrop-filter:blur(7px);box-sizing:border-box}
#mb.practice #mb-practice{display:flex}
#mb-practice-head{display:flex;align-items:center;gap:4px;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}
#mb-practice-head:active{cursor:grabbing}
#mb-practice-drag{flex:1 1 auto;text-align:left;background:rgba(255,255,255,.1)!important;border-color:rgba(255,255,255,.25)!important}
#mb-practice.fold{width:auto!important;max-width:150px;padding:3px;border-radius:999px;background:rgba(10,16,30,.42)}
#mb-practice.fold #mb-practice-head{gap:2px}
#mb-practice.fold #mb-practice-drag{flex:0 0 auto;padding:3px 7px!important;border-radius:999px}
#mb-practice.fold #mb-practice-fold{padding:3px 7px!important;border-radius:999px}
#mb-practice.fold .prow{display:none}
#mb-practice.drag{box-shadow:0 10px 24px rgba(0,10,25,.45)}
#mb.practice .mb-hpwrap.e,#mb.practice #mb-timer,#mb.practice #mb-foeplate,#mb.practice #mb-arrow{display:none}
#mb-practice .prow{display:flex;gap:4px;align-items:center;flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;-webkit-overflow-scrolling:touch}
#mb-practice .prow::-webkit-scrollbar{display:none}
#mb-practice button{flex:0 0 auto;white-space:nowrap;border:1.5px solid rgba(255,255,255,.45);background:rgba(18,24,48,.72);color:#fff8ea;border-radius:9px;padding:3px 6px;font-family:inherit;font-weight:900;font-size:10px;line-height:1.15;touch-action:none;cursor:pointer}
#mb-practice button.on{background:rgba(143,116,255,.6);border-color:#ffd34d}
#mb-practice #mb-void{background:linear-gradient(160deg,#3a2a6a,#120a2a);border-color:#9b6bff}
#mb-practice #mb-kon{background:linear-gradient(160deg,#7a1220,#2a0510);border-color:#ff5a6a}
#mb-practice #mb-sink{background:linear-gradient(160deg,#2a1650,#0d0620);border-color:#b06bff}
#mb-practice #mb-slash{background:linear-gradient(160deg,#155e75,#0a2436);border-color:#7fe8ff}
#mb-practice button.off{opacity:.5}
#mb-konred{position:absolute;inset:0;z-index:6;pointer-events:none;background:radial-gradient(circle,rgba(255,30,40,.12) 30%,rgba(160,0,20,.55));opacity:0;transition:opacity .45s}
#mb-voicebar{position:absolute;top:calc(env(safe-area-inset-top,0px) + 132px);left:152px;z-index:40;display:none;gap:5px;align-items:center;width:auto;max-width:calc(100vw - 164px);box-sizing:border-box}
#mb-voicebar.show{display:flex}

#mb-mic{flex:0 0 auto;white-space:nowrap;border:2.5px solid #ffd34d;background:rgba(160,30,50,.92);color:#fff;border-radius:999px;padding:7px 12px;font-family:inherit;font-weight:900;font-size:13px;box-shadow:0 4px 16px rgba(0,0,0,.45);line-height:1.15;touch-action:none;cursor:pointer;backdrop-filter:blur(6px)}
#mb-mic.on{background:rgba(210,58,74,.85);border-color:#ffd34d;animation:mbmic 1.2s infinite}
#mb-mic.err{background:rgba(120,52,20,.88);border-color:#ffb066}
@keyframes mbmic{50%{box-shadow:0 0 0 6px rgba(255,90,90,.25)}}
#mb-voicetxt{flex:1 1 auto;min-width:0;background:rgba(12,20,32,.62);color:#dff6ff;border-radius:10px;padding:5px 9px;font-size:11px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media (max-width:560px){
  #mb-practice{top:calc(env(safe-area-inset-top,0px) + 100px);right:8px;width:calc(100vw - 16px);padding:4px}
  #mb-practice button{font-size:9.5px;padding:5px 4px;border-radius:9px;border-width:1.5px}
  #mb-mic{font-size:10.5px;padding:5px 9px}
  #mb-voicetxt{font-size:10px;padding:4px 7px}
}
@media (orientation:landscape) and (max-height:560px){
  #mb-practice{top:calc(env(safe-area-inset-top,0px) + 86px)}
  #mb-practice button{font-size:10.5px;padding:4px 6px}
}

/* 🎙️ 음성 명령 목록(접기) + 🎮 모드 전환 레일 + 📚 스킬 창 */
#mb-cmd-btn{flex:0 0 auto;white-space:nowrap;border:2px solid rgba(255,255,255,.5);background:rgba(12,20,32,.72);color:#fff8ea;border-radius:999px;padding:7px 10px;font-family:inherit;font-weight:900;font-size:12px;cursor:pointer}
#mb-cmdlist{position:absolute;top:calc(env(safe-area-inset-top,0px) + 172px);left:152px;z-index:41;display:none;width:min(300px,calc(100vw - 164px));max-height:46dvh;overflow-y:auto;background:rgba(9,16,27,.34);border:1.5px solid rgba(255,255,255,.28);border-radius:14px;padding:7px;backdrop-filter:blur(3px);opacity:.94;color:#eaf6ff}
#mb-cmdlist.on{display:block}
#mb-cmdlist h4{margin:2px 2px 6px;font-size:12px}
#mb-cmdlist .it{display:flex;gap:6px;align-items:center;width:100%;text-align:left;border:0;background:rgba(255,255,255,.07);color:#fff8ea;border-radius:9px;padding:5px 7px;margin-bottom:3px;font-family:inherit;font-weight:800;font-size:12px;cursor:pointer}
#mb-cmdlist .it b{color:#ffe28a;flex:0 0 66px;white-space:nowrap}
#mb-cmdlist .it span{opacity:.85;font-weight:700;font-size:11px}
#mb-book{position:absolute;inset:0;z-index:24;display:flex;align-items:center;justify-content:center;background:rgba(6,12,20,.66);backdrop-filter:blur(4px);padding:10px}
#mb-book.hidden{display:none}
#mb-book .card{background:#fff8ea;color:#4a3424;border-radius:20px;padding:14px;width:min(94vw,460px);max-height:88dvh;overflow-y:auto;box-shadow:0 18px 40px rgba(0,0,0,.45)}
#mb-book h3{margin:0 0 4px;font-size:16px}
#mb-book p{margin:0 0 8px;font-size:11.5px;font-weight:700;opacity:.8}
#mb-book-slots{display:flex;gap:5px;margin-bottom:8px}
#mb-book-slots button{flex:1;border:2px solid #ecd3a2;background:#fff;border-radius:11px;padding:6px 2px;font-size:17px;cursor:pointer;font-family:inherit}
#mb-book-slots button small{display:block;font-size:9px;font-weight:900;opacity:.7}
#mb-book-slots button.sel{border-color:#8f74ff;background:#efe8ff}
#mb-book-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.mb-book-item{text-align:left;border:2px solid #f0dfba;background:#fff;border-radius:12px;padding:7px 8px;font-family:inherit;cursor:pointer;color:#4a3424}
.mb-book-item .no{color:#6a4be0;font-weight:900;font-size:11px}
.mb-book-item .cd{float:right;font-size:10px;font-weight:800;opacity:.65}
.mb-book-item p{margin:3px 0 0;font-size:10.5px}
#mb-book-close{width:100%;margin-top:9px;border:0;border-radius:12px;padding:11px;font-size:14px;font-weight:900;background:#fff1d4;color:#4a3424;cursor:pointer;font-family:inherit}
#mb-load{position:absolute;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:14px;background:#0f1a2a;color:#dff3ff;font-weight:900;font-size:14px}
#mb-load .spin{width:44px;height:44px;border-radius:50%;border:4px solid rgba(255,255,255,.2);border-top-color:#8fe0ff;animation:mb-spin .9s linear infinite}
@keyframes mb-spin{to{transform:rotate(360deg)}}
#mb-load.hide{display:none}
#mb-sound.off{filter:grayscale(.75);opacity:.72}
.mb-sk.ult{background:linear-gradient(160deg,rgba(243,232,255,.96),rgba(201,166,255,.9));color:#3a1f6a}
.mb-sk.ult .em{filter:drop-shadow(0 0 6px #a070ff)}
#mb-handcard small{opacity:.8;letter-spacing:1px}
@media (max-width:520px){
  #mb{--sk:30px;--gap:5px;--pad:7px;--btn:30px;--basic:40px;--skill:52px;--melee:36px}
  .mb-hpwrap{max-width:38vw;padding:5px 7px}
  .mb-name{font-size:11px}
  .mb-sub{font-size:9.5px}
  #mb-timer{min-width:44px;font-size:12.5px;padding:4px 5px}
  #mb-handcard{font-size:9.5px;padding:4px 5px}
  #mb-obj{font-size:10px;max-width:70vw;padding:3px 9px;top:112px}
  .mb-num{font-size:17px}
  .mb-sk{font-size:9px}
  .mb-sk .em{font-size:12px}
  .mb-sk .nm{font-size:6.8px}
  #mb-charge{top:166px;min-width:180px;max-width:74vw}
  #mb-combo{top:236px;font-size:16px}
}

#mb-dash{position:relative;width:var(--skill);height:var(--skill);flex-direction:column;border-radius:50%;border:2px solid rgba(255,255,255,.9);background:radial-gradient(circle at 36% 30%,#ffffff,#bfe4ff 70%);font-size:24px;z-index:8;box-shadow:0 3px 0 rgba(40,90,140,.42),inset 0 1px 0 #fff,0 4px 9px rgba(0,0,0,.2);touch-action:none;padding:0;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(5px)}
#mb-dash .cd{position:absolute;inset:0;border-radius:50%;background:rgba(10,20,35,.6);color:#fff;font-size:13px;font-weight:900;display:none;align-items:center;justify-content:center}
#mb-dash.off .cd{display:flex}
#mb-dash small{font-size:9px;font-weight:900;line-height:1;opacity:.85}
#mb button{touch-action:none;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
#mb-slow{position:relative;width:var(--btn);height:var(--btn);border-radius:50%;border:2px solid rgba(255,255,255,.9);background:radial-gradient(circle at 36% 30%,#ffffff,#d9f7c9 55%,#7ed957);font-size:15px;z-index:8;box-shadow:0 3px 0 rgba(40,110,50,.42),inset 0 1px 0 #fff,0 4px 9px rgba(0,0,0,.2);touch-action:none;padding:0;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(5px)}
#mb-slow .cd{position:absolute;inset:0;border-radius:50%;background:rgba(10,35,18,.62);color:#fff;font-size:13px;font-weight:900;display:none;align-items:center;justify-content:center}
#mb-slow.off .cd{display:flex}
#mb-slow.on{transform:scale(1.12);box-shadow:0 0 0 3px rgba(160,255,170,.8),0 0 22px #8dff9a}
.mb-sk .lv{position:absolute;inset:-6px;border-radius:24px;pointer-events:none;opacity:0;background:conic-gradient(#fff3b0 calc(var(--lv,0)*1turn),rgba(255,255,255,.12) 0);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px))}
.mb-sk.chg .lv{opacity:1}
.mb-sk.chg{transform:scale(1.06);box-shadow:0 0 0 3px rgba(255,243,176,.6),0 0 22px rgba(255,220,120,.85)}
.mb-sk.full{box-shadow:0 0 0 4px #fff,0 0 30px #fff3b0}
#mb-charge{position:absolute;right:10px;top:190px;transform:scale(.94);min-width:220px;max-width:76vw;padding:6px 12px 7px;border-radius:15px;background:rgba(18,24,40,.62);border:1.5px solid rgba(255,255,255,.45);color:#fff8ea;z-index:9;opacity:0;transition:opacity .12s,transform .12s;pointer-events:none;text-align:center;backdrop-filter:blur(5px)}
#mb-charge.on{opacity:1;transform:scale(1)}
#mb-charge b{display:block;font-size:13px;font-weight:900;margin-bottom:5px}
#mb-charge>div{height:10px;border-radius:6px;background:rgba(255,255,255,.18);overflow:hidden}
#mb-charge i{display:block;height:100%;width:100%;transform-origin:left center;transform:scaleX(0);background:linear-gradient(90deg,#ffd27a,#ff8a3a,#fff3b0);border-radius:6px}
#mb-charge.full i{background:linear-gradient(90deg,#fff3b0,#ffffff);box-shadow:0 0 12px #fff}
#mb-charge small{display:block;font-size:10.5px;font-weight:800;opacity:.85;margin-top:4px}
#mb-combo{position:absolute;right:12px;top:250px;z-index:9;color:#fff3b0;font-weight:900;font-size:19px;text-shadow:0 2px 0 #7a3a10,0 0 10px rgba(255,160,60,.8);opacity:0;pointer-events:none;text-align:right}
#mb-combo small{display:block;font-size:11px;color:#fff;text-shadow:0 1px 2px #000}
#mb-combo.on{animation:mbCombo 2.4s ease-out forwards}
@keyframes mbCombo{0%{opacity:1;transform:scale(1.35)}12%{transform:scale(1)}75%{opacity:1}100%{opacity:0}}
#mb-lact{position:absolute;left:22px;bottom:162px;z-index:8;display:flex;gap:6px;align-items:flex-end}
#mb-mic{position:relative;width:44px;height:44px;border-radius:50%;border:2px solid rgba(255,255,255,.55);background:rgba(12,20,32,.66);color:#fff;font-size:19px;cursor:pointer;backdrop-filter:blur(6px)}
#mb-mic-dot{position:absolute;top:3px;right:3px;width:11px;height:11px;border-radius:50%;background:#5a6a7a;border:1.5px solid #fff}
#mb-mic.on #mb-mic-dot{background:#ff2233;box-shadow:0 0 10px #ff2233;animation:mbMicPulse .8s ease-in-out infinite}
#mb-mic.err #mb-mic-dot{background:#ff9a2a}
@keyframes mbMicPulse{50%{transform:scale(1.35)}}
#mb-domain-ult{position:absolute;left:50%;bottom:118px;transform:translateX(-50%);z-index:12;display:none;border:2.5px solid #ff5a7a;background:linear-gradient(160deg,#3a0512,#14041f);color:#ffe9ee;border-radius:999px;padding:11px 22px;font-family:inherit;font-weight:900;font-size:17px;cursor:pointer;box-shadow:0 0 22px rgba(255,42,74,.75);animation:mbDomainPulse 1s ease-in-out infinite}
#mb-domain-ult.show{display:block}
@keyframes mbDomainPulse{50%{box-shadow:0 0 38px rgba(255,42,74,1);transform:translateX(-50%) scale(1.06)}}
@media (orientation:landscape) and (max-height:560px){
  #mb-stick{width:92px;height:92px;left:12px;bottom:12px}
  #mb-lact{left:12px;bottom:112px}
  #mb-practice{top:calc(env(safe-area-inset-top,0px) + 64px);width:min(62vw,520px)}
  #mb-top{transform:scale(.82);transform-origin:top center}
  #mb-obj{display:none}
  #mb-domain-ult{bottom:84px;padding:8px 16px;font-size:14px}
}
#mb-lact>button{position:relative;flex:none}
#mb-jump,#mb-gather,#mb-land,#mb-run{width:var(--btn);height:var(--btn);border-radius:50%;border:2px solid rgba(255,255,255,.9);font-size:14px;box-shadow:0 3px 0 rgba(30,80,40,.45),inset 0 1px 0 #fff,0 5px 10px rgba(0,0,0,.2);touch-action:none;padding:0;color:#123;background:radial-gradient(circle at 36% 30%,#ffffff,#c6f5c0 55%,#6fd36a);display:flex;align-items:center;justify-content:center;backdrop-filter:blur(5px)}
#mb-run{background:radial-gradient(circle at 36% 30%,#ffffff,#d8f0ff 55%,#5fb6e8)}
#mb-run.on{transform:scale(1.1);box-shadow:0 0 0 3px rgba(127,224,255,.75),0 0 20px #7fe0ff}
#mb-melee{position:relative;width:var(--melee);height:var(--melee);border-radius:50%;border:2px solid rgba(255,255,255,.92);font-size:16px;touch-action:none;padding:0;color:#4a2410;background:radial-gradient(circle at 36% 30%,#ffffff,#ffe2c2 52%,#ff9f5a);box-shadow:0 3px 0 rgba(150,70,20,.45),inset 0 1px 0 #fff,0 5px 10px rgba(0,0,0,.22);display:flex;align-items:center;justify-content:center;backdrop-filter:blur(5px)}
#mb-melee small{position:absolute;left:0;right:0;bottom:2px;font-size:7px;font-weight:900;pointer-events:none}
#mb-melee:active{filter:brightness(1.12)}
#mb-melee.tap{animation:mbTap .26s ease-out}
#mb-melee.off{filter:grayscale(.5) brightness(.85)}
#mb-melee .chg{position:absolute;inset:-5px;border-radius:50%;pointer-events:none;opacity:0;background:conic-gradient(#ffd27a calc(var(--ch,0)*1turn),rgba(255,255,255,.12) 0);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));transition:opacity .1s}
#mb-melee.chg .chg{opacity:1}
#mb-melee.chg{box-shadow:0 0 0 3px rgba(255,210,122,.55),0 0 20px rgba(255,160,60,.85)}
#mb-melee.full{box-shadow:0 0 0 4px #fff,0 0 26px #ffd27a}
#mb-skill.armed{outline:3px solid #ffe28a;outline-offset:3px}
#mb-acts button{position:relative}
#mb-acts button small{position:absolute;left:0;right:0;bottom:1px;font-size:6px;font-weight:900;pointer-events:none;opacity:.82;line-height:1}
#mb-find small{font-size:6px}
#mb-up,#mb-down{width:var(--btn);height:var(--btn);border-radius:50%;border:2px solid rgba(255,255,255,.9);font-size:13px;touch-action:none;padding:0;color:#123;background:radial-gradient(circle at 36% 30%,#ffffff,#d8ecff 55%,#8fc4ff);display:flex;align-items:center;justify-content:center;position:relative;backdrop-filter:blur(5px)}
#mb-down{background:radial-gradient(circle at 36% 30%,#ffffff,#ffe6b0 55%,#ffb64a)}
#mb-up small,#mb-down small{position:absolute;left:0;right:0;bottom:2px;font-size:7px;font-weight:900;pointer-events:none}
#mb-altimeter{position:absolute;right:6px;top:20%;width:56px;text-align:center;z-index:6;display:flex;flex-direction:column;align-items:center;gap:3px;pointer-events:none;color:#fff;text-shadow:0 1px 4px rgba(0,20,50,.7);font-size:10px;font-weight:900}
#mb-altimeter .track{position:relative;width:8px;height:28vh;border-radius:99px;background:rgba(10,25,55,.45);border:1px solid rgba(255,255,255,.55);overflow:hidden}
#mb-alt-fill{position:absolute;left:0;right:0;bottom:0;height:0%;background:linear-gradient(to top,#7fe0ff,#c9a6ff,#ffd34d)}
#mb-altimeter em{position:absolute;left:0;right:0;height:1px;background:rgba(255,255,255,.7)}
#mb-land{background:radial-gradient(circle at 36% 30%,#ffffff,#ffe6b0 55%,#ffb64a);box-shadow:0 3px 0 rgba(150,90,20,.5),inset 0 1px 0 #fff,0 5px 10px rgba(0,0,0,.2)}
#mb-land:active{transform:translateY(2px)}
#mb-land small,#mb-gather small,#mb-jump small{position:absolute;left:0;right:0;bottom:2px;font-size:7px;font-weight:900;pointer-events:none}
#mb-gather{background:radial-gradient(circle at 36% 30%,#ffffff,#e4d4ff 55%,#9b78ff);box-shadow:0 3px 0 rgba(70,40,150,.5),inset 0 1px 0 #fff,0 6px 12px rgba(0,0,0,.22)}
#mb-jump small,#mb-gather small{position:absolute;left:0;right:0;bottom:3px;font-size:7.5px;font-weight:900;pointer-events:none}
#mb-jump:active{transform:translateY(2px)}
#mb-gather.on{transform:scale(1.08);box-shadow:0 0 0 3px rgba(190,150,255,.7),0 0 22px #b98cff}
#mb-fly.mode{background:radial-gradient(circle at 36% 30%,#ffffff,#9fe0ff 55%,#3f9bff)}
#mb-fly{position:relative;width:var(--btn);height:var(--btn);border-radius:50%;border:2px solid rgba(255,255,255,.9);background:radial-gradient(circle at 36% 30%,#ffffff,#bfe6ff 55%,#7fb8ff);font-size:15px;z-index:8;box-shadow:0 3px 0 rgba(40,90,160,.45),inset 0 1px 0 #fff,0 5px 10px rgba(0,0,0,.2);touch-action:none;padding:0;color:#123;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(5px)}
#mb-fly small{position:absolute;left:0;right:0;bottom:3px;font-size:7.5px;font-weight:900;pointer-events:none}
#mb-fly.gesture{animation:mbWing .5s ease-out}
@keyframes mbWing{0%{transform:scale(1)}45%{transform:scale(1.16) translateY(-4px)}100%{transform:scale(1)}}
#mb-xh{position:absolute;left:50%;top:50%;width:24px;height:24px;margin:-12px 0 0 -12px;border:2px solid rgba(255,255,255,.95);border-radius:50%;display:none;z-index:6;pointer-events:none;box-shadow:0 0 7px #000a,inset 0 0 7px #0005;will-change:transform;transition:border-color .12s,box-shadow .12s}
#mb-xh::before{content:'';position:absolute;left:50%;top:-7px;width:2px;height:38px;margin-left:-1px;background:linear-gradient(180deg,rgba(255,255,255,.95) 0 6px,transparent 6px 32px,rgba(255,255,255,.95) 32px);box-shadow:0 0 4px #0008}
#mb-xh::after{content:'';position:absolute;left:50%;top:50%;width:5px;height:5px;margin:-2.5px 0 0 -2.5px;background:#fff;border-radius:50%;box-shadow:0 0 4px #000}
#mb-xh.on{display:block}
#mb-xh.lock{border-color:#ff2a2a;box-shadow:0 0 14px #ff2a2a,inset 0 0 9px #ff2a2a99}
#mb-xh.lock::before{background:linear-gradient(180deg,#ff2a2a 0 6px,transparent 6px 32px,#ff2a2a 32px)}
#mb-xh.lock::after{background:#ff2a2a}
#mb-camhelp{position:absolute;inset:0;z-index:40;display:none;align-items:center;justify-content:center;background:rgba(6,12,20,.72);backdrop-filter:blur(3px)}
#mb-camhelp.on{display:flex}
#mb-camhelp .card{background:#fff8ea;color:#4a3424;border-radius:20px;padding:18px 18px 16px;width:min(90vw,360px);box-shadow:0 18px 40px rgba(0,0,0,.45)}
#mb-camhelp h3{margin:0 0 6px;font-size:18px}
#mb-camhelp p{margin:0 0 8px;font-size:13px;font-weight:800;line-height:1.5}
#mb-camhelp ol{margin:0 0 10px;padding-left:20px;font-size:12.5px;font-weight:700;line-height:1.6}
#mb-camhelp .b{display:block;width:100%;border:0;border-radius:13px;padding:12px;margin-top:7px;font-size:14.5px;font-weight:900;background:linear-gradient(160deg,#8fe08a,#4f9243);color:#fff;box-shadow:0 4px 0 #3a6c31}
#mb-camhelp .b.ghost{background:#fff1d4;color:#4a3424;box-shadow:0 4px 0 #ecd3a2}
#mb-fly .en{position:absolute;inset:-6px;border-radius:50%;pointer-events:none;background:conic-gradient(#7fe0ff calc(var(--en,1)*1turn),rgba(255,255,255,.15) 0);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px))}
#mb-fly.on{transform:scale(1.06);box-shadow:0 0 0 3px rgba(127,224,255,.7),0 0 22px #7fe0ff}
#mb-find{position:relative;width:var(--btn);height:var(--btn);border-radius:50%;border:2px solid rgba(255,255,255,.9);background:radial-gradient(circle at 36% 30%,#fff0f0,#ffb3b3 72%);font-size:13px;z-index:8;box-shadow:0 3px 0 rgba(140,40,40,.45),inset 0 1px 0 #fff,0 4px 9px rgba(0,0,0,.2);touch-action:none;padding:0;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(5px)}
#mb-find::after{content:'';position:absolute;inset:-5px;border-radius:50%;background:conic-gradient(#ff5a5a calc(var(--hold,0)*1turn),rgba(255,255,255,.14) 0);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));mask:radial-gradient(farthest-side,transparent calc(100% - 5px),#000 calc(100% - 4px));opacity:0;pointer-events:none;transition:opacity .1s}
#mb-find.hold::after{opacity:1}
#mb-find.on{background:radial-gradient(circle at 36% 30%,#ffffff,#ff8a8a 72%);box-shadow:0 0 0 3px rgba(255,120,120,.55),0 0 22px rgba(255,90,90,.8)}
#mb-find.on::before{content:'';position:absolute;inset:-4px;border-radius:50%;border:2px solid rgba(255,120,120,.9);animation:mbLock 1.7s ease-out infinite;pointer-events:none}
@keyframes mbLock{0%{transform:scale(.92);opacity:.9}100%{transform:scale(1.3);opacity:0}}
#mb-hide{position:absolute;left:50%;top:calc(96px + 36px);transform:translateX(-50%);z-index:8;display:none;align-items:center;gap:5px;border-radius:12px;padding:4px 9px;font-size:10.5px;font-weight:900;background:rgba(20,40,26,.62);border:1.5px solid rgba(160,255,190,.6);color:#dfffe8;backdrop-filter:blur(6px);pointer-events:none}
#mb-hide.on{display:flex;box-shadow:0 0 16px rgba(120,255,170,.45)}
#mb-arrow{position:absolute;z-index:9;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(255,90,90,.85);border:2px solid #fff;display:none;align-items:center;justify-content:center;font-size:20px;color:#fff;box-shadow:0 0 14px rgba(255,80,80,.8);pointer-events:auto}
#mb-arrow.on{display:flex}
#mb-arrow i{position:absolute;width:0;height:0;border-left:9px solid transparent;border-right:9px solid transparent;border-bottom:14px solid #fff;top:-12px;left:50%;margin-left:-9px;transform-origin:50% 35px}
#mb-bchg{position:absolute;z-index:6;transform:translate(-50%,-100%);font-size:12px;font-weight:900;color:#ffe0a0;text-shadow:0 1px 3px #000;pointer-events:none;display:none;white-space:nowrap}
#mb-bchg.on{display:block}
#mb-bchg div{width:64px;height:6px;margin:3px auto 0;border-radius:4px;background:rgba(0,0,0,.4);overflow:hidden}
#mb-bchg i{display:block;height:100%;background:linear-gradient(90deg,#ffb070,#ff4a4a)}
#mb-alt{position:absolute;right:10px;bottom:calc(var(--pad) + 94px);z-index:8;font-size:11px;font-weight:900;color:#dff6ff;text-shadow:0 1px 3px #000;pointer-events:none}
@media (max-width:520px){
  #mb-lact{left:16px;bottom:162px;gap:5px}
  #mb-alt{bottom:calc(var(--pad) + 86px);font-size:10px}
  #mb-fly small,#mb-jump small,#mb-gather small,#mb-land small{font-size:6.5px;bottom:1px}
}
/* 아주 좁은 폰(360px 이하): 한 단계 더 줄여 조이스틱과 겹치지 않게 */
@media (max-width:400px){
  #mb{--btn:27px;--basic:36px;--skill:48px;--melee:33px;--pad:6px}
  #mb-acts button small{display:none}
  #mb-stick{width:100px;height:100px}
  #mb-lact{bottom:132px;left:14px;gap:4px}
}
/* 💥 피격 연출: 화면 가장자리 섬광·비네트 (강한 타격·피폭) */
#mb-hitv{position:absolute;inset:0;z-index:7;pointer-events:none;opacity:0;box-shadow:inset 0 0 90px 24px rgba(255,236,180,.75);transition:opacity .18s}
/* 🖐️ 왼손 모드 — 잡는 손 엄지에 맞춰 아래 조작부를 좌우로 뒤집어요(수평 미러).
   오른손 모드(기본): 조이스틱 왼쪽 · 스킬/액션 오른쪽 → 왼손 모드: 조이스틱 오른쪽 · 스킬/액션 왼쪽 */
#mb.left #mb-stick{left:auto;right:22px}
#mb.left #mb-lact{left:auto;right:22px;flex-direction:row-reverse}
/* 스킬·액션 판은 2열이라 그리드 방향을 뒤집어야 한 칸 한 칸이 정확히 거울처럼 놓여요 */
#mb-energy{display:none;position:relative;width:var(--basic);height:var(--basic);border-radius:50%;border:2px solid rgba(255,255,255,.92);font-size:18px;z-index:8;touch-action:none;padding:0;align-items:center;justify-content:center;color:#2a1a5a;background:radial-gradient(circle at 36% 30%,#ffffff,#e6dcff 55%,#b79cff);box-shadow:0 3px 0 rgba(70,40,140,.4),inset 0 1px 0 #fff}
#mb-energy small{position:absolute;left:0;right:0;bottom:4px;font-size:7.5px;font-weight:900;opacity:.85}
#mb.sky #mb-energy{display:flex}
#mb.sky #mb-ward,#mb.sky #mb-skill,#mb.sky #mb-slow,#mb.sky #mb-melee,#mb.sky #mb-domain-ult,#mb.sky #mb-radar,#mb.sky #mb-obj,#mb.sky #mb-practice{display:none!important}
#mb.sky #mb-acts{grid-template-columns:repeat(2,var(--btn))}
#mb.sky .mb-sub{display:none}
#mb.left #mb-dock{right:auto;left:var(--pad);flex-direction:row-reverse}
#mb.left #mb-skills{direction:rtl}
#mb.left #mb-acts{direction:rtl}
#mb.left #mb-alt{right:auto;left:10px;text-align:left}
#mb.left #mb-palette{right:auto;left:0}
/* 왼손 모드에서는 조작부가 좌우로 뒤집히니 미니 가이드도 오른쪽으로 */
#mb.left #mb-gestguide{left:auto;right:12px}
#mb.left #mb-gestguide.moved{left:auto;right:auto}
@media (max-width:520px){
  #mb.left #mb-lact{right:16px}
}
`;

/* ══════════════════════ 상태 ══════════════════════ */
const B = {
  open: false, ready: false, over: false,
  scene: null, camera: null, renderer: null, arena: null, vfx: null, hands: null,
  hero: null, bot: null,
  player: null, enemy: null,
  buildings: [], projectiles: [], holes: [], timers: [], intents: [],
  keys: {}, joy: { x: 0, z: 0, active: false, id: null },
  target: null, lockId: '',
  skills: skillsFor('mage'), botSkills: skillsFor('warrior'),
  cds: [0, 0, 0, 0], botCds: [0, 0, 0, 0], gcd: 0, wardOn: false,
  time: CFG.timeLimit, raf: 0, last: 0, shake: 0,
  camYaw: 0, lookYaw: 0, lookPitch: 0, faceYaw: 0, facePitch: 0, freeYaw: Math.PI, zoom: ZOOM.def,
  aimOn: false, aimPos: null, aimMark: null, nightLight: null, pull: null,
  aimRet: { x: 0, y: 0, tx: 0, ty: 0 },   // v76 오른손/새끼손가락으로 움직이는 스나이프 십자선(-1..1)
  cls: 'mage', enemyCls: 'warrior', colorIdx: 0, result: '',
  pressed: -1, handOn: false, hitFlash: 0,
  lite: false, dpr: 1, dprMax: 1.6, frameMs: 16, perfT: 0, hudT: 0, barT: 0, hudDirty: true,
  errors: 0, lastErr: '', leap: null, handMode: 'right',
  chg: null, chgFull: false, dashCd: 0, combo: 0, comboAt: 0, hitstop: 0, castSlowUntil: 0, castSlowCd: 0, slowUntil: 0, slowCdUntil: 0, upBtn: false, downBtn: false,
  lookS: 0, faceS: 0, pitchS: 0,
  basicCd: 0, basicChg: null, lastBasic: null, insideCam: false, depthOverride: null,
  lockDmg: 0, lockHits: 0, lockDmgAt: 0, handDepth: 0,
  skillSlot: 0, melee: null, meleeStage: 0, meleeCd: 0, meleeChg: null,
  runBtn: false, runKey: false, slam: null,
  smokes: [], wardAt: 0, parries: 0, inSmoke: false,
  // 🖐️ 손 조작 자동 시작(기본 켜짐) 상태
  handAutoDone: false, handSkip: false, handRetry: false, handRetryFn: null, handAutoT: 0, camQuiet: false, camNote: null,
  // 🎥 인칭 전환: fpK = 1인칭으로 녹아드는 정도(0=3인칭 … 1=1인칭) · handLook = 🤙 손 시선의 마지막 각도
  fpK: 0, handLook: null,
  // ✋ 왼쪽 위 통합 컨트롤 패널이 펼쳐져 있는지 (들어올 때는 항상 접힌 상태)
  panelOpen: false,
  practice: false, skyClash: false, noTouch: null, noTouchMove: { x: 0, z: 0, vert: 0, active: false }, noTouchGather: false, voice: null, voiceOn: false, voidCd: 0, konCd: 0, sinkCd: 0, slashCd: 0, skin: null,   // 🎯 기술 연습장 · 🎙️ 음성 공격 · 🌑 공허의 움켜쥠
};

// 0~5는 팟 게임 시작 화면 색과 같아요. 6~9는 밝은 바닥에서도 또렷한 진한 색
export const PLAYER_COL = [0xffd34d, 0xff8fb8, 0x7fd0ff, 0x8fe08a, 0xb99cff, 0xff9f5a, 0x2f6fe0, 0xd23a4a, 0x22995a, 0x2a2f3d];
// 👁 찾기 버튼의 길게 누르기 상태 (DOM 핸들러와 키보드가 같이 써요)
const findHold = { at: 0, raf: 0, down: null, up: null };
/* ✨ 통합 스킬 슬롯의 길게 누르기 상태 */
const skillHold = { t0: 0, pid: null, open: false, timer: 0, hover: -1 };
function foeName() { return netOn() ? (B.net.peerNick || '친구') : isDemonStage(B.story) ? DEMON_STAGES[B.story].name : B.story===1 ? '그림자 기사' : B.skyClash ? `1대1 하늘 ${CLASS_LABEL[B.enemyCls]}` : (B.practice?`AI ${CLASS_LABEL[B.enemyCls]}`:`${B.stage||1}단계 ${stageForm().name}`); }
function foeIcon() { return netOn() ? '👥' : isDemonStage(B.story) ? DEMON_STAGES[B.story].em : '🤖'; }
const demonInfo = () => isDemonStage(B.story) ? DEMON_STAGES[B.story] : null;   // v86 10배 마왕 판정·조준 높이
const unitAimY = (u) => (u === B.enemy && demonInfo()) ? demonInfo().chestY : 1.05 + (u.air || 0);
function netOn() { return !!(B.net && !B.net.fallback); }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

/* 🎨 화질 단계: auto(기기에 맞춰 자동) · high(고) · mid(중) · low(저) — 준비 창에서 고르고 기억해요 */
export const GFX_KEY = 'mb-gfx';
export function getGfx() {
  const q = new URLSearchParams(location.search).get('gfx');
  if (['auto', 'high', 'mid', 'low'].includes(q)) return q;
  // 🎨 공통 품질(farm-quality): 가볍게→low, 고품질→high(터치 기기는 속도 위해 auto 상한), 자동→auto
  try {
    const fq = localStorage.getItem('farm-quality');
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
    if (fq === 'light') return 'low';
    if (fq === 'high') return coarse ? 'auto' : 'high';
    if (fq === 'auto') return 'auto';
    const v = localStorage.getItem(GFX_KEY);
    return ['auto', 'high', 'mid', 'low'].includes(v) ? v : 'auto';
  } catch (e) { return 'auto'; }
}
export function setGfx(v) {
  try {
    localStorage.setItem(GFX_KEY, v);
    localStorage.setItem('farm-quality', v === 'low' ? 'light' : v === 'high' ? 'high' : 'auto');
  } catch (e) { }
}
export function getFpsShow() { try { return new URLSearchParams(location.search).get('fps') === '1' || localStorage.getItem('mb-fps') === '1'; } catch (e) { return false; } }
export function setFpsShow(on) { try { localStorage.setItem('mb-fps', on ? '1' : '0'); } catch (e) { } }
// 단계별 세부값: 그림자 · 해상도 상한 · 이펙트 품질(vfx Q) · 떠다니는 빛가루 수
function gfxTier(gfx, lite) {
  if (gfx === 'high') return { lite: false, shadow: true, dpr: 2, q: 2, motes: 220, label: '고' };
  if (gfx === 'mid') return { lite: false, shadow: false, dpr: 1.6, q: 1, motes: 80, label: '중' };
  if (gfx === 'low') return { lite: true, shadow: false, dpr: 1.15, q: 0, motes: 40, label: '저' };
  return lite ? { lite: true, shadow: false, dpr: 1.85, q: 1, motes: 70, label: '자동·선명' }   // v83 모트는 인스턴스라 가볍게 늘려 공기감↑   // v65 화질: 모바일도 선명하게(픽셀 예산+자동 하향으로 성능 캡)
    : { lite: false, shadow: true, dpr: 2, q: 1, motes: 160, label: '자동·고' };
}

function isLite() {
  const q = new URLSearchParams(location.search);
  if (q.get('hq') === '1') return false;
  if (q.get('lite') === '1') return true;
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1100);
  const lowMem = (navigator.deviceMemory || 8) <= 4;
  return mobile || lowMem || window.innerWidth < 900;
}

/* 오류 한 번이 게임 전체(특히 이동)를 멈추지 않게: 부분별로 감싸고 조용히 세요 */
function safe(tag, fn) {
  try { return fn(); } catch (e) {
    B.errors++; B.lastErr = `${tag}: ${(e && e.message) || e}`;
    return undefined;
  }
}

/* ══════════════════════ DOM ══════════════════════ */
function ensureDom() {
  if (el('mb')) return;
  const style = document.createElement('style');
  style.id = 'mb-style';
  style.textContent = STYLE;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.id = 'mb';
  root.className = 'hidden';
  root.innerHTML = `
    <canvas id="mb-canvas"></canvas><canvas id="mb-notouch" aria-hidden="true"></canvas>
    <div id="mb-top">
      <div class="mb-hpwrap p"><div class="mb-name"></div><div class="mb-hp"><i></i><b></b></div><div class="mb-ki"><i></i><b></b></div><div class="mb-sub"></div></div>
      <div id="mb-timer">3:30</div>
      <div class="mb-hpwrap e"><div class="mb-name">🤖 AI</div><div class="mb-hp"><i></i><b></b></div><div class="mb-ki"><i></i><b></b></div><div class="mb-sub"></div></div>
    </div>
    <div id="mb-obj"></div>
    <div id="mb-practice" aria-label="기술 연습">
      <div id="mb-practice-head"><button id="mb-practice-drag" type="button" title="끌어서 메뉴바 이동">⠿ 기술·캐릭터</button><button id="mb-practice-fold" type="button" aria-expanded="true" title="메뉴바 접기·펼치기">접기 ▾</button></div>
      <div class="prow">
        <button data-pcls="mage">🧙 마법사</button><button data-pcls="archer">🏹 궁수</button><button data-pcls="warrior">⚔️ 전사</button>
        <button id="mb-barrier" title="결계 — 3.5초 무적 방어막 (음성 “결계”)">🛡️ 결계</button>
        <button id="mb-void" title="공허의 움켜쥠 (5키 · 음성 “움켜쥐어”)">🌑 5 움켜쥠</button>
        <button id="mb-kon" title="콘 — 차원 여우 궁극기 (6키 · 음성 “콘”)">🦊 6 콘</button>
        <button id="mb-sink" title="싱크홀 (7키 · 음성 “싱크홀”)">🕳️ 7 싱크홀</button>
        <button id="mb-slash" title="베기 — 건물 4조각 (8번)">🗡️ 8 베기</button><button id="mb-apt" title="아파트 낙하 (9번)">🏢 9 아파트</button><button id="mb-tidal" title="차원 파도 (10번)">🌊 10 파도</button><button id="mb-rune" title="룬 빔 (11번)">🔮 11 룬 빔</button><button id="mb-firewave" title="화염 파도 (12번)">🔥 12 화염 파도</button><button id="mb-terra" title="지형 가르기 (13번)">🌍 13 지형</button><button id="mb-shadow" title="그림자 이동 (18번 · 스토리 1장 해금, 연습 미리보기)">🌑 18 그림자</button>
      </div>
      <div class="prow">
        <button id="mb-p1" title="1번 불꽃 (빨강)">🔥 1 불꽃</button><button id="mb-p2" title="2번 얼음">❄️ 2 얼음</button><button id="mb-p3" title="3번 운석">☄️ 3 운석</button><button id="mb-p4" title="4번 블랙홀">🌀 4 블랙홀</button>
        <button id="mb-pslow" title="슬로우 — 날아오는 공격을 스킬로 잘라내요">🐌 슬로우</button><button id="mb-pdomain" title="영역전개">💀 영역전개</button>
      </div>
      <div class="prow">
        <button id="mb-skin" title="보라 트윈테일·흰 드레스 스킨 켜기/끄기">👧 스킨</button>
        <button id="mb-reset-bld" title="건물 다시 세우기">🏢 건물 리셋</button>
        <button id="mb-book-btn">🔟 스킬 10</button>
      </div>
    </div>
    <div id="mb-voicebar" style="display:none"><span id="mb-voicetxt"></span><button id="mb-cmd-btn" type="button" aria-expanded="false" style="display:none">📋</button></div>
    <button id="mb-domain-ult" type="button" title="영역전개 — 기 칸 4개 다에서만 (음성 “영역전개”)">💀 영역전개</button>
    <div id="mb-cmdlist" aria-label="음성 명령 목록"></div>
    <div id="mb-book" class="hidden"><div class="card"><h3>🔟 핵심 스킬 14종</h3><p>음성은 “결계”, “1번”부터 “13번”, “영역전개”라고 외치세요. 같은 스킬은 쿨타임 3~4초 동안 다시 못 써요. 탭하면 바로 발동, 연습장에서는 쿨타임이 없어요.</p><div id="mb-book-grid"></div><button id="mb-book-close">닫기</button></div></div>
    <div id="mb-radar"><canvas id="mb-radar-cv"></canvas></div>
    <div id="mb-altimeter" aria-hidden="true"><b id="mb-alt-num">0m</b><div class="track"><i id="mb-alt-fill"></i><em style="bottom:7%"></em><em style="bottom:23%"></em><em style="bottom:50%"></em></div><span id="mb-alt-zone">마을 위</span></div>
    <div id="mb-bars"></div>
    <div id="mb-nums"></div>
    <div id="mb-pullind" aria-hidden="true"><i class="ln"></i><i class="dot"></i></div>
    <div id="mb-pullhud" aria-hidden="true"><b>🎯</b> <span>0m</span><small>당겨서 사거리 · 떼면 발사</small></div>
    <div id="mb-foeplate"><b>🤖 AI</b><span id="mb-foedist"></span><div><i></i></div></div>
    <div id="mb-dim"></div><div id="mb-flash"></div><div id="mb-konred"></div>
    <div id="mb-hitv"></div>
    <div id="mb-stick"><i></i></div>
    <div id="mb-dock">
      <div id="mb-acts">
        <button id="mb-run" title="달리기 — 누르고 있는 동안 빠르게 (Shift)">🏃<small>달리기</small></button>
        <button id="mb-jump" title="점프 (Space) — 공중에서 ⚡를 누르면 내려찍기!">🦘<small>점프</small></button>
        <button id="mb-fly" title="톡 누르면 비행 모드 · 다시 누르면 착륙 · 꾹 누르면 더 높이 (E)"><span class="en"></span>🪽<small>날기</small></button>
        <button id="mb-ward" title="결계 (Q)">🛡️<small>결계</small></button>
        <button id="mb-skill" title="스킬 — 톡 누르면 발동 · 누른 채 당기면 사거리 조준 후 발사 · 가만히 길게 누르면 4개 중 골라요 (1~4)"><span class="em">🔥</span><span class="nm">화염</span><span class="kc">⚡5</span><span class="cd"></span></button>
        <button id="mb-slow" title="슬로우 (Y) — 날아오는 스킬을 늦추고, 스킬로 되받아쳐 부수세요">🐌<small>슬로우</small><span class="cd"></span></button>
        <div id="mb-palette"></div>
      </div>
      <div id="mb-cast">
        <button id="mb-energy" title="🔮 에너지파 — 양손 모아 차징 빔 (11번 · 음성 “11번”)">🔮<small>에너지파</small></button>
        <button id="mb-melee" title="🐾 때리기 — 톡 누르면 연속 할퀴기 · 꾹 누르면 강타 (R)"><span class="chg"></span>🐾<small>때리기</small></button>
      </div>
      <div id="mb-skillwrap">
        <button id="mb-basic" title="⚡ 졸트라크 — 톡=하늘색 빔, 길게=차징 대폭발 (B)"><span class="en2"></span><span id="mb-basic-em">⚡</span><small id="mb-basic-label">졸트라크</small></button>
        <button id="mb-gather" title="꾹 누르면 기를 모아요 (G)">🔋<small>기모으기</small></button>
        <button id="mb-dash" title="대시 (V) — 가장 많이 쓰는 버튼이라 오른엄지 자리 · 공중에서는 빠르게 날아가요">💨<small>대시</small><span class="cd"></span></button>
      </div>
    </div>
    <div id="mb-lact">
      <button id="mb-up" title="상승 — 누르는 동안 하늘 끝까지 (음성 “올라가”)">▲<small>상승</small></button>
      <button id="mb-down" title="하강 — 누르는 동안 급강하 (음성 “내려가”)">▼<small>하강</small></button>
      <button id="mb-land" title="빠른 착륙 — 공중에서 누르면 바로 내려와요 (H)">🛬<small>착륙</small></button>
      <button id="mb-mic" title="음성 공격 — 결계, 1번부터 13번, 영역전개"><i id="mb-mic-dot"></i>🎙️</button>
    </div>
    <div id="mb-charge"><b></b><div><i></i></div><small></small></div>
    <div id="mb-combo"></div>
    <div id="mb-arrow" title="상대 쪽"><i></i>⚔</div>
    <div id="mb-bchg"><span></span><div><i></i></div></div>
    <div id="mb-alt"></div>
    <div id="mb-hide">🏠 은신 중</div>
    <div id="mb-xh"></div>
    <div id="mb-camhelp"><div class="card">
      <h3>📷 카메라 허용이 필요해요</h3><p id="mb-camhelp-msg"></p><ol id="mb-camhelp-steps"></ol>
      <button class="b" id="mb-camretry">다시 시도</button>
      <button class="b ghost" id="mb-camclose">카메라 없이 버튼으로 놀게요</button>
    </div></div>
    <div id="mb-hubcol">
      <button id="mb-hub" type="button" aria-expanded="false" aria-controls="mb-panel" title="손 조작 · 화면 설정 (누르면 펼쳐져요)"><span class="ic">✋</span><span class="st">OFF</span><span class="dot"></span><span class="car">▾</span></button>
      <div id="mb-video-wrap"><video id="mb-video" playsinline muted autoplay></video><canvas id="mb-handdraw" width="320" height="180"></canvas></div>
      <div id="mb-panel">
        <div class="mb-grip" data-drag="mb-hubcol" title="끌어서 옮기기">⠿ 끌어 옮기기</div>
        <button id="mb-handtoggle" type="button">✋ 손 조작 켜기</button>
        <div class="g2">
          <button id="mb-fp" type="button" title="1인칭 시점 (P)">👤 1인칭</button>
          <button id="mb-face" type="button" class="hide">👁️ 얼굴 시선</button>
          <button id="mb-look" type="button" title="시선을 처음 방향으로">🎥 시선 처음</button>
          <button id="mb-sound" type="button" title="효과음 켜기/끄기" aria-pressed="true">🔊 소리</button>
          <button id="mb-calm" type="button" title="소리·효과 밀도 단계 (조용히/보통/화려하게)">🔉 보통</button>
          <button id="mb-manga" type="button" title="만화 의성어 글자 켜기/끄기">📖 의성어 켬</button>
        </div>
        <div class="sect">🏃 이동 속도</div>
        <div class="g3" role="group" aria-label="이동 속도">
          <button type="button" data-speed="slow">느리게</button>
          <button type="button" data-speed="normal">보통</button>
          <button type="button" data-speed="fast">빠르게</button>
        </div>
        <button id="mb-hand" type="button" title="누르면 왼손·오른손 모드를 바꿔요 (L)" aria-pressed="false">🖐️ 오른손 모드</button>
        <div class="sect">🖐️ 손 기술 가이드</div>
        <button id="mb-gg-show" type="button" title="손 기술 가이드를 보이거나 가려요">🖐️ 가이드 가리기</button>
        <div class="g3" id="mb-gg-op" role="group" aria-label="가이드 투명도">
          <button type="button" data-op="0.45">연하게</button>
          <button type="button" data-op="0.72">보통</button>
          <button type="button" data-op="1">진하게</button>
        </div>
        <div id="mb-handcard"></div>
      </div>
    </div>
    <div id="mb-gestguide">
      <div id="mb-gg-head">
        <button id="mb-gg-tog" type="button" aria-expanded="true" title="손 기술 가이드 접기 · 펴기"><span class="ic">🖐️</span><b>손 기술</b><span class="car">▾</span></button>
        <button id="mb-gg-x" type="button" title="가이드 가리기 (왼쪽 ✋ 패널에서 다시 켜요)">✕</button>
      </div>
      <ul id="mb-gg-list">${GEST_GUIDE.map(([em, txt]) => `<li><em>${em}</em><span>${txt}</span></li>`).join('')}</ul><div id="mb-finger-set"></div>
    </div>
    <button id="mb-exit">✕</button>
    <div id="mb-zoom"><button id="mb-zoomin" title="카메라 가까이 (두 손가락으로 벌려도 돼요) — 끝까지 당기면 1인칭">🔍+</button><span id="mb-zoomlv">보통</span><button id="mb-zoomout" title="카메라 멀리 (두 손가락으로 오므려도 돼요)">🔍−</button><button id="mb-view" type="button" title="시점 바꾸기 (P) — 🔍+로 더 당기면 1인칭, 🔍−로 3인칭">👤 1인칭</button></div>
    <div id="mb-toast"></div>
    <div id="mb-fps"></div>
    <div id="mb-wait"></div>
    <div id="mb-over"><div class="card">
      <div style="font-size:40px" id="mb-over-em">🏆</div>
      <h2 id="mb-over-title">승리!</h2>
      <p id="mb-over-sub"></p>
      <button class="b" id="mb-again">다시 싸우기</button>
      <button class="b ghost" id="mb-back">마을로 돌아가기</button>
    </div></div>
    <div id="mb-load"><div class="spin"></div>마법 투기장을 세우는 중…</div>`;
  document.body.appendChild(root);

  // 🖐️ 왼쪽 위 통합 컨트롤(✋ 버튼 → 반투명 패널) + 손 기술 가이드(접기 · 끌어 옮기기 · 가리기 · 투명도)
  (function initLeftUi() {
    const gg = el('mb-gestguide'), hub = el('mb-hub'), panel = el('mb-panel');
    if (!gg || !hub || !panel) return;
    const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
    const readNum = (k, d) => { try { const s = localStorage.getItem(k); const v = Number(s); return (s !== null && Number.isFinite(v)) ? v : d; } catch (e) { return d; } };

    /* ― 상태 (기기별로 기억) ― */
    let fold = true;   // 기본 접힘 — 작은 버튼만 보여 시야 확보
    try { const v = localStorage.getItem(GG_KEY); if (v !== null) fold = v === '1'; } catch (e) { }
    if (window.innerHeight <= 620) fold = true;      // 가로로 눕힌 폰은 시야를 위해 접힌 채로
    let hidden = false;
    try { hidden = localStorage.getItem(GG_HIDE) === '1'; } catch (e) { }
    let op = clamp(readNum(GG_OP, GG_OP_DEF), 0.3, 1);
    let pos = null;
    try { const p = JSON.parse(localStorage.getItem(GG_POS) || 'null'); if (p && Number.isFinite(p.l) && Number.isFinite(p.t)) pos = p; } catch (e) { }

    /* ― 화면 밖으로 나가지 않게 자리 고정 (위쪽은 체력판 아래부터, 양옆·아래는 4px 여백) ― */
    function placeGuide(l, t, opts = {}) {
      const root = el('mb'); if (!root) return null;
      const rr = root.getBoundingClientRect();
      const w = gg.offsetWidth, h = gg.offsetHeight;
      if (!w || !h) return null;             // 아직 화면에 안 올라왔으면 나중에(open) 다시 맞춰요
      const minY = Math.round((el('mb-top') ? el('mb-top').getBoundingClientRect().bottom : 0) + 4);
      const L = Math.round(clamp(l, 4, Math.max(4, rr.width - w - 4)));
      const T = Math.round(clamp(t, minY, Math.max(minY, rr.height - h - 4)));
      gg.classList.add('moved');
      gg.style.left = L + 'px'; gg.style.top = T + 'px';
      gg.style.right = 'auto'; gg.style.bottom = 'auto';
      if (opts.save) { pos = { l: L, t: T }; save(GG_POS, JSON.stringify(pos)); }
      return { l: L, t: T };
    }
    function restorePos() {
      if (!pos) return;
      gg.style.left = ''; gg.style.top = ''; gg.style.right = ''; gg.style.bottom = '';
      placeGuide(pos.l, pos.t);
    }

    /* ― 펼친 패널이 목표 줄(#mb-obj)을 가리지 않게, 필요하면 그 아래로 내려요 ― */
    function placePanel() {
      if (!panel.classList.contains('on')) return;
      panel.style.marginTop = '0px';
      const obj = el('mb-obj'); if (!obj) return;
      const pr = panel.getBoundingClientRect(), or = obj.getBoundingClientRect();
      const ox = Math.min(pr.right, or.right) - Math.max(pr.left, or.left);
      if (ox > 0 && pr.top < or.bottom + 6 && pr.bottom > or.top) panel.style.marginTop = Math.round(or.bottom + 6 - pr.top) + 'px';
    }
    function setPanel(open) {
      B.panelOpen = !!open;
      panel.classList.toggle('on', B.panelOpen);
      hub.classList.toggle('open', B.panelOpen);
      hub.setAttribute('aria-expanded', B.panelOpen ? 'true' : 'false');
      hub.title = B.panelOpen ? '설정 접기' : '손 조작 · 화면 설정 (누르면 펼쳐져요)';
      if (B.panelOpen) { paint(); placePanel(); }
      return B.panelOpen;
    }
    B.setPanel = setPanel;
    B.placePanel = placePanel;

    /* ― 가이드·허브 표시를 한 곳에서 그림 ― */
    function paint() {
      gg.classList.toggle('fold', fold);
      gg.classList.toggle('on', !!(B.hands && B.hands.on));
      gg.classList.toggle('gone', hidden);
      gg.style.setProperty('--gg-op', String(op));
      const tog = el('mb-gg-tog');
      if (tog) {
        tog.setAttribute('aria-expanded', fold ? 'false' : 'true');
        tog.title = fold ? '손 기술 가이드 펴기 (끌어서 옮길 수도 있어요)' : '손 기술 가이드 접기 (끌어서 옮길 수도 있어요)';
      }
      const show = el('mb-gg-show');
      if (show) {
        show.textContent = hidden ? '🖐️ 가이드 보이기' : '🖐️ 가이드 가리기';
        show.classList.toggle('off', hidden);
        show.setAttribute('aria-pressed', hidden ? 'false' : 'true');
      }
      panel.querySelectorAll('[data-op]').forEach((b) => b.classList.toggle('on', Math.abs(+b.dataset.op - op) < 0.02)); paintSpeed();
      hub.classList.toggle('on', !!(B.hands && B.hands.on));
      const st = hub.querySelector('.st'); if (st) st.textContent = (B.hands && B.hands.on) ? 'ON' : 'OFF';
    }
    B.paintGuide = paint;

    /* ✋ 허브: 톡 누르면 패널이 접히고 펴져요 */
    hub.addEventListener('pointerdown', (e) => e.stopPropagation());
    hub.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      setPanel(!B.panelOpen);
      buzz(HAPTIC.tap);
    });
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());

    /* 🖐️ 가이드 머리줄 = 접기/펴기 */
    const tog = el('mb-gg-tog');
    tog.addEventListener('pointerdown', (e) => e.stopPropagation());
    tog.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      fold = !fold;
      save(GG_KEY, fold ? '1' : '0');
      paint();
      if (pos) placeGuide(pos.l, pos.t);       // 접히면 높이가 줄어드니 다시 화면 안으로
      buzz(HAPTIC.tap);
    });
    /* ✕ = 가리기 (✋ 패널에서 언제든 다시) */
    const gx = el('mb-gg-x');
    gx.addEventListener('pointerdown', (e) => e.stopPropagation());
    gx.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      hidden = true; save(GG_HIDE, '1');
      paint();
      toast('🖐️ 손 기술 가이드를 가렸어요 · ✋ 패널에서 다시 볼 수 있어요', 1600);
      buzz(HAPTIC.tap);
    });
    el('mb-gg-show').addEventListener('click', () => {
      hidden = !hidden; save(GG_HIDE, hidden ? '1' : '0');
      paint(); restorePos();
      toast(hidden ? '🖐️ 손 기술 가이드를 가렸어요' : '🖐️ 손 기술 가이드를 보여요', 1100);
    });
    panel.querySelectorAll('[data-speed]').forEach((b) => b.addEventListener('click', () => { const m = setSpeedMode(b.dataset.speed); toast('🏃 속도 ' + SPEED_MODES[m].label, 900); }));
    panel.querySelectorAll('[data-op]').forEach((b) => b.addEventListener('click', () => {
      op = clamp(+b.dataset.op || GG_OP_DEF, 0.3, 1);
      save(GG_OP, String(op));
      paint();
      toast(`🖐️ 가이드 투명도 ${Math.round(op * 100)}%`, 800);
    }));

    /* 🖐️ 끌어서 옮기기 — 머리줄·목록 어디를 잡아도 (버튼 위는 빼고) 따라와요 */
    let drag = null;
    gg.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.target.closest('button')) return;      // 접기·✕ 버튼은 그대로 눌러요
      const r = gg.getBoundingClientRect();
      drag = { id: e.pointerId, ox: e.clientX - r.left, oy: e.clientY - r.top, moved: 0 };
      try { gg.setPointerCapture(e.pointerId); } catch (err) { }
      gg.classList.add('drag');
    });
    gg.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag.moved++;
      placeGuide(e.clientX - drag.ox, e.clientY - drag.oy);
    });
    const dragEnd = (e) => {
      if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.id)) return;
      const moved = drag.moved > 2;
      drag = null;
      gg.classList.remove('drag');
      try { gg.releasePointerCapture(e.pointerId); } catch (err) { }
      if (moved) { const r = gg.getBoundingClientRect(); placeGuide(r.left, r.top, { save: true }); buzz(HAPTIC.tap); }
    };
    gg.addEventListener('pointerup', dragEnd);
    gg.addEventListener('pointercancel', dragEnd);
    gg.addEventListener('lostpointercapture', dragEnd);

    window.addEventListener('resize', () => { if (pos) placeGuide(pos.l, pos.t); placePanel(); });

    B.restoreGuide = () => { if (pos) restorePos(); };   // 배틀 화면이 뜬 뒤 저장한 자리로
    setPanel(false);
    paint();
  })();

  // 🎯 연습장 메뉴바 — 접기/펼치기 + 끌어 이동(위치·상태 저장), 카메라 미리보기(왼쪽)와 겹치지 않는 오른쪽 기본 자리
  (function initPracticeUi() {
    const panel = el('mb-practice'), head = el('mb-practice-head'), foldBtn = el('mb-practice-fold'), vb = el('mb-voicebar');
    if (!panel || !head || !foldBtn) return;
    const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
    let fold = window.innerWidth <= 560;   // 폰은 기본 접힘으로 시야 확보
    try { const v = localStorage.getItem('mb-practice-fold'); if (v !== null) fold = v === '1'; } catch (e) { }
    let pos = null;
    try { const p = JSON.parse(localStorage.getItem('mb-practice-pos') || 'null'); if (p && Number.isFinite(p.l) && Number.isFinite(p.t)) pos = p; } catch (e) { }
    function clampPos(l, t) {
      const w = panel.offsetWidth || 200, h = panel.offsetHeight || 40;
      const reserve = window.innerHeight <= 560 ? 8 : 120; const maxT = Math.max(4, window.innerHeight - h - reserve);
      return { l: Math.round(clamp(l, 4, Math.max(4, window.innerWidth - w - 4))), t: Math.round(clamp(t, 4, maxT)) };
    }
    function paint() {
      panel.classList.toggle('fold', fold);
      const dragBtn = el('mb-practice-drag'); if (dragBtn) dragBtn.textContent = fold ? '⠿ 기술' : '⠿ 기술·캐릭터';
      foldBtn.textContent = fold ? '▸' : '접기 ▾';
      foldBtn.setAttribute('aria-expanded', fold ? 'false' : 'true');
    }
    function layout(topBottom) {
      if (!B.practice) { if (vb) { vb.style.left = ''; vb.style.width = ''; vb.style.transform = ''; } return; }
      if (pos) { const c = clampPos(pos.l, pos.t); pos = c; panel.style.left = c.l + 'px'; panel.style.top = c.t + 'px'; panel.style.right = 'auto'; panel.style.bottom = 'auto'; }
      else if (topBottom !== undefined) panel.style.top = Math.round(topBottom + 30) + 'px';
      // 가로모드/회전 뒤에도 화면 밖으로 나가지 않게 현재 위치를 다시 가둬요
      if (panel.offsetParent || panel.style.left) { const r = panel.getBoundingClientRect(); if (r.width) { const c = clampPos(r.left, r.top); if (Math.abs(c.l - r.left) > 1 || Math.abs(c.t - r.top) > 1) { panel.style.left = c.l + 'px'; panel.style.top = c.t + 'px'; panel.style.right = 'auto'; panel.style.bottom = 'auto'; if (pos) { pos = c; save('mb-practice-pos', JSON.stringify(pos)); } } } }
      if (vb) { vb.style.left = ''; vb.style.width = ''; vb.style.transform = ''; vb.style.top = ''; }   // 🎙️ 음성 버튼은 메뉴 접힘/이동과 무관하게 하단 중앙 고정
    }
    B.layoutPractice = layout;
    paint();
    foldBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    foldBtn.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      fold = !fold; save('mb-practice-fold', fold ? '1' : '0');
      paint();
      if (pos) { const c = clampPos(pos.l, pos.t); panel.style.left = c.l + 'px'; panel.style.top = c.t + 'px'; }
      requestAnimationFrame(() => layout());
      buzz(HAPTIC.tap);
    });
    let drag = null;
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('#mb-practice-fold')) return;
      e.preventDefault(); e.stopPropagation();
      const r = panel.getBoundingClientRect();
      drag = { id: e.pointerId, ox: e.clientX - r.left, oy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: 0 };
      try { head.setPointerCapture(e.pointerId); } catch (err) { }
      panel.classList.add('drag');
    });
    const onMove = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      e.preventDefault(); e.stopPropagation();
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) drag.moved++;
      if (!drag.moved) return;
      const c = clampPos(e.clientX - drag.ox, e.clientY - drag.oy);
      pos = c;
      panel.style.left = c.l + 'px'; panel.style.top = c.t + 'px'; panel.style.right = 'auto'; panel.style.bottom = 'auto';
    };
    head.addEventListener('pointermove', onMove);
    window.addEventListener('pointermove', onMove, { passive: false });
    const end = (e) => {
      if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.id)) return;
      const moved = drag.moved > 2; drag = null;
      panel.classList.remove('drag');
      try { head.releasePointerCapture(e.pointerId); } catch (err) { }
      if (moved) { const r = panel.getBoundingClientRect(); pos = clampPos(r.left, r.top); save('mb-practice-pos', JSON.stringify(pos)); panel.style.left = pos.l + 'px'; panel.style.top = pos.t + 'px'; buzz(HAPTIC.tap); }
    };
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('resize', () => requestAnimationFrame(() => layout()));
    window.addEventListener('orientationchange', () => setTimeout(() => layout(), 80));
  })();

  paintFingerSet();
  /* ⠿ 접기 칸 전부 드래그 이동 — 손 패널·모드 레일·음성 바·명령 목록 (자리 저장) */
  (function initDragPanels() {
    document.querySelectorAll('.mb-grip[data-drag]').forEach((grip) => {
      const box = el(grip.dataset.drag); if (!box) return;
      const key = 'mb-drag-' + grip.dataset.drag;
      try {
        const p = JSON.parse(localStorage.getItem(key) || 'null');
        if (p && Number.isFinite(p.l) && Number.isFinite(p.t)) { box.style.left = p.l + 'px'; box.style.top = p.t + 'px'; box.style.right = 'auto'; box.style.bottom = 'auto'; box.style.transform = 'none'; }
      } catch (e) { }
      let drag = null;
      grip.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        const r = box.getBoundingClientRect();
        drag = { id: e.pointerId, ox: e.clientX - r.left, oy: e.clientY - r.top };
        try { grip.setPointerCapture(e.pointerId); } catch (err) { }
        box.classList.add('mb-dragging');
      });
      grip.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const w = box.offsetWidth || 120, h = box.offsetHeight || 40;
        box.style.left = Math.round(clamp(e.clientX - drag.ox, 2, Math.max(2, window.innerWidth - w - 2))) + 'px';
        box.style.top = Math.round(clamp(e.clientY - drag.oy, 2, Math.max(2, window.innerHeight - h - 2))) + 'px';
        box.style.right = 'auto'; box.style.bottom = 'auto'; box.style.transform = 'none';
      });
      const end = (e) => {
        if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.id)) return;
        drag = null; box.classList.remove('mb-dragging');
        const r = box.getBoundingClientRect();
        try { localStorage.setItem(key, JSON.stringify({ l: Math.round(r.left), t: Math.round(r.top) })); } catch (err) { }
        buzz(HAPTIC.tap);
      };
      grip.addEventListener('pointerup', end);
      grip.addEventListener('pointercancel', end);
    });
  })();

  el('mb-ward').addEventListener('pointerdown' , (e) => { e.preventDefault(); toggleWard('button'); });
  // 👁 상대 찾기 — 길게 눌러야 락온 (짧게 누르면 안내) · 맞아서 초점이 풀리면 다시 길게
  const fb = el('mb-find') || document.createElement('button'); // v53 초점 버튼 제거·자동 초점
  const findTick = () => {
    if (!findHold.at) return;
    const k = Math.min(1, (performance.now() - findHold.at) / FIND_HOLD);
    fb.style.setProperty('--hold', Math.min(1, k * 1.02).toFixed(3));
    if (k >= 1) {
      findHold.at = 0; cancelAnimationFrame(findHold.raf);
      fb.classList.remove('hold'); fb.style.setProperty('--hold', '1');
      findFoe(); buzz(8);
      return;
    }
    findHold.raf = requestAnimationFrame(findTick);
  };
  findHold.down = (e) => {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    if (!B.ready || B.over) return;
    findHold.at = performance.now(); fb.classList.add('hold');
    if (e && e.pointerId !== undefined) { try { fb.setPointerCapture(e.pointerId); } catch (err) { } }
    findTick();
  };
  findHold.up = () => {
    if (!findHold.at) return;
    const held = performance.now() - findHold.at;
    findHold.at = 0; cancelAnimationFrame(findHold.raf);
    fb.classList.remove('hold'); fb.style.setProperty('--hold', '0');
    if (held < FIND_HOLD) toast('👁 길게(0.7초) 누르면 상대를 찾아요 · 짧게는 안내만', 1300);
  };
  fb.addEventListener('pointerdown', findHold.down);
  fb.addEventListener('pointerup', findHold.up);
  fb.addEventListener('pointercancel', findHold.up);
  fb.addEventListener('contextmenu', (e) => e.preventDefault());
  el('mb-arrow').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!B.enemy || !B.enemy.alive) return;
    const d = Math.round(B.enemy.pos.distanceTo(B.player.pos));
    toast(`⚔ 상대는 화살표 쪽 ${d}m — 👁를 길게 눌러 초점을 맞춰요`, 1400);
  });
  // ⚡ 기본 전격 — 톡 누르면 바로, 꾹 누르면 차징
  const bb = el('mb-basic');
  const bDown = (e) => { e.preventDefault(); e.stopPropagation(); try { bb.setPointerCapture(e.pointerId); } catch (err) { }
    if (B.selectedSkill) { // v70 고른 기술 차징 — 길게 누를수록 세게, 떼면 발동
      B.atkChg = { t0: performance.now(), pid: e.pointerId, key: B.selectedSkill };
      bb.classList.add('chg');
      const tick = () => { if (!B.atkChg) return; bb.style.setProperty('--lv', clamp((performance.now() - B.atkChg.t0) / 1100, 0, 1).toFixed(3)); B.atkChg.raf = requestAnimationFrame(tick); };
      tick(); buzz(10); return;
    }
    beginPull(e, bb, B.skillSlot, 'basic'); beginBasic('button', e.pointerId); };
  const bUp = (e) => {
    const p = B.pull;
    const mine = !!(p && e.pointerId === p.pid);
    let aim = null;
    if (mine && p.on) {
      p.x = e.clientX; p.y = e.clientY; p.dx = p.x - p.x0; p.dy = p.y - p.y0;
      const pl = pullAimInfo();
      aim = pl ? pl.pos.clone() : null;
    }
    if (mine) endPullVisual();
    if (aim) hideAim();
    if (B.atkChg && B.atkChg.pid === e.pointerId) {
      const held = (performance.now() - B.atkChg.t0) / 1000, key = B.atkChg.key;
      cancelAnimationFrame(B.atkChg.raf); B.atkChg = null; bb.classList.remove('chg'); bb.style.setProperty('--lv', '0');
      if (e.type !== 'pointercancel') castTenSkill(key, 'attackbtn', held < 0.16 ? 0.15 : clamp(held / 1.1, 0.2, 1));
      return;
    }
    if (B.basicChg && B.basicChg.pid === e.pointerId) releaseBasic('button', e.type === 'pointercancel', aim);
  };
  bb.addEventListener('pointerdown', bDown);
  bb.addEventListener('pointerup', bUp);
  bb.addEventListener('pointercancel', bUp);
  bb.addEventListener('lostpointercapture', bUp);
  bb.addEventListener('contextmenu', (e) => e.preventDefault());
  // 🪽 날기: 누르고 있는 동안 서서히 올라가요(왼손 엄지로 누르기 좋게 조이스틱 위)
  const fly = el('mb-fly');
  const flyOn = (e) => { e.preventDefault(); e.stopPropagation(); flyPress(true); try { fly.setPointerCapture(e.pointerId); } catch (err) { } };
  const flyOff = (e) => { flyPress(false); try { fly.releasePointerCapture(e.pointerId); } catch (err) { } };
  fly.addEventListener('pointerdown', flyOn);
  fly.addEventListener('pointerup', flyOff);
  fly.addEventListener('pointercancel', flyOff);
  fly.addEventListener('lostpointercapture', () => flyPress(false));
  fly.addEventListener('contextmenu', (e) => e.preventDefault());
  const jb = el('mb-jump');
  jb.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); jump('player'); });
  jb.addEventListener('contextmenu', (e) => e.preventDefault());
  // 🛬 빠른 착륙 — 조이스틱 쪽 엄지 옆(기 모으기 바로 옆)
  const upB = el('mb-up'), dnB = el('mb-down');   // 🪐 상승/하강 터치 — 양손 동시 입력에도 각자 pointer capture로 유지
  if (upB) {
    const on = (e) => { e.preventDefault(); e.stopPropagation(); B.upBtn = true; B.downBtn = false; B.flyDownAt = performance.now() - 300; if (B.player) { B.player.flyMode = true; B.player.landing = null; } try { upB.setPointerCapture(e.pointerId); } catch (err) {} };
    const off = (e) => { B.upBtn = false; try { upB.releasePointerCapture(e.pointerId); } catch (err) {} };
    upB.addEventListener('pointerdown', on); upB.addEventListener('pointerup', off);
    upB.addEventListener('pointercancel', off); upB.addEventListener('lostpointercapture', () => { B.upBtn = false; });
    upB.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  if (dnB) {
    const on = (e) => { e.preventDefault(); e.stopPropagation(); B.downBtn = true; B.upBtn = false; if (B.player) { B.player.flyMode = false; B.player.flyHold = false; B.player.hoverT = 0; B.player.landing = null; } B.voiceFlyUntil = 0; try { dnB.setPointerCapture(e.pointerId); } catch (err) {} };
    const off = (e) => { B.downBtn = false; try { dnB.releasePointerCapture(e.pointerId); } catch (err) {} };
    dnB.addEventListener('pointerdown', on); dnB.addEventListener('pointerup', off);
    dnB.addEventListener('pointercancel', off); dnB.addEventListener('lostpointercapture', () => { B.downBtn = false; });
    dnB.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  const lb = el('mb-land');
  lb.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); quickLand('button'); });
  lb.addEventListener('contextmenu', (e) => e.preventDefault());
  const gb = el('mb-gather');
  const gOn = (e) => { e.preventDefault(); e.stopPropagation(); if (!B.gatherBtn) Sfx.gather(); B.gatherBtn = true; try { gb.setPointerCapture(e.pointerId); } catch (err) { } };
  const gOff = (e) => { B.gatherBtn = false; try { gb.releasePointerCapture(e.pointerId); } catch (err) { } };
  gb.addEventListener('pointerdown', gOn);
  gb.addEventListener('pointerup', gOff);
  gb.addEventListener('pointercancel', gOff);
  gb.addEventListener('lostpointercapture', () => { B.gatherBtn = false; });
  gb.addEventListener('contextmenu', (e) => e.preventDefault());
  // ✨ 통합 스킬 슬롯 — 버튼은 제자리에 고정:
  //   · 톡 = 지금 스킬 발동
  //   · 🎯 누른 채 당기면 사거리 측정(마커·사거리 링) → 떼면 잰 자리로 발사
  //   · 0.3초 가만히 = 4개 팔레트 펼침 → 떼면 그 스킬 선택·발동
  const skb = el('mb-skill');
  skb.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    try { skb.setPointerCapture(e.pointerId); } catch (err) { }
    skillHold.t0 = performance.now(); skillHold.pid = e.pointerId; skillHold.hover = -1;
    beginPull(e, skb, B.skillSlot, 'skill');
    // 🔥❄️ 불꽃·얼음은 가만히 꾹 누르면 차징(구체 성장), 당기면 사거리 조준으로 전환돼요
    if (isChargeKey(B.skills[B.skillSlot].key)) beginCharge(B.skillSlot, 'button', e.pointerId);
    clearTimeout(skillHold.timer);
    skillHold.timer = setTimeout(() => {
      if (skillHold.pid !== e.pointerId) return;
      if (B.pull && B.pull.on) return;             // 당기는 중엔 팔레트 대신 사거리 조준
      if (B.chg && B.chg.src === 'button') return; // 차징 중엔 팔레트 대신 구체가 커져요
      openPalette(); paintPaletteHover(B.skillSlot); buzz(HAPTIC.tap);
    }, 300);
  });
  skb.addEventListener('pointermove', (e) => {
    if (B.pull && e.pointerId === B.pull.pid && movePull(e)) return;
    if (!skillHold.open || e.pointerId !== skillHold.pid) return;
    const k = paletteHit(e.clientX, e.clientY);
    if (k !== skillHold.hover) { skillHold.hover = k; paintPaletteHover(k); }
  });
  const skbUp = (e) => {
    if (skillHold.pid !== e.pointerId) return;
    clearTimeout(skillHold.timer);
    const wasOpen = skillHold.open;
    const k = wasOpen ? paletteHit(e.clientX, e.clientY) : -1;
    const p = B.pull;
    skillHold.pid = null;
    closePalette();
    if (p && e.pointerId === p.pid && p.on) {
      // 🎯 드래그 조준 → 마커 자리로 발사. 차징 중이었으면 차징 위력 그대로 그 자리에!
      if (e.type !== 'pointercancel') {
        p.x = e.clientX; p.y = e.clientY; p.dx = p.x - p.x0; p.dy = p.y - p.y0;
        const pl = pullAimInfo();
        const aim = pl ? pl.pos.clone() : null;
        const charging = !!(B.chg && B.chg.src === 'button');
        endPullVisual();
        hideAim();
        if (charging) releaseCharge('button', false, aim);
        else if (aim) cast(p.slot, 0.85, 'button', null, aim);
        return;
      }
      if (B.chg && B.chg.src === 'button') releaseCharge('button', true);
      endPullVisual(); hideAim(); return;
    }
    if (B.chg && B.chg.src === 'button') {
      endPullVisual(); hideAim();
      releaseCharge('button', e.type === 'pointercancel');   // 떼면 차징한 만큼 발사 (톡=약공격)
      return;
    }
    if (p && e.pointerId === p.pid) {
      endPullVisual();
      hideAim();
      if (e.type === 'pointercancel') return;
    }
    if (wasOpen) {
      if (k >= 0) { setSkillSlot(k); cast(k, 0.85, 'button'); }
      return;
    }
    cast(B.skillSlot, 0.8, 'button');
  };
  skb.addEventListener('pointerup', skbUp);
  skb.addEventListener('pointercancel', skbUp);
  skb.addEventListener('lostpointercapture', (e) => { if (skillHold.pid === e.pointerId) skbUp(e); });
  skb.addEventListener('contextmenu', (e) => e.preventDefault());
  // 🐾 때리기: 톡 = 1~3타 연속 할퀴기 · 꾹(0.4초) = 차징 강타(멀리 날려버려요)
  const mbtn = el('mb-melee');
  const meleeTick = () => {
    if (!B.meleeChg) return;
    const lv = clamp((performance.now() - B.meleeChg.t0) / 900, 0, 1);
    mbtn.style.setProperty('--ch', lv.toFixed(3));
    mbtn.classList.toggle('full', lv >= 1);
    B.meleeChg.raf = requestAnimationFrame(meleeTick);
  };
  mbtn.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (B.meleeCd > 0.02 || !B.ready || B.over) return;
    try { mbtn.setPointerCapture(e.pointerId); } catch (err) { }
    B.meleeChg = { t0: performance.now(), pid: e.pointerId, raf: 0 };
    mbtn.classList.add('chg');
    meleeTick();
  });
  const mbUp = (e) => {
    const c = B.meleeChg;
    if (!c || c.pid !== e.pointerId) return;
    const held = performance.now() - c.t0;
    B.meleeChg = null; cancelAnimationFrame(c.raf);
    mbtn.classList.remove('chg', 'full'); mbtn.style.setProperty('--ch', '0');
    if (e.type === 'pointercancel') return;
    if (held >= MELEE.hold * 1000) meleeAttack('charge', clamp(held / 1200, 0.5, 1));
    else meleeAttack('tap');
  };
  mbtn.addEventListener('pointerup', mbUp);
  mbtn.addEventListener('pointercancel', mbUp);
  mbtn.addEventListener('lostpointercapture', (e) => { if (B.meleeChg && B.meleeChg.pid === e.pointerId) mbUp(e); });
  mbtn.addEventListener('contextmenu', (e) => e.preventDefault());
  // 🏃 달리기: 누르고 있는 동안 빠르게
  const rb = el('mb-run');
  const runOn = (e) => { e.preventDefault(); e.stopPropagation(); B.runBtn = true; try { rb.setPointerCapture(e.pointerId); } catch (err) { } };
  const runOff = () => { B.runBtn = false; };
  rb.addEventListener('pointerdown', runOn);
  rb.addEventListener('pointerup', runOff);
  rb.addEventListener('pointercancel', runOff);
  rb.addEventListener('lostpointercapture', runOff);
  rb.addEventListener('contextmenu', (e) => e.preventDefault());
  el('mb-fp').addEventListener('click', () => setFp(!B.fp));
  el('mb-view')?.addEventListener('click', () => { setFp(!B.fp); buzz(HAPTIC.tap); });
  el('mb-hand').addEventListener('click', () => toggleHandMode());
  // 🔊/🔇 효과음 토글 (localStorage에 저장)
  el('mb-calm')?.addEventListener('click', () => { Sfx.cycleCalm(); paintCalm(); toast(Sfx.calmLabel() + ' 단계예요 (전 모드 공통)', 1000); });
  const paintManga = () => { const b = el('mb-manga'); if (b) b.textContent = (window.mangaState && mangaState().on) ? '📖 의성어 켬' : '📖 의성어 끔'; };
  el('mb-manga')?.addEventListener('click', () => { if (window.mangaToggle) mangaToggle(); paintManga(); if (window.mangaSfx) mangaSfx('쾅 !', true); });
  paintManga();
  paintCalm();
  el('mb-sound').addEventListener('click', () => {
    const m = Sfx.toggle(); paintSound();
    if (!m) Sfx.ward(true);
    toast(m ? '🔇 효과음을 꺼었어요' : '🔊 효과음을 켰어요', 900);
  });
  el('mb-camretry').addEventListener('click', async () => { el('mb-camhelp').classList.remove('on'); el('mb-handtoggle').click(); });
  el('mb-camclose').addEventListener('click', () => { el('mb-camhelp').classList.remove('on'); B.handSkip = true; });
  el('mb-dash').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { el('mb-dash').setPointerCapture(e.pointerId); } catch (err) {} dash(); });
  el('mb-dash').addEventListener('contextmenu', (e) => e.preventDefault());
  el('mb-energy')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); castTenSkill('runebeam', 'button'); });
  el('mb-slow')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { el('mb-slow').setPointerCapture(e.pointerId); } catch (err) {} toggleBattleSlow(); });
  el('mb-slow')?.addEventListener('contextmenu', (e) => e.preventDefault());
  el('mb-exit').addEventListener('click', () => close());
  el('mb-look').addEventListener('click', () => { B.lookYaw = 0; B.lookPitch = 0; B.aimRet.tx = 0; B.aimRet.ty = 0; B.hands && B.hands.resetLook(); toast('🎥 시선·십자선을 가운데로', 800); });
  // 🔎 줌 버튼 — 톡 누르면 한 단계 (확대 = 카메라가 나에게 가까이)
  el('mb-zoomin').addEventListener('click', () => { zoomBy(-ZOOM.step); buzz(HAPTIC.tap); });
  el('mb-zoomout').addEventListener('click', () => { zoomBy(ZOOM.step); buzz(HAPTIC.tap); });
  el('mb-face').addEventListener('click', async () => {
    if (!B.hands) return;
    const want = !B.hands.faceOn;
    const ok = await B.hands.setFace(want);
    el('mb-face').classList.toggle('on', !!ok);
    if (!ok) { B.faceYaw = 0; B.facePitch = 0; }
  });
  el('mb-handtoggle').addEventListener('click', async () => {
    el('mb-handtoggle').setAttribute('disabled', '1');
    const wasOn = B.hands ? B.hands.on : false;
    B.handSkip = true;                        // 직접 눌렀으면 자동 시작·첫 터치 재시도는 손을 떼요
    const ok = await toggleHands();
    el('mb-handtoggle').removeAttribute('disabled');
    paintHandToggle(ok);
    if (!ok && !wasOn) toast('카메라 없이도 아래 버튼으로 그대로 놀 수 있어요', 2400);
  });
  el('mb-again').addEventListener('click', () => {
    if (!B.ready) return;
    el('mb-over').classList.remove('on'); if(!netOn()){B.stage=1;applyStage();} resetMatch(); toast('⚔️ 1단계부터 다시 시작!', 1200);
    if (netOn()) netSend({ k: 'again' });
  });
  el('mb-back').addEventListener('click', () => close());

  // 조이스틱 — 입력은 상태만 바꾸고, 이동은 독립된 moveStep이 매 프레임 실제 시간으로 처리해요
  const stick = el('mb-stick'), knob = stick.querySelector('i');
  const stickMove = (e) => {
    const r = stick.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
    const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    B.joy.x = dx; B.joy.z = dy;
    knob.style.transform = `translate(${dx * r.width * 0.28}px,${dy * r.height * 0.28}px)`;
  };
  stick.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    B.joy.active = true; B.joy.id = e.pointerId;
    try { stick.setPointerCapture(e.pointerId); } catch (err) { }
    stickMove(e);
  });
  stick.addEventListener('pointermove', (e) => { if (B.joy.active && e.pointerId === B.joy.id) stickMove(e); });
  const stickEnd = (e) => {
    if (!B.joy.active || (e.pointerId !== undefined && e.pointerId !== B.joy.id)) return;
    B.joy.active = false; B.joy.x = B.joy.z = 0; knob.style.transform = 'translate(0,0)';
    try { stick.releasePointerCapture(e.pointerId); } catch (err) { }
  };
  stick.addEventListener('pointerup', stickEnd);
  stick.addEventListener('pointercancel', stickEnd);
  stick.addEventListener('lostpointercapture', stickEnd);
}

/* ✨ 스킬 슬롯 1칸 — 톡 누르면 지금 스킬 발동 · 길게(0.3초) 누르면 위로 4개 팔레트가 펼쳐져 골라요 */
function renderSkillSlot() {
  const btn = el('mb-skill');
  if (!btn) return;
  const i = clamp(B.skillSlot | 0, 0, B.skills.length - 1);
  const s = B.skills[i];
  btn.querySelector('.em').textContent = s.em;
  btn.querySelector('.nm').textContent = s.krShort || s.kr;
  btn.querySelector('.kc').textContent = `⚡${KI_COST[i] ?? 50}`;
  btn.classList.toggle('ult', s.kind === 'blackhole');
  const pal = el('mb-palette');
  if (pal) {
    pal.innerHTML = B.skills.map((sk, k) => `<button class="ps${k === i ? ' on' : ''}" data-slot="${k}" title="${sk.desc}"><span>${sk.em}</span><small>${k + 1}</small></button>`).join('');
    pal.querySelectorAll('.ps').forEach((b) => {
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); setSkillSlot(+b.dataset.slot); closePalette(); });
    });
  }
}
function renderSkillButtons() { renderSkillSlot(); }
export function setSkillSlot(k) {
  const i = clamp(k | 0, 0, B.skills.length - 1);
  if (i === B.skillSlot) { renderSkillSlot(); return i; }
  B.skillSlot = i;
  try { localStorage.setItem('mb-skill', String(i)); } catch (e) { }
  renderSkillSlot();
  const s = B.skills[i];
  toast(`${s.em} ${s.kr} 선택 · 톡 누르면 발동`, 900);
  return i;
}
function openPalette() { const p = el('mb-palette'); if (p) p.classList.add('on'); skillHold.open = true; }
function closePalette() {
  const p = el('mb-palette'); if (p) p.classList.remove('on');
  skillHold.open = false; skillHold.hover = -1;
  el('mb-palette')?.querySelectorAll('.ps').forEach((b) => b.classList.remove('hov'));
}
function paintPaletteHover(k) {
  el('mb-palette')?.querySelectorAll('.ps').forEach((b) => b.classList.toggle('hov', +b.dataset.slot === k));
}
function paletteHit(x, y) {
  const p = el('mb-palette'); if (!p) return -1;
  for (const b of p.querySelectorAll('.ps')) {
    const r = b.getBoundingClientRect();
    if (x >= r.left - 8 && x <= r.right + 8 && y >= r.top - 14 && y <= r.bottom + 10) return +b.dataset.slot;
  }
  return -1;
}

/* ══════════════════════ 유틸 ══════════════════════ */
function toast(text, ms = 1600) { setPolishToast(toast);
  const t = el('mb-toast'); if (!t) return;
  const now = performance.now();
  if (Sfx.calm === 'quiet' && toast._last && now - toast._last < 700 && ms < 1500) return;   // 조용히: 잔잔한 알림은 겹치지 않게
  toast._last = now;
  t.textContent = text; t.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('on'), ms);
}
function shake(power = 1) { power *= shakeScale() * (B.skyClash ? 0.35 : 0.55); B.shake = Math.min(Sfx.calm === 'quiet' ? 0.12 : 0.28, B.shake + power * (Sfx.calm === 'quiet' ? 0.08 : 0.16)); }   // v67 화면 흔들림 대폭 축소(불편 피드백)
function later(sec, fn) { B.timers.push({ t: sec, fn }); }

const _pv = new THREE.Vector3();
function project(v3) {
  if (!B.camera) return { x: -999, y: -999, z: 2 };
  _pv.copy(v3).project(B.camera);
  const w = B.renderer.domElement.clientWidth, h = B.renderer.domElement.clientHeight;
  return { x: (_pv.x * 0.5 + 0.5) * w, y: (-_pv.y * 0.5 + 0.5) * h, z: _pv.z };
}

function dmgText(worldPos, text, color = '#ffe28a', big = false) {
  const box = el('mb-nums'); if (!box) return;
  if (box.childElementCount > (Sfx.calm === 'quiet' ? 5 : B.lite ? 8 : 16)) return;
  const p = project(worldPos);
  if (p.z > 1) return;
  const d = (dmgText._pool && dmgText._pool.pop()) || document.createElement('div');   // 풀 재사용(GC 절감)
  d.className = 'mb-num';
  d.textContent = text;
  d.style.left = p.x + 'px'; d.style.top = p.y + 'px';
  d.style.color = color;
  if (big) d.style.fontSize = '25px';
  box.appendChild(d); if (big) polishPop(d);
  setTimeout(() => { d.remove(); (dmgText._pool = dmgText._pool || []).length < 16 && dmgText._pool.push(d); }, 900);
}

/* ══════════════════════ 캐릭터 ══════════════════════ */
function fallbackHero(color) {
  const g = new THREE.Group();
  const robe = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.25, 12), new THREE.MeshLambertMaterial({ color }));
  robe.position.y = 0.62; robe.castShadow = true; g.add(robe);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), new THREE.MeshLambertMaterial({ color: 0xffe0bd }));
  head.position.y = 1.38; head.castShadow = true; head.userData.part = 'head'; g.add(head);
  return g;
}


/* ===== 🐾 애니메이션 원칙 5개 (모험과 같은 방식): 부위 피벗 · 따라오기 · 웅크리기 · 찌그러짐 · ease · 딸린 움직임 =====
   양쪽 다 모자·무기·망토·뿔이 붙는 자리 기준으로 조금씩 늦게 따라오고, 멈추면 작게 흔들리며 멈춰요. */
let _animSlowCache = { t: 0, v: false };
const animK = () => { const now = performance.now(); if (now - _animSlowCache.t > 1000) { _animSlowCache.t = now; try { _animSlowCache.v = !!JSON.parse(localStorage.getItem('farm-v5-set') || '{}').animSlow; } catch (e) { _animSlowCache.v = false; } } return _animSlowCache.v ? 0.5 : 1; };
function lagSpring(stiff, damp) { return { x: 0, v: 0, step(t, dt) { const h = Math.min(Math.max(dt, 0), 0.033); this.v += ((t - this.x) * stiff - this.v * damp) * h; this.x += this.v * h; return this.x; } }; }
const PART_PIVOT = { head: [0, 1.1, 0], hat: [0, 1.45, 0], top: [0, 1.55, 0], weapon: [0.42, 1.0, 0.14], back: [-0.28, 1.05, -0.15], cape: [0, 1.25, -0.32] };
const PART_LAG = { head: [95, 12], weapon: [70, 10], hat: [52, 8.5], back: [45, 7.5], top: [36, 6.2], cape: [28, 5.2] };
function rigParts(root) {
  const found = [];
  root.traverse((o) => { if (o.userData && o.userData.part && PART_PIVOT[o.userData.part] && o.parent) found.push(o); });
  return found.map((o) => {
    const p = PART_PIVOT[o.userData.part], piv = new THREE.Group();
    piv.position.set(p[0], p[1], p[2]); o.parent.add(piv);
    o.position.x -= p[0]; o.position.y -= p[1]; o.position.z -= p[2];
    piv.add(o);
    const [st, da] = PART_LAG[o.userData.part];
    return { piv, kind: o.userData.part, rz: lagSpring(st, da), rx: lagSpring(st, da), ph: Math.random() * 6.28 };
  });
}
function stepFighterAnim(u, root, dt) {
  if (!u || !root) return;
  if (!u.anim) u.anim = { rig: rigParts(root), ph: 0, pvx: 0, pvz: 0, t: Math.random() * 6 };
  const A = u.anim, adt = dt * animK();
  A.t += adt;
  const sp = Math.hypot(u.vel ? u.vel.x : 0, u.vel ? u.vel.z : 0);
  A.ph += adt * (6 + sp * 1.1);
  let sy = 1, sx = 1;
  if (u.crouch > 0) { const k = Math.sin((1 - u.crouch / 0.13) * Math.PI * 0.5); sy = 1 - 0.16 * k; sx = 1 + 0.14 * k; }   // 점프 전 웅크리기 114%·84%
  else if (u.jumping || Math.abs(u.kvY || 0) > 0.5) { const vy = u.jumping ? u.jv : u.kvY; sy = 1 + clamp(vy * 0.013, -0.1, 0.13); sx = 1 - (sy - 1) * 0.75; }
  if (u.land > 0) { u.land = Math.max(0, u.land - adt * 4.5); const k = Math.sin(u.land * Math.PI); sy *= 1 - 0.18 * k; sx *= 1 + 0.16 * k; }   // 착지 116%·82%
  if (u.phys && u.phys.down) { const k = Math.sin(clamp(u.phys.down / u.phys.downDur, 0, 1) * Math.PI); sy *= 1 - 0.22 * k; sx *= 1 + 0.18 * k; }   // 눕기 눌림
  const breathe = sp > 0.4 ? 0 : Math.sin(A.t * Math.PI) * 0.015;
  const walkSq = sp > 0.4 ? Math.sin(A.ph * 2) * 0.03 : 0;
  const _cs = B.skyClash ? 1.38 : 1;   // v69 하늘 캐릭터 더 크게
  root.scale.set(sx * (1 + walkSq) * _cs, sy * (1 + breathe - walkSq) * _cs, sx * _cs);
  const ax = dt > 0 && u.vel ? (u.vel.x - A.pvx) / dt : 0, az = dt > 0 && u.vel ? (u.vel.z - A.pvz) / dt : 0;
  if (u.vel) { A.pvx = u.vel.x; A.pvz = u.vel.z; }
  const sinR = Math.sin(u.face || 0), cosR = Math.cos(u.face || 0);
  const accS = ax * cosR - az * sinR, accF = ax * sinR + az * cosR;
  const castK = u.castT > 0 ? Math.sin((1 - u.castT / 0.35) * Math.PI) : 0;
  const physK = u.phys ? Math.sin(clamp(u.phys.t / Math.max(0.01, u.phys.dur), 0, 1) * Math.PI) : 0;
  const recK = u.recoilT > 0 ? Math.sin(clamp(1 - u.recoilT / 0.8, 0, 1) * Math.PI) * (u.recoilK || 0.5) : 0;
  if (u.recoilT > 0) u.recoilT = Math.max(0, u.recoilT - dt);
  const meleeK = (root === B.hero && B.melee) ? Math.sin((B.melee.t / B.melee.dur) * Math.PI) : 0;
  for (const pt of A.rig) {
    const mul = pt.kind === 'head' ? 0.55 : pt.kind === 'weapon' ? 0.85 : pt.kind === 'hat' ? 1 : 1.4;
    const idle = Math.sin(A.t * 1.7 + pt.ph) * 0.016 * (pt.kind === 'top' || pt.kind === 'cape' ? 2 : 1);
    const driveZ = (root.rotation.z + clamp(accS * 0.01, -0.2, 0.2) + castK * 0.45 + physK * 0.5 + recK * 0.9 + meleeK * (pt.kind === 'weapon' ? 0.9 : 0.3)) * mul + idle;
    const driveX = (root.rotation.x - clamp(accF * 0.006, -0.15, 0.15) - castK * 0.3 - physK * 0.35 - recK * 0.8) * mul + Math.sin(A.t * 1.3 + pt.ph) * 0.011;
    pt.piv.rotation.z = pt.rz.step(driveZ, adt);
    pt.piv.rotation.x = pt.rx.step(driveX, adt);
  }
}

/* 직업별 장비: 마법사·궁수·전사가 한눈에 구분되게 */
function addGear(root, cls, color, dark = false) {
  const g = new THREE.Group();
  const cloth = new THREE.MeshLambertMaterial({ color: dark ? 0x4a2a3a : color });
  const metal = new THREE.MeshLambertMaterial({ color: dark ? 0x6a6a78 : 0xd8dde6 });
  const wood = new THREE.MeshLambertMaterial({ color: 0x8a5f3c });
  if (cls === 'archer') {
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 6, 18, Math.PI * 1.25), wood);
    bow.userData.part = 'weapon';
    bow.position.set(0.42, 1.0, 0.16); bow.rotation.set(0, 0.4, Math.PI / 2);
    g.add(bow);
    const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.5, 8), cloth);
    quiver.userData.part = 'back';
    quiver.position.set(-0.28, 1.12, -0.18); quiver.rotation.z = 0.35;
    g.add(quiver);
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.36, 10), cloth);
    hood.userData.part = 'hat';
    hood.position.set(0, 1.7, -0.04); g.add(hood);
  } else if (cls === 'warrior') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.95, 0.02), metal);
    blade.userData.part = 'weapon';
    blade.position.set(0.44, 1.02, 0.16); blade.rotation.z = -0.16;
    g.add(blade);
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.06), wood);
    hilt.userData.part = 'weapon';
    hilt.position.set(0.44, 0.54, 0.16);
    g.add(hilt);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 12), cloth);
    shield.userData.part = 'back';
    shield.position.set(-0.4, 0.92, 0.1); shield.rotation.set(Math.PI / 2, 0, 0.2);
    g.add(shield);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), metal);
    helm.userData.part = 'hat';
    helm.position.set(0, 1.52, 0); g.add(helm);
  } else {
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.62, 12), cloth);
    hat.userData.part = 'hat';
    hat.position.set(0, 1.82, -0.02); hat.rotation.z = dark ? -0.1 : 0.1;
    g.add(hat);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.05, 14), cloth);
    brim.userData.part = 'hat';
    brim.position.set(0, 1.56, -0.02);
    g.add(brim);
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6), wood);
    staff.userData.part = 'weapon';
    staff.position.set(0.5, 0.78, 0.1);
    g.add(staff);
    const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), new THREE.MeshBasicMaterial({ color: dark ? 0xff6a6a : 0x9fe4ff }));
    gem.userData.part = 'top';
    gem.position.set(0.5, 1.6, 0.1);
    g.add(gem);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = !B.lite; });
  root.add(g);
  return g;
}

/* 😈 AI 상대만의 모습: 뿔 · 해진 망토 — 친구(온라인)는 원래 모습 그대로. top = 모델 머리 꼭대기 높이 */
function addFoeLook(root, cls, top) {
  const g = new THREE.Group();
  const horn = new THREE.MeshLambertMaterial({ color: 0x2a1a22, emissive: 0x5a0812 });
  // 직업 모자 위로 솟게: 전사 투구 · 궁수 두건 · 마법사 모자 챙
  const hy = cls === 'warrior' ? 1.72 : cls === 'archer' ? 1.78 : 1.66, hx = cls === 'mage' ? 0.3 : 0.17;
  for (const sx of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.36, 7), horn);
    h.position.set(hx * sx, hy, 0.02); h.rotation.set(-0.2, 0, -0.6 * sx); h.userData.part = 'top';
    g.add(h);
  }
  const ch = Math.max(0.5, top * 0.62);
  const cape = new THREE.Mesh(new THREE.PlaneGeometry(0.56, ch, 1, 3), new THREE.MeshLambertMaterial({ color: 0x3a0e1c, side: THREE.DoubleSide }));
  const cp = cape.geometry.attributes.position;
  for (let i = 0; i < cp.count; i++) if (cp.getY(i) < -ch * 0.3) cp.setX(i, cp.getX(i) * 1.3 + (i % 2 ? 0.05 : -0.05));   // 끝자락이 넓게 해진 모양
  cape.position.set(0, 0.12 + ch / 2, -0.34); cape.rotation.x = 0.16; cape.userData.part = 'cape';
  cape.castShadow = !B.lite;
  g.add(cape);
  /* ☀️ Small Magic풍 재해석 — 태양 머리 거인·마법사 적 (절차적 부위만, 모델·텍스처 없음) */
  const gold = new THREE.MeshBasicMaterial({ color: 0xffc83a, transparent: true, opacity: 0.92, side: THREE.DoubleSide });
  const dark = new THREE.MeshLambertMaterial({ color: 0x241430, emissive: 0x1a0a2e });
  const sun = new THREE.Group(); sun.position.set(0, hy + 0.34, -0.06);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.34, 28), gold); sun.add(disc);
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), new THREE.MeshBasicMaterial({ color: 0x2a1408, side: THREE.DoubleSide }));
  face.position.z = 0.012; sun.add(face);
  for (let i = 0; i < 8; i++) {
    const ray = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.3, 4), gold);
    const a = (i / 8) * Math.PI * 2;
    ray.position.set(Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0);
    ray.rotation.z = a - Math.PI / 2;
    sun.add(ray);
  }
  g.add(sun);
  const robe = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.25, 9, 1, true), dark);
  robe.position.set(0, 0.62, -0.05); g.add(robe);
  const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.5, 6), dark);
  staff.position.set(0.52, 0.95, 0.1); staff.rotation.z = -0.16; g.add(staff);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 9), new THREE.MeshBasicMaterial({ color: 0xb98cff }));
  orb.position.set(0.64, 1.74, 0.1); g.add(orb);
  const runes = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.7, 36), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  runes.rotation.x = -Math.PI / 2; runes.position.y = 0.06; g.add(runes);
  B.foeParts = { sun, orb, runes };
  root.add(g);
  return g;
}

/* 🏰 AI 마법대결 스테이지: 깨면 다음 단계 다른 모습·더 강하게 (절차적 부위/색/크기만) */
const STAGE_FORMS=[
 {name:'태양 마법사',line:'태양이 너를 시험하겠다.',em:'☀️',sun:0xffc83a,orb:0xb98cff,robe:0x241430,scale:1,crown:0,wings:0,halo:0,blades:0},
 {name:'얼음 기사',line:'얼음의 맹세로 막아내겠다.',em:'❄️',sun:0x9fe4ff,orb:0x6ac8ff,robe:0x14304a,scale:1.12,crown:5,wings:0,halo:1,blades:1},
 {name:'화염 악마',line:'불길 속에서 살아남아 봐라!',em:'🔥',sun:0xff6a2a,orb:0xff3a2a,robe:0x3a0e0e,scale:1.18,crown:2,wings:1,halo:0,blades:0},
 {name:'그림자 닌자',line:'그림자는 이미 네 뒤에 있다.',em:'🌑',sun:0x8a5cff,orb:0x5c2aff,robe:0x0e0a1e,scale:0.94,crown:0,wings:0,halo:1,blades:2},
 {name:'황금 거인',line:'황금 왕좌의 마지막 시험이다!',em:'👑',sun:0xffe27a,orb:0xffc83a,robe:0x3a2c08,scale:1.38,crown:7,wings:1,halo:1,blades:1},
];
function stageForm(){return STAGE_FORMS[((B.stage||1)-1)%STAGE_FORMS.length];}
function applyStage(){
  if(B.net||B.practice||!B.bot||!B.enemy)return;
  if(B.story){ const dm=DEMON_STAGES[B.story]; B.enemy.max=Math.round(CFG.botHp*(dm?dm.hpMul:1.5)); B.stageDmg=dm?1.25:1;
    const nm=el('mb-top')?.querySelector('.mb-hpwrap.e .mb-name'); if(nm)nm.textContent=`${foeIcon()} ${foeName()}`; B.hudDirty=true; return; }
  const st=B.stage||1,f=stageForm(),loop=Math.floor((st-1)/STAGE_FORMS.length);
  B.enemy.max=Math.round(CFG.botHp*(1+(st-1)*0.35));
  B.stageDmg=1+(st-1)*0.16;
  B.bot.scale.setScalar(f.scale*(1+loop*0.05));
  if(B.foeParts){
    B.foeParts.sun.traverse(o=>{if(o.isMesh&&o.material&&o.material.color&&o.position.z<0.01)o.material.color.setHex(f.sun);});
    B.foeParts.orb.material.color.setHex(f.orb);
    B.foeParts.runes.material.color.setHex(f.sun);
    B.foeParts.sun.scale.setScalar(1+((st-1)%STAGE_FORMS.length)*0.12);
  }
  if(B.lineMode){const nm2=el('mb-top')?.querySelector('.mb-hpwrap.e .mb-name');if(nm2)nm2.textContent=`${f.em} ${st}단계 ${f.name}`;B.hudDirty=true;return;}   // ✏️ 라인 적은 실루엣 그대로, 단계는 색·크기만
  if(B.stageDecor){B.bot.remove(B.stageDecor);}
  const g=new THREE.Group();B.stageDecor=g;
  const mat=new THREE.MeshLambertMaterial({color:f.robe,emissive:f.sun,emissiveIntensity:0.18});
  const glow=new THREE.MeshBasicMaterial({color:f.sun,transparent:true,opacity:0.9,side:THREE.DoubleSide});
  for(let i=0;i<f.crown;i++){const a=(i/Math.max(1,f.crown-1)-0.5)*1.5;const c=new THREE.Mesh(new THREE.ConeGeometry(0.06,0.34+((i%2)*0.14),6),glow);c.position.set(Math.sin(a)*0.3,1.98+Math.cos(a)*0.06,0);c.rotation.z=-a*0.7;g.add(c);}
  if(f.wings)for(const sx of[-1,1]){const w=new THREE.Mesh(new THREE.ConeGeometry(0.34,1.15,4),mat);w.position.set(sx*0.62,1.35,-0.3);w.rotation.set(0.3,0,sx*1.15);w.scale.z=0.22;g.add(w);}
  if(f.halo){const h=new THREE.Mesh(new THREE.TorusGeometry(0.42,0.035,8,32),glow);h.position.set(0,2.22,-0.05);h.rotation.x=Math.PI/2.4;g.add(h);}
  for(let i=0;i<f.blades;i++){const sx=i? -1:1;const bl=new THREE.Mesh(new THREE.BoxGeometry(0.05,0.85,0.015),glow);bl.position.set(sx*0.52,0.95,0.18);bl.rotation.z=sx*0.5;g.add(bl);}
  for(const sx of[-1,1]){const sh=new THREE.Mesh(new THREE.SphereGeometry(0.17,10,8),mat);sh.position.set(sx*0.36,1.34,0);sh.scale.y=0.7;g.add(sh);}
  const tail=new THREE.Mesh(new THREE.ConeGeometry(0.09,0.8,6),mat);tail.position.set(0,0.45,-0.5);tail.rotation.x=1.1;g.add(tail);
  B.bot.add(g);
  const nm=el('mb-top')?.querySelector('.mb-hpwrap.e .mb-name');if(nm)nm.textContent=`${f.em} ${st}단계 ${f.name}`;
  B.hudDirty=true;
}
function nextStage(why){
  B.stage=(B.stage||1)+1;const f=stageForm();
  applyStage();resetMatch();
  B.player.hp=Math.min(B.player.max,B.player.hp+B.player.max*0.4); // 단계 클리어 회복 40%
  toast(`🏰 ${why} — ${B.stage}단계! ${f.em} ${f.name} 등장\n“${f.line||''}”`,3400);
  Sfx.win();buzz(HAPTIC.heavy);B.hudDirty=true;
}

function loadHeroModel() {
  try {
    const b64 = window.PLAYER_FBX;
    if (b64 && THREE.FBXLoader) {
      const bin = atob(b64), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const obj = new THREE.FBXLoader().parse(u.buffer, 'assets/player_tex/');
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj), sz = V(), c = V();
      box.getSize(sz); box.getCenter(c);
      const s = 1.62 / (sz.y || 1);
      obj.scale.multiplyScalar(s);
      obj.position.set(-c.x * s, -box.min.y * s, -c.z * s);
      const g = new THREE.Group();
      g.add(obj);
      g.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = !B.lite; o.frustumCulled = false;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => { if (m) m.side = THREE.DoubleSide; });
        }
      });
      return g;
    }
  } catch (e) { /* 아래 fallback */ }
  return null;
}

/* 연한 색(노랑·분홍…)을 골라도 밝은 바닥에서 묻히지 않게 채도를 올리고 밝기를 낮춰요 */
function deepen(c) {
  const col = new THREE.Color(c), hsl = {};
  col.getHSL(hsl);
  col.setHSL(hsl.h, Math.max(hsl.s, 0.72), Math.min(hsl.l, 0.46));
  return col;
}
function tintHero(root, color, accent, amount = 0.16) {
  const deep = deepen(color), deepAcc = deepen(accent);
  root.traverse((o) => {
    if (!o.isMesh) return;
    // 복제본끼리 재질을 공유하지 않게 따로 만들어 색을 입혀요
    if (Array.isArray(o.material)) o.material = o.material.map((m) => m && m.clone());
    else if (o.material) o.material = o.material.clone();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      if (!m) return;
      // 연한 원본 색이 비치지 않게 고른 색으로 거의 덮고, 살짝 어둡게 해서 밝은 바닥과 확실히 구분돼요
      if (m.color) m.color.copy(deep);
      if (m.emissive) { m.emissive.copy(deep).multiplyScalar(0.12); }
    });
  });
  const ringM = new THREE.Mesh(
    new THREE.RingGeometry(0.52, 0.72, 32),
    new THREE.MeshBasicMaterial({ color: deepAcc, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }),
  );
  ringM.rotation.x = -Math.PI / 2;
  ringM.position.y = 0.04;
  root.add(ringM);
  // 발밑 진한 그림자 — 밝은 바닥 위에서도 캐릭터 윤곽이 떠 보여요
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.62, 24),
    new THREE.MeshBasicMaterial({ color: 0x10141c, transparent: true, opacity: 0.42, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.03;
  root.add(blob);
  // 어두운 바깥 테두리 — 색 고리가 밝은 바닥에 묻히지 않게
  const rim = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 0.9, 32),
    new THREE.MeshBasicMaterial({ color: 0x10141c, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }),
  );
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.035;
  root.add(rim);
  blob.material.opacity = 0.55; blob.scale.setScalar(1.15); blob.userData.s0 = 1.15;
  // 머리 위 ▼ 표시: 멀리서도, 밝은 바닥 위에서도 누가 누군지 한눈에
  const mk = new THREE.Group();
  const darkCone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 4), new THREE.MeshBasicMaterial({ color: 0x10141c, side: THREE.BackSide }));
  const colCone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 4), new THREE.MeshBasicMaterial({ color: deepAcc }));
  darkCone.scale.set(1.45, 1.3, 1.45);
  darkCone.rotation.x = Math.PI; colCone.rotation.x = Math.PI;
  mk.add(darkCone, colCone);
  mk.position.y = 2.65;
  root.add(mk);
  root.userData.marker = mk;
  root.userData.ground = [[ringM, 0.04], [blob, 0.03], [rim, 0.035]];   // 날 때도 땅에 남는 그림자·고리
}

function mkUnit(obj, x, z, hp, cls) {
  return {
    obj, pos: V(x, 0, z), hp, max: hp, cls,
    face: z > 0 ? Math.PI : 0, castT: 0, bob: 0, alive: true, air: 0,
    kv: V(), ward: 0, nextCast: 1.6, strafe: 1, aim: null,
    vel: V(), last: V(x, 0, z), inv: 0, slowT: 0, dash: null, dashCd: 0, stun: 0, kvY: 0, landing: null,
    flyHold: false, flying: false, energy: 1, flyT: 0, flyMode: false,
    jumping: false, jv: 0, ki: KI.start, kiCombo: 0, gather: false, rest: 0, exhaust: 0, exhaustT: 0,
    inside: null, seen: true, aimErr: 0, searchT: 0, scan: 0, scanYaw: 0,
    foundIn: null, foundT: 0, peek: 0,
    chg: null,   // AI가 기를 모으는 중 { i, tgt, t, dur }
  };
}

/* ══════════════════════ 시작 ══════════════════════ */
/* ══════════════ 🎯 기술 연습장 · 🌑 공허의 움켜쥠 · 🎙️ 음성 공격 · 💡 아이디어 ══════════════
   연습장은 1:1 배틀 엔진을 그대로 써요 — 같은 스킬 정의(skills.js)·효과(vfx.js)·손동작(gesture.js).
   다른 점: 봇·승패·타이머 없음, 표적 건물(아파트 등)만, 직업 전환·건물 리셋·아이디어 메모. */
function paintPractice() {
  document.querySelectorAll('#mb-practice [data-pcls]').forEach((b) => b.classList.toggle('on', b.dataset.pcls === B.cls));
  const v = el('mb-void');
  if (v) { v.classList.toggle('off', B.voidCd > 0.02); v.textContent = B.voidCd > 0.02 ? `🌑 ${B.voidCd.toFixed(0)}초` : '🌑 5 움켜쥠'; }
  const kb = el('mb-kon');
  if (kb) { kb.classList.toggle('off', B.konCd > 0.02); kb.textContent = B.konCd > 0.02 ? `🦊 ${B.konCd.toFixed(0)}초` : '🦊 6 콘'; }
  const sb = el('mb-sink');
  if (sb) { sb.classList.toggle('off', B.sinkCd > 0.02); sb.textContent = B.sinkCd > 0.02 ? `🕳️ ${B.sinkCd.toFixed(0)}초` : '🕳️ 7 싱크홀'; }
  const bb = el('mb-slash');
  if (bb) { bb.classList.toggle('off', B.slashCd > 0.02); bb.textContent = B.slashCd > 0.02 ? `🗡️ ${B.slashCd.toFixed(0)}초` : '🗡️ 8 베기'; }
  const skb = el('mb-skin');
  if (skb) skb.classList.toggle('on', skinOn());
}
function switchPracticeClass(cls) {
  if (!['mage', 'archer', 'warrior'].includes(cls) || cls === B.cls) { paintPractice(); return; }
  B.cls = cls; B.skills = skillsFor(cls); B.cds = B.skills.map(() => 0); B.skillSlot = 0;
  renderSkillButtons(); paintPractice(); B.hudDirty = true;
  toast(`${CLASS_EM[cls]} ${CLASS_LABEL[cls]} 스킬로 바꿨어요 — 1:1·모험과 같은 기술이에요`, 1600);
}
function resetPracticeBuildings() {
  if (!B.arena) return;
  B.arena.reset();
  B.projectiles.forEach((p) => p.dispose && p.dispose()); B.projectiles = [];
  B.holes.forEach((h) => h.dispose && h.dispose()); B.holes = [];
  B.vfx && B.vfx.clear();
  B.lockId = ''; B.hudDirty = true;
  toast('🏢 건물을 다시 세웠어요', 1200);
}
/** 🌑 공허의 움켜쥠 — 포털에서 거대한 팔이 나와 대상을 조여요 (연습장·1:1 공용) */
function castVoidGrip(src = 'button') {
  if (!B.ready || B.over || !B.player.alive) return false;
  if (!B.practice && B.voidCd > 0.02) { toast(`🌑 공허의 움켜쥠 · ${B.voidCd.toFixed(1)}초 뒤에 다시`, 900); return false; }
  if (!B.practice && !canPaySkillKi(VOID_GRIP.ki)) { toast(`⚡ 기가 모자라요 · 움켜쥠은 ${VOID_GRIP.ki} 필요 (지금 ${Math.floor(B.player.ki)})`, 1200); kiWarn(); return false; }
  const tgt = currentTarget();
  if (!tgt) { toast('🌑 움켜쥘 대상이 없어요', 900); return false; }
  if (!B.practice) paySkillKi(VOID_GRIP.ki); recoilToTarget(0.72);
  B.voidCd = B.practice ? 0 : VOID_GRIP.cd;
  B.player.castT = 0.4;
  const isBld = tgt.kind === 'building';
  const center = isBld ? V(tgt.b.x, Math.min(tgt.b.top * 0.55, 5), tgt.b.z) : tgt.pos.clone(); // tgt.pos.y=상대 고도+1.05
  const R = isBld ? clamp(tgt.b.radius * 0.85, 2.6, 6.5) : 2.2;
  toast('🌑 공허의 움켜쥠!', 1100);
  { const d0 = dirTo(B.player, center), back = center.clone().addScaledVector(d0, 4.4).add(V(0, 1.6, 0)); // v74 상대 뒤에서 차원 열림
    B.vfx.dimensionPortal && B.vfx.dimensionPortal(back, center, 0x8a5cff, { R: 1.85, dur: 2.2 });
    B.vfx.handBeam && B.vfx.handBeam(back, center, 0x6a3fd8, { radius: 0.42, dur: 1.5, maxLen: 90, palm: 2.6, ring: 1.5 });   // 🌑 내 뒤 차원에서 길게 팔 뻗어 움켜쥐기
    B.vfx.tetherThreads && B.vfx.tetherThreads(handOrigin(B.player, d0, B.player.air > 1.2), back, 0xa06bff, { n: 3, dur: 1.1, sag: 0.5 }); }
  Sfx.skill && Sfx.skill('portal');
  B.vfx.voidGrip(center, R, {
    onGrip: (power) => {
      shake(0.5 + power * 0.5); buzz(HAPTIC.heavy); if (power >= 1) Sfx.skill && Sfx.skill('grip');
      if (isBld) {
        if (tgt.b.alive) {
          hitBuilding(tgt.b, Math.round(VOID_GRIP.dmg * VOID_GRIP.bld * power), center.clone(), 'player', 1.2);
          B.arena.blast(center.x, Math.max(0.6, center.y * 0.6), center.z, R * 0.9, 0.5 * power, tgt.b.id, B.lite ? 16 : 34);
          B.arena.pull(center.x, center.y, center.z, R * 1.15, 0.7 * power, 0.12);
          B.vfx.debris(center.clone().setY(0.8), 0x9a8a76, Math.round(8 * power));
          B.arena.groundHit(tgt.b.x, tgt.b.z, R * 0.55, 0.6 * power);
        }
      } else if (B.enemy.alive) {
        damageUnit('enemy', Math.round(VOID_GRIP.dmg * power), 'player');
        B.enemy.stun = Math.max(B.enemy.stun || 0, 0.8);
      }
    },
  });
  paintPractice();
  return true;
}
/* 👧 보라 트윈테일·흰 드레스풍 스킨 — 절차적 부위만, 기존 직업 캐릭터 위에 얹어 전환해요.
   홈 화면 토글과 같은 저장값(farm-skin)을 써요. */
function skinOn() { try { return localStorage.getItem('farm-skin') === 'twin'; } catch (e) { return false; } }
function buildSkinOverlay() {
  const g = new THREE.Group(); g.name = 'twin-skin';
  const hair = new THREE.MeshLambertMaterial({ color: 0x8a5cff });
  const hairD = new THREE.MeshLambertMaterial({ color: 0x6a3fd8 });
  const dress = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const ribbon = new THREE.MeshLambertMaterial({ color: 0xff5a7a });
  const add = (geo, m, x, y, z, rx = 0, rz = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.rotation.set(rx, 0, rz); q.castShadow = !B.lite; g.add(q); return q; };
  add(new THREE.SphereGeometry(0.32, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hair, 0, 1.44, -0.02); // 머리 덮개
  for (const sx of [-1, 1]) {   // 양갈래 트윈테일: 묶음 + 길게 늘어진 머리 + 끝
    add(new THREE.SphereGeometry(0.13, 10, 8), ribbon, sx * 0.3, 1.62, -0.02);
    add(new THREE.CylinderGeometry(0.1, 0.16, 0.95, 8), hair, sx * 0.42, 1.08, -0.06, 0, sx * 0.16);
    add(new THREE.ConeGeometry(0.16, 0.4, 8), hairD, sx * 0.5, 0.48, -0.06, Math.PI, sx * 0.1);
    add(new THREE.CylinderGeometry(0.055, 0.055, 0.5, 6), dress, sx * 0.36, 1.02, 0.05, 0, sx * 0.5); // 흰 소매 팔
  }
  add(new THREE.ConeGeometry(0.55, 0.85, 14), dress, 0, 0.62, 0);          // 흰 드레스 치마
  add(new THREE.CylinderGeometry(0.24, 0.32, 0.45, 12), dress, 0, 1.12, 0); // 상의
  add(new THREE.TorusGeometry(0.26, 0.05, 6, 16), ribbon, 0, 0.98, 0, Math.PI / 2); // 허리 리본 띠
  add(new THREE.ConeGeometry(0.11, 0.24, 6), ribbon, -0.14, 1.3, 0.24, 0, 1.1);      // 가슴 리본
  add(new THREE.ConeGeometry(0.11, 0.24, 6), ribbon, 0.14, 1.3, 0.24, 0, -1.1);
  g.visible = skinOn();
  return g;
}
function applySkin() { if (B.skin) B.skin.visible = skinOn(); paintPractice(); }
function toggleSkin() {
  try { localStorage.setItem('farm-skin', skinOn() ? '' : 'twin'); } catch (e) { }
  applySkin();
  toast(skinOn() ? '👧 보라 트윈테일·흰 드레스 스킨으로 바꿨어요' : '🧙 기본 직업 모습으로 돌아왔어요', 1600);
}

/** 🦊 콘 — 차원 여우 궁극기 (연습장·1:1 공용, 모험은 game.js 같은 정의) */
function castKon(src = 'button') {
  if (!B.ready || B.over || !B.player.alive) return false;
  if (!B.practice && B.konCd > 0.02) { toast(`🦊 콘 · ${B.konCd.toFixed(1)}초 뒤에 다시`, 900); return false; }
  if (!B.practice && !canPaySkillKi(KON_ULT.ki)) { toast(`⚡ 기가 모자라요 · 콘은 ${KON_ULT.ki} 필요 (지금 ${Math.floor(B.player.ki)})`, 1200); kiWarn(); return false; }
  const tgt = currentTarget();
  if (!tgt) { toast('🦊 물 대상이 없어요', 900); return false; }
  if (!B.practice) paySkillKi(KON_ULT.ki); recoilToTarget(1.15);
  B.konCd = B.practice ? 0 : KON_ULT.cd;
  B.player.castT = 0.55;
  const center = tgt.kind === 'building' ? V(tgt.b.x, Math.min(tgt.b.top * 0.5, 4), tgt.b.z) : tgt.pos.clone(); // v74 상대 고도
  const R = clamp(KON_ULT.splash * 0.62, 5, 8);
  toast('🦊 콘! 다른 차원의 여우가 와요', 1400);
  { const d0 = dirTo(B.player, center), back = center.clone().addScaledVector(d0, 5.2).add(V(0, 1.8, 0)); // v74 여우는 상대 뒤에서
    B.vfx.dimensionPortal && B.vfx.dimensionPortal(back, center, 0xff4a3c, { R: 2.0, dur: 2.4 });
    B.vfx.tetherThreads && B.vfx.tetherThreads(back, center.clone(), 0xff6a4a, { n: 5, dur: 1.4, sag: 0.6 }); }   // 🦊 내 뒤 차원에서 길게 뻗어 물기
  Sfx.skill && Sfx.skill('kon');
  const redEl = el('mb-konred');
  if (redEl) { redEl.style.opacity = '1'; clearTimeout(castKon._rt); castKon._rt = setTimeout(() => { redEl.style.opacity = '0'; }, 2900); }
  buzz(HAPTIC.heavy);
  B.vfx.konFox(center, R, {
    onBite: () => {   // 한입에 물고 조이는 순간 — 범위 건물 단계 붕괴·적 피해
      shake(1.3); buzz(HAPTIC.heavy); Sfx.cast && Sfx.cast('meteor');
      for (const b of B.buildings) {
        if (!b.alive || b.side === 'player') continue;
        const d = Math.hypot(b.x - center.x, b.z - center.z);
        if (d > KON_ULT.splash + (b.radius || 3)) continue;
        const fall = clamp(1.15 - d / (KON_ULT.splash * 1.5), 0.35, 1.15);
        hitBuilding(b, Math.round(KON_ULT.dmg * KON_ULT.bld * fall), V(b.x, Math.min(b.top * 0.5, 4), b.z), 'player', 1.5, !!b.cover);
      }
      if (B.enemy.alive && Math.hypot(B.enemy.pos.x - center.x, B.enemy.pos.z - center.z) <= KON_ULT.splash) {
        damageUnit('enemy', KON_ULT.dmg, 'player');
        B.enemy.stun = Math.max(B.enemy.stun || 0, 1.4);
      }
      B.arena.blast(center.x, 2.2, center.z, KON_ULT.splash, 1.15, null, B.lite ? 30 : 70);
    },
    onBlast: () => {   // 폭발 — 나무 쓰러짐/그을림, 지면 그을음·크레이터, 잔해
      shake(1.8); buzz(HAPTIC.heavy);
      const burnt = B.arena.burnTrees ? B.arena.burnTrees(center.x, center.z, KON_ULT.splash) : 0;
      B.arena.groundHit(center.x, center.z, R * 0.85, 1.6);
      B.arena.scorch(center.x, center.z, R * 1.5, 1.4);
      B.arena.crater(center.x + R * 0.4, center.z + R * 0.3, R * 0.5, 1.2);
      B.vfx.debris(center.clone().setY(1), 0x8a6a55, 26);
      if (burnt) toast(`🔥 나무 ${burnt}그루가 쓰러지고 그을렸어요 — 🏢 리셋으로 복구`, 1800);
    },
  });
  paintPractice();
  return true;
}

/* 🌑 어둠 펄스 — 포털·균열이 열릴 때 주변이 잠깐 어두워져요(새 라이트 없이 화면 비네트 재사용) */
function dimPulse(ms = 1000, alpha = 0.8) {
  const d = el('mb-dim'); if (!d) return;
  d.style.opacity = String(alpha);
  clearTimeout(dimPulse._t);
  dimPulse._t = setTimeout(() => { d.style.opacity = '0'; }, ms);
}

/** 🕳️ 싱크홀 포털 — 바닥·하늘 포털 쌍으로 3회 낙하 루프, 회차마다 낙하 데미지 증가 (연습장·1:1 공용) */
function castSinkhole(src = 'button') {
  if (!B.ready || B.over || !B.player.alive) return false;
  if (!B.practice && B.sinkCd > 0.02) { toast(`🕳️ 싱크홀 · ${B.sinkCd.toFixed(1)}초 뒤에 다시`, 900); return false; }
  if (!B.practice && !canPaySkillKi(SINKHOLE.ki)) { toast(`⚡ 기가 모자라요 · 싱크홀은 ${SINKHOLE.ki} 필요 (지금 ${Math.floor(B.player.ki)})`, 1200); kiWarn(); return false; }
  const tgt = currentTarget();
  if (!tgt) { toast('🕳️ 삼킬 대상이 없어요', 900); return false; }
  if (!B.practice) paySkillKi(SINKHOLE.ki); recoilToTarget(0.72);
  B.sinkCd = B.practice ? 0 : SINKHOLE.cd;
  B.player.castT = 0.5;
  const center = tgt.kind === 'building' ? V(tgt.b.x, 0, tgt.b.z) : tgt.pos.clone().setY(Math.max(0, (tgt.u ? tgt.u.air : 0))); // v74 공중 상대 발밑
  toast('🕳️ 싱크홀 포털! 어둠이 열리고 가장자리가 타올라요', 1300); dimPulse(1500, 0.85);
  { const d0 = dirTo(B.player, center);
    B.vfx.tetherThreads && B.vfx.tetherThreads(handOrigin(B.player, d0, B.player.air > 1.2), center.clone().setY(0.25), 0xa06bff, { n: 6, dur: 1.5, sag: 2.4 }); }   // 🕳️ 내 손에서 보라 실 줄기가 땅으로
  Sfx.skill && Sfx.skill('sinkhole');
  buzz(HAPTIC.heavy);
  const dropCenter = center.clone(); dropCenter.x += 4.5; dropCenter.z += 3.5;   // 다른 위치 공중에서 떨어져요
  const foeIn = () => B.enemy.alive && !isAirborne(B.enemy) && Math.hypot(B.enemy.pos.x - center.x, B.enemy.pos.z - center.z) <= SINKHOLE.splash;   // 공중이면 싱크홀에 안 빠짐
  B.vfx.sinkhole(center, R, {
    dropPos: dropCenter,
    onSwallow: (loop) => {   // 삼키는 순간(회차) — 첫 회차만 건물 붕괴, 적은 포털로 사라져요
      shake(1.0); buzz(HAPTIC.heavy);
      for (const b of B.buildings) {
        if (!b.alive || b.side === 'player') continue;
        const d = Math.hypot(b.x - center.x, b.z - center.z);
        if (d > SINKHOLE.splash + (b.radius || 3)) continue;
        const fall = clamp(1.1 - d / (SINKHOLE.splash * 1.5), 0.3, 1.1);
        if (loop === 1) hitBuilding(b, Math.round(SINKHOLE.dmg * SINKHOLE.bld * 0.55 * fall), V(b.x, 0.8, b.z), 'player', 1.3, !!b.cover);
      }
      B.arena.pull(center.x, 0.4, center.z, R * 1.25, 1.1, 0.35);
      B.arena.groundHit(center.x, center.z, R * 0.8, 1.1);
      if (foeIn()) {
        B.enemy.stun = Math.max(B.enemy.stun || 0, 5.2);   // 루프 끝까지 경직
        B.enemy.pos.x = center.x; B.enemy.pos.z = center.z;   // 구멍으로 떨어져 사라져요
        B.enemy.air = 0; B.enemy.kv.set(0, 0, 0); B.enemy.kvY = 0;
        if (B.enemy.obj) B.enemy.obj.visible = false;
        if (B.bot) B.bot.visible = false;
      }
    },
    onDrop: (loop) => {   // 하늘 포털에서 낙하 — 회차마다 빠르고 아프게, 마지막은 다른 위치 착지
      shake(1.7); buzz(HAPTIC.heavy); Sfx.cast && Sfx.cast('meteor');
      for (const b of B.buildings) {
        if (!b.alive || b.side === 'player') continue;
        const d = Math.hypot(b.x - center.x, b.z - center.z);
        if (d > SINKHOLE.splash + (b.radius || 3)) continue;
        const fall = clamp(1.15 - d / (SINKHOLE.splash * 1.5), 0.35, 1.15);
        hitBuilding(b, Math.round(SINKHOLE.dmg * SINKHOLE.bld * (loop >= 3 ? 0.75 : 0.22) * fall), V(b.x, Math.min(b.top * 0.4, 3), b.z), 'player', 1.6, !!b.cover);
      }
      const land = loop >= 3 ? dropCenter : center;
      B.arena.blast(land.x, 1.2, land.z, SINKHOLE.splash, 1.1 + loop * 0.25, null, B.lite ? 22 : 52);
      if (loop >= 3) { B.arena.crater(dropCenter.x, dropCenter.z, R * 0.75, 1.5); B.arena.scorch(dropCenter.x, dropCenter.z, R * 1.25, 1); }
      B.vfx.debris(land.clone().setY(0.8), 0x8a7a66, loop >= 3 ? 28 : 12);
      if (B.enemy.alive && (foeIn() || (B.enemy.obj && !B.enemy.obj.visible))) {
        B.enemy.pos.x = land.x; B.enemy.pos.z = land.z;
        B.enemy.air = 15; B.enemy.kvY = -(3 + loop * 4); B.enemy.flying = false; B.enemy.flyMode = false;   // 회차마다 더 빠르게 낙하
        if (B.enemy.obj) B.enemy.obj.visible = true;
        if (B.bot) B.bot.visible = true;
        damageUnit('enemy', Math.round(SINKHOLE.dmg * [0.32, 0.48, 0.8][loop - 1]), 'player');   // 낙하 데미지 누적 증가
        B.enemy.stun = Math.max(B.enemy.stun || 0, loop >= 3 ? 1.1 : 1.6);
        if (loop >= 3) { const away = B.enemy.pos.clone().sub(B.player.pos).setY(0); if (away.lengthSq() > 0.01) B.enemy.kv.addScaledVector(away.normalize(), 9); }
      }
    },
  });
  paintPractice();
  return true;
}

/** 🗡️ 베기 — 거대한 궤적 두 번이 건물을 4조각으로 가르고, 맞은 적은 멀리 날아가요 (연습장·1:1 공용) */
function castShadow(src='button'){
  if(!B.ready||B.over||!B.player.alive) return false;
  const now=performance.now();
  if(!B.practice && (B.tenCdUntil.shadow||0)>now){toast('🌑 그림자 이동 · 쿨타임 중',900);return false;}
  if(!B.practice && !canPaySkillKi(SHADOW.ki)){toast(`⚡ 기가 모자라요 · 그림자 이동은 ${SHADOW.ki} 필요`,1100);kiWarn();return false;}
  if(!B.practice){paySkillKi(SHADOW.ki);B.tenCdUntil.shadow=now+SHADOW.cd*1000;}
  const from=B.player.pos.clone(), tgt=currentTarget();
  const tp=tgt&&tgt.pos?tgt.pos.clone().setY(0):from.clone().add(V(Math.sin(B.player.face||0),0,Math.cos(B.player.face||0)).multiplyScalar(9));
  const back=tp.clone().sub(from).setY(0); if(back.lengthSq()<.01)back.set(0,0,1); back.normalize();
  const dest=tp.clone().addScaledVector(back,2.2); dest.y=0;
  // 🌑 녹아 사라지기: 먹선 잔상 5겹 + 보라 링 + 검은 입자
  for(let i=0;i<5;i++){ const p=from.clone().lerp(dest,i/4); B.vfx.ring(p.clone().setY(.12),i%2?0x8a5cff:0x1a1030,2.6-i*.25,.55); B.vfx.burst(p.clone().add(V(0,1.1,0)),i%2?0xb98cff:0x2a1a4a,8,0.8); }
  B.vfx.cleanFx(dest.clone(),0x8a5cff,3,1.15); dimPulse(650,0.5);   // 🌑 v49 과노출 수정: cleanFx 겹침 제거 + 어둠 펄스로 먹선 대비
  B.player.pos.copy(dest); if(B.player.last)B.player.last.copy(dest); B.player.face=Math.atan2(tp.x-dest.x,tp.z-dest.z); B.player.castT=.55;
  if(window.mangaSfx)mangaSfx('스윽… 서걱!'); toast('🌑 18번 그림자 이동!',1200); buzz(HAPTIC.heavy); shake(.7);
  Sfx.skill&&Sfx.skill('slash');
  later(.16,()=>{ B.vfx.bigSlash(tp.clone().add(V(0,1.2,0)),3.6,{yaw:B.player.face,onCut:(st)=>{if(st===2)impact(tp.clone().setY(1),SHADOW,1.05,'player',1.15);}}); });
  return true;
}
function castBigSlash(src = 'button') {
  if (!B.ready || B.over || !B.player.alive) return false;
  if (!B.practice && B.slashCd > 0.02) { toast(`🗡️ 베기 · ${B.slashCd.toFixed(1)}초 뒤에 다시`, 900); return false; }
  if (!B.practice && !canPaySkillKi(BIG_SLASH.ki)) { toast(`⚡ 기가 모자라요 · 베기는 ${BIG_SLASH.ki} 필요 (지금 ${Math.floor(B.player.ki)})`, 1200); kiWarn(); return false; }
  const tgt = currentTarget();
  if (!tgt) { toast('🗡️ 벨 대상이 없어요', 900); return false; }
  if (!B.practice) paySkillKi(BIG_SLASH.ki); recoilToTarget(0.95);
  B.slashCd = B.practice ? 0 : BIG_SLASH.cd;
  B.player.castT = 0.5;
  const isBld = tgt.kind === 'building';
  const center = isBld ? V(tgt.b.x, Math.min(tgt.b.top * 0.5, 4.5), tgt.b.z) : tgt.pos.clone(); // v74 상대 고도 유지
  const R = isBld ? clamp((tgt.b.radius || 3) * 1.5, 4.5, 8) : 4.5;
  const yaw = Math.atan2(center.x - B.player.pos.x, center.z - B.player.pos.z);
  toast('🗡️ 베기 균열! 검은 틈 가장자리가 불타요', 1300); dimPulse(900, 0.7);
  Sfx.skill && Sfx.skill('slash');
  buzz(HAPTIC.heavy);
  B.vfx.bigSlash(center, R, {
    yaw,
    onCut: (stage) => {
      shake(stage === 2 ? 1.6 : 1.0); buzz(HAPTIC.heavy);
      // 사분면마다 따로 때려 4조각으로 갈라지는 느낌 — 블록이 사방으로 튀어요
      for (const b of B.buildings) {
        if (!b.alive || b.side === 'player') continue;
        const d = Math.hypot(b.x - center.x, b.z - center.z);
        if (d > BIG_SLASH.splash + (b.radius || 3)) continue;
        const fall = clamp(1.2 - d / (BIG_SLASH.splash * 1.4), 0.35, 1.2);
        const qx = stage === 1 ? (b.x >= center.x ? 1 : -1) : (b.z >= center.z ? 1 : -1);
        hitBuilding(b, Math.round(BIG_SLASH.dmg * BIG_SLASH.bld * 0.62 * fall),
          V(b.x + qx * (b.radius || 2) * 0.4, Math.min(b.top * (stage === 1 ? 0.65 : 0.35), 5), b.z), 'player', 1.7, !!b.cover);
        B.arena.blast(b.x, Math.min(b.top * 0.5, 3.5), b.z, (b.radius || 3) * 1.15, 0.95, b.id, B.lite ? 18 : 40);
      }
      if (stage === 2) {
        B.arena.groundHit(center.x, center.z, R * 0.7, 1.2);
        B.vfx.debris(center.clone().setY(0.8), 0xc7b299, 26);
        if (B.enemy.alive && Math.hypot(B.enemy.pos.x - center.x, B.enemy.pos.z - center.z) <= BIG_SLASH.splash) {
          damageUnit('enemy', BIG_SLASH.dmg, 'player');
          const away = B.enemy.pos.clone().sub(B.player.pos).setY(0);
          if (away.lengthSq() < 0.01) away.set(Math.sin(yaw), 0, Math.cos(yaw));
          B.enemy.kv.addScaledVector(away.normalize(), 26);   // 멀리 날아가요
          B.enemy.kvY = Math.max(B.enemy.kvY || 0, 8.5);
          B.enemy.stun = Math.max(B.enemy.stun || 0, 1.0);
        }
      }
    },
  });
  paintPractice();
  return true;
}

/* 🎙️ 음성 공격 — 스킬 이름을 말하면 발동 (연습장·1:1 공용, 모험은 game.js가 같은 모듈 사용) */
/* 🐌 슬로우 + 공격 카운터: 큰 공격이 날아오면 시간을 늦추고, 그때 스킬을 쓰면
   날아오는 공격 자체를 부숴요(공격을 공격으로 파괴). */
function battleSlowOn() { return performance.now() < (B.slowUntil || 0); }
/* 📏 v66 거리 규칙: 고도 차이까지 포함한 3D 거리. 100m 안=온전한 데미지.
   100m 밖=던지는 것(투사체·빔·운석·파편)만 닿되 거리만큼 약해지고, 소환·지면·즉발형은 닿지 않아요. */
const FULL_RANGE = 100;
const THROWN_KEYS = new Set(['fire','frost','meteor','volley','pierce','wave','blackhole','runebeam','zap','debris','bolt']);
function dist3d(a, b) { return Math.hypot(a.pos.x - b.pos.x, (a.air || 0) - (b.air || 0), a.pos.z - b.pos.z); }
function rangeFactor(caster, target, sk) {
  if (!caster || !target || B.practice) return 1;
  const d = dist3d(caster, target);
  if (d <= FULL_RANGE) return 1;
  const thrown = THROWN_KEYS.has(sk && sk.key) || ['projectile','volley','pierce','wave','meteor','bolt','zap','energywave'].includes(sk && sk.kind);
  if (!thrown) return 0;
  return Math.max(0.2, 1 - (d - FULL_RANGE) / 180);
}
function rangeToast(caster, target, sk) {
  const d = Math.round(dist3d(caster, target)); if (d <= FULL_RANGE) return;
  const f = rangeFactor(caster, target, sk);
  toast(f === 0 ? `📏 너무 멀어요 (${d}m) — 소환·지면 스킬은 100m 안에서만 닿아요. 던지는 스킬이나 가까이 가세요` : `📏 먼 거리 (${d}m) — 던진 스킬만 닿고 위력이 ${Math.round(f * 100)}%로 줄어요`, 1700);
}
/* 🔗 v66 하늘 연계: 다른 스킬을 2.5초 안에 이어 쓰면 연계 카운트+기 소량 회복, 막기 성공 직후엔 반격 창 */
function skyLink(key) {
  if (!B.skyClash || !B.player) return;
  const now = performance.now(), L = B.skyLinkState || (B.skyLinkState = { key: '', until: 0, n: 0 });
  if (now < L.until && L.key && L.key !== key) { L.n = Math.min(5, L.n + 1); B.player.ki = Math.min(100, B.player.ki + 4 + L.n * 2);
    dmgText(B.player.pos.clone().add(V(0, 2.6 + B.player.air, 0)), `🔗 연계 x${L.n + 1}!`, '#7fe8ff', true); }
  else L.n = 0;
  L.key = key; L.until = now + 2500;
}
function paintSlowBtn() { const b = el('mb-slow'); if (!b) return; const now = performance.now(); const cd = Math.max(0, (B.slowCdUntil || 0) - now) / 1000; b.classList.toggle('on', battleSlowOn()); b.classList.toggle('off', !battleSlowOn() && cd > 0.02); const c = b.querySelector('.cd'); if (c) c.textContent = !battleSlowOn() && cd > 0.02 ? cd.toFixed(1) : ''; }
function incomingBig() {
  if (!B.player) return null;
  let best = null, bd = battleSlowOn() ? 46 : 34;   // v68 슬로우 중 상쇄 범위 확대
  for (const p of B.projectiles) {
    if (p.owner !== 'bot' || p.dead || !p.core) continue;
    const d = p.core.position.distanceTo(B.player.pos.clone().setY(B.player.air + 1));
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
function toggleBattleSlow() {
  if (!B.open || !B.ready) return;
  const now = performance.now();
  if (battleSlowOn()) { B.slowUntil = 0; toast('🐌 슬로우 해제', 900); paintSlowBtn(); return; }
  if (now < B.slowCdUntil) { toast('🐌 슬로우 충전 중…', 900); return; }
  B.slowUntil = now + 3600; B.slowCdUntil = now + (B.skyClash ? 4800 : 6000); paintSlowBtn();
  if (B.player && B.vfx.clockCircle) B.vfx.clockCircle(B.player.pos.clone().setY(B.player.air), 4.4, 3.6); // 🕰️ 시계 마법진
  if (window.mangaSfx) mangaSfx('째깍… 우우웅');
  const inc = incomingBig();
  toast(inc ? '🐌 슬로우! 지금 스킬로 날아오는 공격을 부수세요!' : '🐌 슬로우! 큰 공격이 오면 스킬로 부수세요', 2200);
  buzz(30);
}
function counterIncoming() {
  if (!battleSlowOn()) return false;
  if (performance.now() - (B.counterAt || 0) < 450) return false; // 슬로우 중 스킬로 날아오는 공격을 잘라내요
  B.counterAt = performance.now();
  const p = incomingBig(); if (!p) return false;
  const pos = p.core.position.clone();
  p.dead = true; p.countered = true;
  B.projectiles = B.projectiles.filter((x) => x !== p);
  try { p.dispose && p.dispose(); } catch (e) {}
  safe('counterFx', () => { B.vfx.explosion(pos, 0x9fe8ff, 1.25); B.vfx.explosion(pos, 0xffdd88, .8); explosionWave(pos, 6.5, 0.8); });   // v84 상쇄 폭발에도 날아가요
  dmgText(pos.clone().add(V(0, 1.2, 0)), '💥 스킬로 잘라냄!', '#9fe8ff', true); B.clashes = (B.clashes || 0) + 1;
  // 🪨 중력 파편 반격: 잘라낸 파편을 잡아 적에게 던져요 (긴박한 카메라 킥 포함)
  if (B.enemy && B.enemy.alive) { const rockSk = { key: 'debris', kr: '파편', dmg: 14, splash: 3.2, size: 1.25, speed: 34, range: 64, col: 0x8a7a68, glow: 0xffd23e, vis: 'orb' };
    later(0.18, () => { if (!B.open || B.over || !B.enemy.alive) return; shake(0.55); B.fovKick = Math.max(B.fovKick || 0, 0.5);
      fly('player', rockSk, pos.clone(), B.enemy.pos.clone().add(V(0, B.enemy.air + 1, 0)), (hp) => { B.vfx.explosion(hp, 0xffd23e, 1.05); blastAt(hp.clone().setY(0), rockSk, 0.8); }, { style: 'orb', speed: 34, hitR: 1.25, curve: 0.6 }); }); }
  B.slowUntil = Math.min(B.slowUntil, performance.now() + 700);
  buzz([35, 30, 70]); shake(.45);
  return true;
}
/* 🎯 v70 선택된 기술 — "1번"=선택만, "1번 스킬"=발동, 공격 버튼 길게=차징 공격 */
function paintSelected() {
  const em = el('mb-basic-em'), lb = el('mb-basic-label'), bb = el('mb-basic');
  const ten = B.selectedSkill ? TEN_BY_KEY[B.selectedSkill] : null;
  if (em) em.textContent = ten ? ten.em : '⚡';
  if (lb) lb.textContent = ten ? `${ten.n}번 ${ten.kr}` : '공격';
  if (bb) bb.classList.toggle('arming', !!ten);
}
function selectSkill(key, quiet = false) {
  if (!TEN_BY_KEY[key]) return false;
  B.selectedSkill = key; paintSelected();
  if (!quiet) { toast(`🎯 ${skillNameLabel(TEN_BY_KEY[key])} 선택 — 공격 버튼 길게 차징, 또는 “${TEN_BY_KEY[key].n}번 스킬”`, 1500); buzz(12);
    if (B.player && B.vfx) B.vfx.ring(B.player.pos.clone().setY(B.player.air + 0.15), 0xff8a2a, 2.4, 0.5); }
  return true;
}
function voiceSkill(key, text, meta) {
  if (key === 'zoltraak') { const full = /풀차지|대폭발/.test(text || ''); B.voiceMatch = full ? '⚡ 졸트라크 대폭발' : '⚡ 졸트라크'; paintVoice(); basicAttack(full ? 1 : 0.55, 'voice', handDepth()); toast(full ? '⚡ 졸트라크 대폭발!' : '⚡ 졸트라크!', 900); return; }   // v84 음성 졸트라크
  if (key === 'slow') { toggleBattleSlow(); return; }
  if (key === 'rise' || key === 'dive' || key === 'land') {   // 🪐 음성 비행
    const P = B.player; if (!P || !P.alive) return;
    if (key === 'rise') { P.flyMode = true; P.flyHold = true; B.voiceFlyUntil = performance.now() + 6000; toast('🪐 하늘 끝까지 올라가요!', 1100); }
    else if (key === 'dive') { P.flyMode = false; P.flyHold = false; P.hoverT = 0; B.voiceFlyUntil = 0; toast('🪂 급강하!', 900); }
    else quickLand();
    return;
  }
  // 🖐️ 수인 준비 중 기술 이름을 외치면 확정 시전(준비와 같은 이름일 때만)
  if (B.hands && B.hands.confirmSealVoice && B.sealPrep && B.sealPrep.key === key && B.hands.confirmSealVoice(key)) { drainIntents(); return; }
  if (!B.open || !B.ready || B.over) return;
  const ten = TEN_BY_KEY[key];
  B.voiceMatch = key === 'domain' ? '영역전개' : ten ? skillNameLabel(ten) : (SKILL_BY_KEY[key] ? SKILL_BY_KEY[key].kr : key);
  paintVoice();
  if (ten && meta && meta.intent === 'select') { selectSkill(key); return; } // v75 번호는 바로 발동, "선택"일 때만 선택
  if (ten) selectSkill(key, true);
  voiceFocusCast(key);
}
/* 🎯 음성 전투 규칙 — 앞에 대상이 있으면 초점 명중, 없어도 바라보는 쪽으로 나가요.
   · 상대가 안 보이거나 거리 밖이면 정면 지점으로 발동해요(자동 명중만 없음).
   · 거리 안이면 자동 명중 조준으로 나가요.
   · v68 즉시 발동 — 상대가 대쉬하면 데미지만 피하고 스킬 애니메이션은 끝까지 나와요.
   · 연습장은 정면 초점 건물 기준이에요. */
function voiceFocusCast(key) {
  if (key === 'dash') { dash('player'); toast('💨 대쉬!', 700); return true; }
  if (key === 'barrier') return castBarrier('voice');   // 🛡️ 방어 스킬은 정면 상대가 없어도 발동
  const ten = TEN_BY_KEY[key];
  const sk = SKILL_BY_KEY[key] || {};
  const range = sk.range || 64;
  if (B.practice) {
    const t = frontTarget();
    if (t && t.kind !== 'point') B.lockId = t.id; else B.lockId = null;
    toast(`🎯 정면 ${t && t.kind === 'building' ? '건물' : t && t.kind === 'unit' ? '상대' : '방향'} — ${ten ? skillNameLabel(ten) : key}!`, 900);
    return castTenSkill(key, 'voice');
  }
  const E = B.enemy, P = B.player;
  if (!E || !E.alive) { B.lockId = null; return castTenSkill(key, 'voice'); }   // 대상 없어도 정면으로
  const dx = E.pos.x - P.pos.x, dz = E.pos.z - P.pos.z;
  const dist = dist3d(P, E);   // v66 고도 차이 포함
  const fx = Math.sin(B.camYaw), fz = Math.cos(B.camYaw);
  const dot = dist > 0.01 ? (dx * fx + dz * fz) / dist : 1;
  if (E.inside || E.seen === false || dot < 0.35 || dist > Math.max(range, FULL_RANGE)) { rangeToast(P, E, sk);
    B.lockId = null;   // 안 보이거나 거리 밖 — 자동 명중 없이 바라보는 쪽으로 발동
    return castTenSkill(key, 'voice');
  }
  B.lockId = 'bot';
  const snap = E.pos.clone();
  // v68 상대가 대시로 피하더라도 스킬 애니메이션은 끝까지 나와요 — 즉시 발동하고,
  // 투사체·폭발은 처음 조준한 자리로 날아가 대시한 상대는 데미지만 피해요(스킬 취소 없음).
  toast(`🎯 ${ten ? skillNameLabel(ten) : key}!`, 900);
  B.vfx.ring(snap.clone().setY(0.15), 0xff8a2a, 2.2, 0.45);
  const ok = castTenSkill(key, 'voice');
  if (ok) setTimeout(() => { if (B.open && E.alive && (E.dash || E.pos.distanceTo(snap) > 4.5)) dmgText(snap.clone().add(V(0, 2.1, 0)), '회피!', '#dff6ff', true); }, 650);
  return ok;
}

/* 🔟 핵심 스킬 10종 — 번호 음성 중심, 탭 발동. 연습장 쿨타임 없음. */
B.tenCdUntil = {};
function openBook() {
  const m = el('mb-book'); if (!m) return; m.classList.remove('hidden');
  const grid = el('mb-book-grid');
  grid.innerHTML = TEN_SKILLS.map((sk) => { const locked=sk.key==='shadow'&&!storyUnlocked('shadow'); return `<button type="button" class="mb-book-item" data-ten="${sk.key}" style="${locked?'filter:grayscale(1) brightness(.55)':''}"><span class="no">${skillCallLabel(sk)}</span> <b>${locked?'🔒 ???':sk.em+' '+sk.kr}</b> <span class="cd">쿨 ${sk.cd}초</span><p>${locked?'스토리 1장 보스를 깨야만 얻을 수 있어요 (연습 미리보기 가능)':sk.desc}</p></button>`; }).join('');
  grid.querySelectorAll('[data-ten]').forEach((b) => b.addEventListener('click', () => { el('mb-book').classList.add('hidden'); castTenSkill(b.dataset.ten, 'book'); }));
}
const CLEAN_MODE = { shadow: 3, barrier: 4, fire: 0, frost: 1, meteor: 0, blackhole: 2, voidgrip: 3, kon: 3, sinkhole: 2, bigslash: 3, aptdrop: 0, tidal: 2, runebeam: 2, firewave: 0, terra: 3, domain: 4 };
const _tenCastGuard = {};
function castTenSkill(key, from = 'ten', chargeLv = null) { if(key==='shadow' && !B.practice && !storyUnlocked('shadow')){ toast('🔒 18번 그림자 이동 — 스토리 1장 보스를 깨야만 얻을 수 있어요',1800); return false; } polishRecord('skills', 1); if (key === 'domain') polishRecord('domains', 1);
  if (B.hero && B.hero.userData.motion) { B.hero.userData.motion.castKey = key; B.hero.userData.motion.castAt = performance.now() * 0.001; }   // 🎭 스킬별 시전 자세
  if (!B.open || !B.ready || B.over || B.paused) return false;
  const _now = performance.now();
  if (_now - (_tenCastGuard[key] || 0) < 750) return false;   // 버튼+음성+손 동시 입력도 한 번만
  _tenCastGuard[key] = _now;
  counterIncoming(); skyLink(key); if (B.enemy && B.enemy.alive) rangeToast(B.player, B.enemy, SKILL_BY_KEY[key] || {}); // 슬로우 중 스킬 = 날아오는 공격 파괴 + 연계
  if (['voidgrip','kon','sinkhole','bigslash','aptdrop','tidal','domain','runebeam','firewave','terra'].includes(key) && performance.now() > (B.castSlowCd || 0)) { B.castSlowUntil = performance.now() + 450; B.castSlowCd = performance.now() + 2500; }   // 🎬 v63 필살 슬로우
  // ✨ 셰이더 링·얇은 궤적·소수 입자로 깔끔한 실루엣 (모델·텍스처 없음)
  const ct = currentTarget();
  const cp = ct && ct.pos ? ct.pos.clone().setY(ct.u ? ct.u.air : Math.max(0, ct.pos.y - 1)) : B.player.pos.clone().setY(B.player.air); // v74 마법진 상대 높이
  const csk = SKILL_BY_KEY[key];
  B.vfx.cleanFx && B.vfx.cleanFx(cp, csk ? csk.glow : 0xff8a2a, CLEAN_MODE[key] ?? 0, key === 'kon' || key === 'domain' || key === 'aptdrop' || key === 'tidal' || key === 'runebeam' || key === 'firewave' || key === 'terra' ? 1.7 : key === 'voidgrip' || key === 'bigslash' ? 1.4 : 1, key);
  // v77 밀도 발전: 시전자 발밑 다겹 마법진 + 대상 이중 링을 겹쳐 필살기 질감을 전 스킬로 확장(입자 상한 안)
  if (B.vfx) { const _c = csk ? csk.glow : 0xff8a2a, _pp = B.player.pos.clone().setY(B.player.air + 0.08);
    B.vfx.ring(_pp, _c, 2.6, 0.55); B.vfx.ring(_pp.clone().setY(B.player.air + 0.55), _c, 1.7, 0.45);
    B.vfx.ring(cp.clone().setY(cp.y + 0.1), _c, 3.2, 0.5); B.vfx.burst(cp.clone().setY(cp.y + 1), _c, B.lite ? 8 : 16, 0.7); }
  // v83 예고 0.3초 동안 마법진만 보이고, 실제 발동·대지폭탄은 그 뒤에 (결계·그림자는 즉시)
  const _tenFn = { shadow: castShadow, barrier: castBarrier, voidgrip: castVoidGrip, kon: castKon, sinkhole: castSinkhole, bigslash: castBigSlash, aptdrop: castAptDrop, tidal: castTidal, domain: castDomainUlt }[key];
  if (_tenFn || key === 'runebeam' || key === 'firewave' || key === 'terra') {
    const _fire = () => { if (!B.open || B.over || !B.player.alive) return false; kiGroundBombs(cp.clone().setY(Math.max(0, cp.y)), csk); const ok = _tenFn ? _tenFn(from) : castExtra(key, from); if (ok && netOn()) netTenEvent(key, cp); return ok; };
    if (key === 'barrier' || key === 'shadow') return _fire();   // 방어·이동은 예고 없이 즉시
    B.player.castT = Math.max(B.player.castT || 0, 0.42);
    dmgText(B.player.pos.clone().add(V(0, 2.6 + B.player.air, 0)), `⏱️ ${csk ? csk.kr : key}…`, '#ffe2b0', true);
    later(0.3, _fire);   // v83 0.3초 예고 뒤 발동
    return true;
  }
  const sk = SKILL_BY_KEY[key];
  if (!sk) return false;
  const i = B.skills.findIndex((x) => x.key === key);
  if (i >= 0) { setSkillSlot(i); const cl = chargeLv === null ? (isChargeKey(key) ? 0.3 : null) : chargeLv; return cast(i, cl === null ? 0.95 : 0.35 + cl * 0.65, from, null, null, cl); }
  // 다른 직업이어도 1~4번은 그대로 나가요 (번호 명령이 직업에 안 묶이게)
  const tgt = currentTarget();
  const cost = KI_COST[TEN_BY_KEY[key].n - 1] ?? 50;
  if (!B.practice && (B.tenCdUntil[key] || 0) > _now) { toast(`${sk.em} ${sk.kr} · ${Math.ceil((B.tenCdUntil[key] - _now) / 1000)}초 뒤`, 900); return false; }
  if (!B.practice && !canPaySkillKi(cost)) { toast(`⚡ 기가 모자라요 · ${sk.kr}는 ${cost} 필요 (지금 ${Math.floor(B.player.ki)})`, 1100); kiWarn(); return false; }
  if (!B.practice) { paySkillKi(cost); B.tenCdUntil[key] = _now + sk.cd * 1000; }
  B.player.castT = 0.4;
  toast(`${sk.em} ${skillNameLabel(TEN_BY_KEY[key])}!`, 1000);
  const cl2 = chargeLv === null ? (isChargeKey(key) ? 0.3 : 0) : chargeLv;
  castSkill('player', sk, isChargeKey(key) ? 0.35 + cl2 * 0.65 : 0.95, tgt, { charge: cl2 });
  return true;
}
/* 🛡️ 결계 — 잠깐 동안 방어막이 모든 데미지를 막아요 */
function barrierActive() { return (B.barrierUntil || 0) > performance.now(); }
function castBarrier(from = 'button') {
  if (!B.ready || B.over || !B.player.alive) return false;
  const now = performance.now();
  if (!B.practice && (B.tenCdUntil.barrier || 0) > now) { toast(`🛡️ 결계 · ${Math.ceil((B.tenCdUntil.barrier - now) / 1000)}초 뒤`, 900); return false; }
  if (!B.practice && !canPaySkillKi(BARRIER.ki)) { toast(`⚡ 기가 모자라요 · 결계는 ${BARRIER.ki} 필요`, 1100); kiWarn(); return false; }
  if (!B.practice) paySkillKi(BARRIER.ki);
  B.tenCdUntil.barrier = B.practice ? 0 : now + BARRIER.cd * 1000;
  B.barrierUntil = now + BARRIER.dur * 1000;
  setWard(true, 'barrier');
  const pp = B.player.pos.clone();
  B.vfx.cleanFx && B.vfx.cleanFx(pp.clone().setY(B.player.air), 0x8a5cff, 4, 1.7); // v74 공중 결계   // v67 보라 마법진 돔
  B.vfx.castRing && B.vfx.castRing(pp, 0xff8a2a);
  B.vfx.ring(pp, 0x8a5cff, 3.6, 0.6);
  B.vfx.burst(pp.clone().add(V(0, 1.1 + B.player.air, 0)), 0xff8a2a, 16, 0.7);
  toast(`🛡️ 결계! ${BARRIER.dur}초 동안 데미지를 막아요`, 1400);
  Sfx.ward && Sfx.ward(true); buzz(HAPTIC.skill || 18);
  paintPractice(); return true;
}
function kiCells() { return Math.floor((B.player ? B.player.ki : 0) / 25); }   // 기 칸 1개 = 기 25 (최대 4칸)
const DOMAIN_RANGE = 150;   // v69 영역전개 150m (고도 포함 3D 거리)
function domainLeft() { return B.practice ? Infinity : Math.max(0, 2 - (B.domainUsed || 0)); }   // 한 게임 두 번만
function domainDist() { return (B.enemy && B.player) ? Math.hypot(B.enemy.pos.x-B.player.pos.x,(B.enemy.air||0)-(B.player.air||0),B.enemy.pos.z-B.player.pos.z) : 999; }
function domainInRange() { return B.practice || (B.enemy && B.enemy.alive && B.player && domainDist() <= DOMAIN_RANGE); }
function domainReady() { return (B.practice || kiCells() >= 4) && domainLeft() > 0; }   // 기 4칸 다 + 남은 횟수
function paintDomainBtn() { const b = el('mb-domain-ult'); if (!b) return; b.textContent = `💀 영역전개 · 남은 ${B.practice ? '∞' : domainLeft()}회`; b.classList.toggle('show', !!(B.open && B.ready && !B.over && domainReady())); }   // 버튼 옆 남은 횟수 표시
const GROUND_KEYS = new Set(['terra', 'sinkhole', 'aptdrop', 'firewave', 'tidal']);
function isAirborne(u) { return !!u && ((u.air || 0) - (typeof roofUnder === 'function' ? roofUnder(u) : 0) > 1.2 || u.flyMode || u.flying); }
function blastAt(c, sk, power = 1, ground = null) { if (B.skyClash && B.arena && B.arena.crater) { B.arena.crater(c.x, c.z, (sk.splash || 3) * 0.7, 1.6); B.arena.scorch && B.arena.scorch(c.x, c.z, (sk.splash || 3) * 1.2, 1.4); }   // v62 하늘 격돌 지형 파괴
  const isGround = ground !== null ? ground : GROUND_KEYS.has(sk.key);
  for (const b of B.buildings) {
    if (!b.alive || b.side === 'player') continue;
    const d = Math.hypot(b.x - c.x, b.z - c.z);
    if (d > sk.splash + (b.radius || 3)) continue;
    const fall = clamp(1.15 - d / (sk.splash * 1.5), 0.35, 1.15);
    hitBuilding(b, Math.round(sk.dmg * sk.bld * power * fall), V(b.x, Math.min(b.top * 0.45, 4), b.z), 'player', 1.7, !!b.cover);
  }
  const _dy = Math.abs((c.y || 0) - ((B.enemy.air || 0) + 0.9));
  if (B.enemy.alive && Math.hypot(B.enemy.pos.x - c.x, B.enemy.pos.z - c.z) <= sk.splash + (demonInfo() ? demonInfo().radius : 0) && (demonInfo() ? (c.y || 0) <= demonInfo().height + sk.splash : _dy <= Math.max(2.4, sk.splash * 0.8))) { // v86 거대 보스 범위 폭발
    const rf = rangeFactor(B.player, B.enemy, sk);
    if (rf === 0) { dmgText(B.enemy.pos.clone().add(V(0, 2.1 + (B.enemy.air || 0), 0)), '📏 너무 멀어 안 닿음!', '#dff6ff', true); }
    else if (isGround && isAirborne(B.enemy)) {   // 🌍 지면형 스킬은 하늘에 떠 있으면 데미지 없음
      dmgText(B.enemy.pos.clone().add(V(0, 2.1 + (B.enemy.air || 0), 0)), '🪽 공중 회피!', '#dff6ff', true);
    } else {
      damageUnit('enemy', Math.round(sk.dmg * power * rf), 'player');
      knockUnit(B.enemy, sk, Math.max(power, 0.75), c);   // 맞은 방향·사선 넉백+회전+햅틱
    }
  }
  B.arena.blast(c.x, 1.6, c.z, sk.splash, 1.3 * power, null, B.lite ? 34 : 80);
  B.arena.groundHit(c.x, c.z, sk.splash * 0.72, 1.4 * power);
  explosionWave(c, sk.splash + 2.6, 0.5 + 0.6 * power);   // v84
}
function castAptDrop(from = 'button') {
  if (!B.ready || B.over || !B.player.alive) return false;
  const now = performance.now();
  if (!B.practice && (B.tenCdUntil.aptdrop || 0) > now) { toast(`🏢 아파트 낙하 · ${Math.ceil((B.tenCdUntil.aptdrop - now) / 1000)}초 뒤`, 900); return false; }
  if (!B.practice && !canPaySkillKi(APT_DROP.ki)) { toast(`⚡ 기가 모자라요 · 아파트 낙하는 ${APT_DROP.ki} 필요`, 1100); kiWarn(); return false; }
  const t = currentTarget(); if (!t) { toast('🏢 떨어뜨릴 대상이 없어요', 900); return false; }
  if (!B.practice) paySkillKi(APT_DROP.ki); recoilToTarget(1.15);
  B.tenCdUntil.aptdrop = B.practice ? 0 : now + APT_DROP.cd * 1000;
  const c = t.kind === 'building' ? V(t.b.x, Math.min(t.b.top*0.5,4), t.b.z) : t.pos.clone(); // v74 상대 고도
  if (B.vfx) { const _sky = c.clone().setY(c.y + 17); B.vfx.cleanFx && B.vfx.cleanFx(_sky, 0xff8a2a, 4, 2.2); B.vfx.ring(_sky, 0xff6a1a, 7.5, 0.9); B.vfx.ring(_sky.clone().setY(c.y + 19), 0x8a5cff, 5.2, 0.9); }   // v83 하늘 마법진에서 아파트 소환
  toast('🏢 9번 아파트 낙하!', 1300); Sfx.skill && Sfx.skill('meteor'); buzz(HAPTIC.heavy); shake(0.7);
  B.vfx.aptDrop(c, clamp(APT_DROP.splash * 0.8, 6, 9), { onHit: () => { blastAt(c, APT_DROP, 1); B.arena.scorch(c.x, c.z, APT_DROP.splash * 1.1, 1.2); B.arena.crater(c.x, c.z, APT_DROP.splash * 0.55, 1.5); } });
  paintPractice(); return true;
}
function castTidal(from = 'button') {
  if (!B.ready || B.over || !B.player.alive) return false;
  const now = performance.now();
  if (!B.practice && (B.tenCdUntil.tidal || 0) > now) { toast(`🌊 차원 파도 · ${Math.ceil((B.tenCdUntil.tidal - now) / 1000)}초 뒤`, 900); return false; }
  if (!B.practice && !canPaySkillKi(TIDAL.ki)) { toast(`⚡ 기가 모자라요 · 차원 파도는 ${TIDAL.ki} 필요`, 1100); kiWarn(); return false; }
  const t = currentTarget(); if (!t) { toast('🌊 쓸어버릴 대상이 없어요', 900); return false; }
  if (!B.practice) paySkillKi(TIDAL.ki); recoilToTarget(1.15);
  B.tenCdUntil.tidal = B.practice ? 0 : now + TIDAL.cd * 1000;
  const c = t.kind === 'building' ? V(t.b.x, Math.min(t.b.top*0.5,4), t.b.z) : t.pos.clone(); // v74 상대 고도
  toast('🌊 10번 차원 파도!', 1300); Sfx.skill && Sfx.skill('portal'); buzz(HAPTIC.heavy); shake(0.8);
  B.vfx.tidalWave(c, clamp(TIDAL.splash * 0.85, 6.5, 9.5), { onHit: (stage) => { blastAt(c, TIDAL, stage === 1 ? 0.75 : 0.55); B.arena.pull(c.x, 0.4, c.z, TIDAL.splash, 1.2, 0.3); } });
  paintPractice(); return true;
}
/* 🌟11 에너지파 · 🔥12 화염 파도 · 🌍13 지형 가르기 */
function castExtra(key, from = 'button') {
  if (!B.ready || B.over || !B.player.alive) return false;
  const sk = SKILL_BY_KEY[key]; if (!sk) return false;
  const now = performance.now();
  if (!B.practice && (B.tenCdUntil[key] || 0) > now) { toast(`${sk.em} ${sk.kr} · ${Math.ceil((B.tenCdUntil[key] - now) / 1000)}초 뒤`, 900); return false; }
  if (!B.practice && !canPaySkillKi(sk.ki)) { toast(`⚡ 기가 모자라요 · ${sk.kr}는 ${sk.ki} 필요`, 1100); kiWarn(); return false; }
  const t = currentTarget(); if (!t) { toast(`${sk.em} 대상이 없어요`, 900); return false; }
  if (!B.practice) paySkillKi(sk.ki); if (key !== 'runebeam') recoilToTarget(key === 'terra' ? 0.95 : 0.72);
  B.tenCdUntil[key] = B.practice ? 0 : now + sk.cd * 1000;
  const c = t.kind === 'building' ? V(t.b.x, Math.min(t.b.top*0.5,4), t.b.z) : t.pos.clone(); // v74 상대 고도
  const n = { runebeam: 11, firewave: 12, terra: 13 }[key];
  toast(`${sk.em} ${n}번 ${sk.kr}!`, 1300); Sfx.skill && Sfx.skill(key === 'firewave' ? 'fire' : 'portal'); buzz(HAPTIC.heavy); shake(0.8);
  const hit = (stage) => { blastAt(c, sk, stage === 1 ? 0.78 : 0.55); if (key === 'terra') B.arena.groundHit(c.x, c.z, sk.splash * 0.8, 1.6); };
  if (key === 'runebeam') {
    // 🌟 에너지파: 양손 모아 0.65초 차징 → 굵은 빔 발사 + 큰 반동. 빔 머리는 투사체라 상대 스킬과 부딪히면 상쇄돼요.
    const from = B.player.pos.clone().add(V(0, 1.25 + B.player.air, 0));
    const aim = t.kind === 'unit' ? t.pos.clone() : c.clone().setY(Math.max(1, c.y)); const _aq = aimQuality('player'); aim.x += (Math.random() - 0.5) * 2 * (1 - _aq) * 3.2; aim.z += (Math.random() - 0.5) * 2 * (1 - _aq) * 3.2;   // v75 중앙 조준해야 명중률 상승
    B.player.castT = 0.85; B.vfx.castRing(from.clone().setY(B.player.air), 0xff7a1a); B.vfx.burst(from, 0xff6a1a, 14, 0.7);   // v75 에너지파 주황 차징
    toast('🌟 에너지파 차징… 양손을 모아요!', 900);
    later(0.45, () => { // v69 빠른 차징
      if (!B.open || B.over || !B.player.alive) return;
      recoilToTarget(1.35); shake(1.1); buzz(HAPTIC.heavy); if (window.mangaSfx) mangaSfx('콰아아앙!');
      const beamSk = { ...sk, kind: 'projectile', vis: 'beam', speed: 62, size: 3.6, splash: 8.5, range: 170 }; // v69 영상처럼 빠르고 굵은 연속 빔
      // 🔮 길게 쏘는 에너지파: 손→상대 굵은 빔이 1초 이어지고, 빔 머리가 3연속으로 길게 날아가요
      if (B.vfx.handBeam) { B.vfx.handBeam(from.clone(), aim.clone(), 0xff7a1a, { radius: 1.15, dur: 2.4, maxLen: 170, palm: 4.2, ring: 2.8, solid: true }); B.vfx.handBeam(from.clone(), aim.clone(), 0xffb03a, { radius: 0.55, dur: 2.4, maxLen: 170, palm: 2.6, ring: 1.8, solid: true }); } buzz([0,18,24,18,24,28]);   // v75 주황 외피+밝은 주황 코어
      if (B.vfx.cleanFx) B.vfx.cleanFx(from.clone().setY(B.player.air), 0xff7a1a, 2, 2.0, 'runebeam');
      for (let i = 0; i < 6; i++) later(i * 0.16, () => { // v69 끊기지 않는 에너지파 6연속
        if (!B.open || B.over || !B.player.alive) return;
        const a2 = aim.clone();   // v68 처음 조준한 자리로 끝까지 — 대시하면 데미지만 회피
        fly('player', beamSk, from.clone(), a2, (pos) => { if (i === 5) earthExplosion(pos, sk, 1.5); B.vfx.explosion(pos, i === 5 ? 0xff5a0a : 0xff8a2a, i === 5 ? 2.8 : 1.6); Sfx.boom && Sfx.boom(); if (i === 5) blastAt(pos.clone(), sk, 1.0); else if (i % 2 === 0) blastAt(pos.clone(), sk, 0.22); }, { style: 'beam', speed: 62, hitR: 2.6, curve: 0 });
      });
    });
  }
  else if (key === 'firewave') { const d0 = dirTo(B.player, c); B.vfx.tetherThreads && B.vfx.tetherThreads(handOrigin(B.player, d0, B.player.air > 1.2), c.clone(), 0xff2a1a, { n: 5, dur: 1.1 }); B.vfx.fireWave(c, 9.5, { onHit: hit }); }
  else { const d0 = dirTo(B.player, c); B.vfx.tetherThreads && B.vfx.tetherThreads(handOrigin(B.player, d0, B.player.air > 1.2), c.clone(), 0xb44dff, { n: 5, dur: 1.1 }); B.vfx.terraSplit(c, 10, { onHit: hit }); }
  paintPractice(); return true;
}
/* 💀 영역전개 최종필살기 — 기 칸 4개 다에서만 버튼이 뜨고, 클릭/음성으로 발동 */
function castDomainUlt(from = 'button') {
  if (!B.ready || B.over || !B.player.alive) return false;
  const now = performance.now();
  if (domainLeft() <= 0) { toast('💀 영역전개는 한 게임에 두 번만 쓸 수 있어요 (남은 0회)', 1600); buzz(24); paintDomainBtn(); return false; }
  if (!domainReady()) { toast(`💀 영역전개는 기 칸 4개 다에서 열려요 (지금 ${kiCells()}칸 · 기 ${Math.floor(B.player.ki)}) — 자연 회복·⚡ 기 모으기로 채워요`, 1800); kiWarn(); buzz(24); return false; }
  if (!domainInRange()) { const d = Math.round(domainDist()); toast(`💀 상대가 사거리 밖이에요 (${d}m / 사거리 ${DOMAIN_RANGE}m) — 가까이 가서 써요 · 남은 ${domainLeft()}회`, 1800); buzz(24); return false; }
  if (!B.practice && (B.tenCdUntil.domain || 0) > now) { toast(`💀 영역전개 · ${Math.ceil((B.tenCdUntil.domain - now) / 1000)}초 뒤`, 1000); return false; }
  const t = currentTarget(); if (!t) { toast('💀 으깰 대상이 없어요', 900); return false; }
  if (!B.practice) { B.player.kiCombo = 0; spendKi(B.player, DOMAIN_ULT.ki); B.domainUsed = (B.domainUsed || 0) + 1; } recoilToTarget(1.6);
  B.tenCdUntil.domain = B.practice ? 0 : now + DOMAIN_ULT.cd * 1000;
  const c = t.kind === 'building' ? V(t.b.x, Math.min(t.b.top*0.5,4), t.b.z) : t.pos.clone(); // v74 상대 고도
  toast('💀 영역전개!', 2000); window.mangaFx && mangaFx('영역전개',1); if(window.mangaLine)mangaLine('나: “'+({archer:'하늘이여, 쏟아져라!',warrior:'땅이여, 갈라져라!'}[B.cls]||'하늘이 조각나는 걸 봐라!')+'”'); Sfx.skill && Sfx.skill('kon'); buzz(HAPTIC.heavy); shake(1.2);
  const redEl = el('mb-konred');
  if (redEl) { redEl.style.opacity = '0.72'; clearTimeout(castDomainUlt._rt); castDomainUlt._rt = setTimeout(() => { redEl.style.opacity = '0'; }, 4200); }   // 🌑 v49 노출 캡
  const cls = B.cls || 'mage';
  const onHit = (stage) => {
    const power = cls === 'archer' ? 0.38 : stage === 1 ? 1 : cls === 'warrior' ? 0.5 : 0.45;
    blastAt(c, DOMAIN_ULT, power, cls === 'warrior');
    B.arena.scorch(c.x, c.z, DOMAIN_ULT.splash * (cls === 'warrior' ? 1.7 : 1.25), 1.6);
    B.arena.crater(c.x, c.z, DOMAIN_ULT.splash * 0.6, 1.8);
    if (B.arena.burnTrees) B.arena.burnTrees(c.x, c.z, DOMAIN_ULT.splash);
    if (stage === 1) toast(cls === 'archer' ? '🏹 하늘 소용돌이에서 우박이 쏟아져요!' : cls === 'warrior' ? '⚔️ 지형이 반으로 갈라져 검게 그을려요!' : '💀 해골이 이빨로 물어 으깨요!', 1600);
  };
  const onEnd = () => { if (redEl) redEl.style.opacity = '0'; toast(cls === 'warrior' ? '🌍 갈라진 지형이 원래대로 복구됐어요' : '🌤️ 하늘이 원래대로 돌아왔어요', 1400); };
  const RR = clamp(DOMAIN_ULT.splash * 0.85, 8, 12);
  // v76 필살기 밀도: 시전자·대상 양쪽 다겹 마법진 + 시간차 충격 링·파편(입자 상한 안에서)
  if (B.vfx) { const _pc = B.player.pos.clone().setY(B.player.air || 0);
    B.vfx.cleanFx && B.vfx.cleanFx(_pc, 0xff2a4a, 4, 2.1, 'domain');
    B.vfx.cleanFx && B.vfx.cleanFx(c.clone(), 0xff8a2a, 4, 2.4, 'domain');
    for (let i = 0; i < 5; i++) B.vfx.ring(c.clone().setY(1.2 + i * 1.9), i % 2 ? 0xf2ead8 : 0xff2a4a, RR * (1 - i * 0.11), 1.15);   // v83 영역 해골 갈비뼈가 층층이 보이게
    for (let i = 0; i < 3; i++) B.timers.push({ t: 0.18 + i * 0.22, fn: () => { if (!B.vfx) return;
      B.vfx.ring(c.clone().setY(Math.max(0.12, c.y - 1)), i % 2 ? 0x8a5cff : 0xff6a1a, RR * (0.7 + i * 0.45), 0.7);
      B.vfx.burst(c.clone().add(V(0, 1.2, 0)), i % 2 ? 0xb98cff : 0xffa04a, B.lite ? 10 : 22, 1.1);
      B.vfx.debris && B.vfx.debris(c.clone().setY(0.8), 0x4a3828, B.lite ? 6 : 14); } }); }
  if (cls === 'archer' && B.vfx.domainArcher) B.vfx.domainArcher(c, RR, { onHit, onEnd });
  else if (cls === 'warrior' && B.vfx.domainWarrior) B.vfx.domainWarrior(c, RR, { onHit, onEnd });
  else B.vfx.domainSkull(c, RR, { onBite: onHit, onEnd });
  paintDomainBtn(); paintPractice(); return true;
}
function bookBlast(c, sk, power = 1) {
  B.vfx.explosion(c.clone().add(V(0, 1, 0)), sk.glow, 1.2 + sk.splash * 0.22 * power);
  B.vfx.burst(c.clone().add(V(0, 1, 0)), sk.col, Math.round(26 * power), 11 * power, 0.8);
  B.vfx.ring(c, sk.glow, sk.splash * 1.5 * power, 0.55);
  B.arena?.blast(c, sk.splash * power, sk.dmg * sk.bld * power);
  B.arena?.groundHit(c, sk.splash * 0.8, power);
  if (B.enemy.alive && B.enemy.pos.distanceTo(c) <= sk.splash + 1.5) {
    const dir = B.enemy.pos.clone().sub(c); dir.y = 0; if (dir.lengthSq() < 0.01) dir.set(0, 0, 1); dir.normalize();
    B.enemy.kv.add(dir.multiplyScalar(7 * power)); B.enemy.kvY = Math.max(B.enemy.kvY || 0, 5 * power);
    damageUnit('enemy', sk.dmg * power, 'player');
  }
  shake(0.5 * power); buzz(24);
}
function ensureVoice() {
  if (B.voice) return B.voice;
  B.voice = createVoice({
    allowedKeys: () => [...new Set([...B.skills.map((s) => s.key), ...TEN_SKILLS.map((x) => x.key), 'domain', 'dash', 'slow', 'rise', 'dive', 'land', 'zoltraak'])],
    onSkill: voiceSkill,
    onDuck: (v) => { try { Sfx.setMicDuck(v); } catch (e) {} },
    onError: (kind, msg) => { toast('🎙️ ' + msg, 2600); paintVoice(); },
    onState: () => paintVoice(),
  });
  return B.voice;
}
function paintVoice() {
  const btn = el('mb-mic'), txt = el('mb-voicetxt');
  if (!btn) return;
  const st = B.voice ? B.voice.state() : { supported: true, on: false, lastText: '', status: 'idle', lastError: '' };
  const listening = !!(B.voice && B.voice.on);
  btn.classList.toggle('on', listening);
  btn.classList.toggle('err', !listening && (st.status === 'denied' || st.status === 'unsupported' || st.status === 'error'));
  btn.innerHTML = '<i id="mb-mic-dot"></i>🎙️';
  if (txt) txt.textContent = st.lastText ? `“${st.lastText}”${st.lastMatch ? ' → ' + st.lastMatch.label + (st.lastMatch.ambiguous ? ' ? 애매해요' : st.lastMatch.confirm ? ' ✓확인' : '') : (B.voiceMatch ? ' → ' + B.voiceMatch : '')}`
    : st.status === 'denied' ? '마이크 권한 꺼짐 — 설정 → 앱 → 팟 게임 → 권한 → 마이크 허용 후 다시 눌러요'
    : st.status === 'unsupported' ? '음성 인식 미지원 — 새 팟 게임 APK를 설치하거나 크롬에서 열어 주세요'
    : st.status === 'error' ? `인식 오류 (${st.lastError || '?'}) — 다시 눌러 보세요`
    : listening && st.reason === 'no-speech' ? '안 들려요 — 마이크 가까이서 짧게 “불꽃”처럼 말해 보세요'
    : listening && st.reason === 'network' ? '인식 서버 연결이 약해요 — 자동으로 다시 듣는 중'
    : listening && st.reason ? `다시 듣는 중 (${st.reason}) — 짧게 말해 보세요`
    : listening ? '듣는 중 — “결계”, “1번”부터 “13번”, “영역전개”라고 외쳐 보세요'
    : '“1번”처럼 번호로 말해 보세요';
}
function wirePractice() {
  if (wirePractice._done) return; wirePractice._done = true;
  document.querySelectorAll('#mb-practice [data-pcls]').forEach((b) => b.addEventListener('click', () => switchPracticeClass(b.dataset.pcls)));
  el('mb-barrier')?.addEventListener('click', () => castBarrier('button'));
  el('mb-void')?.addEventListener('click', () => castVoidGrip('button'));
  el('mb-kon')?.addEventListener('click', () => castKon('button'));
  el('mb-sink')?.addEventListener('click', () => castSinkhole('button'));
  el('mb-slash')?.addEventListener('click', () => castBigSlash('button'));
  el('mb-apt')?.addEventListener('click', () => castAptDrop('button'));
  el('mb-tidal')?.addEventListener('click', () => castTidal('button'));
  el('mb-rune')?.addEventListener('click', () => castExtra('runebeam', 'button'));
  el('mb-firewave')?.addEventListener('click', () => castExtra('firewave', 'button'));
  el('mb-terra')?.addEventListener('click', () => castExtra('terra', 'button'));
  el('mb-shadow')?.addEventListener('click', () => castTenSkill('shadow', 'button'));
  el('mb-p1')?.addEventListener('click', () => castTenSkill('fire', 'button'));
  el('mb-p2')?.addEventListener('click', () => castTenSkill('frost', 'button'));
  el('mb-p3')?.addEventListener('click', () => castTenSkill('meteor', 'button'));
  el('mb-p4')?.addEventListener('click', () => castTenSkill('blackhole', 'button'));
  el('mb-pslow')?.addEventListener('click', () => toggleBattleSlow());
  el('mb-pdomain')?.addEventListener('click', () => castDomainUlt('button'));
  el('mb-domain-ult')?.addEventListener('click', () => castDomainUlt('button'));
  el('mb-skin')?.addEventListener('click', toggleSkin);
  el('mb-reset-bld')?.addEventListener('click', resetPracticeBuildings);
  el('mb-book-btn')?.addEventListener('click', openBook);
  el('mb-book-close')?.addEventListener('click', () => el('mb-book')?.classList.add('hidden'));
  // 📋 음성 명령 목록 — 번호+이름 같이 보고, 눌러서 바로 발동도 돼요
  const cmdBox = el('mb-cmdlist');
  if (cmdBox && !cmdBox.dataset.done) {
    cmdBox.dataset.done = '1';
    cmdBox.innerHTML = '<h4><span class="mb-grip" id="mb-cmd-grip" title="끌어서 옮기기">⠿</span> 🎙️ 음성 명령 — 번호로 외치는 게 가장 정확해요 <button type="button" id="mb-cmd-fold" style="float:right;border:0;background:rgba(255,255,255,.15);color:#fff8ea;border-radius:8px;padding:2px 8px;font-family:inherit;font-weight:900;cursor:pointer">접기 ▾</button></h4>' +
      TEN_SKILLS.map((sk) => `<button type="button" class="it" data-cmd="${sk.key}"><b>“${skillCallLabel(sk)}”</b>${sk.em} ${sk.kr}<span>${sk.key === 'barrier' ? '영역전개와 구분돼요' : '또는 “' + sk.kr + '”'}</span></button>`).join('');
    cmdBox.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => castTenSkill(b.dataset.cmd, 'cmdlist')));
    el('mb-cmd-fold')?.addEventListener('click', () => { cmdBox.classList.remove('on'); el('mb-cmd-btn')?.setAttribute('aria-expanded', 'false'); });
    const cg = el('mb-cmd-grip');
    if (cg) {
      try { const p = JSON.parse(localStorage.getItem('mb-drag-mb-cmdlist') || 'null'); if (p && Number.isFinite(p.l)) { cmdBox.style.left = p.l + 'px'; cmdBox.style.top = p.t + 'px'; } } catch (e) { }
      let cd = null;
      cg.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); const r = cmdBox.getBoundingClientRect(); cd = { id: e.pointerId, ox: e.clientX - r.left, oy: e.clientY - r.top }; try { cg.setPointerCapture(e.pointerId); } catch (err) { } cmdBox.classList.add('mb-dragging'); });
      cg.addEventListener('pointermove', (e) => { if (!cd || e.pointerId !== cd.id) return; cmdBox.style.left = Math.round(clamp(e.clientX - cd.ox, 2, Math.max(2, window.innerWidth - cmdBox.offsetWidth - 2))) + 'px'; cmdBox.style.top = Math.round(clamp(e.clientY - cd.oy, 2, Math.max(2, window.innerHeight - 60))) + 'px'; });
      const cend = (e) => { if (!cd) return; cd = null; cmdBox.classList.remove('mb-dragging'); const r = cmdBox.getBoundingClientRect(); try { localStorage.setItem('mb-drag-mb-cmdlist', JSON.stringify({ l: Math.round(r.left), t: Math.round(r.top) })); } catch (err) { } };
      cg.addEventListener('pointerup', cend); cg.addEventListener('pointercancel', cend);
    }
  }
  el('mb-cmd-btn')?.addEventListener('click', () => {
    const on = cmdBox.classList.toggle('on');
    el('mb-cmd-btn').setAttribute('aria-expanded', on ? 'true' : 'false');
    el('mb-cmd-btn').textContent = on ? '📋 접기' : '📋 명령';
  });
  el('mb-mic')?.addEventListener('click', async () => {
    const v = ensureVoice();
    paintVoice();
    const on = await v.toggle();   // v67 한 번 켜면 계속 켜짐(다음 판·복귀 자동 재개), 직접 끄면 그때만 꺼짐
    try { localStorage.setItem('pot-voice-always', on ? '1' : '0'); } catch (e) {}
    if (on) toast('🎙️ 음성 계속 켜짐 — “결계”, “1번”부터 “13번”, “영역전개”라고 외쳐 보세요', 2000);
    else if (v.state().status === 'idle') toast('🎙️ 음성 공격 꺼짐', 1200);
    paintVoice();
  });
}

export async function open(opts = {}) {
  if (B.open) return;
  ensureDom();
  B.open = true;
  B.ready = false; B.over = false; B.result = '';
  // 손 조작 자동 시작 상태를 매 판 새로 (이전 판의 '껐음·건너뜀'을 끌고 오지 않게)
  B.handAutoDone = false; B.handSkip = false; B.camNote = null; B.camQuiet = false;
  if (B.handRetryFn) { try { el('mb').removeEventListener('pointerdown', B.handRetryFn, true); } catch (e) { } B.handRetryFn = null; B.handRetry = false; }
  B.practice = !!opts.practice; B.story = opts.story||0; B.unified = !B.practice && !B.story; B.skyClash = !!opts.sky || B.unified || isDemonStage(B.story); B.demon=null;   // 🕳️ 마왕전은 하늘 맵에서   // v82 1대1+하늘 합침: 한 맵·한 카메라·한 규칙(무거움/중복 제거)
  B.stage = 1; B.stageDmg = 1; B.stageDecor = null;
  B.voidCd = 0; B.konCd = 0; B.sinkCd = 0; B.slashCd = 0;
  B.cls = ['mage', 'archer', 'warrior'].includes(opts.cls) ? opts.cls : 'mage';
  B.net = opts.net && opts.net.match ? { ...opts.net, fallback: false, ch: null, started: false, rxAt: 0, sendT: 0, hiT: 0, tgt: null, sent: {} } : null;
  B.enemyCls = (B.net && ['mage', 'archer', 'warrior'].includes(B.net.peerCls) && B.net.peerCls)
    || opts.enemyCls || (B.cls === 'mage' ? 'warrior' : B.cls === 'archer' ? 'mage' : 'archer');
  B.skills = skillsFor(B.cls);
  B.botSkills = skillsFor(B.enemyCls);
  B.colorIdx = typeof opts.color === 'number' ? opts.color : 0;
  B.dc = DIFFS[opts.diff] || DIFFS[new URLSearchParams(location.search).get('diff')] || DIFFS.normal;
  B.fp = false;
  let sk0 = 0;
  try { sk0 = Number(localStorage.getItem('mb-skill') || 0) || 0; } catch (e) { sk0 = 0; }
  B.skillSlot = clamp(sk0, 0, (B.skills.length || 4) - 1);
  B.gfx = getGfx();
  B.tier = gfxTier(B.gfx, isLite());
  B.lite = B.tier.lite;
  B.showFps = getFpsShow();
  el('mb-fps').classList.toggle('on', B.showFps);
  window.__MB_ON = true;
  document.body.classList.add('mb-open');
  el('mb').classList.remove('hidden');
  el('mb').classList.toggle('practice', B.practice); el('mb').classList.toggle('sky', B.skyClash);
  el('mb-voicebar')?.classList.add('show');
  requestAnimationFrame(() => { layoutHud(); });
  wirePractice(); paintPractice(); paintVoice();
  // v67 음성 계속 켜기: 한 번 켠 적 있으면 판 시작 시 자동 재개(권한 제스처 필요하면 첫 터치에서)
  try {
    if (localStorage.getItem('pot-voice-always') === '1') {
      const v0 = ensureVoice();
      const tryVoice = () => { if (B.open && !v0.on) v0.start().then(() => paintVoice()).catch(() => {}); };
      setTimeout(tryVoice, 350);
      el('mb')?.addEventListener('pointerdown', tryVoice, { once: true, capture: true });
    }
  } catch (e) {}
  el('mb-load').classList.remove('hide');
  el('mb-over').classList.remove('on');
  el('mb-toast').classList.remove('on');
  try { if (B.setPanel) B.setPanel(false); } catch (e) { }   // ✋ 패널은 들어올 때 항상 접힌 채로
  applyHandMode(getHandMode());
  applyZoom(B.skyClash ? 0.95 : loadZoom(), { save: !B.skyClash });   // v65 하늘은 가까이 3인칭부터(캐릭터 잘 보이게)
  if (B.skyClash) { B.fp = false; B.lookPitch = 0; B.lookYaw = 0; }
  renderSkillButtons();
  B.compass = createCompass(el('mb-radar-cv'));
  paintSound();
  layoutHud();
  safe('ggpos', () => B.restoreGuide && B.restoreGuide());   // 🖐️ 가이드를 끌어다 놓은 자리로
  // 상단 바 높이는 글꼴·이름 길이에 따라 조금씩 달라져요 — 높이가 바뀔 때마다 나침반·목표줄을 다시 붙여요
  try {
    if (!B.topRO && window.ResizeObserver) {
      B.topRO = new ResizeObserver(() => layoutHud());
      B.topRO.observe(el('mb-top'));
    }
  } catch (e) { }

  if (!THREE) { el('mb-load').textContent = '3D 라이브러리를 못 찾았어요'; return; }
  B.scene = new THREE.Scene();
  B.scene.fog = new THREE.Fog(0xcfe9f5, 165, 380);   // v65 안개 늦게 시작해 멀리까지 선명
  B.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 1600);   // 🪐 행성·지면 곡률까지 보이게

  // 닫을 때 문맥을 반납하므로, 다시 열 때는 새 캔버스를 써요
  const oldCanvas = el('mb-canvas');
  const canvas = document.createElement('canvas');
  canvas.id = 'mb-canvas';
  if (oldCanvas) oldCanvas.replaceWith(canvas);
  else el('mb').prepend(canvas);
  canvas.addEventListener('pointerdown', (e) => {
    if (!B.ready || B.over) return;
    if (!B.ptrs) B.ptrs = new Map();
    B.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // 🔎 두 손가락 = 핀치 줌 (시선 돌리기 대신)
    if (B.ptrs.size === 2) {
      const [a, b] = [...B.ptrs.values()];
      B.pinch = { d0: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)), z0: B.zoom };
      B.drag = null;
      return;
    }
    if (B.ptrs.size > 2) { B.drag = null; return; }
    B.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, fp: !!(B.fp || B.insideCam),
      aim: e.clientX > window.innerWidth * 0.52 };   // v77 전 배틀 모드 오른손(오른쪽 화면) 드래그 = 스나이프 십자선
  });
  // 🎥 빈 화면을 끌면 좌우(요)·상하(피치)로 시선을 돌려요 — 1·3인칭 모두, 하늘 위부터 땅 아래까지
  canvas.addEventListener('pointermove', (e) => {
    if (B.ptrs && B.ptrs.has(e.pointerId)) B.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (B.pinch && B.ptrs && B.ptrs.size >= 2) {
      const [a, b] = [...B.ptrs.values()];
      const d = Math.max(12, Math.hypot(a.x - b.x, a.y - b.y));
      const z = B.pinch.z0 * (B.pinch.d0 / d);          // 벌리면 확대(가까이), 오므리면 축소(멀리)
      if (pinchZoom(z)) B.pinch = { d0: d, z0: B.zoom };  // 인칭이 바뀌었으면 여기서부터 다시 재요
      return;
    }
    const d = B.drag;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY; d.moved += Math.abs(dx) + Math.abs(dy);
    if (d.moved < 2) return;                        // 톡 누른 손떨림은 무시
    if (d.aim) {   // 🎯 v79 오른손 = 자유 시선전환(하늘 느낌 전 모드·1대1 포함), 하얀 점은 화면 중간 고정
      B.lookYaw = clamp(B.lookYaw - dx * LOOK_YAW_SENS * 1.15, -Math.PI * 1.6, Math.PI * 1.6);
      B.lookPitch = clamp(B.lookPitch + dy * LOOK_PITCH_SENS * 1.15, PITCH.min, PITCH.max);
      B.aimRet.tx = 0; B.aimRet.ty = 0; markLook(true);
      return;
    }
    B.lookYaw = clamp(B.lookYaw - dx * LOOK_YAW_SENS, -Math.PI * 1.6, Math.PI * 1.6);
    B.lookPitch = clamp(B.lookPitch + dy * LOOK_PITCH_SENS, PITCH.min, PITCH.max);
    markLook(true);
  });
  // 끌지 않고 톡 누른 것만 '상대·건물 조준'으로 (끌어서 둘러볼 땐 조준이 바뀌지 않아요)
  const dragEnd = (e) => {
    if (B.ptrs) B.ptrs.delete(e.pointerId);
    if (B.pinch && (!B.ptrs || B.ptrs.size < 2)) { B.pinch = null; B.drag = null; applyZoom(B.zoom); return; }   // 핀치 끝 — 여기서 한 번 저장
    const d = B.drag;
    if (!d || d.id !== e.pointerId) return;
    if (e.type === 'pointerup' && d.moved < 8 && !d.fp) safe('pick', () => pickTarget(e.clientX, e.clientY));
    B.drag = null;
  };
  canvas.addEventListener('pointerup', dragEnd);
  canvas.addEventListener('pointercancel', dragEnd);
  B.renderer = new THREE.WebGLRenderer({ canvas, antialias: B.gfx !== 'low', alpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });   // v65 AA 켜서 계단·뭉개짐 줄이기
  B.renderer.autoClear = true; B.renderer.setClearColor(0x8fd0ee, 1);   // v61 잔상 겹침 방지: 매 프레임 확실히 지워요
  B.dprMax = Math.min(window.devicePixelRatio || 1, B.tier.dpr, Math.sqrt((B.skyClash ? 3000000 : 2400000) / Math.max(1, window.innerWidth * window.innerHeight)));   // v79 하늘 화질 살리기 픽셀 예산 상향
  B.dpr = B.dprMax;
  B.renderer.setPixelRatio(B.dpr);
  B.renderer.outputEncoding = THREE.sRGBEncoding;
  B.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  B.renderer.toneMappingExposure = 1.02;   // v83 그래픽: 살짝 밝고 선명하게 (노출 캡 유지)   // 🌑 v49 노출 캡(배경 밝기 상한)
  B.renderer.shadowMap.enabled = B.tier.shadow;
  B.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  resize();

  B.arena = await buildArena(THREE, { lite: B.lite, practice: B.practice, sky: B.skyClash }); // v69 하늘 전용 맵
  B.scene.add(B.arena.group);
  B.buildings = B.arena.buildings;
  B.eBlds = B.buildings.filter((b) => b.side === 'enemy').map((b) => ({ x: b.x, z: b.z, get alive() { return b.alive; } }));
  B.atmos = createAtmos(THREE, { scene: B.scene, arena: B.arena, renderer: B.renderer, motes: B.tier.motes });
  B.atmos.build();
  B.atmos.reset();
  B.sky = createSky(THREE, { scene: B.scene, lite: B.lite });   // 🪐 광활 하늘
  B.sky.build();
  // 🔦 밤 가시성: 내 주변을 비추는 부드러운 점광원 — 밤이 질수록 밝아져 차징·스킬·캐릭터가 선명히 보여요
  try {
    B.nightLight = new THREE.PointLight(0xfff2d8, 0, 30, 1.6);
    B.nightLight.position.set(0, 3, SPAWN_Z);
    B.scene.add(B.nightLight);
  } catch (e) { B.nightLight = null; }
  makeAimMark();
  try { B.renderer.compileAsync && B.renderer.compileAsync(B.scene, B.camera); } catch (e) { }   // 첫 스킬 셰이더 히치 방지

  const heroProto = loadHeroModel();
  const color = PLAYER_COL[B.colorIdx % PLAYER_COL.length];
  const mkHero = () => (heroProto ? (THREE.SkeletonUtils ? THREE.SkeletonUtils.clone(heroProto) : heroProto.clone(true)) : fallbackHero(color));
  B.lineMode = charStyle() === 'line';   // ✏️ 라인 졸라맨: 모델 대신 선 캐릭터, 이펙트는 vfx가 더 화려하게
  B.hero = B.lineMode ? createLineHero(THREE, color, B.cls) : mkHero();
  B.player = mkUnit(B.hero, 0, SPAWN_Z, CFG.playerHp, B.cls);
  if (!B.lineMode) { tintHero(B.hero, color, color, 0.5); addGear(B.hero, B.cls, color, false); }
  B.skin = buildSkinOverlay(); if (!B.lineMode) B.hero.add(B.skin);
  B.scene.add(B.hero);

  const foeCol = B.net ? PLAYER_COL[(B.net.peerColor | 0) % PLAYER_COL.length] : 0xff5d5d;
  // ✏️ 라인 모드 상대: 피츄 같은 모델 대신 귀 없는 오리지널 라인 캐릭터(표정 다르게). 뮤즈 캐릭터는 그대로.
  B.bot = B.lineMode ? createLineFoe(THREE, 'rival', foeCol) : mkHero();
  const foeTop = new THREE.Box3().setFromObject(B.bot).max.y || 1.4;
  B.enemy = mkUnit(B.bot, 0.5, -SPAWN_Z, CFG.botHp, B.enemyCls);
  if (B.lineMode) { if (!B.net) B.foeParts = B.bot.userData.foeParts; }
  else {
    tintHero(B.bot, foeCol, B.net ? foeCol : 0xff4d4d, 0.5);
    addGear(B.bot, B.enemyCls, B.net ? foeCol : 0x8a3a5a, true);
    if (!B.net) addFoeLook(B.bot, B.enemyCls, foeTop);
  }
  applyStage();
  if (B.practice && !B.net) B.bot.scale.setScalar(1.35);   // 🎯 연습장 표적 = 태양 머리 거인처럼 크게
  B.scene.add(B.bot);
  if (isDemonStage(B.story)) { B.demon = createDemon(THREE, B.story); B.scene.add(B.demon.group); B.scene.add(B.demon.hole); B.bot.visible=false; }
  el('mb-top').querySelector('.mb-hpwrap.e .mb-name').textContent = `${foeIcon()} ${foeName()}`;
  el('mb-foeplate').querySelector('b').textContent = `${foeIcon()} ${foeName()}`;

  B.vfx = createVfx(THREE, B.scene, { onShake: (p) => shake(p), quality: B.tier.q });
  B.weave = createWeaveHands(THREE, B.camera, B.scene);   // 🧶 1인칭 귀여운 손으로 원소 빚기
  B.vfx.makeWard(1.4);
  B.vfx.warmup(B.renderer, B.camera);   // 첫 스킬 멈춤 방지
  startImpact();   // ⚡ 임팩트 프레임 캔버스 준비

  // 🙌 노터치 양손 제스처 — 기술연습에서만 켜져요(다른 모드는 기존 조작 그대로)
  B.noTouch = createNoTouch({
    onMove: (m) => { B.noTouchMove = m; },
    onShape: (shape) => B.intents.push({ k: 'ntShape', shape }),
    onGather: (on) => { B.noTouchGather = !!on; if (on) toast('🙏 합장 · 기를 모으는 중…', 900); },
    onDash: () => B.intents.push({ k: 'dash' }),
    onLog: (m) => { if (m) toast(m, 1200); },
    onAir: (a) => { B.airTouch = a; if (a.kind === 'click' && B.practice) airClick(a.x, a.y); },
  });
  // 손 시뮬레이션: 결과는 '의도'로만 쌓고, 프레임 시작에 처리해요 (이동 루프와 완전히 분리)
  B.hands = createHands({
    rightHandSkills: true,
    onLoad: (slot) => B.intents.push({ k: 'load', slot }),
    onCharge: (slot) => B.intents.push({ k: 'charge', slot }),
    onCast: (slot, power, side, depth) => B.intents.push({ k: 'cast', slot, power, depth }),
    onWard: (on) => B.intents.push({ k: 'ward', on }),
    onLook: (d) => B.intents.push({ k: 'look', d }),
    onBasic: (on) => B.intents.push({ k: 'basic', on }),
    onBasicCast: (power, side, depth) => B.intents.push({ k: 'basicCast', power, depth }),
    onGather: (on) => { B.handGather = !!on; if (on) toast('👌 기를 모으는 중…', 900); },
    onSeal: (e) => B.intents.push({ k: 'seal', e }),
    onDash: () => B.intents.push({ k: 'dash' }),
    onLand: () => B.intents.push({ k: 'land' }),
    onZap: () => B.intents.push({ k: 'zap' }),
    onFocus: (on, side) => B.intents.push({ k: 'focus', on, side }),
    onFly: (v, src) => { B.handFly = !!v; flyByGesture(src, !!v); },
    onCam: (kind, msg) => { if (B.camQuiet) { B.camNote = { kind, msg }; return; } showCamHelp(kind, msg); },
    onLog: (m) => { if (m) B.intents.push({ k: 'log', m }); },
    frameMs: () => B.frameMs,
    noTouch: { enabled: () => true, update: (h, t) => B.noTouch.update(h, t), reset: () => { B.noTouch.reset(); B.noTouchMove = { x: 0, z: 0, vert: 0, active: false }; B.noTouchGather = false; }, state: () => B.noTouch.state() },
  });
  B.hands.video(el('mb-video'));
  B.hands.overlay && B.hands.overlay(el('mb-handdraw'));
  B.hands.attach(el('mb-handcard'));

  bindInput();
  resetMatch();
  if (B.practice) {
    // 🎯 연습장: 봇 없음 · 표적 건물만 · 시작 자리에서 아파트가 정면에 보여요
    B.enemy.alive = false; B.bot.visible = false;
    B.enemy.pos.set(0, 0, -90);
    B.player.pos.set(0, 0, SPAWN_Z); B.player.last.copy(B.player.pos);
    B.player.inside = null; B.insideCam = false; B.fpK = 0;
    if (B.arena && B.arena.setCut) B.arena.setCut(null);
    B.time = CFG.timeLimit;
    B.lockId = 'pr_aptB';   // 정면 아파트부터 조준 (건물 탭·Tab으로 바꿔요)
    paintPractice();
  }
  if (isDemonStage(B.story)) { B.player.pos.set(0,0,52); B.player.last.copy(B.player.pos); B.enemy.pos.set(0,0,-48); B.enemy.last.copy(B.enemy.pos); B.enemy.air=0; B.enemy.flyMode=false; B.lookPitch=-0.34; }   // v86 10배 마왕이 한 화면에 들어오게 멀리서 시작
  B.ready = true;
  el('mb-load').classList.add('hide');
  el('mb-handcard').classList.add('wide');
  el('mb-handcard').innerHTML = '<b>✋ 손 조작 꺼짐</b><span>버튼으로도 다 돼요 · 손 기술은 🖐️ 가이드에 있어요</span>';
  el('mb-face').classList.add('hide');
  if (B.net) safe('net', netConnect);
  toast(isDemonStage(B.story) ? `🕳️ 검정 구멍 마왕전 — 10배 거대해진 ${foeName()} 등장! 졸트라크를 길게 모아 쏘면 착탄 폭발이 터져요!` : B.skyClash ? '☁️ 1대1 하늘 마법대결 — 땅에서 시작해 날아오르고, 오른손 시선·하얀 영점(빨개지면 명중↑), 기 모아 공격하면 주변 대지 폭탄!' : B.practice ? '🎯 기술 연습장 — 🌑5 🦊6 🕳️7 🗡️8키 · 음성 “싱크홀·베기”' : `⚔️ ${CLASS_EM[B.cls]} ${CLASS_LABEL[B.cls]} vs ${foeIcon()} ${foeName()} — 양쪽이 각자 집에 숨어서 시작해요! 적 건물 ${B.buildings.filter((b) => b.side === 'enemy').length}채를 부수거나 적을 쓰러뜨리세요`, 3400);
  B.last = performance.now();
  B.loopGen = (B.loopGen || 0) + 1; loop(B.last, B.loopGen);
  // 🖐️ 손 조작은 기본 켜짐 — 배틀이 자리 잡은 뒤 너무 이르지 않게(0.45초) 알아서 켜고,
  //    앱(APK)이거나 이미 허용된 브라우저면 ✋ 버튼 없이도 바로 손 인식이 돌아가요.
  clearTimeout(B.handAutoT);
  B.handAutoT = setTimeout(() => { safe('handAuto', autoHands); }, 450);
}

function resetMatch() {
  B.domainUsed = 0;   // 영역전개 한 게임 두 번
  B.over = false; B.result = '';
  B.time = CFG.timeLimit;
  B.cds = B.skills.map(() => 0); B.botCds = B.botSkills.map(() => 0); B.gcd = 0;
  B.projectiles.forEach((p) => p.dispose && p.dispose());
  B.projectiles = [];
  B.holes.forEach((h) => h.dispose && h.dispose());
  B.holes = [];
  B.timers = []; B.intents = []; B.leap = null;
  B.vfx.clear();
  B.arena.reset();
  // 🏠 1:1 시작은 필드 양 끝 내 진영의 집(은신처) 안 — 서로 멀리 떨어져 숨어서 시작해요
  const homeP = B.buildings.find((b) => b.enter && b.side === 'player' && b.alive);
  const homeE = B.buildings.find((b) => b.enter && b.side === 'enemy' && b.alive);
  for (const [u, x, z] of [[B.player, homeP ? homeP.x : 0, homeP ? homeP.z : SPAWN_Z], [B.enemy, homeE ? homeE.x + 0.3 : 0.5, homeE ? homeE.z : -SPAWN_Z]]) {
    u.pos.set(x, 0, z); u.hp = u.max; u.alive = true; u.kv.set(0, 0, 0); u.air = 0; u.ward = 0;
    u.vel.set(0, 0, 0); u.moveVel = V(); u.vy = 0; u.speedNow = 0; u.last.set(x, 0, z); u.inv = 0; u.slowT = 0; u.dash = null; u.dashCd = 0;
    u.stun = 0; u.kvY = 0; u.landing = null; u.domainUsed=0; u.domainPlan=false;
    u.flyHold = false; u.flying = false; u.energy = 1; u.flyT = 0; u.chg = null;
    u.flyMode = false; u.hoverT = 0; u.jumping = false; u.jv = 0; u.ki = KI.start; u.kiCombo = 0; u.gather = false; u.rest = 0;
    u.exhaust = 0; u.exhaustT = 0; u.sweatT = 0;
    u.foundIn = null; u.foundT = 0; u.peek = 0;
    u.obj.visible = true; u.obj.rotation.set(0, z > 0 ? Math.PI : 0, 0);
  }
  B.enemy.nextCast = 1.8;
  Sfx.start(B.skyClash ? 'sky' : 'battle');   // 🎵 하늘=sky 곡, 그 외=battle 곡 (첫 터치 전이면 조용히 넘어가요)
  setWard(false, 'reset');
  B.lockId = ''; B.lockT = 0; B.target = null;
  B.handFocus = false; B.focusTick = 0; B.focusHand = false;
  B.shake = 0; B.lookYaw = 0; B.lookPitch = 0; B.handLook = null; B.aimRet = { x: 0, y: 0, tx: 0, ty: 0 }; B.heroVis = null; B.botVis = null;
  // 🎥 자유 시선의 새 기준 — 양 진영이 마주 보는 방향에서 시작
  B.freeYaw = Math.PI; B.camYaw = Math.PI; B.lookS = 0; B.faceS = 0; B.pitchS = 0; B.camSnap = 0;
  hideAim(); B.chg = null; B.chgFull = false; B.pull = null;
  B.chg = null; B.dashCd = 0; B.combo = 0; B.hitstop = 0;
  B.basicCd = 0; B.basicChg = null; B.lastBasic = null;
  B.lockDmg = 0; B.lockHits = 0; B.lockDmgAt = 0; B.handDepth = 0; B.depthInfo = null;
  B.melee = null; B.meleeStage = 0; B.meleeCd = 0; B.meleeChg = null; B.runBtn = false; B.runKey = false;
  B.zapCd = 0; B.lastCast = null; B.lastImpact = null;
  B.smokes.forEach((s) => { try { s.fx && s.fx.dispose && s.fx.dispose(); } catch (e) { } }); B.smokes = [];
  B.wardAt = 0; B.parries = 0; B.inSmoke = false;
  if (B.atmos) B.atmos.reset();
  if (B.player) { B.player.slam = null; B.player.running = false; }
  B.insideCam = false; B.hideHint = false; B.deflects = 0;
  if (B.player) B.player.inside = null;
  if (B.arena && B.arena.setCut) B.arena.setCut(null);
  // 🏠 시작부터 숨어 있는 상태: 첫 프레임에 집 안 안내가 바로 뜨로록 미리 넣어 둡니다
  if (homeP && B.player) { B.player.inside = homeP; B.insideCam = true; if (B.arena && B.arena.setCut) B.arena.setCut(homeP); }
  if (B.skyClash) { // ☁️ 하늘 격돌: 양쪽 다 하늘에서 시작, 원거리 교환·슬로우 되받아치기 전용 설계
    // v69 영상처럼 땅 플랫폼에서 마주 보고 시작 — 공중 시작이라 캐릭터 안 보이던 문제 제거
    B.player.pos.set(0, 0, 26); B.player.last.copy(B.player.pos); B.player.air = 0; B.player.flyMode = false; B.player.flying = false; B.player.inside = null; B.player.obj.visible = true;
    B.enemy.pos.set(0, 0, -26); B.enemy.last.copy(B.enemy.pos); B.enemy.air = 0; B.enemy.flyMode = false; B.enemy.flying = false; B.enemy.nextCast = 1.6; B.enemy.obj.visible = true;
    B.fp = false; B.freeYaw = Math.PI; B.camYaw = Math.PI; B.lookYaw = 0; B.lookPitch = 0; applyZoom(0.82, { save: false });
    B.insideCam = false; if (B.arena && B.arena.setCut) B.arena.setCut(null);
  }
  B.fpK = (B.fp || B.insideCam) ? 1 : 0;      // 시작부터 집 안(1인칭으로 봐요)이면 처음부터 1인칭으로
  if (B.enemy) { B.enemy.seen = true; B.enemy.aimErr = 0; B.enemy.searchT = 0; B.enemy.scan = 0; B.enemy.wander = null; B.enemy.foundIn = null; B.enemy.foundT = 0; B.enemy.peek = 0; B.enemy.hunt = null; }
  paintHide(); el('mb-basic')?.classList.remove('chg'); el('mb-find')?.classList.remove('on', 'hold');
  B.gatherBtn = false; B.gatherKey = false; B.flyBtn = false; B.flyKey = false; B.upBtn = false; B.downBtn = false; B.slowUntil = 0; B.slowCdUntil = 0; B.flyDownAt = 0; B.fpTgt = null; paintSlowBtn();
  paintCombo();
  el('mb-over').classList.remove('on');
  el('mb-bars').innerHTML = '';
  B.buildings.forEach((b) => {
    if (b.side === 'neutral') return;   // 엄폐물은 체력 막대 없이 부서지기만 해요
    const d = document.createElement('div');
    d.className = 'mb-bbar ' + (b.side === 'enemy' ? 'foe' : 'mine');
    d.innerHTML = `<span>${b.em} ${b.name}</span><div><i></i></div>`;
    el('mb-bars').appendChild(d);
    b.bar = d; b.barFill = d.querySelector('i'); b.barVis = true; b.barW = -1;
  });
  B.hudDirty = true;
  updateHud(true);
}

/* ══════════════════════ 입력 ══════════════════════ */
function bindInput() {
  if (bindInput._done) return;
  bindInput._done = true;
  const keyMap = { KeyW: 1, KeyS: 1, KeyA: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1 };
  window.addEventListener('keydown', (e) => {
    if (!B.open) return;
    if (keyMap[e.code]) { B.keys[e.code] = true; e.preventDefault(); }
    if (e.repeat) return;
    if (/^Digit[1-4]$/.test(e.code)) { const i = Number(e.code.slice(5)) - 1; setSkillSlot(i); beginCharge(i, 'key', e.code); }
    if (e.code === 'Digit5') { castVoidGrip('key'); e.preventDefault(); }
    if (e.code === 'Digit6') { castKon('key'); e.preventDefault(); }
    if (e.code === 'Digit7') { castSinkhole('key'); e.preventDefault(); }
    if (e.code === 'Digit8') { castBigSlash('key'); e.preventDefault(); }
    if (e.code === 'Digit9') { castAptDrop('key'); e.preventDefault(); }
    if (e.code === 'Digit0') { castBarrier('key'); e.preventDefault(); }   // 결계 (10번 파도는 음성·버튼)
    if (e.code === 'Space') { jump('player'); e.preventDefault(); }
    if (e.code === 'KeyV') { dash(); e.preventDefault(); }
    if (B.skyClash && (e.code === 'KeyA' || e.code === 'KeyD' || e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { const nowD = performance.now(); if (B._dblSide === e.code && nowD - (B._dblAt || 0) < 320) { const sd = (e.code === 'KeyA' || e.code === 'ArrowLeft') ? -1 : 1; dash('player', { x: -Math.cos(B.camYaw) * sd, z: Math.sin(B.camYaw) * sd }); B._dblSide = ''; } else { B._dblSide = e.code; B._dblAt = nowD; } }   // v64 양옆 두 번 = 옆 대시
    if (e.code === 'KeyY') { toggleBattleSlow(); e.preventDefault(); }
    if (e.code === 'KeyG') { B.gatherKey = true; e.preventDefault(); }
    if (e.code === 'KeyP') { setFp(!B.fp); e.preventDefault(); }
    if (e.code === 'KeyL') { toggleHandMode(); e.preventDefault(); }
    if (e.code === 'KeyQ') { toggleWard('key'); e.preventDefault(); }
    if (e.code === 'Tab' || e.code === 'KeyT') { cycleTarget(); e.preventDefault(); }
    if (e.code === 'KeyF') { if (findHold.down) findHold.down(); e.preventDefault(); }
    if (e.code === 'KeyB') { beginBasic('key', 'KeyB'); e.preventDefault(); }
    if (e.code === 'KeyR') { meleeAttack('tap'); e.preventDefault(); }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { B.runKey = true; }
    if (e.code === 'KeyJ') { airSlam('player'); e.preventDefault(); }
    if (e.code === 'KeyE') { flyPress(true, 'key'); e.preventDefault(); }
    if (e.code === 'KeyH') { quickLand('key'); e.preventDefault(); }
    if (e.code === 'KeyZ') B.lookYaw += 0.35;
    if (e.code === 'KeyC') B.lookYaw -= 0.35;
    if (e.code === 'KeyX') { B.lookYaw = 0; B.lookPitch = 0; }
    if (e.code === 'KeyM') { const m = Sfx.toggle(); paintSound(); toast(m ? '🔇 효과음을 꺼었어요' : '🔊 효과음을 켰어요', 800); }
    if (e.code === 'Escape') close();
  });
  window.addEventListener('keyup', (e) => {
    if (keyMap[e.code]) B.keys[e.code] = false;
    if (e.code === 'KeyE') flyPress(false, 'key');
    if (e.code === 'KeyG') B.gatherKey = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') B.runKey = false;
    if (e.code === 'KeyF' && findHold.up) findHold.up();
    if (e.code === 'KeyB' && B.basicChg && B.basicChg.src === 'key') releaseBasic('key');
    if (B.chg && B.chg.pid === e.code) releaseCharge('key');
  });
  // 창이 포커스를 잃으면 눌린 키를 풀어요 (키가 '눌린 채' 남아 이동이 꼬이는 일 방지)
  window.addEventListener('blur', () => { B.keys = {}; B.flyKey = false; B.flyBtn = false; B.upBtn = false; B.downBtn = false; B.gatherKey = false; B.gatherBtn = false; if (B.chg) releaseCharge(B.chg.src, true); });
  window.addEventListener('resize', () => { if (B.open) resize(); });
}

function pickTarget(cx, cy) {
  const rect = el('mb-canvas').getBoundingClientRect();
  const nx = (cx - rect.left) / rect.width * 2 - 1;
  const ny = -((cy - rect.top) / rect.height * 2 - 1);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(nx, ny), B.camera);
  if (B.enemy.alive && ray.intersectObject(B.bot, true).length) {
    B.lockId = 'bot'; toast(`🎯 ${foeName()} 조준`, 900); return;
  }
  let best = null, bd = 1e9;
  for (const b of B.buildings) {
    if (b.side !== 'enemy' || !b.alive) continue;
    const hit = ray.intersectObject(b.mesh, false);
    if (hit.length && hit[0].distance < bd) { bd = hit[0].distance; best = b; }
  }
  if (best) { B.lockId = best.id; toast(`🎯 ${best.name} 조준`, 900); }
}

function cycleTarget() {
  if (!B.ready) return;
  const list = [];
  if (B.enemy.alive) list.push('bot');
  aliveBuildings('enemy').sort((a, b) => a.pos.distanceTo(B.player.pos) - b.pos.distanceTo(B.player.pos)).forEach((b) => list.push(b.id));
  if (!list.length) return;
  const cur = B.target ? B.target.id : '';
  const i = list.indexOf(cur);
  B.lockId = list[(i + 1) % list.length];
  const b = B.buildings.find((x) => x.id === B.lockId);
  toast(`🎯 ${b ? b.name : foeName()}`, 800);
}

/* 🛬 빠른 착륙 — 공중이면 누르는 즉시 빠른 속도로 내려와 착지해요 (조이스틱 옆 버튼) */
function quickLand(from = 'button') {
  const P = B.player;
  if (!P || !B.ready || B.over || !P.alive) return false;
  const ground = roofUnder(P);
  if (P.air <= ground + 0.05 && !P.flyMode && !P.flyHold) { toast('🛬 이미 땅에 있어요', 700); return false; }
  P.flyMode = false; P.flyHold = false; P.hoverT = 0; P.jumping = false; P.jv = 0;
  B.flyBtn = false; B.flyKey = false; B.handFly = false;
  P.landing = true;
  el('mb-fly')?.classList.remove('on', 'mode');
  toast('🛬 빠른 착륙!', 900);
  buzz(HAPTIC.tap);
  if (from === 'key') B.vfx && B.vfx.burst(P.pos.clone().add(V(0, P.air + 0.4, 0)), 0xdff6ff, 4, 0.4);
  return true;
}

/* ══════════════════════ 🖐️ v6 새 손 제스처 3종 ══════════════════════
   🤟 엄지·검지·새끼 → 🪽 날개·비행 · ✋ 손바닥 → 💨 대시 · 🤚 손등 → 🪂 하강 · 👍 엄지척 → ⚡ 번개 */
const ZAP_SK = {
  key: 'zap', kr: '번개', kind: 'bolt', dmg: 15, splash: 3.2, bld: 0.8,
  col: 0xcfe8ff, glow: 0x9fe6ff, size: 1, range: 30, vis: 'bolt', cd: 0,
};
/** ✋ 손바닥 대시 — 내가 보는 쪽으로 짧게 돌진해요(무적 0.3초) */
function gestureDash() {
  const yaw = B.camYaw;
  const ok = dash('player', V(Math.sin(yaw), 0, Math.cos(yaw)));
  if (ok) toast('✋ 대시!', 700);
  return ok;
}
/** 🤚 손등 보이기 — 하늘(공중)에 있을 때 곧장 내려와 착륙해요 */
function gestureLand() {
  const P = B.player;
  if (!P || !P.alive) return false;
  const airborne = (P.air || 0) > roofUnder(P) + 0.4 || P.flyMode || P.flyHold;
  if (!airborne) { toast('🤚 하늘에 떠 있을 때 손등을 보이면 착륙해요', 1100); return false; }
  const ok = quickLand('hand');
  if (ok) toast('🤚 하늘에서 내려와요!', 900);
  return ok;
}
/** 👍 엄지척 — 하늘에서 번개가 내리꽂혀요 (조준 마커/초점이 있으면 그 자리) */
function handLightning() {
  const P = B.player;
  if (!B.ready || B.over || !P || !P.alive) return false;
  if (isTired(P)) { toast('😮‍💨 숨이 차서 지금은 번개를 못 써요', 900); return false; }
  if ((B.zapCd || 0) > 0.02) { toast(`👍 번개 · ${B.zapCd.toFixed(1)}초 뒤에 다시`, 700); return false; }
  if (P.ki < 8) { toast('⚡ 기가 모자라요 · ⚡ 버튼을 꾹 눌러 모아요', 900); kiWarn(); return false; }
  let tgt = currentTarget();
  if (!isLockedAim()) {
    const f0 = P.pos.clone().add(V(0, 1.15 + P.air, 0));
    tgt = (B.aimOn && B.aimPos)
      ? { kind: 'point', pos: B.aimPos.clone(), id: 'aim' }
      : { kind: 'point', pos: manualAim(f0, 20), id: 'aim' };
  }
  if (!tgt) return false;
  spendKi(P, 8);
  B.zapCd = 1.1;
  safe('handzap', () => castSkill('player', ZAP_SK, 0.85, tgt, { precise: !!(B.aimOn && B.aimPos) }));
  buzz(HAPTIC.cast);
  toast('👍 ⚡ 번개!', 700);
  return true;
}
/* 🪽 비행 버튼/키: 톡(0.28초 미만) = 비행 모드 켜기/끄기, 꾹 = 누르는 동안 더 높이 */
function flyPress(down, src = 'btn') {
  const P = B.player; if (!P) return;
  if (down) {
    P.landing = null;                       // 착륙 중에 다시 날면 취소
    if (src === 'key') { if (B.flyKey) return; B.flyKey = true; } else B.flyBtn = true;
    B.flyDownAt = performance.now();
  } else {
    const was = src === 'key' ? B.flyKey : B.flyBtn;
    if (src === 'key') B.flyKey = false; else B.flyBtn = false;
    if (was && performance.now() - (B.flyDownAt || 0) < 280 && B.ready && !B.over) {
      P.flyMode = !P.flyMode;
      if (P.flyMode && (B.skyClash || B.practice) && P.skyCool > 0) { P.flyMode = false; toast('🛬 땅 쿨타임 ' + P.skyCool.toFixed(1) + '초 뒤에 날 수 있어요', 1100); }
      else if (P.flyMode && P.energy < 0.12) { P.flyMode = false; toast('🪽 날 기력이 모자라요 · 땅에서 잠깐 쉬면 차요', 1100); }
      else toast(P.flyMode ? '🪽 비행 모드 · 공중전! 다시 누르면 착륙해요' : '🪽 착륙해요', 1100);
    }
  }
}
/* ✌️ 브이 하늘날기면 날개 버튼이 반짝 올라와요 */
function flyByGesture(src, on) {
  const btn = el('mb-fly'); if (!btn) return;
  if (!on) return;
  btn.classList.remove('gesture'); void btn.offsetWidth; btn.classList.add('gesture');
  if (src === 'two') toast('✌️ 브이 하늘날기 — 유지하면 떠올라요', 900);
  buzz(6);
}

/* 🦘 점프 (땅에서만) */
function jump(who = 'player') {
  const u = unitOf(who);
  if (!B.ready || B.over || !u.alive) return false;
  if (u.air - roofUnder(u) > 0.15 || u.jumping || u.flying || u.flyMode || u.dash || (B.leap && B.leap.u === u) || (B.botLeap && B.botLeap.u === u)) return false;
  u.jumping = true; u.jv = 0; u.crouch = 0.13; u.jumpPend = true;   // 뛰기 전 0.13초 웅크렸다 출발해요
  B.vfx.burst(u.pos.clone().add(V(0, 0.15, 0)), 0xe8e2d0, 5, 0.4);
  if (who === 'player') buzz(8);
  return true;
}

/* 🎯 자동 초점 범위 — 이 안(앞쪽 시야)에 있으면 초점이 잡혀요
   v9: 46m는 넓어진 투기장에서 조금만 벌어져도 풀려 '안 된다'고 느껴졌어요 — 70m·넓은 시야로 잡아요 */
const FOCUS = { range: 140, arc: Math.PI, hold: 9999 }; // v67 초점 잃지 않기: 거리·각도 제한 사실상 제거
/** 👁/🤙 상대 자동 초점 잡기
    · 앞쪽 시야 + 70m 안에 상대가 있으면 락온 → 그 뒤로 쏘는 공격·스킬이 상대를 알아서 겨눠요
    · 없거나 너무 멀거나 등 뒤면 초점을 잡지 않고(이미 있던 초점은 풀고) 앞으로만 나가게 해요 */
function focusFoe(o = {}) {
  const quiet = !!o.quiet, byHand = !!o.hand;
  const P = B.player, foe = B.enemy;
  B.focusCalls = (B.focusCalls || 0) + 1;
  if (!B.ready || B.over || !P || !P.alive) return false;
  if (!foe || !foe.alive) {
    if (B.lockId === 'bot') breakLock(true);
    if (!quiet) toast('🤙 상대가 없어요 · 공격은 내 앞으로 나가요', 1300);
    return false;
  }
  const d = foe.pos.distanceTo(P.pos);
  const yawTo = Math.atan2(foe.pos.x - P.pos.x, foe.pos.z - P.pos.z);
  let dy = yawTo - B.camYaw;
  dy = ((dy + Math.PI) % TAU + TAU) % TAU - Math.PI;      // -π..π 로 접어요
  const found = d <= FOCUS.range && Math.abs(dy) <= FOCUS.arc;
  if (!found) {
    // v67 초점 유지: 멀거나 등 뒤여도 풀지 않음
    B.focusWhy = d > FOCUS.range ? `far ${Math.round(d)}m` : `behind ${Math.round(dy * 57)}deg (cam ${Math.round(B.camYaw * 57)})`;
    if (!quiet) toast(d > FOCUS.range ? `🤙 상대가 너무 멀어요(${Math.round(d)}m) · 가까이 가서 다시` : '🤙 상대가 등 뒤에 있어요 · 돌아보고 다시 보여 주세요', 1500);
    return false;
  }
  const fresh = B.lockId !== 'bot';
  B.focusWhy = '';
  B.lockId = 'bot';
  B.lockT = 9999;
  B.focusHand = byHand;
  if (fresh) {
    B.lockDmg = 0; B.lockHits = 0; B.lockDmgAt = 0;
    toast(`🤙 ${foeName()} 자동 초점 · ${Math.round(d)}m — 이제 쏘면 알아서 맞춰요`, 1500);
    if (B.vfx) B.vfx.ring(foe.pos.clone().setY((foe.air || 0) + 0.06), 0xff8f8f, 2.4, 0.5);
    el('mb-find')?.classList.add('on');
    buzz(HAPTIC.tap);
  }
  return true;
}
/** 🤙 새끼손가락 — 초점을 잡고/풀기 (battle.js의 손 의도 큐에서 불러요) */
function handFocus(on, side = '') {
  B.focusOn = !!on;
  if (!B.ready || B.over) { B.handFocus = false; return false; }
  B.handFocus = !!on;
  B.focusTick = 0;
  if (!on) {
    if (B.focusHand) { B.focusHand = false; el('mb-find')?.classList.remove('on', 'hold'); }
    return false;
  }
  return focusFoe({ hand: true });
}
/* ⚡ 기 */
function kiWarn() {
  const k = document.querySelector('#mb-top .mb-hpwrap.p .mb-ki');
  if (k) { k.classList.remove('warn'); void k.offsetWidth; k.classList.add('warn'); }
}
/* 😮‍💨 기 탈진 — 기를 0까지 쓰면 잠깐 숨이 차요(이동 느려짐 · 기술/공격 봉인) */
function markExhaust(u) {
  if (!u || !u.alive || (u.exhaust || 0) > 0) return;
  u.exhaust = EXHAUST.dur; u.exhaustT = 0; u.sweatT = 0;
  B.hudDirty = true;
  if (u === B.player) { toast('😮‍💨 기를 다 썼어요 — 잠깐 숨을 고르세요', 1100); buzz(HAPTIC.hit); Sfx.exhaust(); }
  else Sfx.exhaust();
  if (B.vfx) B.vfx.burst(u.pos.clone().add(V(0, 1.5 + (u.air || 0), 0)), 0xcfe6ff, 6, 0.5);
}
function spendKi(u, cost) {
  if (!u) return;
  u.ki = Math.max(0, u.ki - cost); B.hudDirty = true;
  // 가장 싼 공격(전격 6)조차 못 쓸 만큼 비었으면 '탈진' — 숨을 고르는 1초
  if (u.ki <= 0.5) markExhaust(u);
}
/* ⚡ 풀충전 연속 3회: 기를 100까지 모으면 비싼 스킬도 종류를 바꿔 3번 이어 쓸 수 있어요.
   한 번 쓸 때마다 기 게이지가 100→67→33→0으로 줄고, 영역전개는 풀충전 전체를 사용해요. */
function armKiCombo(showToast = true) {
  const P = B.player;
  if (B.practice || !P || P.ki < KI.max - 0.5 || (P.kiCombo || 0) > 0) return false;
  P.kiCombo = 3; B.hudDirty = true;
  if (showToast) toast('⚡ 기 풀충전! 스킬 연속 3회 가능 · 영역전개도 열렸어요', 2200);
  return true;
}
function canPaySkillKi(cost, showToast = true) {
  if (B.practice || !cost) return true;
  armKiCombo(showToast);
  return (B.player.kiCombo || 0) > 0 || B.player.ki >= cost - 0.01;
}
function paySkillKi(cost) {
  if (B.practice || !cost) return;
  armKiCombo(false);
  const P = B.player;
  if ((P.kiCombo || 0) > 0) {
    P.kiCombo--;
    P.ki = P.kiCombo * KI.max / 3;
    B.hudDirty = true;
    if (P.kiCombo > 0) toast(`⚡ 풀충전 연속 스킬 ${P.kiCombo}회 남았어요`, 1100);
    else markExhaust(P);
    return;
  }
  spendKi(P, cost);
}
function isTired(u) { return !!u && (u.exhaust || 0) > 0; }
function stepExhaust(dt) {
  for (const u of [B.player, B.enemy]) {
    if (!u || !((u.exhaust || 0) > 0)) continue;
    u.exhaust = Math.max(0, u.exhaust - dt);
    u.exhaustT = (u.exhaustT || 0) + dt;
    u.sweatT = (u.sweatT || 0) - dt;
    if (u.sweatT <= 0 && u.alive && B.vfx) {
      u.sweatT = 0.18;
      B.vfx.burst(u.pos.clone().add(V((Math.random() - 0.5) * 0.7, 1.5 + (u.air || 0), (Math.random() - 0.5) * 0.7)), 0xbfe9ff, 1, 0.4);
    }
  }
}
function stepKi(dt) {
  const P = B.player; if (!P) return;
  const tired = isTired(P);
  const g = P.alive && !B.over && !tired && (B.gatherBtn || B.gatherKey || B.handGather || B.noTouchGather);
  P.gather = !!g;
  const before = P.ki;
  P.ki = Math.min(KI.max, P.ki + (g ? KI.gather : KI.passive + (B.skyClash ? 6 : 0)) * dt); if (g && P.ki > before) B.gatheredKi = Math.min(100, (B.gatheredKi || 0) + (P.ki - before));   // v82 기모은 양 기록→공격 시 대지 폭탄
  if (P.ki !== before) B.hudDirty = true;
  if (before < KI.max - 0.5 && P.ki >= KI.max - 0.5) armKiCombo(true);
  if (g && P.ki < KI.max) {
    B.gT = (B.gT || 0) - dt;
    if (B.gT <= 0) {
      B.gT = 0.07;
      const a = Math.random() * TAU, r = 1.1 + Math.random() * 0.8;
      B.vfx.burst(P.pos.clone().add(V(Math.cos(a) * r, P.air + 0.2 + Math.random() * 0.4, Math.sin(a) * r)), 0xe2c8ff, 1, 0.45);
    }
    B.gR = (B.gR || 0) - dt;
    if (B.gR <= 0) { B.gR = 0.55; B.vfx.ring(P.pos.clone().setY(P.air + 0.08), 0xc9a6ff, 1.9, 0.55); }
  }
}

/* 👤 1인칭 시점 — 버튼·키(P)·줌으로 바꿔요. 화면 HUD(🔍 열 아래)와 ✋ 패널 버튼이 함께 바뀌고,
   전환은 fpK로 0.2초쯤 부드럽게 녹아들어요(카메라가 휙 튀지 않아요) */
function setFp(on, opts = {}) {
  if (!B.ready) return;
  const was = !!B.fp;
  B.fp = !!on;
  const p = el('mb-fp');
  if (p) { p.classList.toggle('on', B.fp); p.textContent = B.fp ? '🎥 3인칭' : '👤 1인칭'; }
  const v = el('mb-view');
  if (v) { v.classList.toggle('on', B.fp); v.textContent = B.fp ? '🎥 3인칭' : '👤 1인칭'; }
  el('mb-xh')?.classList.toggle('on', B.fp);
  if (B.fp && !was) applyZoom(ZOOM.min, { save: true });   // 1인칭은 '가장 가까이'로 기억해요
  else applyZoom(B.zoom, { save: false });                 // 🔍+/− 표시(회색·1인칭 안내)를 지금 인칭에 맞춰요
  if (!B.fp && B.hero) B.hero.visible = B.player.alive;
  if (was === B.fp || opts.quiet) return;
  toast(B.fp
    ? '👤 1인칭 · 화면을 끌거나 🤙 새끼손가락으로 둘러봐요 · 🔍−로 3인칭'
    : '🎥 3인칭 · 🔍+를 끝까지 당기면 다시 1인칭', 1800);
}
/** 1인칭에서 십자선이 가리키는 대상 (상대 캐릭터 → 적 건물 순) */
const _fpRay = new THREE.Raycaster();
function fpTarget() {
  if (!B.fp || !B.camera || !B.enemy) return null;
  B.fpT = (B.fpT || 0) + 1;
  if (B.fpT % 3 === 0) {
    let res = null;
    const E = B.enemy;
    if (E.alive) {
      const c = E.pos.clone().add(V(0, 1.05 + E.air, 0));
      const to = c.clone().sub(B.camera.position);
      const d = to.length();
      const fwd = V(); B.camera.getWorldDirection(fwd);
      const ang = Math.acos(clamp(fwd.dot(to.normalize()), -1, 1));
      if (ang < Math.max(0.1, Math.asin(Math.min(1, 1.4 / Math.max(d, 1.5))))) res = { t: 'bot', d };
    }
    if (!res) {
      _fpRay.setFromCamera(new THREE.Vector2(0, 0), B.camera);
      let bd = 1e9, best = null;
      for (const b of B.buildings) {
        if (b.side !== 'enemy' || !b.alive || !b.mesh) continue;
        const h = _fpRay.intersectObject(b.mesh, false);
        if (h.length && h[0].distance < bd) { bd = h[0].distance; best = b; }
      }
      if (best) res = { t: 'b', b: best };
    }
    B.fpTgt = res;
  }
  const r = B.fpTgt;
  if (!r) return null;
  if (r.t === 'bot') return B.enemy.alive ? unitTarget(B.enemy, 'bot') : null;
  return r.b.alive ? buildingTarget(r.b) : null;
}

/* 📷 카메라 허용 안내 */
function showCamHelp(kind, msg) {
  const box = el('mb-camhelp'); if (!box) return;
  if (kind === 'ok') { box.classList.remove('on'); return; }
  if (kind === 'wait') { toast(msg, 1800); return; }
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/i.test(ua), and = /Android/i.test(ua);
  let steps = [];
  if (kind === 'pwa-denied') {
    steps = ios
      ? ['홈 화면 앱에서는 권한 설정이 안 보일 수 있어요', '설정 → Safari → 고급 → "웨사이트 데이터"에서 이 사이트를 찾아요', '또는 Safari에서 직접 열어 카메라를 허용하면 앱에도 적용돼요']
      : and
        ? ['홈 화면 앱에서는 권한 설정이 안 보일 수 있어요', '설정 → 앱 → Chrome(또는 쓰는 브라우저) → 권한 → 카메라 → "허용"', '"다시 시도"를 눌러요']
        : ['홈 화면 앱에서는 권한 창이 잘 안 떠요', 'Safari·Chrome에서 이 주소를 직접 열어 카메라를 허용한 뒤 앱을 다시 열어 주세요', '"다시 시도"를 눌러요'];
  } else if (kind === 'denied') {
    steps = ios ? ['주소창 왼쪽 "aA" 를 눌러요', '"웹사이트 설정" → 카메라 → "허용"', '이 화면에서 "다시 시도"를 눌러요']
      : and ? ['주소창 왼쪽 자물쇠(또는 ⋮ 메뉴 → 설정) 를 눌러요', '"권한" → 카메라 → "허용"', '이 화면에서 "다시 시도"를 눌러요']
        : ['주소창 왼쪽 자물쇠를 눌러요', '카메라를 "허용"으로 바꿔요', '새로고침 후 "다시 시도"를 눌러요'];
  } else if (kind === 'inapp') steps = ['카카오톡·인스타 안에서는 카메라가 막혀요', '오른쪽 위/아래 메뉴 → "다른 브라우저로 열기"', '크롬이나 사파리에서 다시 열어 주세요'];
  else if (kind === 'insecure') steps = ['주소가 https:// 로 시작해야 카메라를 쓸 수 있어요', '팟 게임 정식 주소로 다시 열어 주세요'];
  else if (kind === 'busy') steps = ['화상 통화·카메라 앱을 닫아요', '"다시 시도"를 눌러요'];
  else if (kind === 'timeout') steps = ['카메라 허용 창에서 "허용"을 골라 주세요', '"다시 시도"를 눌러요'];
  else if (kind === 'model') steps = ['인터넷에 연결돼 있는지 확인해요', '"다시 시도"를 눌러요'];
  el('mb-camhelp-msg').textContent = msg;
  el('mb-camhelp-steps').innerHTML = steps.map((t) => `<li>${t}</li>`).join('');
  el('mb-camretry').style.display = kind === 'nocam' || kind === 'inapp' || kind === 'insecure' ? 'none' : '';
  box.classList.add('on');
  const hc = el('mb-handcard'); if (hc) hc.textContent = '✋ 카메라 없이 — 버튼으로 다 놀 수 있어요';
}

/* 👁 상대 찾기: 상대를 조준으로 고정하고, 카메라 시선(손·키로 돌린 것)을 처음대로 돌려 상대를 화면 가운데로 */
function findFoe() {
  if (!B.ready || B.over) return;
  if (!B.enemy.alive) { toast('상대가 쓰러졌어요', 900); return; }
  B.lockId = 'bot';
  B.lockT = 9999;   // v67 초점 시간 만료 없음
  B.lockDmg = 0; B.lockHits = 0; B.lockDmgAt = 0;
  B.lookYaw = 0; B.lookPitch = 0; B.handLook = null;
  if (B.hands && B.hands.resetLook) B.hands.resetLook();
  B.camSnap = 0.45;   // 잠깐 빠르게 돌려요
  el('mb-find')?.classList.add('on');
  const d = Math.round(B.enemy.pos.distanceTo(B.player.pos));
  toast(`👁 ${foeName()} 초점 · ${d}m${B.enemy.air > 1.5 ? ` · 하늘 ${B.enemy.air.toFixed(0)}m` : ''}`, 1000);
  B.vfx.ring(B.enemy.pos.clone().setY(B.enemy.air + 0.06), 0xff8f8f, 2.4, 0.5);
}
/** 🚧 초점 풀림: 세게/연달아 맞으면 락온이 풀려요 — 다시 길게 눌러 찾아야 해요 */
function breakLock(silent = false) {
  if (B.enemy && B.enemy.alive && !B.over) { B.lockId = 'bot'; B.lockT = 9999; B.autoAim = 'bot'; return; } // v67 맞아도 초점 안 풀림
  if (B.lockId !== 'bot') return;
  B.lockId = '';
  B.lockDmg = 0; B.lockHits = 0;
  B.camSnap = 0;
  B.lockT = 0;
  // 🎥 초점이 풀리면 지금 보던 방향을 자유 시선의 새 기준으로 잡아요(카메라가 휙 돌아가지 않게)
  B.freeYaw = B.camYaw;
  B.lookYaw = 0; B.lookS = 0; B.faceYaw = 0; B.handLook = null;
  if (B.hands && B.hands.resetLook) B.hands.resetLook();
  el('mb-find')?.classList.remove('on');
  if (!silent) toast('👁 초점이 풀렸어요 · 👁를 길게 눌러 다시 찾으세요', 1700);
  if (B.vfx) B.vfx.ring(B.player.pos.clone().setY(0.08), 0xffb0b0, 2.2, 0.45);
}

function moveInput() {
  let x = B.joy.x, z = B.joy.z;
  if (B.noTouchMove && B.noTouchMove.active) { x += B.noTouchMove.x; z += B.noTouchMove.z; }   // 🙌 왼손 조이스틱(전 모드)
  if (B.keys.KeyW || B.keys.ArrowUp) z -= 1;
  if (B.keys.KeyS || B.keys.ArrowDown) z += 1;
  if (B.keys.KeyA || B.keys.ArrowLeft) x -= 1;
  if (B.keys.KeyD || B.keys.ArrowRight) x += 1;
  let l = Math.hypot(x, z);
  if (l > 1) { x /= l; z /= l; l = 1; }
  if (l < 0.08) return { x: 0, z: 0, moving: false };   // v65 데드존
  const mag = Math.pow((l - 0.08) / 0.92, 0.75);        // v65 작은 기울임은 부드럽게, 끝까지 밀면 최대
  return { x: x / l * mag, z: z / l * mag, moving: true };
}

/* 손 의도 처리 — 프레임 시작에 한 번. 손 쪽이 아무리 바빠도 이동 계산과 섞이지 않아요 */
function drainIntents() {
  if (!B.intents.length) return;
  const list = B.intents.splice(0, B.intents.length);
  for (const it of list) {
    safe('intent', () => {
      if (it.k === 'load') { const fk = fingerSkills()[it.slot]; const fi = B.skills.findIndex((x) => x.key === fk); B.pressed = fi >= 0 ? fi : it.slot; if (fi >= 0) markArmed(fi); const fsk = TEN_BY_KEY[fk]; if (fsk) toast(`🖐️ 손가락 ${it.slot + 1}개 = ${skillNameLabel(fsk)} ${fsk.em} 장전 · ✊ 쥐고 펴면 발동`, 1100); }
      else if (it.k === 'charge') { B.chgFull = false; const fsk = TEN_BY_KEY[fingerSkills()[it.slot]]; toast(`${fsk ? fsk.em + ' ' + fsk.kr : ''} 차징 — 손을 밀면 멀리 · 당기면 가까이 · 펴면 발동!`, 1400); }
      else if (it.k === 'cast') { const fk = fingerSkills()[it.slot]; const fi = B.skills.findIndex((x) => x.key === fk); const hcl = isChargeKey(fk) ? clamp((it.power - 0.35) / 0.65, 0, 1) : null; if (fi >= 0) cast(fi, it.power, 'hand', it.depth || 0, null, hcl); else castTenSkill(fk, 'hand', hcl); }
      else if (it.k === 'basic') { el('mb-basic')?.classList.toggle('chg', !!it.on); if (it.on) el('mb-basic')?.classList.add('tap'); }
      else if (it.k === 'basicCast') basicAttack(it.power, 'hand', it.depth || 0);
      else if (it.k === 'ward') setWard(it.on, 'hand');
      else if (it.k === 'seal') {
        const e = it.e || {};
        if (e.kind === 'prepare') {
          B.sealPrep = e; B.sealLevUntil = performance.now() + 2600;
          toast(`${e.pose} 수인 · ${e.em} ${e.kr} 준비 — 밀거나 이름 외치면 시전!`, 1500);
          if (window.mangaSfx) mangaSfx(`${e.kr} !`);   // 만화 글씨 기술 이름(조용히 단계 상한은 manga 쪽에서)
          if (B.vfx && B.player) { B.vfx.ring(B.player.pos.clone().setY(0.12), 0xffd27a, 2.4, 0.55); B.vfx.burst(B.player.pos.clone().add(V(0, 1.25, 0)), 0xffe9a8, 10, 0.55); }
          buzz(10);
        } else if (e.kind === 'cast') {
          B.sealPrep = null;
          if (window.mangaFx) mangaFx(e.kr, e.power >= 0.85 ? 1 : 0.6);
          if (e.key === 'basicbeam') basicAttack(0.85, 'seal');
          else castTenSkill(e.key, 'seal', e.power);
        } else if (e.kind === 'cancel') { if (B.sealPrep && B.sealPrep.seal === e.seal) B.sealPrep = null; }
      }
      else if (it.k === 'ntShape') { ({ triangle: () => castDomainUlt('notouch'), circle: () => castBarrier('notouch'), cross: () => castBigSlash('notouch'), spread: () => castTidal('notouch') }[it.shape] || (() => {}))(); }
      else if (it.k === 'dash') gestureDash();
      else if (it.k === 'land') gestureLand();
      else if (it.k === 'zap') handLightning();
      else if (it.k === 'focus') handFocus(!!it.on, it.side);
      else if (it.k === 'look') {
        const d = it.d;
        if (d.source === 'face') { B.faceYaw = d.active ? d.yaw : 0; B.facePitch = d.active ? d.pitch : 0; }
        else if (d.source === 'hand') {
          // 🤙 v79 노터치 새끼손가락 = 시선전환(하얀 점 중간 고정, 상대가 영점에 들어오면 빨강)
          if (!d.active) { B.handLook = null; markLook(false); }
          else if (d.start || !B.handLook) {
            B.handLook = { base: B.lookYaw, pbase: B.lookPitch, y: d.yaw || 0, p: d.pitch || 0 };
            markLook(true);
          } else {
            B.lookYaw = clamp(B.handLook.base + ((d.yaw || 0) - B.handLook.y), -Math.PI * 1.6, Math.PI * 1.6);
            B.lookPitch = clamp(B.handLook.pbase + ((d.pitch || 0) - B.handLook.p), PITCH.min, PITCH.max);
            markLook(true);
          }
        }
        else { B.lookYaw = d.yaw; B.lookPitch = d.pitch; if (d.active) markLook(true); else markLook(false); }
      } else if (it.k === 'log') {
        if (/얼굴|시선|본체|못/.test(it.m)) toast(it.m, 1500);
      }
    });
  }
}
function markLook(on) { el('mb-look')?.classList.toggle('on', !!on); }

/* ══════════════════════ 조준·대상 ══════════════════════ */
function aliveBuildings(side) { return B.buildings.filter((b) => b.side === side && b.alive); }
function aliveCovers() { return B.buildings.filter((b) => b.cover && b.alive); }
/** 날아가는 탄이 엄폐물 안에 들어왔나 — 쏜 사람 바로 옆(1.6m) 엄폐물은 넘겨요(엄폐물 뒤에서 쏠 수 있게)
   🪨 돌담·바위·건물 벽/모서리가 실제로 탄을 막아요. 이번 프레임에 지나간 '선분'으로 판정해서
   빠른 탄도 벽을 뛰어넘지 못해요. 숨은 집의 벽도 밖에서 들어오는 탄을 막아 줍니다. */
function coverAt(pos, who, prev) {
  const u = unitOf(who);
  for (const b of B.buildings) {
    if (!b.alive) continue;
    const isCover = !!b.cover, isHouse = !!b.enter;
    if (!isCover && !isHouse) continue;
    if (isHouse && u.inside && u.inside.id === b.id) continue;         // 내가 안에 있으면 내 벽은 통과(밖으로 쏘기)
    if (b.low) continue;                                               // 🪜 낮은 단차는 탄을 막지 않아요(올라서는 발판)
    if (b.top && Math.min(pos.y, prev ? prev.y : pos.y) > b.top + 0.2) continue;   // 지붕 위로 지나가면 안 막혀요
    const r = (b.radius || 1) * (isCover ? 0.8 : 0.86);
    if (Math.hypot(u.pos.x - b.x, u.pos.z - b.z) < r + 1.6) continue;   // 쏜 사람 바로 앞 엄폐물은 넘겨요
    if (segHitsCircle(prev, pos, b.x, b.z, r)) return b;
  }
  return null;
}
/** 선분(prev→pos)이 원(cx,cz,r)을 스치나 — 빠른 탄의 '터널링' 방지 */
function segHitsCircle(prev, pos, cx, cz, r) {
  if (!prev) return Math.hypot(pos.x - cx, pos.z - cz) < r;
  const dx = pos.x - prev.x, dz = pos.z - prev.z;
  const L2 = dx * dx + dz * dz;
  let t = L2 > 1e-6 ? ((cx - prev.x) * dx + (cz - prev.z) * dz) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = prev.x + dx * t, pz = prev.z + dz * t;
  return Math.hypot(px - cx, pz - cz) < r;
}
/** 온라인: 이 건물 체력은 내가 정해요? (내 진영 + 내 쪽 엄폐물) */
function mineAuth(b) { return b.side === 'player' || (b.cover && b.own === 'player'); }
const foeSide = (who) => (who === 'player' ? 'enemy' : 'player');
const unitOf = (who) => (who === 'player' ? B.player : B.enemy);
const foeOf = (who) => (who === 'player' ? B.enemy : B.player);

function unitTarget(u, id) { return { kind: 'unit', u, pos: u.pos.clone().add(V(0, unitAimY(u), 0)), id }; }
function buildingTarget(b) { return { kind: 'building', b, pos: b.pos.clone(), id: b.id }; }

function frontTarget() {
  // 🎯 연습장: 내가 바라보는 정면 방향에서 가장 먼저 닿는 건물·적을 골라요
  const P = B.player; if (!P) return null;
  const fx = Math.sin(B.camYaw), fz = Math.cos(B.camYaw);
  let best = null, bestAlong = 1e9;
  const consider = (x, z, r, tgt) => {
    const dx = x - P.pos.x, dz = z - P.pos.z;
    const along = dx * fx + dz * fz;              // 정면 방향 거리
    if (along < 1.5 || along > 70) return;
    const lat = Math.abs(dx * fz - dz * fx);      // 정면에서 벗어난 정도
    if (lat > (r || 2) + 2.2) return;
    if (along < bestAlong) { bestAlong = along; best = tgt; }
  };
  for (const b of B.buildings) if (b.alive && b.side === 'enemy') consider(b.x, b.z, b.radius, buildingTarget(b));
  if (B.enemy && B.enemy.alive) consider(B.enemy.pos.x, B.enemy.pos.z, 1.2, unitTarget(B.enemy, 'bot'));
  if (best) return best;
  const pos = P.pos.clone().add(V(fx * 14, 0.08, fz * 14));
  pos.x = clamp(pos.x, -WALK_RX * 0.97, WALK_RX * 0.97); pos.z = clamp(pos.z, -WALK_RZ * 0.97, WALK_RZ * 0.97);
  return { kind: 'point', pos, id: 'front' };
}
function currentTarget() {
  if (B.practice) return frontTarget();
  const fp = B.fp ? fpTarget() : null;
  if (fp) return fp;
  // v53 자동 조준: 화면 중앙에 가깝고 가까운 적을 자동 초점 (버튼 없음)
  const P = B.player, fx = Math.sin(B.camYaw), fz = Math.cos(B.camYaw);
  let best = null, bestScore = 1e9;
  const consider = (pos, tgt, bonus = 0) => {
    const dx = pos.x - P.pos.x, dz = pos.z - P.pos.z, d = Math.hypot(dx, dz);
    if (d > 170) return; // v67 먼 적도 초점 유지
    const along = d ? (dx * fx + dz * fz) / d : 1;
    // v67 등 뒤여도 초점 유지
    const score = d + (1 - along) * 26 - bonus;
    if (score < bestScore) { bestScore = score; best = tgt; }
  };
  if (B.enemy && B.enemy.alive) consider(B.enemy.pos, unitTarget(B.enemy, 'bot'), 30); // v67 연막·거리와 무관하게 적 우선 초점
  for (const bd of aliveBuildings('enemy')) consider(bd.pos, buildingTarget(bd));
  if (best) { B.lockId = best.id; B.autoAim = best.id; return best; }
  if (B.enemy && B.enemy.alive && !B.practice) { B.lockId = 'bot'; B.autoAim = 'bot'; return unitTarget(B.enemy, 'bot'); } // v67 초점 잃지 않기
  B.lockId = ''; B.autoAim = null;
  return frontTarget();
}
/** 🎯 지금 이 발사가 '초점(락온)'된 조준인가 — 초점이 없으면 수동 조준(산포)으로 나가요 */
function isLockedAim() { return !!B.autoAim || B.fp || (B.practice && !!B.lockId); }   // v53 자동 초점
/** 🎯 수동 조준: 시선(카메라 yaw·pitch) 쪽으로 겨눈 자리 — 락온 없이 손으로 쏜 전격이 여기로 날아가요 */
function manualAim(from, dist) {
  const yaw = B.camYaw, p = clamp(B.pitchS, PITCH.min, PITCH.max);
  return from.clone().add(V(Math.sin(yaw) * Math.cos(p) * dist, -Math.sin(p) * dist * 0.8, Math.cos(yaw) * Math.cos(p) * dist));
}

/* ══════════════════════ 🎯 수동 조준 마커 (내 화면에만) ══════════════════════
   차징하는 동안 손을 앞/뒤/좌/우로 움직이면 발사 예상 위치가 바닥에 빛나는 고리로 나타나고,
   손을 펴서 발동하면 정확히 그 자리로 스킬이 떨어져요.
   이 고리는 내 화면에만 그리는 로컬 3D 물체예요 — 상대(AI) 로직·네트워크로 전혀 전달하지 않아요. */
function makeAimMark() {
  if (!THREE || !B.scene) return null;
  if (B.aimMark) return B.aimMark;
  const g = new THREE.Group();
  const mkS = (col, op) => new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.30, 1.72, 44), mkS(0x19d7ff, 0));
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 26), mkS(0xffffff, 0));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.35, 30), mkS(0x8a5cff, 0));
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.72, 7.2, 12, 1, true), mkS(0x8a5cff, 0));
  for (const m of [ring, ring2, disc]) m.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03; ring2.position.y = 0.05; disc.position.y = 0.02; beam.position.y = 3.6;
  for (const m of [ring, ring2, disc, beam]) { m.renderOrder = 6; g.add(m); }
  g.visible = false;
  B.scene.add(g);
  // 🎯 사거리 링(발밑 → 착탄 지점)과 조준선 — 당겨서 조준할 때만 켜져요
  const range = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 96), mkS(0x9fe4ff, 0));
  range.rotation.x = -Math.PI / 2; range.position.y = 0.045; range.renderOrder = 5; range.visible = false;
  const ray = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 1), mkS(0x9fe4ff, 0));
  ray.position.y = 0.07; ray.renderOrder = 5; ray.visible = false;
  B.scene.add(range, ray);
  // 조준선 위 5m/10m... 눈금 — 멀리 겨눠도 '거리를 재고 있다'가 보여요
  const ticks = [];
  const tickGeo = new THREE.RingGeometry(0.72, 1, 18);
  for (let i = 0; i < 5; i++) {
    const t = new THREE.Mesh(tickGeo, mkS(0x9fe4ff, 0));
    t.rotation.x = -Math.PI / 2; t.position.y = 0.05; t.renderOrder = 5; t.visible = false;
    B.scene.add(t); ticks.push(t);
  }
  B.aimMark = { g, ring, ring2, disc, beam, range, ray, ticks, t: 0 };
  return B.aimMark;
}
/** 🎯 차징 중 발사 예상 지점 — 초점(락온)이 있으면 상대에게, 없으면 손 앞뒤 거리 그대로
    v8: 손이 카메라에 가까우면 가까운 곳(−), 멀어지면(작아지면) 멀리(+)로 마커가 쭉 움직여요 */
function aimFromCharge() {
  const cs = chargeState();
  const P = B.player;
  if (!cs || !P || !P.alive || B.over) return null;
  const sk = B.skills[clamp(cs.slot | 0, 0, B.skills.length - 1)] || {};
  const hx = clamp(cs.ax || 0, -1, 1), hy = clamp(cs.ay || 0, -1, 1);
  const dp = clamp(cs.depth || 0, -1, 1);
  const yaw = B.camYaw;
  const fwd = V(Math.sin(yaw), 0, Math.cos(yaw));
  const right = V(-fwd.z, 0, fwd.x);
  const max = (sk.range || 60) * (1 + dp * DEPTH.range);
  const tgt = currentTarget();
  const locked = !!(tgt && isLockedAim());
  let dist, lat = 0;
  if (locked) {
    // 🎯 상대에게 자동 조준 — 사거리 안이면 상대 자리에 딱, 넘으면 닿는 데까지
    dist = clamp(tgt.pos.clone().setY(0).distanceTo(P.pos), 3, max);
  } else {
    // 🖐️ 초점 없음 — 손 앞뒤 거리로 마커가 앞뒤로 이동(가까이↔멀리), 좌우로 옮기면 옆으로
    const base = clamp((sk.range || 22) * 0.45, 5, 20);
    const far = clamp(1 + dp * DEPTH.aim, 0.35, 2.0);
    dist = clamp(base * far * (1 + hy * 0.25), 2.5, max);
    lat = hx * 11;
  }
  const pos = P.pos.clone().addScaledVector(fwd, dist).addScaledVector(right, lat);
  pos.x = clamp(pos.x, -WALK_RX * 0.97, WALK_RX * 0.97);
  pos.z = clamp(pos.z, -WALK_RZ * 0.97, WALK_RZ * 0.97);
  pos.y = 0.08;
  // from = 발밑 — 당겨서 조준과 같은 사거리 링·조준선을 그릴 수 있게 같이 돌려줘요
  return { pos, sk, slot: cs.slot | 0, dist, locked, from: P.pos.clone() };
}
/* ══════════════════════ 🎯 당겨서 사거리 조준 (화면 버튼) ══════════════════════
   버튼은 제자리에 있고, 누른 채 끄는 동안만 선·거리·착탄 마커가 따라와요.
   · 짧게 당기면 가까이(사거리의 14%), 길게 당기면 스킬 사거리 끝까지
   · 좌우로 당기면 그쪽으로 조준이 기울어요(손끝 방향 그대로)
   · 톡 누르면 지금처럼 초점/기본 사거리로 나가요 — 초보자도 막히지 않게 */
function pullAimInfo() {
  const p = B.pull;
  if (!p || !p.on || !B.player || !B.player.alive || B.over) return null;
  const slot = clamp(p.slot | 0, 0, B.skills.length - 1);
  const sk = p.mode === 'basic'
    ? { range: BASIC.range, splash: BASIC.splash, col: 0xbfe9ff, glow: 0x7fd0ff, kr: '전격' }
    : (B.skills[slot] || {});
  const len = clamp(Math.hypot(p.dx, p.dy) / PULL.max, 0, 1);
  const fwd = V(Math.sin(B.camYaw), 0, Math.cos(B.camYaw));
  const right = V(-fwd.z, 0, fwd.x);            // 화면 오른쪽 (오른쪽으로 끌면 오른쪽으로 조준)
  const maxR = Math.max(10, sk.range || 22);
  // 🎯 자연스러운 드래그 조준: 위로 밀면 멀리, 아래로 당기면 가까이, 좌우는 방향.
  //    시작 거리는 지금 겨눈 자리(초점/기본 거리)에서 출발해 손가락만큼만 움직여요.
  const baseDist = clamp(p.baseDist || maxR * 0.5, 3, maxR);
  const dist = clamp(baseDist + (-p.dy / PULL.max) * maxR * 0.8, 3, maxR);
  const lat = clamp((p.dx / PULL.max) * (5 + dist * 0.42), -18, 18);
  const from = B.player.pos.clone();
  const pos = from.clone().addScaledVector(fwd, dist).addScaledVector(right, lat);
  pos.x = clamp(pos.x, -WALK_RX * 0.97, WALK_RX * 0.97);
  pos.z = clamp(pos.z, -WALK_RZ * 0.97, WALK_RZ * 0.97);
  pos.y = 0.08;
  return { pos, from, sk, slot, mode: p.mode, dist, lat, len };
}
/** 당기기 시작 — 버튼은 그대로 두고 누른 자리만 기억해요 */
function beginPull(e, btn, slot, mode) {
  if (!e || e.pointerId === undefined) return;
  const box = btn.getBoundingClientRect();
  let baseDist = 0;
  try {
    const sk0 = (mode === 'basic') ? { range: BASIC.range } : (B.skills[clamp(slot | 0, 0, B.skills.length - 1)] || {});
    const tgt0 = B.player ? currentTarget() : null;
    baseDist = (tgt0 && tgt0.pos && B.player)
      ? clamp(tgt0.pos.clone().setY(0).distanceTo(B.player.pos), 3, Math.max(10, sk0.range || 22))
      : manualDist(sk0, 0);
  } catch (err) { baseDist = 0; }
  B.pull = {
    on: false, pid: e.pointerId, slot, mode: mode || 'skill', baseDist,
    x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, dx: 0, dy: 0,
    cx: box.left + box.width / 2, cy: box.top + box.height / 2,
  };
  try { btn.setPointerCapture(e.pointerId); } catch (err) { }
}
/** 당기는 중 — 10px 넘게 움직이면 '사거리 측정'이 시작돼요. 팔레트가 이미 펼쳐졌으면 양보해요 */
function movePull(e) {
  const p = B.pull;
  if (!p || e.pointerId !== p.pid) return false;
  p.x = e.clientX; p.y = e.clientY;
  p.dx = p.x - p.x0; p.dy = p.y - p.y0;
  if (skillHold.open) {
    // 팔레트가 펼쳐진 상태: 팔레트 쪽으로 옴기면 그대로 고르기, 멀리(아래·바깥) 끌면 팔레트를 닫고 사거리 조준으로
    const pal = el('mb-palette'), r = pal ? pal.getBoundingClientRect() : null;
    const inPal = !!r && e.clientX >= r.left - 14 && e.clientX <= r.right + 14 && e.clientY >= r.top - 14 && e.clientY <= r.bottom + 14;
    if (inPal || Math.hypot(p.dx, p.dy) < 26) return false;
    closePalette();
  }
  if (!p.on) {
    if (Math.hypot(p.dx, p.dy) < PULL.dead) return false;
    p.on = true;
    // 🔥❄️ 차징 중 드래그해도 차징은 계속돼요 — 드래그는 방향·거리 조준만 바꿔요
    clearTimeout(skillHold.timer);
    const b = el(p.mode === 'basic' ? 'mb-basic' : 'mb-skill');
    if (b) b.classList.add('arming');
    buzz(HAPTIC.tap);
    if (!B.pullHinted) {
      B.pullHinted = true;
      toast('🎯 위로 밀면 멀리 · 아래로 당기면 가까이 · 좌우는 방향 — 떼면 발사!', 1800);
    }
  }
  paintPullInd();
  syncPullAim();
  return true;
}
/** 지금 당긴 위치로 마커·사거리 링·조준선을 바로 갱신해요(프레임을 기다리지 않게) */
function syncPullAim() {
  const pl = pullAimInfo();
  if (!pl) return null;
  updateAim(0);
  B.aimOn = true; B.aimPos = pl.pos.clone();
  return pl;
}
function endPullVisual() {
  const p = B.pull;
  B.pull = null;
  hidePullInd();
  el('mb-skill')?.classList.remove('arming');
  el('mb-basic')?.classList.remove('arming');
  const m = B.aimMark;
  if (m) { if (m.range) m.range.visible = false; if (m.ray) m.ray.visible = false; if (m.ticks) for (const t of m.ticks) t.visible = false; }
  paintPullHud(false);
  return p;
}
function paintPullInd() {
  const box = el('mb-pullind'), p = B.pull;
  if (!box || !p || !p.on) return;
  box.classList.add('on');
  const ln = box.querySelector('.ln'), dot = box.querySelector('.dot');
  if (!ln || !dot) return;
  const L = Math.hypot(p.dx, p.dy);
  ln.style.left = p.cx + 'px'; ln.style.top = p.cy + 'px';
  ln.style.width = L + 'px';
  ln.style.transform = `rotate(${Math.atan2(p.dy, p.dx)}rad)`;
  dot.style.left = p.x + 'px'; dot.style.top = p.y + 'px';
}
function hidePullInd() { const b = el('mb-pullind'); if (b) b.classList.remove('on'); }
let pullHudOn = false, pullHudTxt = '';
function paintPullHud(on, pl) {
  const box = el('mb-pullhud');
  if (!box) return;
  if (!on) { if (pullHudOn) { box.classList.remove('on'); pullHudOn = false; } return; }
  const p = B.pull;
  const side = !p || Math.abs(pl.lat) < 1.2 ? '' : (pl.lat > 0 ? ' · 오른쪽 ' : ' · 왼쪽 ') + Math.round(Math.abs(pl.lat)) + 'm';
  const txt = `${Math.round(pl.dist)}m${side}`;
  if (txt !== pullHudTxt) { const sp = box.querySelector('span'); if (sp) sp.textContent = txt; pullHudTxt = txt; }
  const sm = box.querySelector('small');
  const hint = B.pull ? '↑멀리 ↓가까이 ←→방향 · 떼면 발사' : '손 거리 = 사거리';
  if (sm && sm.textContent !== hint) sm.textContent = hint;
  if (!pullHudOn) { box.classList.add('on'); pullHudOn = true; }
  // 거리 표시는 '조작부 바로 위'에 고정 — 버튼이 제자리에 있으니 숫자도 흔들리지 않아요
  const b = el(p && p.mode === 'basic' ? 'mb-basic' : 'mb-skill');
  const dock = el('mb-dock');
  if (b) {
    const r = b.getBoundingClientRect();
    const dr = dock ? dock.getBoundingClientRect() : r;
    const bw = box.offsetWidth || 96, bh = box.offsetHeight || 34;
    let x = r.left + r.width / 2 - bw / 2;
    let y = dr.top - bh - 6;
    x = Math.max(6, Math.min(x, innerWidth - bw - 6));
    if (y < 6) y = dr.bottom + 6;
    box.style.left = x + 'px'; box.style.top = Math.max(6, y) + 'px';
  }
}
function updateAim(dt) {
  const m = B.aimMark;
  if (!m) return;
  const pl = pullAimInfo();
  const a = pl || aimFromCharge();
  B.aimOn = !!a;
  if (!a) { m.g.visible = false; B.aimPos = null; if (m.range) m.range.visible = false; if (m.ray) m.ray.visible = false; if (m.ticks) for (const t of m.ticks) t.visible = false; paintPullHud(false); return; }
  B.aimPos = a.pos;
  m.t += dt;
  const pulse = 1 + Math.sin(m.t * 6.2) * 0.07;
  m.g.visible = true;
  m.g.position.copy(a.pos);
  // 스킬의 실제 피해 범위(splash)만큼 원을 키워서 '닿는 범위'가 눈에 보이게 해요
  const rad = clamp(((a.sk && a.sk.splash) || 2.6) / 2.6, 0.75, 2.3);
  m.g.scale.setScalar(pulse * rad);
  m.ring2.rotation.z += dt * 2.6;
  m.disc.rotation.z -= dt * 0.8;
  const col = a.sk.glow || a.sk.col || 0xfff3b0;
  m.ring.material.color.setHex(0xfff3b0);
  m.ring2.material.color.setHex(col);
  m.disc.material.color.setHex(col);
  m.beam.material.color.setHex(col);
  m.ring.material.opacity = 0.9 + Math.sin(m.t * 6.2) * 0.1;
  m.ring2.material.opacity = 0.95;
  m.disc.material.opacity = 0.22 + Math.sin(m.t * 6.2) * 0.06;
  m.beam.material.opacity = 0.18 + Math.sin(m.t * 3.1) * 0.05;
  // 🎯 사거리 링 + 조준선 + 눈금 — 당겨서 조준할 때와 손 차징(손 거리) 모두 같은 모양으로 보여줘요
  if (a.from && m.range && m.ray) {
    const dist = a.dist || 12, from = a.from;
    m.range.visible = true; m.ray.visible = true;
    m.range.position.set(from.x, 0.045, from.z);
    m.range.scale.setScalar(dist);
    const dx = a.pos.x - from.x, dz = a.pos.z - from.z, L = Math.hypot(dx, dz) || 1;
    m.ray.position.set((from.x + a.pos.x) / 2, 0.07, (from.z + a.pos.z) / 2);
    m.ray.rotation.y = Math.atan2(dx, dz);
    m.ray.scale.set(1, 1, L);
    m.range.material.color.setHex(col); m.range.material.opacity = 0.36;
    m.ray.material.color.setHex(col); m.ray.material.opacity = 0.26;
    // 눈금: 잰 거리를 5칸으로 나눠 조준선 위에 조그맣게
    if (m.ticks) {
      for (let i = 0; i < m.ticks.length; i++) {
        const tk = m.ticks[i], f = (i + 1) / (m.ticks.length + 0.3);
        tk.visible = dist * f > 2.2;
        if (!tk.visible) continue;
        tk.position.set(from.x + dx * f, 0.05 + Math.sin(f * Math.PI) * Math.min(4.5, dist * 0.16), from.z + dz * f);   // 🎯 포물선 궤적 점
        tk.scale.setScalar(0.3 + 0.16 * (i === m.ticks.length - 1 ? 1 : 0));
        tk.material.color.setHex(col); tk.material.opacity = 0.3;
      }
    }
    paintPullHud(!!pl, pl || { dist, lat: 0 });
  } else {
    if (m.range) m.range.visible = false;
    if (m.ray) m.ray.visible = false;
    if (m.ticks) for (const t of m.ticks) t.visible = false;
    paintPullHud(false);
  }
}
function hideAim() {
  const m = B.aimMark;
  if (m) { m.g.visible = false; if (m.range) m.range.visible = false; if (m.ray) m.ray.visible = false; if (m.ticks) for (const t of m.ticks) t.visible = false; }
  B.aimOn = false; B.aimPos = null;
  hidePullInd(); paintPullHud(false);
  el('mb-skill')?.classList.remove('arming');
  el('mb-basic')?.classList.remove('arming');
}

/* 건물을 노릴 때는 쏜 사람 쪽 벽면을 노려요 (속이 빈 집도 앞벽이 부서지게) */
function aimPoint(tgt, from) {
  if (tgt.kind === 'unit') return tgt.u.pos.clone().add(V(0, unitAimY(tgt.u), 0));
  if (tgt.kind === 'point') return tgt.pos.clone();
  const b = tgt.b;
  const dx = from.x - b.x, dz = from.z - b.z, d = Math.hypot(dx, dz) || 1;
  return V(b.x + dx / d * b.radius * 0.75, Math.min(b.top * 0.45, 3.2), b.z + dz / d * b.radius * 0.75);
}

/* ══════════════════════ 기술 ══════════════════════ */
function markArmed(slot) {
  el('mb-skill')?.classList.toggle('armed', slot === (B.skillSlot | 0));
}

function cast(slot, power = 0.8, from = 'button', depth = null, aimAt = null, chargeLv = null) {
  if (!B.ready || B.over || !B.player.alive) return;
  if (!B.practice && isTired(B.player)) { toast('😮‍💨 숨이 차서 지금은 기술을 못 써요', 900); return; }
  if (netOn() && !B.net.started) { toast('👥 친구가 들어오면 시작해요', 900); return; }
  slot = clamp(slot | 0, 0, B.skills.length - 1);
  const sk = B.skills[slot];
  if (!B.practice && B.cds[slot] > 0.02) { toast(`⏳ ${sk.kr} · ${B.cds[slot].toFixed(1)}초 남았어요`, 700); return; }
  // 🥊 손 거리(가까이/멀리)는 먼저 재둬요 — 초점이 없을 때 조준 거리를 정해요
  const dp = clamp(depth === null || depth === undefined ? handDepth() : depth, -1, 1);
  // 🎯 당겨서 잰 자리(aimAt)가 있으면 초점·예측 없이 바로 그 자리로 발사해요
  const pulled = aimAt ? aimAt.clone().setY(0.08) : null;
  let tgt = pulled ? { kind: 'point', pos: pulled.clone(), id: 'pull' } : currentTarget();
  const locked = !pulled && !!(tgt && tgt.kind !== 'point');
  if (tgt && !locked && !pulled) {
    // 🎯 차징 중 손으로 옮긴 예상 위치가 있으면 바로 그 자리로 (내 화면에만 보이던 마커)
    if (B.aimOn && B.aimPos) tgt = { kind: 'point', pos: B.aimPos.clone(), id: 'aim' };
    else {
      // 👁 초점이 없으면 수동 조준: 내가 보는 방향 + 손 앞뒤 거리로 — 앞으로만 나가요
      const f0 = B.player.pos.clone().add(V(0, 1.15 + B.player.air, 0));
      tgt = { kind: 'point', pos: manualAim(f0, manualDist(sk, dp)), id: 'aim' };
    }
  }
  if (!tgt) { toast('부술 상대 건물이 없어요', 900); return; }
  const cost = B.practice ? 0 : (KI_COST[slot] ?? 50);
  if (!canPaySkillKi(cost)) {
    toast(`⚡ 기가 모자라요 · ${cost} 필요 (지금 ${Math.floor(B.player.ki)}) — ⚡ 버튼을 꾹 눌러 모아요`, 1200);
    kiWarn(); buzz(20); return;
  }
  paySkillKi(cost);
  B.cds[slot] = B.practice ? 0 : sk.cd;
  B.pressed = slot;
  B.target = tgt;
  // 🥊 손을 앞뒤로 옮긴 거리 → 사거리·탄속·크기를 키워 입체감을 줘요
  B.handDepth = dp;
  const o = { depth: dp, charge: chargeLv === null ? (isChargeKey(sk.key) ? clamp((power - 0.35) / 0.65, 0, 1) : 0) : chargeLv };
  if (pulled) { o.aim = pulled.clone(); o.precise = true; }                    // 🎯 당겨서 잰 사거리 그 자리
  else if (B.aimOn && B.aimPos) { o.aim = B.aimPos.clone(); o.precise = true; }   // 🎯 마커 자리에 정확히
  else if (!locked && tgt.kind === 'point') o.aim = tgt.pos.clone();          // 손 수동 조준은 이미 계산된 그 자리
  // 🎯 초점(락온)일 때는 o.aim 을 비워 둬요 — castSkill 이 상대의 움직임을 예측해(lead) 가장 잘 맞추는 길로 가요
  // 검증·디버그용: 이번 시전이 겨눈 자리(마커를 썼는지)
  B.lastCast = { slot, charge: +(+o.charge || 0).toFixed(2), aim: tgt && tgt.pos ? { x: +tgt.pos.x.toFixed(2), z: +tgt.pos.z.toFixed(2) } : null, precise: !!o.precise, src: from, at: Math.round(B.time) };
  if (power >= 0.98) { dmgText(B.player.pos.clone().add(V(0, 2.4, 0)), 'MAX!', '#fff3b0', true); buzz(HAPTIC.charge); }
  safe('cast', () => castSkill('player', sk, power, tgt, o));
  B.hudDirty = true;
}

/* ── 차징: 버튼·키는 누르고 있는 동안, 손은 주먹 쥔 동안 ── */
function beginCharge(slot, src, pid) {
  if (!B.ready || B.over || !B.player.alive || B.player.stun > 0) return;   // 경직 중 차징 불가
  slot = clamp(slot | 0, 0, B.skills.length - 1);
  if (!B.practice && B.cds[slot] > 0.02) { toast(`⏳ ${B.skills[slot].kr} · ${B.cds[slot].toFixed(1)}초 남았어요`, 700); return; }
  const need = B.practice ? 0 : (KI_COST[slot] ?? 50);
  if (!canPaySkillKi(need)) { toast(`⚡ 기가 모자라요 · ${need} 필요 (지금 ${Math.floor(B.player.ki)})`, 1000); kiWarn(); return; }
  B.chg = { slot, src, pid, t0: performance.now() };
  B.chgFull = false;
  markArmed(slot);
}
function releaseCharge(src, cancel = false, aimAt = null) {
  const c = B.chg;
  if (!c || c.src !== src) return;
  B.chg = null;
  if (cancel) return;
  const held = (performance.now() - c.t0) / 1000;
  const lv = clamp(held / 1.2, 0, 1);
  // 🎯 차징 중 드래그로 정한 착탄 지점이 있으면 그 방향·거리로 발사해요
  cast(c.slot, held < 0.2 ? 0.6 : 0.35 + lv * 0.65, src, 0, aimAt, held < 0.2 ? 0 : lv);
}
function chargeState() {
  // 손 차징(카메라 켜짐) 또는 시험용 손 시뮬레이션 — 둘 다 조준 마커가 따라가요
  const HS = B.hands && B.hands.S && B.hands.S.hands;
  const handCharging = !!(B.hands && (B.hands.on || (HS && (HS.Right.charging || HS.Left.charging))));
  const ci = handCharging && B.hands.chargeInfo ? B.hands.chargeInfo() : null;
  if (ci && ci.slot >= 0) return { slot: ci.slot, level: ci.level, depth: ci.depth, ax: ci.ax || 0, ay: ci.ay || 0, src: 'hand' };
  if (B.chg) return { slot: B.chg.slot, level: clamp((performance.now() - B.chg.t0) / 1200, 0, 1), depth: 0, src: B.chg.src };
  return null;
}
/** 지금 손이 앞으로 뻗은 깊이 (테스트에서는 B.depthOverride로 고정) */
function handDepth() {
  if (B.depthOverride !== null && B.depthOverride !== undefined) return clamp(B.depthOverride, -1, 1);
  if (!B.hands || !B.hands.on) return 0;
  const ci = B.hands.chargeInfo && B.hands.chargeInfo();
  if (ci) return clamp(ci.depth || 0, -1, 1);
  const bi = B.hands.basicInfo && B.hands.basicInfo();
  if (bi) return clamp(bi.depth || 0, -1, 1);
  const r = B.hands.reach ? B.hands.reach() : 0;
  return clamp(r * 0.8, -1, 1);
}

/* ══════════════════════ ⚡ 기본 전격 공격 ══════════════════════
   모험 모드(game.js)의 손끝 전기와 같은 결: 얇은 전기 구슬이 날아가 꿻은 자리에 번개가 내리꽂혀요.
   · 버튼을 톡 → 약하게 / 꾹 → 차징 (최대 0.9초)
   · 손: 🖐️ 다 핀 손바닥 → ✊ 주먹 → 손을 펴면 차징한 만큼 나가요 (pr #8 이후 제스처 경로) */
function beginBasic(src, pid) {
  if (!B.ready || B.over || !B.player.alive) return false;
  if (isTired(B.player)) { toast('😮‍💨 숨이 차서 지금은 공격을 못 해요', 800); return false; }
  if (B.basicCd > 0.02) return false;
  // ⚡🦘 공중에서 ⚡ → 내려찍기 (점프·비행 중 연속키)
  if (!B.skyClash && B.player.air - roofUnder(B.player) > 0.9 && !B.player.slam) { airSlam('player'); return false; }   // 하늘 격돌에선 일반 공격=작은 빔
  B.basicChg = { t0: performance.now(), src, pid };
  el('mb-basic')?.classList.add('chg');
  return true;
}
function releaseBasic(src, cancel = false, aimAt = null) {
  const c = B.basicChg;
  if (!c || c.src !== src) return;
  B.basicChg = null;
  el('mb-basic')?.classList.remove('chg');
  if (cancel) return;
  const held = (performance.now() - c.t0) / 1000;
  const pw = held < 0.16 ? 0.3 : clamp(held / BASIC_CHG, 0.2, 1);
  basicAttack(pw, src, handDepth(), 'player', aimAt);
}
function basicAttack(power = 0.3, src = 'button', depth = 0, who = 'player', aimAt = null) {
  if (!B.ready || B.over) return;
  const P = unitOf(who);
  if (!P || !P.alive) return;
  const isP = who === 'player';
  if (isP && B.basicCd > 0.02) return;
  if (isP && isTired(P)) { toast('😮‍💨 숨이 차서 지금은 공격을 못 해요', 800); return; }
  // ⚡ 기를 조금씩 써요 — 아무리 눌러도 무한 난사는 안 돼요
  if (isP && P.ki < BASIC_KI - 0.01) { toast('⚡ 기가 모자라요 · 기 모으기(G)로 충전', 1000); kiWarn(); buzz(20); return; }
  if (isP) spendKi(P, BASIC_KI);
  const pw = clamp(power, 0.12, 1);
  const dpt = clamp(depth || 0, -1, 1);
  const foe = foeOf(who);
  const from = handOrigin(P, V(Math.sin(P.face || 0), 0, Math.cos(P.face || 0)), P.air > 1.2);
  const reach = 1 + dpt * DEPTH.range;
  const maxD = BASIC.range * reach * (B.skyClash ? 3.4 : 1);   // v66 하늘 기본 빔은 던지는 것이라 멀리 닿되 100m 밖은 약해요
  // 🎯 락온이 없으면 '내가 보는 쪽'으로 그냥 날아가요(수동 조준). 락온 중에도 예측 보정은 아주 약해요.
  const locked = isP ? (B.lockId === 'bot' || B.fp) && foe.alive : foe.alive;
  let aim;
  if (aimAt) aim = aimAt.clone();                 // 🎯 당겨서 잰 사거리 그 자리
  else if (locked) { const _aq = aimQuality(who); aim = leadPoint(foe, from, BASIC.speed, isP ? 0.15 + 0.65 * _aq : 0.1 + 0.35 * _aq); const _sc = (1 - _aq) * 1.6; aim.x += (Math.random() - 0.5) * 2 * _sc; aim.z += (Math.random() - 0.5) * 2 * _sc; }   // v75 중앙 조준 명중률
  else if (isP) {
    aim = manualAim(from, maxD);
    aim.x += (Math.random() - 0.5) * 0.5;   // 초점 없이 쏘면 아주 약간만 흔들려요 — 앞으로 곧게
    aim.z += (Math.random() - 0.5) * 0.5;
  } else {
    aim = foe.pos.clone().add(V(0, 1.05 + foe.air, 0));
    aim.x += (Math.random() - 0.5) * 2.4; aim.z += (Math.random() - 0.5) * 2.4;
  }
  const dist = from.distanceTo(aim);
  if (dist > maxD && !aimAt) aim = from.clone().add(aim.clone().sub(from).setLength(maxD));
  const sk = {
    key: 'zap', kr: '졸트라크', kind: 'zap', zap: true, vis: 'zoltraak',
    dmg: Math.round(BASIC.base + BASIC.per * pw + (pw >= 0.35 ? 10 * pw : 0)), splash: BASIC.splash + 1.1 * pw + (pw >= 0.35 ? 3.4 * pw : 0), bld: 0.9 + pw,   // v86 기모은 졸트라크는 폭발 범위·피해까지 커져요
    col: isP ? 0x35b6ff : 0xff2038, glow: isP ? 0x9fe4ff : 0xb80f2e, size: 0.5 + 0.42 * pw,
    speed: BASIC.speed * (1 + dpt * DEPTH.speed), range: Math.max(maxD, dist),
  };
  if (isP) {
    B.basicCd = BASIC.cd;
    B.lastBasic = { power: +pw.toFixed(2), dmg: sk.dmg, depth: +dpt.toFixed(2), reach: +reach.toFixed(2), dist: Math.round(dist), src, t: Math.round(B.time) };
  }
  P.castT = 0.3; if (isP) { skyLink('zap'); kiGroundBombs(aim, sk); }   // v82 기모아 기본공격도 대지 폭탄
  // ⚡ v84 졸트라크: 손 앞 3겹 룬 마법진에서 하늘색 빔이 즉시 뻗어 나가요 (탭도 확실히 보여요)
  if (B.vfx.handBeam) B.vfx.handBeam(from.clone(), aim.clone(), isP ? 0x35b6ff : 0xff2038, { radius: 0.2 + 0.26 * pw, dur: 0.42 + 0.3 * pw, maxLen: Math.max(18, dist), palm: 1.5 + 1.1 * pw, ring: 1.05 + 0.55 * pw, rings: 3, coreColor: 0xffffff, solid: true });
  if (B.vfx.cleanFx) B.vfx.cleanFx(from.clone(), isP ? 0x35b6ff : 0xff2038, 0, 0.55 + 0.35 * pw);
  B.vfx.castRing(P.pos.clone().setY(P.air + 0.08), isP ? 0x35b6ff : 0xff2038);
  if (pw >= 0.35) dmgText(P.pos.clone().add(V(0, 2.7 + P.air, 0)), pw >= 0.85 ? '⚡ 졸트라크 대폭발!' : '⚡ 졸트라크 폭발!', '#bfeaff', true);   // v86 조금만 모아도 폭발 예고
  Sfx.cast('thunder');
  if (isP) { buzz(HAPTIC.cast); el('mb-basic')?.classList.remove('tap'); void el('mb-basic')?.offsetWidth; el('mb-basic')?.classList.add('tap'); }
  const p = fly(who, sk, from, aim, (pos) => {
    // ⚡ v84 착탄: 하늘색 폭발 + 크레이터, 풀차징은 빛기둥·돔·충격파 대폭발
    const charged = pw >= 0.35;   // v86 톡(0.3)은 빔, 길게 기모으면 착탄 폭발
    B.vfx.explosion(pos, isP ? 0x35b6ff : 0xff2038, charged ? 1.5 + 2.3 * pw : 0.9 + 1.3 * pw);
    B.vfx.zap(pos, isP ? 0x9fe4ff : 0xff2038, 0.7 + pw);
    if (charged) {
      earthExplosion(pos, sk, 0.75 + 1.05 * pw);
      B.vfx.ring(pos.clone().setY(Math.max(0.12, pos.y)), 0x9fe4ff, 5.5 + 6 * pw, 0.8);
      B.vfx.ring(pos.clone().setY(Math.max(0.12, pos.y) + 1.2), 0xffffff, 3.8 + 4 * pw, 0.65);
      if (B.arena.crater) B.arena.crater(pos.x, pos.z, 2.8 + 3.2 * pw, 1.4 + 1.6 * pw);
      if (B.vfx.debris) B.vfx.debris(pos.clone().setY(Math.max(0.6, pos.y)), 0x9fe4ff, Math.round(10 + 18 * pw));
      shake(0.45 + 0.65 * pw); Sfx.boom && Sfx.boom(); if (isP) buzz(HAPTIC.heavy);
      dmgText(pos.clone().add(V(0, 2.8, 0)), pw >= 0.85 ? '💥 졸트라크 대폭발!' : '💥 졸트라크 폭발!', '#bfeaff', true);
    }
    B.arena.groundHit(pos.x, pos.z, 1.4 + pw * 2.6, 0.6 + pw);
    impact(pos, sk, 1, who, 0.65 + pw * 0.95);
    explosionWave(pos, charged ? 7 + 8 * pw : 4.5 + 5 * pw, charged ? 0.75 + 1.05 * pw : 0.45 + pw * 0.85);   // 💥 기모은 폭발 충격파에 캐릭터가 날아가요
  }, { style: 'zoltraak', noExtend: true, hitR: 1.35 + 0.45 * pw, speed: sk.speed * 1.5 });
  if (p) p.owner = who;
  if (isP && netOn()) netSend({ k: 'zap', p: +pw.toFixed(2), a: [+aim.x.toFixed(2), +aim.y.toFixed(2), +(-aim.z).toFixed(2)] });
  B.hudDirty = true;
}
/* 🐾 때리기 — 톡: 1→2→3타 연속 할퀴기 / 꾹: 차징 강타(맞은 상대를 멀리 날려버려요) */
function meleeAttack(mode = 'tap', power = 0.4) {
  const P = B.player;
  if (!B.ready || B.over || !P.alive) return false;
  if (isTired(P)) { toast('😮‍💨 숨이 차서 지금은 때릴 수 없어요', 800); return false; }
  if (B.meleeCd > 0.02) return false;
  const heavy = mode === 'charge';
  const stage = heavy ? 3 : ((B.meleeStage || 0) % 3) + 1;
  B.meleeStage = heavy ? 0 : stage;
  B.melee = { t: 0, dur: heavy ? 0.42 : 0.22, stage, heavy, power: clamp(power, 0.4, 1), done: false };
  B.meleeCd = heavy ? 0.8 : MELEE.cd;
  P.castT = heavy ? 0.4 : 0.18;
  Sfx.cast(heavy ? 'slam' : 'wave');
  buzz(heavy ? HAPTIC.charge : HAPTIC.tap);
  const b = el('mb-melee');
  if (b) { b.classList.remove('tap'); void b.offsetWidth; b.classList.add('tap'); }
  if (B.vfx) B.vfx.castRing(P.pos.clone(), heavy ? 0xffd27a : 0xffc0a0);
  return true;
}
function meleeHit(m) {
  const P = B.player;
  const dir = V(Math.sin(P.face), 0, Math.cos(P.face));
  const heavy = m.heavy;
  const reach = heavy ? MELEE.heavyRange : MELEE.range;
  // 할퀴기 궤적 — 초승달 슬래시 (강타는 두 줄)
  const n = heavy ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const d2 = dir.clone().applyAxisAngle(UP, (i ? 1 : -1) * 0.34 * (heavy ? 1 : 0.6));
    B.projectiles.push(B.vfx.slashWave(P.pos.clone().addScaledVector(dir, 0.3).setY(P.air), d2,
      { col: B.cls === 'warrior' ? 0xffd9a0 : B.cls === 'archer' ? 0xd8ffd8 : 0xd8ecff, glow: B.cls === 'warrior' ? 0xff6a1a : B.cls === 'archer' ? 0x57d977 : 0x57b6ff, size: m.stage===3?1.5:1, speed: heavy ? 30 : m.stage===2 ? 34 : 24, range: m.stage===2 ? reach + 5.5 : reach + 0.6 }, null));
  }
  const foe = B.enemy;
  const inArc = (u) => {
    const to = V(u.pos.x - P.pos.x, 0, u.pos.z - P.pos.z);
    const d = to.length();
    const cos = d > 0.01 ? to.clone().normalize().dot(dir) : 1;
    if (d > reach + 1.1 || cos < MELEE.arc || Math.abs((u.air || 0) - P.air) > 2.4) return false;
    return true;
  };
  if (foe.alive && inArc(foe)) {
    const dmg = heavy ? Math.round(MELEE.heavy * (0.9 + 0.3 * m.power)) : MELEE.dmg[m.stage - 1];
    // 강타는 콤보 보정을 빼고 '18~24' 범위를 그대로 지켜요
    damageUnit('enemy', heavy ? Math.round(dmg / (1 + comboBonus())) : dmg, 'player');
    knockUnit(foe, { dmg: heavy ? 52 : dmg * 1.6 }, heavy ? 1.35 : 0.5, P.pos.clone());
    B.vfx.burst(foe.pos.clone().add(V(0, 1.2 + foe.air, 0)), heavy ? 0xffd27a : 0xffc8a0, heavy ? 16 : 8, 0.7);
    shake(heavy ? 1 : 0.22);
    buzz(heavy ? HAPTIC.heavy : HAPTIC.hit);
    if (heavy) { B.hitstop = Math.max(B.hitstop, 0.035); impactFrame(0.9); dmgText(foe.pos.clone().add(V(0, 2.3, 0)), '💥 강타!', '#ffd27a', true); }
  }
  // 가까운 적 건물·엄폐물도 할퀴어요
  for (const b of [...aliveBuildings('enemy'), ...aliveCovers()]) {
    const d = Math.hypot(b.x - P.pos.x, b.z - P.pos.z);
    if (d - b.radius > reach || d < b.radius) continue;
    hitBuilding(b, heavy ? 18 : 6, b.pos.clone(), 'player', heavy ? 1.2 : 0.5, !!b.cover);
  }
  if (B.vfx) { B.vfx.burst(P.pos.clone().addScaledVector(dir, 1.6).setY(P.air + 1), B.cls === 'warrior' ? 0xff7a24 : B.cls === 'archer' ? 0x7fe08a : 0x7fd0ff, m.stage === 3 ? 18 : 10, 0.8); if (B.cls === 'warrior' && B.arena && B.arena.scorch) B.arena.scorch(P.pos.x + dir.x * 2, P.pos.z + dir.z * 2, 1 + m.stage * 0.35, 0.8); }
  if (m.stage === 3 && !heavy) { const c = P.pos.clone().addScaledVector(dir, 2.2); B.vfx.ring(c.clone().setY(0.1), 0xffd27a, 5.2, 0.55); B.vfx.explosion(c.clone().setY(0.5), 0xffb066, 0.8); groundBreak({ pos: c }, 0.9); dmgText(P.pos.clone().add(V(0,2.4,0)), B.cls === 'warrior' ? '🔥 불 3단 콤보!' : '3단 콤보!', '#ffd27a', true); }
  if (heavy) {
    const c = V(P.pos.x + dir.x * 1.7, 0.8, P.pos.z + dir.z * 1.7);
    B.arena.blast(c.x, c.y, c.z, 2.3, 0.75, null, 40);
    B.arena.groundHit(c.x, c.z, 1.3, 0.85);
  }
}
/* ⚡🦘 공중에서 전격 → 지면으로 내리꽂는 내려찍기 (강한 충격파·지형 파편·큰 넉백) */
function airSlam(who = 'player') {
  const u = unitOf(who);
  if (!u || !u.alive || !B.ready || B.over) return false;
  if (who === 'player' && isTired(u)) { toast('😮‍💨 숨이 차서 내려찍기를 못 해요', 800); return false; }
  const floor = roofUnder(u);
  if (u.air - floor < 0.8) return false;
  if (u.slam) return false;
  u.slam = { t: 0, air0: u.air, floor };
  u.flyMode = false; u.flyHold = false; u.hoverT = false; u.jumping = false; u.jv = 0; u.kvY = 0; u.landing = null;
  if (who === 'player') { P_KI(); buzz(HAPTIC.cast); toast('⚡🦘 내려찍기!', 800); }
  Sfx.cast('slam');
  return true;
}
function P_KI() { const P = B.player; if (P) spendKi(P, SLAM.ki); }
function slamImpact(u) {
  const isP = u === B.player;
  const who = isP ? 'player' : 'bot';
  const sk = { key: 'slamdown', kr: '내려찍기', kind: 'slamdown', dmg: SLAM.dmg, splash: SLAM.splash, bld: 1.1, col: 0xfff1c8, glow: 0xffb04a };
  const c = u.pos.clone();
  B.vfx.slam(c.clone().setY(c.y), SLAM.splash, sk);
  Sfx.crash(); shake(isP ? 1.05 : 0.85); buzz(HAPTIC.boom);
  B.arena.blast(c.x, 0.6, c.z, SLAM.splash * 1.15, 1.35, null, 170);
  B.arena.groundHit(c.x, c.z, SLAM.splash * 0.75, 1.15);
  addSmoke(c.x, c.z, SLAM.splash * 0.95, 4.2);        // 🌫️ 내려찍기 먼지 구름
  impact(c.clone().setY(0.8), sk, 1.15, who, 1.45, true);
}
/** 차징 중 손 앞뒤(깊이)로 사거리를 줄이고 늘려요 — 초점이 있으면 그 상대까지 정확히 */
function chargeAim(sk, tgt, depth) {
  const P = B.player;
  if (!tgt || sk.kind === 'whirl') return P.pos.clone().setY(1);
  const a = aimPoint(tgt, P.pos);
  const dir = a.clone().sub(P.pos).setY(0);
  const d = dir.length() || 1;
  dir.divideScalar(d);
  const max = (sk.kind === 'slam' ? sk.range : (sk.range || 60)) * (1 + DEPTH.range);
  // 🎯 초점(락온)·건물을 노릴 때는 그 자리까지 정확히 — 손 거리는 '닿을 수 있는 최대 사거리'만 정해요
  const locked = tgt.kind !== 'point';
  const dist = locked ? clamp(d, 2.5, max) : clamp(d * (1 + clamp(depth, -1, 1) * DEPTH.aim), 2.5, max);
  return P.pos.clone().addScaledVector(dir, dist).setY(tgt.kind === 'unit' ? 1.05 + tgt.u.air : a.y);
}
/** 🎯 초점 없이 손으로 겨눌 때의 거리 — 손이 가까우면 짧게, 멀어지면 길게 */
function manualDist(sk, depth) {
  const base = clamp(((sk && sk.range) || 26) * 0.5, 6, 22);
  const max = ((sk && sk.range) || 60) * (1 + DEPTH.range);
  return clamp(base * (1 + clamp(depth || 0, -1, 1) * DEPTH.aim), 3, Math.max(6, max));
}

/* ── 💨 대시: 짧게 미끄러지며 0.3초 무적 — 날아오는 탄을 피해요 ── */
function dash(who = 'player', dirOverride = null) {
  if (who === 'player' && B.chg) releaseCharge(B.chg.src, false);   // v63 대시해도 스킬은 끝까지 나가요 (취소 대신 발사)
  const u = who === 'player' ? B.player : B.enemy;
  if (!B.ready || B.over || !u.alive || u.dash) return false;
  if (u.dashCd > 0) { if (who === 'player') toast(`💨 대시 · ${u.dashCd.toFixed(1)}초 뒤에`, 600); return false; }
  let dx = 0, dz = 0;
  if (dirOverride) { dx = dirOverride.x; dz = dirOverride.z; }
  else {
    const mv = moveInput();
    const yaw = B.camYaw, fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
    if (mv.moving) { dx = fx * -mv.z + rx * mv.x; dz = fz * -mv.z + rz * mv.x; }
    else { dx = rx; dz = rz; }   // 입력이 없으면 옆으로 비켜요
  }
  const l = Math.hypot(dx, dz) || 1;
  const airborne = u.air > 0.6 || u.flyMode || u.flyHold;
  const dashSpd = (who === 'player' ? (airborne ? 36 : 31) : 17) * (who === 'player' ? speedMult() : 1);
  const dashVy = who === 'player' && airborne ? (B.upBtn ? 13 : B.downBtn ? -16 : 0) : 0;
  u.dash = { t: 0, dur: who === 'player' ? (B.skyClash ? 0.42 : airborne ? 0.85 : 0.68) : 0.36, vx: dx / l * dashSpd, vz: dz / l * dashSpd, vy: dashVy, from: u.pos.clone() };   // v55 오른쪽 대시 = 빠르게 날아가기, 끝 감속 유지
  if (who === 'player') { speedLinesFx(1.15, 520); B.fovKick = Math.max(B.fovKick || 0, airborne ? 0.85 : 0.65); }
  if (who === 'player' && netOn()) netSend({ k: 'd', x: +(dx / l).toFixed(3), z: +(-dz / l).toFixed(3) });
  u.inv = 0.5;
  u.dashCd = who === 'player' ? (B.skyClash ? 0.7 : 1.2) : 3.4;   // v75 적 대시 쿨 길게
  Sfx.cast('wave');
  if (who === 'player') { buzz(10); if (window.mangaSfx) mangaSfx('푸슝 !'); }
  return true;
}
/* 📳 햅틱 — navigator.vibrate를 안전하게 감싸요(없는 기기·막힌 브라우저에서도 조용히 넘어감)
   tap  버튼톡 / hit  적중 / heavy  강한 피격 / cast  스킬 발사 / charge  차징 완료 / block  결계 방어 / boom  파괴·폭발 */
const HAPTIC = { tap: 10, hit: [0,16,12,22], heavy: [0,32,16,42,16,30], cast: 12, charge: [0,10,22,10,22,14], block: [0,20,14,26], boom: [0,36,16,34,16,24], skill: 18 }; // v69 티키타카 햅틱
function buzz(pattern) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) { }
}

/* ── 콤보: 연속 적중이면 위력이 조금씩 올라가요(최대 +40%) ── */
function paintCombo() {
  const c = el('mb-combo'); if (!c) return;
  if (B.combo < 2) { c.classList.remove('on'); return; }
  c.innerHTML = `⚔️ ${B.combo} COMBO<small>위력 +${Math.round(comboBonus() * 100)}%</small>`;
  c.classList.remove('on'); void c.offsetWidth; c.classList.add('on');
}
const comboBonus = () => Math.min(0.4, Math.max(0, B.combo - 1) * 0.05);

/* ── 예측 조준: 상대가 움직이는 방향으로 '아주 조금만' 앞서 겨눠요(자동 보정 약화 — 직접 예측해야 잘 맞아요) ── */
function leadPoint(u, from, speed, acc) {
  const p = u.pos.clone(); p.y = unitAimY(u);
  const t = p.distanceTo(from) / Math.max(1, speed); // v74 고도 포함 거리
  p.addScaledVector(u.vel, t * acc * 0.55);
  const err = (1 - acc) * 1.6;
  p.x += (Math.random() - 0.5) * err; p.z += (Math.random() - 0.5) * err;
  // 오르내리는 중이면 그 높이 변화도 약하게 예측해요(공중전)
  p.y = (u === B.enemy && demonInfo()) ? demonInfo().chestY : 1.05 + clamp(u.air + (u.airV || 0) * t * acc * 0.5, 0, FLY.max);
  return p;
}

/* 🌫️ 연막 은신: 슬램·유성처럼 큰 폭발이 터진 자리에 먼지 구름이 3.5~4.5초 남아요.
   그 안에 있는 쪽은 상대의 초점에서 사라져요(내가 있으면 AI가 못 보고, 상대가 있으면 내 락온이 풀려요). */
function addSmoke(x, z, r = 4.6, dur = 4) {
  if (!B.vfx || !B.vfx.smoke) return null;
  const fx = B.vfx.smoke(x, z, r, dur);
  const s = { x, z, r, dur, t: 0, fx };
  B.smokes.push(s);
  return s;
}
function smokeAt(u) {
  if (!u || !u.alive) return null;
  for (const s of B.smokes) {
    if (s.t > s.dur) continue;
    if ((u.air || 0) > 4.2) continue;                       // 연기 위로 날면 보여요
    if (Math.hypot(u.pos.x - s.x, u.pos.z - s.z) < s.r) return s;
  }
  return null;
}
/* ⤴💥 넉백 — 맞은 위력(dmg)에 따라 뒤·위로 날아가고, 착지할 때 푹 떨어져요.
   약한 전격은 살짝 밀리는 정도, 화염·유성·강타는 크게 날아가요. 결계로 만 것은 부르지 않아요. */
function knockUnit(f, sk, power = 1, pos = null) {
  if (!f || !f.alive) return;
  if (f === B.enemy && demonInfo()) { shake(0.22); return; }   // v86 10배 마왕은 폭발에도 안 날아가고 버텨요
  const kp = clamp(((sk.dmg || 0) / 40) * clamp(power, 0, 1.6), 0, 1.4);
  // 🥊 피격 물리 단계: 약하면 움찔·한 걸음, 중간이면 미끄러짐, 세면 날아가 눕고 굴러 일어나요
  const tier = kp < 0.22 ? 0 : kp < 0.58 ? 1 : 2;
  const dir = pos ? V(f.pos.x - pos.x, 0, f.pos.z - pos.z) : V(Math.random() - 0.5, 0, Math.random() - 0.5);
  if (dir.lengthSq() < 0.0001) dir.set(Math.random() - 0.5, 0, Math.random() - 0.5);
  dir.normalize();
  const tang = V(-dir.z, 0, dir.x), side = pos ? Math.sign((f.pos.x-pos.x)*dir.z - (f.pos.z-pos.z)*dir.x) || (Math.random()<0.5?-1:1) : (Math.random()<0.5?-1:1);
  const launch = dir.clone().addScaledVector(tang, side * (0.1 + 0.22 * kp)).normalize();   // 공격 방향대로 사선
  const spd = tier === 0 ? 2.2 + 3 * kp : tier === 1 ? 5.5 + 7 * kp : (KNOCK.min + (KNOCK.max - KNOCK.min) * kp) * (1 + kp * 0.7);
  f.kv.addScaledVector(launch, spd);
  f.kvY = tier === 0 ? (f.kvY || 0) : tier === 1 ? Math.max(f.kvY || 0, 1.2 + 2.2 * kp) : Math.max(f.kvY || 0, Math.min(11, 3.2 + 8.5 * kp));
  f.phys = { tier, t: 0, dur: tier === 0 ? 0.32 : tier === 1 ? 0.75 : 1.5, dx: launch.x, dz: launch.z, down: 0, downDur: 0.95, kp };
  f.stun = Math.max(f.stun || 0, tier === 0 ? 0.28 : tier === 1 ? 0.55 + 0.4 * kp : 0.9 + 0.7 * kp);
  f.spinV = (f.spinV || 0) + (tier === 2 ? 7 + 13 * kp : 2.5 + 6 * kp) * side;
  if (f === B.player) { B.chg = null; buzz(kp > 0.55 ? HAPTIC.heavy : HAPTIC.hit);
    if (B.hero && B.hero.userData.motion) { const _m = B.hero.userData.motion; _m.hurtAt = performance.now() * 0.001; if (tier >= 1) { _m.emotion = 'surprise'; _m.emotionAt = _m.hurtAt; } } }
  else { f.chg = null; f.rest = Math.max(f.rest || 0, 0.5 + 0.7 * kp); buzz(kp > 0.55 ? [0, 22, 16, 30] : HAPTIC.hit); }
  f.jumping = false; f.jv = 0; if (tier === 2) { f.flyMode = false; f.flyHold = false; f.hoverT = 0; f.landing = null; }
  if (f === B.player) { shake(0.3 + 0.8 * kp); hitVignette(kp); }
  else { shake(0.1 + 0.28 * kp); }
  if (tier >= 1 && Sfx.calm !== 'quiet') B.vfx.burst(f.pos.clone().add(V(0, 0.15, 0)), 0xe8dcc4, tier === 2 ? 7 : 4, 0.45);
}
/* 💥 v84 폭발 충격파: 데미지와 별개로, 폭발 반경 안 캐릭터(내 캐릭터 포함)가
   바깥쪽+위로 날아가 땅에 처박혀요. 같은 폭발의 중복 호출은 합쳐서 한 번만 세게. */
function explosionWave(pos, radius = 6, power = 1) {
  if (!pos || !B.player) return;
  const now = performance.now();
  for (const u of [B.player, B.enemy]) {
    if (!u || !u.alive || u.capture) continue;
    if (u === B.enemy && (netOn() || demonInfo())) continue;   // 온라인 상대·10배 마왕은 충격파로 안 날아가요
    const dx = u.pos.x - pos.x, dz = u.pos.z - pos.z;
    const dy = (u.air + 0.9) - (pos.y || 0);
    const d = Math.hypot(dx, dz, dy * 0.7);
    if (d > radius) continue;
    const fall = 1 - d / radius;
    const strength = clamp(power, 0.1, 1.8) * (0.3 + 0.7 * fall);
    if (strength < 0.22) continue;
    if (u._blastT && now - u._blastT < 150 && Math.hypot(u._blastX - pos.x, u._blastZ - pos.z) < 3.5 && strength <= (u._blastS || 0) + 0.25) continue;
    u._blastT = now; u._blastX = pos.x; u._blastZ = pos.z; u._blastS = strength;
    let dir = V(dx, 0, dz);
    if (dir.lengthSq() < 0.04) dir = V(Math.sin(u.face || 0), 0, Math.cos(u.face || 0)).multiplyScalar(-1);
    dir.normalize();
    const spd = 6 + 17 * strength;
    u.kv.addScaledVector(dir, spd);
    if (u.kv.length() > 27) u.kv.setLength(27);
    u.kvY = Math.max(u.kvY || 0, 3.5 + 9.5 * strength);   // 위로 솟구쳐 날아가요
    const tier = strength >= 0.5 ? 2 : 1;
    u.phys = { tier, t: 0, dur: tier === 2 ? 1.5 : 0.8, dx: dir.x, dz: dir.z, down: 0, downDur: 0.95, kp: clamp(strength, 0, 1.2) };
    u.stun = Math.max(u.stun || 0, tier === 2 ? 0.85 : 0.45);
    u.spinV = (u.spinV || 0) + (tier === 2 ? 11 : 5) * (Math.random() < 0.5 ? -1 : 1);
    u.jumping = false; u.jv = 0; u.slam = null; u.landing = null;
    if (tier === 2) { u.flyMode = false; u.flyHold = false; u.hoverT = 0; }
    if (u.moveVel) { u.moveVel.x *= 0.25; u.moveVel.z *= 0.25; }
    if (u === B.player) { shake(0.35 + 0.65 * strength); buzz(HAPTIC.heavy); hitVignette(0.45 * strength);
      if (strength >= 0.55) dmgText(u.pos.clone().add(V(0, 2.6 + u.air, 0)), '💥 폭발에 날아감!', '#ffb066', true); }
    else if (strength >= 0.55) dmgText(u.pos.clone().add(V(0, 2.6 + u.air, 0)), '💥 날아감!', '#ffe28a', true);
    if (B.vfx && Sfx.calm !== 'quiet') B.vfx.burst(u.pos.clone().add(V(0, u.air + 0.4, 0)), 0xffb066, tier === 2 ? 10 : 5, 0.7);
  }
}
/* 🛡️ 막기 물리: 데미지 대신 공격이 사라질 때까지 계속 밀려나고 발이 땅을 긁어요 */
function blockPush(f, sk, pos = null, power = 1) { if (f === B.player) polishRecord('blocks', 1);
  if (!f || !f.alive) return;
  const kp = clamp(((sk && sk.dmg) || 24) / 46 * clamp(power, 0.4, 1.6), 0.18, 1.35);
  const dir = pos ? V(f.pos.x - pos.x, 0, f.pos.z - pos.z) : V(Math.sin(f.face || 0), 0, Math.cos(f.face || 0)).multiplyScalar(-1);
  if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
  dir.normalize();
  const dur = 0.42 + 0.75 * kp;   // 강한 공격일수록 오래·멀리 밀려요
  f.block = { t: 0, dur, vx: dir.x * (3.2 + 6.5 * kp), vz: dir.z * (3.2 + 6.5 * kp), kp, dx: dir.x, dz: dir.z };
  f.phys = { tier: 1, t: 0, dur, dx: dir.x, dz: dir.z, down: 0, downDur: 0, kp, block: true };
  if (f === B.player) buzz(HAPTIC.block);
  if (B.vfx.wardPulse && f === B.player) B.vfx.wardPulse(0x9fe4ff);
  if (Sfx.calm !== 'quiet') B.vfx.burst(f.pos.clone().add(V(0, 0.12, 0)), 0xd8cbb2, 5, 0.5);
}
/* 🌊 공격자 반동: 강한 스킬을 쏘면 파동에 밀리고 옷·모자·망토가 날려요 (약하면 없음) */
function recoilUnit(u, dir, strength) {
  if (!u || !u.alive || strength < 0.52) return;
  const k = clamp((strength - 0.52) / 0.9, 0, 1);
  u.kv.addScaledVector(dir, -(2.4 + 5.2 * k));
  u.recoilT = 0.55 + 0.35 * k; u.recoilK = k;
  u.phys = u.phys && u.phys.t < u.phys.dur ? u.phys : { tier: 1, t: 0, dur: 0.55, dx: -dir.x, dz: -dir.z, down: 0, downDur: 0, kp: k, recoil: true };
  if (Sfx.calm !== 'quiet') {
    B.vfx.ring(u.pos.clone().setY(0.09 + (u.air || 0)), 0xe8dcc4, 2.2 + 2.4 * k, 0.45);
    B.vfx.burst(u.pos.clone().add(V(0, 0.14, 0)), 0xe8dcc4, Math.round(4 + 6 * k), 0.55);
  }
  if (u === B.player) shake(0.18 + 0.3 * k);
}
function recoilToTarget(strength) { const t = currentTarget(); const d = t && t.pos ? t.pos.clone().sub(B.player.pos).setY(0) : V(Math.sin(B.player.face || 0), 0, Math.cos(B.player.face || 0)); if (d.lengthSq() < 0.01) d.set(0, 0, 1); recoilUnit(B.player, d.normalize(), strength); }
/* 피격·막기 상태 진행: 미끄러짐 먼지, 착지 후 눕기→굴러 일어나기 */
function groundBreak(u, power = 1) {
  if (!u || !B.arena) return;
  const p = clamp(power, 0.4, 1.8), quiet = Sfx.calm === 'quiet';
  if (B.arena.groundHit) B.arena.groundHit(u.pos.x, u.pos.z, 1.5 + p * 1.5, p);
  if (B.arena.debrisBurst) B.arena.debrisBurst(u.pos.x, u.pos.z, Math.round((quiet ? 5 : 12) * p), 1.4 + p);
  if (B.vfx) { B.vfx.burst(u.pos.clone().add(V(0, 0.18, 0)), 0xd8c8a8, Math.round((quiet ? 7 : 18) * p), 0.9 * p); B.vfx.ring(u.pos.clone().setY(0.09), 0xcbb894, 3 + 2.4 * p, 0.5); if (B.vfx.explosion && p > 1.05 && !quiet) B.vfx.explosion(u.pos.clone().setY(0.25), 0xffb066, 0.55 * p); }
  if (u === B.player) shake(0.35 * p);
}
function stepPhys(u, dt) {
  if (u.block) {
    const bl = u.block; bl.t += dt;
    const fade = Math.max(0, 1 - bl.t / bl.dur);
    u.pos.x += bl.vx * fade * dt; u.pos.z += bl.vz * fade * dt;
    if (u.air <= roofUnder(u) + 0.05 && Math.random() < dt * (Sfx.calm === 'quiet' ? 7 : 18))
      B.vfx.burst(u.pos.clone().add(V(-bl.dx * 0.4, 0.1, -bl.dz * 0.4)), 0xd8cbb2, 2, 0.4);   // 발 긁는 먼지
    if (bl.t >= bl.dur) { if (bl.kp > 0.75 && B.arena && B.arena.groundHit) B.arena.groundHit(u.pos.x, u.pos.z, 0.9, 0.5); u.block = null; }
  }
  const ph = u.phys; if (!ph) return;
  ph.t += dt;
  if (ph.tier >= 1 && !ph.down && u.air <= roofUnder(u) + 0.05 && Math.abs(u.kvY || 0) < 0.01 && u.kv.lengthSq() > 4 && Math.random() < dt * (Sfx.calm === 'quiet' ? 6 : 16))
    B.vfx.burst(u.pos.clone().add(V(-ph.dx * 0.45, 0.1, -ph.dz * 0.45)), 0xe0d2b4, 2, 0.42);   // 미끄러지는 발자국 먼지
  if (ph.tier === 2 && !ph.down && ph.t > 0.25 && u.air <= roofUnder(u) + 0.03 && Math.abs(u.kvY || 0) < 0.01) {
    ph.down = 0.0001; ph.t = 0; u.stun = Math.max(u.stun || 0, 0.85); u.land = 1; groundBreak(u, 0.8 + (ph.kp || 0.6));
    if (Sfx.calm !== 'quiet') { B.vfx.burst(u.pos.clone().add(V(0, 0.16, 0)), 0xe8dcc4, 9, 0.7); B.vfx.ring(u.pos.clone().setY(0.09), 0xd8cbb2, 2.6, 0.4); }
    if (u === B.player) { shake(0.55); buzz(HAPTIC.heavy); if (window.mangaSfx) mangaSfx('쿠당 !', true); }
  }
  if (ph.down) { ph.down += dt; if (ph.down >= ph.downDur) { u.phys = null;
    if (u === B.player && B.hero && B.hero.userData.motion) B.hero.userData.motion.getupAt = performance.now() * 0.001; } }   // 굴러 일어나기 홉
  else if (ph.t >= ph.dur && !u.block) u.phys = null;
}
/* 카툰 자세: 움찔 젖힘 → 미끄러짐 기울기 → 누웠다 굴러 일어나기 */
function physPose(u, root) {
  const ph = u.phys; if (!ph || !root) return;
  const rel = Math.atan2(ph.dx, ph.dz) - (u.face || 0);
  const back = -Math.cos(rel), sideK = Math.sin(rel);
  if (ph.down) {
    const k = clamp(ph.down / ph.downDur, 0, 1);
    const lie = Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.5) * (k > 0.62 ? Math.max(0, 1 - (k - 0.62) / 0.38) : 1);
    root.rotation.x += back * 1.32 * lie;
    root.rotation.z += sideK * 1.1 * lie + Math.sin(k * Math.PI * 2) * 0.35 * lie;   // 굴러서 일어나요
    root.position.y += 0.12 * lie;
    return;
  }
  const k = Math.sin(clamp(ph.t / Math.max(0.01, ph.dur), 0, 1) * Math.PI);
  const lean = (ph.tier === 0 ? 0.22 : ph.block ? 0.5 : ph.recoil ? 0.42 : 0.55) * k;
  root.rotation.x += back * lean;
  root.rotation.z += sideK * lean * 0.8;
}
/** 💥 맞은 순간 화면 가장자리 섬광·비네트 */
function hitVignette(kp = 0.6) {
  const v = el('mb-hitv'); if (!v) return;
  v.style.opacity = String(clamp(0.3 + 0.5 * kp, 0, 0.85));
  clearTimeout(hitVignette._t);
  hitVignette._t = setTimeout(() => { v.style.opacity = '0'; }, 130);
}
/** 🛡 결계 방어 — 피해 0, 불꽃만 튕겨 나가요 */
function wardSpark(pos, f, sk) {
  blockPush(f, sk, pos, 1);
  const isP = f === B.player;
  B.vfx.wardDeflect(pos.clone(), V(0, 0.4, 0).normalize(), isP ? 0xbfeaff : 0xffb0b0);
  B.vfx.burst(pos.clone(), 0xbfeaff, 6, 0.5);
  dmgText(f.pos.clone().add(V(0, 2.0, 0)), '🛡 튕겨냄!', '#bfeaff', isP);
  Sfx.ward(true);
  if (isP) buzz(HAPTIC.block);
  B.deflects = (B.deflects || 0) + 1;
  if (isP && B.skyClash) { B.skyLinkState = { key: 'barrier', until: performance.now() + 2500, n: 0 }; toast('🛡️ 막기 성공! 지금 스킬로 연계 반격!', 1300); }
}

/* ── 날아가는 탄: 지나가는 길에 상대에 닿으면 터지고, 결계에 닿으면 튕겨 나가요 ── */
function fly(who, sk, from, to, onHit, o = {}) {
  const f = foeOf(who);
  const dir = to.clone().sub(from);
  const len = dir.length() || 1;
  dir.divideScalar(len);
  // 목표를 지나쳐 계속 날아가요(상대가 비키면 뒤로 빗나가요)
  const end = o.noExtend ? to.clone() : from.clone().addScaledVector(dir, Math.min(len + 5, sk.range || 60));
  if (!o.noExtend) end.y = Math.max(0.3, end.y); // v74 끝까지 상대 높이 유지(땅으로 안 떨어짐)   // 공중 조준은 그 높이 그대로 지나가요
  const p = B.vfx.projectile(sk, from, end, (pos) => {
    if (p.deflected) { safe('deflect', () => deflect(p, who, sk, pos, onHit, o)); return; }
    onHit(pos);
  }, {
    style: o.style, speed: o.speed,
    onStep: (pos, d, dt, prev) => {
      if (!o.noCover && coverAt(pos, who, prev)) return false;   // 엄폐물에 막혀요
      if (!f.alive) return true;
      const hd = Math.hypot(pos.x - f.pos.x, pos.z - f.pos.z);
      const _dm = f === B.enemy ? demonInfo() : null;
      const dy = _dm ? (pos.y >= -2 && pos.y <= _dm.height ? 0 : 99) : Math.abs(pos.y - (f.air + 1.0));   // v86 거대 몸통 어디든 맞으면 닿아요
      const warded = f === B.player ? (B.wardOn || barrierActive()) : f.ward > 0;
      if (!o.noWard && warded && hd < 1.7 && dy < 1.9) { p.deflected = true; return false; }
      if (f === B.player && !p.nearMiss && hd > 1.1 && hd < 3.4 && dy < 2.2) { p.nearMiss = true; B.fovKick = Math.max(B.fovKick || 0, 0.55); speedLinesFx(0.8, 300); dmgText(f.pos.clone().add(V(0, 2.3, 0)), '아슬아슬!', '#ff8a8a', true); }   // v62 근접 회피 긴박감(캡 안)
      if (hd < Math.max(o.hitR || 0.95, _dm ? _dm.radius : 0) && dy < (f.air > 1 ? 1.8 : 1.5)) {
        if (f.inv > 0) {
          if (!p.missed) { p.missed = true; dmgText(f.pos.clone().add(V(0, 2.1, 0)), '회피!', '#dff6ff', true); }
          return true;
        }
        return false;
      }
      return true;
    },
  });
  p.owner = who; p.sk = sk;
  B.projectiles.push(p);
  return p;
}
function deflect(p, who, sk, pos, onHit, o) {
  const holder = foeOf(who);
  const caster = unitOf(who);
  const out = pos.clone().sub(holder.pos.clone().setY(holder.air + 1)).normalize();
  const isP = holder === B.player;
  // ⚡🛡️ 저스트 패링: 결계를 켜고 0.42초 안에 맞으면 완전 방어 + 강한 반사
  const parry = isP && B.wardAt > 0 && (performance.now() - B.wardAt) <= PARRY_MS;
  B.vfx.wardDeflect(pos, out, isP ? (parry ? 0xfff3b0 : 0xbfeaff) : 0xffb0b0);
  if (parry) Sfx.parry(); else Sfx.ward(true);
  B.deflects = (B.deflects || 0) + 1;
  if (parry) {
    B.parries++; polishRecord('parries', 1); B.wardAt = 0; B.hitstop = Math.max(B.hitstop, 0.03); impactFrame(0.85); if (B.vfx.hexShatter) B.vfx.hexShatter(pos.clone(), 0xfff3b0, 12);
    B.vfx.explosion(pos.clone(), 0xbfeaff, 1.15);
    B.vfx.ring(pos.clone(), 0xdff6ff, 2.8, 0.42);
    shake(0.9); buzz(HAPTIC.heavy); hitVignette(0.25);
    dmgText(pos.clone().add(V(0, 1.2, 0)), '✨ 저스트 패링!', '#fff3b0', true);
    toast('✨ 저스트 패링! 완전 방어 + 상대에게 되돌려 보냈어요', 1500);
  } else {
    dmgText(pos.clone().add(V(0, 0.6, 0)), isP ? '🛡 튕겨냄!' : '튕겨냄', isP ? '#bfeaff' : '#ffc0c0', isP);
    if (isP) buzz(HAPTIC.block);
  }
  if (!parry) blockPush(holder, sk, caster.pos, 1);   // 막으면 공격이 사라질 때까지 밀려나요 (패링은 버텨요)
  const back = { ...sk, dmg: Math.round(sk.dmg * (parry ? 1.3 : 0.55)) };
  if (parry) back.dmg = Math.max(8, back.dmg);   // ✨ 패링 반사는 확실히 아프게
  if (back.dmg < 4) return;
  const opp = who === 'player' ? 'bot' : 'player';
  const target = caster.alive ? caster.pos.clone().add(V(0, 1.05 + caster.air, 0)) : pos.clone().addScaledVector(out, 12);
  later(0.05, () => {
    B.lastReflect = { parry, dmg: back.dmg, t: Date.now() };
    const pp = fly(opp, back, pos.clone().addScaledVector(out, 0.5), target, (hp) => {
      explodeFor(back, hp, opp === 'player');
      impact(hp, back, 1, opp, 0.6);
    }, { style: o.style, speed: (sk.speed || 30) * (parry ? 1.9 : 1.2), hitR: parry ? 1.4 : 1.1 });
    B.lastReflect.made = !!pp;
  });
}
function explodeFor(sk, pos, isP, power = 1) {
  explosionWave(pos, (sk.splash || 3) + 3.2, 0.55 * power + 0.25);   // v84 폭발에 날아가기
  if (sk.vis === 'fire') B.vfx.fireBurst(pos, (sk.splash > 3 ? 1.2 : 0.95) * power);
  else if (sk.vis === 'frost') B.vfx.frostBurst(pos, sk.splash * (0.9 + 0.5 * clamp(sk.charge || 0, 0, 1)));
  else B.vfx.explosion(pos, isP ? sk.glow : 0xff8f8f, (sk.splash > 3 ? 1.2 : 0.95) * power);
}

/* ✋ 손 출발점: 스킬이 몸 중심이 아니라 내 손(공중이면 손바닥 아래)에서 나가는 게 보이게 */
function handOrigin(u, dir, down = false) {
  const side = V(-dir.z, 0, dir.x);
  const p = u.pos.clone().add(V(0, (down ? 0.82 : 1.28) + u.air, 0)).addScaledVector(dir, 0.72).addScaledVector(side, 0.42);
  return p;
}
function behindOrigin(u, dir) { return u.pos.clone().addScaledVector(dir, -4.6).add(V(0, 2.3 + u.air, 0)); }
function dirTo(u, target) { const d = target.clone().sub(u.pos.clone().setY(u.air)); d.y = 0; return d.lengthSq() > 0.001 ? d.normalize() : V(0, 0, -1); }
/* 🎯 v75 중앙 시선 조준: 자동 방향으로 나가되, 상대를 화면 중앙(십자선)에 넣어야 명중률이 올라가요. 상대도 동일. */
function aimQuality(who) {
  const u = unitOf(who), f = foeOf(who);
  if (!u || !f || !f.alive) return 0.5;
  const dx = f.pos.x - u.pos.x, dz = f.pos.z - u.pos.z;
  const dist = Math.hypot(dx, dz) || 1;
  const toYaw = Math.atan2(dx, dz);
  let ang;
  if (who === 'player' && B.camera && B.renderer) {   // v77 전 모드 스나이프 십자선 명중률
    // 🎯 v76 스나이프: 십자선이 상대 몸(화면 좌표)에 가까울수록 명중률 최대, 닿으면 빨간 잠금
    const sp = project(f.pos.clone().add(V(0, 1.05 + (f.air || 0), 0)));
    if (sp.z > 1) return 0.08;
    const w = B.renderer.domElement.clientWidth || window.innerWidth, h = B.renderer.domElement.clientHeight || window.innerHeight;
    const rx = w * (0.5 + B.aimRet.x * 0.5), ry = h * (0.5 + B.aimRet.y * 0.5);
    const dPx = Math.hypot(sp.x - rx, sp.y - ry) / Math.max(240, Math.min(w, h));
    return clamp(1 - dPx / 0.42, 0.08, 1);
  } else if (who === 'player') {
    let dy = toYaw - B.camYaw; while (dy > Math.PI) dy -= TAU; while (dy < -Math.PI) dy += TAU;
    const elev = Math.atan2((f.air || 0) - (u.air || 0), dist);
    ang = Math.hypot(dy, elev + (B.pitchS || 0) * 0.55);
  } else {
    let dy = toYaw - (u.face || 0); while (dy > Math.PI) dy -= TAU; while (dy < -Math.PI) dy += TAU;
    ang = Math.abs(dy) + clamp((f.speedNow || 0) / 60, 0, 0.35) + (f.dash ? 0.3 : 0);
  }
  return clamp(1 - ang / 0.6, 0.08, 1);
}
function earthExplosion(pos, sk, power = 1) {
  // 🌍 v75 차징 공격 대지 폭발: 착탄 아래 땅이 갈라지고 파편·충격 링·그을음이 확 보여요
  const g = V(pos.x, 0.15, pos.z), pw = clamp(power, 0.5, 1.8);
  if (B.arena) { B.arena.groundHit(pos.x, pos.z, 2.2 + 2.4 * pw, 0.9 + 0.6 * pw); B.arena.blast(pos.x, 0.5, pos.z, 3 + 3 * pw, 0.9 * pw, null, B.lite ? 24 : 60, true); if (B.arena.debrisBurst) B.arena.debrisBurst(pos.x, pos.z, Math.round(14 * pw), 2 + pw); }
  if (B.vfx) { B.vfx.explosion(g.clone().setY(0.6), sk && sk.key === 'frost' ? 0x9fe4ff : 0xff4a1a, 1.1 * pw); B.vfx.ring(g, 0xff6a1a, 5 + 4 * pw, 0.7); B.vfx.debris(g.clone().setY(0.8), 0x8a6a4a, Math.round(12 * pw)); }
  shake(0.4 * pw); explosionWave(pos, 5 + 4.5 * pw, pw);   // v84 대지 폭발 충격파
}
function kiGroundBombs(aim, sk) {
  // 💣 v82 기모아 공격: 모은 기 20 이상(또는 풀기)이면 조준 주변 땅에서 폭탄이 연달아 터져요
  const g = B.gatheredKi || 0, full = B.player && B.player.ki >= 99;
  if (g < 20 && !full) return false;
  const pw = clamp(0.55 + g / 90, 0.7, 1.6), n = B.lite ? 5 : 8;
  B.gatheredKi = 0;
  dmgText(aim.clone().add(V(0, 2.6, 0)), '💣 기모아 대지 폭탄!', '#ffb066', true);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + Math.random() * 0.5, r = 2.2 + (i % 3) * 2.1;
    const p = V(aim.x + Math.cos(a) * r, 0.2, aim.z + Math.sin(a) * r);
    if (B.vfx) B.vfx.ring(p.clone().setY(0.12), 0xff6a1a, 1.6, 0.5);   // 터지기 전 예고 링
    later(0.12 + i * 0.09, () => { earthExplosion(p, sk || { key: 'fire', splash: 3, dmg: 26, bld: 0.7 }, pw); if (sk) blastAt(p.clone().setY(0.4), { ...sk, splash: 3.2, dmg: Math.round((sk.dmg || 26) * 0.45) }, pw * 0.8, true); Sfx.boom && Sfx.boom(); });
  }
  buzz(HAPTIC.heavy); shake(0.5 * pw);
  return true;
}
function castSkill(who, sk, power, tgt, o = {}) {
  // ⏱️ v83 스킬 예고 0.3초: 시전 자세·마법진이 먼저 뜨고 0.3초 뒤 발동 — 상대가 눈치채고 피할 수 있어요 (조준은 발동 순간 다시 계산)
  if (!o.now) {
    const _u = unitOf(who);
    if (!_u || _u.stun > 0 || !_u.alive) return;
    _u.castT = Math.max(_u.castT || 0, 0.42);
    const _isP = who === 'player';
    if (B.vfx) { const _pp = _u.pos.clone().setY(_u.air + 0.08); B.vfx.ring(_pp, _isP ? (sk.glow || 0xff8a2a) : 0xff2038, 2.4, 0.34); B.vfx.ring(_pp.clone().setY(_u.air + 0.6), _isP ? (sk.col || 0xff8a2a) : 0xb80f2e, 1.5, 0.3); }
    if (!_isP) dmgText(_u.pos.clone().add(V(0, 2.6 + _u.air, 0)), `⚠️ ${sk.kr || '스킬'} 준비!`, '#ff8a8a', true);
    else dmgText(_u.pos.clone().add(V(0, 2.6 + _u.air, 0)), `⏱️ ${sk.kr || '스킬'}…`, '#ffe2b0', true);
    later(0.3, () => { if (B.open && !B.over && _u.alive) castSkill(who, sk, power, tgt, { ...o, now: 1 }); });
    return;
  }
  if (who === 'player') counterIncoming(); // 슬로우 중 스킬 = 날아오는 공격 파괴
  // 🎬 v63 영상 분석: 공격 순간 1초 안 되는 슬로우로 필살기처럼 — 강한 스킬만, 2.5초에 한 번, 세상만 느리고 나는 덜 느려요
  if (who === 'player' && !B.skyClash && ((sk.dmg || 0) >= 55 || (o.charge || 0) >= 0.66) && performance.now() > (B.castSlowCd || 0)) {
    B.castSlowUntil = performance.now() + 450; B.castSlowCd = performance.now() + 2500;
  }
  const u = unitOf(who);
  if (u.stun > 0) return;   // 🥴 경직 중에는 스킬 못 써요 (플레이어/AI/온라인 공통)
  const isP = who === 'player';
  u.castT = 0.35;
  const from0 = u.pos.clone().add(V(0, 1.15 + u.air, 0));
  let aim = o.aim ? o.aim.clone() : aimPoint(tgt, u.pos);
  // 🎯 초점(락온)이 있으면 조준이 정렬돼 정확도가 확실히 올라가요 / 없으면 수동 조준(산포 있음)
  const manual = tgt.kind === 'point';
  const aq = aimQuality(who);   // v75 중앙 조준 품질
  if (!o.aim && tgt.kind === 'unit' && (sk.kind === 'projectile' || sk.kind === 'volley' || sk.kind === 'blackhole')) aim = leadPoint(tgt.u, from0, sk.speed || 30, isP ? 0.2 + 0.8 * aq : 0.08 + 0.42 * aq);
  if (!o.aim && tgt.kind === 'unit' && !o.precise) { const _sc = (1 - aq) * clamp(from0.distanceTo(aim) * 0.055, 0, 4.2); aim.x += (Math.random() - 0.5) * 2 * _sc; aim.z += (Math.random() - 0.5) * 2 * _sc; }   // v75 중앙에서 벗어나면 산포
  if (manual) {
    if (!o.precise) { aim.x += (Math.random() - 0.5) * 0.55; aim.z += (Math.random() - 0.5) * 0.55; }   // 초점 없음 = 아주 약한 산포(내 앞으로만)
  }
  // 👀 AI가 방금 나를 찾았거나 집에서 나온 직후엔 조준이 흔들려요
  if (!isP && !o.aim) {
    const err = B.enemy.aimErr || 0;
    if (err > 0) { aim.x += (Math.random() - 0.5) * 4.4 * err; aim.z += (Math.random() - 0.5) * 4.4 * err; }
  }
  const dir = aim.clone().sub(from0).setY(0).normalize();
  recoilUnit(u, dir, ((sk.dmg || 0) / 62) * clamp(power, 0, 1.2) + (isChargeKey(sk.key) ? clamp(o.charge || 0, 0, 1) * 0.55 : 0));
  if (!Number.isFinite(dir.x)) dir.set(0, 0, isP ? -1 : 1);
  const from = handOrigin(u, dir, u.air > 1.2);   // ✋ 손에서 출발 (하늘에선 손바닥 아래)
  const mul = (0.62 + 0.5 * clamp(power, 0, 1)) * (isP || netOn() ? 1 : B.dc.dmg * (B.stageDmg || 1));
  const chScale = isChargeKey(sk.key) ? chargeScale(o.charge || 0) : null;
  if (isP && netOn()) netCast(sk, power, aim, tgt, chScale ? chScale.level : 0);
  if (isP && B.weave) B.weave.burst(sk.key);   // 🧶 놓으면 귀여운 손이 밀어내듯 발사
  const tint = isP ? sk.col : 0xff2038;
  B.vfx.castRing(u.pos.clone().setY(u.air), isP ? sk.col : 0xff2038);
  if (B.vfx.cleanFx) { B.vfx.cleanFx(u.pos.clone().setY(u.air), isP ? sk.glow : 0xb80f2e, 0, clamp(0.9 + (sk.dmg || 20) / 70, 1, 1.7)); B.vfx.cleanFx(aim.clone().setY(Math.max(0, (tgt.u ? tgt.u.air : 0))), isP ? 0xff8f8f : 0x7fd0ff, 1, clamp(0.8 + (sk.splash || 2) / 4, 0.9, 1.6)); } // 내 주변+상대 주변 마법진
  if (B.vfx.handBeam && ['projectile','volley','pierce','wave','bolt','meteor','rain'].includes(sk.kind)) B.vfx.handBeam(from, aim, tint, { radius: sk.kind === 'pierce' ? 0.26 : 0.2, dur: 0.75, maxLen: from.distanceTo(aim) + 6, solid: true }); // v74 궤적이 상대까지 닿음
  if (isP) kiGroundBombs(aim, sk);   // v82 기모아 공격 대지 폭탄
  if (isP) { B.vfx.ring(aim.clone().setY(Math.max(0.1, aim.y - 1)), 0xff6a1a, 1.7, 0.55); dmgText(from.clone().add(V(0, 1.5, 0)), `▶ ${sk.kr} 발사!`, '#ffb066', true); } // v74 발사 표시   // ✋ 손→상대 빔 트레일
  if (!isP && B.vfx.focusLines) B.vfx.focusLines(u.pos.clone().add(V(0, 1.4 + u.air, 0)), 0xff3b4e, 3.6, 0.4);   // 적 시전도 화려하게, 붉은색 구분
  if (isP) B.fovKick = Math.max(B.fovKick || 0, clamp((sk.dmg || 20) / 90, 0.15, 0.8));   // 🎥 시전 FOV 킥
  Sfx.cast(sk.key);
  if (window.mangaSfx) { const _mw={fire:'화르륵!',frost:'쩌저적!',meteor:'슈우웅!',blackhole:'우우웅…',voidgrip:'콰직!',kon:'크르릉!',sinkhole:'쿠구구…',bigslash:'슉! 서걱!',aptdrop:'쿠구구구!',tidal:'콰아아!',runebeam:'콰아아앙!',firewave:'화아아악!',terra:'쩌어억!',barrier:'우웅!'}[sk.key]; if(_mw) mangaSfx(_mw); }
  if (!isP && !netOn() && (sk.dmg||0)>=55 && window.mangaLine) mangaLine(foeName()+': “받아라!”');
  const follow = () => aim.clone();   // 시전한 순간의 자리(경고 원이 보이니 피할 수 있어요)
  // 🥊 주먹을 뻗은 깊이만큼 사거리·탄속·크기가 커져요 (입체감 · 공간감)
  const dpt = clamp(o.depth || 0, -1, 1);
  const reach = 1 + dpt * DEPTH.range;
  const precise = isP && !manual;   // 🎯 초점을 잡았을 때만 정밀·정렬 보정
  const skV = {
    ...sk,
    col: isP ? sk.col : 0xff2038, glow: isP ? sk.glow : 0xb80f2e,   // v62 적 공격=진홍 계열+예고, 내 공격과 색 구분
    charge: chScale ? chScale.level : 0,
    dmg: sk.dmg * (chScale ? chScale.dmg : 1),
    splash: sk.splash * (chScale ? chScale.splash : 1),
    bld: (sk.bld || 1) * (chScale ? chScale.bld : 1),
    slow: sk.slow ? sk.slow * (1 + (chScale ? chScale.level : 0) * 0.7) : sk.slow,
    size: sk.size * (0.8 + 0.4 * clamp(power, 0, 1)) * (chScale ? chScale.size : 1) * (1 + dpt * DEPTH.size) * (precise ? 1.08 : 1),
    range: (sk.range || 60) * reach,
    speed: (sk.speed || 30) * (chScale ? chScale.speed : 1) * (1 + dpt * DEPTH.speed) * (precise ? 1.08 : 1),
  };
  if (chScale && chScale.stage >= 2) dmgText(u.pos.clone().add(V(0, 2.6, 0)), chScale.stage >= 3 ? (sk.key === 'fire' ? '🔥 풀차징!' : '❄️ 풀차징!') : '차징 2단!', sk.key === 'fire' ? '#ffb066' : '#bfeaff', true);
  if (isP) B.depthInfo = { depth: +dpt.toFixed(2), reach: +reach.toFixed(2), range: Math.round(skV.range) };

  switch (sk.kind) {
    case 'projectile': {
      fly(who, skV, from, aim, (pos) => {
        if (chScale && chScale.level >= 0.3) earthExplosion(pos, skV, 0.7 + chScale.level);   // v75 차징 대지 폭발
        explodeFor(skV, pos, isP, (0.8 + 0.4 * power) * (chScale ? 0.8 + 0.7 * chScale.level : 1));
        Sfx.boom();
        impact(pos, skV, mul, who, chScale ? 0.7 + 0.6 * chScale.level : 1);
      }, { noExtend: tgt.kind === 'building', speed: skV.speed, hitR: 0.95 + (chScale ? chScale.level * 0.9 : 0) });
      break;
    }
    case 'bolt':
      B.vfx.ring(aim.clone().setY(Math.max(0.1, aim.y - 1)), sk.glow, sk.splash, 0.5);
      later(0.5, () => {
        const p = follow(); // v74 번개는 상대 높이에서
        B.vfx.bolt(p, isP ? sk.col : 0xff2038);
        Sfx.boom();
        impact(p, sk, mul, who, 1, true);
      });
      break;
    case 'meteor':
      const _mp = B.vfx.meteor(sk, aim.clone(), (p) => {
        B.vfx.explosion(p, sk.glow, 1.6);
        B.vfx.debris(p, 0xb8a892, 18);
        Sfx.crash();
        impact(p, sk, mul, who, 1, true);
        if (p.y < 3) B.arena.blast(p.x, 0.5, p.z, sk.splash, 0.9, null, 60, true);
        addSmoke(p.x, p.z, sk.splash * 0.95, 4.4);        // 🌫️ 유성 먼지 구름
      }); _mp.owner = who; _mp.sk = sk; B.projectiles.push(_mp);   // v75 운석도 상쇄 대상
      break;
    case 'volley':
      for (let i = 0; i < (sk.shots || 3); i++) {
        later(i * 0.11, () => {
          const f = handOrigin(u, dir, u.air > 1.2);   // v63 상대가 대시로 피해도 연사는 끝까지 나가요
          const a = follow().add(V((i - 1) * 0.35, 0, 0));
          fly(who, sk, f, a, (pos) => {
            B.vfx.burst(pos, isP ? sk.glow : 0xff9f9f, 6, 0.6);
            impact(pos, sk, mul, who, 0.6);
          }, { style: 'arrow', noExtend: tgt.kind === 'building', hitR: 0.8 });
          if (i) Sfx.cast('volley');
        });
      }
      break;
    case 'rain': {
      const c = follow(); // v74 화살비 상대 높이
      B.vfx.arrowRain(c, sk.splash, isP ? sk.glow : 0xffb0b0, 1.2);
      for (let i = 0; i < (sk.ticks || 6); i++) later(0.35 + i * 0.17, () => impact(c.clone(), sk, mul, who, 0.45, true));
      break;
    }
    case 'pierce': {
      const d3 = aim.clone().sub(from); d3.y = clamp(d3.y, -d3.length() * 0.5, d3.length() * 0.5); d3.normalize();
      const end = from.clone().addScaledVector(d3, skV.range);
      end.y = Math.max(0.6, end.y);
      const hit = new Set();
      const p = B.vfx.projectile(sk, from, end, (pos) => { B.vfx.explosion(pos, sk.glow, 0.8); }, {
        style: 'pierce',
        onStep: (pos, d) => lineHit(who, sk, mul, pos, d, 1.4, hit),
      });
      p.owner = who; p.sk = sk; B.projectiles.push(p);   // v75 관통도 상쇄 대상
      break;
    }
    case 'wave': {
      const hit = new Set();
      const dir3 = aim.clone().sub(from).normalize(); const _wv = B.vfx.slashWave(from.clone(), dir3, { ...sk, col: isP ? sk.col : 0xff2038 }, (pos, dt) => {
        lineHit(who, sk, mul, pos, dir3, 2.4, hit);
        return true;
      }); _wv.owner = who; _wv.sk = sk; B.projectiles.push(_wv);   // v75 검기도 상쇄 대상
      break;
    }
    case 'whirl': {
      const c = u.pos.clone();
      B.vfx.whirl(c, sk.splash, { ...sk, glow: isP ? sk.glow : 0xb80f2e });
      B.arena.pull(c.x, 1.2, c.z, sk.splash * 1.3, 0.6, 0.25);
      later(0.18, () => B.arena.blast(c.x, 1, c.z, sk.splash * 1.05, 0.8, null, 80, true));
      const f = foeOf(who);
      if (f.alive) {
        const d = f.pos.distanceTo(c);
        if (d < sk.splash + 3 && d > 0.4) f.kv.addScaledVector(c.clone().sub(f.pos).setY(0).normalize(), 6);   // 끌어당김
      }
      impact(c.clone().setY(1), sk, mul, who, 1);
      break;
    }
    case 'slam': {
      const dist = Math.min(aim.clone().setY(0).distanceTo(u.pos) - 1.2, sk.range);
      const land = u.pos.clone().addScaledVector(dir, Math.max(0, dist));
      B.leap = B.leap && B.leap.who === who ? B.leap : null;
      const L = { who, u, from: u.pos.clone(), to: land, t: 0, dur: 0.42, sk, mul };
      if (who === 'player') B.leap = L; else B.botLeap = L;
      break;
    }
    case 'blackhole': {
      // 소드 월드처럼 공중(4m 위)에 생겨요 — 씨앗이 비스듬히 날아올라 그 자리에서 열려요
      const c = aim.clone(); c.y = Math.max(HOLE_Y, aim.y); // v74 블랙홀 상대 높이
      fly(who, sk, from, c, (pos) => spawnHole(who, sk, mul * (0.8 + 0.4 * power), pos.clone().setY(c.y)), { style: 'orb', speed: sk.speed, noExtend: true, noWard: true, hitR: 1.2 });
      if (isP) toast('🌀 블랙홀!', 900);
      break;
    }
    default:
      impact(aim, sk, mul, who);
  }
}

/* 일직선 공격(관통 화살·검기): 지나가는 길의 적·건물을 한 번씩 때리고 블록을 밀어요 */
function lineHit(who, sk, mul, pos, dir, wide, hit) {
  const f = foeOf(who);
  const blocked = coverAt(pos, who);   // 🪨 돌담·바위·건물 벽에 가로막히면 그 뒤는 맞지 않아요
  if (f.alive && !blocked && !hit.has('u') && Math.hypot(f.pos.x - pos.x, f.pos.z - pos.z) < wide && Math.abs(pos.y - (f.air + 1)) < Math.max(1.8, wide)) {
    hit.add('u');
    damageUnit(foeOf(who) === B.enemy ? 'enemy' : 'player', Math.round(sk.dmg * mul * rangeFactor(unitOf(who), f, sk)), who);
    knockUnit(f, sk, 0.9, pos.clone().addScaledVector(V(dir.x, 0, dir.z), -1));
    B.vfx.burst(f.pos.clone().add(V(0, 1, 0)), sk.glow, 8, 0.7);
  }
  for (const b of aliveBuildings(foeSide(who))) {
    if (hit.has(b.id)) continue;
    if (Math.hypot(b.x - pos.x, b.z - pos.z) < b.radius * 0.85 + wide * 0.5) {
      hit.add(b.id);
      hitBuilding(b, Math.round(sk.dmg * mul * (sk.bld || 1)), pos.clone(), who, 1.1);
    }
  }
  for (const b of aliveCovers()) {
    if (hit.has(b.id)) continue;
    if (Math.hypot(b.x - pos.x, b.z - pos.z) < b.radius * 0.85 + wide * 0.5) { hit.add(b.id); hitBuilding(b, Math.round(sk.dmg * mul * 0.8), pos.clone(), who, 1.1, true); }
  }
  if (!hit.has('g' + Math.round(pos.x / 3) + ',' + Math.round(pos.z / 3))) {
    hit.add('g' + Math.round(pos.x / 3) + ',' + Math.round(pos.z / 3));
    B.arena.gust(pos.x - dir.x, pos.z - dir.z, dir.x, dir.z, wide, 0.55, 3.5);
  }
}

/* 🌀 블랙홀 포획: 잡힌 쪽을 소용돌이 중심에 묶어 2초 가까이 빙글빙글 돌리며 흔들어요.
   · 잡히면 방향감각이 흐트러져요(플레이어=카메라 흔들·회전, AI=시선·조준이 엉뚱해짐)
   · 끝나면 바깥으로 튕겨 나가 착지해요 */
function startCapture(u, c) {
  const isP = u === B.player;
  const dur = 1.8 + Math.random() * 0.4;
  const cap = { u, c: c.clone(), t: 0, dur, ang: Math.atan2(u.pos.z - c.z, u.pos.x - c.x), dir: Math.random() < 0.5 ? 1 : -1, baseScale: u.obj ? u.obj.scale.clone() : null };
  B.capture = cap; u.capture = cap;
  u.stun = dur; u.flyMode = false; u.flyHold = false; u.slam = null; u.kvY = 0; u.landing = null; u.jumping = false;
  if (isP) {
    B.dizzy = { t: 0, dur: dur + 2.6, spin: 3.6 };
    breakLock(true);
    toast('🌀 블랙홀에 잡혔어요! 정신을 차려요…', 1500);
    buzz(HAPTIC.heavy); shake(1);
  } else {
    u.dizzy = dur + 2.8;
    u.seen = false; u.searchT = 5.5; u.foundIn = null; u.peek = 0; u.chg = null; u.scan = 0; u.wander = null;
    B.lastSeen = u.pos.clone();
    toast('🌀 상대를 블랙홀로 잡았어요! 상대가 방향을 잃었어요', 1300);
    buzz(HAPTIC.hit);
  }
  B.vfx.ring(c.clone(), 0xb98cff, 2.4, 0.55);
}
function stepCapture(dt) {
  const cap = B.capture; if (!cap) return;
  const u = cap.u, c = cap.c;
  cap.t += dt;
  cap.ang += dt * 5.2 * cap.dir;
  const rr = 1.5 + Math.sin(cap.t * 3.2) * 0.45;
  const tx = c.x + Math.cos(cap.ang) * rr, tz = c.z + Math.sin(cap.ang) * rr;
  const ty = Math.min(HOLE_Y - 1.2, 1.5 + Math.sin(cap.t * 6.1) * 0.85 + (cap.t / cap.dur) * 1.1);
  const k = Math.min(1, dt * 12);
  u.pos.x = lerp(u.pos.x, tx, k) + (Math.random() - 0.5) * 0.16;
  u.pos.z = lerp(u.pos.z, tz, k) + (Math.random() - 0.5) * 0.16;
  u.air = lerp(u.air, Math.max(0.8, ty), Math.min(1, dt * 9));
  u.vel.set(0, 0, 0); u.kv.set(0, 0, 0);
  // 🌀 중력에 몸이 찌그러져 압축돼요: 안으로 오그라들었다 늘어났다
  if (u.obj && cap.baseScale) {
    const sq = 0.72 + Math.sin(cap.t * 9) * 0.13 - Math.min(0.14, cap.t * 0.07);
    u.obj.scale.set(cap.baseScale.x * sq, cap.baseScale.y * (1.18 - sq * 0.32), cap.baseScale.z * sq);
    u.obj.rotation.z = Math.sin(cap.t * 7) * 0.35;
  }
  if (cap.t >= cap.dur) endCapture('🌀 튕겨 나갔어요!');
}
function endCapture(msg) {
  const cap = B.capture; if (!cap) return;
  const u = cap.u, c = cap.c;
  B.capture = null; u.capture = null;
  if (u.obj && cap.baseScale) { u.obj.scale.copy(cap.baseScale); u.obj.rotation.z = 0; }
  const out = V(u.pos.x - c.x, 0, u.pos.z - c.z);
  if (out.lengthSq() < 0.01) out.set(Math.random() - 0.5, 0, Math.random() - 0.5);
  out.normalize();
  u.kv.addScaledVector(out, 17);
  u.kvY = 7.4; u.stun = 0.5;
  if (u === B.player) { B.dizzy = { t: 0, dur: 2.8, spin: 2.6 }; shake(1.1); breakLock(true); }
  else u.dizzy = Math.max(u.dizzy || 0, 2.6);
  if (msg) toast(msg, 1000);
  buzz(HAPTIC.boom);
}

const HOLE_Y = 4.2;
/* 🌀 블랙홀: 공중에서 빨아들이다가(지속 피해·공중으로 떠올라요) 마지막에 튕겨 날려요 */
function spawnHole(who, sk, mul, c) {
  const f = foeOf(who);
  const fWho = f === B.enemy ? 'enemy' : 'player';
  let tick = 0;
  const hole = B.vfx.blackhole(c, sk, sk.hold, (dt, k) => {
    // 블록 끌어당기기
    B.arena.pull(c.x, c.y, c.z, sk.splash * 1.25, 0.9 + k * 0.6, dt);
    // 적을 중심으로 끌어당겨요 (이동 입력보다 세게)
    if (f.alive) {
      const d = Math.hypot(c.x - f.pos.x, c.z - f.pos.z);
      if (!B.capture && d < sk.splash * 0.95) startCapture(f, c);
      if (d < sk.splash * 1.4 && d > 0.3) {
        const pullF = (1 - d / (sk.splash * 1.4)) * 26 * dt + 3.5 * dt;
        f.kv.x += (c.x - f.pos.x) / d * pullF * 6;
        f.kv.z += (c.z - f.pos.z) / d * pullF * 6;
        // 블랙홀 쪽으로 떠올라요(가까울수록 높이)
        const lift = (1 - d / (sk.splash * 1.4)) * (HOLE_Y - 1.4);
        f.air = Math.max(f.air, Math.min(HOLE_Y - 1.6, f.air + dt * 5, lift));
      }
    }
    tick += dt;
    if (tick > 0.4) {
      tick = 0;
      if (f.alive && f.pos.distanceTo(c.clone().setY(0)) < sk.splash) damageUnit(fWho, Math.round(sk.dmg * mul), who, true);
      for (const b of aliveBuildings(foeSide(who))) {
        if (Math.hypot(b.x - c.x, b.z - c.z) < sk.splash + b.radius * 0.6) hitBuilding(b, Math.round(sk.dmg * mul * 0.6), c.clone(), who, 0.5, true);
      }
    }
  }, (center) => {
    Sfx.crash();
    B.arena.blast(center.x, center.y, center.z, sk.splash * 1.5, 1.9, null, 260);
    if (f.alive) {
      if (B.capture && B.capture.u === f) endCapture('🌀 튕겨 나갔어요!');
      const d = Math.hypot(f.pos.x - center.x, f.pos.z - center.z);
      if (d < sk.splash * 1.2) {
            damageUnit(fWho, Math.round(sk.burst * mul), who);
        addSmoke(center.x, center.z, sk.splash * 0.8, 3.8);   // 🌫️ 블랙홀 폭발 먼지
        // 🌀 마지막에 바깥으로 크게 튕겨 날려요
        knockUnit(f, { dmg: sk.burst }, 1.3, center.clone());
      }
    }
    for (const b of aliveBuildings(foeSide(who))) {
      const d = Math.hypot(b.x - center.x, b.z - center.z) - b.radius;
      if (d < sk.splash) hitBuilding(b, Math.round(sk.burst * mul * sk.bld * (d < 0 ? 1 : 0.6)), center.clone(), who, 1.6);
    }
  });
  B.holes.push(hole);
}

/* 착탄: 적 + 상대 진영 건물 범위 피해 */
function impact(pos, sk, mul, who, power = 1, vertical = false) {
  B.lastImpact = { x: +pos.x.toFixed(2), y: +pos.y.toFixed(2), z: +pos.z.toFixed(2), who, key: sk.key, t: Math.round(B.time) };   // 검증용 기록
  const dmg = Math.round(sk.dmg * mul * rangeFactor(unitOf(who), foeOf(who), sk));   // v66 100m 밖 던진 것만·약하게
  const f = foeOf(who);
  if (f.alive) {
    const dU = Math.hypot(pos.x - f.pos.x, pos.z - f.pos.z);
    const dy = vertical ? Math.max(0, (f.air || 0) - sk.splash) : Math.abs(pos.y - (f.air + 0.9)); // v70 유성·번개도 너무 높은 공중은 안 닿음
    const warded = f === B.player ? (B.wardOn || barrierActive()) : (f.ward || 0) > 0;
    const extra = (f === B.player && B.wardOn) ? 0.6 : 0;
    const _dm = f === B.enemy ? demonInfo() : null; const inR = _dm ? (dU < sk.splash + _dm.radius && pos.y <= _dm.height + sk.splash) : (dU < sk.splash + 1.2 + extra && dy < Math.max(2.4, sk.splash * 0.8));   // v86 거대 보스 폭발 판정
    if (inR && warded && sk.kind === 'zap') {
      // 🛡 결계가 켜져 있으면 기본 전격은 완전히 막혀요 — 피해 0, 스파크만 튕겨요
      wardSpark(pos, f, sk);
    } else if (inR && f.inv > 0) {
      dmgText(f.pos.clone().add(V(0, 2.1, 0)), '회피!', '#dff6ff', true);
    } else if (inR) {
      damageUnit(f === B.enemy ? 'enemy' : 'player', dmg, who);
      if (sk.slow) { f.slowT = sk.slow; dmgText(f.pos.clone().add(V(0, 2.5, 0)), '❄️ 느려짐', '#bfeaff'); }
      // ⤴ 넉백/막기: 결계로 막으면 데미지 대신 계속 밀려나요
      if (warded) blockPush(f, sk, pos, power); else knockUnit(f, sk, power, pos);
    }
  }
  for (const b of aliveBuildings(foeSide(who))) {
    const d = Math.hypot(pos.x - b.x, pos.z - b.z) - b.radius;
    if (d < sk.splash) hitBuilding(b, Math.round(dmg * (sk.bld || 1) * (d < 0.5 ? 1 : 0.6)), pos.clone(), who, power);
  }
  for (const b of aliveCovers()) {
    const d = Math.hypot(pos.x - b.x, pos.z - b.z) - b.radius;
    if (d < sk.splash) hitBuilding(b, Math.round(dmg * 0.8 * (d < 0.5 ? 1 : 0.6)), pos.clone(), who, power, true);
  }
  // 🕳 지형 파괴: 착탄점 땅이 패이고 그을리고 바닥 파편이 튀어요 (체력과 무관한 연출)
  const gr = Math.max(0.7, sk.splash * 0.55);
  B.arena.groundHit(pos.x, pos.z, gr, 0.45 + 0.55 * power);
  B.arena.blast(pos.x, Math.max(0.4, Math.min(pos.y, 1.8)), pos.z, sk.splash * 0.9, 0.55 * power, null, B.lite ? 18 : 42, false);
  if (power > 0.9) B.vfx.debris(pos.clone().setY(0.7), 0x9a8a76, 10);
  if (power >= 0.85 || sk.splash >= 3.2) explosionWave(pos, sk.splash + 2.8, 0.45 + 0.55 * power);   // v84 큰 폭발은 주변을 날려요
}

function hitBuilding(b, dmg, pos, who, power = 1, quiet = false) {
  if (!b.alive || dmg <= 0) return;
  if (netOn() && !mineAuth(b)) {
    // 상대 쪽 건물은 상대 화면이 체력을 정해요 — 여기선 부서지는 모습만
    b.hitFlash = 1;
    B.arena.chip(b, pos || b.pos, power * 0.6, unitOf(who).pos);
    if (!quiet) dmgText(V(b.x, b.hpY - 0.6, b.z), `-${dmg}`, who === 'player' ? '#ffd08a' : '#ff9a9a');
    return;
  }
  b.hp = Math.max(0, b.hp - dmg);
  if (B.arena.crackStage) B.arena.crackStage(b);   // 🕸️ 금이 감 → 부분 붕괴 → 잔해
  if (netOn()) B.net.sent[b.id] = true;
  b.hitFlash = 1;
  const src = unitOf(who).pos;
  B.arena.chip(b, pos || b.pos, power, src);
  if (!quiet) dmgText(V(b.x, b.hpY - 0.6, b.z), `-${dmg}`, who === 'player' ? '#ffd08a' : '#ff9a9a');
  if (b.hp <= 0) {
    B.arena.collapse(b);
    B.vfx.debris(V(b.x, 1, b.z), 0xc7b299, 26);
    Sfx.crash(); if (window.mangaSfx) mangaSfx('쿠와아 !', true);
    shake(1);
    buzz(HAPTIC.boom);
    if (!b.cover && who === 'player') toast(`💥 ${b.name} 무너뜨렸어요!`, 1500); // v69 상대가 내 건물 파괴해도 알림 없음
    if (B.lockId === b.id) B.lockId = '';
    checkEnd();
  }
  B.hudDirty = true;
}

function damageUnit(side, dmg, by, quiet = false) {
  if (side === 'enemy' && by === 'player') {
    const t = performance.now();
    if (!quiet) { B.combo = t - B.comboAt < 2600 ? B.combo + 1 : 1; B.comboAt = t; paintCombo(); polishRecord('combo', B.combo); }
    dmg = Math.round(dmg * (1 + comboBonus()));
    if (!quiet) buzz(dmg >= 40 ? [0, 22, 16, 30] : HAPTIC.hit);   // 상대 맞으면 햅틱
    if (dmg >= 40 && !quiet) { B.hitstop = Math.max(B.hitstop, 0.035); impactFrame(dmg >= 80 ? 1.15 : 0.8); window.mangaFx && mangaFx(dmg>=80?'쿠와아 !':'쾅 !', dmg>=80?1:0.6); if(window.mangaLine&&Math.random()<.6)mangaLine(foeName()+': “'+['큭…!','이럴 수가!','아직이다!','제법이군!'][Math.floor(Math.random()*4)]+'”'); }
  }
  B.lastDmg = { side, dmg: Math.round(dmg), by, quiet: !!quiet, t: Date.now() };
  if (side === 'player' && !quiet) { B.combo = 0; paintCombo(); buzz(HAPTIC.heavy); hitVignette(0.75); if (B.skyClash && dmg >= 25 && performance.now() > (B.castSlowCd || 0)) { B.castSlowUntil = performance.now() + 300; B.castSlowCd = performance.now() + 1800; } if (dmg >= 18) { B.hitstop = Math.max(B.hitstop, 0.03); impactFrame(0.75, { enemy: true }); } if(dmg>=40&&window.mangaSfx)mangaSfx('쾅 !', true); if(dmg>=55&&window.mangaLine&&Math.random()<.5)mangaLine('나: “큭, 아직 안 끝났어!”'); }
  if (side === 'enemy') hitBot(dmg, quiet); else hitPlayer(dmg, quiet);
}

function hitBot(dmg, quiet = false) {
  if (!B.enemy.alive) return;
  let d = dmg;
  if (B.enemy.ward > 0) d = Math.round(dmg * 0.45);
  if (netOn()) {   // 친구 체력은 친구 화면이 정해요(피한 쪽이 이겨요) — 숫자만 보여 줘요
    dmgText(B.enemy.pos.clone().add(V(0, 1.9, 0)), `-${d}`, '#ffe28a', d>=30);
    B.enemy.hitT = 0.13;
    return;
  }
  B.enemy.hp = Math.max(0, B.enemy.hp - d);
  dmgText(B.enemy.pos.clone().add(V(0, 1.9, 0)), `-${d}`, '#ffe28a', d>=30);
  B.enemy.hitT = 0.13;
  // 크게 맞으면 AI가 잠깐 멈칫해요(모으던 기도 끊겨요) — 연타로 몰아붙일 틈
  if (d >= 10 && !quiet) { B.enemy.rest = Math.max(B.enemy.rest || 0, B.dc.rest); B.enemy.chg = null; buzz(HAPTIC.hit); }
  if (B.enemy.hp <= 0) {
    B.enemy.alive = false;
    B.vfx.explosion(B.enemy.pos.clone().add(V(0, 1, 0)), 0xff9a9a, 1.6);
    B.enemy.obj.visible = false;
    Sfx.boom(); shake(1);
    toast(`🏆 ${foeName()}를 쓰러뜨렸어요!`, 2000);
    checkEnd();
  }
  B.hudDirty = true;
}

function hitPlayer(dmg, quiet = false) {
  if (!B.player.alive) return;
  if (barrierActive()) {   // 🛡️ 완전 결계: 데미지 전부 막고 밀려나요
    blockPush(B.player, { dmg }, B.enemy && B.enemy.pos, 1);
    B.vfx.wardPulse(0x9fe4ff);
    if (!quiet) dmgText(B.player.pos.clone().add(V(0, 2.0, 0)), '🛡️ 막음!', '#9fe4ff', true);
    return;
  }
  let d = dmg;
  if (B.wardOn) {
    blockPush(B.player, { dmg: dmg * 0.55 }, B.enemy && B.enemy.pos, 0.8);
    d = Math.round(dmg * (1 - SHIELD.reduce));
    B.vfx.wardPulse();
    const back = Math.round(dmg * SHIELD.reflect);
    if (back > 0 && B.enemy.alive && B.enemy.pos.distanceTo(B.player.pos) < 30) {
      if (netOn()) netSend({ k: 'r', d: back }); else hitBot(back, true);
    }
    if (!quiet) dmgText(B.player.pos.clone().add(V(0, 2.0, 0)), `🛡 -${d}`, '#9fe4ff', true);
  } else {
    if (!quiet) dmgText(B.player.pos.clone().add(V(0, 2.0, 0)), `-${d}`, '#ff9a9a', true);
    if (!quiet) {
      Sfx.hurt();
      const f = el('mb-flash'); if (f) { f.style.opacity = '0.45'; setTimeout(() => { f.style.opacity = '0'; }, 120); }   // 🌑 v49 노출 캡
      shake(0.7);
    }
  }
  B.player.hp = Math.max(0, B.player.hp - d);
  // 👁 초점이 풀림 — 세게 맞거나 짧은 사이에 연달아 맞으면 락온이 풀려요
  if (!quiet) {
    const tnow = performance.now();
    if (tnow - (B.lockDmgAt || 0) > 2600) { B.lockDmg = 0; B.lockHits = 0; }
    B.lockDmgAt = tnow;
    B.lockDmg = (B.lockDmg || 0) + d;
    B.lockHits = (B.lockHits || 0) + 1;
    if (B.lockDmg >= 26 || B.lockHits >= 3) { B.lockDmg = 0; B.lockHits = 0; } // v67 맞아도 초점 유지
  }
  if (netOn()) B.net.sendT = 0;   // 체력이 바뀌면 바로 알려요
  if (B.player.hp <= 0) {
    B.player.alive = false;
    B.player.obj.visible = false;
    checkEnd();
  }
  B.hudDirty = true;
}

/* ══════════════════════ 결계 ══════════════════════ */
function setWard(on, from) {
  const next = !!on;
  if (next === B.wardOn && from !== 'reset') { paintWard(); return; }
  B.wardOn = next;
  B.wardAt = next ? performance.now() : 0;   // 🛡️ 저스트 패링 판정 시작점
  if (B.vfx) B.vfx.setWard(next);
  if (from === 'hand' || from === 'button') {
    Sfx.ward(next);
    if (from === 'hand') toast(next ? '🛡️ 결계를 폈어요 · 닿기 직전에 펴면 반사!' : '🛡️ 결계를 거뒀어요', 1000);
  }
  paintWard();
}
function toggleWard(from) {
  if (!B.ready || B.over) return;
  if (!B.wardOn && B.gcd > 0.05) { toast(`🛡️ 결계 · ${B.gcd.toFixed(1)}초 뒤에 다시`, 700); return; }
  setWard(!B.wardOn, from);
  if (B.wardOn) B.gcd = SHIELD.cd;
}
function paintWard() {
  const b = el('mb-ward');
  if (!b) return;
  b.classList.toggle('on', B.wardOn);
}

/* ══════════════════════ AI ══════════════════════ */
const BOT_RANGE = { mage: 11, archer: 14, warrior: 4.5 };
/** 🏚️ AI가 뒤질 집 고르기 — AI가 항상 진짜 집을 알지 못하게: 45%만 맞히고 나머지는 근처의 다른 집을 뒤져요 */
function pickHuntHouse(real, bias = 0) {
  const list = B.buildings.filter((b) => b.enter && b.alive);
  if (!list.length) return null;
  // 오래 찾을수록 진짜 집을 고를 확률이 조금씩 올라요(그래도 금방은 못 찾게)
  if (real && Math.random() < clamp(0.45 + bias, 0, 0.85)) return real.id;
  const pool = list.filter((b) => !real || b.id !== real.id);
  if (!pool.length) return real ? real.id : null;
  const ref = B.lastSeen || (B.player ? B.player.pos : null);
  if (ref) pool.sort((a, b) => a.pos.distanceTo(ref) - b.pos.distanceTo(ref));
  return pool[Math.min(pool.length - 1, Math.floor(Math.random() * Math.min(3, pool.length)))].id;
}
// 🏠 은신 수색 시간(초) — AI가 시야를 잃고 이만큼 찾아다닌 뒤엔 다시 조준해요
const SEARCH_T = 16;
function blastAtBot(c, sk, power=1, ground=false){
  if(!B.player.alive || Math.hypot(B.player.pos.x-c.x,B.player.pos.z-c.z)>sk.splash) return;
  const rf = rangeFactor(B.enemy, B.player, sk); if (rf === 0) { dmgText(B.player.pos.clone().add(V(0,2.1+(B.player.air||0),0)),'📏 너무 멀어 안 닿음!','#dff6ff',true); return; }
  if(ground && isAirborne(B.player)){ dmgText(B.player.pos.clone().add(V(0,2.1+(B.player.air||0),0)),'🪽 공중 회피!','#dff6ff',true); return; }
  damageUnit('player', Math.round(sk.dmg*power*rf*(B.stageDmg||1)), 'bot');
  knockUnit(B.player, sk, Math.max(power,0.75), c); explosionWave(c, sk.splash + 2.6, 0.5 + 0.6 * power);   // v84
}
function botDomainUlt(){
  const e=B.enemy; if(!e.alive||!B.player.alive||netOn()||B.practice) return false;
  if((e.domainUsed||0)>=2 || e.ki<99.5) return false;
  const d=Math.hypot(B.player.pos.x-e.pos.x,(B.player.air||0)-(e.air||0),B.player.pos.z-e.pos.z); if(d>DOMAIN_RANGE) return false; // v69 150m
  e.ki=0; e.domainUsed=(e.domainUsed||0)+1; e.domainPlan=false; e.gather=false;
  const c=B.player.pos.clone().setY(0), cls=B.enemyCls||'mage';
  toast(`💀 ${foeName()}의 영역전개! 결계·대쉬로 피해요`,2200); window.mangaFx && mangaFx('영역전개',1); if(window.mangaLine)mangaLine(foeName()+': “영역전개… 피할 수 있을까?”'); Sfx.skill&&Sfx.skill('kon'); buzz(HAPTIC.heavy); shake(1.1);
  const onHit=(stage)=>{ const power=cls==='archer'?0.34:stage===1?0.9:cls==='warrior'?0.45:0.4; blastAtBot(c,DOMAIN_ULT,power,cls==='warrior'); B.arena.scorch(c.x,c.z,DOMAIN_ULT.splash*1.2,1.5); };
  const onEnd=()=>toast('🌤️ 하늘이 원래대로 돌아왔어요',1200);
  const RR=clamp(DOMAIN_ULT.splash*0.85,8,12);
  if(cls==='archer'&&B.vfx.domainArcher)B.vfx.domainArcher(c,RR,{onHit,onEnd});
  else if(cls==='warrior'&&B.vfx.domainWarrior)B.vfx.domainWarrior(c,RR,{onHit,onEnd});
  else B.vfx.domainSkull(c,RR,{onBite:onHit,onEnd});
  return true;
}
/* 👁️ v87 영상식 보스 패턴: 예고(붉은 링·문구) → 눈빔 / 유성비 / 대지 충격파 순환.
   체력 절반 아래에선 더 자주·세게. 피할 수 있게 예고 시간을 꼭 줘요. */
function demonAttack(dt) {
  const e = B.enemy, P = B.player, info = demonInfo();
  if (!info || !e.alive || !P.alive || B.over) return;
  const phase2 = e.hp < e.max * 0.5;
  if (phase2 && !B.demonPhase2) { B.demonPhase2 = true; toast(`🔥 ${foeName()} 분노! 패턴이 빨라져요!`, 1800); shake(0.7); buzz(HAPTIC.heavy); }
  B.demonAtkT = (B.demonAtkT ?? 2.2) - dt;
  if (B.demonAtkT > 0) return;
  B.demonAtkT = phase2 ? 2.35 : 3.25;
  const kind = (B.demonPat = ((B.demonPat || 0) + 1) % 3);
  const eye = e.pos.clone().add(V(0, info.eyeY, 0));
  const aim = P.pos.clone().add(V(0, 0.9 + P.air, 0));
  const mul = phase2 ? 1.25 : 1;
  if (kind === 0) {   // 👁️ 눈빔
    toast('⚠️ 마왕 눈빔 준비! 옆으로 대시하세요!', 1100);
    B.vfx.ring(aim.clone().setY(0.12), 0xff2038, 5.2, 0.75);
    if (B.vfx.focusLines) B.vfx.focusLines(eye, 0xff2038, 7, 0.7);
    later(0.75, () => { if (!e.alive || B.over) return;
      const a2 = aim.clone();
      if (B.vfx.handBeam) B.vfx.handBeam(eye, a2, 0xff2038, { radius: 0.85, dur: 0.55, maxLen: eye.distanceTo(a2) + 8, palm: 4.2, ring: 3.2, rings: 3, coreColor: 0xffe2b0, solid: true });
      B.vfx.explosion(a2, 0xff5a18, 2.4 * mul); earthExplosion(a2, { key: 'fire', splash: 5.2, dmg: 34, bld: 0.8 }, 1.15 * mul);
      impact(a2, { key: 'demoneye', kr: '눈빔', dmg: Math.round(34 * mul), splash: 5.2, bld: 0.8 }, 1, 'bot', 1.25);
      shake(0.65); Sfx.boom && Sfx.boom();
    });
  } else if (kind === 1) {   // ☄️ 유성비
    toast('⚠️ 마왕 유성비! 붉은 원을 피하세요!', 1100);
    const n = phase2 ? 7 : 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + Math.random() * 0.7, r = i === 0 ? 0 : 5 + Math.random() * 9;
      const c = V(P.pos.x + Math.cos(a) * r, 0.15, P.pos.z + Math.sin(a) * r);
      B.vfx.ring(c.clone().setY(0.12), 0xff2038, 4.4, 0.85 + i * 0.16);
      later(0.85 + i * 0.16, () => { if (!e.alive || B.over) return;
        B.vfx.explosion(c.clone().setY(1), 0xff5a18, 1.9 * mul); if (B.vfx.debris) B.vfx.debris(c.clone().setY(0.8), 0x8a6a4a, 14);
        earthExplosion(c, { key: 'meteor', splash: 4.4, dmg: 22, bld: 0.7 }, 0.9 * mul);
        impact(c.clone().setY(0.9), { key: 'demonmeteor', kr: '유성비', dmg: Math.round(22 * mul), splash: 4.4, bld: 0.7 }, 1, 'bot', 1);
        Sfx.boom && Sfx.boom();
      });
    }
  } else {   // 🌍 대지 충격파 (공중이면 회피)
    toast('⚠️ 마왕 대지 충격파! 날아오르세요!', 1100);
    B.vfx.ring(e.pos.clone().setY(0.15), 0xff2038, 18, 0.85);
    B.vfx.ring(e.pos.clone().setY(0.2), 0xff8a2a, 11, 0.85);
    later(0.85, () => { if (!e.alive || B.over) return;
      for (const rr of [14, 26, 40]) B.vfx.ring(e.pos.clone().setY(0.18), 0xff5a18, rr, 0.7);
      earthExplosion(e.pos.clone().add(V(0, 0.2, 0)), { key: 'terra', splash: 12, dmg: 28, bld: 0.6 }, 1.3 * mul);
      const d = Math.hypot(P.pos.x - e.pos.x, P.pos.z - e.pos.z);
      if (d < 58 && P.air < 3) { impact(P.pos.clone().add(V(0, 0.9, 0)), { key: 'demonslam', kr: '대지 충격파', dmg: Math.round(28 * mul), splash: 6, bld: 0.4 }, 1, 'bot', 1.3); }
      else if (d < 58) dmgText(P.pos.clone().add(V(0, 2.6 + P.air, 0)), '🪽 공중 회피!', '#dff6ff', true);
      shake(0.9); Sfx.boom && Sfx.boom(); buzz(HAPTIC.heavy);
    });
  }
}
function botThink(dt) {
  const e = B.enemy;
  if (!e.alive) return;
  e.nextCast -= dt;
  e.ward = Math.max(0, (e.ward || 0) - dt);
  // 🌀 블랙홀에서 풀려난 뒤엔 잠시 방향감각이 엉망이에요 — 조준이 크게 흔들리고 두리번거려요
  if (e.dizzy > 0) {
    e.dizzy = Math.max(0, e.dizzy - dt);
    e.aimErr = Math.max(e.aimErr || 0, 1.8);
    if (Math.random() < dt * 4) e.scanYaw = (e.scanYaw || 0) + (Math.random() - 0.5) * 3.2;
    if (e.rest < 0.3) e.rest = 0.3;
  }
  for (let i = 0; i < B.botCds.length; i++) if (B.botCds[i] > 0) B.botCds[i] = Math.max(0, B.botCds[i] - dt);
  if (B.botLeap) return;   // 뛰어오른 중엔 생각을 쉬어요
  // ⚡ AI의 기도 자연 회복 — 원거리 교환이 이어지게 해요
  e.ki = Math.min(KI.max, (e.ki ?? KI.start) + (e.gather && !isTired(e) ? B.dc.gather * AI_KI_RATE : KI.passive * 0.8) * dt);
  if (e.rest > 0) { e.rest -= dt; return; }   // 맞은 직후 잠깐 쉬어요

  // 🏠 나(플레이어)가 집 안에 숨었으면 AI는 시야를 잃고, 어느 집인지 모른 채 주변 집을 하나씩 뒤져요
  //    (v6) 탐지 반경·확률·추적 속도를 모주 낮춰서, 숨으면 한참 엉뚱한 곳을 헤매요
  const house = B.player.inside || null;
  const smoke = smokeAt(B.player);
  const hidden = (!!house && e.foundIn !== house.id) || (!!smoke && !house);
  if (hidden && e.seen !== false) {
    e.seen = false; e.searchT = SEARCH_T; B.lastSeen = B.player.pos.clone();
    e.hunt = pickHuntHouse(house);   // 45%만 진짜 집 — 나머지는 엉뚱한 집을 뒤져요
    e.peek = 0;
  }
  else if (!hidden && e.seen === false) { e.seen = true; e.aimErr = 1; e.hunt = null; e.peek = 0; }
  if (!house) { e.foundIn = null; e.foundT = 0; e.peek = 0; }
  if (e.foundT > 0) {
    e.foundT -= dt;
    if (e.foundT <= 0) { e.foundIn = null; e.foundT = 0; if (house) { e.seen = false; e.searchT = SEARCH_T * 0.7; e.hunt = pickHuntHouse(house); e.peek = 0; } }
  }
  if (e.seen === false) {
    e.searchT = Math.max(0, (e.searchT || 0) - dt);
    const hunt = e.hunt ? (B.buildings.find((b) => b.id === e.hunt && b.enter && b.alive) || null) : null;
    if (hunt) {
      // 🚶 문 앞까지 다가가 들여다봐요 — 진짜 집일 때만 (확률적으로) 발견하고, 아니면 다음 집으로 넘어가요
      const door = hunt.door || hunt.pos;
      const dd = Math.hypot(e.pos.x - door.x, e.pos.z - door.z);
      const right = !!(house && hunt.id === house.id);
      e.scanYaw = Math.atan2(door.x - e.pos.x, door.z - e.pos.z);
      if (dd < 3.2) {
        e.peek = Math.max(0, (e.peek || 0) + dt * (right ? 0.7 : 0.45));
        if (right && e.peek > 0.8 && Math.random() < dt * 0.9) {
          e.seen = true; e.foundIn = house.id; e.foundT = 5.5; e.aimErr = 1.3; e.peek = 0; e.hunt = null;
          toast('👀 AI가 문 앞에서 날 찾았어요!', 1500);
          B.vfx.burst(e.pos.clone().add(V(0, 1.6, 0)), 0xffe28a, 8, 0.6);
          buzz(HAPTIC.tap);
        } else if (e.peek > (right ? 3.2 : 1.6)) {
          // 헛집이었어요 — 다른 집으로 발길을 돌려요 (오래 찾을수록 진짜 집을 고를 확률이 올라가요)
          e.hunt = pickHuntHouse(house, 1 - Math.max(0, e.searchT) / SEARCH_T); e.peek = 0;
        }
      } else e.peek = Math.max(0, (e.peek || 0) - dt * 0.4);
    } else {
      e.scan = (e.scan || 0) - dt;
      if (e.scan <= 0) {
        e.scan = 0.9 + Math.random() * 1.4;
        e.scanYaw = Math.random() * TAU;             // 두리번두리번
        if (B.lastSeen) {
          const a = Math.random() * TAU, r = 5 + Math.random() * 11;   // 이번엔 모자라는 수색 반경
          e.wander = V(B.lastSeen.x + Math.cos(a) * r, 0, B.lastSeen.z + Math.sin(a) * r);
        }
      }
    }
  }

  if(e.wantT===undefined||(e.wantT-=dt)<=0){e.wantT=1.6+Math.random()*2.4;e.wantJ=(Math.random()-0.5)*5;e.feint=Math.random()<0.22;}
  const want = demonInfo() ? 64 : (B.skyClash ? 31 : (BOT_RANGE[B.enemyCls] || 10)) + (e.wantJ||0);   // v86 거대 마왕은 멀리서 천천히 압박
  // 찾는 중: 뒤질 집의 문 앞으로 직접 가서 살펴봐요 / 아니면 마지막 본 자리 주변을 엉뚱하게 배회
  let seenPos;
  if (e.seen === false) {
    const hunt = e.hunt ? (B.buildings.find((b) => b.id === e.hunt && b.enter && b.alive) || null) : null;
    const door = hunt ? (hunt.door || hunt.pos) : null;
    if (door) {
      const dd = Math.hypot(e.pos.x - door.x, e.pos.z - door.z);
      if (dd > 2.6) seenPos = V(door.x, 0, door.z);
      else seenPos = V(door.x + Math.sin(performance.now() / 1100) * 2.0, 0, door.z + Math.cos(performance.now() / 1100) * 2.0);
    } else seenPos = e.wander || B.lastSeen || B.player.pos;
  } else seenPos = B.player.pos;
  const toP = seenPos.clone().sub(e.pos).setY(0);
  const dist = toP.length() || 1;
  const dir = toP.clone().normalize();
  const mv = V();
  if (B.player.alive) {
    if (e.seen === false) {
      // 찾는 중: 뒤질 집 문 앞으로 느긋하게 다가가고, 문 앞에서는 서성이며 들여다봐요
      const hunting = !!(e.hunt && B.buildings.find((b) => b.id === e.hunt && b.alive));
      if (hunting) {
        if (dist > 2.4) mv.add(dir.clone().multiplyScalar(0.85));
        else if (dist < 1.5) mv.add(dir.clone().multiplyScalar(-0.45));
      } else if (dist > 1.8) mv.add(dir.clone().multiplyScalar(0.6));
      else if (dist < 0.8) mv.add(dir.clone().multiplyScalar(-0.4));
    } else if (dist > want + 1.2) mv.add(dir.clone().multiplyScalar(1));
    else if (dist < want - 1.6) mv.add(dir.clone().multiplyScalar(-0.8));
  }
  mv.add(V(-dir.z, 0, dir.x).multiplyScalar(e.strafe * (e.seen === false ? 0.35 : B.skyClash ? 0.42 : 0.7)));
  e.strafeT=(e.strafeT||0)-dt; if(e.strafeT<=0){e.strafeT=(B.skyClash?1.1:0.9)+Math.random()*(B.skyClash?1.6:1.8); if(Math.random()<0.65)e.strafe*=-1;}   // v75 좌우 흔들림 느리게
  if (mv.lengthSq() > 0.0001) mv.normalize().multiplyScalar(CFG.botSpeed * (demonInfo() ? 0.34 : B.skyClash ? 2.5 : 1) * (1 + Math.min(0.7, e.air / 170)) * (e.seen === false ? 0.75 : 1) * (e.slowT > 0 ? 0.55 : 1) * (e.chg ? 0.6 : 1) * (e.gather ? 0.5 : 1) * (isTired(e) ? EXHAUST.slow : 1));
  if (!e.moveVel) e.moveVel = V(); e.moveVel.lerp(mv, 1 - Math.exp(-dt * 3.4)); mv.copy(e.moveVel).multiplyScalar(dt);   // v83 적도 무게감 있게 가속·제동
  // 날아오는 내 탄을 보면 가끔 옆으로 대시해 피해요
  if (!demonInfo() && e.dashCd <= 0 && !e.dash) {   // v86 거대 마왕은 대시 회피 안 해요
    for (const p of B.projectiles) {
      if (p.owner !== 'player' || !p.core || p.dead) continue;
      const pp = p.core.position;
      const d = Math.hypot(pp.x - e.pos.x, pp.z - e.pos.z);
      if (d < (B.skyClash ? 10 : 7) && d > 1.2) {   // v75 가까이 와야 회피 시도
        const r = Math.random();
        if (r < B.dc.dodge) { const s = Math.random() < 0.5 ? 1 : -1; dash('bot', V(-dir.z * s, 0, dir.x * s)); }
        else if (r < B.dc.dodge + B.dc.jump) { jump('bot'); e.dashCd = 1.8; }
        else e.dashCd = 1.8;   // v75 회피 시도 간격 길게
        break;
      }
    }
  }
  e.pos.add(mv);
  limitPos(e.pos, e.air);

  // 🪽 AI 날기: 내가 날면 따라 올라오고, 가끔은 먼저 날아올라 위에서 공격해요
  if (demonInfo()) { e.flyHold = false; e.flyMode = false; e.air = 0; }
  else if (e.flyHold) {
    e.flyFor -= dt;
    if (e.flyFor <= 0 || e.energy < 0.08 || (!B.player.flying && e.air > B.player.air + 3 && Math.random() < dt * 0.8)) e.flyHold = false;
  } else if (e.energy > 0.55 && B.player.alive) {
    const chase = B.skyClash || (B.player.air > 2.5 && e.air < B.player.air - 1);
    if (B.skyClash && !(e.skyCool > 0) && !e.skyForce) { e.flyHold = true; e.flyFor = 2; e.flyMode = true; const _ta = clamp(B.player.air + Math.sin(performance.now() * 0.0007 + 2) * 4, 8, SKY_CAP); e.air += (_ta - e.air) * Math.min(1, dt * 0.9); e.air = clamp(e.air, 0, SKY_CAP);   // v75 상대 고도 내 근처·상한 안
    } else if ((chase && Math.random() < dt * 1.4) || Math.random() < dt * 0.05) { e.flyHold = true; e.flyFor = chase ? 1.2 + B.player.air / (FLY.rise * 2.2) : 1.4 + Math.random() * 1.8; }   // 🪐 하늘 격돌: 적도 따라 올라와요
  }

  if (e.ward <= 0 && ((B.chg && Math.random() < dt * 1.1) || Math.random() < dt * 0.07)) { e.ward = 1.6; B.vfx.burst(e.pos.clone().add(V(0, 1, 0)), 0xffb0b0, 8, 0.7); }

  // 😮‍💨 탈진: 숨을 고르는 동안은 기를 모으지도, 기술을 쓰지도 못해요(느리게 움직여요)
  if (isTired(e)) { e.gather = false; e.chg = null; return; }
  // ⚡ 기 모으기: AI도 바로 쏘지 못하고, 모으는 동안 머리 위에 표시가 떠요(그 사이 피하거나 먼저 때릴 수 있어요)
  if (e.chg) {
    const c = e.chg;
    c.t += dt;
    const k = Math.min(1, c.t / c.dur);
    if (Math.random() < dt * (10 + k * 20)) B.vfx.burst(e.pos.clone().add(V((Math.random() - 0.5) * 2.4, e.air + 0.6 + Math.random() * 1.6, (Math.random() - 0.5) * 2.4)), c.sk.col || 0xff8f8f, 1, 0.3);
    if (c.t < c.dur) return;
    e.chg = null;
    let tgt = c.tgt;
    if (tgt.kind === 'unit') tgt = unitTarget(B.player, 'player');   // 다 모은 순간의 내 자리를 겨눠요
    else if (!tgt.b.alive) return;
    castSkill('bot', c.sk, 0.45 + 0.55 * k, tgt, { charge: isChargeKey(c.sk.key) ? clamp(c.dur / 1.2, 0, 1) : 0 });
    if (c.sk.kind === 'blackhole') toast('⚠️ AI의 블랙홀! 멀리 피하세요', 1200);
    return;
  }
  // ⚡ 기가 모자라면 서서 기를 모아요(그 사이 공격하면 끊을 수 있어요)
  if (e.gather) {
    if (Math.random() < dt * 18) B.vfx.burst(e.pos.clone().add(V((Math.random() - 0.5) * 2.6, e.air + 0.3 + Math.random() * 1.2, (Math.random() - 0.5) * 2.6)), 0xffc0a0, 1, 0.4);
    if (e.ki >= (e.domainPlan ? 100 : 62)) { e.gather = false; if(e.domainPlan) botDomainUlt(); }
    return;
  }
  // 💀 AI 영역전개 계획: 2단계부터/체력 낮을 때 기 4칸까지 모았다가 사거리에서 사용 (모으는 동안이 빈틈)
  if (demonInfo()) { e.gather = false; e.domainPlan = false; demonAttack(dt); return; }   // v87 마왕은 전용 패턴만
  if(!netOn() && !B.practice && (e.domainUsed||0)<2 && e.seen!==false && ((B.stage||1)>=2 || e.hp<e.max*0.45) && e.ki>52 && Math.random()<dt*0.35) e.domainPlan=true;
  if(e.domainPlan && e.ki<99.5 && !e.chg){ e.gather=true; }
  if(e.domainPlan && botDomainUlt()) return;
  // ⚡ v87 영상식 티키타카: 하늘 상대도 스킬 사이 기본 빔으로 압박해요(예고 링 후 발사)
  if (B.skyClash && !netOn() && e.seen !== false && B.player.alive) {
    B.botZapT = (B.botZapT ?? 2.6) - dt;
    if (B.botZapT <= 0) { B.botZapT = 3.1 + Math.random() * 1.1;
      const zd = e.pos.distanceTo(B.player.pos);
      if (zd < 95) { B.vfx.ring(e.pos.clone().setY(e.air + 0.1), 0xff3b4e, 2.2, 0.38);
        later(0.38, () => { if (e.alive && B.player.alive && !B.over) basicAttack(0.38, 'bot', 0, 'bot'); }); }
    }
  }
  if (e.nextCast > 0) return;
  e.nextCast = (B.skyClash ? 1.6 + Math.random() * 1.2 : 2.1 + Math.random() * 1.5) * B.dc.think * Math.max(0.7, 1 - ((B.stage||1)-1) * 0.05);   // v75 상대 공격 빈도 확 낮춤
  if (e.seen === false && Math.random() < 0.7) return;   // 숨어 있는 날 찾는 중엔 허공에 덜 쏘아요
  // 목표: 플레이어 70% · 내 건물 30%
  const myB = aliveBuildings('player');
  let tgt = (B.player.alive && e.seen !== false) ? unitTarget(B.player, 'player') : null;
  if ((!tgt || Math.random() < 0.3) && myB.length) tgt = buildingTarget(myB[Math.floor(Math.random() * myB.length)]);
  if (!tgt) return;
  const td = tgt.pos.clone().setY(0).distanceTo(e.pos);
  const usable = [];
  B.botSkills.forEach((sk, i) => {
    if (B.botCds[i] > 0) return;
    if (e.ki < (KI_COST[i] ?? 50)) return;
    if (sk.kind === 'blackhole' && (B.time > CFG.timeLimit - 20 || Math.random() > 0.35)) return;
    if (sk.kind === 'whirl' && td > sk.splash + (tgt.kind === 'building' ? tgt.b.radius : 0.5)) return;
    if (sk.kind === 'slam' && td > sk.range + (tgt.kind === 'building' ? tgt.b.radius : 2)) return;
    if (td > (sk.range || 60) || dist3d(e, B.player) > 100 && !THROWN_KEYS.has(sk.key)) return;   // v66 먼 거리 소환·즉발 금지
    usable.push(i);
  });
  if (!usable.length) {
    // 쿨타임이 아니라 기 때문에 못 쓰는 거면 기를 모아요
    const lowKi = B.botSkills.some((sk, i) => B.botCds[i] <= 0 && e.ki < (KI_COST[i] ?? 50) && (sk.kind !== 'whirl' && sk.kind !== 'slam' || td < (sk.range || 8) + 4));
    if (lowKi && e.ki < 18) { e.gather = true; B.vfx.ring(e.pos.clone().setY(0.08), 0xffc0a0, 2.0, 0.6); }
    return;
  }
  const i = usable.slice().sort((a,b2)=>{const sa=B.botSkills[a],sb=B.botSkills[b2];const score=s=>(s.dmg||0)*(B.player.hp<B.player.max*0.35?1.4:1)+(td<7&&s.splash>4?18:0)+(Math.random()*22);return score(sb)-score(sa);})[0];
  const sk = B.botSkills[i];
  spendKi(e, KI_COST[i] ?? 50);
  B.botCds[i] = sk.cd * (B.skyClash ? 0.95 : 1);   // v75 하늘 적 쿨타임 거의 그대로   // 같은 스킬 쿨타임 규칙은 AI도 동일
  // 기 모으는 시간: 큰 기술일수록 길어요(0.7~1.6초)
  const dur = (B.skyClash ? 0.9 : 1) * (sk.kind === 'blackhole' ? 1.6 : sk.kind === 'meteor' || sk.kind === 'slam' ? 1.2 : isChargeKey(sk.key) && Math.random() < 0.45 ? 0.9 + Math.random() * 0.5 : 0.7 + Math.random() * 0.5);   // AI도 가끔 불꽃·얼음 풀차징
  e.chg = { i, sk, tgt, t: 0, dur };
  // ⚠️ 적 예고: 붉은 링+집중선+목표 자리 붉은 원 — 화려하지만 피할 수 있게 색으로 구분해요
  B.vfx.ring(e.pos.clone().setY(0.08), 0xff3b4e, 2.6, dur);
  if (B.vfx.focusLines) B.vfx.focusLines(e.pos.clone().add(V(0, 1.4 + e.air, 0)), 0xff3b4e, 3.2, Math.min(0.7, dur));
  if (tgt && tgt.pos) B.vfx.ring(tgt.pos.clone().setY(0.09), 0xff3b4e, Math.max(1.6, (sk.splash || 3) * 0.8), dur);
  if ((sk.dmg || 0) >= 55) toast(`⚠️ ${foeName()} ${sk.kr || '큰 기술'} 준비 중! 대쉬·결계로 피해요`, 1300);
  if (tgt.kind === 'building' && Math.random() < 0.6) toast(`⚠️ AI가 ${tgt.b.name}을 노려요!`, 1000);
}

/* ══════════════════════ 👥 온라인 1:1 ══════════════════════
   · 팟 게임 방(Supabase)과 같은 연결로, 배틀만의 채널 'mb:<경기 id>' 를 따로 열어요.
   · 상대 화면은 거울처럼 뒤집혀 있어요(z → -z). 그래서 보낼 때 z를 뒤집고, 건물 id의 _p/_e를 바꿔요.
   · 맞은 쪽이 정해요: 내 체력·내 건물·내 쪽 엄폐물은 내 화면이 정하고, 상대 것은 상대가 알려 줘요.
     그래서 내 화면에서 피했으면 정말 피한 거예요(늦게 와도 억울하지 않게).
   · 상대 기술은 받은 '겨눈 자리' 그대로 내 화면에서 다시 쏴요(같은 모양·같은 경고 원).
   · 8초 넘게 소식이 없거나 상대가 나가면 AI가 이어받아요 — 게임이 멈추지 않게. */
const NET_SEND = 1 / 12, NET_LOST = 15000, NET_WAIT = 30000;   // 끊김 판정 15초 + 재연결 시도
function netSend(m) {
  const N = B.net;
  if (!N || !N.ch || !N.sub || (N.fallback && m.k !== 'bye')) return;
  if (['c','d','zap','e'].includes(m.k) && m.q === undefined) N.seq = (N.seq || 0) + 1; m.q = N.seq;   // 순서 번호
  try { N.ch.send({ type: 'broadcast', event: 'm', payload: Object.assign({ f: N.me }, m) }); } catch (e) { }
}
function netTenEvent(key, cp) {
  const m = { k: 'e', s: key, a: [+cp.x.toFixed(2), 0, +(-cp.z).toFixed(2)], x: +B.player.pos.x.toFixed(2), z: +(-B.player.pos.z).toFixed(2) };
  netSend(m);
  const q = m.q; setTimeout(() => { if (netOn()) netSend({ ...m, q }); }, 380);   // 재전송 1회 (수신 쪽 중복 제거)
}
function netReplayTen(key, a) {
  const E = B.enemy, P = B.player;
  if (B.over || !E.alive) return;
  const sk = SKILL_BY_KEY[key] || { dmg: 30, splash: 8, glow: 0xffffff, kr: key, em: '✨' };
  const c = V(a[0], 0, a[2]);
  E.castT = 0.45;
  if (key !== 'barrier') { const rd = c.clone().sub(E.pos).setY(0); if (rd.lengthSq() > 0.01) recoilUnit(E, rd.normalize(), key === 'domain' ? 1.6 : 1.0); }   // 🌐 온라인 상대 반동도 내 화면에 보여요
  toast(`${sk.em || '✨'} 상대 ${sk.kr}!`, 1100);
  B.vfx.cleanFx && B.vfx.cleanFx(c, sk.glow || 0xffffff, CLEAN_MODE[key] ?? 0, 1.6);
  if (key === 'barrier') { E.ward = (BARRIER.dur || 3.5); B.vfx.ring(E.pos.clone().setY(0.1), 0x57b6ff, 3.6, 0.6); return; }
  const hit = () => {
    if (!P.alive) return;
    if (Math.hypot(P.pos.x - c.x, P.pos.z - c.z) <= (sk.splash || 8) + 1.5) {
      if (GROUND_KEYS.has(key) && isAirborne(P)) { dmgText(P.pos.clone().add(V(0, 2.1, 0)), '🪽 공중 회피!', '#dff6ff', true); return; }
      damageUnit('player', Math.round(sk.dmg || 30), 'bot');
      if (B.wardOn || barrierActive()) blockPush(P, sk, c, 1.1); else knockUnit(P, sk, 1.1, c);
    }
    B.vfx.explosion && B.vfx.explosion(c.clone().add(V(0, 1, 0)), sk.glow || 0xffffff, 1.3);
    shake(0.55); buzz(HAPTIC.heavy);
  };
  if (key === 'kon' && B.vfx.konFox) B.vfx.konFox(c, 7, { onHit: hit });
  else if (key === 'voidgrip' && B.vfx.voidGrip) B.vfx.voidGrip(c, 3, { onHit: hit });
  else if (key === 'sinkhole' && B.vfx.sinkhole) B.vfx.sinkhole(c, 7, { onHit: hit });
  else if (key === 'bigslash' && B.vfx.bigSlash) B.vfx.bigSlash(c, 8, { onHit: hit });
  else if (key === 'aptdrop' && B.vfx.aptDrop) B.vfx.aptDrop(c, 8, { onHit: hit });
  else if (key === 'tidal' && B.vfx.tidalWave) B.vfx.tidalWave(c, 9, { onHit: hit });
  else if (key === 'runebeam' && B.vfx.runeBeam) B.vfx.runeBeam(c, 7.5, { onHit: hit });
  else if (key === 'firewave' && B.vfx.fireWave) B.vfx.fireWave(c, 9.5, { onHit: hit });
  else if (key === 'terra' && B.vfx.terraSplit) B.vfx.terraSplit(c, 10, { onHit: hit });
  else if (key === 'domain') { const cls = B.foeCls || 'mage'; if (cls === 'archer' && B.vfx.domainArcher) B.vfx.domainArcher(c, 11, { onHit: hit, onEnd: () => {} }); else if (cls === 'warrior' && B.vfx.domainWarrior) B.vfx.domainWarrior(c, 11, { onHit: hit, onEnd: () => {} }); else if (B.vfx.domainSkull) B.vfx.domainSkull(c, 11, { onBite: hit, onEnd: () => {} }); else setTimeout(hit, 900); }
  else setTimeout(hit, 420);
}
function swapId(id) { return /_p$/.test(id) ? id.slice(0, -2) + '_e' : /_e$/.test(id) ? id.slice(0, -2) + '_p' : id; }
function netConnect() {
  const N = B.net, F = window.FarmNet;
  const sb = F && F.client && F.client();
  if (!sb || !N.match) { netFallback('온라인에 연결하지 못했어요 · AI와 할게요'); return; }
  N.me = (F.me && F.me()) || ('m' + Math.random().toString(36).slice(2, 8));
  N.openAt = performance.now();
  N.ch = sb.channel('mb:' + N.match, { config: { broadcast: { self: false } } });
  N.ch.on('broadcast', { event: 'm' }, (msg) => safe('netrx', () => netRecv(msg && msg.payload)));
  N.ch.subscribe((st) => {
    if (st === 'SUBSCRIBED') { N.sub = true; N.hiT = 0; }
    else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') { N.sub = false; if (!N.started && (N.reconN || 0) >= 2) netFallback('온라인 연결이 끊겼어요 · AI와 할게요'); else N.rxAt = Math.min(N.rxAt || performance.now(), performance.now() - 6500); }
  });
  paintNetWait();
}
function paintNetWait() {
  const N = B.net, w = el('mb-wait');
  if (!w) return;
  const on = !!(N && !N.fallback && !N.started && B.open);
  w.classList.toggle('on', on);
  if (on) w.textContent = `👥 ${N.peerNick || '친구'}님을 기다리는 중… ${Math.max(0, Math.ceil((NET_WAIT - (performance.now() - (N.openAt || performance.now()))) / 1000))}초`;
}
function netBegin() {
  const N = B.net;
  if (N.started) return;
  N.started = true; N.rxAt = performance.now();
  resetMatch();
  el('mb-over').classList.remove('on');
  paintNetWait();
  toast(`⚔️ ${foeName()}님과 대결 시작! 내 화면에서 피하면 정말 피한 거예요`, 2600);
}
function netFallback(why) {
  const N = B.net;
  if (!N || N.fallback) return;
  if (N.ch && N.sub) netSend({ k: 'bye' });
  N.fallback = true;
  try { const F = window.FarmNet, sb = F && F.client && F.client(); if (sb && N.ch) sb.removeChannel(N.ch); } catch (e) { }
  N.ch = null;
  const wasStarted = N.started;
  B.enemy.nextCast = 1.5; B.enemy.ward = 0; B.botLeap = null;
  el('mb-top').querySelector('.mb-hpwrap.e .mb-name').textContent = `${foeIcon()} ${foeName()}`;
  el('mb-foeplate').querySelector('b').textContent = `${foeIcon()} ${foeName()}`;
  paintNetWait();
  if (!wasStarted && B.ready) resetMatch();
  toast(`🤖 ${why}`, 2600);
  B.hudDirty = true;
}
function netLeave() {
  const N = B.net;
  if (!N) return;
  if (!N.fallback) netSend({ k: 'bye' });
  try { const F = window.FarmNet, sb = F && F.client && F.client(); if (sb && N.ch) sb.removeChannel(N.ch); } catch (e) { }
  N.ch = null; N.fallback = true;
  B.net = null;
  paintNetWait();
}
function netCast(sk, power, aim, tgt, chargeLv = 0) {
  netSend({
    k: 'c', s: sk.key, p: +clamp(power, 0, 1).toFixed(2), ch: +clamp(chargeLv, 0, 1).toFixed(2),
    a: [+aim.x.toFixed(2), +aim.y.toFixed(2), +(-aim.z).toFixed(2)],
    t: tgt && tgt.kind === 'unit' ? 'u' : 'b',
    x: +B.player.pos.x.toFixed(2), z: +(-B.player.pos.z).toFixed(2),
  });
}
function netStep(dt) {
  const N = B.net;
  if (!N || N.fallback || !N.ch) return;
  const now = performance.now();
  if (!N.started) {
    N.hiT -= dt;
    if (N.sub && N.hiT <= 0) { N.hiT = 0.5; netSend({ k: 'hi', cls: B.cls, c: B.colorIdx, host: !!N.host }); }
    N.waitT = (N.waitT || 0) - dt;
    if (N.waitT <= 0) { N.waitT = 1; paintNetWait(); }
    if (now - N.openAt > NET_WAIT) netFallback('친구가 들어오지 않아서 AI와 할게요');
    return;
  }
  N.hbT = (N.hbT || 0) - dt;
  if (N.hbT <= 0) { N.hbT = 2; netSend({ k: 'hb', seq: N.seq || 0 }); }   // 하트비트 2초
  if (now - N.rxAt > 6000 && now - (N.reconAt || 0) > 5000 && (N.reconN || 0) < 3) {   // 재연결 시도
    N.reconAt = now; N.reconN = (N.reconN || 0) + 1;
    toast('👥 친구 연결이 약해요 — 다시 연결 중…', 1600);
    try { const F = window.FarmNet, sb = F && F.client && F.client(); if (sb && N.ch) { sb.removeChannel(N.ch); N.sub = false; netConnect(); } } catch (e) { }
  }
  if (now - N.rxAt > NET_LOST) { netFallback('친구 연결이 끊겨서 AI가 이어받아요'); return; }
  // 내 상태(10~12번/초) — 체력이 바뀌면 sendT=0이 되어 바로 가요
  N.sendT -= dt;
  if (N.sendT <= 0) {
    N.sendT = NET_SEND;
    const P = B.player;
    netSend({
      k: 's', x: +P.pos.x.toFixed(2), z: +(-P.pos.z).toFixed(2), a: +P.air.toFixed(2),
      hp: Math.round(P.hp), w: B.wardOn ? 1 : 0,
    });
  }
  // 내가 정하는 건물 체력: 바뀐 것만 0.25초마다, 전부는 2초마다(빠진 소식 메우기)
  N.bT = (N.bT || 0) - dt; N.allT = (N.allT || 0) - dt;
  if (N.bT <= 0) {
    N.bT = 0.25;
    const all = N.allT <= 0;
    if (all) N.allT = 2;
    const l = [];
    for (const b of B.buildings) if (mineAuth(b) && (all || N.sent[b.id])) l.push([swapId(b.id), Math.round(b.hp)]);
    N.sent = {};
    if (l.length) netSend({ k: 'b', l });
  }
  // 상대 움직임은 받은 자리로 부드럽게
  const E = B.enemy;
  if (N.tgt && E.alive && !E.dash && !(B.botLeap && B.botLeap.u === E)) {
    const k = Math.min(1, dt * 12);
    E.pos.x += (N.tgt.x - E.pos.x) * k;
    E.pos.z += (N.tgt.z - E.pos.z) * k;
    if (!(B.botLeap && B.botLeap.u === E)) E.air += (N.tgt.a - E.air) * k;
    if (Math.hypot(N.tgt.x - E.pos.x, N.tgt.z - E.pos.z) > 9) { E.pos.x = N.tgt.x; E.pos.z = N.tgt.z; }
  }
}
function netRecv(m) {
  const N = B.net;
  if (!m || !N || N.fallback || m.f === N.me) return;
  if (N.peer && m.f && m.f !== N.peer && m.k !== 'hi') return;
  N.rxAt = performance.now(); N.reconN = 0;
  if (m.q !== undefined) { N.seen = N.seen || new Set(); if (N.seen.has(m.q)) return; N.seen.add(m.q); if (N.seen.size > 300) N.seen = new Set([...N.seen].slice(-150)); }   // 중복 제거
  const E = B.enemy;
  switch (m.k) {
    case 'hi':
      if (!N.peer) N.peer = m.f;
      if (m.f !== N.peer) return;
      if (N.host) { netSend({ k: 'go' }); if (!N.started) netBegin(); }
      return;
    case 'go':
      if (!N.peer) N.peer = m.f;
      if (!N.started) netBegin();
      return;
    case 'bye':
      netFallback(`${N.peerNick || '친구'}님이 나갔어요 · AI가 이어받아요`);
      return;
    case 'again':
      el('mb-over').classList.remove('on'); resetMatch(); toast('⚔️ 친구가 한 판 더! 다시 시작', 1500);
      return;
  }
  if (m.k === 'hb') return;
  if (!N.started) return;
  switch (m.k) {
    case 'e': {
      const a = Array.isArray(m.a) ? m.a.map(Number) : null;
      if (!a || a.some((v) => !Number.isFinite(v))) return;
      if (Number.isFinite(+m.x) && Number.isFinite(+m.z)) { E.pos.x = +m.x; E.pos.z = +m.z; }
      netReplayTen(m.s, a);
      return;
    }
    case 's': {
      const x = +m.x, z = +m.z;
      if (!Number.isFinite(x) || !Number.isFinite(z)) return;
      N.tgt = { x, z, a: Math.max(0, +m.a || 0) };
      E.ward = m.w ? 1 : 0;
      const hp = clamp(+m.hp, 0, E.max);
      if (Number.isFinite(hp) && hp !== E.hp) { E.hp = hp; B.hudDirty = true; }
      if (E.hp <= 0 && E.alive) {
        E.alive = false;
        B.vfx.explosion(E.pos.clone().add(V(0, 1, 0)), 0xff9a9a, 1.6);
        E.obj.visible = false;
        Sfx.boom(); shake(1);
        toast(`🏆 ${foeName()}님을 쓰러뜨렸어요!`, 2000);
        checkEnd();
      }
      return;
    }
    case 'c': {
      if (B.over || !E.alive) return;
      const sk = B.botSkills.find((s) => s.key === m.s) || SKILL_BY_KEY[m.s];
      const a = Array.isArray(m.a) ? m.a.map(Number) : null;
      if (!sk || !a || a.some((v) => !Number.isFinite(v))) return;
      if (Number.isFinite(+m.x) && Number.isFinite(+m.z)) { E.pos.x = +m.x; E.pos.z = +m.z; }
      const aimV = V(a[0], a[1], a[2]);
      const tgt = m.t === 'u' ? unitTarget(B.player, 'player') : { kind: 'building', pos: aimV.clone(), id: '' };
      castSkill('bot', sk, clamp(+m.p || 0.6, 0, 1), tgt, { aim: aimV, charge: clamp(+m.ch || 0, 0, 1) });   // 상대 화면에도 같은 차징 크기
      return;
    }
    case 'd': {
      const x = +m.x, z = +m.z;
      if (!Number.isFinite(x) || !Number.isFinite(z)) return;
      E.dashCd = 0; E.dash = null;
      dash('bot', { x, z });
      return;
    }
    case 'zap': {   // 친구가 쓴 기본 전격
      if (B.over || !E.alive) return;
      const a = Array.isArray(m.a) ? m.a.map(Number) : null;
      const pw = clamp(+m.p || 0.4, 0, 1);
      const from = E.pos.clone().add(V(0, 1.12 + E.air, 0));
      const aim = a && a.every((v) => Number.isFinite(v)) ? V(a[0], a[1], a[2]) : aimPoint(unitTarget(B.player, 'player'), E.pos);
      const skz = { key: 'zap', kr: '기본 전격', kind: 'zap', vis: 'orb', dmg: Math.round(BASIC.base + BASIC.per * pw), splash: BASIC.splash + 1.1 * pw, bld: 0.35, col: 0xffd0d0, glow: 0xff9a9a, size: 0.32 + 0.2 * pw, speed: BASIC.speed, range: BASIC.range * 1.3 };
      fly('bot', skz, from, aim, (pos) => {
        B.vfx.zap(pos, 0xffb0b0, 0.4 + pw);
        B.arena.groundHit(pos.x, pos.z, 0.9 + pw * 0.8, 0.35 + pw * 0.5);
        impact(pos.setY(1), skz, 1, 'bot', 0.45 + pw * 0.55);
      }, { style: 'orb', noExtend: true, hitR: 0.9, speed: skz.speed });
      return;
    }
    case 'r': {   // 친구 결계가 내 공격 일부를 되돌려 보냈어요
      const d = clamp(+m.d || 0, 0, 60);
      if (!d) return;
      const w = B.wardOn; B.wardOn = false;
      hitPlayer(d, true);
      B.wardOn = w;
      if (w) paintWard();
      return;
    }
    case 'b': {
      if (!Array.isArray(m.l)) return;
      for (const it of m.l.slice(0, 40)) {
        if (!Array.isArray(it)) continue;
        const b = B.buildings.find((q) => q.id === it[0]);
        const hp = +it[1];
        if (!b || mineAuth(b) || !Number.isFinite(hp)) continue;
        if (!b.alive) continue;
        b.hp = clamp(hp, 0, b.max || b.hp);
        if (b.hp <= 0) {
          B.arena.collapse(b);
          B.vfx.debris(V(b.x, 1, b.z), 0xc7b299, 26);
          Sfx.crash(); shake(0.8);
          if (!b.cover) toast(`💥 ${b.name} 무너뜨렸어요!`, 1500);
          if (B.lockId === b.id) B.lockId = '';
          checkEnd();
        }
      }
      B.hudDirty = true;
      return;
    }
  }
}

/* ══════════════════════ 승패 ══════════════════════ */
function checkEnd() {
  if (B.over || B.practice) return;   // 🎯 연습장은 승패 없음
  if (!B.enemy.alive) { if(B.story){ const hp=Math.round(B.player.hp/B.player.max*100); finish('win',`${foeName()} 격파!`); setTimeout(()=>window.PotStory&&window.PotStory.clearChapter(B.story,hp),1100); return; } return netOn() ? finish('win', `${foeName()}를 쓰러뜨렸어요`) : nextStage(`${foeName()} 격파!`); }
  if (!B.player.alive) return finish('lose', `${B.stage||1}단계에서 쓰러졌어요`);
  if (!B.skyClash && !aliveBuildings('enemy').length) return netOn() // v69 하늘은 건물 승패 없음 ? finish('win', `적 진영 ${B.buildings.filter((b) => b.side === 'enemy').length}채를 모두 부쉈어요`) : nextStage('적 진영 전부 파괴!');
  if (!B.skyClash && !aliveBuildings('player').length) return finish('lose', '내 진영이 모두 무너졌어요');
}

function finish(kind, why) {
  if (B.over) return;
  B.over = true; B.result = kind;
  el('mb-over-em').textContent = kind === 'win' ? '🏆' : '💔';
  el('mb-over-title').textContent = kind === 'win' ? '승리!' : '패배…';
  const left = Math.round((B.player.hp / B.player.max) * 100);
  const enemyLeft = Math.round((B.enemy.hp / B.enemy.max) * 100);
  const total = B.buildings.filter((b) => b.side === 'enemy').length;
  el('mb-over-sub').textContent = `${why} · 남은 체력 나 ${left}% / ${netOn() ? '친구' : 'AI'} ${enemyLeft}% · 부순 적 건물 ${total - aliveBuildings('enemy').length}/${total}`;
  // 무너지는 장면을 잠깐 보여 주고 결과 창
  setTimeout(() => { if (B.open && B.over) el('mb-over').classList.add('on'); }, 900);
  if (kind === 'win') { Sfx.win(); polishRecord('wins', 1);
    if (B.hero && B.hero.userData.motion) { B.hero.userData.motion.emotion = 'victory'; B.hero.userData.motion.emotionAt = performance.now() * 0.001; } } else Sfx.lose();
  markArmed(-1);
}

/* ══════════════════════ HUD (초당 10번만 DOM을 고쳐요) ══════════════════════ */
function updateHud(force = false) {
  if (!el('mb') || !B.player) return;
  const t = performance.now();
  if (!force && (!B.hudDirty && t - B.hudT < 250)) return;
  if (!force && t - B.hudT < 100) return;
  B.hudT = t; B.hudDirty = false;
  const nB = B.buildings.filter((b) => b.side === 'player').length;
  const pw = el('mb-top').querySelector('.mb-hpwrap.p');
  pw.querySelector('.mb-name').textContent = `${CLASS_EM[B.cls]} ${CLASS_LABEL[B.cls]} (나)`;
  pw.querySelector('.mb-hp>i').style.width = (B.player.hp / B.player.max * 100) + '%';
  pw.querySelector('.mb-hp>b').textContent = `${Math.max(0, Math.round(B.player.hp))} / ${B.player.max}`;
  pw.querySelector('.mb-ki>i').style.width = (B.player.ki / KI.max * 100) + '%';
  pw.querySelector('.mb-ki>b').textContent = `⚡ 기 ${Math.floor(B.player.ki)} ${'◆'.repeat(kiCells())}${'◇'.repeat(4 - kiCells())}${B.player.kiCombo > 0 ? ` · 연속 ${B.player.kiCombo}회` : ''}`;
  paintDomainBtn();
  const tired = isTired(B.player);
  pw.querySelector('.mb-ki').classList.toggle('tired', tired);
  pw.querySelector('.mb-sub').classList.toggle('tired', tired);
  pw.querySelector('.mb-sub').textContent = tired
    ? '😮‍💨 탈진 — 숨 고르는 중'
    : `❤ ${Math.max(0, Math.round(B.player.hp))}/${B.player.max} · 🏠 ${aliveBuildings('player').length}/${nB}`;
  const ew = el('mb-top').querySelector('.mb-hpwrap.e');
  ew.querySelector('.mb-hp>i').style.width = (B.enemy.hp / B.enemy.max * 100) + '%';
  ew.querySelector('.mb-hp>b').textContent = `${Math.max(0, Math.round(B.enemy.hp))} / ${B.enemy.max}`;
  const ek = ew.querySelector('.mb-ki'); ek.classList.toggle('hide', netOn());
  ek.querySelector('i').style.width = ((B.enemy.ki ?? 0) / KI.max * 100) + '%';
  ek.querySelector('b').textContent = `⚡ 기 ${Math.floor(B.enemy.ki ?? 0)}`;
  const etired = isTired(B.enemy);
  ek.classList.toggle('tired', etired);
  ew.querySelector('.mb-sub').textContent = etired
    ? '😮‍💨 탈진 — 기회예요!'
    : `❤ ${Math.max(0, Math.round(B.enemy.hp))}/${B.enemy.max} · 🏠 ${aliveBuildings('enemy').length}/${nB}`;
  const mm = Math.floor(Math.max(0, B.time) / 60), ss = Math.max(0, Math.floor(B.time % 60));
  el('mb-timer').textContent = `${mm}:${String(ss).padStart(2, '0')}`;
  const tn = B.target ? (B.target.kind === 'unit' ? foeName() : B.target.kind === 'point' ? '🎯 수동 조준 (👁 초점 없음)' : B.target.b.name) : '—';
  el('mb-obj').textContent = B.practice ? `🎯 연습 표적 ${tn} · 남은 건물 ${aliveBuildings('enemy').length}/${B.buildings.filter((b) => b.side === 'enemy').length} · 🌑5 🦊6 🕳️7 🗡️8` : `🏰 ${B.stage||1}단계 ${stageForm().em} ${stageForm().name} · 🎯 ${tn} · 적을 쓰러뜨리면 다음 단계 · ${B.wardOn ? '🛡️ 결계 펴짐' : '🛡️ 대기'}`;
  // ✨ 통합 스킬 슬롯: 지금 고른 스킬의 쿨타임·기가 모자람만 보여 줘요
  const sl = el('mb-skill');
  if (sl) {
    const i = clamp(B.skillSlot | 0, 0, B.cds.length - 1);
    const cd = B.cds[i] || 0, off = cd > 0.02;
    sl.classList.toggle('off', off);
    const cdEl = sl.querySelector('.cd'); const txt = off ? cd.toFixed(1) : '';
    if (cdEl && cdEl.textContent !== txt) cdEl.textContent = txt;
    sl.classList.toggle('low', !canPaySkillKi(KI_COST[i] ?? 50, false));
    if (B.skBtns && B.skBtns._txt !== `${i}`) { renderSkillSlot(); B.skBtns._txt = `${i}`; }
  }
  const ml = el('mb-melee');
  if (ml) ml.classList.toggle('off', B.meleeCd > 0.02);
  el('mb-run')?.classList.toggle('on', !!B.player.running);
  el('mb-ward').classList.toggle('off', B.gcd > 0.02 && !B.wardOn);
  el('mb-find')?.classList.toggle('on', B.lockId === 'bot');
  const db = el('mb-dash');
  if (db) { const c = B.player.dashCd; db.classList.toggle('off', c > 0.02); db.querySelector('.cd').textContent = c > 0.02 ? c.toFixed(1) : ''; }
  paintSlowBtn();
  paintWard();
}

/* 차징 표시: 게이지 + 버튼 테두리 + 발밑 마법진 + 조준 원/포물선 (매 프레임) */
function stepBasicGauge() {
  const bb = el('mb-basic'); if (!bb) return;
  const hb = B.hands && B.hands.basicInfo ? B.hands.basicInfo() : null;
  const c = B.basicChg;
  let lv = 0, on = false;
  if (c && !B.over) { lv = clamp((performance.now() - c.t0) / (BASIC_CHG * 1000), 0, 1); on = true; }
  else if (hb) { lv = hb.level; on = true; }
  bb.classList.toggle('chg', on);
  bb.style.setProperty('--lv', lv.toFixed(3));
}

/* 차징 표시: 게이지 + 버튼 테두리 + 발밑 마법진 + 조준 원/포물선 (매 프레임) */
function stepCharge(dt) {
  const cs = B.player && B.player.alive && !B.over ? chargeState() : null;
  const box = el('mb-charge');
  if (!cs || cs.slot < 0) {
    if (B.chgShown) {
      B.chgShown = false; box && box.classList.remove('on', 'full');
      el('mb-skill')?.classList.remove('chg', 'full');
    }
    B.vfx && B.vfx.charge(dt, null);
    const _fol = B.hands && B.hands.followInfo ? B.hands.followInfo() : null;
    B.weave && B.weave.update(dt, { fp: B.fpK || 0, charging: !!B.sealPrep, key: B.sealPrep ? B.sealPrep.key : '', level: B.sealPrep ? 0.45 : 0,
      hand: _fol && _fol.on ? { on: true, x: _fol.x, y: _fol.y, spread: clamp(0.5 + (_fol.depth || 0) * 0.35, 0, 1) } : null,
      moving: !!(B.player && B.player.moving) });
    return;
  }
  const sk = B.skills[cs.slot];
  const tgt = currentTarget();
  const to = chargeAim(sk, tgt, cs.depth);
  const full = cs.level >= 0.999;
  B.vfx.charge(dt, { on: true, key: sk.key, fp: B.fpK || 0, from: B.player.pos.clone().setY(B.player.air), to, level: cs.level, col: sk.col, radius: sk.kind === 'whirl' ? sk.splash : Math.max(1.2, sk.splash * 0.8 * (isChargeKey(sk.key) ? chargeScale(cs.level).splash : 1)) });
  B.weave && B.weave.update(dt, { fp: B.fpK || 0, charging: true, key: sk.key, level: cs.level,
    hand: cs.src === 'hand' ? { on: true, x: cs.ax || 0, y: cs.ay || 0, spread: clamp(0.5 + (cs.depth || 0) * 0.35, 0, 1) } : null,
    moving: !!(B.player && B.player.moving) });
  if (full && !B.chgFull) { B.chgFull = true; buzz(12); Sfx.cast('thunder'); }
  if (!box) return;
  B.chgShown = true;
  box.classList.add('on'); box.classList.toggle('full', full);
  box.querySelector('i').style.transform = `scaleX(${cs.level.toFixed(3)})`;
  const dist = Math.round(Math.hypot(to.x - B.player.pos.x, to.z - B.player.pos.z));
  const far = clamp(cs.depth || 0, -1, 1);
  const dName = far > 0.34 ? '멀리 ⬆' : far < -0.12 ? '가까이 ⬇' : '보통 ↔';
  const lockOn = B.lockId === 'bot' && B.enemy && B.enemy.alive;
  const stageTxt = isChargeKey(sk.key) ? (full ? '풀차징!' : cs.level >= 0.62 ? '2단 ' : cs.level >= 0.25 ? '1단 ' : '') : '';
  const head = `☀️ ${sk.em} ${sk.kr} 준비 중 ${stageTxt}${full ? '풀차징!' : Math.round(cs.level * 100) + '%'}`; // v74 준비 표시
  if (box._h !== head) { box.querySelector('b').textContent = head; box._h = head; }
  const sub = cs.src === 'hand'
    ? `${lockOn ? '🎯 자동 조준 · ' : ''}거리 ${dist}m · 손 ${dName}${lockOn ? '' : ' · 손을 펴면 발동'}`
    : `거리 ${dist}m · 떼면 발동`;
  if (box._s !== sub) { box.querySelector('small').textContent = sub; box._s = sub; }
  const slb = el('mb-skill');
  if (slb) {
    const on = cs.slot === (B.skillSlot | 0);
    slb.classList.toggle('chg', on); slb.classList.toggle('full', on && full);
  }
}

/* ══════════════════════ 매 프레임 ══════════════════════ */
function resize() {
  if (!B.renderer || !B.camera) return;
  const w = window.innerWidth, h = window.innerHeight;
  if (B._rw === w && B._rh === h) { layoutHud(); return; }   // v61 같은 크기 재배치로 캔버스 깜빡임 방지
  B._rw = w; B._rh = h;
  B.renderer.setSize(w, h, false);
  B.camera.aspect = w / h;
  B.camera.updateProjectionMatrix();
  layoutHud();
}

/* 🔊 음소거 버튼 모양을 실제 상태와 맞춰요 */
/* 👆 에어 터치 클릭(기술연습 1단계): 손끝 커서 위치의 버튼을 터치 없이 눌러요 */
function airClick(nx, ny) {
  const root = el('mb'); if (!root) return null;
  const r = root.getBoundingClientRect();
  const x = r.left + nx * r.width, y = r.top + ny * r.height;
  const hit = document.elementFromPoint(x, y);
  const btn = hit && hit.closest ? hit.closest('button') : null;
  if (btn && root.contains(btn)) { btn.click(); B.airClicked = btn.id || btn.textContent.trim().slice(0, 20); toast('👆 에어 터치 · ' + (btn.textContent.trim().slice(0, 18) || '버튼'), 800); return B.airClicked; }
  return null;
}
function paintCalm() { const b = el('mb-calm'); if (b) b.textContent = Sfx.calmLabel(); if (B.vfx && B.vfx.setCalm) B.vfx.setCalm(Sfx.calm); }
function paintSound() {
  const b = el('mb-sound'); if (!b) return;
  const m = Sfx.muted;
  b.textContent = m ? '🔇 끔' : '🔊 소리';
  b.classList.toggle('off', m);
  b.setAttribute('aria-pressed', m ? 'false' : 'true');
  b.title = m ? '효과음 꺼짐 — 누르면 켜져요' : '효과음 켜기/끄기 (M)';
}

/* 🧭 HUD 배치: 상단 체력바 바로 아래에 나침반, 그 아래에 목표줄 — 화면 높이/폭이 달라도 자동으로
   (상단 바 높이가 기기마다 달라서 고정 px 대신 실제 높이를 재서 붙여요) */
function layoutHud() {
  const top = el('mb-top'), radar = el('mb-radar'), obj = el('mb-obj');
  if (!top || !radar || !obj) return;
  const bottom = top.getBoundingClientRect().bottom || 0;
  // ✋ 왼쪽 위 통합 컨트롤(✋ 버튼)이 차지하는 폭부터 — 나침반·목표 줄은 그 오른쪽에서 시작해 겹치지 않아요
  const hub = el('mb-hub');
  const gutter = Math.max(96, Math.round((hub ? hub.getBoundingClientRect().right : 96) + 14));
  const w = Math.max(150, Math.min(320, window.innerWidth - gutter * 2));
  radar.style.top = Math.round(bottom + 4) + 'px';
  obj.style.top = Math.round(bottom + 34) + 'px';
  if (B.practice) {   // 🎯 연습장: 나침반은 작게, 두 줄 패널+음성바는 상단 바 아래에 차례로 (겹침 방지)
    if (B.compass) B.compass.resize(Math.min(w, 240), 20);
    if (B.layoutPractice) B.layoutPractice(bottom);
  }
  obj.style.maxWidth = Math.max(150, window.innerWidth - gutter * 2) + 'px';
  // ✋ 버튼은 상단 바 바로 아래에 (바 높이가 기기마다 달라요)
  const col = el('mb-hubcol');
  if (col) col.style.top = Math.round(bottom + 2) + 'px';
  if (B.compass && !B.practice) B.compass.resize(w, 26);
}

/* 🧭 나침반 갱신 (초당 20번) — 은신 중엔 적 점을 숨겨요 */
function stepRadar(dt) {
  if (!B.compass || !B.player) return;
  B.radarT = (B.radarT || 0) - dt;
  if (B.radarT > 0) return;
  B.radarT = 0.05;
  const P = B.player, E = B.enemy;
  if (!E) return;
  const hidden = !!P.inside || !!B.inSmoke;
  B.compass.draw({
    yaw: B.camYaw, px: P.pos.x, pz: P.pos.z,
    enemy: { x: E.pos.x, z: E.pos.z, alive: E.alive, hidden },
    buildings: B.eBlds || [],
  });
}

function loop(now, gen = B.loopGen) {
  if (!B.open || gen !== B.loopGen) return;   // v61 중복 루프 가드(잔상·렉 방지)
  B.raf = requestAnimationFrame((t) => loop(t, gen));
  const raw = Math.max(0.001, (now - B.last) / 1000);
  B.last = now;
  if (B.paused || !B.ready) return;   // ⏸️ 백그라운드 일시정지
  B.frameMs = B.frameMs * 0.92 + Math.min(raw * 1000, 200) * 0.08;
  // ① 손 의도 처리 → ② 이동(실제 경과 시간, 작게 쪼개서) → ③ 나머지 게임 → ④ 그리기
  //    이동은 어떤 기술·손 인식·이펙트가 무거워도 '실제 시간'만큼 정확히 움직여요.
  drainIntents();
  const mdt = Math.min(raw, 0.25);
  const slowMo = battleSlowOn();
  const n = Math.max(1, Math.ceil(mdt / 0.034));
  for (let i = 0; i < n; i++) safe('move', () => moveStep(mdt / n * (slowMo ? 0.78 : performance.now() < (B.castSlowUntil || 0) ? 0.85 : 1))); // 플레이어는 덜 느리게
  const castSlow = performance.now() < (B.castSlowUntil || 0);   // 🎬 필살 슬로우 0.45초
  const slow = slowMo ? 0.26 : castSlow ? 0.38 : (B.hitstop > 0 ? 0.45 : 1); // 세상·투사체는 크게 느리게   // 시야 멈춤 방지: 예전 0.15배속은 연속 타격 시 화면이 멈춘 듯했음            // 큰 타격 순간 아주 잠깐 멈칫(이동은 그대로)
  B.hitstop = Math.max(0, B.hitstop - raw);
  safe('step', () => step(clamp(raw, 0.001, 0.05) * slow));
  safe('perf', () => autoQuality(raw));
  safe('motes', () => B.atmos && B.atmos.tick(raw, B.camera.position));
  B.renderer.render(B.scene, B.camera);
  safe('notouchDraw', drawNoTouch);
  fpsTick(now);
}

/* 📊 FPS 표시: 0.5초마다 실제 프레임 수를 세서 왼쪽 아래 작은 칸에 보여 줘요 (준비 창 '📊 FPS 보기' 또는 ?fps=1) */
const fpsM = { n: 0, t0: 0, el: null };
function fpsTick(now) {
  if (!B.showFps) return;
  if (!fpsM.el) fpsM.el = el('mb-fps');
  if (!fpsM.el) return;
  fpsM.n++;
  if (!fpsM.t0) fpsM.t0 = now;
  const dt = now - fpsM.t0;
  if (dt < 500) return;
  const fps = Math.round((fpsM.n * 1000) / dt);
  fpsM.n = 0; fpsM.t0 = now;
  B.fps = fps;
  fpsM.el.textContent = `${fps} fps · 화질 ${B.tier.label}${B.vfx && B.vfx.quality < B.tier.q ? '↓' : ''} · ${B.dpr.toFixed(2)}x`;
  fpsM.el.style.color = fps >= 50 ? '#9dffb0' : fps >= 30 ? '#ffe27a' : '#ff8a8a';
}

/* 🙌 노터치 피드백 — 귀여운 양손(둥근 손바닥+손가락 패드)이 도형을 따라 그려요. 캔버스 2D, 풀 재사용 */
function drawNoTouch() {
  const cv = el('mb-notouch'); if (!cv) return;
  const root = el('mb'); const W = root ? root.clientWidth : innerWidth, H = root ? root.clientHeight : innerHeight;
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, W, H);
  if (!B.noTouch) return;
  const st = B.noTouch.state();
  const hands = [st.left, st.right].filter(Boolean);
  if (!hands.length && !st.joy.active) return;
  const pt = (h) => ({ x: h.x * W, y: h.y * H });
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // 도형 가이드선 + 진행률
  if (st.candidate && st.left && st.right) {
    const a = pt(st.left), b = pt(st.right), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    ctx.strokeStyle = 'rgba(255,220,170,.55)'; ctx.lineWidth = 2; ctx.setLineDash([5, 7]); ctx.beginPath();
    if (st.candidate === 'triangle') { ctx.moveTo(cx, Math.min(a.y, b.y) - 70); ctx.lineTo(a.x, a.y + 30); ctx.lineTo(b.x, b.y + 30); ctx.closePath(); }
    else if (st.candidate === 'circle') ctx.arc(cx, cy, Math.max(46, Math.hypot(b.x - a.x, b.y - a.y) / 2), 0, Math.PI * 2);
    else if (st.candidate === 'cross') { ctx.moveTo(a.x, a.y - 55); ctx.lineTo(b.x, b.y + 55); ctx.moveTo(b.x, b.y - 55); ctx.lineTo(a.x, a.y + 55); }
    else { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
    ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 2.5; ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 9; ctx.beginPath();
    ctx.arc(cx, cy - 92, 26, -Math.PI / 2, -Math.PI / 2 + st.progress * Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(10,8,20,.72)'; const label = st.label || '';
    ctx.font = '700 15px system-ui'; const tw = ctx.measureText(label).width;
    ctx.shadowBlur = 0; ctx.beginPath(); ctx.roundRect(cx - tw / 2 - 11, cy - 142, tw + 22, 28, 14); ctx.fill();
    ctx.fillStyle = '#ffe9c9'; ctx.textAlign = 'center'; ctx.fillText(label, cx, cy - 123);
  }
  if (st.joy.active) {   // 조이스틱 기준점·기울기
    const ax = st.joy.ax * W, ay = st.joy.ay * H;
    ctx.strokeStyle = 'rgba(255,210,122,.65)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ax, ay, 54, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.arc(ax + st.joy.x * 54, ay + st.joy.z * 54, 15, 0, Math.PI * 2); ctx.fill();
    if (st.joy.dir) {   // 8방향 화살표 피드백: 지금 어느 방향으로 가는지 크게
      ctx.strokeStyle = 'rgba(255,211,77,.9)'; ctx.lineWidth = 2.5; ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 8; ctx.beginPath();
      ctx.moveTo(ax, ay); ctx.lineTo(ax + st.joy.x * 86, ay + st.joy.z * 86); ctx.stroke();
      ctx.fillStyle = 'rgba(10,8,20,.72)'; ctx.beginPath(); ctx.roundRect(ax - 34, ay - 104, 68, 40, 20); ctx.fill();
      ctx.fillStyle = '#ffd34d'; ctx.font = '900 26px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(st.joy.dir + ' ' + Math.round((st.joy.mag || 0) * 100) + '%', ax, ay - 75);
    }
  }
  // 손끝 점 2개 + 얇은 빛 선만 — 굵은 손 예시는 빼고 정해진 선 모양(글리프)이 완성되면 발동
  if (hands.length === 2) {
    const a = pt(hands[0]), b = pt(hands[1]);
    ctx.strokeStyle = 'rgba(255,240,210,.5)'; ctx.lineWidth = 1.5; ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (const h of hands) {
    const { x, y } = pt(h);
    ctx.shadowColor = '#ffd9a0'; ctx.shadowBlur = 12;
    ctx.fillStyle = '#fff3d9'; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,217,160,.8)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.stroke();
  }
  if (B.practice && st.air) {   // 👆 에어 터치 커서(연습장)
    const ax = st.air.x * W, ay = st.air.y * H;
    ctx.strokeStyle = st.air.pinch ? '#ffd34d' : 'rgba(255,255,255,.85)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ax, ay, st.air.pinch ? 10 : 16, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ax, ay, 3, 0, Math.PI * 2); ctx.fill();
  }
  if (st.lost) { ctx.fillStyle = 'rgba(10,8,20,.7)'; ctx.beginPath(); ctx.roundRect(W/2-150, 64, 300, 30, 15); ctx.fill(); ctx.fillStyle = '#ffe9c9'; ctx.font = '700 13px system-ui'; ctx.textAlign = 'center'; ctx.fillText('🔴 손을 놓쳤어요 · 버튼·음성으로도 돼요', W/2, 84); }
}

/* 이동: 조이스틱·키 + 밀려남(넉백) + 도약 — 카메라 기준 방향 */
function moveStep(dt) {
  const P = B.player;
  if (!P) return;
  // 꾹 누를 때만 '더 높이' — 톡 눌러서 켠 비행 모드는 flyMode가 맡아요
  P.flyHold = !!((B.flyBtn || B.flyKey || B.upBtn) && performance.now() - (B.flyDownAt || 0) >= 0 && (B.upBtn || performance.now() - (B.flyDownAt || 0) >= 280)) || !!B.handFly || performance.now() < (B.voiceFlyUntil || 0);   // 🪐 ▲ 버튼·음성 상승
  if (B.noTouchMove && B.noTouchMove.active && B.noTouchMove.vert) {   // 🙌 왼손 기울기 = 상승/하강
    if (B.noTouchMove.vert > 0) { P.flyMode = true; P.flyHold = true; }
    else { P.flyMode = false; P.flyHold = false; P.hoverT = 0; }
  }
  if (B.enemy && B.enemy.aimErr > 0) B.enemy.aimErr = Math.max(0, B.enemy.aimErr - dt * 1.5);
  if (B.basicCd > 0) B.basicCd = Math.max(0, B.basicCd - dt);
  if (B.leap) stepLeap(B.leap, dt, 'player');
  if (B.botLeap) stepLeap(B.botLeap, dt, 'bot');
  const mv = moveInput();
  {
    const yaw = B.camYaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = -fz, rz = fx;
    const chgOn = !!(B.chg || (B.hands && B.hands.on && B.hands.chargeInfo && B.hands.chargeInfo()) || B.meleeChg);
    P.running = !!(mv.moving && (B.runBtn || B.runKey) && !chgOn && !P.gather && !isTired(P) && P.air <= roofUnder(P) + 0.05);
    let tx = 0, tz = 0;
    if (mv.moving && !B.over && P.alive) {
      const altBoost = (1 + Math.min(0.85, P.air / 150)) * (P.air > 1 ? 1.5 : 1) * (B.skyClash ? 1.55 : 1)   // v65 하늘 속도 낮춰 조정 쉽게 * (P.inWater ? 0.45 : 1);   // v62 하늘 격돌 빠른 비행·수중 감속
      const top = CFG.playerSpeed * speedMult() * altBoost * (P.slowT > 0 ? 0.55 : 1) * (P.gather ? 0.5 : 1) * (chgOn ? 0.7 : 1) * (isTired(P) ? EXHAUST.slow : 1) * (P.running ? RUN.mult : 1);
      const mag = Math.min(1, Math.hypot(mv.x, mv.z) || 1);
      tx = (fx * -mv.z + rx * mv.x) * top * mag;
      tz = (fz * -mv.z + rz * mv.x) * top * mag;
      P.moveYaw = Math.atan2(tx, tz);
    } else P.moveYaw = null;
    if (!P.moveVel) P.moveVel = { x: 0, z: 0 };
    const _turn = (tx || tz) && (P.moveVel.x * tx + P.moveVel.z * tz) < 0;   // v83 무게감: 출발은 묵직하게, 방향 전환은 먼저 속도를 죽이고, 멈출 땐 미끄러지며 제동
    const accel = (tx || tz) ? (_turn ? 7.2 : (P.air > 1 ? 3.9 : 4.4)) : (P.air > 1 ? 3.2 : 5.0);
    const k = 1 - Math.exp(-dt * accel);
    P.moveVel.x += (tx - P.moveVel.x) * k;
    P.moveVel.z += (tz - P.moveVel.z) * k;
    P.pos.x += P.moveVel.x * dt;
    P.pos.z += P.moveVel.z * dt;
    P.speedNow = Math.hypot(P.moveVel.x, P.moveVel.z);
    { const inPond = Math.hypot(P.pos.x + 38, P.pos.z) < 11;   // v62 연못 입수
      if (inPond && P.air < 0.9) {
        if (!P.inWater) { P.inWater = true; if (B.vfx) { B.vfx.ring(P.pos.clone().setY(0.12), 0x9fe8ff, 2.6, 0.7); B.vfx.burst(P.pos.clone().add(V(0, 0.4, 0)), 0xbfeaff, 18, 0.7); } toast('💦 물에 들어갔어요 — 천천히 헤엄쳐요', 1200); }
        P.air += (0.55 + Math.sin(performance.now() * 0.004) * 0.12 - P.air) * Math.min(1, dt * 3);   // 부력
        if (P.speedNow > 1 && Math.random() < dt * 8 && B.vfx) B.vfx.burst(P.pos.clone().add(V(0, 0.25, 0)), 0xd8f4ff, 2, 0.4);
        P.wetUntil = performance.now() + 4000;
      } else if (P.inWater) { P.inWater = false; if (B.vfx) B.vfx.burst(P.pos.clone().add(V(0, 0.6, 0)), 0xbfeaff, 10, 0.6); }
      if (P.wetUntil && performance.now() < P.wetUntil && Math.random() < dt * 5 && B.vfx) B.vfx.burst(P.pos.clone().add(V((Math.random()-0.5)*0.8, P.air + 1.2, (Math.random()-0.5)*0.8)), 0x9fe8ff, 1, 0.45);   // 젖은 물방울
    }
    P.bank = clamp(((P.moveVel.x * rx + P.moveVel.z * rz) / 8), -0.45, 0.45);
    P.bob += dt * (P.speedNow > 0.4 ? 7 : 1.6);
    if (P.running && P.speedNow > 3 && Math.random() < dt * 10) B.vfx.burst(P.pos.clone().add(V((Math.random() - 0.5) * 0.6, 0.12, (Math.random() - 0.5) * 0.6)), 0xe8e2d0, 1, 0.35);
  }
  for (const u of [B.player, B.enemy]) {
    stepPhys(u, dt);
    if (u.capture) continue;   // 🌀 블랙홀에 잡힌 동안은 궤도를 따라 움직여요
    if (u.dash) {
      const D = u.dash;
      D.t += dt;
      const dashEase = Math.max(0.45, 1 - (D.t / D.dur) * 0.55);
      u.pos.x += D.vx * dashEase * dt; u.pos.z += D.vz * dashEase * dt;
      if (u === B.player && B.skyClash) { const mv2 = moveInput(); const rx2 = -Math.cos(B.camYaw), rz2 = Math.sin(B.camYaw); u.pos.x += rx2 * mv2.x * 14 * dt; u.pos.z += rz2 * mv2.x * 14 * dt; } if (D.vy) u.air = Math.max(0, Math.min(FLY.max, u.air + D.vy * dashEase * dt));
      if (D.t >= D.dur) { u.dash = null; B.vfx.dashTrail(D.from, u.pos.clone(), u === B.player ? 0xdff6ff : 0xffc8c8); }
    }
    if (u.kv.lengthSq() > 0.0004) {
      u.pos.addScaledVector(u.kv, dt);
      u.kv.multiplyScalar(Math.max(0, 1 - (u.phys && u.phys.down ? 1.5 : u.phys && u.phys.tier >= 1 ? 1.9 : u.stun > 0 ? 2.2 : 4.2) * dt));
    }
    const leaping = (B.leap && B.leap.u === u) || (B.botLeap && B.botLeap.u === u);
    if (!leaping && !(u === B.enemy && netOn())) stepFly(u, dt);
    limitPos(u.pos, u.air);
    // 🪜 단차 오르기: 낮은 발판은 걸어서 올라서요
    const led = ledgeUnder(u);
    if (led > u.air + 0.02 && led - u.air <= 0.95 && !u.flying && !u.flyHold && !u.kvY) u.air = led;
  }
}

/* 발밑 지지면(지붕·높은 구조물 꼭대기) 높이 — 이 위에 서면 그 높이로 착지해요 */
function roofUnder(u) {
  if (!u) return 0;
  let best = 0;
  for (const b of B.buildings) {
    if (!b.alive || !b.top || b.top < 0.4) continue;
    if (u.air < b.top - 0.5) continue;                    // 지붕보다 낮게 있으면 관계없어요
    if (Math.hypot(u.pos.x - b.x, u.pos.z - b.z) > (b.radius || 1) * 0.82) continue;
    if (b.top > best) best = b.top;
  }
  return best;
}
/** 단차: 걸어서 올라설 수 있는 낮은 발판의 높이 (1m 이하 턱) */
function ledgeUnder(u) {
  if (!u) return 0;
  let best = 0;
  for (const b of B.buildings) {
    if (!b.alive || !b.low || !b.top) continue;
    if (Math.hypot(u.pos.x - b.x, u.pos.z - b.z) > (b.radius || 1) * 0.8) continue;
    if (b.top > u.air + 0.95) continue;
    if (b.top > best) best = b.top;
  }
  return best;
}

/* 🪽 날기·🦘 점프
   · 점프: 위로 튀었다가 중력으로 내려와요(땅·지붕에서만 시작)
   · 비행 모드(톡): 순항 고도까지 올라 머물러요 · 꾹 누르면(flyHold) 최대 고도까지
   · 끄면 천천히 내려와요 · 기력이 다하면 저절로 내려와요
   · 🛬 착륙 버튼(landing): 빠른 속도로 곤바로 내려와 착지해요
   · 지붕·구조물 꼭대기(roofUnder)는 바닥처럼 딛고 설 수 있어요 — 고지대 점령!
   · 💥 넉백(kvY): 위로 떴다가 중력으로 떨어져 착지해요 */
function stepFly(u, dt) {
  // 💥 넉백 중: 비행 제어를 잠깐 놓고 중력에 맡겨요
  if (u.kvY && Math.abs(u.kvY) > 0.001) {
    const floor = roofUnder(u);
    u.air = Math.max(floor, u.air + u.kvY * dt);
    u.kvY -= KNOCK.g * dt;
    if (u.air <= floor + 0.001 && u.kvY < 0) {
      u.air = floor;
      if (u.kvY < -5.5) { const impactV = -u.kvY; u.kvY = -u.kvY * 0.22; groundBreak(u, clamp(impactV / 9, 0.6, 1.7)); }
      else { u.kvY = 0; u.flying = false; u.flyT = 0; u.land = 0.8; }
    }
    return;
  }
  // ⚡🦘 내려찍기: 빠르게 내리꽂다가 바닥에서 충격파
  if (u.slam) {
    const S = u.slam;
    S.t += dt;
    const k = Math.min(1, S.t / SLAM.dur);
    u.air = Math.max(S.floor, S.air0 * (1 - k * k));
    u.flying = false;
    if (Math.random() < dt * 30) B.vfx.burst(u.pos.clone().add(V(0, u.air + 0.2, 0)), 0xffd27a, 1, 0.35);
    if (k >= 1) { u.slam = null; u.air = S.floor; slamImpact(u); }
    return;
  }
  if (u.jumping) {
    if (u.jumpPend) { u.crouch = Math.max(0, (u.crouch || 0) - dt); if (u.crouch <= 0) { u.jumpPend = false; u.jv = JUMP.v; } return; }
    const floor = roofUnder(u);
    if (u.flyHold && u.energy > 0.02) u.jumping = false;   // 점프 중에 날기를 누르면 그대로 날아올라요
    else {
      u.air += u.jv * dt; u.jv -= JUMP.g * dt;
      if (u.air <= floor && u.jv < 0) {
        u.air = floor; u.jv = 0; u.jumping = false; u.land = 1;
        B.vfx.burst(u.pos.clone().add(V(0, floor + 0.1, 0)), 0xe8e2d0, 4, 0.35);
      }
      return;
    }
  }
  // 🛬 빠른 착륙 — 누르면 즉시 빠른 속도로 내려와요
  if (u.landing) {
    const floor = roofUnder(u);
    u.air = Math.max(floor, u.air - FLY.land * dt);
    u.flying = true;
    if (Math.random() < dt * 20) B.vfx.burst(u.pos.clone().add(V(0, u.air + 0.3, 0)), 0xdff6ff, 1, 0.3);
    if (u.air <= floor + 0.001) {
      u.air = floor; u.landing = null; u.flying = false; u.flyT = 0; u.land = 1; if ((B.skyClash || B.practice) && (u.skyT || 0) >= 1) u.skyCool = SKY_COOL; u.skyT = 0; u.skyForce = false;
      B.vfx.burst(u.pos.clone().add(V(0, floor + 0.1, 0)), 0xe8e2d0, 7, 0.55);
      if (u === B.player) { buzz(HAPTIC.tap); toast('🛬 착륙!', 700); }
    }
    return;
  }
  const sup = roofUnder(u);
  const skyRule = B.skyClash || B.practice;   // v75 하늘 체류 규칙(연습 포함)
  if (skyRule) {
    if (u.air > sup + 1) { u.skyT = (u.skyT || 0) + dt; if (u.skyT >= SKY_STAY && !u.skyForce) { u.skyForce = true; u.flyHold = false; u.flyMode = false; u.hoverT = 0; if (u === B.player) toast('☁️ 하늘 시간 끝 — 자동으로 내려와요', 1400); } }
    else if (u.skyCool > 0) u.skyCool = Math.max(0, u.skyCool - dt);
    if (u.air > SKY_CAP) u.air = SKY_CAP;
  }
  const can = u.alive && !B.over && u.energy > 0.02 && !(skyRule && (u.skyForce || u.skyCool > 0));
  const flyInput = !!(u.flyHold || u.flyMode);
  if (u._wasFly && !flyInput && can && u.air > sup + 1 && !(u === B.player && B.downBtn) && !u.landing) u.hoverT = Math.max(u.hoverT || 0, HOVER);   // v76 날개 떼도 6.5초 체공
  u._wasFly = flyInput;
  if (u.flyHold && can) u.hoverT = HOVER;
  else if (u.hoverT > 0 && (u.air <= sup + 0.3 || !can)) u.hoverT = 0;
  let target = !can ? sup : (u === B.player && B.downBtn) ? sup : u.flyHold ? FLY.max : u.flyMode ? Math.max(FLY.cruise, sup) : sup;
  if (skyRule) target = Math.min(target, SKY_CAP);
  if (B.skyClash && u === B.enemy && B.player && can) target = clamp(B.player.air + 4, 8, SKY_CAP);   // v75 상대는 내 고도 근처·상한 안
  if (can && !u.flyHold && !u.flyMode && !(u === B.player && B.downBtn) && u.hoverT > 0) { u.hoverT = Math.max(0, u.hoverT - dt); target = u.air; }   // v76 6.5초 정지 체공
  if (target > sup + 0.05 && u.air < target - 0.05) {
    const boost = 1 + Math.min(0.7, u.air / 170);   // v67 급상승 최대 약 58m/s
    const rapidUp = u === B.player && (B.upBtn || performance.now() < (B.voiceFlyUntil || 0));
    const wantVy = FLY.rise * boost * (u === B.player ? speedMult() : 0.55) * (rapidUp ? 1.35 : 1) * (u.air > target - 3 ? 0.6 : 1);
    u.vy = (u.vy || 0) + (wantVy - (u.vy || 0)) * (1 - Math.exp(-dt * (rapidUp ? 11 : 7)));
    u.air = Math.min(target, u.air + u.vy * dt);
    u.energy = Math.max(0, u.energy - FLY.drain * dt);
    u.flying = true; u.flyT += dt;
    if (Math.random() < dt * 16) B.vfx.burst(u.pos.clone().add(V(0, u.air + 0.2, 0)), u === B.player ? 0xdff6ff : 0xffd0d0, 2, 0.35);
  } else if (u.air > target + 0.05) {
    const wantVy = -(u.flying ? FLY.glide * (1 + Math.min(0.7, u.air / 170)) * ((u === B.player && B.downBtn) ? 1.9 : 1) * (u === B.player ? speedMult() : 0.55) : 2.6);
    u.vy = (u.vy || 0) + (wantVy - (u.vy || 0)) * (1 - Math.exp(-dt * ((u === B.player && B.downBtn) ? 11 : 7)));
    u.air = Math.max(target, u.air + u.vy * dt);   // v75 하강 복구(예전엔 주석에 먹혀 하늘 꼭대기에 남았어요)
    if (u.flying && target <= sup + 0.05) u.energy = Math.min(1, u.energy + FLY.airRegen * dt);
  } else if (target > sup + 0.05) {
    u.energy = Math.max(0, u.energy - FLY.hover * dt);   // 떠 있는 동안 아주 조금씩
    u.flying = true;
  }
  // 바닥(또는 지붕)에 닿았어요
  if (u.air <= sup + 0.001 && target <= sup + 0.05) {
    if (skyRule && ((u.skyT || 0) >= 1 || u.skyForce) && !(u.skyCool > 0)) { u.skyCool = SKY_COOL; if (u === B.player) toast('🛬 땅에서 4초 쉬면 다시 날 수 있어요', 1300); }
    u.skyT = 0; u.skyForce = false;
    u.air = sup; u.flying = false; u.flyT = 0;
    u.energy = Math.min(1, u.energy + FLY.regen * dt);
  }
  if (u.flyMode && u.energy <= 0.02) {
    u.flyMode = false;
    if (u === B.player) toast('🪽 기력이 다해서 내려와요', 1200);
  }
}

function stepLeap(L, dt, who) {
  L.t += dt;
  const k = Math.min(1, L.t / L.dur);
  L.u.pos.lerpVectors(L.from, L.to, k);
  L.u.air = Math.sin(k * Math.PI) * 2.6;
  if (k >= 1) {
    L.u.air = 0;
    if (who === 'player') B.leap = null; else B.botLeap = null;
    const c = L.u.pos.clone();
    const isP = L.who === 'player';
    B.vfx.slam(c, L.sk.splash, { ...L.sk, glow: isP ? L.sk.glow : 0xb80f2e });
    Sfx.crash();
    B.arena.blast(c.x, 0.6, c.z, L.sk.splash * 1.1, 1.3, null, 120);
    impact(c.clone().setY(0.8), L.sk, L.mul, L.who, 1.4);
  }
}

/* 카메라가 건물 지붕 속으로 들어가지 않게: 머리 → 카메라 사이를 가리는 건물이 있으면 당겨요 */
let _camRay = null;
const _camNear = [];
function camAvoid(look, camPos) {
  if (!_camRay) _camRay = new THREE.Raycaster();
  _camNear.length = 0;
  for (const b of B.buildings) {
    if (b.alive && b.mesh && Math.hypot(b.x - look.x, b.z - look.z) < b.radius + 14) _camNear.push(b.mesh);
  }
  if (!_camNear.length) return;
  const head = V(look.x, look.y + 1.2, look.z);
  const dir = camPos.clone().sub(head);
  const full = dir.length();
  if (full < 0.01) return;
  dir.divideScalar(full);
  _camRay.set(head, dir);
  _camRay.far = full;
  const hit = _camRay.intersectObjects(_camNear, false)[0];
  if (!hit) return;
  const d = Math.max(2.6, hit.distance - 0.5);
  camPos.copy(head).addScaledVector(dir, d);
  camPos.y += (full - d) * 0.35;   // 당긴 만큼 살짝 위로 — 위에서 내려다보게
}

/* 걸을 수 있는 곳: 투기장 + 진영 앞마당. 살아 있는 건물 안으로는 못 들어가요
   — 단, 문이 있는 집(hut·forge)은 출입구로 들어가 안쪽에 숨을 수 있어요 */
function limitPos(p, air = 0) {
  // 울타리 안 타원 — 🪐 높이 날수록 맵을 이리저리 넓게(최대 3.4배)
  const wide = 1 + Math.min(2.4, air / 70);
  const e = Math.hypot(p.x / (WALK_RX * wide), p.z / (WALK_RZ * wide));
  if (e > 1) { p.x /= e; p.z /= e; }
  p.z = clamp(p.z, -(FIELD_Z * wide - 2), FIELD_Z * wide - 2);
  for (const b of B.buildings) {
    if (!b.alive) continue;
    if (air > (b.top || 0) - 0.3) continue;        // 지붕위(그 높이)면 올라서서 지나가요 — 고지대 점령
    if (b.low && air > b.top - 0.95) continue;     // 낮은 단차는 걸어서 올라가요
    const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz), m = b.radius * 0.78 + 0.5;
    if (d >= m || d < 0.001) continue;
    if (b.enter) {
      if (d < (b.inner || 1.4)) continue;                                  // 🏠 안쪽은 자유롭게
      const along = dx * b.front.x + dz * b.front.z;                        // + = 문 쪽
      const side = Math.abs(dx * -b.front.z + dz * b.front.x);              // 문 폭 방향
      if (side < (b.doorHalf || 1)) {
        if (along > 0) continue;                                            // 앞문
        if (b.backDoor) continue;                                           // 뒷문 — 앞/뒤로 돌아 피해요
      }
    }
    p.x = b.x + dx / d * m; p.z = b.z + dz / d * m;
  }
  if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) p.set(0, 0, 0);
}

/* ══════════════════════ 🏠 집·건물 안으로 들어가 숨기 ══════════════════════ */
function hideTarget() {
  const P = B.player; if (!P) return null;
  for (const b of B.buildings) {
    if (!b.enter || !b.alive) continue;
    if (P.air > (b.top || 4) * 0.6) continue;
    if (Math.hypot(P.pos.x - b.x, P.pos.z - b.z) < (b.inner || 1.4) * 1.14) return b;
  }
  return null;
}
/** 문 앞에 왔나 (들어가면 숨을 수 있다는 안내) */
function doorNear() {
  const P = B.player; if (!P) return null;
  for (const b of B.buildings) {
    if (!b.enter || !b.alive) continue;
    const dx = P.pos.x - b.x, dz = P.pos.z - b.z, d = Math.hypot(dx, dz);
    if (d > b.radius * 1.05) continue;
    if (dx * b.front.x + dz * b.front.z > b.radius * 0.3) return b;
  }
  return null;
}
function stepHide(dt) {
  const P = B.player; if (!P || !B.ready) return;
  const b = hideTarget();
  if ((b || null) !== (P.inside || null)) {
    const prev = P.inside;
    P.inside = b || null;
    B.insideCam = !!P.inside;
    // 🏠 숨어 있는 동안 내 화면에서는 지붕·높은 벽이 사라져(커트어웨이) 밖이 환히 보여요
    if (B.arena && B.arena.setCut) B.arena.setCut(P.inside || null);
    if (P.inside) {
      Sfx.hide(true);
      toast(`🏠 ${P.inside.name} 안으로 숨었어요 · 지붕이 열려 밖이 보여요`, 2000);
      if (B.enemy) { B.enemy.seen = false; B.lastSeen = B.player.pos.clone(); B.enemy.searchT = SEARCH_T; B.enemy.peek = 0; B.enemy.foundIn = null; B.enemy.foundT = 0; }
      if (B.vfx) B.vfx.burst(P.pos.clone().add(V(0, 1.2, 0)), 0xbfe8ff, 8, 0.4);
      buzz(HAPTIC.tap);
    } else if (prev) {
      Sfx.hide(false);
      toast('🏠 밖으로 나왔어요 — 다시 눈에 띄어요', 1200);
      if (B.enemy) { B.enemy.seen = true; B.enemy.aimErr = 1; B.enemy.foundIn = null; B.enemy.foundT = 0; B.enemy.peek = 0; }
      // 나오는 순간의 시야를 자유 시선 기준으로 (카메라가 갑자기 돌아가지 않게)
      B.freeYaw = B.camYaw; B.lookYaw = 0; B.lookS = 0;
    }
    paintHide(); B.hudDirty = true;
  }
  const near = !P.inside && !!doorNear();
  if (near !== B.hideHint) { B.hideHint = near; paintHide(); }
  if (B.inSmoke !== B._smokeChip) { B._smokeChip = B.inSmoke; paintHide(); }
}
function paintHide() {
  const c = el('mb-hide'); if (!c) return;
  const P = B.player;
  if (P && P.inside) { c.textContent = '🏠 은신 중'; c.classList.add('on'); }
  else if (B.inSmoke) { c.textContent = '🌫️ 연막 속'; c.classList.add('on'); }
  else if (B.hideHint) { c.textContent = '🏠 들어가 숨기'; c.classList.add('on'); }
  else c.classList.remove('on');
}

function step(dt) {
  if (!B.over && !B.practice && !(netOn() && !B.net.started)) B.time = Math.max(0, B.time - dt);
  if (B.voidCd > 0) { B.voidCd = Math.max(0, B.voidCd - dt); if (B.practice && Math.random() < dt * 4) paintPractice(); }
  if (B.konCd > 0) { B.konCd = Math.max(0, B.konCd - dt); if (B.practice && Math.random() < dt * 4) paintPractice(); }
  if (B.sinkCd > 0) { B.sinkCd = Math.max(0, B.sinkCd - dt); if (B.practice && Math.random() < dt * 4) paintPractice(); }
  if (B.slashCd > 0) { B.slashCd = Math.max(0, B.slashCd - dt); if (B.practice && Math.random() < dt * 4) paintPractice(); }
  if (B.practice && B.player) B.player.ki = KI.max;   // 🎯 연습장은 기 걱정 없이 기술만 연습
  if (B.net) safe('net', () => netStep(dt));
  for (const u of [B.player, B.enemy]) {
    u.vel.lerp(V((u.pos.x - u.last.x) / dt, 0, (u.pos.z - u.last.z) / dt), Math.min(1, dt * 10));
    u.last.copy(u.pos);
    u.airV = lerp(u.airV || 0, (u.air - (u.lastAir ?? u.air)) / dt, Math.min(1, dt * 10));
    u.lastAir = u.air;
    if (u.inv > 0) u.inv = Math.max(0, u.inv - dt);
    if (u.slowT > 0) u.slowT = Math.max(0, u.slowT - dt);
    if (u.dashCd > 0) u.dashCd = Math.max(0, u.dashCd - dt);
    if (u.stun > 0) u.stun = Math.max(0, u.stun - dt);
    if (u.spinV) { u.spinA = (u.spinA || 0) + u.spinV * dt; u.spinV *= Math.max(0, 1 - 2.6 * dt); if (Math.abs(u.spinV) < 0.4) { u.spinV = 0; u.spinA = 0; } }   // 🌀 회전 감쇠
  }
  stepCharge(dt);
  safe('aim', () => updateAim(dt));
  if (B.zapCd > 0) B.zapCd = Math.max(0, B.zapCd - dt);
  safe('capture', () => stepCapture(dt));
  // 🌫️ 연막: 시간이 다하면 사라지고, 안에 있으면 초점이 풀려요
  for (let i = B.smokes.length - 1; i >= 0; i--) {
    const s = B.smokes[i];
    s.t += dt;
    if (s.t >= s.dur + 0.05) { try { s.fx && s.fx.dispose && s.fx.dispose(); } catch (e) { } B.smokes.splice(i, 1); }
  }
  B.inSmoke = !!smokeAt(B.player); // v67 연막에서도 초점 유지
  if (B.dizzy) { B.dizzy.t += dt; if (B.dizzy.t > B.dizzy.dur) B.dizzy = null; }
  // 🐾 때리기 모션: 스윙이 정점에 닿을 때 판정
  if (B.meleeCd > 0) B.meleeCd = Math.max(0, B.meleeCd - dt);
  if (B.melee) {
    const m = B.melee;
    m.t += dt;
    const at = m.dur * (m.heavy ? 0.55 : 0.45);
    if (!m.done && m.t >= at) { m.done = true; safe('melee', () => meleeHit(m)); }
    if (m.t >= m.dur) B.melee = null;
  }
  safe('hide', () => stepHide(dt));
  safe('basic', () => stepBasicGauge());
  safe('ki', () => stepKi(dt));
  safe('exhaust', () => stepExhaust(dt));
  for (let i = 0; i < B.cds.length; i++) if (B.cds[i] > 0) B.cds[i] = Math.max(0, B.cds[i] - dt);
  if (B.gcd > 0) B.gcd = Math.max(0, B.gcd - dt);
  // 👁 초점 유지 시간 — 다 되면 조용히 풀려요(자유 시선으로 돌아감)
  if (B.handFocus) {
    // 🤙 새끼손가락을 계속 들고 있으면 초점을 놓치지 않게 0.4초마다 다시 찾아요
    B.focusTick = (B.focusTick || 0) - dt;
    if (B.focusTick <= 0) { B.focusTick = 0.4; safe('focus', () => focusFoe({ hand: true, quiet: B.lockId === 'bot' })); }
  }
  // v53 자동 초점은 currentTarget()이 매 프레임 다시 잡아요 (시간 만료 없음)

  safe('atmos', () => B.atmos && B.atmos.update(B.practice ? 0.12 : 1 - Math.max(0, B.time) / CFG.timeLimit));
  safe('sky', () => {   // 🪐 고도별 하늘·행성·지면 조망 + 안개를 멀리 밀어 땅 전체가 보여요
    if (!B.sky || !B.player) return;
    const hi = B.sky.tick(dt, B.player.air, B.camera.position);
    if (B.player.air > 150 && !B.magicPreviewDone) {   // 🪐 고고도 거대 마법진 미리보기(최종기 잠금 유지)
      B.magicPreviewDone = true;
      B.sky.magicPreview(B.player.pos.clone().setY(B.player.air), { dir: { x: Math.sin(B.camYaw), z: Math.cos(B.camYaw) } });
      toast('🪐 하늘에 거대한 마법진이… 최종기는 스토리 최종 해금으로!', 2400);
    }
    if (B.scene.fog && hi > 0) { B.scene.fog.near += hi * 260; B.scene.fog.far += hi * 950; B.scene.fog.color.lerp(new THREE.Color(0x1a2c55), hi * 0.5); }   // 고고도 먼 땅은 남색으로 가라앉아요
    B.skyHi = hi;
  });
  // 🔦 밤 가시성: 밤이 질수록 내 주변을 밝히는 불빛 (차징·스킬·캐릭터가 또렷하게)
  safe('nightlight', () => {
    if (!B.nightLight || !B.player) return;
    const n = B.atmos && B.atmos.night ? B.atmos.night() : 0;
    B.nightLight.intensity = 0.12 + n * 2.0;
    B.nightLight.position.set(B.player.pos.x, 2.4 + (B.player.air || 0) * 0.8, B.player.pos.z);
  });
  safe('radar', () => stepRadar(dt));

  // 예약된 일(연사·낙뢰 지연 등)
  for (let i = B.timers.length - 1; i >= 0; i--) {
    const t = B.timers[i];
    t.t -= dt;
    if (t.t <= 0) { B.timers.splice(i, 1); if (!B.over || true) safe('timer', t.fn); }
  }

  const tgt = currentTarget();
  B.target = tgt;
  const P = B.player;
  const faceTarget = tgt ? Math.atan2(tgt.pos.x - P.pos.x, tgt.pos.z - P.pos.z) : Math.PI;
  const idleFace = B.moveYaw != null ? B.moveYaw : B.camYaw;   // 가만히 있을 땐 내가 보는 쪽을 봐요
  P.face = lerpAngle(P.face, P.castT > 0 ? faceTarget : (P.moveYaw != null ? P.moveYaw : idleFace), Math.min(1, dt * 10));

  { const _tgt = V(P.pos.x, P.air + Math.abs(Math.sin(P.bob)) * 0.06, P.pos.z);
    if (!B.heroVis || B.heroVis.distanceTo(_tgt) > 6) B.heroVis = _tgt.clone();
    B.heroVis.lerp(_tgt, 1 - Math.exp(-dt * 11)); B.hero.position.copy(B.heroVis); }   // v83 무게감 있는 추종   // v76 캐릭터 모션 부드럽게
  { const _fol = B.hands && B.hands.followInfo ? B.hands.followInfo() : null;
    B.hero.userData.handFollow = _fol && _fol.on ? { on: true, x: _fol.x, y: _fol.y, prepared: !!B.sealPrep } : null;
    const _levT = B.sealPrep ? 1 : 0;
    B.sealLevK = lerp(B.sealLevK || 0, _levT, Math.min(1, dt * 6));
    B.hero.userData.sealLev = B.sealLevK;
    if (B.hero.userData.motion) B.hero.userData.motion.chargeLv = B.chg ? clamp((performance.now() - B.chg.t0) / 1200, 0, 1) : 0; }
  B.hero.rotation.y = P.face + (P.spinA || 0) + (B.melee ? Math.sin((B.melee.t / B.melee.dur) * Math.PI) * (B.melee.stage % 2 ? -0.85 : 0.85) * (B.melee.heavy ? 1.25 : 1) : 0);
  // 💥 넉백 자세: 위로 뜨면 뒤로 젖혀지고, 착지하면 자세를 되찾아요
  const heroTilt = clamp((P.kvY || 0) * 0.055, -0.6, 0.6) - (P.running ? 0.12 : 0);
  if (P.castT > 0) { P.castT = Math.max(0, P.castT - dt); B.hero.rotation.x = -0.18 * (P.castT / 0.35); B.hero.rotation.z = lerp(B.hero.rotation.z, 0, dt * 8); }
  // 😮‍💨 탈진: 허리를 숙이고 어깨로 숨을 몰아쉬어요
  else if (isTired(P)) { B.hero.rotation.x = lerp(B.hero.rotation.x, 0.34 + Math.sin(performance.now() / 120) * 0.05, Math.min(1, dt * 10)); B.hero.rotation.z = lerp(B.hero.rotation.z, 0, dt * 8); }
  else if (P.stun > 0 || Math.abs(heroTilt) > 0.03) { B.hero.rotation.x = lerp(B.hero.rotation.x, heroTilt, Math.min(1, dt * 12)); B.hero.rotation.z = lerp(B.hero.rotation.z, clamp(-P.kv.x * 0.02, -0.25, 0.25), Math.min(1, dt * 10)); }
  else { B.hero.rotation.x = lerp(B.hero.rotation.x, 0, dt * 8); B.hero.rotation.z = lerp(B.hero.rotation.z, 0, dt * 8); }

  const E = B.enemy;
  { const _tgt = V(E.pos.x, E.air + Math.abs(Math.sin(performance.now() / 320)) * 0.05, E.pos.z);
    if (!B.botVis || B.botVis.distanceTo(_tgt) > 6) B.botVis = _tgt.clone();
    B.botVis.lerp(_tgt, 1 - Math.exp(-dt * 10)); B.bot.position.copy(B.botVis); }   // v83 무게감 있는 추종   // v76 상대 모션 부드럽게
  const eBase = (E.seen === false && E.scanYaw !== undefined) ? E.scanYaw : Math.atan2(P.pos.x - E.pos.x, P.pos.z - E.pos.z);
  const eFace = eBase + ((E.dizzy || 0) > 0 ? Math.sin(performance.now() / 140) * 0.9 : 0);
  E.face = lerpAngle(E.face, eFace, Math.min(1, dt * (E.seen === false ? 3 : 6)));
  B.bot.rotation.y = E.face + (E.spinA || 0);
  if (B.demon) { B.bot.visible=false; safe('demon',()=>B.demon.tick(performance.now()/1000, dt, E, P.pos)); }
  if (B.foeParts) { const _t = performance.now() / 1000; B.foeParts.sun.rotation.z = _t * 0.35; B.foeParts.runes.rotation.z = -_t * 0.8; B.foeParts.orb.position.y = 1.74 + Math.sin(_t * 2.4) * 0.06; }
  if (E.hitT > 0) { E.hitT -= dt; B.bot.rotation.z = 0.16 + clamp(-E.kv.x * 0.02, -0.2, 0.2); B.bot.rotation.x = clamp((E.kvY || 0) * 0.05, -0.5, 0.5); }
  else if (isTired(E)) { B.bot.rotation.x = lerp(B.bot.rotation.x, 0.32 + Math.sin(performance.now() / 130) * 0.05, Math.min(1, dt * 10)); B.bot.rotation.z = lerp(B.bot.rotation.z, 0, dt * 6); }
  else { B.bot.rotation.z = lerp(B.bot.rotation.z, 0, dt * 6); B.bot.rotation.x = lerp(B.bot.rotation.x, clamp((E.kvY || 0) * 0.05, -0.5, 0.5), dt * 8); }

  physPose(P, B.hero); physPose(E, B.bot);
  stepFighterAnim(P, B.hero, dt); stepFighterAnim(E, B.bot, dt);
  if (B.bot && B.bot.userData.tick) B.bot.userData.tick(performance.now() / 1000, E.hitT > 0.1);
  if (B.bot && B.bot.userData.setEnv && B.scene.fog && ((performance.now() / 500) | 0) !== B._envTick) { B._envTick = (performance.now() / 500) | 0; B.bot.userData.setEnv(B.scene.fog.color.getHex(), 0x4a5262); }   // 🎨 적 먹색이 맵 시간대 안개에 녹아요   // ✏️ 피격 선 흔들림   // 🐾 양쪽 다 부위 따라오기·찌그러짐·숨쉬기
  if (!B.over && !B.practice && !netOn()) safe('bot', () => botThink(dt));
  // 날 때도 그림자·발밑 고리는 땅에 남겨요 (높이를 눈으로 알 수 있게)
  for (const r of [B.hero, B.bot]) {
    const g = r && r.userData.ground;
    if (g) for (const [o, base] of g) { o.position.y = base - r.position.y; o.scale.setScalar((o.userData.s0 || 1) / (1 + Math.max(0, r.position.y) * 0.08)); }
    const mk = r && r.userData.marker;
    if (mk) mk.position.y = 2.65 + Math.sin(performance.now() / 260) * 0.09;
  }

  // 결계
  if (B.barrierUntil && !barrierActive()) { B.barrierUntil = 0; setWard(false, 'barrier'); toast('🛡️ 결계가 풀렸어요', 900); }
  if (B.vfx.ward) {
    B.vfx.ward.m.position.set(P.pos.x, 0.95 + P.air, P.pos.z);
    { const bk = P.block ? Math.sin(clamp(P.block.t / P.block.dur, 0, 1) * Math.PI) * (0.16 + 0.2 * P.block.kp) : 0; const tremble = P.block ? Math.sin(performance.now() / 28) * 0.035 * P.block.kp : 0; B.vfx.ward.m.scale.set(1 - bk + tremble, 1 + bk * 0.7, 1 - bk - tremble); }
    if (E.ward > 0) {
      if (!B.enemyWardMesh) {
        B.enemyWardMesh = new THREE.Mesh(
          new THREE.SphereGeometry(1.5, 18, 12),
          new THREE.MeshBasicMaterial({ color: 0xff9a9a, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide }),
        );
        B.scene.add(B.enemyWardMesh);
      }
      B.enemyWardMesh.visible = true;
      B.enemyWardMesh.position.set(E.pos.x, 1.0 + E.air, E.pos.z);
      { const bk = E.block ? Math.sin(clamp(E.block.t / E.block.dur, 0, 1) * Math.PI) * (0.16 + 0.2 * E.block.kp) : 0; B.enemyWardMesh.scale.set(1 - bk, 1 + bk * 0.7, 1 - bk); }
    } else if (B.enemyWardMesh) B.enemyWardMesh.visible = false;
  }

  // 💥 스킬 상쇄: 반대편 투사체끼리 닿으면 둘 다 상쇄 폭발
  for (let i = B.projectiles.length - 1; i >= 0; i--) for (let j = i - 1; j >= 0; j--) {
    const a = B.projectiles[i], c = B.projectiles[j];
    if (!a || !c || !a.core || !c.core || !a.owner || !c.owner || a.owner === c.owner) continue;
    const clashR = battleSlowOn() ? 5.4 : (((a.sk && (a.sk.key === 'runebeam' || a.sk.key === 'zap')) || (c.sk && (c.sk.key === 'runebeam' || c.sk.key === 'zap'))) ? 4.6 : 3.5);   // v87 졸트라크·에너지파 빔 상쇄 판정 넓게
    if (a.core.position.distanceTo(c.core.position) < clashR) {
      const mid = a.core.position.clone().add(c.core.position).multiplyScalar(0.5);
      if (B.vfx) {   // v75 서로 부딪혀 깨지는 모션: 양쪽 색 육각 조각 + 파편 + 링
        B.vfx.explosion(mid, 0xff7a1a, 1.0);
        if (B.vfx.hexShatter) { B.vfx.hexShatter(mid, (a.sk && a.sk.glow) || 0xff8a2a, 9); B.vfx.hexShatter(mid, (c.sk && c.sk.glow) || 0xff2038, 9); }
        B.vfx.debris(mid, 0xffc86a, 14); B.vfx.burst(mid, 0xffffff, 8, 0.8);
        B.vfx.ring(mid.clone().setY(Math.max(0.1, mid.y - 0.5)), 0xff7a1a, 4.6, 0.55);
      }
      B.hitstop = Math.max(B.hitstop || 0, 0.05); shake(0.3);
      if (window.PotImpact) PotImpact.impactFrame(0.8);
      Sfx.clash && Sfx.clash(); dmgText(mid.clone().add(V(0, 1, 0)), '💥 상쇄! 스킬을 잘라냈어요', '#fff3b0', true);
      B.clashes = (B.clashes || 0) + 1;
      safe('clashdisp', () => { a.dispose && a.dispose(); c.dispose && c.dispose(); });
      B.projectiles.splice(i, 1); B.projectiles.splice(j, 1); i = Math.min(i, B.projectiles.length); break;
    }
  }
  // 탄·블랙홀
  for (let i = B.projectiles.length - 1; i >= 0; i--) {
    const p = B.projectiles[i];
    if (p.track && p.to) { if (p.track.alive) p.to.copy(p.track.pos).add(V(0, 1.05 + p.track.air, 0)); }
    let alive = false;
    safe('proj', () => { alive = p.update(dt); });
    if (!alive) { safe('pdisp', () => p.dispose && p.dispose()); B.projectiles.splice(i, 1); }
  }
  for (let i = B.holes.length - 1; i >= 0; i--) {
    let alive = false;
    safe('hole', () => { alive = B.holes[i].update(dt); });
    if (!alive) { safe('hdisp', () => B.holes[i].dispose()); B.holes.splice(i, 1); }
  }

  safe('vfx', () => B.vfx.update(dt));
  safe('arena', () => B.arena.update(dt));

  // 카메라: 내 뒤에서 대상 쪽 + 시선 오프셋(🤙 손 · 👁️ 얼굴 · Z/C 키)
  const look = V(P.pos.x, B.skyClash ? P.air + 0.9 : 0.9 + P.air * (0.85 + 0.15 * (B.skyHi || 0)), P.pos.z);   // v73 하늘 카메라 기준높이=내 고도(낮게 잡혀 위로 올려다보던 것 수정)
  const tgtAir = tgt && tgt.kind === 'unit' ? tgt.u.air : 0;
  const baseYaw = (B.insideCam && P.inside && P.inside.front)
    ? Math.atan2(P.inside.front.x, P.inside.front.z)        // 🏠 집 안에서는 출입구 쪽을 봐요(밖을 살피기)
    // 🎥 자유 시선이 기본 — 상대를 따라 카메라를 강제로 돌리지 않아요(은신·도망 방해 금지).
    //    👁 초점을 직접 잡았을 때만 상대 쪽으로 잠깐 정렬해요.
    : (((B.lockId === 'bot' || B.skyClash) && B.enemy.alive) ? Math.atan2(B.enemy.pos.x - look.x, B.enemy.pos.z - look.z) : B.freeYaw);   // v62 하늘 격돌 자동 프레이밍
  // 손·얼굴 시선은 인식 간격(15~30Hz)마다 값이 바뀌어요 — 매 프레임 부드럽게 이어 줘요
  const sm = 1 - Math.exp(-dt * 10);   // v76 프레임률과 무관하게 부드러운 시선
  B.lookS = lerp(B.lookS, B.lookYaw, sm); B.faceS = lerp(B.faceS, B.faceYaw, sm);
  B.pitchS = lerp(B.pitchS, B.lookPitch + B.facePitch * 0.6, sm);
  const dz = B.dizzy;
  const dzK = dz ? Math.max(0, 1 - dz.t / dz.dur) : 0;
  const dizYaw = dz ? Math.sin(dz.t * (dz.spin || 3)) * 0.28 * dzK + Math.sin(dz.t * 1.7) * 0.12 * dzK : 0; // v67 어지럼 회전 축소
  const dizRoll = dz ? Math.sin(dz.t * 4.3) * 0.08 * dzK : 0;
  const wantYaw = baseYaw + B.lookS + B.faceS * 0.9 + dizYaw;
  // 👁‍🗨 찾기를 누르면 잠깐 빠르게 상대 쪽으로 돌려요
  const yawRate = B.camSnap > 0 ? 16 : 6;
  if (B.camSnap > 0) B.camSnap = Math.max(0, B.camSnap - dt);
  B.camYaw = lerpAngle(B.camYaw, wantYaw, Math.min(1, dt * yawRate));
  const toward = V(Math.sin(B.camYaw), 0, Math.cos(B.camYaw));
  const narrow = window.innerWidth / Math.max(1, window.innerHeight) < 0.85;
  // 🎥 3인칭: 카메라가 나를 중심으로 괴도를 돌아요 — 위로 끌면 하늘, 아래로 끌면 발밑 땅까지(시선 0 = 지금까지의 기본 화면 그대로)
  const pitch = clamp(B.pitchS, PITCH.min, PITCH.max);
  const _skyDist = B.skyClash && B.enemy ? clamp(P.pos.distanceTo(B.enemy.pos) / 70, 0.98, 1.18) : 1; // v74 적 가까워도 카메라 안 당겨짐(인물 확대 방지)   // v65 멀어져도 카메라 과하게 안 빠짐
  const _zoomEff = B.skyClash ? clamp(B.zoom, 0.98, 1.3) : B.zoom; const baseBack = (narrow ? 12.4 : 9.4) * _zoomEff * _skyDist * (B.skyClash ? 1.04 : 1) * (1 + clamp((P.speedNow || 0) / 60, 0, B.skyClash ? 0.12 : 0.35)), baseUp = (narrow ? 9.6 : 8.2) * _zoomEff * _skyDist * (B.skyClash ? 0.5 : 1); // v74 최소 거리 보장   // v73 하늘: 가깝고 낮게, 속도 따라 멀어지지 않게
  const orbit = Math.hypot(baseBack, baseUp);
  const elev0 = Math.atan2(baseUp, baseBack);
  const elev = clamp(elev0 * (1 - 0.58 * (B.skyHi || 0)) + pitch * 0.95, B.skyClash ? -1.08 : 0.06, B.skyClash ? 0.82 : 1.45);   // v77 하늘: 카메라가 아래로 내려가 하늘 끝까지 올려다봄   // 🪐 고고도에선 카메라가 낮아져 지평선·행성이 화면에 들어와요
  const camBack = Math.cos(elev) * orbit;
  const camUp = Math.sin(elev) * orbit;
  const camSide = B.skyClash ? 0 : (narrow ? 0.7 : 1.6);   // v73 하늘: 옆으로 비켜 캐릭터가 중심에서 밀리지 않게
  const camPos = look.clone().addScaledVector(toward, -camBack).add(V(0, camUp, 0));
  camPos.x += toward.z * camSide; camPos.z -= toward.x * camSide;
  // 🎥 인칭 전환은 뚝 끊지 않고 fpK(0=3인칭 … 1=1인칭)로 0.2초쯤 미끄러져요 — 누르자마자 눈이 되고,
  //    카메라가 휙 튀지 않아요(칩·줌·P 키 어느 쪽으로 바꿔도 같아요)
  const wantFp = (B.fp || B.insideCam) ? 1 : 0;
  B.fpK = clamp(lerp(B.fpK || 0, wantFp, Math.min(1, dt * 7)), 0, 1);
  const fpK = B.fpK <= 0.001 ? 0 : B.fpK >= 0.999 ? 1 : B.fpK;
  if (B.hero) B.hero.visible = P.alive && !B.insideCam && fpK < 0.55;
  // 🎥 역동 카메라: 비행·대쉬·달리기 속도만큼 FOV가 벌어지고, 시전 킥이 더해져요 (추적 지연은 아래 lerp)
  B.fovKick = Math.max(0, (B.fovKick || 0) - dt * 2.4);
  const _spdK = clamp(((P.speedNow || 0) / 11) + (P.dash ? 0.45 : 0) + Math.abs(P.vy || 0) / 28, 0, 1);
  if (_spdK > 0.5 && Math.random() < dt * 7) speedLinesFx(_spdK, 380);   // 비행·대쉬 속도선
  const wantFov = lerp(55, 74, fpK) + _spdK * (B.skyClash ? 3.5 : 8) + (B.fovKick || 0) * (B.skyClash ? 2 : 5); // v74 하늘 확대감 완화
  if (Math.abs(B.camera.fov - wantFov) > 0.15) { B.camera.fov = lerp(B.camera.fov, wantFov, Math.min(1, dt * 7)); B.camera.updateProjectionMatrix(); }
  // 👤 1인칭 눈 — 내 눈높이에서 보고 십자선으로 노려요. 대상이 높이 있으면 시선이 그쪽으로 따라 올라가요
  const eye = V(P.pos.x, 1.5 + P.air, P.pos.z);
  let autoP = 0;
  if (tgt) {
    const hd = Math.hypot(tgt.pos.x - P.pos.x, tgt.pos.z - P.pos.z) || 1;
    autoP = Math.atan2(tgt.pos.y - eye.y, hd);
  }
  const cp = clamp(autoP - clamp(B.pitchS, PITCH.min, PITCH.max) * 0.9, -1.25, 1.2);
  const fwd = V(Math.sin(B.camYaw) * Math.cos(cp), Math.sin(cp), Math.cos(B.camYaw) * Math.cos(cp));
  const fpHead = eye.clone().addScaledVector(V(fwd.x, 0, fwd.z).normalize(), 0.3);
  // 🎥 3인칭: 위에서 내려다볼수록 목표점을 나에게 가까이 당겨 나를 화면 가운데에 둡니다
  const fwdOff = 6.5 * (1 - 0.62 * clamp(pitch, 0, 1.3) / 1.3);
  // v73 하늘: 시선 목표를 내 캐릭터 중심으로 고정(적 쪽으로 끌면 내가 화면 밖으로 밀림). 적 방향은 camYaw가 담당.
  const tpLook = B.skyClash
    ? V(look.x, P.air + 1.05 + Math.max(0, -pitch) * 16, look.z)   // v77 위로 볼수록 시선 목표가 하늘로 올라가 상대·하늘이 화면에 들어옴
    : look.clone().addScaledVector(toward, fwdOff).setY(0.85 + P.air * (0.85 + 0.17 * (B.skyHi || 0)) + clamp((tgtAir - P.air) * 0.45, -14, 14) + (pitch < 0 ? -pitch * 10.5 : -pitch * 1.4));
  const fpLook = fpHead.clone().addScaledVector(fwd, 10);
  if (fpK < 0.02) {
    // 순수 3인칭 — 벽에 끼지 않게 밀어내고 부드럽게 따라가요
    camAvoid(look, camPos);
    if (B.shake > 0.001) {
      B.shake = Math.max(0, B.shake - dt * 5.5);
      camPos.x += (Math.random() - 0.5) * B.shake * 0.45;
      camPos.y += (Math.random() - 0.5) * B.shake * 0.3;
    }
    camPos.y = Math.max(1.15, camPos.y);   // v68 카메라 땅 밑으로 안 들어감
    const _cd = B.camera.position.distanceTo(camPos);
    if (_cd > (B.skyClash ? 14 : 28)) B.camera.position.copy(camPos);   // v73 하늘 급상승(34m/s)에도 뒤처지지 않게
    else B.camera.position.lerp(camPos, Math.min(1, dt * (B.skyClash ? 16 + Math.min(14, _cd * 2.5) : 7 + Math.min(10, _cd * 1.6))));
    if (!B.lookSm) B.lookSm = tpLook.clone(); B.lookSm.lerp(tpLook, Math.min(1, dt * 18)); B.camera.lookAt(B.lookSm);   // v82 시선 부드럽게
  } else if (fpK > 0.98) {
    // 순수 1인칭 — 눈이 곧 카메라예요
    const cpos = fpHead.clone();
    if (B.shake > 0.001) { B.shake = Math.max(0, B.shake - dt * 5.5); cpos.x += (Math.random() - 0.5) * B.shake * 0.25; cpos.y += (Math.random() - 0.5) * B.shake * 0.18; }
    B.camera.position.copy(cpos);
    B.camera.lookAt(cpos.clone().addScaledVector(fwd, 10));
    const xh = el('mb-xh'); if (xh) xh.classList.toggle('lock', !!B.fpTgt);
  } else {
    // 전환 중 — 3인칭 자리에서 눈까지 한 번에 미끄러져요
    camAvoid(look, camPos);
    const bpos = camPos.clone().lerp(fpHead, fpK);
    const blook = tpLook.clone().lerp(fpLook, fpK);
    B.camera.position.lerp(bpos, Math.min(1, dt * (7 + fpK * 14)));
    B.camera.lookAt(blook);
  }
  if (dizRoll) B.camera.rotateZ(dizRoll);
  B.camera.updateMatrixWorld();

  { const xh = el('mb-xh'); if (xh) { const _on = true;   // v77 전 배틀 모드 십자선 표시 xh.classList.toggle('on', _on);
      const _k = 1 - Math.exp(-dt * 14); B.aimRet.x += (B.aimRet.tx - B.aimRet.x) * _k; B.aimRet.y += (B.aimRet.ty - B.aimRet.y) * _k;   // v76 부드럽게 따라오는 십자선
      if (_on) { const _aq = aimQuality('player'); xh.classList.toggle('lock', _aq > 0.82);
        xh.style.transform = `translate(${Math.round(B.aimRet.x * window.innerWidth * 0.5)}px,${Math.round(B.aimRet.y * window.innerHeight * 0.5)}px) scale(${_aq > 0.82 ? 0.86 : 1})`; } } }   // v76 오른손/새끼 십자선·빨간 잠금
  // 건물 HP 바: transform만 바꾸고, 화면 밖이면 감춰요 (두 프레임에 한 번)
  B.barT ^= 1;
  if (B.barT) {
    for (const b of B.buildings) {
      if (!b.bar) continue;
      let show = b.alive;
      let p = null;
      if (show) {
        p = project(V(b.x, b.hpY, b.z));
        show = p.z < 1 && p.x > -60 && p.x < window.innerWidth + 60 && p.y > -30 && p.y < window.innerHeight + 30;
      }
      if (show !== b.barVis) { b.bar.style.opacity = show ? '1' : '0'; b.barVis = show; }
      if (show) {
        b.bar.style.transform = `translate(${(p.x - 43) | 0}px,${(p.y - 26) | 0}px)`;
        const w = Math.round(b.hp / b.max * 100);
        if (w !== b.barW) { b.barFill.style.width = w + '%'; b.barW = w; }
      }
    }
    const plate = el('mb-foeplate');
    if (plate) {
      let on = E.alive;
      if (on) {
        const p = project(E.pos.clone().add(V(0, 2.15 + E.air, 0)));
        on = p.z < 1;
        if (on) { plate.style.left = clamp(p.x, 56, window.innerWidth - 56) + 'px'; plate.style.top = clamp(p.y, 118, window.innerHeight - 70) + 'px'; plate.querySelector('i').style.width = (E.hp / E.max * 100) + '%'; const fd = el('mb-foedist'); if (fd) fd.textContent = Math.round(E.pos.distanceTo(P.pos)) + 'm' + (E.air > 1.5 ? ' · 고도 ' + Math.round(E.air) + 'm' : ''); }
        if (!B.foeOutline && B.scene) { B.foeOutline = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.02, 40), new THREE.MeshBasicMaterial({ color: 0xff5a5a, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })); B.foeOutline.rotation.x = -Math.PI / 2; B.scene.add(B.foeOutline); }
        if (B.foeOutline) { B.foeOutline.visible = E.alive; B.foeOutline.position.set(E.pos.x, E.air + 0.07, E.pos.z); const os = (B.skyClash ? 1.5 : 1) * (1 + Math.sin(performance.now() * 0.006) * 0.08); B.foeOutline.scale.setScalar(os); }
      }
      plate.classList.toggle('on', on);
    }
  }

  safe('airhud', () => airHud(P, E));
  updateHud();
  if (!B.over && B.time <= 0) {
    const mine = B.player.hp / B.player.max + aliveBuildings('player').length * 0.35;
    const foe = B.enemy.hp / B.enemy.max + aliveBuildings('enemy').length * 0.35;
    finish(mine >= foe ? 'win' : 'lose', '시간 종료 — 남은 전력 비교');
  }
}

/* 공중전·조준 표시: 날기 기력, 고도, 화면 밖 상대 화살표, 상대 기 모으기 */
function airHud(P, E) {
  const fly = el('mb-fly');
  if (fly) {
    fly.style.setProperty('--en', P.energy.toFixed(3));
    fly.classList.toggle('on', !!(P.flyHold && P.energy > 0.02));
    fly.classList.toggle('mode', !!P.flyMode);
    const sm = fly.querySelector('small'); const tx = P.flyMode ? '착륙' : '날기';
    if (sm && sm.textContent !== tx) sm.textContent = tx;
  }
  el('mb-gather')?.classList.toggle('on', !!P.gather);
  const am = el('mb-altimeter');   // 🪐 고도계
  if (am) {
    const k = Math.min(1, P.air / SKY_MAX);
    const fill = el('mb-alt-fill'); if (fill) fill.style.height = (k * 100).toFixed(1) + '%';
    const num = el('mb-alt-num'); const tx = Math.round(P.air) + 'm';
    if (num && num.textContent !== tx) num.textContent = tx;
    const zone = el('mb-alt-zone'); const zt = B.sky ? B.sky.zone(P.air) : '';
    if (zone && zone.textContent !== zt) zone.textContent = zt;
    am.style.opacity = P.air > 0.5 ? '1' : '0.45';
  }
  const alt = el('mb-alt');
  if (alt) {
    const t = (B.skyClash || B.practice) && P.skyCool > 0 && P.air <= 0.5 ? '🛬 다시 날기까지 ' + P.skyCool.toFixed(1) + '초' : P.air > 0.5 ? '🪽 고도 ' + P.air.toFixed(1) + 'm' + ((B.skyClash || B.practice) ? ' · 하늘 ' + Math.max(0, SKY_STAY - (P.skyT || 0)).toFixed(1) + '초' : '') + (P.hoverT > 0 && !P.flyHold && !P.flyMode ? ' · 체공 ' + Math.ceil(P.hoverT) + '초' : '') : (P.energy < 0.2 ? '🪽 기력 충전 중' : '');
    if (alt.textContent !== t) alt.textContent = t;
  }
  const W = window.innerWidth, H = window.innerHeight;
  const arrow = el('mb-arrow');
  if (arrow) {
    let on = false;
    if (E.alive && !B.over) {
      const p = project(E.pos.clone().add(V(0, 1.1 + E.air, 0)));
      const m = 40;
      const inside = p.z < 1 && p.x > m && p.x < W - m && p.y > m && p.y < H - m;
      if (!inside) {
        on = true;
        let dx = p.x - W / 2, dy = p.y - H / 2;
        if (p.z >= 1) { dx = -dx; dy = -dy; }   // 카메라 뒤쪽이면 반대로 뒤집어요
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) dy = 1;
        // 위쪽 체력판·아래쪽 버튼과 겹치지 않는 테두리 안쪽에 띄워요
        const x0 = 60, x1 = W - 60, y0 = 110, y1 = H - 200, cx = W / 2, cy = (y0 + y1) / 2;
        const k = Math.min((dx > 0 ? x1 - cx : cx - x0) / Math.abs(dx || 1e-3), (dy > 0 ? y1 - cy : cy - y0) / Math.abs(dy || 1e-3));
        arrow.style.left = (cx + dx * k) + 'px';
        arrow.style.top = (cy + dy * k) + 'px';
        arrow.querySelector('i').style.transform = `rotate(${Math.atan2(dx, -dy)}rad)`;
      }
    }
    arrow.classList.toggle('on', on);
  }
  const bc = el('mb-bchg');
  if (bc) {
    let on = false;
    if ((E.chg || E.gather) && E.alive) {
      const p = project(E.pos.clone().add(V(0, 3.3 + E.air, 0)));
      if (p.z < 1) {
        on = true;
        bc.style.left = p.x + 'px'; bc.style.top = p.y + 'px';
        const nm = E.chg ? '⚡' + (E.chg.sk.em || '') + ' ' + (E.chg.sk.kr || '기술') + ' 기 모으는 중' : '⚡ 기 충전 중…';
        const sp = bc.querySelector('span'); if (sp.textContent !== nm) sp.textContent = nm;
        bc.querySelector('i').style.width = (E.chg ? Math.min(100, E.chg.t / E.chg.dur * 100) : Math.min(100, E.ki / 62 * 100)) + '%';
      }
    }
    bc.classList.toggle('on', on);
  }
}

/* 자동 품질: 2초마다 평균 프레임을 보고 해상도·이펙트를 맞춰요 (폰에서 버벅임 방지) */
function autoQuality(raw) {
  B.perfT += raw;
  if (B.perfT < 1) return;
  B.perfT = 0;
  const fxLoad = B.vfx && B.vfx.stats ? B.vfx.stats() : null;
  const _dprFloor = B.skyClash ? 1.35 : 1.1;   // v83 화질 바닥 상향, 대신 하향은 작게 자주   // v79 하늘 화질 바닥을 높여 뭉개짐 방지
  if ((B.frameMs > 30 || (fxLoad && (fxLoad.fx > 90 || fxLoad.sparks > 300))) && B.dpr > _dprFloor) {
    B.dpr = Math.max(_dprFloor, B.dpr - 0.06);
    B.renderer.setPixelRatio(B.dpr); resize();
    // 이펙트는 한 단계씩만 낮춰요(고→보통→경량). 손으로 '고'를 골랐으면 해상도만 낮추고 이펙트는 지켜요
    if (B.vfx.quality && (B.gfx === 'auto' || B.frameMs > 34)) B.vfx.setQuality(B.vfx.quality - 1);
    if (B.renderer.shadowMap.enabled) { B.renderer.shadowMap.enabled = false; B.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); }
  } else if (B.frameMs < 20 && B.dpr < B.dprMax) {
    B.dpr = Math.min(B.dprMax, B.dpr + 0.2);   // v79 선명도 빠르게 회복
    B.renderer.setPixelRatio(B.dpr); resize();
  }
}

function lerpAngle(a, b, t) {
  const d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + d * t;
}

/* ══════════════════════ 손 조작 ══════════════════════ */
/* ✋ 버튼·자동 시작이 같이 쓰는 화면 상태 */
function paintHandToggle(ok) {
  el('mb-video-wrap').classList.toggle('on', !!ok);
  const t = el('mb-handtoggle');
  t.classList.toggle('on', !!ok);
  t.textContent = ok ? '✋ 손 조작 끄기' : '✋ 손 조작 켜기';
  el('mb-face').classList.toggle('hide', !ok);
  if (!ok) { el('mb-face').classList.remove('on'); B.faceYaw = 0; B.facePitch = 0; }
  B.paintGuide && B.paintGuide();
}

async function toggleHands() {
  if (!B.hands) return false;
  const ok = await B.hands.toggle();
  B.handOn = ok;
  el('mb-video-wrap').classList.toggle('on', ok);
  if (!ok) el('mb-handcard').textContent = '✋ 손 조작 꺼짐 · 버튼으로 놀아요';
  else toast('✋ 손가락 1·3·4·5 장전 · ✌️ 브이 하늘날기 · ✊ 차징(밀면 멀리·당기면 가까이) 펴면 발동 · 🤟 대시', 3600);
  return ok;
}

/* 🖐️ 손 조작은 이제 '기본 켜짐'이에요 — 배틀에 들어오면 ✋ 버튼을 누르지 않아도 알아서 켜집니다.
   · 카메라 허용을 이미 한 앱(APK)·브라우저는 들어오자마자 바로 켜져요.
   · 브라우저가 '터치 전에는 카메라를 못 준다'고 막으면, 화면을 처음 건드릴 때 조용히 한 번 더 시도해요.
   · 자동 시도에서는 권한 안내 창(모달)을 띄우지 않고, 안 되면 작은 토스트로만 알려 줘요(크래시·무한 재시도 금지). */
async function autoHands() {
  if (!B.hands || !B.open || B.handSkip || B.handAutoDone || B.hands.on) return false;
  B.handAutoDone = true;
  B.camQuiet = true;                    // 자동 시도에선 모달 없이
  const ok = await toggleHands();
  B.camQuiet = false;
  paintHandToggle(ok);
  if (ok) { toast('✋ 손 조작 자동 켜짐 · 손을 카메라에 보여 주세요', 2600); return true; }
  const kind = (B.camNote && B.camNote.kind) || '';
  if (kind === 'inapp') toast('📷 카톡·인스타 안 브라우저에선 카메라가 막혀요 · 크롬/사파리로 열면 자동으로 켜져요', 3600);
  else if (kind === 'denied' || kind === 'pwa-denied') toast('📷 카메라 권한을 허용하면 손 조작이 자동으로 켜져요 · ✋ 버튼으로도 켤 수 있어요', 3400);
  else if (kind === 'nocam' || kind === 'insecure') toast('📷 이 화면에선 카메라를 못 쓰지만 · 아래 버튼으로 그대로 놀 수 있어요', 3000);
  else toast('✋ 손 조작은 ✋ 버튼으로 켤 수 있어요 · 버튼만으로도 다 돼요', 2800);
  armHandRetry();
  return false;
}

/* 첫 터치에서 한 번만 조용히 재시도 — 브라우저의 '사용자 제스처' 요구를 넘기는 길 */
function armHandRetry() {
  if (B.handRetry || B.handSkip) return;
  const perm = B.hands && B.hands.S && B.hands.S.perm;
  if (perm === 'denied') return;        // 이미 차단됐으면 토스트로 안내한 걸로 충분해요(권한 창은 ✋ 버튼으로)
  const box = el('mb');
  if (!box) return;
  const once = async () => {
    box.removeEventListener('pointerdown', once, true);
    B.handRetry = false;
    if (!B.open || !B.hands || B.hands.on || B.handSkip) return;
    B.camQuiet = true;
    const ok = await toggleHands();
    B.camQuiet = false;
    paintHandToggle(ok);
    if (ok) toast('✋ 손 조작 켜짐', 1500);
  };
  B.handRetry = true;
  B.handRetryFn = once;
  box.addEventListener('pointerdown', once, true);
}


/* ⏸️ 백그라운드 일시정지 — 음악·효과음·음성·카메라·루프 정지, 복귀 시 재개 */
let bgHandsWasOn = false; let bgVoiceWasOn = false;
function bgPause() {
  if (B.paused) return; B.paused = true;
  try { Sfx.suspend(); } catch (e) { }
  bgVoiceWasOn = !!(B.voice && B.voice.on); try { B.voice && B.voice.pauseKeep && B.voice.pauseKeep(); paintVoice(); } catch (e) { } // v67 음성 계속 켜짐 유지
  bgHandsWasOn = !!(B.hands && B.hands.on);
  try { if (bgHandsWasOn) B.hands.stop(); } catch (e) { }
  if (B.open) toast('⏸️ 일시정지 — 돌아오면 이어서 해요', 1500);
}
function bgResume() {
  if (!B.paused) return; B.paused = false; B.last = performance.now();
  try { Sfx.resume(); } catch (e) { }
  if (B.open && bgVoiceWasOn && B.voice) { bgVoiceWasOn = false; B.voice.resumeKeep && B.voice.resumeKeep(); paintVoice(); } // v67 복귀 시 음성 자동 재개
  if (B.open && bgHandsWasOn && B.hands && !B.hands.on) { bgHandsWasOn = false; toggleHands().then((ok) => paintHandToggle(ok)).catch(() => { }); }
}
if (typeof window !== 'undefined') {
  window.addEventListener('farm-pause', bgPause);
  window.addEventListener('farm-resume', bgResume);
  document.addEventListener('visibilitychange', () => { if (document.hidden) bgPause(); else bgResume(); });
  window.addEventListener('pagehide', bgPause);
  window.addEventListener('blur', bgPause);
  window.addEventListener('focus', bgResume);
}

/* ══════════════════════ 닫기 · 정리 ══════════════════════ */
export function close() {
  if (!B.open) return;
  try { B.voice && B.voice.stop(); } catch (e) { }
  clearTimeout(B.handAutoT); B.handAutoT = 0;
  B.handSkip = true; B.handRetry = false; B.camQuiet = false;
  if (B.handRetryFn) { try { el('mb').removeEventListener('pointerdown', B.handRetryFn, true); } catch (e) { } B.handRetryFn = null; }
  netLeave();
  B.open = false;
  window.__MB_ON = false;
  document.body.classList.remove('mb-open');
  B.loopGen = (B.loopGen || 0) + 1;
  if (B.raf) cancelAnimationFrame(B.raf);
  B.raf = 0;
  try { B.hands?.dispose(); } catch (e) { }
  B.hands = null;
  B.projectiles.forEach((p) => { try { p.dispose && p.dispose(); } catch (e) { } });
  B.projectiles = [];
  B.holes.forEach((h) => { try { h.dispose(); } catch (e) { } });
  B.holes = []; B.timers = []; B.intents = []; B.leap = null; B.botLeap = null;
  try { B.weave?.dispose(); } catch (e) { } B.weave = null;
  try { B.vfx?.dispose(); } catch (e) { }
  try { B.arena?.dispose(); } catch (e) { }
  if (B.enemyWardMesh) { B.scene.remove(B.enemyWardMesh); B.enemyWardMesh.geometry.dispose(); B.enemyWardMesh.material.dispose(); B.enemyWardMesh = null; }
  try {
    B.renderer?.dispose?.();
    B.renderer?.forceContextLoss?.();
  } catch (e) { }
  B.renderer = null;
  B.scene = null; B.camera = null; B.arena = null; B.vfx = null;
  B.buildings = []; B.hero = null; B.bot = null; B.target = null;
  B.keys = {}; B.joy.x = B.joy.z = 0; B.joy.active = false;
  B.basicChg = null; B.insideCam = false; B.hideHint = false;
  if (B.player) B.player.inside = null;
  el('mb-basic')?.classList.remove('chg');
  el('mb-find')?.classList.remove('on', 'hold');
  el('mb-hide')?.classList.remove('on');
  const root = el('mb');
  if (root) { root.classList.add('hidden'); root.classList.remove('practice'); }
  B.practice = false;
  el('mb-bars') && (el('mb-bars').innerHTML = '');
  el('mb-video-wrap')?.classList.remove('on');
  el('mb-handtoggle')?.classList.remove('on');
  if (el('mb-handtoggle')) el('mb-handtoggle').textContent = '✋ 손 조작 켜기';
  el('mb-load')?.classList.remove('hide');
  if (window.__MB_ON_CLOSE) { try { window.__MB_ON_CLOSE(); } catch (e) { } }
}

export function isOpen() { return B.open; }

/* 테스트·안내용 상태 */
export function debugState() {
  return {
    open: B.open, ready: B.ready, over: B.over, result: B.result, hasPlayer: !!B.player, hasArena: !!B.arena, practice: !!B.practice, voidCd: +(B.voidCd || 0).toFixed(2), konCd: +(B.konCd || 0).toFixed(2), sinkCd: +(B.sinkCd || 0).toFixed(2), slashCd: +(B.slashCd || 0).toFixed(2), skin: skinOn(), lineMode: !!B.lineMode, charStyle: charStyle(), voice: B.voice ? B.voice.state() : null, ideas: 0,
    hp: { player: Math.round(B.player?.hp ?? 0), enemy: Math.round(B.enemy?.hp ?? 0) },
    pos: B.player ? { x: +B.player.pos.x.toFixed(2), z: +B.player.pos.z.toFixed(2) } : null,
    enemyPos: B.enemy ? { x: +B.enemy.pos.x.toFixed(2), z: +B.enemy.pos.z.toFixed(2) } : null,
    buildings: B.buildings.map((b) => ({ id: b.id, side: b.side, hp: Math.round(b.hp), alive: b.alive })),
    target: B.target ? B.target.id : null,
    cls: B.cls, enemyCls: B.enemyCls, skills: B.skills.map((s) => s.key),
    ward: B.wardOn, cds: B.cds.map((c) => Math.round(c * 10) / 10),
    hands: B.hands ? B.hands.state() : null, sealPrep: B.sealPrep || null, notouch: B.noTouch ? B.noTouch.state() : null, noTouchMove: B.noTouchMove,
    cam: { yaw: +B.camYaw.toFixed(3), look: +B.lookYaw.toFixed(3), face: +B.faceYaw.toFixed(3) }, aimRet: { x: +B.aimRet.x.toFixed(3), y: +B.aimRet.y.toFixed(3), q: +aimQuality('player').toFixed(3) },
    camPos: B.camera ? { x: +B.camera.position.x.toFixed(2), y: +B.camera.position.y.toFixed(2), z: +B.camera.position.z.toFixed(2) } : null,
    fov: B.camera ? +B.camera.fov.toFixed(1) : 0,
    projectiles: B.projectiles.length, clashes: B.clashes || 0, holes: B.holes.length,
    arena: B.arena ? B.arena.stats() : null, vfx: B.vfx ? B.vfx.stats() : null,
    perf: { frameMs: +B.frameMs.toFixed(1), dpr: +B.dpr.toFixed(2), lite: B.lite, gfx: B.gfx, tier: B.tier && B.tier.label, vfxQ: B.vfx ? B.vfx.quality : -1, fps: B.fps || 0, calls: B.renderer ? B.renderer.info.render.calls : 0, tris: B.renderer ? B.renderer.info.render.triangles : 0 },
    errors: B.errors, lastErr: B.lastErr,
    net: B.net ? { host: !!B.net.host, started: !!B.net.started, fallback: !!B.net.fallback, peer: B.net.peer || '', peerNick: B.net.peerNick || '' } : null,
    foe: B.enemy ? foeName() : '',
    ki: B.player ? { me: +B.player.ki.toFixed(1), combo: B.player.kiCombo || 0, foe: +(B.enemy.ki ?? 0).toFixed(1), gather: !!B.player.gather, foeGather: !!B.enemy.gather } : null,
    diff: B.dc ? B.dc.key : '', fp: !!B.fp, fpK: +(B.fpK || 0).toFixed(2), viewLabel: el('mb-view') ? el('mb-view').textContent : '', handLook: B.handLook ? { y: +B.handLook.y.toFixed(2), p: +B.handLook.p.toFixed(2) } : null, flyMode: !!(B.player && B.player.flyMode), jumping: !!(B.player && B.player.jumping),
    fpTgt: B.fpTgt ? B.fpTgt.t : null, handMode: B.handMode, weave: B.weave ? B.weave.debug() : null,
    speed: B.player ? { mode: speedMode(), mult: speedMult(), now: +(B.player.speedNow || 0).toFixed(2), vy: +(B.player.vy || 0).toFixed(2), foe: +(B.enemy.speedNow || Math.hypot(B.enemy.moveVel?.x || 0, B.enemy.moveVel?.z || 0)).toFixed(2) } : null, air: B.player ? { me: +B.player.air.toFixed(2), foe: +B.enemy.air.toFixed(2), energy: +B.player.energy.toFixed(2), foeEnergy: +B.enemy.energy.toFixed(2), hold: !!B.player.flyHold } : null,
    botChg: B.enemy && B.enemy.chg ? { key: B.enemy.chg.sk.key, t: +B.enemy.chg.t.toFixed(2), dur: B.enemy.chg.dur } : null,
    lockId: B.lockId || null, autoAim: B.autoAim || null, findBtn: !!el('mb-find'), camSnap: +(B.camSnap || 0).toFixed(2),
    lock: { id: B.lockId || null, dmg: Math.round(B.lockDmg || 0), hits: B.lockHits || 0, t: +(B.lockT || 0).toFixed(1), hand: !!B.handFocus, byHand: !!B.focusHand, why: B.focusWhy || '', calls: B.focusCalls || 0, on: !!B.focusOn },
    basic: { last: B.lastBasic, cd: +(B.basicCd || 0).toFixed(2), charging: !!B.basicChg || !!(B.hands && B.hands.basicInfo && B.hands.basicInfo()), handLevel: B.hands && B.hands.basicInfo ? (B.hands.basicInfo() || {}).level ?? null : null },
    skillSlot: B.skillSlot | 0,
    melee: { cd: +(B.meleeCd || 0).toFixed(2), stage: B.meleeStage | 0, active: !!B.melee, charging: !!B.meleeChg },
    run: !!(B.player && B.player.running), slam: !!(B.player && B.player.slam),
    capture: { on: !!B.capture, who: B.capture ? (B.capture.u === B.player ? 'player' : 'enemy') : null, t: B.capture ? +B.capture.t.toFixed(2) : 0 },
    dizzy: B.dizzy ? +(B.dizzy.t).toFixed(2) : 0, camRoll: +(B.camera ? B.camera.rotation.z : 0).toFixed(3),
    depth: { hand: +handDepth().toFixed(2), info: B.depthInfo || null, cfg: DEPTH, override: B.depthOverride },
    hide: { inside: B.player && B.player.inside ? B.player.inside.id : null, doorHint: !!B.hideHint, insideCam: !!B.insideCam, enemySeen: B.enemy ? B.enemy.seen !== false : null, searchT: B.enemy ? +(B.enemy.searchT || 0).toFixed(1) : 0, foundIn: B.enemy ? B.enemy.foundIn || null : null, peek: B.enemy ? +(B.enemy.peek || 0).toFixed(2) : 0, hunt: B.enemy ? (B.enemy.hunt || null) : null },
    knock: { kv: B.player ? +B.player.kv.length().toFixed(2) : 0, kvY: B.player ? +(B.player.kvY || 0).toFixed(2) : 0, stun: B.player ? +(B.player.stun || 0).toFixed(2) : 0,
      foeKv: B.enemy ? +B.enemy.kv.length().toFixed(2) : 0, foeKvY: B.enemy ? +(B.enemy.kvY || 0).toFixed(2) : 0 },
    phys: { me: B.player && B.player.phys ? { tier: B.player.phys.tier, down: +(B.player.phys.down || 0).toFixed(2), block: !!B.player.block } : null, foe: B.enemy && B.enemy.phys ? { tier: B.enemy.phys.tier, down: +(B.enemy.phys.down || 0).toFixed(2), block: !!B.enemy.block } : null, recoil: +(B.player?.recoilT || 0).toFixed(2) },
    deflected: B.deflects || 0, parries: B.parries || 0, inSmoke: !!B.inSmoke, smokes: B.smokes.length,
    time: +(B.time || 0).toFixed(1),
    aim: { on: !!B.aimOn, pos: B.aimPos ? { x: +B.aimPos.x.toFixed(2), z: +B.aimPos.z.toFixed(2) } : null, markVisible: !!(B.aimMark && B.aimMark.g.visible),
      rangeRing: !!(B.aimMark && B.aimMark.range && B.aimMark.range.visible) },
    pull: (() => { const pl = pullAimInfo(); const p = B.pull; if (!pl && !p) return null; return { on: !!(p && p.on), mode: p ? p.mode : '', dist: pl ? +pl.dist.toFixed(2) : null, lat: pl ? +pl.lat.toFixed(2) : null, hud: !!(el('mb-pullhud') && el('mb-pullhud').classList.contains('on')) }; })(),
    zoom: +B.zoom.toFixed(3), zoomLabel: zoomLabel(B.zoom), freeYaw: +B.freeYaw.toFixed(3), camYaw: +B.camYaw.toFixed(3),
    night: B.atmos && B.atmos.night ? +B.atmos.night().toFixed(2) : 0, nightLight: B.nightLight ? +B.nightLight.intensity.toFixed(2) : 0,
    huts: B.buildings.filter((b) => b.enter && b.alive).map((b) => b.id),
    exhaust: { me: B.player ? +(B.player.exhaust || 0).toFixed(2) : 0, foe: B.enemy ? +(B.enemy.exhaust || 0).toFixed(2) : 0 },
    sound: Sfx.muted ? 'off' : 'on', calm: Sfx.state(), airClicked: B.airClicked || null,
    sfxState: Sfx.ready(),
    radarHidden: !!(B.player && (B.player.inside || B.inSmoke)),
    lastDmg: B.lastDmg || null, reflect: B.lastReflect || null, lastImpact: B.lastImpact || null, lastCast: B.lastCast || null,
    floor: B.player ? +roofUnder(B.player).toFixed(2) : 0,
    craters: B.arena ? B.arena.stats().craters : 0, scorch: B.arena ? B.arena.stats().scorch : 0, debris: B.arena ? B.arena.stats().debris : 0,
  };
}

export const BattleDebug = {
  cast, toggleWard, setWard, finish, cycleTarget, voidGrip: () => castVoidGrip('debug'), kon: () => castKon('debug'), sinkhole: () => castSinkhole('debug'), bigSlash: () => castBigSlash('debug'), toggleSkin: () => toggleSkin(), resetBuildings: () => resetPracticeBuildings(), switchClass: (c) => switchPracticeClass(c), voiceSkill: (k) => voiceSkill(k, k),
  basic: (pw = 0.6, d = 0) => basicAttack(pw, 'button', d),
  notouch: (kind, value) => { const r = B.noTouch ? B.noTouch.simulate(kind, value) : null; drainIntents(); drawNoTouch(); return r; },
  seal: (pose, action) => { const r = B.hands ? B.hands.simulate('seal', { pose, action }) : null; drainIntents(); return { seal: r, prep: B.sealPrep || null }; },
  botZap: (pw = 0.3) => basicAttack(pw, 'bot', 0, 'bot'),
  melee: (mode = 'tap') => meleeAttack(mode, 1),
  slam: () => airSlam('player'),
  skillSlot: (i) => setSkillSlot(i),
  palOpen: () => { openPalette(); return !!skillHold.open; },
  palHit: (x, y) => paletteHit(x, y),
  run: (on) => { B.runBtn = !!on; return B.runBtn; },
  bubbleSet: (slot, pw = 0.8) => cast(slot, pw, 'button'),
  // 🎯 당겨서 사거리 조준 시험 — 버튼 중심에서 (dx,dy)만큼 당긴 상태를 만들어요
  pullAim: (dx = 60, dy = 0) => {
    const b = el('mb-skill'); if (!b) return null;
    const r = b.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    beginPull({ pointerId: 9101, clientX: cx, clientY: cy }, b, B.skillSlot, 'skill');
    movePull({ pointerId: 9101, clientX: cx + dx, clientY: cy + dy });
    const pl = pullAimInfo();
    return pl ? { slot: pl.slot, dist: +pl.dist.toFixed(2), lat: +pl.lat.toFixed(2), pos: { x: +pl.pos.x.toFixed(2), z: +pl.pos.z.toFixed(2) },
      mark: !!(B.aimMark && B.aimMark.g.visible), ring: !!(B.aimMark && B.aimMark.range && B.aimMark.range.visible),
      hud: !!(el('mb-pullhud') && el('mb-pullhud').classList.contains('on')) } : null;
  },
  pullFire: () => {
    const pl = pullAimInfo(), p = B.pull;
    const aim = pl ? pl.pos.clone() : null;
    const slot = p ? p.slot : -1;
    endPullVisual(); hideAim();
    if (!aim || slot < 0) return null;
    cast(slot, 0.85, 'button', null, aim);
    return { slot, aim: { x: +aim.x.toFixed(2), z: +aim.z.toFixed(2) } };
  },
  pullCancel: () => { endPullVisual(); hideAim(); return true; },
  captureInfo: () => (B.capture ? { who: B.capture.u === B.player ? 'player' : 'enemy', t: +B.capture.t.toFixed(2), dur: +B.capture.dur.toFixed(2) } : null),
  addSmoke: (x, z, r = 4, d = 4) => !!addSmoke(x, z, r, d),
  smokeAt: (who = 'player') => !!smokeAt(unitOf(who)),
  wardAge: () => (B.wardAt ? Math.round(performance.now() - B.wardAt) : -1),
  setAir: (h, who = 'player') => { const u = unitOf(who); if (u) { u.air = Math.max(0, +h || 0); u.kvY = 0; u.flying = false; } return u ? u.air : null; },
  quickLand: () => quickLand('debug'),
  enemyWard: (on) => { if (B.enemy) B.enemy.ward = on ? 999 : 0; return B.enemy ? B.enemy.ward : 0; },
  floors: () => B.buildings.filter((b) => b.alive && b.top > 0.4).map((b) => ({ id: b.id, top: +b.top.toFixed(2), r: +b.radius.toFixed(2), x: b.x, z: b.z, low: !!b.low })),
  cutArena: () => B.arena && B.arena.stats().cut,
  setDepth: (v) => { B.depthOverride = (v === null || v === undefined) ? null : clamp(+v, -1, 1); return B.depthOverride; },
  clearCd: () => { B.cds = B.cds.map(() => 0); B.basicCd = 0; B.gcd = 0; return true; },
  setZoom: (z) => applyZoom(+z),
  pinch: (z) => pinchZoom(+z),
  zoom: () => +B.zoom.toFixed(3),
  zoomBy: (d) => zoomBy(+d),
  aim: () => ({ on: !!B.aimOn, pos: B.aimPos ? { x: +B.aimPos.x.toFixed(2), z: +B.aimPos.z.toFixed(2) } : null, visible: !!(B.aimMark && B.aimMark.g.visible) }),
  gesture: (k) => { if (k === 'dash') return gestureDash(); if (k === 'land') return gestureLand(); if (k === 'zap') return handLightning(); if (k === 'focus') return handFocus(true); if (k === 'focusoff') return handFocus(false); return null; },
  focusFoe: (on) => (on === false ? handFocus(false) : focusFoe({})),
  hunt: () => (B.enemy ? { id: B.enemy.hunt || null, peek: +(B.enemy.peek || 0).toFixed(2), seen: B.enemy.seen !== false, searchT: +(B.enemy.searchT || 0).toFixed(1) } : null),
  handDepth, breakLock: () => breakLock(false),
  enterHouse: (side = 'player') => {
    const b = B.buildings.find((q) => q.enter && q.side === side && q.alive);
    if (!b || !B.player) return null;
    B.player.pos.set(b.x, 0, b.z);
    return b.id;
  },
  leaveHouse: () => {
    const b = B.player && B.player.inside;
    if (!b) return null;
    B.player.pos.set(b.x + b.front.x * (b.radius + 1.4), 0, b.z + b.front.z * (b.radius + 1.4));
    return true;
  },
  doorOf: (side = 'player') => {
    const b = B.buildings.find((q) => q.enter && q.side === side && q.alive);
    return b ? { id: b.id, x: +b.door.x.toFixed(2), z: +b.door.z.toFixed(2), front: { x: b.front.x, z: b.front.z }, inner: +b.inner.toFixed(2), radius: +b.radius.toFixed(2) } : null;
  },
  simulateHand: (k, v) => B.hands && B.hands.simulate(k, v),
  handOff: () => { B.handSkip = true; B.handAutoDone = true; try { B.hands && B.hands.stop && B.hands.stop(); } catch (e) { } return true; },
  handAuto: () => ({
    on: !!(B.hands && B.hands.on), autoDone: !!B.handAutoDone, skip: !!B.handSkip,
    retry: !!B.handRetry, perm: (B.hands && B.hands.S && B.hands.S.perm) || '',
    note: B.camNote ? B.camNote.kind : '', label: el('mb-handtoggle') ? el('mb-handtoggle').textContent : '',
  }),
  guide: () => {
    const g = el('mb-gestguide');
    if (!g) return null;
    const r = g.getBoundingClientRect();
    const cs = getComputedStyle(g);
    let saved = null; try { saved = JSON.parse(localStorage.getItem(GG_POS) || 'null'); } catch (e) { }
    return {
      fold: g.classList.contains('fold'), hidden: g.classList.contains('gone'), moved: g.classList.contains('moved'),
      opacity: +(+cs.opacity).toFixed(2), opacityVar: cs.getPropertyValue('--gg-op').trim(),
      x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
      rows: g.querySelectorAll('#mb-gg-list li').length, saved,
    };
  },
  panel: (open) => {
    if (open !== undefined && B.setPanel) B.setPanel(!!open);
    const p = el('mb-panel'), h = el('mb-hub');
    if (!p || !h) return null;
    const pr = p.getBoundingClientRect(), hr = h.getBoundingClientRect(), rr = el('mb-video-wrap').getBoundingClientRect();
    return {
      open: p.classList.contains('on'), expanded: h.getAttribute('aria-expanded'),
      hub: { x: Math.round(hr.x), y: Math.round(hr.y), w: Math.round(hr.width), h: Math.round(hr.height), on: h.classList.contains('on'), label: h.textContent.replace(/\s+/g, ' ').trim() },
      preview: { x: Math.round(rr.x), y: Math.round(rr.y), w: Math.round(rr.width), h: Math.round(rr.height), on: el('mb-video-wrap').classList.contains('on') },
      rect: { x: Math.round(pr.x), y: Math.round(pr.y), w: Math.round(pr.width), h: Math.round(pr.height) },
      showLabel: el('mb-gg-show') ? el('mb-gg-show').textContent : '',
      op: [...p.querySelectorAll('[data-op]')].filter((b) => b.classList.contains('on')).map((b) => b.dataset.op).join(','),
    };
  },
  state: debugState, targetInfo: () => (B.target ? { id: B.target.id, kind: B.target.kind } : null),
  setTime: (t) => { B.time = t; },
  lock: (id) => { B.lockId = id; },
  hoverT: () => B.player ? B.player.hoverT : 0,
  fly: (on) => { B.flyKey = !!on; B.flyDownAt = on ? 0 : B.flyDownAt; },
  flyToggle: () => { B.flyDownAt = performance.now(); B.flyBtn = true; flyPress(false); },
  jump: (who) => jump(who),
  gather: (on) => { B.gatherKey = !!on; },
  setKi: (v, f) => { B.player.ki = v; if (f !== undefined) B.enemy.ki = f; },
  tire: (who = 'player') => { const u = unitOf(who); markExhaust(u); return u ? +(u.exhaust || 0).toFixed(2) : null; },
  setFp: (on) => setFp(on),
  setHand: (m) => setHandMode(m),
  toggleHand: () => toggleHandMode(),
  handMode: () => B.handMode,
  setLook: (y, p) => { B.lookYaw = y; B.lookPitch = p || 0; },
  pitch: () => B.lookPitch,
  findFoe: () => findFoe(),
  enemyAir: (h, hold = true) => { const e = B.enemy; if (!e) return; e.air = h; e.energy = 1; e.flyHold = hold; e.flyFor = hold ? 30 : 0; },
  setAir: (h) => { const P = B.player; if (!P) return null; P.air = Math.max(0, Math.min(SKY_MAX, h)); P.energy = 1; P.flyMode = h > 0; P.hoverT = 8; return P.air; },
  magicPreview: () => B.sky && B.player ? B.sky.magicPreview(B.player.pos.clone().setY(B.player.air), { dir: { x: Math.sin(B.camYaw), z: Math.cos(B.camYaw) } }) : 0,
  sky: () => ({ circles: B.sky ? B.sky.circlesActive() : 0, air: B.player ? +B.player.air.toFixed(1) : 0, foeAir: B.enemy ? +B.enemy.air.toFixed(1) : 0, hi: +(B.skyHi || 0).toFixed(2), zone: B.sky && B.player ? B.sky.zone(B.player.air) : '', cam: B.camera ? {x:+B.camera.position.x.toFixed(1),y:+B.camera.position.y.toFixed(1),z:+B.camera.position.z.toFixed(1)} : null, pitch: +(B.pitchS||0).toFixed(2) }),
  unhold: () => { B.enemy.nextCast = 0; },
  joy: (x, z) => { B.joy.x = x; B.joy.z = z; },
  key: (code, down) => { B.keys[code] = !!down; },
  damageBuilding: (id, dmg, who = 'player') => { const b = B.buildings.find((x) => x.id === id); if (b) hitBuilding(b, dmg, b.pos.clone(), who); },
  damageBot: (dmg) => hitBot(dmg),
  knockFoe: (dmg = 60) => knockUnit(B.enemy, { dmg }, 1.2, B.player.pos.clone()),
  knockMe: (dmg = 60) => knockUnit(B.player, { dmg }, 1.2, B.enemy.pos.clone()),
  blastMe: (pw = 1) => { explosionWave(B.player.pos.clone().setY(B.player.air + 0.5), 7, pw); return { kv: +B.player.kv.length().toFixed(2), kvY: +(B.player.kvY || 0).toFixed(2) }; },
  blastFoe: (pw = 1) => { explosionWave(B.enemy.pos.clone().setY(B.enemy.air + 0.5), 7, pw); return { kv: +B.enemy.kv.length().toFixed(2), kvY: +(B.enemy.kvY || 0).toFixed(2) }; },
  blockMe: (dmg = 60) => { castBarrier('debug'); blockPush(B.player, { dmg }, B.enemy.pos.clone(), 1.2); },
  recoilMe: () => recoilUnit(B.player, V(Math.sin(B.player.face || 0), 0, Math.cos(B.player.face || 0)), 1.5),
  damagePlayer: (dmg, quiet = false) => hitPlayer(dmg, quiet),
  hold: () => { B.enemy.nextCast = 1e9; },
  botCast: (i) => { const sk = B.botSkills[i]; if (sk && B.player.alive) castSkill('bot', sk, 0.8, unitTarget(B.player, 'player')); },
  dash: (who = 'player') => dash(who),
  charge: (slot) => beginCharge(slot, 'button', 'dbg'),
  release: () => releaseCharge('button'),
  place: (x, z, ex, ez) => {
    const put = (u, px, pz) => { u.pos.set(px, 0, pz); u.last.set(px, 0, pz); u.vel.set(0, 0, 0); u.kv.set(0, 0, 0); u.air = 0; u.kvY = 0; u.slam = null; u.landing = null; };
    put(B.player, x, z);
    if (ex !== undefined) put(B.enemy, ex, ez);
  },
};
