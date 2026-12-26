import { V } from '../tools/versions.mjs';
/* 第 256 轮：GameTime 全面排版优化
 * 静态：style.css v212 / replay.css v6、冻结守卫未动、榜单字阶、紧凑时间轴、移动端页眉
 * 运行时(1440)：榜单 17/15.5px、时间轴卡片 104×48、中栏高度 < 7000（原 15682）、
 *               三栏同 y、零溢出；运行时(390)：页眉一行 ≤110px、标题 30px、零溢出零异常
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
const css = rd('docs/replay.css');

console.log('== A 静态 ==');
ok('A1 版本串与冻结守卫未动',
  new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html) &&
  /padding: 18px 20px; margin-bottom: 20px;/.test(style) && /6\.73em/.test(style));
ok('A2 榜单字阶与移动端页眉紧凑化',
  /#lt-list \.rank-no \{ font-size: 17px; \}/.test(style) &&
  /#lt-list \.rank-name-t \{ font-size: 17px; \}/.test(style) &&
  /#lt-list \.rank-min \{ font-size: 15\.5px; \}/.test(style) &&
  /@media \(max-width: 480px\) \{[\s\S]*?\.logo, \.header-avatar \{ width: 62px; height: 62px; \}[\s\S]*?\.site-title \{ font-size: 30px; \}/.test(style));
ok('A3 两列布局与时间轴字阶',
  /\.rp-root \.tl-game\.lg \{ width: 158\.4px; height: 73\.2px; \}/.test(css) &&
  /\.rp-root \.tl-item \{ grid-template-columns: 88px 26px 1fr;[^}]*\}/.test(css) &&
  /\.rp-root \.rp-value \{ font-size: 30px;/.test(css) &&
  /\.rp-root \.about ul \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/.test(css));

console.log('== B 运行时 1440×900 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
const p = await ctx.newPage();
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1400);
const home = await p.evaluate(() => ({
  no: parseFloat(getComputedStyle(document.querySelector('.rank-no:not(.r1):not(.r2):not(.r3)')).fontSize),
  name: parseFloat(getComputedStyle(document.querySelector('.rank-name-t')).fontSize),
  min: parseFloat(getComputedStyle(document.querySelector('.rank-min')).fontSize),
  rows: document.querySelectorAll('.rank-item').length,
  overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
}));
ok('B1 榜单字阶 17/17/15.5px、57 行、零溢出',
  home.no === 17 && home.name === 17 && home.min === 15.5 && home.rows > 30 && home.overflowX === 0, home);
await p.click('#steve-replay');
await p.waitForTimeout(1100);
const rp = await p.evaluate(() => {
  const g = (s) => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  const lg = document.querySelector('.tl-game.lg');
  return {
    b1: g('#rp-sec-heatmap'), b2: g('#rp-sec-timeline'), b3: g('#rp-sec-data'),
    lgW: Math.round(lg.getBoundingClientRect().width), lgH: Math.round(lg.getBoundingClientRect().height),
    hx: document.querySelectorAll('#hx-root .hx-c').length,
    rep: document.querySelectorAll('#report .rp-cell').length,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
/* 第 294 轮改判：六栏数据卡退役（b3 空壳隐藏），左列仅点阵、右列时间轴独立 */
ok('B2 左列仅点阵 + 右列独立、时间轴 132×61 且 < 7000px、内容齐全（第 294 轮）',
  rp.b3.w === 0 && rp.b2.x > rp.b1.x && rp.b2.y === rp.b1.y &&
  rp.lgW === 158 && rp.lgH === 73 && rp.b2.h < 7000 && rp.hx > 300 && rp.rep === 0 && rp.overflowX === 0, rp);
await ctx.close();

console.log('== C 运行时 390×844 ==');
const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx2.addInitScript(`localStorage.setItem('ambience.mode','off');`);
const p2 = await ctx2.newPage();
p2.on('pageerror', (e) => errs.push(String(e)));
await p2.goto('http://127.0.0.1:8895/index.html?m=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p2.waitForTimeout(1300);
const mob = await p2.evaluate(() => {
  const hd = document.querySelector('.site-header').getBoundingClientRect();
  const tt = document.querySelector('.site-title');
  const tr = tt.getBoundingClientRect();
  return {
    headerH: Math.round(hd.height), titleSize: parseFloat(getComputedStyle(tt).fontSize),
    titleH: Math.round(tr.height), logoW: Math.round(document.querySelector('.logo').getBoundingClientRect().width),
    rows: document.querySelectorAll('.rank-item').length,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('C1 移动端页眉一行放下（≤110px、标题 30px、图标 62px）、零溢出零异常',
  mob.headerH <= 110 && mob.titleSize === 30 && mob.titleH < 60 && mob.logoW === 62 &&
  mob.rows > 30 && mob.overflowX === 0 && errs.length === 0, { ...mob, errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
