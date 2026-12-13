/* online208.mjs — 第 208/209 轮上线复验：购买信息（大字价格 + 小字日期同行）
 *
 * ① 指纹：线上 index.html 版本 style 197 / app 172；线上 css/js 与本地字节（EOL 归一）全等；
 * ② 购买信息：Wallpaper Engine「¥ 19 / 2022-01-03」、杀戮尖塔「¥ 28.9 / 2025-04-14」、
 *    GTA5 传承版「¥ 72.5」—— ¥ 与数字有一个空格、日期横线格式；
 * ③ 排版：价格与日期同一行、底部对齐，字号字重颜色与单日峰值逐项相等；
 * ④ 零价（毁灭战士 ¥ 0）在覆盖表内、价格覆盖表 44 款与日期表键集合一致；
 * ⑤ 页面零 JS 异常。全程只读，--no-proxy-server。
 *
 * 用法：node tests/online/online208.mjs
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
const JP = JSON.parse(fs.readFileSync(ROOT + 'data/overrides/purchase-prices.json', 'utf8'));
const JD = JSON.parse(fs.readFileSync(ROOT + 'data/overrides/purchase-dates.json', 'utf8'));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });

console.log('== A 线上指纹 ==');
await page.goto(SITE + 'index.html?cb=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 60000 });
const fp = await page.evaluate(async ({ site }) => {
  const get = async (u) => { const r = await fetch(site + u, { cache: 'reload' }); return { status: r.status, text: await r.text() }; };
  const cb = Date.now();
  const [ix, sc, ap, meta] = await Promise.all([
    get('index.html?cb=' + cb), get('style.css?v=197&cb=' + cb),
    get('app.js?v=172&cb=' + cb), get('data/meta.json?cb=' + cb),
  ]);
  return {
    statuses: [ix.status, sc.status, ap.status, meta.status],
    cssTag: (ix.text.match(/style\.css\?v=\d+/) || [])[0],
    appTag: (ix.text.match(/app\.js\?v=\d+/) || [])[0],
    style: sc.text, app: ap.text,
    meta: (() => { try { return JSON.parse(meta.text); } catch { return null; } })(),
  };
}, { site: SITE });

ok('A1 线上版本：style.css?v=197 / app.js?v=172',
  fp.cssTag === 'style.css?v=197' && fp.appTag === 'app.js?v=172',
  { css: fp.cssTag, app: fp.appTag });
ok('A2 四个资源均 200', fp.statuses.every((s) => s === 200), fp.statuses);
ok('A3 线上 style/app 与本地逐字节一致（EOL 归一 MD5）',
  md5(fp.style) === md5(rd('style.css')) && md5(fp.app) === md5(rd('app.js')),
  { style: md5(fp.style).slice(0, 8), app: md5(fp.app).slice(0, 8) });
ok('A4 线上 meta 价格与本地覆盖表逐条一致（44/44）',
  fp.meta != null && Object.entries(JP).every(([id, p]) => fp.meta.games_lifetime[id]?.purchase_price === p),
  { meta: fp.meta ? Object.keys(fp.meta.games_lifetime).length : null, prices: Object.keys(JP).length });
ok('A5 价格表与日期表键集合一致、0 价保留、GTA5 两版 72.5',
  Object.keys(JP).sort().join() === Object.keys(JD).sort().join() &&
  JP['379720'] === 0 && JP['769560'] === 0 && JP['271590'] === 72.5 && JP['3240220'] === 72.5);

console.log('== B 购买信息卡（线上渲染） ==');
await page.waitForSelector('#lt-list .rank-item[data-appid="431960"]', { timeout: 30000 });
async function readCard(appid) {
  const loc = page.locator(`#lt-list .rank-item[data-appid="${appid}"]`);
  if (!(await loc.isVisible().catch(() => false))) return null;
  await loc.click();
  await page.waitForSelector('#gd.is-open', { timeout: 10000 });
  await page.waitForTimeout(200);
  const d = await page.evaluate(() => {
    const cs = (e) => { const s = getComputedStyle(e); return { size: s.fontSize, weight: s.fontWeight, color: s.color }; };
    const cards = [...document.querySelectorAll('#gd-kpis .gd-kpi')].map((c) => {
      const v = c.querySelector('.gd-kpi-v'), x = c.querySelector('.gd-kpi-x');
      const rv = v.getBoundingClientRect(), rx = x ? x.getBoundingClientRect() : null;
      return {
        label: c.querySelector('.gd-kpi-k')?.textContent.trim(),
        value: v.textContent.trim(), date: x?.textContent.trim() ?? null,
        vStyle: cs(v), xStyle: x ? cs(x) : null,
        sameLine: rx ? (rv.top < rx.bottom && rx.top < rv.bottom && rx.left >= rv.right - 1) : false,
        bottomDelta: rx ? Math.abs(rv.bottom - rx.bottom) : null,
      };
    });
    return cards;
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  return d;
}
const wp = await readCard('431960');
const buyWp = wp?.find((c) => c.label === '购买信息');
const peakWp = wp?.find((c) => c.label === '单日峰值');
ok('B1 Wallpaper Engine：¥ 19 / 2022-01-03（¥空格 + 横线日期）同行',
  buyWp?.value === '¥ 19' && buyWp?.date === '2022-01-03' && buyWp.sameLine, buyWp);
ok('B2 价格字号字重颜色与单日峰值时长一致，日期与单日峰值日期一致',
  buyWp?.vStyle.size === peakWp?.vStyle.size && buyWp?.vStyle.weight === peakWp?.vStyle.weight &&
  buyWp?.xStyle.size === peakWp?.xStyle.size && buyWp?.xStyle.weight === peakWp?.xStyle.weight &&
  buyWp?.vStyle.color === peakWp?.vStyle.color && buyWp?.xStyle.color === peakWp?.xStyle.color,
  { buy: buyWp, peak: peakWp });
ok('B3 价格与日期底部对齐（偏差 ≤3px）', buyWp != null && buyWp.bottomDelta <= 3, buyWp?.bottomDelta);

const ks = await readCard('646570');
const buyKs = ks?.find((c) => c.label === '购买信息');
ok('B4 杀戮尖塔：¥ 28.9 / 2025-04-14',
  buyKs?.value === '¥ 28.9' && buyKs?.date === '2025-04-14' && buyKs.sameLine, buyKs);
const gta = await readCard('271590');
ok('B5 GTA5 传承版：¥ 72.5',
  gta?.find((c) => c.label === '购买信息')?.value === '¥ 72.5');
ok('Z 全程零 JS 异常', errs.length === 0, errs);

await browser.close();
console.log(`\n第 208/209 轮线上复验：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
