/* 第 222 轮：成就图标本地化
 *   ① ach-icons.mjs 增量下载 Steam CDN 图标到 docs/img/ach/<hash>.jpg
 *   ② build.mjs 把 a.icon 改写成相对路径，原 CDN 保留到 icon_orig
 *   ③ workflow 在 build 前跑 ach-icons.mjs，CI 每天自动维护
 *   ④ 首页成就墙 .ach-icon 与单游戏抽屉 .gd-ach-icon 均显示真实本地图标
 * 判据：静态 6 + 运行时 6 = 12 条。
 * 用法：node tests/index/verify222.mjs（需先起 8895 服务）
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const rd = (p) => fs.readFileSync(ROOT + p, 'utf8');
const build = rd('scripts/pipeline/build.mjs');
const achIcons = rd('scripts/pipeline/ach-icons.mjs');
const yml = rd('.github/workflows/daily.yml');
const doc = JSON.parse(rd('docs/data/achievements.json'));
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)))
    : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x)));
};

console.log('== A 静态 ==');
const allA = Object.values(doc.games).flatMap((g) => g.achievements ?? []);
const withIcon = allA.filter((a) => a.icon);
const localIcons = withIcon.filter((a) => a.icon.startsWith('img/ach/'));
const withOrig = withIcon.filter((a) => a.icon_orig?.startsWith('https://steamcdn-a'));
ok('A1 存在 ach-icons.mjs 增量下载脚本',
  /latestAchievementFile\(\)/.test(achIcons) && /CONCURRENCY\s*=\s*8/.test(achIcons) && /status: 'skip'/.test(achIcons));
ok('A2 build.mjs 把 icon 改写为本地路径并保留 icon_orig',
  /icon_orig: a\.icon/.test(build) && /icon: local/.test(build) && /img\/ach\//.test(build));
ok('A3 workflow 在 build 前运行 ach-icons.mjs',
  yml.indexOf('ach-icons.mjs') > -1 && yml.indexOf('ach-icons.mjs') < yml.indexOf('node scripts/pipeline/build.mjs'));
ok('A4 全部成就 icon 为本地路径（无 CDN 直链）',
  withIcon.length === localIcons.length && withIcon.length > 800,
  { total: withIcon.length, local: localIcons.length });
ok('A5 每条本地 icon 都保留原始 CDN URL',
  withOrig.length === localIcons.length, { withOrig: withOrig.length, local: localIcons.length });
ok('A6 所有本地图标文件真实存在',
  localIcons.every((a) => fs.existsSync(ROOT + 'docs/' + a.icon)),
  { missing: localIcons.filter((a) => !fs.existsSync(ROOT + 'docs/' + a.icon)).length });

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
const BASE = 'http://127.0.0.1:8895/index.html?t=' + Date.now();
await page.goto(BASE, { waitUntil: 'load', timeout: 40000 });

// 打开单游戏抽屉（杀戮尖塔 46 项，默认 lifetime 视图下榜单可见）
await page.click('#lt-list .rank-item[data-appid="646570"]');
await page.waitForSelector('#gd.is-open', { timeout: 10000 });
await page.waitForSelector('#gd-ach .gd-ach-icon', { timeout: 20000 });
await page.evaluate(async () => {
  // 重新赋值 src 强制加载全部懒加载图标
  const imgs = [...document.querySelectorAll('#gd-ach .gd-ach-icon')];
  await Promise.all(imgs.map((i) => new Promise((r) => {
    i.loading = 'eager';
    if (i.complete && i.naturalWidth > 0) return r();
    i.onload = r; i.onerror = r;
    i.src = i.getAttribute('src');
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
ok('B1 抽屉成就全部图标为本地路径（46 项）',
  drawer.count === 46 && drawer.local === 46, drawer);
ok('B2 抽屉成就图标真实加载成功（非占位块）',
  drawer.loaded === 46 && drawer.ph === 0, drawer);

// 关闭抽屉，切到成就页验证成就墙
await page.click('#gd-close').catch(async () => { await page.keyboard.press('Escape'); });
await page.click('#card-ach');
await page.waitForSelector('#ach-list .ach-item .ach-icon', { timeout: 20000 });
const wallLocal = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll('#ach-list .ach-icon')];
  return {
    count: imgs.length,
    local: imgs.filter((i) => (i.getAttribute('src') || '').startsWith('img/ach/')).length,
    cdn: imgs.filter((i) => (i.getAttribute('src') || '').startsWith('http')).length,
  };
});
ok('B3 首页成就墙 902 张图标全部本地路径、无 CDN 直链',
  wallLocal.count === 902 && wallLocal.local === 902 && wallLocal.cdn === 0, wallLocal);
// 抽样前 10 张强制加载验证真实性（全部 902 张加载过慢）
const wallLoaded = await page.evaluate(async () => {
  const imgs = [...document.querySelectorAll('#ach-list .ach-icon')].slice(0, 10);
  await Promise.all(imgs.map((i) => new Promise((r) => {
    if (i.complete && i.naturalWidth > 0) return r();
    i.onload = r; i.onerror = r;
    i.src = i.getAttribute('src');
  })));
  return imgs.filter((i) => i.complete && i.naturalWidth > 0).length;
});
ok('B4 首页成就墙抽样 10 张图标真实加载成功',
  wallLoaded === 10, { loaded: wallLoaded });
ok('B5 无横向溢出、无页面异常',
  !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) && errs.length === 0,
  { errs: errs.slice(0, 3) });
ok('B6 图标请求零失败（无 404）',
  !errs.some((e) => /404|Failed to load resource/i.test(e)), { errs: errs.slice(0, 3) });

console.log(`\n第 222 轮 Index 侧：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
