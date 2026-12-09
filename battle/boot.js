/* ⚔️ 1:1 마법 배틀 — 진입 다리 (팜월드 ↔ 배틀 모드)
   ────────────────────────────────────────────────────────────────────────
   · 시작 화면(닉네임·직업 고르는 곳)에 '⚔️ 1:1 마법 배틀' 버튼을 붙여요.
   · index.html?battle=1 로 들어오면 오프닝·로그인을 건너뛰고 바로 배틀을 열어요.
   · 팜월드 본체(game.js)는 window.__MB_ON 을 보고 그동안 화면을 그리지 않아요(한 줄 브릿지).
   · 배틀을 닫으면 원래 화면으로 그대로 돌아옵니다. */

import { open, close, isOpen, debugState, BattleDebug } from './battle.js?v=2026.12.10.3';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const wantBattle = params.get('battle') === '1' || params.get('b') === '1';

function profileInfo() {
  // 주소에 cls=archer 처럼 적혀 있으면 그 직업으로 (시험·공유용), 아니면 시작 화면에서 고른 직업
  let cls = params.get('cls') || 'mage';
  let color = 0;
  try {
    if (typeof profile !== 'undefined' && profile) {
      cls = params.get('cls') || profile.cls || cls;
      color = profile.color | 0;
    }
  } catch (e) { }
  if (!['mage', 'archer', 'warrior'].includes(cls)) cls = 'mage';
  return { cls, color };
}

function btn() {
  return $('bMagBattle') || $('bMagB');
}

function openBattle(e) {
  if (e) { e.preventDefault(); e.stopPropagation(); }
  const p = profileInfo();
  open({ cls: p.cls, color: p.color });
}

function skipIntro() {
  const intro = $('intro');
  if (intro) { intro.classList.add('gone'); intro.style.display = 'none'; }
  const login = $('login');
  if (login) login.style.display = 'none';
}

function wire() {
  const b = btn();
  if (b && !b.dataset.mbWired) {
    b.dataset.mbWired = '1';
    b.addEventListener('click', openBattle);
  }
  // 결과 화면의 '마을로 돌아가기'가 팜월드 화면을 되살립니다
  window.__MB_ON_CLOSE = () => {
    let playing = false;
    try { playing = (typeof running !== 'undefined') && !!running; } catch (e) { }
    const login = $('login');
    if (login && !playing) login.style.display = '';
    const app = $('app');
    if (app && !playing && wantBattle) { /* ?battle=1 로 들어왔으면 로그인 화면으로 돌아가요 */ }
  };
}

window.MagBattle = { open: openBattle, close, isOpen, state: debugState, debug: BattleDebug };
window.__MB_DEBUG = BattleDebug;

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
else wire();
setTimeout(wire, 400);
setTimeout(wire, 1200);

if (wantBattle) {
  skipIntro();
  const start = () => setTimeout(openBattle, 160);
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
}

// 배틀 중 팜월드 쪽 프레임 루프는 브릿지가 멈춰요 (game.js frame()의 한 줄)
export { open, close, isOpen };
