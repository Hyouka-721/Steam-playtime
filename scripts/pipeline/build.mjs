#!/usr/bin/env node
/**
 * 生成前端可直接消费的数据：docs/data/meta.json + docs/data/daily/YYYY-MM.json
 * 脱敏：meta 中绝不包含完整 steamid，只放 steamid_hash。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { utcISO, shanghaiDate, addDays } from '../lib/dates.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const DAILY_DIR = path.join(ROOT, 'data', 'daily');
const OVERRIDE_DIR = path.join(ROOT, 'data', 'overrides');
const SNAP_DIR = path.join(ROOT, 'data', 'snapshots');
const ACH_DIR = path.join(ROOT, 'data', 'achievements');
const OUT_DIR = path.join(ROOT, 'docs', 'data');
const OUT_DAILY_DIR = path.join(OUT_DIR, 'daily');

const log = (...a) => console.log('[build]', ...a);

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

function loadNameOverrides() {
  const file = path.join(OVERRIDE_DIR, 'game-names.json');
  if (!fs.existsSync(file)) return {};
  try {
    return readJson(file);
  } catch (e) {
    console.warn('[build] WARN: overrides/game-names.json 解析失败:', e.message);
    return {};
  }
}

/**
 * 购买时间覆盖（第 205 轮，用户逐只给定）：Steam 快照只有 rtime_last_played，
 * 拿不到购买日期，所以单独放 data/overrides/purchase-dates.json，
 * 由 build 下发成 games_lifetime[appid].purchased_at，前端档案抽屉展示「购买时间」。
 * 格式：{ "appid": "YYYY-MM-DD" }；没登记的游戏该字段为 null，抽屉显示「—」。
 */
function loadPurchaseDates() {
  const file = path.join(OVERRIDE_DIR, 'purchase-dates.json');
  if (!fs.existsSync(file)) return {};
  try {
    const raw = readJson(file);
    const out = {};
    for (const [appid, date] of Object.entries(raw)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(date))) out[String(appid)] = String(date);
    }
    return out;
  } catch (e) {
    console.warn('[build] WARN: overrides/purchase-dates.json 解析失败:', e.message);
    return {};
  }
}

/**
 * 购买价格覆盖（第 208 轮，用户逐只给定）：与 purchase-dates.json 同批 44 款，
 * Steam 快照拿不到购买价，单独放 data/overrides/purchase-prices.json，
 * 由 build 下发成 games_lifetime[appid].purchase_price，前端档案抽屉展示「购买信息」。
 * 格式：{ "appid": 数字 }；GTA5 传承版与增强版都记 72.5；没登记的字段为 null。
 */
function loadPurchasePrices() {
  const file = path.join(OVERRIDE_DIR, 'purchase-prices.json');
  if (!fs.existsSync(file)) return {};
  try {
    const raw = readJson(file);
    const out = {};
    for (const [appid, price] of Object.entries(raw)) {
      const n = Number(price);
      if (isFinite(n) && n >= 0) out[String(appid)] = n;
    }
    return out;
  } catch (e) {
    console.warn('[build] WARN: overrides/purchase-prices.json 解析失败:', e.message);
    return {};
  }
}

/**
 * 只给「游戏库 → 时间轴」用的补录数据（第 90 轮）：
 * 有些游玩发生在自动采集开始之前（跟踪期首日之前），Steam 的每日差分拿不到，
 * 但用户希望在时间轴上补上。这类记录**绝不能进 daily**——否则热力图、统计汇总、
 * 最近游玩都会被污染。所以单独放 data/overrides/timeline-extra.json，
 * 由 build 原样下发到 meta.timeline_extra，前端只有 renderTimeline 会去读它。
 */
function loadTimelineExtra() {
  const file = path.join(OVERRIDE_DIR, 'timeline-extra.json');
  if (!fs.existsSync(file)) return [];
  try {
    const arr = readJson(file);
    if (!Array.isArray(arr)) throw new Error('顶层必须是数组');
    return arr
      .filter((e) => e && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && Number(e.minutes) > 0)
      .map((e) => ({
        date: e.date,
        appid: String(e.appid ?? ''),
        name: String(e.name ?? ''),
        minutes: Math.round(Number(e.minutes)),
        note: e.note ? String(e.note) : '',
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  } catch (e) {
    console.warn('[build] WARN: overrides/timeline-extra.json 解析失败:', e.message);
    return [];
  }
}

/** 最新快照里的游戏元信息（名称/图标），权威来源是 Steam
 *  第 170 轮：加 try/catch 与逐份回退。原实现直接读最新一份、无异常保护，
 *  快照写坏（采集中断/磁盘满）会让整个 build 崩溃、发布停摆。 */
function loadGameMetaFromLatestSnapshot() {
  if (!fs.existsSync(SNAP_DIR)) return {};
  const files = fs.readdirSync(SNAP_DIR).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  // 从最新往回找第一份可解析的快照，跳过损坏文件
  for (let i = files.length - 1; i >= 0; i--) {
    try {
      const latest = readJson(path.join(SNAP_DIR, files[i]));
      // date 取内容日：凌晨抓的快照（cron 延迟）data_date 已修正为前一天，站点应显示数据的真实截止日
      return { games: latest.games ?? {}, hash: latest.steamid_hash ?? null, date: latest.data_date ?? latest.date ?? null };
    } catch (e) {
      console.warn(`[build] WARN: 快照 ${files[i]} 解析失败，回退上一份:`, e.message);
    }
  }
  return {};
}

/** 读取最新一份成就快照（成就解锁是累积状态，最新一份即权威） */
function loadLatestAchievements() {
  if (!fs.existsSync(ACH_DIR)) return null;
  const files = fs.readdirSync(ACH_DIR).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  if (!files.length) return null;
  try {
    return readJson(path.join(ACH_DIR, files[files.length - 1]));
  } catch (e) {
    console.warn('[build] WARN: 成就快照解析失败:', e.message);
    return null;
  }
}

/** 判断一款游戏是否「全部成就已解锁」。
 *  边界：total 必须 > 0 —— 0/0（无成就系统的游戏或缺字段）不算全解锁，
 *  否则 0 === 0 会把一大批没有成就的游戏误判成"已全解锁"。 */
function isAchComplete(g) {
  const total = Number(g?.total);
  const unlocked = Number(g?.unlocked);
  if (!Number.isFinite(total) || total <= 0) return false;
  if (!Number.isFinite(unlocked)) return false;
  return unlocked >= total;
}

/** 生成 docs/data/achievements.json；无成就数据时写占位文件，前端据此显示待采集
 *  返回值：{ stats, perfect } —— stats 摘要写进 meta.ach_stats（首屏概览卡用），
 *          perfect 是「全成就已解锁」游戏的 appid 列表，写进 meta.ach_perfect
 *          （主界面胶囊图的金色描边要用，同样不能为此下载 285KB 明细）。
 *  2026-10-18 首屏优化：前端首屏只需要 unlocked/total/pct 三个数，不该为此下载
 *  285KB 的明细文件；把摘要同步进 meta（13KB）后，概览卡可立即渲染，明细推迟到
 *  用户真正打开「成就」页时再取。 */
function buildAchievementsDoc(nameOverrides) {
  const OUT_ACH = path.join(OUT_DIR, 'achievements.json');
  const ach = loadLatestAchievements();
  if (!ach) {
    fs.writeFileSync(OUT_ACH, JSON.stringify({ schema: 1, ready: false }, null, 2) + '\n', 'utf8');
    log('无成就数据，已写占位 docs/data/achievements.json');
    return null;
  }

  const games = {};
  const perfect = [];
  let unlockedTotal = 0;
  let totalTotal = 0;
  for (const [appid, g] of Object.entries(ach.games ?? {})) {
    const all = (g.achievements ?? []).map((a) => {
      // 第 222 轮：成就图标本地化。ach-icons.mjs 已把图标落地到 docs/img/ach/<hash>.jpg，
      // 这里把 a.icon 改写成相对路径（首页成就墙 + 单游戏抽屉共用），并保留原始 CDN URL
      // 到 icon_orig 便于回滚。找不到本地文件时保留原 URL，前端 onerror 兜底占位块。
      if (!a.icon) return a;
      const m = a.icon.match(/\/([0-9a-f]{40})\.(jpg|png)$/i);
      if (!m) return a;
      const local = `img/ach/${m[1]}.${m[2].toLowerCase()}`;
      if (!fs.existsSync(path.join(ROOT, 'docs', local))) return a; // 未落地则维持 CDN
      return { ...a, icon_orig: a.icon, icon: local };
    });
    // 有时间戳的按解锁时间倒序；无时间戳（罕见）排在末尾
    all.sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0));
    games[appid] = {
      appid,
      name: nameOverrides[appid] ?? g.name ?? `App ${appid}`,
      total: g.total ?? 0,
      unlocked: g.unlocked ?? 0,
      achievements: all,
    };
    unlockedTotal += g.unlocked ?? 0;
    totalTotal += g.total ?? 0;
    if (isAchComplete(games[appid])) perfect.push(String(appid));
  }
  perfect.sort(); // 顺序稳定，便于比对差异

  const doc = {
    schema: 1,
    ready: true,
    generated_at: utcISO(),
    snapshot_date: ach.data_date ?? ach.date ?? null,
    stats: {
      unlocked: unlockedTotal,
      total: totalTotal,
      pct: totalTotal ? Math.round((unlockedTotal / totalTotal) * 1000) / 10 : 0,
      games: Object.keys(games).length,
    },
    games,
  };
  fs.writeFileSync(OUT_ACH, JSON.stringify(doc, null, 2) + '\n', 'utf8');
  /* 第 272 轮：单游戏抽屉只需当前游戏 —— 另按 appid 拆出小文件，
     避免打开一个游戏就下载整包 400KB（实测首开等 4s）。整包保留兼容旧逻辑。 */
  const OUT_ACH_DIR = path.join(OUT_DIR, 'achievements');
  fs.mkdirSync(OUT_ACH_DIR, { recursive: true });
  for (const [appid, rec] of Object.entries(games)) {
    const one = {
      schema: 1,
      ready: true,
      generated_at: doc.generated_at,
      snapshot_date: doc.snapshot_date,
      ...rec,
    };
    fs.writeFileSync(path.join(OUT_ACH_DIR, `${appid}.json`), JSON.stringify(one) + '\n', 'utf8');
  }
  log(`已生成 docs/data/achievements.json（${unlockedTotal}/${totalTotal}，${doc.stats.pct}%，${doc.stats.games} 款游戏，其中 ${perfect.length} 款已全解锁）+ 按游戏拆分的 achievements/{appid}.json`);
  return { stats: doc.stats, perfect }; // 摘要与全解锁列表写进 meta，供首屏直接使用
}

function computeStreaks(allDays) {
  const dates = Object.keys(allDays).sort();
  const active = new Set(dates.filter((d) => (allDays[d].total_minutes ?? 0) > 0));

  // 最长连续
  let longest = 0;
  let run = 0;
  for (const d of dates) {
    if (active.has(d)) {
      run++;
      longest = Math.max(longest, run);
    } else {
      run = 0;
    }
  }

  // 当前连续：从最后一个有记录的日期向前数
  const today = shanghaiDate();
  const lastDate = dates[dates.length - 1];
  const anchor = lastDate <= today ? lastDate : today;
  let current = 0;
  let probe = anchor;
  while (active.has(probe)) {
    current++;
    probe = addDays(probe, -1);
  }
  return { longest, current };
}

function main() {
  if (!fs.existsSync(DAILY_DIR)) {
    console.error('[build] 缺少 data/daily，请先运行 npm run diff');
    process.exit(1);
  }

  const nameOverrides = loadNameOverrides();
  const purchaseDates = loadPurchaseDates();
  const purchasePrices = loadPurchasePrices();
  const timelineExtra = loadTimelineExtra();
  const snapMeta = loadGameMetaFromLatestSnapshot();

  const monthFiles = fs.readdirSync(DAILY_DIR).filter((f) => /^\d{4}-\d{2}\.json$/.test(f)).sort();
  const allDays = {};
  for (const f of monthFiles) {
    const obj = readJson(path.join(DAILY_DIR, f));
    Object.assign(allDays, obj.days ?? {});
  }
  const dates = Object.keys(allDays).sort();

  fs.mkdirSync(OUT_DAILY_DIR, { recursive: true });

  // 逐月写出前端数据，同时应用中文名覆盖
  for (const f of monthFiles) {
    const obj = readJson(path.join(DAILY_DIR, f));
    const days = {};
    for (const [date, day] of Object.entries(obj.days ?? {})) {
      const games = (day.games ?? []).map((g) => {
        const cn = nameOverrides[g.appid];
        return { ...g, name: cn ?? g.name };
      });
      days[date] = { ...day, games };
    }
    fs.writeFileSync(
      path.join(OUT_DAILY_DIR, f),
      JSON.stringify({ ...obj, generated_at: utcISO(), days }, null, 2) + '\n',
      'utf8',
    );
  }

  // 汇总统计
  const gamesIndex = {};
  let totalMinutes = 0;
  let bestDay = null;
  let gapDays = 0;
  let lowConfidenceDays = 0;
  let manualDays = 0;

  for (const date of dates) {
    const day = allDays[date];
    totalMinutes += day.total_minutes ?? 0;
    if ((day.total_minutes ?? 0) > 0) {
      if (!bestDay || day.total_minutes > bestDay.minutes) {
        bestDay = { date, minutes: day.total_minutes };
      }
    }
    if ((day.span_days ?? 1) > 1) gapDays++;
    if (day.confidence === 'low') lowConfidenceDays++;
    if (day.source === 'manual' || day.source === 'merged') manualDays++;

    for (const g of day.games ?? []) {
      const e = (gamesIndex[g.appid] ??= {
        appid: g.appid,
        name: g.name,
        img_icon_url: snapMeta.games?.[g.appid]?.img_icon_url ?? null,
        total_minutes: 0,
        first_day: null,
        last_day: null,
      });
      e.total_minutes += g.minutes;
      if (!e.first_day || date < e.first_day) e.first_day = date;
      if (!e.last_day || date > e.last_day) e.last_day = date;
      // 名称以后续快照为准（Steam 可能改过名）
      if (snapMeta.games?.[g.appid]?.name) e.name = snapMeta.games[g.appid].name;
    }
  }

  for (const appid of Object.keys(gamesIndex)) {
    const cn = nameOverrides[appid];
    if (cn) gamesIndex[appid].name = cn;
  }

  // ---- 终身累计（playtime_forever，来自最新快照）----
  // 这才是「截至当日所有游戏的累计时长」的权威数据；games_index 只覆盖追踪期内有差分的游戏。
  const snapGames = snapMeta.games ?? {};
  const gamesLifetime = {};
  let lifetimeMinutes = 0;
  let lifetimePlayed = 0;
  for (const [appid, g] of Object.entries(snapGames)) {
    const minutes = g.playtime_forever ?? 0;
    lifetimeMinutes += minutes;
    if (minutes > 0) lifetimePlayed++;
    const rtime = g.rtime_last_played;
    gamesLifetime[appid] = {
      appid,
      name: nameOverrides[appid] ?? g.name ?? `App ${appid}`,
      img_icon_url: g.img_icon_url ?? null,
      lifetime_minutes: minutes,
      last_played: rtime ? shanghaiDate(new Date(rtime * 1000)) : null,
      purchased_at: purchaseDates[String(appid)] ?? null,
      purchase_price: purchasePrices[String(appid)] ?? null,
    };
  }

  // 「中文名覆盖」= 译名映射实际生效的游戏款数（统计确立在本命名字典上，而非 daily 里的出现次数）
  const overwritten = Object.entries(gamesLifetime).filter(
    ([appid, g]) => nameOverrides[appid] && g.name === nameOverrides[appid],
  ).length;

  const { longest, current } = computeStreaks(allDays);

  // 本周（周一起算，Asia/Shanghai）
  const today = shanghaiDate();
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0=周日
  const mondayOffset = (dow + 6) % 7;
  const weekStart = addDays(today, -mondayOffset);
  let weekMinutes = 0;
  for (const d of dates) {
    if (d >= weekStart && d <= today) weekMinutes += allDays[d].total_minutes ?? 0;
  }

  const activeDays = dates.filter((d) => (allDays[d].total_minutes ?? 0) > 0).length;
  const playedGames = Object.values(gamesIndex).filter((g) => g.total_minutes > 0).length;

  // 先算成就摘要与全解锁列表：要写进 meta.ach_stats / meta.ach_perfect（首屏用），
  // 所以得早于 meta 落盘
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { stats: achStats, perfect: achPerfect } = buildAchievementsDoc(nameOverrides) ?? { stats: null, perfect: [] };

  const meta = {
    schema: 2,
    tz: 'Asia/Shanghai',
    unit: 'minute',
    generated_at: utcISO(),
    generated_at_local: today,
    tracking_since: dates[0] ?? null,
    last_snapshot_date: snapMeta.date ?? null,
    steamid_hash: snapMeta.hash ?? null,
    months: monthFiles.map((f) => f.replace('.json', '')),
    // 成就摘要（2026-10-18 起）：前端首屏只读这里，不再为首屏一个百分比
    // 下载 285KB 的 achievements.json；明细按需加载
    ach_stats: achStats,
    // 「全部成就已解锁」的游戏 appid（2026-10-19 起）：主界面胶囊图要描一圈金光，
    // 但首屏不能为此下载明细，故构建期算好随 meta 下发
    ach_perfect: achPerfect,
    stats: {
      // 终身累计（截至最新快照日，Steam 服务器统计）
      lifetime_minutes: lifetimeMinutes,
      lifetime_hours: Math.round((lifetimeMinutes / 60) * 10) / 10,
      owned_games: Object.keys(snapGames).length,
      lifetime_played_games: lifetimePlayed,
      // 追踪期（差分）统计
      total_minutes: totalMinutes,
      total_hours: Math.round((totalMinutes / 60) * 10) / 10,
      tracked_days: dates.length,
      active_days: activeDays,
      current_streak: current,
      longest_streak: longest,
      week_minutes: weekMinutes,
      played_games: playedGames,
      best_day: bestDay,
    },
    games_index: gamesIndex,
    games_lifetime: gamesLifetime,
    // 只给「游戏库 → 时间轴」的补录（不进 daily，所以热力图/统计汇总不受影响）
    timeline_extra: timelineExtra,
    health: {
      gap_days: gapDays,
      low_confidence_days: lowConfidenceDays,
      manual_days: manualDays,
      shared_game_count: Object.values(snapMeta.games ?? {}).filter((g) => g.origin === 'recent').length,
      name_overrides: overwritten,
      last_error: null,
    },
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'meta.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8');

  log(`已生成 docs/data/meta.json（${dates.length} 天，${playedGames} 款追踪期游戏 / ${lifetimePlayed} 款终身有游玩）`);
  log(`终身累计 ${lifetimeMinutes} min（${meta.stats.lifetime_hours} h），追踪期累计 ${totalMinutes} min`);
  log('⚠ 校验：meta.json 中不含完整 steamid =', !JSON.stringify(meta).includes('7656119'));
  if (timelineExtra.length) log(`时间轴补录 ${timelineExtra.length} 条（仅时间轴展示，不进 daily）`);

  // 最后把首屏数据内联进 index.html（2026-10-18）：GitHub Pages 每个请求的
  // TTFB 要 320~580ms，为此让首屏少发 1~2 次请求比省几 KB 更值钱。
  // 单独拆成脚本是为了可以幂等重跑；这里自动串上，避免 CI 产出过期内联数据。
  /* 第 170 轮：内联失败改为中止构建。原实现只 log 警告继续，导致 CI 产出
     「数据文件是新的、HTML 内联却是旧的」的不一致页面（首屏展示过期数据）。
     内联是发布链路的一部分，失败必须让 build 非零退出、阻断发布。 */
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'build', 'inline-boot.mjs')], { stdio: 'inherit' });
  if (r.error || r.status !== 0) throw new Error(`inline-boot 失败：${r.error?.message ?? 'exit ' + r.status}`);

  // 第 162 轮：观影页首屏数据内联（与 index 同理，消除刷新时的空白等待）。
  // 独立脚本、幂等可重跑；CI 每次 build 自动串上，避免产出过期的内联数据。
  const rw = spawnSync(process.execPath, [path.join(__dirname, '..', 'build', 'inline-watch.mjs')], { stdio: 'inherit' });
  if (rw.error || rw.status !== 0) throw new Error(`inline-watch 失败：${rw.error?.message ?? 'exit ' + rw.status}`);

  // 第 93 轮：曾经在这里内联 style.css（脚本已于 2026-11-14 清理时删除，见 git 历史），**已回退**。
  // 原因：内联后 HTML 变成 42KB(gzip)，而外链时是 HTML 12.8KB + CSS 29.6KB **两个请求
  // 并行**。总字节几乎相同，但「并行拿两个」比「串行拿一个」更快 —— 线上六次取样中位
  // 全线变差：FCP 976ms（基线 772）、LCP 1736ms（基线 1300）、首行 2379ms（基线 1885）。
  // 该方案本身是对的，只是这个站点的场景不适用（需要时可从 git 历史取回）：
  // 本站 CSS 只有 29KB 且与 HTML 同域，并行成本本来就低）。
  // ⚠️ 若将来 CSS 涨到 100KB+ 或首屏必须靠它压 FCP，可重新评估。
  // const r2 = spawnSync(process.execPath, [path.join(__dirname, '..', 'legacy', 'inline-css.mjs')], { stdio: 'inherit' });
}

main();
