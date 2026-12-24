# Step 19 验收说明：Query Expansion（AI 生成关键词变体）

> 任务说明：`specs/任务说明-Step19-QueryExpansion.md`
> 代码提交：`61564e6`（14 文件 / 815 行，Trae 交付）
> 验收日期：2026-12-07

## 1. 结论

**验收通过。** 代码、测试、真调、浏览器实测全部由验收方亲手复跑确认；Trae 报的数字属实。

但交付过程有两处不合格，且暴露一个**真实产品缺口**（见 §4、§5）：

- Trae 未交截图（连续第三步），浏览器实测由验收方补做；
- Trae 交付时没贴出验收方点名要看的断言源码，只报最终数字；
- 功能对**已存在的关键词不可用**——这是设计层的洞，不是代码 bug。

## 2. 交付内容

| 文件 | 内容 |
|---|---|
| `api/src/modules/keyexpand/types.ts` | `ExpandResult { variants, degraded }` |
| `api/src/modules/keyexpand/prompt.ts` | `buildExpandPrompt` / `parseExpandResponse(content, text)` / `resolveExpandModel` |
| `api/src/modules/keyexpand/client.ts` | `createExpandClient`（temp 0.6、30s 超时、env 函数内读） |
| `api/src/modules/keyexpand/store.ts` | `activeExpandClient` + setter（与既有模块同款注入） |
| `api/src/modules/keyexpand/router.ts` | `POST /api/key-expand`，入参校验 + 不 5xx 降级 |
| `api/src/main.ts` | 挂载 `/api/key-expand` |
| `web/src/key-expand.ts` | `mergeVariants(existing, variants)` 纯函数 |
| `web/src/App.tsx` | `expanding` / `expandError` state、`handleExpand`、按钮接线 |
| `web/src/index.css` | `.watchterm-form__expand` 描边按钮 + hover + disabled |
| 测试 ×5 | api 27 条（prompt 15 / client 7 / contract 5）、web 9 条（merge 6 / ui 3） |

## 3. 验收证据

### 3.1 测试与构建（验收方亲手复跑）

| 项 | 结果 |
|---|---|
| `cd api && npm test` | **98/98**（71 基线 + 27 新增） |
| `cd web && npm test`（api 3001 在跑） | **90/90**（81 基线 + 9 新增） |
| `npm run build --prefix api` | 退出 0 |
| `npm run build --prefix web` | 退出 0，JS 238.53 kB / gzip 74.79 kB |

### 3.2 代码逐段核对（8 条硬约束）

| 约束 | 结果 |
|---|---|
| `parseExpandResponse` 带 `text` 参数、排除原词大小写不敏感 | ✅ `item.toLowerCase() === textLower` |
| `null`（解析失败→降级）与 `[]`（无可用变体→不降级）分离 | ✅ client 里 `=== null` 单独判 |
| 变体 trim 空 / 长度 > 30 / 非 string 丢弃，最多 8 条 | ✅ 且 `break` 在 push 之后，不会少一条 |
| `temperature: 0.6`（不跟审核的 0.2 混） | ✅ |
| env 在函数内读（`readConfigFromEnv`） | ✅ 注释写清了 dotenv 时序坑 |
| `mergeVariants` 不改入参、`variants` 空时原样返回 existing | ✅ |
| `expandError` 独立于 `formError` | ✅ 独立 state + 独立渲染行 |
| 按钮 `type="button"`、`data.variants ?? []` 兜底 | ✅ |

新增测试里两条关键断言符合验收方红阶段要求：

- `key-expand-ui.test.tsx` **3 条真断言**（按钮存在 / `type="button"` / DOM 位置 `aliases < expand < submit`），不是上一版那个零断言空壳；
- `排除原词大小写不敏感（拉丁字母真测）`：`parseExpandResponse('["stzb","Stzb","STZB","网易率土"]', 'STZB')` → `['网易率土']`，真正测到了大小写。

### 3.3 真调（验收方独立执行）

```
POST /api/key-expand {"text":"率土之滨"}
→ {"variants":["率土","STZB","网易率土","率土之滨手游","率土新赛季"],
   "model":"Qwen/Qwen2.5-7B-Instruct","degraded":false}
```

与 Trae 报的一致，说明模型确实按 prompt 产出了 5 个可用变体（不含原词）。

### 3.4 浏览器实测（CDP 直连 headless Chrome，两轮共 17 项）

第一轮 11 项：按钮存在 / `type="button"` / 文案「AI 生成别名」/ DOM 位置 / 填词 / 点击后 disabled / 变体 962ms 填入 / 中文逗号分隔 / 无错误提示 / 可人工追加 / 截图落盘。

第二轮 6 项（换新关键词走全流程）：

| 断言 | 实测 |
|---|---|
| 已存在关键词 + 添加 | 提示「该关键词已存在」 |
| 新关键词生成变体 | `率土S3，率土赛季3，S3赛季，率土之滨3，S3`（1.8s） |
| 点添加后列表显示别名 | `别名：率土S3、率土赛季3、S3赛季、率土之滨3、S3、我加的别名` |
| 提交后输入框清空 | ✅ |
| 无表单错误 | ✅ |
| 截图落盘 | `specs/step19-expand-list.png` |

截图两张：`specs/step19-expand.png`（生成后表单）、`specs/step19-expand-list.png`（入库后列表），按约定 `specs/*.png` 不入库。

### 3.5 视觉核对（放大截图逐项看）

- 描边按钮，颜色与「停用」「删除」一致，与主操作「添加」（金色填充）形成层级；
- hover 变 gold、disabled 降透明度均生效；
- 表单因多一个控件改为两行：`[关键词] [别名] [AI 生成别名]` / `[分类] [添加]`，无重叠、无溢出。

## 4. 过程问题

1. **Trae 第三次未交截图。** Step 17 / 18 / 19 都停在浏览器临时目录。已连续三步由验收方补做，说明这不是偶发，是它没有"截图必须落 specs/"的意识。
2. **点名要看的断言源码没贴。** 只报 98/90 最终数字，中间那次「78/20 → 82/8」的重跑输出跳过。红阶段那个零断言空壳正是这种"只看数字"的习惯漏出来的。
3. **它写「偏差清单：无」。** 按任务说明，未交截图与未贴断言源码都属于偏差，不填等于自我报告失真。
4. **我自己也差点误判一次。** 第一轮浏览器实测最后一步失败（列表没出现别名），原因是 `率土之滨` 已存在、POST 返回 409——是我的测试选了已有关键词，不是代码错。这类"断言与环境假设不符"的假失败，跟 Step 17 的 `source=hackernews` 是同一类。

## 5. 真实产品缺口：别名只能"创建时"设置

现有接口只有 `POST /api/watch-terms`（新建）和 `PATCH`（切换启用），**没有更新已有关键词别名的路径**。

后果很直接：`率土之滨` 这种已经在清单里的词，用户点「AI 生成别名」→ 5 个变体填进输入框 → 点「添加」→ 提示「该关键词已存在」→ 变体白生成，一个也存不进去。

也就是说本步的功能**只对"还没建过的关键词"有效**，而这恰恰是最少见的场景（老用户的关键词早就在清单里了）。这是设计层没想周全，不是实现 bug——任务说明 §2 只定义了"填输入框 + 人点添加"，没定义"已存在时怎么办"。

## 6. 诚实边界

- 真调只验了 `率土之滨` 一个词，模型对生僻词/英文词的变体质量未验；
- `degraded` 的四个分支（无 key / 非 2xx / 非法 JSON / fetch 抛错）只有离线测试，没在真环境逐个制造；
- 变体是否真的"扩大召回"，要等下一次真巡检跑出命中结果才知道——本步只保证"变体能进 aliases"。

## 7. 遗留

| 事项 | 处理 |
|---|---|
| 已有关键词无法更新别名（§5） | **建议下一步补**：`PATCH /api/watch-terms/:id` 支持 `{ aliases }`，前端 409 时改为"更新已有关键词"路径 |
| `relevance` 阈值过滤（第 7 节笔记结论） | 原计划 Step 20，可与上条合并成一步 |
| 学习笔记第 7 节、Step19 任务说明/说明文档 | 已落盘，待提交推送 |
