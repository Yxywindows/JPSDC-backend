import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseKxsjFacets,
  parseKxsjResource,
  parseKxsjResourceListResponse,
  parseKxsjSpecialListResponse,
  parseKxsjStats,
} from '../services/kxsjLiveParsers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const WORKSPACE_DIR = path.resolve(ROOT_DIR, '..');

const sampleFile = process.env.KXSJ_LIVE_SAMPLE_FILE || 'C:/Users/yxy/Desktop/kxsj.txt';
const specialRawFile = process.env.KXSJ_SPECIAL_SAMPLE_FILE || path.join(WORKSPACE_DIR, 'kxsj_output/raw/specials_page_0.json');
const outDir = process.env.KXSJ_PARSE_OUT_DIR || path.join(WORKSPACE_DIR, 'kxsj_output/live_parse');

function extractJsonBlocks(text) {
  const blocks = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (start === -1) {
      if (ch === '{') {
        start = i;
        depth = 1;
      }
      continue;
    }

    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }

    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        blocks.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return blocks.map((block) => JSON.parse(block));
}

async function writeJson(name, value) {
  await fs.writeFile(
    path.join(outDir, name),
    `${JSON.stringify(value, null, 2)}\n`,
    'utf8',
  );
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });

  const sampleText = await fs.readFile(sampleFile, 'utf8');
  const [resourcePayload, resourceRaw] = extractJsonBlocks(sampleText);
  if (!resourcePayload || !resourceRaw) {
    throw new Error(`Could not extract payload/response JSON from ${sampleFile}`);
  }

  const resourceList = parseKxsjResourceListResponse(resourceRaw, { payload: resourcePayload });
  const firstRawResource = resourceRaw.data?.sourceList?.[0] ?? null;
  const resourceDetail = firstRawResource ? { data: parseKxsjResource(firstRawResource) } : { data: null };
  const facets = parseKxsjFacets(resourceRaw);
  const stats = parseKxsjStats(resourceRaw);

  await writeJson('01_resource_request_payload.json', resourcePayload);
  await writeJson('02_resource_raw_response_sample.json', resourceRaw);
  await writeJson('03_GET_api_kxsj_live_resources.parsed.json', resourceList);
  await writeJson('04_GET_api_kxsj_live_resources_id.parsed.json', resourceDetail);
  await writeJson('05_GET_api_kxsj_live_resources_facets.parsed.json', facets);
  await writeJson('06_GET_api_kxsj_live_resources_stats.parsed.json', stats);

  try {
    const specialRaw = JSON.parse(await fs.readFile(specialRawFile, 'utf8'));
    const specialList = parseKxsjSpecialListResponse(specialRaw);
    await writeJson('07_special_raw_response_sample.json', specialRaw);
    await writeJson('08_GET_api_kxsj_live_specials.parsed.json', specialList);
    await writeJson('09_GET_api_kxsj_live_specials_id.parsed.json', { data: specialList.data[0] ?? null });
  } catch (error) {
    await writeJson('07_special_parse_error.json', {
      error: error.message,
      source: specialRawFile,
    });
  }

  const mapping = `# KXSJ 实时接口解析对照

生成时间：${new Date().toISOString()}

| 原本后端接口 | 实时接口/上游来源 | 解析函数 | 解析结果文件 |
|---|---|---|---|
| GET /api/kxsj/resources | POST /api/index/getIndexAllResourceByES | parseKxsjResourceListResponse | 03_GET_api_kxsj_live_resources.parsed.json |
| GET /api/kxsj/resources/:id | getIndexAllResourceByES 返回的单条 sourceList | parseKxsjResource | 04_GET_api_kxsj_live_resources_id.parsed.json |
| GET /api/kxsj/resources/facets | getIndexAllResourceByES 的 data.filters | parseKxsjFacets | 05_GET_api_kxsj_live_resources_facets.parsed.json |
| GET /api/kxsj/resources/stats | getIndexAllResourceByES 的 data.total | parseKxsjStats | 06_GET_api_kxsj_live_resources_stats.parsed.json |
| GET /api/kxsj/specials | GET /api/special/findAllSpecial | parseKxsjSpecialListResponse | 08_GET_api_kxsj_live_specials.parsed.json |
| GET /api/kxsj/specials/:id | findAllSpecial 返回的单条 list | parseKxsjSpecial | 09_GET_api_kxsj_live_specials_id.parsed.json |

说明：

- 资源列表、资源详情、分面、专题列表可以直接从 KXSJ 原始响应解析。
- stats 当前只能精确得到 totalResources；开放数、DOI 数、机构数、访问量、下载量、存储量需要额外聚合接口，或实时分页遍历后计算。
- org-stats、center-stats、growth-trend、themes 是原数据库版本二次统计接口，KXSJ 当前样例响应没有完全等价的单个上游接口。
`;
  await fs.writeFile(path.join(outDir, 'README.md'), mapping, 'utf8');

  console.log(`parse results written to ${outDir}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
