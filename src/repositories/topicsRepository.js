import { pool } from '../db/pool.js';

const datasetColumns = `
  d.id,
  d.guid,
  d.doc_id,
  d.doi,
  d.title,
  d.keywords,
  d.description,
  d.discipline_name,
  d.data_time_description,
  d.place_name,
  d.organization_name,
  d.owner_name,
  d.file_size_bytes,
  d.file_size_label,
  d.pv_hits,
  d.uv_hits,
  d.is_online,
  d.is_opened,
  d.review_status,
  d.created_time,
  d.updated_time,
  d.image_src,
  d.detail_url
`;

export async function listTopics() {
  const { rows } = await pool.query(`
    SELECT
      tc.id,
      tc.name,
      tc.slug,
      tc.description,
      tc.keywords,
      tc.color,
      tc.sort_order,
      COUNT(DISTINCT tdr.dataset_id)::int AS dataset_count,
      MAX(d.updated_time)                 AS latest_update
    FROM topic_categories tc
    LEFT JOIN topic_dataset_relations tdr ON tdr.topic_id = tc.id
    LEFT JOIN datasets d ON d.id = tdr.dataset_id
    GROUP BY tc.id
    ORDER BY tc.sort_order, tc.name
  `);

  return rows.map((r) => ({
    id:           r.id,
    name:         r.name,
    slug:         r.slug,
    description:  r.description ?? '',
    keywords:     r.keywords ?? [],
    color:        r.color,
    datasetCount: r.dataset_count,
    latestUpdate: r.latest_update ?? null,
  }));
}

export async function getTopicBySlug(slug) {
  const { rows } = await pool.query(`
    SELECT
      tc.id,
      tc.name,
      tc.slug,
      tc.description,
      tc.keywords,
      tc.color,
      COUNT(DISTINCT tdr.dataset_id)::int AS dataset_count,
      MAX(d.updated_time)                 AS latest_update
    FROM topic_categories tc
    LEFT JOIN topic_dataset_relations tdr ON tdr.topic_id = tc.id
    LEFT JOIN datasets d ON d.id = tdr.dataset_id
    WHERE tc.slug = $1
    GROUP BY tc.id
  `, [slug]);

  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id:           r.id,
    name:         r.name,
    slug:         r.slug,
    description:  r.description ?? '',
    keywords:     r.keywords ?? [],
    color:        r.color,
    datasetCount: r.dataset_count,
    latestUpdate: r.latest_update ?? null,
  };
}

export async function listTopicDatasets(slug, query) {
  const limit  = Math.min(Number(query.limit  || 20), 100);
  const offset = Math.max(Number(query.offset || 0),  0);
  const values = [slug];
  const where  = [];

  if (query.q) {
    values.push(`%${query.q}%`);
    where.push(`(
      d.title ILIKE $${values.length}
      OR d.description ILIKE $${values.length}
      OR d.organization_name ILIKE $${values.length}
      OR EXISTS (
        SELECT 1 FROM unnest(d.keywords) kw
        WHERE kw ILIKE $${values.length}
      )
    )`);
  }

  for (const [param, col] of [
    ['discipline', 'd.discipline_name'],
    ['place',      'd.place_name'],
    ['organization', 'd.organization_name'],
  ]) {
    if (query[param]) {
      values.push(query[param]);
      where.push(`${col} = $${values.length}`);
    }
  }

  const sortableColumns = new Set(['updated_time', 'created_time', 'pv_hits', 'uv_hits', 'title']);
  const sort      = sortableColumns.has(query.sort) ? `d.${query.sort}` : null;
  const direction = String(query.direction || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const orderBy   = sort
    ? `${sort} ${direction} NULLS LAST, tdr.match_score DESC`
    : `tdr.match_score DESC, d.updated_time DESC NULLS LAST`;

  const whereClause = where.length ? `AND ${where.join(' AND ')}` : '';
  values.push(limit, offset);

  const sql = `
    SELECT ${datasetColumns}, tdr.match_score, COUNT(*) OVER() AS total_count
    FROM datasets d
    JOIN topic_dataset_relations tdr ON tdr.dataset_id = d.id
    JOIN topic_categories tc ON tc.id = tdr.topic_id
    WHERE tc.slug = $1
      ${whereClause}
    ORDER BY ${orderBy}, d.id DESC
    LIMIT $${values.length - 1}
    OFFSET $${values.length}
  `;

  const result = await pool.query(sql, values);
  const total  = result.rows[0] ? Number(result.rows[0].total_count) : 0;
  const data   = result.rows.map(({ total_count, match_score, ...row }) => row);

  return { data, total, limit, offset };
}

export async function getTopicFacets(slug, query) {
  const values     = [slug];
  const conditions = [];

  if (query.q) {
    values.push(`%${query.q}%`);
    conditions.push(`(
      d.title ILIKE $${values.length}
      OR d.description ILIKE $${values.length}
      OR d.organization_name ILIKE $${values.length}
      OR EXISTS (
        SELECT 1 FROM unnest(d.keywords) kw
        WHERE kw ILIKE $${values.length}
      )
    )`);
  }

  for (const [param, col] of [
    ['discipline', 'd.discipline_name'],
    ['place',      'd.place_name'],
    ['organization', 'd.organization_name'],
  ]) {
    if (query[param]) {
      values.push(query[param]);
      conditions.push(`${col} = $${values.length}`);
    }
  }

  const baseJoin  = `
    FROM datasets d
    JOIN topic_dataset_relations tdr ON tdr.dataset_id = d.id
    JOIN topic_categories tc ON tc.id = tdr.topic_id
    WHERE tc.slug = $1
  `;
  const extraWhere = conditions.length ? `AND ${conditions.join(' AND ')}` : '';

  const [disciplines, regions, organizations, openStatusRows] = await Promise.all([
    pool.query(
      `SELECT d.discipline_name AS name, COUNT(*) AS count
       ${baseJoin} ${extraWhere} AND d.discipline_name IS NOT NULL
       GROUP BY d.discipline_name ORDER BY count DESC LIMIT 30`,
      values,
    ),
    pool.query(
      `SELECT d.place_name AS name, COUNT(*) AS count
       ${baseJoin} ${extraWhere} AND d.place_name IS NOT NULL
       GROUP BY d.place_name ORDER BY count DESC LIMIT 30`,
      values,
    ),
    pool.query(
      `SELECT d.organization_name AS name, COUNT(*) AS count
       ${baseJoin} ${extraWhere} AND d.organization_name IS NOT NULL
       GROUP BY d.organization_name ORDER BY count DESC LIMIT 30`,
      values,
    ),
    pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE d.is_opened = true)  AS open_count,
         COUNT(*) FILTER (WHERE d.is_opened = false) AS restricted_count,
         COUNT(*) FILTER (WHERE d.is_opened IS NULL) AS unknown_count
       ${baseJoin} ${extraWhere}`,
      values,
    ),
  ]);

  const os = openStatusRows.rows[0];

  return {
    disciplines:   disciplines.rows.map((r) => ({ name: r.name, count: Number(r.count) })),
    regions:       regions.rows.map((r) => ({ name: r.name, count: Number(r.count) })),
    organizations: organizations.rows.map((r) => ({ name: r.name, count: Number(r.count) })),
    openStatus: [
      { name: '开放获取', value: 'open',       count: Number(os.open_count) },
      { name: '受限访问', value: 'restricted',  count: Number(os.restricted_count) },
      { name: '未知',     value: 'unknown',     count: Number(os.unknown_count) },
    ].filter((s) => s.count > 0),
  };
}

export async function rebuildTopicRelations() {
  const { rows: topics } = await pool.query(
    'SELECT id, match_keywords FROM topic_categories',
  );

  let totalInserted = 0;

  await pool.query('BEGIN');
  try {
    for (const topic of topics) {
      if (!topic.match_keywords || topic.match_keywords.length === 0) continue;

      const result = await pool.query(
        `INSERT INTO topic_dataset_relations
           (topic_id, dataset_id, matched_keywords, match_score)
         SELECT
           $1,
           d.id,
           ARRAY(SELECT UNNEST(d.keywords) INTERSECT SELECT UNNEST($2::text[])),
           COALESCE(
             ARRAY_LENGTH(
               ARRAY(SELECT UNNEST(d.keywords) INTERSECT SELECT UNNEST($2::text[])),
               1
             ), 0
           )
         FROM datasets d
         WHERE d.keywords && $2::text[]
         ON CONFLICT (topic_id, dataset_id) DO UPDATE
           SET matched_keywords = EXCLUDED.matched_keywords,
               match_score      = EXCLUDED.match_score`,
        [topic.id, topic.match_keywords],
      );
      totalInserted += result.rowCount ?? 0;
    }
    await pool.query('COMMIT');
  } catch (err) {
    await pool.query('ROLLBACK');
    throw err;
  }

  return { totalInserted };
}
