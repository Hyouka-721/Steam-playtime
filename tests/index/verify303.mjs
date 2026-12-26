import { V } from '../tools/versions.mjs';
/*
 * 第 303 轮验证：主栏距上方与左右间距统一改为 16px（两视图内容左缘同步 37px）
 * 用法：node tests/index/verify303.mjs（需本地服务 8895）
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
const scss = fs.readFileSync('docs/style.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rcss = fs.readFileSync('docs/replay.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 229 / replay 41',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
ok('A2 .view 桌面内边距 16px 16px 10px、窄屏 16px 16px 8px',
  /\.view \{ display: none; padding: 16px 16px 10px; \}/.test(scss) &&
  /@media \(max-width: 860px\) \{[\s\S]*?\.view \{ padding: 16px 16px 8px; \}/.test(scss));
ok('A3 玩了什么视图左右同步 16px（与 .rp-root 21px 合计 37px）',
  /#view-replay\.active \{\s*height: calc\(100vh - 172px - 60px\);\s*padding: 8px 16px 0;/.test(rcss));

console.log('== B 运行时 1440×900 与 390×844 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1100);
  const r = await p.evaluate(() => {
    const hd = document.querySelector('.site-header').getBoundingClientRect();
    const pn = document.querySelector('#lt-main .panel-main').getBoundingClientRect();
    const lh = document.querySelector('.lh-hero').getBoundingClientRect();
    return {
      topGap: +(pn.top - hd.bottom).toFixed(1),
      leftGap: +pn.left.toFixed(1),
      rightGap: +(window.innerWidth - pn.right).toFixed(1),
      contentLeft: +lh.left.toFixed(1),
      contentRightGap: +(window.innerWidth - lh.right).toFixed(1),
      pad: getComputedStyle(document.getElementById('view-lifetime')).padding,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok(`B1 ${w}px 主栏距顶与左右均精确 16px、内容左缘 37px`,
    r.topGap === 16 && r.leftGap === 16 && r.rightGap === 16 &&
    r.contentLeft === 37 && r.contentRightGap === 37 && r.overflowX === 0, r);

  await p.click('#steve-replay');
  await p.waitForTimeout(600);
  const rp = await p.evaluate(() => {
    const head = document.querySelector('.rp-summary-head').getBoundingClientRect();
    return { left: +head.left.toFixed(1), rightGap: +(window.innerWidth - head.right).toFixed(1),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  ok(`B2 ${w}px 玩了什么视图与主栏左右严格对齐 37px`,
    rp.left === 37 && rp.rightGap === 37 && rp.overflowX === 0, rp);
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
