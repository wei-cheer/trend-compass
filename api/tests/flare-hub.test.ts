import test from 'node:test'
import assert from 'node:assert/strict'
import { createFlareHub } from '../src/modules/flare/hub.js'
import type { FlareFrame } from '../src/modules/flare/types.js'
import type { SweepSnapshot } from '../src/modules/sweep/types.js'

function makeRes() {
  const written: string[] = []
  let closeCb: (() => void) | null = null
  let shouldThrow = false

  return {
    written,
    setThrow(value: boolean) {
      shouldThrow = value
    },
    fireClose() {
      closeCb?.()
    },
    res: {
      write(chunk: string) {
        if (shouldThrow) throw new Error('write failed')
        written.push(chunk)
        return true
      },
      on(_event: 'close', cb: () => void) {
        closeCb = cb
      },
    },
  }
}

function frames(written: string[]): FlareFrame[] {
  return written
    .filter((chunk) => chunk.startsWith('data: '))
    .map((chunk) => JSON.parse(chunk.slice('data: '.length).trim()) as FlareFrame)
}

function makeSnapshot(beaconIds: string[], term = 'AI', audits: SweepSnapshot['audits'] = []): SweepSnapshot {
  return {
    sweptAt: '2026-11-26T10:00:00.000Z',
    beacons: beaconIds.map((id, index) => ({
      id,
      title: `Story ${id}`,
      url: `https://example.com/${id}`,
      source: 'fake',
      score: 10 - index,
      publishedAt: '2026-11-26T09:00:00.000Z',
    })),
    matches: beaconIds.map((id) => ({ beaconId: id, matchedTerms: [term] })),
    audits,
    model: 'fake-model',
    status: 'ok',
  }
}

test('首次 publish 只建基线不广播，同批再巡检安静，新词才推并带 AI 判定', (t) => {
  const hub = createFlareHub({ now: () => '2026-11-26T11:00:00.000Z' })
  const sub = makeRes()
  hub.subscribe(sub.res)
  t.after(() => sub.fireClose())

  const first = makeSnapshot(['hn-1'], 'AI')
  hub.publish(first)
  assert.deepEqual(hub.recent(), [], '首次 publish 只建基线，recent 应为空')
  assert.equal(
    frames(sub.written).filter((frame) => frame.type === 'flare').length,
    0,
    '首次 publish 不应广播 flare 帧'
  )

  hub.publish(makeSnapshot(['hn-1'], 'AI'))
  assert.deepEqual(hub.recent(), [], '同一批命中再巡检不应产生急报')

  hub.publish(makeSnapshot(['hn-9'], 'LLM'))

  const recent = hub.recent()
  assert.equal(recent.length, 1, '只有新键才产生一条急报')
  const event = recent[0]
  assert.equal(event?.beaconId, 'hn-9', '急报应指向新增键的热点')
  assert.deepEqual(event?.matchedTerms, ['LLM'], '应带本次新命中的词')
  assert.equal(event?.title, 'Story hn-9', '标题应来自快照 beacons')
  assert.equal(event?.url, 'https://example.com/hn-9', '链接应来自快照 beacons')
  assert.equal(event?.sweptAt, '2026-11-26T10:00:00.000Z', '应记录来源快照时间')
  assert.equal(event?.at, '2026-11-26T11:00:00.000Z', 'at 应使用注入的时钟')
  assert.equal(event?.verdict, null, '没有对应审核结果时 verdict 应为 null')

  hub.publish(
    makeSnapshot(['hn-10'], 'LLM', [
      { beaconId: 'hn-10', matchedTerms: ['LLM'], isReal: true, reason: '相关', degraded: false },
    ])
  )
  const withVerdict = hub.recent()[1]
  assert.deepEqual(
    withVerdict?.verdict,
    { isReal: true, reason: '相关', degraded: false },
    '快照里有对应审核结果时应带 verdict'
  )

  const flareFrames = frames(sub.written).filter((frame) => frame.type === 'flare')
  assert.equal(flareFrames.length, 2, '订阅者应收到两帧实时急报')
})

test('recent 上限 10、订阅先 ready 再 recent、心跳 : ping、close 后清理连接与定时器', () => {
  const intervals: Array<{ cb: () => void; ms: number }> = []
  const cleared: unknown[] = []
  const hub = createFlareHub({
    now: () => '2026-11-26T12:00:00.000Z',
    setIntervalFn: ((cb: () => void, ms: number) => {
      intervals.push({ cb, ms })
      return 7 as unknown as NodeJS.Timeout
    }) as unknown as typeof setInterval,
    clearIntervalFn: ((handle: unknown) => {
      cleared.push(handle)
    }) as unknown as typeof clearInterval,
  })

  const sub = makeRes()
  hub.subscribe(sub.res)

  const firstFrames = frames(sub.written)
  assert.deepEqual(firstFrames[0], { type: 'ready' }, '订阅后第一帧应为 ready')
  assert.deepEqual(firstFrames[1], { type: 'recent', events: [] }, '第二帧应为空 recent')
  assert.equal(hub.subscriberCount(), 1, '订阅后连接数应为 1')

  hub.publish(makeSnapshot(['seed']))
  for (let i = 0; i < 12; i += 1) {
    hub.publish(makeSnapshot([`b-${i}`], `T${i}`))
  }
  assert.equal(hub.recent().length, 10, 'recent 最多保留 10 条')

  const pingTimer = intervals.at(-1)
  assert.equal(pingTimer?.ms, 25000, '心跳间隔应为 25000ms')
  pingTimer?.cb()
  assert.ok(sub.written.some((chunk) => chunk === ': ping\n\n'), '心跳应写 SSE 注释帧')

  sub.fireClose()
  assert.equal(hub.subscriberCount(), 0, 'close 后应移除订阅')
  assert.deepEqual(cleared, [7], 'close 后应清理心跳定时器')
})

test('单个连接写失败自动移除，不影响其他连接', (t) => {
  const hub = createFlareHub({ now: () => '2026-11-26T13:00:00.000Z' })
  const healthy = makeRes()
  const broken = makeRes()
  hub.subscribe(healthy.res)
  hub.subscribe(broken.res)
  t.after(() => {
    healthy.fireClose()
    broken.fireClose()
  })
  assert.equal(hub.subscriberCount(), 2, '两个订阅者都应在集合里')

  broken.setThrow(true)
  hub.publish(makeSnapshot(['seed']))
  // 只让 hn-new 是新键，seed 保持已见，避免一次 publish 产生两条急报
  hub.publish({
    ...makeSnapshot(['seed', 'hn-new']),
    matches: [
      { beaconId: 'seed', matchedTerms: ['AI'] },
      { beaconId: 'hn-new', matchedTerms: ['Fresh'] },
    ],
  })

  assert.equal(hub.subscriberCount(), 1, '写失败的连接应被移除')
  const flareFrames = frames(healthy.written).filter((frame) => frame.type === 'flare')
  assert.equal(flareFrames.length, 1, '健康连接仍应收到急报')
})
