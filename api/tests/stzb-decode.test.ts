import test from 'node:test'
import assert from 'node:assert/strict'
import { decodeGb2312 } from '../src/modules/beacon/sources/stzb.js'

test('decodeGb2312：默认解码器按 gb2312 解字节，不是 UTF-8', () => {
  // GB2312 字节：率 = 0xC2 0xCA，土 = 0xCD 0xC1
  // 注：任务说明 §5 的样本写成 [0xC2,0xCA,0xCB,0xF7]，实测解出「率索」，已按「解出率土」的本意改成正确字节
  const gb2312LvTu = new Uint8Array([0xc2, 0xca, 0xcd, 0xc1])

  assert.equal(decodeGb2312(gb2312LvTu.buffer), '率土', 'gb2312 字节应解出「率土」')

  // 同一串字节按 UTF-8 解不是「率土」，证明实现没走 res.text() 那条路
  assert.notEqual(new TextDecoder('utf-8').decode(gb2312LvTu), '率土', 'UTF-8 解同一串字节不应得到「率土」')
})
