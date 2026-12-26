import { V } from '../tools/versions.mjs';
/*
 * 第 311 轮验证：私人站减法
 *   ① 首页删榜单脚注；数据工具仅 hover / 聚焦页脚时显示
 *   ② 观影页删页脚「更新于 / 总数 / 回到 Game Time」
 *   ③ 年报「评分区间 / 国别构成」只留图例（无饼图）
 *   ④ 删除添加弹窗里的 localStorage 隐私说明段
 *   ⑤ 汇总视图去掉 STEAM REPLAY，只留手写体「玩了什么」
 *   ⑥ 折叠条改为轻量「其余 42 ▾ / 收起 ▴」小字居中无底色
 *   ⑦ 氛围控件缩成小圆点，点击按 关→流星→雨滴 循环，悬停只显示当前名称
 * 用法：node tests/index/verify311.mjs（需本地服务 8895）
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright');
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c) { pass++; console.log('PASS', n, x === undefined ? '' : '— ' + JSON.stringify(x)); }
  else { fail++; console.log('FAIL', n, '— ' + JSON.stringify(x)); }
};

const idx = fs.readFileSync('docs/index.html', 'utf8');
const wat = fs.readFileSync('docs/watch.html', 'utf8');
const app = fs.readFileSync('docs/app.js', 'utf8');
const wjs = fs.readFileSync('docs/watch.js', 'utf8');
const amb = fs.readFileSync('docs/ambience.js', 'utf8');
const scss = fs.readFileSync('docs/style.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const wcss = fs.readFileSync('docs/watch.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rcss = fs.readFileSync('docs/rain.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rpcss = fs.readFileSync('docs/replay.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

console.log('== A 静态 ==');
ok('A1 榜单脚注已删；折叠条为轻量小字左对齐、无边框无底色（第 312 轮改左对齐）',
  !/list-foot/.test(idx) && !/list-foot/.test(app) && /class="idle-label">其余 \$\{foldCount\} ▾</.test(app) &&
  /\.idle-toggle \{[^}]*justify-content: flex-start/.test(scss) &&
  /\.idle-toggle \{[^}]*margin: 8px 0 4px/.test(scss) &&
  /\.idle-toggle \{[^}]*background: transparent/.test(scss) &&
  /\.idle-toggle \{[^}]*border: 0/.test(scss) &&
  !/\.idle-caret/.test(scss));
ok('A2 数据工具仅 hover / focus-within 显示；触摸设备兜底可见',
  /\.site-footer #corner-tools,[\s\S]*opacity: 0; pointer-events: none/.test(scss) &&
  /\.site-footer:hover #corner-tools,[\s\S]*\.site-footer:focus-within #corner-tools \{[^}]*opacity: 1; pointer-events: auto/.test(scss) &&
  /@media \(hover: none\)/.test(scss));
ok('A3 观影页页脚只剩氛围圆点（更新于/总数/返回链接已删）',
  !/id="w-updated"/.test(wat) && !/id="w-total"/.test(wat) && !/回到 Game Time/.test(wat) &&
  !/updatedEl\.|countEl\.|function syncCount/.test(wjs) &&
  /<footer class="w-foot">[\s\S]*?class="ambience-switch"[\s\S]*?<\/footer>/.test(wat));
ok('A4 汇总视图只留手写体「玩了什么」，STEAM REPLAY 与 .rp-kicker 已删',
  !/STEAM REPLAY|rp-kicker/.test(idx) && !/rp-kicker/.test(rpcss) &&
  /<h2 class="rp-title">玩了什么<\/h2>/.test(idx) && /\.rp-title \{/.test(rpcss));
ok('A5 年报两栏只留图例：stPie / 饼图 SVG 已删，stLegend 输出图例行',
  !/function stPie|stPie\(|st-pie-chart|st-pie-slice/.test(wjs) &&
  /function stLegend\(pairs\)/.test(wjs) &&
  /stLegend\(buckets\)/.test(wjs) && /stLegend\(countries\)/.test(wjs) &&
  !/\.st-pie[-\s]|\.st-pie \{/.test(wcss) && /\.st-rows--pie \{/.test(wcss));
ok('A6 添加弹窗隐私说明段已删',
  !/w-token-tip/.test(wat) && !/默认只在本次页面会话使用/.test(wat) && !/页面源码里不含任何密钥/.test(wat));
ok('A7 氛围控件为单颗圆点按钮：两页同构、无三态按钮组',
  [idx, wat].every((h) =>
    /class="ambience-switch"[\s\S]*?class="ambience-dot" id="ambience-seg"[\s\S]*?class="ambience-name"/.test(h) &&
    !/class="ambience-label"|data-amb=/.test(h)) &&
  /var ORDER = \['off', 'meteor', 'rain'\]/.test(amb) &&
  /function cycle\(\)/.test(amb) && /seg\.addEventListener\('click'/.test(amb) &&
  /\.ambience-switch:hover \.ambience-name[\s\S]*?opacity: 1/.test(rcss));
ok('A8 版本串（受管资源）已同步',
  new RegExp(String.raw`app\.js\?v=${V('app.js')}"`).test(idx) &&
  new RegExp(String.raw`style\.css\?v=${V('style.css')}"`).test(idx) &&
  new RegExp(String.raw`ambience\.js\?v=${V('ambience.js')}`).test(idx) &&
  new RegExp(String.raw`watch\.js\?v=${V('watch.js')}"`).test(wat) &&
  new RegExp(String.raw`watch\.css\?v=${V('watch.css')}"`).test(wat));

console.log('== B 首页运行时 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForSelector('#lt-list .rank-item', { state: 'visible', timeout: 30000 });
  await p.waitForTimeout(1100);

  const b1 = await p.evaluate(() => {
    const tog = document.getElementById('tail-toggle');
    const cs = getComputedStyle(tog);
    const r = tog.getBoundingClientRect();
    const listR = document.getElementById('lt-list').getBoundingClientRect();
    return {
      noFoot: !document.querySelector('.list-foot'),
      label: tog.textContent.trim(),
      bg: cs.backgroundColor, border: cs.borderTopWidth,
      leftAligned: Math.abs(r.left - listR.left) <= 2 && r.left < innerWidth / 2 - 100,
      h: r.height,
      toolsOpacity: getComputedStyle(document.getElementById('corner-tools')).opacity,
      toolsPE: getComputedStyle(document.getElementById('corner-tools')).pointerEvents,
      updated: document.getElementById('footer-updated').textContent,
      dot: document.querySelector('.ambience-switch .ambience-name').textContent,
      dotMode: document.querySelector('.ambience-switch').dataset.mode
    };
  });
  ok('B1 首页无榜单脚注；折叠条小字左对齐无底色「其余 42 ▾」',
    b1.noFoot && b1.label === '其余 42 ▾' && b1.bg === 'rgba(0, 0, 0, 0)' &&
    b1.border === '0px' && b1.leftAligned && b1.h <= 32, b1);
  ok('B2 页脚工具默认隐藏（opacity 0 / 不可点），更新时间与圆点常驻',
    b1.toolsOpacity === '0' && b1.toolsPE === 'none' &&
    /数据更新于/.test(b1.updated) && b1.dot === '关' && b1.dotMode === 'off', b1);

  // 悬停页脚 → 工具淡入可点；移开隐藏
  await p.hover('#footer-updated');
  await p.waitForTimeout(220);
  const hover = await p.evaluate(() => {
    const t = document.getElementById('corner-tools');
    return { op: getComputedStyle(t).opacity, pe: getComputedStyle(t).pointerEvents,
             sep: getComputedStyle(document.querySelector('.tools-sep')).opacity };
  });
  ok('B3 悬停页脚时数据工具显示且可点击，分隔点同步出现',
    hover.op === '1' && hover.pe === 'auto' && parseFloat(hover.sep) > 0.4, hover);
  await p.mouse.move(720, 400);
  await p.waitForTimeout(260);
  const left = await p.evaluate(() => getComputedStyle(document.getElementById('corner-tools')).opacity);
  ok('B4 鼠标移开页脚后工具再次隐藏', left === '0', { opacity: left });

  // 折叠展开
  await p.click('#tail-toggle');
  await p.waitForTimeout(260);
  const fold = await p.evaluate(() => ({
    label: document.querySelector('#tail-toggle .idle-label').textContent,
    hidden: document.getElementById('tail-list').hidden,
    rows: document.querySelectorAll('#tail-list .rank-item').length,
    bg: getComputedStyle(document.getElementById('tail-toggle')).backgroundColor
  }));
  ok('B5 展开后变「收起 ▴」，42 行、仍无底色',
    fold.label === '收起 ▴' && !fold.hidden && fold.rows === 42 && fold.bg === 'rgba(0, 0, 0, 0)', fold);
  await p.click('#tail-toggle');
  await p.waitForTimeout(150);

  // 氛围圆点：悬停只显示当前名称，点击按 关→流星→雨滴→关 循环
  await p.hover('#ambience-seg');
  await p.waitForTimeout(220);
  const ambHover = await p.evaluate(() => {
    const n = document.querySelector('.ambience-name');
    return { text: n.textContent, op: getComputedStyle(n).opacity,
             dotW: document.getElementById('ambience-seg').getBoundingClientRect().width };
  });
  ok('B6 悬停圆点只显示当前名称（关），圆点尺寸小巧',
    ambHover.text === '关' && ambHover.op === '1' && ambHover.dotW <= 20, ambHover);
  const seq = [];
  for (let i = 0; i < 3; i++) {
    await p.click('#ambience-seg');
    await p.waitForTimeout(140);
    seq.push(await p.evaluate(() => ({
      mode: document.querySelector('.ambience-switch').dataset.mode,
      name: document.querySelector('.ambience-name').textContent,
      label: document.getElementById('ambience-seg').getAttribute('aria-label'),
      stored: localStorage.getItem('ambience.mode')
    })));
  }
  ok('B7 点击圆点按 关→流星→雨滴→关 循环，状态写入 localStorage',
    seq.map((x) => x.mode).join('>') === 'meteor>rain>off' &&
    seq.map((x) => x.name).join('>') === '流星>雨滴>关' &&
    seq[2].stored === 'off' && /氛围：流星/.test(seq[0].label) && /氛围：雨滴/.test(seq[1].label), seq);

  // 汇总视图标题
  await p.click('#steve-replay');
  await p.waitForFunction(() => document.querySelector('.view.active')?.id === 'view-replay', { timeout: 15000 });
  await p.waitForTimeout(500);
  const rp = await p.evaluate(() => ({
    kicker: !!document.querySelector('.rp-kicker'),
    hasText: /STEAM REPLAY/.test(document.getElementById('view-replay').innerText),
    title: document.querySelector('.rp-title')?.textContent.trim()
  }));
  ok('B8 汇总视图无 STEAM REPLAY，只保留手写体「玩了什么」',
    !rp.kicker && !rp.hasText && rp.title === '玩了什么', rp);
  await ctx.close();
}

console.log('== C 观影页运行时 ==');
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/watch.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
  await p.waitForTimeout(1700);

  const foot = await p.evaluate(() => {
    const f = document.querySelector('.w-foot');
    const r = f.getBoundingClientRect();
    const d = document.getElementById('ambience-seg').getBoundingClientRect();
    return {
      text: f.innerText.replace(/\s+/g, ' ').trim(),
      hasUpd: /更新于/.test(f.innerText), hasTotal: /共 .*部/.test(f.innerText),
      hasBack: /回到/.test(f.innerText), hasLink: !!f.querySelector('a'),
      dotCx: +(d.x + d.width / 2).toFixed(1), mid: innerWidth / 2
    };
  });
  ok('C1 观影页页脚无更新于/总数/返回链接，只有居中的氛围圆点',
    !foot.hasUpd && !foot.hasTotal && !foot.hasBack && !foot.hasLink &&
    Math.abs(foot.dotCx - foot.mid) <= 1 && foot.text === '关', foot);

  await p.hover('#ambience-seg');
  await p.waitForTimeout(220);
  const hv = await p.evaluate(() => {
    const n = document.querySelector('.ambience-name');
    return { text: n.textContent, op: getComputedStyle(n).opacity };
  });
  ok('C2 观影页悬停圆点显示当前名称「关」', hv.text === '关' && hv.op === '1', hv);
  await p.click('#ambience-seg'); await p.waitForTimeout(140);
  const cyc = await p.evaluate(() => ({
    mode: document.querySelector('.ambience-switch').dataset.mode,
    name: document.querySelector('.ambience-name').textContent
  }));
  ok('C3 观影页点击圆点同样按 关→流星 循环', cyc.mode === 'meteor' && cyc.name === '流星', cyc);
  await p.click('#ambience-seg'); await p.waitForTimeout(100);
  await p.click('#ambience-seg'); await p.waitForTimeout(100);

  // 年报：评分区间 / 国别构成只留图例
  await p.evaluate(() => document.getElementById('w-avatar').click());
  await p.waitForTimeout(250);
  await p.evaluate(() => document.getElementById('w-avatar').click());
  await p.waitForTimeout(500);
  const st = await p.evaluate(() => {
    const rows = (sel) => [...document.querySelectorAll(sel)].map((r) => ({
      k: r.querySelector('.st-row-k')?.textContent,
      v: r.querySelector('.st-row-v')?.textContent,
      pct: r.querySelector('.st-row-pct')?.textContent,
      dot: !!r.querySelector('.st-row-dot')
    }));
    const b = document.querySelector('[data-panel="buckets"]');
    const c = document.querySelector('[data-panel="country"]');
    return {
      pieSvg: document.querySelectorAll('#w-stats svg.st-pie-chart, #w-stats .st-pie').length,
      bRows: rows('[data-panel="buckets"] .st-row--pie'),
      cRows: rows('[data-panel="country"] .st-row--pie'),
      bText: b.textContent.replace(/\s+/g, ' ').trim(),
      cText: c.textContent.replace(/\s+/g, ' ').trim()
    };
  });
  ok('C4 评分区间只留 5 行图例（名称/数量/占比/色点），无饼图',
    st.pieSvg === 0 && st.bRows.length === 5 &&
    st.bRows[0].k === '<6' && st.bRows[0].v === '5' && st.bRows[0].pct === '3.5%' &&
    st.bRows.every((r) => r.dot) && st.bText.startsWith('评分区间'), st.bRows);
  ok('C5 国别构成只留 5 行图例，无饼图',
    st.cRows.length === 5 && st.cRows[0].k === '日本' && st.cRows[0].v === '61' &&
    st.cRows[0].pct === '38.6%' && st.cText.startsWith('国别构成'), st.cRows);

  // 添加弹窗：无隐私长说明
  await p.evaluate(() => document.getElementById('w-fab').click());
  await p.waitForTimeout(350);
  const add = await p.evaluate(() => {
    const dlg = document.getElementById('w-add');
    const details = dlg.querySelector('.w-token');
    if (details && !details.open) details.open = true;
    return {
      tip: !!dlg.querySelector('.w-token-tip'),
      privacy: /默认只在本次页面会话使用|不写 localStorage|页面源码里不含任何密钥/.test(dlg.innerText),
      hasTokenInput: !!dlg.querySelector('#add-token'),
      tokenText: dlg.querySelector('.w-token')?.innerText.trim() || ''
    };
  });
  ok('C6 添加弹窗已删隐私说明段，Token 输入与状态保留',
    !add.tip && !add.privacy && add.hasTokenInput && /GitHub Token/.test(add.tokenText) &&
    !/localStorage|页面源码/.test(add.tokenText), add);
  await ctx.close();
}

ok('D 全程零页面异常', errs.length === 0, errs.slice(0, 3));
await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
