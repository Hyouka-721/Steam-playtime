import { V } from '../tools/versions.mjs';
import { clickDay } from '../tools/heatmap-day.mjs';
/*
 * 第 297 轮验证：明细与点阵间距改为 12px
 * 用法：node tests/index/verify297.mjs（需本地服务 8895）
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
const app = fs.readFileSync('docs/app.js', 'utf8');
const rp = fs.readFileSync('docs/replay.js', 'utf8');
const rcss = fs.readFileSync('docs/replay.css', 'utf8');
const rcssNoCmt = rcss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 225 / replay 39',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
/* 第 298 轮改判：明细与点阵间距 12→16px */
ok('A2 明细与点阵间距 16px（padding 0 + margin-top 16px）',
  /\.rp-root \.hx-day \{[^}]*padding: 0;[^}]*margin-top: 16px;/.test(rcssNoCmt));
ok('A3 上轮功能保留（无日期头与 ×、hxDayFit 重算、点阵可点）',
  !/hx-day-head/.test(app) && !/hx-day-x/.test(app) &&
  /function hxDayFit\(\)/.test(rp) && /id="hx-day"/.test(html));

console.log('== B 运行时 1440×900 与 1080×600 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const [w, h] of [[1440, 900], [1080, 600]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1100);
  await p.click('#steve-replay');
  await p.waitForTimeout(600);
  await clickDay(p, '2026-12-19');
  await p.waitForTimeout(350);
  const r = await p.evaluate(() => {
    const d = document.getElementById('hx-day');
    const l = d.querySelector('.hx-day-list');
    const s = document.querySelector('.rp-stack');
    const ds = getComputedStyle(d);
    return {
      marginTop: ds.marginTop,
      paddingTop: ds.paddingTop,
      gap: Math.round(d.getBoundingClientRect().y - document.getElementById('hx-grid-2').getBoundingClientRect().bottom),
      listY: Math.round(l.getBoundingClientRect().y),
      dayY: Math.round(d.getBoundingClientRect().y),
      rows: d.querySelectorAll('.hx-row').length,
      listClientH: l.clientHeight,
      bar: getComputedStyle(l).scrollbarWidth,
      stackOver: s.scrollHeight - s.clientHeight,
      dayBottom: Math.round(d.getBoundingClientRect().bottom),
      footerTop: Math.round(document.querySelector('.site-footer').getBoundingClientRect().top),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok(`B1 ${w}px 明细与点阵间距精确 16px、零溢出`,
    r.marginTop === '16px' && r.paddingTop === '0px' && r.gap === 16 && r.dayY === r.listY &&
    r.rows === 4 && r.bar === 'none' && r.stackOver === 0 &&
    r.dayBottom <= r.footerTop && r.overflowX === 0, r);
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
