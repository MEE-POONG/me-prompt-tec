import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ScanReport } from "./inspect.ts";

export const statuses = ["pending", "reviewing", "reviewed", "risk"] as const;
export type Item = {
  id: string;
  revision: string;
  title: string;
  repo: string;
  version: string;
  detail: string;
  note: string;
  email: string;
  status: typeof statuses[number];
  published: boolean;
  report: ScanReport | null;
  reviewedAt: string | null;
  submittedAt?: string;
};
export type Donation = { bank: string; company: string; account: string };

const initialItems: [title: string, path: string, version: string, detail: string][] = [
  ["Freefall", "walidboulanouar/freefall", "v0.3.0", "ผู้ช่วย AI สำหรับงานบนเดสก์ท็อป รุ่น Windows Preview รับคำสั่งผ่านเทอร์มินัล"],
  ["Humanoit", "azakhary/humanoit", "1.1.0", "เครื่องมือสร้างตัวละคร 3D สำหรับปรับใบหน้า รูปร่าง ผม และเสื้อผ้า ใช้ร่วมกับ Companion"],
  ["VRM Add-on for Blender", "saturday06/VRM-Addon-for-Blender", "v4.10.5", "ส่วนเสริม Blender สำหรับนำเข้าและส่งออกตัวละคร VRM พร้อมกระดูกและสีหน้า"],
  ["MediaPipe", "google-ai-edge/mediapipe", "v1.4.0", "เครื่องมือติดตามจุดบนใบหน้า มือ และท่าทาง รุ่นที่ระบุเป็นเวอร์ชันแพ็กเกจ Python"],
  ["LATO.2", "LoHhhha/LATO.2", "650b48fb1257c83ec1358f0c9f1d95d5cb9c7468", "เครื่องมือทดลองสร้างรูปทรงและตาข่ายสามมิติจากภาพ"],
];

function value<T>(row: Record<string, unknown> | undefined): T | null {
  return row ? JSON.parse(String(row.value)) as T : null;
}

export function openAiExpressStore(file: string) {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    db.exec(`PRAGMA busy_timeout = 4000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
    const all = db.prepare("SELECT value FROM items ORDER BY rowid");
    const byId = db.prepare("SELECT value FROM items WHERE id = ?");
    const put = db.prepare("INSERT INTO items VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET value=excluded.value");
    const setting = db.prepare("SELECT value FROM settings WHERE key = ?");
    const putSetting = db.prepare("INSERT OR REPLACE INTO settings VALUES (?, ?)");
    const remove = db.prepare("DELETE FROM items WHERE id = ?");

    function save(item: Omit<Item, "revision">): Item {
      const saved = { ...item, revision: randomUUID() };
      put.run(item.id, JSON.stringify(saved));
      return saved;
    }

    if (!setting.get("initialized")) {
      db.exec("BEGIN IMMEDIATE");
      try {
        if (!setting.get("initialized")) {
          for (const [title, path, version, detail] of initialItems) {
            save({
              id: randomUUID(), title, repo: "https://github.com/" + path, version, detail,
              email: "", status: "pending", published: true, note: "", reviewedAt: null, report: null,
            });
          }
          putSetting.run("initialized", "true");
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
    return {
      save,
      items: () => all.all().map(row => value<Item>(row)!),
      item: (id: string) => value<Item>(byId.get(id)),
      remove: (id: string) => remove.run(id),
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
