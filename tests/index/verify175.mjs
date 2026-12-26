import { V } from '../tools/versions.mjs';
/* verify175.mjs — 统计区「C 版」骨架（第 179 轮删走势 + 大数字排版后的最终形态）
   第 175 轮：用户从 A/B/C 实验里选了 C —— 累计时长升为主卡，四张小卡跟随。
   第 176 轮：用户要求「删除所有注释性文字」，卡片只留「标签 + 数字」。
   第 179 轮：用户要求删除主卡 30 天走势（折线图），并改成参考图的大数字排版
             （小时数字大 / 分钟数字小 / 无区隔逗号「1464h」）。

   仍然有效的骨架契约：
     ① 版本 style.css?v=195 / app.js?v=172，本轮只动这两支；
     ② 五张卡与标签顺序不变；spark 三层清零（HTML 无 SVG / CSS 无 .card-spark / JS 无 renderSpark）；
     ③ 桌面五列 / ≤1080 四列且主卡跨整行 / ≤720 两列；860 断点数量没增加；
     ④ 主卡大数字三层排版（.lv-h 大 / .lv-m 小 / .lv-u 单位）且不折行、字号跟列宽；
     ⑤ 卡区高度 ≤140px；1440×860 仍 8 整行 0 半行、1280×800 仍 7 整行 —— 卡区不许变高；
     ⑥ 首屏快照存主卡 HTML（cards[0] 含 .lv-h）且无 spark 字段，阻断 app.js 后五卡已恢复；
     ⑦ 390 无横向溢出、点卡仍切视图、全程 0 JS 异常。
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
const meta = JSON.parse(fs.readFileSync(ROOT + 'docs/data/meta.json', 'utf8'));
const s = meta.stats || {};

/* ---------- A 静态契约 ---------- */
ok(`A1 版本 style.css\?v=${V('style.css')} / app.js\?v=${V('app.js')}（本轮只动这两支资源）`,
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html),
  '理由：第176轮删副行只改 index.html / style.css / app.js，按红线2只 bump 真改过的文件');

const labels = [...html.matchAll(/<div class="card-label">([^<]+)<\/div>/g)].map((m) => m[1]);
ok('A2 五张卡与标签顺序未变（游戏时长 / 最近游玩 / 成就 / 游戏库 / 数据）',
  JSON.stringify(labels) === JSON.stringify(['游戏时长', '最近游玩', '成就', '游戏库', '数据']), labels);

ok('A3 主卡走势已删且三层清零：HTML 无 spark SVG / CSS 无 .card-spark / JS 无 renderSpark（第 179 轮用户要求删折线图）',
  !/spark-area|spark-line|card-spark/.test(html.replace(/<!--[^>]*-->/g, '')) &&
  !/\.card-spark/.test(css) &&
  !/renderSpark/.test(js),
  '理由：第179轮用户「删除游戏时长栏里的折线图」，连 SVG / 样式 / 渲染函数一起删，不留死码');

ok('A4 副行类名三层清零：HTML 无 card-sub/sub-*，CSS 无 .card-sub/.mini-*，JS 无 renderStatsSubs',
  !/card-sub|id="sub-/.test(html) &&
  !/\.card-sub|\.mini-ring|\.mini-bar|\.mini-dot|\.card-chip|\.card-note/.test(css) &&
  !/renderStatsSubs|sub-lifetime|mini-ring|mini-bar/.test(js),
  '理由：用户要求「删除所有注释性文字」，实现层面连类名与渲染函数一起删，不留死码');

ok('A5 桌面五列 / ≤1080 四列且主卡跨整行 / ≤720 两列',
  /grid-template-columns: 1\.5fr 1fr 1fr 0\.9fr 1fr/.test(css) &&
  /@media \(max-width: 1080px\) \{\s*\.cards \{ grid-template-columns: repeat\(4, 1fr\); \}\s*#card-lifetime \{ grid-column: 1 \/ -1; \}/.test(css) &&
  /@media \(max-width: 720px\) \{\s*\.cards \{ grid-template-columns: 1fr 1fr;/.test(css),
  '理由：2×2 只在首屏 8 款约束不生效的宽度段出现');

ok('A6 主卡大数字三层排版：.lv-h/.lv-m/.lv-u 存在、小时字号跟列宽（cqw）、无逗号在 JS 格式化层保证',
  /\.card-hero \.card-value \.lv-m/.test(css) && /\.card-hero \.card-value \.lv-u/.test(css) &&
  /\.card-hero \.card-value \{[^}]*font-size: clamp\(24px, 17cqw, 44px\)/.test(css) &&
  /\.card-hero-main \{[^}]*container-type: inline-size/.test(css),
  '理由：第179轮参考 v2c-hero 改「小时大 / 分钟小」，字号跟列宽防止五列窄卡溢出');

ok('A7 860 断点数量没有增加（仍是 3 个，与改动前的 HEAD 一致）',
  (css.match(/@media \(max-width: 860px\)/g) || []).length === 3,
  '理由：红线是「不许再加 860 断点」；基线本来就是 3 个，不看绝对数只看有没有新增');

ok('A8 小卡与主卡同字号同字重、颜色全部白色，数据卡时间在前（第 183/184 轮用户要求）',
  /\.card-value \.cv-big \{[^}]*font-size: clamp\(24px, 3\.1vw, 44px\)/.test(css) &&
  /\.card-value \.cv-big \{[^}]*color: var\(--text-strong\)/.test(css) &&
  /\.card-value \.cv-small \{[^}]*color: var\(--text-strong\)/.test(css) &&
  js.includes("cvMid(`${p(d.getUTCHours())} : ${p(d.getUTCMinutes())}`"),
  '理由：184 轮用户改为「字号同主卡 + 全部白色」；数据卡时间调到日期前面；186 轮 3vw→3.1vw 对齐主卡 44px；187 轮数据卡日期升 cv-mid（同主卡分钟 22px）；188 轮时间改「时 : 分」冒号两侧带空格');

/* ---------- B 运行时 ---------- */
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];

async function open(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${w}x${h}: ${e}`));
  await page.goto(LOCAL, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => {
    const el = document.getElementById('c-lifetime');
    return el && !el.classList.contains('sk-value');
  }, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(500);
  return { ctx, page };
}

{
  const { ctx, page } = await open(1440, 860);
  const m = await page.evaluate(() => {
    const t = (id) => document.getElementById(id)?.textContent?.trim() ?? '';
    const lv = document.querySelector('#c-lifetime');
    const cards = document.getElementById('cards');
    const list = document.getElementById('lt-list');
    const rows = [...list.querySelectorAll(':scope > .rank-item')];
    const vh = window.innerHeight;
    return {
      lifetime: t('c-lifetime'), recent: t('c-recent'), ach: t('c-ach'),
      games: t('c-games'), data: t('c-data'),
      heroHTML: lv?.innerHTML ?? '',
      lvSizes: ['.lv-h', '.lv-m', '.lv-u'].map((s) => {
        const el = lv?.querySelector(s);
        return el ? Math.round(parseFloat(getComputedStyle(el).fontSize)) : 0;
      }),
      /* 卡片里除标签与数字外不该有第三段文字：克隆后摘掉 label / value / svg，剩下应只有空白 */
      extraText: [...cards.querySelectorAll('.card')].map((c) => {
        const clone = c.cloneNode(true);
        clone.querySelector('.card-label')?.remove();
        clone.querySelector('.card-value')?.remove();
        clone.querySelector('svg')?.remove();
        return clone.textContent.replace(/\s+/g, '');
      }).join(''),
      cardsH: Math.round(cards.getBoundingClientRect().height),
      cardH: Math.round(cards.children[0].getBoundingClientRect().height),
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

  ok('B2 主卡小时数字 = 终身累计且无逗号（textContent 形如「1464h34min」）',
    m.lifetime.startsWith(`${Math.floor((s.lifetime_minutes || 0) / 60)}h`) && !m.lifetime.includes(','),
    m.lifetime);

  ok('B3 卡片里没有第三段文字（走势已删，只剩标签 + 数字）',
    m.extraText === '', m.extraText);

  ok('B4 主卡三层字号关系成立：小时 > 分钟 > 单位（大数字排版）',
    m.lvSizes[0] > m.lvSizes[1] && m.lvSizes[1] > m.lvSizes[2] &&
    m.heroHTML.includes('lv-h') && m.heroHTML.includes('lv-m') && m.heroHTML.includes('lv-u'),
    { sizes: m.lvSizes, html: m.heroHTML.slice(0, 90) });

  ok('B5 卡区高度 ≤140px，1440×860 仍首屏 8 整行、0 半行',
    m.cardsH <= 140 && m.full === 8 && m.half === 0,
    { cardsH: m.cardsH, cardH: m.cardH, rowH: m.rowH, full: m.full, half: m.half });

  const snap = await page.evaluate(() => {
    const raw = sessionStorage.getItem('index.paint.v1');
    if (!raw) return null;
    const v = JSON.parse(raw);
    return { schema: v.schema, cards: v.cards?.length, spark: v.spark, card0: v.cards?.[0] ?? '' };
  });
  ok('B6 首屏快照存主卡 HTML（含 .lv-h）且无 spark 字段（第 179 轮起主卡是结构化 HTML）',
    snap && snap.schema === 1 && snap.cards === 5 && snap.spark === undefined &&
    snap.card0.includes('lv-h') && snap.card0.includes('lv-u'),
    snap && { card0: snap.card0.slice(0, 60), hasSpark: snap.spark !== undefined });

  await ctx.close();
}

/* B7 —— 1280×800 仍 7 整行（卡区变矮也不能改判成别的档） */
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
  ok('B7 1280×800 仍 7 整行、0 半行', m.full === 7 && m.half === 0, m);
  await ctx.close();
}

/* B8 —— 阻断 app.js：五张卡（含主卡 HTML）应已由快照恢复 */
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto(LOCAL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.getElementById('c-lifetime').classList.contains('sk-value'), null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(600);
  const warmed = await page.evaluate(() => !!sessionStorage.getItem('index.paint.v1'));
  await page.route('**/app.js*', (r) => r.abort());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => ({
    heroHTML: document.getElementById('c-lifetime')?.innerHTML?.length ?? 0,
    vals: ['c-lifetime', 'c-recent', 'c-ach', 'c-games', 'c-data'].map((id) => document.getElementById(id)?.textContent?.trim() ?? ''),
    sk: document.querySelectorAll('#cards .sk-value').length,
  }));
  ok('B8 阻断 app.js 后 300ms：五张卡（含主卡大数字 HTML）都已由快照恢复（不是空白）',
    warmed && r.heroHTML > 10 && r.vals.every((v) => v.length > 1) && r.sk === 0, r);
  await ctx.close();
}

/* B9 —— 390：无横向溢出、点卡仍切视图 */
{
  const { ctx, page } = await open(390, 844);
  const m = await page.evaluate(() => ({
    docOvf: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    cards: document.querySelectorAll('#cards .card').length,
    valOvf: ['c-lifetime', 'c-recent', 'c-ach', 'c-games', 'c-data'].map((id) => {
      const el = document.getElementById(id);
      return el ? el.scrollWidth - el.clientWidth : -1;
    }),
  }));
  await page.click('#card-recent');
  await page.waitForTimeout(400);
  const view = await page.evaluate(() => document.getElementById('view-recent')?.classList.contains('active'));
  ok('B9 390 无横向溢出、五张卡都在、数字不溢、点卡仍切视图',
    m.docOvf === 0 && m.cards === 5 && m.valOvf.every((v) => v <= 1) && view === true, m);
  await ctx.close();
}

ok('B10 全程 0 JS 异常', errs.length === 0, errs.slice(0, 2));

await browser.close();
console.log(`\n${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
