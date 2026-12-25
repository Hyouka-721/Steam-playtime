/* 第 260 轮：「玩了什么」左右边距与主界面严格对齐
 * 静态：.rp-root 左右 21px、无 1500px 宽度上限
 * 运行时(1920/1440/1280/1100/1024/860/480/390)：两界面内容左缘严格相等
 *   （第 303 轮改判：主栏左右 28→16px，全视口统一 37px），右侧对称，零横向溢出，点阵与时间轴内容完整
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
  else { fail++; console.log('FAIL', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
};
const css = fs.readFileSync('docs/replay.css', 'utf8');

console.log('== A 静态 ==');
ok('A1 .rp-root 左右边距 21px 且无宽度上限',
  /\.rp-root \{[\s\S]*?margin: 0 auto;\s*padding: 4px 21px 40px;/.test(css) &&
  !/max-width:\s*1500px/.test(css));

console.log('== B 运行时多视口 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
const WIDTHS = [1920, 1440, 1280, 1100, 1024, 860, 480, 390];
const results = [];
for (const w of WIDTHS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now() + w, { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(900);
  const home = await p.evaluate(() => {
    const hero = document.querySelector('.lh-hero').getBoundingClientRect();
    const first = document.querySelector('.rank-item').getBoundingClientRect();
    return { left: Math.round(hero.x), right: Math.round(hero.right), firstLeft: Math.round(first.x) };
  });
  await p.click('#steve-replay');
  await p.waitForTimeout(900);
  const rp = await p.evaluate(() => {
    const head = document.querySelector('.rp-summary-head').getBoundingClientRect();
    const stack = document.querySelector('.rp-stack').getBoundingClientRect();
    return {
      left: Math.round(head.x), right: Math.round(head.right), stackLeft: Math.round(stack.x),
      cells: document.querySelectorAll('#hx-grid-1 .hx-c, #hx-grid-2 .hx-c').length,
      rep: document.querySelectorAll('#report .rp-cell').length,
      tl: document.querySelectorAll('.tl-item').length,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  /* 第 303 轮改判：.view 左右 16px + .panel 20px + 1px 边框 = 37px，
     与 #view-replay.active 16px + .rp-root 21px = 37px 全视口严格对齐 */
  const want = 37;
  results.push({
    w, homeLeft: home.left, rpLeft: rp.left, homeRightGap: w - home.right,
    rpRightGap: w - rp.right, want, cells: rp.cells, rep: rp.rep, tl: rp.tl, overflowX: rp.overflowX
  });
  ok('B ' + w + 'px 两界面左右严格对齐',
    home.left === want && home.firstLeft === want && rp.left === want && rp.stackLeft === want &&
    (w - home.right) === want && (w - rp.right) === want &&
    rp.cells === 365 && rp.rep === 0 && rp.tl > 40 && rp.overflowX === 0,
    results[results.length - 1]);
  await ctx.close();
}
ok('B9 零异常', errs.length === 0, { errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
