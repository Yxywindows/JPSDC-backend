# KXSJ 旁路后端接入说明

本次接入不改动旧的 `datasets` / `dataset_files` 表，也不改变现有 `/api/datasets/*` 接口。

## 新增内容

- 表结构：`backend/db/init/003_kxsj_schema.sql`
  - `kxsj_resources`
  - `kxsj_specials`
- 导入脚本：`backend/src/scripts/importKxsjMetadata.js`
- 新路由：`backend/src/routes/kxsj.js`
- 新仓储：`backend/src/repositories/kxsjRepository.js`
- 新 npm script：`npm run import:kxsj`

## 执行顺序

```powershell
docker compose run --rm backend npm run db:migrate
docker compose run --rm backend npm run import:kxsj
```

如果 KXSJ 爬取文件不在默认位置，可以覆盖路径：

```powershell
docker compose run --rm `
  -e KXSJ_RESOURCES_FILE=kxsj_output/resources.jsonl `
  -e KXSJ_SPECIALS_FILE=kxsj_output/specials.jsonl `
  backend npm run import:kxsj
```

## 新接口

```text
GET /api/kxsj/resources
GET /api/kxsj/resources/:id
GET /api/kxsj/resources/stats
GET /api/kxsj/resources/facets
GET /api/kxsj/specials
GET /api/kxsj/specials/:id
```

资源列表支持参数：

```text
q
resourceType
resourceTypeName
template
subject
keyword
region
organization
privacy
license
hasDoi=true|false
sort=approve_time|create_time|visit_num|download_num|storage_num|name
direction=asc|desc
limit
offset
```

## 验证命令

```powershell
curl http://localhost:3001/api/kxsj/resources/stats
curl "http://localhost:3001/api/kxsj/resources?limit=5"
curl http://localhost:3001/api/kxsj/resources/facets
curl http://localhost:3001/api/kxsj/specials
```

## 回滚边界

旧接口和旧表未改动。若新模块有问题，可以临时从 `backend/src/server.js` 移除：

```js
app.use('/api/kxsj', kxsjRouter);
```

旧的 `/api/datasets/*` 不受影响。
