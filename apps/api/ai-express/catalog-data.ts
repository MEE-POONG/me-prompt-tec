import { randomUUID } from "node:crypto";
import type { ScanReport } from "./inspect.ts";

export const statuses = ["pending", "reviewing", "reviewed", "risk"] as const;
export type ReviewStatus = typeof statuses[number];
export type VersionReview = {
  version: string;
  status: ReviewStatus;
  note: string;
  reviewedAt: string | null;
  sha: string | null;
};
export type Item = {
  id: string;
  revision: string;
  title: string;
  repo: string;
  sourceUrl: string | null;
  version: string;
  detail: string;
  note: string;
  email: string;
  status: ReviewStatus;
  published: boolean;
  report: ScanReport | null;
  history: VersionReview[];
  reviewSha: string | null;
  reviewedAt: string | null;
  submittedAt?: string;
};
export type Donation = { bank: string; company: string; account: string };
export type Submission = Pick<Item, "title" | "repo" | "email"> & { version?: string; submittedAt: string };

export function newItem(fields: Pick<Item, "title" | "repo"> & Partial<Item>): Item {
  return {
    id: randomUUID(), revision: randomUUID(), sourceUrl: null,
    version: "", detail: "", note: "", email: "", status: "pending",
    published: false, report: null, reviewedAt: null, history: [], reviewSha: null, ...fields,
  };
}

export function versionReview(item: Item): VersionReview {
  return {
    version: item.version, status: item.status, note: item.note, reviewedAt: item.reviewedAt,
    sha: item.report?.sha ?? item.reviewSha,
  };
}

export function starterItems(): Item[] {
  const projects = [
    ["Freefall", "walidboulanouar/freefall", "v0.3.0", "ผู้ช่วย AI สำหรับงานบนเดสก์ท็อป รุ่น Windows Preview รับคำสั่งผ่านเทอร์มินัล"],
    ["Humanoit", "azakhary/humanoit", "1.1.0", "เครื่องมือสร้างตัวละคร 3D สำหรับปรับใบหน้า รูปร่าง ผม และเสื้อผ้า ใช้ร่วมกับ Companion"],
    ["VRM Add-on for Blender", "saturday06/VRM-Addon-for-Blender", "v4.10.5", "ส่วนเสริม Blender สำหรับนำเข้าและส่งออกตัวละคร VRM พร้อมกระดูกและสีหน้า"],
    ["MediaPipe", "google-ai-edge/mediapipe", "v1.4.0", "เครื่องมือติดตามจุดบนใบหน้า มือ และท่าทาง รุ่นที่ระบุเป็นเวอร์ชันแพ็กเกจ Python"],
    ["LATO.2", "LoHhhha/LATO.2", "650b48fb1257c83ec1358f0c9f1d95d5cb9c7468", "เครื่องมือทดลองสร้างรูปทรงและตาข่ายสามมิติจากภาพ"],
  ];
  return projects.map(([title, path, version, detail]) => newItem({
    title, repo: "https://github.com/" + path, version, detail, published: true,
  }));
}

export const dotta = {
  title: "Dotta Experiments",
  repo: "https://github.com/aimrdy/dotta-experiments",
  sourceUrl: "https://gameslash.app/item/dotta-experiments-pixel-art-3d-weapon-skill",
  version: "723a16424dc9f146b3f53aeacc255a2e074b400f",
  detail: "สกิลสำหรับ Claude Code เพื่อสร้างโมเดล 3D สไตล์พิกเซลอาร์ตสำหรับเกม มีตัวอย่างดาบคาตานะซากุระ ปืนพก และเครื่องบิน F-35 ใช้ Three.js และ WebGPU บน Chrome หรือ Edge ต้องใช้ Node.js 20.19 ขึ้นไป สัญญาอนุญาต MIT",
  published: true,
};
