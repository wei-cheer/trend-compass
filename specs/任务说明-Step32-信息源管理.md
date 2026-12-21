# Step 32 任务说明：信息源管理（配置接入采集 + `/api/sources` + `#/sources` 视图）

> 前置：Step 31 已推送（`cc17643`）。当前基线（2026-12-17 验收方实跑）：**api 190/190、web 144/144**。
> 分工：Trae 写代码 + 跑红绿；验收方复核 diff、复跑闸门、实机 CDP。
> 锚点：`specs/design/ui-preview.html` 侧栏「治理」组里的「信息源」导航——本步把它做成真正可用的视图，并让配置源真正进入采集链路。

## 1. 目标与非目标

**目标**（一条主线：让「信息源」成为用户看得见、管得了、且真正生效的资产）：

1. **配置接入采集（后端）**：`api/data/sources.json` 的信息源配置目前只在 `add_source` 工具里读写，**巡检采集（`registry.ts` 的 `beaconSources`）仍是写死的 HN + 手写 stzb**。本步让采集按 `sources.json` 里 `enabled === true` 的配置用 `createGenericSource` 构造源，再加 HN 手写源；停用的源不采集；改配置后下一轮巡检立即生效（无需重启）。
2. **信息源管理 API（后端）**：新增 `/api/sources`：`GET` 列表、`PATCH /:id` 启停、`POST /:id/test` 试抓（复用 `judgeProbeResult` 判定）、`DELETE /:id` 删除；写接口沿用全局口令守卫。
3. **`#/sources` 视图（前端）**：侧栏「治理」组加「信息源」导航；新视图列出所有信息源（名称 / id / 类型 / URL / 启停状态），支持「试抓」（显示抓到条数与前 3 条标题，或未通过原因）、「停用/启用」、「删除」；复用现有令牌与视觉风格，不新增依赖。

**非目标（本步不做）**：

- 不做「新建 / 编辑源字段」（加新源走对话里的 `add_source` 工具或直接改 `sources.json`）；`#/sources` 只管理已保存源的生命周期（试抓、启停、删除）。
- 不改 `SourceConfig` 字段结构，不改 `source-store.ts` / `source-config.ts` / `generic-source.ts` / `validation.ts` 的行为。
- 不改 `/api/beacons`（旧接口，前端不用，保留原行为与既有契约测试）；不改 `beaconSources` 常量与 `collectBeacons(sources = beaconSources)` 的默认语义。
- 不做「巡检设置」独立视图、不做分页/搜索/确认弹窗、不引第三方依赖。
- 不改 `api/data/sources.json` 的内容（实机验收改了要复原）。

## 2. 现状核查（实现时的关键事实）

- `api/src/modules/beacon/source-store.ts`：`loadSourceConfigs()` / `saveSourceConfigs()` 读写 `api/data/sources.json`（原子写），缺文件回 `DEFAULT_SOURCE_CONFIGS`（`stzb-notice`、`stzb-news` 两条，均 `enabled: true`）。
- `api/src/modules/beacon/source-config.ts`：`SourceConfig`、`validateSourceConfig`、`DEFAULT_SOURCE_CONFIGS`。
- `api/src/modules/beacon/generic-source.ts`：`createGenericSource(config, { fetchFn?, decodeFn? })` 返回 `BeaconSource`（`name = config.sourceName ?? config.id`）。
- `api/src/modules/beacon/validation.ts`：`judgeProbeResult(config, beacons)` → `{ ok, reasons }`（空列表、超 `maxItems`、标题/URL/id 缺失或 URL 非法）。
- `api/src/modules/beacon/registry.ts`：`beaconSources` 常量 + `collectBeacons(sources = beaconSources)`。**5 个既有契约测试通过清空 `beaconSources` 并 push 假源来注入**，这两个导出的语义不能改、不能删。
- `api/src/main.ts`：`createTokenGuard(process.env.ADMIN_TOKEN)` 全局挂在 `/api` 之前（GET/HEAD/OPTIONS 放行，其余 `/api/*` 校验 `x-admin-token`）；sweep runner 在直接运行块里构造，接收 `collectBeacons` 注入。
- 本机 `api/data/sources.json` 已存在（两条 stzb，均 `enabled: true`），被 `.gitignore` 的 `api/data/*.json` 忽略。

## 3. 后端 A：配置接入采集

### 3.1 新建 `api/src/modules/beacon/configured-sources.ts`

```ts
import { createGenericSource } from './generic-source.js'
import type { SourceConfig } from './source-config.js'
import type { BeaconSource } from './types.js'

export interface ConfiguredSourceOptions {
  fetchFn?: typeof fetch
}

// 只为 enabled === true 的配置生成抓取源；保持配置原顺序；停用的不进入运行时
export function createConfiguredSources(
  configs: SourceConfig[],
  options: ConfiguredSourceOptions = {}
): BeaconSource[] {
  return configs
    .filter((config) => config.enabled === true)
    .map((config) => createGenericSource(config, { fetchFn: options.fetchFn }))
}
```

### 3.2 修改 `api/src/modules/beacon/registry.ts`（只追加，不动既有导出/行为）

```ts
import { createConfiguredSources } from './configured-sources.js'
import { loadSourceConfigs } from './source-store.js'
import type { SourceConfig } from './source-config.js'

export interface RuntimeSourceOptions {
  loadConfigs?: () => Promise<SourceConfig[]>
  fetchFn?: typeof fetch
}

// 运行时采集源：sources.json 的 enabled 配置源在前 + HN 手写源（两阶段抓取无法配置化）固定在后
export async function buildRuntimeSources(options: RuntimeSourceOptions = {}): Promise<BeaconSource[]> {
  const loadConfigs = options.loadConfigs ?? (() => loadSourceConfigs())
  const configs = await loadConfigs()
  return [
    ...createConfiguredSources(configs, { fetchFn: options.fetchFn }),
    createHackerNewsSource(options.fetchFn),
  ]
}
```

- **不得修改** `beaconSources` 常量、`collectBeacons` 的签名与默认参数、两个手写源的任何代码。

### 3.3 修改 `api/src/main.ts`

1. 新增 `import { sourceRouter } from './modules/beacon/source-router.js'`，并在 registry 的 import 里追加 `buildRuntimeSources`。
2. 路由注册处（`/api/beacons` 之后）追加：`app.use('/api/sources', sourceRouter)`。
3. 直接运行块里 `createSweepRunner({...})` 的 `collectBeacons` 注入由 `collectBeacons` 改为：

```ts
collectBeacons: async () => collectBeacons(await buildRuntimeSources()),
```

- 每轮巡检重新读 `sources.json`：对话里 `add_source` 新加的源、管理页的启停/删除，下一轮巡检即生效，无需重启。
- 其他启动逻辑（提示日志、定时器、静态托管等）一字不改。

## 4. 后端 B：`/api/sources` 路由

新建 `api/src/modules/beacon/source-router.ts`，导出 `createSourceRouter(deps?: SourceRouterDeps): Router` 与 `export const sourceRouter = createSourceRouter()`。依赖可注入（离线测试用）：

```ts
export interface SourceRouterDeps {
  loadConfigs?: () => Promise<SourceConfig[]>
  saveConfigs?: (configs: SourceConfig[]) => Promise<void>
  collect?: (config: SourceConfig) => Promise<Beacon[]>
}
```

默认实现：`loadSourceConfigs` / `saveSourceConfigs` / `(config) => createGenericSource(config).collect()`。常量 `SAMPLE_SIZE = 3`。

端点契约（错误体统一 `{ error: string }`）：

| 方法 | 路径 | 成功 | 失败 |
| --- | --- | --- | --- |
| `GET` | `/api/sources` | `200 { sources: SourceConfig[] }`（文件顺序、字段原样） | — |
| `PATCH` | `/api/sources/:id`，body `{ enabled: boolean }` | `200 { source }`（更新后的整条配置，其余字段不变）并写回 | body 的 `enabled` 不是布尔 → `400 { error: 'enabled must be boolean' }`；id 不存在 → `404 { error: 'source not found' }` |
| `POST` | `/api/sources/:id/test` | `200 { ok, count, sample, reasons }`：`collect(config)` 后走 `judgeProbeResult`，`sample = beacons.slice(0, 3)`，`count = beacons.length` | id 不存在 → `404 { error: 'source not found' }`；`collect` 抛错 → 仍 `200 { ok: false, count: 0, sample: [], reasons: [\`试抓失败：${message}\`] }`（不允许 5xx） |
| `DELETE` | `/api/sources/:id` | `204` 空体，配置从文件移除 | id 不存在 → `404 { error: 'source not found' }` |

- 校验顺序：`PATCH` 先校验 body（400）再查 id（404）。
- 不改原配置对象：更新/删除均用 `map` / `filter` 产出新数组再 `saveConfigs`。
- `GET` 与 `POST test` 不写存储；只有 `PATCH` / `DELETE` 写。
- 路由自身不挂口令守卫（与 `watchterm` / `agent` 一致），守卫由 `main.ts` 全局挂载：GET 放行，其余需 `x-admin-token`。

## 5. 前端：`#/sources` 视图

### 5.1 `web/src/views.ts`

- `CompassView` 增加 `'sources'`；`VIEW_KEYS` 改为 `['chat', 'flare', 'beacons', 'terms', 'sources']`；`DEFAULT_VIEW` 仍 `'chat'`；`resolveView` / `viewHref` 函数体不变。

### 5.2 `web/src/api-config.ts` 追加

```ts
export const SOURCES_URL = `${API_BASE}/api/sources`
```

### 5.3 `web/src/types.ts` 追加

```ts
export type SourceKind = 'json-api' | 'html-list'

export interface SourceConfig {
  id: string
  name: string
  kind: SourceKind
  url: string
  enabled: boolean
  encoding?: 'utf-8' | 'gbk'
  maxItems?: number
  timeoutMs?: number
}

export interface SourceSample {
  title: string
  url: string
}

export interface SourceTestResult {
  ok: boolean
  count: number
  sample: SourceSample[]
  reasons: string[]
}
```

### 5.4 新建 `web/src/state/useSources.ts`

与 `useWatchTerms.ts` 同款风格的 hook，返回 `{ sources, sourcesFailed, testResults, testingId, handleToggle, handleRemove, handleTest }`：

- 初始：`sources = []`、`sourcesFailed = false`、`testResults = {}`、`testingId = null`。
- 挂载时（`useEffect` 内）`apiFetch(SOURCES_URL)`，读 `{ sources }`；非 2xx 或异常 → `sourcesFailed = true`。
- `handleToggle(id)`：从当前 `sources` 找到该项，`PATCH ${SOURCES_URL}/${id}` body `{ enabled: !current.enabled }`（`Content-Type: application/json`），成功后重新 `loadSources()`。
- `handleRemove(id)`：`DELETE ${SOURCES_URL}/${id}`，成功后从 `testResults` 删掉该 id 并重新 `loadSources()`。
- `handleTest(id)`：`setTestingId(id)` → `POST ${SOURCES_URL}/${id}/test` → 响应 JSON 存进 `testResults[id]`；非 2xx 或异常也写入 `{ ok: false, count: 0, sample: [], reasons: [...] }`（不抛）；`finally setTestingId(null)`。
- 全程用 `apiFetch`（401 口令重试在它里面），不用裸 `fetch`。
- 不新增依赖。

### 5.5 新建 `web/src/components/SourceBoard.tsx`（props 驱动，供 SSR 测试）

```tsx
export interface SourceBoardProps {
  sources: SourceConfig[]
  sourcesFailed: boolean
  testResults: Record<string, SourceTestResult>
  testingId: string | null
  handleToggle: (id: string) => void
  handleRemove: (id: string) => void
  handleTest: (id: string) => void
}

const KIND_LABELS: Record<SourceConfig['kind'], string> = {
  'html-list': 'HTML 列表',
  'json-api': 'JSON API',
}
```

JSX 结构（顺序即 DOM 顺序，文案逐字）：

```tsx
<section className="source-board">
  <h2 className="source-board__title">信息源 · 采集清单</h2>
  {sourcesFailed && <p className="source-board__hint">信息源拉取失败</p>}
  {!sourcesFailed && sources.length === 0 && (
    <p className="source-board__hint">暂无信息源，去对话里说「把某个列表页加为信息源」试试</p>
  )}
  {sources.map((source) => {
    const result = testResults[source.id]
    return (
      <article
        key={source.id}
        className={`source-item${source.enabled ? '' : ' source-item--off'}`}
      >
        <div className="source-item__main">
          <span className="source-item__name">{source.name}</span>
          <span className="source-item__kind">{KIND_LABELS[source.kind] ?? source.kind}</span>
          <span className="source-item__state">{source.enabled ? '已启用' : '已停用'}</span>
        </div>
        <div className="source-item__meta">
          <span className="source-item__id">{source.id}</span>
          <span className="source-item__url">{source.url}</span>
        </div>
        <div className="source-item__actions">
          <button
            className="source-item__test"
            type="button"
            onClick={() => void handleTest(source.id)}
            disabled={testingId === source.id}
          >
            {testingId === source.id ? '试抓中…' : '试抓'}
          </button>
          <button
            className="source-item__toggle"
            type="button"
            onClick={() => void handleToggle(source.id)}
          >
            {source.enabled ? '停用' : '启用'}
          </button>
          <button
            className="source-item__remove"
            type="button"
            onClick={() => void handleRemove(source.id)}
          >
            删除
          </button>
        </div>
        {result && (
          <div className="source-item__result">
            {result.ok ? (
              <>
                <p className="source-item__result-ok">抓到 {result.count} 条</p>
                {result.sample.map((item, index) => (
                  <p key={index} className="source-item__sample">{item.title}</p>
                ))}
              </>
            ) : (
              <>
                <p className="source-item__result-fail">试抓未通过</p>
                {result.reasons.map((reason, index) => (
                  <p key={index} className="source-item__reason">{reason}</p>
                ))}
              </>
            )}
          </div>
        )}
      </article>
    )
  })}
</section>
```

- 空态与失败提示**互斥**（`sourcesFailed` 为真时只出失败文案）。
- 试抓成功只显示 `sample` 的 `title`（后端已截到 3 条）；失败逐条显示 `reasons`。

### 5.6 修改 `web/src/App.tsx`

- 新增 `import { useSources } from './state/useSources'` 与 `import SourceBoard from './components/SourceBoard'`；
- `const sources = useSources()`；
- 「治理」`<nav>` 里「关键词」之后追加：

```tsx
<a className="compass__nav-item" href={viewHref('sources')} aria-current={view === 'sources' ? 'page' : undefined}>
  信息源
</a>
```

- 内容区在 terms 视图容器之后追加：

```tsx
<div className="compass__view" data-view="sources" hidden={view !== 'sources'}>
  <SourceBoard {...sources} />
</div>
```

- 其余（页头 `hidden={view === 'chat'}`、`ProbeCard` 位置、工作台组导航等）一字不改。

### 5.7 新建 `web/src/styles/sources.css` + `web/src/index.css` 追加一行

- `index.css` 在 `watchterm.css` 之后补 `@import './styles/sources.css';`。
- `sources.css`：只用 `tokens.css` 已有令牌，**不新增令牌、不写死颜色**（可写 `transparent` / `inherit`），不改其他 CSS 文件。风格对齐 `watchterm.css`：
  - `.source-board__title`：与现有章节标题同风格（参考 `watchterm-board__title` / `base.css` 的 h2，沿用已有规则即可，不要重复造新配色）。
  - `.source-board__hint`：`--paper-dim` 小字提示。
  - `.source-item`：白纸列表行（`--ink-surface` 底、`--ink-line` 边、行间 `--ink-line-soft` 分隔、首尾圆角 12px），`display:flex; flex-direction:column; gap:6px; padding:12px 16px`。
  - `.source-item__main`：flex 基线对齐、`gap:4px 10px`、可换行；`__name` `--paper` 14.5px/500；`__kind` 淡朱砂胶囊（`--cinnabar` 字、`--cinnabar-bg` 底、`--radius-pill`、11px）；`__state` `--paper-dim` 12px。
  - `.source-item__meta`：flex 换行 `gap:2px 10px`、12px `--paper-dim`；`__url` 用 `overflow-wrap:anywhere`（防长 URL 撑破 390 宽）。
  - `.source-item__actions`：flex `gap:2px`；`__test` / `__toggle` / `__remove` 用 `watchterm-item__toggle` 同款无边框文字按钮（`--paper-dim`、12px、`padding:3px 8px`、`border-radius:5px`、`font-family:inherit`；hover `--cinnabar` + `--cinnabar-bg`，`__remove:hover` 用 `--danger`）；`:disabled` `opacity:0.5; cursor:default`。
  - `.source-item--off`：`opacity:0.6`；`.source-item--off .source-item__name { text-decoration:line-through; text-decoration-color:var(--paper-ghost); }`。
  - `.source-item__result`：`margin-top:2px; padding:8px 10px; background:var(--neutral-bg); border-radius:var(--radius-sm);`；`__result-ok` `--celadon-deep` 12.5px；`__result-fail` `--danger` 12.5px；`__sample` / `__reason` `--paper-soft` 12px、`margin:2px 0 0`。
  - 不写 `outline:none`（保留全局焦点环）。
  - `responsive.css` 本步不改（长 URL 已 `overflow-wrap:anywhere`）。

## 6. 测试

**红阶段占位桩（先落桩，保证红因全是 `ERR_ASSERTION`，不是模块加载或 JSON 解析错误）**：

| 文件 | 占位内容 |
| --- | --- |
| `api/src/modules/beacon/configured-sources.ts` | 导出 `ConfiguredSourceOptions` 类型与 `createConfiguredSources()`，函数体 `return []` |
| `api/src/modules/beacon/source-router.ts` | 导出 `SourceRouterDeps`、`createSourceRouter(deps = {}) { return Router() }`、`sourceRouter = createSourceRouter()` |
| `api/src/modules/beacon/registry.ts` | 追加 `RuntimeSourceOptions` 与 `export async function buildRuntimeSources(_options = {}): Promise<BeaconSource[]> { return [] }`（其他不动） |
| `web/src/components/SourceBoard.tsx` | 导出 `SourceBoardProps` 与默认组件 `return null` |
| `web/src/types.ts` | 追加 §5.3 的类型（红阶段就加，避免 import 失败） |

占位桩阶段**不要**接线 `main.ts`、`App.tsx`、`views.ts`、`api-config.ts`、`sources.css`、`useSources.ts`，那些留给绿阶段。

### 6.1 新增 `api/tests/configured-sources.test.ts`（2 条）

```ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { createConfiguredSources } from '../src/modules/beacon/configured-sources.js'
import { buildRuntimeSources } from '../src/modules/beacon/registry.js'
import type { SourceConfig } from '../src/modules/beacon/source-config.js'

const ENABLED_SOURCE: SourceConfig = {
  id: 'demo-html',
  name: '演示列表',
  kind: 'html-list',
  url: 'https://example.test/list.html',
  enabled: true,
  itemSelector: 'li.item',
  titleAttr: 'title',
  urlAttr: 'href',
  dateSource: 'none',
  idPrefix: 'demo-',
  sourceName: 'demo',
  maxItems: 5,
  timeoutMs: 3000,
}

const SECOND_SOURCE: SourceConfig = {
  id: 'second-html',
  name: '第二个列表',
  kind: 'html-list',
  url: 'https://example.test/second.html',
  enabled: true,
  itemSelector: 'li.item',
  maxItems: 5,
  timeoutMs: 3000,
}

const DISABLED_SOURCE: SourceConfig = {
  id: 'off-html',
  name: '停用列表',
  kind: 'html-list',
  url: 'https://example.test/off.html',
  enabled: false,
  itemSelector: 'li.item',
  timeoutMs: 3000,
}

test('1. createConfiguredSources：只取 enabled 的配置、保持原顺序，源名取 sourceName ?? id', () => {
  const sources = createConfiguredSources([ENABLED_SOURCE, DISABLED_SOURCE, SECOND_SOURCE])

  assert.equal(sources.length, 2, `应只为 2 条 enabled 配置生成源，实际 ${sources.length}`)
  assert.deepEqual(
    sources.map((source) => source.name),
    ['demo', 'second-html'],
    `源名顺序应为 [demo, second-html]（sourceName 优先，缺省用 id），实际 ${JSON.stringify(sources.map((source) => source.name))}`
  )
})

test('2. buildRuntimeSources：配置源在前、hackernews 固定在后；disabled 不生成源', async () => {
  const sources = await buildRuntimeSources({
    loadConfigs: async () => [ENABLED_SOURCE, DISABLED_SOURCE],
    fetchFn: (async () => {
      throw new Error('本测试不应触发网络抓取')
    }) as unknown as typeof fetch,
  })

  assert.deepEqual(
    sources.map((source) => source.name),
    ['demo', 'hackernews'],
    `运行时源应为 [demo, hackernews]，实际 ${JSON.stringify(sources.map((source) => source.name))}`
  )
})
```

### 6.2 新增 `api/tests/source-router.test.ts`（5 条）

```ts
import test from 'node:test'
import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { createTokenGuard } from '../src/modules/auth/token-guard.js'
import { createSourceRouter, type SourceRouterDeps } from '../src/modules/beacon/source-router.js'
import type { SourceConfig } from '../src/modules/beacon/source-config.js'
import type { Beacon } from '../src/modules/beacon/types.js'

const TOKEN = 'test-token'

const BASE_CONFIGS: SourceConfig[] = [
  {
    id: 'alpha',
    name: '阿尔法源',
    kind: 'html-list',
    url: 'https://example.test/alpha.html',
    enabled: true,
    itemSelector: 'li.item',
    maxItems: 5,
  },
  {
    id: 'beta',
    name: '贝塔源',
    kind: 'html-list',
    url: 'https://example.test/beta.html',
    enabled: false,
    itemSelector: 'li.item',
    maxItems: 3,
  },
]

function makeBeacon(index: number): Beacon {
  return {
    id: `b-${index}`,
    title: `标题 ${index}`,
    url: `https://example.test/${index}.html`,
    source: 'alpha',
    score: 0,
    publishedAt: '2026-12-17T00:00:00.000Z',
  }
}

interface Harness {
  base: string
  saved: () => SourceConfig[][]
}

async function startApp(
  t: TestContext,
  options: { deps?: SourceRouterDeps; token?: string } = {}
): Promise<Harness> {
  let current: SourceConfig[] = structuredClone(BASE_CONFIGS)
  const saved: SourceConfig[][] = []

  const deps: SourceRouterDeps = {
    loadConfigs: async () => structuredClone(current),
    saveConfigs: async (next) => {
      saved.push(structuredClone(next))
      current = structuredClone(next)
    },
    collect: async () => [makeBeacon(1), makeBeacon(2), makeBeacon(3), makeBeacon(4)],
    ...options.deps,
  }

  const app = express()
  app.use(express.json())
  app.use(createTokenGuard(options.token))
  app.use('/api/sources', createSourceRouter(deps))

  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((resolve) => server.once('listening', resolve))
  const { port } = server.address() as AddressInfo

  return { base: `http://127.0.0.1:${port}`, saved: () => saved }
}

const jsonHeaders = { 'Content-Type': 'application/json' }

test('1. GET /api/sources：返回 { sources }，顺序与字段原样，不需要口令', async (t) => {
  const { base } = await startApp(t, { token: TOKEN })

  const res = await fetch(`${base}/api/sources`)
  assert.equal(res.status, 200, `GET 期望 200，实际 ${res.status}`)

  const body = (await res.json()) as { sources?: SourceConfig[] }
  assert.ok(Array.isArray(body.sources), `sources 应为数组，实际：${JSON.stringify(body)}`)
  assert.deepEqual(
    body.sources?.map((source) => source.id),
    ['alpha', 'beta'],
    `应按文件顺序返回 [alpha, beta]，实际 ${JSON.stringify(body.sources?.map((source) => source.id))}`
  )
  assert.deepEqual(body.sources, BASE_CONFIGS, '返回的配置应与存储内容一致（字段不丢）')
})

test('2. PATCH /api/sources/:id：切换 enabled 并持久化；非法 body 400、未知 id 404', async (t) => {
  const { base, saved } = await startApp(t)

  const res = await fetch(`${base}/api/sources/alpha`, {
    method: 'PATCH',
    headers: jsonHeaders,
    body: JSON.stringify({ enabled: false }),
  })
  assert.equal(res.status, 200, `PATCH 期望 200，实际 ${res.status}`)
  await res.text()

  const body = (await (
    await fetch(`${base}/api/sources`)
  ).json()) as { sources: SourceConfig[] }
  assert.equal(body.sources[0]?.enabled, false, '再次 GET 应看到已持久化的 enabled:false')
  assert.equal(body.sources[0]?.name, '阿尔法源', '其他字段应原样保留')
  assert.equal(body.sources[1]?.enabled, false, '另一条配置不应受影响')
  assert.equal(saved().length, 1, 'PATCH 应写回一次存储')

  for (const bad of [{}, { enabled: 'yes' }, { enabled: 1 }, { enabled: null }]) {
    const failed = await fetch(`${base}/api/sources/alpha`, {
      method: 'PATCH',
      headers: jsonHeaders,
      body: JSON.stringify(bad),
    })
    assert.equal(failed.status, 400, `body=${JSON.stringify(bad)} 应返回 400，实际 ${failed.status}`)
    await failed.text()
  }

  const missing = await fetch(`${base}/api/sources/nope`, {
    method: 'PATCH',
    headers: jsonHeaders,
    body: JSON.stringify({ enabled: true }),
  })
  assert.equal(missing.status, 404, `未知 id 应返回 404，实际 ${missing.status}`)
  await missing.text()
  assert.equal(saved().length, 1, '400 / 404 都不应写存储')
})

test('3. POST /api/sources/:id/test：通过返回 ok/count/sample(≤3)；空列表不通过；抛错仍 200；未知 id 404', async (t) => {
  const { base } = await startApp(t)

  const okRes = await fetch(`${base}/api/sources/alpha/test`, { method: 'POST' })
  assert.equal(okRes.status, 200, `试抓期望 200，实际 ${okRes.status}`)
  const okBody = (await okRes.json()) as { ok: boolean; count: number; sample: Beacon[]; reasons: string[] }
  assert.equal(okBody.ok, true, '4 条（未超 maxItems 5）应判定通过')
  assert.equal(okBody.count, 4, `count 应为 4，实际 ${okBody.count}`)
  assert.equal(okBody.sample.length, 3, `sample 应截到 3 条，实际 ${okBody.sample.length}`)
  assert.deepEqual(okBody.reasons, [], '通过时 reasons 应为空数组')

  const emptyApp = await startApp(t, { deps: { collect: async () => [] } })
  const emptyRes = await fetch(`${emptyApp.base}/api/sources/alpha/test`, { method: 'POST' })
  assert.equal(emptyRes.status, 200, `空结果也应 200，实际 ${emptyRes.status}`)
  const emptyBody = (await emptyRes.json()) as { ok: boolean; count: number; sample: Beacon[]; reasons: string[] }
  assert.equal(emptyBody.ok, false, '一条都没抓到应判定不通过')
  assert.equal(emptyBody.count, 0, '空结果 count 应为 0')
  assert.ok(
    emptyBody.reasons.includes('一条都没抓到：列表为空'),
    `原因应包含「一条都没抓到：列表为空」，实际 ${JSON.stringify(emptyBody.reasons)}`
  )

  const throwApp = await startApp(t, {
    deps: {
      collect: async () => {
        throw new Error('网络炸了')
      },
    },
  })
  const throwRes = await fetch(`${throwApp.base}/api/sources/alpha/test`, { method: 'POST' })
  assert.equal(throwRes.status, 200, `collect 抛错不应 5xx，实际 ${throwRes.status}`)
  const throwBody = (await throwRes.json()) as { ok: boolean; reasons: string[] }
  assert.equal(throwBody.ok, false, '抛错时应判不通过')
  assert.ok(
    throwBody.reasons.some((reason) => reason.includes('网络炸了')),
    `原因应包含异常信息，实际 ${JSON.stringify(throwBody.reasons)}`
  )

  const missing = await fetch(`${base}/api/sources/nope/test`, { method: 'POST' })
  assert.equal(missing.status, 404, `未知 id 应 404，实际 ${missing.status}`)
  await missing.text()
})

test('4. DELETE /api/sources/:id：删除写回并返回 204 空体；未知 id 404', async (t) => {
  const { base, saved } = await startApp(t)

  const res = await fetch(`${base}/api/sources/beta`, { method: 'DELETE' })
  assert.equal(res.status, 204, `DELETE 期望 204，实际 ${res.status}`)
  assert.equal(await res.text(), '', '204 不应有响应体')

  const after = (await (await fetch(`${base}/api/sources`)).json()) as { sources: SourceConfig[] }
  assert.deepEqual(
    after.sources.map((source) => source.id),
    ['alpha'],
    `删除后应只剩 alpha，实际 ${JSON.stringify(after.sources.map((source) => source.id))}`
  )
  assert.equal(saved().length, 1, 'DELETE 应写回一次存储')

  const again = await fetch(`${base}/api/sources/beta`, { method: 'DELETE' })
  assert.equal(again.status, 404, `重复 DELETE 应 404，实际 ${again.status}`)
  await again.text()
  assert.equal(saved().length, 1, '404 不应写存储')
})

test('5. 口令守卫：GET 免口令；PATCH/POST test/DELETE 无 x-admin-token 401、带口令放行', async (t) => {
  const { base } = await startApp(t, { token: TOKEN })

  const read = await fetch(`${base}/api/sources`)
  assert.equal(read.status, 200, `GET 应免口令返回 200，实际 ${read.status}`)
  await read.text()

  const noTokenPatch = await fetch(`${base}/api/sources/alpha`, {
    method: 'PATCH',
    headers: jsonHeaders,
    body: JSON.stringify({ enabled: false }),
  })
  assert.equal(noTokenPatch.status, 401, `无口令 PATCH 应 401，实际 ${noTokenPatch.status}`)
  await noTokenPatch.text()

  const noTokenTest = await fetch(`${base}/api/sources/alpha/test`, { method: 'POST' })
  assert.equal(noTokenTest.status, 401, `无口令试抓应 401，实际 ${noTokenTest.status}`)
  await noTokenTest.text()

  const noTokenDelete = await fetch(`${base}/api/sources/beta`, { method: 'DELETE' })
  assert.equal(noTokenDelete.status, 401, `无口令 DELETE 应 401，实际 ${noTokenDelete.status}`)
  await noTokenDelete.text()

  const withToken = await fetch(`${base}/api/sources/alpha`, {
    method: 'PATCH',
    headers: { ...jsonHeaders, 'x-admin-token': TOKEN },
    body: JSON.stringify({ enabled: false }),
  })
  assert.equal(withToken.status, 200, `带口令 PATCH 应放行，实际 ${withToken.status}`)
  await withToken.text()
})
```

### 6.3 新增 `web/tests/sources-view.test.tsx`（4 条）

```tsx
import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import SourceBoard from '../src/components/SourceBoard.tsx'
import { resolveView, viewHref } from '../src/views.ts'
import type { SourceConfig, SourceTestResult } from '../src/types.ts'

const noop = () => {}

const SOURCES: SourceConfig[] = [
  { id: 'stzb-notice', name: '率土公告', kind: 'html-list', url: 'https://stzb.163.com/notice/index.html', enabled: true },
  { id: 'demo-api', name: '演示接口', kind: 'json-api', url: 'https://example.test/api.json', enabled: false },
]

function renderBoard(overrides: Record<string, unknown> = {}): string {
  return renderToString(
    React.createElement(SourceBoard, {
      sources: SOURCES,
      sourcesFailed: false,
      testResults: {},
      testingId: null,
      handleToggle: noop,
      handleRemove: noop,
      handleTest: noop,
      ...overrides,
    } as React.ComponentProps<typeof SourceBoard>)
  )
}

test('1. 路由：sources 是合法视图，#/sources 与 viewHref 对应', () => {
  assert.equal(resolveView('#/sources'), 'sources', `'#/sources' 应解析为 sources，实际：${resolveView('#/sources')}`)
  assert.equal(resolveView('#/sources/'), 'sources', `'#/sources/' 应解析为 sources，实际：${resolveView('#/sources/')}`)
  assert.equal(viewHref('sources'), '#/sources', `viewHref('sources') 应为 '#/sources'，实际：${viewHref('sources')}`)
})

test('2. 源列表：名称 / id / url / 类型 / 启停态 / 操作按钮齐全，停用项带 --off', () => {
  const html = renderBoard()

  assert.match(html, /class="source-board"/, `应有 class="source-board"，实际输出：${html}`)
  assert.ok(html.includes('信息源 · 采集清单'), `标题应为「信息源 · 采集清单」，实际输出：${html}`)

  for (const text of [
    '率土公告',
    'stzb-notice',
    'https://stzb.163.com/notice/index.html',
    '演示接口',
    'demo-api',
    'https://example.test/api.json',
    'HTML 列表',
    'JSON API',
    '已启用',
    '已停用',
  ]) {
    assert.ok(html.includes(text), `应显示「${text}」，实际输出：${html}`)
  }

  const offCount = (html.match(/source-item--off/g) ?? []).length
  assert.equal(offCount, 1, `应只有停用的 1 条带 source-item--off，实际 ${offCount} 个`)

  assert.match(html, /<button[^>]*class="source-item__test"[^>]*>试抓<\/button>/, `应有「试抓」按钮，实际输出：${html}`)
  assert.match(html, /<button[^>]*class="source-item__toggle"[^>]*>停用<\/button>/, `启用的源应有「停用」按钮，实际输出：${html}`)
  assert.match(html, /<button[^>]*class="source-item__toggle"[^>]*>启用<\/button>/, `停用的源应有「启用」按钮，实际输出：${html}`)
  assert.match(html, /<button[^>]*class="source-item__remove"[^>]*>删除<\/button>/, `应有「删除」按钮，实际输出：${html}`)
})

test('3. 空列表显示空态提示；拉取失败显示失败提示且不显示空态', () => {
  const empty = renderBoard({ sources: [] })
  assert.ok(empty.includes('暂无信息源'), `空列表应显示空态文案，实际输出：${empty}`)

  const failed = renderBoard({ sources: [], sourcesFailed: true })
  assert.ok(failed.includes('信息源拉取失败'), `拉取失败应显示失败文案，实际输出：${failed}`)
  assert.ok(!failed.includes('暂无信息源'), `拉取失败时不应同时出现空态文案，实际输出：${failed}`)
})

test('4. 试抓结果渲染：成功显示 count 与前 3 条样例；失败显示原因；试抓中按钮禁用', () => {
  const results: Record<string, SourceTestResult> = {
    'stzb-notice': {
      ok: true,
      count: 2,
      sample: [
        { title: '样例甲', url: 'https://a/1' },
        { title: '样例乙', url: 'https://a/2' },
      ],
      reasons: [],
    },
    'demo-api': { ok: false, count: 0, sample: [], reasons: ['一条都没抓到：列表为空'] },
  }

  const html = renderBoard({ testResults: results })
  assert.ok(html.includes('抓到 2 条'), `成功结果应显示「抓到 2 条」，实际输出：${html}`)
  assert.ok(html.includes('样例甲') && html.includes('样例乙'), `成功结果应显示样例标题，实际输出：${html}`)
  assert.ok(html.includes('试抓未通过'), `失败结果应显示「试抓未通过」，实际输出：${html}`)
  assert.ok(html.includes('一条都没抓到：列表为空'), `失败结果应显示原因，实际输出：${html}`)

  const testing = renderBoard({ testingId: 'stzb-notice' })
  assert.match(
    testing,
    /<button(?=[^>]*class="source-item__test")(?=[^>]*disabled="")[^>]*>试抓中…<\/button>/,
    `试抓中的按钮应禁用并显示「试抓中…」，实际输出：${testing}`
  )
})
```

### 6.4 改写 `web/tests/workbench-shell.test.tsx`（4 条全文替换）

```tsx
import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import App from '../src/App.tsx'

// Step 30 批 1 / Step 32：工作台外壳（视图切换）结构契约，用 renderToString，不依赖浏览器
test('1. 默认视图为对话：chat 容器无 hidden，其余四个视图带 hidden', () => {
  const html = renderToString(React.createElement(App))

  assert.ok(
    html.includes('<div class="compass__view" data-view="chat">'),
    `chat 视图应默认可见且无 hidden 属性，实际输出：${html}`
  )
  for (const key of ['flare', 'beacons', 'terms', 'sources']) {
    assert.ok(
      html.includes(`<div class="compass__view" data-view="${key}" hidden="">`),
      `${key} 视图默认应带 hidden=""，实际输出：${html}`
    )
  }
})

test('2. 视图容器恰好 5 个，其中 4 个默认隐藏', () => {
  const html = renderToString(React.createElement(App))

  const total = html.split('class="compass__view"').length - 1
  assert.equal(total, 5, `class="compass__view" 应恰好 5 个，实际 ${total} 个，输出：${html}`)

  const hiddenCount = (html.match(/<div class="compass__view"[^>]*hidden=""/g) ?? []).length
  assert.equal(hiddenCount, 4, `带 hidden="" 的视图容器应恰好 4 个，实际 ${hiddenCount} 个，输出：${html}`)
})

test('3. 五板块仍全量挂载且都在视图容器内（不是条件渲染）', () => {
  const html = renderToString(React.createElement(App))

  const firstView = html.indexOf('class="compass__view"')
  assert.ok(firstView !== -1, `应有 class="compass__view" 的视图容器，实际输出：${html}`)

  const hooks = [
    'class="agent-chat"',
    'class="flare-alert"',
    'class="beacon-board"',
    'class="watchterm-board"',
    'class="source-board"',
    'class="probe-card',
  ]

  for (const hook of hooks) {
    const index = html.indexOf(hook)
    assert.ok(index > firstView, `隐藏视图也应挂载 ${hook} 且位于视图容器之内，实际 index=${index}，firstView=${firstView}`)
  }
})

test('4. 侧栏两组导航：工作台在前、治理在后，五项 hash 顺序固定', () => {
  const html = renderToString(React.createElement(App))

  const groupCount = html.split('class="compass__nav-group"').length - 1
  assert.equal(groupCount, 2, `compass__nav-group 应出现 2 次，实际 ${groupCount} 次，输出：${html}`)

  const workIndex = html.indexOf('工作台')
  const governIndex = html.indexOf('治理')
  assert.ok(workIndex !== -1, `应有分组标「工作台」，实际输出：${html}`)
  assert.ok(governIndex !== -1, `应有分组标「治理」，实际输出：${html}`)
  assert.ok(workIndex < governIndex, `「工作台」应在「治理」之前，实际 ${workIndex} vs ${governIndex}`)

  const chatIndex = html.indexOf('href="#/chat"')
  const flareIndex = html.indexOf('href="#/flare"')
  const beaconsIndex = html.indexOf('href="#/beacons"')
  const termsIndex = html.indexOf('href="#/terms"')
  const sourcesIndex = html.indexOf('href="#/sources"')

  assert.ok(
    chatIndex !== -1 && flareIndex !== -1 && beaconsIndex !== -1 && termsIndex !== -1 && sourcesIndex !== -1,
    `五项导航都应存在，实际 chat=${chatIndex} flare=${flareIndex} beacons=${beaconsIndex} terms=${termsIndex} sources=${sourcesIndex}`
  )
  assert.ok(
    chatIndex < flareIndex && flareIndex < beaconsIndex && beaconsIndex < termsIndex && termsIndex < sourcesIndex,
    `导航顺序应为 chat → flare → beacons → terms → sources，实际 chat=${chatIndex} flare=${flareIndex} beacons=${beaconsIndex} terms=${termsIndex} sources=${sourcesIndex}`
  )
})
```

### 6.5 改写 `web/tests/app-shell.test.tsx` 第 2 条（仅这一条）

```ts
test('侧栏导航改为哈希路由视图链接，当前页 aria-current 唯一', () => {
  const html = renderToString(React.createElement(App))
  for (const href of ['#/chat', '#/flare', '#/beacons', '#/terms', '#/sources']) {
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

- 其他测试文件（`workbench-view.test.ts`、`agent-chat.test.ts`、`chat-hero.test.tsx`、`step29-layout.test.tsx` 等）一条不改。

## 7. 红绿口径

- 基线（2026-12-17 验收方实跑）：**api 190/190、web 144/144**。
- **红阶段**（先落 §6 占位桩，再写测试）：
  - api：**190 绿 / 7 红 / 197 总**（新增 2+5 条全红）；
  - web：**139 绿 / 9 红 / 148 总**（改写 5 条旧断言变红 + 新增 4 条红）；
  - 红因必须全是 `ERR_ASSERTION`。数字或错误类型不符 → 停手贴完整输出，不改断言、不实现。
- **绿阶段**：
  - `cd api && npm test` → **197/197**；`cd api && npx tsc --noEmit` → exit 0
  - `cd web && npm test`（须先起 api 3001 并等 `/api/probe/status` 返回 200）→ **148/148**
  - `cd web && npm run build` → exit 0
  - `cd web && node src/styles/check-css-vars.mjs` → 未定义 0 / 未引用 0，exit 0
  - `cd web && npx tsc --noEmit --noUnusedLocals` → 只允许既有 `SweepFilteredHint.tsx(1,8) TS6133`

## 8. 允许改动的文件（白名单，多一个停手回报）

| 操作 | 文件 |
| --- | --- |
| 新增 | `api/src/modules/beacon/configured-sources.ts` |
| 新增 | `api/src/modules/beacon/source-router.ts` |
| 修改 | `api/src/modules/beacon/registry.ts`（仅追加 `buildRuntimeSources` 及所需 import） |
| 修改 | `api/src/main.ts`（2 处 import、1 行路由挂载、`collectBeacons` 注入改 1 行） |
| 新增 | `api/tests/configured-sources.test.ts`、`api/tests/source-router.test.ts` |
| 新增 | `web/src/components/SourceBoard.tsx`、`web/src/state/useSources.ts`、`web/src/styles/sources.css`、`web/tests/sources-view.test.tsx` |
| 修改 | `web/src/views.ts`、`web/src/api-config.ts`、`web/src/types.ts`、`web/src/App.tsx`、`web/src/index.css`（+1 行 import） |
| 修改 | `web/tests/workbench-shell.test.tsx`（4 条）、`web/tests/app-shell.test.tsx`（仅第 2 条） |

不碰：`source-store.ts`、`source-config.ts`、`generic-source.ts`、`validation.ts`、`beacon/router.ts`、`sweep/*`、`agent/*`、`tokens.css`、其他 CSS/组件/state、`api/data/sources.json`、任何 `package.json`。

## 9. 硬边界

1. **红因必须 `ERR_ASSERTION`**：先落占位桩；api 路由测试先断言 `res.status` 再 `res.json()`（避免 404 HTML 触发 SyntaxError）。
2. **不破坏既有契约**：`beaconSources` 可变数组注入、`collectBeacons(sources = beaconSources)` 默认参数、`/api/beacons` 行为不变。
3. **`sources.json` 只在 PATCH / DELETE 时写**（GET、POST test 不写）；原子写走既有 `saveSourceConfigs`。
4. **SSR 安全**：`useSources` 的 `useEffect` 只在浏览器跑；`SourceBoard` 必须是纯 props 组件（不能自己在组件里 fetch），否则 SSR 测不到结构。
5. **不新增令牌、不写死颜色**；CSS 闸门必须 0/0；不写 `outline:none`。
6. 不提交、不推送；不改 `.gitignore`；不改白名单外任何文件。
7. 写接口口令：新路由不自己挂守卫，依赖 `main.ts` 全局 `createTokenGuard`；测试里用 `createTokenGuard('test-token')` 拼 app 验 401/放行。
8. 试抓抛错（`collect` reject）必须 `200` 返回 `{ ok:false, ... }`，不允许 5xx。

## 10. 验收步骤（Trae 回报 + 验收方复核）

**Trae**：

1. **红阶段**：落 §6 占位桩 → 写 §6.1~§6.3 新测试 + 改写 §6.4~§6.5 → 起 api 3001 等就绪 → 跑 `api npm test` 与 `web npm test`，贴计数原文与 7+9 条红首行（必须全是 `ERR_ASSERTION`）。
2. **实现**：§3 → §4 → §5。
3. **绿阶段**：跑 §7 五道闸门，贴命令原文（web 测试须先起 api 3001）；贴 `git diff --stat`、`git status --short`，对照 §8 白名单逐项打勾。
4. **回报**：红绿计数原文、绿阶段各命令原文、`source-router.ts` / `SourceBoard.tsx` 全文、`registry.ts` 与 `main.ts` 的 diff、偏离说明。不提交、不推送。

**验收方**：

1. 核对红阶段计数与 7+9 条红因首行均为 `ERR_ASSERTION`；核对测试代码与 §6 一致（未改语义、未放宽断言）。
2. 复跑：api `npm test` 197/197、`npx tsc --noEmit` exit 0；web `npm test` 148/148（需先起 3001）、`npm run build` exit 0、CSS 闸门 0/0、`tsc --noEmit --noUnusedLocals` 仅既有 TS6133。
3. `git diff --stat` / `git status --short` 对照 §8 白名单。
4. 实机：起 api + web，CDP 1280/390：
   - 打开 `http://localhost:5173/#/sources`：页头显示、侧栏「治理」下「关键词 / 信息源」、当前项「信息源」带 `aria-current="page"`；列出 `率土公告 / stzb-notice` 与 `率土新闻 / stzb-news`（HTML 列表、已启用）；无横向溢出。
   - 点 `试抓`（stzb-notice）：按钮先变「试抓中…」再出现 `抓到 N 条` + 前 3 条标题，或 `试抓未通过` + 原因（网络不可达也算通路成功，记录实际结果）。
   - 点 `停用`（stzb-news）→ 变 `已停用` + `source-item--off`；`curl http://localhost:3001/api/sources` 确认 `enabled:false` 已写盘；刷新仍停用；再点 `启用` 还原为 `true`，确认 `api/data/sources.json` 恢复两条 enabled。
   - 直接打开 `#/sources` 刷新仍停留；切 `#/chat` 再回来视图正常。
   - 在 `api/` 下执行 `node --import tsx -e "const m = await import('./src/modules/beacon/registry.ts'); console.log((await m.buildRuntimeSources()).map((s) => s.name))"` → 期望 `[ 'stzb', 'news', 'hackernews' ]`（证明配置源已进入运行时采集源）。
   - 确认 `git status` 不含 `api/data/sources.json`。
5. 验收通过后由验收方补 §12 验收记录与 `specs/开发路线说明.md` 进度行；提交推送等用户发话。

## 11. 遗留（不在本步）

- 新建 / 编辑源的非 enabled 字段（走 `add_source` 或手改 JSON）；后续可在 `#/sources` 加「丢 URL 自动生成」入口。
- `/api/beacons` 旧接口仍用 `beaconSources`（手写源），与配置源未接线；前端不用它。
- 「巡检设置」独立视图（当前在热点列表视图内）。
- 真实 LLM `add_source` 与新视图联动未验（需有效 key）。
- 管理页只列 `sources.json` 里的配置源；HN 是写死在 `buildRuntimeSources` 尾部的内置源，清单里看不到也不能停用/删除。后续可在页头加一句说明，避免误以为 HN 被删。
- 试抓为服务端真发外网请求，无缓存、无频控；前端仅禁用当前条目按钮，连点不同条目会并发打到源站。視风险低暂不改。

## 12. 验收记录（Step 32）

- **红阶段**（Trae 回报，验收方核对测试代码与 §6 一致、未改语义）：api **190 绿 / 7 红 / 197 总**，web **139 绿 / 9 红 / 148 总**，16 条红首行全为 `ERR_ASSERTION`，无模块加载错误、无 JSON/SyntaxError。
- **绿阶段**（验收方复跑一致）：api `npm test` **197/197**、`npx tsc --noEmit` exit 0；web `npm test` **148/148**、`npm run build` exit 0（43 modules）、变量闸门 13 文件 0/0 exit 0、`tsc --noEmit --noUnusedLocals` 仅既有 `SweepFilteredHint.tsx(1,8) TS6133`。
- **配置源进运行时**（验收方直调）：`node --import tsx` 调 `buildRuntimeSources()` → `['stzb', 'news', 'hackernews']`，证明 `sources.json` 的两条 enabled 源已进入采集，HN 手写源固定在后。Windows 下 import 绝对路径须用 `file:///I:/...` 形式，否则 `ERR_UNSUPPORTED_ESM_URL_SCHEME`。
- **实机 CDP（1280 / 390）**：
  - 直接打开 `http://localhost:5173/#/sources`：hash 保持；侧栏 5 项，当前项「信息源」带 `aria-current="page"`；5 个视图仅 `sources` 可见；列表两条（率土公告 / stzb-notice / HTML 列表 / 已启用，率土新闻 / stzb-news / HTML 列表 / 已启用），每条 3 个按钮「试抓 / 停用 / 删除」；无横向溢出。
  - 点「试抓」（stzb-notice）：真抓外网返回 `抓到 10 条`，前 3 条为 12 月 16 日更新预告；按钮回到「试抓」可用态，证明 `testingId` 正确复位。
  - 点「停用」（stzb-notice）→ 变「已停用」+ `source-item--off` + 按钮「启用」；刷新后仍停留 `#/sources`、仍停用、当前项仍是信息源；再点「启用」还原为「已启用」。全程写盘成功，`api/data/sources.json` 最终两条 `enabled:true`，与初始一致。
  - 390 宽：`scrollWidth === clientWidth === 390`，5 个导航与 2 条源均正常显示，无溢出；截图核对视觉正常。
- **Trae 偏离（接受）**：`抓到 ${count} 条` 用单表达式模板串，避开 React 19 SSR 在文本与插值间插 `<!-- -->` 导致逐字断言失败（与 Step 20 同类坑）；`.source-board__title` 复刻同款标题样式、圆角用 `var(--radius-md)`，均只用已有令牌。
- **对 Trae 四点留意的裁决**：
  1. 「`sources.json` 缺失会让官方公告源静默消失」——**证伪**。`loadSourceConfigs()` 缺文件返回 `cloneDefaults()`（两条 stzb 均 enabled），`buildRuntimeSources` 默认走它；直调结果也已确认。无需兜底改动。
  2. 「管理页看不到 hackernews」——规格既定取舍（两阶段抓取无法配置化，HN 写死在运行时源尾部），本步不改代码；但这是真实的认知落差，已记入 §11 遗留，后续可在页头加一句「HN 为内置源，不在此清单」。
  3. 「试抓无缓存无频控」——本步不改；用户连点不同条目会并发请求源站，风险低，记入 §11。
  4. 旧账（`check-css-vars.mjs` 正则、Step 28 对比度、Step 24 待裁决项）本步不动。
