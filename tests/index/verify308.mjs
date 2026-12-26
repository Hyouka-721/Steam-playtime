import { V } from '../tools/versions.mjs';
/* 第 308 轮：
 *  1) 打开单游戏抽屉时，隐藏滚动条不再让背景横向跳动（仅在经典滚动条占位时预留 gutter）；
 *  2) 主界面榜单游戏行之间的垂直间距为 4px（桌面与窄屏一致）。
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
  else { fail++; console.log('FAIL', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
};
const html = fs.readFileSync('docs/index.html', 'utf8');
const js = fs.readFileSync('docs/app.js', 'utf8');
const css = fs.readFileSync('docs/style.css', 'utf8');
const cssNoCmt = css.replace(/\/\*[\s\S]*?\*\//g, '');
const jsNoCmt = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

console.log('== A 静态 ==');
ok('A1 仅在 html.gd-gutter 下预留滚动条槽位，不全局预留',
  /html\.gd-gutter\s*\{\s*scrollbar-gutter:\s*stable;\s*\}/.test(cssNoCmt) &&
  !/html\s*\{[^}]*scrollbar-gutter/.test(cssNoCmt) && /body\.gd-lock\s*\{\s*overflow:\s*hidden;\s*\}/.test(cssNoCmt));
ok('A2 app.js：经典滚动条占位时加 gd-gutter，开合成对切换',
  /innerWidth\s*-\s*document\.documentElement\.clientWidth\s*>\s*0/.test(jsNoCmt) &&
  /classList\.add\('gd-gutter'\)/.test(jsNoCmt) && /classList\.remove\('gd-gutter'\)/.test(jsNoCmt));
ok('A3 版本串 style.css / app.js 由 stamp 动态匹配',
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) &&
  new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html));
ok('A4 榜单行间距 4px（.rank-list gap）与顶部留白 5px',
  /\.rank-list\s*\{[^}]*gap:\s*4px;[^}]*padding-top:\s*5px;/.test(cssNoCmt));

console.log('== B 运行时 1440×900 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'networkidle', timeout: 40000 });
  await p.waitForTimeout(900);
  await p.evaluate(() => scrollTo(0, 240));
  await p.waitForTimeout(120);
  const geo = () => p.evaluate(() => {
    const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: +b.x.toFixed(1), w: +b.width.toFixed(1) }; };
    return {
      y: window.scrollY,
      sbw: window.innerWidth - document.documentElement.clientWidth,
      gutter: document.documentElement.classList.contains('gd-gutter'),
      lock: document.body.classList.contains('gd-lock'),
      title: r('.site-title'), hero: r('.lh-hero'), avatar: r('.header-avatar'),
    };
  });
  const before = await geo();
  await p.evaluate(() => {
    const el = [...document.querySelectorAll('#lt-list .rank-item[role=button]')]
      .find((e) => { const r = e.getBoundingClientRect(); return r.top > 190 && r.bottom < innerHeight; });
    el.click();
  });
  await p.waitForTimeout(450);
  const open = await geo();
  ok('B1 打开抽屉：保留滚动位置、只加 body.gd-lock，覆盖式滚动条不加 gd-gutter',
    open.lock && open.y === before.y && (before.sbw > 0 ? open.gutter : !open.gutter),
    { before, open });
  ok('B2 打开抽屉：标题 / 主区 / 头像横向几何不变',
    JSON.stringify(before.title) === JSON.stringify(open.title) &&
    JSON.stringify(before.hero) === JSON.stringify(open.hero) &&
    JSON.stringify(before.avatar) === JSON.stringify(open.avatar),
    { before, open });
  await p.keyboard.press('Escape');
  await p.waitForTimeout(450);
  const closed = await geo();
  ok('B3 关闭抽屉：解锁、移除 gutter、滚动位置与几何复原',
    !closed.lock && !closed.gutter && closed.y === before.y &&
    JSON.stringify(closed.title) === JSON.stringify(before.title) &&
    JSON.stringify(closed.hero) === JSON.stringify(before.hero) &&
    JSON.stringify(closed.avatar) === JSON.stringify(before.avatar),
    { before, closed });
  const gaps = await p.evaluate(() => {
    const list = document.querySelector('#lt-list');
    const rows = [...list.querySelectorAll(':scope > .rank-item')];
    const cs = getComputedStyle(list);
    return {
      css: cs.rowGap, padTop: cs.paddingTop,
      px: rows.slice(0, 3).map((e, i) => i ? +(e.getBoundingClientRect().top - rows[i - 1].getBoundingClientRect().bottom).toFixed(2) : null).slice(1),
    };
  });
  ok('B4 桌面榜单游戏行间距 = 4px（顶部留白 5px）',
    gaps.css === '4px' && gaps.px.every((g) => Math.abs(g - 4) < 0.05) && gaps.padTop === '5px', gaps);
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'networkidle', timeout: 40000 });
  await p.waitForTimeout(900);
  const gap = await p.evaluate(() => {
    const rows = [...document.querySelectorAll('#lt-list > .rank-item')];
    const a = rows[0].getBoundingClientRect(), b = rows[1].getBoundingClientRect();
    return { css: getComputedStyle(document.querySelector('#lt-list')).rowGap, px: +(b.top - a.bottom).toFixed(2), rowH: +a.height.toFixed(1) };
  });
  ok('B5 窄屏 390px 榜单行间距同样 4px', gap.css === '4px' && Math.abs(gap.px - 4) < 0.05, gap);
  await ctx.close();
}
await browser.close();
ok('B6 全程零页面错误', errs.length === 0, errs);
console.log(`\n== ${pass}/${pass + fail} ==`);
process.exit(fail ? 1 : 0);
