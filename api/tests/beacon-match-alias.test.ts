import test from 'node:test'
import assert from 'node:assert/strict'
import { matchBeacons } from '../src/modules/beaconmatch/matcher.js'
import type { Beacon } from '../src/modules/beacon/types.js'
import type { WatchTerm } from '../src/modules/watchterm/types.js'

function beacon(id: string, title: string): Beacon {
  return {
    id,
    title,
    url: `https://example.com/${id}`,
    source: 'fake',
    score: 1,
    publishedAt: '2026-11-25T00:00:00.000Z',
  }
}

// aliases 显式传 undefined 时对象里就没有该字段，用来覆盖「老数据无别名」的场景
function term(
  id: string,
  text: string,
  options: { aliases?: string[]; isActive?: boolean } = {}
): WatchTerm {
  const base = {
    id,
    text,
    category: 'outside' as const,
    isActive: options.isActive ?? true,
    createdAt: '2026-11-25T00:00:00.000Z',
  }
  return (options.aliases === undefined ? base : { ...base, aliases: options.aliases }) as WatchTerm
}

test('命中别名时 matchedTerms 返回原词 term.text，不返回别名本身', () => {
  const beacons = [beacon('stzb-1', '时代版11月25日例行更新预告')]
  const terms = [term('t1', '率土之滨', { aliases: ['时代版', '青春版'] })]

  assert.deepEqual(
    matchBeacons(beacons, terms),
    [{ beaconId: 'stzb-1', matchedTerms: ['率土之滨'] }],
    '命中别名应返回原词「率土之滨」，不能返回「时代版」'
  )
})

test('一个词命中多个别名时，原词只出现一次', () => {
  const beacons = [beacon('stzb-2', '时代版 & 青春版 双版本更新预告')]
  const terms = [term('t1', '率土之滨', { aliases: ['时代版', '青春版'] })]

  assert.deepEqual(
    matchBeacons(beacons, terms),
    [{ beaconId: 'stzb-2', matchedTerms: ['率土之滨'] }],
    '同时命中两个别名，原词也只能出现一次'
  )
})

test('停用词及其别名都不参与；没有 aliases 字段的老词不崩、仍按 text 命中', () => {
  const beacons = [
    beacon('stzb-3', '时代版11月25日例行更新预告'),
    beacon('stzb-4', '率土之滨 新赛季开服'),
    beacon('stzb-5', '官方公告：青春版上线'),
  ]
  const terms = [
    term('t-off', '率土之滨', { aliases: ['时代版'], isActive: false }),
    term('t-legacy', '率土之滨'),
    term('t-season', '征服赛季', { aliases: ['青春版'] }),
  ]

  assert.deepEqual(
    matchBeacons(beacons, terms),
    [
      { beaconId: 'stzb-3', matchedTerms: [] },
      { beaconId: 'stzb-4', matchedTerms: ['率土之滨'] },
      { beaconId: 'stzb-5', matchedTerms: ['征服赛季'] },
    ],
    '停用词的别名不应命中 stzb-3；无 aliases 字段的老词仍按 text 命中 stzb-4；启用词的别名应命中 stzb-5 且返回原词'
  )
})
