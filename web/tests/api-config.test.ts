import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PROBE_URL,
  KEY_EXPAND_URL,
  WATCH_TERMS_URL,
  SWEEP_URL,
  FLARE_URL,
} from '../src/api-config.js'

test('PROBE_URL 同源且等于 /api/probe/status', () => {
  assert.equal(PROBE_URL, '/api/probe/status', '探针地址应为同源相对路径')
  assert.ok(!PROBE_URL.includes('localhost'), `不应包含 localhost，实际 ${PROBE_URL}`)
})

test('KEY_EXPAND_URL 同源且等于 /api/key-expand', () => {
  assert.equal(KEY_EXPAND_URL, '/api/key-expand', '关键词扩展地址应为同源相对路径')
  assert.ok(!KEY_EXPAND_URL.includes('localhost'), `不应包含 localhost，实际 ${KEY_EXPAND_URL}`)
})

test('WATCH_TERMS_URL 同源且等于 /api/watch-terms', () => {
  assert.equal(WATCH_TERMS_URL, '/api/watch-terms', '关注词地址应为同源相对路径')
  assert.ok(!WATCH_TERMS_URL.includes('localhost'), `不应包含 localhost，实际 ${WATCH_TERMS_URL}`)
})

test('SWEEP_URL 同源且等于 /api/sweep', () => {
  assert.equal(SWEEP_URL, '/api/sweep', '巡检地址应为同源相对路径')
  assert.ok(!SWEEP_URL.includes('localhost'), `不应包含 localhost，实际 ${SWEEP_URL}`)
})

test('FLARE_URL 同源且等于 /api/flare', () => {
  assert.equal(FLARE_URL, '/api/flare', '急报地址应为同源相对路径')
  assert.ok(!FLARE_URL.includes('localhost'), `不应包含 localhost，实际 ${FLARE_URL}`)
})
