import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { FastifyInstance, FastifyReply } from "fastify";
import catalog from "../site/lib/website-content.json" with { type: "json" };
import {
  defaultTypography, defaultWebsiteFont, hasTypographySettings, typographyPresets, typographySections, websiteFonts,
  type TypographySettings,
} from "../site/lib/website-typography.ts";
import { failure } from "./access.ts";
import { decodeImage, companyLogoBodyLimit } from "./company-logo.ts";

export type WebsiteEntry = {
  key: string;
  th: string | null;
  en: string | null;
  filename: string | null;
  mime: string | null;
  typography: unknown;
};
export type WebsiteWrite = { th: string; en: string } | { filename: string; mime: string; data: Uint8Array<ArrayBuffer> } |
  { typography: TypographySettings };
export type WebsiteStore = {
  list(): Promise<WebsiteEntry[]>;
  image(key: string): Promise<{ mime: string | null; data: Uint8Array | null } | undefined>;
  save(key: string, value: WebsiteWrite): Promise<WebsiteEntry>;
  reset(key: string): Promise<void>;
};

const enc = z.string().max(companyLogoBodyLimit).base64();
const text = z.string().max(4000).refine(value => value.trim().length > 0);
const textBody = z.strictObject({ th: text, en: text });
const mediaBody = z.strictObject({ filename: z.string().trim().min(1).max(180), data: enc });
const textByKey = new Map(catalog.text.map(item => [item.key, item]));
const mediaByKey = new Map(catalog.media.map(item => [item.key, item]));
const imageTypes: Record<string, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
const typographyChoices = (role: keyof typeof typographyPresets) => z.strictObject({
  preset: z.literal(typographyPresets[role].map(preset => preset.id)).nullable(),
  font: z.enum(Object.keys(websiteFonts) as (keyof typeof websiteFonts)[]).nullable(),
});
const typographyBody = z.strictObject({ heading: typographyChoices("heading"), body: typographyChoices("body") });
const typographyKey = (section: string) => `typography.${section}`;

function publishedTypography(saved: Map<string, WebsiteEntry>) {
  return Object.fromEntries(Object.keys(typographySections).flatMap(section => {
    const result = typographyBody.safeParse(saved.get(typographyKey(section))?.typography);
    return result.success && hasTypographySettings(result.data) ? [[section, result.data]] : [];
  }));
}

function mediaUrl(key: string, scope: "admin" | "public") {
  return `/api/${scope}/website-content/media/${key}`;
}

export async function publishedWebsiteContent(store: WebsiteStore) {
  const rows = await store.list();
  return {
    text: Object.fromEntries(rows.flatMap(row =>
      textByKey.has(row.key) && row.th !== null && row.en !== null ? [[row.key, { th: row.th, en: row.en }]] : [])),
    media: Object.fromEntries(rows.flatMap(row =>
      mediaByKey.has(row.key) && row.filename ? [[row.key, mediaUrl(row.key, "public")]] : [])),
    typography: publishedTypography(new Map(rows.map(row => [row.key, row]))),
  };
}

export async function registerWebsiteMedia(app: FastifyInstance, store: WebsiteStore) {
  app.get<{ Params: { key: string } }>("/website-content/media/:key", async (req, reply: FastifyReply) => {
    const slot = mediaByKey.get(req.params.key);
    if (!slot) throw failure(404, "Website image not found");
    const saved = await store.image(slot.key);
    const mime = saved?.mime ?? imageTypes[slot.file.split(".").at(-1)!];
    const fallback = slot.type === "gif" ? "./website-media/" : "../site/public/media/";
    const data = saved?.data ?? await readFile(new URL(fallback + slot.file, import.meta.url));
    return reply.type(mime).header("Cache-Control", "no-store")
      .header("X-Content-Type-Options", "nosniff").send(Buffer.from(data));
  });
}

export async function registerWebsiteAdmin(app: FastifyInstance, store: WebsiteStore) {
  await registerWebsiteMedia(app, store);
  app.get("/website-content", async () => {
    const saved = new Map((await store.list()).map(row => [row.key, row]));
    const typography = publishedTypography(saved);
    return {
      text: catalog.text.map(item => {
        const row = saved.get(item.key);
        return { ...item, th: row?.th ?? item.th, en: row?.en ?? item.en, custom: Boolean(row) };
      }),
      media: catalog.media.map(slot => {
        const row = saved.get(slot.key);
        return { ...slot, filename: row?.filename ?? slot.file, url: mediaUrl(slot.key, "admin"), custom: Boolean(row) };
      }),
      typography: {
        fonts: websiteFonts,
        defaultFont: defaultWebsiteFont,
        presets: typographyPresets,
        sections: Object.entries(typographySections).map(([key, label]) => ({
          key, label, settings: typography[key] ?? defaultTypography,
        })),
      },
    };
  });
  app.put<{ Params: { section: string } }>("/website-content/typography/:section", async req => {
    const { section } = req.params;
    if (!Object.hasOwn(typographySections, section)) throw failure(404, "Website section not found");
    const value = typographyBody.parse(req.body);
    const key = typographyKey(section);
    if (hasTypographySettings(value)) await store.save(key, { typography: value });
    else await store.reset(key);
    return value;
  });
  app.put<{ Params: { key: string } }>("/website-content/:key", { bodyLimit: companyLogoBodyLimit }, async req => {
    const { key } = req.params;
    if (textByKey.has(key)) return store.save(key, textBody.parse(req.body));
    const slot = mediaByKey.get(key);
    if (!slot) throw failure(404, "Website content not found");
    const upload = mediaBody.parse(req.body);
    const image = await decodeImage(upload.data, slot.type === "gif" ? ["gif"] : ["png", "jpeg", "webp"]);
    return store.save(key, { filename: upload.filename, data: image.data, mime: imageTypes[image.format] });
  });
  app.delete<{ Params: { key: string } }>("/website-content/:key", async (req, reply) => {
    const { key } = req.params;
    if (!textByKey.has(key) && !mediaByKey.has(key)) throw failure(404, "Website content not found");
    await store.reset(key);
    return reply.code(204).send();
  });
}
