import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import sharp from "sharp";
import { z } from "zod";
import { failure } from "../access.ts";
import { accountNumber, contentText, httpsUrl } from "./input.ts";
import { newPrompt, promptStatuses, type PromptPost } from "./prompt-data.ts";
import type { AiExpressStore } from "./routes.ts";
import { revisionBody, stale } from "./software.ts";

const maxImageBytes = 2 * 1024 * 1024;
const maxEncodedBytes = 4 * Math.ceil(maxImageBytes / 3);
const promptBodyLimit = maxEncodedBytes + 128 * 1024;
const upload = z.strictObject({
  alt: contentText(200),
  data: z.string().max(maxEncodedBytes).base64().optional(),
});
const postFields = {
  title: contentText(120),
  category: contentText(60),
  author: contentText(100),
  email: z.email().max(254).or(z.literal("")).default(""),
  prompt: contentText(8000),
  result: z.string().trim().max(12000),
  resultUrl: httpsUrl.nullable().default(null),
  image: upload.nullable().optional(),
  donation: z.strictObject({ bank: contentText(100), holder: contentText(140), account: accountNumber })
    .nullable().default(null),
  donationConsent: z.literal(true).optional(),
};
const submission = z.strictObject(postFields);
const review = z.strictObject({
  ...postFields, status: z.enum(promptStatuses), reviewNote: z.string().trim().max(1200).default(""),
  revision: z.uuid().optional(),
});

async function imageData(encoded: string): Promise<Uint8Array<ArrayBuffer>> {
  const data = Buffer.from(encoded, "base64");
  if (data.length > maxImageBytes) throw failure(413, "ภาพประกอบต้องมีขนาดไม่เกิน 2 MB");
  try {
    const image = sharp(data, { limitInputPixels: 16_000_000, failOn: "warning" });
    const { format, pages } = await image.metadata();
    if (!["jpeg", "png", "webp"].includes(format ?? "") || (pages ?? 1) > 1) throw new Error("Unsupported image");
    return await image.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 }).toBuffer();
  } catch {
    throw failure(422, "เลือกภาพนิ่ง JPG, PNG หรือ WebP ที่เปิดได้ ไม่เกิน 16 ล้านพิกเซล");
  }
}

function publicPost({ id, title, category, author, prompt, result, resultUrl, imageAlt, donation, reviewedAt }: PromptPost) {
  return { id, title, category, author, prompt, result, resultUrl, imageAlt, donation, reviewedAt };
}

async function prepareContent(
  { image, donationConsent, ...content }: z.output<typeof submission>,
  current: PromptPost | null,
) {
  const imageAlt = image === null ? null : image?.alt ?? current?.imageAlt ?? null;
  if (image && !image.data && !current?.imageAlt) throw failure(400, "เลือกไฟล์ภาพประกอบก่อนบันทึก");
  if (!content.result && !content.resultUrl && !imageAlt) {
    throw failure(400, "แนบผลลัพธ์อย่างน้อยหนึ่งอย่าง ข้อความ ลิงก์ หรือภาพ");
  }
  if (content.donation && !donationConsent) throw failure(400, "ยืนยันความยินยอมให้แสดงบัญชีในกระทู้");
  const bytes = image === null ? null : image?.data ? await imageData(image.data) : undefined;
  return { content, imageAlt, bytes };
}

async function sendImage(db: AiExpressStore, id: string, reply: FastifyReply, approved?: true) {
  const image = await db.promptImage(id, approved);
  if (!image) throw failure(404, "ไม่พบภาพประกอบ");
  return reply.type("image/webp").header("X-Content-Type-Options", "nosniff").send(Buffer.from(image));
}

export function registerPublicPrompts(app: FastifyInstance, db: AiExpressStore, clock: () => number) {
  app.get("/prompts", async () => (await db.prompts(true)).map(publicPost));
  app.get<{ Params: { id: string } }>("/prompts/:id/image", (req, reply) => sendImage(db, req.params.id, reply, true));
  app.post("/prompts", {
    bodyLimit: promptBodyLimit,
    config: { rateLimit: { max: 6, timeWindow: "1 hour" } },
  }, async (req, reply) => {
    const result = submission.safeParse(req.body);
    if (!result.success) throw failure(400, "ตรวจชื่อผู้เขียน หัวข้อ Prompt ลิงก์ HTTPS และข้อมูลบัญชีที่ระบุ");
    const { content, imageAlt, bytes } = await prepareContent(result.data, null);
    const post = { ...newPrompt(content, new Date(clock()).toISOString()), imageAlt };
    await db.savePrompt(post, undefined, bytes);
    return reply.code(202).send({ ok: true });
  });
}

export function registerCompanyPrompts(app: FastifyInstance, db: AiExpressStore, clock: () => number) {
  async function save(id: string | null, body: unknown) {
    const result = review.safeParse(body);
    if (!result.success) throw failure(400, "ตรวจหัวข้อ ผู้เขียน Prompt ลิงก์ HTTPS และข้อมูลบัญชีก่อนบันทึก");
    const { status, reviewNote, revision, ...fields } = result.data;
    const current = id ? await db.prompt(id) : null;
    if ((id && !current) || current?.revision !== revision) throw stale();
    const { content, imageAlt, bytes } = await prepareContent(fields, current);
    const now = new Date(clock()).toISOString();
    const saved = await db.savePrompt({
      ...(current ?? newPrompt(content, now)), ...content, imageAlt, status, reviewNote, revision: randomUUID(),
      reviewedAt: status === "pending" ? null : now,
    }, revision, bytes);
    if (!saved) throw stale();
    return saved;
  }

  app.get("/prompts", async () => db.prompts());
  app.get<{ Params: { id: string } }>("/prompts/:id/image", (req, reply) => sendImage(db, req.params.id, reply));
  app.post("/prompts", { bodyLimit: promptBodyLimit }, async (req, reply) => reply.code(201).send(await save(null, req.body)));
  app.put<{ Params: { id: string } }>("/prompts/:id", { bodyLimit: promptBodyLimit }, req => save(req.params.id, req.body));
  app.delete<{ Params: { id: string } }>("/prompts/:id", async (req, reply) => {
    const { revision } = revisionBody.parse(req.body);
    if (!await db.removePrompt(req.params.id, revision)) throw stale();
    return reply.code(204).send();
  });
}
