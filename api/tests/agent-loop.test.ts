import test from 'node:test'
import assert from 'node:assert/strict'
import { runAgentLoop } from '../src/modules/agent/loop.js'
import type { AgentStep, AgentTool, LlmMessage, LlmTurn } from '../src/modules/agent/types.js'

function fakeTool(name: string, execute: AgentTool['execute']): AgentTool {
  return {
    name,
    description: `${name} 的测试替身`,
    inputSchema: { type: 'object', properties: {}, required: [] },
    execute,
  }
}

function toolMessagesOf(messages: LlmMessage[]): string[] {
  return messages.flatMap((message) => (message.role === 'tool' ? [message.content] : []))
}

test('1. 首轮即 finalAnswer：只调一次 llm，原样返回答案', async () => {
  let calls = 0
  const llm = async (): Promise<LlmTurn> => {
    calls += 1
    return { finalAnswer: '今天没什么特别重要的热点' }
  }

  const answer = await runAgentLoop('看看今天有什么热点', { llm, tools: [] })

  assert.equal(calls, 1, `llm 应只调 1 次，实际 ${calls} 次`)
  assert.equal(answer, '今天没什么特别重要的热点', `应原样返回 finalAnswer，实际：${answer}`)
})

test('2. 第一轮调 get_latest、第二轮给答案：工具执行一次，onStep 收到 tool-call + tool-result + answer', async () => {
  let executed = 0
  const tool = fakeTool('get_latest', async () => {
    executed += 1
    return { sweptAt: '2026-12-17T02:00:00.000Z', beaconCount: 3 }
  })

  const turns: LlmTurn[] = [
    { toolCalls: [{ id: 'call-1', name: 'get_latest', arguments: {} }] },
    { finalAnswer: '最近一轮有 3 条热点' },
  ]
  let round = 0
  const llm = async (): Promise<LlmTurn> => turns[Math.min(round++, turns.length - 1)]

  const steps: AgentStep[] = []
  const answer = await runAgentLoop('看看最新快照', {
    llm,
    tools: [tool],
    onStep: (step) => steps.push(step),
  })

  assert.equal(executed, 1, `get_latest 应执行 1 次，实际 ${executed} 次`)
  assert.equal(answer, '最近一轮有 3 条热点', `应返回第二轮答案，实际：${answer}`)
  assert.deepEqual(
    steps.map((step) => step.kind),
    ['tool-call', 'tool-result', 'answer'],
    `onStep 应依次收到 tool-call / tool-result / answer，实际：${JSON.stringify(steps)}`
  )
  assert.equal(steps[0].toolName, 'get_latest', `tool-call 帧应带工具名，实际：${steps[0].toolName}`)
})

test('3. 工具抛错不中断循环：错误进 messages，下一轮照常给答案', async () => {
  const tool = fakeTool('get_latest', async () => {
    throw new Error('快照读取失败')
  })

  const seen: LlmMessage[][] = []
  let round = 0
  const llm = async (messages: LlmMessage[]): Promise<LlmTurn> => {
    seen.push(messages.map((message) => ({ ...message })))
    round += 1
    if (round === 1) return { toolCalls: [{ id: 'call-1', name: 'get_latest', arguments: {} }] }
    return { finalAnswer: '工具失败了，但循环没有中断' }
  }

  const answer = await runAgentLoop('看看最新快照', { llm, tools: [tool] })

  assert.equal(answer, '工具失败了，但循环没有中断', `应返回第二轮答案，实际：${answer}`)
  assert.equal(seen.length, 2, `llm 应被调 2 次，实际 ${seen.length} 次`)

  const toolMessages = toolMessagesOf(seen[1] ?? [])
  assert.equal(toolMessages.length, 1, `第二轮应带 1 条工具结果消息，实际 ${toolMessages.length} 条`)
  assert.ok(
    toolMessages[0].includes('快照读取失败'),
    `工具错误应塞回 messages，实际：${toolMessages[0]}`
  )
})

test('4. LLM 编造工具名：不执行任何工具，返回 unknown tool 错误，循环能收敛', async () => {
  let executed = 0
  const tool = fakeTool('get_latest', async () => {
    executed += 1
    return {}
  })

  const seen: LlmMessage[][] = []
  let round = 0
  const llm = async (messages: LlmMessage[]): Promise<LlmTurn> => {
    seen.push(messages.map((message) => ({ ...message })))
    round += 1
    if (round === 1) return { toolCalls: [{ id: 'call-x', name: 'delete_everything', arguments: {} }] }
    return { finalAnswer: '这个工具不存在，我换个方式' }
  }

  const answer = await runAgentLoop('删掉所有数据', { llm, tools: [tool] })

  assert.equal(executed, 0, `白名单外的工具绝不能执行，实际执行 ${executed} 次`)
  assert.equal(answer, '这个工具不存在，我换个方式', `循环应收敛并返回答案，实际：${answer}`)

  const toolMessages = toolMessagesOf(seen[1] ?? [])
  assert.equal(toolMessages.length, 1, `第二轮应带 1 条工具错误消息，实际 ${toolMessages.length} 条`)
  assert.ok(
    toolMessages[0].includes('unknown tool'),
    `应返回 unknown tool 错误，实际：${toolMessages[0]}`
  )
})

test('5. 达到 maxRounds 仍无答案：触发总结兜底，返回非空字符串', async () => {
  const maxRounds = 2
  const tool = fakeTool('get_latest', async () => ({}))
  let calls = 0

  const llm = async (): Promise<LlmTurn> => {
    calls += 1
    if (calls <= maxRounds) {
      return { toolCalls: [{ id: `call-${calls}`, name: 'get_latest', arguments: {} }] }
    }
    return { finalAnswer: '轮数用尽，这是兜底总结' }
  }

  const answer = await runAgentLoop('一直查', { llm, tools: [tool], maxRounds })

  assert.equal(calls, maxRounds + 1, `应在 ${maxRounds} 轮后追加一次总结调用，实际共 ${calls} 次`)
  assert.ok(answer.length > 0, `兜底答案不应为空，实际：${JSON.stringify(answer)}`)
  assert.equal(answer, '轮数用尽，这是兜底总结', `应返回兜底那轮的 finalAnswer，实际：${answer}`)
})

test('6. 连续三轮工具调用：顺序正确，onStep 帧数 = 调用数 × 2 + 1', async () => {
  let executed = 0
  const tool = fakeTool('get_latest', async () => {
    executed += 1
    return { ok: true }
  })

  let calls = 0
  const llm = async (): Promise<LlmTurn> => {
    calls += 1
    if (calls <= 3) {
      return { toolCalls: [{ id: `call-${calls}`, name: 'get_latest', arguments: { round: calls } }] }
    }
    return { finalAnswer: '三轮后收敛' }
  }

  const steps: AgentStep[] = []
  const answer = await runAgentLoop('连查三轮', {
    llm,
    tools: [tool],
    onStep: (step) => steps.push(step),
  })

  assert.equal(executed, 3, `工具应执行 3 次，实际 ${executed} 次`)
  assert.equal(answer, '三轮后收敛', `应返回最终答案，实际：${answer}`)
  assert.equal(steps.length, 3 * 2 + 1, `onStep 帧数应为 7，实际 ${steps.length}`)
  assert.deepEqual(
    steps.map((step) => step.kind),
    ['tool-call', 'tool-result', 'tool-call', 'tool-result', 'tool-call', 'tool-result', 'answer'],
    `帧顺序不对：${JSON.stringify(steps.map((step) => step.kind))}`
  )
})

test('7. 空串 finalAnswer 不算答案：首轮空串、次轮真答案，应调两次 llm 且只 emit 一条非空答案', async () => {
  let calls = 0
  const llm = async (): Promise<LlmTurn> => {
    calls += 1
    return { finalAnswer: calls === 1 ? '   ' : '这才是答案' }
  }
  const steps: AgentStep[] = []
  const answer = await runAgentLoop('测试空串', { llm, tools: [], onStep: (step) => steps.push(step) })

  assert.equal(calls, 2, `空串不应提前结束，llm 应调 2 次，实际 ${calls} 次`)
  assert.equal(answer, '这才是答案', `应返回第二轮答案，实际：${JSON.stringify(answer)}`)
  assert.deepEqual(
    steps.map((step) => step.kind),
    ['answer'],
    `应只 emit 一条 answer，实际：${JSON.stringify(steps)}`
  )
  assert.ok(steps[0].text.trim().length > 0, `answer 帧不应是空串，实际：${JSON.stringify(steps[0].text)}`)
})

test('8. 空串 finalAnswer 带 toolCalls：不应吞掉工具，照常执行并收敛', async () => {
  let executed = 0
  const tool = fakeTool('get_latest', async () => {
    executed += 1
    return { beaconCount: 2 }
  })
  let calls = 0
  const llm = async (): Promise<LlmTurn> => {
    calls += 1
    if (calls === 1) {
      return { finalAnswer: '', toolCalls: [{ id: 'call-1', name: 'get_latest', arguments: {} }] }
    }
    return { finalAnswer: '工具后答案' }
  }
  const steps: AgentStep[] = []
  const answer = await runAgentLoop('空串带工具', {
    llm,
    tools: [tool],
    onStep: (step) => steps.push(step),
  })

  assert.equal(executed, 1, `工具应执行 1 次，实际 ${executed} 次`)
  assert.equal(answer, '工具后答案', `应返回工具后的答案，实际：${JSON.stringify(answer)}`)
  assert.deepEqual(
    steps.map((step) => step.kind),
    ['tool-call', 'tool-result', 'answer'],
    `帧序应为 tool-call/tool-result/answer，实际：${JSON.stringify(steps)}`
  )
})
