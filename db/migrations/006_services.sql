CREATE TABLE services (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 160),
    description text NOT NULL DEFAULT '',
    icon text NOT NULL DEFAULT 'web' CHECK (icon IN ('web', 'systems', 'integration', 'support')),
    website_url text,
    display_order integer NOT NULL DEFAULT 0,
    published_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    english jsonb NOT NULL DEFAULT '{}'
);

CREATE INDEX services_public_order_idx ON services (display_order, id) WHERE published_at IS NOT NULL;

CREATE VIEW public_services AS
SELECT id, name, description, icon, website_url, display_order, english
FROM services
WHERE published_at <= now();
