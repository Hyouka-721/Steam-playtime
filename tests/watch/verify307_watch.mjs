import { V } from '../tools/versions.mjs';
/*
 * 第 307 轮验证：观影统计柱状图原位悬停高亮（数字 + 柱体同为醒目柔金）、
 * 堆叠条无悬停详情且段间零黑缝。
 * 用法：node tests/watch/verify307_watch.mjs（需本地服务 8895）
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
  new RegExp(String.raw`src="watch\.js\?v=${V('watch.js')}"`).test(html) &&
  new RegExp(String.raw`href="watch\.css\?v=${V('watch.css')}"`).test(html));
ok('A2 柱状图走纯 CSS 原位悬停高亮，无气泡 / data-tip / stTip 逻辑',
  !/data-tip-|stTipShow|stTipHide|id="st-tip"/.test(js) &&
  /\.w-stats \.st-bar:hover i:not\(\.is-empty\)/.test(css) &&
  /\.w-stats \.st-bar:hover \.st-bar-num/.test(css) &&
  !/\.w-stats \.st-tip/.test(css));
ok('A3 堆叠条段间零黑缝、无底色、无悬停详情规则',
  /\.w-stats \.st-stack \{[^}]*gap: 0;/.test(css) &&
  /\.w-stats \.st-stack \{[^}]*background: none;/.test(css) &&
  !/\.w-stats \.st-stack > i:hover/.test(css) &&
  !/tabindex="0" style="flex:'/.test(js));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 45000 });
await p.waitForSelector('#w-grid .poster', { timeout: 45000 });
await p.click('#w-avatar');
await p.waitForSelector('#w-tl .tl-item', { timeout: 45000 });
await p.click('#w-avatar');
await p.waitForSelector('.st-card', { timeout: 25000 });
await p.waitForTimeout(300);

const readBars = () => p.evaluate(() => {
  const bars = [...document.querySelectorAll('.st-bars .st-bar')];
  return {
    n: bars.length,
    peaks: bars.filter((b) => b.classList.contains('is-peak')).map((b) => ({
      num: b.querySelector('.st-bar-num').textContent,
      numColor: getComputedStyle(b.querySelector('.st-bar-num')).color,
      barColor: getComputedStyle(b.querySelector('i')).backgroundColor
    })),
    hidden: bars.filter((b) => !b.classList.contains('is-peak') &&
      getComputedStyle(b.querySelector('.st-bar-num')).color === 'rgba(0, 0, 0, 0)').length,
    stacks: [...document.querySelectorAll('.st-stack')].map((s) => ({
      gap: getComputedStyle(s).gap, bg: getComputedStyle(s).backgroundColor,
      segs: s.querySelectorAll('i').length,
      tabbable: s.querySelectorAll('i[tabindex]').length
    })),
    tip: document.querySelectorAll('[data-tip-title], #st-tip').length
  };
});

const base = await readBars();
ok('B1 默认仅 2 根峰值柱显示柔金数字（12月 19 / 2020 43），其余 20 根数字隐藏、无气泡',
  base.n === 22 && base.peaks.length === 2 &&
  base.peaks[0].num === '19' && base.peaks[1].num === '43' &&
  base.peaks.every((x) => x.numColor === base.peaks[0].numColor && x.barColor === base.peaks[0].barColor) &&
  base.hidden === 20 && base.tip === 0, base);

const mTarget = p.locator('[data-panel="months"] .st-bar:not(.is-peak):has(i:not(.is-empty))').first();
await mTarget.scrollIntoViewIfNeeded();
await mTarget.hover();
await p.waitForTimeout(300);
const mHover = await p.evaluate(() => {
  const b = document.querySelector('[data-panel="months"] .st-bar:not(.is-peak):has(i:not(.is-empty))');
  const peak = document.querySelector('[data-panel="months"] .st-bar.is-peak');
  return {
    num: b.querySelector('.st-bar-num').textContent,
    numColor: getComputedStyle(b.querySelector('.st-bar-num')).color,
    peakNumColor: getComputedStyle(peak.querySelector('.st-bar-num')).color,
    barColor: getComputedStyle(b.querySelector('i')).backgroundColor,
    peakBarColor: getComputedStyle(peak.querySelector('i')).backgroundColor,
    tip: document.querySelectorAll('[data-tip-title], #st-tip').length
  };
});
ok('B2 悬停月度非峰值柱：柱体与柱顶数字同步变为与 12 月一致的醒目柔金',
  mHover.num !== '' && mHover.num !== '19' &&
  mHover.numColor === mHover.peakNumColor && mHover.barColor === mHover.peakBarColor &&
  mHover.tip === 0, mHover);

const yTarget = p.locator('[data-panel="years"] .st-bar:not(.is-peak):has(i:not(.is-empty))').first();
await yTarget.scrollIntoViewIfNeeded();
await yTarget.hover();
await p.waitForTimeout(300);
const yHover = await p.evaluate(() => {
  const b = document.querySelector('[data-panel="years"] .st-bar:not(.is-peak):has(i:not(.is-empty))');
  const peak = document.querySelector('[data-panel="years"] .st-bar.is-peak');
  return {
    num: b.querySelector('.st-bar-num').textContent,
    numColor: getComputedStyle(b.querySelector('.st-bar-num')).color,
    peakNumColor: getComputedStyle(peak.querySelector('.st-bar-num')).color,
    barColor: getComputedStyle(b.querySelector('i')).backgroundColor,
    peakBarColor: getComputedStyle(peak.querySelector('i')).backgroundColor
  };
});
ok('B3 悬停逐年趋势非峰值柱：柱体与数字同样点亮为醒目柔金',
  yHover.num !== '' && yHover.num !== '43' &&
  yHover.numColor === yHover.peakNumColor && yHover.barColor === yHover.peakBarColor, yHover);

await p.locator('[data-panel="buckets"] .st-stack > i').first().hover();
await p.waitForTimeout(150);
const seg = await p.evaluate(() => {
  const i = document.querySelector('[data-panel="buckets"] .st-stack > i');
  return { filter: getComputedStyle(i).filter, tabIndex: i.tabIndex, tip: document.querySelectorAll('[data-tip-title], #st-tip').length };
});
ok('B4 悬停评分区间堆叠段无任何详情反馈',
  seg.filter === 'none' && seg.tabIndex === -1 && seg.tip === 0, seg);

await p.mouse.move(10, 10);
await p.waitForTimeout(300);
const off = await p.evaluate(() => {
  const b = document.querySelector('[data-panel="months"] .st-bar:not(.is-peak):has(i:not(.is-empty))');
  return { numColor: getComputedStyle(b.querySelector('.st-bar-num')).color, barColor: getComputedStyle(b.querySelector('i')).backgroundColor };
});
ok('B5 鼠标移出后非峰值柱恢复隐藏数字与暗金柱体',
  off.numColor === 'rgba(0, 0, 0, 0)' && off.barColor !== base.peaks[0].barColor, off);

await p.keyboard.press('Tab');   /* 进入键盘导航模式，使 :focus-visible 生效 */
await p.locator('[data-panel="years"] .st-bar:not(.is-peak):has(i:not(.is-empty))').first().focus();
await p.waitForTimeout(300);
const focus = await p.evaluate(() => {
  const b = document.activeElement;
  const peak = document.querySelector('[data-panel="years"] .st-bar.is-peak');
  return {
    numColor: getComputedStyle(b.querySelector('.st-bar-num')).color,
    peakNumColor: getComputedStyle(peak.querySelector('.st-bar-num')).color,
    barColor: getComputedStyle(b.querySelector('i')).backgroundColor,
    peakBarColor: getComputedStyle(peak.querySelector('i')).backgroundColor
  };
});
ok('B6 键盘聚焦同样原位点亮数字与柱体',
  focus.numColor === focus.peakNumColor && focus.barColor === focus.peakBarColor, focus);

await p.setViewportSize({ width: 390, height: 844 });
await p.waitForTimeout(150);
const narrow = await p.evaluate(() => ({
  ov: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  gaps: [...document.querySelectorAll('.st-stack')].map((s) => getComputedStyle(s).gap)
}));
ok('B7 窄屏 0 横向溢出、堆叠条仍无黑缝',
  narrow.ov === 0 && narrow.gaps.length === 2 && narrow.gaps.every((g) => g === '0px'), narrow);
ok('B8 无 JS 异常', errs.length === 0, errs);

console.log(`== 结果：${pass} PASS / ${fail} FAIL ==`);
await browser.close();
process.exit(fail ? 1 : 0);
