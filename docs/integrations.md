# 연동 (Supabase · Langflow · Dify · OpenHands · Browser Use)

무겁게 만들지 않는 것이 원칙입니다. 게임 런타임에는 `integrations.js`(약 7KB) 하나만
들어가고, 설정이 없으면 네트워크를 전혀 쓰지 않고 로컬 저장으로 동작합니다.
키·주소는 코드에 넣지 않습니다. 게임 안 **🔌 연동** 버튼에서 입력한 값은
그 기기의 `localStorage`에만 저장됩니다.

## 1. Supabase — 저장·랭킹
- 방식: SDK를 불러오지 않고 REST(PostgREST) `fetch`만 사용 (`GameIntegrations.supabaseSave / supabaseRanking`)
- 설정: 연동 버튼에 프로젝트 주소와 **anon public 키** 입력 (service_role 키 금지, RLS 켜기)
- 테이블 예시:

```sql
create table if not exists public.game_scores (
  id bigint generated always as identity primary key,
  game text not null,
  player text,
  score int not null default 0,
  detail jsonb,
  created_at timestamptz default now()
);
alter table public.game_scores enable row level security;
create policy "read scores" on public.game_scores for select using (true);
create policy "insert scores" on public.game_scores for insert with check (true);
```

- 라이선스: Apache-2.0 (https://github.com/supabase/supabase)

## 2. Dify — 문제 생성·설명
- 방식: 앱 API `POST {difyUrl}/chat-messages` (`GameIntegrations.difyAsk / aiExplain`)
- 설정: 연동 버튼에 주소(예: `https://api.dify.ai/v1`)와 앱 키 입력
- Dify에서 챗봇/워크플로 앱을 만들고, 입력 변수로 과목·범위·난이도를 받게 하면
  단답카드 문제 생성·해설, 팜게임 퀘스트/대사 생성에 쓸 수 있습니다.
- 라이선스: Dify Open Source License (Apache-2.0 기반, 추가 조건 있음 — 멀티테넌트 호스팅 등).
  코드를 복사해 넣지 않고 API로만 연동합니다. (https://github.com/langgenius/dify)

## 3. Langflow — 문제 생성·설명 플로
- 방식: flow run API (`GameIntegrations.langflowRun`), 주소에 flow id까지 포함한 전체 run 주소 입력
- 설정: 연동 버튼에 run 주소와 (필요하면) API 키 입력
- Langflow에서 교재 검색 → 문제 생성 → 검수 플로를 만들고 API로 호출하는 구조입니다.
- 라이선스: MIT (https://github.com/langflow-ai/langflow)

## 4. OpenHands — 개발 도구 (게임 런타임 아님)
- 저장소 작업을 맡기는 자율 코딩 에이전트입니다. 게임 파일에 넣지 않습니다.
- 사용법·작업 지시 템플릿: `tools/integrations/openhands.md`
- 라이선스: MIT (https://github.com/OpenHands/OpenHands, enterprise 폴더는 별도)

## 5. Browser Use — 자동 테스트 도구 (게임 런타임 아님)
- 브라우저를 조작해 게임을 열어보는 스모크 테스트용입니다. 게임 파일에 넣지 않습니다.
- 스크립트: `tools/integrations/browser_use_smoke.py` (선택 설치, 키는 환경변수)
- 라이선스: MIT (https://github.com/browser-use/browser-use)

## 로딩 영향
- 추가 파일은 `integrations.js` 약 7KB뿐이고, 버튼을 누르거나 연동 함수를 부르기 전에는
  어떤 외부 요청도 하지 않습니다. Supabase SDK·Dify/Langflow 서버는 게임에 포함되지 않습니다.
