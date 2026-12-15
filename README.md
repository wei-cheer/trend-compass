<div align="center">

# 热点罗盘 · trend-compass

**面向《率土之滨》自媒体创作者的多源热点聚合与真假甄别工具**

把分散在各个信息源的热点抓到一个页面里，用 AI 判断「这条是不是真的、跟我做的内容有没有关系」，再用站内急报把新热点推到眼前。

[![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Tests](https://img.shields.io/badge/tests-305%20passed-brightgreen)](specs/)
[![Express 5](https://img.shields.io/badge/Express-5.3-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](#贡献)

<img src="specs/step18-card-default.png" alt="热点罗盘界面预览" width="560" />

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#特性">特性</a> ·
  <a href="#架构">架构</a> ·
  <a href="#文档">文档</a>
</p>

</div>

---

## 目录

- [关于本项目](#关于本项目)
- [特性](#特性)
- [快速开始](#快速开始)
- [使用指南](#使用指南)
- [配置](#配置)
- [架构](#架构)
- [API 参考](#api-参考)
- [测试](#测试)
- [部署](#部署)
- [已知限制与路线图](#已知限制与路线图)
- [贡献](#贡献)
- [文档](#文档)
- [许可证](#许可证)

---

## 关于本项目

### 它解决什么问题

做率土之滨这类内容，最耗时的不是写稿，而是**每天翻十几个地方找素材**：官网公告、玩家社区、HackerNews 上的行业动态……翻完还要判断哪些是谣言、哪些跟自己做的方向相关。

这个项目把这件事变成一条流水线：

1. **抓** —— 按你配置的关键词，从多个信息源定时抓取
2. **筛** —— 新鲜度过滤（默认只要 7 天内的）+ 关键词别名扩展（「率土」也能命中「率土之滨」）
3. **判** —— AI 审核这条热点是真是假、相关度多高（0~100 分）
4. **推** —— 相关度达标的新热点，通过 SSE 实时推到页面顶部
5. **看** —— 卡片式信息流，可筛选、可排序、可展开看 AI 的判定理由

### 设计原则

- **零运行时依赖**：除 `express` 和 `dotenv` 外不引入任何第三方运行时库，测试用 Node 内置 `node:test`
- **纯函数优先**：容易出错的决策逻辑（筛选、匹配、阈值、时间解析）都抽成纯函数，可脱离浏览器和服务单测
- **红绿开发**：每一步先写会红的测试，再写实现；每个 Step 的验收过程都留在 `specs/` 里可回溯
- **单端口部署**：前端和 API 由同一个 Express 进程提供，手机和本机访问同一地址

> 项目名、目录结构与接口命名均为独立设计，不沿用任何参考项目。当前版本为 `0.1.0`，已完成 Step 0~23。

---

## 特性

| 特性 | 说明 | 代码位置 |
|---|---|---|
| 🔍 多源抓取 | 单个源失败不影响其他源（`Promise.allSettled`），按热度分排序合并 | `api/src/modules/beacon/` |
| 📰 双信息源 | ① HackerNews 热榜 ② 率土之滨官网公告（gb2312 解码） | `api/src/modules/beacon/sources/` |
| 🏷️ 关键词管理 | 增删改、启停、别名（一个关键词挂多个同义写法） | `api/src/modules/watchterm/` |
| 🎯 智能匹配 | 别名双向子串匹配，命中即标记到卡片上 | `api/src/modules/beaconmatch/` |
| 🤖 AI 真假审核 | 调用 OpenAI 兼容接口，输出 `isReal` / `reason` / `relevance`，多维度判定 | `api/src/modules/beaconaudit/` |
| ⚖️ 相关度阈值 | 低于阈值（默认 50）的命中不再进快照，可调可关（0 = 不过滤） | `api/src/modules/sweep/relevance.ts` |
| ⏳ 新鲜度过滤 | 默认只保留 7 天内的内容，避免抓到陈年旧闻 | `api/src/modules/freshness/` |
| ✨ 关键词扩展 | AI 帮你把一个词扩展成一组相关词，一键加进监控 | `api/src/modules/keyexpand/` |
| ⏱️ 定时巡检 | 默认 30 分钟一轮，存储模式热切换（内存 / 落盘 / 两者） | `api/src/modules/sweep/runner.ts` |
| ⚡ 站内急报 | SSE 长连接，巡检出新热点立刻推送到页面 | `api/src/modules/flare/` |
| 🎨 前端页面 | 三国水墨风、卡片信息流、筛选排序、展开详情、别名冲突提示 | `web/src/` |
| 🔐 访问口令 | 所有写接口需带口令，读接口和 SSE 公开 | `api/src/modules/auth/` |
| 🧩 Agent Skill | 可装到 Cursor / Claude Code 的技能包，让别的 AI 帮你出简报 | `skills/trend-compass/` |

---

## 快速开始

### 环境要求

| 项 | 要求 |
|---|---|
| Node.js | **22 LTS 或更高**（推荐 24 LTS）。Vite 8 / TypeScript 7 对 Node 版本有下限要求，太老的版本起不来 |
| 包管理器 | npm（仓库用 `package-lock.json` 锁定） |
| AI 服务 | 任意 OpenAI 兼容接口，默认硅基流动；**不配也能跑**，AI 审核会降级为 `degraded: true` |

> 只跑 `skills/` 的话 Node 18+ 即可，那个包不依赖任何 npm 包。

### 方式一：一键部署（Windows）

项目根目录的 `start.bat` 双击即可，按顺序做四件事：

1. 检查 Node，缺依赖时自动 `npm install`
2. build web 与 api
3. 首次生成 48 位随机访问口令写进 `api/.env`，窗口里显示一次
4. 起单端口服务（3001）；若 `cpolar` 命令在 PATH 里就自动 `cpolar http 3001`，否则提示手动打开 cpolar 客户端映射 3001

然后自动打开 `http://localhost:3001`。**关掉那个服务窗口就是停止。**

### 方式二：本地开发（热更新）

```bash
# 终端 1 —— 后端
cd api
npm install
cp .env.example .env          # Windows: copy .env.example .env
# 编辑 .env，把 SILICONFLOW_API_KEY 换成你自己的
npm run dev                   # http://localhost:3001

# 终端 2 —— 前端
cd web
npm install
npm run dev                   # http://localhost:5173，已配 /api 代理
```

前端启动先打 `/api/probe/status` 探活，通了才拉快照。后端没起会显示「后端离线」。

---

## 使用指南

### 日常流程

1. 打开页面，确认顶部状态灯是 `online`
2. 在底部「关键词 / 别名预设」里加你要盯的词和别名
3. 点「立即巡检」跑一轮，或等定时器自动跑（默认 30 分钟）
4. 在「热点 · 热料列表」按来源、命中词、相关度筛选排序
5. 展开卡片看 AI 的判定理由（`AI 判定: 真/假`、`相关度: 85`）
6. 有新热点时会通过 SSE 推到页面顶部，不用手动刷新

### 关键词与别名

别名是同一条热点可能出现的不同写法。例如主关键词填「率土之滨」，别名填「率土」「率土手游」，任一写法命中都会标记到这张卡片上。保存时会检测别名冲突并提示。

### Agent Skill

`skills/trend-compass/` 是标准 Agent Skills 技能包，复制到 Cursor / Claude Code 等支持 Skills 的工具目录即可使用，**不需要安装依赖**。

- **双路径**：先探测本地后端 `http://localhost:3001/api/probe/status`（2 秒超时）。在线 → 读 `/api/sweep/latest` 的巡检快照，带真实 AI 判定；不在线 → 降级为直连信息源自抓（HackerNews + 率土之滨公告），两条路径输出**同一套字段**。
- **自然语言调用**：「用 trend-compass 看看今天有什么热点，挑 5 条生成简报」「查一下率土之滨最近有没有更新」。
- **手动验证**：

```bash
node skills/trend-compass/scripts/collect.mjs --keyword "AI" --limit 5 \
  | node skills/trend-compass/scripts/format.mjs
```

---

## 配置

所有配置写在 `api/.env`（已被 gitignore），模板见 [`api/.env.example`](api/.env.example)。

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | `3001` | 后端端口 |
| `SILICONFLOW_API_KEY` | 无 | AI 服务 key，必填才有真实审核 |
| `AI_BASE_URL` | `https://api.siliconflow.cn/v1` | OpenAI 兼容接口地址 |
| `AI_MODEL` | `Qwen/Qwen2.5-7B-Instruct` | 默认模型，前端选择会覆盖 |
| `SWEEP_INTERVAL_MS` | `1800000` | 巡检间隔（毫秒），默认 30 分钟 |
| `SWEEP_FRESH_DAYS` | `7` | 只要多少天内的内容 |
| `SWEEP_MIN_RELEVANCE` | `50` | 相关度阈值，0 = 不过滤；**调完需重启** |
| `ADMIN_TOKEN` | 无 | 写接口访问口令；留空则不校验（仅本机开发用） |

> 部署到公网务必设置 `ADMIN_TOKEN`。`start.bat` 会自动生成并持久化，不要手动清空。

---

## 架构

### 技术栈

| 层 | 技术 | 说明 |
|---|---|---|
| 后端 | Express 5 + TypeScript 7 | 运行时只有 `express` + `dotenv` 两个依赖 |
| 前端 | Vite 8 + React 19 | 三国水墨风，纯 CSS 无 UI 库 |
| 测试 | `node:test` + `renderToString` | 零测试框架，SSR 结构断言 |
| 实时推送 | Server-Sent Events | 原生 `EventSource`，无 WebSocket 依赖 |
| Skill | 原生 `.mjs` | `fetch` + `node:util`，零 npm 依赖 |

### 数据流

```mermaid
flowchart LR
  A[信息源<br/>HackerNews / 率土官网] --> B[定时巡检 Sweep]
  B --> C[新鲜度 + 关键词匹配]
  C --> D[AI 真假审核<br/>relevance 0-100]
  D --> E{相关度阈值<br/>默认 50}
  E -->|达标| F[(快照 JSON)]
  E -->|未达标| G[过滤计数]
  F --> H[SSE 推送]
  H --> I[前端卡片信息流]
```

### 目录结构

```text
trend-compass/
├── README.md
├── start.bat                       # 一键部署：build + 生成口令 + 起服务 + 拉 cpolar
├── scripts/
│   └── ensure-token.mjs            # 首次生成访问口令并写入 api/.env（幂等）
├── api/                            # Express 5 + TypeScript 后端
│   ├── src/
│   │   ├── main.ts                 # 入口：路由、CORS、静态托管、口令守卫、巡检
│   │   └── modules/                # 每个模块自带 router / store / 纯函数层
│   │       ├── probe/              # 探针：前端启动先问一句「后端活着吗」
│   │       ├── beacon/             # 抓取与信息源注册表
│   │       ├── watchterm/          # 关键词与别名的增删改查
│   │       ├── beaconmatch/        # 关键词匹配
│   │       ├── beaconaudit/        # AI 真假审核（prompt + client）
│   │       ├── keyexpand/          # 关键词扩展
│   │       ├── freshness/          # 新鲜度纯函数
│   │       ├── sweep/              # 巡检编排、快照存储、相关度阈值
│   │       ├── flare/              # SSE 广播中心
│   │       ├── auth/               # 写接口访问口令守卫
│   │       └── static/             # SPA 兜底判定纯函数
│   ├── tests/                      # node:test，离线断言
│   └── .env.example                # 环境变量模板（不含真实 key）
├── web/                            # Vite 8 + React 19 前端
│   ├── src/
│   │   ├── App.tsx                 # 页面主组件：所有请求与状态都在这里
│   │   ├── BeaconCard.tsx          # 热点卡片（可展开）
│   │   ├── AliasConflictBar.tsx    # 别名冲突提示条
│   │   ├── SweepFilteredHint.tsx   # 「已过滤 N 条」提示（props 驱动，可单测）
│   │   ├── api-config.ts           # 5 个 API 地址（相对路径，同源）
│   │   ├── api-token.ts            # 口令存储 + apiFetch（带 header、401 重试）
│   │   ├── beacon-filter.ts        # 筛选排序纯函数
│   │   ├── beacon-expand.ts        # 展开/收起状态机
│   │   ├── key-expand.ts           # 关键词扩展结果合并
│   │   ├── watchterm-save.ts       # 保存关键词时的别名合并决策
│   │   └── index.css               # 三国水墨皮肤
│   └── tests/                      # SSR 结构回归锁
├── skills/
│   └── trend-compass/              # 标准 Agent Skill 包
│       ├── SKILL.md                # 技能说明与调用方式
│       ├── scripts/                # collect.mjs / format.mjs / stzb.mjs，纯 .mjs 零依赖
│       ├── references/             # 接口契约、报告规范、相关度分档指南
│       └── tests/                  # node --test，独立于 api/web
└── specs/                          # 需求、方案、23 份 Step 说明与任务说明、学习笔记
```

不入库：`node_modules/`、`dist/`、`.env`、`api/data/*.json`、`*.tsbuildinfo`（见 [`.gitignore`](.gitignore)）。

---

## API 参考

8 组路由，全部挂在 `/api` 下。**GET 类读接口公开，POST / PATCH / DELETE 写接口需要 `x-admin-token` 请求头。**

| 方法 | 路径 | 用途 | 需口令 |
|---|---|---|---|
| GET | `/api/probe/status` | 探活，返回服务状态与模型 | 否 |
| GET | `/api/beacons` | 拉当前信息源的热点列表 | 否 |
| GET | `/api/watch-terms` | 关键词列表 | 否 |
| POST | `/api/watch-terms` | 新增关键词（含别名） | 是 |
| PATCH | `/api/watch-terms/:id` | 改关键词或别名 | 是 |
| PATCH | `/api/watch-terms/:id/toggle` | 启停 | 是 |
| DELETE | `/api/watch-terms/:id` | 删除 | 是 |
| POST | `/api/beacon-match` | 按关键词匹配一批热点 | 是 |
| POST | `/api/beacon-audit` | AI 审核（单条或批量） | 是 |
| POST | `/api/key-expand` | 关键词扩展 | 是 |
| GET | `/api/sweep/latest` | 最近一次巡检快照 + 历史 | 否 |
| GET | `/api/sweep/settings` | 当前存储模式与间隔 | 否 |
| POST | `/api/sweep/settings` | 切换存储模式（memory / file / both） | 是 |
| POST | `/api/sweep/run` | 手动触发一轮巡检 | 是 |
| GET | `/api/flare/stream` | SSE 长连接，接收新热点 | 否 |
| GET | `/api/flare/recent` | 最近推送过的事件 | 否 |

口令通过请求头传递：`x-admin-token: <你的口令>`。前端在点「访问口令」后会自动存到 `localStorage` 并给所有写请求加上。

---

## 测试

三端独立，共 **305 条**，全部通过：

```bash
cd api && npm test                          # 145 条，不需要起服务
cd web && npm test                          # 120 条，需要先起 api 在 3001
node --test skills/trend-compass/tests/     # 40 条，独立
```

> ⚠️ **web 测试有一条会真的请求 3001**，务必先起后端再跑，否则会出现一批假红（这个坑踩过三次）。

构建：

```bash
cd api && npm run build     # 输出 api/dist/
cd web && npm run build     # 输出 web/dist/
```

---

## 部署

Step 23 起支持**单端口部署**：Express 同时提供 API 和前端页面，cpolar 只需映射 3001 一条隧道。

1. 把整个项目文件夹拖到云电脑（含 `node_modules`、`.env`、`api/data/*.json`）
2. 双击根目录 `start.bat`
3. 窗口第一次会显示一串 48 位访问口令，抄下来
4. 打开 cpolar 客户端，确认映射的是本地 3001 端口，把面板给出的 https 地址发到手机
5. 手机打开页面 → 点「访问口令」→ 粘贴那串口令，之后所有写操作都能用

**口令只生成一次**，存在 `api/.env` 的 `ADMIN_TOKEN=` 里，重启不变；要改就编辑那一行再重启。没有把 `cpolar` 命令加入 PATH 也没关系，脚本会提示手动打开客户端。

验证是否成功：

- `http://localhost:3001/` 能看到「热点罗盘」页面（不用起 vite）
- 写接口不带口令返回 `401`，带口令返回业务结果
- 读接口（GET）和 SSE 不需要口令

> cpolar 免费版每次隧道重启公网域名可能变化，手机收藏夹会失效；需要固定地址请在 cpolar 面板配置保留二级域名。

---

## 已知限制与路线图

这些不是 bug，是当前设计边界，写下来免得以后踩：

| 限制 | 现状 | 可能的改进方向 |
|---|---|---|
| 数据落本地 JSON | `api/data/watch-terms.json` 和巡检历史都在磁盘上，换机器要手工搬 | 接入 SQLite，单文件仍零服务依赖 |
| 巡检绑进程 | 定时器跑在 Node 进程里，进程退出巡检就停；不支持多实例 | 抽成独立 worker，或改用系统计划任务 |
| 信息源只有两个 | HackerNews + 率土之滨官网公告 | 按 `api/src/modules/beacon/sources/` 的接口扩展更多源 |
| 单一共享口令 | 没有用户体系，口令泄露就等于所有人可写 | 加多用户 + 只读/可写角色 |
| cpolar 免费版域名会变 | 公网地址以 cpolar 客户端面板为准 | 配置保留二级域名或换固定域名方案 |
| CORS 写死 5173 | 同源部署后已不再依赖它，但 dev 模式仍靠它放行，且有测试锁着 | 保持现状，别顺手删 |

---

## 贡献

欢迎提 Issue 和 PR。这个项目走的是**红绿 TDD** 流程，贡献前请先了解约定：

1. **先开 Issue** 说明你要解决的问题，避免重复劳动
2. **先写测试**：新增能力先加会红的测试，红因必须是断言失败（`ERR_ASSERTION`），不能是模块找不到或类型错误
3. **再写实现**：让测试变绿，不改既有测试的断言语义（可以改 fixture 输入）
4. **跑全量**：三端测试 + 两端 build 都要过，注意 web 测试要先起 3001
5. **留文档**：在 `specs/` 下补一份说明，记录目标、红绿过程和验收结果

参考 `specs/任务说明-Step23-同源部署与访问口令.md` 看任务说明写到什么粒度。

---

## 文档

| 文件 | 内容 |
|---|---|
| [specs/需求规格.md](specs/需求规格.md) | 目标用户、核心价值、功能点 |
| [specs/实施方案-最小可运行骨架.md](specs/实施方案-最小可运行骨架.md) | 契约口径、技术栈、分步计划、验收清单 |
| [specs/开发路线说明.md](specs/开发路线说明.md) | 23 个 Step 的路线与锚点，想快速了解演进过程看这个 |
| [specs/StepN-说明.md](specs/) | 每一步实际做了什么、怎么验收、有哪些偏差 |
| [specs/学习笔记-第N节-*.md](specs/) | 跟学过程中的方法论笔记（提示词、信息源、筛选、展示、AI 准确度、Skills） |

---

## 许可证

本项目暂未指定开源许可证。如需使用、修改或分发，请先联系仓库所有者。

---

<div align="center">

**热点罗盘** · 用 AI 把热点筛到眼前

[⬆ 回到顶部](#热点罗盘--trend-compass)

</div>
