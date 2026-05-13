import { pool } from '../db/pool.js';

const listColumns = `
  id,
  guid,
  doc_id,
  doi,
  title,
  keywords,
  description,
  discipline_name,
  data_time_description,
  place_name,
  organization_name,
  owner_name,
  file_size_bytes,
  file_size_label,
  pv_hits,
  uv_hits,
  is_online,
  is_opened,
  review_status,
  created_time,
  updated_time,
  image_src,
  detail_url
`;

export async function listDatasets(query) {
  const limit = Math.min(Number(query.limit || 20), 100);
  const offset = Math.max(Number(query.offset || 0), 0);
  const values = [];
  const where = [];

  if (query.q) {
    values.push(`%${query.q}%`);
    where.push(`(
      title ILIKE $${values.length}
      OR description ILIKE $${values.length}
      OR organization_name ILIKE $${values.length}
      OR EXISTS (
        SELECT 1 FROM unnest(keywords) keyword
        WHERE keyword ILIKE $${values.length}
      )
    )`);
  }

  for (const [param, column] of [
    ['discipline', 'discipline_name'],
    ['place', 'place_name'],
    ['organization', 'organization_name'],
  ]) {
    if (query[param]) {
      values.push(query[param]);
      where.push(`${column} = $${values.length}`);
    }
  }

  const sortableColumns = new Set(['updated_time', 'created_time', 'pv_hits', 'uv_hits', 'title']);
  const sort = sortableColumns.has(query.sort) ? query.sort : 'updated_time';
  const direction = String(query.direction || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

  values.push(limit, offset);

  const sql = `
    SELECT ${listColumns}, count(*) OVER() AS total_count
    FROM datasets
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY ${sort} ${direction} NULLS LAST, id DESC
    LIMIT $${values.length - 1}
    OFFSET $${values.length}
  `;

  const result = await pool.query(sql, values);
  const total = result.rows[0] ? Number(result.rows[0].total_count) : 0;
  const data = result.rows.map(({ total_count, ...row }) => row);

  return { data, total, limit, offset };
}

export async function getOrgStats() {
  // Query 1: per-org aggregation
  const { rows } = await pool.query(`
    SELECT
      organization_name             AS name,
      COUNT(*)                      AS count,
      COUNT(*) FILTER (WHERE is_opened = true)                      AS open_count,
      COUNT(*) FILTER (WHERE doi IS NOT NULL AND doi <> '')         AS doi_count,
      MAX(updated_time)             AS latest_update
    FROM datasets
    WHERE organization_name IS NOT NULL AND organization_name <> ''
    GROUP BY organization_name
    ORDER BY count DESC
    LIMIT 30
  `);

  if (rows.length === 0) return [];

  const names = rows.map((r) => r.name);

  // Query 2: top keywords per org
  const kwResult = await pool.query(
    `SELECT organization_name AS gname, kw, COUNT(*) AS cnt
     FROM datasets, UNNEST(keywords) AS kw
     WHERE organization_name = ANY($1) AND kw IS NOT NULL AND kw <> ''
     GROUP BY organization_name, kw
     ORDER BY organization_name, cnt DESC`,
    [names],
  );
  const kwMap = new Map();
  for (const r of kwResult.rows) {
    const arr = kwMap.get(r.gname) ?? [];
    if (arr.length < 5) arr.push(r.kw);
    kwMap.set(r.gname, arr);
  }

  return rows.map((r) => ({
    name:         r.name,
    count:        Number(r.count),
    openCount:    Number(r.open_count),
    doiCount:     Number(r.doi_count),
    latestUpdate: r.latest_update ?? null,
    topKeywords:  kwMap.get(r.name) ?? [],
  }));
}

export async function getStats() {
  const result = await pool.query(`
    SELECT
      COUNT(*)                                                              AS total_datasets,
      COUNT(*) FILTER (WHERE is_opened = true)                             AS open_datasets,
      COUNT(*) FILTER (WHERE is_online = true)                             AS online_datasets,
      COUNT(*) FILTER (WHERE doi IS NOT NULL AND doi <> '')                AS doi_datasets,
      COALESCE(SUM(pv_hits), 0)                                            AS total_pv_hits,
      COALESCE(SUM(uv_hits), 0)                                            AS total_uv_hits,
      COUNT(DISTINCT organization_name) FILTER (WHERE organization_name IS NOT NULL) AS organizations,
      COUNT(*) FILTER (WHERE updated_time >= NOW() - INTERVAL '30 days')  AS updated_in_30_days,
      COUNT(*) FILTER (WHERE created_time >= NOW() - INTERVAL '30 days')  AS new_in_30_days
    FROM datasets
  `);
  const row = result.rows[0];
  return {
    totalDatasets:   Number(row.total_datasets),
    openDatasets:    Number(row.open_datasets),
    onlineDatasets:  Number(row.online_datasets),
    doiDatasets:     Number(row.doi_datasets),
    totalPvHits:     Number(row.total_pv_hits),
    totalUvHits:     Number(row.total_uv_hits),
    organizations:   Number(row.organizations),
    updatedIn30Days: Number(row.updated_in_30_days),
    newIn30Days:     Number(row.new_in_30_days),
  };
}

export async function getThemes() {
  // Query 1: group by discipline_name; fall back to organization_name if all NULL
  const disciplineResult = await pool.query(`
    SELECT discipline_name AS name, COUNT(*) AS count, MAX(updated_time) AS latest_update
    FROM datasets
    WHERE discipline_name IS NOT NULL AND discipline_name <> ''
    GROUP BY discipline_name
    ORDER BY count DESC
    LIMIT 30
  `);

  const useOrg = disciplineResult.rows.length === 0;
  const groupCol = useOrg ? 'organization_name' : 'discipline_name';

  const groupRows = useOrg
    ? (await pool.query(`
        SELECT organization_name AS name, COUNT(*) AS count, MAX(updated_time) AS latest_update
        FROM datasets
        WHERE organization_name IS NOT NULL AND organization_name <> ''
        GROUP BY organization_name
        ORDER BY count DESC
        LIMIT 20
      `)).rows
    : disciplineResult.rows;

  if (groupRows.length === 0) return [];

  const names = groupRows.map((r) => r.name);

  // Query 2: top keywords per group (simple unnest, no nested lateral)
  const kwResult = await pool.query(
    `SELECT ${groupCol} AS gname, kw, COUNT(*) AS cnt
     FROM datasets, UNNEST(keywords) AS kw
     WHERE ${groupCol} = ANY($1) AND kw IS NOT NULL AND kw <> ''
     GROUP BY ${groupCol}, kw
     ORDER BY ${groupCol}, cnt DESC`,
    [names],
  );
  const kwMap = new Map();
  for (const r of kwResult.rows) {
    const arr = kwMap.get(r.gname) ?? [];
    if (arr.length < 5) arr.push(r.kw);
    kwMap.set(r.gname, arr);
  }

  // Query 3: top contributing org per discipline (window function, no lateral)
  const orgMap = new Map();
  if (!useOrg) {
    const orgResult = await pool.query(
      `SELECT discipline_name AS gname, organization_name AS top_org
       FROM (
         SELECT discipline_name, organization_name,
                ROW_NUMBER() OVER (PARTITION BY discipline_name ORDER BY COUNT(*) DESC) AS rn
         FROM datasets
         WHERE discipline_name = ANY($1) AND organization_name IS NOT NULL
         GROUP BY discipline_name, organization_name
       ) sub
       WHERE rn = 1`,
      [names],
    );
    for (const r of orgResult.rows) orgMap.set(r.gname, r.top_org);
  }

  return groupRows.map((r) => ({
    name:         r.name,
    count:        Number(r.count),
    latestUpdate: r.latest_update ?? null,
    topOrg:       orgMap.get(r.name) ?? null,
    topKeywords:  kwMap.get(r.name) ?? [],
  }));
}

export async function getFacets(query) {
  // Build shared WHERE conditions from query params
  const values = [];
  const conditions = [];

  if (query.q) {
    values.push(`%${query.q}%`);
    conditions.push(`(
      title ILIKE $${values.length}
      OR description ILIKE $${values.length}
      OR organization_name ILIKE $${values.length}
      OR EXISTS (
        SELECT 1 FROM unnest(keywords) keyword
        WHERE keyword ILIKE $${values.length}
      )
    )`);
  }

  for (const [param, column] of [
    ['discipline', 'discipline_name'],
    ['place', 'place_name'],
    ['organization', 'organization_name'],
  ]) {
    if (query[param]) {
      values.push(query[param]);
      conditions.push(`${column} = $${values.length}`);
    }
  }

  // Helper: build WHERE clause optionally appending an extra condition
  const buildWhere = (extra) => {
    const all = extra ? [...conditions, extra] : conditions;
    return all.length ? `WHERE ${all.join(' AND ')}` : '';
  };

  const [disciplines, regions, organizations, openStatusRows] = await Promise.all([
    pool.query(
      `SELECT discipline_name AS name, COUNT(*) AS count
       FROM datasets ${buildWhere('discipline_name IS NOT NULL')}
       GROUP BY discipline_name ORDER BY count DESC LIMIT 30`,
      values,
    ),
    pool.query(
      `SELECT place_name AS name, COUNT(*) AS count
       FROM datasets ${buildWhere('place_name IS NOT NULL')}
       GROUP BY place_name ORDER BY count DESC LIMIT 30`,
      values,
    ),
    pool.query(
      `SELECT organization_name AS name, COUNT(*) AS count
       FROM datasets ${buildWhere('organization_name IS NOT NULL')}
       GROUP BY organization_name ORDER BY count DESC LIMIT 30`,
      values,
    ),
    pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE is_opened = true)  AS open_count,
         COUNT(*) FILTER (WHERE is_opened = false) AS restricted_count,
         COUNT(*) FILTER (WHERE is_opened IS NULL) AS unknown_count
       FROM datasets ${buildWhere(null)}`,
      values,
    ),
  ]);

  const os = openStatusRows.rows[0];

  return {
    disciplines:   disciplines.rows.map(r => ({ name: r.name, count: Number(r.count) })),
    regions:       regions.rows.map(r => ({ name: r.name, count: Number(r.count) })),
    organizations: organizations.rows.map(r => ({ name: r.name, count: Number(r.count) })),
    openStatus: [
      { name: '开放获取', value: 'open',      count: Number(os.open_count) },
      { name: '受限访问', value: 'restricted', count: Number(os.restricted_count) },
      { name: '未知',     value: 'unknown',    count: Number(os.unknown_count) },
    ].filter(s => s.count > 0),
  };
}

export async function getDatasetByGuid(guid) {
  const datasetResult = await pool.query(
    'SELECT * FROM datasets WHERE guid = $1',
    [guid],
  );

  if (datasetResult.rowCount === 0) {
    return null;
  }

  const dataset = datasetResult.rows[0];
  const filesResult = await pool.query(
    'SELECT id, kind, guid, file_name, file_size_bytes, file_path, raw FROM dataset_files WHERE dataset_id = $1 ORDER BY kind, id',
    [dataset.id],
  );

  return {
    ...dataset,
    files: filesResult.rows,
  };
}

