# 任务说明 Step 36：右侧会话框形态（WorkBuddy 式）

> 目标：把右侧对话区做成一个**固定会话框**——顶部会话标题栏、中间消息区可滚、底部输入框钉死；侧栏在任何宽度都常驻左侧。
>
> 这是 Step 28 起用户的原始意图（"当时只是想改右边这个会话，因为没区分，只是简单堆叠对话框和历史信息"）。Step 30 做了 hash 视图切换、Step 35 做了空态/有态拆分，都没做对形态。本步收口。

---

## 1. 目标形态（验收基准）

```
┌──────────────┬─────────────────────────────────┐
│ 侧栏（常驻）  │  ┌─── 会话框 ─────────────────┐  │
│ 对话          │  │ 热点聚合            ←会话标题│  │
│ 烽火急报      │  ├─────────────────────────────┤  │
│ 热点列表      │  │                             │  │
│ 关键词        │  │  消息区（可滚）              │  │
│ 信息源        │  │                             │  │
│              │  ├─────────────────────────────┤  │
│              │  │ [ 输入框卡片 ]         [发送] │  │
│              │  └─────────────────────────────┘  │
└──────────────┴─────────────────────────────────┘
```

三条硬指标：
- **S1 侧栏常驻左侧**：任何宽度（含 390px）侧栏都在左边，不许变顶部横条
- **S2 会话框三段式**：顶部会话标题栏固定、中间消息区 `overflow-y:auto`、底部 composer 钉死
- **S3 会话标题**：框顶部显示"热点聚合"（对齐用户给的 WorkBuddy 图）；hero 欢迎语保留在空态正文里，作为空态引导

---

## 2. 现状与要改的点

当前工作区（Step 35 首轮 + 补丁 A 均已落地未提交）：
- `AgentChat.tsx`：空态 hero/chips/composer/suggest，有消息态 compact hero/entries/composer
- `agent.css`：已有 `.agent-chat--session` 相关样式、entries 滚动、composer 固定底 —— **方向对，保留**
- `base.css`：`.compass__content { height: calc(100vh - 80px) }` + `.compass__view[data-view="chat"] { flex:1; min-height:0 }` —— **补丁 A 成果，保留**
- `responsive.css`：≤900px 把侧栏改横条、grid 单列 —— **违反 S1，必须改**

要改三处：
1. **加会话标题栏**（新 DOM）：框顶部一条，文案"热点聚合"
2. **改成会话框**：给 `.agent-chat` 加边框/背景/圆角，让三段有明确边界
3. **侧栏常驻**：删掉 ≤900px 横条规则，窄屏侧栏保留在左

---

## 3. 白名单（只动这 4 个文件，多一个停手回报）

1. `web/src/AgentChat.tsx`
2. `web/src/styles/agent.css`
3. `web/src/styles/responsive.css`
4. `web/tests/chat-session-frame.test.tsx`（新建，只放 §6 的 2 条）

**不动**：`base.css`、`App.tsx`、`agent-chat.ts`、`api/**`、**任何既有测试（含 `chat-hero.test.tsx` / `chat-session.test.tsx`）**、`specs/*.md`。

---

## 4. 实现规格

### 4.1 DOM 骨架（AgentChat.tsx）

在 `AgentChat.tsx` 的 `<section className="agent-chat...">` 内部、**hero 之前**插入会话标题栏：

```tsx
<section className={`agent-chat${started ? ' agent-chat--session' : ''}`} data-chat-state={started ? 'active' : 'idle'}>
  {/* 新增：会话标题栏，空态/有态都显示 */}
  <header className="agent-chat__session-bar">
    <span className="agent-chat__session-title">热点聚合</span>
  </header>

  <header className={`agent-chat__hero${started ? ' agent-chat__hero--compact' : ''}`}>
    …三段内容逐字不动（eyebrow / headline / subtitle）…
  </header>
  …其余分支（started ? entries+composer : chips+composer+suggest）一字不动…
  <p className="agent-chat__footnote">内容由 AI 生成，请核实重要信息</p>
</section>
```

关键：
- **hero 三段 DOM 必须原样保留**（eyebrow `TREND COMPASS · AGENT`、headline `热点罗盘，我帮你盯`、subtitle 原文），`chat-hero.test.tsx` 7 条全靠它，删一个字就红。
- **chips / composer / suggest 的 DOM 顺序原样保留**（chips → composer → suggest），`chat-hero.test.tsx` 第 2/4/5 条锁这个顺序。
- `data-chat-state` / `agent-chat--session` 类名保留，`chat-session.test.tsx` 第 1 条锁 active 标记。
- `initialEntries` 测试注入口、`bodyRef`/`entriesRef` 滚动逻辑、`consume`/`handleSubmit` 全部一字不动。
- **唯一新增**就是 `agent-chat__session-bar` 这一段（3 行 JSX）。

### 4.2 CSS（agent.css）

会话框边界 + 标题栏样式，**追加**在文件末尾，用 `.agent-chat` 前缀：

```css
/* 会话框：一张竖幅卡片，顶部标题栏 + 正文 + 输入区 */
.agent-chat {
  background: var(--ink-surface);
  border: 1px solid var(--ink-line);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.agent-chat__session-bar {
  flex: none;
  display: flex;
  align-items: center;
  min-height: 46px;
  padding: 0 18px;
  border-bottom: 1px solid var(--ink-line-soft);
}

.agent-chat__session-title {
  color: var(--paper);
  font-size: 13.5px;
  font-weight: 500;
  letter-spacing: 0.04em;
}
```

- 现有 `.agent-chat` 规则（display:flex / flex-direction:column / padding）保留，只**追加**上面那条里的背景/边框/圆角/overflow。
- 现有 `.agent-chat--session` / `--compact` / entries 滚动 / composer 固定样式**全部保留**。
- 空态 hero 现在在标题栏下方，视觉上成为"欢迎语"——不用改 hero 样式。

### 4.3 响应式（responsive.css）

删掉 ≤900px 块里的这几条（侧栏横条化）：
```css
.compass { grid-template-columns: 1fr; ... }        /* 改成两列 */
.compass__sidebar { position: static; flex-direction: row; ... }  /* 整条删 */
.compass__nav { flex-direction: row; ... }          /* 整条删 */
.compass__nav-item::before { display: none; }       /* 整条删 */
.compass__nav-group { display: none; }              /* 整条删：分组标题保留 */
.compass__brand-sub { display: none; }              /* 整条删：副标保留 */
```

改成窄屏侧栏保留在左（收窄宽度、收紧间距，不加横条）：
```css
@media (max-width: 900px) {
  .compass {
    grid-template-columns: 156px minmax(0, 1fr);   /* 两列，侧栏不再压顶 */
    gap: 16px;
    padding: 16px;
  }
  .compass__sidebar {
    position: sticky;
    top: 16px;
    min-height: 0;
    padding: 16px 10px;
  }
  .compass__nav-item { padding: 7px 8px 7px 11px; font-size: 12.5px; }
}
@media (max-width: 420px) {
  .compass { grid-template-columns: 118px minmax(0, 1fr); gap: 10px; padding: 12px; }
  .compass__nav-item { font-size: 12px; padding: 6px 6px 6px 10px; }
}
```

- 侧栏 5 个入口文字（对话/烽火急报/热点列表/关键词/信息源）在 118px 下要能换行显示，不许 `overflow:hidden` 截断。
- `.compass__content` / `.compass__view` 的高度规则在 `base.css`，本步不动。

---

## 5. 既有测试：零改动（硬约束）

本步**不改任何既有测试**。所有 7 条 hero 测试 + 2 条 session 测试必须全绿：
- 因为 hero 三段 DOM 原样保留（§4.1）
- 因为 chips→composer→suggest 顺序原样保留
- 因为 `data-chat-state` / `--session` 类名保留

若 Trae 发现某条既有测试红了，**停手回报**，不许改断言、不许删测试——那是实现偏离了 §4.1，回来实现。

---

## 6. 新测试（红阶段先写）

`web/tests/chat-session-frame.test.tsx`，用 `renderToString(React.createElement(AgentChat))`：

1. **会话标题栏存在**：渲染后 HTML 含 `agent-chat__session-bar`，且文本含"热点聚合"。
2. **标题栏在 hero 之前**：`indexOf('agent-chat__session-bar') < indexOf('agent-chat__hero')`。

红阶段这两条必须是 `ERR_ASSERTION`（当前 DOM 没有 session-bar）。

---

## 7. 执行顺序

1. 先新建 `chat-session-frame.test.tsx`（不碰实现）→ 跑 `web npm test` → 贴计数原文与红首行。
   - 基线：`web 150/150` + 2 新测试 = 152 总；红阶段应为 150 绿 / 2 红 / 152 总。
   - 数字不符就停手贴原文，不许改断言、不许实现（Step 34 教训）。
2. 再按 §4.1 → §4.2 → §4.3 落地。
3. 绿阶段跑完贴原文：`web npm test`(152/152) / `api npm test`(202/202，先起 api 3001) / `web build` / CSS 闸门 / `web tsc --noUnusedLocals` / `api tsc`，全部记录 exit code。
4. 贴 `git diff --stat` + `git status --short` 对照白名单，贴三处实现 diff。
5. 不提交、不推送。

---

## 8. 验收方复核项

- 独立复跑六闸门
- CDP 实机：390 宽视口看侧栏是否还在左边（S1）、会话框三段是否成立（S2）、标题栏文案（S3）
- 探针读 DOM：`docScrollH == innerHeight`、无横向溢出、侧栏 `getBoundingClientRect().left < 内容区.left`
- 切视图往返（对话 → 热点 → 对话）状态保留

---

## 9. 验收记录

（待验收后填写）
