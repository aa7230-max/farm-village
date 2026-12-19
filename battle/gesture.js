import { assignHandSides } from './notouch.js?v=2026.12.19.88';
import { createSealTracker } from './seal.js?v=2026.12.19.88';
/* ⚔️ 1:1 마법 배틀 — 손 시뮬레이션 v2 (소드 월드 hands.js 수준으로 정밀화 + 시선 전환)
   ────────────────────────────────────────────────────────────────────────
   카메라(전면) → Web Worker(handworker.js, MediaPipe) → 21점 손 좌표
     · 오른손 손가락 1·3·4·5개 → 지정한 1·3·4·5번 기술 장전 (2개=✌️ 브이는 비행이라 장전 없음, 왼손은 이동 전용)
     · ✌️ 브이 유지          → 🪽 하늘날기 (풀면 체공 뒤 내려와요)
     · 오른손 주먹을 쥐면     → 장전 기술 차징 · 펴면 발동 (앞으로 밀면 멀리, 뒤로 당기면 가까이)
     · 🖐️ 다 편 오른손       → 5번 기술 장전 (손등이어도 하강으로 새지 않아요)
     · 📏 손날을 세워 | 자로 보이면      → 🪂 하강·착륙 (v8 추가: 손등이 안 보여도 내려와요)
     · 🤙 새끼손가락만      → 🎥 손을 좌우·위아래로 옮기면 시선이 따라 돌고(시선 이동),
                              앞쪽 상대는 자동으로 찾아 초점(락온) — 쏘면 알아서 맞아요 (v9)
     · 🤟 엄지·검지·새끼만 펴기 → 💨 대시
     · 👌 엄지끝+검지끝을 맞대고 유지 → 그동안 기가 모여요
     · 👁️ 얼굴 시선(켜면)   → 고개를 돌리면 카메라가 따라 돌아요 (워커에서 얼굴 모델을 따로 돌려요)
     · 🛡️ 결계는 화면 버튼(🛡️/Q) — 손동작이 서로 겹치지 않게 손 제스처에서 뺐어요

   v8에서 정밀해진 점 (손 인식·깊이)
     ① 카메라를 1280×720(가능한 넓은 화질)로 요청하고, 미리보기는 잘리지 않게(object-fit: contain)
        그려서 손을 화면 가장자리까지 쓸 수 있어요. 추론에 넣는 그림도 16:9 비율을 지켜요(찌그러짐 없음).
     ② 손가락 펴짐을 '세계 좌표(3D)·길이 비율·관절 각도' 세 신호로 봐요 — 손을 돌려도 개수가 덜 헷갈려요.
     ③ 손 모양이 한 프레임만 튀어도 바뀌지 않게 '연속 확인(다수결)'을 거쳐요.
     ④ 손 크기(손목↔중지 MCP)로 카메라에서 가까운지 먼지 재서 사거리에 써요 — 가까우면 가까이,
        멀면(작아지면) 멀리까지. 차징 중에는 이 값이 조준 마커를 앞뒤로 움직여 거리감을 줘요.
     ⑤ 원-유로(One Euro) 필터로 21점을 다듬어요 — 가만히 있을 땐 떨림이 거의 없고, 빠르게 움직일 땐 지연이 거의 없어요.
     ⑥ 추론 간격을 프레임 사정에 맞춰 스스로 조절해요(폰 50ms, PC 33ms, 무거우면 더 늘림).

   ⚠️ 이 모듈은 게임 이동에 절대 끼어들지 않아요. 손 결과는 '의도(intent)'만 battle.js에 넘기고,
      battle.js가 프레임 시작에 처리해요 — 손 인식이 무거워도 조이스틱·키 이동은 그대로 돌아가요. */

const EXT_ON = [0.62, 0.55, 0.53, 0.49, 0.44];
const EXT_OFF = [0.48, 0.42, 0.40, 0.37, 0.33];
/* v8: 세계 좌표(3D·회전 무관) 펴짐 기준 — 손등·손날로 돌려도 개수가 흔들리지 않게 */
const EXT_W_ON = [0.62, 0.70, 0.64, 0.52];     // 검지·중지·약지·새끼 (손바닥 길이 대비 tip↔MCP)
const EXT_W_OFF = [0.44, 0.50, 0.45, 0.34];
const WMIN = [0.42, 0.48, 0.42, 0.30];         // 이보다 짧으면 '접힘'으로 확정
const HAND_KR = { Right: '오른손', Left: '왼손' };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const now = () => performance.now();
const MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1100);
export const IN_APP = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp/i.test(navigator.userAgent);
// 홈 화면에 설치한 앱(PWA)인지 — 이때는 사이트 설정 화면이 잘 안 보여서 안내를 따로 해요
export const STANDALONE = !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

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
    shape: 'none', raw: 'none', rawN: 0, rawAt: 0, shapeAt: 0,
    face: 0, faceRaw: 0, faceAt: 0, edge: false, vert: false, blade: false,
    w: null, wpalm: 0, wconf: [0, 0, 0, 0],
    far: 0, depth: 0, depthAt: 0,
    loaded: -1, charging: false, chargeAt: 0, lostAt: 0, rearmAt: 0,
    palmAt: 0, backAt: 0, bladeAt: 0, pinkyAt: 0, focusAt: 0,
    zone: 'chest', phase: 'idle', speed: 0, svx: 0, svy: 0, throwPow: 0, pinchOn: false, pinchAt: 0, drawLen: 0, lastPinchX: 0, lastPinchY: 0,
  };
}

export function createHands(opts = {}) {
  const on = (k) => opts[k] || (() => { });
  const onLoad = on('onLoad'), onCharge = on('onCharge'), onCast = on('onCast'), onWard = on('onWard');
  const onLook = on('onLook'), onState = on('onState'), onLog = on('onLog'), onFly = on('onFly'), onCam = on('onCam');
  const onBasic = on('onBasic'), onBasicCast = on('onBasicCast'), onGather = on('onGather');
  const onZap = on('onZap'), onDash = on('onDash'), onLand = on('onLand'), onFocus = on('onFocus'), onSeal = on('onSeal');
  const RIGHT_SKILLS = opts.rightHandSkills === true;   // 오른손=기술, 왼손=이동/양손 도형 전용
  const SEAL_ON = opts.seal === true;                    // 1~5 손모양과 겹치는 옛 수인 이중 발동 방지
  // 🖐️ 수인: 오른손 자세 유지=준비, 밀기/휘두르기/음성 이름=시전 (왼손 방향키와 분리)
  const seal = createSealTracker({
    onPrepare: (e) => onSeal({ kind: 'prepare', ...e }),
    onCast: (e) => onSeal({ kind: 'cast', ...e }),
    onCancel: (e) => onSeal({ kind: 'cancel', ...e }),
  });

  const S = {
    cam: false, stream: null, video: null, worker: null, workerReady: false, workerBad: false,
    mainDetector: null, tickTimer: 0, inferBusy: false, inferEvery: MOBILE ? 50 : 33, inferSize: 320, recog: 'off', recogAt: 0, on: false, loading: false,
    hands: { Right: newHand('Right'), Left: newHand('Left') },
    wardOn: false, wardSide: '', wardOffAt: 0,
    gather: false, fly: false, flySrc: '', focus: false, focusSide: '',
    handed: 0, track: { Left: null, Right: null }, crossed: false, detectMs: 0, disposed: false, busySince: 0, lowLight: 0, camW: 0, camH: 0,
    look: { on: false, side: '', refX: 0.5, refY: 0.5, baseYaw: 0, basePitch: 0, yaw: 0, pitch: 0, fresh: true, sentY: 9, sentP: 9 },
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
    // 📏 손 크기 — 손을 돌려도 덜 흔들리게 '가장 긴 축'을 봐요(화면에 비치는 손바닥 길이)
    const d09 = Math.hypot(p[0].x - p[9].x, p[0].y - p[9].y);
    const d05 = Math.hypot(p[0].x - p[5].x, p[0].y - p[5].y);
    const d517 = Math.hypot(p[5].x - p[17].x, p[5].y - p[17].y);
    const size = Math.max(0.02, d09, d05 * 1.15, d517 * 1.05);
    h.size = size;
    if (!h.sizeRef) h.sizeRef = size;
    h.sizeSum += size; h.sizeN++;
    if (h.sizeN === 12) h.sizeRef = h.sizeSum / h.sizeN;
    else if (h.sizeN > 12) h.sizeRef = lerp(h.sizeRef, size, 0.006);
    // 🌌 거리 공감각 — 손을 카메라 쪽 앞으로 밀면(크게 보임) 공격이 멀리(+), 뒤로 당기면(작게 보임) 가까이(−)
    const kk = clamp(size / Math.max(0.02, h.sizeRef), 0.3, 2.4);
    const want = clamp((kk - 1) * 2.4, -0.7, 1);
    h.far = want;
    // 사거리에 쓰는 값은 천천히 따라가요 — 떨림·순간 오차를 걷어 '의도한 밀고 당김'만 남겨요
    h.depth = lerp(h.depth || 0, want, Math.abs(want - (h.depth || 0)) > 0.22 ? 0.34 : 0.14);
    // 공격 거리값: + = 앞으로 밀어 멀리 · − = 뒤로 당겨 가까이
    h.reach = h.depth;

    // 🌍 세계 좌표(3D) 펴짐 — 카메라 각도·원근과 무관한 '실제 손 모양'으로 애매한 순간을 확정해요
    const W = h.w;
    if (W && W.length === 63) {
      const gv = (a, b) => [W[b * 3] - W[a * 3], W[b * 3 + 1] - W[a * 3 + 1], W[b * 3 + 2] - W[a * 3 + 2]];
      const gl = (u) => Math.hypot(u[0], u[1], u[2]) || 1e-6;
      const dW = (a, b) => gl(gv(a, b));
      const cosW = (u, vv) => (u[0] * vv[0] + u[1] * vv[1] + u[2] * vv[2]) / (gl(u) * gl(vv));
      const palmW = Math.max(0.004, h.wpalm ? lerp(h.wpalm, dW(0, 5), 0.08) : dW(0, 5));   // 검지 MCP까지 = 손바닥 폭 기준
      h.wpalm = palmW;
      const WF = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]];
      for (let i = 0; i < 4; i++) {
        const [mcp, pip, tip] = WF[i];
        const rr = dW(tip, mcp) / palmW;
        const cc = cosW(gv(mcp, pip), gv(pip, tip));
        const rs = clamp((rr - EXT_W_OFF[i]) / Math.max(0.02, EXT_W_ON[i] - EXT_W_OFF[i]), 0, 1.3);
        const cs = clamp((cc - 0.15) / 0.55, 0, 1.2);
        // 아주 짧으면(확실히 접힘) 0으로 못 박아요 — 손을 돌려 화면에서 길어 보여도 속지 않게
        h.wconf[i] = rr < WMIN[i] ? Math.min(0.18, rs * 0.3) : rs * 0.5 + cs * 0.5;
      }
    } else h.w = null;

    const cr0 = (p[5].x - p[0].x) * (p[17].y - p[0].y) - (p[5].y - p[0].y) * (p[17].x - p[0].x);
    const norm = Math.abs(cr0) / Math.max(0.00001, size * size);
    h.edge = norm < 0.26;                     // v1(0.34)보다 좁혀서 비스듬한 손도 읽어요
    // 📏 손날(|) 판정: 손바닥이 옆으로 서서 납작해지고(norm 아주 작음) + 손가락이 위아래로 꼿꼿이 선 상태
    const ax0 = p[9].x - p[0].x, ay0 = p[9].y - p[0].y;
    h.vert = Math.abs(ay0) > Math.abs(ax0) * 1.2;
    h.blade = norm < 0.20 && h.vert && size > 0.05;
    const ex = h.ext;
    { // 기울어진 손(edge)도 손가락을 계속 읽어요 — 예전엔 직전 모양에 얼어붙어 인식이 안 됐어요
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
        let score = rs * 0.55 + cs * 0.45;
        // 화면에서 애매할 때만 '세계 좌표(3D)' 신호로 확정 — 손을 비스듬히 돌려도 개수가 안 흔들려요
        const wsc = h.wconf[i - 1];
        if (wsc !== undefined && score > 0.22 && score < 0.86) score = score * 0.42 + wsc * 0.58;
        h.conf[i] = score;
        ex[i] = ex[i] ? score > 0.48 : score > 0.62;
      }
      // 엄지: 엄지 끝이 검지 MCP에서 멀고, 새끼 MCP와도 멀면 펴짐
      const tr = d3(4, 5) / size, tp = d3(4, 17) / size;
      const ts = clamp((tr - EXT_OFF[0]) / (EXT_ON[0] - EXT_OFF[0]), 0, 1.4) * 0.6 + clamp((tp - 0.7) / 0.5, 0, 1.2) * 0.4;
      h.conf[0] = ts;
      ex[0] = ex[0] ? ts > 0.48 : ts > 0.62;
      h.thumb = ex[0];
      h.fingers = (ex[1] ? 1 : 0) + (ex[2] ? 1 : 0) + (ex[3] ? 1 : 0) + (ex[4] ? 1 : 0);
      // 👌 엄지끝 ↔ 검지끝 거리(손 크기 대비) — 맞대고 있으면 아주 가까워요
      h.pinch = d3(4, 8) / size;
      // ✌️ 검지·중지가 벌어졌는지(각도) — 붙어 있으면 '2'로 읽어요
      const ia = Math.atan2(p[8].y - p[5].y, p[8].x - p[5].x);
      const ma = Math.atan2(p[12].y - p[9].y, p[12].x - p[9].x);
      let sp = Math.abs(ia - ma);
      if (sp > Math.PI) sp = Math.PI * 2 - sp;
      h.spread = sp;
    }

    const px = (p[0].x + p[5].x + p[9].x + p[13].x + p[17].x) / 5;
    const py = (p[0].y + p[5].y + p[9].y + p[13].y + p[17].y) / 5;
    const vdt = Math.max(0.008, dt);
    h.vx = clamp((px - h.rx) / vdt, -3, 3); h.vy = clamp((py - h.ry) / vdt, -3, 3);
    h.rx = px; h.ry = py;
    h.sx = px; h.sy = py;
    // 🖐️ 유연한 단계 인식: 속도 EMA + 구역 히스테리시스 + 핀치 그리기 궤적
    const va = clamp(dt * 14, 0.18, 0.65);
    h.svx = lerp(h.svx || 0, h.vx, va); h.svy = lerp(h.svy || 0, h.vy, va);
    h.speed = Math.hypot(h.svx, h.svy);
    h.throwPow = clamp((h.speed - 0.55) / 1.9, 0, 1);   // 빠르게 던질수록 발동이 세져요
    const zMargin = 0.045;
    if (h.zone !== 'head' && py < 0.34 - zMargin) h.zone = 'head';
    else if (h.zone === 'head' && py > 0.34 + zMargin) h.zone = py > 0.68 ? 'low' : 'chest';
    else if (h.zone !== 'low' && py > 0.68 + zMargin) h.zone = 'low';
    else if (h.zone === 'low' && py < 0.68 - zMargin) h.zone = py < 0.34 ? 'head' : 'chest';
    if (h.pinch !== undefined) {
      const wasPinch = h.pinchOn;
      h.pinchOn = h.pinchOn ? h.pinch < 0.52 : h.pinch < 0.38;   // 히스테리시스: 붙였다 떼는 경계에서 안 떨려요
      if (h.pinchOn && !wasPinch) { h.pinchAt = t; h.drawLen = 0; h.lastPinchX = p[8].x; h.lastPinchY = p[8].y; }
      else if (h.pinchOn) { h.drawLen += Math.hypot(p[8].x - h.lastPinchX, p[8].y - h.lastPinchY); h.lastPinchX = p[8].x; h.lastPinchY = p[8].y; }
    }
    h.phase = h.charging || h.basic ? 'charge' : h.loaded >= 0 ? 'aim' : h.shape !== 'none' && h.shape !== 'other' ? 'ready' : 'idle';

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
    // 📏 손날 — 손바닥을 옆으로 세워 | 자로 보이면 하강 (다 핀 손을 세운 모습)
    if (h.blade && f >= 3) return 'blade';
    // 🤟 사랑 표시: 엄지·검지·새끼는 펴고 중지·약지는 접어요 → 💨 대시(돌진)
    if (f === 2 && h.ext[1] && h.ext[4] && h.thumb && h.conf[1] > 0.62 && h.conf[4] > 0.62 && h.conf[0] > 0.55 && h.conf[2] < 0.45 && h.conf[3] < 0.45) return 'love';   // 🤟 엄격 판정: 중지·약지가 확실히 접혀야 비행 (오인식 방지)
    // 👌 (엄지+검지 맞대기): 나머지 세 손가락이 펴져 있고 엄지끝·검지끝이 붙어 있어요
    if (!h.edge && h.pinch !== undefined && h.pinch < 0.42 && h.ext[2] && h.ext[3]) return 'ok';
    // 🤙 새끼손가락 — 검지·중지가 접혀 있고 새끼가 펴져 있으면 '새끼'로 봐요.
    //    실제 손에서는 새끼를 펴면 약지가 살짝 따라 들려 개수가 2로 세어지는 일이 잦아요(약 40%).
    //    그래서 '손가락 1개'라는 개수만 보지 않고 모양으로 잡아요(🤟 사랑·📏 손날은 위에서 먼저 걸러졌어요).
    if (h.ext[4] && !h.ext[1] && !h.ext[2]) return 'pinky';
    if (f === 0) return 'fist';   // 엄지가 보여도 주먹 차징 우선 (비행은 ✌️ 브이)
    if (f === 4) return h.thumb ? 'palm' : 'four';
    if (f === 1) return h.ext[1] ? 'one' : 'other';
    if (f === 2) {
      if (h.ext[1] && h.ext[4]) return 'other';   // 🤟는 위에서 이미 잡았어요(엄지 없이 검지·새끼만이면 기타)
      // ✌️ 브이 = 하늘날기 (예전 방식 복원). 그래서 손가락 스킬은 1·3·4·5번만 써요
      if (h.ext[1] && h.ext[2]) return 'two';
      return 'other';
    }
    if (f === 3) return h.ext[4] && !h.ext[1] ? 'other' : 'three';
    return 'other';
  }

  /* ── 손 → 기술 ── */
  function loadSlot(h, slot) {
    if (slot < 0 || slot > 4 || slot === 1 || h.loaded === slot) return;   // 2번 자리는 ✌️ 비행 전용
    h.loaded = slot;
    onLoad(slot, h.side);
    onLog(`${HAND_KR[h.side]} 손가락 ${slot + 1}개 장전`);
  }
  function startCharge(h, t) {
    if (h.loaded < 0 || t < h.rearmAt || h.charging) return false;
    h.charging = true; h.chargeAt = t; h.size0 = h.size;
    h.depth = clamp(h.far || 0, -0.7, 1);   // 차징 시작할 때의 손 거리에서 바로 이어져요
    // 🎯 수동 조준의 기준점 — 차징을 시작한 순간의 손 위치. 여기서 손을 옮긴 만큼 예상 위치가 움직여요
    h.aimX0 = h.sx; h.aimY0 = h.sy; h.aimAt = t; h.ax = 0; h.ay = 0;
    onCharge(h.loaded, h.side);
    return true;
  }
  function fire(h) {
    if (!h.charging) return;
    const power = clamp((now() - h.chargeAt) / 1200 + (h.throwPow || 0) * 0.28 + (h.zone === 'head' ? 0.06 : 0), 0.12, 1);
    const slot = h.loaded;
    const depth = h.depth || 0;
    h.charging = false;
    h.rearmAt = now() + 80;
    if (slot >= 0) onCast(slot, power, h.side, depth);
    onLog(`발동 ${Math.round(power * 100)}%`);
  }
  /* ── ⚡ 기본 전격: 🖐️ 다 핀 손바닥 → ✊ 주먹(또는 기술을 장전하지 않은 빈 주먹)으로 차징하고,
        손을 펴면 그만큼 세게 나가요. 기술이 장전돼 있어도 🖐️→✊ 는 기본 전격이에요. ── */
  function startBasic(h, t) {
    if (t < h.rearmAt || h.basic) return false;
    h.basic = { t0: t, palm: prevWasPalm(h, t) };
    h.size0 = h.size;
    h.depth = clamp(h.far || 0, -0.7, 1);
    onBasic(true, h.side);
    return true;
  }
  function prevWasPalm(h, t) { return !!h.palmAt && t - h.palmAt < 900; }
  function fireBasic(h, cancel = false) {
    if (!h.basic) return;
    const held = clamp((now() - h.basic.t0) / 900 + (h.throwPow || 0) * 0.24, 0.12, 1);
    h.basic = null;
    h.rearmAt = now() + 160;
    onBasic(false, h.side);
    if (!cancel) onBasicCast(held, h.side, h.depth || 0);
  }
  function setWard(v, side) {
    if (v === S.wardOn) return;
    S.wardOn = v; S.wardSide = v ? (side || '') : '';
    onWard(v, S.wardSide);
  }

  /* ── 🤙 새끼손가락 = 시선 이동 + 상대 자동 초점(락온) ──
        v9: v8에서 뺐던 손 시선을 새끼손가락에 다시 붙였어요. 손을 옮기면 그만큼 카메라가 돌고,
        같은 자세를 유지하면 앞쪽 상대를 계속 찾아 초점을 잡아요(둘은 서로 방해하지 않아요). */
  function setFocus(onOff, h) {
    onOff = !!onOff;
    if (onOff === S.focus) return;
    S.focus = onOff;
    if (onOff) S.focusSide = h ? h.side : '';
    onFocus(onOff, S.focusSide);
    onLog(onOff ? '🤙 상대를 찾아 초점을 잡아요' : '🤙 초점 풀림');
  }
  function resetLook() {
    // 배틀이 시선을 0으로 되돌릴 때(찾기·초점 풀림) 함께 불러요 — 손 시선도 같이 꺼서
    // 방금 돌린 시선을 뒤늦게 덮어쓰지 않게 해요. 다음 추론에서 새끼손가락이 보이면 그 자리를
    // 새 기준(0°)으로 잡고 다시 시작해요(카메라가 휙 돌지 않아요).
    const was = S.look.on;
    S.look.on = false; S.look.side = '';
    S.look.yaw = 0; S.look.pitch = 0; S.look.baseYaw = 0; S.look.basePitch = 0;
    S.look.fresh = true; S.look.sentY = 9; S.look.sentP = 9;
    if (was) onLook({ source: 'hand', active: false, yaw: 0, pitch: 0 });
  }
  /* ── 🤙 손 시선 — 새끼손가락을 든 순간의 손 위치를 0°로 잡고, 옮긴 만큼만 카메라를 돌려요.
        화면 폭의 1/3쯤 옮기면 좌우 88°, 위아래 85° — 손을 되돌리면 화면도 되돌아와요.
        손을 내리면 그 자리에서 멈춰요(카메라가 되돌아가지 않아요). ── */
  const LOOK_MUL = 3.6;
  function setLook(onOff, h) {
    onOff = !!onOff;
    if (onOff === S.look.on) { if (onOff && h) S.look.side = h.side; return; }
    S.look.on = onOff;
    if (onOff && h) {
      S.look.side = h.side; S.look.refX = h.sx; S.look.refY = h.sy;
      S.look.yaw = 0; S.look.pitch = 0;
      S.look.fresh = true; S.look.sentY = 9; S.look.sentP = 9;
      onLog('🤙 시선 이동 — 손을 좌우·위아래로 옮겨 보세요');
    } else {
      S.look.side = ''; S.look.yaw = 0; S.look.pitch = 0;
      S.look.fresh = true; S.look.sentY = 9; S.look.sentP = 9;
      onLook({ source: 'hand', active: false, yaw: 0, pitch: 0 });
    }
  }
  function lookTick() {
    const h = S.look.side ? S.hands[S.look.side] : null;
    if (!h || !h.present || h.shape !== 'pinky') {
      if (S.look.on) setLook(false);
      return;
    }
    if (!S.look.on) { setLook(true, h); return; }        // resetLook 뒤에도 새끼가 보이면 이 자리에서 다시 시작
    // 손 떨림은 눈에 띄지 않게 가운데 작은 틈(화면 폭 1.2%≒5px)을 두고, 그 밖으로 옮긴 만큼만 돌려요
    const soft = (v) => { const a = Math.abs(v); return a < 0.012 ? 0 : (a - 0.012) * Math.sign(v); };
    const dx = clamp(soft(h.sx - S.look.refX) * LOOK_MUL, -1, 1);
    const dy = clamp(soft(h.sy - S.look.refY) * LOOK_MUL, -1, 1);
    const yaw = -dx * (Math.PI / 2) * 0.98;            // 손을 오른쪽으로 → 오른쪽을 봐요
    const pitch = dy * (Math.PI / 2) * 0.95;           // 손을 위로(dy<0) → 하늘 · 아래로 → 땅
    const fresh = S.look.fresh;
    const moved = Math.abs(yaw - S.look.sentY) > 0.002 || Math.abs(pitch - S.look.sentP) > 0.002;
    if (!fresh && !moved) return;
    S.look.yaw = yaw; S.look.pitch = pitch;
    S.look.sentY = yaw; S.look.sentP = pitch;
    S.look.fresh = false;
    onLook({ source: 'hand', active: true, start: fresh, yaw, pitch });
  }

  /* ✌️ 브이 유지 = 하늘날기, 🤟 = 대시(한 번) */
  function setFly(v, src = '') {
    v = !!v;
    if (v === S.fly && (!v || src === S.flySrc)) return;
    S.fly = v; S.flySrc = v ? src : '';
    onFly(v, S.flySrc);
    if (v) onLog('✌️ 브이 하늘날기 — 유지하면 떠올라요');
  }
  function flyState(t) {
    for (const side of (RIGHT_SKILLS ? ['Right'] : ['Right', 'Left'])) {
      if (S.ntOn && side === 'Left') continue;   // 🙌 왼손은 조이스틱 전담
      if (S.ntOn && S.ntConsumeRight) continue;  // 양손 도형 후보 중엔 오른손 대시도 쉬어요
      const h = S.hands[side];
      if (h.present && h.shape === 'love' && !h.dashFired) { h.dashFired = true; onDash(h.side); onLog('🤟 대시 — 돌진!'); }
      if (h.shape !== 'love') h.dashFired = false;
    }
  }
  function chargeInfo() {
    for (const side of (RIGHT_SKILLS || S.ntOn ? ['Right'] : ['Right', 'Left'])) {
      const h = S.hands[side];
      if (!h.charging) continue;
      // 🎯 손을 차징 시작점에서 옮긴 정도(오른쪽 +, 화면 위 +) — 조준 마커가 이만큼 따라가요
      const ax = clamp(((h.sx || 0.5) - (h.aimX0 ?? 0.5)) * 3.2, -1, 1);
      const ay = clamp(((h.aimY0 ?? 0.5) - (h.sy || 0.5)) * 3.2, -1, 1);
      h.ax = lerp(h.ax || 0, ax, 0.45); h.ay = lerp(h.ay || 0, ay, 0.45);
      // 📏 depth: + = 손을 앞으로 밀어 멀리까지 · − = 뒤로 당겨 가까이
      return { slot: h.loaded, level: clamp((now() - h.chargeAt) / 1200, 0, 1), depth: h.depth || 0, far: h.far || 0, ax: h.ax, ay: h.ay, side };
    }
    return null;
  }
  /* 👌 — 맞대고 있는 동안만 기 모으기 */
  function setGather(v) {
    if (v === S.gather) return;
    S.gather = v;
    onGather(v);
    if (v) onLog('👌 기를 모아요');
  }
  function onShape(h, shape, t) {
    const prev = h.shape;
    h.shape = shape;
    h.shapeAt = t;
    if (shape === 'palm' && prev !== 'palm') { h.palmAt = t; h.dashFired = false; }
    if (shape === 'love' && prev !== 'love') h.loveAt = t;
    flyState(t);
    // 👌 그립 유지 → 기 모으기
    if (shape === 'ok') { if (h.charging) fire(h); fireBasic(h); setGather(true); return; }
    if (prev === 'ok') setGather(false);
    // ✌️ 브이 — 유지하는 동안 하늘날기, 풀면 체공 뒤 내려와요 (한 손만 보이면 어느 손이든)
    if (shape === 'two') {
      if (h.charging) fire(h); fireBasic(h);
      if (!RIGHT_SKILLS || h.side === 'Right' || !S.hands.Right.present) setFly(true, 'two');
      return;
    }
    if (prev === 'two' || prev === 'thumbup') setFly(false);
    // 🤟 대시 — flyState에서 한 번 돌진해요
    if (shape === 'love') { if (h.charging) fire(h); fireBasic(h); return; }
    // 🤙 새끼손가락 — 손을 옮겨 시선을 돌리고, 같은 자세면 상대를 찾아 초점(락온)을 잡아요
    if (shape === 'pinky') { if (h.charging) fire(h); fireBasic(h); setLook(true, h); setFocus(true, h); lookTick(); return; }
    if (prev === 'pinky') { setFocus(false, h); setLook(false); }
    // ✊ 주먹: 1·3·4·5번 중 장전된 기술이 있으면 무조건 그 기술 차징(5개 폈다 쥐어도 기본공격으로 새지 않아요)
    if (shape === 'fist') {
      if (h.loaded >= 0) { startCharge(h, t); return; }
      startBasic(h, t);
      return;
    }
    if (prev === 'fist') { fireBasic(h); if (h.charging) fire(h); }
    if (shape === 'one' || shape === 'three' || shape === 'four') {   // two(✌️)는 비행이라 장전 없음
      if (h.charging) fire(h);
      loadSlot(h, h.fingers - 1);
      return;
    }
    if (shape === 'palm') {
      if (h.charging) fire(h);
      loadSlot(h, 4);   // 🖐️ 손가락 5개 = 지정 스킬 5번 자리 장전(손등이어도 하강으로 새지 않아요)
      return;
    }
    // 📏 손날(|) — 손등을 안 보여도 하강
    if (shape === 'blade') {
      if (h.charging) fire(h); fireBasic(h);
      onLand(h.side);
      return;
    }
    if (h.charging && (shape === 'other' || shape === 'none')) fire(h);
  }

  /* ── 추론 결과 ── */
  function onHands(list) {
    if (S.disposed || !S.on) return;
    const t = now();
    const valid = list.filter((it) => it && it.lm && it.lm.length === 21 && (it.side === 'Left' || it.side === 'Right'));
    // 🖐️ 좌우 분리: handedness 신뢰도+연속성으로 정체성 유지(교차해도 안 뒤집힘, 같은 라벨 2개도 분리)
    const assigned = assignHandSides(valid, S.track, t);
    const best = { Right: assigned.Right, Left: assigned.Left };
    S.crossed = !!assigned.crossed;
    for (const side of ['Right', 'Left']) if (best[side]) S.track[side] = { x: best[side].cx, y: best[side].cy, at: t };
    S.handed = valid.length;
    const raws = {};
    for (const side of ['Right', 'Left']) {
      const h = S.hands[side];
      const got = best[side];
      if (!got) {
        h.present = false;
        if (h.charging && t - h.seenAt > 260) fire(h);
        if (h.basic && t - h.seenAt > 260) fireBasic(h);
        if (h.shape === 'ok' && t - h.seenAt > 220) setGather(false);
        if (h.shape !== 'none' && t - h.seenAt > 300) {
          if (h.shape === 'two' || h.shape === 'thumbup') setFly(false);
          if (h.shape === 'pinky') setFocus(false, h);
          h.shape = 'none'; h.raw = 'none'; h.rawN = 0; h.warm = false; h.loaded = -1; h.blade = false;
          flyState(t);
        }
        continue;
      }
      h.w = got.wlm && got.wlm.length === 63 ? got.wlm : null;   // 세계 좌표(3D) — 손가락 펴짐 확정용
      readHand(h, got.lm, t);
      h.present = true; h.seenAt = t; h.score = got.score; h.sideConf = got.sideConf; h.uncertain = !!got.uncertain;
      // 손날은 회전해서 '옆면'이 보일 때만 — 그 외 비스듬한 손은 직전 모양을 그대로 지켜요
      raws[side] = (h.edge && !h.blade) ? h.raw : shapeOf(h);
    }
    // 🙌 노터치(연습장 전용): 양손 도형·왼손 조이스틱을 먼저 판정해 충돌하는 기존 동작을 쉬게 해요
    S.ntOn = !!(opts.noTouch && opts.noTouch.enabled && opts.noTouch.enabled());
    if (S.ntOn) {
      const snap = (side) => { const h = S.hands[side]; return { side, present: h.present, score: h.score, sideConf: h.sideConf, uncertain: !!h.uncertain, shape: raws[side] || h.shape, fingers: h.fingers, ext: h.ext, pinch: h.pinch, pinchOn: h.pinchOn, face: h.face, sx: h.sx, sy: h.sy, svx: h.svx, svy: h.svy, speed: h.speed, size: h.size, p: h.p }; };
      try { const r = opts.noTouch.update({ Left: snap('Left'), Right: snap('Right') }, t); S.ntConsumeRight = !!(r && r.consumeRight); }
      catch (e) { S.ntConsumeRight = false; }
    } else S.ntConsumeRight = false;
    for (const side of ['Right', 'Left']) {
      const h = S.hands[side];
      if (!best[side]) continue;
      const raw = raws[side];
      // 한 프레임만 튀는 오인식을 줄여요: 같은 모양이 연속으로 확인돼야 바뀝니다(다수결·확인)
      if (raw !== h.raw) { h.raw = raw; h.rawAt = t; h.rawN = 0; }
      else {
        h.rawN = (h.rawN || 0) + 1;
        const soloLeft = side === 'Left' && !best.Right;   // 한 손만 보이면 그 손이 기술 손 (좌우 판정이 뒤집혀도 동작)
        if (raw !== h.shape && !(RIGHT_SKILLS && side === 'Left' && !soloLeft) && !(S.ntOn && ((side === 'Left' && !soloLeft) || S.ntConsumeRight))) {
          const dwell = raw === 'love' ? 90 : raw === 'fist' ? 45 : raw === 'pinky' ? 70 : raw === 'two' ? 70 : raw === 'ok' ? 120 : raw === 'blade' ? 140 : 60;
          const need = raw === 'blade' || raw === 'ok' || raw === 'love' ? 2 : 1;
          // 좌우 판정이 애매(uncertain)해도 같은 모양이 오래 이어지면 받아요 — 예전엔 영영 막혀 손이 안 됐어요
          const sureEnough = !h.uncertain || (h.rawN >= 3 && t - h.rawAt > dwell * 2.2);
          if (sureEnough && h.rawN >= need && t - h.rawAt > dwell) onShape(h, raw, t);
        }
      }
    }
    // 🖐️ 수인·자유 손: 오른손만, 양손 도형 후보 중엔 쉬어요(충돌 방지)
    { const r = S.hands.Right;
      if (!SEAL_ON || S.ntConsumeRight) seal.update({ present: false }, t);
      else seal.update({ present: r.present, uncertain: !!r.uncertain, shape: raws.Right || r.shape, fingers: r.fingers, ext: r.ext, pinch: r.pinch, pinchOn: r.pinchOn, sx: r.sx, sy: r.sy, svx: r.svx, svy: r.svy, speed: r.speed, size: r.size, depth: r.depth }, t); }
    flyState(t);
    lookTick();                 // 🤙 새끼손가락을 든 채 손을 옮기면 시선이 따라 돌아요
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
      // 권한이 이미 '차단'이어도 getUserMedia를 꼭 불러요 — 그래야 브라우저 사이트 설정에 카메라 항목이 생겨요
      try {
        const st = await navigator.permissions?.query({ name: 'camera' });
        S.perm = st && st.state;
      } catch (e) { /* 사파리 등 일부 브라우저는 조회 불가 — 그냥 요청 */ }
      const ask = navigator.mediaDevices.getUserMedia({
        // 📷 v8: 더 넓은 화각 — 해상도를 올리면 같은 렌즈라도 보이는 범위가 넓고 손이 더 크게 찍혀 인식이 정확해져요
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, aspectRatio: { ideal: 16 / 9 }, frameRate: { ideal: 30, max: 30 } },
        audio: false,
      }).catch(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 540 } }, audio: false }))
        .catch(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false }));
      let timer = 0;
      const lim = new Promise((_, rej) => { timer = setTimeout(() => rej(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), 20000); });
      try { S.stream = await Promise.race([ask, lim]); } finally { clearTimeout(timer); }
      if (S.disposed) { try { S.stream.getTracks().forEach((t) => t.stop()); } catch (e) { } return false; }
      const v = S.video;
      if (v) {
        v.srcObject = S.stream; try { await v.play(); } catch (e) { }
        try { const st = S.stream.getVideoTracks()[0].getSettings(); S.camW = st.width || 0; S.camH = st.height || 0; } catch (e) { }
      }
      S.cam = true; S.on = true; S.workerBad = false;
      await startTracking();
      if (!S.workerReady && !S.mainDetector) {
        camFail('model', '손 모델을 못 받아서 껐어요 · 인터넷을 확인하고 다시 켜 주세요');
        stop();
        return false;
      }
      onLog('손가락 1·3·4·5 장전 · ✌️ 브이 하늘날기 · ✊ 차징(밀면 멀리·당기면 가까이) 펴면 발동 · 🤟 대시');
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
        const w = new Worker(new URL('handworker.js?v=2026.12.19.88', import.meta.url), { type: 'module' });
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
          runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.45,
        };
        S.mainDetector = await mp.HandLandmarker.createFromOptions(files, opt);
        return;
      } catch (e) { S.lastErr = String((e && e.message) || e).slice(0, 160); }
    }
    onLog('손 모델을 못 받았어요 · 인터넷을 확인하고 다시 켜 주세요');
  }

  let lastInfer = 0;
  /* ── 🔦 저조도 보정: 어두우면 프레임을 밝게 그려서 손 인식을 살려요(밝기는 0.7초마다 재요) ── */
  let lumCv = null, lumCtx = null, lumAt = 0, lowHintAt = 0, boostCv = null, boostCtx = null;
  function sampleLuma(v, t) {
    if (t - lumAt < 700) return;
    lumAt = t;
    try {
      if (!lumCv) { lumCv = document.createElement('canvas'); lumCv.width = 32; lumCv.height = 24; lumCtx = lumCv.getContext('2d', { willReadFrequently: true }); }
      lumCtx.drawImage(v, 0, 0, 32, 24);
      const d = lumCtx.getImageData(0, 0, 32, 24).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      const l = s / (d.length / 4) / 255;                 // 0 = 캄캄 · 1 = 아주 밝음
      S.lowLight = clamp((0.42 - l) / 0.42, 0, 1);        // 0.42보다 어두우면 보정 시작
      if (S.lowLight > 0.5 && t - lowHintAt > 20000) {
        lowHintAt = t;
        onLog('🔦 어두워요 — 화면 밝기를 올리거나 빛을 비추면 손이 더 잘 잡혀요');
      }
    } catch (e) { }
  }
  /* 📷 v8: 추론에 넣을 그림 — 가로세로 비율을 지켜서 줄여요(찌그러뜨리면 손가락 모양이 틀어져요) */
  function frameSize(v, long) {
    const vw = v.videoWidth || 4, vh = v.videoHeight || 3;
    const w = long, h = Math.max(96, Math.round(long * vh / vw));
    return [w, h];
  }
  function grab(v, long) {
    const [w, h] = frameSize(v, long);
    if (S.lowLight > 0.1) {
      try {
        if (!boostCv) { boostCv = document.createElement('canvas'); boostCtx = boostCv.getContext('2d'); }
        if (boostCv.width !== w || boostCv.height !== h) { boostCv.width = w; boostCv.height = h; }
        boostCtx.filter = `brightness(${(1 + S.lowLight * 1.0).toFixed(2)}) contrast(${(1 + S.lowLight * 0.45).toFixed(2)})`;
        boostCtx.drawImage(v, 0, 0, w, h);
        return createImageBitmap(boostCv, { resizeWidth: w, resizeHeight: h });
      } catch (e) { }
    }
    return createImageBitmap(v, { resizeWidth: w, resizeHeight: h, resizeQuality: 'low' });
  }
  function inferTick() {
    if (!S.cam || S.disposed || !S.on) return;
    faceTick();
    const v = S.video;
    const t = now();
    // 워커 답이 너무 늦으면(1.5초) 막힌 것으로 보고 다시 보내요
    if (S.inferBusy && t - S.busySince > 1500) S.inferBusy = false;
    if (t - lastInfer < S.inferEvery) return;
    if (!v || v.readyState < 2 || !v.videoWidth) return;
    sampleLuma(v, t);
    // 화면이 무거우면(게임 프레임이 느리면) 손 추론을 늦춰 게임을 먼저 살려요
    const frameMs = (opts.frameMs && opts.frameMs()) || 16;
    const base = MOBILE ? 50 : 33;
    S.inferEvery = clamp(base + Math.max(0, frameMs - 22) * 2.2, base, 140);
    /* 프레임이 밀리면 렌더링을 먼저 살리고 추론 입력 해상도부터 자동 하향(320→256→192) */
    S.inferSize = frameMs > 42 ? 192 : frameMs > 28 ? 256 : 320;
    lastInfer = t;
    if (S.workerReady) {
      if (S.inferBusy) return;
      S.inferBusy = true; S.busySince = t;
      grab(v, S.inferSize || 320)   // 추론 입력 축소(320px급) — 쾌적 우선, 손가락 판정은 세계좌표 신호가 보완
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
        const src = (S.lowLight > 0.1 && boostCv) ? boostCv : v;
        const r = S.mainDetector.detectForVideo(src, now());
        S.detectMs = Math.round(now() - t0);
        S.inferEvery = clamp(S.detectMs * 3, 70, 240);
        const lms = r?.landmarks || [];
        const hd = r?.handednesses || r?.handedness || [];
        const wl = r?.worldLandmarks || [];
        const hands = [];
        for (let i = 0; i < lms.length; i++) {
          const c = hd[i]?.[0];
          const raw = String(c?.categoryName || '').toLowerCase();
          const side = raw.startsWith('l') ? 'Right' : raw.startsWith('r') ? 'Left' : '';
          const w = wl[i];
          hands.push({
            side, score: c?.score || 0, lm: lms[i].map((q) => ({ x: q.x, y: q.y, z: q.z })),
            wlm: w && w.length === 21 ? w.flatMap((q) => [Math.round(q.x * 1e4) / 1e4, Math.round(q.y * 1e4) / 1e4, Math.round(q.z * 1e4) / 1e4]) : null,
          });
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
    for (const side of ['Right', 'Left']) { const h = S.hands[side]; h.warm = false; h.shape = 'none'; h.raw = 'none'; h.rawN = 0; h.charging = false; h.loaded = -1; h.present = false; h.basic = null; h.w = null; }
    setGather(false);
    try { opts.noTouch && opts.noTouch.reset && opts.noTouch.reset(); } catch (e) { }
    try { seal.reset(); } catch (e) { }
    S.ntOn = false; S.ntConsumeRight = false;
    setFocus(false, null);
    S.look.on = false; S.look.side = ''; S.look.yaw = 0; S.look.pitch = 0; S.look.fresh = true;
    setWard(false);
    if (S.fly) { S.fly = false; S.flySrc = ''; onFly(false, ''); }
    paint();
  }

  async function toggle() { if (S.on) { stop(); onLog('손 조작 꺼짐'); return false; } return await enable(); }

  /* ── 손 뼈대 미리보기: 카메라 작은 창 위에 21점을 그려서, 손이 잘 잡히는지 바로 보여요 ──
        v8: 미리보기는 잘리지 않게(object-fit: contain) 그리므로, 영상이 실제로 보이는 사각형을
        계산해서 그 안에 점을 찍어요(위아래 여백이 생겨도 손이 영상과 딱 맞게 겹쳐요) */
  let ov = null, ovCtx = null;
  const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
  function overlay(c) { ov = c; ovCtx = c ? c.getContext('2d') : null; }
  function drawHands() {
    if (!ovCtx) return;
    const W = ov.width, H = ov.height;
    ovCtx.clearRect(0, 0, W, H);
    // 영상이 창 안에서 차지하는 사각형(contain) — 영상 비율이 창과 다르면 여백이 생겨요
    const vw = (S.video && S.video.videoWidth) || S.camW || 16, vh = (S.video && S.video.videoHeight) || S.camH || 9;
    const sc = Math.min(W / vw, H / vh);
    const dw = vw * sc, dh = vh * sc, ox = (W - dw) / 2, oy = (H - dh) / 2;
    for (const side of ['Right', 'Left']) {
      const h = S.hands[side];
      if (!h.present || !h.warm) continue;
      const col = side === 'Right' ? '#7fe0ff' : '#ffd27a';
      const X = (q) => ox + q.x * dw, Y = (q) => oy + q.y * dh;
      ovCtx.strokeStyle = col; ovCtx.lineWidth = 3; ovCtx.lineCap = 'round';
      ovCtx.beginPath();
      for (const [a, b] of BONES) { ovCtx.moveTo(X(h.p[a]), Y(h.p[a])); ovCtx.lineTo(X(h.p[b]), Y(h.p[b])); }
      ovCtx.stroke();
      ovCtx.fillStyle = '#fff';
      for (const i of [4, 8, 12, 16, 20]) { ovCtx.beginPath(); ovCtx.arc(X(h.p[i]), Y(h.p[i]), 4, 0, Math.PI * 2); ovCtx.fill(); }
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
      if (h.shape === 'pinky') return S.focus ? '🤙 시선·초점' : '🤙 시선';
      if (h.shape === 'thumbup') return '✊ 차징';
      if (h.shape === 'love') return '🤟 대시';
      if (h.shape === 'blade') return '📏 손날 하강';
      if (h.shape === 'ok') return '👌 기 모으기';
      if (h.shape === 'fist') return h.basic ? '✊ 전격' : h.charging ? '✊ 차징' : '✊';
      if (h.shape === 'palm') return '🖐️ 5번 장전';
      if (h.shape === 'two') return '✌️ 브이 하늘날기';
      if (h.fingers >= 1 && h.fingers <= 4) return `손가락 ${h.fingers}개${h.loaded >= 0 ? ' ●' : ''}`;
      return '…';
    };
    // 손 조작이 꺼져 있으면 카드에 '제스처 도움말'을 보여 줘요
    if (!S.on) {
      card.classList.add('wide');
      card.innerHTML = '<b>✋ 손 조작 꺼짐</b><span>버튼으로도 다 돼요 · 손 기술은 🖐️ 가이드에 있어요</span>';
      card.classList.remove('on');
      return;
    }
    card.classList.remove('wide');
    const bar = (h) => h.present ? h.conf.slice(1).map((c) => (c > 0.62 ? '▮' : c > 0.48 ? '▯' : '·')).join('') : '';
    const seenN = (r.present ? 1 : 0) + (l.present ? 1 : 0);
    S.recog = seenN === 2 ? 'both' : seenN === 1 ? 'one' : 'lost';
    const recogTxt = seenN === 2 ? '🟢 양손 인식 중' : seenN === 1 ? '🟡 한 손만 보여요' : '🔴 손을 놓쳤어요 · 버튼·음성으로도 돼요';
    card.innerHTML = `<b>✋ 손 조작 ${S.workerReady ? '' : '(본체)'} · ${recogTxt}</b><span>오른손·기술 <em>${r.uncertain ? '판정 애매' : name(r)}</em> <small>${bar(r)}</small></span><span>왼손·이동 <em>${l.uncertain ? '판정 애매' : name(l)}</em> <small>${bar(l)}</small></span>${S.face.on ? `<span>👁️ 얼굴 <em>${S.face.ready ? Math.round(S.face.yaw * 57) + '°' : '준비 중'}</em></span>` : ''}`;
    card.classList.toggle('on', S.on);
    const wrap = document.getElementById('mb-video-wrap');
    if (wrap) wrap.classList.toggle('low', S.on && S.lowLight > 0.35);
  }
  function state() {
    const r = S.hands.Right, l = S.hands.Left;
    const hs = (h) => ({ present: h.present, score: +(h.score||0).toFixed(2), sideConf: +(h.sideConf||0).toFixed(2), uncertain: !!h.uncertain, fingers: h.fingers, shape: h.shape, loaded: h.loaded, charging: h.charging, basic: !!h.basic, face: h.face, reach: +(h.reach || 0).toFixed(2), depth: +(h.depth || 0).toFixed(2), far: +(h.far || 0).toFixed(2), size: +(h.size || 0).toFixed(3), sizeRef: +(h.sizeRef || 0).toFixed(3), blade: !!h.blade, zone: h.zone, phase: h.phase, speed: +(h.speed||0).toFixed(2), throwPow: +(h.throwPow||0).toFixed(2), pinchOn: !!h.pinchOn, sx: +(h.sx ?? 0.5).toFixed(3), sy: +(h.sy ?? 0.5).toFixed(3), svx: +(h.svx || 0).toFixed(2), svy: +(h.svy || 0).toFixed(2), drawLen: +(h.drawLen||0).toFixed(2), conf: h.conf.map((c) => Math.round(c * 100) / 100) });
    return {
      on: S.on, cam: S.cam, ward: S.wardOn, handed: S.handed, ms: S.detectMs, every: S.inferEvery, err: S.lastErr || '', frames: S.frames || 0,
      mode: S.workerReady ? 'worker' : (S.mainDetector ? 'main' : 'none'), recog: S.recog, inferSize: S.inferSize,
      fly: S.fly, flySrc: S.flySrc, crossed: !!S.crossed, ntOn: !!S.ntOn, focus: S.focus, gather: S.gather, standalone: STANDALONE, lowLight: +(S.lowLight || 0).toFixed(2),
      camSize: [S.camW, S.camH],
      look: { on: S.look.on, side: S.look.side || '', yaw: +S.look.yaw.toFixed(3), pitch: +S.look.pitch.toFixed(3) },
      face: { on: S.face.on, ready: S.face.ready, yaw: +S.face.yaw.toFixed(3), pitch: +S.face.pitch.toFixed(3) },
      right: hs(r), left: hs(l), seal: seal.state(), notouch: (opts.noTouch && opts.noTouch.state) ? opts.noTouch.state() : null,
    };
  }

  /* ── 카메라 없이도 손 조작 경로를 그대로 시험하는 문 (테스트·데모용) ── */
  function simulate(kind, value) {
    const h = S.hands.Right;
    const t = now();
    h.present = true; h.seenAt = t;
    h.pinch = 0.9;   // 기본은 '안 맞댐' — ok 시험에서만 덮어써요
    if (kind === 'fingers') {
      const n = clamp(value | 0, 0, 4);
      h.fingers = n; h.thumb = (value | 0) >= 5;
      h.ext = [(value | 0) >= 5, n >= 1, n >= 2, n >= 3, n >= 4];
      h.blade = false;
      onShape(h, shapeOf(h), t);
    } else if (kind === 'depth') {
      // value: -1(뒤로 당김 = 가까이)..1(앞으로 밀기 = 멀리) — 차징 중 손 앞뒤 거리 흉내
      h.depth = clamp(value || 0, -1, 1); h.far = h.depth;
    } else if (kind === 'fist') {
      h.fingers = 0; h.thumb = false; h.ext = [false, false, false, false, false];
      onShape(h, 'fist', t);
    } else if (kind === 'love') {
      // 🤟 엄지·검지·새끼만 펴고 중지·약지는 접기 → 대시
      h.fingers = 2; h.thumb = true; h.ext = [true, true, false, false, true]; h.spread = 0.5;
      onShape(h, value === false ? 'other' : 'love', t);
    } else if (kind === 'land') {
      // 🤚 다 편 손의 손등이 카메라를 향함 → 하강(착륙)
      h.fingers = 4; h.thumb = true; h.face = -1; h.ext = [true, true, true, true, true];
      onShape(h, value === false ? 'other' : 'palm', t);
    } else if (kind === 'zap' || kind === 'thumbfly' || kind === 'vfly') {
      // ✌️ 브이 → 하늘날기(유지)
      h.fingers = 2; h.thumb = false; h.ext = [false, true, true, false, false];
      onShape(h, value === false ? 'other' : 'two', t);
    } else if (kind === 'aim') {
      // 🎯 차징 중 손을 옮긴 정도 (x: 좌우 -1..1, y: 화면 위 +1)
      if (h.charging) { h.sx = 0.5 + ((value && value.x) || 0) / 3.2; h.sy = 0.5 - ((value && value.y) || 0) / 3.2; }
    } else if (kind === 'palm') {
      h.fingers = 4; h.thumb = true; h.face = value === 'back' ? -1 : 1;
      h.ext = [true, true, true, true, true]; h.blade = false;
      if (value === 'back') { h.raw = 'palm'; onShape(h, 'palm', t); }
      else {
        // 🖐️ 손가락 5개 → 5번 장전
        h.raw = 'palm';
        onShape(h, 'palm', t);
        h.palmAt = t - 400;
        flyState(t);
      }
    } else if (kind === 'blade') {
      // 📏 손날을 세워 | 자로 보이게 → 하강
      h.fingers = 4; h.thumb = true; h.ext = [true, true, true, true, true];
      h.blade = true; h.face = 1;
      onShape(h, value === false ? 'other' : 'blade', t);
    } else if (kind === 'pinky') {
      // 🤙 새끼손가락 → 시선 이동 + 상대 자동 초점 (약지가 살짝 따라 들려도 새끼로 읽는지도 확인)
      h.fingers = value === 'ring' ? 2 : 1;
      h.thumb = false; h.ext = [false, false, false, value === 'ring', true]; h.blade = false;
      h.pinch = 0.9;
      if (h.shape !== 'pinky') onShape(h, shapeOf(h), t);   // 인식 규칙(shapeOf)까지 그대로 지나가요
    } else if (kind === 'move') {
      // 🤙 새끼손가락을 든 채 손을 옮긴 정도 (x: 오른쪽 +, y: 위 +) — 시선 시험용
      const mx = clamp((value && value.x) || 0, -1, 1), my = clamp((value && value.y) || 0, -1, 1);
      h.sx = clamp(0.5 + mx * 0.28, 0.02, 0.98);      // 화면 폭 28% = 90°(LOOK_MUL 3.6과 같음)
      h.sy = clamp(0.5 - my * 0.28, 0.02, 0.98);
      lookTick();
    } else if (kind === 'peace') {
      // ✌️ 브이 = 하늘날기
      h.fingers = 2; h.thumb = false; h.ext = [false, true, true, false, false]; h.spread = 0.55;
      onShape(h, value === false ? 'other' : 'two', t);
    } else if (kind === 'ok') {
      h.fingers = 3; h.thumb = false; h.ext = [false, false, true, true, true]; h.pinch = value === false ? 0.9 : 0.2;
      onShape(h, value === false ? 'other' : 'ok', t);
    } else if (kind === 'basic') {
      // 기본 전격 차징 → 발동 (value = 유지 시간(ms))
      h.fingers = 0; h.thumb = false; h.ext = [false, false, false, false, false];
      onShape(h, 'fist', t);
      if (value) { h.basic = { t0: now() - value, palm: true }; }
    } else if (kind === 'palmfist') {
      // 🖐️ 다 폈다가 → ✊ 쥐기 (value = 쥐고 있는 시간 ms, 0이면 펴서 발동)
      h.fingers = 4; h.thumb = true; h.ext = [true, true, true, true, true]; h.face = 1;
      onShape(h, 'palm', t);
      if (value === undefined) return;
      h.fingers = 0; h.thumb = false; h.ext = [false, false, false, false, false];
      if (value > 0) { onShape(h, 'fist', t); h.basic = { t0: now() - value, palm: true }; }
      else { onShape(h, 'fist', t); onShape(h, 'other', t); }
    } else if (kind === 'thumbup') {
      // 엄지가 보여도 주먹 차징으로 읽어요
      h.fingers = 0; h.thumb = true; h.ext = [true, false, false, false, false];
      onShape(h, 'fist', t);
      if (value === false) onShape(h, 'other', t);
    } else if (kind === 'release') {
      if (h.shape === 'two' || h.shape === 'thumbup') onShape(h, 'other', t);
      if (h.charging) fire(h);
      if (h.basic) { onShape(h, 'other', t); }
      if (h.shape === 'pinky') onShape(h, 'other', t);
    } else if (kind === 'ward') {
      setWard(!!value, 'Right');
    } else if (kind === 'face') {
      // value: {yaw, pitch} 신호 — 실제 얼굴 메시지와 같은 경로
      S.face.on = true; S.face.ready = true;
      if (!S.face.neutral) for (let i = 0; i < 8; i++) onFace({ seen: true, yaw: 0, yaw2: 0, pitch: 0, pitch2: 0 });
      for (let i = 0; i < 6; i++) onFace({ seen: true, yaw: value?.yaw || 0, yaw2: value?.yaw || 0, pitch: value?.pitch || 0, pitch2: value?.pitch || 0 });
    }
    else if (kind === 'seal') {
      // 🖐️ 수인 시험: value={pose:'sword'|'fist'|'palm'|'pinch', action:'hold'|'push'|'swipe'|'pull'|'voice'|'open'}
      const v = value || {}; const pose = v.pose || 'sword';
      const snap = (o = {}) => ({ present: true, shape: 'other', fingers: 2, ext: [false, true, true, false, false], pinch: 0.9, pinchOn: false, sx: 0.66, sy: 0.42, svx: 0, svy: 0, speed: 0, size: 0.2, depth: 0, ...o });
      const poses = {
        sword: snap({ shape: 'two' }),
        fist: snap({ shape: 'fist', fingers: 0, ext: [false, false, false, false, false] }),
        palm: snap({ shape: 'palm', fingers: 4, ext: [true, true, true, true, true] }),
        pinch: snap({ shape: 'one', fingers: 1, ext: [true, true, false, false, false], pinch: 0.2, pinchOn: true }),
      };
      const base = poses[pose] || poses.sword;
      let tt = Math.max(t, (S.sealSimT || 0) + 800);
      for (let i = 0; i <= 300; i += 50) seal.update(base, tt + i);
      tt += 350;
      if (v.action === 'push') seal.update({ ...base, size: 0.26, depth: 0.4 }, tt);
      else if (v.action === 'swipe') seal.update({ ...base, svx: (v.dir || 1) * 2.1, svy: 0.15, speed: 2.1 }, tt);
      else if (v.action === 'pull') { for (let i = 0; i <= 300; i += 50) seal.update({ ...base, size: 0.16, depth: -0.35 }, tt + i); tt += 350; }
      else if (v.action === 'voice') seal.confirmVoice(base && { sword: 'bigslash', fist: 'fire', palm: 'barrier', pinch: 'sinkhole' }[pose]);
      else if (v.action === 'open') seal.update(poses.palm, tt + 150);
      S.sealSimT = tt;
      h.present = true; h.shape = base.shape; h.fingers = base.fingers; h.ext = base.ext; h.sx = base.sx; h.sy = base.sy;
      return seal.state();
    }
    paint();
  }

  return {
    S, enable, stop, toggle, attach, state, simulate, setFace, resetLook, lookTick, chargeInfo, overlay,
    sealState: () => seal.state(), followInfo: () => seal.state().follow, confirmSealVoice: (key) => seal.confirmVoice(key),
    get flying() { return !!S.fly; },
    get gather() { return !!S.gather; },
    get focusing() { return !!S.focus; },
    // 공격 거리 공감각 (+ 앞으로 밀어 멀리 · − 뒤로 당겨 가까이)
    reach() { return RIGHT_SKILLS ? (S.hands.Right.present ? S.hands.Right.reach || 0 : 0) : Math.max(S.hands.Right.present ? S.hands.Right.reach || 0 : 0, S.hands.Left.present ? S.hands.Left.reach || 0 : 0); },
    // 기본 전격 차징 상태 (화면 게이지용)
    basicInfo() {
      for (const side of (RIGHT_SKILLS ? ['Right'] : ['Right', 'Left'])) {
        const h = S.hands[side];
        if (h.basic) return { level: clamp((now() - h.basic.t0) / 900, 0, 1), depth: h.depth || 0, far: h.far || 0, side };
      }
      return null;
    },
    recalibFace() { S.face.neutral = null; S.face.calib = null; },
    get on() { return S.on; }, get ward() { return S.wardOn; }, get faceOn() { return S.face.on; },
    video(v) { S.video = v; },
    dispose() { S.disposed = true; stop(); },
  };
}
