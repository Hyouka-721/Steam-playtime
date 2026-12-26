# Steam 每日游戏时长统计站

通过 GitHub Actions 每日定时抓取 Steam 快照，差分计算每日游戏时长，发布到 GitHub Pages。

## 原理（重要）

Steam Web API **没有「某天玩了多久」这个接口**，只提供 `playtime_forever`（累计总分钟数）与 `playtime_2weeks`（滚动两周分钟数，且是条件字段，仅近期玩过的游戏才返回）。因此每日时长只能由**每日快照 + 差分**得出：

```
当日时长 = 今日 playtime_forever − 上一次快照的 playtime_forever
```

两个硬性限制：**历史无法回溯**（数据自第一份快照开始积累，之前的日期补不回来）；**首份快照不产出时长**，只作为对比基准，第二天起才有第一条可用数据。

## 部署与使用

- 每天北京时间 23:30 自动执行；也可到 **Actions → Daily Steam Playtime Snapshot → Run workflow** 手动运行一次，确认能产出快照。
- 需要两个 Secrets：`STEAM_API_KEY`（https://steamcommunity.com/dev/apikey 生成的 32 位密钥）与 `STEAM_ID64`（17 位，可在 https://steamid.io 查询）。密钥等同于账号访问凭证，**不要写进任何文件、README 或 issue**。
- Steam 隐私设置：「我的个人资料」= 公开、「游戏详情」= 公开，并取消勾选「始终隐藏我的总游戏时长」。
- Pages 从 `main` 分支的 `/docs` 发布（Source：`Deploy from a branch`），首次发布约 1–10 分钟生效。
- 本地：`npm test`、`npm run fetch`（抓一次快照）、`npm run pipeline`（diff + build，重新生成前端数据），需 `STEAM_API_KEY` 与 `STEAM_ID64`；`OVERRIDE_DATE` 指定快照日期 `YYYY-MM-DD` 用于补录，`FORCE=true` 覆盖同日已有快照。

## 数据

- `data/snapshots/YYYY-MM-DD.json`：原始快照，永久保留，永不覆盖（除非 `FORCE`）。
- `data/daily/YYYY-MM.json`：差分产物。
- `docs/data/meta.json`：汇总统计、游戏索引与采集健康度；**不含完整 steamid**，只有 `steamid_hash`。
- `docs/data/watch.json`：观影记录（`watch.html` 的唯一数据源），`items` 按 `watched_at` 倒序，同一天按 `added_at` 正序（先上传的居前）；`docs/data/watch/YYYY.json` 是按年分片，由 `npm run shard` 从主文件重建。
- `docs/data/achievements.json`：成就明细。第 222 轮起 `achievements[].achievements[].icon` 是**本地相对路径** `img/ach/<40位hash>.jpg`，原始 Steam CDN URL 保留在同条 `icon_orig`（回滚用）；图标文件在 `docs/img/ach/`，由 CI 的 `ach-icons.mjs` 增量下载、`build.mjs` 改写路径，勿手改这一个字段。
- `docs/data/songs.json`：年度歌单（`years[].songs[{title, artist, cover}]`），`cover` 指向 `docs/img/songs/t/` 下的 480×480 WebP 缩略图，留空则显示音符占位。
- `assets/songs/`：歌单封面**原图**（不发布、页面不引用），只用于重新生成缩略图；`docs/img/songs/t/` 里每张缩略图都必须在它那儿能找到同名原图。

## 前端工程约定（第 307 轮起）

- **设计 token**：`docs/tokens.css` 是三页共享的唯一结构层（圆角 `--r-*`、动效 `--t-*` / `--ease`、间距 `--sp-*`、字族、层级、语义别名 `--t-*`）。色板仍由 `style.css` 的 `[data-theme="cream"]` 与 `watch.css` 的 `[data-theme="cinema"]` 各自定义，语义别名按当前主题自动落到对应值。
- **版本串自动注入**：改完任意 `docs/*.css` / `docs/*.js` 后跑 `npm run stamp`，三页 HTML 中所有 `?v=` 自动改写为文件内容 SHA-256 前 8 位；`npm run stamp:check` 做幂等校验。回归测试通过 `tests/tools/versions.mjs` 的 `V(file)` 动态取值，不再手工 bump 版本号。`docs/sw.js` 的预热正则同步支持哈希版本串。
- **按需加载**：首页 `index.html` 首屏不下载 `replay.css` / `replay.js`，清单写在 `window.__LAZY__`；首次进入「玩了什么」时由 `app.js` 的 `ensureReplayAssets()` 注入，并调用 `window.__REPLAY__.mount(api)` 挂载点阵、时间轴与交互。主榜单默认展开前 10 名，长尾与未游玩游戏分别折叠。

## 观影记录页

`watch.html` 是完全独立的观影记录页，自带影院黑主题，不加载 index 的资源。页眉右上角史蒂夫图标是三视图唯一入口，按「网格 → 时间轴 → 年度总结 → 网格」循环（第 306 轮）；网格视图支持按观看时间或评分排序，排序固定默认值、不跨刷新持久化（第 75 轮起）。

添加记录有三种方式：网页右下角 **+** 表单（直接调 GitHub API 提交海报 + `watch.json`，需填 GitHub Token；第 171 轮起默认只在本次页面会话有效，勾选「记住本机」才存 `localStorage`）、`node scripts/watch/watch-add.mjs`（压成 WebP → 按内容哈希命名 → 去重合并 `watch.json` → 按观影时间倒序重排），或直接在 GitHub 网页编辑 `docs/data/watch.json`。`docs/` 下的改动必须推送才会生效，约 15~40 秒后随 Pages 更新。

> 🔴 **Token 安全**（第 170 轮，第 171 轮更新）：网页表单用的 PAT 建议**设置有效期（如 90 天）**，权限只勾 `repo` + `workflow`，别用「永不过期」。第 171 轮起默认**不写 localStorage**，刷新即失效；只有勾选「记住本机」才会保存到浏览器，此时 XSS / 浏览器扩展 / 公用机仍可能读到，请只在自己的设备上勾选。定期在 GitHub Settings → Developer settings → Tokens 轮换；泄露后立即 Revoke。（此前 README 的链接硬编码 `expires_in=none`，已移除。）

## 开发文档

- `开发文档/CONTINUE-GAMETIME.md` —— index 站（游戏时长）交接提示词：用法、目录地图、数据契约、发布纪律
- `开发文档/CONTINUE-WATCH.md` —— 观影页（含年度报告与年度歌单）交接提示词：口径、封面链路、套件体系、SOP
- `开发文档/目录结构.md` —— 全仓地图、哪些目录能动哪些不能动、历次清理记录

新开一个对话时把对应那份**全文**粘进去即可无缝续做，不需要再解释项目。

## 已知限制

- **家庭共享游戏**：超过两周未玩再次游玩时，`GetRecentlyPlayedGames` 会将其视为新游戏，`playtime_forever` 会被误判成当日时长。此类情况已被 `implausible_delta` 拦截记 0，可用手动补录修正。
- **GitHub Actions cron 不保证准时**，高峰期可能延迟或被跳过；公开仓库 60 天无活动会自动禁用 schedule，`workflow_dispatch` 已在配置中保留作为恢复入口。
- 时长含离线游玩与挂机时间，Steam 服务端统计口径与本地可能略有差异。
