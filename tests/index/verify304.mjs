import { V } from '../tools/versions.mjs';
/*
 * 第 304 轮验证：总时长区与榜单间距 24→12px，且「1518h34min」不可选定
 * 用法：node tests/index/verify304.mjs（需本地服务 8895）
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

console.log('== A 静态 ==');
ok('A1 版本串 app 209 / style 230 / replay 41',
  new RegExp(String.raw`src="app\.js\?v=${V('app.js')}"`).test(html) && new RegExp(String.raw`href="style\.css\?v=${V('style.css')}"`).test(html) && new RegExp(String.raw`replay\.css\?v=${V('replay.css')}'`).test(html));
ok('A2 总时长区与榜单间距 5px（.lh-hero 上内边距 12px、下内边距 0 + .rank-list 上内边距 5px）',
  /\.lh-hero \{[^}]*padding: 12px 12px 0;/.test(scss) &&
  /\.rank-list \{[^}]*gap: 4px; padding-top: 5px; \}/.test(scss));
ok('A3 .lh-value 不可选定（含 -webkit- 前缀与拖拽/长按禁用）',
  /\.lh-value \{[^}]*user-select: none; -webkit-user-select: none;[^}]*-webkit-user-drag: none; -webkit-touch-callout: none;/.test(scss));

console.log('== B 运行时 1440×900 与 390×844 ==');
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const errs = [];
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addInitScript(`localStorage.setItem('ambience.mode','off');`);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://127.0.0.1:8895/index.html?t=' + Date.now(), { waitUntil: 'load', timeout: 40000 });
  await p.waitForTimeout(1100);
  const r = await p.evaluate(() => {
    const R = (e) => e.getBoundingClientRect();
    const hv = document.querySelector('.lh-value');
    const wk = document.getElementById('lh-weeks');
    const list = document.getElementById('lt-list');
    const item = list.querySelector('.rank-item');
    const cs = getComputedStyle(hv);
    return {
      heroBottomToList: +(R(list).top - R(document.getElementById('lh-hero')).bottom).toFixed(1),
      listPadTop: getComputedStyle(list).paddingTop,
      listToItem: +(R(item).top - R(list).top).toFixed(1),
      digitToItem: +(R(item).top - R(hv).bottom).toFixed(1),
      weeksToItem: +(R(item).top - R(wk).bottom).toFixed(1),
      userSelect: cs.userSelect,
      webkitUserSelect: cs.webkitUserSelect,
      childSelects: [...hv.querySelectorAll('*')].map((e) => getComputedStyle(e).userSelect),
      footerSelect: getComputedStyle(document.getElementById('footer-updated')).userSelect,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  /* 1440 数字与柱图并排：数字底到首行 5px；390 堆叠：柱图容器底到首行 5px，两档都等于 listToItem 5px */
  const gapOk = r.heroBottomToList === 0 && r.listPadTop === '5px' && r.listToItem === 5 &&
    (w === 1440 ? r.digitToItem === 5 : r.weeksToItem === 5);
  ok(`B1 ${w}px 总时长区与榜单间距精确 5px、其他文字仍可选`,
    gapOk && r.userSelect === 'none' && r.webkitUserSelect === 'none' &&
    r.childSelects.every((s) => s === 'none') && r.footerSelect !== 'none' && r.overflowX === 0, r);

  if (w === 1440) {
    const box = await p.locator('.lh-value').boundingBox();
    await p.mouse.move(box.x + 8, box.y + box.height / 2);
    await p.mouse.down();
    await p.mouse.move(box.x + box.width - 8, box.y + box.height / 2, { steps: 8 });
    await p.mouse.up();
    const sel = await p.evaluate(() => window.getSelection().toString());
    ok('B2 拖拽框选总时长数字无选区', sel === '', sel);
  }
  await ctx.close();
}
ok('B 零页面异常', errs.length === 0, errs.slice(0, 3));

await browser.close();
console.log(`\n结果：${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
