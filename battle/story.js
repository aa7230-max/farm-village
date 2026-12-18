/* 📖 스토리 모드 "팟의 벽" — 챕터 보스를 깨야만 신규 스킬 해금 */
export const STORY_KEY = 'pot-story-v1';
export const CHAPTERS = [
  { n:1, town:'노을마을', boss:'그림자 기사', skill:'shadow', skillN:18, skillKr:'그림자 이동', em:'🌑',
    lines:[['촌장','차원이 깨졌어요. 벽 너머 그림자가 마을로 들어오고 있어요.'],['뮤즈','걱정 마세요. 수인과 음성으로 기술을 쓰면 돼요.'],['주민','그림자 기사가 종탑 아래에 있어요! 뒤를 조심하세요!']],
    clear:'노을마을을 지켰다. 그림자가 뮤즈의 발밑으로 스며든다.' },
  { n:2, town:'강마을', boss:'붉은 여우', skill:'mirror', skillN:15, skillKr:'거울 복제', em:'🪞',
    lines:[['주민','강물에 비친 여우가 둘로 보여요…']], clear:'강마을의 거울이 맑아졌다.' },
  { n:3, town:'황혼도시', boss:'해골왕', skill:'chain', skillN:17, skillKr:'번개 사슬', em:'⚡',
    lines:[['촌장','해골왕의 번개가 도시를 묶고 있어요.']], clear:'황혼도시의 사슬이 끊어졌다.' },
  { n:4, town:'별빛 최종벽', boss:'차원의 손', skill:'timestop', skillN:14, skillKr:'시간 정지', em:'⏳',
    lines:[['뮤즈','마지막 벽. 시간을 붙잡아야 해요.']], clear:'벽 밖 세상이 열렸다.' },
];
export function loadStory(){ try{ const v=JSON.parse(localStorage.getItem(STORY_KEY)||'{}'); return {cleared:v.cleared||[], unlocked:v.unlocked||[], grades:v.grades||{}}; }catch(e){ return {cleared:[],unlocked:[],grades:{}}; } }
export function saveStory(s){ try{ localStorage.setItem(STORY_KEY, JSON.stringify(s)); }catch(e){} return s; }
export function storyUnlocked(key){ return loadStory().unlocked.includes(key); }
export const DEMON_CHAPTERS=[
  { n:101, town:'검정 구멍 1', boss:'용암 외눈 거인', em:'👁️', lines:[['뮤즈','하늘에 검정 구멍이 열렸어요… 저 안에서 거대한 게 나오고 있어요!'],['촌장','외눈 거인이에요! 눈이 불타는 동안은 조심하세요!']], clear:'용암 외눈 거인이 검정 구멍 속으로 가라앉았다. 하지만 구멍은 아직 닫히지 않았다…' },
  { n:102, town:'검정 구멍 2', boss:'해골 촉수 마왕', em:'💀', lines:[['뮤즈','구멍이 더 커졌어요. 해골 마왕이 촉수를 뻗어 오고 있어요!'],['촌장','마지막이에요! 구멍을 닫아 주세요!']], clear:'해골 촉수 마왕이 무너지고, 하늘의 검정 구멍이 서서히 닫혔다.' },
];
export function clearChapter(n, hpPct=50){
  const s=loadStory(), ch=CHAPTERS.find(c=>c.n===n)||DEMON_CHAPTERS.find(c=>c.n===n); if(!ch) return s;
  if(!s.cleared.includes(n)) s.cleared.push(n);
  const first=!!ch.skill&&!s.unlocked.includes(ch.skill);
  if(first) s.unlocked.push(ch.skill);
  const grade=hpPct>=75?'S':hpPct>=50?'A':hpPct>=25?'B':'C';
  const rank={S:4,A:3,B:2,C:1}; if(!s.grades[n]||rank[grade]>rank[s.grades[n]]) s.grades[n]=grade;
  saveStory(s);
  showUnlock(ch, grade, first);
  return s;
}
function showUnlock(ch, grade, first){
  document.getElementById('potUnlock')?.remove();
  const w=document.createElement('div'); w.id='potUnlock';
  w.style.cssText='position:fixed;inset:0;z-index:220;display:flex;align-items:center;justify-content:center;background:rgba(5,3,18,.78);padding:14px;font-family:inherit';
  w.innerHTML=`<div style="width:min(430px,94vw);text-align:center;color:#fff6dc;background:linear-gradient(165deg,#17102e,#05030f);border:3px solid #ffd34d;border-radius:22px;padding:22px 18px;box-shadow:0 0 44px rgba(255,211,77,.45)">
    <div style="font-size:13px;letter-spacing:.35em;opacity:.8">${ch.n>100?'DEMON STAGE '+(ch.n-100):'CHAPTER '+ch.n} CLEAR · ${grade}등급</div>
    <div style="font-size:64px;margin:8px 0;filter:drop-shadow(0 0 18px #8a5cff)">${ch.em}</div>
    <h2 style="margin:0;font-size:27px">${ch.skill?(first?'새 기술 획득!':'다시 클리어!'):ch.boss+' 격파!'}</h2>
    ${ch.skill?`<p style="font-weight:900;font-size:19px;margin:8px 0">${ch.skillN}번 ${ch.skillKr}</p>`:''}
    <p style="opacity:.88;line-height:1.5">${ch.clear}${ch.skill?`<br>음성 “${ch.skillN}번” 또는 “${ch.skillKr}”로 전 모드에서 쓸 수 있어요.`:''}</p>
    <button id="potUnlockOk" style="padding:12px 26px;border-radius:999px;border:2px solid #3b2a1a;background:linear-gradient(160deg,#ffd34d,#ff9f5a);font-weight:900;font-size:16px;cursor:pointer;font-family:inherit">좋아!</button></div>`;
  document.body.appendChild(w);
  w.querySelector('#potUnlockOk').onclick=()=>w.remove();
}
export function openStory(startBoss){
  document.getElementById('potStory')?.remove();
  const s=loadStory();
  const w=document.createElement('div'); w.id='potStory';
  w.style.cssText='position:fixed;inset:0;z-index:210;display:flex;align-items:center;justify-content:center;background:rgba(10,6,28,.72);padding:calc(10px + env(safe-area-inset-top,0px)) 10px calc(10px + env(safe-area-inset-bottom,0px));font-family:inherit;touch-action:pan-y;overscroll-behavior:contain';
  const cards=CHAPTERS.map(ch=>{
    const openCh=ch.n===1||s.cleared.includes(ch.n-1), done=s.cleared.includes(ch.n), un=s.unlocked.includes(ch.skill);
    return `<div style="border:2px solid ${done?'#ffd34d':'rgba(255,255,255,.25)'};border-radius:16px;padding:12px;background:rgba(255,255,255,.07);text-align:left">
      <b>${ch.n}장 ${ch.town}</b> <span style="float:right">${done?'✅ '+s.grades[ch.n]+'등급':openCh?'▶ 도전 가능':'🔒 잠김'}</span>
      <div style="font-size:12.5px;opacity:.88;margin:5px 0">보스: ${ch.boss}</div>
      <div style="display:flex;gap:9px;align-items:center"><span style="font-size:30px;${un?'':'filter:grayscale(1) brightness(.25)'}">${ch.em}</span>
      <span style="font-weight:900">${un?`${ch.skillN}번 ${ch.skillKr}`:`🔒 ${ch.skillN}번 ???`}<br><small style="opacity:.75">${un?'해금 완료 · 전 모드 사용 가능':'보스를 깨야만 얻을 수 있어요'}</small></span></div>
      ${ch.n===1?`<button data-boss="1" style="margin-top:9px;width:100%;padding:10px;border-radius:12px;border:2px solid #3b2a1a;background:linear-gradient(160deg,#ffd34d,#ff9f5a);font-weight:900;cursor:pointer;font-family:inherit">📖 이야기 듣고 보스전</button>`:`<div style="font-size:11.5px;opacity:.7;margin-top:8px">다음 업데이트에서 열려요</div>`}
    </div>`;
  }).join('') + DEMON_CHAPTERS.map(ch=>{
    const openCh=ch.n===101||s.cleared.includes(ch.n-1), done=s.cleared.includes(ch.n);
    return `<div style="border:2px solid ${done?'#ffd34d':'#ff5a3d'};border-radius:16px;padding:12px;background:linear-gradient(165deg,rgba(40,6,6,.85),rgba(8,2,14,.9));text-align:left">
      <b>🕳️ ${ch.town}</b> <span style="float:right">${done?'✅ '+s.grades[ch.n]+'등급':openCh?'▶ 도전 가능':'🔒 잠김'}</span>
      <div style="font-size:12.5px;opacity:.92;margin:5px 0">하늘 검정 구멍에서 나오는 거대한 마왕 · 보스: ${ch.boss}</div>
      <div style="display:flex;gap:9px;align-items:center"><span style="font-size:34px;filter:drop-shadow(0 0 10px #ff5a18)">${ch.em}</span>
      <span style="font-weight:900">${ch.boss}<br><small style="opacity:.78">하늘을 날며 싸우는 마왕전 · 체력이 아주 많아요</small></span></div>
      ${openCh?`<button data-demon="${ch.n}" style="margin-top:9px;width:100%;padding:10px;border-radius:12px;border:2px solid #3b2a1a;background:linear-gradient(160deg,#ff5a3d,#ffd34d);font-weight:900;cursor:pointer;font-family:inherit">🕳️ 이야기 듣고 마왕전</button>`:`<div style="font-size:11.5px;opacity:.7;margin-top:8px">검정 구멍 1을 깨면 열려요</div>`}
    </div>`;
  }).join('') + (()=>{ const fin=s.cleared.includes(4); return `<div style="border:2px solid ${fin?'#ffd34d':'rgba(255,255,255,.25)'};border-radius:16px;padding:12px;background:rgba(255,255,255,.07);text-align:left">
      <b>최종 해금</b> <span style="float:right">${fin?'▶ 해금 가능':'🔒 잠김'}</span>
      <div style="font-size:12.5px;opacity:.88;margin:5px 0">4장 차원의 손을 깨고 14번 시간 정지를 얻으면 열려요</div>
      <div style="display:flex;gap:9px;align-items:center"><span style="font-size:30px;filter:grayscale(1) brightness(.25)">🪐</span>
      <span style="font-weight:900">🔒 21번 ???<br><small style="opacity:.75">행성을 파괴할 만큼 거대한 마법진을 하늘에 그리는 최종기 · 고고도에서 미리보기만 볼 수 있어요</small></span></div>
    </div>`; })();
  w.innerHTML=`<style>#potStory,#potStory *{touch-action:pan-y!important}#potStoryCard{scrollbar-width:thin;scrollbar-color:rgba(255,211,77,.65) transparent}#potStoryCard::-webkit-scrollbar{width:6px}#potStoryCard::-webkit-scrollbar-thumb{background:rgba(255,211,77,.55);border-radius:99px}</style>
  <div id="potStoryCard" style="width:min(760px,96vw);max-height:calc(100dvh - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px) - 20px);overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;scrollbar-gutter:stable;color:#fff6dc;background:linear-gradient(165deg,#241850,#120c30);border:3px solid #8f74ff;border-radius:22px;padding:16px 16px 0">
    <h2 style="margin:0;text-align:center">📖 팟의 벽</h2>
    <p style="text-align:center;opacity:.88;margin:6px 0 12px">차원이 깨지며 넘어온 보스를 깨야만 새 기술을 얻을 수 있어요.</p>
    <div id="potStoryLines" style="display:none;background:rgba(0,0,0,.35);border-radius:14px;padding:12px;margin-bottom:12px;line-height:1.65"></div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px">${cards}</div>
    <div aria-hidden="true" style="height:18px"></div>
    <div style="position:sticky;bottom:0;z-index:2;margin:0 -16px;padding:12px 16px calc(12px + env(safe-area-inset-bottom,0px));background:linear-gradient(180deg,rgba(18,12,48,0),#120c30 30%);border-radius:0 0 19px 19px;text-align:center">
      <button id="potStoryClose" style="display:block;margin:0 auto;padding:10px 24px;border-radius:999px;border:2px solid rgba(255,255,255,.55);background:#241850;color:#fff6dc;font-weight:900;cursor:pointer;font-family:inherit">닫기</button>
    </div></div>`;
  document.body.appendChild(w);
  w.addEventListener('touchmove',e=>e.stopPropagation(),{passive:true});   // 전역 터치 차단이 모달 스크롤을 막지 않게
  w.querySelector('#potStoryClose').onclick=()=>w.remove();
  const showLines=(ch,tip)=>{
    const box=w.querySelector('#potStoryLines'); box.style.display='block';
    box.innerHTML=ch.lines.map(([who,line])=>`<div><b>${who}</b> “${line}”</div>`).join('')+
      `<div style="margin-top:8px;opacity:.9">${tip}</div>
       <button id="potBossGo" style="margin-top:10px;width:100%;padding:12px;border-radius:12px;border:2px solid #3b2a1a;background:linear-gradient(160deg,#ff5a6a,#ffd34d);font-weight:900;font-size:16px;cursor:pointer;font-family:inherit">⚔️ ${ch.boss} 보스전 시작</button>`;
    box.scrollIntoView({block:'nearest',behavior:'smooth'});
    box.querySelector('#potBossGo').onclick=()=>{ w.remove(); startBoss && startBoss(ch.n); };
  };
  w.querySelector('[data-boss]')?.addEventListener('click',()=>showLines(CHAPTERS[0],'튜토리얼: 왼손 방향 · 오른손 수인 · 음성 번호. 보스 그림자 기사를 쓰러뜨리세요!'));
  w.querySelectorAll('[data-demon]').forEach(b=>b.addEventListener('click',()=>{
    const ch=DEMON_CHAPTERS.find(c=>c.n===Number(b.dataset.demon));
    if(ch) showLines(ch,'하늘 검정 구멍에서 마왕이 솟아올라요. 날아올라 싸우고, 스킬 예고 0.3초를 보고 피하세요!');
  }));
}
window.PotStory={loadStory,storyUnlocked,clearChapter,openStory,CHAPTERS,DEMON_CHAPTERS};
