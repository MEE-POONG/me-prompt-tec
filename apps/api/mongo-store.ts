import { randomBytes } from "node:crypto";
import { PrismaClient, type Prisma } from "@prisma/client";
import { mongoAccess } from "./mongo-access.ts";
import type { Section, Store, Row } from "./store.ts";
import { failure } from "./access.ts";
import { imageChanges } from "./project-images.ts";
import { companyLogoFields } from "./company-logo.ts";

const models = {
  company: "companyProfile",
  projects: "project",
  people: "person",
  cohorts: "internshipCohort",
  services: "service",
  partners: "partner",
  "network-nodes": "networkNode",
} as const;
const omitLogo = { omit: { logoData: true } } as const;
type Client = Prisma.TransactionClient;
type CommonModel = {
  findMany(args: Row): Promise<Row[]>;
  findUnique(args: Row): Promise<Row | null>;
  create(args: Row): Promise<Row>;
  update(args: Row): Promise<Row>;
  delete(args: Row): Promise<Row>;
};
// The validated collection schema controls writable fields. Prisma delegates have separate overloads per model.
function model(db: Client, section: Section): CommonModel {
  return db[models[section]] as unknown as CommonModel;
}
function apiRow(record: Row): Row {
  const row: Row = {};
  for (const [key, value] of Object.entries(record)) {
    if (key === "relationRevision") continue;
    const name = key.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
    if (value instanceof Date && (key === "startsOn" || key === "endsOn"))
      row[name] = value.toISOString().slice(0, 10);
    else if (
      Array.isArray(value) &&
      (key === "members" || key === "contributors")
    )
      row[name] = value.map(apiRow);
    else row[name] = value;
  }
  return row;
}
function toModel(fields: Row): Row {
  return Object.fromEntries(
    Object.entries(fields).map(([key, val]) => [
      key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()),
      (key === "starts_on" || key === "ends_on") && typeof val === "string"
        ? new Date(val + "T00:00:00Z")
        : val,
    ]),
  );
}
const memberSelect = {
  select: { personId: true, role: true, roleEn: true },
  orderBy: [{ displayOrder: "asc" }, { personId: "asc" }],
} as const;
function listArgs(section: Section) {
  const relation =
    section === "projects"
      ? "contributors"
      : section === "cohorts"
        ? "members"
        : null;
  return relation ? { include: { [relation]: memberSelect } } : {};
}
export function mongoStore(db: PrismaClient): Store {
  return {
    access: mongoAccess(db),
    website: {
      list: () => db.websiteContent.findMany({ omit: { data: true } }),
      async image(key) {
        return (await db.websiteContent.findUnique({ where: { key }, select: { mime: true, data: true } })) ?? undefined;
      },
      save(key, value) {
        return db.websiteContent.upsert({ where: { key }, create: { key, ...value }, update: value, omit: { data: true } });
      },
      async reset(key) {
        await db.websiteContent.deleteMany({ where: { key } });
      },
    },
    health: () => db.$runCommandRaw({ ping: 1 }),
    async companyLogo(url) {
      const company = await db.companyProfile.findUnique({
        where: { id: "company", logoUrl: url },
        select: { logoData: true },
      });
      return company?.logoData ?? undefined;
    },
    newProjectId: () => randomBytes(12).toString("hex"),
    async projectImageIds(projectId) {
      const project = await db.project.findUnique({
        where: { id: projectId },
        select: { images: { select: { id: true } } },
      });
      return project?.images.map(image => image.id);
    },
    async projectImage(id, publishedOnly) {
      const result = await db.projectImage.findFirst({
        where: { id, ...(publishedOnly ? { project: { publishedAt: { not: null, lte: new Date() } } } : {}) },
        select: { data: true, resourceFileId: true },
      });
      return result ?? undefined;
    },
    async list(section) {
      if (section === "company") {
        const row = await db.companyProfile.findUnique({
          where: { id: "company" },
          ...omitLogo,
        });
        return row ? apiRow(row) : null;
      }
      return (
        await model(db, section).findMany({
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          ...listArgs(section),
        })
      ).map(apiRow);
    },
    async peopleOptions() {
      return (
        await db.person.findMany({
          select: { id: true, displayName: true, isStaff: true },
          orderBy: { displayName: "asc" },
        })
      ).map(apiRow);
    },
    save(section, id, input, mode, resourceImages = []) {
      return db.$transaction(async (tx) => {
        const { published, members, contributors, image_uploads = [], logo_upload, ...rest } = input;
        const logo = section === "company" && "logo_url" in rest ? companyLogoFields(rest.logo_url, logo_upload) : null;
        const data = toModel({ ...rest, ...logo });
        const projection = section === "company" ? omitLogo : {};
        const key = section === "company" ? "company" : id;
        const current =
          mode === "edit" && key
            ? await model(tx, section).findUnique({ where: { id: key }, ...projection })
            : null;
        if (mode === "edit" && !current) return undefined;
        if (logo && !("logo_data" in logo) && current?.logoUrl !== logo.logo_url)
          throw failure(409, "Logo is no longer available");
        if (section !== "company")
          data.publishedAt = published
            ? (current?.publishedAt ?? new Date())
            : null;
        if (section === "company" && mode === "create") data.id = "company";
        if (section === "projects" && mode === "create" && id) data.id = id;
        const row =
          mode === "create"
            ? await model(tx, section).create({ data, ...projection })
            : await model(tx, section).update({ where: { id: key }, data, ...projection });
        const parentId = String(row.id);
        if (section === "projects") {
          const images = await tx.projectImage.findMany({ where: { projectId: parentId }, select: { id: true } });
          const uploads = [...image_uploads, ...resourceImages];
          const removed = imageChanges(apiRow(row), images.map(image => image.id), uploads);
          if (uploads.length) await tx.projectImage.createMany({ data: uploads.map(file => ({ ...file, projectId: parentId })) });
          if (removed.length) await tx.projectImage.deleteMany({ where: { projectId: parentId, id: { in: removed } } });
        }
        const links = contributors ?? members;
        if (links) {
          const ids = links.map((link) => link.person_id);
          if (
            ids.length &&
            (
              await tx.person.updateMany({
                where: { id: { in: ids } },
                data: { relationRevision: { increment: 1 } },
              })
            ).count !== ids.length
          )
            throw failure(409, "A selected person no longer exists");
          const records = links.map((link, displayOrder) => ({
            personId: link.person_id,
            role: link.role,
            roleEn: link.role_en,
            displayOrder,
          }));
          if (section === "projects") {
            await tx.projectContributor.deleteMany({
              where: { projectId: parentId },
            });
            if (records.length)
              await tx.projectContributor.createMany({
                data: records.map((r) => ({ ...r, projectId: parentId })),
              });
          } else {
            await tx.internshipCohortMember.deleteMany({
              where: { cohortId: parentId },
            });
            if (records.length)
              await tx.internshipCohortMember.createMany({
                data: records.map((r) => ({ ...r, cohortId: parentId })),
              });
          }
          row[section === "projects" ? "contributors" : "members"] = links;
        }
        return apiRow(row);
      });
    },
    async remove(section, id) {
      await model(db, section).delete({
        where: { id: section === "company" ? "company" : id },
      });
      return true;
    },
    async edges() {
      return (
        await db.networkEdge.findMany({
          orderBy: [{ sourceId: "asc" }, { targetId: "asc" }],
        })
      ).map(apiRow);
    },
    writeEdge(e, create) {
      return db.$transaction(async (tx) => {
        const pair = { sourceId: e.source_id, targetId: e.target_id },
          labels = { label: e.label, labelEn: e.label_en };
        if (!create)
          return (
            (await tx.networkEdge.updateMany({ where: pair, data: labels }))
              .count > 0
          );
        const nodes = await tx.networkNode.updateMany({
          where: { id: { in: [pair.sourceId, pair.targetId] } },
          data: { relationRevision: { increment: 1 } },
        });
        if (nodes.count !== 2) throw failure(409, "Node no longer exists");
        await tx.networkEdge.create({ data: { ...pair, ...labels } });
        return true;
      });
    },
    async removeEdge(sourceId, targetId) {
      return (
        (await db.networkEdge.deleteMany({ where: { sourceId, targetId } }))
          .count > 0
      );
    },
    submit: (a, notice) =>
      db.internshipApplication.create({
        data: {
          applicantName: a.applicant_name,
          email: a.email,
          school: a.school,
          interestArea: a.interest_area,
          portfolioUrl: a.portfolio_url,
          privacyNoticeVersion: notice,
        },
      }),
    async applications(take, skip, status) {
      return (
        await db.internshipApplication.findMany({
          where: { status },
          take,
          skip,
          orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
        })
      ).map(apiRow);
    },
    updateApplication(id, status, fields) {
      return db.$transaction(async (tx) => {
        const old = await tx.internshipApplication.findUnique({
          where: { id },
        });
        if (!old) return undefined;
        return apiRow(
          await tx.internshipApplication.update({
            where: { id },
            data: {
              ...(fields ? toModel(fields) : {}),
              status,
              statusChangedAt:
                old.status === status ? old.statusChangedAt : new Date(),
            },
          }),
        );
      });
    },
    async deleteApplication(id) {
      return (
        (await db.internshipApplication.deleteMany({ where: { id } })).count > 0
      );
    },
    snapshot() {
      return db.$transaction(async (tx) => {
        const now = new Date(),
          published = { publishedAt: { not: null, isSet: true, lte: now } };
        const ordered = [{ displayOrder: "asc" }, { id: "asc" }] as const;
        const many = (section: Section, orderBy: unknown) =>
          model(tx, section).findMany({ where: published, orderBy });
        const [company, projects, people, cohorts, partners, services, nodes] =
          await Promise.all([
            tx.companyProfile.findUnique({ where: { id: "company" }, ...omitLogo }),
            many("projects", [
              { displayOrder: "asc" },
              { publishedAt: "desc" },
              { id: "asc" },
            ]),
            many("people", [
              { displayOrder: "asc" },
              { displayName: "asc" },
              { id: "asc" },
            ]),
            many("cohorts", [{ startsOn: "desc" }, { id: "asc" }]),
            many("partners", ordered),
            many("services", ordered),
            many("network-nodes", ordered),
          ]);
        const ids = (rows: Row[]) => rows.map((r) => String(r.id));
        const persons = { in: ids(people) },
          endpoints = { in: ids(nodes) };
        const [contributors, members, edges] = await Promise.all([
          tx.projectContributor.findMany({
            where: { projectId: { in: ids(projects) }, personId: persons },
            orderBy: [{ displayOrder: "asc" }, { personId: "asc" }],
          }),
          tx.internshipCohortMember.findMany({
            where: { cohortId: { in: ids(cohorts) }, personId: persons },
            orderBy: [{ displayOrder: "asc" }, { personId: "asc" }],
          }),
          tx.networkEdge.findMany({
            where: { sourceId: endpoints, targetId: endpoints },
            orderBy: [{ sourceId: "asc" }, { targetId: "asc" }],
          }),
        ]);
        return {
          company: company ? apiRow(company) : null,
          projects: projects.map(apiRow),
          people: people.map(apiRow),
          cohorts: cohorts.map(apiRow),
          latest_cohort_id:
            cohorts.find((c) => c.startsOn instanceof Date && c.startsOn <= now)
              ?.id ?? null,
          contributors: contributors.map(apiRow),
          cohort_members: members.map(apiRow),
          partners: partners.map(apiRow),
          services: services.map(apiRow),
          network_nodes: nodes.map(apiRow),
          network_edges: edges.map(apiRow),
        };
      });
    },
  };
}
