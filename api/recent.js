// GET /api/recent — 最近みんなが引いた作品（直近20件）
import { json, listVisitors, readVisitor } from "../lib/blob.js";

export async function GET() {
  const visitors = await listVisitors();
  visitors.sort((a, b) => b.uploadedAt - a.uploadedAt);
  const top = visitors.slice(0, 8);
  const datas = await Promise.all(top.map((v) => readVisitor(v.id)));
  const recent = [];
  datas.forEach((d) => {
    if (!d) return;
    for (const r of d.recent || []) {
      recent.push({ work_id: r.work_id, nickname: d.nickname || null, created_at: r.created_at });
    }
  });
  recent.sort((a, b) => b.created_at - a.created_at);
  return json(
    { recent: recent.slice(0, 20) },
    200,
    "public, s-maxage=30, stale-while-revalidate=120"
  );
}
