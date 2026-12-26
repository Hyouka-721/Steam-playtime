import { V } from '../tools/versions.mjs';
/* 第 208 轮：单游戏档案抽屉「购买时间」→「购买信息」—— 大字价格 + 小字日期同行
 *
 * 用户要求：价格用大字、日期用小字，格式与「单日峰值」的时长+日期相同
 * （两值之间有空格）；价格字体/大小 = 单日峰值时长，日期 = 单日峰值日期；
 * 逐只给定 43 款价格，GTA5 含传承版+增强版都是 72.5。
 *
 * 做法：新增 data/overrides/purchase-prices.json（44 款，与日期表键集合一致），
 * build 下发 meta.games_lifetime[appid].purchase_price；app.js 第 4 张 KPI
 * 由「购买时间」改为「购买信息」，值='¥ '+价格（16px/700），x=日期（11px/400），
 * 复用第 206 轮 .gd-kpi:has(.gd-kpi-x) 的 flex baseline 同行样式。
 * 第 209 轮：¥ 与数字间加一个空格，日期去掉点号替换保持横线 2025-04-14。
 * 版本：style.css 196→197 / app.js 170→172（第 209 轮只 bump app.js）。
 *
 * 复验：静态 8 + 运行时 6。
 */
import { createRequire } from 'module';
import fs from 'fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BASE = 'http://127.0.0.1:8895/index.html';
const rd = (p) => fs.readFileSync(ROOT + p, 'utf8');

const html = rd('docs/index.html'), css = rd('docs/style.css'), js = rd('docs/app.js');
const build = rd('scripts/pipeline/build.mjs');
const meta = JSON.parse(rd('docs/data/meta.json'));
const prices = JSON.parse(rd('data/overrides/purchase-prices.json'));
const dates = JSON.parse(rd('data/overrides/purchase-dates.json'));

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

console.log('== A 静态 ==');
ok(`A1 版本：style.css\?v=${V('style.css')} / app.js\?v=${V('app.js')}（第 209 轮只 bump app.js）`,
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html));
ok('A2 价格表 44 款，与日期表键集合完全一致',
  Object.keys(prices).length === 44 &&
  Object.keys(prices).sort().join() === Object.keys(dates).sort().join(),
  { prices: Object.keys(prices).length, dates: Object.keys(dates).length });
ok('A3 价格都是合法非负数（含 0 价免费）',
  Object.values(prices).every((p) => typeof p === 'number' && isFinite(p) && p >= 0));
ok('A4 GTA5 传承版 271590 与增强版 3240220 都是 72.5',
  prices['271590'] === 72.5 && prices['3240220'] === 72.5,
  { legacy: prices['271590'], enhanced: prices['3240220'] });
ok('A5 0 价游戏保留（毁灭战士、月圆之夜）',
  prices['379720'] === 0 && prices['769560'] === 0);
ok('A6 build 加载价格表并下发 purchase_price',
  /function loadPurchasePrices\(\)/.test(build) && /purchase-prices\.json/.test(build) &&
  /purchase_price:\s*purchasePrices\[String\(appid\)\]\s*\?\?\s*null/.test(build));
ok('A7 meta 与价格表逐条一致（44/44）',
  Object.entries(prices).every(([id, p]) => meta.games_lifetime[id]?.purchase_price === p));
ok('A8 抽屉 KPI「购买信息」：¥ 空格价格 + 横线日期，仍传第三个参数（第 209 轮）',
  /kpi\('购买信息',/.test(js) && /'¥ ' \+ meta\.purchase_price/.test(js) &&
  js.includes("String(meta.purchased_at)") &&
  !js.includes("replace(/-/g, '.')") &&
  js.includes("kpi('购买信息',"));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForSelector('#lt-list .rank-item', { timeout: 30000 });

async function readCard(appid) {
  const loc = page.locator(`#lt-list .rank-item[data-appid="${appid}"]`);
  if (!(await loc.isVisible().catch(() => false))) return null;
  await loc.click();
  await page.waitForSelector('#gd.is-open', { timeout: 10000 });
  await page.waitForTimeout(150);
  const d = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('#gd-kpis .gd-kpi')].map((c) => {
      const k = c.querySelector('.gd-kpi-k'), v = c.querySelector('.gd-kpi-v'), x = c.querySelector('.gd-kpi-x');
      const cs = (e) => { const s = getComputedStyle(e); return { size: s.fontSize, weight: s.fontWeight, color: s.color }; };
      const rv = v.getBoundingClientRect(), rx = x ? x.getBoundingClientRect() : null;
      return {
        label: k.textContent.trim(), value: v.textContent.trim(), date: x?.textContent.trim() ?? null,
        vStyle: cs(v), xStyle: x ? cs(x) : null,
        sameLine: rx ? (rv.top < rx.bottom && rx.top < rv.bottom && rx.left >= rv.right - 1) : false,
        bottomDelta: rx ? Math.abs(rv.bottom - rx.bottom) : null,
      };
    });
    return cards;
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  return d;
}

console.log('== B 运行时：价格与日期同行 ==');
const wp = await readCard('431960');
const buyWp = wp?.find((c) => c.label === '购买信息');
const peakWp = wp?.find((c) => c.label === '单日峰值');
ok('B1 Wallpaper Engine：¥ 19 / 2022-01-03 同行（第 209 轮空格+横线）',
  buyWp?.value === '¥ 19' && buyWp?.date === '2022-01-03' && buyWp.sameLine, buyWp);
ok('B2 价格字号字重与单日峰值时长一致（16px/700），日期一致（11px/400）',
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
const buyGta = gta?.find((c) => c.label === '购买信息');
ok('B5 GTA5 传承版：¥ 72.5', buyGta?.value === '¥ 72.5', buyGta);

ok('B6 全程零 JS 异常', errs.length === 0, errs);

await browser.close();
console.log(`\n第 208 轮 purchase-info：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
