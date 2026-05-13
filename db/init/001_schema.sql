CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS datasets (
  id BIGSERIAL PRIMARY KEY,
  source_id BIGINT,
  guid BIGINT NOT NULL UNIQUE,
  doc_id INTEGER,
  doi TEXT UNIQUE,
  title TEXT NOT NULL,
  keywords TEXT[] NOT NULL DEFAULT '{}',
  description TEXT,
  desc_datasource TEXT,
  desc_method TEXT,
  desc_proj TEXT,
  desc_quality TEXT,
  desc_others TEXT,
  discipline_code TEXT,
  discipline_name TEXT,
  data_time_scale BOOLEAN,
  data_time_description TEXT,
  place_name TEXT,
  organization_name TEXT,
  organization_addr TEXT,
  organization_postcode TEXT,
  contact_person TEXT,
  contact_email TEXT,
  contact_tel TEXT,
  owner_name TEXT,
  owner_email TEXT,
  owner_organization TEXT,
  owner_statement TEXT,
  owner_auto_notify BOOLEAN,
  commitor TEXT,
  file_size_bytes BIGINT,
  file_size_label TEXT,
  pv_hits INTEGER NOT NULL DEFAULT 0,
  uv_hits INTEGER NOT NULL DEFAULT 0,
  is_ranked BOOLEAN,
  is_online BOOLEAN,
  is_opened BOOLEAN,
  review_status BOOLEAN,
  created_time TIMESTAMPTZ,
  updated_time TIMESTAMPTZ,
  sync_updated_time TIMESTAMPTZ,
  publisher_guid BIGINT,
  task_required BOOLEAN,
  task_year INTEGER,
  group_id INTEGER,
  parent_id TEXT,
  image_src TEXT,
  detail_url TEXT,
  api_url TEXT,
  raw_list JSONB NOT NULL DEFAULT '{}'::jsonb,
  raw_api JSONB,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dataset_files (
  id BIGSERIAL PRIMARY KEY,
  dataset_id BIGINT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'entity', 'profile')),
  guid BIGINT,
  file_name TEXT,
  file_size_bytes BIGINT,
  file_path TEXT,
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_datasets_updated_time ON datasets(updated_time DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_datasets_created_time ON datasets(created_time DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_datasets_discipline_name ON datasets(discipline_name);
CREATE INDEX IF NOT EXISTS idx_datasets_place_name ON datasets(place_name);
CREATE INDEX IF NOT EXISTS idx_datasets_organization_name ON datasets(organization_name);
CREATE INDEX IF NOT EXISTS idx_datasets_keywords ON datasets USING gin(keywords);
CREATE INDEX IF NOT EXISTS idx_datasets_title_trgm ON datasets USING gin(title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_datasets_description_trgm ON datasets USING gin(description gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_datasets_raw_api ON datasets USING gin(raw_api);
CREATE INDEX IF NOT EXISTS idx_dataset_files_dataset_id ON dataset_files(dataset_id);

