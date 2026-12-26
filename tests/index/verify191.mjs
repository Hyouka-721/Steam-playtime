import { V } from '../tools/versions.mjs';
/* verify191.mjs — 第 191 轮：全成就勋章墙「时长=全成就时刻 + 日期 + 按日期倒序」
   契约：
     ① 静态：PERFECT_AT  Eight 条 appid → {hours,date} 表；无 .badge-name 规则；
     ② 提示语含「仅供参考」；
     ③ 运行时：勋章数 = ach_perfect.length、无 .badge-name、时长/日期与表一致、日期由近及远；
     ④ 全程零 JS 异常、零 title 属性（全站红线）。
   用法：node tests/index/verify191.mjs */
import { createRequire } from 'module';
import fs from 'fs';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');

const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const LOCAL = 'http://127.0.0.1:8895/index.html';
const EXPECT = [
  ['246420', '38.8 h', '2026.11.27'],
  ['105600', '102.6 h', '2026.09.09'],
  ['990630', '6.2 h', '2026.04.07'],
  ['557600', '3.9 h', '2026.04.06'],
  ['646570', '347.4 h', '2026.04.05'],
  ['431960', '57.6 h', '2026.03.10'],
  ['733070', '35.5 h', '2025.12.04'],
  ['3167020', '68.2 h', '2025.11.27'],
];
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS ', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL ', n, '— ' + JSON.stringify(x))); };

const css = fs.readFileSync(ROOT + 'docs/style.css', 'utf8');
const js = fs.readFileSync(ROOT + 'docs/app.js', 'utf8');
const html = fs.readFileSync(ROOT + 'docs/index.html', 'utf8');

ok(`A1 版本：style.css\?v=${V('style.css')} / app.js\?v=${V('app.js')}（193 轮再收间距、删提示语后缀）`,
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html),
  (html.match(/(?:app\.js|style\.css)\?v=\d+/g) || []).join(' '));

ok('A2 静态：PERFECT_AT 表含八款、无 .badge-name 规则、有 .badge-date',
  /const PERFECT_AT = \{[\s\S]*?\};/.test(js) && !/\.badge-name\s*\{/.test(css) && /\.badge-date\s*\{/.test(css),
  '理由：勋章下方只留时长+日期两行（191 轮）；192 轮按用户要求时长数字与单位间加空格、日期负 margin 收紧间距');

ok('A3 提示语只留「N 款全部解锁」（193 轮按用户要求删「· 时长仅供参考」）、不再写「点一枚」',
  /款全部解锁`/.test(js) && !/时长仅供参考/.test(js) && !/点一枚/.test(js),
  '理由：用户要求删掉提示语后缀，勋章墙只显示解锁数量');

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(LOCAL + '?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await page.waitForFunction(() => document.querySelector('#badges .badge'), null, { timeout: 20000 });
await page.evaluate(() => document.getElementById('card-ach')?.click());
await page.waitForTimeout(700);

const r = await page.evaluate(() => {
  const badges = [...document.querySelectorAll('#badges .badge')];
  return {
    count: badges.length,
    names: document.querySelectorAll('#badges .badge-name').length,
    titles: document.querySelectorAll('#badges [title]').length,
    hint: document.getElementById('badge-hint')?.textContent?.trim(),
    rows: badges.map((b) => ({
      appid: b.dataset.appid,
      min: b.querySelector('.badge-min')?.textContent?.trim(),
      date: b.querySelector('.badge-date')?.textContent?.trim(),
    })),
    perfect: window.__BOOT?.meta?.ach_perfect?.length ?? -1,
  };
});

ok('B1 勋章数量与 ach_perfect 一致、无游戏名/无 title',
  r.count === r.perfect && r.names === 0 && r.titles === 0, { count: r.count, perfect: r.perfect, names: r.names, titles: r.titles });

ok('B2 每枚勋章的「全成就时时长 + 日期」与用户给的清单一致',
  r.rows.length === EXPECT.length && EXPECT.every(([id, h, date], i) => r.rows[i].appid === id && r.rows[i].min === h && r.rows[i].date === date),
  r.rows);

ok('B3 按日期由近及远排列（降序）',
  r.rows.map((x) => x.date).every((d, i, a) => i === 0 || a[i - 1] >= d),
  r.rows.map((x) => x.date));

ok('B4 提示语在页面上生效且无后缀', r.hint === '8 款全部解锁', r.hint);

ok('C1 全程零 JS 异常', errs.length === 0, errs.slice(0, 3));
console.log(`\n第 191 轮勋章墙：${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
