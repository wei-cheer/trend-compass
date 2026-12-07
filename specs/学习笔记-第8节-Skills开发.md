# 学习笔记 · 第 8 节：Skills 开发

> 教程：codefather（编程导航）「NodeJS 全栈 | AI 热点监控平台项目教程」第 8 节
> section id：`2029110271192088578`｜第八期视频约 1 小时 6 分钟
> 读完日期：2026-12-07（教程最后一节，此后只剩「简历写法」）

## 0. 一句话目标

把已经做好的 Web 工具，**再封装成一份任何 AI 编程工具都能直接用的技能包**——不启动服务、不配数据库、不给 API Key，复制一个文件夹就能用。

## 1. 知识地图（这节到底教了什么）

| # | 知识点 | 为什么重要 |
|---|---|---|
| ① | Agent Skills 的本质 = **结构化的指令和资源**（AI 的"操作手册"） | 理解"技能不是代码，是给 AI 看的说明书 + 给它用的脚本" |
| ② | 三件套：`SKILL.md`（必需）+ `scripts/`（可选）+ `references/`（可选） | 整个目录结构就这一句话，剩下都是细节 |
| ③ | Skills vs MCP 的四维区别 | 别把"教 AI 做事"和"给 AI 工具"搞混 |
| ④ | **"Skills 创建 Skills"**：用 `skill-creator` 让 AI 自己按规范生成技能包 | 这节最反直觉也最有用的方法：不用手写，写好提示词让 AI 干 |
| ⑤ | 提示词模板（@需求文档 + @方案文档 + **必须完整分析已有代码** + 找人工确认） | 和我们的红绿闸门是同一个要求，第二次出现 |
| ⑥ | **方案迭代**：从"依赖 server"改成"完全自包含" | 本节最有价值的一条，见第 2 节 ⑥ |
| ⑦ | **"Claude 即 AI 引擎"**：不调外部模型，用宿主 AI 自己做分析 | 零 key 零成本，代价是不可测、不可控 |
| ⑧ | `SKILL.md` 的 frontmatter：`name` + 超长 `description`（塞满触发词） | `description` 是 AI 判断"要不要用这个技能"的唯一依据 |
| ⑨ | 安装位置：`.copilot/skills/`、`.cursor/skills/`、`.claude/skills/` | 项目级；复制文件夹即安装 |
| ⑩ | 多工具测试 + 差异归因（模型 / 网络 / OS / Python 环境） | 同一份技能，三个工具效果不同是正常的 |
| ⑪ | 发布：GitHub 公开仓库 + `npx skills add <url> --skill <name>` | 别人的安装成本是一行命令 |

## 2. 逐条讲透（原文要点 + 知识点对齐）

### ① 什么是 Agent Skills

原文定义（转述一篇引文）：**给 AI 准备的技能包，让 AI 快速学会使用某种专业技能，而不用每次重复输入提示词、编写脚本。**

关键词是"不用每次重复"。这句话点出了 Skills 要解决的问题：
- 提示词方案：每次开新会话，你都得把那一大段"你要这样搜、这样判、这样输出"重新贴一遍；
- 脚本方案：脚本能跑，但 AI 不知道什么时候该跑、参数怎么给、输出怎么解读；
- Skills 方案：说明书写一次，脚本写一次，AI 每次启动自动扫到，匹配到触发条件就自己用。

### ② 本质：AI 的"操作手册"

原文：**Agent Skills 的本质是一组结构化的指令和资源，用于教会 AI 完成特定任务。**

三件套各自的分工（原文逐条）：

| 组成 | 必需？ | 作用（原文说法） | 我的理解 |
|---|---|---|---|
| `SKILL.md` | ✅ 必需 | 技能说明书，告诉 AI **这个技能是做什么的、什么时候触发、怎么使用** | 相当于函数签名 + 文档注释 |
| `scripts/` | 可选 | 可执行的脚本文件，AI 可以直接运行 | 相当于函数体里真正干活的部分 |
| `references/` | 可选 | 参考资料，给 AI 提供专业知识和分析框架 | 相当于喂给 AI 的领域知识，**不进代码进上下文** |

这三样的分工值得反复念：**`SKILL.md` 管"何时用、怎么用"，`scripts` 管"动手"，`references` 管"按什么标准判断"。**

### ③ Skills vs MCP（原文对比表）

| 特性 | Agent Skills | MCP |
|---|---|---|
| 运行方式 | 文件 + 脚本，**无需额外进程** | 需要启动服务器进程 |
| 分发方式 | **复制文件夹即可** | 需要安装和配置 |
| 适用场景 | 教 AI 特定技能（知识 + 流程） | 给 AI 提供工具（API 调用） |
| 开发门槛 | 低（写 Markdown + 简单脚本） | 中（需要实现协议接口） |

原文还有一句关键的：**"其实二者是可以协作的。"** 不是二选一。

我的补注：这张表里真正区分二者的是**第一行**——"需不需要跑一个进程"。MCP 不管多轻，它是个服务；Skills 是个文件夹。这个差别直接决定了第四行的分发成本和第二行的使用门槛。

### ④ 结构：本质就是一个文件夹

原文给的实例（`pptx` 技能）：

```
skills/pptx/
├── SKILL.md          # 技能说明书（必需）
├── ooxml/            # OOXML 相关资源
├── scripts/          # 处理脚本
├── html2pptx.md      # HTML 转 PPT 说明
├── ooxml.md          # OOXML 格式说明
└── LICENSE.txt       # 许可证
```

原文的结论句：**"所以我们要开发 Agent Skills，本质上就是创建一个目录，定义教 AI 做事的文档 SKILL.md，以及提供给 AI 一些脚本和资源，以完成任务。"**

注意 `pptx` 这个例子里除了三件套还有 `ooxml.md`、`LICENSE.txt`——**结构是灵活的，按需要加**。原文配图那句"根据需要添加～"就是这个意思。别把它当成严格规范去背死。

### ⑤ `SKILL.md` 的关键要素（原文骨架）

```
# 技能名称

## 触发条件
当用户提到以下关键词时触发此技能：
- "热点监控"、"AI 热点"、"搜索热点" ...

## 技能描述
简单描述这个技能的作用和能力

## 使用步骤
1. 第一步做什么
2. 第二步做什么
...

## 可用资源
- scripts/search_web.py: 网页搜索脚本
- scripts/search_china.py: 国内信息源搜索脚本
- references/analysis-guide.md: 分析框架
```

原文紧接着一句关键的机制说明：**"AI 编程工具在启动时会扫描已安装的 Skills，将 SKILL.md 的内容加载到记忆中。当用户的输入匹配触发条件时，AI 就会自动激活对应的技能。"**

**这句话解释了为什么 `description` 那么长**（见第 ⑦ 条的实测 frontmatter）——因为它不是给人看的简介，是给 AI 做匹配的**检索索引**。写短了、写抽象了，AI 就匹配不到。

### ⑥ 方案迭代：本节最有价值的一条

这是整节里唯一"翻车再修"的地方，也是最值得抄回去的东西。

**第一版方案（AI 自己提的）**：脚本直接调我们自己开发好的 server 后端 API。

**原文给的缺点**：*"用户想使用 Skills，还必须先自己启动 server 服务器，感觉有点麻烦。"*

**原文列出的四个关键问题**（这段是全节的骨架，建议原样记）：

1. **独立性**：Skills 是否需要依赖我们开发的后端服务？
2. **易用性**：用户安装后是否开箱即用？
3. **兼容性**：是否能在多种 AI 编程工具中使用？
4. **安全性**：是否需要用户提供 API Key？

**理想状态的定义**（原文原话）：*"理想的 Skills 应该是**完全自包含**的——安装后不需要额外启动服务、不需要配置数据库、不需要必须的 API Key。"*

**作者的介入方式**（注意他怎么说话）：在 `AskUserQuestion` 里没选"方案 OK"，而是选了"基本 OK，但我有调整意见"，然后写：

> 如果是这样，其他用户想使用这个技能是不是必须要在本地启动 server 服务呢？是不是就不太符合 Skills 的概念了？

**两句话，一个反问，直接把方案拨回来了。** 这个介入方式值得学：
- 不否定 AI 的能力（"基本 OK"），只质疑其中一条前提（"是不是必须启动 server"）；
- 用"是不是不太符合 Skills 的概念"把判断标准抛回给概念本身，而不是"我觉得这样不好"。

**修改后的方案：自包含的 Agent Skill**

核心思路变化（原文）：
> 不依赖后端 server，而是让 Skill 的脚本直接调用外部 API（搜索引擎、Twitter API、OpenRouter），完全自包含。同时，**Claude 自身就是 AI 分析引擎**，不需要额外调用 OpenRouter 来做热点分析——Claude 可以直接判断真假、评估重要性。

改后的目录结构：

```
skills/hot-monitor/
├── SKILL.md                          # 主技能文件
├── references/
│   ├── search-sources.md             # 各数据源搜索技巧和注意事项
│   └── analysis-guide.md             # 热点分析框架（重要性/真假/相关性评判标准）
└── scripts/
    ├── search_web.py                 # 网页搜索（Bing/Google/DuckDuckGo/HackerNews，无需 Key）
    ├── search_china.py               # 中文搜索（搜狗/B站/微博，无需 API Key）
    ├── search_twitter.py             # Twitter 搜索（需 twitterapi.io Key，可选）
    └── generate_report.py            # 汇总结果生成 Markdown 报告
```

**新旧方案对比表（原文两张，合并后更全）**：

| 对比维度 | 旧方案（依赖 Server） | 新方案（完全自包含） |
|---|---|---|
| 安装难度 | 需要启动后端服务 | **复制文件夹即可** |
| 依赖项 | Node.js + 数据库 + OpenRouter | 仅需 Python（可选） |
| AI 分析 | 通过 OpenRouter API 调用 | **AI 编程工具自身完成** |
| 搜索能力 | 调用后端 API | 内置 Python 搜索脚本 |
| 可移植性 | 只能在有服务器的环境使用 | **任何地方都能用** |
| 通知推送 | WebSocket + 邮件 | 无（由 Claude 直接回复） |
| 数据持久化 | SQLite 存储历史 | **无持久化（按需查询）** |

**这张表最后两行是我最想圈的**：新方案在"通知推送"和"数据持久化"上是**功能退化**的，原文如实列了出来，没藏。这说明"自包含"不是一个纯赚的选择——**它用持久化和推送，换来了可移植性**。

### ⑦ "Claude 即 AI 引擎"（原文核心创新点）

原文的说法：

> 新方案的核心创新点是 **Claude 即 AI 引擎**，不需要额外调用 OpenRouter，而是让 AI 编程工具自身（比如 Claude、Copilot 中的模型）来完成内容分析。这样做的好处：
> 1. 不需要用户额外配置 API Key
> 2. 不产生额外的 AI 调用费用
> 3. **分析质量取决于用户使用的 AI 模型**

第 3 条是这套方案的**代价**，原文自己写出来了。这跟第 7 节学的"评估层"直接冲突：**你没法用 Precision/Recall 衡量一个不由你调用的模型**。质量好坏全看用户装了什么模型、网络通不通——后面三工具测试里 VS Code 和 Claude Code 效果差，就是这个原因。

### ⑧ 完整 `SKILL.md` 长什么样（原文贴了真容）

frontmatter（关键就在这两行）：

```yaml
---
name: hot-monitor
description: >
  AI hotspot monitoring and trending topic discovery across multiple sources
  (Bing, Google, DuckDuckGo, HackerNews, Sogou, Bilibili, Weibo, Twitter).
  Use when users ask about trending news, hot topics, latest developments in a field,
  monitoring keywords, tech/AI news discovery, generating hotspot reports,
  "最近有什么热点", "帮我关注XX动态", "查一下XX最新消息", "生成热点报告",
  "monitor XX", "what's trending in XX",
  or any request to search/track/discover current events and trending content
  across Chinese and international platforms.
---
```

**这个 description 值得单独琢磨**，它做了四件事：
1. 说清**能力范围**（multiple sources，列了 8 个源名）；
2. 说清**触发场景**（trending news / hot topics / latest developments / monitoring keywords / generating reports）；
3. 塞满**中英文触发短语**（"最近有什么热点"、"帮我关注XX动态"、"what's trending in XX"）——中英文都写，因为用户可能用任一语言提问；
4. 用 `or any request to ...` 兜底，覆盖没列举到的说法。

正文开头：

```
# Hot Monitor - AI 热点监控技能

Search and analyze trending topics across 8+ sources without any server or database.
Scripts handle data collection; use your own AI capabilities for analysis.

## Quick Start

All scripts are in `scripts/`. Install dependencies first:

pip install requests beautifulsoup4

Set optional env vars for Twitter (other sources need no keys):
export TWITTER_API_KEY=your_key  # optional, for Twitter search
```

注意正文第二句：**"Scripts handle data collection; use your own AI capabilities for analysis."**——一句话就把"脚本管抓、AI 管判"的分工交代了，这是整个技能的设计前提。

### ⑨ 编码开发：为什么用 Python

原文自己先回答了这个问题（因为项目主体是 Node.js）：

1. **跨平台兼容性**：Python 在大多数操作系统上都预装或易安装
2. **爬虫生态丰富**：Python 的 `requests`、`beautifulsoup4` 等库非常成熟
3. **AI 编程工具支持好**：Cursor、VS Code、Claude Code 都能直接执行 Python 脚本
4. **轻量级**：单个 Python 文件即可完成搜索任务，无需构建工具链

**这四条我要逐条打个问号**（后面第 3 节对齐时展开）：第 2 条"生态"只在"从零写爬虫"时成立；第 4 条"无需构建工具链"在已有 TS 代码的前提下反而是**优势翻转**——重写成 Python 才是引入额外成本。

脚本清单（原文表）：

| 脚本 | 功能 | 信息源 |
|---|---|---|
| `search_web.py` | 国外信息搜索 | Bing、Google、DuckDuckGo |
| `search_china.py` | 国内信息搜索 | 搜狗、B站 |
| `search_twitter.py` | Twitter 搜索（可选） | TwitterAPI.io |
| `generate_report.py` | 生成分析报告 | 汇总搜索结果 |

开发完的验证结果（原文表，逐源打勾）：

| 数据源 | 状态 | 说明 |
|---|---|---|
| HackerNews | ✅ | 官方 Algolia API，稳定可靠 |
| DuckDuckGo | ✅ | HTML 版本爬取，正常工作 |
| Bilibili | ✅ | 公开 API，视频搜索 + 账号检测均正常 |
| Weibo | ✅ | 热搜匹配正常 |
| Sogou | ✅ | HTML 爬取 |

**核心设计特点（原文四条，值得抄）**：
- 完全自包含：不依赖后端 server、数据库或 OpenRouter，开箱即用
- Claude 即 AI 引擎：分析框架写在 `references` 中，Claude 自身完成真假判断和重要性评估
- 零 API Key 也可用：网页搜索/中文平台全部无需 Key，Twitter 为可选
- **复用了后端爬虫逻辑**：搜索策略、频率控制、去重、质量过滤等完整移植自现有后端

**最后一条最关键**：所谓"自包含"不是从零重写，而是**把已经验证过的抓取逻辑（频率控制、去重、质量过滤）搬过去**。搬的是逻辑，不是代码——语言换了，经验没丢。

### ⑩ 安装与多工具测试

原文前提：*"现在 Skills 目录只是恰好放到了本项目内，如果我们希望在其他的项目或者 AI 编程工具中都能用这个技能，就要先安装技能。"*

**安装位置（原文表）**：

| AI 工具 | 技能目录 | 说明 |
|---|---|---|
| VS Code (Copilot) | `.copilot/skills/` | 项目级 |
| Cursor | `.cursor/skills/` | 项目级 |
| Claude Code | `.claude/skills/` | 项目级 |

安装方式就是**把 `hot-monitor` 文件夹复制进去**。之后在技能列表里能看到 `hot-monitor`。

**测试提问**（一句自然语言，不提"技能"）：

```
帮我找一下程序员鱼皮今天发布的 AI 热点
```

**三个工具的结果（原文如实记录，包括失败细节）**：

| 工具 | 是否触发 | 过程细节 | 结果质量 |
|---|---|---|---|
| **Cursor** | ✅ `Used hot-monitor` | 先读技能说明 → `pip install` 报 `line 1: pip: command not found` → 改 `python -m pip install` 成功 → 跑搜索 → 输出鱼皮近期视频表 + 今日 AI 圈热点速递 | **好**，信息正确 |
| **VS Code Copilot** | ✅ `Reviewed skill file for hot-monitor` → `Read skill lines 1 to 100` | 路径 `C:\Users\李鱼皮\.copilot\skills\hot-monitor\SKILL.md` → 输出"热点监控报告"（扫描时间/数据源/今日发布/本周其他动态） | 一般：发布时间不准、信息量少（作者归因网络） |
| **Claude Code**（+GLM-5+Windows） | ✅ `Skill(hot-monitor) Successfully loaded skill` → `Bash(pip show requests beautifulsoup4)` | 输出掘金平台热门文章整理 | **最差**：有过时内容和信息错误（"不是 3 天前发布"） |

**一个实操坑，记下来**：`pip: command not found` → 用 `python -m pip install`。这是 Windows 下 Python 装完没进 PATH 的常见症状，脚本的文档里最好直接写后一种。

**差异归因表（原文）**：

| 因素 | 影响 |
|---|---|
| AI 模型 | 更强的模型（如 Claude Opus）分析质量更好 |
| 网络环境 | 影响搜索脚本的执行和信息获取 |
| 操作系统 | Windows 的命令行兼容性可能影响 Python 脚本执行 |
| Python 环境 | Python 版本和依赖库的安装情况 |

原文结论：**"这些差异是可以预期的，至少 Skills 的核心功能已经验证通过了。"**

这句判断很克制：**技能"能被触发、能跑通、能产出"是功能验证；"产出的内容对不对"是模型能力问题**。两者要分开评估，别因为一个工具输出不准就怀疑技能封装错了。

### ⑪ 发布

原文表：

| 发布渠道 | 方式 | 适用场景 |
|---|---|---|
| GitHub | 创建公开仓库，放入 Skills 文件夹 | 开源分享，支持 `npx skills add` 安装 |
| 鱼皮 AI 导航 | 提交到技能市场 | 面向中文用户 |
| Skills.sh | Vercel 官方技能市场 | 面向全球开发者 |
| 直接分享 | 压缩文件分享给特定用户 | 小范围使用 |

发布到 GitHub 后，别人的安装命令：

```bash
npx skills add https://github.com/你的用户名/你的仓库名 --skill hot-monitor
```

### ⑫ 本节小结（原文 9 条 + 4 个关键学习点）

原文 checklist：① 了解概念和结构 ② 使用 Skill Creator 开发 ③ 方案迭代（从依赖 server 改为完全自包含）④ 编写 SKILL.md ⑤ 开发 Python 搜索脚本 ⑥ 编写分析框架 ⑦ 安装到本地 AI 编程工具 ⑧ 在三个工具中测试验证 ⑨ 技能发布和分发。

四个关键学习点（原文）：
- Agent Skills 的**本质和结构**
- **"Skills 创建 Skills"** 的开发模式
- 从依赖服务到**完全自包含**的方案迭代
- **多 AI 工具兼容**的测试验证

## 3. 与项目节点对齐表（用户特别要求）

| 教程知识点 | 我们项目现状 | 状态 | 差异说明 |
|---|---|---|---|
| ① Skills 三件套 | 无 `skills/` 目录 | ❌ 未做 | 我们只有 Web + API 两种形态 |
| ② Skills vs MCP 四维 | 未涉及 | ➖ 未评估 | 若做，Skills 明显优于 MCP：MCP 要跑进程，我们已经是常驻服务，何必再包一层 |
| ③ **"Skills 创建 Skills"** | 本机装了 `skill-creator`（WorkBuddy 技能列表里有），但从未用过 | ⚠️ **可用未用** | 我们一直在"人工写任务说明让 Trae 实现"，没试过"让 AI 按规范自己生成技能包" |
| ④ 提示词要求"**找我人工确认，不要直接开始开发**" | 红 → 放行 → 绿的双闸门（Step 1~21 一直在跑） | ✅ **已领先** | 教程只在提示词里写一句，我们是强制执行、且**退回重做过**（Step 19/21 各退一次） |
| ⑤ **完全自包含** | 我们**重度依赖** api server（:3001）+ 文件落盘（`api/data/*.json`）+ 外部 AI API | ❌ **根本冲突** | 这是本节最需要小心的地方，见下面"对齐结论" |
| ⑥ **"AI 自身即引擎"** | 我们显式调 AI：`beaconaudit/client.ts` + `prompt.ts`（真假/相关性/重要性三档）+ Step 21 的 `relevance` 阈值 | ✅ **更强，但成本高** | 显式调用换来三样东西：**可测**（129 条 api 测试）、**可控**（阈值过滤 + `filtered` 计数）、**可审计**（`reason` 落库）。交给宿主 AI，这三样全丢 |
| ⑦ `description` 塞满触发词 | `WatchTerm.keywords` + `aliases`（Step 14 手工别名 + Step 19 QE 变体） | ✅ **素材已备** | 我们的别名和 QE 变体天然就是 `description` 的原料；反过来，`description` 的写法也能反哺我们的匹配策略 |
| ⑧ 安装位置三个目录 | 无 | ❌ 未做 | 做 skill 才需要 |
| ⑨ 多工具测试 + 差异归因 | 无（我们只测 Web + API） | ❌ 未做 | 我们连 Cursor/Copilot 都没配 |
| ⑩ 发布 + `npx skills add` | 仓库已公开（`wei-cheer/trend-compass`） | ✅ **基础具备** | 有公开仓库，加 `skills/` 目录 + 打 tag 就能发 |
| ⑪ 为什么用 Python | 我们全是 TypeScript（Express 5 + Vite/React） | ⚠️ **不适用我们的场景** | 见下 |

**对齐结论**：

**教程这一步，我们不能照抄；但可以做，只是必须换个形状。**

三条理由：

1. **教程的项目是"一次性查询型"，我们是"持续巡检型"。**
   教程的 `hot-monitor`：用户问一句 → 脚本搜一轮 → AI 判一下 → 回一段报告 → 结束。没有历史，不需要状态，"无持久化（按需查询）"完全够用。
   我们的 `trend-compass`：定时巡检 → 落盘快照 → 保留历史 → 阈值过滤 → 按急报推送。**"数据持久化"和"通知推送"恰恰是我们在教程对比表里被划掉的那两行**，而它们是我们项目的价值所在。照搬"自包含"，等于把项目最有价值的两块砍掉。

2. **"完全自包含"和"可持续巡检"在架构上是互斥的。**
   要自包含 → 脚本必须自己抓、自己判、自己存 → 存哪儿？存本地文件就退化成一次性工具；存云端就又变成 server。所以自包含的前提是"放弃状态"，而我们放弃不了。

3. **"Claude 即 AI 引擎"会摧毁我们的可测性。**
   我们花了 Step 21 一整步，就为了把 `relevance` 变成可配置、可观测（`filtered` 计数）、可回退（`SWEEP_MIN_RELEVANCE=0`）的东西。交给宿主 AI 判，等于把这一步作废——因为**你没法给别人的模型写单元测试**。

**所以我们的 Step 22（如果做）应该是"离线入口"，不是"照搬自包含"**，具体是：保留服务端为唯一真源，skill 只做"对话式入口 + 本地兜底"两层。三个选项见第 6 节。

## 4. 填空卡（先给完整示范答案，再挖空给你练）

### 示范题（完整填好的答案，用本节知识点、拿我们项目的情形做例子）

**题目**：教程第一版方案是"脚本调我们自己的 server API"，作者为什么判定它不合格？请从 Skills 的核心价值论证，不要只说"要启动服务很麻烦"。

**示范答案**：
> 因为 Skills 的核心价值是**"复制文件夹即可用"**（原文对比表：分发方式 = 复制文件夹；开发门槛 = 低）。这个价值成立的前提是**零前置条件**——装上就能跑。
>
> 第一版方案把"跑起来"的前置条件从 0 抬到了 3：要装 Node、要起 server、要配数据库。这直接推翻了 Skills 相对 MCP 的唯一优势（MCP 才需要"安装和配置"）。换句话说，如果脚本必须调你部署的 server，那你做的就不是 Skills，而是一个**需要额外部署的 MCP 的劣化版**。
>
> 所以判断标准不是"麻烦不麻烦"（主观感受），而是"**安装门槛有没有从'复制'变成'部署'**"（客观事实）。

### 练习卡（挖空版，照着示范格式填）

**题 1**：三件套各自的分工：
```
SKILL.md      → 告诉 AI ______、______、______      （必需）
scripts/      → 可执行的 ______，AI 可以 ______      （可选）
references/   → 给 AI 提供 ______ 和 ______          （可选）
```

**题 2**：Skills 与 MCP 的四维对比：
```
             Agent Skills              MCP
运行方式      ______，无需 ______       需要 ______
分发方式      ______ 即可               需要 ______
适用场景      教 AI ______              给 AI ______
开发门槛      低（______ + ______）     中（需要 ______）
```

**题 3**：完全自包含要回答的四个关键问题 + 理想状态：
```
① ______ 性：是否需要依赖我们开发的后端服务？
② ______ 性：用户安装后是否 ______？
③ ______ 性：是否能在 ______ 中使用？
④ ______ 性：是否需要用户提供 ______？

理想状态：安装后不需要 ______、不需要 ______、不需要必须的 ______。
```

**题 4**：三个安装位置：
```
VS Code (Copilot) → ______/skills/
Cursor            → ______/skills/
Claude Code       → ______/skills/
```

**题 5**：新旧方案对比（填"旧"或"新"）：
```
______ 方案：需要启动后端服务；依赖 Node.js + 数据库 + OpenRouter
______ 方案：复制文件夹即可；仅需 Python（可选）；AI 工具自身完成分析
在"数据持久化"这一行：______ 方案有 SQLite 存历史，______ 方案无持久化
```

**题 6**："Claude 即 AI 引擎"的好处与代价：
```
好处：① 不需要用户配 ______  ② 不产生额外的 ______  ③ 分析质量取决于 ______
代价：无法用 ______ / ______ 量化评估，因为你 ______ 那个模型
```

<details>
<summary>点开看答案（先自己填再对）</summary>

**题 1**：这个技能是做什么的 / 什么时候触发 / 怎么使用；脚本文件 / 直接运行；专业知识 / 分析框架

**题 2**：文件 + 脚本 / 额外进程 ；启动服务器进程｜复制文件夹 / 安装和配置｜特定技能（知识 + 流程）/ 提供工具（API 调用）｜写 Markdown / 简单脚本 / 实现协议接口

**题 3**：① 独立 ② 易用 / 开箱即用 ③ 兼容 / 多种 AI 编程工具 ④ 安全 / API Key ｜额外启动服务 / 配置数据库 / API Key

**题 4**：`.copilot` / `.cursor` / `.claude`

**题 5**：旧 / 新 / 旧 / 新

**题 6**：API Key / AI 调用费用 / 用户使用的 AI 模型 ｜Precision / Recall / 没有调用（控制不了）

</details>

## 5. 记忆口诀

**"一个文件夹，三样东西；说清何时用，脚本去干活，参考定标准；复制就能用，别让人部署"**

拆开记：
- **一个文件夹**——Skills 不是服务、不是包，就是一个目录
- **三样东西**——`SKILL.md` 必需，`scripts/` 和 `references/` 可选，按需加
- **说清何时用**——`SKILL.md` 的 `description` 是给 AI 做匹配的**索引**，不是给人看的简介；塞满触发词（中英文都写）
- **脚本去干活**——`scripts/` 管数据采集这类机械活
- **参考定标准**——`references/` 放判定标准（真假/相关性/重要性），让它"进上下文"而不是"进代码"
- **复制就能用**——安装 = 复制文件夹到 `.copilot/skills/` / `.cursor/skills/` / `.claude/skills/`
- **别让人部署**——一旦要求"先启动 server"，你做的就不是 Skills 了

补一句本节最狠的判断：**"判断方案好坏的标准是安装门槛，不是作者主观的麻烦程度。"**

## 6. 对项目的结论与下一步

### 结论一：这一步该做，但不能照抄

**该做的理由**：
- 这是把项目从"一个 Web 工具"变成"**任何 AI 编程工具里都能被唤起的能力**"的关键一步；
- 我们的 `trend-compass` 已经有 21 步的沉淀（多源抓取、真假审核、别名/QE、阈值过滤），这些能力目前只有打开网页才能用；
- 教程 8 期就到头了，我们做到 22 步，这一步是简历上"从做功能到做能力封装"的分水岭。

**不能照抄的理由**（三条已在第 3 节对齐结论里展开）：我们的项目是**持续巡检型**、需要**持久化 + 推送**、且 **`relevance` 阈值必须可测可控**——这三点全和"完全自包含"冲突。

### 结论二：三个可选形状，需要你拍板

| 方案 | 做法 | 优点 | 缺点 |
|---|---|---|---|
| **A. 离线兜底**（最贴近教程） | `skills/hot-monitor/` 里放一个 Node 脚本（复用现有 `sources/*.ts` 编译产物），直连外部源抓一轮 → 输出 JSON/Markdown 给宿主 AI 判 | 真·自包含，复制即用；抓取逻辑零重写（编译现有 TS，不重写成 Python） | 无历史、无阈值、无推送；等于在项目里再维护一个简化版 |
| **B. 远程代理** | skill 脚本只做 HTTP 客户端，调已部署的 api | 能力完整（历史/阈值/推送都在服务端） | 违背自包含：必须先部署并在 `SKILL.md` 里写清 `BASE_URL`；本质上是个"带说明书的 HTTP 客户端" |
| **C. 双层**（我倾向） | `SKILL.md` 的流程里写：**能连上本地/远程 api 就用完整能力，连不上就退化为离线抓取** | 两种场景都覆盖；`references/analysis-guide.md` 里放我们 `prompt.ts` 的判定标准，无论哪层都用同一套口径 | 复杂度最高，`SKILL.md` 和脚本都要做分支；测试量翻倍 |

**为什么我倾向 C 但不敢直接推**：C 的价值在于"口径统一"——把 `beaconaudit/prompt.ts` 里的真假/相关性/重要性三档抽成 `references/analysis-guide.md`，无论走服务端还是离线兜底，AI 都按同一套标准判。但它的复杂度是 A 的两倍，而我们现在**连 A 都还没验证过**。按我们的老规矩：**先做最小闭环（A），跑通了再考虑加远程分支。**

### 结论三：几个可以直接抄的小件（不用等 Step 22）

1. **`description` 的写法**（第四件事：中英文触发词 + `or any request to ...` 兜底）——可以直接改我们的 `WatchTerm` 匹配策略：现在 `keywords` + `aliases` 是两张表，`description` 的写法提示我们"**别只列名词，还要列用户可能的说法**"（"最近有什么热点"这种整句）。
2. **`references/` 这个结构本身**——我们 `beaconaudit/prompt.ts` 里的判定标准现在是硬编码在提示词字符串里的。抽成独立的 `references/analysis-guide.md` 有两个好处：人可以直接读、改；将来做 skill 时直接复用同一份文件。**这个改动很小，收益不小。**
3. **`python -m pip` 这个坑**——记在工具坑备忘里，以后写脚本文档直接写这种形式。

### 结论四：明确不做

- 不把抓取逻辑重写成 Python（我们已经是 TS，重写是纯浪费；教程选 Python 的理由里"生态"这条对我们不成立）；
- 不做 "Claude 即引擎"（会摧毁 Step 21 刚建立的阈值可测性）；
- 不发布到技能市场（没有可验证的用户价值，简历上写"封装了一个可安装的 skill"已经足够）。

### 下一步

**教程 8 节全部学完**，只剩最后一节「简历写法」（非技术内容）。

技术侧候选：
- **Step 22 · Skills 封装（方案 A）** —— 需要你先在上面三个形状里选一个；
- 或者先做"结论三"里的第 2 件（把判定标准抽成 `references/analysis-guide.md`），这个改动小、是 Step 22 的前置，且不依赖上面的选择。
