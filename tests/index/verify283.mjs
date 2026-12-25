/*
 * 第 283 轮验证：恢复「点阵图中的点可点开查看当天所玩的游戏」
 * 背景：第 253 轮三栏纯展示改造时摘掉了点阵点击与 #hx-day 容器；
 *       本轮按用户要求只恢复点击下钻，年份选择器等其余控件不加回。
 * 用法：node tests/index/verify283.mjs（需本地服务 8895）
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
const app = fs.readFileSync('docs/app.js', 'utf8');
const rcss = fs.readFileSync('docs/replay.css', 'utf8');
const rcssNoCmt = rcss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 版本串 app 202 / replay 27',
  /src="app\.js\?v=202"/.test(html) && /href="replay\.css\?v=29"/.test(html));
ok('A2 当日明细容器与点击/键盘/收起绑定齐全',
  /id="hx-day"/.test(html) && /hxGrid\.addEventListener\('click'/.test(app) &&
  /hxGrid\.addEventListener\('keydown'/.test(app) && /#hx-day-x/.test(app) &&
  /renderHxDay\(\)/.test(app));
ok('A3 可点击格子恢复 role/tabindex 与 aria-label 提示',
  /role="button" tabindex="0"/.test(app) && /查看当天游戏/.test(app));
ok('A4 replay.css 不再压制可点击光标与悬停描边',
  /\.rp-root \.hx-c\[role="button"\] \{ cursor: pointer; \}/.test(rcssNoCmt) &&
  !/cursor: default/.test(rcssNoCmt) && !/outline: none !important/.test(rcssNoCmt));
ok('A5 未恢复年份选择器与其他控件',
  !/id="hx-year"/.test(html) && !/rpJump/.test(app));

console.log('== B 运行时 1440×900 与 390×844 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const w of [1440, 390]) {
  const h = w === 1440 ? 900 : 844;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1200);
  await p.click('#steve-replay');
  await p.waitForTimeout(700);

  const init = await p.evaluate(() => {
    const cells = [...document.querySelectorAll('#hx-root .hx-c[data-date]')];
    const clickable = cells.filter((c) => c.getAttribute('role') === 'button');
    return {
      cells: cells.length,
      clickable: clickable.length,
      naHasRole: cells.filter((c) => c.classList.contains('lna') && c.hasAttribute('role')).length,
      cursor: clickable.length ? getComputedStyle(clickable[0]).cursor : null,
      dayHidden: document.getElementById('hx-day').hidden,
      stackFits: document.querySelector('.rp-stack').scrollHeight <= document.querySelector('.rp-stack').clientHeight + 1,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok(`B ${w}px 点阵可点击态与默认收起`,
    init.cells > 300 && init.clickable > 0 && init.naHasRole === 0 &&
    init.cursor === 'pointer' && init.dayHidden && init.stackFits && init.overflowX === 0, init);

  // 选一个游玩分钟数 > 0 的日期（aria-label 含「查看当天游戏」且非「没有游玩」）
  const target = await p.evaluate(() => {
    const c = [...document.querySelectorAll('#hx-root .hx-c[data-date][role="button"]')]
      .find((x) => /当天 \d+ min，查看当天游戏/.test(x.getAttribute('aria-label') || ''));
    return c ? c.dataset.date : null;
  });
  ok(`B ${w}px 找到有游玩记录的日期`, !!target, { target });
  const cell = p.locator(`#hx-root .hx-c[data-date="${target}"][role="button"]`);
  await cell.click();
  await p.waitForTimeout(350);
  const opened = await p.evaluate(() => {
    const box = document.getElementById('hx-day');
    const cs = getComputedStyle(box);
    return {
      hidden: box.hidden,
      sel: document.querySelectorAll('#hx-root .hx-c.is-sel').length,
      date: box.querySelector('.hx-day-head b')?.textContent?.trim(),
      sum: box.querySelector('.hx-day-sum')?.textContent?.trim(),
      rows: box.querySelectorAll('.hx-row').length,
      names: [...box.querySelectorAll('.hx-nm')].map((e) => e.textContent.trim()).slice(0, 3),
      bg: cs.backgroundColor,
      border: cs.borderTopWidth,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  /* 第 285 轮改判：当日明细去背景填充与外框，融入页面（透明背景 + 零边框） */
  ok(`B ${w}px 点击展开当天所玩的游戏（第 285 轮去背景与框）`,
    !opened.hidden && opened.sel === 1 && opened.rows > 0 &&
    /款 · 合计/.test(opened.sum || '') && opened.bg === 'rgba(0, 0, 0, 0)' &&
    opened.border === '0px' && opened.overflowX === 0, opened);

  // 再点同一天收起
  await cell.click();
  await p.waitForTimeout(250);
  ok(`B ${w}px 再点同一天收起`,
    await p.evaluate(() => document.getElementById('hx-day').hidden &&
      document.querySelectorAll('#hx-root .hx-c.is-sel').length === 0));

  // × 按钮与 Esc 收起、键盘 Enter 展开
  await cell.click();
  await p.waitForTimeout(250);
  await p.click('#hx-day-x');
  await p.waitForTimeout(250);
  ok(`B ${w}px 点击 × 收起`, await p.evaluate(() => document.getElementById('hx-day').hidden));

  await cell.focus();
  await p.keyboard.press('Enter');
  await p.waitForTimeout(250);
  ok(`B ${w}px 键盘 Enter 展开`, await p.evaluate(() => !document.getElementById('hx-day').hidden));
  await p.keyboard.press('Escape');
  await p.waitForTimeout(250);
  ok(`B ${w}px Esc 收起`, await p.evaluate(() => document.getElementById('hx-day').hidden));

  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
