/* 第 272 轮：桌面端全面优化
 *  1) 「玩了什么」左列 sticky（让开吸顶页眉 172px，top:188px）
 *  2) 六张数据小卡 3 列 × 2 行，数值不再折行
 *  3) 主界面柱状图弹性撑满右侧（上限 760px），消除中段 437px 空档
 *  4) 成就按 appid 拆分（data/achievements/{appid}.json），抽屉按需只拉当前游戏；加载中有文字提示
 *  5) 抽屉头部补充全站排名 / 占已玩时长比例 / 距上一名
 *  6) 抽屉桌面宽度 460 → 540px
 *  7) 桌面 ≥1200px 榜单两列（列优先，行高 52px）+ 筛选（全部/在玩/未启动）+ 名称搜索
 *  9) 标题右侧扇形 4 张封面同步淡入、右缘由 7px 溢出修正为严格对齐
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
const build = fs.readFileSync('scripts/pipeline/build.mjs', 'utf8');

console.log('== A 静态 ==');
ok('A1 站点/ 左列 sticky + 数据卡 3 列 + 扇形右移',
  /@media \(min-width: 1101px\) \{\s*\.rp-stack \{ position: sticky; top: 188px; \}/.test(rcss) &&
  /\.rp-root \.health \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/.test(rcss) &&
  /\.rp-root \.h-value \{ white-space: nowrap; \}/.test(rcss) &&
  /\.rp-fan \{ padding: 4px 10px 4px 0; \}/.test(rcss));
ok('A2 柱状图弹性撑满（max-width 760px）',
  /\.lh-weeks \{[\s\S]*?flex: 1 1 auto;[\s\S]*?max-width: 760px;/.test(css) &&
  /@media \(max-width: 860px\) \{[\s\S]*?\.lh-weeks \{ flex: none; width: 100%;/.test(css));
ok('A3 成就拆分：构建脚本产出按 appid 文件 + 前端 ensureAchGame + 抽屉按需拉取',
  /OUT_ACH_DIR = path\.join\(OUT_DIR, 'achievements'\)/.test(build) && /path\.join\(OUT_ACH_DIR/.test(build) &&
  /function ensureAchGame\(appid\)/.test(js) &&
  /ensureAchGame\(appid\)\.then\(\(rec\) => \{/.test(js) &&
  /正在读取成就…/.test(js) &&
  fs.existsSync('docs/data/achievements/646570.json') &&
  JSON.parse(fs.readFileSync('docs/data/achievements/646570.json', 'utf8')).achievements.length > 0);
ok('A4 抽屉 540px + 排名信息行',
  /width: min\(540px, 100vw\)/.test(css) &&
  /<div class="gd-rank" id="gd-rank"><\/div>/.test(html) &&
  /全站第 \$\{rankIdx \+ 1\} \/ \$\{ranked\.length\} · 占已玩时长/.test(js) &&
  /距上一名 \$\{hm\(gap\)\}/.test(js));
ok('A5 榜单两列 / 工具条 / 骨架行同步',
  /@media \(min-width: 1200px\) \{\s*#lt-list \{[\s\S]*?column-count: 2;/.test(css) &&
  /id="rank-tools"/.test(html) && /data-rf="playing"/.test(html) && /id="rank-search"/.test(html) &&
  /(document\.querySelectorAll\('\.sk-row'\)\.length|class="sk-row")/.test(html) &&
  (html.match(/class="sk-row"/g) || []).length >= 24);
ok('A6 扇形同步淡入（不再逐张）且在 initCoverFade 中排除',
  /const SEL = 'img\.rank-capsule, \.tl-game img, #gd-cap';/.test(js) &&
  /imgs\.forEach\(\(im\) => im\.classList\.add\('is-loaded'\)\)/.test(js) &&
  !/rp-fan[\s\S]{0,120}loading="lazy"/.test(js.slice(js.indexOf('function renderReplayFan'), js.indexOf('function renderReplayFan') + 1600)));
ok('A7 版本串 style 221 / replay 14 / app 194',
  /style\.css\?v=221/.test(html) && /replay\.css\?v=14/.test(html) && /app\.js\?v=194/.test(html));

const meta = JSON.parse(fs.readFileSync('docs/data/meta.json', 'utf8'));
const lifetime = Object.values(meta.games_lifetime ?? {});
const playedCount = lifetime.filter((g) => (g.lifetime_minutes ?? 0) > 0).length;
const idleCount = lifetime.filter((g) => (g.lifetime_minutes ?? 0) === 0).length;
const top = lifetime.slice().sort((a, b) => b.lifetime_minutes - a.lifetime_minutes).filter((g) => g.lifetime_minutes > 0);
const grand = top.reduce((a, g) => a + g.lifetime_minutes, 0);
const topPct = ((top[0].lifetime_minutes / grand) * 100).toFixed(1);

console.log('== B 运行时 1440×900 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');
    (window.__sh=[]);
    new PerformanceObserver((l)=>{ for (const e of l.getEntries()) { if (!e.hadRecentInput && e.value>0) window.__sh.push(+e.value.toFixed(4)); } }).observe({type:'layout-shift', buffered:true});`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  const reqs = [];
  p.on('request', (r) => { if (/\/data\/achievements/.test(r.url())) reqs.push(r.url().split('/data/')[1]); });
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1800);

  const home = await p.evaluate(() => {
    const q = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    const rows = [...document.querySelectorAll('#lt-list > .rank-item')];
    const xs = [...new Set(rows.map((e) => Math.round(e.getBoundingClientRect().x)))].sort((a, b) => a - b);
    return {
      cls: +window.__sh.reduce((a, v) => a + v, 0).toFixed(4),
      cols: xs.length, xs, rowH: Math.round(rows[0].getBoundingClientRect().height),
      playedRows: rows.length, allRows: document.querySelectorAll('#lt-list .rank-item').length,
      docH: document.documentElement.scrollHeight,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      val: q('#c-lifetime'), weeks: q('#lh-weeks'), hero: q('#lh-hero'), tools: q('#rank-tools'), list: q('#lt-list'),
      barW: Math.round(document.querySelectorAll('.lw-bar')[3].getBoundingClientRect().width),
      toolsInPanel: !!document.querySelector('#lt-main .panel-main #rank-tools'),
      searchVisible: !!document.getElementById('rank-search') && getComputedStyle(document.getElementById('rank-search')).display !== 'none'
    };
  });
  ok('B1 两列榜单（行高 52px）、40 行已玩 + 隐藏 17 行未启动、页面高度减半、CLS=0',
    home.cols === 2 && Math.abs(home.rowH - 52) <= 1 && home.playedRows === playedCount && home.allRows === playedCount + idleCount &&
    home.docH < 2300 && home.cls <= 0.02 && home.overflowX === 0,
    { cols: home.cols, rowH: home.rowH, playedRows: home.playedRows, allRows: home.allRows, docH: home.docH, cls: home.cls });
  ok('B2 柱状图撑满右侧（760px、柱宽 ≥ 45px）、与总时长之间空档明显收窄',
    home.weeks.w === 760 && home.barW >= 45 && (home.weeks.x - (home.val.x + home.val.w)) < 200 &&
    Math.abs(home.weeks.h - home.val.h) <= 4,
    { valRight: home.val.x + home.val.w, weeksLeft: home.weeks.x, weeksW: home.weeks.w, barW: home.barW });
  ok('B3 工具条位于总时长与榜单之间、筛选与搜索可见',
    home.toolsInPanel && home.searchVisible && home.tools.y >= home.hero.y + home.hero.h - 2 && home.list.y >= home.tools.y + home.tools.h - 2,
    { tools: home.tools, list: home.list });

  // 筛选
  await p.click('#rank-tools button[data-rf=playing]');
  await p.waitForTimeout(350);
  const f1 = await p.evaluate(() => ({
    rows: document.querySelectorAll('#lt-list > .rank-item').length,
    names: [...document.querySelectorAll('#lt-list > .rank-item .rank-name')].every((n) => /在玩/.test(n.innerText)),
    on: document.querySelector('#rank-tools button.on')?.dataset.rf,
    toggle: !!document.getElementById('idle-toggle')
  }));
  ok('B4 筛选「在玩」只留在玩游戏、折叠区隐藏、按钮高亮',
    f1.rows > 0 && f1.rows < playedCount && f1.names && f1.on === 'playing' && !f1.toggle, f1);
  await p.click('#rank-tools button[data-rf=idle]');
  await p.waitForTimeout(350);
  const f2 = await p.evaluate(() => ({
    rows: document.querySelectorAll('#lt-list > .rank-item').length,
    firstNo: Number(document.querySelector('#lt-list .rank-no')?.textContent),
    allZero: [...document.querySelectorAll('#lt-list > .rank-item')].every((r) => r.classList.contains('zero'))
  }));
  ok('B5 筛选「未启动」列出全部 0 时长游戏且名次沿用完整榜（41 起）',
    f2.rows === idleCount && f2.firstNo === playedCount + 1 && f2.allZero, f2);
  await p.click('#rank-tools button[data-rf=all]');
  await p.waitForTimeout(300);
  await p.fill('#rank-search', '尖塔');
  await p.waitForTimeout(350);
  const f3 = await p.evaluate(() => ({
    rows: document.querySelectorAll('#lt-list > .rank-item').length,
    names: [...document.querySelectorAll('#lt-list > .rank-item .rank-name-t')].map((n) => n.textContent),
    foot: document.querySelector('.list-foot')?.innerText || '',
    inputKeeps: document.activeElement?.id === 'rank-search'
  }));
  ok('B6 名称搜索命中、角标保持完整榜名次、输入框不丢焦点',
    f3.rows === 2 && f3.names.every((n) => n.includes('尖塔')) && /符合条件 2 款/.test(f3.foot) && f3.inputKeeps, f3);
  await p.fill('#rank-search', '');
  await p.waitForTimeout(350);
  const f4 = await p.evaluate(() => ({ all: document.querySelectorAll('#lt-list .rank-item').length, rows: document.querySelectorAll('#lt-list > .rank-item').length }));
  ok('B7 清空搜索恢复完整榜单（40 + 折叠区 17）', f4.rows === playedCount && f4.all === playedCount + idleCount, f4);

  // 抽屉
  const t0 = Date.now();
  await p.click('#lt-list .rank-item[role=button]');
  let rows = 0, ms = 0;
  for (let i = 0; i < 30; i++) {
    await p.waitForTimeout(120);
    rows = await p.evaluate(() => document.querySelectorAll('#gd .gd-ach-row').length);
    if (rows > 0) { ms = Date.now() - t0; break; }
  }
  await p.waitForTimeout(450);
  const gd = await p.evaluate(() => {
    const box = document.getElementById('gd').getBoundingClientRect();
    const cap = document.getElementById('gd-cap');
    return {
      w: Math.round(box.width), rows: document.querySelectorAll('#gd .gd-ach-row').length,
      rank: document.getElementById('gd-rank').innerText,
      sub: document.getElementById('gd-sub').innerText,
      capLoaded: cap.complete && cap.naturalWidth > 0 && parseFloat(getComputedStyle(cap).opacity) === 1,
      loadingGone: !document.querySelector('.gd-ach-loading'),
      noTitle: !document.querySelector('#gd-bars .gd-bar-col').hasAttribute('title')
    };
  });
  ok('B8 抽屉宽 540px、头部显示全站排名/占比、封面淡入完成',
    gd.w === 540 && gd.rank === `全站第 1 / ${top.length} · 占已玩时长 ${topPct}%` && gd.sub.includes('天有记录') && gd.capLoaded,
    gd);
  ok('B9 成就按 appid 小文件加载（约 200ms 出列表、不再请求整包 400KB）',
    rows > 0 && ms < 1500 && gd.rows === rows && gd.loadingGone &&
    reqs.some((u) => /^achievements\/\d+\.json$/.test(u)) && !reqs.includes('achievements.json'),
    { ms, rows, reqs: reqs.slice(-3) });

  await p.keyboard.press('Escape');
  await p.waitForTimeout(350);

  // 玩了什么
  await p.click('#steve-replay');
  await p.waitForTimeout(1200);
  await p.waitForFunction(() => [...document.querySelectorAll('#rp-fan img')].every((i) => i.complete && i.naturalWidth > 0), { timeout: 12000 }).catch(() => {});
  await p.waitForTimeout(300);
  const rp = await p.evaluate(() => {
    const root = document.getElementById('rp-root').getBoundingClientRect();
    const fan = document.getElementById('rp-fan').getBoundingClientRect();
    const stack = document.querySelector('.rp-stack');
    const cs = getComputedStyle(stack);
    const hs = [...document.querySelectorAll('#health .h-item')];
    const hcols = getComputedStyle(document.querySelector('.health')).gridTemplateColumns.split(' ').filter(Boolean).length;
    return {
      pos: cs.position, top: cs.top,
      cols: hcols, itemHeights: [...new Set(hs.map((h) => Math.round(h.getBoundingClientRect().height)))],
      valueHeights: [...new Set([...document.querySelectorAll('#health .h-value')].map((v) => Math.round(v.getBoundingClientRect().height)))],
      fanRight: Math.round(fan.right), contentRight: Math.round(root.right - 21),
      fanOps: [...document.querySelectorAll('#rp-fan img')].map((i) => getComputedStyle(i).opacity),
      stack: (() => { const b = stack.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; })(),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  ok('B10 数据小卡 3 列 × 2 行、六项等高且数值单行',
    rp.cols === 3 && rp.itemHeights.length === 1 && rp.valueHeights.length === 1 && rp.itemHeights[0] <= 90,
    { cols: rp.cols, itemHeights: rp.itemHeights, valueHeights: rp.valueHeights });
  ok('B11 扇形 4 张同时淡入到位、右缘与内容右边界严格对齐',
    rp.fanOps.every((o) => o === '1') && Math.abs(rp.fanRight - rp.contentRight) <= 2,
    { fanRight: rp.fanRight, contentRight: rp.contentRight, fanOps: rp.fanOps });
  await p.evaluate(() => window.scrollTo(0, 2600));
  await p.waitForTimeout(500);
  const st = await p.evaluate(() => {
    const s = document.querySelector('.rp-stack').getBoundingClientRect();
    const t = document.getElementById('rp-sec-timeline').getBoundingClientRect();
    const hd = document.querySelector('.site-header').getBoundingClientRect();
    return { stackTop: Math.round(s.top), stackBottom: Math.round(s.bottom), headerBottom: Math.round(hd.bottom), timTop: Math.round(t.top), vh: innerHeight };
  });
  ok('B12 滚动到 2600px 时左列吸顶（让开页眉、整体留在视口内）',
    rp.pos === 'sticky' && st.stackTop >= st.headerBottom && st.stackBottom <= st.vh && st.timTop < 0, { ...st, pos: rp.pos });
  ok('B13 玩了什么零横向溢出', rp.overflowX === 0, { overflowX: rp.overflowX });
  await ctx.close();
}

console.log('== C 中间断点 / 390 冒烟 ==');
{
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1300);
  const r = await p.evaluate(() => {
    const rows = [...document.querySelectorAll('#lt-list > .rank-item')];
    return {
      cols: [...new Set(rows.map((e) => Math.round(e.getBoundingClientRect().x)))].length,
      rowH: Math.round(rows[0].getBoundingClientRect().height),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      barW: Math.round(rows[0].querySelector('.rank-bar').getBoundingClientRect().width)
    };
  });
  ok('C1 1200px 两列边界生效、零溢出、进度条仍有空间',
    r.cols === 2 && Math.abs(r.rowH - 52) <= 1 && r.overflowX === 0 && r.barW >= 70, r);
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1300);
  const r = await p.evaluate(() => ({
    cols: [...new Set([...document.querySelectorAll('#lt-list > .rank-item')].map((e) => Math.round(e.getBoundingClientRect().x)))].length,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    toolsVisible: !!document.getElementById('rank-tools') && getComputedStyle(document.getElementById('rank-tools')).display !== 'none'
  }));
  await p.click('#steve-replay');
  await p.waitForTimeout(900);
  const r2 = await p.evaluate(() => ({
    sticky: getComputedStyle(document.querySelector('.rp-stack')).position,
    hcols: getComputedStyle(document.querySelector('.health')).gridTemplateColumns.split(' ').filter(Boolean).length,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  ok('C2 390px 单列宽屏规则不生效、工具条可见、左列不吸顶、数据卡 2 列、零溢出',
    r.cols === 1 && r.overflowX === 0 && r.toolsVisible && r2.sticky !== 'sticky' && r2.hcols === 2 && r2.overflowX === 0, { ...r, ...r2 });
  await ctx.close();
}
ok('C3 零 JS 异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
