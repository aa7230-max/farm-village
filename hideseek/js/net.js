/* 같은 팜게임 방(6자리 코드) 친구와 숨바꼭질을 함께 하는 연결.
   팜게임이 쓰는 Supabase 실시간 채널을 그대로 쓰되, 숨바꼭질 전용 채널(hs:코드)에 들어가요.
   - presence: 지금 숨바꼭질 화면에 누가 있는지 (이름·직업·색)
   - broadcast 'm': 게임 메시지 {t, from, to?, ...}
   방 코드가 없으면 혼자 하기만 돼요. */
(function () {
  'use strict';
  const AGP = (window.AGP = window.AGP || {});

  const SB_URL = 'https://jozajkvlihkzdngstwgl.supabase.co';
  const SB_KEY = 'sb_publishable_Vs4P0TfjQ9qCvSYUs-tmaA_CKRVis_D';
  const ROOM_RE = /^\d{6}$/;

  class Net {
    constructor() {
      this.handlers = {};
      this.peers = {};
      this.ch = null;
      this.sb = null;
      this.code = null;
      this.open = false;
      this.me = 'h' + Math.random().toString(36).slice(2, 10);
      this.meta = {};
    }

    available() { return !!(window.supabase && window.supabase.createClient); }
    on(type, fn) { (this.handlers[type] = this.handlers[type] || []).push(fn); }
    emit(type, msg) { (this.handlers[type] || []).forEach((fn) => { try { fn(msg); } catch (e) { console.error(e); } }); }

    start(code, meta) {
      if (!ROOM_RE.test(code || '') || !this.available()) return false;
      this.meta = meta || {};
      this.code = code;
      try {
        this.sb = this.sb || window.supabase.createClient(SB_URL, SB_KEY, { realtime: { params: { eventsPerSecond: 20 } } });
      } catch (e) { console.warn('supabase', e); return false; }
      const ch = this.sb.channel('hs:' + code, { config: { broadcast: { self: false }, presence: { key: this.me } } });
      ch.on('broadcast', { event: 'm' }, ({ payload }) => {
        const m = payload;
        if (!m || m.from === this.me || typeof m.t !== 'string') return;
        if (m.to && m.to !== this.me) return;
        if (!this.peers[m.from] && m.t !== 'bye') this.peers[m.from] = { id: m.from, nick: m.n || '친구', seen: performance.now() };
        if (this.peers[m.from]) this.peers[m.from].seen = performance.now();
        this.emit(m.t, m);
      });
      ch.on('presence', { event: 'sync' }, () => this.syncPeers());
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.open = true;
          ch.track(Object.assign({ id: this.me, at: Date.now() }, this.meta));
          this.emit('open', {});
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          this.open = false;
          this.emit('down', { status });
        }
      });
      this.ch = ch;
      return true;
    }

    syncPeers() {
      if (!this.ch) return;
      const st = this.ch.presenceState();
      const now = {};
      Object.keys(st).forEach((k) => {
        if (k === this.me) return;
        const meta = (st[k] && st[k][0]) || {};
        now[k] = { id: k, nick: meta.n || '친구', cls: meta.k, color: meta.c, seen: performance.now() };
      });
      Object.keys(now).forEach((k) => { if (!this.peers[k]) { this.peers[k] = now[k]; this.emit('peer_join', { uid: k, nick: now[k].nick }); } else Object.assign(this.peers[k], now[k]); });
      Object.keys(this.peers).forEach((k) => { if (!now[k]) { const p = this.peers[k]; delete this.peers[k]; this.emit('peer_left', { uid: k, nick: p.nick }); } });
    }

    stop() {
      if (this.ch) { try { this.send('bye', {}); this.sb.removeChannel(this.ch); } catch (e) {} }
      this.ch = null; this.open = false; this.peers = {};
    }

    send(type, data) {
      if (!this.ch || !this.open) return false;
      const m = Object.assign({}, data || {}, { t: type, from: this.me, n: this.meta.n });
      this.ch.send({ type: 'broadcast', event: 'm', payload: m });
      return true;
    }

    partnerOnline() { return this.open && Object.keys(this.peers).length > 0; }
    partnerList() { return Object.values(this.peers); }
  }

  AGP.Net = Net;
})();
