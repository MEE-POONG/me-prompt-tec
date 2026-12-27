import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { dotta, newItem, starterItems, type Donation, type Item, type Submission } from "./catalog-data.ts";
import { starterPrompts, type PromptPost } from "./prompt-data.ts";

function value<T>(row: Record<string, unknown> | undefined): T | null {
  return row ? JSON.parse(String(row.value)) as T : null;
}

function readItem(row: Record<string, unknown>): Item {
  const item = value<Item>(row)!;
  return { ...item, sourceUrl: item.sourceUrl ?? null, history: item.history ?? [], reviewSha: item.reviewSha ?? null };
}

export function readLegacyCatalog(file: string) {
  if (file === ":memory:" || !existsSync(file)) return null;
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout = 4000; BEGIN");
    const table = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?");
    if (!table.get("items") || !table.get("settings")) return null;
    const setting = db.prepare("SELECT value FROM settings WHERE key = ?");
    if (!setting.get("initialized")) return null;
    return {
      items: db.prepare("SELECT value FROM items ORDER BY rowid").all().map(readItem),
      donation: value<Donation>(setting.get("donation")),
      prompts: table.get("prompts") && setting.get("prompt-examples-v1")
        ? db.prepare("SELECT value, image FROM prompts ORDER BY rowid").all().map(row => ({
          post: value<PromptPost>(row)!, image: row.image as Uint8Array<ArrayBuffer> | null,
        }))
        : null,
    };
  } finally {
    db.close();
  }
}

export function openAiExpressStore(file: string) {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    db.exec(`PRAGMA busy_timeout = 4000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS prompts(id TEXT PRIMARY KEY, value TEXT NOT NULL, image BLOB);
      CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
    const all = db.prepare("SELECT value FROM items ORDER BY rowid");
    const byId = db.prepare("SELECT value FROM items WHERE id = ?");
    const insert = db.prepare("INSERT INTO items VALUES (?, ?)");
    const update = db.prepare("UPDATE items SET value = ? WHERE id = ? AND json_extract(value, '$.revision') = ?");
    const setting = db.prepare("SELECT value FROM settings WHERE key = ?");
    const putSetting = db.prepare("INSERT OR REPLACE INTO settings VALUES (?, ?)");
    const remove = db.prepare("DELETE FROM items WHERE id = ? AND json_extract(value, '$.revision') = ?");
    const pending = db.prepare(`SELECT 1 FROM items WHERE json_extract(value, '$.repo') = ? COLLATE NOCASE
      AND json_extract(value, '$.email') <> '' AND json_extract(value, '$.published') = 0
      AND (? = '' OR json_extract(value, '$.version') = ?)
      AND json_extract(value, '$.reviewedAt') IS NULL LIMIT 1`);
    const repoExists = db.prepare("SELECT 1 FROM items WHERE json_extract(value, '$.repo') = ? COLLATE NOCASE LIMIT 1");
    const allPrompts = db.prepare(`SELECT value FROM prompts WHERE (? = 0 OR json_extract(value, '$.status') = 'approved')
      ORDER BY json_extract(value, '$.submittedAt') DESC, rowid ASC`);
    const promptById = db.prepare("SELECT value FROM prompts WHERE id = ?");
    const insertPrompt = db.prepare("INSERT INTO prompts VALUES (?, ?, ?)");
    const updatePrompt = db.prepare(`UPDATE prompts SET value = ?, image = CASE WHEN ? THEN ? ELSE image END
      WHERE id = ? AND json_extract(value, '$.revision') = ?`);
    const removePrompt = db.prepare("DELETE FROM prompts WHERE id = ? AND json_extract(value, '$.revision') = ?");
    const imageById = db.prepare(`SELECT image FROM prompts WHERE id = ?
      AND (? = 0 OR json_extract(value, '$.status') = 'approved')`);

    function transaction<T>(run: () => T): T {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = run();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }

    function save(item: Omit<Item, "revision">, expectedRevision?: string) {
      const saved = { ...item, revision: randomUUID() };
      const serialized = JSON.stringify(saved);
      const result = expectedRevision === undefined
        ? insert.run(item.id, serialized) : update.run(serialized, item.id, expectedRevision);
      return result.changes ? saved : null;
    }

    transaction(() => {
      if (!setting.get("initialized")) {
        for (const item of starterItems()) save(item);
        putSetting.run("initialized", "true");
      }
      if (!setting.get("dotta-v1")) {
        if (!repoExists.get(dotta.repo)) save(newItem(dotta));
        putSetting.run("dotta-v1", "true");
      }
      if (!setting.get("prompt-examples-v1")) {
        for (const post of starterPrompts()) insertPrompt.run(post.id, JSON.stringify(post), null);
        putSetting.run("prompt-examples-v1", "true");
      }
    });
    return {
      save,
      items: (published?: true) => all.all().map(readItem).filter(item => !published || item.published),
      item: (id: string) => {
        const row = byId.get(id);
        return row ? readItem(row) : null;
      },
      submit: (entry: Submission) => transaction(() => {
        const version = entry.version ?? "";
        if (!pending.get(entry.repo, version, version)) save(newItem(entry));
      }),
      remove: (id: string, revision: string) => Boolean(remove.run(id, revision).changes),
      prompts: (approved?: true) => allPrompts.all(Number(Boolean(approved))).map(row => value<PromptPost>(row)!),
      prompt: (id: string) => value<PromptPost>(promptById.get(id)),
      savePrompt(post: PromptPost, expectedRevision?: string, image?: Uint8Array<ArrayBuffer> | null) {
        const result = expectedRevision === undefined
          ? insertPrompt.run(post.id, JSON.stringify(post), image ?? null)
          : updatePrompt.run(JSON.stringify(post), Number(image !== undefined), image ?? null, post.id, expectedRevision);
        return result.changes ? post : null;
      },
      removePrompt: (id: string, revision: string) => Boolean(removePrompt.run(id, revision).changes),
      promptImage: (id: string, approved?: true) =>
        imageById.get(id, Number(Boolean(approved)))?.image as Uint8Array<ArrayBuffer> | null | undefined,
      donation: () => value<Donation>(setting.get("donation")),
      saveDonation: (entry: Donation | null) => putSetting.run("donation", JSON.stringify(entry)),
      ready: () => Boolean(setting.get("initialized")),
      close: () => db.close(),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
