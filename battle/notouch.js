/* 🙌 노터치 양손 제스처 (기술연습 전용 테스트) — 소드월드 hands.js의 핵심만 골라 가볍게 재작성.
   가져온 원리(MIT, 우리가 쓴 코드): 손가락 장전→주먹 상태 머신, 손바닥/손등 법선 판정,
   속도 예측 보간(35ms), 워커 프레임 드롭은 gesture.js/handworker.js가 담당.
   통째 반입 없음. 텍스처·모델 0, 판정은 좌표 계산뿐이라 파티클·라이트·드로우콜 증가 없음.
   · 왼손 주먹/핀치 = 가상 조이스틱 기준점, 움직인 방향·거리 = 이동, 손 펴면 정지,
     손 기울기(roll) = 상승/하강, 빠른 휘두름 = 대쉬
   · 양손 삼각형=영역전개 · 원=완전 결계 · X 교차=베기 · 합장=기모으기(유지) · 양손 벌리기=차원 파도
   오인식 방지: 유지 시간 + 히스테리시스(켜짐/꺼짐 경계 분리) + 데드존 + 스무딩 + 쿨다운·재무장. */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export const NOTOUCH_LABEL = {
  triangle: '🔺 삼각형 · 영역전개', circle: '⭕ 원 · 완전 결계', cross: '✖️ X 교차 · 베기',
  clap: '🙏 합장 · 기모으기', spread: '👐 양손 벌리기 · 차원 파도', joystick: '🕹️ 왼손 조이스틱',
};
const HOLD = { triangle: 450, circle: 450, cross: 350, clap: 200, spread: 90 };

export function createNoTouch(opts = {}) {
  const onMove = opts.onMove || (() => {}), onShape = opts.onShape || (() => {});
  const onGather = opts.onGather || (() => {}), onDash = opts.onDash || (() => {}), onLog = opts.onLog || (() => {});
  const S = {
    joy: { active: false, ax: 0, ay: 0, x: 0, z: 0, vert: 0, dashAt: 0 },
    cand: '', candAt: 0, progress: 0, fired: '', firedAt: 0, absentAt: 0, gather: false,
    prevDist: 0, prevDistAt: 0, closeAt: 0, last: null, hands: null, consumeRight: false,
  };
  // 속도 예측 보간: 추론이 20~30fps여도 35ms 앞을 내다봐 손이 덜 늦게 느껴져요
  const pred = (h) => ({ x: clamp(h.sx + (h.svx || 0) * 0.035, 0, 1), y: clamp(h.sy + (h.svy || 0) * 0.035, 0, 1) });
  const tip = (h, i) => (h.p && h.p[i]) ? { x: h.p[i].x, y: h.p[i].y } : pred(h);
  const open = (h) => h.shape === 'palm' || h.shape === 'four' || h.fingers >= 4;

  function setGather(v) { if (v !== S.gather) { S.gather = v; onGather(v); if (v) onLog('🙏 합장 · 기를 모아요'); } }
  function stopJoy() {
    if (!S.joy.active && !S.joy.x && !S.joy.z && !S.joy.vert) return;
    S.joy.active = false; S.joy.x = 0; S.joy.z = 0; S.joy.vert = 0;
    onMove({ x: 0, z: 0, vert: 0, active: false });
  }

  function shapeOf(L, R, t) {
    if (!L.present || !R.present) return '';
    const lp = pred(L), rp = pred(R), d = dist(lp, rp);
    if (d < 0.34) S.closeAt = t;   // 벌리기 판정용: 붙어 있던 시각(합장보다 먼저 기록)
    const thumbD = dist(tip(L, 4), tip(R, 4)), indexD = dist(tip(L, 8), tip(R, 8));
    // 🔺 삼각형: 엄지끝끼리·검지끝끼리 맞닿고 두 손은 떨어져 있어요
    if (thumbD < 0.17 && indexD < 0.17 && d > 0.1 && d < 0.6) return 'triangle';
    // 🙏 합장: 손바닥 중심이 붙고 양손 다 펴져 있어요(손바닥/손등이 서로 마주 보면 더 확실)
    if (d < 0.16 && L.fingers >= 3 && R.fingers >= 3 && (L.face * R.face <= 0 || d < 0.11)) return 'clap';
    // ✖️ X 교차: 왼손이 오른손보다 오른쪽으로 넘어가고 검지가 펴져 있어요
    if (lp.x > rp.x + 0.05 && Math.abs(lp.y - rp.y) < 0.3 && L.ext[1] && R.ext[1]) return 'cross';
    // ⭕ 원: 양손 다 엄지·검지 맞대기(핀치) + 맞댄 점끼리 떨어져 동그라미를 이뤄요
    const pinchPt = (h) => ({ x: (tip(h, 4).x + tip(h, 8).x) / 2, y: (tip(h, 4).y + tip(h, 8).y) / 2 });
    if ((L.pinch ?? 9) < 0.48 && (R.pinch ?? 9) < 0.48 && dist(pinchPt(L), pinchPt(R)) > 0.14 && d < 0.65) return 'circle';
    // 👐 벌리기: 붙어 있다가 빠르게 멀어져요(동작 제스처 — 유지가 아니라 속도로 판정)
    const vel = S.prevDistAt ? (d - S.prevDist) / Math.max(0.016, (t - S.prevDistAt) / 1000) : 0;
    if (open(L) && open(R) && d > 0.46 && (vel > 0.55 || (S.closeAt && t - S.closeAt < 800 && d > 0.58))) return 'spread';
    return '';
  }

  function update(hands, t = performance.now()) {
    const L = hands.Left, R = hands.Right;
    S.hands = hands;
    const cand = shapeOf(L, R, t);
    S.prevDist = (L.present && R.present) ? dist(pred(L), pred(R)) : 0;
    S.prevDistAt = t;
    // 후보 상태 머신: 같은 후보가 유지 시간만큼 이어져야 발동, 사라지면 재무장
    if (cand !== S.cand) { S.cand = cand; S.candAt = t; S.progress = 0; if (!cand) S.absentAt = t; }
    else if (cand) S.progress = clamp((t - S.candAt) / (HOLD[cand] || 400), 0, 1);
    const rearmed = !S.fired || (cand === S.fired ? t - S.firedAt > 1600 : t - S.firedAt > 650);   // 같은 도형 연타 방지, 다른 도형은 빨리 이어져요
    if (cand === 'clap') { if (S.progress >= 1) setGather(true); }
    else setGather(false);
    if (cand && cand !== 'clap' && S.progress >= 1 && rearmed) {
      S.fired = cand; S.firedAt = t; S.last = cand;
      onShape(cand); onLog(NOTOUCH_LABEL[cand]);
      S.candAt = t; S.progress = 0;   // 같은 자세 유지로 연타되지 않게 쿨다운+재무장 필요
    }
    S.consumeRight = !!cand || S.gather || (t - S.firedAt < 500 && !!S.fired);

    // 🕹️ 왼손 조이스틱 — 양손 도형 후보가 없을 때만(도형이 우선)
    const grip = L.present && (L.shape === 'fist' || L.pinchOn || (L.pinch ?? 9) < 0.42);
    if (cand || !L.present || open(L)) stopJoy();
    else if (grip) {
      const p = pred(L);
      if (!S.joy.active) { S.joy.active = true; S.joy.ax = p.x; S.joy.ay = p.y; onLog('🕹️ 왼손 조이스틱 · 손을 움직여 이동, 펴면 정지'); }
      const soft = (v) => { const a = Math.abs(v); return a < 0.035 ? 0 : Math.sign(v) * clamp((a - 0.035) / 0.185, 0, 1); };  // 데드존+풀스틱 0.22
      S.joy.x = lerp(S.joy.x, soft(p.x - S.joy.ax), 0.4);
      S.joy.z = lerp(S.joy.z, soft(p.y - S.joy.ay), 0.4);
      // 기울기(roll): 손목→중지 뿌리 방향이 옆으로 기울면 상승/하강(히스테리시스 경계 0.5/0.34)
      const w = tip(L, 0), m = tip(L, 9);
      const roll = Math.atan2(m.x - w.x, Math.max(0.02, w.y - m.y));
      S.joy.vert = S.joy.vert ? (Math.abs(roll) > 0.34 ? Math.sign(roll) : 0) : (Math.abs(roll) > 0.55 ? Math.sign(roll) : 0);
      onMove({ x: S.joy.x, z: S.joy.z, vert: S.joy.vert, active: true });
      // 빠른 휘두름 = 대쉬(쿨다운 1.2초, 조이스틱 방향으로)
      if ((L.speed || 0) > 1.7 && t - S.joy.dashAt > 1200 && Math.hypot(S.joy.x, S.joy.z) > 0.5) {
        S.joy.dashAt = t; onDash({ x: S.joy.x, z: S.joy.z });
      }
    } else if (S.joy.active && !grip) stopJoy();
    return { consumeRight: S.consumeRight, candidate: S.cand, progress: S.progress };
  }

  /* 카메라 없이 판정 경로를 그대로 시험하는 문(테스트·데모) — 합성 손 좌표로 update를 돌려요 */
  function synth(side, x, y, o = {}) {
    const p = Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
    p[0] = { x, y: y + 0.12, z: 0 }; p[9] = { x: x + (o.roll || 0), y: y - 0.1, z: 0 };
    p[4] = { x: x + (o.thumbDx ?? -0.06), y: y + (o.thumbDy ?? 0.03), z: 0 };
    p[8] = { x: x + (o.indexDx ?? -0.03), y: y - 0.12, z: 0 };
    return { side, present: true, shape: o.shape || 'other', fingers: o.fingers ?? 2, ext: o.ext || [false, true, true, false, false],
      pinch: o.pinch ?? 0.9, pinchOn: !!o.pinchOn, face: o.face ?? 1, sx: x, sy: y, svx: o.svx || 0, svy: o.svy || 0, speed: o.speed || 0, size: 0.2, p };
  }
  const absent = (side) => ({ side, present: false, shape: 'none', fingers: 0, ext: [false, false, false, false, false], pinch: 9, face: 0, sx: 0.5, sy: 0.5, svx: 0, svy: 0, speed: 0, p: [] });
  function simulate(kind, value) {
    let t = Math.max(performance.now(), (S.simT || 0) + 700);
    const run = (L, R, ms = 600) => { for (let i = 0; i <= ms; i += 50) update({ Left: L, Right: R }, t + i); t += ms + 50; };
    if (kind === 'joystick') {
      run(synth('Left', 0.35, 0.55, { shape: 'fist', fingers: 0 }), absent('Right'), 100);
      const v = value || { x: 0.16, y: -0.14 };
      run(synth('Left', 0.35 + v.x, 0.55 + v.y, { shape: 'fist', fingers: 0, roll: v.roll || 0 }), absent('Right'), 300);
    } else if (kind === 'joystick-stop') run(synth('Left', 0.4, 0.5, { shape: 'palm', fingers: 4 }), absent('Right'), 100);
    else if (kind === 'triangle') run(
      synth('Left', 0.38, 0.5, { thumbDx: 0.1, thumbDy: 0.08, indexDx: 0.1 }),
      synth('Right', 0.62, 0.5, { thumbDx: -0.1, thumbDy: 0.08, indexDx: -0.1 }));
    else if (kind === 'circle') run(
      synth('Left', 0.36, 0.5, { pinch: 0.2, thumbDx: 0, thumbDy: -0.06, indexDx: 0 }),
      synth('Right', 0.64, 0.5, { pinch: 0.2, thumbDx: 0, thumbDy: -0.06, indexDx: 0 }));
    else if (kind === 'cross') run(synth('Left', 0.62, 0.5), synth('Right', 0.38, 0.5), 500);
    else if (kind === 'clap') run(
      synth('Left', 0.47, 0.5, { shape: 'palm', fingers: 4, face: 1 }),
      synth('Right', 0.53, 0.5, { shape: 'palm', fingers: 4, face: -1 }), value === false ? 50 : 400);
    else if (kind === 'clap-off') run(absent('Left'), absent('Right'), 100);
    else if (kind === 'spread') {
      run(synth('Left', 0.42, 0.5, { shape: 'palm', fingers: 4 }), synth('Right', 0.58, 0.5, { shape: 'palm', fingers: 4 }), 100);
      run(synth('Left', 0.18, 0.5, { shape: 'palm', fingers: 4 }), synth('Right', 0.82, 0.5, { shape: 'palm', fingers: 4 }), 250);
    }
    S.simT = t; return state();
  }
  function reset() { S.cand = ''; S.progress = 0; S.fired = ''; setGather(false); stopJoy(); S.consumeRight = false; }
  function state() {
    const hp = (h) => h && h.present ? { x: +pred(h).x.toFixed(3), y: +pred(h).y.toFixed(3), shape: h.shape } : null;
    return {
      candidate: S.cand, progress: +S.progress.toFixed(2), label: S.cand ? NOTOUCH_LABEL[S.cand] : '',
      joy: { active: S.joy.active, x: +S.joy.x.toFixed(2), z: +S.joy.z.toFixed(2), vert: S.joy.vert, ax: +S.joy.ax.toFixed(3), ay: +S.joy.ay.toFixed(3) },
      gather: S.gather, last: S.last, consumeRight: S.consumeRight,
      left: S.hands ? hp(S.hands.Left) : null, right: S.hands ? hp(S.hands.Right) : null,
    };
  }
  return { update, simulate, reset, state };
}
