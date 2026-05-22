import { pool } from '../db/pool.js';

// ── 省级地名规范化 ─────────────────────────────────────────────────
// region 字段原始值可能是简称（"江苏"）、全称（"江苏省"）或城市名（"南京"）。
// 统一映射到 DataV GeoJSON 标准省名，聚合后前端可直接绑定地图，无需二次处理。
const PROVINCE_NORM = {
  '北京': '北京市', '上海': '上海市', '天津': '天津市', '重庆': '重庆市',
  '河北': '河北省', '山西': '山西省', '内蒙古': '内蒙古自治区',
  '辽宁': '辽宁省', '吉林': '吉林省', '黑龙江': '黑龙江省',
  '江苏': '江苏省', '浙江': '浙江省', '安徽': '安徽省',
  '福建': '福建省', '江西': '江西省', '山东': '山东省',
  '河南': '河南省', '湖北': '湖北省', '湖南': '湖南省',
  '广东': '广东省', '广西': '广西壮族自治区', '海南': '海南省',
  '四川': '四川省', '贵州': '贵州省', '云南': '云南省',
  '西藏': '西藏自治区', '陕西': '陕西省', '甘肃': '甘肃省',
  '青海': '青海省', '宁夏': '宁夏回族自治区', '新疆': '新疆维吾尔自治区',
  '香港': '香港特别行政区', '澳门': '澳门特别行政区', '台湾': '台湾省',
};
// 前缀匹配时优先匹配更长的键（避免"内蒙古"被"内蒙"误截）
const PROVINCE_ENTRIES = Object.entries(PROVINCE_NORM).sort((a, b) => b[0].length - a[0].length);
// 所有合法省名全称集合，用于识别已规范化的值
const VALID_PROVINCES = new Set(Object.values(PROVINCE_NORM));

// 湖泊、河流、城市等地理要素 → 所属省（不以省简称开头的情况）
const GEOGRAPHIC_FEATURES = {
  '太湖': '江苏省', '洪泽湖': '江苏省', '鄱阳湖': '江西省',
  '巢湖': '安徽省', '滇池': '云南省',
  // 江苏各市（不以"江苏"开头，单独列出）
  '南京': '江苏省', '扬州': '江苏省', '苏州': '江苏省',
  '无锡': '江苏省', '常州': '江苏省', '南通': '江苏省',
  '泰州': '江苏省', '淮安': '江苏省', '盐城': '江苏省',
  '镇江': '江苏省', '宿迁': '江苏省', '连云港': '江苏省',
  // 其他明确城市
  '儋州': '海南省', '大宝山': '广东省', '凡口': '广东省',
};
// 地理要素也按名称长度降序排列，防止短名提前截断
const FEATURE_ENTRIES = Object.entries(GEOGRAPHIC_FEATURES).sort((a, b) => b[0].length - a[0].length);

/**
 * 将任意 region 原始值规范化为标准省名。
 * 返回省全称字符串；无法归省则返回 null。
 *
 * 匹配顺序：
 *   1. 精确查表（简称 → 全称）
 *   2. 已是合法全称（透传）
 *   3. 地理要素前缀（湖泊/城市名）
 *   4. 省名前缀匹配（处理"江苏南京市"、"湖北省孝感市安陆市"等复合串）
 */
function normalizeProvince(raw) {
  if (!raw) return null;
  if (PROVINCE_NORM[raw]) return PROVINCE_NORM[raw];
  if (VALID_PROVINCES.has(raw)) return raw;
  for (const [feature, province] of FEATURE_ENTRIES) {
    if (raw === feature || raw.startsWith(feature)) return province;
  }
  for (const [short, full] of PROVINCE_ENTRIES) {
    if (raw.startsWith(short)) return full;
  }
  return null;  // 无法归省
}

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

async function facetQuery(column, { whereSql, extraWhere = '', values = [] } = {}) {
  const baseWhere = whereSql ?? `${column} IS NOT NULL AND ${column} <> ''`;
  const fullWhere = extraWhere ? `${baseWhere} AND ${extraWhere}` : baseWhere;
  const result = await pool.query(
    `SELECT ${column} AS name, COUNT(*)::int AS count
     FROM kxsj_resources
     WHERE ${fullWhere}
     GROUP BY ${column}
     ORDER BY count DESC, name
     LIMIT 50`,
    values,
  );
  return result.rows;
}

async function arrayFacetQuery(column, { limit = 100, extraWhere = '', values = [] } = {}) {
  const baseWhere = `item IS NOT NULL AND item <> ''`;
  const fullWhere = extraWhere ? `${baseWhere} AND ${extraWhere}` : baseWhere;
  const result = await pool.query(
    `SELECT item AS name, COUNT(*)::int AS count
     FROM kxsj_resources, UNNEST(${column}) AS item
     WHERE ${fullWhere}
     GROUP BY item
     ORDER BY count DESC, name
     LIMIT ${limit}`,
    values,
  );
  return result.rows;
}

/**
 * region 专用聚合：
 *   - 全量扫描（不设 LIMIT），规范化到省级后合并计数
 *   - 同步统计无 region 记录数 + 无法归省的记录数
 *   - 末尾追加 { name: '未归属', count: N } 汇总两类缺失
 */
async function regionFacetQuery() {
  const [rawResult, nullResult] = await Promise.all([
    pool.query(`
      SELECT region AS name, COUNT(*)::int AS count
      FROM kxsj_resources
      WHERE region IS NOT NULL AND region <> ''
      GROUP BY region
      ORDER BY count DESC, region
    `),
    pool.query(`
      SELECT COUNT(*)::int AS count
      FROM kxsj_resources
      WHERE region IS NULL OR region = ''
    `),
  ]);

  const acc = new Map();
  let unmappableCount = 0;

  for (const row of rawResult.rows) {
    const province = normalizeProvince(row.name);
    if (province) {
      acc.set(province, (acc.get(province) ?? 0) + row.count);
    } else {
      unmappableCount += row.count;  // 有 region 但无法归省
    }
  }

  const provinces = Array.from(acc.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh'));

  const nullCount = Number(nullResult.rows[0]?.count ?? 0);
  const totalUnassigned = nullCount + unmappableCount;
  if (totalUnassigned > 0) {
    provinces.push({ name: '未归属', count: totalUnassigned });
  }

  return provinces;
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
      MAX(approve_time)                                                   AS latest_update,
      COALESCE(SUM(visit_num), 0)::bigint                                AS visit_num,
      COALESCE(SUM(download_num), 0)::bigint                             AS download_num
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
    visitNum:        Number(r.visit_num),
    downloadNum:     Number(r.download_num),
  }));
}

export async function getKxsjGrowthTrend(days = 30) {
  const safeDays = Math.max(7, Math.min(90, Number(days) || 30));
  const result = await pool.query(
    `
    WITH dates AS (
      SELECT generate_series(
        CURRENT_DATE - ($1::int - 1),
        CURRENT_DATE,
        INTERVAL '1 day'
      )::date AS d
    ),
    created_counts AS (
      SELECT create_time::date AS date, COUNT(*)::int AS cnt
      FROM kxsj_resources
      WHERE create_time::date >= CURRENT_DATE - ($1::int - 1)
      GROUP BY create_time::date
    ),
    approved_counts AS (
      SELECT approve_time::date AS date, COUNT(*)::int AS cnt
      FROM kxsj_resources
      WHERE approve_time IS NOT NULL
        AND approve_time::date >= CURRENT_DATE - ($1::int - 1)
      GROUP BY approve_time::date
    )
    SELECT
      dates.d::text AS date,
      COALESCE(c.cnt, 0) AS created,
      COALESCE(a.cnt, 0) AS approved
    FROM dates
    LEFT JOIN created_counts c ON c.date = dates.d
    LEFT JOIN approved_counts a ON a.date = dates.d
    ORDER BY dates.d
    `,
    [safeDays],
  );
  return result.rows.map((r) => ({
    date:     r.date,
    created:  Number(r.created),
    approved: Number(r.approved),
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

export async function getKxsjResourceFacets({ centerName } = {}) {
  const extraWhere = centerName ? `center_name = $1` : '';
  const values = centerName ? [centerName] : [];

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
    facetQuery('resource_type_name', { extraWhere, values }),
    facetQuery('template_name', { extraWhere, values }),
    arrayFacetQuery('subjects', { extraWhere, values }),
    regionFacetQuery(),
    facetQuery('organization_name', { extraWhere, values }),
    facetQuery('privacy_type', { extraWhere, values }),
    facetQuery('license', { extraWhere, values }),
    arrayFacetQuery('keywords', { extraWhere, values }),
    facetQuery('center_name', { extraWhere, values }),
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
