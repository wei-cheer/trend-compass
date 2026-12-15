import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 只往 stdout 打印口令本身，供 bat 的 for /f 捕获；诊断一律走 stderr。
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const envPath = path.join(root, 'api', '.env')

let text = existsSync(envPath) ? readFileSync(envPath, 'utf8') : ''
const line = text.match(/^ADMIN_TOKEN=(.*)$/m)

if (line && line[1].trim()) {
  process.stdout.write(line[1].trim())
} else {
  const token = randomBytes(24).toString('hex')
  const next = line
    ? text.replace(/^ADMIN_TOKEN=.*$/m, `ADMIN_TOKEN=${token}`)
    : `${text}${text && !text.endsWith('\n') ? '\n' : ''}ADMIN_TOKEN=${token}\n`
  writeFileSync(envPath, next, 'utf8')
  process.stderr.write(`[token] generated and saved to ${envPath}\n`)
  process.stdout.write(token)
}
