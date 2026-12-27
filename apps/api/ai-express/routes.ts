import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AccountMailer } from "../passwords.ts";
import { aiExpressAuth } from "./auth.ts";
import { githubProject, scanGitHub, type ScanReport } from "./inspect.ts";
import { compose } from "./prompt.ts";
import { openAiExpressStore, statuses } from "./store.ts";

const text = (max: number) => z.string().trim().min(1).max(max).regex(/[\p{L}\p{N}]/u);
const spec = z.strictObject({ goal: text(1400), pass: text(1400), stop: text(1400), avoid: text(1400) });
const repo = z.string().trim().regex(githubProject)
  .transform(url => "https://github.com/" + url.split("/").slice(3, 5).join("/").replace(/\.git$/i, ""))
  .refine(url => githubProject.test(url));
const submission = z.strictObject({ title: text(100), repo, email: z.email().max(254) });
const updated = z.strictObject({
  title: text(100), repo,
  version: z.string().trim().max(64).regex(/^(?:[a-z\d][\w.+-]*)?$/i),
  detail: z.string().trim().max(700), note: z.string().trim().max(1200),
  status: z.enum(statuses), published: z.boolean(), revision: z.uuid().optional(),
});
const versioned = z.strictObject({ revision: z.uuid() });
const donation = z.strictObject({
  bank: text(100), company: text(140),
  account: z.string().trim().max(32).regex(/^[\d -]+$/)
    .transform(value => value.replace(/\D/g, "")).pipe(z.string().min(6).max(22)),
});
const stale = { error: "ข้อมูลเปลี่ยนแล้ว กรุณาเปิดรายการใหม่ก่อนทำต่อ" };
const limit = (max: number, timeWindow: string) => ({ config: { rateLimit: { max, timeWindow } } });

export type AiExpressOptions = {
  origin: string;
  file: string;
  ownerEmail?: string;
  githubToken?: string;
  clock?: () => number;
  scan?: (repo: string, version: string) => Promise<ScanReport>;
};

export async function aiExpressRoutes(app: FastifyInstance, {
  origin, file, ownerEmail, githubToken, clock = Date.now, scan = (repo, version) => scanGitHub(repo, version, githubToken), mailer,
}: AiExpressOptions & { mailer?: AccountMailer }) {
  const url = new URL(origin);
  if (url.origin !== origin || !["https:", "http:"].includes(url.protocol)) throw new Error("Invalid AI Express origin");
  const adminEmail = z.email().optional().parse(ownerEmail?.trim().toLowerCase() || undefined);
  const db = openAiExpressStore(file);
  app.addHook("onClose", async () => db.close());
  app.addHook("onRequest", async (request, reply) => {
    reply.header("Cache-Control", "no-store").header("X-Content-Type-Options", "nosniff");
    if (request.method === "POST" && (
      request.headers.origin !== origin || request.headers["x-ai-express"] !== "1" ||
      request.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json"
    )) return reply.code(403).send({ error: "กรุณาส่งคำขอจากหน้า AI Express โดยตรง" });
  });
  const secureAdmin = aiExpressAuth(app, {
    clock, secure: url.protocol === "https:", ownerEmail: adminEmail,
    sendOtp: mailer && ((email, code) => mailer.sendOtp(email, code, "ai-express")),
  });
  app.get("/health", async (_request, reply) =>
    db.ready() ? { status: "ok" } : reply.code(503).send({ status: "unavailable" }),
  );

  app.post("/prompt", limit(40, "1 minute"), async (request, reply) => {
    const result = spec.safeParse(request.body);
    if (!result.success) return reply.code(400).send({ error: "กรอกข้อมูลทั้ง 4 ข้อให้ครบโดยใช้คำหรือตัวเลข" });
    return { text: compose(result.data) };
  });

  app.get("/software", async () => db.items().filter(item => item.published).map(item => ({
    id: item.id, title: item.title, repo: item.repo, version: item.version,
    detail: item.detail, status: item.status, note: item.note, reviewedAt: item.reviewedAt,
    sha: item.report?.sha,
  })));
  app.get("/donation", async () => db.donation());
  app.post("/submissions", limit(6, "1 hour"), async (request, reply) => {
    const result = submission.safeParse(request.body);
    if (!result.success) return reply.code(400).send({ error: "ตรวจชื่อ อีเมล และลิงก์ https://github.com/owner/repo" });
    const entry = result.data;
    const pending = db.items().some(item => item.repo.toLowerCase() === entry.repo.toLowerCase() &&
      item.email && !item.published && !item.reviewedAt);
    if (!pending) db.save({
      ...entry, id: randomUUID(), version: "", detail: "", note: "", status: "pending", published: false,
      report: null, reviewedAt: null, submittedAt: new Date(clock()).toISOString(),
    });
    return reply.code(202).send({ ok: true });
  });

  const scanning = new Set<string>();
  await app.register(async admin => {
    secureAdmin(admin);
    admin.get("/items", async () => ({ items: db.items().reverse(), donation: db.donation() }));
    admin.post("/donation", async (request, reply) => {
      if (z.strictObject({ disable: z.literal(true) }).safeParse(request.body).success) {
        db.saveDonation(null);
        return { ok: true };
      }
      const result = donation.safeParse(request.body);
      if (!result.success) return reply.code(400).send({ error: "กรอกธนาคาร ชื่อบัญชีบริษัท และเลขบัญชี 6–22 หลักให้ครบ" });
      db.saveDonation(result.data);
      return { ok: true };
    });

    admin.post<{ Params: { id: string } }>("/items/:id", async (request, reply) => {
      const { id } = request.params;
      const result = updated.safeParse(request.body);
      if (!result.success) return reply.code(400).send({ error: "ตรวจชื่อ ลิงก์ GitHub และเวอร์ชันก่อนบันทึก" });
      const { revision, ...item } = result.data;
      const current = id === "new" ? null : db.item(id);
      if ((id !== "new" && !current) || current?.revision !== revision) return reply.code(409).send(stale);
      const changed = Boolean(current && (current.repo !== item.repo || current.version !== item.version));
      const decided = item.status === "reviewed" || item.status === "risk";
      if (item.published && (!item.version || !item.detail)) {
        return reply.code(400).send({ error: "ระบุเวอร์ชันและรายละเอียดก่อนเผยแพร่" });
      }
      if (decided && (!item.version || !item.note || changed)) {
        return reply.code(400).send({ error: changed
          ? "บันทึกรุ่นใหม่เป็นรอตรวจสอบก่อน แล้วจึงบันทึกผลตรวจของรุ่นนั้น"
          : "ระบุเวอร์ชันและผลตรวจของผู้ดูแลก่อนบันทึกสถานะ" });
      }
      return db.save({
        ...current, ...item, id: current?.id ?? randomUUID(), email: current?.email ?? "",
        report: changed ? null : current?.report ?? null, note: changed ? "" : item.note,
        reviewedAt: decided ? new Date(clock()).toISOString() : null,
      });
    });
    admin.post<{ Params: { id: string } }>("/items/:id/remove", async (request, reply) => {
      const entry = db.item(request.params.id);
      if (!entry || entry.revision !== versioned.parse(request.body).revision) return reply.code(409).send(stale);
      db.remove(entry.id);
      return { ok: true };
    });
    admin.post<{ Params: { id: string } }>("/items/:id/scan", limit(10, "10 minutes"), async (request, reply) => {
      const entry = db.item(request.params.id);
      if (!entry || entry.revision !== versioned.parse(request.body).revision) return reply.code(409).send(stale);
      if (scanning.has(entry.id)) return reply.code(409).send({ error: "กำลังสแกนรายการนี้อยู่" });
      scanning.add(entry.id);
      try {
        const report = await scan(entry.repo, entry.version);
        if (db.item(entry.id)?.revision !== entry.revision) return reply.code(409).send(stale);
        return db.save({ ...entry, report, status: "reviewing", reviewedAt: null, note: "" });
      } catch {
        return reply.code(502).send({ error: "อ่านซอร์สไม่ได้ ตรวจชื่อแท็ก โควตา GitHub หรือลิงก์แล้วลองใหม่" });
      } finally {
        scanning.delete(entry.id);
      }
    });
  }, { prefix: "/admin" });
}
