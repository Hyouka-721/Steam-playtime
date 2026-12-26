import { V } from '../tools/versions.mjs';
/* 第 254 轮：主界面游戏时长数字严格继承 v2c-hero 字体与光照关系
 * 静态：原版两层渐变（左下 at 26% 100% 暖橙径向 + 150deg 斜光带）、
 *       无 text-shadow、500 字重、-0.02em、三层结构 .lv-h/.lv-m/.lv-u、style.css v210
 * 运行时：左对齐、187px 档、500 字重、-0.02em、小时金色/分钟深墨、暖光背景、零溢出零异常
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
const app = rd('docs/app.js');

console.log('== A 静态 ==');
ok('A1 v2c-hero 原版两层光照（左下暖橙径向 + 150deg 斜光带）',
  /radial-gradient\(140% 170% at 26% 100%, rgba\(217, 118, 47, 0\.20\), transparent 58%\)/.test(style) &&
  /linear-gradient\(150deg, var\(--tint-2\), transparent 55%\)/.test(style) &&
  !/\.lh-value \.lv-h[\s\S]{0,220}text-shadow/.test(style));
ok('A2 v2c-hero 字体关系（500 / -0.02em / 三层结构 / 无逗号）',
  /\.lh-value \{[^}]*font-weight: 500; letter-spacing: -0\.02em;/.test(style) &&
  /\.lh-value \.lv-h \{[^}]*font-size: clamp\(96px, 13vw, 190px\);[^}]*font-weight: 500;[^}]*letter-spacing: -0\.02em;[^}]*color: var\(--accent\);/.test(style) &&
  /\.lh-value \.lv-m \{[^}]*font-weight: 500;[^}]*letter-spacing: 0;[^}]*color: var\(--text-strong\);/.test(style) &&
  /\.lh-value \.lv-u \{[^}]*letter-spacing: \.14em;/.test(style) &&
  /function hmHero\(m\)[\s\S]{0,420}`<b class="lv-h">\$\{h\}<\/b><span class="lv-u">h<\/span>`/.test(app));
ok('A3 版本串 style.css v210', new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1500);
const r = await p.evaluate(() => {
  const hero = document.querySelector('.lh-hero');
  const h = document.querySelector('.lh-value .lv-h');
  const m = document.querySelector('.lh-value .lv-m');
  const u = document.querySelector('.lh-value .lv-u');
  const cs = (e) => e ? getComputedStyle(e) : null;
  return {
    text: document.querySelector('.lh-value')?.textContent,
    align: cs(hero).textAlign,
    bg: cs(hero).backgroundImage,
    hSize: parseFloat(cs(h).fontSize), hWeight: cs(h).fontWeight, hLetter: parseFloat(cs(h).letterSpacing), hColor: cs(h).color,
    mSize: m ? parseFloat(cs(m).fontSize) : 0, mWeight: m ? cs(m).fontWeight : '', mColor: m ? cs(m).color : '',
    hShadow: cs(h).textShadow,
    uLetter: u ? cs(u).letterSpacing : '',
    rows: document.querySelectorAll('.rank-item').length,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 左对齐 + 187px 档 500 字重负字距 + 小时金色 / 分钟深墨',
  r.align === 'left' && r.hSize >= 170 && r.hWeight === '500' && r.hLetter < -2 &&
  r.hShadow === 'none' && r.mSize >= 50 && r.mWeight === '500' && r.hColor !== r.mColor, r);
ok('B2 左下暖橙径向 + 150° 斜光带两层光照、无逗号、榜单与零溢出零异常',
  r.bg.includes('radial-gradient(140% 170% at 26% 100%') && r.bg.includes('linear-gradient(150deg') &&
  !r.text.includes(',') && r.rows > 30 && r.overflowX === 0 && errs.length === 0,
  { bg: r.bg.slice(0, 120), text: r.text, rows: r.rows, errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
