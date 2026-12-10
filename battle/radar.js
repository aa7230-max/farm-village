/* 🧭 나침반 레이더 — 상단 HUD 아래의 컴팩트한 띠.
   ────────────────────────────────────────────────────────────────────────
   · 내 시선(카메라 yaw)을 가운데로 두고, ±110° 안의 방향을 띠에 펼쳐 보여 줘요.
   · 적 본체 = 빨간 점 · 적 건물 = 주황 점. 뒤쪽(±110° 밖)은 가장자리에 살짝 붙여요.
   · 🏠 은신(건물 안) · 🌫️ 연막 속에서는 적 점을 숨겨요 — 숨어 있는 재미를 지키려고요.
   · 그리는 일만 하는 순수 모듈: battle.js가 시야 정보만 넘겨 줘요(조향이 와도 이 파일만 고치면 돼요).
   N(북) = 적 진영 쪽(-z)이에요. */

const FOV = 110 * Math.PI / 180;     // 띠에 펼치는 시야(±)
const CARD = [
  { a: 0, t: 'S' }, { a: Math.PI / 2, t: 'E' }, { a: Math.PI, t: 'N' }, { a: -Math.PI / 2, t: 'W' },
];
const norm = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

export function createCompass(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 220, H = 26, dpr = 1;

  function resize(w, h) {
    W = Math.max(120, Math.round(w)); H = Math.max(18, Math.round(h));
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  /* v = { yaw, enemy: {x, z, alive, hidden}, buildings: [{x, z, alive}] , px, pz } */
  function draw(v) {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const cy = H / 2, half = W / 2 - 6, k = half / (FOV / 2);
    roundRect(0.5, 0.5, W - 1, H - 1, 8);
    ctx.fillStyle = 'rgba(10,20,32,.58)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.36)'; ctx.lineWidth = 1; ctx.stroke();

    const yaw = v.yaw || 0;
    // 눈금 (15°마다)
    ctx.strokeStyle = 'rgba(255,255,255,.28)';
    for (let d = -180; d <= 180; d += 15) {
      const rel = norm(d * Math.PI / 180 - yaw);
      if (Math.abs(rel) > FOV / 2) continue;
      const x = W / 2 + rel * k;
      const major = d % 45 === 0;
      ctx.globalAlpha = major ? 0.85 : 0.4;
      ctx.beginPath(); ctx.moveTo(x, 1.5); ctx.lineTo(x, major ? H * 0.44 : H * 0.3); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // 방위 글자
    ctx.font = '900 9px -apple-system,"Apple SD Gothic Neo",sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const c of CARD) {
      const rel = norm(c.a - yaw);
      if (Math.abs(rel) > FOV / 2) continue;
      const x = W / 2 + rel * k;
      ctx.fillStyle = c.t === 'N' ? 'rgba(255,200,120,.95)' : 'rgba(225,238,250,.72)';
      ctx.fillText(c.t, x, H - 6);
    }
    // 적 건물 점
    for (const b of (v.buildings || [])) {
      if (!b.alive) continue;
      const rel = norm(Math.atan2(b.x - v.px, b.z - v.pz) - yaw);
      const off = Math.abs(rel) > FOV / 2;
      const x = W / 2 + (off ? Math.sign(rel) * (FOV / 2) : rel) * k;
      ctx.globalAlpha = off ? 0.4 : 0.95;
      ctx.fillStyle = '#ff9f6a';
      ctx.fillRect(x - 2.5, 5, 5, 5);
    }
    ctx.globalAlpha = 1;
    // 적 본체 점 (은신 중엔 숨김)
    if (v.enemy && v.enemy.alive && !v.enemy.hidden) {
      const rel = norm(Math.atan2(v.enemy.x - v.px, v.enemy.z - v.pz) - yaw);
      const off = Math.abs(rel) > FOV / 2;
      const x = W / 2 + (off ? Math.sign(rel) * (FOV / 2) : rel) * k;
      ctx.globalAlpha = off ? 0.5 : 1;
      ctx.fillStyle = 'rgba(255,90,90,.38)';
      ctx.beginPath(); ctx.arc(x, cy - 1, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff6060';
      ctx.beginPath(); ctx.arc(x, cy - 1, 3.8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // 가운데 시선 표시
    ctx.fillStyle = 'rgba(143,228,255,.9)';
    ctx.fillRect(W / 2 - 0.5, 1, 1, H - 2);
    ctx.beginPath(); ctx.moveTo(W / 2, H - 3); ctx.lineTo(W / 2 - 4, H - 0.5); ctx.lineTo(W / 2 + 4, H - 0.5); ctx.closePath(); ctx.fill();
  }

  return { resize, draw };
}
