import { V } from '../tools/versions.mjs';
/* verify172.mjs — 第 172 轮：「数据」卡显示数据最后更新时间（北京时间 月-日 时:分）
   用户反馈：卡片原先显示 2026-12-03（数据归属日），改成「最近数据更新的时间」，
   格式 12-03 21:01 这种「月-日 时:分」（时区按用户选择 = Asia/Shanghai / UTC+8）。

   契约：
     ① app.js?v=172；fmtDataStamp() 用 UTC 取件 +8h，不依赖浏览器 locale；
     ② #c-data 取 meta.generated_at，不再取 last_snapshot_date；
     ③ 首屏快照第 5 项同步新格式，刷新恢复时不会闪回旧日期；
     ④ 数据页「数据截至 …」口径不变。
   用法：node tests/index/verify172.mjs

   判据演进：第 186 轮全量跑批显形 4 条旧判据（A2/A3/B1/B2）钉在第 172 轮契约上，
   未跟上第 183 轮的 fmtDataStampHTML 结构化 HTML（时间在前）与 innerHTML 赋值，
   已按现契约改判据（红线 7：理由写入 ok 文案）。
   第 187 轮：用户要求日期「12-05」升 .cv-mid（与主卡分钟同 22px），B1 结构正则与
   expected（时:分 与 月-日 之间带空格）同步更新。
   第 188 轮：时间改「时 : 分」（英文冒号两侧各一空格），B1 正则与 expected 同步。 */
import { createRequire } from 'module';
import fs from 'fs';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');

const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const LOCAL = 'http://127.0.0.1:8895/index.html';
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS ', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL ', n, '— ' + JSON.stringify(x))); };

const idx = fs.readFileSync(ROOT + 'docs/index.html', 'utf8');
const js = fs.readFileSync(ROOT + 'docs/app.js', 'utf8');

ok(`A1 版本：app.js\?v=${V('app.js')}（本轮只改 app.js）`,
  new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(idx) && new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(idx),
  (idx.match(/(?:app\.js|style\.css)\?v=\d+/g) || []).join(' '));

ok('A2 时间格式化：UTC ISO → +8h → 时:分 + 月-日，不依赖 locale（183 轮起时间在前）',
  /function fmtDataStampHTML\(iso\)/.test(js) &&
  /new Date\(t \+ 8 \* 3600 \* 1000\)/.test(js) &&
  /getUTCMonth\(\) \+ 1/.test(js) && /getUTCHours\(\)/.test(js) && /getUTCMinutes\(\)/.test(js),
  '理由：183 轮函数改名 fmtDataStampHTML 并结构化 HTML；时区口径不变（固定北京时间）');

ok('A3 数据卡取 generated_at 走 innerHTML，首屏快照同步；数据页口径不变',
  /\$\('c-data'\)\.innerHTML = fmtDataStampHTML\(state\.meta\.generated_at\)/.test(js) &&
  /fmtDataStampHTML\(state\.meta\?\.generated_at\)/.test(js) &&
  /数据截至 \$\{asOf\}/.test(js),
  '理由：183 轮起卡片是结构化 HTML（时间大字在前、日期小字在后），赋值改 innerHTML；数据页「数据截至」仍显示归属日');

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(LOCAL + '?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForFunction(() => document.getElementById('c-data') && !document.getElementById('c-data').classList.contains('sk-value'), null, { timeout: 20000 });
await page.waitForTimeout(600);

const r = await page.evaluate(() => {
  const iso = window.__BOOT?.meta?.generated_at || '';
  const t = Date.parse(iso);
  const d = new Date(t + 8 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  const expected = Number.isFinite(t) ? `${p(d.getUTCHours())} : ${p(d.getUTCMinutes())} ${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}` : null;
  const snap = JSON.parse(sessionStorage.getItem('index.paint.v1') || 'null');
  return {
    iso, expected,
    cardHTML: document.getElementById('c-data').innerHTML,
    card: document.getElementById('c-data').textContent.trim(),
    asOf: window.__BOOT?.meta?.last_snapshot_date,
    snapCard: snap?.cards?.[4],
    range: (document.getElementById('data-range') || {}).textContent || '',
  };
});

ok('B1 数据卡显示北京时间「时 : 分 + 月-日」（188 轮冒号两侧带空格、日期中号同主卡分钟），与 generated_at 现算一致',
  /^\d{2} : \d{2} \d{2}-\d{2}$/.test(r.card) && r.card === r.expected && r.card !== r.asOf &&
  /<b class="cv-big">\d{2} : \d{2}<\/b><span class="cv-small"> <\/span><b class="cv-mid">\d{2}-\d{2}<\/b>/.test(r.cardHTML), r);

ok('B2 首屏快照第 5 项与新卡片 HTML 一致（刷新不闪回旧日期）',
  r.snapCard === r.cardHTML, { snapCard: r.snapCard, cardHTML: r.cardHTML });

ok('B3 数据页「数据截至 …」仍用数据归属日，未被本轮改动',
  r.range.includes('数据截至') && r.range.includes(r.asOf), { range: r.range, asOf: r.asOf });

ok('C1 全程零 JS 异常', errs.length === 0, errs.slice(0, 3));

console.log(`\n第 172 轮数据卡：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
