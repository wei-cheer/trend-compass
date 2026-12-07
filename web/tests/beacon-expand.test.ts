import test from 'node:test'
import assert from 'node:assert/strict'
import { toggleExpand, nextExpandAll } from '../src/beacon-expand.js'

const A = 'id-a'
const B = 'id-b'
const C = 'id-c'

// ---------- toggleExpand 未展开 → 加入 ----------
test('toggleExpand：未展开 → 加入；已展开 → 移除', () => {
  const empty = new Set<string>()
  const once = toggleExpand(empty, A)
  assert.ok(once.has(A), '第一次 toggle 应加入 A')
  assert.equal(once.size, 1)

  const twice = toggleExpand(once, A)
  assert.equal(twice.size, 0, '再 toggle 应移除 A')
  assert.ok(!twice.has(A))
})

// ---------- toggleExpand 新 Set，入参不变 ----------
test('toggleExpand：返回新 Set，绝不修改 prev', () => {
  const prev = new Set<string>([A, B])
  const prevSnapshot = new Set(prev)
  const next = toggleExpand(prev, C)
  assert.notStrictEqual(next, prev, '必须是新 Set 实例')
  assert.deepEqual(
    [...prev].sort(),
    [...prevSnapshot].sort(),
    'prev 不能被修改'
  )
})

// ---------- nextExpandAll 语义 ----------
test('nextExpandAll：空 visibleIds → 空集', () => {
  assert.deepEqual([...nextExpandAll([], new Set([A]))].sort(), [])
})

test('nextExpandAll：全部已展开 → 返回空集（= 折叠全部）', () => {
  assert.deepEqual(
    [...nextExpandAll([A, B], new Set([A, B]))].sort(),
    []
  )
})

test('nextExpandAll：部分展开 → 返回完整 visibleIds 集', () => {
  assert.deepEqual(
    [...nextExpandAll([A, B], new Set([A]))].sort(),
    [A, B]
  )
  assert.deepEqual(
    [...nextExpandAll([A, B, C], new Set())].sort(),
    [A, B, C]
  )
})

// ---------- nextExpandAll 不碰筛选外 ----------
test('nextExpandAll：只操作当前可见的 id，不碰已展开但不可见的', () => {
  // visible=[A,B]，expanded=[A,B,C] —— C 已展开但当前不可见
  // 语义：A、B 全部可见且已展开 → 折叠全部 → 空集
  assert.deepEqual(
    [...nextExpandAll([A, B], new Set([A, B, C]))].sort(),
    []
  )
  // visible=[A,B]，expanded=[A] —— 部分展开 → 展开全部
  assert.deepEqual(
    [...nextExpandAll([A, B], new Set([A, C]))].sort(),
    [A, B]
  )
})

// ---------- 两次 toggleExpand 回到原状 ----------
test('toggleExpand：两次 toggleExpand 同 id 回到原状', () => {
  const prev = new Set<string>([A, B])
  const once = toggleExpand(prev, C)
  assert.ok(once.has(C))
  const twice = toggleExpand(once, C)
  assert.deepEqual([...twice].sort(), [...prev].sort())
})

// ---------- toggleExpand 多个 id 幂等 ----------
test('toggleExpand：已存在的 id 再 toggle 一次移除；不存在的添加', () => {
  const prev = new Set<string>([A])
  const addB = toggleExpand(prev, B)
  const removeA = toggleExpand(addB, A)
  assert.deepEqual([...removeA].sort(), [B])
})
