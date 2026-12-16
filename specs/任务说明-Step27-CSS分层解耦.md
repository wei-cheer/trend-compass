# Step 27：CSS 分层解耦

> 版本：v1（2026-12-15）
> 性质：**纯搬运重构 + 两个坏变量修复**，不改视觉、不改布局、不改 className。
> 分工：Trae 写代码，我出方案、逐批验 diff、亲手跑闸门。

---

## 1. 目标

一句话：**换肤只改一个文件，加组件样式只动一个域文件。**

当前 `web/src/index.css` 917 行、132 个选择器块、343 处变量引用。它不是一个 CSS 文件，而是 23 个 Step 逐次追加的日志——按 `Step 17` / `Step 18` / `Step 20` 分段，找一个组件的样式要翻遍全文。

拆完后：

```
改配色         → 只动 styles/tokens.css
改烽火急报样式 → 只动 styles/flare.css
加新组件样式   → 新建 styles/xxx.css + index.css 加一行 @import
```

**视觉零变化是硬约束。** 本步不做水墨换肤、不改双栏布局——那些是后面的 Step。本步只把现有样式按域归位，让那时的改造只动一处。

---

## 2. 现状实测（我亲手扫的，不靠转述）

| 项 | 实测值 |
|---|---:|
| 文件行数 | 917 |
| 选择器块数 | 132 |
| `:root` 定义变量 | 32 |
| 变量引用种类 / 总次数 | 33 / 343 |
| **引用但未定义** | **`--font-serif`、`--ink`** |
| 定义但未引用 | `--cinnabar-active` |
| hex 颜色 | 12 处，**全部在 `:root` 内** |
| rgb/rgba | 1 处（`--shadow-card`） |
| `@media` | 2 个（在文件中间，不在末尾） |
| 历史追加标记 | Step 17 / 18 / 20 |
| CSS 入口 | `src/main.tsx:4` 一处 `import './index.css'` |
| 测试对 CSS 的依赖 | **零**（`style-contract.test.tsx` 只锁 className，不读颜色） |

**修正一个此前的误判**：我之前说"配色变量集中但有散落硬编码颜色"——实测正文里硬编码颜色是 **0**。颜色解耦其实已经做得好，不用修。真正的问题是下面四条。

### 2.1 两个坏变量（真 bug，本步必须修）

| 位置 | 写法 | 后果 | 修法（零视觉变化） |
|---|---|---|---|
| L114 `.flare-alert__title` | `font-family: var(--font-serif)` | `--font-serif` 不存在，声明失效，继承 body 的 `--font-family` | 改 `var(--font-family)`。渲染结果一模一样 |
| L880 `.watchterm-board__conflict-text` | `color: var(--ink)` | `--ink` 不存在，声明失效，继承到 body 的 `--paper`（浅米色） | 改 `var(--paper)`。**不要改成 `--ink-bg`**——冲突条底是暗色，深黑字会看不清；当前浅米字反而是对的，只是写法是幽灵引用 |

这两处浏览器目前靠"变量失效 → 继承"兜住了，表面没坏。但换肤时改变量的人会以为它们生效，改了却没反应——必须在拆分层时一并修掉，并加闸门防复发。

### 2.2 变量命名是"颜色名"，不是"语义"

`--gold` 同时承担：标题色、强调色、按钮底色、边框色、提示色、冲突条底色。`--paper` 同时是正文色和占位符色。换肤时看到 `--gold` 不知道该不该改——**色彩意图和用途绑死在一个名字上**。

本步不重命名（343 处引用全改风险太大），改为在 `tokens.css` 里按用途重新分组并写清注释，让换肤的人看得懂每个变量管什么。语义别名层列为可选后续，不在本步做。

### 2.3 组织顺序是"按 Step 追加"

`Step 17` toolbar 在 L655、`Step 18` 徽章在 L735、`Step 20` 冲突条在 L864，各自插在文件尾部。同一域的样式（比如关键词表单 L346 和关键词冲突条 L864）隔了 500 行。

### 2.4 尺寸/动效魔法数字散落

`3px` / `4px` 边框宽、`0.08em` 字距、`0.4` / `0.5` / `0.6` 透明度、`0.15s ease` 过渡、`1.2s` 脉冲——这些没走变量。**本步只归拢，不改值**；归拢到 `tokens.css` 的"尺寸与动效"分组，用新变量替换原字面量，视觉完全一致。若 Trae 判断某处归拢会动到层叠结果，跳过并在回报里说明，不强求。

---

## 3. 目标结构

```
web/src/
├── main.tsx                      # 一个字不动（仍 import './index.css'）
├── index.css                     # 变成纯入口：11 行 @import，零声明
└── styles/
    ├── tokens.css                # :root 全部变量（唯一换肤入口）
    ├── base.css                  # reset / body / .compass / header / 口令按钮
    ├── flare.css                 # 烽火急报
    ├── probe.css                 # 探针三态 + @keyframes probe-pulse
    ├── beacon.css                # 热点列表 / 卡片 / 匹配标签
    ├── watchterm.css             # 关键词表单 / 列表项
    ├── panels.css                # 巡检设置 / 审核模型 / AI 判定
    ├── toolbar.css               # 筛选排序工具栏（原 Step 17 段）
    ├── badges.css                # 徽章 / 理由折叠 / 一键展开（原 Step 18 段）
    ├── conflict.css              # 别名冲突条（原 Step 20 段）
    ├── responsive.css            # 两个 @media，**放最后**
    └── check-css-vars.mjs        # 变量完整性闸门（零依赖 node 脚本）
```

`index.css` 的 `@import` 顺序**必须**是上面文件列表的顺序（tokens → base → … → responsive）。Vite 8 会把 `@import` 内联进同一个 CSS chunk，构建产物行为不变。

> **关于 `@media` 位置**：原来在 L641-653（文件中间），拆后移到末尾。已核过后续段落（toolbar / badges / conflict）没有与那两个 media 规则重名的选择器，层叠结果不变。如果 Trae 发现任何重名，立即停手回报，不许自行调整 media 位置。

---

## 4. 搬运对照表（原行号 → 目标文件）

行号是**改动前**的快照，只作定位参考；**以内容为准**，不许按行号硬切。

| 原行号 | 内容 | 目标文件 |
|---|---|---|
| 1-41 | `:root` 全部变量 | `tokens.css` |
| 43-99 | reset、body、`.compass`、header、口令按钮 | `base.css` |
| 101-174 | `.flare-alert*` | `flare.css` |
| 176-257 | `.probe-card*`、`@keyframes probe-pulse` | `probe.css` |
| 259-331 | `.beacon-board`、`.beacon-card`、`.beacon-match-tag` | `beacon.css` |
| 333-492 | `.watchterm-board*`、`.watchterm-form*`、`.watchterm-item*` | `watchterm.css` |
| 494-639 | `.sweep-panel*`、`.audit-panel*`、`.beacon-audit*` | `panels.css` |
| 641-653 | 两个 `@media` | `responsive.css` |
| 655-733 | `.beacon-toolbar*`（Step 17） | `toolbar.css` |
| 735-862 | `.beacon-card__badges`、`.beacon-badge*`、`.beacon-board__actions`（Step 18） | `badges.css` |
| 864-917 | `.watchterm-board__conflict*`（Step 20） | `conflict.css` |

---

## 5. 闸门脚本 `check-css-vars.mjs`

放在 `web/src/styles/` 下（与 11 个 css 同目录），零依赖，用 `node:fs` + 正则；入口文件用 `new URL('../index.css', import.meta.url)` 定位，不要依赖 `process.cwd()`：

1. 扫描 `index.css` 按 `@import` 顺序列出的每个文件；
2. 收集所有 `--xxx:` 定义；
3. 收集所有 `var(--xxx` 引用（若带 fallback 如 `var(--x, red)` 也要识别，本仓库当前没有）；
4. 输出「引用但未定义」和「定义但未引用」两个差集；
5. **存在未定义变量时 `process.exit(1)`**，否则 exit 0。

修完两个坏变量后，预期输出：未定义 0、未引用 1（`--cinnabar-active`，允许）。

> 这个脚本是本步最重要的闸门。SSR 测试锁不住 CSS，没有它，坏变量下次还会溜进来。

---

## 6. 批次与验收（每批跑一次，绿了才做下一批）

### 批 1 — tokens.css + 入口改造

- 把 `:root` 整块搬到 `styles/tokens.css`，**变量值一个字不改**，只按用途重分组 + 补注释（颜色 / 字体 / 间距 / 圆角阴影 / 尺寸动效）。
- `index.css` 改成只含 `@import './styles/tokens.css';`（本批先只引这一个）。
- `main.tsx` 不动。
- **验**：`npm run build` exit 0；`node src/styles/check-css-vars.mjs`（在 `web/` 下）报未定义 2（两个坏变量，本批不改）；web 120/120（先起 3001）。

### 批 2 — 按域搬 10 个样式文件

- 按 §4 对照表逐文件搬，**声明逐字不改**（除了两个坏变量修复）。
- 本批一次性修掉 `var(--font-serif)` → `var(--font-family)`、`var(--ink)` → `var(--paper)`。
- `index.css` 补齐 11 条 `@import`。
- **验**：`node src/styles/check-css-vars.mjs`（在 `web/` 下）未定义 0；选择器总数仍 132；`npm run build` exit 0；web 120/120。

### 批 3 — 拼接比对 + 视觉复核

- **拼接比对**：写一条临时 node 命令，按 `@import` 顺序把 `styles/*.css` 拼回一个字符串，与 `git show HEAD:web/src/index.css` 原文 diff。允许的差异**只有**：① 两个坏变量名替换；② 注释增删；③ 空白/换行。任何选择器、属性、值的差异都是搬运错误，必须回退定位。
- **视觉复核**：起服务，逐页截图对比改造前后（口令条 / 烽火急报 / 探针三态 / 卡片展开 / 关键词冲突条），我看截图拍板。
- **验**：两道 tsc 闸门（预期仍只有 `SweepFilteredHint.tsx` 那条既有 TS6133）；web 120/120；拼接 diff 干净。

---

## 7. 硬边界（违反即退回）

1. **不改视觉**：任何颜色值、间距值、边框宽度、字号、动画时长都不许变（两个坏变量除外，且修法已指定）。
2. **不改任何 TSX / TS 文件**，包括 `main.tsx` 的 import 行——入口文件名仍是 `index.css`。
3. **不改任何测试**（含 import），不新增测试文件——本步闸门是脚本 + 截图，不进 node:test 套件。
4. **不改 `api/` 和 `skills/`**。
5. **不引第三方依赖**（postcss 插件、CSS 模块、Tailwind 一律不要）。
6. **不动 Step 26 批 5/6 的任何文件**（`App.tsx`、`state/`、`components/`）——本步与它们并行不冲突，谁都别碰对方。
7. **不提交**。

---

## 8. 验收清单（我逐项亲手验）

- [ ] `node web/src/styles/check-css-vars.mjs`（仓库根目录跑，或 `web/` 下跑 `node src/styles/check-css-vars.mjs`）→ 未定义变量 **0**、定义未引用仅 `--cinnabar-active`
- 拆分后各文件选择器块数累加 = **132**，与改前守恒
- 按 `@import` 顺序拼接后的文本与 `git HEAD:web/src/index.css` 逐字对比，差异仅限 §2.1 两处修复 + 注释/空白
- `npm run build` exit 0
- `tsc --noEmit` exit 0；`--noUnusedLocals` 只有既有那条 TS6133
- web **120/120**（先起后端 3001）
- 视觉截图逐页对比无差异
- `git status` 里没有 TSX / 测试 / api / skills 的改动

---

## 9. 复制给 Trae

> 读 `specs/任务说明-Step27-CSS分层解耦.md`。这是纯搬运重构：视觉零变化，只把 917 行 index.css 按域拆成 11 个文件放在 `web/src/styles/`，原 `index.css` 变成纯 `@import` 入口，`main.tsx` 一个字不动。
>
> **一次一批**，每批贴 diff + 闸门输出给我 Review，绿了再做下一批。
>
> 三个必须逐字守住的点：
> 1. 变量值、选择器名、声明顺序不许改；`var(--font-serif)` 改 `var(--font-family)`、`var(--ink)` 改 `var(--paper)` 是本步唯一允许的两处文本改动。
> 2. `@media` 两个块移到 `responsive.css` 放最后；若发现后续段落有重名选择器，停手回报。
> 3. `check-css-vars.mjs` 零依赖，未定义变量时必须 exit 1。
>
> 硬红线：不改 TSX/测试/api/skills、不引依赖、不提交。批 3 要做"按 @import 顺序拼回原文逐字 diff"和截图对比，差异只允许注释与空白。

---

## 10. 我做的事

1. 逐批读 diff，重点核变量值、选择器、声明顺序三样有没有被"顺手优化"。
2. 亲手跑闸门脚本、两道 tsc、web 全量测试、`npm run build`。
3. 起服务用浏览器截图对比改造前后（CSS 不进 SSR，测试锁不住，必须人工验）。
4. 验完连同批 5/6 一起提交推送，或按你发话单独提交。
