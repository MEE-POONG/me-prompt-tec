import { randomUUID } from "node:crypto";
import { Prisma, type AiExpressPrompt, type AiExpressSoftware, type PrismaClient } from "@prisma/client";
import { dotta, newItem, starterItems, type Donation, type Item, type Submission } from "./catalog-data.ts";
import { starterPrompts, type PromptPost } from "./prompt-data.ts";
import { readLegacyCatalog } from "./store.ts";

const catalog = { key: "catalog" };
const donation = { key: "donation" };
const promptExamples = { key: "prompt-examples-v1" };

function toItem({ sequence, report, history, reviewedAt, submittedAt, ...fields }: AiExpressSoftware): Item {
  return {
    ...fields,
    report: report as Item["report"],
    history: (history ?? []) as Item["history"],
    reviewedAt: reviewedAt?.toISOString() ?? null,
    ...(submittedAt && { submittedAt: submittedAt.toISOString() }),
  };
}

function toPrompt({ submittedAt, reviewedAt, donation, ...fields }: Omit<AiExpressPrompt, "image">): PromptPost {
  return {
    ...fields, donation: donation as PromptPost["donation"],
    submittedAt: submittedAt?.toISOString() ?? null, reviewedAt: reviewedAt?.toISOString() ?? null,
  };
}

function document(item: Item) {
  return { ...item, submittedAt: item.submittedAt ?? null };
}

async function transact<T>(db: PrismaClient, run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(run);
    } catch (error) {
      if (attempt === 3 || !(error instanceof Prisma.PrismaClientKnownRequestError)
        || !["P2034", "P2002"].includes(error.code)) throw error;
    }
  }
}

async function nextSequence(tx: Prisma.TransactionClient) {
  const state = await tx.aiExpressSetting.update({
    where: catalog, data: { sequence: { increment: 1 } }, select: { sequence: true },
  });
  return state.sequence;
}

export async function openMongoAiExpressStore(db: PrismaClient, file: string) {
  const [catalogState, promptState] = await Promise.all([
    db.aiExpressSetting.findUnique({ where: catalog }),
    db.aiExpressSetting.findUnique({ where: promptExamples }),
  ]);
  const legacy = catalogState && promptState ? null : readLegacyCatalog(file);
  if (!catalogState) {
    await transact(db, async tx => {
      if (await tx.aiExpressSetting.findUnique({ where: catalog })) return;
      const present = await tx.aiExpressSoftware.findMany({
        select: { id: true, repo: true, sequence: true }, orderBy: { sequence: "desc" },
      });
      const existingIds = new Set(present.map(item => item.id));
      const imported = (legacy?.items ?? (present.length ? [] : starterItems()))
        .filter(item => !existingIds.has(item.id));
      if (![...present, ...imported].some(item => item.repo.toLowerCase() === dotta.repo))
        imported.push(newItem(dotta));
      const lastSequence = present[0]?.sequence ?? 0;
      await tx.aiExpressSetting.create({ data: { ...catalog, sequence: lastSequence + imported.length } });
      if (imported.length) {
        await tx.aiExpressSoftware.createMany({
          data: imported.map((item, index) => ({ ...document(item), sequence: lastSequence + index + 1 })),
        });
      }
      if (legacy?.donation) await tx.aiExpressSetting.upsert({
        where: donation, create: { ...donation, value: JSON.stringify(legacy.donation) }, update: {},
      });
    });
  }
  if (!promptState) {
    await transact(db, async tx => {
      if (await tx.aiExpressSetting.findUnique({ where: promptExamples })) return;
      const existing = await tx.aiExpressPrompt.findMany({ select: { id: true } });
      const ids = new Set(existing.map(row => row.id));
      const imported = legacy?.prompts ?? (existing.length ? [] : starterPrompts().map(post => ({ post, image: null })));
      const rows = imported.filter(({ post }) => !ids.has(post.id)).map(({ post, image }) => ({ ...post, image }));
      if (rows.length) await tx.aiExpressPrompt.createMany({ data: rows });
      await tx.aiExpressSetting.create({ data: promptExamples });
    });
  }

  return {
    async save(item: Omit<Item, "revision">, expectedRevision?: string) {
      const { id, ...data } = document({ ...item, revision: randomUUID() });
      if (expectedRevision === undefined) {
        return transact(db, async tx => toItem(await tx.aiExpressSoftware.create({
          data: { id, ...data, sequence: await nextSequence(tx) },
        })));
      }
      try {
        return toItem(await db.aiExpressSoftware.update({ where: { id, revision: expectedRevision }, data }));
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return null;
        throw error;
      }
    },
    async items(published?: true) {
      const rows = await db.aiExpressSoftware.findMany({ where: { published }, orderBy: { sequence: "asc" } });
      return rows.map(toItem);
    },
    async item(id: string) {
      const found = await db.aiExpressSoftware.findUnique({ where: { id } });
      return found ? toItem(found) : null;
    },
    async submit(entry: Submission) {
      await transact(db, async tx => {
        const pending = await tx.aiExpressSoftware.findFirst({
          where: {
            repo: { equals: entry.repo, mode: "insensitive" },
            ...(entry.version && { version: entry.version }),
            published: false, email: { not: "" }, reviewedAt: null,
          },
          select: { id: true },
        });
        if (pending) return;
        await tx.aiExpressSoftware.create({
          data: { ...document(newItem(entry)), sequence: await nextSequence(tx) },
        });
      });
    },
    async remove(id: string, revision: string) {
      const { count } = await db.aiExpressSoftware.deleteMany({ where: { id, revision } });
      return count > 0;
    },
    async prompts(approved?: true) {
      const rows = await db.aiExpressPrompt.findMany({
        where: { status: approved ? "approved" : undefined },
        orderBy: [{ submittedAt: "desc" }, { title: "asc" }], omit: { image: true },
      });
      return rows.map(toPrompt);
    },
    async prompt(id: string) {
      const row = await db.aiExpressPrompt.findUnique({ where: { id }, omit: { image: true } });
      return row ? toPrompt(row) : null;
    },
    async savePrompt(post: PromptPost, expectedRevision?: string, image?: Uint8Array<ArrayBuffer> | null) {
      const { id, ...data } = post;
      if (expectedRevision === undefined) {
        return toPrompt(await db.aiExpressPrompt.create({ data: { id, ...data, image }, omit: { image: true } }));
      }
      const { count } = await db.aiExpressPrompt.updateMany({ where: { id, revision: expectedRevision }, data: { ...data, image } });
      return count ? post : null;
    },
    async removePrompt(id: string, revision: string) {
      const { count } = await db.aiExpressPrompt.deleteMany({ where: { id, revision } });
      return count > 0;
    },
    async promptImage(id: string, approved?: true) {
      const row = await db.aiExpressPrompt.findUnique({
        where: { id, status: approved ? "approved" : undefined }, select: { image: true },
      });
      return row?.image;
    },
    async donation() {
      const setting = await db.aiExpressSetting.findUnique({ where: donation });
      return setting?.value ? JSON.parse(setting.value) as Donation | null : null;
    },
    async saveDonation(entry: Donation | null) {
      const value = JSON.stringify(entry);
      await db.aiExpressSetting.upsert({ where: donation, create: { ...donation, value }, update: { value } });
    },
    ready: () => db.aiExpressSetting.count({ where: { key: { in: [catalog.key, promptExamples.key] } } })
      .then(count => count === 2, () => false),
  };
}
