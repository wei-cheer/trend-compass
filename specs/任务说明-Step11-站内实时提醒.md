# 任务说明-Step11：站内实时提醒（SSE 烽火急报）

> 直接转发给写代码的 AI。目标、文件、验收命令都在下面，照着做即可。
> 前置：Step 0~10 已完成并验收（巡检快照 + 三模式热切换 + AI 审核都在，api 25/25、web 9/9 全绿）。
> 本步按 **M 级走 TDD**（新增事件流接口 + 订阅中心 + 新命中判定 + 前端提示区），红→绿分两次贴回。
> 本步是「多源聚合」切片第六步：从"打开页面才发现命中了"升级为"页面开着时新命中立刻弹出来"。

## 一句话目标

巡检产出新快照后，后端主动把**新命中的热点**推给已打开的页面，页面顶部立刻显示"烽火急报"提示条；页面刚打开时补发最近 10 条急报。**关掉页面收不到**（这是用户已确认的取舍，别做邮件/Webhook/桌面通知）。

**名词当场解释**：
- **SSE（Server-Sent Events）**：服务器单向推文本帧的 HTTP 长连接。浏览器用原生 `EventSource` 接收，后端用 Express 的 `res.write()` 发帧。**Node 内置 + 浏览器原生，零新增依赖**——这正是选它而不选 Socket.io 的原因。
- **烽火（Flare）**：本步原创模块名，对应页面"烽火 · 热点列表"的语义。类型 `FlareEvent`、接口 `/api/flare/*`，**不要**沿用参考仓库的 `notification` / `WebSocket` 命名。
- **新命中**：快照的 `matches` 里出现"上次推送时没见过的 `beaconId + 命中词` 组合"。同一条热点重复巡检不算新，避免每 30 分钟弹一次同样的内容。
- **补发（replay）**：新订阅者连上时，先收到服务端留的最近 10 条急报，再收实时帧——这样晚打开页面也不会错过刚才那批。

## 硬性约束（必须遵守，否则验收不通过）

1. **只在 `I:\apps\trend-compass` 里写文件**，不要碰 `I:\apps\yupi-hot-monitor`（只读参考）。
2. **命名独立原创**：模块放 `api/src/modules/flare/`，接口 `/api/flare/*`。类型 `FlareEvent` / `FlareHub` / `FlareFrame`。**不要**用参考项目的 `Notification` / `socket` / `pushNotification` 命名。
3. **零新依赖**：`api/package.json`、`web/package.json` 的 `dependencies` **一个都不加**。不装 `socket.io`、不装 `nodemailer`、不装任何事件流库。判断口诀：要不要 `npm install`？要，就是依赖；不要，就不是。
4. **只推新命中**：判定规则写死为 `beaconId + '|' + matchedTerm` 的组合键。服务端维护模块级 `seenKeys: Set<string> | null`（`null` = 还没建立基线）。**第一次 `publish()` 只建基线、不推**；之后每次对比出新增键才生成急报。禁止用"快照时间变了就推"这种会让每次巡检都弹的做法。
5. **补发上限 10 条**：模块级 `recentEvents: FlareEvent[]`，超出丢最旧的。新连接先收一条 `type: 'recent'` 帧（含全部 recentEvents），再进入实时广播。**不落盘、不迁移**（跟 Step 10 的 mode 同思路，重启从零开始）。
6. **连接管理必须有清理**：`subscribe()` 收到 `res.on('close')` 时从集合里移除，并 `clearInterval` 心跳。`publish()` 写帧用 `try/catch`，单个连接写失败就移除它，不影响其他连接。
7. **心跳**：每个连接独立 `setInterval`，每 25000ms 写 `: ping\n\n`（SSE 注释帧，客户端忽略），防止代理/浏览器断连。定时器通过参数注入（default 全局 setInterval），测试传假 timer。
8. **注入面照 Step 10 的 live binding 写**：`flare/store.ts` 导出 `activeFlareHub` + `setFlareHub()`。router 每次请求读 binding，别在模块顶层读死。**红阶段占位就要把这些导出放齐**，否则测试 import 挂。
9. **hook 到巡检的方式**：`createSweepRunner` 的 options 加一个**可选**依赖 `onSnapshot?: (snapshot: SweepSnapshot) => void`，在快照生成并写完存储后调用（不 await、try/catch 吞掉异常）。不传就完全不影响既有行为——Step 10 的 8 条 runner 测试和契约测试必须保持全绿。`main.ts` 直接运行块里把 `onSnapshot: (s) => activeFlareHub.publish(s)` 传进去。
10. **帧格式统一**：所有帧都是 `data: <JSON>\n\n`，JSON 带 `type` 字段（`recent` / `flare` / `ready`），前端只用 `onmessage`，不用 `addEventListener` 区分 event 类型——降低代码 AI 和浏览器的对齐成本。
11. **自动化测试全离线**：不真抓 HackerNews、不真调硅基流动、不花 token、不需要 key。契约测试起 `app.listen(0)` + 假 hub + 假 snapshot；hub 测试注入假 `res`（记录 `write` 调用）+ 假 timer；新命中判定做成纯函数离线测。
12. **不动既有接口**：Step 10 的 `/api/sweep/*` 契约保持原样（只是多一个可选 `onSnapshot` 注入点）；CORS / `express.json()` 已就位，**不要动**。
13. **只提交不推送**（push 由方案 AI 统一做）；**不要 add `specs/` 文档、不要 add `api/.env`、不要 add `api/data/*.json`**。
14. 提交信息固定为 `feat(api): add live flare alerts over SSE (step11)`。
15. **本步不做**：不做邮件、不做 Webhook、不做浏览器桌面通知、不做 WebSocket、不做通知持久化、不做已读回执、不做多用户鉴权、不做中文信息源。只做"页面开着时的新命中急报 + 最近急报补发"。

## 数据结构

`FlareEvent`（推给前端的一条急报）：
```ts
export interface FlareEvent {
  at: string              // 推送时刻 ISO
  sweptAt: string         // 来自哪份快照
  beaconId: string
  title: string           // 从快照 beacons 里按 id 查
  url: string
  matchedTerms: string[]  // 本次新命中的词（可能多个）
  verdict: {              // 该条若有 AI 判定则带上，没有则 null
    isReal: boolean
    reason: string
    degraded: boolean
  } | null
}
```

`FlareFrame`（所有 SSE 帧的 data 部分）：
```ts
{ type: 'ready' }                          // 连接建立确认
{ type: 'recent'; events: FlareEvent[] }   // 补发最近 10 条（可能为空数组）
{ type: 'flare'; event: FlareEvent }       // 实时新命中
```

**接口**（2 个，都在 `/api/flare` 下）：

| 方法 | 路径 | 请求体 | 成功 | 失败 |
| --- | --- | --- | --- | --- |
| GET | `/api/flare/stream` | — | 200 `text/event-stream` 长连接，依次发 `ready` → `recent` → 后续 `flare` | 不返回 5xx；客户端断开由 `close` 事件清理 |
| GET | `/api/flare/recent` | — | 200 `{ events: FlareEvent[] }`（最近 10 条，可能 `[]`） | — |

**纯函数**（新命中判定，离线测）：
```ts
export function findNewMatches(
  snapshot: SweepSnapshot,
  seenKeys: Set<string>
): Array<{ beaconId: string; matchedTerms: string[] }>
```
> 输入一份快照 + 已见键集合，返回本次新增的命中（按 `beaconId` 聚合，一个 beacon 的多个新词合到一条事件）。**不修改传入的 Set**，由调用方决定是否累加——这样纯函数好测、好复用。

**hub 签名**（可注入假 res / 假 timer 才能离线测）：
```ts
export function createFlareHub(options: {
  setIntervalFn?: typeof setInterval
  clearIntervalFn?: typeof clearInterval
  now?: () => string          // 默认 () => new Date().toISOString()
}): {
  publish(snapshot: SweepSnapshot): void
  subscribe(res: { write: (chunk: string) => boolean; on: (event: 'close', cb: () => void) => void }): void
  recent(): FlareEvent[]
  subscriberCount(): number   // 测试断言清理用
}
```

## 要改 / 新增的文件

| 文件 | 动作 | 阶段 | 内容要点 |
| --- | --- | --- | --- |
| `api/tests/flare-events.test.ts` | 新增 | 红 | 纯函数判定（只吃 `seenKeys: Set`，**不负责基线语义**）：已见 key 不重复、新词进结果、多词按 beaconId 聚合、不改入参 Set、audits 有/无时 verdict 正确。⚠️ "首次只建基线不推"属于 hub 层（`seenKeys === null`），在 hub 测试里验，别塞进纯函数测试 |
| `api/tests/flare-hub.test.ts` | 新增 | 红 | 假 res + 假 timer：publish 首次只建基线不广播、第二次广播新命中、recent 上限 10、订阅先发 ready+recent、close 后集合清理、写入抛错自动移除、心跳写 `: ping` |
| `api/tests/flare-contract.test.ts` | 新增 | 红 | 起 `app.listen(0)`：GET recent 返回 `{events:[]}`；GET stream 能收到 `data:` 帧（用 fetch + `body.getReader()` 读第一帧，设 AbortController 超时后关）；注入假 hub，不联网 |
| `api/src/modules/flare/types.ts` | 新增 | 红（占位） | `FlareEvent` / `FlareFrame` interface |
| `api/src/modules/flare/events.ts` | 新增 | 红（占位）→绿 | `findNewMatches` 纯函数 |
| `api/src/modules/flare/hub.ts` | 新增 | 红（占位）→绿 | `createFlareHub`：seenKeys 基线、recent、订阅集合、心跳、清理 |
| `api/src/modules/flare/store.ts` | 新增 | 红（占位）→绿 | `activeFlareHub` + `setFlareHub()` live binding |
| `api/src/modules/flare/router.ts` | 新增 | 红（占位路由）→绿 | 红阶段两个接口全返回 501；绿阶段 stream 设 `text/event-stream` 头并 `subscribe(res)`，recent 读 `activeFlareHub.recent()` |
| `api/src/modules/sweep/runner.ts` | 修改 | 绿 | options 加可选 `onSnapshot?`，快照生成+存储后调用，try/catch 吞异常 |
| `api/src/main.ts` | 修改 | 绿 | 构造 flare hub + `setFlareHub()`；挂载 `app.use('/api/flare', flareRouter)`；runner 注入 `onSnapshot: (s) => activeFlareHub.publish(s)`。**不动** CORS / express.json() / 直接运行块里已有的启动即巡检和定时器 |
| `web/src/App.tsx` | 修改 | 绿 | ①`new EventSource(`${SWEEP_URL.replace('/sweep','/flare')}/stream`)` 连上，`onmessage` 解析 JSON：`recent` 渲染最近条目、`flare` 弹提示条；②顶部新增"烽火急报"区：最新一条醒目 + 最近列表（最多 10 条，显示时间/标题/命中词/判定）；③提供"关闭提示"按钮（只关当前提示条，不影响后续急报）；④卸载时 `eventSource.close()`；⑤保留探针/巡检设置/模型选择/关键词/水墨 className |
| `web/src/index.css` | 修改 | 绿 | `.flare-alert` / `.flare-alert__title` / `.flare-alert__list` 等，沿用令牌（`--paper` / `--gold` / `--ink-line`），禁蓝紫渐变；急报用朱砂红点缀，与水墨底色协调 |
| `web/tests/flare-panel.test.tsx` | 新增 | 绿（回归锁，写完即绿，非红） | SSR 断言急报容器结构在（数据到达后才渲染，SSR 测不到内容 → 靠浏览器截图验） |

**红阶段"占位"是允许的**：让红因是"断言失败"而不是 `Cannot find module`。Step 8/9/10 已验证这条流程可行。

**注入点是本步测试能离线的关键**（照抄，别自创）：
- 假 res：`{ write: (chunk) => { written.push(chunk); return true }, on: (evt, cb) => { closeCb = cb } }`
- 假 timer：`setIntervalFn: ((cb, ms) => { captured.push({cb, ms}); return 1 as unknown as NodeJS.Timeout }) as typeof setInterval`
- 假 snapshot：复用 Step 10 的 snapshot 工厂（从 `sweep-store.test.ts` 抄），带 1~2 条 matches + 对应 beacons + audits
- 契约测试：`setFlareHub(假 hub)`，**真连 SSE 但假 hub 不抓网、不调 AI**

## 验收命令（red → green 两次贴回）

**阶段一 · 红（贴给我确认后才准写实现）**：只新增 3 个 api 测试文件 + types/events/hub/store/router 占位，**不要**写真实推送、不要动 `sweep/runner.ts` / `main.ts` / 前端。

```bash
cd /i/apps/trend-compass/api && npm test
```

期望红阶段结果：**pass 25 / fail 6~10**——（Step 10 结束时 api 基线 25 条绿）

- 已有 25 条本来就该绿，是基线
- 新增 3 个测试文件红，红因是断言失败（expected 帧/事件/200, got 空/undefined/501）

**红因必须是断言失败，不是 `Cannot find module` / TS 编译错**。贴出完整统计和红输出。

> 验收四要素：①命令 `npm test`；②期望 pass 25 / fail 6~10；③正确值来源 = 本文 §数据结构；④失败长什么样 = expected 帧/事件/200 vs 实际 空/501。

**阶段二 · 绿（我放行后再做）**：填真实实现，然后：

```bash
# 终端 A：起后端（本步要真抓 HN + 真调 AI，必须带代理；key 已填在 api/.env）
cd /i/apps/trend-compass/api && NODE_USE_ENV_PROXY=1 HTTPS_PROXY=http://127.0.0.1:<当场实测端口> npm run dev
# 终端 B：测试 + 构建（自动化测试全离线，不用代理、不用 key）
cd /i/apps/trend-compass/api && npm test          # 全绿
cd /i/apps/trend-compass/api && npm run build     # 退出码 0
cd /i/apps/trend-compass/web && npm test          # 全绿（probe-contract 需 3001 在跑）
cd /i/apps/trend-compass/web && npm run build     # 退出码 0
```

**接口实测（curl，注意代理与证书坑）**：
```bash
# 0. 现场确认代理端口活着（端口以当场实测为准，别写死）
curl -sS -o /dev/null -w '%{http_code}\n' --max-time 12 -x http://127.0.0.1:<端口> https://github.com
# 1. 先看最近急报（应为空，服务刚起、第一次巡检只建基线）
curl -s http://localhost:3001/api/flare/recent
# 2. 开一个终端挂 SSE 流（保持打开，别关）
curl -N --max-time 90 http://localhost:3001/api/flare/stream
# 3. 临时加英文命中词（用当时 HN 标题里有的词，先 curl /api/beacons 看一眼再选）
curl -s -X POST http://localhost:3001/api/watch-terms -H 'Content-Type: application/json' -d '{"text":"<当场选的词>","category":"outside"}'
# 4. 触发巡检（真抓 HN + 真调 AI，可能要几十秒）
curl -s --ssl-no-revoke --max-time 120 -X POST http://localhost:3001/api/sweep/run -H 'Content-Type: application/json' -d '{}'
# 5. 看第 2 步那个终端：应实时吐出 data: {"type":"flare","event":{...}} 帧
# 6. 再触发一次同样的巡检 → 同一批命中不应再推（去重生效）
curl -s --ssl-no-revoke --max-time 120 -X POST http://localhost:3001/api/sweep/run -H 'Content-Type: application/json' -d '{}'
# 7. 再 curl recent → 应只有刚才那一批，没有重复
curl -s http://localhost:3001/api/flare/recent
# 8. 验完删演示词，确认 api/data/watch-terms.json 恢复原状
curl -s -o /dev/null -w '%{http_code}' -X DELETE http://localhost:3001/api/watch-terms/<演示词id>
```

**看到什么算对**：第 2 步先收到 `ready` + `recent` 两帧；第 4 步巡检完成后第 5 步立刻收到 `flare` 帧，事件里 `title` / `matchedTerms` / `verdict` 都有值；第 6 步再巡检时 SSE 流**安静**（同 key 去重）；第 7 步 recent 条数与第 5 步一致。若网络/key 失败导致快照 `degraded`，急报仍应推送（判定写 `verdict: null` 或 `degraded: true`），接口不崩。

**浏览器实测（必须做，截图落盘 `specs/验收截图-Step11.jpg`）**：前后端都起、key 填好，打开 `http://localhost:5173`：
- [ ] 页面打开即显示"烽火急报"区（有急报时显示最近条目；无急报时显示占位文案，不报错）
- [ ] 保持页面开着，另一个终端 curl 触发巡检（加新命中词）→ 页面**不刷新**就弹出新急报
- [ ] 急报条目显示时间 + 标题 + 命中词 + AI 判定；点"关闭提示"只关当前提示条
- [ ] 再触发一次同样巡检 → 不再弹（去重生效，这是关键证据）
- [ ] 探针 online、巡检设置区、模型选择区、热点列表、命中标记、关键词区、全部水墨风格未破
- [ ] Console 无报错（SSE 断线重连日志不算错，但不应有未捕获异常）
- [ ] 验完删演示词，确认真实配置恢复

**常见失败**：
- SSE 连不上 / 立刻断开 → 忘了设 `Content-Type: text/event-stream`，或 Express 把连接当普通请求 `res.json()` 了
- 测试挂死 → 心跳定时器没清理、或契约测试没设 AbortController 超时
- 每次巡检都弹 → `seenKeys` 没累加，或基线比较用了 `sweptAt` 而不是命中键
- 页面收不到实时帧 → EventSource URL 拼错（是 `/api/flare/stream` 不是 `/api/sweep/*`），或 CORS 没放行 GET
- 既有 25 条测试挂了 → `onSnapshot` 加成了必填参数，或缺省时行为变了；它必须是可选且默认为"什么都不做"
- `git status` 出现 `api/data/*.json` → 不要 add，gitignore 应挡住

## 提交（只提交，不推送）

```bash
cd /i/apps/trend-compass
git status              # 确认只有 api/src api/tests web/src web/tests 的改动
git add api/src api/tests web/src web/tests
git commit -m "feat(api): add live flare alerts over SSE (step11)"
git log -1 --oneline
```

**注意**：`git status` 里若出现 `specs/` 文档、`api/.env`（真实 key）、`api/data/*.json`，**都不要 add**。也不要 `git push`。

## 交付要求（分两次）

**第一次（红）**：`api npm test` 失败输出（红在断言值，不是加载错）。我确认后放行绿阶段。

**第二次（绿）**：六项——
1. `api npm test` 全绿 + `api npm run build` 退出码 0
2. `web npm test` 全绿 + `web npm run build` 退出码 0
3. curl 实测输出（recent 空 → 开流 → 加词 → 巡检 → SSE 收到帧 → 再巡检安静 → recent 不重复 → 删词恢复）；**不要贴完整 key**
4. **浏览器截图落盘 `specs/验收截图-Step11.jpg`**（页面不刷新弹急报 + 去重 + 水墨未破），不要 add / 不要提交
5. `git status` 确认无 specs / 无 `api/.env` / 无 `api/data/*.json` 混入
6. `git log -1 --oneline`

**本步做完就停**，不要开始 Agent Skills / 通知渠道扩展 / 持久化。等我验收后再定下一步。
