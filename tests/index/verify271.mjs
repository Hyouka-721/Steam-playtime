import { V } from '../tools/versions.mjs';
/* 第 271 轮：删除移动端底部导航 + 第 3/4/5/6/7/8 项美观度与流畅度改进
 * 静态：无 .mtabs；font.css 内联；首屏图优先级；装饰脚本延后；封面淡入/抽屉骨架/占位/版本串
 * 运行时(1440/390)：
 *   · 无底部导航（390 用页眉史蒂夫头像切换视图，页脚无底栏遮挡）
 *   · CLS = 0（数字占位 + 柱图区占位，榜单不再被下推）
 *   · 主界面柱图区与数字等高（桌面），移动端 76px 在数字下方
 *   · 封面图加载后 .is-loaded（opacity 1）
 *   · 不再请求 font.css；装饰脚本在首屏之后加载但最终就绪（__fx/__rain/__ambience）
 *   · 悬停榜单行先预取成就；打开抽屉成就区先骨架后列表、行启用 content-visibility
 *   · 零横向溢出、零异常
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
const htmlNoCmt = html.replace(/<!--[\s\S]*?-->/g, '');
const cssNoCmt = css.replace(/\/\*[\s\S]*?\*\//g, '');
const jsNoCmt = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
ok('A1 移动端底部导航已删除（无元素 / 无样式 / 无脚本引用）',
  !/id="mtabs"|class="mtabs"/.test(htmlNoCmt) && !/\.mtabs\b/.test(cssNoCmt) && !/mtabs/.test(jsNoCmt));
ok('A2 font.css 已内联进首页（不再外链）',
  !/<link[^>]+href="font\.css/.test(html) && /@font-face/.test(html) && /Black Rose/.test(html) && fs.existsSync('docs/font.css'));
ok('A3 首屏图优先级', /fetchpriority="high"/.test(html) && /rel="preload" as="image" href="img\/steve-ceb15b8a\.webp"/.test(html));
ok('A4 装饰脚本改为首屏后动态加载',
  !/<script[^>]+src="(motion|fx|rain|ambience)\.js/.test(html) &&
  /requestIdleCallback/.test(html) && new RegExp(String.raw`'motion\.js\?v=${V('motion.js')}'`).test(html) && new RegExp(String.raw`'ambience\.js\?v=${V('ambience.js')}'`).test(html));
ok('A5 封面淡入 / 抽屉骨架 / 占位 / CLS 预留样式与脚本齐全',
  /\.rank-capsule\.is-loaded/.test(css) && /\.gd-ach-sk \{/.test(css) && /\.gd-ach-row \{ content-visibility: auto/.test(css) &&
  /\.lh-value\.sk-value \{ min-height: calc\(clamp\(88px, 12vw, 176px\) \* 1\.1\); \}/.test(css) &&
  /function initCoverFade/.test(js) && /gd-ach-sk/.test(js) && /achHoverT/.test(js) && /ensureAchDetail\(\)/.test(js));
ok('A6 版本串 style 230 / replay 26 / app 198',
  new RegExp(String.raw`style\.css\?v=${V('style.css')}`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}`).test(html) && new RegExp(String.raw`app\.js\?v=${V('app.js')}`).test(html));

console.log('== B 运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const w of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');
    (window.__sh=[]);
    new PerformanceObserver((l)=>{ for (const e of l.getEntries()) { if (!e.hadRecentInput && e.value>0) window.__sh.push({v:+e.value.toFixed(4), src:(e.sources||[]).map(s=>s.node?(s.node.id||s.node.className||s.node.nodeName):'?').join(',')}); } }).observe({type:'layout-shift', buffered:true});`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now() + w, { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(2200);

  const r = await p.evaluate(() => {
    const hero = document.getElementById('lh-hero').getBoundingClientRect();
    const val = document.getElementById('c-lifetime').getBoundingClientRect();
    const wk = document.getElementById('lh-weeks').getBoundingClientRect();
    const bodyPB = getComputedStyle(document.body).paddingBottom;
    const res = performance.getEntriesByType('resource').map(x => x.name);
    const covers = [...document.querySelectorAll('#lt-list img.rank-capsule')].filter(i => !i.classList.contains('is-icon')).slice(0, 6);
    return {
      cls: +(window.__sh.reduce((a, s) => a + s.v, 0)).toFixed(4), shifts: window.__sh,
      noMtabs: !document.getElementById('mtabs') && !document.querySelector('.mtabs'),
      bodyPB, overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      valH: Math.round(val.height), wkH: Math.round(wk.height), wkTop: Math.round(wk.top), valBottom: Math.round(val.bottom), heroH: Math.round(hero.height),
      fontCssReq: res.some(u => /font\.css/.test(u)), fontLoaded: document.fonts ? document.fonts.check('16px "Black Rose"') : null,
      fx: !!window.__fx, rain: !!window.__rain, amb: !!window.__ambience,
      coversLoaded: covers.length > 0 && covers.every(i => i.classList.contains('is-loaded') && getComputedStyle(i).opacity === '1'),
      coverTransition: covers.length ? getComputedStyle(covers[0]).transitionProperty : ''
    };
  });
  ok('B ' + w + 'px 无底部导航、CLS=0、零溢出',
    r.noMtabs && r.cls <= 0.02 && r.overflowX === 0 &&
    (w === 1440
      ? Math.abs(r.wkH - r.valH) <= 4
      : Math.abs(r.wkTop - r.valBottom) < 30 && r.wkH === 76), r);
  ok('B ' + w + 'px 封面淡入完成 / 字体内联 / 装饰就绪',
    r.coversLoaded && r.coverTransition.includes('opacity') && !r.fontCssReq && r.fx && r.rain && r.amb, r);

  // 悬停榜单行 → 预取成就；点开抽屉 → 成就直接渲染（不再长期「读取中」）
  await p.hover('#lt-list .rank-item[role="button"]');
  await p.waitForTimeout(450);
  const prefetched = await p.evaluate(() => performance.getEntriesByType('resource').some(x => /data\/achievements\/\d+\.json/.test(x.name)));
  await p.click('#lt-list .rank-item[role="button"]');
  await p.waitForTimeout(1200);
  const gd = await p.evaluate(() => {
    const rows = [...document.querySelectorAll('#gd-ach .gd-ach-row')];
    const sk = document.querySelector('#gd-ach .gd-ach-sk');
    return {
      open: document.getElementById('gd').classList.contains('is-open'),
      rows: rows.length, sk: !!sk, cv: rows[0] ? getComputedStyle(rows[0]).contentVisibility : '',
      readingText: /读取中/.test(document.getElementById('gd-ach').innerText)
    };
  });
  ok('B ' + w + 'px 悬停预取成就 + 抽屉骨架/完整列表/content-visibility',
    prefetched && gd.open && gd.rows > 0 && gd.sk === false && !gd.readingText && gd.cv === 'auto', { prefetched, ...gd });
  await p.keyboard.press('Escape');
  await p.waitForTimeout(300);

  // 390：史蒂夫头像切「玩了什么」再切回（与桌面一致）；滚到底部页脚完整可见（不再被底栏遮住）
  if (w === 390) {
    await p.click('#steve-replay');
    await p.waitForTimeout(800);
    const v1 = await p.evaluate(() => location.hash);
    await p.click('#steve-replay');
    await p.waitForTimeout(800);
    const v2 = await p.evaluate(() => location.hash);
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await p.waitForTimeout(500);
    const foot = await p.evaluate(() => {
      const f = document.querySelector('.site-footer').getBoundingClientRect();
      const c = document.getElementById('corner-tools').getBoundingClientRect();
      return { fBottom: Math.round(f.bottom), cTop: Math.round(c.top), cBottom: Math.round(c.bottom), vh: innerHeight };
    });
    ok('B 390px 用页眉头像切换视图、页脚完整可见',
      v1 === '#/replay' && v2 === '#/lifetime' && foot.cBottom <= foot.vh && foot.fBottom <= foot.vh + 2, { v1, v2, foot });
  }
  await ctx.close();
}
ok('B3 零异常', errs.length === 0, { errs: errs.slice(0, 3) });
await browser.close();
console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
