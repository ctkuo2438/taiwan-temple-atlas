"""
Fast, resumable Taiwan temple history crawler using:
1. Wikidata SPARQL (single query) to discover all Taiwan temples with zh.wikipedia articles + coordinates + founding year.
2. Chinese Wikipedia MediaWiki API (zh-tw, batches of 20 with polite pacing) to fetch clean historical intro summaries.

Caches results to scraper/raw/wiki_temples.json so it can be stopped and resumed anytime.
"""
import argparse
import json
import os
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
RAW_DIR = os.path.join(BASE_DIR, "raw")
CACHE_PATH = os.path.join(RAW_DIR, "wiki_temples.json")
TITLES_PATH = os.path.join(RAW_DIR, "wiki_temple_titles.json")

WIKI_API = "https://zh.wikipedia.org/w/api.php"
SPARQL_API = "https://query.wikidata.org/sparql"

HEADERS = {
    "User-Agent": "TaiwanTempleDirectory/1.0 (https://github.com/taiwan-temple-map; educational open-data project)",
    "Accept": "application/sparql-results+json, application/json",
}
ctx = ssl.create_default_context()

SPARQL_QUERY = """
SELECT DISTINCT ?item ?article ?coord ?inception WHERE {
  ?item wdt:P17 wd:Q865 .
  ?article schema:about ?item ;
           schema:isPartOf <https://zh.wikipedia.org/> .
  {
    ?item wdt:P31/wdt:P279* wd:Q44539 .
  } UNION {
    ?item wdt:P31/wdt:P279* wd:Q1370598 .
  } UNION {
    ?item wdt:P31/wdt:P279* wd:Q860861 .
  } UNION {
    ?item wdt:P31/wdt:P279* wd:Q160742 .
  } UNION {
    ?item wdt:P31/wdt:P279* wd:Q1088552 .
  } UNION {
    ?item wdt:P31 wd:Q15978299 .
  }
  OPTIONAL { ?item wdt:P625 ?coord . }
  OPTIONAL { ?item wdt:P571 ?inception . }
}
LIMIT 6000
"""

TEMPLE_SUFFIX_RE = re.compile(r"(宮|廟|寺|祠|壇|堂|庵|觀|府|殿|院|巖|岩|精舍|講堂|禪林|道院|聖殿)(（[^）]+）|\([^)]+\))?$")


def http_get_json(url: str, timeout: int = 35) -> dict:
    req = urllib.request.Request(url, headers=HEADERS)
    for attempt in range(6):
        try:
            with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if attempt == 5:
                raise
            retry_after = e.headers.get("Retry-After")
            wait = float(retry_after) if retry_after and retry_after.isdigit() else (2.5 * (attempt + 1))
            wait = min(wait, 20.0)
            print(f"  [retry {attempt+1}] HTTP {e.code} -> waiting {wait:.1f}s", flush=True)
            time.sleep(wait)
        except Exception as e:
            if attempt == 5:
                raise
            wait = 2.5 * (attempt + 1)
            print(f"  [retry {attempt+1}] {e} -> waiting {wait:.1f}s", flush=True)
            time.sleep(wait)
    return {}


def parse_wkt_point(wkt: str):
    # "Point(120.204 22.992)" -> (lat, lon)
    m = re.match(r"Point\(([-\d.]+)\s+([-\d.]+)\)", wkt or "")
    if not m:
        return None, None
    return float(m.group(2)), float(m.group(1))


def discover_via_wikidata(force_refresh: bool = False) -> dict:
    """Returns dict of { wiki_title: { lat, lon, inception, url } }"""
    if not force_refresh and os.path.exists(TITLES_PATH):
        with open(TITLES_PATH, "r", encoding="utf-8") as f:
            cached = json.load(f)
        if isinstance(cached, dict) and len(cached) > 200:
            print(f"[Wikidata] Loaded {len(cached):,} cached temple entries", flush=True)
            return cached

    print("[Wikidata] Querying Taiwan temples with zh.wikipedia articles...", flush=True)
    url = f"{SPARQL_API}?{urllib.parse.urlencode({'query': SPARQL_QUERY, 'format': 'json'})}"
    data = http_get_json(url, timeout=60)
    bindings = data.get("results", {}).get("bindings", [])
    print(f"[Wikidata] Raw bindings returned: {len(bindings):,}", flush=True)

    entries = {}
    for row in bindings:
        art_url = row.get("article", {}).get("value", "")
        if "/wiki/" not in art_url:
            continue
        title = urllib.parse.unquote(art_url.split("/wiki/", 1)[1]).replace("_", " ")
        # Filter out non-temple structures (churches, mosques, shrines, stations, lists)
        if any(bad in title for bad in ("教堂", "教會", "清真寺", "神社", "列表", "車站", "學校", "大學", "紀念館", "博物館", "美術館")):
            continue
        if not TEMPLE_SUFFIX_RE.search(title):
            continue
        lat, lon = parse_wkt_point(row.get("coord", {}).get("value", ""))
        inc = row.get("inception", {}).get("value", "")
        year = ""
        m = re.match(r"^[+]?(\d{4})", inc)
        if m:
            year = m.group(1)
        prev = entries.get(title)
        if not prev or (lat is not None and prev.get("lat") is None):
            entries[title] = {
                "lat": lat,
                "lon": lon,
                "inception": year,
                "url": art_url,
            }

    os.makedirs(RAW_DIR, exist_ok=True)
    with open(TITLES_PATH, "w", encoding="utf-8") as f:
        json.dump(entries, f, ensure_ascii=False, indent=2)
    print(f"[Wikidata] Discovered {len(entries):,} unique Taiwan temple Wikipedia articles", flush=True)
    return entries


def fetch_wikipedia_extracts(entries: dict, max_new: int = 0, delay: float = 1.2):
    cache = {}
    if os.path.exists(CACHE_PATH):
        with open(CACHE_PATH, "r", encoding="utf-8") as f:
            cache = json.load(f)
        print(f"[Wiki] Resuming from cache ({len(cache):,} articles already fetched)", flush=True)

    # Prioritize entries that have coordinates (highest match accuracy)
    all_titles = sorted(entries.keys(), key=lambda t: (0 if entries[t].get("lat") else 1, t))
    todo = [t for t in all_titles if t not in cache]
    if max_new > 0:
        todo = todo[:max_new]

    print(f"[Wiki] Fetching zh-tw intro extracts for {len(todo):,} temples (batches of 20, delay={delay}s)...", flush=True)

    batch_size = 20
    for i in range(0, len(todo), batch_size):
        batch = todo[i : i + batch_size]
        params = {
            "action": "query",
            "format": "json",
            "formatversion": "2",
            "titles": "|".join(batch),
            "prop": "extracts|coordinates|info",
            "exintro": "1",
            "explaintext": "1",
            "exlimit": str(len(batch)),
            "inprop": "url",
            "redirects": "1",
            "variant": "zh-tw",
        }
        url = f"{WIKI_API}?{urllib.parse.urlencode(params)}"
        try:
            data = http_get_json(url, timeout=25)
        except Exception as e:
            print(f"  [ERROR] batch {i}: {e}", flush=True)
            time.sleep(3.0)
            continue

        norm_map = {n["to"]: n["from"] for n in data.get("query", {}).get("normalized", [])}
        redir_map = {r["to"]: r["from"] for r in data.get("query", {}).get("redirects", [])}

        for page in data.get("query", {}).get("pages", []):
            title = page.get("title", "")
            orig = redir_map.get(title, title)
            orig = norm_map.get(orig, orig)
            meta = entries.get(orig, {})
            if page.get("missing"):
                cache[orig] = {"missing": True}
                continue
            extract = (page.get("extract") or "").strip()
            coords = page.get("coordinates") or []
            lat = coords[0].get("lat") if coords else meta.get("lat")
            lon = coords[0].get("lon") if coords else meta.get("lon")
            cache[orig] = {
                "title": title,
                "extract": extract,
                "lat": lat,
                "lon": lon,
                "inception": meta.get("inception", ""),
                "url": page.get("fullurl") or meta.get("url", ""),
            }

        for t in batch:
            if t not in cache:
                cache[t] = {"missing": True}

        if (i // batch_size + 1) % 5 == 0 or i + batch_size >= len(todo):
            with open(CACHE_PATH, "w", encoding="utf-8") as f:
                json.dump(cache, f, ensure_ascii=False)
            done_n = min(i + batch_size, len(todo))
            valid_n = sum(1 for v in cache.values() if v.get("extract"))
            print(f"  progress: {done_n:,}/{len(todo):,} (cached with history: {valid_n:,})", flush=True)

        time.sleep(delay)

    valid = sum(1 for v in cache.values() if v.get("extract"))
    print(f"[Wiki] Done! Total cached: {len(cache):,}, with history extract: {valid:,}", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--refresh-titles", action="store_true")
    parser.add_argument("--max", type=int, default=0, help="Max new articles to fetch this run (0=all)")
    parser.add_argument("--delay", type=float, default=1.2, help="Seconds between API batches")
    args = parser.parse_args()

    entries = discover_via_wikidata(force_refresh=args.refresh_titles)
    fetch_wikipedia_extracts(entries, max_new=args.max, delay=args.delay)


if __name__ == "__main__":
    main()
