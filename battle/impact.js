/* ⚡ 임팩트 프레임·속도선 공통 모듈 — 전 모드(모험·1:1·기술연습·거인 진격·스토리·온라인) 공유
   릴스 Dd3cUnIMrSi/Dd6Az-NoUM1의 속도감 원리만 재해석: 맞는 순간 1~2프레임 흑백 집중선,
   비행·대쉬 속도선. 캔버스 한 장, 텍스처 0, 조용히/번쩍임 끄기·노출 캡(v49) 연동, 자동 품질 하향. */
let cv = null, ctx = null, raf = 0, lastFrameAt = 0, speedUntil = 0, speedK = 0, ema = 16, lastT = 0;
export const impactState = { frames: 0, speed: 0, last: 0 };
function calm() { try { return localStorage.getItem('mb-calm') || 'normal'; } catch (e) { return 'normal'; } }
function flashOff() {
  try { return document.body.classList.contains('pot-noflash') || !!JSON.parse(localStorage.getItem('pot-access-v1') || '{}').flashOff; } catch (e) { return false; }
}
function ensure() {
  if (cv) return true;
  if (typeof document === 'undefined') return false;
  cv = document.createElement('canvas');
  cv.id = 'pot-impact';
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:58';
  document.body.appendChild(cv);
  ctx = cv.getContext('2d');
  const resize = () => { cv.width = Math.min(innerWidth, 1280); cv.height = Math.min(innerHeight, 900); };
  resize(); addEventListener('resize', resize);
  window.__potImpact = impactState;
  return true;
}
function drawLines(k, enemy) {
  const W = cv.width, H = cv.height, cx = W / 2, cy = H / 2;
  const c = calm(), off = flashOff();
  const cap = off ? 0.1 : c === 'quiet' ? 0.22 : c === 'flashy' ? 0.42 : 0.34;   // v61 얇게: 화면 덮지 않게 알파 상한 하향
  const a = Math.min(cap, k * cap);
  const slow = ema > 26;
  const n = Math.round((c === 'quiet' ? 10 : c === 'flashy' ? 22 : 16) * (slow ? 0.5 : 1));
  ctx.clearRect(0, 0, W, H);
  const g = ctx.createRadialGradient(cx, cy, Math.min(W, H) * 0.34, cx, cy, Math.max(W, H) * 0.78);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(5,3,12,${a * 0.45})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (enemy) { ctx.fillStyle = `rgba(255,40,50,${a * 0.18})`; ctx.fillRect(0, 0, W, 4); ctx.fillRect(0, H - 4, W, 4); }
  // v61 뾰족한 삼각 속도선: 가장자리에서만 짧게, 중심·화면 대부분은 비워요
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + (impactState.frames % 7) * 0.13 + (i % 3) * 0.05;
    const r0 = Math.min(W, H) * (0.34 + (i % 3) * 0.05), r1 = Math.max(W, H) * (0.58 + (i % 4) * 0.045);
    const dx = Math.cos(ang), dy = Math.sin(ang) * 0.72;
    const px = -dy, py = dx, half = (i % 4 === 0 ? 1.1 : 1.7);   // 굵기 2~3px 수준
    const x0 = cx + dx * r0, y0 = cy + dy * r0, x1 = cx + dx * r1, y1 = cy + dy * r1;
    ctx.fillStyle = i % 4 === 0 && !off ? `rgba(255,255,255,${a * 0.8})` : `rgba(8,6,16,${a})`;
    ctx.beginPath();
    ctx.moveTo(x0, y0);                       // 뾰족한 안쪽 끝
    ctx.lineTo(x1 + px * half, y1 + py * half);
    ctx.lineTo(x1 - px * half, y1 - py * half);
    ctx.closePath(); ctx.fill();
  }
}
function tick(now) {
  raf = 0;
  if (lastT) ema = ema * 0.9 + Math.min(80, now - lastT) * 0.1;
  lastT = now;
  if (now < speedUntil) {
    const k = speedK * Math.min(1, (speedUntil - now) / 220);
    drawLines(k, false);
    raf = requestAnimationFrame(tick);
  } else if (ctx) ctx.clearRect(0, 0, cv.width, cv.height);
}
/** 맞는 순간 임팩트 프레임: 1~2프레임(약 50ms) 흑백 집중선. 연속 타격은 쿨다운으로 상한. */
export function impactFrame(strength = 1, opts = {}) {
  if (!ensure()) return;
  const now = performance.now();
  if (now - lastFrameAt < (calm() === 'quiet' ? 420 : 200)) return;
  lastFrameAt = now;
  impactState.frames++; impactState.last = now;
  drawLines(Math.max(0.35, Math.min(1.25, strength)), !!opts.enemy);
  const hold = flashOff() ? 34 : 54;                       // 1~2프레임만
  setTimeout(() => { if (performance.now() >= speedUntil && ctx) ctx.clearRect(0, 0, cv.width, cv.height); }, hold);
}
/** 비행·대쉬 속도선: 강도만큼 가장자리 속도선이 흘러요. */
export function speedLinesFx(intensity = 0.7, durMs = 420) {
  if (!ensure()) return;
  speedK = Math.max(speedK * 0.5, Math.min(1, intensity) * (calm() === 'quiet' ? 0.45 : 1));
  speedUntil = performance.now() + durMs;
  impactState.speed++;
  if (!raf) raf = requestAnimationFrame(tick);
}
export function startImpact() { ensure(); window.PotImpact = { impactFrame, speedLinesFx, state: impactState }; return window.PotImpact; }
