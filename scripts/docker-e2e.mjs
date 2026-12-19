// End-to-end check against the docker stack (docker/compose.yml with the "dev" profile):
// login with the mailed code, write while offline, reload offline, reconnect, verify one row on the server.
//   set -a; . docker/.env; set +a
//   node scripts/docker-e2e.mjs http://localhost:3000 http://localhost:8000 "$SERVICE_ROLE_KEY" ./smoke-out
// Needs SMTP_HOST=mail, SMTP_PORT=1025 in docker/.env (mailpit inbox API on :8025).
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const [APP, API, SRK, OUT = "smoke-out"] = process.argv.slice(2);
const MAIL = process.env.MAILPIT_URL ?? "http://localhost:8025";
const email = `e2e${Date.now()}@test.local`;
const step = (m) => console.log("·", m);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
await page.goto(APP);
await page.getByLabel("이메일").fill(email);
await page.getByRole("button", { name: "로그인 메일 받기" }).click();
await page.getByLabel("메일로 받은 코드").waitFor();
step("mail requested");
let code;
for (let i = 0; i < 20 && !code; i++) {
  await new Promise((r) => setTimeout(r, 500));
  const list = await (await fetch(`${MAIL}/api/v1/search?query=to:${encodeURIComponent(email)}`)).json();
  if (list.messages?.length) {
    const msg = await (await fetch(`${MAIL}/api/v1/message/${list.messages[0].ID}`)).json();
    code = (msg.Text || msg.HTML).match(/\b(\d{6})\b/)?.[1];
    if (!code) { console.log("MAIL TEXT:", (msg.Text || msg.HTML).slice(0, 400)); break; }
  }
}
if (!code) throw new Error("no code in mail");
step("code " + code);
await page.getByLabel("메일로 받은 코드").fill(code);
await page.getByRole("button", { name: "코드로 로그인" }).click();
await page.getByRole("button", { name: "체중", exact: true }).waitFor({ timeout: 15000 });
step("logged in");
await page.waitForTimeout(2000); // let the service worker install + precache

await ctx.setOffline(true);
await page.getByRole("button", { name: "체중", exact: true }).click();
await page.getByLabel("체중 (kg)").fill("77.7");
await page.getByRole("dialog").getByRole("button", { name: "저장" }).click();
await page.getByText("인터넷 연결이 없어요.").waitFor({ timeout: 5000 });
await page.getByText(/저장된 기록/).waitFor({ timeout: 5000 });
await page.getByText("77.7").first().waitFor({ timeout: 5000 });
step("offline bar shown");
await page.screenshot({ path: `${OUT}/e2e-offline.png` });

await page.reload(); // still offline: must come from the SW cache, with session + snapshot + queue
await page.getByText("인터넷 연결이 없어요.").waitFor({ timeout: 10000 });
await page.getByText("77.7").first().waitFor({ timeout: 5000 });
step("offline reload keeps app and queued entry");

await ctx.setOffline(false);
await page.getByText("인터넷 연결이 없어요.").waitFor({ state: "detached", timeout: 15000 });
await page.waitForTimeout(1500);
const parts = (await ctx.cookies()).filter((c) => /-auth-token(\.\d+)?$/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name));
const raw = decodeURIComponent(parts.map((c) => c.value).join(""));
const uid = JSON.parse(raw.startsWith("base64-") ? Buffer.from(raw.slice(7), "base64").toString() : raw).user.id;
const rows = await (await fetch(`${API}/rest/v1/weight_entries?select=weight_kg,user_id&weight_kg=eq.77.7&user_id=eq.${uid}`, { headers: { apikey: SRK, Authorization: `Bearer ${SRK}` } })).json();
step("server rows with 77.7: " + rows.length);
if (rows.length !== 1) throw new Error("expected exactly one synced row");
await page.screenshot({ path: `${OUT}/e2e-online.png` });
console.log("E2E PASS");
await browser.close();
