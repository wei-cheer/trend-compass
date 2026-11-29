import test from 'node:test'
import assert from 'node:assert/strict'
import {
  extractStzbId,
  parseNoticeHtml,
  parseStzbDate,
} from '../src/modules/beacon/sources/stzb.js'

// 真实结构（方案 AI 2026-11-29 实测 stzb.163.com/notice/index.html），测试不碰外网
// 第二条是老格式 URL：协议相对 + 年份在路径里，这是本步最容易踩的坑
const SAMPLE_HTML = `
<ul class="list">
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
</ul>
`

function buildItem(href: string, title: string, pTit: string): string {
  return `<li class="item"><div class="item-inner"><a href="${href}" target="_blank" title="${title}"><span class="category">公告</span><p class="p-tit">${pTit}</p></a></div></li>`
}

test('parseNoticeHtml：解析出完整六字段，新旧两种 URL 格式各自取到 id 与日期', () => {
  const beacons = parseNoticeHtml(SAMPLE_HTML)

  assert.equal(beacons.length, 2, `样本 2 条公告应解析出 2 条，实际 ${beacons.length}`)

  const [newer, older] = beacons
  assert.ok(newer, '首条不应为空')
  assert.ok(older, '第二条不应为空')

  // 标题取 a[title]，不是 p-tit（p-tit 带 "11-24 " 日期前缀）
  assert.equal(newer.title, '时代版11月25日例行更新预告', `标题应取 title 属性，实际 ${newer.title}`)
  assert.equal(older.title, '《率土之滨》12月18日例行更新预告', `标题应取 title 属性，实际 ${older.title}`)

  // 新格式：timeline/m(YYYYMMDD…NR) 取整串
  assert.equal(
    newer.id,
    'stzb-2026112415585801668898601NR',
    `新格式 id 应取 timeline/m 括号内整串，实际 ${newer.id}`
  )
  assert.equal(
    newer.url,
    'https://stbj.163.com/timeline/m2026112415585801668898601NR',
    `已是 https 的 href 应原样保留，实际 ${newer.url}`
  )
  assert.equal(
    newer.publishedAt,
    '2026-11-24T00:00:00.000Z',
    `新格式日期应取 URL 里的 YYYYMMDD，实际 ${newer.publishedAt}`
  )

  // 老格式：协议相对 // → https://，id 取 xxxx_xxxx.html 里的片段
  assert.equal(older.id, 'stzb-20399_854825', `老格式 id 应取 20399_854825，实际 ${older.id}`)
  assert.equal(
    older.url,
    'https://stzb.163.com/notice/2019/12/17/20399_854825.html',
    `协议相对的 href 应补成 https://，实际 ${older.url}`
  )
  assert.equal(
    older.publishedAt,
    '2019-12-17T00:00:00.000Z',
    `老格式日期应取 URL 里的年/月/日，实际 ${older.publishedAt}`
  )

  // 固定字段
  for (const beacon of beacons) {
    assert.equal(beacon.source, 'stzb', `source 应固定 stzb，实际 ${beacon.source}`)
    assert.equal(beacon.score, 0, `官方公告没有热度分，score 应为 0，实际 ${beacon.score}`)
  }
})

test('parseNoticeHtml：title 里的 HTML 实体要还原', () => {
  const html = buildItem(
    'https://stzb.163.com/notice/2020/01/02/10001_1.html',
    'A &amp; B &quot;引号&quot; &#39;单引号&#39; &lt;尖括号&gt;',
    '01-02 实体测试'
  )

  const [beacon] = parseNoticeHtml(html)
  assert.ok(beacon, '应解析出 1 条')
  assert.equal(
    beacon.title,
    'A & B "引号" \'单引号\' <尖括号>',
    `实体应还原成原始字符，实际 ${beacon.title}`
  )
})

test('parseNoticeHtml：最多只取前 10 条', () => {
  const many = Array.from({ length: 12 }, (_, i) =>
    buildItem(
      `https://stzb.163.com/notice/2021/03/${String(i + 1).padStart(2, '0')}/2000${i}_1.html`,
      `第 ${i + 1} 条公告`,
      `03-${String(i + 1).padStart(2, '0')} 第 ${i + 1} 条公告`
    )
  ).join('')

  const beacons = parseNoticeHtml(many)
  assert.equal(beacons.length, 10, `12 条输入最多取 10 条，实际 ${beacons.length}`)
})

test('parseNoticeHtml：可重复调用，每次返回独立对象，不共享内部状态', () => {
  const first = parseNoticeHtml(SAMPLE_HTML)
  const second = parseNoticeHtml(SAMPLE_HTML)

  assert.equal(first.length, 2, `首次解析应有 2 条，实际 ${first.length}`)
  assert.deepEqual(second, first, '同一份 HTML 两次解析结果应完全一致')

  first[0].title = '被外部改过'
  const third = parseNoticeHtml(SAMPLE_HTML)
  assert.equal(third[0].title, '时代版11月25日例行更新预告', '外部改动不应影响下一次解析')
})

test('extractStzbId：新格式 / 老格式 / 兜底三条路径', () => {
  assert.equal(
    extractStzbId('https://stbj.163.com/timeline/m2026112415585801668898601NR'),
    'stzb-2026112415585801668898601NR',
    '新格式应取 timeline/m 括号内整串'
  )
  assert.equal(
    extractStzbId('//stzb.163.com/notice/2019/12/17/20399_854825.html'),
    'stzb-20399_854825',
    '老格式应取 notice/年/月/日 之后的文件名片段'
  )
  assert.equal(
    extractStzbId('https://stzb.163.com/notice/index.html?from=nav'),
    'stzb-httpsstzb163comnoticeindexhtmlfromnav',
    '两种格式都不匹配时应退化为 href 去掉非字母数字'
  )
})

test('parseStzbDate：URL 年/月/日 → p-tit 月日补当年 → 兜底 epoch', () => {
  assert.equal(
    parseStzbDate('https://stbj.163.com/timeline/m2026112415585801668898601NR', '11-24 时代版更新预告'),
    '2026-11-24T00:00:00.000Z',
    '新格式应优先取 URL 里的 YYYYMMDD，忽略 p-tit'
  )
  assert.equal(
    parseStzbDate('//stzb.163.com/notice/2019/12/17/20399_854825.html', '12-17 例行更新预告'),
    '2019-12-17T00:00:00.000Z',
    '老格式应取 URL 路径里的年/月/日'
  )

  const currentYear = new Date().getUTCFullYear()
  assert.equal(
    parseStzbDate('https://stzb.163.com/notice/detail', '11-24 时代版更新预告'),
    `${currentYear}-11-24T00:00:00.000Z`,
    `URL 无日期时应取 p-tit 的月日 + 当前年 ${currentYear}`
  )
  assert.equal(
    parseStzbDate('https://stzb.163.com/notice/detail', '没有日期'),
    new Date(0).toISOString(),
    '全部取不到时应兜底 epoch，不能是 Invalid Date'
  )
})
