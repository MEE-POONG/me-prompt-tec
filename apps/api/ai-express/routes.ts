import { PrismaClient } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AccountMailer } from "../passwords.ts";
import { aiExpressAuth } from "./auth.ts";
import { versionReview } from "./catalog-data.ts";
import { scanGitHub, type ScanReport } from "./inspect.ts";
import { contentText } from "./input.ts";
import { openMongoAiExpressStore } from "./mongo-store.ts";
import { compose } from "./prompt.ts";
import { registerCompanyPrompts, registerPublicPrompts } from "./prompts.ts";
import { saveDonation, softwareActions, softwareSubmission } from "./software.ts";
import { openAiExpressStore } from "./store.ts";

const spec = z.strictObject({
  goal: contentText(1400),
  pass: contentText(1400),
  stop: contentText(1400),
  avoid: contentText(1400),
  tools: z.string().trim().max(1400)
    .transform(value => value.split(",").map(name => name.trim()).filter(Boolean))
    .optional(),
});
const limit = (max: number, timeWindow: string) => ({ config: { rateLimit: { max, timeWindow } } });

export type AiExpressOptions = {
  origin: string;
  file: string;
  mongo?: PrismaClient;
  mongoUrl?: string;
  ownerEmail?: string;
  githubToken?: string;
  clock?: () => number;
  scan?: (repo: string, version: string) => Promise<ScanReport>;
};
export type AiExpressStore = ReturnType<typeof openAiExpressStore> | Awaited<ReturnType<typeof openMongoAiExpressStore>>;
export type AiExpress = Awaited<ReturnType<typeof openAiExpress>>;

export async function openAiExpress(app: FastifyInstance, {
  origin, file, mongo, mongoUrl, ownerEmail, githubToken, clock = Date.now, scan = (repo, version) => scanGitHub(repo, version, githubToken),
}: AiExpressOptions) {
  const url = new URL(origin);
  if (url.origin !== origin || !["https:", "http:"].includes(url.protocol)) throw new Error("Invalid AI Express origin");
  const adminEmail = z.email().optional().parse(ownerEmail?.trim().toLowerCase() || undefined);
  const ownedMongo = mongoUrl ? new PrismaClient({ datasourceUrl: mongoUrl }) : undefined;
  const client = ownedMongo ?? mongo;
  const db = client
    ? await openMongoAiExpressStore(client, file).catch(async error => {
      await ownedMongo?.$disconnect();
      throw error;
    })
    : openAiExpressStore(file);
  app.addHook("onClose", async () => {
    if ("close" in db) db.close();
    await ownedMongo?.$disconnect();
  });
  return { origin, secure: url.protocol === "https:", adminEmail, clock, db, software: softwareActions(db, clock, scan) };
}

export async function aiExpressRoutes(app: FastifyInstance, {
  express: { origin, secure, adminEmail, clock, db, software }, mailer,
}: { express: AiExpress; mailer?: AccountMailer }) {
  app.addHook("onRequest", async (request, reply) => {
    reply.header("Cache-Control", "no-store").header("X-Content-Type-Options", "nosniff");
    if (request.method === "POST" && (
      request.headers.origin !== origin || request.headers["x-ai-express"] !== "1" ||
      request.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json"
    )) return reply.code(403).send({ error: "กรุณาส่งคำขอจากหน้า AI Express โดยตรง" });
  });
  const secureAdmin = aiExpressAuth(app, {
    clock, secure, ownerEmail: adminEmail,
    sendOtp: mailer && ((email, code) => mailer.sendOtp(email, code, "ai-express")),
  });
  app.get("/health", async (_request, reply) =>
    await db.ready() ? { status: "ok" } : reply.code(503).send({ status: "unavailable" }),
  );
  app.post("/prompt", limit(40, "1 minute"), async (request, reply) => {
    const result = spec.safeParse(request.body);
    if (!result.success) {
      const error = result.error.issues.some(issue => issue.path[0] === "tools")
        ? "กรอกรายชื่อเครื่องมือเป็นข้อความความยาวไม่เกิน 1,400 อักขระ"
        : "กรอกข้อมูลทั้ง 4 ข้อให้ครบโดยใช้คำหรือตัวเลข";
      return reply.code(400).send({ error });
    }
    return { text: compose(result.data) };
  });
  app.get("/software", async () => (await db.items(true)).map(item => ({
    ...versionReview(item), id: item.id, title: item.title, repo: item.repo, detail: item.detail,
    sourceUrl: item.sourceUrl, history: item.history,
  })));
  app.get("/donation", async () => db.donation());
  app.post("/submissions", limit(6, "1 hour"), async (request, reply) => {
    const result = softwareSubmission.safeParse(request.body);
    if (!result.success) return reply.code(400).send({ error: "ตรวจชื่อ อีเมล ลิงก์ GitHub และแท็กหรือคอมมิตที่ระบุ" });
    await db.submit({ ...result.data, submittedAt: new Date(clock()).toISOString() });
    return reply.code(202).send({ ok: true });
  });
  registerPublicPrompts(app, db, clock);

  await app.register(async admin => {
    secureAdmin(admin);
    admin.get("/items", async () => ({ items: (await db.items()).reverse(), donation: await db.donation() }));
    admin.post("/donation", request => saveDonation(db, request.body));
    admin.post<{ Params: { id: string } }>("/items/:id", req =>
      software.save(req.params.id === "new" ? null : req.params.id, req.body));
    admin.post<{ Params: { id: string } }>("/items/:id/remove", req => software.remove(req.params.id, req.body));
    admin.post<{ Params: { id: string } }>("/items/:id/scan", limit(10, "10 minutes"), (req, reply) =>
      software.scan(req.params.id, req.body, reply));
  }, { prefix: "/admin" });
}

export async function companyAiExpressRoutes(app: FastifyInstance, { express: { db, clock, software } }: { express: AiExpress }) {
  app.get("/software", async () => (await db.items()).reverse());
  app.post("/software", async (req, reply) => reply.code(201).send(await software.save(null, req.body)));
  app.put<{ Params: { id: string } }>("/software/:id", req => software.save(req.params.id, req.body));
  app.delete<{ Params: { id: string } }>("/software/:id", async (req, reply) => {
    await software.remove(req.params.id, req.body);
    return reply.code(204).send();
  });
  app.patch<{ Params: { id: string } }>("/software/:id/scan", limit(10, "10 minutes"), (req, reply) =>
    software.scan(req.params.id, req.body, reply));
  app.put<{ Params: { id: string; version: string } }>("/software/:id/versions/:version", req =>
    software.reviewVersion(req.params.id, req.params.version, req.body));
  app.get("/donation", async () => db.donation());
  app.put("/donation", req => saveDonation(db, req.body));
  registerCompanyPrompts(app, db, clock);
}
