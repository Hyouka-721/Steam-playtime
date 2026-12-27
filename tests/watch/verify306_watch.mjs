import { V } from '../tools/versions.mjs';
/*
 * 第 306 轮验证：史蒂夫头像成为三视图唯一按钮，按 网格 → 时间轴 → 年度总结 → 网格 循环；
 * 删除「视图」按钮（#w-view-btn），右排只剩一枚排序切换图标。
 * 用法：node tests/watch/verify306_watch.mjs（需本地服务 8895）
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)); }
  else { fail++; console.log('FAIL', n, '— ' + JSON.stringify(x)); }
};

const html = fs.readFileSync('docs/watch.html', 'utf8');
const js = fs.readFileSync('docs/watch.js', 'utf8');
const css = fs.readFileSync('docs/watch.css', 'utf8');

console.log('== A 静态 ==');
ok(`A1 版本串 watch.js\?v=${V('watch.js')} / watch.css\?v=${V('watch.css')}`,
  new RegExp(String.raw`src="watch\.js\?v=${V('watch.js')}"`).test(html) && new RegExp(String.raw`href="watch\.css\?v=${V('watch.css')}"`).test(html));
ok('A2 #w-view-btn 已删除，#w-avatar 是唯一三视图切换按钮且初值指向时间轴',
  !/w-view-btn/.test(html) && !/w-view-btn/.test(js.replace(/\/\*[\s\S]*?\*\//g, '')) && !/w-view-btn/.test(css) &&
  /<div class="w-avatar" id="w-avatar" role="button" tabindex="0"\s+aria-pressed="false" aria-label="切换到时间轴视图"><\/div>/.test(html) &&
  /<div class="w-sort[^"]*" id="w-sort" role="group" aria-label="视图与排序">[\s\S]*?<\/div>/.test(html) &&
  (html.match(/data-sort="/g) || []).length === 1);
ok('A3 cycleView 按 网格→时间轴→年度总结→网格 循环，键盘复用同一函数',
  /var cycleView = function \(\) \{/.test(js) &&
  /if \(statsOn\) \{ statsOn = false; layout = 'grid'; \}/.test(js) &&
  /else if \(layout === 'grid'\) \{ layout = 'timeline'; \}/.test(js) &&
  /else \{ statsOn = true; \}/.test(js) &&
  /avatarEl\.addEventListener\('click', cycleView\)/.test(js) &&
  /e\.key === 'Enter' \|\| e\.key === ' '/.test(js) &&
  !/toggleStats|toggleLayout|viewBtnEl/.test(js));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
const want = [
  { name: '网格视图', grid: false, tl: true, stats: true, pressed: 'false', label: '切换到时间轴视图', sorts: 1, fab: true },
  { name: '时间轴视图', grid: true, tl: false, stats: true, pressed: 'false', label: '切换到年度总结', sorts: 0, fab: false },
  { name: '年度总结', grid: true, tl: true, stats: false, pressed: 'true', label: '切换到网格视图', sorts: 0, fab: true },
  { name: '回到网格视图', grid: false, tl: true, stats: true, pressed: 'false', label: '切换到时间轴视图', sorts: 1, fab: true }
];
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForFunction(() => document.querySelectorAll('#w-grid .poster').length > 0, null, { timeout: 20000 });
  for (let i = 0; i < want.length; i++) {
    const exp = want[i];
    if (i > 0) {
      await p.click('#w-avatar');
      await p.waitForTimeout(450);
      if (exp.name === '年度总结') await p.waitForSelector('.st-top-item', { timeout: 15000 });
    }
    const r = await p.evaluate(() => {
      const g = (s) => document.getElementById(s);
      const av = g('w-avatar');
      return {
        grid: g('w-grid').hidden, tl: g('w-tl').hidden, stats: g('w-stats').hidden,
        pressed: av.getAttribute('aria-pressed'), label: av.getAttribute('aria-label'),
        sorts: [...document.querySelectorAll('#w-sort .w-sort-btn')].filter((b) => !b.hidden && getComputedStyle(b).display !== 'none').length,
        fab: g('w-fab').hidden,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
      };
    });
    ok(`B ${w}px 第 ${i + 1} 态「${exp.name}」：容器/高亮/排序/加号/标签全部正确`,
      r.grid === exp.grid && r.tl === exp.tl && r.stats === exp.stats &&
      r.pressed === exp.pressed && r.label === exp.label && r.sorts === exp.sorts &&
      r.fab === exp.fab && r.overflowX === 0, r);
  }
  /* 键盘 Enter 与空格复用同一循环 */
  await p.focus('#w-avatar');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(400);
  const kEnter = await p.evaluate(() => ({ tl: document.getElementById('w-tl').hidden, label: document.getElementById('w-avatar').getAttribute('aria-label') }));
  await p.focus('#w-avatar');
  await p.keyboard.press('Space');
  await p.waitForTimeout(400);
  const kSpace = await p.evaluate(() => ({ stats: document.getElementById('w-stats').hidden, pressed: document.getElementById('w-avatar').getAttribute('aria-pressed') }));
  ok(`B ${w}px 键盘 Enter / Space 等价点击并按序推进`,
    kEnter.tl === false && kEnter.label === '切换到年度总结' &&
    kSpace.stats === false && kSpace.pressed === 'true', { kEnter, kSpace });
  await ctx.close();
}
ok('B4 全程零页面异常', errs.length === 0, errs);
await browser.close();
console.log(`\n=== ${pass} pass / ${fail} fail ===`);
process.exit(fail ? 1 : 0);
