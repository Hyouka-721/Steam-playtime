import { V } from '../tools/versions.mjs';
/*
 * 第 314 轮验证（续）：时间轴间距 16px + 海报 ×1.2 + 首页页脚 6px/40px
 *   A 静态：replay.css 常规周间距 16px、桌面/≤1100 海报尺寸 ×1.2、主视图高度预算 40px；
 *           style.css 页脚 min-height 40px / padding-top 6px
 *   B 运行时 1440×900 与 390×844：海报实际尺寸、常规/跨月/里程碑周间距、
 *           页脚总高 40、左侧文字与氛围控件距顶 6、距上方视图 6、零溢出零异常
 * 用法：node tests/index/verify314.mjs（需本地服务 8895）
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
const scss = fs.readFileSync('docs/style.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rcssRaw = fs.readFileSync('docs/replay.css', 'utf8');
const rcss = rcssRaw.replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 时间轴常规相邻两周基础间距 13px（第 322 轮；跨月 18px 保留）',
  /\.rp-root \.tl-body \{ padding: 0 0 13px 2px; \}/.test(rcss) &&
  /\.rp-root \.tl-item:has\(\.tl-month:not\(\.tl-month-ph\)\) \{[^}]*padding-top: 18px;/.test(rcss));
ok('A2 海报尺寸放大到原来的 1.2 倍（桌面 132/100/74 → 158.4/120/88.8）',
  /\.rp-root \.tl-game\.lg \{ width: 158\.4px; height: 73\.2px; \}/.test(rcss) &&
  /\.rp-root \.tl-game\.md \{ width: 120px; height: 55\.2px; \}/.test(rcss) &&
  /\.rp-root \.tl-game\.sm \{ width: 88\.8px; height: 40\.8px; \}/.test(rcss));
ok('A3 ≤1100 海报同步 ×1.2（148/104/76 → 177.6/124.8/91.2）',
  /\.rp-root \.tl-game\.lg \{ width: 177\.6px; height: 82\.8px; \}/.test(rcss) &&
  /\.rp-root \.tl-game\.md \{ width: 124\.8px; height: 57\.6px; \}/.test(rcss) &&
  /\.rp-root \.tl-game\.sm \{ width: 91\.2px; height: 43\.2px; \}/.test(rcss));
ok('A4 页脚总高 40px、顶内边距 6px；主视图最小高度预算同步 40px',
  /\.site-footer \{[^}]*min-height: 40px; padding: 6px 28px 0;[^}]*align-items: flex-start;/.test(scss) &&
  /#view-replay\.active \{\s*--rp-left-w: 820px;\s*height: auto;\s*min-height: calc\(100vh - 172px - 40px\);/.test(rcss));
ok('A5 版本串已同步（style.css / replay.css / app.js）',
  new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(html) &&
  new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html) &&
  new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(html));

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1100);
  await p.click('#steve-replay');
  await p.waitForFunction(() => document.querySelector('.view.active')?.id === 'view-replay', { timeout: 15000 });
  await p.waitForTimeout(650);

  const r = await p.evaluate(() => {
    const rect = (el) => el.getBoundingClientRect();
    const sizes = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = rect(el);
      return { w: +b.width.toFixed(1), h: +b.height.toFixed(1) };
    };
    const items = [...document.querySelectorAll('#rp-sec-timeline .tl-item')];
    const gaps = { regular: [], month: [] };
    for (let i = 0; i < items.length - 1; i++) {
      const a = items[i], n = items[i + 1];
      const last = a.querySelector('.tl-body').lastElementChild.getBoundingClientRect();
      const first = n.querySelector('.tl-body').firstElementChild.getBoundingClientRect();
      const gap = +(first.top - last.bottom).toFixed(1);
      const kind = n.querySelector('.tl-month:not(.tl-month-ph)') ? 'month' : 'regular';
      gaps[kind].push(gap);
    }
    const f = rect(document.querySelector('.site-footer'));
    const v = rect(document.getElementById('view-replay'));
    const upd = rect(document.getElementById('footer-updated'));
    const amb = rect(document.querySelector('.site-footer .ambience-switch'));
    const tl = document.getElementById('rp-sec-timeline');
    return {
      lg: sizes('.tl-game.lg'), md: sizes('.tl-game.md'), sm: sizes('.tl-game.sm'),
      counts: { lg: document.querySelectorAll('.tl-game.lg').length, md: document.querySelectorAll('.tl-game.md').length, sm: document.querySelectorAll('.tl-game.sm').length },
      milestones: document.querySelectorAll('.tl-milestone').length,
      gaps,
      footer: {
        h: +f.height.toFixed(1), padTop: getComputedStyle(document.querySelector('.site-footer')).paddingTop,
        updTop: +(upd.top - f.top).toFixed(1), ambTop: +(amb.top - f.top).toFixed(1),
        updFromView: +(upd.top - v.bottom).toFixed(1),
        viewBottomToFooter: +(f.top - v.bottom).toFixed(1), top: +f.top.toFixed(1), bottom: +f.bottom.toFixed(1)
      },
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      timelineOverflowX: tl.scrollWidth - tl.clientWidth
    };
  });

  const [lgW, lgH, mdW, mdH, smW, smH] = w === 1440
    ? [158.4, 73.2, 120, 55.2, 88.8, 40.8]
    : [177.6, 82.8, 124.8, 57.6, 91.2, 43.2];
  const near = (a, b) => a !== null && Math.abs(a - b) <= 0.25;
  ok(`B1 ${w}px 海报尺寸为原 1.2 倍（lg ${lgW}×${lgH} / md ${mdW}×${mdH} / sm ${smW}×${smH}）`,
    near(r.lg?.w, lgW) && near(r.lg?.h, lgH) && near(r.md?.w, mdW) && near(r.md?.h, mdH) &&
    near(r.sm?.w, smW) && near(r.sm?.h, smH) &&
    r.counts.lg > 0 && r.counts.md > 0 && r.counts.sm > 0, { lg: r.lg, md: r.md, sm: r.sm, counts: r.counts });
  const allGap = (arr, v) => arr.length > 0 && arr.every((g) => Math.abs(g - v) <= 0.25);
  ok(`B2 ${w}px 常规相邻两周基础间距 13px、跨月 18px，里程碑标签已无（第 322 轮）`,
    allGap(r.gaps.regular, 13) && allGap(r.gaps.month, 18) && r.milestones === 0,
    { regular: [...new Set(r.gaps.regular)], month: [...new Set(r.gaps.month)], milestones: r.milestones });
  ok(`B3 ${w}px 页脚左侧文字距上方视图 6px、右侧氛围控件距顶 6px、左侧文字距顶 6px`,
    r.footer.padTop === '6px' && r.footer.updTop === 6 && r.footer.ambTop === 6 &&
    r.footer.updFromView === 6 && r.footer.viewBottomToFooter === 0, r.footer);
  ok(`B4 ${w}px 页脚总高 40px 且页面零横向溢出`,
    r.footer.h === 40 && r.overflowX === 0 && r.timelineOverflowX <= 1,
    { h: r.footer.h, overflowX: r.overflowX, tlOverflow: r.timelineOverflowX });
  if (w === 1440) {
    ok('B5 1440px 页脚贴住整页末尾（第 325 轮起自然滚动）',
      r.footer.top > 900 && r.footer.bottom === r.footer.top + 40, { top: r.footer.top, bottom: r.footer.bottom });
  }
  await ctx.close();
}
ok('C 全程零页面异常', errs.length === 0, errs.slice(0, 3));
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
