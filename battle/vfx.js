/* ⚔️ 1:1 마법 배틀 — 마법 이펙트 (소드 월드의 스킬 연출을 배틀용으로 다시 짠 것)
   ────────────────────────────────────────────────────────────────────────
   · 날아가는 탄(화염구·서리 창), 하늘에서 내리는 번개, 떨어지는 유성
   · 착탄 폭발(빛·불꽃 파편·충격 링), 방어막(결계 구체)
   · 건물이 부서질 때의 파편 — 모두 풀(pool)로 재사용해서 GC를 만들지 않아요.
   three는 farm-village가 이미 불러 둔 전역 THREE를 그대로 씁니다(새 라이브러리 0개). */

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);

/* ── 부드러운 원형 빛 텍스처: 스프라이트·글로우에 써요 (한 번만 만들어 공유) ── */
let glowTex = null;
function getGlow(THREE) {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,.75)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

export function createVfx(THREE, scene, opts = {}) {
  const glow = getGlow(THREE);
  const fx = [];
  const pool = [];
  const onDamageText = opts.onDamageText || (() => {});
  const onShake = opts.onShake || (() => {});

  /* ── 파편·불꽃 풀 ── */
  function burst(pos, color, n = 16, power = 1) {
    for (let i = 0; i < n; i++) {
      let p = pool.pop();
      if (!p) {
        const m = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glow, color, transparent: true, depthWrite: false,
          blending: THREE.AdditiveBlending, opacity: 1,
        }));
        m.scale.setScalar(0.6);
        p = { m, v: new THREE.Vector3(), life: 0, max: 1 };
      }
      p.m.position.copy(pos);
      p.m.material.color.setHex(color);
      p.m.material.opacity = 1;
      const a = rnd(0, TAU), e = rnd(-0.35, 1.05);
      const sp = rnd(2.2, 7.5) * power;
      p.v.set(Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 1.6, Math.sin(a) * Math.cos(e) * sp);
      p.max = rnd(0.45, 0.95);
      p.life = 0;
      p.m.scale.setScalar(rnd(0.35, 0.9));
      if (!p.m.parent) scene.add(p.m);
      p.m.visible = true;
      fx.push({ kind: 'part', p });
    }
  }

  /* ── 충격 링: 착탄 자리에서 퍼지는 고리 ── */
  function ring(pos, color, maxR = 3, dur = 0.5) {
    const g = new THREE.RingGeometry(0.6, 0.9, 40);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.9, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.copy(pos);
    m.position.y = 0.08;
    scene.add(m);
    fx.push({ kind: 'ring', m, t: 0, dur, maxR });
  }

  /* ── 폭발: 빛 + 파편 + 링 ── */
  function explosion(pos, color = 0xffb066, power = 1) {
    const light = new THREE.PointLight(color, 9 * power, 16 * power, 2);
    light.position.copy(pos).add(new THREE.Vector3(0, 0.6, 0));
    scene.add(light);
    fx.push({ kind: 'light', m: light, t: 0, dur: 0.32, peak: 9 * power });
    burst(pos, color, Math.round(16 * power), power);
    burst(pos, 0xffffff, Math.round(7 * power), power * 0.8);
    ring(pos, color, 2.4 + 2.4 * power, 0.5);
    onShake(0.35 + 0.45 * power);
  }

  /* ── 마법진: 시전할 때 발밑에 잠깐 떠오르는 원 ── */
  function castRing(pos, color) {
    const g = new THREE.RingGeometry(0.5, 0.92, 48, 1, 0, TAU);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.85, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.copy(pos);
    m.position.y = 0.06;
    scene.add(m);
    fx.push({ kind: 'castring', m, t: 0, dur: 0.55 });
  }

  /* ── 결계(방어막): 플레이어를 감싸는 반투명 구체 ── */
  let ward = null;
  function makeWard(radius = 1.35) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 26, 18),
      new THREE.MeshBasicMaterial({
        color: 0x7fd0ff, transparent: true, opacity: 0.16, depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const wire = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 1.02, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xa8ecff, wireframe: true, transparent: true, opacity: 0.2, depthWrite: false }),
    );
    m.add(wire);
    m.visible = false;
    scene.add(m);
    ward = { m, wire, on: 0, hit: 0, radius };
    return ward;
  }
  function setWard(on) { if (ward) ward.target = on ? 1 : 0; }
  function wardPulse(color = 0xbfeaff) {
    if (!ward) return;
    ward.hit = 1;
    ward.wire.material.color.setHex(color);
    ring(ward.m.position.clone().setY(0.1), color, 2.2, 0.4);
  }

  /* ── 탄: 화염구·서리 창 ── */
  function projectile(skill, from, target, onArrive) {
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(skill.size, 18, 14),
      new THREE.MeshBasicMaterial({ color: skill.col }),
    );
    core.position.copy(from);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glow, color: skill.core || skill.glow, transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    halo.scale.setScalar(skill.size * 1.9);
    core.add(halo);
    const light = new THREE.PointLight(skill.glow, 4, 9, 2);
    core.add(light);
    scene.add(core);

    // 서리 창은 길쭉한 파편을 하나 더 붙여요
    if (skill.key === 'frost') {
      const spike = new THREE.Mesh(
        new THREE.ConeGeometry(skill.size * 0.5, skill.size * 2.6, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }),
      );
      spike.rotation.x = Math.PI / 2;
      core.add(spike);
    }

    const v = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const live = { core, halo, light, skill, to: target, speed: skill.speed, dead: false, t: 0 };

    live.update = (dt) => {
      if (live.dead) return false;
      live.t += dt;
      // 목표가 움직여도 따라가도록 매 프레임 방향을 다시 잡아요(휴대폰에서 조준이 흔들려도 맞게)
      dir.copy(live.to).sub(core.position);
      const d = dir.length();
      if (d < 0.7) { live.dead = true; onArrive(core.position.clone()); return false; }
      dir.normalize();
      v.copy(dir).multiplyScalar(live.speed * dt);
      if (v.length() > d) v.setLength(d);
      core.position.add(v);
      // 꼬리 불꽃
      if (Math.random() < 0.75) {
        const tail = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glow, color: skill.glow, transparent: true, opacity: 0.7,
          depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        tail.position.copy(core.position);
        tail.scale.setScalar(skill.size * rnd(1.6, 2.8));
        scene.add(tail);
        fx.push({ kind: 'fade', m: tail, t: 0, dur: 0.3 });
      }
      if (live.t > 3.2) { live.dead = true; return false; }
      return true;
    };
    live.kill = () => { live.dead = true; };
    live.dispose = () => { scene.remove(core); core.geometry.dispose(); core.material.dispose(); };
    return live;
  }

  /* ── 번개: 하늘에서 목표까지 내리꽂는 빛줄기 ── */
  function bolt(pos, color = 0xe8f4ff) {
    const top = pos.clone().setY(pos.y + 17);
    const group = new THREE.Group();
    const seg = 6;
    let prev = top.clone();
    for (let i = 1; i <= seg; i++) {
      const k = i / seg;
      const p = new THREE.Vector3(
        top.x + (pos.x - top.x) * k + rnd(-0.55, 0.55) * (1 - k),
        top.y + (pos.y - top.y) * k,
        top.z + (pos.z - top.z) * k + rnd(-0.55, 0.55) * (1 - k),
      );
      const len = p.distanceTo(prev);
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.075, len, 5, 1),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      m.position.copy(prev).add(p).multiplyScalar(0.5);
      m.lookAt(p);
      m.rotateX(Math.PI / 2);
      group.add(m);
      prev = p;
    }
    scene.add(group);
    fx.push({ kind: 'bolt', m: group, t: 0, dur: 0.24 });
    const light = new THREE.PointLight(color, 14, 22, 2);
    light.position.copy(pos).add(new THREE.Vector3(0, 2, 0));
    scene.add(light);
    fx.push({ kind: 'light', m: light, t: 0, dur: 0.3, peak: 14 });
    explosion(pos, color, 0.85);
  }

  /* ── 유성: 위에서 비스듬히 떨어져 착탄 ── */
  function meteor(skill, target, onArrive) {
    const start = target.clone().add(new THREE.Vector3(-9, 24, -7));
    const rock = new THREE.Mesh(
      new THREE.IcosahedronGeometry(skill.size, 0),
      new THREE.MeshBasicMaterial({ color: 0x8a5a3a }),
    );
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glow, color: skill.glow, transparent: true, opacity: 0.95,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    halo.scale.setScalar(skill.size * 2.4);
    rock.add(halo);
    rock.position.copy(start);
    scene.add(rock);
    const live = { t: 0, dur: 0.95 };
    live.update = (dt) => {
      live.t += dt;
      const k = Math.min(1, live.t / live.dur);
      rock.position.lerpVectors(start, target, k * k);
      rock.rotation.x += dt * 4; rock.rotation.z += dt * 3;
      if (k >= 1) { scene.remove(rock); rock.geometry.dispose(); rock.material.dispose(); onArrive(target.clone()); return false; }
      return true;
    };
    live.kill = () => { scene.remove(rock); live.t = live.dur; };
    live.dispose = () => { scene.remove(rock); rock.geometry.dispose(); rock.material.dispose(); };
    return live;
  }

  /* ── 건물 파편: 부서질 때 조각이 튀어요 ── */
  function debris(pos, color = 0xb8a892, n = 22) {
    for (let i = 0; i < n; i++) {
      const s = rnd(0.18, 0.55);
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(s, s * rnd(0.6, 1.4), s * rnd(0.6, 1.4)),
        new THREE.MeshLambertMaterial({ color }),
      );
      m.position.copy(pos).add(new THREE.Vector3(rnd(-1.6, 1.6), rnd(0.2, 2.6), rnd(-1.6, 1.6)));
      scene.add(m);
      const v = new THREE.Vector3(rnd(-4, 4), rnd(3, 9), rnd(-4, 4));
      fx.push({ kind: 'chunk', m, v, t: 0, dur: rnd(1.4, 2.6) });
    }
    burst(pos, color, 14, 1.3);
    ring(pos, 0xffe0a8, 4.4, 0.7);
    onShake(1);
  }

  /* ── 매 프레임 갱신 ── */
  function update(dt) {
    for (let i = fx.length - 1; i >= 0; i--) {
      const e = fx[i];
      e.t += dt;
      const k = Math.min(1, e.t / e.dur);
      if (e.kind === 'part') {
        const p = e.p;
        p.v.y -= 9.5 * dt;
        p.m.position.addScaledVector(p.v, dt);
        if (p.m.position.y < 0.05) { p.m.position.y = 0.05; p.v.y *= -0.35; p.v.x *= 0.7; p.v.z *= 0.7; }
        p.m.material.opacity = 1 - k;
        p.m.scale.setScalar(p.m.scale.x * (1 - dt * 0.6));
        if (k >= 1) { p.m.visible = false; pool.push(p); fx.splice(i, 1); }
      } else if (e.kind === 'ring') {
        const r = 0.6 + (e.maxR - 0.6) * k;
        e.m.scale.setScalar(r / 0.75);
        e.m.material.opacity = 0.9 * (1 - k);
        if (k >= 1) { scene.remove(e.m); e.m.geometry.dispose(); e.m.material.dispose(); fx.splice(i, 1); }
      } else if (e.kind === 'castring') {
        e.m.scale.setScalar(1 + k * 2.2);
        e.m.material.opacity = 0.85 * (1 - k);
        if (k >= 1) { scene.remove(e.m); e.m.geometry.dispose(); e.m.material.dispose(); fx.splice(i, 1); }
      } else if (e.kind === 'light') {
        e.m.intensity = e.peak * (1 - k) * (1 - k);
        if (k >= 1) { scene.remove(e.m); fx.splice(i, 1); }
      } else if (e.kind === 'fade') {
        e.m.material.opacity = 0.7 * (1 - k);
        e.m.scale.setScalar(e.m.scale.x * (1 - dt * 1.6));
        if (k >= 1) { scene.remove(e.m); e.m.material.dispose(); fx.splice(i, 1); }
      } else if (e.kind === 'bolt') {
        e.m.children.forEach((c) => { c.material.opacity = 0.8 * (1 - k) * (1 - k); });
        if (k >= 1) {
          e.m.children.forEach((c) => { c.geometry.dispose(); c.material.dispose(); });
          scene.remove(e.m); fx.splice(i, 1);
        }
      } else if (e.kind === 'chunk') {
        e.v.y -= 18 * dt;
        e.m.position.addScaledVector(e.v, dt);
        e.m.rotation.x += dt * 6; e.m.rotation.y += dt * 4;
        if (e.m.position.y < 0.15) { e.m.position.y = 0.15; e.v.y *= -0.3; e.v.x *= 0.6; e.v.z *= 0.6; }
        e.m.scale.setScalar(Math.max(0.01, 1 - Math.max(0, k - 0.6) / 0.4));
        if (k >= 1) { scene.remove(e.m); e.m.geometry.dispose(); e.m.material.dispose(); fx.splice(i, 1); }
      }
    }
    if (ward) {
      const target = ward.target || 0;
      ward.on += (target - ward.on) * Math.min(1, dt * 12);
      ward.m.visible = ward.on > 0.02;
      if (ward.m.visible) {
        ward.m.material.opacity = 0.15 * ward.on + 0.2 * ward.hit;
        ward.m.scale.setScalar(1 + 0.05 * Math.sin(performance.now() / 260) + ward.hit * 0.08);
        ward.wire.material.opacity = 0.18 * ward.on + 0.4 * ward.hit;
      }
      ward.hit = Math.max(0, ward.hit - dt * 3.2);
    }
  }

  function clear() {
    for (const e of fx) {
      if (e.kind === 'part') { e.p.m.visible = false; pool.push(e.p); }
      else if (e.m) { scene.remove(e.m); if (e.m.geometry) e.m.geometry.dispose(); }
    }
    fx.length = 0;
  }

  return { projectile, bolt, meteor, explosion, castRing, debris, burst, ring, makeWard, setWard, wardPulse, update, clear, get ward() { return ward; } };
}
