---
name: trend-compass
description: 查询互联网热点并生成中文简报（烽火 · 热点罗盘）。当用户说「查热点」「今天有什么热点」「看看率土之滨的更新」「生成热点报告」「监控某关键词的新闻」「monitor trending topics」「what's trending on Hacker News」「news digest」时使用。支持关键词过滤与 AI 真实性判定，自带 API/本地抓取双路径降级，离线也能出结果。
---

# trend-compass · 烽火热点罗盘

把「查热点 → 过滤 → 生成简报」封装成一条命令。**不需要安装任何依赖**，有 Node 18+ 即可。

## 第一步：跑采集脚本

在技能目录下执行（关键词和条数都可选）：

```bash
node scripts/collect.mjs --keyword "率土之滨" --limit 10
```

- 不带 `--keyword` 就是全部热点；`--limit` 默认 10。
- **stdout 只有一行 JSON**（下面是它的结构），诊断信息在 stderr：
  `{ mode, fetchedAt, keyword, beacons[], matches[], audits[], model, status, sources[] }`
- `mode` 告诉你数据从哪来：`api` = 本地后端快照（含 AI 判定），`fallback` = 本地自抓（stzb 官方公告 + HackerNews，实际用到哪些看 `sources[]`，无 AI 判定）。
- `sources` 只在 `fallback` 下有值，按实际抓成功的源填写（顺序即优先级）；`api` 下恒为 `[]`。为空说明两个自抓源都挂了。
- 脚本自带超时与降级：后端没起、后端卡住、任一自抓源挂掉，都会输出空结果并且**退出码仍是 0**，不会让调用方报错。

## 第二步：生成 Markdown 报告

把采集结果直接管道给格式化脚本：

```bash
node scripts/collect.mjs --keyword "AI" --limit 5 | node scripts/format.mjs
```

输出是中文简报：标题、生成时间、数据来源、每条热点的来源/热度/时间/链接、命中词，API 模式下还有「AI 判定：真实 / 存疑」与理由。

## 怎么解读结果

| 字段 | 含义 |
| --- | --- |
| `mode: 'api'` | 走本地后端快照，`audits` 有 AI 判定（`isReal` 表示这条热点是否真的与关键词相关） |
| `mode: 'fallback'` | 未接后端，本地自抓（stzb 公告 + HackerNews，看 `sources[]`）；`audits` 恒为空、`model` 恒为 `null`、`status` 恒为 `degraded` |
| `matches[].matchedTerms` | 该热点命中了哪些关键词 |
| `audits[].degraded: true` | AI 调用失败，此时不要引用它的结论 |

要点：

1. **先看 `mode`**：`fallback` 时只做"关键词命中"判断，别声称有 AI 结论。
2. `audits` 里 `isReal: false` 不是错误，是提示这条可能只是字面命中，比如同名游戏与外网新闻。
3. `status: 'degraded'` 表示这次采集有降级，报告里要如实说明。

判定口径（`isReal` / `importance` / `relevance` 怎么判）见 [references/analysis-guide.md](references/analysis-guide.md)。

## 双路径说明

1. 先探测 `http://localhost:3001/api/probe/status`（2 秒超时）。
2. 探到 `state: 'online'` → 读 `GET /api/sweep/latest`（3 秒超时），拿后端定时巡检产出的快照，含真实 AI 审核。
3. 任意一步失败/超时/非 200 → 静默降级：**并发**自抓 stzb 官方公告（8 秒超时，gb2312 按字节解码）与 HackerNews `topstories` 前 N 条（并发上限 5，每条 5 秒超时）。任一源失败不影响另一个，合并后 stzb 在前、总条数受 `--limit` 约束，实际用到的源记在 `sources[]`。
4. 两条路径都由 `buildCollectResult()` 收口，**字段集合完全一致**，调用方不需要知道走的哪条。

接口细节见 [references/api-contract.md](references/api-contract.md)，写作偏好见 [references/report-guide.md](references/report-guide.md)。

## 报告模板（可直接套用）

```markdown
# 烽火 · 热点罗盘报告

生成时间：YYYY-MM-DD HH:mm:ss ±HH:mm（本地时间 + 时区偏移）
数据来源：后端快照（含 AI 审核） / 本地直连 stzb 公告 + HackerNews（未接后端，无 AI 审核）
筛选关键词：xxx

## 标题
- 来源：hackernews · 热度：12 · 时间：YYYY-MM-DD HH:mm:ss
- 链接：https://…
- 命中：xxx
- AI 判定：真实 — 理由

---
共 N 条热点，命中 M 条。
```

## 边界

- 不写任何后端数据文件，不调 `/api/sweep/run`，不消耗 AI token。
- 不做登录、不做持久化配置、不做 MCP Server。
- 离线路径覆盖 stzb 官方公告 + HackerNews；其他源（B站/搜狗/Twitter 等）需要后端在跑。
