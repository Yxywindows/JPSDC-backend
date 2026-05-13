# 江苏省科学数据中心后端

## 启动数据库和后端

```powershell
docker compose up -d postgres backend
```

后端默认监听 `http://localhost:3001`。
PostgreSQL 默认只在 Compose 网络内开放，后端和入库脚本通过 `postgres:5432` 访问，避免和本机已有数据库端口冲突。

## 手动执行入库

入库脚本不会自动执行。切换到能访问 `https://www.geodata.cn` 的网络环境后再运行：

```powershell
docker compose run --rm backend npm run import:metadata
```

如果只想把列表文件先入库，不请求每条 `api` 详情：

```powershell
docker compose run --rm -e IMPORT_FETCH_API=false backend npm run import:metadata
```

默认读取根目录的 `nnu_geodata_all.json`，并写入 PostgreSQL。脚本会保留 `raw_list` 和 `raw_api`，同时抽取前端常用字段到结构化列。

导入脚本默认会跳过已经有 `raw_api` 的记录，适合失败后重新执行续跑。失败明细会写入 `backend/import-logs/nnu-import-failures.jsonl`。
如果上游返回 `429`，脚本会暂停后再继续；如果连续失败过多，会停止本轮导入，避免持续打请求。

## API

- `GET /health`
- `GET /api/datasets?limit=20&offset=0&q=关键词`
- `GET /api/datasets/:guid`
