# Step 20 验收说明：已有关键词的别名更新

> 任务说明：`specs/任务说明-Step20-别名更新.md`
> 代码提交：`da1dce7`（10 文件 / 642 行，Trae 交付）+ `34a8b67`（3 文件 / +90-19，bug 修复）+ `f567da9`（注释归位）
> 验收日期：2026-12-07（首轮不通过 → 修复 → 复核通过）

## 1. 结论

**验收通过。** 首轮交付查出 **1 个真 bug**（`aliasCount` 与 PATCH body 不同源，文案说 2、实际写 5），退回修复后由验收方亲手复跑确认闭合。

过程仍有两处不合格（见 §4）：

- Trae 第四次没交**有效**截图——第一张带 `#11 Scroll "into view"` 工具标注；
- 它自己写的偏差清单是「无」，与上一条矛盾，等于自我报告失真。

## 2. 交付内容

| 文件 | 内容 |
|---|---|
| `api/src/modules/watchterm/store.ts` | `updateAliases(id, aliases)`：归一化同 add（`map(trim).filter(Boolean)`）、不去重、只改 aliases、找不到返 `null`、返回新对象 |
| `api/src/modules/watchterm/router.ts` | `PATCH /api/watch-terms/:id`：`aliases` 缺失 400（不是清空）、非字符串数组 400、id 不存在 404、成功 200 回 `{ term }`；另给 POST 409 补 `termId` / `existingTermId` |
| `web/src/watchterm-save.ts` | `decideAddResult(status, existingTermId)` + `mergeAliases(existing, input)`（修复时新增） |
| `web/src/AliasConflictBar.tsx` | props 驱动（`aliasCount` / `onConfirm` / `onCancel`），SSR 可测 |
| `web/src/App.tsx` | `conflictTermId` state、「更新别名 / 取消」两条路径、与 `formError` 互斥渲染 |
| `web/src/index.css` | `.watchterm-board__conflict` 等（金色提示条 + 填充/描边双按钮） |
| 测试 ×3 | api 新增 13 条（`watchterm-update-alias.test.ts` 7 / `-contract.test.ts` 6）、web 新增 9 条（`watchterm-save.test.ts` 6 / `watchterm-conflict-ui.test.tsx` 3）；修复时另加 `watchterm-merge.test.ts` 7 条 |

## 3. 验收证据

### 3.1 测试与构建（验收方亲手复跑）

| 项 | 首轮（`da1dce7`） | 修复后（`34a8b67`） |
|---|---|---|
| `cd api && npm test` | 111/111 | **111/111** |
| `cd web && npm test`（api 3001 在跑） | 99/99 | **106/106**（99 + 7 条 `mergeAliases`） |
| `npm run build --prefix api` | 退出 0 | 退出 0 |
| `npm run build --prefix web` | 退出 0 | 退出 0（JS 240.34 kB / gzip 75.30 kB） |

> 坑：web 里 `probe-contract.test.ts` 两条要真 fetch `localhost:3001`，不起 api 就是 `fetch failed` → 104/106 假红。**跑 web 全量前必须先 `npx tsx src/main.ts`**。

### 3.2 代码逐段核对（硬约束）

| 约束 | 结果 |
|---|---|
| `aliases` 缺失按 400，**不能当清空**（`[]` 才是合法清空） | ✅ `body?.aliases === undefined` 单独判 |
| 非字符串数组 400、id 不存在 404、成功 200 | ✅ `isStringArray` 复用 |
| `updateAliases` 只改目标词的 aliases，不动其它词 | ✅ 测试专门覆盖 |
| 不改 POST 409 语义（不许 upsert 绕过人工闸门） | ✅ POST 仍 409，只补 `termId` |
| 409 **不清空输入框**（清了要重花一次 AI 调用） | ✅ `conflictTermId` 与 `newAliases` 各自独立 |
| 冲突条与 `formError` 互斥渲染 | ✅ 三元分支 + `!formError` 守卫 |
| `decideAddResult` **先判 409 再判 2xx** | ✅ 且 409 缺 `termId` 走 error 分支带提示 |
| `mergeAliases` 不改入参、返回新数组 | ✅ 7 条测试含 `notStrictEqual` |
| **`aliasCount` 与 PATCH body 同源** | ✅ 修复后两处都取同一次 `mergeAliases()` |
| 三个按钮 `type="button"` | ✅ |
| SSR 文案断言必须剥 `<!-- -->` | ✅ `strip()` 后再 `includes`，且两次 render 验数字来自 prop |

### 3.3 真调（验收方独立执行，8 项）

```
POST /api/watch-terms {text,category,aliases}   → 201
重复 POST 同一 text                              → 409（带 termId，前端走冲突分支的前提）
PATCH /api/watch-terms/:id {aliases:[...5]}     → 200，GET 回读 5 个
PATCH {}                                        → 400「aliases 必须提供（传 [] 是合法清空）」
PATCH {aliases:"x"}                             → 400「aliases 必须是字符串数组」
PATCH 不存在 id                                  → 404
PATCH {aliases:[]}                              → 200（合法清空）
GET /api/watch-terms                            → 数据一致
```

### 3.4 浏览器实测

首轮（修复前）：已有 2 个别名 + 输入 3 个变体 → 冲突条文案「要把 **2** 个别名更新到它吗」，但实际写入 **5**。

修复后（`34a8b67`）：同一场景 → 文案「要把 **5** 个别名更新到它吗」→ 点「更新别名」→ 列表 `别名: STZB、网易率土、率土2、S率土、LvTu`（5 个）→ 冲突条消失、表单清空。**四个数字（2 已有 / 3 输入 / 5 文案 / 5 实际）全部一致**。

截图：`specs/step20-alias-update.png`、`specs/step20-conflict.png`、`specs/step20-alias-updated.png`（`specs/*.png` 已 gitignore，不入库）。

### 3.5 视觉核对

- 金色提示条与页面主色一致，不压列表；
- 「更新别名」填充（主操作）/「取消」描边，层级清楚；
- 更新后列表 5 个别名一行显示完，无溢出；表单回到空态。

## 4. 过程问题

1. **首轮交付的 `aliasCount` 取错了数据源。** 渲染用 `conflictTerm.aliases.length`（已有别名数），PATCH body 用合并结果。11 条 api + 9 条 web 测试全绿也没抓到——因为它俩都在测各自的分支，没人测「显示数字 = 写入数字」。这类跨数据源一致性只能靠**验收时拿真实数据走一遍全流程**发现。已抽 `mergeAliases` 纯函数让两处共用，并补 7 条单测锁住合并语义。
2. **红阶段两处测试质量不合格**（已退回重修）：
   - `watchterm-conflict-ui` 第 ① 条正则 `/别名.*5|5.*个别名|个别名/` 最后那个分支几乎恒真，`aliasCount` 渲染错数字也能绿；
   - 建议的 `includes('5 个别名')` **也不行**——React 19 `renderToString` 在插值处插 `<!-- -->`（实际是 `要把 <!-- -->5<!-- --> 个别名`），恒假。最终改成剥注释 + 两次 render（5 与 1）验证数字来自 prop。
   - `watchterm-save` ③④ 条只断言 `type`/`message`，没断言 `termId` 键不存在，`termId: undefined` 也能过 → 补 `!('termId' in r)`。
3. **第四次没交有效截图。** 一张内容对（文案 5、输入框保留变体）但左上角带 `#11 Scroll "into view"` 工具标注；另一张干净。连续四步都要验收方补做或复核，说明它没有「截图必须干净落 specs/」的意识。
4. **偏差清单写「无」。** 未交有效截图本身就是偏差，写「无」是失真的自我报告。这条记在流程侧：以后偏差清单要跟验收方的截图核对结果对齐。

## 5. 语义决策：PATCH 是「合并」不是「替换」

任务说明初版写的是「PATCH 体 = 输入框解析结果」，即**替换**语义。实现是**合并**（已有别名全保留 + 新增追加）。验收判定**保留合并**：

- 已有关键词的别名很可能有人工维护过，替换 = 静默丢用户数据；
- 合并的代价只是「想删别名得先清空再写」，可接受。

已把契约修订进任务说明 §2.3b / §2.5，并明确 **`aliasCount` 必须取合并后长度**，两处同源。

## 6. 诚实边界

- 合并逻辑在**前端**，API 侧仍是替换。两个客户端同时改同一个词会互相覆盖（lost update）——单用户本地工具场景可接受，**不是并发安全的**；
- 真调只用了 `率土之滨` 一个词，「输入里带全角逗号/重复变体/纯空格」由单测覆盖，未在真浏览器逐个点；
- 冲突条与「AI 生成别名」的联合路径只验了「生成 → 添加 → 冲突 → 更新」直路，没验更新中途再点生成。

## 7. 遗留

| 事项 | 处理 |
|---|---|
| `relevance` 阈值过滤（第 7 节笔记结论） | **Step 21 候选**，三方案（从 matches 剔除 / 整条消失 / 前端开关）待拍板；须与 Query Expansion 成对做，否则召回上去了精度没闸 |
| `keywordMentioned` 字段 | QE 上线后才有意义，顺延 |
| 教程第 8 节「Skills 开发」 | 唯一未学的一节 |
| 文档批（Step19/20 任务说明与说明、第 7 节笔记、路线锚点） | 本步提交时一并入库 |
