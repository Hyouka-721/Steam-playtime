import { V } from '../tools/versions.mjs';
/* 第 234 轮：年度歌单歌手紧跟歌名右侧（隔 gap 6px，不再顶到行尾）
 *   watch.css .st-song-meta justify-content: space-between → flex-start，gap 6px 不变。
 *   单侧 bump：watch.css v95→96（watch.js 保持 v72）。
 * 判据：静态 4 + 运行时 6 = 10 条。
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'url';
const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL', n, '— ' + JSON.stringify(x))); };

const html = rd('watch.html');
const css = rd('watch.css');

console.log('== A 静态 ==');
ok('A1 .st-song-meta 用 flex-start（歌手紧跟歌名）', /\.st-song-meta \{[^}]*display: flex;[^}]*justify-content: flex-start/.test(css) && !/\.st-song-meta \{[^}]*justify-content: space-between/.test(css));
ok('A2 gap 仍为 6px', /\.st-song-meta \{[^}]*gap: 6px/.test(css));
ok('A3 字号颜色未变（歌名 12px/strong、歌手 11px/faint）', /\.st-song-title \{[^}]*font-size: 12px;[^}]*color: var\(--text-strong\)/.test(css) && /\.st-song-artist \{[^}]*font-size: 11px;[^}]*color: var\(--text-faint\)/.test(css));
ok('A4 css bump 到 v96，js 仍 v72', new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html));

console.log('== B 运行时（本地 8895）==');
async function ensureTimeline(page) {
  const tlBtn = await page.$('#w-avatar');
  if (tlBtn) await tlBtn.click();
  await page.waitForTimeout(400);
}
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForFunction(() => document.querySelectorAll('.poster').length > 0, null, { timeout: 20000 });
await ensureTimeline(p);
await p.waitForSelector('#w-tl .tl-item', { timeout: 20000 });
await p.click('#w-avatar');
await p.waitForSelector('.st-song-list .st-song', { state: 'attached', timeout: 15000 });
await p.waitForTimeout(800);
const r = await p.evaluate(() => {
  const songs = [...document.querySelectorAll('.st-song')];
  const rows = songs.map((li) => {
    const title = li.querySelector('.st-song-title');
    const artist = li.querySelector('.st-song-artist');
    const meta = li.querySelector('.st-song-meta');
    if (!title || !artist || !meta) return null;
    const tb = title.getBoundingClientRect(), ab = artist.getBoundingClientRect(), mb = meta.getBoundingClientRect();
    const ts = getComputedStyle(title), as = getComputedStyle(artist);
    return {
      sameLine: Math.abs(tb.top - ab.top) <= 4,
      artistRight: ab.left >= tb.right - 1,
      gap: Math.round(ab.left - tb.right),                 // 歌名与歌手之间的实际间距
      notAtEnd: mb.right - ab.right > 8,                   // 歌手没有顶到行尾（留出右侧空间）
      titleFont: ts.fontSize, artistFont: as.fontSize,
      titleColor: ts.color, artistColor: as.color,
    };
  }).filter(Boolean);
  return {
    songCount: songs.length,
    rows,
    allSameLine: rows.length > 0 && rows.every((x) => x.sameLine),
    allArtistRight: rows.length > 0 && rows.every((x) => x.artistRight),
    gaps: rows.map((x) => x.gap),
    notAtEndCount: rows.filter((x) => x.notAtEnd).length,
    styles: rows[0] || null,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  };
});
ok('B1 9 组×10 首结构不变', r.songCount === 90, { songCount: r.songCount });
ok('B2 歌名与歌手同行、歌手在右', r.allSameLine && r.allArtistRight, { sample: r.rows.slice(0, 2) });
ok('B3 歌手紧跟歌名（间隔 6px，多数行未顶到行尾）', r.gaps.every((g) => g >= 4 && g <= 10) && r.notAtEndCount >= r.rows.length * 0.5, { gapsSample: r.gaps.slice(0, 10), notAtEnd: r.notAtEndCount + '/' + r.rows.length });
ok('B4 字号颜色不变（12px/11px、色值生效）', r.styles && r.styles.titleFont === '12px' && r.styles.artistFont === '11px' && r.styles.titleColor !== r.styles.artistColor, { styles: r.styles });
ok('B5 无横向溢出', !r.overflow, { overflow: r.overflow });
ok('B6 无 JS 异常', errs.length === 0, { errs: errs.slice(0, 3) });
await browser.close();
console.log(`\n第 234 轮：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
