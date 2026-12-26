/* 静态资源版本串：内容 SHA-256 前 8 位。
 * 构建脚本与回归测试共用同一实现，保证 HTML 里的 ?v= 与磁盘文件一一对应。
 * 任何 css/js 改动后跑 `npm run stamp` 即可自动刷新三页引用，不再手工 bump。 */
import crypto from 'node:crypto';
import fs from 'node:fs';

export function stampOf(buf) {
  /* 第 307 轮：统一按 LF 计算哈希 —— git 仓库以 LF 存储，本地 checkout 在
     core.autocrlf 下可能变成 CRLF；不归一化会让同一文件在不同机器上哈希漂移，
     stamp:check 每次都要重写。内容不变（仅换行符不同）时版本串必须一致。 */
  const text = Buffer.isBuffer(buf) ? buf.toString('utf8') : String(buf);
  return crypto.createHash('sha256').update(text.replace(/\r\n/g, '\n'), 'utf8').digest('hex').slice(0, 8);
}

/** 受管资源：docs/ 下的顶层 css/js（sw.js 不由 HTML 引用，不参与版本化） */
export function managedFiles(docsDir) {
  return fs.readdirSync(docsDir)
    .filter((n) => /^[a-z0-9_-]+\.(css|js)$/i.test(n) && n !== 'sw.js')
    .sort();
}
