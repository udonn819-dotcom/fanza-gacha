// GET /api/random-history?exclude=visitor_id — 誰か1人の履歴をランダム表示
import { json, listVisitors, readVisitor } from "../lib/blob.js";

export async function GET(request) {
  const exclude = new URL(request.url).searchParams.get("exclude") || "";
  const visitors = await listVisitors();
  if (!visitors.length) return json({ empty: true });
  // 自分以外を優先し、いなければ自分でも可
  const others = visitors.filter((v) => v.id !== exclude);
  const pool = others.length ? others : visitors;
  const picked = pool[Math.floor(Math.random() * pool.length)];
  const data = await readVisitor(picked.id);
  if (!data) return json({ empty: true });
  const draws = Object.entries(data.works || {})
    .map(([work_id, w]) => ({ work_id, count: w.count, last: w.last }))
    .sort((a, b) => b.last - a.last)
    .slice(0, 200);
  return json({
    nickname: data.nickname || null,
    is_self: picked.id === exclude,
    total: data.total || 0,
    kinds: Object.keys(data.works || {}).length,
    draws,
  });
}
