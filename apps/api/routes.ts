import type { FastifyInstance, FastifyReply } from "fastify";
import type { Store, Section } from "./store.ts";
import { z } from "zod";
import {
  application,
  applicationStatus,
  content,
  id,
  networkEdge,
} from "./validation.ts";
import { failure } from "./access.ts";
import type { ContentInput } from "./content.ts";
import { ResourceImageError, saveResourceProject, type ResourceImages } from "./resource-images.ts";
import { companyLogoBodyLimit, companyLogoFile, companyLogoPrefix } from "./company-logo.ts";
import { publishedWebsiteContent, registerWebsiteAdmin, registerWebsiteMedia } from "./website-content.ts";

type Options = { store: Store; noticeVersion?: string; resource?: ResourceImages };
async function sendCompanyLogo(store: Store, file: string, reply: FastifyReply) {
  const name = companyLogoFile.parse(file);
  const data = await store.companyLogo(companyLogoPrefix + name);
  if (!data) throw failure(404, "Logo not found");
  return reply.type(name.endsWith(".gif") ? "image/gif" : "image/png")
    .header("Cache-Control", "no-store").header("X-Content-Type-Options", "nosniff").send(Buffer.from(data));
}

async function sendProjectImage(store: Store, resource: ResourceImages | undefined, id: string, publishedOnly: boolean, reply: FastifyReply) {
  const image = await store.projectImage(z.uuid().parse(id), publishedOnly);
  if (!image) throw failure(404, "Image not found");
  if (!image.data && !resource) throw new ResourceImageError(503, "RESOURCE_NOT_CONFIGURED");
  const data = image.data ?? await resource!.read(image.resourceFileId!);
  return reply.type("image/webp").header("Cache-Control", "no-store").header("X-Content-Type-Options", "nosniff").send(Buffer.from(data));
}
export async function publicRoutes(
  app: FastifyInstance,
  { store, noticeVersion, resource }: Options,
) {
  await registerWebsiteMedia(app, store.website);
  app.get<{ Params: { file: string } }>("/company/logo/:file", (req, reply) => sendCompanyLogo(store, req.params.file, reply));
  app.get<{ Params: { id: string } }>("/project-images/:id", (req, reply) => sendProjectImage(store, resource, req.params.id, true, reply));
  app.get("/site", async () => {
    const [snapshot, website_content] = await Promise.all([store.snapshot(), publishedWebsiteContent(store.website)]);
    return { ...snapshot, website_content, applications_open: Boolean(noticeVersion) };
  });
  app.post(
    "/internship-applications",
    { config: { rateLimit: { max: 8, timeWindow: "10 minutes" } } },
    async (req, reply) => {
      if (!noticeVersion)
        throw failure(503, "Applications are currently closed");
      await store.submit(application.parse(req.body), noticeVersion);
      return reply.code(201).send({ received: true });
    },
  );
}
export async function adminRoutes(
  app: FastifyInstance,
  { store, noticeVersion, resource }: Options,
) {
  await registerWebsiteAdmin(app, store.website);
  app.get<{ Params: { file: string } }>("/company/logo/:file", (req, reply) => sendCompanyLogo(store, req.params.file, reply));
  app.get<{ Params: { id: string } }>("/projects/images/:id", (req, reply) => sendProjectImage(store, resource, req.params.id, false, reply));
  for (const section of Object.keys(content) as Section[]) {
    const path = "/" + section;
    const single = section === "company";
    const itemPath = single ? path : path + "/:id";
    const parse = (body: unknown) => content[section].body.parseAsync(body);
    const options = section === "projects" ? { bodyLimit: 18 * 1024 * 1024 }
      : single ? { bodyLimit: companyLogoBodyLimit } : {};
    const save = (itemId: string | null, input: ContentInput, mode: "create" | "edit", log: typeof app.log) =>
      section === "projects" && resource
        ? saveResourceProject(store, resource, itemId, input, image => log.warn(image, "Resource image cleanup needs review"))
        : store.save(section, itemId, input, mode);
    app.get(path, async () => store.list(section));
    app.post(path, options, async (req, reply) =>
      reply
        .code(201)
        .send(await save(null, await parse(req.body), "create", req.log)),
    );
    app.put<{ Params: { id: string } }>(itemPath, options, async (req) => {
      const saved = await save(
        single ? null : id.parse(req.params.id),
        await parse(req.body),
        "edit",
        req.log,
      );
      if (!saved) throw failure(404, "Record not found");
      return saved;
    });
    app.delete<{ Params: { id: string } }>(itemPath, async (req, reply) => {
      if (
        !(await store.remove(section, single ? null : id.parse(req.params.id)))
      )
        throw failure(404, "Record not found");
      return reply.code(204).send();
    });
    if (section === "projects" || section === "cohorts")
      app.get(path + "/people-options", async () => store.peopleOptions());
  }
  app.get("/network-edges", async () => store.edges());
  for (const create of [true, false]) {
    app.route({
      method: create ? "POST" : "PUT",
      url: "/network-edges",
      handler: async (req, reply) => {
        if (!(await store.writeEdge(networkEdge.parse(req.body), create)))
          throw failure(404, "Edge not found");
        return reply.code(create ? 201 : 200).send({ saved: true });
      },
    });
  }
  app.delete<{ Params: { source: string; target: string } }>(
    "/network-edges/:source/:target",
    async (req, reply) => {
      if (
        !(await store.removeEdge(
          id.parse(req.params.source),
          id.parse(req.params.target),
        ))
      )
        throw failure(404, "Edge not found");
      return reply.code(204).send();
    },
  );
  const inbox = z.strictObject({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(1000000).default(0),
    status: applicationStatus.shape.status.optional(),
  });
  app.get("/internship-applications", async (req) => {
    const { limit, offset, status } = inbox.parse(req.query);
    const rows = await store.applications(limit + 1, offset, status);
    return {
      items: rows.slice(0, limit),
      next_offset: rows.length > limit ? offset + limit : null,
    };
  });
  app.post("/internship-applications", async (req, reply) => {
    if (!noticeVersion)
      throw failure(409, "Application notice is not configured");
    await store.submit(application.parse(req.body), noticeVersion);
    return reply.code(201).send({ received: true });
  });
  app.patch<{ Params: { id: string } }>(
    "/internship-applications/:id",
    async (req) => {
      const { status, fields } = applicationStatus
        .extend({
          fields: application.omit({ notice_acknowledged: true }).optional(),
        })
        .parse(req.body);
      const saved = await store.updateApplication(
        id.parse(req.params.id),
        status,
        fields,
      );
      if (!saved) throw failure(404, "Application not found");
      return saved;
    },
  );
  app.delete<{ Params: { id: string } }>(
    "/internship-applications/:id",
    async (req, reply) => {
      if (!(await store.deleteApplication(id.parse(req.params.id))))
        throw failure(404, "Application not found");
      return reply.code(204).send();
    },
  );
}
