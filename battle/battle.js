/* ⚔️ 팜월드 1:1 마법 배틀 — 배틀 본체
   ────────────────────────────────────────────────────────────────────────
   · 시작 화면의 '⚔️ 1:1 마법 배틀' 버튼(또는 index.html?battle=1)으로 들어와요.
   · 팜월드의 마법사(내 캐릭터)와 AI 마법사가 소드 월드의 마법을 주고받고,
     양 진영의 집·망루·성벽을 실제로 부숴요. 기존 마을 지키기·아파트 대결은 그대로예요.
   · 화면 스킬 버튼과 손 시뮬레이션(gesture.js)이 **같은 cast() 함수**를 불러요 → 똑같이 동작.
   · three는 farm-village가 이미 불러 둔 전역 THREE를 써요(새 라이브러리 0개). 렌더러/캔버스는
     배틀 전용으로 따로 만들어 닫을 때 확실히 정리해요(WebGL 문맥 손실 방지). */

import { SKILLS, SHIELD, BOT_SKILLS, SKILL_BY_KEY, slotForFingers } from './skills.js';
import { createVfx } from './vfx.js';
import { buildArena } from './arena.js';
import { createHands } from './gesture.js';

const THREE = window.THREE;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
const el = (id) => document.getElementById(id);

const CFG = {
  playerHp: 420, botHp: 420,
  botDmg: 15, playerSpeed: 6.2, botSpeed: 3.4,
  arenaR: 17, timeLimit: 180,
  cds: SKILLS.map((s) => s.cd),
};

const STYLE = `
#mb{position:fixed;inset:0;z-index:80;overflow:hidden;font-family:-apple-system,'Apple SD Gothic Neo','Pretendard','Malgun Gothic',sans-serif;color:#fff8ea;-webkit-user-select:none;user-select:none;touch-action:none;background:#8fd0ee}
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
.mb-hp{height:11px;border-radius:8px;background:rgba(0,0,0,.42);overflow:hidden;margin-top:4px;box-shadow:inset 0 1px 3px #0006}
.mb-hp>i{display:block;height:100%;width:100%;border-radius:8px;transition:width .18s ease}
.mb-hpwrap.p .mb-hp>i{background:linear-gradient(90deg,#4fb0ff,#9fe4ff)}
.mb-hpwrap.e .mb-hp>i{background:linear-gradient(90deg,#ff9a7a,#ff6b6b);margin-left:auto}
.mb-sub{font-size:10.5px;font-weight:800;opacity:.85;margin-top:3px;white-space:nowrap;overflow:hidden}
#mb-timer{align-self:center;background:rgba(12,20,32,.6);border:2px solid rgba(255,255,255,.28);border-radius:12px;padding:5px 10px;font-weight:900;font-size:15px;min-width:64px;text-align:center;text-shadow:0 1px 3px #000a}
#mb-obj{position:absolute;top:74px;left:50%;transform:translateX(-50%);z-index:5;background:rgba(12,20,32,.5);border:1.5px solid rgba(255,255,255,.2);border-radius:12px;padding:4px 12px;font-size:11.5px;font-weight:800;pointer-events:none;text-align:center;line-height:1.45}
#mb-bars{position:absolute;inset:0;pointer-events:none;z-index:4}
.mb-bbar{position:absolute;transform:translate(-50%,-100%);width:86px;text-align:center;font-size:9.5px;font-weight:900;text-shadow:0 1px 2px #000c;transition:opacity .2s}
.mb-bbar>span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:2px}
.mb-bbar>div{height:6px;border-radius:5px;background:rgba(0,0,0,.55);overflow:hidden;border:1px solid rgba(255,255,255,.35)}
.mb-bbar>div>i{display:block;height:100%;background:linear-gradient(90deg,#ffd08a,#ff8f4a)}
.mb-bbar.foe>div>i{background:linear-gradient(90deg,#ffb0b0,#ff5f5f)}
.mb-bbar.mine>div>i{background:linear-gradient(90deg,#9fe4ff,#4fb0ff)}
#mb-nums{position:absolute;inset:0;pointer-events:none;z-index:6;overflow:hidden}
#mb-foeplate{position:absolute;transform:translate(-50%,-100%);z-index:5;pointer-events:none;text-align:center;font-size:10px;font-weight:900;text-shadow:0 1px 3px #000c;display:none}
#mb-foeplate.on{display:block}
#mb-foeplate>div{width:92px;height:7px;border-radius:5px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.45);overflow:hidden;margin-top:2px}
#mb-foeplate>div>i{display:block;height:100%;background:linear-gradient(90deg,#ff9a7a,#ff4d4d)}
.mb-num{position:absolute;transform:translate(-50%,-50%);font-weight:900;font-size:19px;text-shadow:0 2px 4px #000b,0 0 10px currentColor;animation:mb-num .85s ease-out forwards;white-space:nowrap}
@keyframes mb-num{0%{opacity:0;transform:translate(-50%,-30%) scale(.7)}18%{opacity:1;transform:translate(-50%,-60%) scale(1.15)}100%{opacity:0;transform:translate(-50%,-150%) scale(1)}}
#mb-stick{position:absolute;left:22px;bottom:26px;width:128px;height:128px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.2),rgba(255,255,255,.06));border:2px solid rgba(255,255,255,.35);z-index:7;touch-action:none;box-shadow:0 6px 18px rgba(0,20,40,.3)}
#mb-stick>i{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fffdf5,#bfe6ff);box-shadow:0 3px 10px rgba(0,0,0,.35);pointer-events:none}
#mb-stick.hide{display:none}
#mb-skills{position:absolute;right:12px;bottom:22px;display:grid;grid-template-columns:repeat(2,64px);gap:8px;z-index:8}
.mb-sk{position:relative;width:64px;height:64px;border-radius:20px;border:3px solid rgba(255,255,255,.88);background:linear-gradient(165deg,#fffdf5,#ffe6c8);color:#5a3a1e;font-weight:900;font-size:11px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;box-shadow:0 4px 0 rgba(120,80,30,.55),0 8px 16px rgba(0,0,0,.28);touch-action:manipulation;padding:0}
.mb-sk:active{transform:translateY(3px);box-shadow:0 1px 0 rgba(120,80,30,.55)}
.mb-sk .em{font-size:21px;line-height:1}
.mb-sk .nm{font-size:10px;line-height:1.05;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 2px}
.mb-sk .cd{position:absolute;inset:0;border-radius:17px;background:rgba(10,20,35,.66);color:#fff;font-size:15px;display:none;align-items:center;justify-content:center;font-weight:900}
.mb-sk.off .cd{display:flex}
.mb-sk.armed{outline:3px solid #ffe28a;outline-offset:2px}
#mb-ward{position:absolute;right:152px;bottom:26px;width:76px;height:76px;border-radius:50%;border:3px solid rgba(255,255,255,.9);background:radial-gradient(circle at 36% 30%,#eafcff,#9fd8ff 72%);font-size:30px;z-index:8;box-shadow:0 5px 0 rgba(40,90,140,.5),0 10px 18px rgba(0,0,0,.28);touch-action:manipulation}
#mb-ward.on{background:radial-gradient(circle at 36% 30%,#ffffff,#57b6ff 70%);box-shadow:0 0 0 4px rgba(159,228,255,.55),0 0 26px rgba(120,210,255,.9)}
#mb-ward.off{filter:grayscale(.45) brightness(.85)}
#mb-handcard{position:absolute;left:12px;top:198px;z-index:8;background:rgba(12,20,32,.6);border:1.5px solid rgba(255,255,255,.25);border-radius:12px;padding:6px 10px;font-size:10.5px;font-weight:800;display:flex;flex-direction:column;gap:3px;min-width:104px;max-width:44vw;backdrop-filter:blur(6px);white-space:nowrap}
#mb-handcard.on{border-color:#8fe0ff;box-shadow:0 0 16px rgba(120,210,255,.45)}
#mb-handcard em{font-style:normal;color:#ffe28a}
#mb-video-wrap{position:absolute;left:12px;top:78px;width:94px;height:72px;border-radius:12px;overflow:hidden;border:2px solid rgba(255,255,255,.35);background:#0b1420;z-index:8;display:none}
#mb-video-wrap.on{display:block}
#mb-video{width:100%;height:100%;object-fit:cover;transform:scaleX(-1)}
#mb-handtoggle{position:absolute;left:12px;top:156px;z-index:8;border:2px solid rgba(255,255,255,.4);background:rgba(12,20,32,.62);color:#fff8ea;border-radius:12px;padding:7px 10px;font-size:11.5px;font-weight:900;touch-action:manipulation}
#mb-handtoggle.on{border-color:#8fe0ff;background:rgba(30,90,130,.75)}
#mb-exit{position:absolute;right:12px;top:78px;z-index:9;width:34px;height:34px;border-radius:50%;border:2px solid rgba(255,255,255,.45);background:rgba(12,20,32,.6);color:#fff;font-size:15px;font-weight:900;touch-action:manipulation}
#mb-toast{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);z-index:9;background:rgba(12,20,32,.78);border:2px solid rgba(255,255,255,.3);border-radius:16px;padding:10px 18px;font-size:14px;font-weight:900;opacity:0;transition:opacity .18s;pointer-events:none;text-align:center;max-width:76vw;line-height:1.4}
#mb-toast.on{opacity:1}
#mb-flash{position:absolute;inset:0;z-index:7;pointer-events:none;background:radial-gradient(circle,transparent 40%,rgba(255,80,60,.5));opacity:0;transition:opacity .25s}
#mb-over{position:absolute;inset:0;z-index:20;display:none;align-items:center;justify-content:center;background:rgba(6,12,20,.72);backdrop-filter:blur(4px)}
#mb-over.on{display:flex}
#mb-over .card{background:#fff8ea;color:#4a3424;border-radius:22px;padding:22px 20px;width:min(88vw,340px);text-align:center;box-shadow:0 18px 40px rgba(0,0,0,.45)}
#mb-over h2{margin:6px 0 4px;font-size:22px}
#mb-over p{margin:0 0 12px;font-size:12.5px;font-weight:800;line-height:1.5;opacity:.85}
#mb-over .b{display:block;width:100%;border:0;border-radius:14px;padding:13px;margin-top:8px;font-size:15px;font-weight:900;background:linear-gradient(160deg,#8fe08a,#4f9243);color:#fff;box-shadow:0 4px 0 #3a6c31}
#mb-over .b.ghost{background:#fff1d4;color:#4a3424;box-shadow:0 4px 0 #ecd3a2}
#mb-load{position:absolute;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:14px;background:#0f1a2a;color:#dff3ff;font-weight:900;font-size:14px}
#mb-load .spin{width:44px;height:44px;border-radius:50%;border:4px solid rgba(255,255,255,.2);border-top-color:#8fe0ff;animation:mb-spin .9s linear infinite}
@keyframes mb-spin{to{transform:rotate(360deg)}}
#mb-load.hide{display:none}
@media (max-width:520px){
  .mb-hpwrap{max-width:43vw;padding:5px 7px}
  .mb-name{font-size:11px}
  .mb-sub{font-size:9.5px}
  #mb-timer{min-width:50px;font-size:13px;padding:4px 7px}
  .mb-sk{width:58px;height:58px;border-radius:18px}
  #mb-skills{grid-template-columns:repeat(2,58px);right:10px;bottom:18px}
  #mb-ward{right:136px;bottom:20px;width:68px;height:68px;font-size:26px}
  #mb-stick{width:112px;height:112px;left:16px;bottom:20px}
  #mb-handcard{font-size:10px;min-width:100px;padding:5px 8px;top:190px}
  #mb-obj{font-size:10px;max-width:74vw;padding:3px 9px}
  #mb-video-wrap{width:80px;height:62px}
  #mb-handtoggle{top:146px}
  .mb-num{font-size:17px}
}
`;

/* ══════════════════════ 상태 ══════════════════════ */
const B = {
  open: false, ready: false, over: false,
  scene: null, camera: null, renderer: null, arena: null, vfx: null, hands: null,
  hero: null, bot: null,
  player: null, enemy: null,
  buildings: [], projectiles: [],
  keys: {}, joy: { x: 0, z: 0, active: false, id: null },
  target: null, lockId: '',
  cds: SKILLS.map(() => 0), gcd: 0, wardUntil: 0, wardOn: false, botWardUntil: 0,
  time: CFG.timeLimit, raf: 0, last: 0, shake: 0, camYaw: 0,
  cls: 'mage', colorIdx: 0, result: '',
  pressed: -1, handOn: false, hitFlash: 0,
};

const PLAYER_COL = [0xffd34d, 0xff8fb8, 0x7fd0ff, 0x8fe08a, 0xb99cff, 0xff9f5a];
const CLASS_LABEL = { mage: '마법사', archer: '궁수', warrior: '전사' };
const CLASS_EM = { mage: '🧙', archer: '🏹', warrior: '⚔️' };

/* ══════════════════════ 작은 소리 (외부 파일 0개, WebAudio 합성) ══════════════════════ */
const Sfx = (() => {
  let ctx = null;
  const ac = () => {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; } }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => { });
    return ctx;
  };
  function tone(f1, f2, dur, vol = 0.14, type = 'sine') {
    const c = ac(); if (!c) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f1, c.currentTime);
    o.frequency.exponentialRampToValueAtTime(Math.max(30, f2), c.currentTime + dur);
    g.gain.setValueAtTime(vol, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + dur + 0.02);
  }
  function noise(dur, vol = 0.16, freq = 900) {
    const c = ac(); if (!c) return;
    const n = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, n, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = c.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(c.destination); src.start();
  }
  return {
    cast: (k) => { if (k === 'thunder') { noise(0.28, 0.2, 2600); tone(1200, 180, 0.3, 0.1, 'sawtooth'); } else if (k === 'frost') tone(1500, 700, 0.18, 0.1, 'triangle'); else if (k === 'meteor') { tone(140, 60, 0.5, 0.16, 'sawtooth'); } else { noise(0.18, 0.12, 1400); tone(420, 160, 0.2, 0.1, 'sine'); } },
    boom: () => { noise(0.36, 0.22, 620); tone(150, 45, 0.4, 0.16, 'sine'); },
    ward: (on) => tone(on ? 660 : 330, on ? 990 : 220, 0.22, 0.1, 'triangle'),
    hurt: () => { noise(0.16, 0.18, 400); tone(220, 90, 0.2, 0.1, 'square'); },
    win: () => { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f, 0.22, 0.12, 'triangle'), i * 130)); },
    lose: () => { [440, 349, 262].forEach((f, i) => setTimeout(() => tone(f, f * 0.9, 0.3, 0.13, 'sine'), i * 170)); },
  };
})();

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
    <canvas id="mb-canvas"></canvas>
    <div id="mb-top">
      <div class="mb-hpwrap p"><div class="mb-name"></div><div class="mb-hp"><i></i></div><div class="mb-sub"></div></div>
      <div id="mb-timer">3:00</div>
      <div class="mb-hpwrap e"><div class="mb-name">🤖 AI 마법사</div><div class="mb-hp"><i></i></div><div class="mb-sub"></div></div>
    </div>
    <div id="mb-obj"></div>
    <div id="mb-bars"></div>
    <div id="mb-nums"></div>
    <div id="mb-foeplate"><b>🤖 AI 마법사</b><div><i></i></div></div>
    <div id="mb-flash"></div>
    <div id="mb-stick"><i></i></div>
    <div id="mb-skills">
      ${SKILLS.map((s, i) => `<button class="mb-sk" data-slot="${i}"><span class="em">${s.em}</span><span class="nm">${i + 1} ${s.krShort || s.kr}</span><span class="cd"></span></button>`).join('')}
    </div>
    <button id="mb-ward">🛡️</button>
    <div id="mb-handcard"></div>
    <div id="mb-video-wrap"><video id="mb-video" playsinline muted autoplay></video></div>
    <button id="mb-handtoggle">✋ 손 조작 켜기</button>
    <button id="mb-exit">✕</button>
    <div id="mb-toast"></div>
    <div id="mb-over"><div class="card">
      <div style="font-size:40px" id="mb-over-em">🏆</div>
      <h2 id="mb-over-title">승리!</h2>
      <p id="mb-over-sub"></p>
      <button class="b" id="mb-again">다시 싸우기</button>
      <button class="b ghost" id="mb-back">마을로 돌아가기</button>
    </div></div>
    <div id="mb-load"><div class="spin"></div>마법 투기장을 세우는 중…</div>`;
  document.body.appendChild(root);

  // 버튼 → 스킬 (손 시뮬레이션과 같은 cast 함수를 불러요)
  root.querySelectorAll('.mb-sk').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); cast(Number(btn.dataset.slot), 0.8, 'button'); });
  });
  el('mb-ward').addEventListener('pointerdown', (e) => { e.preventDefault(); toggleWard('button'); });
  el('mb-exit').addEventListener('click', () => close());
  el('mb-handtoggle').addEventListener('click', async () => {
    el('mb-handtoggle').setAttribute('disabled', '1');
    const wasOn = B.hands ? B.hands.on : false;
    const ok = await toggleHands();
    el('mb-handtoggle').removeAttribute('disabled');
    el('mb-video-wrap').classList.toggle('on', !!ok);
    el('mb-handtoggle').classList.toggle('on', !!ok);
    el('mb-handtoggle').textContent = ok ? '✋ 손 조작 끄기' : '✋ 손 조작 켜기';
    if (!ok && !wasOn) toast('카메라 없이도 아래 마법 버튼으로 그대로 놀 수 있어요', 2400);
  });
  el('mb-again').addEventListener('click', () => { if (!B.ready) return; el('mb-over').classList.remove('on'); resetMatch(); toast('⚔️ 다시 시작!', 1200); });
  el('mb-back').addEventListener('click', () => close());

  // 조이스틱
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
  stick.addEventListener('pointerdown', (e) => { e.preventDefault(); B.joy.active = true; B.joy.id = e.pointerId; stick.setPointerCapture(e.pointerId); stickMove(e); });
  stick.addEventListener('pointermove', (e) => { if (B.joy.active && e.pointerId === B.joy.id) stickMove(e); });
  const stickEnd = (e) => {
    if (!B.joy.active) return;
    B.joy.active = false; B.joy.x = B.joy.z = 0; knob.style.transform = 'translate(0,0)';
    try { stick.releasePointerCapture(e.pointerId); } catch (err) { }
  };
  stick.addEventListener('pointerup', stickEnd);
  stick.addEventListener('pointercancel', stickEnd);
}

/* ══════════════════════ 유틸 ══════════════════════ */
function toast(text, ms = 1600) {
  const t = el('mb-toast'); if (!t) return;
  t.textContent = text; t.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('on'), ms);
}

function shake(power = 1) { B.shake = Math.min(1.4, B.shake + power); }

function project(v3) {
  if (!B.camera) return { x: -999, y: -999 };
  const p = v3.clone().project(B.camera);
  const w = B.renderer.domElement.clientWidth, h = B.renderer.domElement.clientHeight;
  return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, z: p.z };
}

function dmgText(worldPos, text, color = '#ffe28a', big = false) {
  const box = el('mb-nums'); if (!box) return;
  const p = project(worldPos);
  if (p.z > 1) return;
  const d = document.createElement('div');
  d.className = 'mb-num';
  d.textContent = text;
  d.style.left = p.x + 'px'; d.style.top = p.y + 'px';
  d.style.color = color;
  if (big) d.style.fontSize = '25px';
  box.appendChild(d);
  setTimeout(() => d.remove(), 900);
}

/* ══════════════════════ 캐릭터 ══════════════════════ */
function fallbackHero(color) {
  // FBX를 못 받았을 때를 위한 마법사 — 도형이라도 실루엣은 제대로 (모자·로브·지팡이)
  const g = new THREE.Group();
  const robe = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.25, 12), new THREE.MeshLambertMaterial({ color }));
  robe.position.y = 0.62; robe.castShadow = true; g.add(robe);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), new THREE.MeshLambertMaterial({ color: 0xffe0bd }));
  head.position.y = 1.38; head.castShadow = true; g.add(head);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.72, 12), new THREE.MeshLambertMaterial({ color: 0x3f5fbf }));
  hat.position.y = 1.78; hat.rotation.z = 0.12; hat.castShadow = true; g.add(hat);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.06, 14), new THREE.MeshLambertMaterial({ color: 0x33509f }));
  brim.position.y = 1.5; g.add(brim);
  const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.6, 6), new THREE.MeshLambertMaterial({ color: 0x8a5f3c }));
  staff.position.set(0.52, 0.9, 0.06); staff.castShadow = true; g.add(staff);
  const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 0), new THREE.MeshBasicMaterial({ color: 0x9fe4ff }));
  gem.position.set(0.52, 1.76, 0.06); g.add(gem);
  g.userData.gem = gem;
  return g;
}

/* 직업별 장비: 팜월드의 마법사·궁수·전사가 배틀에서도 한눈에 구분되게 */
function addGear(root, cls, color, dark = false) {
  const g = new THREE.Group();
  const cloth = new THREE.MeshLambertMaterial({ color: dark ? 0x4a2a3a : color });
  const metal = new THREE.MeshLambertMaterial({ color: dark ? 0x6a6a78 : 0xd8dde6 });
  const wood = new THREE.MeshLambertMaterial({ color: 0x8a5f3c });
  if (cls === 'archer') {
    // 활 + 화살통
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 6, 18, Math.PI * 1.25), wood);
    bow.position.set(0.42, 1.0, 0.16);
    bow.rotation.set(0, 0.4, Math.PI / 2);
    g.add(bow);
    const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.5, 8), cloth);
    quiver.position.set(-0.28, 1.12, -0.18); quiver.rotation.z = 0.35;
    g.add(quiver);
  } else if (cls === 'warrior') {
    // 검 + 방패
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.95, 0.02), metal);
    blade.position.set(0.44, 1.02, 0.16); blade.rotation.z = -0.16;
    g.add(blade);
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.06), wood);
    hilt.position.set(0.44, 0.54, 0.16);
    g.add(hilt);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 12), cloth);
    shield.position.set(-0.4, 0.92, 0.1); shield.rotation.set(Math.PI / 2, 0, 0.2);
    g.add(shield);
  } else {
    // 마법사 모자 + 지팡이
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.62, 12), cloth);
    hat.position.set(0, 1.82, -0.02); hat.rotation.z = dark ? -0.1 : 0.1;
    g.add(hat);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.05, 14), cloth);
    brim.position.set(0, 1.56, -0.02);
    g.add(brim);
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6), wood);
    staff.position.set(0.5, 0.78, 0.1);
    g.add(staff);
    const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), new THREE.MeshBasicMaterial({ color: dark ? 0xff6a6a : 0x9fe4ff }));
    gem.position.set(0.5, 1.6, 0.1);
    g.add(gem);
    g.userData.gem = gem;
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  root.add(g);
  return g;
}

function loadHeroModel() {
  return new Promise((resolve) => {
    try {
      const b64 = window.PLAYER_FBX;
      if (b64 && THREE.FBXLoader) {
        const bin = atob(b64), u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        const obj = new THREE.FBXLoader().parse(u.buffer, 'assets/player_tex/');
        obj.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(obj), sz = new THREE.Vector3(), c = new THREE.Vector3();
        box.getSize(sz); box.getCenter(c);
        const s = 1.62 / (sz.y || 1);
        obj.scale.multiplyScalar(s);
        obj.position.set(-c.x * s, -box.min.y * s, -c.z * s);
        const g = new THREE.Group();
        g.add(obj);
        g.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true; o.frustumCulled = false;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            mats.forEach((m) => { if (m) { m.side = THREE.DoubleSide; } });
          }
        });
        g.userData.fbx = obj;
        resolve(g);
        return;
      }
    } catch (e) { /* 아래 fallback으로 */ }
    resolve(null);
  });
}

function tintHero(root, color, accent, amount = 0.16) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    o.material = Array.isArray(o.material) ? mats.map((m) => m) : o.material;
    mats.forEach((m) => {
      if (!m) return;
      if (m.color) m.color.lerp(new THREE.Color(color), amount);
    });
  });
  // 발밑 색 링으로 진영을 표시해요
  const ringM = new THREE.Mesh(
    new THREE.RingGeometry(0.52, 0.72, 32),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
  );
  ringM.rotation.x = -Math.PI / 2;
  ringM.position.y = 0.04;
  root.add(ringM);
}

/* ══════════════════════ 시작 ══════════════════════ */
export async function open(opts = {}) {
  if (B.open) return;
  ensureDom();
  B.open = true;
  B.ready = false; B.over = false; B.result = '';
  B.cls = opts.cls || 'mage';
  B.colorIdx = typeof opts.color === 'number' ? opts.color : 0;
  window.__MB_ON = true;
  document.body.classList.add('mb-open');
  el('mb').classList.remove('hidden');
  el('mb-load').classList.remove('hide');
  el('mb-over').classList.remove('on');
  el('mb-toast').classList.remove('on');

  if (!THREE) { el('mb-load').textContent = '3D 라이브러리를 못 찾았어요'; return; }
  B.scene = new THREE.Scene();
  B.scene.fog = new THREE.Fog(0xcfe9f5, 44, 108);
  B.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 400);

  // 닫을 때 문맥을 반납하므로, 다시 열 때는 새 캔버스를 써요 (같은 캔버스에는 새 WebGL 문맥을 못 만들어요)
  const oldCanvas = el('mb-canvas');
  const canvas = document.createElement('canvas');
  canvas.id = 'mb-canvas';
  if (oldCanvas) oldCanvas.replaceWith(canvas);
  else el('mb').prepend(canvas);
  canvas.addEventListener('pointerdown', (e) => {
    if (!B.ready || B.over) return;
    pickTarget(e.clientX, e.clientY);
  });
  B.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth > 900 ? 2 : 1.6);
  B.renderer.setPixelRatio(dpr);
  B.renderer.outputEncoding = THREE.sRGBEncoding;
  B.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  B.renderer.toneMappingExposure = 1.02;
  B.renderer.shadowMap.enabled = window.innerWidth > 700;
  B.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  resize();

  B.arena = await buildArena(THREE, {});
  B.scene.add(B.arena.group);
  B.buildings = B.arena.buildings;

  const heroProto = await loadHeroModel();
  const color = PLAYER_COL[B.colorIdx % PLAYER_COL.length];
  const mkHero = () => {
    const g = heroProto ? THREE.SkeletonUtils ? THREE.SkeletonUtils.clone(heroProto) : heroProto.clone(true) : fallbackHero(color);
    return g;
  };
  B.hero = mkHero();
  B.player = {
    obj: B.hero, pos: new THREE.Vector3(0, 0, 7.6), hp: CFG.playerHp, max: CFG.playerHp,
    face: Math.PI, castT: 0, bob: 0, alive: true,
  };
  tintHero(B.hero, color, 0x9fe4ff, 0.14);
  addGear(B.hero, B.cls, color, false);
  B.hero.position.copy(B.player.pos);
  B.hero.rotation.y = Math.PI;
  B.scene.add(B.hero);

  B.bot = mkHero();
  B.enemy = {
    obj: B.bot, pos: new THREE.Vector3(0.5, 0, -7.6), hp: CFG.botHp, max: CFG.botHp,
    face: 0, castT: 1.6, bob: 0, alive: true, nextCast: 1.8, strafe: 1, target: 'player',
  };
  tintHero(B.bot, 0xff5d5d, 0xff4d4d, 0.5);
  B.enemyCls = B.cls === 'mage' ? 'warrior' : 'mage';
  addGear(B.bot, B.enemyCls, 0x8a3a5a, true);
  B.bot.position.copy(B.enemy.pos);
  B.bot.rotation.y = 0;
  B.scene.add(B.bot);

  B.vfx = createVfx(THREE, B.scene, { onShake: (p) => shake(p) });
  B.vfx.makeWard(1.4);
  B.vfx.ward.m.position.copy(B.player.pos).add(new THREE.Vector3(0, 0.95, 0));

  // 손 시뮬레이션: 손가락 장전 → 주먹 차징 → 펴면 발동, 왼손 5손가락 = 결계
  B.hands = createHands({
    onLoad: (slot) => { B.pressed = slot; markArmed(slot); },
    onCharge: (slot) => { toast(`${SKILLS[slot].em} ${SKILLS[slot].kr} 차징 — 주먹을 펴면 발동!`, 1200); },
    onCast: (slot, power) => cast(slot, power, 'hand'),
    onWard: (on) => setWard(on, 'hand'),
    onLog: () => { },
    onState: () => { },
  });
  B.hands.video(el('mb-video'));
  B.hands.attach(el('mb-handcard'));

  bindInput();
  resetMatch();
  B.ready = true;
  el('mb-load').classList.add('hide');
  el('mb-handcard').textContent = '✋ 손 조작 꺼짐 · 버튼으로 놀아요';
  toast(`⚔️ ${CLASS_EM[B.cls]} ${CLASS_LABEL[B.cls]} vs 🤖 AI 마법사 — 상대 건물을 부수거나 적을 쓰러뜨리세요!`, 3200);
  B.last = performance.now();
  loop(B.last);
}

function resetMatch() {
  B.over = false; B.result = '';
  B.time = CFG.timeLimit;
  B.cds = SKILLS.map(() => 0); B.gcd = 0;
  B.projectiles.forEach((p) => p.dispose && p.dispose());
  B.projectiles = [];
  B.vfx.clear();
  B.player.pos.set(0, 0, 7.6); B.player.hp = B.player.max; B.player.alive = true;
  B.enemy.pos.set(0.5, 0, -7.6); B.enemy.hp = B.enemy.max; B.enemy.alive = true; B.enemy.nextCast = 1.6;
  B.enemy.obj.visible = true; B.player.obj.visible = true;
  B.bot.rotation.set(0, 0, 0);
  B.hero.rotation.set(0, Math.PI, 0);
  setWard(false, 'reset');
  B.enemy.ward = 0;
  B.lockId = ''; B.target = null;
  B.shake = 0;
  for (const b of B.buildings) {
    b.hp = b.max; b.alive = true; b.mesh.visible = true; b.mesh.scale.setScalar(1); b.hitFlash = 0;
    b.mesh.rotation.set(0, 0, 0);
  }
  if (B.rubble) {
    for (const g of B.rubble) {
      B.scene.remove(g);
      g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    }
    B.rubble = [];
  }
  el('mb-over').classList.remove('on');
  el('mb-bars').innerHTML = '';
  B.buildings.forEach((b) => {
    const d = document.createElement('div');
    d.className = 'mb-bbar ' + (b.side === 'enemy' ? 'foe' : 'mine');
    d.innerHTML = `<span>${b.type === 'HOUSE' ? '🏠' : b.type === 'TOWER' ? '🗼' : '🧱'} ${b.name}</span><div><i></i></div>`;
    el('mb-bars').appendChild(d);
    b.bar = d; b.barFill = d.querySelector('i');
  });
  updateHud();
}

/* ══════════════════════ 입력 ══════════════════════ */
function bindInput() {
  if (bindInput._done) { pickTarget._canvasBound = false; }
  if (bindInput._done) return;
  bindInput._done = true;
  const keyMap = { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  window.addEventListener('keydown', (e) => {
    if (!B.open) return;
    if (keyMap[e.code]) { B.keys[e.code] = true; e.preventDefault(); }
    if (/^Digit[1-4]$/.test(e.code)) cast(Number(e.code.slice(5)) - 1, 0.85, 'key');
    if (e.code === 'KeyQ' || e.code === 'ShiftLeft') { toggleWard('key'); e.preventDefault(); }
    if (e.code === 'Escape') close();
  });
  window.addEventListener('keyup', (e) => { if (keyMap[e.code]) B.keys[e.code] = false; });
  window.addEventListener('resize', () => { if (B.open) resize(); });
}

function pickTarget(cx, cy) {
  const rect = el('mb-canvas').getBoundingClientRect();
  const nx = (cx - rect.left) / rect.width * 2 - 1;
  const ny = -((cy - rect.top) / rect.height * 2 - 1);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(nx, ny), B.camera);
  // 적 캐릭터 먼저
  const hitBot = ray.intersectObject(B.bot, true);
  if (hitBot.length) {
    B.lockId = 'bot';
    toast('🎯 AI 마법사 조준', 900);
    return;
  }
  for (const b of B.buildings) {
    if (b.side !== 'enemy' || !b.alive) continue;
    const hit = ray.intersectObject(b.mesh, true);
    if (hit.length) { B.lockId = b.id; toast(`🎯 ${b.name} 조준`, 900); return; }
  }
}

function moveInput() {
  let x = B.joy.x, z = B.joy.z;
  if (B.keys.KeyW || B.keys.ArrowUp) z -= 1;
  if (B.keys.KeyS || B.keys.ArrowDown) z += 1;
  if (B.keys.KeyA || B.keys.ArrowLeft) x -= 1;
  if (B.keys.KeyD || B.keys.ArrowRight) x += 1;
  const l = Math.hypot(x, z);
  if (l > 1) { x /= l; z /= l; }
  return { x, z, moving: l > 0.12 };
}

/* ══════════════════════ 조준·대상 ══════════════════════ */
function aliveEnemyBuildings() { return B.buildings.filter((b) => b.side === 'enemy' && b.alive); }
function aliveMyBuildings() { return B.buildings.filter((b) => b.side === 'player' && b.alive); }

function currentTarget() {
  if (B.lockId === 'bot' && B.enemy.alive) return { kind: 'bot', obj: B.enemy.obj, pos: B.enemy.pos.clone().add(new THREE.Vector3(0, 1.05, 0)), id: 'bot' };
  const locked = B.buildings.find((b) => b.id === B.lockId && b.alive && b.side === 'enemy');
  if (locked) return { kind: 'building', b: locked, obj: locked.mesh, pos: locked.pos.clone(), id: locked.id };
  // 1:1이니까 살아 있는 AI 마법사를 먼저 노려요 (멀리 있으면 건물)
  if (B.enemy.alive && B.enemy.pos.distanceTo(B.player.pos) < 26) {
    return { kind: 'bot', obj: B.enemy.obj, pos: B.enemy.pos.clone().add(new THREE.Vector3(0, 1.05, 0)), id: 'bot' };
  }
  // 자동 조준: 가까운 적 건물 → AI
  const list = aliveEnemyBuildings();
  let best = null, bd = 1e9;
  for (const b of list) {
    const d = b.pos.distanceTo(B.player.pos);
    if (d < bd) { bd = d; best = b; }
  }
  if (best) return { kind: 'building', b: best, obj: best.mesh, pos: best.pos.clone(), id: best.id };
  if (B.enemy.alive) return { kind: 'bot', obj: B.enemy.obj, pos: B.enemy.pos.clone().add(new THREE.Vector3(0, 1.05, 0)), id: 'bot' };
  return null;
}

/* ══════════════════════ 마법 ══════════════════════ */
function markArmed(slot) {
  document.querySelectorAll('.mb-sk').forEach((b, i) => b.classList.toggle('armed', i === slot));
}

function cast(slot, power = 0.8, from = 'button') {
  if (!B.ready || B.over || !B.player.alive) return;
  slot = clamp(slot | 0, 0, SKILLS.length - 1);
  const sk = SKILLS[slot];
  if (B.cds[slot] > 0.02) { toast(`⏳ ${sk.kr} · ${B.cds[slot].toFixed(1)}초 남았어요`, 700); return; }
  const tgt = currentTarget();
  if (!tgt) { toast('부술 상대 건물이 없어요', 900); return; }
  B.cds[slot] = sk.cd;
  B.pressed = slot;
  B.player.castT = 0.35;
  const fromPos = B.player.pos.clone().add(new THREE.Vector3(0, 1.15, 0));
  const dir = tgt.pos.clone().sub(fromPos).normalize();
  fromPos.addScaledVector(dir, 0.9);
  B.vfx.castRing(B.player.pos.clone(), sk.col);
  Sfx.cast(sk.key);

  const aim = tgt.pos.clone();
  const dmgMul = 0.62 + 0.5 * clamp(power, 0, 1);
  if (sk.kind === 'bolt') {
    setTimeout(() => {
      if (!B.open) return;
      let p = tgt.pos.clone();
      if (tgt.kind === 'bot' && B.enemy.alive) p.copy(B.enemy.pos).add(new THREE.Vector3(0, 0.25, 0));
      B.vfx.bolt(p, sk.col);
      Sfx.boom();
      impact(p, sk, dmgMul, 'player');
    }, 260);
  } else if (sk.kind === 'meteor') {
    const m = B.vfx.meteor(sk, aim.clone().setY(0.4), (p) => {
      if (!B.open) return;
      B.vfx.explosion(p, sk.glow, 1.5);
      B.vfx.debris(p, 0xb8a892, 18);
      Sfx.boom();
      impact(p, sk, dmgMul, 'player');
    });
    B.projectiles.push(m);
  } else {
    const p = B.vfx.projectile(sk, fromPos, aim.clone().setY(1.05), (pos) => {
      if (!B.open) return;
      B.vfx.explosion(pos, sk.glow, sk.splash > 3 ? 1.3 : 0.95);
      Sfx.boom();
      impact(pos, sk, dmgMul, 'player');
    });
    B.projectiles.push(p);
  }
  updateHud();
}

/* 착탄 처리: 목표 하나 + 주변 건물/캐릭터에 범위 피해 */
function impact(pos, sk, mul, who) {
  const dmg = Math.round(sk.dmg * mul * (who === 'bot' ? 0.62 : 1));
  if (who === 'player') {
    // AI 캐릭터
    const dBot = pos.distanceTo(B.enemy.pos.clone().add(new THREE.Vector3(0, 0.8, 0)));
    if (B.enemy.alive && dBot < sk.splash + 1.5) hitBot(dmg);
    // 적 건물
    for (const b of aliveEnemyBuildings()) {
      const d = pos.distanceTo(b.pos);
      if (d < sk.splash + 2.6) hitBuilding(b, Math.round(dmg * (d < sk.splash ? 1 : 0.55)), who);
    }
  } else {
    const dP = pos.distanceTo(B.player.pos.clone().add(new THREE.Vector3(0, 0.9, 0)));
    if (B.player.alive && dP < sk.splash + 1.5 + (B.wardOn ? 0.6 : 0)) hitPlayer(dmg);
    for (const b of aliveMyBuildings()) {
      const d = pos.distanceTo(b.pos);
      if (d < sk.splash + 2.6) hitBuilding(b, Math.round(dmg * (d < sk.splash ? 1 : 0.55)), who);
    }
  }
}

/* 부서진 자리: 잔해 더미를 남겨 '정말 부쉈구나'가 보이게 */
function makeRubble(b) {
  const g = new THREE.Group();
  const col = b.type === 'WALL' ? 0xb0a795 : b.type === 'TOWER' ? 0xa89a84 : 0xc2a98a;
  for (let i = 0; i < 9; i++) {
    const s = 0.5 + Math.random() * 0.9;
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(s, s * 0.5, s * 0.8),
      new THREE.MeshLambertMaterial({ color: col }),
    );
    m.position.set(b.x + (Math.random() - 0.5) * 4.4, s * 0.2, b.z + (Math.random() - 0.5) * 2.2);
    m.rotation.set(Math.random() * 0.5, Math.random() * 3, Math.random() * 0.4);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }
  const scorch = new THREE.Mesh(
    new THREE.CircleGeometry(b.type === 'WALL' ? 4.4 : 2.6, 24),
    new THREE.MeshBasicMaterial({ color: 0x2b241d, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  scorch.rotation.x = -Math.PI / 2;
  scorch.position.set(b.x, 0.03, b.z);
  g.add(scorch);
  B.scene.add(g);
  B.rubble = B.rubble || [];
  B.rubble.push(g);
}

function hitBuilding(b, dmg, who) {
  if (!b.alive) return;
  b.hp = Math.max(0, b.hp - dmg);
  b.hitFlash = 1;
  dmgText(b.pos.clone().add(new THREE.Vector3(0, 1.5, 0)), `-${dmg}`, who === 'player' ? '#ffd08a' : '#ff9a9a');
  if (b.hp <= 0) {
    b.alive = false;
    B.vfx.debris(b.pos.clone(), b.type === 'WALL' ? 0xb8b0a0 : 0xc7b299, 26);
    b.mesh.visible = false;
    makeRubble(b);
    Sfx.boom();
    shake(0.9);
    toast(`${who === 'player' ? '💥' : '💔'} ${b.name} ${who === 'player' ? '파괴!' : '무너졌어요!'}`, 1500);
    checkEnd();
  }
  updateHud();
}

function hitBot(dmg) {
  if (!B.enemy.alive) return;
  let d = dmg;
  if (B.enemy.ward > 0) { d = Math.round(dmg * 0.45); }
  B.enemy.hp = Math.max(0, B.enemy.hp - d);
  dmgText(B.enemy.pos.clone().add(new THREE.Vector3(0, 1.9, 0)), `-${d}`, '#ffe28a', true);
  B.enemy.obj.rotation.z = 0.16;
  setTimeout(() => { if (B.enemy.obj) B.enemy.obj.rotation.z = 0; }, 130);
  if (B.enemy.hp <= 0) {
    B.enemy.alive = false;
    B.vfx.explosion(B.enemy.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xff9a9a, 1.6);
    B.enemy.obj.visible = false;
    Sfx.boom(); shake(1);
    toast('🏆 AI 마법사를 쓰러뜨렸어요!', 2000);
    checkEnd();
  }
  updateHud();
}

function hitPlayer(dmg) {
  if (!B.player.alive) return;
  let d = dmg;
  if (B.wardOn) {
    d = Math.round(dmg * (1 - SHIELD.reduce));
    B.vfx.wardPulse();
    // 반사: 결계에 닿은 마법의 일부를 되돌려 줘요
    const back = Math.round(dmg * SHIELD.reflect);
    if (back > 0 && B.enemy.alive) {
      const dBot = B.enemy.pos.distanceTo(B.player.pos);
      if (dBot < 26) hitBot(back);
    }
    dmgText(B.player.pos.clone().add(new THREE.Vector3(0, 2.0, 0)), `🛡 -${d}`, '#9fe4ff', true);
  } else {
    dmgText(B.player.pos.clone().add(new THREE.Vector3(0, 2.0, 0)), `-${d}`, '#ff9a9a', true);
    Sfx.hurt();
    B.hitFlash = 1;
    el('mb-flash').style.opacity = '0.85';
    setTimeout(() => { const f = el('mb-flash'); if (f) f.style.opacity = '0'; }, 120);
    shake(0.7);
  }
  B.player.hp = Math.max(0, B.player.hp - d);
  if (B.player.hp <= 0) {
    B.player.alive = false;
    B.player.obj.visible = false;
    checkEnd();
  }
  updateHud();
}

/* ══════════════════════ 결계 ══════════════════════ */
function setWard(on, from) {
  const next = !!on;
  if (next === B.wardOn && from !== 'reset') { paintWard(); return; }
  B.wardOn = next;
  if (B.vfx) B.vfx.setWard(next);
  if (from === 'hand' || from === 'button') {
    Sfx.ward(next);
    if (from === 'hand') toast(next ? '🛡️ 결계를 폈어요 · 닿기 직전에 펴면 반사!' : '🛡️ 결계를 거뒀어요', 1200);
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
  b.classList.toggle('off', !B.wardOn);
}

/* ══════════════════════ AI ══════════════════════ */
function botThink(dt) {
  const e = B.enemy;
  if (!e.alive) return;
  e.nextCast -= dt;
  e.ward = Math.max(0, (e.ward || 0) - dt);
  // 다가오되 너무 붙지 않아요 (마법사 거리 유지)
  const toP = B.player.pos.clone().sub(e.pos);
  const dist = toP.length() || 1;
  const want = 9.5;
  const dir = toP.clone().normalize();
  let mv = new THREE.Vector3();
  if (dist > want + 1.2) mv.add(dir.multiplyScalar(1));
  else if (dist < want - 1.6) mv.add(dir.multiplyScalar(-0.8));
  mv.add(new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(e.strafe * 0.7));
  e.strafe *= (Math.random() < 0.004 ? -1 : 1);
  mv.normalize().multiplyScalar(CFG.botSpeed * dt);
  e.pos.add(mv);
  e.pos.x = clamp(e.pos.x, -12.6, 12.6);
  e.pos.z = clamp(e.pos.z, -11.8, 12.6);
  const r = Math.hypot(e.pos.x, e.pos.z);
  const lim = CFG.arenaR - 1.0;
  if (r > lim) { e.pos.x *= lim / r; e.pos.z *= lim / r; }

  // 가끔 결계
  if (e.ward <= 0 && Math.random() < dt * 0.16) { e.ward = 1.6; B.vfx.burst(e.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffb0b0, 8, 0.7); }

  if (e.nextCast <= 0) {
    e.nextCast = 1.35 + Math.random() * 1.25;
    const myB = aliveMyBuildings();
    // 플레이어 70%, 내 건물 30%
    let target = null, kindName = '';
    if (myB.length && Math.random() < 0.32) {
      target = myB[Math.floor(Math.random() * myB.length)];
      kindName = 'building';
    }
    const skKey = BOT_SKILLS[Math.floor(Math.random() * BOT_SKILLS.length)];
    const sk = SKILL_BY_KEY[skKey];
    const fromPos = e.pos.clone().add(new THREE.Vector3(0, 1.15, 0));
    B.vfx.castRing(e.pos.clone(), 0xff8f8f);
    Sfx.cast(skKey);
    if (kindName === 'building') {
      const aim = target.pos.clone();
      const p = B.vfx.projectile(sk, fromPos, aim, (pos) => {
        if (!B.open) return;
        B.vfx.explosion(pos, 0xff8f8f, 0.85);
        impact(pos, sk, 0.9, 'bot');
      });
      B.projectiles.push(p);
      toast(`⚠️ AI가 ${target.name}을 노려요!`, 1100);
    } else {
      const aim = B.player.pos.clone().add(new THREE.Vector3(0, 1.05, 0));
      if (sk.kind === 'bolt') {
        setTimeout(() => {
          if (!B.open || !B.enemy.alive) return;
          const p = B.player.pos.clone().add(new THREE.Vector3(0, 0.2, 0));
          B.vfx.bolt(p, 0xffd6d6);
          Sfx.boom();
          impact(p, sk, 0.8, 'bot');
        }, 300);
      } else {
        const p = B.vfx.projectile(sk, fromPos, aim, (pos) => {
          if (!B.open) return;
          B.vfx.explosion(pos, 0xff8f8f, 0.85);
          impact(pos, sk, 0.8, 'bot');
        });
        B.projectiles.push(p);
      }
    }
  }
}

/* ══════════════════════ 승패 ══════════════════════ */
function checkEnd() {
  if (B.over) return;
  if (!B.enemy.alive) return finish('win', '적 마법사를 쓰러뜨렸어요');
  if (!B.player.alive) return finish('lose', '내가 쓰러졌어요');
  if (!aliveEnemyBuildings().length) return finish('win', '적 진영을 모두 부쉈어요');
  if (!aliveMyBuildings().length) return finish('lose', '내 진영이 모두 무너졌어요');
}

function finish(kind, why) {
  if (B.over) return;
  B.over = true; B.result = kind;
  const over = el('mb-over');
  el('mb-over-em').textContent = kind === 'win' ? '🏆' : '💔';
  el('mb-over-title').textContent = kind === 'win' ? '승리!' : '패배…';
  const left = Math.round((B.player.hp / B.player.max) * 100);
  const enemyLeft = Math.round((B.enemy.hp / B.enemy.max) * 100);
  el('mb-over-sub').textContent = `${why} · 남은 체력 나 ${left}% / AI ${enemyLeft}% · 부순 적 건물 ${B.buildings.filter((b) => b.side === 'enemy' && !b.alive).length}/3`;
  over.classList.add('on');
  if (kind === 'win') Sfx.win(); else Sfx.lose();
  markArmed(-1);
}

/* ══════════════════════ HUD ══════════════════════ */
function updateHud() {
  if (!el('mb')) return;
  const pw = el('mb-top').querySelector('.mb-hpwrap.p');
  pw.querySelector('.mb-name').textContent = `${CLASS_EM[B.cls]} ${CLASS_LABEL[B.cls]} (나)`;
  pw.querySelector('.mb-hp>i').style.width = (B.player.hp / B.player.max * 100) + '%';
  pw.querySelector('.mb-sub').textContent = `❤ ${Math.max(0, Math.round(B.player.hp))}/${B.player.max} · 🏠 ${aliveMyBuildings().length}/3`;
  const ew = el('mb-top').querySelector('.mb-hpwrap.e');
  ew.querySelector('.mb-hp>i').style.width = (B.enemy.hp / B.enemy.max * 100) + '%';
  ew.querySelector('.mb-sub').textContent = `❤ ${Math.max(0, Math.round(B.enemy.hp))}/${B.enemy.max} · 🏠 ${aliveEnemyBuildings().length}/3`;
  const mm = Math.floor(Math.max(0, B.time) / 60), ss = Math.max(0, Math.floor(B.time % 60));
  el('mb-timer').textContent = `${mm}:${String(ss).padStart(2, '0')}`;
  el('mb-obj').textContent = `적을 쓰러뜨리거나 건물을 부수면 승리 · ${B.wardOn ? '🛡️ 결계 펴짐' : '🛡️ 결계 대기'}`;
  document.querySelectorAll('.mb-sk').forEach((b, i) => {
    const cd = B.cds[i];
    b.classList.toggle('off', cd > 0.02);
    b.querySelector('.cd').textContent = cd > 0.02 ? cd.toFixed(1) : '';
  });
  el('mb-ward').classList.toggle('off', B.gcd > 0.02 && !B.wardOn);
  paintWard();
}

/* ══════════════════════ 매 프레임 ══════════════════════ */
function resize() {
  if (!B.renderer || !B.camera) return;
  const w = window.innerWidth, h = window.innerHeight;
  B.renderer.setSize(w, h, false);
  B.camera.aspect = w / h;
  B.camera.updateProjectionMatrix();
}

function loop(now) {
  if (!B.open) return;
  B.raf = requestAnimationFrame(loop);
  const dt = clamp((now - B.last) / 1000, 0.001, 0.05);
  B.last = now;
  if (!B.ready) return;
  step(dt);
  B.renderer.render(B.scene, B.camera);
}

function step(dt) {
  // 쿨타임
  if (!B.over) B.time = Math.max(0, B.time - dt);
  for (let i = 0; i < B.cds.length; i++) if (B.cds[i] > 0) B.cds[i] = Math.max(0, B.cds[i] - dt);
  if (B.gcd > 0) B.gcd = Math.max(0, B.gcd - dt);

  // 이동
  const mv = moveInput();
  if (mv.moving && !B.over && B.player.alive) {
    const sp = CFG.playerSpeed * dt;
    B.player.pos.x += mv.x * sp;
    B.player.pos.z += mv.z * sp;
    B.player.pos.x = clamp(B.player.pos.x, -13.2, 13.2);
    B.player.pos.z = clamp(B.player.pos.z, -12.6, 11.8);   // 뒤로 너무 물러나지 않게
    const r = Math.hypot(B.player.pos.x, B.player.pos.z);
    const lim = CFG.arenaR - 0.6;
    if (r > lim) { B.player.pos.x *= lim / r; B.player.pos.z *= lim / r; }
    B.player.bob += dt * 9;
  } else B.player.bob += dt * 1.6;

  // 조준 대상
  const tgt = currentTarget();
  B.target = tgt;
  const faceTarget = tgt ? Math.atan2(tgt.pos.x - B.player.pos.x, tgt.pos.z - B.player.pos.z) : Math.PI;
  B.player.face = lerpAngle(B.player.face, faceTarget, Math.min(1, dt * 10));

  // 캐릭터 위치/자세
  B.hero.position.set(B.player.pos.x, Math.abs(Math.sin(B.player.bob)) * 0.06, B.player.pos.z);
  B.hero.rotation.y = B.player.face;
  if (B.player.castT > 0) {
    B.player.castT = Math.max(0, B.player.castT - dt);
    B.hero.rotation.x = -0.18 * (B.player.castT / 0.35);
  } else B.hero.rotation.x = lerp(B.hero.rotation.x, 0, dt * 8);

  B.bot.position.set(B.enemy.pos.x, Math.abs(Math.sin(now0() / 320)) * 0.05, B.enemy.pos.z);
  const eFace = Math.atan2(B.player.pos.x - B.enemy.pos.x, B.player.pos.z - B.enemy.pos.z);
  B.enemy.face = lerpAngle(B.enemy.face, eFace, Math.min(1, dt * 6));
  B.bot.rotation.y = B.enemy.face;

  if (!B.over) botThink(dt);

  // 결계 위치
  if (B.vfx.ward) {
    B.vfx.ward.m.position.set(B.player.pos.x, 0.95, B.player.pos.z);
    if (B.enemy.ward > 0) {
      // AI 결계: 반짝이는 고리로 표시
      if (!B.enemyWardMesh) {
        B.enemyWardMesh = new THREE.Mesh(
          new THREE.SphereGeometry(1.5, 18, 12),
          new THREE.MeshBasicMaterial({ color: 0xff9a9a, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide }),
        );
        B.scene.add(B.enemyWardMesh);
      }
      B.enemyWardMesh.visible = true;
      B.enemyWardMesh.position.set(B.enemy.pos.x, 1.0, B.enemy.pos.z);
    } else if (B.enemyWardMesh) B.enemyWardMesh.visible = false;
  }

  // 탄 업데이트
  for (let i = B.projectiles.length - 1; i >= 0; i--) {
    const p = B.projectiles[i];
    if (!p.update(dt)) { p.dispose && p.dispose(); B.projectiles.splice(i, 1); }
  }

  B.vfx.update(dt);
  B.arena.update(dt);

  // 카메라: 내 뒤에서 적 쪽을 봐요
  const look = new THREE.Vector3(B.player.pos.x, 0.9, B.player.pos.z);
  const toward = tgt ? tgt.pos.clone().sub(look).setY(0).normalize() : new THREE.Vector3(0, 0, -1);
  // 높은 3/4 시점: 내 건물 위를 넘어 적 진영까지 한눈에 보여요
  const narrow = window.innerWidth / Math.max(1, window.innerHeight) < 0.85;
  const camBack = narrow ? 9.4 : 6.6;
  const camUp = narrow ? 8.2 : 6.8;
  const camSide = narrow ? 0.7 : 1.6;
  const camPos = look.clone().addScaledVector(toward, -camBack).add(new THREE.Vector3(0, camUp, 0));
  camPos.x += toward.z * camSide; camPos.z -= toward.x * camSide;
  if (B.shake > 0.001) {
    B.shake = Math.max(0, B.shake - dt * 2.4);
    camPos.x += (Math.random() - 0.5) * B.shake * 0.9;
    camPos.y += (Math.random() - 0.5) * B.shake * 0.6;
  }
  B.camera.position.lerp(camPos, Math.min(1, dt * 7));
  B.camera.lookAt(look.clone().addScaledVector(toward, 5.2).setY(0.85));

  // 건물 HP 바 위치
  for (const b of B.buildings) {
    if (!b.bar) continue;
    if (!b.alive) { b.bar.style.opacity = '0'; continue; }
    const world = b.pos.clone().add(new THREE.Vector3(0, b.type === 'WALL' ? 1.7 : 1.3, 0));
    const camLocal = world.clone().applyMatrix4(B.camera.matrixWorldInverse);
    if (camLocal.z > -0.6) { b.bar.style.opacity = '0'; continue; }
    const p = project(world);
    if (p.z > 1) { b.bar.style.opacity = '0'; continue; }
    b.bar.style.opacity = '1';
    b.bar.style.left = p.x + 'px';
    b.bar.style.top = p.y + 'px';
    b.barFill.style.width = (b.hp / b.max * 100) + '%';
  }

  // AI 머리 위 이름표
  const plate = el('mb-foeplate');
  if (plate) {
    const showPlate = B.enemy.alive;
    plate.classList.toggle('on', showPlate);
    if (showPlate) {
      const wp = B.enemy.pos.clone().add(new THREE.Vector3(0, 2.15, 0));
      const camLocal = wp.clone().applyMatrix4(B.camera.matrixWorldInverse);
      const p = project(wp);
      if (camLocal.z < -0.6 && p.z <= 1) {
        plate.style.left = p.x + 'px';
        plate.style.top = p.y + 'px';
        plate.querySelector('i').style.width = (B.enemy.hp / B.enemy.max * 100) + '%';
      } else plate.classList.remove('on');
    }
  }

  updateHud();
  if (!B.over && B.time <= 0) {
    const mine = B.player.hp / B.player.max + aliveMyBuildings().length * 0.35;
    const foe = B.enemy.hp / B.enemy.max + aliveEnemyBuildings().length * 0.35;
    finish(mine >= foe ? 'win' : 'lose', '시간 종료 — 남은 전력 비교');
  }
}

const now0 = () => performance.now();
function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + d * t;
}

/* ══════════════════════ 손 조작 ══════════════════════ */
async function toggleHands() {
  if (!B.hands) return false;
  const ok = await B.hands.toggle();
  B.handOn = ok;
  el('mb-video-wrap').classList.toggle('on', ok);
  if (!ok) {
    el('mb-handcard').textContent = '✋ 손 조작 꺼짐 · 버튼으로 놀아요';
  } else {
    toast('✋ 오른손 1~4 → 마법 장전 · 주먹 → 발동 · 왼손 5손가락 → 결계', 3000);
  }
  return ok;
}

/* ══════════════════════ 닫기 · 정리 ══════════════════════ */
export function close() {
  if (!B.open) return;
  B.open = false;
  window.__MB_ON = false;
  document.body.classList.remove('mb-open');
  if (B.raf) cancelAnimationFrame(B.raf);
  B.raf = 0;
  try { B.hands?.dispose(); } catch (e) { }
  B.hands = null;
  try { B.vfx?.clear(); } catch (e) { }
  B.projectiles.forEach((p) => p.dispose && p.dispose());
  B.projectiles = [];
  try { B.arena?.dispose(); } catch (e) { }
  if (B.enemyWardMesh) { B.scene.remove(B.enemyWardMesh); B.enemyWardMesh.geometry.dispose(); B.enemyWardMesh.material.dispose(); B.enemyWardMesh = null; }
  try {
    B.renderer?.dispose?.();
    B.renderer?.forceContextLoss?.();
  } catch (e) { }
  B.renderer = null;
  B.scene = null; B.camera = null; B.arena = null; B.vfx = null;
  B.buildings = []; B.hero = null; B.bot = null; B.target = null;
  const root = el('mb');
  if (root) root.classList.add('hidden');
  el('mb-bars') && (el('mb-bars').innerHTML = '');
  el('mb-video-wrap')?.classList.remove('on');
  el('mb-handtoggle')?.classList.remove('on');
  if (el('mb-handtoggle')) el('mb-handtoggle').textContent = '✋ 손 조작 켜기';
  el('mb-load')?.classList.remove('hide');
  if (window.__MB_ON_CLOSE) { try { window.__MB_ON_CLOSE(); } catch (e) { } }
}

export function isOpen() { return B.open; }

/* 테스트·안내용으로 상태를 그대로 꺼내 볼 수 있게 열어 둬요 */
export function debugState() {
  return {
    open: B.open, ready: B.ready, over: B.over, result: B.result,
    hp: { player: Math.round(B.player?.hp ?? 0), enemy: Math.round(B.enemy?.hp ?? 0) },
    buildings: B.buildings.map((b) => ({ id: b.id, side: b.side, hp: Math.round(b.hp), alive: b.alive })),
    target: B.target ? B.target.id : null,
    cls: B.cls, enemyCls: B.enemyCls,
    ward: B.wardOn, cds: B.cds.map((c) => Math.round(c * 10) / 10),
    hands: B.hands ? B.hands.state() : null,
    projectiles: B.projectiles.length,
  };
}

export const BattleDebug = {
  cast, toggleWard, setWard, finish, simulateHand: (k, v) => B.hands && B.hands.simulate(k, v),
  state: debugState, targetInfo: () => (B.target ? { id: B.target.id, kind: B.target.kind } : null),
  setTime: (t) => { B.time = t; },
  damageBuilding: (id, dmg, who = 'player') => { const b = B.buildings.find((x) => x.id === id); if (b) hitBuilding(b, dmg, who); },
  damageBot: (dmg) => hitBot(dmg),
};
