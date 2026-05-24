-- topic_categories: 专题分类配置表
-- topic_dataset_relations 已移除：原来依赖 datasets 表，
-- 而 datasets 表已删除（资源数据全部走实时 KXSJ Live API）。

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

CREATE INDEX IF NOT EXISTS idx_tc_sort ON topic_categories(sort_order);
