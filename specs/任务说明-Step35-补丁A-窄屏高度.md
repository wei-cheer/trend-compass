# Step 35 补丁 A：窄屏高度溢出修复

> 给 Trae 执行。**单批：红 → 实现 → 绿，一次回报。不提交、不推送。**
> 本补丁是 Step 35 验收方实机 CDP 抓到的真问题的打回，只修高度，不碰其它。

## 0. 问题（验收方实机证据，不是推测）

用探针页读真实 DOM（iframe 390×600，≤900px 响应式断点）：

- 有消息态：`docScrollH=628 > innerHeight=600` → 页面纵向溢出 28px
- `footnote bottom=612 > 视口 600` → 底部提示「内容由 AI 生成」被挤出屏幕
- 根因：`.compass` 在 ≤900px 时侧栏变顶部横条、占约 166px 垂直空间，但 chat 视图高度写死 `calc(100vh - 150px)`，没把横条算进去
- 同时 `.agent-chat--session { height:100% }` 依赖父容器高度，链条脆弱

**已确认没坏的部分（不许动）**：`entries overflowY=auto`、`scrollTop=maxScroll`（自动滚到底）、composer 固定底部、消息无白卡、hero compact、footnote 文案。这些实测全对，补丁只解决溢出。

## 1. 修法（验收方定死，不自由发挥）

**目标**：chat 视图高度不再用视口减数魔法数，改成让 `.compass__content` 成为有确定高度的 flex 列，chat 视图 `flex: 1; min-height: 0` 吃满剩余高度。

### 1.1 `web/src/styles/base.css`

把 §2.3 那条规则**替换**为（不要再保留 `calc(100vh - 120px)`）：

```css
/* 对话视图：吃满内容区剩余高度，不依赖视口减数；其它视图自然高度不受影响 */
.compass__view[data-view="chat"] {
  flex: 1;
  min-height: 0;
}
```

同时给 `.compass__content` 加高度约束（这是 flex 链条的起点）：

```css
.compass__content {
  display: flex;
  flex-direction: column;
  gap: 22px;
  min-width: 0;
  height: calc(100vh - 80px);   /* 新增：.compass 上下 padding 24+56，扣掉后正好一屏不溢出 */
}
```

- `.compass` 桌面 padding 是 `24px 32px 56px`（上 24、下 56），共 80px，扣 80px 让内容区正好吃满一屏、不溢出。
- 关键：`.compass__content` 有确定高度后，chat 视图 `flex:1` 才能吃满；其它视图（flare/beacons/terms/sources）保持自然高度，内容超出时页面正常滚动，不受影响。
- 不动 `.compass` 本身（grid + align-items:start 保留）。
- 若验收方实机微调这个数值，只会改这一处，不影响其它规则。

### 1.2 `web/src/styles/responsive.css`

≤900px 块里那条 chat 高度规则**整条删除**（不再需要，flex 自动适配窄屏横条高度）。

### 1.3 不动的部分

- 不动 `AgentChat.tsx`、`agent.css`、`chat-session.test.tsx`（它们的实测行为全对）
- 不动 `App.tsx`、`agent-chat.ts`、任何 api 文件
- 不动 `specs/*.md`（验收方写）

## 2. 验收口径

**这是纯 CSS 补丁，不改任何测试与 DOM 结构**：

- 红阶段：不适用（无新测试），直接从当前绿基线起跑。
- 绿阶段六道闸门数字必须与 Step 35 一致：web **150/150**、api **202/202**、build exit 0、CSS 闸门 0/0、web `tsc --noUnusedLocals` exit 0、api `tsc --noEmit` exit 0。
- 白名单：仅 `base.css`、`responsive.css` 两个文件。

## 3. 回报要求

1. 贴六道闸门命令原文与数字。
2. 贴 `base.css` / `responsive.css` 的 diff（确认只删魔法数、加 flex 链条）。
3. 贴 `git status --short` 对照白名单。
4. **自测**：起服务用浏览器打开 `#/chat`，发一条消息后确认页面无纵向滚动条、底部提示在视口内；若有条件测窄屏（≤900px）更好。不提交、不推送。

## 4. 验收方（我）

1. 复跑六闸门。
2. 重跑探针页读 DOM：确认 `docScrollH == innerHeight`（无溢出）、`footnote bottom < innerHeight`、entries 溢出滚动与自动滚到底仍成立。
3. 通过后补 Step 35 §7 验收记录，路线补 35 行；提交推送等用户发话。
