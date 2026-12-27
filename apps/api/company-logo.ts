import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { failure } from "./access.ts";

export const companyLogoPrefix = "/api/public/company/logo/";
const maxBytes = 5 * 1024 * 1024;
const maxSide = 4096;
const maxPixels = 24_000_000;
export const companyLogoFile = z.templateLiteral([z.uuid(), ".", z.enum(["png", "gif"])]);
export const companyLogoUrl = z.templateLiteral([companyLogoPrefix, companyLogoFile]);
export const companyLogoBodyLimit = 4 * Math.ceil(maxBytes / 3) + 128 * 1024;

export async function decodeImage(encoded: string, formats: readonly string[]) {
  const data = Buffer.from(encoded, "base64");
  if (data.length > maxBytes) throw failure(413, "Logo exceeds the file size limit");
  try {
    const image = sharp(data, { animated: true, limitInputPixels: maxPixels, failOn: "warning" });
    const { format, width, height, pageHeight } = await image.metadata();
    if (!format || !formats.includes(format) || width > maxSide ||
        (pageHeight ?? height) > maxSide || width * height > maxPixels)
      throw new Error("Unsupported format or dimensions");
    await image.raw().toBuffer();
    return { data, format };
  } catch {
    throw failure(422, "Unsupported or unreadable image");
  }
}

export const companyLogoUpload = z.string().max(companyLogoBodyLimit).base64()
  .transform(encoded => decodeImage(encoded, ["png", "gif"]));

export function companyLogoFields(url: string | null, upload?: z.output<typeof companyLogoUpload>) {
  if (upload) return {
    logo_url: companyLogoPrefix + randomUUID() + "." + upload.format,
    logo_data: upload.data,
  };
  if (url?.startsWith(companyLogoPrefix)) return { logo_url: url };
  return { logo_url: url, logo_data: null };
}
