# Steam-playtime · Hyouka 私人档案

零构建静态站，GitHub Pages 发布 `docs/`。同一仓库承载三页：

- `docs/index.html` — **Game Time**：Steam 游戏时长、月度柱图、终身榜、游戏抽屉与「玩了什么」汇总。
- `docs/watch.html` — **Watchlist**：观影记录海报墙 / 时间轴 / 年度报告与歌单。
- `docs/home.html` — **门户**：头像、随机诗句与两个入口（访问 `/` 自动跳转）。

**新对话交接请直接使用 [`开发文档/新对话提示词.md`](开发文档/新对话提示词.md) 的完整提示词。**

## 数据链路

Steam Web API 不提供「某天玩了多久」，每日时长只能由每日快照差分得到：

```
当日时长 = 今日 playtime_forever − 上一次快照的 playtime_forever
```

- 每天北京时间 23:30 主采集，06:30 错峰兜底覆盖；GitHub Actions 的 `workflow_dispatch` 保留作手动补采入口（支持 `backfill_date`、`force`、`external_trigger`）。
- 需要 Secrets：`STEAM_API_KEY`、`STEAM_ID64`。密钥不写进任何文件。
- 本地命令：`npm test`、`npm run fetch`、`npm run pipeline`（diff + build）、`npm run stamp` / `npm run stamp:check`、`npm run shard` / `npm run shard:check`。
- 原始数据在 `data/`（`snapshots/` 永不覆盖、`daily/`、`achievements/`、`cache/`、`overrides/`、`manual/`）。

## 发布目录 `docs/`（不可移动/改名）

| 文件 | 作用 |
|---|---|
| `index.html` / `app.js` / `style.css` / `replay.css` / `replay.js` | Game Time；`replay.*` 首次进入「玩了什么」时按需加载 |
| `watch.html` / `watch.js` / `watch.css` | Watchlist（独立暗色界面，不加载 Game Time 样式/脚本） |
| `home.html` / `home.css` / `home.js` / `poems.js` | 门户与诗句库 |
| `tokens.css` | 三页共用的圆角 / 动效 / 间距 / 字族 / 语义 token |
| `font.css`、`rain.css` / `rain.js`、`fx.js`、`motion.css` / `motion.js`、`ambience.js` | 字体、雨丝与流星、滚动动效、氛围单键循环 |
| `sw.js`、`manifest.webmanifest`、`img/`、`data/` | Service Worker、PWA 清单、图片与线上数据 |

- **版本串自动注入**：改完任意 `docs/*.css` / `docs/*.js` 后跑 `npm run stamp`，三页 HTML 的 `?v=` 自动更新为文件内容 SHA-256 前 8 位；`npm run stamp:check` 幂等校验。不要手工改版本号。
- **数据契约**：
  - `docs/data/meta.json`、`daily/YYYY-MM.json`、`achievements.json`、`achievements/{appid}.json`、`index.html` / `watch.html` 内联快照由采集/构建脚本产出，不手改；改完数据后按需重跑 `build.mjs` / `inline-boot.mjs` / `inline-watch.mjs` / `shard`。
  - `docs/data/watch.json` 是观影记录权威源（`items` 按 `watched_at` 倒序、同日按 `added_at` 正序）；修改后必须重建 `watch.html` 内联快照（`npm run build` 会自动跑）和年度分片（`npm run shard`）。站内 **+** 表单写入 GitHub API；Token 默认只在会话内有效，勾选「记住本机」才写 `localStorage`，建议使用短期 PAT（`repo` + `workflow`）。
  - `docs/data/songs.json`：年度歌单（2018–2026 × 10 首），封面指向 `docs/img/songs/t/` 的 480×480 WebP 缩略图；`assets/songs/` 只保留与缩略图同名的原图（不发布，用于重新生成/回滚）。
  - 成就图标本地化在 `docs/img/ach/<hash>.jpg`，原始 CDN URL 存于 `icon_orig`。
- 推送后 Pages 约 15–40 秒生效；修改数据文件不需要 bump 版本号。

## 目录

```text
docs/                 发布根（线上内容，文件不改名不移动）
data/                 原始快照、差分、成就归档、schema 缓存、补录覆盖
assets/songs/         歌单封面原图（不发布）
scripts/              采集 / 差分 / 构建 / 媒体变体 / 观影录入与分片
tests/                当前活跃回归套件（index 31 / watch 6 / unit 10）
开发文档/             新对话提示词（唯一交接入口）
```

## 已知限制

- **家庭共享游戏**在超过两周未玩后再次游玩会被 Steam 当成新游戏，差分可能误记；`implausible_delta` 会拦截记 0，可用手动补录修正。
- GitHub Actions 的 `schedule` 不保证准点，公开仓库 60 天无活动会暂停 schedule；可用 `workflow_dispatch` 或外部定时器触发恢复。
- 时长含离线游玩与挂机时间，Steam 统计与本地可能略有差异。
