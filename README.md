# 오늘의 몸 (today-body)

마운자로 치료 중 **체중 · 혈당 · 약 · 부작용 · 하루 일지**를 한곳에 기록하는 개인용 PWA.
안드로이드(갤럭시 폴드)와 맥북에서 같은 데이터를 쓴다. 기획서: [`docs/SPEC.md`](docs/SPEC.md)

> 이 앱은 기록용이며 의학적 판단을 대신하지 않습니다. 약 용량 변경은 의료진과 상의하세요.

## 스택

Next.js 16 (App Router) + TypeScript · Supabase (Postgres + Auth + RLS + Realtime) · Tailwind CSS 4 · Recharts · date-fns-tz (모든 "하루"는 Asia/Seoul) · zod · Vitest

데이터는 브라우저에서 Supabase로 직접 읽고 쓴다(RLS로 보호). 다른 기기에서 바뀐 값은 Supabase Realtime으로 바로 반영되고, 앱이 다시 앞으로 올 때도 새로 불러온다.

## 처음 설정

1. **Supabase 프로젝트 만들기** (supabase.com, 무료 플랜 가능)
2. **스키마 적용**: SQL Editor에 [`supabase/migrations/`](supabase/migrations) 안의 파일을 **이름 순서대로** 붙여 넣고 실행
   (`…_init.sql` → `…_push.sql` → `…_grants.sql`. Supabase CLI를 쓴다면 `supabase link` 후 `supabase db push`)
3. **Auth 설정** (Authentication → URL Configuration)
   - Site URL: 배포 주소 (예: `https://today-body.vercel.app`)
   - Redirect URLs: 배포 주소와 `http://localhost:3000`
   - Email Templates → Magic Link 템플릿에 `{{ .Token }}`을 넣어 두면 메일의 **6자리 코드**로도 로그인할 수 있다.
     (폰에서 요청하고 맥에서 메일을 여는 등 다른 기기에서 링크를 누르면 링크 로그인이 안 되므로 코드가 편하다)
   - (선택) Google 로그인: Supabase Providers에서 Google을 켜면 버튼이 자동으로 나온다(환경변수·재배포 필요 없음. `NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN=true`는 강제로 켤 때만). 켜면 첫 화면이 **"Google로 시작하기"**로 바뀌고, 이메일 로그인은 그 아래 링크로 들어간다.
     Google Cloud의 OAuth 클라이언트(웹)에는 승인된 리디렉션 URI로 `https://<프로젝트>.supabase.co/auth/v1/callback`을 넣는다.
   - 혼자 쓰는 앱이면 처음 가입한 뒤 Authentication → Providers → Email에서 **"Allow new users to sign up"을 끈다.**
4. **환경변수**: `.env.example`을 `.env.local`로 복사하고 Settings → API의 URL과 anon key를 넣는다.
   알림까지 쓰려면 아래 [알림](#알림-web-push) 항목의 값도 넣는다.

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # lib/ 단위 테스트 (계산·경고·일정·CSV)
npm run typecheck
npm run lint
```

## 배포

- **Vercel**: 저장소를 import하고 위 환경변수를 넣으면 끝. Supabase Auth의 Site URL/Redirect URLs에 Vercel 주소를 추가.
  알림 크론은 Vercel 플랜과 상관없이 돌도록 GitHub Actions([`.github/workflows/notify-cron.yml`](.github/workflows/notify-cron.yml))가 15분마다 `/api/cron/notify`를 부른다.
  저장소 Settings → Secrets and variables → Actions에 변수 `APP_URL`(앱 주소)과 시크릿 `CRON_SECRET`(Vercel 환경변수와 같은 값)을 넣으면 켜진다. GitHub의 예약 실행은 몇 분 늦을 수 있다(알림은 60분 안에만 가면 된다).
- **셀프호스팅 (Node만)**: `npm run build && npm start` (Node 20+). 크론은 시스템 crontab에서 `curl -H "Authorization: Bearer $CRON_SECRET" https://주소/api/cron/notify`.
- **셀프호스팅 (Docker, Supabase까지 전부)**: 아래 [Docker Compose](#docker-compose-셀프호스팅).

## 오프라인 입력

- 모든 입력·수정·삭제는 먼저 **이 기기(IndexedDB)에 저장**되고, 바로 화면에 반영된 뒤 서버로 보낸다. 인터넷이 없으면 화면 위에
  "인터넷 연결이 없어요. 이 기기에 저장된 기록 N개는 연결되면 자동으로 보내요."가 뜨고, 연결되면(또는 앱을 다시 열면) 자동으로 보낸다.
- 마지막으로 불러온 데이터와 로그인 정보도 기기에 남아 있어서, 비행기 모드에서 앱을 새로 열어도 화면이 뜨고 입력할 수 있다(서비스 워커가 화면 파일을 캐시).
- **충돌 규칙 (기획서 10장)**: 같은 기록을 두 기기에서 고치면 `updated_at`이 늦은 쪽이 남는다. 오프라인에서 고친 내용이 서버에 이미 있는 더 늦은 수정보다 오래됐으면 보내지 않고 "다른 기기에서 더 최근에 고친 기록 N개는 그쪽 내용으로 두었어요." 알림을 띄운다.
- CSV 가져오기는 많은 줄을 한 번에 보내므로 온라인일 때만 된다.

## 알림 (Web Push)

설정 → **알림**에서 켠다. 이 기기에서 알림 권한을 묻고 구독을 저장한다(기기마다 따로 켠다). "시험 알림 보내기"로 바로 확인할 수 있다.

| 알림 | 언제 |
|---|---|
| 약 먹을 시간 | 설정의 아침/점심/저녁/자기 전 시각. 그 시각에 체크 안 한 약을 묶어서 한 번 |
| 주사일 | 주사 요일의 그 약 시각 (체크했으면 안 옴) |
| 처방일 3일 전 | 다음 처방일 3일 전 아침 시각 |

- 15분마다 서버(`/api/cron/notify`)가 돌며 **지난 60분 안에 시각이 된 것**만 보낸다. 같은 알림은 `notification_log`로 하루 한 번만 보낸다(보내기에 실패해도 다시 보내지 않는다).
- 필요한 환경변수: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`(`npx web-push generate-vapid-keys`로 생성), `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`.
  `NEXT_PUBLIC_…` 값은 빌드할 때 들어가므로 바꾸면 다시 빌드한다.
- 안드로이드 Chrome·맥 Chrome에서 동작한다. 브라우저/OS의 알림 권한이 꺼져 있으면 오지 않는다.

## Docker Compose (셀프호스팅)

[`docker/compose.yml`](docker/compose.yml)은 Supabase에서 이 앱에 필요한 것만(Postgres · Auth · REST · Realtime) 띄우고, nginx 게이트웨이(:8000), 앱(:3000), 15분마다 알림을 부르는 크론까지 한 번에 올린다.

```bash
node docker/gen-env.mjs http://localhost:8000 http://localhost:3000   # docker/.env 생성 (비밀번호·JWT·VAPID 키 전부 새로 만듦)
# docker/.env 에서 SMTP_* 를 채운다 (로그인 메일 발송용)
docker compose -f docker/compose.yml --env-file docker/.env up -d --build
```

- 첫 실행 때 빈 DB에 `supabase/migrations`가 자동으로 적용된다(이후 새 마이그레이션은 `docker compose exec -T db psql -U postgres < 파일`로 적용).
- 로그인 메일에는 6자리 코드와 링크가 같이 들어간다(`docker/gateway/email/login.html`).
- 다른 기기(폰)에서 쓰려면 두 주소를 실제 주소로 생성하고(`gen-env.mjs https://api.example.com https://app.example.com`), 앞단에 HTTPS 리버스 프록시를 둔다. 서비스 워커·알림은 HTTPS(또는 localhost)에서만 동작한다.
- 메일 서버 없이 시험하려면 `--profile dev`로 mailpit을 같이 띄우고 `SMTP_HOST=mail`, `SMTP_PORT=1025`로 둔다(받은 메일: http://localhost:8025).
- `docker/.env`는 `.gitignore`에 있다. 커밋하지 않는다.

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
lib/offline-queue.ts 오프라인 입력 큐: 화면 반영·서버로 보내기·충돌 규칙
lib/offline-store.ts IndexedDB(Dexie) 저장소
lib/notify.ts        지금 보낼 알림 계산 (순수 함수)
lib/push-server.ts   Web Push 발송 (서버 전용)
app/api/             알림 크론(/api/cron/notify), 시험 알림(/api/push/test)
supabase/migrations  스키마 + RLS + Realtime, 알림 구독, 권한
docker/              Docker Compose 셀프호스팅 (Supabase 일부 + 게이트웨이 + 앱 + 크론)
scripts/ui-smoke.mjs 가짜 Supabase로 화면/아침 기록 흐름 점검 (아래)
scripts/docker-e2e.mjs Docker 스택에서 로그인 → 오프라인 입력 → 재연결 동기화 점검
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

## 3단계 점검

Docker 스택(`docker/compose.yml`)을 실제로 띄워서 확인했다.

| 항목 | 결과 | 확인 방법 |
|---|---|---|
| 오프라인 입력 큐 | ✅ | `lib/offline-queue.test.ts`(보내기·충돌·중복·네트워크 끊김), `lib/offline-store.test.ts`(IndexedDB) |
| 오프라인 → 재연결 동기화 | ✅ | `scripts/docker-e2e.mjs`: 메일 코드로 로그인 → 오프라인에서 체중 입력 → 오프라인 새로고침에도 화면·입력 유지 → 연결 후 서버에 **정확히 1건** |
| Web Push | ✅ | `lib/notify.test.ts` + 가짜 푸시 서버로 실제 발송: 약·처방일 알림 2건이 암호화(aes128gcm)·VAPID 서명으로 도착, 같은 알림은 다시 안 보냄 |
| 크론 보호 | ✅ | `CRON_SECRET` 없이 부르면 401 |
| RLS (실제 Supabase 이미지) | ✅ | 다른 사용자 기록 0건, 남의 `user_id`로 쓰기 거부, `notification_log`는 사용자 접근 불가, 같은 푸시 주소를 다른 사람이 등록하면 이전 소유자 구독 삭제 |
| Realtime | ✅ | 게이트웨이를 거쳐 `postgres_changes` 이벤트 수신 |
| 빈 DB에서 처음부터 | ✅ | `down -v` 후 `up`: 마이그레이션 오류 0, e2e 통과, 크론 사이드카 호출 확인 |
| 기존 화면 | ✅ | `npm test` 57개, smoke 3개 폭 통과 |

- 점검 중 고친 것: `web-push`를 default import하면 프로덕션 빌드가 실패해서 이름 있는 import로 바꿈.
- 새 마이그레이션 `…_grants.sql`: 테이블 권한을 명시(새 Supabase/셀프호스팅에서 기본 권한이 없어도 동작). Supabase 클라우드에 이미 적용했다면 이것만 추가로 실행하면 된다.

## 단계

- **1단계**: 로그인·RLS, PWA, 약 목록·용량 구간, 오늘 체크·주사 부위, 빠른 입력 4종, 체중·혈당 추세, 경고 배너, CSV 가져오기(체중·혈당) + 내보내기, 처방일 카드
- **2단계 (완료)**: 일지 타임라인·검색·날짜별 메모, 진료(질문·기록·인쇄 요약), 주사 후 며칠째 증상 표, 복용 달력
- **3단계 (완료)**: 오프라인 입력 큐, Web Push 알림, Docker Compose 셀프호스팅
