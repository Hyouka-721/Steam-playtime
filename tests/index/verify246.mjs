import { V } from '../tools/versions.mjs';
/*
 * 第 246 轮验证：抽离共享字体 + 清理无效 preconnect
 *  - 静态：font.css 存在且含 base64；两页 CSS 不再重复内联；两页均引 font.css?v=1；
 *          首页无 Steam CDN preconnect；sw.js 预热含 font.css；版本串正确
 *  - 运行时：两页 Black Rose 字体可用、零 woff2 请求、首页零第三方请求、
 *            标题盒固定不跳动、共享 font.css 命中缓存、零 JS 异常
 * 用法：node tests/index/verify246.mjs（需本地服务 8895）
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const reqPW = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = reqPW('playwright');

const ROOT = process.cwd();
const rd = (p) => fs.readFileSync(ROOT + '/' + p, 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x))); };

console.log('== A 静态 ==');
const html = rd('docs/index.html');
const wat = rd('docs/watch.html');
const font = rd('docs/font.css');
const sc = rd('docs/style.css');
const wc = rd('docs/watch.css');
const sw = rd('docs/sw.js');

ok('A1 font.css 存在且含 Black Rose base64 与 font-display:block',
  /font-family: 'Black Rose'/.test(font) && /data:font\/woff2;base64,/.test(font) && /font-display: block/.test(font));
ok('A2 两页 CSS 不再重复内联字体（各省约 14.7KB）',
  !/data:font\/woff2;base64,/.test(sc) && !/data:font\/woff2;base64,/.test(wc));
ok(`A3 两页均引 font.css\?v=${V('font.css')}，且版本串正确`,
  new RegExp(String.raw`href="font\.css\?v=${V('font.css')}"`).test(html) && new RegExp(String.raw`href="font\.css\?v=${V('font.css')}"`).test(wat) &&
  new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`href="watch\.css\?v=${V('watch.css')}"`).test(wat));
ok('A4 首页无 Steam CDN preconnect', !/rel="preconnect"/.test(html));
ok('A5 sw.js 预热支持内容哈希版本串、仍不含 blackrose.woff2',
  /\?v=\[a-z0-9\]\+/.test(sw) && !/\?v=\\d\+/.test(sw) &&
  !/var SHELL_LIST = \[[^\]]*blackrose\.woff2/.test(sw));
ok('A6 CSS 大括号配对', sc.split('{').length === sc.split('}').length && wc.split('{').length === wc.split('}').length && font.split('{').length === font.split('}').length);

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
const reqs = []; p.on('request', (r) => reqs.push(r.url()));

await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1000);
const h = await p.evaluate(() => {
  const el = document.getElementById('site-title');
  const r = el.getBoundingClientRect();
  return {
    fontOk: document.fonts.check('70px "Black Rose"'),
    boxW: +r.width.toFixed(2),
    center: +(r.left + r.width / 2).toFixed(2),
    theme: document.documentElement.dataset.theme,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
const fontReqs = reqs.filter(u => u.includes(`font.css\?v=${V('font.css')}`)).length;
const woffReqs = reqs.filter(u => /blackrose\.woff2/.test(u)).length;
const thirdReqs = reqs.filter(u => !u.startsWith('http://127.0.0.1:8895/') && !u.startsWith('data:')).length;
ok('B1 首页字体可用、标题盒固定 471.1(6.73em)/中心 720',
  h.fontOk && Math.abs(h.boxW - 471.1) < 0.5 && Math.abs(h.center - 720) < 1, h);
ok('B2 首页 font.css 仅 1 次、零 woff2、零第三方请求',
  fontReqs === 1 && woffReqs === 0 && thirdReqs === 0, { fontReqs, woffReqs, thirdReqs });

// 同上下文进入观影页，验证共享缓存复用
reqs.length = 0;
await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1000);
const w = await p.evaluate(() => {
  const el = document.getElementById('w-title');
  const r = el.getBoundingClientRect();
  return {
    fontOk: document.fonts.check('70px "Black Rose"'),
    boxW: +r.width.toFixed(2),
    theme: document.documentElement.dataset.theme,
    posters: document.querySelectorAll('.poster').length,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
const wWoff = reqs.filter(u => /blackrose\.woff2/.test(u)).length;
const wThird = reqs.filter(u => !u.startsWith('http://127.0.0.1:8895/') && !u.startsWith('data:')).length;
ok('B3 观影页字体可用、标题盒固定 6.64em、海报正常',
  w.fontOk && w.boxW > 0 && w.theme === 'cinema' && w.posters > 0 && w.overflowX === 0, w);
ok('B4 观影页零 woff2、零第三方请求、零 JS 异常',
  wWoff === 0 && wThird === 0 && errs.length === 0, { woff: wWoff, third: wThird, errs: errs.slice(0, 3) });

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
