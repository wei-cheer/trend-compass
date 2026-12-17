# 任务说明 · Step 29 组件 UI 改版（淡墨 · 宣白 · 宣红）

> 视觉基准：`specs/design/step29-preview.html`（2026-12-17 预览稿，1280 / 390 已核）。
> 本步只做「四个板块的外观重做 + 极少量 JSX 结构调整」；不改功能、不改文案、不改既有测试。

---

## 1. 背景与目标

Step 28 完成了「换肤 + 双栏外壳」，但四个板块（烽火急报 / 探针 / 热点列表 / 关键词）仍是旧皮肤：
一卡一框 + 朱砂粗左边 + 金底反色按钮 + 描边徽章。本步把它们整体重做成预览稿的形态：

| 板块 | 现状（Step 28 后） | Step 29 目标 |
|---|---|---|
| 页头 | 朱砂左竖线 + 金色粗标题 | 小字 eyebrow + 26px 墨色标题（无竖线） |
| 侧栏 | 白底 + 右侧竖线，导航左 3px 竖线 | 竖幅宣纸卡片（圆角 14px）+ 分组小标「工作台」+ hover 淡底 |
| 烽火急报 | 朱砂边框 + 朱砂 4px 左边 | 白卡片 + 细线；19px 大标题 + 青瓷色判定行 + 细线分隔历史 |
| 探针 | 96px 大卡片 + 三态粗边 | 40px 细状态条：小圆点（在线带光晕）+ 单行文字 |
| 巡检 / 审核模型 | 两块独立带左边金线的面板，审核面板在工具栏下面 | 上下贴合的一块两行控制区（上：巡检存储/立即巡检/上次巡检；下：审核模型/提示），审核面板移到巡检面板正下方 |
| 排序 + 筛选 | 方框按钮 + 金底选中 | 文字 tab（选中朱砂字 + 下划条）；筛选控件 30px 高白底圆角 |
| 热点卡片 | 一卡一框一阴影 | 一整张白纸列表：细分隔线分行、首尾圆角、hover 淡底 |
| 徽章 / 命中标签 | 描边、透明底 | 胶囊：浅底深字（真实=青瓷、存疑=朱砂、未判定=虚线灰框、命中=淡朱砂） |
| 审核理由 | 左金线引文 | 淡暖底 + 左 2px 金线圆角块；展开/收起为朱砂文字按钮 |
| 关键词 | 一卡一框 + 金底按钮 | 表单轻卡片 + 朱砂实心「添加」；清单同款白纸列表；停用项减淡 + 删除线 |
| 冲突条 | 12% 金调底 | 淡朱砂提示条；确认=朱砂实心，取消=文字按钮 |
| 章节标 | 各自为政（金/红标题） | 统一：朱砂 3px 短竖条 + 15px 标题 + 细横线延伸（急报标题为朱砂色） |

> 预览稿里的「AI 判定 / 重要 / 相关度 / 理由 / 命中词」是示例审核数据；实机无 AI key 时卡片为「未判定 / 无理由」，属正常，不算 bug。

### 1.1 不在本步范围

- 不加任何新功能（预览稿里没有「对话输入框」「信息源面板」，不要搭空壳）
- 不碰 Step 24 / Step 25 相关代码，不改信息源接线
- 不改业务 hooks、筛选/排序逻辑、表单提交、冲突处理、SSE

---

## 2. 令牌：`web/src/styles/tokens.css` 新增 + 改 2 个圆角值 + 批 3 收尾清理零引用旧令牌

**旧 32 个变量名在批 1、2 期间不改名、不删**（批 3 收尾时按闸门报告清理零引用旧令牌，见 §6 批 3）；增改如下：

### 2.1 新增（12 个）

| 变量 | 值 | 主要用途 |
|---|---|---|
| `--ink-line-soft` | `#EFECE7` | 列表行分隔线、章节标横线、面板内部横线 |
| `--paper-soft` | `#4A463F` | 输入框文字、理由正文、急报历史链接、探针在线文字 |
| `--paper-faint` | `#8C867B` | 标签/时间/元信息文字、次要按钮文字 |
| `--paper-ghost` | `#A39D93` | 占位符、模型名、品牌副标、极次要文字、输入框 hover 边 |
| `--surface-hover` | `#FAF9F6` | 卡片 hover 底、导航 hover 底、排序 hover 底、理由块底 |
| `--cinnabar-bg` | `#FBF1EE` | 徽章/分类/命中标签/冲突条/删除 hover 的淡朱砂底 |
| `--cinnabar-line` | `#EBD3CC` | 冲突条描边、次按钮 hover 边 |
| `--gold-bg` | `#F7F2E9` | 「重要：高」徽章底 |
| `--celadon-bg` | `#EEF4F0` | 「AI 判定：真实」「重要：中」徽章底 |
| `--celadon-deep` | `#2F6B54` | 青瓷底上的深青文字（徽章/判定） |
| `--neutral-bg` | `#F3F1ED` | 相关度/低/来源/降级 徽章与标签底 |
| `--radius-pill` | `999px` | 所有胶囊徽章与标签 |

### 2.2 改值（2 个）

| 变量 | 旧值 | 新值 | 影响 |
|---|---|---|---|
| `--radius-sm` | `2px` | `6px` | 所有控件（按钮/输入框/下拉）圆角统一变大 |
| `--radius-md` | `4px` | `12px` | 面板/卡片/侧栏圆角统一变大 |

`--shadow-card` 保留，仅用于 `.flare-alert`；`--cinnabar-active` 本步开始被使用（朱砂实心按钮 hover）；`--cinnabar-hover` 保留不动（若无引用仅是闸门提示，无害）。

### 2.3 预览稿变量名 → 正式令牌映射（实现时按此替换，**不要新增别的变量名**）

| 预览稿 | 正式写法 |
|---|---|
| `--surface` | `var(--ink-surface)` |
| `--line` | `var(--ink-line)` |
| `--line-soft` | `var(--ink-line-soft)` |
| `--cinnabar-dark` | `var(--cinnabar-active)` |
| `--radius` | `var(--radius-md)` |
| `#fff`（按钮/印章文字） | `var(--ink-surface)` |
| `#ECEAE5` / `#EDEAE4` | `var(--ink-line)` |
| `#F7F6F2` / `#FCFBF9` / `#FCFBF8` | `var(--surface-hover)` |
| `#3F3A33` / `#4A463F` | `var(--paper-soft)` |
| `#2F6B54` | `var(--celadon-deep)` |
| `#8E3B2C` | `var(--cinnabar)` |
| `#FBF4F2` / `#FBEFEC` | `var(--cinnabar-bg)` |
| `#CFCBC2` / `#D8D4CC` / `#B8B2A6` | `var(--paper-ghost)`（虚线边用 `var(--ink-line)`） |
| `#9A948A` | `var(--paper-faint)` |
| `var(--danger, #A83226)` | `var(--danger)` |

允许保留的字面量：少量 `rgba(…)` 阴影/光晕（`166,58,42` 焦点光晕、`63,122,98` 在线光晕、`30,25,20` 卡片阴影）与 `transparent`。

### 2.4 字号与间距

预览稿字号/行距/局部内边距直接用 px（旧 `--fs-*` / `--space-*` 刻度太粗，不再强套）；`body` 改 `font-size: 15px; line-height: 1.65`。

**铁律**：任何 CSS 文件里新增的 `var(--x)` 必须在 `tokens.css` 有定义，否则闸门 `exit 1`。

---

## 3. JSX 改动：仅 2 个文件、3 处

### 3.1 `web/src/App.tsx`（+2 个元素，hooks / 解构 / 传参一字不动）

1. `<header className="compass__header">` 内、`<h1 className="compass__title">` **之前**加：
   ```tsx
   <div className="compass__eyebrow">TREND COMPASS · 三国热点聚合</div>
   ```
2. 侧栏 `.compass__brand` 之后、`<nav className="compass__nav">` **之前**加：
   ```tsx
   <div className="compass__nav-group">工作台</div>
   ```
3. 其余不动。新元素用**单类名**（测试按 `class="xxx"` 字面匹配）。

### 3.2 `web/src/components/BeaconBoard.tsx`（移动 1 块，内容不改）

把 `.audit-panel` 整块（`<div className="audit-panel">…</div>`，含 label / select / 自定义 input+button 条件块 / current / hint）
**从 `.beacon-board__actions` 之后原样移到 `.sweep-panel` 之后、`.beacon-toolbar` 之前**。

移动后 DOM 顺序：

```
beacon-board__title → sweep-panel → audit-panel → beacon-toolbar → beacon-board__actions → hints → beacon-card×N
```

- **只移动，不复制**：文件里 `.audit-panel` 只能出现一次。
- 内部 JSX、条件判断、onChange/onClick、文案一字不改。

### 3.3 其余组件文件不打开

`FlareAlert.tsx`、`ProbeCard.tsx`、`BeaconCard.tsx`、`WatchTermBoard.tsx`、`AliasConflictBar.tsx`、`SweepFilteredHint.tsx`、`state/*` 全部不动。

---

## 4. CSS 分工（`index.css` 的 11 条 `@import` 与顺序不动）

以预览稿对应选择器为准，按下列文件落到对应域；只列「本文件负责什么」与要点，细节照预览稿。

### 4.1 `base.css`
- `body` 字号/行距按 §2.4；底纹 `body::before` 与 `#root` 不动。
- `.compass`：`padding: 24px 32px 56px`，grid/列宽/gap 维持 `208px minmax(0, 1fr)`、`32px`。
- `.compass__sidebar`：白 / 94% 白底、`1px solid var(--ink-line)`、`border-radius: 14px`、`padding: 22px 14px 16px`、`min-height: calc(100vh - 48px)`、`gap: 0`、桌面 `sticky top: 24px`。
- `.compass__brand` / `.compass__seal`（32px 方块、`border-radius: 5px`（按预览稿字面）、字 17px、白字用 `var(--ink-surface)`）/ `.compass__brand-name`（15px / 500 / 字距 .12em）/ `.compass__brand-sub`（11px、`padding-left: 42px`、`margin-top: -6px`）。
- 新增 `.compass__nav-group`（11px、`--paper-ghost`、字距 .18em、`margin-top: 22px`、`padding: 0 10px 6px`）。
- `.compass__nav` `gap: 2px`；`.compass__nav-item` 改为左 3px 竖条用 `::before` 实现（`left: 6px`、13px 高），hover/focus-visible：文字 `--paper` + 底 `--surface-hover` + 竖条 `--cinnabar`（替换旧 `border-left` 方案）。
- `.compass__token`：无边框文字按钮（12px、`--paper-ghost`、`margin-top: auto`、hover `--cinnabar`）。
- `.compass__content`：`gap: 22px`。
- `.compass__header`：`padding: 2px 2px 0`；新增 `.compass__eyebrow`（11px、`--paper-faint`、字距 .22em）；`.compass__title` 去掉左边线与金色 → 26px / 400 / 墨色 / 字距 .1em / `margin: 8px 0 0`；`.compass__subtitle` 13px / `--paper-dim` / `margin: 7px 0 0`。
- **章节标统一放这里**（共享规则，只写一次）：
  `.flare-alert__title, .beacon-board__title, .watchterm-board__title` → flex、`gap: 10px`、15px / 500 / `--paper` / 字距 .1em / `margin: 0 0 12px`；`::before` 朱砂 3×14px 圆角竖条；`::after` 1px 高的 `--ink-line-soft` 横线 `flex: 1`。
- 保留全局 `:where(a, button, input, select, textarea):focus-visible` 焦点环。

### 4.2 `flare.css`
- 删旧标题样式（已挪到 base.css）；仅保留 `.flare-alert__title { color: var(--cinnabar); }`。
- `.flare-alert`：白卡片 + `1px solid var(--ink-line)` + `--radius-md` + `var(--shadow-card)` + `padding: 16px 20px 12px`。
- `.flare-alert__link` 19px / 500 / 墨色 / hover 朱砂；`__terms` 12px `--paper-dim`；`__verdict` 12.5px 青瓷色、`--warn` 朱砂；`__empty` 13px `--paper-faint`。
- `__list` 顶部细线；`__item` flex wrap baseline、行间细线；`__time` 12px `--paper-ghost` 等宽数字；`__item a` 13.5px `--paper-soft`、hover 朱砂；`__item-terms` 12px `--paper-ghost`。

### 4.3 `probe.css`
- 细状态条：`padding: 10px 16px`、白底、`1px solid var(--ink-line)`、10px 圆角、无阴影、`min-height: 0`。
- 圆点 8px：在线 `--celadon` + `box-shadow: 0 0 0 3px rgba(63,122,98,0.15)`；loading `--warn` + `probe-pulse` 动画（保留 `@keyframes`）；unreachable `--cinnabar`。
- 文字 12.5px：在线 `--paper-soft`、loading `--warn`、unreachable `--cinnabar`（**取消**旧的 21px 加粗）。

### 4.4 `beacon.css`
- `.beacon-board { margin-top: 0; }`；删旧标题样式（共享规则在 base.css）。
- `.beacon-card` 改为白纸列表行：`padding: 14px 18px 13px`、白底、左右 `1px solid var(--ink-line)`、底部 `1px solid var(--ink-line-soft)`；首/末卡片圆角 12px（`article:first-of-type / :last-of-type`，**删掉旧 `margin-top` 叠卡写法**）；hover 底 `--surface-hover`。
- `.beacon-card__title` 15px / 500 / 墨色 / 行高 1.5 / hover 朱砂；`.beacon-card__meta` 11.5px、`gap: 6px 12px`、`--paper-faint`；`__source` 来源小胶囊（`--neutral-bg`、`--paper-dim`、11px）；`__score` `--paper-faint`；`__time` `margin-left: auto`、等宽数字、`--paper-faint`。

### 4.5 `badges.css`
- `.beacon-card__badges` `gap: 6px`、11.5px、`margin: 8px 0 0`。
- `.beacon-card__verdict`：胶囊 `--celadon-bg` + `--celadon-deep`、`padding: 1px 9px`、`--radius-pill`；`--warn` 用 `--cinnabar-bg` + `--cinnabar`；`--degraded` 用 `--neutral-bg` + `--paper-dim` + `1px dashed var(--ink-line)` + 胶囊（**虚线保留**，不靠颜色区分）。
- `.beacon-badge` 胶囊化：`--neutral-bg` + `--paper-dim`、无描边、`--radius-pill`；`--urgent` `--cinnabar-bg`/`--cinnabar`；`--high` `--gold-bg`/`--gold`；`--medium` `--celadon-bg`/`--celadon-deep`；`--low` `--neutral-bg`/`--paper-dim`；`--relevance` `--neutral-bg`/`--paper-dim`。
- `.beacon-match-tag` 淡朱砂胶囊（`--cinnabar-bg` + `--cinnabar`、`--radius-pill`、`padding: 1px 9px`）；`.beacon-card__tags { margin: 7px 0 0; }`。
- `.beacon-card__audit`：默认无边框；**有 `.beacon-card__reason` 时**（`:has()`）淡底 + 左 2px `--gold` 竖线 + `padding: 8px 12px` + 圆角 `0 6px 6px 0`；`__reason` 13px / 行高 1.7 / `--paper-soft`；`__toggle` 无边框朱砂文字按钮、hover 下划线；`.beacon-audit__model` 11px `--paper-ghost`、`margin-left: auto`。
- `.beacon-board__actions` 右对齐；`__expand-all` 无边框文字按钮（`--paper-dim`、hover 朱砂、disabled 0.4）；`.beacon-board__hint` 13px `--paper-faint`。

### 4.6 `toolbar.css`
- `.beacon-toolbar`：白底、`1px solid var(--ink-line)`、10px 圆角、`padding: 6px 12px 6px 8px`、`gap: 6px 12px`（**去掉旧左侧金线**）。
- `.beacon-toolbar__sorts`：右侧 1px `--ink-line-soft` 分隔；`.beacon-toolbar__sort` 无边框文字 tab；hover 淡底；`--active`：朱砂文字 + `font-weight: 500` + `box-shadow: inset 0 -2px 0 var(--cinnabar)`、背景透明（**不再金底反白**）。
- `.beacon-toolbar__select`（含 `input.beacon-toolbar__select`）并入 §4.7 的通用控件样式（30px 高、白底、`1px solid var(--ink-line)`、`--radius-sm`、hover 边 `--paper-ghost`、focus 朱砂边 + 淡朱砂光晕）。
- `.beacon-toolbar__reset` 无边框文字按钮，`--paper-faint`、hover 朱砂。

### 4.7 `panels.css`
- 通用控件（共享一组）：
  `.sweep-panel__select, .audit-panel__select, .audit-panel__input, .beacon-toolbar__select, .watchterm-form__input, .watchterm-form__aliases, .watchterm-form__select`
  → `height: 30px; padding: 0 9px; font-size: 12.5px; color: var(--paper-soft); background: #fff→var(--ink-surface); border: 1px solid var(--ink-line); border-radius: var(--radius-sm)`；hover 边 `--paper-ghost`；focus 边 `--cinnabar` + `box-shadow: 0 0 0 3px rgba(166,58,42,0.1)` + **不要写 `outline: none` 覆盖焦点环**（保留全局 `:focus-visible`）；placeholder `--paper-ghost`。
- 主按钮（共享一组）：`.sweep-panel__button, .watchterm-form__submit, .watchterm-board__conflict-confirm, .audit-panel__button`
  → 30px 高、朱砂实心、`color: var(--ink-surface)`、`--radius-sm`、hover `var(--cinnabar-active)`；disabled 0.55。
- `.sweep-panel` / `.audit-panel`：上下贴合的两行白面板——
  `.sweep-panel { border-radius: 10px 10px 0 0; border-bottom: none; margin-bottom: 0; }`
  `.audit-panel { border-radius: 0 0 10px 10px; border-top: 1px solid var(--ink-line-soft); margin-bottom: 10px; }`
  `padding: 10px 16px`；去掉旧左侧金线。
- 标签 `.sweep-panel__label, .audit-panel__label` 12px `--paper-faint`；时间/历史/当前模型 12px `--paper-faint`；`.audit-panel__hint` 11.5px `--paper-ghost`；`.audit-panel__input { width: 180px; }`。
- `.sweep-panel__filtered` 保留原色 `--warn`。
- 清理：`.beacon-audit`、`.beacon-audit__verdict`、`.beacon-audit__reason`、`.beacon-audit--degraded` 已无 JSX 使用（`BeaconCard` 只用 `beacon-audit__model`）——grep 确认后可删；`beacon-audit__model` 的样式在 badges.css。

### 4.8 `watchterm.css`
- 删旧标题样式（共享规则在 base.css）。`.watchterm-board { margin-top: 0; }`。
- `.watchterm-form`：白卡片 `padding: 12px 16px`、`1px solid var(--ink-line)`、10px 圆角、`gap: 8px`；输入框 `flex: 1 1 170px` / 别名 `flex: 0 1 190px`。
- `.watchterm-form__expand`：30px 高、白底、细边、`--paper-dim`、hover 朱砂文字+`--cinnabar-line` 边；disabled 0.5。
- `.watchterm-item`：白纸列表行（同 §4.4 卡片写法：左右边 `--ink-line`、底边 `--ink-line-soft`、首尾圆角 12px、`padding: 12px 18px`、**删旧 `margin-top` 叠卡与卡片阴影/整圈边框**）。
- `__text` 14.5px / 500；`__aliases` 12px `--paper-faint`；`__category` 淡朱砂胶囊（11px）。
- `__toggle` / `__remove` 无边框文字按钮：toggle hover 朱砂+`--cinnabar-bg`；remove hover `--danger`+`--cinnabar-bg`。
- `--off`：`opacity: 0.6` + 文字删除线（`text-decoration-color: var(--paper-ghost)`），**去掉旧朱砂边框**。
- `.watchterm-board__error` 保留 `--danger` 12.5px。

### 4.9 `conflict.css`
- `.watchterm-board__conflict`：`--cinnabar-bg` 底、`1px solid var(--cinnabar-line)`、10px 圆角、`padding: 10px 16px`、`margin: 0 0 10px`。
- 文字 13px `--paper`；确认按钮走 §4.7 主按钮（28px 高、`padding: 0 14px`）；取消无边框文字按钮（`--paper-dim`、hover `--paper` + `rgba(30,25,20,0.05)` 底）。

### 4.10 `responsive.css`
按预览稿重写 `@media (max-width: 900px)` 与 `@media (max-width: 420px)`（可替换旧 375px 块）：
- `.compass` 单列、`gap: 16px`、`padding: 16px`；
- `.compass__sidebar` 横向顶栏（`position: static`、`min-height: 0`、`padding: 12px 14px`、`flex-direction: row`、wrap、隐藏 `brand-sub` 与 `nav-group`）；
- `.compass__nav` 横排 wrap；`__nav-item` 去左竖条（`::before { display: none }`）、`padding: 6px 10px`；
- `.compass__token { margin-top: 0; margin-left: auto; padding: 6px 4px; }`；
- `.compass__title { font-size: 22px; }`；
- 排序组去右分隔线；`.beacon-card__time { margin-left: 0; }`；
- 420px：`.compass { padding: 12px }`、急报/卡片/关键词行内边距收窄；
- `prefers-reduced-motion` 块保留（`probe-card--loading` 动画停 + opacity 1）。
- 不允许任何宽度出现横向滚动。

---

## 5. 新增测试（TDD）：`web/tests/step29-layout.test.tsx`

3 条，全用 `renderToString(React.createElement(App))`，**先跑红再改实现**：

1. **新增钩子与文案**：html 含 `class="compass__eyebrow"` 且含 `TREND COMPASS · 三国热点聚合`；含 `class="compass__nav-group"` 且含 `工作台`。
2. **巡检区 DOM 顺序**：`indexOf('class="sweep-panel"') < indexOf('class="audit-panel"') < indexOf('class="beacon-toolbar"')`。
3. **防重复移动**：`class="audit-panel"` 在 html 中恰好出现 1 次（`split(...).length - 1 === 1`），`class="sweep-panel"` 同样恰好 1 次。

**预期红阶段**：第 1、2 条 `ERR_ASSERTION` 红；第 3 条当前即绿（移动前也各只有一份）。三条全绿或第 3 条红 → 停手核对断言。

既有 123 条测试一条不改；本步完成后 **126/126**。

---

## 6. 批次（每批等验收放行再下一批；不提交、不推送）

### 批 1：测试红 → 令牌 + JSX + 外壳样式
1. 新建 §5 测试文件，跑一次贴红阶段输出。
2. `tokens.css`：按 §2 新增 12 个令牌 + 改 2 个圆角值。
3. `App.tsx`、`BeaconBoard.tsx`：按 §3 改（§3.3 文件不打开）。
4. `base.css`、`responsive.css`：按 §4.1、§4.10 改。
- 验收：红→绿 126/126（先起 3001 → 等端口 → 跑 → 停）、变量闸门未定义 0、`npm run build` exit 0、`npx tsc --noEmit --noUnusedLocals`（仅既有 `SweepFilteredHint.tsx` TS6133）。

### 批 2：内容板块样式
- `flare.css`、`probe.css`、`beacon.css`、`badges.css` 按 §4.2–4.5 改。
- 验收同批 1（build / 闸门 / 126 / tsc）；贴 `git diff --stat` 与每文件要点。

### 批 3：控制区 + 关键词 + 收尾
- `toolbar.css`、`panels.css`、`watchterm.css`、`conflict.css` 按 §4.6–4.9 改；按 §4.7 清理无引用 `.beacon-audit*` 选择器。
- **令牌收尾（本批最后一步，四个域文件改完后再做）**：再跑一次 `node src/styles/check-css-vars.mjs`，把「定义但未引用」里的旧排版/间距令牌（`--fs-*`、`--fw-*`、`--lh-*`、`--space-*`，以及确实零引用的 `--cinnabar-*` 旧令牌）从 `tokens.css` 删除，连同它们上方已不成立的注释一并清掉；**最终闸门必须「未定义 0、定义未引用 0」**。若删到某个变量时发现其实还有引用，闸门会报未定义——立刻保留该变量并回报，不要硬删。`--font-family`、颜色令牌、`--radius-*`、`--shadow-card` 不在清理范围。
- 验收同上；另贴 `grep -rn "beacon-audit" web/src` 证明清理安全、清理前后的闸门输出（证明最终未引用 0）、`git diff --stat`；验收方补拍 1280 / 390 截图并 CDP 实测无横向溢出。

---

## 7. 硬边界

1. **文案零改动**（被现有测试直接断言，共 20+ 处）：`AI 判定：真实/未判定/存疑`、`重要：紧急/高/中/低`、`相关度：N`、`热度 N`、`命中：…`、`本次模型：…`、`展开/收起`、`展开全部理由/折叠全部理由`、`立即巡检/巡检中…`、`添加`、`停用/启用`、`删除`、`更新别名`、`取消`、`AI 生成别名/生成中…`、`烽火急报`/`烽火 · 热点列表`/`关键词 · 监控清单`、`热点罗盘`、`多源热点聚合 · 作战沙盘`、`访问口令`、`探针状态：online/加载中/探针不可达`、`已按相关度滤除 N 条`、`重置`、排序标签五个、来源选项「全部来源/全部时间/全部重要性/近 24 小时/近 7 天/近 30 天/关键词」、分类选项「官方更新/其他游戏/圈外热点」等按钮/提示文案。
2. **既有 123 条测试不改**；只新增 §5 一个测试文件。
3. **旧 className 钩子不丢**：`compass`、`compass__sidebar`、`compass__seal`、`compass__content`、`compass__subtitle`、`compass__token`、`flare-alert`、`probe-card`（含 `--loading` 等状态类）、`beacon-board`、`watchterm-board`、`audit-panel`、`sweep-panel`、`beacon-toolbar` 及全部子类。
4. 不引依赖；不改 `api/`、`skills/`、`web/src/state/*`、`beacon-filter.ts`、`beacon-expand.ts`、`types.ts`、`constants.ts`。
5. 不改 `index.css` 的 import 顺序与文件清单；不新建 CSS 文件。
6. 不新增预览稿之外的组件/入口；不改 DOM 结构（除 §3 的 3 处）。
7. CSS 里所有颜色/圆角走 `tokens.css` 变量；不新增未定义变量；不写 `outline: none` 吃掉全局焦点环。
8. `prefers-reduced-motion` 块、底纹 `opacity: 0.12` 不超、不偏黄底（`--ink-bg` 保持 `#F5F5F3`）。

---

## 8. 验收清单

- [ ] 批 1 红阶段输出：第 1、2 条 `ERR_ASSERTION` 红、第 3 条绿
- [ ] `npm test`：**126/126**（先起 3001 → 等端口 → 跑 → 停）
- [ ] `node src/styles/check-css-vars.mjs`：未定义 **0**（定义未引用若剩 `--cinnabar-hover` 属提示，不阻塞）
- [ ] `npm run build`：exit 0
- [ ] `npx tsc --noEmit --noUnusedLocals`：仅既有 `SweepFilteredHint.tsx(1,8) TS6133`
- [ ] `git diff --stat` 只含：`web/src/App.tsx`、`web/src/components/BeaconBoard.tsx`、`web/src/styles/*.css`、`web/tests/step29-layout.test.tsx`
- [ ] `grep -rn "beacon-audit" web/src` 结果只剩 `BeaconCard.tsx` 的 `beacon-audit__model` 与 `badges.css` 同名规则
- [ ] 验收方：1280 / 390 截图复核 + CDP 实测 390 宽 `scrollWidth === clientWidth`

---

## 9. 验收记录（2026-12-17，三批均通过）

- **批 1**：`step29-layout.test.tsx` 红→绿（第 1、2 条 `ERR_ASSERTION`，第 3 条初绿）；tokens +12 / 圆角 2 处、`App.tsx` 两个新元素、`BeaconBoard.tsx` 纯移动 `.audit-panel`、`base.css` / `responsive.css` 重写；126/126、build 17.95 kB、闸门未定义 0。
- **批 2**：`flare` / `probe` / `beacon` / `badges` 四域重做；126/126、build 18.13 kB、闸门未定义 0；CDP 1280/390 均无横向溢出。
- **批 3**：`toolbar` / `panels` / `watchterm` / `conflict` 四域 + 清理 `.beacon-audit*` 零引用选择器（保留 `beacon-audit__model`）；验收 126/126、build 16.79 kB、`tsc --noUnusedLocals` 仅既有 `SweepFilteredHint.tsx` TS6133。
- **令牌清理（裁决落地）**：按 §6 批 3 收尾删除全部零引用旧令牌（`--cinnabar-hover`、5 个 `--fs-*`、2 个 `--fw-*`、2 个 `--lh-*`、7 个 `--space-*`），`tokens.css` 最终保留 27 个全部被引用的令牌；闸门最终 **未定义 0 / 定义未引用 0**。
- **闸门脚本修复（验收方）**：Trae 曾为绕开 `--active:hover` 误报把选择器改写成 `.beacon-toolbar__sort:hover.beacon-toolbar__sort--active`。已将 `check-css-vars.mjs` 的定义正则改为 `/(?:^|[;{\s])(--[A-Za-z0-9_-]+)\s*:/g`（只认声明位置），并把选择器恢复为 `.beacon-toolbar__sort--active:hover`；修复后闸门仍为 0 / 0。
- **真机截图**：CDP 1280 / 390 全页截图复核通过；实测 1280 `scrollWidth===clientWidth`、390 `scrollWidth===clientWidth`，无超宽元素；巡检生成 10 条快照后四板块完整渲染正常。
