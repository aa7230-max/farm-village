/* 🎙️ 음성 공격 — Web Speech API(ko-KR) 공유 모듈
   연습장·1:1 마법대결·모험이 같은 매칭 규칙을 써요. 음성은 기기/브라우저가 처리하고
   이 게임 서버로 전송하지 않아요(브라우저 음성 인식 서비스 정책은 브라우저를 따라요).
   켤 때 마이크 권한을 명시적으로 요청하고, 거부·미지원이면 이유와 해결법을 알려요. */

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
  sinkhole: ['싱크홀', '소용돌이 구멍', '바닥 구멍', '구멍으로 떨어져'],
  bigslash: ['크게 베어', '베어버려', '네 조각', '사등분', '베기'],
};
const norm = (s) => String(s || '').replace(/[\s.,!?~]/g, '').toLowerCase();

/** 인식 문장에서 스킬 키 찾기 — 긴 별칭부터(예: '화살비'가 '화살'보다 먼저) */
const NUM_WORDS = { '1': 0, '일': 0, '하나': 0, '첫': 0, '2': 1, '이': 1, '둘': 1, '두': 1, '3': 2, '삼': 2, '셋': 2, '세': 2, '4': 3, '사': 3, '넷': 3, '네': 3, '5': 4, '오': 4, '다섯': 4, '6': 5, '육': 5, '여섯': 5, '7': 6, '칠': 6, '일곱': 6, '8': 7, '팔': 7, '여덟': 7 };
export function matchVoiceSkill(text, allowedKeys = null) {
  const t = norm(text);
  if (!t) return null;
  // 🔢 번호 명령: '1번'~'8번' → 1~4 직업 스킬, 5 움켜쥠, 6 콘, 7 싱크홀, 8 베기
  const num = t.match(/(\d|일곱|여덟|하나|다섯|여섯|둘|셋|넷|일|이|삼|사|오|육|칠|팔|첫|두|세|네)번/);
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

const isWebView = () => /; wv\)|WebView/i.test(navigator.userAgent || '');
function unsupportedMsg() {
  return isWebView()
    ? '앱 안 화면(WebView)은 음성 인식을 지원하지 않아요. 크롬 브라우저에서 이 페이지를 열어 주세요.'
    : '이 브라우저는 음성 인식을 지원하지 않아요. 크롬에서 열거나 버튼으로 공격해 주세요.';
}
const DENIED_MSG = '마이크 권한이 꺼져 있어요. 주소창 🔒/설정 → 사이트 설정 → 마이크 허용 후 다시 눌러 주세요. 앱이면 설정 → 앱 → 마이크 권한도 켜 주세요.';

export function createVoice(opts = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, on = false, wantOn = false, lastFireAt = 0, lastText = '';
  let status = SR ? 'idle' : 'unsupported';   // idle|requesting|listening|denied|unsupported|error
  let lastError = SR ? '' : 'unsupported';
  const coolMs = opts.coolMs ?? 900;   // 연속 인식 중복 발동 방지
  function state() { return { supported: !!SR, on, wantOn, lastText, status, lastError, webview: isWebView() }; }
  function emit() { if (opts.onState) opts.onState(state()); }
  function fail(kind, msg) {
    wantOn = false; on = false; status = kind === 'denied' ? 'denied' : kind === 'unsupported' ? 'unsupported' : 'error';
    lastError = kind;
    if (opts.onError) opts.onError(kind, msg);
    emit();
    return false;
  }
  /** 마이크 권한을 먼저 명시 요청해요 — 권한 팝업이 확실히 뜨고, 거부 이유를 구분할 수 있어요. */
  async function requestMic() {
    if (!window.isSecureContext) return fail('insecure', '음성 인식은 https 주소에서만 돼요. https 링크로 열어 주세요.');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return true;   // 구형 브라우저는 인식기가 직접 물어봐요
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());   // 권한 확인용 — 실제 수음은 인식기가 해요
      return true;
    } catch (e) {
      const name = (e && e.name) || '';
      if (name === 'NotAllowedError' || name === 'SecurityError') return fail('denied', DENIED_MSG);
      if (name === 'NotFoundError' || name === 'OverconstrainedError') return fail('no-mic', '마이크를 찾지 못했어요. 마이크 연결을 확인하고 다시 눌러 주세요.');
      if (name === 'NotReadableError') return fail('busy', '마이크를 다른 앱이 쓰고 있어요. 그 앱을 닫고 다시 눌러 주세요.');
      return fail('error', `마이크를 열지 못했어요 (${name || '알 수 없음'}). 다시 눌러 보세요.`);
    }
  }
  function startRec() {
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
      const err = (e && e.error) || 'error';
      if (err === 'not-allowed' || err === 'service-not-allowed') { fail('denied', DENIED_MSG); return; }
      if (err === 'audio-capture') { fail('no-mic', '마이크를 찾지 못했어요. 연결을 확인하고 다시 눌러 주세요.'); return; }
      if (err === 'network') { lastError = 'network'; status = 'error'; if (opts.onError) opts.onError('network', '음성 인식 서버 연결이 끊겼어요. 인터넷 확인 후 다시 눌러 주세요.'); emit(); return; }
      if (err === 'no-speech' || err === 'aborted') { /* 조용하면 브라우저가 끊어요 — onend에서 다시 시작 */ }
      else { lastError = err; if (opts.onError) opts.onError(err, `음성 인식 오류 (${err}). 다시 눌러 보세요.`); }
      emit();
    };
    rec.onend = () => {
      on = false;
      if (wantOn) { status = 'listening'; emit(); setTimeout(() => { if (wantOn && !on) startRec(); }, 350); }
      else { if (status === 'listening') status = 'idle'; emit(); }
    };
    try { rec.start(); on = true; status = 'listening'; lastError = ''; emit(); return true; }
    catch (err) { on = false; return fail('error', '음성 인식을 시작하지 못했어요. 다시 눌러 보세요.'); }
  }
  async function start() {
    if (!SR) return fail('unsupported', unsupportedMsg());
    if (wantOn) return true;
    wantOn = true; status = 'requesting'; emit();
    const ok = await requestMic();
    if (!ok || !wantOn) { wantOn = false; emit(); return false; }
    return startRec();
  }
  function stop() {
    wantOn = false; on = false; status = SR ? 'idle' : 'unsupported';
    try { rec && rec.stop(); } catch (e) { }
    rec = null; emit();
  }
  return {
    start, stop,
    toggle: async () => (wantOn ? (stop(), false) : start()),
    state, get on() { return wantOn; }, get supported() { return !!SR; },
  };
}
