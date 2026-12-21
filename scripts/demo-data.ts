import type { Database } from "../apps/api/database.ts";
import { randomUUID } from "node:crypto";

export async function seedDemo(db: Database, siteOrigin: string) {
  await db.transaction(async (tx) => {
    const { rows } = await tx.query("SELECT 1 FROM company_profile LIMIT 1");
    if (rows.length) return;
    await tx.query(`
      INSERT INTO company_profile (name, headline, summary, description)
      VALUES ('ME PROMPT TEC', '', 'รู้จักบริษัทผ่านผลงาน ทีมพัฒนา และระบบที่เราเชื่อมเข้าด้วยกัน',
        'รู้จักทีมพัฒนาผ่านโปรเจกต์ที่เราทำร่วมกัน ข้อมูลผลงานและบุคลากรในเว็บชุดนี้เป็นตัวอย่างสำหรับดูรูปแบบเว็บไซต์')
    `);
    const staffA = randomUUID();
    const staffB = randomUUID();
    const internA = randomUUID();
    const internB = randomUUID();
    await tx.query(`
      INSERT INTO people (id, slug, display_name, title, is_staff, display_order, published_at)
      VALUES ($1, 'example-developer', 'นักพัฒนาตัวอย่าง', 'พัฒนาเว็บ', true, 0, now()),
        ($2, 'example-systems', 'ทีมระบบตัวอย่าง', 'ดูแลระบบ', true, 1, now()),
        ($3, 'example-intern-web', 'นักศึกษาฝึกงานตัวอย่าง A', 'พัฒนาหน้าเว็บ', false, 0, now()),
        ($4, 'example-intern-api', 'นักศึกษาฝึกงานตัวอย่าง B', 'พัฒนา API', false, 1, now())
    `, [staffA, staffB, internA, internB]);
    const portal = randomUUID();
    const platform = randomUUID();
    await tx.query(`
      INSERT INTO projects (id, slug, title, summary, description, cover_url, cover_alt, featured, display_order, published_at)
      VALUES ($1, 'demo-portal', 'ตัวอย่าง · พอร์ทัลองค์กร', 'ตัวอย่างหน้าเว็บสำหรับรวมข้อมูลและบริการภายในทีม',
        'รายการสมมุติสำหรับทดลองดูรายละเอียดโปรเจกต์และผลงานของผู้ร่วมพัฒนา', $3, 'แล็ปท็อปบนโต๊ะทำงาน', true, 0, now()),
      ($2, 'demo-platform', 'ตัวอย่าง · ระบบจัดการบริการ', 'ตัวอย่างระบบหลังบ้านสำหรับจัดการบริการและการเชื่อมต่อ',
        'รายการสมมุติสำหรับทดลองดูการเชื่อมกันระหว่างผลงานและทีมผู้พัฒนา', $4, 'ตู้เซิร์ฟเวอร์สีน้ำเงินเข้ม', true, 1, now())
    `, [portal, platform, `${siteOrigin}/media/cover-portal.webp`, `${siteOrigin}/media/cover-platform.webp`]);
    await tx.query(`
      INSERT INTO project_contributors (project_id, person_id, role, display_order)
      VALUES ($1, $3, 'นักพัฒนาหลัก', 0), ($1, $5, 'พัฒนาหน้าเว็บ', 1),
        ($2, $4, 'ดูแลระบบ', 0), ($2, $6, 'พัฒนา API', 1)
    `, [portal, platform, staffA, staffB, internA, internB]);
    const cohort = randomUUID();
    await tx.query(`
      INSERT INTO internship_cohorts (id, slug, name, starts_on, published_at)
      VALUES ($1, 'demo-cohort', 'รุ่นฝึกงานตัวอย่าง', CURRENT_DATE - 30, now())
    `, [cohort]);
    await tx.query(`
      INSERT INTO internship_cohort_members (cohort_id, person_id, role, display_order)
      VALUES ($1, $2, 'พัฒนาหน้าเว็บ', 0), ($1, $3, 'พัฒนา API', 1)
    `, [cohort, internA, internB]);
    const website = randomUUID();
    const admin = randomUUID();
    const api = randomUUID();
    const database = randomUUID();
    await tx.query(`
      INSERT INTO network_nodes (id, name, description, display_order, published_at) VALUES
      ($1, 'เว็บไซต์', 'แสดงผลงานและส่งใบสมัคร', 0, now()),
      ($2, 'ระบบหลังบ้าน', 'จัดการเนื้อหาและใบสมัคร', 1, now()),
      ($3, 'API', 'ส่งข้อมูลระหว่างหน้าบ้านกับระบบ', 2, now()),
      ($4, 'ฐานข้อมูล', 'เก็บเนื้อหาและความสัมพันธ์', 3, now())
    `, [website, admin, api, database]);
    await tx.query(`
      INSERT INTO network_edges (source_id, target_id) VALUES ($1, $3), ($2, $3), ($3, $4)
    `, [website, admin, api, database]);
    await tx.query("INSERT INTO partners (name, published_at) VALUES ('พันธมิตรตัวอย่าง', now())");
  });
}

export async function seedDemoServices(db: Database) {
  const { rows } = await db.query("SELECT 1 FROM services LIMIT 1");
  if (rows.length) return;
  const examples = [
    ["ตัวอย่าง · พัฒนาเว็บไซต์", "เว็บไซต์บริษัทและหน้าประชาสัมพันธ์ที่ปรับให้ใช้งานได้ทั้งมือถือและเดสก์ท็อป", "web",
      { name: "Sample · Web development", description: "Company websites and landing pages designed for mobile and desktop." }],
    ["ตัวอย่าง · พัฒนาระบบหลังบ้าน", "ระบบจัดการข้อมูลและงานภายในที่จัดวางตามขั้นตอนการทำงานของทีม", "systems",
      { name: "Sample · Admin systems", description: "Tools for managing content, data, and day-to-day operations." }],
    ["ตัวอย่าง · เชื่อมต่อระบบและ API", "ออกแบบช่องทางส่งข้อมูลระหว่างเว็บไซต์ แอปพลิเคชัน และบริการภายนอก", "integration",
      { name: "Sample · API integrations", description: "Connect websites, applications, and external services through APIs." }],
  ];
  await db.query(`
    INSERT INTO services (name, description, icon, english, display_order, published_at)
    SELECT item.name, item.description, item.icon, item.english, item.display_order, now()
    FROM jsonb_to_recordset($1::jsonb) AS item(name text, description text, icon text, english jsonb, display_order integer)
  `, [JSON.stringify(examples.map(([name, description, icon, english], display_order) => ({
    name, description, icon, english, display_order,
  })))]);
}
