# 任务说明 · Step 26 — App.tsx 解耦重构（纯搬运，行为零变化）

> 交付对象：Trae
> 性质：**重构，不是新功能**。逻辑一行不改，只换存放位置。
> 验收标准：**web 120 条测试全程保持全绿**；api 145 / skill 40 不碰、不碰即不受影响。
> 前置：`specs/项目需求分析-解耦与演进.md` P0（**拆法以本份为准，见 §6**）。
> 版本：v2.4（**结项版**：6 批全部完成并验收；订正 4 处实测偏差 + 升级 `matchTags` 例外为「已确认」。拆法、批序、硬边界均不变。）<br>v2.3：标注 `matchTags` 是 spread 的唯一已知多余键；§9 补 effect 数基线；§8.6 / §9 批 6 写明 hook 调用重排是预期接线。<br>v2.2：顶部进度锚点 + 声明 §8 行号失效改按符号名定位；§8.5.6 `useWatchTerms` 返回清单改白名单。<br>v2.1：附加 `--noUnusedLocals` 闸门、批 4→5 过渡形态说明、批 2 props 预核结论、真机验证前置条件，并修正 §8.5.4 返回值清单遗漏。

---

> **📍 进度锚点（2026-12-15 更新，执行前必读）**
>
> **✅ 全部完成：批 1~6 均已实现并逐批验收通过（2026-12-15）。`App.tsx` 849 → 35 行，state / useEffect / useMemo / apiFetch 全部归零。**
> 最终实测基线：web 120/120（后端 3001 在跑）、api 145/145（未触碰）；`tsc --noEmit` exit 0；`--noUnusedLocals` 仍只有 `SweepFilteredHint.tsx` 一条既有 TS6133。真机 10 条路径已走完（见 §11），测试数据已清理。
> 收敛过程：批 1 后 789 行 → 批 2 后 500 行 → 批 3 后 441 行 / 25 state / 3 useEffect → 批 4 后 350 行 / 13 state / 2 useEffect → 批 5 后 298 行 / 9 state / 1 useEffect → 批 6 后 **35 行 / 0 state / 0 useEffect**。
> **v2.4 订正**：原 §9 写「批 2 约 470 行」实测 500 行、「批 6 预期 ~45 行」实测 35 行——均为早期估算，不影响行为；下文相应位置已改。
>
> **§8 全文的行号均已失效，禁止按比例推算。** 原因是三段非等比偏移：批 1 抽走类型和常量（约 −60 行）、批 2 整段 JSX 换成组件引用（不是行位移，是内容替换）、批 3 抽走 3 个 hook（约 −59 行）。实测例：§8.5.4 写 `loadSweep(211-254)`，当前文件 211 行已是 `runSweep`。
>
> **定位规则改为「符号名 + 目标文件」**：下文 §8 每段的符号名（`loadSweep`、`handleAdd`、`sortedViews` 等）仍然有效，按符号名搜索定位；行号仅作为「原文第几段」的历史来源标注，**不作为当前文件的定位依据**。描述一段连续代码时统一用「原文第 N 段」这种相对说法。若发现符号名也变了，先停下确认，不许自行推断对应。

---

> **⚠ 先读 §2：本步的测试对这次要搬的代码几乎零覆盖。**
> 全绿只能证明「SSR 渲染没崩 + className 还在」，不能证明 10 处 `apiFetch` + 1 处 SSE 和 14 个函数搬对了。
> 谁把「120/120」当作重构正确性的证据，谁就会在这里把行为改坏而不自知。

---

## 1. 目标

把 `web/src/App.tsx`（849 行、**28 个 state**、14 个函数、**10 次 `apiFetch` + 1 次 `new EventSource`**）拆成
「**薄 App + 状态 hooks + 视图组件**」三层，让以后加功能变成"加一个文件"，而不是"在 849 行里翻"。

**这一步不是给 Agent 加功能，是给 Agent 腾地方**。Step 25 的对话层会带来一批新状态，现在不拆，塞进去就是相乘的复杂度。

**本步不新建 `web/src/api/` 层**（理由见 §8.3），请求函数跟着各自的 hook 走。

当前事实（已核对，可直接引用）：

| 项 | 实测 |
|---|---|
| `web/src/App.tsx` | 849 行（非空行 789） |
| state | 28 个：101-115(15) / 117-122(6) / 125-126(2) / 129(1) / 134-135(2) / 138(1) / 141(1) |
| 函数 | 14 个：184 / 211 / 291 / 309 / 324 / 328 / 333 / 351 / 412 / 416 / 450 / 455 / 461 / 492 |
| useEffect | 5 个：144-149（URL 写回）/ 188-208（探针）/ 256-258（快照）/ 261-288（SSE）/ 345-347（关键词） |
| useMemo | 2 个：152-169（`sortedViews`）/ 172-180（`visibleIdsWithReason`） |
| 请求 | `apiFetch` ×10：191 / 213 / 294 / 312 / 335 / 366 / 431 / 451 / 456 / 470；`new EventSource` ×1：262 |
| 已有组件 | `src/BeaconCard.tsx`（106 行）/ `AliasConflictBar.tsx`（32 行）/ `SweepFilteredHint.tsx`（13 行）——**都在 `src/` 根，不在 `components/`** |
| web 测试 | 120 条；后端 3001 在跑时 120/120，否则 **118/120**（`probe-contract.test.ts` 两条 ECONNREFUSED） |
| `npx tsc --noEmit -p tsconfig.json` | 当前 exit 0（干净基线） |

> **v2.1 复核（2026-12-15）**：上表逐项重验属实（849 行、28 state、14 函数、全部行号引用吻合）；`tsc --noEmit` exit 0；后端未起时实测 tests 120 / pass 118 / fail 2，失败的正是 `probe-contract` 两条 ECONNREFUSED；git 在 main，已跟踪文件干净（仅 specs 下若干未跟踪文档）。

---

## 2. 本步的测试盲区（重大前提，不许跳过）

**120 条 web 测试里，没有任何一条会执行 App 的 5 个 `useEffect` 或 14 个函数。**

拆开看：

| 类别 | 条数 | 覆盖什么 | 对本次重构的意义 |
|---|---:|---|---|
| SSR 结构（`renderToString(<App />)`） | 17 | 只锁 className / 文案 / DOM 顺序 | 只能证明「搬完没把结构改坏」 |
| 已有小组件单测（BeaconCard 18 / AliasConflictBar 3 / SweepFilteredHint 4） | 25 | 组件自身 props 契约 | 组件内部不动，与本次无关 |
| 纯函数单测（beacon-filter / beacon-expand / relative-time / watchterm-save / key-expand / api-token / api-config） | 76 | 已抽离的逻辑层 | 与本次无关 |
| 跨端接口契约（`probe-contract.test.ts`） | 2 | 直连 `localhost:3001` | 与前端代码无关 |

具体证据：

- React SSR **不执行 `useEffect`**（`tests/beacon-list.test.tsx` 第 7 行的注释自己写了这句）。
- 测试全部是 `renderToString` + `html.includes/regex`，**没有任何点击、输入、异步等待**。
- `web/package.json` 的 devDependencies 只有 `@types/react`、`@types/react-dom`、`@vitejs/plugin-react`、`tsx`、`typescript`、`vite`——**没有 jsdom / @testing-library / react-test-renderer**，硬边界 4 又禁止新增依赖。

结论与对策：

1. **本步无法用测试证明搬对了**，只能靠「逐行 diff 对照 + 类型检查 + 真机点一遍」。
2. 因此每批闸门必须是 **`npx tsc --noEmit` + `npx tsc --noEmit --noUnusedLocals` + `npm test`** 三道，不能只跑测试（§4）。
3. 注意 `web/tsconfig.json` **没有开 `noUnusedLocals`**：默认 `tsc` 不会报搬完残留的未用 import。**v2.1 起用命令行附加 `--noUnusedLocals` 的第三道闸门机器兜底（§4.4），不改 tsconfig**；人眼 diff review（§11.1）仍保留。这条是本步最高频的低级错误。
4. `tsconfig.json` 的 `include` 只有 `src`，**`tests/` 不进类型检查**；测试的绿/红完全独立于类型系统。
5. 以下 10 条路径**测试一条都覆盖不到**，必须真机验证（§11.3）：加关键词 / 关键词冲突 → 更新别名 / AI 生成别名 / 立即巡检 / 切换审核模型 / 切换巡检模式 / SSE 急报到达 / 筛选排序写回 URL / 展开全部理由 / 访问口令按钮。

---

## 3. 硬边界（违反即退回）

1. **纯搬运**：state 初值、函数体、JSX 结构、className、文案、注释，**全部原样**。允许改的只有：import 路径、组件/hook 的引用方式。
2. **一条测试都不许改**——不许改断言，不许改 fixture，不许改 import 路径（测试仍从 `../src/App.tsx` 导入默认导出的 App）。
3. **不许改任何 CSS**——`web/src/index.css` 一个字节都不动。
4. **不许改后端 `api/`、`skills/`、`web/package.json`**——零新增依赖，不许引入状态库（Zustand / React Query）或框架。
5. **不许动 `useEffect` 的依赖数组语义**、`cancelled` 清理、`EventSource.close()`——这些是最容易在搬运中丢失的行为。
6. **不许提交、不许推送**。
7. **不许新建 `web/src/api/` 目录**（本步明确不做，见 §8.3）。
8. **不许搬动任何已有文件**：`BeaconCard.tsx` / `AliasConflictBar.tsx` / `SweepFilteredHint.tsx` / `beacon-filter.ts` / `beacon-expand.ts` / `key-expand.ts` / `relative-time.ts` / `watchterm-save.ts` / `api-config.ts` / `api-token.ts` 全部留在 `web/src/` 根。
   > 这条是为了守住边界 2：`tests/beacon-card.test.tsx:5`、`tests/watchterm-conflict-ui.test.tsx:5`、`tests/sweep-filtered-ui.test.tsx:5` 都写死了 `../src/xxx.tsx`，搬文件 = 测试红 = 破坏边界 2。
9. **不许把 hook 调用写进组件**：`components/*` 只接收 props，不 import `state/*`。组件里出现 `useSweepSnapshot()` 这类调用即退回。
10. **不许在组件里出现 `Date.now()` / `new Date()` 取当前时间**：`nowMs` 仍由 `useBeaconViews` 单一提供（原 138 行语义不变）。

---

## 4. 验收基线 & 每批闸门

### 4.1 动手前先记一次基线

```bash
# 前提：后端 3001 已启动
cd web && npm test
# 期望：tests 120 / pass 120 / fail 0
```

**后端没起时基线是 118/120**（`probe-contract.test.ts` 的 2 条 `ERR_CONNECTION_REFUSED`）。看到 118 不许当成自己的锅，也不许当成绿——**先起后端，把基线做到 120/120 再动手**。

```bash
cd web && npx tsc --noEmit -p tsconfig.json
# 期望：exit 0，无输出

cd web && npx tsc --noEmit --noUnusedLocals -p tsconfig.json
# 期望：exit 1，有且仅有 §4.4 列出的既有 1 条报错（SweepFilteredHint.tsx 的 React 未用导入）
```

不要用 `npm run build` 当闸门：它会跑 `vite build` 往 `web/dist/` 写产物，污染工作区，且 `tsc -b` 的增量缓存会掩盖错误。**只用 `npx tsc --noEmit`**（`noEmit` 已在 tsconfig 里，只读不写）。

### 4.2 每批结束跑这三条，缺一不可

```bash
cd web && npx tsc --noEmit -p tsconfig.json                    # 必须 exit 0
cd web && npx tsc --noEmit --noUnusedLocals -p tsconfig.json   # 只许 §4.4 的既有 1 条报错
cd web && npm test                                              # 必须 120/120（后端在跑）
```

回退规则（三条分别判）：第一条 `tsc --noEmit -p tsconfig.json` 非 0 → 立即回退该批；第二条 `tsc --noEmit --noUnusedLocals -p tsconfig.json` 只允许出现 §4.4 的既有那 1 条 TS6133，出现任何**新增**报错 → 立即回退该批；`npm test` 掉到 119 → 立即回退该批。**不许"先拆完再说"**。

### 4.3 闸门的效力边界（别自欺）

- `tsc` 能抓到：props 少传/多传、类型不匹配、import 路径错、`Record` 形态被改成数组。
- `tsc` **抓不到**：`useEffect` 依赖数组被改、`setState` 顺序被改、catch 分支清理范围被改、闭包里读错变量。（残留未用 import 原本也抓不到，v2.1 起由 §4.4 的 `--noUnusedLocals` 附加闸门兜住。）
- `npm test` 能抓到：SSR 崩了、className/文案/元素顺序被改。
- `npm test` **抓不到**：10 处请求的任何行为、7 个 setter 是否接对了、`loadSweep` 三分支是否原样。
- 抓不到的那两块，只能靠 **§11.1 逐行 diff 对照 + §11.3 真机验证**。

### 4.4 第三道闸门：`--noUnusedLocals`（v2.1 补充，机器兜残留 import）

```bash
cd web && npx tsc --noEmit --noUnusedLocals -p tsconfig.json
```

- **不改 tsconfig**，只在命令行附加开关；原 `tsc --noEmit` 闸门（exit 0）照跑，不被替代。
- **已知基线（2026-12-15 实测）**：当前仓库带此开关跑，exit 1，**有且仅有 1 条既有报错**：

  ```text
  src/SweepFilteredHint.tsx(1,8): error TS6133: 'React' is declared but its value is never read.
  ```

  这是 react-jsx 模式下早已存在的未用导入，位于本步不动的已有组件里——**不许顺手修**（已有组件内部不动，见 §3 边界 8 与 §7），留待本步之后单独处理。
- **判定标准**：报错集合与上面这 1 条**完全一致**才算过；出现任何**新增** TS6133（未用 import / 未用局部变量）即回退该批。它同时兜住「搬走的符号忘了删 import」和「搬剩的局部变量」两类残留。
- 新文件（`state/*`、`components/*`、`types.ts`、`constants.ts`）同样受检：写新文件时就不许留未用导入。

---

## 5. 为什么这步不走红绿

红绿流程适用于"行为从无到有"。本次是**行为完全不变的重构**，测试本来就绿，没有红阶段。

验收方式是**持续全绿 + 每批 diff Review**：我看每批 diff 确认只是搬运，不是重写。

> 注意：这里的「全绿」是**必要条件，不是充分条件**（原因见 §2）。所以 v2 额外要求每批贴 diff，并单独标注 `useEffect` 依赖数组与 catch 分支是否逐字未变。

---

## 6. 与 P0 文档的差异（冲突时以本份为准）

`specs/项目需求分析-解耦与演进.md` 的 P0 建议拆成 `useBeacons.ts` + `useSweep.ts` 两个 hook，并建议再拆一个 `SweepPanel.tsx`。**本份不采纳这两点**，理由：

1. **不能把 beacons 拆到独立 hook**：`loadSweep`（211-254）一次同时写两组 state——快照元数据（`sweepMode` / `historyCount` / `lastSweptAt` / `filteredCount`）和热点数据（`beacons` / `matchTags` / `audits` / `auditModel`）。拆成两个 hook 就得跨 hook 回调，那是重写不是搬运。**一个 `useSweepSnapshot` 同时持有这两组。**
2. **不再拆 `SweepPanel.tsx`**：`filteredCount` 由 `useSweepSnapshot` 写、由巡检条读，巡检条和工具栏/cards 同属 `BeaconBoard` 一段 JSX（559-760）。本步把这段整体抽成 `BeaconBoard`，**`SweepPanel` 留到以后再说**。
3. P0 里"拆 App 是 1-2 个完整步骤"的估时保留；P0 里"不要引入状态库""不要清理 setter""不要在拆的同时改行为"三条，与本份硬边界一致。

> 建议（不在本步范围）：回头修订 P0 文档的目录树，避免下一个人先读 P0 按错的拆法动手。

---

## 7. 拆分后的目标结构

```text
web/src/
├── App.tsx                     ← 只剩组装：<main className="compass"> + header + 4 个新组件（目标 <60 行）
├── types.ts                    ← 新增：原 App.tsx 35-92 行的 9 个 interface/type
├── constants.ts                ← 新增：CUSTOM_MODEL / MODEL_PRESETS / CATEGORY_LABELS
├── state/                      ← 新增目录：6 个 hook，请求函数就写在各自 hook 里
│   ├── useProbe.ts
│   ├── useFlare.ts
│   ├── useAdminToken.ts
│   ├── useSweepSnapshot.ts
│   ├── useBeaconViews.ts
│   └── useWatchTerms.ts
├── components/                 ← 新增目录：只放从 App 抽出来的 4 个
│   ├── ProbeCard.tsx
│   ├── FlareAlert.tsx
│   ├── BeaconBoard.tsx
│   └── WatchTermBoard.tsx
│
│   ── 以下全部保持原位，一个字节都不动 ──
├── BeaconCard.tsx              ← 已有，测试直接 import
├── AliasConflictBar.tsx        ← 已有，测试直接 import
├── SweepFilteredHint.tsx       ← 已有，测试直接 import
├── beacon-filter.ts            ← 已有（176 行），beacon-filter / buildViews / filterViews / sortViews / parseCriteria / buildQuery
├── beacon-expand.ts            ← 已有，toggleExpand / nextExpandAll
├── key-expand.ts               ← 已有，mergeVariants
├── relative-time.ts            ← 已有，relativeTime / formatAbsolute
├── watchterm-save.ts           ← 已有，mergeAliases / decideAddResult
├── api-config.ts               ← 已有，5 个 URL 常量
├── api-token.ts               ← 已有，apiFetch / getAdminToken / setAdminToken / AdminTokenError / 401 重试
├── index.css                   ← 已有，一字节不动
└── main.tsx                    ← 已有
```

依赖方向（**单向，不许成环**）：

```text
App.tsx ──props──> components/*        （组件不 import hook，不 import state）
App.tsx ────────> state/*              （App 调用 hook）
state/* ────────> types.ts / constants.ts
state/* ────────> api-config.ts / api-token.ts（apiFetch）
state/* ────────> beacon-filter / beacon-expand / key-expand / relative-time / watchterm-save
components/* ───> types.ts / constants.ts + 上面那批纯函数 + 3 个已有小组件
```

硬性约束：

- `components/*` **不许** import `state/*`，**不许**调用 hook。
- `state/*` **不许** import `components/*`。
- `state` 之间**不许**互相 import；跨域数据用**参数**传（`useBeaconViews(beacons, matchTags, audits)`）。
- `types.ts` **不许** import 任何项目文件；`constants.ts` **只许** `import type` from `./types`。

---

## 8. 精确搬运清单

### 8.1 `types.ts`（原 App.tsx **35-92 行**）

原样搬入这 9 个类型，导出方式改为 `export`，各消费者 `import type`：

`FlareFrame`（35-38）、`FlareEvent`（40-48）、`ProbeState`（50）、`SweepMode`（52）、`SweepSnapshot`（54-62）、`Beacon`（64-71）、`WatchCategory`（73）、`WatchTerm`（75-82）、`BeaconAudit`（84-92）。

注意：

- `ProbeState` 是**三态** `'loading' | 'online' | 'unreachable'`（50 行）。`'loading'` 是 `useState` 初值（101 行），**不进任何请求函数**——`useProbe` 里请求的结果只有 `'online' | 'unreachable'` 两种。
- `BeaconAudit` 被 `useSweepSnapshot` 以 `Record<string, BeaconAudit>` 持有（243-245 行），**搬完必须仍是 Record，不许改成数组**（`audits[view.id]` 的用法在 753 行，且 `visibleIdsWithReason` 的 memo 里也按下标取，见 176 行）。

### 8.2 `constants.ts`（原 App.tsx **28-33 行 + 94-98 行**）

`CUSTOM_MODEL`（28）、`MODEL_PRESETS`（29-33）、`CATEGORY_LABELS`（94-98）原样搬入并 `export`。

消费方（搬完不要抄成两份）：

| 常量 | 消费点 |
|---|---|
| `MODEL_PRESETS` | `useSweepSnapshot` 的 state 初值（107）、`currentModelArg`（325）、`BeaconBoard` 的下拉渲染（709） |
| `CUSTOM_MODEL` | `currentModelArg`（325）、`BeaconBoard` 的下拉渲染（714/716） |
| `CATEGORY_LABELS` | 只在 `WatchTermBoard` 的词条渲染（826）用一次 |

### 8.3 请求函数：**不抽 `api/` 层**（本步明确不做）

**理由**：10 处 `apiFetch` 分散到 4 个 hook 后（`useProbe` 1 处、`useSweepSnapshot` 3 处、`useWatchTerms` 6 处；SSE 不在其中，归 `useFlare`），每个 hook 里只有 1-3 处调用，**不存在重复代码**；鉴权/401 已经在 `api-token.ts`（26-47 行）收口。而抽 `api/` 真正会改变的只有一件事——`loadSweep` 里"请求 + 解析 + 7 个 `setState`"这一整块必须被劈成两半，那是**签名重排**，不是搬运，且没有任何测试能兜住（§2）。收益只有"请求函数可脱离 React 单测"，但那要另外写 11 条新测试才兑现，超出本步范围。

**每个请求的归属（搬进哪个 hook）**：

| 原行号 | 动作 | 归属 hook | 固定要求 |
|---:|---|---|---|
| 191-203 | `apiFetch(PROBE_URL)` 探针 | `useProbe` | 保留 `cancelled` 守卫与 cleanup |
| 213-249 | `GET ${SWEEP_URL}/latest` | `useSweepSnapshot`（`loadSweep` 内） | 见 8.5.4 三条边界行为 |
| 262 | `new EventSource(${FLARE_URL}/stream)` | `useFlare` | 保留 `JSON.parse` try/catch、frame 分发、cleanup 里的 `source.close()` |
| 294-299 | `POST ${SWEEP_URL}/run` | `useSweepSnapshot`（`runSweep` 内） | 保留 `res.status !== 409 && !res.ok` 的判错与 `finally` |
| 312-317 | `POST ${SWEEP_URL}/settings` | `useSweepSnapshot`（`handleModeChange` 内） | 保留"先乐观 set，再静默失败，再回读覆盖" |
| 335-339 | `GET ${WATCH_TERMS_URL}` | `useWatchTerms`（`loadTerms` 内） | — |
| 366-370 | `POST ${WATCH_TERMS_URL}` | `useWatchTerms`（`handleAdd` 内） | 保留 2xx/409 读 body + `termId ?? existingTermId` 兜底 |
| 431-435 | `PATCH ${WATCH_TERMS_URL}/${id}` | `useWatchTerms`（`handleUpdateAliases` 内） | — |
| 451 | `PATCH .../toggle` | `useWatchTerms`（`handleToggle` 内） | 现无 try/catch，**保持无** |
| 456 | `DELETE ${WATCH_TERMS_URL}/${id}` | `useWatchTerms`（`handleRemove` 内） | 现无 try/catch，**保持无** |
| 470-474 | `POST ${KEY_EXPAND_URL}` | `useWatchTerms`（`handleExpand` 内） | 保留 `degraded` 分支与 `finally setExpanding(false)` |

**以后若要抽出请求层，落点在哪**：`web/src/api/{probe,sweep,watchterm,flare}.ts`，且必须满足三个条件——(1) 对应的 hook 已落地并稳定；(2) 一次只抽一个函数；(3) 抽之前先给那个函数补一条单测（本步结束后 web 测试基建仍无 jsdom，所以只能测"参数拼装 + 返回解析"，纯函数部分）。**本步不预留空目录，也不写占位文件。**

### 8.4 `components/`：4 个新组件 + 完整 props 清单

**通用规则**：JSX 从原文**整段复制**，不重排子元素、不改文案、不改 className、不合并/拆分条件分支。组件根元素必须与原段落的最外层元素完全一致（CSS 用的是扁平类选择器，但这个根元素是 SSR 断言的锚点，见 §8.7）。

#### 8.4.1 `ProbeCard.tsx` ← **551-558 行**（探针卡本体）

```text
props: { probe: ProbeState }
根元素: <section className={`probe-card probe-card--${probe}`}>  ← 模板字符串必须原样
```
**header（500-506 行）留在 App**，不抽组件——它含 `访问口令` 按钮，跟 `useAdminToken` 绑定。原文 §6.5 写的"500-506（header + 探针卡）"是笔误：500-506 只有 header，探针卡是 551-558。

#### 8.4.2 `FlareAlert.tsx` ← **507-550 行**

```text
props: { latestFlare: FlareEvent | null, flareEvents: FlareEvent[] }
根元素: <section className="flare-alert">
```
`React 19` 会在相邻文本节点间插 `<!-- -->`，`flare-panel.test.tsx` 用的是 `includes`/`match`，不受影响；但 `flare-alert__list` 的 `flareEvents.slice(1)` 逻辑必须原样（535-549）。

#### 8.4.3 `BeaconBoard.tsx` ← **559-760 行**（202 行，最大的一块）

```text
props:
  数据（来自 useSweepSnapshot）
    beacons: Beacon[] | null
    snapshotFailed: boolean
    matchTags: Record<string, string[]>     ← ★ v2.4 补：spread 多传的唯一多余键，BeaconBoardProps 里无此键、组件不解构（见 §8.6 例外说明）
    audits: Record<string, BeaconAudit>     ← 必须 Record，不许换数组
    auditModel: string
    sweepMode: SweepMode
    lastSweptAt: string
    historyCount: number
    sweeping: boolean
    filteredCount: number
    selectedModel: string
    customModel: string
  派生（来自 useBeaconViews）
    filter: FilterCriteria                  ← 624 / 640 / 648 / 660
    sortKey: SortKey                        ← 612 / 613 / 614
    sortedViews: BeaconView[] | null
    expandedIds: Set<string>
    nowMs: number
    hasReason: boolean
    allExpanded: boolean
  函数（来自 useSweepSnapshot）
    runSweep(model?: string): Promise<void>
    handleModeChange(mode: SweepMode): Promise<void>
    currentModelArg(): string | undefined
    handleModelChange(value: string): void
  函数（来自 useBeaconViews）
    handleExpandAll(): void
  ★ 内联 setter（必须原样透传，不许包装成新 handler）
    setFilter: Dispatch<SetStateAction<FilterCriteria>>     ← 625 / 641 / 649 / 661 / 681
    setSortKey: Dispatch<SetStateAction<SortKey>>           ← 614 / 682
    setCustomModel: Dispatch<SetStateAction<string>>        ← 723
    setExpandedIds: Dispatch<SetStateAction<Set<string>>>   ← 756
额外 import:
    CUSTOM_MODEL / MODEL_PRESETS（constants）
    SweepMode（types）
    FilterCriteria['range']、FilterCriteria['importance']（beacon-filter）
    relativeTime / formatAbsolute（relative-time）          ← 586-588 的巡检时间戳
    toggleExpand（beacon-expand）                            ← 756
    BeaconCard / SweepFilteredHint（已有）
```

**四个必须遵守的耦合点**：

1. **`beacons` 不是只给卡片用**：628 行用它生成 source 下拉选项
   `{beacons && [...new Set(beacons.map((b) => b.source))].map(...)}`。只传 `sortedViews` 会让 source 下拉变空，而且 SSR 看不出来（SSR 里 `beacons === null`）。
2. **`audits` 有两个读者**：753 行 `audit={audits[view.id]}`，加上 `useBeaconViews` 里 176 行的 `audits[v.id]?.reason`。组件侧只能拿到 Record 形态。
3. **`setFilter` / `setSortKey` 是原始 setter，且有 4 个内联调用形态**：`setFilter({ ...filter, source: e.target.value })`（625）、`{ ...filter, term }`（641）、`{ ...filter, range }`（649）、`{ ...filter, importance }`（661）、以及重置时整对象覆写（681）。**不许**改成 `onFilterChange('source', v)`——那就是重写。
4. **`sortedViews` 与"空态提示"是四段互斥分支**（737-748）：`beacons === null` / `snapshotFailed` / `beacons.length === 0` / `sortedViews.length === 0`。四段的条件顺序决定渲染结果，**不许合并、不许重排**。

**同时注意（批 4 之后才有意义）**：`filteredCount` 由 `loadSweep` 写（249 行），但渲染点在 BeaconBoard 的巡检条里（595 行）。它**只许留在 `useSweepSnapshot`**，不许为了"组件自洽"再拆一个 `SweepPanel`。

#### 8.4.4 `WatchTermBoard.tsx` ← **761-846 行**

```text
props:
  数据（来自 useWatchTerms）
    terms: WatchTerm[]
    termsFailed: boolean
    newText: string
    newAliases: string
    newCategory: WatchCategory
    formError: string
    expanding: boolean
    expandError: string
    conflictTermId: string | null
  函数（来自 useWatchTerms）
    handleAdd(event: FormEvent<HTMLFormElement>): Promise<void>
    handleCancelConflict(): void
    handleUpdateAliases(): Promise<void>
    handleToggle(id: string): Promise<void>
    handleRemove(id: string): Promise<void>
    handleExpand(): Promise<void>
  ★ 内联 setter（必须原样透传）
    setNewText: Dispatch<SetStateAction<string>>            ← 769
    setNewAliases: Dispatch<SetStateAction<string>>         ← 776
    setNewCategory: Dispatch<SetStateAction<WatchCategory>> ← 790
额外 import:
    CATEGORY_LABELS（constants）
    WatchCategory / WatchTerm（types）
    mergeAliases（watchterm-save）        ← 805 的 IIFE 里现算 aliasCount
    AliasConflictBar（已有）
    type { FormEvent } from 'react'
```

**三个必须遵守的耦合点**：

1. **`mergeAliases` 出现在 JSX 里**（805 行）：`const merged = mergeAliases(conflictTerm?.aliases ?? [], newAliases)`，与 `handleUpdateAliases` 的 PATCH 内容**必须同源**（注释 804 行说明了这个约束："显示几个"就是"写入几个"）。所以 802-813 的 IIFE 原样保留，`terms` 和 `newAliases` 都要进 props。
2. **`setNewCategory` 的 cast**（790 行）：`event.target.value as WatchCategory`，类型从 `types.ts` 来。
3. **`formError` 与冲突条互斥**（800/802/814 三段顺序）：`formError` → 冲突条 → `expandError`，顺序不许动（`watchterm-conflict-ui`/`key-expand-ui` 是按 indexOf 顺序断言的）。

**不进 `WatchTermBoard` 的东西**：`handleAdminToken`（492-496）——它属于 header，留在 App 侧，见 8.5.3。

### 8.5 `state/`：6 个 hook

合计 28 个 state，一个不多一个不少（`useAdminToken` 无 state）。

#### 8.5.1 `useProbe.ts`

```text
state: probe (101)
副作用: 探针 useEffect (188-208)  ← 整段，含 cancelled 与 cleanup
请求: apiFetch(PROBE_URL) → 只产出 'online' | 'unreachable'
返回: { probe }
```
`'loading'` 是初值，**不出现在请求函数里**。

#### 8.5.2 `useFlare.ts`

```text
state: flareEvents (114), latestFlare (115)
副作用: SSE useEffect (261-288)  ← 含 JSON.parse try/catch、frame.type 分发、source.close()
返回: { latestFlare, flareEvents }
```
`recent` 分支里的"只有 events.length > 0 才设 latestFlare"（275 行）必须保留。

#### 8.5.3 `useAdminToken.ts`

```text
无 state
函数: handleAdminToken (492-496)
返回: { handleAdminToken }
```
**为什么单独一个 hook**：`handleAdminToken` 只有 3 行，职责是"设置口令"这一 UI 入口。它既不属于关键词域（放 `useWatchTerms` 是域错配），也不该为了避开 `window.prompt` 而硬塞进别的 hook。注意 `api-token.ts` 40-44 行**已经**有"401 时弹窗重试"的逻辑，`useAdminToken` **不要**重复实现那部分。

#### 8.5.4 `useSweepSnapshot.ts`（**单独一批，最容易出事**）

```text
state: sweepMode(109) lastSweptAt(110) historyCount(111) sweeping(112) filteredCount(113)
       beacons(102) snapshotFailed(103) matchTags(104) audits(105) auditModel(106)
       selectedModel(107) customModel(108)
函数: loadSweep(211-254) runSweep(291-306) handleModeChange(309-322)
      currentModelArg(324-326) handleModelChange(328-331)
副作用: 快照 useEffect (256-258)
返回: { 上面 12 个 state, setCustomModel, runSweep, handleModeChange, currentModelArg, handleModelChange }
```

**`loadSweep` 的三条边界行为，逐字保留（这是本步最容易丢的东西）**：

1. **223 行先 `setSnapshotFailed(false)`，在判 `latest` 之前**。顺序反了会导致"有数据但显示失败"的窗口。
2. **无 latest 分支（226-233）清 5 个 state**：`beacons` / `matchTags` / `audits` / `auditModel` / `lastSweptAt`。**但不碰 `filteredCount`**（保持上一次的值）。
3. **catch 分支（250-253）只做两件事**：`setSnapshotFailed(true)` + `setBeacons([])`。
   **不碰** `matchTags` / `audits` / `auditModel` / `lastSweptAt`——刻意保留上一份快照的标记与理由，让"拉取失败"时卡片上的命中/判定不消失。**不许"顺手统一清空"**。

另外两条同样不许改：

4. **`handleModeChange` 的覆盖关系**（309-322）：先 `setSweepMode(mode)` 乐观更新 → 请求失败静默 → `await loadSweep()`，而 `loadSweep` 第 221 行又会用服务端 `data.mode ?? 'memory'` **覆盖** `sweepMode`。这个"乐观 → 覆盖"的链路必须原样。
5. **`runSweep` 的 `finally`**（302-305）：`setSweeping(false)` **然后** `await loadSweep()`，两行顺序不许换，且**不许搬去别处**。

`loadSweep` 是否导出：**不导出**（只有本 hook 内部用），减少外部依赖面。

**v2.1 修正**：`setCustomModel` **必须导出**——它是 §8.4.3 props 清单里 BeaconBoard 的内联 setter（723 行），原 v2 返回清单漏了它，照抄会让批 4 的 App 接不上线。其余 11 个 state 的 setter 只在本 hook 内部用，不导出。另已核验：本 hook 与 `useBeaconViews` 的返回键**无重名**，§8.6 的 `{...sweep} {...views}` 不存在覆盖问题。

#### 8.5.5 `useBeaconViews.ts`

```text
入参: beacons, matchTags, audits（三个参数，来自 useSweepSnapshot）
state: filter(134) sortKey(135) nowMs(138) expandedIds(141)
      ★ 另有非 state 的 initialParse(132-133) 必须一起搬
副作用: URL 写回 useEffect (144-149)
派生: sortedViews memo(152-169) visibleIdsWithReason memo(172-180) hasReason/allExpanded(181-182)
函数: handleExpandAll(184-186)
返回: { filter, sortKey, setFilter, setSortKey, nowMs, expandedIds, setExpandedIds,
        sortedViews, hasReason, allExpanded, handleExpandAll }
```

**四个必须遵守的点**：

1. **`initialParse`（132-133）不是 state**：它是"每次渲染都重算"的 `window.location.search` 解析，只在 `useState` 初值处生效。搬运时必须**原样保留** `typeof window !== 'undefined'` 守卫，否则 SSR 的 11 个文件全崩。原文档漏了这两行。
2. **`nowMs` 单一来源**（138 行注释已写明）：`useState(() => Date.now())`。它同时供 `filterViews(all, filter, nowMs)`（167）、巡检条（587）、`BeaconCard`（757）三处使用。**不许**在组件里再取一次时间。
3. **`useMemo` 依赖数组必须逐字不变**：`[beacons, matchTags, audits, filter, sortKey, nowMs]`（169）、`[sortedViews, audits]`（180）、`[filter, sortKey]`（149）。入参命名必须与 state 变量**同名**，否则依赖数组会被迫改名，diff 变脏且容易改错。
4. **memo 内部的 `snapshot` 组装**（154-165）依赖 `beacons.map(b => matchTags[b.id] ?? [])` 和 `Object.values(audits).map(...)`——`audits` 是 Record，`Object.values` 的顺序不重要但**必须保持 `Object.values` 写法**（改成数组会静默丢字段）。

#### 8.5.6 `useWatchTerms.ts`

```text
state: terms(117) termsFailed(118) newText(119) newAliases(120) newCategory(121)
       formError(122) expanding(125) expandError(126) conflictTermId(129)
函数: loadTerms(333-343) handleAdd(351-410) handleCancelConflict(412-414)
      handleUpdateAliases(416-448) handleToggle(450-453) handleRemove(455-458)
      handleExpand(461-490)
副作用: 关键词 useEffect (345-347)
返回: 9 个 state（terms / termsFailed / newText / newAliases / newCategory /
      formError / expanding / expandError / conflictTermId）
      + 6 个函数（handleAdd / handleCancelConflict / handleUpdateAliases /
      handleToggle / handleRemove / handleExpand）
      + 3 个 setter（setNewText / setNewAliases / setNewCategory）
```

**`loadTerms` 不导出**（仅 hook 内部 `loadTerms()` 调用），与 §8.5.4 的 `loadSweep` 同一处理。

**v2.2 修正**：原写「全部 state + 全部函数 + 三个 setter」，与 §8.5.4 sweep 的白名单标准不一致。照老写法，`loadTerms` 会混进返回值，而 §8.6 的 `<WatchTermBoard {...terms} />` 会把这个内部函数当 prop 透传给组件。TS 对 spread 的多余键不做检查（`WatchTermBoardProps` 接口没有它也不会报），属于静默的多余 props，闸门抓不到。按上面白名单改后，返回键与 `WatchTermBoardProps` 的 18 个字段一一对应。

**三个必须遵守的点**：

1. **`decideAddResult` 的 switch 留在 hook 里**（388-405）：`created` / `conflict` / `error` 三支分别决定 4 个 setter 与一次 `loadTerms()`。请求部分（366-384）只做"发请求 + 读 body + 取 `termId ?? existingTermId`"。
2. **`handleUpdateAliases` 用 `terms` 反查**（420 行 `terms.find(t => t.id === conflictTermId)`），找不到时给 `'关键词不存在，请刷新页面'` 并清 `conflictTermId`。
3. **`handleToggle` / `handleRemove` 现在没有 try/catch**（450-458）：保持没有。加 try/catch = 加错误处理 = 改行为。

### 8.6 `App.tsx` 最终形态（目标 <60 行）

```tsx
export default function App() {
  const { probe } = useProbe()
  const sweep = useSweepSnapshot()
  const views = useBeaconViews(sweep.beacons, sweep.matchTags, sweep.audits)
  const { latestFlare, flareEvents } = useFlare()
  const terms = useWatchTerms()
  const { handleAdminToken } = useAdminToken()

  return (
    <main className="compass">
      <header className="compass__header">
        <h1 className="compass__title">热点罗盘</h1>
        <p className="compass__subtitle">多源热点聚合 · 作战沙盘</p>
        <button className="compass__token" type="button" onClick={handleAdminToken}>
          访问口令
        </button>
      </header>
      <FlareAlert latestFlare={latestFlare} flareEvents={flareEvents} />
      <ProbeCard probe={probe} />
      <BeaconBoard {...sweep} {...views} />
      <WatchTermBoard {...terms} />
    </main>
  )
}
```

注意：

- App 里**只允许**出现 6 个 hook 调用 + header 的 3 个元素 + 4 个组件。**不许**再出现 `useState` / `useEffect` / `useMemo` / 任何 `apiFetch`。
- **v2.3：上面 6 个 hook 的调用顺序是批 6 的预期接线，不是笔误。** 当前（批 4 后）顺序为 `useProbe → useFlare → useAdminToken → useSweepSnapshot`；目标顺序为 `useProbe → useSweepSnapshot → useBeaconViews → useFlare → useWatchTerms → useAdminToken`。批 5 接入 `useBeaconViews` 后顺序会变成 `useProbe → useFlare → useAdminToken → useSweepSnapshot → useBeaconViews`，批 6 再一次性重排到目标形态。**批 6 diff 里那一大段 hook 调用移动是预期内的，不许当成擅自重排退回**；但要确认 `useBeaconViews(sweep.beacons, sweep.matchTags, sweep.audits)` 的三个入参在移动后仍正确指向 `sweep`。React hook 顺序在同一组件内稳定即可，跨批重排不影响行为。
- `<FlareAlert latestFlare={...} flareEvents={...} />` 显式展开，不用 `{...flare}`——`useFlare` 的返回值形状与组件 props 不要求一致，显式写更能暴露漏传。
- `BeaconBoard` / `WatchTermBoard` 的 props 多，允许用 spread；但**一旦某批 diff 里出现 spread 顺序变化，就算改行为**（后展开者覆盖前者）。**spread 成立的前提是 hook 返回键与组件 props 键对齐**——§8.5.4 / §8.5.6 的白名单就是为此而列。批 4 / 批 6 交付时必须逐项核对：返回键里不许出现 `loadSweep` / `loadTerms` 这类内部函数，也不许漏 props。
- **v2.4 已确认例外：`matchTags` 随 `{...sweep}` 多传给 `BeaconBoard`，不报错、不产生行为差异。** 它必须留在 `useSweepSnapshot` 的返回里，因为批 5 的 `useBeaconViews(beacons, matchTags, audits)` 要拿它当入参；但 `BeaconBoardProps` 的 29 个键里没有它。组件不解构该键、运行时无害，TS 对 spread 的多余键不做 excess-property 检查。**批 6 落地后已实测：闸门 1（`tsc --noEmit`）exit 0，证明该例外成立**；不许为此改成 29 行显式传参——那会把批 4 / 批 5 的 diff 撑大，与「纯搬运」冲突。已核验：`useBeaconViews` 返回的 11 键全部落在 `BeaconBoardProps` 里，除 `matchTags` 外无第二个多余键，且 sweep / views 返回键无重名，`{...sweep} {...views}` 不存在覆盖。
- App 里**不许**写 `window.prompt`。
- v2.1 已核验：`useSweepSnapshot` 与 `useBeaconViews` 的返回键无重名（含 `setCustomModel`），`{...sweep} {...views}` 当前不存在覆盖；`loadSweep` 不导出，也不会漏进 props。v2.2 追加：`useWatchTerms` 同样按白名单导出，`loadTerms` 不进 spread。

### 8.7 SSR 硬约束：11 个文件、17 条用例

以下 className 出现在最终 HTML 里，**一个都不能少、不能改名、不能加修饰**：

```text
compass / compass__title(热点罗盘) / compass__subtitle / compass__token
flare-alert / flare-alert__title(烽火急报)
probe-card / probe-card--{loading|online|unreachable}
beacon-board / sweep-panel / 立即巡检
beacon-toolbar / beacon-toolbar__sorts / beacon-toolbar__sort / beacon-toolbar__select / beacon-toolbar__reset
beacon-toolbar__filter--source / --term / --range / --importance
audit-panel / audit-panel__select
beacon-board__actions / beacon-board__expand-all
watchterm-board / watchterm-form / watchterm-form__aliases / watchterm-form__expand / watchterm-form__submit
```

**特别注意「精确匹配」的 8 个类**（对应断言是 `class="xxx"`，多一个类就红）：

| 类名 | 所在元素 | 断言文件 |
|---|---|---|
| `compass` | `<main>` | `style-contract` / `flare-panel` / `sweep-panel` |
| `compass__subtitle` | `<p>` | `style-contract` |
| `beacon-board` | `<section>` | `beacon-audit` / `beacon-list` / `beacon-match-tag` / `sweep-panel` |
| `sweep-panel` | `<div>` | `sweep-panel` |
| `audit-panel` | `<div>` | `beacon-audit` |
| `flare-alert` | `<section>` | `flare-panel` |
| `watchterm-board` | `<section>` | `watch-term-list` |
| `watchterm-form` | `<form>` | `watch-term-alias` / `watch-term-list` |

（`probe-card` / `probe-card--loading` 用的是 `class="[^"]*...*"`，容忍修饰类，但底子还是不许改名。）

**顺序断言只有一处**：`key-expand-ui` 第 3 条用 `indexOf` 锁 `watchterm-form__aliases < watchterm-form__expand < watchterm-form__submit`。别名输入框 → 生成按钮 → 分类下拉 → 提交按钮的相对顺序不许动。

**本文档列出的 17 条用例 = 11 个文件**：app-render 1、beacon-audit 1、beacon-list 1、beacon-match-tag 1、beacon-toolbar 5、flare-panel 1、key-expand-ui 3、style-contract 1、watch-term-alias 1、sweep-panel 1、watch-term-list 1。

---

## 9. 分批计划（6 批，每批单独全绿）

**顺序相比 v1 做了倒置**：先做零风险的**纯 JSX 复制**，再做**纯 state 搬迁**，最后才碰**跨域编排**。

| 批 | 内容 | 关键验收 | 风险 |
|---:|---|---|---|
| 1 | `types.ts` + `constants.ts`，App.tsx 只改 import | 120/120 + tsc 0 | 极低 |
| 2 | 抽 4 个组件（App **仍持有全部 28 个 state 和 14 个函数**，纯 JSX 复制 + 显式 props） | 120/120 + tsc 0 | 低（但 props 多，靠 tsc 兜） |
| 3 | `useProbe` + `useFlare` + `useAdminToken` | 120/120 + tsc 0 | 低 |
| 4 | `useSweepSnapshot`（**`loadSweep` 单独一批，不夹带 views**） | 120/120 + tsc 0 | **最高** |
| 5 | `useBeaconViews`（views 接线，含 `initialParse` / URL 写回 / 2 个 memo） | 120/120 + tsc 0 | 中高 |
| 6 | `useWatchTerms`，App.tsx 收到 <60 行 | 120/120 + tsc 0 | 中 |

> **v1 批 5 的三块内容已拆开**：组件抽离 → 批 2；`useSweepSnapshot` 接线 → 批 4；`useBeaconViews` 接线 → 批 5。任何一批红了都能精确回退，不会"一批回退等于重做"。
>
> **v2.3 effect 数基线（review 每批必对）**：批 1~3 完成前 5 个 → 批 3 后 3 个 → 批 4 后 **2 个**（快照 + 关键词加载）→ 批 5 后 **1 个**（关键词加载）→ 批 6 后 **0 个**。state 数对应：批 3 后 25 → 批 4 后 13 → 批 5 后 9 → 批 6 后 0。数字对不上就是漏搬或多搬，别往下走。

### 批 1 — types / constants

- 新增 `src/types.ts`（35-92 行 9 个类型）、`src/constants.ts`（28-33 + 94-98 三个常量）。
- App.tsx 删掉这些定义，改成 `import type {...} from './types'` + `import {...} from './constants'`。
- **本批不改任何函数体、不动 JSX**。
- 易丢点：`WatchCategory` 被 `useState<WatchCategory>` 和 `as WatchCategory` 两处用；`SweepMode` 被 `as SweepMode` 用——都是 `import type`，别写成值导入。

### 批 2 — 抽 4 个组件（App 仍持有全部 state）

- 新增 `src/components/ProbeCard.tsx`（551-558）、`FlareAlert.tsx`（507-550）、`BeaconBoard.tsx`（559-760）、`WatchTermBoard.tsx`（761-846）。
- App.tsx 里对应的 JSX 换成组件调用，props **显式逐个传**（不要 spread，本批就是为了把 props 清单摊开）。
- **本批 App 的 state / 函数 / useEffect 一行不动**，`loadSweep` 等全部原地留着。
- 本批的真正目的：**把 §8.4 的 props 清单用代码验证一遍**。如果发现某个 prop 传不下去（例如忘了 `beacons`），说明文档清单有漏，**停下来报告，不要自己改逻辑绕过**。
- 易丢点：4 个内联 setter（`setFilter` / `setSortKey` / `setCustomModel` / `setExpandedIds`）和 3 个表单 setter（`setNewText` / `setNewAliases` / `setNewCategory`）；`formatAbsolute` / `SweepMode` / `FilterCriteria['range']` / `FilterCriteria['importance']` 的 import；`probe-card--${probe}` 的模板字符串。
- 预期行数：App 849 → 约 470。**（v2.4 订正：实测批 2 后为 500 行，估算是早期值，不影响行为。）**
- **v2.1 预核结论**：§8.4 的 props 清单已对照源码逐项核验，**无漏项**（beacons 供 628 行 source 下拉、audits 保持 Record、7 个内联 setter、805 行 IIFE 所需的 terms/newAliases 都在）。唯一提醒：`visibleIdsWithReason` **不进 props**——它只被 `handleExpandAll` 的闭包使用，别多传。

### 批 3 — useProbe + useFlare + useAdminToken

- 新增 `src/state/useProbe.ts`（probe + 188-208）、`useFlare.ts`（2 个 state + 261-288）、`useAdminToken.ts`（492-496）。
- App 里这 3 个 state、2 个 useEffect、1 个函数消失，改成 hook 调用。
- 易丢点：探针的 `cancelled` 守卫（197、201）与 cleanup（205-207）；SSE 的 `source.close()`（286）与 `JSON.parse` try/catch（266-270）；`recent` 分支的 `events.length > 0` 判断（275）。

### 批 4 — useSweepSnapshot（**loadSweep 单独一批**）

- 新增 `src/state/useSweepSnapshot.ts`：12 个 state + 5 个函数 + 1 个 useEffect。
- **本批不碰 `useBeaconViews` 的内容**（filter/sortKey/nowMs/expandedIds 仍留在 App）。
- App 里剩下的 state 从 25 → 13。
- 易丢点：§8.5.4 的 5 条全部——尤其 catch 只清 2 个 state、无 latest 分支清 5 个不碰 `filteredCount`、`runSweep` 的 `finally` 两行顺序、`handleModeChange` 的"乐观 → 覆盖"链路。
- **本批必须贴 diff 里 `loadSweep` 的 catch 段与 finally 段**，逐行对照原文 250-253 / 302-305。
- **v2.1 过渡形态说明**：本批完成后，`BeaconBoard` 的 props 是「sweep hook 返回值 + App 本地残留的 views state（filter/sortKey/nowMs/expandedIds）」混拼，批 5 才换成 views hook 返回值。review 批 4/批 5 的 diff 时，**props 来源的这种变化是预期内的接线，不算行为变化**；要逐字锁的是组件内 JSX 与 hook 内逻辑。另注意 `setCustomModel` 必须在本批随 hook 导出（§8.5.4 v2.1 修正），否则 App 接不上线。

### 批 5 — useBeaconViews（views 接线）

- 新增 `src/state/useBeaconViews.ts`：4 个 state + `initialParse` + 1 个 useEffect + 2 个 memo + 1 个函数，入参 `(beacons, matchTags, audits)`。
- App 里剩下的 state 从 13 → 9（`beacons` / `matchTags` / `audits` 仍在 `useSweepSnapshot` 里，只是作为参数传进 views）。
- 易丢点：`initialParse` 的 `typeof window` 守卫（132-133）；3 个依赖数组逐字不变；`nowMs` 不许在别处再取；`Object.values(audits)` 写法。
- **本批必须贴 diff 里 3 个依赖数组的原文对照**。
- **v2.1**：本批把 `BeaconBoard` 的 views 侧 props 从「App 本地 state」切换为「views hook 返回值」，属预期接线（见批 4 的过渡形态说明）；组件内 JSX 与 hook 内逻辑仍须逐字不变。

### 批 6 — useWatchTerms

- 新增 `src/state/useWatchTerms.ts`：9 个 state + 7 个函数 + 1 个 useEffect。
- App.tsx 收到 **<60 行**（v2.4 订正：实测 **35 行**，早期估算 ~45），state 0 / useEffect 0，且不再出现任何 `useState` / `useEffect` / `useMemo` / `apiFetch`。
- 易丢点：`decideAddResult` 的 switch 三支；`handleUpdateAliases` 的 `terms.find` 兜底；`handleToggle` / `handleRemove` **不许**新加 try/catch；`handleExpand` 的 `degraded` 分支与 `finally`。
- **v2.3 预期重排**：本批要把 6 个 hook 调用一次性排成 §8.6 的目标顺序，`useBeaconViews` 从末位提到 `useSweepSnapshot` 之后。这段移动是接线不是改行为，diff 里会很明显——review 时只核三件事：① 6 个 hook 都在、无重复；② `useBeaconViews(sweep.beacons, sweep.matchTags, sweep.audits)` 入参仍对；③ `{...sweep} {...views} {...terms}` 的展开顺序未变。其余移动不算偏差。

---

## 10. 交付回报格式（每批）

```text
批次：N / 6
改动文件：（列出新增 + 修改的文件路径）
npx tsc --noEmit：exit 0 / 报错原文
npx tsc --noEmit --noUnusedLocals：报错集合是否恰为 §4.4 既有 1 条（列出全部报错）
web 测试：pass X / fail Y        （后端 3001 是否在跑：是/否）
本批 diff 摘要：
  - JSX：className 是否与原文件逐字一致（贴 2-3 个关键行）
  - useEffect 依赖数组：是否与原文件逐字一致（贴原文对照）
  - catch / finally 分支：清理范围是否未变（仅批 4 要求）
  - 残留 import：App.tsx 里是否还有本批搬走的符号（由 §4.4 兜住，确认报错集合只含既有的那 1 条）
遇到困难：（如有，说明哪一处无法纯搬运，不要自己临时改逻辑绕过）
App.tsx 当前行数：
```

六批全部完成后，再单独回报一次全量结果：

```text
web 120/120（后端在跑）、api 145/145、skill 40/40
两端 build 退出码
App.tsx 最终行数
git status（确认未提交）
```

---

## 11. 我会怎么验

1. **逐批读 diff**：确认只是搬运，没有"顺手优化"。重点看四类：
   - 残留/未用 import（tsconfig 里 `noUnusedLocals` 关着，默认 tsc 不报；由 §4.4 附加闸门机器兜底，review 时复核报错集合）；
   - `useEffect` 依赖数组是否被顺手"修好"或改名；
   - `catch` 分支的 `setState` 范围有没有被统一化；
   - 内联 setter 有没有被包装成新 handler。
2. **亲手跑**：每批 `npx tsc --noEmit` + `npx tsc --noEmit --noUnusedLocals` + `npm test`（先起后端 3001）；最终三端全量（web 120 + api 145 + skill 40）。
3. **手工真机验证**（SSR 覆盖不到的 10 条交互分支，**一条都不能省**）：
   1. 加一个关键词（含别名），列表刷新；
   2. 加一个已存在的关键词 → 冲突条出现 → 更新别名（核对"显示 N 个"= 实际写入 N 个）；
   3. 冲突条点"取消"；
   4. AI 生成别名（成功 + 后端不可达两种情况）；
   5. 立即巡检（按钮变"巡检中…"→ 回读快照）；
   6. 切换审核模型（自动重巡）→ 选"自定义模型 ID"→ 填 ID → 点"审核"；
   7. 切换巡检存储模式（memory / file / both），确认回读覆盖后下拉值正确；
   8. 触发一次 SSE 急报（或刷新页面看 `recent` 分支）；
   9. 筛选 + 排序后刷新页面，确认 URL 写回并回填；
   10. 展开全部理由 / 折叠全部；点"访问口令"按钮。
**v2.1 补充：两条难触发分支的前置条件**（不许以「没法测」跳过，这两条恰在测试盲区里）：

- 第 4 条「AI 生成别名 · 后端不可达」：先正常验证成功分支，再**临时停掉后端 3001**，点「AI 生成别名」确认出现「后端不可达」文案，验完**立即重启后端**（否则后续批次闸门会掉回 118/120）。
- 第 8 条「SSE 急报」：触发一次能产生新命中的巡检（必要时先添加一个必然命中的关键词），观察急报区实时出现；或刷新页面验证 `recent` 分支回填最近一条。

4. **对 11 个 SSR 测试逐个核对 className**（§8.7 的 8 个精确匹配类 + 1 个顺序断言）——这是本次最容易翻车的地方。

---

## 12. 复制给 Trae 的开场白

> 读 `specs/任务说明-Step26-App解耦重构.md`（v2.1）。
>
> 这是**纯搬运重构**：逻辑一行不改，只换文件位置。**先读 §2**——本次测试对要搬的代码几乎零覆盖，全绿不能当证据。
>
> **一次只做一批（共 6 批）**，每批跑三条闸门：
> `cd web && npx tsc --noEmit -p tsconfig.json` 必须 exit 0；
> `cd web && npx tsc --noEmit --noUnusedLocals -p tsconfig.json` 的报错必须恰为 §4.4 的既有 1 条（SweepFilteredHint 的 React 未用导入），任何新增即回退；
> `cd web && npm test` 必须 120/120（**前提是后端 3001 已启动，否则基线就是 118/120**）。
> 贴 diff + pass/fail 数字给我，我 Review 完才做下一批。六批一起做完我不验。
>
> 硬红线：不改任何测试（含 import）；不改任何 CSS；不改后端 `api/` 和 `skills/`；不新增依赖；不新建 `web/src/api/`；**不搬动任何已有文件**（3 个已有组件和 5 个纯函数文件都留在 `src/` 根）；组件里不许调 hook；不提交不推送。
>
> 11 个 SSR 测试锁着 className，其中 8 个是 `class="xxx"` 精确匹配（§8.7 有表），搬运时 JSX 结构、类名、元素顺序一个字都不能变。
>
> 顺序：批 1 types/constants → 批 2 抽 4 个组件（App 仍持有全部 state）→ 批 3 useProbe/useFlare/useAdminToken → 批 4 useSweepSnapshot（`loadSweep` 单独一批）→ 批 5 useBeaconViews → 批 6 useWatchTerms。
