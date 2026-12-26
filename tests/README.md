# 回归测试（清理后 · 2026-12-26 第 324 轮）

只保留当前功能仍在使用的活跃套件；旧轮次脚本（约 260 个）已从工作区清理，需要考古时查 git 历史。

## 构成

```text
tests/
├── index/  32 个本地套件：Game Time（对 127.0.0.1:8895）
├── watch/   6 个本地套件：Watchlist（同上）
├── unit/   10 个单测：npm test
└── tools/  versions.mjs：V(file) 动态取 docs/ 资源当前版本哈希
```

### index（32）
`verify268/269/274/275/277/290/292/293/294/295/296/297/298/301/302/304/307/308/310/311/312/314/315/316/317/318/319/320/321/322/323/324.mjs`

覆盖：12 月柱图与抽屉、创作/详情气泡、时间轴周间距（13/18px）、汇总视图几何（标题/扇形/两列 20px·287.2px 等）、页脚 6px/40px 与悬停工具、设计 token 与按需加载、榜单前 15 + 尾部折叠、行距 3px、抽屉滚动条抖动、性能与空闲预热、第 311 轮减法（无眉标/图例/隐私段/单圆点氛围）、第 312/313 轮（左对齐、无悬停底纹与封面放大）、第 314~323 轮（海报 ×1.2、页脚、间距与位置、无里程碑）、第 324 轮（删除门户页：根地址直达 Game Time、home.html 404、watch 返回链接、版本串与 SW 缓存）。

### watch（6）
`verify104_watch`（年度歌单三要素/响应式）、`verify105_watch`（封面缩略图与体积）、`verify163_watch`（图片即时呈现）、`verify164_watch`（首屏快照恢复）、`verify205_watch`（短评中英分体艺术字）、`verify306_watch`（三视图循环）。

### unit（10）
`ambience-ready`、`daily-workflow`、`diff`、`steam`、`sw-cache`、`watch-blob-url`、`watch-country`、`watch-shard`、`watch-songs`、`watch-token`；由 `npm test` 统一运行。

## 分层与「改哪类文件 → 跑哪几个套件」

48 个活跃套件按契约类型分层，**全部保留，不随重构退役**：
- **视觉契约**：运行时量几何/颜色/字体/图片（如 `verify314/322/323` 的两列 287.2px、周间距 13/18px）；
- **静态结构/版本契约**：正则检查 HTML/CSS/JS 文本与 `?v=` 哈希（版本断言统一走 `V(file)`）；
- **数据/构建契约**：`unit/` 下 10 个单测，守 pipeline、分片、歌单、SW 缓存与 Token 逻辑。

按改动范围选跑（拿不准就跑全量本地套件，串行约 2~3 分钟）：

| 改动范围 | 必跑套件 | 备注 |
|---|---|---|
| `docs/replay.css` / `replay.js`（汇总视图、时间轴几何） | `verify277/290/292/293/294/295/296/297/298/301/302/314/315/316/317/318/319/320/321/322/323` | 几何断言最密集，改 1px 也可能踩到契约 |
| `docs/style.css` / `app.js`（榜单、柱图、游戏抽屉、页脚） | `verify268/269/274/275/298/301/302/304/308/310/311/312/319` | 配合 `verify307` 检查 token 与版本串 |
| `docs/index.html`（内联首帧脚本、`__BOOT`、版本串） | 全部 `tests/index/verify*.mjs` + `npm run stamp:check` | 32 个套件几乎都读 HTML 文本 |
| `docs/watch.css` / `watch.js` / `watch.html` | `verify104/105/163/164/205/306_watch` + `verify307/310/311/315/324` | 三视图、年报、歌单与返回链接 |
| `docs/tokens.css` / `font.css` / `rain.*` / `fx.js` / `motion.*` / `ambience.js` | `verify307/310/311/315` + 受影响页面套件 + `npm test` | 共享层，牵动两页 |
| `docs/sw.js` / `manifest.webmanifest` | `verify307/324` + `npm test`（`sw-cache`） | 改 SW 逻辑需同步 bump 缓存版本号 |
| `docs/data/*`（数据文件） | `npm test` + `npm run shard:check` | 数据变更不需要 `stamp` |
| 仅注释 / 文档 | `npm run stamp` → `npm run stamp:check` → `npm test` → 全量本地套件 | 注释变动也会改内容哈希，触发全站 `?v=` 更新 |

> 源码内已不标迭代轮次；历史设计决策见 `开发文档/轮次注释归档.md`。新增回归用 `verify<下一轮号>.mjs`（当前下一轮 325，watch 用 `_watch` 后缀）。

## 运行

前提：仓库根启动静态服务：

```bash
cd docs && python -m http.server 8895 --bind 127.0.0.1
```

单套件（cwd 必须是仓库根）：

```bash
node tests/index/verify323.mjs
node tests/watch/verify306_watch.mjs
```

全部本地套件（串行，避免并发把本地服务/超时打红）：

```bash
for f in tests/index/verify*.mjs tests/watch/verify*.mjs; do
  node "$f" >/tmp/out.txt 2>&1 || { echo "FAIL $f"; tail -5 /tmp/out.txt; }
done
```

- Playwright 路径：`createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/')('playwright')`。
- 版本断言一律走 `tests/tools/versions.mjs` 的 `V(file)`；改完 `docs/*.js|css` 先 `npm run stamp`，再跑套件与 `npm run stamp:check`。
- 新增回归：新建 `tests/index/verify<下一轮号>.mjs`（watch 用 `_watch` 后缀），头部注释写清静态/运行时断言；改旧断言时在 `ok(...)` 文案写原因，不靠调阈值变绿。
