import type { FastifyReply } from "fastify";
import { z } from "zod";
import { failure } from "../access.ts";
import { newItem, statuses, versionReview, type VersionReview } from "./catalog-data.ts";
import { githubProject, type ScanReport } from "./inspect.ts";
import { accountNumber, contentText, httpsUrl } from "./input.ts";
import type { AiExpressStore } from "./routes.ts";

const repo = z.string().trim().regex(githubProject)
  .transform(url => "https://github.com/" + url.split("/").slice(3, 5).join("/").replace(/\.git$/i, ""))
  .refine(url => githubProject.test(url));
const version = z.string().trim().max(64).regex(/^(?:[a-z\d][\w.+-]*)?$/i);
const review = {
  note: z.string().trim().max(1200),
  status: z.enum(statuses),
};
const software = z.strictObject({
  title: contentText(100), repo, version,
  sourceUrl: httpsUrl.nullable().optional(),
  detail: z.string().trim().max(700), ...review,
  published: z.boolean(), revision: z.uuid().optional(),
});
const reviewUpdate = z.strictObject({ ...review, revision: z.uuid() });
export const softwareSubmission = z.strictObject({
  title: contentText(100), repo, version: version.optional(), email: z.email().max(254),
});
export const revisionBody = z.strictObject({ revision: z.uuid() });
export const stale = () => failure(409, "ข้อมูลเปลี่ยนแล้ว กรุณาเปิดรายการใหม่ก่อนทำต่อ");
const donation = z.strictObject({ bank: contentText(100), company: contentText(140), account: accountNumber });
const disableDonation = z.strictObject({ disable: z.literal(true) });
const decided = (status: string) => status === "reviewed" || status === "risk";

export async function saveDonation(db: AiExpressStore, body: unknown) {
  if (disableDonation.safeParse(body).success) {
    await db.saveDonation(null);
  } else {
    const parsed = donation.safeParse(body);
    if (!parsed.success) throw failure(400, "กรอกธนาคาร ชื่อบัญชีบริษัท และเลขบัญชี 6–22 หลักให้ครบ");
    await db.saveDonation(parsed.data);
  }
  return { ok: true };
}

function reviewDate(
  next: Pick<VersionReview, "status" | "note">,
  previous: { status: string; note: string; reviewedAt: string | null } | null,
  clock: () => number,
) {
  if (!decided(next.status)) return null;
  if (previous?.status === next.status && previous.note === next.note && previous.reviewedAt) return previous.reviewedAt;
  return new Date(clock()).toISOString();
}

export function softwareActions(db: AiExpressStore, clock: () => number, scanGitHub: (repo: string, version: string) => Promise<ScanReport>) {
  const scanning = new Set<string>();

  async function currentItem(id: string, revision: string | undefined) {
    const item = await db.item(id);
    if (!item || item.revision !== revision) throw stale();
    return item;
  }

  return {
    async save(id: string | null, body: unknown) {
      const result = software.safeParse(body);
      if (!result.success) throw failure(400, "ตรวจชื่อ ลิงก์ GitHub เวอร์ชัน และลิงก์อ้างอิง HTTPS ก่อนบันทึก");
      const { revision, sourceUrl, ...fields } = result.data;
      const current = id ? await currentItem(id, revision) : null;
      if (!id && revision) throw stale();
      const repoChanged = Boolean(current && current.repo.toLowerCase() !== fields.repo.toLowerCase());
      if (repoChanged && (current?.published || current?.reviewedAt || current?.history.length)) {
        throw failure(400, "เพิ่มรายการใหม่เมื่อเปลี่ยนโปรเจกต์ GitHub เพื่อเก็บประวัติของโปรเจกต์เดิม");
      }
      const changed = Boolean(current && (repoChanged || current.version !== fields.version));
      if (fields.published && (!fields.version || !fields.detail)) {
        throw failure(400, "ระบุเวอร์ชันและรายละเอียดก่อนเผยแพร่");
      }
      if (decided(fields.status) && (!fields.version || !fields.note || changed)) {
        throw failure(400, changed
          ? "บันทึกรุ่นใหม่ก่อน แล้วจึงบันทึกผลตรวจของรุ่นนั้น"
          : "ระบุเวอร์ชันและผลตรวจของผู้ดูแลก่อนบันทึกสถานะ");
      }

      const history = !repoChanged && current ? current.history : [];
      const restored = changed ? history.find(entry => entry.version === fields.version) : undefined;
      const previous = changed && !repoChanged && current?.version ? [versionReview(current)] : [];
      const saved = await db.save({
        ...(current ?? newItem(fields)), ...fields,
        sourceUrl: sourceUrl === undefined ? current?.sourceUrl ?? null : sourceUrl,
        history: changed ? [...previous, ...history.filter(entry => entry.version !== fields.version)] : history,
        report: changed ? null : current?.report ?? null,
        reviewSha: changed ? restored?.sha ?? null : current?.reviewSha ?? null,
        status: changed ? restored?.status ?? "pending" : fields.status,
        note: changed ? restored?.note ?? "" : fields.note,
        reviewedAt: changed ? restored?.reviewedAt ?? null : reviewDate(fields, current, clock),
      }, revision);
      if (!saved) throw stale();
      return saved;
    },
    async reviewVersion(id: string, version: string, body: unknown) {
      const { revision, ...next } = reviewUpdate.parse(body);
      const item = await currentItem(id, revision);
      const previous = item.history.find(entry => entry.version === version);
      if (!previous) throw failure(404, "ไม่พบรุ่นนี้ในประวัติ");
      if (decided(next.status) && !next.note) throw failure(400, "ระบุผลตรวจของเวอร์ชันนี้ก่อนบันทึก");
      const history = item.history.map(entry => entry === previous
        ? { ...entry, ...next, reviewedAt: reviewDate(next, previous, clock) }
        : entry);
      const saved = await db.save({ ...item, history }, revision);
      if (!saved) throw stale();
      return saved;
    },
    async remove(id: string, body: unknown) {
      const { revision } = revisionBody.parse(body);
      if (!await db.remove(id, revision)) throw stale();
      return { ok: true };
    },
    async scan(id: string, body: unknown, reply: FastifyReply) {
      const entry = await currentItem(id, revisionBody.parse(body).revision);
      if (scanning.has(id)) throw failure(409, "กำลังสแกนรายการนี้อยู่");
      scanning.add(id);
      try {
        const report = await scanGitHub(entry.repo, entry.version).catch(() => null);
        if (!report) return reply.code(502).send({ error: "อ่านซอร์สไม่ได้ ตรวจชื่อแท็ก โควตา GitHub หรือลิงก์แล้วลองใหม่" });
        const saved = await db.save({
          ...entry, report, reviewSha: null, status: "reviewing", reviewedAt: null, note: "",
        }, entry.revision);
        if (!saved) throw stale();
        return saved;
      } finally {
        scanning.delete(id);
      }
    },
  };
}
