import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import { buildApp } from "../app.ts";
import { connectDatabase } from "../database.ts";
import { sqlStore } from "../store.ts";
import type { ScanReport } from "./inspect.ts";
import { openMongoAiExpressStore } from "./mongo-store.ts";
import { openAiExpressStore } from "./store.ts";

const mongoTestUrl = process.env.TEST_AI_EXPRESS_MONGO_URL;
if (mongoTestUrl && !/^mongodb:\/\/127\.0\.0\.1:\d+\/aix_qa_[a-z0-9_]+\?/.test(mongoTestUrl))
  throw new Error("Use a new local aix_qa_ database for AI Express tests");

function mongoTestDatabase(suffix: string) {
  if (!mongoTestUrl) return undefined;
  const url = new URL(mongoTestUrl);
  url.pathname += "_" + suffix;
  return url.href;
}

test("AI Express validates inputs, isolates OTP sessions and keeps the submitter email private", async t => {
  const directory = await mkdtemp(join(tmpdir(), "ai-express-routes-"));
  const db = await connectDatabase({ localPath: "memory://" });
  let closeApp: (() => Promise<void>) | undefined;
  t.after(async () => {
    await closeApp?.();
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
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
    aiExpress: {
      origin, file: join(directory, "catalog.sqlite"), mongoUrl: mongoTestDatabase("routes"),
      ownerEmail, clock: () => now, scan: async () => scan,
    },
  });
  closeApp = () => app.close();
  await app.ready();

  const path = "/api/ai-express/";
  const get = (url: string, cookie = "") => app.inject({ url: path + url, headers: { cookie } });
  const post = (url: string, input: Record<string, unknown>, cookie = "", from = origin) => app.inject({
    method: "POST", url: path + url, payload: input,
    headers: { origin: from, cookie, "content-type": "application/json", "x-ai-express": "1" },
  });
  assert.equal((await get("health")).statusCode, 200);
  assert.equal((await get("donation")).json(), null);
  assert.equal((await get("admin/items")).statusCode, 401);
  const catalog = (await get("software")).json();
  const dotta = catalog.find((item: { title: string }) => item.title === "Dotta Experiments");
  assert.equal(dotta?.status, "pending");
  assert.equal(dotta.repo, "https://github.com/aimrdy/dotta-experiments");
  assert.equal(dotta.sourceUrl, "https://gameslash.app/item/dotta-experiments-pixel-art-3d-weapon-skill");
  assert.match(dotta.version, /^[a-f0-9]{40}$/);
  const brief = { goal: "สรุปงาน", pass: "5 ข้อ", stop: "2 รอบ", avoid: "ห้ามส่งเอง" };
  assert.equal((await post("prompt", { ...brief, stop: "…" })).statusCode, 400);
  assert.equal((await post("prompt", { ...brief, disableAsk: true })).statusCode, 400);
  assert.equal((await post("prompt", brief, "", "https://elsewhere.example.test")).statusCode, 403);
  const prompt = await post("prompt", brief);
  assert.equal(prompt.statusCode, 200);
  assert.match(prompt.json().text, /ก่อนเริ่มงานทุกครั้ง/);
  assert.match(prompt.json().text, /ห้ามมีสวิตช์ปิด/);
  const emptyTools = await post("prompt", { ...brief, tools: " , , " });
  assert.equal(emptyTools.statusCode, 200);
  assert.deepEqual(emptyTools.json(), prompt.json());
  const withTools = await post("prompt", { ...brief, tools: " Blender, FFmpeg ,, Visual Studio Code, " });
  assert.equal(withTools.statusCode, 200);
  const toolsText = withTools.json().text;
  assert.match(toolsText, /"ซอฟต์แวร์หรือเครื่องมือที่ใช้ได้": \[\s+"Blender",\s+"FFmpeg",\s+"Visual Studio Code"\s+\]/);
  assert.match(toolsText, /ก่อนเริ่มงานทุกครั้ง ให้ถามผู้ใช้โดยตรงเพื่อยืนยัน 4 เรื่อง/);
  assert.match(toolsText, /เลือกใช้เฉพาะที่เหมาะกับงาน หรือข้ามได้ทั้งหมด/);
  assert.match(toolsText, /หากไม่พบ ให้แจ้งชื่อเครื่องมือและถามว่าผู้ใช้จะติดตั้งเองหรือให้คุณติดตั้งให้/);
  assert.match(toolsText, /ติดตั้งได้เมื่อผู้ใช้อนุมัติและคุณมีสิทธิ์ดำเนินการเท่านั้น/);
  assert.equal((await post("prompt", { ...brief, tools: ["Blender"] })).statusCode, 400);
  assert.equal((await post("prompt", { ...brief, tools: "x".repeat(1401) })).statusCode, 400);

  const submission = { title: "QA review", email: "proposer@example.test", repo: "https://github.com/example/tool" };
  assert.equal((await post("submissions", { ...submission, repo: "https://github.com.example.test/example/tool" })).statusCode, 400);
  const submissions = await Promise.all([post("submissions", submission), post("submissions", submission)]);
  assert.deepEqual(submissions.map(response => response.statusCode), [202, 202]);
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
  const suggestions = items.filter((item: { title: string }) => item.title === submission.title);
  assert.equal(suggestions.length, 1);
  const [entry] = suggestions;
  assert.equal(entry.email, submission.email);
  const update = {
    title: entry.title, repo: entry.repo, version: "v1", detail: "โปรแกรมสำหรับทดสอบ",
    status: "pending", note: "", published: false, revision: entry.revision,
  };
  const itemPath = "admin/items/" + entry.id;
  assert.equal((await post(itemPath, { ...update, sourceUrl: "javascript:alert(1)" }, cookie)).statusCode, 400);
  const sourceUrl = "https://example.test/article";
  const updates = await Promise.all([
    post(itemPath, { ...update, sourceUrl }, cookie),
    post(itemPath, { ...update, sourceUrl }, cookie),
  ]);
  assert.deepEqual(updates.map(response => response.statusCode).sort(), [200, 409]);
  const saved = updates.find(response => response.statusCode === 200)!;
  const checked = await post("admin/items/" + entry.id + "/scan", { revision: saved.json().revision }, cookie);
  assert.equal(checked.json().status, "reviewing");
  assert.equal(checked.json().report.flags[0].line, 3);
  assert.equal((await post("admin/items/" + entry.id, {
    ...update, revision: checked.json().revision, note: "ผู้ดูแลบันทึกผลการตรวจรุ่นนี้", status: "reviewed", published: true,
  }, cookie)).statusCode, 200);
  const publicList = await get("software");
  assert.match(publicList.body, /QA review/);
  assert.doesNotMatch(publicList.body, /proposer@example.test/);
  assert.equal(publicList.json().find((item: { id: string }) => item.id === entry.id).sourceUrl, sourceUrl);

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

test("AI Express copies the legacy catalog once and preserves admin changes on restart", async t => {
  const directory = await mkdtemp(join(tmpdir(), "ai-express-migration-"));
  const file = join(directory, "old catalog.sqlite");
  const mongoUrl = mongoTestDatabase("migration");
  const mongo = mongoUrl ? new PrismaClient({ datasourceUrl: mongoUrl }) : undefined;
  const open = () => mongo ? openMongoAiExpressStore(mongo, file) : openAiExpressStore(file);
  let store: Awaited<ReturnType<typeof open>> | undefined;
  t.after(async () => {
    if (store && "close" in store) store.close();
    await mongo?.$disconnect();
    await rm(directory, { recursive: true, force: true });
  });

  const legacy = new DatabaseSync(file);
  const at = "2026-12-26T15:00:00.000Z";
  const report: ScanReport = {
    sha: "1".repeat(40), ref: "refs/tags/v1", files: ["README.md"], flags: [],
    failed: 0, candidates: 1, truncated: false, at,
  };
  const item = {
    id: "legacy-project", revision: "47a958ef-5a05-4619-8864-3675ed420afa", title: "Existing Project",
    repo: "https://github.com/example/project", version: "v1", detail: "รายละเอียดเดิม",
    note: "ตรวจรุ่นแรกแล้ว", email: "editor@example.test", status: "reviewed", published: false,
    report, reviewedAt: at, submittedAt: at,
  };
  const donation = { bank: "ธนาคารตัวอย่าง", company: "บัญชีทดสอบ", account: "123456789" };
  try {
    legacy.exec(`CREATE TABLE items(id TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO settings VALUES ('initialized', 'true');`);
    legacy.prepare("INSERT INTO items VALUES (?, ?)").run(item.id, JSON.stringify(item));
    legacy.prepare("INSERT INTO settings VALUES ('donation', ?)").run(JSON.stringify(donation));
  } finally {
    legacy.close();
  }

  store = await open();
  assert.deepEqual(await store.item(item.id), { ...item, sourceUrl: null, history: [], reviewSha: null });
  assert.deepEqual(await store.donation(), donation);
  const migrated = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(migrated.prepare("SELECT value FROM items WHERE id = ?").get(item.id)?.value, JSON.stringify(item));
  } finally {
    migrated.close();
  }
  const publicItems = await store.items(true);
  assert.equal(publicItems.length, 1);
  const [dotta] = publicItems;
  assert.equal(dotta.title, "Dotta Experiments");
  assert.equal(await store.remove(dotta.id, dotta.revision), true);
  const examples = await store.prompts(true);
  assert.equal(examples.length, 4);
  assert.equal(await store.removePrompt(examples[0].id, examples[0].revision), true);
  if ("close" in store) store.close();

  store = await open();
  assert.deepEqual(await store.items(true), []);
  assert.equal((await store.item(item.id))?.revision, item.revision);
  assert.deepEqual(await store.donation(), donation);
  assert.equal((await store.prompts(true)).length, 3);
});

test("workplace admins moderate software versions and Prompt examples through the company session", async t => {
  const db = await connectDatabase({ localPath: "memory://" });
  const store = sqlStore(db);
  const origin = "https://admin.example.test";
  const site = "https://site.example.test";
  const owner = "owner@example.test";
  const app = await buildApp({
    store, origin, owner,
    google: {
      start: state => "https://example.test/?state=" + state,
      exchange: async code => ({ email: code + "@example.test", name: code, subject: code, authoritative: true }),
    },
    aiExpress: { origin: site, file: ":memory:", mongoUrl: mongoTestDatabase("company") },
  });
  t.after(async () => { await app.close(); await db.close(); });
  const adminPath = "/api/admin/company/ai-express/";
  const publicPath = "/api/ai-express/";
  const get = (path: string) => app.inject(publicPath + path);
  const submit = (path: string, payload: object) => app.inject({
    method: "POST", url: publicPath + path, payload, headers: { origin: site, "x-ai-express": "1" },
  });
  const login = async (code: string) => {
    const start = await app.inject("/api/admin/auth/google");
    const state = new URL(start.headers.location!).searchParams.get("state")!;
    const callback = await app.inject({
      url: "/api/admin/auth/google/callback?" + new URLSearchParams({ state, code }),
      cookies: { [start.cookies[0].name]: start.cookies[0].value },
    });
    const session = callback.cookies.find(value => value.name === "__Host-company_session");
    assert.ok(session);
    return { origin, cookie: session.name + "=" + session.value };
  };
  const headers = await login("owner");
  const readHeaders = await login("viewer");
  const viewer = (await app.inject({ url: "/api/admin/session", headers: readHeaders })).json().member;
  await store.access.saveRole(null, { department: "QA", position: "Viewer", grants: { company: ["view"] } });
  const role = (await store.access.roles()).find(row => row.position === "Viewer")!;
  const root = (await app.inject({ url: "/api/admin/session", headers })).json().member;
  await store.access.editMember(root.id, viewer.id, { name: viewer.name, roleId: role.id, status: "approved" });
  const admin = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, payload?: object) =>
    app.inject({ method, url: adminPath + path, headers, payload });
  assert.equal((await app.inject(adminPath + "software")).statusCode, 401);
  assert.equal((await app.inject({ url: adminPath + "software", headers: readHeaders })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: adminPath + "software", headers: readHeaders, payload: {} })).statusCode, 403);
  assert.equal((await app.inject({ method: "PUT", url: adminPath + "donation", headers: { ...headers, origin: site }, payload: {} })).statusCode, 403);

  assert.equal((await submit("submissions", {
    title: "Versioned QA", email: "proposer@example.test", repo: "https://github.com/example/project", version: "v1",
  })).statusCode, 202);
  const suggestion = (await admin("GET", "software")).json().find((item: { title: string }) => item.title === "Versioned QA");
  assert.equal(suggestion.version, "v1");
  assert.equal(suggestion.email, "proposer@example.test");
  assert.doesNotMatch((await get("software")).body, /Versioned QA|proposer@example.test/);
  const path = "software/" + suggestion.id;
  const fields = {
    title: suggestion.title, repo: suggestion.repo, detail: "รายการทดสอบรุ่น", published: true,
  };
  const save = (version: string, status: string, note: string, revision: string) => admin("PUT", path, { ...fields, version, status, note, revision });
  const first = await save("v1", "reviewed", "ตรวจแล้ว", suggestion.revision);
  assert.equal(first.statusCode, 200, first.body);
  assert.equal((await save("v2", "reviewed", "ห้ามใช้ผลของรุ่นก่อน", first.json().revision)).statusCode, 400);
  const second = await save("v2", "pending", "", first.json().revision);
  assert.equal(second.statusCode, 200, second.body);
  const risk = await save("v2", "risk", "รุ่นนี้ไม่ผ่านเกณฑ์", second.json().revision);
  assert.equal(risk.statusCode, 200, risk.body);
  const third = await save("v3", "pending", "", risk.json().revision);
  assert.equal(third.statusCode, 200, third.body);
  assert.equal((await save("v4", "pending", "", risk.json().revision)).statusCode, 409);
  const reviewed = await admin("PUT", path + "/versions/v1", {
    revision: third.json().revision, status: "reviewed", note: "ทบทวนผลเดิมแล้ว",
  });
  assert.equal(reviewed.statusCode, 200, reviewed.body);
  const publicItem = (await get("software")).json().find((item: { id: string }) => item.id === suggestion.id);
  assert.equal(publicItem.version, "v3");
  assert.equal(publicItem.status, "pending");
  assert.deepEqual(publicItem.history.map(({ version, status, note }: Record<string, string>) => [version, status, note]),
    [["v2", "risk", "รุ่นนี้ไม่ผ่านเกณฑ์"], ["v1", "reviewed", "ทบทวนผลเดิมแล้ว"]]);
  assert.equal(publicItem.email, undefined);
  const created = await admin("POST", "software", {
    ...fields, title: "Staff QA", repo: "https://github.com/example/other", version: "v5", status: "pending", note: "",
  });
  assert.equal(created.statusCode, 201, created.body);

  const support = { bank: "ธนาคารทดสอบ", company: "บัญชีบริษัททดสอบ", account: "012-345-6789" };
  assert.equal((await admin("PUT", "donation", support)).statusCode, 200);
  assert.deepEqual((await get("donation")).json(), { ...support, account: "0123456789" });

  const image = await sharp({ create: { width: 24, height: 16, channels: 3, background: "#4876be" } }).png().toBuffer();
  const post = {
    title: "QA ตัวอย่างชุมชน", author: "ผู้เขียนทดสอบ", category: "งานทดสอบ",
    email: "private@example.test", prompt: "สรุปข้อมูลเป็นสามบรรทัด",
    result: "**ผลลัพธ์** ที่ได้", resultUrl: "https://example.test/result",
    image: { alt: "ภาพผลลัพธ์", data: image.toString("base64") },
    donation: { bank: "ธนาคารทดสอบ", holder: "บัญชีผู้เขียนทดสอบ", account: "123-456-7890" },
    donationConsent: true,
  };
  assert.equal((await submit("prompts", { ...post, status: "approved" })).statusCode, 400);
  assert.equal((await submit("prompts", { ...post, resultUrl: "javascript:void(0)" })).statusCode, 400);
  assert.equal((await submit("prompts", { ...post, donationConsent: undefined })).statusCode, 400);
  assert.equal((await submit("prompts", { ...post, image: { alt: "ข้อมูล", data: "aGVsbG8=" } })).statusCode, 422);
  assert.equal((await submit("prompts", post)).statusCode, 202);
  assert.doesNotMatch((await get("prompts")).body, /QA ตัวอย่างชุมชน|private@example.test|1234567890/);
  const pending = (await admin("GET", "prompts")).json().find((row: { title: string }) => row.title === post.title);
  assert.equal(pending.status, "pending");
  assert.equal(pending.email, post.email);
  const promptPath = "prompts/" + pending.id;
  assert.equal((await get(promptPath + "/image")).statusCode, 404);
  const privateImage = await admin("GET", promptPath + "/image");
  assert.equal(privateImage.statusCode, 200);
  assert.equal(privateImage.headers["content-type"], "image/webp");

  const approved = await admin("PUT", promptPath, {
    ...post, image: undefined, status: "approved", revision: pending.revision, reviewNote: "ตรวจแล้ว",
  });
  assert.equal(approved.statusCode, 200, approved.body);
  const published = (await get("prompts")).json().find((row: { id: string }) => row.id === pending.id);
  assert.equal(published.donation.account, "1234567890");
  assert.equal(published.resultUrl, post.resultUrl);
  assert.equal(published.email, undefined);
  assert.equal(published.reviewNote, undefined);
  assert.deepEqual((await get(promptPath + "/image")).rawPayload, privateImage.rawPayload);
  const rejected = await admin("PUT", promptPath, {
    ...post, image: undefined, status: "rejected", revision: approved.json().revision,
  });
  assert.equal(rejected.statusCode, 200, rejected.body);
  assert.equal((await get(promptPath + "/image")).statusCode, 404);
  assert.doesNotMatch((await get("prompts")).body, /QA ตัวอย่างชุมชน|1234567890/);
  assert.equal((await admin("DELETE", promptPath, { revision: rejected.json().revision })).statusCode, 204);
});
