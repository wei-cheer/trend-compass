import test from 'node:test'
import assert from 'node:assert/strict'
import {
  STZB_NOTICE_URL,
  createStzbSource,
} from '../src/modules/beacon/sources/stzb.js'

// 假数据同 stzb-source.test.ts：服务端渲染的两条真实结构公告
const SAMPLE_HTML = `
<li class="item">
  <div class="item-inner">
    <a href="https://stbj.163.com/timeline/m2026112415585801668898601NR" target="_blank" title="时代版11月25日例行更新预告">
      <span class="category">公告</span>
      <p class="p-tit">11-24 时代版11月25日例行更新预告</p>
      <p class="p-mess">感谢各位主公对《率土之滨》的支持……</p>
    </a>
  </div>
</li>
<li class="item">
  <div class="item-inner">
    <a href="//stzb.163.com/notice/2019/12/17/20399_854825.html" target="_blank" title="《率土之滨》12月18日例行更新预告">
      <span class="category">公告</span>
      <p class="p-tit">12-17 《率土之滨》12月18日例行更新预告</p>
      <p class="p-mess">感谢各位主公对《率土之滨》的支持……</p>
    </a>
  </div>
</li>
`

interface Call {
  url: string
  init?: RequestInit
}

function makeFakeFetch(calls: Call[]) {
  const bytes = new TextEncoder().encode(SAMPLE_HTML).buffer

  // 只实现用到的部分：arrayBuffer()（gb2312 必须走字节解码，不能走 text()）
  return (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init })
    return { ok: true, status: 200, arrayBuffer: async () => bytes } as unknown as Response
  }) as typeof fetch
}

// 测试没法用 Node 内置 API 造 gb2312 字节，这里注入 UTF-8 解码器；默认 gb2312 解码器另在 stzb-decode.test.ts 单测
const decodeUtf8 = (buffer: ArrayBuffer): string => new TextDecoder('utf-8').decode(buffer)

test('createStzbSource：请求官方公告首页，返回 source=stzb 的完整 Beacon', async () => {
  const calls: Call[] = []
  const source = createStzbSource(makeFakeFetch(calls), decodeUtf8)

  assert.equal(source.name, 'stzb', `源名应为 stzb，实际 ${source.name}`)

  const beacons = await source.collect()

  assert.equal(calls.length, 1, `只应发一次请求，实际 ${calls.length} 次`)
  assert.equal(calls[0].url, STZB_NOTICE_URL, `应请求 ${STZB_NOTICE_URL}，实际 ${calls[0].url}`)

  assert.equal(beacons.length, 2, `两条公告应解析出 2 条，实际 ${beacons.length}`)

  const first = beacons[0]
  assert.equal(first.id, 'stzb-2026112415585801668898601NR', `id 不匹配，实际 ${first.id}`)
  assert.equal(first.title, '时代版11月25日例行更新预告', `title 不匹配，实际 ${first.title}`)
  assert.equal(
    first.url,
    'https://stbj.163.com/timeline/m2026112415585801668898601NR',
    `url 不匹配，实际 ${first.url}`
  )
  assert.equal(first.source, 'stzb', `source 应为 stzb，实际 ${first.source}`)
  assert.equal(first.score, 0, `score 应为 0，实际 ${first.score}`)
  assert.ok(
    !Number.isNaN(Date.parse(first.publishedAt)),
    `publishedAt 应可被 Date.parse 解析，实际 ${first.publishedAt}`
  )
})

test('createStzbSource：fetch 必须带 AbortSignal 超时，避免拖挂定时巡检', async () => {
  const calls: Call[] = []
  const source = createStzbSource(makeFakeFetch(calls), decodeUtf8)

  await source.collect()

  assert.equal(calls.length, 1, `只应发一次请求，实际 ${calls.length} 次`)
  const signal = calls[0].init?.signal
  assert.ok(signal instanceof AbortSignal, `fetch 第二参数应带 AbortSignal，实际 ${String(signal)}`)
})
