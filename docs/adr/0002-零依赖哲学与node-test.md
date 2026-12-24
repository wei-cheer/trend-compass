# ADR 0002：零多余依赖，测试用 node:test

- **状态**：已接受（决策随 Step 2 拍板，2026-11-24；本文 2026-12-25 补记）
- **决策背景**：项目定位是可长期维护的个人工具，依赖面越小升级与审计成本越低；教程规范第 13 条也禁止随意加依赖。

## 决策内容

1. api 运行时依赖只有 `express` + `dotenv`；web 只有 `react` + `react-dom`，无 UI 组件库、无状态库（Zustand/React Query 等）、纯 CSS。
2. skills/trend-compass 是零 npm 依赖的原生 ESM `.mjs`，Node 18+ 即可运行。
3. 三端测试统一用 Node 内置 `node:test`（web/api 配已有 `tsx` 跑 TS），不引入 jest/vitest/jsdom/@testing-library。
4. 纯函数优先：可测逻辑抽成独立纯函数文件（beacon-filter / relevance / is-fresh 等），SSR `renderToString` 锁结构契约；SSR 测不到的交互靠真机验证清单兜底。
5. 统一闸门入口 `node scripts/check.mjs`（零依赖脚本）：两端 tsc --noEmit + 三端测试一键串跑。

## 后果

- 正面：安装快、供应链面小、测试无框架锁定；394 条测试（2026-12-25 实测 api 202 / web 152 / skill 40）全离线可复跑。
- 负面：无 jsdom 意味着组件交互逻辑测试盲区，重构必须配逐行 diff review + 真机验证（见 Step 26 任务说明 §2 的方法论）。
- 边界：加任何新依赖须先过用户确认，不得以"方便"为由顺手引入。