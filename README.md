# 热点罗盘 · trend-compass

把分散在多个信息源的热点抓到一个页面里，按关键词（含别名）筛出相关条目，用 AI 判断「真假 + 重要程度 + 相关度」，新命中实时推到页面；也可以直接和 Agent 对话查热点、出简报、加信息源。

## 仓库结构

| 目录 | 是什么 | 技术栈 |
| --- | --- | --- |
| [`api/`](api/) | 后端：抓取、匹配、AI 审核、巡检、SSE、Agent、同源托管前端 | TypeScript + Express 5（运行时仅 express + dotenv） |
| [`web/`](web/) | 前端：工作台外壳 + 5 视图（对话 / 烽火急报 / 热点列表 / 关键词 / 信息源） | React 19 + Vite 8，纯 CSS 分层，无 UI 库 |
| [`skills/trend-compass/`](skills/trend-compass/) | 零依赖命令行 Skill：查热点、出中文简报，后端不在也能自抓降级 | 原生 ESM `.mjs`，Node 18+ |
| [`docs/`](docs/) | 活文档：需求、方案、路线、设计规范、架构细节、ADR | Markdown |
| [`specs/`](specs/README.md) | 任务交接：每步任务说明 + 历史验收档案（archive/） | Markdown |
| [`scripts/`](scripts/) | 零依赖脚本：`check.mjs` 一键闸门、`ensure-token.mjs` 口令生成 | Node |

## 快速开始

环境：Node 22+（`start.bat` 按 Node 24 编写；只跑 skills 时 18+）、npm。AI 服务任意 OpenAI 兼容接口，**不配 key 也能启动**（审核降级）。

先配 `api/.env`：`copy api\.env.example api\.env`（Linux/macOS 用 cp），填 `SILICONFLOW_API_KEY`（可留空）与 `ADMIN_TOKEN`（本机可留空，公网必填）。

**方式一 · Windows 一键**：双击 [`start.bat`](start.bat) —— 自动装依赖、构建两端、幂等生成口令并打印、单端口 3001 起服务、有 cpolar 就拉隧道。打开 `http://localhost:3001`，点右上角「访问口令」粘贴打印的口令。

**方式二 · 开发热更新**：
```bash
cd api && npm install && npm run dev    # 终端 1：http://localhost:3001
cd web && npm install && npm run dev    # 终端 2：http://localhost:5173（/api 代理到 3001）
```

**方式三 · 生产单端口**：`web` 下 `npm run build`，`api` 下 `npm run build && npm start`，访问 3001（前端与接口同源，穿透只映射一个端口）。

打开页面后：点「立即巡检」生成第一份快照（定时器默认 30 分钟一轮）→ 添加要盯的关键词与别名 → 筛选排序看卡片 → 新命中自动出现在「烽火急报」。

## 测试与检查

一键闸门（推荐，零依赖脚本）：

```bash
node scripts/check.mjs
```

串跑 api/web 类型检查（`tsc --noEmit`）+ 三端测试，末尾汇总。**web 有 2 条契约测试需要后端 3001 在跑**，未起时脚本会提示假红。

实测基线（2026-12-25，后端未起）：api **202/202**、skill **40/40**、web **150/152**（2 条假红）；数字随开发漂移，以脚本输出为准。手动跑：`api`/`web` 下 `npm test`，`skills/trend-compass` 下 `node --test tests/*.test.mjs`。三端均用内置 `node:test`，api/skill 全离线。

## 文档索引

- [架构与运行时](docs/架构与运行时.md) —— 数据流、模块、API 表、环境变量、重启行为、已知边界
- [需求规格](docs/需求规格.md) · [实施方案](docs/实施方案-最小可运行骨架.md) · [开发路线说明](docs/开发路线说明.md)（双 AI 分工 + Step 0–34 进度锚点）
- [设计规范-三国水墨](docs/设计规范-前端美化-三国水墨.md) · [解耦与演进分析](docs/项目需求分析-解耦与演进.md)
- [架构决策记录 ADR](docs/adr/) —— JSON 持久化 / 零依赖 / 同源部署口令 / 文档布局
- [specs/ 索引](specs/README.md) —— Step 1–36 任务说明 + 历史档案新旧路径对照表

## 许可证

仓库暂未包含 LICENSE 文件。如需使用、修改或分发，请先联系仓库所有者。