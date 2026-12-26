import { V } from '../tools/versions.mjs';
/*
 * 第 249 轮验证：柱状图悬停详情 + 箭头翻月 + 史蒂夫双向切换
 * 用法：node tests/index/verify249.mjs（需本地服务 8895）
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
const html = rd('docs/index.html');
const app = rd('docs/app.js');
const css = rd('docs/replay.css');
ok('A1 返回按钮与月份按钮列表已移除', !/id="rp-back"/.test(html) && !/rp-back/.test(app) && !/rp-month\b/.test(app) && !/\.rp-month\b/.test(css));
ok('A2 左右箭头与气泡样式存在', /id="rp-prev"/.test(app) && /id="rp-next"/.test(app) && /\.rp-tip\b/.test(css) && /\$\('rp-tip'\)/.test(app));
ok('A3 版本串', new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
ok('A4 史蒂夫双向切换绑定', /state\.view === 'replay' \? 'lifetime' : 'replay'/.test(app) && /rpSyncSteve\(\)/.test(app));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1100);
await p.click('#steve-replay');
await p.waitForTimeout(2200);

const bars = p.locator('.rp-bar-slot');
const barCount = await bars.count();
ok('B1 每日活动柱子全部带 data-day 与键盘焦点', barCount === 23 && await p.evaluate(() =>
  [...document.querySelectorAll('.rp-bar-slot')].every((s) => s.dataset.day && s.getAttribute('tabindex') === '0')), { barCount });

// 悬停有游玩 + 成就解锁的 12-21
await p.locator('.rp-bar-slot[data-day="2026-12-21"]').hover();
await p.waitForTimeout(250);
const tip21 = await p.evaluate(() => {
  const t = document.getElementById('rp-tip');
  return { display: t?.style.display, text: t?.innerText, w: t?.offsetWidth, x: Math.round(t?.getBoundingClientRect().x || 0) };
});
ok('B2 悬停显示当日总时长与分游戏明细、不含成就',
  tip21.display === 'block' && tip21.text.includes('12 月 21 日') && tip21.text.includes('1 h 54 min') &&
  tip21.text.includes('王国保卫战：前线') && !tip21.text.includes('成就'), tip21);

// 零时长柱子同样可悬停
await p.locator('.rp-bar-slot[data-day="2026-12-23"]').hover();
await p.waitForTimeout(200);
const tip23 = await p.evaluate(() => {
  const t = document.getElementById('rp-tip');
  return { display: t?.style.display, text: t?.innerText };
});
ok('B3 零时长柱子也显示当日情况', tip23.display === 'block' && tip23.text.includes('当日无游玩记录'), tip23);

// 遍历所有柱子，确认每一根都能正确弹出对应日期
let allOk = true, bad = [];
for (let i = 0; i < barCount; i++) {
  const slot = bars.nth(i);
  const ds = await slot.getAttribute('data-day');
  await slot.hover();
  await p.waitForTimeout(30);
  const t = await p.evaluate(() => {
    const el = document.getElementById('rp-tip');
    return { display: el?.style.display, head: el?.querySelector('.rp-tip-head')?.textContent };
  });
  const expectHead = Number(ds.slice(5, 7)) + ' 月 ' + Number(ds.slice(8, 10)) + ' 日';
  if (t.display !== 'block' || !t.head.startsWith(expectHead)) { allOk = false; bad.push({ ds, t }); }
}
ok('B4 全部 23 根柱子悬停均展示对应日期', allOk, bad.slice(0, 3));

// 鼠标移出收起 + 键盘聚焦弹出
await p.locator('.rp-sec-title').first().hover();
await p.waitForTimeout(150);
const hidden = await p.evaluate(() => document.getElementById('rp-tip')?.style.display === 'none');
await p.locator('.rp-bar-slot[data-day="2026-12-22"]').focus();
await p.waitForTimeout(150);
const focusTip = await p.evaluate(() => document.getElementById('rp-tip')?.style.display === 'block');
ok('B5 移出收起、键盘聚焦可弹出', hidden && focusTip, { hidden, focusTip });

// 箭头翻月 + 边界禁用
const nav = () => p.evaluate(() => ({
  title: document.querySelector('.rp-title')?.textContent,
  label: document.querySelector('.rp-nav-label')?.textContent,
  prev: document.getElementById('rp-prev')?.disabled,
  next: document.getElementById('rp-next')?.disabled,
  bars: document.querySelectorAll('.rp-bar-slot').length,
  achs: document.querySelectorAll('.rp-ach').length,
  back: !!document.getElementById('rp-back'),
  months: document.querySelectorAll('.rp-month').length
}));
const n0 = await nav();
ok('B6 最新月「下一月」禁用、无返回/月份列表', n0.title === '2026 年 12 月' && n0.next && !n0.prev && !n0.back && n0.months === 0, n0);
await p.click('#rp-prev'); await p.waitForTimeout(450);
const n1 = await nav();
ok('B7 上一月切到 11 月且数据更新', n1.title === '2026 年 11 月' && n1.bars === 30 && n1.achs === 43 && !n1.prev && !n1.next, n1);
await p.click('#rp-prev'); await p.waitForTimeout(450);
const n2 = await nav();
ok('B8 最早月「上一月」禁用', n2.title === '2026 年 10 月' && n2.prev && !n2.next, n2);
await p.click('#rp-next'); await p.waitForTimeout(450);
ok('B9 下一月回到 11 月', (await nav()).title === '2026 年 11 月');

// 史蒂夫双向切换（点击 + 键盘）
await p.click('#steve-replay'); await p.waitForTimeout(450);
const s1 = await p.evaluate(() => ({ hash: location.hash, label: document.getElementById('steve-replay')?.getAttribute('aria-label') }));
ok('B10 史蒂夫点击返回游戏时长并更新语义', s1.hash === '#/lifetime' && s1.label.includes('打开玩了什么'), s1);
await p.focus('#steve-replay'); await p.keyboard.press('Enter'); await p.waitForTimeout(450);
const s2 = await p.evaluate(() => ({ hash: location.hash, label: document.getElementById('steve-replay')?.getAttribute('aria-label') }));
ok('B11 史蒂夫键盘切回玩了什么并更新语义', s2.hash === '#/replay' && s2.label === '返回游戏时长', s2);
ok('B12 零横向溢出、零 JS 异常', await p.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth) && errs.length === 0, { errs: errs.slice(0, 3) });
const align = await p.evaluate(() => {
  const r = (s) => {
    const b = document.querySelector(s).getBoundingClientRect();
    return { top: Math.round(b.top), bottom: Math.round(b.bottom), center: Math.round((b.top + b.bottom) / 2) };
  };
  return { nav: r('.rp-nav'), kicker: r('.rp-kicker'), title: r('.rp-title'), stats: r('.rp-stats'), tops: r('.rp-tops') };
});
ok('B13 月份箭头与「STEAM REPLAY · 玩了什么」平齐、下方竖直位置不变',
  Math.abs(align.nav.center - align.kicker.center) <= 2 &&
  align.title.top === 446 && align.stats.top === 607 && align.tops.top === 820, align);

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
