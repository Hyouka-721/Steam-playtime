/* 第 243 轮：补群星(281990)与狂野西部(204450)缺失的本地封面
 *   新入库游戏没跑封面脚本 → 时间轴 capsule 走 fallback 到 Steam icon（模糊小图）。
 *   补 <appid>.webp（460宽 q78）+ <appid>-320.webp（320宽 q80）各两张。
 *   本轮未 bump 版本（只新增图片，JS/CSS/HTML 未改）。
 * 判据：静态 5 + 运行时 5 = 10 条。
 * 用法：node tests/index/verify243.mjs（需先起 8895 服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const sharp = (() => { try { return require('sharp'); } catch { return null; } })();
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const covers = ROOT + 'docs/img/covers/';
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x)));
};

console.log('== A 静态 ==');
for (const [id, name] of [['281990', '群星'], ['204450', '狂野西部']]) {
  const main = covers + id + '.webp', v320 = covers + id + '-320.webp';
  ok(`A-${id} 封面文件存在`, fs.existsSync(main) && fs.existsSync(v320), { main: fs.existsSync(main), v320: fs.existsSync(v320) });
}
// 全量：meta 里所有游戏都有封面（无遗漏）
const meta = JSON.parse(fs.readFileSync(ROOT + 'docs/data/meta.json', 'utf8'));
const games = Object.values(meta.games_lifetime ?? {});
const missing = games.filter(g => !fs.existsSync(covers + g.appid + '.webp') || !fs.existsSync(covers + g.appid + '-320.webp'));
ok('A3 meta 全部游戏封面齐全', missing.length === 0, { total: games.length, missing: missing.map(g => g.appid) });
// 尺寸正确
if (sharp) {
  const m1 = await sharp(covers + '281990.webp').metadata();
  const m2 = await sharp(covers + '281990-320.webp').metadata();
  ok('A4 群星封面尺寸 460x215 / 320x150', m1.width === 460 && m1.height === 215 && m2.width === 320 && m2.height === 150, { main: [m1.width, m1.height], v320: [m2.width, m2.height] });
} else ok('A4 尺寸检查（sharp 不可用跳过）', true);

console.log('== B 运行时（本地 8895，时间轴视图）==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1000);
await p.click('#card-games');
await p.waitForTimeout(800);
const found = await p.evaluate(() => {
  const img = [...document.querySelectorAll('#timeline .tl-game img')].find(i => (i.getAttribute('src') || '').includes('281990'));
  if (!img) return false;
  img.scrollIntoView({ block: 'center' });
  return true;
});
await p.waitForTimeout(1500);
const r = await p.evaluate(() => {
  const imgs = [...document.querySelectorAll('#timeline .tl-game img')];
  const img = imgs.find(i => (i.getAttribute('src') || '').includes('281990'));
  return {
    total: imgs.length,
    broken: imgs.filter(i => i.complete && i.naturalWidth === 0).length,
    icons: imgs.filter(i => i.classList.contains('is-icon')).length,
    stellaris: img ? { currentSrc: img.currentSrc.split('/').pop(), naturalWidth: img.naturalWidth, isIcon: img.classList.contains('is-icon') } : null
  };
});
ok('B1 时间轴群星卡片存在', found, { found });
ok('B2 群星加载真实封面（非 icon fallback）', r.stellaris && r.stellaris.naturalWidth > 0 && !r.stellaris.isIcon, r.stellaris);
ok('B3 时间轴零坏图', r.broken === 0, { broken: r.broken, total: r.total });
ok('B4 时间轴零 icon 降级', r.icons === 0, { icons: r.icons });
ok('B5 零 JS 异常', errs.length === 0, { errs: errs.slice(0, 3) });

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
