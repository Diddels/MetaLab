"""Audit the recorded games independently of the JavaScript search and export individual teams."""
import argparse
import collections
import gzip
import hashlib
import json
import random
import re
import statistics
import sys
from pathlib import Path
from confirmation_report import corroborate

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "top20"))
from report import name as original_name, paste, require

DEFAULT = ROOT / "local-results/doubles40-paired-items"
Counter = collections.Counter
Scores = lambda: collections.defaultdict(Counter)


def name(pokemon):
    base = original_name(pokemon)
    if base != pokemon["species"]:
        return base
    stone = pokemon["item"]
    # These are the additional Mega Stones in the two tournament snapshots.
    if stone in ("Gengarite","Gardevoirite","Latiasite","Latiosite","Tyranitarite","Staraptite","Dragoninite","Golisopite","Glimmoranite","Tatsugirinite"):
        return "Mega " + base
    return base


def load(directory, part):
    with gzip.open(directory / (part + ".json.gz"), "rt", encoding="utf-8") as source:
        return json.load(source)


def score(record):
    return record["W"] + record["D"] / 2


def ranking(records):
    return sorted(records, key=lambda t: (-score(records[t]), t))


def record(counts):
    return f"{counts['W']}–{counts['L']}–{counts['D']}"


def interval(values, seed):
    rng = random.Random(seed)
    estimates = sorted(statistics.mean(rng.choices(values, k=len(values))) for _ in range(5000))
    return estimates[124], estimates[4874]


def composition(team):
    return tuple(sorted(s["species"] for s in team))


def run(directory, output):
    m = load(directory, "manifest")
    archive = load(directory, "archive")
    initial, finalists = m["initial"], m["finalists"]
    training = {row[k] for row in m["training"] for k in ("fast", "bulk")}
    held = {row[k]: (i, k) for i, row in enumerate(m["held"]) for k in ("fast", "bulk")}
    rosters = {composition(archive[t]) for t in initial}
    require(len(rosters) == len(initial) == 4096, "Repeated initial six")
    require(len({s["species"] for t in initial for s in archive[t]}) == 40, "Incomplete species coverage")
    held_sixes = {composition(archive[t]) for t in held}
    require(len(held_sixes) == 12 and len(training) == len(held) == 24, "Panel size")
    require(held_sixes.isdisjoint(rosters | {composition(archive[t]) for t in training}), "Holdout overlap")
    require(len(set(finalists)) == 12, "Duplicate finalist")
    for t, team in archive.items():
        serialized = json.dumps(team, ensure_ascii=False, separators=(",", ":")).encode()
        require(hashlib.sha256(serialized).hexdigest()[:20] == t, "Team archive digest mismatch")
        require(len(team) == len(set(composition(team))) == 6, "Illegal species count")
        for p in team:
            ev = p["evs"].values()
            require(sum(ev) <= 66 and all(isinstance(n, int) and 0 <= n <= 32 for n in ev), "Illegal points")
    stage_scores, league, common, models = {}, Scores(), Scores(), Scores()
    by_sheet, fours, leads, stage_totals = Scores(), Scores(), Scores(), {}
    pairings = set()
    for entry in m["stages"]:
        stage = entry["name"]
        family = stage.split("-")[0]
        all_scores = stage_scores.setdefault(family, Scores())
        counts = Counter()
        seen = set()
        for row in load(directory, stage):
            a, b = row["a"], row["b"]
            require(a != b and a in archive and b in archive, "Invalid matchup")
            require((a, b, row["key"]) not in seen, "Duplicate matchup seed namespace")
            seen.add((a, b, row["key"]))
            if family in ("screen", "tune", "qualify"):
                require(b in training, "Evaluation data used for selection")
            if family == "league":
                require(a in finalists and b in finalists and frozenset((a,b)) not in pairings, "League schedule")
                pairings.add(frozenset((a,b)))
            if family == "holdout":
                require(a in finalists and b in held, "Unexpected held-out matchup")
            require(len(row["games"]) == row["pairs"] * 2 and row["version"] == "v2", "Job schedule or policy")
            for i, g in enumerate(row["games"]):
                require(g["key"] == f"{row['key']}/{i//2}" and g["swap"] == bool(i%2), "Seed/seat mismatch")
                expected_style = ("control", "pressure")[(row.get("styleOffset", 0) + i//2) % 2]
                require(g["style"] == expected_style, "Policy mismatch")
                require(not g.get("error"), f"Failed game {a}, {b}, {g}")
                val = g["outcome"]
                require(val in ("W","L","D") and g["turns"] > 0 and re.fullmatch("[0-9a-f]{64}",g["trace"]), "Outcome or trace")
                require(all(re.fullmatch("[1-6]{4}", s) and len(set(s)) == 4 for s in g["brought"]), "Preview selection")
                all_scores[a][val] += 1
                counts[val] += 1
                if family == "league":
                    league[a][val] += 1
                    league[b][{"W":"L","L":"W","D":"D"}[val]] += 1
                elif family == "holdout":
                    sheet, model = held[b]
                    common[a][val] += 1
                    models[(a,model)][val] += 1
                    by_sheet[(a,sheet)][val] += 1
                    fours[a]["".join(sorted(g["brought"][0]))] += 1
                    leads[a]["".join(sorted(g["brought"][0][:2]))] += 1
        require(all(counts[k] == entry["counts"][k] for k in ("W","L","D")) and counts.total() == entry["scheduled"], "Stage mismatch")
        stage_totals[family] = stage_totals.get(family, 0) + counts.total()
    screen, tune, qualify = [stage_scores[k] for k in ("screen", "tune", "qualify")]
    require(set(screen) == set(initial) and all(v.total()==50 for v in screen.values()), "Initial battle minimum")
    require(len(tune) == 512 and all(v.total()==50 for v in tune.values()), "Tuning battle minimum")
    require(len(qualify)==48 and all(v.total()==96 for v in qualify.values()), "Qualification schedule")
    require(set(ranking(screen)[:256]) == {t["parent"] for t in m["retained"]}, "Promotion mismatch")
    chosen = {}
    accepted, attempted = Counter(), Counter()
    for trial in m["retained"]:
        parent, variant, kind = (trial[k] for k in ("parent","variant","kind"))
        require(held_sixes.isdisjoint({composition(archive[variant])}), "Variant reused held-out six")
        accept = score(tune[variant]) > score(tune[parent])
        require(accept == trial["accept"], "Mutation selection mismatch")
        key = variant if accept else parent
        chosen[key] = tune[key]
        accepted[kind] += accept
        attempted[kind] += 1
    builds = set(initial) | {t["variant"] for t in m["retained"]}
    compositions = {composition(archive[t]) for t in builds}
    if m["version"] >= 2:
        for key in builds:
            for s in archive[key]:
                require(any(p["species"] == s["species"] and p["ability"] == s["ability"] and s["item"] in p["items"]
                            and sorted(s["moves"]) == sorted(p.get("movesByItem", {}).get(s["item"], p["moves"]))
                            for p in m["profiles"]), "Item/moveset mismatch")
    require(ranking(chosen)[:48] == ranking({k:chosen[k] for k in qualify}), "Qualification entrants")
    require(ranking(qualify)[:12] == finalists, "Finalists changed after qualification")
    require(len(pairings) == 66 and all(league[t].total()==132 for t in finalists), "Incomplete league")
    require(all(by_sheet[(t,i)].total()==84 for t in finalists for i in range(12)), "Incomplete holdout matchups")
    require(all(models[(t,k)].total()==504 for t in finalists for k in ("fast","bulk")), "Hidden-spread counts")
    ordered = ranking(common)
    numbers = {t: i + 1 for i,t in enumerate(finalists)}
    text = ["# MetaLab doubles results from a 40-Pokémon pool", "",
        f"{sum(stage_totals.values()):,} completed individual M-D games. Zero failed games in the audited run. Every initial six played 50. Every finalist played 132 league games and 1,008 games against separate open-team-sheet opponents.",
        "", f"Team {numbers[finalists[0]]} was selected first on training data. Team {numbers[ordered[0]]} recorded the most wins against the 12 held-out sheets. Team {numbers[ranking(league)[0]]} led the finalists’ round robin. Team numbers reflect qualification order.",
        "", "## Individual results", "", "Held-out opponents used the published items, natures, abilities and moves. Hidden points were modeled two ways. Fast and bulky columns each cover 504 games. The 95% intervals resample all games for each of the 12 original opposing sheets together. They describe sensitivity to the sampled teams and do not adjust for comparing 12 finalists.",
        "", "| Team | Held-out W–L–D | Wins | 95% by sheet | Fast W | Bulky W | League W–L–D | Registered six |",
        "|---:|---:|---:|---:|---:|---:|---:|---|"]
    summary = []
    for t in ordered:
        c = common[t]
        pct = c["W"]/c.total()*100
        low, high = interval([by_sheet[t,i]["W"]/84*100 for i in range(12)], numbers[t])
        six = ", ".join(name(p) for p in archive[t])
        text.append(f"| {numbers[t]} | {record(c)} | {pct:.1f}% | {low:.1f}–{high:.1f}% | {models[t,'fast']['W']} | {models[t,'bulk']['W']} | {record(league[t])} | {six} |")
        summary.append({"id":t,"team":numbers[t],"record":dict(c),"league":dict(league[t]),"species":six,"interval":[low,high]})
    text += ["", "## Bring-four choices and matchups", "",
        "The most frequent four are unordered. The weakest sheet is the lowest score over 84 games and may be tied with another sheet.", ""]
    for t in ordered:
        four, count = fours[t].most_common(1)[0]
        brought = ", ".join(name(archive[t][int(n)-1]) for n in four)
        lead, lead_count = leads[t].most_common(1)[0]
        pair = " + ".join(name(archive[t][int(n)-1]) for n in lead)
        worst = min(range(12),key=lambda i:score(by_sheet[t,i]))
        row = m["held"][worst]
        opp = ", ".join(p["species"] for p in archive[row["fast"]])
        text.append(f"- **Team {numbers[t]}** brought {brought} together {count}/1,008 times. Its most frequent lead was {pair} ({lead_count}/1,008). Its weakest sheet was {row['event']} #{row['row']} ({record(by_sheet[t,worst])}) with {opp}.")
    text += ["", "## Battle counts and selection", "", "| Stage | Games |", "|---|---:|"]
    text += [f"| {k.capitalize()} | {v:,} |" for k,v in stage_totals.items()]
    text += ["", "All 4,096 different starting compositions used 40 species. The top 256 each received one variant. Each parent and variant faced the same opponents under matched seeds and seats. Strict improvements advanced. Ties retained the parent. The 48 survivors faced every training sheet under both point models. The best 12 advanced before the holdout opened.",
        "", f"The search tested {len(builds):,} distinct builds across {len(compositions):,} distinct six-Pokémon compositions. " +
        "Accepted changes by type were " + ", ".join(f"{k} {accepted[k]}/{n}" for k,n in attempted.items()) + ".", "",
        "The tournament field contains six eligible distinct compositions per event in source order. The first two events supplied training opponents and the additional 20 species. The other two supplied evaluation opponents. The control and pressure pilots are frozen heuristics. The series consists of individual simulated games. Human decisions, hidden point distributions, best-of-three adaptation and tournament clocks remain unmeasured.", ""]
    for row in m["sources"]:
        text.append(f"- {row['phase'].capitalize()}, {row['sheets']} complete submitted sheets. [{row['title']}]({row['source']})")
    text += ["", "The 20 additions and their counts among the 266 training sheets were " +
             ", ".join(f"{r['species']} ({r['count']})" for r in m["additions"]) + ".", "",
             "The field uses offense and Speed for the fast model, and HP and offense for the bulky model. The six-slot teams and set choices form a bounded search. Roles requiring deliberate setup or partner coordination can be undervalued.", "",
             "## Held-out matchup matrix", "",
             "Each cell gives wins out of 84. Each row is an independently retained tournament roster. The headers give qualification numbers.", "",
             "| Opponent | " + " | ".join(f"T{numbers[t]}" for t in ordered) + " |",
             "|---|"+"---:|"*12]
    for i, s in enumerate(m["held"]):
        text.append(f"| {s['event']} #{s['row']} | "+" | ".join(str(by_sheet[t,i]["W"]) for t in ordered)+" |")
    extra, confirmations, games = corroborate(load(directory,"confirmation"), archive, ordered, numbers, interval, require, record, composition)
    text += extra
    text += ["", "Mega names throughout identify equipped stones. A player can register both and Mega Evolve one Pokémon per game."]
    stage_totals["confirmation"] = games
    for row in summary:
        row["confirmation"] = confirmations[row["id"]]
    text[2] = text[2].replace("completed individual", "completed search and initial evaluation").replace("1,008 games against separate open-team-sheet opponents.", "1,008 games against the first 12 held-out sheets.")
    text.insert(3, f"A further {games:,} completed confirmation games brought the total to {sum(stage_totals.values()):,}.")
    output.mkdir(parents=True, exist_ok=True)
    (output/"doubles40-results.md").write_text("\n".join(text)+"\n", encoding="utf-8")
    (output/"doubles40-teams.txt").write_text("\n\n".join(f"=== [gen9championsvgc2026regmd] Team {numbers[t]} ===\n\n{paste(archive[t])}" for t in ordered),encoding="utf-8")
    (output/"doubles40-winner.txt").write_text(paste(archive[ordered[0]]),encoding="utf-8")
    teams_dir = output/"doubles40-teams"
    teams_dir.mkdir(exist_ok=True)
    for t in finalists:
        (teams_dir/f"team-{numbers[t]:02}.txt").write_text(paste(archive[t]),encoding="utf-8")
    (output/"doubles40-standings.json").write_text(json.dumps({"games":stage_totals,"teams":summary,"accepted":accepted},indent=2),encoding="utf-8")
    print(sum(stage_totals.values()), "games audited,", len(initial), "opening rosters,", len(finalists), "finalists")
    for r in summary:
        print(r["team"], record(Counter(r["record"])), r["species"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ledger", type=Path, default=DEFAULT)
    parser.add_argument("--output", type=Path, default=DEFAULT)
    args = parser.parse_args()
    run(args.ledger, args.output)
