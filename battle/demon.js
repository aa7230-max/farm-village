/* 🕳️ 검정 구멍 마왕 — 사용자가 준 이미지의 실루엣(외눈·용암 균열 / 해골·촉수)만
   절차 지오메트리로 재해석. 원본 이미지·에셋은 쓰지 않음. 텍스처·모델 0, 공유 재질. */
export const DEMON_STAGES = {
  101: { n: 101, name: '용암 외눈 거인', em: '👁️', hpMul: 2.6, scale: 12.8, radius: 19, chestY: 40, eyeY: 71, height: 82 },   // v86 기존보다 10배
  102: { n: 102, name: '해골 촉수 마왕', em: '💀', hpMul: 3.4, scale: 14.2, radius: 22, chestY: 38, eyeY: 89, height: 92 },   // v86 기존보다 10배
};
export function isDemonStage(n) { return !!DEMON_STAGES[n]; }

export function createDemon(THREE, stage) {
  const info = DEMON_STAGES[stage] || DEMON_STAGES[101];
  const root = new THREE.Group(); root.name = 'demon-' + stage;
  const rock = new THREE.MeshStandardMaterial({ color: 0x1b1d24, roughness: .92, metalness: .12, flatShading: true });
  const rock2 = new THREE.MeshStandardMaterial({ color: 0x2a2d36, roughness: .88, metalness: .18, flatShading: true });
  const bone = new THREE.MeshStandardMaterial({ color: 0xd8cdb4, roughness: .82, flatShading: true });
  const lava = new THREE.MeshBasicMaterial({ color: 0xff5a18 });
  const lavaHot = new THREE.MeshBasicMaterial({ color: 0xffc23d });
  const dark = new THREE.MeshBasicMaterial({ color: 0x020208 });
  const chainM = new THREE.MeshStandardMaterial({ color: 0x555b66, roughness: .5, metalness: .75 });
  const S = (r, w = 10, h = 8) => new THREE.SphereGeometry(r, w, h);
  const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, parent = root) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); parent.add(m); return m;
  };
  const limb = (x0, y0, z0, x1, y1, z1, r, mat, parent = root) => {
    const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1);
    const d = b.clone().sub(a), len = d.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r * .78, r, len, 8), mat);
    m.position.copy(a).add(b).multiplyScalar(.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); parent.add(m); return m;
  };
  const spike = (x, y, z, len, r, rz, mat = rock2, parent = root) =>
    add(new THREE.ConeGeometry(r, len, 6), mat, x, y, z, 1, 1, 1, 0, 0, rz, parent);
  const eye = (y, r, parent = root) => {
    const g = new THREE.Group(); g.position.set(0, y, .62); parent.add(g);
    add(S(r * 1.35, 14, 10), lava, 0, 0, -.1, 1, 1, .45, 0, 0, 0, g);          // 불타는 테두리
    add(S(r, 16, 12), lavaHot, 0, 0, 0, 1, 1, .5, 0, 0, 0, g);                  // 눈알
    add(S(r * .34, 10, 8), dark, 0, 0, r * .42, .42, 1.25, .3, 0, 0, 0, g);     // 세로 동공
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2;                  // 불꽃 가시
      spike(Math.cos(a) * r * 1.45, Math.sin(a) * r * 1.45, -.15, r * .9, r * .22, a - Math.PI / 2, lava, g); }
    return g;
  };
  const cracks = (cx, cy, cz, spread, n = 7, parent = root) => {
    for (let i = 0; i < n; i++) {
      const a = i * 2.399, rr = spread * (0.35 + (i % 4) * .2);
      add(new THREE.BoxGeometry(.07, spread * .75, .05), i % 2 ? lava : lavaHot,
        cx + Math.cos(a) * rr, cy + Math.sin(a * 1.3) * spread * .55, cz, 1, 1, 1, 0, 0, a, parent);
    }
  };
  const chain = (x0, y0, x1, y1, sag = .7) => {
    for (let i = 0; i <= 9; i++) { const t = i / 9;
      add(new THREE.TorusGeometry(.17, .045, 6, 10), chainM,
        x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * sag, .78, 1, 1, 1, i % 2 ? Math.PI / 2 : 0, 0, .5);
    }
  };

  let eyeG, arms = [], tentacles = [];
  if (stage === 101) {
    /* 1스테이지: 어깨 넓은 용암 외눈 거인 — 검은 바위 몸 + 가시 갑옷 + 사슬 */
    add(S(1.55, 12, 9), rock, 0, 3.15, 0, 1.25, 1.05, .78);                    // 가슴
    add(S(1.05, 11, 8), rock2, 0, 1.95, .08, 1.02, 1.05, .72);                 // 배
    add(S(.95, 10, 8), rock, -1.85, 3.95, 0, 1, .95, .8);                      // 어깨
    add(S(.95, 10, 8), rock, 1.85, 3.95, 0, 1, .95, .8);
    for (const s of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(s * 2.05, 3.8, 0); root.add(arm); arms.push(arm);
      limb(0, 0, 0, s * .45, -1.55, .1, .52, rock, arm);                        // 위팔
      limb(s * .45, -1.55, .1, s * .62, -3.05, .3, .62, rock2, arm);            // 아래팔(굵게)
      add(S(.62, 10, 8), rock, s * .66, -3.45, .38, .9, 1.15, .9, 0, 0, 0, arm); // 주먹
      for (let f = 0; f < 4; f++) spike(s * .66 + (f - 1.5) * .3, -4.15, .55, .62, .13, Math.PI + (f - 1.5) * .22, rock2, arm); // 발톱
      spike(s * .3, -.5, -.2, 1.0, .2, s * -.9, rock2, arm);
      spike(s * .75, -2.1, -.25, 1.15, .22, s * -.8, rock2, arm);
      limb(s * .78, 1.35, 0, s * .92, .1, .05, .55, rock);                      // 다리
      add(S(.55, 9, 7), rock2, s * .95, -.32, .32, .95, .5, 1.45);              // 발
      for (let f = 0; f < 3; f++) spike(s * .95 + (f - 1) * .34, -.42, 1.05, .55, .14, 0, rock2).rotation.x = Math.PI / 2.25;
      for (let i = 0; i < 4; i++) spike(s * (1.25 + i * .34), 4.55 - i * .12, -.15, .95 - i * .1, .2, s * -.55); // 어깨 가시
    }
    add(new THREE.CylinderGeometry(1.12, 1.3, .8, 9), rock2, 0, 1.18, 0, 1, 1, .8); // 허리 갑옷
    spike(0, .62, .72, 1.05, .34, Math.PI);                                     // 앞 치마 갑옷
    eyeG = eye(4.95, .62);
    for (let i = 0; i < 9; i++) { const a = (i / 8 - .5) * 2.2;                  // 머리 둘레 가시 왕관
      spike(Math.sin(a) * 1.18, 4.95 + Math.cos(a) * .92, -.28, .85, .18, -a); }
    cracks(0, 3.2, 1.12, .95, 9); cracks(-1.85, 3.95, .72, .55, 5); cracks(1.85, 3.95, .72, .55, 5);
    cracks(0, 1.95, .78, .6, 6);
    chain(-1.55, 3.95, 1.35, 2.45, .55); chain(1.9, 2.6, 2.55, 1.2, .4);
  } else {
    /* 2스테이지: 해골 촉수 마왕 — 뿔 해골 + 갈비뼈 + 척추 목 + 촉수 다리 */
    const head = new THREE.Group(); head.position.set(0, 5.15, .15); root.add(head);
    add(S(.88, 14, 11), bone, 0, 0, 0, .92, 1.08, .95, 0, 0, 0, head);         // 두개골
    add(new THREE.BoxGeometry(.92, .55, .8), bone, 0, -.82, .18, 1, 1, 1, .12, 0, 0, head); // 턱
    for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(.11, .34, .08), bone, (i - 2.5) * .17, -.52, .62, 1, 1, 1, 0, 0, (i % 2 ? .08 : -.08), head); // 이빨
    add(S(.3, 10, 8), dark, -.42, -.18, .66, 1, 1.15, .4, 0, 0, 0, head);       // 빈 눈구멍
    add(S(.3, 10, 8), dark, .42, -.18, .66, 1, 1.15, .4, 0, 0, 0, head);
    eyeG = eye(.48, .5, head); eyeG.position.z = .72;                           // 이마 외눈
    for (const s of [-1, 1]) {                                                  // 굽은 뿔
      let px = s * .62, py = .72;
      for (let i = 0; i < 4; i++) { const nx = px + s * (.34 - i * .05), ny = py + .42;
        limb(px, py, -.05, nx, ny, -.12, .17 - i * .03, rock2, head); px = nx; py = ny; }
      spike(px, py + .28, -.12, .62, .11, s * -.28, rock2, head);
    }
    for (let i = 0; i < 7; i++) { const t = i / 6;                              // 척추 목(뒤로 굽음)
      add(new THREE.CylinderGeometry(.42 - t * .08, .46 - t * .08, .34, 8), bone,
        0, 4.35 - t * 1.55, -.15 - Math.sin(t * Math.PI) * .55, 1, 1, 1, .35, 0, 0);
      spike(0, 4.42 - t * 1.55, -.72 - Math.sin(t * Math.PI) * .55, .62, .13, 0, bone).rotation.x = -1.15;
    }
    add(S(1.25, 12, 9), rock, 0, 2.15, -.25, 1.18, 1.0, .82);                   // 몸통
    for (let i = 0; i < 5; i++) {                                               // 갈비뼈
      const rib = add(new THREE.TorusGeometry(1.02 - i * .09, .085, 6, 18, Math.PI * 1.25), bone,
        0, 2.95 - i * .42, .28, 1.12, 1, .8, .25, 0, Math.PI * .87);
      rib.rotation.x = .5;
    }
    add(new THREE.CylinderGeometry(.13, .13, 2.0, 7), bone, 0, 2.15, .78);      // 흉골
    cracks(0, 2.2, .72, .8, 7);
    for (const s of [-1, 1]) {                                                  // 어깨 갑옷+가시
      add(S(.72, 10, 8), rock2, s * 1.55, 2.95, -.1, 1, .8, .85);
      spike(s * 1.95, 3.45, -.2, .95, .19, s * -.7); spike(s * 1.6, 3.6, -.3, .8, .16, s * -.35);
    }
    for (let i = 0; i < 7; i++) {                                               // 촉수 다리(튜브 곡선)
      const a = (i / 6 - .5) * 2.5, sx = Math.sin(a) * 1.15, ex = Math.sin(a) * 3.15;
      const pts = [new THREE.Vector3(sx, 1.55, Math.cos(a) * .4 - .3),
        new THREE.Vector3(sx * 1.7, .55, Math.cos(a) * 1.15),
        new THREE.Vector3(ex, .12, Math.cos(a) * 1.9 + .35),
        new THREE.Vector3(ex * 1.08, .75 + (i % 3) * .38, Math.cos(a) * 2.15 + .8)];
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, .3, 7), rock);
      root.add(tube); tentacles.push(tube);
      for (let k = 1; k <= 3; k++) { const p = pts[0].clone().lerp(pts[2], k / 3.4);
        add(S(.13, 7, 6), lava, p.x, p.y + .24, p.z + .18); }                   // 촉수 빨판 불빛
      spike(pts[3].x, pts[3].y + .3, pts[3].z, .7, .15, Math.sin(a) * -.6, rock2); // 촉수 끝 갈고리
    }
    chain(-1.5, 2.9, 1.45, 1.7, .6);
  }

  /* 🕳️ 하늘 검정 구멍: 검은 원판 + 불타는 테 + 찢긴 파편 — 마왕 뒤 하늘에 고정 */
  const hole = new THREE.Group(); hole.name = 'black-hole';
  const disc = new THREE.Mesh(new THREE.CircleGeometry(7.2, 36), new THREE.MeshBasicMaterial({ color: 0x010105, side: THREE.DoubleSide }));
  hole.add(disc);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(7.2, .34, 8, 44), lava); hole.add(rim);
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(7.85, .13, 6, 44),
    new THREE.MeshBasicMaterial({ color: 0x8a5cff, transparent: true, opacity: .75 })); hole.add(rim2);
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, rr = 8.4 + (i % 3) * .9;
    const sh = new THREE.Mesh(new THREE.ConeGeometry(.55, 1.9, 5), rock2);
    sh.position.set(Math.cos(a) * rr, Math.sin(a) * rr, -.4); sh.rotation.z = a - Math.PI / 2; hole.add(sh); }

  root.scale.setScalar(info.scale);
  hole.scale.setScalar(7.2);   // v86 10배 마왕 뒤 검정 구멍도 거대하게
  let born = 0;
  return {
    info, group: root, hole,
    tick(t, dt, enemy, playerPos) {
      if (!born) born = t;
      const k = Math.min(1, (t - born) / 2.2), ease = 1 - Math.pow(1 - k, 3);   // 구멍에서 솟아오르기
      const bob = Math.sin(t * 1.15) * 1.1;
      root.position.set(enemy.pos.x, info.scale * .62 - (1 - ease) * info.scale * 5.6 + bob, enemy.pos.z);   // v86 발이 땅에 닿게 + 구멍/땅에서 거대하게 솟아올라요
      root.rotation.y = enemy.face || 0;
      root.visible = enemy.alive;
      const pulse = 1 + Math.sin(t * 5.2) * .09;
      if (eyeG) eyeG.scale.setScalar(pulse);
      arms.forEach((a, i) => { a.rotation.x = Math.sin(t * 1.4 + i * Math.PI) * .14; a.rotation.z = (i ? -1 : 1) * Math.sin(t * .9) * .07; });
      tentacles.forEach((tb, i) => { tb.rotation.y = Math.sin(t * 1.25 + i * 1.7) * .055; tb.position.y = Math.sin(t * 1.7 + i) * .07; });
      /* 구멍은 적 뒤쪽 하늘에 떠서 플레이어를 향해 열려 있어요 */
      const dx = enemy.pos.x - playerPos.x, dz = enemy.pos.z - playerPos.z, d = Math.hypot(dx, dz) || 1;
      hole.position.set(enemy.pos.x + dx / d * 58, 52 + Math.sin(t * .7) * 2.2, enemy.pos.z + dz / d * 58);   // v86 거대 구멍은 마왕 뒤 하늘 멀리
      hole.lookAt(playerPos.x, 24, playerPos.z);
      hole.rotation.z = t * .12;
      rim.scale.setScalar(1 + Math.sin(t * 3.1) * .025);
      hole.visible = true;
    },
  };
}
