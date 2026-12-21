import test from 'node:test'
import assert from 'node:assert/strict'
import { createGenericSource } from '../src/modules/beacon/generic-source.js'
import type { SourceConfig } from '../src/modules/beacon/source-config.js'

// 全程离线：fetch / decode 都靠注入，测试不发任何网络请求
interface Call {
  url: string
  init?: RequestInit
}

function htmlConfig(overrides: Partial<SourceConfig> = {}): SourceConfig {
  return {
    id: 'stzb-notice',
    name: '率土公告',
    kind: 'html-list',
    url: 'https://stzb.163.com/notice/index.html',
    enabled: true,
    encoding: 'gbk',
    itemSelector: 'li.item',
    titleAttr: 'title',
    urlAttr: 'href',
    datePattern: 'm(\\d{8})',
    dateSource: 'url',
    idPrefix: 'stzb-',
    sourceName: 'stzb',
    maxItems: 10,
    ...overrides,
  }
}

function makeResponse(payload: { json?: unknown; html?: string }): Response {
  const bytes = new TextEncoder().encode(payload.html ?? '').buffer
  // json() / text() / arrayBuffer() 都给：实现走哪条读取路径都能跑通
  return {
    ok: true,
    status: 200,
    json: async () => payload.json,
    text: async () => payload.html ?? '',
    arrayBuffer: async () => bytes,
  } as unknown as Response
}

function makeFetch(payload: { json?: unknown; html?: string }, calls: Call[] = []): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init })
    return makeResponse(payload)
  }) as typeof fetch
}

// 测试造不出真 gb2312 字节，注入 UTF-8 解码器；gb2312 解码本身由 stzb-decode.test.ts 覆盖
const decodeUtf8 = (buffer: ArrayBuffer): string => new TextDecoder('utf-8').decode(buffer)

// 与官网公告页同结构（方案 AI 实测 stzb.163.com/notice/index.html 的列表骨架）
function noticeItem(href: string, title: string, pTit: string): string {
  return `<li class="item"><div class="item-inner"><a href="${href}" target="_blank" title="${title}"><span class="category">公告</span><p class="p-tit">${pTit}</p></a></div></li>`
}

const NOTICE_HTML = `<ul class="list">
${noticeItem('https://stbj.163.com/timeline/m2026112415585801668898601NR', '时代版11月25日例行更新预告 A &amp; B &quot;引号&quot;', '11-24 时代版11月25日例行更新预告')}
${noticeItem('//stzb.163.com/notice/2019/12/17/20399_854825.html', '《率土之滨》12月18日例行更新预告', '12-17 《率土之滨》12月18日例行更新预告')}
</ul>`

test('createGenericSource(json-api)：根是数组 + fieldMap → 映射出 Beacon（id 带前缀 / source 正确 / score 缺省 0）', async () => {
  const config: SourceConfig = {
    id: 'demo-json',
    name: '演示 JSON 源',
    kind: 'json-api',
    url: 'https://example.test/v0/stories.json',
    enabled: true,
    jsonPath: '',
    fieldMap: { id: 'objectID', title: 'title', url: 'url', score: 'points', publishedAt: 'created_at' },
    idPrefix: 'demo-',
    sourceName: 'demo',
    maxItems: 10,
  }
  const calls: Call[] = []
  const source = createGenericSource(config, {
    fetchFn: makeFetch(
      {
        json: [
          { objectID: 42, title: '第一条', url: 'https://example.test/a', points: 7, created_at: '2026-12-01T00:00:00.000Z' },
          { objectID: 43, title: '第二条', url: 'https://example.test/b' },
        ],
      },
      calls
    ),
  })

  const beacons = await source.collect()

  assert.equal(beacons.length, 2, `根数组 2 条应映射出 2 条，实际 ${beacons.length}`)
  assert.equal(calls.length, 1, `只应发一次请求，实际 ${calls.length} 次`)
  assert.equal(calls[0].url, config.url, `应请求配置里的 url，实际 ${calls[0].url}`)

  assert.equal(beacons[0].id, 'demo-42', `id 应为 idPrefix + 原始 id 字段，实际 ${beacons[0].id}`)
  assert.equal(beacons[0].title, '第一条', `title 映射错误，实际 ${beacons[0].title}`)
  assert.equal(beacons[0].source, 'demo', `source 应取 sourceName，实际 ${beacons[0].source}`)
  assert.equal(beacons[0].score, 7, `score 应取 points 字段，实际 ${beacons[0].score}`)
  assert.equal(
    Date.parse(beacons[0].publishedAt),
    Date.parse('2026-12-01T00:00:00.000Z'),
    `publishedAt 应取 created_at，实际 ${beacons[0].publishedAt}`
  )

  assert.equal(beacons[1].id, 'demo-43', `第二条 id 也应带前缀，实际 ${beacons[1].id}`)
  assert.equal(beacons[1].score, 0, `缺 score 字段时应缺省 0，实际 ${beacons[1].score}`)
})

test('createGenericSource(json-api)：jsonPath 指定嵌套字段 → 从该字段取数组', async () => {
  const config: SourceConfig = {
    id: 'nested-json',
    name: '嵌套 JSON 源',
    kind: 'json-api',
    url: 'https://example.test/api/list',
    enabled: true,
    jsonPath: 'data.items',
    fieldMap: { id: 'id', title: 'title', url: 'url' },
    idPrefix: 'nested-',
    maxItems: 10,
  }
  const source = createGenericSource(config, {
    fetchFn: makeFetch({
      json: {
        code: 0,
        data: { items: [{ id: 'x1', title: '嵌套第一条', url: 'https://example.test/x1' }] },
      },
    }),
  })

  const beacons = await source.collect()

  assert.equal(beacons.length, 1, `data.items 里 1 条应映射出 1 条，实际 ${beacons.length}`)
  assert.equal(beacons[0].id, 'nested-x1', `id 应为前缀 + x1，实际 ${beacons[0].id}`)
  assert.equal(beacons[0].title, '嵌套第一条', `title 映射错误，实际 ${beacons[0].title}`)
  // 未配 sourceName 时 source 回落到 id
  assert.equal(beacons[0].source, 'nested-json', `source 缺省应取配置 id，实际 ${beacons[0].source}`)
})

test('createGenericSource(html-list)：同结构公告页 fixture → 标题 / URL / 日期正确，标题实体已解码', async () => {
  const calls: Call[] = []
  const source = createGenericSource(htmlConfig(), {
    fetchFn: makeFetch({ html: NOTICE_HTML }, calls),
    decodeFn: decodeUtf8,
  })

  const beacons = await source.collect()

  assert.equal(beacons.length, 2, `样本 2 条公告应解析出 2 条，实际 ${beacons.length}`)
  assert.equal(calls.length, 1, `只应发一次请求，实际 ${calls.length} 次`)
  assert.equal(calls[0].url, 'https://stzb.163.com/notice/index.html', `应请求配置里的 url，实际 ${calls[0].url}`)

  const first = beacons[0]
  assert.equal(
    first.title,
    '时代版11月25日例行更新预告 A & B "引号"',
    `标题应取 title 属性并解码 HTML 实体，实际 ${first.title}`
  )
  assert.equal(
    first.url,
    'https://stbj.163.com/timeline/m2026112415585801668898601NR',
    `已是绝对地址的 href 应原样保留，实际 ${first.url}`
  )
  assert.equal(
    first.id,
    'stzb-2026112415585801668898601NR',
    `id 应为 idPrefix + URL 里的 timeline 串，实际 ${first.id}`
  )
  assert.equal(
    first.publishedAt,
    '2026-11-24T00:00:00.000Z',
    `dateSource=url 应取 datePattern 捕获的 YYYYMMDD 并转成日期精度 ISO，实际 ${first.publishedAt}`
  )
  assert.equal(first.source, 'stzb', `source 应取 sourceName，实际 ${first.source}`)
  assert.equal(first.score, 0, `官方列表没有热度分，score 应为 0，实际 ${first.score}`)

  assert.equal(beacons[1].title, '《率土之滨》12月18日例行更新预告', `第二条标题不匹配，实际 ${beacons[1].title}`)
})

test('createGenericSource(html-list)：协议相对 // 的 href 补成 https:', async () => {
  const html = `<ul class="list">${noticeItem('//stzb.163.com/notice/2019/12/17/20399_854825.html', '协议相对链接公告', '12-17 协议相对链接公告')}</ul>`
  const source = createGenericSource(htmlConfig({ dateSource: 'none' }), {
    fetchFn: makeFetch({ html }),
    decodeFn: decodeUtf8,
  })

  const beacons = await source.collect()

  assert.equal(beacons.length, 1, `应解析出 1 条，实际 ${beacons.length}`)
  assert.equal(
    beacons[0].url,
    'https://stzb.163.com/notice/2019/12/17/20399_854825.html',
    `协议相对 href 应补成 https:，实际 ${beacons[0].url}`
  )
  assert.equal(beacons[0].id, 'stzb-20399_854825', `id 应取 notice 路径里的文件名片段，实际 ${beacons[0].id}`)
})

test('createGenericSource(html-list)：超过 maxItems 只保留前 N 条', async () => {
  const items = Array.from({ length: 5 }, (_, index) =>
    noticeItem(
      `https://stzb.163.com/notice/2021/03/0${index + 1}/2000${index}_1.html`,
      `第 ${index + 1} 条公告`,
      `03-0${index + 1} 第 ${index + 1} 条公告`
    )
  ).join('')
  const source = createGenericSource(htmlConfig({ dateSource: 'none', maxItems: 2 }), {
    fetchFn: makeFetch({ html: `<ul class="list">${items}</ul>` }),
    decodeFn: decodeUtf8,
  })

  const beacons = await source.collect()

  assert.equal(beacons.length, 2, `5 条输入 + maxItems=2 应只保留 2 条，实际 ${beacons.length}`)
  assert.deepEqual(
    beacons.map((beacon) => beacon.title),
    ['第 1 条公告', '第 2 条公告'],
    '应保留最前面的 2 条，且顺序不被打乱'
  )
})

test('createGenericSource(html-list)：某条缺 title 属性时退化为 a 的 textContent', async () => {
  const html =
    '<ul class="list"><li class="item"><a href="https://stzb.163.com/news/2021/01/02/123_1.html">纯文本标题公告</a></li></ul>'
  const source = createGenericSource(htmlConfig({ dateSource: 'none' }), {
    fetchFn: makeFetch({ html }),
    decodeFn: decodeUtf8,
  })

  const beacons = await source.collect()

  assert.equal(beacons.length, 1, `应解析出 1 条，实际 ${beacons.length}`)
  assert.equal(beacons[0].title, '纯文本标题公告', `缺 title 属性时应取 a 的 textContent，实际 ${beacons[0].title}`)
  assert.ok(beacons[0].title.length > 0, '标题不应为空')
})

test('createGenericSource(html-list)：dateSource none → publishedAt 落在抓取时刻区间内', async () => {
  const before = Date.now()
  const source = createGenericSource(htmlConfig({ dateSource: 'none' }), {
    fetchFn: makeFetch({ html: NOTICE_HTML }),
    decodeFn: decodeUtf8,
  })

  const beacons = await source.collect()
  const after = Date.now()

  assert.equal(beacons.length, 2, `应解析出 2 条，实际 ${beacons.length}`)
  const published = Date.parse(beacons[0].publishedAt)
  assert.ok(
    !Number.isNaN(published) && published >= before && published <= after,
    `dateSource=none 时应用抓取时刻，应落在 ${new Date(before).toISOString()} ~ ${new Date(after).toISOString()} 之间，实际 ${beacons[0].publishedAt}`
  )
})

test('createGenericSource(html-list)：encoding gbk 时走注入的 decodeFn', async () => {
  const decoded: ArrayBuffer[] = []
  const source = createGenericSource(htmlConfig({ encoding: 'gbk' }), {
    fetchFn: makeFetch({ html: NOTICE_HTML }),
    decodeFn: (buffer) => {
      decoded.push(buffer)
      return decodeUtf8(buffer)
    },
  })

  const beacons = await source.collect()

  assert.equal(decoded.length, 1, `gbk 配置应对响应字节调一次注入的 decodeFn，实际调用 ${decoded.length} 次`)
  assert.ok(beacons.length >= 1, `解码后应至少解析出 1 条，实际 ${beacons.length}`)
})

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

test('createGenericSource：fetch 被拒时 collect() 不抛，返回 []', async () => {
  const calls: Call[] = []
  const source = createGenericSource(htmlConfig(), {
    fetchFn: (async (input: string | URL | Request) => {
      calls.push({ url: String(input) })
      throw new Error('网络炸了')
    }) as typeof fetch,
    decodeFn: decodeUtf8,
  })

  const beacons = await source.collect()

  assert.deepEqual(beacons, [], `抓取失败应吞掉异常并返回空数组，实际 ${JSON.stringify(beacons)}`)
  assert.equal(
    calls.length,
    1,
    `collect() 应真的发起一次抓取（被拒后吞掉异常），一次都不发就返回空数组不算通过，实际 ${calls.length} 次`
  )
})
