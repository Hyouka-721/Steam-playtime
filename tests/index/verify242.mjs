import { V } from '../tools/versions.mjs';
/* 第 242 轮：Game Time 首页放弃影院黑、固定暖阳米单主题（彻底移除主题切换与液体动画）
 *   ① index.html 首屏脚本写死 data-theme=cream（不再读 localStorage/时钟/系统偏好）
 *   ② 移除主题按钮 #theme-light（改纯装饰 .header-avatar）
 *   ③ 移除液体揭示 SVG defs（#liquidClip/#liquidPath）
 *   ④ app.js 删 THEMES/applyTheme/液体动画整套；rankColor 固定浅色档
 *   ⑤ style.css 删全部 [data-theme=cinema] 规则与 #liquid-reveal 样式
 *   ⑥ 观影页 watch.html/watch.css/watch.js 零改动（独立纯暗色界面）
 *   版本 bump：style.css v203→204、app.js v174→175
 * 判据：静态 8 + 运行时 6 = 14 条。
 * 用法：node tests/index/verify242.mjs（需先起 8895 服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');
const html = rd('index.html');
const app = rd('app.js');
const css = rd('style.css');
const watchHtml = rd('watch.html');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x)));
};

console.log('== A 静态 ==');
ok(`A1 版本 style.css\?v=${V('style.css')} / app.js\?v=${V('app.js')}`, new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(html));
ok('A2 首屏脚本写死 cream（无 localStorage/时钟/系统偏好）', /document\.documentElement\.dataset\.theme = 'cream';/.test(html) && !/getItem\('theme'\)/.test(html) && !/bySky|prefers-color-scheme/.test(html));
ok('A3 主题按钮 #theme-light 已移除（头像现为氛围开关，非主题）', !/id="theme-light"/.test(html) && !/aria-label="切换(浅色|深色|主题)/.test(html));
ok('A4 液体揭示 SVG defs 已移除', !/id="liquidClip"/.test(html) && !/id="liquidPath"/.test(html));
ok('A5 app.js 主题/液体动画整套已移除', !/const THEMES|function applyTheme|applyThemeLiquid|function liquidPath|buildLiquidReveal|syncThemeUi/.test(app));
ok('A6 rankColor 固定浅色档（无 cinema/dark 分支）', /function rankColor\(t\)/.test(app) && /const sat = 14 \+ t \* 58/.test(app) && !/const dark =/.test(app));
ok('A7 style.css 无 cinema 规则与液体揭示样式', !/^\[data-theme="cinema"\]/m.test(css) && !/^#liquid-reveal/m.test(css) && !/^html\.liquid-vt/m.test(css));
ok('A8 观影页仍为纯影院黑单主题（零改动）', /<html lang="zh-CN" data-theme="cinema">/.test(watchHtml));

console.log('== B 运行时（本地 8895）==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
// 即便 localStorage 里存了 cinema，也应被首屏脚本覆盖为 cream
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(`localStorage.setItem('theme','cinema');localStorage.setItem('theme-manual','1');`);
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1200);
const r = await p.evaluate(() => {
  const avatar = document.querySelector('.header-avatar');
  const rankBar = document.querySelector('.rank-bar > span[data-t]');
  return {
    theme: document.documentElement.dataset.theme,
    themeBtn: !!document.getElementById('theme-light'),
    avatarInteractive: !!(avatar && (avatar.getAttribute('role') === 'button' || avatar.hasAttribute('tabindex'))),
    liquidDefs: !!document.getElementById('liquidClip'),
    bodyBg: getComputedStyle(document.body).backgroundColor,
    rankBarColor: rankBar ? getComputedStyle(rankBar).backgroundColor : null,
    cardCount: document.querySelectorAll('.card').length,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 即便 localStorage=cinema，主题仍固定 cream', r.theme === 'cream', { theme: r.theme });
ok('B2 无主题按钮；头像第245轮起为氛围开关（可交互）', !r.themeBtn && r.avatarInteractive, { themeBtn: r.themeBtn, avatarInteractive: r.avatarInteractive });
ok('B3 无液体揭示 defs', !r.liquidDefs, { liquidDefs: r.liquidDefs });
ok('B4 页面为暖阳米底色', r.bodyBg === 'rgb(251, 247, 241)', { bodyBg: r.bodyBg });
ok('B5 五张统计卡正常、榜单条浅色档色阶', r.cardCount === 5 && !!r.rankBarColor, { cardCount: r.cardCount, rankBarColor: r.rankBarColor });
ok('B6 零横向溢出、零 JS 异常', r.overflowX === 0 && errs.length === 0, { overflowX: r.overflowX, errs: errs.slice(0, 3) });
// 视图切换仍正常（state.vt 逻辑未坏）
await p.click('#card-games');
await p.waitForTimeout(600);
const view = await p.evaluate(() => ({ hash: location.hash, active: document.querySelector('.view.active')?.id }));
ok('B7 视图切换仍正常', view.hash.includes('timeline') && view.active === 'view-timeline', view);

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
