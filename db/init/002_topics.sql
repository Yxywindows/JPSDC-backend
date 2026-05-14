CREATE TABLE IF NOT EXISTS topic_categories (
  id             SERIAL PRIMARY KEY,
  name           TEXT NOT NULL,
  slug           TEXT NOT NULL UNIQUE,
  description    TEXT,
  keywords       TEXT[] NOT NULL DEFAULT '{}',
  match_keywords TEXT[] NOT NULL DEFAULT '{}',
  sort_order     INTEGER NOT NULL DEFAULT 0,
  color          TEXT NOT NULL DEFAULT '#0f5f8f',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS topic_dataset_relations (
  id               BIGSERIAL PRIMARY KEY,
  topic_id         INTEGER NOT NULL REFERENCES topic_categories(id) ON DELETE CASCADE,
  dataset_id       BIGINT  NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  matched_keywords TEXT[]  NOT NULL DEFAULT '{}',
  match_score      INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(topic_id, dataset_id)
);

CREATE INDEX IF NOT EXISTS idx_tdr_topic_id ON topic_dataset_relations(topic_id);
CREATE INDEX IF NOT EXISTS idx_tdr_score    ON topic_dataset_relations(topic_id, match_score DESC);
CREATE INDEX IF NOT EXISTS idx_tc_sort      ON topic_categories(sort_order);
