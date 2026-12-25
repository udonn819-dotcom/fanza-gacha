// POST /api/draw {visitor_id, work_id, nickname?}
import { VISITOR_RE, WORK_RE, cleanNick, json, readVisitor, writeVisitor } from "../lib/blob.js";

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad json" }, 400);
  }
  const visitor = String(body.visitor_id || "");
  const work = String(body.work_id || "");
  const nick = cleanNick(body.nickname);
  if (!VISITOR_RE.test(visitor) || !WORK_RE.test(work)) {
    return json({ error: "bad id" }, 400);
  }

  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const data = (await readVisitor(visitor)) || {
    nickname: null,
    total: 0,
    works: {},
    recent: [],
    last_ts: 0,
    day: { date: today, count: 0 },
  };

  // 荒らし対策: 同一IDは2秒に1回まで、1日500回まで
  if (data.last_ts && now - data.last_ts < 2000) {
    return json({ error: "too fast" }, 429);
  }
  if (data.day?.date !== today) data.day = { date: today, count: 0 };
  if (data.day.count >= 500) return json({ error: "daily limit" }, 429);

  data.total += 1;
  data.day.count += 1;
  data.last_ts = now;
  if (nick) data.nickname = nick;
  const w = data.works[work] || { count: 0, last: 0 };
  w.count += 1;
  w.last = now;
  data.works[work] = w;
  data.recent = [{ work_id: work, created_at: now }, ...(data.recent || [])].slice(0, 50);

  await writeVisitor(visitor, data);
  return json({ ok: true });
}
