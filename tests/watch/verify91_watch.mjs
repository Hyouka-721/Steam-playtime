import { V } from '../tools/versions.mjs';
/* 第 91 轮 watch 侧回归：A3 上映日期 / A4 年报 / A5 数据补齐 / A8 兼容双轨分片 / A9 防重复
 *
 * 本套件守五条新契约，并正面验证「30 个既有套件零改动」的关键前提：
 *   A8 首屏虽然优先读分片，但主文件始终是权威对账源 —— 测试注入 MOCK、manifest 缺失、
 *   分片落后时都自动回退整份 watch.json，所以老套件的 page.route 造数链路完全不受影响。
 *
 * ⚠️ watch.json 顶层是 { updated_at, items: [] }，条数一律取 .items.length。
 * ⚠️ page.route 按完整路径匹配，别用会同时罩住 watch.json 与 watch/*.json 的宽泛 glob。
 */
import { createRequire } from 'module';

/* 第 197 轮：添加记录按钮只在时间轴视图显示；点 fab 前先确保切到时间轴。 */
async function ensureTimeline(page) {
  /* 第 204 轮修订 I：布局切换改由「视图」按钮负责（头像改管年报）。
     逻辑不变：最多点 3 次，fab 可见即视为已在时间轴。 */
  for (let i = 0; i < 3; i++) {
    const done = await page.evaluate(() => {
      const f = document.getElementById('w-fab');
      if (!f || !f.hidden) return true;
      const vb = document.getElementById('w-avatar');
      if (vb) vb.click();
      return false;
    });
    if (done) break;
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(150);
}
import fs from 'fs';
import path from 'path';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');

const BASE = 'http://127.0.0.1:8895/';
const ROOT = 'C:/Users/33329/WorkBuddy/2026-10-13-18-17-49/steam-playtime/';
const DOCS = ROOT + 'docs/';
const rd = (p) => fs.readFileSync(DOCS + p, 'utf8').replace(/\r\n/g, '\n');
const stripCmt = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

const html = rd('watch.html');
const js = stripCmt(rd('watch.js'));
const css = stripCmt(rd('watch.css'));
const sw = rd('sw.js');
const pkg = JSON.parse(fs.readFileSync(ROOT + 'package.json', 'utf8'));
const addScript = rd('../scripts/watch/watch-add.mjs');
const libScript = rd('../scripts/watch/shard-lib.mjs');
const data = JSON.parse(rd('data/watch.json'));
const N = data.items.length;
const manifest = JSON.parse(rd('data/watch/manifest.json'));
const yearCounts = {};
data.items.forEach((it) => {
  const y = String(it.watched_at || '').slice(0, 4);
  yearCounts[y] = (yearCounts[y] || 0) + 1;
});

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => {
  c ? (pass++, console.log(`PASS ${n}${extra ? '  — ' + extra : ''}`))
    : (fail++, console.log(`FAIL ${n}  — ${extra}`));
};

/* ---------------- A 静态契约 ---------------- */
console.log('== A 静态契约 ==');
ok(`A1 版本号 bump：watch.html 引用 watch.css\?v=${V('watch.css')} / watch.js\?v=${V('watch.js')}`,
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}`).test(html) && new RegExp(String.raw`watch\.js\?v=${V('watch.js')}`).test(html),
  (html.match(/watch\.(css|js)\?v=\d+/g) || []).join(' '));

/* 第 100 轮改判（用户删除「上映日期」功能，非调阈值）：A2 从「有该输入框」改成「入口已删」。
   ⚠️ 源码注释里写了「删除上映日期」这句话，先剥 HTML 注释再判界面标记。 */
const htmlNC = html.replace(/<!--[\s\S]*?-->/g, '');
/* 第 204 轮修订 I：「年度报告」按钮已删（开关在史蒂夫头像上），A2 改守「不存在」 */
ok('A2 上映日期入口已删（表单无 #add-release、无「上映日期」字样）；A4 有 #w-stats、无 #w-stats-btn；A9 有片名 datalist',
  !/id="add-release"/.test(htmlNC) && !/上映日期/.test(htmlNC) &&
  /id="w-stats"[^>]*hidden/.test(html) &&
  !/id="w-stats-btn"/.test(html) &&
  /id="w-title-list"/.test(html) && /id="add-title"[^>]*list="w-title-list"/.test(html));

/* 第 100 轮改判（功能删除）：上映日期录入整条线已删，改守「源码里已无读写残留」。
   releaseText() 对历史数据 release_date 的兜底读取与 CLI --release 仍保留（A4 / B4 继续守）。 */
ok('A3 上映日期录入已删干净：无 add-release / readReleaseField / releaseRead / release_date 写入；releaseText 兜底仍在',
  !/id="add-release"|'add-release'/.test(js) &&
  !/function readReleaseField|function rejectRelease|releaseRead|next\.release_date|item\.release_date/.test(js) &&
  /if \(it\.release_date\) return String\(it\.release_date\)/.test(js));

ok('A4 A3 命令行：--release 参数、格式校验、写字段、写盘后重建分片',
  /--release <日期>/.test(addScript) && /--release 需要完整日期/.test(addScript) &&
  /release_date: releaseDate/.test(addScript) && /rebuildShards\(data\)/.test(addScript));

/* 第 153 轮改判：用户要求删除年份筛选，年报固定展示全部年份 ——
   statsYear 状态与 st-year 下拉一并删除，不再断言其存在；其余第三态契约不变。 */
ok('A5 A4 年报是独立第三态：不改 layout 两态，paint() 里 statsOn 单独管三个容器（第 153 轮已删年份筛选）',
  /var statsOn = false/.test(js) && !/var statsYear/.test(js) &&
  /if \(statsOn\) \{ renderStats\(\); return; \}/.test(js) &&
  /gridEl\.hidden = !\(!statsOn && layout === 'grid'/.test(js) &&
  /tlEl\.hidden = !\(!statsOn && layout === 'timeline'/.test(js) &&
  /function renderStats\(\)/.test(js) && /function statYears\(\)/.test(js));

ok('A6 A4 年报全部由 ALL 派生，不新增数据字段、不发额外请求（第 153 轮 statsScope 恒等于 visible()）',
  /function statsScope\(\)/.test(js) && /return visible\(\)/.test(js) &&
  !/fetch\(/.test(js.slice(js.indexOf('function renderStats('), js.indexOf('function normTitle('))));

ok('A7 A8 共享库与前端 buildShards 契约一致（version / source / 降序 / 文件名 / 总数）',
  /version: SHARD_VERSION/.test(libScript) && /source: 'watch\.json'/.test(libScript) &&
  /Object\.keys\(by\)\.sort\(\)\.reverse\(\)/.test(libScript) &&
  /version: 1, source: 'watch\.json'/.test(js) &&
  /function maybeSyncShards\(/.test(js) && /shardsSyncEnabled\(\)/.test(js));

ok('A8 A8 首屏对账 + SW 只缓存主文件（分片落后 / 拿不到时回退整份，离线可用）',
  /function loadData\(\)/.test(js) && /function readMaster\(\)/.test(js) &&
  /mf\.updated_at !== master\.updated_at \|\| mf\.total !== master\.items\.length/.test(js) &&
  /console\.warn\('\[watch\] 回退整份主文件：'/.test(js) &&
  /var DATA_CACHE = 'watch-data-v1'/.test(sw) && /var DATA_RE = /.test(sw) &&
  !/SHARD_RE/.test(sw));

ok('A9 A8 命令入口与单测已接进 package.json',
  !!pkg.scripts.shard && !!pkg.scripts['shard:check'] &&
  /watch-shard\.test\.mjs/.test(pkg.scripts.test) &&
  fs.existsSync(ROOT + 'tests/unit/watch-shard.test.mjs'));

ok('A10 A9 防重复是「联想 + 提示 + 两段式确认」，不硬阻止；改片名自动复位',
  /function normTitle\(/.test(js) && /function findDuplicate\(/.test(js) &&
  /function dupBlock\(/.test(js) && /var dupArmed = false/.test(js) &&
  /if \(!dupArmed\) \{/.test(js) && /function syncTitleList\(/.test(js) &&
  /addEventListener\('input'/.test(js) && /重看是允许的/.test(js));

ok('A11 A9 命令行同名只警告不阻断，并提示用 --id 精确覆盖',
  /const dupNames = data\.items\.filter/.test(addScript) && /--id <上面的 id>/.test(addScript) &&
  !/dupNames\.length && die/.test(addScript));

/* ---------------- A5 数据质量 ---------------- */
console.log('== B 数据质量与分片内容 ==');
const noEn = data.items.filter((x) => !x.title_en);
const noTags = data.items.filter((x) => !Array.isArray(x.tags) || !x.tags.length);
ok('B1 A5 title_en / tags 已补齐到全覆盖',
  noEn.length === 0 && noTags.length === 0,
  `noEn=${noEn.length} noTags=${noTags.length}`);
ok('B2 A5 补的标签都在既有词表内（第 107 轮起 15 词，含用户新增的「音乐」）',
  (() => {
    const known = new Set(['剧情', '历史', '战争', '动画', '奇幻', '冒险', '温情',
      '喜剧', '爱情', '灾难', '科幻', '悬疑', '犯罪', '纪录', '音乐']);
    return data.items.every((x) => (x.tags || []).every((t) => known.has(t)));
  })());
const narrow = data.items.filter((x) => !x.poster_480);
ok('B3 A5 poster_480 的 6 处缺口全是主图 <480 的合法「只缩不放」，没有被硬补',
  narrow.length === 6 && narrow.every((x) => Number(x.poster_w) < 480),
  narrow.map((x) => x.poster_w).join(','));
ok('B4 A5 release_date 没有被凭空编造（A3 只补录入能力）',
  data.items.every((x) => !x.release_date), `有值的条数=${data.items.filter((x) => x.release_date).length}`);
ok('B5 A5/manifest：版本、总数、年份降序、每片条数与主文件逐项吻合',
  manifest.version === 1 && manifest.source === 'watch.json' &&
  manifest.updated_at === data.updated_at && manifest.total === N &&
  manifest.years.length === Object.keys(yearCounts).length &&
  manifest.years.every((y, i) =>
    (i === 0 || manifest.years[i - 1].year > y.year) &&
    y.count === yearCounts[y.year] && y.file === y.year + '.json' &&
    fs.existsSync(DOCS + 'data/watch/' + y.file) &&
    JSON.parse(rd('data/watch/' + y.file)).items.length === y.count),
  `${N} 条 / ${manifest.years.length} 片`);

/* ---------------- C 运行时 ---------------- */
console.log('== C 运行时（1440 桌面） ==');
const browser = await chromium.launch({ headless: true, args: ['--no-proxy-server'] });
const errs = [];
async function newPage(opts = {}) {
  const ctx = await browser.newContext({
    viewport: opts.viewport || { width: 1440, height: 900 },
    serviceWorkers: 'block'
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(String(e)));
  if (opts.token) {
    await page.addInitScript(() => {
      try { localStorage.setItem('watch-gh-token', 'ghp_fake_for_test'); } catch (e) {}
    });
  }
  for (const r of (opts.routes || [])) await page.route(r[0], r[1]);
  return { ctx, page };
}
const MOCK3 = {
  updated_at: '2001-01-01T00:00:00+08:00',
  items: [
    { id: '2026-11-01-m1', title: '模拟片一', kind: 'movie', watched_at: '2026-11-01', rating: 8, poster: '' },
    { id: '2026-11-02-m2', title: '模拟片二', kind: 'movie', watched_at: '2026-11-02', rating: 7, poster: '' },
    { id: '2026-11-03-m3', title: '模拟片三', kind: 'series', watched_at: '2026-11-03', rating: 9, poster: '' }
  ]
};

// C1 默认态：分片可用时页面仍正常出全库卡片
{
  const { ctx, page } = await newPage();
  await page.goto(BASE + 'watch.html', { waitUntil: 'load' });
  await page.waitForSelector('#w-grid .poster', { timeout: 12000 });
  const r = await page.evaluate(() => ({
    n: document.querySelectorAll('#w-grid .poster').length,
    updated: (document.getElementById('w-updated') || {}).textContent || '',
    gridHidden: document.getElementById('w-grid').hidden,
    statsHidden: document.getElementById('w-stats').hidden,
    total: (document.getElementById('w-total') || {}).textContent || '',
    opts: document.querySelectorAll('#w-title-list option').length
  }));
  ok('C1 分片可用时首屏仍是网格 + 全库卡片，页脚时间戳来自主文件',
    /* 第 107 轮：页脚时间戳不再钉死某一天（用户随时会加片）→ 与本地 watch.json 的 updated_at 比日期 */
    r.n === N && !r.gridHidden && r.statsHidden && r.updated.indexOf(String(data.updated_at || '').slice(0, 10)) >= 0 &&
    r.total === '共 ' + N + ' 部影视剧', `卡片 ${r.n} / ${r.total} / ${r.updated}`);
  /* 第 204 轮修订 I：重看（同片不同日期）合法后，datelist 会按归一化片名去重 ——
     《天行九歌》2019/2026 两条只出一个联想项，所以条数是「唯一片名数」而非总条数。 */
  const uniqTitles = new Set(data.items.map((x) => String(x.title || '').trim())).size;
  ok('C2 A9 片名联想 datalist 覆盖全部唯一片名（重看条目会归一去重）',
    r.opts === uniqTitles, `${r.opts} 个 option / 唯一片名 ${uniqTitles}`);

  /* 第 162 轮改判：首屏改为内联数据秒渲染（内联即主文件 watch.json 的投影），
     后台 loadData 仍走分片对账，但 updated_at 一致时不重绘 —— 原「篡改分片注入探针
     应被渲染」的前提不再成立（那验的是旧加载模型）。
     新的等价契约：构建期分片必须是主文件（=内联数据）的忠实投影，逐条比对 id+片名。 */
  await ctx.close();
}
{
  const all = JSON.parse(rd('data/watch.json')).items;
  const manifest = JSON.parse(rd('data/watch/manifest.json'));
  let mismatches = 0, checked = 0;
  for (const y of manifest.years || []) {
    const shard = JSON.parse(rd('data/watch/' + y.file));
    for (const it of shard.items || []) {
      checked++;
      const master = all.find((x) => x.id === it.id);
      if (!master || master.title !== it.title) mismatches++;
    }
  }
  ok('C3 A8 正向：分片是主文件（=内联数据）的忠实投影（逐条比对 id+片名）',
    checked === all.length && mismatches === 0,
    `分片 ${checked} 条 / 主文件 ${all.length} 条 / 不一致 ${mismatches}`);
}

// C4/C5 两条回退路径（正是「老套件零改动」的关键）
{
  const { ctx, page } = await newPage({
    routes: [['**/data/watch.json*', (r) => r.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify(MOCK3)
    })]]
  });
  await page.goto(BASE + 'watch.html', { waitUntil: 'load' });
  await page.waitForSelector('#w-grid .poster', { timeout: 12000 });
  const n = await page.evaluate(() => document.querySelectorAll('#w-grid .poster').length);
  ok('C4 A8 对账：page.route 注入 MOCK 时自动落回主文件（老套件造数链路不受影响）',
    n === 3, `卡片 ${n}`);
  await ctx.close();
}
{
  const { ctx, page } = await newPage({
    routes: [['**/data/watch/manifest.json*', (r) => r.fulfill({ status: 404, body: '' })]]
  });
  await page.goto(BASE + 'watch.html', { waitUntil: 'load' });
  await page.waitForSelector('#w-grid .poster', { timeout: 12000 });
  const n = await page.evaluate(() => document.querySelectorAll('#w-grid .poster').length);
  ok('C5 A8 回退：manifest 缺失时整份主文件顶上', n === N, `卡片 ${n}`);
  await ctx.close();
}

// C6 年报视图
{
  const { ctx, page } = await newPage();
  await page.goto(BASE + 'watch.html', { waitUntil: 'load' });
  await page.waitForSelector('#w-grid .poster', { timeout: 12000 });
  /* 第 93 轮：年报按钮只在时间轴出现，进年报前必须先点头像切视图 */
  await ensureTimeline(page);
  await page.waitForSelector('#w-tl .tl-item', { timeout: 12000 });
  await page.click('#w-avatar');
  const r = await page.evaluate(() => ({
    statsHidden: document.getElementById('w-stats').hidden,
    gridHidden: document.getElementById('w-grid').hidden,
    tlHidden: document.getElementById('w-tl').hidden,
    /* 第 92 轮契约演进：年报按钮搬进 #w-sort，容器要留着（否则「返回列表」跟着消失），
       收起来的是两个排序按钮。容器可见性单列一项守着。 */
    sortWrapVisible: (() => { const b = document.getElementById('w-sort'); return !!b && !b.hidden && getComputedStyle(b).display !== 'none'; })(),
    /* 第 204 轮修订 I：「视图」按钮常驻（也带 .w-sort-btn 类），统计排除它 */
    sortBtnsHidden: [...document.querySelectorAll('#w-sort .w-sort-btn')]
      .filter((b) => !b.classList.contains('w-avatar'))
      .every((b) => b.hidden && getComputedStyle(b).display === 'none'),
    /* 第 204 轮修订 I：按钮已删，改读头像（年报开关） */
    statsBtnVisible: false,
    pressed: document.getElementById('w-avatar').getAttribute('aria-pressed'),
    btnText: document.getElementById('w-avatar').getAttribute('aria-label'),
    cards: document.querySelectorAll('.st-card').length,
    v0: (document.querySelector('.st-card .st-v') || {}).textContent || '',
    /* 第 94 轮：柱/行分属不同面板，改成按 data-panel 取数 —— 以后再加面板不用动这条 */
    barsMonth: document.querySelectorAll('[data-panel="months"] .st-bar').length,
    barsYear: document.querySelectorAll('[data-panel="years"] .st-bar').length,
    rowsKind: document.querySelectorAll('[data-panel="kinds"] .st-row').length,
    rowsBucket: document.querySelectorAll('[data-panel="buckets"] .st-row').length,
    chips: document.querySelectorAll('.st-chip').length,
    top: document.querySelectorAll('.st-top-item').length,
    years: document.querySelectorAll('#st-year option').length,
    title: (document.querySelector('.st-title') || {}).textContent || ''
  }));
  ok('C6 第 306 轮年报展开：三个容器状态正确、头像 aria-pressed=true、label 指向下一视图「切换到网格视图」',
    !r.statsHidden && r.gridHidden && r.tlHidden && r.sortWrapVisible && r.sortBtnsHidden &&
    r.pressed === 'true' && r.btnText === '切换到网格视图', JSON.stringify(r).slice(0, 200));
  /* 第 94 轮契约演进：4 卡 → 6 卡（+评分中位数 +≥8 分占比）、新增「逐年趋势」面板，
     所以柱/行必须按面板分别计数，旧的「全库 12 柱 / 8 行」已不成立。
     第 102 轮改判：删「有评分 / 评分中位数」、加用户指定的三部「最佳」，6 卡 → 7 卡。
     第 103 轮改判：删三部「最佳」、加「观影密度 / 峰值月份」，7 卡 → 6 卡。 */
  /* 第 101 轮改判（用户「删除类型构成和高频标签两个选项卡」）：两个面板连同 stRows 横条
     与 .st-chip 一起删光，所以「类型 3 行 / chips>0」改成「两者均为 0」。其余口径原样守住。 */
  /* 第 153 轮改判：年份下拉已删，不再有「10 个年份选项」；标题固定「全部年份」。 */
  ok('C7 A4 内容齐备：6 卡 / 12 月柱 / 逐年柱=年份数 / 区间 5 行 / 年度影视 9 条 / 无年份下拉、无标题；类型与标签已删净',
    r.cards === 6 && r.barsMonth === 12 && r.barsYear === Object.keys(yearCounts).length &&
    r.rowsKind === 0 && r.rowsBucket === 5 && r.chips === 0 &&
    r.top === 9 && r.years === 0 && r.v0 === String(N),
    `cards=${r.cards} 月=${r.barsMonth} 年=${r.barsYear} 类型=${r.rowsKind} 区间=${r.rowsBucket} chips=${r.chips} 年份选项=${r.years} 总数=${r.v0}`);

  /* 第 153 轮：C8「年份下拉切换」断言整条删除（功能已不存在）。 */
  await page.click('#w-avatar');
  const back = await page.evaluate(() => ({
    statsHidden: document.getElementById('w-stats').hidden,
    gridHidden: document.getElementById('w-grid').hidden,
    tlHidden: document.getElementById('w-tl').hidden,
    n: document.querySelectorAll('#w-grid .poster').length,
    /* 第 204 轮修订 I：按钮已删，「返回列表」后的状态守在头像（aria-pressed 归 false） */
    pressed: document.getElementById('w-avatar').getAttribute('aria-pressed'),
    statsBtnShown: false
  }));
  /* 第 306 轮：年度总结 → 网格（循环第三态回到第一态）；头像 aria-pressed 归 false */
  ok('C9 A4 再点头像离开年度总结：按序回到网格、aria-pressed 归 false',
    back.statsHidden && !back.gridHidden && back.tlHidden && back.n === N &&
    back.pressed === 'false',
    `grid=${back.gridHidden} tl=${back.tlHidden} n=${back.n}`);

  /* 网格 → 时间轴（唯一入口按序循环） */
  await page.click('#w-avatar');
  await page.waitForFunction(() => !document.getElementById('w-tl').hidden, null, { timeout: 12000 });
  const back2 = await page.evaluate(() => ({
    n: document.querySelectorAll('#w-tl .tl-item').length,
    gridHidden: document.getElementById('w-grid').hidden,
    statsClosed: document.getElementById('w-stats').hidden
  }));
  ok('C9b 第 306 轮再点头像：网格 → 时间轴、年报面板收起、条目一张不少',
    back2.n > 0 && back2.gridHidden && back2.statsClosed, `n=${back2.n} 年报显示=${!back2.statsClosed}`);
  await ctx.close();
}

// C10 第 100 轮改判：只守「时间轴 releaseText 仍优先读历史 release_date」；
// 编辑弹窗的上映日期预填随功能一起删除（用户要求），改判成「弹窗里已无该字段」。
{
  const withRelease = {
    updated_at: '2001-01-01T00:00:00+08:00',
    items: [{
      id: '2026-11-01-rel', title: '上映日期探针', title_en: 'Release Probe',
      kind: 'movie', watched_at: '2026-11-01', year: 2019,
      release_date: '2019-07-20', rating: 8, poster: '', note: 'x'
    }]
  };
  const { ctx, page } = await newPage({
    routes: [['**/data/watch.json*', (r) => r.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify(withRelease)
    })]]
  });
  await page.goto(BASE + 'watch.html', { waitUntil: 'load' });
  await page.waitForSelector('#w-grid .poster', { timeout: 12000 });
  await ensureTimeline(page);                       // 切到时间轴
  await page.waitForSelector('#w-tl .tl-item', { timeout: 8000 });
  const yearText = await page.evaluate(() =>
    ((document.querySelector('#w-tl .tl-year') || {}).textContent || '').trim());
  await page.click('#w-tl .tl-item');
  const v = await page.evaluate(() => ({
    hasRelease: !!document.getElementById('add-release'),
    dialogHasText: (document.querySelector('.w-add-body') || { textContent: '' }).textContent.includes('上映日期')
  }));
  ok('C10 时间轴 releaseText 仍优先读历史 release_date；编辑弹窗已无上映日期字段（第 100 轮删除）',
    yearText === '2019-07-20' && !v.hasRelease && !v.dialogHasText,
    `tl-year=${yearText} 表单已删=${!v.hasRelease}`);
  await ctx.close();
}

// C11 A9 防重复两段式
{
  const calls = [];
  const { ctx, page } = await newPage({
    token: true,
    routes: [['https://api.github.com/**', (r) => {
      calls.push({ method: r.request().method(), url: r.request().url() });
      return r.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ content: 'e30=', sha: 'sha-x' }) });
    }]]
  });
  await page.goto(BASE + 'watch.html', { waitUntil: 'load' });
  await page.waitForSelector('#w-grid .poster', { timeout: 12000 });
  await ensureTimeline(page); await page.click('#w-fab');
  await page.fill('#add-title', '阿甘正传');
  await page.click('#w-add-submit');
  const r1 = await page.evaluate(() => ({
    msg: (document.getElementById('w-add-msg') || {}).textContent || '',
    btn: (document.getElementById('w-add-submit') || {}).textContent || '',
    open: document.getElementById('w-add').hasAttribute('open')
  }));
  ok('C11 A9 第一次提交被重名拦下：提示含已有记录 + 观影日期，按钮变「确认重复添加」，0 次 API 调用',
    /库里已有记录/.test(r1.msg) && /阿甘正传/.test(r1.msg) && /观影于/.test(r1.msg) &&
    r1.btn.trim() === '确认重复添加' && r1.open && calls.length === 0,
    `api=${calls.length} btn=${r1.btn.trim()}`);

  await page.fill('#add-title', '完全不重复的新片名');
  const r2 = await page.evaluate(() => ({
    msg: (document.getElementById('w-add-msg') || {}).textContent || '',
    btn: (document.getElementById('w-add-submit') || {}).textContent || ''
  }));
  ok('C12 A9 片名一改就复位确认态，提示清空',
    r2.msg === '' && r2.btn.trim() === '提交');

  await page.fill('#add-title', '狂飙');
  await page.click('#w-add-submit');
  const r3 = await page.evaluate(() => ({
    msg: (document.getElementById('w-add-msg') || {}).textContent || '',
    btn: (document.getElementById('w-add-submit') || {}).textContent || ''
  }));
  ok('C13 A9 换成另一部已有片名仍会再次拦下（不是只拦第一次）',
    /狂飙/.test(r3.msg) && r3.btn.trim() === '确认重复添加' && calls.length === 0);
  await ctx.close();
}

// C14 A8 生产同步链路（?syncshards=1 显式开启）
{
  const puts = [];
  const masterB64 = Buffer.from(rd('data/watch.json'), 'utf8').toString('base64');
  const { ctx, page } = await newPage({
    token: true,
    routes: [['https://api.github.com/**', (r) => {
      const req = r.request();
      if (req.method() === 'PUT') puts.push(req.url());
      return r.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ content: masterB64, sha: 'sha-x' }) });
    }]]
  });
  await page.goto(BASE + 'watch.html?syncshards=1', { waitUntil: 'load' });
  await page.waitForSelector('#w-grid .poster', { timeout: 12000 });
  await ensureTimeline(page); await page.click('#w-fab');
  await page.fill('#add-title', '第91轮分片同步探针');
  await page.fill('#add-watched', '2026-11-14');
  await page.fill('#add-rating', '8');
  await page.click('#w-add-submit');
  await page.waitForFunction(() => {
    const t = document.getElementById('w-toast');
    return t && !t.hidden && /已提交/.test(t.textContent || '');
  }, null, { timeout: 20000 }).catch(() => {});
  const has = (s) => puts.some((u) => u.includes(s));
  // 分片同步是后台 fire-and-forget（失败不该拖累主流程），toast 出现时 manifest
  // 可能还在飞 —— 最多再等 8 秒，别用「toast 一出现就断言」造成假红
  for (let i = 0; i < 40 && !has('/contents/docs/data/watch/manifest.json'); i++) {
    await page.waitForTimeout(200);
  }
  ok('C14 A8 录入后同步链路完整：主文件 + 目标年份分片 + manifest 都写了回仓库',
    has('/contents/docs/data/watch.json') &&
    has('/contents/docs/data/watch/2026.json') &&
    has('/contents/docs/data/watch/manifest.json'),
    `PUT ${puts.length} 次`);
  await ctx.close();
}

/* ---------------- D 窄屏 ---------------- */
console.log('== D 390 窄屏 ==');
{
  const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(BASE + 'watch.html', { waitUntil: 'load' });
  await page.waitForSelector('#w-grid .poster', { timeout: 12000 });
  const gridOverflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - window.innerWidth);
  /* 第 93 轮：390 网格下年报按钮不可见，先切时间轴 */
  await ensureTimeline(page);
  await page.waitForFunction(() => !document.getElementById('w-tl').hidden, null, { timeout: 12000 });
  await page.click('#w-avatar');
  const r = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    cols: getComputedStyle(document.querySelector('.st-cards')).gridTemplateColumns.split(' ').length,
    seg: (() => { const b = document.querySelector('.w-seg').getBoundingClientRect(); return { l: b.left, r: b.right }; })(),
    sort: (() => { const b = document.querySelector('.w-sort').getBoundingClientRect(); return { l: b.left, r: b.right }; })(),
    vw: window.innerWidth
  }));
  ok('D1 A4 窄屏年报无横向溢出，卡片收成 2 列，两组控件都不越界',
    gridOverflow <= 0 && r.overflow <= 0 && r.cols === 2 &&
    r.seg.l >= -1 && r.seg.r <= r.vw + 1 && r.sort.l >= -1 && r.sort.r <= r.vw + 1,
    `grid=${gridOverflow} stats=${r.overflow} cols=${r.cols}`);
  await ctx.close();
}

ok('D2 全程零 JS 异常', errs.length === 0, errs.slice(0, 3).join(' | '));
await browser.close();

console.log(`\n===== 第 91 轮 watch（A3/A4/A5/A8/A9）：${pass} PASS / ${fail} FAIL =====`);
if (fail) process.exit(1);
