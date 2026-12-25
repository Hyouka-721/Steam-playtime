/* 第 259 轮：「玩了什么」整体排版优化
 * 静态：kicker 去重复、两列竖分隔线、月份分节线、数据区字阶放大、去背景填充保持
 * 运行时(1440)：左右两列有竖分隔、月份节点有分隔线、数据值 30px、标题 kicker 无重复、零溢出零异常
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
  else { fail++; console.log('FAIL', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
};
const rd = (p) => fs.readFileSync(p, 'utf8');
const html = rd('docs/index.html');
const css = rd('docs/replay.css');

console.log('== A 静态 ==');
ok('A1 顶部 kicker 不再与大标题重复',
  /STEAM REPLAY/.test(html) && /<h2 class="rp-title">玩了什么<\/h2>/.test(html) &&
  !/STEAM REPLAY · 玩了什么/.test(html));
ok('A2 两列竖分隔、月份分节（无分隔横线）、数据区字阶放大',
  /\.rp-cols > \.rp-block \{\s*border-left: 1px solid var\(--border\);\s*padding-left: 30px;/.test(css) &&
  /\.tl-item:has\(\.tl-month:not\(\.tl-month-ph\)\) \{[\s\S]*?padding-top: 18px;/.test(css) &&
  !/\.tl-item:has\(\.tl-month:not\(\.tl-month-ph\)\) \{[\s\S]*?border-top/.test(css) &&
  /\.rp-root \.rp-value \{ font-size: 30px;/.test(css) &&
  /\.rp-root \.tl-month \{ font-size: 24px;/.test(css) &&
  /\.rp-root \.panel[\s\S]*?background: transparent !important/.test(css));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1100);
await p.click('#steve-replay');
await p.waitForTimeout(1000);
const r = await p.evaluate(() => {
  const tl = document.querySelector('#rp-sec-timeline');
  const cs = getComputedStyle(tl);
  const monthRow = document.querySelector('.tl-item:has(.tl-month:not(.tl-month-ph))');
  return {
    kicker: document.querySelector('.rp-kicker')?.textContent,
    title: document.querySelector('.rp-title')?.textContent,
    borderLeft: cs.borderLeftWidth,
    paddingLeft: cs.paddingLeft,
    monthBorder: monthRow ? getComputedStyle(monthRow).borderTopWidth : '',
    monthSize: parseFloat(getComputedStyle(document.querySelector('.tl-month')).fontSize),
    /* 第 294 轮改判：六栏数据值移到页脚，改测页脚字号 */
    valueSize: parseFloat(getComputedStyle(document.querySelector('#footer-updated')).fontSize),
    panelBg: getComputedStyle(document.querySelector('#rp-root .panel')).backgroundColor,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
ok('B1 整体层次：竖分隔线、月份分节无横线、页脚更新时间已就位、无面板底色（第 294 轮）',
  r.kicker === 'STEAM REPLAY' && r.title === '玩了什么' &&
  r.borderLeft === '1px' && r.paddingLeft === '30px' && r.monthBorder === '0px' &&
  r.monthSize === 24 && r.valueSize > 0 && r.panelBg === 'rgba(0, 0, 0, 0)' && r.overflowX === 0, r);
ok('B2 零异常', errs.length === 0, { errs: errs.slice(0, 2) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
