// POST /api/admin-delete {visitor_id} — 管理用: 訪問者履歴の削除（x-admin-key必須）
import { del } from "@vercel/blob";
import { VISITOR_RE, json } from "../lib/blob.js";

export async function POST(request) {
  const key = request.headers.get("x-admin-key") || "";
  if (!process.env.ADMIN_KEY || key !== process.env.ADMIN_KEY) {
    return json({ error: "forbidden" }, 403);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad json" }, 400);
  }
  const visitor = String(body.visitor_id || "");
  if (!VISITOR_RE.test(visitor)) return json({ error: "bad id" }, 400);
  await del(`visitors/${visitor}.json`);
  return json({ ok: true });
}
