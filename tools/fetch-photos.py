#!/usr/bin/env python3
"""Download every remote photo in data/winners.json into photos/<year>/ and point
`src` at the local copy. The remote address is kept as `orig`.

Run from anywhere: python3 tools/fetch-photos.py
Photos already downloaded are skipped, so it's safe to run again after adding a year.
"""
import json
import os
import sys
import time
import subprocess
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data", "winners.json")
MAGIC = {b"\xff\xd8\xff": "jpeg", b"\x89PNG": "png", b"RIFF": "webp", b"GIF8": "gif"}


def is_image(data):
    return any(data.startswith(m) for m in MAGIC) and (not data.startswith(b"RIFF") or data[8:12] == b"WEBP")


def fetch(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return "kept"
    # curl rather than urllib: some Python installs on macOS ship without CA certificates
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    tmp = dest + ".part"
    last = None
    for attempt in range(4):
        r = subprocess.run(["curl", "-sSfL", "--max-time", "120", "-o", tmp, url], capture_output=True, text=True)
        if r.returncode == 0:
            with open(tmp, "rb") as f:
                head = f.read(16)
            if is_image(head):
                os.replace(tmp, dest)
                return "downloaded"
            last = "not an image"
        else:
            last = r.stderr.strip()
        time.sleep(2 * (attempt + 1))
    if os.path.exists(tmp):
        os.remove(tmp)
    raise RuntimeError(f"{url}: {last}")


def main():
    with open(DATA, encoding="utf-8") as f:
        data = json.load(f)

    jobs = []  # (photo, url, local path relative to ROOT)
    for y in data["years"]:
        for e in y["entries"]:
            for p in e["photos"]:
                url = p.get("orig") or p["src"]
                if not url.startswith("http"):
                    continue
                rel = f"photos/{y['year']}/{os.path.basename(urlparse(url).path)}"
                jobs.append((p, url, rel))

    def run(job):
        p, url, rel = job
        try:
            return fetch(url, os.path.join(ROOT, rel))
        except Exception as e:
            return f"failed: {e}"

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(run, jobs))
    counts = {k: results.count(k) for k in ("downloaded", "kept")}
    failed = [r[8:] for r in results if r.startswith("failed: ")]

    for p, url, rel in jobs:
        if os.path.exists(os.path.join(ROOT, rel)):
            p["src"], p["orig"] = rel, url

    with open(DATA, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)

    print(f"{counts['downloaded']} downloaded, {counts['kept']} already here, {len(failed)} failed")
    for msg in failed:
        print("  failed:", msg, file=sys.stderr)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
