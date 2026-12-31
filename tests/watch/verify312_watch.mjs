import fs from 'node:fs';
import { createRequire } from 'node:module';
import { V } from '../tools/versions.mjs';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)); }
  else { fail++; console.log('FAIL', n, '— ' + JSON.stringify(x)); }
};

const html = fs.readFileSync('docs/watch.html', 'utf8');
const js = fs.readFileSync('docs/watch.js', 'utf8');
const css = fs.readFileSync('docs/watch.css', 'utf8');
const motionJs = fs.readFileSync('docs/motion.js', 'utf8');
const indexHtml = fs.readFileSync('docs/index.html', 'utf8');

console.log('== A 静态 ==');
ok(`A1 版本串 watch.js\?v=${V('watch.js')} / watch.css\?v=${V('watch.css')} / motion.js\?v=${V('motion.js')}`,
  new RegExp(String.raw`src="watch\.js\?v=${V('watch.js')}"`).test(html) &&
  new RegExp(String.raw`href="watch\.css\?v=${V('watch.css')}"`).test(html) &&
  new RegExp(String.raw`src="motion\.js\?v=${V('motion.js')}"`).test(html) &&
  new RegExp(String.raw`'motion\.js\?v=${V('motion.js')}'`).test(indexHtml));
const jsCode = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, '');
ok('A2 峰值月份与摘要已移除（去注释判据）',
  !/峰值月份|topMonthK|topMonthN|st-summary/.test(jsCode) && !/st-summary/.test(cssCode));
ok('A3 桌面统计行 flex 等距底边对齐、≤860 退回两列栅格',
  /\.w-stats \.st-cards \{[^}]*display: flex;[^}]*align-items: flex-end;[^}]*justify-content: space-between;/.test(css) &&
  /#w-stats \.st-cards \{ display: grid; grid-template-columns: repeat\(2,/.test(css));
ok('A4 motion.js 已将 .tl-item 排除出入场选择器',
  /var SEL = '\.st-panel';/.test(motionJs) && !/var SEL = [^;]*\.tl-item/.test(motionJs));
ok('A5 四块统计图面板的标题文字已删除',
  ['months', 'buckets', 'country', 'years'].every((k) => !new RegExp(`data-panel="${k}"><h3>`).test(js)));
ok('A6 年度影视与年度歌单已去除背景填充与盒壳',
  /\.w-stats \.st-panel\.st-top,\s*\.w-stats \.st-songs \{[^}]*background: none;[^}]*border: 0;/.test(css) &&
  /\.st-songs \{[^}]*margin-top: 14px;[^}]*background: none/.test(css));
ok('A8 年度影视与年度歌单按年融合（方案 A 紧凑版）：无独立 data-panel=top、海报按年并入、5×2 两行',
  !/data-panel="top"/.test(js) && /var pickByYear = \{\}/.test(js) &&
  /#w-stats \.st-year-row \{[^}]*grid-template-columns: 150px minmax\(0, 1fr\)/.test(css) &&
  /#w-stats \.st-top-item \.st-top-img \{[^}]*width: 150px; height: 225px/.test(css) &&
  /#w-stats \.st-song-list \{[^}]*repeat\(5, minmax\(0, 1fr\)\)/.test(css));
ok('A9 歌名金色（首行在封面下方、次行在封面上方）、年度下方灰线已删、末年也占半行',
  /\.st-song-title \{[^}]*color: var\(--accent\);/.test(css) &&
  /\.st-song-meta \{[^}]*position: absolute;[^}]*align-items: center;/.test(css) &&
  /#w-stats \.st-song:nth-child\(-n\+5\) \.st-song-meta \{ top: calc\(100% \+ 3px\); \}/.test(css) &&
  /#w-stats \.st-song:nth-child\(n\+6\) \.st-song-meta \{ bottom: calc\(100% \+ 3px\); \}/.test(css) &&
  /#w-stats \.st-song-year \{[^}]*border-top: 0;/.test(css) &&
  /#w-stats \.st-song-pair \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/.test(css) &&
  !/#w-stats \.st-song-pair\.is-single \{ grid-template-columns: minmax/.test(css));
ok('A10 中缝装饰方案 B2 端点收束：双细线 + 两端柔金小点 + 中央断线托放大 ♪（≥1081）',
  /@media \(min-width: 1081px\)[\s\S]*?\.st-song-list::before \{[^}]*radial-gradient\(circle, var\(--accent\) 1\.8px[\s\S]*?mask-image: linear-gradient\(90deg/.test(css) &&
  /\.st-song-list::after \{[^}]*content: '♪';[^}]*font-size: 18px;[^}]*color: var\(--accent\)/.test(css) &&
  /@media \(min-width: 1601px\)[\s\S]*?font-size: 20px/.test(css));
ok('A7 方案 C：5 个 KPI 可见标签已删、口径入 title；年度影视与年度歌单标题已删',
  !/<span class="st-k">/.test(js) && /var tip = esc\(c\.k \+ '：'/.test(js) &&
  !/<h3>年度影视<\/h3>/.test(js) && !/<h3>年度歌单<\/h3>/.test(js));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const [w, h, tag] of [[1440, 900, '1440'], [390, 844, '390']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(tag + ':' + String(e)));
  await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'load', timeout: 45000 });
  await p.waitForSelector('#w-grid .poster', { timeout: 45000 });
  if (tag === '1440') {
    await p.evaluate(() => {
      window.__opSamples = [];
      window.__opTimer = setInterval(() => {
        const el = document.querySelector('#w-tl .tl-item');
        if (el) window.__opSamples.push({ op: +getComputedStyle(el).opacity, rv: el.classList.contains('rv') });
      }, 25);
    });
  }
  await p.click('#w-avatar');
  await p.waitForSelector('#w-tl .tl-item', { timeout: 45000 });
  await p.click('#w-avatar');
  await p.waitForSelector('#w-stats .st-card', { timeout: 25000 });
  await p.waitForTimeout(tag === '1440' ? 1300 : 300);
  const d = await p.evaluate(() => {
    const cards = [...document.querySelectorAll('#w-stats .st-card')];
    return {
      rows: cards.map((c) => {
        const r = c.getBoundingClientRect();
        const vr = c.querySelector('.st-v').getBoundingClientRect();
        return {
          k: c.getAttribute('aria-label') || '',
          tip: c.getAttribute('title') || '',
          top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1),
          numBottom: +vr.bottom.toFixed(1), left: +r.left.toFixed(1), right: +r.right.toFixed(1)
        };
      }),
      kpiLabels: document.querySelectorAll('#w-stats .st-k').length,
      layout: getComputedStyle(document.querySelector('#w-stats .st-cards')).display,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      hasPeak: document.body.innerText.includes('峰值月份'),
      panelHeads: document.querySelectorAll('#w-stats .st-panels .st-panel h3').length,
      panelTitles: ['月度分布', '评分区间', '国别构成', '逐年趋势']
        .filter((s) => document.querySelector('#w-stats .st-panels').textContent.includes(s)),
      sectionHeads: document.querySelectorAll('#w-stats .st-songs h3, #w-stats [data-panel="top"]').length,
      sectionTitles: ['年度影视', '年度歌单'].filter((s) => document.body.innerText.includes(s)),
      pairLayout: [...document.querySelectorAll('#w-stats .st-song-pair')]
        .map((p) => p.querySelectorAll('.st-song-year').length),
      annual: [...document.querySelectorAll('#w-stats .st-song-year')].map((y) => {
        const img = y.querySelector('.st-top-img');
        const list = y.querySelector('.st-song-list');
        const pr = img.getBoundingClientRect(), lr = list.getBoundingClientRect();
        const cvs = [...y.querySelectorAll('.st-song-cover')];
        return {
          year: y.dataset.year, songs: y.querySelectorAll('.st-song').length,
          inSingle: y.parentElement.classList.contains('is-single'),
          unitW: +y.getBoundingClientRect().width.toFixed(1),
          borderTop: getComputedStyle(y).borderTopWidth,
          leftOfSongs: pr.left < lr.left, aboveSongs: pr.bottom <= lr.top + 1,
          pickW: +pr.width.toFixed(1), pickH: +pr.height.toFixed(1),
          listH: +lr.height.toFixed(1), hasImg: !!img,
          firstGap: +(cvs[0].getBoundingClientRect().left - pr.right).toFixed(1),
          coverGaps: cvs.slice(1, 5).map((c, i) =>
            +(c.getBoundingClientRect().left - cvs[i].getBoundingClientRect().right).toFixed(1))
        };
      }),
      songArtists: document.querySelectorAll('#w-stats .st-song-artist').length,
      songMetaOpacity: +getComputedStyle(document.querySelector('#w-stats .st-song-meta')).opacity,
      songTitleColor: getComputedStyle(document.querySelector('#w-stats .st-song-title')).color,
      songTitleSides: [...document.querySelector('#w-stats .st-song-year').querySelectorAll('.st-song')]
        .map((li) => {
          const c = li.querySelector('.st-song-cover').getBoundingClientRect();
          const m = li.querySelector('.st-song-meta').getBoundingClientRect();
          const centered = Math.abs((m.left + m.width / 2) - (c.left + c.width / 2)) <= 1;
          if (!centered) return 'off-center';
          if (m.top >= c.bottom - 1 && m.top - c.bottom <= 6) return 'below';
          if (m.bottom <= c.top + 1 && c.top - m.bottom <= 6) return 'above';
          if (Math.abs((m.top + m.height / 2) - (c.top + c.height / 2)) <= 1) return 'over';
          return 'other';
        }),
      coverAlign: (() => {
        const y = document.querySelector('#w-stats .st-song-year');
        const p = y.querySelector('.st-top-img').getBoundingClientRect();
        const cvs = [...y.querySelectorAll('.st-song-cover')].map((c) => c.getBoundingClientRect());
        return {
          row1TopDiff: +(cvs[0].top - p.top).toFixed(1),
          row2BottomDiff: +(cvs[9].bottom - p.bottom).toFixed(1),
          titleGap: +(cvs[5].top - 3 - 15 - (cvs[0].bottom + 3 + 15)).toFixed(1)
        };
      })(),
      grayBorders: [...document.querySelectorAll('#w-stats .st-song-year')]
        .filter((y) => getComputedStyle(y).borderTopWidth !== '0px').length,
      bars: document.querySelectorAll('#w-stats .st-panels .st-bar').length,
      pieRows: document.querySelectorAll('#w-stats .st-panels .st-row--pie').length,
      boxes: ['.st-songs'].map((s) => {
        const el = document.querySelector('#w-stats ' + s);
        const st = getComputedStyle(el);
        return {
          s, bg: st.backgroundColor, bgImg: st.backgroundImage,
          border: st.borderTopWidth, shadow: st.boxShadow, pad: st.paddingTop
        };
      }),
      decor: (() => {
        const el = document.querySelector('#w-stats .st-song-year .st-song-list');
        const b = getComputedStyle(el, '::before'), a = getComputedStyle(el, '::after');
        return { lineBg: b.backgroundImage, lineH: b.height, note: a.content,
          noteSize: a.fontSize, noteColor: a.color, pe: b.pointerEvents };
      })()
    };
  });
  ok(`${tag} B1 5 张卡、方案 C 无可见标签且口径入 title、无峰值月份、零横向溢出`,
    d.rows.length === 5 && d.kpiLabels === 0 &&
    d.rows.every((r) => r.tip.includes('：') && r.tip.includes('（')) &&
    !d.hasPeak && d.overflow === 0, d);
  ok(`${tag} B8 两年同行且奇数末年也占半行：9 年×10 首齐全、无灰线、等高、电影→歌单 32px / 歌单之间 10px`,
    d.annual.length === 9 && d.pairLayout.length === 5 &&
    d.pairLayout.every((n, i) => n === (i < 4 ? 2 : 1)) &&
    d.grayBorders === 0 &&
    d.annual.every((a) =>
      a.songs === 10 && a.hasImg && a.borderTop === '0px' &&
      (tag === '1440'
        ? a.leftOfSongs && Math.abs(a.pickH - a.listH) <= 1 &&
          Math.abs(a.pickH / a.pickW - 1.5) <= 0.02 &&
          Math.abs(a.firstGap - 32) <= 1 && a.coverGaps.every((g) => Math.abs(g - 10) <= 1) &&
          Math.abs(a.unitW - d.annual[0].unitW) <= 1
        : a.aboveSongs && Math.abs(a.pickW - 120) <= 1 && Math.abs(a.pickH - 180) <= 1)),
    { pairs: d.pairLayout, grayBorders: d.grayBorders, sample: d.annual[0], single: d.annual[8] });
  ok(`${tag} B7 年度影视与年度歌单零背景填充、零盒壳`,
    d.boxes.every((b) => b.bg === 'rgba(0, 0, 0, 0)' && b.bgImg === 'none' &&
      b.border === '0px' && b.shadow === 'none' && b.pad === '0px'), d.boxes);
  ok(`${tag} B6 四面板与年度影视/歌单标题全删、柱状图与图例仍完整`,
    d.panelHeads === 0 && d.panelTitles.length === 0 &&
    d.sectionHeads === 0 && d.sectionTitles.length === 0 &&
    d.bars > 0 && d.pieRows > 0,
    { heads: d.panelHeads, titles: d.panelTitles, sectionHeads: d.sectionHeads,
      sectionTitles: d.sectionTitles, bars: d.bars, pieRows: d.pieRows });
  ok(`${tag} B9 歌单已删歌手、歌名金色且默认隐藏；${tag === '1440' ? '首行在封面下方、次行在封面上方，两行封面与电影海报顶/底齐平' : '窄屏仍居中覆于封面'}`,
    d.songArtists === 0 && d.songTitleSides.length === 10 &&
    d.songTitleSides.every((s, i) => s === (tag === '1440' ? (i < 5 ? 'below' : 'above') : 'over')) &&
    (tag !== '1440' || (Math.abs(d.coverAlign.row1TopDiff) <= 1 &&
      Math.abs(d.coverAlign.row2BottomDiff) <= 1 && d.coverAlign.titleGap > 6)) &&
    d.songTitleColor === 'rgb(232, 176, 75)' && d.songMetaOpacity === 0,
    { artists: d.songArtists, sides: d.songTitleSides.join('/'), align: d.coverAlign,
      color: d.songTitleColor, opacity: d.songMetaOpacity });
  ok(`${tag} B10 中缝装饰${tag === '1440' ? '双细线 + 两端柔金小点 + 18px ♪、不拦截指针' : '窄屏不显示'}`,
    tag === '1440'
      ? d.decor.lineBg.includes('radial-gradient') && d.decor.lineBg.includes('linear-gradient') &&
        d.decor.lineH === '24px' && d.decor.note === '"♪"' && d.decor.noteSize === '18px' &&
        d.decor.noteColor === 'rgb(232, 176, 75)' && d.decor.pe === 'none'
      : d.decor.note === 'none' && d.decor.lineBg === 'none',
    d.decor);
  if (tag === '1440') {
    const nums = d.rows.map((r) => r.numBottom);
    ok('1440 B2 主指标与 4 细指标同排且数字下端严格平齐',
      d.layout === 'flex' && nums.every((n) => Math.abs(n - nums[0]) <= 0.6) &&
      d.rows.every((r) => Math.abs(r.bottom - d.rows[0].bottom) <= 0.6) &&
      d.rows.slice(1).every((r) => r.left > d.rows[0].left), nums);
    const gaps = d.rows.slice(1).map((r, i) => +(r.left - d.rows[i].right).toFixed(1));
    ok('1440 B2b 5 项之间间距完全等分（space-between）',
      gaps.every((g) => g > 100 && Math.abs(g - gaps[0]) <= 1), gaps);
    const flash = await p.evaluate(() => { clearInterval(window.__opTimer); return window.__opSamples; });
    ok('1440 B2c 首次进时间轴无 opacity 闪烁、条目不挂 .rv',
      flash.length > 10 && flash.every((x) => x.op === 1 && !x.rv),
      { samples: flash.length, dips: flash.filter((x) => x.op < 0.99 || x.rv).length });
    await p.hover('#w-stats .st-song');
    await p.waitForTimeout(300);
    const hoverOp = await p.evaluate(() => +getComputedStyle(document.querySelector('#w-stats .st-song-meta')).opacity);
    await p.mouse.move(0, 0);
    await p.waitForTimeout(300);
    const leaveOp = await p.evaluate(() => +getComputedStyle(document.querySelector('#w-stats .st-song-meta')).opacity);
    ok('1440 B9b 歌名悬停显现、移开后复隐', hoverOp === 1 && leaveOp === 0, { hoverOp, leaveOp });
  } else {
    ok('390 B3 主指标独占首行、4 细指标两列不挤压',
      d.layout === 'grid' && d.rows[0].bottom < d.rows[1].top &&
      Math.abs(d.rows[1].top - d.rows[2].top) <= 0.6 &&
      Math.abs(d.rows[3].top - d.rows[4].top) <= 0.6,
      d.rows.map((r) => [r.k, r.top, r.left]));
  }
  await ctx.close();
}
ok('B4 全程零页面错误', errs.length === 0, errs);
console.log(`\n== ${pass}/${pass + fail} ==`);
process.exit(fail ? 1 : 0);
