import { V } from '../tools/versions.mjs';
/*
 * 第 295 轮验证：删除点阵下方「少 ▢▢▢▢▢ 多」图例，下方当日明细整体上移
 * 用法：node tests/index/verify295.mjs（需本地服务 8895）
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
ok('A1 版本串 app 209 / style 224 / replay 36',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
ok('A2 图例 DOM 与 replay.css 覆盖规则均已删除',
  !/class="hx-foot"/.test(html) && !/class="hx-legend"/.test(html) && !/少<\/span>/.test(html) &&
  !/\.rp-root \.hx-legend/.test(rcssNoCmt) && !/\.rp-root \.hx-foot/.test(rcssNoCmt) &&
  !/#view-replay \.rp-root \.hx-foot/.test(rcssNoCmt));
ok('A3 点阵下钻与 hxDayFit 保留',
  /id="hx-day"/.test(html) && /function hxDayFit\(\)/.test(rp) && /hxDayFit\(\);/.test(rp));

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
  const closed = await p.evaluate(() => ({
    foot: document.querySelectorAll('.hx-foot, .hx-legend').length,
    cells: document.querySelectorAll('#hx-root .hx-c[data-date]').length,
    grid2Bottom: Math.round(document.getElementById('hx-grid-2').getBoundingClientRect().bottom),
    headY: Math.round(document.querySelector('.rp-summary-head').getBoundingClientRect().y),
    timelineY: Math.round(document.getElementById('rp-sec-timeline').getBoundingClientRect().y),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  ok(`B1 ${w}px 图例清零、点阵 365 格、零溢出`,
    closed.foot === 0 && closed.cells === 365 && closed.overflowX === 0, closed);

  await p.locator('#hx-root .hx-c[data-date="2026-11-19"]').click();
  await p.waitForTimeout(350);
  const open = await p.evaluate(() => {
    const d = document.getElementById('hx-day');
    const l = d.querySelector('.hx-day-list');
    const s = document.querySelector('.rp-stack');
    const row = d.querySelector('.hx-row');
    return {
      dayY: Math.round(d.getBoundingClientRect().y),
      dayBottom: Math.round(d.getBoundingClientRect().bottom),
      grid2Bottom: Math.round(document.getElementById('hx-grid-2').getBoundingClientRect().bottom),
      rows: d.querySelectorAll('.hx-row').length,
      rowH: row ? Math.round(row.getBoundingClientRect().height) : 0,
      listClientH: l.clientHeight,
      bar: getComputedStyle(l).scrollbarWidth,
      stackOver: s.scrollHeight - s.clientHeight,
      footerTop: Math.round(document.querySelector('.site-footer').getBoundingClientRect().top),
      headY: Math.round(document.querySelector('.rp-summary-head').getBoundingClientRect().y),
      timelineY: Math.round(document.getElementById('rp-sec-timeline').getBoundingClientRect().y),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  /* 1440 为固定视口，可断言标题/时间轴位置不变且明细起点相对旧版 585px 上移；
     1080 为整页滚动布局，点击后页面会滚动，故按相对间距判据（滚动无关）。
     第 298 轮间距 16px 后起点 570px，仍高于 585px。 */
  const fixedOk = w !== 1440 || (
    open.dayY <= 574 && open.headY === closed.headY && open.timelineY === closed.timelineY
  );
  /* 第 297/298 轮改判：明细与点阵间距 4→12→16px，起点 558→566→570px */
  ok(`B2 ${w}px 明细距点阵 16px、其余界面固定、列表仍可容纳游戏`,
    open.dayY - open.grid2Bottom >= 14 && open.dayY - open.grid2Bottom <= 18 &&
    open.dayBottom <= open.footerTop &&
    open.rows === 3 && open.listClientH >= open.rowH * 2 && open.bar === 'none' &&
    open.stackOver === 0 && fixedOk && open.overflowX === 0, { closed, open });
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
