# Step 17 验收说明：热点列表筛选与排序

- 提交：`2ac33ec`（7 个文件，全在 `web/`；`specs/`、`api/`、`.env`、`data/` 未入库）
- 任务说明：`specs/任务说明-Step17-筛选排序.md`
- 教程来源：codefather《NodeJS 全栈 | AI 热点监控平台项目教程》第 5 节「信息流筛选和排序」
- 验收结论：**通过**

## 一、交付内容

| 文件 | 内容 |
| --- | --- |
| `web/src/beacon-filter.ts`（新增 199 行） | 五个纯函数：`buildViews` / `filterViews` / `sortViews` / `parseCriteria` / `buildQuery` + 类型 |
| `web/src/App.tsx`（+173 行） | 工具栏 UI、`buildViews → filterViews → sortViews` 渲染管线、URL 读写、空筛选态 |
| `web/src/index.css`（+80 行） | `.beacon-toolbar` 系列（沿用现有变量，无新增色值） |
| `web/tests/beacon-{filter,sort,url}.test.ts`、`beacon-toolbar.test.tsx` | 31 条新增测试（红阶段先红，绿阶段转绿） |

筛选 4 维（来源 / 关键词 / 时间范围 / 重要性）+ 排序 5 种（默认 / 最新发布 / 热度 / 重要程度 / 相关性）+ URL 同步 + 重置。

## 二、方案 AI 独立复核（不听自述，亲手跑）

| 项目 | 结果 |
| --- | --- |
| `cd web && npm test`（api 3001 在跑） | **42/42 全绿** |
| `cd api && npm test` | **71/71 全绿**（后端零改动，纯回归） |
| `npm run build --prefix web` | 退出 0 |
| `npm run build --prefix api` | 退出 0 |
| `git show --stat 2ac33ec` | 7 文件全在 `web/`，无越界 |
| CSS 变量核查 | 15 个引用变量（`--gold`/`--ink-surface`/`--cinnabar`/`--space-*`/`--radius-*`/`--fs-caption`/`--fw-bold` 等）在 `index.css` 全部存在，无拼错导致的静默失效 |

代码逐段核对结论：

- `buildViews`：`VALID_IMPORTANCE.has()` + `typeof/Number.isFinite/Number.isInteger/0..100` 四重判断，**缺席不加键**，与 Step 16 服务端口径一致；
- `filterViews`：四维 AND；`range !== 'all'` 时 `Date.parse` 为 `NaN` **一律排除**（与 `is-fresh` 的"保守放行"相反，符合任务说明）；
- `sortViews`：所有分支先 `[...views]`，`default` 也返回新数组；`publishedAt` NaN 视为 `-Infinity` 排最后；`score`/`importance`/`relevance` 并列统一回退 `publishedAt` 降序；`importance` 缺席权重 0、`relevance` 缺席 -1；
- `App.tsx`：`typeof window !== 'undefined'` 守卫 URL 初始化；`replaceState` 写回（非 pushState）；工具栏**常驻渲染**（`beacons === null` 时也在），因此 SSR 结构断言可锁；「当前筛选无匹配」与「暂无快照」两个提示互斥，逻辑为 `beacons.length > 0 && sortedViews.length === 0`。

## 三、浏览器实测（方案 AI 用 CDP 独立执行，非 Trae 自述）

Trae 报"起不稳 dev server"未做实测。方案 AI 自行起 api 3001 + vite 5173，用 CDP 直连 headless Chrome 158 做脚本化断言（视口 1200×1400，全页截图）。

**20 项断言，18 项一次通过，2 项为断言写错（已复核为代码行为正确）**：

| 验证项 | 实测 | 判定 |
| --- | --- | --- |
| 默认态工具栏渲染 / 卡片 20 条 / 高亮「默认」/ URL 无参 | cards=20, active=默认, url="" | 通过 |
| 点「热度」→ 排序降序 + URL `?sort=score` | scores 前 6 = 3,3,3,2,2,2 | 通过 |
| 点「最新发布」→ 时间降序 + URL `?sort=publishedAt` | 时间戳单调递减 | 通过 |
| 来源筛选 `hackernews` | cards=10（快照确为 10 HN + 10 stzb） | 通过（原断言误写 20） |
| 时间范围 24h | cards=10（仅 HackerNews，stzb 最旧 27 天） | 通过（原断言误写 20） |
| 重要性 `urgent`（无 AI 数据） | cards=0，提示「当前筛选无匹配」，未误报「暂无快照」 | 通过 |
| 关键词「率土」编码 | `term=%E7%8E%87%E5%9C%9F` | 通过 |
| 重置 | 回 20 条、URL 清空、排序回「默认」 | 通过 |
| 刷新还原 | `?range=7d&sort=publishedAt&source=hackernews` → 控件与按钮均还原 | 通过 |
| 时间分级收窄 | 24h=10、7d=13（含 12-02 三条 stzb）、30d=20 | 通过 |

截图（**不入库**，仅本地证据）：

- `specs/step17-toolbar-default.png` — 默认态：工具栏 + 全量 20 条
- `specs/step17-filter-range.png` — 筛选态：近 24 小时 + 最新发布，列表收窄到 10 条 HackerNews
- `specs/step17-filter-empty.png` — 空态：重要性「紧急」+ 无 AI 数据 → 「当前筛选无匹配」

三张图人工复核：控件无重叠、文字无溢出、水墨配色沿用一致，空态与列表态切换正确。

## 四、已知边界（不影响本步验收）

1. **`importance` / `relevance` 当前全为空**：本机代理不可用，巡检未产出 AI 审核结果。因此：
   - 重要性筛选选任何一档都会得到空列表（已实测，属预期）；
   - 「重要程度」「相关性」两个排序当前全部并列，实际按 `publishedAt` 回退排序，**无法用真实数据看出差异**。
   这两条路径的正确性由 31 条单测覆盖（含缺席兜底、并列回退）。建议代理恢复后跑一次真巡检，肉眼确认这两列排序，作为信心验证，不阻塞。
2. 关键词筛选依赖 `matches[].matchedTerms`，当前快照无命中项，故只能验证"排除"方向；"命中保留"方向由单测覆盖。

## 五、偏差清单

| 任务说明要求 | 实际 | 结论 |
| --- | --- | --- |
| 浏览器实测五条逐条记录 | Trae 未做；方案 AI 用 CDP 补做，扩到 20 项断言 | 已补足，超出要求 |
| 截图两张落 `specs/` | 方案 AI 落三张（含空态） | 已补足 |
| 只改 `web/src` + `web/tests` | 7 文件全在 `web/` | 一致 |
| 测试 fail 区间 12~20 | 实际 24 条红（已验收，逐条对应独立规则） | 已放行，非偏差 |
