# Step 23 说明：同源部署改造 + 写接口访问口令

## 目标

让项目在云电脑上以**单端口 3001** 对外服务：Express 同时提供 API 和前端静态文件，cpolar 只需映射一条隧道，手机与本机走同一地址。同时给写接口加共享口令，防止公网暴露后 AI key 被盗用。

## 落地内容

| 文件 | 改动 |
|---|---|
| `web/src/api-config.ts`（新增） | 5 个 API 常量改为相对路径 `/api/*`，`API_BASE = ''` |
| `web/src/App.tsx` | 删掉 5 个写死地址，10 处 `fetch` → `apiFetch`，顶栏加「访问口令」按钮 |
| `web/src/api-token.ts`（新增） | localStorage 读写口令；`apiFetch` 用 `Headers` 合并请求头；401 弹窗重输并重试一次 |
| `web/src/index.css` | 补 `.compass__token` 描边按钮样式 |
| `web/vite.config.ts` | dev 下 `/api` 代理到 3001，开发模式也同源 |
| `api/src/modules/static/serve.ts`（新增） | 纯函数 `shouldServeSpa(method, path)`，SPA 兜底判定 |
| `api/src/modules/auth/token-guard.ts`（新增） | `createTokenGuard(token)`：`GET/HEAD/OPTIONS` 放行，其余 `/api/*` 校验 `x-admin-token` |
| `api/src/main.ts` | 挂静态目录 + SPA 兜底；口令守卫接在 `express.json()` 之后；未配口令时启动告警 |
| `api/.env.example` | 登记 `ADMIN_TOKEN` |
| `api/package.json` | 加 `"start": "node dist/main.js"` |
| `api/src/modules/keyexpand/store.ts` | `./client` → `./client.js`（见「偏差与拍板」） |
| `scripts/ensure-token.mjs`（新增） | 首次生成 48 位随机口令写入 `api/.env`，之后幂等返回已有值 |
| `start.bat` | 改为生产版：build → 生成口令 → 起服务 → 拉 cpolar → 打开浏览器 |

## 关键技术决策

**1. 为什么同源而不是两条隧道**

前端写死 `localhost:3001` 的根因是前后端不同源。让 Express 直接托管 `web/dist` 后，手机访问的页面和 API 都在 cpolar 的同一个域名下，相对路径 `/api/*` 自然指向正确的后端。CORS 中间件保留未动（`web/tests/probe-contract.test.ts:18` 锁着它的返回值），同源后它不再被用到但无害。

**2. 口令只保护写操作**

`token-guard.ts:11` 明确放行 `GET/HEAD/OPTIONS`。原因有两个：读接口不烧 AI key，风险低；SSE 用 `EventSource`，浏览器不允许自定义 header，硬要保护就得把口令塞进 query string（会进日志和浏览历史，更不安全）。

**3. 口令只能持久化一次**

`ensure-token.mjs` 首次生成随机串写进 `api/.env`，后续调用幂等返回同一值。如果每次启动都换口令，手机浏览器 localStorage 里存的值会立刻失效，每次都要重输。stdout 只打印口令本身供 bat 捕获，诊断走 stderr。

## 验收记录（我亲手做的）

- api `npm test`：**145/145**（原 129 + 新增 16，含我补的 PATCH/DELETE 两条）
- web `npm test`：**120/120**（原 110 + 新增 10）
- `npm run build`（api 与 web）：退出码 0
- 生产模式 `ADMIN_TOKEN=localtesttoken123 npm start`，curl 九条：

```
GET  /                            无 header -> 200   text/html
GET  /api/probe/status            无 header -> 200
GET  /api/sweep/latest            无 header -> 200
POST /api/watch-terms             无 header -> 401   带 header -> 400（进业务逻辑）
PATCH /api/watch-terms/xxx/toggle 无 header -> 401   带 header -> 404（进业务逻辑）
DELETE /api/watch-terms/xxx       无 header -> 401   带 header -> 404（进业务逻辑）
```

带 header 的那几条返回 400/404 而不是 401，证明守卫放行后请求真的到达了业务路由。

- 口令持久化：`ensure-token.mjs` 连跑两次，token 长度 48，`api/.env` 中 `ADMIN_TOKEN` 恰好一行，`SILICONFLOW_API_KEY` 行完好。

## 偏差与拍板

| 偏差 | 拍板 |
|---|---|
| Trae 把 `keyexpand/store.ts` 的 `import './client'` 补成 `'./client.js'`，超出任务说明 §4 范围 | **认下**。原版用 `moduleResolution: bundler`，`tsc` 不补扩展名，回退后 `node dist/main.js` 必报 `ERR_MODULE_NOT_FOUND`，`start` 脚本失效。这是让方案成立的最小必要修复 |
| 绿阶段测试只锁了 POST 和 OPTIONS，没锁 PATCH/DELETE | 我补了两条单测（`token-guard.test.ts`），并亲手 curl 验了 PATCH/DELETE。守卫实现本身正确，缺的只是回归锁 |
| `App.tsx` 新增的口令按钮没有样式 | 我补了 `.compass__token` 描边样式，并把按钮从标题与副标题之间移到副标题之后 |
| 任务说明 §6 原写 api 新增 13 条，补测后实际 16 条 | 本文件按实测数字记录 |

## 部署用法

把整个项目文件夹拖到云电脑（含 `node_modules`、`.env`），双击根目录 `start.bat`。脚本会：

1. 检查 Node，缺依赖时自动 `npm install`
2. build web 与 api
3. 首次生成访问口令并写入 `api/.env`，窗口里显示一次——手机端需要在页面上点「访问口令」输入它
4. 起单端口服务（3001）
5. 如果 `cpolar` 命令在 PATH 里，自动 `cpolar http 3001`；否则提示手动打开 cpolar 客户端映射 3001

cpolar 免费版域名会变，公网地址以 cpolar 客户端面板显示的为准。

## 遗留

- 数据仍落本地 JSON（`api/data/*.json`），云电脑重装要手工搬
- 巡检定时器绑在进程里，服务窗口关掉就停
- 只做单一共享口令，没有用户体系
- cpolar 常驻开机自启（nssm / 任务计划）未做，目前靠双击
