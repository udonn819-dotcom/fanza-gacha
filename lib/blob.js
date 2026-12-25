// FANZAガチャ「みんなの履歴」共通処理 (Vercel Blob)
// 訪問者1人につき visitors/{visitor_id}.json を1つ持ち、上書き更新する。
// Blobの高度操作（put/list）はHobby無料枠で月2,000回までのため、
// 抽選1回 = put 1回、読み取り系は list 1回に抑える設計。
import { put, list, get } from "@vercel/blob";

export const VISITOR_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const WORK_RE = /^(d_\d{4,8}|b_[0-9a-f]{12})$/;

export const cleanNick = (n) =>
  typeof n === "string" ? n.replace(/[<>&"']/g, "").trim().slice(0, 20) : "";

export function json(obj, status = 200, cacheControl = "no-store") {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": cacheControl },
  });
}

const visitorPath = (id) => `visitors/${id}.json`;

export async function readVisitor(id) {
  try {
    const result = await get(visitorPath(id), { access: "public" });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    const text = await new Response(result.stream).text();
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function writeVisitor(id, data) {
  await put(visitorPath(id), JSON.stringify(data), {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
  });
}

export async function listVisitors() {
  const { blobs } = await list({ prefix: "visitors/", limit: 1000 });
  return blobs
    .map((b) => ({
      id: b.pathname.replace(/^visitors\//, "").replace(/\.json$/, ""),
      uploadedAt: new Date(b.uploadedAt).getTime(),
    }))
    .filter((v) => VISITOR_RE.test(v.id));
}
