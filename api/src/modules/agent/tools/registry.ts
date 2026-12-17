import { createAddSourceTool } from './add-source.js'
import { createGetLatestTool } from './get-latest.js'
import { createMakeReportTool } from './make-report.js'
import { createRunSweepTool } from './run-sweep.js'
import type { AgentTool } from '../types.js'

// 顺序固定：add_source、run_sweep、get_latest、make_report
// 加新工具 = 往这个数组塞一项，循环层不动
const tools: AgentTool[] = [
  createAddSourceTool(),
  createRunSweepTool(),
  createGetLatestTool(),
  createMakeReportTool(),
]

export function getTools(): AgentTool[] {
  return [...tools]
}

// 给 LLM 的定义不带 execute：函数体不能发进 JSON schema
export function getToolDefinitions(): Array<Pick<AgentTool, 'name' | 'description' | 'inputSchema'>> {
  return tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }))
}

export async function executeTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  const tool = tools.find((candidate) => candidate.name === name)
  if (!tool) return { error: `unknown tool: ${name}` }

  return tool.execute(args)
}
