/* 🖐️ 수인(손인) 자세 + 가볍고 자유로운 오른손 — 릴스 원리만 오리지널 재해석.
   자세를 잠깐 유지하면 기술 준비(prepare), 손을 밀면 발사, 당기면 차징,
   휘두르면 베기 방향으로 시전, 기술 이름을 외치면 확정 시전.
   판정은 좌표 계산뿐 — 파티클·라이트·드로우콜 증가 없음. 왼손 방향키와 분리(오른손 전용). */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;

export const SEALS = {
  // v64 조작 정리: 🤏 엄지+검지=일반 빔 · ✌️ 브이 후 ✊ 주먹 차징=에너지파 · 결계·슬로우는 음성 · 🤟/음성=대시 · 나머지 번호 음성
  sword: { seal: 'sword', key: 'runebeam', kr: '에너지파', em: '🔮', pose: '✌️ 브이 후 ✊ 주먹 차징' },
  pinch: { seal: 'pinch', key: 'basicbeam', kr: '일반 빔', em: '⚡', pose: '🤏 엄지·검지 맞대기' },
};
export const SEAL_BY_KEY = Object.fromEntries(Object.values(SEALS).map((s) => [s.key, s]));

/** 오른손 스냅샷 → 수인 자세. 애매하면 null(오발동 방지).
    h: {present, uncertain, shape, fingers, ext[5], pinch, pinchOn, face} */
export function classifySeal(h) {
  if (!h || !h.present || h.uncertain) return null;
  const ext = h.ext || [];
  // 🤏 핀치: 엄지·검지 맞대고 중지·약지는 접힘 (👌 기모으기와 구분)
  if ((h.pinchOn || (h.pinch ?? 9) < 0.38) && !ext[2] && !ext[3]) return SEALS.pinch;
  if (h.shape === 'two' || (ext[1] && ext[2] && !ext[3] && !ext[4] && h.fingers === 2)) return SEALS.sword;
  if (h.shape === 'fist' || h.fingers === 0) return { seal: 'fist' };
  if (h.shape === 'palm' || h.shape === 'four' || h.fingers >= 4) return { seal: 'palm' };
  return null;
}

export function createSealTracker(opts = {}) {
  const onPrepare = opts.onPrepare || (() => {});
  const onCast = opts.onCast || (() => {});
  const onCancel = opts.onCancel || (() => {});
  const S = {
    cand: null, candAt: 0, prep: null, prepAt: 0, size0: 0, depth0: 0, power: 0.35,
    lostAt: 0, castAt: -99999, follow: { on: false, x: 0, y: 0, vx: 0, vy: 0, depth: 0, size: 0 },
    lastCast: null, prepares: 0,
  };
  const HOLD_MS = 240, LOST_MS = 350, COOL_MS = 650;

  function clearPrep(why) {
    if (!S.prep) return;
    const p = S.prep; S.prep = null; S.power = 0.35; S.charging = false;
    onCancel({ ...p, why });
  }
  function doCast(how, dir = 0) {
    if (!S.prep) return false;
    const p = S.prep; S.prep = null; S.charging = false; S.castAt = S.now || 0;
    S.lastCast = { ...p, how, dir, power: +S.power.toFixed(2), at: S.now || 0 };
    onCast({ ...p, how, dir, power: S.power });
    S.power = 0.35;
    return true;
  }

  /** 오른손 스냅샷 1프레임. h: {present,uncertain,shape,fingers,ext,pinch,pinchOn,sx,sy,svx,svy,speed,size,depth} */
  function update(h, t = 0) {
    S.now = t;
    const F = S.follow;
    if (!h || !h.present) {
      F.on = false;
      if (S.prep && !S.lostAt) S.lostAt = t;
      if (S.prep && t - S.lostAt > LOST_MS) clearPrep('lost');
      if (!S.prep) S.cand = null;
      return state();
    }
    S.lostAt = 0;
    // 가볍고 자유로운 따라가기: 작은 떨림은 데드존으로 버리고, 큰 움직임은 빠르게 따라가요
    const tx = clamp(((h.sx ?? 0.5) - 0.5) * 2, -1, 1), ty = clamp((0.5 - (h.sy ?? 0.5)) * 2, -1, 1);
    if (!F.on) { F.x = tx; F.y = ty; F.on = true; }
    const dx = tx - F.x, dy = ty - F.y;
    const dz = (v) => (Math.abs(v) < 0.012 ? 0 : v);
    const k = clamp(0.35 + Math.hypot(dx, dy) * 1.6, 0.35, 0.85);
    F.x += dz(dx) * k; F.y += dz(dy) * k;
    F.vx = h.svx || 0; F.vy = h.svy || 0; F.depth = h.depth || 0; F.size = h.size || 0;

    const seal = classifySeal(h);
    if (S.prep) {
      if (!seal || seal.seal !== S.prep.seal) {
        if (S.prep.seal === 'sword' && seal && seal.seal === 'fist') { S.charging = true; S.power = clamp(S.power + 0.012, 0.35, 1); }
        else if (seal && seal.seal === 'palm' && (S.charging || S.prep.seal === 'pinch')) doCast('open');
        else if (t - S.prepAt > 120 && !S.charging) clearPrep('pose');
        else if (S.charging && seal && seal.seal === 'fist') S.power = clamp(S.power + 0.012, 0.35, 1);
      } else {
        // 당기기(카메라에서 멀어짐=손 작아짐) = 차징, 밀기(가까워짐=손 커짐) = 발사
        const ratio = S.size0 > 0 ? (h.size || S.size0) / S.size0 : 1;
        if (ratio < 0.9) S.power = clamp(S.power + (0.9 - ratio) * 0.06 + 0.004, 0.35, 1);
        else S.power = clamp(0.35 + (t - S.prepAt) / 2400, 0.35, 1);
        const swipe = Math.abs(h.svx || 0) > 1.55 && Math.abs(h.svx || 0) > Math.abs(h.svy || 0) * 1.3;
        if (swipe && S.prep.seal === 'sword') doCast('swipe', Math.sign(h.svx));
        else if (ratio > 1.2 || (S.depth0 - (h.depth || 0)) > 0.34) doCast('push');
      }
      return state();
    }
    if (!seal || t - S.castAt < COOL_MS) { S.cand = null; return state(); }
    if (!S.cand || S.cand.seal !== seal.seal) { S.cand = seal; S.candAt = t; return state(); }
    if (t - S.candAt >= HOLD_MS) {
      S.prep = seal; S.prepAt = t; S.size0 = h.size || 0.2; S.depth0 = h.depth || 0; S.power = 0.35;
      S.prepares++;
      onPrepare({ ...seal, power: S.power });
    }
    return state();
  }

  /** 기술 이름을 외치면 준비된 수인이 확정 시전돼요. 준비와 다른 이름이면 false(평소 음성 경로). */
  function confirmVoice(key) {
    if (!S.prep || S.prep.key !== key) return false;
    return doCast('voice');
  }
  function reset() { S.cand = null; clearPrep('reset'); S.follow.on = false; }
  function state() {
    return {
      candidate: S.cand ? S.cand.seal : null,
      prepared: S.prep ? { seal: S.prep.seal, key: S.prep.key, kr: S.prep.kr, em: S.prep.em, pose: S.prep.pose, power: +S.power.toFixed(2) } : null,
      follow: { on: S.follow.on, x: +S.follow.x.toFixed(3), y: +S.follow.y.toFixed(3), vx: +S.follow.vx.toFixed(2), vy: +S.follow.vy.toFixed(2), depth: +S.follow.depth.toFixed(2) },
      lastCast: S.lastCast, prepares: S.prepares,
    };
  }
  return { update, confirmVoice, reset, state };
}
