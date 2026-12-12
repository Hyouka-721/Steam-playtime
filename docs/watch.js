/* ============================================================
   My Watch List · 渲染与交互（2026-10-24 新建）
   数据唯一来源：data/watch.json（结构见文件内注释 / README）
   · 网格视图：豆瓣式海报墙（2:3 固定比例，避免不同尺寸图把网格拉歪）
   · 时间轴视图：按 watched_at 倒序 + 年月分组
   · 两种视图共用同一份内存数据，只是渲染函数不同
   第 75 轮（性能 + 默认态）：
   · 海报响应式变体：poster_320 / poster_480（可选，缺省回退 base），
     网格用 srcset + sizes 按 DPR/栏宽选图；时间轴缩略图直接用 320 变体
   · 默认态改为「网格视图 + 评分序」，且不再跨刷新持久化
     （用户明确要求默认展示网格、默认按评分排序；会话内切换仍生效）
   第 91 轮（A3 上映日期 / A4 年报 / A8 兼容双轨分片 / A9 防重复）：
   · A8：data/watch.json 仍是**权威写入源**；data/watch/manifest.json + <年>.json
     是它的按年投影。首屏优先并行读分片，任一步失败自动回退整份主文件，
     所以 30 个既有套件、GitHub 网页直接编辑 JSON 的路径都不受影响。
   · A4：第三个视图「年报」，与史蒂夫的两态切换互不干扰，全部数字由 ALL 派生。
   ============================================================ */
(function () {
  'use strict';

  var DATA_URL = 'data/watch.json';                       // A8：权威主文件（回退源 + 录入写入点）
  var SHARD_DIR = 'data/watch/';                          // A8：按观影年份切出的投影目录
  var SHARD_MANIFEST = SHARD_DIR + 'manifest.json';
  var GH_SHARD_DIR = 'docs/data/watch/';                  // A8：Contents API 里的对应路径
  var KIND_KEY = 'watch-kind';
  // 第 75 轮：LAYOUT_KEY / SORT_KEY 已废弃——视图与排序不写 localStorage，
  // 每次加载都回到默认（网格 + 评分序）。kind（筛选类别）仍持久化。
  var EAGER_N = 6;          // 前 N 张图改为 eager + high，其余懒加载
  // 网格卡片实测渲染宽：390→170 / 860→265 / 1280→233 / 1440→265（5 列）
  var SIZES_ATTR = '(max-width: 480px) 45vw, (max-width: 860px) 32vw, (min-width: 1440px) 266px, 234px';

  var gridEl = document.getElementById('w-grid');
  var tlEl = document.getElementById('w-tl');
  var emptyEl = document.getElementById('w-empty');
  var updatedEl = document.getElementById('w-updated');
  var countEl = document.getElementById('w-total');   // 第 82 轮：页脚「共 N 部影视剧」
  // 2026-10-24 第 56 轮：网格 / 时间轴改由史蒂夫头像单选切换（原 .w-layout-btn 组已删除），
  // 头像同时负责 aria-pressed 与 title / aria-label 的动态同步。
  var avatarEl = document.getElementById('w-avatar');
  var kindBtns = Array.prototype.slice.call(document.querySelectorAll('.w-seg-btn'));
  // 第 72 轮：排序切换取代原「共 N 部」计数条（.w-count 已删），只作用于网格视图
  var sortEl = document.getElementById('w-sort');
  /* 第 204 轮：「视图」「翻一部」复用了 .w-sort-btn 的样式，但**不是**排序按钮 ——
     按 data-sort 精确取，否则非网格视图里它们会被排序逻辑一起隐藏（实测就是这样丢的）。 */
  var sortBtns = Array.prototype.slice.call(document.querySelectorAll('.w-sort-btn')).filter(function (b) {
    return b.hasAttribute('data-sort');
  });
  // 第 91 轮 A4：年报视图（独立开关，不参与 layout 的 grid|timeline 两态）
  var statsEl = document.getElementById('w-stats');
  var statsBtnEl = document.getElementById('w-stats-btn');
  var titleListEl = document.getElementById('w-title-list');   // 第 91 轮 A9：已有片名联想
  /* 第 204 轮：手札 / 放映厅 / 视图菜单 / 那年今日 / 翻一部 */
  var notesEl = document.getElementById('w-notes');
  var theaterEl = document.getElementById('w-theater');
  var viewBtnEl = document.getElementById('w-view-btn');
  var viewMenuEl = document.getElementById('w-view-menu');
  var annoEl = document.getElementById('w-anno');
  var annoTextEl = document.getElementById('w-anno-t');
  var annoGoEl = document.getElementById('w-anno-go');
  var flipEl = document.getElementById('w-flip');
  var flipCardEl = document.getElementById('w-flip-card');
  var flipImgEl = document.getElementById('w-flip-img');
  var flipTitleEl = document.getElementById('w-flip-title');
  var flipMetaEl = document.getElementById('w-flip-meta');
  var flipNoteEl = document.getElementById('w-flip-note');
  var flipTagsEl = document.getElementById('w-flip-tags');
  var flipReturnFocus = null;

  var ALL = [];             // 全量数据（已按观影时间倒序，同日按上传时间正序）
  /* 第 204 轮：布局从两态扩到四态 grid | timeline | notes | theater。
     头像仍只切 grid ⇄ timeline（旧套件守着 aria-pressed 的布尔契约），
     另外两态走顶部的「视图」菜单。 */
  var layout = 'grid';
  var thIdx = 0;            // 放映厅当前序号
  var yearLead = {};        // 年份卷轴每年抽中的那句短评（本次页面生命周期内固定）
  var flipPool = [];        // 翻一部的候选（跟随当前类型筛选）
  var kind = 'all';
  var sort = 'rating';      // 第 75 轮：默认评分序（time|rating），不持久化
  var statsOn = false;      // 第 91 轮 A4：年报是否展开
  /* 第 153 轮：年份筛选已删（用户要求固定展示全部年份），不再有 statsYear 状态。 */
  var dupArmed = false;     // 第 91 轮 A9：重名两段式确认
  /* 第 104 轮：年度歌单。数据与观影记录相互独立，放在 data/songs.json；
     用户稍后按年份录入（每年 10 首），页面不编造任何歌曲。 */
  var SONGS_URL = 'data/songs.json';
  var SONGS = [];           // normalizeSongs 之后的年份分组（按年份倒序）

  /* ---------- 工具 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // watched_at 允许 "2026-10-20" / "2026-10" / "2026" 三种粒度，
  // 补零成定长串再比较，保证可排序且粒度不同也能混排
  function sortKey(d) {
    var m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(String(d || '').trim());
    if (!m) return '0000-00-00';
    return m[1] + '-' + (m[2] || '00') + '-' + (m[3] || '00');
  }

  /* ---------- 第 72 轮：排序 ----------
     added_at = 上传时间（录入这条记录的时间，ISO 8601 本地串，如 2026-10-25T12:46:43+08:00）。
     同日记录按上传时间正序（先上传居前）；解析不了的时间串按 0 处理（排最前，兼容旧数据）。 */
  function stampKey(s) {
    var t = Date.parse(String(s || ''));
    return isNaN(t) ? 0 : t;
  }
  function ratingVal(it) {
    var n = Number(it && it.rating);
    return isFinite(n) && n > 0 ? n : -1;   // 无评分沉底
  }
  /* ---------- 第 78 轮：手动「排序」值 ----------
     order ∈ [0,5] 的整数，越小越靠前；缺字段 / 空串 / 非整数 / 越界 一律当 3。
     默认值在「读取时」生效（不要求数据里一定有这个字段），所以老数据零迁移。 */
  var ORDER_DEFAULT = 3;
  function orderVal(it) {
    var raw = it == null ? null : it.order;
    if (raw == null || raw === '') return ORDER_DEFAULT;
    var n = Number(raw);
    if (!isFinite(n) || Math.floor(n) !== n || n < 0 || n > 5) return ORDER_DEFAULT;
    return n;
  }
  // 排序值升序；相等返回 0（交给下一级 tie-break）
  function cmpOrder(a, b) {
    return orderVal(a) - orderVal(b);
  }
  // 末级兜底：上传时间正序 → id 字典序
  function cmpAdded(a, b) {
    var s = stampKey(a.added_at) - stampKey(b.added_at);
    if (s !== 0) return s;
    return String(a.id || '').localeCompare(String(b.id || ''));
  }
  // 默认序：观影时间倒序 → 同日按「排序」升序 → 上传时间正序 → id 字典序稳定收尾
  function cmpTime(a, b) {
    var d = sortKey(b.watched_at).localeCompare(sortKey(a.watched_at));
    if (d !== 0) return d;
    var o = cmpOrder(a, b);
    if (o !== 0) return o;
    return cmpAdded(a, b);
  }
  // 评分序：高评分在前（无评分沉底），并列按「排序」升序，再回落默认序
  function cmpRating(a, b) {
    var vb = ratingVal(b), va = ratingVal(a);
    if (vb !== va) return vb - va;
    var o = cmpOrder(a, b);
    if (o !== 0) return o;
    return cmpTime(a, b);
  }
  function ordered(list) {
    return list.slice().sort(sort === 'rating' ? cmpRating : cmpTime);
  }

  function monthKey(d) {
    var m = /^(\d{4})(?:-(\d{2}))?/.exec(String(d || '').trim());
    if (!m) return '';
    return m[2] ? m[1] + '-' + m[2] : m[1];
  }

  function monthLabel(key) {
    var m = /^(\d{4})(?:-(\d{2}))?$/.exec(key || '');
    if (!m) return '时间未知';
    return m[2] ? m[1] + ' 年 ' + parseInt(m[2], 10) + ' 月' : m[1] + ' 年';
  }

  // 第 73 轮：新增「番剧」类别（动画剧集），kind 三选一 movie|series|anime
  function kindLabel(k) {
    return k === 'series' ? '剧集' : k === 'anime' ? '番剧' : '电影';
  }

  // 第 66 轮：统一保留一位小数 —— 9 显示成 9.0、8.5 仍是 8.5，整数不再省略小数位
  function scoreHtml(r, cls) {
    var n = Number(r);
    if (!isFinite(n) || n <= 0) return '';
    return '<span class="' + (cls || 'poster-score') + '"><i>★</i>' + n.toFixed(1) + '</span>';
  }

  // 第 66 轮：网格视图不再显示上映年份，观看日期挪到片名同排右侧 → subLine 退休；
  // 上映字段（时间轴用）优先取完整日期 release_date，没有才退回 year
  function releaseText(it) {
    if (it.release_date) return String(it.release_date);
    return it.year ? String(it.year) : '';
  }

  /* ---------- 筛选后的数据 ---------- */
  function visible() {
    return (kind === 'all') ? ALL : ALL.filter(function (it) { return (it.kind || 'movie') === kind; });
  }

  /* ---------- 图片加载态（淡入 / 失败降透明度） ---------- */
  function wireImages(root) {
    var imgs = root.querySelectorAll('img');
    Array.prototype.forEach.call(imgs, function (img) {
      if (img.complete && img.naturalWidth > 0) {
        img.classList.add('is-loaded', 'is-instant');
      } else {
        /* 第 163 轮：缓存命中的图片常在插入时 complete 仍为 false，要等 load 事件。
           判据用 Resource Timing 的 transferSize：缓存命中 = 0 字节传输 → 直接显示
           跳过淡入；真实网络加载（transferSize>0）→ is-loaded 柔和淡入。
           注意必须在 class 变化前决定：load 回调里同时加 is-loaded + is-instant，
           CSS 里 is-instant 覆盖 opacity 过渡，opacity 立刻 0→1 无动画。
           （耗时阈值试过不可靠：本地缓存命中也要 159~223ms，区分不了网络加载。） */
        img.addEventListener('load', function () {
          img.classList.add('is-loaded');
          var fromCache = false;
          try {
            var hits = performance.getEntriesByName(img.currentSrc || img.src, 'resource');
            fromCache = hits.length > 0 && hits[hits.length - 1].transferSize === 0;
          } catch (e) {}
          if (fromCache) img.classList.add('is-instant');
        }, { once: true });
        img.addEventListener('error', function () {
          img.classList.add('is-loaded');
          img.style.opacity = '.22';   // 图挂了也保持版式，不做破图图标
        }, { once: true });
      }
    });
  }

  /* ---------- 网格视图 ---------- */
  // 第 75 轮：响应式候选。变体由 scripts/watch-variants.mjs 生成（只缩不放，
  // WebP q80），JSON 里记 poster_320 / poster_480；老数据没有这两个字段时
  // 只列 base 一档，行为与之前完全一致。
  function posterSrcset(it) {
    var c = [];
    if (it.poster_320) c.push(it.poster_320 + ' 320w');
    if (it.poster_480) c.push(it.poster_480 + ' 480w');
    if (it.poster) c.push(it.poster + ' ' + (it.poster_w || 640) + 'w');
    return c.join(', ');
  }
  function renderGrid(list) {
    gridEl.innerHTML = list.map(function (it, i) {
      var eager = i < EAGER_N;
      var dim = (it.poster_w ? ' width="' + esc(it.poster_w) + '"' : '') +
                (it.poster_h ? ' height="' + esc(it.poster_h) + '"' : '');
      var srcset = posterSrcset(it);
      return '' +
        '<article class="poster">' +
          '<div class="poster-pic">' +
            '<img src="' + esc(it.poster) + '" alt="' + esc(it.title) + '"' +
              (srcset ? ' srcset="' + esc(srcset) + '" sizes="' + SIZES_ATTR + '"' : '') +
              dim +
              (eager ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"') +
              ' decoding="async">' +
          '</div>' +
          '<div class="poster-head">' +
            '<h3 class="poster-name">' + esc(it.title) + '</h3>' +
            /* 第 90 轮：评分从海报右下角搬进标题行，紧跟片名（空格由 CSS 的
               gap 8px + margin-left 4px 固定，不靠裸空格字符）；
               时间轴仍走 tl-score，不受这次迁移影响。 */
            scoreHtml(it.rating) +
            (it.watched_at ? '<span class="poster-date">' + esc(it.watched_at) + '</span>' : '') +
          '</div>' +
          (it.note ? '<p class="poster-note">' + esc(it.note) + '</p>' : '') +
        '</article>';
    }).join('');
    wireImages(gridEl);
  }

  /* ---------- 时间轴视图 ---------- */
  function renderTimeline(list) {
    var groups = [];
    var map = {};
    list.forEach(function (it) {
      var k = monthKey(it.watched_at) || '';
      if (!map[k]) { map[k] = []; groups.push(k); }
      map[k].push(it);
    });

    /* 第 204 轮「年份卷轴」：时间轴已按月分组，这里在每年开头再插一卷。
       卷首不放统计，放一句「当年最长的那条短评」—— 九年就是九卷。 */
    var byYear = {};
    list.forEach(function (it) {
      var y = String(it.watched_at || '').slice(0, 4);
      if (!y) return;
      (byYear[y] = byYear[y] || []).push(it);
    });
    var leadOf = {}, metaOf = {};
    Object.keys(byYear).forEach(function (y) {
      var arr = byYear[y];
      /* 第 204 轮修订 B（用户：「彻底删除那部分，替换成随机的短评」）：
         原来固定取「当年最长的一条短评」—— 每次刷新都是同一句，一句话被钉成了装饰。
         改为随机取一条。但必须**每年只抽一次并缓存**：paint() 会随类型筛选 / 排序反复执行，
         每次重抽会让卷首的句子来回跳（实测算过，切一次类型就换一句）。
         缓存只在本次页面生命周期内有效 —— 刷新才重新抽，「随机」发生在访问之间，不是渲染之间。
         太短的短评（「？」「心灵的力量」）撑不起卷首，优先从 ≥8 字的里抽。 */
      if (!yearLead[y]) {
        var pool = arr.filter(function (it) {
          return it.note && String(it.note).trim().length >= 8;
        });
        if (!pool.length) {
          pool = arr.filter(function (it) { return it.note && String(it.note).trim(); });
        }
        yearLead[y] = pool.length
          ? String(pool[Math.floor(Math.random() * pool.length)].note).trim()
          : '';
      }
      var lead = yearLead[y];
      leadOf[y] = lead.length > 46 ? lead.slice(0, 46) + '…' : lead;
      var rated = arr.filter(function (x) { return typeof ratingVal(x) === 'number' && ratingVal(x) > 0; });
      var avg = rated.length
        ? (rated.reduce(function (a, x) { return a + ratingVal(x); }, 0) / rated.length).toFixed(1)
        : '—';
      metaOf[y] = y + ' 年 · ' + arr.length + ' 部 · 均分 ' + avg;
    });
    var lastYear = null;

    tlEl.innerHTML = groups.map(function (k) {
      var y = String(k || '').slice(0, 4);
      var head = '';
      if (y && y !== lastYear) {
        lastYear = y;
        head = '<div class="tl-year-head">' +
                 '<div class="tl-year-meta">' + esc(metaOf[y] || y) + '</div>' +
                 (leadOf[y] ? '<p class="tl-year-lead">' + esc(leadOf[y]) + '</p>' : '') +
               '</div>';
      }
      var rows = map[k].map(function (it) {
        return '' +
          '<article class="tl-item" data-id="' + esc(it.id || '') + '"' +
            ' role="button" tabindex="0" aria-label="编辑《' + esc(it.title) + '》">' +
            '<div class="tl-thumb">' +
              // 第 75 轮：缩略图只用 320 变体（卡片 114px，2x 也够）；老数据没有则回退 base
              '<img src="' + esc(it.poster_320 || it.poster) + '" alt="' + esc(it.title) + '" loading="lazy" decoding="async">' +
            '</div>' +
            /* 2026-10-24 第 62 轮：改为横向一行 —— 名称与英文名同占一列（英文名在中文名正下方），
               日期 / 类别 / 上映时间 / 评级 / 评语 与名称同一行依次排列，
               顺序仍是 名称 → 英文名 → 日期 → 类别 → 上映时间 → 评级 → 评语。 */
            '<div class="tl-body">' +
              '<div class="tl-head">' +
                '<h3 class="tl-name">' + esc(it.title) + '</h3>' +
                (it.title_en ? '<p class="tl-en">' + esc(it.title_en) + '</p>' : '') +
              '</div>' +
              '<div class="tl-meta">' +
                '<span class="tl-date">' + (it.watched_at ? esc(it.watched_at) : '时间未知') + '</span>' +
                '<span class="tl-kind">' + kindLabel(it.kind) + '</span>' +
                (releaseText(it) ? '<span class="tl-year">' + esc(releaseText(it)) + '</span>' : '') +
                scoreHtml(it.rating, 'tl-score') +
              '</div>' +
              (it.note ? '<p class="tl-note">' + esc(it.note) + '</p>' : '') +
            '</div>' +
          '</article>';
      }).join('');
      return head + '<div class="tl-group"><div class="tl-month">' + monthLabel(k) + '</div>' + rows + '</div>';
    }).join('');

    wireImages(tlEl);
  }

  /* ---------- 第 204 轮：手札 / 放映厅 / 翻一部 / 那年今日 ---------- */

  /* 手札：短评当主角。海报退成指甲盖大小，只作识别用。 */
  function renderNotes(list) {
    notesEl.innerHTML = list.map(function (it) {
      return '<article class="w-note-row">' +
          '<div class="w-note-side">' +
            '<span class="w-note-date">' + esc(it.watched_at || '—') + '</span>' +
          '</div>' +
          '<div class="w-note-main">' +
            '<div class="w-note-head">' +
              '<h3 class="w-note-name">' + esc(it.title) + '</h3>' +
              '<span class="w-note-meta">' + kindLabel(it.kind) +
                (it.year ? ' · ' + esc(String(it.year)) : '') + '</span>' +
            '</div>' +
            (it.note ? '<p class="w-note-text">' + esc(it.note) + '</p>'
                     : '<p class="w-note-text w-note-empty">这一部没有留下短评。</p>') +
          '</div>' +
        '</article>';
    }).join('');
    wireImages(notesEl);
  }

  /* 放映厅：一次只放一部。左右翻，键盘 ← → 也能翻。 */
  function renderTheater(list) {
    if (!list.length) {
      theaterEl.innerHTML = '<p class="w-none">这个分类下还没有作品</p>';
      return;
    }
    if (thIdx >= list.length) thIdx = 0;
    if (thIdx < 0) thIdx = list.length - 1;
    var it = list[thIdx];
    var bits = [it.watched_at || '', kindLabel(it.kind)];
    if (it.year) bits.push(it.year);
    if (it.rating) bits.push('评分 ' + it.rating);
    theaterEl.innerHTML =
      '<div class="w-th-stage">' +
        '<img class="w-th-pic" src="' + esc(it.poster_480 || it.poster) + '" alt="' + esc(it.title) + '" decoding="async">' +
        '<h2 class="w-th-name">' + esc(it.title) + '</h2>' +
        '<p class="w-th-meta">' + esc(bits.filter(Boolean).join(' · ')) + '</p>' +
        (it.note
          ? '<p class="w-th-note">' + esc(it.note) + '</p>'
          : '<p class="w-th-note w-note-empty">这一部没有留下短评。</p>') +
        '<div class="w-th-ctl">' +
          '<button type="button" class="w-th-btn" data-th="prev" aria-label="上一部">‹</button>' +
          '<span class="w-th-count">' + (thIdx + 1) + ' / ' + list.length + '</span>' +
          '<button type="button" class="w-th-btn" data-th="next" aria-label="下一部">›</button>' +
        '</div>' +
      '</div>';
    fitTheater();

    /* 预取下一部 / 上一部的海报（用户：「修正此粗糙处」）。
       放映厅一次只显示一张，翻页时那张要现下载 —— 线上首次翻会闪一帧空图。
       这里提前把相邻两张拉进缓存；Image 对象不入 DOM。 */
    [list[(thIdx + 1) % list.length], list[(thIdx - 1 + list.length) % list.length]]
      .forEach(function (x) {
        /* 必须预取**实际显示的那个变体**（480）—— 先前预取 320，翻页时还是要现下 480，
           实测「翻页仍有新请求」，等于没修。 */
        var src = x && (x.poster_480 || x.poster);
        if (src) { var im = new Image(); im.src = src; }
      });
  }

  /** 放映厅按「离视口底部还有多少」定高。
   *  不能写死 calc(100vh - N)：页眉上方还有「那年今日」横幅（今天有、明天可能没有），
   *  横幅一出现，写死的 N 就会让翻页控件掉到屏外 —— 这是实测踩到的。 */
  function fitTheater() {
    if (!theaterEl || theaterEl.hidden) return;
    var top = theaterEl.getBoundingClientRect().top;
    var h = Math.max(300, window.innerHeight - top - 16);
    theaterEl.style.height = h + 'px';
  }

  function flipTagList(it) {
    var out = [];
    var put = function (v) { if (v && out.indexOf(v) < 0) out.push(v); };
    (Array.isArray(it.countries) ? it.countries : [it.countries]).slice(0, 4).forEach(put);
    (Array.isArray(it.tags) ? it.tags : [it.tags]).slice(0, 6).forEach(put);
    return out.filter(Boolean);
  }

  /* 翻一部：随机抽一条，海报放大、短评完整展开。跟着当前类型筛选走。 */
  function openFlip(forced) {
    var pool = visible().filter(function (it) { return it && it.title; });
    if (!pool.length) return;
    var it = forced || pool[Math.floor(Math.random() * pool.length)];
    flipReturnFocus = document.activeElement;
    flipImgEl.src = it.poster_480 || it.poster || '';
    flipImgEl.alt = it.title || '';
    flipTitleEl.textContent = it.title || '';
    var bits = [];
    if (it.watched_at) bits.push(it.watched_at);
    if (it.kind) bits.push(kindLabel(it.kind));
    if (it.year) bits.push(it.year + ' 年');
    if (it.rating) bits.push('评分 ' + it.rating);
    flipMetaEl.textContent = bits.join(' · ');
    flipNoteEl.textContent = it.note ? it.note : '这一部没有留下短评。';
    flipTagsEl.innerHTML = flipTagList(it).map(function (t) {
      return '<span>' + esc(t) + '</span>';
    }).join('');
    flipEl.hidden = false;
    document.body.classList.add('w-flip-lock');
    var x = document.getElementById('w-flip-x');
    if (x) x.focus();
  }

  function closeFlip() {
    if (!flipEl || flipEl.hidden) return;
    flipEl.hidden = true;
    document.body.classList.remove('w-flip-lock');
    if (flipReturnFocus && flipReturnFocus.focus) {
      try { flipReturnFocus.focus({ preventScroll: true }); } catch (e) {}
    }
    flipReturnFocus = null;
  }

  /* 那年今日：今天恰好和某年的观看日期对上时才出现，没有就不打扰。 */
  function renderAnno() {
    if (!annoEl || !annoTextEl) return;
    var d = new Date();
    var mmdd = ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    var hits = ALL.filter(function (it) {
      return String(it.watched_at || '').slice(5, 10) === mmdd;
    });
    if (!hits.length) { annoEl.hidden = true; return; }
    hits.sort(function (a, b) { return String(b.watched_at).localeCompare(String(a.watched_at)); });
    var it = hits[0];
    var gap = d.getFullYear() - Number(String(it.watched_at).slice(0, 4));
    annoTextEl.innerHTML = (gap > 0 ? gap + ' 年前的今天' : '今天') +
      '，你在看 <b>《' + esc(it.title) + '》</b>';
    annoEl.hidden = false;
    annoGoEl.onclick = function () { openFlip(it); };
  }

  function syncViewUi() {
    if (!viewMenuEl) return;
    Array.prototype.forEach.call(viewMenuEl.querySelectorAll('[data-layout]'), function (b) {
      b.setAttribute('aria-checked', b.getAttribute('data-layout') === layout ? 'true' : 'false');
    });
    if (viewBtnEl) {
      var names = { grid: '网格', timeline: '时间轴', notes: '手札', theater: '放映厅' };
      viewBtnEl.setAttribute('aria-label', '切换视图（当前：' + (names[layout] || layout) + '）');
    }
  }

  /* ---------- 第 91 轮 A4：观影统计 / 年报 ----------
     全部数字都由 ALL 现场派生，不往 watch.json 里加任何字段，也不发额外请求。
     跟随顶部「类型」筛选。
     第 153 轮：用户要求删掉年份筛选，年报固定只展示全部年份的数据。 */
  function statYears() {
    var set = {};
    ALL.forEach(function (it) {
      var m = /^(\d{4})/.exec(String(it.watched_at || ''));
      if (m) set[m[1]] = 1;
    });
    return Object.keys(set).sort().reverse();
  }
  /* 第 153 轮：年份筛选删除后，统计范围恒等于当前列表（跟随类型筛选）的全部记录。 */
  function statsScope() {
    return visible();
  }
  /* 第 94 轮：柱状图拆成「图区 + 轴区」两行 —— 原来刻度标签和柱子挤在同一列里，
     基线只能画在标签下面（视觉上柱子是飘的）。拆开后 .st-plot 的 border-bottom
     就是一条真正的基线，轴区用同一套 grid 轨道对齐，标签一个不差。
     empty 柱给 is-empty（美观 #3）：0 条不再是「看不见」，而是 3px 灰桩 = 这个月没看。 */
  function stBars(pairs, max) {
    var top = max > 0 ? max : 1;
    return '<div class="st-bars">' +
      '<div class="st-plot">' + pairs.map(function (p) {
        return '<div class="st-bar">' +
          '<span class="st-bar-num">' + (p.v || '') + '</span>' +
          '<i' + (p.v ? '' : ' class="is-empty"') +
            ' style="height:' + (p.v ? Math.round(p.v / top * 100) : 0) + '%"></i>' +
        '</div>';
      }).join('') + '</div>' +
      '<div class="st-axis">' + pairs.map(function (p) {
        return '<span class="st-bar-lab' + (p.on ? ' is-on' : '') + '">' + esc(p.k) + '</span>';
      }).join('') + '</div>' +
    '</div>';
  }
  /* ---------- 第 97 轮：评分区间 / 国别构成改饼图 ----------
     用户要求「改成饼图」。纯 SVG 手绘，零依赖、零请求。
     ① 第 100 轮：片与片之间不再留缝（原来 1.1° 的缝靠面板底色透出来，用户看到的
        「黑色分隔区域」就是它）—— 现在首尾相接画满整圆，仍是零描边；
     ② 0 值的档位不画片（画不出面积），但图例照列 —— 口径不能因为视觉实现而丢档；
     ③ 图例复用 .st-row 家族、只换列模板（.st-row--pie），旧套件数 .st-row 的判据不用动。 */
  /* 第 97 轮配色重做（用户：「颜色种类过少，数据项之间缺乏足够的视觉区分度」，
     第二轮追加：「评分区间的颜色差异不够大」）。
     两套色板都在 OKLCH 里设计，再用 Viénot/Brettel 的二色觉矩阵做**红绿色盲模拟**校验
     （ΔE 用 CIE76，三视图 = 正常 / 绿盲 / 红盲取最差值）：
     · 国别是**无序分类**，10 色。实测：正常视觉最小 ΔE 24.8、三视图最小 17.1；
       面板最多用到前 8 个（+「其他」），那两个数是 26.8 / 26.8；对面板底 #14141a 对比度最低 3.7（≥3）。
       约束：每 60° 色相扇区最多两色、且明度必须差 0.16 以上 —— 否则会出现「5 个青色」
       那种数值上合格、肉眼却像同一家的配色。
     · 评分区间是**有序分段**，5 色沿「靛 → 青 → 绿 → 金 → 米」走，L* 单调递增
       （45.0 < 60.8 < 64.8 < 75.3 < 91.3）—— 全色盲也能靠明暗排出高低，这才是有序色阶
       该有的样子；第 4 档钉死站点金 #e8b04b 保持识别度。
       ⚠️ 第一版走的是「紫 → 粉 → 珊瑚 → 金 → 浅柠」，相邻 ΔE 只有 9.7（#7E6BA8 / #B86FA6）——
       粉和紫既同色相扇区又都是中明度，用户一句「颜色差异不够大」说的就是这个。
       现版三视图全局最小 ΔE 23.5、**相邻**最小 25.4，对底最低 3.41。
     · 国别长尾折成的「其他」用中性灰 #8c8caa：它是个**兜底项**，不做成第 11 个彩色，
       免得跟正经国别抢注意力。对底 5.63，与前 5 色三视图 ΔE 最低 21.9。
     ⚠️ 改这几个数组时别凭感觉：相邻色的 ΔE 掉到 10 以下就分不开了，`verify97_watch` 会拦。 */
  var BUCKET_COLORS = ['#5A5FC8', '#2E9EC4', '#4FB06A', '#E8B04B', '#F3E7A8'];
  var COUNTRY_COLORS = ['#E8B04B', '#6769BF', '#78D1C0', '#B4514C', '#A1BDF9',
                        '#985F85', '#B0C888', '#976C00', '#359B75', '#0097BC'];
  var OTHER_COLOR = '#8C8CAA';
  var COUNTRY_MIN = 10;   /* 少于 10 部的国别合并成「其他」 */
  /* 第 99 轮：年度影视 —— 用户每年钦点一部「年度最佳」，2018~2026 共 9 条。
     纯编辑清单（不是按评分现算的 Top5），面板里按片名去 ALL 里找海报/评分补全。
     第 152 轮：2026 代表作由《给阿嬷的情书》改为《东京爱情故事》（用户指定）。 */
  var YEAR_PICKS = [
    { y: '2026', t: '东京爱情故事' },
    { y: '2025', t: '士兵突击' },
    { y: '2024', t: '海边的曼彻斯特' },
    { y: '2023', t: '史前星球' },
    { y: '2022', t: '是大臣' },
    { y: '2021', t: '情书' },
    { y: '2020', t: '冰菓' },
    { y: '2019', t: '我想吃掉你的胰脏' },
    { y: '2018', t: '阿甘正传' }
  ];
  function stPie(pairs, ariaLabel) {
    var total = 0;
    pairs.forEach(function (p) { if (p.v > 0) total += p.v; });
    if (!total) return '';
    var live = pairs.filter(function (p) { return p.v > 0; });
    var cx = 50, cy = 50, r = 46;
    function pt(deg) {
      var rad = deg * Math.PI / 180;
      return (cx + r * Math.cos(rad)).toFixed(2) + ' ' + (cy + r * Math.sin(rad)).toFixed(2);
    }
    var slices;
    if (live.length === 1) {
      /* 只剩一档时画整圆：留缝会多出一个缺口，看着像掉了一块 */
      slices = '<circle class="st-pie-slice" cx="50" cy="50" r="46" fill="' + live[0].c + '">' +
        '<title>' + esc(live[0].k) + ' ' + live[0].v + '</title></circle>';
    } else {
      var ang = -90;
      slices = live.map(function (p) {
        var sweep = p.v / total * 360;
        var a0 = ang, a1 = ang + sweep;
        ang += sweep;
        if (a1 - a0 < 0.5) a1 = a0 + 0.5;   /* 极小的片也留一丝可见面积 */
        return '<path class="st-pie-slice" d="M ' + cx + ' ' + cy + ' L ' + pt(a0) +
          ' A ' + r + ' ' + r + ' 0 ' + (a1 - a0 > 180 ? 1 : 0) + ' 1 ' + pt(a1) + ' Z" fill="' +
          p.c + '"><title>' + esc(p.k) + ' ' + p.v + '</title></path>';
      }).join('');
    }
    var legend = pairs.map(function (p) {
      var pct = p.v / total * 100;
      return '<div class="st-row st-row--pie' + (p.v ? '' : ' is-zero') + '">' +
        '<i class="st-row-dot" style="background:' + p.c + '"></i>' +
        '<span class="st-row-k">' + esc(p.k) + '</span>' +
        '<span class="st-row-v">' + p.v + '</span>' +
        '<span class="st-row-pct">' + pct.toFixed(1) + '%</span>' +
      '</div>';
    }).join('');
    return '<div class="st-pie">' +
      '<svg class="st-pie-chart" viewBox="0 0 100 100" role="img" aria-label="' + esc(ariaLabel) + '">' +
        slices + '</svg>' +
      '<div class="st-rows st-rows--pie">' + legend + '</div>' +
    '</div>';
  }
  function renderStats() {
    if (!statsEl) return;
    var years = statYears();
    var items = statsScope();
    var rated = items.filter(function (it) { return Number(it.rating) > 0; });
    var avg = rated.length
      ? rated.reduce(function (s, it) { return s + Number(it.rating); }, 0) / rated.length : 0;
    var daySet = {};
    items.forEach(function (it) { daySet[String(it.watched_at || '')] = 1; });

    var months = [];
    for (var m = 1; m <= 12; m++) months.push({ k: m + '月', v: 0 });
    items.forEach(function (it) {
      var mm = /^\d{4}-(\d{2})-\d{2}$/.exec(String(it.watched_at || ''));
      if (mm) {
        var i = parseInt(mm[1], 10) - 1;
        if (i >= 0 && i < 12) months[i].v++;
      }
    });
    var monthMax = 1;
    months.forEach(function (p) { if (p.v > monthMax) monthMax = p.v; });

    var buckets = [{ k: '<6', v: 0 }, { k: '6~7', v: 0 }, { k: '7~8', v: 0 }, { k: '8~9', v: 0 }, { k: '9~10', v: 0 }];
    rated.forEach(function (it) {
      var r = Number(it.rating);
      buckets[r < 6 ? 0 : r < 7 ? 1 : r < 8 ? 2 : r < 9 ? 3 : 4].v++;
    });
    BUCKET_COLORS.forEach(function (c, i) { if (buckets[i]) buckets[i].c = c; });

    /* 第 95 轮：国别构成。按国别累计（合拍片在各出品国各计一次，合计可超总数），
       没填的条目单独计数，用来提示「还有多少部待补」。 */
    var countryMap = {};
    items.forEach(function (it) {
      (Array.isArray(it.countries) ? it.countries : []).forEach(function (c) {
        if (c) countryMap[c] = (countryMap[c] || 0) + 1;
      });
    });
    /* 第 97 轮：长尾合并。真实数据 10 个国别里有 6 个只有 1~2 部 —— 逐个画片只是一圈 2° 的
       碎屑，图例还白占 4 行。所以「少于 COUNTRY_MIN 部」的一律折成「其他」一项。
       🔴 但样本还小的时候（一个 ≥10 部的都没有）不能把整张饼涂成一块灰：那种情况退回
       「按数量取前 8 名」的老口径，面板才有信息量。 */
    var countryAll = Object.keys(countryMap).map(function (k) { return { k: k, v: countryMap[k] }; })
      .sort(function (a, b) { return b.v - a.v || a.k.localeCompare(b.k); });
    var majors = countryAll.filter(function (p) { return p.v >= COUNTRY_MIN; });
    var countries, ci = 0;
    if (majors.length) {
      countries = majors.slice(0, 8);
      var restVal = 0;
      countryAll.forEach(function (p) {
        if (countries.indexOf(p) < 0) restVal += p.v;
      });
      if (restVal) countries.push({ k: '其他', v: restVal, other: true });
    } else {
      countries = countryAll.slice(0, 8);
    }
    countries.forEach(function (p) {
      p.c = p.other ? OTHER_COLOR : COUNTRY_COLORS[ci++ % COUNTRY_COLORS.length];
    });
    var noCountry = items.filter(function (it) {
      return !(Array.isArray(it.countries) && it.countries.length);
    }).length;
    /* 第 99 轮：高分 Top 5 → 年度影视。用户每年钦点一部（2018~2026 共 9 条），
       按 YEAR_PICKS 的声明顺序排；在 ALL 里按片名找海报补全。
       第 100 轮：按用户要求只展示「海报 + 年份」，片名与评分不再渲染，
       海报尺寸/比例/圆角/边框/阴影与网格视图 .poster-pic 相同。 */
    var picks = YEAR_PICKS.map(function (p) {
      var hit = null;
      for (var i = 0; i < ALL.length; i++) { if (ALL[i].title === p.t) { hit = ALL[i]; break; } }
      return { year: p.y, title: p.t, it: hit };
    });

    /* 第 94 轮：逐年趋势。口径上**不吃年份下拉** —— 选某一年时高亮那根柱子，
       而不是把趋势图缩成孤零零一根；类型筛选照常跟随。 */
    var trendItems = visible();
    var yMap = {};
    trendItems.forEach(function (it) {
      var ym = /^(\d{4})/.exec(String(it.watched_at || ''));
      if (ym) yMap[ym[1]] = (yMap[ym[1]] || 0) + 1;
    });
    /* 第 153 轮：不再有选中年份，逐年趋势所有柱子一律不高亮（on 恒 false）。 */
    var yearPairs = Object.keys(yMap).sort().map(function (y) {
      return { k: y, v: yMap[y], on: false };
    });
    var yearMax = 1;
    yearPairs.forEach(function (p) { if (p.v > yearMax) yearMax = p.v; });

    /* 第 102 轮：评分中位数卡删除，中位数计算随之移除；≥8 分占比保留。 */
    var highCount = rated.filter(function (it) { return Number(it.rating) >= 8; }).length;
    var highPct = rated.length ? highCount / rated.length * 100 : 0;

    /* 第 103 轮：删三部「最佳」（用户要求），加「观影密度」「峰值月份」，7 卡 → 6 卡。
       密度 = 有记录天数 ÷ 首末条跨度天数（含首尾）；峰值月份与月度分布面板同口径
       （跨年合并的「几月」），并列时取排在前面的月份。auto-fit 栅格自己会排。 */
    var dayList = Object.keys(daySet).sort();
    var spanDays = dayList.length
      ? Math.round((new Date(dayList[dayList.length - 1]) - new Date(dayList[0])) / 86400000) + 1 : 0;
    var density = dayList.length && spanDays ? dayList.length / spanDays * 100 : 0;
    var topMonthK = '—';
    var topMonthN = 0;
    months.forEach(function (p) { if (p.v > topMonthN) { topMonthN = p.v; topMonthK = p.k; } });
    var cards = [
      { k: '记录总数', v: String(items.length), u: '部' },
      { k: '平均评分', v: rated.length ? avg.toFixed(2) : '—', u: '分' },
      { k: '≥8 分占比', v: rated.length ? highPct.toFixed(1) : '—', u: '%' },
      { k: '观影天数', v: String(Object.keys(daySet).length), u: '天' },
      { k: '观影密度', v: dayList.length ? density.toFixed(1) : '—', u: '%' },
      { k: '峰值月份', v: topMonthN ? topMonthK : '—', u: topMonthN ? topMonthN + ' 部' : '' }
    ];
    /* 第 94 轮删副标题/「统计年份」字样；第 153 轮整块年份下拉删除；
       第 174 轮按用户要求删掉「观影统计 · 全部年份」标题，年报直接以卡片开头。 */
    var cardHtml = '<div class="st-cards">' + cards.map(function (c) {
      return '<div class="st-card"><span class="st-k">' + esc(c.k) + '</span>' +
        '<b class="st-v">' + esc(c.v) + '</b><span class="st-u">' + esc(c.u) + '</span></div>';
    }).join('') + '</div>';
    /* 每个面板都挂 data-panel：套件按面板取数（[data-panel="months"] .st-bar），
       以后再加面板就不用改旧判据了。⚠️ DOM 顺序决定栅格自动排布：
       第 101 轮按用户要求删掉「类型构成 / 高频标签」，改成一行四卡 ——
       月度分布 / 评分区间 / 国别构成 / 逐年趋势，各占 3 栏共 12 栏。
       国别构成的说明脚注也按用户要求删掉（合并规则本身不变）。 */
    var panels = '<div class="st-panels">' +
      '<section class="st-panel" data-panel="months"><h3>月度分布</h3>' + stBars(months, monthMax) + '</section>' +
      '<section class="st-panel" data-panel="buckets"><h3>评分区间</h3>' +
        (stPie(buckets, '评分区间饼图') || '<p class="st-empty">这个范围内还没有评分记录</p>') + '</section>' +
      '<section class="st-panel" data-panel="country"><h3>国别构成' +
        (noCountry ? '<span class="st-hint">' + noCountry + ' 部待补</span>' : '') + '</h3>' +
        (countries.length
          ? stPie(countries, '国别构成饼图')
          : '<p class="st-empty">还没有国别数据 —— 点右下角 + 或编辑任意条目即可填写</p>') +
      '</section>' +
      '<section class="st-panel" data-panel="years"><h3>逐年趋势</h3>' +
        (yearPairs.length ? stBars(yearPairs, yearMax) : '<p class="st-empty">还没有可统计的年份</p>') +
      '</section>' +
    '</div>';
    var topHtml = '<section class="st-panel st-top" data-panel="top"><h3>年度影视</h3>' +
      '<ol class="st-top-list">' + picks.map(function (p) {
        var it = p.it;
        /* 第 158 轮：年度影视海报补 srcset + sizes（第 75 轮只给网格海报做了，
           年报这 9 张一直单档 poster_320，DPR2 下模糊）。
           栅格列宽与 .w-grid 完全一致（234/200/156），直接复用 SIZES_ATTR 与 posterSrcset。 */
        var topSrcset = it ? posterSrcset(it) : '';
        return '<li class="st-top-item">' +
          (it ? '<img class="st-top-img" src="' + esc(it.poster_320 || it.poster || '') + '"' +
                (topSrcset ? ' srcset="' + esc(topSrcset) + '" sizes="' + SIZES_ATTR + '"' : '') +
                ' alt="" loading="lazy" decoding="async">'
              : '<span class="st-top-img"></span>') +
          '<span class="st-top-year">' + esc(p.year) + '</span>' +
        '</li>';
      }).join('') + '</ol>' +
    '</section>';
    /* 第 104 轮：年度歌单 —— 放在「年度影视」下方，与 .st-panels 的四块统计无关
       （旧套件数的是 .st-panels .st-panel，这里单独成 section，不挂 data-panel）。
       第 153 轮：年份下拉删除后，固定按年份倒序展示所有分组。 */
    var songGroups = SONGS;
    var songTotal = songGroups.reduce(function (n, g) { return n + g.songs.length; }, 0);
    var songsHtml = '<section class="st-songs" data-songs="annual" data-count="' + songTotal + '">' +
      '<h3>年度歌单</h3>' +
      (songGroups.length
        ? songGroups.map(function (g) {
            return '<div class="st-song-year" data-year="' + esc(g.year) + '">' +
              '<h4 class="st-song-year-k">' + esc(g.year) + ' 年</h4>' +
              '<ol class="st-song-list">' + g.songs.map(function (s, i) {
                return '<li class="st-song" data-index="' + (i + 1) + '">' +
                  '<span class="st-song-cover">' +
                    (s.cover ? '<img class="st-song-img" src="' + esc(s.cover) + '" alt="' + esc(s.title) + ' 封面" loading="lazy" decoding="async">' : '') +
                  '</span>' +
                  '<span class="st-song-title">' + esc(s.title) + '</span>' +
                  '<span class="st-song-artist">' + esc(s.artist) + '</span>' +
                '</li>';
              }).join('') + '</ol>' +
            '</div>';
          }).join('')
        : '<p class="st-empty st-songs-empty">歌单还没录入 —— 封面 / 歌曲名称 / 歌手，稍后补上</p>') +
      '</section>';
    statsEl.innerHTML = items.length
      ? cardHtml + panels + topHtml + songsHtml
      : '<p class="st-empty st-empty-main">这个范围内还没有观影记录</p>' + songsHtml;
  }

  /* ---------- 第 91 轮 A9：录入防重复 ----------
     重看同一部作品是**合法场景**（数据里《河西走廊》就录过两次），所以这里只做
     「联想 + 提示 + 两段式确认」，绝不硬阻止。归一化只去空白/大小写/常见标点，
     不做模糊匹配 —— 片名相近但不同的两部作品不该被误报。 */
  function normTitle(s) {
    return String(s || '').trim().toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[：:·・,，.。!！?？'“”"《》\-—_]/g, '');
  }
  /* sameId = 本次录入会命中的 baseId。第 72 轮起「同 id 且同片名」是**更新**，
     压根不会产生第二条记录，所以不算重复 —— 不豁免会让正常的重录 / 补录被拦住。 */
  function findDuplicate(title, excludeId, sameId) {
    var key = normTitle(title);
    if (!key) return null;
    for (var i = 0; i < ALL.length; i++) {
      var it = ALL[i];
      if (!it || (excludeId && it.id === excludeId) || (sameId && it.id === sameId)) continue;
      if (normTitle(it.title) === key) return it;
    }
    return null;
  }
  function syncTitleList() {
    if (!titleListEl) return;
    // paint() 每次筛选都会跑，靠条数缓存避免反复重建 124 个 <option>
    if (titleListEl.getAttribute('data-count') === String(ALL.length)) return;
    var seen = {}, names = [];
    ALL.forEach(function (it) {
      var t = String(it && it.title || '').trim();
      if (t && !seen[t]) { seen[t] = 1; names.push(t); }
    });
    names.sort(function (a, b) { return a.localeCompare(b, 'zh-Hans-CN'); });
    titleListEl.innerHTML = names.map(function (t) {
      return '<option value="' + esc(t) + '"></option>';
    }).join('');
    titleListEl.setAttribute('data-count', String(ALL.length));
  }
  function dupBlock(it, title) {
    var when = it.watched_at ? '，观影于 ' + it.watched_at : '';
    var score = Number(it.rating) > 0 ? '，评分 ' + Number(it.rating).toFixed(1) : '';
    setMsg('《' + title + '》库里已有记录' + when + score +
      '。重看是允许的 —— 再点一次提交即继续添加；想改那条请关掉弹窗，切到时间轴点它。', 'err');
    dupArmed = true;
    if (submitEl) submitEl.textContent = '确认重复添加';
  }
  function resetDupArm() {
    dupArmed = false;
    if (submitEl) submitEl.textContent = editingId ? '保存修改' : ADD_SUBMIT;
  }

  /* ---------- 总渲染 ---------- */
  /* 第 82 轮：页脚影视剧总数。取 ALL.length（全量），与当前「类型」筛选**无关** ——
     筛到只剩 3 部时也照样报总数，否则这个数字会跟筛选结果混淆。
     放在 paint() 里同步：加载 / 新增 / 编辑 / 删除之后都会重绘，数字自动跟上。 */
  function syncCount() {
    if (countEl) countEl.textContent = '共 ' + ALL.length + ' 部影视剧';
  }

  /* 第 164 轮：首屏快照。用户点刷新按钮时，watch.js 尚未执行完的那 500ms 里
     海报墙是空的（逐帧实测：1536ms 时 w-grid 存在但 0 张、2058ms 才 136 张）。
     每次 paint 完成后把三个视图的 HTML 存进 sessionStorage，watch.html 在
     watch.js 之前的内联脚本立即恢复 —— 刷新零空白。只用 sessionStorage。 */
  var PAINT_KEY = 'watch.paint.v1';
  function savePaintSnapshot() {
    try {
      var layoutNow = statsOn ? 'stats' : layout;
      sessionStorage.setItem(PAINT_KEY, JSON.stringify({
        schema: 1,
        layout: layoutNow,
        gridHtml: gridEl.innerHTML,
        tlHtml: tlEl ? tlEl.innerHTML : '',
        statsHtml: statsEl ? statsEl.innerHTML : '',
        updated: updatedEl ? updatedEl.textContent : ''
      }));
    } catch (e) { /* 隐私模式 / 配额满：静默降级 */ }
  }

  function paint() {
    syncCount();
    try {
    paintInner();
    } finally {
      savePaintSnapshot();   // 所有 early return 分支都会存（含年报态 / 空态）
    }
    /* 第 204 轮：那年今日跟着绘制刷新（幂等，只读 ALL）。
       放在 try/finally **之后** —— verify164 A3 会校验「paintInner 与 savePaintSnapshot
       之间不得插入别的语句」，把新逻辑塞进 try 里会打断那条断言。 */
    renderAnno();
  }

  function paintInner() {
    syncTitleList();
    var list = visible();
    var total = ALL.length;

    // 第 72 轮：排序切换只作用于网格视图；时间轴恒按观影时间倒序（月份分组的前提）。
    // 第 92 轮：右排胶囊改成「年报 / 返回列表 + 两个排序按钮」共用，容器本身永不隐藏
    //（否则年报展开时按钮跟着容器一起消失，用户退不出来）。只把两个排序按钮按
    //「网格 且 非年报」隐藏 —— 它们本来也只在网格里有意义。
    // ⚠️ 这里必须用 hidden 属性 + CSS 的 .w-sort [hidden]{display:none} 兜底：
    //   .w-sort-btn 自己写了 display 相关样式时，[hidden] 的 UA 样式会被盖掉（第 91 轮
    //   就踩过这个坑：JS 设了 hidden、按钮照样显示，成了一个点了没反应的死控件）。
    if (sortEl) {
      /* 第 204 轮：这里原本重取 .w-sort-btn，会把「视图 / 翻一部」一起隐藏
         （它们只借用样式、不是排序按钮）。按 data-sort 精确取。 */
      var sortBtnNodes = sortEl.querySelectorAll('.w-sort-btn[data-sort]');
      for (var sbi = 0; sbi < sortBtnNodes.length; sbi++) {
        sortBtnNodes[sbi].hidden = statsOn || layout !== 'grid';
      }
    }

    emptyEl.hidden = total > 0;
    gridEl.hidden = !(!statsOn && layout === 'grid' && total > 0);
    tlEl.hidden = !(!statsOn && layout === 'timeline' && total > 0);
    /* 第 204 轮：手札 / 放映厅各占一个容器，同一套显隐规则 */
    if (notesEl) notesEl.hidden = !(!statsOn && layout === 'notes' && total > 0);
    if (theaterEl) theaterEl.hidden = !(!statsOn && layout === 'theater' && total > 0);
    if (statsEl) statsEl.hidden = !statsOn;
    /* 第 197 轮（用户）：添加记录按钮只在时间轴视图显示 —— 网格下它会压在海报上，
       挡住卡片内容。年报是同级的第三个视图，也一并隐藏。
       ⚠️ 必须配 CSS `.w-fab[hidden]{display:none}` 兜底（.w-fab 自带 display 时
       [hidden] 的 UA 样式会被盖掉，见第 91 轮踩坑）。 */
    if (fabEl) fabEl.hidden = statsOn || layout !== 'timeline';
    if (statsBtnEl) {
      /* 第 93 轮：年报按钮只在**时间轴**出现，网格视图的右排只留两个排序按钮。
         ⚠️ 判据必须带 statsOn —— 年报表展开时用户仍可能点史蒂夫头像切回网格，
            若只按 layout 判就会把「返回列表」一起藏掉，人被关在年报里出不来。 */
      statsBtnEl.hidden = !(statsOn || layout === 'timeline');
      statsBtnEl.setAttribute('aria-pressed', statsOn ? 'true' : 'false');
      statsBtnEl.textContent = '年度报告';   /* 第 102 轮：两态统一叫「年度报告」，金底不再随态切换 */
      statsBtnEl.classList.toggle('is-on', statsOn);
    }

    /* 第 204 轮：视图菜单随绘制同步勾选态；年报展开时收起菜单，避免叠在报表上 */
    syncViewUi();
    if (viewMenuEl && statsOn) { viewMenuEl.hidden = true; if (viewBtnEl) viewBtnEl.setAttribute('aria-expanded', 'false'); }

    // 年报是与网格 / 时间轴并列的第三个视图，有自己的 empty 态
    if (statsOn) { renderStats(); return; }
    if (total === 0) return;
    // 有数据、但当前类型筛不出东西 —— 给一句话，别留白屏
    if (!list.length) {
      var none = '<p class="w-none">这个分类下还没有作品</p>';
      if (layout === 'grid') gridEl.innerHTML = none;
      else if (layout === 'timeline') tlEl.innerHTML = none;
      else if (layout === 'notes') notesEl.innerHTML = none;
      else theaterEl.innerHTML = none;
      return;
    }
    if (layout === 'grid') renderGrid(ordered(list));
    else if (layout === 'timeline') renderTimeline(list.slice().sort(cmpTime));
    else if (layout === 'notes') renderNotes(list.slice().sort(cmpTime));
    else renderTheater(list.slice().sort(cmpTime));
  }

  // 年报开关（内容每次重绘，所以一律用事件委托）。第 153 轮：年份下拉已删，change 监听一并移除。
  if (statsBtnEl) {
    statsBtnEl.addEventListener('click', function () {
      statsOn = !statsOn;
      paint();
    });
  }

  /* 第 104 轮：封面加载失败 → 隐藏破图、露出 .st-song-cover 的音符占位。
     image 的 error 不冒泡，必须捕获阶段监听；用委托，年报重绘后不用重新绑定。 */
  if (statsEl) {
    statsEl.addEventListener('error', function (e) {
      var t = e.target;
      if (t && t.classList && t.classList.contains('st-song-img')) {
        t.classList.add('is-broken');
        t.style.display = 'none';
      }
    }, true);
  }

  /* ---------- 视图 / 筛选切换（状态持久化） ---------- */
  // 头像的可见状态：aria-pressed = 「时间轴是否开启」；
  // 第 83 轮：全页不再有 title 悬停气泡，「点下去会发生什么」只由 aria-label 承载
  // （与首页 syncThemeUi() 的写法保持一致）。
  function syncAvatar() {
    if (!avatarEl) return;
    var timeline = layout === 'timeline';
    avatarEl.setAttribute('aria-pressed', timeline ? 'true' : 'false');
    avatarEl.setAttribute('aria-label', timeline ? '切换到网格视图' : '切换到时间轴视图');
  }

  /* 第 204 轮：从两态扩到四态（grid | timeline | notes | theater）。
     ⚠️ 旧版会把非 timeline 的值一律压成 grid，四态进来会被静默吞掉 —— 这里改成白名单。
     第二参数兼容两种写法：true = silent（旧调用），对象 = { silent, resetIdx }。 */
  function setLayout(next, opts) {
    var allowed = { grid: 1, timeline: 1, notes: 1, theater: 1 };
    layout = allowed[next] ? next : 'grid';
    var silent = opts === true || (opts && opts.silent);
    if (opts && opts.resetIdx) thIdx = 0;
    syncAvatar();
    syncViewUi();
    // 第 75 轮：不再写 localStorage（默认每次加载都是网格，见文件头说明）
    if (!silent) paint();
  }

  /* 第 199 轮：排序/筛选切换改为**瞬切 + 整屏同步轻微上浮**。
     用户先否掉了第 198 轮的容器压暗（画面变黑），又反馈初版错峰+缩放会「抖一下」——
     现已改为全部同时、只 8px 上浮、无缩放（200ms），整屏一起柔和落定。 */
  function flipPaint() {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var box = statsOn ? null : (layout === 'grid' ? gridEl : tlEl);
    if (reduce || !box) { paint(); return; }
    /* 时间轴条目不加入场：motion.js 会给 .tl-item 挂 .rv（opacity+translateY），
       叠加必抖。时间轴切换保持瞬切。 */
    if (layout === 'grid') box.classList.add('is-refreshing');
    paint();
    if (box.__fadeTimer) clearTimeout(box.__fadeTimer);
    box.__fadeTimer = setTimeout(function () {
      box.classList.remove('is-refreshing');
      box.__fadeTimer = 0;
    }, 300);   /* 覆盖 200ms 动画 + 余量 */
  }

  function setKind(next, silent) {
    kind = (next === 'movie' || next === 'series' || next === 'anime') ? next : 'all';
    kindBtns.forEach(function (b) {
      var on = b.getAttribute('data-kind') === kind;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    try { localStorage.setItem(KIND_KEY, kind); } catch (e) {}
    if (!silent) flipPaint();
  }

  // 第 72 轮：排序切换（time|rating）——第 75 轮起默认 rating 且不持久化
  function setSort(next, silent) {
    sort = next === 'rating' ? 'rating' : 'time';
    sortBtns.forEach(function (b) {
      var on = b.getAttribute('data-sort') === sort;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (!silent) flipPaint();
  }

  // 史蒂夫：点一下在网格 / 时间轴之间切换；键盘 Enter / 空格同样可用
  // （事件与 preventDefault 写法照搬首页 bindFlip，保证两页交互手感一致）
  // 第 157 轮：年报展开时点头像直接退出年报、落到网格视图 ——
  // 原来只切 layout 而 statsOn 仍为 true，paint() 在年报分支直接 return，
  // 界面纹丝不动，用户得再点一次「年度报告」按钮才退得出来。
  if (avatarEl) {
    var toggleLayout = function () {
      if (statsOn) { statsOn = false; setLayout('grid'); return; }
      setLayout(layout === 'grid' ? 'timeline' : 'grid');
    };
    avatarEl.addEventListener('click', toggleLayout);
    avatarEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleLayout();
      }
    });
  }
  kindBtns.forEach(function (b) {
    b.addEventListener('click', function () { setKind(b.getAttribute('data-kind')); });
  });
  // 第 72 轮：排序按钮（网格视图专用）
  sortBtns.forEach(function (b) {
    b.addEventListener('click', function () { setSort(b.getAttribute('data-sort')); });
  });

  // 第 69 轮：时间轴条目可点击编辑（事件委托，避免每次重绘都重新绑定）。
  // 点击 / Enter / 空格 → 打开 #w-add 的「编辑模式」，预填该条记录。
  function closestItem(node) {
    while (node && node !== tlEl) {
      if (node.classList && node.classList.contains('tl-item')) return node;
      node = node.parentNode;
    }
    return null;
  }
  function openEditById(id) {
    for (var i = 0; i < ALL.length; i++) {
      if (ALL[i] && ALL[i].id === id) { openEdit(ALL[i]); return; }
    }
  }
  if (tlEl) {
    tlEl.addEventListener('click', function (e) {
      var el = closestItem(e.target);
      if (el) openEditById(el.getAttribute('data-id'));
    });
    tlEl.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var el = closestItem(e.target);
      if (!el) return;
      e.preventDefault();
      openEditById(el.getAttribute('data-id'));
    });
  }

  // 标题「My Watch List」：点一下回到页面顶部；键盘 Enter / 空格同样可用。
  // 尊重 prefers-reduced-motion —— 该设置下直接跳，不做平滑滚动。
  var titleEl = document.getElementById('w-title');
  if (titleEl) {
    var backToTop = function () {
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce) { window.scrollTo(0, 0); return; }
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); }
      catch (e) { window.scrollTo(0, 0); }
    };
    titleEl.addEventListener('click', backToTop);
    titleEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        backToTop();
      }
    });
  }

  /* ---------- 手动添加：加号 → 表单 → 直接提交进 GitHub 仓库 ----------
     纯静态站没有后端，所以这里的「保存」= 用本机保存的 fine-grained PAT 调
     GitHub Contents API，把海报与 docs/data/watch.json 一起提交进仓库，
     Pages 约 15~40 秒后全设备可见。
     · Token 第 171 轮起默认只在本次会话有效（sessionToken）；勾选「记住本机」才写 localStorage（键 watch-gh-token）
     · 压图 / 内容哈希命名 / 同 id 即更新 / 倒序重排 —— 与 scripts/watch-add.mjs 同一套规则
     · 不选海报时自动生成一张带片名的 2:3 深色占位图，保证网格视图不缺图 */
  var GH = { owner: 'Hyouka-721', repo: 'Steam-playtime', branch: 'main' };
  var GH_API = 'https://api.github.com';
  var TOKEN_KEY = 'watch-gh-token';
  var DATA_PATH = 'docs/data/watch.json';
  var POSTER_DIR = 'docs/img/watch';
  var POSTER_W = 640;
  var POSTER_Q = 0.8;
  // 第 75 轮：随主图一起生成响应式变体（只缩不放；网格 srcset 按 DPR/栏宽选图）
  var VARIANT_WIDTHS = [320, 480];

  var fabEl = document.getElementById('w-fab');
  var dlgEl = document.getElementById('w-add');
  var formEl = document.getElementById('w-add-form');
  var msgEl = document.getElementById('w-add-msg');
  var submitEl = document.getElementById('w-add-submit');
  var deleteBtn = document.getElementById('w-add-delete');   // 第 80 轮 P6：编辑模式的删除按钮
  var fileEl = document.getElementById('add-poster');
  var fileNameEl = document.getElementById('add-poster-name');   // 第 86 轮 P2-2：自绘按钮旁的文件名
  var previewEl = document.getElementById('add-preview');
  var previewPhEl = document.getElementById('add-poster-ph');
  var tokenEl = document.getElementById('add-token');
  var tokenStateEl = document.getElementById('add-token-state');
  var tokenRememberEl = document.getElementById('add-token-remember');
  var toastEl = document.getElementById('w-toast');

  /* 第 171 轮：默认「用时输入、不持久化」——输入的 PAT 只进 sessionToken，
     刷新即失效；勾选「记住本机」才写 localStorage。旧用户已存的 token 仍可读，
     勾选框会按已存状态回显，避免悄悄丢掉便利。 */
  var sessionToken = '';
  function storedToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }
  function getToken() { return sessionToken || storedToken(); }
  function syncTokenState() {
    var saved = !!storedToken();
    if (tokenRememberEl) tokenRememberEl.checked = saved;
    if (tokenStateEl) tokenStateEl.textContent = getToken() ? (saved ? '已记住本机' : '仅本次会话') : '未设置';
  }
  /* 提交前把输入框里的 token 收进会话态；取消勾选会顺手清掉旧的本地副本。 */
  function captureToken() {
    var typed = (tokenEl && tokenEl.value || '').trim();
    if (!typed) return;
    sessionToken = typed;
    if (tokenRememberEl && tokenRememberEl.checked) {
      try { localStorage.setItem(TOKEN_KEY, typed); } catch (e) {}
    } else {
      try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
    }
    syncTokenState();
  }
  var toastTimer = 0;
  function toast(text, kind) {
    if (!toastEl) return;
    toastEl.textContent = text;
    if (kind) toastEl.dataset.kind = kind; else toastEl.removeAttribute('data-kind');
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 4600);
  }
  function setMsg(text, kind) {
    if (!msgEl) return;
    msgEl.textContent = text || '';
    if (kind) msgEl.dataset.kind = kind; else msgEl.removeAttribute('data-kind');
  }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function localDateValue(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function localStamp(d) {
    var off = -d.getTimezoneOffset();
    var sign = off >= 0 ? '+' : '-';
    var m = Math.abs(off);
    return localDateValue(d) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' +
      pad2(d.getSeconds()) + sign + pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }
  // 与 scripts/watch-add.mjs 的 slugify / makeSlug 完全一致
  function slugify(s) {
    return String(s || '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
  }
  function makeSlug(en, title) {
    return slugify(en) || slugify(title) || 'item';
  }
  function bytesToB64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(s);
  }
  function textToB64(text) {
    return bytesToB64(new TextEncoder().encode(text));
  }
  function b64ToText(b64) {
    var bin = atob(String(b64 || '').replace(/\s/g, ''));
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(arr);
  }
  function sha8(bytes) {
    return crypto.subtle.digest('SHA-256', bytes).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('').slice(0, 8);
    });
  }
  function canvasToWebp(cv) {
    return new Promise(function (res, rej) {
      cv.toBlob(function (blob) {
        if (!blob) { rej(new Error('这个浏览器导出不了 WebP，请换 Chrome / Edge / Safari 14+')); return; }
        blob.arrayBuffer().then(function (ab) {
          res({ bytes: new Uint8Array(ab), blob: blob, w: cv.width, h: cv.height });
        });
      }, 'image/webp', POSTER_Q);
    });
  }
  function posterFromFile(file) {
    return createImageBitmap(file).then(function (bmp) {
      var w = Math.min(POSTER_W, bmp.width);          // 只缩不放
      var h = Math.max(1, Math.round(bmp.height * (w / bmp.width)));
      var cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
      if (bmp.close) bmp.close();
      return canvasToWebp(cv);
    });
  }
  // 第 75 轮：从主图 blob 渲染 320/480 变体（主图不够宽的档位跳过，不放大）
  function variantsFromBase(pic) {
    return createImageBitmap(pic.blob).then(function (bmp) {
      var jobs = [];
      VARIANT_WIDTHS.forEach(function (w) {
        if (pic.w <= w) return;
        var h = Math.max(1, Math.round(bmp.height * (w / bmp.width)));
        var cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
        jobs.push(canvasToWebp(cv).then(function (v) {
          return { w: w, bytes: v.bytes, blob: v.blob, h: v.h };
        }));
      });
      if (bmp.close) bmp.close();
      return Promise.all(jobs);
    });
  }
  function posterPlaceholder(title) {
    var w = POSTER_W, h = Math.round(POSTER_W * 1.5);   // 2:3
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#1b1b23'); g.addColorStop(0.55, '#14141a'); g.addColorStop(1, '#22222c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(232,176,75,.42)';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    var chars = Array.from(String(title || '未命名'));
    var per = 7, lines = [], i;
    for (i = 0; i < chars.length && lines.length < 4; i += per) lines.push(chars.slice(i, i + per).join(''));
    ctx.fillStyle = '#e8b04b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 46px "PingFang SC","Microsoft YaHei",sans-serif';
    var lh = 62;
    var top = h / 2 - ((lines.length - 1) * lh) / 2;
    for (i = 0; i < lines.length; i++) ctx.fillText(lines[i], w / 2, top + i * lh);
    return canvasToWebp(cv);
  }

  /* ---- GitHub Contents API ---- */
  function ghHeaders() {
    return {
      Authorization: 'Bearer ' + getToken(),
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json'
    };
  }
  function ghError(r, what) {
    if (r.status === 401) return new Error(what + '失败：Token 无效或已过期（401）');
    if (r.status === 403) return new Error(what + '失败：Token 没有该仓库的 Contents 写权限（403）');
    if (r.status === 404) return new Error(what + '失败：仓库/路径不存在，或 Token 无权限（404）');
    if (r.status === 409) return new Error(what + '失败：文件刚被别处改动，请重试（409）');
    return new Error(what + '失败：HTTP ' + r.status);
  }
  function ghGet(path) {
    var url = GH_API + '/repos/' + GH.owner + '/' + GH.repo + '/contents/' + path +
      '?ref=' + GH.branch + '&t=' + Date.now();
    return fetch(url, { headers: ghHeaders(), cache: 'no-store' }).then(function (r) {
      if (r.status === 404) return null;
      if (!r.ok) throw ghError(r, '读取');
      return r.json();
    });
  }
  function ghPut(path, b64, message, sha) {
    var body = { message: message, content: b64, branch: GH.branch };
    if (sha) body.sha = sha;
    return fetch(GH_API + '/repos/' + GH.owner + '/' + GH.repo + '/contents/' + path, {
      method: 'PUT', headers: ghHeaders(), body: JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) throw ghError(r, '提交');
      return r.json();
    });
  }

  /* ---- 表单交互 ---- */
  var previewUrl = '';
  /* 第 171 轮：录入成功后塞进 ALL 的 blob URL 也要显式释放。它们跟随当前页面
     生命周期，刷新后会被正式上传路径替换；统一登记，pagehide 时一次性回收，
     避免长时间停留在录入页反复添加时累积未完成释放的 Blob。 */
  var ephemeralUrls = [];
  var FILE_NONE = '未选择文件';
  function resetPreview() {
    if (previewEl) { previewEl.hidden = true; previewEl.removeAttribute('src'); }
    if (previewPhEl) previewPhEl.hidden = false;
    if (fileEl) fileEl.value = '';
    if (fileNameEl) fileNameEl.textContent = FILE_NONE;
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = ''; }
  }
  function onPick() {
    var f = fileEl && fileEl.files && fileEl.files[0];
    if (!f) { resetPreview(); return; }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(f);
    previewEl.src = previewUrl;
    previewEl.hidden = false;
    previewPhEl.hidden = true;
    if (fileNameEl) fileNameEl.textContent = f.name;   // 第 86 轮 P2-2
  }
  function openAdd() {
    resetAddChrome();
    setMsg('');
    syncTokenState();
    var d = document.getElementById('add-watched');
    if (d && !d.value) d.value = localDateValue(new Date());
    // 第 78 轮：新增时排序预填默认值 3（不是留空，让用户一眼看见可改）
    var o = document.getElementById('add-order');
    if (o) o.value = String(ORDER_DEFAULT);
    if (!dlgEl) return;
    if (typeof dlgEl.showModal === 'function') dlgEl.showModal();
    else dlgEl.setAttribute('open', '');
    setTimeout(function () {
      var t = document.getElementById('add-title');
      if (t) t.focus();
    }, 40);
  }
  function closeAdd() {
    if (!dlgEl) return;
    if (typeof dlgEl.close === 'function') dlgEl.close();
    else dlgEl.removeAttribute('open');
  }

  /* ---- 第 69 轮：编辑模式 ---- */
  var editingId = '';
  var addTitleEl = document.getElementById('w-add-title');
  var posterFieldEl = document.getElementById('add-poster-field');
  var posterTipEl = document.getElementById('add-poster-tip');
  var posterTipHtml = posterTipEl ? posterTipEl.innerHTML : '';
  var ADD_TITLE = '添加观影记录';
  var ADD_SUBMIT = '提交';

  /* ---- 第 80 轮 P6：删除（两段式确认）----
     第一次点「删除这条」只是把按钮变成「确认删除？」（5 秒后自动放下），
     第二次点才真的发请求 —— 不弹原生 confirm（样式突兀、部分环境还会被拦）。
     只删除 data/watch.json 里的这一条，海报文件保留：既能从 git 历史恢复，
     也不会误伤共用同一张图的重看条目（如《河西走廊》录过两次）。 */
  var DELETE_LABEL = '删除这条';
  var DELETE_ARMED = '确认删除？';
  var deleteArmed = false;
  var deleteTimer = 0;

  function resetDeleteArm() {
    deleteArmed = false;
    if (deleteTimer) { clearTimeout(deleteTimer); deleteTimer = 0; }
    if (deleteBtn) {
      deleteBtn.textContent = DELETE_LABEL;
      deleteBtn.classList.remove('is-armed');
      deleteBtn.disabled = false;
    }
  }
  if (deleteBtn) {
    deleteBtn.addEventListener('click', function () {
      if (!editingId) return;
      if (!deleteArmed) {
        deleteArmed = true;
        deleteBtn.textContent = DELETE_ARMED;
        deleteBtn.classList.add('is-armed');
        setMsg('再点一次确认删除（只删记录，海报文件保留，可从 git 历史恢复）', 'err');
        deleteTimer = setTimeout(resetDeleteArm, 5000);
        return;
      }
      var go = editingId;
      resetDeleteArm();
      submitDelete(go);
    });
  }

  // 弹窗复位成「添加模式」（打开加号、或编辑保存后关闭都走这里）
  function resetAddChrome() {
    editingId = '';
    if (addTitleEl) addTitleEl.textContent = ADD_TITLE;
    if (submitEl) submitEl.textContent = ADD_SUBMIT;
    if (posterFieldEl) posterFieldEl.hidden = false;
    if (fileEl) { fileEl.disabled = false; fileEl.hidden = false; }
    if (posterTipEl && posterTipHtml) posterTipEl.innerHTML = posterTipHtml;
    if (deleteBtn) deleteBtn.hidden = true;   // 只有编辑模式才显示删除
    resetDeleteArm();
    resetDupArm();
    // 第 91 轮 A9：编辑过一条再点加号，原来的片名/评分会残留在表单里，
    // 既容易误录、又会让「防重复」提示对着旧片名报。这里统一清空（顺手修掉老问题）。
    FIELD_IDS.forEach(function (id) { setField(id, ''); });
    resetPreview();
  }

  var FIELD_IDS = ['add-title', 'add-en', 'add-kind', 'add-year',
                   'add-watched', 'add-rating', 'add-order', 'add-country', 'add-tags', 'add-note'];
  function setField(id, v) {
    var el = document.getElementById(id);
    if (el) el.value = v == null ? '' : String(v);
  }
  function fieldVal(id) {
    var el = document.getElementById(id);
    return el ? String(el.value == null ? '' : el.value).trim() : '';
  }

  /* 第 95 轮：国别
     数据形态是 countries: ["美国", "英国"]（数组）—— 合拍片单值会丢信息。
     ⚠️ 手填 124 条必然出现「美国 / 美 / US / USA」四种写法，所以这里做**归一化**：
        别名表统一收敛，输出永远只有规范名；同一部里重复的国别去重。
     ⚠️ 第 98 轮改口径：大陆与台湾一律并进「中国」（用户：「中国大陆与中国台湾 合并成中国」）。
        港澳仍是独立规范名「中国香港 / 中国澳门」—— 两地电影产业单列，且现有数据里没有它们。 */
  var COUNTRY_ALIAS = {
    '中国': '中国', '中国大陆': '中国', '大陆': '中国', '内地': '中国',
    'cn': '中国', 'china': '中国', 'prc': '中国', 'mainland': '中国',
    '中国香港': '中国香港', '香港': '中国香港', '港': '中国香港', 'hk': '中国香港', 'hongkong': '中国香港',
    '中国澳门': '中国澳门', '澳门': '中国澳门', '澳': '中国澳门', 'mo': '中国澳门', 'macau': '中国澳门', 'macao': '中国澳门',
    '中国台湾': '中国', '台湾': '中国', '台': '中国', 'tw': '中国', 'taiwan': '中国',
    '美国': '美国', '美': '美国', 'us': '美国', 'usa': '美国', 'america': '美国', 'unitedstates': '美国',
    '日本': '日本', '日': '日本', 'jp': '日本', 'japan': '日本',
    '韩国': '韩国', '南韩': '韩国', '韩': '韩国', 'kr': '韩国', 'korea': '韩国', 'southkorea': '韩国',
    '英国': '英国', '英': '英国', 'uk': '英国', 'gb': '英国', 'britain': '英国', 'england': '英国',
    '法国': '法国', '法': '法国', 'fr': '法国', 'france': '法国',
    '德国': '德国', '德': '德国', 'de': '德国', 'germany': '德国',
    '意大利': '意大利', '意': '意大利', 'it': '意大利', 'italy': '意大利',
    '西班牙': '西班牙', '西': '西班牙', 'es': '西班牙', 'spain': '西班牙',
    '葡萄牙': '葡萄牙', 'pt': '葡萄牙', 'portugal': '葡萄牙',
    '加拿大': '加拿大', '加': '加拿大', 'ca': '加拿大', 'canada': '加拿大',
    '澳大利亚': '澳大利亚', '澳洲': '澳大利亚', 'au': '澳大利亚', 'australia': '澳大利亚',
    '新西兰': '新西兰', 'nz': '新西兰', 'newzealand': '新西兰',
    '俄罗斯': '俄罗斯', '俄国': '俄罗斯', '俄': '俄罗斯', 'ru': '俄罗斯', 'russia': '俄罗斯',
    '印度': '印度', '印': '印度', 'in': '印度', 'india': '印度',
    '泰国': '泰国', '泰': '泰国', 'th': '泰国', 'thailand': '泰国',
    '爱尔兰': '爱尔兰', 'ie': '爱尔兰', 'ireland': '爱尔兰',
    '瑞典': '瑞典', 'se': '瑞典', 'sweden': '瑞典',
    '丹麦': '丹麦', 'dk': '丹麦', 'denmark': '丹麦',
    '挪威': '挪威', 'no': '挪威', 'norway': '挪威',
    '芬兰': '芬兰', 'fi': '芬兰', 'finland': '芬兰',
    '荷兰': '荷兰', 'nl': '荷兰', 'netherlands': '荷兰',
    '比利时': '比利时', 'be': '比利时', 'belgium': '比利时',
    '瑞士': '瑞士', 'ch': '瑞士', 'switzerland': '瑞士',
    '奥地利': '奥地利', 'at': '奥地利', 'austria': '奥地利',
    '波兰': '波兰', 'pl': '波兰', 'poland': '波兰',
    '捷克': '捷克', 'cz': '捷克', 'czech': '捷克',
    '土耳其': '土耳其', 'tr': '土耳其', 'turkey': '土耳其',
    '巴西': '巴西', 'br': '巴西', 'brazil': '巴西',
    '墨西哥': '墨西哥', 'mx': '墨西哥', 'mexico': '墨西哥',
    '阿根廷': '阿根廷', 'ar': '阿根廷', 'argentina': '阿根廷',
    '南非': '南非', 'za': '南非', 'southafrica': '南非'
  };
  function normCountry(s) {
    var raw = String(s == null ? '' : s).trim().replace(/\s+/g, '');
    if (!raw) return '';
    return COUNTRY_ALIAS[raw.toLowerCase()] || raw;   // 表里没有的原样保留（别把生僻国名吞掉）
  }
  /* 分隔符：中英文逗号 / 顿号 / 分号 / 斜杠 / 竖线与空白都算 */
  function readCountryField() {
    var raw = fieldVal('add-country');
    if (!raw) return { v: [] };
    var out = [], seen = {};
    raw.split(/[,，、;；\/|\s]+/).forEach(function (part) {
      var c = normCountry(part);
      if (c && !seen[c]) { seen[c] = 1; out.push(c); }
    });
    return { v: out };
  }
  function countryText(it) {
    return Array.isArray(it.countries) ? it.countries.join(', ') : '';
  }

  /* 第 78 轮：读「排序」输入框
     · 留空            → 默认 3（合法）
     · 0~5 的整数字符串 → 取该值
     · 其它（小数 / 越界 / 负数 / 非数字）→ 非法，调用方负责提示并阻断保存
     · 浏览器原生 number 控件遇到 "abc" 这类会清空 value 并置 badInput，必须单独判，
       否则会被当成「留空」静默存成 3 */
  var ORDER_ERR = '排序只能填 0~5 的整数（留空按 3）';
  function readOrderField() {
    var el = document.getElementById('add-order');
    if (el && el.validity && el.validity.badInput) return { ok: false };
    var raw = el ? String(el.value == null ? '' : el.value).trim() : '';
    if (raw === '') return { ok: true, v: ORDER_DEFAULT };
    if (!/^[0-5]$/.test(raw)) return { ok: false };
    return { ok: true, v: Number(raw) };
  }
  // 校验失败时统一动作：提示 + 聚焦回填该字段
  function rejectOrder() {
    setMsg(ORDER_ERR, 'err');
    var el = document.getElementById('add-order');
    if (el) { el.focus(); if (el.select) el.select(); }
  }

  /* 第 100 轮：上映日期录入入口已按用户要求删除（HTML 无 #add-release、FIELD_IDS 不再含它）。
     releaseText() 对历史数据里 release_date 的兜底读取仍保留 —— 那是第 66 轮的时间轴展示契约，
     与录入界面无关（现有 124 条数据里 0 条有该字段，行为不变）。 */
  // 片名一改就撤掉上一次的「确认重复添加」，避免用户对着 A 片名确认、却提交了 B 片名
  var titleInputEl = document.getElementById('add-title');
  if (titleInputEl) {
    titleInputEl.addEventListener('input', function () {
      if (dupArmed) { resetDupArm(); setMsg(''); }
    });
  }

  // 打开编辑：预填现有字段 + 展示当前海报（编辑时不换图，避免旧图变孤儿文件）
  function openEdit(it) {
    if (!dlgEl || !it) return;
    editingId = it.id;
    setMsg('');
    syncTokenState();

    if (addTitleEl) addTitleEl.textContent = '编辑《' + it.title + '》';
    if (submitEl) submitEl.textContent = '保存修改';
    if (deleteBtn) { deleteBtn.hidden = false; resetDeleteArm(); }   // 第 80 轮 P6

    setField('add-title', it.title);
    setField('add-en', it.title_en || '');
    setField('add-kind', (it.kind === 'series' || it.kind === 'anime') ? it.kind : 'movie');
    setField('add-year', it.year || '');
    // date 控件只认 YYYY-MM-DD；「2026」「2026-10」这种粗粒度留空，保存时回退原值
    setField('add-watched', /^\d{4}-\d{2}-\d{2}$/.test(String(it.watched_at || '')) ? it.watched_at : '');
    setField('add-rating', it.rating == null ? '' : it.rating);
    // 第 78 轮：排序值预填 —— 老数据没有 order 字段，这里直接显示默认值 3
    setField('add-order', orderVal(it));
    setField('add-country', countryText(it));
    setField('add-tags', Array.isArray(it.tags) ? it.tags.join(', ') : '');
    setField('add-note', it.note || '');

    // 海报：只读展示当前图，禁用选图
    if (posterFieldEl) posterFieldEl.hidden = false;
    if (it.poster && previewEl) {
      previewEl.src = it.poster;
      previewEl.hidden = false;
      if (previewPhEl) previewPhEl.hidden = true;
    }
    if (fileEl) { fileEl.disabled = true; fileEl.hidden = true; }
    if (posterTipEl) posterTipEl.textContent = '编辑时保持原海报；要换图请重新录入该条。';

    if (typeof dlgEl.showModal === 'function') dlgEl.showModal();
    else dlgEl.setAttribute('open', '');
    setTimeout(function () {
      var t = document.getElementById('add-title');
      if (t) { t.focus(); t.select && t.select(); }
    }, 40);
  }

  // 保存编辑：保留 id / 海报 / 未改动的可选字段，只改表单里出现的字段
  function submitEdit() {
    var old = null;
    for (var i = 0; i < ALL.length; i++) if (ALL[i] && ALL[i].id === editingId) { old = ALL[i]; break; }
    if (!old) { setMsg('找不到这条记录，请刷新页面后重试', 'err'); return; }

    var title = fieldVal('add-title');
    if (!title) { setMsg('片名不能为空', 'err'); return; }
    captureToken();   // 第 171 轮：输入的 token 先进会话态，按需落盘
    if (!getToken()) {
      setMsg('还没设置 GitHub Token —— 展开最下方「GitHub Token」填一次即可', 'err');
      var box = document.getElementById('add-token-box');
      if (box) box.open = true;
      return;
    }

    // 海报路径：刚添加的条目在内存里是 blob URL，真实路径另存了一份
    var posterPath = old.__posterPath ||
      (String(old.poster || '').indexOf('blob:') === 0 ? '' : old.poster);
    if (!posterPath) { setMsg('这条记录的海报还没落库，请刷新页面后再编辑', 'err'); return; }

    var en = fieldVal('add-en');
    var kind = fieldVal('add-kind');
    kind = (kind === 'series' || kind === 'anime') ? kind : 'movie';   // 第 73 轮：番剧
    var watched = fieldVal('add-watched') || String(old.watched_at || '');
    var yearRaw = fieldVal('add-year');
    var ratingRaw = fieldVal('add-rating');
    var tagsRaw = fieldVal('add-tags');
    var note = fieldVal('add-note');
    var countryRead = readCountryField();   // 第 95 轮：国别（归一化 + 去重）
    // 第 78 轮：排序值校验（非法 → 提示并阻断保存，绝不静默改成默认值）
    var orderRead = readOrderField();
    if (!orderRead.ok) { rejectOrder(); return; }
    var next = { id: old.id, title: title, kind: kind, watched_at: watched, poster: posterPath };
    if (old.added_at) next.added_at = old.added_at;   // 第 72 轮：编辑只改字段，上传时间保持首次录入
    if (old.poster_w) next.poster_w = old.poster_w;
    if (old.poster_h) next.poster_h = old.poster_h;
    // 第 75 轮：变体字段随编辑保留（刚添加的条目内存里是 blob URL，真实路径在 __poster<N>Path）
    VARIANT_WIDTHS.forEach(function (w) {
      var real = old['__poster' + w + 'Path'] ||
        (String(old['poster_' + w] || '').indexOf('blob:') === 0 ? '' : old['poster_' + w]);
      if (real) next['poster_' + w] = real;
    });
    if (en) next.title_en = en;
    if (yearRaw) next.year = Number(yearRaw) || yearRaw;
    if (ratingRaw !== '' && !isNaN(Number(ratingRaw))) next.rating = Number(ratingRaw);
    next.order = orderRead.v;   // 第 78 轮：显式落库（留空时写默认 3，便于日后直接从数据读）
    /* 第 95 轮：国别。与 tags 不同 —— 编辑时表单已预填，留空代表用户主动清空，
       所以**显式不写**该字段（对象逐字段重建，不写即删除）。 */
    if (countryRead.v.length) next.countries = countryRead.v;
    if (tagsRaw) next.tags = tagsRaw.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    if (note) next.note = note;

    // id 跟随「观看日期 + slug」，但不与任何其他条目撞车（撞了就保持原 id）
    var candidate = watched + '-' + makeSlug(en, title);
    if (candidate !== old.id && !ALL.some(function (x) { return x && x.id === candidate; })) {
      next.id = candidate;
    }

    submitEl.disabled = true;
    setMsg('正在保存修改…', 'busy');
    var oldId = old.id;

    ghGet(DATA_PATH)
      .then(function (cur) {
        var data = cur ? JSON.parse(b64ToText(cur.content)) : { updated_at: '', items: [] };
        if (!Array.isArray(data.items)) data.items = [];
        var idx = -1;
        for (var k = 0; k < data.items.length; k++) {
          if (data.items[k] && data.items[k].id === oldId) { idx = k; break; }
        }
        if (idx < 0) throw new Error('仓库里找不到这条记录，可能刚被别处改动 —— 刷新页面后重试');
        data.items[idx] = next;
        data.items.sort(cmpTime);
        data.updated_at = localStamp(new Date());
        var text = JSON.stringify(data, null, 2) + '\n';
        return ghPut(DATA_PATH, textToB64(text), 'data(watch): 更新《' + title + '》', cur ? cur.sha : null)
          .then(function () {
            // A8：编辑可能改了观影日期（跨年），新旧两个年份都要重算
            maybeSyncShards(data, [shardYearOf(old), shardYearOf(next)]);
            return next;
          });
      })
      .then(function (item) {
        ALL = ALL.filter(function (x) { return x && x.id !== oldId; });
        ALL.push(item);
        ALL.sort(cmpTime);
        // 更新数据来源时间，页脚「更新于 …」跟着走
        updatedEl.textContent = '更新于 ' + localStamp(new Date()).slice(0, 10);
        paint();
        resetAddChrome();
        closeAdd();
        toast('已保存修改 · 约 15~40 秒后全设备生效', 'ok');
      })
      .catch(function (err) {
        console.error('[watch] edit failed', err);
        setMsg(String(err && err.message ? err.message : err), 'err');
      })
      .then(function () {
        submitEl.disabled = false;
      });
  }

  /* 第 80 轮 P6：删除一条记录 —— 从仓库 JSON 里摘掉这条（按原 id 匹配）后整份回写。
     用 PUT 覆盖而不是 DELETE 文件：JSON 是共享文件，删不掉也不该删；
     海报与变体文件一律保留（可能被同作品的重看条目共用，也能从 git 历史恢复）。 */
  function submitDelete(id) {
    var old = null;
    for (var i = 0; i < ALL.length; i++) if (ALL[i] && ALL[i].id === id) { old = ALL[i]; break; }
    if (!old) { setMsg('找不到这条记录，请刷新页面后重试', 'err'); return; }
    captureToken();   // 第 171 轮：输入的 token 先进会话态，按需落盘
    if (!getToken()) {
      setMsg('还没设置 GitHub Token —— 展开最下方「GitHub Token」填一次即可', 'err');
      var box = document.getElementById('add-token-box');
      if (box) box.open = true;
      return;
    }
    var delId = old.id, delTitle = old.title;
    if (deleteBtn) deleteBtn.disabled = true;
    if (submitEl) submitEl.disabled = true;
    setMsg('正在删除…', 'busy');

    ghGet(DATA_PATH)
      .then(function (cur) {
        var data = cur ? JSON.parse(b64ToText(cur.content)) : null;
        if (!data || !Array.isArray(data.items)) throw new Error('仓库数据读取失败，请刷新页面后重试');
        var before = data.items.length;
        data.items = data.items.filter(function (it) { return it && it.id !== delId; });
        if (data.items.length === before) {
          throw new Error('仓库里找不到这条记录，可能刚被别处改动 —— 刷新页面后重试');
        }
        data.updated_at = localStamp(new Date());
        var text = JSON.stringify(data, null, 2) + '\n';
        return ghPut(DATA_PATH, textToB64(text), 'data(watch): 删除《' + delTitle + '》', cur.sha)
          .then(function () {
            maybeSyncShards(data, [shardYearOf(old)]);
          });
      })
      .then(function () {
        ALL = ALL.filter(function (x) { return x && x.id !== delId; });
        updatedEl.textContent = '更新于 ' + localStamp(new Date()).slice(0, 10);
        paint();
        resetAddChrome();
        closeAdd();
        toast('已删除《' + delTitle + '》· 海报文件保留', 'ok');
      })
      .catch(function (err) {
        console.error('[watch] delete failed', err);
        setMsg(String(err && err.message ? err.message : err), 'err');
      })
      .then(function () {
        if (deleteBtn) deleteBtn.disabled = false;
        if (submitEl) submitEl.disabled = false;
      });
  }

  function submitAdd(e) {
    if (e) e.preventDefault();
    var titleEl = document.getElementById('add-title');
    var title = titleEl ? titleEl.value.trim() : '';
    if (!title) { setMsg('片名不能为空', 'err'); if (titleEl) titleEl.focus(); return; }
    captureToken();   // 第 171 轮：输入的 token 先进会话态，按需落盘
    if (!getToken()) {
      setMsg('还没设置 GitHub Token —— 展开最下方「GitHub Token」填一次即可', 'err');
      var box = document.getElementById('add-token-box');
      if (box) box.open = true;
      return;
    }
    var watchedEl = document.getElementById('add-watched');
    var watched = (watchedEl && watchedEl.value) || localDateValue(new Date());
    var kindEl = document.getElementById('add-kind');
    var kind = kindEl && (kindEl.value === 'series' || kindEl.value === 'anime') ? kindEl.value : 'movie';
    var enEl = document.getElementById('add-en');
    var en = enEl ? enEl.value.trim() : '';
    var yearEl = document.getElementById('add-year');
    var yearRaw = yearEl ? yearEl.value.trim() : '';
    var ratingEl = document.getElementById('add-rating');
    var ratingRaw = ratingEl ? ratingEl.value.trim() : '';
    var tagsEl = document.getElementById('add-tags');
    var tagsRaw = tagsEl ? tagsEl.value.trim() : '';
    var noteEl = document.getElementById('add-note');
    var note = noteEl ? noteEl.value.trim() : '';
    var countryAdd = readCountryField();   // 第 95 轮：国别（在链式请求前读，避免上传期间表单被改）

    /* 第 91 轮 A9：重名两段式确认（必须在算出 slug 之后）。
       · 编辑模式排除自身（只是改个名字不该被自己挡住），但不豁免 baseId
       · 新增时豁免 baseId 命中的那条「同 id 同片名 = 更新」记录
       · 重看是合法场景，第一次拦下并说明，第二次直接放行 */
    var slug = makeSlug(en, title);
    var baseId = watched + '-' + slug;
    if (!dupArmed) {
      var dup = findDuplicate(title, editingId, editingId ? '' : baseId);
      if (dup) { dupBlock(dup, title); return; }
    }

    // 第 69 轮：编辑模式走另外一条路径（保留原 id 与海报，只改表单字段）
    if (editingId) { submitEdit(); return; }

    // 第 78 轮：新增路径的排序值校验（编辑路径在 submitEdit 里校验，避免重复提示）
    var orderRead = readOrderField();
    if (!orderRead.ok) { rejectOrder(); return; }
    // id 延迟到拿到仓库数据后解析：同 id 同片名 = 更新；同 id 不同片名 = 追 -2/-3 后缀

    submitEl.disabled = true;
    var file = fileEl && fileEl.files && fileEl.files[0];
    setMsg(file ? '正在压缩海报…' : '正在生成占位海报…', 'busy');

    var pic = null;
    var variants = [];
    var posterName = '';
    var posterPath = '';
    (file ? posterFromFile(file) : posterPlaceholder(title))
      .then(function (p) {
        pic = p;
        return variantsFromBase(p);          // 第 75 轮：320/480 变体
      })
      .then(function (vs) {
        variants = vs || [];
        return sha8(pic.bytes);
      })
      .then(function (hash) {
        posterName = slug + '-' + hash + '.webp';
        posterPath = 'img/watch/' + posterName;
        variants.forEach(function (v) {
          v.name = posterName.replace(/\.webp$/, '-' + v.w + '.webp');
          v.rel = 'img/watch/' + v.name;
        });
        setMsg('正在上传海报…', 'busy');
        return ghGet(POSTER_DIR + '/' + posterName);
      })
      .then(function (existing) {
        // 同名说明内容哈希相同（之前传过同一张图），跳过上传
        if (existing) return null;
        return ghPut(POSTER_DIR + '/' + posterName, bytesToB64(pic.bytes),
          'data(watch): 海报 ' + posterName, null);
      })
      .then(function () {
        // 第 75 轮：依次上传变体（内容哈希命名，已存在则跳过；任一步失败则整体失败重试）
        var chain = Promise.resolve();
        variants.forEach(function (v) {
          chain = chain.then(function () {
            setMsg('正在上传海报 ' + v.w + 'px…', 'busy');
            return ghGet(POSTER_DIR + '/' + v.name);
          }).then(function (existing) {
            if (existing) return null;
            return ghPut(POSTER_DIR + '/' + v.name, bytesToB64(v.bytes),
              'data(watch): 海报 ' + v.name, null);
          });
        });
        return chain;
      })
      .then(function () {
        setMsg('正在写入 watch.json…', 'busy');
        return ghGet(DATA_PATH);
      })
      .then(function (cur) {
        var data = cur ? JSON.parse(b64ToText(cur.content)) : { updated_at: '', items: [] };
        if (!Array.isArray(data.items)) data.items = [];
        // 第 72 轮：同 id 且同片名 = 更新（上传时间沿用首次录入）；同 id 但不同片名 =
        // 追 -2 / -3 换新 id，避免同日两部都没英文名（slug 都回落 item）时后者把前者覆盖掉
        var baseId = watched + '-' + slug;
        var id = baseId, upd = null, n = 2;
        for (;;) {
          var clash = null;
          for (var ci = 0; ci < data.items.length; ci++) {
            if (data.items[ci] && data.items[ci].id === id) { clash = data.items[ci]; break; }
          }
          if (!clash) break;
          if (clash.title === title) { upd = clash; break; }
          id = baseId + '-' + n; n++;
        }
        var item = {
          id: id, title: title, kind: kind, watched_at: watched,
          added_at: (upd && upd.added_at) || localStamp(new Date()),
          poster: posterPath, poster_w: pic.w, poster_h: pic.h
        };
        // 第 75 轮：变体路径写进 json（没有变体的老条目/窄图则没有这两个字段）
        variants.forEach(function (v) { item['poster_' + v.w] = v.rel; });
        if (en) item.title_en = en;
        if (yearRaw) item.year = Number(yearRaw) || yearRaw;
        if (ratingRaw !== '' && !isNaN(Number(ratingRaw))) item.rating = Number(ratingRaw);
        item.order = orderRead.v;   // 第 78 轮：排序值（0~5，默认 3）
        /* 第 95 轮：国别。同 id 重录（upd 命中）时若这次没填，沿用已有值 ——
           「+」录入不会预填，用户不该因为重录把国别弄丢。 */
        if (countryAdd.v.length) item.countries = countryAdd.v;
        else if (upd && Array.isArray(upd.countries) && upd.countries.length) item.countries = upd.countries;
        if (tagsRaw) item.tags = tagsRaw.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
        if (note) item.note = note;

        // 同 id 即更新：先移除旧的同 id 条目
        data.items = data.items.filter(function (it) { return it && it.id !== id; });
        data.items.push(item);
        data.items.sort(cmpTime);
        data.updated_at = localStamp(new Date());
        var text = JSON.stringify(data, null, 2) + '\n';
        return ghPut(DATA_PATH, textToB64(text), 'data(watch): 添加《' + title + '》', cur ? cur.sha : null)
          .then(function () {
            maybeSyncShards(data, [shardYearOf(item)]);
            return item;
          });
      })
      .then(function (item) {
        // 本机立刻可见：海报先用 blob URL 顶着，Pages 生效后刷新即为正式路径
        item.__posterPath = item.poster;          // 第 69 轮：留一份真实路径给「编辑」用
        item.poster = URL.createObjectURL(pic.blob);
        ephemeralUrls.push(item.poster);          // 第 171 轮：登记，退出页面时释放
        // 第 75 轮：变体同样先顶 blob URL，真实路径留底（__poster<N>Path）供编辑回写
        variants.forEach(function (v) {
          item['__poster' + v.w + 'Path'] = item['poster_' + v.w];
          item['poster_' + v.w] = URL.createObjectURL(v.blob);
          ephemeralUrls.push(item['poster_' + v.w]);
        });
        ALL = ALL.filter(function (it) { return it && it.id !== item.id; });
        ALL.push(item);
        ALL.sort(cmpTime);
        paint();
        if (formEl) formEl.reset();
        resetPreview();
        resetDupArm();          // 第 91 轮 A9：别把「确认重复添加」留到下一次打开
        closeAdd();
        toast('已提交 · 约 15~40 秒后全设备生效', 'ok');
      })
      .catch(function (err) {
        console.error('[watch] add failed', err);
        setMsg(String(err && err.message ? err.message : err), 'err');
      })
      .then(function () {
        submitEl.disabled = false;
      });
  }

  /* ---------- 第 204 轮：视图菜单 / 翻一部 / 放映厅翻页 ---------- */
  if (viewBtnEl && viewMenuEl) {
    viewBtnEl.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = viewMenuEl.hidden;
      viewMenuEl.hidden = !open;
      viewBtnEl.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    viewMenuEl.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-layout]') : null;
      if (!b) return;
      setLayout(b.getAttribute('data-layout'), { resetIdx: true });
      viewMenuEl.hidden = true;
      viewBtnEl.setAttribute('aria-expanded', 'false');
      viewBtnEl.focus();
    });
    document.addEventListener('click', function (e) {
      if (viewMenuEl.hidden) return;
      var t = e.target;
      if (t.closest && (t.closest('#w-view-menu') || t.closest('#w-view-btn'))) return;
      viewMenuEl.hidden = true;
      viewBtnEl.setAttribute('aria-expanded', 'false');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !viewMenuEl.hidden) {
        viewMenuEl.hidden = true;
        viewBtnEl.setAttribute('aria-expanded', 'false');
      }
    });
  }

  var flipBtnEl = document.getElementById('w-flip-btn');
  if (flipBtnEl) flipBtnEl.addEventListener('click', function () { openFlip(); });
  if (flipEl) {
    var fx = document.getElementById('w-flip-x');
    var fs = document.getElementById('w-flip-scrim');
    var fa = document.getElementById('w-flip-again');
    if (fx) fx.addEventListener('click', closeFlip);
    if (fs) fs.addEventListener('click', closeFlip);
    if (fa) fa.addEventListener('click', function () { openFlip(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeFlip();
    });
  }

  if (theaterEl) {
    window.addEventListener('resize', function () { if (layout === 'theater') fitTheater(); });
    theaterEl.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-th]') : null;
      if (!b) return;
      thIdx += b.getAttribute('data-th') === 'next' ? 1 : -1;
      paint();
    });
    document.addEventListener('keydown', function (e) {
      if (layout !== 'theater' || statsOn) return;
      if (e.key === 'ArrowRight') { thIdx += 1; paint(); }
      else if (e.key === 'ArrowLeft') { thIdx -= 1; paint(); }
    });
  }

  if (fabEl) fabEl.addEventListener('click', openAdd);
  var closeBtn = document.getElementById('w-add-close');
  if (closeBtn) closeBtn.addEventListener('click', closeAdd);
  var cancelBtn = document.getElementById('w-add-cancel');
  if (cancelBtn) cancelBtn.addEventListener('click', closeAdd);
  if (fileEl) fileEl.addEventListener('change', onPick);
  if (formEl) formEl.addEventListener('submit', submitAdd);
  var tokenSave = document.getElementById('add-token-save');
  if (tokenSave) tokenSave.addEventListener('click', function () {
    var v = (tokenEl.value || '').trim();
    if (!v) { setMsg('Token 为空', 'err'); return; }
    sessionToken = v;
    if (tokenRememberEl && tokenRememberEl.checked) {
      try { localStorage.setItem(TOKEN_KEY, v); } catch (e) {}
      setMsg('Token 已记住到本机（不会上传到任何地方）', 'ok');
    } else {
      try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
      setMsg('Token 本次会话可用，刷新后需重新输入（勾选「记住本机」才会保存）', 'ok');
    }
    tokenEl.value = '';
    syncTokenState();
  });
  var tokenClear = document.getElementById('add-token-clear');
  if (tokenClear) tokenClear.addEventListener('click', function () {
    sessionToken = '';
    if (tokenEl) tokenEl.value = '';
    if (tokenRememberEl) tokenRememberEl.checked = false;
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
    syncTokenState();
    setMsg('Token 已清除（本机与本次会话均已移除）', 'ok');
  });
  syncTokenState();

  /* 第 171 轮：录入用的 blob URL 在页面退出时统一回收（含刷新 / 关闭标签页）。
     用 pagehide 而非 unload：前者在 bfcache 与移动端都可靠触发，也不影响往返缓存。 */
  window.addEventListener('pagehide', function () {
    for (var i = 0; i < ephemeralUrls.length; i++) {
      try { URL.revokeObjectURL(ephemeralUrls[i]); } catch (e) {}
    }
    ephemeralUrls.length = 0;
  });

  /* ---------- 第 91 轮 A8：兼容双轨分片 ----------
     watch.json 仍是**权威源**；manifest.json + <年>.json 是它的按年投影，
     结构由 scripts/watch/shard-lib.mjs 定义，两边必须逐字一致：
       manifest = { version:1, source:'watch.json', updated_at, total,
                    years:[{year,file,count}] }        （years 降序）
       <年>.json = { year, items:[...] }
     ⚠️ 首屏先并行取主文件 + manifest，只有二者 updated_at 与条数都吻合才启用分片。
        这条校验不是多余：既保证「有人在 GitHub 网页直接改了 watch.json」时不会读到
        过期分片，也让既有回归套件用 page.route 注入 MOCK 时自动落回主文件 —— 30 个
        老套件一个都不用改。分片缺失 / 结构错 / 任一年文件失败，一律回退主文件。 */
  function shardYearOf(it) {
    var m = /^(\d{4})/.exec(String(it && it.watched_at || ''));
    return m ? m[1] : '0000';
  }
  function buildShards(data) {
    var by = {};
    (data.items || []).forEach(function (it) {
      var y = shardYearOf(it);
      (by[y] = by[y] || []).push(it);
    });
    var years = Object.keys(by).sort().reverse();
    return {
      manifest: {
        version: 1, source: 'watch.json',
        updated_at: data.updated_at || '',
        total: (data.items || []).length,
        years: years.map(function (y) {
          return { year: y, file: y + '.json', count: by[y].length };
        })
      },
      chunks: years.map(function (y) { return { year: y, items: by[y] }; })
    };
  }
  function putShardFile(rel, obj, message) {
    return ghGet(GH_SHARD_DIR + rel).then(function (cur) {
      var text = JSON.stringify(obj, null, 2) + '\n';
      return ghPut(GH_SHARD_DIR + rel, textToB64(text), message, cur ? cur.sha : null);
    });
  }
  /* 主文件保存成功后调用：只 PUT 受影响的年份分片 + manifest。
     best-effort —— 失败只警告，绝不把「已提交」翻成失败（主文件才是权威源）。 */
  function syncShards(data, changedYears) {
    var s = buildShards(data);
    var want = {};
    (changedYears || []).forEach(function (y) { want[y] = 1; });
    var jobs = s.chunks.filter(function (c) { return want[c.year]; })
      .map(function (c) {
        return putShardFile(c.year + '.json', c, 'data(watch): 同步 ' + c.year + ' 年分片');
      });
    // 年份被删空时也要写一个空片，否则 manifest 仍指向旧内容
    Object.keys(want).forEach(function (y) {
      if (!s.chunks.some(function (c) { return c.year === y; })) {
        jobs.push(putShardFile(y + '.json', { year: y, items: [] },
          'data(watch): 清空 ' + y + ' 年分片'));
      }
    });
    return Promise.all(jobs).then(function () {
      return putShardFile('manifest.json', s.manifest, 'data(watch): 同步分片清单');
    });
  }
  function shardWarn(e) {
    console.warn('[watch] 分片同步失败（主文件已保存，请运行 npm run shard 重建）：', e);
  }
  /* 分片是仓库文件，只有生产 Pages 上的录入才写回它。
     本地静态服务 / 回归环境里的分片是 scripts/watch/watch-shard.mjs 生成的磁盘文件，
     网页根本改不了，发这些请求只会拖慢录入、还会污染既有套件的 API 请求计数。
     ?syncshards=1 供第 91 轮回归显式开启，用来验证同步链路本身。
     即使没同步，首屏对账发现 manifest.updated_at 落后也会自动回退整份主文件，
     用户看到的数据永远是对的。 */
  function shardsSyncEnabled() {
    if (/[?&]syncshards=1(?:&|$)/.test(location.search)) return true;
    return /\.github\.io$/i.test(location.hostname);
  }
  function maybeSyncShards(data, years) {
    if (!shardsSyncEnabled()) return;
    syncShards(data, years).catch(shardWarn);
  }

  /* ---------- 第 104 轮：年度歌单数据 ----------
     独立 JSON（不走分片、不进 SW）：歌单和观影记录不是一份数据，用户稍后手工录入，
     刷新即见 —— 所以 no-store，别吃 Pages 的 10 分钟缓存。
     结构：{ years: [ { year: '2026', songs: [ { title, artist, cover } ] } ] }
     cover 可以是 img/songs/ 下的相对路径，也可以是完整 URL；留空或加载失败都露音符占位。 */
  function songCoverUrl(u) {
    var s = String(u || '').trim();
    if (!s || /^(?:javascript|vbscript):/i.test(s) || /^\/\//.test(s)) return '';
    return s;
  }
  function normalizeSongs(data) {
    var raw = data && Array.isArray(data.years) ? data.years : [];
    return raw.map(function (g) {
      var y = String((g && g.year) || '').trim();
      var list = (g && Array.isArray(g.songs)) ? g.songs : [];
      return {
        year: y,
        songs: list.filter(function (s) { return s && String(s.title || '').trim(); })
          .map(function (s) {
            return {
              title: String(s.title || '').trim(),
              artist: String(s.artist || '').trim(),
              cover: songCoverUrl(s.cover)
            };
          })
      };
    }).filter(function (g) { return /^\d{4}$/.test(g.year) && g.songs.length; })
      .sort(function (a, b) { return b.year.localeCompare(a.year); });
  }
  function loadSongs() {
    return fetch(SONGS_URL + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        SONGS = normalizeSongs(d);
        if (statsOn) renderStats();   // 数据晚到时补一次重绘，不用用户切视图
      })
      .catch(function (err) { console.warn('[watch] 年度歌单未加载：', err && err.message); });
  }

  function readMaster() {
    return fetch(DATA_URL, { cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (d) {
        return {
          items: Array.isArray(d) ? d : (d && d.items) || [],
          updated_at: (d && d.updated_at) || ''
        };
      });
  }
  function readShards(master) {
    return fetch(SHARD_MANIFEST, { cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('manifest HTTP ' + r.status);
        return r.json();
      })
      .then(function (mf) {
        if (!mf || mf.version !== 1 || !Array.isArray(mf.years) || !mf.years.length) {
          throw new Error('manifest 结构不对');
        }
        // 与权威主文件对账：任一不符都说明分片落后（或主文件被别处改过 / 被测试注入）
        if (mf.updated_at !== master.updated_at || mf.total !== master.items.length) {
          throw new Error('分片与主文件版本不一致');
        }
        return Promise.all(mf.years.map(function (y) {
          return fetch(SHARD_DIR + y.file, { cache: 'no-cache' }).then(function (r) {
            if (!r.ok) throw new Error(y.file + ' HTTP ' + r.status);
            return r.json();
          });
        })).then(function (chunks) {
          var items = [];
          chunks.forEach(function (c) {
            if (c && Array.isArray(c.items)) items = items.concat(c.items);
          });
          if (items.length !== mf.total) throw new Error('分片条数与清单不符');
          return { items: items, updated_at: master.updated_at };
        });
      });
  }
  function loadData() {
    return readMaster().then(function (master) {
      return readShards(master).catch(function (err) {
        console.warn('[watch] 回退整份主文件：', err && err.message);
        return master;
      });
    });
  }

  /* ---------- 启动 ---------- */
  // 第 75 轮：视图/排序用固定默认值（网格 + 评分序），不再读 localStorage；
  // 只有筛选类别 kind 还持久化。遗留的 watch-layout / watch-sort 键不再读取。
  var savedKind = null;
  try { savedKind = localStorage.getItem(KIND_KEY); } catch (e) {}
  setLayout('grid', true);
  setKind(savedKind, true);
  setSort('rating', true);

  // 加了 no-cache：每次向服务器做一次协商（GitHub Pages 会给 304），
  // 改完 json 刷新即见，不必等 CDN 的 10 分钟缓存过期
  // 第 104 轮：歌单是独立数据，不阻塞首屏（失败只留空态，观影页照常能用）
  loadSongs();

  /* 第 162 轮：首屏数据内联（window.__WATCH_BOOT，由 inline-watch.mjs 构建期写入）。
     策略与 index 的 __BOOT 不同——watch 用户会经网页加号直推新片（只改 json 不重跑
     build），内联数据可能落后。所以：
       ① 有内联数据 → 立刻用它渲染海报墙（零请求、零空白等待）；
       ② 后台静默 loadData() 取最新数据，对比 updated_at：
          一样 → 什么都不做（画面不动，零闪烁）；
          不同 → 悄悄替换 ALL 并重绘（用户刚录的片刷新即见）。
     没有内联数据（老页面缓存 / 构建未跑）→ 走原来的等待加载路径。 */
  var boot = window.__WATCH_BOOT;
  var bootUsed = false;
  if (boot && Array.isArray(boot.items) && boot.items.length) {
    bootUsed = true;
    ALL = boot.items.slice().sort(cmpTime);
    if (boot.updated_at) updatedEl.textContent = '更新于 ' + String(boot.updated_at).slice(0, 10);
    paint();  // 秒渲染：DOM 解析到这里海报墙就出来了，不等任何网络请求
  }

  loadData()
    .then(function (res) {
      var stamp = res.updated_at || '';
      // 内联数据与最新数据一致 → 画面已是对的，别重绘（避免闪烁 + 省一次全墙重建）
      if (bootUsed && stamp === (boot.updated_at || '')) return;
      ALL = res.items.slice().sort(cmpTime);
      updatedEl.textContent = stamp ? '更新于 ' + String(stamp).slice(0, 10) : '';
      paint();
    })
    .catch(function (err) {
      emptyEl.hidden = false;
      /* 第 170 轮：错误路径也判空——HTML 结构稍变时，这里原本会在错误处理中
         二次抛 TypeError，用户连「数据加载失败」都看不到。 */
      var t = emptyEl.querySelector('.w-empty-title');
      var tip = emptyEl.querySelector('.w-empty-tip');
      if (t) t.textContent = '数据加载失败';
      if (tip) tip.textContent = '无法读取 ' + DATA_URL + '（' + (err && err.message) + '）。若是本地直接双击打开，请用本地服务访问。';
      var pre = emptyEl.querySelector('.w-empty-code');
      if (pre) pre.hidden = true;
      console.error('[watch] load failed', err);
    });
})();
