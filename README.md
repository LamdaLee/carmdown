# 오늘의 몸 (today-body)

마운자로 치료 중 **체중 · 혈당 · 약 · 부작용 · 하루 일지**를 한곳에 기록하는 개인용 PWA.
안드로이드(갤럭시 폴드)와 맥북에서 같은 데이터를 쓴다. 기획서: [`docs/SPEC.md`](docs/SPEC.md)

> 이 앱은 기록용이며 의학적 판단을 대신하지 않습니다. 약 용량 변경은 의료진과 상의하세요.

## 스택

Next.js 16 (App Router) + TypeScript · Supabase (Postgres + Auth + RLS + Realtime) · Tailwind CSS 4 · Recharts · date-fns-tz (모든 "하루"는 Asia/Seoul) · zod · Vitest

데이터는 브라우저에서 Supabase로 직접 읽고 쓴다(RLS로 보호). 다른 기기에서 바뀐 값은 Supabase Realtime으로 바로 반영되고, 앱이 다시 앞으로 올 때도 새로 불러온다.

## 처음 설정

1. **Supabase 프로젝트 만들기** (supabase.com, 무료 플랜 가능)
2. **스키마 적용**: SQL Editor에 [`supabase/migrations/20261219000000_init.sql`](supabase/migrations/20261219000000_init.sql) 내용을 붙여 넣고 실행
   (Supabase CLI를 쓴다면 `supabase link` 후 `supabase db push`)
3. **Auth 설정** (Authentication → URL Configuration)
   - Site URL: 배포 주소 (예: `https://today-body.vercel.app`)
   - Redirect URLs: 배포 주소와 `http://localhost:3000`
   - Email Templates → Magic Link 템플릿에 `{{ .Token }}`을 넣어 두면 메일의 **6자리 코드**로도 로그인할 수 있다.
     (폰에서 요청하고 맥에서 메일을 여는 등 다른 기기에서 링크를 누르면 링크 로그인이 안 되므로 코드가 편하다)
   - (선택) Google 로그인: Providers → Google 켜고 `.env.local`에 `NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN=true`
   - 혼자 쓰는 앱이면 처음 가입한 뒤 Authentication → Providers → Email에서 **"Allow new users to sign up"을 끈다.**
4. **환경변수**: `.env.example`을 `.env.local`로 복사하고 Settings → API의 URL과 anon key를 넣는다.

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # lib/ 단위 테스트 (계산·경고·일정·CSV)
npm run typecheck
npm run lint
```

## 배포

- **Vercel**: 저장소를 import하고 위 환경변수 2~3개를 넣으면 끝. Supabase Auth의 Site URL/Redirect URLs에 Vercel 주소를 추가.
- **셀프호스팅**: `npm run build && npm start` (Node 20+). Docker Compose는 3단계.

## 앱으로 설치 (PWA)

- 안드로이드 Chrome: 주소창 메뉴 → **홈 화면에 추가 / 앱 설치**
- 맥 Chrome: 주소창 오른쪽 설치 아이콘 → **설치**

## 초기 데이터 넣기

`seed-private.csv`는 **저장소에 커밋하지 않는다** (`.gitignore`에 있음).
설정 → **CSV 가져오기**에서 파일을 고르고, 열(날짜·체중·체지방률·근육률·체수분·골질량 / 날짜·혈당·상황)을 맞춘 뒤 미리보기를 확인하고 저장한다.
같은 시각(분 단위)·같은 값인 기록은 자동으로 건너뛴다. 날짜는 `2026-12-19 07:10`, `2026.12.19`, `2026. 12. 19. 오전 7:10` 같은 형식을 읽고, 모두 서울 시간으로 본다. 시각이 없으면 07:00으로 넣는다.

## 구조

```
app/                 화면 (오늘 / 추세 / 약 / 일지 / 진료 / 설정), manifest
components/          앱 셸, 인증, 데이터 동기화(data-provider), 입력 시트, UI
lib/metrics.ts       계산 규칙 (기획서 7장) — 순수 함수 + 테스트
lib/alerts.ts        안전 경고 문구 (기획서 8장 그대로)
lib/schedule.ts      오늘 체크 생성, 주사 D-day, 주사 부위 추천, 처방일
lib/csv.ts           CSV 가져오기 파싱·중복 판정
lib/adherence.ts     복용률·복용 달력
lib/timeline.ts      일지 타임라인·검색
lib/report.ts        진료용 요약 (기획서 9장)
supabase/migrations  스키마 + RLS + Realtime
scripts/ui-smoke.mjs 가짜 Supabase로 화면/아침 기록 흐름 점검 (아래)
```

## 화면 점검 (가짜 데이터)

실제 Supabase 없이 360px(폴드 접음) · 884px(폴드 펼침) · 1440px(맥북)에서 모든 화면을 열어 가로 넘침·콘솔 오류를 확인하고, 아침 기록 흐름(약 2개 + 체중 + 공복혈당 + 저혈당 경고), 일지 검색 → 날짜 이동, 질문 추가 → 요약에 표시, 요약 인쇄 시 A4 1장인지를 확인한다. Playwright가 필요하다.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://mock.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=mock npm run build
npx next start -p 3100 &
npm run smoke      # 스크린샷은 smoke-out/
```

## 1단계 완료 기준 점검 (기획서 13장)

| 기준 | 결과 | 확인 방법 |
|---|---|---|
| 360px / 펼친 폴드 / 1440px 레이아웃 | ✅ | `ui-smoke`: 6개 화면 × 3개 폭, 가로 넘침 0 |
| 아침 기록 30초, 화면 이동 없이 | ✅ | 오늘 화면에서 체크 2번 + 체중 시트 + 혈당 시트. 탭 6번 + 숫자 입력 2번 (10시 전에는 혈당 상황이 "공복"으로 미리 선택됨) |
| 폰 입력이 맥에 바로 보임 | ✅ (구현) | Realtime 구독 + 앱 복귀 시 재조회. 실제 두 기기 확인은 Supabase 연결 후 필요 |
| 새벽 1시 체중이 그날 날짜로 | ✅ | `lib/metrics.test.ts` "date boundary", `csv.test.ts` (TZ를 LA로 바꿔서 실행해도 통과) |
| `lib/metrics.ts` 단위 테스트 | ✅ | 이동평균·회귀 속도·구간 변화·변화 적은 구간 포함 (전체 43개 통과) |
| 다른 계정은 데이터 0개 (RLS) | ✅ | 로컬 Postgres 16에 마이그레이션 적용 후 확인: 다른 사용자 조회 0행, 남의 user_id로 insert 거부, 남의 약에 용량 구간 연결 거부 |
| Lighthouse PWA 설치 가능 | ⏳ | manifest(192/512/maskable 아이콘) + 서비스 워커 등록. 실제 Lighthouse 판정은 HTTPS 배포 후 확인 필요 |

### 계산 규칙에서 기획서가 정하지 않은 부분 (이렇게 정함)

- **용량 구간 "첫 3일 / 마지막 3일"**: 달력 3일이 아니라 구간 안에서 *아침 공복 기록이 있는* 처음 3일·마지막 3일. 기록이 6일 미만이면 겹치지 않게 줄이고, 2일 미만이면 표시 안 함.
- **변화 적은 구간**: 최근 21일 7일평균 데이터가 14일 이상 걸쳐 있을 때만 판정 (기록이 띄엄띄엄이면 문구를 띄우지 않음).
- **7일 평균(현재값)**: 오늘 포함 최근 7일 아침 공복 값의 평균.

## 2단계 점검

| 항목 | 결과 | 확인 방법 |
|---|---|---|
| 일지 타임라인·검색 | ✅ | `lib/phase2.test.ts` + smoke: 검색 결과를 누르면 그날 타임라인으로 이동 |
| 진료 질문·기록·요약 인쇄 | ✅ | smoke: 새 질문이 요약 7번에 나옴, 인쇄(PDF) 결과 A4 1장 |
| 주사 후 며칠째 증상 표 | ✅ | `symptomsByInjectionDay` 테스트, 360px에서 표가 넘치지 않음 |
| 복용 달력·복용률 | ✅ | `lib/phase2.test.ts` (등록 전·아직 안 된 시각은 세지 않음) |
| 레이아웃 3개 폭 / 콘솔 오류 | ✅ | smoke: 7개 화면 × 3개 폭 |

- 진료용 요약은 `/report` 한 페이지에서 미리보기와 인쇄를 같이 한다(기획서의 `/report/print`를 따로 두지 않고 인쇄 CSS로 처리). 인쇄 시 메뉴는 숨고 A4·밝은 색으로 바뀐다.
- 복용률은 약을 등록한 시각 이후, 예정 시각이 지난 복용만 센다. "늦게 먹음"은 먹은 것으로 센다.
- 요약의 "기간 시작" 체중은 시작일 기준 7일 평균(없으면 기간 첫 기록), "주당"은 기간 전체(최소 7일)의 회귀 기울기.

## 단계

- **1단계**: 로그인·RLS, PWA, 약 목록·용량 구간, 오늘 체크·주사 부위, 빠른 입력 4종, 체중·혈당 추세, 경고 배너, CSV 가져오기(체중·혈당) + 내보내기, 처방일 카드
- **2단계 (완료)**: 일지 타임라인·검색·날짜별 메모, 진료(질문·기록·인쇄 요약), 주사 후 며칠째 증상 표, 복용 달력
- **3단계**: 오프라인 입력 큐, Web Push 알림, Docker Compose
