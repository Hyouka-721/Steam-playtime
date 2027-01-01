import { V } from '../tools/versions.mjs';
import { clickDay } from '../tools/heatmap-day.mjs';
import { ensureReplay, measureSplit, splitOk } from '../tools/replay-geometry.mjs';
/*
 * 第 316 轮验证：点阵与时间轴在 315 轮基础上再下移 24px（第 321 轮累计上移后标题区下 30px）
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

ok('A1 已删「玩了什么」标题，扇形在点阵区域内居中且时间轴上移与扇形顶端对齐',
  !/<h2 class="rp-title">玩了什么<\/h2>/.test(html) &&
  /#view-replay \.rp-summary-head \{[^}]*position: absolute;[^}]*justify-content: center;/.test(rcss) &&
  /#view-replay \.rp-cols \{[^}]*padding-top: 1px;/.test(rcss));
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
  const fboxes = [...document.querySelectorAll('#rp-fan img')].map((i) => i.getBoundingClientRect());
  const fanTop = Math.min(...fboxes.map((b) => b.top));
  const fanBottom = Math.max(...fboxes.map((b) => b.bottom));
  const fanLeft = Math.min(...fboxes.map((b) => b.left));
  return {
    gapHeadCols: +(heat.top - head.bottom).toFixed(1),
    gapFan: +(heat.top - fanBottom).toFixed(1),
    tlToFanTop: +(tl.top - fanTop).toFixed(1), fanLeft: +fanLeft.toFixed(1),
    heatTop: +heat.top.toFixed(1), tlTop: +tl.top.toFixed(1),
    tlH: Math.round(tl.height), tlScrollable: tlEl.scrollHeight > tlEl.clientHeight + 100,
    docH: document.documentElement.scrollHeight, overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
await ensureReplay(p);
const sg = await measureSplit(p);
ok('B1 汇总页正中分界、两半区各自居中且页面自然滚动（第332轮契约）',
  splitOk(sg) && !r.tlScrollable && r.docH > 900,
  { split: sg, tlScrollable: r.tlScrollable, docH: r.docH });

await clickDay(p, '2026-12-19');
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
