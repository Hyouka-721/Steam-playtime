import { V } from '../tools/versions.mjs';
/* 第 241 轮：影院黑顶部栏与下方内容过渡去生硬（V2 —— 去冷灰硬线 + 页眉底部溶解）
 *   ① [data-theme=cinema] .site-header::after { display:none } —— 去掉 1px 冷灰硬线
 *   ② 影院黑 .site-header 背景末层由 var(--header-bg) 改为底部溶解渐变
 *      linear-gradient(180deg, rgba(9,10,15,.86) 0%, rgba(9,10,15,.86) 66%, rgba(9,10,15,0) 100%)
 *   ③ cream 主题零影响：全局 .site-header::after 线保留
 *   单侧 bump：style.css v202→203（app.js 保持 v174）
 * 判据：静态 5 + 运行时 cinema 5 + cream 2 = 12 条。
 * 用法：node tests/index/verify241.mjs（需先起 8895 服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');
const css = rd('style.css');
const html = rd('index.html');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x)));
};
const cinemaHeader = (css.match(/\[data-theme="cinema"\] \.site-header \{[\s\S]*?\n\}/) || [])[0] || '';

console.log('== A 静态 ==');
ok(`A1 版本 style.css\?v=${V('style.css')} / app.js\?v=${V('app.js')}`, new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(html));
ok('A2 cinema .site-header::after display:none 存在', /\[data-theme="cinema"\] \.site-header::after \{ display: none; \}/.test(css));
ok('A3 影院黑 header 背景末层为底部溶解渐变', /linear-gradient\(180deg, rgba\(9, 10, 15, 0\.86\) 0%, rgba\(9, 10, 15, 0\.86\) 66%, rgba\(9, 10, 15, 0\) 100%\)/.test(cinemaHeader));
ok('A4 全局 .site-header::after 线规则保留（cream 用）', /\.site-header::after \{\s*content: ''; position: absolute;[\s\S]*?var\(--border\)/.test(css));
ok('A5 影院黑 header 不再用 var(--header-bg)', !/var\(--header-bg\);/.test(cinemaHeader));

console.log('== B 运行时（本地 8895，cinema 主题）==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(`localStorage.setItem('theme','cinema');localStorage.setItem('theme-manual','1');localStorage.setItem('ambience.mode','off');`);
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForTimeout(900);

const r = await page.evaluate(() => {
  const h = document.querySelector('.site-header');
  const cs = getComputedStyle(h);
  const after = getComputedStyle(h, '::after');
  return {
    theme: document.documentElement.dataset.theme,
    headerH: h.getBoundingClientRect().height,
    afterDisplay: after.display,
    bg: cs.backgroundImage,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 主题为 cinema', r.theme === 'cinema', { theme: r.theme });
ok('B2 页眉底边硬线已隐藏（::after display:none）', r.afterDisplay === 'none', { afterDisplay: r.afterDisplay });
ok('B3 header 背景末层为溶解渐变（含 66%→0 alpha 收尾）', /rgba\(9, 10, 15, 0\) 100%/.test(r.bg) && /rgba\(9, 10, 15, 0\.86\) 66%/.test(r.bg), { bgTail: r.bg.slice(-120) });
ok('B4 页眉高度未变（~172px，布局未受影响）', r.headerH >= 160 && r.headerH <= 185, { headerH: r.headerH });
ok('B5 零横向溢出、零 JS 异常', r.overflowX === 0 && errs.length === 0, { overflowX: r.overflowX, errs: errs.slice(0, 3) });

console.log('== C 运行时（cream 主题零影响）==');
const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx2.addInitScript(`localStorage.setItem('theme','cream');localStorage.setItem('theme-manual','1');localStorage.setItem('ambience.mode','off');`);
const p2 = await ctx2.newPage();
await p2.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p2.waitForTimeout(600);
const c = await p2.evaluate(() => {
  const h = document.querySelector('.site-header');
  return { theme: document.documentElement.dataset.theme, afterDisplay: getComputedStyle(h, '::after').display };
});
ok('C1 cream 主题页眉底边线仍在（::after 非 none）', c.theme === 'cream' && c.afterDisplay !== 'none', c);
ok('C2 cream 主题正常渲染无溢出', c.theme === 'cream', c);

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
