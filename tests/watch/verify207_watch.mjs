import { V } from '../tools/versions.mjs';
/* 第 207 轮：① 评分一律保留一位小数（8→8.0、9→9.0），满分 10 例外保持「10」；
 *           ② 双击短评浮层里，标签与「再翻一部」位置固定，不随标题/短评行数漂移。
 *
 * 用户原话：「影视剧的评分有的是整数如8.0、9.0，但都被省略成8、9，一律保留一位小数
 * 为8.0、9.0，但评分为10除外，保持为10而不是10.0。另外双击短评出现的海报墙界面由于
 * 短评字数不一致有的是两行，有的是一行，导致下面标签和再翻一部在刷新时上下漂移，固定其位置。」
 *
 * 做法：
 *  - watch.js 新增 fmtScore(r)：10 → '10'，其余 toFixed(1)；角标 scoreHtml / 浮层 meta /
 *    重复提示三处单部评分统一走它。均分统计（avg / 平均评分）语义不同，不动。
 *  - watch.css 把 .w-flip-title / .w-flip-note 各固定为两行高度（3.2em / 3.8em），
 *    字体字号颜色行高一律不动；右栏 justify-content:center 下上方总高恒定，
 *    标签与按钮锚在固定位置。
 * 版本：watch.css?v=100 / watch.js?v=73（本轮只改这两支，index 未动）。
 *
 * 复验：静态 7 + 运行时 6。
 */
import { createRequire } from 'module';
import fs from 'fs';
import { fileURLToPath } from 'url';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BASE = 'http://127.0.0.1:8895/watch.html';
const rd = (p) => fs.readFileSync(ROOT + 'docs/' + p, 'utf8');

const html = rd('watch.html'), css = rd('watch.css'), js = rd('watch.js');
const data = JSON.parse(rd('data/watch.json'));
const items = Array.isArray(data) ? data : (data.items || []);

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

console.log('== A 静态 ==');
ok(`A1 版本：watch.css\?v=${V('watch.css')} / watch.js\?v=${V('watch.js')}`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}`).test(html));
ok('A2 fmtScore 存在且满分 10 短路、其余 toFixed(1)（verify66 A7 字面量保留）',
  /function fmtScore\(r\)/.test(js) && /n === 10 \? '10' : n\.toFixed\(1\)/.test(js));
ok('A3 三处单部评分统一走 fmtScore（角标 / 浮层 meta / 重复提示）',
  /var s = fmtScore\(r\)/.test(js) && /★<\/i>' \+ s/.test(js) &&
  /bits\.push\('评分 ' \+ fs\)/.test(js) && /'，评分 ' \+ fs/.test(js));
ok('A4 均分统计未被误改（仍 toFixed 保留原精度）',
  /\/ rated\.length\)\.toFixed\(1\)/.test(js) && /avg\.toFixed\(2\)/.test(js));
ok('A5 标题固定两行高度（height:3.2em + line-height:1.6），字体字号未动',
  /\.w-flip-title \{[^}]*font-size: 24px[^}]*line-height: 1\.6;[^}]*height: 3\.2em/s.test(css));
ok('A6 短评固定两行高度（height:3.8em + line-height:1.9），字号 20（218 轮 15→20，高度随 em 等比增大）',
  /\.w-flip-note \{[^}]*font-size: 20px[^}]*line-height: 1\.9;[^}]*height: 3\.8em/s.test(css));
ok('A7 数据里确有满分 10（冰菓）与整数分（供运行时验证）',
  items.some((x) => x.rating === 10) && items.some((x) => Number.isInteger(x.rating) && x.rating >= 5 && x.rating < 10));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'load' });
await page.waitForSelector('#w-grid .poster', { timeout: 30000 });

console.log('== B 运行时：评分格式 ==');
const scores = await page.evaluate(() => {
  const out = {};
  for (const el of document.querySelectorAll('#w-grid .poster')) {
    const name = (el.querySelector('.poster-name')?.textContent || '').trim();
    const s = el.querySelector('.poster-score');
    if (s) out[name] = s.textContent.trim();
  }
  return out;
});
const ice = items.find((x) => x.title === '冰菓');
const intItem = items.find((x) => Number.isInteger(x.rating) && x.rating >= 5 && x.rating < 10);
ok('B1 满分 10 的角标是「★10」而非「★10.0」（冰菓）',
  ice && scores['冰菓'] === '★10', { ice: ice?.rating, shown: scores['冰菓'] });
ok('B2 整数分角标保留一位小数（' + (intItem?.title || '?') + ' → ★' + intItem?.rating + '.0）',
  intItem && scores[intItem.title] === '★' + intItem.rating + '.0',
  { title: intItem?.title, rating: intItem?.rating, shown: scores[intItem?.title] });
ok('B3 带小数的评分原样保留（如 8.5 / 9.9）',
  Object.values(scores).some((s) => /★\d\.\d$/.test(s)) && !Object.values(scores).some((s) => s === '★10.0'));

console.log('== C 运行时：浮层位置固定 ==');
await page.waitForSelector('#w-quote:not([hidden])');
await page.dblclick('#w-quote');
await page.waitForSelector('#w-flip:not([hidden])', { timeout: 10000 });
const measure = () => page.evaluate(() => {
  const q = (id) => document.getElementById(id).getBoundingClientRect();
  const note = document.getElementById('w-flip-note');
  return {
    title: document.getElementById('w-flip-title').textContent.trim(),
    meta: document.getElementById('w-flip-meta').textContent.trim(),
    tagsTop: +q('w-flip-tags').top.toFixed(1),
    againTop: +q('w-flip-again').top.toFixed(1),
    noteH: +q('w-flip-note').height.toFixed(1),
    titleH: +q('w-flip-title').height.toFixed(1),
    fontNote: getComputedStyle(note).fontSize,
  };
});
// 翻页采样：每次等开合动画（260ms）结束再测，避免 transform 缩放干扰
const samples = [];
for (let i = 0; i < 34; i++) {
  await page.waitForTimeout(320);
  samples.push(await measure());
  await page.click('#w-flip-again');
}
const tagsTops = [...new Set(samples.map((s) => s.tagsTop))];
const againTops = [...new Set(samples.map((s) => s.againTop))];
const noteHeights = [...new Set(samples.map((s) => s.noteH))];
const titleHeights = [...new Set(samples.map((s) => s.titleH))];
ok('C1 标题与短评高度恒定（不随行数变化）',
  noteHeights.length === 1 && titleHeights.length === 1,
  { titleH: titleHeights, noteH: noteHeights });
ok('C2 标签顶部位置固定（34 次翻页仅 1 个 Y 值）', tagsTops.length === 1, { tagsTops });
ok('C3 再翻一部按钮顶部位置固定（34 次翻页仅 1 个 Y 值）', againTops.length === 1, { againTops });
ok('C4 短评字号 20px（第 218 轮 15→20，两行高度仍固定），零 JS 异常',
  samples.every((s) => s.fontNote === '20px') && errs.length === 0,
  { fontNote: [...new Set(samples.map((s) => s.fontNote))], errs });

await browser.close();
console.log(`\n第 207 轮 score-format & flip-stable：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
