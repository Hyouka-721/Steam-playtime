/* 生成 A/B/C 三个首页统计区实验页 */
import fs from 'fs';

const DIR = 'C:/Users/33329/WorkBuddy/2026-10-13-18-17-49/steam-playtime/experiments/';
const COVER = (id) => `https://hyouka-721.github.io/Steam-playtime/img/covers/${id}.webp`;

const commonCss = `
:root{
  --bg:#0b0b0e;--surface:#141419;--surface2:#1b1b22;--surface3:#22222b;
  --ink:#f4ede3;--soft:#c8bbae;--muted:#8e8175;--faint:#5f574e;
  --line:rgba(244,237,227,.10);--line2:rgba(244,237,227,.18);
  --gold:#e8a04d;--gold2:#f4c58f;--good:#7dc29a;
  --mono:ui-monospace,"SFMono-Regular","Cascadia Mono",Consolas,monospace;
  --sans:ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;
  --ease:cubic-bezier(.22,.72,.2,1);
}
*{box-sizing:border-box}
html{background:var(--bg)}
body{margin:0;color:var(--ink);font-family:var(--sans);-webkit-font-smoothing:antialiased;
  background:
    radial-gradient(900px 560px at 4% -10%,rgba(232,160,77,.13),transparent 62%),
    radial-gradient(900px 620px at 96% 8%,rgba(120,130,200,.05),transparent 62%),
    linear-gradient(180deg,#0b0b0e,#09090b 70%);
  min-height:100vh;
}
body::before{content:"";position:fixed;inset:0;z-index:0;pointer-events:none;opacity:.10;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.18'/%3E%3C/svg%3E");
  mix-blend-mode:screen;
}
a{color:inherit;text-decoration:none}button{font:inherit;color:inherit}
.wrap{position:relative;z-index:1;max-width:1320px;margin:0 auto;padding:0 28px 70px}
.top{display:flex;align-items:center;gap:24px;height:66px;border-bottom:1px solid var(--line);margin-bottom:28px}
.brand{display:flex;align-items:center;gap:10px;font-size:10px;letter-spacing:.24em;text-transform:uppercase;font-weight:700}
.brand i{width:8px;height:8px;border-radius:50%;background:var(--gold);box-shadow:0 0 18px rgba(232,160,77,.8)}
.nav{display:flex;gap:3px;margin-left:12px}
.nav a{padding:7px 11px;border-radius:99px;font-size:11px;color:var(--muted);transition:.2s}
.nav a:hover{background:var(--surface2);color:var(--ink)}
.nav a.on{background:var(--ink);color:var(--bg)}
.top .right{margin-left:auto;display:flex;align-items:center;gap:10px;font-size:10px;color:var(--muted)}
.pill{border:1px solid var(--line);border-radius:99px;padding:7px 11px;background:var(--surface)}
.eyebrow{display:flex;align-items:center;gap:9px;font-size:9px;letter-spacing:.22em;text-transform:uppercase;color:var(--muted)}
.eyebrow:before{content:"";width:22px;height:1px;background:currentColor;opacity:.45}
.num{font-family:var(--mono);font-variant-numeric:tabular-nums;letter-spacing:-.06em}
.spark{display:block;width:100%;height:64px;overflow:visible}
.bar{height:4px;border-radius:99px;background:rgba(244,237,227,.09);overflow:hidden}
.bar i{display:block;height:100%;border-radius:inherit;background:var(--gold);transform:scaleX(0);transform-origin:left;animation:grow 1s var(--ease) forwards;animation-delay:.25s}
@keyframes grow{to{transform:scaleX(1)}}
.ring{--p:33.5;width:54px;height:54px;border-radius:50%;display:grid;place-items:center;position:relative;
  background:conic-gradient(var(--gold) calc(var(--p)*1%),rgba(244,237,227,.10) 0)}
.ring:after{content:"";position:absolute;inset:6px;border-radius:50%;background:var(--surface)}
.ring b{position:relative;z-index:1;font:600 11px var(--mono)}
/* 年度入口 */
.year{
  position:relative;overflow:hidden;display:grid;grid-template-columns:1.2fr .8fr auto;align-items:center;gap:30px;
  margin-top:18px;padding:26px 30px;border-radius:20px;border:1px solid rgba(232,160,77,.28);
  background:
    radial-gradient(700px 260px at 12% -20%,rgba(232,160,77,.28),transparent 60%),
    radial-gradient(600px 260px at 90% 130%,rgba(150,90,40,.22),transparent 62%),
    linear-gradient(135deg,#211a14,#12100e);
  transition:transform .3s var(--ease),border-color .3s;
}
.year:hover{transform:translateY(-2px);border-color:rgba(232,160,77,.55)}
.year .tag{font:9px var(--mono);letter-spacing:.22em;color:var(--gold2);text-transform:uppercase}
.year h3{margin:9px 0 0;font-size:clamp(22px,2.5vw,36px);letter-spacing:-.04em;line-height:1.1}
.year p{margin:8px 0 0;font-size:10px;color:rgba(244,237,227,.52);letter-spacing:.08em}
.year .go{width:48px;height:48px;border-radius:50%;display:grid;place-items:center;border:1px solid rgba(244,237,227,.22);font-size:18px;transition:.3s}
.year:hover .go{background:var(--gold);color:#1a1208;border-color:var(--gold);transform:translateX(4px)}
.mini{display:grid;grid-template-rows:repeat(7,10px);grid-auto-flow:column;grid-auto-columns:10px;gap:3px;height:auto;opacity:.9;justify-content:end}
.mini i{border-radius:2px;background:rgba(244,237,227,.07);opacity:0;animation:pop .4s var(--ease) forwards;animation-delay:calc(var(--i)*4ms)}
.mini i[data-v="1"]{background:rgba(232,160,77,.25)}
.mini i[data-v="2"]{background:rgba(232,160,77,.45)}
.mini i[data-v="3"]{background:rgba(232,160,77,.7)}
.mini i[data-v="4"]{background:var(--gold)}
@keyframes pop{to{opacity:1}}
/* 榜单 */
.list{margin-top:30px}
.list-head{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;padding-bottom:14px;border-bottom:1px solid var(--line)}
.list-head h2{margin:0;font-size:20px;letter-spacing:-.03em}
.list-head span{font-size:10px;color:var(--muted);letter-spacing:.1em}
.rows{margin-top:4px}
.row{display:grid;grid-template-columns:30px 66px minmax(0,1fr) 110px 80px 62px;align-items:center;gap:13px;padding:10px 6px;border-bottom:1px solid var(--line);border-radius:10px;transition:background .2s}
.row:hover{background:rgba(244,237,227,.035)}
.row .n{font:10px var(--mono);color:var(--faint);text-align:right}
.row img{width:66px;height:31px;object-fit:cover;border-radius:4px}
.row .nm b{display:block;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.row .nm span{display:block;margin-top:3px;font-size:9px;color:var(--muted)}
.row .bar{height:4px}
.row .mins{font:10px var(--mono);text-align:right;color:var(--soft)}
.row .last{font:9px var(--mono);text-align:right;color:var(--faint)}
.reveal{opacity:0;transform:translateY(10px);animation:rise .7s var(--ease) forwards;animation-delay:var(--d,0ms)}
@keyframes rise{to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important}.reveal{opacity:1;transform:none}.mini i{opacity:1}}
@media(max-width:900px){
  .wrap{padding:0 14px 50px}.top{margin-bottom:20px}.nav{display:none}
  .year{grid-template-columns:1fr auto;gap:16px;padding:20px}.year .mini{display:none}
  .row{grid-template-columns:24px 54px minmax(0,1fr) 70px;gap:9px}.row .last{display:none}.row img{width:54px;height:26px}
  .row .bar{display:none}
}
`;

/* A：1 主 + 3 辅，一整块面板 */
const statsA = `
<section class="statsA reveal">
  <div class="a-hero">
    <div class="eyebrow">Total playtime</div>
    <div class="a-big num">1464<span>h</span>21<span>min</span></div>
    <div class="a-sub"><span class="chip">↑ +42 h 53 min / 14d</span><span>自 2026-10-13 开始记录</span></div>
    <svg class="spark" viewBox="0 0 520 64" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8a04d" stop-opacity=".28"/><stop offset="1" stop-color="#e8a04d" stop-opacity="0"/></linearGradient></defs>
      <path d="M0,52 L37,48 L74,50 L111,43 L148,46 L185,31 L222,37 L259,25 L296,29 L333,18 L370,24 L407,12 L444,17 L481,8 L520,11 L520,64 L0,64 Z" fill="url(#sg)"/>
      <path d="M0,52 L37,48 L74,50 L111,43 L148,46 L185,31 L222,37 L259,25 L296,29 L333,18 L370,24 L407,12 L444,17 L481,8 L520,11" fill="none" stroke="#e8a04d" stroke-width="2"/>
    </svg>
  </div>
  <div class="a-side">
    <div class="a-metric"><div><span>最近游玩</span><b class="num">28<span>h</span>23<span>min</span></b></div><small>↑ 5 h 12 min vs 上周期</small><div class="bar"><i style="width:62%"></i></div></div>
    <div class="a-metric"><div><span>成就</span><b class="num">33.5<span>%</span></b></div><small>885 / 2641 unlocked</small><div class="ring" style="--p:33.5"><b>33%</b></div></div>
    <div class="a-metric"><div><span>游戏库</span><b class="num">39<span>/55</span></b></div><small>16 款从未启动</small><div class="bar"><i style="width:71%"></i></div></div>
  </div>
  <div class="a-foot"><span>数据截至 2026-12-02</span><span>48 active days · 41-day streak · best 7 h 16</span></div>
</section>
`;

/* B：横向仪表条 */
const statsB = `
<section class="statsB reveal">
  <div class="b-seg b-total">
    <div class="eyebrow">Total playtime</div>
    <div class="b-big num">1464<span>h</span>21<span>min</span></div>
    <div class="b-sub">↑ +42 h 53 min / 14d</div>
    <svg class="spark" viewBox="0 0 300 44" preserveAspectRatio="none" aria-hidden="true"><path d="M0,36 L23,33 L46,35 L69,29 L92,31 L115,22 L138,26 L161,17 L184,21 L207,12 L230,16 L253,7 L276,11 L300,6" fill="none" stroke="#e8a04d" stroke-width="1.8"/></svg>
  </div>
  <div class="b-seg"><span>最近游玩</span><b class="num">28<span>h</span>23<span>min</span></b><small>↑ 5 h 12 min</small></div>
  <div class="b-seg"><span>成就</span><b class="num">33.5<span>%</span></b><small>885 / 2641</small></div>
  <div class="b-seg"><span>游戏库</span><b class="num">39<span>/55</span></b><small>已玩 71%</small></div>
  <div class="b-date">SYNC<br><b>2026-12-02</b></div>
</section>
`;

/* C：1 大 + 2×2 */
const statsC = `
<section class="statsC reveal">
  <div class="c-big">
    <div class="eyebrow">Total playtime</div>
    <div class="c-num num">1464<span>h</span>21<span>min</span></div>
    <div class="c-sub"><span class="chip">↑ +42 h 53 min / 14d</span><span>48 active days</span></div>
    <svg class="spark" viewBox="0 0 480 70" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8a04d" stop-opacity=".25"/><stop offset="1" stop-color="#e8a04d" stop-opacity="0"/></linearGradient></defs>
      <path d="M0,56 L40,51 L80,54 L120,44 L160,48 L200,33 L240,39 L280,26 L320,31 L360,19 L400,24 L440,12 L480,16 L480,70 L0,70 Z" fill="url(#cg)"/>
      <path d="M0,56 L40,51 L80,54 L120,44 L160,48 L200,33 L240,39 L280,26 L320,31 L360,19 L400,24 L440,12 L480,16" fill="none" stroke="#e8a04d" stroke-width="2"/>
    </svg>
  </div>
  <div class="c-mini"><span>最近游玩</span><b class="num">28<span>h</span>23<span>min</span></b><small>↑ 5 h 12 min vs 上周期</small></div>
  <div class="c-mini"><span>成就</span><b class="num">33.5<span>%</span></b><small>885 / 2641 unlocked</small><div class="ring" style="--p:33.5"><b>33%</b></div></div>
  <div class="c-mini"><span>游戏库</span><b class="num">39<span>/55</span></b><small>已玩 71%</small><div class="bar"><i style="width:71%"></i></div></div>
  <div class="c-mini c-data"><span>数据截止</span><b class="num">2026-12-02</b><small><i class="dot"></i>每日 23:30 采集</small></div>
</section>
`;

const variantCss = `
/* A */
.statsA{display:grid;grid-template-columns:1.25fr .75fr;border:1px solid var(--line);border-radius:22px;background:var(--surface);box-shadow:0 30px 80px rgba(0,0,0,.22);overflow:hidden}
.a-hero{padding:26px 28px 22px;border-right:1px solid var(--line);min-width:0}
.a-big{margin-top:14px;font-size:clamp(52px,6vw,86px);line-height:.9;font-weight:700}
.a-big span,.b-big span,.c-num span{font-size:.28em;font-weight:400;color:var(--muted);margin:0 5px 0 7px;letter-spacing:0}
.a-sub{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px;font-size:10px;color:var(--muted)}
.chip{display:inline-flex;padding:4px 8px;border-radius:99px;background:rgba(125,194,154,.10);border:1px solid rgba(125,194,154,.22);color:var(--good);font-size:9px}
.a-hero .spark{margin-top:14px;height:58px}
.a-side{display:grid;grid-template-rows:repeat(3,1fr)}
.a-metric{position:relative;padding:16px 22px;border-bottom:1px solid var(--line);display:flex;flex-direction:column;justify-content:center;gap:6px}
.a-metric:last-child{border-bottom:0}
.a-metric>div:first-child{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.a-metric span{font-size:10px;color:var(--muted);letter-spacing:.08em}
.a-metric b{font-size:22px;font-weight:600;letter-spacing:-.04em}
.a-metric small{font-size:9px;color:var(--faint)}
.a-metric .ring{position:absolute;right:18px;bottom:14px}
.a-metric:nth-child(2){padding-right:82px}
.a-foot{grid-column:1/-1;display:flex;justify-content:space-between;gap:14px;padding:10px 18px;border-top:1px solid var(--line);font:9px var(--mono);color:var(--faint);letter-spacing:.04em}
/* B */
.statsB{display:grid;grid-template-columns:2.1fr 1fr 1fr 1fr auto;border:1px solid var(--line);border-radius:18px;background:var(--surface);overflow:hidden}
.b-seg{padding:20px 22px;border-left:1px solid var(--line);display:flex;flex-direction:column;justify-content:center;gap:6px;min-width:0}
.b-seg:first-child{border-left:0}
.b-seg>span{font-size:9px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.b-seg b{font-size:24px;font-weight:600;letter-spacing:-.04em;white-space:nowrap}
.b-seg b span{font-size:.55em;color:var(--muted);margin-left:3px}
.b-seg small{font-size:9px;color:var(--faint)}
.b-total{background:linear-gradient(160deg,rgba(232,160,77,.07),transparent 60%)}
.b-big{margin-top:7px;font-size:clamp(38px,3.8vw,54px);font-weight:700;line-height:.9}
.b-sub{font-size:9px;color:var(--good)}
.b-total .spark{height:38px;margin-top:6px;max-width:310px}
.b-date{padding:0 20px;display:flex;flex-direction:column;justify-content:center;gap:5px;border-left:1px solid var(--line);font:8px var(--mono);color:var(--faint);letter-spacing:.12em;text-align:right}
.b-date b{font-size:9px;color:var(--soft);font-weight:400}
/* C */
.statsC{display:grid;grid-template-columns:1.3fr 1fr 1fr;grid-template-rows:1fr 1fr;gap:12px}
.c-big{grid-row:1/3;border:1px solid var(--line);border-radius:20px;background:var(--surface);padding:26px 28px;display:flex;flex-direction:column;min-width:0}
.c-num{margin-top:16px;font-size:clamp(48px,5.4vw,76px);font-weight:700;line-height:.9}
.c-sub{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px;font-size:10px;color:var(--muted)}
.c-big .spark{margin-top:auto;height:72px}
.c-mini{position:relative;border:1px solid var(--line);border-radius:16px;background:var(--surface);padding:16px 18px;display:flex;flex-direction:column;justify-content:center;gap:6px;min-width:0}
.c-mini>span{font-size:9px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.c-mini b{font-size:22px;font-weight:600;letter-spacing:-.04em}
.c-mini b span{font-size:.55em;color:var(--muted);margin-left:3px}
.c-mini small{font-size:9px;color:var(--faint)}
.c-mini .ring{position:absolute;right:16px;bottom:14px}
.c-mini .bar{margin-top:2px}
.c-data .dot{display:inline-block;width:5px;height:5px;border-radius:50%;background:var(--good);margin-right:4px}
@media(max-width:900px){
  .statsA{grid-template-columns:1fr}.a-hero{border-right:0;border-bottom:1px solid var(--line)}.a-foot{display:flex;flex-direction:column;gap:4px;padding:10px 18px;font-size:8px}
  .statsB{grid-template-columns:1fr 1fr}.b-seg{border-left:0;border-top:1px solid var(--line)}.b-total{grid-column:1/-1}.b-date{grid-column:auto;border-left:0;text-align:left;padding:18px 22px;flex-direction:column;justify-content:center;gap:5px}
  .statsC{grid-template-columns:1fr 1fr;grid-template-rows:auto}.c-big{grid-column:1/-1;grid-row:auto;min-height:250px}.c-big .spark{margin-top:20px}
}
`;

const banner = (mini) => `
<a class="year reveal" href="redesign-v2.html" style="--d:120ms">
  <div>
    <div class="tag">2026 · Year in review</div>
    <h3>把这一年，重新放一遍。</h3>
    <p>1464 h · 39 games · 41-day streak · 8 perfect games</p>
  </div>
  <div class="mini" aria-hidden="true">${mini}</div>
  <div class="go">→</div>
</a>
`;

const rows = `
<div class="row"><span class="n">1</span><img src="${COVER(646570)}" alt=""><div class="nm"><b>杀戮尖塔</b><span>Slay the Spire</span></div><div class="bar"><i style="width:100%"></i></div><span class="mins">509 h 00</span><span class="last">12-01</span></div>
<div class="row"><span class="n">2</span><img src="${COVER(105600)}" alt=""><div class="nm"><b>泰拉瑞亚</b><span>Terraria</span></div><div class="bar"><i style="width:39%"></i></div><span class="mins">199 h 59</span><span class="last">11-30</span></div>
<div class="row"><span class="n">3</span><img src="${COVER(227300)}" alt=""><div class="nm"><b>欧洲卡车模拟2</b><span>Euro Truck Simulator 2</span></div><div class="bar"><i style="width:29%"></i></div><span class="mins">145 h 26</span><span class="last">11-29</span></div>
`;

const page = (title, variant) => `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title><style>${commonCss}${variantCss}</style></head><body>
<div class="wrap">
  <header class="top">
    <div class="brand"><i></i> Game Time</div>
    <nav class="nav"><a class="on" href="#">概览</a><a href="#">游戏库</a><a href="#">成就</a><a href="#">数据</a></nav>
    <div class="right"><span class="pill">Minster</span><span>2026</span></div>
  </header>
  ${variant}
  ${banner('<i data-v="1" style="--i:0"></i><i data-v="0" style="--i:1"></i><i data-v="2" style="--i:2"></i><i data-v="0" style="--i:3"></i><i data-v="3" style="--i:4"></i><i data-v="1" style="--i:5"></i><i data-v="0" style="--i:6"></i><i data-v="2" style="--i:7"></i><i data-v="1" style="--i:8"></i><i data-v="4" style="--i:9"></i><i data-v="0" style="--i:10"></i><i data-v="1" style="--i:11"></i><i data-v="3" style="--i:12"></i><i data-v="2" style="--i:13"></i><i data-v="0" style="--i:14"></i><i data-v="1" style="--i:15"></i><i data-v="2" style="--i:16"></i><i data-v="4" style="--i:17"></i><i data-v="0" style="--i:18"></i><i data-v="1" style="--i:19"></i><i data-v="2" style="--i:20"></i><i data-v="3" style="--i:21"></i><i data-v="0" style="--i:22"></i><i data-v="1" style="--i:23"></i><i data-v="2" style="--i:24"></i><i data-v="0" style="--i:25"></i><i data-v="1" style="--i:26"></i><i data-v="3" style="--i:27"></i>')}
  <section class="list reveal" style="--d:180ms">
    <div class="list-head"><h2>Most played</h2><span>按累计时长 · TOP 3</span></div>
    <div class="rows">${rows}</div>
  </section>
</div>
</body></html>`;

// 修正 banner 调用（上面模板里多了一个引号，重写）
let __seed = 7;
const BANNER_MINI = Array.from({ length: 98 }, (_, i) => {
  __seed = (__seed * 1664525 + 1013904223) >>> 0;
  const r = __seed / 4294967296;
  const v = r < .42 ? 0 : 1 + Math.floor(r * 4);
  return `<i data-v="${v}" style="--i:${i}"></i>`;
}).join('');

const render = (title, stats) => `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title><style>${commonCss}${variantCss}</style></head><body>
<div class="wrap">
  <header class="top">
    <div class="brand"><i></i> Game Time</div>
    <nav class="nav"><a class="on" href="#">概览</a><a href="#">游戏库</a><a href="#">成就</a><a href="#">数据</a></nav>
    <div class="right"><span class="pill">Minster</span><span>2026</span></div>
  </header>
  ${stats}
  ${banner(BANNER_MINI)}
  <section class="list reveal" style="--d:180ms">
    <div class="list-head"><h2>Most played</h2><span>按累计时长 · TOP 3</span></div>
    <div class="rows">${rows}</div>
  </section>
</div>
</body></html>`;

fs.writeFileSync(DIR + 'stats-a.html', render('Game Time — Stats A', statsA));
fs.writeFileSync(DIR + 'stats-b.html', render('Game Time — Stats B', statsB));
fs.writeFileSync(DIR + 'stats-c.html', render('Game Time — Stats C', statsC));
console.log('written', ['stats-a.html','stats-b.html','stats-c.html'].join(', '));
