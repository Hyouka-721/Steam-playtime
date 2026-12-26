import { V } from '../tools/versions.mjs';
/* 第 233 轮：年度歌单歌手名移到歌名同一行右侧
 *   watch.js 把 st-song-title / st-song-artist 包进 .st-song-meta 横向容器；
 *   watch.css 加横向 flex（歌手靠右），两者 font-size/color 原样不变。
 *   双侧 bump：watch.js v71→72、watch.css v94→95。
 * 判据：静态 5 + 运行时 6 = 11 条。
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
const js = rd('watch.js');
const css = rd('watch.css');

console.log('== A 静态 ==');
ok('A1 JS 已用 .st-song-meta 包住歌名+歌手', /<span class="st-song-meta">'[\s\S]{0,120}st-song-title[\s\S]{0,120}st-song-artist/.test(js));
ok('A2 CSS 有 .st-song-meta 横向 flex', /\.st-song-meta \{[^}]*display: flex;[^}]*justify-content: space-between/.test(css));
ok('A3 歌名字号颜色未变（12px / text-strong）', /\.st-song-title \{[^}]*font-size: 12px;[^}]*color: var\(--text-strong\)/.test(css));
ok('A4 歌手段字号颜色未变（11px / text-faint）', /\.st-song-artist \{[^}]*font-size: 11px;[^}]*color: var\(--text-faint\)/.test(css));
ok('A5 双侧 bump 到 js v72 / css v95', new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html) && new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html));

console.log('== B 运行时（本地 8895）==');
async function ensureTimeline(page) {
  const tlBtn = await page.$('button[aria-label*="时间轴"]');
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
    const tb = title.getBoundingClientRect();
    const ab = artist.getBoundingClientRect();
    const ts = getComputedStyle(title);
    const as = getComputedStyle(artist);
    return {
      sameLine: Math.abs(tb.top - ab.top) <= 4,           // 同行（基线对齐，顶差极小）
      artistRight: ab.left >= tb.right - 1,               // 歌手在歌名右侧
      titleFont: ts.fontSize, artistFont: as.fontSize,
      titleColor: ts.color, artistColor: as.color,
      metaDisplay: getComputedStyle(meta).display,
    };
  }).filter(Boolean);
  const groups = [...document.querySelectorAll('.st-song-year')].map((g) => g.querySelectorAll('.st-song').length);
  return {
    songCount: songs.length,
    rows,
    allSameLine: rows.length > 0 && rows.every((x) => x.sameLine),
    allArtistRight: rows.length > 0 && rows.every((x) => x.artistRight),
    styles: rows.length ? rows[0] : null,
    groups,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  };
});
ok('B1 年度歌单 9 组 × 10 首、结构不变', r.songCount === 90 && r.groups.length === 9 && r.groups.every((n) => n === 10), { songCount: r.songCount, groups: r.groups });
ok('B2 每首歌名与歌手同一行', r.allSameLine, { sample: r.rows.slice(0, 2).map((x) => ({ sameLine: x.sameLine, topDiff: x.sameLine })) });
ok('B3 歌手在歌名右侧', r.allArtistRight, { sample: r.rows.slice(0, 2).map((x) => x.artistRight) });
ok('B4 .st-song-meta 横向 flex', r.styles && r.styles.metaDisplay === 'flex', { display: r.styles && r.styles.metaDisplay });
ok('B5 字号颜色不变（歌名 12px、歌手 11px，色值仍生效）', r.styles && r.styles.titleFont === '12px' && r.styles.artistFont === '11px' && r.styles.titleColor !== r.styles.artistColor, { styles: r.styles });
ok('B6 无横向溢出、无 JS 异常', !r.overflow && errs.length === 0, { overflow: r.overflow, errs: errs.slice(0, 3) });
await browser.close();
console.log(`\n第 233 轮：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
