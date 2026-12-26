import { V } from '../tools/versions.mjs';
/* 第 162 轮：观影页首屏数据内联（方案 B）—— 消除刷新时「空白→整墙海报啪出现」
 *
 * 实现：
 *   ① 构建期 inline-watch.mjs 把 watch.json 的 items 写进 watch.html 的
 *      window.__WATCH_BOOT（标记块包裹、幂等）。
 *   ② watch.js 启动先读内联数据秒渲染，再后台静默 loadData() 对比 updated_at：
 *      一样 → 不重绘（画面纹丝不动，零闪烁）；不同 → 悄悄替换+重绘（录入即时可见）。
 *   ③ 没有内联数据（老页面缓存/构建未跑）→ 走原 fetch 路径。
 *
 * 复验：静态 4 + 运行时 4（首屏秒出 / 数据不变不重绘 / 数据变了会更新 / 零异常）
 */
import { createRequire } from 'module';
import fs from 'fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SITE = 'http://127.0.0.1:8895/';
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');

const html = rd('watch.html'), js = rd('watch.js');
const data = JSON.parse(rd('data/watch.json'));

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

/* ================= A 静态 ================= */
console.log('== A 静态 ==');
ok(`A1 版本：watch.js\?v=${V('watch.js')}`,
  new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html), (html.match(/watch\.js\?v=\d+/g)||[]).join(' '));

ok('A2 内联标记块存在且唯一（幂等包裹）',
  (html.match(/<!-- WATCH_BOOT_START -->/g)||[]).length === 1 &&
  (html.match(/<!-- WATCH_BOOT_END -->/g)||[]).length === 1);

const m = html.match(/window\.__WATCH_BOOT=(\{[\s\S]*?\});<\/script>/);
let boot = null;
try { boot = m ? JSON.parse(m[1]) : null; } catch (e) {}
ok('A3 __WATCH_BOOT 是合法 JSON，条数与 watch.json 一致',
  !!boot && Array.isArray(boot.items) && boot.items.length === data.items.length &&
  boot.updated_at === data.updated_at,
  `内联=${boot?.items?.length} 数据=${data.items.length}`);

ok('A4 watch.js 有内联秒渲染 + updated_at 对比 + 后台校验逻辑',
  /var boot = window\.__WATCH_BOOT/.test(js) &&
  /bootUsed = true/.test(js) &&
  /if \(bootUsed && stamp === \(boot\.updated_at \|\| ''\)\) return;/.test(js) &&
  /loadData\(\)/.test(js));

/* ================= B 运行时 ================= */
console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];

async function open(withRoute) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript(() => {
    window.__repaints = 0;
    document.addEventListener('DOMContentLoaded', () => {
      const g = document.getElementById('w-grid');
      if (g) new MutationObserver(() => { window.__repaints++; }).observe(g, { childList: true });
    });
  });
  if (withRoute) await withRoute(p);
  const t0 = Date.now();
  await p.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#w-grid .poster', { timeout: 10000 });
  const first = Date.now() - t0;
  await p.waitForTimeout(1800);
  const r = await p.evaluate(() => ({
    repaints: window.__repaints,
    cards: document.querySelectorAll('#w-grid .poster').length,
    updated: document.getElementById('w-updated')?.textContent || '',
    boot: !!window.__WATCH_BOOT
  }));
  await ctx.close();
  return { first, ...r };
}

const same = await open();
ok('B1 内联数据首屏秒出（不等网络）', same.boot && same.cards === data.items.length && same.first < 3000,
  `首张海报 ${same.first}ms / ${same.cards} 张`);
ok('B2 数据没变时后台校验不重绘（零闪烁）',
  same.repaints === 0 && same.updated.includes(String(data.updated_at).slice(0, 10)),
  `重绘 ${same.repaints} 次 / ${same.updated}`);

const changed = await open((p) => p.route('**/data/watch.json', async (route) => {
  const res = await route.fetch();
  const json = await res.json();
  json.updated_at = '2099-01-01T00:00:00+08:00'; // 模拟用户直推了新片
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(json) });
}));
ok('B3 数据变了时后台静默更新（录入即时可见）',
  changed.repaints === 1 && changed.updated.includes('2099-01-01'),
  `重绘 ${changed.repaints} 次 / ${changed.updated}`);

ok('B4 全程零 JS 异常', errs.length === 0, `err=${errs.length}`);

await browser.close();
console.log(`\n第 162 轮 首屏内联：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
