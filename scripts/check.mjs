import { spawnSync } from 'node:child_process'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 一键闸门：三端类型检查 + 测试，零依赖（风格对齐 ensure-token.mjs）。
// 用法：node scripts/check.mjs
// 注意：web 有 2 条契约测试需要后端 3001 在跑，否则假红；脚本会先探测并提示。
// api 的 tsconfig 没有 noEmit，这里命令行显式加 --noEmit，只查类型不写 dist。

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const apiDir = path.join(root, 'api')
const webDir = path.join(root, 'web')
const skillDir = path.join(root, 'skills', 'trend-compass')
const results = []

function run(name, cmd, args, cwd, { capture = false } = {}) {
  process.stdout.write(`\n[check] ${name} :: ${cmd} ${args.join(' ')}\n`)
  const opts = {
    cwd,
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    maxBuffer: 16 * 1024 * 1024,
    encoding: 'utf8',
  }
  // Windows 下 npm/npx 是 .cmd，必须经 shell；整串命令传入避免 DEP0190 警告。
  // 参数全部是本文件内的静态常量，无外部输入拼接。node.exe 直接 spawn。
  const r =
    cmd === 'node'
      ? spawnSync(cmd, args, opts)
      : spawnSync(`${cmd} ${args.join(' ')}`, { ...opts, shell: true })
  let counts = null
  if (capture && r.stdout) {
    process.stdout.write(r.stdout)
    const pick = (key) => {
      const m = r.stdout.match(new RegExp(`^(?:#|\\u2139)\\s+${key}\\s+(\\d+)`, 'm'))
      return m ? Number(m[1]) : null
    }
    counts = { tests: pick('tests'), pass: pick('pass'), fail: pick('fail') }
  }
  results.push({
    name,
    exit: r.status ?? 1,
    counts,
    error: r.error ? String(r.error) : null,
  })
}

// 探测后端 3001 是否在监听（TCP 连接即可，不发请求）
function probeBackend(port = 3001, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const sock = net.connect({ port, host: '127.0.0.1' })
    const done = (ok) => {
      sock.destroy()
      resolve(ok)
    }
    sock.setTimeout(timeoutMs, () => done(false))
    sock.once('connect', () => done(true))
    sock.once('error', () => done(false))
  })
}

run('api 类型检查', 'npx', ['tsc', '--noEmit', '-p', 'tsconfig.json'], apiDir)
run('web 类型检查', 'npx', ['tsc', '--noEmit', '-p', 'tsconfig.json'], webDir)
run('api 测试', 'npm', ['test'], apiDir, { capture: true })
run('skill 测试', 'node', ['--test', 'tests/*.test.mjs'], skillDir, { capture: true })

const backendUp = await probeBackend()
if (!backendUp) {
  process.stdout.write(
    '\n[check] 警告：后端 3001 未启动，web/tests/probe-contract 的 2 条契约测试将失败（假红）。\n' +
      '[check] 先起后端（cd api && npm run dev）再跑本脚本可得全绿基线。\n'
  )
}
run('web 测试', 'npm', ['test'], webDir, { capture: true })

process.stdout.write('\n========== check 汇总 ==========\n')
for (const r of results) {
  const c = r.counts
  const detail =
    c && c.tests != null ? `tests ${c.tests} / pass ${c.pass} / fail ${c.fail}` : `exit ${r.exit}`
  const ok = r.exit === 0 && (!c || c.fail === 0)
  process.stdout.write(`${ok ? '[OK]  ' : '[FAIL]'} ${r.name}: ${detail}${r.error ? ` (${r.error})` : ''}\n`)
}
if (!backendUp) {
  process.stdout.write('[note] 后端未启动：web 的 2 条契约测试失败属预期假红。\n')
}
const failed = results.some((r) => r.exit !== 0 || (r.counts && r.counts.fail > 0))
process.stdout.write(failed ? '[check] 闸门未全过（见上）\n' : '[check] 全部闸门通过\n')
process.exit(failed ? 1 : 0)