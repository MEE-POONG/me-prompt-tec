import { z } from "zod";
import { imageUploads, projectBlocks, projectImageUrl } from "./project-images.ts";
import { companyLogoUpload, companyLogoUrl } from "./company-logo.ts";

const required = (limit: number) => z.string().trim().min(1).max(limit);
const optional = (limit: number) => z.string().trim().max(limit).default("");
const webUrl = z.url({ protocol: /^https?$/ }).max(2000).nullable().default(null);
export const id = z.union([z.uuid(), z.string().regex(/^[a-f\d]{24}$/i)]);
const profile = {
  slug: z.string().max(100).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  display_order: z.int32().default(0),
};
const publication = { published: z.boolean().default(false) };
const translated = (fields: Record<string, number>) => z.strictObject(Object.fromEntries(
  Object.entries(fields).map(([name, limit]) => [name, optional(limit)]),
)).optional();
const membership = z.array(z.strictObject({ person_id: id, role: optional(160), role_en: optional(160) }))
  .max(100)
  .refine((items) => new Set(items.map((item) => item.person_id)).size === items.length);

export type Member = z.output<typeof membership>[number];
export interface ContentCollection {
  table: string;
  membership?: readonly [table: string, foreignKey: string, field: "contributors" | "members"];
}

export const content = {
  company: {
    table: "company_profile",
    body: z.strictObject({
      name: required(160), headline: optional(240), headline_accent: optional(120), summary: required(500),
      description: optional(10000), logo_url: z.union([companyLogoUrl, webUrl]), logo_alt: optional(160),
      logo_upload: companyLogoUpload.optional(),
      contact_email: z.string().trim().max(254).pipe(z.union([z.literal(""), z.email()])).default(""),
      contact_phone: optional(80), contact_address: optional(1200), contact_url: webUrl,
      english: translated({ name: 160, headline: 240, headline_accent: 120, summary: 500, description: 10000, contact_address: 1200, logo_alt: 160 }),
    }),
  },
  people: {
    table: "people",
    body: z.strictObject({
      ...profile, ...publication, display_name: required(160), title: optional(160),
      biography: optional(10000), photo_url: webUrl, photo_alt: optional(160),
      is_staff: z.boolean().default(false),
      english: translated({ display_name: 160, title: 160, biography: 10000, photo_alt: 160 }),
    }),
  },
  projects: {
    table: "projects",
    membership: ["project_contributors", "project_id", "contributors"] as const,
    body: z.strictObject({
      ...profile, ...publication, title: required(200), summary: optional(500),
      description: optional(20000), cover_url: projectImageUrl.nullable().default(null), cover_alt: optional(160), project_url: webUrl,
      content_blocks: projectBlocks.optional(), image_uploads: imageUploads.optional(),
      featured: z.boolean().default(false), contributors: membership.default([]),
      english: translated({ title: 200, summary: 500, description: 20000, cover_alt: 160 }),
    }),
  },
  cohorts: {
    table: "internship_cohorts",
    membership: ["internship_cohort_members", "cohort_id", "members"] as const,
    body: z.strictObject({
      slug: profile.slug, ...publication, name: required(160), description: optional(10000),
      starts_on: z.iso.date(), ends_on: z.iso.date().nullable().default(null),
      members: membership.default([]),
      english: translated({ name: 160, description: 10000 }),
    }).refine((item) => !item.ends_on || item.ends_on >= item.starts_on),
  },
  partners: {
    table: "partners",
    body: z.strictObject({
      ...publication, name: required(200), logo_url: webUrl, logo_alt: optional(160),
      website_url: webUrl, description: optional(500), display_order: profile.display_order,
      english: translated({ name: 200, logo_alt: 160, description: 500 }),
    }),
  },
  services: {
    table: "services",
    body: z.strictObject({
      ...publication, name: required(160), description: optional(1200), website_url: webUrl,
      icon: z.enum(["web", "systems", "integration", "support"]).default("web"),
      display_order: profile.display_order, english: translated({ name: 160, description: 1200 }),
    }),
  },
  "network-nodes": {
    table: "network_nodes",
    body: z.strictObject({
      ...publication, name: required(160), description: optional(500),
      website_url: webUrl, display_order: profile.display_order,
      english: translated({ name: 160, description: 500 }),
    }),
  },
};

export const networkEdge = z.strictObject({ source_id: id, target_id: id, label: optional(160), label_en: optional(160) })
  .refine((edge) => edge.source_id !== edge.target_id);
export const application = z.strictObject({
  applicant_name: required(160), email: z.string().trim().max(254).pipe(z.email()),
  school: required(200), interest_area: required(160), portfolio_url: webUrl,
  notice_acknowledged: z.literal(true),
});
export const applicationStatus = z.strictObject({
  status: z.enum(["received", "reviewing", "accepted", "closed"]),
});
