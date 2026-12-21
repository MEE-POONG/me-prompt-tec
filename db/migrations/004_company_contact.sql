ALTER TABLE company_profile
    ADD COLUMN contact_email text NOT NULL DEFAULT '',
    ADD COLUMN contact_phone text NOT NULL DEFAULT '',
    ADD COLUMN contact_address text NOT NULL DEFAULT '',
    ADD COLUMN contact_url text;
