# 热点罗盘 · trend-compass

把分散在多个信息源的热点抓到一个页面里，按你设置的关键词筛出相关条目，用 AI 判断「真假 + 重要程度 + 相关度」，并在巡检发现新命中时实时推到页面顶部。

项目最初为《率土之滨》自媒体创作者而写：官网公告和 HackerNews 上的动态一次看全，减少每天手动翻找素材的时间。关键词可自由配置，换成别的主题同样能用。

---

## 一、这个项目解决什么问题

找选题的日常是：翻官网公告、翻 HackerNews、再判断哪条是真消息、哪条跟自己做的内容有关——重复、零散、耗时。

本项目把这条链路固定成一条流水线：

1. **抓**：后端每轮巡检从所有信息源并发抓取，单个源失败不影响其他源。
2. **筛**：只保留你启用的关键词（含别名）命中的条目，并丢掉超过新鲜度窗口的旧内容。
3. **判**：把命中的标题交给 OpenAI 兼容接口，得到 `isReal`（真假）、`importance`（重要程度）、`relevance`（相关度 0–100）。
4. **裁**：相关度低于阈值的命中不再进入快照（卡片仍保留，只摘掉「命中」标签和 AI 徽章）。
5. **推**：巡检快照里出现新的「热点 + 关键词」组合时，通过 SSE 推送到页面。
6. **看**：前端只读最近一份巡检快照，卡片式信息流，可筛选、排序、看 AI 判定理由。

页面本身不负责抓取和调用 AI，它只消费后端产出的快照，因此关掉页面不会中断巡检。

## 二、仓库的四个部分

| 目录 | 是什么 | 技术栈 |
| --- | --- | --- |
| [`api/`](api/) | 后端：抓取、匹配、AI 审核、巡检、SSE、同源托管前端 | TypeScript + Express 5，运行时只依赖 `express` 和 `dotenv` |
| [`web/`](web/) | 前端：单页热点看板 | React 19 + Vite 8，纯 CSS，无 UI 组件库 |
| [`skills/trend-compass/`](skills/trend-compass/) | 不依赖后端的命令行 Skill：查热点、出 Markdown 简报，可装进支持 Agent Skills 的工具 | 原生 ESM `.mjs`，零 npm 依赖 |
| [`specs/`](specs/) | 需求、实施方案、每步任务说明与验收记录、学习笔记 | Markdown |

三端测试相互独立，共用 `node:test`，不引入测试框架。

---

## 三、主要功能

### 后端（`api/`）

**信息源**（[`api/src/modules/beacon/sources/`](api/src/modules/beacon/sources/)）

- HackerNews：取 `newstories.json` 前 10 条，只保留有标题的 story。
- 《率土之滨》官网公告：抓公告列表页，按 gb2312（`TextDecoder('gbk')`）解码，最多 10 条，8 秒超时。
- 两个源并发抓取（`Promise.allSettled`），合并后按热度分降序；新增源只需实现 `BeaconSource` 接口并注册进 [`registry.ts`](api/src/modules/beacon/registry.ts)。

**关键词与别名**（[`api/src/modules/watchterm/`](api/src/modules/watchterm/)）

- 关键词支持新增、删除、启停、改别名，以及分类标注（`official` / `other-game` / `outside`，仅作展示，不参与过滤）。
- 每个关键词可挂多个别名。别名参与匹配，但命中结果里返回的始终是原词。
- 数据持久化在 `api/data/watch-terms.json`，写入采用「临时文件 + 原子重命名」。

**匹配**（[`api/src/modules/beaconmatch/matcher.ts`](api/src/modules/beaconmatch/matcher.ts)）

- 只使用启用中的关键词；对标题做大小写不敏感的**子串**匹配，原词和别名一起找。
- 一条热点命中的全部原词都记录在 `matchedTerms` 里。

**AI 审核**（[`api/src/modules/beaconaudit/`](api/src/modules/beaconaudit/)）

- 调用任意 OpenAI 兼容的 `/chat/completions`，默认硅基流动，要求模型只返回 JSON：`{"isReal", "reason", "importance", "relevance"}`。
- `importance` 四档 `urgent/high/medium/low`，`relevance` 为 0–100 整数；`temperature 0.2`、30 秒超时。
- 没配 key、HTTP 非 2xx、解析失败、请求异常一律降级为 `degraded: true`，不抛 500，页面不会崩。
- 模型优先级：请求体传入 > `AI_MODEL` > 内置默认 `Qwen/Qwen2.5-7B-Instruct`。

**新鲜度与相关度阈值**

- 新鲜度：只把 `SWEEP_FRESH_DAYS`（默认 7 天）内的命中送审；时间无法解析的条目保守放行（[`is-fresh.ts`](api/src/modules/freshness/is-fresh.ts)）。
- 相关度：`SWEEP_MIN_RELEVANCE` 默认 50，`0` 表示不过滤。只从快照的 `matches` / `audits` 中剔除，`beacons` 一条不动；没有 `relevance` 或数值非法的条目一律放行（[`relevance.ts`](api/src/modules/sweep/relevance.ts)）。

**巡检**（[`api/src/modules/sweep/runner.ts`](api/src/modules/sweep/runner.ts)）

- 启动即跑一轮，之后按 `SWEEP_INTERVAL_MS`（默认 30 分钟）定时跑。
- 每轮：抓取 → 匹配 → 新鲜度过滤 → 最多取 5 条逐条审核 → 相关度裁剪 → 写快照。
- 防重叠：已有巡检在跑时，`POST /api/sweep/run` 直接返回 `409`，页面收到后静默回读上一份快照。
- 存储模式可在页面热切换：`memory`（仅内存，默认）、`file`（追加到 `api/data/sweep-history.json`，最多 50 份）、`both`；模式本身存在内存中，重启回到 `memory`。

**站内急报（SSE）**（[`api/src/modules/flare/`](api/src/modules/flare/)）

- `GET /api/flare/stream` 建立长连接，先发 `ready` 和最近急报，再实时广播新增命中。
- 以「`beaconId` + 命中词」去重；首次快照只建立基线不推送；最近保留 10 条；每 25 秒发一次心跳注释。

**同源部署与访问口令**

- Express 同时提供 `/api/*` 与 `web/dist` 静态文件，非 `/api` 的 GET 请求回落到 `index.html`（SPA 兜底）。
- 口令守卫：未配置 `ADMIN_TOKEN` 时全部放行；配置后放行 `GET/HEAD/OPTIONS`（SSE 的 `EventSource` 带不了请求头），其余 `/api` 写请求必须带 `x-admin-token`，常量时间比较。
- CORS 仅放行 `http://localhost:5173`（开发用；同源部署后不依赖它）。

### 前端（`web/`）

单页看板，所有请求和状态集中在 [`App.tsx`](web/src/App.tsx)，纯函数拆在独立文件里便于单测：

- **探针条**：调 `/api/probe/status` 显示后端是否在线（仅状态灯，不阻塞快照加载）。
- **烽火急报**：订阅 SSE，展示最近一条急报和最近 10 条历史。
- **巡检面板**：切换存储模式、手动「立即巡检」、显示上次巡检相对时间、相关度滤除条数。
- **审核模型**：预设 Qwen2.5-7B / DeepSeek-V3 / GLM-4.6，也可填自定义模型 ID；切换预设会立即用新模型重跑巡检。
- **热点列表**：4 维筛选（来源 / 命中关键词 / 时间范围 / 重要性）、5 种排序（默认 / 最新发布 / 热度 / 重要程度 / 相关性），筛选条件同步到 URL 查询参数，刷新不丢。
- **卡片**：标题外链、AI 判定徽章（真实 / 存疑 / 未判定）、重要程度、相关度、命中词、理由折叠（超过 40 字才截断）、一键展开/折叠当前可见理由、相对时间（悬停看绝对时间）。
- **关键词清单**：新增（含逗号分隔别名）、启停、删除；重复关键词返回 409 时弹出冲突条，可选择把本次别名合并进已有词条；「AI 生成别名」把模型返回的变体填进输入框，由人确认后再保存。
- **访问口令**：点右上角「访问口令」写入 `localStorage`，之后所有请求自动带 `x-admin-token`，遇到 401 会提示重输并重试一次。

### 命令行 Skill（`skills/trend-compass/`）

标准 Agent Skills 技能包，有 Node 18+ 即可运行，不装任何依赖，也不写后端数据文件。

**双路径自动降级**（[`collect.mjs`](skills/trend-compass/scripts/collect.mjs)）

1. 先探测 `http://localhost:3001/api/probe/status`（2 秒超时）。
2. 在线 → 读 `GET /api/sweep/latest`（3 秒超时），得到带 AI 判定的快照（`mode: "api"`）。
3. 任一步失败 → 并发自抓官网公告 + HackerNews `topstories`（`mode: "fallback"`，无 AI 判定），实际用到的源记在 `sources[]`。
4. 两条路径输出同一套字段（`mode / fetchedAt / keyword / beacons / matches / audits / model / status / sources`），任何失败都以退出码 0 输出空结果。

**命令**

```bash
# 在 skills/trend-compass 目录下
node scripts/collect.mjs --keyword "率土之滨" --limit 10
node scripts/collect.mjs --keyword "AI" --limit 5 | node scripts/format.mjs
```

`collect.mjs` 的 stdout 只有一行 JSON，诊断信息走 stderr；`format.mjs` 把它渲染成中文 Markdown 简报（标题、生成时间、数据来源、每条热点的来源/热度/时间/链接/命中词，API 模式下附 AI 判定与理由）。

**参考资料**：[`references/api-contract.md`](skills/trend-compass/references/api-contract.md)（接口契约）、[`analysis-guide.md`](skills/trend-compass/references/analysis-guide.md)（降级时如何自行判定真假/重要度/相关度）、[`report-guide.md`](skills/trend-compass/references/report-guide.md)（简报写法）。

---

## 四、快速开始

### 环境要求

| 项 | 要求 |
| --- | --- |
| Node.js | 主项目 Node 22+（`start.bat` 按 Node 24 环境编写）；只跑 `skills/` 时 Node 18+ |
| 包管理器 | npm（仓库使用 `package-lock.json`） |
| AI 服务 | 任意 OpenAI 兼容接口；**不配也能启动**，审核会降级为 `degraded: true` |

根目录没有 `package.json`，依赖分别在 `api/` 和 `web/` 下安装。

### 配置 `api/.env`

```bash
cd api
copy .env.example .env      # macOS / Linux: cp .env.example .env
```

然后编辑 `api/.env`：

- `SILICONFLOW_API_KEY`：填你自己的 key，不填则 AI 审核降级；
- `ADMIN_TOKEN`：留空表示不做写接口校验（仅限本机开发），部署到公网必须填随机串；
- 其余项可保持默认，完整清单见[环境变量](#五环境变量)。

`api/.env` 已被 `.gitignore` 忽略，不会进仓库。

### 方式一：Windows 一键启动

双击根目录 [`start.bat`](start.bat)，脚本会依次：

1. 检查 Node（找不到则报错退出）；`api/` 或 `web/` 下没有 `node_modules` 时自动 `npm install`；
2. 构建 web，再构建 api；
3. 调 [`scripts/ensure-token.mjs`](scripts/ensure-token.mjs)：若 `api/.env` 里没有 `ADMIN_TOKEN` 就生成 48 位随机串写入（幂等），并在窗口打印一次；
4. 在新窗口启动 `npm start`（单端口 3001）；若 `cpolar` 在 PATH 中就执行 `cpolar http 3001`，否则提示手动打开 cpolar 映射 3001；
5. 打开 `http://localhost:3001`。

关闭服务窗口即停止。注意：脚本只保证 `ADMIN_TOKEN` 存在，**不会帮你填 `SILICONFLOW_API_KEY`**，要先按上一节建好 `.env`。

### 方式二：本地开发（热更新）

```bash
# 终端 1 —— 后端（tsx watch）
cd api
npm install
npm run dev        # http://localhost:3001

# 终端 2 —— 前端（Vite）
cd web
npm install
npm run dev        # http://localhost:5173，/api 代理到 3001
```

开发时用 `http://localhost:5173` 访问；后端没起时页面会显示探针不可达、快照拉取失败。

### 方式三：生产构建后单端口运行

```bash
cd web
npm run build      # 输出 web/dist

cd ../api
npm run build      # 输出 api/dist
npm start          # Express 同时提供 API 与 web/dist
```

访问 `http://localhost:3001`，前端和接口同源，公网穿透只需映射 3001 一个端口。

### 打开页面后做什么

1. 点右上角「访问口令」，粘贴 `start.bat` 打印的口令（未设置 `ADMIN_TOKEN` 可跳过）。
2. 点「立即巡检」生成第一份快照；也可以等定时器自动跑（默认 30 分钟）。
3. 在「关键词 · 监控清单」添加要盯的词和别名，点「AI 生成别名」可让模型给一组候选（确认后才保存）。
4. 用工具栏筛选、排序，展开卡片看 AI 判定理由。
5. 新命中会通过 SSE 出现在顶部「烽火急报」，不用手动刷新。

---

## 五、环境变量

全部读取自 `api/.env`（由 `dotenv` 加载）。**修改后需重启 api 进程。**

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `PORT` | `3001` | 后端监听端口 |
| `ADMIN_TOKEN` | 空 | 写接口访问口令；空 = 不校验（仅本机开发），非空则校验 `x-admin-token` |
| `SILICONFLOW_API_KEY` | 空 | AI 服务 key；空 = 审核直接降级，不发请求 |
| `AI_BASE_URL` | `https://api.siliconflow.cn/v1` | OpenAI 兼容接口地址（尾部 `/` 会被去掉） |
| `AI_MODEL` | `Qwen/Qwen2.5-7B-Instruct` | 默认审核模型，页面选择的模型会覆盖它 |
| `SWEEP_INTERVAL_MS` | `1800000`（30 分钟） | 巡检间隔；非数字或 ≤0 回默认 |
| `SWEEP_FRESH_DAYS` | `7` | 新鲜度窗口（天）；非数字或 ≤0 回默认 |
| `SWEEP_MIN_RELEVANCE` | `50` | 相关度阈值 0–100；`0` = 不过滤；非整数或越界回默认 |

`api/.env.example` 包含 `PORT`、`SILICONFLOW_API_KEY`、`AI_BASE_URL`、`AI_MODEL`、`ADMIN_TOKEN` 和注释掉的 `SWEEP_MIN_RELEVANCE`；`SWEEP_INTERVAL_MS` 与 `SWEEP_FRESH_DAYS` 由代码直接读取，模板中未列出，需要时自行追加。

---

## 六、数据流

```mermaid
flowchart LR
  A["信息源<br/>HackerNews / 率土公告"] --> B["并发抓取<br/>allSettled + 按热度排序"]
  B --> C["关键词匹配<br/>原词 + 别名"]
  C --> D["新鲜度过滤<br/>默认 7 天"]
  D --> E["AI 审核前 5 条<br/>isReal / importance / relevance"]
  E --> F{"相关度 ≥ 阈值<br/>默认 50"}
  F -->|达标| G["巡检快照<br/>memory / file"]
  F -->|未达标| H["只剔除 matches 与 audits<br/>filtered 计数"]
  G --> I["SSE 烽火急报"]
  G --> J["前端卡片列表"]
  G --> K["Skill 读取快照"]
```

---

## 七、API 一览

全部挂在 `/api` 下。配置了 `ADMIN_TOKEN` 时，**GET/HEAD/OPTIONS 公开，其余方法需要 `x-admin-token` 请求头**（SSE 走 GET，因此不需要口令）。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/probe/status` | 探活，返回 `{ state, checkedAt }` |
| GET | `/api/beacons` | 现场抓取一次，返回当前热点列表（不读快照） |
| GET | `/api/watch-terms` | 关键词列表 |
| POST | `/api/watch-terms` | 新增关键词（可带 `aliases`）；重名返回 `409` 与已有 `termId` |
| PATCH | `/api/watch-terms/:id` | 整体替换该词的 `aliases`（缺失字段返回 400） |
| PATCH | `/api/watch-terms/:id/toggle` | 启用 / 停用 |
| DELETE | `/api/watch-terms/:id` | 删除 |
| POST | `/api/beacon-match` | 现场抓取并按当前关键词匹配，返回 `matches` |
| POST | `/api/beacon-audit` | 现场抓取、匹配并对最多 5 条命中做 AI 审核 |
| POST | `/api/key-expand` | 关键词扩展，返回 5–8 个候选变体（`{ variants, model, degraded }`） |
| GET | `/api/sweep/latest` | 最近一份快照与历史，返回 `{ mode, latest, history }` |
| GET | `/api/sweep/settings` | 当前存储模式与巡检间隔 |
| POST | `/api/sweep/settings` | 切换存储模式（`memory` / `file` / `both`） |
| POST | `/api/sweep/run` | 手动触发一轮巡检；正在跑时返回 `409` |
| GET | `/api/flare/stream` | SSE 长连接（`ready` / `recent` / `flare` 三种帧） |
| GET | `/api/flare/recent` | 最近推送过的事件（最多 10 条） |

页面日常只用到探活、`sweep/latest`、`sweep/settings`、`sweep/run`、`flare/stream`、`watch-terms`、`key-expand`；`beacons`、`beacon-match`、`beacon-audit` 用于单独调试或脚本调用。

---

## 八、目录结构

```text
trend-compass/
├── start.bat                       # Windows 一键：装依赖 → 构建 → 生成口令 → 起服务 → 拉 cpolar
├── scripts/
│   └── ensure-token.mjs            # 幂等生成 ADMIN_TOKEN 并写入 api/.env
├── api/                            # 后端：TypeScript + Express 5
│   ├── src/
│   │   ├── main.ts                 # 路由挂载、CORS、口令守卫、静态托管、巡检启动
│   │   └── modules/
│   │       ├── probe/              # 探活
│   │       ├── beacon/             # 信息源注册表与抓取（sources/hackernews.ts、sources/stzb.ts）
│   │       ├── watchterm/          # 关键词 / 别名存储与路由
│   │       ├── beaconmatch/        # 关键词匹配纯函数与路由
│   │       ├── beaconaudit/        # AI 审核 prompt / client / 路由
│   │       ├── keyexpand/          # 关键词扩展 prompt / client / 路由
│   │       ├── freshness/          # 新鲜度纯函数
│   │       ├── sweep/              # 巡检编排、快照存储、相关度阈值、路由
│   │       ├── flare/              # SSE 广播中心与事件差分
│   │       ├── auth/               # 写接口口令守卫
│   │       └── static/             # SPA 兜底判定
│   ├── data/                       # 运行时数据（watch-terms.json、sweep-history.json），已 gitignore
│   ├── tests/                      # 37 个测试文件 / 145 条
│   └── .env.example                # 环境变量模板
├── web/                            # 前端：React 19 + Vite 8
│   ├── src/
│   │   ├── App.tsx                 # 页面主组件：请求、状态、各面板
│   │   ├── BeaconCard.tsx          # 热点卡片（徽章 / 理由折叠）
│   │   ├── AliasConflictBar.tsx    # 别名冲突确认条
│   │   ├── SweepFilteredHint.tsx   # 相关度滤除提示（props 驱动，可 SSR 测）
│   │   ├── api-config.ts           # 5 个接口地址（相对路径，同源）
│   │   ├── api-token.ts            # 口令存取 + 带 header 的 fetch 与 401 重试
│   │   ├── beacon-filter.ts        # join / 筛选 / 排序 / URL 同步纯函数
│   │   ├── beacon-expand.ts        # 理由展开状态机
│   │   ├── relative-time.ts        # 相对时间与绝对时间格式化
│   │   ├── key-expand.ts           # AI 变体合并进输入框
│   │   ├── watchterm-save.ts       # 409 冲突决策与别名合并
│   │   ├── main.tsx / index.css    # 入口与全部样式
│   │   └── vite-env.d.ts
│   └── tests/                      # 25 个测试文件 / 120 条（其中 2 条会请求 3001）
├── skills/trend-compass/           # 零依赖命令行 Skill
│   ├── SKILL.md                    # 技能说明、调用方式、输出约定
│   ├── scripts/
│   │   ├── collect.mjs             # 双路径采集，stdout 只输出一行 JSON
│   │   ├── format.mjs              # JSON → Markdown 简报
│   │   └── stzb.mjs                # 公告源离线实现（gb2312 解码 + 正则解析）
│   ├── references/                 # 接口契约 / 判定口径 / 报告规范
│   └── tests/                      # 6 个测试文件 / 40 条
└── specs/                          # 需求规格、实施方案、Step1~23 任务说明与验收说明、学习笔记、设计规范
```

不入库：`node_modules/`、`dist/`、`*.tsbuildinfo`、`api/data/*.json`、`.env*`（保留 `.env.example`）、`specs/*.png`（本地验收截图）、`.idea/`、`.vscode/`、`.trae/`。

---

## 九、运行时数据与重启行为

| 数据 | 位置 | 重启后 |
| --- | --- | --- |
| 关键词与别名 | `api/data/watch-terms.json` | 保留 |
| 巡检历史（仅 `file` / `both` 模式） | `api/data/sweep-history.json` | 保留，最多 50 份 |
| 最近一份快照（`memory` / `both`） | 进程内存 | 丢失，启动时立即补跑一轮 |
| 存储模式选择 | 进程内存 | 回到 `memory` |
| 急报历史（最近 10 条） | 进程内存 | 丢失 |
| 访问口令 | `api/.env` 的 `ADMIN_TOKEN` | 保留（`start.bat` 不会覆盖已有值） |

---

## 十、测试

三端共 **305 条**，均已在当前仓库跑通：

```bash
# 后端：145 条，全离线（注入假 fetch / 假源 / 临时目录）
cd api
npm test

# 前端：120 条，需先让 api 在 3001 运行
cd web
npm test

# Skill：40 条，全离线
cd skills/trend-compass
node --test tests/*.test.mjs
```

- `api`、`skills` 的测试完全不联网、不写真实数据文件。
- `web` 的 [`probe-contract.test.ts`](web/tests/probe-contract.test.ts) 有 2 条会真实请求 `http://localhost:3001`（探针契约与 CORS 契约），**跑之前务必先起后端**，否则会出现假红。
- 构建检查：分别在 `api/`、`web/` 目录下执行 `npm run build`。

---

## 十一、`specs/` 里有什么

| 文件 | 内容 |
| --- | --- |
| [`需求规格.md`](specs/需求规格.md) | 目标用户、核心价值、功能点、与参考教程的差异 |
| [`实施方案-最小可运行骨架.md`](specs/实施方案-最小可运行骨架.md) | 契约口径、技术栈、分步计划、验收清单 |
| [`开发路线说明.md`](specs/开发路线说明.md) | 双 AI 分工、TDD 尺度、Step 0~23 的完成状态与每步踩坑记录 |
| [`任务说明-StepN-*.md`](specs/) | 每一步交给实现方的任务说明：目标、硬性约束、验收四要素 |
| [`StepN-说明.md`](specs/) | 每一步实际做了什么、验收结果、偏差与遗留问题 |
| [`学习笔记-第N节-*.md`](specs/) | 信息源、筛选排序、展示、AI 准确度、Skills 等方法论笔记 |
| [`设计规范-前端美化-三国水墨.md`](specs/设计规范-前端美化-三国水墨.md) | 前端视觉规范（配色、字体、卡片结构） |

想快速了解演进过程，先读 `开发路线说明.md` 第 7 节的进度表。

---

## 十二、已知边界

这些是当前实现的实际限制，不是待修 bug：

- **信息源只有两个**（HackerNews 最新 10 条 + 率土公告最多 10 条）。要加源需实现 `BeaconSource` 并注册进 `beaconSources`。
- **没有搜索接口**：两个源都是「取列表 + 本地关键词匹配」，所以「关键词扩展」产出的是别名候选，而不是搜索词。
- **公告解析依赖正则**：官网改版会静默解析出 0 条，没有结构校验告警。
- **每轮最多审核 5 条**，且逐条串行；命中很多时只能覆盖前 5 条新鲜命中。
- **AI 质量依赖模型**：不配 key、网络失败或模型返回非 JSON 时会降级；降级结果不要当作判定结论。
- **快照默认只在内存**：`memory` 模式下重启即丢；巡检历史文件最多保留 50 份。
- **定时器跑在 api 进程内**：进程退出巡检即停，不支持多实例共享状态。
- **单一共享口令，无用户体系**：口令泄露等于所有写接口可被调用。
- **CORS 只放行 `http://localhost:5173`**：同源部署不依赖，但不要随手删（有测试锁定）。
- **别名合并只在前端完成**：`PATCH /api/watch-terms/:id` 本身是整体替换，两个客户端并发修改会互相覆盖（单用户本地工具可接受）。
- **验收截图不入库**：`specs/*.png` 被 `.gitignore` 忽略，仅存在于本地。

---

## 许可证

仓库暂未包含 LICENSE 文件。如需使用、修改或分发，请先联系仓库所有者。
