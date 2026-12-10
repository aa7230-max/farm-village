/* ⚔️ 1:1 마법 배틀 — 손 시뮬레이션 v2 (소드 월드 hands.js 수준으로 정밀화 + 시선 전환)
   ────────────────────────────────────────────────────────────────────────
   카메라(전면) → Web Worker(handworker.js, MediaPipe) → 21점 손 좌표
     · 오른손 손가락 1~4개  → 1~4번 기술 장전 (4번 = 🌀 블랙홀)
     · 주먹을 쥐면           → 차징 (쥔 시간이 길수록 강해요)
     · 주먹을 펴면           → 발동
     · 다섯 손가락          → 손등이 보이면 결계 펴기 / 손바닥이 보이면 거두기
     · 👍 엄지 척(어느 손이든) → 누르고 있는 동안 하늘로 날아올라요 (떼면 천천히 내려와요)
     · 🤙 새끼손가락만      → 시선 자유: 손을 옮긴 만큼 카메라가 좌우·상하로 돌아가요 (소드 월드와 같은 절대 매핑)
     · 👁️ 얼굴 시선(켜면)   → 고개를 돌리면 카메라가 따라 돌아요 (워커에서 얼굴 모델을 따로 돌려요)

   v2에서 정밀해진 점
     ① 원-유로(One Euro) 필터로 21점을 다듬어요 — 가만히 있을 땐 떨림을 거의 없애고, 빠르게 움직일 땐 지연이 거의 없어요.
     ② 손가락 펴짐을 '길이 비율 + 3D 관절 각도(MCP→PIP vs DIP→TIP)' 두 가지로 봐요.
        카메라를 비스듬히 보거나 손이 멀어도 1·2·3·4 개수가 덜 헷갈려요.
     ③ 엄지는 '엄지 끝 ↔ 새끼 MCP 거리'를 따로 봐서 주먹/손바닥 구분이 또렷해요.
     ④ 추론 간격을 프레임 사정에 맞춰 스스로 조절해요(폰 66ms, PC 40ms, 무거우면 더 늘림).

   ⚠️ 이 모듈은 게임 이동에 절대 끼어들지 않아요. 손 결과는 '의도(intent)'만 battle.js에 넘기고,
      battle.js가 프레임 시작에 처리해요 — 손 인식이 무거워도 조이스틱·키 이동은 그대로 돌아가요. */

const EXT_ON = [0.62, 0.55, 0.53, 0.49, 0.44];
const EXT_OFF = [0.48, 0.42, 0.40, 0.37, 0.33];
const HAND_KR = { Right: '오른손', Left: '왼손' };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const now = () => performance.now();
const MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1100);
export const IN_APP = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp/i.test(navigator.userAgent);
const STANDALONE = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

/* ── One Euro filter (Casiez 2012): 저속엔 강한 스무딩, 고속엔 낮은 지연 ── */
function euro(minCutoff = 1.7, beta = 1.5, dCutoff = 1.0) {   // v3: 빠른 손짓에 덜 늦게(β↑), 멈춤 떨림은 그대로
  let x = null, dx = 0;
  const alpha = (cut, dt) => { const r = 2 * Math.PI * cut * dt; return r / (r + 1); };
  return {
    f(v, dt) {
      if (x === null) { x = v; dx = 0; return v; }
      const d = (v - x) / dt;
      dx = lerp(dx, d, alpha(dCutoff, dt));
      const cut = minCutoff + beta * Math.abs(dx);
      x = lerp(x, v, alpha(cut, dt));
      return x;
    },
    reset() { x = null; dx = 0; },
  };
}

function newHand(side) {
  return {
    side, present: false, score: 0, seenAt: 0, prevAt: 0,
    p: Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 })),
    flt: Array.from({ length: 63 }, () => euro()),
    warm: false,
    sx: 0.5, sy: 0.5, rx: 0.5, ry: 0.5, vx: 0, vy: 0,
    size: 0.2, sizeRef: 0, sizeSum: 0, sizeN: 0,
    ext: [false, false, false, false, false], fingers: 0, thumb: false, conf: [0, 0, 0, 0, 0],
    shape: 'none', raw: 'none', rawAt: 0,
    face: 0, faceRaw: 0, faceAt: 0, edge: false,
    loaded: -1, charging: false, chargeAt: 0, lostAt: 0, rearmAt: 0,
  };
}

export function createHands(opts = {}) {
  const on = (k) => opts[k] || (() => { });
  const onLoad = on('onLoad'), onCharge = on('onCharge'), onCast = on('onCast'), onWard = on('onWard');
  const onLook = on('onLook'), onState = on('onState'), onLog = on('onLog'), onFly = on('onFly'), onCam = on('onCam');

  const S = {
    cam: false, stream: null, video: null, worker: null, workerReady: false, workerBad: false,
    mainDetector: null, tickTimer: 0, inferBusy: false, inferEvery: MOBILE ? 50 : 33, on: false, loading: false,
    hands: { Right: newHand('Right'), Left: newHand('Left') },
    wardOn: false, wardSide: '', wardOffAt: 0,
    handed: 0, detectMs: 0, disposed: false, busySince: 0,
    look: { on: false, refX: 0.5, refY: 0.5, baseYaw: 0, basePitch: 0, yaw: 0, pitch: 0 },
    face: { on: false, ready: false, bad: false, yaw: 0, pitch: 0, neutral: null, miss: 0, lastMsg: 0, lastImg: 0, busy: false },
  };

  /* ── 손 21점 읽기 ── */
  function readHand(h, lm, t) {
    const dt = h.prevAt ? clamp((t - h.prevAt) / 1000, 0.008, 0.25) : 0.033;
    h.prevAt = t;
    const p = h.p;
    if (!h.warm) h.flt.forEach((f) => f.reset());
    for (let i = 0; i < 21; i++) {
      const q = lm[i];
      p[i].x = h.flt[i * 3].f(1 - q.x, dt);           // 거울 좌표(내 화면과 같게)
      p[i].y = h.flt[i * 3 + 1].f(q.y, dt);
      p[i].z = h.flt[i * 3 + 2].f(q.z || 0, dt);
    }
    h.warm = true;
    const size = Math.max(0.02, Math.hypot(p[0].x - p[9].x, p[0].y - p[9].y, (p[0].z - p[9].z) * 0.6));
    h.size = size;
    if (h.charging && h.size0) {
      // 손을 화면 쪽으로 밀면(손이 커지면) 멀리, 당기면 가까이 — 비율을 부드럽게 따라가요
      const want = clamp((size / h.size0 - 1) * 2.6, -1, 1);
      h.depth = lerp(h.depth || 0, Math.abs(want) < 0.06 ? 0 : want, clamp(dt * 7, 0.05, 0.6));
    }
    if (!h.sizeRef) h.sizeRef = size;
    h.sizeSum += size; h.sizeN++;
    if (h.sizeN === 12) h.sizeRef = h.sizeSum / h.sizeN;
    else if (h.sizeN > 12) h.sizeRef = lerp(h.sizeRef, size, 0.01);

    const cr0 = (p[5].x - p[0].x) * (p[17].y - p[0].y) - (p[5].y - p[0].y) * (p[17].x - p[0].x);
    const norm = Math.abs(cr0) / Math.max(0.00001, size * size);
    h.edge = norm < 0.26;                     // v1(0.34)보다 좁혀서 비스듬한 손도 읽어요
    const ex = h.ext;
    if (!h.edge) {
      const d3 = (a, b) => Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y, (p[a].z - p[b].z) * 0.6);
      const straight = (mcp, pip, dip, tip) => {
        const ax = p[pip].x - p[mcp].x, ay = p[pip].y - p[mcp].y, az = (p[pip].z - p[mcp].z) * 0.6;
        const bx = p[tip].x - p[dip].x, by = p[tip].y - p[dip].y, bz = (p[tip].z - p[dip].z) * 0.6;
        const la = Math.hypot(ax, ay, az) || 1e-5, lb = Math.hypot(bx, by, bz) || 1e-5;
        return (ax * bx + ay * by + az * bz) / (la * lb);    // 1 = 곧게 폄, 0 이하 = 굽힘
      };
      const F = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
      for (let i = 1; i < 5; i++) {
        const [mcp, pip, dip, tip] = F[i - 1];
        const r = d3(tip, mcp) / size;
        const c = straight(mcp, pip, dip, tip);
        // 두 신호를 합쳐 0~1 '펴짐 점수'로 — 비율이 애매해도 각도가 또렷하면 맞게 읽어요
        const rs = clamp((r - EXT_OFF[i]) / Math.max(0.01, EXT_ON[i] - EXT_OFF[i]), 0, 1.4);
        const cs = clamp((c - 0.1) / 0.6, 0, 1.2);
        const score = rs * 0.55 + cs * 0.45;
        h.conf[i] = score;
        ex[i] = ex[i] ? score > 0.42 : score > 0.72;
      }
      // 엄지: 엄지 끝이 검지 MCP에서 멀고, 새끼 MCP와도 멀면 펴짐
      const tr = d3(4, 5) / size, tp = d3(4, 17) / size;
      const ts = clamp((tr - EXT_OFF[0]) / (EXT_ON[0] - EXT_OFF[0]), 0, 1.4) * 0.6 + clamp((tp - 0.7) / 0.5, 0, 1.2) * 0.4;
      h.conf[0] = ts;
      ex[0] = ex[0] ? ts > 0.42 : ts > 0.72;
      h.thumb = ex[0];
      h.fingers = (ex[1] ? 1 : 0) + (ex[2] ? 1 : 0) + (ex[3] ? 1 : 0) + (ex[4] ? 1 : 0);
    }

    const px = (p[0].x + p[5].x + p[9].x + p[13].x + p[17].x) / 5;
    const py = (p[0].y + p[5].y + p[9].y + p[13].y + p[17].y) / 5;
    const vdt = Math.max(0.008, dt);
    h.vx = clamp((px - h.rx) / vdt, -3, 3); h.vy = clamp((py - h.ry) / vdt, -3, 3);
    h.rx = px; h.ry = py;
    h.sx = px; h.sy = py;

    const sign = h.side === 'Right' ? 1 : -1;
    const sideRaw = (h.edge || norm < 0.42) ? 0 : Math.sign(cr0 * sign);
    if (sideRaw) {
      if (sideRaw !== h.faceRaw) { h.faceRaw = sideRaw; h.faceAt = t; }
      else if (sideRaw !== h.face && t - h.faceAt > 100) h.face = sideRaw;
    }
    return h;
  }

  function shapeOf(h) {
    const f = h.fingers;
    if (f === 0) {
      // 👍 엄지 척: 엄지만 펴고 끝이 손 위쪽(화면 위)을 가리켜요 — 그냥 주먹과 헷갈리지 않게 높이까지 봐요
      const p = h.p;
      if (h.thumb && h.conf[0] > 0.9 && p[4].y < p[5].y - h.size * 0.45 && p[4].y < p[0].y - h.size * 0.6) return 'thumbup';
      return 'fist';
    }
    if (f === 4) return h.thumb ? 'palm' : 'four';
    if (f === 1) return h.ext[1] ? 'one' : (h.ext[4] ? 'pinky' : 'other');
    if (f === 2) return h.ext[1] && h.ext[2] ? 'two' : 'other';
    if (f === 3) return h.ext[4] && !h.ext[1] ? 'other' : 'three';
    return 'other';
  }

  /* ── 손 → 기술 ── */
  function loadSlot(h, slot) {
    if (slot < 0 || slot > 3 || h.loaded === slot) return;
    h.loaded = slot;
    onLoad(slot, h.side);
    onLog(`${HAND_KR[h.side]} ${slot + 1}번 장전`);
  }
  function startCharge(h, t) {
    if (h.loaded < 0 || t < h.rearmAt || h.charging) return false;
    h.charging = true; h.chargeAt = t; h.size0 = h.size; h.depth = 0;
    onCharge(h.loaded, h.side);
    return true;
  }
  function fire(h) {
    if (!h.charging) return;
    const power = clamp((now() - h.chargeAt) / 1200, 0.12, 1);
    const slot = h.loaded;
    const depth = h.depth || 0;
    h.charging = false;
    h.rearmAt = now() + 200;
    if (slot >= 0) onCast(slot, power, h.side, depth);
    onLog(`발동 ${Math.round(power * 100)}%`);
  }
  function setWard(v, side) {
    if (v === S.wardOn) return;
    S.wardOn = v; S.wardSide = v ? (side || '') : '';
    onWard(v, S.wardSide);
  }

  /* ── 🤙 시선 자유 ── */
  function setLook(onOff, h) {
    if (onOff === S.look.on) return;
    S.look.on = onOff;
    if (onOff && h) {
      S.look.refX = h.sx; S.look.refY = h.sy;
      S.look.baseYaw = S.look.yaw; S.look.basePitch = S.look.pitch; S.look.at = 0;
      onLog('🤙 시선 자유 · 손을 옮기면 카메라가 돌아가요');
    }
    onLook({ source: 'hand', active: onOff, yaw: S.look.yaw, pitch: S.look.pitch });
  }
  function applyLook() {
    if (!S.look.on) return;
    const h = S.hands.Right.present && S.hands.Right.shape === 'pinky' ? S.hands.Right
      : (S.hands.Left.present && S.hands.Left.shape === 'pinky' ? S.hands.Left : null);
    if (!h) return;
    // 데드존 + 부드러운 곡선: 작은 떨림은 무시하고, 크게 옮길수록 더 돌아가요
    const curve = (v) => { const a = Math.abs(v); if (a < 0.018) return 0; const k = (a - 0.018) / 0.982; return Math.sign(v) * (k * 0.55 + k * k * 0.45); };
    const rawX = (h.sx - S.look.refX) * 3.4, rawY = (h.sy - S.look.refY) * 3.4;
    // 손을 끝까지 옮긴 채로 두면 그쪽으로 계속 돌아가요(뒤돌아보기까지)
    const t = now(), edt = S.look.at ? clamp((t - S.look.at) / 1000, 0, 0.2) : 0;
    S.look.at = t;
    if (Math.abs(rawX) > 0.85) S.look.baseYaw = clamp(S.look.baseYaw - Math.sign(rawX) * edt * 1.8, -Math.PI * 1.5, Math.PI * 1.5);
    const dx = clamp(curve(rawX), -1, 1);
    const dy = clamp(curve(rawY), -1, 1);
    const ty = clamp(S.look.baseYaw - dx * (Math.PI / 2), -Math.PI * 1.6, Math.PI * 1.6);
    const tp = clamp(S.look.basePitch + dy * 0.6, -0.55, 0.7);
    // 손 인식 간격(15~25Hz)마다 뚝뚝 끊기지 않게 한 번 더 걸러요 — 화면 쪽은 매 프레임 따라가요
    S.look.yaw = lerp(S.look.yaw, ty, 0.55);
    S.look.pitch = lerp(S.look.pitch, tp, 0.5);
    onLook({ source: 'hand', active: true, yaw: S.look.yaw, pitch: S.look.pitch });
  }
  function chargeInfo() {
    for (const side of ['Right', 'Left']) {
      const h = S.hands[side];
      if (h.charging) return { slot: h.loaded, level: clamp((now() - h.chargeAt) / 1200, 0, 1), depth: h.depth || 0, side };
    }
    return null;
  }
  function resetLook() {
    S.look.yaw = 0; S.look.pitch = 0; S.look.baseYaw = 0; S.look.basePitch = 0;
    onLook({ source: 'hand', active: S.look.on, yaw: 0, pitch: 0 });
  }

  function flyState() {
    const v = (S.hands.Right.present && S.hands.Right.shape === 'thumbup') || (S.hands.Left.present && S.hands.Left.shape === 'thumbup');
    if (v !== S.fly) { S.fly = v; onFly(v); if (v) onLog('👍 날아올라요'); }
  }
  function onShape(h, shape, t) {
    const prev = h.shape;
    h.shape = shape;
    if (shape === 'thumbup' || prev === 'thumbup') { if (h.charging && shape === 'thumbup') fire(h); flyState(); if (shape === 'thumbup') return; }
    if (shape === 'pinky') { if (h.charging) fire(h); setLook(true, h); return; }
    if (prev === 'pinky') setLook(false);
    if (shape === 'fist') { if (h.loaded >= 0) startCharge(h, t); return; }
    if (shape === 'one' || shape === 'two' || shape === 'three' || shape === 'four') {
      if (h.charging) fire(h);
      loadSlot(h, h.fingers - 1);
      return;
    }
    if (shape === 'palm') {
      if (h.charging) fire(h);
      if (h.face) setWard(h.face < 0, h.side);
      return;
    }
    if (h.charging && (shape === 'other' || shape === 'none')) fire(h);
  }

  /* ── 추론 결과 ── */
  function onHands(list) {
    if (S.disposed || !S.on) return;
    const t = now();
    const best = { Right: null, Left: null };
    const valid = [];
    for (const it of list) {
      if (!it || !it.lm || it.lm.length !== 21) continue;
      const side = it.side === 'Left' || it.side === 'Right' ? it.side : '';
      if (!side) continue;
      const v = { ...it, side, score: it.score || 1 };
      valid.push(v);
      if (!best[side] || v.score > best[side].score) best[side] = v;
    }
    if (valid.length === 2 && valid[0].side === valid[1].side) {
      // 두 손이 같은 쪽으로 불리면: 화면 위치로 다시 나눠요(거울 좌표에서 오른쪽 = 오른손)
      const cx = (v) => 1 - v.lm[9].x;
      const [a, b] = cx(valid[0]) > cx(valid[1]) ? [valid[0], valid[1]] : [valid[1], valid[0]];
      a.side = 'Right'; b.side = 'Left';
      best.Right = a; best.Left = b;
    }
    S.handed = valid.length;
    for (const side of ['Right', 'Left']) {
      const h = S.hands[side];
      const got = best[side];
      if (!got) {
        h.present = false;
        if (h.charging && t - h.seenAt > 260) fire(h);
        if (h.shape !== 'none' && t - h.seenAt > 300) {
          if (h.shape === 'pinky') setLook(false);
          const wasFly = h.shape === 'thumbup';
          h.shape = 'none'; h.raw = 'none'; h.warm = false; h.loaded = -1;
          if (wasFly) flyState();
        }
        continue;
      }
      readHand(h, got.lm, t);
      h.present = true; h.seenAt = t; h.score = got.score;
      const raw = h.edge ? h.raw : shapeOf(h);
      if (raw !== h.raw) { h.raw = raw; h.rawAt = t; }
      else if (raw !== h.shape) {
        const dwell = raw === 'fist' ? 50 : raw === 'pinky' ? 70 : raw === 'thumbup' ? 110 : 65;
        if (t - h.rawAt > dwell) onShape(h, raw, t);
      }
      if (h.shape === 'palm' && !h.edge && h.face) setWard(h.face < 0, h.side);
    }
    if (S.wardOn) {
      const w = S.hands[S.wardSide || 'Right'];
      const still = w.present && w.shape === 'palm';
      if (!still) { if (!S.wardOffAt) S.wardOffAt = t; if (t - S.wardOffAt > (w.present ? 500 : 800)) { setWard(false); S.wardOffAt = 0; } }
      else S.wardOffAt = 0;
    }
    applyLook();
    drawHands();
    paint();
  }

  /* ── 👁️ 얼굴 시선 (소드 월드 onFace와 같은 계산) ── */
  function onFace(d) {
    const f = S.face;
    if (!f.on || !d) return;
    if (!d.seen) {
      f.miss++;
      if (f.miss > 14) { f.yaw *= 0.88; f.pitch *= 0.88; onLook({ source: 'face', active: true, yaw: f.yaw, pitch: f.pitch }); }
      return;
    }
    f.miss = 0;
    const ySig = (Number.isFinite(d.yaw) ? d.yaw : 0) * 0.62 + (Number.isFinite(d.yaw2) ? d.yaw2 : 0) * 0.95;
    const pSig = (Number.isFinite(d.pitch) ? d.pitch : 0) * 0.62 + (Number.isFinite(d.pitch2) ? d.pitch2 : 0) * 0.9;
    // 보정: 켜자마자 정면을 본 8장의 평균을 '정면'으로 잡아요(첫 한 장만 쓰면 기울어진 채 굳어요)
    if (!f.calib) f.calib = { n: 0, y: 0, p: 0 };
    if (!f.neutral) {
      f.calib.n++; f.calib.y += ySig; f.calib.p += pSig;
      if (f.calib.n === 1) onLog('👁️ 정면을 봐 주세요 · 기준을 잡는 중');
      if (f.calib.n < 8) return;
      f.neutral = { yaw: f.calib.y / f.calib.n, p: f.calib.p / f.calib.n };
      f.calib = null;
      onLog('👁️ 얼굴 시선 준비 완료 · 고개를 돌려 보세요');
    }
    const dy0 = ySig - f.neutral.yaw, dp0 = pSig - f.neutral.p;
    // 정면 근처에 있을 때만 기준을 아주 천천히 따라가요(고개를 돌린 채로 기준이 끌려가지 않게)
    if (Math.abs(dy0) < 0.05 && Math.abs(dp0) < 0.05) { f.neutral.yaw = lerp(f.neutral.yaw, ySig, 0.01); f.neutral.p = lerp(f.neutral.p, pSig, 0.01); }
    const soft = (v, dz) => { const a = Math.abs(v); return a < dz ? 0 : Math.sign(v) * (a - dz); };
    let yawW = clamp(-soft(dy0, 0.025) * 2.5, -0.95, 0.95);
    let pitchW = clamp(soft(dp0, 0.03) * 2.2, -0.5, 0.5);
    yawW /= Math.max(0.7, Math.cos(pitchW));
    // 변화가 클수록 빨리, 작을수록 천천히 따라가요(One Euro 방식) — 멈춰 있을 땐 흔들리지 않고 돌릴 땐 바로 반응
    const big = Math.min(1, Math.abs(yawW - f.yaw) * 4 + Math.abs(pitchW - f.pitch) * 4);
    const alpha = 0.18 + 0.5 * big;
    f.lastMsg = now();
    f.yaw += (yawW - f.yaw) * alpha;
    f.pitch += (pitchW - f.pitch) * alpha;
    onLook({ source: 'face', active: true, yaw: f.yaw, pitch: f.pitch });
  }
  function faceTick() {
    const f = S.face;
    if (!f.on || !f.ready || !S.worker || f.busy) return;
    const t = now();
    if (t - f.lastImg < (MOBILE ? 110 : 85)) return;
    const v = S.video;
    if (!v || v.readyState < 2 || !v.videoWidth) return;
    f.lastImg = t; f.busy = true;
    createImageBitmap(v, { resizeWidth: 224, resizeHeight: 168, resizeQuality: 'low' })
      .then((bmp) => { f.busy = false; if (!S.worker) { bmp.close && bmp.close(); return; } S.worker.postMessage({ t: 'faceimg', bmp, ts: t }, [bmp]); })
      .catch(() => { f.busy = false; });
  }
  async function setFace(v) {
    const f = S.face;
    if (v === f.on) return f.on;
    if (v) {
      if (!S.on) { const ok = await enable(); if (!ok) return false; }
      if (!S.workerReady || !S.worker) { onLog('얼굴 시선은 일꾼 모드에서만 돼요 · 🤙 새끼손가락 시선을 써 주세요'); return false; }
      f.on = true; f.neutral = null; f.calib = null; f.yaw = 0; f.pitch = 0; f.miss = 0;
      S.worker.postMessage({ t: 'face', on: true });
      onLog('👁️ 얼굴 모델 준비 중…');
      return true;
    }
    f.on = false; f.ready = false; f.yaw = 0; f.pitch = 0;
    try { S.worker && S.worker.postMessage({ t: 'face', on: false }); } catch (e) { }
    onLook({ source: 'face', active: false, yaw: 0, pitch: 0 });
    return false;
  }

  /* ── 카메라 ── */
  /* 카메라 켜기. 실패하면 '왜' 안 되는지를 꼭 화면에 알려요(onCam) — 권한이 꺼져 있어도 조용히 넘어가지 않게 */
  function camFail(kind, msg) {
    S.lastErr = kind;
    onLog(msg);
    onCam(kind, msg);
  }
  async function enable() {
    if (S.on) return true;
    if (S.loading) {
      // 권한 창을 그냥 두고 있으면 계속 '불러오는 중'이라 버튼이 먹통처럼 보여요 — 20초 지나면 풀어요
      if (performance.now() - (S.loadAt || 0) < 20000) { onCam('wait', '카메라 허용 창이 떠 있어요 · "허용"을 눌러 주세요'); return false; }
      S.loading = false;
    }
    S.loading = true; S.loadAt = performance.now();
    try {
      if (IN_APP) { camFail('inapp', '카카오톡·인스타 같은 앱 안 브라우저에선 카메라가 막혀요 · 크롬/사파리로 열어 주세요'); return false; }
      if (window.isSecureContext === false || !navigator.mediaDevices?.getUserMedia) { camFail('insecure', '이 화면에선 카메라를 못 써요(https 주소여야 해요) · 버튼으로 놀아 주세요'); return false; }
      let permDenied = false;
      try {
        const st = await navigator.permissions?.query({ name: 'camera' });
        S.perm = st && st.state;
        permDenied = st && st.state === 'denied';
      } catch (e) { /* 사파리 등 일부 브라우저는 조회 불가 — 그냥 요청 */ }
      const ask = navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 30, max: 30 } },
        audio: false,
      });
      let timer = 0;
      const lim = new Promise((_, rej) => { timer = setTimeout(() => rej(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), 20000); });
      try { S.stream = await Promise.race([ask, lim]); } finally { clearTimeout(timer); }
      if (S.disposed) { try { S.stream.getTracks().forEach((t) => t.stop()); } catch (e) { } return false; }
      const v = S.video;
      if (v) { v.srcObject = S.stream; try { await v.play(); } catch (e) { } }
      S.cam = true; S.on = true; S.workerBad = false;
      await startTracking();
      if (!S.workerReady && !S.mainDetector) {
        camFail('model', '손 모델을 못 받아서 껐어요 · 인터넷을 확인하고 다시 켜 주세요');
        stop();
        return false;
      }
      onLog('손을 보여 주세요 · 1~4 장전 · ✊ 차징 · 🤙 시선 · 👍 날기 · 🖐 결계');
      onCam('ok', '');
      paint();
      return true;
    } catch (e) {
      S.on = false;
      const n = (e && e.name) || '';
      S.lastErr = n + ' ' + String((e && e.message) || '').slice(0, 120);
      if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') camFail(STANDALONE ? 'pwa-denied' : 'denied', '카메라 권한이 막혀 있어요 · 아래 방법으로 허용해 주세요');
      else if (n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'DevicesNotFoundError') camFail('nocam', '이 기기에서 앞 카메라를 못 찾았어요 · 버튼으로도 다 돼요');
      else if (n === 'NotReadableError' || n === 'TrackStartError') camFail('busy', '다른 앱이 카메라를 쓰고 있어요 · 그 앱을 닫고 다시 눌러 주세요');
      else if (n === 'TimeoutError') camFail('timeout', '카메라 허용 창이 안 눌렸어요 · 다시 눌러서 "허용"을 골라 주세요');
      else camFail('fail', '카메라를 못 켰어요 · 버튼으로도 다 돼요');
      stop();
      return false;
    } finally { S.loading = false; }
  }

  async function startTracking() {
    if (!S.workerBad && !S.worker) {
      try {
        const w = new Worker(new URL('handworker.js?v=2026.12.10.8', import.meta.url), { type: 'module' });
        S.worker = w;   // 실패하면 아래 catch에서 꼭 끝내요(늦게 깨어나 이중으로 받지 않게)
        onLog('✋ 손 모델 받는 중… (처음 한 번은 몇 초 걸려요)');
        await new Promise((res, rej) => {
          const to = setTimeout(() => rej(new Error('worker timeout')), 30000);
          w.onmessage = (e) => {
            if (e.data?.t === 'ready') { clearTimeout(to); res(); }
            else if (e.data?.t === 'error') { clearTimeout(to); rej(new Error(e.data.msg)); }
          };
          w.onerror = (e) => { clearTimeout(to); e.preventDefault && e.preventDefault(); rej(new Error(e.message || 'worker error')); };
          w.postMessage({ t: 'init', numHands: 2, flip: true });
        });
        w.onmessage = (e) => {
          const m = e.data; if (!m) return;
          if (m.t === 'lm') {
            S.inferBusy = false;
            S.frames = (S.frames || 0) + 1;
            if (m.err) S.lastErr = m.err;
            if (m.ms) S.detectMs = m.ms;
            try { onHands(m.hands || []); } catch (err) { /* 손 판정 오류가 게임을 멈추지 않게 */ }
          } else if (m.t === 'face') { try { onFace(m); } catch (err) { } }
          else if (m.t === 'faceReady') { S.face.ready = true; onLog('👁️ 얼굴 시선 · 고개를 돌리면 시야가 따라가요'); }
          else if (m.t === 'faceError') { S.face.bad = true; S.face.on = false; onLog('얼굴 모델을 못 받았어요 · 🤙 새끼손가락 시선을 써 주세요'); }
        };
        w.onerror = (e) => { e.preventDefault && e.preventDefault(); S.workerBad = true; S.workerReady = false; };
        S.worker = w; S.workerReady = true;
      } catch (e) {
        S.workerBad = true; S.workerReady = false;
        try { S.worker && S.worker.terminate(); } catch (err) { }
        S.worker = null;
        S.lastErr = String((e && e.message) || e).slice(0, 160);
        onLog('손 인식 · 본체 모드(조금 느려요)');
      }
    }
    if (!S.workerReady) await startMainDetector();
    if (!S.tickTimer) S.tickTimer = setInterval(inferTick, 16);
  }

  async function startMainDetector() {
    if (S.mainDetector) return;
    const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
    const LOCAL = new URL('../vendor/mediapipe/', import.meta.url).href;
    const srcs = [
      [LOCAL + 'vision_bundle.mjs', LOCAL + 'wasm', LOCAL + 'hand_landmarker.task'],
      [MP + '/vision_bundle.mjs', MP + '/wasm', 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'],
    ];
    for (const [lib, wasm, model] of srcs) {
      try {
        const mp = await import(lib);
        const files = await mp.FilesetResolver.forVisionTasks(wasm);
        const opt = {
          baseOptions: { modelAssetPath: model, delegate: 'CPU' },
          runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.45,
        };
        S.mainDetector = await mp.HandLandmarker.createFromOptions(files, opt);
        return;
      } catch (e) { S.lastErr = String((e && e.message) || e).slice(0, 160); }
    }
    onLog('손 모델을 못 받았어요 · 인터넷을 확인하고 다시 켜 주세요');
  }

  let lastInfer = 0;
  function inferTick() {
    if (!S.cam || S.disposed || !S.on) return;
    faceTick();
    const v = S.video;
    const t = now();
    // 워커 답이 너무 늦으면(1.5초) 막힌 것으로 보고 다시 보내요
    if (S.inferBusy && t - S.busySince > 1500) S.inferBusy = false;
    if (t - lastInfer < S.inferEvery) return;
    if (!v || v.readyState < 2 || !v.videoWidth) return;
    // 화면이 무거우면(게임 프레임이 느리면) 손 추론을 늦춰 게임을 먼저 살려요
    const frameMs = (opts.frameMs && opts.frameMs()) || 16;
    const base = MOBILE ? 50 : 33;
    S.inferEvery = clamp(base + Math.max(0, frameMs - 22) * 2.2, base, 140);
    lastInfer = t;
    if (S.workerReady) {
      if (S.inferBusy) return;
      S.inferBusy = true; S.busySince = t;
      createImageBitmap(v, { resizeWidth: 320, resizeHeight: 240, resizeQuality: 'low' })
        .catch(() => createImageBitmap(v))
        .then((bmp) => { if (!S.worker) { S.inferBusy = false; bmp && bmp.close && bmp.close(); return; } S.worker.postMessage({ t: 'img', bmp, ts: t }, [bmp]); })
        .catch(() => { S.inferBusy = false; });
      return;
    }
    if (!S.mainDetector) return;
    // 본체 모드: 게임 프레임 사이 빈틈(idle)에서만 돌려요 → 이동 루프를 막지 않아요
    if (S.inferBusy) return;
    S.inferBusy = true;
    const run = () => {
      try {
        const t0 = now();
        const r = S.mainDetector.detectForVideo(v, now());
        S.detectMs = Math.round(now() - t0);
        S.inferEvery = clamp(S.detectMs * 3, 70, 240);
        const lms = r?.landmarks || [];
        const hd = r?.handednesses || r?.handedness || [];
        const hands = [];
        for (let i = 0; i < lms.length; i++) {
          const c = hd[i]?.[0];
          const raw = String(c?.categoryName || '').toLowerCase();
          const side = raw.startsWith('l') ? 'Right' : raw.startsWith('r') ? 'Left' : '';
          hands.push({ side, score: c?.score || 0, lm: lms[i].map((q) => ({ x: q.x, y: q.y, z: q.z })) });
        }
        onHands(hands);
      } catch (e) { } finally { S.inferBusy = false; }
    };
    if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 120 }); else setTimeout(run, 0);
  }

  function stop() {
    clearInterval(S.tickTimer); S.tickTimer = 0;
    try { S.worker?.terminate?.(); } catch (e) { }
    S.worker = null; S.workerReady = false; S.inferBusy = false;
    try { S.mainDetector?.close?.(); } catch (e) { }
    S.mainDetector = null;
    try { S.stream?.getTracks?.().forEach((t) => t.stop()); } catch (e) { }
    S.stream = null;
    if (S.video) { try { S.video.srcObject = null; } catch (e) { } }
    S.cam = false; S.on = false;
    S.face.on = false; S.face.ready = false;
    for (const side of ['Right', 'Left']) { const h = S.hands[side]; h.warm = false; h.shape = 'none'; h.raw = 'none'; h.charging = false; h.loaded = -1; h.present = false; }
    if (S.look.on) setLook(false);
    setWard(false);
    if (S.fly) { S.fly = false; onFly(false); }
    paint();
  }

  async function toggle() { if (S.on) { stop(); onLog('손 조작 꺼짐'); return false; } return await enable(); }

  /* ── 손 뼈대 미리보기: 카메라 작은 창 위에 21점을 그려서, 손이 잘 잡히는지 바로 보여요 ── */
  let ov = null, ovCtx = null;
  const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
  function overlay(c) { ov = c; ovCtx = c ? c.getContext('2d') : null; }
  function drawHands() {
    if (!ovCtx) return;
    const W = ov.width, H = ov.height;
    ovCtx.clearRect(0, 0, W, H);
    for (const side of ['Right', 'Left']) {
      const h = S.hands[side];
      if (!h.present || !h.warm) continue;
      const col = side === 'Right' ? '#7fe0ff' : '#ffd27a';
      ovCtx.strokeStyle = col; ovCtx.lineWidth = 3; ovCtx.lineCap = 'round';
      ovCtx.beginPath();
      for (const [a, b] of BONES) { ovCtx.moveTo(h.p[a].x * W, h.p[a].y * H); ovCtx.lineTo(h.p[b].x * W, h.p[b].y * H); }
      ovCtx.stroke();
      ovCtx.fillStyle = '#fff';
      for (const i of [4, 8, 12, 16, 20]) { ovCtx.beginPath(); ovCtx.arc(h.p[i].x * W, h.p[i].y * H, 4, 0, Math.PI * 2); ovCtx.fill(); }
    }
  }

  /* ── 화면 손 상태 카드 ── */
  let card = null;
  function attach(el) { card = el; }
  let lastPaint = 0;
  function paint() {
    onState(state());
    if (!card) return;
    const t = now();
    if (t - lastPaint < 90) return;     // DOM은 초당 11번까지만 고쳐요
    lastPaint = t;
    const r = S.hands.Right, l = S.hands.Left;
    const name = (h) => {
      if (!h.present) return '—';
      if (h.shape === 'pinky') return '🤙 시선';
      if (h.shape === 'thumbup') return '👍 날기';
      if (h.shape === 'fist') return h.charging ? '✊ 차징' : '✊';
      if (h.shape === 'palm') return h.face < 0 ? '🖐️ 결계' : '🤚 손바닥';
      if (h.fingers >= 1 && h.fingers <= 4) return `${h.fingers}번${h.loaded >= 0 ? ' ●' : ''}`;
      return '…';
    };
    const bar = (h) => h.present ? h.conf.slice(1).map((c) => (c > 0.72 ? '▮' : c > 0.42 ? '▯' : '·')).join('') : '';
    card.innerHTML = `<b>✋ 손 조작 ${S.workerReady ? '' : '(본체)'}</b><span>오른손 <em>${name(r)}</em> <small>${bar(r)}</small></span><span>왼손 <em>${name(l)}</em> <small>${bar(l)}</small></span>${S.face.on ? `<span>👁️ 얼굴 <em>${S.face.ready ? Math.round(S.face.yaw * 57) + '°' : '준비 중'}</em></span>` : ''}`;
    card.classList.toggle('on', S.on);
  }
  function state() {
    const r = S.hands.Right, l = S.hands.Left;
    const hs = (h) => ({ present: h.present, fingers: h.fingers, shape: h.shape, loaded: h.loaded, charging: h.charging, face: h.face, conf: h.conf.map((c) => Math.round(c * 100) / 100) });
    return {
      on: S.on, cam: S.cam, ward: S.wardOn, handed: S.handed, ms: S.detectMs, every: S.inferEvery, err: S.lastErr || '', frames: S.frames || 0,
      mode: S.workerReady ? 'worker' : (S.mainDetector ? 'main' : 'none'),
      look: { on: S.look.on, yaw: +S.look.yaw.toFixed(3), pitch: +S.look.pitch.toFixed(3) },
      face: { on: S.face.on, ready: S.face.ready, yaw: +S.face.yaw.toFixed(3), pitch: +S.face.pitch.toFixed(3) },
      right: hs(r), left: hs(l),
    };
  }

  /* ── 카메라 없이도 손 조작 경로를 그대로 시험하는 문 (테스트·데모용) ── */
  function simulate(kind, value) {
    const h = S.hands.Right;
    const t = now();
    h.present = true; h.seenAt = t;
    if (kind === 'fingers') {
      h.fingers = value; h.thumb = value >= 5;
      h.ext = [value >= 5, value >= 1, value >= 2, value >= 3, value >= 4];
      onShape(h, shapeOf(h), t);
    } else if (kind === 'depth') {
      // value: -1(당김)..1(밂) — 차징 중 손 앞뒤 거리 흉내
      if (h.charging) { h.depth = clamp(value || 0, -1, 1); }
    } else if (kind === 'fist') {
      h.fingers = 0; h.thumb = false; h.ext = [false, false, false, false, false];
      onShape(h, 'fist', t);
    } else if (kind === 'palm') {
      h.fingers = 4; h.thumb = true; h.face = value === 'back' ? -1 : 1;
      h.ext = [true, true, true, true, true];
      onShape(h, 'palm', t);
    } else if (kind === 'pinky') {
      // value: 손을 옮긴 정도 (-1..1). 처음 부르면 기준을 잡아요
      h.fingers = 1; h.thumb = false; h.ext = [false, false, false, false, true];
      if (h.shape !== 'pinky') { h.sx = 0.5; h.sy = 0.5; onShape(h, 'pinky', t); }
      h.sx = 0.5 + (value || 0) / 3.6; h.sy = 0.5;
      applyLook();
    } else if (kind === 'thumbup') {
      h.fingers = 0; h.thumb = true; h.ext = [true, false, false, false, false];
      onShape(h, value === false ? 'fist' : 'thumbup', t);
      if (value === false) onShape(h, 'other', t);
    } else if (kind === 'release') {
      if (h.charging) fire(h);
      if (h.shape === 'pinky') onShape(h, 'other', t);
    } else if (kind === 'ward') {
      setWard(!!value, 'Right');
    } else if (kind === 'face') {
      // value: {yaw, pitch} 신호 — 실제 얼굴 메시지와 같은 경로
      S.face.on = true; S.face.ready = true;
      if (!S.face.neutral) for (let i = 0; i < 8; i++) onFace({ seen: true, yaw: 0, yaw2: 0, pitch: 0, pitch2: 0 });
      for (let i = 0; i < 6; i++) onFace({ seen: true, yaw: value?.yaw || 0, yaw2: value?.yaw || 0, pitch: value?.pitch || 0, pitch2: value?.pitch || 0 });
    }
    paint();
  }

  return {
    S, enable, stop, toggle, attach, state, simulate, setFace, resetLook, chargeInfo, overlay,
    get flying() { return !!S.fly; },
    recalibFace() { S.face.neutral = null; S.face.calib = null; },
    get on() { return S.on; }, get ward() { return S.wardOn; }, get faceOn() { return S.face.on; },
    video(v) { S.video = v; },
    dispose() { S.disposed = true; stop(); },
  };
}
