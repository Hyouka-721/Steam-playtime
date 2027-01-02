# 回归测试（第 352 轮盘点更新）

活跃套件共 57 个 = 33 `index` + 9 `watch` + 12 `unit` + 3 `tools`。历史轮次脚本（约 260 个）已在第 323 轮清理，需要考古时查 git 历史或 `开发文档/轮次注释归档.md`。

## 构成

```text
tests/
├── index/  33 个本地套件：Game Time（对 127.0.0.1:8895）
├── watch/   9 个本地套件：Watchlist（同上 / 可指定 WATCH_BASE）
├── unit/   12 个单测：npm test（83 个断言）
└── tools/   3 个共享辅助：versions.mjs / replay-geometry.mjs / heatmap-day.mjs
```

### index（33）
`verify268/269/274/275/277/290/292/293/294/295/296/297/298/301/302/304/307/308/310/311/312/314/315/316/317/318/319/320/321/322/323/324/332.mjs`

覆盖：12 月柱图与抽屉、创作/详情气泡、时间轴周间距（13/18px）、汇总视图几何、页脚 6px/40px 与悬停工具、设计 token 与按需加载、榜单前 15 + 尾部折叠、行距 3px、抽屉滚动条抖动、性能与空闲预热、第 311 轮减法（无眉标/图例/隐私段/单圆点氛围）、第 312/313 轮（左对齐、无悬停底纹与封面放大）、第 314~323 轮（海报 ×1.2、页脚、间距与位置、无里程碑、无手写体标题）、第 324 轮（删除门户页：根地址直达 Game Time）、第 332 轮（汇总视图分界线与点阵/时间轴分别居中；几何判据统一由 `tools/replay-geometry.mjs` 提供）。

### watch（9）
`verify104_watch`（年度歌单三要素/响应式）、`verify105_watch`（封面缩略图、雪碧图映射与体积）、`verify163_watch`（图片即时呈现）、`verify164_watch`（首屏快照恢复）、`verify205_watch`（短评中英分体艺术字）、`verify306_watch`（三视图循环）、`verify307_watch`（统计柱图悬停高亮与堆叠条）、`verify312_watch`（年报与视图细节）、`verify336_order`（排序值 ≥0 无上限、表单拦截与升序；默认打本地 8895，可用 `WATCH_BASE` 指向线上）。

### unit（12）
`ambience-ready`、`daily-workflow`、`diff`、`steam`、`sw-cache`、`watch-blob-url`、`watch-country`、`watch-order`、`watch-shard`、`watch-shard-blob`、`watch-songs`、`watch-token`；由 `npm test` 统一运行（83/83）。

### tools（3）
- `versions.mjs`：`V(file)` 动态取 `docs/` 资源当前内容哈希前 8 位，与 `scripts/build/version-stamp.mjs` 同算法；版本断言一律走 `V()`。
- `replay-geometry.mjs`：第 332 轮定版的汇总页几何契约唯一事实源（`ensureReplay` / `REPLAY_BASE`），历史套件跟随它，避免分界居中后假红。
- `heatmap-day.mjs`：`clickDay(p, date)` 按日期动态切点阵年份，不再依赖默认快照年。

## 分层与「改哪类文件 → 跑哪几个套件」

57 个活跃套件按契约类型分层，**全部保留，不随重构退役**：
- **视觉契约**：运行时量几何/颜色/字体/图片（如 `verify332` + `tools/replay-geometry.mjs` 的分界居中；`verify314/322/323` 的两列 287.2px、周间距 13/18px）；
- **静态结构/版本契约**：正则检查 HTML/CSS/JS 文本与 `?v=` 哈希（版本断言统一走 `V(file)`）；
- **数据/构建契约**：`unit/` 下 12 个单测，守 pipeline、分片、blob 竞态、歌单雪碧图、SW 缓存、Token 与排序逻辑。

按改动范围选跑（拿不准就跑全量本地套件，串行约 3~4 分钟）：

| 改动范围 | 必跑套件 | 备注 |
|---|---|---|
| `docs/replay.css` / `replay.js`（汇总视图、时间轴几何） | `verify277/290/292/293/294/295/296/297/298/301/302/314/315/316/317/318/319/320/321/322/323/332` | 几何断言最密集；分界居中的判据在 `tools/replay-geometry.mjs`，改 1px 也可能踩契约 |
| `docs/style.css` / `app.js`（榜单、柱图、游戏抽屉、页脚） | `verify268/269/274/275/298/301/302/304/308/310/311/312/319` | 配合 `verify307` 检查 token 与版本串 |
| `docs/index.html`（内联首帧脚本、`__BOOT`、`__LAZY__`、版本串） | 全部 `tests/index/verify*.mjs` + `npm run stamp:check` | 33 个套件几乎都读 HTML 文本 |
| `docs/watch.css` / `watch.js` / `watch.html` | `tests/watch/verify*_watch.mjs`（9 个）+ `verify307/310/311/315/324` | 三视图、年报、歌单雪碧图、排序与返回链接 |
| `docs/tokens.css` / `font.css` / `rain.*` / `fx.js` / `motion.*` / `ambience.js` | `verify307/310/311/315` + 受影响页面套件 + `npm test` | 共享层，牵动两页 |
| `docs/sw.js` / `manifest.webmanifest` | `verify307/324` + `npm test`（`sw-cache` / `ambience-ready`） | 改 SW 逻辑由 `npm run stamp` 自动更新 SHELL 哈希 |
| `docs/data/watch.json` 或 `docs/data/watch/*` | `npm test` + `npm run shard:check` + `npm run stamp:check`；数据类变更必跑 `node scripts/build/inline-watch.mjs` | 排序现为 1 起、每档连续唯一；数据与内联快照必须一致 |
| 仅注释 / 文档 | `npm run stamp` → `npm run stamp:check` → `npm test` → 全量本地套件 | 注释变动也会改内容哈希，触发全站 `?v=` 更新 |

> 源码内已不标迭代轮次；历史设计决策见 `开发文档/轮次注释归档.md`。新增回归用 `verify<下一轮号>.mjs`（当前下一轮 353，watch 用 `_watch` 后缀）。

## 运行

前提：仓库根启动静态服务：

```bash
cd docs && python -m http.server 8895 --bind 127.0.0.1
```

单套件（cwd 必须是仓库根）：

```bash
node tests/index/verify332.mjs
node tests/watch/verify336_order.mjs
```

全部本地套件（串行，避免并发把本地服务/超时打红）：

```bash
fails=0; total=0
for f in tests/index/verify*.mjs tests/watch/verify*.mjs; do
  total=$((total+1))
  out=$(node "$f" 2>&1) || { fails=$((fails+1)); echo "FAIL $f"; echo "$out" | tail -5; }
done
echo "== total=$total fails=$fails =="
```

- Playwright 路径：`createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright')`，`chromium.launch({ args: ['--no-proxy-server'] })`。
- 版本断言一律走 `tests/tools/versions.mjs` 的 `V(file)`；改完 `docs/*.js|css` 先 `npm run stamp`，再跑套件与 `npm run stamp:check`。
- 新增回归：新建 `tests/index/verify<下一轮号>.mjs`（watch 用 `_watch` 后缀），头部注释写清静态/运行时断言；改旧断言时在 `ok(...)` 文案写原因，不靠调阈值变绿。
