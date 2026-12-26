import { V } from '../tools/versions.mjs';
/* 第 80 轮回归：A2 胶片颗粒+放映机光晕 / A3 时间轴 hover 统一 / A4 次要文字提亮 /
   P6 网页端删除 / P7 SW 缓存 watch.json
   ⚠️ A1「评分 → 海报描边三档」已被用户回退，本套件不再覆盖它。
   ⚠️ P2「标签 chip 筛选」已被第 81 轮整体撤销（用户指令），本套件的 A6 改为
      「确认它真的没了」，C 段只留默认排序 / 无 chip 行 / 零异常三条。
      标签数据本身（tags 字段）**保留**，E 段继续守着它。

   断言分组：
   A 静态指纹（9）：CSS 规则、HTML 结构、JS 函数、sw.js 策略顺序、chip 已移除
   C 运行时（3）：默认评分序、页面上找不到 chip 行、零 JS 异常
   D 删除（7）：只在编辑模式出现、两段确认、无 Token 零请求、有 Token 一次 PUT 且数据真的少了、
      390px 页脚不把提示压成一字一行
   E 实体数据（2）：tags 字段全部保留、词表符合约定
   ⚠️ 版本号：watch.css?v=100 / watch.js?v=73（第 81 轮 bump）
   ⚠️ 所有 mock 上下文都带 serviceWorkers:'block' —— 第 80 轮起 SW 也拦 watch.json
      （网络优先），屏蔽 SW 才能保证 page.route 造数绝对生效。 */
import { createRequire } from 'module';

/* 第 197 轮：添加记录按钮只在时间轴视图显示；点 fab 前先确保切到时间轴。 */
async function ensureTimeline(page) {
  /* 最多点 3 次头像：年报视图第一次只退到网格、网格再点一次才到时间轴。 */
  for (let i = 0; i < 3; i++) {
    const done = await page.evaluate(() => {
      const f = document.getElementById('w-fab');
      if (!f || !f.hidden) return true;
      const av = document.getElementById('w-avatar');
      if (av) av.click();
      return false;
    });
    if (done) break;
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(150);
}
import fs from 'fs';
const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');

const BASE = 'http://127.0.0.1:8895/';
const D = 'C:/Users/33329/WorkBuddy/2026-10-13-18-17-49/steam-playtime/docs/';
const rd = (f) => fs.readFileSync(D + f, 'utf8').replace(/\r\n/g, '\n');
const stripCmt = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  ${extra}`));
};

const html = rd('watch.html'), css = rd('watch.css'), js = rd('watch.js'), sw = rd('sw.js');
const cssNC = stripCmt(css), jsNC = stripCmt(js), swNC = stripCmt(sw);
const P = 'img/minion-0ef9a202.webp';

/* ================= A 静态指纹 ================= */
console.log('== A 静态指纹 ==');
ok(`A1 版本号 bump：watch.css\?v=${V('watch.css')} / watch.js\?v=${V('watch.js')}`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(html));

ok('A2 胶片颗粒：body::before 两层点阵 + pointer-events:none（不挡点击）',
  /body::before \{[\s\S]{0,420}pointer-events: none/.test(cssNC) &&
  /body::before \{[\s\S]{0,640}background-size: 3px 3px, 5px 5px/.test(cssNC));

ok('A3 顶部放映机光晕：--bg-glow 首层收窄成 560×152 的暖光束',
  /--bg-glow: radial-gradient\(560px 152px at 50% -34px/.test(cssNC));

ok('A4 时间轴 hover 与网格统一：位移 + 金线 + 缩略图放大',
  /\.tl-item:hover \{[^}]*transform: translateX\(3px\)/.test(cssNC) &&
  /\.tl-item:hover::after \{[^}]*opacity: \.85/.test(cssNC) &&
  /\.tl-item:hover \.tl-thumb img \{ transform: scale\(1\.04\); \}/.test(cssNC));

ok('A5 次要文字提亮：--text-dim 已是 #9696a6，旧值 #82828f 不再出现',
  /--text-dim: #9696a6;/.test(cssNC) && !/#82828f/.test(cssNC));

ok('A6 P2 已被第 81 轮撤销：chip 的容器 / CSS / JS 四件套全都不在了',
  !/<div class="w-tags" id="w-tags"/.test(html) &&
  !/id="w-tags"/.test(html) &&
  !/\.w-tags/.test(cssNC) && !/\.w-tag[\s{.:[]/.test(cssNC) &&
  !/function tagList\(it\)/.test(jsNC) && !/function allTags\(\)/.test(jsNC) &&
  !/function renderTags\(\)/.test(jsNC) && !/function setTag\(next\)/.test(jsNC) &&
  !/tagFilter/.test(jsNC) &&
  // 表单里的「标签」输入框是录入功能，不是筛选，必须还在
  /id="add-tags"/.test(html));

ok('A7 P6 删除：按钮在表单页脚、两段式确认、走 PUT 覆盖 JSON（不删图片）',
  /id="w-add-delete"/.test(html) &&
  /var DELETE_ARMED = '确认删除？';/.test(jsNC) &&
  /function submitDelete\(id\)/.test(jsNC) &&
  /data\(watch\): 删除《/.test(jsNC) &&
  /deleteBtn\.hidden = true/.test(jsNC) && /deleteBtn\.hidden = false/.test(jsNC));

/* 第 170 轮改判：第 169 轮给 DATA 分支加了 {cache:'reload'} 绕开 Pages 的
   max-age=600 HTTP 缓存。原断言只认裸 fetch(req)，会把正确实现判红。
   第 171 轮再改判：分支改为调用与导航/APP_DATA 共用的 netFirst helper，
   原判据要求分支内出现裸 fetch + catch + cache.match，会把去重后的实现判红。 */
ok('A8 P7 SW 缓存数据：独立缓存名 + 复用 netFirst 且绕开 HTTP 缓存（第 169/171 轮）',
  /var DATA_CACHE = 'watch-data-v1';/.test(swNC) &&
  /var DATA_RE = \/\\\/data\\\/watch\\\.json\$\/;/.test(swNC) &&
  (() => {
    const a = swNC.indexOf('if (DATA_RE.test(url.pathname))');
    const b = swNC.indexOf('if (!IMMUTABLE_RE.test(url.pathname))');
    const seg = swNC.slice(a, b);
    return a > 0 && b > a &&
      seg.includes("netFirst(req, DATA_CACHE, { cache: 'reload' })") &&
      !seg.includes('fetch(req');
  })(), "网络优先：netFirst(req, DATA_CACHE, {cache:'reload'})，断网回落由 helper 内的 catch → cache.match 负责");

ok('A9 P7 activate 保留两个缓存（否则每次发布都把数据缓存清掉）',
  // 第 84 轮：首页也进了同一个 SW，缓存从 2 个变 4 个（app-shell / app-data 新增）
  /\(k === CACHE \|\| k === DATA_CACHE \|\| k === SHELL \|\| k === APP_DATA\) \? null : caches\.delete\(k\)/.test(swNC));

/* ================= mock 数据 ================= */
const MOCK = {
  updated_at: '2026-10-31T10:00:00+08:00',
  items: [
    { id: '2026-10-10-a', title: '九点九', kind: 'movie', watched_at: '2026-10-10', rating: 9.9, order: 1, poster: P, tags: ['科幻', '剧情'], note: '甲' },
    { id: '2026-10-09-b', title: '八点五', kind: 'movie', watched_at: '2026-10-09', rating: 8.5, order: 2, poster: P, tags: ['科幻'], note: '乙' },
    { id: '2026-10-08-c', title: '七点五', kind: 'anime', watched_at: '2026-10-08', rating: 7.5, order: 3, poster: P, tags: ['动画', '喜剧'], note: '丙' },
    // 脏写法：一个字符串里塞三个标签（历史数据里真的存在）
    { id: '2026-10-07-d', title: '五点零', kind: 'movie', watched_at: '2026-10-07', rating: 5, order: 4, poster: P, tags: ['剧情，历史，战争'], note: '丁' },
    { id: '2026-10-06-e', title: '无标签', kind: 'series', watched_at: '2026-10-06', rating: 8, order: 5, poster: P, note: '戊' },
  ],
};

const browser = await chromium.launch({ args: ['--no-proxy-server'] });

async function newPage(opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',      // 见文件头：屏蔽 SW，保证 page.route 造数生效
  });
  const page = await ctx.newPage();
  const calls = [];
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  if (opts.token !== false) {
    await page.addInitScript(() => { try { localStorage.setItem('watch-gh-token', 'ghp_fake_for_test'); } catch (e) {} });
  }
  await page.route('**/data/watch.json*', (r) => r.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(opts.data || MOCK),
  }));
  await page.route('https://api.github.com/**', async (r) => {
    const req = r.request(), method = req.method();
    let body = null;
    try { body = req.postDataJSON(); } catch (e) {}
    calls.push({ method, url: req.url(), body });
    if (method === 'GET') {
      const b64 = Buffer.from(JSON.stringify(opts.data || MOCK), 'utf8').toString('base64');
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: b64, sha: 'sha-data' }) });
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: { sha: 'newsha' } }) });
  });
  await page.goto(BASE + 'watch.html', { waitUntil: 'load' });
  await page.waitForSelector('#w-grid .poster', { timeout: 10000 });
  await page.waitForTimeout(450);
  return { ctx, page, calls, errs };
}

async function gridNames(page) {
  return page.$$eval('#w-grid .poster .poster-name', (els) => els.map((e) => e.textContent.trim()));
}
async function toTimeline(page) {
  await ensureTimeline(page);
  await page.waitForFunction(() => document.querySelectorAll('#w-tl .tl-item').length > 0, null, { timeout: 20000 });
  await page.waitForTimeout(350);
}
async function toGrid(page) {
  await ensureTimeline(page);
  await page.waitForFunction(() => document.querySelectorAll('#w-grid .poster').length > 0, null, { timeout: 20000 });
  await page.waitForTimeout(350);
}
/* ================= C 运行时 ================= */
console.log('\n== C 运行时（P2 撤销后）==');
{
  const { ctx, page, errs } = await newPage();

  const before = await gridNames(page);
  ok('C1 默认仍是评分倒序（9.9 / 8.5 / 8.0 / 7.5 / 5.0）',
    JSON.stringify(before) === JSON.stringify(['九点九', '八点五', '无标签', '七点五', '五点零']),
    before.join(' > '));

  /* 第 81 轮：chip 行彻底消失 —— DOM 里没有 #w-tags，也没有遗留的空白占位 */
  const gap = await page.evaluate(() => {
    const r = (sel) => document.querySelector(sel).getBoundingClientRect();
    return {
      tags: document.querySelectorAll('#w-tags').length,
      chips: document.querySelectorAll('.w-tag, .w-tags').length,
      d: Math.round(r('#w-grid').top - r('#w-sort').bottom),
    };
  });
  ok('C2 页面上既没有 chip 行、也没有它留下的空档（排序条下沿 → 网格上沿 ≤ 60px）',
    gap.tags === 0 && gap.chips === 0 && gap.d >= 0 && gap.d <= 60,
    `tags=${gap.tags} chips=${gap.chips} 间距=${gap.d}px`);

  /* 撤掉 chip 不能顺手把排序按钮带坏 */
  await page.click('.w-sort-btn[data-sort="time"]');
  await page.waitForTimeout(350);
  const byTime = await gridNames(page);
  ok('C3 排序切换仍工作：点「观看时间」→ 按观影日期倒序（同日按上传时间正序）',
    JSON.stringify(byTime) === JSON.stringify(['九点九', '八点五', '七点五', '五点零', '无标签']),
    byTime.join(' > '));

  ok('C4 全程零 JS 异常', errs.length === 0, errs.slice(0, 2).join(' | '));
  await ctx.close();
}

/* ================= D 删除 ================= */
console.log('\n== 网页端删除（P6）==');
{
  const { ctx, page, calls } = await newPage();
  const putCount = () => calls.filter((c) => c.method === 'PUT').length;

  await ensureTimeline(page); await page.click('#w-fab');
  await page.waitForTimeout(350);
  const inAdd = await page.evaluate(() => {
    const b = document.getElementById('w-add-delete');
    return { hidden: b.hidden, label: b.textContent.trim() };
  });
  ok('D1 新增模式：删除按钮隐藏（不会误删到刚录的片子）',
    inAdd.hidden === true, JSON.stringify(inAdd));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  await toTimeline(page);
  await page.evaluate(() => { document.querySelector('#w-tl .tl-item').click(); });
  await page.waitForTimeout(450);
  const inEdit = await page.evaluate(() => {
    const b = document.getElementById('w-add-delete');
    return { hidden: b.hidden, label: b.textContent.trim() };
  });
  ok('D2 编辑模式：按钮出现，文案「删除这条」',
    inEdit.hidden === false && inEdit.label === '删除这条', JSON.stringify(inEdit));

  await page.click('#w-add-delete');
  await page.waitForTimeout(300);
  const armed = await page.evaluate(() => {
    const b = document.getElementById('w-add-delete');
    return {
      label: b.textContent.trim(),
      cls: b.className,
      msg: ((document.getElementById('w-add-msg') || {}).textContent || '').trim(),
    };
  });
  ok('D3 第一次点击只「举手」：变「确认删除？」+ 提示 + 零请求',
    armed.label === '确认删除？' && /is-armed/.test(armed.cls) &&
    /再点一次确认删除/.test(armed.msg) && putCount() === 0,
    `${armed.label}｜PUT ${putCount()} 次`);
  await page.keyboard.press('Escape').catch(() => {});
  await ctx.close();
}

{
  /* 无 Token：两下点完也必须 0 请求（安全边界） */
  const { ctx, page, calls } = await newPage({ token: false });
  await toTimeline(page);
  await page.evaluate(() => { document.querySelector('#w-tl .tl-item').click(); });
  await page.waitForTimeout(450);
  await page.click('#w-add-delete');
  await page.waitForTimeout(200);
  await page.click('#w-add-delete');
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => ({
    msg: ((document.getElementById('w-add-msg') || {}).textContent || '').trim(),
    open: document.getElementById('w-add').hasAttribute('open'),
    posters: document.querySelectorAll('#w-grid .poster').length,
  }));
  const total = calls.length;
  ok('D4 无 Token 时点两下：提示去填 Token + 一个请求都不发（api 调用 0 次）',
    /Token/.test(r.msg) && total === 0 && r.open === true, `msg=${JSON.stringify(r.msg.slice(0, 24))}｜api ${total} 次`);
  await ctx.close();
}

{
  /* 有 Token：两下点完 → 恰 1 次 PUT，写回的 JSON 少一条，网格同步 */
  const { ctx, page, calls } = await newPage();
  await toTimeline(page);
  const target = await page.evaluate(() => {
    const el = [...document.querySelectorAll('#w-tl .tl-item')]
      .find((x) => ((x.querySelector('.tl-name') || {}).textContent || '').trim() === '七点五');
    const t = ((el.querySelector('.tl-name') || {}).textContent || '').trim();
    el.click();
    return t;
  });
  await page.waitForTimeout(450);
  await page.click('#w-add-delete');
  await page.waitForTimeout(200);
  await page.click('#w-add-delete');
  await page.waitForTimeout(1200);

  const puts = calls.filter((c) => c.method === 'PUT');
  let saved = null;
  if (puts.length && puts[puts.length - 1].body && puts[puts.length - 1].body.content) {
    saved = JSON.parse(Buffer.from(puts[puts.length - 1].body.content, 'base64').toString('utf8'));
  }
  const after = await page.evaluate(() => ({
    open: document.getElementById('w-add').hasAttribute('open'),
    tl: document.querySelectorAll('#w-tl .tl-item').length,
    toast: ((document.getElementById('w-toast') || {}).textContent || '').trim(),
  }));
  ok(`D5 有 Token 删「${target}」：恰 1 次 PUT，写回 JSON 只剩 4 条且该条已消失`,
    puts.length === 1 && !!saved && saved.items.length === 4 &&
    !saved.items.some((x) => x.title === target) &&
    /删除/.test(String(puts[0].body.message || '')),
    `PUT ${puts.length} 次｜剩 ${saved ? saved.items.length : '?'} 条｜${puts.length ? puts[0].body.message : ''}`);

  /* 当前是时间轴视图：删除后只重绘时间轴，网格元素只是 hidden（旧 HTML 还在）——
     所以先数时间轴条目，再切回网格数卡片，两个视图都必须同步到 4 */
  const tlAfter = after.tl;
  await toGrid(page);
  const postersAfter = await page.evaluate(() => document.querySelectorAll('#w-grid .poster').length);
  ok('D6 删除后弹窗关闭、时间轴与网格都同步剩 4、toast 提示已删除',
    after.open === false && tlAfter === 4 && postersAfter === 4 && /已删除/.test(after.toast),
    `open=${after.open}｜tl=${tlAfter}｜posters=${postersAfter}｜${after.toast.slice(0, 20)}`);
  await ctx.close();
}

{
  /* 窄屏：页脚要装「提示 + 删除 + 取消 + 保存」四件，提示曾被 flex 压成一字一行（竖排），
     把弹窗顶得老高。这里锁死「提示横排 + 三枚按钮同一行 + 都在视口内」。 */
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
    serviceWorkers: 'block', isMobile: true, hasTouch: true,
  });
  const page = await ctx.newPage();
  await page.route('**/data/watch.json*', (r) => r.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(MOCK),
  }));
  await page.goto(BASE + 'watch.html', { waitUntil: 'load' });
  await page.waitForSelector('#w-grid .poster', { timeout: 10000 });
  await ensureTimeline(page);
  await page.waitForSelector('#w-tl .tl-item', { timeout: 10000 });
  await page.evaluate(() => document.querySelector('#w-tl .tl-item').click());
  await page.waitForTimeout(600);
  await page.click('#w-add-delete');
  await page.waitForTimeout(300);
  const m = await page.evaluate(() => {
    const msg = document.getElementById('w-add-msg');
    const del = document.getElementById('w-add-delete');
    const canc = document.getElementById('w-add-cancel');
    const acts = del.parentElement;   // 删除按钮就在 .w-add-actions 里
    const mr = msg.getBoundingClientRect(), dr = del.getBoundingClientRect();
    const cr = canc.getBoundingClientRect(), ar = acts.getBoundingClientRect();
    // 删除 vs 取消 必须同一行且不互相压住（父子关系的不算）
    const overlap = !(dr.right <= cr.left || cr.right <= dr.left || dr.bottom <= cr.top || cr.bottom <= dr.top);
    return {
      msgW: Math.round(mr.width), msgH: Math.round(mr.height),
      inView: dr.right <= innerWidth + 1 && ar.right <= innerWidth + 1 && dr.left >= -1,
      overlap,
    };
  });
  ok('D7 390px：删除提示横排（不再一字一行）、三枚按钮同一行且都在视口内',
    m.msgW > 200 && m.msgH < 70 && m.inView && !m.overlap,
    `提示 ${m.msgW}×${m.msgH}｜在视口=${m.inView}｜重叠=${m.overlap}`);
  await ctx.close();
}

/* ================= E 实体数据 ================= */
console.log('\n== 实体数据（tags 保留，只是不再有筛选 UI）==');
{
  const data = JSON.parse(rd('data/watch.json'));
  const N = data.items.length;
  /* 第 84 轮修正：原判据要求「全部条目非空 tags」，但用户在网页端新录的片子
     （2026-10-31 当天录的《给阿嬷的情书》《狂飙》《破冰行动》《阿甘正传》）根本没填标签，
     tags 字段都不存在 —— 那是合法输入，不是「数据被清空」。这条断言的本意是
     「第 81 轮删 chip UI 时不许顺手把已有 tags 删掉」，所以按时间分界：只要第 80 轮
     补过标签的旧条目一条都没丢，契约就成立。 */
  const CUTOFF = '2026-10-31';   // 第 80 轮批量补 tags 的时点；当天及之后新录的允许不填
  const oldOnes = data.items.filter((x) => String(x.added_at || '').slice(0, 10) < CUTOFF);
  const oldNoTag = oldOnes.filter((x) => !Array.isArray(x.tags) || !x.tags.length);
  const withTag = data.items.filter((x) => Array.isArray(x.tags) && x.tags.length).length;
  ok(`E1 第 80 轮补过 tags 的 ${oldOnes.length} 条至今仍全部非空（删筛选≠删数据；当天及之后新录的可不填标签，现有 ${withTag}/${N} 条带标签）`,
    oldOnes.length > 0 && oldNoTag.length === 0, oldNoTag.map((x) => x.title).slice(0, 5).join('、'));

  /* 13 个预设词 + 「灾难」（用户在网页端自己加的，2026-10-30 合并远端时保留，不要静默丢掉用户的输入） */
  /* 第 107 轮：用户新增《心灵奇旅》用了「音乐」→ 词表从 14 扩到 15（数据不动，口径跟上用户实际用法）。
     🔴 第 111 轮：merge 远端录片数据后，用户把《心灵奇旅》的标签从
     ["动画","音乐","奇幻"] 改成 ["动画","奇幻"]，实际词表回落到 14。
     「音乐」仍保留在 ALLOW（用户下次再用不算越界），但不再要求 15 词「全部出现」——
     那是数据快照，不是契约；契约只管「不越界」。 */
  const ALLOW = ['剧情', '爱情', '犯罪', '悬疑', '科幻', '奇幻', '动画', '历史', '战争', '温情', '喜剧', '冒险', '纪录', '灾难', '音乐'];
  const used = new Set();
  let bad = [];
  data.items.forEach((x) => (x.tags || []).forEach((t) => {
    used.add(t);
    if (ALLOW.indexOf(t) < 0) bad.push(x.title + ':' + t);
  }));
  const nanjing = data.items.find((x) => x.title === '南京照相馆');
  ok(`E2 词表无越界词（允许 ${ALLOW.length} 个含「音乐」；第111轮远端删了《心灵奇旅》的「音乐」故不要求全出现，现用 ${used.size} 个）；南京照相馆的合串已拆成 3 个`,
    bad.length === 0 && used.size > 0 && used.size <= ALLOW.length &&
    !!nanjing && Array.isArray(nanjing.tags) && nanjing.tags.length === 3,
    `实有 ${used.size} 个：${[...used].join('/')}${bad.length ? '｜越界 ' + bad.join(',') : ''}`);
}

await browser.close();
console.log(`\n第 80/81 轮：PASS ${pass} / FAIL ${fail}`);
process.exit(fail ? 1 : 0);
