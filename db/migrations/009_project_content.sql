ALTER TABLE projects ADD COLUMN content_blocks jsonb NOT NULL DEFAULT '[]';

CREATE TABLE project_images (
    id uuid PRIMARY KEY,
    project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    data bytea NOT NULL
);
CREATE INDEX project_images_project_idx ON project_images(project_id);

CREATE OR REPLACE VIEW public_projects AS
SELECT id, slug, title, summary, description, cover_url, cover_alt, project_url, featured,
       display_order, published_at, english, content_blocks
FROM projects
WHERE published_at <= now();
