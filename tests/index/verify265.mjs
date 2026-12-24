/* 第 265 轮：数据更新时间与每日记录天数两栏对调位置
 * 静态：renderHealth 中「数据更新时间」在「每日记录天数」之前
 * 运行时(1440/390)：六栏顺序固定，数据更新时间在第 2 栏、每日记录天数在第 4 栏，零溢出零异常
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
  else { fail++; console.log('FAIL', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
};
const js = fs.readFileSync('docs/app.js', 'utf8');
const want = '最新快照日,数据更新时间,漏采合并天数,每日记录天数,最佳单日,最长时长';

console.log('== A 静态 ==');
ok('A1 数据更新时间排在每日记录天数之前',
  js.indexOf("['数据更新时间', dataUpdateHM") < js.indexOf("['每日记录天数', s.tracked_days"));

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
  const r = await p.evaluate(() => ({
    items: [...document.querySelectorAll('#health .h-item')]
      .map(e => [e.querySelector('.h-label')?.textContent, e.querySelector('.h-value')?.textContent]),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  const labels = r.items.map(x => x[0]).join(',');
  ok('B ' + w + 'px 六栏顺序正确（更新时间第 2、每日记录第 4）',
    labels === want && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.items[1][1]) &&
    /^\d+$/.test(r.items[3][1]) && r.overflowX === 0, r);
  await ctx.close();
}
ok('B3 零异常', errs.length === 0, { errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
