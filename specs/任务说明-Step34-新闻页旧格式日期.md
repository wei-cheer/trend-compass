# Step 34：新闻页旧格式链接日期修复（任务说明）

> 给 Trae 执行。**单批：红 → 实现 → 绿，一次回报。不提交、不推送。**
> 本步是 Step 24 §10 裁决 3 留下的伏笔回访，用户 2026-12-21 拍板修，方案选「一条正则多捕获组」。

## 0. 目标锚点

| # | 问题 | 现状证据（2026-12-21 实抓） | 修完的样子 |
| --- | --- | --- | --- |
| 1 | 旧格式链接日期落抓取时刻 | `stzb-news` 实抓 10 条，8 条 timeline 格式日期正常，2 条 `/news/20261125/…`、`/news/20261119/…` 的 `publishedAt` = 抓取时刻 `2026-12-21T06:23:44.434Z`，真实应为 `2026-11-25` / `2026-11-19` | 这 2 条日期取 URL 里的 `YYYYMMDD`，与 timeline 格式一样准 |
| 2 | 错误日期误导下游 | Step 15 新鲜度过滤按 `publishedAt` 算 7 天，一个月前的旧闻被当"今天新热点"送 AI 审核 | 日期正确，旧闻不再混进新鲜流 |

**非目标**：不改 id 提取逻辑（旧格式 id 退化成超长兜底串但稳定，Step 24 §10 裁决 3 已认可"id 仍稳定"）；不改 `stzb.ts` 手写源（它有自己独立的三分支日期解析，不走配置路径）；不改新鲜度过滤 / 审核 / 前端；不引入依赖；不动 `specs/design/**`。

## 1. 现状基线（现场实跑，不是推算）

- `api npm test`：**200/200**（2026-12-21 实跑）
- `web npm test`：**148/148**（2026-12-21 实跑）
- `api npx tsc --noEmit`：exit 0
- 新闻页实抓证据（用 `createGenericSource(DEFAULT stzb-news)` 真调，非手写近似）：
  - 2 条异常 URL：`https://stzb.163.com/news/20261125/20395_1320778.html`、`https://stzb.163.com/news/20261119/20395_1320115.html`
  - 两条 `publishedAt` 均为抓取时刻，标题分别是「率土之滨×上海天文馆联动开启！张衡揽星入率土！」「《率土之滨》时代版不删档上线！八大看点速览」
- **裁决原文勘误**：Step 24 §10 裁决 3 写旧格式是 `/news/YYYY/MM/DD/…`，实抓证实是 `/news/YYYYMMDD/…`（8 位无斜杠）。本 spec 以实抓为准，spec §10 的措辞由验收方回填勘误。

## 2. 修法细则

### 2.1 `api/src/modules/beacon/generic-source.ts`（核心，改 1 个函数）

`resolvePublishedAt` 现在只取正则的**第一个**捕获组：

```ts
let capture: string | undefined
try {
  capture = new RegExp(config.datePattern).exec(haystack)?.[1]
} catch {
  return fetchedAt
}
return toDateFromCapture(capture) ?? fetchedAt
```

改为遍历**所有**捕获组，逐个喂给 `toDateFromCapture`，取第一个能转成日期的：

```ts
try {
  const match = new RegExp(config.datePattern).exec(haystack)
  if (!match) return fetchedAt
  // 多捕获组：逐个试，第一个能转成 YYYY-MM-DD 的即为日期；全失败才回抓取时刻
  for (let i = 1; i < match.length; i += 1) {
    const date = toDateFromCapture(match[i])
    if (date) return date
  }
  return fetchedAt
} catch {
  // 配置里的正则是坏的就当没配，不抛
  return fetchedAt
}
```

**关键约束**：
- **不动 `toDateFromCapture`**：它只认 `YYYYMMDD` / `YYYY-MM-DD`，天然过滤非日期捕获（如 `m20261124...` 整串、`undefined`），不用改。
- **不动 `toDatePrecisionIso`**、不动 `extractStableId`、不动 `parseHtmlList` 其余部分。
- 空捕获组（`undefined`）交给 `toDateFromCapture` 返回 `null`，循环自然跳过，不要额外写 `if (!match[i]) continue`。
- 依赖 `RegExp.exec` 的捕获组顺序语义：正则里括号从左到右编号，`m(\d{8})|news/(\d{8})` 对 timeline URL 命中第 1 组、对 news 老格式命中第 2 组，循环都能覆盖。

### 2.2 `api/src/modules/beacon/source-config.ts`（改 1 个字段）

`DEFAULT_SOURCE_CONFIGS` 里 **`stzb-news`** 的 `datePattern`：

```ts
datePattern: 'm(\\d{8})|news/(\\d{8})',
```

- **只改 `stzb-news`**，`stzb-notice` 的 `m(\\d{8})` 保持不动——公告页当前 10 条全是 timeline 格式，没有老格式链接，不扩范围。
- `api/data/sources.json`（本地运行时配置，不进 git）的 `stzb-news.datePattern` **同步改成同一值**，否则实机读的还是旧正则、修复不生效。改完保持文件其余字段逐字不变。
- 不改 `validateSourceConfig`：它对 `datePattern` 无格式约束（Step 24 裁决 4 只管 `name`/`enabled`/`maxItems`/`timeoutMs`/枚举），新正则天然通过。

### 2.3 `api/tests/generic-source.test.ts`（新增 2 条）

复用文件顶部已有的 `htmlConfig` / `noticeItem` / `makeFetch` / `decodeUtf8` 等辅助，追加在文件末尾：

**测试 1（抓 bug，红阶段必红）**：老格式 URL 用多捕获组正则应解析出日期

```ts
test('createGenericSource(html-list)：datePattern 多捕获组，老格式 /news/YYYYMMDD/ 也能取到日期', async () => {
  const html = `<ul class="list">${noticeItem('/news/20261125/20395_1320778.html', '天文馆联动', '11-25 天文馆联动')}</ul>`
  const source = createGenericSource(
    htmlConfig({ datePattern: 'm(\\d{8})|news/(\\d{8})' }),
    { fetchFn: makeFetch({ html }), decodeFn: decodeUtf8 }
  )
  const beacons = await source.collect()
  assert.equal(beacons.length, 1, `应解析出 1 条，实际 ${beacons.length}`)
  assert.equal(
    beacons[0].publishedAt,
    '2026-11-25T00:00:00.000Z',
    `老格式应命中第二个捕获组取日期，实际 ${beacons[0].publishedAt}`
  )
})
```

**测试 2（守回归，红阶段即绿）**：timeline 格式仍走第一个捕获组，不被多捕获组改动带偏

```ts
test('createGenericSource(html-list)：datePattern 多捕获组不影响 timeline 原有格式', async () => {
  const html = `<ul class="list">${noticeItem('/timeline/m2026112415585801668898601NR', '更新预告', '11-24 更新预告')}</ul>`
  const source = createGenericSource(
    htmlConfig({ datePattern: 'm(\\d{8})|news/(\\d{8})' }),
    { fetchFn: makeFetch({ html }), decodeFn: decodeUtf8 }
  )
  const beacons = await source.collect()
  assert.equal(beacons.length, 1, `应解析出 1 条，实际 ${beacons.length}`)
  assert.equal(
    beacons[0].publishedAt,
    '2026-11-24T00:00:00.000Z',
    `timeline 应仍命中第一个捕获组，实际 ${beacons[0].publishedAt}`
  )
})
```

- 测试 1 红阶段必红：旧实现只取 `[1]`，对 `/news/20261125/…` 的 `[1]` 是 `undefined`（第 1 组 `m(\d{8})` 没匹配），落抓取时刻，断言失败。
- 测试 2 红阶段即绿：旧实现 `[1]` 对 timeline 命中 `20261124`，本来就是对的。这是**补覆盖型测试**，与 Step 33 第 20 条同款例外，不许为凑红去改实现。
- 两条测试的 `noticeItem` 第 3 参（text）随意填，因为 `dateSource` 是 `url`，不使用 text。
- 断言只锁行为（publishedAt 值），不锁正则内部实现。

## 3. 测试与红绿口径（基线实跑：api 200 / web 148）

- 新增 2 条 api 测试：第 1 条抓 bug（红阶段必红），第 2 条补覆盖（红阶段即绿）。
- **红阶段**：api **201 绿 / 1 红 / 202 总**，web **148/148**（本步 web 不改测试）。1 条红首行必须是 `ERR_ASSERTION`；第 2 条必须是绿的。
  - ⚠️ **验收方勘误（2026-12-21）**：本 spec 初版误写为「200 绿 / 1 红 / 201 总」，是验收方算术笔误——基线 200 + 新增 2 条测试 = 202。Trae 红阶段实跑 202 并发现此笔误，按"数字不符停手"的硬闸门本应停手回报，但它自行判定笔误后做完了实现与绿阶段。验收方裁决：数字真实、无造假、责任在 spec 笔误，本次**放行**，但记流程教训——数字不符即停手，不许自行判定笔误后继续。
- **绿阶段**：api **202/202**、web **148/148**、`npm run build` exit 0、CSS 变量闸门 0/0、两端 `npx tsc --noEmit` 与 web `npx tsc --noEmit --noUnusedLocals` 均 exit 0。

## 4. 允许改动的文件（白名单，多一个停手回报）

| 动作 | 文件 |
| --- | --- |
| 修改 | `api/src/modules/beacon/generic-source.ts`（仅 §2.1 的 `resolvePublishedAt` 一个函数） |
| 修改 | `api/src/modules/beacon/source-config.ts`（仅 §2.2 的 `stzb-news.datePattern` 一行） |
| 修改 | `api/data/sources.json`（仅 `stzb-news.datePattern` 一行，本地运行时配置，不进 git） |
| 修改 | `api/tests/generic-source.test.ts`（仅追加 §2.3 的 2 条） |

**严格不动**：`stzb-notice` 配置、`sources/stzb.ts`、`validation.ts`、`toDateFromCapture`、`toDatePrecisionIso`、`extractStableId`、`parseHtmlList`、任何 web 文件、任何其它 api 模块、`specs/*.md`（验收方写）、`skills/**`。不新增文件、不新增依赖。

## 5. 硬边界

1. 只遍历捕获组、取第一个能转成日期的；`toDateFromCapture` 一字不改。
2. 只改 `stzb-news` 的 datePattern，`stzb-notice` 不动。
3. `api/data/sources.json` 必须同步改，否则实机不生效；但该文件本就不进 git，不要 `git add`。
4. 第 2 条测试红阶段即绿——不许为凑红改实现。
5. 所有断言只锁行为，不锁正则内部实现、不锁属性顺序。
6. 不改 id 提取：旧格式 id 退化成超长兜底串是 Step 24 已认可的已知限制。

## 6. 验收步骤

**Trae**：

1. **红阶段**：先追加 §2.3 的 2 条测试（**不要**先改实现），跑 `api npm test`，贴计数原文与红首行；核对 201 绿 / 1 红 / 202 总（以 §3 勘误为准）、1 条红首行是 `ERR_ASSERTION`、第 2 条绿。数字不符 → 停手贴原文，**哪怕怀疑是规格笔误也不许自行继续**，不改断言、不实现。
2. **实现**：按 §2.1 → §2.2 落地（含 `sources.json` 同步改）。
3. **绿阶段**：跑完贴原文：
   - `cd api && npm test` → 202/202
   - `cd api && npx tsc --noEmit` → exit 0
   - `cd web && npm test`（先起 api 3001）→ 148/148
   - `cd web && npm run build` → exit 0
   - `cd web && node src/styles/check-css-vars.mjs` → 0/0
   - `cd web && npx tsc --noEmit --noUnusedLocals` → exit 0
   - 实抓核对：用 `createGenericSource(DEFAULT stzb-news)` 真调新闻页，贴 10 条的 `publishedAt`，确认 2 条老格式链接日期为 `2026-11-25` / `2026-11-19` 而非抓取时刻
   - `git diff --stat` 与 `git status --short`（对照 §4 白名单；`sources.json` 不进 git 不要 add）
4. 回报：红阶段原文与计数、绿阶段全部命令原文、三处实现 diff、白名单逐项核对、实抓 10 条 publishedAt、偏离说明。不提交、不推送。

**验收方（我）**：

1. 复跑六道闸门，核对数字。
2. 逐条对 diff，确认白名单外零改动。
3. 独立真抓新闻页，核对 2 条老格式链接日期修正、8 条 timeline 不受影响。
4. 通过后补 §7 验收记录，回填 Step 24 §10 裁决 3 的措辞勘误，路线补 34 行；提交推送等用户发话。

## 7. 验收记录（Step 34）

**验收时间**：2026-12-21　**验收方**：方案 AI（乐乐）　**结论**：✅ 通过。六道闸门全部由验收方独立复跑，数字与 Trae 回报一致（202/202，非 spec 初版的 201）；独立真抓确认 2 条老格式链接日期修正、8 条 timeline 不受影响。

### 7.1 流程裁决：Trae 越过停手线（放行，记教训）

Trae 红阶段实跑 **202 总**，与 spec 初版写的「201 总」不符。复核：基线 200 + 新增 2 条测试 = 202，**202 是对的，spec 的 201 是验收方算术笔误**。但按 spec §6「数字不符 → 停手贴原文，不改断言、不实现」，Trae 本应停手回报；它自行判定为笔误后做完了实现与绿阶段，越过停手线。

**裁决：本次放行**。理由：① 责任在 spec 笔误，不在 Trae；② 数字真实、无造假（它贴的红首行 `实际 2026-12-21T06:30:31.411Z` 与验收方独立真抓的抓取时刻一致）；③ 红绿实质完全符合预期（1 条 `ERR_ASSERTION` 红、第 2 条补覆盖型绿、六闸门全过、实抓对上）。**记流程教训**：数字不符即停手是硬闸门，不许因"怀疑规格写错"自行放行——否则该闸门形同虚设。spec §3/§6 数字已勘误为 202，§6 停手规则补「哪怕怀疑是规格笔误也不许自行继续」。

### 7.2 六道闸门（验收方复跑原文）

| # | 命令 | 结果 | EXIT |
| --- | --- | --- | --- |
| 1 | `cd api && npm test` | `# tests 202 / # pass 202 / # fail 0`（5854ms） | 0 |
| 2 | `cd api && npx tsc --noEmit` | 无输出 | 0 |
| 3 | `cd web && npm test`（先起 api 3001，HTTP=200） | `# tests 148 / # pass 148 / # fail 0`（3798ms） | 0 |
| 4 | `cd web && npm run build` | `✓ 43 modules transformed` / `built in 1.15s` | 0 |
| 5 | `cd web && node src/styles/check-css-vars.mjs` | 引用未定义 0 / 定义未引用 0 | 0 |
| 6 | `cd web && npx tsc --noEmit --noUnusedLocals` | 无输出 | 0 |

### 7.3 白名单与 diff 核对

`git status --short` + `git diff --stat` 实测：改动为 §4 白名单 3 个代码文件（42 增 / 5 删）+ 不进 git 的 `api/data/sources.json` + 本 spec。逐行核对：

- `generic-source.ts`：diff 只有一个 hunk，在 `resolvePublishedAt` 内——删 `capture` 变量，改遍历 `match[i]`（i 从 1 到 `match.length-1`）逐个喂 `toDateFromCapture`、首个命中即 return、全失败回 `fetchedAt`；`toDateFromCapture` / `toDatePrecisionIso` / `extractStableId` / `parseHtmlList` 零改动。
- `source-config.ts`：仅 `stzb-news.datePattern` 一行改为 `m(\d{8})|news/(\d{8})`；`stzb-notice`（第 43 行）原样 `m(\d{8})`。
- `sources.json`：第 31 行同步改为同一正则，`git check-ignore` 确认被 `api/data/*.json` 忽略、未 add。
- `generic-source.test.ts`：追加 2 条，与 §2.3 逐字一致。

⚠️ `.gitignore` 是验收方上一轮（水墨山水设计稿）改的，非本步产物，不计入本步白名单核对。

### 7.4 独立真抓（验收方亲跑，非复用 Trae 结果）

用 `createGenericSource(DEFAULT stzb-news)` 真调 `https://stzb.163.com/news/index.html`，并同时打印 `loadSourceConfigs()` 读到的 datePattern 确认两处配置一致：

- `DEFAULT datePattern = m(\d{8})|news/(\d{8})`、`FILE datePattern = m(\d{8})|news/(\d{8})` ✅ 一致
- `count = 10`；第 8 条 `news/20261125/…` → `2026-11-25`、第 10 条 `news/20261119/…` → `2026-11-19`，均为真实日期非抓取时刻 ✅
- 其余 8 条 timeline 日期（12-17 / 12-15×2 / 12-14×3 / 12-04 / 11-24）逐条照旧，无一条退化 ✅

### 7.5 Trae 三点补充的裁决

1. **多捕获组的代价**（后来者在 `datePattern` 加别的 8 位数字捕获会抢在真日期前、断言只锁行为难发现）：属实，记为已知限制。当前仅 `stzb-news` 用双捕获组，风险小；将来加规则时须检查捕获组顺序。
2. **老格式 id 超长兜底串**：Step 24 §10 裁决 3 已认可"id 仍稳定"，本步非目标未动，维持已知限制。
3. **Step 24 裁决 2 不成立**（"停在 12-09"实抓最新 12-17）：属实，已在 Step 24 spec §10 裁决 2 回填"可销"补记。

### 7.6 交付状态

未提交、未推送（等用户发话）。验收用 api 3001 服务已停。`.gitignore` 改动（水墨山水 ignore）仍未提交，属上一轮产物，提交时需与 Step 34 一并或分开由用户决定。
