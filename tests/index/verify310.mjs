import { V } from '../tools/versions.mjs';
/* 第 310 轮验证：性能排查（掉帧/卡顿/闪烁）
 *  ① 首页固定背景迁到 html::before 独立合成层（消除滚动整屏重绘掉帧）
 *  ② 雨丝去掉逐根 filter: blur（160 个动画层不再每帧重算模糊）
 *  ③ 汇总视图按需首入跳过 View Transition 整页快照（避免双淡入与长帧）；resize 合并到每帧
 *  ④ 观影页空闲预排时间轴/年报后清空（首次切换不再长任务，DOM 与快照契约不变）
 * 用法：node tests/index/verify310.mjs（需本地 8895 静态服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)); }
  else { fail++; console.log('FAIL', n, '— ' + JSON.stringify(x)); }
};
const css = fs.readFileSync('docs/style.css', 'utf8');
const cssNC = css.replace(/\/\*[\s\S]*?\*\//g, '');
const app = fs.readFileSync('docs/app.js', 'utf8');
const watch = fs.readFileSync('docs/watch.js', 'utf8');
const rainCss = fs.readFileSync('docs/rain.css', 'utf8');
const rainJs = fs.readFileSync('docs/rain.js', 'utf8');
const idx = fs.readFileSync('docs/index.html', 'utf8');
const wat = fs.readFileSync('docs/watch.html', 'utf8');

console.log('== A 静态 ==');
ok('A1 首页固定背景为 html::before 独立层（fixed / z=-1 / pointer-events:none），不再 body background-attachment:fixed',
  /html::before\s*\{[^}]*position:\s*fixed;[^}]*inset:\s*0;[^}]*z-index:\s*-1;[^}]*pointer-events:\s*none;/.test(cssNC) &&
  /html::before\s*\{[\s\S]*?var\(--bg-layers\)/.test(cssNC) &&
  !/background-attachment:\s*fixed/.test(cssNC));
ok('A2 雨丝去掉 filter blur 与 --rain-blur（CSS/JS 同步）',
  !/\.rain-streak\s*\{[^}]*filter:\s*blur/.test(rainCss.replace(/\/\*[\s\S]*?\*\//g, '')) &&
  !/--rain-blur|rain-blur/.test(rainCss) && !/blur/.test(rainJs.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
ok('A3 进入 replay 跳过 View Transition（保留返回 lifetime 的 VT 与 view-fade）',
  /if \(opts\.instant \|\| v === 'replay' \|\| !document\.startViewTransition \|\| reduce\) \{ run\(\); return; \}/.test(app) &&
  /const t = document\.startViewTransition\(run\);/.test(app));
ok('A4 resize 合并到 requestAnimationFrame（每帧最多一次 fitRankRows）',
  /window\.addEventListener\('resize',\s*\(\)\s*=>\s*\{\s*if \(rankResizeRaf\) return;\s*rankResizeRaf = requestAnimationFrame\(\(\) => \{ rankResizeRaf = 0; fitRankRows\(\); \}\);/.test(app));
ok('A5 观影页预排：requestIdleCallback + 零高度隐藏 + 排完清空，DOM 不留痕',
  /function prewarmNext\(\)/.test(watch) && /requestIdleCallback/.test(watch) &&
  /visibility:hidden;height:0;overflow:hidden;pointer-events:none/.test(watch) &&
  /box\.innerHTML = ''/.test(watch) && /schedulePrewarm\(\);/.test(watch));
ok('A6 版本串已同步 style.css / app.js / rain.css / rain.js / watch.js',
  new RegExp(String.raw`style\.css\?v=${V('style.css')}["']`).test(idx) &&
  new RegExp(String.raw`app\.js\?v=${V('app.js')}["']`).test(idx) &&
  new RegExp(String.raw`rain\.css\?v=${V('rain.css')}["']`).test(idx) &&
  new RegExp(String.raw`rain\.js\?v=${V('rain.js')}["']`).test(idx) &&
  new RegExp(String.raw`watch\.js\?v=${V('watch.js')}["']`).test(wat));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','rain');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'networkidle', timeout: 40000 });
  await p.waitForTimeout(700);
  const r = await p.evaluate(() => {
    const hb = getComputedStyle(document.documentElement, '::before');
    return {
      pos: hb.position, z: hb.zIndex, pe: hb.pointerEvents,
      hasNoise: /data:image\/svg\+xml/.test(hb.backgroundImage),
      bodyImg: getComputedStyle(document.body).backgroundImage,
      rainFilter: getComputedStyle(document.querySelector('.rain-streak')).filter,
      top: document.querySelector('#lt-list .rank-item').getBoundingClientRect().top,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  ok('B1 首页背景在 fixed 伪层上、body 无背景图、雨丝 filter=none',
    r.pos === 'fixed' && r.z === '-1' && r.pe === 'none' && r.hasNoise && r.bodyImg === 'none' && r.rainFilter === 'none', r);
  await p.evaluate(() => {
    window.__lf = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lf.push(+e.duration.toFixed(1)); })
      .observe({ type: 'long-animation-frame', buffered: false });
  });
  await p.evaluate(() => document.getElementById('steve-replay').click());
  await p.waitForFunction(() => document.querySelector('.view.active')?.id === 'view-replay', { timeout: 15000 });
  await p.waitForTimeout(500);
  ok('B2 进入汇总视图直接切（未出现整页 VT 双快照长帧 >100ms），内容正常',
    await p.evaluate(() => window.__lf.every((d) => d < 100) && document.querySelectorAll('.hx-c').length === 365));
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'networkidle', timeout: 40000 });
  await p.waitForTimeout(1800);
  const pre = await p.evaluate(() => ({
    tlHidden: document.getElementById('w-tl').hidden, tlKids: document.getElementById('w-tl').children.length,
    stHidden: document.getElementById('w-stats').hidden, stKids: document.getElementById('w-stats').children.length,
    docH: document.documentElement.scrollHeight,
  }));
  ok('B3 观影页空闲预排后 DOM 清空归位（时间轴/年报仍隐藏、0 子节点）',
    pre.tlHidden && pre.tlKids === 0 && pre.stHidden && pre.stKids === 0, pre);
  await p.evaluate(() => {
    window.__lf = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lf.push(+e.duration.toFixed(1)); })
      .observe({ type: 'long-animation-frame', buffered: false });
  });
  await p.evaluate(() => document.getElementById('w-avatar').click());
  await p.waitForTimeout(450);
  const tl = await p.evaluate(() => ({ n: document.querySelectorAll('#w-tl .tl-item').length, lf: window.__lf, hidden: document.getElementById('w-tl').hidden }));
  const total = JSON.parse(fs.readFileSync('docs/data/watch/manifest.json', 'utf8')).total;
  ok(`B4 首次切时间轴不再长任务（>50ms 为 0）、${total} 条正常`,
    tl.hidden === false && tl.n === total && tl.lf.every((d) => d <= 50), tl);
  await p.evaluate(() => { window.__lf = []; document.getElementById('w-avatar').click(); });
  await p.waitForTimeout(450);
  const st = await p.evaluate(() => ({ hidden: document.getElementById('w-stats').hidden, lf: window.__lf, cards: document.querySelectorAll('#w-stats .st-card').length }));
  ok('B5 首次切年报不再长任务（>50ms 为 0）、卡片正常',
    st.hidden === false && st.lf.every((d) => d <= 50) && st.cards > 0, st);
  await ctx.close();
}
await browser.close();
ok('B6 全程零页面错误', errs.length === 0, errs);
console.log(`\n== ${pass}/${pass + fail} ==`);
process.exit(fail ? 1 : 0);
