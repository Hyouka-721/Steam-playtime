import { V } from '../tools/versions.mjs';
/* 第 237 轮：无间道确认（blob+内联修复）+ 罗小黑海报归位
 *   - 无间道 2024 分片 blob→真实、内联 142 条含新片
 *   - 罗小黑1（the-legend-of-hei）用回 b5f5e85f（第一部海报，原本错贴给2）
 *   - 罗小黑2（the-legend-of-hei-2）用新图 5f1ecfd6（HEI Ⅱ）
 * 判据：静态 8 + 运行时 5 = 13 条。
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

const WJ = '2024-11-15-infernal-affairs';
const HEI1 = '2019-10-22-the-legend-of-hei';
const HEI2 = '2026-09-06-the-legend-of-hei-2';
const d = JSON.parse(rd('data/watch.json'));
const boot = JSON.parse((rd('watch.html').match(/window\.__WATCH_BOOT=(\{[\s\S]*?\});<\/script>/) || ['', '{}'])[1]);
const dir = ROOT + 'docs/img/watch/';

console.log('== A 静态 ==');
// 无间道
const wj = d.items.find((x) => x.id === WJ);
const wjShard = JSON.parse(rd('data/watch/2024.json')).items.find((x) => x.id === WJ);
const wjBoot = boot.items.find((x) => x.id === WJ);
ok('A1 无间道主文件/分片/内联三处同步且海报真实', !!wj && /infernal-affairs-3d50d926\.webp$/.test(wj.poster) && !!wjShard && /infernal-affairs-3d50d926\.webp$/.test(wjShard.poster) && !String(wjShard.poster).startsWith('blob:') && !wjShard.__posterPath && !!wjBoot, { title: wj && wj.title, rating: wj && wj.rating, note: wj && wj.note });
ok('A2 内联快照 142 条含无间道', boot.items.length === 142 && !!wjBoot);
// 罗小黑1 用回 b5f5e85f
const h1 = d.items.find((x) => x.id === HEI1);
const h1Shard = JSON.parse(rd('data/watch/2019.json')).items.find((x) => x.id === HEI1);
ok('A3 罗小黑1 用回 b5f5e85f（第一部海报）', /the-legend-of-hei-b5f5e85f\.webp$/.test(h1.poster) && h1.poster_h === 960 && /the-legend-of-hei-b5f5e85f\.webp$/.test(h1Shard.poster) && fs.existsSync(dir + 'the-legend-of-hei-b5f5e85f.webp'), { poster: h1.poster.split('/').pop(), h: h1.poster_h });
// 罗小黑2 用新图 5f1ecfd6
const h2 = d.items.find((x) => x.id === HEI2);
const h2Shard = JSON.parse(rd('data/watch/2026.json')).items.find((x) => x.id === HEI2);
ok('A4 罗小黑2 用新图 5f1ecfd6（HEI Ⅱ）', /the-legend-of-hei-2-5f1ecfd6\.webp$/.test(h2.poster) && h2.poster_h === 916 && /the-legend-of-hei-2-5f1ecfd6\.webp$/.test(h2Shard.poster) && fs.existsSync(dir + 'the-legend-of-hei-2-5f1ecfd6.webp'), { poster: h2.poster.split('/').pop(), h: h2.poster_h });
// 旧文件清理
const oldFiles = ['the-legend-of-hei-e0857026', 'the-legend-of-hei-2-b5f5e85f'];
const oldLeft = fs.readdirSync(dir).filter((f) => oldFiles.some((h) => f.includes(h)));
ok('A5 旧海报文件（罗小黑1的e0857026、罗小黑2的b5f5e85f）已清理', oldLeft.length === 0, { left: oldLeft });
// 新海报三档齐全
const need = ['infernal-affairs-3d50d926', 'the-legend-of-hei-b5f5e85f', 'the-legend-of-hei-2-5f1ecfd6'];
const allThree = need.every((h) => ['', '-320', '-480'].every((s) => fs.existsSync(dir + h + s + '.webp')));
ok('A6 三组新海报三档文件齐全', allThree);
// 版本未 bump（数据轮）
ok('A7 数据轮未 bump 版本（css v97 / js v72）', new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(rd('watch.html')) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(rd('watch.html')));
ok('A8 全站零 blob（主文件）', d.items.every((x) => !String(x.poster || '').startsWith('blob:')));

console.log('== B 运行时（本地 8895）==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForFunction(() => document.querySelectorAll('.poster').length > 0, null, { timeout: 20000 });
const r = await p.evaluate(async (ids) => {
  // 用 片名+观看日期 精确匹配，避免「罗小黑战记」误命中「罗小黑战记2」
  const keys = [['无间道', '2024-11-15'], ['罗小黑战记', '2019-10-22'], ['罗小黑战记2', '2026-09-06']];
  const out = [];
  for (let k = 0; k < ids.length; k++) {
    const el = [...document.querySelectorAll('.poster')].find((e) => { const t = e.innerText || ''; return t.includes(keys[k][0]) && t.includes(keys[k][1]); });
    const img = el && el.querySelector('img');
    const src = img && img.getAttribute('src');
    const load = src ? await new Promise((res) => { const im = new Image(); im.onload = () => res({ ok: true, w: im.naturalWidth }); im.onerror = () => res({ ok: false }); im.src = src; }) : { ok: false };
    out.push({ id: ids[k], src: src && src.split('/').pop(), ...load });
  }
  return { out, total: document.querySelectorAll('.poster').length, blobs: [...document.querySelectorAll('.poster img')].filter((i) => String(i.getAttribute('src') || '').startsWith('blob:')).length };
}, [WJ, HEI1, HEI2]);
ok('B1 无间道海报真实加载（640 宽）', r.out[0].ok && r.out[0].w === 640 && r.out[0].src.includes('infernal-affairs-3d50d926'), r.out[0]);
ok('B2 罗小黑1海报真实加载（b5f5e85f）', r.out[1].ok && r.out[1].w === 640 && r.out[1].src.includes('the-legend-of-hei-b5f5e85f'), r.out[1]);
ok('B3 罗小黑2海报真实加载（5f1ecfd6）', r.out[2].ok && r.out[2].w === 640 && r.out[2].src.includes('the-legend-of-hei-2-5f1ecfd6'), r.out[2]);
ok('B4 全站 142 张、零 blob、零 JS 异常', r.total === 142 && r.blobs === 0 && errs.length === 0, { total: r.total, blobs: r.blobs, errs: errs.slice(0, 3) });
await browser.close();
console.log(`\n第 237 轮：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
