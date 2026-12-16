/* 🎙️ 음성 공격 — Web Speech API(ko-KR) 공유 모듈
   연습장·1:1 마법대결·모험이 같은 매칭 규칙을 써요. 음성은 기기/브라우저가 처리하고
   이 게임 서버로 전송하지 않아요(브라우저 음성 인식 서비스 정책은 브라우저를 따라요).
   미지원·권한 거부면 onError로 안내하고 터치 조작은 그대로예요. */

export const VOICE_ALIASES = {
  fire: ['화염구', '화염', '불꽃', '불덩이', '파이어', '불'],
  frost: ['서리 창', '서리창', '서리', '얼음 창', '얼음창', '얼음'],
  meteor: ['유성 낙하', '유성', '운석', '별똥별'],
  volley: ['삼연사', '연사', '화살 세 발'],
  rain: ['화살비', '화살 비'],
  pierce: ['바람 관통', '관통', '바람 화살'],
  wave: ['검기', '초승달'],
  whirl: ['회오리 베기', '회오리'],
  slam: ['대지 강타', '강타', '내려찍기'],
  blackhole: ['블랙홀', '검은 구멍', '검정 구멍', '공허'],
  voidgrip: ['공허의 움켜쥠', '움켜쥐어', '움켜쥠', '거대한 팔', '공허의 손'],
  kon: ['차원 여우', '여우 소환', '물어버려', '콘', '여우'],
};
const norm = (s) => String(s || '').replace(/[\s.,!?~]/g, '').toLowerCase();

/** 인식 문장에서 스킬 키 찾기 — 긴 별칭부터(예: '화살비'가 '화살'보다 먼저) */
const NUM_WORDS = { '1': 0, '일': 0, '하나': 0, '첫': 0, '2': 1, '이': 1, '둘': 1, '두': 1, '3': 2, '삼': 2, '셋': 2, '세': 2, '4': 3, '사': 3, '넷': 3, '네': 3, '5': 4, '오': 4, '다섯': 4, '6': 5, '육': 5, '여섯': 5 };
export function matchVoiceSkill(text, allowedKeys = null) {
  const t = norm(text);
  if (!t) return null;
  // 🔢 번호 명령: '1번' '1번 스킬' '일번' → 지금 직업 스킬 순서 1~4 (5번 = 공허의 움켜쥠, 6번 = 콘)
  const num = t.match(/(\d|일|이|삼|사|오|육|하나|둘|셋|넷|다섯|여섯|첫|두|세|네)번/);
  if (num && allowedKeys && allowedKeys.length) {
    const slot = NUM_WORDS[num[1]];
    if (slot !== undefined && allowedKeys[slot]) return allowedKeys[slot];
  }
  const pairs = [];
  for (const [key, aliases] of Object.entries(VOICE_ALIASES)) {
    if (allowedKeys && !allowedKeys.includes(key)) continue;
    for (const a of aliases) pairs.push([norm(a), key]);
  }
  pairs.sort((a, b) => b[0].length - a[0].length);
  for (const [a, key] of pairs) if (a && t.includes(a)) return key;
  return null;
}

export function createVoice(opts = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, on = false, wantOn = false, lastFireAt = 0, lastText = '';
  const coolMs = opts.coolMs ?? 900;   // 연속 인식 중복 발동 방지
  function state() { return { supported: !!SR, on, lastText }; }
  function emit() { if (opts.onState) opts.onState(state()); }
  function start() {
    if (!SR) { if (opts.onError) opts.onError('unsupported', '이 브라우저는 음성 인식을 지원하지 않아요. 버튼으로 공격해 주세요.'); emit(); return false; }
    if (on) return true;
    wantOn = true;
    rec = new SR();
    rec.lang = 'ko-KR';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = (r[0] && r[0].transcript || '').trim();
        if (text) { lastText = text; emit(); }
        if (!r.isFinal || !text) continue;
        const keys = opts.allowedKeys ? opts.allowedKeys() : null;
        let key = matchVoiceSkill(text, keys);
        if (!key && r.length > 1) for (let j = 1; j < r.length && !key; j++) key = matchVoiceSkill(r[j].transcript, keys);
        if (!key) continue;
        const now = performance.now();
        if (now - lastFireAt < coolMs) continue;   // 같은 명령 중복 방지
        lastFireAt = now;
        if (opts.onSkill) opts.onSkill(key, text);
      }
    };
    rec.onerror = (e) => {
      const err = e && e.error;
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        wantOn = false; on = false;
        if (opts.onError) opts.onError('denied', '마이크 권한이 거부됐어요. 브라우저 설정에서 허용하거나 버튼으로 공격해 주세요.');
      } else if (err === 'no-speech' || err === 'aborted') {
        // 조용하면 브라우저가 끊어요 — 켜 둔 상태면 onend에서 다시 시작
      } else if (opts.onError) opts.onError(err || 'error', '음성 인식이 잠깐 끊겼어요. 버튼으로도 공격할 수 있어요.');
      emit();
    };
    rec.onend = () => {
      on = false; emit();
      if (wantOn) setTimeout(() => { if (wantOn && !on) start(); }, 350);
    };
    try { rec.start(); on = true; emit(); return true; }
    catch (err) { on = false; emit(); return false; }
  }
  function stop() {
    wantOn = false; on = false;
    try { rec && rec.stop(); } catch (e) { }
    rec = null; emit();
  }
  return { start, stop, toggle: () => (wantOn ? (stop(), false) : start()), state, get on() { return wantOn; }, get supported() { return !!SR; } };
}
