# Step 14 验收说明：关键词别名扩展

> 日期：2026-11-30 · 代码提交：`e662225` · 任务说明：`specs/任务说明-Step14-关键词别名扩展.md`
> 结论：**通过**。Step 13 留下的匹配层缺口已补上——官方公告不用改标题就能被命中。

## 1. 做了什么

给每个关键词加可配置 `aliases: string[]`，匹配器把别名当同义词一起找。用户给"率土之滨"配了 时代版/青春版/爽玩版 三个别名后，10 条 stzb 官方公告全部命中（标题本身不含"率土之滨"四字）。别名由前端表单随时增删，零新增依赖。

## 2. 方案 AI 复跑证据（不是只听代码 AI 说）

| 项 | 命令 | 结果 |
| --- | --- | --- |
| API 测试 | Node 24 `--import tsx --test tests/*.test.ts` | **50/50 全绿**（基线 41 + 新增 9） |
| API 构建 | `npm run build` | `tsc` 退出 0 |
| web 测试 | `npm test`（起 api 3001 后） | **11/11 全绿** |
| web 构建 | `npm run build` | `vite build` 退出 0 |
| 截图 | `specs/验收截图-Step14.jpg` | 打开复核：关键词区有别名输入框、词条显示三个别名、官方公告卡片带"命中：率土之滨"、水墨未破、探针 online |
| 配置收尾 | `cat api/data/watch-terms.json` | 只剩"率土之滨"一条、无 aliases 字段、`isActive: false`，演示别名删干净 |

## 3. 三条核心契约逐段核对（都落地）

1. **命中别名返回原词**：`matcher.ts` 里 `needles = [term.text, ...(term.aliases ?? [])]` 参与匹配，但 `.map((term) => term.text)` 保证 `matchedTerms` 只放原词——命中"时代版"返回的是"率土之滨"。一个词命中多个别名也只记一次原词。**不破坏前端标记 / AI 审核 prompt / SSE 去重键的下游语义**
2. **完全向后兼容**：`store.ts` 读取时 `aliases: Array.isArray(term.aliases) ? term.aliases : []`，不写回、version 保持 1；`add(text, category, aliases = [])` 前两参数不变；`matcher` 用 `term.aliases ?? []`。真调证明：GET 返回老数据带 `"aliases":[]`
3. **POST 校验**：aliases 可选，给了必须是字符串数组（`isStringArray`）否则 400；text 空/category 非法仍 400、重复词仍 409

提交 `e662225` 范围 10 文件：`api/src` 4（types/store/router/matcher）+ `api/tests` 3 + `web/src` 2（App.tsx/index.css）+ `web/tests` 1，没混 specs/.env/data。

## 4. 过程偏差（都成立，已处理）

1. **红阶段不建占位文件**：任务说明 §6 按前几步惯例写了"补占位"，但本次 4 个测试 import 的都是既有模块，无新模块要空壳，红因天然是断言失败。代码 AI 判断正确，方案 AI 放行时采纳，无需改。
2. **词条显示别名改截图验收**：任务说明初版要求 SSR 测"关键词项显示别名文本"，但 SSR 不跑 `useEffect`、词条列表恒为空，测不到；为测给 App 加可注入 prop 是为测试改组件契约。方案 AI 已把任务说明 §4 勘误为"输入框锁 SSR、词条显示靠截图"（同 Step 8 教训）。
3. **截图仍走 CDP**：页面挂 SSE 长连接无头浏览器易卡，代码 AI 用页面挂 SSE 方式出的图，内容有效（方案 AI 已打开复核），接受。
4. **"命中"标记多跑一次巡检**：为让截图出现命中标记额外跑了一次巡检（免费模型、audits=5），接受。
5. **web/src/index.css 加了 15 行别名样式**：任务说明 §4 文件清单漏写，但这是实现别名显示的必需样式，水墨风格未破（截图复核），接受。
6. **首次真调 PowerShell 中文编码乱码**：重发后正常，环境问题不是代码问题。

## 5. 已知边界

- 别名是纯文本子串匹配，不做语义/模糊匹配；英文别名大小写不敏感
- 别名跟着词条存，没有独立的改名/删除接口——改别名走"删词重加"
- 本步没碰 AI 审核 / sweep / flare 的既有逻辑，它们的 matchedTerms 语义不变

## 6. 收尾

- 关键词配置已恢复原状，演示别名已删
- API 服务已停
- 当前仓库 `ahead 1`（`e662225` 代码未推），本步文档（本文 + 任务说明 + 路线更新 + 截图）未提交
