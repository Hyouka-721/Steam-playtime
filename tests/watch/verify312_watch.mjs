import fs from 'node:fs';
import { createRequire } from 'node:module';
import { V } from '../tools/versions.mjs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)); }
  else { fail++; console.log('FAIL', n, '— ' + JSON.stringify(x)); }
};

const html = fs.readFileSync('docs/watch.html', 'utf8');
const js = fs.readFileSync('docs/watch.js', 'utf8');
const css = fs.readFileSync('docs/watch.css', 'utf8');

console.log('== A 静态 ==');
ok(`A1 版本串 watch.js\?v=${V('watch.js')} / watch.css\?v=${V('watch.css')}`,
  new RegExp(String.raw`src="watch\.js\?v=${V('watch.js')}"`).test(html) &&
  new RegExp(String.raw`href="watch\.css\?v=${V('watch.css')}"`).test(html));
const jsCode = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, '');
ok('A2 峰值月份与摘要已移除（去注释判据）',
  !/峰值月份|topMonthK|topMonthN|st-summary/.test(jsCode) && !/st-summary/.test(cssCode));
ok('A3 桌面统计行改为 flex 底边对齐、≤860 退回两列栅格',
  /\.w-stats \.st-cards \{[^}]*display: flex;[^}]*align-items: flex-end;/.test(css) &&
  /#w-stats \.st-cards \{ display: grid; grid-template-columns: repeat\(2,/.test(css));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const [w, h, tag] of [[1440, 900, '1440'], [390, 844, '390']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(tag + ':' + String(e)));
  await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 45000 });
  await p.waitForSelector('#w-grid .poster', { timeout: 45000 });
  await p.click('#w-avatar');
  await p.waitForSelector('#w-tl .tl-item', { timeout: 45000 });
  await p.click('#w-avatar');
  await p.waitForSelector('#w-stats .st-card', { timeout: 25000 });
  await p.waitForTimeout(300);
  const d = await p.evaluate(() => {
    const cards = [...document.querySelectorAll('#w-stats .st-card')];
    return {
      rows: cards.map((c) => {
        const r = c.getBoundingClientRect();
        const vr = c.querySelector('.st-v').getBoundingClientRect();
        return {
          k: c.querySelector('.st-k').textContent,
          top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1),
          numBottom: +vr.bottom.toFixed(1), left: +r.left.toFixed(1), right: +r.right.toFixed(1)
        };
      }),
      layout: getComputedStyle(document.querySelector('#w-stats .st-cards')).display,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      hasPeak: document.body.innerText.includes('峰值月份')
    };
  });
  ok(`${tag} B1 5 张卡、无峰值月份、零横向溢出`,
    d.rows.length === 5 && !d.hasPeak && d.overflow === 0, d);
  if (tag === '1440') {
    const nums = d.rows.map((r) => r.numBottom);
    ok('1440 B2 主指标与 4 细指标同排且数字下端严格平齐',
      d.layout === 'flex' && nums.every((n) => Math.abs(n - nums[0]) <= 0.6) &&
      d.rows.every((r) => Math.abs(r.bottom - d.rows[0].bottom) <= 0.6) &&
      d.rows.slice(1).every((r) => r.left > d.rows[0].left), nums);
    const gapMain = +(d.rows[1].left - d.rows[0].right).toFixed(1);
    const gapSub = +(d.rows[2].left - d.rows[1].right).toFixed(1);
    ok('1440 B2b 主指标与细指标带留白明显大于细指标间距',
      gapMain >= 80 && gapMain > gapSub * 2, { gapMain, gapSub });
  } else {
    ok('390 B3 主指标独占首行、4 细指标两列不挤压',
      d.layout === 'grid' && d.rows[0].bottom < d.rows[1].top &&
      Math.abs(d.rows[1].top - d.rows[2].top) <= 0.6 &&
      Math.abs(d.rows[3].top - d.rows[4].top) <= 0.6,
      d.rows.map((r) => [r.k, r.top, r.left]));
  }
  await ctx.close();
}
ok('B4 全程零页面错误', errs.length === 0, errs);
console.log(`\n== ${pass}/${pass + fail} ==`);
process.exit(fail ? 1 : 0);
