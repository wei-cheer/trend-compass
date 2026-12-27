# Step 35：对话区布局改造（WorkBuddy 会话风格）

> 给 Trae 执行。**单批：红 → 实现 → 绿，一次回报。不提交、不推送。**
> 用户 2026-12-21 实测截图反馈：当前对话区"不像一个会话、比较反直觉"，给出 WorkBuddy 新建会话截图作参照。用户确认形态：有消息后顶部细标题条 + 消息区滚动占满主体 + 输入框固定底部。

## 0. 目标锚点

| # | 问题 | 现状证据 | 修完的样子 |
| --- | --- | --- | --- |
| 1 | 有消息后 hero 大标题常驻，消息被挤到下半屏 | `AgentChat.tsx` 的 `<header class="agent-chat__hero">` 无条件渲染；截图里大标题占顶部约 150px | 有消息后 hero 收成一行细标题条（eyebrow + 小标题），消息区从顶部就近开始 |
| 2 | 消息是一张张白卡，像文档卡片流不像会话 | `agent.css` 的 `.agent-chat__entry` 有 `background: var(--ink-surface)` + `border` + `border-radius`；截图里每条回复都是一个独立白框 | 消息去白卡：直接铺在内容区白底上，用户消息靠右且淡底、agent 消息靠左无框，靠对齐/底色区分 |
| 3 | 输入框夹在消息中间，随内容往下走 | `agent.css` 的 `.agent-chat` 是普通 flex column，composer 跟在 entries 后；截图里输入框在两条消息之后、下方还有大片空白 | 输入框固定在对话区**底部**常驻，消息区独立滚动；无论消息多少，输入框都在同一位置 |
| 4 | Step 33 的自动滚动会失效 | `AgentChat.tsx:40` 用 `composerRef.current?.scrollIntoView({ block: 'end' })`——改成内部滚动容器后，这条会滚动整个页面而非消息区 | 改为滚动消息区容器本身到底部，保持"新消息 + 输入框同屏" |

**非目标**：不改消息内容生成、SSE 帧协议、`agent-chat.ts` 状态机、任何 api 代码、任何令牌值、chips/建议的文案与行为、初始态（无消息）的视觉与 DOM 结构（7 条 `chat-hero` 测试锁死）、不加 WorkBuddy 截图里的"上传/权限/模型选择/麦克风"等本项目无对应能力的假按钮、不动 `specs/design/**`。

## 1. 现状基线（现场实跑，不是推算）

- `api npm test`：**202/202**（Step 34 收尾基线）
- `web npm test`：**148/148**（Step 34 收尾基线）
- `web npx tsc --noEmit --noUnusedLocals`：exit 0
- 布局约束（已核实，别踩）：
  - `base.css:38-46` 的 `.compass` 是 `grid` + `align-items: start`，无固定高度；`.compass__content` 也是 flex column 无高度 → **"消息区滚动 + 输入框固定底部"必须给 chat 视图单独指定高度**，不能改全局布局。
  - `App.tsx:63` 的 `<div className="compass__view" data-view="chat">` 可用属性选择器 `data-view="chat"` 精确命中，不影响其它 4 个视图。
  - `chat-hero.test.tsx` 7 条全部锁**初始态**（SSR `renderToString(<AgentChat />)` 无 entries），本步改动只在有消息态生效，不应破坏它们。
- 参照图要点（用户给的 WorkBuddy 截图）：① 顶部只有小标题（不是大 hero）；② 消息纯文本铺在白底、无白卡边框；③ 输入框是底部大圆角卡片，内部分输入行 + 工具栏行；④ 底部"内容由 AI 生成"提示保留。

## 2. 修法细则

### 2.1 `web/src/AgentChat.tsx`（加测试入口 + 改滚动）

**a. 加可选 prop（仅为让 SSR 测试能渲染有消息态，生产不传）**：

```tsx
interface AgentChatProps {
  initialEntries?: AgentChatEntry[]
}

export default function AgentChat({ initialEntries }: AgentChatProps = {}) {
  const [state, setState] = useState<AgentChatState>(() =>
    initialEntries && initialEntries.length > 0
      ? { ...createAgentChatState(), entries: initialEntries }
      : createAgentChatState()
  )
```

- `initialEntries` 是**测试专用注入口**，生产 App 不传、行为零变化；不要改 `AgentChatState` 类型或 `agent-chat.ts`。
- 默认不传时走 `createAgentChatState()`，与现在逐字一致。

**b. 消息区容器加 ref，改自动滚动目标**：

```tsx
const entriesRef = useRef<HTMLDivElement>(null)
useEffect(() => {
  if (state.entries.length === 0) return
  const el = entriesRef.current
  if (el) el.scrollTop = el.scrollHeight
}, [state.entries.length])
```

- 删掉 `composerRef` 及其在 `<form>` 上的 `ref`（Step 33 的滚动实现），改为上面的 `entriesRef`。
- 依赖仍只写 `state.entries.length`，不写整个数组。
- `entriesRef` 挂在有消息态的 `.agent-chat__entries` 容器上（见 2.1c）。
- 保留 `inputRef` 与 `fillInput` 的聚焦逻辑不变。

**c. 有消息态根节点加状态标记 + hero 收起 + 容器挂 ref**：

```tsx
return (
  <section className={`agent-chat${started ? ' agent-chat--session' : ''}`} data-chat-state={started ? 'active' : 'idle'}>
    <header className={`agent-chat__hero${started ? ' agent-chat__hero--compact' : ''}`}>
      ...三段内容不变...
    </header>
    {started ? (
      <>
        <div className="agent-chat__entries" ref={entriesRef}>
          ...条目渲染不变...
        </div>
        {composer}
      </>
    ) : (
      <>
        ...chips / composer / suggest 不变...
      </>
    )}
    <p className="agent-chat__footnote">内容由 AI 生成，请核实重要信息</p>
  </section>
)
```

- `data-chat-state` 与 `agent-chat--session` 是给 CSS 和测试用的状态钩子，初始态 `idle`、有消息态 `active`。
- hero 三段内容（eyebrow / headline / subtitle）**文案与顺序不变**，只靠 `agent-chat__hero--compact` 在 CSS 里压缩形态。
- 条目渲染逻辑（tag / answer / text）一行不改。

### 2.2 `web/src/styles/agent.css`（布局形态，核心）

**只加/改有消息态样式，初始态样式保持现状**：

```css
/* 有消息态：对话区占满给定高度，消息区滚动，composer 固定底部 */
.agent-chat--session {
  height: 100%;
  min-height: 0;
}

.agent-chat__hero--compact {
  padding: 0 0 10px;
  text-align: left;
}
.agent-chat__hero--compact .agent-chat__eyebrow {
  font-size: 10px;
}
.agent-chat__hero--compact .agent-chat__headline {
  margin: 2px 0 0;
  font-size: 14px;
  letter-spacing: 0.06em;
}
.agent-chat__hero--compact .agent-chat__subtitle {
  display: none;
}

.agent-chat--session .agent-chat__entries {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin: 0;
  gap: 14px;
  padding-right: 4px;
}

/* 去白卡：消息直接铺在白底，靠对齐/底色区分 */
.agent-chat--session .agent-chat__entry {
  padding: 2px 0;
  background: transparent;
  border: none;
  border-radius: 0;
}
.agent-chat--session .agent-chat__entry--user {
  max-width: 78%;
  align-self: flex-end;
  padding: 8px 14px;
  background: var(--cinnabar-bg);
  border: 1px solid var(--cinnabar-line);
  border-radius: var(--radius-md);
}

.agent-chat--session .agent-chat__composer {
  flex: none;
  margin-top: 12px;
}
```

- **高度来源**在 §2.3 给，`.agent-chat--session { height: 100% }` 依赖父容器有高度。
- 用户消息这版**保留淡粉气泡**（参考图里用户消息也有轻微底色），**agent 消息去白卡**——这是"像会话"的关键。
- 初始态的 `.agent-chat__composer` / `.agent-chat__entry` 等原样式一行不改，全部用 `.agent-chat--session` 前缀限定。
- 不引入新令牌、不改任何令牌值；用到的 `var(--cinnabar-bg)` 等必须已存在。

### 2.3 `web/src/styles/base.css`（给 chat 视图高度，仅 1 条规则）

在 `.compass__view[hidden]` 附近追加：

```css
/* 对话视图：给明确高度，让内部消息区可滚动、输入框固定底部；其它视图不受影响 */
.compass__view[data-view="chat"] {
  height: calc(100vh - 120px);
  min-height: 480px;
}
```

- 用 `data-view="chat"` 精确命中，**不影响其它 4 个视图**。
- `min-height: 480px` 是矮屏兜底，避免小视口把消息区压没。
- 数值 120px 是桌面端初值（`.compass` 上下 padding 24 + 56 = 80，留余量）；验收方 CDP 实测后会微调，Trae 不必自行发挥。

### 2.4 `web/src/styles/responsive.css`（移动端高度覆盖，仅 1 条规则）

在 `@media (max-width: 900px)` 块内追加：

```css
.compass__view[data-view="chat"] {
  height: calc(100vh - 150px);
  min-height: 360px;
}
```

- 900px 以下侧栏变顶部横条、单列，多占约 30px，故减 150px。
- 420px 块内如需再调，只加高度覆盖，不动其它规则。

### 2.5 新增 `web/tests/chat-session.test.tsx`（新建测试文件，红阶段必红）

用 `renderToString` + §2.1a 的 `initialEntries` 注入 2 条 entry，锁有消息态结构：

```tsx
import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import AgentChat from '../src/AgentChat.tsx'
import type { AgentChatEntry } from '../src/agent-chat.ts'

const entries: AgentChatEntry[] = [
  { role: 'user', text: '你是谁' },
  { role: 'agent', kind: 'answer', text: '我是热点罗盘的情报 Agent。' },
]
const html = () => renderToString(React.createElement(AgentChat, { initialEntries: entries }))

test('1. 有消息态根节点标记 active + hero 收起为 compact', () => {
  const out = html()
  assert.ok(out.includes('data-chat-state="active"'), `有消息态应有 data-chat-state="active"，实际：${out}`)
  assert.ok(out.includes('agent-chat--session'), `应有 agent-chat--session 类，实际：${out}`)
  assert.ok(out.includes('agent-chat__hero--compact'), `hero 应收起为 compact，实际：${out}`)
})

test('2. 有消息态：消息容器在前、composer 在后、无 chips/建议', () => {
  const out = html()
  const list = out.indexOf('class="agent-chat__entries"')
  const composer = out.indexOf('class="agent-chat__composer"')
  assert.ok(list !== -1 && composer !== -1 && list < composer, `消息容器应在 composer 之前，实际 list=${list} composer=${composer}`)
  assert.ok(!out.includes('agent-chat__chip'), `有消息态不应渲染 chips，实际：${out}`)
  assert.ok(!out.includes('agent-chat__suggest'), `有消息态不应渲染建议区，实际：${out}`)
  assert.ok(out.includes('内容由 AI 生成，请核实重要信息'), `底部提示应保留，实际：${out}`)
})
```

- 红阶段：AgentChat 还不认 `initialEntries`，SSR 渲染初始态 → 两条断言全红，首行是 `ERR_ASSERTION`。
- 绿阶段：注入生效、有消息态结构落地 → 两条全绿。
- **不许**为凑红去改 `agent-chat.ts` 或断言锁 CSS 属性顺序。

## 3. 测试与红绿口径（基线实跑：api 202 / web 148）

- 新增 2 条 web 测试（`chat-session.test.tsx`），api 不加测试。
- **红阶段**：web **148 绿 / 2 红 / 150 总**，api **202/202**（本步 api 不改）。2 条红首行必须全是 `ERR_ASSERTION`。
- **绿阶段**：web **150/150**、api **202/202**、`npm run build` exit 0、CSS 变量闸门 0/0、两端 `npx tsc --noEmit` 与 web `npx tsc --noEmit --noUnusedLocals` 均 exit 0。

## 4. 允许改动的文件（白名单，多一个停手回报）

| 动作 | 文件 |
| --- | --- |
| 修改 | `web/src/AgentChat.tsx`（仅 §2.1 的 prop + ref/滚动 + 状态钩子，条目渲染与 consume 一行不改） |
| 修改 | `web/src/styles/agent.css`（仅 §2.2 的有消息态样式，初始态样式不改） |
| 修改 | `web/src/styles/base.css`（仅 §2.3 的 1 条高度规则） |
| 修改 | `web/src/styles/responsive.css`（仅 §2.4 的 1 条高度覆盖） |
| 新增 | `web/tests/chat-session.test.tsx`（仅 §2.5 的 2 条） |

**严格不动**：`agent-chat.ts`、`agent-chat.ts` 的任何状态字段、`api/**`、`App.tsx`、`views.ts`、其它 web 组件、其它样式文件、令牌值、`chat-hero.test.tsx` 与其它既有测试、`specs/*.md`（验收方写）、`api/data/sources.json`。不新增依赖。

## 5. 硬边界

1. 初始态 DOM 与视觉必须逐字不变——`chat-hero.test.tsx` 7 条一条不许改。
2. hero 三段文案与顺序不变，只靠 CSS 压缩；`subtitle` 在有消息态隐藏用 CSS，不从 DOM 删节点。
3. composer 内容（input / 墨 / 深度研判 / 发送按钮）一行不改，不加任何无对应能力的假按钮。
4. 自动滚动改为滚消息区容器 `scrollTop = scrollHeight`，依赖只写 `state.entries.length`。
5. 高度规则只命中 `[data-view="chat"]`，其它 4 视图不受影响；矮屏 `min-height` 兜底必须有。
6. `initialEntries` 只是测试注入口，App 不传、生产行为零变化。
7. 数字不符（红/绿任一项）→ 停手贴原文，哪怕怀疑规格笔误也不许自行继续（Step 34 教训）。

## 6. 验收步骤

**Trae**：

1. **红阶段**：先新增 §2.5 的测试文件（**不要**先改实现），跑 `web npm test`，贴计数原文与红首行；核对 148 绿 / 2 红 / 150 总、2 条红首行全是 `ERR_ASSERTION`。数字不符 → 停手贴原文。
2. **实现**：按 §2.1 → §2.2 → §2.3 → §2.4 落地。
3. **绿阶段**：跑完贴原文：
   - `cd web && npm test` → 150/150
   - `cd api && npm test`（先起 api 3001）→ 202/202
   - `cd web && npm run build` → exit 0
   - `cd web && node src/styles/check-css-vars.mjs` → 0/0
   - `cd web && npx tsc --noEmit --noUnusedLocals` → exit 0
   - `cd api && npx tsc --noEmit` → exit 0
   - `git diff --stat` + `git status --short`（对照 §4 白名单）
4. 回报：红阶段原文与计数、绿阶段全部命令原文、三处实现 diff、白名单逐项核对、偏离说明。不提交、不推送。

**验收方（我）**：

1. 复跑六道闸门，核对数字。
2. 逐条对 diff，确认白名单外零改动。
3. 实机 CDP：起 api + web，打开 `#/chat`，空态截图 → 发消息 → 有消息态截图；核对 hero 收成细条、消息无白卡、composer 固定底部、消息区滚动、新消息后自动滚到底、切视图回来布局正常、390 视口无横向溢出。高度数值不对则由我微调后回报。
4. 通过后补 §7 验收记录与路线说明进度行；提交推送等用户发话。

## 7. 验收记录（Step 35）

**验收时间**：2026-12-28　**验收方**：方案 AI（栈师）　**结论**：✅ 通过（Step 35 本体 + 补丁 A 全部目标条款核实；附 3 条已知限制，不阻塞放行）

**核对基线**：当前工作区为 Step 35 + 补丁 A + Step 36 叠加后的已提交代码（`2760551`），实机数据来自该形态。Step 36 新增的会话标题栏/侧栏常驻属于后续步，不归本步白名单核对；本步只核 §2 契约与补丁 A 覆盖是否成立。

### 7.1 六道闸门（验收方独立复跑，api 3001 已起）

| # | 命令 | 结果 | EXIT |
| --- | --- | --- | --- |
| 1 | `cd api && npm test` | `# tests 202 / # pass 202 / # fail 0`（6425ms） | 0 |
| 2 | `cd api && npx tsc --noEmit` | 无输出 | 0 |
| 3 | `cd web && npm test` | `# tests 152 / # pass 152 / # fail 0`（4611ms，含 Step 36 新增 2 条） | 0 |
| 4 | `cd web && npm run build` | `✓ built in 2.19s` | 0 |
| 5 | `cd web && node src/styles/check-css-vars.mjs` | 14 文件，引用未定义 0 / 定义未引用 0 | 0 |
| 6 | `cd web && npx tsc --noEmit --noUnusedLocals` | 无输出 | 0 |

另复跑 `node scripts/check.mjs`：api 202/202、skill 40/40、web 152/152，五道全 `[OK]`，汇总 `[check] 全部闸门通过`。

### 7.2 §2 条款与补丁覆盖核对

| 条款 | 核对结论 |
| --- | --- |
| §2.1a `initialEntries` | `AgentChat.tsx:29-38` 测试专用注入口落地，`App.tsx` 不传，生产零变化 |
| §2.1b `entriesRef` 自动滚动 | `AgentChat.tsx:41,46-50` 滚 `entriesRef.current.scrollTop = scrollHeight`，依赖仅 `state.entries.length`；`composerRef` 已删（实机证据见 7.3） |
| §2.1c 状态钩子 + hero 收起 | `data-chat-state="active"`、`agent-chat--session`、`agent-chat__hero--compact` 均在，hero 三段文案/顺序未改 |
| §2.2 有消息态样式 | `agent.css` 中 entries `overflow-y:auto`、composer `flex:none`、agent 条目去白卡、用户淡粉气泡均落地；初始态样式以 `--session` 前缀隔离 |
| §2.3 / §2.4 高度规则 | **已被补丁 A 替换/删除**：不再用 `calc(100vh - 120px)` / `calc(100vh - 150px)` 魔法数，改为 `base.css:162-169` `.compass__content { height: calc(100vh - 80px) }` + `base.css:184-187` `.compass__view[data-view="chat"] { flex:1; min-height:0 }`；`responsive.css` ≤900px 高度覆盖整条删除。属补丁覆盖，非原说明写错 |
| §2.5 新增测试 | `web/tests/chat-session.test.tsx` 2 条全绿；既有 `chat-hero.test.tsx` 7 条零改动全绿 |
| §3 数字口径 | 原文「绿阶段 web 150/150」为 Step 35 当时基线；叠加 Step 36 2 条后现为 152/152，api 202/202 不变 |
| §6 先决条件口径 | 原文「`cd api && npm test`（先起 api 3001）」挂错位置：api 测试全离线，需 3001 的是 web 的 2 条 `probe-contract`；照 ADR 0004 历史原文不改写，在此记录勘误 |

### 7.3 实机 CDP 核对（Edge CDP，api 3001 + web 5173）

用原生 CDP 探针（`Runtime.evaluate` 读真实 DOM + 截图，脚本与图存本地 `.workbuddy/` 不入库）依次核对空态 → 发消息 → 切视图往返 → 390 视口：

1. **空态（1280×800）**：`data-chat-state="idle"`、hero 高 103px、subtitle `block`、footnote bottom=614、无横向溢出（`docScrollW=1265 < 1280`）；初始态 DOM 未被本步改动。
2. **有消息态（1280×800，发「汇总今日热点」后 5 条 entry）**：
   - `data-chat-state="active"`、`agent-chat__hero--compact` 生效，hero 103px → **47px**，subtitle `display:none` ✅
   - agent 条目计算样式 `background: rgba(0,0,0,0)`、`border-top-width: 0px`（去白卡）；用户条目 `rgb(251,241,238)` 淡粉气泡 ✅
   - `.agent-chat__entries` `overflow-y: auto`；composer 固定底 `bottom=697`，footnote `bottom=739 < 800`；有消息态 `.agent-chat` 高 720px == `.compass__view[data-view="chat"]` 高 720px（补丁 A flex 链条成立）✅
   - 本次 5 条内容不足一屏（`maxScroll=0`），自动滚到底由 7.3 第 4 项在窄屏下实证
3. **切视图往返（`#/chat` → `#/flare` → `#/chat`）**：5 条 entry、active/compact 状态、全部几何尺寸逐项一致，对话状态保留 ✅
4. **窄屏（390×600）**：`docScrollH=600 == innerHeight=600`、`docScrollW=390 == innerWidth=390`，无纵横溢出；footnote bottom=527 < 600，补丁 A §2 验收口径通过 ✅。侧栏 `left=12 <` 内容区 `left=140`（Step 36 S1 常驻左，非本步验收项）。**窄屏下再发一条**（entry 5→6，此时 `maxScroll=3908 > 0`）：`scrollTop=3908 == maxScroll=3908`、`atBottom=true`，自动滚到底实测成立 ✅

### 7.4 已知限制（不阻塞，留后续）

1. **桌面端 32px 纵向溢出**：1280×800 下 `docScrollH=832 > innerHeight=800`。根因不在 chat 内容（footnote bottom=739 在视口内），而在 `base.css:55` `.compass__sidebar { min-height: calc(100vh - 48px) }`（752px）与 `.compass` 上下 padding 24+56 叠加 → 24+752+56=832。属 Step 28 侧栏老规则与补丁 A 内容区高度 `calc(100vh - 80px)` 口径未统一；窄屏下侧栏 `min-height:0` 故无溢出。建议后续把侧栏 `min-height` 改为 `calc(100vh - 80px)`，本次不动业务代码。
2. **resize 不补滚**：视口从 1280 切到 390 时 entries 重排变高（scrollHeight 439→1102），`scrollTop` 仍为 0 未补到底；新消息追加后恢复滚到底。Step 35 仅约束「新消息追加后自动滚到底」，resize 场景不在本步范围。
3. **顶部两行标题并存**：Step 36 的「热点聚合」会话标题栏与 Step 35 保留的 compact hero（eyebrow + 小标题）同时显示；是 Step 35 §2.1c 保 hero DOM 与 Step 36 §4.1 保 hero DOM 的既定取舍（7 条 `chat-hero` 测试锁死），非实现偏离。

### 7.5 交付状态

Step 35 代码 + 补丁 A 已随 `2760551` 提交推送；本次仅补本验收记录、路线进度行与 `specs/README.md` 状态，未改任何业务代码、未改任务说明原文。验收用 api 3001 / web 5173 / Edge CDP 9222 在记录完成后停止。
