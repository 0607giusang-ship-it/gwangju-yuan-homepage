// 광주유안교회 서비스워커 — 판 v3 (PLAN_r5 C.2). build.py 가 만든다 — 손으로 고치지 말 것.
// 지키는 약속
//  (1) 꼭 필요한 파일(CRITICAL)을 하나라도 못 받거나, 첫 화면(./ · index.html)의 지문이 EXPECT_INDEX 와
//      다르면 설치를 포기한다 -> 지금 쓰던 판이 그대로 남는다.
//  (2) 지우는 저장본은 이 홈페이지 이름(PREFIX)으로 시작하는 것뿐이다. 같은 주소의 다른 앱(말씀런 등)은 건드리지 않는다.
//  (3) 첫 화면은 지문이 맞을 때만 저장한다(다른 판의 화면이 저장본을 덮지 않는다). admin.html 은 저장하지 않는다.
var PREFIX = "gwangju-yuan-shell-";
var CACHE_NAME = PREFIX + "v3";
var EXPECT_INDEX = "3081374513fff0bca211b5fc73f10b61d918268267803835ff5bdb88d4ee73a8";
var CRITICAL = ["./", "./index.html", "./manifest.json", "./firebase-config.js"];
var OPTIONAL = ["./icon-192.png", "./icon-512.png", "./images/pastor.jpg", "./images/evangelist.jpg", "./images/church.jpg"];
var SCOPE_PATH = new URL(self.registration.scope).pathname;

function hex(buf) {
  var b = new Uint8Array(buf), s = "";
  for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? "0" : "") + b[i].toString(16);
  return s;
}
function hashOf(res) {
  return res.clone().arrayBuffer().then(function (b) { return crypto.subtle.digest("SHA-256", b); }).then(hex);
}
function isShell(pathname) { return pathname === SCOPE_PATH || pathname === SCOPE_PATH + "index.html"; }
function pathOf(u) { return new URL(u, self.registration.scope).pathname; }

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(CRITICAL.map(function (u) {
        return fetch(new Request(u, { cache: "reload" })).then(function (res) {
          if (!res.ok) throw new Error("critical " + u + " " + res.status);
          if (!isShell(pathOf(u))) return cache.put(u, res);
          return hashOf(res).then(function (h) {
            if (h !== EXPECT_INDEX) throw new Error("hash " + u);
            return cache.put(u, res);
          });
        });
      })).then(function () {
        return Promise.all(OPTIONAL.map(function (u) {
          return fetch(new Request(u, { cache: "reload" })).then(function (res) {
            return res.ok ? cache.put(u, res) : null;
          }).catch(function () { return null; });
        }));
      });
    }).then(function () {
      return self.skipWaiting();
    }).catch(function (e) {
      // 설치 포기: 반쯤 채운 이 판의 저장본을 지우고 실패를 알린다(지금 판이 계속 일한다).
      return caches.delete(CACHE_NAME).then(function () { throw e; });
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.filter(function (n) {
        return n.indexOf(PREFIX) === 0 && n !== CACHE_NAME;
      }).map(function (n) { return caches.delete(n); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("message", function (event) {
  if (!event.data || event.data.type !== "version") return;
  var reply = { type: "version", cache: CACHE_NAME, expectIndex: EXPECT_INDEX };
  if (event.ports && event.ports[0]) event.ports[0].postMessage(reply);
  else if (event.source) event.source.postMessage(reply);
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.indexOf(SCOPE_PATH) !== 0) return;
  if (url.pathname === SCOPE_PATH + "admin.html") return; // 관리자 화면은 늘 인터넷에서(저장 안 함)
  var shell = isShell(url.pathname);
  var navigate = req.mode === "navigate";
  if (navigate && !shell) return; // 이 앱의 첫 화면이 아닌 문서는 손대지 않는다
  var net = shell ? fetch(new Request(url.href, { cache: "no-cache", credentials: "same-origin" })) : fetch(req);
  event.respondWith(
    net.then(function (res) {
      if (res.ok && res.type === "basic") {
        var copy = res.clone();
        var store = shell
          ? hashOf(copy).then(function (h) {
              if (h !== EXPECT_INDEX) return null; // 다른 판의 첫 화면은 보여 주기만 하고 저장하지 않는다
              return caches.open(CACHE_NAME).then(function (c) { return c.put(url.origin + url.pathname, copy); });
            })
          : caches.open(CACHE_NAME).then(function (c) { return c.put(req, copy); });
        event.waitUntil(store.catch(function () {}));
      }
      return res;
    }).catch(function () {
      return caches.open(CACHE_NAME).then(function (c) {
        if (!shell) return c.match(req);
        return c.match(url.origin + url.pathname).then(function (r) {
          return r || c.match(url.origin + SCOPE_PATH + "index.html");
        }).then(function (r) {
          return r || c.match(url.origin + SCOPE_PATH);
        });
      }).then(function (r) { return r || Response.error(); });
    })
  );
});
