/* online207_watch.mjs — 第 207 轮上线复验：评分格式（满分 10 例外）+ 浮层标签按钮固定
 * 顺带复验第 206 轮（单日峰值时长+日期同行，本次一并上线）。
 *
 * ① 指纹：线上 watch.html 版本 82/70、index.html style 196；线上 css/js 与本地字节（EOL 归一）全等；
 * ② 评分：冰菓角标 ★10、整数分 ★8.0、浮层 meta「评分 8.0」；
 * ③ 浮层：34 次翻页标签与按钮各仅 1 个 Y 值、字号未改；
 * ④ GameTime：单日峰值抽屉时长与日期同一行底部对齐；
 * ⑤ 页面零 JS 异常。全程只读，--no-proxy-server。
 *
 * 用法：node tests/online/online207_watch.mjs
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
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });

console.log('== A 线上指纹 ==');
await page.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 60000 });
const fp = await page.evaluate(async ({ site }) => {
  const get = async (u) => { const r = await fetch(site + u, { cache: 'reload' }); return { status: r.status, text: await r.text() }; };
  const cb = Date.now();
  const [wh, ix, wc, wj, sc, ap] = await Promise.all([
    get('watch.html?cb=' + cb), get('index.html?cb=' + cb),
    get('watch.css?v=100&cb=' + cb), get('watch.js?v=73&cb=' + cb),
    get('style.css?v=196&cb=' + cb), get('app.js?v=170&cb=' + cb),
  ]);
  return {
    statuses: [wh.status, ix.status, wc.status, wj.status, sc.status, ap.status],
    watchTags: (wh.text.match(/watch\.(?:css|js)\?v=\d+/g) || []),
    cssTag: (ix.text.match(/style\.css\?v=\d+/) || [])[0],
    appTag: (ix.text.match(/app\.js\?v=\d+/) || [])[0],
    css: wc.text, js: wj.text, style: sc.text, app: ap.text,
  };
}, { site: SITE });

ok('A1 线上版本：watch 82/70、index style 196 / app 170',
  fp.watchTags.includes('watch.css?v=100') && fp.watchTags.includes('watch.js?v=73') &&
  fp.cssTag === 'style.css?v=196' && fp.appTag === 'app.js?v=170',
  { watch: fp.watchTags, css: fp.cssTag, app: fp.appTag });
ok('A2 六个资源均 200', fp.statuses.every((s) => s === 200), fp.statuses);
ok('A3 线上 css/js/style 与本地逐字节一致（EOL 归一 MD5）',
  md5(fp.css) === md5(rd('watch.css')) && md5(fp.js) === md5(rd('watch.js')) &&
  md5(fp.style) === md5(rd('style.css')) && md5(fp.app) === md5(rd('app.js')),
  { css: md5(fp.css).slice(0, 8), js: md5(fp.js).slice(0, 8), style: md5(fp.style).slice(0, 8), app: md5(fp.app).slice(0, 8) });

console.log('== B 观影页评分格式 ==');
await page.goto(SITE + 'watch.html?cb=' + Date.now(), { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#w-grid .poster', { timeout: 30000 });
const scores = await page.evaluate(() => {
  const out = {};
  for (const el of document.querySelectorAll('#w-grid .poster')) {
    const name = (el.querySelector('.poster-name')?.textContent || '').trim();
    const s = el.querySelector('.poster-score');
    if (s) out[name] = s.textContent.trim();
  }
  return out;
});
ok('B1 满分 10 角标是 ★10 而非 ★10.0', scores['冰菓'] === '★10', scores['冰菓']);
ok('B2 整数分保留一位小数（★8.0），且全库无 ★10.0',
  scores['太平年'] === '★8.0' && !Object.values(scores).includes('★10.0'),
  { 太平年: scores['太平年'], all: Object.values(scores).slice(0, 6) });

console.log('== C 浮层标签按钮固定 ==');
await page.waitForFunction(() => { const q = document.getElementById('w-quote'); return q && !q.hidden; }, { timeout: 30000 });
await page.dblclick('#w-quote');
await page.waitForSelector('#w-flip:not([hidden])', { timeout: 15000 });
const measure = () => page.evaluate(() => {
  const q = (id) => document.getElementById(id).getBoundingClientRect();
  const note = document.getElementById('w-flip-note');
  return {
    meta: document.getElementById('w-flip-meta').textContent.trim(),
    tagsTop: +q('w-flip-tags').top.toFixed(1),
    againTop: +q('w-flip-again').top.toFixed(1),
    noteH: +q('w-flip-note').height.toFixed(1),
    titleH: +q('w-flip-title').height.toFixed(1),
    fontNote: getComputedStyle(note).fontSize,
  };
});
const samples = [];
for (let i = 0; i < 30; i++) {
  await page.waitForTimeout(320);
  samples.push(await measure());
  await page.click('#w-flip-again');
}
const tagsTops = [...new Set(samples.map((s) => s.tagsTop))];
const againTops = [...new Set(samples.map((s) => s.againTop))];
ok('C1 30 次翻页标签与按钮各仅 1 个 Y 值',
  tagsTops.length === 1 && againTops.length === 1, { tagsTops, againTops });
ok('C2 标题/短评高度恒定、短评字号 15px 未改',
  new Set(samples.map((s) => s.noteH)).size === 1 && new Set(samples.map((s) => s.titleH)).size === 1 &&
  samples.every((s) => s.fontNote === '15px'),
  { noteH: [...new Set(samples.map((s) => s.noteH))], titleH: [...new Set(samples.map((s) => s.titleH))] });
ok('C3 浮层 meta 整数评分保留一位小数（如「评分 8.0」）',
  samples.some((s) => /评分 \d+\.0/.test(s.meta)) && !samples.some((s) => /评分 10\.0/.test(s.meta)),
  [...new Set(samples.map((s) => s.meta.split(' · ').find((x) => x.startsWith('评分'))))].slice(0, 6));

console.log('== D GameTime 单日峰值同行（第 206 轮） ==');
await page.goto(SITE + 'index.html?cb=' + Date.now(), { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#lt-list .rank-item[data-appid="646570"]', { timeout: 30000 });
await page.click('#lt-list .rank-item[data-appid="646570"]');
await page.waitForSelector('#gd.is-open', { timeout: 15000 });
const peak = await page.evaluate(() => {
  const card = [...document.querySelectorAll('#gd-kpis .gd-kpi')].find((e) => e.querySelector('.gd-kpi-x'));
  if (!card) return null;
  const v = card.querySelector('.gd-kpi-v'), x = card.querySelector('.gd-kpi-x');
  const rv = v.getBoundingClientRect(), rx = x.getBoundingClientRect();
  return {
    value: v.textContent.trim(), date: x.textContent.trim(),
    sameLine: rv.top < rx.bottom && rx.top < rv.bottom && rx.left >= rv.right - 1,
    bottomDelta: Math.abs(rv.bottom - rx.bottom),
  };
});
ok('D1 单日峰值 7 h 29 min 与 2026-12-05 同一行底部对齐',
  peak?.value === '7 h 29 min' && peak?.date === '2026-12-05' && peak.sameLine && peak.bottomDelta <= 3, peak);
ok('E 全程零 JS 异常', errs.length === 0, errs);

await browser.close();
console.log(`\n第 206/207 轮线上复验：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
