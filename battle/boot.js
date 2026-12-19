/* ⚔️ 1:1 마법 배틀 — 진입 다리 (팜월드 ↔ 배틀 모드)
   ────────────────────────────────────────────────────────────────────────
   · 시작 화면의 '⚔️ 1:1 마법 배틀' 버튼 → 준비 창(직업 · 캐릭터 색 · 혼자/친구와)을 먼저 보여 줘요.
   · 친구와: 같은 팟 게임 방(초대 코드)에 있는 친구에게 초대를 보내고, 수락하면 둘이 같은 경기로 들어가요.
     방에 친구가 없으면 '방 만들고 초대하기'로 대기실을 열어 줘요.
   · 초대받은 쪽은 화면 위 카드에서 수락/거절. 아파트 대결 초대 카드에서도 '🔮 마법 배틀'을 고를 수 있어요.
   · index.html?battle=1 로 들어오면 바로 배틀(주소에 cls=가 있으면 준비 창 없이 — 시험용).
   · 팜월드 본체(game.js)는 window.__MB_ON 을 보고 그동안 화면을 그리지 않아요(한 줄 브릿지). */

import { open, close, isOpen, debugState, BattleDebug, PLAYER_COL, getHandMode, setHandMode, getGfx, setGfx, getFpsShow, setFpsShow } from './battle.js?v=2026.12.19.90';
import { createWeaveHands } from './weave.js?v=2026.12.19.90';
import { createLineHero, charStyle } from './linechar.js?v=2026.12.19.90';
import { startPolish, setPolishToast } from './polish.js?v=2026.12.19.90';
import { openStory } from './story.js?v=2026.12.19.90';
import { startImpact } from './impact.js?v=2026.12.19.90';
import { el as $ } from './util.js?v=2026.12.19.90';
startImpact();   // ⚡ 모험(game.js)도 같은 임팩트 프레임·속도선 공유
startPolish();
window.FarmWeave = { createWeaveHands };
window.FarmLine = { createLineHero, charStyle };   // ✏️ 모험(game.js) 라인 캐릭터 공유   // 🧶 모험(game.js) 1인칭 귀여운 손 빚기 공유

const params = new URLSearchParams(location.search);
const wantBattle = params.get('battle') === '1' || params.get('b') === '1';
const wantPractice = params.get('practice') === '1';
const wantSky = params.get('sky') === '1';
const CLASSES = [['mage', '🔮', '마법사', '불·얼음·번개'], ['archer', '🏹', '궁수', '멀리서 빠르게'], ['warrior', '⚔️', '전사', '가까이서 강하게']];
const PREF_KEY = 'mb-pref';
const hex = (c) => '#' + c.toString(16).padStart(6, '0');

function loadPref() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch (e) { }
  let cls = p.cls, color = p.color;
  try {
    if (typeof profile !== 'undefined' && profile) {
      if (!cls) cls = profile.cls;
    }
  } catch (e) { }
  if (params.get('cls')) cls = params.get('cls');
  if (!['mage', 'archer', 'warrior'].includes(cls)) cls = 'mage';
  if (typeof color !== 'number' || color < 0 || color >= PLAYER_COL.length) color = 6;   // 기본은 바닥과 잘 구분되는 진한 파랑
  let diff = params.get('diff') || p.diff;
  if (!['easy', 'normal', 'hard'].includes(diff)) diff = 'normal';
  return { cls, color, mode: p.mode === 'net' ? 'net' : 'ai', diff, hand: getHandMode() };
}
function savePref(p) { try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch (e) { } }

const net = () => window.FarmNet || null;
const myId = () => { const F = net(); return F && F.me ? F.me() : ''; };
const myNick = () => { const F = net(); return (F && F.nick && F.nick()) || '친구'; };
const newMatch = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const INV = { pending: null, timer: 0 };

/* ─────────────── 준비 창 ─────────────── */
const CSS = `
#mbSetup{position:fixed;inset:0;z-index:120;display:flex;align-items:center;justify-content:center;padding:8px;background:rgba(18,14,40,.62);backdrop-filter:blur(3px);font-family:inherit}
#mbSetup .card{width:min(430px,94vw);max-width:none;max-height:90dvh;display:flex;flex-direction:column;background:linear-gradient(170deg,#2c2160,#1b1640);color:#fff6dc;border:2.5px solid #8f74ff;border-radius:20px;padding:10px 12px 0;box-shadow:0 14px 40px rgba(0,0,0,.45);overflow:hidden}
#mbSetup .body{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding-right:2px}
#mbSetup .cols{display:grid;grid-template-columns:1fr;gap:0 16px}
#mbSetup .foot{flex:0 0 auto;padding:7px 0 9px;background:linear-gradient(180deg,rgba(27,22,64,.25),#1b1640 40%)}
#mbSetup h3{margin:0 0 1px;font-size:17px;text-align:center}
#mbSetup .sub{font-size:10.5px;opacity:.75;text-align:center;margin-bottom:6px}
#mbSetup .lab{font-size:12px;font-weight:900;margin:6px 2px 4px;opacity:.92}
#mbSetup .row{display:flex;gap:6px;flex-wrap:wrap}
#mbSetup .opt{flex:1 1 0;min-width:0;background:rgba(255,255,255,.08);color:#fff6dc;border:1.5px solid rgba(255,255,255,.18);border-radius:11px;padding:6px 4px;font-weight:900;font-size:12.5px;cursor:pointer;text-align:center;font-family:inherit;word-break:keep-all;line-height:1.25}
#mbSetup .opt small{display:block;font-size:9.5px;font-weight:700;opacity:.7;margin-top:1px}
#mbSetup .opt.on{background:rgba(143,116,255,.35);border-color:#ffd34d;box-shadow:0 0 0 2px rgba(255,211,77,.35)}
#mbSetup .sw{width:26px;height:26px;border-radius:50%;border:2.5px solid rgba(255,255,255,.25);cursor:pointer;padding:0}
#mbSetup .sw.on{border-color:#fff;box-shadow:0 0 0 2px #ffd34d}
#mbSetup .prev{display:flex;align-items:center;gap:8px;margin-top:6px;font-size:11px;opacity:.85}
#mbSetup .prev i{display:inline-block;width:34px;height:34px;border-radius:9px;background:#8f949c;position:relative;flex:0 0 auto}
#mbSetup .prev i b{position:absolute;left:10px;top:4px;width:15px;height:26px;border-radius:8px 8px 5px 5px}
#mbSetup .peers{display:flex;flex-direction:column;gap:5px;margin-top:5px}
#mbSetup .peer{display:flex;align-items:center;justify-content:space-between;background:rgba(255,255,255,.07);border-radius:10px;padding:4px 7px;font-weight:900;font-size:12.5px}
#mbSetup .note{font-size:10.5px;line-height:1.4;opacity:.85;margin-top:5px;min-height:14px}
#mbSetup .go{display:block;width:100%;margin-top:0;padding:10px;font-size:15.5px;font-weight:900;border-radius:13px;border:2px solid #3b2a7a;background:linear-gradient(160deg,#ffd34d,#ff9f5a);color:#3b2a1a;cursor:pointer;font-family:inherit}
#mbSetup .sm{padding:6px 10px;border-radius:10px;border:2px solid #3b2a7a;background:#ffd34d;color:#3b2a1a;font-weight:900;cursor:pointer;font-family:inherit;font-size:12px}
#mbSetup .x{background:transparent;border:0;color:#fff6dc;opacity:.7;font-size:12px;display:block;margin:4px auto 0;cursor:pointer;font-family:inherit;padding:2px 8px}
/* 화면이 넓을 때(Z 폴드 펼침·태블릿·가로)는 가로 2열로 — 높이를 절반으로 */
@media (min-width:600px){
  #mbSetup .card{width:min(700px,94vw)}
  #mbSetup .cols{grid-template-columns:1fr 1fr}
}
@media (orientation:landscape) and (max-height:520px){
  #mbSetup .card{max-height:94dvh;padding:8px 12px 0}
  #mbSetup h3{font-size:15px}
  #mbSetup .sub{display:none}
  #mbSetup .lab{margin:4px 2px 3px;font-size:11px}
  #mbSetup .opt{padding:4px 4px;font-size:11.5px}
  #mbSetup .go{padding:8px;font-size:14px}
}
.mbInv{position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:130;background:linear-gradient(170deg,#2c2160,#1b1640);color:#fff6dc;border:3px solid #8f74ff;border-radius:16px;padding:12px 14px;font-weight:900;text-align:center;box-shadow:0 6px 20px rgba(0,0,0,.4);max-width:90vw;font-size:14px}
.mbInv button{margin:8px 4px 0;padding:8px 14px;border-radius:12px;border:2px solid #3b2a7a;font-weight:900;cursor:pointer;font-family:inherit}
`;
function ensureCss() {
  if ($('mbSetupCss')) return;
  const s = document.createElement('style'); s.id = 'mbSetupCss'; s.textContent = CSS; document.head.appendChild(s);
}

function showSetup(preferNet = false) {
  ensureCss();
  closeSetup();
  const pref = loadPref();
  if (preferNet) pref.mode = 'net';
  const w = document.createElement('div'); w.id = 'mbSetup';
  w.innerHTML = `<div class="card">
    <h3>⚔️🔮 1:1 마법 배틀</h3><div class="sub">들어가기 전에 고르세요 · 고른 것은 다음에도 기억해요</div>
    <div class="body"><div class="cols">
      <div class="col">
        <div class="lab">직업</div><div class="row" id="mbsCls"></div>
        <div class="lab">캐릭터 색 <span style="font-weight:700;opacity:.7">(바닥과 구분되는 색)</span></div>
        <div class="row" id="mbsCol"></div>
        <div class="prev"><i><b id="mbsPrev"></b></i><span>투기장 바닥 위에서 이렇게 보여요</span></div>
      </div>
      <div class="col">
        <div class="lab">상대</div>
        <div class="row"><button class="opt" data-m="ai">🤖 혼자<small>AI와 바로 시작</small></button><button class="opt" data-m="net">👥 친구와<small>같은 방 친구 초대</small></button></div>
        <div id="mbsDiffBox"><div class="lab">AI 난이도</div>
        <div class="row" id="mbsDiff"><button class="opt" data-d="easy">🙂 쉬움<small>천천히·약하게</small></button><button class="opt" data-d="normal">😐 보통<small>기본</small></button><button class="opt" data-d="hard">😈 어려움<small>빠르고 세게</small></button></div></div>
        <div class="lab">🖐️ 손 모드 <span style="font-weight:700;opacity:.7">(조이스틱을 잡는 손)</span></div>
        <div class="row" id="mbsHand"><button class="opt" data-h="right">🖐️ 오른손<small>조이스틱 왼쪽</small></button><button class="opt" data-h="left">🫲 왼손<small>조이스틱 오른쪽</small></button></div>
        <div class="note" style="margin-top:4px">배틀 중에는 왼쪽 위 <b>✋ 손 조작</b> 패널(또는 L)에서 언제든 바꿀 수 있어요.</div>
        <div class="lab">🎨 품질 <span style="font-weight:700;opacity:.7">(모바일·패드는 가볍게 추천)</span></div>
        <div class="row" id="mbsGfx"><button class="opt" data-g="auto">🤖 자동<small>기기·속도 맞춤</small></button><button class="opt" data-g="low">🔋 가볍게<small>모바일·패드</small></button><button class="opt" data-g="high">✨ 고품질<small>노트북에서만</small></button></div>
        <div class="row" style="margin-top:5px"><button class="opt" id="mbsFps">📊 FPS 보기<small>화면 아래 프레임 수</small></button></div>
        <div id="mbsNet"></div>
      </div>
    </div></div>
    <div class="foot">
      <button class="go" id="mbsGo">▶ 시작</button>
      <button class="x" id="mbsX">닫기</button>
    </div>
  </div>`;
  document.body.appendChild(w);
  const clsRow = w.querySelector('#mbsCls'), colRow = w.querySelector('#mbsCol');
  for (const [k, em, kr, d] of CLASSES) {
    const b = document.createElement('button'); b.className = 'opt'; b.dataset.c = k;
    b.innerHTML = `${em} ${kr}<small>${d}</small>`;
    b.onclick = () => { pref.cls = k; paint(); };
    clsRow.appendChild(b);
  }
  PLAYER_COL.forEach((c, i) => {
    const b = document.createElement('button'); b.className = 'sw'; b.style.background = hex(c); b.dataset.i = i;
    b.setAttribute('aria-label', '색 ' + (i + 1));
    b.onclick = () => { pref.color = i; paint(); };
    colRow.appendChild(b);
  });
  w.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => { pref.mode = b.dataset.m; paint(); }; });
  w.querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => { pref.diff = b.dataset.d; paint(); }; });
  w.querySelectorAll('[data-h]').forEach((b) => { b.onclick = () => { pref.hand = b.dataset.h; setHandMode(pref.hand); paint(); }; });
  w.querySelectorAll('[data-g]').forEach((b) => { b.onclick = () => { setGfx(b.dataset.g); paint(); }; });
  w.querySelector('#mbsFps').onclick = () => { setFpsShow(!getFpsShow()); paint(); };
  w.querySelector('#mbsX').onclick = () => { cancelInvite(); closeSetup(); };
  w.querySelector('#mbsGo').onclick = () => {
    savePref(pref);
    if (pref.mode === 'ai') { closeSetup(); open({ cls: pref.cls, color: pref.color, diff: pref.diff }); return; }
    paintNet(true);
  };
  function paint() {
    clsRow.querySelectorAll('.opt').forEach((b) => b.classList.toggle('on', b.dataset.c === pref.cls));
    colRow.querySelectorAll('.sw').forEach((b) => b.classList.toggle('on', +b.dataset.i === pref.color));
    w.querySelectorAll('[data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === pref.mode));
    w.querySelectorAll('[data-d]').forEach((b) => b.classList.toggle('on', b.dataset.d === pref.diff));
    w.querySelectorAll('[data-h]').forEach((b) => b.classList.toggle('on', b.dataset.h === (pref.hand || 'right')));
    w.querySelectorAll('[data-g]').forEach((b) => b.classList.toggle('on', b.dataset.g === getGfx()));
    w.querySelector('#mbsFps').classList.toggle('on', getFpsShow());
    w.querySelector('#mbsDiffBox').style.display = pref.mode === 'ai' ? '' : 'none';
    w.querySelector('#mbsPrev').style.background = hex(PLAYER_COL[pref.color]);
    w.querySelector('#mbsGo').style.display = pref.mode === 'ai' ? '' : 'none';
    paintNet(false);
  }
  function paintNet() {
    const box = w.querySelector('#mbsNet');
    if (pref.mode !== 'net') { box.innerHTML = ''; return; }
    savePref(pref);
    const F = net();
    const peers = F && F.inRoom && F.inRoom() ? F.peerList() : [];
    box.innerHTML = '';
    if (!F) { box.innerHTML = '<div class="note">온라인 기능을 불러오는 중이에요. 잠시 후 다시 눌러 주세요.</div>'; return; }
    if (!peers.length) {
      const n = document.createElement('div'); n.className = 'note';
      n.textContent = F.inRoom() ? '같은 방에 아직 친구가 없어요. 초대 코드를 보내고 친구가 들어오면 여기에 이름이 나타나요.' : '친구와 하려면 먼저 방을 만들어 초대 코드를 보내요. 친구가 들어오면 대기실의 🔮 마법 배틀을 눌러요.';
      const b = document.createElement('button'); b.className = 'sm'; b.style.marginTop = '8px';
      b.textContent = F.inRoom() ? '📤 대기실 열기' : '👥 방 만들고 초대하기';
      b.onclick = () => { closeSetup(); F.lobby(); };
      box.append(n, b);
      return;
    }
    const list = document.createElement('div'); list.className = 'peers';
    for (const p of peers) {
      const r = document.createElement('div'); r.className = 'peer';
      const name = document.createElement('span'); name.textContent = '👤 ' + p.nick;
      const b = document.createElement('button'); b.className = 'sm'; b.textContent = '🔮 초대';
      b.onclick = () => sendInvite(p, pref);
      r.append(name, b); list.appendChild(r);
    }
    const n = document.createElement('div'); n.className = 'note'; n.id = 'mbsNote';
    n.textContent = INV.pending ? `${INV.pending.nick}님에게 초대를 보냈어요 · 기다리는 중…` : '초대할 친구를 고르세요.';
    box.append(list, n);
  }
  w._paint = paint;
  paint();
}
function closeSetup() { const w = $('mbSetup'); if (w) w.remove(); }
function setupNote(t) { const n = $('mbsNote'); if (n) n.textContent = t; }

/* ─────────────── 초대 주고받기 (팟 게임 방 채널 · ev 'mb…') ─────────────── */
function sendInvite(peer, pref) {
  const F = net(); if (!F) return;
  const match = newMatch();
  INV.pending = { match, to: peer.id, nick: peer.nick, cls: pref.cls, color: pref.color };
  F.send('mbinv', { to: peer.id, match, cls: pref.cls, color: pref.color, nick: myNick() });
  setupNote(`${peer.nick}님에게 초대를 보냈어요 · 기다리는 중…`);
  clearTimeout(INV.timer);
  INV.timer = setTimeout(() => {
    if (!INV.pending || INV.pending.match !== match) return;
    INV.pending = null;
    setupNote('답이 없어요. 다시 초대하거나 🤖 혼자로 시작해요.');
  }, 30000);
}
function cancelInvite() {
  const F = net();
  if (INV.pending && F) F.send('mbno', { to: INV.pending.to, match: INV.pending.match });
  INV.pending = null; clearTimeout(INV.timer);
}
function startNet(o) {
  closeSetup();
  const F = net(); if (F && F.closeOthers) F.closeOthers();
  open({ cls: o.cls, color: o.color, net: o.net });
}
function invitePrompt(p) {
  ensureCss();
  const old = $('mbInvCard'); if (old) old.remove();
  const pref = loadPref();
  const d = document.createElement('div'); d.className = 'mbInv'; d.id = 'mbInvCard';
  const cls = CLASSES.find((c) => c[0] === p.cls) || CLASSES[0];
  const t = document.createElement('div');
  t.textContent = `🔮 ${String(p.nick || '친구').slice(0, 10)}님(${cls[1]} ${cls[2]})이 마법 배틀에 초대했어요!`;
  const mine = CLASSES.find((c) => c[0] === pref.cls) || CLASSES[0];
  const ok = document.createElement('button'); ok.style.background = '#ffd34d'; ok.textContent = `⚔️ 수락 (${mine[1]} ${mine[2]})`;
  const ch = document.createElement('button'); ch.style.background = '#cbbcff'; ch.textContent = '직업·색 바꾸고 수락';
  const no = document.createElement('button'); no.style.background = '#eee'; no.textContent = '거절';
  const accept = (pf) => {
    d.remove();
    const F = net(); if (!F) return;
    const acc = { to: p.f || p.from, match: p.match, cls: pf.cls, color: pf.color, nick: myNick() };
    F.send('mbacc', acc); setTimeout(() => F.send('mbacc', acc), 700);   // 한 번 빠져도 다시
    startNet({ cls: pf.cls, color: pf.color, net: { match: p.match, host: false, peer: p.from, peerCls: p.cls, peerColor: p.color | 0, peerNick: String(p.nick || '친구').slice(0, 10) } });
  };
  ok.onclick = () => accept(pref);
  ch.onclick = () => {
    d.remove();
    showSetup(true);
    // 준비 창의 시작 버튼을 '수락'으로 바꿔 줘요
    const go = document.querySelector('#mbSetup #mbsGo'), box = document.querySelector('#mbSetup #mbsNet');
    if (box) { box.textContent = ''; const n = document.createElement('div'); n.className = 'note'; n.textContent = `${String(p.nick || '친구').slice(0, 10)}님의 초대에 답하는 중이에요.`; box.appendChild(n); }
    document.querySelectorAll('#mbSetup [data-m]').forEach((b) => { b.style.display = 'none'; });
    if (go) {
      go.style.display = ''; go.textContent = '⚔️ 이대로 수락';
      go.onclick = () => { const pf = loadPrefFromSetup(); savePref({ ...pf, mode: 'net' }); closeSetup(); accept(pf); };
    }
  };
  no.onclick = () => { d.remove(); const F = net(); if (F) F.send('mbno', { to: p.from, match: p.match }); };
  d.append(t, ok, ch, no);
  document.body.appendChild(d);
  setTimeout(() => { if (d.isConnected) d.remove(); }, 30000);
}
function loadPrefFromSetup() {
  const w = $('mbSetup'), pf = loadPref();
  if (!w) return pf;
  const c = w.querySelector('#mbsCls .opt.on'), s = w.querySelector('#mbsCol .sw.on');
  return { cls: c ? c.dataset.c : pf.cls, color: s ? +s.dataset.i : pf.color };
}
function onNet(p) {
  if (!p || typeof p.ev !== 'string') return;
  const me = myId();
  if (p.to && p.to !== me) return;
  if (p.ev === 'mbinv') {
    if (isOpen() || window.__MB_ON) { const F = net(); if (F) F.send('mbbusy', { to: p.from, match: p.match }); return; }
    invitePrompt(p);
    return;
  }
  if (p.ev === 'mbacc') {
    if (isOpen()) return;
    const P = INV.pending;
    if (!(P && P.match === p.match) && !p.direct) return;
    const pf = P || loadPref();
    INV.pending = null; clearTimeout(INV.timer);
    startNet({ cls: pf.cls, color: pf.color, net: { match: p.match, host: true, peer: p.from, peerCls: p.cls, peerColor: p.color | 0, peerNick: String(p.nick || '친구').slice(0, 10) } });
    return;
  }
  if (p.ev === 'mbno' || p.ev === 'mbbusy') {
    const card = $('mbInvCard'); if (card && p.ev === 'mbno') card.remove();
    if (INV.pending && INV.pending.match === p.match) {
      INV.pending = null; clearTimeout(INV.timer);
      setupNote(p.ev === 'mbbusy' ? '친구가 지금 다른 배틀 중이에요.' : '친구가 이번엔 거절했어요. 🤖 혼자로도 할 수 있어요.');
    }
  }
}
// 아파트 대결 초대 카드에서 '🔮 마법 배틀'을 고르면: 초대한 친구에게 바로 수락을 보내요(direct)
function acceptFrom(peerId, info = {}) {
  const F = net(); if (!F || !peerId) return;
  const pf = loadPref(), match = newMatch();
  const acc = { to: peerId, match, direct: 1, cls: pf.cls, color: pf.color, nick: myNick() };
  F.send('mbacc', acc); setTimeout(() => F.send('mbacc', acc), 700);
  startNet({ cls: pf.cls, color: pf.color, net: { match, host: false, peer: peerId, peerCls: info.cls, peerColor: info.color | 0, peerNick: String(info.nick || '친구').slice(0, 10) } });
}

/* ─────────────── 버튼 연결 ─────────────── */
function openBattle(e) {
  if (e) { e.preventDefault(); e.stopPropagation(); }
  if (params.get('cls')) { const p = loadPref(); open({ cls: p.cls, color: p.color, diff: p.diff }); return; }   // 시험·공유 주소: 바로
  showSetup(false);
}
function skipIntro() {
  const intro = $('intro');
  if (intro) { intro.classList.add('gone'); intro.style.display = 'none'; }
  const login = $('login');
  if (login) login.style.display = 'none';
}
function openPractice(e) {
  if (e) { e.preventDefault(); e.stopPropagation(); }
  const p = loadPref();
  open({ cls: p.cls, color: p.color, practice: true });
}
function openSky(e) {
  if (e) { e.preventDefault(); e.stopPropagation(); }
  const p = loadPref();
  open({ cls: p.cls, color: p.color, diff: p.diff, sky: true }); // ☁️ 캐릭터·스킬 해금 공유, 비행 전투 전용
}
function wire() {
  const skb = $('bSkyClash');
  if (skb && !skb.dataset.mbWired) { skb.dataset.mbWired = '1'; skb.addEventListener('click', openSky); }
  const sb=$('bStory'); if(sb&&!sb.dataset.storyWired){sb.dataset.storyWired='1';sb.addEventListener('click',(e)=>{e.preventDefault();e.stopPropagation();openStory((n)=>{const p=loadPref();open({cls:p.cls,color:p.color,diff:'normal',story:n||1});});});}
  const pb = $('bPractice');
  if (pb && !pb.dataset.mbWired) { pb.dataset.mbWired = '1'; pb.addEventListener('click', openPractice); }
  for (const [id, preferNet] of [['bMagBattle', false], ['bMagB', false], ['bLobbyBattle', true]]) {
    const b = $(id);
    if (b && !b.dataset.mbWired) {
      b.dataset.mbWired = '1';
      b.addEventListener('click', (e) => { if (preferNet) { e.preventDefault(); e.stopPropagation(); showSetup(true); } else openBattle(e); });
    }
  }
  // 결과 화면의 '마을로 돌아가기'가 팜월드 화면을 되살립니다
  window.__MB_ON_CLOSE = () => {
    let playing = false;
    try { playing = (typeof running !== 'undefined') && !!running; } catch (e) { }
    const login = $('login');
    if (login && !playing) login.style.display = '';
  };
}

window.MagBattle = { open: openBattle, practice: openPractice, sky: openSky, setup: showSetup, close, isOpen, state: debugState, debug: BattleDebug, onNet, acceptFrom };
window.__MB_DEBUG = BattleDebug;

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
else wire();
setTimeout(wire, 400);
setTimeout(wire, 1200);

if (wantBattle || wantPractice || wantSky) {
  skipIntro();
  const start = () => setTimeout(wantSky ? openSky : wantPractice ? openPractice : openBattle, 160);
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
}

export { open, close, isOpen };
