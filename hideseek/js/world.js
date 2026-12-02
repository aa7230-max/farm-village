/* POCKET VILLAGE — a bright, cozy village: lawn, dirt paths, pond, cottage, forest. */
(function () {
  'use strict';
  const AGP = (window.AGP = window.AGP || {});
  const U = AGP.U;

  const WORLD = {
    name: '포켓 빌리지',
    size: 62,
    plaza: { x: 0, z: 6, r: 6.4 },
    house: { x: -21, z: -16 },
    pond: { x: 29, z: -14, rx: 15, rz: 11 },
    beacons: [
      { id: 'b1', x: 8, z: 10, label: '광장 봉인석' },
      { id: 'b2', x: 26, z: 2, label: '연못 봉인석' },
      { id: 'b3', x: -12, z: 24, label: '숲길 봉인석' }
    ],
    zones: [
      { id: 'meadow', name: '꽃밭 언덕', x: -14, z: 8, r: 12, elements: ['grass', 'fire', 'electric'] },
      { id: 'pond', name: '연못가', x: 31, z: -13, r: 12, elements: ['water', 'grass'] },
      { id: 'forest', name: '숲 가장자리', x: -26, z: 26, r: 14, elements: ['dark', 'grass', 'electric'] },
      { id: 'bush', name: '풀숲 모험길', x: 16, z: 26, r: 11, elements: ['electric', 'fire', 'dark'] },
      { id: 'plaza', name: '마을 광장', x: 0, z: 4, r: 9, elements: ['fire', 'water', 'grass'] }
    ],
    bossArena: { x: 0, z: 34, r: 10 }
  };
  AGP.VILLAGE = WORLD;

  function lam(color) { return new THREE.MeshLambertMaterial({ color: color }); }

  class World {
    constructor(scene, renderer) {
      this.scene = scene;
      this.renderer = renderer;
      this.zones = WORLD.zones;
      this.beaconObjects = [];
      this.signMeshes = [];
      this.leafMats = [];
      this.time = 0;
      this.alert = false;
      this.tod = 'day';
      this.rng = U.mulberry(20270109);
      this.cur = {
        topC: new THREE.Color(0x5fb8f0), midC: new THREE.Color(0xa8dcff), horizonC: new THREE.Color(0xe8f6ff),
        sunC: new THREE.Color(0xfff4d8), fogC: new THREE.Color(0xdff0ff)
      };
    }

    build() {
      const scene = this.scene;
      scene.background = new THREE.Color(0xa8dcff);
      scene.fog = new THREE.Fog(0xcfeec0, 70, 170);
      this._sky();
      this._lights();
      this._ground();
      this._paths();
      this._trees();
      this._flowers();
      this._house();
      this._pond();
      this._props();
      this._beacons();
      this._rift();
      this._board();
      return this;
    }

    /* ---------------- light & sky ---------------- */
    _lights() {
      const hemi = new THREE.HemisphereLight(0xd8f0ff, 0x7aa05f, 1.5);
      this.scene.add(hemi);
      this.hemi = hemi;
      const sun = new THREE.DirectionalLight(0xfff2cf, 2.5);
      sun.position.set(-38, 62, 30);
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.near = 1;
      sun.shadow.camera.far = 180;
      sun.shadow.camera.left = -46;
      sun.shadow.camera.right = 46;
      sun.shadow.camera.top = 46;
      sun.shadow.camera.bottom = -46;
      sun.shadow.bias = -0.0006;
      sun.shadow.normalBias = 0.04;
      this.scene.add(sun);
      this.scene.add(sun.target);
      this.sun = sun;
      const fill = new THREE.DirectionalLight(0xcfe8ff, 0.35);
      fill.position.set(30, 20, -30);
      this.scene.add(fill);
      this.fill = fill;
    }

    _sky() {
      const geo = new THREE.SphereGeometry(520, 32, 18);
      const m = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color(0x4aa8e8) },
          uMid: { value: new THREE.Color(0x9fd4ff) },
          uBottom: { value: new THREE.Color(0xf2fbff) }
        },
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `varying vec3 vDir; uniform vec3 uTop,uMid,uBottom;
          void main(){ float h = clamp(vDir.y, -0.2, 1.0);
            vec3 c = mix(uBottom, uMid, smoothstep(-0.05, 0.25, h));
            c = mix(c, uTop, smoothstep(0.2, 0.85, h));
            gl_FragColor = vec4(pow(c, vec3(0.4545)), 1.0); }`
      });
      const sky = new THREE.Mesh(geo, m);
      sky.renderOrder = -1000;
      sky.frustumCulled = false;
      this.scene.add(sky);
      this.sky = sky;

      // soft clouds
      const tex = U.canvas(256, 128, (ctx) => {
        for (let i = 0; i < 26; i++) {
          const x = 30 + Math.random() * 196, y = 50 + Math.random() * 50, r = 18 + Math.random() * 34;
          const g = ctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, 'rgba(255,255,255,0.9)');
          g.addColorStop(0.6, 'rgba(255,255,255,0.45)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
        }
      });
      const ctex = new THREE.CanvasTexture(tex);
      ctex.colorSpace = THREE.SRGBColorSpace;
      this.cloudMat = new THREE.MeshBasicMaterial({ map: ctex, transparent: true, depthWrite: false, opacity: 0.9, fog: false });
      this.clouds = new THREE.Group();
      for (let i = 0; i < 8; i++) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(120, 60), this.cloudMat);
        const a = (i / 8) * Math.PI * 2;
        p.position.set(Math.cos(a) * 300, 90 + (i % 3) * 26, Math.sin(a) * 300);
        p.lookAt(0, 40, 0);
        this.clouds.add(p);
      }
      this.scene.add(this.clouds);
    }

    /* ---------------- ground & paths ---------------- */
    _ground() {
      const tile = 512, cv = U.canvas(tile, tile, (ctx) => {
        ctx.fillStyle = '#67c04a'; ctx.fillRect(0, 0, tile, tile);
        for (let i = 0; i < 5200; i++) {
          const g = 175 + Math.random() * 55, r = 80 + Math.random() * 45;
          ctx.fillStyle = `rgba(${r | 0},${g | 0},${70 + Math.random() * 40 | 0},${0.18 + Math.random() * 0.3})`;
          const x = Math.random() * tile, y = Math.random() * tile;
          ctx.fillRect(x, y, 2 + Math.random() * 3, 3 + Math.random() * 4);
        }
        for (let i = 0; i < 26; i++) {
          ctx.fillStyle = `rgba(${Math.random() < 0.5 ? '120,200,80' : '80,160,60'},${0.12 + Math.random() * 0.16})`;
          ctx.beginPath(); ctx.ellipse(Math.random() * tile, Math.random() * tile, 20 + Math.random() * 40, 14 + Math.random() * 26, Math.random() * 3, 0, 6.283); ctx.fill();
        }
        for (let i = 0; i < 90; i++) {
          ctx.strokeStyle = 'rgba(70,140,60,0.35)'; ctx.lineWidth = 1.5;
          const x = Math.random() * tile, y = Math.random() * tile;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 3, y - 5, x + 1, y - 9); ctx.stroke();
        }
      });
      const grassTex = U.texture(cv, { repeat: [26, 26] });
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshLambertMaterial({ map: grassTex, color: 0xffffff }));
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      this.scene.add(ground);

      // subtle darker lawn patches for depth
      const patchMat = new THREE.MeshLambertMaterial({ color: 0x86d45e, transparent: true, opacity: 0.45 });
      for (let i = 0; i < 14; i++) {
        const r = 4 + Math.random() * 9;
        const p = new THREE.Mesh(new THREE.CircleGeometry(r, 18), patchMat);
        p.rotation.x = -Math.PI / 2;
        const a = Math.random() * Math.PI * 2, d = 14 + Math.random() * 34;
        p.position.set(Math.cos(a) * d, 0.02, Math.sin(a) * d);
        this.scene.add(p);
      }
    }

    _dirtTexture() {
      const cv = U.canvas(256, 256, (ctx) => {
        ctx.fillStyle = '#d2a46a'; ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 2600; i++) {
          const v = 170 + Math.random() * 60;
          ctx.fillStyle = `rgba(${v},${v - 30},${v - 70},${0.2 + Math.random() * 0.4})`;
          ctx.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 3, 2 + Math.random() * 3);
        }
        for (let i = 0; i < 40; i++) {
          ctx.fillStyle = 'rgba(170,140,100,0.18)';
          ctx.beginPath(); ctx.arc(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 9, 0, 6.283); ctx.fill();
        }
        for (let i = 0; i < 120; i++) {
          ctx.fillStyle = 'rgba(120,95,60,0.25)';
          ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
        }
      });
      return U.texture(cv, { repeat: [6, 6] });
    }

    _paths() {
      const tex = this._dirtTexture();
      const mat = new THREE.MeshLambertMaterial({ map: tex, color: 0xf0c890, polygonOffset: true, polygonOffsetFactor: -1 });
      // soft-edged dirt road built from quads + round caps
      const segs = [
        [0, 6, 0, -14, 4.2], [0, -14, -8, -16, 3.6], [-8, -16, -21, -16, 3.6],
        [0, 6, 0, 22, 4.2], [0, 22, 14, 26, 3.8], [0, 22, 0, 30, 4.6],
        [0, 6, 16, 6, 4.0], [16, 6, 26, 2, 3.8],
        [0, 6, -14, 8, 4.0], [-14, 8, -26, 18, 3.8],
        [0, 6, 4, 3, 0]
      ];
      const group = new THREE.Group();
      const items = [];
      segs.forEach(([x1, z1, x2, z2, w]) => {
        const dx = x2 - x1, dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.01) return;
        const ang = Math.atan2(dx, dz);
        items.push({
          geo: new THREE.BoxGeometry(w, 0.07, len + w * 0.7),
          matrix: new THREE.Matrix4().makeRotationY(ang).setPosition((x1 + x2) / 2, 0.035, (z1 + z2) / 2)
        });
        for (const [px, pz] of [[x1, z1], [x2, z2]]) {
          items.push({ geo: new THREE.CylinderGeometry(w / 2, w / 2, 0.07, 18), matrix: new THREE.Matrix4().makeTranslation(px, 0.035, pz) });
        }
      });
      const road = new THREE.Mesh(U.mergeGeoms(items), mat);
      road.receiveShadow = true;
      group.add(road);
      // ragged grass lip so the road edge looks hand painted, not cut
      const lip = [];
      segs.forEach(([x1, z1, x2, z2, w]) => {
        const len = Math.hypot(x2 - x1, z2 - z1);
        if (len < 0.01) return;
        const nx = -(z2 - z1) / len, nz = (x2 - x1) / len;
        for (let d = 0; d < len; d += 0.55) {
          const t = d / len, cx = x1 + (x2 - x1) * t, cz = z1 + (z2 - z1) * t;
          for (const side of [-1, 1]) {
            const off = w / 2 + (Math.random() - 0.5) * 0.25;
            lip.push({ x: cx + nx * off * side, z: cz + nz * off * side, s: 0.6 + Math.random() * 0.6, r: Math.random() * 6 });
          }
        }
      });
      const lipMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(0.16, 0.34, 4), new THREE.MeshLambertMaterial({ color: 0x5cb444 }), lip.length);
      const ld = new THREE.Object3D();
      lip.forEach((l, i) => { ld.position.set(l.x, 0.12 * l.s, l.z); ld.scale.set(l.s, l.s, l.s); ld.rotation.set(0, l.r, 0); ld.updateMatrix(); lipMesh.setMatrixAt(i, ld.matrix); });
      group.add(lipMesh);
      this.scene.add(group);

      // village square: warm stone tiles
      const plazaTex = U.canvas(512, 512, (ctx) => {
        ctx.fillStyle = '#e8d3b0'; ctx.fillRect(0, 0, 512, 512);
        const tile = 64;
        for (let y = 0; y < 512; y += tile) {
          for (let x = 0; x < 512; x += tile) {
            const warm = ((x / tile + y / tile) % 2 === 0);
            ctx.fillStyle = warm ? '#eed9b6' : '#e2caa4';
            ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
            ctx.fillStyle = 'rgba(255,255,255,0.18)';
            ctx.fillRect(x + 2, y + 2, tile - 4, 3);
          }
        }
        for (let i = 0; i < 700; i++) {
          ctx.fillStyle = `rgba(160,130,95,${0.06 + Math.random() * 0.12})`;
          ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
        }
      });
      const plaza = new THREE.Mesh(new THREE.CircleGeometry(WORLD.plaza.r, 44), new THREE.MeshLambertMaterial({ map: U.texture(plazaTex), color: 0xfff6e6 }));
      plaza.rotation.x = -Math.PI / 2;
      plaza.position.set(WORLD.plaza.x, 0.045, WORLD.plaza.z);
      plaza.receiveShadow = true;
      this.scene.add(plaza);

      const plazaRim = new THREE.Mesh(new THREE.RingGeometry(WORLD.plaza.r - 0.35, WORLD.plaza.r + 0.25, 44), new THREE.MeshLambertMaterial({ color: 0xbf9a70 }));
      plazaRim.rotation.x = -Math.PI / 2;
      plazaRim.position.set(WORLD.plaza.x, 0.05, WORLD.plaza.z);
      this.scene.add(plazaRim);

      // flower pots around the square
      const potMat = new THREE.MeshLambertMaterial({ color: 0xd98c6a });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        const x = WORLD.plaza.x + Math.cos(a) * (WORLD.plaza.r - 1.1);
        const z = WORLD.plaza.z + Math.sin(a) * (WORLD.plaza.r - 1.1);
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.28, 0.5, 10), potMat);
        pot.position.set(x, 0.25, z);
        pot.castShadow = true;
        this.scene.add(pot);
        const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), new THREE.MeshLambertMaterial({ color: i % 2 ? 0xff9fb4 : 0xffd166 }));
        bloom.position.set(x, 0.62, z);
        bloom.scale.set(1, 0.7, 1);
        this.scene.add(bloom);
        AGP.addCollider(x - 0.4, x + 0.4, z - 0.4, z + 0.4);
      }
    }

    /* ---------------- trees ---------------- */
    _trees() {
      const rng = this.rng;
      const trees = [];
      const arena = WORLD.bossArena;
      const clear = (x, z) => Math.hypot(x - arena.x, z - arena.z) < 11;
      // forest ring
      for (let i = 0; i < 86; i++) {
        const a = (i / 86) * Math.PI * 2 + rng() * 0.06;
        const rad = 34 + rng() * 20;
        const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
        if (z < -30 && Math.abs(x - 29) < 18) continue; // keep the pond open
        if (clear(x, z)) continue;
        trees.push({ x, z, s: 0.9 + rng() * 0.5 });
      }
      // framing trees around the village green (kept clear of the walking lanes camera)
      [[-9, -4], [9, -6], [-16, 2], [17, -2], [-6, 18], [8, 20], [-24, 6], [24, 14],
       [-12, -8], [13, 10], [-20, 14], [21, -8], [-4, -22], [5, -24], [26, -2], [-26, -2]].forEach(([x, z]) => {
        if (clear(x, z)) return;
        trees.push({ x, z, s: 0.8 + rng() * 0.3 });
      });
      // clumps inside
      const clumps = [[-34, 4, 5], [30, 24, 6], [-8, 34, 5], [40, 4, 4], [-30, -34, 5], [12, -32, 6]];
      clumps.forEach(([cx, cz, n]) => {
        for (let i = 0; i < n; i++) {
          const a = rng() * Math.PI * 2, r = rng() * 8;
          const tx = cx + Math.cos(a) * r, tz = cz + Math.sin(a) * r;
          if (clear(tx, tz)) continue;
          trees.push({ x: tx, z: tz, s: 0.85 + rng() * 0.45 });
        }
      });
      this.treePositions = trees;
      const dummy = new THREE.Object3D();
      const trunkMesh = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.34, 0.52, 1.9, 8),
        new THREE.MeshLambertMaterial({ color: 0x9a6236 }), trees.length);
      // storybook pines: three soft tiers, dark at the bottom, sunlit at the top
      const tierGeo = new THREE.ConeGeometry(1, 1, 10, 1);
      tierGeo.translate(0, 0.5, 0);
      const tierColors = [0x2e7d3a, 0x3f9a45, 0x5bb552];
      const tiers = tierColors.map((c) => new THREE.InstancedMesh(tierGeo, new THREE.MeshLambertMaterial({ color: c, flatShading: true }), trees.length));
      const tierShape = [[1.75, 1.7, 1.2], [1.35, 1.5, 2.25], [0.9, 1.35, 3.2]]; // radius, height, base y
      trees.forEach((t, i) => {
        const s = t.s;
        dummy.position.set(t.x, 0.95 * s, t.z);
        dummy.rotation.set(0, rng() * 6, 0);
        dummy.scale.set(s * 1.2, s, s * 1.2);
        dummy.updateMatrix(); trunkMesh.setMatrixAt(i, dummy.matrix);
        const spin = rng() * 6;
        tierShape.forEach(([r, h, y], k) => {
          dummy.position.set(t.x, y * s, t.z);
          dummy.scale.set(r * s, h * s, r * s);
          dummy.rotation.set(0, spin + k * 0.4, 0);
          dummy.updateMatrix(); tiers[k].setMatrixAt(i, dummy.matrix);
        });
      });
      trunkMesh.castShadow = true; trunkMesh.receiveShadow = true;
      this.scene.add(trunkMesh);
      tiers.forEach((m) => { m.castShadow = true; this.scene.add(m); });
      this.leafMats = tiers.map((m) => m.material);

      // tree colliders (trunks only)
      trees.forEach((t) => AGP.addCollider(t.x - 0.5 * t.s, t.x + 0.5 * t.s, t.z - 0.5 * t.s, t.z + 0.5 * t.s));
    }

    /* ---------------- flowers & grass tufts ---------------- */
    _flowers() {
      const rng = this.rng;
      const dummy = new THREE.Object3D();
      const clusters = [];
      for (let i = 0; i < 34; i++) {
        const a = rng() * Math.PI * 2, d = 10 + rng() * 34;
        clusters.push({ x: Math.cos(a) * d, z: Math.sin(a) * d });
      }
      clusters.push({ x: -16, z: 12 }, { x: -12, z: 14 }, { x: 12, z: -4 }, { x: 22, z: 12 });
      for (let x = -18; x <= -6; x += 4) clusters.push({ x, z: -13.2 });
      const colors = [0xff5f8a, 0xffd23f, 0xffffff, 0xb07cff, 0xff7a3c, 0x6fb8ff, 0xff3b3b];
      const heads = [];
      const stems = [];
      clusters.forEach((c) => {
        const n = 9 + Math.floor(rng() * 8);
        for (let i = 0; i < n; i++) {
          const a = rng() * Math.PI * 2, r = rng() * 2.6;
          const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
          const h = 0.3 + rng() * 0.22;
          heads.push({ x, z, h, c: colors[Math.floor(rng() * colors.length)] });
        }
      });
      const headGroup = {};
      heads.forEach((f) => { (headGroup[f.c] = headGroup[f.c] || []).push(f); });
      Object.keys(headGroup).forEach((col) => {
        const list = headGroup[col];
        const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 7, 5), new THREE.MeshLambertMaterial({ color: Number(col) }), list.length);
        list.forEach((f, i) => {
          dummy.position.set(f.x, f.h, f.z);
          dummy.scale.set(1, 0.75, 1);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        });
        this.scene.add(mesh);
      });
      const stemMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 4), new THREE.MeshLambertMaterial({ color: 0x3f8a3a }), heads.length);
      heads.forEach((f, i) => {
        dummy.position.set(f.x, 0.15, f.z);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        stemMesh.setMatrixAt(i, dummy.matrix);
      });
      this.scene.add(stemMesh);
      // leafy mound under every flower cluster
      const mound = new THREE.InstancedMesh(new THREE.SphereGeometry(0.9, 9, 6), new THREE.MeshLambertMaterial({ color: 0x4fae3f, flatShading: true }), clusters.length);
      clusters.forEach((c, i) => {
        dummy.position.set(c.x, 0.05, c.z);
        dummy.scale.set(1.6 + rng() * 0.8, 0.28, 1.6 + rng() * 0.8);
        dummy.rotation.set(0, rng() * 6, 0);
        dummy.updateMatrix();
        mound.setMatrixAt(i, dummy.matrix);
      });
      this.scene.add(mound);
      this._reeds();

      // grass tufts
      const tufts = [];
      for (let i = 0; i < 260; i++) {
        const a = rng() * Math.PI * 2, d = 6 + rng() * 44;
        tufts.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, s: 0.6 + rng() * 0.8, r: rng() * 3 });
      }
      const tuftMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(0.12, 0.42, 3, 1, true), new THREE.MeshLambertMaterial({ color: 0x5fae4f, side: THREE.DoubleSide }), tufts.length);
      tufts.forEach((t, i) => {
        dummy.position.set(t.x, 0.2 * t.s, t.z);
        dummy.scale.set(t.s, t.s, t.s);
        dummy.rotation.set(0, t.r, 0);
        dummy.updateMatrix();
        tuftMesh.setMatrixAt(i, dummy.matrix);
      });
      this.scene.add(tuftMesh);

      // round bushes for a fuller, cozy map
      const bushes = [];
      for (let i = 0; i < 34; i++) {
        const a = rng() * Math.PI * 2, d = 12 + rng() * 32;
        bushes.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, s: 0.5 + rng() * 0.35 });
      }
      [[-7, 10], [7, 12], [-11, 2], [12, 6], [-18, -6], [20, -2], [-4, 24], [10, 22]].forEach(([x, z]) => bushes.push({ x, z, s: 0.62 }));
      const bushMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.75, 10, 8), new THREE.MeshLambertMaterial({ color: 0x62b452, flatShading: true }), bushes.length);
      bushes.forEach((b, i) => {
        dummy.position.set(b.x, 0.55 * b.s, b.z);
        dummy.scale.set(b.s, b.s * 0.85, b.s);
        dummy.rotation.set(0, rng() * 6, 0);
        dummy.updateMatrix();
        bushMesh.setMatrixAt(i, dummy.matrix);
      });
      bushMesh.castShadow = true;
      this.scene.add(bushMesh);

      // stone pebbles along paths
      const pebbles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 6, 4), new THREE.MeshLambertMaterial({ color: 0xbfb6a4 }), 60);
      for (let i = 0; i < 60; i++) {
        const a = rng() * Math.PI * 2, d = 8 + rng() * 30;
        dummy.position.set(Math.cos(a) * d, 0.06, Math.sin(a) * d);
        dummy.scale.set(1 + rng(), 0.6, 1 + rng());
        dummy.rotation.set(0, rng() * 6, 0);
        dummy.updateMatrix();
        pebbles.setMatrixAt(i, dummy.matrix);
      }
      this.scene.add(pebbles);
    }

    /* ---------------- golden tall-grass rows (where wild pets hide) ---------------- */
    _reeds() {
      const rows = [[-6, -27, 16, -27], [8, 17, 24, 17], [-30, -6, -30, 10], [34, 10, 34, 24], [-22, 30, -12, 34]];
      const blades = [];
      rows.forEach(([x1, z1, x2, z2]) => {
        const len = Math.hypot(x2 - x1, z2 - z1);
        for (let d = 0; d <= len; d += 0.22) {
          const t = d / len;
          for (let k = 0; k < 3; k++) {
            blades.push({
              x: x1 + (x2 - x1) * t + (Math.random() - 0.5) * 0.5,
              z: z1 + (z2 - z1) * t + (Math.random() - 0.5) * 0.9,
              h: 0.7 + Math.random() * 0.5, lean: (Math.random() - 0.5) * 0.35, r: Math.random() * 6,
              c: Math.random() < 0.55 ? 0 : 1
            });
          }
        }
      });
      const geo = new THREE.ConeGeometry(0.07, 1, 3, 1);
      geo.translate(0, 0.5, 0);
      const mats = [new THREE.MeshLambertMaterial({ color: 0xf0a23a }), new THREE.MeshLambertMaterial({ color: 0xffcf4d })];
      const meshes = mats.map((m, ci) => new THREE.InstancedMesh(geo, m, blades.filter((b) => b.c === ci).length));
      const counts = [0, 0];
      const dummy = new THREE.Object3D();
      blades.forEach((b) => {
        dummy.position.set(b.x, 0, b.z);
        dummy.rotation.set(b.lean, b.r, b.lean * 0.5);
        dummy.scale.set(1, b.h, 1);
        dummy.updateMatrix();
        meshes[b.c].setMatrixAt(counts[b.c]++, dummy.matrix);
      });
      meshes.forEach((m) => { m.castShadow = true; this.scene.add(m); });
      this.reedRows = rows;
    }

    /* ---------------- cottage & mailbox ---------------- */
    _house() {
      const g = new THREE.Group();
      g.position.set(WORLD.house.x, 0, WORLD.house.z);
      const wall = lam(0xfff1dd);
      const wallDark = lam(0xf2dfc4);
      const roof = lam(0xef7e7e);
      const roofDark = lam(0xd86468);
      const wood = lam(0x9a6a44);
      const glass = new THREE.MeshLambertMaterial({ color: 0xbfe9ff, emissive: 0x2a4a5a, emissiveIntensity: 0.2 });

      const base = new THREE.Mesh(new THREE.BoxGeometry(9, 4.2, 7.4), wall);
      base.position.y = 2.1; base.castShadow = true; base.receiveShadow = true;
      g.add(base);
      // gable roof
      const r1 = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.5, 4.6), roof);
      r1.position.set(0, 5.3, 2.0); r1.rotation.x = -0.62; r1.castShadow = true;
      g.add(r1);
      const r2 = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.5, 4.6), roof);
      r2.position.set(0, 5.3, -2.0); r2.rotation.x = 0.62; r2.castShadow = true;
      g.add(r2);
      const gableFront = new THREE.Mesh(new THREE.BoxGeometry(9, 2.2, 0.3), wall);
      gableFront.position.set(0, 4.9, 3.6);
      g.add(gableFront);
      const gableBack = gableFront.clone();
      gableBack.position.z = -3.6;
      g.add(gableBack);
      // chimney
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.4, 1.0), lam(0xd9b28f));
      chimney.position.set(2.8, 6.3, -1.4);
      chimney.castShadow = true;
      g.add(chimney);
      // door
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.5, 0.18), wood);
      door.position.set(0, 1.25, 3.72);
      g.add(door);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), lam(0xffd166));
      knob.position.set(0.45, 1.25, 3.84);
      g.add(knob);
      // windows
      const winGeo = new THREE.BoxGeometry(1.5, 1.5, 0.14);
      const frameGeo = new THREE.BoxGeometry(1.75, 1.75, 0.1);
      [[-2.8, 2.6, 3.7, 0], [2.8, 2.6, 3.7, 0], [4.52, 2.4, 0, Math.PI / 2], [-4.52, 2.4, 0, Math.PI / 2]].forEach(([x, y, z, ry]) => {
        const fr = new THREE.Mesh(frameGeo, lam(0xfffaf0));
        fr.position.set(x, y, z); fr.rotation.y = ry;
        g.add(fr);
        const w = new THREE.Mesh(winGeo, glass);
        w.position.set(x, y, z + (ry ? 0 : 0.05)); w.rotation.y = ry;
        g.add(w);
        if (ry) w.position.x = x + (x > 0 ? 0.05 : -0.05);
      });
      // flower boxes
      for (const sx of [-2.8, 2.8]) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.3, 0.5), lam(0xb98b5e));
        box.position.set(sx, 1.72, 3.95);
        g.add(box);
        for (let i = 0; i < 4; i++) {
          const f = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), lam(0xff8fb8));
          f.position.set(sx - 0.6 + i * 0.4, 1.95, 4.0);
          g.add(f);
        }
      }
      // roof trim
      const trim = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.22, 8.4), roofDark);
      trim.position.y = 4.24;
      g.add(trim);
      // step stone
      const step = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.18, 12), lam(0xd9d0bd));
      step.position.set(0, 0.09, 4.5);
      g.add(step);

      this.scene.add(g);
      AGP.addCollider(WORLD.house.x - 4.6, WORLD.house.x + 4.6, WORLD.house.z - 3.8, WORLD.house.z + 3.8);

      // fence in front of the garden
      const postGeo = new THREE.CylinderGeometry(0.09, 0.11, 1.05, 6);
      const railGeo = new THREE.BoxGeometry(2.1, 0.12, 0.1);
      const posts = [], rails = [];
      for (let i = 0; i <= 12; i++) {
        const x = WORLD.house.x - 6 + i * 1.0;
        posts.push({ x, z: WORLD.house.z + 8.5 });
        if (i < 12) rails.push({ x: x + 0.5, z: WORLD.house.z + 8.5 });
      }
      const postMesh = new THREE.InstancedMesh(postGeo, lam(0xdcc39e), posts.length);
      const railMesh = new THREE.InstancedMesh(railGeo, lam(0xe8d3b0), rails.length);
      const dum = new THREE.Object3D();
      posts.forEach((p, i) => { dum.position.set(p.x, 0.5, p.z); dum.rotation.set(0, 0, 0); dum.scale.set(1, 1, 1); dum.updateMatrix(); postMesh.setMatrixAt(i, dum.matrix); });
      rails.forEach((r, i) => { dum.position.set(r.x, 0.72, r.z); dum.updateMatrix(); railMesh.setMatrixAt(i, dum.matrix); });
      this.scene.add(postMesh); this.scene.add(railMesh);

      // mailbox
      const mb = new THREE.Group();
      mb.position.set(WORLD.house.x + 6.4, 0, WORLD.house.z + 9.2);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.3, 6), wood);
      post.position.y = 0.65;
      mb.add(post);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.62, 1.2), lam(0xff6b6b));
      box.position.y = 1.55;
      box.castShadow = true;
      mb.add(box);
      const front = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.9, 10, 1, false, 0, Math.PI), lam(0xff8a8a));
      front.rotation.z = Math.PI / 2; front.rotation.y = Math.PI / 2;
      front.position.set(0, 1.55, -0.55);
      mb.add(front);
      const flag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.34), lam(0xffd166));
      flag.position.set(0.5, 1.9, 0.2);
      mb.add(flag);
      this.scene.add(mb);
      this.mailbox = mb;

      // welcome sign
      const sign = new THREE.Group();
      sign.position.set(-3, 0, 22);
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.8, 6), wood);
      sp.position.y = 0.9;
      sign.add(sp);
      const board = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.3, 0.14), lam(0xf1e0c4));
      board.position.y = 1.9;
      sign.add(board);
      const canvas = U.canvas(256, 104, (ctx) => {
        ctx.fillStyle = '#fff8e8'; ctx.fillRect(0, 0, 256, 104);
        ctx.strokeStyle = '#b98b5e'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, 250, 98);
        ctx.fillStyle = '#7a5a3a'; ctx.font = 'bold 40px Jua, Pretendard, sans-serif';
        ctx.textAlign = 'center'; ctx.fillText('포켓 빌리지', 128, 54);
        ctx.font = '22px Pretendard, sans-serif'; ctx.fillStyle = '#9a7a52';
        ctx.fillText('환영해요!', 128, 84);
      });
      const boardTex = new THREE.CanvasTexture(canvas);
      boardTex.colorSpace = THREE.SRGBColorSpace;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.2), new THREE.MeshBasicMaterial({ map: boardTex }));
      face.position.set(0, 1.9, 0.09);
      sign.add(face);
      this.scene.add(sign);
    }

    /* ---------------- pond & bridge ---------------- */
    _pond() {
      const p = WORLD.pond;
      // sandy shore
      const shore = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshLambertMaterial({ color: 0xf0dfb4 }));
      shore.rotation.x = -Math.PI / 2;
      shore.scale.set(p.rx + 2.2, p.rz + 2.2, 1);
      shore.position.set(p.x, 0.04, p.z);
      shore.receiveShadow = true;
      this.scene.add(shore);

      const uniforms = {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(0x2f9fd8) },
        uShallow: { value: new THREE.Color(0x8fe6f5) }
      };
      const waterMat = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        vertexShader: `varying vec2 vUv; varying vec3 vW; uniform float uTime;
          void main(){ vUv=uv; vec3 pos=position; pos.z += sin(pos.x*3.0+uTime*1.4)*0.05; vec4 w=modelMatrix*vec4(pos,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform float uTime; uniform vec3 uDeep,uShallow;
          void main(){
            float r = sin(vW.x*1.6+uTime*1.2)*0.5+0.5;
            float r2 = sin(vW.z*2.2-uTime*0.9)*0.5+0.5;
            vec3 col = mix(uDeep, uShallow, r*0.45+r2*0.35);
            float sp = pow(max(0.0, sin(vW.x*5.0+uTime*2.4)*sin(vW.z*4.2-uTime*1.8)), 48.0);
            col += vec3(1.0,1.0,0.95)*sp*0.7;
            float edge = smoothstep(0.35, 0.5, length(vUv-0.5)+0.03);
            col = mix(col, col*1.12+vec3(0.1), edge);
            gl_FragColor = vec4(pow(col, vec3(0.4545)), 1.0);
          }`
      });
      const water = new THREE.Mesh(new THREE.CircleGeometry(1, 64), waterMat);
      water.rotation.x = -Math.PI / 2;
      water.scale.set(p.rx, p.rz, 1);
      water.position.set(p.x, 0.1, p.z);
      this.scene.add(water);
      this.waterUniforms = uniforms;
      this.water = water;

      // lily pads
      const padMat = lam(0x5fb85a);
      for (let i = 0; i < 9; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 0.75;
        const pad = new THREE.Mesh(new THREE.CircleGeometry(0.45 + Math.random() * 0.3, 10), padMat);
        pad.rotation.x = -Math.PI / 2;
        pad.position.set(p.x + Math.cos(a) * r * p.rx, 0.14, p.z + Math.sin(a) * r * p.rz);
        this.scene.add(pad);
        if (i % 3 === 0) {
          const flower = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.2, 5), lam(0xffb3d1));
          flower.position.copy(pad.position); flower.position.y = 0.24;
          this.scene.add(flower);
        }
      }

      // wooden bridge across the pond
      const bridge = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.28, 15), lam(0xc08a58));
      deck.position.set(p.x - 1, 0.55, p.z);
      deck.castShadow = true;
      bridge.add(deck);
      for (let i = 0; i < 12; i++) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.1, 0.9), lam(i % 2 ? 0xd49a62 : 0xc68e58));
        plank.position.set(p.x - 1, 0.72, p.z - 6.6 + i * 1.15);
        bridge.add(plank);
      }
      for (const sx of [-1.35, 1.35]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 15), lam(0xa9744a));
        rail.position.set(p.x - 1 + sx, 1.35, p.z);
        bridge.add(rail);
        for (let i = -5; i <= 5; i += 2.5) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.9, 0.16), lam(0xa9744a));
          post.position.set(p.x - 1 + sx, 0.9, p.z + i);
          bridge.add(post);
        }
      }
      this.scene.add(bridge);

      // reeds and stones at the water's edge
      const reedMat = lam(0x6fae4a);
      for (let i = 0; i < 24; i++) {
        const a = Math.random() * Math.PI * 2;
        const x = p.x + Math.cos(a) * (p.rx + 0.8), z = p.z + Math.sin(a) * (p.rz + 0.8);
        const reed = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.9 + Math.random() * 0.5, 4), reedMat);
        reed.position.set(x, 0.5, z);
        reed.rotation.z = (Math.random() - 0.5) * 0.3;
        this.scene.add(reed);
      }
    }

    /* ---------------- props: well, benches, lanterns ---------------- */
    _props() {
      const wood = lam(0x9a6a44);
      // well at the plaza centre
      const well = new THREE.Group();
      well.position.set(WORLD.plaza.x, 0, WORLD.plaza.z - 2.5);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.5, 0.9, 14), lam(0xc9bda8));
      ring.position.y = 0.45; ring.castShadow = true;
      well.add(ring);
      const inner = new THREE.Mesh(new THREE.CircleGeometry(1.2, 16), lam(0x3a6b86));
      inner.rotation.x = -Math.PI / 2; inner.position.y = 0.9;
      well.add(inner);
      for (const sx of [-1.1, 1.1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.4, 6), wood);
        post.position.set(sx, 1.6, 0);
        well.add(post);
      }
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.0, 1.1, 4), lam(0xe07a6a));
      roof.position.y = 3.1; roof.rotation.y = Math.PI / 4;
      well.add(roof);
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.4, 8), lam(0xb98b5e));
      bucket.position.set(0, 2.0, 0);
      well.add(bucket);
      this.scene.add(well);
      AGP.addCollider(WORLD.plaza.x - 1.5, WORLD.plaza.x + 1.5, WORLD.plaza.z - 4, WORLD.plaza.z - 1);

      // benches around the square
      const benchMat = lam(0xb98b5e);
      const spots = [[-5.5, 6, 0.6], [5.5, 6, -0.6], [0, 12.5, Math.PI]];
      spots.forEach(([x, z, ry]) => {
        const b = new THREE.Group();
        b.position.set(WORLD.plaza.x + x, 0, WORLD.plaza.z + z);
        b.rotation.y = ry;
        const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 0.7), benchMat);
        seat.position.y = 0.55; b.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, 0.14), benchMat);
        back.position.set(0, 0.85, -0.3); b.add(back);
        for (const sx of [-0.85, 0.85]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, 0.55), wood);
          leg.position.set(sx, 0.28, 0); b.add(leg);
        }
        this.scene.add(b);
        AGP.addCollider(b.position.x - 1.1, b.position.x + 1.1, b.position.z - 0.5, b.position.z + 0.5);
      });

      // little lantern posts along the paths
      const lampSpots = [[-6, 0], [6, 0], [-10, -12], [-16, -16], [8, 16], [18, 4], [26, 8], [-20, 20]];
      this.lampGlowMat = new THREE.PointsMaterial({
        map: U.glowTexture(255, 230, 160), color: 0xffe6a8, size: 2.6, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, opacity: 0.55
      });
      const gpos = [];
      lampSpots.forEach(([x, z]) => {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.4, 6), wood);
        pole.position.y = 1.2;
        g.add(pole);
        const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.5), new THREE.MeshLambertMaterial({ color: 0xffe2b0, emissive: 0x8a5a20, emissiveIntensity: 0.25 }));
        lantern.position.y = 2.6;
        g.add(lantern);
        this.scene.add(g);
        gpos.push(x, 2.6, z);
        AGP.addCollider(x - 0.25, x + 0.25, z - 0.25, z + 0.25);
      });
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.Float32BufferAttribute(gpos, 3));
      this.scene.add(new THREE.Points(gg, this.lampGlowMat));
    }

    /* ---------------- seal stones ---------------- */
    _beacons() {
      WORLD.beacons.forEach((b) => {
        const g = new THREE.Group();
        g.position.set(b.x, 0, b.z);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.4, 8), lam(0xd8cfbb));
        base.position.y = 0.2;
        g.add(base);
        const stoneMat = new THREE.MeshLambertMaterial({ color: 0x9fd8e8, emissive: 0x1a6a8a, emissiveIntensity: 0.7, flatShading: true });
        const stone = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), stoneMat);
        stone.position.y = 1.7;
        stone.scale.set(0.8, 1.4, 0.8);
        stone.castShadow = true;
        g.add(stone);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.05, 6, 24), new THREE.MeshBasicMaterial({ color: 0x8fe8ff, transparent: true, opacity: 0.8 }));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.55;
        g.add(ring);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: U.glowTexture(120, 230, 255), color: 0xa8f0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5 }));
        glow.scale.set(2.6, 2.6, 1);
        glow.position.y = 1.7;
        g.add(glow);
        this.scene.add(g);
        this.beaconObjects.push({ def: b, group: g, stoneMat, ring, glow, unlocked: false });
        AGP.addCollider(b.x - 0.8, b.x + 0.8, b.z - 0.8, b.z + 0.8);
      });
    }

    setBeaconState(i, unlocked) {
      const b = this.beaconObjects[i];
      if (!b) return;
      b.unlocked = unlocked;
      b.stoneMat.emissive.setHex(unlocked ? 0x2adb9a : 0x1a6a8a);
      b.stoneMat.color.setHex(unlocked ? 0xb8ffe4 : 0x9fd8e8);
      b.ring.material.color.setHex(unlocked ? 0x8fffd8 : 0x8fe8ff);
      b.glow.material.color.setHex(unlocked ? 0x9fffe0 : 0xa8f0ff);
    }

    _rift() {
      const g = new THREE.Group();
      g.position.set(WORLD.bossArena.x, 6, WORLD.bossArena.z);
      const core = new THREE.Mesh(new THREE.SphereGeometry(2.2, 18, 12), new THREE.MeshBasicMaterial({ color: 0xff5f8a, transparent: true, opacity: 0, toneMapped: false }));
      g.add(core);
      const rings = [];
      for (let i = 0; i < 3; i++) {
        const r = new THREE.Mesh(new THREE.TorusGeometry(3.4 + i * 1.2, 0.12, 6, 36), new THREE.MeshBasicMaterial({ color: 0xff7fa8, transparent: true, opacity: 0, toneMapped: false }));
        r.rotation.set(Math.random() * 3, Math.random() * 3, 0);
        g.add(r);
        rings.push(r);
      }
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: U.glowTexture(255, 120, 150), color: 0xff8aa8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
      glow.scale.set(18, 18, 1);
      g.add(glow);
      this.scene.add(g);
      this.rift = { group: g, core, rings, glow };
    }

    /* ---------------- village notice board (couple notes) ---------------- */
    _board() {
      const cv = U.canvas(512, 256, (ctx) => {
        ctx.fillStyle = '#fff8e8'; ctx.fillRect(0, 0, 512, 256);
        ctx.strokeStyle = '#c98f5a'; ctx.lineWidth = 10; ctx.strokeRect(5, 5, 502, 246);
        ctx.fillStyle = '#7a5a3a';
        ctx.font = 'bold 40px Jua, Pretendard, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('마을 게시판', 256, 62);
        ctx.font = '28px Pretendard, Jua, sans-serif';
        ctx.fillStyle = '#a0805a';
        ctx.fillText('파트너의 쪽지를 기다리는 중...', 256, 140);
      });
      this.boardCanvas = cv;
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.boardTex = tex;
      const board = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.7), new THREE.MeshBasicMaterial({ map: tex }));
      board.position.set(9.5, 2.3, 12.5);
      board.rotation.y = -0.5;
      this.scene.add(board);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(5.8, 3.0, 0.2), lam(0xb98b5e));
      frame.position.set(9.5, 2.3, 12.4);
      frame.rotation.y = -0.5;
      this.scene.add(frame);
      const legMat = lam(0x9a6a44);
      for (const dx of [-2.2, 2.2]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.4, 6), legMat);
        leg.position.set(9.5 + dx * Math.cos(0.5), 0.7, 12.4 + dx * Math.sin(0.5));
        this.scene.add(leg);
      }
      this.boardMesh = board;
    }

    setBoard(text, author) {
      const cv = this.boardCanvas;
      if (!cv) return;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff8e8'; ctx.fillRect(0, 0, 512, 256);
      ctx.strokeStyle = '#c98f5a'; ctx.lineWidth = 10; ctx.strokeRect(5, 5, 502, 246);
      ctx.fillStyle = '#7a5a3a';
      ctx.font = 'bold 34px Jua, Pretendard, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('마을 게시판', 256, 48);
      ctx.font = '30px Pretendard, Jua, sans-serif';
      ctx.fillStyle = '#5a4632';
      const words = String(text || '').split(' ');
      const lines = [];
      let line = '';
      for (const w of words) {
        const test = line ? line + ' ' + w : w;
        if (ctx.measureText(test).width > 420 && line) { lines.push(line); line = w; }
        else line = test;
      }
      if (line) lines.push(line);
      lines.slice(0, 3).forEach((ln, i) => ctx.fillText(ln, 256, 110 + i * 38));
      ctx.font = '22px Pretendard, sans-serif';
      ctx.fillStyle = '#b07a4a';
      ctx.fillText('— ' + (author || '마을 친구'), 256, 228);
      this.boardTex.needsUpdate = true;
    }

    setTimeOfDay(name) {
      // the village lives in a warm afternoon; keep a soft golden option
      this.tod = name || 'day';
      const golden = this.tod === 'sunset';
      this.sky.material.uniforms.uTop.value.setHex(golden ? 0x6a8fd8 : 0x4aa8e8);
      this.sky.material.uniforms.uMid.value.setHex(golden ? 0xffc79a : 0x9fd4ff);
      this.sky.material.uniforms.uBottom.value.setHex(golden ? 0xffe0b0 : 0xf2fbff);
      this.sun.color.setHex(golden ? 0xffc98a : 0xfff2cf);
      this.hemi.color.setHex(0xd8f0ff); this.hemi.groundColor.setHex(0x7aa05f);
      this.scene.fog.near = 70; this.scene.fog.far = 170;
      this.sun.intensity = golden ? 2.2 : 2.5;
      this.hemi.intensity = golden ? 1.25 : 1.5;
      this.scene.fog.color.setHex(golden ? 0xffe0bc : 0xcfeec0);
      this.scene.background.setHex(golden ? 0xffd9ad : 0xa8dcff);
      if (this.lampGlowMat) this.lampGlowMat.opacity = golden ? 0.85 : 0.4;
    }

    /* evening for hide-and-seek: moonlit, lanterns glowing, clouds away */
    setNight(on) {
      this.night = on;
      if (!on) { this.setTimeOfDay(this.tod); if (this.clouds) this.clouds.visible = true; return; }
      const u = this.sky.material.uniforms;
      u.uTop.value.setHex(0x0b1236); u.uMid.value.setHex(0x23306a); u.uBottom.value.setHex(0x4a4f8a);
      this.sun.color.setHex(0x9fb4ff); this.sun.intensity = 0.55;
      this.hemi.color.setHex(0x7a88d8); this.hemi.groundColor.setHex(0x1a2a24); this.hemi.intensity = 0.55;
      this.scene.fog.color.setHex(0x141a3a); this.scene.fog.near = 28; this.scene.fog.far = 95;
      this.scene.background.setHex(0x0b1026);
      if (this.lampGlowMat) this.lampGlowMat.opacity = 1;
      if (this.clouds) this.clouds.visible = false;
    }

    setAlert(on) {
      this.alert = on;
      if (!this.rift) return;
      this.rift.core.material.opacity = on ? 0.65 : 0;
      this.rift.rings.forEach((r) => { r.material.opacity = on ? 0.75 : 0; });
      this.rift.glow.material.opacity = on ? 0.75 : 0;
      this.rift.group.visible = on;
    }

    update(dt, t, camPos) {
      this.time = t;
      if (this.waterUniforms) this.waterUniforms.uTime.value = t;
      if (this.sky && camPos) this.sky.position.set(camPos.x, 0, camPos.z);
      if (this.clouds && camPos) this.clouds.position.set(camPos.x * 0.2, 0, camPos.z * 0.2);
      this.beaconObjects.forEach((b, i) => {
        b.ring.rotation.z = t * (b.unlocked ? 1.6 : 0.5);
        b.glow.scale.setScalar(2.6 + Math.sin(t * 2 + i) * 0.25);
      });
      if (this.rift && this.alert) {
        this.rift.rings.forEach((r, i) => {
          r.rotation.x += dt * (0.5 + i * 0.2);
          r.rotation.y += dt * (0.3 - i * 0.1);
        });
        this.rift.glow.scale.setScalar(18 + Math.sin(t * 3) * 2);
      }
      if (this.mailbox) this.mailbox.rotation.z = Math.sin(t * 1.2) * 0.02;
    }
  }

  AGP.World = World;
})();

