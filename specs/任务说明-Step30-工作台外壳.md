# Step 30：工作台外壳（视图切换 + 对话默认首屏）

> 版本：v1（2026-12-17）
> 性质：**只改外壳的「切换方式」**：把侧栏从「锚点滚动菜单」改成「视图切换」，默认首屏 = 对话；各板块内部样式、逻辑、文案一律不动。
> 分工：Trae 写代码，我出方案、逐批验 diff、亲手跑闸门与截图复核。
> 背景：Step 28/29 交付的是「换肤 + 锚点侧栏 + 纵向长页」，与 `specs/design/ui-preview.html` 定了的「工作台（一屏一个视图，默认对话）」不符。本步只做外壳纠偏（对齐方案里的选项 1）；`ui-preview` 的对话首屏大改版（大标题 + chips + 大输入框 + 建议列表）留待 Step 31（选项 2），**本步不做**。

---

## 1. 目标形态

```
┌─────────────┬───────────────────────────────────────┐
│ 罗 热点罗盘  │  TREND COMPASS · 三国热点聚合           │
│ 三国热点Agent│  热点罗盘                               │
│             │  多源热点聚合 · 作战沙盘                 │
│ 工作台       │                                       │
│ ▌对话  ←默认 │  ┌─────────────────────────────────┐   │
│  烽火急报    │  │  Agent 对话（现有 AgentChat 原样）│   │
│  热点列表    │  └─────────────────────────────────┘   │
│             │                                       │
│ 治理         │  （同一时刻只显示一个视图）              │
│  关键词      │                                       │
│             │                                       │
│ 访问口令     │                                       │
└─────────────┴───────────────────────────────────────┘
```

四条视图路由（URL hash，无路由库、零依赖）：

| 视图 key | 侧栏分组 | 侧栏文案 | hash | 显示内容 |
|---|---|---|---|---|
| `chat`（默认） | 工作台 | 对话 | `#/chat` | `AgentChat` |
| `flare` | 工作台 | 烽火急报 | `#/flare` | `FlareAlert` |
| `beacons` | 工作台 | 热点列表 | `#/beacons` | `ProbeCard` + `BeaconBoard`（探针状态条挪到本视图顶部） |
| `terms` | 治理 | 关键词 | `#/terms` | `WatchTermBoard` |

- 页头 `compass__header` 四个视图共用、始终显示（首屏大标题改版不进本步）。
- 刷新 / 直接打开 `#/beacons` 停留该视图；浏览器前进后退在视图间切换（`hashchange` 天然支持）；未知 hash / 空 hash / 旧锚点 `#section-*` 一律回退 `chat`。
- 切换视图时 `window.scrollTo(0, 0)`，避免在长列表底部切到短视图时看到空白。

## 2. 关键决策：四个视图全部挂载，用 `hidden` 切换（不条件渲染）

`.compass__content` 内同时渲染 4 个视图容器，非当前视图加 HTML `hidden` 属性；CSS `.compass__view[hidden] { display: none; }`。

理由（实现时不要改成条件渲染）：

1. **对话记录切走不丢**：`AgentChat` 的对话 state 在组件内部，卸载就清空。
2. **数据不重拉**：4 个业务 hook 都在 `App` 顶层，行为不变。
3. **既有渲染测试几乎全部继续成立**：`web/tests` 里有 12 个文件 `renderToString(<App/>)` 后直接断言各板块钩子（`beacon-list`/`sweep-panel`/`watch-term-*`/`step29-layout` 等）；全量挂载让这些测试零改动通过，**只改写 2 条旧外壳断言**（`app-shell.test.tsx` 第 2 条锚点契约、`agent-chat.test.ts` 第 13 条挂载点断言）。
4. 隐藏视图不进可访问树、不占布局、不可聚焦。

## 3. 路由模块：新建 `web/src/views.ts`（纯函数，无 DOM）

```ts
export type CompassView = 'chat' | 'flare' | 'beacons' | 'terms'

export const DEFAULT_VIEW: CompassView = 'chat'
export const VIEW_KEYS: readonly CompassView[] = ['chat', 'flare', 'beacons', 'terms']

// '#/beacons' → 'beacons'；'#/beacons/' 也认；空串 / 未知 / 旧锚点 '#section-flare' → 'chat'
export function resolveView(hash: string): CompassView
```

- `resolveView` 规则：去掉开头 `#` 与任意 `/`、去掉末尾 `/`，结果在 `VIEW_KEYS` 中则返回，否则 `DEFAULT_VIEW`。
- 另导出 `viewHref(view: CompassView): string` 返回 `` `#/${view}` ``。

## 4. 视图 Hook：新建 `web/src/state/useActiveView.ts`

```ts
export function useActiveView(): CompassView
```

- `useState<CompassView>(() => typeof window === 'undefined' ? 'chat' : resolveView(window.location.hash))`（SSR / `node --test` 没有 `window`，必须走 'chat'）。
- `useEffect`：`sync()` 一次 + 监听 `hashchange`（清理时 `removeEventListener`），把 `resolveView(window.location.hash)` 写回 state。
- 第二个 `useEffect([view])`：`window.scrollTo(0, 0)`。
- 不写 `history.replaceState`，不强制改写 URL。

## 5. `web/src/App.tsx` 改动（只动这一处 JSX 结构）

### 5.1 侧栏

`compass__brand` 之后、`compass__token` 之前改为两组：

```tsx
<div className="compass__nav-group">工作台</div>
<nav className="compass__nav" aria-label="工作台导航">
  <a className="compass__nav-item" href="#/chat" aria-current={view === 'chat' ? 'page' : undefined}>对话</a>
  <a className="compass__nav-item" href="#/flare" aria-current={view === 'flare' ? 'page' : undefined}>烽火急报</a>
  <a className="compass__nav-item" href="#/beacons" aria-current={view === 'beacons' ? 'page' : undefined}>热点列表</a>
</nav>
<div className="compass__nav-group">治理</div>
<nav className="compass__nav" aria-label="治理导航">
  <a className="compass__nav-item" href="#/terms" aria-current={view === 'terms' ? 'page' : undefined}>关键词</a>
</nav>
```

- 文案变更仅两处：导航项「Agent 对话」→「对话」；新增分组小标「治理」。
- `href` 写在 `aria-current` **之前**（测试按 `href="#/chat"[^>]*aria-current="page"` 匹配）。
- 不挂 `onClick`，靠原生 hash 跳转 + `hashchange`。
- 保留 `compass__nav-item` 类名与 `compass__nav` 类名（CSS 与旧测试依赖）。

### 5.2 内容区

`compass__header` 之后改为 4 个视图容器（顺序固定：chat → flare → beacons → terms）：

```tsx
<div className="compass__content">
  <header className="compass__header">…不动…</header>

  <div className="compass__view" data-view="chat" hidden={view !== 'chat'}>
    <AgentChat />
  </div>
  <div className="compass__view" data-view="flare" hidden={view !== 'flare'}>
    <FlareAlert latestFlare={latestFlare} flareEvents={flareEvents} />
  </div>
  <div className="compass__view" data-view="beacons" hidden={view !== 'beacons'}>
    <ProbeCard probe={probe} />
    <BeaconBoard {...sweep} {...views} />
  </div>
  <div className="compass__view" data-view="terms" hidden={view !== 'terms'}>
    <WatchTermBoard {...terms} />
  </div>
</div>
```

- 旧的 `<div className="compass__section" id="section-*">` 与 `id="section-agent"` 全部去掉（不再是锚点目标）。
- hooks 调用、`useActiveView()` 放在 `App` 顶部、解构与传参一字不动。
- 属性顺序：`className` → `data-view` → `hidden`（React 输出 `<div class="compass__view" data-view="beacons" hidden="">`）。

## 6. CSS：只改 `web/src/styles/base.css`，新增 2 小节

```css
/* 视图容器：同一时刻只显示当前视图；hidden 由 HTML 属性控制 */
.compass__view {
  display: flex;
  flex-direction: column;
  gap: 22px;
  min-width: 0;
}

.compass__view[hidden] {
  display: none;
}

/* 当前视图导航项：朱砂字 + 淡朱砂底 + 左侧朱砂竖条（与 hover 同一套配色） */
.compass__nav-item[aria-current='page'] {
  color: var(--cinnabar);
  background: var(--cinnabar-bg);
}

.compass__nav-item[aria-current='page']::before {
  background: var(--cinnabar);
}
```

- 复用现有令牌 `--cinnabar` / `--cinnabar-bg`，**不新增令牌**，不动 `tokens.css`。
- `.compass__content` 的 `gap: 22px` 保留（header 与当前视图之间保持原间距；隐藏视图不参与 flex gap）。
- `responsive.css` 不改：`≤900px` 时两个 `.compass__nav` 各自横排 wrap 即可（`.compass__nav` 规则本就适用）；`::before` 已 `display: none`，选中态靠朱砂字 + 淡底仍可辨。
- 其他 CSS 文件一律不打开。

## 7. 测试（TDD，先红后绿）

### 7.1 新增 `web/tests/workbench-view.test.ts`（2 条，纯函数）

1. 合法路由：`resolveView('#/chat')==='chat'`、`'#/flare'`、`'#/beacons'`、`'#/terms'`、`'#/beacons/'==='beacons'`。
2. 兜底：`resolveView('')==='chat'`、`'#/'==='chat'`、`'#/nope'==='chat'`、`'#section-flare'==='chat'`；并断言 `viewHref('beacons')==='#/beacons'`。

### 7.2 新增 `web/tests/workbench-shell.test.tsx`（4 条，`renderToString(React.createElement(App))`）

1. **默认视图 = 对话**：HTML 含 `<div class="compass__view" data-view="chat">`（无 `hidden`）；含 `<div class="compass__view" data-view="beacons" hidden="">`、同理 `flare`、`terms` 各带 `hidden=""`。
2. **视图容器恰好 4 个**：`split('class="compass__view"').length - 1 === 4`；匹配 `/<div class="compass__view"[^>]*hidden=""/g` 恰好 3 个。
3. **四板块仍全量挂载**（防被改成条件渲染）：HTML 同时含 `class="agent-chat"`、`class="flare-alert"`、`class="beacon-board"`、`class="watchterm-board"`、`probe-card`。
4. **侧栏两组导航 + 顺序**：`compass__nav-group` 出现 2 次且分别含 `工作台`、`治理`；`href="#/chat"` 的索引 < `href="#/flare"` < `href="#/beacons"` < `href="#/terms"`。

### 7.3 改写既有测试里的 2 条旧外壳断言（其余不动）

**a. `web/tests/app-shell.test.tsx`**：第 1 条（双栏外壳、印章、内容区）、第 3 条（旧类名钩子）**不动**；第 2 条「侧栏导航锚点均有对应目标 id」整条替换为：

```ts
test('侧栏导航改为哈希路由视图链接，当前页 aria-current 唯一', () => {
  const html = renderToString(React.createElement(App))
  for (const href of ['#/chat', '#/flare', '#/beacons', '#/terms']) {
    assert.ok(html.includes(`href="${href}"`), `侧栏应有 href="${href}"，实际输出：${html}`)
  }
  assert.ok(
    /href="#\/chat"[^>]*aria-current="page"/.test(html),
    `默认当前项应为「对话」（href="#/chat" 带 aria-current="page"），实际输出：${html}`
  )
  assert.equal(
    html.split('aria-current="page"').length - 1,
    1,
    'aria-current="page" 应恰好出现 1 次'
  )
})
```

**b. `web/tests/agent-chat.test.ts`**：只改第 13 条（`test('13. App 渲染结果含聊天框根元素、侧栏锚点与挂载点'`）断言部分，测试编号与总数不变：

```ts
test('13. App 渲染结果含聊天框根元素与对话视图容器', () => {
  const html = renderToString(React.createElement(App))

  assert.ok(html.includes('class="agent-chat"'), `应有 class="agent-chat" 的聊天框，实际输出：${html}`)
  assert.ok(
    html.includes('<div class="compass__view" data-view="chat">'),
    `对话应挂在默认可见的 chat 视图容器里，实际输出：${html}`
  )
})
```

其余测试（1–12、14–24 及另外 11 个渲染 App 的文件）一条不改。

### 7.4 红绿口径

- 基线（Step 25 绿阶段后）：`web` 133 条全绿。
- **红阶段**：新增 6 条 + 改写 2 条全红（`workbench-view.test.ts` 因 `../src/views.ts` 不存在模块加载失败；其余断言不符；`agent-chat.test.ts` 因整个文件测试 13 断言不符计 1 红），旧 131 条绿 → **131 绿 / 8 红 / 139 总**。红阶段输出贴原文。
- **绿阶段**：**139/139 全绿**；`npm run build` exit 0；`node src/styles/check-css-vars.mjs` 未定义 0 / 未引用 0（闸门输出贴原文）；`npx tsc --noEmit --noUnusedLocals` 仅剩既有 `SweepFilteredHint.tsx` TS6133。

## 8. 允许改动的文件（白名单，多一个都停手回报）

| 操作 | 文件 |
|---|---|
| 新建 | `web/src/views.ts`、`web/src/state/useActiveView.ts`、`web/tests/workbench-view.test.ts`、`web/tests/workbench-shell.test.tsx` |
| 修改 | `web/src/App.tsx`、`web/src/styles/base.css`、`web/tests/app-shell.test.tsx`（仅第 2 条）、`web/tests/agent-chat.test.ts`（仅第 13 条） |

**不碰**：`components/*`、`AgentChat.tsx`、`agent-chat.ts`、`styles/agent.css`、其他 `styles/*.css`、`tokens.css`、`index.css`、`state/*` 其他文件、`api/**`、`skills/**`、`specs/design/**`、任何测试文件（除 §7.3）、任何依赖与配置。

## 9. 硬边界

1. 文案只允许两处变化：导航「Agent 对话」→「对话」；新增分组标「治理」。其余全部不动。
2. 不改 `AgentChat` / `FlareAlert` / `ProbeCard` / `BeaconBoard` / `WatchTermBoard` 内部任何一行。
3. 视图必须全量挂载 + `hidden`，不得条件渲染。
4. `#section-*` 锚点 id 与 `href="#section-*"` 全部移除，不留兼容锚点。
5. 不新增依赖、不引入路由库、不改 `vite.config` 与 `package.json`。
6. 只有 `base.css` 加 §6 的 5 个规则块，不新增令牌，不动 `check-css-vars.mjs`。
7. 不提交、不推送。

## 10. 验收步骤（Trae 回报 + 验收方复核）

1. **红阶段**：新建/改写 §7 测试，跑 `web` 测试贴红输出（口径 §7.4：132 绿 / 7 红 / 139）。
2. **实现**：按 §3 → §4 → §5 → §6 落地。
3. **绿阶段**（web 测试须先起 api 3001 并等端口就绪）：
   - `web` 测试 **139/139**（贴末尾计数行原文）；
   - `npm run build` exit 0；
   - `node src/styles/check-css-vars.mjs` 未定义 0 / 未引用 0（贴原文）；
   - `npx tsc --noEmit --noUnusedLocals` 输出（只允许既有 TS6133）；
   - `git diff --stat` 与 `git status --short`，确认改动只落在 §8 白名单；
   - 回报里附 `App.tsx` 新结构全文（或完整 diff），并逐条对照 §5 / §6。
4. **验收方**：实机起 3001 + 5173，用浏览器/截图核对：默认首屏=对话；点侧栏四项分别切换且只有当前板块可见；选中项朱砂字 + 淡底；刷新 `#/beacons` 仍停留；后退回到上一视图；切到 关键词 再切回 对话 时已发过的对话记录还在；390 宽无横向溢出、顶栏导航仍可点。

## 11. 遗留（不在本步）

- Step 31（选项 2）：对话首屏按 `ui-preview.html` 重做（大标题 + 4 个 chips + 大输入框 + 建议列表 + 底部提示）。
- 后续可加视图：信息源管理、巡检设置独立成页（目前巡检区仍在热点列表视图内）。
