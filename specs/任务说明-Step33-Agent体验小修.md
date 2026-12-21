# Step 33：Agent 体验小修（任务说明）

> 给 Trae 执行。**单批：红 → 实现 → 绿，一次回报。不提交、不推送。**

## 0. 目标锚点（本步只做这四件，不扩范围）

| # | 问题 | 现状证据 | 修完的样子 |
| --- | --- | --- | --- |
| 1 | `loop.ts` 空串 `finalAnswer` 提前结束 | `api/src/modules/agent/loop.ts`：`if (typeof turn.finalAnswer === 'string')` 对 `''` 也为真，立刻 emit 一条空答案帧并 `return`，吞掉本轮 toolCalls | 空串（含纯空格）不算最终答案，继续按 toolCalls / content 分支走；`onStep` 不再出现空答案帧 |
| 2 | 聊天不自动滚动 | `web/src/AgentChat.tsx` 无任何 scroll 逻辑；SSE 每帧追加后新条目在视口外 | 每追加一条 entry，页面滚到 composer 底部，最新条目与输入框可见 |
| 3 | `run_sweep` execute 无单测 | `api/tests/agent-tools.test.ts` 14~19 条覆盖其余工具，无 `createRunSweepTool` 的测试 | 补 1 条覆盖三分支：runner 未就绪 / isRunning busy / 成功 |
| 4 | `tsc` 闸门被既有 TS6133 卡住 | `web/src/SweepFilteredHint.tsx` 第 1 行 `import React from 'react'` 未使用（新 JSX transform 不需要），`tsc --noEmit --noUnusedLocals` 恒 exit 1 | 删这一行 import，`tsc` exit 0，从此可当零错误闸门 |

**非目标**：不改 Agent 的 prompt、不改 SSE 帧协议、不改任何业务组件/样式/令牌、不引入依赖、不动 `specs/design/水墨山水.*`。

## 1. 现状基线（现场实跑，不是推算）

- `api npm test`：**197/197**（2026-12-21 实跑）
- `web npm test`：**148/148**（2026-12-21 实跑，需先起 api 3001）
- `web npx tsc --noEmit --noUnusedLocals`：**exit 1**，仅 `SweepFilteredHint.tsx(1,8) TS6133`
- 两个测试文件的既有条目：`agent-loop.test.ts` 1~6 条、`agent-tools.test.ts` 14~19 条。

## 2. 修法细则

### 2.1 `api/src/modules/agent/loop.ts`（仅一行）

把首轮判定从：

```ts
if (typeof turn.finalAnswer === 'string') {
```

改为：

```ts
if (typeof turn.finalAnswer === 'string' && turn.finalAnswer.trim() !== '') {
```

- 空串 / 纯空格的 `finalAnswer` 落到下面的 `toolCalls` 分支：有工具就执行，没工具就用 `content`（若非空）当答案，都没有就 `continue` 进入下一轮。
- **不改**末尾「轮数用尽」兜底的 `finalTurn.finalAnswer ?? finalTurn.content ?? ''`——那是最后一次机会，空串也 return，避免死循环；本步不动。
- 注释同步说明「空答案不算答案」，一行即可。

### 2.2 `web/src/AgentChat.tsx`（自动滚动）

- 顶部 import 改为 `import { useEffect, useRef, useState } from 'react'`（只加 `useEffect`）。
- 新增 `const composerRef = useRef<HTMLFormElement>(null)`，**挂在 composer 的 `<form>` 上**（`ref={composerRef}`，与现有 `className`/`onSubmit` 并列）。
- 新增一个 effect：

```ts
useEffect(() => {
  if (state.entries.length === 0) return
  composerRef.current?.scrollIntoView({ block: 'end' })
}, [state.entries.length])
```

- 依赖只写 `state.entries.length`，**不要**写 `state.entries`（数组每帧都换引用，会重复滚）。
- 用 `scrollIntoView({ block: 'end' })`，不写 `behavior: 'smooth'`（SSE 多帧时 smooth 动画会叠加抖动）。
- `useEffect` 在 SSR 不执行，现有 `renderToString` 测试不受影响；不要为此改任何测试断言。
- 不改 `consume` / `handleSubmit` / `fillInput` / `appendError` / `STEP_LABELS` / `stepLabel` 一行。

### 2.3 `api/tests/agent-tools.test.ts`（补 1 条，编号 20）

先在该文件顶部 import 区加一行（紧挨其他 `create*Tool` 的 import）：

```ts
import { createRunSweepTool } from '../src/modules/agent/tools/run-sweep.js'
```

再在文件末尾追加：

```ts
test('20. run_sweep 三分支：runner 未就绪 / busy / 成功，返回值都带 ok 且不抛', async () => {
  // 完整假快照：避开与文件顶部 fakeSnapshot 重名，也不靠 as never 绕过类型
  const sweepSnapshot: SweepSnapshot = {
    sweptAt: '2026-12-21T02:00:00.000Z',
    beacons: [collectedBeacons[0], collectedBeacons[1], collectedBeacons[0]],
    matches: [{ beaconId: 'stzb-1', matchedTerms: ['率土'] }],
    audits: [],
    model: 'test-model',
    status: 'ok',
  }

  const notReady = createRunSweepTool(() => null)
  const notReadyResult = (await notReady.execute({})) as { ok?: boolean; reasons?: string[] }
  assert.equal(notReadyResult.ok, false, 'runner 未就绪应 ok:false')
  assert.ok(Array.isArray(notReadyResult.reasons) && notReadyResult.reasons.length > 0, '未就绪应给原因')

  const busy = createRunSweepTool(() => ({
    isRunning: () => true,
    run: async () => sweepSnapshot,
  }))
  const busyResult = (await busy.execute({})) as { ok?: boolean; busy?: boolean }
  assert.equal(busyResult.ok, false, 'busy 应 ok:false')
  assert.equal(busyResult.busy, true, 'busy 应带 busy:true')

  let runs = 0
  const okTool = createRunSweepTool(() => ({
    isRunning: () => false,
    run: async () => {
      runs += 1
      return sweepSnapshot
    },
  }))
  const okResult = (await okTool.execute({})) as { ok?: boolean; beacons?: number; matches?: number }
  assert.equal(runs, 1, `成功分支应恰好 run 一次，实际 ${runs}`)
  assert.equal(okResult.ok, true, '成功应 ok:true')
  assert.equal(okResult.beacons, 3, 'beacons 应透传条数')
  assert.equal(okResult.matches, 1, 'matches 应透传条数')
})
```

- **这是「补覆盖型测试」**：`createRunSweepTool` 已存在且行为正确，**红阶段这一条就是绿的**。这是本步唯一例外，不硬凑红因，也不许为了让它变红去改实现。
- 假快照复用文件顶部已有的 `collectedBeacons`，只新建 `sweepSnapshot` 一个局部常量，命名不与顶部 `fakeSnapshot` 冲突；`SweepSnapshot` 类型顶部已 import，不用再加。

### 2.4 新增 `api/tests/agent-loop.test.ts` 2 条（编号 7、8）

在文件末尾追加，**只 import 已存在的 `runAgentLoop` / `fakeTool` / `LlmTurn`**（红阶段不建新模块，保证红因全是 `ERR_ASSERTION`）：

```ts
test('7. 空串 finalAnswer 不算答案：首轮空串、次轮真答案，应调两次 llm 且只 emit 一条非空答案', async () => {
  let calls = 0
  const llm = async (): Promise<LlmTurn> => {
    calls += 1
    return { finalAnswer: calls === 1 ? '   ' : '这才是答案' }
  }
  const steps: AgentStep[] = []
  const answer = await runAgentLoop('测试空串', { llm, tools: [], onStep: (step) => steps.push(step) })

  assert.equal(calls, 2, `空串不应提前结束，llm 应调 2 次，实际 ${calls} 次`)
  assert.equal(answer, '这才是答案', `应返回第二轮答案，实际：${JSON.stringify(answer)}`)
  assert.deepEqual(
    steps.map((step) => step.kind),
    ['answer'],
    `应只 emit 一条 answer，实际：${JSON.stringify(steps)}`
  )
  assert.ok(steps[0].text.trim().length > 0, `answer 帧不应是空串，实际：${JSON.stringify(steps[0].text)}`)
})

test('8. 空串 finalAnswer 带 toolCalls：不应吞掉工具，照常执行并收敛', async () => {
  let executed = 0
  const tool = fakeTool('get_latest', async () => {
    executed += 1
    return { beaconCount: 2 }
  })
  let calls = 0
  const llm = async (): Promise<LlmTurn> => {
    calls += 1
    if (calls === 1) {
      return { finalAnswer: '', toolCalls: [{ id: 'call-1', name: 'get_latest', arguments: {} }] }
    }
    return { finalAnswer: '工具后答案' }
  }
  const steps: AgentStep[] = []
  const answer = await runAgentLoop('空串带工具', {
    llm,
    tools: [tool],
    onStep: (step) => steps.push(step),
  })

  assert.equal(executed, 1, `工具应执行 1 次，实际 ${executed} 次`)
  assert.equal(answer, '工具后答案', `应返回工具后的答案，实际：${JSON.stringify(answer)}`)
  assert.deepEqual(
    steps.map((step) => step.kind),
    ['tool-call', 'tool-result', 'answer'],
    `帧序应为 tool-call/tool-result/answer，实际：${JSON.stringify(steps)}`
  )
})
```

### 2.5 `web/src/SweepFilteredHint.tsx`（删 1 行）

删除第 1 行 `import React from 'react'`，其余逐字不动。

## 3. 测试与红绿口径（基线实跑：api 197 / web 148）

- 新增 3 条 api 测试：第 7、8 条（抓 bug，红阶段必红）、第 20 条（补覆盖，红阶段即绿）。
- **红阶段**：api **198 绿 / 2 红 / 200 总**，web **148/148**（本步 web 不改测试）。2 条红首行必须全是 `ERR_ASSERTION`；第 20 条必须是绿的。
  - 红阶段 `tsc --noEmit --noUnusedLocals` 仍是 exit 1（TS6133 还没删）——这是第 4 项的"红"，属预期，不算测试红。
- **绿阶段**：api **200/200**、web **148/148**、`npm run build` exit 0、CSS 变量闸门 0/0、`npx tsc --noEmit --noUnusedLocals` **exit 0**（TS6133 已清，第一次真正零错误）。

## 4. 允许改动的文件（白名单，多一个停手回报）

| 动作 | 文件 |
| --- | --- |
| 修改 | `api/src/modules/agent/loop.ts`（仅 2.1 的一行 + 注释） |
| 修改 | `api/tests/agent-loop.test.ts`（仅追加 7、8 两条） |
| 修改 | `api/tests/agent-tools.test.ts`（仅追加第 20 条） |
| 修改 | `web/src/AgentChat.tsx`（仅 import + ref + effect + form 上加 ref） |
| 修改 | `web/src/SweepFilteredHint.tsx`（仅删第 1 行 import） |

**严格不动**：`agent-chat.ts`、`agent.css`、任何 components/state/views/tokens/api 其他模块、`specs/*.md`（我写）、`api/data/sources.json`。不新增文件、不新增依赖。

## 5. 硬边界

1. 第 20 条在红阶段就是绿的——**不许**为凑红去改 `run-sweep.ts`。
2. 自动滚动依赖只写 `state.entries.length`，不写整个数组；不写 `behavior: 'smooth'`。
3. 末尾"轮数用尽"兜底不改；`SYSTEM_PROMPT` 不改。
4. `tsc` 从 exit 1 变 exit 0 是本步验收项，别用 `// @ts-ignore` 或 `noUnusedLocals: false` 绕过。
5. 所有测试断言只锁行为与文案，不锁 React 属性顺序。

## 6. 验收步骤

**Trae**：

1. **红阶段**：先追加 §2.4 的 2 条 + §2.3 的第 20 条（**不要**先改实现），起 api 3001 等就绪后跑 `api npm test`，贴计数原文与 2 条红首行；核对 198 绿 / 2 红 / 200 总、2 条全 `ERR_ASSERTION`、第 20 条绿。数字不符 → 停手贴原文，不改断言、不实现。
2. **实现**：按 §2.1 → §2.2 → §2.5 落地（第 20 条对应的实现已存在，不用改）。
3. **绿阶段**：跑完贴原文：
   - `cd api && npm test` → 200/200
   - `cd api && npx tsc --noEmit` → exit 0
   - `cd web && npm test`（先起 api 3001）→ 148/148
   - `cd web && npm run build` → exit 0
   - `cd web && node src/styles/check-css-vars.mjs` → 0/0
   - `cd web && npx tsc --noEmit --noUnusedLocals` → **exit 0**
   - `git diff --stat` 与 `git status --short`（对照 §4 白名单）
4. 回报：红阶段原文与计数、绿阶段全部命令原文、`loop.ts` 与 `AgentChat.tsx` 的 diff、白名单逐项核对、偏离说明。不提交、不推送。

**验收方（我）**：

1. 复跑六道闸门，核对数字。
2. 逐条对 diff，确认白名单外零改动。
3. 实机 CDP：起 api + web，打开 `#/chat`，发一条消息，确认页面自动滚到 composer 底部、最新条目与输入框可见；切视图再回来仍正常。
4. 通过后补 §7 验收记录与路线说明进度行；提交推送等用户发话。

## 7. 验收记录（Step 33）

**验收时间**：2026-12-21　**验收方**：方案 AI（乐乐）　**结论**：✅ 通过，六道闸门全部由验收方独立复跑，与 Trae 回报一字不差；实机 CDP 确认自动滚动生效。

### 7.1 六道闸门（验收方复跑原文）

| # | 命令 | 结果 | EXIT |
| --- | --- | --- | --- |
| 1 | `cd api && npm test` | `# tests 200 / # pass 200 / # fail 0`（duration 5576ms） | 0 |
| 2 | `cd api && npx tsc --noEmit` | 无输出 | 0 |
| 3 | `cd web && npm test`（先起 api 3001，`/api/sources` HTTP=200） | `# tests 148 / # pass 148 / # fail 0`（duration 4980ms） | 0 |
| 4 | `cd web && npm run build` | `✓ 43 modules transformed` / `built in 1.63s` | 0 |
| 5 | `cd web && node src/styles/check-css-vars.mjs` | 14 文件，引用未定义 0 / 定义未引用 0 | 0 |
| 6 | `cd web && npx tsc --noEmit --noUnusedLocals` | 无输出（Step 25 挂着的 TS6133 已清） | 0 |

### 7.2 白名单与 diff 核对

`git status --short` + `git diff --stat` 实测：改动恰为 §4 白名单 5 文件，100 insertions / 6 deletions，无新增源码、无新增依赖。逐行核对：

- `loop.ts`：首轮判定改 `typeof turn.finalAnswer === 'string' && turn.finalAnswer.trim() !== ''`，注释同步；末尾「轮数用尽」兜底、注释其余部分未动。
- `AgentChat.tsx`：import 只加 `useEffect`；新增 `composerRef`；effect 依赖仅 `state.entries.length`、用 `scrollIntoView({ block: 'end' })` 无 smooth；form 加 `ref`；`consume`/`handleSubmit`/`fillInput`/`appendError`/`STEP_LABELS`/`stepLabel` 一行未动。
- `SweepFilteredHint.tsx`：仅删第 1 行 `import React`。
- `agent-loop.test.ts`：追加 7、8 两条，与 §2.4 逐字一致；`agent-tools.test.ts`：import `createRunSweepTool` + 追加第 20 条，与 §2.3 逐字一致。

未跟踪遗留：`specs/design/水墨山水.miora`、`specs/design/水墨山水.png`（Step 28 设计稿，非本步产物）、本 spec。

### 7.3 实机 CDP（browser_id=1，5173 + 3001）

1. 打开 `#/chat`：hero、4 chips、大输入框、建议列表、底部提示齐全，首屏正常。
2. 输入框填「汇总今日热点」→ 点发送：用户气泡、结果帧、composer 依次追加，**页面自动滚到底部**——最新条目与输入框同屏可见，自动滚动生效。结果帧为 `Agent 执行失败：AI 调用失败：HTTP 401`，是已知的真实 key 无效降级帧，非页面 bug。
3. 切 `#/flare` 再切回 `#/chat`：对话历史与输入区状态保留，符合 Step 30 全量挂载 + `hidden` 切换的设计。

### 7.4 Trae 三点补充的裁决

1. **红阶段自证不完整**（单跑贴 `tests 7 / pass 7`，但 `agent-tools.test.ts` 有 20 条）：属证据瑕疵，不影响结论——验收方已独立复跑 api 200/200 全量覆盖，两条红首行是 `ERR_ASSERTION`、第 20 条红阶段即绿均由我复算确认。**记录，不放行口径变动**。
2. **`scrollIntoView` 会拽回**：规格 §2.2 明确「依赖只写 `state.entries.length`、不写 smooth」，即每次追加都滚到底，这是**规格定下的设计取舍**，实现无偏离。当前对话仅一轮、内容不足一屏，无法实机复现被拽回的体感；确属真实体验问题，但**不在本步修**（本步非目标：不改业务组件/样式），记为已知限制留后续 Step 评估。
3. **空答案兜底仍留口子**：规格 §2.1 已明确「末尾「轮数用尽」兜底不动——最后一次机会，空串也 return，避免死循环」，这是**刻意保留的边界**，不是遗漏。要彻底关掉需改兜底文案，超出本步范围，记为已知限制。

### 7.5 交付状态

未提交、未推送（等用户发话）。验收用 api 3001 / web 5173 服务已停。其它挂着项（Step 32 `sources.json` 缺失兜底、`check-css-vars.mjs` 正则误判、Step 28 两项对比度、Step 24 四个待裁决项）均不在本步范围，保持挂起。
