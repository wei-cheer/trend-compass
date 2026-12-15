import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_SOURCE_CONFIGS, type SourceConfig } from './source-config.js'

// src/modules/beacon → api/data/sources.json（与 sweep 历史文件同一层 data 目录）
export const DEFAULT_SOURCE_CONFIG_PATH = fileURLToPath(new URL('../../../data/sources.json', import.meta.url))

// 文件里存的是一层壳：留出升级空间，配置本体仍是 SourceConfig[]
function pickConfigs(parsed: unknown): SourceConfig[] | null {
  if (Array.isArray(parsed)) return parsed as SourceConfig[]
  if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { configs?: unknown }).configs)) {
    return (parsed as { configs: SourceConfig[] }).configs
  }
  return null
}

// 返回副本：调用方改了也不会污染 DEFAULT_SOURCE_CONFIGS 这份模块级常量
function cloneDefaults(): SourceConfig[] {
  return DEFAULT_SOURCE_CONFIGS.map((config) => ({ ...config }))
}

// 只读：缺文件 / 坏 JSON 都回内置默认，不建文件、不改写原文件
export async function loadSourceConfigs(filePath: string = DEFAULT_SOURCE_CONFIG_PATH): Promise<SourceConfig[]> {
  let raw: string
  try {
    raw = await readFile(filePath, 'utf8')
  } catch (error) {
    if ((error as { code?: string }).code !== 'ENOENT') {
      console.warn(`[beacon] 配置读取失败，回内置默认：${filePath}`, error)
    }
    return cloneDefaults()
  }

  try {
    const configs = pickConfigs(JSON.parse(raw) as unknown)
    if (!configs) {
      console.warn(`[beacon] 配置文件结构异常，回内置默认：${filePath}`)
      return cloneDefaults()
    }
    return configs
  } catch (error) {
    console.warn(`[beacon] 配置文件解析失败，回内置默认：${filePath}`, error)
    return cloneDefaults()
  }
}

// 原子写：先写 sources.json.tmp，再 rename 覆盖目标文件，避免读到半份配置
export async function saveSourceConfigs(
  configs: SourceConfig[],
  filePath: string = DEFAULT_SOURCE_CONFIG_PATH
): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })

  const tmpPath = `${filePath}.tmp`
  await writeFile(tmpPath, JSON.stringify({ version: 1, configs }, null, 2), 'utf8')
  await rename(tmpPath, filePath)
}
