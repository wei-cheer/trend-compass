import { validateSourceConfig, type SourceConfig } from '../beacon/source-config.js'

export interface GenerateConfigOptions {
  fetchFn?: typeof fetch
  // 注入假 AI；默认走 OpenAI 兼容 chat/completions（函数内读 env）
  llm?: (system: string, user: string) => Promise<string>
}

const TIMEOUT_MS = 30_000
// 只把列表结构附近的 HTML 给 AI：整页动辄几百 KB，token 会爆
const MAX_HTML_CHARS = 20_000
const DEFAULT_BASE_URL = 'https://api.siliconflow.cn/v1'
const DEFAULT_MODEL = 'Qwen/Qwen2.5-7B-Instruct'

const SYSTEM_PROMPT = [
  '你是网页列表结构分析器。用户给一个页面的 HTML 片段，你只输出一个 JSON 对象，不要解释、不要 Markdown 代码块。',
  'JSON 字段（SourceConfig，kind 只允许 html-list）：',
  '{"id": "小写字母/数字/连字符", "name": "数据源中文名（必须给）", "kind": "html-list", "url": "列表页完整 URL",',
  ' "enabled": true, "itemSelector": "列表项选择器", "titleAttr": "取标题的属性名", "urlAttr": "取链接的属性名",',
  ' "datePattern": "从 url 或 text 提取 YYYYMMDD 的正则（含一个捕获组）", "dateSource": "url|text|none",',
  ' "idPrefix": "id 前缀", "sourceName": "source 字段值", "maxItems": 10, "timeoutMs": 8000}',
  '硬性规则：',
  '1. itemSelector 只能写成 tag / .class / tag.class / tag#id，不支持后代、属性、伪类、逗号分组。',
  '2. 字段不许臆造：HTML 里看不到就留空或省略该字段，不要编造时间、分类。',
  '3. name 与 enabled:true 必须显式给出。',
  '4. url 只会是 html-list 列表页，不要返回 json-api。',
].join('\n')

function buildUserPrompt(url: string, html: string): string {
  return [`列表页地址：${url}`, 'HTML 片段：', html].join('\n')
}

// 可打印字符比例：用来在 utf-8 / gbk 两种解码结果里挑更可信的那个
function printableRatio(text: string): number {
  const sample = text.slice(0, 4000)
  if (sample.length === 0) return 0

  let printable = 0
  for (const char of sample) {
    const code = char.codePointAt(0) ?? 0
    // 制表/换行/回车与常规可见字符算可打印；替换符 U+FFFD 与其余控制字符不算
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 0xfffd)) printable += 1
  }
  return printable / sample.length
}

function decodeWith(buffer: ArrayBuffer, encoding: string): string {
  try {
    return new TextDecoder(encoding).decode(buffer)
  } catch {
    return ''
  }
}

function decodeHtml(buffer: ArrayBuffer): string {
  const utf8 = decodeWith(buffer, 'utf-8')
  const gbk = decodeWith(buffer, 'gbk')
  return printableRatio(gbk) > printableRatio(utf8) ? gbk : utf8
}

function stripFence(text: string): string {
  const trimmed = text.trim()
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  return fenced ? fenced[1].trim() : trimmed
}

// 缺 id 时按主机名兜底，保证同一站点重复添加得到同一个 id（便于查重）
function deriveIdFromUrl(url: string): string {
  try {
    return new URL(url).hostname
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
  } catch {
    return ''
  }
}

function parseSourceConfigResponse(
  raw: string,
  url: string
): { config: SourceConfig | null; reasons: string[] } {
  const body = stripFence(raw)
  if (!body) return { config: null, reasons: ['AI 返回为空'] }

  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return { config: null, reasons: ['AI 返回不是合法 JSON'] }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { config: null, reasons: ['AI 返回的不是 JSON 对象'] }
  }

  const candidate = { ...(parsed as Record<string, unknown>) }
  // 解析层不替 AI 补 name / enabled（Step 24 裁决：校验从严）；只补缺省的 id
  if (typeof candidate.id !== 'string' || candidate.id.trim() === '') {
    candidate.id = deriveIdFromUrl(url)
  }

  if (!validateSourceConfig(candidate)) {
    return {
      config: null,
      reasons: ['AI 生成的配置未通过校验：缺 name / enabled / itemSelector 或字段类型不对'],
    }
  }

  const config = candidate as unknown as SourceConfig
  if (config.kind !== 'html-list') {
    return { config: null, reasons: [`只支持 html-list，AI 返回了 ${String(config.kind)}`] }
  }

  return { config, reasons: [] }
}

// 默认 LLM：OpenAI 兼容 chat/completions，env 在函数内读（dotenv 在 main.ts 模块体之后才执行）
function createDefaultLlm(fetchFn: typeof fetch): (system: string, user: string) => Promise<string> {
  return async (system, user) => {
    const apiKey = process.env.SILICONFLOW_API_KEY?.trim() ?? ''
    if (!apiKey) throw new Error('未配置 SILICONFLOW_API_KEY')

    const baseUrl = (process.env.AI_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/$/, '')
    const model = process.env.AI_MODEL?.trim() || DEFAULT_MODEL

    const response = await fetchFn(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0,
        max_tokens: 1200,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })

    if (!response.ok) throw new Error(`AI 调用失败：HTTP ${response.status}`)

    const data = (await response.json()) as { choices?: Array<{ message?: { content?: unknown } }> }
    const content = data.choices?.[0]?.message?.content
    if (typeof content !== 'string' || content.trim() === '') throw new Error('AI 返回缺少 content')
    return content
  }
}

// 抓页面 → 截断 → AI 生成 → 解析校验；任何一步失败都返回 reasons，绝不抛异常
export async function generateSourceConfig(
  url: string,
  options: GenerateConfigOptions = {}
): Promise<{ config: SourceConfig | null; reasons: string[] }> {
  const fetchFn = options.fetchFn ?? fetch
  const llm = options.llm ?? createDefaultLlm(fetchFn)

  let html: string
  try {
    const response = await fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!response.ok) return { config: null, reasons: [`抓取页面失败：HTTP ${response.status}`] }
    html = decodeHtml(await response.arrayBuffer())
  } catch (error) {
    return {
      config: null,
      reasons: [`抓取页面失败：${error instanceof Error ? error.message : String(error)}`],
    }
  }

  if (html.trim() === '') return { config: null, reasons: ['抓到的页面是空的'] }

  const clipped = html.slice(0, MAX_HTML_CHARS)

  let raw: string
  try {
    raw = await llm(SYSTEM_PROMPT, buildUserPrompt(url, clipped))
  } catch (error) {
    return {
      config: null,
      reasons: [`AI 调用失败：${error instanceof Error ? error.message : String(error)}`],
    }
  }

  return parseSourceConfigResponse(raw, url)
}
