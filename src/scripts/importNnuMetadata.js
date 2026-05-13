import axios from 'axios';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { pool, withTransaction } from '../db/pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveImportFile(filePath) {
  if (path.isAbsolute(filePath)) {
    return filePath;
  }

  return path.resolve(__dirname, '../../..', filePath);
}

function resolveRuntimeFile(filePath) {
  if (path.isAbsolute(filePath)) {
    return filePath;
  }

  return path.resolve(__dirname, '../..', filePath);
}

function getJsonErrorLocation(source, error) {
  const match = /position (\d+)/i.exec(error.message);

  if (!match) {
    return null;
  }

  const position = Number(match[1]);
  const before = source.slice(0, position);
  const lines = before.split(/\r?\n/);

  return {
    line: lines.length,
    column: lines[lines.length - 1].length + 1,
    position,
  };
}

async function readJsonArray(filePath) {
  const source = await fs.readFile(filePath, 'utf8');

  try {
    const data = JSON.parse(source);

    if (!Array.isArray(data)) {
      throw new Error('metadata source must be a JSON array');
    }

    return data;
  } catch (error) {
    const location = getJsonErrorLocation(source, error);

    if (location) {
      throw new Error(`invalid JSON at line ${location.line}, column ${location.column}: ${error.message}`);
    }

    throw error;
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRetryAfterMs(value) {
  if (!value) {
    return null;
  }

  const seconds = Number(value);

  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000);
  }

  const date = new Date(value);

  if (!Number.isNaN(date.getTime())) {
    return Math.max(0, date.getTime() - Date.now());
  }

  return null;
}

function toBigIntString(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  return String(value);
}

function toInteger(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const parsed = Number.parseInt(String(value), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function toBoolean(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  return Boolean(value);
}

function toDate(value) {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function splitKeywords(value) {
  if (!value) {
    return [];
  }

  if (Array.isArray(value)) {
    return value.map(String).map((item) => item.trim()).filter(Boolean);
  }

  return String(value)
    .split(/[,，;；、]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseFileSizeLabel(value) {
  if (!value) {
    return null;
  }

  const match = String(value).trim().match(/^([\d.]+)\s*(B|KB|MB|GB|TB)$/i);

  if (!match) {
    return null;
  }

  const amount = Number(match[1]);
  const unit = match[2].toUpperCase();
  const multiplier = {
    B: 1,
    KB: 1024,
    MB: 1024 ** 2,
    GB: 1024 ** 3,
    TB: 1024 ** 4,
  }[unit];

  return Math.round(amount * multiplier);
}

function normalizeApiPayload(item, fetchedPayload) {
  if (fetchedPayload) {
    return fetchedPayload;
  }

  if (item.api_data) {
    return {
      code: item.api_code ?? null,
      uuid: item.api_uuid ?? null,
      data: item.api_data,
      error: item.api_error ?? null,
    };
  }

  return null;
}

async function fetchApiPayload(item) {
  if (!config.importFetchApi || !item.api) {
    return null;
  }

  let lastError = null;

  for (let attempt = 1; attempt <= config.importApiRetries; attempt += 1) {
    try {
      const response = await axios.get(item.api, {
        timeout: config.importApiTimeoutMs,
        headers: {
          Accept: 'application/json, text/plain, */*',
          Referer: 'https://nnu.geodata.cn/data/dataresource.html',
          'User-Agent': 'Mozilla/5.0 metadata-importer',
        },
      });

      return response.data;
    } catch (error) {
      lastError = error;
      const status = error.response?.status;
      const retryable = !status || status === 408 || status === 429 || status >= 500;

      if (!retryable || attempt === config.importApiRetries) {
        break;
      }

      const retryAfterMs = getRetryAfterMs(error.response?.headers?.['retry-after']);
      const backoffMs = config.importApiDelayMs + Math.min(30000, 1000 * 2 ** (attempt - 1));
      const waitMs = Math.max(retryAfterMs ?? 0, backoffMs);
      console.warn(`api request failed, retrying attempt=${attempt + 1}/${config.importApiRetries} guid=${item.dataguid} status=${status ?? 'none'} waitMs=${waitMs} reason=${error.message}`);
      await delay(waitMs);
    }
  }

  throw lastError;
}

function normalizeDataset(item, apiPayload) {
  const apiData = apiPayload?.data ?? null;
  const guid = toBigIntString(apiData?.guid ?? item.dataguid);
  const fileSizeBytes = toBigIntString(apiData?.fileSize ?? parseFileSizeLabel(item.data_size));

  if (!guid) {
    throw new Error(`missing guid for item title=${item.title ?? ''}`);
  }

  return {
    source_id: toBigIntString(apiData?.id),
    guid,
    doc_id: toInteger(item.docid),
    doi: apiData?.doi ?? null,
    title: apiData?.title ?? item.title ?? '',
    keywords: splitKeywords(apiData?.keywords),
    description: apiData?.description ?? null,
    desc_datasource: apiData?.descDatasource ?? null,
    desc_method: apiData?.descMethod ?? null,
    desc_proj: apiData?.descProj ?? null,
    desc_quality: apiData?.descQuality ?? null,
    desc_others: apiData?.descOthers ?? null,
    discipline_code: apiData?.disciplineCode ?? null,
    discipline_name: apiData?.disciplineName ?? null,
    data_time_scale: toBoolean(apiData?.dataTimeScale),
    data_time_description: apiData?.dataTimeDescription ?? null,
    place_name: apiData?.placeName ?? null,
    organization_name: apiData?.organizationName ?? item.organization ?? null,
    organization_addr: apiData?.organizationAddr ?? null,
    organization_postcode: apiData?.organizationPostcode ?? null,
    contact_person: apiData?.contactPerson ?? null,
    contact_email: apiData?.contactEmail ?? null,
    contact_tel: apiData?.contactTel ?? null,
    owner_name: apiData?.ownerName ?? null,
    owner_email: apiData?.ownerEmail ?? null,
    owner_organization: apiData?.ownerOrganization ?? null,
    owner_statement: apiData?.ownerStatement ?? null,
    owner_auto_notify: toBoolean(apiData?.ownerAutoNotify),
    commitor: apiData?.commitor ?? null,
    file_size_bytes: fileSizeBytes,
    file_size_label: item.data_size ?? null,
    pv_hits: toInteger(apiData?.pvHits) ?? 0,
    uv_hits: toInteger(apiData?.uvHits) ?? 0,
    is_ranked: toBoolean(apiData?.rank),
    is_online: toBoolean(apiData?.isOnline),
    is_opened: toBoolean(apiData?.isOpened),
    review_status: toBoolean(apiData?.reviewStatus),
    created_time: toDate(apiData?.createdTime),
    updated_time: toDate(apiData?.updatedTime),
    sync_updated_time: toDate(apiData?.syncUpdatedTime),
    publisher_guid: toBigIntString(apiData?.publisherGuid),
    task_required: toBoolean(apiData?.taskRequired),
    task_year: toInteger(apiData?.taskYear),
    group_id: toInteger(apiData?.groupid),
    parent_id: apiData?.parentId ?? null,
    image_src: item.image_src ?? null,
    detail_url: item.detail_url ?? null,
    api_url: item.api ?? null,
    raw_list: item,
    raw_api: apiPayload,
  };
}

function normalizeFiles(apiPayload) {
  const apiData = apiPayload?.data;

  if (!apiData) {
    return [];
  }

  return [
    ...normalizeFileGroup('image', apiData.image),
    ...normalizeFileGroup('entity', apiData.entityData),
    ...normalizeFileGroup('profile', apiData.profileData),
  ];
}

function normalizeFileGroup(kind, value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map((file) => ({
    kind,
    guid: toBigIntString(file.guid),
    file_name: file.fileName ?? null,
    file_size_bytes: toBigIntString(file.fileSize),
    file_path: file.filePath ?? null,
    raw: file,
  }));
}

async function upsertDataset(client, dataset, files) {
  const columns = Object.keys(dataset);
  const placeholders = columns.map((_, index) => `$${index + 1}`);
  const values = columns.map((column) => {
    const value = dataset[column];
    return value instanceof Date ? value.toISOString() : value;
  });

  const updateSet = columns
    .filter((column) => column !== 'guid')
    .map((column) => `${column} = EXCLUDED.${column}`)
    .join(', ');

  const result = await client.query(
    `
      INSERT INTO datasets (${columns.join(', ')})
      VALUES (${placeholders.join(', ')})
      ON CONFLICT (guid) DO UPDATE SET
        ${updateSet},
        updated_at = now()
      RETURNING id
    `,
    values,
  );

  const datasetId = result.rows[0].id;

  await client.query('DELETE FROM dataset_files WHERE dataset_id = $1', [datasetId]);

  for (const file of files) {
    await client.query(
      `
        INSERT INTO dataset_files (
          dataset_id,
          kind,
          guid,
          file_name,
          file_size_bytes,
          file_path,
          raw
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
      `,
      [
        datasetId,
        file.kind,
        file.guid,
        file.file_name,
        file.file_size_bytes,
        file.file_path,
        file.raw,
      ],
    );
  }

  return datasetId;
}

async function hasImportedApi(guid) {
  const result = await pool.query(
    'SELECT raw_api IS NOT NULL AS has_raw_api FROM datasets WHERE guid = $1',
    [guid],
  );

  return result.rows[0]?.has_raw_api === true;
}

async function appendFailureLog(entry) {
  const logPath = resolveRuntimeFile(config.importFailedLog);
  await fs.mkdir(path.dirname(logPath), { recursive: true });
  await fs.appendFile(logPath, `${JSON.stringify(entry)}\n`, 'utf8');
}

async function importItem(item, index, total) {
  const guid = toBigIntString(item.api_data?.guid ?? item.dataguid);

  if (config.importSkipExisting && guid && await hasImportedApi(guid)) {
    console.log(`[${index + 1}/${total}] skipped existing guid=${guid}`);
    return 'skipped';
  }

  let fetchedPayload = null;

  if (config.importFetchApi && !item.api_data) {
    fetchedPayload = await fetchApiPayload(item);
    await delay(config.importApiDelayMs);
  }

  const apiPayload = normalizeApiPayload(item, fetchedPayload);
  const dataset = normalizeDataset(item, apiPayload);
  const files = normalizeFiles(apiPayload);

  await withTransaction((client) => upsertDataset(client, dataset, files));

  console.log(`[${index + 1}/${total}] imported guid=${dataset.guid} title=${dataset.title}`);
  return 'imported';
}

async function main() {
  const importFile = resolveImportFile(config.importSourceFile);
  const items = await readJsonArray(importFile);

  console.log(`loaded ${items.length} metadata items from ${importFile}`);
  console.log(`IMPORT_FETCH_API=${config.importFetchApi}`);

  let success = 0;
  let skipped = 0;
  let failed = 0;
  let consecutiveFailures = 0;

  for (let index = 0; index < items.length; index += 1) {
    try {
      const result = await importItem(items[index], index, items.length);

      if (result === 'skipped') {
        skipped += 1;
      } else {
        success += 1;
      }

      consecutiveFailures = 0;
    } catch (error) {
      failed += 1;
      consecutiveFailures += 1;
      console.error(`[${index + 1}/${items.length}] failed: ${error.message}`);
      await appendFailureLog({
        timestamp: new Date().toISOString(),
        index,
        dataguid: items[index]?.dataguid ?? null,
        api: items[index]?.api ?? null,
        title: items[index]?.title ?? null,
        error: error.message,
        code: error.code ?? null,
        status: error.response?.status ?? null,
      });

      if (config.importStopOnError) {
        throw error;
      }

      if (error.response?.status === 429 && config.importPauseOnRateLimitMs > 0) {
        console.warn(`rate limited by upstream, pausing for ${config.importPauseOnRateLimitMs}ms before continuing`);
        await delay(config.importPauseOnRateLimitMs);
      }

      if (
        config.importMaxConsecutiveFailures > 0
        && consecutiveFailures >= config.importMaxConsecutiveFailures
      ) {
        throw new Error(`stopping import after ${consecutiveFailures} consecutive failures`);
      }
    }
  }

  console.log(`metadata import finished: success=${success}, skipped=${skipped}, failed=${failed}`);

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
