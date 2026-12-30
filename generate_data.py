#!/usr/bin/env python3
"""FANZAガチャ公開サイト用 data.json 生成スクリプト。

Googleスプレッドシート「X紹介ツイート ストックリスト」を読み、
同人作品の表紙画像URL（category: comic/cg/voice/game）をHEADで特定して
data.json に焼き込む。日次同期でも再利用する。

使い方: python3 generate_data.py
"""
import json
import hashlib
import re
import subprocess
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
SHEET_ID = "1ufyIaxLzNJrUSDwM1l3vHHMe7CQpaZsa8A1CsZifg3E"
CATEGORIES = ["comic", "cg", "voice", "game"]
CID_RE = re.compile(r"cid=(d_\d+)")
# ガチャサイト専用アフィリエイトID（シート側はX用 sinne4083-022 のまま。
# 2026-12-30 DMM審査で登録外ID使用を理由に不承認となったため、サイト出力時に差し替える）
SITE_AF_ID = "sinne4083-027"


def fetch_sheet():
    out = subprocess.run(
        ["/opt/hatch/bin/hatch_gws_cli", "sheets", "spreadsheets", "values", "get",
         "--params", json.dumps({"spreadsheetId": SHEET_ID, "range": "A1:L2000"})],
        capture_output=True, text=True, check=True,
    )
    return json.loads(out.stdout)["values"]


def cover_url(cid, category):
    return f"https://doujin-assets.dmm.co.jp/digital/{category}/{cid}/{cid}pl.jpg"


def head_ok(url):
    req = urllib.request.Request(url, method="HEAD",
                                 headers={"User-Agent": "Mozilla/5.0"})
    # リダイレクトを追わない: 302 は「category違い」
    opener = urllib.request.build_opener(NoRedirect)
    try:
        with opener.open(req, timeout=15) as resp:
            return resp.status == 200
    except Exception:
        return False


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def resolve_cover(cid):
    for cat in CATEGORIES:
        if head_ok(cover_url(cid, cat)):
            return cover_url(cid, cat)
    return None


def main():
    rows = fetch_sheet()
    header, data = rows[0], rows[1:]
    works = []
    for r in data:
        r = r + [""] * (12 - len(r))
        added, title, genre, kind, circle, url, aff, hook = r[:8]
        if not title or not aff:
            continue
        m = CID_RE.search(url or "")
        works.append({
            "id": (m.group(1) if m else "b_" + hashlib.sha1(url.encode()).hexdigest()[:12]),
            "title": title,
            "genre": genre,
            "kind": kind,
            "circle": circle,
            "url": url,
            "aff": url,  # 承認までは直リンク（2026-12-30マスター指示）。承認後は af_id=SITE_AF_ID のリンクへ戻す
            "hook": hook.replace("\\n", "\n"),
            "cid": m.group(1) if m else None,
            "cover": None,
        })

    # 既存data.jsonの表紙解決結果を再利用（再リクエスト削減）
    cache = {}
    existing = HERE / "data.json"
    if existing.exists():
        try:
            for w in json.loads(existing.read_text())["works"]:
                if w.get("id") and w.get("cover"):
                    cache[w["id"]] = w["cover"]
        except Exception:
            pass

    todo = [w for w in works if w["cid"] and w["id"] not in cache]
    for w in works:
        if w["id"] in cache:
            w["cover"] = cache[w["id"]]
    print(f"works={len(works)} cached_covers={len(cache)} to_resolve={len(todo)}",
          file=sys.stderr)

    with ThreadPoolExecutor(max_workers=8) as ex:
        results = list(ex.map(lambda w: resolve_cover(w["cid"]), todo))
    for w, cover in zip(todo, results):
        w["cover"] = cover

    for w in works:
        w.pop("cid", None)
    with_cover = sum(1 for w in works if w["cover"])
    print(f"with_cover={with_cover} without={len(works) - with_cover}",
          file=sys.stderr)

    out = {"works": works}
    (HERE / "data.json").write_text(
        json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print("wrote data.json", file=sys.stderr)


if __name__ == "__main__":
    main()
