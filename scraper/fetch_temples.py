"""
Download Taiwan temple data (all 22 counties) from kiang/religion (MOI open data mirror)
and Taiwan administrative boundaries (TopoJSON) from taiwan-atlas.
"""
import json
import os
import ssl
import time
import urllib.parse
import urllib.request
from collections import Counter

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
RAW_DIR = os.path.join(BASE_DIR, "raw")
POI_DIR = os.path.join(RAW_DIR, "poi")

COUNTIES_MOI = [
    "臺北市", "新北市", "基隆市", "桃園市", "新竹市", "新竹縣", "苗栗縣",
    "臺中市", "彰化縣", "南投縣", "雲林縣", "嘉義市", "嘉義縣", "臺南市",
    "高雄市", "屏東縣", "宜蘭縣", "花蓮縣", "臺東縣", "澎湖縣", "金門縣", "連江縣",
]

HEADERS = {
    "User-Agent": "TaiwanTempleMapBot/1.0 (Educational Taiwan temple directory; python-urllib)"
}

ctx = ssl.create_default_context()


def download_file(url: str, dest: str, force: bool = False) -> bytes:
    if not force and os.path.exists(dest) and os.path.getsize(dest) > 100:
        with open(dest, "rb") as f:
            return f.read()
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=30, context=ctx) as resp:
        data = resp.read()
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, "wb") as f:
        f.write(data)
    return data


def main(force: bool = False):
    os.makedirs(POI_DIR, exist_ok=True)

    # 1. Download Taiwan TopoJSON map
    atlas_dest = os.path.join(RAW_DIR, "towns-10t.json")
    atlas_bytes = download_file(
        "https://cdn.jsdelivr.net/npm/taiwan-atlas/towns-10t.json",
        atlas_dest,
        force=force,
    )
    print(f"[Map] towns-10t.json ready ({len(atlas_bytes):,} bytes)")

    # 2. Download all 22 county POI GeoJSON files
    total_features = 0
    type_counts = Counter()
    religion_counts = Counter()

    for idx, county in enumerate(COUNTIES_MOI, 1):
        encoded = urllib.parse.quote(f"{county}.json")
        url = f"https://kiang.github.io/religion/data/poi/{encoded}"
        dest = os.path.join(POI_DIR, f"{county}.json")
        try:
            raw = download_file(url, dest, force=force)
            geo = json.loads(raw.decode("utf-8"))
            feats = geo.get("features", [])
            total_features += len(feats)
            for feat in feats:
                props = feat.get("properties", {})
                type_counts[props.get("類型", "") or "(空)"] += 1
                religion_counts[props.get("教別", "") or "(空)"] += 1
            print(f"[{idx:02d}/22] {county}: {len(feats):,} records")
        except Exception as e:
            print(f"[ERROR] {county}: {e}")
        if force:
            time.sleep(0.1)

    print(f"\nTotal raw records across 22 counties: {total_features:,}")
    print("\nBreakdown by 類型:")
    for k, v in type_counts.most_common():
        print(f"  {k}: {v:,}")
    print("\nBreakdown by 教別 (top 20):")
    for k, v in religion_counts.most_common(20):
        print(f"  {k}: {v:,}")


if __name__ == "__main__":
    import sys
    main(force="--force" in sys.argv)
