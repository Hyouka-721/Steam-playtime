import { V } from '../tools/versions.mjs';
import { ensureReplay, measureSplit, splitOk } from '../tools/replay-geometry.mjs';
/*
 * 第 320 轮验证：点阵与时间轴顶部同步上移 12px（第 321 轮再上移 6px，标题区下 30px）
 * 用法：node tests/index/verify320.mjs（需本地服务 8895）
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

ok('A1 已删标题、扇形在点阵区域内居中且时间轴上移与扇形顶端对齐',
  !/<h2 class="rp-title">玩了什么<\/h2>/.test(html) &&
  /#view-replay \.rp-summary-head \{[^}]*position: absolute;[^}]*justify-content: center;/.test(rcss) &&
  /#view-replay \.rp-cols \{[^}]*padding-top: 1px;/.test(rcss));
ok('A2 版本串已同步（replay.css / style.css / app.js）',
  new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html) &&
  new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(html) &&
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
  const fboxes = [...document.querySelectorAll('#rp-fan img')].map((i) => i.getBoundingClientRect());
  const fanTop = Math.min(...fboxes.map((b) => b.top));
  const fanBottom = Math.max(...fboxes.map((b) => b.bottom));
  const fanLeft = Math.min(...fboxes.map((b) => b.left));
  return {
    headBottom: +head.bottom.toFixed(1), heatTop: +heat.top.toFixed(1), tlTop: +tl.top.toFixed(1),
    gap: +(heat.top - head.bottom).toFixed(1), fanGap: +(heat.top - fanBottom).toFixed(1),
    tlToFanTop: +(tl.top - fanTop).toFixed(1), fanLeft: +fanLeft.toFixed(1),
    titleExists: !!document.querySelector('.rp-title'),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    docH: document.documentElement.scrollHeight
  };
});
await ensureReplay(p);
const sg = await measureSplit(p);
ok('B1 已删标题、汇总页正中分界且两半区各自居中（第332轮契约）',
  !r.titleExists && splitOk(sg), { titleExists: r.titleExists, split: sg });
ok('B2 页面自然滚动（第 325 轮起解锁一屏）',
  r.docH > 900 && r.overflowX === 0, { docH: r.docH, overflowX: r.overflowX });
ok('C 零页面异常', errs.length === 0, errs.slice(0, 2));
await ctx.close();
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
