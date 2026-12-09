/* ⚔️ 1:1 마법 배틀 — 손 시뮬레이션 (소드 월드 hands.js의 손가락·주먹·손바닥 판정을 배틀용으로 옮긴 것)
   ────────────────────────────────────────────────────────────────────────
   카메라(전면) → Web Worker(handworker.js, MediaPipe) → 21점 손 좌표
     · 오른손 손가락 1~4개  → 1~4번 마법 장전
     · 주먹을 쥐면           → 차징 (쥔 시간이 길수록 강해요)
     · 주먹을 펴면           → 발동
     · 왼손 다섯 손가락     → 손등이 보이면 결계 펴기 / 손바닥이 보이면 거두기
   카메라가 없거나 거부돼도 화면 버튼이 같은 함수를 부르니 100% 똑같이 놀 수 있어요.
   원본 손 판정 코드(EXT_ON/OFF 히스테리시스, 손 크기 기준, 손등/손바닥 법선 부호)는 소드 월드와 같아요. */

const P21 = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
const EXT_ON = [0.62, 0.55, 0.53, 0.49, 0.44];
const EXT_OFF = [0.48, 0.42, 0.40, 0.37, 0.33];
const HAND_KR = { Right: '오른손', Left: '왼손' };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const now = () => performance.now();

function newHand(side) {
  return {
    side, present: false, score: 0, seenAt: 0, prevAt: 0,
    p: P21.map(() => ({ x: 0, y: 0, z: 0 })), warm: false,
    sx: 0.5, sy: 0.5, rx: 0.5, ry: 0.5, vx: 0, vy: 0,
    size: 0.2, sizeRef: 0, sizeSum: 0, sizeN: 0,
    ext: [false, false, false, false, false], fingers: 0, thumb: false,
    shape: 'none', raw: 'none', rawAt: 0,
    face: 0, faceRaw: 0, faceAt: 0, edge: false,
    loaded: -1, charging: false, chargeAt: 0, lostAt: 0,
  };
}

export function createHands(opts = {}) {
  const onLoad = opts.onLoad || (() => {});
  const onCharge = opts.onCharge || (() => {});
  const onCast = opts.onCast || (() => {});
  const onWard = opts.onWard || (() => {});
  const onState = opts.onState || (() => {});
  const onLog = opts.onLog || (() => {});

  const S = {
    cam: false, stream: null, video: null, worker: null, workerReady: false * 1, workerBad: false,
    mainDetector: null, tickTimer: 0, inferBusy: false, inferEvery: 55, on: false, loading: false,
    hands: { Right: newHand('Right'), Left: newHand('Left') },
    wardOn: false, wardSide: '',
    handed: 0, detectMs: 0, disposed: false,
  };
  S.workerReady = false;

  /* ── 손 21점 읽기 (소드 월드 readHand와 같은 계산) ── */
  function readHand(h, lm, t) {
    const dt = h.prevAt ? clamp((t - h.prevAt) / 1000, 0.008, 0.2) : 0.033;
    h.prevAt = t;
    const a = h.warm ? clamp(dt / 0.016, 0, 1) : 1;
    const p = h.p;
    for (let i = 0; i < 21; i++) {
      const q = lm[i];
      const x = 1 - q.x, y = q.y, z = q.z || 0;   // 거울 좌표(내 화면과 같게)
      p[i].x = h.warm ? lerp(p[i].x, x, a) : x;
      p[i].y = h.warm ? lerp(p[i].y, y, a) : y;
      p[i].z = h.warm ? lerp(p[i].z, z, a) : z;
    }
    h.warm = true;
    const size = Math.max(0.02, Math.hypot(p[0].x - p[9].x, p[0].y - p[9].y));
    h.size = size;
    if (!h.sizeRef) h.sizeRef = size;
    h.sizeSum += size; h.sizeN++;
    if (h.sizeN === 12) h.sizeRef = h.sizeSum / h.sizeN;

    const cr0 = (p[5].x - p[0].x) * (p[17].y - p[0].y) - (p[5].y - p[0].y) * (p[17].x - p[0].x);
    const norm = Math.abs(cr0) / Math.max(0.00001, size * size);
    h.edge = norm < 0.34;
    const ex = h.ext;
    if (!h.edge) {
      const ratio = (tip, mcp) => Math.hypot(p[tip].x - p[mcp].x, p[tip].y - p[mcp].y) / size;
      const pairs = [[4, 5], [8, 5], [12, 9], [16, 13], [20, 17]];
      for (let i = 0; i < 5; i++) {
        const r = ratio(pairs[i][0], pairs[i][1]);
        ex[i] = ex[i] ? r > EXT_OFF[i] : r > EXT_ON[i];
      }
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
    const sideRaw = (h.edge || norm < 0.5) ? 0 : Math.sign(cr0 * sign);
    if (sideRaw) {
      if (sideRaw !== h.faceRaw) { h.faceRaw = sideRaw; h.faceAt = t; }
      else if (sideRaw !== h.face && t - h.faceAt > 110) h.face = sideRaw;
    }
    return h;
  }

  function shapeOf(h) {
    const f = h.fingers;
    if (f === 0) return 'fist';
    if (f === 4) return h.thumb ? 'palm' : 'four';
    if (f === 1) return h.ext[1] ? 'one' : (h.ext[4] ? 'pinky' : 'other');
    if (f === 2) return h.ext[1] && h.ext[2] ? 'two' : 'other';
    if (f === 3) return 'three';
    return 'other';
  }

  /* ── 손 → 마법 ── */
  function loadSlot(h, slot) {
    if (slot < 0 || slot > 3 || h.loaded === slot) return;
    h.loaded = slot;
    onLoad(slot, h.side);
    onLog(`${HAND_KR[h.side]} ${slot + 1}번 장전`);
    paint();
  }

  function startCharge(h, t) {
    if (h.loaded < 0) return false;
    if (t < (h.rearmAt || 0)) return false;
    if (h.charging) return false;
    h.charging = true; h.chargeAt = t;
    onCharge(h.loaded, h.side);
    onLog('차징');
    paint();
    return true;
  }

  function fire(h) {
    if (!h.charging) return;
    const power = clamp((now() - h.chargeAt) / 1200, 0.12, 1);
    const slot = h.loaded;
    h.charging = false;
    h.rearmAt = now() + 220;
    if (slot >= 0) onCast(slot, power, h.side);
    onLog(`발동 ${Math.round(power * 100)}%`);
    paint();
  }

  function setWard(on, side) {
    if (on === S.wardOn) return;
    S.wardOn = on; S.wardSide = on ? (side || '') : '';
    onWard(on, S.wardSide);
    onLog(on ? '결계 폄' : '결계 거둠');
    paint();
  }

  function onShape(h, shape, t) {
    const prev = h.shape;
    h.shape = shape;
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
    if (h.charging && shape === 'other') fire(h);
    if (prev === 'fist' && (shape === 'other' || shape === 'none') && h.charging) fire(h);
  }

  /* ── 추론 결과 처리 ── */
  function onHands(list, ts) {
    if (S.disposed || !S.on) return;
    const t = now();
    const best = { Right: null, Left: null };
    const valid = [];
    for (const it of list) {
      if (!it || !it.lm || it.lm.length !== 21) continue;
      const side = it.side === 'Left' || it.side === 'Right' ? it.side : '';
      if (!side) continue;
      valid.push({ ...it, side, score: it.score || 1 });
      if (!best[side] || (it.score || 1) > best[side].score) best[side] = { ...it, side, score: it.score || 1 };
    }
    if (valid.length === 2 && valid[0].side === valid[1].side) {
      const other = valid[0].side === 'Right' ? 'Left' : 'Right';
      const lo = valid[0].score <= valid[1].score ? valid[0] : valid[1];
      lo.side = other;
      best[other] = lo;
      best[valid[0] === lo ? valid[1].side : valid[0].side] = valid[0] === lo ? valid[1] : valid[0];
    }
    S.handed = valid.length;
    for (const side of ['Right', 'Left']) {
      const h = S.hands[side];
      const got = best[side];
      if (!got) {
        h.present = false;
        if (h.charging && S.on) { if (t - h.seenAt > 260) fire(h); }
        if (h.shape !== 'none' && t - h.seenAt > 300) { h.shape = 'none'; h.raw = 'none'; h.warm = false; h.loaded = -1; }
        continue;
      }
      readHand(h, got.lm, t);
      h.present = true; h.seenAt = t; h.score = got.score;
      const raw = h.edge ? h.raw : shapeOf(h);
      if (raw !== h.raw) { h.raw = raw; h.rawAt = t; }
      else if (raw !== h.shape) {
        const dwell = raw === 'fist' ? 55 : 80;
        if (t - h.rawAt > dwell) onShape(h, raw, t);
      }
      if (h.shape === 'palm' && !h.edge) onShape(h, 'palm', t);
    }
    if (S.wardOn) {
      const w = S.hands[S.wardSide || 'Right'];
      if (!w.present && now() - w.seenAt > 600) setWard(false);
      else if (w.present && w.shape !== 'palm' && w.shape !== 'none') setWard(false);
    }
    paint();
  }

  /* ── 카메라 ── */
  async function enable() {
    if (S.on || S.loading) return S.on;
    S.loading = true;
    try {
      if (!navigator.mediaDevices?.getUserMedia) { onLog('이 화면에선 카메라를 못 써요 · 버튼으로 놀아 주세요'); return false; }
      S.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 24, max: 30 } },
        audio: false,
      });
      const v = S.video;
      if (v) { v.srcObject = S.stream; try { await v.play(); } catch (e) { } }
      S.cam = true; S.on = true; S.workerBad = false;
      await startTracking();
      onLog('손을 보여 주세요 · 오른손 1~4 · 왼손 5손가락');
      paint();
      return true;
    } catch (e) {
      S.on = false;
      onLog('카메라를 못 켰어요 · 버튼으로도 다 돼요');
      stop();
      return false;
    } finally { S.loading = false; }
  }

  async function startTracking() {
    if (!S.workerBad && !S.worker) {
      try {
        const w = new Worker(new URL('handworker.js', import.meta.url), { type: 'module' });
        await new Promise((res, rej) => {
          const to = setTimeout(() => rej(new Error('worker timeout')), 7000);
          w.onmessage = (e) => {
            if (e.data?.t === 'ready') { clearTimeout(to); res(); }
            else if (e.data?.t === 'error') { clearTimeout(to); rej(new Error(e.data.msg)); }
          };
          w.onerror = (e) => { clearTimeout(to); rej(new Error(e.message || 'worker error')); };
          w.postMessage({ t: 'init', numHands: 2, flip: true });
        });
        w.onmessage = (e) => {
          const m = e.data; if (!m) return;
          if (m.t === 'lm') { S.inferBusy = false; if (m.ms) S.detectMs = m.ms; onHands(m.hands || [], m.ts); }
        };
        w.onerror = () => { S.workerBad = true; S.workerReady = false; };
        S.worker = w; S.workerReady = true;
        onLog('손 인식 · 일꾼 모드');
      } catch (e) {
        S.workerBad = true; S.worker = null; S.workerReady = false;
        onLog('손 인식 · 본체 모드');
      }
    }
    if (!S.workerReady) await startMainDetector();
    if (!S.tickTimer) S.tickTimer = setInterval(inferTick, 16);
  }

  async function startMainDetector() {
    if (S.mainDetector) return;
    const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
    try {
      const mp = await import(MP + '/vision_bundle.mjs');
      const files = await mp.FilesetResolver.forVisionTasks(MP + '/wasm');
      const opt = {
        baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', delegate: /Android/i.test(navigator.userAgent) ? 'CPU' : 'GPU' },
        runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.45, minHandPresenceConfidence: 0.45, minTrackingConfidence: 0.4,
      };
      try { S.mainDetector = await mp.HandLandmarker.createFromOptions(files, opt); }
      catch (e) { opt.baseOptions.delegate = opt.baseOptions.delegate === 'GPU' ? 'CPU' : 'GPU'; S.mainDetector = await mp.HandLandmarker.createFromOptions(files, opt); }
    } catch (e) { onLog('손 모델을 못 받았어요'); }
  }

  let lastInfer = 0;
  function inferTick() {
    if (!S.cam || S.disposed || !S.on) return;
    const v = S.video;
    const t = now();
    if (t - lastInfer < S.inferEvery) return;
    if (!v || v.readyState < 2 || !v.videoWidth) return;
    lastInfer = t;
    if (S.workerReady) {
      if (S.inferBusy) return;
      S.inferBusy = true;
      createImageBitmap(v, { resizeWidth: 320, resizeHeight: 240, resizeQuality: 'low' })
        .catch(() => createImageBitmap(v))
        .then((bmp) => { if (!S.worker) { S.inferBusy = false; return; } S.worker.postMessage({ t: 'img', bmp, ts: t }, [bmp]); })
        .catch(() => { S.inferBusy = false; });
      return;
    }
    if (!S.mainDetector) return;
    try {
      const t0 = now();
      const r = S.mainDetector.detectForVideo(v, t);
      S.detectMs = Math.round(now() - t0);
      // 본체에서 돌 때는 추론이 게임을 끌지 않게 간격을 스스로 늘려요 (55~220ms)
      if (S.workerReady === false) S.inferEvery = clamp(S.detectMs * 2.2, 55, 220);
      const lms = r?.landmarks || [];
      const hd = r?.handednesses || r?.handedness || [];
      const hands = [];
      for (let i = 0; i < lms.length; i++) {
        const c = hd[i]?.[0];
        const raw = String(c?.categoryName || '').toLowerCase();
        const side = raw.startsWith('l') ? 'Right' : raw.startsWith('r') ? 'Left' : '';
        hands.push({ side, score: c?.score || 0, lm: lms[i].map((q) => ({ x: q.x, y: q.y, z: q.z })) });
      }
      onHands(hands, t);
    } catch (e) { }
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
    for (const side of ['Right', 'Left']) { S.hands[side].warm = false; S.hands[side].shape = 'none'; S.hands[side].shapeAt = 0; }
    setWard(false);
    paint();
  }

  async function toggle() { if (S.on) { stop(); onLog('손 조작 꺼짐'); return false; } return await enable(); }

  /* ── 화면 손 상태 카드 ── */
  let card = null;
  function attach(el) { card = el; }
  function paint() {
    onState(state());
    if (!card) return;
    const r = S.hands.Right, l = S.hands.Left;
    const name = (h) => {
      if (!h.present) return '—';
      if (h.shape === 'fist') return h.charging ? '✊ 차징' : '✊';
      if (h.shape === 'palm') return h.face < 0 ? '🖐️ 결계' : '🤚 손바닥';
      if (h.fingers >= 1 && h.fingers <= 4) return `${h.fingers}번`;
      return '…';
    };
    card.innerHTML = `<b>✋ 손 조작</b><span>오른손 <em>${name(r)}</em></span><span>왼손 <em>${name(l)}</em></span>`;
    card.classList.toggle('on', S.on);
  }
  function state() {
    const r = S.hands.Right, l = S.hands.Left;
    return {
      on: S.on, cam: S.cam, ward: S.wardOn, handed: S.handed, ms: S.detectMs,
      mode: S.workerReady ? 'worker' : (S.mainDetector ? 'main' : 'none'),
      right: { present: r.present, fingers: r.fingers, shape: r.shape, loaded: r.loaded, charging: r.charging, face: r.face },
      left: { present: l.present, fingers: l.fingers, shape: l.shape, loaded: l.loaded, charging: l.charging, face: l.face },
    };
  }

  /* ── 카메라 없이도 손 조작 경로를 그대로 시험할 수 있는 문 (테스트·데모용) ── */
  function simulate(kind, value) {
    const h = S.hands.Right;
    const t = now();
    if (kind === 'fingers') {
      h.present = true; h.seenAt = t; h.fingers = value; h.thumb = value >= 5;
      h.ext = [value >= 5, value >= 1, value >= 2, value >= 3, value >= 4];
      onShape(h, shapeOf(h), t);
    } else if (kind === 'fist') {
      h.present = true; h.seenAt = t; h.fingers = 0; h.thumb = false; h.ext = [false, false, false, false, false];
      onShape(h, 'fist', t);
    } else if (kind === 'palm') {
      h.present = true; h.seenAt = t; h.fingers = 4; h.thumb = true; h.face = value === 'back' ? -1 : 1;
      h.ext = [true, true, true, true, true];
      onShape(h, 'palm', t);
    } else if (kind === 'release') {
      if (h.charging) fire(h);
    } else if (kind === 'ward') {
      setWard(!!value, 'Right');
    }
    paint();
  }

  return {
    S, enable, stop, toggle, attach, state, simulate,
    get on() { return S.on; }, get ward() { return S.wardOn; },
    video(v) { S.video = v; },
    dispose() { S.disposed = true; stop(); },
  };
}
