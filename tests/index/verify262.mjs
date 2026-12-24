/* 第 262 轮：删除 51% 周环比圆环与 #report 两卡；#health 末两栏改为最佳单日/最长时长
 * 静态：无 #pace / renderPace / 追踪天数 / 手动修正天数 / 中文名覆盖；含新两栏定义
 * 运行时(1440/390)：圆环 0、数据卡 0、末两栏内容正确、点阵与时间轴完整，零溢出零异常
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
  else { fail++; console.log('FAIL', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
};
const html = fs.readFileSync('docs/index.html', 'utf8');
const js = fs.readFileSync('docs/app.js', 'utf8');
const css = fs.readFileSync('docs/replay.css', 'utf8');

console.log('== A 静态 ==');
ok('A1 圆环与 #report 两卡已删',
  !/id="pace"/.test(html) && !/function renderPace/.test(js) &&
  !/cell\('追踪天数'/.test(js) && !/cell\('最佳单日'/.test(js));
ok('A2 末两栏改为最佳单日 / 最长时长并收窄字号',
  /\['最佳单日', best \? best\.date : '—', ''\]/.test(js) &&
  /\['最长时长', best \? hm\(best\.minutes\) : '—', ''\]/.test(js) &&
  !/\['手动修正天数'/.test(js) && !/\['中文名覆盖'/.test(js) &&
  /\.rp-root #health \.h-item:nth-last-child\(-n \+ 2\) \.h-value/.test(css));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const w of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now() + w, { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1000);
  await p.click('#steve-replay');
  await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const items = [...document.querySelectorAll('#health .h-item')]
      .map(e => [e.querySelector('.h-label')?.textContent, e.querySelector('.h-value')?.textContent]);
    const last2 = items.slice(-2);
    return {
      pace: document.querySelectorAll('#pace').length,
      rings: document.querySelectorAll('.pace-ring').length,
      reportCells: document.querySelectorAll('#report .rp-cell').length,
      pie: document.querySelectorAll('#game-share .pie-svg').length,
      items,
      last2,
      last2Font: parseFloat(getComputedStyle(document.querySelector('#health .h-item:last-child .h-value')).fontSize),
      hxCells: document.querySelectorAll('#hx-grid-1 .hx-c, #hx-grid-2 .hx-c').length,
      timeline: document.querySelectorAll('#timeline > *').length,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok('B ' + w + 'px 圆环/两卡已删、新两栏正确、可视化完整',
    r.pace === 0 && r.rings === 0 && r.reportCells === 0 && r.pie === 1 &&
    r.items.length === 6 &&
    r.last2[0][0] === '最佳单日' && /^\d{4}-\d{2}-\d{2}$/.test(r.last2[0][1]) &&
    r.last2[1][0] === '最长时长' && /^\d+ h \d+ min$/.test(r.last2[1][1]) &&
    r.last2Font === 13 && r.hxCells === 365 && r.timeline > 50 && r.overflowX === 0, r);
  await ctx.close();
}
ok('B3 零异常', errs.length === 0, { errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
