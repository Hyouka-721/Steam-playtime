/* online205.mjs — 第 205 轮上线复验：短评艺术字 + 购买时间
 *
 * ① 指纹：线上 watch.html / index.html 版本 81/69/170；线上 css/js 与本地字节（EOL 归一）全等；
 * ② 观影页：英文短评 span 实际字号为父级 1.14 倍、字体 Different、中文走楷体族、文本不丢；
 * ③ GameTime：档案抽屉「购买时间」= 2022.01.03，「末次游玩」消失；
 * ④ 两页零 JS 异常。全程只读，--no-proxy-server。
 *
 * 用法：node tests/online/online205.mjs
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
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });

console.log('== A 线上指纹 ==');
await page.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 60000 });
const fp = await page.evaluate(async ({ site }) => {
  const get = async (u) => {
    const r = await fetch(site + u, { cache: 'reload' });
    return { status: r.status, text: await r.text() };
  };
  const cb = Date.now();
  const [wh, ix, wc, wj, ap] = await Promise.all([
    get('watch.html?cb=' + cb), get('index.html?cb=' + cb),
    get('watch.css?v=81&cb=' + cb), get('watch.js?v=69&cb=' + cb), get('app.js?v=170&cb=' + cb),
  ]);
  return {
    statuses: [wh.status, ix.status, wc.status, wj.status, ap.status],
    watchTags: (wh.text.match(/watch\.(?:css|js)\?v=\d+/g) || []),
    appTag: (ix.text.match(/app\.js\?v=\d+/) || [])[0],
    css: wc.text, js: wj.text, app: ap.text,
  };
}, { site: SITE });

ok('A1 线上版本：watch 81/69、app 170',
  fp.watchTags.includes('watch.css?v=81') && fp.watchTags.includes('watch.js?v=69') && fp.appTag === 'app.js?v=170',
  { watch: fp.watchTags, app: fp.appTag });
ok('A2 五个资源均 200', fp.statuses.every((s) => s === 200), fp.statuses);
ok('A3 线上 css/js 与本地逐字节一致（EOL 归一 MD5）',
  md5(fp.css) === md5(rd('watch.css')) && md5(fp.js) === md5(rd('watch.js')) && md5(fp.app) === md5(rd('app.js')),
  { css: md5(fp.css).slice(0, 8), js: md5(fp.js).slice(0, 8), app: md5(fp.app).slice(0, 8) });

console.log('== B 观影页短评字体 ==');
await page.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#w-grid .poster-note', { timeout: 30000 });
const font = await page.evaluate(() => {
  const notes = [...document.querySelectorAll('#w-grid .poster-note')];
  const en = notes.find((n) => {
    const s = [...n.querySelectorAll('.w-note-en')];
    return s.length === 1 && n.textContent.trim() === s[0].textContent.trim();
  });
  const zh = notes.find((n) => !n.querySelector('.w-note-en'));
  const span = en?.querySelector('.w-note-en');
  const cs = (e) => e ? getComputedStyle(e) : null;
  return {
    enText: en?.textContent.trim() ?? null,
    spanText: span?.textContent.trim() ?? null,
    zhFam: cs(zh)?.fontFamily ?? null,
    spanFam: cs(span)?.fontFamily ?? null,
    parentFam: cs(en)?.fontFamily ?? null,
    ratio: span && en ? parseFloat(cs(span).fontSize) / parseFloat(cs(en).fontSize) : null,
    style: cs(span)?.fontStyle ?? null,
  };
});
ok('B1 纯英文短评文本未丢', !!font.spanText && font.enText === font.spanText, font.enText);
ok('B2 中文走楷体族、英文走 Palatino 且与中文不同',
  /Kaiti|STKaiti|KaiTi/.test(font.zhFam || '') &&
  /Palatino|Baskerville|Georgia/.test(font.spanFam || '') && font.spanFam !== font.parentFam,
  { zh: font.zhFam, en: font.spanFam });
ok('B3 英文实际字号为 1.14 倍、斜体', Math.abs((font.ratio || 0) - 1.14) < 0.02 && font.style === 'italic', font.ratio);

console.log('== C GameTime 购买时间 ==');
await page.goto(SITE + 'index.html?cb=' + Date.now(), { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#lt-list .rank-item[data-appid="431960"]', { timeout: 30000 });
await page.click('#lt-list .rank-item[data-appid="431960"]');
await page.waitForSelector('#gd.is-open', { timeout: 15000 });
const kpi = await page.evaluate(() => [...document.querySelectorAll('#gd-kpis .gd-kpi')].map((e) => ({
  k: e.querySelector('.gd-kpi-k')?.textContent.trim(),
  v: e.querySelector('.gd-kpi-v')?.textContent.trim(),
})));
const buy = kpi.find((x) => x.k === '购买时间');
ok('C1 抽屉有「购买时间」且无「末次游玩」', !!buy && !kpi.some((x) => x.k === '末次游玩') && kpi.length === 4, kpi);
ok('C2 Wallpaper Engine 购买日期 = 2022.01.03', buy?.v === '2022.01.03', buy?.v);
ok('D 两页全程零 JS 异常', errs.length === 0, errs);

await browser.close();
console.log(`\n第 205 轮线上复验：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
