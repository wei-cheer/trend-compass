# 任务说明 Step 20：已有关键词的别名更新（补 Step 19 的洞）

> 前置：Step 19 已验收（`specs/Step19-说明.md`），但留下一个功能缺口，见 §1。
> 本步只补这个洞，**不做** relevance 阈值过滤（那是 Step 21）。

## 0. 一句话目标

让「AI 生成别名」对**已经在清单里的关键词**也能用：点「添加」撞到 409 时，页面给出「更新别名」引导，点一下把变体写进那条已有关键词。

## 1. 为什么要做这步（方案 AI 实测确认）

Step 19 验收时我做了浏览器实测，发现：

```
关键词「率土之滨」已存在 → 填变体 → 点「添加」→ 409「该关键词已存在」→ 变体一个也存不进去
```

现有接口只有 `POST`（新建）和 `PATCH /:id/toggle`（切启用），**没有更新别名的路径**。于是 QE 这个功能只对"还没建过的关键词"有效——而老用户的关键词早就在清单里，恰恰是最常见的场景。

这不是 Step 19 实现写错，是**设计漏了"已存在时怎么办"**。本步补上。

## 2. 核心契约（别自作主张改语义）

### 2.1 `store.ts` 加一个方法（改 `api/src/modules/watchterm/store.ts`）

```ts
updateAliases(id: string, aliases: string[]): WatchTerm | null
```

规则：

1. 归一化**与 `add()` 完全一致**：`aliases.map((a) => a.trim()).filter(Boolean)`。
2. **不做去重**——`add()` 也不去重，两处语义必须一致（去重是前端 `mergeVariants` 的职责，已经在 Step 19 做了）。
3. 找不到 id → 返回 `null`，**不写文件**。
4. 找到 → 只改 `aliases`，`id / text / category / isActive / createdAt` **原样保留**；返回**新对象**，不 mutate 原对象。
5. 用现有的 `writeAll()` 原子写，不新写一套 IO。
6. 传 `[]` 是**合法操作**（清空别名），不是"没给参数"。

`WatchTermStore` 接口同步加这个方法。已确认：仓库里**没有**手写 store 字面量的地方（所有测试都用 `createWatchTermStore`），所以加方法不会破既有测试。

### 2.2 `router.ts` 加一条路由（改 `api/src/modules/watchterm/router.ts`）

```ts
PATCH /api/watch-terms/:id    body: { aliases: string[] }
```

| 情况 | 响应 |
|---|---|
| 成功 | `200 { term }` |
| `aliases` 缺失，或不是字符串数组 | `400 { error: 'aliases 必须是字符串数组' }` |
| id 不存在 | `404 { error: '关键词不存在' }` |

要点：

1. **复用现成的 `isStringArray()`**，不要另写一份校验。
2. **`aliases` 缺失按 400 处理**，不要当成"清空"——否则前端少传一个字段就把用户的别名抹了。
3. **`patch('/:id/toggle')` 保留原样**，新路由写在它后面。`/:id` 只匹配单段路径，不会抢 `/xxx/toggle`，但顺序写清楚免得以后有人改乱。
4. **不改 409 的语义**：`POST` 撞重复仍然返回 409。把"撞了之后怎么办"交给前端（§2.3），不要在后端偷偷改成 upsert —— 那等于绕过人工确认。

### 2.3 前端决策纯函数（新增 `web/src/watchterm-save.ts`）

```ts
export type AddDecision =
  | { type: 'created' }
  | { type: 'conflict'; termId: string }
  | { type: 'error'; message: string }

export function decideAddResult(status: number, existingTermId: string | undefined): AddDecision
```

| `status` | `existingTermId` | 返回 |
|---|---|---|
| 2xx | 任意 | `{ type: 'created' }` |
| 409 | 有值 | `{ type: 'conflict', termId: existingTermId }` |
| 409 | `undefined` / `''` | `{ type: 'error', message: '该关键词已存在，但没找到它的记录，请刷新页面' }` |
| 其它 | 任意 | `{ type: 'error', message: '添加失败' }` |

要点：

1. **先判 409，再判 2xx**。409 不在 2xx 区间里，但顺手写反了就会漏掉冲突分支。
2. `existingTermId` 为空串按"没找到"处理（`terms.find()` 返回 undefined 时会传 `undefined`，但别假设）。
3. 这个函数**不碰 fetch、不碰 state**，纯输入纯输出，才能单测。

#### 2.3b 别名合并纯函数（同一文件 `watchterm-save.ts`，**2026-12-07 验收后修订**）

```ts
export function mergeAliases(existing: string[], input: string): string[]
```

- `input` 是按逗号（半角 `,` 或全角 `，`）分隔的原始字符串，函数内部自己 `split(/[,，]/)` → `map(trim)` → `filter(Boolean)`；
- 结果 = `existing` 全部保留在前，`input` 中未出现过的追加在后，**大小写不敏感去重**，保留首次出现的原始写法；
- 不改入参，返回新数组。

**为什么是合并而不是替换**：已有关键词很可能有人工维护的别名，替换会把它们冲掉——那是用户数据丢失。Step 20 交付时实现已按合并做，验收保留该语义，故把契约补进说明。

**`aliasCount` 必须取合并后的长度**：冲突条文案「要把 N 个别名更新到它吗？」的 N 必须等于真正 PATCH 写入的条数。显示的数字和写入的数字**必须来自同一次 `mergeAliases()` 结果**，不许各算各的。

> 交付时的偏差（实测确认）：`aliasCount` 用了 `conflictTerm.aliases.length`（已有关键词当前别名数），而 PATCH body 用的是合并结果。对「已有 2 个别名 + 输入 3 个变体」的场景，文案显示「要把 2 个别名更新到它吗」，实际写入 5 个——三个数字全不一致。

### 2.4 冲突提示组件（新增 `web/src/AliasConflictBar.tsx`）

props 驱动的展示组件，才能在红阶段用 SSR 测到（`conflictTermId` 是交互后才有的 state，直接测 App 测不到）：

```tsx
interface AliasConflictBarProps {
  aliasCount: number
  onConfirm: () => void
  onCancel: () => void
}
```

渲染：

```tsx
<p className="watchterm-board__conflict">
  该关键词已存在，要把 {aliasCount} 个别名更新到它吗？
  <button type="button" className="watchterm-board__conflict-confirm" onClick={onConfirm}>
    更新别名
  </button>
  <button type="button" className="watchterm-board__conflict-cancel" onClick={onCancel}>
    取消
  </button>
</p>
```

两个按钮都必须 `type="button"`（虽然它在 `<form>` 之外，但保持一致，也防止以后被挪进表单）。

### 2.5 App 接线（改 `web/src/App.tsx`）

**改 `handleAdd` 的 409 分支**（现在是 `setFormError('该关键词已存在'); return`）：

```ts
const existing = terms.find((t) => t.text === text)
const decision = decideAddResult(res.status, existing?.id)
if (decision.type === 'conflict') {
  setConflictTermId(decision.termId)
  setFormError('')
  return   // 注意：不清空 newText / newAliases
}
if (decision.type === 'error') {
  setFormError(decision.message)
  return
}
// created：原有清空 + loadTerms 逻辑不动
```

新增 state：`const [conflictTermId, setConflictTermId] = useState('')`

新增 handler：

```ts
async function handleUpdateAliases() {
  if (!conflictTermId) return
  const existing = terms.find((t) => t.id === conflictTermId)
  if (!existing) { setConflictTermId(null); setFormError('关键词不存在，请刷新页面'); return }
  // 与渲染 aliasCount 用同一个函数，保证显示数字 = 写入数字
  const aliases = mergeAliases(existing.aliases ?? [], newAliases)
  try {
    const res = await fetch(`${WATCH_TERMS_URL}/${conflictTermId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ aliases }),
    })
    if (res.status === 404) { setFormError('关键词已被删除，请刷新页面'); return }
    if (!res.ok) { setFormError('更新别名失败'); return }
    setConflictTermId('')
    setNewText('')
    setNewAliases('')
    setFormError('')
    await loadTerms()
  } catch {
    setFormError('后端不可达')
  }
}
```

渲染位置：在 `{formError && ...}` 那一行后面：

```tsx
{conflictTermId && (() => {
  const conflictTerm = terms.find((t) => t.id === conflictTermId)
  // 与 handleUpdateAliases 里 PATCH 的 aliases 同源，保证"显示几个"就是"写入几个"
  const merged = mergeAliases(conflictTerm?.aliases ?? [], newAliases)
  return (
    <AliasConflictBar
      aliasCount={merged.length}
      onConfirm={() => void handleUpdateAliases()}
      onCancel={() => setConflictTermId('')}
    />
  )
})()}
```

**三个容易写错的点**：

1. **409 时绝不清空输入框**。用户刚生成的 5 个变体还在输入框里，清了就得重新生成一次，AI 调用又花一次钱。
2. **`handleUpdateAliases` 成功后才清空并 `loadTerms()`**；失败保留输入，用户可重试。
3. **`conflictTermId` 与 `formError` 互斥**：进冲突态时清 `formError`，避免两行提示同时出现。

### 2.6 样式（改 `web/src/index.css`）

只加 `.watchterm-board__conflict` 和两个按钮类：

- 提示行：跟 `.watchterm-board__error` 同一套字号/间距，颜色用 `var(--gold)`（提示而非报错）；
- 两个按钮：**照 `.watchterm-item__toggle` 的描边小按钮写**（`padding: var(--space-1) var(--space-3)`、透明背景、`1px solid var(--ink-line)`、`var(--paper)` 文字）；
- confirm 按钮 hover 变 `var(--gold)`，cancel hover 保持中性。
- **只用现有 CSS 变量，不引新色**。

## 3. 硬性约束（踩过的坑）

1. **不改 `POST` 的 409 语义**、不改 `add()` 的归一化规则、不改 `WatchTerm` 类型（`aliases` 已是 `string[]`）。
2. **不改 matcher / sweep / 快照结构**——本步只动关键词模块和它的表单。
3. **`updateAliases` 只改 `aliases`**，其它字段一个都不许动（有测试盯着）。
4. **`aliases` 缺失是 400，不是清空**。
5. **409 时不清空输入**。
6. **不改既有 98 + 90 条测试**。新增测试只许新增文件。
7. **不做 relevance 阈值过滤**（Step 21 的事，见 §附）。

## 4. 要改 / 新增的文件

### 修改（代码）

| 文件 | 改什么 |
|---|---|
| `api/src/modules/watchterm/store.ts` | 接口加 `updateAliases` + 实现 |
| `api/src/modules/watchterm/router.ts` | 加 `PATCH /:id` |
| `web/src/App.tsx` | `conflictTermId` state、`handleAdd` 409 分支、`handleUpdateAliases`、渲染冲突条 |
| `web/src/index.css` | `.watchterm-board__conflict` + 两个按钮类 |

### 新增（代码）

| 文件 | 内容 |
|---|---|
| `web/src/watchterm-save.ts` | `decideAddResult` 纯函数 |
| `web/src/AliasConflictBar.tsx` | props 驱动的冲突提示组件 |

### 新增（测试）

| 文件 | 类型 | 预估条数 |
|---|---|---|
| `api/tests/watchterm-update-alias.test.ts` | store 层 | 7 |
| `api/tests/watchterm-update-alias-contract.test.ts` | express 契约 | 6 |
| `web/tests/watchterm-save.test.ts` | 纯函数 | 6 |
| `web/tests/watchterm-conflict-ui.test.tsx` | SSR 结构 | 3 |

## 5. 验收四要素

1. **测试**：`cd api && npm test` → **98 + 13 = 111 条全绿**；起 api 3001 后 `cd web && npm test` → **90 + 9 = 99 条全绿**。
   ⚠️ web 有 2 条探针契约测试依赖 **api 3001 在跑**，不启动会多 2 条假红。
2. **构建**：两端 `npm run build` 退出 0。
3. **真调 curl**（不需要 AI，纯 HTTP）：
   ```bash
   # 起 api 后
   curl.exe -s -X PATCH http://localhost:3001/api/watch-terms/<已有 id> \
     -H "Content-Type: application/json" -d "{\"aliases\":[\"率土\",\"STZB\"]}"
   # 期望 200 + term.aliases 是这两个词；再 GET 确认持久化
   ```
4. **浏览器实测**：填「率土之滨」（已存在）→ 点「AI 生成别名」→ 变体填入 → 点「添加」→ 出现「该关键词已存在，要把 N 个别名更新到它吗？」→ 点「更新别名」→ 列表里那条显示别名。
   **截图一张**落 `specs/step20-alias-update.png`（按约定不入库，`specs/*.png` 已 gitignore）。

## 6. 红阶段（先做，贴输出等放行）

1. **占位做法**：
   - `store.ts`：`updateAliases` 先 `return null`（签名齐、类型齐）
   - `router.ts`：**先不挂 `PATCH /:id`**（让它 404，契约测试就会红）
   - `watchterm-save.ts`：`decideAddResult` 先 `return { type: 'error', message: '' }`
   - `AliasConflictBar.tsx`：先 `return null`
2. **`App.tsx` / `index.css` 红阶段不改**。
3. **只新增 §4 那 4 个测试文件**，不改既有测试。
4. **红因必须是断言失败**（`ERR_ASSERTION`），不能是 `MODULE_NOT_FOUND` / `ReferenceError` / `TypeError`。
   - 注意 `AliasConflictBar` 返回 `null` 时，SSR 测试拿到的 html 为空串，`includes()` 断言会正常红，不会抛异常——这是对的。
5. 跑两条测试，把完整输出贴回来。
6. **做完就停**：不进绿阶段、不改 `App.tsx` / `index.css`、不提交。

## 7. 绿阶段（放行后做）

1. 按 §2 契约实现四个改动点。
2. 跑全部验收命令，贴完整输出。
3. 浏览器实测 + 一张截图。
4. `git add api/src api/tests web/src web/tests`（**不 add** `specs/`、`.env`、`data/`、`*.png`），只提交不推送。

## 8. 交付回报（六项）

1. `api` 测试数（pass/total）+ `web` 测试数（pass/total），各贴尾部输出
2. 两端 build 退出码
3. 真调 curl 的完整响应（PATCH + 之后 GET 的别名）
4. 浏览器实测记录（409 → 提示 → 更新成功 → 列表显示别名）+ 截图路径
5. `git status` + 提交 hash
6. **偏差清单**：跟本说明不一致的逐条列出（没有就写"无"）。**上一节为"无"但没交截图的，一律算偏差**。

---

## 附：本步 **不** 做的事

| 不做 | 原因 |
|---|---|
| `relevance` 阈值过滤（`SWEEP_MIN_RELEVANCE`） | 需要先定"低相关算不算命中、卡片要不要消失"的语义，单独一步（Step 21） |
| `POST` 改成 upsert | 绕过人工确认闸门，等于 AI 生成完直接改库 |
| 别名去重写进 store | 去重在 `mergeVariants` 已有，两处都做会产生语义分歧 |
| 编辑关键词正文 / 分类 | 没有需求，加接口就是加攻击面 |
| 批量更新多个关键词的别名 | 同上 |
