import { pool } from '../db/pool.js';

const resourceColumns = `
  id,
  source_id,
  root_id,
  resources_id,
  center_code,
  center_name,
  center_confidence,
  name,
  name_en,
  description,
  detailed_description,
  resource_type,
  resource_type_name,
  template_name,
  subjects,
  keywords,
  authors,
  organization_name,
  region,
  data_time,
  doi,
  cstr,
  license,
  privacy_type,
  privacy_condition,
  privacy_open_date,
  storage_num,
  file_count,
  structured_count,
  visit_num,
  download_num,
  follow_num,
  status,
  release_type,
  version,
  logo_url,
  file_formats,
  suffix_storage,
  corresponding_author_name,
  corresponding_author_email,
  unit_name,
  unit_address,
  unit_postal_code,
  approve_time,
  create_time
`;

export const KXSJ_THEME_DEFINITIONS = [
  {
    key: 'land-space',
    name: '国土空间与城市更新',
    group: 'spatial',
    description: '面向国土调查、城市扩展、开发边界、基础设施与空间治理的数据集合。',
    keywords: ['国土空间', '城市更新', '土地利用', '规划'],
    searchTerms: ['国土空间', '城市', '土地利用', '规划', '开发区', '基础设施', '空间', '建设用地'],
  },
  {
    key: 'water-basin',
    name: '水资源与流域治理',
    group: 'resources',
    description: '汇聚河湖水系、流域过程、水资源统计、水文监测与治理评估数据。',
    keywords: ['水资源', '流域', '水文', '河湖'],
    searchTerms: ['水资源', '流域', '水文', '河流', '湖泊', '运河', '降水', '洪水', '水系'],
  },
  {
    key: 'agri-rural',
    name: '农业农村与粮食安全',
    group: 'resources',
    description: '服务耕地保护、农业生产、土壤肥力、种质资源与农村发展分析。',
    keywords: ['农业', '耕地', '粮食安全', '土壤'],
    searchTerms: ['农业', '粮食', '耕地', '土壤', '作物', '肥料', '农村', '农田', '种质'],
  },
  {
    key: 'remote-base',
    name: '遥感影像与基础底图',
    group: 'observation',
    description: '组织遥感影像、测绘成果、基础地理、土地覆被和空间底图类资源。',
    keywords: ['遥感影像', '基础地理', '测绘', '土地覆被'],
    searchTerms: ['遥感', '卫星', '影像', '测绘', '基础地理', '地图', '土地覆被', 'DEM', '空间信息'],
  },
  {
    key: 'climate-risk',
    name: '气候变化与灾害风险',
    group: 'risk',
    description: '面向气候变化、极端天气、洪涝干旱、风险识别与应急评估的数据资源。',
    keywords: ['气候变化', '灾害风险', '降水', '高温'],
    searchTerms: ['气候', '气象', '降水', '灾害', '洪水', '干旱', '风险', '高温', '天气'],
  },
  {
    key: 'biodiversity',
    name: '生物多样性与保护地',
    group: 'risk',
    description: '聚合物种、植被、湿地、自然保护地和生物多样性调查监测数据。',
    keywords: ['生物多样性', '保护地', '湿地', '物种'],
    searchTerms: ['生物多样性', '物种', '保护区', '自然保护区', '森林公园', '湿地', '植被', '鸟类'],
  },
  {
    key: 'coast-marine',
    name: '海岸带与蓝色资源',
    group: 'resources',
    description: '覆盖海岸带、近海、滩涂、岸线、港口及蓝色资源开发保护相关数据。',
    keywords: ['海岸带', '近海', '滩涂', '岸线'],
    searchTerms: ['海岸', '海洋', '近海', '湿地', '岸线', '滩涂', '港口', '海域'],
  },
  {
    key: 'society-economy',
    name: '人口经济与公共服务',
    group: 'public',
    description: '围绕人口、产业、交通、公共服务、旅游与区域经济开展数据归集。',
    keywords: ['人口', '经济', '公共服务', '交通'],
    searchTerms: ['人口', '经济', '统计', '公共服务', '产业', '交通', '教育', '旅游', '社会'],
  },
  {
    key: 'heritage-culture',
    name: '历史文化与地名资源',
    group: 'public',
    description: '面向历史地理、文化遗产、地名、旅游资源和大运河保护利用的数据集合。',
    keywords: ['历史文化', '地名', '运河', '遗产'],
    searchTerms: ['历史', '文化', '运河', '地名', '旅游', '遗产', '古迹', '人文'],
  },
  {
    key: 'geology-soil',
    name: '地质土壤与资源本底',
    group: 'observation',
    description: '聚焦地质、地貌、土壤、矿产和资源环境本底调查数据。',
    keywords: ['地质', '土壤', '地貌', '资源本底'],
    searchTerms: ['地质', '土壤', '矿产', '地貌', '地形', '地层', '资源环境'],
  },
];

function normalizeSearchTerms(value) {
  if (!value) return [];
  const raw = Array.isArray(value) ? value.join(',') : String(value);
  return raw
    .split(',')
    .map((term) => term.trim())
    .filter(Boolean)
    .slice(0, 20);
}

function buildTermClauses(terms, values) {
  return terms.map((term) => {
    values.push(`%${term}%`);
    const idx = values.length;
    return `(
      name ILIKE $${idx}
      OR description ILIKE $${idx}
      OR detailed_description ILIKE $${idx}
      OR region ILIKE $${idx}
      OR organization_name ILIKE $${idx}
      OR EXISTS (
        SELECT 1 FROM unnest(keywords) keyword
        WHERE keyword ILIKE $${idx}
      )
      OR EXISTS (
        SELECT 1 FROM unnest(subjects) subject
        WHERE subject ILIKE $${idx}
      )
    )`;
  });
}

function buildResourceFilters(query, values) {
  const where = [];

  if (query.q) {
    values.push(`%${query.q}%`);
    where.push(`(
      name ILIKE $${values.length}
      OR description ILIKE $${values.length}
      OR organization_name ILIKE $${values.length}
      OR EXISTS (
        SELECT 1 FROM unnest(keywords) keyword
        WHERE keyword ILIKE $${values.length}
      )
      OR EXISTS (
        SELECT 1 FROM unnest(subjects) subject
        WHERE subject ILIKE $${values.length}
      )
    )`);
  }

  const themeTerms = normalizeSearchTerms(query.themeTerms);
  if (themeTerms.length > 0) {
    where.push(`(${buildTermClauses(themeTerms, values).join(' OR ')})`);
  }

  for (const [param, column] of [
    ['resourceType', 'resource_type'],
    ['resourceTypeName', 'resource_type_name'],
    ['template', 'template_name'],
    ['region', 'region'],
    ['organization', 'organization_name'],
    ['centerCode', 'center_code'],
    ['centerName', 'center_name'],
    ['privacy', 'privacy_type'],
    ['license', 'license'],
  ]) {
    if (query[param]) {
      values.push(query[param]);
      where.push(`${column} = $${values.length}`);
    }
  }

  if (query.subject) {
    values.push(query.subject);
    where.push(`$${values.length} = ANY(subjects)`);
  }

  if (query.keyword) {
    values.push(query.keyword);
    where.push(`$${values.length} = ANY(keywords)`);
  }

  if (query.hasDoi === 'true') {
    where.push(`doi IS NOT NULL AND doi <> ''`);
  } else if (query.hasDoi === 'false') {
    where.push(`(doi IS NULL OR doi = '')`);
  }

  return where;
}

export async function listKxsjResources(query) {
  const limit = Math.min(Number(query.limit || 20), 100);
  const offset = Math.max(Number(query.offset || 0), 0);
  const values = [];
  const where = buildResourceFilters(query, values);

  const sortableColumns = new Set([
    'approve_time',
    'create_time',
    'visit_num',
    'download_num',
    'storage_num',
    'name',
  ]);
  const sort = sortableColumns.has(query.sort) ? query.sort : 'approve_time';
  const direction = String(query.direction || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

  values.push(limit, offset);

  const sql = `
    SELECT ${resourceColumns}, count(*) OVER() AS total_count
    FROM kxsj_resources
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

export async function getKxsjResource(idOrSourceId) {
  const result = await pool.query(
    `SELECT ${resourceColumns}, raw
     FROM kxsj_resources
     WHERE id::text = $1 OR source_id = $1 OR root_id = $1 OR resources_id = $1`,
    [idOrSourceId],
  );

  return result.rows[0] ?? null;
}

export async function getKxsjResourceStats() {
  const result = await pool.query(`
    SELECT
      COUNT(*)::int AS total_resources,
      COUNT(*) FILTER (WHERE privacy_type = 'open')::int AS open_resources,
      COUNT(*) FILTER (WHERE doi IS NOT NULL AND doi <> '')::int AS doi_resources,
      COUNT(DISTINCT organization_name) FILTER (WHERE organization_name IS NOT NULL AND organization_name <> '')::int AS organizations,
      COALESCE(SUM(visit_num), 0)::bigint AS total_visit_num,
      COALESCE(SUM(download_num), 0)::bigint AS total_download_num,
      COALESCE(SUM(storage_num), 0)::bigint AS total_storage_num,
      COUNT(*) FILTER (WHERE approve_time >= NOW() - INTERVAL '30 days')::int AS approved_in_30_days,
      COUNT(*) FILTER (WHERE create_time >= NOW() - INTERVAL '30 days')::int AS created_in_30_days
    FROM kxsj_resources
  `);

  const row = result.rows[0];
  return {
    totalResources: Number(row.total_resources),
    openResources: Number(row.open_resources),
    doiResources: Number(row.doi_resources),
    organizations: Number(row.organizations),
    totalVisitNum: Number(row.total_visit_num),
    totalDownloadNum: Number(row.total_download_num),
    totalStorageNum: Number(row.total_storage_num),
    approvedIn30Days: Number(row.approved_in_30_days),
    createdIn30Days: Number(row.created_in_30_days),
  };
}

async function facetQuery(column, whereSql = `${column} IS NOT NULL AND ${column} <> ''`) {
  const result = await pool.query(`
    SELECT ${column} AS name, COUNT(*)::int AS count
    FROM kxsj_resources
    WHERE ${whereSql}
    GROUP BY ${column}
    ORDER BY count DESC, name
    LIMIT 50
  `);
  return result.rows;
}

async function arrayFacetQuery(column, limit = 100) {
  const result = await pool.query(`
    SELECT item AS name, COUNT(*)::int AS count
    FROM kxsj_resources, UNNEST(${column}) AS item
    WHERE item IS NOT NULL AND item <> ''
    GROUP BY item
    ORDER BY count DESC, name
    LIMIT ${limit}
  `);
  return result.rows;
}

export async function getKxsjCenterStats() {
  const result = await pool.query(`
    SELECT
      center_name                                                         AS name,
      COUNT(*)::int                                                       AS total,
      COUNT(*) FILTER (WHERE privacy_type = 'open')::int                 AS open_count,
      COUNT(*) FILTER (WHERE privacy_type <> 'open'
                         AND privacy_type IS NOT NULL
                         AND privacy_type <> '')::int                    AS restricted_count,
      MAX(approve_time)                                                   AS latest_update
    FROM kxsj_resources
    WHERE center_name IS NOT NULL AND center_name <> ''
    GROUP BY center_name
    ORDER BY total DESC
  `);
  return result.rows.map((r) => ({
    name:            r.name,
    total:           Number(r.total),
    openCount:       Number(r.open_count),
    restrictedCount: Number(r.restricted_count),
    latestUpdate:    r.latest_update ?? null,
  }));
}

export async function getKxsjOrgStats() {
  const result = await pool.query(`
    SELECT
      organization_name                                                   AS name,
      COUNT(*)::int                                                       AS total,
      COUNT(*) FILTER (WHERE privacy_type = 'open')::int                 AS open_count,
      COUNT(*) FILTER (WHERE privacy_type <> 'open'
                         AND privacy_type IS NOT NULL
                         AND privacy_type <> '')::int                    AS restricted_count,
      MAX(approve_time)                                                   AS latest_update
    FROM kxsj_resources
    WHERE organization_name IS NOT NULL AND organization_name <> ''
    GROUP BY organization_name
    ORDER BY total DESC
    LIMIT 50
  `);
  return result.rows.map((r) => ({
    name:            r.name,
    total:           Number(r.total),
    openCount:       Number(r.open_count),
    restrictedCount: Number(r.restricted_count),
    latestUpdate:    r.latest_update ?? null,
  }));
}

export async function getKxsjResourceFacets() {
  const [
    resourceTypes,
    templates,
    subjects,
    regions,
    organizations,
    privacy,
    licenses,
    keywords,
    centers,
  ] = await Promise.all([
    facetQuery('resource_type_name'),
    facetQuery('template_name'),
    arrayFacetQuery('subjects'),
    facetQuery('region'),
    facetQuery('organization_name'),
    facetQuery('privacy_type'),
    facetQuery('license'),
    arrayFacetQuery('keywords'),
    facetQuery('center_name'),
  ]);

  return {
    resourceTypes,
    templates,
    subjects,
    regions,
    organizations,
    privacy,
    licenses,
    keywords,
    centers,
  };
}

export async function getKxsjResourceThemes() {
  const themes = await Promise.all(KXSJ_THEME_DEFINITIONS.map(async (theme) => {
    const values = [];
    const whereSql = buildTermClauses(theme.searchTerms, values).join(' OR ');
    const result = await pool.query(
      `
        WITH matched AS (
          SELECT *
          FROM kxsj_resources
          WHERE ${whereSql}
        ),
        top_org AS (
          SELECT organization_name AS name
          FROM matched
          WHERE organization_name IS NOT NULL AND organization_name <> ''
          GROUP BY organization_name
          ORDER BY COUNT(*) DESC, organization_name
          LIMIT 1
        ),
        top_keywords AS (
          SELECT keyword AS name
          FROM matched, UNNEST(keywords) AS keyword
          WHERE keyword IS NOT NULL AND keyword <> ''
          GROUP BY keyword
          ORDER BY COUNT(*) DESC, keyword
          LIMIT 6
        )
        SELECT
          COUNT(*)::int AS count,
          GREATEST(MAX(approve_time), MAX(create_time)) AS latest_update,
          (SELECT name FROM top_org) AS top_org,
          COALESCE((SELECT ARRAY_AGG(name) FROM top_keywords), '{}') AS top_keywords
        FROM matched
      `,
      values,
    );

    const row = result.rows[0] ?? {};
    return {
      ...theme,
      count: Number(row.count ?? 0),
      latestUpdate: row.latest_update ?? null,
      topOrg: row.top_org ?? null,
      topKeywords: row.top_keywords?.length ? row.top_keywords : theme.keywords,
    };
  }));

  return themes
    .filter((theme) => theme.count > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh'));
}

export async function listKxsjSpecials(query) {
  const limit = Math.min(Number(query.limit || 20), 100);
  const offset = Math.max(Number(query.offset || 0), 0);
  const values = [];
  const where = [];

  if (query.q) {
    values.push(`%${query.q}%`);
    where.push(`(
      name ILIKE $${values.length}
      OR description ILIKE $${values.length}
      OR EXISTS (
        SELECT 1 FROM unnest(tags) tag
        WHERE tag ILIKE $${values.length}
      )
    )`);
  }

  values.push(limit, offset);
  const result = await pool.query(
    `
      SELECT
        id,
        source_id,
        name,
        name_en,
        description,
        tags,
        resources_num,
        storage_num,
        visit_num,
        download_num,
        logo_url,
        create_time,
        count(*) OVER() AS total_count
      FROM kxsj_specials
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY resources_num DESC NULLS LAST, id DESC
      LIMIT $${values.length - 1}
      OFFSET $${values.length}
    `,
    values,
  );

  const total = result.rows[0] ? Number(result.rows[0].total_count) : 0;
  const data = result.rows.map(({ total_count, ...row }) => row);
  return { data, total, limit, offset };
}

export async function getKxsjSpecial(idOrSourceId) {
  const result = await pool.query(
    `SELECT *
     FROM kxsj_specials
     WHERE id::text = $1 OR source_id = $1`,
    [idOrSourceId],
  );
  return result.rows[0] ?? null;
}
