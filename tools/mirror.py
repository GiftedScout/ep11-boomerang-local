"""Mirror the original Ep11 web game into ./app for offline use.

Usage: python tools/mirror.py [--force]
Outputs app/... and tools/mirror_manifest.json.
"""
import concurrent.futures
import hashlib
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "app"
ORIGIN = "https://arena.meowllm.top"
GEN = f"{ORIGIN}/gen/ep11.376fabff"
IMG = f"{ORIGIN}/img.3bb70577"

MAPS = "twinlakes yinyang icefloes ruins skybridge stonecircle hourglass canyon oldtown forest caldera piers keeps".split()
BOTS = ("astra fable opus carbon sol hydrogen grok glm deepseek kimi qwen mimo doubao "
        "astra-t fable-t opus-t carbon-t sol-t hydrogen-t grok-t glm-t deepseek-t kimi-t weak mid strong").split()
VOX = "astra sol fable opus gemini gemini_s grok kimi deepseek doubao qwen mimo glm".split()
AVATARS = "astra sol fable opus carbon hydrogen grok kimi deepseek doubao qwen mimo glm weak mid strong human".split()
REPLAYS = ["r2_g1591", "r4_g587", "r6_g1336", "r1_g366", "r3_g897", "r5_g1662",
           "ep11_4v4_oldtown", "ep11_4v4_canyon", "ep11_g428", "ep11_g23457", "ep11_g17237", "ep11_g10142"]
ASSETS = [
    "ep11_play-BdGasiQO.js", "kit-BrcRK33o.js", "arena-Zk4GajrK.js", "data-oOJDoELH.js",
    "chars-p1Mh8tZ6.js", "engine-DYftCeyV.js", "three.module-DczfG5Yq.js",
    "view-Cr3pDVxl.js", "arena-page-C2GLZUtq.js", "arena-page-CD7GCwiV.css",
    "bot-worker-BxZdAMrf.js",
]


def build_list():
    items = [
        ("/ep11/play.html", "index.html"),
        ("/favicon.svg", "favicon.svg"),
        ("/mw/meow.7238586d.css", "mw/meow.7238586d.css"),
        ("/mw/meow-shell.eaca2531.js", "mw/meow-shell.eaca2531.js"),
        ("/gen/ep11.376fabff/data.json", "gen/ep11.376fabff/data.json"),
        ("/gen/ep11.376fabff/wasm/engine.mjs", "gen/ep11.376fabff/wasm/engine.mjs"),
        ("/gen/ep11.376fabff/wasm/engine.wasm", "gen/ep11.376fabff/wasm/engine.wasm"),
        ("/img.3bb70577/art/ep11-card.webp", "img.3bb70577/art/ep11-card.webp"),
    ]
    for a in ASSETS:
        items.append((f"/assets/{a}", f"assets/{a}"))
    for b in BOTS:
        items.append((f"/gen/ep11.376fabff/wasm/{b}.mjs", f"gen/ep11.376fabff/wasm/{b}.mjs"))
        items.append((f"/gen/ep11.376fabff/wasm/{b}.wasm", f"gen/ep11.376fabff/wasm/{b}.wasm"))
    for m in MAPS:
        items.append((f"/gen/ep11.376fabff/maps/{m}.txt", f"gen/ep11.376fabff/maps/{m}.txt"))
        for ext in ("json", "bin", "webp"):
            items.append((f"/gen/ep11.376fabff/scenes/{m}.{ext}", f"gen/ep11.376fabff/scenes/{m}.{ext}"))
        items.append((f"/img.3bb70577/ep11/maps/{m}.webp", f"img.3bb70577/ep11/maps/{m}.webp"))
    items.append(("/gen/ep11.376fabff/scenes/caldera_glow.webp", "gen/ep11.376fabff/scenes/caldera_glow.webp"))
    for v in VOX:
        items.append((f"/gen/ep11.376fabff/vox/{v}.json", f"gen/ep11.376fabff/vox/{v}.json"))
    for r in REPLAYS:
        items.append((f"/gen/ep11.376fabff/replays/{r}.txt", f"gen/ep11.376fabff/replays/{r}.txt"))
    for a in AVATARS:
        items.append((f"/img.3bb70577/avatars/ep11/{a}.webp", f"img.3bb70577/avatars/ep11/{a}.webp"))
    return items


def fetch(item, force=False):
    url, rel = item
    if url.startswith("/"):
        url = ORIGIN + url
    dst = APP / rel
    if dst.exists() and dst.stat().st_size > 0 and not force:
        data = dst.read_bytes()
        return rel, "skip", len(data), hashlib.sha256(data).hexdigest()
    last = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (offline-mirror)"})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
            if not data:
                raise RuntimeError("empty body")
            dst.parent.mkdir(parents=True, exist_ok=True)
            tmp = dst.with_suffix(dst.suffix + ".part")
            tmp.write_bytes(data)
            tmp.replace(dst)
            return rel, "ok", len(data), hashlib.sha256(data).hexdigest()
        except Exception as e:  # retry transient network failures
            last = e
            time.sleep(1.5 * (attempt + 1))
    return rel, f"FAIL {last}", 0, ""


def main():
    force = "--force" in sys.argv
    items = build_list()
    manifest = {}
    total = 0
    t0 = time.time()
    with concurrent.futures.ThreadPoolExecutor(12) as ex:
        for rel, status, size, sha in ex.map(lambda it: fetch(it, force), items):
            manifest[rel] = {"size": size, "sha256": sha, "status": status}
            total += size
            if not status.startswith(("ok", "skip")):
                print("FAILED", rel, status)
    failed = [k for k, v in manifest.items() if not v["status"].startswith(("ok", "skip"))]
    out = ROOT / "tools" / "mirror_manifest.json"
    out.write_text(json.dumps({"origin": ORIGIN, "files": manifest}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"files={len(items)} failed={len(failed)} total={total/1048576:.2f}MB elapsed={time.time()-t0:.1f}s")
    if failed:
        print("missing:", failed)
        sys.exit(1)


if __name__ == "__main__":
    main()
