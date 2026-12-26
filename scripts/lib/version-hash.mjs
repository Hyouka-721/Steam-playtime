/* 静态资源版本串：内容 SHA-256 前 8 位。
 * 构建脚本与回归测试共用同一实现，保证 HTML 里的 ?v= 与磁盘文件一一对应。
 * 任何 css/js 改动后跑 `npm run stamp` 即可自动刷新三页引用，不再手工 bump。 */
import crypto from 'node:crypto';
import fs from 'node:fs';

export function stampOf(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8);
}

/** 受管资源：docs/ 下的顶层 css/js（sw.js 不由 HTML 引用，不参与版本化） */
export function managedFiles(docsDir) {
  return fs.readdirSync(docsDir)
    .filter((n) => /^[a-z0-9_-]+\.(css|js)$/i.test(n) && n !== 'sw.js')
    .sort();
}
