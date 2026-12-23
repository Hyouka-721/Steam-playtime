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
    ['c-lifetime', 'c-recent', 'c-ach', 'c-games', 'c-data'].forEach((id) => {
      const el = $(id);
      if (el && el.textContent.trim() === '—') el.classList.add('sk-value');
    });
  }
  function clearCardSkeleton() {
    ['c-lifetime', 'c-recent', 'c-ach', 'c-games', 'c-data'].forEach((id) => {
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

    // 第 83 轮：四张卡（原「游戏库」并入游戏时长视图），数字从 0 滚上来
    // 第 179 轮：主卡改 hmHero 结构化大数字（asHTML）
    countUp($('c-lifetime'), s.lifetime_minutes ?? 0, hmHero, true, state.meta.generated_at);
    // 最近游玩卡：近两周总时长。口径固定，不随日历浮层里选了哪一天而变化
    const l14 = lastNDaysTotal(14);
    // 第 183 轮：四张小卡统一「金色大数字 + 白色小字」（asHTML）
    countUp($('c-recent'), l14.minutes, cvHM, true, state.meta.generated_at);
    // 游戏库卡：玩过 / 拥有（第 85 轮随五张卡一起恢复）；第 186 轮：拥有数 55 也是次级数字（中号）
    $('c-games').innerHTML = cvMid(s.lifetime_played_games ?? 0, ' / ', s.owned_games ?? 0, '');

    if (state.ach?.stats) {
      countUp($('c-ach'), state.ach.stats.pct, (v) => cvBig(Number(v).toFixed(1), '%'), true, state.meta.generated_at);
    } else {
      $('c-ach').textContent = '—';
    }

    // 数据卡（第 172/183 轮）：时间在前（金色大字），日期在后（白色小字）
    $('c-data').innerHTML = fmtDataStampHTML(state.meta.generated_at);

    const dr = $('data-range');
    if (dr) {
      dr.textContent = asOf
        ? `数据截至 ${asOf}` + (state.meta.tracking_since ? ` · 每日记录自 ${state.meta.tracking_since}` : '')
        : '等待首次采集';
    }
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
      const cards = [
        hmHero(s.lifetime_minutes ?? 0), // 第 179 轮：主卡是结构化 HTML，恢复时走 innerHTML
        cvHM(lastNDaysTotal(14).minutes), // 第 183 轮：小卡全部结构化 HTML（恢复走 innerHTML）
        state.ach?.stats ? cvBig(Number(state.ach.stats.pct).toFixed(1), '%') : '—',
        cvMid(s.lifetime_played_games ?? 0, ' / ', s.owned_games ?? 0, ''),
        fmtDataStampHTML(state.meta?.generated_at),
      ];
      const list = $('lt-list');
      if (!list || list.querySelector('.sk-row')) return;
      /* 第 183 轮：五张卡全部是结构化 HTML，恢复统一走 innerHTML */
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
    const dowW = parseFloat(getComputedStyle(root).getPropertyValue('--hx-dow-w')) || 26;
    const W = Math.max(220, root.clientWidth - dowW);
    const total = cols + spaces;
    /* 第 112 轮（用户：加大月份间隙、增大列间距、减少右侧留白）：
       不让格子吃掉全部余量 —— 先按「间距 ≈ 0.65 倍格子」定出边长（7~14px），
       剩下的宽度全摊给列间距；这样既铺满，又不会变成一排大方块。 */
    const denom = cols + 0.9 * spaces + 0.65 * (total - 1);
    const c = Math.max(7, Math.min(14, W / denom));
    const usedByDots = c * cols + 0.9 * c * spaces;
    const gap = Math.max(2, (W - usedByDots) / (total - 1));
    const mgap = c * 0.9;
    root.style.setProperty('--hx', c.toFixed(2) + 'px');
    root.style.setProperty('--hx-gap', gap.toFixed(2) + 'px');
    root.style.setProperty('--hx-mgap', mgap.toFixed(2) + 'px');
    root.dataset.geo = `${cols}|${spaces}`;
  }

  /** 一年的点阵渲染（下钻某款游戏时，点的深浅换成那款游戏当天的分钟数） */
  function renderDrill() {
    hxTipHide();   // 重绘会移动格子，气泡留着会指向错误位置
    const grid = $('hx-grid');
    const monthsBox = $('hx-months');
    if (!grid || !monthsBox) return;

    const year = hxYear();
    const jan1 = `${year}-01-01`;
    const lead = hxDowIndex(jan1);
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const daysInYear = leap ? 366 : 365;
    const cols = Math.ceil((lead + daysInYear) / 7);
    const today = todayStr();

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

    /* ② 每个月 1 号落在第几周 —— 决定「月份间隙列」插在哪里、月份刻度摆在哪儿 */
    const monthWeek = [];   // [{m, week}]
    for (let m = 1; m <= 12; m++) {
      const first = `${year}-${String(m).padStart(2, '0')}-01`;
      const doy = Math.round((Date.parse(first + 'T12:00:00Z') - Date.parse(jan1 + 'T12:00:00Z')) / 86400000);
      monthWeek.push({ m, week: Math.floor((lead + doy) / 7) });
    }
    const gaps = new Set(monthWeek.filter((x) => x.week > 0).map((x) => x.week));

    /* ③ 拼列模板：正常周用 --hx，月份边界处插一列 --hx-mgap */
    const tpl = [];
    const colOf = new Map();   // week → 该周在网格里的列号（1 基）
    for (let w = 0; w < cols; w++) {
      if (gaps.has(w)) tpl.push('var(--hx-mgap)');
      colOf.set(w, tpl.length + 1);
      tpl.push('var(--hx)');
    }
    const template = tpl.join(' ');

    /* ④ 点阵格子：.hx-pad 补首周空位；月份边界插 7 个 .hx-mgap 占满那一列 */
    const cells = [];
    const pushGapCol = () => { for (let k = 0; k < 7; k++) cells.push('<span class="hx-mgap"></span>'); };
    for (let k = 0; k < lead; k++) cells.push('<span class="hx-pad"></span>');
    days.forEach(({ ds, min }, i) => {
      /* 该格属于第几周；跨到新的一周且正好是月份边界 → 先插间隙列 */
      const week = Math.floor((lead + i) / 7);
      const prevWeek = i === 0 ? -1 : Math.floor((lead + i - 1) / 7);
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

    /* ⑤ 月份刻度：按 week 映射到真实列号（跳过间隙列），同一列重复的跳过 */
    const marks = [];
    let lastCol = -1;
    for (const { m, week } of monthWeek) {
      const col = colOf.get(Math.min(week, cols - 1)) ?? 1;
      if (col <= lastCol) continue;
      lastCol = col;
      marks.push(`<span class="hx-ml" style="grid-column:${col}">${m}月</span>`);
    }

    grid.style.gridTemplateColumns = template;
    grid.innerHTML = cells.join('');
    monthsBox.style.gridTemplateColumns = template;
    monthsBox.innerHTML = marks.join('');

    /* ⑥ 按实测宽度反解尺寸，让点阵铺满（窗口变化时只更新变量） */
    hxFit(cols, gaps.size);

    /* ⑦ 概览 + 年份选择器 */
    const sumText = tracked
      ? `${year} 年 · ${active} 天有记录 · 峰值 ${hm(peak)} · 合计 ${hm(sum)}`
      : `${year} 年 · 暂无记录`;
    const sumEl = $('hx-sum');
    if (sumEl) sumEl.textContent = sumText;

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

  function renderHealth() {
    const h = state.meta.health ?? {};
    const s = state.meta.stats ?? {};
    const items = [
      ['最新快照日', state.meta.last_snapshot_date ?? '—', ''],
      ['每日记录天数', s.tracked_days ?? 0, ''],
      ['漏采合并天数', h.gap_days ?? 0, (h.gap_days ?? 0) > 0 ? 'warn' : 'ok'],
      ['低置信度天数', h.low_confidence_days ?? 0, (h.low_confidence_days ?? 0) > 0 ? 'warn' : 'ok'],
      ['手动修正天数', h.manual_days ?? 0, ''],
      ['中文名覆盖', h.name_overrides ?? 0, ''],
    ];
    $('health').innerHTML = items
      .map(([l, v, cls]) => `<div class="h-item"><div class="h-label">${l}</div><div class="h-value ${cls}">${v}</div></div>`)
      .join('');
  }

  function download(name, content) {
    const blob = new Blob(['\ufeff' + content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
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

  /* ---------- #21 周目标与节奏 ---------- */
  function weekMinutes(offset) {
    const start = addDaysStr(weekStart(todayStr()), offset * 7);
    let sum = 0;
    for (let i = 0; i < 7; i++) sum += state.days.get(addDaysStr(start, i))?.total_minutes ?? 0;
    return sum;
  }

  function renderPace() {
    const box = $('pace');
    if (!box) return;
    const cur = weekMinutes(0);
    const prev = weekMinutes(-1);
    const ratio = prev > 0 ? cur / prev : 0;
    const delta = prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null;
    const deltaTxt = delta === null ? '上周没有记录' : delta >= 0 ? `比上周多 ${delta}%` : `比上周少 ${-delta}%`;
    /* 第 173 轮：用户要求删掉周目标，环改成「本周 / 上周」的比值；
       超过 1 倍时多画一圈（最多 3 圈），内圈用不同颜色区分。 */
    const radii = [26, 18, 10];
    let left = ratio;
    let rings = '';
    for (let i = 0; i < radii.length && left > 0; i++) {
      const r = radii[i];
      const C = 2 * Math.PI * r;
      const frac = Math.min(1, left);
      const cls = i === 0 ? 'pr-fill' : `pr-fill pr-fill-${i + 1}`;
      rings += `<circle cx="32" cy="32" r="${r}" class="pr-track"></circle>` +
        `<circle cx="32" cy="32" r="${r}" class="${cls}" stroke-dasharray="${C.toFixed(1)}"` +
        ` stroke-dashoffset="${(C * (1 - frac)).toFixed(1)}"></circle>`;
      left -= 1;
    }
    if (!rings) rings = '<circle cx="32" cy="32" r="26" class="pr-track"></circle>';
    const center = prev > 0 ? `${Math.round(ratio * 100)}%` : '—';
    box.innerHTML = `
      <div class="pace-ring">
        <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">${rings}</svg>
        <div class="pace-num">${center}</div>
      </div>
      <div class="pace-txt">
        <div class="pace-main">本周 ${hm(cur)}</div>
        <div class="pace-sub">${deltaTxt}</div>
      </div>`;
  }

  /* ---------- #15 阶段报告 ---------- */
  function renderReport() {
    const box = $('report');
    if (!box) return;
    const s = state.meta?.stats ?? {};
    const dates = state.allDates;
    const best = s.best_day;
    const cell = (label, value, sub) =>
      `<div class="rp-cell"><div class="rp-label">${label}</div><div class="rp-value">${value}</div>` +
      (sub ? `<div class="rp-sub">${sub}</div>` : '') + '</div>';
    const trackedDays = s.tracked_days ?? dates.length;
    box.innerHTML =
      cell('追踪天数', `${trackedDays} 天`, `${s.active_days ?? 0} 天有记录`) +
      cell('期内总时长', hm(s.total_minutes ?? 0), `日均 ${hm(Math.round((s.total_minutes ?? 0) / Math.max(1, trackedDays)))}`) +
      cell('最长连续', `${s.longest_streak ?? 0} 天`, `当前 ${s.current_streak ?? 0} 天`) +
      cell('最佳单日', best ? hm(best.minutes) : '—', best ? best.date : '');
    renderPace();
  }

  /* ---------- #19 深链 ---------- */
  function syncHash() {
    const next = '#/' + state.view;
    if (location.hash !== next) history.replaceState(null, '', next);
  }

  function applyHash() {
    const h = (location.hash || '').replace(/^#\/?/, '');
    if (!h) return false;
    const seg = h.split('/').filter(Boolean);
    const view = ['lifetime', 'recent', 'ach', 'timeline', 'data', 'replay'].includes(seg[0]) ? seg[0] : null;
    if (!view) return false;
    // 第 115 轮：'g/<appid>' 段已废弃（单游戏下钻整条线删除），带了也只按视图处理
    switchView(view, { instant: true });
    return true;
  }

  /* 第 249 轮：史蒂夫头像双向切换「游戏时长 ↔ 玩了什么」，取代原返回按钮 */
  function rpSyncSteve() {
    const steve = $('steve-replay');
    if (!steve) return;
    const inReplay = state.view === 'replay';
    const label = inReplay ? '返回游戏时长' : '打开玩了什么 · 月度游戏回顾';
    steve.setAttribute('aria-label', label);
    steve.setAttribute('title', inReplay ? '返回游戏时长' : '玩了什么 · 月度回顾');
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
    // 第 85 轮：游戏库卡恢复独立视图后，点击绑定也要回来（第 83 轮删卡时被一并移除）
    const gamesCard = $('card-games');
    if (gamesCard) gamesCard.addEventListener('click', () => switchView('timeline'));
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
    }
    /* 第 203 轮：移动端底部 tab —— 只调已有的 switchView，不新开一套路由 */
    const mtabs = $('mtabs');
    if (mtabs) {
      mtabs.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-view]');
        if (!b) return;
        switchView(b.dataset.view);
      });
    }
    const gdScrim = $('gd-scrim'), gdClose = $('gd-close');
    if (gdScrim) gdScrim.addEventListener('click', closeGameDrawer);
    if (gdClose) gdClose.addEventListener('click', closeGameDrawer);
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
    cap.src = CAPSULE(appid);

    const kpi = (k, v, x) =>
      `<div class="gd-kpi"><div class="gd-kpi-k">${k}</div>` +
      `<div class="gd-kpi-v">${v}</div>` +
      (x ? `<div class="gd-kpi-x">${x}</div>` : '') + `</div>`;
    $('gd-kpis').innerHTML =
      kpi('累计时长', hm(meta.lifetime_minutes)) +
      kpi('记录内', hm(tracked)) +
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
    $('gd-bars').innerHTML = weeks
      .map((w, i) => {
        const h = w.minutes ? Math.max(3, Math.round((w.minutes / max) * 100)) : 0;
        const hot = max > 0 && w.minutes === max ? ' hot' : '';
        const mon = w.start.slice(5).replace('-', '/');
        const tip = w.minutes
          ? `${w.start} 起那一周 · ${hm(w.minutes)}`
          : `${w.start} 起那一周 · 无记录`;
        /* 460px 宽下每列只有约 29px，「09/21」正好占满，12 个标签会连成一串。
           改为隔一个标一次（从右往左数偶数位），末周永远显示 —— 6~7 个标签才读得开。 */
        const showX = (weeks.length - 1 - i) % 2 === 0;
        return (
          `<div class="gd-bar-col${hot}" title="${tip}">` +
          `<div class="gd-bar" style="height:${h}%"></div>` +
          `<div class="gd-bar-x">${showX ? mon : ''}</div></div>`
        );
      })
      .join('');
    $('gd-week-note').textContent = weeks.length ? `合计 ${hm(tracked)}` : '';

    const achBox = $('gd-ach'), achNote = $('gd-ach-note');
    achBox.innerHTML = '<p class="gd-empty">读取中…</p>';
    achNote.textContent = '';
    ensureAchDetail().then(() => {
      if (gdAppid !== String(appid)) return;   // 期间用户又点了别的游戏
      const rec = state.ach?.games?.[appid];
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
    $('gd-close').focus({ preventScroll: true });
  }

  function closeGameDrawer() {
    const box = $('gd');
    if (!box || !box.classList.contains('is-open')) return;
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
      /* 第 203 轮：移动端底部 tab 与顶部卡片共用同一状态，切哪个都要同步 */
      document.querySelectorAll('#mtabs button[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
      if (v === 'recent') renderDrill();
      if (v === 'ach') {
        // 成就**明细**（285KB）按需加载：首屏只带 stats 摘要，这里才去取 games。
        // 先同步渲染一次（显示摘要 + "加载中"），到位后再渲染一次（填充明细列表）。
        renderAch();
        if (!state.achReady) {
          ensureAchDetail().then(() => {
            if (state.view !== 'ach') return; // 用户已切走就不必重绘
            renderAch();
            buildAchSelect();
          });
        }
      }
      if (v === 'timeline') renderTimeline();
      if (v === 'data') renderReport();
      if (v === 'lifetime') fitRankRows();
      if (v === 'replay') {
        renderReplay();
        // 成就明细按需加载（与成就页共用同一 Promise），到位后重绘本月成就
        if (!state.achReady) {
          ensureAchDetail().then(() => {
            if (state.view === 'replay') renderReplay();
          });
        }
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

    /* 热力图（第 111 轮换成一年点阵）：
       悬停出气泡、点击在点阵下方展开当天游戏列表；再点同一天 = 收起。
       未采集的日子（.lna）没有 role/tabindex，不参与交互。 */
    const hxGrid = $('hx-grid');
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
        /* 第 113 轮（用户：点开当天后「上方元素会跳一下很突兀」）：
           原来无条件 scrollIntoView({block:'nearest'}) 会把列表底边拽进视口，
           整页跟着上滚 200~300px。现在只有「列表头完全在视口外」才轻推一下，
           且只推到头行露出来为止 —— 头行本来就在视野里时一步都不滚。 */
        const box = $('hx-day');
        if (box && !box.hidden) {
          const head = box.querySelector('.hx-day-head') || box;
          const r = head.getBoundingClientRect();
          const vh = window.innerHeight;
          if (r.top > vh - 24) {
            const dy = Math.min(r.top - 96, r.top - vh + 96);
            if (dy > 0) window.scrollBy({ top: dy, behavior: 'smooth' });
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
    const hxYearSel = $('hx-year');
    if (hxYearSel) {
      hxYearSel.addEventListener('change', (e) => {
        state.drill.year = Number(e.target.value);
        state.drill.sel = null;
        hxTipHide();
        renderDrill();
      });
    }
    /* 窗口变化只重算「格子/间距/月份间隙」三个变量，不重绘 365 个节点 */
    let hxResizeT = 0;
    window.addEventListener('resize', () => {
      clearTimeout(hxResizeT);
      hxResizeT = setTimeout(() => {
        fitRankRows();
        const geo = $('hx-root')?.dataset.geo;
        if (!geo) return;
        const [c, s] = geo.split('|').map(Number);
        if (c > 0) hxFit(c, s);
      }, 160);
    });

    const hxDayBox = $('hx-day');
    if (hxDayBox) {
      hxDayBox.addEventListener('click', (e) => {
        if (!e.target.closest('#hx-day-x')) return;
        state.drill.sel = null;
        renderDrill();
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        hxTipHide();
        if (state.drill.sel) { state.drill.sel = null; renderDrill(); }
      }
    });

    // 网站名：点击返回顶部（键盘 Enter / 空格同样支持）
    const titleHome = $('site-title');
    if (titleHome) {
      const backTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });
      titleHome.addEventListener('click', backTop);
      titleHome.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          backTop();
        }
      });
    }

    // 第 104 轮：热力图只归属「最近游玩」，只能由该卡进入；游戏时长卡只负责回到累计榜。
    // 第 115 轮：单游戏下钻整条线已删除，本卡更不需要任何跳转分支。
    $('card-lifetime').addEventListener('click', () => {
      if (state.view !== 'lifetime') switchView('lifetime');
    });
    $('card-recent').addEventListener('click', () => switchView('recent'));
    $('card-ach').addEventListener('click', () => switchView('ach'));
    $('card-data').addEventListener('click', () => switchView('data'));

    // 成就页：游戏筛选
    $('ach-game').addEventListener('change', (e) => {
      state.achFilter = e.target.value || null;
      renderAch();
    });

    /* 第 115 轮（用户：「从累计榜点进某款游戏时没反应，不可点击」）：
       榜单整行不再挂点击（原来点行会下钻到该游戏的热力图）。
       现在行只是展示 + 悬停换底纹（setHero），cursor 也回到默认。 */

    /* 第 87 轮：「最近游玩」列表原本唯一的交互（首行那枚日历入口）已删除，
       该列表现在**没有任何点击行为**，所以这里不再挂监听器（原来那条
       `#recent-list` 委托已整体移除），避免留下一个空委托误导下一轮。 */

    // 第 111 轮：月份翻页（‹ ›）已随「两月并排日历」一起移除，
    // 现在由点阵上方的年份选择器切换范围。

    $('btn-csv-daily').addEventListener('click', () => download('steam-daily.csv', csvDaily()));
    $('btn-csv-lifetime').addEventListener('click', () => download('steam-games-lifetime.csv', csvLifetime()));
  }

  /* ---------- 第 248 轮：玩了什么（月度游戏活动 + 成就解锁，史蒂夫头像进入） ----------
     数据全部来自首屏已有的 state.days / state.meta，成就明细复用 ensureAchDetail()，
     不新增数据管线。UI 参考 Steam Replay 的章节式大数字 + 占比条，配色沿用暖阳米。 */
  let rpMonth = null;
  let rpDayInfo = new Map();

  function rpMonthList() {
    return (state.meta?.months || []).slice().sort();
  }

  /* 第 249 轮：每日活动柱状图悬停详情气泡（所有柱子，含 0 分钟的日子）。
     气泡挂在 body 上用 fixed 定位，避免被卡片容器裁切；鼠标离开 / 重绘时收起、
     滚动时跟着柱子重新定位（不能一 scroll 就隐藏，否则 hover 触发的自动滚动会误杀气泡）。 */
  let rpTipSlot = null;

  function rpTipHide() {
    rpTipSlot = null;
    const t = $('rp-tip');
    if (t) t.style.display = 'none';
  }

  function rpTipPos(slot) {
    const t = $('rp-tip');
    if (!t || t.style.display !== 'block') return;
    const r = slot.getBoundingClientRect();
    const w = t.offsetWidth, h = t.offsetHeight;
    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    let top = Math.min(r.top, r.bottom - 6) - h - 10;
    if (top < 8) top = r.bottom + 10;
    t.style.left = Math.round(left) + 'px';
    t.style.top = Math.round(top) + 'px';
  }

  function rpTipShow(slot) {
    const info = rpDayInfo.get(slot.dataset.day);
    if (!info) return;
    let t = $('rp-tip');
    if (!t) {
      t = document.createElement('div');
      t.id = 'rp-tip';
      t.className = 'rp-tip';
      t.setAttribute('role', 'tooltip');
      document.body.appendChild(t);
      window.addEventListener('scroll', () => {
        if (rpTipSlot && rpTipSlot.isConnected) rpTipPos(rpTipSlot);
        else rpTipHide();
      }, { passive: true });
    }
    const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const d = new Date(info.date + 'T12:00:00');
    const head = Number(info.date.slice(5, 7)) + ' 月 ' + Number(info.date.slice(8, 10)) + ' 日 · ' + week[d.getDay()];
    let body;
    if (!info.minutes && !info.games.length) {
      body = '<div class="rp-tip-empty">当日无游玩记录</div>';
    } else {
      const shown = info.games.slice(0, 5).map((g) =>
        '<div class="rp-tip-game"><span>' + escapeHtml(g.name) + '</span><b>' + hm(g.minutes) + '</b></div>'
      ).join('');
      const more = info.games.length > 5
        ? '<div class="rp-tip-more">另有 ' + (info.games.length - 5) + ' 款游戏</div>' : '';
      body = '<div class="rp-tip-total">当日总时长 <b>' + hm(info.minutes) + '</b></div>' +
        '<div class="rp-tip-list">' + shown + more + '</div>';
    }
    if (info.achs.length) {
      const names = info.achs.slice(0, 3).map((a) => escapeHtml(a.name)).join('、');
      body += '<div class="rp-tip-ach">解锁 ' + info.achs.length + ' 项成就' +
        (names ? '：' + names + (info.achs.length > 3 ? ' 等' : '') : '') + '</div>';
    }
    if (info.note) body += '<div class="rp-tip-note">' + info.note + '</div>';
    t.innerHTML = '<div class="rp-tip-head">' + head + '</div>' + body;
    rpTipSlot = slot;
    t.style.display = 'block';
    rpTipPos(slot);
  }

  function rpAchOf(month) {
    const out = [];
    for (const [appid, g] of Object.entries(state.ach?.games || {})) {
      for (const a of (g.achievements || [])) {
        if (!a.ts) continue;
        const d = new Date(a.ts * 1000);
        const ym = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
        if (ym !== month) continue;
        out.push({
          ...a, appid,
          gameName: g.name || state.meta?.games_index?.[appid]?.name || appid,
          date: String(d.getDate()).padStart(2, '0')
        });
      }
    }
    return out.sort((a, b) => b.ts - a.ts);
  }

  function renderReplay() {
    const root = $('rp-root');
    if (!root) return;
    rpTipHide();
    const months = rpMonthList();
    if (!months.length) { root.innerHTML = '<div class="rp-empty">暂无月度数据</div>'; return; }
    if (!rpMonth || !months.includes(rpMonth)) rpMonth = months[months.length - 1];
    const [y, mo] = rpMonth.split('-');
    const titleMonth = Number(y) + ' 年 ' + Number(mo) + ' 月';

    // 汇总该月每日数据（全量已在 state.days，零网络）
    const days = [];
    for (const [date, day] of state.days) {
      if (date.startsWith(rpMonth + '-') && day) days.push([date, day]);
    }
    days.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    let totalMin = 0, activeDays = 0, newGames = 0;
    let peak = { date: '', min: 0 };
    const byGame = new Map();
    for (const [date, day] of days) {
      const m = Math.max(0, Number(day.total_minutes) || 0);
      totalMin += m;
      if (m > 0) activeDays++;
      if (m > peak.min) peak = { date, min: m };
      for (const g of (day.games || [])) {
        const gm = Math.max(0, Number(g.minutes) || 0);
        if (!gm) continue;
        const id = String(g.appid);
        const cur = byGame.get(id) || {
          appid: id,
          name: g.name || state.meta?.games_index?.[id]?.name || id,
          minutes: 0
        };
        cur.minutes += gm;
        if (g.is_new) newGames++;
        byGame.set(id, cur);
      }
    }
    const games = [...byGame.values()].sort((a, b) => b.minutes - a.minutes);
    const achs = rpAchOf(rpMonth);

    // 最长连续游玩天数（按该月自然日遍历，有记录且 >0 才算）
    const activeSet = new Set(days.filter(([, d]) => (d.total_minutes || 0) > 0).map(([d]) => d));
    const lastDay = Number(days.length ? days[days.length - 1][0].slice(8, 10) : 0);
    let streak = 0, bestStreak = 0;
    for (let i = 1; i <= lastDay; i++) {
      const ds = rpMonth + '-' + String(i).padStart(2, '0');
      if (activeSet.has(ds)) { streak++; bestStreak = Math.max(bestStreak, streak); }
      else streak = 0;
    }

    const hours = (totalMin / 60).toFixed(1);
    const achReady = state.achReady;
    const lede = totalMin > 0
      ? '这个月你打开了 <strong>' + games.length + ' 款游戏</strong>，投入 <strong>' + hours +
        ' 小时</strong>，在 ' + activeDays + ' 天里留下了记录，' +
        (achReady ? '还解锁了 <strong>' + achs.length + ' 项成就</strong>。' : '成就明细载入中…')
      : '这个月还没有游戏记录。';
    // 第 249 轮：月份列表改为左右箭头（首尾月禁用边界按钮）
    const mi = months.indexOf(rpMonth);
    const atFirst = mi <= 0, atLast = mi >= months.length - 1;
    const navHtml =
      '<div class="rp-nav" role="group" aria-label="切换月份">' +
      '<button type="button" class="rp-arrow" id="rp-prev" aria-label="上一月"' +
      (atFirst ? ' disabled' : '') + '>‹</button>' +
      '<span class="rp-nav-label">' + titleMonth + '</span>' +
      '<button type="button" class="rp-arrow" id="rp-next" aria-label="下一月"' +
      (atLast ? ' disabled' : '') + '>›</button>' +
      '</div>';

    const pie = ['var(--pie-1)', 'var(--pie-2)', 'var(--pie-3)'];
    const topsHtml = games.slice(0, 3).map((g, i) => {
      const pct = totalMin > 0 ? Math.round((g.minutes / totalMin) * 100) : 0;
      return '<div class="rp-top">' +
        '<img class="rp-top-cover" src="' + CAPSULE(g.appid) + '" srcset="' + CAPSULE_SET(g.appid) +
        '" alt="" loading="lazy" decoding="async">' +
        '<div class="rp-top-body">' +
        '<div class="rp-top-rank">NO. ' + (i + 1) + '</div>' +
        '<div class="rp-top-name" title="' + escapeHtml(g.name) + '">' + escapeHtml(g.name) + '</div>' +
        '<div class="rp-top-hours">' + (g.minutes / 60).toFixed(1) + '<small>小时</small></div>' +
        '<div class="rp-top-bar"><span style="width:' + pct + '%;background:' + pie[i] + '"></span></div>' +
        '<div class="rp-top-pct">占本月 ' + pct + '%</div>' +
        '</div></div>';
    }).join('');

    // 该月全部自然日的柱状图 + 悬停详情数据（当日游戏明细、成就、采集备注）
    const achByDate = new Map();
    for (const a of achs) {
      const k = rpMonth + '-' + a.date;
      if (!achByDate.has(k)) achByDate.set(k, []);
      achByDate.get(k).push(a);
    }
    rpDayInfo = new Map();
    const barMax = Math.max(1, peak.min);
    const barSlots = [];
    for (let i = 1; i <= lastDay; i++) {
      const ds = rpMonth + '-' + String(i).padStart(2, '0');
      const day = state.days.get(ds);
      const m = Math.max(0, Number(day?.total_minutes) || 0);
      const h = m > 0 ? Math.max(4, Math.round((m / barMax) * 100)) : 0;
      const gamesOfDay = (day?.games || [])
        .filter((g) => (Number(g.minutes) || 0) > 0)
        .map((g) => ({
          name: g.name || state.meta?.games_index?.[String(g.appid)]?.name || String(g.appid),
          minutes: Number(g.minutes) || 0
        }))
        .sort((a, b) => b.minutes - a.minutes);
      const dayAchs = achByDate.get(ds) || [];
      const note = day && (day.confidence === 'low' || (Number(day.span_days) || 1) > 1)
        ? ((Number(day.span_days) || 1) > 1 ? '含 ' + day.span_days + ' 天补采' : '低置信度') : '';
      rpDayInfo.set(ds, { date: ds, minutes: m, games: gamesOfDay, achs: dayAchs, note });
      const aria = ds + '，' + hm(m) + (gamesOfDay.length ? '，' + gamesOfDay.map((g) => g.name + ' ' + hm(g.minutes)).join('、') : '');
      barSlots.push('<div class="rp-bar-slot' + (m === 0 ? ' is-zero' : '') +
        (m === peak.min && m > 0 ? ' is-peak' : '') + '" data-day="' + ds +
        '" tabindex="0" aria-label="' + escapeHtml(aria) + '">' +
        '<div class="rp-bar" style="height:' + h + '%"></div></div>');
    }

    const achHtml = achs.length
      ? achs.map((a) =>
          '<div class="rp-ach">' +
          (a.icon ? '<img class="rp-ach-img" src="' + escapeHtml(a.icon) + '" alt="" loading="lazy" decoding="async">' : '') +
          '<div class="rp-ach-main">' +
          '<div class="rp-ach-name" title="' + escapeHtml(a.name) + '">' + escapeHtml(a.name) + '</div>' +
          '<div class="rp-ach-game">' + escapeHtml(a.gameName) + '</div>' +
          '<div class="rp-ach-meta">' + a.date + ' 日 · ' + (a.percent != null ? a.percent + '% 玩家拥有' : '已解锁') + '</div>' +
          '</div></div>'
        ).join('')
      : '<div class="rp-empty">' + (state.achReady ? '这个月还没有解锁成就' : '成就明细加载中…') + '</div>';

    root.innerHTML =
      '<div class="rp-toolbar">' + navHtml + '</div>' +
      '<div class="rp-hero"><p class="rp-kicker">STEAM REPLAY · 玩了什么</p>' +
      '<h2 class="rp-title"><em>' + titleMonth + '</em></h2>' +
      '<p class="rp-lede">' + lede + '</p></div>' +
      '<div class="rp-stats">' +
      '<div class="rp-stat"><div class="rp-stat-num">' + hours + '<small>小时</small></div><div class="rp-stat-label">本月总时长</div></div>' +
      '<div class="rp-stat"><div class="rp-stat-num">' + activeDays + '<small>天</small></div><div class="rp-stat-label">有游玩记录</div></div>' +
      '<div class="rp-stat"><div class="rp-stat-num">' + games.length + '<small>款</small></div><div class="rp-stat-label">玩过的游戏</div></div>' +
      '<div class="rp-stat"><div class="rp-stat-num">' + (achReady ? achs.length + '<small>项</small>' : '…') + '</div><div class="rp-stat-label">解锁成就</div></div>' +
      '</div>' +
      '<section class="rp-section"><div class="rp-sec-head"><h3 class="rp-sec-title">最常玩</h3>' +
      '<span class="rp-sec-sub">按本月游玩时长排名</span></div>' +
      '<div class="rp-tops">' + (topsHtml || '<div class="rp-empty">本月暂无游玩数据</div>') + '</div></section>' +
      '<section class="rp-section"><div class="rp-sec-head"><h3 class="rp-sec-title">每日活动</h3>' +
      '<span class="rp-sec-sub">' + titleMonth + ' · 柱高为当日时长</span></div>' +
      '<div class="rp-days"><div class="rp-bars">' + barSlots.join('') + '</div>' +
      '<div class="rp-bar-labels"><span>1 日</span><span>' + lastDay + ' 日</span></div></div></section>' +
      '<div class="rp-highlights">' +
      '<div class="rp-hl"><div class="rp-hl-v">' + bestStreak + ' 天</div><div class="rp-hl-k">最长连续游玩</div></div>' +
      '<div class="rp-hl"><div class="rp-hl-v">' + (peak.min ? hm(peak.min) : '—') + '</div><div class="rp-hl-k">单日峰值' + (peak.date ? ' · ' + peak.date.slice(5) : '') + '</div></div>' +
      '<div class="rp-hl"><div class="rp-hl-v">' + new Set(days.flatMap(([, d]) => (d.games || []).filter((g) => g.is_new).map((g) => String(g.appid)))).size + ' 款</div><div class="rp-hl-k">本月新玩</div></div>' +
      '</div>' +
      '<section class="rp-section"><div class="rp-sec-head"><h3 class="rp-sec-title">成就解锁</h3>' +
      '<span class="rp-sec-sub">' + titleMonth + ' · ' + (achReady ? '共 ' + achs.length + ' 项' : '载入中') + '</span></div>' +
      '<div class="rp-ach-grid">' + achHtml + '</div></section>';

    const step = (d) => {
      const k = months.indexOf(rpMonth) + d;
      if (k < 0 || k >= months.length) return;
      rpMonth = months[k];
      renderReplay();
    };
    $('rp-prev')?.addEventListener('click', () => step(-1));
    $('rp-next')?.addEventListener('click', () => step(1));
    // 柱状图悬停 / 键盘聚焦显示当日详情
    const bars = root.querySelector('.rp-bars');
    if (bars) {
      bars.addEventListener('mouseover', (e) => {
        const s = e.target.closest('.rp-bar-slot');
        if (s) rpTipShow(s);
      });
      bars.addEventListener('mouseleave', rpTipHide);
      bars.addEventListener('focusin', (e) => {
        const s = e.target.closest('.rp-bar-slot');
        if (s) rpTipShow(s);
      });
      bars.addEventListener('focusout', rpTipHide);
    }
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
      renderAch();      // 此处只有 stats 摘要，成就页显示骨架
      renderHealth();
      renderGameShare();  // 第 173 轮：前 5 名 + Others 时长占比饼图
      buildAchSelect();
      // 第 83 轮新增块：热力图 / 勋章墙 / 推荐 / 阶段报告，以及新交互的一次性绑定
      bindMore();
      renderBadges();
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
