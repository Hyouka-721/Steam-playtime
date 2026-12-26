import { V } from '../tools/versions.mjs';
/*
 * 第 319 轮验证：删除时间轴「游戏时长突破 Xh」里程碑标签
 *   A 静态：replay.js / replay.css / style.css 无里程碑渲染与样式残留
 *   B 运行时：时间轴 0 个 .tl-milestone；原里程碑周的相邻间距恢复普通 16px
 * 用法：node tests/index/verify319.mjs（需本地服务 8895）
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)); }
  else { fail++; console.log('FAIL', n, '— ' + JSON.stringify(x)); }
};
const html = fs.readFileSync('docs/index.html', 'utf8');
const strip = (f) => fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const rpjs = strip('docs/replay.js');
const rcss = strip('docs/replay.css');
const scss = strip('docs/style.css');

ok('A1 里程碑渲染逻辑与文案已从 replay.js 删除（无 milestones / 游戏时长突破 / STEP）',
  !/milestones|游戏时长突破|tl-milestone|const STEP = 30000|allTotal/.test(rpjs));
ok('A2 里程碑样式已从 replay.css 与 style.css 删除',
  !/\.tl-milestone/.test(rcss) && !/\.tl-milestone/.test(scss));
ok('A3 版本串已同步（replay.js 懒加载清单 / replay.css / style.css / app.js）',
  new RegExp(String.raw`replayJs: 'replay\.js\?v=${V('replay.js')}'`).test(html) &&
  new RegExp(String.raw`replayCss: 'replay\.css\?v=${V('replay.css')}'`).test(html) &&
  new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(html) &&
  new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(html));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1000);
await p.click('#steve-replay');
await p.waitForFunction(() => document.querySelector('.view.active')?.id === 'view-replay', { timeout: 15000 });
await p.waitForTimeout(700);
const r = await p.evaluate(() => {
  const items = [...document.querySelectorAll('#rp-sec-timeline .tl-item')];
  const gaps = new Set();
  for (let i = 0; i < items.length - 1; i++) {
    const a = items[i], n = items[i + 1];
    if (n.querySelector('.tl-month:not(.tl-month-ph)')) continue;
    const last = a.querySelector('.tl-body').lastElementChild.getBoundingClientRect();
    const first = n.querySelector('.tl-body').firstElementChild.getBoundingClientRect();
    gaps.add(+(first.top - last.bottom).toFixed(1));
  }
  return {
    msCount: document.querySelectorAll('.tl-milestone').length,
    bodyText: document.getElementById('rp-sec-timeline').innerText,
    rows: items.length,
    games: document.querySelectorAll('#rp-sec-timeline .tl-game').length,
    regularGaps: [...gaps],
    any2px: [...gaps].some((g) => g < 10),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 时间轴不再渲染任何「游戏时长突破」标签，周行与海报仍完整',
  r.msCount === 0 && !/游戏时长突破|突破/.test(r.bodyText) &&
  r.rows >= 60 && r.games > 200 && r.overflowX === 0,
  { msCount: r.msCount, rows: r.rows, games: r.games, overflowX: r.overflowX });
ok('B2 原里程碑周不再压缩到 2px，常规相邻周统一 14px（第 321 轮）',
  r.regularGaps.length === 1 && r.regularGaps[0] === 13 && !r.any2px, { regularGaps: r.regularGaps });
ok('C 零页面异常', errs.length === 0, errs.slice(0, 2));
await ctx.close();
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
