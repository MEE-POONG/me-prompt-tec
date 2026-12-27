import type { Database } from "../apps/api/database.ts";

const copy = {
  projects: {
    "demo-portal": { title: "Sample · Company portal", summary: "A sample website bringing internal information and services together.", description: "Sample project showing how project pages link to contributors and their portfolios.", cover_alt: "Laptop on a desk" },
    "demo-platform": { title: "Sample · Service management", summary: "A sample admin tool for managing services and integrations.", description: "Sample project showing the relationship between a project and its development team.", cover_alt: "Blue server racks" },
  },
  people: {
    "example-developer": { display_name: "Sample developer", title: "Web development" },
    "example-systems": { display_name: "Sample systems team", title: "Systems operations" },
    "example-intern-web": { display_name: "Sample intern A", title: "Frontend development" },
    "example-intern-api": { display_name: "Sample intern B", title: "API development" },
  },
  internship_cohorts: { "demo-cohort": { name: "Sample internship cohort" } },
};

export async function upgradeDemoContent(db: Database, siteOrigin: string) {
  await db.transaction(async (tx) => {
    await tx.query(
      "UPDATE projects SET project_url = NULL WHERE slug = 'demo-portal' AND project_url = $1",
      [`${siteOrigin}/about`],
    );
    const { rows } = await tx.query(`
      SELECT 1 FROM company_profile
      WHERE name = 'ME PROMPT TEC' AND english = '{}'
        AND description LIKE 'รู้จักทีมพัฒนาผ่านโปรเจกต์ที่เราทำร่วมกัน ข้อมูลผลงานและบุคลากรในเว็บชุดนี้เป็นตัวอย่าง%'
    `);
    if (!rows.length) return;
    await tx.query("UPDATE company_profile SET english = $1::jsonb", [JSON.stringify({
      summary: "Get to know our company through our projects, the people behind them, and the systems we connect.",
      description: "Meet the team through the projects we create together. The projects and profiles in this preview are sample content.",
    })]);
    for (const [table, rows] of Object.entries(copy)) {
      for (const [slug, english] of Object.entries(rows)) {
        await tx.query(`UPDATE ${table} SET english = $2::jsonb WHERE slug = $1 AND english = '{}'`, [slug, JSON.stringify(english)]);
      }
    }
    const nodeNames = {
      "เว็บไซต์": ["Website", "Showcase projects and collect applications"],
      "ระบบหลังบ้าน": ["Admin console", "Manage content and internship applications"],
      "API": ["API", "Connect the website and its data"],
      "ฐานข้อมูล": ["Database", "Store content and relationships"],
    };
    for (const [thai, [name, description]] of Object.entries(nodeNames)) {
      await tx.query("UPDATE network_nodes SET english = $2::jsonb WHERE name = $1 AND english = '{}'", [thai, JSON.stringify({ name, description })]);
    }
    await tx.query("UPDATE partners SET english = $1::jsonb WHERE name = 'พันธมิตรตัวอย่าง' AND english = '{}'", [JSON.stringify({ name: "Sample partner" })]);
    const roles = { "นักพัฒนาหลัก": "Lead developer", "พัฒนาหน้าเว็บ": "Frontend development", "ดูแลระบบ": "Systems operations", "พัฒนา API": "API development" };
    for (const [thai, english] of Object.entries(roles)) {
      await tx.query(`UPDATE project_contributors SET role_en = $2
        WHERE role = $1 AND role_en = '' AND project_id IN (SELECT id FROM projects WHERE slug IN ('demo-portal', 'demo-platform'))`, [thai, english]);
      await tx.query(`UPDATE internship_cohort_members SET role_en = $2
        WHERE role = $1 AND role_en = '' AND cohort_id IN (SELECT id FROM internship_cohorts WHERE slug = 'demo-cohort')`, [thai, english]);
    }
  });
}
