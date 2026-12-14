/* GameIntegrations — Supabase / Dify / Langflow 연동 (가벼운 선택 연동)
   설정이 없으면 아무 네트워크도 쓰지 않고 로컬 저장으로만 동작합니다.
   키는 코드에 넣지 않습니다. 연동 버튼에서 입력한 값은 이 기기 localStorage에만 저장됩니다.
   OpenHands / Browser Use는 게임 런타임이 아니라 개발·자동 테스트 도구입니다 (docs/integrations.md). */
(function(){
"use strict";
var KEY="game-integrations-config-v1", LOCAL="game-integrations-local-v1";
function cfg(){try{return JSON.parse(localStorage.getItem(KEY)||"{}")}catch(e){return{}}}
function setCfg(c){try{localStorage.setItem(KEY,JSON.stringify(c||{}))}catch(e){}}
function local(){try{return JSON.parse(localStorage.getItem(LOCAL)||"[]")}catch(e){return[]}}
function saveLocal(r){var a=local();a.push(r);try{localStorage.setItem(LOCAL,JSON.stringify(a.slice(-200)))}catch(e){}return r}
function timeoutFetch(url,opt,ms){var c=new AbortController();var t=setTimeout(function(){c.abort()},ms||8000);opt=opt||{};opt.signal=c.signal;return fetch(url,opt).finally(function(){clearTimeout(t)})}
/* Supabase: REST(PostgREST)만 사용, SDK를 불러오지 않아 로딩이 무거워지지 않습니다.
   필요한 테이블 예시는 docs/integrations.md의 SQL 참고. anon 키 + RLS 전제. */
async function supabaseSave(table,row){
  var c=cfg();
  if(!c.supabaseUrl||!c.supabaseAnonKey)return{ok:true,mode:"local",row:saveLocal({table:table,row:row,at:Date.now()})};
  var r=await timeoutFetch(c.supabaseUrl.replace(/\/$/,"")+"/rest/v1/"+encodeURIComponent(table),{
    method:"POST",headers:{"apikey":c.supabaseAnonKey,"Authorization":"Bearer "+c.supabaseAnonKey,"Content-Type":"application/json","Prefer":"return=representation"},
    body:JSON.stringify(row)});
  if(!r.ok)throw new Error("Supabase 저장 실패 "+r.status);
  return{ok:true,mode:"supabase",row:await r.json().catch(function(){return row})};
}
async function supabaseRanking(table,scoreCol,limit){
  var c=cfg();scoreCol=scoreCol||"score";limit=limit||20;
  if(!c.supabaseUrl||!c.supabaseAnonKey){
    return local().filter(function(x){return x.table===table}).map(function(x){return x.row})
      .sort(function(a,b){return (b[scoreCol]||0)-(a[scoreCol]||0)}).slice(0,limit);
  }
  var u=c.supabaseUrl.replace(/\/$/,"")+"/rest/v1/"+encodeURIComponent(table)+"?select=*&order="+encodeURIComponent(scoreCol)+".desc&limit="+limit;
  var r=await timeoutFetch(u,{headers:{"apikey":c.supabaseAnonKey,"Authorization":"Bearer "+c.supabaseAnonKey}});
  if(!r.ok)throw new Error("Supabase 랭킹 실패 "+r.status);
  return r.json();
}
/* Dify: 앱 API (chat-messages / workflows/run). 키는 사용자가 입력한 값만 사용. */
async function difyAsk(query,inputs){
  var c=cfg();
  if(!c.difyUrl||!c.difyKey)return{ok:false,mode:"local",text:"Dify 연동이 설정되지 않았어요. 연동 버튼에서 주소와 키를 넣어주세요."};
  var r=await timeoutFetch(c.difyUrl.replace(/\/$/,"")+"/chat-messages",{
    method:"POST",headers:{"Authorization":"Bearer "+c.difyKey,"Content-Type":"application/json"},
    body:JSON.stringify({inputs:inputs||{},query:String(query||""),response_mode:"blocking",user:c.userId||"game-user"})},30000);
  if(!r.ok)throw new Error("Dify 호출 실패 "+r.status);
  var j=await r.json();return{ok:true,mode:"dify",text:j.answer||"",raw:j};
}
/* Langflow: flow run API. 주소에 flow id까지 포함한 전체 run 주소를 넣는 방식. */
async function langflowRun(input,sessionId){
  var c=cfg();
  if(!c.langflowUrl)return{ok:false,mode:"local",text:"Langflow 연동이 설정되지 않았어요. 연동 버튼에서 run 주소를 넣어주세요."};
  var h={"Content-Type":"application/json"};if(c.langflowKey)h["x-api-key"]=c.langflowKey;
  var r=await timeoutFetch(c.langflowUrl,{method:"POST",headers:h,
    body:JSON.stringify({input_value:String(input||""),output_type:"chat",input_type:"chat",session_id:sessionId||c.userId||"game-user"})},30000);
  if(!r.ok)throw new Error("Langflow 호출 실패 "+r.status);
  var j=await r.json();
  var text="";try{text=j.outputs[0].outputs[0].results.message.text}catch(e){}
  return{ok:true,mode:"langflow",text:text,raw:j};
}
/* 문제 생성·설명: Dify 우선, 없으면 Langflow, 둘 다 없으면 로컬 안내 */
async function aiExplain(prompt){
  var c=cfg();
  if(c.difyUrl&&c.difyKey)return difyAsk(prompt);
  if(c.langflowUrl)return langflowRun(prompt);
  return{ok:false,mode:"local",text:"AI 연동(Dify/Langflow)이 아직 설정되지 않았어요."};
}
function status(){var c=cfg();return{supabase:!!(c.supabaseUrl&&c.supabaseAnonKey),dify:!!(c.difyUrl&&c.difyKey),langflow:!!c.langflowUrl}}
/* 작은 설정 UI — 버튼 하나만, 열 때만 DOM 생성 */
function openPanel(){
  var c=cfg();
  var old=document.getElementById("gi-panel");if(old){old.remove();return}
  var d=document.createElement("div");d.id="gi-panel";
  d.style.cssText="position:fixed;inset:auto 12px 56px 12px;max-width:520px;margin:auto;background:#fff;color:#222;border:1px solid #ccc;border-radius:14px;padding:14px;z-index:99999;font:14px/1.5 sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.25);max-height:75vh;overflow:auto";
  function field(label,name,ph){return '<label style="display:block;margin:8px 0">'+label+'<input data-k="'+name+'" value="'+String(c[name]||"").replace(/"/g,"&quot;")+'" placeholder="'+ph+'" style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #bbb;border-radius:8px"></label>'}
  d.innerHTML="<b>연동 설정</b> <span style='color:#666'>(비워두면 로컬 저장으로 동작, 키는 이 기기에만 저장)</span>"
    +field("Supabase 주소","supabaseUrl","https://xxxx.supabase.co")
    +field("Supabase anon 키","supabaseAnonKey","anon public key")
    +field("Dify 주소","difyUrl","https://api.dify.ai/v1")
    +field("Dify 키","difyKey","app-...")
    +field("Langflow run 주소","langflowUrl","http://localhost:7860/api/v1/run/<flow-id>")
    +field("Langflow 키(선택)","langflowKey","")
    +'<div style="display:flex;gap:8px;margin-top:10px"><button id="gi-save" style="flex:1;padding:10px;border-radius:8px">저장</button><button id="gi-close" style="flex:1;padding:10px;border-radius:8px">닫기</button></div>'
    +'<p id="gi-msg" style="color:#555"></p>';
  document.body.appendChild(d);
  d.querySelector("#gi-close").onclick=function(){d.remove()};
  d.querySelector("#gi-save").onclick=function(){
    var n={};d.querySelectorAll("input[data-k]").forEach(function(i){n[i.dataset.k]=i.value.trim()});
    setCfg(n);d.querySelector("#gi-msg").textContent="저장했어요. 상태: "+JSON.stringify(status());
  };
}
function mount(){
  if(document.getElementById("gi-btn"))return;
  var b=document.createElement("button");b.id="gi-btn";b.textContent="🔌 연동";
  b.style.cssText="position:fixed;left:12px;bottom:12px;z-index:99998;padding:8px 12px;border-radius:999px;border:1px solid #bbb;background:rgba(255,255,255,.92);font:13px sans-serif";
  b.onclick=openPanel;document.body.appendChild(b);
}
window.GameIntegrations={config:cfg,setConfig:setCfg,status:status,supabaseSave:supabaseSave,supabaseRanking:supabaseRanking,difyAsk:difyAsk,langflowRun:langflowRun,aiExplain:aiExplain,openPanel:openPanel};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount);else mount();
})();
