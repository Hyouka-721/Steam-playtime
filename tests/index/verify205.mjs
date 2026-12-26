import { V } from '../tools/versions.mjs';
/* 第 205 轮：单游戏档案抽屉「末次游玩」改为「购买时间」
 *
 * Steam 快照没有购买日期，新增 data/overrides/purchase-dates.json（用户逐只给定），
 * build 下发成 meta.games_lifetime[appid].purchased_at，抽屉按 YYYY.MM.DD 展示。
 *
 * 复验：静态 4 + 运行时 4。
 */
import { createRequire } from 'module';
import fs from 'fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BASE = 'http://127.0.0.1:8895/index.html';
const rd = (p) => fs.readFileSync(ROOT + p, 'utf8');

const html = rd('docs/index.html'), js = rd('docs/app.js');
const build = rd('scripts/pipeline/build.mjs');
const meta = JSON.parse(rd('docs/data/meta.json'));
const overrides = JSON.parse(rd('data/overrides/purchase-dates.json'));

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

console.log('== A 静态 ==');
/* 第 208 轮改判：本轮把「购买时间」升级为「购买信息」（价格大字 + 日期小字同行），
   style.css 196→197、app.js 170→171；旧判据钉的 style 195 / 购买时间字面量已不成立，
   判据意图（日期来自覆盖表、逐条正确、末次游玩消失）由 verify208 接续守护。 */
ok(`A1 版本：style.css\?v=${V('style.css')} / app.js\?v=${V('app.js')}（第 208 轮两支都改）`,
  new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html) && new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html));
ok('A2 购买日期覆盖表格式合法，44 款游戏',
  Object.keys(overrides).length === 44 &&
  Object.values(overrides).every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)));
ok('A3 build 注入 purchased_at，meta 与覆盖表逐条一致',
  /loadPurchaseDates\(\)/.test(build) && /purchased_at: purchaseDates\[String\(appid\)\]/.test(build) &&
  Object.entries(overrides).every(([id, d]) => meta.games_lifetime[id]?.purchased_at === d));
/* 第 209 轮再改判：价格 ¥ 与数字间加空格、日期恢复横线格式（与单日峰值一致），
   旧点号替换已移除；日期仍来自覆盖表并放小字 x（第 208 轮契约的位置意图未变）。 */
ok('A4 抽屉 KPI 为「购买信息」，¥ 空格价格大字 + 横线日期小字（第 209 轮）',
  js.includes("kpi('购买信息',") &&
  js.includes("'¥ ' + meta.purchase_price") &&
  js.includes("String(meta.purchased_at)") &&
  !js.includes("replace(/-/g, '.')") &&
  !js.includes("kpi('末次游玩'"));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForSelector('#lt-list .rank-item', { timeout: 30000 });
await page.waitForTimeout(800);

console.log('== B 运行时 ==');
await page.click('#lt-list .rank-item[data-appid="431960"]');
await page.waitForSelector('#gd.is-open', { timeout: 10000 });
const d = await page.evaluate(() => ({
  name: document.getElementById('gd-name')?.textContent,
  kpis: [...document.querySelectorAll('#gd-kpis .gd-kpi')].map((e) => ({
    k: e.querySelector('.gd-kpi-k')?.textContent.trim(),
    v: e.querySelector('.gd-kpi-v')?.textContent.trim(),
  })),
}));
const buy = d.kpis.find((x) => x.k === '购买信息');
ok('B1 抽屉出现「购买信息」KPI（第 208 轮），且「末次游玩 / 购买时间」消失',
  !!buy && !d.kpis.some((x) => x.k === '末次游玩' || x.k === '购买时间') && d.kpis.length === 4, d.kpis);
/* 第 209 轮：价格带 ¥ 空格、日期保持横线格式；两处都读，确保大字是价格、小字是日期。 */
const buy2 = await page.evaluate(() => {
  const c = [...document.querySelectorAll('#gd-kpis .gd-kpi')]
    .find((e) => e.querySelector('.gd-kpi-k')?.textContent.trim() === '购买信息');
  return { v: c?.querySelector('.gd-kpi-v')?.textContent.trim(), x: c?.querySelector('.gd-kpi-x')?.textContent.trim() };
});
ok('B2 Wallpaper Engine：价格 ¥ 19 + 日期 2022-01-03（第 209 轮空格与横线）',
  buy2.v === '¥ 19' && buy2.x === '2022-01-03', { appid: '431960', ...buy2 });

await page.keyboard.press('Escape');
await page.waitForTimeout(350);
await page.click('#lt-list .rank-item[data-appid="105600"]');
await page.waitForSelector('#gd.is-open', { timeout: 10000 });
const d2 = await page.evaluate(() => {
  const c = [...document.querySelectorAll('#gd-kpis .gd-kpi')]
    .find((e) => e.querySelector('.gd-kpi-k')?.textContent.trim() === '购买信息');
  return { v: c?.querySelector('.gd-kpi-v')?.textContent.trim(), x: c?.querySelector('.gd-kpi-x')?.textContent.trim() };
});
ok('B3 换一款游戏后购买信息跟随数据（泰拉瑞亚 ¥ 13.5 / 2026-03-21）',
  d2.v === '¥ 13.5' && d2.x === '2026-03-21', d2);
ok('B4 全程零 JS 异常', errs.length === 0, errs);

await browser.close();
console.log(`\n第 205 轮 purchase date：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
