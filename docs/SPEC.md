# 오늘의 몸 (today-body) — 기획서

마운자로 치료 중 **체중 · 혈당 · 약 · 부작용 · 하루 일지**를 한곳에 기록하고, 진료 때 보여줄 요약을 만드는 개인용 웹앱.
안드로이드(갤럭시 폴드)와 맥북 양쪽에서 같은 데이터를 쓴다.

> 이 문서는 코딩 에이전트(Codex / Claude Code)가 읽고 바로 구현할 수 있게 쓴 기획서다.
> 개인 건강 데이터(실제 체중·약 이름 등)는 이 문서에 넣지 않는다. 초기 데이터는 `seed-private.csv`로 따로 두고 **저장소에 커밋하지 않는다.**

---

## 1. 만드는 이유 (사용자가 겪는 문제)

- 체중은 체중계 앱, 혈당은 따로, 약은 기억에 의존 → **흐름이 한눈에 안 보인다.**
- 주사 용량을 올린 뒤 체중 변화가 작아 보이면 "정체기인가?" 불안해진다 → **하루 숫자가 아니라 추세와 용량 구간별 변화**를 보여줘야 한다.
- 체중을 재는 시간이 들쭉날쭉(저녁/새벽/아침) → 수분 때문에 값이 흔들린다 → **측정 조건을 같이 기록**하고, 기본 그래프는 아침 공복 값 기준으로.
- 어지러움·메스꺼움이 생기면 원인을 구분하기 어렵다 → **증상을 적을 때 혈당을 바로 재서 같이 남기도록** 유도.
- 혈당이 안정되면서 다른 당뇨약 조정이 필요할 수 있다 → **진료 때 보여줄 요약과 질문 목록**이 필요하다.

## 2. 핵심 원칙

1. **10초 기록**: 아침에 체중·혈당·약 체크가 한 화면에서 끝나야 한다. 큰 버튼, 최소 입력.
2. **추세 우선**: 하루 값보다 7일 평균, 용량 구간별 변화를 먼저 보여준다.
3. **판단은 의료진이**: 앱은 용량·복용 조언을 하지 않는다. 안전 경고(저혈당, 심한 증상)만 띄우고 "진료 때 말하기"로 연결한다.
4. **두 기기 동기화**: 폰에서 적은 걸 맥북에서 바로 본다.
5. **내 데이터는 내 것**: 언제든 CSV로 내보내기/가져오기.

## 3. 기술 스택

| 영역 | 선택 | 이유 |
|---|---|---|
| 프레임워크 | Next.js (App Router) + TypeScript | 사용자가 주로 쓰는 스택 |
| DB / 인증 | Supabase (Postgres + Auth + RLS) | 두 기기 동기화, 행 단위 보안 |
| 배포 | Vercel (또는 셀프호스팅 Docker) | 둘 다 가능하게 환경변수만으로 전환 |
| 앱 형태 | **PWA** (홈 화면 설치) | 안드로이드 Chrome·맥 Chrome에서 앱처럼 설치, 스토어 불필요 |
| UI | Tailwind CSS + shadcn/ui | 빠른 구현, 다크모드 |
| 차트 | Recharts | 이동평균선·구간 배경 표시 쉬움 |
| 날짜 | date-fns + date-fns-tz | **모든 날짜는 Asia/Seoul 기준**으로 "하루"를 나눔 |
| 검증 | zod | 입력값 범위 체크 |
| PDF/인쇄 | 인쇄 전용 CSS 페이지 (`/report/print`) | 브라우저 "PDF로 저장" 사용, 별도 라이브러리 불필요 |

인증: Supabase 이메일 매직링크 + (선택) Google 로그인. 사용자는 1명이지만 **RLS는 반드시 켠다.**

## 4. 화면 구성

모바일은 하단 탭 5개, 맥북(가로 1024px 이상)은 왼쪽 사이드바. 버튼은 크게(최소 높이 48px), 글자는 모바일에서도 16px 이상.

### 4-1. 오늘 (홈) — 가장 중요

```
┌─────────────────────────────┐
│ 12월 19일 (금)   주사 D-2    │
│ [⚠ 경고 배너 — 있을 때만]     │
├─────────────────────────────┤
│ 오늘 체크                     │
│ ☐ 아침 약   ☐ 저녁 약         │
│ ☐ 마운자로 5.0mg (주사일만)   │
├─────────────────────────────┤
│ [ 체중 ]  [ 혈당 ]            │  ← 큰 버튼 2×2
│ [ 증상 ]  [ 메모 ]            │
├─────────────────────────────┤
│ 시작 대비  −7.0kg (−7.4%)     │
│ 7일 평균  87.4kg  ↓0.6kg/주   │
│ 최근 공복혈당  84 (7일 평균 86)│
└─────────────────────────────┘
```

- "오늘 체크"는 약 목록의 복용 일정에서 자동 생성. 탭 한 번으로 복용 완료(시간 자동 기록), 길게 누르면 "건너뜀/늦게 먹음/메모".
- 주사일에 주사 체크를 누르면 **주사 부위 선택 시트**가 뜬다(배 왼/오, 허벅지 왼/오, 팔 왼/오). 지난번 부위는 흐리게 표시하고 다른 부위를 추천.
- 빠른 입력은 모두 바텀시트(모바일) / 모달(맥).

### 4-2. 추세

탭: **체중 | 혈당 | 증상**

- **체중**
  - 선 그래프: 점(실측) + 굵은 선(7일 이동평균).
  - 배경에 **용량 구간 띠** (2.5mg 구간, 5.0mg 구간 …) 색을 다르게.
  - 기간 선택: 4주 / 12주 / 전체.
  - "아침 공복만 보기" 토글 (기본 켜짐). 꺼진 측정은 회색 점으로 표시.
  - 아래 표: 용량 구간별 시작 체중, 끝 체중, 변화, 주당 속도.
  - 체성분 카드: 체지방률·근육률 추이, **계산한 지방량·근육량(kg)** 변화.
- **혈당**
  - 공복 혈당 추이 + 목표 범위 띠(설정에서 의료진이 정해준 값 입력).
  - 상황별 필터: 공복 / 식후 2시간 / 증상 있을 때 / 기타.
  - 70 미만 기록은 빨간 점 + 개수 표시.
  - 당화혈색소(HbA1c) 기록 목록.
- **증상**
  - 증상별 발생 횟수 막대(최근 4주).
  - **주사 후 며칠째에 증상이 몰리는지** 표 (주사일=0일차 ~ 6일차).

### 4-3. 약

- **복용 중인 약 목록**: 이름, 용량, 복용 시간(아침/점심/저녁/자기 전/주 1회), 처방 병원, 처방 간격(일), 다음 처방일, 메모.
- **마운자로 용량 이력**: 용량 + 시작일 목록. 새 용량 추가 시 이전 구간 자동 종료.
- **다음 처방일 알림**: 다음 처방일 3일 전부터 홈에 "처방 받을 날 다가옴" 카드.
- **복용 달력**: 월간 달력에 날짜별 복용률(다 먹음/일부/안 먹음) 색 표시.
- 중지한 약은 "이전 약" 영역으로 이동(삭제하지 않음).

### 4-4. 일지

- 날짜별 **타임라인**: 그날의 체중·혈당·약·주사·증상·메모를 시간순으로 합쳐서 보여줌.
- 하루 메모(자유 글) + 하루 컨디션 3가지 (각 1~5): 식욕, 에너지, 기분.
- 검색: 메모·증상 텍스트 검색.

### 4-5. 진료

- **물어볼 것 목록**: 생각날 때 바로 적기. 진료 후 "답 들음" 체크 + 답 메모.
- **진료 기록**: 날짜, 병원, 들은 내용, 바뀐 처방.
- **진료용 요약 만들기**: 기간 선택(기본: 지난 진료일 ~ 오늘) → 한 페이지 요약 → 인쇄/PDF 저장. 내용은 7장 참조.

### 4-6. 설정

- 프로필: 키(BMI 계산용), 치료 시작일, 시작 체중.
- 혈당 목표 범위(공복 최소/최대) — 의료진이 알려준 값. 기본값은 비워 두고 입력 유도.
- 알림 설정, CSV 내보내기/가져오기, 다크모드.

## 5. 데이터 모델 (Supabase / Postgres)

모든 테이블에 `user_id uuid references auth.users not null default auth.uid()`, `created_at timestamptz default now()`, `updated_at`. RLS: `user_id = auth.uid()` 인 행만 select/insert/update/delete.

```sql
-- 프로필
create table profiles (
  user_id uuid primary key references auth.users,
  height_cm numeric(5,1),
  treatment_start_date date,
  start_weight_kg numeric(5,1),
  fasting_glucose_min int,   -- 목표 범위(의료진 지정), null 허용
  fasting_glucose_max int,
  timezone text default 'Asia/Seoul'
);

-- 약 목록
create table medications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  name text not null,
  kind text not null check (kind in ('oral','injection','other')),
  dose_text text,                       -- 예: '10mg 1정'
  schedule jsonb not null,              -- 6장 참조
  prescriber text,                      -- 처방 병원
  refill_interval_days int,             -- 처방 간격
  next_refill_date date,
  is_active boolean default true,
  is_glp1 boolean default false,        -- 마운자로 등: 용량 구간·주사 부위 기능 사용
  notes text,
  sort_order int default 0
);

-- 주사 용량 구간 (마운자로 증량 이력)
create table dose_phases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  medication_id uuid not null references medications on delete cascade,
  dose_mg numeric(4,1) not null,
  started_on date not null,
  ended_on date                          -- null = 현재 구간
);

-- 복용/주사 기록
create table medication_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  medication_id uuid not null references medications on delete cascade,
  scheduled_for timestamptz,            -- 원래 먹어야 했던 시점
  taken_at timestamptz,                 -- 실제 시점 (건너뜀이면 null)
  status text not null check (status in ('taken','skipped','late')),
  dose_mg numeric(4,1),                 -- 주사일 때
  injection_site text check (injection_site in
    ('abdomen_left','abdomen_right','thigh_left','thigh_right','arm_left','arm_right')),
  note text
);

-- 체중·체성분
create table weight_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  measured_at timestamptz not null,
  weight_kg numeric(5,1) not null check (weight_kg between 20 and 300),
  body_fat_pct numeric(4,1),
  muscle_pct numeric(4,1),
  water_pct numeric(4,1),
  bone_kg numeric(3,1),
  condition text check (condition in ('morning_fasting','after_meal','evening','other'))
    default 'morning_fasting',
  source text default 'manual' check (source in ('manual','csv')),
  note text
);

-- 혈당
create table glucose_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  measured_at timestamptz not null,
  mg_dl int not null check (mg_dl between 20 and 600),
  context text not null check (context in
    ('fasting','before_meal','after_meal_2h','bedtime','symptom','other')),
  linked_symptom_id uuid,               -- 증상 기록에서 이어서 잰 경우
  note text
);

create table hba1c_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  measured_on date not null,
  value_pct numeric(3,1) not null
);

-- 증상
create table symptom_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  occurred_at timestamptz not null,
  symptom text not null,                -- 6장 증상 코드
  severity int not null check (severity between 1 and 3),  -- 1 약함 2 보통 3 심함
  duration_text text,
  note text
);

-- 하루 일지
create table daily_journal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  journal_date date not null,
  appetite int check (appetite between 1 and 5),
  energy int check (energy between 1 and 5),
  mood int check (mood between 1 and 5),
  note text,
  unique (user_id, journal_date)
);

-- 진료
create table doctor_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  question text not null,
  answer text,
  answered_on date
);

create table visits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  visit_date date not null,
  hospital text,
  summary text,
  prescription_changes text
);
```

## 6. 고정 값 정의

**schedule (jsonb) 형식**

```json
{ "type": "daily", "slots": ["morning"] }
{ "type": "daily", "slots": ["evening"] }
{ "type": "weekly", "weekday": 0, "slots": ["morning"] }   // 0=일 … 6=토
{ "type": "as_needed" }
```
slots: `morning`, `noon`, `evening`, `bedtime`. 각 슬롯의 기본 시각은 설정에서 바꿀 수 있게(기본 08:00 / 12:30 / 19:00 / 23:00).

**증상 코드 (한글 라벨)**

| 코드 | 라벨 |
|---|---|
| nausea | 메스꺼움 |
| vomiting | 구토 |
| constipation | 변비 |
| diarrhea | 설사 |
| heartburn | 속쓰림·더부룩함 |
| abdominal_pain | 복통 |
| dizziness | 어지러움 |
| sweating_tremor | 식은땀·손떨림 |
| headache | 두통 |
| fatigue | 피로 |
| no_appetite | 식욕 없음 |
| injection_site | 주사 부위 반응 |
| other | 기타(직접 입력) |

사용자가 증상을 추가할 수 있게 하되, 위 목록은 기본 제공.

## 7. 계산 규칙

모든 계산은 클라이언트의 순수 함수(`lib/metrics.ts`)로 만들고 **단위 테스트를 붙인다.**

- **시작 대비 변화**: `현재(최근 7일 평균) − profiles.start_weight_kg`, 백분율 함께.
- **7일 이동평균**: 기본은 `condition = morning_fasting` 기록만 사용. 같은 날 여러 번이면 그날의 가장 이른 값.
- **주당 감량 속도**: 최근 21일 아침 공복 기록의 선형회귀 기울기 × 7. 기록이 4개 미만이면 표시하지 않음.
- **용량 구간별 변화**: 각 `dose_phases` 구간의 첫 3일 평균 → 마지막 3일 평균 차이, 주당 속도.
- **지방량·근육량(kg)**: `weight_kg × body_fat_pct / 100`, `weight_kg × muscle_pct / 100`. "체중계 추정값"이라고 작게 표기.
- **BMI**: 키가 있으면 계산해서 표시.
- **변화가 적은 구간 표시**: 최근 21일 동안 7일 평균의 최고−최저 차이가 0.5kg 미만이면 체중 카드에 중립적인 문구:
  "최근 3주 변화가 작아요. 진료 때 이야기해 볼 만해요." (경고색 쓰지 않음, "정체기" 단정 금지)
- **혈당 요약**: 최근 7일·30일 공복 평균, 최저, 최고, 70 미만 횟수.
- **증상-주사일 관계**: 각 증상의 `occurred_at`이 직전 주사로부터 며칠째(0~6)인지 계산해 표로.

## 8. 안전 장치 (경고 배너)

앱은 진단·처방을 하지 않는다. 아래 경우에만 홈 상단과 입력 직후에 배너를 띄운다. 문구는 그대로 사용.

| 조건 | 문구 |
|---|---|
| 혈당 < 70 | "혈당이 70 미만이에요. 사탕·주스 등으로 당을 보충하고 15분 뒤 다시 재 보세요. 다음 진료 때 꼭 말씀하세요." |
| 혈당 < 54 또는 같은 날 70 미만 2회 이상 | "낮은 혈당이 반복되거나 매우 낮아요. 오늘 병원에 연락해 보세요." |
| 증상 `abdominal_pain` 심함(3) | "심한 복통이 등까지 퍼지거나 계속되면 다음 주사 전에 바로 진료를 받으세요." |
| `vomiting` 같은 날 2회 이상 또는 심함 | "구토가 계속되면 탈수가 올 수 있어요. 병원에 연락해 보세요." |
| 증상 `dizziness` 또는 `sweating_tremor` 기록 직후 | 배너 대신 **"지금 혈당 재기" 버튼**을 띄우고, 누르면 `context = symptom`으로 혈당 입력 시트 열기 |

화면 하단 고정 문구(설정·리포트): "이 앱은 기록용이며 의학적 판단을 대신하지 않습니다. 약 용량 변경은 의료진과 상의하세요."

## 9. 진료용 요약 (`/report`)

A4 한 장 인쇄 기준.

1. 기간, 현재 약 목록(이름·용량·시간), 마운자로 현재 용량과 시작일
2. 체중: 시작 / 기간 시작 / 현재(7일 평균), 변화, 주당 속도, 작은 그래프
3. 체성분: 체지방률·근육률 기간 변화
4. 혈당: 공복 평균·범위, 70 미만 횟수와 날짜, 최근 HbA1c
5. 복용률: 약별 복용률(%), 빠뜨린 날
6. 증상: 많았던 증상 상위 5개, 심함(3) 기록 목록
7. **물어볼 것**: 답 안 들은 질문 목록
8. 메모: 기간 중 일지에서 "진료 때 말하기" 체크한 메모

## 10. 동기화·오프라인·알림

- **1단계**: 온라인 기본. 저장 시 낙관적 UI, 실패하면 재시도 버튼.
- **2단계**: 오프라인 입력 — IndexedDB(Dexie)에 쌓아 두었다가 연결되면 Supabase로 전송. 충돌 시 `updated_at` 최신 우선.
- **알림 (2단계)**: Web Push(안드로이드 Chrome, 맥 Chrome 지원). 복용 시간, 주사일 아침, 다음 처방일 3일 전. 서버 쪽은 Vercel Cron(또는 Supabase scheduled function)으로 매 15분 확인.
- 체중계 앱 연동은 PWA에서 직접 할 수 없으므로 **CSV 가져오기**로 대신한다. 열 이름 매핑 화면 제공(날짜, 체중, 체지방률, 근육률, 체수분, 골질량).

## 11. CSV 내보내기/가져오기

- 내보내기: 테이블별 CSV + 전체 묶음(JSON 1개). 파일 이름에 날짜.
- 가져오기: 체중, 혈당, 복용 기록. 미리보기 → 중복(같은 시각·같은 값) 건너뛰기 → 저장.
- 초기 데이터 `seed-private.csv`는 이 가져오기 기능으로 넣는다.

## 12. 단계별 구현 순서

**1단계 (MVP)** — 이것만 돼도 매일 쓸 수 있게
1. Next.js + Supabase 프로젝트, 매직링크 로그인, RLS 포함 마이그레이션
2. PWA 설정(manifest, 아이콘, 설치 가능)
3. 약 목록 CRUD + 용량 구간
4. 오늘 화면: 오늘 체크 자동 생성, 복용 기록, 주사 부위 선택
5. 체중·혈당·증상·메모 빠른 입력
6. 추세 – 체중 그래프(7일 평균 + 용량 띠), 혈당 그래프
7. 경고 배너(8장)
8. CSV 가져오기(체중·혈당)

**2단계**
9. 일지 타임라인, 검색
10. 진료: 질문 목록, 진료 기록, 요약 리포트 인쇄
11. 증상 분석(주사 후 며칠째)
12. 다음 처방일 카드, 복용 달력

**3단계**
13. 오프라인 입력 큐
14. Web Push 알림
15. 셀프호스팅용 Docker Compose (Supabase + Next.js)

## 13. 완료 기준 (각 단계 끝에 확인)

- 폴드 접은 화면(약 360px 폭)과 펼친 화면, 맥북 1440px에서 레이아웃이 깨지지 않는다.
- 아침 기록(약 2개 체크 + 체중 + 공복혈당)이 **화면 이동 없이 30초 안에** 끝난다.
- 폰에서 입력한 값이 맥북에서 새로고침 없이(또는 새로고침 1번으로) 보인다.
- 날짜 경계: 새벽 1시에 잰 체중이 그날 날짜로 들어간다(Asia/Seoul).
- `lib/metrics.ts` 단위 테스트 통과(이동평균, 회귀 속도, 구간 변화, 변화 적은 구간 판정).
- 다른 계정으로 로그인하면 데이터가 하나도 안 보인다(RLS 확인).
- Lighthouse PWA 설치 가능 판정.

## 14. 코딩 에이전트 작업 지침

- 언어: UI 문구는 전부 한국어. 코드·주석은 영어 가능.
- 각 단계를 작은 PR/커밋 단위로 나누고, 단계마다 13장 기준으로 스스로 확인한 결과를 적는다.
- 의학적 판단 문구를 새로 지어내지 않는다. 경고 문구는 8장 표만 사용.
- `seed-private.csv`, `.env*` 는 `.gitignore`에 넣는다.
- 디자인: 큰 버튼, 넉넉한 여백, 화면마다 "지금 어디에 있고 무엇을 누르면 어디로 가는지" 분명하게. 작은 링크 대신 카드형 버튼.
