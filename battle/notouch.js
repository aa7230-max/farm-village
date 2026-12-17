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

/** 좌우 손 판정: handedness 신뢰도 + 이전 위치 연속성 + 약한 화면 위치 prior.
    손이 교차해도 연속성이 정체성을 지키고, 한 손만 보일 때 신뢰도 낮으면 uncertain.
    list: [{side:'Left'|'Right', score, lm:[{x,y}...]}] (lm은 카메라 원본, 화면은 거울)
    prev: {Left:{x,y,at}|null, Right:{...}} 화면(거울) 좌표 */
export function assignHandSides(list, prev = {}, t = 0) {
  const cands = (list || []).filter((it) => it && it.lm && it.lm.length === 21 && (it.side === 'Left' || it.side === 'Right'))
    .map((it) => ({ ...it, score: clamp(+it.score || 0, 0, 1), cx: 1 - it.lm[9].x, cy: it.lm[9].y }));
  if (!cands.length) return { Left: null, Right: null, crossed: false };
  const scoreFor = (it, side) => {
    let v = (it.side === side ? it.score : 1 - it.score) * 2.2;
    const pv = prev[side];
    if (pv && t - pv.at < 1400) v -= Math.hypot(it.cx - pv.x, it.cy - pv.y) * 2.4;
    v += (side === 'Right' ? (it.cx - 0.5) : (0.5 - it.cx)) * 0.3;   // 약한 위치 prior(교차 시 뒤집지 않음)
    return v;
  };
  const finish = (assign) => {
    const out = { Left: null, Right: null, crossed: false };
    for (const side of ['Left', 'Right']) {
      const it = assign[side]; if (!it) continue;
      const mine = scoreFor(it, side), other = scoreFor(it, side === 'Left' ? 'Right' : 'Left');
      out[side] = { ...it, side, labelSide: it.side, sideConf: clamp(0.5 + (mine - other) / 4, 0, 1), uncertain: (mine - other) < 0.35 && it.score < 0.72 };
    }
    out.crossed = !!(out.Left && out.Right && out.Left.cx > out.Right.cx + 0.04);
    return out;
  };
  if (cands.length === 1) {
    const it = cands[0];
    const side = scoreFor(it, 'Left') >= scoreFor(it, 'Right') ? 'Left' : 'Right';
    return finish({ [side]: it });
  }
  const [a, b] = cands.slice(0, 2);
  const opt1 = scoreFor(a, 'Left') + scoreFor(b, 'Right');
  const opt2 = scoreFor(a, 'Right') + scoreFor(b, 'Left');
  return finish(opt1 >= opt2 ? { Left: a, Right: b } : { Right: a, Left: b });
}

export function createNoTouch(opts = {}) {
  const onMove = opts.onMove || (() => {}), onShape = opts.onShape || (() => {});
  const onGather = opts.onGather || (() => {}), onDash = opts.onDash || (() => {}), onLog = opts.onLog || (() => {}), onAir = opts.onAir || (() => {});
  const S = {
    joy: { active: false, ax: 0, ay: 0, x: 0, z: 0, vert: 0, dashAt: 0, sector: -1, dir: '', mag: 0, size0: 0, px: 0, py: 0, ldx: 0, ldy: 0 },
    cand: '', candAt: 0, progress: 0, fired: '', firedAt: 0, absentAt: 0, gather: false,
    prevDist: 0, prevDistAt: 0, closeAt: 0, last: null, hands: null, consumeRight: false, lastSeenAt: 0, lost: false, air: { x: .5, y: .5, pinch: false, downAt: 0, drag: false, clicks: 0 },
  };
  // 속도 예측 보간: 추론이 20~30fps여도 35ms 앞을 내다봐 손이 덜 늦게 느껴져요
  const pred = (h) => ({ x: clamp(h.sx + (h.svx || 0) * 0.035, 0, 1), y: clamp(h.sy + (h.svy || 0) * 0.035, 0, 1) });
  const tip = (h, i) => (h.p && h.p[i]) ? { x: h.p[i].x, y: h.p[i].y } : pred(h);
  const open = (h) => h.shape === 'palm' || h.shape === 'four' || h.fingers >= 4;

  function setGather(v) { if (v !== S.gather) { S.gather = v; onGather(v); if (v) onLog('🙏 합장 · 기를 모아요'); } }
  function stopJoy() {
    if (!S.joy.active && !S.joy.x && !S.joy.z && !S.joy.vert) return;
    S.joy.active = false; S.joy.x = 0; S.joy.z = 0; S.joy.vert = 0; S.joy.sector = -1; S.joy.dir = ''; S.joy.mag = 0;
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
    /* 손을 잠깐 놓쳐도 게임이 멈추지 않게: 0.6초는 마지막 이동을 부드럽게 줄이며 유지 */
    if (L.present || R.present) { S.lastSeenAt = t; S.lost = false; }
    else if (S.lastSeenAt && t - S.lastSeenAt < 600) {
      S.lost = true;
      if (S.joy.active) { S.joy.x *= 0.82; S.joy.z *= 0.82; S.joy.mag *= 0.82; onMove({ x: S.joy.x, z: S.joy.z, vert: 0, active: true, dir: S.joy.dir, mag: S.joy.mag, held: true }); }
      return { consumeRight: false, candidate: '', progress: 0, lost: true };
    } else S.lost = !!(S.lastSeenAt);
    /* 👆 에어 터치: 오른손 검지끝 커서 + 핀치 클릭/드래그 (연습장 UI용, 콜백은 받는 쪽에서 제한) */
    if (R.present && !R.uncertain && R.p && R.p[8]) {  // 오른손만 에어터치·기술
      const tipPt = tip(R, 8);
      S.air.x = clamp(tipPt.x, 0, 1); S.air.y = clamp(tipPt.y, 0, 1);
      const pinching = !!R.pinchOn || (R.pinch ?? 9) < 0.34;
      if (pinching && !S.air.pinch) { S.air.pinch = true; S.air.downAt = t; S.air.drag = false; onAir({ kind: 'down', x: S.air.x, y: S.air.y }); }
      else if (pinching && S.air.pinch) { if (t - S.air.downAt > 260) S.air.drag = true; onAir({ kind: 'move', x: S.air.x, y: S.air.y, drag: S.air.drag }); }
      else if (!pinching && S.air.pinch) { S.air.pinch = false; if (!S.air.drag) S.air.clicks++; onAir({ kind: S.air.drag ? 'dragend' : 'click', x: S.air.x, y: S.air.y }); }
    }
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

    // 🕹️ 왼손 조이스틱 — 왼손만 방향키, 판정 애매하면 이동 안 함. 양손 도형 후보가 없을 때만
    const grip = L.present && !L.uncertain && (L.shape === 'fist' || L.pinchOn || (L.pinch ?? 9) < 0.42);
    if (cand || !L.present || open(L)) stopJoy();
    else if (grip) {
      const p = pred(L);
      if (!S.joy.active) { S.joy.active = true; S.joy.ax = p.x; S.joy.ay = p.y; S.joy.size0 = L.size || 0.2; S.joy.px = p.x; S.joy.py = p.y; onLog('🕹️ 왼손 조이스틱 · 8방향 스냅 · 손을 움직여 이동, 펴면 정지'); }
      let dx = p.x - S.joy.ax, dy = p.y - S.joy.ay;
      // 연구 반영 ① 기준점 자동 재중심: 약하게 기울인 채 오래 있으면 기준점이 손쪽으로 스며들어
      // 드리프트를 먹고, 화면 가장자리에서도 풀스틱 거리가 유지돼요(가장자리 보정).
      const rawMag = Math.hypot(dx, dy);
      if (rawMag < 0.09) { S.joy.ax += dx * 0.045; S.joy.ay += dy * 0.045; }
      if (rawMag > 0.26) { const k = (rawMag - 0.26) / rawMag; S.joy.ax += dx * k; S.joy.ay += dy * k; }
      dx = p.x - S.joy.ax; dy = p.y - S.joy.ay;
      // ② 떨림 필터: 프레임 간 0.004 미만 흔들림은 무시(손 떨림이 방향을 바꾸지 않게)
      if (Math.hypot(p.x - S.joy.px, p.y - S.joy.py) < 0.004 && rawMag > 0.05 && (S.joy.ldx || S.joy.ldy)) { dx = S.joy.ldx; dy = S.joy.ldy; } else { S.joy.ldx = dx; S.joy.ldy = dy; }
      S.joy.px = p.x; S.joy.py = p.y;
      // ③ 속도 곡선: 데드존 뒤 완만하게 시작해 끝에서 빨라지는 곡선(미세 조정+풀스틱 둘 다)
      const softMag = (m) => m < 0.035 ? 0 : Math.pow(clamp((m - 0.035) / 0.185, 0, 1), 1.35);
      let mag = softMag(Math.hypot(dx, dy));
      // ④ 손 크기 전후진 보조: 카메라에 가까이(크게) = 전진, 멀리(작게) = 후진 살짝
      const sizeRatio = (L.size || S.joy.size0) / Math.max(0.05, S.joy.size0);
      const depth = clamp((sizeRatio - 1) * 1.6, -0.45, 0.45);
      // ⑤ 8방향 스냅 + 각도 히스테리시스: 경계에서 방향이 파닥이지 않게 이전 방향을 붙잡아요.
      // 완전 디지털이 되지 않게 스냅 방향 65% + 원래 각도 35% 블렌드.
      const DIRS = ['→','↘','↓','↙','←','↖','↑','↗'];
      let tx = 0, tz = 0;
      if (mag > 0.02) {
        const ang = Math.atan2(dy, dx);
        let sector = Math.round(ang / (Math.PI / 4));
        if (S.joy.sector !== -99 && S.joy.dir) {
          const prevAng = S.joy.sector * Math.PI / 4;
          let diff = Math.abs(ang - prevAng); if (diff > Math.PI) diff = Math.PI * 2 - diff;
          if (diff < Math.PI / 8 + 0.14) sector = S.joy.sector;   // 경계+8° 히스테리시스
        }
        S.joy.sector = sector; S.joy.dir = DIRS[((sector % 8) + 8) % 8];
        const sa = sector * Math.PI / 4;
        tx = (Math.cos(sa) * 0.65 + Math.cos(ang) * 0.35) * mag;
        tz = (Math.sin(sa) * 0.65 + Math.sin(ang) * 0.35) * mag;
      } else { S.joy.dir = ''; }
      tz = clamp(tz - depth * (mag < 0.1 ? 1 : 0.45), -1, 1);
      S.joy.mag = Math.min(1, Math.hypot(tx, tz));
      // ⑥ 가속·감속 곡선: 빨라질 땐 빠르게, 멈출 땐 부드럽게
      const acc = Math.hypot(tx, tz) > Math.hypot(S.joy.x, S.joy.z) ? 0.55 : 0.34;
      S.joy.x = lerp(S.joy.x, tx, acc);
      S.joy.z = lerp(S.joy.z, tz, acc);
      onMove({ x: S.joy.x, z: S.joy.z, vert: S.joy.vert, active: true, dir: S.joy.dir, mag: S.joy.mag });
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
    return { side, present: true, score: o.score ?? 0.95, sideConf: o.sideConf ?? 0.95, uncertain: !!o.uncertain, shape: o.shape || 'other', fingers: o.fingers ?? 2, ext: o.ext || [false, true, true, false, false],
      pinch: o.pinch ?? 0.9, pinchOn: !!o.pinchOn, face: o.face ?? 1, sx: x, sy: y, svx: o.svx || 0, svy: o.svy || 0, speed: o.speed || 0, size: o.size || 0.2, p };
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
    else if (kind === 'airclick') {
      const v = value || { x: 0.5, y: 0.5 };
      run(absent('Left'), synth('Right', v.x, v.y + 0.12, { pinch: 0.15, pinchOn: true, indexDx: 0 }), 80);
      run(absent('Left'), synth('Right', v.x, v.y + 0.12, { pinch: 0.9, indexDx: 0 }), 80);
    }
    else if (kind === 'right-fist') { run(absent('Left'), synth('Right', 0.62, 0.55, { shape: 'fist', fingers: 0 }), 100);
      run(absent('Left'), synth('Right', 0.78, 0.4, { shape: 'fist', fingers: 0 }), 300); }
    else if (kind === 'left-uncertain') { run(synth('Left', 0.35, 0.55, { shape: 'fist', fingers: 0, uncertain: true, score: 0.5 }), absent('Right'), 100);
      run(synth('Left', 0.51, 0.41, { shape: 'fist', fingers: 0, uncertain: true, score: 0.5 }), absent('Right'), 300); }
    else if (kind === 'lost') { t = (S.simT || t) + 50; run(absent('Left'), absent('Right'), value || 200); }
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
      joy: { active: S.joy.active, x: +S.joy.x.toFixed(2), z: +S.joy.z.toFixed(2), vert: S.joy.vert, ax: +S.joy.ax.toFixed(3), ay: +S.joy.ay.toFixed(3), dir: S.joy.dir, mag: +S.joy.mag.toFixed(2) },
      gather: S.gather, last: S.last, consumeRight: S.consumeRight, lost: S.lost, air: { x: +S.air.x.toFixed(3), y: +S.air.y.toFixed(3), pinch: S.air.pinch, clicks: S.air.clicks },
      left: S.hands ? hp(S.hands.Left) : null, right: S.hands ? hp(S.hands.Right) : null, leftUncertain: !!(S.hands && S.hands.Left.uncertain), rightUncertain: !!(S.hands && S.hands.Right.uncertain),
    };
  }
  return { update, simulate, reset, state };
}
