import { V } from '../tools/versions.mjs';
/* 第 276 轮：
 *  1) 移除单游戏抽屉右上角的 × 关闭键（仍可点遮罩 / 按 Esc 关闭）；
 *  2) 收小「游戏时长突破 Xh」里程碑的下间距（所在周底部留白 16px → 6px）。
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
  else { fail++; console.log('FAIL', name, extra === undefined ? '' : '— ' + JSON.stringify(extra)); }
};
const html = fs.readFileSync('docs/index.html', 'utf8');
const js = fs.readFileSync('docs/app.js', 'utf8');
const css = fs.readFileSync('docs/style.css', 'utf8');
const rcss = fs.readFileSync('docs/replay.css', 'utf8');

console.log('== A 静态 ==');
const cssNoCmt = css.replace(/\/\*[\s\S]*?\*\//g, '');
const rcssNoCmt = rcss.replace(/\/\*[\s\S]*?\*\//g, '');
ok('A1 抽屉 × 关闭键已从 HTML / CSS / JS 移除',
  !/id="gd-close"/.test(html) && !/gd-close/.test(js) && !/\.gd-close/.test(cssNoCmt) &&
  !/\.gd-close/.test(rcssNoCmt) && /tabindex="-1"/.test(html.slice(html.indexOf('<aside class="gd"'))));
ok('A2 抽屉头部不再为关闭键留右侧空档',
  /\.gd-head \{[^}]*display: flex;[^}]*padding-right: 0;|\.gd-head \{ display: flex; gap: 12px; align-items: flex-start; \}/.test(css));
ok('A3 里程碑所在周底部留白 2px、跨月前一周清零（仅保留 18px）',
  /\.rp-root \.tl-item:has\(\.tl-milestone\) \.tl-body \{ padding-bottom: 2px; \}/.test(rcss) &&
  /\.rp-root \.tl-item:has\(\+ \.tl-item \.tl-month:not\(\.tl-month-ph\)\) \.tl-body \{ padding-bottom: 0; \}/.test(rcss));
ok('A4 版本串 style 230 / replay 26 / app 198',
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html));

console.log('== B 运行时 1440×900 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
const p = await ctx.newPage();
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
await p.waitForTimeout(1500);

await p.click('#lt-list .rank-item[role=button]');
await p.waitForTimeout(900);
const open1 = await p.evaluate(() => ({
  open: document.getElementById('gd').classList.contains('is-open'),
  closeBtn: !!document.getElementById('gd-close') || !!document.querySelector('.gd-close'),
  focus: document.activeElement?.id,
  headPadRight: getComputedStyle(document.querySelector('.gd-head')).paddingRight,
  overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
}));
ok('B1 抽屉正常打开且无 × 关闭键、头部无多余右留白', open1.open && !open1.closeBtn && open1.headPadRight === '0px', open1);

await p.keyboard.press('Escape');
await p.waitForTimeout(450);
const closedEsc = await p.evaluate(() => !document.getElementById('gd').classList.contains('is-open'));
ok('B2 Esc 仍可关闭抽屉', closedEsc === true, { closedEsc });

await p.click('#lt-list .rank-item[role=button]');
await p.waitForTimeout(700);
const scrim = await p.evaluate(() => {
  const r = document.getElementById('gd-scrim').getBoundingClientRect();
  return { x: Math.round(r.width / 2), y: Math.round(r.height / 2) };
});
await p.mouse.click(120, 450);
await p.waitForTimeout(450);
const closedScrim = await p.evaluate(() => !document.getElementById('gd').classList.contains('is-open'));
ok('B3 点击遮罩仍可关闭抽屉', closedScrim === true, { closedScrim, scrim });

await p.click('#steve-replay');
await p.waitForTimeout(1300);
const ms = await p.evaluate(() => [...document.querySelectorAll('.tl-milestone')].map((m) => {
  const body = m.closest('.tl-body');
  const item = m.closest('.tl-item');
  const next = item.nextElementSibling;
  return {
    text: m.innerText.trim(),
    padBottom: getComputedStyle(body).paddingBottom,
    gapToNext: next ? Math.round(next.querySelector('.tl-body').firstElementChild.getBoundingClientRect().top - m.getBoundingClientRect().bottom) : null,
  };
}));
ok('B4 每个里程碑所在周底部留白 2px（跨月那一周为 18px 月份间距）',
  ms.length >= 3 && ms.every((x) => x.padBottom === (x.gapToNext === 18 ? '0px' : '2px') && (x.gapToNext === 2 || x.gapToNext === 18)), ms);
ok('B5 零异常零横向溢出', errs.length === 0 && open1.overflowX === 0, errs);

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
