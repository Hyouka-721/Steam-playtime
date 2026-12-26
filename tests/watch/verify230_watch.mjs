import { V } from '../tools/versions.mjs';
/* 第 230 轮：五张海报替换（罗小黑2/护戒使者/利刃出鞘/魔法石/贝克街亡灵）
 *   五条记录三字段换新 hash、旧文件删除、内联+年度分片同步。纯数据轮未 bump。
 * 判据：静态 7 + 运行时 4 = 11 条。
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';
const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x))); };

const ITEMS = [
  { id: '2026-09-06-the-legend-of-hei-2', title: '罗小黑战记2', hash: 'b5f5e85f', h: 960 },
  { id: '2026-12-06-the-lord-of-the-rings-the-fellowship-of-the-ring', title: '指环王：护戒使者', hash: '408c002e', h: 960 },
  { id: '2020-07-22-knives-out', title: '利刃出鞘', hash: '56f10373', h: 853 },
  { id: '2022-02-05-harry-potter-and-the-sorcerer-s-stone', title: '哈利·波特与魔法石', hash: 'bad99b69', h: 945 },
  { id: '2020-10-17-item', title: '名侦探柯南：贝克街的亡灵', hash: '2efe1490', h: 876 },
];
const boot = JSON.parse((rd('watch.html').match(/window\.__WATCH_BOOT=(\{[\s\S]*?\});<\/script>/) || ['', '{}'])[1]);
const d = JSON.parse(rd('data/watch.json'));

console.log('== A 静态数据 ==');
let allFieldsOk = true, allFilesOk = true, allBootOk = true, allShardOk = true;
for (const it of ITEMS) {
  const w = d.items.find((x) => x.id === it.id);
  const fields = w && [w.poster, w.poster_320, w.poster_480].every((p, i) => new RegExp(it.hash + (i ? '-' + [320, 480][i - 1] : '') + '\\.webp$').test(p || '')) && w.poster_h === it.h;
  if (!fields) allFieldsOk = false;
  const files = w && [w.poster, w.poster_320, w.poster_480].every((p) => fs.existsSync(ROOT + 'docs/' + p));
  if (!files) allFilesOk = false;
  const b = (boot.items || []).find((x) => x.id === it.id);
  if (!b || !b.poster.includes(it.hash)) allBootOk = false;
  const sh = JSON.parse(rd('data/watch/' + it.id.slice(0, 4) + '.json'));
  const s = sh.items.find((x) => x.id === it.id);
  if (!s || !s.poster.includes(it.hash)) allShardOk = false;
}
ok('A1 五条记录三字段指向新 hash + 高度正确', allFieldsOk);
ok('A2 五组新海报文件（各三档）均存在', allFilesOk);
ok('A3 首屏内联快照同步五张新海报', allBootOk && boot.items.length === 140, { bootN: boot.items.length });
ok('A4 年度分片同步五张新海报', allShardOk);
const oldHashes = ['a9974493', 'd58e5e7e', 'df925302', '70ce4e93', 'c30d1366'];
const dir = ROOT + 'docs/img/watch/';
const oldLeft = fs.readdirSync(dir).filter((f) => oldHashes.some((h) => f.includes(h)));
ok('A5 旧海报文件（15 个）已全部删除', oldLeft.length === 0, { left: oldLeft });
const newCount = fs.readdirSync(dir).filter((f) => ITEMS.some((it) => f.includes(it.hash)));
ok('A6 新海报文件（15 个）齐备', newCount.length === 15, { count: newCount.length });
ok('A7 版本串未 bump（数据轮）', new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(rd('watch.html')) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(rd('watch.html')));

console.log('== B 运行时（本地 8895）==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForFunction(() => document.querySelectorAll('.poster').length > 0, null, { timeout: 20000 });
const res = await p.evaluate(async (ids) => {
  const out = [];
  for (const it of ids) {
    const el = [...document.querySelectorAll('.poster')].find((e) => (e.getAttribute('aria-label') || '').includes(it.title) || (e.innerText || '').includes(it.title));
    const img = el && el.querySelector('img');
    const src = img && img.getAttribute('src');
    const r = src ? await new Promise((resolve) => { const im = new Image(); im.onload = () => resolve({ ok: true, w: im.naturalWidth }); im.onerror = () => resolve({ ok: false }); im.src = src; }) : { ok: false };
    out.push({ title: it.title, src, ...r });
  }
  return { out, blobs: [...document.querySelectorAll('.poster img')].filter((i) => String(i.getAttribute('src') || '').startsWith('blob:')).length, total: document.querySelectorAll('.poster').length };
}, ITEMS);
ok('B1 五张海报全部真实加载且为新 hash', res.out.every((x) => x.ok && ITEMS.some((it) => x.title === it.title && (x.src || '').includes(it.hash))), res.out.map((x) => ({ t: x.title, ok: x.ok, w: x.w })));
ok('B2 全站零 blob 海报', res.blobs === 0, { blobs: res.blobs });
ok('B3 页面 140 张海报', res.total === 140, { total: res.total });
ok('B4 无横向溢出、无 JS 异常', !(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) && errs.length === 0, { errs: errs.slice(0, 3) });
await browser.close();
console.log(`\n第 230 轮：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
