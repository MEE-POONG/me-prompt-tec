import type { Database } from "./database.ts";
import type { ContentCollection, Member, content } from "./validation.ts";
import type { output } from "zod";
import { imageChanges, type ProjectUpload } from "./project-images.ts";

export type ContentInput = output<(typeof content)[keyof typeof content]["body"]> & {
  published?: boolean;
  contributors?: Member[];
  members?: Member[];
  image_uploads?: ProjectUpload[];
};

export async function publicSnapshot(db: Database) {
  const { rows: [snapshot] } = await db.query(`
    SELECT
      (SELECT to_jsonb(company) - 'singleton' FROM company_profile AS company) AS company,
      (SELECT coalesce(jsonb_agg(project ORDER BY display_order, published_at DESC, id), '[]')
        FROM public_projects AS project) AS projects,
      (SELECT coalesce(jsonb_agg(person ORDER BY display_order, display_name, id), '[]')
        FROM public_people AS person) AS people,
      (SELECT coalesce(jsonb_agg(item ORDER BY display_order, person_id), '[]')
        FROM public_project_contributors AS item) AS contributors,
      (SELECT coalesce(jsonb_agg(item ORDER BY starts_on DESC, id), '[]')
        FROM public_internship_cohorts AS item) AS cohorts,
      (SELECT id FROM public_latest_internship_cohort) AS latest_cohort_id,
      (SELECT coalesce(jsonb_agg(item ORDER BY display_order, person_id), '[]')
        FROM public_cohort_members AS item) AS cohort_members,
      (SELECT coalesce(jsonb_agg(item ORDER BY display_order, id), '[]')
        FROM public_partners AS item) AS partners,
      (SELECT coalesce(jsonb_agg(item ORDER BY display_order, id), '[]')
        FROM public_services AS item) AS services,
      (SELECT coalesce(jsonb_agg(item ORDER BY display_order, id), '[]')
        FROM public_network_nodes AS item) AS network_nodes,
      (SELECT coalesce(jsonb_agg(item ORDER BY source_id, target_id), '[]')
        FROM public_network_edges AS item) AS network_edges
  `);
  return snapshot;
}

// Table and column names below come from fixed collection definitions and parsed schemas.
export async function saveContent(db: Database, collection: ContentCollection, itemId: string | null, input: ContentInput, mode?: "create" | "edit") {
  const { table, membership } = collection;
  const { published, image_uploads = [], ...fields } = input;
  const links = membership ? fields[membership[2]] ?? [] : [];
  if (membership) delete fields[membership[2]];
  const names = Object.keys(fields);
  const values = Object.entries(fields).map(([name, value]) => name === "english" || name === "content_blocks" ? JSON.stringify(value) : value);
  const bindings = names.map((_, index) => `$${index + 1}`);
  const updates = names.map((name, index) => `${name} = ${bindings[index]}`).join(", ");
  const publishBinding = `$${values.length + 1}`;

  return db.transaction(async (tx) => {
    let result;
    if (table === "company_profile" && mode === "edit") {
      result = await tx.query(`UPDATE company_profile SET ${updates}, updated_at=now() RETURNING *`, values);
    } else if (table === "company_profile" && mode === "create") {
      result = await tx.query(`INSERT INTO company_profile (${names}) VALUES (${bindings}) RETURNING *`, values);
    } else if (table === "company_profile") {
      result = await tx.query(`
        INSERT INTO company_profile (${names}) VALUES (${bindings})
        ON CONFLICT (singleton) DO UPDATE SET ${updates}, updated_at = now()
        RETURNING *
      `, values);
    } else if (itemId) {
      result = await tx.query(`
        UPDATE ${table}
        SET ${updates}, updated_at = now(),
          published_at = CASE WHEN ${publishBinding} THEN coalesce(published_at, now()) ELSE NULL END
        WHERE id = $${values.length + 2} RETURNING *
      `, [...values, published, itemId]);
    } else {
      result = await tx.query(`
        INSERT INTO ${table} (${names}, published_at)
        VALUES (${bindings}, CASE WHEN ${publishBinding} THEN now() ELSE NULL END) RETURNING *
      `, [...values, published]);
    }

    const [item] = result.rows;
    if (item && table === "projects") {
      const existing = await tx.query<{ id: string }>("SELECT id FROM project_images WHERE project_id=$1", [item.id]);
      const removed = imageChanges(item, existing.rows.map(row => row.id), image_uploads);
      for (const file of image_uploads) {
        await tx.query("INSERT INTO project_images(id, project_id, data) VALUES ($1,$2,$3)", [file.id, item.id, file.data]);
      }
      if (removed.length) await tx.query("DELETE FROM project_images WHERE project_id=$1 AND id=ANY($2::uuid[])", [item.id, removed]);
    }
    if (item && membership) {
      const [table, foreignKey, field] = membership;
      await tx.query(`DELETE FROM ${table} WHERE ${foreignKey} = $1`, [item.id]);
      if (links.length) {
        await tx.query(`
          INSERT INTO ${table} (${foreignKey}, person_id, role, role_en, display_order)
          SELECT $1, link.person_id, link.role, link.role_en, link.display_order
          FROM jsonb_to_recordset($2::jsonb) AS link(person_id uuid, role text, role_en text, display_order integer)
        `, [item.id, JSON.stringify(links.map((link, display_order) => ({ ...link, display_order })))]);
      }
      item[field] = links;
    }
    return item;
  });
}

export async function listContent(db: Database, { table, membership }: ContentCollection) {
  if (table === "company_profile") {
    const { rows } = await db.query("SELECT * FROM company_profile");
    return rows[0] ?? null;
  }
  if (!membership) {
    const { rows } = await db.query(`SELECT * FROM ${table} ORDER BY updated_at DESC, id`);
    return rows;
  }

  const [linkTable, foreignKey, field] = membership;
  const { rows } = await db.query(`
    SELECT item.*, coalesce(link.membership, '[]') AS ${field}
    FROM ${table} AS item
    LEFT JOIN (
      SELECT ${foreignKey}, jsonb_agg(
        jsonb_build_object('person_id', person_id, 'role', role, 'role_en', role_en) ORDER BY display_order, person_id
      ) AS membership
      FROM ${linkTable} GROUP BY ${foreignKey}
    ) AS link ON link.${foreignKey} = item.id
    ORDER BY item.updated_at DESC, item.id
  `);
  return rows;
}
