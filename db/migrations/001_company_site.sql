CREATE TABLE company_profile (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 160),
    headline text NOT NULL,
    summary text NOT NULL,
    description text NOT NULL DEFAULT '',
    logo_url text,
    logo_alt text,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE people (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    display_name text NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 160),
    title text NOT NULL DEFAULT '',
    biography text NOT NULL DEFAULT '',
    photo_url text,
    photo_alt text,
    is_staff boolean NOT NULL DEFAULT false,
    display_order integer NOT NULL DEFAULT 0,
    published_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE internship_cohorts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 160),
    description text NOT NULL DEFAULT '',
    starts_on date NOT NULL,
    ends_on date CHECK (ends_on >= starts_on),
    published_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE internship_cohort_members (
    cohort_id uuid NOT NULL REFERENCES internship_cohorts(id) ON DELETE CASCADE,
    person_id uuid NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    role text NOT NULL DEFAULT '',
    display_order integer NOT NULL DEFAULT 0,
    PRIMARY KEY (cohort_id, person_id)
);

CREATE INDEX internship_cohort_members_person_idx ON internship_cohort_members (person_id);

CREATE TABLE projects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
    summary text NOT NULL DEFAULT '',
    description text NOT NULL DEFAULT '',
    cover_url text,
    cover_alt text,
    project_url text,
    featured boolean NOT NULL DEFAULT false,
    display_order integer NOT NULL DEFAULT 0,
    published_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE project_contributors (
    project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    person_id uuid NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    role text NOT NULL DEFAULT '',
    display_order integer NOT NULL DEFAULT 0,
    PRIMARY KEY (project_id, person_id)
);

CREATE INDEX project_contributors_person_idx ON project_contributors (person_id);

CREATE TABLE partners (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
    logo_url text,
    logo_alt text,
    website_url text,
    description text NOT NULL DEFAULT '',
    display_order integer NOT NULL DEFAULT 0,
    published_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE network_nodes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 160),
    description text NOT NULL DEFAULT '',
    website_url text,
    display_order integer NOT NULL DEFAULT 0,
    published_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE network_edges (
    source_id uuid NOT NULL REFERENCES network_nodes(id) ON DELETE CASCADE,
    target_id uuid NOT NULL REFERENCES network_nodes(id) ON DELETE CASCADE,
    label text NOT NULL DEFAULT '',
    PRIMARY KEY (source_id, target_id),
    CHECK (source_id <> target_id)
);

CREATE INDEX network_edges_target_idx ON network_edges (target_id);

CREATE TABLE internship_applications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    applicant_name text NOT NULL CHECK (length(trim(applicant_name)) BETWEEN 1 AND 160),
    email text NOT NULL CHECK (length(trim(email)) BETWEEN 3 AND 254),
    school text NOT NULL CHECK (length(trim(school)) BETWEEN 1 AND 200),
    interest_area text NOT NULL CHECK (length(trim(interest_area)) BETWEEN 1 AND 160),
    portfolio_url text,
    privacy_notice_version text NOT NULL CHECK (length(trim(privacy_notice_version)) BETWEEN 1 AND 80),
    status text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'reviewing', 'accepted', 'closed')),
    submitted_at timestamptz NOT NULL DEFAULT now(),
    status_changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX internship_applications_inbox_idx ON internship_applications (status, submitted_at DESC);

CREATE VIEW public_people AS
SELECT id, slug, display_name, title, biography, photo_url, photo_alt, is_staff, display_order
FROM people
WHERE published_at <= now();

CREATE VIEW public_projects AS
SELECT id, slug, title, summary, description, cover_url, cover_alt, project_url, featured, display_order, published_at
FROM projects
WHERE published_at <= now();

CREATE VIEW public_project_contributors AS
SELECT membership.project_id, membership.person_id, membership.role, membership.display_order
FROM project_contributors AS membership
JOIN public_projects AS project ON project.id = membership.project_id
JOIN public_people AS person ON person.id = membership.person_id;

CREATE VIEW public_internship_cohorts AS
SELECT id, slug, name, description, starts_on, ends_on
FROM internship_cohorts
WHERE published_at <= now();

CREATE VIEW public_latest_internship_cohort AS
SELECT id, slug, name, description, starts_on, ends_on
FROM public_internship_cohorts
WHERE starts_on <= CURRENT_DATE
ORDER BY starts_on DESC, id
LIMIT 1;

CREATE VIEW public_cohort_members AS
SELECT membership.cohort_id, membership.person_id, membership.role, membership.display_order
FROM internship_cohort_members AS membership
JOIN public_internship_cohorts AS cohort ON cohort.id = membership.cohort_id
JOIN public_people AS person ON person.id = membership.person_id;

CREATE VIEW public_partners AS
SELECT id, name, logo_url, logo_alt, website_url, description, display_order
FROM partners
WHERE published_at <= now();

CREATE VIEW public_network_nodes AS
SELECT id, name, description, website_url, display_order
FROM network_nodes
WHERE published_at <= now();

CREATE VIEW public_network_edges AS
SELECT edge.source_id, edge.target_id, edge.label
FROM network_edges AS edge
JOIN public_network_nodes AS source ON source.id = edge.source_id
JOIN public_network_nodes AS target ON target.id = edge.target_id;

