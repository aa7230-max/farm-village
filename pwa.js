/* 📲 앱으로 설치 (PWA) — 앱 스토어 없이 휴대폰 홈 화면에 팟 게임을 올려요.
   · 안드로이드(크롬·삼성 인터넷): 설치 버튼을 누르면 바로 설치 창이 떠요.
   · 아이폰(사파리): 버튼을 누르면 '공유 → 홈 화면에 추가' 방법을 알려 줘요.
   · 카카오톡·인스타 같은 앱 안 브라우저에서는 설치와 카메라가 막혀서, 크롬/사파리로 열라고 안내해요.
   · 이미 앱으로 열었으면 버튼을 숨겨요. */
(function () {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => { try { reg.update(); } catch (e) { } }).catch(() => { });
    });
    // 새 서비스 워커가 자리를 잡으면 한 번만 새로고침해서 새 화면을 바로 보여 줘요
    let swReloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (swReloaded) return; swReloaded = true;
      try { if (sessionStorage.getItem('farmSwReload') === '1') return; sessionStorage.setItem('farmSwReload', '1'); } catch (e) { }
      location.reload();
    });
  }
  const ua = navigator.userAgent;
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const inApp = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp/i.test(ua);
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; show(); });
  window.addEventListener('appinstalled', () => { deferred = null; const b = document.getElementById('bInstall'); if (b) b.style.display = 'none'; say('📲 설치됐어요! 홈 화면의 팟 게임 아이콘으로 열어요'); });
  function say(t) {
    if (typeof toast === 'function') { try { toast(t); return; } catch (e) { } }
    alert(t);
  }
  function guide() {
    if (deferred) { deferred.prompt(); deferred.userChoice.finally(() => { deferred = null; }); return; }
    if (inApp) { say('카카오톡·인스타 안에서는 설치가 안 돼요. 오른쪽 위 ⋮ 메뉴에서 "다른 브라우저로 열기"(크롬/사파리)를 눌러 주세요'); return; }
    if (ios) { say('사파리 아래쪽 공유 버튼(□↑) → "홈 화면에 추가"를 누르면 앱처럼 설치돼요'); return; }
    say('크롬 오른쪽 위 ⋮ 메뉴 → "앱 설치" 또는 "홈 화면에 추가"를 눌러 주세요');
  }
  function show() {
    if (standalone) return;
    const b = document.getElementById('bInstall');
    if (b) b.style.display = '';
  }
  function wire() {
    const b = document.getElementById('bInstall');
    if (!b) return;
    b.onclick = guide;
    // 휴대폰에서는 처음부터 보여 줘요(아이폰·앱 안 브라우저는 안내로 대신)
    if (!standalone && (deferred || ios || inApp || /Android/i.test(ua))) b.style.display = '';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
