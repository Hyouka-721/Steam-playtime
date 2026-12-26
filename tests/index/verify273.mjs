import { V } from '../tools/versions.mjs';
/* 第 273 轮（桌面端）：
 *  1) 回退第 272 轮的「桌面榜单两列 + 筛选 + 搜索」——恢复单列动态行高榜单、8 行骨架、无工具条/搜索
 *  2) 删除抽屉头部补全的排名信息行（#gd-rank）
 *  3) 抽屉第二张数据卡：「记录内 51 h 8 min」→「时长占比 36.1%」（同卡片、同字号、同位置）
 *  4) 「玩了什么」桌面固定布局：标题 + 扇形 + 左列固定，仅右列时间轴在自身容器内滚动，整页不滚动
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
const htmlNoCmt = html.replace(/<!--[\s\S]*?-->/g, '');
const js = fs.readFileSync('docs/app.js', 'utf8');
const jsNoCmt = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const css = fs.readFileSync('docs/style.css', 'utf8');
const cssNoCmt = css.replace(/\/\*[\s\S]*?\*\//g, '');
const rcss = fs.readFileSync('docs/replay.css', 'utf8');
const rcssNoCmt = rcss.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
const skCount = (html.match(/class="sk-row"/g) || []).length;
ok('A1 榜单两列 / 筛选 / 搜索已完整回退（HTML / CSS / JS / 骨架 8 行）',
  !/id="rank-tools"|id="rank-search"|data-rf=/.test(htmlNoCmt) &&
  !/column-count:\s*\d/.test(cssNoCmt) && !/\.rank-tools|\.rt-tabs|\.rt-search/.test(cssNoCmt) &&
  !/rankFilter|rankQ|rank-tools|rank-search/.test(jsNoCmt) &&
  !/min-width: 1200px[\s\S]{0,80}rank-row-h/.test(jsNoCmt) &&
  skCount === 8,
  { skCount });
ok('A2 抽屉头部排名信息行已删除（HTML / CSS / JS 均无 gd-rank）',
  !/id="gd-rank"/.test(htmlNoCmt) && !/\.gd-rank\b/.test(cssNoCmt) && !/gd-rank|距上一名/.test(jsNoCmt));
ok('A3 抽屉第二张卡片改为「时长占比 36.1%」（同卡片、同位置）',
  /kpi\('时长占比', sharePct \+ '%'\)/.test(js) &&
  !/kpi\('记录内'/.test(js) &&
  /const sharePct = \(\(\(meta\.lifetime_minutes \|\| 0\) \/ grandTotal\) \* 100\)\.toFixed\(1\)/.test(js));
/* 第 302 轮改判：页脚总高 74→60px，主视图高度预算同步改为 calc(100vh - 172px - 60px) */
ok('A4 玩了什么固定布局样式齐全（页高锁视口、仅时间轴可滚动，第 302 轮）',
  /@media \(min-width: 1101px\) \{[\s\S]*?#view-replay\.active \{\s*height: calc\(100vh - 172px - 60px\);[\s\S]*?overflow: hidden;/.test(rcssNoCmt) &&
  /#view-replay \.rp-summary-head \{[\s\S]*?flex: none;/.test(rcssNoCmt) &&
  /#view-replay #rp-sec-timeline \{[\s\S]*?overflow-y: auto;/.test(rcssNoCmt) &&
  !/\.rp-stack \{ position: sticky/.test(rcssNoCmt));
ok('A5 版本串 style 230 / replay 40 / app 208',
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html));

const meta = JSON.parse(fs.readFileSync('docs/data/meta.json', 'utf8'));
const lifetime = Object.values(meta.games_lifetime ?? {});
const played = lifetime.filter((g) => (g.lifetime_minutes ?? 0) > 0).sort((a, b) => b.lifetime_minutes - a.lifetime_minutes);
const grand = lifetime.reduce((a, g) => a + Math.max(0, g.lifetime_minutes ?? 0), 0);
const expectPct = ((played[0].lifetime_minutes / grand) * 100).toFixed(1) + '%';
const playedCount = played.length;
const idleCount = lifetime.length - playedCount;

console.log('== B 运行时 1440×900 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1600);

  const home = await p.evaluate(() => {
    const rows = [...document.querySelectorAll('#lt-list > .rank-item')];
    const xs = [...new Set(rows.map((e) => Math.round(e.getBoundingClientRect().x)))];
    const hero = document.querySelector('#lh-hero').getBoundingClientRect();
    const first = rows[0].getBoundingClientRect();
    return {
      cols: xs.length, playedRows: rows.length, allRows: document.querySelectorAll('#lt-list .rank-item').length,
      tools: !!document.getElementById('rank-tools') || !!document.getElementById('rank-search'),
      gapHero: Math.round(first.top - hero.bottom),
      nameSize: parseFloat(getComputedStyle(document.querySelector('.rank-name-t')).fontSize),
      minSize: parseFloat(getComputedStyle(document.querySelector('.rank-min')).fontSize),
      docH: document.documentElement.scrollHeight,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok('B1 主界面恢复单列榜单（默认前 15 名 + 剩余游戏单折叠、无工具条/搜索、首行紧接总时长、字阶 17/15.5px）',
    home.cols === 1 && home.playedRows === 15 && home.allRows === playedCount + idleCount && !home.tools &&
    home.gapHero >= 0 && home.gapHero < 40 && home.nameSize === 17 && home.minSize === 15.5 && home.overflowX === 0,
    home);

  // 抽屉
  await p.click('#lt-list .rank-item[role=button]');
  await p.waitForFunction(() => document.querySelectorAll('#gd .gd-ach-row').length > 0, { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(500);
  const gd = await p.evaluate(() => {
    const cards = [...document.querySelectorAll('#gd .gd-kpi')];
    const c = (el) => el ? { k: el.querySelector('.gd-kpi-k')?.innerText, v: el.querySelector('.gd-kpi-v')?.innerText, h: Math.round(el.getBoundingClientRect().height) } : null;
    const k0 = getComputedStyle(cards[0].querySelector('.gd-kpi-k')), k1 = getComputedStyle(cards[1].querySelector('.gd-kpi-k'));
    const v0 = getComputedStyle(cards[0].querySelector('.gd-kpi-v')), v1 = getComputedStyle(cards[1].querySelector('.gd-kpi-v'));
    return {
      w: Math.round(document.getElementById('gd').getBoundingClientRect().width),
      hasRank: !!document.getElementById('gd-rank'),
      c0: c(cards[0]), c1: c(cards[1]), n: cards.length,
      labelSame: k0.fontSize === k1.fontSize && k0.fontWeight === k1.fontWeight && k0.color === k1.color,
      valueSame: v0.fontSize === v1.fontSize && v0.fontWeight === v1.fontWeight && v0.color === v1.color,
      sub: document.getElementById('gd-sub').innerText
    };
  });
  ok('B2 抽屉头部无排名行、第二张卡为「时长占比 ' + expectPct + '」且与「累计时长」同字体同尺寸',
    !gd.hasRank && gd.n === 4 && gd.c0.k === '累计时长' && gd.c1.k === '时长占比' && gd.c1.v === expectPct &&
    gd.c0.h === gd.c1.h && gd.labelSame && gd.valueSame && gd.w === 540 && /天有记录/.test(gd.sub),
    gd);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(350);

  // 玩了什么：固定布局 + 仅时间轴滚动
  await p.click('#steve-replay');
  await p.waitForTimeout(1400);
  await p.waitForFunction(() => [...document.querySelectorAll('#rp-fan img')].every((i) => i.complete && i.naturalWidth > 0), { timeout: 12000 }).catch(() => {});
  await p.waitForTimeout(300);
  const before = await p.evaluate(() => {
    const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const stack = document.querySelector('.rp-stack');
    const tl = document.getElementById('rp-sec-timeline');
    const foot = document.querySelector('.site-footer').getBoundingClientRect();
    return {
      docH: document.documentElement.scrollHeight, vh: innerHeight,
      head: r('.rp-summary-head'), fan: r('#rp-fan'), stack: r('.rp-stack'), tl: r('#rp-sec-timeline'),
      stackFits: stack.scrollHeight <= stack.clientHeight + 1,
      tlOverflow: tl.scrollHeight > tl.clientHeight + 100,
      footerBottom: Math.round(foot.bottom),
      headStatic: getComputedStyle(document.querySelector('.rp-summary-head')).position !== 'sticky',
      stackStatic: getComputedStyle(stack).position !== 'sticky',
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok('B3 玩了什么整页锁定一屏（页高=视口、页脚贴底）、左列完整不滚动、时间轴可独立滚动',
    before.docH === before.vh && before.footerBottom <= before.vh + 1 && before.stackFits && before.tlOverflow && before.overflowX === 0,
    { docH: before.docH, vh: before.vh, footerBottom: before.footerBottom, stackFits: before.stackFits, tlH: before.tl.h });
  const box = await p.locator('#rp-sec-timeline').boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.wheel(0, 1500);
  await p.waitForTimeout(500);
  const after = await p.evaluate(() => {
    const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const tl = document.getElementById('rp-sec-timeline');
    return {
      scrollY: window.scrollY, docScroll: document.scrollingElement.scrollTop,
      tlScroll: Math.round(tl.scrollTop),
      head: r('.rp-summary-head'), fan: r('#rp-fan'), stack: r('.rp-stack'), tl: r('#rp-sec-timeline')
    };
  });
  ok('B4 滚轮滚动只移动时间轴内容：标题/扇形/左列位置像素级不动、页面本身不滚动',
    after.scrollY === 0 && after.docScroll === 0 && after.tlScroll > 500 &&
    JSON.stringify(after.head) === JSON.stringify(before.head) &&
    JSON.stringify(after.fan) === JSON.stringify(before.fan) &&
    JSON.stringify(after.stack) === JSON.stringify(before.stack) &&
    JSON.stringify(after.tl) === JSON.stringify(before.tl),
    { tlScroll: after.tlScroll, scrollY: after.scrollY, head: after.head, fan: after.fan });
  await ctx.close();
}

console.log('== C 1024 / 390 回退确认 ==');
{
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1300);
  const r = await p.evaluate(() => ({ tools: !!document.getElementById('rank-tools'), overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  await p.click('#steve-replay');
  await p.waitForTimeout(900);
  const r2 = await p.evaluate(() => ({
    tlScroll: getComputedStyle(document.getElementById('rp-sec-timeline')).overflowY,
    docH: document.documentElement.scrollHeight,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  ok('C1 1024px 不触发固定布局（页面可正常滚动）、无工具条、零溢出',
    !r.tools && r.overflowX === 0 && r2.tlScroll === 'visible' && r2.docH > 1500 && r2.overflowX === 0, { ...r, ...r2 });
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1200);
  const r = await p.evaluate(() => ({ tools: !!document.getElementById('rank-tools'), overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  ok('C2 390px 无工具条/搜索、零溢出', !r.tools && r.overflowX === 0, r);
  await ctx.close();
}
ok('C3 零 JS 异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
