/* 版本串自动注入（第 307 轮起）。
 * 用法：
 *   npm run stamp         自动把 docs/*.html 中所有受管 css/js 的 ?v= 改写为内容哈希前 8 位
 *   npm run stamp:check   只校验不写回，不一致时退出码 1
 *
 * 设计要点：
 *  - 哈希来自文件内容本身，改了哪个文件就只有那个文件的 URL 变化，缓存失效精确到文件；
 *  - 幂等：重复运行不产生 diff；
 *  - 覆盖 HTML 属性与内联脚本数组（如 index.html 的 decor 列表）；
 *  - 与 docs/sw.js 的 ?v= 缓存策略天然契合（新 URL = 新缓存条目）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stampOf, managedFiles } from '../lib/version-hash.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DOCS = path.join(ROOT, 'docs');
const CHECK = process.argv.includes('--check');

const files = managedFiles(DOCS);
const stamps = new Map(files.map((name) => [name, stampOf(fs.readFileSync(path.join(DOCS, name)))]));
const NAMES = [...stamps.keys()].sort((a, b) => b.length - a.length).join('|');
const REF = new RegExp(`\\b(${NAMES})\\?v=[A-Za-z0-9]+`, 'gi');

let changed = 0;
let checked = 0;
for (const name of fs.readdirSync(DOCS).filter((n) => n.endsWith('.html')).sort()) {
  const file = path.join(DOCS, name);
  const src = fs.readFileSync(file, 'utf8');
  const out = src.replace(REF, (all, res) => {
    checked++;
    const want = `${res}?v=${stamps.get(res)}`;
    return all === want ? all : want;
  });
  if (out !== src) {
    changed++;
    if (!CHECK) fs.writeFileSync(file, out, 'utf8');
    console.log(`${CHECK ? 'STALE' : 'STAMP'} ${name}`);
  }
}

/* SW 外壳缓存名跟随全部受管资源的内容戳：任一 css/js 变更 → SHELL 名自动变化
   → SW activate 清掉旧外壳缓存，不再依赖人工记得 bump 版本号（第 333 轮）。 */
const shellStamp = stampOf([...stamps.entries()].map(([n, h]) => n + ':' + h).join('\n'));
const swFile = path.join(DOCS, 'sw.js');
const swSrc = fs.readFileSync(swFile, 'utf8');
const swOut = swSrc.replace(/var SHELL = 'app-shell-[a-z0-9]+';/,
  `var SHELL = 'app-shell-${shellStamp}';`);
if (swOut !== swSrc) {
  changed++;
  if (!CHECK) fs.writeFileSync(swFile, swOut, 'utf8');
  console.log(`${CHECK ? 'STALE' : 'STAMP'} sw.js → app-shell-${shellStamp}`);
}

console.log(`managed=${files.length} refs=${checked} ${CHECK ? 'stale' : 'updated'}=${changed}`);
if (CHECK && changed) process.exit(1);
