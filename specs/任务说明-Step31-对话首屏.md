# Step 31 任务说明：对话首屏（按 `specs/design/ui-preview.html` 重做 chat 视图）

> 前置：Step 30 工作台外壳已推送（`e44d075`）；当前 web 测试 **137/137** 全绿。
> 分工：Trae 写代码 + 跑红绿；验收方复核 diff、复跑闸门、实机 CDP 截图。

## 1. 目标与非目标

**目标**：把「对话」视图（`#/chat`，默认首屏）做成 `specs/design/ui-preview.html` 的对话首屏形态：

1. **hero**：小字 eyebrow `TREND COMPASS · AGENT` + 大标题 `热点罗盘，我帮你盯` + 副标 `说一句话，它自己去抓、去筛、去研判`（居中）。
2. **4 个快捷 chips**：`今日简报` / `盯新源` / `查热点` / `跑巡检`，可点击，点击后把对应提示词**填入输入框并聚焦**（不自动发送）。
3. **大输入框 composer**：白纸卡片内一行大输入（`aria-label="对话输入"`）+ 底部 meta 行（`墨`、`深度研判`）+ 右侧圆形朱砂发送按钮（`↑`，`aria-label="发送"`）。
4. **建议列表**：小标 `你可以这样用` + 4 条建议，点击行为同 chips（填入输入框并聚焦，不自动发送）。
5. **底部提示**：`内容由 AI 生成，请核实重要信息`。
6. **对话态**：一旦 `entries.length > 0`（发过消息），隐藏 chips 与建议区，改为在 composer **上方**显示对话记录（沿用现有条目样式与渲染逻辑）；hero、composer 与底部提示始终保留。
7. **页头去重**：对话视图下隐藏 `.compass__header`（`hidden={view === 'chat'}`），避免「热点罗盘」与「热点罗盘，我帮你盯」两个标题叠在一起；其他三个视图仍显示原页头。

**非目标（本步不做）**：

- 不改侧栏（不加 `信息源`/`巡检设置` 导航、不加「阿威」用户块、不改导航文案）。
- 不做 `＋` 附件按钮（预览稿里的 `＋` 无对应功能，**不放无效按钮**；`墨`/`深度研判` 仅作静态元信息展示）。
- 不改后端 `/api/agent/chat`、SSE 协议、`agent-chat.ts` 既有纯函数签名与行为。
- 不做对话自动滚动（已知遗留）、不做 markdown 渲染、不做多轮上下文改动。
- 不改其他视图组件与样式、不改令牌（`tokens.css` 一行不动）。

## 2. 结构与文案契约（SSR 必须逐字命中）

`web/src/AgentChat.tsx` 的 JSX 结构（顺序即 DOM 顺序）：

```tsx
<section className="agent-chat">
  <header className="agent-chat__hero">
    <div className="agent-chat__eyebrow">TREND COMPASS · AGENT</div>
    <h1 className="agent-chat__headline">热点罗盘，我帮你盯</h1>
    <p className="agent-chat__subtitle">说一句话，它自己去抓、去筛、去研判</p>
  </header>
  {started ? (
    <>
      <div className="agent-chat__entries">{/* 现有 entries.map 逻辑原样保留 */}</div>
      {composer}
    </>
  ) : (
    <>
      <div className="agent-chat__chips">
        {CHAT_CHIPS.map((chip) => (
          <button
            key={chip.label}
            type="button"
            className="agent-chat__chip"
            onClick={() => fillInput(chip.prompt)}
          >
            {chip.label}
          </button>
        ))}
      </div>
      {composer}
      <div className="agent-chat__suggest">
        <div className="agent-chat__suggest-title">你可以这样用</div>
        {CHAT_SUGGESTIONS.map((text) => (
          <button
            key={text}
            type="button"
            className="agent-chat__suggestion"
            onClick={() => fillInput(text)}
          >
            <span>{text}</span>
            <span className="agent-chat__suggestion-arrow" aria-hidden="true">↗</span>
          </button>
        ))}
      </div>
    </>
  )}
  <p className="agent-chat__footnote">内容由 AI 生成，请核实重要信息</p>
</section>
```

`composer`（组件内常量 JSX，**不要复制两份**）：

```tsx
const composer = (
  <form className="agent-chat__composer" onSubmit={handleSubmit}>
    <input
      ref={inputRef}
      className="agent-chat__input"
      type="text"
      aria-label="对话输入"
      value={input}
      placeholder="今天帮你盯些什么？试试「把官网新闻页加进来」"
      onChange={(event) => setInput(event.target.value)}
      disabled={running}
    />
    <div className="agent-chat__row">
      <span className="agent-chat__model" aria-hidden="true">墨</span>
      <span className="agent-chat__depth">深度研判</span>
      <button
        className="agent-chat__submit"
        type="submit"
        aria-label={running ? '发送中' : '发送'}
        disabled={running}
      >
        {running ? '…' : '↑'}
      </button>
    </div>
  </form>
)
```

- `const started = state.entries.length > 0`
- `fillInput(text)`：`setInput(text)` + `inputRef.current?.focus()`；`const inputRef = useRef<HTMLInputElement>(null)`（`useRef` 从 `'react'` 导入）。
- 现有 `consume` / `handleSubmit` / `appendError` / `STEP_LABELS` / `stepLabel` 一行不改（`handleSubmit` 里 `setInput('')` 保留）。
- **旧类名 `agent-chat__title`、`agent-chat__hint` 彻底删除**（文案与旧 CSS 规则一并删）。
- 初始态（`entries` 为空）**不渲染** `.agent-chat__entries`。

## 3. 数据常量（`web/src/agent-chat.ts` 追加，已有导出不动）

```ts
export interface AgentChatChip {
  label: string
  prompt: string
}

export const CHAT_SUGGESTIONS: readonly string[] = [
  '汇总今日各源热点做成一份简报',
  '把官网新闻页加为信息源',
  '最近三天有哪些高相关的真热点',
  '跑一轮巡检，有新命中就推给我',
]

export const CHAT_CHIPS: readonly AgentChatChip[] = [
  { label: '今日简报', prompt: '汇总今日各源热点做成一份简报' },
  { label: '盯新源', prompt: '把官网新闻页加为信息源' },
  { label: '查热点', prompt: '最近三天有哪些高相关的真热点' },
  { label: '跑巡检', prompt: '跑一轮巡检，有新命中就推给我' },
]
```

- chips 的 `prompt` 与 4 条建议文案逐一写死对应（验收时改为字面量，不用下标引用：避免以后调整建议顺序时 chip 提示词静默错位）。
- `createAgentChatState` / `appendUserMessage` / `appendStep` / `isRunning` 签名与行为不变。

## 4. 样式

### 4.1 `web/src/styles/agent.css`（重写本文件）

只允许使用 `tokens.css` 已有变量，**不新增令牌**、不写死颜色（`transparent` 除外）。

- **对比度口径**：新增的 11~13px 小字（eyebrow / 副标 / 占位符 / `墨` / `深度研判` / 建议标题 / 底部提示 / chips / 建议）统一用 `--paper-dim`（白底对比约 5.5:1）或 `--paper-soft`，**不得用 `--paper-faint` / `--paper-ghost`** 写新文案（避免加重 Step 28 对比度旧账）。
- `.agent-chat`：`display:flex; flex-direction:column; padding:8px 0 4px;`
- `.agent-chat__hero`：居中；`padding-top:10px`。
- `.agent-chat__eyebrow`：11px、`--paper-dim`、`letter-spacing:0.22em`。
- `.agent-chat__headline`：`margin:12px 0 8px`、`font-size:26px`、`font-weight:500`、`line-height:1.3`、`letter-spacing:0.08em`、`--paper`。
- `.agent-chat__subtitle`：`--paper-dim`、13px。
- `.agent-chat__chips`：flex 居中、`flex-wrap:wrap`、`gap:8px`、`margin:24px 0 18px`。
- `.agent-chat__chip`：胶囊（`border-radius:var(--radius-pill)`）、白底 `--ink-surface`、`1px solid var(--ink-line)`、`--paper-soft` 12.5px、`padding:6px 14px`、`cursor:pointer`、`font-family:inherit`；hover 用 `--cinnabar` / `--cinnabar-bg` / `--cinnabar-line`。
- `.agent-chat__composer`：白纸卡片 `background:var(--ink-surface)`、`border:1px solid var(--ink-line)`、`border-radius:var(--radius-md)`、`padding:16px 18px 12px`、`box-shadow:var(--shadow-card)`、纵向 flex `gap:14px`；`:focus-within` 边框转 `--cinnabar`。
- `.agent-chat__input`：`width:100%`、`height:44px`、`padding:0`、字号 14px、`--paper`、`background:transparent`、`border:none`；**不要写 `outline:none`**（保留 base.css 的全局 `:focus-visible` 焦点环）；placeholder 用 `--paper-dim`。
- `.agent-chat__row`：flex、`align-items:center`、`gap:12px`。
- `.agent-chat__model`：26px 圆形、`--neutral-bg` 底、`--paper-dim` 字、`border-radius:var(--radius-pill)`。
- `.agent-chat__depth`：12px、`--paper-dim`。
- `.agent-chat__submit`：`margin-left:auto`、32px 圆形、`--cinnabar` 底、`--ink-surface` 字、`border:1px solid var(--cinnabar)`、`border-radius:var(--radius-pill)`、`font-size:16px`、`line-height:1`；hover `--cinnabar-active`；disabled `opacity:0.5; cursor:default`。
- `.agent-chat__suggest`：`margin-top:26px`；`.agent-chat__suggest-title`：11px、`--paper-dim`、`letter-spacing:0.16em`、`margin-bottom:6px`。
- `.agent-chat__suggestion`：整行按钮 `width:100%`、flex 两端对齐、`padding:10px 2px`、无边框但 `border-bottom:1px solid var(--ink-line-soft)`、背景透明、`--paper-soft` 13.5px、`font-family:inherit`、`text-align:left`、`cursor:pointer`；hover `--paper` 字 + `--surface-hover` 底。`.agent-chat__suggestion-arrow`：`--cinnabar`。
- `.agent-chat__footnote`：`margin:24px 0 0`、居中、11px、`--paper-dim`。
- 对话记录现有规则（`__entries` / `__entry` / `__entry--user` / `__tag` / `__text` / `__answer`）保留，仅把 `.agent-chat__entries` 的上边距调成 `margin:20px 0 14px`（与 hero 拉开）。

### 4.2 `web/src/styles/responsive.css`

- `@media (max-width: 900px)` 追加：`.agent-chat__headline { font-size: 22px; }`
- `@media (max-width: 420px)` 追加：`.agent-chat__composer { padding: 14px 14px 10px; }`

## 5. `web/src/App.tsx`

只有一处改动：

```tsx
<header className="compass__header" hidden={view === 'chat'}>
```

- 其他内容不动；`.compass__header` 没有被设置 `display`，`hidden` 属性由浏览器默认 `[hidden]{display:none}` 生效。
- 既有测试仍能匹配 `class="compass__subtitle"` 等钩子（SSR 仍在 DOM 中，只是带 `hidden=""`）。

## 6. 测试（新建 `web/tests/chat-hero.test.tsx`，恰好 7 条）

只 import 已存在的模块（`../src/App.tsx`、`../src/AgentChat.tsx`），**不要 import 尚不存在的导出**——红阶段必须是 `ERR_ASSERTION`，不能是模块加载错误。

```tsx
import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import App from '../src/App.tsx'
import AgentChat from '../src/AgentChat.tsx'

const chatHtml = () => renderToString(React.createElement(AgentChat))

test('1. 首屏 hero 三段：eyebrow → 大标题 → 副标题，顺序与文案固定', () => {
  const html = chatHtml()
  const eyebrow = html.indexOf('class="agent-chat__eyebrow"')
  const headline = html.indexOf('class="agent-chat__headline"')
  const subtitle = html.indexOf('class="agent-chat__subtitle"')
  assert.ok(eyebrow !== -1, `应有 hero eyebrow，实际输出：${html}`)
  assert.ok(headline !== -1, `应有 hero 大标题，实际输出：${html}`)
  assert.ok(subtitle !== -1, `应有 hero 副标题，实际输出：${html}`)
  assert.ok(eyebrow < headline && headline < subtitle, `hero 顺序应为 eyebrow → headline → subtitle，实际 ${eyebrow}/${headline}/${subtitle}`)
  assert.ok(html.includes('TREND COMPASS · AGENT'), `eyebrow 文案应为 TREND COMPASS · AGENT，实际输出：${html}`)
  assert.ok(html.includes('>热点罗盘，我帮你盯<'), `大标题文案应为「热点罗盘，我帮你盯」，实际输出：${html}`)
  assert.ok(html.includes('>说一句话，它自己去抓、去筛、去研判<'), `副标文案不对，实际输出：${html}`)
})

test('2. 4 个快捷 chips：都是 button、文案按序固定，且位于 composer 之前', () => {
  const html = chatHtml()
  const labels = ['今日简报', '盯新源', '查热点', '跑巡检']
  let prev = -1
  for (const label of labels) {
    const re = new RegExp(`<button[^>]*class="agent-chat__chip"[^>]*>${label}</button>`)
    assert.match(html, re, `应有 chip 按钮「${label}」，实际输出：${html}`)
    const idx = html.indexOf(`>${label}</button>`)
    assert.ok(idx > prev, `chip 顺序应为 今日简报→盯新源→查热点→跑巡检，实际 ${label}=${idx} prev=${prev}`)
    prev = idx
  }
  const count = (html.match(/class="agent-chat__chip"/g) ?? []).length
  assert.equal(count, 4, `agent-chat__chip 应恰好 4 个，实际 ${count} 个`)
  const chips = html.indexOf('class="agent-chat__chips"')
  const composer = html.indexOf('class="agent-chat__composer"')
  assert.ok(chips !== -1 && composer !== -1 && chips < composer, `chips 应在 composer 之前，实际 chips=${chips} composer=${composer}`)
})

test('3. 建议区：标题「你可以这样用」+ 4 条建议按序可点', () => {
  const html = chatHtml()
  assert.ok(html.includes('class="agent-chat__suggest-title"'), `应有建议区标题，实际输出：${html}`)
  assert.ok(html.includes('你可以这样用'), `建议区标题文案应为「你可以这样用」，实际输出：${html}`)
  const items = [
    '汇总今日各源热点做成一份简报',
    '把官网新闻页加为信息源',
    '最近三天有哪些高相关的真热点',
    '跑一轮巡检，有新命中就推给我',
  ]
  let prev = -1
  for (const text of items) {
    const idx = html.indexOf(text)
    assert.ok(idx !== -1, `应有建议「${text}」，实际输出：${html}`)
    assert.ok(idx > prev, `建议顺序不对：${text} 在 ${idx}，上一条在 ${prev}`)
    prev = idx
  }
  const count = (html.match(/class="agent-chat__suggestion"/g) ?? []).length
  assert.equal(count, 4, `agent-chat__suggestion 应恰好 4 个，实际 ${count} 个`)
})

test('4. 输入区 composer：input + 模型/深度元信息 + 圆形发送按钮，位于 chips 与建议之间', () => {
  const html = chatHtml()
  assert.match(html, /<form[^>]*class="agent-chat__composer"/, `应有 composer 表单，实际输出：${html}`)
  const inputTag = html.match(/<input[^>]*class="agent-chat__input"[^>]*>/)?.[0] ?? ''
  assert.ok(inputTag !== '', `应有 input.agent-chat__input，实际输出：${html}`)
  assert.ok(inputTag.includes('aria-label="对话输入"'), `输入框 aria-label 应为「对话输入」，实际：${inputTag}`)
  assert.ok(
    inputTag.includes('placeholder="今天帮你盯些什么？试试「把官网新闻页加进来」"'),
    `placeholder 文案不对，实际：${inputTag}`
  )
  assert.ok(html.includes('class="agent-chat__model"'), `应有模型元信息，实际输出：${html}`)
  assert.ok(html.includes('>墨<'), `应有模型字「墨」，实际输出：${html}`)
  assert.ok(html.includes('class="agent-chat__depth"') && html.includes('>深度研判<'), `应有「深度研判」，实际输出：${html}`)
  const submitTag = html.match(/<button[^>]*class="agent-chat__submit"[^>]*>/)?.[0] ?? ''
  assert.ok(submitTag !== '', `应有发送按钮，实际输出：${html}`)
  assert.ok(submitTag.includes('type="submit"'), `发送按钮应为 submit，实际：${submitTag}`)
  assert.ok(submitTag.includes('aria-label="发送"'), `发送按钮 aria-label 应为「发送」，实际：${submitTag}`)
  const chips = html.indexOf('class="agent-chat__chips"')
  const composer = html.indexOf('class="agent-chat__composer"')
  const suggest = html.indexOf('class="agent-chat__suggest"')
  assert.ok(chips < composer && composer < suggest, `首屏顺序应为 chips → composer → suggest，实际 ${chips}/${composer}/${suggest}`)
})

test('5. 底部提示文案在建议区之后', () => {
  const html = chatHtml()
  const foot = html.indexOf('class="agent-chat__footnote"')
  assert.ok(foot !== -1, `应有底部提示，实际输出：${html}`)
  assert.ok(html.includes('内容由 AI 生成，请核实重要信息'), `底部提示文案不对，实际输出：${html}`)
  assert.ok(foot > html.indexOf('class="agent-chat__suggest"'), `底部提示应在建议区之后，实际 foot=${foot}`)
})

test('6. 旧对话章节标/提示已移除；初始态不渲染消息列表', () => {
  const html = chatHtml()
  assert.ok(!html.includes('agent-chat__title'), `旧类名 agent-chat__title 应删除，实际输出：${html}`)
  assert.ok(!html.includes('agent-chat__hint'), `旧类名 agent-chat__hint 应删除，实际输出：${html}`)
  assert.ok(!html.includes('agent-chat__entries'), `初始态不应渲染消息列表，实际输出：${html}`)
  assert.ok(html.includes('class="agent-chat"'), `根节点 class="agent-chat" 应保留，实际输出：${html}`)
})

test('7. App 默认对话视图隐藏旧页头（header hidden），hero 正常渲染', () => {
  const html = renderToString(React.createElement(App))
  assert.match(html, /<header class="compass__header" hidden=""/, `默认 chat 视图下页头应带 hidden，实际输出：${html}`)
  assert.ok(html.includes('class="agent-chat__headline"'), `App 对话视图应包含 hero 大标题，实际输出：${html}`)
})
```

> 断言只锁语义（按钮存在且 `type="submit"`、`aria-label="发送"`），不锁属性顺序。

## 7. 红绿口径

- **基线**：`web` 测试 **137/137** 全绿（Step 30 后）。
- **红阶段**：仅新建 `web/tests/chat-hero.test.tsx`（7 条）并起 api（3001）跑 web 测试 → 必须 **137 绿 / 7 红 / 144 总**，7 条红的错误首行全是 `ERR_ASSERTION`；出现其他错误或数字不符立即停手贴原文，不改断言、不写实现。
- **实现**：按 §3 → §2 → §4 → §5 落地。
- **绿阶段**（先起 api 3001 并等端口就绪）：
  - `web` 测试 **144/144**（贴末尾计数行原文）；
  - `npm run build` exit 0；
  - `node src/styles/check-css-vars.mjs`：未定义 0 / 未引用 0（贴原文，13 文件）；
  - `npx tsc --noEmit --noUnusedLocals`：只允许既有 `SweepFilteredHint.tsx(1,8) TS6133`；
  - `git diff --stat` / `git status --short` 对照 §8 白名单。

## 8. 允许改动的文件（白名单，多一个停手回报）

| 操作 | 文件 |
|---|---|
| 新建 | `web/tests/chat-hero.test.tsx` |
| 修改 | `web/src/AgentChat.tsx`、`web/src/agent-chat.ts`、`web/src/styles/agent.css`、`web/src/styles/responsive.css`、`web/src/App.tsx`（仅 header 加 `hidden={view === 'chat'}`）、`specs/任务说明-Step31-对话首屏.md`（如需补勘误） |

**不碰**：`components/*`、`state/*`、`views.ts`、`tokens.css`、其他 `styles/*.css`、`api/**`、`skills/**`、其他测试文件、`package.json`、任何依赖与配置。

## 9. 硬边界

1. 文案逐字固定（含中文标点 `·`、`？`、`「」`、`、`），不改字。
2. 现有 137 条测试一条不改，全绿。
3. 不改 `agent-chat.ts` 既有 4 个导出函数的行为与签名。
4. chips / 建议点击只填输入框并聚焦，**不自动发送、不调接口**。
5. 初始态不渲染 `.agent-chat__entries`；有消息后隐藏 chips 与建议区、条目显示在 composer 上方。
6. 不新增令牌、不写死颜色、不用 `outline:none` 覆盖焦点环、新文案不用 `--paper-faint`/`--paper-ghost`。
7. 不新增依赖、不引入图标库（箭头用字符 `↗`/`↑`/`…`/`墨`/`＋` 不渲染）。
8. 不提交、不推送。

## 10. 验收步骤（Trae 回报 + 验收方复核）

1. **红阶段**：新建 §6 测试文件，跑 web 测试贴红输出（口径 §7：137 绿 / 7 红 / 144 总，全 `ERR_ASSERTION`）。
2. **实现**：按 §3 → §2 → §4 → §5。
3. **绿阶段**：§7 四道闸门 + diff/status 白名单核对 + 回报附 `AgentChat.tsx` 全文与 `agent-chat.ts` diff。
4. **验收方实机**（起 3001 + 5173，CDP 1280 / 390）：
   - 默认首屏为对话：hero 三段、4 chips、composer、4 建议、底部提示均在，页头 `.compass__header` computed `display:none`；
   - 点击 chip「今日简报」→ 输入框值变为对应建议文案且获得焦点；点击建议行同理；期间未发起网络请求、无 entries；
   - 点击发送 → 出现用户消息条目（chips 与建议区消失、composer 仍在），错误帧以条目形式显示（key 无效返回 401 降级帧即可验证）；
   - 切到其他视图：`.compass__header` 恢复显示；切回对话：hero 仍在、输入内容/对话记录保留；
   - 390 宽无横向溢出，chips 换行正常，composer 不溢出；
   - 键盘 Tab 可依次聚焦 chips、输入框、发送按钮、建议行，焦点环可见（不因自定义样式丢失）；
   - 截图核对首屏与对话态。

## 11. 遗留（不在本步）

- 对话自动滚动、`＋` 附件、模型切换/深度开关的真实功能。
- 侧栏用户区与「信息源 / 巡检设置」独立视图（后续步骤）。
- `SweepFilteredHint.tsx` 既有 TS6133 清理（tsc 闸门归零）。
- 真实 LLM 多轮对话与 `add_source` 真抓（需有效 `SILICONFLOW_API_KEY`）。

## 12. 验收记录（Step 31）

- **红阶段**：137 绿 / 7 红 / 144 总，7 条红首行均为 `ERR_ASSERTION`（Trae 回报的红阶段 HTML 被截断，但测试文件与 §6 一致、计数与首行断言核对无误，接受不再重跑）。
- **绿阶段**（Trae 回报，验收方复跑一致）：web **144/144**；`npm run build` exit 0（41 modules）；变量闸门 13 文件 0/0 exit 0；`tsc --noEmit --noUnusedLocals` 仅既有 `SweepFilteredHint.tsx(1,8) TS6133`。
- **验收方实机 CDP（1280 / 390）**：
  - 1280 首屏：默认 `#/chat`，页头 `.compass__header` computed `display:none`；hero 三段文案、4 chips、4 建议、placeholder、`aria-label="对话输入"`、发送按钮 `aria-label="发送"`/`↑`、`墨`/`深度研判`、底部提示全部命中；初始无 entries；无横向溢出。
  - 点击 chip「今日简报」与建议第 3 条：输入框分别变为对应提示词且获得焦点，未产生 entries、未发 `/api/agent/` 请求。
  - 发送「测试首屏发送」：出用户气泡 + 最终答案条目（key 无效返回 `Agent 执行失败：AI 调用失败：HTTP 401`），chips 与建议区消失，hero / composer / 底部提示保留，页头仍隐藏；截图核对布局无跳变问题。
  - 切到 `#/beacons`：页头恢复 `display:block`；切回 `#/chat`：页头再次隐藏，对话记录（2 条）保留。
  - 键盘 Tab 走查：4 个 nav → 访问口令 → 4 chips → 输入框 → 发送按钮 → 4 建议行，全部 `outline: solid 2px` 焦点环可见（输入框未被样式吃掉）。
  - 390 宽：`scrollWidth === clientWidth === 390` 无溢出，chips 单行放下 4 个，headline 22px，composer padding 14px（媒体查询生效）。
- **验收方改动**：`CHAT_CHIPS` 的 `prompt` 由下标引用改为字面量（防建议顺序调整后 chip 提示词静默错位），值不变；改后复跑 144/144、build exit 0、闸门 0/0。
- **已知非本步事项**：本机 3001 未设 `ADMIN_TOKEN` 时启动打印 `write endpoints are OPEN`，仅适合回环开发，勿直接暴露公网；`SweepFilteredHint.tsx` TS6133 旧账未清。
