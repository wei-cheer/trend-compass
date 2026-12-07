import test from 'node:test'
import assert from 'node:assert/strict'
import { formatReport } from '../scripts/format.mjs'

const baseResult = {
  mode: 'api',
  fetchedAt: '2026-11-26T15:00:00.000Z',
  keyword: '率土之滨',
  beacons: [
    {
      id: 'hn-1',
      title: 'Why the Future Does Not Need Us',
      url: 'https://example.com/1',
      source: 'hackernews',
      score: 12,
      publishedAt: '2026-11-26T14:00:00.000Z',
    },
  ],
  matches: [{ beaconId: 'hn-1', matchedTerms: ['率土之滨'] }],
  audits: [
    { beaconId: 'hn-1', matchedTerms: ['率土之滨'], isReal: true, reason: '真实相关', degraded: false },
  ],
  model: 'Qwen/Qwen2.5-7B-Instruct',
  status: 'ok',
}

test('API 模式：报告含标题、时间、来源、命中词与 AI 判定段', () => {
  const md = formatReport(baseResult)

  assert.match(md, /烽火 · 热点罗盘报告/, `应有报告标题，实际：${md.slice(0, 80)}`)
  assert.match(md, /生成时间：/, '应有生成时间')
  assert.match(md, /数据来源：后端快照/, 'API 模式应标注来源为后端快照')
  assert.match(md, /筛选关键词：率土之滨/, '有关键词时应回显')
  assert.match(md, /Why the Future Does Not Need Us/, '应列出热点标题')
  assert.match(md, /命中：率土之滨/, '应展示命中词')
  assert.match(md, /AI 判定：真实/, 'API 模式应有 AI 判定段')
  assert.match(md, /真实相关/, '应带判定理由')
  assert.match(md, /Qwen\/Qwen2\.5-7B-Instruct/, '应标注本次模型')
})

test('fallback 模式：标注未接后端，无 AI 判定段，也不崩', () => {
  const md = formatReport({
    ...baseResult,
    mode: 'fallback',
    audits: [],
    model: null,
    status: 'degraded',
    keyword: '',
    // 契约要求：fallback 结果必须带 sources；这里只抓了 HackerNews
    sources: ['hackernews'],
  })

  assert.match(md, /未接后端/, '应说明走的是本地降级路径')
  assert.match(md, /HackerNews/, '应点明数据来自 HackerNews')
  assert.doesNotMatch(md, /AI 判定：/, '没有审核时不应出现 AI 判定段')
  assert.doesNotMatch(md, /筛选关键词：/, '无关键词时不应出现关键词行')
  assert.match(md, /Why the Future Does Not Need Us/, '仍应列出热点')
})

test('空结果：给出可读提示，不抛错', () => {
  const md = formatReport({
    mode: 'fallback',
    fetchedAt: '2026-11-26T15:00:00.000Z',
    keyword: '',
    beacons: [],
    matches: [],
    audits: [],
    model: null,
    status: 'degraded',
  })

  assert.equal(typeof md, 'string')
  assert.match(md, /暂无热点数据/, '空结果应明确说明')
  assert.match(md, /生成时间：/, '空结果仍应有生成时间')
})

test('Markdown 结构：标题层级与来源/热度/时间行齐全', () => {
  const md = formatReport(baseResult)
  const lines = md.split('\n')

  assert.ok(lines[0]?.startsWith('# '), '首行应是一级标题')
  assert.ok(lines.some((line) => line === '## Why the Future Does Not Need Us'), '每条热点应为二级标题')
  assert.ok(lines.some((line) => /来源：hackernews/.test(line)), '应有来源行')
  assert.ok(lines.some((line) => /热度：12/.test(line)), '应有热度行')
  assert.ok(lines.some((line) => /时间：/.test(line)), '应有时间行')
})
