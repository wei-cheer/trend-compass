# Step 13 验收说明：接《率土之滨》官方公告源

> 日期：2026-11-29 · 代码提交：`2a9cdb1` · 任务说明：`specs/任务说明-Step13-接官方公告源.md`
> 结论：**通过**。12 步全通后的第一个扩展步，"多源聚合"从此名副其实。

## 1. 做了什么

`api/src/modules/beacon/sources/stzb.ts` 新增第二个真实信息源，抓官网公告首页 `https://stzb.163.com/notice/index.html`（服务端渲染），`registry.ts` 注册进 `beaconSources`，跟 HackerNews 并列。前端一行没改——它本来就全量渲染并显示 source/score。

归一化严格按任务说明：id 取 URL 稳定片段加 `stzb-` 前缀、title 取 `<a title>` 并解实体、URL 补 `https:` 协议、source 固定 `stzb`、score 为 0、publishedAt 从 URL 的 `mYYYYMMDD` 或 `/notice/YYYY/MM/DD/` 取年份（p-tit 的 `MM-DD` 只作兜底）。

## 2. 方案 AI 复跑证据（不是只听代码 AI 说）

| 项 | 命令 | 结果 |
| --- | --- | --- |
| API 测试 | Node 24 `--import tsx --test tests/*.test.ts` | **41/41 全绿**（基线 32 + 新增 9） |
| API 构建 | `npm run build` | `tsc` 退出 0 |
| web 测试 | `npm test`（起 api 3001 后） | **10/10 全绿** |
| web 构建 | `npm run build` | `vite build` 退出 0 |
| 真调源 | `createStzbSource().collect()` + Node24 + 代理 | **10 条**，中文标题正常 |
| 截图 | `specs/验收截图-Step13.jpg` | 打开复核：10 条 stzb 卡片、中文不乱码、水墨风格未破、探针 online |

真调前三条的证据：
```
stzb | 时代版11月25日例行更新预告 | 2026-11-24T00:00:00.000Z | stzb-20261124155858016688986
stzb | 青春版11月25日例行更新预告 | 2026-11-24T00:00:00.000Z | stzb-20261124155834032834595
stzb | 爽玩版11月25日例行更新预告 | 2026-11-24T00:00:00.000Z | stzb-20261124155821030104744
```

## 3. 逐段核对的关键点

- **gb2312 解码**：`decodeGb2312` 用 Node 内置 `TextDecoder('gbk')`，`createStzbSource` 走 `response.arrayBuffer()` → `decodeFn`，**没有用 `res.text()`**。测试还反向断言"同一串字节按 UTF-8 解不是率土"，锁住不走错路
- **超时**：`fetchFn(url, { signal: AbortSignal.timeout(8000) })`，官方站慢不会挂死定时器
- **日期两种格式**：`timeline/m(\d{4})(\d{2})(\d{2})` 和 `notice/(\d{4})/(\d{2})/(\d{2})/` 都支持，兜底 `new Date(0).toISOString()` 不出 `Invalid Date`
- **注册**：只加一行 `createStzbSource()`，`collectBeacons` 的 `allSettled` 逻辑和签名没动——一个源挂了不影响另一个
- **提交范围**：`2a9cdb1` 只含 `api/src/modules/beacon/{registry.ts,sources/stzb.ts}` + 3 个测试，没混 web/specs/.env/data

## 4. 过程偏差（都成立，已处理）

1. **任务说明 gb2312 字节写错**：初版 `C2 CA CB F7` 实测解出"率索"不是"率土"，代码 AI 按"解出率土"的本意用了正确字节 `C2 CA CD C1` 并在测试注释里写明。方案 AI 用 `TextDecoder('gbk')` 复验确认它是对的，**已把勘误写回任务说明 §5**。这类"代码 AI 发现方案文档错误"是双 AI 交叉审查的正常收益。
2. **占位函数红因**：任务说明 §6 要求红因全是断言失败，代码 AI 把占位从 `throw new Error('not implemented')` 改成返回空值，让 9 条红都是 `ERR_ASSERTION`。符合口径，放行时已确认。
3. **截图卡住**：代码 AI 报告卡在无头 Chrome 调试端口（`cdp error: fetch failed`），实际**截图已落盘且内容有效**——是它后来想重拍才卡住。方案 AI 亲自打开复核，图里 10 条 stzb 卡片齐全，不需要重拍。截图工具端口问题是环境故障，不是功能缺陷。

## 5. 已知缺口（明确不在本步范围）

官方标题如"时代版11月25日例行更新预告"不含"率土之滨"四字，现有关键词"率土之滨"（`isActive: false`）匹配不到——这是匹配层缺口，Step 13 只负责把源接进来显示出来。要做中文标题命中，需单独一步扩展匹配层（查询扩展/别名/语义匹配），方案 AI 已在任务说明 §4 约束 8 明令本步不许做。

## 6. 收尾

- 关键词配置 `api/data/watch-terms.json` 仍是"率土之滨"一条、`isActive: false`，演示词没留
- API 服务已停
- 当前仓库 `ahead 1`（`2a9cdb1` 代码未推），本步文档（本文 + 任务说明 + 路线更新 + 截图）未提交
