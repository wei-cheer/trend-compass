import test from 'node:test'
import assert from 'node:assert/strict'
import { getToolDefinitions, executeTool } from '../src/modules/agent/tools/registry.js'
import { createAddSourceTool } from '../src/modules/agent/tools/add-source.js'
import { createGetLatestTool } from '../src/modules/agent/tools/get-latest.js'
import { createMakeReportTool } from '../src/modules/agent/tools/make-report.js'
import { createRunSweepTool } from '../src/modules/agent/tools/run-sweep.js'
import type { SourceConfig } from '../src/modules/beacon/source-config.js'
import type { Beacon } from '../src/modules/beacon/types.js'
import type { SweepSnapshot } from '../src/modules/sweep/types.js'

const demoConfig: SourceConfig = {
  id: 'demo-list',
  name: '演示列表',
  kind: 'html-list',
  url: 'https://example.com/list',
  enabled: true,
  itemSelector: 'li.item',
  titleAttr: 'title',
  urlAttr: 'href',
  maxItems: 10,
}

const collectedBeacons: Beacon[] = [
  {
    id: 'demo-1',
    title: '示例热点一',
    url: 'https://example.com/a/1.html',
    source: 'demo',
    score: 0,
    publishedAt: '2026-12-17T00:00:00.000Z',
  },
  {
    id: 'demo-2',
    title: '示例热点二',
    url: 'https://example.com/a/2.html',
    source: 'demo',
    score: 0,
    publishedAt: '2026-12-16T00:00:00.000Z',
  },
]

const fakeSnapshot: SweepSnapshot = {
  sweptAt: '2026-12-17T02:00:00.000Z',
  beacons: [
    {
      id: 'hn-1',
      title: 'AI 芯片新进展',
      url: 'https://example.com/1',
      source: 'hackernews',
      score: 120,
      publishedAt: '2026-12-17T00:00:00.000Z',
    },
    {
      id: 'stzb-1',
      title: '率土之滨新赛季公告',
      url: 'https://example.com/2',
      source: 'stzb',
      score: 0,
      publishedAt: '2026-12-16T00:00:00.000Z',
    },
  ],
  matches: [{ beaconId: 'stzb-1', matchedTerms: ['率土', '赛季'] }],
  audits: [],
  model: 'test-model',
  status: 'ok',
}

test('14. getToolDefinitions() 返回 4 个工具，顺序与 schema 齐全，且不带 execute', () => {
  const definitions = getToolDefinitions()

  assert.equal(definitions.length, 4, `应有 4 个工具定义，实际 ${definitions.length}`)
  assert.deepEqual(
    definitions.map((definition) => definition.name),
    ['add_source', 'run_sweep', 'get_latest', 'make_report'],
    `工具顺序不对：${definitions.map((definition) => definition.name).join(',')}`
  )

  for (const definition of definitions) {
    assert.ok(definition.description.trim().length > 0, `${definition.name} 的 description 不应为空`)
    assert.equal(definition.inputSchema.type, 'object', `${definition.name} 的 inputSchema.type 应为 object`)
    assert.ok(
      Array.isArray(definition.inputSchema.required),
      `${definition.name} 的 inputSchema.required 应为数组`
    )
    assert.ok(!('execute' in definition), `${definition.name} 的定义不应带 execute 字段`)
  }

  const addSource = definitions.find((definition) => definition.name === 'add_source')
  assert.ok(addSource, '应能找到 add_source 定义')
  assert.ok(addSource.inputSchema.required.includes('url'), 'add_source 的 required 应含 url')
})

test('15. executeTool 未知工具名 → 返回含 unknown tool 的 error，不抛异常', async () => {
  const result = (await executeTool('not_a_tool', {})) as { error?: unknown }

  assert.ok(result && typeof result === 'object', `应返回对象，实际：${JSON.stringify(result)}`)
  assert.equal(typeof result.error, 'string', `应返回 error 字符串，实际：${JSON.stringify(result.error)}`)
  assert.ok(
    (result.error as string).includes('unknown tool'),
    `error 文本应包含 unknown tool，实际：${result.error}`
  )
})

test('16. get_latest 注入假快照 → 只返回摘要字段，不塞完整数组', async () => {
  const tool = createGetLatestTool(() => fakeSnapshot)
  const result = (await tool.execute({})) as {
    sweptAt?: string
    beaconCount?: number
    titles?: string[]
    topMatches?: string[]
    beacons?: unknown
    matches?: unknown
    audits?: unknown
  }

  assert.equal(result.beaconCount, 2, `beaconCount 应为 2，实际：${JSON.stringify(result.beaconCount)}`)
  assert.deepEqual(result.titles, ['AI 芯片新进展', '率土之滨新赛季公告'], `titles 不对：${JSON.stringify(result.titles)}`)
  assert.equal(result.sweptAt, fakeSnapshot.sweptAt, `sweptAt 应透传快照时间，实际：${result.sweptAt}`)
  assert.ok(
    Array.isArray(result.topMatches) && result.topMatches.includes('率土'),
    `topMatches 应含命中词「率土」，实际：${JSON.stringify(result.topMatches)}`
  )
  assert.equal('beacons' in result, false, '不应返回完整 beacons 数组')
  assert.equal('matches' in result, false, '不应返回完整 matches 数组')
  assert.equal('audits' in result, false, '不应返回完整 audits 数组')
})

test('17. make_report 注入同一假快照 → Markdown 含标题、条数与数据来源', async () => {
  const tool = createMakeReportTool(() => fakeSnapshot)
  const result = (await tool.execute({})) as { markdown?: string }

  assert.equal(typeof result.markdown, 'string', `markdown 应为字符串，实际：${typeof result.markdown}`)
  const markdown = result.markdown ?? ''
  assert.ok(markdown.includes('# 烽火 · 热点罗盘报告'), `应含报告标题，实际：${markdown}`)
  assert.ok(markdown.includes('共 2 条热点'), `应含「共 2 条热点」，实际：${markdown}`)
  assert.ok(markdown.includes('数据来源：后端快照'), `应含数据来源说明，实际：${markdown}`)
})

test('18. add_source 成功路径：闸门通过后写库一次，配置随结果回传', async () => {
  let saves = 0
  let savedConfigs: SourceConfig[] | null = null

  const tool = createAddSourceTool({
    generate: async () => ({ config: demoConfig, reasons: [] }),
    collect: async () => collectedBeacons,
    loadConfigs: async () => [],
    saveConfigs: async (configs) => {
      saves += 1
      savedConfigs = configs
    },
  })

  const result = (await tool.execute({ url: demoConfig.url })) as {
    saved?: boolean
    config?: SourceConfig
    sample?: Beacon[]
    reasons?: string[]
  }

  assert.equal(result.saved, true, `应保存成功，实际：${JSON.stringify(result)}`)
  assert.deepEqual(result.config, demoConfig, `应回传生成的配置，实际：${JSON.stringify(result.config)}`)
  assert.equal(saves, 1, `saveConfigs 应恰好调用 1 次，实际 ${saves} 次`)

  const persisted = (savedConfigs ?? []) as SourceConfig[]
  assert.ok(
    persisted.some((config) => config.id === demoConfig.id),
    `写入的配置里应包含新配置，实际：${JSON.stringify(persisted)}`
  )
})

test('19. add_source 失败路径：三种情况都 saved:false + reasons 非空 + 不写库', async () => {
  // ① 试抓为空
  let generateCalls = 0
  let collectCalls = 0
  let saveCalls = 0
  const emptyCollectTool = createAddSourceTool({
    generate: async () => {
      generateCalls += 1
      return { config: demoConfig, reasons: [] }
    },
    collect: async () => {
      collectCalls += 1
      return []
    },
    loadConfigs: async () => [],
    saveConfigs: async () => {
      saveCalls += 1
    },
  })

  const emptyResult = (await emptyCollectTool.execute({ url: demoConfig.url })) as {
    saved?: boolean
    reasons?: string[]
  }

  assert.equal(generateCalls, 1, `① 生成器应被调用 1 次，实际 ${generateCalls} 次`)
  assert.equal(collectCalls, 1, `① 试抓应被调用 1 次，实际 ${collectCalls} 次`)
  assert.equal(emptyResult.saved, false, `① 试抓为空应 saved:false，实际：${JSON.stringify(emptyResult)}`)
  assert.ok(
    Array.isArray(emptyResult.reasons) && emptyResult.reasons.length > 0,
    `① reasons 应非空，实际：${JSON.stringify(emptyResult.reasons)}`
  )
  assert.equal(saveCalls, 0, `① 失败时不应写库，实际写了 ${saveCalls} 次`)

  // ② 生成器返回 null
  let generateFailCalls = 0
  let saveAfterGenerateFail = 0
  const generateFailTool = createAddSourceTool({
    generate: async () => {
      generateFailCalls += 1
      return { config: null, reasons: ['页面里找不到列表结构'] }
    },
    collect: async () => collectedBeacons,
    loadConfigs: async () => [],
    saveConfigs: async () => {
      saveAfterGenerateFail += 1
    },
  })

  const generateFailResult = (await generateFailTool.execute({ url: demoConfig.url })) as {
    saved?: boolean
    reasons?: string[]
  }

  assert.equal(generateFailCalls, 1, `② 生成器应被调用 1 次，实际 ${generateFailCalls} 次`)
  assert.equal(generateFailResult.saved, false, `② 生成失败应 saved:false，实际：${JSON.stringify(generateFailResult)}`)
  assert.ok(
    Array.isArray(generateFailResult.reasons) && generateFailResult.reasons.length > 0,
    `② reasons 应非空，实际：${JSON.stringify(generateFailResult.reasons)}`
  )
  assert.equal(saveAfterGenerateFail, 0, `② 失败时不应写库，实际写了 ${saveAfterGenerateFail} 次`)

  // ③ 现有配置里已有同 id
  let collectForDuplicate = 0
  let saveForDuplicate = 0
  const duplicateTool = createAddSourceTool({
    generate: async () => ({ config: demoConfig, reasons: [] }),
    collect: async () => {
      collectForDuplicate += 1
      return collectedBeacons
    },
    loadConfigs: async () => [{ ...demoConfig }],
    saveConfigs: async () => {
      saveForDuplicate += 1
    },
  })

  const duplicateResult = (await duplicateTool.execute({ url: demoConfig.url })) as {
    saved?: boolean
    reasons?: string[]
  }

  assert.equal(collectForDuplicate, 1, `③ 试抓应被调用 1 次，实际 ${collectForDuplicate} 次`)
  assert.equal(duplicateResult.saved, false, `③ id 重复应 saved:false，实际：${JSON.stringify(duplicateResult)}`)
  assert.ok(
    Array.isArray(duplicateResult.reasons) && duplicateResult.reasons.length > 0,
    `③ reasons 应非空，实际：${JSON.stringify(duplicateResult.reasons)}`
  )
  assert.equal(saveForDuplicate, 0, `③ id 重复时不应写库，实际写了 ${saveForDuplicate} 次`)
})

test('20. run_sweep 三分支：runner 未就绪 / busy / 成功，返回值都带 ok 且不抛', async () => {
  // 完整假快照：避开与文件顶部 fakeSnapshot 重名，也不靠 as never 绕过类型
  const sweepSnapshot: SweepSnapshot = {
    sweptAt: '2026-12-21T02:00:00.000Z',
    beacons: [collectedBeacons[0], collectedBeacons[1], collectedBeacons[0]],
    matches: [{ beaconId: 'stzb-1', matchedTerms: ['率土'] }],
    audits: [],
    model: 'test-model',
    status: 'ok',
  }

  const notReady = createRunSweepTool(() => null)
  const notReadyResult = (await notReady.execute({})) as { ok?: boolean; reasons?: string[] }
  assert.equal(notReadyResult.ok, false, 'runner 未就绪应 ok:false')
  assert.ok(Array.isArray(notReadyResult.reasons) && notReadyResult.reasons.length > 0, '未就绪应给原因')

  const busy = createRunSweepTool(() => ({
    isRunning: () => true,
    run: async () => sweepSnapshot,
  }))
  const busyResult = (await busy.execute({})) as { ok?: boolean; busy?: boolean }
  assert.equal(busyResult.ok, false, 'busy 应 ok:false')
  assert.equal(busyResult.busy, true, 'busy 应带 busy:true')

  let runs = 0
  const okTool = createRunSweepTool(() => ({
    isRunning: () => false,
    run: async () => {
      runs += 1
      return sweepSnapshot
    },
  }))
  const okResult = (await okTool.execute({})) as { ok?: boolean; beacons?: number; matches?: number }
  assert.equal(runs, 1, `成功分支应恰好 run 一次，实际 ${runs}`)
  assert.equal(okResult.ok, true, '成功应 ok:true')
  assert.equal(okResult.beacons, 3, 'beacons 应透传条数')
  assert.equal(okResult.matches, 1, 'matches 应透传条数')
})
