# trend-compass 后端接口契约

技能只读以下两个接口，不写任何数据。

## 1. 探针

```
GET http://localhost:3001/api/probe/status
```

响应：

```json
{ "state": "online", "checkedAt": "2026-11-26T15:00:00.000Z" }
```

判定规则：2 秒内返回且 `state === 'online'` 才认为后端可用；否则降级。

## 2. 最近巡检快照

```
GET http://localhost:3001/api/sweep/latest
```

响应（`mode` 为存储模式，`latest` 可能为 `null`）：

```json
{
  "mode": "memory",
  "latest": {
    "sweptAt": "2026-11-26T14:59:00.000Z",
    "beacons": [{ "id": "hn-1", "title": "…", "url": "https://…", "source": "hackernews", "score": 9, "publishedAt": "…" }],
    "matches": [{ "beaconId": "hn-1", "matchedTerms": ["AI"] }],
    "audits": [{ "beaconId": "hn-1", "matchedTerms": ["AI"], "isReal": true, "reason": "…", "degraded": false }],
    "model": "Qwen/Qwen2.5-7B-Instruct",
    "status": "ok"
  },
  "history": []
}
```

- 3 秒超时或非 200 → 降级自抓。
- `latest` 为 `null` 时，输出结构仍然完整（空数组 + `mode: 'api'`）。

## 3. 其他可用接口（技能不调用，供人工排查）

| 接口 | 用途 |
| --- | --- |
| `GET /api/sweep/settings` | 当前存储模式与巡检间隔 |
| `POST /api/sweep/run` | 手动巡检（会消耗 AI token，技能不调） |
| `GET /api/flare/recent` | 最近站内急报 |
| `GET /api/flare/stream` | SSE 实时急报流 |
| `GET /api/watch-terms` | 关键词列表 |

## 存储模式三态

- `memory`：只存内存，重启即失，`history` 恒为空。
- `file`：落 `api/data/sweep-history.json`，最多 50 条。
- `both`：内存 + 文件同时写。
