/* Steam 游戏时长统计 —— 零构建前端，仅依赖 ECharts CDN */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const ICON = (appid, hash) =>
    hash ? `https://media.steampowered.com/steamcommunity/public/images/apps/${appid}/${hash}.jpg` : null;
  // 游戏横幅大图：第 84 轮起本地化到 docs/img/covers/<appid>.webp
  // （scripts/fetch-covers.mjs 生成，460 宽 q78，53 张合计约 1MB）。
  // 保留 CDN 地址做兜底：新入库、还没跑过脚本的游戏仍能显示封面。
  const CAPSULE_CDN = (appid) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`;
  const CAPSULE = (appid) => `img/covers/${appid}.webp`;
  /* 第 93 轮：320 宽变体（scripts/cover-variants.mjs 生成，省约 47% 体积）。
     用 x 描述符而不是 w 描述符 —— 原图宽度不保证恒为 460（用户换过封面），
     而 x 描述符只表达「这是几倍图」，不依赖真实像素宽。
     榜单封面显示 130×60，所以 1x 拿 320、2x 拿原图刚好。 */
  const CAPSULE_SET = (appid) => `img/covers/${appid}-320.webp 1x, img/covers/${appid}.webp 2x`;

  /* 第 191 轮（用户）：全成就勋章墙的时长改为「获得全成就时」的大约时长（仅精确到 0.1h，仅供参考），
     并加全成就日期、按日期由近及远排列。游戏名已按用户要求从勋章下方移除。 */
  const PERFECT_AT = {
    '246420': { hours: 38.8, date: '2026.11.27' },   // 王国保卫战
    '105600': { hours: 102.6, date: '2026.09.09' },  // 泰拉瑞亚
    '990630': { hours: 6.2, date: '2026.04.07' },    // 最后的篝火
    '557600': { hours: 3.9, date: '2026.04.06' },    // 画中世界
    '646570': { hours: 347.4, date: '2026.04.05' },  // 杀戮尖塔
    '431960': { hours: 57.6, date: '2026.03.10' },   // Wallpaper Engine
    '733070': { hours: 35.5, date: '2025.12.04' },   // 数独宇宙
    '3167020': { hours: 68.2, date: '2025.11.27' },  // 逃离鸭科夫
  };

  /* 1x1 透明 GIF 占位（35 字节）：
     胶囊图在真正需要时才赋 src（见 observeCapsules）。用 data URI 而不是
     留空 src —— 空 src 会被解析成「当前页面 URL」，触发二次文档请求。 */
  const BLANK_GIF =
    'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

  /* 胶囊图懒加载观察器：单例复用，列表重渲染时把新节点重新登记。
     rootMargin 200px 让图在滚到前半屏开外就开始下载，用户不会看到空框。
     不支持 IntersectionObserver 的旧浏览器 → 直接全部加载（等价旧行为）。 */
  let capsuleIO = null;
  const capsuleSeen = new WeakSet();

  function hydrateCapsule(img) {
    if (capsuleSeen.has(img)) return;
    capsuleSeen.add(img);
    // 第 93 轮：先用 srcset 让浏览器按 DPR 选（1x 拿 320 变体、2x 拿原图），
    // 再设 src 作为最老浏览器的兜底。注意 srcset 必须先于 src 设，
    // 否则部分浏览器会先把 1x 的那张下载下来再被 srcset 覆盖。
    const set = img.dataset.srcset;
    if (set) {
      img.srcset = set;
      delete img.dataset.srcset;
    }
    const src = img.dataset.src;
    if (src) {
      img.src = src;
      delete img.dataset.src;
    }
  }

  function observeCapsules(root) {
    const imgs = root ? root.querySelectorAll('img.rank-capsule[data-src]') : [];
    if (!imgs.length) return;
    if (!('IntersectionObserver' in window)) {
      imgs.forEach(hydrateCapsule);
      return;
    }
    if (!capsuleIO) {
      capsuleIO = new IntersectionObserver(
        (entries, obs) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            hydrateCapsule(e.target);
            obs.unobserve(e.target); // 赋过 src 就不再观察，避免重复回调
          }
        },
        { rootMargin: '200px 0px' } // 上下都提前，滚动方向无关
      );
    }
    imgs.forEach((img) => capsuleIO.observe(img));
  }

  const state = {
    meta: null,       // 站点 meta（唯一一份：2026-10-21 起不再有"按回看日期反推"的派生快照）
    ach: null,        // 成就数据：首屏只有 stats（轻量摘要），明细按需加载后才有 games
    achReady: false,  // 成就**明细**（games / achievements）是否已加载
    achLoading: null, // 明细加载中的 Promise（并发去重）
    achFilter: null,  // 成就页游戏筛选
    achGames: new Map(),      // 第 272 轮：按 appid 单独拉取的成就缓存（单游戏抽屉用）
    achGameLoading: new Map(), // 同 appid 并发去重
    days: new Map(),  // 'YYYY-MM-DD' -> day（全量；日历二级界面按日期直接取用）
    allDates: [],     // 有记录的日期索引（升序）
    view: 'lifetime',
    drill: { year: null, sel: null }, // 点阵状态：year = 显示的年份；sel = 点开的那一天
    heroAppid: null,  // 悬停中的游戏（背景底纹用），null = 恢复默认底
    hxTipDate: null,  // 热力图气泡当前指向的日期（同格去重，避免重复重排）
    vt: null,         // 正在跑的 ViewTransition（Chromium 不允许叠第二个）
  };

  // ---------- utils ----------
  function hm(m) {
    const n = Math.round(Number(m) || 0);
    if (n <= 0) return '0 min';
    if (n < 60) return `${n} min`;
    const h = Math.floor(n / 60);
    const r = n % 60;
    return r === 0 ? `${h} h` : `${h} h ${r} min`;
  }
  /* 第 179 轮（用户）：主卡数字改大字号排版 —— 小时数字大、分钟数字小、无区隔逗号
     （参考 v2c-hero：「1464h 21min」，不是「1,464 h 21 min」）。返回 HTML 结构
     （.lv-h / .lv-m / .lv-u），由 countUp 的 asHTML 模式写入；榜单行的 hm 不变。 */
  function hmHero(m) {
    const n = Math.round(Number(m) || 0);
    if (n <= 0) return '<b class="lv-h">0</b><span class="lv-u">min</span>';
    if (n < 60) return `<b class="lv-h">${n}</b><span class="lv-u">min</span>`;
    const h = Math.floor(n / 60);
    const r = n % 60;
    return `<b class="lv-h">${h}</b><span class="lv-u">h</span>` +
      (r > 0 ? `<b class="lv-m">${r}</b><span class="lv-u">min</span>` : '');
  }
  const ymd = (d) => (d instanceof Date ? d : new Date(d)).toISOString().slice(0, 10);
  function addDaysStr(dateStr, n) {
    const d = new Date(`${dateStr}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function eachDate(start, end) {
    const out = [];
    for (let d = start; d <= end; d = addDaysStr(d, 1)) out.push(d);
    return out;
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  /* 数据请求（2026-10-18 首屏优化重写）
     原实现 `fetch(url, { cache: 'no-store' })` —— 每次刷新都绕过 HTTP 缓存重新下载，
     而 GitHub Pages 本身给了 `Cache-Control: max-age=600` + ETag，等于把服务端缓存
     权限主动放弃了。实测 achievements.json(285KB) 冷启动 13.6s、即使热连接 0.94s，
     每次刷新都要重付这笔钱。
     现在：默认走浏览器 HTTP 缓存（命中则 0 字节），过期后由 ETag 协商（304 极快）。
     数据每天 23:30 更新一次，10 分钟的新鲜度完全够用；需要绝对新鲜时用 Ctrl+F5，
     或在 URL 上加时间戳（见 metaVersion）。 */
  async function jget(url, tries = 3) {
    let lastErr;
    for (let i = 0; i < tries; i++) {
      try {
        const r = await fetch(url, { cache: 'default' }); // 交给 HTTP 缓存 + ETag 协商
        if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
        return await r.json();
      } catch (e) {
        lastErr = e;
        // 失败重试：900ms/1800ms 递增退避。首屏关键请求只试 1 次（tries=1），
        // 避免一个慢请求把整个首屏拖到秒级；非关键资源再重试。
        if (i < tries - 1) await new Promise((res) => setTimeout(res, 900 * (i + 1)));
      }
    }
    throw lastErr;
  }

  /* ---------- 骨架屏（2026-10-18 首屏优化）----------
     用户反馈"每次刷新都先长时间停在加载画面"——数据到位前页面是一张全是「—」的
     空白卡片 + 空列表框，观感上像卡死。骨架屏用与真实内容同形状的浅色块占位，
     让等待有明确的"正在来"的信号；配合增量渲染，概览卡与列表可以先各自到位。 */
  function rankSkeleton(n = 8) {
    return Array.from({ length: n }, () =>
      '<div class="sk-row">' +
      '<span class="sk-block sk-no"></span>' +
      '<span class="sk-block sk-cap"></span>' +
      '<span class="sk-block sk-line"></span>' +
      '<span class="sk-block sk-bar"></span>' +
      '<span class="sk-block sk-min"></span>' +
      '<span class="sk-block sk-date"></span>' +
      '</div>'
    ).join('');
  }
  function achSkeleton(n = 6) {
    return Array.from({ length: n }, () =>
      '<div class="sk-row" style="grid-template-columns:40px 1fr 120px">' +
      '<span class="sk-block" style="width:40px;height:40px;border-radius:8px"></span>' +
      '<span class="sk-block sk-line"></span>' +
      '<span class="sk-block sk-date"></span>' +
      '</div>'
    ).join('');
  }
  /** 首屏骨架（兜底）：骨架已由 index.html 静态预置，随首个字节即显示，
   *  不必等本脚本下载执行。这里只处理"HTML 版本较旧、没有预置骨架"的情况
   *  （例如用户缓存了旧 HTML），保证任何情况下都不会露出空白框。 */
  function paintSkeletons() {
    const lt = $('lt-list');
    if (lt && !lt.querySelector('.sk-row') && !lt.querySelector('.rank-item')) {
      lt.innerHTML = rankSkeleton(8);
    }
    ['c-lifetime'].forEach((id) => {
      const el = $(id);
      if (el && el.textContent.trim() === '—') el.classList.add('sk-value');
    });
  }
  function clearCardSkeleton() {
    ['c-lifetime'].forEach((id) => {
      $(id)?.classList.remove('sk-value');
    });
  }

  /** 致命错误兜底：给出可见提示与重试按钮，避免页面无声空白 */
  function showFatal(msg) {
    clearCardSkeleton(); // 出错时不留下一直闪的骨架块
    document.querySelectorAll('.view').forEach((v) => (v.style.display = 'none'));
    if (document.querySelector('.load-error')) return;
    const el = document.createElement('div');
    el.className = 'load-error';
    el.innerHTML =
      `<p><strong>⚠ ${msg}</strong></p>` +
      '<p class="load-error-sub">可能是网络波动，或站点正在重新部署（刚推送过更新）。</p>' +
      '<button class="btn" id="btn-reload">重新加载</button>';
    /* 第 170 轮：按钮可能没插进去（.cards 不存在时 insertAdjacentElement 不执行），
       原来直接 $('btn-reload').addEventListener 会在错误处理路径二次抛错 → 真白屏。 */
    const host = document.querySelector('.cards');
    if (host) {
      host.insertAdjacentElement('afterend', el);
      el.querySelector('#btn-reload')?.addEventListener('click', () => location.reload());
    } else {
      // 连 .cards 都没有（旧缓存 HTML）：直接塞进 body，保证错误信息至少可见
      document.body?.appendChild(el);
      el.querySelector('#btn-reload')?.addEventListener('click', () => location.reload());
    }
  }

  // ---------- 主题（第 242 轮：首页固定暖阳米单主题）----------
  /* 用户放弃影院黑，主题切换与液体揭示动画整套移除：
     首页 data-theme 由 <head> 内联脚本写死 cream，不再有 cinema / 随天色切换 / 按钮切换。
     paintRankColors / rankColor 保留（固定 cream 后自动走浅色档）。
     观影页 watch.html 是独立的纯暗色界面，其配色不受本文件影响。 */

  /* ---------- load ----------
     2026-10-18 首屏优化（两轮）：
     第一轮解决了「串行 + no-store + 285KB 进关键路径」；
     第二轮发现真正的成本是 **GitHub Pages 的 TTFB**：连接复用后每个请求仍要
     排 320~580ms 才回第一个字节，而文件本身只有几 KB。所以"减少请求数"比
     "减小体积"更值钱。于是：
       ① meta + 当月的 daily **合成一个请求**（原 2 个 → 1 个，省一次排队）；
       ② 构建期把这份合并数据**内联进 index.html**（window.__BOOT），
          首屏连这 1 个请求都不用发——DOM 解析完数据就在手上了；
       ③ 内联数据带日期戳，过期（跨天/换了快照）则自动回退到 fetch，
          保证数据永远是新的；
       ④ 月份数据若有多个，第一个进内联，其余仍并行拉取。
     兜底：没有内联数据（例如老页面缓存、构建未运行）时走原来的 fetch 路径。 */
  const BOOT_MAX_AGE_H = 36; // 内联数据的最长可用时长（小时）；采集每天 23:30 跑一次

  function bootDataIsFresh(b) {
    if (!b || !b.generated_at) return false;
    const t = Date.parse(b.generated_at);
    if (!Number.isFinite(t)) return false;
    return Date.now() - t < BOOT_MAX_AGE_H * 3600 * 1000;
  }

  async function load() {
    const boot = window.__BOOT;
    let monthData = null;

    if (bootDataIsFresh(boot)) {
      // 快路径：内联数据即可用，零网络请求
      state.meta = boot.meta;
      monthData = boot.daily; // { '2026-10': {...} }
    } else {
      try {
        state.meta = await jget('data/meta.json', 1); // 首屏关键：快速失败，交给 showFatal
      } catch (e) {
        showFatal('数据加载失败');
        return false;
      }
    }

    // 月份数据：内联里已带的直接用，缺的并行补拉
    const months = state.meta.months ?? [];
    if (monthData) {
      for (const m of months) {
        const d = monthData[m];
        if (d) for (const [date, day] of Object.entries(d.days ?? {})) state.days.set(date, day);
      }
    }
    const missing = months.filter((m) => !monthData || !monthData[m]);
    if (missing.length) {
      const results = await Promise.allSettled(missing.map((m) => jget(`data/daily/${m}.json`, 2)));
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') {
          for (const [date, day] of Object.entries(r.value.days ?? {})) state.days.set(date, day);
        } else {
          console.warn('月份加载失败', missing[i], r.reason);
        }
      });
    }
    state.allDates = [...state.days.keys()].sort();

    // 成就摘要（轻量）：优先用 meta 里 CI 同步过来的 ach_stats，
    // 这样概览卡立刻有值，不必等 285KB 的明细文件。
    const s = state.meta.ach_stats;
    if (s && Number(s.total) > 0) {
      state.ach = { stats: s }; // 只有 stats，games 待 ensureAchDetail 补齐
    }
    return true;
  }

  /* 成就**明细**按需加载（进入「成就」视图时才调用）。
     - 并发去重：同一时刻多次调用只发一个请求
     - 失败静默降级：成就页显示"尚未采集"文案，不影响其余页面
     - 旧快照无 meta.ach_stats 时，这里也顺手兜底填充 stats */
  function ensureAchDetail() {
    if (state.achReady) return Promise.resolve(state.ach);
    if (state.achLoading) return state.achLoading;
    state.achLoading = (async () => {
      try {
        const ach = await jget('data/achievements.json', 2);
        if (ach && ach.ready && ach.stats?.total > 0) {
          state.achReady = true;
          state.ach = ach;
        }
      } catch (e) {
        console.warn('成就明细加载失败（每日采集任务自明日开始产出）', e);
      } finally {
        state.achLoading = null;
      }
      return state.ach;
    })();
    return state.achLoading;
  }

  /* 第 272 轮：单游戏抽屉按 appid 拉成就明细（data/achievements/{appid}.json，几 KB~几十 KB），
     不再为一个游戏下载整包 400KB；老快照没有拆分文件时回退整包 ensureAchDetail。 */
  function ensureAchGame(appid) {
    const key = String(appid);
    if (state.achGames.has(key)) return Promise.resolve(state.achGames.get(key));
    if (state.achGameLoading.has(key)) return state.achGameLoading.get(key);
    const p = (async () => {
      try {
        const rec = await jget(`data/achievements/${key}.json`, 2);
        if (rec && (Array.isArray(rec.achievements) || rec.total != null)) {
          state.achGames.set(key, rec);
          return rec;
        }
      } catch (e) {
        // 404 / 老快照：退回整包
      }
      await ensureAchDetail();
      const rec = state.ach?.games?.[key] ?? null;
      if (rec) state.achGames.set(key, rec);
      return rec;
    })();
    const track = p.finally(() => { state.achGameLoading.delete(key); });
    state.achGameLoading.set(key, track);
    return p;
  }

  // ---------- 概览卡片 ----------
  function lastNDaysTotal(n) {
    if (!state.allDates.length) return { minutes: 0, start: null, end: null };
    const end = state.allDates[state.allDates.length - 1];
    const start = addDaysStr(end, -(n - 1));
    let minutes = 0;
    for (const d of eachDate(start, end)) minutes += state.days.get(d)?.total_minutes ?? 0;
    return { minutes, start, end };
  }

  /* 第 183 轮（用户）：四张小卡统一「金色大数字 + 白色小字」结构化排版。
     第 186 轮（用户）：次级数字（58、55）拆出 .cv-mid 中号档，与主卡分钟数字同大小；
     min/h/%/ 日期等单位保持 .cv-small 小字不变。 */
  const cvBig = (big, small) => `<b class="cv-big">${big}</b><span class="cv-small">${small}</span>`;
  const cvMid = (big, pre, mid, post) =>
    `<b class="cv-big">${big}</b><span class="cv-small">${pre}</span><b class="cv-mid">${mid}</b><span class="cv-small">${post}</span>`;
  function cvHM(m) { // 小卡时长：27（大）+「 h 」（小，27 与 h 之间留空格）+ 58（中）+「 min」（小）
    const n = Math.round(Number(m) || 0);
    if (n <= 0) return cvBig('0', ' min');
    if (n < 60) return cvBig(n, ' min');
    const h = Math.floor(n / 60);
    const r = n % 60;
    return r === 0 ? cvBig(h, ' h') : cvMid(h, ' h ', r, ' min');
  }
  /* 第 172 轮：「数据」卡显示**数据最后更新时间**（meta.generated_at，UTC ISO），
     按北京时间（UTC+8）转成。第 183 轮（用户）：时间与日期调换位置，时间在前。
     第 187 轮（用户）：日期升 .cv-mid（与主卡分钟同大小 22px）。
     第 188 轮（用户）：时间改「09 : 01」——冒号两侧各留一个空格（英文冒号）。 */
  function fmtDataStampHTML(iso) {
    if (!iso) return '等待采集';
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return '等待采集';
    const d = new Date(t + 8 * 3600 * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return cvMid(`${p(d.getUTCHours())} : ${p(d.getUTCMinutes())}`, ' ', `${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`, '');
  }

  /* 第 179 轮：主卡的 30 天走势已按用户要求删除（连同 spark SVG / 快照字段），
     统计区只留「标签 + 数字」。 */

  function renderCards() {
    const s = state.meta.stats ?? {};
    const asOf = state.meta.last_snapshot_date;
    clearCardSkeleton(); // 有值了就把占位块撤掉（HTML 里预置的 sk-value 类）

    // 第 253 轮：四张统计卡废除，首页只留超大总游玩时长（hmHero 结构化大数字）
    countUp($('c-lifetime'), s.lifetime_minutes ?? 0, hmHero, true, state.meta.generated_at);
    // 第 268 轮：总时长右侧近 12 周节奏柱状图
    renderWeeks();

    const dr = $('data-range');
    if (dr) {
      dr.textContent = asOf
        ? `数据截至 ${asOf}` + (state.meta.tracking_since ? ` · 每日记录自 ${state.meta.tracking_since}` : '')
        : '等待首次采集';
    }
  }

  /* 第 268 轮：主界面总时长右侧的近 12 周节奏柱状图。
     · 不显示标题/刻度/坐标轴，只有 12 根柱子（本周为最右一根，实心强调色）；
     · 口径与全站一致：周一为一周起点，周总时长 = 该周每日 total_minutes 之和
       （与点阵热力图、CSV 同口径，不含仅用于时间轴的历史补录）；
     · 悬停/键盘聚焦任意柱子 → 气泡显示当周游玩总时长与日期范围。 */
  function renderWeeks() {
    const box = $('lh-weeks');
    if (!box) return;
    if (!state.allDates.length) { box.hidden = true; box.innerHTML = ''; return; }
    const last = state.allDates[state.allDates.length - 1];
    const curWeek = weekStart(last);
    const items = [];
    for (let i = 11; i >= 0; i--) {
      const start = addDaysStr(curWeek, -7 * i);
      const end = addDaysStr(start, 6);
      let total = 0;
      for (let k = 0; k < 7; k++) total += state.days.get(addDaysStr(start, k))?.total_minutes ?? 0;
      items.push({ start, end, total });
    }
    const max = Math.max(...items.map((w) => w.total), 1);
    box.hidden = false;
    box.innerHTML = items.map((w, i) => {
      const zero = w.total <= 0;
      const h = zero ? 0 : Math.round((0.16 + 0.84 * w.total / max) * 100);
      const cls = 'lw-bar' + (i === items.length - 1 ? ' is-cur' : '') + (zero ? ' is-zero' : '');
      const range = `${w.start} ~ ${w.end}`;
      return `<button type="button" class="${cls}" data-total="${w.total}" data-start="${w.start}" data-end="${w.end}"` +
        (zero ? '' : ` style="--h:${h}%"`) +
        ` aria-label="${range}，游玩 ${hm(w.total)}"></button>`;
    }).join('') + '<div class="lw-tip" id="lw-tip" role="tooltip" hidden></div>';
  }

  /** 柱状图气泡：当周游玩总时长 + 日期范围；固定出现在柱图上方、水平跟随柱子 */
  function lwTipShow(bar) {
    const box = $('lh-weeks');
    const tip = $('lw-tip');
    if (!box || !tip || !bar) return;
    if (!tip.hidden && tip.dataset.start === bar.dataset.start) return;
    tip.dataset.start = bar.dataset.start;
    const total = Number(bar.dataset.total) || 0;
    tip.innerHTML = `<b>${hm(total)}</b><span>${bar.dataset.start.slice(5)} ~ ${bar.dataset.end.slice(5)}</span>`;
    tip.hidden = false;
    const r = bar.getBoundingClientRect();
    const rr = box.getBoundingClientRect();
    const x = Math.min(Math.max(r.left - rr.left + r.width / 2, 72), Math.max(72, rr.width - 72));
    tip.style.left = `${x.toFixed(1)}px`;
  }
  function lwTipHide() {
    const tip = $('lw-tip');
    if (tip) tip.hidden = true;
  }

  /* 第 148 轮：首屏快照。用户要的是“刷新只更新数字”，而不是整页先空再重建。
     每次渲染完成后把五张卡的最终文本与榜单 HTML 存进 sessionStorage；
     index.html 在 app.js 之前用内联脚本恢复，app.js 到位后再原地覆盖。
     这样即使 app.js / 数据要等几秒，页面也不会先变成空白。
     只用 sessionStorage：刷新保留，关标签页即清，不会把旧数据带到下次访问。 */
  const PAINT_KEY = 'index.paint.v1';
  function savePaintSnapshot() {
    try {
      const s = state.meta?.stats ?? {};
      const cards = [hmHero(s.lifetime_minutes ?? 0)]; // 第 253 轮：只剩超大总时长
      const list = $('lt-list');
      if (!list || list.querySelector('.sk-row')) return;
      sessionStorage.setItem(PAINT_KEY, JSON.stringify({ schema: 1, cards, list: list.innerHTML }));
    } catch (e) { /* 隐私模式 / 配额满：静默降级，不影响页面 */ }
  }

  // ---------- ① 游戏累计 ----------
  /** 追踪期内每款游戏的近期时长（近 N 天），用于「在玩」标记与最近游玩页 */
  function recentMinutesByApp(windowDays) {
    const map = new Map();
    if (!state.allDates.length) return map;
    const end = state.allDates[state.allDates.length - 1];
    const start = addDaysStr(end, -(windowDays - 1));
    for (const d of eachDate(start, end)) {
      for (const g of state.days.get(d)?.games ?? []) {
        map.set(g.appid, (map.get(g.appid) ?? 0) + g.minutes);
      }
    }
    return map;
  }

  /* 第 203 轮（用户：「只做第三项的色阶切换」）：颜色不再按名次发固定色，
     改为编码「近 14 天活跃度」—— 条长说累计，颜色说最近，两个维度不再冗余。

     旧实现 topPalette 按名次取色（#ff9243 / #33a1ff / …），颜色纯属装饰，
     而且第 11 名之后干脆没有颜色，等于前十名随机挂了十个色块。

     现在改为连续色阶 t ∈ [0,1]：0 = 近两周没碰，1 = 近两周最活跃。

     色相刻意走「蓝紫 → 品红 → 橙」绕远的那半圈（212° → 386°），避开发绿的那一段：
     绿色在这套暖色系里最扎眼，且「活跃 = 绿」也不合直觉。
     色温方向统一成「越活跃越暖」，与面板的暖阳底同向。 */
  const RANK_WINDOW = 14;

  /** 归一：距上次游玩的**天数**，对数压缩。
   *  实测 39 款已玩游戏的分布是「≤7 天 6 款 / 8-30 天 1 款 / 91-365 天 25 款 / >365 天 7 款」，
   *  线性映射会把那 25 款压成同一个点；对数能把半年到两年这一段撑开。
   *  last_played 缺失（从未记录）→ 0，落在最冷端。 */
  function rankT(daysAgo, maxDays) {
    if (daysAgo == null || !maxDays) return 0;
    const t = 1 - Math.log1p(Math.max(0, daysAgo)) / Math.log1p(maxDays);
    return Math.max(0, Math.min(1, t));
  }

  /** 色阶取样：第 242 轮首页固定暖阳米单主题，色阶只用浅色档（白底上压明度才不刺眼）。
   *  原 dark 深色档随影院黑一并移除（观影页独立，不走本文件）。 */
  function rankColor(t) {
    const hue = 212 + t * 174;
    const sat = 14 + t * 58;
    const lit = 66 - t * 15;
    return `hsl(${hue.toFixed(0)} ${sat.toFixed(0)}% ${lit.toFixed(0)}%)`;
  }

  /** 按 data-t 重刷条色（渲染后调一次，给榜单条上浅色档色阶）。 */
  function paintRankColors() {
    document.querySelectorAll('.rank-bar > span[data-t]').forEach((el) => {
      el.style.backgroundColor = rankColor(Number(el.dataset.t) || 0);
    });
  }

  const barStyle = (pct) => `width:${pct}%`;
  /* 榜单行序号的头三枚奖牌类名（第 203 轮把 noCls 从旧调色板块里挪出来，
     它和配色无关，只是给 .rank-no 加 r1/r2/r3） */
  const noCls = (i) => (i < 3 ? ` r${i + 1}` : '');

  /* 「最近游玩」首行日期上方的「游玩日历」入口图标 —— **第 87 轮已删除**：
     它负责的「点日期看当天玩了哪些游戏、各多久」已并入「游戏时长」下钻里的
     月历热力图（点格子打开当日明细浮层），所以这个绝对定位的小按钮、它的
     CSS（.cal-icon-btn / --cal-lift 那一套对位算法）与 #recent-list 的点击委托
     一并删干净了。累计榜与最近榜现在都不再有任何「行内图标」。 */

  function renderLifetime() {
    const box = $('lt-list');
    const lifetime = Object.values(state.meta.games_lifetime ?? {});
    if (!lifetime.length) {
      box.innerHTML = '<p class="empty">暂无游戏数据。首次快照采集完成后即会显示。</p>';
      return;
    }
    const recent = recentMinutesByApp(14);
    const list = lifetime.slice().sort((a, b) => b.lifetime_minutes - a.lifetime_minutes);
    // 0 时长的「从未游玩」游戏不参与竞争，收进折叠区，避免占据半屏视觉空间
    const played = list.filter((g) => g.lifetime_minutes > 0);
    const idle = list.filter((g) => g.lifetime_minutes === 0);

    const max = Math.max(...played.map((g) => g.lifetime_minutes), 1);
    const totalShown = played.reduce((a, g) => a + g.lifetime_minutes, 0);
    /* 色阶的归一基准：已玩游戏里「距上次游玩最久」的天数。
       注意 getTime 用 UTC 零点对齐，避免时区把 1 天算成 0 天。 */
    const snapMs = Date.parse(`${state.meta?.last_snapshot_date}T00:00:00Z`);
    const daysAgoOf = (g) => {
      if (!g.last_played) return null;
      const ms = Date.parse(`${g.last_played}T00:00:00Z`);
      if (!Number.isFinite(ms) || !Number.isFinite(snapMs)) return null;
      return Math.max(0, Math.round((snapMs - ms) / 86400000));
    };
    const maxDays = Math.max(1, ...played.map((g) => daysAgoOf(g) ?? 0));
    // 全成就解锁集合只算一次，供所有行复用（不在每行里重建 Set）
    const perfect = perfectGameSet();

    const rowHtml = (g, i) => {
      const icon = ICON(g.appid, g.img_icon_url);
      const pct = Math.max(g.lifetime_minutes > 0 ? 1.5 : 0, (g.lifetime_minutes / max) * 100);
      const playing = (recent.get(g.appid) ?? 0) > 0;
      /* 2026-11-03（第 102 轮回退后）：日期下面那行相对时间（「9 天前」）已按用户要求删除。
         原来的 daysAgoOf / relDay 两个函数与 .rank-last 的 data-rel 属性一并移除，
         CSS 侧的 .rank-last[data-rel]::after 也删了 —— 日期恢复成单行纯日期。 */
      // 2026-10-20：累计榜已不再挂载日历入口（该入口收敛到「最近游玩」，
      // 见 CAL_ICON_BTN 处注释）。这里与其它行结构完全一致 —— .rank-last 里
      // 只有日期文字，没有多余按钮节点，也不会因缺少绝对定位子元素而改变高度。
      const lastHtml = g.last_played
        ? `<span class="rank-last">${g.last_played}</span>`
        : '<span class="rank-last">—</span>';
      // 胶囊图按需加载（2026-10-18 首屏优化）：原生 loading="lazy" 的判定时机
      // 在各浏览器/无头环境下差异很大——实测 53 行会一次性发起 53 个 Steam CDN
      // 请求，首屏带宽被远端的列表图抢走，反而拖慢首屏那几张关键图。
      // 这里改为「占位透明 GIF + IntersectionObserver 临近视口才赋 src」：
      // 首屏可见的几行由观察器立刻接管（rootMargin 提前 200px 预热），
      // 屏幕外的行在滚动到附近前完全零请求。首行额外走高优先级，让焦点图先到。
      const eager = i === 0;
      // 全部成就已解锁 → 给整个 wrap 加 .is-perfect，内嵌的「多色流动渐变环」就此显形
      // （见 style.css .rank-capsule-wrap / .ring-*）。img 自身不加任何类，
      // 宽高与 object-fit 保持原样，网格列宽、行高、序号位置全不受影响。
      const isPerfect = perfect.has(String(g.appid));
      /* 第 202 轮：已游玩的行成为「档案抽屉」的入口。
         只给有游玩记录的行加 role/tabindex —— 未启动的 0 游戏不开抽屉，
         否则 55 行里会混进一批点了只显示 0 的空壳，且键盘要 Tab 过更多行。 */
      const clickable = g.lifetime_minutes > 0;
      /* 第 203 轮：条色不再是按名次的固定色，改为「近 14 天活跃度」色阶。
         data-t 存归一值，渲染后由 paintRankColors() 按当前主题上色。 */
      const daysAgo = daysAgoOf(g);
      const t = rankT(daysAgo, maxDays);
      return `<div class="rank-item${g.lifetime_minutes === 0 ? ' zero' : ''}" data-appid="${g.appid}"${clickable ? ' role="button" tabindex="0"' : ''}>
          <span class="rank-no${noCls(i)}">${i + 1}</span>
          ${capsuleHtml(g.appid, { perfect: isPerfect, eager, icon })}
          <span class="rank-name"><span class="rank-name-t">${escapeHtml(g.name)}</span>${playing ? '<span class="tag playing">在玩</span>' : ''}</span>
          <span class="rank-bar"><span data-t="${t.toFixed(3)}" title="${daysAgo == null ? '无游玩记录' : `上次 ${g.last_played} · ${daysAgo} 天前`}" style="${barStyle(pct)}"></span></span>
          <span class="rank-min">${hm(g.lifetime_minutes)}</span>
          ${lastHtml}
        </div>`;
    };

    let html = played.map((g, i) => rowHtml(g, i)).join('');
    if (idle.length) {
      html +=
        `<div class="idle-toggle" id="idle-toggle" role="button" tabindex="0" aria-expanded="false">` +
        `<span class="idle-caret">▸</span>` +
        `<span class="idle-label">展开 ${idle.length} 款未游玩的游戏</span>` +
        `</div>` +
        `<div id="idle-list" class="rank-list" hidden>${idle.map((g, i) => rowHtml(g, played.length + i)).join('')}</div>`;
    }
    html +=
      `<p class="list-foot">共 ${played.length} 款已游玩游戏 · 合计 ${hm(totalShown)}` +
      `　<span class="list-foot-dim">条长 = 累计时长 · 颜色 = 距上次游玩越久越冷</span>` +
      (idle.length ? `　<span class="list-foot-dim">另有 ${idle.length} 款从未启动</span>` : '') +
      `</p>`;

    box.innerHTML = html;
    paintRankColors();   // 第 203 轮：按当前主题给色阶上色（必须在 innerHTML 之后）
    observeCapsules(box); // 登记新渲染出的胶囊图（视口临近才真正下载）
    if (idle.length) bindIdleToggle(idle.length);
    fitRankRows();
    savePaintSnapshot(); // 第148轮：渲染完成即存首屏快照，下次刷新先恢复再更新
  }

  /* ---------- 首屏「恰好 N 款」：按视口反解榜单行高 ----------
     第 117 轮（用户：第 9 款的海报会露出边缘，要首屏完整展示 8 款、不出现第 9 款的碎片）：
     不写死行高，而是「让折线落在行与行之间」——
       ① 先试 8 行：行高 = (折线可用高度 − 7×行距) / 8；
       ② 行高落在观感带 [74, 100] 内 → 就是 8 行；
       ③ 屏幕偏高（8 行会胖到 >100）→ 多放几行，别让行高继续涨；
       ④ 屏幕偏矮（8 行会压到 <54）→ 少放几行，保证不切出半行。
     结果：任何视口高度下首屏都是**整行**，1920×900~960 这一档仍正好 8 款。 */
  /* ⚠️ pad 必须 ≤ gap：这样「最后一行底 + gap」才会落到折线以下，
     否则下一行会从折线上冒出一条几像素的边（正是用户截图里的问题）。
     第 117b 轮：gap 8 → 6（用户要求回退），pad 同步收到 4，留 2px 余量防亚像素舍入。 */
  const RANK_FIT = { rows: 8, gap: 6, min: 54, max: 100, pad: 4 };

  function fitRankRows() {
    const list = $('lt-list');
    if (!list || !list.querySelector('.rank-item, .sk-row')) return;
    /* 窄屏是「序号+封面占前两列、进度条换行」的两行式布局，撑高会散架 → 不参与 */
    if (window.matchMedia('(max-width: 860px)').matches || state.view !== 'lifetime') {
      list.style.removeProperty('--rank-row-h');
      return;
    }
    /* 度量基准必须是**第一行**的顶边：.rank-list 自己还有 18px 的 padding-top，
       拿容器顶边当基准会多算 18px，最后一行就被折线切掉一条边。 */
    const first = list.querySelector('.rank-item, .sk-row').getBoundingClientRect();
    /* 用文档坐标算，滚动到哪儿都不影响结果 */
    const topDoc = first.top + window.scrollY;
    const avail = window.innerHeight - topDoc - RANK_FIT.pad;
    if (!(avail > 0)) return;
    const { rows, gap, min, max } = RANK_FIT;
    let n = rows;
    let h = (avail - (n - 1) * gap) / n;
    if (h > max) {
      n = Math.max(rows, Math.round((avail + gap) / (max + gap)));
      h = (avail - (n - 1) * gap) / n;
    } else if (h < min) {
      n = Math.max(3, Math.floor((avail + gap) / (min + gap)));
      h = (avail - (n - 1) * gap) / n;
    }
    if (!(h > 0)) return;
    list.style.setProperty('--rank-row-h', `${h.toFixed(1)}px`);
  }

  /** 折叠区标题点击 / 回车均可展开与收起 */
  function bindIdleToggle(count) {
    const toggle = $('idle-toggle');
    const list = $('idle-list');
    const caret = toggle.querySelector('.idle-caret');
    const label = toggle.querySelector('.idle-label');
    const flip = () => {
      const willOpen = list.hidden;
      list.hidden = !willOpen;
      toggle.setAttribute('aria-expanded', String(willOpen));
      toggle.classList.toggle('open', willOpen);
      caret.textContent = willOpen ? '▾' : '▸';
      label.textContent = willOpen ? '收起未游玩的游戏' : `展开 ${count} 款未游玩的游戏`;
      // 展开时才把折叠区里的胶囊图登记进观察器：收起状态下不产生任何请求
      if (willOpen) observeCapsules(list);
    };
    toggle.addEventListener('click', flip);
    toggle.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        flip();
      }
    });
  }

  /* 「最近14天游玩记录」模块已整体删除（#recent-list 容器与其渲染逻辑）；
     近两周总时长仍由「最近游玩」概览卡展示，数据来源与口径不变。 */

  // ---------- ①c 二级界面（下钻）：按月热力图 ----------
  /** 2026-10-31 第 86 轮：原来的「累计柱状 + 每日折线」（ECharts，按需还要联网拉 ~1MB）
      整体换成**按月热力图**。用户要的是「哪几天玩得多」的强弱，不是精确曲线；
      顺带把 ECharts 这个最大的外部依赖从站点里彻底摘掉。 */

  /* ---------- 游玩热力图：一年点阵（2026-11-07 重做，参考「听歌统计」插件的点阵热力图） ----------
     形态：7 行（周一→周日）× N 列（每周一列，一年 53 列），**一个点 = 一天**。
     交互：悬停出气泡（日期 + 当天游玩时长），点击在点阵**下方**展开当天玩过的游戏与时长。
     数据：state.days ← docs/data/daily/YYYY-MM.json 的 days[date]：
           · total_minutes 决定点的深浅（四档，相对本年度峰值）与气泡主数值
           · games[] = [{appid, name, minutes, is_new}] 就是点击后那天的列表
           · 该日无对象 = 还没采集到（.lna 空心点），与「有记录但 0 分钟」区分开
     ⚠️ 与旧「两个月并排日历」是完全不同的 DOM（.hx-*）：旧套件里断言 .hc / .heat-mb /
        .heat-nav / .hm-title 的会失效 —— 第 111 轮起由 verify111 守新契约。 */

  /** 某天的总分钟数；返回 null = 那天没有记录
      （第 115 轮：删除「下钻单个游戏」后不再有「某款游戏那天玩了多久」的口径） */
  function minutesOn(date) {
    const day = state.days.get(date);
    return day ? day.total_minutes ?? 0 : null;
  }

  /* ---------- 统计口径（第 116 轮，用户：自 10.13 起缺数据的日子一律按 0 分钟补齐） ----------
     范围 = [meta.tracking_since, meta.last_snapshot_date]：
       · 范围内缺记录 → 明确按 0 分钟处理（.l0 灰点，可点，气泡「游玩时长：0 min」，当日列表「这天没有游玩记录」）
       · 范围外（开始统计之前 / 最新快照之后还没到的日子）→ 仍是 .lna「尚未记录」，不可点
     这样点阵里每个已统计日期都有确定的分钟数，口径统一，不会出现「空白格」被误读成漏采。 */
  function hxScope() {
    const since = state.meta?.tracking_since;
    const last = state.meta?.last_snapshot_date ?? state.allDates[state.allDates.length - 1];
    return since && last ? { since, last } : null;
  }

  /** 统计用分钟数：范围内缺记录补 0，范围外返回 null（未采集） */
  function hxMinutes(date) {
    const v = minutesOn(date);
    if (v !== null) return v;
    const sc = hxScope();
    return sc && date >= sc.since && date <= sc.last ? 0 : null;
  }

  /** 可选年份：首份数据年 ~ 最新数据年，外加今年 */
  function hxYears() {
    const ys = new Set();
    for (const d of state.allDates) {
      const y = Number(d.slice(0, 4));
      if (Number.isFinite(y)) ys.add(y);
    }
    ys.add(new Date().getFullYear());
    return [...ys].sort((a, b) => a - b);
  }

  /** 当前年份：state.drill.year 优先，否则落到最新数据所在年 */
  function hxYear() {
    const y = Number(state.drill.year);
    if (Number.isFinite(y) && y > 1970) return y;
    const last = state.allDates[state.allDates.length - 1];
    return last ? Number(last.slice(0, 4)) : new Date().getFullYear();
  }

  /** 周一 = 0 … 周日 = 6（原生 getUTCDay 里周日是 0） */
  const hxDowIndex = (ds) => (new Date(ds + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const hxDowName = (ds) => '一二三四五六日'[hxDowIndex(ds)];
  const hxDateLabel = (ds) =>
    `${ds.slice(0, 4)}年${Number(ds.slice(5, 7))}月${Number(ds.slice(8, 10))}日`;

  /** 气泡：日期 + 当天时长（未采集的日子写「尚未记录」） */
  function hxTipShow(cell) {
    const tip = $('hx-tip');
    const root = $('hx-root');
    if (!tip || !root || !cell) return;
    const ds = cell.dataset.date;
    /* 第 220 轮：同一格子里移动鼠标会反复触发 mouseover，每次都重写 innerHTML +
       两次 getBoundingClientRect（强制同步布局）。气泡可见且日期没变时直接跳过，
       和 setHero 的同值早退同一套路。重绘时 hxTipHide 会隐藏气泡，守卫自然失效。 */
    if (!tip.hidden && state.hxTipDate === ds) return;
    state.hxTipDate = ds;
    const min = hxMinutes(ds);
    tip.innerHTML =
      `<b>${hxDateLabel(ds)}</b><span>${min === null ? '尚未记录' : `游玩时长：${hm(min)}`}</span>`;
    tip.hidden = false;
    /* 位置：默认落在格子下方 9px；周五~周日那两行贴近面板底部，改成向上弹。
       左右各留 80px，避免贴边被裁。 */
    const r = cell.getBoundingClientRect();
    const rr = root.getBoundingClientRect();
    const row = hxDowIndex(ds);            // 周一 = 0 … 周日 = 6
    const up = row >= 5;
    tip.classList.toggle('is-up', up);
    const x = Math.min(Math.max(r.left - rr.left + r.width / 2, 80), Math.max(80, rr.width - 80));
    tip.style.left = `${x.toFixed(1)}px`;
    tip.style.top = `${(up ? r.top - rr.top - 9 : r.bottom - rr.top + 9).toFixed(1)}px`;
  }

  function hxTipHide() {
    const tip = $('hx-tip');
    if (tip) tip.hidden = true;
    state.hxTipDate = null;
  }

  /* 第 290 轮：桌面固定布局下，按左列剩余空间给当日明细设 max-height，
     让超出 2 款的游戏只在 .hx-day-list 内滚动，点阵/时间轴固定不动。
     第 293 轮：展开时数据卡让位隐藏，avail 直接按点阵下方整段空间算，
     下限 120px 保证至少完整容纳一行游戏（60px）加日期头。 */
  function hxDayFit() {
    const box = $('hx-day'), stack = document.querySelector('.rp-stack');
    if (!box || !stack) return;
    if (box.hidden || !window.matchMedia('(min-width: 1101px)').matches) {
      box.style.maxHeight = '';
      return;
    }
    /* 明细在 #rp-sec-heatmap 内，故「点阵区高度 = heatmap 高度 - 明细高度」恒定；
       不能直接用 stack.scrollHeight（overflow:hidden 时会被裁成 clientHeight）。 */
    const heat = document.querySelector('#rp-sec-heatmap');
    const boxH = box.getBoundingClientRect().height;
    const others = (heat ? heat.getBoundingClientRect().height : boxH) - boxH;
    const avail = Math.floor(stack.clientHeight - others - 8);
    box.style.maxHeight = Math.max(120, avail) + 'px';
  }

  /** 点阵下方：某一天的明细（点击格子后展开；再点同一天 = 收起）
      第 112 轮：图标与排版改成与主页榜单行一致的**横图胶囊**（复用 capsuleHtml），
      并铺满面板宽度（原来 max-width 880 让右侧空了一大块）。 */
  function renderHxDay() {
    const box = $('hx-day');
    if (!box) return;
    /* 第 118 轮（用户：切换日期时详情要平滑且布局稳定）：先记住旧高度，
       内容同步替换后再把容器高度从旧值过渡到新值，避免行数变化时整块突然抽高/塌陷。 */
    const oldH = box.hidden ? 0 : box.getBoundingClientRect().height;
    const ds = state.drill.sel;
    document.querySelector('.rp-stack')?.classList.toggle('is-day-open', !!ds);
    if (!ds) { box.hidden = true; box.innerHTML = ''; return; }

    const day = state.days.get(ds);
    const list = (day?.games ?? [])
      .slice()
      .sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0));
    const total = list.reduce((a, x) => a + (x.minutes ?? 0), 0);
    const maxMin = list.reduce((a, x) => Math.max(a, x.minutes ?? 0), 0);

    const rows = list.length
      ? list.map((x) => {
          const g = state.meta?.games_lifetime?.[x.appid];
          const w = maxMin > 0 ? Math.max(2, ((x.minutes ?? 0) / maxMin) * 100) : 0;
          return (
            `<div class="hx-row">` +
            /* 与主页榜单同一套胶囊：134×64 横图 + 全成就金环（这款若已全解锁会自动带上） */
            capsuleHtml(x.appid, { icon: g?.img_icon_url }) +
            `<span class="hx-nm">${escapeHtml(x.name ?? '')}${x.is_new ? '<i class="tag new">新</i>' : ''}</span>` +
            `<span class="hx-bar"><span style="width:${w.toFixed(1)}%"></span></span>` +
            `<span class="hx-tt">${hm(x.minutes ?? 0)}</span>` +
            `</div>`
          );
        }).join('')
      : `<p class="hx-none">${day || hxMinutes(ds) !== null ? '这天没有游玩记录。' : '这天还没有采集到数据。'}</p>`;

    box.innerHTML =
      `<div class="hx-day-head">` +
      `<b>${hxDateLabel(ds)}</b>` +
      `<span class="hx-dow-tag">周${hxDowName(ds)}</span>` +
      `<span class="hx-day-sum">${
        list.length ? `${list.length} 款 · 合计 ${hm(total)}` : '无游玩记录'
      }</span>` +
      `<button class="hx-day-x" id="hx-day-x" type="button" aria-label="收起当天明细">×</button>` +
      `</div>` +
      `<div class="hx-day-list">${rows}</div>`;
    box.hidden = false;
    /* 胶囊图走「占位 GIF + 观察器临近视口才赋 src」的懒加载（与主页榜单同一套），
       新插入的行必须重新挂一次，否则永远是透明占位块。 */
    observeCapsules(box);
    hxDayFit();

    /* 第 285 轮：展开/收起明细会改变左列高度，可能带出（或收掉）竖向滚动条，
       使 #hx-root 可用宽度变化；按当前容器宽度重算格子与列间距，消除横向滚动条。 */
    const geo = $('hx-root')?.dataset.geo;
    if (geo) {
      const [c, s] = geo.split('|').map(Number);
      if (c > 0) hxFit(c, s);
    }

    /* 切日期动画：内容上面已经同步换好，这里只补视觉过渡。
       - 容器高度 old→new 做 220ms 过渡，行数不同也不会瞬间弹动；
       - 列表淡入并上移 5px，让「换了日期」看得出来但不闪。
       尊重 prefers-reduced-motion；老浏览器没有 animate 时直接显示终态。 */
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof box.animate !== 'function') return;
    const newH = box.getBoundingClientRect().height;
    if (oldH > 0 && Math.abs(newH - oldH) > 1) {
      box.animate(
        [{ height: `${oldH.toFixed(1)}px` }, { height: `${newH.toFixed(1)}px` }],
        { duration: 220, easing: 'cubic-bezier(.2,.7,.3,1)' },
      );
    }
    const listEl = box.querySelector('.hx-day-list');
    if (listEl && typeof listEl.animate === 'function') {
      listEl.animate(
        [{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }],
        { duration: 220, easing: 'ease-out' },
      );
    }
  }

  /* ---------- 点阵几何：铺满面板宽度 + 月份之间留额外间隙 ----------
     第 112 轮：用户反馈「点阵右侧留白过多」，要求「加大月份之间的间隙、适当增大列间距」。
     做法：不再用固定的 --hx（12.4px），而是按容器实测宽度反解出「格子边长 / 列间距 /
     月份间隙」三个值，让 53 列 + 11 个月份间隙刚好铺满。列模板由 JS 拼成
     `var(--hx) … var(--hx-mgap) …`，月份边界处插入一个更窄的「间隙列」（7 个 .hx-mgap 占满一列）。
     窗口变化时只改这三个 CSS 变量，不重绘 DOM。 */
  function hxFit(cols, spaces) {
    const root = $('hx-root');
    if (!root) return;
    /* 第 258 轮：星期列已删，点阵可用全宽 */
    const W = Math.max(220, root.clientWidth);
    const total = cols + spaces;
    /* 第 112 轮（用户：加大月份间隙、增大列间距、减少右侧留白）：
       不让格子吃掉全部余量 —— 先按「间距 ≈ 0.65 倍格子」定出边长（7~14px），
       剩下的宽度全摊给列间距；这样既铺满，又不会变成一排大方块。 */
    /* 第 259 轮：拆成上下半年两段后列数减半，收紧间距系数并把上限提到 18px，
       让每格较全年单段显著放大（1440 下约 15px、390 下约 7.5px） */
    /* 第 285 轮：列间距收紧（0.45→0.30）、格子上限 18→24；展开当日明细后若左列出现
       竖向滚动条，renderHxDay 会按新宽度重算本函数，避免旧宽度顶出横向滚动条。
       第 287 轮：用户反馈点偏大，间距系数 0.30→0.55 缩小格子边长；
       第 288 轮：按用户要求再调到 0.75；第 289 轮：0.75→0.80
       （1440 约 11.8px、1080 约 17.8px），点阵仍铺满容器、零横向溢出。 */
    const denom = cols + 0.7 * spaces + 0.80 * (total - 1);
    const c = Math.max(4, Math.min(24, W / denom));
    const usedByDots = c * cols + 0.7 * c * spaces;
    const gap = Math.max(2, (W - usedByDots) / (total - 1));
    const mgap = c * 0.7;
    root.style.setProperty('--hx', c.toFixed(2) + 'px');
    root.style.setProperty('--hx-gap', gap.toFixed(2) + 'px');
    root.style.setProperty('--hx-mgap', mgap.toFixed(2) + 'px');
    root.dataset.geo = `${cols}|${spaces}`;
  }

  /** 一年的点阵渲染（下钻某款游戏时，点的深浅换成那款游戏当天的分钟数） */
  function renderDrill() {
    hxTipHide();   // 重绘会移动格子，气泡留着会指向错误位置
    const root = $('hx-root');
    if (!root || !$('hx-grid-1') || !$('hx-grid-2')) return;

    const year = hxYear();
    const jan1 = `${year}-01-01`;
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const daysInYear = leap ? 366 : 365;
    const today = todayStr();
    const doyOf = (ds) => Math.round((Date.parse(ds + 'T12:00:00Z') - Date.parse(jan1 + 'T12:00:00Z')) / 86400000);

    /* ① 先扫一遍拿到峰值：四档深浅是「相对本年度峰值」，与插件一致 */
    const days = [];
    let peak = 0, active = 0, sum = 0, tracked = 0;
    for (let i = 0; i < daysInYear; i++) {
      const ds = addDaysStr(jan1, i);
      const min = hxMinutes(ds);
      if (min !== null) {
        tracked++;
        if (min > 0) { active++; sum += min; if (min > peak) peak = min; }
      }
      days.push({ ds, min });
    }

    /* ② 第 259 轮：点阵本身按上半年(1~6月) / 下半年(7~12月) 拆成两段独立
       7 行网格 —— 每段约 26 列而非全年 53 列，每个点因此放大约 60%。
       每段内仍按周排列、月份边界插间隙列，月份刻度对齐各自月份起点。 */
    let maxCols = 0, maxSpaces = 0;
    for (const [idx, mStart, mEnd] of [[1, 1, 6], [2, 7, 12]]) {
      const firstDate = `${year}-${String(mStart).padStart(2, '0')}-01`;
      const lastDate = new Date(Date.UTC(year, mEnd, 0)).toISOString().slice(0, 10);
      const doy0 = doyOf(firstDate), doy1 = doyOf(lastDate);
      const seg = days.slice(doy0, doy1 + 1);
      const segLead = hxDowIndex(firstDate);
      const segCols = Math.ceil((segLead + seg.length) / 7);

      const monthWeek = [];
      for (let m = mStart; m <= mEnd; m++) {
        const first = `${year}-${String(m).padStart(2, '0')}-01`;
        monthWeek.push({ m, week: Math.floor((segLead + doyOf(first) - doy0) / 7) });
      }
      const gaps = new Set(monthWeek.filter((x) => x.week > 0).map((x) => x.week));

      const tpl = [];
      const colOf = new Map();
      for (let w = 0; w < segCols; w++) {
        if (gaps.has(w)) tpl.push('var(--hx-mgap)');
        colOf.set(w, tpl.length + 1);
        tpl.push('var(--hx)');
      }
      const template = tpl.join(' ');

      const cells = [];
      const pushGapCol = () => { for (let k = 0; k < 7; k++) cells.push('<span class="hx-mgap"></span>'); };
      for (let k = 0; k < segLead; k++) cells.push('<span class="hx-pad"></span>');
      seg.forEach(({ ds, min }, i) => {
        const week = Math.floor((segLead + i) / 7);
        const prevWeek = i === 0 ? -1 : Math.floor((segLead + i - 1) / 7);
        if (week !== prevWeek && gaps.has(week)) pushGapCol();

        let lv;
        if (min === null) lv = 'na';
        else if (min <= 0) lv = 0;
        else {
          const r = peak > 0 ? min / peak : 0;
          lv = r <= 0.25 ? 1 : r <= 0.5 ? 2 : r <= 0.75 ? 3 : 4;
        }
        const cls = ['hx-c', 'l' + lv];
        if (ds === today) cls.push('is-today');
        if (ds === state.drill.sel) cls.push('is-sel');
        const live = min !== null;
        /* 第 283 轮：恢复点击下钻的可访问性语义（第 253 轮纯展示时摘掉） */
        const label = !live
          ? `${hxDateLabel(ds)}，尚未采集`
          : min > 0
            ? `${hxDateLabel(ds)}，当天 ${hm(min)}，查看当天游戏`
            : `${hxDateLabel(ds)}，当天没有游玩，仍可查看当天游戏`;
        cells.push(
          `<span class="${cls.join(' ')}" data-date="${ds}"` +
            (live ? ` role="button" tabindex="0"` : '') +
            ` aria-label="${escapeHtml(label)}"></span>`,
        );
      });
      while (cells.length % 7 !== 0) cells.push('<span class="hx-pad"></span>');

      const marks = [];
      let lastCol = -1;
      for (const { m, week } of monthWeek) {
        const col = colOf.get(Math.min(week, segCols - 1)) ?? 1;
        if (col <= lastCol) continue;
        lastCol = col;
        marks.push(`<span class="hx-ml" style="grid-column:${col}">${m}月</span>`);
      }

      const grid = $('hx-grid-' + idx), monthsBox = $('hx-months-' + idx);
      grid.style.gridTemplateColumns = template;
      grid.innerHTML = cells.join('');
      monthsBox.style.gridTemplateColumns = template;
      monthsBox.innerHTML = marks.join('');
      maxCols = Math.max(maxCols, segCols);
      maxSpaces = Math.max(maxSpaces, gaps.size);
    }

    /* ③ 两段共用同一套格子/间距变量，按实测宽度反解尺寸铺满 */
    hxFit(maxCols, maxSpaces);

    /* ⑦ 年份选择器（第 261 轮：概览文字「2026 年 · 70 天有记录 · …」按用户要求删除） */
    const sel = $('hx-year');
    if (sel) {
      const ys = hxYears();
      const key = ys.join(',');
      if (sel.dataset.years !== key) {
        sel.innerHTML = ys.map((y) => `<option value="${y}">${y} 年</option>`).join('');
        sel.dataset.years = key;
      }
      sel.value = String(year);
    }

    renderHxDay();
  }

  // ---------- ①d 成就详情 ----------
  /** 解锁时间戳 → Asia/Shanghai 日期 */
  const achDate = (ts) => {
    if (!ts) return null;
    return new Date(ts * 1000 + 8 * 3600 * 1000).toISOString().slice(0, 10);
  };

  /** Steam 全球完成率 → 显示文本：>=10% 取整，<10% 保留一位小数；无数据返回 null
   *  ⚠ 必须先拦 null/undefined/空串：Number(null) === 0、Number('') === 0，
   *  否则缺失值会被格式化成 "0.0%"，整列看起来像"完成率全为 0"。
   *  这里刻意返回 null 而非 "—"：调用方据此整段不渲染（保持原来的留白设计）。 */
  const achPctText = (p) => {
    if (p === null || p === undefined || p === '') return null;
    const n = Number(p);
    if (!Number.isFinite(n) || n < 0) return null;
    return n >= 10 ? `${Math.round(n)}%` : `${n.toFixed(1)}%`;
  };

  /* ---------- 高亮判定（2026-10-19）----------
     两条规则：
       ① 成就名：全球完成率**严格小于** 10% → 文字金色（.is-gold）
       ② 游戏胶囊图：全部成就已解锁 → 描一圈多色流动渐变（第 28 轮起，
          由原来的纯金 box-shadow 改为 .rank-capsule-wrap 内的 .ring-* 环层）
     判定集中在这里，阈值具名，避免条件散落各处。 */

  /** 稀有成就阈值：全球完成率严格小于该值即标金 */
  const ACH_RARE_PCT = 10;

  /** 成就名是否标金。
   *  边界：percent 为 null/undefined/空串（无数据）→ false，绝不参与比较
   *  （Number(null) === 0 会把它误判成 0% 而标金）；percent === 10 → false（不含等号）。 */
  const isRareAch = (p) => {
    if (p === null || p === undefined || p === '') return false;
    const n = Number(p);
    if (!Number.isFinite(n) || n < 0) return false;
    return n < ACH_RARE_PCT; // 严格小于
  };

  /** 一款游戏是否「全部成就已解锁」（胶囊图标金）。
   *  边界：total 必须 > 0 —— 0/0（无成就系统的游戏）与缺字段都不算全解锁，
   *  否则 0 === 0 会把一大批无成就游戏误判成已全解锁。 */
  const isAchComplete = (g) => {
    if (!g) return false;
    const total = Number(g.total);
    const unlocked = Number(g.unlocked);
    if (!Number.isFinite(total) || total <= 0) return false;
    if (!Number.isFinite(unlocked)) return false;
    return unlocked >= total;
  };

  /** 「全成就已解锁」游戏的 appid 集合（胶囊图标金用）。
   *  两条数据来源，优先前者：
   *   1) 已加载的成就明细 state.ach.games —— 打开过成就页后可用，最精确；
   *   2) meta.ach_perfect —— 构建期算好随 meta 下发（已内联进首屏），
   *      首屏明细尚未加载时用它，避免为主界面一个边框去下载 285KB 明细。
   *  每次列表渲染只调用一次（结果传给行渲染函数），不在每行里重复建 Set。 */
  function perfectGameSet() {
    const out = new Set();
    const games = state.ach?.games;
    if (games && Object.keys(games).length) {
      for (const [appid, g] of Object.entries(games)) {
        if (isAchComplete(g)) out.add(String(appid));
      }
      return out;
    }
    for (const id of state.meta?.ach_perfect ?? []) out.add(String(id));
    return out;
  }

  /* 胶囊图 DOM（2026-10-19 第 28 轮）：外面套一层 .rank-capsule-wrap。
     为什么套：全成就的「多色流动渐变环」由多个绝对定位子元素组成，
     而 img 本身是 grid 的直接子项——直接在 img 上加 ::before/::after
     会让它变成 grid item、多占一列，整个列表错位。
     wrap 顶替 img 的位置与尺寸（130×60，窄屏 100×46），img 在里面铺满，
     环层 absolute 定位不参与布局。perfect=false 时只多一层 span，不渲染环。
     流光动画纯 CSS（style.css 的 .ring-a / .ring-b），无 JS 逐帧，无背景图、无滤镜图片。 */
  function capsuleHtml(appid, { perfect: isPerfect, eager, icon } = {}) {
    /* 环的结构（自下而上）：
         ring-backdrop  深色底衬（深色主题下托住浅色环）
         ring-glow      同色柔光（blur）
         ring-clip      裁切容器 overflow:hidden + 2px 内边距 → 只露出环带
           ring-b         流动层 B（90° 绿→绿，逆时针）
           ring-a         流动层 A（0° 黄→蓝，顺时针 + 呼吸）
       旋转层是比环大的正方形，超出环的部分被 ring-clip 裁掉，
       所以永远只会看到"一圈"，不会勾到封面上。 */
    const rings = isPerfect
      ? '<span class="ring ring-backdrop"></span>' +
        '<span class="ring ring-glow"></span>' +
        '<span class="ring ring-clip">' +
          '<span class="ring-base"></span>' +
          '<span class="ring-b"></span>' +
          '<span class="ring-a"></span>' +
        '</span>'
      : '';
    return `<span class="rank-capsule-wrap${isPerfect ? ' is-perfect' : ''}">` +
      `<img class="rank-capsule" data-src="${CAPSULE(appid)}" data-srcset="${CAPSULE_SET(appid)}" src="${BLANK_GIF}" alt=""` +
      `${eager ? ' loading="eager" fetchpriority="high"' : ''} decoding="async" width="130" height="60"` +
      ` onerror="this.removeAttribute('srcset');if(!this.dataset.fb){this.dataset.fb=1;this.src='${CAPSULE_CDN(appid)}'}else{this.onerror=null;this.classList.add('is-icon');this.src='${icon ?? ''}'}">` +
      `${rings}</span>`;
  }

  function buildAchSelect() {
    const sel = $('ach-game');
    if (!state.ach) {
      sel.innerHTML = '<option value="">全部游戏</option>';
      return;
    }
    // 按完成度降序排列，完成度相同的按解锁数降序
    const list = Object.values(state.ach.games ?? {}).sort(
      (x, y) => y.unlocked / (y.total || 1) - x.unlocked / (x.total || 1) || y.unlocked - x.unlocked,
    );
    sel.innerHTML =
      '<option value="">全部游戏</option>' +
      list.map((g) => `<option value="${g.appid}">${escapeHtml(g.name)}（${g.unlocked}/${g.total}）</option>`).join('');
  }

  function renderAch() {
    const box = $('ach-list');
    const hint = $('ach-hint');
    const stats = state.ach?.stats;

    if (!stats) {
      hint.textContent = '—';
      box.innerHTML =
        '<p class="empty">成就数据尚未采集。成就由每日 23:30（北京时间）的采集任务自动生成，\n        首次采集完成后即可在此查看。</p>';
      return;
    }

    // 摘要已就位但明细（285KB）还在路上：给「加载中」而不是误报「暂无成就」
    if (!state.achReady) {
      hint.textContent = `已解锁 ${stats.unlocked} / ${stats.total} 项 · 完成度 ${stats.pct}% · 覆盖 ${stats.games} 款游戏`;
      box.innerHTML = achSkeleton(6);
      return;
    }

    const appid = state.achFilter;
    const games = appid
      ? [state.ach.games?.[appid]].filter(Boolean)
      : Object.values(state.ach.games ?? {});

    // 展平后按完成日期由新到旧
    const rows = [];
    for (const g of games) {
      for (const a of g.achievements ?? []) rows.push({ ...a, game: g.name });
    }
    rows.sort((x, y) => (y.ts ?? 0) - (x.ts ?? 0));

    hint.textContent = appid
      ? `${games[0]?.name ?? ''} · 已解锁 ${games[0]?.unlocked ?? 0} / ${games[0]?.total ?? 0} 项`
      : `已解锁 ${stats.unlocked} / ${stats.total} 项 · 完成度 ${stats.pct}% · 覆盖 ${stats.games} 款游戏`;

    if (!rows.length) {
      box.innerHTML = '<p class="empty">该游戏暂无已解锁的成就。</p>';
      return;
    }

    box.innerHTML = rows
      .map((a) => {
        const d = achDate(a.ts);
        const p = achPctText(a.percent);
        // 稀有成就（全球完成率 < 10%）名称标金：仅加 class，不改结构与文案，
        // 布局零影响（.is-gold 只改颜色，不动字号字重）
        const rare = isRareAch(a.percent) ? ' is-gold' : '';
        return `<div class="ach-item">
          <img class="ach-icon" src="${a.icon ?? ''}" alt="" loading="lazy"
               onerror="this.onerror=null;this.replaceWith(Object.assign(document.createElement('span'),{className:'icon-ph ach-icon-ph'}))">
          <div class="ach-main">
            <div class="ach-name${rare}">${escapeHtml(a.name)}</div>
            <div class="ach-sub"><span class="ach-game">${escapeHtml(a.game)}</span>${a.desc ? ` · ${escapeHtml(a.desc)}` : ''}</div>
          </div>
          <span class="ach-meta">
            ${p ? `<span class="ach-pct">${p}</span>` : ''}
            <span class="ach-date">${d ?? '已解锁'}</span>
          </span>
        </div>`;
      })
      .join('');
  }

  // ---------- ①d 游戏时间轴（按周聚合，图标大小随时长） ----------
  /** 短时长格式：'12.3h' / '45min'（时间轴角标用，比 hm 紧凑） */
  function hoursShort(m) {
    const n = Math.round(Number(m) || 0);
    if (n <= 0) return '0';
    if (n < 60) return `${n}min`;
    const h = Math.round((n / 60) * 10) / 10;
    return `${h % 1 === 0 ? Math.round(h) : h.toFixed(1)}h`;
  }

  /** 该日期所在周的周一（Asia/Shanghai 无关紧要：数据本身就是日期字符串） */
  function weekStart(dateStr) {
    const dow = (new Date(`${dateStr}T12:00:00Z`).getUTCDay() + 6) % 7; // 周一=0
    return addDaysStr(dateStr, -dow);
  }

  function renderTimeline() {
    const box = $('timeline');
    if (!state.allDates.length) {
      box.innerHTML = '<p class="empty">每日数据还在积累中。首次快照采集完成后即可看到时间轴。</p>';
      return;
    }

    // 按周聚合：周一 -> {start, games: Map<appid, {name, minutes}>}
    const weeks = new Map();
    for (const d of state.allDates) {
      const day = state.days.get(d);
      if (!day) continue;
      const ws = weekStart(d);
      if (!weeks.has(ws)) weeks.set(ws, { start: ws, games: new Map() });
      const w = weeks.get(ws);
      for (const g of day.games ?? []) {
        const cur = w.games.get(g.appid);
        if (cur) cur.minutes += g.minutes;
        else w.games.set(g.appid, { appid: g.appid, name: g.name, minutes: g.minutes });
      }
    }
    /* 历史补录（meta.timeline_extra，运营维护的 overrides 文件）。
       只并进这里的周聚合，**不进 state.days** —— 所以热力图、统计汇总、最近游玩、
       换算、CSV 都不会看到这些分钟数（用户明确要求「仅用于时间轴」）。
       数据本身不显示任何「补录」字样：徽章就是徽章，和真实采集的周长得一样。 */
    for (const e of state.meta?.timeline_extra ?? []) {
      const ws = weekStart(e.date);
      if (!weeks.has(ws)) weeks.set(ws, { start: ws, games: new Map() });
      const w = weeks.get(ws);
      const cur = w.games.get(e.appid);
      if (cur) cur.minutes += e.minutes;
      else w.games.set(e.appid, { appid: e.appid, name: e.name, minutes: e.minutes });
    }

    if (!weeks.size) {
      hint.textContent = '—';
      box.innerHTML = '<p class="empty">暂无每周游玩数据。</p>';
      return;
    }

    const asc = [...weeks.values()].sort((a, b) => a.start.localeCompare(b.start));
    // 累计里程碑（每满 500h 一档）：以终身累计为基准锚定，周内跨越阈值即在该周标记。
    // 第 90 轮续：补录被视为真实历史的一部分（它补的正是「没被快照覆盖的那些周」），
    // 所以这里用周内全部分钟累加，补录与采集数据一视同仁。
    const allTotal = asc.reduce((a, w) => a + [...w.games.values()].reduce((x, g) => x + g.minutes, 0), 0);
    const base = Math.max(0, (state.meta.stats?.lifetime_minutes ?? 0) - allTotal);
    const STEP = 30000; // 500h（第 91 轮：用户要求里程碑改为每 500h 记一次）
    let cum = base;
    for (const w of asc) {
      const before = cum;
      for (const g of w.games.values()) cum += g.minutes;
      w.milestones = [];
      for (let m = Math.floor(before / STEP) + 1; m * STEP <= cum; m++) {
        w.milestones.push(m * STEP);
      }
    }

    const cap = (g, cls) => {
      const icon = ICON(g.appid, (state.meta.games_lifetime ?? {})[g.appid]?.img_icon_url);
      return `<span class="tl-game ${cls}">
          <img src="${CAPSULE(g.appid)}" srcset="${CAPSULE_SET(g.appid)}" alt="" loading="lazy"
               onerror="this.removeAttribute('srcset');this.onerror=null;this.classList.add('is-icon');this.src='${icon ?? ''}'">
          <span class="tl-badge">${hoursShort(g.minutes)}</span>
        </span>`;
    };

    // 由新到旧渲染
    const desc = asc.slice().reverse();
    let prevMonth = null;
    box.innerHTML = desc
      .map((w) => {
        const end = addDaysStr(w.start, 6);
        const list = [...w.games.values()].filter((g) => g.minutes > 0).sort((a, b) => b.minutes - a.minutes);
        if (!list.length) return '';
        const max = Math.max(...list.map((g) => g.minutes));
        const month = w.start.slice(0, 7).replace('-', '.');
        const showMonth = month !== prevMonth;
        prevMonth = month;
        const range = `${Number(w.start.slice(5, 7))}.${Number(w.start.slice(8, 10))}-${Number(end.slice(5, 7))}.${Number(end.slice(8, 10))}`;
        const games = list
          .map((g) => {
            const r = g.minutes / max;
            const cls = r >= 0.66 || list.length === 1 ? 'lg' : r >= 0.3 ? 'md' : 'sm';
            return cap(g, cls);
          })
          .join('');
        /* 第 118 轮（用户）：周日期下方补该周总游玩时间。
           格式沿用时间轴角标同一把 hoursShort（2.7h / 45min），不另起口径。
           第 119 轮（用户）：删掉「合计」前缀，左列只留时长，字体跟年份同一套。 */
        const weekTotal = list.reduce((a, g) => a + (g.minutes ?? 0), 0);
        const ms = (w.milestones ?? [])
          .map((m) => `<div class="tl-milestone">游戏时长突破 <b>${hoursShort(m)}</b></div>`)
          .join('');
        return `<div class="tl-item">
          <div class="tl-left">
            ${showMonth ? `<div class="tl-month">${month}</div>` : '<div class="tl-month tl-month-ph"></div>'}
            <div class="tl-week">${range}</div>
            <div class="tl-week-total">${hoursShort(weekTotal)}</div>
          </div>
          <div class="tl-node"><span class="tl-dot"></span></div>
          <div class="tl-body">
            <div class="tl-games">${games}</div>
            ${ms}
          </div>
        </div>`;
      })
      .join('');
  }

  // ---------- ④ 数据页 ----------
  /* 第 173 轮：游戏时长占比图。
     口径 = Steam 终身累计（meta.games_lifetime 的 lifetime_minutes）——用户明确要求
     「所有游戏时长」而不是最近每日记录；取前 5，其余合并为 Others。
     美化：六个专用色相拉开，扇区留缝、中心挖空不放文字；图例只留名称 + 百分比，
     不写 title 属性（verify82 守全站零 title）。SVG 用 viewBox 缩放。 */
  const PIE_COLORS = [
    'var(--pie-1)', 'var(--pie-2)', 'var(--pie-3)',
    'var(--pie-4)', 'var(--pie-5)', 'var(--pie-6)'
  ];
  function pieArc(cx, cy, r, a0, a1) {
    const pt = (a) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
    const large = (a1 - a0) > Math.PI ? 1 : 0;
    return `M ${cx} ${cy} L ${pt(a0)} A ${r} ${r} 0 ${large} 1 ${pt(a1)} Z`;
  }
  function renderGameShare() {
    const box = $('game-share');
    if (!box) return;
    /* 终身累计来自 meta.games_lifetime（Steam playtime_forever），
       只取有实际时长的游戏；0 分钟的拥有项不进占比。 */
    const rows = Object.values(state.meta?.games_lifetime ?? {})
      .map((g) => ({
        appid: String(g.appid ?? ''),
        name: g.name || '',
        minutes: Number(g.lifetime_minutes) || 0,
      }))
      .filter((g) => g.appid && g.minutes > 0)
      .sort((a, b) => b.minutes - a.minutes);
    if (!rows.length) { box.innerHTML = '<p class="hint">暂无游戏时长数据</p>'; return; }
    const top = rows.slice(0, 5);
    const rest = rows.slice(5).reduce((n, r) => n + r.minutes, 0);
    if (rest > 0) top.push({ appid: 'others', name: 'Others', minutes: rest });
    const total = top.reduce((n, r) => n + r.minutes, 0);
    let a0 = -Math.PI / 2;
    const slices = top.map((r, i) => {
      const frac = r.minutes / total;
      const a1 = a0 + frac * Math.PI * 2;
      const color = PIE_COLORS[i % PIE_COLORS.length];
      const shape = frac >= 0.999999
        ? `<circle class="pie-slice" cx="110" cy="110" r="88" fill="${color}"/>`
        : `<path class="pie-slice" d="${pieArc(110, 110, 88, a0, a1)}" fill="${color}"/>`;
      a0 = a1;
      return shape;
    }).join('');
    const legend = top.map((r, i) => {
      const color = PIE_COLORS[i % PIE_COLORS.length];
      const pct = (r.minutes / total * 100).toFixed(1) + '%';
      const name = escapeHtml(r.name || '未知游戏');
      return `<div class="pie-item"><span class="pie-dot" style="background:${color}"></span>` +
        `<span class="pie-name">${name}</span>` +
        `<span class="pie-val">${pct}</span></div>`;
    }).join('');
    box.innerHTML = `<svg class="pie-svg" viewBox="0 0 220 220" role="img" aria-label="游戏时长占比环形图">` +
      `${slices}<circle class="pie-hole" cx="110" cy="110" r="56"/></svg>` +
      `<div class="pie-legend">${legend}</div>`;
  }

  /** 第 264 轮：从 meta.generated_at（UTC ISO）取北京时间「小时:分钟」 */
  function dataUpdateHM(iso) {
    if (!iso) return '—';
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return '—';
    const d = new Date(t + 8 * 3600 * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
  }

  function renderHealth() {
    const h = state.meta.health ?? {};
    const s = state.meta.stats ?? {};
    const best = s.best_day;
    const items = [
      ['最新快照日', state.meta.last_snapshot_date ?? '—', ''],
      /* 第 265 轮：数据更新时间与每日记录天数对调位置 */
      ['数据更新时间', dataUpdateHM(state.meta.generated_at), ''],
      ['漏采合并天数', h.gap_days ?? 0, (h.gap_days ?? 0) > 0 ? 'warn' : 'ok'],
      ['每日记录天数', s.tracked_days ?? 0, ''],
      /* 第 262 轮：末两栏由「手动修正天数 / 中文名覆盖」改为最佳单日与最长时长 */
      ['最佳单日', best ? best.date : '—', ''],
      ['最长时长', best ? hm(best.minutes) : '—', ''],
    ];
    $('health').innerHTML = items
      .map(([l, v, cls]) => `<div class="h-item"><div class="h-label">${l}</div><div class="h-value ${cls}">${v}</div></div>`)
      .join('');
  }

  /* 第 269 轮：「玩了什么」标题右侧的「最近玩过」封面扇形叠放（方案 D）。
     取最近游玩日期最晚的至多 4 款已玩游戏，封面用已本地化的 CAPSULE 资源；
     纯装饰、不承载点击；图片懒加载 —— 「玩了什么」视图默认隐藏，切过去才真正请求封面。 */
  function renderReplayFan() {
    const box = $('rp-fan');
    if (!box) return;
    const list = Object.values(state.meta.games_lifetime ?? {})
      .filter((g) => g && g.appid && g.name && (g.lifetime_minutes ?? 0) > 0)
      .sort((a, b) => String(b.last_played ?? '').localeCompare(String(a.last_played ?? '')) ||
        ((b.lifetime_minutes ?? 0) - (a.lifetime_minutes ?? 0)))
      .slice(0, 4);
    if (!list.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = list.map((g) =>
      `<img src="${CAPSULE(g.appid)}" srcset="${CAPSULE_SET(g.appid)}" alt="" title="${escapeHtml(g.name)}" loading="eager" decoding="async">`
    ).join('');
    /* 第 272 轮：4 张封面等全部就绪后再一起淡入，避免逐张出现、右缘已左修正对齐 */
    const imgs = [...box.querySelectorAll('img')];
    let left = imgs.length;
    const ready = () => {
      if (--left > 0) return;
      imgs.forEach((im) => im.classList.add('is-loaded'));
    };
    imgs.forEach((im) => {
      if (im.complete && im.naturalWidth > 1) ready();
      else {
        im.addEventListener('load', ready, { once: true });
        im.addEventListener('error', ready, { once: true });
      }
    });
  }

  function download(name, content) {
    const blob = new Blob(['\ufeff' + content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // 第 266 轮：click 后立刻 revoke 会让浏览器来不及取走 blob，改为延迟释放
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function csvDaily() {
    const rows = [['date', 'total_minutes', 'span_days', 'confidence', 'source', 'flags', 'games']];
    for (const d of state.allDates) {
      const day = state.days.get(d);
      rows.push([
        d,
        day.total_minutes,
        day.span_days,
        day.confidence,
        day.source,
        (day.flags ?? []).join('|'),
        (day.games ?? []).map((g) => `${g.name}:${g.minutes}`).join('|'),
      ]);
    }
    return rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  }

  function csvLifetime() {
    const rows = [['appid', 'name', 'lifetime_minutes', 'last_played']];
    const list = Object.values(state.meta.games_lifetime ?? {}).sort((a, b) => b.lifetime_minutes - a.lifetime_minutes);
    for (const g of list) rows.push([g.appid, g.name, g.lifetime_minutes, g.last_played ?? '']);
    return rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  }

  /** 一周从周一起算，与 renderTimeline 的 weekStart 保持一致 */
  const todayStr = () => ymd(new Date());

  // ================= 第 83 轮新增模块 =================
  /* 用户 2026-10-31 点名的一批体验改动：#7 热力图 / #8 封面主色进度条 / #10 悬停底纹
     #11 数字滚动+视图过渡 / #12 勋章墙 / #14 临门一脚推荐 / #15 阶段报告
     #18 单游戏详情升级 / #19 深链 / #21 周目标与节奏。
     全部只用现有数据（meta / daily / achievements），不新增任何运行时接口。 */

  /** 数字滚动：从 0 滚到 to。尊重 prefers-reduced-motion；0 值直接落地。
      fmt 收到的是浮点数，由调用方决定怎么格式化（整数 / 一位小数 / 时间串）。
     第 179 轮：asHTML=true 时走 innerHTML（主卡大数字排版是结构化 HTML）。
     第 195 轮（A2）：version = 数据版本（meta.generated_at）。同版本重复渲染直接落地
     ——首屏快照恢复时数字已在位、不再从 0 重滚；只有新快照到达（版本变化）才重播。 */
  const countVersions = new WeakMap();
  function countUp(el, to, fmt, asHTML, version) {
    if (!el) return;
    const put = (v) => { if (asHTML) el.innerHTML = v; else el.textContent = v; };
    const target = Number(to) || 0;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const prev = countVersions.get(el);
    const sameVersion = version != null && prev === version;
    if (reduce || target === 0 || sameVersion) { put(fmt(target)); return; }
    if (version != null) countVersions.set(el, version);
    const t0 = performance.now();
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / 900);
      const e = 1 - Math.pow(1 - k, 3); // ease-out cubic
      put(fmt(target * e));
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /* ---------- #10 悬停底纹：把当前指向的游戏封面极淡地铺在页底 ---------- */
  function ensureHeroLayer() {
    if ($('hero-bg')) return;
    const d = document.createElement('div');
    d.id = 'hero-bg';
    d.className = 'hero-bg';
    d.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(d, document.body.firstChild);
  }

  function setHero(appid) {
    if (state.heroAppid === appid) return;
    state.heroAppid = appid;
    const el = $('hero-bg');
    if (!el) return;
    if (!appid) { el.style.opacity = '0'; return; }
    // 两层背景：本地封面命中第一层；没下载过这张图时浏览器会自然落到 CDN 那层
    el.style.backgroundImage = `url("${CAPSULE(appid)}"), url("${CAPSULE_CDN(appid)}")`;
    el.style.opacity = '1';
  }

  /* ---------- #12 全成就勋章墙 ---------- */
  function renderBadges() {
    const panel = $('panel-badges');
    const box = $('badges');
    if (!panel || !box) return;
    const perfect = state.meta?.ach_perfect ?? [];
    if (!perfect.length) { panel.hidden = true; return; }
    const gl = state.meta.games_lifetime ?? {};
    panel.hidden = false;
    if ($('badge-hint')) $('badge-hint').textContent = `${perfect.length} 款全部解锁`;
    box.innerHTML = perfect
      .slice()
      .sort((a, b) => (PERFECT_AT[String(b)]?.date ?? '').localeCompare(PERFECT_AT[String(a)]?.date ?? ''))
      .map((appid) => {
        const g = gl[appid] ?? {};
        const at = PERFECT_AT[String(appid)];
        return `<div class="badge" data-appid="${appid}">
          ${capsuleHtml(appid, { perfect: true, icon: ICON(appid, g.img_icon_url) })}
          <span class="badge-min">${at ? `${at.hours.toFixed(1)} h` : hm(g.lifetime_minutes ?? 0)}</span>
          ${at ? `<span class="badge-date">${escapeHtml(at.date)}</span>` : ''}
        </div>`;
      })
      .join('');
    observeCapsules(box);
  }

  /* 第 262 轮：周目标与环比节奏模块（weekMinutes / renderPace）随圆环一并退役 */

  /* ---------- #15 阶段报告 ---------- */
  function renderReport() {
    /* 第 262 轮：按用户要求清空 #report（追踪天数/最佳单日两卡）与 51% 周环比圆环；
       最佳单日与最长时长改在 #health 末两栏展示，避免重复。 */
    const box = $('report');
    if (box) box.innerHTML = '';
  }

  /* ---------- #19 深链 ---------- */
  function syncHash() {
    const next = '#/' + state.view;
    if (location.hash !== next) history.replaceState(null, '', next);
  }

  function applyHash() {
    const h = (location.hash || '').replace(/^#\/?/, '');
    if (!h) return false;
    const key = h.split('/').filter(Boolean)[0];
    // 第 253 轮：顶层只剩 lifetime / replay 两个视图；旧深链统一落到汇总页
    if (key === 'lifetime' || key === 'replay' || key === 'recent' || key === 'timeline' || key === 'data' || key === 'ach') {
      switchView(key === 'lifetime' ? 'lifetime' : 'replay', { instant: true });
      return true;
    }
    return false;
  }

  /* 第 249 轮：史蒂夫头像双向切换「游戏时长 ↔ 玩了什么」，取代原返回按钮 */
  function rpSyncSteve() {
    const steve = $('steve-replay');
    if (!steve) return;
    const inReplay = state.view === 'replay';
    const label = inReplay ? '返回游戏时长' : '打开玩了什么 · 汇总展示';
    steve.setAttribute('aria-label', label);
    steve.setAttribute('title', inReplay ? '返回游戏时长' : '玩了什么 · 汇总展示');
  }

  /* ---------- 新增交互的一次性绑定（放在 bind() 之后调用，避免改动原函数体） ---------- */
  function bindMore() {
    ensureHeroLayer();
    // 第 249 轮：史蒂夫头像在「游戏时长」与「玩了什么」之间双向切换（点击 / Enter / 空格）
    const steve = $('steve-replay');
    if (steve) {
      const toggle = () => switchView(state.view === 'replay' ? 'lifetime' : 'replay');
      steve.addEventListener('click', toggle);
      steve.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
      });
      rpSyncSteve();
    }
    const list = $('lt-list');
    if (list) {
      list.addEventListener('mouseover', (e) => {
        const row = e.target.closest('.rank-item');
        setHero(row ? row.dataset.appid : null);
      });
      list.addEventListener('mouseleave', () => setHero(null));
    }
    /* 第 115 轮：勋章墙与「临门一脚」里的 [data-appid] 徽章原本点击会下钻到单游戏详情，
       下钻删除后它们只是展示用的标记（悬停底纹仍按 data-appid 走 setHero）。 */
    window.addEventListener('hashchange', () => { applyHash(); });

    /* 第 202 轮：档案抽屉的入口与关闭路径。
       入口挂在 #lt-list 上做事件委托 —— 榜单是整块重渲的（renderLifetime 会覆盖 innerHTML），
       逐行绑定会随每次重渲失效，委托则一直有效。 */
    if (list) {
      list.addEventListener('click', (e) => {
        const row = e.target.closest('.rank-item[role="button"]');
        if (!row || !row.dataset.appid) return;
        openGameDrawer(row.dataset.appid);
      });
      list.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const row = e.target.closest('.rank-item[role="button"]');
        if (!row) return;
        e.preventDefault();
        openGameDrawer(row.dataset.appid);
      });
      /* 第 271 轮：悬停榜单行停留 150ms 再预取成就明细（避免只是划过就白下 395KB）；
         ensureAchDetail 幂等，点开抽屉时数据多半已就绪，不再等「读取中」 */
      let achHoverT = 0;
      list.addEventListener('mouseover', (e) => {
        const row = e.target.closest('.rank-item[role="button"]');
        if (!row || state.achGames.has(String(row.dataset.appid))) return;
        clearTimeout(achHoverT);
        achHoverT = setTimeout(() => {
          ensureAchGame(row.dataset.appid);
        }, 150);
      });
      list.addEventListener('mouseleave', () => clearTimeout(achHoverT));
    }
    /* 第 276 轮：抽屉右上角 × 关闭键已按用户要求移除；点遮罩与 Esc 仍可关闭 */
    const gdScrim = $('gd-scrim');
    if (gdScrim) gdScrim.addEventListener('click', closeGameDrawer);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeGameDrawer();
    });
  }

  /* ---------- ①e 单游戏档案抽屉（第 202 轮） ----------
     历史背景：第 115 轮曾删掉过「单游戏下钻」，但原因不是功能没价值，而是旧版坏了 ——
     用户当时的原话是「从累计拐点进某款游戏时没反应、不可点击」，旧入口是个隐形热区。
     本版从榜单整行进入，行本身有 pointer 光标、focus-visible 描边，不再有看不见的热区。

     数据全部来自已加载的 state，不新增网络请求（成就明细复用 ensureAchDetail）：
       state.days            每日分游戏分钟数（快照窗口内）
       meta.games_lifetime   累计时长 / 末次游玩
       state.ach.games       成就明细，未加载时按需拉一次 */

  let gdAppid = null;
  let gdReturnFocus = null;

  /** 该游戏在快照窗口内的逐日分钟数：[['2026-12-01', 71], …]，只含有记录的日子 */
  function gdDaily(appid) {
    const out = [];
    for (const d of state.allDates) {
      const day = state.days.get(d);
      if (!day) continue;
      const g = (day.games ?? []).find((x) => String(x.appid) === String(appid));
      if (g && g.minutes > 0) out.push([d, g.minutes]);
    }
    return out;
  }

  /** 以快照最后一天所在周为右端，回推 n 周；每项 {start, minutes} */
  function gdWeeks(appid, n) {
    const map = new Map(gdDaily(appid));
    const last = state.allDates[state.allDates.length - 1];
    if (!last) return [];
    const starts = [];
    let ws = weekStart(last);
    for (let i = 0; i < n; i++) { starts.unshift(ws); ws = addDaysStr(ws, -7); }
    return starts.map((s) => {
      let sum = 0;
      for (let k = 0; k < 7; k++) sum += map.get(addDaysStr(s, k)) || 0;
      return { start: s, minutes: sum };
    });
  }

  /** 第 270 轮：单游戏详情柱状图的自定义悬停气泡（替代原生 title，米色卡片与全站气泡一致） */
  function gdTipShow(col) {
    const box = $('gd-bars');
    const tip = $('gd-tip');
    if (!box || !tip || !col) return;
    if (!tip.hidden && tip.dataset.start === col.dataset.start) return;
    const min = Number(col.dataset.min) || 0;
    tip.dataset.start = col.dataset.start;
    /* 第 275 轮：与主界面 .lw-tip 同款时间段格式（MM-DD ~ MM-DD，不显示年份） */
    const endDay = addDaysStr(col.dataset.start, 6);
    tip.innerHTML = `<b>${min ? hm(min) : '无记录'}</b><span>${col.dataset.start.slice(5)} ~ ${endDay.slice(5)}</span>`;
    tip.hidden = false;
    const r = col.getBoundingClientRect();
    const rr = box.getBoundingClientRect();
    const x = Math.min(Math.max(r.left - rr.left + r.width / 2, 72), Math.max(72, rr.width - 72));
    tip.style.left = `${x.toFixed(1)}px`;
  }
  function gdTipHide() {
    const tip = $('gd-tip');
    if (tip) tip.hidden = true;
  }

  function openGameDrawer(appid) {
    const meta = state.meta?.games_lifetime?.[appid];
    const box = $('gd');
    if (!meta || !box) return;
    gdAppid = String(appid);
    gdReturnFocus = document.activeElement;

    const daily = gdDaily(appid);
    const tracked = daily.reduce((a, [, m]) => a + m, 0);
    const peak = daily.slice().sort((a, b) => b[1] - a[1])[0];

    $('gd-name').textContent = meta.name;
    $('gd-sub').textContent = daily.length
      ? `${daily.length} 天有记录 · 记录内 ${hm(tracked)}`
      : '快照窗口内没有游玩记录';

    /* 封面：先取站内 480/320 webp，失败退 Steam CDN，再失败留空底 */
    const cap = $('gd-cap');
    cap.removeAttribute('srcset');
    cap.onerror = () => {
      if (!cap.dataset.fb) { cap.dataset.fb = '1'; cap.src = CAPSULE_CDN(appid); }
      else { cap.onerror = null; cap.removeAttribute('src'); }
    };
    cap.classList.remove('is-loaded');
    cap.onload = () => cap.classList.add('is-loaded');
    cap.src = CAPSULE(appid);

    /* 第 273 轮：第二张卡片「记录内 51 h 8 min」改为「时长占比 36.1%」（字体/位置沿用同一卡片） */
    const grandTotal = Object.values(state.meta.games_lifetime ?? {})
      .reduce((a, g) => a + Math.max(0, g.lifetime_minutes ?? 0), 0) || 1;
    const sharePct = (((meta.lifetime_minutes || 0) / grandTotal) * 100).toFixed(1);

    const kpi = (k, v, x) =>
      `<div class="gd-kpi"><div class="gd-kpi-k">${k}</div>` +
      `<div class="gd-kpi-v">${v}</div>` +
      (x ? `<div class="gd-kpi-x">${x}</div>` : '') + `</div>`;
    $('gd-kpis').innerHTML =
      kpi('累计时长', hm(meta.lifetime_minutes)) +
      kpi('时长占比', sharePct + '%') +
      kpi('单日峰值', peak ? hm(peak[1]) : '—', peak ? peak[0] : '') +
      /* 第 205 轮：购买日期来自 data/overrides/purchase-dates.json；
         第 208 轮：改为「购买信息」—— 价格来自 purchase-prices.json（build 下发 purchase_price），
         大字价格（¥ 与数字间一个空格）与小字日期并到同一行（复用第 206 轮单日峰值的 .gd-kpi-x 同行样式）。
         第 209 轮：日期改为横线格式 2025-04-14（与单日峰值日期一致）；价格 0（免费）也照样显示 ¥ 0。 */
      kpi('购买信息',
        meta.purchase_price == null ? '—' : '¥ ' + meta.purchase_price,
        meta.purchased_at ? String(meta.purchased_at) : '');

    const weeks = gdWeeks(appid, 12);
    const max = Math.max(1, ...weeks.map((w) => w.minutes));
    /* 第 274 轮：柱状图与主界面 .lw-bar 同款（暖金渐变 + 右侧本周实心强调），
       去掉柱下日期标注，所有柱子从同一底线生长；悬停气泡 gdTipShow 仍走 data 属性 */
    $('gd-bars').innerHTML = weeks
      .map((w, i) => {
        const zero = w.minutes <= 0;
        const h = zero ? 0 : Math.round((0.16 + 0.84 * w.minutes / max) * 100);
        const cls = 'gd-bar-col' + (i === weeks.length - 1 ? ' is-cur' : '') + (zero ? ' is-zero' : '');
        return (
          `<div class="${cls}" data-start="${w.start}" data-min="${w.minutes}">` +
          `<div class="gd-bar"${zero ? '' : ` style="--h:${h}%"`}></div></div>`
        );
      })
      .join('') +
      '<div class="gd-tip" id="gd-tip" role="tooltip" hidden></div>';
    $('gd-week-note').textContent = weeks.length ? `合计 ${hm(tracked)}` : '';

    const achBox = $('gd-ach'), achNote = $('gd-ach-note');
    /* 第 272 轮：加载中提示文字 + 骨架（骨架等高防跳动），成就明细按 appid 单独加载 */
    achBox.innerHTML = '<p class="gd-ach-loading">正在读取成就…</p><div class="gd-ach-sk" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>';
    achNote.textContent = '';
    ensureAchGame(appid).then((rec) => {
      if (gdAppid !== String(appid)) return;   // 期间用户又点了别的游戏
      const raw = rec?.achievements ?? [];
      const list = raw.slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
      if (!list.length) {
        achBox.innerHTML =
          `<p class="gd-empty">${rec
            ? `该游戏暂无可显示的成就（共 ${rec.total ?? 0} 项）`
            : '成就明细尚未生成，随每日采集产出'}</p>`;
        return;
      }
      achNote.textContent = `${rec.unlocked ?? list.length} / ${rec.total ?? list.length} 项`;
      /* 第 221 轮补完：不再只显示最近 40 项 —— 展示全部成就（最多的一款 177 项，
         图标走 loading=lazy，滚动到视口才加载，全量渲染无性能问题）。 */
      achBox.innerHTML = list
        .map((a) => {
          const pct = achPctText(a.percent);
          const d = achDate(a.ts);
          const gold = isRareAch(a.percent) ? ' is-gold' : '';
          /* 第 221 轮：抽屉成就行显示对应图标（数据自带 a.icon，Steam CDN）。
             复用成就页的 onerror 降级：图挂了换成同尺寸占位块，不出现破图。 */
          const icon = a.icon
            ? `<img class="gd-ach-icon" src="${escapeHtml(a.icon)}" alt="" loading="lazy"` +
              ` onerror="this.onerror=null;this.replaceWith(Object.assign(document.createElement('span'),{className:'icon-ph gd-ach-icon-ph'}))">`
            : '';
          return (
            `<div class="gd-ach-row">` +
            icon +
            `<span class="gd-ach-name${gold}">${escapeHtml(a.name)}</span>` +
            (pct ? `<span class="gd-ach-pct">${pct}</span>` : '') +
            (d ? `<span class="gd-ach-date">${d}</span>` : '') +
            `</div>`
          );
        })
        .join('');
    });

    box.classList.add('is-open');
    $('gd-scrim').classList.add('is-open');
    document.body.classList.add('gd-lock');
    const sc = box.querySelector('.gd-scroll');
    if (sc) sc.scrollTop = 0;
    box.focus({ preventScroll: true });   // 第 276 轮：× 键移除后焦点落到抽屉本体（tabindex="-1"）
  }

  function closeGameDrawer() {
    const box = $('gd');
    if (!box || !box.classList.contains('is-open')) return;
    gdTipHide();
    gdAppid = null;
    box.classList.remove('is-open');
    $('gd-scrim').classList.remove('is-open');
    document.body.classList.remove('gd-lock');
    if (gdReturnFocus && gdReturnFocus.isConnected && typeof gdReturnFocus.focus === 'function') {
      try { gdReturnFocus.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
    }
    gdReturnFocus = null;
  }
  // ---------- tabs / init ----------
  /** opts.instant：跳过 View Transition（深链直达时用 —— 过渡的回调是异步执行的，
   *  会把紧接着 applyHash 之后的状态改动覆盖掉）。 */
  function switchView(v, opts = {}) {
    const run = () => {
      // 第 202 轮：切视图时收起档案抽屉，避免它停在另一个视图的上下文里
      closeGameDrawer();
      /* 第 247 轮：切视图回到顶部。原先只切 .active 面板、不碰滚动位置，
         从长榜单底部切到别的视图时会停在相同 scrollY，落在新视图半截或空白。
         放在 run() 内同步执行，View Transitions 的新快照直接取顶部，无二次跳动。 */
      window.scrollTo(0, 0);
      state.view = v;
      rpSyncSteve();
      document.querySelectorAll('.card-nav').forEach((c) => c.classList.toggle('active', c.dataset.view === v));
      document.querySelectorAll('.view').forEach((sec) => sec.classList.toggle('active', sec.id === `view-${v}`));
      if (v === 'lifetime') fitRankRows();
      if (v === 'replay') {
        // 第 252 轮：汇总视图，三块一起渲染（点阵图 / 游戏时间轴 / 数据报告）
        renderDrill();
        renderTimeline();
        renderReport();
      }
      syncHash();
    };
    // #11 视图过渡：支持的浏览器用 View Transitions，不支持的（或用户要求减少动效）直接切
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (opts.instant || !document.startViewTransition || reduce) { run(); return; }
    if (state.vt) {
      // 第 242 轮：液体主题动画已整体移除，state.vt 现在只服务视图切换自身；
      // 上一次视图过渡未结束时再次切视图，直接切、不叠加动画。
      run(); return;
    }
    const t = document.startViewTransition(run);
    state.vt = t;
    Promise.resolve(t.finished).catch(() => {}).then(() => { state.vt = null; });
  }

  function bind() {
    /* 第 242 轮：主题切换按钮（史蒂夫头像 #theme-light）已移除 —— 首页固定暖阳米单主题。
       左侧小黄人是观影记录入口（<a href="watch.html">，纯导航、无 JS）；
       氛围特效开关在页脚（fx.js 自己绑定 #fx-seg）。 */

    /* 第 253 轮曾把点阵改为纯展示；第 283 轮按用户要求恢复「点某天查看当天所玩的游戏」，
       仍不恢复年份选择器（保持现有干净布局）。悬停出气泡，点击在下方展开当天明细。
       未采集的日子（.lna）没有 role/tabindex，不参与交互。 */
    const hxGrid = $('hx-root');  // 第 259 轮：事件委托到根，覆盖上下两段点阵
    if (hxGrid) {
      hxGrid.addEventListener('mouseover', (e) => {
        const c = e.target.closest('.hx-c');
        if (c) hxTipShow(c); else hxTipHide();
      });
      hxGrid.addEventListener('mouseleave', hxTipHide);
      hxGrid.addEventListener('focusin', (e) => {
        const c = e.target.closest('.hx-c');
        if (c) hxTipShow(c);
      });
      hxGrid.addEventListener('focusout', hxTipHide);
      const pickDay = (cell) => {
        if (!cell || !cell.dataset.date) return false;
        const ds = cell.dataset.date;
        if (hxMinutes(ds) === null) return false;
        state.drill.sel = state.drill.sel === ds ? null : ds;  // 同一天再点 = 收起
        renderDrill();
        /* 第 113 轮：只有「明细头完全在视口外」才轻推一下，头行本来就在视野里时不滚。
           第 273 轮后桌面端整页不滚、左列 .rp-stack 自身滚动，故优先滚左列。 */
        const box = $('hx-day');
        if (box && !box.hidden) {
          const head = box.querySelector('.hx-day-head') || box;
          const r = head.getBoundingClientRect();
          const vh = window.innerHeight;
          if (r.top > vh - 24) {
            const dy = Math.min(r.top - 96, r.top - vh + 96);
            if (dy > 0) {
              const stack = document.querySelector('.rp-stack');
              /* 第 290 轮：桌面左列已固定不滚（overflow:hidden），仅窄屏可滚左列时轻推 */
              if (stack && getComputedStyle(stack).overflowY === 'auto' &&
                  stack.scrollHeight > stack.clientHeight + 1) {
                stack.scrollBy({ top: dy, behavior: 'smooth' });
              } else {
                window.scrollBy({ top: dy, behavior: 'smooth' });
              }
            }
          }
        }
        return true;
      };
      hxGrid.addEventListener('click', (e) => pickDay(e.target.closest('.hx-c')));
      hxGrid.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        if (pickDay(e.target.closest('.hx-c'))) e.preventDefault();
      });
    }
    const hxDayBox = $('hx-day');
    if (hxDayBox) {
      hxDayBox.addEventListener('click', (e) => {
        if (!e.target.closest('#hx-day-x')) return;
        state.drill.sel = null;
        renderDrill();
      });
    }
    /* 窗口变化只重算「格子/间距/月份间隙」三个变量，不重绘 365 个节点 */
    let hxResizeT = 0;
    window.addEventListener('resize', () => {
      clearTimeout(hxResizeT);
      hxResizeT = setTimeout(() => {
        fitRankRows();
        hxDayFit();
        const geo = $('hx-root')?.dataset.geo;
        if (!geo) return;
        const [c, s] = geo.split('|').map(Number);
        if (c > 0) hxFit(c, s);
      }, 160);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        hxTipHide();
        lwTipHide();
        gdTipHide();
        if (state.drill.sel) { state.drill.sel = null; renderDrill(); }
      }
    });

    // 第 270 轮：单游戏详情柱状图悬停气泡（#gd 在 app.js 之后才解析，故委托到 document；
    // 内容在 renderGd 中整块重绘，柱列本身每次重建，委托也省去重复绑定）
    document.addEventListener('mouseover', (e) => {
      const col = e.target.closest ? e.target.closest('#gd-bars .gd-bar-col') : null;
      if (col) { gdTipShow(col); return; }
      const tip = $('gd-tip');
      if (tip && !tip.hidden) tip.hidden = true;
    });

    // 第 268 轮：近 12 周柱状图 —— 悬停 / 聚焦柱子显示当周总时长（内容在 renderWeeks 中整块重绘，故走委托）
    const lwBox = $('lh-weeks');
    if (lwBox) {
      const lwOnBar = (e) => {
        const b = e.target.closest ? e.target.closest('.lw-bar') : null;
        if (b) lwTipShow(b); else lwTipHide();
      };
      lwBox.addEventListener('mouseover', lwOnBar);
      lwBox.addEventListener('mouseleave', lwTipHide);
      lwBox.addEventListener('focusin', lwOnBar);
      lwBox.addEventListener('focusout', lwTipHide);
    }

    // 网站名：点击返回顶部（键盘 Enter / 空格同样支持）
    const titleHome = $('site-title');
    if (titleHome) {
      /* 第 274 轮：「玩了什么」桌面固定布局下页面不滚动、时间轴内部滚动 —— 点击站名时
         同时把时间轴（及左列）滚回顶部，仍能一键回到最顶端。 */
      const backTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        const tl = $('rp-sec-timeline');
        if (tl && tl.scrollTop) tl.scrollTo({ top: 0, behavior: 'smooth' });
        const st = document.querySelector('.rp-stack');
        if (st && st.scrollTop) st.scrollTo({ top: 0, behavior: 'smooth' });
      };
      titleHome.addEventListener('click', backTop);
      titleHome.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          backTop();
        }
      });
    }


    /* 第 115 轮（用户：「从累计榜点进某款游戏时没反应，不可点击」）：
       榜单整行不再挂点击（原来点行会下钻到该游戏的热力图）。
       现在行只是展示 + 悬停换底纹（setHero），cursor 也回到默认。 */

    /* 第 87 轮：「最近游玩」列表原本唯一的交互（首行那枚日历入口）已删除，
       该列表现在**没有任何点击行为**，所以这里不再挂监听器（原来那条
       `#recent-list` 委托已整体移除），避免留下一个空委托误导下一轮。 */

    // 第 111 轮：月份翻页（‹ ›）已随「两月并排日历」一起移除，
    // 现在由点阵上方的年份选择器切换范围。

    // 第 266 轮：画面右下角三个数据选项（复用已有 csvDaily / csvLifetime；meta.json 走普通链接）
    const cornerDaily = $('corner-daily');
    if (cornerDaily) cornerDaily.addEventListener('click', () => download('daily-minutes.csv', csvDaily()));
    const cornerLifetime = $('corner-lifetime');
    if (cornerLifetime) cornerLifetime.addEventListener('click', () => download('games-lifetime.csv', csvLifetime()));

    /* 第 271 轮：封面图加载完成后淡入（.is-loaded），占位底色来自各容器 background。
       · 榜单封面先放透明占位 gif（naturalWidth=1），只对真实封面（naturalWidth>1）加类；
       · document 捕获阶段的 load / error 覆盖懒加载与 data-src 后置图片；
       · MutationObserver 处理缓存命中、插入时已 complete 的图片。 */
    (function initCoverFade() {
      const SEL = 'img.rank-capsule, .tl-game img, #gd-cap';   // 第 272 轮：扇形封面由 renderReplayFan 统一同步淡入
      const isCover = (n) => !!(n && n.nodeType === 1 && n.tagName === 'IMG' && n.matches && n.matches(SEL));
      const scan = (root) => {
        if (!root || root.nodeType !== 1) return;
        if (isCover(root)) {
          if (root.complete && root.naturalWidth > 1) root.classList.add('is-loaded');
          return;
        }
        if (root.querySelectorAll) root.querySelectorAll(SEL).forEach((img) => {
          if (img.complete && img.naturalWidth > 1) img.classList.add('is-loaded');
        });
      };
      document.addEventListener('load', (e) => {
        if (isCover(e.target) && e.target.naturalWidth > 1) e.target.classList.add('is-loaded');
      }, true);
      document.addEventListener('error', (e) => {
        if (isCover(e.target)) e.target.classList.add('is-loaded');
      }, true);
      const mo = new MutationObserver((muts) => {
        for (const m of muts) for (const n of m.addedNodes) scan(n);
      });
      mo.observe(document.body, { childList: true, subtree: true });
    })();
  }

  (async function init() {
    // 看门狗：请求挂起（一直 pending 不报错）时，12 秒后给出可见提示
    const watchdog = setTimeout(() => {
      if (!state.meta) showFatal('加载超时');
    }, 12000);
    try {
      bind();
      // 先把骨架铺上（同步执行，早于任何网络请求）：用户立刻看到"内容正在来"，
      // 而不是一张全是「—」的空白卡片
      paintSkeletons();
      fitRankRows();   // 骨架期先按视口定好行高，换真行时零跳动
      // 第 242 轮：主题固定 cream（由 <head> 内联脚本写死），主题切换按钮已移除，无需同步文案。
      if (!(await load())) return;
      clearTimeout(watchdog);
      clearCardSkeleton();
      renderCards();

      // 下面这些只依赖 meta（已在 load 里拿到），可立即渲染，
      // 不必等成就明细——这正是"首屏不再等 285KB"的关键
      renderLifetime();
      renderHealth();
      renderReplayFan();  // 第 269 轮：「玩了什么」标题右侧最近玩过封面扇形叠放
      renderGameShare();  // 第 173 轮：前 5 名 + Others 时长占比饼图
      bindMore();
      renderReport();
      // 有深链就按深链走（applyHash 内部已切视图）；没有就用默认视图。
      // 首屏不播 View Transition：过渡回调是异步的，会把深链打开的详情面板又关回去。
      if (!applyHash()) switchView('lifetime', { instant: true });
    } catch (err) {
      clearTimeout(watchdog);
      console.error('初始化失败：', err);
      showFatal('页面初始化出错');
    }
  })();
})();
