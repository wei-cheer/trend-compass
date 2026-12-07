# Step 22 说明：补齐 skill 的三个缺口

> 归入 Step 22。不是从零做 skill —— `skills/trend-compass/` 在 Step 12（`df5fac2`）已落地，
> 本步补的是 Step 14/19/21 之后才显形的三个缺口。

## 1. 结论

**通过。** 三个缺口全部补上，skill 的「离线也能出结果」对中文关键词第一次真正成立：

| 缺口 | 补法 | 验证 |
|---|---|---|
| fallback 只有 HackerNews | 新增 `scripts/stzb.mjs`（从 `sources/stzb.ts` 移植），降级改双源并发 | 真抓 10 条真实中文公告 |
| 无判定口径 | 新增 `references/analysis-guide.md`（5 节） | 与 Step 21 的 50 阈值对齐 |
| api 模式按 title 字面筛 | `matchesKeyword()` 改为 `matchedTerms` 双向子串 + title 兜底 | 别名命中项不再被误杀 |

测试从 11 条涨到 **38 条**；api 129/129、web 110/110 零回归。

## 2. 交付内容

| 文件 | 类型 | 内容 |
|---|---|---|
| `scripts/stzb.mjs` | 新增 131 行 | 8 个导出：gb2312 解码（带 icu 回退）、实体解码、URL 归一、id 提取、日期解析（**年份可注入**）、HTML 解析、采集 |
| `scripts/collect.mjs` | 改 +82−22 | `matchesKeyword()`、`sources` 字段（白名单过滤）、降级改 `Promise.allSettled` 双源、`collectFromApi` 换筛选口径 |
| `scripts/format.mjs` | 改 | `describeFallbackSources()` 四态文案；`formatReport` 的 fallback 分支接线 |
| `references/analysis-guide.md` | 新增 50 行 | 三字段独立性 / `isReal` 四类 / `importance` 四档带例子 / relevance 分档 / 不确定时怎么办 |
| `SKILL.md` | 改 5 处 | 结构示例加 `sources[]`、fallback 说明、双路径第 3 条、边界第 3 条、报告模板 |
| `tests/stzb.test.mjs` | 新增 9 条 | 解析 / id / 日期四优先级 / 脏日期 / URL / 实体 / gbk / 上限 / **每条 url 非空** |
| `tests/collect-sources.test.mjs` | 新增 6 条 | 双源顺序 / 单源存活 / 双挂 / limit 总上限 / api 不抓外站 / **stzbUrl 透传** |
| `tests/collect-api-keyword.test.mjs` | 新增 7 条 | 核心回归（别名命中）/ 别名兜底 / 空关键词 / 剔除 / 大小写 / **双向子串正反** |
| `tests/format-sources.test.mjs` | 新增 5 条 | 四态文案 / formatReport 接线 / **sources 缺失不许编造来源** |
| `tests/format.test.mjs` | 改 1 处 | fallback 用例的 fixture 补 `sources: ['hackernews']`（断言语义未动） |
| `tests/collect.test.mjs` | 改 1 行 | `EXPECTED_KEYS` 追加 `sources`（8→9 键） |

## 3. 验收证据

### 3.1 测试

```
skills/trend-compass  38/38 pass   （红阶段 36 → 我补 2 条后 38）
api                    129/129 pass
web                    110/110 pass （须先起 3001）
```

两端 build 未跑（本步没碰 api/web 源码，跑测试已足够）。

### 3.2 真跑 · fallback（停 3001）

```
mode: fallback | sources: ["stzb","hackernews"]
6 条全部 stzb，url 齐全：
  https://stbj.163.com/timeline/m2026120117063158592720701O4  时代版12月02日例行更新预告
  https://stbj.163.com/timeline/m2026120117062570472672701O4  青春版12月02日例行更新预告
  ...
```

报告首行：`数据来源：本地直连 stzb 公告 + HackerNews（未接后端，无 AI 审核）`

### 3.3 真跑 · api（起 3001）

```
mode: api | sources: [] | beacons: 5 | matches: 5 | audits: 0
```

`matchesKeyword` 生效，`sources` 恒空，未请求任何外站。

### 3.4 真实页面实测（不是 fixture）

直接抓 `https://stzb.163.com/notice/index.html`：

| 观测 | 值 |
|---|---|
| HTTP / 字节 | 200 / 33072 |
| 解码后字符数 | 31074（gb2312 → UTF-8 正常，无乱码） |
| `<li class="item">` | 10（= `STZB_MAX_ITEMS`） |
| 相关 href | 17（10 个 `stbj.163.com`、6 个 `stzb.163.com`、1 个 `/notice`） |
| 解析结果 | 10 条，标题全为真实公告 |

### 3.5 两个域名的核实（用户提出）

**`stbj.163.com` 不是拼错。** 网易公告页的 href 原文就是 `https://stbj.163.com/timeline/...`（`stzb` 是站点域名，`stbj` 是公告正文域名）。两个域名实测均返回 200：

```
200  https://stbj.163.com/timeline/m2026120117063158592720701O4
200  https://stzb.163.com/notice/index.html
```

`normalizeStzbUrl` 对绝对地址原样透传是正确行为，**不改**。

**「3 条缺 url」未能复现。** 我这边 fallback 6/6、api 5/5 全部带 url；`normalizeStzbUrl` 与 `normalizeHnStory` 在任何分支都返回字符串，没有返回 `undefined` 的路径。推测是把 `matches[]` 或 `audits[]` 当成了热点列表（这两个数组本来就没有 url）。**保险起见补了一条测试**：`parseStzbHtml` 返回的**每一条**都必须带非空绝对 url，不只是首条。

## 4. 过程问题

**红阶段退回一轮。** 首轮 29 条 / 10 红，红因干净、范围干净，但测试覆盖有两处洞：

1. `describeFallbackSources` 在契约里要求新增，测试清单却一条没写 —— **我的疏漏**。不补的话「函数写了但没接进 formatReport」也能全绿；
2. `matchesKeyword` 只有 1 条直接单测，且用的是全等场景，**区分不了「精确」「子串」「只判非空」三种实现**。

补测后 36 条 / 16 红，红点分布逐条可解释（无偷跑的绿），才放行。

**绿阶段有三处要修：**

| # | 问题 | 性质 |
|---|---|---|
| 1 | `formatReport` 里 `data.sources === undefined ? ['hackernews'] : data.sources` | **性质错误**。为了让旧测试继续绿，给「不知道」硬编了一个答案。已删，改为如实说「源均不可用」；旧测试的 fixture 补 `sources`，断言一个字没动 |
| 2 | `SKILL.md` 还有两处描述 fallback 只抓 HackerNews（第 22 行、双路径第 3 条）、报告模板同 | 失同步。已改 |
| 3 | 只断言 `beacons[0].url` | 覆盖不足。已补全量断言 |

第 1 条是我在验收时最该抓的：它让测试全绿，但语义是错的 —— 旧 `format.test` 断言「应点明数据来自 HackerNews」，而兜底让这条断言对一个来源未知的结果也成立。

## 5. 两个契约决策

### 5.1 `matchesKeyword` 为什么是双向子串，不是全等

原契约写 `t.toLowerCase() === kw`。复核时改成 `includes` 双向：

- CLI 用户搜「率土」，配置词是「率土之滨」，`matchedTerms` 只有原词 —— 全等匹配不上，title 里若只有别名也不含「率土」，**结果就是搜不到**；
- 同文件的 `filterByKeyword` 用的就是 `includes`，两套语义并存会让维护者困惑。

双向的含义：`'率土之滨'.includes('率土')` 成立（输入是前缀），`'率土之滨S2'.includes('率土之滨')` 也成立（输入更长）。

这个差异只能靠专门构造的用例抓：`title: 'STZB 赛季更新'` + `matchedTerms: ['率土之滨']` + `keyword: '率土'`。现有 7 条里第 6、7 条就是干这个的。

### 5.2 `sources` 的语义

- 判定标准是**该源 promise 有没有 reject**，不是「beacons 非空」。源可达但解析 0 条，仍记进 `sources`；
- 顺序固定 `['stzb','hackernews']`（优先级），合并时 stzb 在前；
- api 模式恒 `[]`（没有自抓源），且不请求任何外站；
- 白名单过滤（只认 `'stzb'` / `'hackernews'`），防脏值进报告。

## 6. 诚实边界

1. **Node 的 `fetch` 不读 `HTTP_PROXY`**（undici 行为）。国内直连 stzb 实测通；HackerNews 在无代理环境可能超时，那会正常降级为只剩 stzb —— 不是 bug，报告里 `sources` 会如实少一项。
2. **stzb 页面结构是硬编码正则**（`<li class="item">` + 第一个 `<a>` 的 `href`/`title`）。网易改版就会解析出 0 条，届时 `sources` 仍含 `'stzb'`（源可达）但结果为 0，需要人工看 stderr。没有做「结构变更告警」。
3. **没做离线去重**。两个源理论上可能出现同一条（实际域名与内容形态差异大，概率低）。
4. **`analysis-guide.md` 是给宿主 AI 的提示文档，不是代码**。它约束不了模型真的照做，只能提高一致性。
5. 真实模型下 relevance 的分布仍然没有数据（Step 21 起的同一处空白）。

## 7. 遗留

- `api/src/modules/beaconaudit/prompt.ts` 里的判定标准与 `analysis-guide.md` 是两份文本，**将来应该让 prompt 引用同一份口径**，避免改一处漏一处。本步有意没动 prompt（属于 api 侧，超出「只改 skill」的范围）。
- 离线路径仍缺 B站/搜狗/Twitter 等源（需要后端），边界里已如实写明。
- 没做 `npx skills add` 发布 —— 发布前应该先有真实使用记录。
