/* 🎙️ 음성 공격 — Web Speech API(ko-KR) 공유 모듈
   연습장·1:1 마법대결·모험이 같은 매칭 규칙을 써요. 음성은 기기/브라우저가 처리하고
   이 게임 서버로 전송하지 않아요(브라우저 음성 인식 서비스 정책은 브라우저를 따라요).
   켤 때 마이크 권한을 명시적으로 요청하고, 거부·미지원이면 이유와 해결법을 알려요. */

export const VOICE_ALIASES = {
  fire: ['화염구', '화염', '불꽃', '불덩이', '파이어', '불꽂', '불꽃아', '불'],
  frost: ['서리 창', '서리창', '서리', '얼음 창', '얼음창', '얼음', '어름', '얼름'],
  meteor: ['유성 낙하', '유성', '운석', '별똥별', '운색', '운석아'],
  volley: ['삼연사', '연사', '화살 세 발'],
  rain: ['화살비', '화살 비'],
  pierce: ['바람 관통', '관통', '바람 화살'],
  wave: ['검기', '초승달'],
  whirl: ['회오리 베기', '회오리'],
  slam: ['대지 강타', '강타', '내려찍기'],
  blackhole: ['블랙홀', '블랙 홀', '블렉홀', '검은 구멍', '검정 구멍'],
  voidgrip: ['공허의 움켜쥠', '움켜쥐어', '움켜쥠', '움켜줘', '움켜쥐', '거대한 팔', '공허의 손', '공허'],
  kon: ['차원 여우', '여우 소환', '물어버려', '콘', '콩', '여우'],
  sinkhole: ['싱크홀', '싱크 홀', '씽크홀', '소용돌이 구멍', '바닥 구멍', '구멍으로 떨어져'],
  bigslash: ['크게 베어', '베어버려', '네 조각', '사등분', '베기', '배기', '베어', '배어'],
  book1: ['무한방어막', '무한 방어막', '무한', '방어막'], book2: ['푸른인력구', '인력구'], book3: ['붉은척력구', '척력구'],
  book4: ['보라허식구', '허식구'], book5: ['검은섬광', '섬광'], book6: ['그림자소환', '소환'], book7: ['그림자이동'],
  book8: ['피의칼날', '칼날'], book9: ['피의소용돌이'], book10: ['저주못박기', '못박기'], book11: ['공간베기'],
  book12: ['영역전개', '영역 전개', '영역'], book13: ['정지영역'], book14: ['참격영역', '참격'], book15: ['얼음결정', '결정'],
  book16: ['화염화살'], book17: ['번개창', '번개'], book18: ['중력압축', '중력'], book19: ['반중력도약', '반중력'],
  book20: ['반전회복', '반전 회복', '회복'],
};
const norm = (s) => String(s || '').replace(/[\s.,!?~]/g, '').toLowerCase().replace(/(해줘|해라|스킬|공격|발동|써줘|써라|아|야)$/, '');

/** 인식 문장에서 스킬 키 찾기 — 긴 별칭부터(예: '화살비'가 '화살'보다 먼저) */
const NUM_WORDS = { '1': 0, '일': 0, '하나': 0, '첫': 0, '2': 1, '이': 1, '둘': 1, '두': 1, '3': 2, '삼': 2, '셋': 2, '세': 2, '4': 3, '사': 3, '넷': 3, '네': 3, '5': 4, '오': 4, '다섯': 4, '6': 5, '육': 5, '여섯': 5, '7': 6, '칠': 6, '일곱': 6, '8': 7, '팔': 7, '여덟': 7 };
export function matchVoiceSkill(text, allowedKeys = null) {
  const t = norm(text);
  if (!t) return null;
  // 🔢 번호 명령: '1번'~'20번' → 📚 스킬 창 번호(bookN). 스킬 창이 없으면 예전 1~8 순서.
  const KNUM = { 스무:20, 열아홉:19, 열여덟:18, 열일곱:17, 열여섯:16, 열다섯:15, 열넷:14, 열셋:13, 열둘:12, 열하나:11, 십구:19, 십팔:18, 십칠:17, 십육:16, 십오:15, 십사:14, 십삼:13, 십이:12, 십일:11, 이십:20, 십:10, 열:10, 아홉:9, 구:9, 여덟:8, 일곱:7, 여섯:6, 다섯:5, 넷:4, 셋:3, 둘:2, 하나:1, 팔:8, 칠:7, 육:6, 오:5, 사:4, 삼:3, 이:2, 일:1 };
  const num = t.match(/(\d{1,2}|스무|열아홉|열여덟|열일곱|열여섯|열다섯|열넷|열셋|열둘|열하나|십구|십팔|십칠|십육|십오|십사|십삼|십이|십일|이십|아홉|여덟|일곱|여섯|다섯|하나|넷|셋|둘|십|열|구|팔|칠|육|오|사|삼|이|일)번/);
  if (num && allowedKeys && allowedKeys.length) {
    const n = /^\d+$/.test(num[1]) ? +num[1] : KNUM[num[1]];
    if (n >= 1 && n <= 20 && allowedKeys.includes('book' + n)) return 'book' + n;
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
  // 🎧 유사 발음 보정 — 한 글자 틀린 인식도 후보로 잡아요(긴 별칭만, 오인식 방지)
  const dist1 = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, d = 0;
    while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; } else { if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } } }
    return d + (a.length - i) + (b.length - j) <= 1; };
  for (const [a, key] of pairs) if (a.length >= 3 && dist1(t, a)) return key;
  return null;
}

const isWebView = () => /; wv\)|WebView/i.test(navigator.userAgent || '');
function unsupportedMsg() {
  return isWebView()
    ? '이 앱 버전은 음성 인식을 지원하지 않아요. 마이크 권한이 들어간 새 팜게임 APK를 설치해 주세요.'
    : '이 브라우저는 음성 인식을 지원하지 않아요. 크롬에서 열거나 버튼으로 공격해 주세요.';
}
const DENIED_MSG = '마이크 권한이 꺼져 있어요. 앱이면 설정 → 앱 → 팜게임 → 권한 → 마이크를 허용하고, 브라우저면 주소창 🔒 → 마이크 허용 후 다시 눌러 주세요.';

export function createVoice(opts = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const native = window.FarmNativeVoice || null;   // 📱 새 APK 네이티브 음성 인식 브릿지
  let rec = null, on = false, wantOn = false, lastFireAt = 0, lastText = '';
  let status = (SR || native) ? 'idle' : 'unsupported';
  let reason = '', level = 0, lastHeardAt = 0, silenceTimer = null;
  let lastError = (SR || native) ? '' : 'unsupported';
  const coolMs = opts.coolMs ?? 900;   // 연속 인식 중복 발동 방지
  function state() { return { supported: !!(SR || native), native: !!native, on, wantOn, lastText, status, lastError, reason, level, webview: isWebView() }; }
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
  function handleText(text, isFinal) {
    const cands = (Array.isArray(text) ? text : [text]).map((x) => String(x || '').trim()).filter(Boolean);
    if (!cands.length) return;
    text = cands[0];
    lastText = text; lastHeardAt = performance.now(); reason = ''; emit();
    // 후보 5개 전부 검사 — 짧은 명령은 1순위 후보가 틀리는 일이 잦아요
    const keys = opts.allowedKeys ? opts.allowedKeys() : null;
    let key = null;
    for (const c of cands) { key = matchVoiceSkill(c, keys); if (key) { lastText = c; break; } }
    if (!key) return;
    const now = performance.now();
    if (now - lastFireAt < coolMs) return;
    lastFireAt = now;
    if (opts.onSkill) opts.onSkill(key, text);
  }
  function startNative() {
    window.__farmVoiceResult = (text, isFinal) => { if (wantOn) handleText(text, !!isFinal); };
    window.__farmVoiceState = (st, extra) => {
      if (!wantOn) return;
      if (st === 'listening') { on = true; status = 'listening'; lastError = ''; }
      else if (st === 'requesting') { status = 'requesting'; }
      else if (st === 'rms') { level = Math.max(0, Math.min(1, ((+extra || 0) + 2) / 12)); }
      else if (st === 'reason') { reason = String(extra || ''); }
      emit();
    };
    window.__farmVoiceError = (code) => {
      if (!wantOn) return;
      if (code === 'denied') fail('denied', DENIED_MSG);
      else if (code === 'no-mic') fail('no-mic', '마이크를 찾지 못했어요. 연결을 확인하고 다시 눌러 주세요.');
      else if (code === 'unsupported') fail('unsupported', unsupportedMsg());
      else { lastError = String(code || 'error'); reason = lastError; status = 'listening'; emit(); } // 일시 오류는 앱이 자동 재시작 — 이유만 표시
    };
    try {
      const ok = native.start();
      if (ok === false) return fail('unsupported', unsupportedMsg());
      status = 'requesting'; emit(); return true;
    } catch (e) { return fail('error', '앱 음성 인식을 시작하지 못했어요. 다시 눌러 보세요.'); }
  }
  function startRec() {
    rec = new SR();
    rec.lang = 'ko-KR';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = (r[0] && r[0].transcript || '').trim();
        if (text) { lastText = text; emit(); }
        if (!text) continue;   // 부분 인식(interim)도 명령이면 바로 발동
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
    if (!SR && !native) return fail('unsupported', unsupportedMsg());
    if (wantOn) return true;
    wantOn = true; status = 'requesting'; reason = ''; lastHeardAt = performance.now(); emit();
    clearInterval(silenceTimer);
    silenceTimer = setInterval(() => { if (wantOn && performance.now() - lastHeardAt > 7000 && !reason) { reason = 'no-speech'; emit(); } }, 1000);
    if (native) return startNative();   // 앱: 네이티브가 RECORD_AUDIO 권한 요청 + 인식
    const ok = await requestMic();
    if (!ok || !wantOn) { wantOn = false; emit(); return false; }
    return startRec();
  }
  function stop() {
    wantOn = false; on = false; status = (SR || native) ? 'idle' : 'unsupported'; reason = ''; level = 0; clearInterval(silenceTimer);
    try { native && native.stop(); } catch (e) { }
    try { rec && rec.stop(); } catch (e) { }
    rec = null; emit();
  }
  return {
    start, stop,
    toggle: async () => (wantOn ? (stop(), false) : start()),
    state, get on() { return wantOn; }, get supported() { return !!(SR || native); },
  };
}
