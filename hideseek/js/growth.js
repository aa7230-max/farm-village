/* 키우는 맛: 숨바꼭질 레벨 · 꾸미기 · 함께 다니는 펫.
   저장은 팜게임과 같은 주소의 'farm-v5-hs' 칸에 해요 (팜게임 프로필은 건드리지 않아요).
   - 레벨이 오를 때마다 꾸미기 소품이나 펫이 하나씩 열려요.
   - 데리고 다니는 펫도 판마다 자라요: Lv.5에 2단계, Lv.10에 3단계로 진화하고, 숨바꼭질 특기가 세져요. */
(function () {
  'use strict';
  const AGP = (window.AGP = window.AGP || {});
  const U = AGP.U;

  const HS_KEY = 'farm-v5-hs';
  const need = (lv) => 80 + 40 * (lv - 1);
  const petNeed = (lv) => 60 + 30 * (lv - 1);
  const MAX_LV = 30;

  /* 꾸미기 소품: slot 자리에 붙는 작은 모형 (팜게임 모델 좌표 기준) */
  const M = (c, o) => Object.assign(new THREE.MeshLambertMaterial({ color: c }), o || {});
  const ITEMS = {
    ribbon: { slot: 'head', name: '분홍 리본', icon: '🎀', build() {
      const g = new THREE.Group(), m = M(0xff7aa8);
      [-1, 1].forEach((s) => { const w = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.18, 4), m); w.rotation.z = s * Math.PI / 2; w.position.set(s * 0.1, 0.02, 0); g.add(w); });
      const k = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), m); g.add(k);
      g.position.set(0.12, 0.02, 0.05); g.rotation.z = -0.3; return g; } },
    glasses: { slot: 'face', name: '동글 안경', icon: '👓', build() {
      const g = new THREE.Group(), m = M(0x3a2a2a);
      [-1, 1].forEach((s) => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 16), m); r.position.x = s * 0.075; g.add(r); });
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.012, 0.012), m); g.add(b); return g; } },
    catears: { slot: 'head', name: '고양이 귀', icon: '🐱', hideHat: true, build() {
      const g = new THREE.Group(), m = M(0xffe0c8), inn = M(0xff9fb8);
      [-1, 1].forEach((s) => {
        const e = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 4), m); e.position.set(s * 0.13, 0.06, 0); e.rotation.z = -s * 0.25; g.add(e);
        const i = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.1, 4), inn); i.position.set(s * 0.13, 0.05, 0.03); i.rotation.z = -s * 0.25; g.add(i);
      }); return g; } },
    cape: { slot: 'back', name: '별빛 망토', icon: '🧣', build() {
      const g = new THREE.Group();
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 0.55, 12, 1, true, Math.PI * 0.55, Math.PI * 0.9), M(0x5a4abf, { side: THREE.DoubleSide }));
      c.position.y = -0.2; g.add(c); return g; } },
    flower: { slot: 'head', name: '꽃 화관', icon: '🌸', hideHat: true, build() {
      const g = new THREE.Group(); const cols = [0xff9fc0, 0xfff0a0, 0xffffff, 0xb0e0ff];
      for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; const f = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), M(cols[i % 4])); f.position.set(Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17); g.add(f); }
      return g; } },
    hearts: { slot: 'face', name: '하트 선글라스', icon: '😎', build() {
      const g = new THREE.Group(), m = M(0xff3a6a);
      [-1, 1].forEach((s) => { const h = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), m); h.scale.set(1.2, 1, 0.3); h.position.x = s * 0.08; g.add(h); });
      return g; } },
    wings: { slot: 'back', name: '요정 날개', icon: '🧚', build() {
      const g = new THREE.Group(), m = M(0xbff0ff, { transparent: true, opacity: 0.75, side: THREE.DoubleSide });
      [-1, 1].forEach((s) => { const w = new THREE.Mesh(new THREE.CircleGeometry(0.22, 12), m); w.scale.set(0.7, 1.2, 1); w.position.set(s * 0.18, 0.12, 0); w.rotation.y = s * 0.6; g.add(w); });
      g.userData.flap = true; return g; } },
    bunny: { slot: 'head', name: '토끼 귀', icon: '🐰', hideHat: true, build() {
      const g = new THREE.Group(), m = M(0xffffff), inn = M(0xffb8cc);
      [-1, 1].forEach((s) => {
        const e = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.24, 4, 8), m); e.position.set(s * 0.08, 0.16, 0); e.rotation.z = -s * 0.15; g.add(e);
        const i = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.18, 4, 8), inn); i.position.set(s * 0.08, 0.16, 0.035); i.rotation.z = -s * 0.15; g.add(i);
      }); return g; } },
    scarf: { slot: 'neck', name: '털실 목도리', icon: '🧶', build() {
      const g = new THREE.Group();
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.05, 8, 18), M(0xe85a5a)); t.rotation.x = Math.PI / 2; g.add(t);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.04), M(0xe85a5a)); tail.position.set(0.1, -0.1, 0.15); g.add(tail); return g; } },
    halo: { slot: 'head', name: '별 고리', icon: '😇', build() {
      const g = new THREE.Group();
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 24), new THREE.MeshBasicMaterial({ color: 0xffe27a }));
      r.rotation.x = Math.PI / 2; r.position.y = 0.32; g.add(r); g.userData.spin = r; return g; } },
    crown: { slot: 'head', name: '촛불 왕관', icon: '👑', hideHat: true, build() {
      const g = new THREE.Group(), gold = new THREE.MeshStandardMaterial({ color: 0xffd54f, emissive: 0xffa000, emissiveIntensity: 0.5 });
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.08, 12, 1, true), gold); band.material.side = THREE.DoubleSide; g.add(band);
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; const s = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.1, 5), gold); s.position.set(Math.cos(a) * 0.15, 0.08, Math.sin(a) * 0.15); g.add(s); }
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb64a })); flame.position.y = 0.16; flame.scale.y = 1.5; g.add(flame);
      return g; } }
  };

  /* 데리고 다니는 펫과 숨바꼭질 특기 */
  const PETS = {
    pyfox: { perk: 'shield', perkName: '불꽃 방패', desc: '잡힐 뻔할 때 한 번 막아 줘요 (3단계: 단계마다)' },
    aquaring: { perk: 'quiet', perkName: '물방울 발소리', desc: '발소리가 작아져요' },
    voltcat: { perk: 'roll', perkName: '번개 구르기', desc: '구르기를 더 자주 할 수 있어요' },
    leaffowl: { perk: 'leaf', perkName: '나뭇잎 숨기', desc: '덤불 속에서는 걸어도 안 보여요' },
    shadowwolf: { perk: 'shade', perkName: '그림자 웅크리기', desc: '앉으면 더 안 보여요' }
  };

  /* 레벨 보상표 */
  const REWARDS = {
    2: { item: 'ribbon' }, 3: { pet: 'aquaring' }, 4: { item: 'glasses' }, 5: { item: 'catears' },
    6: { pet: 'voltcat' }, 7: { item: 'cape' }, 8: { item: 'flower' }, 9: { pet: 'leaffowl' },
    10: { item: 'hearts' }, 11: { item: 'wings' }, 12: { pet: 'shadowwolf' }, 13: { item: 'bunny' },
    14: { item: 'scarf' }, 15: { item: 'halo' }, 18: { item: 'crown' }, 20: { title: '숨바꼭질 달인' }
  };

  class Growth {
    constructor(game) {
      this.g = game;
      this.load();
      this.attached = {};
      this.dom = { lvModal: U.el('lvmodal'), wardrobe: U.el('wardrobe') };
      const bind = (id, fn) => { const el = U.el(id); if (el) el.addEventListener('click', fn); };
      bind('lv-wear', () => { U.show(this.dom.lvModal, false); if (this.lastReward) this.equipReward(this.lastReward); });
      bind('lv-ok', () => U.show(this.dom.lvModal, false));
      bind('btn-wardrobe', () => this.openWardrobe());
      this.queue = [];
    }

    load() {
      const def = { lv: 1, exp: 0, coins: 0, best: 0, plays: 0, cleared: 0, fullClears: 0, coop: 0, acorns: 0,
        unlocked: [], pets: ['pyfox'], eq: { head: null, face: null, neck: null, back: null, pet: 'pyfox' },
        petLv: {}, story: {}, tutorial: false, title: '' };
      this.s = Object.assign(def, U.store.get(HS_KEY, {}) || {});
      this.s.eq = Object.assign(def.eq, this.s.eq || {});
      if (!this.s.pets || !this.s.pets.length) this.s.pets = ['pyfox'];
      this.s.pets.forEach((p) => { if (!this.s.petLv[p]) this.s.petLv[p] = { lv: 1, exp: 0 }; });
    }
    save() { U.store.set(HS_KEY, this.s); }

    petStage(id) { const p = this.s.petLv[id] || { lv: 1 }; return p.lv >= 10 ? 3 : p.lv >= 5 ? 2 : 1; }
    perk() {
      const id = this.s.eq.pet;
      if (!id || !PETS[id]) return null;
      return { id: PETS[id].perk, power: this.petStage(id) };
    }
    rollCdMul() { const p = this.perk(); return p && p.id === 'roll' ? 1 - 0.2 * p.power : 1; }

    /* ---- 겉모습 ---- */
    dress(P) {
      const eq = this.s.eq;
      let hideHat = false;
      ['head', 'face', 'neck', 'back'].forEach((slot) => {
        const holder = P.slots[slot];
        while (holder.children.length) holder.remove(holder.children[0]);
        const id = eq[slot];
        if (!id || !ITEMS[id] || this.s.unlocked.indexOf(id) < 0) return;
        const obj = ITEMS[id].build();
        obj.traverse((o) => { if (o.isMesh) { o.userData.acc = true; o.castShadow = true; } });
        holder.add(obj);
        if (ITEMS[id].hideHat) hideHat = true;
      });
      P.setHatVisible(!hideHat);
    }

    buildPetMesh() {
      const g = this.g;
      if (this.petMesh) { g.scene.remove(this.petMesh); this.petMesh = null; }
      const id = this.s.eq.pet;
      if (!id || !AGP.Pets.BY_ID[id]) return;
      this.petMesh = AGP.Pets.buildPet(id, this.petStage(id), { baseY: 0, scale: 0.8 });
      const p = g.player.pos;
      this.petMesh.position.set(p.x + 1, 0, p.z + 0.8);
      g.scene.add(this.petMesh);
    }

    updatePet(dt) {
      const g = this.g, pm = this.petMesh;
      if (!pm) return;
      const P = g.player;
      const f = P.facing;
      const t = new THREE.Vector3(P.pos.x + Math.cos(f) * 0.95 - Math.sin(f) * 0.85, 0, P.pos.z - Math.sin(f) * 0.95 - Math.cos(f) * 0.85);
      if (t.distanceTo(pm.position) > 10) pm.position.copy(t);
      else pm.position.lerp(t, 1 - Math.exp(-6 * dt));
      pm.position.y = 0;
      pm.rotation.y = U.dampAngle(pm.rotation.y, f, 5, dt);
      pm.userData.moving = P.speed > 0.6;
      pm.userData.update(dt, g.time);
      // 웅크리면 펫도 같이 납작
      const s = P.crouch ? 0.75 : 1;
      pm.scale.y = U.damp(pm.scale.y || 1, s, 10, dt);
      const pmesh = g.playerMesh;
      if (pmesh) pmesh.model.traverse((o) => {
        if (o.userData.spin) o.userData.spin.rotation.z += dt * 1.5;
        if (o.userData.flap) o.children.forEach((w, i) => { w.rotation.y = (i ? -1 : 1) * (0.6 + Math.sin(g.time * 8) * 0.25); });
      });
    }

    /* ---- 경험치 ---- */
    addExp(amount, why) {
      const s = this.s;
      if (s.lv >= MAX_LV) return;
      s.exp += amount;
      const gained = [];
      while (s.lv < MAX_LV && s.exp >= need(s.lv)) {
        s.exp -= need(s.lv);
        s.lv++;
        const r = REWARDS[s.lv];
        if (r) {
          if (r.item && s.unlocked.indexOf(r.item) < 0) s.unlocked.push(r.item);
          if (r.pet && s.pets.indexOf(r.pet) < 0) { s.pets.push(r.pet); s.petLv[r.pet] = s.petLv[r.pet] || { lv: 1, exp: 0 }; }
          if (r.title) s.title = r.title;
        }
        gained.push(s.lv);
      }
      // 데리고 간 펫도 자라요
      const pid = s.eq.pet;
      if (pid) {
        const pl = s.petLv[pid] = s.petLv[pid] || { lv: 1, exp: 0 };
        const before = this.petStage(pid);
        pl.exp += Math.round(amount / 2);
        while (pl.lv < 15 && pl.exp >= petNeed(pl.lv)) { pl.exp -= petNeed(pl.lv); pl.lv++; }
        const after = this.petStage(pid);
        if (after > before) {
          this.buildPetMesh();
          this.g.fx.burst(this.petMesh.position.clone().setY(0.8), AGP.Pets.BY_ID[pid].element, 40);
          U.sfx.play('evolve');
          this.g.toast(`✨ ${AGP.Pets.BY_ID[pid].name}이(가) ${AGP.Pets.stageLabel(after)}로 진화했어요! 특기가 세졌어요`, 3600);
        }
      }
      this.save();
      this.g.updateCard();
      if (gained.length) this.showLevelUp(gained);
      else this.g.toast(`${why ? why + ' · ' : ''}경험치 +${amount}`, 1800);
    }

    showLevelUp(levels) {
      const lv = levels[levels.length - 1];
      const rewards = levels.map((l) => REWARDS[l]).filter(Boolean);
      const r = rewards[rewards.length - 1] || null;
      this.lastReward = r;
      U.setText(U.el('lv-num'), 'Lv.' + lv);
      let text = '조금 더 자랐어요! 다음 레벨에서 새 선물이 기다려요.';
      let icon = '⭐';
      if (r && r.item) { text = `새 꾸미기 「${ITEMS[r.item].name}」가 열렸어요!`; icon = ITEMS[r.item].icon; }
      if (r && r.pet) { const sp = AGP.Pets.BY_ID[r.pet]; text = `새 친구 「${sp.name}」가 함께하고 싶대요! 특기: ${PETS[r.pet].perkName}`; icon = sp.emoji; }
      if (r && r.title) { text = `칭호 「${r.title}」를 얻었어요!`; icon = '🏆'; }
      U.setText(U.el('lv-icon'), icon);
      U.setText(U.el('lv-text'), text);
      U.show(U.el('lv-wear'), !!(r && (r.item || r.pet)));
      U.show(this.dom.lvModal, true);
      U.sfx.play('evolve');
      this.g.fx.sparkle(this.g.player.pos.clone().setY(0.3));
      this.g.playerMesh.showFace('happy', 3);
    }

    equipReward(r) {
      if (r.item) this.equip(ITEMS[r.item].slot, r.item);
      if (r.pet) this.equip('pet', r.pet);
    }

    equip(slot, id) {
      this.s.eq[slot] = this.s.eq[slot] === id && slot !== 'pet' ? null : id;
      this.save();
      if (slot === 'pet') this.buildPetMesh();
      else this.dress(this.g.playerMesh);
      this.g.sendLook();
      U.sfx.play('tap');
    }

    openWardrobe() {
      const box = U.el('wd-list');
      if (!box) return;
      box.textContent = '';
      const s = this.s;
      const head = document.createElement('div');
      head.className = 'wd-head';
      head.textContent = `Lv.${s.lv}${s.title ? ' · ' + s.title : ''} — 다음 선물: ${this.nextRewardText()}`;
      box.appendChild(head);
      const sec = (title) => { const h = document.createElement('div'); h.className = 'wd-sec'; h.textContent = title; box.appendChild(h); const row = document.createElement('div'); row.className = 'wd-row'; box.appendChild(row); return row; };
      const petRow = sec('🐾 함께 다니는 펫');
      Object.keys(PETS).forEach((id) => {
        const have = s.pets.indexOf(id) >= 0;
        const sp = AGP.Pets.BY_ID[id];
        const b = document.createElement('button');
        b.className = 'wd-item' + (s.eq.pet === id ? ' on' : '') + (have ? '' : ' locked');
        const pl = s.petLv[id];
        b.innerHTML = '';
        const ic = document.createElement('span'); ic.className = 'wd-ic'; ic.textContent = have ? sp.emoji : '🔒';
        const nm = document.createElement('b'); nm.textContent = have ? `${sp.name} Lv.${pl ? pl.lv : 1}` : this.unlockLv('pet', id);
        const ds = document.createElement('small'); ds.textContent = PETS[id].perkName;
        b.append(ic, nm, ds);
        if (have) b.addEventListener('click', () => { this.equip('pet', id); this.openWardrobe(); });
        petRow.appendChild(b);
      });
      const itemRow = sec('🎀 꾸미기 (다시 누르면 벗어요)');
      Object.keys(ITEMS).forEach((id) => {
        const it = ITEMS[id];
        const have = s.unlocked.indexOf(id) >= 0;
        const b = document.createElement('button');
        b.className = 'wd-item' + (s.eq[it.slot] === id ? ' on' : '') + (have ? '' : ' locked');
        const ic = document.createElement('span'); ic.className = 'wd-ic'; ic.textContent = have ? it.icon : '🔒';
        const nm = document.createElement('b'); nm.textContent = have ? it.name : this.unlockLv('item', id);
        b.append(ic, nm);
        if (have) b.addEventListener('click', () => { this.equip(it.slot, id); this.openWardrobe(); });
        itemRow.appendChild(b);
      });
      U.show(this.dom.wardrobe, true);
    }

    unlockLv(kind, id) {
      const lv = Object.keys(REWARDS).find((l) => REWARDS[l][kind] === id);
      return lv ? `Lv.${lv}에 열려요` : '???';
    }
    nextRewardText() {
      for (let l = this.s.lv + 1; l <= MAX_LV; l++) {
        const r = REWARDS[l];
        if (!r) continue;
        if (r.item) return `Lv.${l} ${ITEMS[r.item].icon} ${ITEMS[r.item].name}`;
        if (r.pet) return `Lv.${l} ${AGP.Pets.BY_ID[r.pet].emoji} ${AGP.Pets.BY_ID[r.pet].name}`;
        if (r.title) return `Lv.${l} 🏆 ${r.title}`;
      }
      return '모두 모았어요!';
    }
    progress() { return { lv: this.s.lv, exp: this.s.exp, need: need(this.s.lv) }; }
  }

  AGP.Growth = Growth;
  AGP.GROWTH = { ITEMS, PETS, REWARDS, need };
})();
