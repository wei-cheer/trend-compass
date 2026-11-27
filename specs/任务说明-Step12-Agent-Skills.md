# 任务说明-Step12：Agent Skills 技能包（双路径自动降级）

> 直接转发给写代码的 AI。目标、文件、验收命令都在下面，照着做即可。
> 前置：Step 0~11 已完成验收（api 32/32、web 10/10 全绿；SSE 急报已上线）。
> 本步按 **M 级走 TDD**（脚本 + 数据源切换 + 报告格式化），红→绿分两次贴回。
> 本步是「多源聚合」切片第七步、也是路线最后一步：把整条监控链封装成**跨 AI 工具可复用**的技能包——需求规格里"产品形态"的另一半。

## 一句话目标

在仓库 `skills/trend-compass/` 产出一个标准 Agent Skills 技能包：别的 AI 装上后，用自然语言就能查热点、生成报告。技能脚本**自动探测后端**——本地 API 在跑就走 `/api/sweep/latest` 拿真实 AI 审核结果；没起服务就用 Node 内置 `fetch` 自抓 HackerNews 降级；两条路径输出**同一个 JSON 结构**，调用方 AI 不需要知道走的是哪条。

**名词当场解释**：
- **Agent Skill**：一个带 YAML frontmatter 的 `SKILL.md` + 脚本/参考文档目录。别的 AI 工具（Cursor / Claude Code / WorkBuddy 等）读取 frontmatter 里的 `description` 判断何时调用，再按正文指引跑脚本。
- **frontmatter**：`SKILL.md` 开头 `---` 包住的 `name` / `description` 字段——是技能被发现的关键，description 要写清"什么时候该用我"。
- **自动降级（degrade）**：先试 API，探测不通就静默切到本地自抓，不报错、不卡住。**注意跟已有 `degraded: true` 字段区分**——那是审核失败的标记，本步的降级用顶层 `mode: 'fallback'` 表达，别混用。
- **零依赖**：不 `npm install` 任何新包。脚本用 `.mjs` + Node 内置 `fetch` / `node:fs` / `node:process`，直接 `node script.mjs` 就能跑，不需要 tsx、不需要编译、不需要后端服务（降级路径）。

## 硬性约束（必须遵守，否则验收不通过）

1. **只在 `I:\apps\trend-compass` 里写文件**，不要碰 `I:\apps\yupi-hot-monitor`（只读参考）。
2. **命名独立原创**：技能目录 `skills/trend-compass/`、frontmatter `name: trend-compass`、脚本 `collect.mjs` / `format.mjs`。**不要**沿用参考仓库的 `hot-monitor` / `search_web.py` / `generate_report.py` 命名，也不要复制它的文案。
3. **零新依赖**：根目录和 `api/`、`web/` 的 `package.json` **一个依赖都不加**。技能脚本是纯 `.mjs`，只用 Node 内置模块。**不装** `requests` / `beautifulsoup4` / `axios` / `cheerio` / 任何新包。口诀：要不要 `npm install` 或 `pip install`？要，就是依赖；不要，就不是。
4. **双路径自动降级是核心**：`collect.mjs` 先探测 `GET http://localhost:3001/api/probe/status`（2 秒超时）；返回 `state: 'online'` → 走 `GET /api/sweep/latest`，输出带 `audits` 的完整快照；探测失败/超时/非 200 → 静默切 fallback，用内置 `fetch` 抓 `https://hacker-news.firebaseio.com/v0/topstories.json` 取前 N 个 ID，再并发抓 item（并发上限 5），归一化成 `Beacon[]`，`audits: []`、`model: null`。**两条路径都输出同一个 `CollectResult` 结构**（见下）。
5. **API 也要超时保护**：走 API 时 `/api/sweep/latest` 若 3 秒内不返回或返回非 200，**也降为 fallback**（不能让 skill 因为后端半死不活而挂住）。
6. **不碰真实数据文件**：脚本只读后端接口或抓公开 API；**不写** `api/data/*.json`、不改关键词配置、不调 `/api/sweep/run`、不消耗 token。
7. **测试全离线**：注入假 `fetch`（probe 通/不通、API 通/不通、HN 通/不通各种组合），**不真抓 HackerNews、不真调后端、不需要 key**。真调只在最后验收那一次。
8. **不影响既有测试**：`api/` 和 `web/` 的代码**一行都不改**。技能的测试单独放 `skills/trend-compass/tests/`，用 `node --test` 跑 `.mjs`，不并入 api 的 `npm test`（基线 32 条必须原封不动）。
9. **报告格式原创**：用咱们的语义（烽火 / 罗盘 / 命中），不抄参考仓库的 emoji 分档模板；`format.mjs` 是纯函数（读 stdin JSON → 输出 Markdown 到 stdout），方便离线测。
10. **只提交不推送**（push 由方案 AI 统一做）；**不要 add `specs/` 文档、不要 add `api/.env`、不要 add `api/data/*.json`**。
11. 提交信息固定为 `feat(skill): add trend-compass agent skill with api fallback (step12)`。
12. **本步不做**：不做 MCP Server、不做登录鉴权、不做技能持久化配置、不做中文信息源、不做多语言、不做技能自动安装脚本。只做"技能包 + 双路径采集脚本 + 报告生成 + 可复用的说明文档"。

## 数据结构

`CollectResult`（两条路径统一输出，stdout 一行 JSON）：
```js
{
  mode: 'api' | 'fallback',   // 走的哪条路径
  fetchedAt: 'ISO 字符串',
  keyword: '用户传入的关键词（可能空）',
  beacons: [{ id, title, url, source, score, publishedAt }],
  matches: [{ beaconId, matchedTerms }],
  audits: [{ beaconId, matchedTerms, isReal, reason, degraded }],  // fallback 时恒为 []
  model: 'xxx' | null,          // fallback 时恒为 null
  status: 'ok' | 'degraded'     // API 快照原样透传；fallback 恒为 'degraded'
}
```

**脚本 CLI**：
```bash
node skills/trend-compass/scripts/collect.mjs --keyword "率土之滨" --limit 10
```
- `--keyword`（可选）：过滤标题含该词的热点（大小写不敏感）；不传则输出全部
- `--limit`（可选，默认 10）：每条路径最多取几条
- 输出：stdout 只有 JSON（便于 AI 解析）；错误/诊断写 stderr
- 失败兜底：两条路径都失败时输出 `{ mode:'fallback', beacons:[], audits:[], status:'degraded', ... }`，**进程退出码 0**（技能不能因为网络崩而让调用方 AI 报错）

**纯函数**（离线测）：
```js
export function normalizeHnStory(item)            // HN item → Beacon
export function filterByKeyword(beacons, keyword) // 大小写不敏感过滤，keyword 空则原样返回
export function buildCollectResult(input)         // 组装统一结构，缺省字段补默认值
export function formatReport(result)              // CollectResult → Markdown 字符串
```

**依赖注入**（可注入假 fetch 才能离线测）：
```js
export async function collect(options: {
  keyword?: string
  limit?: number
  fetchFn?: typeof fetch          // 默认全局 fetch；测试注入假的
  probeUrl?: string               // 默认 http://localhost:3001/api/probe/status
  latestUrl?: string              // 默认 http://localhost:3001/api/sweep/latest
  hnTopUrl?: string               // 默认 HackerNews topstories
  now?: () => string              // 默认 () => new Date().toISOString()
}): Promise<CollectResult>
```

## 要改 / 新增的文件

| 文件 | 动作 | 阶段 | 内容要点 |
| --- | --- | --- | --- |
| `skills/trend-compass/tests/collect.test.mjs` | 新增 | 红 | 注入假 fetch：probe 通→走 API 且 audits 带入；probe 不通→fallback 抓 HN；API 超时/非200→fallback；HN 挂→空结果不抛；两条都挂→空结果退出码语义；关键词过滤大小写不敏感；normalizeHnStory 字段映射；buildCollectResult 缺省字段 |
| `skills/trend-compass/tests/format.test.mjs` | 新增 | 红 | formatReport 纯函数：API 模式带 AI 判定段、fallback 模式标注"未接后端"、空结果不崩、关键词空/有、Markdown 结构含标题+时间+来源 |
| `skills/trend-compass/scripts/collect.mjs` | 新增 | 红（占位）→绿 | CLI 解析 + `collect()` 双路径 + 超时控制 + 并发上限 5 + 统一输出；红阶段导出占位函数让测试 import 不挂 |
| `skills/trend-compass/scripts/format.mjs` | 新增 | 红（占位）→绿 | `formatReport()` + stdin 读取 + stdout 输出 |
| `skills/trend-compass/SKILL.md` | 新增 | 绿 | frontmatter（`name: trend-compass` + 中英文触发词的 description）+ 工作流（何时用/怎么跑/怎么解读）+ 双路径说明 + 报告模板；写清楚"别的 AI 装上后第一步做什么" |
| `skills/trend-compass/references/api-contract.md` | 新增 | 绿 | 后端接口契约（probe/latest 的字段、mode 三态、SSE 地址），让调用方 AI 知道数据从哪来 |
| `skills/trend-compass/references/report-guide.md` | 新增 | 绿 | 报告撰写规范：怎么结合 AI 判定与命中词做取舍、率土之滨 blogger 场景的输出偏好 |
| `README.md`（仓库根） | 修改 | 绿 | 加一节"Agent Skill 用法"：怎么把 `skills/trend-compass/` 复制到别的 AI 工具、两条路径的区别、一个自然语言调用示例 |

**红阶段"占位"是允许的**：让红因是"断言失败"而不是 `Cannot find module`。Step 8/9/10/11 已验证这条流程可行。

**注入点是本步测试能离线的关键**（照抄，别自创）：
- 假 fetch：`async (url) => { if (String(url).includes('probe')) return probeResp; ... }`，用 `Response` 对象或最小 `{ ok, status, json: async()=>... }` 形状
- 假 HN：topstories 返回 `[1,2,3]`，item 返回 `{ id, title, score, time, url }`
- 超时测试：假 fetch 里 `await new Promise(() => {})` 永不 resolve，靠 `AbortSignal.timeout()` 触发

## 验收命令（red → green 两次贴回）

**阶段一 · 红（贴给我确认后才准写实现）**：只新增 2 个测试文件 + 2 个脚本占位，**不要**写真实采集、不要动 `api/` / `web/` / `README.md`。

```bash
cd /i/apps/trend-compass/skills/trend-compass && node --test tests/*.test.mjs
```

期望红阶段结果：**tests 8~12，全是失败断言**（本步是独立测试集，没有 api 基线；红因必须是断言失败，不是 `Cannot find module` / 语法错）。贴出完整统计和红输出。

> 验收四要素：①命令 `node --test tests/*.test.mjs`；②期望全红且红因是断言；③正确值来源 = 本文 §数据结构；④失败长什么样 = expected mode/audits/字段 vs 实际 空/undefined。

**阶段二 · 绿（我放行后再做）**：填真实实现，然后：

```bash
# 技能测试 + api/web 回归（确认技能没污染既有代码）
cd /i/apps/trend-compass/skills/trend-compass && node --test tests/*.test.mjs   # 全绿
cd /i/apps/trend-compass/api && npm test && npm run build                       # 32/32 全绿
cd /i/apps/trend-compass/web && npm test && npm run build                       # 10/10 全绿
```

**双路径实测**（不用 key、不花 token；fallback 路径要带代理才抓得到 HN）：
```bash
# 路径 A：API 模式——先起后端（Node 24，见 Step11-说明 §4）
cd /i/apps/trend-compass/api && NODE_USE_ENV_PROXY=1 HTTPS_PROXY=http://127.0.0.1:<当场实测端口> \
  /c/Users/86176/AppData/Local/nvm/v24.19.0/node.exe --import tsx src/main.ts
# 另开终端
node skills/trend-compass/scripts/collect.mjs --keyword "率土之滨" --limit 10
# 期望：mode='api'，beacons/audits/model 都有值（或快照为空但结构完整）

# 路径 B：fallback 模式——停掉后端再跑
node skills/trend-compass/scripts/collect.mjs --keyword "AI" --limit 5
# 期望：mode='fallback'，beacons 有真实 HN 数据，audits=[]，model=null，status='degraded'

# 路径 C：两条都挂——把 probeUrl/latestUrl 指到不存在的端口
node skills/trend-compass/scripts/collect.mjs --limit 3   # 期望空结果、不抛、退出码 0

# 报告生成（把 A 的输出喂给 format）
node skills/trend-compass/scripts/collect.mjs | node skills/trend-compass/scripts/format.mjs
# 期望：Markdown 报告含标题、时间、命中词、来源；API 模式带 AI 判定段
```

**看到什么算对**：A 的 `mode:'api'` 且 `audits` 非空（或快照本来为空时结构完整）；B 的 `mode:'fallback'`、HN 数据真实、`audits:[]`；C 不崩；报告可读且不是 JSON 原文。**两条路径的 JSON 字段集合完全一致**（用 `Object.keys` 对比），这是"调用方不用知道走哪条"的铁证。

**技能可用性验收（本步关键，不做不算完）**：
- 把 `skills/trend-compass/` 整个目录当作要装进别的 AI 的技能包，打开 `SKILL.md` 只读 frontmatter + 正文，**照它写的步骤从零操作一遍**（不允许看任务说明补步骤）：能不能在 3 分钟内跑出报告？
- 检查 `SKILL.md` 的 description 是否含明确触发词（"查热点" / "率土之滨更新" / "生成热点报告" / "monitor trending" 等），让别的 AI 知道何时该调用
- 截图落盘 `specs/验收截图-Step12.jpg`：终端里 A/B 两条路径的 JSON 输出 + format 生成的 Markdown 报告（同一屏能看出模式切换与结构一致）

**常见失败**：
- 技能测试挂进 api 测试集 → 路径写错了，技能的 `.mjs` 测试必须独立跑
- fallback 抓不到 HN → Node 22 不认 `NODE_USE_ENV_PROXY`；fallback 实测用 Node 24（见 Step11-说明 §4）
- 两条路径字段不一致 → `buildCollectResult()` 没有统一补缺省字段；这是本步最核心的契约
- 技能脚本卡住 → probe / API / HN 三处都要超时保护；并发抓 item 要有上限（5）
- `SKILL.md` 写完别的 AI 看不懂 → description 没写触发词、正文没写"第一步跑什么命令"

## 提交（只提交，不推送）

```bash
cd /i/apps/trend-compass
git status              # 确认只有 skills/ 和 README.md 的改动
git add skills README.md
git commit -m "feat(skill): add trend-compass agent skill with api fallback (step12)"
git log -1 --oneline
```

**注意**：`git status` 里若出现 `specs/` 文档、`api/.env`（真实 key）、`api/data/*.json`，**都不要 add**。也不要 `git push`。

## 交付要求（分两次）

**第一次（红）**：`node --test tests/*.test.mjs` 失败输出（红在断言值，不是加载错）。我确认后放行绿阶段。

**第二次（绿）**：六项——
1. `skills/trend-compass` 测试全绿 + api 32/32 + web 10/10 全绿（后两者证明没污染既有代码）
2. 双路径实测输出（API 模式 / fallback 模式 / 双挂空结果 / format 报告），并附 `Object.keys` 对比证明字段一致
3. 技能可用性自测结论：只看 SKILL.md 能不能 3 分钟内跑出报告
4. **浏览器/终端截图落盘 `specs/验收截图-Step12.jpg`**（两条路径输出 + Markdown 报告），不要 add / 不要提交
5. `git status` 确认无 specs / 无 `api/.env` / 无 `api/data/*.json` 混入
6. `git log -1 --oneline`

**本步做完就停**。这是路线最后一步，做完我统一验收收尾，不要再开新功能。
