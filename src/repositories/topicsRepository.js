import { pool } from '../db/pool.js';

export async function listTopics() {
  const { rows } = await pool.query(`
    SELECT id, name, slug, description, keywords, color, sort_order
    FROM topic_categories
    ORDER BY sort_order, name
  `);
  return rows.map((r) => ({
    id:           r.id,
    name:         r.name,
    slug:         r.slug,
    description:  r.description ?? '',
    keywords:     r.keywords ?? [],
    color:        r.color,
    datasetCount: 0,
    latestUpdate: null,
  }));
}

export async function getTopicBySlug(slug) {
  const { rows } = await pool.query(
    `SELECT id, name, slug, description, keywords, color
     FROM topic_categories WHERE slug = $1`,
    [slug],
  );
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id:           r.id,
    name:         r.name,
    slug:         r.slug,
    description:  r.description ?? '',
    keywords:     r.keywords ?? [],
    color:        r.color,
    datasetCount: 0,
    latestUpdate: null,
  };
}
