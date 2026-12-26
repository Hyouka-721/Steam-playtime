import { V } from '../tools/versions.mjs';
/*
 * 第 316 轮验证：点阵与时间轴在 315 轮基础上再下移 24px（第 320 轮改为上移 12px，标题区下 36px）
 * 用法：node tests/index/verify316.mjs（需本地服务 8895）
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)); }
  else { fail++; console.log('FAIL', n, '— ' + JSON.stringify(x)); }
};
const html = fs.readFileSync('docs/index.html', 'utf8');
const rcss = fs.readFileSync('docs/replay.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

ok('A1 标题区下留白 36px（第 320 轮上移 12px）',
  /#view-replay \.rp-summary-head \{[^}]*margin-bottom: 36px;/.test(rcss));
ok('A2 版本串已同步（replay.css / app.js）',
  new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html) &&
  new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(html));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1000);
await p.click('#steve-replay');
await p.waitForFunction(() => document.querySelector('.view.active')?.id === 'view-replay', { timeout: 15000 });
await p.waitForTimeout(700);
const r = await p.evaluate(() => {
  const rc = (s) => document.querySelector(s).getBoundingClientRect();
  const head = rc('.rp-summary-head'), heat = rc('#rp-sec-heatmap'), tl = rc('#rp-sec-timeline');
  const tlEl = document.getElementById('rp-sec-timeline');
  const fanBottom = Math.max(...[...document.querySelectorAll('#rp-fan img')].map((i) => i.getBoundingClientRect().bottom));
  return {
    gapHeadCols: +(heat.top - head.bottom).toFixed(1),
    gapFan: +(heat.top - fanBottom).toFixed(1),
    heatTop: +heat.top.toFixed(1), tlTop: +tl.top.toFixed(1),
    tlH: Math.round(tl.height), tlScrollable: tlEl.scrollHeight > tlEl.clientHeight + 100,
    docH: document.documentElement.scrollHeight, overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 两列顶部位于标题区下 36px、距扇形约 14px，点阵与时间轴顶部一致（第 320 轮）',
  Math.abs(r.gapHeadCols - 36) <= 0.6 && Math.abs(r.tlTop - r.heatTop) <= 0.5 &&
  r.gapFan >= 10 && r.tlScrollable && r.docH === 900 && r.overflowX === 0, r);

await p.locator('#hx-root .hx-c[data-date="2026-12-19"]').click();
await p.waitForTimeout(450);
const d = await p.evaluate(() => {
  const box = document.getElementById('hx-day');
  const list = box.querySelector('.hx-day-list');
  const foot = document.querySelector('.site-footer').getBoundingClientRect();
  const stack = document.querySelector('.rp-stack');
  return {
    dayBottom: Math.round(box.getBoundingClientRect().bottom),
    footerTop: Math.round(foot.top),
    rows: box.querySelectorAll('.hx-row').length,
    stackOver: stack.scrollHeight - stack.clientHeight,
    scrollbar: getComputedStyle(list).scrollbarWidth
  };
});
ok('B2 下移后点阵当日明细仍完整落在页脚上方（4 行、无整列溢出）',
  d.dayBottom <= d.footerTop && d.rows === 4 && d.stackOver === 0 && d.scrollbar === 'none', d);
ok('C 零页面异常', errs.length === 0, errs.slice(0, 2));
await ctx.close();
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
