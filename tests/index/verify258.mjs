import { V } from '../tools/versions.mjs';
/* 第 258/259 轮：删除星期列；12 个月的点阵本身按 1~6 / 7~12 拆成两段独立 7 行网格
 * 静态：.hx-dow 移除、#hx-half 两段、月份刻度按 grid-column 对齐、app.js v184 / style.css v214 / replay.css v9
 * 运行时(1440/390)：两段各 6 标签、格子显著放大(1440 ≥14px / 390 ≥7px)、全年 365 格、零溢出零异常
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
ok('A1 删除星期列、点阵拆成上下半年两段独立网格',
  !/class="hx-dow"/.test(html) && !/\.hx-dow \{/.test(style) && !/\.hx-dow span/.test(style) &&
  (html.match(/class="hx-half"/g) || []).length === 2 &&
  /id="hx-grid-1"/.test(html) && /id="hx-grid-2"/.test(html) &&
  /id="hx-months-1"/.test(html) && /id="hx-months-2"/.test(html) &&
  /\.hx-half \+ \.hx-half \{ margin-top: 26px; \}/.test(style));
ok('A2 hxFit 按半年列数放大格子、月份刻度对齐各自起点',
  /const W = Math\.max\(220, root\.clientWidth\);/.test(app) &&
  /Math\.min\(24, W \/ denom\)/.test(app) &&
  /const denom = cols \+ 0\.7 \* spaces \+ 0\.80 \* \(total - 1\);/.test(app) &&
  /marks\.push\(`<span class="hx-ml" style="grid-column:\$\{col\}">\$\{m\}月<\/span>`\)/.test(app) &&
  /\.rp-root \.hx-ml \{ font-size: 12\.5px; \}/.test(css));
ok('A3 版本串 app.js v184 / style.css v214 / replay.css v9',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));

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
    const marks = (i) => [...document.querySelectorAll('#hx-months-' + i + ' .hx-ml')].map((e) => {
      const b = e.getBoundingClientRect(); return { t: e.textContent, x: Math.round(b.x), y: Math.round(b.y) };
    });
    const g = (i) => { const b = document.querySelector('#hx-grid-' + i).getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const root = document.querySelector('#hx-root').getBoundingClientRect();
    const cell = document.querySelector('#hx-grid-1 .hx-c');
    return {
      dow: document.querySelectorAll('.hx-dow').length,
      m1: marks(1), m2: marks(2), g1: g(1), g2: g(2),
      rootW: Math.round(root.width),
      cell: cell ? Math.round(cell.getBoundingClientRect().width) : 0,
      cells: document.querySelectorAll('#hx-grid-1 .hx-c, #hx-grid-2 .hx-c').length,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  await ctx.close();
  return r;
}
const d = await snap(1440, 900);
/* 第 288 轮改判：系数 0.75 后格子缩小（1440 约 12px / 390 约 6px），下界随设计意图下调 */
ok('B1 1440 两段点阵上下排列、格子 ≥11px、全年 365 格、月份对齐（第 288 轮）',
  d.dow === 0 && d.m1.map((x) => x.t).join(',') === '1月,2月,3月,4月,5月,6月' &&
  d.m2.map((x) => x.t).join(',') === '7月,8月,9月,10月,11月,12月' &&
  d.g2.y > d.g1.y && d.g1.w === d.rootW && d.g2.w === d.rootW &&
  d.cell >= 11 && d.cells === 365 && d.m1[0].x === d.g1.x && d.m2[0].x === d.g2.x && d.overflowX === 0, d);
const m = await snap(390, 844);
ok('B2 390 两段点阵、格子 ≥5px、零溢出零异常（第 288 轮）',
  m.dow === 0 && m.g2.y > m.g1.y && m.g1.w === m.rootW && m.cell >= 5 &&
  m.cells === 365 && m.overflowX === 0 && errs.length === 0,
  { cell: m.cell, cells: m.cells, g1: m.g1, g2: m.g2, errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
