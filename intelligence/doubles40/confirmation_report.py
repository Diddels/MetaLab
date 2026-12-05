"""Check the frozen nominee on additional disjoint sheets, resampling whole rosters."""
from collections import Counter, defaultdict
from statistics import mean


def corroborate(data, archive, order, numbers, interval, require, record, composition):
    sheets, rows = data["accepted"], data["rows"]
    prior = {composition(t) for t in archive.values()}
    require(data["nominated"] == order[0], "Nominee changed")
    new = {composition(s["fast"]) for s in sheets}
    require(len(new) == len(sheets) and new.isdisjoint(prior), "Confirmation composition overlap")
    scores = defaultdict(Counter)
    matches = defaultdict(Counter)
    seen = set()
    for r in rows:
        a = r["a"]
        _, sheet, model = r["b"].split("/")
        i = int(sheet)
        require(a in order and 0 <= i < len(sheets) and model in ("fast","bulk"), "Confirmation panel")
        require((a,i,model) not in seen and r["key"] == f"metalab/40/confirm/v1/{i}/{model}", "Confirmation key")
        seen.add((a,i,model))
        require(r["pairs"] % 2 == 0 and len(r["games"]) == 2*r["pairs"] and r["version"] == "v2", "Confirmation schedule")
        for j,g in enumerate(r["games"]):
            require(g["swap"] == bool(j%2) and g["key"] == r["key"]+"/"+str(j//2) and
                    g["style"] == ("control","pressure")[j//2%2], "Confirmation seed pair")
            require(g.get("outcome") in ("W","L","D") and len(g["trace"]) == 64, "Confirmation terminal result")
            scores[a][g["outcome"]] += 1
            matches[(a,i)][g["outcome"]] += 1
    require(len(seen) == len(order)*len(sheets)*2, "Missing case")
    require(all(v.total()>=1000 for v in scores.values()), "Held-out minimum")
    total = sum(scores.values(), Counter())
    require(all(total[k]==data["total"][k] for k in ("W","L","D")) and not data["total"]["failed"], "Confirmation aggregate")
    per_team = scores[order[0]].total()
    lines = ["", "## Confirmation on additional tournament teams", "",
             f"The original 12-sheet evaluation nominated Team {numbers[order[0]]}. The confirmation panel used all {len(sheets)} additional eligible, roster-disjoint sheets from the two evaluation events. {len(data['skipped'])} entries repeated a previously used six or lacked a supported legal set. Each finalist played {per_team:,} additional games, equally divided across point models and pilots. The original nominee was frozen before these battles.",
             "", "| Team | Confirmation W–L–D | Wins | 95% by sheet |", "|---:|---:|---:|---:|"]
    result = {}
    for a in order:
        rates = [matches[a,i]["W"]/matches[a,i].total()*100 for i in range(len(sheets))]
        low, high = interval(rates, 1000+numbers[a])
        result[a] = {"record":dict(scores[a]),"interval":[low,high]}
        lines.append(f"| {numbers[a]} | {record(scores[a])} | {mean(rates):.1f}% | {low:.1f}–{high:.1f}% |")
    leader = max(order,key=lambda t:scores[t]["W"])
    nominee = order[0]
    deltas = [(matches[leader,i]["W"]-matches[nominee,i]["W"])/matches[nominee,i].total()*100 for i in range(len(sheets))]
    low, high = interval(deltas, 4012)
    lines += ["", f"Team {numbers[leader]} recorded the most confirmation wins. Its paired advantage over the original nominee was {mean(deltas):+.1f} percentage points, with a 95% roster-bootstrap interval of {low:+.1f} to {high:+.1f} points. The leader was identified after comparing all 12 results."]
    return lines, result, total.total()
