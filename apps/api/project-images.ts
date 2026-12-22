import sharp from "sharp";
import { z } from "zod";
import { failure } from "./access.ts";

const imagePrefix = "/api/public/project-images/";
const maxFileBytes = 5 * 1024 * 1024;
export const managedImageUrl = z.templateLiteral([imagePrefix, z.uuid()]);
export const projectImageUrl = z.union([managedImageUrl, z.url({ protocol: /^https?$/ }).max(2000)]);
export const projectBlocks = z.array(z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("text"), text: z.string().trim().min(1).max(10000), text_en: z.string().trim().max(10000).default("") }),
  z.strictObject({ type: z.literal("image"), url: projectImageUrl, alt: z.string().trim().max(240).default(""), alt_en: z.string().trim().max(240).default("") }),
])).max(32);

export const imageUploads = z.array(z.strictObject({
  id: z.uuid(), data: z.string().min(4).max(4 * Math.ceil(maxFileBytes / 3)).base64(),
})).max(33).transform(async (files) => {
  const result = [];
  for (const file of files) {
    const bytes = Buffer.from(file.data, "base64");
    if (bytes.length > maxFileBytes) throw failure(413, "Image is too large");
    try {
      const input = sharp(bytes, { limitInputPixels: 40000000, failOn: "error" });
      const { format } = await input.metadata();
      if (!["jpeg", "png", "webp"].includes(format || "")) throw new Error("Unsupported format");
      const data = await input.rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).webp({ quality: 86 }).toBuffer();
      result.push({ id: file.id, data });
    } catch {
      throw failure(422, "Unsupported or unreadable image");
    }
  }
  return result;
});

export type ProjectUpload = z.output<typeof imageUploads>[number];
export type ResourceProjectImage = { id: string; resourceFileId: string };
export type StoredProjectImage = {
  data: Uint8Array | null;
  resourceFileId: string | null;
};
type ProjectMedia = { cover_url?: unknown; content_blocks?: unknown };
export function imageChanges(project: ProjectMedia, existing: string[], uploads: { id: string }[]) {
  const blocks = (project.content_blocks ?? []) as z.output<typeof projectBlocks>;
  const urls = [project.cover_url, ...blocks.filter(b => b.type === "image").map(b => b.url)];
  const used = new Set(urls.filter((url): url is string => typeof url === "string" && url.startsWith(imagePrefix)).map(url => url.slice(imagePrefix.length)));
  const known = new Set(existing);
  for (const file of uploads) {
    if (!used.has(file.id) || known.has(file.id)) throw failure(409, "Unexpected or duplicate image");
    known.add(file.id);
  }
  for (const id of used) if (!known.has(id)) throw failure(409, "Image no longer belongs to this project");
  return existing.filter(id => !used.has(id));
}
