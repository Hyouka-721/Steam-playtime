/* verify175.mjs — 第 175 轮：统计区「C 版」—— 累计主卡 + 四张带口径副行的小卡
   用户从 A/B/C 三个实验里选了 C（累计大卡 + 右侧小卡，成就用环、游戏库用条、
   最近游玩给环比、数据截止不再当第五个等权指标）。

   ⚠️ 一处有意的取舍：桌面（>1080）仍是**一行五张**，C 的 2×2 只在 ≤1080 出现。
   原因写在 style.css 的 .cards 注释里：2×2 会让卡区长高 ~70px，
   1440×860 的可用高只有 ~20px 余量，首屏当场从 8 整行退成 7 行（第 142/143 轮契约）。

   契约：
     ① 版本 style.css?v=170 / app.js?v=149，watch 资源未被带着 bump；
     ② 五张卡与标签顺序不变，四个副行容器 + 主卡走势条存在；
     ③ 桌面五列 / ≤1080 四列且主卡跨整行 / ≤720 两列；860 断点全文件仍只有 1 个；
     ④ 副行**必须常占位**（min-height，且不许 :empty 隐藏）—— 否则渲染完才长高，
        fitRankRows 用的是旧尺寸，整行数与 CLS 都会抖；
     ⑤ 副行数字与 meta / daily 现算一致（本周、近 14 天环比、成就解锁、已玩占比、数据截止）；
     ⑥ 走势条 30 个点、全部落在 viewBox 内；
     ⑦ 卡区高度不超 145px；1440×860 仍 8 整行、1280×800 仍 7 整行（不许为美观牺牲首屏）；
     ⑧ 首屏快照连副行与走势一起存 —— 阻断 app.js 刷新时副行不该是空的；
     ⑨ 390 无横向溢出、副行文字不溢；点卡仍能切视图；全程 0 JS 异常。
   用法：node tests/index/verify175.mjs */
import { createRequire } from 'module';
import fs from 'fs';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const { chromium } = require('playwright');

const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const LOCAL = 'http://127.0.0.1:8895/index.html';
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS ', n, x === undefined ? '' : '— ' + JSON.stringify(x))) : (fail++, console.log('FAIL ', n, '— ' + JSON.stringify(x))); };

const html = fs.readFileSync(ROOT + 'docs/index.html', 'utf8');
const css = fs.readFileSync(ROOT + 'docs/style.css', 'utf8');
const js = fs.readFileSync(ROOT + 'docs/app.js', 'utf8');

/* ---------- 期望值：从数据现算，不抄快照 ---------- */
const hm = (m) => {
  const n = Math.round(Number(m) || 0);
  if (n <= 0) return '0 min';
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60), r = n % 60;
  return r === 0 ? `${h} h` : `${h} h ${r} min`;
};
const meta = JSON.parse(fs.readFileSync(ROOT + 'docs/data/meta.json', 'utf8'));
const s = meta.stats || {};
const dayMap = new Map();
const dailyDir = ROOT + 'docs/data/daily';
for (const f of fs.readdirSync(dailyDir)) {
  if (!/\.json$/.test(f)) continue;
  const j = JSON.parse(fs.readFileSync(dailyDir + '/' + f, 'utf8'));
  for (const [d, v] of Object.entries(j.days || {})) dayMap.set(d, v.total_minutes || 0);
}
const shift = (d, n) => {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const sumDays = (start, end, len) => {
  let m = 0;
  for (let i = 0; i < len; i++) m += dayMap.get(shift(start, i)) || 0;
  return m;
};
const end = meta.last_snapshot_date;
const last14 = sumDays(shift(end, -13), end, 14);
const prev14 = sumDays(shift(end, -27), end, 14);
const delta = Math.round(last14 - prev14);
const playedPct = s.owned_games ? Math.round((s.lifetime_played_games / s.owned_games) * 100) : 0;

/* ---------- A 静态契约 ---------- */
ok('A1 版本 style.css?v=170 / app.js?v=149（本轮只动这两支资源）',
  /style\.css\?v=170/.test(html) && /app\.js\?v=149/.test(html),
  '理由：第175轮只改 index.html / style.css / app.js，按红线2只 bump 真改过的文件');

const labels = [...html.matchAll(/<div class="card-label">([^<]+)<\/div>/g)].map((m) => m[1]);
ok('A2 五张卡与标签顺序未变（游戏时长 / 最近游玩 / 成就 / 游戏库 / 数据）',
  JSON.stringify(labels) === JSON.stringify(['游戏时长', '最近游玩', '成就', '游戏库', '数据']), labels);

const subIds = ['sub-lifetime', 'sub-recent', 'sub-ach', 'sub-games', 'sub-data'];
ok('A3 四个副行容器 + 主卡两个副行元素齐备（含走势条两条 path）',
  subIds.every((id) => html.includes(`id="${id}"`)) &&
  html.includes('class="card-hero-main"') && (html.match(/id="spark-(area|line)"/g) || []).length === 2,
  subIds);

ok('A4 桌面五列 / ≤1080 四列且主卡跨整行 / ≤720 两列',
  /grid-template-columns: 1\.5fr 1fr 1fr 0\.9fr 1fr/.test(css) &&
  /@media \(max-width: 1080px\) \{\s*\.cards \{ grid-template-columns: repeat\(4, 1fr\); \}\s*#card-lifetime \{ grid-column: 1 \/ -1; \}/.test(css) &&
  /@media \(max-width: 720px\) \{\s*\.cards \{ grid-template-columns: 1fr 1fr;/.test(css),
  '理由：2×2 只在首屏 8 款约束不生效的宽度段出现');

ok('A5 副行常占位：min-height 在、且没有 :empty 隐藏规则',
  /\.card-sub \{[^}]*min-height: 14px/.test(css) && !/\.card-sub:empty/.test(css),
  '理由：副行是数据到位后才写的；先塌陷再撑开会让 fitRankRows 用旧高度，8 整行与 CLS 一起回归');

ok('A6 主卡数字不折行，且字号跟列宽（容器单位 cqw）',
  /\.card-value \{[^}]*white-space: nowrap/.test(css) &&
  /\.card-hero-main \{[^}]*container-type: inline-size/.test(css) &&
  /\.card-hero \.card-value \{[^}]*font-size: clamp\(19px, 14cqw, 34px\)/.test(css),
  '理由：五列时主卡只有 ~270px，写死 27px 会溢出 ~48px（实测）');

ok('A7 860 断点数量没有增加（本轮仍是 3 个，与改动前的 HEAD 一致）',
  (css.match(/@media \(max-width: 860px\)/g) || []).length === 3,
  '理由：红线是「不许再加 860 断点」；基线本来就是 3 个，不看绝对数只看有没有新增');

/* ---------- B 运行时 ---------- */
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];

async function open(w, h, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  if (opts.blockApp) await page.route('**/app.js*', (r) => r.abort());
  page.on('pageerror', (e) => errs.push(`${w}x${h}: ${e}`));
  await page.goto(LOCAL, { waitUntil: opts.blockApp ? 'domcontentloaded' : 'networkidle', timeout: 60000 });
  if (!opts.blockApp) {
    await page.waitForFunction(() => {
      const el = document.getElementById('c-lifetime');
      return el && !el.classList.contains('sk-value');
    }, null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(500);
  }
  return { ctx, page };
}

/* B1/B2/B3 —— 1440×860：副行数值 + 卡区高度 + 首屏 8 整行 */
{
  const { ctx, page } = await open(1440, 860);
  const m = await page.evaluate(() => {
    const t = (id) => document.getElementById(id)?.textContent?.trim() ?? '';
    const ring = document.querySelector('.mini-ring');
    const bar = document.querySelector('.mini-bar > i');
    const line = document.getElementById('spark-line')?.getAttribute('d') ?? '';
    const area = document.getElementById('spark-area')?.getAttribute('d') ?? '';
    const cards = document.getElementById('cards').getBoundingClientRect();
    const list = document.getElementById('lt-list');
    const rows = [...list.querySelectorAll(':scope > .rank-item')];
    const vh = window.innerHeight;
    return {
      lifetime: t('c-lifetime'), recent: t('c-recent'), ach: t('c-ach'),
      games: t('c-games'), data: t('c-data'),
      subLt: t('sub-lifetime'), subRecent: t('sub-recent'), subAch: t('sub-ach'),
      subGames: t('sub-games'), subData: t('sub-data'),
      ringStyle: ring?.getAttribute('style') ?? '', barStyle: bar?.getAttribute('style') ?? '',
      line, area,
      cardsH: Math.round(cards.height),
      rowH: rows[0] ? +rows[0].getBoundingClientRect().height.toFixed(1) : 0,
      full: rows.filter((r) => r.getBoundingClientRect().bottom <= vh + 0.5).length,
      half: rows.filter((r) => {
        const b = r.getBoundingClientRect();
        return b.top < vh - 0.5 && b.bottom > vh + 0.5;
      }).length,
    };
  });

  ok('B1 五张卡都有真实数值（不是占位）',
    ['lifetime', 'recent', 'ach', 'games', 'data'].every((k) => m[k] && m[k] !== '—'),
    [m.lifetime, m.recent, m.ach, m.games, m.data]);

  ok('B2 主卡数字 = 终身累计（floor(h) h 开头），副行给本周',
    m.lifetime.startsWith(`${Math.floor((s.lifetime_minutes || 0) / 60)} h`) &&
    m.subLt === `本周 ${hm(s.week_minutes)}`, { val: m.lifetime, sub: m.subLt });

  ok(`B3 近 14 天环比现算一致（${hm(last14)} vs 前两周 ${hm(prev14)}）`,
    m.recent === hm(last14) &&
    (delta === 0 || m.subRecent.includes(hm(Math.abs(delta)))) &&
    m.subRecent.includes('较上两周'),
    { card: m.recent, sub: m.subRecent });

  ok('B4 成就副行 = 已解锁 / 总数，环的 --p = 百分比',
    m.subAch.includes(`${meta.ach_stats.unlocked} / ${meta.ach_stats.total}`) &&
    m.ringStyle.includes(`--p:${meta.ach_stats.pct}`),
    { sub: m.subAch, ring: m.ringStyle });

  ok(`B5 游戏库副行 = 已玩 ${playedPct}%，进度条宽度取同一个数`,
    m.subGames.includes(`已玩 ${playedPct}%`) && m.barStyle.includes(`width:${playedPct}%`),
    { sub: m.subGames, bar: m.barStyle });

  ok('B6 数据副行 = 数据截止日（月-日），主值仍是更新时间',
    m.subData.includes(`数据截至 ${meta.last_snapshot_date.slice(5)}`) && /^\d{2}-\d{2} \d{2}:\d{2}$/.test(m.data),
    { sub: m.subData, val: m.data });

  ok('B7 走势条 30 个点、全部落在 96×40 的 viewBox 内、区域闭合到底边',
    (m.line.match(/[ML]/g) || []).length === 30 &&
    m.line.startsWith('M') && m.area === `${m.line}L96,40L0,40Z` &&
    m.line.match(/-?\d+(\.\d+)?,-?\d+(\.\d+)?/g).every((p) => {
      const [x, y] = p.split(',').map(Number);
      return x >= 0 && x <= 96 && y >= 0 && y <= 40;
    }),
    m.line.slice(0, 60));

  ok('B8 卡区高度 ≤145px，1440×860 仍首屏 8 整行、0 半行',
    m.cardsH <= 145 && m.full === 8 && m.half === 0,
    { cardsH: m.cardsH, rowH: m.rowH, full: m.full, half: m.half });

  /* 快照：副行与走势也要一起存（第 148 轮只存了五段文字） */
  const snap = await page.evaluate(() => {
    const raw = sessionStorage.getItem('index.paint.v1');
    if (!raw) return null;
    const v = JSON.parse(raw);
    return { schema: v.schema, cards: v.cards?.length, subs: v.subs, spark: v.spark };
  });
  ok('B9 首屏快照含副行(5) 与走势两条 path',
    snap && snap.schema === 1 && snap.cards === 5 &&
    Array.isArray(snap.subs) && snap.subs.length === 5 && snap.subs.every((x) => x && x.length > 4) &&
    Array.isArray(snap.spark) && snap.spark[0].length > 20 && snap.spark[1].length > 20,
    snap && { subs: snap.subs.map((x) => x.slice(0, 14)), sparkLen: snap.spark?.map((x) => x.length) });

  await ctx.close();
}

/* B10 —— 1280×800 仍 7 整行（与第 143 轮同档；不许因为卡区变高再少一款） */
{
  const { ctx, page } = await open(1280, 800);
  const m = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#lt-list > .rank-item')];
    const vh = window.innerHeight;
    return {
      full: rows.filter((r) => r.getBoundingClientRect().bottom <= vh + 0.5).length,
      half: rows.filter((r) => {
        const b = r.getBoundingClientRect();
        return b.top < vh - 0.5 && b.bottom > vh + 0.5;
      }).length,
    };
  });
  ok('B10 1280×800 仍 7 整行、0 半行（卡区没有把 8 款预算吃光）',
    m.full === 7 && m.half === 0, m);
  await ctx.close();
}

/* B11 —— 阻断 app.js：副行应已由快照恢复，不是空的 */
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  let warmed = false;
  await page.goto(LOCAL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.getElementById('c-lifetime').classList.contains('sk-value'), null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(600);
  warmed = await page.evaluate(() => !!sessionStorage.getItem('index.paint.v1'));
  await page.route('**/app.js*', (r) => r.abort());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => ({
    subs: ['sub-lifetime', 'sub-recent', 'sub-ach', 'sub-games', 'sub-data']
      .map((id) => document.getElementById(id)?.textContent?.trim() ?? ''),
    spark: document.getElementById('spark-line')?.getAttribute('d')?.length ?? 0,
    sk: document.querySelectorAll('#cards .sk-value').length,
  }));
  ok('B11 阻断 app.js 后 300ms：五段副行与走势已由快照恢复（不是空白）',
    warmed && r.subs.every((x) => x.length > 2) && r.spark > 20 && r.sk === 0, r);
  await ctx.close();
}

/* B12 —— 390：无横向溢出、副行文字不溢、点卡仍切视图 */
{
  const { ctx, page } = await open(390, 844);
  const m = await page.evaluate(() => ({
    docOvf: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    cards: document.querySelectorAll('#cards .card').length,
    subOvf: ['sub-lifetime', 'sub-recent', 'sub-ach', 'sub-games', 'sub-data'].map((id) => {
      const el = document.getElementById(id);
      return el ? el.scrollWidth - el.clientWidth : -1;
    }),
  }));
  await page.click('#card-recent');
  await page.waitForTimeout(400);
  const view = await page.evaluate(() => document.getElementById('view-recent')?.classList.contains('active'));
  ok('B12 390 无横向溢出、五张卡都在、副行文字不溢、点卡仍切视图',
    m.docOvf === 0 && m.cards === 5 && m.subOvf.every((v) => v <= 1) && view === true, m);
  await ctx.close();
}

ok('B13 全程 0 JS 异常', errs.length === 0, errs.slice(0, 2));

await browser.close();
console.log(`\n${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
