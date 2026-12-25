// FANZAガチャ「みんなの履歴」API (Cloudflare Worker + D1)
// POST /draw {visitor_id, work_id, nickname?}
// GET  /random-history?exclude=visitor_id
// GET  /recent
const ALLOWED_ORIGINS = [
  "https://udonn819-dotcom.github.io",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
];
const VISITOR_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WORK_RE = /^(d_\d{4,8}|b_[0-9a-f]{12})$/;

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}
function json(request, obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(request) },
  });
}
const cleanNick = n =>
  typeof n === "string" ? n.replace(/[<>&"']/g, "").trim().slice(0, 20) : "";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (url.pathname === "/draw" && request.method === "POST") {
      let body;
      try { body = await request.json(); } catch { return json(request, { error: "bad json" }, 400); }
      const visitor = String(body.visitor_id || "");
      const work = String(body.work_id || "");
      const nick = cleanNick(body.nickname);
      if (!VISITOR_RE.test(visitor) || !WORK_RE.test(work)) {
        return json(request, { error: "bad id" }, 400);
      }
      const now = Date.now();
      // 荒らし対策: 同一IDは2秒に1回まで、1日500回まで
      const last = await env.DB.prepare(
        "SELECT MAX(created_at) AS t, SUM(created_at > ?) AS today FROM draws WHERE visitor_id = ?"
      ).bind(now - 86400000, visitor).first();
      if (last?.t && now - last.t < 2000) return json(request, { error: "too fast" }, 429);
      if ((last?.today || 0) >= 500) return json(request, { error: "daily limit" }, 429);
      await env.DB.prepare(
        "INSERT INTO draws (visitor_id, work_id, nickname, created_at) VALUES (?, ?, ?, ?)"
      ).bind(visitor, work, nick || null, now).run();
      return json(request, { ok: true });
    }

    if (url.pathname === "/random-history" && request.method === "GET") {
      const exclude = url.searchParams.get("exclude") || "";
      // 自分以外を優先し、いなければ自分でも可
      let row = await env.DB.prepare(
        "SELECT visitor_id FROM draws WHERE visitor_id != ? GROUP BY visitor_id ORDER BY RANDOM() LIMIT 1"
      ).bind(exclude).first();
      if (!row) {
        row = await env.DB.prepare(
          "SELECT visitor_id FROM draws GROUP BY visitor_id ORDER BY RANDOM() LIMIT 1"
        ).first();
      }
      if (!row) return json(request, { empty: true });
      const vid = row.visitor_id;
      const agg = await env.DB.prepare(
        `SELECT work_id, COUNT(*) AS count, MAX(created_at) AS last
         FROM draws WHERE visitor_id = ? GROUP BY work_id ORDER BY last DESC LIMIT 200`
      ).bind(vid).all();
      const meta = await env.DB.prepare(
        `SELECT COUNT(*) AS total,
                (SELECT nickname FROM draws WHERE visitor_id = ? AND nickname IS NOT NULL
                 ORDER BY created_at DESC LIMIT 1) AS nickname
         FROM draws WHERE visitor_id = ?`
      ).bind(vid, vid).first();
      return json(request, {
        nickname: meta?.nickname || null,
        is_self: vid === exclude,
        total: meta?.total || 0,
        kinds: agg.results.length,
        draws: agg.results,
      });
    }

    if (url.pathname === "/recent" && request.method === "GET") {
      const rows = await env.DB.prepare(
        "SELECT work_id, nickname, created_at FROM draws ORDER BY created_at DESC LIMIT 20"
      ).all();
      return json(request, { recent: rows.results });
    }

    return json(request, { error: "not found" }, 404);
  },
};
