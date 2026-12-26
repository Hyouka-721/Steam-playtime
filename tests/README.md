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
