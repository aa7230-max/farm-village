/* 🔊 배틀 효과음 — Web Audio 합성 + 배경음악 파일 2개(assets/audio/*.ogg, 합쳐 약 217KB, opus 압축).
   ────────────────────────────────────────────────────────────────────────
   · 전격(지직) · 할퀴기(휙) · 강타/내려찍기(쾅) · 유성/폭발(펑) · 블랙홀(웅~) ·
     저스트 패링(쨍!) · 은신 진입 · 기 탈진(숨고르기) · 승/패 까지 한 곳에서 만들어요.
   · 음소거: 상단 🔊/🔇 버튼 → localStorage('mb-sound': '0' 꺼짐 / '1' 켜짐).
   · 브라우저 정책상 소리는 첫 터치·키 입력 뒤에 열려요(아래 unlock).
   · battle.js는 `Sfx.이름()`으로만 불러요 — 소리를 바꾸고 싶으면 이 파일만 고치면 돼요. */

const SOUND_KEY = 'mb-sound';

let muted = false;
try { muted = localStorage.getItem(SOUND_KEY) === '0'; } catch (e) { }

/* 🤫 조용한 조절: quiet(조용히)/normal(보통)/flashy(화려하게) — 전 모드 공통, localStorage 저장.
   동시 소리 상한 + 우선순위(중요한 소리는 상한을 넘어도 재생) + 반복 쿨다운 + 자동 덕킹. */
const CALM_KEY='mb-calm';
const CALM={quiet:{cap:4,vol:0.55,cd:1.8,label:'🤫 조용히'},normal:{cap:8,vol:0.85,cd:1,label:'🔉 보통'},flashy:{cap:14,vol:1,cd:0.55,label:'🎆 화려하게'}};
let calm='normal'; try{const v=localStorage.getItem(CALM_KEY); if(CALM[v])calm=v;}catch(e){}
const lastPlay={};
function gate(key,prio=1,cdMs=90){const now=performance.now();const cd=cdMs*CALM[calm].cd;
  if(key&&now-(lastPlay[key]||0)<cd&&prio<3)return false; if(key)lastPlay[key]=now; return true;}
let ctx = null;
let suspendedByPause = false;
let master = null;
let voices = 0;
let micDuck = false;   // 🎙️ 음성 인식 중 게임 소리만 살짝 낮춰요(v65 이어폰이면 안 겹치니 약하게, 외부 음악은 건드리지 않음)
const MIC_DUCK = 0.72;

function ac() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' }); } catch (e) { ctx = null; } }
  if (ctx && ctx.state === 'suspended' && !suspendedByPause) ctx.resume().catch(() => { });
  return ctx;
}
/* 모든 소리는 이 master 볼륨을 지나요 — 음소거는 여기 한 곳만 0으로 */
function out(c) {
  if (!master) {
    master = c.createGain();
    master.gain.value = muted ? 0 : CALM[calm].vol;
    master.connect(c.destination);
  }
  return master;
}
function duck(){ if(master&&ctx) master.gain.setTargetAtTime(muted?0:CALM[calm].vol/(1+Math.max(0,voices-2)*0.22)*(micDuck?MIC_DUCK:1),ctx.currentTime,0.03); }
let panNext = 0;
function tone(f1, f2, dur, vol = 0.14, type = 'sine', prio = 1) {
  const c = ac(); if (!c || (voices >= CALM[calm].cap && prio < 3)) return;
  voices++; duck(); setTimeout(() => { voices--; duck(); }, dur * 1000 + 60);
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f1, c.currentTime);
  o.frequency.exponentialRampToValueAtTime(Math.max(30, f2), c.currentTime + dur);
  g.gain.setValueAtTime(vol, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
  if (c.createStereoPanner && panNext) { const pn = c.createStereoPanner(); pn.pan.value = Math.max(-0.8, Math.min(0.8, panNext)); o.connect(g).connect(pn).connect(out(c)); } else o.connect(g).connect(out(c)); o.start(); o.stop(c.currentTime + dur + 0.02);
}
const bufs = {};
function noise(dur, vol = 0.16, freq = 900, type = 'lowpass', q = 1, prio = 1) {
  const c = ac(); if (!c || (voices >= CALM[calm].cap && prio < 3)) return;
  voices++; duck(); setTimeout(() => { voices--; duck(); }, dur * 1000 + 60);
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
    if (master) master.gain.value = muted ? 0 : CALM[calm].vol * (micDuck ? MIC_DUCK : 1); if (Sfx._bgmEl) { Sfx._bgmEl.volume = muted ? 0 : (Sfx._bgmVol ? Sfx._bgmVol() : 0.3); if (!muted && Sfx._bgmKind) Sfx._bgmEl.play().catch(() => {}); }
    return muted;
  },
  toggle() { return Sfx.setMuted(!muted); },
  get calm() { return calm; },
  calmLabel() { return CALM[calm].label; },
  setCalm(v) { if (CALM[v]) { calm = v; try { localStorage.setItem(CALM_KEY, v); } catch (e) {} duck(); } return calm; },
  cycleCalm() { const order = ['quiet', 'normal', 'flashy']; return Sfx.setCalm(order[(order.indexOf(calm) + 1) % 3]); },
  state() { return { calm, voices, cap: CALM[calm].cap, vol: CALM[calm].vol, muted, micDuck }; },
  setMicDuck(v) { micDuck = !!v; duck(); if (Sfx._bgmEl && Sfx._bgmVol) Sfx._bgmEl.volume = muted ? 0 : Sfx._bgmVol(); return micDuck; },
  unlock,
  suspend() { suspendedByPause = true; if (Sfx._bgmEl) { try { Sfx._bgmEl.pause(); } catch (e) {} } if (ctx && ctx.state === 'running') ctx.suspend().catch(() => { }); },
  resume() { suspendedByPause = false; if (Sfx._bgmEl && Sfx._bgmKind && !muted) Sfx._bgmEl.play().catch(() => {}); if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => { }); },
  /* 지금 소리를 낼 수 있는 상태인지(첫 터치 전이면 'suspended') — 진단용. 오디오 문맥을 만들지 않아요 */
  ready() { return ctx ? ctx.state : 'none'; },

  /* 기술·전격·할퀴기 */
  cast(k) { if(!gate('cast:'+k,1,110))return;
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
  skill(name) { if(!gate('skill:'+name,2,160))return;
    if (name === 'portal') { tone(70, 220, 0.9, 0.16, 'sine'); tone(140, 420, 0.8, 0.07, 'triangle'); noise(0.7, 0.06, 300); }
    else if (name === 'grip') { for (let i = 0; i < 5; i++) setTimeout(() => { noise(0.09, 0.2, 500); tone(90, 45, 0.12, 0.16, 'square'); }, i * 110); }
    else if (name === 'sinkhole') { tone(600, 60, 1.4, 0.15, 'sine'); noise(1.3, 0.12, 700); setTimeout(() => { noise(0.4, 0.24, 420); tone(120, 40, 0.45, 0.2, 'sine'); }, 2000); }
    else if (name === 'slash') { noise(0.22, 0.22, 5200, 'highpass'); tone(2400, 700, 0.2, 0.1, 'sawtooth'); setTimeout(() => { noise(0.22, 0.22, 4600, 'highpass'); tone(2100, 600, 0.2, 0.1, 'sawtooth'); }, 380); }
    else if (name === 'kon') { tone(160, 60, 1.1, 0.22, 'sawtooth'); tone(240, 90, 1.0, 0.14, 'square'); noise(1.0, 0.16, 900); }
  },
  boom(pan = 0) { if(!gate('boom',2,140))return; panNext = pan; noise(0.36, 0.22, 620); tone(150, 45, 0.4, 0.16, 'sine'); tone(60, 32, 0.55, 0.12, 'sine'); tone(392, 392, 0.5, calm === 'quiet' ? 0.02 : 0.045, 'triangle'); tone(587, 587, 0.45, calm === 'quiet' ? 0.015 : 0.035, 'triangle'); noise(0.12, 0.08, 5200, 'highpass'); panNext = 0; },
  clash() { if(!gate('clash',3,180))return; tone(880, 1320, 0.28, 0.12, 'triangle'); tone(1320, 1760, 0.24, 0.08, 'sine'); noise(0.3, 0.18, 900); tone(70, 34, 0.5, 0.14, 'sine'); },
  bgm(on = true, kind = 'battle') { // v72 배경음악 파일 2개: battle(142BPM 긴박) / sky(96BPM 하늘) — opus 32~40kbps 모노, 합쳐 약 217KB
    if (!on) { if (Sfx._bgmT) clearInterval(Sfx._bgmT); Sfx._bgmT = null;
      if (Sfx._bgmEl) { try { Sfx._bgmEl.pause(); } catch (e) {} } Sfx._bgmKind = null; return; }
    if (muted) return;
    const vol = () => (calm === 'quiet' ? 0.16 : calm === 'flashy' ? 0.42 : 0.3) * (micDuck ? MIC_DUCK : 1);
    try {
      if (!Sfx._bgmEl) { Sfx._bgmEl = new Audio(); Sfx._bgmEl.loop = true; Sfx._bgmEl.preload = 'auto';
        Sfx._bgmEl.addEventListener('error', () => { Sfx._bgmFileOk = false; Sfx.bgmProc(); }); }
      if (Sfx._bgmKind !== kind) { Sfx._bgmKind = kind;
        import('./bgm-data.js?v=2026.12.18.74').then((m) => { if (Sfx._bgmKind !== kind) return;
          const bin = atob(kind === 'sky' ? m.BGM_SKY : m.BGM_BATTLE); const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          if (Sfx._bgmUrl) URL.revokeObjectURL(Sfx._bgmUrl);
          Sfx._bgmUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/ogg' }));
          Sfx._bgmEl.src = Sfx._bgmUrl; Sfx._bgmEl.volume = vol();
          if (!muted) Sfx._bgmEl.play().catch(() => Sfx.bgmProc());
        }).catch(() => Sfx.bgmProc());
      }
      Sfx._bgmEl.volume = vol(); Sfx._bgmVol = vol;
      const pr = Sfx._bgmEl.play(); if (pr && pr.catch) pr.catch(() => Sfx.bgmProc());
      return;
    } catch (e) { Sfx.bgmProc(); }
  },
  bgmProc() { // 파일이 없거나 재생이 막히면 기존 절차 음악으로 폴백
    if (Sfx._bgmT || muted) return;
    const roots=[73.42,58.27,87.31,55];
    const ost=[293.66,349.23,440,349.23, 233.08,293.66,349.23,293.66, 349.23,440,523.25,440, 220,277.18,329.63,277.18];
    let step=0; const vol=()=>calm==='quiet'?0.35:calm==='flashy'?1:0.75;
    const play=()=>{ if(muted) return; const bar=Math.floor(step/16)%4, st=step%16, v=vol();
      if(st%4===0){ tone(72,38,0.22,0.20*v,'sine',0); noise(0.08,0.05*v,240,'lowpass',1,0); }
      if(st===4||st===12) noise(0.11,0.075*v,1800,'bandpass',1.2,0);
      if(st%2===0) noise(0.035,0.022*v,6500,'highpass',1,0);
      tone(roots[bar]*(st%8===6?1.5:1),roots[bar]*(st%8===6?1.5:1),0.16,0.085*v,'sawtooth',0);
      if(st%2===0) tone(ost[bar*4+(st/2)%4],ost[bar*4+(st/2)%4],0.18,0.030*v,'triangle',0);
      if(st===0) tone(roots[bar]*4,roots[bar]*4,1.55,0.018*v,'triangle',0);
      step++; };
    play(); Sfx._bgmT=setInterval(play,60000/142/4); },
  crash(pan = 0) { if(!gate('crash',3,200))return; panNext = pan; noise(0.7, 0.24, 420); tone(90, 35, 0.7, 0.16, 'sine'); tone(48, 28, 0.9, 0.13, 'sine'); panNext = 0; },
  ward(on) { tone(on ? 660 : 330, on ? 990 : 220, 0.22, 0.1, 'triangle'); },
  /* ✨ 저스트 패링 — 쨍! 하는 쇳소리 */
  parry() { if(!gate('parry',3,150))return; tone(1760, 2400, 0.16, 0.13, 'triangle'); tone(2640, 3200, 0.1, 0.07, 'sine'); noise(0.12, 0.12, 5200, 'highpass'); },
  hurt() { if(!gate('hurt',3,180))return; noise(0.16, 0.18, 400); tone(220, 90, 0.2, 0.1, 'square'); },
  /* 🏠 은신 진입/이탈 — 낮게 스윽 */
  hide(on) { noise(0.26, on ? 0.13 : 0.1, on ? 900 : 1500); tone(on ? 300 : 420, on ? 160 : 260, 0.24, 0.05, 'sine'); },
  /* 😮‍💨 탈진 — 숨을 몰아쉬는 두 번의 바람 */
  exhaust() {
    noise(0.26, 0.14, 760); tone(200, 120, 0.26, 0.04, 'sine');
    setTimeout(() => { noise(0.3, 0.1, 620); tone(170, 110, 0.3, 0.03, 'sine'); }, 240);
  },
  /* ⚡ 기 모으기 시작 — 낮게 차오르는 웅 */
  gather() { if(!gate('gather',1,500))return; tone(180, 420, 0.5, 0.05, 'sine'); },
  start(kind = 'battle') { tone(72,38,0.35,0.22,'sine',3); noise(0.18,0.10,500,'lowpass',1,3); Sfx.bgm(true, kind); }, // v69 시작 벨소리 제거, 큰북 한 번
  win() { if(!gate('win',3,800))return; [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f, 0.22, 0.12, 'triangle'), i * 130)); },
  lose() { if(!gate('lose',3,800))return; [440, 349, 262].forEach((f, i) => setTimeout(() => tone(f, f * 0.9, 0.3, 0.13, 'sine'), i * 170)); },
};
