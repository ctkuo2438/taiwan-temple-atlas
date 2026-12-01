"""
Merge MOI county temple GeoJSONs + Taiwan TopoJSON + Wikipedia history cache
into optimized partitioned JSON files for the React web application (public/data/).
"""
import datetime
import json
import math
import os
import re
import shutil
from collections import Counter, defaultdict

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(BASE_DIR)
RAW_DIR = os.path.join(BASE_DIR, "raw")
POI_DIR = os.path.join(RAW_DIR, "poi")
WIKI_CACHE_PATH = os.path.join(RAW_DIR, "wiki_temples.json")
CUSTOM_HISTORY_PATH = os.path.join(RAW_DIR, "custom_history.json")
CUSTOM_TEMPLES_PATH = os.path.join(BASE_DIR, "custom_temples.json")
OUT_DIR = os.path.join(PROJECT_DIR, "public", "data")

# Geographic ordering (North -> Central -> South -> East -> Offshore)
COUNTY_ORDER = [
    ("基隆市", "北部"), ("台北市", "北部"), ("新北市", "北部"), ("桃園市", "北部"),
    ("新竹市", "北部"), ("新竹縣", "北部"), ("宜蘭縣", "北部"),
    ("苗栗縣", "中部"), ("台中市", "中部"), ("彰化縣", "中部"), ("南投縣", "中部"), ("雲林縣", "中部"),
    ("嘉義市", "南部"), ("嘉義縣", "南部"), ("台南市", "南部"), ("高雄市", "南部"), ("屏東縣", "南部"),
    ("花蓮縣", "東部"), ("台東縣", "東部"),
    ("澎湖縣", "離島"), ("金門縣", "離島"), ("連江縣", "離島"),
]
COUNTY_ORDER_MAP = {name: (idx, region) for idx, (name, region) in enumerate(COUNTY_ORDER)}

# Non-traditional religions to exclude when filtering strictly to traditional temples
EXCLUDED_RELIGIONS = {
    "一貫道", "天主教", "基督教", "伊斯蘭教", "天理教", "巴哈伊教",
    "彌勒大道", "天德聖教", "天帝教", "亥子道", "真光教團",
    "其他(宇宙彌勒皇教)", "其他(通天聖教)", "其他(唯心聖教)",
}

# Common historical/old district name mappings (pre-2010 county/city mergers & variants)
TOWN_ALIASES = {
    "員林鎮": "員林市",
    "頭份鎮": "頭份市",
    "竹南鎮": "竹南鎮",
    "桃園市": "桃園區",
    "中壢市": "中壢區",
    "平鎮市": "平鎮區",
    "八德市": "八德區",
    "楊梅市": "楊梅區",
    "蘆竹市": "蘆竹區",
    "蘆竹鄉": "蘆竹區",
    "大溪鎮": "大溪區",
    "龍潭鄉": "龍潭區",
    "龜山鄉": "龜山區",
    "大園鄉": "大園區",
    "觀音鄉": "觀音區",
    "新屋鄉": "新屋區",
    "復興鄉": "復興區",
    "板橋市": "板橋區",
    "三重市": "三重區",
    "中和市": "中和區",
    "永和市": "永和區",
    "新莊市": "新莊區",
    "新店市": "新店區",
    "土城市": "土城區",
    "蘆洲市": "蘆洲區",
    "樹林市": "樹林區",
    "汐止市": "汐止區",
    "三峽鎮": "三峽區",
    "淡水鎮": "淡水區",
    "鶯歌鎮": "鶯歌區",
    "瑞芳鎮": "瑞芳區",
    "五股鄉": "五股區",
    "泰山鄉": "泰山區",
    "林口鄉": "林口區",
    "深坑鄉": "深坑區",
    "石碇鄉": "石碇區",
    "坪林鄉": "坪林區",
    "三芝鄉": "三芝區",
    "石門鄉": "石門區",
    "八里鄉": "八里區",
    "平溪鄉": "平溪區",
    "雙溪鄉": "雙溪區",
    "貢寮鄉": "貢寮區",
    "金山鄉": "金山區",
    "萬里鄉": "萬里區",
    "烏來鄉": "烏來區",
    "豐原市": "豐原區",
    "大里市": "大里區",
    "太平市": "太平區",
    "東勢鎮": "東勢區",
    "沙鹿鎮": "沙鹿區",
    "梧棲鎮": "梧棲區",
    "清水鎮": "清水區",
    "大甲鎮": "大甲區",
    "霧峰鄉": "霧峰區",
    "烏日鄉": "烏日區",
    "后里鄉": "后里區",
    "石岡鄉": "石岡區",
    "新社鄉": "新社區",
    "潭子鄉": "潭子區",
    "大雅鄉": "大雅區",
    "神岡鄉": "神岡區",
    "大肚鄉": "大肚區",
    "龍井鄉": "龍井區",
    "外埔鄉": "外埔區",
    "大安鄉": "大安區",
    "和平鄉": "和平區",
    "新營市": "新營區",
    "永康市": "永康區",
    "鹽水鎮": "鹽水區",
    "白河鎮": "白河區",
    "麻豆鎮": "麻豆區",
    "佳里鎮": "佳里區",
    "新化鎮": "新化區",
    "善化鎮": "善化區",
    "學甲鎮": "學甲區",
    "鳳山市": "鳳山區",
    "岡山鎮": "岡山區",
    "旗山鎮": "旗山區",
    "美濃鎮": "美濃區",
    "通宵鎮": "通霄鎮",
    "霧台鄉": "霧臺鄉",
    "三地鄉": "三地門鄉",
    "瑪家鄉": "瑪家鄉",
    "阿里山": "阿里山鄉",
}


def norm_tw(s: str) -> str:
    if not s:
        return ""
    return s.strip().replace("臺", "台")


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def decode_arcs(topo: dict) -> list[list[tuple[float, float]]]:
    """Decode quantized, delta-encoded TopoJSON arcs into (lon, lat) point lists."""
    transform = topo.get("transform", {})
    scale = transform.get("scale", [1.0, 1.0])
    translate = transform.get("translate", [0.0, 0.0])

    decoded_arcs = []
    for arc in topo["arcs"]:
        pts = []
        x = y = 0
        for dx, dy in arc:
            x += dx
            y += dy
            pts.append((x * scale[0] + translate[0], y * scale[1] + translate[1]))
        decoded_arcs.append(pts)
    return decoded_arcs


# Tidal sandbars that the source boundaries map as land: 外傘頂洲 and the shoals between it and
# the 口湖鄉 coast. They are real, but on an overview map the chain reads as a peninsula that
# does not exist, so they are dropped from the display geometry only. This runs after town
# centroids are computed, so temple-to-town resolution is unaffected.
DISPLAY_EXCLUDED_SANDBARS = [
    {"county": "雲林縣", "town": "口湖鄉", "bbox": (119.99, 23.43, 120.14, 23.585)},
]


def drop_display_sandbars(topo: dict) -> int:
    """Remove polygon parts lying wholly inside DISPLAY_EXCLUDED_SANDBARS from every object."""
    decoded_arcs = decode_arcs(topo)

    def arc_key(poly) -> frozenset:
        return frozenset(i if i >= 0 else ~i for ring in poly for i in ring)

    def inside(poly, bbox) -> bool:
        x0, y0, x1, y1 = bbox
        return all(
            x0 <= lon <= x1 and y0 <= lat <= y1
            for i in poly[0]  # outer ring
            for lon, lat in decoded_arcs[i if i >= 0 else ~i]
        )

    def polygons(geom):
        if geom.get("type") == "Polygon":
            return [geom["arcs"]]
        if geom.get("type") == "MultiPolygon":
            return geom["arcs"]
        return []

    removed = set()
    for geom in topo["objects"]["towns"]["geometries"]:
        p = geom["properties"]
        for rule in DISPLAY_EXCLUDED_SANDBARS:
            if p["COUNTYNAME"] == rule["county"] and p["TOWNNAME"] == rule["town"]:
                removed.update(arc_key(poly) for poly in polygons(geom) if inside(poly, rule["bbox"]))

    if not removed:
        return 0

    # Islands use their own arcs, so the same parts appear verbatim in the county and nation objects
    for obj in topo["objects"].values():
        for geom in obj["geometries"]:
            if geom.get("type") == "MultiPolygon":
                geom["arcs"] = [poly for poly in geom["arcs"] if arc_key(poly) not in removed]
    return len(removed)


def decode_topojson_centroids(topo: dict) -> tuple[dict, dict]:
    """
    Decode TopoJSON arcs to compute approximate (lon, lat) centroid for each town.
    Returns:
      counties_meta: { countyName: { id, name, eng, towns: { townName: { id, name, eng, lon, lat } } } }
    """
    decoded_arcs = decode_arcs(topo)

    def collect_arc_indices(geom):
        idxs = []
        gtype = geom.get("type")
        arcs = geom.get("arcs", [])
        if gtype == "Polygon":
            for ring in arcs:
                idxs.extend(ring)
        elif gtype == "MultiPolygon":
            for poly in arcs:
                for ring in poly:
                    idxs.extend(ring)
        return idxs

    counties_meta = {}
    for g in topo["objects"]["counties"]["geometries"]:
        p = g["properties"]
        cname = norm_tw(p["COUNTYNAME"])
        p["COUNTYNAME"] = cname  # normalize in-place for frontend consistency
        counties_meta[cname] = {
            "id": p["COUNTYID"],
            "name": cname,
            "eng": p.get("COUNTYENG", ""),
            "towns": {},
        }

    for g in topo["objects"]["towns"]["geometries"]:
        p = g["properties"]
        cname = norm_tw(p["COUNTYNAME"])
        tname = norm_tw(p["TOWNNAME"])
        p["COUNTYNAME"] = cname
        p["TOWNNAME"] = tname

        xs, ys = [], []
        for idx in collect_arc_indices(g):
            arc = decoded_arcs[idx if idx >= 0 else ~idx]
            # sample vertices for fast centroid
            step = max(1, len(arc) // 20)
            for lon, lat in arc[::step]:
                xs.append(lon)
                ys.append(lat)
        clon = sum(xs) / len(xs) if xs else 120.9
        clat = sum(ys) / len(ys) if ys else 23.7

        if cname in counties_meta:
            counties_meta[cname]["towns"][tname] = {
                "id": p["TOWNID"],
                "name": tname,
                "eng": p.get("TOWNENG", ""),
                "lon": clon,
                "lat": clat,
            }

    return counties_meta, topo


def resolve_town(county_name: str, address: str, lat: float | None, lng: float | None, towns_dict: dict) -> str:
    """Resolve exact canonical TOWNNAME for a temple inside county_name."""
    addr = norm_tw(address)
    # Strip county prefix if present
    after_county = addr
    if after_county.startswith(county_name):
        after_county = after_county[len(county_name):]
    # Also handle old county name prefixes like 台南縣/台中縣/高雄縣/台北縣/桃園縣
    old_county = county_name[:-1] + "縣"
    if after_county.startswith(old_county):
        after_county = after_county[len(old_county):]

    # 1. Exact prefix match against canonical town names (longest first)
    sorted_towns = sorted(towns_dict.keys(), key=len, reverse=True)
    for t in sorted_towns:
        if after_county.startswith(t):
            return t

    # 2. Check aliases at start of after_county
    for old_t, new_t in TOWN_ALIASES.items():
        if after_county.startswith(norm_tw(old_t)) and norm_tw(new_t) in towns_dict:
            return norm_tw(new_t)

    # 3. Substring match anywhere in address (e.g. postal code prefix "701台南市東區...")
    for t in sorted_towns:
        if t in addr:
            return t

    # 4. Try replacing old suffix 鄉/鎮/市 -> 區 for municipalities
    m = re.match(r"^([\u4e00-\u9fff]{1,3})[鄉鎮市區]", after_county)
    if m:
        stem = m.group(1)
        for suffix in ("區", "市", "鎮", "鄉"):
            cand = stem + suffix
            if cand in towns_dict:
                return cand

    # 5. Fallback: nearest town centroid using WGS84 coordinates
    if lat is not None and lng is not None and towns_dict:
        best_town = None
        best_dist = float("inf")
        for tname, tinfo in towns_dict.items():
            d = haversine_m(lat, lng, tinfo["lat"], tinfo["lon"])
            if d < best_dist:
                best_dist = d
                best_town = tname
        if best_town:
            return best_town

    # Last resort: first town in county
    return sorted_towns[0] if sorted_towns else "其他"


def clean_temple_name(name: str) -> str:
    n = norm_tw(name)
    # Remove parenthetical notes
    n = re.sub(r"[（(][^）)]*[）)]", "", n)
    # Remove whitespace
    n = re.sub(r"\s+", "", n)
    return n


def strip_location_prefix(name: str, county: str, town: str) -> str:
    n = clean_temple_name(name)
    prefixes = [
        county, county[:-1],
        town, town[:-1] if len(town) >= 2 else "",
        "台灣", "中華", "財團法人", "社團法人",
    ]
    changed = True
    while changed:
        changed = False
        for p in prefixes:
            if p and len(p) >= 2 and n.startswith(p) and len(n) - len(p) >= 3:
                n = n[len(p):]
                changed = True
    return n


def clean_wiki_extract(extract: str) -> str:
    """Clean and format Wikipedia intro text nicely for temple cards."""
    if not extract:
        return ""
    # Take first 1-2 paragraphs, collapse whitespace
    paras = [p.strip() for p in extract.splitlines() if p.strip()]
    text = " ".join(paras[:2])
    # Remove pronunciation guides like （臺羅：...）、（臺灣話：...） that clutter short cards
    text = re.sub(r"（(?:臺羅|台羅|臺灣話|台灣話|客語|英語|閩南語|白話字)[^）]{0,120}）", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) > 360:
        # Trim nicely at Chinese period
        cut = text[:360]
        last_period = max(cut.rfind("。"), cut.rfind("！"))
        if last_period > 140:
            text = cut[: last_period + 1]
        else:
            text = cut.rstrip("，、； ") + "…"
    return text


def build_wiki_matcher(wiki_cache: dict):
    """Build lookup indexes for matching MOI temples to Wikipedia entries."""
    by_exact = defaultdict(list)
    by_suffix = defaultdict(list)
    with_coords = []

    for key, item in wiki_cache.items():
        if not item or item.get("missing") or not item.get("extract"):
            continue
        title = norm_tw(item.get("title") or key)
        extract = clean_wiki_extract(item["extract"])
        if len(extract) < 25:
            continue
        entry = {
            "title": title,
            "clean": clean_temple_name(title),
            "extract": extract,
            "lat": item.get("lat"),
            "lon": item.get("lon"),
            "url": item.get("url", ""),
        }
        by_exact[entry["clean"]].append(entry)
        # Also index last 3-4 chars if it ends in temple suffix
        if len(entry["clean"]) >= 4 and entry["clean"][-1] in "宮廟寺祠壇堂庵觀府殿院巖岩":
            by_suffix[entry["clean"][-3:]].append(entry)
            if len(entry["clean"]) >= 5:
                by_suffix[entry["clean"][-4:]].append(entry)
        if entry["lat"] is not None and entry["lon"] is not None:
            with_coords.append(entry)

    return by_exact, by_suffix, with_coords


def match_wiki_entry(
    name: str,
    county: str,
    town: str,
    lat: float | None,
    lng: float | None,
    by_exact: dict,
    by_suffix: dict,
    with_coords: list,
):
    clean = clean_temple_name(name)
    core = strip_location_prefix(name, county, town)
    county_short = county[:-1]
    town_short = town[:-1] if len(town) >= 2 else town

    def location_ok(entry) -> bool:
        # Check coordinates first if both available
        if lat is not None and lng is not None and entry["lat"] is not None and entry["lon"] is not None:
            dist = haversine_m(lat, lng, entry["lat"], entry["lon"])
            if dist <= 1200:
                return True
            if dist > 8000:
                return False
        # Otherwise check if county or town appears in title or extract
        haystack = norm_tw(entry["title"] + " " + entry["extract"])
        if county in haystack or county_short in haystack:
            if not town_short or len(town_short) < 2 or town in haystack or town_short in haystack:
                return True
            # Same county and exact full name match is good enough if name isn't generic
            if entry["clean"] == clean and clean not in ("福德宮", "福德祠", "土地公廟", "天后宮", "關帝廟", "慈惠堂", "萬善堂"):
                return True
        return False

    # 1. Exact clean name match (or county+core / town+core)
    candidates = []
    for key in (clean, f"{town_short}{core}", f"{town}{core}", f"{county_short}{core}", f"{county}{core}", core):
        if key and key in by_exact:
            candidates.extend(by_exact[key])

    for entry in candidates:
        if location_ok(entry):
            return entry

    # 2. Suffix candidates with location check
    if len(core) >= 3:
        for suf in (core[-4:], core[-3:]):
            for entry in by_suffix.get(suf, []):
                if (core in entry["clean"] or entry["clean"] in clean) and location_ok(entry):
                    return entry

    # 3. High-precision coordinate proximity (< 250m) + name similarity
    if lat is not None and lng is not None:
        best = None
        best_dist = 250.0
        clean_chars = set(clean) - set("台台灣市縣區鄉鎮財團法人")
        for entry in with_coords:
            # Fast bounding box check (~0.003 deg ~ 330m)
            if abs(entry["lat"] - lat) > 0.003 or abs(entry["lon"] - lng) > 0.003:
                continue
            d = haversine_m(lat, lng, entry["lat"], entry["lon"])
            if d < best_dist:
                entry_chars = set(entry["clean"]) - set("台台灣市縣區鄉鎮")
                overlap = len(clean_chars & entry_chars)
                if overlap >= 2:
                    best_dist = d
                    best = entry
        if best:
            return best

    return None


def main():
    atlas_path = os.path.join(RAW_DIR, "towns-10t.json")
    with open(atlas_path, "r", encoding="utf-8") as f:
        topo = json.load(f)

    counties_meta, normalized_topo = decode_topojson_centroids(topo)
    dropped = drop_display_sandbars(normalized_topo)
    print(f"[Build] Dropped {dropped} tidal sandbar polygon(s) from display geometry")

    # Load Wikipedia cache if available
    wiki_cache = {}
    if os.path.exists(WIKI_CACHE_PATH):
        with open(WIKI_CACHE_PATH, "r", encoding="utf-8") as f:
            wiki_cache = json.load(f)
    by_exact, by_suffix, with_coords = build_wiki_matcher(wiki_cache)
    print(f"[Build] Loaded {len(wiki_cache):,} Wikipedia cache entries ({len(with_coords):,} with coordinates)")

    # Load optional custom/CRGIS history cache
    custom_history = {}
    if os.path.exists(CUSTOM_HISTORY_PATH):
        with open(CUSTOM_HISTORY_PATH, "r", encoding="utf-8") as f:
            custom_history = json.load(f)

    # Load custom temples (e.g. family/community temples not listed in MOI open data)
    custom_temples_by_county = defaultdict(list)
    if os.path.exists(CUSTOM_TEMPLES_PATH):
        with open(CUSTOM_TEMPLES_PATH, "r", encoding="utf-8") as f:
            for item in json.load(f):
                cname = norm_tw(item.get("county", ""))
                if cname:
                    custom_temples_by_county[cname].append(item)
        print(f"[Build] Loaded {sum(len(v) for v in custom_temples_by_county.values())} custom temple(s)")

    os.makedirs(os.path.join(OUT_DIR, "counties"), exist_ok=True)

    # Write normalized TopoJSON
    topo_out = os.path.join(OUT_DIR, "taiwan-towns.topo.json")
    with open(topo_out, "w", encoding="utf-8") as f:
        json.dump(normalized_topo, f, ensure_ascii=False, separators=(",", ":"))
    print(f"[Build] Wrote normalized map TopoJSON -> {topo_out}")

    deity_counter = Counter()
    total_temples = 0
    total_with_history = 0
    skipped_non_temple = 0
    counties_summary = []
    search_rows = []

    poi_files = sorted(f for f in os.listdir(POI_DIR) if f.endswith(".json"))
    for fname in poi_files:
        fpath = os.path.join(POI_DIR, fname)
        with open(fpath, "r", encoding="utf-8") as f:
            geo = json.load(f)

        raw_county = fname.replace(".json", "")
        county_name = norm_tw(raw_county)
        cmeta = counties_meta.get(county_name)
        if not cmeta:
            print(f"[WARN] County {county_name} not found in TopoJSON, skipping")
            continue

        towns_grouped = defaultdict(list)
        county_history_count = 0

        for feat in geo.get("features", []):
            props = feat.get("properties", {})
            rtype = (props.get("類型") or "").strip()
            religion = (props.get("教別") or "").strip()

            # Strictly filter to traditional temples (A3)
            if rtype != "寺廟":
                skipped_non_temple += 1
                continue
            if religion in EXCLUDED_RELIGIONS:
                skipped_non_temple += 1
                continue

            name = (props.get("名稱") or "").strip()
            if not name:
                continue

            deity = (props.get("主祀神祇") or "").strip() or "未註明"
            address = norm_tw((props.get("地址") or "").strip())
            phone = (props.get("電話") or "").strip()
            registration = (props.get("登記別") or "").strip()
            tid = (props.get("編號") or props.get("uuid") or f"{cmeta['id']}-{total_temples}").strip()

            lat = lng = None
            try:
                x = props.get("WGS84X")
                y = props.get("WGS84Y")
                if x and y:
                    lng = round(float(x), 6)
                    lat = round(float(y), 6)
                    if not (118.0 <= lng <= 123.0 and 21.5 <= lat <= 26.5):
                        lat = lng = None
            except (ValueError, TypeError):
                lat = lng = None

            town_name = resolve_town(county_name, address, lat, lng, cmeta["towns"])

            # Match history: custom cache -> Wikipedia -> MOI fallback
            history = ""
            history_source = "moi"
            wiki_url = ""

            if tid in custom_history and custom_history[tid].get("history"):
                history = custom_history[tid]["history"]
                history_source = custom_history[tid].get("source", "crgis")
            else:
                wiki_hit = match_wiki_entry(
                    name, county_name, town_name, lat, lng, by_exact, by_suffix, with_coords
                )
                if wiki_hit:
                    history = wiki_hit["extract"]
                    history_source = "wikipedia"
                    wiki_url = wiki_hit["url"]

            # No verified history -> leave it empty; the frontend shows a compact card
            # instead of a synthesized description that only repeats the card fields.
            if history:
                county_history_count += 1
                total_with_history += 1

            deity_clean = deity.split("、")[0].split("，")[0].strip()
            if deity_clean and deity_clean != "未註明":
                deity_counter[deity_clean] += 1

            record = {
                "id": tid,
                "name": name,
                "deity": deity,
                "religion": religion or "民間信仰",
                "county": county_name,
                "town": town_name,
                "address": address or f"{county_name}{town_name}",
                "lat": lat,
                "lng": lng,
                "phone": phone,
                # MOI registration status (正式登記 / 補辦登記); only MOI-registry records carry it
                "registration": registration,
                "history": history,
                "historySource": history_source,
                "wikiUrl": wiki_url,
            }
            towns_grouped[town_name].append(record)
            total_temples += 1

        # Merge custom temples belonging to this county
        for citem in custom_temples_by_county.get(county_name, []):
            ctown = norm_tw(citem.get("town", ""))
            if ctown not in cmeta["towns"]:
                ctown = resolve_town(
                    county_name,
                    citem.get("address", ""),
                    citem.get("lat"),
                    citem.get("lng"),
                    cmeta["towns"],
                )
            record = {
                "id": citem.get("id") or f"custom-{total_temples}",
                "name": citem["name"],
                "deity": citem.get("deity", "未註明"),
                "religion": citem.get("religion", "民間信仰"),
                "county": county_name,
                "town": ctown,
                "address": norm_tw(citem.get("address", f"{county_name}{ctown}")),
                "lat": citem.get("lat"),
                "lng": citem.get("lng"),
                "phone": citem.get("phone", ""),
                "history": citem.get("history", ""),
                "historySource": citem.get("historySource", "official"),
                "wikiUrl": citem.get("wikiUrl", ""),
                "googleMapsUrl": citem.get("googleMapsUrl", ""),
            }
            towns_grouped[ctown].append(record)
            total_temples += 1
            if record["historySource"] != "moi":
                county_history_count += 1
                total_with_history += 1
            deity_clean = record["deity"].split("（")[0].split("、")[0].strip()
            if deity_clean and deity_clean != "未註明":
                deity_counter[deity_clean] += 1

        # Sort temples within each town: official first, then wikipedia/crgis, then moi
        source_rank = {"official": 0, "crgis": 1, "wikipedia": 1, "moi": 2}
        for tname in towns_grouped:
            towns_grouped[tname].sort(
                key=lambda x: (source_rank.get(x["historySource"], 2), x["name"])
            )
            for x in towns_grouped[tname]:
                search_rows.append([
                    x["id"],
                    x["name"],
                    cmeta["id"],
                    tname,
                    x["deity"],
                    0 if x["historySource"] == "moi" else 1,
                ])

        # Write county JSON file
        county_payload = {
            "countyId": cmeta["id"],
            "countyName": county_name,
            "countyEng": cmeta["eng"],
            "totalTemples": sum(len(v) for v in towns_grouped.values()),
            "historyCount": county_history_count,
            "towns": dict(towns_grouped),
        }
        county_out = os.path.join(OUT_DIR, "counties", f"{cmeta['id']}.json")
        with open(county_out, "w", encoding="utf-8") as f:
            json.dump(county_payload, f, ensure_ascii=False, separators=(",", ":"))

        # Build town summary list matching TopoJSON towns
        town_summaries = []
        for tname, tinfo in sorted(cmeta["towns"].items(), key=lambda kv: kv[1]["id"]):
            tlist = towns_grouped.get(tname, [])
            town_summaries.append({
                "id": tinfo["id"],
                "name": tname,
                "eng": tinfo["eng"],
                "count": len(tlist),
                "historyCount": sum(1 for x in tlist if x["historySource"] != "moi"),
            })

        order_idx, region = COUNTY_ORDER_MAP.get(county_name, (99, "其他"))
        counties_summary.append({
            "order": order_idx,
            "id": cmeta["id"],
            "name": county_name,
            "eng": cmeta["eng"],
            "region": region,
            "count": county_payload["totalTemples"],
            "historyCount": county_history_count,
            "townCount": len(town_summaries),
            "towns": town_summaries,
        })

    counties_summary.sort(key=lambda c: c["order"])
    for c in counties_summary:
        del c["order"]

    summary = {
        "totalTemples": total_temples,
        "totalWithHistory": total_with_history,
        "totalCounties": len(counties_summary),
        "totalTowns": sum(c["townCount"] for c in counties_summary),
        "updatedAt": datetime.datetime.now().strftime("%Y-%m-%d"),
        "topDeities": [{"name": k, "count": v} for k, v in deity_counter.most_common(15)],
        "counties": counties_summary,
    }
    summary_out = os.path.join(OUT_DIR, "summary.json")
    with open(summary_out, "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, separators=(",", ":"))

    # Compact row-oriented index for the site-wide search (lazy-loaded on first use)
    search_out = os.path.join(OUT_DIR, "search-index.json")
    with open(search_out, "w", encoding="utf-8") as f:
        json.dump(
            {
                "fields": ["id", "name", "countyId", "town", "deity", "hasHistory"],
                "rows": search_rows,
            },
            f,
            ensure_ascii=False,
            separators=(",", ":"),
        )
    print(f"[Build] Wrote search index ({len(search_rows):,} temples) -> {search_out}")

    print(f"\n[Build] Complete!")
    print(f"  Traditional temples kept: {total_temples:,} (excluded {skipped_non_temple:,} non-traditional/churches)")
    print(f"  Matched with detailed Wikipedia/CRGIS history: {total_with_history:,}")
    print(f"  Output written to: {OUT_DIR}")


if __name__ == "__main__":
    main()
