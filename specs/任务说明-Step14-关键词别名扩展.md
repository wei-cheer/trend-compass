# 任务说明 Step 14：关键词别名扩展（让官方公告标题能被命中）

> 出给人：代码 AI（Trae） · 出方案：方案 AI · 日期：2026-11-29 · 路线第 14 步
> 前置：Step 13 已验收推送（`3afd5c3`）。本步解决 Step 13 留下的**匹配层缺口**：官方标题"时代版11月25日例行更新预告"不含"率土之滨"四字，现有纯文本匹配命中不到。

## 0. 一句话目标

给每个关键词配一组**别名**（如"率土之滨"→ 时代版 / 青春版 / 爽玩版 / 征服赛季 / 武将 / 战法），匹配器把别名当同义词一起找——官方公告不用改标题就能被命中，且别名由你在前端随时增删。

## 1. 为什么这样定（方案 AI 已核对现有代码）

四选一拍板结果：**给关键词加别名字段**（不是 source 兜底、不是 AI 语义匹配、不是内置词表）。理由：可配置、零依赖、纯离线可测，接其他游戏源也能复用。

现有代码核对结论（都读过了，别再猜）：

| 现状 | 文件 | 影响 |
| --- | --- | --- |
| `WatchTerm` 只有 id/text/category/isActive/createdAt | `api/src/modules/watchterm/types.ts` | 要加 `aliases: string[]` |
| store 用 JSON 持久化、version 1、坏文件兜底空库、原子写 | `api/src/modules/watchterm/store.ts` | add 要接 aliases；**老数据没有该字段必须兜底成 `[]`** |
| `POST /api/watch-terms` body 只认 `{text, category}` | `api/src/modules/watchterm/router.ts` | 要接可选 `aliases` |
| `matchBeacons` 纯函数、只取 `term.text`、大小写不敏感、保留原文 | `api/src/modules/beaconmatch/matcher.ts` | 改成 text + aliases 一起找 |
| 前端关键词表单只有"词 + 分类"、显示只渲染 `term.text` | `web/src/App.tsx` 第 255-300、493-496 行 | 加别名输入框 + 列表显示 |
| 9 个 web 测试文件、关键字区域有 `watch-term-list.test.tsx` | `web/tests/` | 补渲染断言 |

## 2. 核心契约（最重要，别自作主张改语义）

1. **`matchedTerms` 里放命中的原词 `term.text`，不放别名本身**。比如标题"时代版11月25日例行更新预告"命中了别名"时代版"，返回 `matchedTerms: ['率土之滨']` 而不是 `['时代版']`。理由：前端命中标记、AI 审核 prompt（`buildAuditPrompt(title, matchedTerms)`）、SSE 去重键都吃 `matchedTerms`，保持它等于"用户配的词"就不破坏任何下游
2. **一个词命中多个别名时，`matchedTerms` 里原词只出现一次**（用 `Set` 或直接判断后 push 一次）
3. **别名不参与"停用"判断**：`isActive: false` 的词，它和它的别名都不参与匹配（跟现在停用词行为一致）
4. **别名归一化**：trim、过滤空串、大小写不敏感匹配（中文无所谓，英文别名如 `Rust` 要能命中 `rust`）；**不要求**别名去去重 text 或与 text 去重——匹配时统一用 Set 去重结果即可
5. **`aliases` 是可选字段**：老 JSON（version 1、没这个字段）读进来必须补 `[]`，不能让现有 `watch-terms.json`（只有"率土之滨"一条）读崩或丢词

## 3. 硬性约束（踩过的坑）

1. **零新增依赖**：不装包，不引新库。别名就是字符串数组，正则/字符串匹配够用
2. **不改存储 version**：保持 `version: 1`，只加字段 + 读取时兜底 `[]`。不要升 version 2 搞迁移——老文件要能直接读
3. **store.add 签名向后兼容**：`add(text, category, aliases?)` —— 前两个参数不变，aliases 可选。既有调用（测试里）不传 aliases 必须照常工作
4. **router 的 aliases 校验**：body 里 `aliases` 可选；若提供必须是数组且元素都是字符串，否则 400；不提供按 `[]`。**text 为空/category 非法仍按原逻辑 400，重复词仍 409**
5. **既有 41 条 api 测试 + 10 条 web 测试必须继续全绿**——尤其 `beacon-match.test.ts` 里手工构造的 `term()` 没有 aliases 字段，匹配器必须把 `undefined` 当空数组处理（用 `(term.aliases ?? [])`），否则既有测试全崩
6. **测试全离线**：store 注入临时路径、匹配器喂假数据、契约测试注入假 store/source，不碰真实 `api/data/watch-terms.json`、不联网、不调 AI
7. **红阶段建空壳让红因是断言失败**，不是模块加载错；占位函数返回空值，不要 `throw new Error`（Step 13 教训）
8. **真调演示数据要收尾**：若临时加别名演示，验完把 `api/data/watch-terms.json` 恢复成只有"率土之滨"一条、`aliases: []` 的原状
9. **本步不做**：不做 AI 语义匹配、不做内置同义词词典、不做 source 自动命中、不做别名 CRUD 独立接口（改名/删别名走"删词重加"即可）、不做前端别名自动补全、不改 sweep / flare / audit 的既有逻辑
10. **真调才需要 Node 24 + 代理**：自动化测试全离线

## 4. 要改 / 新增的文件

| 文件 | 动作 | 阶段 | 内容 |
| --- | --- | --- | --- |
| `api/src/modules/watchterm/types.ts` | 修改 | 绿 | `WatchTerm` 加 `aliases: string[]` |
| `api/src/modules/watchterm/store.ts` | 修改 | 绿 | readAll 给每条补 `aliases: []`（兼容老数据）；`add(text, category, aliases?)` 归一化后写入；toggle/remove 不动 |
| `api/src/modules/watchterm/router.ts` | 修改 | 绿 | POST 接可选 aliases + 类型校验；GET 原样返回（store 已补字段） |
| `api/src/modules/beaconmatch/matcher.ts` | 修改 | 绿 | 匹配词 = `[term.text, ...(term.aliases ?? [])]`；命中别名时 matchedTerms 放 `term.text` 且只一次 |
| `web/src/App.tsx` | 修改 | 绿 | `WatchTerm` 接口加 aliases；新增 `newAliases` state + 输入框（逗号分隔）；POST body 带 aliases；关键词项显示别名 |
| `api/tests/watchterm-alias.test.ts` | 新增 | 红 | store 别名读写、老数据缺字段兜底、add 不传 aliases 兼容、归一化 |
| `api/tests/beacon-match-alias.test.ts` | 新增 | 红 | 别名命中返回原词、多别名只一次、停用词别名不参与、无 aliases 字段不崩 |
| `api/tests/watchterm-alias-contract.test.ts` | 新增 | 红 | POST 带 aliases 201 且 GET 返回、非法 aliases 400、重复词仍 409 |
| `web/tests/watch-term-alias.test.tsx` | 新增 | 红 | SSR 渲染：**只锁别名输入框存在**。⚠️ 勘误（2026-11-30）：初版要求"关键词项显示别名文本"，但 SSR 不跑 `useEffect`、词条列表恒为空，测不到；为测而给 App 加可注入 prop 是为测试改组件契约，代价大于收益。词条显示别名改为绿阶段**靠浏览器截图验收**（同 Step 8 教训：数据到达后才渲染的东西 SSR 测不到）。代码 AI 此判断正确，已勘误 |

## 5. 验收四要素

| 命令 | 期望 | 正确值来源 | 失败长什么样 |
| --- | --- | --- | --- |
| `cd api && npm test` | 红阶段 pass 41 基线不动 / fail 6~10；绿阶段全绿 | 既有 41 条基线 | 出现加载错 = 占位没建齐；既有 match 测试崩 = `undefined` 没兜底 |
| `cd api && npm run build` | 退出 0 | `tsc` | `WatchTerm` 加字段后手工构造对象漏 aliases → 类型错 |
| 起 api 3001 后 `cd web && npm test` | 红阶段新增渲染断言红；绿阶段 10+ 条全绿 | 既有 10 条基线 | 不起 api 会探针契约假红（Step 4 遗留） |
| `cd web && npm run build` | 退出 0 | vite | JSX 类型错 |
| 真调 curl | POST 带 aliases 后 GET 能看到；`/api/beacon-match` 里官方标题命中返回 `matchedTerms: ['率土之滨']` | 官方站实时数据 | 返回空 = 别名没进匹配器；返回 `['时代版']` = 语义写错 |
| 浏览器截图 | 关键词区显示别名、官方公告卡片带"命中：率土之滨"、水墨风格未破 | 现场页面 | 只有词没有别名显示 = 前端没渲染 |

## 6. 红阶段（先做，贴输出等放行）

先补占位让测试能 import（`WatchTerm.aliases` 可先不加，让类型检查在绿阶段解决），写 4 个测试文件。**不改既有 41 条测试的逻辑**（它们是回归锁），只在新增测试里覆盖别名。跑 `cd api && npm test`，期望 pass 41 基线不动、fail 6~10 全断言红。贴输出等方案 AI 放行。

## 7. 绿阶段（放行后做）

1. 按 §3 契约 + §4 文件清单填实现
2. 复跑 api 41+ 条、web 10+ 条、两边 build，全绿
3. 真调验证（推荐）：现场测代理端口 → nvm Node 24 + `NODE_USE_ENV_PROXY=1` + 代理起 api → curl POST 加别名 → `POST /api/beacon-match` 看官方标题命中
4. 演示别名验完**必须删掉**，把 `api/data/watch-terms.json` 恢复成"率土之滨"一条
5. 截图落盘 `specs/验收截图-Step14.jpg`（**不要 add**）
6. 只提交不推送。`git add` 只加 `api/src api/tests web/src web/tests`，不要 add `specs/`、`.env`、`data/*.json`

## 8. 交付回报（六项）

1. 红阶段失败数 + pass 基线
2. 绿阶段全量测试数 + 两个 build 退出码
3. 真调证据（POST/GET/match 的输出片段），或说明"未真调、原因"
4. 截图路径
5. `git status --short` + 提交 hash
6. 偏差清单

**本步做完就停**，不要开始别的扩展。等我验收后再定下一步。
