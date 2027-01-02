// Shared study pages at cardinalbible.app/s/<id>.
//
// The site itself is static on GitHub Pages, which can't draw a page per
// study. This Worker sits on the one route /s/* and forwards it to
// cardinal-api, which stores the study and draws the page on the server, so a
// link dropped in a group text shows the study's title in its preview.
// Everything else on the domain never reaches this code.
//
// Rules it keeps:
// - Nothing about a reader is stored or logged here. The reader's address is
//   passed to cardinal-api only for its in-memory hourly rate limit, behind a
//   shared secret so nobody else can claim an address.
// - Opens are counted once: by cardinal-api when it draws the page, or by one
//   ping from here when a cached copy is served because the server was slow.
// - A page the author took down is dropped from the cache at once.
//
// If this Worker is ever off, GitHub Pages answers /s/<id> with 404.html,
// which draws the same study in the browser. Links keep working either way.

const ID = /^\/s\/([a-hj-km-np-z2-9]{10})(\/get|\/report)?\/?$/;
const TIMEOUT_MS = 8000;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const match = url.pathname.match(ID);
    if (!match) return fetch(request);

    const api = env.API_ORIGIN || "https://cardinal-api-production.up.railway.app";
    const [, id, action] = match;
    const headers = forwardHeaders(request, env);

    // The button and the report form: straight through, redirect included.
    if (action) {
      return fetch(`${api}/s/${id}${action}`, {
        method: request.method,
        headers,
        body: request.method === "POST" ? await request.arrayBuffer() : undefined,
        redirect: "manual",
      });
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405 });
    }

    const cache = caches.default;
    const key = new Request(`${url.origin}/s/${id}`);

    let fresh;
    try {
      fresh = await fetchWithTimeout(`${api}/s/${id}`, { headers }, TIMEOUT_MS);
    } catch (_) {
      fresh = null;
    }

    if (fresh && fresh.status === 200) {
      const copy = new Response(fresh.body, fresh);
      copy.headers.set("Cache-Control", "public, max-age=60");
      ctx.waitUntil(cache.put(key, copy.clone()));
      return copy;
    }
    if (fresh && (fresh.status === 404 || fresh.status === 410)) {
      ctx.waitUntil(cache.delete(key));
      return fresh;
    }

    // Server slow or down: the last good copy, counted once from here.
    const cached = await cache.match(key);
    if (cached) {
      ctx.waitUntil(
        fetch(`${api}/api/public/shared-studies/${id}/open`, { method: "POST", headers }).catch(() => {})
      );
      return cached;
    }
    return fresh || new Response(unavailable(), {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex", "Retry-After": "30" },
    });
  },
};

function forwardHeaders(request, env) {
  const h = new Headers();
  for (const name of ["User-Agent", "Accept", "Content-Type", "Origin"]) {
    const v = request.headers.get(name);
    if (v) h.set(name, v);
  }
  if (env.EDGE_SECRET) {
    h.set("X-Cardinal-Edge", env.EDGE_SECRET);
    const ip = request.headers.get("CF-Connecting-IP");
    if (ip) h.set("X-Cardinal-Client-IP", ip);
  }
  return h;
}

async function fetchWithTimeout(resource, init, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(resource, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function unavailable() {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Cardinal</title>
<style>body{margin:0;background:#FAFAF7;color:#141414;font:17px/1.6 ui-serif,Georgia,serif}main{max-width:640px;margin:0 auto;padding:48px 22px}p{color:#6E6E67;font:15px -apple-system,system-ui,sans-serif}</style></head>
<body><main><h1>This study is taking a moment</h1><p>Try the link again in a few seconds.</p></main></body></html>`;
}
