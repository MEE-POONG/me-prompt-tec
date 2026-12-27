ALTER TABLE admin_roles ADD COLUMN rank integer NOT NULL DEFAULT 3 CHECK (rank BETWEEN 1 AND 3);
ALTER TABLE admin_members ADD COLUMN sort_order integer CHECK (sort_order BETWEEN 1 AND 99999);
