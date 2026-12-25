/*
 * 第 300 轮验证：页脚左侧文字整体下移 8px
 * 用法：node tests/index/verify300.mjs（需本地服务 8895）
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
const scss = fs.readFileSync('docs/style.css', 'utf8');
const scssNoCmt = scss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 208 / style 226 / replay 39',
  /src="app\.js\?v=208"/.test(html) && /href="style\.css\?v=226"/.test(html) && /href="replay\.css\?v=39"/.test(html));
ok('A2 页脚左侧三元素 translateY(8px)，氛围控件不受影响',
  /\.site-footer > #footer-updated,\s*\.site-footer > \.dot,\s*\.site-footer > \.corner-tools \{ transform: translateY\(8px\); \}/.test(scssNoCmt) &&
  !/\.ambience-switch \{[^}]*transform/.test(scssNoCmt));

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
    const g = (s) => document.querySelector(s);
    const tf = (s) => getComputedStyle(g(s)).transform;
    return {
      updated: tf('#footer-updated'),
      dot: tf('.site-footer > .dot'),
      tools: tf('#corner-tools'),
      amb: tf('.ambience-switch'),
      footerH: Math.round(g('.site-footer').getBoundingClientRect().height),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      texts: [...document.querySelectorAll('#corner-tools button, #corner-tools a')].map((e) => e.textContent.trim())
    };
  });
  const shifted = [r.updated, r.dot, r.tools].every((t) => t === 'matrix(1, 0, 0, 1, 0, 8)');
  ok(`B1 ${w}px 左侧文字精确下移 8px、氛围与页脚布局不变`,
    shifted && r.amb === 'none' && r.overflowX === 0 &&
    r.texts.join('|') === '下载每日时长 CSV|下载游戏累计 CSV|查看 meta.json', r);
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
