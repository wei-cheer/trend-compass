# trend-compass（热点罗盘）

面向自媒体创作者的**多源热点聚合平台**。

## 项目定位

把多个信息来源的热点聚合到一处，供内容创作者筛选、追踪并产出视频与图文内容。项目名、目录结构与接口命名均为独立设计，不沿用参考项目。

## 当前进度

Step 0~12 已按方案文档落地：后端骨架与探针、前端骨架与水墨皮肤、关键词管理、热点抓取与匹配、AI 审核、定时巡检（memory/file/both 热切换）、SSE 站内急报，以及本仓库的 Agent Skill。各 Step 的详细状态、验收与偏差以方案文档第 4 节「分步计划」和第 9 节「执行记录」为准，本文件不再重复。

## 目录结构

仓库里实际存在的文件：

```text
trend-compass/
├── README.md
├── .gitignore
├── api/                          # Express 5 + TypeScript 后端
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   ├── .env.example              # 端口与 AI 模型占位（不含真实 key）
│   ├── src/                      # probe / beacons / watch-terms / sweep / flare 等模块
│   └── tests/                    # node:test，离线跑
├── web/                          # Vite + React 前端
│   ├── src/                      # App.tsx + index.css（三国水墨）
│   └── tests/                    # SSR 结构回归锁
├── skills/
│   └── trend-compass/            # 可装到别的 AI 的技能包（见下节）
│       ├── SKILL.md
│       ├── scripts/              # collect.mjs / format.mjs（纯 .mjs，零依赖）
│       ├── references/           # 接口契约、报告规范
│       └── tests/                # node --test，独立于 api/web
└── specs/                        # 需求、方案与各 Step 说明
```

`node_modules/`、`dist/`、`.env`、`api/data/*.json`、`*.tsbuildinfo` 不入库（见 `.gitignore`）。

## Agent Skill 用法

`skills/trend-compass/` 是一个标准 Agent Skills 技能包，可直接复制到 Cursor / Claude Code 等支持 Skills 的工具里使用，**不需要安装任何依赖**（Node 18+ 即可）。

- 技能会先用 2 秒探测本地后端 `http://localhost:3001/api/probe/status`：在线则读 `/api/sweep/latest` 的巡检快照，带真实 AI 判定；不在线则静默降级为直连 HackerNews 自抓，两条路径输出**同一套字段**。
- 自然语言调用示例：「用 trend-compass 看看今天 HackerNews 有什么热点，挑 5 条生成简报」「查一下率土之滨最近有没有更新」。
- 手动验证：`node skills/trend-compass/scripts/collect.mjs --keyword "AI" --limit 5 | node skills/trend-compass/scripts/format.mjs`

## 文档

- [specs/需求规格.md](specs/需求规格.md)：目标用户、核心价值、功能点
- [specs/实施方案-最小可运行骨架.md](specs/实施方案-最小可运行骨架.md)：契约口径、技术栈与运行时、Step 0~4 分步、验收清单、风险与执行记录（**状态的唯一准绳**）
- [specs/任务说明-Step1-后端骨架.md](specs/任务说明-Step1-后端骨架.md)：Step 1 的原始任务说明
- [specs/Step1-说明.md](specs/Step1-说明.md)：Step 1 实际做了什么、怎么验收、偏差记录
