/* ✨ 상용 게임 폴리시 공통 모듈 — 전 모드(모험·1:1·기술연습·거인 진격·온라인) 공유
   ④ 날씨·시간대 ⑤ 환경 파티클 ⑦ UI 팝 ⑧ 퀘스트 가이드 ⑨ 기록·업적 ⑩ 접근성
   무거운 에셋 0, 캔버스 입자 상한 + 조용히 단계에서 확 줄어요. */
const ACC_KEY = 'pot-access-v1', REC_KEY = 'pot-records-v1';
function load(key, def) { try { return { ...def, ...JSON.parse(localStorage.getItem(key) || '{}') }; } catch (e) { return { ...def }; } }
function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }
export const access = load(ACC_KEY, { shakeOff: false, colorblind: false, flashOff: false });
export const records = load(REC_KEY, { wins: 0, kills: 0, titanKills: 0, domains: 0, parries: 0, blocks: 0, bestCombo: 0, skills: 0, ach: [] });
const ACH = [
  ['first-skill', '🎯 첫 스킬', () => records.skills >= 1],
  ['first-block', '🛡️ 첫 막기', () => records.blocks >= 1],
  ['first-parry', '✨ 첫 저스트 패링', () => records.parries >= 1],
  ['domain', '💀 영역전개', () => records.domains >= 1],
  ['titan-12', '👹 거인 12마리 처치', () => records.titanKills >= 12],
  ['combo-10', '🔥 10콤보', () => records.bestCombo >= 10],
  ['win-5', '🏆 5승', () => records.wins >= 5],
];
const QUESTS = [
  ['스킬을 한 번 써 보세요 (번호·버튼·음성)', () => records.skills >= 1],
  ['완전 결계(0번)로 공격을 막아 보세요', () => records.blocks >= 1],
  ['기를 다 모아 영역전개를 써 보세요', () => records.domains >= 1],
  ['거인 진격에서 거인을 처치해 보세요', () => records.titanKills >= 1],
  ['10콤보를 달성해 보세요', () => records.bestCombo >= 10],
];
let toastFn = null;
export function setPolishToast(fn) { toastFn = fn; }
export function record(kind, value = 1) {
  if (kind === 'combo') records.bestCombo = Math.max(records.bestCombo, value);
  else if (records[kind] !== undefined) records[kind] += value;
  save(REC_KEY, records);
  for (const [id, label, done] of ACH) {
    if (!records.ach.includes(id) && done()) {
      records.ach.push(id); save(REC_KEY, records);
      if (toastFn) toastFn(`🏅 업적 달성! ${label}`, 2400);
    }
  }
  paintGuide();
}
export function applyAccess() {
  document.body.classList.toggle('pot-colorblind', !!access.colorblind);
  document.body.classList.toggle('pot-noflash', !!access.flashOff);
  save(ACC_KEY, access);
}
export function setAccess(k, v) { access[k] = !!v; applyAccess(); return access[k]; }
export function shakeScale() { return access.shakeOff ? 0 : 1; }

/* ⑧ 퀘스트 가이드 칩 — 다음 목표 하나만, 닫으면 그날은 안 보여요 */
let guideEl = null;
function paintGuide() {
  if (!guideEl) return;
  const q = QUESTS.find(([, done]) => !done());
  if (!q) { guideEl.style.display = 'none'; return; }
  guideEl.textContent = `🧭 다음 목표: ${q[0]}  ✕`;
  guideEl.style.display = '';
}
function makeGuide() {
  try { if (localStorage.getItem('pot-guide-hide') === new Date().toDateString()) return; } catch (e) {}
  guideEl = document.createElement('button');
  guideEl.id = 'pot-guide';
  guideEl.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:65;background:rgba(20,26,40,.72);color:#fff8ea;border:1px solid rgba(255,255,255,.35);border-radius:999px;padding:7px 12px;font:700 12px system-ui;backdrop-filter:blur(6px);cursor:pointer;max-width:78vw;text-align:left';
  guideEl.onclick = () => { try { localStorage.setItem('pot-guide-hide', new Date().toDateString()); } catch (e) {} guideEl.remove(); guideEl = null; };
  document.body.appendChild(guideEl);
  paintGuide();
}

/* ④⑤ 날씨·시간대 + 환경 파티클: 시간대(노을·밤)와 날씨(맑음·비·눈)가 천천히 바뀌고,
   먼지·낙엽·반딧불·비·눈이 캔버스 한 장으로 가볍게 흘러요. */
let weather = 'clear', weatherAt = 0;
export function currentWeather() { return weather; }
function pickWeather() {
  const h = new Date().getHours();
  const night = h >= 19 || h < 6, dusk = h >= 16 && h < 19;
  const r = Math.random();
  weather = r < 0.18 ? 'rain' : r < 0.3 ? 'snow' : night ? 'fireflies' : dusk ? 'leaves' : 'dust';
  weatherAt = performance.now() + 90000 + Math.random() * 90000;
}
function makeEnv() {
  const cv = document.createElement('canvas');
  cv.id = 'pot-env';
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:4';
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, parts = [];
  const resize = () => { W = cv.width = Math.min(innerWidth, 1280); H = cv.height = Math.min(innerHeight, 900); };
  resize(); addEventListener('resize', resize);
  pickWeather();
  const calm = () => { try { return localStorage.getItem('mb-calm') || 'normal'; } catch (e) { return 'normal'; } };
  const spawn = () => ({ x: Math.random() * W, y: Math.random() * H, s: 0.6 + Math.random() * 1.8, ph: Math.random() * 6.28, v: 0.4 + Math.random() });
  let last = performance.now();
  const tick = (now) => {
    requestAnimationFrame(tick);
    if (document.hidden) { last = now; return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (now > weatherAt) pickWeather();
    const cap = calm() === 'quiet' ? 14 : calm() === 'flashy' ? 70 : 38;
    while (parts.length < cap) parts.push(spawn());
    if (parts.length > cap) parts.length = cap;
    ctx.clearRect(0, 0, W, H);
    const t = now / 1000;
    for (const p of parts) {
      if (weather === 'rain') { p.y += 620 * dt * p.v; p.x += 90 * dt; }
      else if (weather === 'snow') { p.y += 46 * dt * p.v; p.x += Math.sin(t * 1.4 + p.ph) * 22 * dt; }
      else if (weather === 'leaves') { p.y += 34 * dt * p.v; p.x += Math.sin(t + p.ph) * 34 * dt - 14 * dt; }
      else if (weather === 'fireflies') { p.x += Math.sin(t * 0.7 + p.ph) * 16 * dt; p.y += Math.cos(t * 0.9 + p.ph) * 12 * dt; }
      else { p.x += 12 * dt * p.v; p.y += Math.sin(t + p.ph) * 8 * dt; }
      if (p.y > H + 8) { p.y = -8; p.x = Math.random() * W; }
      if (p.x > W + 8) p.x = -8; if (p.x < -8) p.x = W + 8;
      if (weather === 'rain') {
        ctx.strokeStyle = 'rgba(170,210,255,.45)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 3, p.y + 13 * p.s); ctx.stroke();
      } else if (weather === 'snow') {
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s * 1.5, 0, 6.29); ctx.fill();
      } else if (weather === 'leaves') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(t * 1.6 + p.ph);
        ctx.fillStyle = 'rgba(232,150,70,.75)'; ctx.fillRect(-3 * p.s, -1.4 * p.s, 6 * p.s, 2.8 * p.s); ctx.restore();
      } else if (weather === 'fireflies') {
        const a = 0.35 + 0.55 * Math.abs(Math.sin(t * 1.8 + p.ph));
        ctx.fillStyle = `rgba(255,240,150,${a})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s * 1.7, 0, 6.29); ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(255,248,220,.35)';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 6.29); ctx.fill();
      }
    }
    // 노을·밤 시간대 틴트 (아주 옅게)
    const h = new Date().getHours();
    if (h >= 16 && h < 19) { ctx.fillStyle = 'rgba(255,140,60,.06)'; ctx.fillRect(0, 0, W, H); }
    else if (h >= 19 || h < 6) { ctx.fillStyle = 'rgba(30,40,90,.08)'; ctx.fillRect(0, 0, W, H); }
  };
  requestAnimationFrame(tick);
}

/* ⑦⑩ UI 팝·접근성 CSS */
function injectCss() {
  const st = document.createElement('style');
  st.textContent = `
    @keyframes pot-pop{0%{transform:scale(.82)}55%{transform:scale(1.14)}100%{transform:scale(1)}}
    .pot-pop{animation:pot-pop .28s ease-out}
    body.pot-colorblind canvas{filter:saturate(1.25) hue-rotate(-18deg) contrast(1.08)}
    body.pot-noflash #mb-flash,body.pot-noflash #flash{display:none!important}
  `;
  document.head.appendChild(st);
}
export function pop(el) { if (!el) return; el.classList.remove('pot-pop'); void el.offsetWidth; el.classList.add('pot-pop'); }

let started = false;
export function startPolish() {
  if (started) return; started = true;
  injectCss(); applyAccess(); makeEnv(); makeGuide();
  window.PotPolish = { access, records, record, setAccess, shakeScale, currentWeather, pop };
}
