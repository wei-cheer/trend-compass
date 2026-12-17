# Step 28：界面换肤与双栏外壳（淡墨 · 宣白 · 侧栏 + 内容区）

> 版本：v1（2026-12-16）
> 前提：Step 27 CSS 分层已完成（11 个域文件 + `check-css-vars.mjs` 闸门）。
> 性质：**只改外观与外壳结构，不改任何功能行为**：筛选 / 排序 / 表单 / 巡检 / 口令 / SSE 全部保持原样。
> 分工：Trae 写代码，我出方案、逐批验 diff、亲手跑闸门与截图复核。

---

## 1. 目标

当前 `web/` 仍是旧深色墨底界面（`.compass` 单列 720px）。本次把它换成已定稿的「淡墨 + 宣白 + 双栏」：

1. **配色**：冷白宣纸底（**不用偏黄米色**，此前被否过），正文墨色，朱砂 `#A63A2A` 做唯一强调色；卡片纯白，细线描边，极轻阴影。
2. **水墨元素**：用 `specs/design/ink-mountain.png` 作为页面右下角的写实水墨底纹，**透明度 0.10–0.12**，只在卡片外的留白处可见；文字区必须是纯白卡片，底纹不压字。
3. **双栏外壳**：宽屏左侧固定 200–220px 侧栏（印章「罗」+ 品牌名 + 锚点导航 + 底部「访问口令」），右侧内容区上下排列现有四个板块。
4. **风格参考**：`specs/design/ui-preview.html`。**只借它的配色、字体气质与侧栏样式**；其中的「对话」输入框、信息源、多组导航项是后续 Step 25 Agent 的形态，**本步不实现、不放空壳假入口**。
5. 响应式：窄屏（≤ 900px）侧栏收成顶部条，内容区单列，不允许横向滚动。

**非目标**：不新增功能、不改文案（除侧栏导航标签）、不接路由、不改后端、不加依赖、不改 `skills/`。

---

## 2. 现状与基线（实现前先核对）

| 项 | 当前值 |
|---|---|
| 入口 | `web/src/index.css` 仅 11 条 `@import`；样式在 `web/src/styles/*.css` |
| 主容器 | `App.tsx`：`<main className="compass">` 内顺序渲染 `FlareAlert` → `ProbeCard` → `BeaconBoard` → `WatchTermBoard` |
| 布局 | `base.css`：`.compass { max-width: 720px; margin: 0 auto; padding: 48px 32px; }` 单列 |
| 颜色 | 全在 `tokens.css`（32 个变量，深色底 `#161311`）；域文件无硬编码 hex |
| 变反色用法 | `--ink-bg` 同时是页面底色与「金底/红底按钮上的文字色」（`conflict.css:38`、`panels.css:32`、`toolbar.css:38`、`watchterm.css:52` 的 `color: var(--ink-bg)`）——翻转明暗后仍然成立 |
| 测试约束 | `web/tests` 120 条；`style-contract.test.tsx` 只锁 class 钩子（`compass`、`compass__subtitle`、`probe-card` 等），**不能改这些类名** |
| 图片资产 | `specs/design/ink-mountain.png`（**已入库**，commit `fe9bba0`，3.1MB；同目录 `水墨山水.png`/`.miora` 是未跟踪的中文名副本与画布临时文件，忽略即可） |
| 变量闸门 | `node web/src/styles/check-css-vars.mjs`（或 `web/` 下 `node src/styles/check-css-vars.mjs`），未定义变量必须 exit 1 |

> 前置已冻结：Step 27 的拼接比对与视觉等价验收已在 `91ce35b` 验收时完成（按 `@import` 拼接 745 行 vs 拆分前 `91ce35b^` 原文，仅 2 处变量修复）；若任何人要复跑该比对，请对照 `git show 91ce35b^:web/src/index.css`，不要用 `HEAD`（`HEAD` 已含拆分）。本步开始后不要把 Step 28 的换肤差异算进 Step 27 的比对里。

> 注意：`web/src/styles/check-css-vars.mjs` 会递归扫全部 `@import` 的 CSS；新增变量必须在 `tokens.css` 定义且被使用或接受「定义未引用」提示，但**不要留未定义引用**。

---

## 3. 目标配色与令牌（批 1）

在 `web/src/styles/tokens.css` 调整变量值（保留变量名不变，域文件继续引用）：

| 变量 | 新值（参考） | 用途 |
|---|---|---|
| `--ink-bg` | `#F5F5F3` | 页面底（冷灰白，不带黄）；也是反色按钮文字色 |
| `--ink-surface` | `#FFFFFF` | 卡片 / 面板 / 输入框底（纯白） |
| `--ink-line` | `#E4E1DB` | 描边、分隔线 |
| `--cinnabar` | `#A63A2A` | 主强调：印章、标题竖线、烽火、主按钮 |
| `--cinnabar-hover` | `#BF4A36` | 悬停 |
| `--cinnabar-active` | `#8A2E20` | 按下（本月仍未引用可留） |
| `--gold` | `#8A6B3F` | 次强调：标题字、次按钮底、描边（深一点保证白底可读） |
| `--paper` | `#1D1B18` | 正文墨色；也是占位符与冲突条文字色 |
| `--paper-dim` | `#6E685E` | 次要文字 / 说明 |
| `--celadon` | `#3F7A62` | 正向状态 |
| `--warn` | `#A96A1F` | 加载 / 警告 |
| `--danger` | `#A83226` | 危险 |
| `--shadow-card` | `0 2px 12px rgba(30, 25, 20, 0.06)` | 极轻阴影 |

- 字体栈 `--font-family` 保持原样（Songti SC / SimSun / Noto Serif SC / Georgia 衬线）。
- 字号可保持现有层级；如需微调仅在 `tokens.css` 改值，不改名称。
- 颜色以外的令牌（间距、圆角）**原则上不动**；若为宣白卡片调圆角（如 `--radius-md: 6px`、`--radius-sm: 3px`）可接受，但需在回报中列出。

### 3.1 水墨底纹（`base.css`）

- 把 `specs/design/ink-mountain.png` 复制到 `web/public/ink-mountain.png`（Vite 会原样出到 `dist/ink-mountain.png`，单端口同源部署可用 `/ink-mountain.png` 访问）。
- 用固定伪元素铺底，不占布局、不挡点击：
  ```css
  body::before {
    content: '';
    position: fixed;
    inset: 0;
    background: url('/ink-mountain.png') right -60px bottom -40px / min(560px, 60vw) no-repeat;
    opacity: 0.12;
    pointer-events: none;
    z-index: 0;
  }
  #root { position: relative; z-index: 1; }
  ```
- `body` 背景用 `var(--ink-bg)`；所有卡片/面板必须有不透明纯白底（`--ink-surface`），保证底纹只在留白可见、不压字。
- 若底纹在移动端或宽屏过重/裁切难看，可调位置与尺寸，但透明度不许超过 0.12。

---

## 4. 双栏外壳（批 2）

### 4.1 DOM 结构（只动 `App.tsx`）

保留 `<main className="compass">` 作为根（测试锁 `class="compass"`），内部改为两栏：

```
main.compass
├── aside.compass__sidebar
│   ├── .compass__brand        （印章 .compass__seal「罗」 + 品牌名 .compass__brand-name「热点罗盘」+ 副标 .compass__brand-sub「三国热点 Agent」）
│   ├── nav.compass__nav       （aria-label="板块导航"）
│   │   ├── a.compass__nav-item href="#section-flare"    烽火急报
│   │   ├── a.compass__nav-item href="#section-beacons"  热点列表
│   │   └── a.compass__nav-item href="#section-terms"    关键词
│   └── button.compass__token  （访问口令，保留原 className 与 onClick）
└── div.compass__content
    ├── header.compass__header（title + subtitle，保留原类名）
    ├── div#section-flare.compass__section      → FlareAlert
    ├── div#section-probe.compass__section      → ProbeCard
    ├── div#section-beacons.compass__section    → BeaconBoard
    └── div#section-terms.compass__section      → WatchTermBoard
```

- 侧栏导航**只放现有四个板块**；不要放「对话」「信息源」等 Step 25 才有实际功能的入口。
- 锚点跳转用原生 `href="#..."` + `html { scroll-behavior: smooth; }`；不要引入路由。
- 现有组件（`FlareAlert` / `ProbeCard` / `BeaconBoard` / `WatchTermBoard`）**文件内部不改**；`App.tsx` 只负责包壳与新增侧栏。`App` 的 hooks 调用与传参一字不动。
- `.compass__token` 从 header 移到侧栏底部，文案仍是「访问口令」；移动后 `useAdminToken().handleAdminToken` 点击行为不变。

### 4.2 布局 CSS

- `base.css`：`.compass { max-width: 1180px; margin: 0 auto; padding: var(--space-6) var(--space-8); display: grid; grid-template-columns: 208px minmax(0, 1fr); gap: var(--space-8); align-items: start; }`
- 侧栏：白底或半透明白（必须让底纹不干扰文字），右边细线 `--ink-line`；桌面端 `position: sticky; top: var(--space-6);` 高度自适应。
- 内容区：`.compass__content { display: flex; flex-direction: column; gap: var(--space-6); min-width: 0; }`（`min-width: 0` 防宽表格/长串撑破）。
- 品牌印章：约 34px 方形，`background: var(--cinnabar)`，白字「罗」，圆角 `--radius-sm`；品牌名 16px 字距略宽；副标 11–12px `--paper-dim`。
- 导航项：14px，左侧 3px 透明竖条做激活态（可用 `:hover`/`:focus-visible` 变朱砂）；纯锚点不做滚动监听激活，避免写 JS。
- 口令按钮：侧栏底部 `margin-top: auto`，低调描边样式，沿用现有 hover。
- `responsive.css`：`@media (max-width: 900px)` 内 `.compass` 改单列 `grid-template-columns: 1fr`，侧栏改横向顶栏（品牌 + 导航横排/可换行，口令按钮不必 sticky）；`@media (max-width: 375px)` 保留现有内边距收窄。**原有 `prefers-reduced-motion` 块不许删**。

---

## 5. 各域样式适配（批 3）

tokens 翻转后域文件大部分自动变浅色，但需逐文件检查深色假设并微调（只改 CSS，不改类名、不加结构）：

- `base.css`：标题竖线、副标题、口令按钮在浅底下的颜色/描边；`body::before` 底纹。
- `flare.css`：白卡片 + 朱砂左粗边；急报列表时间/元信息对比度。
- `probe.css`：白卡片；三态（loading/done/error）在浅底下文字与圆点颜色仍清晰；`@keyframes` 不动。
- `beacon.css` / `badges.css` / `toolbar.css`：卡片白底细分隔线；徽章浅色填充 + 深色字要读得清（避免浅底浅字）；按钮/标签 hover 态。
- `panels.css`：巡检设置、审核模型输入框白底、细描边、focus 环明显。
- `watchterm.css` / `conflict.css`：关键词列表项、表单输入、冲突条（暗底反色按钮上的 `color: var(--ink-bg)` 翻转后应为浅字配深金底，确认对比度）。
- 所有交互控件（select/input/button）在浅色下的 `:focus-visible` 要可见。
- 不允许改布局尺寸以外的功能行为；不允许新增 `@import` 之外的资源引用；不得引入任何 CSS 框架/依赖。

---

## 6. 测试与闸门

### 6.1 新增 1 个测试文件（红→绿）

`web/tests/app-shell.test.tsx`（用 `renderToString`，不依赖浏览器；现有测试一条不改）：

1. `App 渲染出双栏外壳：侧栏品牌「罗」「热点罗盘」与内容区都在`——断言 `class="compass__sidebar"`、`class="compass__seal"`、`class="compass__content"` 存在。
2. `侧栏导航锚点均有对应目标 id`——断言三个 `href="#section-flare"` / `#section-beacons` / `#section-terms` 与 `id="section-flare"` / `section-beacons` / `section-terms` 成对存在。
3. `原有关键类名钩子未丢`——`class="compass"`、`class="compass__subtitle"`、`class="compass__token"`、`class="beacon-board"`、`class="watchterm-board"`、`class="flare-alert"`、`class="probe-card` 仍存在。

> 新测试先写、先跑红（`ERR_ASSERTION`），再实现批 2 变绿；不改既有 120 条测试。

### 6.2 每批必跑闸门

```bash
# 在 web/ 下
node src/styles/check-css-vars.mjs   # 未定义变量必须 0
npm run build                        # exit 0
npm test                             # 既有 120 条 + 新增 3 条 = 123 全绿（需 api 3001 在跑）
```

另：`npx tsc --noEmit` 只允许既有那条 `SweepFilteredHint.tsx` TS6133（若仍存在）。

---

## 7. 批次与验收

### 批 1 — 资产 + 令牌换肤
- 复制 `web/public/ink-mountain.png`；改 `tokens.css` 为第 3 节浅色值；`base.css` 加底纹伪元素与浅色基础样式（**先不动双栏结构**）。
- 验：变量闸门 0 未定义；build 通过；web 120/120；贴出 `tokens.css` 全文与 build CSS 体积。
- 视觉预期：单列布局不变，页面从黑底变冷白底 + 右下淡墨 + 白卡片。

### 批 2 — 双栏外壳
- 先加 `web/tests/app-shell.test.tsx` 跑红，再改 `App.tsx` 与 `base.css` / `responsive.css` 完成侧栏 + 内容区。
- 验：新测试 3 条由红转绿，总计 123/123；build exit 0；变量闸门 0；窄屏无横向滚动。
- 贴出 `App.tsx` 全文（应仍很短）。

### 批 3 — 各域适配与收尾
- 逐文件检查调整第 5 节各域样式；跑完所有闸门。
- 交付：全量 123/123、两宽度截图（桌面 1280、手机 390，截图可由验收方补拍）。

---

## 8. 硬边界（违反即退回）

1. **不改任何业务行为**：hooks、fetch、筛选、排序、表单提交、别名合并、口令、SSE 逻辑一行不动。
2. **不改既有 120 条测试**；只新增 `app-shell.test.tsx`。
3. **保留全部既有 className 钩子**（尤其 `compass`、`compass__subtitle`、`compass__token`、各板块根 class）。
4. **不碰 `api/`、`skills/`**；不改 `web/package.json` 依赖。
5. **不复制 preview 的假功能**（对话输入框、信息源入口等）。
6. 底纹透明度 ≤ 0.12；不使用偏黄宣纸底色。
7. 不提交、不推送，等人工验收。

---

## 9. 我给 Trae 的话术（沿用）

> 读 `specs/任务说明-Step28-界面换肤与双栏外壳.md`，按 §7 分 3 批做，每批贴 diff + 闸门输出，我确认绿了再下一批。批 2 先写 `web/tests/app-shell.test.tsx` 跑红再加侧栏结构。硬边界照 §8：业务逻辑与既有 120 条测试一字不动、className 钩子不许丢、不碰 api/skills、不加依赖、不提交。

---

## 10. 验收记录（2026-12-17，三批均通过）

- **批 1**：tokens 翻浅色、底纹 0.12、`web/public/ink-mountain.png` 与 `specs/design` 原件 SHA256 一致；闸门 0 未定义、build exit 0、web 120/120。
- **批 2**：`App.tsx` 双栏壳 + `app-shell.test.tsx` 3 条（先红后绿）；123/123、build 16.40 kB、闸门 0、`tsc --noUnusedLocals` 仅既有 `SweepFilteredHint.tsx` TS6133。CDP 精确视口实测 390 宽 `scrollWidth === clientWidth`（无横向溢出），1280/390 截图复核通过。
- **批 3**：11 处浅底适配（5 文件）；123/123、build 16.53 kB、闸门 0、tsc 同前。`var(--ink-bg)` 全仓仅剩 `body` 页面底色；无残留 `outline: none`。
- **裁决**：
  1. 探针 loading 态 `--warn` 4.40:1（差 AA 线 0.1）：**不改**，记为已知；为 0.1 动全局 token 定稿值不划算。
  2. 冲突条「取消」按钮 gold ≈4.4:1：**不改**，次要操作且另有金边；Step 29 重做该区块时一并处理。
  3. 金底按钮 hover 由 `brightness(1.08)` 改 `0.92`（压暗）：**认可**，浅底上的正确方向。
- **遗留（进入 Step 29）**：四个板块组件外观仍是旧皮肤结构（Step 28 只换肤 + 搭外壳），组件级 UI 改版另开 Step 29。
