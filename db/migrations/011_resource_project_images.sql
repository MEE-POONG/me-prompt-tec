ALTER TABLE project_images
    ALTER COLUMN data DROP NOT NULL,
    ADD COLUMN resource_file_id text,
    ADD CONSTRAINT project_images_storage_check CHECK ((data IS NULL) <> (resource_file_id IS NULL));
