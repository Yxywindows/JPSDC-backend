CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS kxsj_resources (
  id BIGSERIAL PRIMARY KEY,
  source_id TEXT NOT NULL UNIQUE,
  root_id TEXT UNIQUE,
  resources_id TEXT UNIQUE,
  es_id TEXT,
  center_code SMALLINT,
  center_name TEXT,
  center_confidence NUMERIC(4, 2),
  name TEXT NOT NULL,
  name_en TEXT,
  description TEXT,
  detailed_description TEXT,
  resource_type TEXT,
  resource_type_name TEXT,
  template_name TEXT,
  subjects TEXT[] NOT NULL DEFAULT '{}',
  subject_en TEXT[] NOT NULL DEFAULT '{}',
  keywords TEXT[] NOT NULL DEFAULT '{}',
  keywords_en TEXT[] NOT NULL DEFAULT '{}',
  authors JSONB NOT NULL DEFAULT '[]'::jsonb,
  organization_name TEXT,
  region TEXT,
  data_time TEXT,
  doi TEXT,
  cstr TEXT,
  license TEXT,
  privacy_type TEXT,
  privacy_condition TEXT,
  privacy_open_date DATE,
  storage_num BIGINT,
  file_count INTEGER,
  structured_count INTEGER,
  visit_num INTEGER NOT NULL DEFAULT 0,
  download_num INTEGER NOT NULL DEFAULT 0,
  follow_num INTEGER NOT NULL DEFAULT 0,
  status TEXT,
  release_type TEXT,
  version TEXT,
  logo_url TEXT,
  file_formats JSONB NOT NULL DEFAULT '[]'::jsonb,
  suffix_storage JSONB NOT NULL DEFAULT '[]'::jsonb,
  corresponding_author_name TEXT,
  corresponding_author_email TEXT,
  unit_name TEXT,
  unit_address TEXT,
  unit_postal_code TEXT,
  approve_time TIMESTAMPTZ,
  create_time TIMESTAMPTZ,
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS kxsj_centers (
  code SMALLINT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  official_resource_count INTEGER NOT NULL DEFAULT 0,
  sort_order SMALLINT NOT NULL
);

INSERT INTO kxsj_centers (code, name, official_resource_count, sort_order) VALUES
  (0, '脑机接口', 0, 0),
  (1, '工业人工智能', 4, 1),
  (2, '智能药学', 58, 2),
  (3, '农业种质资源与生物育种', 3, 3),
  (4, '特钢材料', 1, 4),
  (5, '水域生态', 57, 5),
  (6, '地理空间智能与人地系统', 136, 6)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  official_resource_count = EXCLUDED.official_resource_count,
  sort_order = EXCLUDED.sort_order;

ALTER TABLE kxsj_resources ADD COLUMN IF NOT EXISTS center_code SMALLINT;
ALTER TABLE kxsj_resources ADD COLUMN IF NOT EXISTS center_name TEXT;
ALTER TABLE kxsj_resources ADD COLUMN IF NOT EXISTS center_confidence NUMERIC(4, 2);

CREATE INDEX IF NOT EXISTS idx_kxsj_resources_approve_time ON kxsj_resources(approve_time DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_kxsj_resources_create_time ON kxsj_resources(create_time DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_kxsj_resources_center_code ON kxsj_resources(center_code);
CREATE INDEX IF NOT EXISTS idx_kxsj_resources_center_name ON kxsj_resources(center_name);
CREATE INDEX IF NOT EXISTS idx_kxsj_resources_resource_type_name ON kxsj_resources(resource_type_name);
CREATE INDEX IF NOT EXISTS idx_kxsj_resources_template_name ON kxsj_resources(template_name);
CREATE INDEX IF NOT EXISTS idx_kxsj_resources_region ON kxsj_resources(region);
CREATE INDEX IF NOT EXISTS idx_kxsj_resources_organization_name ON kxsj_resources(organization_name);
CREATE INDEX IF NOT EXISTS idx_kxsj_resources_privacy_type ON kxsj_resources(privacy_type);
CREATE INDEX IF NOT EXISTS idx_kxsj_resources_keywords ON kxsj_resources USING gin(keywords);
CREATE INDEX IF NOT EXISTS idx_kxsj_resources_subjects ON kxsj_resources USING gin(subjects);
CREATE INDEX IF NOT EXISTS idx_kxsj_resources_name_trgm ON kxsj_resources USING gin(name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_kxsj_resources_description_trgm ON kxsj_resources USING gin(description gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_kxsj_resources_raw ON kxsj_resources USING gin(raw);

CREATE TABLE IF NOT EXISTS kxsj_specials (
  id BIGSERIAL PRIMARY KEY,
  source_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  name_en TEXT,
  description TEXT,
  description_en TEXT,
  tags TEXT[] NOT NULL DEFAULT '{}',
  tags_en TEXT[] NOT NULL DEFAULT '{}',
  resources JSONB NOT NULL DEFAULT '[]'::jsonb,
  resources_num INTEGER NOT NULL DEFAULT 0,
  storage_num BIGINT,
  visit_num INTEGER NOT NULL DEFAULT 0,
  download_num INTEGER NOT NULL DEFAULT 0,
  logo_url TEXT,
  create_time TIMESTAMPTZ,
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kxsj_specials_create_time ON kxsj_specials(create_time DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_kxsj_specials_name_trgm ON kxsj_specials USING gin(name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_kxsj_specials_tags ON kxsj_specials USING gin(tags);
