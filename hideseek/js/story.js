/* 숨바꼭질 이야기: "촛불을 지키는 그림자들"
   팜게임 마을 너머 숲길 마을. 해가 지면 그림자들이 촛불을 지키러 내려와요.
   촛불을 모두 끄면 그림자들은 잠들고, 마을에 별빛이 돌아와요.
   장(章)은 저장된 기록으로 확인해서, 다시 들어와도 이어져요. */
(function () {
  'use strict';
  const AGP = (window.AGP = window.AGP || {});
  const U = AGP.U;

  const MOMO = { name: '모모 촌장', face: '🦉' };
  const NARR = { name: '', face: '✨' };

  const CHAPTERS = [
    {
      id: 'prologue', title: '프롤로그 · 숲길 마을',
      goal: '광장의 모모 촌장에게 말 걸기',
      target: () => AGP.STORY_NPC,
      intro: [
        [NARR, '팜게임 마을의 동쪽 숲길을 따라가면, 촛불이 켜진 작은 마을이 나와요.'],
        [MOMO, '부엉! {me}, 어서 오게. 광장으로 와 보시게나~']
      ],
      done: (s) => s.story.talked >= 1,
      outro: [
        [MOMO, '나는 이 숲길 마을 촌장 모모라네.'],
        [MOMO, '해가 지면 그림자들이 내려와 촛불 곁을 지킨다네. 촛불이 켜져 있는 동안 그림자는 잠들지 않지.'],
        [MOMO, '들키지 않고 촛불 세 개를 몰래 끄면, 그 길의 그림자는 잠이 든다네.'],
        [MOMO, '오른쪽 위 🌙 버튼을 누르면 저녁이 시작되네. 첫 길만 지나 보게!']
      ]
    },
    {
      id: 'first', title: '1장 · 첫 번째 길',
      goal: '촛불 숨바꼭질 1단계 통과하기',
      target: () => null,
      done: (s) => (s.cleared || 0) >= 1,
      outro: [
        [MOMO, '해냈구먼! 그림자가 쿨쿨 잠들었어.'],
        [MOMO, '둘째 길부터는 그림자가 둘, 셋으로 늘어난다네. 창고와 나무 뒤에 숨어서 시선을 끊게.'],
        [MOMO, '레벨이 오를 때마다 꾸미기 소품이나 새 펫이 생긴다네. 👗 버튼에서 갈아입어 보게.']
      ]
    },
    {
      id: 'four', title: '2장 · 네 갈래길',
      goal: '한 판에 네 갈래길 모두 통과하기',
      target: () => null,
      done: (s) => (s.fullClears || 0) >= 1,
      outro: [
        [NARR, '네 갈래길의 촛불이 모두 꺼지자, 마을 위로 별빛이 쏟아졌어요.'],
        [MOMO, '대단하구먼! 이번엔 친구와 함께 와 보게. 팜게임에서 같은 방에 있으면 같이 숨을 수 있다네.']
      ]
    },
    {
      id: 'together', title: '3장 · 둘이서 숨기',
      goal: '친구와 함께 한 판 하기 (또는 별 3개)',
      target: () => null,
      done: (s) => (s.coop || 0) >= 1 || (s.best || 0) >= 3,
      outro: [
        [MOMO, '둘이 함께하니 그림자도 헷갈려 하는구먼, 부엉!'],
        [MOMO, '이제 이 마을은 자네들의 놀이터라네. 별 3개와 레벨 20, 촛불 왕관에 도전해 보게!']
      ]
    },
    {
      id: 'free', title: '에필로그 · 별빛 마을',
      goal: '별 3개 · 레벨 올려 꾸미기 모으기',
      target: () => null,
      done: () => false
    }
  ];

  class Story {
    constructor(game) {
      this.g = game;
      this.s = game.growth.s;
      this.s.story = Object.assign({ ch: 0, talked: 0, shownIntro: -1 }, this.s.story || {});
      this.queue = [];
      this.dialogOpen = false;
      this.acc = 0;
      this.dom = { box: U.el('dialog'), face: U.el('dlg-portrait'), name: U.el('dlg-name'), text: U.el('dlg-text') };
      if (this.dom.box) this.dom.box.addEventListener('pointerdown', (e) => { e.preventDefault(); this.next(); });
      this.buildNpc();
    }

    get ch() { return CHAPTERS[Math.min(this.s.story.ch, CHAPTERS.length - 1)]; }

    buildNpc() {
      const g = this.g;
      const npc = AGP.Pets.buildPet('leaffowl', 3, { baseY: 0, scale: 1.05 });
      const pos = { x: 3.2, z: 8.6 };
      npc.position.set(pos.x, 0, pos.z);
      npc.rotation.y = 0.3;
      const hat = new THREE.Group();
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 16), U.toon(0x6a4a8a));
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.28, 16), U.toon(0x6a4a8a));
      top.position.y = 0.15;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.06, 16), U.toon(0xffd166));
      band.position.y = 0.05;
      hat.add(brim, top, band);
      hat.position.set(0, 1.46, 0.02);
      npc.add(hat);
      g.scene.add(npc);
      AGP.addCollider(pos.x - 0.5, pos.x + 0.5, pos.z - 0.5, pos.z + 0.5);
      AGP.STORY_NPC = pos;
      this.npc = npc;
      this.npcLabel = g.makeLabel('name npc', MOMO.name);
      this.npcLabel.pos.set(pos.x, 0, pos.z);
      this.npcLabel.offset = 2.3;
      this.npcBang = g.makeLabel('hsmark doubt', '!');
      this.npcBang.pos.set(pos.x, 0, pos.z);
      this.npcBang.offset = 2.9;
    }

    fill(text) {
      const you = this.g.partnerName() || '친구';
      return text.replace(/\{me\}/g, this.g.nick() || '나').replace(/\{you\}/g, you);
    }

    say(lines, then) {
      lines.forEach((l) => this.queue.push(l));
      if (then) this.queue.push({ fn: then });
      if (!this.dialogOpen) this.next();
    }

    next() {
      if (this.typing) { this.typing = false; this.dom.text.textContent = this.full; return; }
      const item = this.queue.shift();
      if (!item) { this.close(); return; }
      if (item.fn) { item.fn(); this.next(); return; }
      const [who, text] = item;
      this.dialogOpen = true;
      U.show(this.dom.box, true);
      U.el('hud').classList.add('dialog-on');
      this.dom.face.textContent = who.face;
      this.dom.name.textContent = who.name;
      U.show(this.dom.name, !!who.name);
      this.full = this.fill(text);
      this.shown = 0;
      this.typing = true;
      this.dom.text.textContent = '';
      U.sfx.play('tap');
    }

    close() {
      this.dialogOpen = false;
      this.typing = false;
      U.show(this.dom.box, false);
      U.el('hud').classList.remove('dialog-on');
      this.g.updateQuest();
    }

    onStart() {
      const st = this.s.story;
      if (st.shownIntro < st.ch && this.ch.intro) {
        st.shownIntro = st.ch;
        this.g.growth.save();
        setTimeout(() => this.say(this.ch.intro), 700);
      }
    }

    talk() {
      const st = this.s.story;
      if (this.ch.id === 'prologue') { st.talked = 1; this.g.growth.save(); this.check(); return; }
      const hints = {
        first: '그림자 머리 위 ❓는 눈치챈 것, ❗는 쫓아오는 걸세. 바닥의 빛줄기가 그림자의 눈이라네.',
        four: '촛불 곁은 밝아서 잘 들킨다네. 앉아서 살금살금 다가가 보게.',
        together: '팜게임에서 👥 함께하기 방에 친구가 있으면, 🌙을 눌렀을 때 친구에게 초대가 간다네.',
        free: '꾸미기는 👗 버튼에서! 펫마다 숨바꼭질 특기가 다르다네, 부엉!'
      };
      this.say([[MOMO, hints[this.ch.id] || '부엉?']]);
    }

    check() {
      const s = this.s, ch = this.ch;
      if (!ch.done(s) || this.dialogOpen) return;
      s.story.ch = Math.min(s.story.ch + 1, CHAPTERS.length - 1);
      this.g.growth.save();
      U.sfx.play('unlock');
      this.say(ch.outro || [], () => {
        this.g.toast(`📖 ${this.ch.title} 시작!`, 3000);
        this.g.updateQuest();
      });
    }

    goalText() { return this.ch.goal; }

    update(dt) {
      const g = this.g;
      this.acc += dt;
      if (this.typing) {
        this.shown += dt * 38;
        const n = Math.min(this.full.length, Math.floor(this.shown));
        this.dom.text.textContent = this.full.slice(0, n);
        if (n >= this.full.length) this.typing = false;
      }
      if (this.npc) {
        this.npc.userData.update(dt, g.time);
        const want = Math.atan2(g.player.pos.x - this.npc.position.x, g.player.pos.z - this.npc.position.z);
        this.npc.rotation.y = U.dampAngle(this.npc.rotation.y, want, 3, dt);
        const vis = !(g.hs && g.hs.active);
        this.npc.visible = vis;
        this.npcLabel.visible = vis;
        this.npcBang.visible = vis && this.ch.id === 'prologue';
      }
      if (this.acc > 0.5) { this.acc = 0; if (!(g.hs && g.hs.active)) this.check(); }
    }
  }

  AGP.Story = Story;
})();
