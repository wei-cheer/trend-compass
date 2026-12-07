# 任务说明 Step 19：Query Expansion（AI 生成关键词变体）

> 对应教程第 7 节「优化 AI 分析准确度」的 Query Expansion 部分
> 前置：Step 18 已完成（远端 `d7148f0`），api 71 条 / web 81 条测试全绿
> 分工：本说明由方案 AI 写，代码 AI 执行「红 → 验 → 绿」

## 0. 一句话目标

给关键词加一个「AI 生成别名」的按钮：点一下，AI 产出 5~8 个语义相近的搜索变体，**填进现有的别名输入框**，人看一眼、删改、再点「添加」保存。让"召回"从"人想得到的词"扩展到"AI 想得到的说法"。

## 1. 为什么这样定（方案 AI 已核对现有代码）

读第 7 节原文后的判断，先说清范围，避免做偏：

**教程的做法**：搜 `Claude Sonnet 4.6` 时用 AI 生成变体列表 → 所有变体并行搜 → 合并去重 → 再 AI 分析相关性。

**我们的现状**（已核对代码）：
- `api/src/modules/beaconmatch/matcher.ts` 是**纯字面匹配**：`title.toLowerCase().includes(needle.toLowerCase())`，`needle` 来自 `term.text` + `term.aliases`（Step 14 加的）。
- `aliases` 是**人手写**的。这是"人工版 Query Expansion"——想得到的才加，想不到的永远召不回来。
- 抓取源（HackerNews / stzb）都是"取列表再本地过滤"，**没有关键词搜索接口**，所以教程那种"用变体并行调搜索 API"在我们这儿不适用。

**所以本步落地的形态**：不改编排层，只解决"别名从哪来"。AI 生成建议 → 人确认 → 存进现有 `aliases` → 匹配层零改动就能用上。

三个关键取舍（已拍板，别改）：

1. **AI 产出的变体不自动落库**。只填进输入框，人可编辑，点「添加」才保存。理由：我们是"人工拍板"的流程，AI 直接写库等于绕过闸门；而且变体质量不稳定（可能生成"率土之滨攻略"这种过于宽泛的词），必须给人删改的机会。
2. **复用现有 `aliases` 字段，不新增存储结构**。`WatchTerm.aliases: string[]` 已经在，`store.add()` 已经接受 aliases 参数，匹配层已经会用。**存储层、匹配层、快照结构一行都不改。**
3. **新建独立模块 `keyexpand`，不往 `beaconaudit` 里塞**。审核是"判真假"，扩展是"想变体"，是两件不同的事；塞一起会让审核模块的职责变糊。配置读取会有一小段重复（6 行），**故意不共享，避免改动既有文件**。

## 2. 核心契约（最重要，别自作主张改语义）

### 2.1 新模块结构

```
api/src/modules/keyexpand/
├── types.ts     # ExpandResult 类型（纯类型，红阶段可直接写全）
├── prompt.ts    # buildExpandPrompt / parseExpandResponse / resolveExpandModel
├── client.ts    # createExpandClient（调硅基流动 chat/completions）
├── store.ts     # activeExpandClient + setExpandClient（注入点，与 beaconaudit/store.ts 同构）
└── router.ts    # POST /api/key-expand
```

### 2.2 `types.ts`

```ts
export interface ExpandResult {
  variants: string[]
  degraded: boolean
}
```

只有这两个字段。`model` 不进 `ExpandResult`（它跟审核不一样：审核的 model 是"这次用的什么模型"的业务信息，扩展的 model 只是回显，放 router 组装响应时给）。

### 2.3 `prompt.ts`

**`buildExpandPrompt(text: string): { system: string; user: string }`**

system 必须包含这些要素（下面的措辞可以微调，但**要素一个都不能少**）：

```
你是热点监控系统的关键词扩展助手。用户会给你一个监控关键词，你要生成 5~8 个语义相近的查询变体，用来扩大搜索召回。

规则：
1. 变体必须是「可能出现在热点标题里」的短词，不是解释、不是句子
2. 覆盖这几类：简称、全称、英文名、常见错写、同义说法、关联主体
3. 不要包含原词本身
4. 每个变体不超过 30 个字符
5. 只输出 JSON 字符串数组，不要任何解释文字

示例：输入「率土之滨」→ 输出 ["率土","STZB","网易率土","率土之滨手游","率土新赛季"]
```

user 就一句：`关键词：${text}`

**`parseExpandResponse(content: string, text: string): string[] | null`**

注意签名**带 `text`**——因为要排除原词，解析器得知道原词是什么。

处理规则（顺序有意义，照这个次序实现）：

1. 从 `content` 里提取**第一个 `[` 到最后一个 `]`** 之间的子串，`JSON.parse`。找不到或解析失败 → 返回 `null`
2. 解析结果不是数组 → 返回 `null`
3. 逐个元素处理：
   - 不是 `string` → 丢弃
   - `trim()` 后为空 → 丢弃
   - 长度 > **30** → 丢弃
   - 与 `text` **大小写不敏感**相等 → 丢弃（不能把原词当变体）
4. 去重：**大小写不敏感**，保留首次出现的那个原始写法
5. 截断到最多 **8** 条
6. 返回结果

**空数组是合法返回值**：模型返回 `[]` 或全被过滤掉 → 返回 `[]`，**不是 `null`**。
区别很重要：`null` 表示"解析不了"（→ 客户端降级），`[]` 表示"解析成功但没有可用变体"（→ 不降级，前端提示"AI 没给出建议"）。这两条路径要分开。

**`resolveExpandModel(requested: string | undefined, config: string | undefined): string`**

逻辑与 `beaconaudit/prompt.ts` 的 `resolveAuditModel` 同构：`requested?.trim() || config?.trim() || 'Qwen/Qwen2.5-7B-Instruct'`。**自己写一份，不要 import beaconaudit 的**（模块独立）。

### 2.4 `client.ts`

```ts
export interface ExpandConfig {
  apiKey: string
  baseUrl: string
  model: string
}

export interface ExpandClient {
  expand(text: string, model?: string): Promise<ExpandResult>
}

export function createExpandClient(options?: {
  fetchFn?: typeof fetch
  getConfig?: () => ExpandConfig
}): ExpandClient
```

行为契约：

| 情况 | 返回 |
|---|---|
| 没配 `apiKey` | `{ variants: [], degraded: true }`，**不发请求** |
| 响应非 2xx（401/403/429/5xx） | `{ variants: [], degraded: true }` |
| `parseExpandResponse` 返回 `null` | `{ variants: [], degraded: true }` |
| `parseExpandResponse` 返回 `[]` | `{ variants: [], degraded: false }` ← **注意不是降级** |
| 正常 | `{ variants: [...], degraded: false }` |
| fetch 抛异常 / 超时 | `{ variants: [], degraded: true }` |

请求参数（照抄，别改）：

```ts
{
  model: resolvedModel,
  messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
  temperature: 0.6,      // ← 关键：扩展要发散，跟审核的 0.2 相反
  max_tokens: 400,
}
```

`temperature: 0.6` 是**故意跟审核区分**的：审核求稳（0.2），扩展求发散（0.6）。低于 0.4 会反复给出同样的两三个词，起不到扩展作用。

超时沿用 `AbortSignal.timeout(30_000)`，配置从 env 读（`SILICONFLOW_API_KEY` / `AI_BASE_URL` / `AI_MODEL`，默认 `https://api.siliconflow.cn/v1` 和 `Qwen/Qwen2.5-7B-Instruct`）。**必须在函数内读 env，不能在模块顶层读**（`main.ts` 才调 `dotenv.config()`，顶层读会拿到 `undefined`）——这是既有代码里的注释，别踩回去。

### 2.5 `router.ts`

```
POST /api/key-expand
body: { text?: unknown; model?: unknown }
```

| 入参情况 | 响应 |
|---|---|
| `text` 不是字符串，或 `trim()` 后为空 | **400** `{ error: 'text 不能为空' }` |
| `model` 不是字符串 | 忽略，当作没传（**不 400**） |
| 正常 | **200** `{ variants: string[], model: string, degraded: boolean }` |
| client 降级 | **200** `{ variants: [], model, degraded: true }` ← 不 5xx |
| client 抛异常 | **200** `{ variants: [], model, degraded: true }` ← 不 5xx |

`model` 字段是**实际解析后**的模型名（跟 `/api/beacon-audit` 一致：`resolveExpandModel(requestedModel, process.env.AI_MODEL)`），不是请求里传的原始值。

不 5xx 的理由跟审核一致：AI 挂了是常态（代理不稳），前端要能区分"没配置"和"接口崩了"，用 `degraded` 比用状态码清楚。

### 2.6 `store.ts`（注入点，红阶段直接写完整）

跟 `beaconaudit/store.ts` 同构，没有可占位的逻辑：

```ts
export let activeExpandClient: ExpandClient = createExpandClient()
export function setExpandClient(client: ExpandClient): void { activeExpandClient = client }
```

### 2.7 `main.ts` 挂载

加一行 import + 一行 `app.use('/api/key-expand', keyExpandRouter)`，挂在 `/api/beacon-audit` 之后。

### 2.8 前端纯函数 `web/src/key-expand.ts`（新文件）

```ts
// 把 AI 变体合并进现有的逗号分隔别名文本：去重（大小写不敏感）、去空、保留原顺序
export function mergeVariants(existing: string, variants: string[]): string
```

规则：

1. `existing` 按 `/[,，]/` 分割、`trim`、去空，得到已有列表
2. 逐条追加 `variants`：`trim` 后为空丢弃；与已有项**大小写不敏感**重复则丢弃
3. 用**中文逗号 `，`** 拼回（跟现有输入框的展示习惯一致，`App.tsx` 里也是按 `/[,，]/` 分割的，两种都能读）
4. `existing` 为空 → 直接返回 `variants` 用 `，` 拼接的结果
5. `variants` 为空 → 原样返回 `existing`（**不返回空串**，别把用户已填的内容清掉）

这个函数**不负责排除原词**——原词由后端 `parseExpandResponse` 排除，前端手上不一定有干净的 `text`，两边都做容易产生不一致。

### 2.9 App 接线（改 `web/src/App.tsx`）

新增两个 state：

```ts
const [expanding, setExpanding] = useState(false)
const [expandError, setExpandError] = useState('')
```

新增常量：`const KEY_EXPAND_URL = 'http://localhost:3001/api/key-expand'`（跟其他 URL 常量放一起）。

新增 handler：

```ts
async function handleExpand() {
  const text = newText.trim()
  if (!text) { setFormError('先填关键词，再生成别名'); return }
  setExpanding(true)
  setExpandError('')
  try {
    const res = await fetch(KEY_EXPAND_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    if (!res.ok) { setExpandError('生成失败'); return }
    const data = await res.json()
    if (data.degraded) { setExpandError('AI 未配置或调用失败'); return }
    setNewAliases((prev) => mergeVariants(prev, data.variants ?? []))
  } catch {
    setExpandError('后端不可达')
  } finally {
    setExpanding(false)
  }
}
```

按钮位置：**在别名输入框和分类下拉框之间**，插在 `<input className="watchterm-form__aliases" .../>` 之后：

```tsx
<button
  type="button"
  className="watchterm-form__expand"
  onClick={handleExpand}
  disabled={expanding}
>
  {expanding ? '生成中…' : 'AI 生成别名'}
</button>
```

三个必须注意的点：

1. **`type="button"`**——它在 `<form>` 里，不写就会触发提交（默认 `submit`）。
2. **失败提示用独立的 `expandError`**，不要复用 `formError`。理由：`formError` 在提交成功后会被清空，混用会让"生成失败"的提示莫名其妙消失。渲染位置放在 `{formError && ...}` 那一行附近，类名复用 `watchterm-board__error`。
3. **`data.variants ?? []`** 兜底——老后端或异常响应可能没这个字段，不能让它抛。

### 2.10 样式（改 `web/src/index.css`）

只加一个类 `.watchterm-form__expand`，**只用现有 CSS 变量**，不引新色：

- 描边按钮（`border: 1px solid var(--ink-line)`），透明背景，`color: var(--paper)` 或与表单其他控件一致
- `padding` 跟 `.watchterm-form__submit` 视觉高度对齐
- `:hover` 变 `var(--gold)` 描边（跟工具栏 reset 按钮的处理方式一致，可参考 `.beacon-toolbar__reset:hover`）
- `:disabled` 降透明度 + `cursor: not-allowed`

---

## 3. 硬性约束（踩过的坑）

1. **不改既有 7 个接口的任何契约**——`/api/probe`、`/api/beacons`、`/api/watch-terms`、`/api/beacon-match`、`/api/beacon-audit`、`/api/sweep`、`/api/flare` 一个都不许动。
2. **不改 `WatchTerm` 类型、不改 `store.add()`、不改 matcher、不改快照结构**。本步只是"产出一串建议文本"，落库路径完全复用现有的。
3. **AI 变体不自动保存**。点「AI 生成别名」只是填输入框，必须人点「添加」才入库。
4. **`parseExpandResponse` 的 `text` 参数不能省**，否则原词会被当变体塞进 aliases，匹配时产生"别名等于原词"的脏数据。
5. **`[]` 与 `null` 必须区分**（见 2.3）。这是本步最容易写错的一处。
6. **`temperature: 0.6` 不许改成 0.2**。审核那只求稳定复现，扩展这只求发散。
7. **env 必须在函数内读**，不能在模块顶层读。
8. **不要 import `beaconaudit` 的任何东西**。配置读取重复 6 行是可接受的代价，换来模块独立。
9. **不改既有测试**。71 + 81 条基线一条不动。

## 4. 要改 / 新增的文件

### 新增（代码）

| 文件 | 说明 |
|---|---|
| `api/src/modules/keyexpand/types.ts` | `ExpandResult` |
| `api/src/modules/keyexpand/prompt.ts` | prompt 构建 + 解析 + 模型解析 |
| `api/src/modules/keyexpand/client.ts` | 硅基流动调用 + 降级 |
| `api/src/modules/keyexpand/store.ts` | `activeExpandClient` 注入点 |
| `api/src/modules/keyexpand/router.ts` | `POST /api/key-expand` |
| `web/src/key-expand.ts` | `mergeVariants` 纯函数 |

### 修改（代码）

| 文件 | 改什么 |
|---|---|
| `api/src/main.ts` | import + `app.use('/api/key-expand', keyExpandRouter)` |
| `web/src/App.tsx` | 两个 state + `handleExpand` + 按钮 + 错误提示 |
| `web/src/index.css` | `.watchterm-form__expand` 一个类 |

### 新增（测试）

| 文件 | 类型 | 预估条数 |
|---|---|---|
| `api/tests/key-expand-prompt.test.ts` | 纯函数 | 14 |
| `api/tests/key-expand-client.test.ts` | mock fetch | 7 |
| `api/tests/key-expand-contract.test.ts` | express + fake client | 5 |
| `web/tests/key-expand-merge.test.ts` | 纯函数 | 6 |
| `web/tests/key-expand-ui.test.tsx` | SSR 结构 | 3 |

## 5. 验收四要素

1. **测试**：`cd api && npm test` → **71 + 26 = 97 条全绿**；起 api 3001 后 `cd web && npm test` → **81 + 9 = 90 条全绿**。
   ⚠️ web 有 2 条探针契约测试依赖 **api 3001 在跑**（Step 4 遗留），不启动会多 2 条假红。
2. **构建**：两端 `npm run build` 退出 0。
3. **真调**（代理可用时）：`POST /api/key-expand {"text":"率土之滨"}` → 看返回的 `variants` 是不是"率土 / STZB / 网易率土"这类，`degraded` 是不是 `false`。**代理不通就跳过，不阻塞**（理由同 Step 15/16：降级路径已被 7 条离线测试覆盖，且降级是设计内行为）。
4. **浏览器实测**：填"率土之滨" → 点「AI 生成别名」→ 输入框出现变体 → 改一个词 → 点「添加」→ 列表里显示别名。**截图一张**（生成后的表单）落 `specs/step19-expand.png`，按约定不入库。

## 6. 红阶段（先做，贴输出等放行）

严格按顺序：

1. **建 6 个占位文件**，导出和签名齐全，函数体返回中性值：
   - `prompt.ts`：`buildExpandPrompt` 返回 `{ system: '', user: '' }`；`parseExpandResponse` 返回 `null`；`resolveExpandModel` 直接返回 `'placeholder'`
   - `client.ts`：`createExpandClient` 返回 `{ expand: async () => ({ variants: [], degraded: true }) }`
   - `store.ts`：**写完整**（见 2.6，没有逻辑可占位）
   - `router.ts`：建 `keyExpandRouter`，**先不挂任何 handler**（让它 404，契约测试就会红）
   - `types.ts`：**写完整**（纯类型）
   - `web/src/key-expand.ts`：`mergeVariants` 原样返回 `existing`
2. **`main.ts` 不改**（红阶段不动接线，契约测试自己 `app.use` 挂 router，跟既有契约测试一样）。
3. **只新增 5 个测试文件**（见 §4）。不改既有 71 + 81 条。
4. **红因必须是断言失败**：`ERR_ASSERTION` / `testCodeFailure`，不能是 `MODULE_NOT_FOUND`、`ReferenceError`、`TypeError`。
   - 特别注意 `mergeVariants` 占位"原样返回 existing"会让**部分用例绿**（空 variants / existing 为空），这是正常的负向断言通过，不是漏。
5. 跑 `cd api && npm test` 和 `cd web && npm test`，把两个完整输出贴回来。
6. **做完就停**：不进绿阶段、不改 `main.ts`、不改 `App.tsx`、不改 CSS、不提交。

## 7. 绿阶段（放行后做）

1. 按 §2 契约填实现。`prompt.ts` 的解析器严格按 2.3 的 6 步顺序写，别自己发挥次序。
2. `main.ts` 挂载。`App.tsx` 接线（注意 `type="button"`、独立 `expandError`、`?? []` 兜底）。`index.css` 加一个类。
3. 跑全部验收命令，贴完整输出。
4. 浏览器实测 + 一张截图。
5. `git add api/src api/tests web/src web/tests`（**不 add** `specs/`、`.env`、`data/`、`*.png`），只提交不推送。

## 8. 交付回报（六项）

1. `api` 测试数（pass/total）+ `web` 测试数（pass/total），各贴尾部输出
2. 两端 build 退出码
3. 真调证据（做成了贴 `variants` 内容；没做成说明代理状况）
4. 浏览器实测记录（点按钮 → 输入框变化 → 改词 → 添加成功）+ 截图路径
5. `git status` + 提交 hash
6. **偏差清单**：凡是跟本说明不一致的地方，逐条列出并说明原因（没有就写"无"）

---

## 附：本步 **不** 做的事（别自作主张做）

| 不做 | 原因 |
|---|---|
| 巡检时自动用变体搜（不改 matcher / registry） | 抓取源没有关键词搜索接口，变体只能用于本地匹配，而本地匹配本来就读 aliases——存进 aliases 就等于生效了，无需额外机制 |
| 变体自动落库 | 绕过人工闸门，且变体质量不稳定 |
| `keywordMentioned` 字段 | 等 QE 真正生效、出现"变体命中但原词没出现"的情况后再加才有意义（教程第 7 节笔记已记录这个依赖关系） |
| `relevance` 阈值过滤 | 那是 **Step 20** 的范围，单独一步做 |
| Prompt 的 `reason` 要求调整 | 同属 Step 20 的顺手小改，本步只做扩召回，不混改动边界 |
| 变体来源、使用次数等统计 | 没有需求支撑，纯粹加复杂度 |
