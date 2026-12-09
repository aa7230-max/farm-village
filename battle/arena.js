/* ⚔️ 1:1 마법 배틀 — 배경 아키텍처 (소드 월드의 땅·하늘·나무·꽃·건물을 팜월드 에셋으로 다시 세운 것)
   ────────────────────────────────────────────────────────────────────────
   · 하늘: 하루 낮 하늘 텍스처 돔 + 해 + 구름 스프라이트 (farm-village assets/world)
   · 땅: 잔디 텍스처 + 투기장 돌바닥 + 경계 울타리
   · 나무·꽃·바위: 소드 월드처럼 길가에 촘촘히 심어요 (전부 합쳐 그려 가볍게)
   · 건물: 양 진영에 집·망루·성벽 — HP가 있고 부서져요. 집은 팜월드 GLB를 그대로 써요.
   three는 farm-village가 이미 불러 둔 전역 THREE를 씁니다. */

const ARENA_R = 14.5;        // 투기장 반지름(걸어 다닐 수 있는 곳)
const FIELD_R = 17.5;        // 건물까지 포함한 진영 반경
const rnd = (a, b) => a + Math.random() * (b - a);

export const BUILDING_DEFS = [
  { id: 'house_p', side: 'player', type: 'HOUSE', name: '내 집', x: -12.6, z: 13.4, hp: 260, model: 'house' },
  { id: 'tower_p', side: 'player', type: 'TOWER', name: '내 망루', x: 12.6, z: 13.4, hp: 210 },
  { id: 'wall_p', side: 'player', type: 'WALL', name: '내 성벽', x: 0, z: 20.0, hp: 340 },
  { id: 'house_e', side: 'enemy', type: 'HOUSE', name: '적의 집', x: 12.6, z: -13.4, hp: 260, model: 'house' },
  { id: 'tower_e', side: 'enemy', type: 'TOWER', name: '적의 망루', x: -12.6, z: -13.4, hp: 210 },
  { id: 'wall_e', side: 'enemy', type: 'WALL', name: '적의 성벽', x: 0, z: -20.0, hp: 340 },
];

function parseGLB(THREE, b64) {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Promise((res, rej) => {
    try { new THREE.GLTFLoader().parse(u.buffer, '', (g) => res(g.scene), rej); } catch (e) { rej(e); }
  });
}
function fitTo(THREE, obj, maxDim) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj), sz = new THREE.Vector3(), c = new THREE.Vector3();
  box.getSize(sz); box.getCenter(c);
  const m = Math.max(sz.x, sz.y, sz.z) || 1, s = maxDim / m;
  obj.scale.multiplyScalar(s);
  obj.position.set(-c.x * s, -box.min.y * s, -c.z * s);
  const g = new THREE.Group();
  g.add(obj);
  return g;
}

export function buildArena(THREE, opts = {}) {
  const group = new THREE.Group();
  const disposables = [];
  const loader = new THREE.TextureLoader();
  const tex = (file, repeat) => {
    const t = loader.load('assets/world/' + file);
    t.encoding = THREE.sRGBEncoding;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
    disposables.push(t);
    return t;
  };

  /* ── 하늘 ── */
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(150, 32, 18),
    new THREE.MeshBasicMaterial({ map: tex('day.webp'), side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  sky.renderOrder = -10;
  group.add(sky);

  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex('cloud.webp'), color: 0xfff3c0, transparent: true, opacity: 0.9,
    depthWrite: false, fog: false,
  }));
  sunSprite.position.set(-42, 46, -70);
  sunSprite.scale.set(26, 26, 1);
  group.add(sunSprite);

  const clouds = [];
  const cloudTex = tex('cloud.webp');
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cloudTex, transparent: true, depthWrite: false, opacity: rnd(0.55, 0.92),
    }));
    const w = rnd(12, 24);
    s.scale.set(w, w * 0.4, 1);
    s.position.set(rnd(-85, 85), rnd(32, 46), rnd(-80, 80));
    s.userData.v = rnd(0.25, 0.9);
    group.add(s);
    clouds.push(s);
  }

  /* ── 땅 ── */
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(300, 300),
    new THREE.MeshLambertMaterial({ map: tex('grass.webp', 40) }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // 투기장 돌바닥
  const plaza = new THREE.Mesh(
    new THREE.CircleGeometry(ARENA_R + 0.6, 64),
    new THREE.MeshLambertMaterial({ map: tex('stone_path.webp', 6), color: 0xdccfb4 }),
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = 0.012;
  plaza.receiveShadow = true;
  group.add(plaza);

  // 진영 경계선: 가운데 흰 줄 + 양쪽 색 띠
  const lineMat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, depthWrite: false });
  const mid = new THREE.Mesh(new THREE.PlaneGeometry(2 * FIELD_R, 0.34), lineMat(0xffffff));
  mid.rotation.x = -Math.PI / 2; mid.position.y = 0.02;
  group.add(mid);
  const bandP = new THREE.Mesh(new THREE.PlaneGeometry(2 * FIELD_R, 1.6), lineMat(0x7fd0ff));
  bandP.rotation.x = -Math.PI / 2; bandP.position.set(0, 0.018, 2.2);
  group.add(bandP);
  const bandE = new THREE.Mesh(new THREE.PlaneGeometry(2 * FIELD_R, 1.6), lineMat(0xff9f9f));
  bandE.rotation.x = -Math.PI / 2; bandE.position.set(0, 0.018, -2.2);
  group.add(bandE);

  /* ── 나무·꽃·바위 (소드 월드의 들판 느낌) ── */
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x8a5f3c });
  const leafMats = [0x4f9243, 0x6bb35a, 0x3f7a38, 0x84c96a].map((c) => new THREE.MeshLambertMaterial({ color: c }));
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.5, 6);
  const leafGeo = new THREE.IcosahedronGeometry(1.15, 0);
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + rnd(-0.08, 0.08);
    const r = rnd(FIELD_R + 3.5, FIELD_R + 12);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 0.75;
    trunk.castShadow = true;
    t.add(trunk);
    const n = 2 + (i % 2);
    for (let k = 0; k < n; k++) {
      const leaf = new THREE.Mesh(leafGeo, leafMats[(i + k) % leafMats.length]);
      leaf.position.set(rnd(-0.6, 0.6), 1.7 + k * 0.55, rnd(-0.6, 0.6));
      leaf.scale.setScalar(rnd(0.8, 1.25));
      leaf.castShadow = true;
      t.add(leaf);
    }
    t.position.set(x, 0, z);
    t.rotation.y = rnd(0, Math.PI * 2);
    t.scale.setScalar(rnd(0.85, 1.35));
    group.add(t);
  }

  const flowerGeo = new THREE.CircleGeometry(0.13, 6);
  const flowerMats = [0xffd34d, 0xff8fb8, 0xffffff, 0xb99cff, 0xff9f5a].map((c) =>
    new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
  const flowerPos = [];
  for (let i = 0; i < 170; i++) {
    const a = rnd(0, Math.PI * 2), r = Math.sqrt(Math.random()) * (FIELD_R + 11);
    if (r < ARENA_R + 1.6 && Math.abs(Math.sin(a) * r) < 6) continue;
    flowerPos.push([Math.cos(a) * r, Math.sin(a) * r, i % flowerMats.length]);
  }
  flowerPos.forEach(([x, z, m]) => {
    const f = new THREE.Mesh(flowerGeo, flowerMats[m]);
    f.position.set(x, 0.05, z);
    f.rotation.x = -Math.PI / 2 + rnd(-0.2, 0.2);
    group.add(f);
  });

  const rockGeo = new THREE.DodecahedronGeometry(0.55, 0);
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x9aa0a6 });
  for (let i = 0; i < 16; i++) {
    const a = rnd(0, Math.PI * 2), r = rnd(ARENA_R + 2, FIELD_R + 9);
    const rk = new THREE.Mesh(rockGeo, rockMat);
    rk.position.set(Math.cos(a) * r, 0.22, Math.sin(a) * r);
    rk.scale.set(rnd(0.5, 1.3), rnd(0.4, 0.9), rnd(0.5, 1.3));
    rk.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
    rk.castShadow = true;
    group.add(rk);
  }

  /* ── 조명 ── */
  const hemi = new THREE.HemisphereLight(0xdff3ff, 0x6b8f4a, 0.9);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2d6, 1.05);
  sun.position.set(-14, 26, -10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 90 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0006;
  group.add(sun);

  /* ── 건물 ── */
  const buildings = [];
  const wallTex = tex('stone_path.webp', 2.2);
  wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
  const stoneMat = new THREE.MeshLambertMaterial({ map: wallTex, color: 0xd8d0c0 });
  const stoneDark = new THREE.MeshLambertMaterial({ map: wallTex, color: 0xa89a84 });
  const roofMat = (side) => new THREE.MeshLambertMaterial({ color: side === 'player' ? 0x5f8fd8 : 0xd06a5a });
  const flagMat = (side) => new THREE.MeshLambertMaterial({ color: side === 'player' ? 0x7fd0ff : 0xff8f8f });

  function buildTower(side) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.5, 4.2, 8), stoneMat);
    body.position.y = 2.1; body.castShadow = true; body.receiveShadow = true;
    g.add(body);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.36, 8), stoneDark);
    top.position.y = 4.35;
    g.add(top);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.9, 8), roofMat(side));
    roof.position.y = 5.4; roof.castShadow = true;
    g.add(roof);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 5), stoneDark);
    pole.position.y = 7.1; g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.85), flagMat(side));
    flag.position.set(0.78, 7.9, 0); flag.rotation.y = Math.PI / 2;
    g.add(flag);
    return g;
  }
  function buildWall(side) {
    const g = new THREE.Group();
    const n = 3;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 3.1;
      const b = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.3, 0.9), stoneMat);
      b.position.set(x, 1.15, 0); b.castShadow = true; b.receiveShadow = true;
      g.add(b);
      // 성벽 위 크레넬
      for (let k = -1; k <= 1; k++) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.55, 0.9), stoneDark);
        c.position.set(x + k * 0.95, 2.55, 0);
        g.add(c);
      }
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55), flagMat(side));
      flag.position.set(x, 3.05, 0.02);
      g.add(flag);
    }
    return g;
  }
  function buildHouseFallback(side) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 3.0), new THREE.MeshLambertMaterial({ color: 0xfff1d4 }));
    b.position.y = 1.1; b.castShadow = true; b.receiveShadow = true;
    g.add(b);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.7, 1.8, 4), roofMat(side));
    roof.position.y = 3.0; roof.rotation.y = Math.PI / 4; roof.castShadow = true;
    g.add(roof);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.4), new THREE.MeshLambertMaterial({ color: 0x8a5f3c }));
    door.position.set(0, 0.7, 1.52);
    g.add(door);
    return g;
  }

  const ready = [];
  const houseModel = window.VILLAGE_GLB && window.VILLAGE_GLB.house_a && THREE.GLTFLoader
    ? parseGLB(THREE, window.VILLAGE_GLB.house_a).then((o) => fitTo(THREE, o, 3.4)).catch(() => null)
    : Promise.resolve(null);
  ready.push(houseModel);

  const built = Promise.all(ready).then(([house]) => {
    for (const def of BUILDING_DEFS) {
      let mesh;
      if (def.type === 'TOWER') mesh = buildTower(def.side);
      else if (def.type === 'WALL') mesh = buildWall(def.side);
      else mesh = house ? house.clone(true) : buildHouseFallback(def.side);
      mesh.position.set(def.x, 0, def.z);
      if (def.type === 'WALL') mesh.rotation.y = 0;
      group.add(mesh);
      const b = {
        ...def,
        mesh,
        max: def.hp,
        alive: true,
        baseY: 0,
        hitFlash: 0,
        pos: new THREE.Vector3(def.x, def.type === 'WALL' ? 1.3 : 1.8, def.z),
      };
      buildings.push(b);
    }
    return { group, buildings, ARENA_R, FIELD_R };
  });

  /* ── 매 프레임: 구름 흐름 + 피격 흔들림 ── */
  function update(dt) {
    for (const c of clouds) {
      c.position.x += c.userData.v * dt;
      if (c.position.x > 100) c.position.x = -100;
    }
    for (const b of buildings) {
      if (b.hitFlash > 0) {
        b.hitFlash = Math.max(0, b.hitFlash - dt * 3);
        const s = b.hitFlash;
        b.mesh.position.x = b.x + Math.sin(performance.now() / 22) * 0.16 * s;
        b.mesh.position.z = b.z + Math.cos(performance.now() / 26) * 0.1 * s;
        b.mesh.rotation.z = Math.sin(performance.now() / 30) * 0.035 * s;
      } else if (b.mesh.position.x !== b.x || b.mesh.rotation.z !== 0) {
        b.mesh.position.x = b.x; b.mesh.position.z = b.z; b.mesh.rotation.z = 0;
      }
    }
  }

  function dispose() {
    group.traverse((o) => {
      if (o.isMesh || o.isSprite) {
        if (o.geometry) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => { if (m) { if (m.map && !disposables.includes(m.map)) m.map.dispose(); m.dispose(); } });
      }
    });
    disposables.forEach((t) => t.dispose && t.dispose());
  }

  return built.then((res) => ({ ...res, update, dispose, sky, sun, hemi }));
}
