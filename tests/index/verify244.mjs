import { V } from '../tools/versions.mjs';
/* 第 244 轮：彻底清理影院黑主题与主题切换动画的残留（第242轮已删主体，本轮收尾）
 *   ① fx.js 删主题变化 MutationObserver + refreshColors 死函数（底噪仍由 resize→buildDust 生成）
 *   ② style.css 删 .toast/@keyframes toast-in（首页无 toast 调用）、清理 cinema/liquid 历史注释
 *   ③ .header-avatar 交互样式曾随主题切换删除；第245轮起作为氛围快捷开关恢复（本脚本断言同步更新）
 *   ④ 删主题切换动画原型 开发文档/prototypes/b8-ripple-theme.html + 导航链接
 *   ⑤ bump fx.js v19→20（两页引用）、style.css v204→205；app.js 保持 v175
 *   观影页 watch.* 与门户页 home.* 零改动（fx.js 共用但删的监听对纯单主题页无影响）
 * 判据：静态 8 + 运行时 9 = 17 条。
 * 用法：node tests/index/verify244.mjs（需先起 8895 服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const rd = (p) => fs.readFileSync(ROOT + p, 'utf8');
const app = rd('docs/app.js'), fx = rd('docs/fx.js'), css = rd('docs/style.css');
const idx = rd('docs/index.html'), watch = rd('docs/watch.html');
const protoNav = rd('开发文档/prototypes/index.html');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x)));
};

console.log('== A 静态 ==');
ok('A1 版本：style.css / fx.js / app.js 与内容哈希一致', new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(idx) && new RegExp(String.raw`fx\.js\?v=${V('fx.js')}`).test(idx) && new RegExp(String.raw`fx\.js\?v=${V('fx.js')}`).test(watch) && new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(idx));
ok('A2 fx.js 主题监听与 refreshColors 已删', !/MutationObserver\(refreshColors\)/.test(fx) && !/function refreshColors\(\)/.test(fx) && /attributeFilter: \['data-theme'\]/.test(fx) === false);
ok('A3 fx.js 底噪仍由 resize→buildDust 生成', /function buildDust\(\)/.test(fx) && /readColor\(\);\s*\n\s*resize\(\)/.test(fx));
// 去掉注释再判（"已删"说明性注释里也会提到这些词）
const codeOnly = css.replace(/\/\*[\s\S]*?\*\//g, '');
ok('A4 style.css 无 .toast / toast-in 死代码（除注释）', !/\.toast\s*\{/.test(codeOnly) && !/@keyframes toast-in/.test(codeOnly));
ok('A5 .header-avatar 交互样式随第245轮氛围快捷开关恢复（历史244断言已退役）', /\.header-avatar\s*\{[^}]*cursor:\s*pointer/.test(codeOnly) && /\.header-avatar:hover/.test(codeOnly) && /\.header-avatar:focus-visible/.test(codeOnly));
ok('A6 .header-avatar transition 跨页契约保留', /\.header-avatar \{[\s\S]*?transition: transform \.18s ease;/.test(css));
ok('A7 原型文件 b8-ripple-theme.html 已删且导航无链接', !fs.existsSync(ROOT + '开发文档/prototypes/b8-ripple-theme.html') && !/b8-ripple-theme/.test(protoNav));
ok('A8 观影页仍纯 cinema、头像仍可点', /data-theme="cinema"/.test(watch) && /\.w-avatar \{[^}]*cursor: pointer/.test(rd('docs/watch.css')));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const mk = async (url, script) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  if (script) await ctx.addInitScript(script);
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto('http://127.0.0.1:8895/' + url + '?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await page.waitForTimeout(1200);
  return { ctx, page, errs };
};
// 首页
const h = await mk('index.html');
const home = await h.page.evaluate(() => {
  const av = document.querySelector('.header-avatar');
  const cs = av ? getComputedStyle(av) : null;
  return {
    theme: document.documentElement.dataset.theme,
    cursor: cs ? cs.cursor : null,
    transition: cs ? cs.transitionDuration : null,
    focusable: av ? (av.hasAttribute('tabindex') || av.getAttribute('role') === 'button') : null,
    cards: document.querySelectorAll('.card').length,
    toast: !!document.querySelector('.toast'),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 首页固定 cream', home.theme === 'cream', { theme: home.theme });
ok('B2 头像第245轮起为氛围快捷开关（手型/可聚焦）', home.cursor === 'pointer' && home.focusable, { cursor: home.cursor, focusable: home.focusable });
ok('B3 头像 transition 契约 .18s 保留', home.transition === '0.18s', { transition: home.transition });
ok('B4 五卡正常、无 toast、零溢出', home.cards === 5 && !home.toast && home.overflowX === 0, home);
ok('B5 首页零 JS 异常', h.errs.length === 0, { errs: h.errs.slice(0, 3) });
// 视图切换仍正常
await h.page.click('#card-games');
await h.page.waitForTimeout(600);
const view = await h.page.evaluate(() => ({ hash: location.hash, active: document.querySelector('.view.active')?.id }));
ok('B6 视图切换仍正常', view.hash.includes('timeline') && view.active === 'view-timeline', view);
await h.ctx.close();
// 观影页（fx.js 共用）
const w = await mk('watch.html');
const watchState = await w.page.evaluate(() => ({
  theme: document.documentElement.dataset.theme,
  cursor: getComputedStyle(document.querySelector('.w-avatar')).cursor,
  posters: document.querySelectorAll('.poster').length,
  fx: !!document.getElementById('fx-canvas'),
  overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
}));
ok('B7 观影页仍纯 cinema、头像可点', watchState.theme === 'cinema' && watchState.cursor === 'pointer', watchState);
ok('B8 观影页海报/fx 正常零溢出', watchState.posters > 0 && watchState.fx && watchState.overflowX === 0, watchState);
ok('B9 观影页零 JS 异常', w.errs.length === 0, { errs: w.errs.slice(0, 3) });
await w.ctx.close();
// 门户页（fx.js / rain.css 共用）
const hp = await mk('home.html');
const portal = await hp.page.evaluate(() => ({ theme: document.documentElement.dataset.theme, overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
ok('B10 门户页正常', portal.theme === 'cream' && portal.overflowX === 0, portal);
ok('B11 门户页零 JS 异常', hp.errs.length === 0, { errs: hp.errs.slice(0, 3) });
await hp.ctx.close();

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
