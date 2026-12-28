/* ============================================================
   玩了什么 · 汇总视图专属模块（按需加载）
   首屏不下载本文件；首次进入 #view-replay 时由 app.js 注入并
   调用 window.__REPLAY__.mount(api) 注入宿主工具与状态。
   包含：一年点阵 + 当日明细（renderDrill）、游戏时间轴（renderTimeline）、
   点阵交互绑定（bindHx）。其余首屏逻辑仍留在 app.js。
   ============================================================ */
window.__REPLAY__ = {
  mount(api) {
    const { $, state, hm, hmHero, escapeHtml, CAPSULE, CAPSULE_SET, ICON,
            addDaysStr, capsuleHtml, observeCapsules, todayStr, weekStart } = api;

  /** 点阵记录起始年：2026 年及之后才有点阵数据，更早年份不记录、不可切换 */
  const HX_MIN_YEAR = 2026;

  function minutesOn(date) {
    const day = state.days.get(date);
    return day ? day.total_minutes ?? 0 : null;
  }

  /* ---------- 统计口径（，用户：自 10.13 起缺数据的日子一律按 0 分钟补齐） ----------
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

  /** 可选年份：记录起始年 ~ 最新数据年，外加今年（更早年份一律不纳入） */
  function hxYears() {
    const ys = new Set();
    for (const d of state.allDates) {
      const y = Number(d.slice(0, 4));
      if (Number.isFinite(y) && y >= HX_MIN_YEAR) ys.add(y);
    }
    ys.add(Math.max(HX_MIN_YEAR, new Date().getFullYear()));
    return [...ys].sort((a, b) => a - b);
  }

  /** 当前年份：state.drill.year 优先，否则落到最新数据所在年（不低于 HX_MIN_YEAR） */
  function hxYear() {
    const y = Number(state.drill.year);
    if (Number.isFinite(y) && y >= HX_MIN_YEAR) return y;
    const last = state.allDates[state.allDates.length - 1];
    return Math.max(HX_MIN_YEAR, last ? Number(last.slice(0, 4)) : new Date().getFullYear());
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
    /* 同一格子里移动鼠标会反复触发 mouseover，每次都重写 innerHTML +
       两次 getBoundingClientRect（强制同步布局）。气泡可见且日期没变时直接跳过，
       同值早退（原 setHero 的同款思路）。重绘时 hxTipHide 会隐藏气泡，守卫自然失效。 */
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

  /* 桌面固定布局下，按左列剩余空间给当日明细设 max-height，
     让超出 2 款的游戏只在 .hx-day-list 内滚动，点阵/时间轴固定不动。
     展开时数据卡让位隐藏，avail 直接按点阵下方整段空间算，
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
      图标与排版改成与主页榜单行一致的**横图胶囊**（复用 capsuleHtml），
      并铺满面板宽度（原来 max-width 880 让右侧空了一大块）。 */
  function renderHxDay() {
    const box = $('hx-day');
    if (!box) return;
    /* 先记住旧高度，
       内容同步替换后再把容器高度从旧值过渡到新值，避免行数变化时整块突然抽高/塌陷。 */
    const oldH = box.hidden ? 0 : box.getBoundingClientRect().height;
    const ds = state.drill.sel;
    document.querySelector('.rp-stack')?.classList.toggle('is-day-open', !!ds);
    if (!ds) { box.hidden = true; box.innerHTML = ''; return; }

    const day = state.days.get(ds);
    const list = (day?.games ?? [])
      .slice()
      .sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0));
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
            `<span class="hx-tt">${hmHero(x.minutes ?? 0)}</span>` +
            `</div>`
          );
        }).join('')
      : `<p class="hx-none">${day || hxMinutes(ds) !== null ? '这天没有游玩记录。' : '这天还没有采集到数据。'}</p>`;

    /* 按用户要求删除日期/周几/合计头与 × 收起键，只保留游戏列表，
       列表直接紧接点阵；收起仍可再点同一格或按 Esc。 */
    box.innerHTML = `<div class="hx-day-list">${rows}</div>`;
    box.hidden = false;
    /* 胶囊图走「占位 GIF + 观察器临近视口才赋 src」的懒加载（与主页榜单同一套），
       新插入的行必须重新挂一次，否则永远是透明占位块。 */
    observeCapsules(box);
    hxDayFit();

    /* 展开/收起明细会改变左列高度，可能带出（或收掉）竖向滚动条，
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
     用户反馈「点阵右侧留白过多」，要求「加大月份之间的间隙、适当增大列间距」。
     做法：不再用固定的 --hx（12.4px），而是按容器实测宽度反解出「格子边长 / 列间距 /
     月份间隙」三个值，让 53 列 + 11 个月份间隙刚好铺满。列模板由 JS 拼成
     `var(--hx) … var(--hx-mgap) …`，月份边界处插入一个更窄的「间隙列」（7 个 .hx-mgap 占满一列）。
     窗口变化时只改这三个 CSS 变量，不重绘 DOM。 */
  function hxFit(cols, spaces) {
    const root = $('hx-root');
    if (!root) return;
    /* 星期列已删，点阵可用全宽 */
    const W = Math.max(220, root.clientWidth);
    const total = cols + spaces;
    /* 不让格子吃掉全部余量 —— 先按「间距 ≈ 0.65 倍格子」定出边长（7~14px），
       剩下的宽度全摊给列间距；这样既铺满，又不会变成一排大方块。 */
    /* 拆成上下半年两段后列数减半，收紧间距系数并把上限提到 18px，
       让每格较全年单段显著放大（1440 下约 15px、390 下约 7.5px） */
    /* 列间距收紧（0.45→0.30）、格子上限 18→24；展开当日明细后若左列出现
       竖向滚动条，renderHxDay 会按新宽度重算本函数，避免旧宽度顶出横向滚动条。
       用户反馈点偏大，间距系数 0.30→0.55 缩小格子边长；
       按用户要求再调到 0.75；0.75→0.80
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

    /* ② 点阵本身按上半年(1~6月) / 下半年(7~12月) 拆成两段独立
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
        /* 恢复点击下钻的可访问性语义（纯展示时摘掉） */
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

    /* ⑦ 年份选择器（概览文字「2026 年 · 70 天有记录 · …」按用户要求删除） */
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
    syncYearNav();
  }

  /** 点阵两侧年份切换箭头：按点阵实际几何同步垂直位置与边界禁用态 */
  function syncYearNav() {
    const prev = $('hx-prev'), next = $('hx-next'), hx = $('hx-root'), cols = document.querySelector('.rp-cols');
    if (!prev || !next || !hx || !cols) return;
    const hr = hx.getBoundingClientRect(), cr = cols.getBoundingClientRect();
    const y = Math.round(hr.top - cr.top + hr.height / 2);
    prev.style.top = `${y}px`;
    next.style.top = `${y}px`;
    const cur = hxYear(), max = new Date().getFullYear();
    prev.disabled = cur <= HX_MIN_YEAR;
    next.disabled = cur >= max;
    prev.setAttribute('aria-label', cur > HX_MIN_YEAR ? `上一年（${cur - 1}）` : '上一年（无更早记录）');
    next.setAttribute('aria-label', `下一年（${cur + 1}）`);
  }

  // ---------- ①d 成就详情 ----------
  /** 解锁时间戳 → Asia/Shanghai 日期 */

  function hoursShort(m) {
    const n = Math.round(Number(m) || 0);
    if (n <= 0) return '0';
    if (n < 60) return `${n}min`;
    const h = Math.round((n / 60) * 10) / 10;
    return `${h % 1 === 0 ? Math.round(h) : h.toFixed(1)}h`;
  }

  /** 该日期所在周的周一（Asia/Shanghai 无关紧要：数据本身就是日期字符串） */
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
    /* 按用户要求删除「游戏时长突破 Xh」里程碑标签及每 500h 累计跨档计算。 */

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
        /* 周日期下方补该周总游玩时间。
           格式沿用时间轴角标同一把 hoursShort（2.7h / 45min），不另起口径。
           删掉「合计」前缀，左列只留时长，字体跟年份同一套。 */
        const weekTotal = list.reduce((a, g) => a + (g.minutes ?? 0), 0);
        return `<div class="tl-item">
          <div class="tl-left">
            ${showMonth ? `<div class="tl-month">${month}</div>` : '<div class="tl-month tl-month-ph"></div>'}
            <div class="tl-week">${range}</div>
            <div class="tl-week-total">${hoursShort(weekTotal)}</div>
          </div>
          <div class="tl-node"><span class="tl-dot"></span></div>
          <div class="tl-body">
            <div class="tl-games">${games}</div>
          </div>
        </div>`;
      })
      .join('');
  }

  // ---------- ④ 数据页 ----------
  /* 游戏时长占比图。
     口径 = Steam 终身累计（meta.games_lifetime 的 lifetime_minutes）——用户明确要求
     「所有游戏时长」而不是最近每日记录；取前 5，其余合并为 Others。
     美化：六个专用色相拉开，扇区留缝、中心挖空不放文字；图例只留名称 + 百分比，
     不写 title 属性（verify82 守全站零 title）。SVG 用 viewBox 缩放。 */

    function bindHx() {
    /* 年份切换：左右箭头逐年翻，上限今年、下限 HX_MIN_YEAR（2026），切年清掉当日明细选择 */
    const stepYear = (dir) => {
      const y = hxYear() + dir;
      if (y < HX_MIN_YEAR || y > new Date().getFullYear()) return;
      state.drill.year = y;
      state.drill.sel = null;
      renderDrill();
    };
    $('hx-prev')?.addEventListener('click', () => stepYear(-1));
    $('hx-next')?.addEventListener('click', () => stepYear(1));

    const hxGrid = $('hx-root');  // 事件委托到根，覆盖上下两段点阵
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
        /* 只有「明细完全在视口外」才轻推一下；此前日期头已删，直接以明细为基准。
           后桌面端整页不滚、左列 .rp-stack 自身滚动，故优先滚左列。 */
        const box = $('hx-day');
        if (box && !box.hidden) {
          const r = box.getBoundingClientRect();
          const vh = window.innerHeight;
          if (r.top > vh - 24) {
            const dy = Math.min(r.top - 96, r.top - vh + 96);
            if (dy > 0) {
              const stack = document.querySelector('.rp-stack');
              /* 桌面左列已固定不滚（overflow:hidden），仅窄屏可滚左列时轻推 */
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
      /* 窗口变化只重算「格子/间距/月份间隙」三个变量，不重绘 365 个节点 */
      let hxResizeT = 0;
      window.addEventListener('resize', () => {
        clearTimeout(hxResizeT);
        hxResizeT = setTimeout(() => {
          hxDayFit();
          const geo = $('hx-root')?.dataset.geo;
          if (!geo) return;
          const [c, s] = geo.split('|').map(Number);
          if (c > 0) hxFit(c, s);
          syncYearNav();
        }, 160);
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          hxTipHide();
          if (state.drill.sel) { state.drill.sel = null; renderDrill(); }
        }
      });
    }

    return { renderDrill, renderTimeline, hxDayFit, hxFit, hxTipHide, hxMinutes, bindHx };
  }
};
