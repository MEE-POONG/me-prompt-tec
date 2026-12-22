import { Buffer } from "node:buffer";
import { z } from "zod";
import { failure } from "./access.ts";
import type { ContentInput } from "./content.ts";
import { imageChanges, type ProjectUpload, type ResourceProjectImage } from "./project-images.ts";
import type { Store } from "./store.ts";

const filesUrl = "https://resource.me-prompt-technology.com/api/v1/files/";
const fileId = z.string().regex(/^[a-f0-9]{24}$/);
const uploadResponse = z.object({ file: z.object({
  id: fileId,
  visibility: z.literal("PRIVATE"),
  storageProvider: z.enum(["CLOUDFLARE_R2", "LOCAL_PRIVATE"]),
  mimeType: z.literal("image/webp"),
}) });
const maxImageBytes = 5 * 1024 * 1024;
const cacheLimit = 32 * 1024 * 1024;
const cacheLifetime = 5 * 60 * 1000;

export class ResourceImageError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly reference?: string;

  constructor(statusCode: number, code: string, reference?: string) {
    super(code);
    this.statusCode = statusCode;
    this.code = code;
    this.reference = reference;
  }
}

export type ResourceImages = ReturnType<typeof resourceImages>;
export function resourceImages(settings: { [key: string]: string | undefined }, send: typeof fetch = fetch) {
  const apiKey = settings.ME_RESOURCE_API_KEY?.trim();
  const projectCode = settings.ME_RESOURCE_PROJECT_CODE?.trim().toUpperCase();
  const cache = new Map<string, { data: Buffer; expires: number }>();
  const downloads = new Map<string, Promise<Buffer>>();
  let cacheBytes = 0;

  function headers(requestId?: string) {
    if (!apiKey || !projectCode) throw new ResourceImageError(503, "RESOURCE_NOT_CONFIGURED");
    return { "x-api-key": apiKey, "x-project-code": projectCode, ...(requestId ? { "x-request-id": requestId } : {}) };
  }

  async function download(id: string) {
    const auth = headers();
    try {
      const response = await send(filesUrl + fileId.parse(id) + "/content", {
        headers: auth, redirect: "error", signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok || response.headers.get("content-type") !== "image/webp") {
        await response.body?.cancel();
        if (response.status === 404) throw new ResourceImageError(404, "RESOURCE_IMAGE_MISSING");
        throw new ResourceImageError(502, "RESOURCE_IMAGE_UNAVAILABLE");
      }
      const data = Buffer.from(await response.arrayBuffer());
      if (!data.length || data.length > maxImageBytes) throw new ResourceImageError(502, "RESOURCE_IMAGE_UNAVAILABLE");
      while (cacheBytes + data.length > cacheLimit) {
        const oldest = cache.entries().next().value;
        if (!oldest) break;
        cache.delete(oldest[0]);
        cacheBytes -= oldest[1].data.length;
      }
      cache.set(id, { data, expires: Date.now() + cacheLifetime });
      cacheBytes += data.length;
      return data;
    } catch (error) {
      if (error instanceof ResourceImageError) throw error;
      throw new ResourceImageError(502, "RESOURCE_IMAGE_UNAVAILABLE");
    }
  }

  return {
    async upload(image: ProjectUpload, projectId: string, fieldName: string, signal: AbortSignal): Promise<ResourceProjectImage> {
      const auth = headers(image.id);
      if (image.data.length > maxImageBytes) throw new ResourceImageError(413, "RESOURCE_IMAGE_TOO_LARGE");
      const form = new FormData();
      form.set("projectCode", projectCode!);
      form.set("modelName", "Project");
      form.set("recordId", projectId);
      form.set("fieldName", fieldName);
      form.set("visibility", "PRIVATE");
      form.set("file", new File([new Uint8Array(image.data)], image.id + ".webp", { type: "image/webp" }));
      try {
        const response = await send(filesUrl + "upload", {
          method: "POST", headers: auth, body: form, redirect: "error", signal,
        });
        if (response.status !== 201) {
          await response.body?.cancel();
          if (response.status === 413) throw new ResourceImageError(413, "RESOURCE_IMAGE_TOO_LARGE");
          if ([400, 415, 422].includes(response.status)) throw new ResourceImageError(422, "RESOURCE_IMAGE_REJECTED");
          if ([401, 403, 429, 503].includes(response.status)) throw new ResourceImageError(503, "RESOURCE_UPLOAD_UNAVAILABLE");
          throw new ResourceImageError(502, "RESOURCE_UPLOAD_UNCONFIRMED", image.id);
        }
        const parsed = uploadResponse.safeParse(await response.json());
        if (!parsed.success) throw new ResourceImageError(502, "RESOURCE_UPLOAD_UNCONFIRMED", image.id);
        return { id: image.id, resourceFileId: parsed.data.file.id };
      } catch (error) {
        if (error instanceof ResourceImageError) throw error;
        throw new ResourceImageError(502, "RESOURCE_UPLOAD_UNCONFIRMED", image.id);
      }
    },
    read(id: string): Promise<Buffer> {
      const cached = cache.get(id);
      if (cached && cached.expires > Date.now()) return Promise.resolve(cached.data);
      if (cached) {
        cache.delete(id);
        cacheBytes -= cached.data.length;
      }
      const current = downloads.get(id);
      if (current) return current;
      const pending = download(id).finally(() => downloads.delete(id));
      downloads.set(id, pending);
      return pending;
    },
    async remove(id: string) {
      const response = await send(filesUrl + fileId.parse(id), {
        method: "DELETE", headers: headers(), redirect: "error", signal: AbortSignal.timeout(8_000),
      });
      if (response.status === 404) {
        await response.body?.cancel();
        return;
      }
      const body = await response.json();
      if (!response.ok || body?.success !== true || body?.data?.status !== "DELETED")
        throw new Error("Resource did not confirm file removal");
    },
  };
}

export async function saveResourceProject(
  store: Store, resource: ResourceImages, itemId: string | null, input: ContentInput,
  reportCleanup: (image: ResourceProjectImage) => void,
) {
  const { image_uploads: uploads = [], ...fields } = input;
  if (!uploads.length) return store.save("projects", itemId, fields, itemId ? "edit" : "create");
  const projectId = itemId ?? store.newProjectId();
  const existing = itemId ? await store.projectImageIds(itemId) : [];
  if (!existing) throw failure(404, "Record not found");
  const cover = "cover_url" in fields ? fields.cover_url : null;
  const blocks = "content_blocks" in fields ? fields.content_blocks : undefined;
  imageChanges({ cover_url: cover, content_blocks: blocks }, existing, uploads);

  const uploaded: ResourceProjectImage[] = [];
  const signal = AbortSignal.timeout(25_000);
  try {
    // Wait for every result in the batch so cleanup accounts for each confirmed upload.
    for (let offset = 0; offset < uploads.length; offset += 4) {
      const results = await Promise.allSettled(uploads.slice(offset, offset + 4).map(image =>
        resource.upload(image, projectId, cover === "/api/public/project-images/" + image.id ? "cover_url" : "content_blocks." + image.id, signal)
      ));
      for (const result of results) if (result.status === "fulfilled") uploaded.push(result.value);
      const failed = results.find(result => result.status === "rejected");
      if (failed) throw failed.reason;
    }
    const saved = await store.save("projects", projectId, fields, itemId ? "edit" : "create", uploaded);
    if (!saved) throw failure(404, "Record not found");
    return saved;
  } catch (error) {
    await Promise.all(uploaded.map(async image => {
      try {
        // A commit can succeed even if its acknowledgement is lost.
        const attached = await store.projectImage(image.id, false);
        if (attached?.resourceFileId !== image.resourceFileId) await resource.remove(image.resourceFileId);
      } catch {
        reportCleanup(image);
      }
    }));
    throw error;
  }
}
