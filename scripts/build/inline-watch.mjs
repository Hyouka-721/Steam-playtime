/* scripts/build/inline-watch.mjs
 * 第 162 轮：把观影数据内联进 docs/watch.html，消除刷新时的空白等待。
 *
 * 为什么：GitHub Pages 的 TTFB 320~580ms，watch 首屏原本要发 1 次主文件 +
 * 10 次分片共 11 个请求才能画出 134 张海报，刷新时先空白再「啪」地整墙出现。
 * items 原始 57KB / gzip 14KB，直接写进 HTML 里，DOM 解析完数据就在手上了。
 *
 * 与 index 的 __BOOT 不同点（重要）：
 *   index 数据每天 CI 更新一次，用「36 小时时效」判断过期即可；
 *   watch 用户会经网页加号直推新片（只改 json、不重跑 build），所以内联数据
 *   可能落后。前端策略是「内联先秒渲染 + 后台静默校验 updated_at」，
 *   不靠时间丢弃内联数据——这样既秒出、又不会漏掉刚录的片。
 *
 * 幂等：固定标记块包裹，重复运行只替换块内容。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const DOCS = path.join(ROOT, 'docs');
const HTML = path.join(DOCS, 'watch.html');

const START = '<!-- WATCH_BOOT_START -->';
const END = '<!-- WATCH_BOOT_END -->';

const d = JSON.parse(fs.readFileSync(path.join(DOCS, 'data', 'watch.json'), 'utf8'));
if (!Array.isArray(d.items)) throw new Error('watch.json 缺少 items 数组，拒绝内联');

const boot = { updated_at: d.updated_at || '', items: d.items };
// 压缩 JSON；转义 </ 防止提前闭合 <script>
const payload = JSON.stringify(boot).replace(/<\//g, '<\\/');

const block =
  `${START}\n` +
  `  <!-- 首屏数据内联（scripts/build/inline-watch.mjs 生成，请勿手改）：\n` +
  `       观影条目直接写进 HTML，刷新零请求秒渲染海报墙。\n` +
  `       前端仍会在后台静默校验 watch.json 的 updated_at，\n` +
  `       若用户刚直推了新片会自动更新，不会展示过期数据。 -->\n` +
  `  <script>window.__WATCH_BOOT=${payload};</script>\n` +
  `  ${END}`;

let html = fs.readFileSync(HTML, 'utf8');
if (html.includes(START) && html.includes(END)) {
  html = html.replace(new RegExp(`${START}[\\s\\S]*?${END}`), block);
} else {
  // 首次：插在 </head> 之前，必须早于 watch.js
  if (!html.includes('</head>')) throw new Error('watch.html 找不到 </head> 锚点');
  html = html.replace('</head>', `${block}\n</head>`);
}

fs.writeFileSync(HTML, html, 'utf8');

const kb = (n) => (n / 1024).toFixed(1) + 'KB';
console.log(`[inline-watch] 已内联 ${d.items.length} 条观影数据（${kb(JSON.stringify(boot).length)}）→ watch.html`);
console.log(`[inline-watch] watch.html 现在 ${kb(fs.statSync(HTML).size)}`);
