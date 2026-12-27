import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Database } from "./database.ts";
import {
  content,
  application,
  networkEdge,
  applicationStatus,
} from "./validation.ts";
import {
  listContent,
  publicSnapshot,
  saveContent,
  type ContentInput,
} from "./content.ts";
import { sqlAccess } from "./sql-access.ts";
import type { AccessStore } from "./access.ts";
import type { ResourceProjectImage, StoredProjectImage } from "./project-images.ts";
import type { WebsiteEntry, WebsiteStore } from "./website-content.ts";

export type Section = keyof typeof content;
export type Row = Record<string, unknown>;
export type Applicant = z.output<typeof application>;
export type Status = z.output<typeof applicationStatus>["status"];
export type Edge = z.output<typeof networkEdge>;
export interface Store {
  access: AccessStore;
  website: WebsiteStore;
  health(): Promise<unknown>;
  snapshot(): Promise<Row>;
  companyLogo(url: string): Promise<Uint8Array | undefined>;
  newProjectId(): string;
  projectImageIds(projectId: string): Promise<string[] | undefined>;
  projectImage(id: string, publishedOnly: boolean): Promise<StoredProjectImage | undefined>;
  list(section: Section): Promise<Row | Row[] | null>;
  peopleOptions(): Promise<Row[]>;
  save(
    section: Section,
    id: string | null,
    data: ContentInput,
    mode: "create" | "edit",
    resourceImages?: ResourceProjectImage[],
  ): Promise<Row | undefined>;
  remove(section: Section, id: string | null): Promise<boolean>;
  edges(): Promise<Row[]>;
  writeEdge(data: Edge, create: boolean): Promise<boolean>;
  removeEdge(source: string, target: string): Promise<boolean>;
  submit(data: Applicant, notice: string): Promise<unknown>;
  applications(limit: number, offset: number, status?: Status): Promise<Row[]>;
  updateApplication(
    id: string,
    status: Status,
    fields?: Omit<Applicant, "notice_acknowledged">,
  ): Promise<Row | undefined>;
  deleteApplication(id: string): Promise<boolean>;
}
export function sqlStore(db: Database): Store {
  return {
    access: sqlAccess(db),
    website: {
      async list() {
        return (await db.query<WebsiteEntry>("SELECT key,th,en,filename,mime,typography FROM website_content")).rows;
      },
      async image(key) {
        return (await db.query<{ mime: string | null; data: Uint8Array | null }>(
          "SELECT mime,data FROM website_content WHERE key=$1", [key],
        )).rows[0];
      },
      async save(key, value) {
        const values = "data" in value ? [key, null, null, value.filename, value.mime, Buffer.from(value.data), null]
          : "th" in value ? [key, value.th, value.en, null, null, null, null]
          : [key, null, null, null, null, null, JSON.stringify(value.typography)];
        const { rows } = await db.query<WebsiteEntry>(
          `INSERT INTO website_content (key,th,en,filename,mime,data,typography) VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (key) DO UPDATE SET th=$2,en=$3,filename=$4,mime=$5,data=$6,typography=$7
           RETURNING key,th,en,filename,mime,typography`, values,
        );
        return rows[0];
      },
      async reset(key) {
        await db.query("DELETE FROM website_content WHERE key=$1", [key]);
      },
    },
    health: () => db.query("SELECT 1"),
    snapshot: () => publicSnapshot(db),
    async companyLogo(url) {
      const { rows } = await db.query<{ logo_data: Uint8Array }>(
        "SELECT logo_data FROM company_profile WHERE logo_url=$1 AND logo_data IS NOT NULL", [url],
      );
      return rows[0]?.logo_data;
    },
    newProjectId: randomUUID,
    async projectImageIds(projectId) {
      const result = await db.query<{ ids: string[] }>(
        `SELECT ARRAY(SELECT image.id FROM project_images image WHERE image.project_id=p.id) AS ids
         FROM projects p WHERE p.id=$1`, [projectId],
      );
      return result.rows[0]?.ids;
    },
    async projectImage(id, publishedOnly) {
      const result = await db.query<StoredProjectImage>(
        `SELECT image.data, image.resource_file_id AS "resourceFileId"
         FROM project_images image JOIN projects p ON p.id=image.project_id
         WHERE image.id=$1 AND ($2=false OR p.published_at <= now())`,
        [id, publishedOnly],
      );
      return result.rows[0];
    },
    list: (section) => listContent(db, content[section]),
    save: (section, id, data, mode, resourceImages) =>
      saveContent(db, content[section], id, data, mode, resourceImages),
    async peopleOptions() {
      return (
        await db.query(
          "SELECT id,display_name,is_staff FROM people ORDER BY display_name,id",
        )
      ).rows;
    },
    async remove(section, id) {
      const table = content[section].table;
      return (
        (
          await db.query(
            "DELETE FROM " +
              table +
              (section === "company"
                ? " WHERE singleton RETURNING singleton"
                : " WHERE id=$1 RETURNING id"),
            section === "company" ? [] : [id],
          )
        ).rows.length > 0
      );
    },
    async edges() {
      return (
        await db.query(
          "SELECT * FROM network_edges ORDER BY source_id,target_id",
        )
      ).rows;
    },
    async writeEdge(e, create) {
      return (
        (
          await db.query(
            create
              ? "INSERT INTO network_edges(source_id,target_id,label,label_en) VALUES ($1,$2,$3,$4) RETURNING source_id"
              : "UPDATE network_edges SET label=$3,label_en=$4 WHERE source_id=$1 AND target_id=$2 RETURNING source_id",
            [e.source_id, e.target_id, e.label, e.label_en],
          )
        ).rows.length > 0
      );
    },
    async removeEdge(s, t) {
      return (
        (
          await db.query(
            "DELETE FROM network_edges WHERE source_id=$1 AND target_id=$2 RETURNING source_id",
            [s, t],
          )
        ).rows.length > 0
      );
    },
    submit: (a, notice) =>
      db.query(
        "INSERT INTO internship_applications(applicant_name,email,school,interest_area,portfolio_url,privacy_notice_version) VALUES ($1,$2,$3,$4,$5,$6)",
        [
          a.applicant_name,
          a.email,
          a.school,
          a.interest_area,
          a.portfolio_url,
          notice,
        ],
      ),
    async applications(limit, offset, status) {
      return (
        await db.query(
          "SELECT * FROM internship_applications " +
            (status ? "WHERE status=$3 " : "") +
            "ORDER BY submitted_at DESC,id DESC LIMIT $1 OFFSET $2",
          status ? [limit, offset, status] : [limit, offset],
        )
      ).rows;
    },
    async updateApplication(id, status, fields) {
      const extra = fields
        ? ",applicant_name=$3,email=$4,school=$5,interest_area=$6,portfolio_url=$7"
        : "";
      return (
        await db.query(
          "UPDATE internship_applications SET status=$2,status_changed_at=CASE WHEN status<>$2 THEN now() ELSE status_changed_at END" +
            extra +
            " WHERE id=$1 RETURNING *",
          fields
            ? [
                id,
                status,
                fields.applicant_name,
                fields.email,
                fields.school,
                fields.interest_area,
                fields.portfolio_url,
              ]
            : [id, status],
        )
      ).rows[0];
    },
    async deleteApplication(id) {
      return (
        (
          await db.query(
            "DELETE FROM internship_applications WHERE id=$1 RETURNING id",
            [id],
          )
        ).rows.length > 0
      );
    },
  };
}
