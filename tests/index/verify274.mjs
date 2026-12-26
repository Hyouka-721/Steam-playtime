import { V } from '../tools/versions.mjs';
/* 第 274 轮：
 *  1) 抽屉柱状图改成与主界面 .lw-bar 同款：暖金半透明渐变 + 右侧本周实心强调、圆角；
 *     去掉柱下日期标注，所有柱子从同一底线生长（零时长周 = 3px 极矮基线）；
 *  2) 「玩了什么」桌面固定布局（时间轴内部滚动）下，点击站名 My Game Time 仍能回到最顶端
 *     —— window 与时间轴容器（及左列）一并平滑滚回 0。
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

console.log('== A 静态 ==');
const gdBar = (css.match(/\.gd-bar \{[\s\S]*?\}/) || [''])[0];
ok('A1 抽屉柱图与主界面同款样式（暖金渐变 / 本周实心强调 / 零值矮基线 / 圆角）',
  /linear-gradient\(180deg, rgba\(233, 162, 76, \.62\), rgba\(217, 118, 47, \.30\)\)/.test(gdBar) &&
  /border-radius: 5px 5px 3px 3px/.test(gdBar) &&
  /\.gd-bar-col\.is-cur \.gd-bar \{ background: linear-gradient\(180deg, var\(--accent-2\), var\(--accent\)\); \}/.test(css) &&
  /\.gd-bar-col\.is-zero \.gd-bar \{ height: 3px; opacity: \.45; \}/.test(css) &&
  /\.gd-bars \{ position: relative; display: flex; align-items: flex-end; gap: 6px; height: 104px; \}/.test(css));
ok('A2 抽屉柱下日期标注彻底移除（CSS 与渲染均无 gd-bar-x）',
  !/\.gd-bar-x/.test(css) && !/gd-bar-x/.test(js));
ok('A3 JS 渲染：is-cur 末周 / is-zero 零值 / 与主界面一致的 16%~100% 归一',
  /const cls = 'gd-bar-col' \+ \(i === weeks\.length - 1 \? ' is-cur' : ''\) \+ \(zero \? ' is-zero' : ''\);/.test(js) &&
  /const h = zero \? 0 : Math\.round\(\(0\.16 \+ 0\.84 \* w\.minutes \/ max\) \* 100\);/.test(js) &&
  /style="--h:\$\{h\}%"/.test(js));
ok('A4 站名点击同时复位时间轴容器',
  /const tl = \$\('rp-sec-timeline'\);/.test(js) && /if \(tl && tl\.scrollTop\) tl\.scrollTo\(\{ top: 0, behavior: 'smooth' \}\);/.test(js) &&
  /const backTop = \(\) => \{/.test(js));
ok('A5 版本串 style 223 / app 196',
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html));

const meta = JSON.parse(fs.readFileSync('docs/data/meta.json', 'utf8'));
const topId = Object.values(meta.games_lifetime ?? {}).filter((g) => g.lifetime_minutes > 0)
  .sort((a, b) => b.lifetime_minutes - a.lifetime_minutes)[0].appid;

console.log('== B 运行时 1440×900 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1500);

  // 抽屉柱状图
  await p.click(`#lt-list .rank-item[data-appid="${topId}"]`);
  await p.waitForTimeout(900);
  const gd = await p.evaluate(() => {
    const box = document.getElementById('gd-bars');
    const cols = [...box.querySelectorAll('.gd-bar-col')];
    const bars = cols.map((c) => c.querySelector('.gd-bar'));
    const base = (el) => Math.round(el.getBoundingClientRect().bottom * 10) / 10;
    const bg = (el) => getComputedStyle(el).backgroundImage;
    const curIdx = cols.findIndex((c) => c.classList.contains('is-cur'));
    const zeroIdxs = cols.map((c, i) => c.classList.contains('is-zero') ? i : -1).filter((i) => i >= 0);
    const barH = bars.map((b) => Math.round(b.getBoundingClientRect().height * 10) / 10);
    return {
      n: cols.length, curIdx, zeroIdxs,
      labelCount: box.querySelectorAll('.gd-bar-x').length,
      text: box.innerText.replace(/\s+/g, ''),
      colBottoms: [...new Set(cols.map(base))],
      barBottoms: [...new Set(bars.map(base))],
      barH,
      normalBg: bg(bars[0]), curBg: bg(bars[cols.length - 1]),
      zeroH: zeroIdxs.length ? barH[zeroIdxs[0]] : null,
      cssVarZero: null
    };
  });
  ok('B1 抽屉柱图 12 根、无日期标注文字、全部贴着同一底线',
    gd.n === 12 && gd.labelCount === 0 && gd.text === '' &&
    gd.colBottoms.length === 1 && gd.barBottoms.length === 1,
    { n: gd.n, labelCount: gd.labelCount, text: gd.text, colBottoms: gd.colBottoms, barBottoms: gd.barBottoms });
  ok('B2 普通周为暖金渐变、最右本周实心强调、非零周高度落在 16%~100%',
    /linear-gradient/.test(gd.normalBg) && /233, 162, 76/.test(gd.normalBg) &&
    /linear-gradient/.test(gd.curBg) && gd.normalBg !== gd.curBg && gd.curIdx === 11 &&
    gd.zeroIdxs.every((i) => Math.abs(gd.barH[i] - 3) <= 0.6) &&
    gd.barH.every((h, i) => gd.zeroIdxs.includes(i) || (h >= 104 * 0.16 - 1 && h <= 104 + 0.5)),
    { normalBg: gd.normalBg.slice(0, 80), curBg: gd.curBg.slice(0, 80), curIdx: gd.curIdx, zeroIdxs: gd.zeroIdxs, maxH: Math.max(...gd.barH) });
  await p.keyboard.press('Escape');
  await p.waitForTimeout(350);

  // 玩了什么：时间轴滚动后点站名复位
  await p.click('#steve-replay');
  await p.waitForTimeout(1300);
  const box = await p.locator('#rp-sec-timeline').boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.wheel(0, 1600);
  await p.waitForTimeout(500);
  const scrolled = await p.evaluate(() => ({ tl: Math.round(document.getElementById('rp-sec-timeline').scrollTop), y: window.scrollY }));
  await p.click('#site-title');
  await p.waitForTimeout(900);
  const reset1 = await p.evaluate(() => ({ tl: Math.round(document.getElementById('rp-sec-timeline').scrollTop), y: window.scrollY, headTop: Math.round(document.querySelector('.rp-summary-head').getBoundingClientRect().top) }));
  ok('B3 时间轴滚动后点击 My Game Time → 平滑回到最顶端（scrollTop 0、页面仍在顶）',
    scrolled.tl > 500 && scrolled.y === 0 && reset1.tl === 0 && reset1.y === 0 && reset1.headTop === 180,
    { scrolled, reset1 });

  // 键盘 Enter 同样生效
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.wheel(0, 1200);
  await p.waitForTimeout(400);
  await p.evaluate(() => document.getElementById('site-title').focus());
  await p.keyboard.press('Enter');
  await p.waitForTimeout(900);
  const reset2 = await p.evaluate(() => ({ tl: Math.round(document.getElementById('rp-sec-timeline').scrollTop), y: window.scrollY }));
  ok('B4 键盘 Enter 触发同样复位时间轴',
    reset2.tl === 0 && reset2.y === 0, reset2);
  await ctx.close();
}

console.log('== C 390 冒烟 ==');
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1200);
  await p.click(`#lt-list .rank-item[data-appid="${topId}"]`);
  await p.waitForTimeout(700);
  const r = await p.evaluate(() => {
    const box = document.getElementById('gd-bars');
    const cols = [...box.querySelectorAll('.gd-bar-col')];
    const bottoms = [...new Set(cols.map((c) => Math.round(c.querySelector('.gd-bar').getBoundingClientRect().bottom * 10) / 10))];
    return {
      n: cols.length, labels: box.querySelectorAll('.gd-bar-x').length, bottoms: bottoms.length,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok('C1 390px 抽屉柱图同样无日期标注、底线一致、零溢出',
    r.n === 12 && r.labels === 0 && r.bottoms === 1 && r.overflowX === 0, r);
  await ctx.close();
}
ok('C2 零 JS 异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
