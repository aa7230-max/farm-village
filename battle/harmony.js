/* 🎨 맵 조화 — 라인아트 적·이펙트가 맵 위에 뜬금없이 얹히지 않게
   순수 검정 대신 맵 안개·바닥 색을 섞은 짙은 갈색 먹색을 쓰고,
   그림자는 바닥 색과 섞어 부드럽게, 건물 모서리엔 같은 먹선 외곽을 살짝 넣어요.
   새 라이트·텍스처·모델 0, 인스턴스/병합 지오메트리만. */
export function blendHex(a, b, t) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t), g = Math.round(ag + (bg - ag) * t), bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}
/* 맵 시간대 안개색을 먹색에 섞은 라인 색 — 노을이면 따뜻하게, 밤이면 푸르게 녹아요 */
export function inkTone(fogHex = 0xcfe9f5, groundHex = 0x6b8f4a) {
  return blendHex(blendHex(0x2b1d12, fogHex, 0.12), groundHex, 0.06);
}
export function paperTone(fogHex = 0xcfe9f5) { return blendHex(0xf6efdd, fogHex, 0.12); }
/* 🎨 v54 이펙트 팔레트 통일 (릴스 DhDCicdNvcp 원리만 — 에셋·라이선스 복사 없음):
   속성색을 게임 팔레트(먹선·종이·노을 금빛)에 맞춰 살짝 눌러 맵과 한 그림처럼 보이게.
   manifest 숫자·pivot·정수 확대 원리는 픽셀 이펙트(12×12 맵·NearestFilter)에 이미 반영. */
export const FX_PALETTE = {
  fire: 0xff7a24, fireHi: 0xff7a24, frost: 0x8fd8ff, frostHi: 0x7a5cff,
  arcane: 0x8a5cff, rune: 0xff8a2a, danger: 0xff3b30, ink: 0x2b1d12, paper: 0xf6efdd,
};
/* 속성색을 맵 안개색 쪽으로 14% 당기고 종이색을 6% 섞어 과포화를 눌러요.
   위험 예고색(붉은색)은 회피 가독성 때문에 건드리지 않아요. */
export function paletteTone(color, fogHex = 0xcfe9f5) {
  if (color === FX_PALETTE.danger || color === 0xff2a2a || color === 0xff102e) return color;
  return blendHex(blendHex(color, 0x14081f, 0.22), fogHex, 0.02); // v74 영상 색감: 밝은 하늘에서도 바래지 않게 깊고 진하게(먹색 22%)
}
/* 부드러운 접지 그림자: 바닥색 섞은 타원 + 옅은 해칭 (딱딱한 검은 빗금 대신) */
export function softShadow(THREE, scale = 1, fogHex = 0xcfe9f5, groundHex = 0x6b8f4a) {
  const g = new THREE.Group(); g.rotation.x = -Math.PI / 2; g.position.y = 0.035;
  const tone = blendHex(blendHex(0x241a10, groundHex, 0.45), fogHex, 0.15);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.85 * scale, 24),
    new THREE.MeshBasicMaterial({ color: tone, transparent: true, opacity: 0.20, depthWrite: false }));
  disc.scale.y = 0.62; g.add(disc);
  const hatchMat = new THREE.MeshBasicMaterial({ color: tone, transparent: true, opacity: 0.20, depthWrite: false, side: THREE.DoubleSide });
  for (let i = -3; i <= 3; i++) {
    const h = new THREE.Mesh(new THREE.PlaneGeometry(0.045 * scale, (1.05 - Math.abs(i) * 0.13) * scale), hatchMat);
    h.position.set(i * 0.15 * scale, 0, 0.01); h.rotation.z = 0.6; g.add(h);
  }
  g.userData.setTone = (fog, ground) => {
    const t2 = blendHex(blendHex(0x241a10, ground, 0.45), fog, 0.15);
    disc.material.color.setHex(t2); hatchMat.color.setHex(t2);
  };
  return g;
}
/* 여러 상자의 모서리를 하나의 LineSegments로 병합 — 건물 외곽 먹선, 그리기 호출 1번 */
export function mergedBoxEdges(THREE, boxes, color = 0x2b1d12, opacity = 0.20) {
  const pts = [];
  const E = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
  for (const b of boxes) {
    const hw = b.w / 2, hd = b.d / 2, h = b.h, ry = b.ry || 0;
    const cos = Math.cos(ry), sin = Math.sin(ry);
    const corner = [];
    for (const [sx, sy, sz] of [[-1,0,-1],[1,0,-1],[1,0,1],[-1,0,1],[-1,1,-1],[1,1,-1],[1,1,1],[-1,1,1]]) {
      const lx = sx * hw, lz = sz * hd;
      corner.push([b.x + lx * cos + lz * sin, sy * h, b.z - lx * sin + lz * cos]);
    }
    for (const [i, j] of [[4,5],[5,6],[6,7],[7,4]]) pts.push(...corner[i], ...corner[j]);   // 지붕선만
    for (let i = 0; i < 4; i++) { const c = corner[i + 4]; pts.push(c[0], c[1], c[2], c[0], c[1] - Math.min(1.2, h * 0.18), c[2]); }   // 모서리 짧은 먹선
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const lines = new THREE.LineSegments(geo,
    new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  lines.renderOrder = 2;
  return lines;
}

/* 🎨 v55 스킨 색 입히기 — 무료 이펙트(PVFX CC0 주장/pixelfx MIT)의 색 변형 원리만 선별 재해석.
   원본 에셋·스프라이트·코드는 복사하지 않고, 아래 팔레트로 절차 이펙트 색만 바꿔요(용량 증가 최소).
   추천 8종: 번개 사슬·보라 소용돌이·에너지파·육각 베리어·그림자 잔상·얼음 가시·화염 소용돌이·치유 빛. */
export const FX_SKINS = {
  chain:   { kr: '번개 사슬', base: 0x7a3cff, hi: 0xff8a2a, accent: 0xff5a1e },
  vortex:  { kr: '보라 소용돌이', base: 0x7a3cff, hi: 0xff8a2a, accent: 0x3a1a7a },
  energy:  { kr: '에너지파', base: 0x8a5cff, hi: 0xff8a2a, accent: 0xff5a1e },
  barrier: { kr: '육각 베리어', base: 0x7a3cff, hi: 0xff8a2a, accent: 0xff6a1a },
  shadow:  { kr: '그림자 잔상', base: 0x1a1030, hi: 0xb98cff, accent: 0x8a5cff },
  ice:     { kr: '얼음 가시', base: 0x5a7cff, hi: 0xb44dff, accent: 0xff8a2a },
  fire:    { kr: '화염 소용돌이', base: 0xff5a1e, hi: 0xff8a2a, accent: 0x8a5cff },
  heal:    { kr: '치유 빛', base: 0x3aa655, hi: 0xff8a2a, accent: 0x8a5cff },
};
const SKIN_BY_SKILL = { chain: 'chain', blackhole: 'vortex', sinkhole: 'vortex', voidgrip: 'vortex', runebeam: 'energy', barrier: 'barrier', shadow: 'shadow', frost: 'ice', fire: 'fire', firewave: 'fire', kon: 'fire', heal: 'heal' };
export function skinForSkill(key) { return FX_SKINS[SKIN_BY_SKILL[key]] || null; }
export function skinTone(key, fogHex = 0xcfe9f5) { const sk = skinForSkill(key); return sk ? paletteTone(sk.base, fogHex) : null; }
/* 🎨 팔레트 4톤: 어둠→기본→밝음→강조. 스킨마다 같은 순서로 써서 맵과 한 그림처럼. */
export function skinTones(key, fogHex = 0xcfe9f5) { const sk = skinForSkill(key); if (!sk) return null; return [blendHex(sk.base, 0x1a1030, 0.45), paletteTone(sk.base, fogHex), paletteTone(sk.hi, fogHex), paletteTone(sk.accent, fogHex)]; }
/* ✨ juicy 8단계 스키마: 모든 스킬 연출이 같은 순서를 따르게 하는 체크리스트 */
export const JUICY_STAGES = ['예고', '차징', '발사 팝', '궤적', '착탄 섬광', '파편·링', '히트스톱·반동', '잔상·소멸'];
