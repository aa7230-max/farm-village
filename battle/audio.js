/* 🔊 배틀 효과음 — Web Audio API로 그 자리에서 합성해요 (오디오 파일 0개, 용량 0).
   ────────────────────────────────────────────────────────────────────────
   · 전격(지직) · 할퀴기(휙) · 강타/내려찍기(쾅) · 유성/폭발(펑) · 블랙홀(웅~) ·
     저스트 패링(쨍!) · 은신 진입 · 기 탈진(숨고르기) · 승/패 까지 한 곳에서 만들어요.
   · 음소거: 상단 🔊/🔇 버튼 → localStorage('mb-sound': '0' 꺼짐 / '1' 켜짐).
   · 브라우저 정책상 소리는 첫 터치·키 입력 뒤에 열려요(아래 unlock).
   · battle.js는 `Sfx.이름()`으로만 불러요 — 소리를 바꾸고 싶으면 이 파일만 고치면 돼요. */

const SOUND_KEY = 'mb-sound';

let muted = false;
try { muted = localStorage.getItem(SOUND_KEY) === '0'; } catch (e) { }

let ctx = null;
let suspendedByPause = false;
let master = null;
let voices = 0;

function ac() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; } }
  if (ctx && ctx.state === 'suspended' && !suspendedByPause) ctx.resume().catch(() => { });
  return ctx;
}
/* 모든 소리는 이 master 볼륨을 지나요 — 음소거는 여기 한 곳만 0으로 */
function out(c) {
  if (!master) {
    master = c.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(c.destination);
  }
  return master;
}
function tone(f1, f2, dur, vol = 0.14, type = 'sine') {
  const c = ac(); if (!c || voices > 12) return;
  voices++; setTimeout(() => voices--, dur * 1000 + 60);
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f1, c.currentTime);
  o.frequency.exponentialRampToValueAtTime(Math.max(30, f2), c.currentTime + dur);
  g.gain.setValueAtTime(vol, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
  o.connect(g).connect(out(c)); o.start(); o.stop(c.currentTime + dur + 0.02);
}
const bufs = {};
function noise(dur, vol = 0.16, freq = 900, type = 'lowpass', q = 1) {
  const c = ac(); if (!c || voices > 12) return;
  voices++; setTimeout(() => voices--, dur * 1000 + 60);
  const key = Math.round(dur * 100) + ':' + Math.round(freq);
  if (!bufs[key]) {
    const n = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, n, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    bufs[key] = buf;
  }
  const src = c.createBufferSource(); src.buffer = bufs[key];
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.value = vol;
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
  src.connect(f).connect(g).connect(out(c)); src.start();
}
/* 🔔 첫 손가락·키에서 오디오를 깨워요 (모바일 자동재생 정책) */
function unlock() { if (suspendedByPause) return; const c = ac(); if (c && c.state === 'suspended') c.resume().catch(() => { }); }
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', unlock, { once: true, capture: true });
  window.addEventListener('keydown', unlock, { once: true, capture: true });
}

export const Sfx = {
  get muted() { return muted; },
  setMuted(v) {
    muted = !!v;
    try { localStorage.setItem(SOUND_KEY, muted ? '0' : '1'); } catch (e) { }
    if (master) master.gain.value = muted ? 0 : 1;
    return muted;
  },
  toggle() { return Sfx.setMuted(!muted); },
  unlock,
  suspend() { suspendedByPause = true; if (ctx && ctx.state === 'running') ctx.suspend().catch(() => { }); },
  resume() { suspendedByPause = false; if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => { }); },
  /* 지금 소리를 낼 수 있는 상태인지(첫 터치 전이면 'suspended') — 진단용. 오디오 문맥을 만들지 않아요 */
  ready() { return ctx ? ctx.state : 'none'; },

  /* 기술·전격·할퀴기 */
  cast(k) {
    if (k === 'thunder' || k === 'zap') { noise(0.28, 0.2, 2600); tone(1200, 180, 0.3, 0.1, 'sawtooth'); }
    else if (k === 'meteor') { tone(140, 60, 0.5, 0.16, 'sawtooth'); noise(0.5, 0.1, 500); }
    else if (k === 'volley' || k === 'rain') { tone(900, 500, 0.08, 0.08, 'triangle'); noise(0.06, 0.08, 3000); }
    else if (k === 'pierce') { noise(0.3, 0.12, 2200); tone(700, 1400, 0.25, 0.06, 'sine'); }
    else if (k === 'wave' || k === 'whirl') { noise(0.22, 0.16, 1800); tone(500, 900, 0.18, 0.06, 'triangle'); }
    else if (k === 'frost') { tone(1500, 2600, 0.22, 0.07, 'sine'); noise(0.2, 0.08, 4200, 'highpass'); }
    else if (k === 'slam') { tone(220, 80, 0.3, 0.12, 'square'); }
    else if (k === 'blackhole') { tone(90, 40, 1.2, 0.14, 'sawtooth'); tone(320, 120, 1.0, 0.05, 'sine'); }
    else { noise(0.18, 0.12, 1400); tone(420, 160, 0.2, 0.1, 'sine'); }
  },
  /* 🎨 스킬별 합성음 — 외부 음원 없이 WebAudio만 */
  skill(name) {
    if (name === 'portal') { tone(70, 220, 0.9, 0.16, 'sine'); tone(140, 420, 0.8, 0.07, 'triangle'); noise(0.7, 0.06, 300); }
    else if (name === 'grip') { for (let i = 0; i < 5; i++) setTimeout(() => { noise(0.09, 0.2, 500); tone(90, 45, 0.12, 0.16, 'square'); }, i * 110); }
    else if (name === 'sinkhole') { tone(600, 60, 1.4, 0.15, 'sine'); noise(1.3, 0.12, 700); setTimeout(() => { noise(0.4, 0.24, 420); tone(120, 40, 0.45, 0.2, 'sine'); }, 2000); }
    else if (name === 'slash') { noise(0.22, 0.22, 5200, 'highpass'); tone(2400, 700, 0.2, 0.1, 'sawtooth'); setTimeout(() => { noise(0.22, 0.22, 4600, 'highpass'); tone(2100, 600, 0.2, 0.1, 'sawtooth'); }, 380); }
    else if (name === 'kon') { tone(160, 60, 1.1, 0.22, 'sawtooth'); tone(240, 90, 1.0, 0.14, 'square'); noise(1.0, 0.16, 900); }
  },
  boom() { noise(0.36, 0.22, 620); tone(150, 45, 0.4, 0.16, 'sine'); },
  crash() { noise(0.7, 0.24, 420); tone(90, 35, 0.7, 0.16, 'sine'); },
  ward(on) { tone(on ? 660 : 330, on ? 990 : 220, 0.22, 0.1, 'triangle'); },
  /* ✨ 저스트 패링 — 쨍! 하는 쇳소리 */
  parry() { tone(1760, 2400, 0.16, 0.13, 'triangle'); tone(2640, 3200, 0.1, 0.07, 'sine'); noise(0.12, 0.12, 5200, 'highpass'); },
  hurt() { noise(0.16, 0.18, 400); tone(220, 90, 0.2, 0.1, 'square'); },
  /* 🏠 은신 진입/이탈 — 낮게 스윽 */
  hide(on) { noise(0.26, on ? 0.13 : 0.1, on ? 900 : 1500); tone(on ? 300 : 420, on ? 160 : 260, 0.24, 0.05, 'sine'); },
  /* 😮‍💨 탈진 — 숨을 몰아쉬는 두 번의 바람 */
  exhaust() {
    noise(0.26, 0.14, 760); tone(200, 120, 0.26, 0.04, 'sine');
    setTimeout(() => { noise(0.3, 0.1, 620); tone(170, 110, 0.3, 0.03, 'sine'); }, 240);
  },
  /* ⚡ 기 모으기 시작 — 낮게 차오르는 웅 */
  gather() { tone(180, 420, 0.5, 0.05, 'sine'); },
  start() { [660, 880].forEach((f, i) => setTimeout(() => tone(f, f * 1.02, 0.2, 0.09, 'triangle'), i * 130)); },
  win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f, 0.22, 0.12, 'triangle'), i * 130)); },
  lose() { [440, 349, 262].forEach((f, i) => setTimeout(() => tone(f, f * 0.9, 0.3, 0.13, 'sine'), i * 170)); },
};
