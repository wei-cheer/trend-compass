# Step 18 验收说明：热点卡片"一眼值不值"展示优化

> 任务说明：`specs/任务说明-Step18-卡片展示优化.md`
> 代码提交：`a6e2b6c`（Trae 交付，7 文件）+ 本步补的 `web/src/index.css`（验收方补做，未提交）
> 验收日期：2026-12-07

## 1. 结论

**验收通过。** 但代码 AI 交付时漏了两块，验收方补做：① 8 个新样式类全部没有 CSS（任务说明 §2.5 明确要求）；② 浏览器实测与截图未做。补齐后 81/81 测试、两端构建、33 项浏览器断言、两张截图全部通过。

## 2. 交付内容

| 文件 | 作者 | 内容 |
|---|---|---|
| `web/src/relative-time.ts` | Trae | `relativeTime(iso, nowMs)` + `formatAbsolute(iso)` |
| `web/src/beacon-expand.ts` | Trae | `toggleExpand` / `nextExpandAll`（不可变 Set） |
| `web/src/BeaconCard.tsx` | Trae | props 驱动的卡片组件（从 App 抽出，才可测） |
| `web/src/App.tsx` | Trae | `nowMs` 单一来源、`expandedIds`、一键按钮、卡片接线、巡检条相对时间 |
| `web/src/index.css` | **验收方补** | 8 个新类 + 修饰类，约 1.4 kB，全用现有变量 |
| `web/tests/*.test.ts(x)` ×3 | Trae | 39 条新用例（relative-time 13 / expand 8 / card 18） |

## 3. 验收证据

### 3.1 测试与构建（验收方亲手复跑）

| 项 | 结果 |
|---|---|
| `cd web && npm test`（api 3001 在跑） | **81/81 全绿**（42 基线 + 39 新增） |
| `cd api && npm test` | **71/71**（后端零改动纯回归） |
| `cd web && npm run build` | 退出 0，CSS 12.88 kB（+1.4 kB） |
| `cd api && npm run build` | 退出 0 |

### 3.2 代码逐段核对

- `relativeTime` / `BeaconCard` 内**没有 `Date.now()`**（`grep` 只命中注释）；
- `toggleExpand` / `nextExpandAll` 一律 `new Set(...)`，测试有 `notStrictEqual` + 入参快照对比；
- 展开状态用 `beaconId` 做 key（`expandedIds.has(view.id)`），非索引；
- `reason.length > REASON_PREVIEW_LEN`（严格大于，40 字恰好不截断）；
- 缺 `importance`/`relevance` 不渲染徽章；`score === 0` 不渲染热度；
- `api/`、`beacon-filter.ts`、既有 42 条测试一行未动。

### 3.3 浏览器实测（33 项断言，一次全过）

代理不通导致真实快照 `audits` 为空，**验收方造了一份带 AI 审核的假快照**（`api/data/sweep-history.json`，用后已删除）：6 条 beacon / 5 条 audit，理由长度 68/37/30/47/22 字，覆盖截断与不截断边界。

用 CDP 直连 headless Chrome（`--remote-debugging-port=9224` + Node 内置 `WebSocket`），`Runtime.evaluate` 做程序化断言 + `Page.captureScreenshot` 全页落盘。

关键结论：

| 验证点 | 实测 |
|---|---|
| 卡片总数 | 6 |
| 徽章行完整 | `AI 判定：真实 重要：紧急 相关度：92` |
| 理由截断 | 68 字 → 前 40 字 + `…`（长度 41），出现"展开" |
| 短理由 | 37 字 / 30 字 → 无 toggle 按钮 |
| 一键展开 | 文案"展开全部理由"→"折叠全部理由"，2 个 toggle 全变"收起" |
| 单张展开 | 只影响自己，b4 仍截断 |
| 再点一次 | 回到折叠态，文案复原 |
| `score=0`（stzb） | meta 只有 `stzb 12 天前`，**无"热度"字样** |
| 无 audit（未送审） | 无徽章行 |
| 降级 | `AI 判定：未判定` + `--degraded` 修饰类 |
| 漏输出 importance/relevance | 徽章行只有 `AI 判定：真实`，无"重要：" |
| 相对时间 | `28 分钟前` / `3 小时前` / `12 天前`；`title` = `2026/12/7 11:13:30` |

截图（本地证据，`.gitignore` 已忽略）：
- `specs/step18-card-default.png` — 折叠态
- `specs/step18-card-expanded.png` — 全展开态

## 4. 过程问题（值得记的教训）

1. **Trae 漏了整块 CSS**。提交 `a6e2b6c` 的 7 个文件里没有 `index.css`，`grep` 8 个新类计数全为 0。后果：徽章无间距、`toggle` 是浏览器默认灰按钮，与水墨风完全不搭。**教训：验收要按任务说明的节号逐条对（§2.1~§2.5），不能只看测试绿不绿——测试不测 CSS。**
2. **红阶段那条"60 字长理由"实际只有 40 字**（验收时抓到）。`longReason.slice(40)` 等于 `''`，`html.includes('')` 恒真，assert 必失败——绿阶段会卡死。已让 Trae 换成 58 字串并程序自验。
3. **两处假通过断言**（验收时抓到）：`includes('2026')` 想验 `title`，但 `dateTime` 属性本身含 2026；时间断言 `|| /小时|分钟|天|月/` 太宽。已分别改成 `assert.match(/title="[^"]*2026/)` 和精确的 `'2 小时前'`。
4. **新增用例数超预期（39 vs 33）**：`beacon-card` 从估的 12 条落成 18 条（补了 audit 缺失、badges 三全缺、四档标签遍历等）。属"多测"不是"错测"，接受。

## 5. 诚实边界

- 真实代理不通（本机老问题，Step 9~18 反复出现），**真实模型返回的 `importance/relevance` 仍未亲眼验证**。本步用假快照证了"有数据时怎么显示"，但"模型会不会真返回这两个字段"继承 Step 16 的未验证状态。代理恢复后跑一次真巡检即可补上，不阻塞。
- `score` 仍为必填 `number`，展示层用 `score > 0` 判断不显示。数据层语义（"无数据" vs "真 0 分"）没有区分——这是刻意的取舍，理由见任务说明 §1（避免牵动类型/两源/sortViews/71 条 api 测试）。
- 抓取时间只显示在巡检条（`sweptAt` 相对时间），不逐卡重复。

## 6. 遗留

- `web/src/index.css` 改动未提交（验收方补做）。
- 待提交文档：本说明、任务说明 Step18、第 6 节学习笔记、路线锚点。
- 教程下一节：第 7 节「优化 AI 分析准确度（Query Expansion）」，后可做第 8 节 Skills。
