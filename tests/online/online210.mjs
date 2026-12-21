/* online210.mjs — 第 210 轮上线复验：亮色主题次级字体与暗色一致
 *
 * ① 指纹：线上 index.html 版本 style 198 / app 172；线上 css 与本地字节（EOL 归一）全等；
 * ② 静态：线上 style.css 里 cream 下 cv-small/cv-mid 的 400 弱化规则已移除；
 * ③ 运行时：两主题下 .cv-small/.cv-mid 全部 500 字重、逐项相等、与主卡 lv-m 一致；
 * ④ 页面零 JS 异常。全程只读，--no-proxy-server。
 *
 * 用法：node tests/online/online210.mjs
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import crypto from 'node:crypto';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');

const SITE = process.env.ONLINE_SITE || 'https://hyouka-721.github.io/Steam-playtime/';
const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS ', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL ', n, '— ' + JSON.stringify(x)));
};
const md5 = (s) => crypto.createHash('md5').update(Buffer.from(String(s).replace(/\r\n/g, '\n'), 'utf8')).digest('hex');
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });

console.log('== A 线上指纹 ==');
await page.goto(SITE + 'index.html?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 60000 });
const fp = await page.evaluate(async ({ site }) => {
  const get = async (u) => { const r = await fetch(site + u, { cache: 'reload' }); return { status: r.status, text: await r.text() }; };
  const cb = Date.now();
  const [ix, sc, ap] = await Promise.all([
    get('index.html?cb=' + cb), get('style.css?v=204&cb=' + cb), get('app.js?v=175&cb=' + cb),
  ]);
  return {
    statuses: [ix.status, sc.status, ap.status],
    cssTag: (ix.text.match(/style\.css\?v=\d+/) || [])[0],
    appTag: (ix.text.match(/app\.js\?v=\d+/) || [])[0],
    style: sc.text, app: ap.text,
  };
}, { site: SITE });

ok('A1 线上版本：style.css?v=204 / app.js?v=175',
  fp.cssTag === 'style.css?v=204' && fp.appTag === 'app.js?v=175', { css: fp.cssTag, app: fp.appTag });
ok('A2 三个资源均 200', fp.statuses.every((s) => s === 200), fp.statuses);
ok('A3 线上 style/app 与本地逐字节一致（EOL 归一 MD5）',
  md5(fp.style) === md5(rd('style.css')) && md5(fp.app) === md5(rd('app.js')),
  { style: md5(fp.style).slice(0, 8), app: md5(fp.app).slice(0, 8) });
ok('A4 线上 style.css 已移除 cream 下 cv-small/cv-mid 的 400 弱化规则',
  !/\[data-theme="cream"\][^{}]*\.cv-(small|mid)[^{}]*font-weight:\s*400/.test(fp.style) &&
  !/font-weight:\s*400;\s*color:\s*var\(--text-dim\)/.test(fp.style));

console.log('== B 两主题次级字一致（线上渲染） ==');
await page.waitForSelector('.card-value', { timeout: 30000 });
await page.waitForTimeout(400);
async function snap(theme) {
  await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
  await page.waitForTimeout(150);
  return page.evaluate(() => {
    const pick = (sel) => [...document.querySelectorAll(sel)];
    const info = (el) => {
      const s = getComputedStyle(el);
      return { cls: el.className, text: el.textContent.trim(), weight: s.fontWeight, size: s.fontSize, color: s.color };
    };
    return {
      small: pick('.card-value .cv-small').map(info),
      mid: pick('.card-value .cv-mid').map(info),
      lvM: pick('.card-hero .card-value .lv-m').map(info),
    };
  });
}
const cream = await snap('cream');
const cinema = await snap('cinema');
const allSub = (s) => [...s.small, ...s.mid];
ok('B1 亮色次级字（cv-small/cv-mid）全部 500 字重',
  cream.small.length > 0 && cream.mid.length > 0 && allSub(cream).every((x) => x.weight === '500'),
  [...new Set(allSub(cream).map((x) => x.weight))]);
ok('B2 暗色次级字全部 500 字重',
  cinema.small.length > 0 && cinema.mid.length > 0 && allSub(cinema).every((x) => x.weight === '500'),
  [...new Set(allSub(cinema).map((x) => x.weight))]);
ok('B3 两主题次级字逐项相等（字重+字号）',
  allSub(cream).length === allSub(cinema).length &&
  allSub(cream).every((x, i) => x.weight === allSub(cinema)[i].weight && x.size === allSub(cinema)[i].size),
  { cream: [...new Set(allSub(cream).map((x) => x.weight + '/' + x.size))], cinema: [...new Set(allSub(cinema).map((x) => x.weight + '/' + x.size))] });
ok('B4 次级字字重与主卡分钟数字（lv-m）一致',
  cream.lvM.length > 0 && cream.lvM.every((x) => x.weight === '500') &&
  allSub(cream).every((x) => x.weight === cream.lvM[0].weight),
  { lvMWeight: [...new Set(cream.lvM.map((x) => x.weight))] });
ok('Z 全程零 JS 异常', errs.length === 0, errs);

await browser.close();
console.log(`\n第 210 轮线上复验：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
