import { V } from '../tools/versions.mjs';
/*
 * 第 324 轮验证：彻底删除门户页（home.html / home.css / home.js / poems.js + 独占图片）
 *   A 静态：文件已删、两页与 manifest 无残留引用、根地址跳转脚本已移除、版本串同步
 *   B 运行时：根地址 / 直接进入 Game Time（不跳转、57 行/12 柱/零溢出）、
 *            home.html 返回 404、watch 返回链接直达 index.html、全程零异常
 * 用法：node tests/index/verify324.mjs（需本地服务 8895）
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)); }
  else { fail++; console.log('FAIL', n, '— ' + JSON.stringify(x)); }
};
const idx = fs.readFileSync('docs/index.html', 'utf8');
const wat = fs.readFileSync('docs/watch.html', 'utf8');
const man = fs.readFileSync('docs/manifest.webmanifest', 'utf8');
const sw = fs.readFileSync('docs/sw.js', 'utf8');

console.log('== A 静态 ==');
ok('A1 门户四文件与四张独占图片已删除',
  ['docs/home.html', 'docs/home.css', 'docs/home.js', 'docs/poems.js',
   'docs/img/avatar-hyouka-b5c4c979.webp', 'docs/img/wallpaper-sketch-10e388d7.webp',
   'docs/img/favicon-home-32-b51ad21c.png', 'docs/img/apple-touch-icon-home-b51ad21c.png']
    .every((f) => !fs.existsSync(f)));
ok('A2 两页与 manifest 无门户残留；watch 返回链接改为 index.html，start_url 去掉 ?stay=1',
  !/home\.html|home\.css|home\.js|poems\.js|stay=1/.test(idx) &&
  !/home\.html|home\.css|home\.js|poems\.js|stay=1/.test(wat) &&
  /<a class="w-home" href="index\.html"/.test(wat) &&
  /"start_url": "\.\/index\.html"/.test(man));
ok('A3 index 根地址跳转脚本已移除（无 dirVisit / location.replace(home.html)）',
  !/dirVisit|location\.replace\('home\.html'\)/.test(idx));
ok('A4 版本串已同步（tokens.css / style.css / app.js / watch.css / watch.js）',
  new RegExp(String.raw`tokens\.css\?v=${V('tokens.css')}`).test(idx) &&
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(idx) &&
  new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(idx) &&
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}`).test(wat) &&
  new RegExp(String.raw`watch\.js\?v=${V('watch.js')}`).test(wat));
ok('A5 SW 壳缓存名由 stamp 自动跟随版本戳，旧门户缓存随 activate 清理',
  /var SHELL = 'app-shell-[a-z0-9]{8}';/.test(sw));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/', { waitUntil: 'load', timeout: 40000 });
  await p.waitForSelector('#lt-list .rank-item', { state: 'visible', timeout: 30000 });
  await p.waitForTimeout(900);
  const r = await p.evaluate(() => ({
    url: location.href, path: location.pathname, title: document.title,
    rows: document.querySelectorAll('#lt-list .rank-item').length,
    toggle: document.getElementById('tail-toggle')?.textContent.trim(),
    bars: document.querySelectorAll('#lh-weeks .lw-bar').length,
    homeRefs: document.querySelectorAll('a[href*="home"], img[src*="home"], link[href*="home"]').length,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  ok('B1 根地址 / 直接进入 Game Time（不跳转 home.html），榜单 57 行 / 12 月柱 / 零溢出',
    r.path === '/' && r.title === 'Game Time' && r.rows === 57 &&
    r.toggle === '其余 42 ▾' && r.bars === 12 && r.homeRefs === 0 && r.overflowX === 0, r);
  await ctx.close();
}
{
  const res = await fetch('http://127.0.0.1:8895/home.html');
  ok('B2 home.html 已从发布目录消失（本地服务返回 404）', res.status === 404, { status: res.status });
}
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/watch.html', { waitUntil: 'load', timeout: 40000 });
  await p.waitForSelector('.poster', { timeout: 30000 });
  await p.waitForTimeout(900);
  const w = await p.evaluate(() => ({
    posters: document.querySelectorAll('.poster').length,
    backHref: document.querySelector('.w-home')?.getAttribute('href'),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  await p.click('.w-home');
  await p.waitForSelector('#lt-list .rank-item', { state: 'visible', timeout: 30000 });
  const back = await p.evaluate(() => ({ path: location.pathname, title: document.title }));
  const total = JSON.parse(fs.readFileSync('docs/data/watch/manifest.json', 'utf8')).total;
  ok(`B3 Watchlist 正常（${total} 张海报）；点返回直接进入 Game Time`,
    w.posters === total && w.backHref === 'index.html' && w.overflowX === 0 &&
    /index\.html$/.test(back.path) && back.title === 'Game Time', { w, back });
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/', { waitUntil: 'load', timeout: 40000 });
  await p.waitForSelector('#lt-list .rank-item', { state: 'visible', timeout: 30000 });
  await p.waitForTimeout(800);
  const m = await p.evaluate(() => ({
    title: document.title,
    rows: document.querySelectorAll('#lt-list .rank-item').length,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  ok('B4 390px 根地址同样直达 Game Time 且零横向溢出',
    m.title === 'Game Time' && m.rows === 57 && m.overflowX === 0, m);
  await ctx.close();
}
ok('C 全程零页面异常', errs.length === 0, errs.slice(0, 3));
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
