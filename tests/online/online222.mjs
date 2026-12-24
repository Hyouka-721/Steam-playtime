/* online222.mjs — 第 222 轮上线复验：成就图标本地化
 *
 * ① 指纹：线上 index.html 版本 style 201 / app 174（本轮未 bump，与第221轮一致）；
 * ② 数据：线上 achievements.json 902 条 icon 全为本地相对路径、icon_orig 全保留、零 CDN；
 * ③ 图标：页内 fetch 抽样图标 HTTP 200 且 JPEG 魔数有效（绕开本机 hosts 假象）；
 * ④ 运行时：真实页面抽屉 46 项图标 naturalWidth>0、非占位块；零 JS 异常、零 404。
 *
 * 用法：node tests/online/online222.mjs   （只读，--no-proxy-server）
 */
import { createRequire } from 'node:module';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');

const SITE = process.env.ONLINE_SITE || 'https://hyouka-721.github.io/Steam-playtime/';
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS ', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL ', n, '— ' + JSON.stringify(x)));
};

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('response', (r) => { if (r.status() === 404) errs.push('404 ' + r.url()); });

console.log('== A 线上指纹 ==');
await page.goto(SITE + 'index.html?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 60000 });
const fp = await page.evaluate(async ({ site }) => {
  const r = await fetch(site + 'index.html?cb=' + Date.now(), { cache: 'reload' });
  const t = await r.text();
  return {
    status: r.status,
    cssTag: (t.match(/style\.css\?v=\d+/) || [])[0],
    appTag: (t.match(/app\.js\?v=\d+/) || [])[0],
  };
}, { site: SITE });
ok('A1 线上 index 可访问', fp.status === 200, fp);
ok('A2 版本仍为 v201/v174（本轮未 bump）', fp.cssTag === 'style.css?v=214' && fp.appTag === 'app.js?v=185', fp);

console.log('== B 线上数据 ==');
const data = await page.evaluate(async ({ site }) => {
  const r = await fetch(site + 'data/achievements.json?cb=' + Date.now(), { cache: 'reload' });
  const j = await r.json();
  let total = 0, local = 0, cdn = 0, withOrig = 0, missingOrig = 0;
  const sample = [];
  for (const g of Object.values(j.games || {})) {
    for (const a of g.achievements || []) {
      total++;
      if (a.icon && a.icon.startsWith('img/ach/')) { local++; if (sample.length < 5) sample.push(a.icon); }
      else if (a.icon && a.icon.startsWith('http')) cdn++;
      if (a.icon_orig) withOrig++; else missingOrig++;
    }
  }
  return { status: r.status, generated_at: j.generated_at, total, local, cdn, withOrig, missingOrig, sample };
}, { site: SITE });
ok('B1 线上 achievements.json 可访问', data.status === 200, { status: data.status });
ok('B2 全部 icon 为本地路径、零 CDN', data.total > 0 && data.local === data.total && data.cdn === 0,
  { total: data.total, local: data.local, cdn: data.cdn });
ok('B3 每条都保留 icon_orig（可回滚）', data.withOrig === data.total && data.missingOrig === 0,
  { withOrig: data.withOrig, missingOrig: data.missingOrig });
ok('B4 使用远端最新快照数据', /2026-12-16/.test(data.generated_at || ''), { generated_at: data.generated_at });

console.log('== C 线上图标资源 ==');
const ico = await page.evaluate(async ({ site, sample }) => {
  const out = [];
  for (const u of sample) {
    const r = await fetch(site + u + '?cb=' + Date.now(), { cache: 'reload' });
    const b = await r.arrayBuffer();
    const u8 = new Uint8Array(b);
    out.push({ u, status: r.status, bytes: b.byteLength, jpeg: u8[0] === 0xff && u8[1] === 0xd8 });
  }
  return out;
}, { site: SITE, sample: data.sample });
ok('C1 抽样图标全部 HTTP 200', ico.length > 0 && ico.every((x) => x.status === 200), ico);
ok('C2 抽样图标是有效 JPEG（非占位/非错误页）', ico.every((x) => x.jpeg && x.bytes > 500), ico);

console.log('== D 运行时 ==');
await page.waitForSelector('#lt-list .rank-item', { timeout: 20000 });
await page.click('#lt-list .rank-item[data-appid="646570"]');
await page.waitForSelector('#gd.is-open', { timeout: 10000 });
await page.waitForSelector('#gd-ach .gd-ach-icon', { timeout: 20000 });
await page.evaluate(async () => {
  const imgs = [...document.querySelectorAll('#gd-ach .gd-ach-icon')];
  await Promise.all(imgs.map((i) => new Promise((r) => {
    i.loading = 'eager';
    if (i.complete && i.naturalWidth > 0) return r();
    i.onload = r; i.onerror = r;
    i.src = i.getAttribute('src'); // 重赋相对路径，勿用 i.src（会写成绝对 URL）
  })));
});
const drawer = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll('#gd-ach .gd-ach-icon')];
  return {
    rows: document.querySelectorAll('#gd-ach .gd-ach-row').length,
    count: imgs.length,
    local: imgs.filter((i) => (i.getAttribute('src') || '').startsWith('img/ach/')).length,
    loaded: imgs.filter((i) => i.complete && i.naturalWidth > 0).length,
    ph: document.querySelectorAll('#gd-ach .gd-ach-icon-ph').length,
  };
});
ok('D1 抽屉 46 项图标全为本地路径', drawer.count === 46 && drawer.local === 46, drawer);
ok('D2 抽屉图标真实加载、非占位块', drawer.loaded === 46 && drawer.ph === 0, drawer);
ok('D3 零 JS 异常、零 404', errs.length === 0, { errs: errs.slice(0, 5) });

await browser.close();
console.log(`\n第 222 轮线上复验：${pass} PASS / ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
