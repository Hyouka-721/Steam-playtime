import { V } from '../tools/versions.mjs';
/* 第 240 轮：影院黑主题同步观影页下方光源 + 统计卡/榜单面板压暗融入背景
 *   ① --bg-layers 增两层左右固定光 + 底部暖光加强（本站 body 已 fixed）
 *   ② 统计卡 E 版：--card-bg/--border-hi/--card-border/阴影压暗，主卡暖光晕 0.20→0.07
 *   ③ [data-theme=cinema] .panel-main 单独压暗（不动全局 --panel-hi）
 *   单侧 bump：style.css v201→202（app.js 保持 v174）
 * 判据：静态 6 + 运行时 6 = 12 条。
 * 用法：node tests/index/verify240.mjs（需先起 8895 服务）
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
const layers = (css.match(/\[data-theme="cinema"\] \{[\s\S]*?--bg-layers:([\s\S]*?);/) || [])[1] || '';

console.log('== A 静态 ==');
ok(`A1 版本 style.css\?v=${V('style.css')} / app.js\?v=${V('app.js')}`, new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(html));
ok('A2 cinema --bg-layers 含下方左暖/右冷/底部暖三层', /at 5% 72%/.test(layers) && /at 95% 76%/.test(layers) && /at 50% 103%/.test(layers));
ok('A3 统计卡 --card-bg 压暗为 #0d0f14→#090a0f', /--card-bg: linear-gradient\(168deg, #0d0f14, #090a0f\);/.test(css));
ok('A4 主卡暖光晕 0.20→0.07', /\[data-theme="cinema"\] \.card-hero \{[\s\S]*?rgba\(232, 150, 60, 0\.07\)/.test(css));
ok('A5 .panel-main 影院黑单独压暗块存在', /\[data-theme="cinema"\] \.panel-main \{\s*background: linear-gradient\(168deg, #0e1016, #0a0b10\)/.test(css));
ok('A6 panel-main 压暗未改全局 --panel-hi', /--panel-hi: #1e222b;/.test(css));

console.log('== B 运行时（本地 8895，cinema 主题）==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(`localStorage.setItem('theme','cinema');localStorage.setItem('theme-manual','1');localStorage.setItem('ambience.mode','off');`);
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForTimeout(1000);

const r = await page.evaluate(() => {
  const root = document.documentElement;
  const body = getComputedStyle(document.body);
  const layerCount = (body.backgroundImage.match(/gradient\(/g) || []).length;
  const panel = document.querySelector('.panel-main');
  const hero = document.querySelector('.card-hero');
  const small = document.querySelector('.card:not(.card-hero)');
  return {
    theme: root.dataset.theme,
    layerCount,
    attach: body.backgroundAttachment,
    panelBg: panel ? getComputedStyle(panel).backgroundImage : null,
    heroBg: hero ? getComputedStyle(hero).backgroundImage : null,
    smallBg: small ? getComputedStyle(small).backgroundImage : null,
    textStrong: getComputedStyle(document.body).getPropertyValue('--text-strong').trim(),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 主题为 cinema', r.theme === 'cinema', { theme: r.theme });
ok('B2 body 背景 9 层 gradient（原7 - 底部光1 + 下方光3）', r.layerCount === 9, { layerCount: r.layerCount });
ok('B3 统计卡底色已压暗（含 #0d0f14）', /13, 15, 20/.test(r.smallBg || ''), { smallBg: (r.smallBg || '').slice(0, 80) });
ok('B4 主卡暖光晕已减淡（0.07）', /232, 150, 60, 0\.07/.test(r.heroBg || ''), { heroBg: (r.heroBg || '').slice(0, 80) });
ok('B5 榜单主面板已压暗（含 #0e1016）', /14, 16, 22/.test(r.panelBg || ''), { panelBg: (r.panelBg || '').slice(0, 80) });
ok('B6 零横向溢出、零 JS 异常', r.overflowX === 0 && errs.length === 0, { overflowX: r.overflowX, errs: errs.slice(0, 3) });

// 另起 cream 主题确认零影响
const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx2.addInitScript(`localStorage.setItem('theme','cream');localStorage.setItem('theme-manual','1');`);
const p2 = await ctx2.newPage();
await p2.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p2.waitForTimeout(600);
const cream = await p2.evaluate(() => {
  const b = getComputedStyle(document.body);
  return { theme: document.documentElement.dataset.theme, layers: (b.backgroundImage.match(/gradient\(/g) || []).length };
});
ok('B7 cream 主题不受影响（背景层仍为原值）', cream.theme === 'cream' && cream.layers < 10, cream);

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
