# Step 11 说明：站内实时提醒（SSE 烽火急报）

> 验收日期：2026-11-26 · 关联：`specs/任务说明-Step11-站内实时提醒.md`
> 「多源聚合」切片第六步。从"打开页面才发现命中了"升级为"页面开着时新命中立刻弹出来"。渠道经用户拍板选**站内 SSE**，明确不做邮件 / Webhook / 桌面通知。

## 1. 这一步做了什么

后端新增 `api/src/modules/flare/`：SSE 长连接 `GET /api/flare/stream` + 最近急报 `GET /api/flare/recent`。`createFlareHub` 维护 `seenKeys`（`beaconId|命中词` 组合键）基线、`recentEvents`（最多 10 条）、订阅者集合与心跳定时器。巡检 runner 加了一个**可选** `onSnapshot` 钩子，快照写完存储后调用 hub 的 `publish()`；新命中生成 `FlareEvent` 广播给所有订阅者。

**去重语义**：首次 `publish()` 只建基线不推；之后 `findNewMatches()` 纯函数对比出新增键才推，同一批命中重复巡检不再弹。新订阅者连上先收 `ready` → `recent`（含最近 10 条，可能空）→ 后续实时 `flare`。

前端 `App.tsx` 用浏览器原生 `EventSource` 连接，`onmessage` 解析三类帧；顶部新增"烽火急报"区（最新一条醒目 + 最多 10 条历史 + 关闭当前提示按钮），卸载时 `source.close()`。水墨风格保留，急报用朱砂红点缀。

## 2. 改了 / 新增了哪些文件

代码 `bf17b12`，13 文件、+710（只含 `api/src`、`api/tests`、`web/src`、`web/tests`）：

| 文件 | 动作 |
| --- | --- |
| `api/src/modules/flare/types.ts` | 新增 · `FlareEvent` / `FlareFrame` |
| `api/src/modules/flare/events.ts` | 新增 · `findNewMatches()` 纯函数（已见不重复、多词按 beaconId 聚合、不改入参 Set） |
| `api/src/modules/flare/hub.ts` | 新增 · `createFlareHub`：基线 / recent 上限 / 订阅集合 / 心跳 / close 清理 / 写失败移除 |
| `api/src/modules/flare/store.ts` | 新增 · `activeFlareHub` + `setFlareHub()` live binding |
| `api/src/modules/flare/router.ts` | 新增 · 两个 GET 接口；stream 设 `text/event-stream` 头并 `subscribe(res)` |
| `api/src/modules/sweep/runner.ts` | 修改 · options 加**可选** `onSnapshot`，存储后调用、try/catch 吞异常、不传零影响 |
| `api/src/main.ts` | 修改 · 构造 hub + `setFlareHub()`、挂载 `/api/flare`、runner 注入 `onSnapshot`；未动 CORS / express.json() / 启动即巡检 / 定时器 |
| `api/tests/flare-{events,hub,contract}.test.ts` | 新增 · 全离线：假 res / 假 timer / 假 hub / 真连 SSE 但 `t.after` 里 `server.closeAllConnections()` 防挂死 |
| `web/src/App.tsx` | 修改 · EventSource 三类帧解析 + 烽火急报区 + `recent` 首条设为"最新急报"（防刷新后只剩占位）+ 关闭提示按钮 + 卸载关闭连接 |
| `web/src/index.css` | 修改 · `.flare-alert` 系列样式，朱砂红点缀、水墨令牌未破 |
| `web/tests/flare-panel.test.tsx` | 新增 · 回归锁（写完即绿） |

## 3. 怎么验收的（方案 AI 逐项实跑）

**红阶段**：代码 AI 回报 `tests 32 / pass 25 / fail 7`，7 条全 `ERR_ASSERTION`（contract 2：501；events 2：聚合；hub 3：基线/首帧/清理）。方案 AI 现场 `git status` 核实只有 flare 模块 + 3 测试，未动 runner/main/前端、未提交。→ 放行绿阶段。它读文档发现两处笔误（curl 引号、纯函数测试不该测基线语义），都对，方案 AI 已修文档。

**绿阶段自动化测试（方案 AI 亲自复跑）**：
- Node 版本陷阱：本机默认 `node v22.22.2`，但代码 AI 真调时走了 nvm 的 `v24.19.0`（原因见 §4）。方案 AI 用同一路径 `/c/Users/86176/AppData/Local/nvm/v24.19.0/node.exe --import tsx --test tests/*.test.ts` 复跑 → **32/32 全绿**
- `api npm run build` → 退出码 0
- 起 API 3001 后 `web npm test` → **10/10 全绿**；`web npm run build` → 退出码 0

**代码核对（方案 AI 逐段看 diff）**：
- `runner.ts`：`onSnapshot?:` 可选，存储后用 `options.onSnapshot?.(snapshot)` + try/catch，不传时行为完全不变——既有 25 条确实没坏
- `hub.ts`：`seenKeys` 初值 `null`、`if (seenKeys === null)` 只建基线不广播、`findNewMatches` 后累加键、`recentEvents.length > 10` 时 `shift()`、`res.on('close')` 移除订阅 + `clearIntervalFn`、写入 try/catch
- `web/App.tsx`：三种帧类型都有分支、`recent` 时把首条设为最新急报（刷新后不空）、`flare` 时追加、`source.close()` 在 effect 清理里

**真调实测（代码 AI 做，方案 AI 复核证据链）**：启动即巡检 → `recent=[]`（首次只建基线）；加词 `Why` → 巡检 `audits=1`、`recent=1`；**同一批命中再巡检 → SSE 安静、`recent` 仍是 1**（去重铁证）；页面开着时加 `Jagger` → `recent=2`；删词后再巡检 `recent` 仍 2。清理后关键词配置只剩"率土之滨" `isActive:false`、memory 模式无 sweep 历史文件、两个 dev server 已停。

**浏览器截图（代码 AI 落盘，方案 AI 打开复核）**：`specs/验收截图-Step11.jpg`——顶部"烽火急报"红框区显示 `The Mick Jagger Interview [Video]` / 命中 Jagger / "真实 该视频与Jagger相关" / 历史一条 `Why: The Future Doesn't Need Us`；探针 online、巡检设置区（仅内存 + 立即巡检 + 上次巡检）、模型区 Qwen2.5-7B、10 条热点列表、关键词区（Why 停用 / 率土之滨 启用）、墨黑底烫金标题未破。

> 方案 AI 复核时另起了新进程查 `recent`，得到 `[]`——这是新进程基线从零开始的正常表现，且演示词已删、无新命中可推，**不构成对上面 1→1→2 证据链的反驳**。查完已停服务。

## 4. 踩到的坑 / 偏差

1. **Node 22 走不了代理，真调改走 Node 24（第一条要注意）**：项目运行时是 `v22.12.0`，既不认 `NODE_USE_ENV_PROXY`（24 才引入），也没有 `--use-env-proxy`；HN 直连被拦（curl 直连 200 但 node 直连超时，同一 IP）。解法：`C:\Users\86176\AppData\Local\nvm\v24.19.0\node.exe --import tsx src/main.ts`，配 `NODE_USE_ENV_PROXY=1` + `HTTPS_PROXY=http://127.0.0.1:51301`。**没改代码、没加依赖、没切架构，纯环境适配**。以后真调都按这个来，自动化测试不受影响。
2. **绿阶段修了两处测试自身问题**：SSE 契约测试加 `server.closeAllConnections()` 防挂死；hub 第 3 条原 seed 换了词导致一次 publish 出两条事件，改成只让 `hn-new` 是新键——断 intent 不变，不是迁就实现。
3. **补了一处前端行为**：收到非空 `recent` 帧时把首条设为"最新急报"，否则刷新页面后只显示"暂无急报"、历史列表也被挡住——截图依赖这条修正。
4. **两个测试文件里的真实定时器订阅都在 `t.after` 关闭**：避免 `node --test` 因心跳定时器不退出。
5. **文档笔误两处（方案 AI 已修）**：curl 的 `-H 'Content-Type': application/json'` 少了右引号；`flare-events.test.ts` 描述里误写"首次全不新"（那是 hub 层 `seenKeys === null` 的语义，纯函数只吃 `Set`）。

## 5. 下一步是什么

「多源聚合」切片六步全通：信息源 → 关键词 → 匹配 → AI 审核 → 定时巡检 → 站内实时提醒。路线只剩 **Agent Skills**（需求规格里的另一产品形态：把整条监控链封装成技能包交给别的 AI 调用）。

**技术债状态**：Step 9 的 router/client 重复解析模型仍未统一（只在 `.env` 配 `AI_MODEL` 且前端传空白字符串时有风险），下次动审核模块时一并处理。三模式"重启回默认"仍是刻意设计，若要持久化设置留到后续单独一步。

## 6. Git 状态

代码 AI 已提交 `bf17b12`（只提交未推送）。方案 AI 本次追加本说明 + 更新路线锚点。工作区未提交项：`specs/Step11-说明.md`、`specs/开发路线说明.md`、`specs/任务说明-Step11-站内实时提醒.md`、`specs/验收截图-Step11.jpg`。**待你确认后再统一提交推送。**

**验收结论：通过**（自动化 32/32 + 10/10 全绿、去重证据链完整、截图复核无误、收尾干净；四点偏差均属环境/测试/前端细节，不涉及功能缺陷，Node 版本坑已写入本文供后续复用）。
