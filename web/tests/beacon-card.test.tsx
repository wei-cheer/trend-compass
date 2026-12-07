import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import BeaconCard, {
  REASON_PREVIEW_LEN,
  IMPORTANCE_LABEL,
  type BeaconCardProps,
} from '../src/BeaconCard.tsx'
import type { BeaconView } from '../src/beacon-filter.js'

const NOW = Date.parse('2026-12-07T12:00:00.000Z')

function view(
  id: string,
  title: string,
  source: string,
  score: number,
  matchedTerms: string[],
  publishedAt: string,
  importance?: 'urgent' | 'high' | 'medium' | 'low',
  relevance?: number
): BeaconView {
  return {
    id,
    title,
    url: `https://example.com/${id}`,
    source,
    score,
    publishedAt,
    matchedTerms,
    ...(importance !== undefined ? { importance } : {}),
    ...(relevance !== undefined ? { relevance } : {}),
  }
}

function props(overrides: Partial<BeaconCardProps> = {}): BeaconCardProps {
  return {
    view: view('default-id', '默认标题', 'hn', 10, ['AI'], '2026-12-07T10:00:00.000Z', 'high', 70),
    audit: { isReal: true, reason: '一个不算太长的短理由', degraded: false },
    auditModel: 'test-model',
    expanded: false,
    onToggle: () => {},
    nowMs: NOW,
    ...overrides,
  }
}

function render(p: BeaconCardProps): string {
  return renderToString(React.createElement(BeaconCard, p))
}

// ---------- 核心渲染骨架 ----------
test('SSR：最基本 .beacon-card 根元素和标题渲染', () => {
  const html = render(props())
  assert.ok(html.includes('beacon-card'), '应有 beacon-card 类名')
  assert.ok(html.includes('默认标题'), '标题应渲染')
  assert.ok(html.includes('href='), '应链接化')
})

// ---------- 展开 / 收起 与截断 ----------
test('expanded=false + 长理由（60 字）：截断前 40 字 + …，不渲染后半段', () => {
  const longReason = '这是一段专门用于测试卡片截断行为的超过四十字符的长理由文本后半部分完全独特不会撞UI文案abcdefghijklmn'
  // 自验：必须 > 40 字且 slice(40) 非空（后半段独特，不撞 UI 文案）
  assert.ok(longReason.length > 40, `长理由必须 > 40 字，实测 ${longReason.length}`)
  assert.ok(longReason.slice(40).length > 0, `后半段必须非空`)
  const html = render(props({
    view: view('c1', 'HN 项', 'hn', 12, ['AI'], '2026-12-07T10:00:00.000Z', 'urgent', 85),
    audit: { isReal: true, reason: longReason, degraded: false },
    expanded: false,
  }))

  const shown = longReason.slice(0, REASON_PREVIEW_LEN) + '…'
  assert.ok(html.includes(shown), `应出现前 40 字 + …`)
  assert.ok(!html.includes(longReason.slice(40)), `后半段应被截断，不出现原文`)
  assert.ok(html.includes('展开'), '截断时应有"展开"按钮')
  assert.ok(!html.includes('收起'), '此时没有"收起"')
  assert.ok(html.includes('beacon-card__toggle'), '应有 toggle 按钮类名')
})

test('expanded=true + 长理由（60 字）：渲染完整 60 字，按钮文案变"收起"', () => {
  const longReason = '这是一段专门用于测试卡片截断行为的超过四十字符的长理由文本后半部分完全独特不会撞UI文案abcdefghijklmn'
  const html = render(props({
    view: view('c2', 'HN 项', 'hn', 12, ['AI'], '2026-12-07T10:00:00.000Z', 'urgent', 85),
    audit: { isReal: true, reason: longReason, degraded: false },
    expanded: true,
  }))

  assert.ok(html.includes(longReason), `展开时完整理由应出现`)
  assert.ok(html.includes('收起'), '展开时按钮文案应是"收起"')
})

test('reason 长 20 字（<= 40）：不出现 .beacon-card__toggle 按钮', () => {
  const shortReason = '只有20字的短理由哦'
  const html = render(props({
    view: view('c3', 'HN 项', 'hn', 12, ['AI'], '2026-12-07T10:00:00.000Z', 'urgent', 85),
    audit: { isReal: true, reason: shortReason },
    expanded: false,
  }))

  assert.ok(!html.includes('beacon-card__toggle'), `短理由不应有 toggle 按钮`)
  assert.ok(!html.includes('展开'), '不应有"展开"按钮文案')
  assert.ok(!html.includes('收起'), '不应有"收起"按钮文案')
})

// ---------- 热度 score > 0 才渲染 ----------
test('score=12 → 出现"热度 12"文案', () => {
  const html = render(props({
    view: view('hn-hot', '热点', 'hn', 12, ['AI'], '2026-12-07T10:00:00.000Z'),
  }))
  assert.ok(html.includes('热度 12'), 'score=12 应出现热度')
})

test('score=0 → 不出现"热度"字样（stzb 源硬编码 0 的情况）', () => {
  const html = render(props({
    view: view('stzb-zero', '公告', 'stzb', 0, ['率土之滨'], '2026-12-07T10:00:00.000Z'),
  }))
  assert.ok(!html.includes('热度'), `score=0 不应渲染热度标签`)
})

// ---------- importance 徽章 ----------
test("importance='urgent' → 出现'重要：紧急'徽章", () => {
  const html = render(props({
    view: view('c5', '项', 'hn', 10, ['AI'], '2026-12-07T10:00:00.000Z', 'urgent', 80),
  }))
  assert.ok(html.includes('重要：紧急'), '应出现"重要：紧急"')
  assert.ok(html.includes('beacon-badge'), '应有 beacon-badge 类')
  assert.ok(html.includes('beacon-badge--urgent'), '应有 urgent 修饰类')
})

test('无 importance → 不出现"重要："字样', () => {
  const html = render(props({
    view: view('stzb-no-importance', '公告', 'stzb', 0, ['率土之滨'], '2026-12-07T10:00:00.000Z'),
  }))
  assert.ok(!html.includes('重要：'), '无 importance 不应渲染')
})

// ---------- relevance 徽章 ----------
test('relevance=85 → 出现"相关度：85"', () => {
  const html = render(props({
    view: view('c6', '项', 'hn', 10, ['AI'], '2026-12-07T10:00:00.000Z', 'high', 85),
  }))
  assert.ok(html.includes('相关度：85'), '应出现相关度')
  assert.ok(html.includes('beacon-badge--relevance'), '应有 relevance 修饰类')
})

// ---------- 多个 importance 档位 ----------
test('importance 四档 urgent/high/medium/low 各自对应正确中文标签', () => {
  for (const [level, label] of Object.entries(IMPORTANCE_LABEL) as Array<[keyof typeof IMPORTANCE_LABEL, string]>) {
    const html = render(props({
      view: view(level, '项', 'hn', 10, ['AI'], '2026-12-07T10:00:00.000Z', level, 50),
    }))
    assert.ok(html.includes(`重要：${label}`), `${level} 应出现"重要：${label}"`)
  }
})

// ---------- verdict ----------
test('audit 存在且 degraded=false + isReal=true → "AI 判定：真实"', () => {
  const html = render(props({
    view: view('c7', '项', 'hn', 10, ['AI'], '2026-12-07T10:00:00.000Z', 'high', 80),
    audit: { isReal: true, reason: '真实内容', degraded: false },
  }))
  assert.ok(html.includes('AI 判定：真实'), '应显"AI 判定：真实"')
  assert.ok(html.includes('beacon-card__verdict'), '应有 verdict 类')
})

test('audit degraded=true → "AI 判定：未判定"且带 --degraded 修饰类', () => {
  const html = render(props({
    view: view('c8', '项', 'hn', 10, ['AI'], '2026-12-07T10:00:00.000Z', 'medium', 30),
    audit: { isReal: false, reason: '降级', degraded: true },
  }))
  assert.ok(html.includes('AI 判定：未判定'), '降级时应显"未判定"')
  assert.ok(html.includes('beacon-card__verdict--degraded'), '应有 --degraded 修饰')
})

test('audit isReal=false + degraded=false → "AI 判定：存疑"且带 --warn 修饰', () => {
  const html = render(props({
    view: view('c9', '项', 'hn', 10, ['AI'], '2026-12-07T10:00:00.000Z', 'medium', 30),
    audit: { isReal: false, reason: '存疑', degraded: false },
  }))
  assert.ok(html.includes('AI 判定：存疑'), '应显"AI 判定：存疑"')
  assert.ok(html.includes('beacon-card__verdict--warn'), '应有 --warn 修饰')
})

test('audit 缺失（undefined）→ 不渲染徽章行、不渲染理由、不渲染模型标记', () => {
  const html = render(props({
    view: view('no-audit', '项', 'hn', 10, ['AI'], '2026-12-07T10:00:00.000Z'),
    audit: undefined,
  }))
  assert.ok(!html.includes('AI 判定'), '无 audit 不应出现 AI 判定徽章')
  assert.ok(!html.includes('beacon-card__audit'), '无 audit 不应渲染 audit 区块')
  assert.ok(!html.includes('本次模型'), '无 audit 不应出现模型标记')
})

// ---------- 时间渲染 ----------
test('时间：出现相对时间文案（如"2 小时前"字样），且 title 属性含年份 2026', () => {
  const html = render(props({
    view: view('c10', '项', 'hn', 10, ['AI'], '2026-12-07T10:00:00.000Z'),
    nowMs: NOW,
  }))
  // 精确断言：10:00Z 距 NOW(12:00Z) = 2 小时
  assert.ok(html.includes('2 小时前'), '应显"2 小时前"')
  assert.ok(html.includes('beacon-card__time'), '应有时间容器类')
  // 必须是 title 属性里的 2026，不是 dateTime 属性（防止实现漏写 title 也过）
  assert.match(html, /title="[^"]*2026/, 'title 属性必须含 2026 年')
})

// ---------- REASON_PREVIEW_LEN 常量 ----------
test('REASON_PREVIEW_LEN 导出且值为 40', () => {
  assert.equal(REASON_PREVIEW_LEN, 40)
})

// ---------- badges 整行三选一都空时不渲染 ----------
test('importance / relevance / audit 三全缺 → badges 整行不渲染', () => {
  const html = render(props({
    view: view('minimal', '项', 'hn', 10, ['AI'], '2026-12-07T10:00:00.000Z'),
    audit: undefined,
  }))
  assert.ok(!html.includes('beacon-card__badges'), '三者全无时 badges 应整体不渲染')
})

// ---------- source / score / time 顺序 ----------
test('meta 行 source 文本出现；score 有值时热度紧随其后', () => {
  const html = render(props({
    view: view('c11', '项', 'hn', 15, ['AI'], '2026-12-07T10:00:00.000Z'),
  }))
  assert.ok(html.includes('hn'), '应有 source')
  assert.ok(html.includes('热度 15'), '应有热度')
})
