#!/usr/bin/env node
/**
 * CSS 变量完整性闸门（零依赖，仅用 node 内置模块）
 *
 * 扫描入口 index.css 及其按 @import 顺序展开的全部 CSS 文件，
 * 收集所有 `--xxx:` 定义与所有 `var(--xxx)` 引用，输出两个差集：
 *   1. 引用但未定义 —— 致命，任一存在即 process.exit(1)
 *   2. 定义但未引用 —— 仅提示，不影响退出码
 *
 * 用法（入口用 import.meta.url 定位，不依赖 process.cwd()）：
 *   web/ 目录下：      node src/styles/check-css-vars.mjs
 *   仓库根目录下：     node web/src/styles/check-css-vars.mjs
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ENTRY = new URL('../index.css', import.meta.url);

/** 递归展开 @import，返回 [{ file, text }]，入口文件自身排在最后 */
function collect(url, seen = new Set(), out = []) {
  if (seen.has(url.href)) return out;
  seen.add(url.href);

  let text;
  try {
    text = readFileSync(url, 'utf8');
  } catch {
    console.error(`✗ 无法读取 CSS 文件：${fileURLToPath(url)}`);
    process.exit(1);
  }

  for (const match of text.matchAll(/@import\s+(?:url\(\s*)?['"]([^'"]+)['"]\s*\)?\s*;/g)) {
    collect(new URL(match[1], url), seen, out);
  }
  out.push({ file: fileURLToPath(url), text });
  return out;
}

/** 把字符下标换算成 行:列，便于定位 */
function position(text, index) {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < index; i += 1) {
    if (text[i] === '\n') {
      line += 1;
      lineStart = i + 1;
    }
  }
  return `${line}:${index - lineStart + 1}`;
}

const files = collect(ENTRY);

const defined = new Map(); // 变量名 -> 首次出现的 文件:行:列
const referenced = new Map(); // 变量名 -> 首次出现的 文件:行:列

for (const { file, text } of files) {
  // 只认「声明位置」的自定义属性：必须以行首 / { / ; / 空白开头，
  // 避免把 .foo__bar--active:hover 这类 BEM 修饰符选择器误判成变量定义。
  for (const match of text.matchAll(/(?:^|[;{\s])(--[A-Za-z0-9_-]+)\s*:/g)) {
    if (!defined.has(match[1])) defined.set(match[1], `${file}:${position(text, match.index + match[0].indexOf('--'))}`);
  }
  for (const match of text.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)) {
    if (!referenced.has(match[1])) referenced.set(match[1], `${file}:${position(text, match.index)}`);
  }
}

const undefinedVars = [...referenced.keys()].filter((name) => !defined.has(name));
const unusedVars = [...defined.keys()].filter((name) => !referenced.has(name));

console.log(`CSS 变量闸门：扫描 ${files.length} 个文件`);
for (const { file } of files) console.log(`  - ${file}`);
console.log('');

console.log(`引用但未定义（${undefinedVars.length}）：`);
for (const name of undefinedVars) console.log(`  ${name}  ← ${referenced.get(name)}`);
if (undefinedVars.length === 0) console.log('  （无）');
console.log('');

console.log(`定义但未引用（${unusedVars.length}，仅提示）：`);
for (const name of unusedVars) console.log(`  ${name}  ← ${defined.get(name)}`);
if (unusedVars.length === 0) console.log('  （无）');
console.log('');

if (undefinedVars.length > 0) {
  console.error(`✗ 存在 ${undefinedVars.length} 个引用但未定义的变量，换肤时这些声明会静默失效。`);
  process.exit(1);
}

console.log('✓ 所有被引用的变量均有定义。');
