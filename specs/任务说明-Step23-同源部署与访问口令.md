# 任务说明 Step 23：同源部署改造 + 写接口访问口令

> 目的：让项目能在云电脑上以**单端口**（3001）对外服务，手机走 cpolar 一条隧道就能访问；同时给 9 个写接口加访问口令，防止公网上被人盗用 AI key。
> 范围：只改 `api/src/main.ts`、`api/src/modules/auth/`（新增）、`api/src/modules/static/`（新增）、`api/.env.example`、`api/package.json`、`web/src/App.tsx`、`web/src/api-config.ts`（新增）、`web/src/api-token.ts`（新增）、`web/vite.config.ts`，以及对应新增测试。
> **最终的一键部署脚本由我（方案方）写，不在这次任务里。**

## 0. 一句话目标

改完之后：浏览器打开 `http://<任意域名>/` 就能看到页面，页面里的 API 请求自动打到同一个域名的 `/api/*`；所有写操作（改关键词、触发巡检、AI 审核、关键词扩展）必须带正确口令，读操作和 SSE 不受影响。本机 `localhost:5173` 开发模式照旧可用。

## 1. 现状核实（我已逐行读过，别再猜）

| 事实 | 证据 |
|---|---|
| 前端 5 个地址写死 `http://localhost:3001` | `web/src/App.tsx:20-24` |
| 共 10 处 `fetch` | 读：189（probe）、211（sweep/latest）、333（watch-terms）；写：292（sweep/run）、310（sweep/settings）、364（新增词）、429（改别名）、449（toggle）、454（删除）、468（key-expand） |
| SSE 一处 | `web/src/App.tsx:260`：`new EventSource(\`${FLARE_URL}/stream\`)` |
| 后端 9 个写接口零鉴权 | beaconaudit / beaconmatch / keyexpand / sweep×2 / watchterm×4，见 `grep -rn '\.post(\|\.patch(\|\.delete(' api/src` |
| CORS 写死 5173，且**有测试锁着** | `api/src/main.ts:37`；`web/tests/probe-contract.test.ts:18` 断言返回值必须是 `http://localhost:5173` |
| 后端无静态托管 | `api/src/main.ts` 只有 8 个 `/api` 路由 |
| `api/package.json` 只有 dev/build/test | 没有 `start` |
| 测试基线 | api 129 / web 110（web 须先起 3001）/ skill 40 |

**路径推导的关键巧合（别自作聪明改）**：`api/src/main.ts` 在开发时位于 `api/src/`，构建后位于 `api/dist/`。两种情况下 `new URL('../../web/dist', import.meta.url)` 都指向项目根的 `web/dist/`。写成 `../web/dist` 只在其中一种情况成立。

## 2. 核心契约

### 2.1 前端地址同源化

**新增 `web/src/api-config.ts`**：

```ts
// 空串 = 跟随当前页面地址（相对路径）。dev 由 vite proxy 转发，prod 由 Express 同源提供。
export const API_BASE = ''
export const PROBE_URL = `${API_BASE}/api/probe/status`
export const KEY_EXPAND_URL = `${API_BASE}/api/key-expand`
export const WATCH_TERMS_URL = `${API_BASE}/api/watch-terms`
export const SWEEP_URL = `${API_BASE}/api/sweep`
export const FLARE_URL = `${API_BASE}/api/flare`
```

**硬约束**：不许用 `import.meta.env`。web 测试用 `node --import tsx --test` 在 Node 下直接 import 这些模块，`import.meta.env` 在 Node 里是 `undefined`，写 `import.meta.env.VITE_X` 会当场抛 TypeError，红因就不是 ERR_ASSERTION 了。

**改 `web/src/App.tsx`**：

1. 删掉第 20–24 行的 5 个 `const XXX_URL = 'http://localhost:3001/...'`，改成从 `./api-config` import。
2. 把 §1 表格里那 10 处 `fetch(` 全部换成 `apiFetch(`（`apiFetch` 定义在 §2.5 的新文件）。**`EventSource` 那处不许动**——EventSource 不能自定义 header，但它会自动用当前源，同源后天然正确。
3. 顶栏标题「热点罗盘」所在元素旁边加一个按钮，文案 `口令`，点击逻辑见 §2.5。

### 2.2 vite 代理（让 dev 也同源）

`web/vite.config.ts`：

```ts
server: {
  port: 5173,
  proxy: {
    '/api': { target: 'http://localhost:3001', changeOrigin: false }
  }
}
```

这样 dev 下浏览器访问的是 `http://localhost:5173/api/*`，由 vite 转发到 3001。CORS 中间件因此不再被用到，但**必须保留**（有测试锁着，且留着对旧行为无害）。

### 2.3 后端静态托管

**新增 `api/src/modules/static/serve.ts`**，只放一个可单测的纯函数：

```ts
export function shouldServeSpa(method: string, path: string): boolean {
  // GET 且不是 /api 开头（含恰好等于 '/api'）才返回 true
}
```

判定表：

| method | path | 返回 |
|---|---|---|
| GET | `/` | true |
| GET | `/any/deep/route` | true |
| GET | `/api` | false |
| GET | `/api/probe/status` | false |
| POST | `/` | false |

**改 `api/src/main.ts`**：

```ts
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { shouldServeSpa } from './modules/static/serve.js'

const WEB_DIST = fileURLToPath(new URL('../../web/dist', import.meta.url))
```

在 8 个 API 路由**之后**追加：

```ts
app.use(express.static(WEB_DIST))
app.use((req, res, next) => {
  if (!shouldServeSpa(req.method, req.path)) return next()
  res.sendFile(path.join(WEB_DIST, 'index.html'))
})
```

顺序很重要：API 路由 → token guard（见 2.4）→ API 路由 → static → SPA 兜底。准确地说，token guard 要放在 `express.json()` 之后、8 个 `/api` 路由之前；static 和兜底放在 8 个路由之后。

**不要改 CORS 中间件**，一个字都不许动。

### 2.4 写接口访问口令

**新增 `api/src/modules/auth/token-guard.ts`**：

```ts
import { timingSafeEqual } from 'node:crypto'
import type { RequestHandler } from 'express'

export function createTokenGuard(token: string | undefined): RequestHandler
```

判定规则（逐条实现，别加别的）：

| 条件 | 行为 |
|---|---|
| `token` 为 `undefined` 或空串 | 全放行（本机开发不配口令也要能跑） |
| 请求路径不是 `/api` 开头 | 放行（静态文件不能被拦） |
| method 是 `GET` / `HEAD` / `OPTIONS` | 放行（读接口公开；SSE 的 EventSource 带不了 header） |
| header `x-admin-token` 缺失 | `401 { error: 'unauthorized' }` |
| header 与 token 不等长 | 401（**先比长度再调 timingSafeEqual**，否则它会抛） |
| header 与 token 一致 | `next()` |

用 `timingSafeEqual(Buffer.from(actual), Buffer.from(token))`，别用普通 `===`（不是功能差异，是不给时序侧信道留口子，成本为零）。

**改 `api/src/main.ts` 接线**：

```ts
app.use(createTokenGuard(process.env.ADMIN_TOKEN))
```

放在 `app.use(express.json())` 之后、8 个 `/api` 路由之前。启动块里加一句：

```ts
if (!process.env.ADMIN_TOKEN) console.warn('[warn] ADMIN_TOKEN is not set: write endpoints are OPEN')
```

**改 `api/.env.example`** 追加（不要动已有内容）：

```text
# 写接口访问口令。留空 = 不校验（仅本机开发用）；部署到公网必须填随机串。
# 生成方式：node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"
ADMIN_TOKEN=
```

**改 `api/package.json`** 的 scripts 加一条：

```json
"start": "node dist/main.js"
```

注意 `build` 已输出到 `api/dist/`，所以 `start` 直接跑构建产物，不需要 tsx。

### 2.5 前端口令收发

**新增 `web/src/api-token.ts`**：

```ts
const STORAGE_KEY = 'trend-compass.admin-token'

export class AdminTokenError extends Error { /* message 自定 */ }

export function getAdminToken(): string
export function setAdminToken(value: string): void
export async function apiFetch(input: string, init?: RequestInit, retry?: boolean): Promise<Response>
```

契约：

1. `getAdminToken` / `setAdminToken` 内部用 `try/catch` 包住 `localStorage`。**SSR 和 node:test 下没有 `localStorage`**，不许抛。
2. `apiFetch` 在 header 里带 `x-admin-token`（有值时）；用 `new Headers(init.headers)` 合并，不许覆盖调用方已有的 header。
3. 返回 401 时：调 `globalThis.window?.prompt?.('访问口令不正确，请重新输入', '')`，用户输入非空就 `setAdminToken` 并**重试一次**（`retry=false` 防止死循环）；重试仍 401 就 `throw new AdminTokenError()`。
4. 没有 `window`（node:test 环境）就不弹窗，直接抛 `AdminTokenError`。

**App.tsx 顶栏「口令」按钮**：

```ts
const current = getAdminToken()
const next = window.prompt('设置访问口令（留空表示不发送）', current)
if (next !== null) setAdminToken(next.trim())
```

用原生 `prompt` 即可，这一版不另做弹层 UI。

## 3. 硬性约束（踩过的坑，逐条对照）

| # | 约束 | 原因 |
|---|---|---|
| 1 | 零新增第三方依赖 | 项目铁律，仍是 express + dotenv |
| 2 | **CORS 中间件一个字不许改** | `web/tests/probe-contract.test.ts:18` 锁死了返回值 |
| 3 | 不许用 `import.meta.env` | Node 测试环境没有，会产生 TypeError 假红 |
| 4 | 不许改 `EventSource` 那一行 | 它带不了 header，但同源后自动正确 |
| 5 | 读接口（GET）不做鉴权 | 否则 SSE 无法工作，且读接口不烧 key |
| 6 | `timingSafeEqual` 前必须先比长度 | 不等长会抛异常 |
| 7 | 既有测试**一条都不许改**（包括断言和 fixture） | 这步是纯增量改造，旧行为全部要保住 |
| 8 | 不许改任何业务模块内部逻辑 | beacon / sweep / audit / watchterm 都不碰 |
| 9 | 不提交、不推送 | 红/绿都只改工作区，等人工放行 |
| 10 | 不许动 `start.bat` 和 README | 由我在你交付后统一改 |

## 4. 要改 / 新增的文件

### 新增（代码）
- `api/src/modules/auth/token-guard.ts`
- `api/src/modules/static/serve.ts`
- `web/src/api-config.ts`
- `web/src/api-token.ts`

### 修改（代码）
- `api/src/main.ts`（接线 + 静态托管 + 启动告警）
- `api/.env.example`（追加 ADMIN_TOKEN）
- `api/package.json`（加 start 脚本）
- `web/src/App.tsx`（10 处 fetch → apiFetch + 顶栏按钮）
- `web/vite.config.ts`（proxy）

### 新增（测试）
- `api/tests/token-guard.test.ts`
- `api/tests/static-serve.test.ts`
- `web/tests/api-config.test.ts`
- `web/tests/api-token.test.ts`

### 由我写（Trae 不许碰）
- `specs/Step23-说明.md`（绿阶段验收后）
- `start.bat`（改成生产版）
- `README.md`（更新部署说明）
- `specs/开发路线说明.md`（锚点补到 Step 23）

## 5. 测试清单

### `api/tests/token-guard.test.ts`（7 条）

用 mock req/res/next 直接调 guard，**不占端口、不联网**：

```ts
const req = { path: '/api/watch-terms', method: 'POST', get: (k: string) => headers[k] } as unknown as Request
const res = { status: () => ({ json: (body: unknown) => { captured = body } }) } as unknown as Response
let nextCalled = false
```

1. `createTokenGuard(undefined)` + POST 无 header → `nextCalled === true`
2. `createTokenGuard('')` + POST 无 header → 放行
3. `createTokenGuard('secret')` + GET `/api/probe/status` → 放行
4. `createTokenGuard('secret')` + POST 无 header → 401，`captured = { error: 'unauthorized' }`
5. `createTokenGuard('secret')` + POST header `wrong` → 401
6. `createTokenGuard('secret')` + POST header `secret` → 放行
7. `createTokenGuard('secret')` + POST `/assets/index.js`（非 api 路径）→ 放行

再补一条 OPTIONS：8. `createTokenGuard('secret')` + OPTIONS `/api/watch-terms` → 放行。

### `api/tests/static-serve.test.ts`（5 条）

直接调 `shouldServeSpa`，按 §2.3 判定表逐条断言，`/` 与 `/any/deep/route` 为 true，`/api`、`/api/probe/status`、POST `/` 为 false。

### `web/tests/api-config.test.ts`（5 条）

逐条断言 5 个常量**严格等于** `/api/xxx`，且不含 `localhost`。写成：

```ts
assert.equal(PROBE_URL, '/api/probe/status')
assert.ok(!PROBE_URL.includes('localhost'))
```

### `web/tests/api-token.test.ts`（5 条）

node:test 下手动注入假 storage：

```ts
const store = new Map<string, string>()
;(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
}
```

1. `setAdminToken('abc')` → `getAdminToken() === 'abc'`
2. 删掉 `globalThis.localStorage` 后 get/set 都不抛
3. mock `globalThis.fetch`，`apiFetch('/api/sweep/run', { method:'POST' })` → 断言捕获到的 headers 里有 `x-admin-token: abc`
4. mock fetch 第一次返回 401、第二次返回 200；mock `globalThis.window.prompt` 返回 `newtoken` → 断言第二次 header 是 `newtoken`
5. mock fetch 两次都 401 → `assert.rejects(..., AdminTokenError)`

> 注意测试后恢复 `globalThis.fetch` / `window`，别污染同进程的别的测试文件（node:test 每个文件独立进程，但同一文件内多条测试共享）。

## 6. 验收四要素（我复核时会亲手做）

1. api `npm test` → **129 + 13 = 142 条全绿**；web `npm test` → **110 + 10 = 120 条全绿**（先起 3001）；skill 40 条零回归。
2. `cd api && npm run build`、`cd web && npm run build` 退出码均为 0。
3. **静态托管真验**：只起后端 `npm start`（不开 vite），浏览器打开 `http://localhost:3001/` 能看到「热点罗盘」完整页面，刷新不 404。这条证明同源成立。
4. **口令真验**：配好 `ADMIN_TOKEN` 后，用 curl 打 `POST /api/sweep/run` 不带 header → 401；带正确 header → 200/SSE 不受影响；`GET /api/sweep/latest` 不带 header → 200。
5. **dev 零回归**：`start.bat` 两个窗口仍能起，浏览器 `localhost:5173` 能正常读到后端数据（vite proxy 生效）。

## 7. 红阶段（先做，贴输出等放行）

```
1. 新增四个源文件的占位实现：
   - token-guard.ts: createTokenGuard 恒返回 (_req,_res,next)=>next()
   - static/serve.ts: shouldServeSpa 恒返回 false
   - api-config.ts: 五个常量仍写 http://localhost:3001/...
   - api-token.ts: get/set 空实现，apiFetch 直接调 fetch
2. 新增四个测试文件，按 §5 清单逐条写，一条不许少（尤其 OPTIONS、长度不等、
   localStorage 缺失、401 重试、api-config 不含 localhost）
3. 跑 api npm test 与 web npm test
4. 红因必须全部是 ERR_ASSERTION；出现 ERR_MODULE_NOT_FOUND / TypeError 说明占位写错，
   自己修占位，不许改测试
5. 不许接线 main.ts、不许改 App.tsx、不许改 vite.config.ts —— 那是绿阶段的事
回报贴：pass/fail 数字、每条红的用例名 + 红因原文、四条占位分别对应哪些负向用例
```

## 8. 绿阶段（放行后做）

按 §2.1 → §2.2 → §2.3 → §2.4 → §2.5 顺序实现，每完成一块跑一次对应测试。**不要动 §5 的断言来迁就实现**，实现不符合断言就改实现。

## 9. 交付回报（六项，缺一项视为未交付）

1. api / web 两组 `npm test` 的 pass/fail 数字原文
2. 四个新测试文件每条用例名 + 关键断言源码
3. `api/src/main.ts`、`web/src/App.tsx` 的 `git diff`（不是描述，是 diff 原文）
4. `npm run build` 两条命令的退出码与最后 5 行输出
5. 静态托管真验：只起后端访问 `http://localhost:3001/` 的截图或 HTML 片段
6. 口令真验：curl 三条（无 header POST / 有 header POST / 无 header GET）的状态码原文

## 附：本步 **不** 做的事

- 不做最终一键部署脚本与 cpolar 启动逻辑（我写）
- 不做用户管理、登录页、多口令，只做「一个共享口令」
- 不做 HTTPS 自签证书（cpolar 的公网地址自带 https）
- 不做 systemd / nssm 服务注册（先双击脚本跑，稳定后再做常驻）
- 不改数据持久化方式（仍本地 JSON）
- 不做多实例去重（巡检仍绑进程）
