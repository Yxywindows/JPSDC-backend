import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, withTransaction } from '../db/pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const BASE_URL = 'https://kxsj.jssic.cn';

const resourcesFile = process.env.KXSJ_RESOURCES_FILE || 'kxsj_output/resources.jsonl';
const specialsFile = process.env.KXSJ_SPECIALS_FILE || 'kxsj_output/specials.jsonl';
const jsonbColumns = new Set([
  'authors',
  'file_formats',
  'suffix_storage',
  'resources',
  'raw',
]);

const KXSJ_CENTERS = [
  { code: 0, name: '脑机接口' },
  { code: 1, name: '工业人工智能' },
  { code: 2, name: '智能药学' },
  { code: 3, name: '农业种质资源与生物育种' },
  { code: 4, name: '特钢材料' },
  { code: 5, name: '水域生态' },
  { code: 6, name: '地理空间智能与人地系统' },
];

const CENTER_RULES = [
  { ...KXSJ_CENTERS[0], strong: ['脑机接口', '脑电', '帕金森', '脑出血'], normal: ['脊髓', '神经', '康复', '双光子', '微电极'] },
  { ...KXSJ_CENTERS[1], strong: ['工业人工智能', '工业视觉', '具身', 'KITTI', '目标检测', '机器人'], normal: ['人工智能', '无人机', '工程机械', '点云', '仿真', '智能感知', '直流配电', '光伏'] },
  { ...KXSJ_CENTERS[2], strong: ['智能药学', '药学', '中医学', '中药', '药物', '抗菌肽'], normal: ['化合物', '蛋白', '基因组', '多肽', '病理', '医学影像', '公共卫生', '分子生物', '民族医学'] },
  { ...KXSJ_CENTERS[3], strong: ['农业种质', '生物育种', '种质', '育种', '农业资源与环境', '农业耕地与土壤'], normal: ['小麦', '水稻', '玉米', '作物', '农田', '肥料', '蔬菜', '土壤', '生物质炭', '基因型', 'DNA指纹'] },
  { ...KXSJ_CENTERS[4], strong: ['特钢', '钢铁', '冶金', '南钢', 'SAE9254', '合金钢'], normal: ['钢材', '轧制'] },
  { ...KXSJ_CENTERS[5], strong: ['水域生态', '太湖', '洪泽湖', '水环境', '水质'], normal: ['湖泊', '河流', '水文', '透明度', '总磷', '总氮', '叶绿素', '蓝藻', '湿地', '近岸海', '流域', '溶解氧', '氨氮'] },
  { ...KXSJ_CENTERS[6], strong: ['地理空间', '人地系统', 'GeoAI', '遥感', 'Landsat', 'GIS'], normal: ['地理', '空间', '土地', '国土', '人口', '公共服务', '生态安全', '高标准农田', '蒸散发', '植被', '长三角'] },
];

function resolveRootFile(filePath) {
  return path.isAbsolute(filePath) ? filePath : path.resolve(ROOT_DIR, filePath);
}

async function readJsonl(filePath) {
  const source = await fs.readFile(filePath, 'utf8');
  return source
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
}

function toArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value.map(String).map((item) => item.trim()).filter(Boolean) : [String(value).trim()].filter(Boolean);
}

function toInteger(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number.parseInt(String(value), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function toDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function nullIfBlank(value) {
  if (value === null || value === undefined || value === '') return null;
  return String(value);
}

function normalizeLogo(value, prefix) {
  if (!value) return null;
  if (String(value).startsWith('http')) return String(value);
  if (String(value).startsWith('/')) return `${BASE_URL}${value}`;
  return `${BASE_URL}${prefix}${value}`;
}

function findOrganizationName(author) {
  if (!Array.isArray(author)) return null;
  for (const item of author) {
    if (!item || typeof item !== 'object') continue;
    const org = item.Organization;
    if (org?.name) return org.name;
    if (item['@type'] === 'Organization' && item.name) return item.name;
    if (item.name) return item.name;
  }
  return null;
}

function stringifyForClassify(value) {
  if (!value) return '';
  if (Array.isArray(value)) return value.map(stringifyForClassify).join(' ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function countMatches(text, words) {
  return words.filter((word) => text.includes(word.toLowerCase())).length;
}

function inferCenter(row) {
  const text = [
    row.name,
    row.description,
    row.detailedDescription,
    row.templateName,
    row.subject,
    row.keywords,
    row.correspondingAuthorName,
    row.unitName,
    row.author,
  ].map(stringifyForClassify).join(' ').toLowerCase();

  const scores = CENTER_RULES
    .map((rule) => ({
      code: rule.code,
      name: rule.name,
      score: countMatches(text, rule.strong) * 3 + countMatches(text, rule.normal),
    }))
    .sort((a, b) => b.score - a.score);

  const best = scores[0];
  if (!best || best.score <= 0) {
    return { center_code: 6, center_name: '地理空间智能与人地系统', center_confidence: 0.3 };
  }

  const secondScore = scores[1]?.score ?? 0;
  const confidence = best.score > secondScore
    ? Math.min(0.95, 0.65 + best.score * 0.04)
    : 0.5;

  return {
    center_code: best.code,
    center_name: best.name,
    center_confidence: Number(confidence.toFixed(2)),
  };
}

function normalizeResourceTypeName(row) {
  const value = nullIfBlank(row.resourceTypeName);
  if (value && value !== row.resourceType) return value;
  const map = {
    11: '数据集',
    13: '报告',
    14: '论文',
    16: '专利',
    17: '标准',
    19: '软件',
    43: '软著',
    99: '其他',
  };
  return map[String(row.resourceType)] || value;
}

function normalizeResource(row) {
  const privacy = row.privacyPolicy && typeof row.privacyPolicy === 'object' ? row.privacyPolicy : {};
  const sourceId = nullIfBlank(row.id);
  if (!sourceId) {
    throw new Error(`missing KXSJ resource id name=${row.name ?? ''}`);
  }
  const center = inferCenter(row);

  return {
    source_id: sourceId,
    root_id: nullIfBlank(row.rootId),
    resources_id: nullIfBlank(row.resourcesId),
    es_id: nullIfBlank(row.es_id),
    center_code: center.center_code,
    center_name: center.center_name,
    center_confidence: center.center_confidence,
    name: nullIfBlank(row.name) || '未命名资源',
    name_en: nullIfBlank(row.name_en),
    description: nullIfBlank(row.description),
    detailed_description: nullIfBlank(row.detailedDescription),
    resource_type: nullIfBlank(row.resourceType),
    resource_type_name: normalizeResourceTypeName(row),
    template_name: nullIfBlank(row.templateName),
    subjects: toArray(row.subject),
    subject_en: toArray(row.subjectEn),
    keywords: toArray(row.keywords),
    keywords_en: toArray(row.keywords_en),
    authors: Array.isArray(row.author) ? row.author : [],
    organization_name: findOrganizationName(row.author) || nullIfBlank(row.unitName),
    region: nullIfBlank(row.region),
    data_time: nullIfBlank(row.dataTime),
    doi: nullIfBlank(row.doi),
    cstr: nullIfBlank(row.cstr),
    license: nullIfBlank(row.license),
    privacy_type: nullIfBlank(privacy.type),
    privacy_condition: nullIfBlank(privacy.condition),
    privacy_open_date: toDate(privacy.openDate),
    storage_num: toInteger(row.storageNum),
    file_count: toInteger(row.fileCount),
    structured_count: toInteger(row.structuredCount),
    visit_num: toInteger(row.visitNum) ?? 0,
    download_num: toInteger(row.downloadNum) ?? 0,
    follow_num: toInteger(row.followNum) ?? 0,
    status: nullIfBlank(row.status),
    release_type: nullIfBlank(row.releaseType),
    version: nullIfBlank(row.version),
    logo_url: normalizeLogo(row.dataSetLogoUrl, '/api/datasetLogo/'),
    file_formats: Array.isArray(row.fileFormatNew) ? row.fileFormatNew : [],
    suffix_storage: Array.isArray(row.suffixStorageNumNew) ? row.suffixStorageNumNew : [],
    corresponding_author_name: nullIfBlank(row.correspondingAuthorName),
    corresponding_author_email: nullIfBlank(row.correspondingAuthor),
    unit_name: nullIfBlank(row.unitName),
    unit_address: nullIfBlank(row.unitAddress),
    unit_postal_code: nullIfBlank(row.unitPostalCode),
    approve_time: toDate(row.approveTime),
    create_time: toDate(row.createTime),
    raw: row,
  };
}

function normalizeSpecial(row) {
  const sourceId = nullIfBlank(row.id);
  if (!sourceId) {
    throw new Error(`missing KXSJ special id name=${row.specialName ?? ''}`);
  }

  return {
    source_id: sourceId,
    name: nullIfBlank(row.specialName) || '未命名专题',
    name_en: nullIfBlank(row.specialNameEn),
    description: nullIfBlank(row.specialDesc),
    description_en: nullIfBlank(row.specialDescEn),
    tags: toArray(row.specialTag),
    tags_en: toArray(row.specialTagEn),
    resources: Array.isArray(row.resources) ? row.resources : [],
    resources_num: toInteger(row.resourcesNum) ?? 0,
    storage_num: toInteger(row.storageNum),
    visit_num: toInteger(row.visitNum) ?? 0,
    download_num: toInteger(row.downloadNum) ?? 0,
    logo_url: normalizeLogo(row.logo, '/api/specialLogo/'),
    create_time: toDate(row.createTime),
    raw: row,
  };
}

async function upsert(client, table, row, conflictColumn) {
  const columns = Object.keys(row);
  const placeholders = columns.map((_, index) => `$${index + 1}`);
  const values = columns.map((column) => {
    const value = row[column];
    if (value instanceof Date) return value.toISOString();
    if (jsonbColumns.has(column)) return JSON.stringify(value ?? null);
    return value;
  });
  const updateSet = columns
    .filter((column) => column !== conflictColumn)
    .map((column) => `${column} = EXCLUDED.${column}`)
    .join(', ');

  await client.query(
    `
      INSERT INTO ${table} (${columns.join(', ')})
      VALUES (${placeholders.join(', ')})
      ON CONFLICT (${conflictColumn}) DO UPDATE SET
        ${updateSet},
        updated_at = now()
    `,
    values,
  );
}

async function importRows(table, rows, normalize) {
  let success = 0;
  await withTransaction(async (client) => {
    for (const raw of rows) {
      const row = normalize(raw);
      await upsert(client, table, row, 'source_id');
      success += 1;
    }
  });
  return success;
}

async function main() {
  const resourcePath = resolveRootFile(resourcesFile);
  const specialPath = resolveRootFile(specialsFile);

  const resources = await readJsonl(resourcePath);
  const specials = await readJsonl(specialPath);

  console.log(`loaded resources=${resources.length} from ${resourcePath}`);
  console.log(`loaded specials=${specials.length} from ${specialPath}`);

  const resourceSuccess = await importRows('kxsj_resources', resources, normalizeResource);
  const specialSuccess = await importRows('kxsj_specials', specials, normalizeSpecial);

  console.log(`KXSJ import finished: resources=${resourceSuccess}, specials=${specialSuccess}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
