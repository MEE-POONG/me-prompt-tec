import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../app.ts";
import { connectDatabase } from "../database.ts";
import { sqlStore } from "../store.ts";
import type { ScanReport } from "./inspect.ts";

test("AI Express validates inputs, isolates OTP sessions and keeps the submitter email private", async t => {
  const db = await connectDatabase({ localPath: "memory://" });
  t.after(() => db.close());
  const origin = "https://company.example.test";
  const ownerEmail = "express-owner@example.test";
  let now = Date.parse("2026-12-26T12:00:00Z");
  const deliveries: { to: string; code: string; purpose?: string }[] = [];
  const scan: ScanReport = {
    sha: "1".repeat(40), ref: "refs/tags/v1", files: ["README.md"], candidates: 4, failed: 0,
    truncated: false, flags: [{ path: "README.md", line: 3, reason: "ตรวจข้อความที่ซ่อน" }],
    at: new Date(now).toISOString(),
  };
  const app = await buildApp({
    store: sqlStore(db), owner: "company-owner@example.test", origin: "https://admin.example.test",
    google: {
      start: () => { throw new Error("Not needed in this test"); },
      exchange: async () => { throw new Error("Not needed in this test"); },
    },
    mailer: {
      async send() {},
      async sendTemporaryPassword() {},
      async sendOtp(to, code, purpose) { deliveries.push({ to, code, purpose }); },
    },
    aiExpress: { origin, file: ":memory:", ownerEmail, clock: () => now, scan: async () => scan },
  });
  await app.ready();
  t.after(() => app.close());

  const path = "/api/ai-express/";
  const get = (url: string, cookie = "") => app.inject({ url: path + url, headers: { cookie } });
  const post = (url: string, input: Record<string, unknown>, cookie = "", from = origin) => app.inject({
    method: "POST", url: path + url, payload: input,
    headers: { origin: from, cookie, "content-type": "application/json", "x-ai-express": "1" },
  });
  assert.equal((await get("health")).statusCode, 200);
  assert.equal((await get("donation")).json(), null);
  assert.equal((await get("admin/items")).statusCode, 401);
  const brief = { goal: "สรุปงาน", pass: "5 ข้อ", stop: "2 รอบ", avoid: "ห้ามส่งเอง" };
  assert.equal((await post("prompt", { ...brief, stop: "…" })).statusCode, 400);
  assert.equal((await post("prompt", { ...brief, disableAsk: true })).statusCode, 400);
  assert.equal((await post("prompt", brief, "", "https://elsewhere.example.test")).statusCode, 403);
  const prompt = await post("prompt", brief);
  assert.equal(prompt.statusCode, 200);
  assert.match(prompt.json().text, /ก่อนเริ่มงานทุกครั้ง/);
  assert.match(prompt.json().text, /ห้ามมีสวิตช์ปิด/);

  const submission = { title: "QA review", email: "proposer@example.test", repo: "https://github.com/example/tool" };
  assert.equal((await post("submissions", { ...submission, repo: "https://github.com.example.test/example/tool" })).statusCode, 400);
  assert.equal((await post("submissions", submission)).statusCode, 202);
  assert.doesNotMatch((await get("software")).body, /QA review|proposer@example.test/);

  assert.equal((await post("login", { email: "company-owner@example.test" })).statusCode, 200);
  assert.equal(deliveries.length, 0);
  assert.equal((await post("login", { email: ownerEmail })).statusCode, 200);
  const [message] = deliveries;
  assert.equal(message.to, ownerEmail);
  assert.equal(message.purpose, "ai-express");
  const code = message.code;
  const login = await post("verify", { email: ownerEmail, code });
  assert.equal(login.statusCode, 200);
  assert.match(String(login.headers["set-cookie"]), /^__Host-me-aix=.*HttpOnly; Secure; SameSite=Strict/i);
  assert.equal((await post("verify", { email: ownerEmail, code })).statusCode, 401);
  const cookie = String(login.headers["set-cookie"]).split(";")[0];
  assert.equal((await app.inject({ url: "/api/admin/session", headers: { cookie } })).statusCode, 401);
  const items = (await get("admin/items", cookie)).json().items;
  const entry = items.find((item: { title: string }) => item.title === submission.title);
  assert.equal(entry.email, submission.email);
  const update = {
    title: entry.title, repo: entry.repo, version: "v1", detail: "โปรแกรมสำหรับทดสอบ",
    status: "pending", note: "", published: false, revision: entry.revision,
  };
  const saved = await post("admin/items/" + entry.id, update, cookie);
  assert.equal(saved.statusCode, 200);
  assert.equal((await post("admin/items/" + entry.id, update, cookie)).statusCode, 409);
  const checked = await post("admin/items/" + entry.id + "/scan", { revision: saved.json().revision }, cookie);
  assert.equal(checked.json().status, "reviewing");
  assert.equal(checked.json().report.flags[0].line, 3);
  assert.equal((await post("admin/items/" + entry.id, {
    ...update, revision: checked.json().revision, note: "ผู้ดูแลบันทึกผลการตรวจรุ่นนี้", status: "reviewed", published: true,
  }, cookie)).statusCode, 200);
  const publicList = await get("software");
  assert.match(publicList.body, /QA review/);
  assert.doesNotMatch(publicList.body, /proposer@example.test/);

  assert.equal((await post("admin/donation", {
    bank: "ธนาคารตัวอย่าง", company: "บัญชีบริษัทตัวอย่าง", account: "012-345-6789",
  }, cookie)).statusCode, 200);
  assert.equal((await get("donation")).json().account, "0123456789");
  now += 30 * 60_000 - 1;
  assert.equal((await get("session", cookie)).json().active, true);
  now += 1;
  assert.equal((await get("admin/items", cookie)).statusCode, 401);
  assert.equal((await post("admin/activity", {}, cookie)).statusCode, 401);
});
