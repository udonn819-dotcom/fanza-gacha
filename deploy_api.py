#!/usr/bin/env python3
"""Cloudflare Worker + D1 デプロイ（connector CLI 経由）。

前提: /opt/hatch/bin/cloudflare が接続済みであること。
手順: D1作成(既存なら再利用) → スキーマ適用 → Workerアップロード(D1バインディング)
      → workers.dev サブドメイン有効化 → API URLを出力。
"""
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORKER_NAME = "fanza-gacha-api"
DB_NAME = "fanza-gacha"

SCHEMA = [
    "CREATE TABLE IF NOT EXISTS draws (id INTEGER PRIMARY KEY AUTOINCREMENT, "
    "visitor_id TEXT NOT NULL, work_id TEXT NOT NULL, nickname TEXT, "
    "created_at INTEGER NOT NULL)",
    "CREATE INDEX IF NOT EXISTS idx_draws_visitor ON draws(visitor_id, created_at)",
    "CREATE INDEX IF NOT EXISTS idx_draws_created ON draws(created_at DESC)",
]


def execute(code):
    args = json.dumps({"code": code})
    out = subprocess.run(
        ["/opt/hatch/bin/cloudflare", "execute", "--arguments-json", args],
        capture_output=True, text=True)
    if out.returncode != 0:
        print(out.stdout, out.stderr, file=sys.stderr)
        raise SystemExit("cloudflare execute failed")
    return json.loads(out.stdout)


def main():
    worker_code = (HERE / "worker.js").read_text()
    code = """
async () => {
  const DB_NAME = %s, WORKER_NAME = %s, SCHEMA = %s, WORKER_CODE = %s;
  // D1: 既存を探し、なければ作成
  const list = await cloudflare.request({method: "GET",
    path: `/accounts/${accountId}/d1/database`, query: {name: DB_NAME}});
  let db = (list.result || []).find(d => d.name === DB_NAME);
  if (!db) {
    const created = await cloudflare.request({method: "POST",
      path: `/accounts/${accountId}/d1/database`, body: {name: DB_NAME}});
    db = created.result;
  }
  for (const sql of SCHEMA) {
    await cloudflare.request({method: "POST",
      path: `/accounts/${accountId}/d1/database/${db.uuid}/query`,
      body: {sql}});
  }
  // Workerアップロード（D1バインディング付き）
  const metadata = {main_module: "worker.js", compatibility_date: "2026-01-01",
    bindings: [{type: "d1", name: "DB", database_id: db.uuid}]};
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], {type: "application/json"}));
  form.append("worker.js", new Blob([WORKER_CODE], {type: "application/javascript+module"}), "worker.js");
  await cloudflare.request({method: "PUT",
    path: `/accounts/${accountId}/workers/scripts/${WORKER_NAME}`, body: form});
  // workers.dev サブドメイン有効化
  await cloudflare.request({method: "POST",
    path: `/accounts/${accountId}/workers/scripts/${WORKER_NAME}/subdomain`,
    body: {enabled: true}});
  const sub = await cloudflare.request({method: "GET",
    path: `/accounts/${accountId}/workers/subdomain`});
  return {db_uuid: db.uuid, subdomain: sub.result?.subdomain,
          api_url: `https://${WORKER_NAME}.${sub.result?.subdomain}.workers.dev`};
}
""" % (json.dumps(DB_NAME), json.dumps(WORKER_NAME),
       json.dumps(SCHEMA), json.dumps(worker_code))
    result = execute(code)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
