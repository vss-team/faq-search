/* NHN KCP FAQ 오프라인 도우미 (Service Worker)
   한 번 열어 본 FAQ 화면과 데이터(faq.json, knowledge.json)를 휴대폰에 저장해 두었다가,
   인터넷이 끊기거나 너무 느릴 때 저장해 둔 것으로 검색이 되게 합니다. 평소에는 항상 최신 내용을 먼저 받아 옵니다.
   AI 답변·질문 기록(Cloudflare Worker)은 건드리지 않습니다. */

const CACHE = "kcp-faq-v1";                 // 화면 구조를 크게 바꿨을 때 이 숫자를 올리면 저장된 옛 파일이 한 번에 지워집니다.
const NET_TIMEOUT_MS = 4000;                // 이 시간 안에 인터넷 응답이 없으면 저장해 둔 파일을 보여 줍니다.
const PRECACHE = ["index.html", "public/faq.json", "public/knowledge.json", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
const NAV_KEY = new URL("index.html", self.registration.scope).href;   // 주소 뒤에 ?q=질문 이 붙어도 같은 화면으로 저장

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.allSettled(PRECACHE.map((u) => c.add(new Request(u, { cache: "reload" })))))   // 파일 하나가 없어도 나머지는 저장
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  if (new URL(req.url).origin !== self.location.origin) return;       // AI·기록 서버(다른 주소) 요청은 그대로 통과
  e.respondWith(networkFirst(req));
});

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  const key = req.mode === "navigate" ? NAV_KEY : req;
  try {
    const res = await withTimeout(fetch(req), NET_TIMEOUT_MS);
    if (res && res.ok) cache.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(key, { ignoreSearch: req.mode === "navigate" });
    if (hit) return hit;
    return new Response("오프라인 상태이고 저장된 내용이 없습니다.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
