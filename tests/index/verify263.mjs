/* 第 263 轮：末两栏数值字号与「最新快照日」一致 + 删除「关于数据」字样
 * 静态：index.html 无「关于数据」；replay.css 无末两栏字号覆盖
 * 运行时(1440/390)：#health 六栏 .h-value 字号/字重全一致（20px/600），末两栏内容不变，零溢出零异常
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
const css = fs.readFileSync('docs/replay.css', 'utf8');

console.log('== A 静态 ==');
ok('A1 「关于数据」字样与末两栏字号覆盖均已删除',
  !/关于数据/.test(html) && !/nth-last-child\(-n \+ 2\) \.h-value/.test(css));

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
    const vals = [...document.querySelectorAll('#health .h-value')];
    return {
      count: vals.length,
      styles: vals.map(e => [parseFloat(getComputedStyle(e).fontSize), getComputedStyle(e).fontWeight]),
      labels: [...document.querySelectorAll('#health .h-label')].map(e => e.textContent),
      last2: vals.slice(-2).map(e => e.textContent),
      hasAbout: /关于数据/.test(document.querySelector('#view-replay').innerText),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok('B ' + w + 'px 六栏字体一致、无「关于数据」',
    r.count === 6 && r.styles.every(s => s[0] === r.styles[0][0] && s[1] === '600') &&
    (w !== 1440 || r.styles[0][0] === 20) &&
    r.labels.slice(-2).join(',') === '最佳单日,最长时长' &&
    /^\d{4}-\d{2}-\d{2}$/.test(r.last2[0]) && /^\d+ h \d+ min$/.test(r.last2[1]) &&
    !r.hasAbout && r.overflowX === 0, r);
  await ctx.close();
}
ok('B3 零异常', errs.length === 0, { errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
