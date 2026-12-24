/* ============================================================
   Service Worker —— 两个页面共用一个（同域同 scope，只能存在一个）。
   第 75 轮起只管观影页；第 84 轮扩到首页，于是规则分两条线：

   A. 观影页（原规则一字未改）
      · /img/watch/*.webp          cache-first（文件名含内容哈希，永不变）
      · /data/watch.json           网络优先（刷新即最新，断网才回落）
   ⚠️ 第 91 轮 A8 的 data/watch/*.json 分片**故意不进 SW**：前端对账发现分片落后或
      拿不到时会自动回退整份主文件（而主文件本来就有离线副本），离线可用性不受影响；
      让分片走原生 HTTP 缓存即可，不必为此 bump 共用缓存版本、牵动两个页面的既有契约。

   B. 首页 / 游戏时长（第 84 轮新增，为「离线也能看」）
      · 页面导航（index / watch）   真·网络优先（cache:'reload' 绕开 HTTP 缓存）→ 断网回落上次的 HTML
      · /data/meta.json 等数据      网络优先（每晚 CI 会改，绝不吃旧值）
      · ?v= 的 css/js / 字体 / 图标 / manifest   cache-first（新发布=新 URL）
      · /img/covers/*.webp          cache-first（本地化后的游戏封面）

   ⚠️ 改本文件逻辑时同步 bump 下面的缓存版本号，旧缓存才会在 activate 时清掉。
   ⚠️ 不要在这里碰 /sw.js 自身（浏览器不缓存 SW 脚本的代理响应）。
   ============================================================ */
var CACHE = 'watch-posters-v1';
var DATA_CACHE = 'watch-data-v1';
// 第 144 轮：导航改为绕过 HTTP 缓存后，旧 shell 缓存要随 activate 清掉
var SHELL = 'app-shell-v2';
// 第 93 轮：achievements 改走 SWR，数据缓存的语义变了 → 换版本号，旧缓存随 activate 清掉
var APP_DATA = 'app-data-v2';

// 海报及其 320/480 变体（文件名含内容哈希，永不变内容）
var IMMUTABLE_RE = /\/img\/watch\/[^?#]+\.webp$/;
// 观影数据：可变资源，只做「网络优先 + 失败回落」
var DATA_RE = /\/data\/watch\.json$/;
// 本地化封面（第 84 轮）：文件名是 appid，内容可能随发布变化 → 仍按 URL 缓存，靠版本发布更替
var COVER_RE = /\/img\/covers\/[^?#]+\.webp$/;
// 首页数据（可变，网络优先）—— 第 93 轮把 achievements.json 单独拆出去走 SWR
var APP_DATA_RE = /\/data\/(?:meta\.json|daily\/\d{4}-\d{2}\.json)$/;
// 成就明细（第 93 轮）：解压 287KB / gzip 62KB，只在点「成就」卡时才需要。
// 它不需要「绝对不吃旧值」—— 每晚 23:30 才更新一次，而且页面上显示的是摘要
// （来自内联 meta），明细晚一版没有任何影响。所以给它 stale-while-revalidate：
// 有缓存就立刻给（实测第二次从 5.5s 降到几十毫秒），后台再悄悄更新。
var ACH_RE = /\/data\/(?:achievements\.json|achievements\/\d+\.json)$/;   // 第 272 轮：兼容按 appid 拆分的小文件
// 带版本号的静态资源（css / js / 字体 / 图标 / manifest）
var ASSET_RE = /\.(?:css|js|woff2?|png|webmanifest)$/;

/* 首屏外壳：只预缓存不随数据变化的那几件，避免每次 bump 都回来改清单
   ⚠️ 第 134 轮：花体字已 base64 内联进 style.css / watch.css，不再需要预缓存 blackrose.woff2
   （预缓存它会多下载 11KB 且页面根本不用，见 verify133 B1「零 woff2 请求」）。 */
var SHELL_LIST = ['./', 'index.html', 'manifest.webmanifest', 'img/icon-game-192-fb74092c.png', 'img/icon-game-512-fb74092c.png'];

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(warmup());
});

/** 预热外壳缓存：逐个失败互不影响（addAll 是全成或全败，这里不用它）。
 *  ⚠️ 必须把 font.css / style.css / app.js / fx.js 一起收进来 —— 首次访问时 SW 还没接管，
 *  这几个请求根本没经过 fetch 事件，不预热的话「断网刷新」会缺样式/字体/脚本。
 *  版本号是变的，所以这里**从 index.html 现场解析**（?v=NN），不在 SW 里写死。 */
function warmup() {
  return caches.open(SHELL).then(function (cache) {
    // 第 170 轮：直接复用 SHELL_LIST（原来逐字重复一份，改一处漏一处会漂移）
    var base = SHELL_LIST.slice();
    return fetch('index.html', { cache: 'reload' })
      .then(function (r) { return r.ok ? r.text() : ''; })
      .catch(function () { return ''; })
      .then(function (html) {
        var list = base.slice();
        var re = /(?:src|href)="((?:font|style|replay|app|fx)\.(?:css|js)\?v=\d+)"/g;
        var m;
        while ((m = re.exec(html))) list.push(m[1]);
        return Promise.all(list.map(function (u) {
          return cache.match(u).then(function (hit) {
            if (hit) return null;
            return fetch(u).then(function (res) {
              if (res && res.ok) return cache.put(u, res);
              return null;
            }).catch(function () {});
          });
        }));
      });
  }).catch(function () {});
}

/* 第 247 轮：清掉海报缓存里的孤儿（换海报后旧哈希文件不再被任何条目引用）。
   保持缓存名不变以免全量重下约 25MB；离线或取数失败时静默跳过，不影响激活。 */
function prunePosters() {
  return fetch('data/watch.json', { cache: 'reload' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .catch(function () { return null; })
    .then(function (data) {
      if (!data || !Array.isArray(data.items)) return null;
      var keep = {};
      for (var i = 0; i < data.items.length; i++) {
        var it = data.items[i];
        ['poster', 'poster_320', 'poster_480'].forEach(function (k) {
          if (it[k]) keep[new URL(it[k], self.location.origin).pathname] = true;
        });
      }
      return caches.open(CACHE).then(function (cache) {
        return cache.keys().then(function (keys) {
          return Promise.all(keys.map(function (req) {
            var u = new URL(req.url);
            return keep[u.pathname] ? null : cache.delete(req);
          }));
        });
      });
    })
    .catch(function () {});
}

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (k) {
          // 第 84 轮：四个缓存都保留，其余（旧版本）清掉
          return (k === CACHE || k === DATA_CACHE || k === SHELL || k === APP_DATA) ? null : caches.delete(k);
        }));
      })
      .then(prunePosters)
      .then(function () { return self.clients.claim(); })
  );
});

/** 网络优先：先 fetch，成功顺手存一份；失败才读缓存。
 *  init 只在导航时传 { cache: 'reload' }：GitHub Pages 给 index.html 的
 *  max-age=600 会让普通 fetch(req) 命中浏览器 HTTP 缓存，SW 以为自己走了网络，
 *  实际仍把旧 HTML（旧 ?v=）交回页面，于是新版 css/js 永远不生效。 */
function netFirst(req, cacheName, init) {
  return fetch(req, init).then(function (res) {
    if (res && res.ok) {
      var copy = res.clone();
      caches.open(cacheName).then(function (c) { c.put(req, copy); });
    }
    return res;
  }).catch(function () {
    return caches.open(cacheName).then(function (c) { return c.match(req); })
      .then(function (hit) { return hit || Response.error(); });
  });
}

/** 缓存优先：命中即返回，未命中再 fetch 并存。 */
function cacheFirst(req, cacheName) {
  return caches.open(cacheName).then(function (cache) {
    return cache.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      });
    });
  });
}

/** stale-while-revalidate（第 93 轮）：有缓存立刻给，同时后台更新；无缓存才等网络。
 *  用于「晚一版无所谓、但等不起」的资源 —— 目前只有成就明细。 */
function staleWhileRevalidate(req, cacheName) {
  return caches.open(cacheName).then(function (cache) {
    return cache.match(req).then(function (hit) {
      var revalidate = fetch(req).then(function (res) {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(function () {
        return hit || Response.error();
      });
      return hit || revalidate;
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;          // 跨域不碰

  /* ---- 页面导航：网络优先，断网回落到上次成功的那份 HTML ---- */
  if (req.mode === 'navigate') {
    // 第 144 轮：必须绕开 index.html 的 HTTP 缓存，否则发布后 10 分钟内
    // 老用户普通刷新仍拿到旧 HTML / 旧 app.js，8 款修复看起来“无效”。
    e.respondWith(netFirst(req, SHELL, { cache: 'reload' }));
    return;
  }

  // 第 80 轮：数据 —— 网络优先。fetch 先走，成功就顺手更新缓存；只有网络真失败
  // （离线 / DNS 挂）才回落到上一次成功的副本，避免断网时整页空白。
  if (DATA_RE.test(url.pathname)) {
    /* 第 169 轮：绕开 Pages 的 max-age=600 HTTP 缓存，否则 watch.json 更新后
       10 分钟内用户拿到的还是旧数据。第 171 轮：与 APP_DATA / 导航分支共用
       netFirst（原本手抄了一份等价逻辑，改一处容易漏一处）。 */
    e.respondWith(netFirst(req, DATA_CACHE, { cache: 'reload' }));
    return;
  }

  /* ---- 第 84 轮：首页数据（meta / 月度）—— 网络优先 ----
     第 169 轮修：必须传 { cache:'reload' } 绕开 HTTP 缓存。
     原实现用 netFirst(req) 默认走浏览器 HTTP 缓存，而 Pages 给数据文件
     max-age=600 —— 数据更新后 10 分钟内 fetch 直接拿旧副本，SW 以为走了网络、
     不再更新缓存，用户看到的就是「昨天数据跑到今天」的旧快照。
     与第 144 轮导航 HTML 的修复同理。 */
  if (APP_DATA_RE.test(url.pathname)) {
    e.respondWith(netFirst(req, APP_DATA, { cache: 'reload' }));
    return;
  }

  /* ---- 第 93 轮：成就明细 —— stale-while-revalidate（有缓存瞬间给，后台更新） ---- */
  if (ACH_RE.test(url.pathname)) {
    e.respondWith(staleWhileRevalidate(req, APP_DATA));
    return;
  }

  /* ---- 第 84 轮：本地封面 + 带版本号的静态资源 —— 缓存优先 ---- */
  if (COVER_RE.test(url.pathname)) {
    e.respondWith(cacheFirst(req, SHELL));
    return;
  }
  if (ASSET_RE.test(url.pathname) && url.pathname !== '/sw.js') {
    e.respondWith(cacheFirst(req, SHELL));
    return;
  }

  if (!IMMUTABLE_RE.test(url.pathname)) return;             // 只处理海报

  // 不可变资源：先缓存后网络，命中即返回（零网络）
  e.respondWith(
    caches.open(CACHE).then(function (cache) {
      return cache.match(req).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        });
      });
    })
  );
});
