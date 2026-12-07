import test from 'node:test'
import assert from 'node:assert/strict'
import {
  STZB_MAX_ITEMS,
  decodeEntities,
  decodeGb2312,
  extractStzbId,
  normalizeStzbUrl,
  parseStzbDate,
  parseStzbHtml,
} from '../scripts/stzb.mjs'

// §5 指定 fixture，照抄
const FIXTURE = `
<ul>
  <li class="item"><a href="//stzb.163.com/timeline/m20261124001" title="11-24 新赛季开启公告"><p class="p-tit">11-24 新赛季开启公告</p></a></li>
  <li class="item"><a href="/notice/2026/11/20/abc_1.html" title="关于平衡性调整的说明"><p class="p-tit">11-20 关于平衡性调整的说明</p></a></li>
  <li class="item"><a href="/notice/2026/11/18/noid.html"><p class="p-tit">11-18 没有 title 属性</p></a></li>
  <li class="item"><a href="//stzb.163.com/timeline/m20261332002" title="脏日期"><p class="p-tit">13-32 脏日期</p></a></li>
</ul>
`

test('parseStzbHtml：只出 3 条（无 title 跳过），首条 title/url/source/publishedAt 正确', () => {
  const beacons = parseStzbHtml(FIXTURE, 2026)

  assert.equal(beacons.length, 3, '无 title 属性的那条应被跳过')
  assert.equal(beacons[0]?.title, '11-24 新赛季开启公告')
  assert.equal(beacons[0]?.url, 'https://stzb.163.com/timeline/m20261124001')
  assert.equal(beacons[0]?.source, 'stzb')
  assert.equal(beacons[0]?.publishedAt, '2026-11-24T00:00:00.000Z')
})

test('extractStzbId：timeline / notice / 兜底三种格式共 4 个断言', () => {
  assert.equal(extractStzbId('//stzb.163.com/timeline/m20261124001'), 'stzb-20261124001')
  assert.equal(extractStzbId('https://stzb.163.com/timeline/mABC123'), 'stzb-ABC123')
  assert.equal(extractStzbId('/notice/2026/11/20/abc_1.html'), 'stzb-abc_1')
  assert.equal(extractStzbId('/other/path.html'), 'stzb-otherpathhtml')
})

test('parseStzbDate：四种日期优先级（currentYear 传 2026）', () => {
  assert.equal(parseStzbDate('//stzb.163.com/timeline/m20261124001', '', 2026), '2026-11-24T00:00:00.000Z')
  assert.equal(parseStzbDate('/notice/2026/11/20/abc_1.html', '', 2026), '2026-11-20T00:00:00.000Z')
  assert.equal(parseStzbDate('/foo', '11-24 新赛季', 2026), '2026-11-24T00:00:00.000Z')
  assert.equal(parseStzbDate('/foo', '没有日期', 2026), '1970-01-01T00:00:00.000Z')
})

test('parseStzbDate：脏日期 m20261332002 落 epoch，且不抛', () => {
  assert.doesNotThrow(() =>
    parseStzbDate('//stzb.163.com/timeline/m20261332002', '', 2026)
  )
  assert.equal(parseStzbDate('//stzb.163.com/timeline/m20261332002', '', 2026), '1970-01-01T00:00:00.000Z')
})

test('normalizeStzbUrl：协议相对 / 绝对 / 站内相对三种', () => {
  assert.equal(normalizeStzbUrl('//stzb.163.com/a'), 'https://stzb.163.com/a')
  assert.equal(normalizeStzbUrl('https://stzb.163.com/a'), 'https://stzb.163.com/a')
  assert.equal(normalizeStzbUrl('/notice/a.html'), 'https://stzb.163.com/notice/a.html')
})

test('decodeEntities：五个实体解码 + 未知实体原样', () => {
  assert.equal(decodeEntities('&amp;&quot;&#39;&lt;&gt;&nbsp;'), '&"\'<>&nbsp;')
})

test('decodeGb2312：GBK 字节解出中文', () => {
  assert.equal(decodeGb2312(Buffer.from([0xd6, 0xd0, 0xce, 0xc4])), '中文')
})

test('parseStzbHtml：15 条 item 只出 STZB_MAX_ITEMS 条', () => {
  const items = Array.from({ length: 15 }, (_, i) => {
    const day = String(i + 1).padStart(2, '0')
    return `<li class="item"><a href="/notice/2026/11/${day}/n${i}.html" title="标题${i}"><p class="p-tit">11-24 标题${i}</p></a></li>`
  }).join('')

  assert.equal(parseStzbHtml(`<ul>${items}</ul>`, 2026).length, STZB_MAX_ITEMS)
})

test('parseStzbHtml：每一条都必须带非空绝对 url（不只首条）', () => {
  const beacons = parseStzbHtml(FIXTURE, 2026)

  assert.ok(beacons.length > 0, 'fixture 应至少解析出一条')
  for (const [index, beacon] of beacons.entries()) {
    assert.equal(typeof beacon.url, 'string', `第 ${index} 条 url 键不该缺失`)
    assert.ok(beacon.url.length > 0, `第 ${index} 条 url 不该为空串`)
    assert.match(beacon.url, /^https:\/\//, `第 ${index} 条 url 应是绝对地址，实际：${beacon.url}`)
  }
})
