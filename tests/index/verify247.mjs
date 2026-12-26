import { V } from '../tools/versions.mjs';
/*
 * 第 247 轮验证：切视图回顶 + 观影数据修补 + SW 孤儿清理 + 成就图标重压
 *  - 静态：app.js 有 scrollTo(0,0)、SW 有 prunePosters、英文片名三处同步、
 *          902 张成就图标均为有效 JPEG 且总体积 < 4MB
 *  - 运行时：长榜单滚到底后切视图回顶、观影页片名一致、成就图标可加载、零异常
 * 用法：node tests/index/verify247.mjs（需本地服务 8895）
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
const app = rd('docs/app.js');
const sw = rd('docs/sw.js');
const html = rd('docs/index.html');
const wjson = rd('docs/data/watch.json');
const shard = rd('docs/data/watch/2026.json');
const wat = rd('docs/watch.html');

ok('A1 app.js 切视图回顶且版本 v176', /window\.scrollTo\(0, 0\);/.test(app) && new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html));
ok('A2 SW 按 watch.json 引用集合清孤儿海报', /function prunePosters\(\)/.test(sw) && /\.then\(prunePosters\)/.test(sw) && /var CACHE = 'watch-posters-v1'/.test(sw));
ok('A3 英文片名三处同步为 The Two Towers',
  !/The Two Tower"/.test(wjson) && /The Two Towers"/.test(wjson) && /The Two Towers"/.test(shard) && /The Two Towers"/.test(wat));
const achDir = ROOT + '/docs/img/ach';
const achFiles = fs.readdirSync(achDir).filter(f => f.endsWith('.jpg'));
let achBytes = 0, badJpeg = 0;
for (const f of achFiles) {
  const b = fs.readFileSync(achDir + '/' + f);
  achBytes += b.length;
  if (b[0] !== 0xff || b[1] !== 0xd8 || b[b.length-2] !== 0xff || b[b.length-1] !== 0xd9) badJpeg++;
}
ok('A4 成就图标 902 张有效 JPEG、总体积 < 4MB（原 6.73MB）',
  achFiles.length === 902 && badJpeg === 0 && achBytes < 4 * 1024 * 1024,
  { count: achFiles.length, badJpeg, mb: +(achBytes / 1048576).toFixed(2) });
ok('A5 成就图标路径未被流水线改写（仍 .jpg）', /img\/ach\/[0-9a-f]{40}\.jpg/.test(rd('docs/data/achievements.json')));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1100);

// 滚到榜单底部，再切到成就视图，应回顶
await p.evaluate(() => window.scrollTo(0, 2000));
await p.waitForTimeout(250);
const beforeY = await p.evaluate(() => Math.round(window.scrollY));
await p.click('#card-ach');
await p.waitForTimeout(800);
const afterY = await p.evaluate(() => Math.round(window.scrollY));
ok('B1 从长榜单深处切视图后回顶', beforeY > 500 && afterY === 0, { beforeY, afterY });

// 成就图标加载
await p.waitForTimeout(800);
const achImg = await p.evaluate(() => {
  const imgs = [...document.querySelectorAll('.ach-icon')];
  return { count: imgs.length, broken: imgs.filter(i => i.complete && i.naturalWidth === 0).length };
});
ok('B2 成就图标正常加载、零坏图', achImg.count > 0 && achImg.broken === 0, achImg);

// 观影页英文片名与内联一致
await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(900);
const w = await p.evaluate(() => ({
  bootTitle: (window.__WATCH_BOOT?.items || []).find(x => x.title === '指环王：双塔奇兵')?.title_en,
  posters: document.querySelectorAll('.poster').length,
  overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
}));
ok('B3 观影页内联片名正确、海报正常、零异常',
  w.bootTitle === 'The Lord of the Rings: The Two Towers' && w.posters > 0 && w.overflowX === 0 && errs.length === 0,
  { ...w, errs: errs.slice(0, 3) });

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
