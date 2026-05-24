import https from 'node:https';
import axios from 'axios';
import httpsProxyAgent from 'https-proxy-agent';
import {
  parseKxsjFacets,
  parseKxsjResource as parseKxsjResourceRow,
  parseKxsjResourceListResponse,
  parseKxsjSpecialListResponse,
  parseKxsjStats,
} from './kxsjLiveParsers.js';

const { HttpsProxyAgent } = httpsProxyAgent;

const BASE_URL = process.env.KXSJ_BASE_URL || 'https://kxsj.jssic.cn';
const TIMEOUT_MS = Number(process.env.KXSJ_TIMEOUT_MS || 20000);
const PROXY_URL = process.env.KXSJ_PROXY_URL || '';
const CACHE_TTL_MS = Number(process.env.KXSJ_CACHE_TTL_MS || 60000);
const FACETS_CACHE_TTL_MS = Number(process.env.KXSJ_FACETS_CACHE_TTL_MS || 30000);
const STATS_CACHE_TTL_MS = Number(process.env.KXSJ_STATS_CACHE_TTL_MS || 60000);
const DETAIL_CACHE_TTL_MS = Number(process.env.KXSJ_DETAIL_CACHE_TTL_MS || 300000);
const SPECIALS_CACHE_TTL_MS = Number(process.env.KXSJ_SPECIALS_CACHE_TTL_MS || 60000);
const HOME_CACHE_TTL_MS = Number(process.env.KXSJ_HOME_CACHE_TTL_MS || 60000);
const CACHE_MAX_ENTRIES = Number(process.env.KXSJ_CACHE_MAX_ENTRIES || 300);

const RESOURCE_TYPE_NAME_TO_CODE = {
  数据集: '11',
  报告: '13',
  论文: '14',
  专利: '16',
  标准: '17',
  软件: '19',
  软著: '43',
  其他: '99',
};

const RESOURCE_TYPE_CODE_TO_NAME = Object.fromEntries(
  Object.entries(RESOURCE_TYPE_NAME_TO_CODE).map(([name, code]) => [code, name]),
);

const PRIVACY_VALUE_MAP = {
  open: 'open',
  condition: 'condition',
  protect: 'protect',
  notOpen: 'notOpen',
  开放共享: 'open',
  开放: 'open',
  条件共享: 'condition',
  受限共享: 'condition',
  保护期: 'protect',
  暂不开放: 'notOpen',
  不开放: 'notOpen',
};

const SORT_FIELD_MAP = {
  approve_time: 'approveTime',
  create_time: 'createTime',
  visit_num: 'visitNum',
  download_num: 'downloadNum',
  storage_num: 'storageNum',
  name: 'name',
};

const httpsAgent = PROXY_URL
  ? new HttpsProxyAgent(PROXY_URL)
  : new https.Agent({
      rejectUnauthorized: process.env.KXSJ_REJECT_UNAUTHORIZED === 'true',
    });

const client = axios.create({
  baseURL: BASE_URL,
  timeout: TIMEOUT_MS,
  proxy: false,
  httpsAgent,
  headers: {
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    Origin: BASE_URL,
    Referer: `${BASE_URL}/source`,
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome Safari/537.36',
  },
});

const liveCache = new Map();
const pendingCache = new Map();

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
    .join(',')}}`;
}

function shouldUseCache(query = {}) {
  const cache = String(query.cache ?? '').toLowerCase();
  const noCache = String(query.noCache ?? query.nocache ?? '').toLowerCase();
  return !['0', 'false', 'no'].includes(cache) && !['1', 'true', 'yes'].includes(noCache);
}

function pruneCache() {
  while (liveCache.size > CACHE_MAX_ENTRIES) {
    const oldestKey = liveCache.keys().next().value;
    if (!oldestKey) break;
    liveCache.delete(oldestKey);
  }
}

async function cached(key, ttlMs, loader, { enabled = true } = {}) {
  if (!enabled || ttlMs <= 0) return loader();

  const now = Date.now();
  const existing = liveCache.get(key);
  if (existing && existing.expiresAt > now) return existing.value;
  if (existing) liveCache.delete(key);

  if (pendingCache.has(key)) return pendingCache.get(key);

  const pending = loader()
    .then((value) => {
      liveCache.set(key, { value, expiresAt: Date.now() + ttlMs });
      pruneCache();
      return value;
    })
    .finally(() => pendingCache.delete(key));

  pendingCache.set(key, pending);
  return pending;
}

function toInteger(value, fallback = 0) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value.filter(Boolean) : [value].filter(Boolean);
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
    if (item.Organization?.name) return item.Organization.name;
    if (item['@type'] === 'Organization' && item.name) return item.name;
    if (item.name) return item.name;
  }
  return null;
}

function resourceTypeName(row) {
  if (row.resourceTypeName && row.resourceTypeName !== row.resourceType) return row.resourceTypeName;
  return RESOURCE_TYPE_CODE_TO_NAME[String(row.resourceType)] || row.resourceTypeName || null;
}

function addEqFilter(esParameter, field, fieldType, fieldName, value, extra = {}) {
  if (value === undefined || value === null || value === '') return;
  esParameter.push({
    field,
    fieldType,
    fieldName,
    connector: 'and',
    operator: 'EQ',
    value: String(value),
    ...extra,
  });
}

function addLikeFilter(esParameter, field, fieldType, fieldName, value) {
  if (value === undefined || value === null || value === '') return;
  esParameter.push({
    field,
    fieldType,
    fieldName,
    connector: 'and',
    operator: 'LIKE',
    value: String(value).trim(),
  });
}

function normalizePrivacyValue(value) {
  if (value === undefined || value === null || value === '') return '';
  return PRIVACY_VALUE_MAP[String(value).trim()] || String(value).trim();
}

export function buildKxsjResourcePayload(query = {}) {
  const limit = Math.min(Math.max(toInteger(query.limit, 20), 1), 100);
  const offset = Math.max(toInteger(query.offset, 0), 0);
  const page = Math.floor(offset / limit);
  const esParameter = [];

  const resourceType = query.resourceType || RESOURCE_TYPE_NAME_TO_CODE[query.resourceTypeName];
  addEqFilter(esParameter, 'resourceType', 'text', '资源类型', resourceType);
  addEqFilter(esParameter, 'subjectArea', 'subjectArea', '学科领域', query.centerName, { type: 'left' });
  addEqFilter(esParameter, 'subjectArea-Subject', 'subjectArea-Subject', '学科分类', query.subject, { type: 'left' });
  addEqFilter(esParameter, 'keywords', 'textTabMany', '关键词', query.keyword);
  addEqFilter(esParameter, 'templateName', 'text', '数据集来源模板', query.template || query.templateName);
  addEqFilter(esParameter, 'privacyPolicy.type', 'privacyPolicy', '共享方式', normalizePrivacyValue(query.privacy));
  addEqFilter(esParameter, 'license', 'text', '许可协议', query.license);
  addLikeFilter(esParameter, 'approveTime', '', '年份', query.year);
  addLikeFilter(esParameter, 'author', 'author', '作者/机构', query.organization);
  addLikeFilter(esParameter, 'region', 'text', '区域', query.region);
  addLikeFilter(esParameter, 'name', 'text', '数据名称', query.q);

  const sortField = SORT_FIELD_MAP[query.sort] || 'approveTime';
  const direction = String(query.direction || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';

  return {
    aggregations: [
      { field: 'resourceType', fieldType: '', size: 20 },
      { field: 'subjectArea', fieldType: 'subjectArea', size: 20 },
      { field: 'privacyPolicy.type', fieldType: 'privacyPolicy', size: 20 },
      { field: 'approveTime', fieldType: '', size: 50 },
      { field: 'templateName', fieldType: 'text', size: 50 },
    ],
    esParameter,
    highlight: [
      { color: 'red', highlightField: 'name' },
      { color: 'red', highlightField: 'description' },
    ],
    page,
    pageSize: limit,
    sorts: [{ field: sortField, fieldType: '', order: direction }],
  };
}

export async function postKxsjResourcePayload(payload) {
  const response = await client.post('/api/index/getIndexAllResourceByES', payload, {
    headers: { 'Content-Type': 'application/json;charset=UTF-8' },
  });
  return response.data;
}

export async function requestKxsjJson(method, path, { params, payload } = {}) {
  const response = await client.request({
    method,
    url: path,
    params,
    data: payload,
    headers: payload ? { 'Content-Type': 'application/json;charset=UTF-8' } : undefined,
  });
  return response.data;
}

export function normalizeKxsjResource(row, context = {}) {
  return parseKxsjResourceRow(row, context);
}

function flattenSubjectItems(items = [], out = []) {
  for (const item of items) {
    if (!item) continue;
    if (item.fieldType === 'subjectArea-Subject') {
      out.push({ name: item.sign || item.name, count: Number(item.value ?? 0) });
    }
    if (Array.isArray(item.subject)) flattenSubjectItems(item.subject, out);
  }
  return out;
}

function uniqueFacet(items) {
  const acc = new Map();
  for (const item of items) {
    if (!item?.name) continue;
    acc.set(item.name, (acc.get(item.name) ?? 0) + Number(item.count ?? 0));
  }
  return Array.from(acc.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh'));
}

export function normalizeKxsjFacets(raw) {
  return parseKxsjFacets(raw);
}

export async function getKxsjHomeLive(query = {}) {
  return cached('home', HOME_CACHE_TTL_MS, async () => {
    return requestKxsjJson('GET', '/api/index/get/home');
  }, { enabled: shouldUseCache(query) });
}

export async function getKxsjHomeSubjectAreasLive(query = {}) {
  const raw = await getKxsjHomeLive(query);
  return raw?.data?.subjectAreas || [];
}

export async function listKxsjResourcesLive(query = {}) {
  const payload = buildKxsjResourcePayload(query);
  const key = `resources:${stableStringify(payload)}:${query.centerName || ''}`;
  return cached(key, CACHE_TTL_MS, async () => {
    const raw = await postKxsjResourcePayload(payload);
    return parseKxsjResourceListResponse(raw, { payload, centerName: query.centerName || null });
  }, { enabled: shouldUseCache(query) });
}

export async function getKxsjResourceLive(idOrSourceId, query = {}) {
  const detailId = String(idOrSourceId);
  const examine = query.examine ?? 0;
  const centerName = query.centerName || null;
  const key = `resource-detail:${detailId}:${examine}:${centerName || ''}`;
  return cached(key, DETAIL_CACHE_TTL_MS, async () => {
    let detailError = null;
    try {
      const rawDetail = await requestKxsjJson('GET', '/api/resources/getResourcesDetails', {
        params: { id: detailId, examine },
      });
      if (rawDetail?.data) return normalizeKxsjResource(rawDetail.data, { centerName });
    } catch (error) {
      detailError = error;
    }

    const attempts = [
      { field: 'id', fieldType: 'text', fieldName: '资源 ID' },
      { field: '_id', fieldType: 'text', fieldName: 'Resource _id' },
      { field: 'es_id', fieldType: 'text', fieldName: 'ES ID' },
      { field: 'rootId', fieldType: 'text', fieldName: 'Root ID' },
      { field: 'resourcesId', fieldType: 'text', fieldName: 'Resources ID' },
    ];

    for (const attempt of attempts) {
      const payload = buildKxsjResourcePayload({ limit: 10 });
      payload.esParameter.push({
        ...attempt,
        connector: 'and',
        operator: 'EQ',
        value: detailId,
      });
      const raw = await postKxsjResourcePayload(payload);
      const rows = raw?.data?.sourceList || [];
      const match = rows.find((row) =>
        row._id === detailId
        || row.id === detailId
        || row.es_id === detailId
        || row.rootId === detailId
        || row.resourcesId === detailId);
      if (match) return normalizeKxsjResource(match, { centerName });
    }

    if (detailError) throw detailError;
    return null;
  }, { enabled: shouldUseCache(query) });
}

export async function getKxsjResourceFacetsLive(query = {}) {
  const payload = buildKxsjResourcePayload({ ...query, limit: 1, offset: 0 });
  const key = `resource-facets:${stableStringify(payload)}`;
  return cached(key, FACETS_CACHE_TTL_MS, async () => {
    const raw = await postKxsjResourcePayload(payload);
    return normalizeKxsjFacets(raw);
  }, { enabled: shouldUseCache(query) });
}

export async function getKxsjResourceStatsLive(query = {}) {
  const payload = buildKxsjResourcePayload({ limit: 1, offset: 0 });
  return cached(`resource-stats:${stableStringify(payload)}`, STATS_CACHE_TTL_MS, async () => {
    const raw = await postKxsjResourcePayload(payload);
    return parseKxsjStats(raw);
  }, { enabled: shouldUseCache(query) });
}

export async function listKxsjSpecialsLive(query = {}) {
  const limit = Math.min(Math.max(toInteger(query.limit, 20), 1), 100);
  const offset = Math.max(toInteger(query.offset, 0), 0);
  const params = {
    pageOffset: offset,
    pageSize: limit,
    specialDesc: query.q || '',
    specialName: query.q || '',
    sort: 'desc&resourcesNum',
  };
  const key = `specials:${stableStringify(params)}`;
  return cached(key, SPECIALS_CACHE_TTL_MS, async () => {
    const raw = await requestKxsjJson('GET', '/api/special/findAllSpecial', { params });
    const data = raw?.data || {};
    const rows = Array.isArray(data.list) ? data.list : [];
    return parseKxsjSpecialListResponse({ ...raw, data: { ...data, list: rows } }, { limit, offset });
  }, { enabled: shouldUseCache(query) });
}

export async function getKxsjSpecialLive(idOrSourceId, query = {}) {
  const key = `special-detail:${String(idOrSourceId)}`;
  return cached(key, SPECIALS_CACHE_TTL_MS, async () => {
    const result = await listKxsjSpecialsLive({ limit: 100, offset: 0 });
    return result.data.find((item) => item.source_id === idOrSourceId || String(item.id) === idOrSourceId) || null;
  }, { enabled: shouldUseCache(query) });
}
