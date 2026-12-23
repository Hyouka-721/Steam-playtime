/* 第 258 轮：最近游玩 12 个月改 1~6 / 7~12 两行竖直排列、删除最左端星期列
 * 静态：.hx-dow 移除、.hx-months 6 列、hxFit 全宽、版本 app.js v183 / style.css v213 / replay.css v8
 * 运行时(1440/390)：12 标签两行(1~6 / 7~12)、无星期列、点阵铺满全宽、零溢出零异常
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
  else { fail++; console.log('FAIL', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
};
const rd = (p) => fs.readFileSync(p, 'utf8');
const html = rd('docs/index.html');
const style = rd('docs/style.css');
const css = rd('docs/replay.css');
const app = rd('docs/app.js');

console.log('== A 静态 ==');
ok('A1 删除星期列、12 个月两行 6 列',
  !/class="hx-dow"/.test(html) && !/\.hx-dow \{/.test(style) && !/\.hx-dow span/.test(style) &&
  /\.hx-months \{[\s\S]*?grid-template-columns: repeat\(6, minmax\(0, 1fr\)\);/.test(style) &&
  /grid-template-columns: minmax\(0, 1fr\);/.test(style) &&
  /for \(let m = 1; m <= 12; m\+\+\) marks\.push\(`<span class="hx-ml">\$\{m\}月<\/span>`\)/.test(app));
ok('A2 hxFit 用全宽、月份标签不再按周列号对齐',
  /const W = Math\.max\(220, root\.clientWidth\);/.test(app) &&
  /monthsBox\.style\.gridTemplateColumns = '';/.test(app) &&
  /\.rp-root \.hx-ml \{ font-size: 12\.5px; \}/.test(css));
ok('A3 版本串 app.js v183 / style.css v213 / replay.css v8',
  /src="app\.js\?v=183"/.test(html) && /href="style\.css\?v=213"/.test(html) && /href="replay\.css\?v=8"/.test(html) &&
  !/app\.js\?v=182/.test(html) && !/style\.css\?v=212/.test(html) && !/replay\.css\?v=7/.test(html));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
async function snap(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1100);
  await p.click('#steve-replay');
  await p.waitForTimeout(1000);
  const r = await p.evaluate(() => {
    const pos = [...document.querySelectorAll('#hx-months .hx-ml')].map((e) => {
      const b = e.getBoundingClientRect(); return { t: e.textContent, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width) };
    });
    const root = document.querySelector('#hx-root').getBoundingClientRect();
    const grid = document.querySelector('#hx-grid').getBoundingClientRect();
    return {
      dow: document.querySelectorAll('.hx-dow').length,
      labels: pos.length,
      r1: pos.slice(0, 6).map((x) => x.t), r2: pos.slice(6, 12).map((x) => x.t),
      y1: pos[0]?.y, y2: pos[6]?.y, rowsY: new Set(pos.map((x) => x.y)).size,
      minW: Math.min(...pos.map((x) => x.w)),
      rootW: Math.round(root.width), gridW: Math.round(grid.width), gridX: Math.round(grid.x), rootX: Math.round(root.x),
      cells: document.querySelectorAll('#hx-grid .hx-c').length,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  await ctx.close();
  return r;
}
const d = await snap(1440, 900);
ok('B1 1440 两行 1~6 / 7~12、星期列删除、点阵铺满全宽',
  d.dow === 0 && d.labels === 12 && d.rowsY === 2 && d.y2 > d.y1 &&
  d.r1.join(',') === '1月,2月,3月,4月,5月,6月' && d.r2.join(',') === '7月,8月,9月,10月,11月,12月' &&
  d.minW > 30 && d.gridW === d.rootW && d.gridX === d.rootX && d.cells > 300 && d.overflowX === 0, d);
const m = await snap(390, 844);
ok('B2 390 两行标签不重叠、点阵全宽、零溢出零异常',
  m.dow === 0 && m.labels === 12 && m.rowsY === 2 && m.minW > 30 &&
  m.gridW === m.rootW && m.gridX === m.rootX && m.overflowX === 0 && errs.length === 0,
  { ...m, errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
