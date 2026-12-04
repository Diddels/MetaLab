"""Collect older item frequencies, never substitute them for current M-D usage.

Published Champions M-A/B/C monthly simulator data, plus selected historical
Scarlet/Violet VGC samples. Preserve the month, format and rating cutoff.
Only item frequencies are stored, not complete sets or EV spreads.
"""
import concurrent.futures
import gzip
import json
import math
import pathlib
import re
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
OUT = ROOT / "site" / "history-items.json"
BASE = "https://www.smogon.com/stats"
VERSION = 1
MONTHS = [f"2026-{m:02d}" for m in range(4, 12)]
LEGACY = {"2025-08": "gen9vgc2025regi", "2025-11": "gen9vgc2025regh"}
MIN_RAW = 20
MIN_SHARE = 1.0

def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "MetaLab historical item stats"})
    with urllib.request.urlopen(request, timeout=20) as response:
        data = response.read(20_000_001)
    if len(data) > 20_000_000:
        raise ValueError("archive response too large")
    if data.startswith(b"\x1f\x8b"):
        data = gzip.decompress(data)
    if len(data) > 30_000_000:
        raise ValueError("uncompressed response too large")
    return data

def discover(month):
    html = fetch(f"{BASE}/{month}/chaos/").decode("utf8")
    files = re.findall(r'href=["\x27]([^"\x27]+\.json(?:\.gz)?)["\x27]', html)
    wanted = {}
    for filename in files:
        m = re.fullmatch(r'(gen9champions(?:vgc2026|bss)regm[abc](?:bo3)?|gen9vgc2025reg[hi](?:bo3)?)-(0|1500|1630|1760)\.json(?:\.gz)?', filename)
        if not m:
            continue
        fmt, cutoff = m.group(1), int(m.group(2))
        legacy = month in LEGACY
        if legacy and not fmt.startswith(LEGACY[month]):
            continue
        if not legacy and not fmt.startswith("gen9champions"):
            continue
        # A single rating band per month/format; no duplicate overlapping bands.
        preference = {1630: 4, 1760: 3, 1500: 2, 0: 1}[cutoff]
        if fmt not in wanted or preference > wanted[fmt][0]:
            wanted[fmt] = (preference, filename, cutoff)
    return [(month, fmt, filename, cutoff, month in LEGACY)
            for fmt, (_, filename, cutoff) in sorted(wanted.items())]

def extract(data):
    rows = {}
    for name, row in data.get("data", {}).items():
        if not isinstance(row, dict):
            continue
        try:
            if float(row.get("Raw count", 0)) < MIN_RAW:
                continue
        except (ValueError, TypeError):
            continue
        counts = row.get("Items", {})
        if not isinstance(counts, dict):
            continue
        pairs = [(str(k), float(v)) for k, v in counts.items()
                 if isinstance(v, (int, float)) and math.isfinite(v) and v > 0]
        total = sum(v for _, v in pairs)
        if not total:
            continue
        items = [[k, round(100 * v / total, 2)] for k, v in sorted(pairs, key=lambda x: -x[1])
                 if k and k.lower() not in ("nothing", "none", "no item", "noitem", "other")
                 and 100 * v / total >= MIN_SHARE]
        if items:
            rows[name] = items
    return rows

def collect(job):
    month, fmt, filename, cutoff, legacy = job
    url = f"{BASE}/{month}/chaos/{filename}"
    data = json.loads(fetch(url))
    rows = extract(data)
    if not rows:
        raise ValueError("no usable item frequencies")
    return {"month": month, "format": "Singles" if "bss" in fmt else "Doubles",
            "source": fmt, "cutoff": cutoff, "legacy": legacy, "url": url, "rows": rows}

def main():
    old = {}
    try:
        old = json.loads(OUT.read_text())
    except (OSError, ValueError):
        pass
    cached = {(x["month"], x["source"]): x for x in old.get("datasets", [])} if old.get("version") == VERSION else {}
    errors = []
    jobs = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        future_map = {pool.submit(discover, month): month for month in MONTHS + list(LEGACY)}
        for future in concurrent.futures.as_completed(future_map):
            month = future_map[future]
            try:
                found = future.result()
                if not found:
                    errors.append(month + ": no matching published formats")
                jobs.extend(found)
            except Exception as exc:
                errors.append(f"{month}: {str(exc)[:160]}")
        todo = [job for job in jobs if (job[0], job[1]) not in cached]
        futures = {pool.submit(collect, job): job for job in todo}
        for future in concurrent.futures.as_completed(futures):
            job = futures[future]
            try:
                result = future.result()
                cached[(job[0], job[1])] = result
            except Exception as exc:
                errors.append(f"{job[0]} {job[1]}: {str(exc)[:160]}")
    payload = {"version": VERSION, "datasets": sorted(cached.values(), key=lambda x: (x["month"], x["source"])), "errors": errors}
    tmp = OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    tmp.replace(OUT)
    print(f"Historical item archive: {len(cached)} datasets; {len(errors)} source errors")
    for error in errors:
        print(error)

if __name__ == "__main__":
    main()
