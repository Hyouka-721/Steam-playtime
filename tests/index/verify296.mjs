import { V } from '../tools/versions.mjs';
import { clickDay } from '../tools/heatmap-day.mjs';
/*
 * 第 296 轮验证：删除当日明细的日期/周几/合计头与 × 收起键，游戏列表紧接点阵整体上移
 * 用法：node tests/index/verify296.mjs（需本地服务 8895）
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
const app = fs.readFileSync('docs/app.js', 'utf8') + '\n' + fs.readFileSync('docs/replay.js', 'utf8');
const rcss = fs.readFileSync('docs/replay.css', 'utf8');
const rcssNoCmt = rcss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 224 / replay 37',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
ok('A2 日期头与 × 渲染/交互/样式全部移除',
  !/hx-day-head/.test(app) && !/hx-day-x/.test(app) && !/hx-day-sum/.test(app) && !/hx-dow-tag/.test(app) &&
  !/\.rp-root \.hx-day-head/.test(rcssNoCmt) && !/\.rp-root \.hx-dow-tag/.test(rcssNoCmt) &&
  !/id="hx-day-x"/.test(html));
/* 第 297/298 轮改判：明细与点阵间距 4→12→16px */
ok('A3 明细仅留游戏列表、距点阵 16px 且保留展开/收起',
  /box\.innerHTML = `<div class="hx-day-list">\$\{rows\}<\/div>`;/.test(app) &&
  /\.rp-root \.hx-day \{[^}]*padding: 0;[^}]*margin-top: 16px;/.test(rcssNoCmt) &&
  /hxGrid\.addEventListener\('click'/.test(app) && /e\.key === 'Escape'/.test(app));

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
    const row = d.querySelector('.hx-row');
    const s = document.querySelector('.rp-stack');
    return {
      head: document.querySelectorAll('.hx-day-head, #hx-day-x, .hx-day-sum, .hx-dow-tag').length,
      dayY: Math.round(d.getBoundingClientRect().y),
      listY: Math.round(l.getBoundingClientRect().y),
      grid2Bottom: Math.round(document.getElementById('hx-grid-2').getBoundingClientRect().bottom),
      dayBottom: Math.round(d.getBoundingClientRect().bottom),
      footerTop: Math.round(document.querySelector('.site-footer').getBoundingClientRect().top),
      rows: d.querySelectorAll('.hx-row').length,
      rowH: row ? Math.round(row.getBoundingClientRect().height) : 0,
      listClientH: l.clientHeight,
      listScrollH: l.scrollHeight,
      bg: getComputedStyle(d).backgroundColor,
      border: getComputedStyle(d).borderTopWidth,
      bar: getComputedStyle(l).scrollbarWidth,
      stackOver: s.scrollHeight - s.clientHeight,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok(`B1 ${w}px 无日期头与 ×、列表距点阵 16px 且 4 款游戏尽量完整`,
    r.head === 0 && r.dayY === r.listY && r.listY - r.grid2Bottom >= 14 && r.listY - r.grid2Bottom <= 18 &&
    r.rows === 4 && r.listClientH >= r.rowH * 4 - 16 &&
    r.bg === 'rgba(0, 0, 0, 0)' && r.border === '0px' && r.bar === 'none' &&
    r.stackOver === 0 && r.dayBottom <= r.footerTop && r.overflowX === 0, r);

  if (w === 1440) ok('B2 1440 明细起点落在点阵下方且不越过页脚',
    r.dayY > r.grid2Bottom + 14 && r.dayBottom <= r.footerTop,
    { dayY: r.dayY, grid2Bottom: r.grid2Bottom, footerTop: r.footerTop });
  await clickDay(p, '2026-12-19');
  await p.waitForTimeout(250);
  ok(`B3 ${w}px 再点同一格仍可收起`,
    await p.evaluate(() => document.getElementById('hx-day').hidden));
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
