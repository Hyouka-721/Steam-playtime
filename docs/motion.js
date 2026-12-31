/* motion.js — 滚动错峰淡入（卡片/榜单行退出动画）
 * 只给 .st-panel 这类滚动区元素加 .rv，临近视口时加 .in。
 * ⚠️ 不碰 .poster（摘除入场动画，此前连 w-fade-in 一并删除），
 *    不碰标题/页眉（verify56/58/133）。
 * reduced-motion 直接跳过绑定，元素保持可见。
 *
 * .rank-item 退出动画，解决第 8 行透明与刷新闪烁；
 * .card 也退出动画——用户要的是“刷新只更新数字”。卡片被挂
 * .rv（opacity:0）后再错峰淡入，肉眼就是“除了顶部栏全都消失后重新加载”。
 * 卡片数字本来就在 JS 到位后原地更新，不需要入场动画。
 */
(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) return;

  // .card 与 .rank-item 都不进选择器，刷新后首屏始终可见，
  // 数据到位只更新数字；动画只留给下方滚动区元素。
  /* 年报容器 #w-stats 内的 .st-panel 豁免滚动淡入 ——
     年报是点开即完整展示的数据面板，切类型/排序会整块重建面板；
     若重新挂 .rv(opacity:0) 再等 IO 加 .in，就是用户看到的「黑屏闪一下」。
     index 站首页的 .st-panel 不在此容器内，滚动淡入照旧。 */
  var SKIP = '#w-stats .st-panel';
  /* .tl-item 不加入场：时间轴是首次点史蒂夫切换后才 renderTimeline 生成 144 条，
     500ms 轮询 bind() 给**已经显示**的条目补挂 .rv(opacity:0)、再由 IO 逐条淡入，
     肉眼就是「先出现 → 突然变透明 → 再淡入」的闪烁，且只有第一次会触发
     （轮询 6 秒后停止）。与 watch.js flipPaint「时间轴切换保持瞬切」的契约一致。 */
  var SEL = '.st-panel';

  function observe(nodes, margin) {
    if (!nodes.length) return;
    var io = new IntersectionObserver(function (entries) {
      var shown = 0;
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target;
        el.style.setProperty('--rv-d', Math.min(shown++, 8) * 40 + 'ms');
        el.classList.add('in');
        io.unobserve(el);
      });
    }, { rootMargin: margin, threshold: 0.05 });
    nodes.forEach(function (el) { io.observe(el); });
  }

  function bind(root) {
    var nodes = [];
    (root || document).querySelectorAll(SEL).forEach(function (el) {
      if (el.closest && el.closest(SKIP)) {
        // 首次展开时可能已被绑过，主动清掉，保证 opacity 恒为 1
        el.classList.remove('rv', 'flat', 'in');
        el.style.removeProperty('--rv-d');
        return;
      }
      if (el.classList.contains('rv')) return;
      el.classList.add('rv');
      // 选择器内元素（首页年报面板）一律用 flat（纯 opacity），不做位移。
      el.classList.add('flat');
      nodes.push(el);
    });
    if (!nodes.length) return;
    observe(nodes, '0px 0px -8% 0px');
  }

  // 首屏：DOM 就绪后绑一次（脚本 defer，DOM 已解析）
  bind(document);
  // 视图切换 / 数据渲染后会新增节点 —— 用轻量轮询覆盖新增，不用 MutationObserver 省开销
  var ticks = 0;
  var timer = setInterval(function () {
    bind(document);
    if (++ticks >= 12) clearInterval(timer);  // 6 秒内最多补 12 次，之后停止
  }, 500);

  window.__motionReveal = bind;   // 暴露给渲染函数按需立即绑定
})();
