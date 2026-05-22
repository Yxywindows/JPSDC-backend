const BASE_URL = process.env.KXSJ_BASE_URL || 'https://kxsj.jssic.cn';

export const RESOURCE_TYPE_NAME_TO_CODE = {
  数据集: '11',
  报告: '13',
  论文: '14',
  专利: '16',
  标准: '17',
  软件: '19',
  软著: '43',
  其他: '99',
};

export const RESOURCE_TYPE_CODE_TO_NAME = Object.fromEntries(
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

function findPublisherOrg(row) {
  if (row?.publish?.org) return row.publish.org;
  if (row?.organization?.name) return row.organization.name;
  return null;
}

function resourceTypeName(row) {
  if (row.resourceTypeName && row.resourceTypeName !== row.resourceType) return row.resourceTypeName;
  return RESOURCE_TYPE_CODE_TO_NAME[String(row.resourceType)] || row.resourceTypeName || null;
}

function extractDetailIdFromText(value) {
  if (!value || typeof value !== 'string') return null;
  const match = value.match(/\/dataDetails\/([A-Za-z0-9_-]+)/);
  return match?.[1] || null;
}

function resolveResourceDetailId(row) {
  const jsonIdText = row?.jsonId_html;
  const jsonId = extractDetailIdFromText(jsonIdText);
  return String(
    row?.rootId
      ?? row?.root_id
      ?? row?._id
      ?? jsonId
      ?? extractDetailIdFromText(row?.reference_link)
      ?? row?.resourcesId
      ?? row?.resources_id
      ?? row?.source_id
      ?? row?.id
      ?? '',
  );
}

export function parseKxsjResource(row, context = {}) {
  const privacy = row.privacyPolicy && typeof row.privacyPolicy === 'object' ? row.privacyPolicy : {};
  const centerName = row.subjectAreaName || row.centerName || context.centerName || null;
  const authors = Array.isArray(row.author) ? row.author : Array.isArray(row.authors) ? row.authors : [];

  return {
    id: null,
    source_id: resolveResourceDetailId(row),
    root_id: row.rootId ?? null,
    resources_id: row.resourcesId ?? null,
    center_code: null,
    center_name: centerName,
    center_confidence: centerName ? 1 : null,
    name: row.name ?? '未命名资源',
    name_en: row.name_en ?? null,
    description: row.description ?? null,
    detailed_description: row.detailedDescription ?? row.detailed_description ?? null,
    resource_type: row.resourceType ?? null,
    resource_type_name: resourceTypeName(row),
    template_name: row.templateName ?? null,
    subjects: toArray(row.subject ?? row.subjects),
    keywords: toArray(row.keywords),
    authors,
    organization_name: findOrganizationName(authors) || findPublisherOrg(row) || row.unitName || null,
    region: row.region ?? null,
    data_time: row.dataTime ?? null,
    doi: row.doi ?? null,
    cstr: row.cstr ?? null,
    license: row.license ?? null,
    privacy_type: privacy.type ?? null,
    privacy_condition: privacy.condition ?? null,
    privacy_open_date: privacy.openDate ?? null,
    storage_num: row.storageNum ?? null,
    file_count: row.fileCount ?? row.structuredRecordCount ?? null,
    structured_count: row.structuredCount ?? null,
    visit_num: Number(row.visitNum ?? 0),
    download_num: Number(row.downloadNum ?? 0),
    follow_num: Number(row.followNum ?? 0),
    status: row.status ?? null,
    release_type: row.releaseType ?? null,
    version: row.version ?? null,
    logo_url: normalizeLogo(row.dataSetLogoUrl ?? row.logoUrl ?? row.logo_url, '/api/datasetLogo/'),
    file_formats: Array.isArray(row.fileFormatNew) ? row.fileFormatNew : [],
    suffix_storage: Array.isArray(row.suffixStorageNumNew) ? row.suffixStorageNumNew : [],
    corresponding_author_name: row.correspondingAuthorName ?? null,
    corresponding_author_email: row.correspondingAuthor ?? null,
    unit_name: row.unitName ?? null,
    unit_address: row.unitAddress ?? null,
    unit_postal_code: row.unitPostalCode ?? null,
    approve_time: row.approveTime ?? null,
    create_time: row.createTime ?? null,
    raw: row,
  };
}

export function parseKxsjResourceListResponse(raw, { payload, centerName } = {}) {
  const data = raw?.data || {};
  const rows = Array.isArray(data.sourceList) ? data.sourceList : [];
  return {
    data: rows.map((row) => parseKxsjResource(row, { centerName })),
    total: Number(data.total ?? rows.length),
    limit: Number(data.pageSize ?? payload?.pageSize ?? rows.length),
    offset: Number(data.page ?? payload?.page ?? 0) * Number(data.pageSize ?? payload?.pageSize ?? rows.length),
    upstream: {
      code: raw?.code,
      message: raw?.message,
      payload: payload ?? null,
    },
  };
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

function filterListByField(filters, matcher) {
  const found = filters.find((filter) => (filter.list || []).some(matcher));
  return found?.list || [];
}

function mapFacetItems(items, { valueMapper = (item) => item.sign || item.name } = {}) {
  return uniqueFacet(items.map((item) => ({
    name: valueMapper(item),
    count: Number(item.value ?? 0),
  })));
}

function extractYear(value) {
  const match = String(value ?? '').match(/\b(19|20)\d{2}\b/);
  return match?.[0] || null;
}

function normalizePrivacyValue(value) {
  if (value === undefined || value === null || value === '') return null;
  return PRIVACY_VALUE_MAP[String(value).trim()] || String(value).trim();
}

export function parseKxsjFacets(raw) {
  const filters = raw?.data?.filters || [];
  const resourceTypeItems = filterListByField(filters, (item) => item.field === 'resourceType');
  const centerItems = filterListByField(filters, (item) => item.fieldType === 'subjectArea');
  const privacyItems = filterListByField(filters, (item) =>
    item.field === 'privacyPolicy' || item.field === 'privacyPolicy.type' || item.fieldType === 'privacyPolicy');
  const templateItems = filterListByField(filters, (item) => item.field === 'templateName');
  const yearItems = filterListByField(filters, (item) => item.field === 'approveTime');

  const resourceTypes = resourceTypeItems.map((item) => ({
    name: item.sign || RESOURCE_TYPE_CODE_TO_NAME[String(item.name)] || String(item.name),
    count: Number(item.value ?? 0),
  }));
  const centers = centerItems.map((item) => ({
    name: item.sign || item.name,
    count: Number(item.value ?? 0),
  }));
  const subjects = uniqueFacet(flattenSubjectItems(centerItems));
  const privacy = mapFacetItems(privacyItems, {
    valueMapper: (item) => normalizePrivacyValue(item.name || item.sign || item.type),
  }).filter((item) => item.name);
  const templates = mapFacetItems(templateItems);
  const years = mapFacetItems(yearItems, {
    valueMapper: (item) => extractYear(item.sign || item.name),
  }).filter((item) => item.name);

  return {
    resourceTypes,
    templates,
    subjects,
    regions: [],
    organizations: [],
    privacy,
    licenses: [],
    keywords: [],
    centers,
    years,
  };
}

export function parseKxsjStats(raw) {
  const total = Number(raw?.data?.total ?? 0);
  return {
    totalResources: total,
    openResources: 0,
    doiResources: 0,
    organizations: 0,
    totalVisitNum: 0,
    totalDownloadNum: 0,
    totalStorageNum: 0,
    approvedIn30Days: 0,
    createdIn30Days: 0,
    upstream: {
      code: raw?.code,
      message: raw?.message,
      note: '实时接口当前只从 getIndexAllResourceByES 精确得到 total，其余统计需要额外聚合接口或二次分页计算。',
    },
  };
}

export function parseKxsjSpecial(row) {
  return {
    id: null,
    source_id: String(row.id ?? ''),
    name: row.specialName ?? '未命名专题',
    name_en: row.specialNameEn ?? null,
    description: row.specialDesc ?? null,
    tags: toArray(row.specialTag),
    resources_num: Number(row.resourcesNum ?? 0),
    storage_num: row.storageNum ?? null,
    visit_num: Number(row.visitNum ?? 0),
    download_num: Number(row.downloadNum ?? 0),
    logo_url: normalizeLogo(row.logo, '/api/specialLogo/'),
    create_time: row.createTime ?? null,
    raw: row,
  };
}

export function parseKxsjSpecialListResponse(raw, { limit, offset } = {}) {
  const data = raw?.data || {};
  const rows = Array.isArray(data.list) ? data.list : [];
  return {
    data: rows.map(parseKxsjSpecial),
    total: Number(data.total ?? rows.length),
    limit: Number(data.pageSize ?? limit ?? rows.length),
    offset: Number(data.pageOffset ?? offset ?? 0),
    upstream: {
      code: raw?.code,
      message: raw?.message,
    },
  };
}
