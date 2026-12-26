/* 回归测试共享的版本串契约（第 307 轮起）。
 * V('style.css') 返回 docs/style.css 当前内容哈希前 8 位，
 * 与 scripts/build/version-stamp.mjs 共用同一算法。
 * 测试断言资源版本时一律用 V() 动态取值，不再写死版本号。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stampOf, managedFiles } from '../../scripts/lib/version-hash.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DOCS = path.join(ROOT, 'docs');

export function V(file) {
  return stampOf(fs.readFileSync(path.join(DOCS, file)));
}

export function versionRef(file) {
  return `${file}?v=${V(file)}`;
}

/** 校验 html 中每一个受管资源的 ?v= 都与当前文件内容一致 */
export function checkRefs(html) {
  const files = managedFiles(DOCS);
  const names = [...files].sort((a, b) => b.length - a.length).join('|');
  const re = new RegExp(`\\b(${names})\\?v=([A-Za-z0-9]+)`, 'gi');
  let total = 0;
  let bad = 0;
  for (const m of html.matchAll(re)) {
    total++;
    if (m[2] !== V(m[1])) bad++;
  }
  return { total, bad, ok: total > 0 && bad === 0 };
}
