#!/usr/bin/env node
/**
 * UI smoke test against a mocked Supabase (no real project needed).
 *
 *   NEXT_PUBLIC_SUPABASE_URL=https://mock.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=mock npm run build
 *   npx next start -p 3100 &
 *   node scripts/ui-smoke.mjs http://localhost:3100 ./smoke-out
 *
 * Intercepts every request to https://mock.supabase.co, serves fake fixture
 * data from an in-memory store, then checks the main screens at Fold-closed,
 * Fold-open and MacBook widths (no horizontal overflow, no console errors) and
 * walks through the morning flow (2 meds + weight + fasting glucose).
 * Fixture values are synthetic, not anyone's health data.
 */
import { createRequire } from "node:module";
// playwright is resolved globally (not a project dependency): npm i -g playwright && npx playwright install chromium
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync } from "node:fs";

const BASE = process.argv[2] ?? "http://localhost:3100";
const OUT = process.argv[3] ?? "smoke-out";
const SB = "https://mock.supabase.co";
mkdirSync(OUT, { recursive: true });

const USER = "00000000-0000-4000-8000-000000000001";
const DAY = 86_400_000;
const seoul = (key, hhmm) => new Date(`${key}T${hhmm}:00+09:00`).toISOString();
const keyOf = (d) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
const today = keyOf(new Date());
const addDays = (key, n) => new Date(new Date(`${key}T00:00:00Z`).getTime() + n * DAY).toISOString().slice(0, 10);
const weekday = (key) => new Date(`${key}T00:00:00Z`).getUTCDay();
let seq = 0;
const id = () => `00000000-0000-4000-9000-${String(++seq).padStart(12, "0")}`;

function fixtures() {
  const start = addDays(today, -69);
  const injWeekday = weekday(addDays(today, 2)); // injection "D-2"
  const glp1 = { id: id(), user_id: USER, name: "마운자로", category: "비만 치료", kind: "injection", dose_text: null, schedule: { type: "weekly", weekday: injWeekday, slots: ["morning"] }, prescriber: "OO내과", refill_interval_days: 28, next_refill_date: addDays(today, 2), is_active: true, is_glp1: true, notes: null, sort_order: 0 };
  const medA = { id: id(), user_id: USER, name: "혈당약", category: "당뇨약", kind: "oral", dose_text: "1정", schedule: { type: "daily", slots: ["morning", "evening"] }, prescriber: "OO내과", refill_interval_days: 90, next_refill_date: addDays(today, 40), is_active: true, is_glp1: false, notes: null, sort_order: 1 };
  const medB = { id: id(), user_id: USER, name: "혈압약", category: "혈압약", kind: "oral", dose_text: "5mg", schedule: { type: "daily", slots: ["morning"] }, prescriber: null, refill_interval_days: null, next_refill_date: null, is_active: true, is_glp1: false, notes: null, sort_order: 2 };
  const stopped = { ...medB, id: id(), name: "이전 약", is_active: false, sort_order: 3 };
  const phases = [
    { id: id(), user_id: USER, medication_id: glp1.id, dose_mg: "2.5", started_on: start, ended_on: addDays(start, 27) },
    { id: id(), user_id: USER, medication_id: glp1.id, dose_mg: "5.0", started_on: addDays(start, 28), ended_on: null },
  ];
  const weights = [];
  const glucose = [];
  const logs = [];
  const symptoms = [];
  for (let i = 0; i < 69; i++) {
    const k = addDays(start, i);
    const trend = 94.4 - i * (i < 28 ? 0.13 : 0.06) + Math.sin(i * 1.7) * 0.35;
    if (i % 5 !== 3) weights.push({ id: id(), user_id: USER, measured_at: seoul(k, "07:10"), weight_kg: trend.toFixed(1), body_fat_pct: (34 - i * 0.04).toFixed(1), muscle_pct: (31 + i * 0.015).toFixed(1), water_pct: null, bone_kg: null, condition: "morning_fasting", source: "manual", note: null });
    if (i % 6 === 2) weights.push({ id: id(), user_id: USER, measured_at: seoul(k, "21:30"), weight_kg: (trend + 1.1).toFixed(1), body_fat_pct: null, muscle_pct: null, water_pct: null, bone_kg: null, condition: "evening", source: "manual", note: null });
    if (i % 2 === 0) glucose.push({ id: id(), user_id: USER, measured_at: seoul(k, "07:15"), mg_dl: Math.round(104 - i * 0.25 + Math.cos(i) * 6), context: "fasting", linked_symptom_id: null, note: null });
    if (i === 50) glucose.push({ id: id(), user_id: USER, measured_at: seoul(k, "15:00"), mg_dl: 67, context: "symptom", linked_symptom_id: null, note: null });
    if (weekday(k) === injWeekday) logs.push({ id: id(), user_id: USER, medication_id: glp1.id, scheduled_for: seoul(k, "08:00"), taken_at: seoul(k, "08:20"), status: "taken", dose_mg: i < 28 ? "2.5" : "5.0", injection_site: ["abdomen_left", "abdomen_right", "thigh_left"][i % 3], note: null });
    if (i > 40 && i % 4 === 1) symptoms.push({ id: id(), user_id: USER, occurred_at: seoul(k, "13:00"), symptom: ["nausea", "constipation", "fatigue"][i % 3], severity: 1 + (i % 2), duration_text: null, note: null });
  }
  return {
    profiles: [{ user_id: USER, height_cm: "172.0", treatment_start_date: start, start_weight_kg: "94.4", fasting_glucose_min: 80, fasting_glucose_max: 130, timezone: "Asia/Seoul", slot_times: null, custom_symptoms: [] }],
    medications: [glp1, medA, medB, stopped],
    dose_phases: phases,
    medication_logs: logs,
    weight_entries: weights,
    glucose_entries: glucose,
    hba1c_entries: [{ id: id(), user_id: USER, measured_on: addDays(start, -3), value_pct: "7.4" }],
    symptom_entries: symptoms,
    daily_journal: [
      { id: id(), user_id: USER, journal_date: addDays(today, -3), appetite: 2, energy: 3, mood: 3, note: "주사 다음 날 메스꺼워서 저녁을 조금만 먹음", discuss_at_visit: true },
      { id: id(), user_id: USER, journal_date: addDays(today, -1), appetite: 3, energy: 4, mood: 4, note: "산책 30분", discuss_at_visit: false },
    ],
    doctor_questions: [
      { id: id(), user_id: USER, question: "공복혈당이 80대인데 혈당약 용량을 그대로 먹어도 되나요?", answer: null, answered_on: null },
      { id: id(), user_id: USER, question: "주사 부위가 가려운데 괜찮나요?", answer: "흔한 반응, 부위를 바꿔 가며 놓기", answered_on: addDays(today, -28) },
    ],
    visits: [{ id: id(), user_id: USER, visit_date: addDays(today, -28), hospital: "OO내과", summary: "체중 감소 순조로움. 다음 달 증량 검토.", prescription_changes: "마운자로 5.0mg 유지" }],
  };
}

function session() {
  const now = Math.floor(Date.now() / 1000);
  return { access_token: "mock", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: "mock", user: { id: USER, aud: "authenticated", role: "authenticated", email: "tester@example.com", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
}

async function mockSupabase(context, db, writes) {
  await context.route(`${SB}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const m = url.pathname.match(/^\/rest\/v1\/(\w+)/);
    if (url.pathname.startsWith("/auth/v1/user")) return route.fulfill({ json: session().user });
    if (!m) return route.fulfill({ status: 404, body: "" });
    const table = m[1];
    db[table] ??= [];
    const single = (req.headers()["accept"] ?? "").includes("vnd.pgrst.object");
    const now = new Date().toISOString();
    if (req.method() === "GET") {
      const rows = db[table];
      return route.fulfill({ json: single ? (rows[0] ?? null) : rows, status: single && !rows[0] ? 406 : 200 });
    }
    if (req.method() === "POST") {
      const body = req.postDataJSON();
      const list = (Array.isArray(body) ? body : [body]).map((r) => ({ id: r.id ?? id(), user_id: USER, created_at: now, updated_at: now, ...r }));
      const conflict = url.searchParams.get("on_conflict")?.split(",");
      for (const r of list) {
        const pk = table === "profiles" ? ["user_id"] : conflict;
        const idx = pk ? db[table].findIndex((x) => pk.every((c) => String(x[c]) === String(r[c]) || (c.endsWith("_for") && new Date(x[c]).getTime() === new Date(r[c]).getTime()))) : -1;
        if (idx >= 0) db[table][idx] = { ...db[table][idx], ...r };
        else db[table].push(r);
      }
      writes.push({ method: "POST", table, body: list });
      return route.fulfill({ status: 201, json: single ? list[0] : list });
    }
    if (req.method() === "PATCH") {
      const target = url.searchParams.get("id")?.replace("eq.", "");
      const row = db[table].find((x) => x.id === target);
      Object.assign(row ?? {}, req.postDataJSON(), { updated_at: now });
      writes.push({ method: "PATCH", table, body: req.postDataJSON() });
      return route.fulfill({ json: single ? row : [row] });
    }
    if (req.method() === "DELETE") {
      const target = url.searchParams.get("id")?.replace("eq.", "");
      db[table] = db[table].filter((x) => x.id !== target);
      writes.push({ method: "DELETE", table });
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ status: 405, body: "" });
  });
  const value = "base64-" + Buffer.from(JSON.stringify(session())).toString("base64url");
  await context.addCookies([{ name: "sb-mock-auth-token", value, url: BASE }]);
}

const VIEWPORTS = [
  { name: "fold-closed", width: 360, height: 780 },
  { name: "fold-open", width: 884, height: 1104 },
  { name: "macbook", width: 1440, height: 900 },
];
const PAGES = ["/", "/trends", "/meds", "/journal", "/visits", "/report", "/settings"];

const failures = [];
const browser = await chromium.launch();
for (const vp of VIEWPORTS) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, locale: "ko-KR", timezoneId: "Asia/Seoul", colorScheme: process.env.SMOKE_COLOR_SCHEME === "dark" ? "dark" : "light" });
  const db = fixtures();
  const writes = [];
  await mockSupabase(context, db, writes);
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && !/WebSocket|realtime|ERR_|Failed to load resource/i.test(m.text()) && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  for (const path of PAGES) {
    await page.goto(BASE + path);
    await page.getByRole("heading", { level: 1 }).first().waitFor();
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 0) failures.push(`${vp.name} ${path}: horizontal overflow ${overflow}px`);
    await page.screenshot({ path: `${OUT}/${vp.name}${path === "/" ? "-today" : path.replace("/", "-")}.png`, fullPage: true });
  }

  await page.goto(BASE + "/trends");
  await page.getByRole("radio", { name: "혈당" }).click();
  await page.getByRole("radio", { name: "12주" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${vp.name}-trends-glucose.png`, fullPage: true });

  await page.getByRole("radio", { name: "증상", exact: true }).click();
  await page.getByText("주사 후 며칠째에 증상이 있었나").waitFor();
  await page.screenshot({ path: `${OUT}/${vp.name}-trends-symptom.png`, fullPage: true });

  // journal: search jumps to the day; timeline shows that day's records
  await page.goto(BASE + "/journal");
  await page.getByRole("searchbox").fill("메스꺼");
  await page.getByText("검색 결과").waitFor();
  await page.locator("main ul button").first().click();
  await page.getByText("진료 때 말하기").first().waitFor();
  await page.screenshot({ path: `${OUT}/${vp.name}-journal-day.png`, fullPage: true });

  // visits: add a question, it appears in the report
  await page.goto(BASE + "/visits");
  await page.getByLabel("새 질문").fill("다음 증량은 언제인가요?");
  await page.getByRole("button", { name: "질문 추가" }).click();
  await page.getByText("다음 증량은 언제인가요?").waitFor();
  await page.getByRole("link", { name: /진료용 요약 만들기/ }).click();
  await page.waitForURL("**/report");
  await page.getByRole("heading", { name: "7. 물어볼 것" }).waitFor();
  await page.locator("article").getByText("다음 증량은 언제인가요?").waitFor();
  await page.waitForTimeout(300);
  if (vp.name === "macbook") {
    await page.emulateMedia({ media: "print" });
    await page.screenshot({ path: `${OUT}/report-print.png`, fullPage: true });
    const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    console.log(`report pdf pages: ${pages}`);
    if (pages !== 1) failures.push(`report prints on ${pages} A4 pages, expected 1`);
    await page.emulateMedia({ media: "screen" });
  }

  // morning flow on the home screen, without navigating away
  await page.goto(BASE + "/");
  await page.getByText("오늘 체크").waitFor();
  const t0 = Date.now();
  // morning has two oral meds → one packet; a single tap records both
  const packet = page.locator("li button[aria-pressed]").filter({ hasText: "아침 약 봉지" });
  await packet.click();
  await packet.filter({ hasText: "먹음" }).waitFor();
  if (vp.name === "fold-closed") {
    await page.getByRole("button", { name: /아침 약 봉지 펼쳐서/ }).click();
    await page.screenshot({ path: `${OUT}/${vp.name}-packet-open.png` });
    await page.getByRole("button", { name: /아침 약 봉지 접기/ }).click();
  }
  await page.getByRole("button", { name: "체중", exact: true }).click();
  await page.getByLabel("체중 (kg)").fill("88.0");
  await page.getByRole("dialog").getByRole("button", { name: "저장" }).click();
  await page.getByRole("button", { name: "혈당", exact: true }).click();
  await page.getByLabel("혈당 (mg/dL)").fill("65");
  await page.getByRole("dialog").getByRole("radio", { name: "공복" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "저장" }).click();
  await page.getByText("혈당이 70 미만이에요").first().waitFor();
  const flowMs = Date.now() - t0;
  await page.screenshot({ path: `${OUT}/${vp.name}-alert.png` });
  await page.getByRole("dialog").getByRole("button", { name: "확인" }).click();
  if (vp.name === "fold-closed") {
    // symptom → "measure glucose now"
    await page.getByRole("button", { name: "증상", exact: true }).click();
    await page.getByRole("button", { name: "어지러움" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "저장" }).click();
    await page.getByRole("button", { name: "지금 혈당 재기" }).click();
    await page.getByRole("dialog", { name: "지금 혈당 재기" }).waitFor();
    await page.screenshot({ path: `${OUT}/${vp.name}-symptom-glucose.png` });
    await page.keyboard.press("Escape");
  }
  await page.screenshot({ path: `${OUT}/${vp.name}-after-flow.png`, fullPage: true });
  const logWrites = writes.filter((w) => w.table === "medication_logs").length;
  const wWrites = writes.filter((w) => w.table === "weight_entries").length;
  const gWrites = writes.filter((w) => w.table === "glucose_entries").length;
  if (logWrites < 2 || wWrites < 1 || gWrites < 1) failures.push(`${vp.name}: expected writes, got logs=${logWrites} weight=${wWrites} glucose=${gWrites}`);
  const banner = await page.getByText("혈당이 70 미만이에요").count();
  if (!banner) failures.push(`${vp.name}: home alert banner missing after low glucose`);
  if (vp.name === "fold-closed") {
    // medication form: category quick picks
    await page.goto(BASE + "/meds");
    await page.getByRole("button", { name: "약 추가" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "정신과약" }).click();
    if ((await page.getByLabel("분류 (선택)").inputValue()) !== "정신과약") failures.push("category quick pick did not fill the field");
    await page.screenshot({ path: `${OUT}/${vp.name}-med-form.png` });
    await page.keyboard.press("Escape");
  }
  console.log(`${vp.name}: morning flow ${flowMs}ms (automated), writes ok=${logWrites >= 2 && wWrites >= 1 && gWrites >= 1}`);
  if (errors.length) failures.push(`${vp.name}: console errors: ${[...new Set(errors)].join(" | ")}`);
  await context.close();
}
await browser.close();
if (failures.length) {
  console.error("FAIL\n" + failures.join("\n"));
  process.exit(1);
}
console.log("PASS");
