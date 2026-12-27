ALTER TABLE company_profile ADD COLUMN english jsonb NOT NULL DEFAULT '{}';
ALTER TABLE people ADD COLUMN english jsonb NOT NULL DEFAULT '{}';
ALTER TABLE projects ADD COLUMN english jsonb NOT NULL DEFAULT '{}';
ALTER TABLE internship_cohorts ADD COLUMN english jsonb NOT NULL DEFAULT '{}';
ALTER TABLE partners ADD COLUMN english jsonb NOT NULL DEFAULT '{}';
ALTER TABLE network_nodes ADD COLUMN english jsonb NOT NULL DEFAULT '{}';
ALTER TABLE project_contributors ADD COLUMN role_en text NOT NULL DEFAULT '';
ALTER TABLE internship_cohort_members ADD COLUMN role_en text NOT NULL DEFAULT '';
ALTER TABLE network_edges ADD COLUMN label_en text NOT NULL DEFAULT '';

CREATE OR REPLACE VIEW public_people AS
SELECT id, slug, display_name, title, biography, photo_url, photo_alt, is_staff, display_order, english
FROM people
WHERE published_at <= now();

CREATE OR REPLACE VIEW public_projects AS
SELECT id, slug, title, summary, description, cover_url, cover_alt, project_url, featured, display_order, published_at, english
FROM projects
WHERE published_at <= now();

CREATE OR REPLACE VIEW public_internship_cohorts AS
SELECT id, slug, name, description, starts_on, ends_on, english
FROM internship_cohorts
WHERE published_at <= now();

CREATE OR REPLACE VIEW public_partners AS
SELECT id, name, logo_url, logo_alt, website_url, description, display_order, english
FROM partners
WHERE published_at <= now();

CREATE OR REPLACE VIEW public_network_nodes AS
SELECT id, name, description, website_url, display_order, english
FROM network_nodes
WHERE published_at <= now();

CREATE OR REPLACE VIEW public_project_contributors AS
SELECT membership.project_id, membership.person_id, membership.role, membership.display_order, membership.role_en
FROM project_contributors AS membership
JOIN public_projects AS project ON project.id = membership.project_id
JOIN public_people AS person ON person.id = membership.person_id;

CREATE OR REPLACE VIEW public_cohort_members AS
SELECT membership.cohort_id, membership.person_id, membership.role, membership.display_order, membership.role_en
FROM internship_cohort_members AS membership
JOIN public_internship_cohorts AS cohort ON cohort.id = membership.cohort_id
JOIN public_people AS person ON person.id = membership.person_id;

CREATE OR REPLACE VIEW public_network_edges AS
SELECT edge.source_id, edge.target_id, edge.label, edge.label_en
FROM network_edges AS edge
JOIN public_network_nodes AS source ON source.id = edge.source_id
JOIN public_network_nodes AS target ON target.id = edge.target_id;
