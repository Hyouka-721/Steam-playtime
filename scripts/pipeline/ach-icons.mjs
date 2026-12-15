#!/usr/bin/env node
/**
 * 把成就图标从 Steam CDN 下载到本地 docs/img/ach/<40位hash>.jpg。
 *
 * 背景：前端两处成就图标（首页成就墙 .ach-icon、单游戏抽屉 .gd-ach-icon）此前
 * 直接引用 a.icon 的 Steam CDN 绝对 URL。线上沙箱访问不到 Steam CDN，全部退化
 * 成占位块。本脚本在构建前把图标落地，build.mjs 再把 a.icon 改写成相对路径，
 * 从而让线上也能显示真实图标。
 *
 * 策略：
 * - 数据源：data/achievements/ 最新快照（原始 CDN URL），与 build 同源。
 * - 文件名：URL 末段的 40 位 SHA1（Steam 本身就是内容哈希），天然去重，884 张唯一。
 * - 增量：目标文件已存在且是有效 JPEG 就跳过；CI 每天只下载新成就的图标。
 * - 失败：单张重试 3 次，仍失败只告警、不中断主流程（前端 onerror 兜底占位块）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const ACH_DIR = path.join(ROOT, 'data', 'achievements');
const OUT_DIR = path.join(ROOT, 'docs', 'img', 'ach');
const CONCURRENCY = 8;
const UA = 'steam-playtime-ach-icons/1.0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 本机沙箱/代理环境下 Node fetch 不读代理环境变量，需要显式走 ProxyAgent（与 localize.mjs 同款）
let dispatcher = undefined;
let doFetch = globalThis.fetch;
const proxyUrl = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
if (proxyUrl) {
  try {
    const undici = await import('undici');
    dispatcher = new undici.ProxyAgent(proxyUrl);
    doFetch = undici.fetch;
    console.log('[ach-icons] 使用代理（undici fetch）');
  } catch {
    console.log('[ach-icons] 未安装 undici，忽略代理设置');
  }
}

function latestAchievementFile() {
  if (!fs.existsSync(ACH_DIR)) return null;
  const files = fs.readdirSync(ACH_DIR).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  return files.length ? path.join(ACH_DIR, files[files.length - 1]) : null;
}

/** 收集所有去重后的 CDN URL，返回 [{url, hash, file}] */
function collectIcons() {
  const p = latestAchievementFile();
  if (!p) return [];
  const doc = JSON.parse(fs.readFileSync(p, 'utf8'));
  const map = new Map();
  for (const g of Object.values(doc.games ?? {})) {
    for (const a of g.achievements ?? []) {
      if (!a.icon) continue;
      const m = a.icon.match(/\/([0-9a-f]{40})\.(jpg|png)$/i);
      if (!m) continue;
      const hash = m[1];
      if (!map.has(hash)) map.set(hash, { url: a.icon, hash, ext: m[2].toLowerCase() });
    }
  }
  return [...map.values()];
}

function isValidImage(buf, ext) {
  if (buf.length < 4) return false;
  if (ext === 'jpg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[buf.length - 2] === 0xff && buf[buf.length - 1] === 0xd9;
  if (ext === 'png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  return false;
}

async function download(item) {
  const file = path.join(OUT_DIR, `${item.hash}.${item.ext}`);
  if (fs.existsSync(file) && isValidImage(fs.readFileSync(file), item.ext)) return { status: 'skip' };
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await doFetch(item.url, { headers: { 'User-Agent': UA }, ...(dispatcher ? { dispatcher } : {}) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (!isValidImage(buf, item.ext)) throw new Error('非有效图片');
      fs.mkdirSync(OUT_DIR, { recursive: true });
      fs.writeFileSync(file, buf);
      return { status: 'ok', bytes: buf.length };
    } catch (e) {
      if (attempt < 3) await sleep(1000 * attempt);
      else return { status: 'fail', err: e.message };
    }
  }
}

async function main() {
  const items = collectIcons();
  console.log(`[ach-icons] 去重图标 ${items.length} 张，输出目录 docs/img/ach/`);
  if (!items.length) { console.log('[ach-icons] 无图标可处理'); return; }

  let ok = 0, skip = 0, fail = 0, bytes = 0;
  const failed = [];
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const i = cursor++;
      const r = await download(items[i]);
      if (r.status === 'ok') { ok++; bytes += r.bytes; }
      else if (r.status === 'skip') skip++;
      else { fail++; failed.push({ hash: items[i].hash, err: r.err }); }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, () => worker()));

  console.log(`[ach-icons] 完成：新下载 ${ok} 张（${(bytes / 1024 / 1024).toFixed(2)} MB），已存在 ${skip} 张，失败 ${fail} 张`);
  if (failed.length) {
    console.warn('[ach-icons] 失败样例：', failed.slice(0, 5));
    // 不中断主流程：build.mjs 会把缺失的图标保留原始 CDN URL，前端 onerror 兜底
  }
}

main();
