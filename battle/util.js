/* 🧰 공용 작은 헬퍼 — 모드마다 복붙하던 clamp·lerp 등을 한 곳에서 관리해요.
   동작은 기존 정의와 같아요(clamp는 a≤b인 모든 호출에서 동일, lerp·rand·smooth도 동일 식).
   game.js(클래식 스크립트)는 모듈을 못 불러서 자기 정의를 그대로 둬요. */
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const clamp01 = (v) => clamp(v, 0, 1);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a || 1)); return t * t * (3 - 2 * t); };
export const el = (id) => document.getElementById(id);
