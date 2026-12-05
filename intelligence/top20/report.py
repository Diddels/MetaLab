"""Independently tally the experiment ledger and export a shareable report and the exact sets."""
import argparse
import collections
import gzip
import hashlib
import json
import random
from pathlib import Path
from statistics import mean

STATS = {"hp": "HP", "atk": "Atk", "def": "Def", "spa": "SpA", "spd": "SpD", "spe": "Spe"}
STONE_NAMES = {
    "Heatranite": "Mega Heatran", "Froslassite": "Mega Froslass", "Garchompite Z": "Mega Garchomp Z",
    "Salamencite": "Mega Salamence", "Raichunite Y": "Mega Raichu Y",
    "Charizardite Y": "Mega Charizard Y", "Floettite": "Mega Floette",
}


def name(pokemon):
    return STONE_NAMES.get(pokemon["item"], pokemon["species"])


def points(pokemon):
    return " / ".join(f"{n} {STATS[s]}" for s, n in pokemon["evs"].items() if n)


def paste(team):
    blocks = []
    for p in team:
        blocks.append("\n".join([f"{p['species']} @ {p['item']}", f"Ability: {p['ability']}", "Level: 50",
                                 f"EVs: {points(p)}", f"{p['nature']} Nature", *["- " + m for m in p["moves"]]]))
    return "\n\n".join(blocks) + "\n"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def interval(values):
    # Shared roster weights preserve pairing for comparisons. This describes opponent sensitivity.
    rng = random.Random(20261205)
    samples = sorted(mean(rng.choices(values, k=len(values))) for _ in range(12000))
    return samples[299], samples[11699]


def audit(d):
    counts = collections.Counter()
    phase_seeds = collections.defaultdict(set)
    scores = collections.defaultdict(collections.Counter)
    matchups = collections.defaultdict(collections.Counter)
    brings = collections.defaultdict(collections.Counter)
    hold = collections.defaultdict(collections.Counter)
    contests = collections.defaultdict(collections.Counter)
    traces = {}
    teams = d["archive"]
    by_id = {f["id"]: f["line"] for f in d["finalists"]}
    for t in teams.values():
        require(len(t) == len({p["species"] for p in t}) == len({p["item"] for p in t}) == 6, "Invalid roster")
        require(all(sum(p["evs"].values()) == 66 and max(p["evs"].values()) <= 32 for p in t), "Invalid points")
    for row in d["series"]:
        phase, a, b = row["phase"], row["a"], row["b"]
        games = row["games"]
        require(len(games) == 2 * row["pairs"], "Incomplete series")
        for idx, g in enumerate(games):
            require(g.get("outcome") in {"W", "L", "D"} and g["turns"] > 0 and not g.get("error"), "Incomplete game")
            require(g["swap"] == bool(idx % 2) and g["key"] == f"{row['key']}/{idx//2}", "Pairing mismatch")
            require(all(len(s) == len(set(s)) == 4 and set(s) <= set("123456") for s in g["brought"]), "Preview")
            key = (a, b, g["key"], g["swap"], g["style"])
            if phase == "repeat":
                require(traces[key] == g["trace"], "Repeat trace mismatch")
            else:
                require(key not in traces, "Repeated game in main counts")
                traces[key] = g["trace"]
                phase_seeds[phase].add(g["key"])
            counts[phase] += 1
            outcome = g["outcome"]
            if phase == "league":
                other = {"W": "L", "L": "W", "D": "D"}[outcome]
                for team, foe, result, selection in [(a,b,outcome,g["brought"][0]), (b,a,other,g["brought"][1])]:
                    scores[team][result] += 1
                    matchups[team,by_id[foe]][result] += 1
                    brings[team].update(map(int,selection))
            elif phase == "holdout":
                hold[a,b][outcome] += 1
            elif phase == "screen":
                *_, r, i, _bench = row["key"].split("/")
                contests[int(r)+1,int(i)+1,a][outcome] += 1
    phases = list(phase_seeds)
    require(all(not (phase_seeds[p] & phase_seeds[q]) for i,p in enumerate(phases) for q in phases[i+1:]),"Seed leakage")
    sig = lambda t: tuple(sorted(p["species"] for p in teams[t]))
    hold_sigs = {sig(t) for t in d["held"]}
    require(len(hold_sigs) == 12 and not hold_sigs.intersection(sig(t) for t in teams if t not in d["held"]), "Opponent leakage")
    current = list(d["originals"])
    for s in d["screen"]:
        i = s["line"]-1
        require(current[i] == s["parent"], "Lineage mismatch")
        win_points = []
        for id_key, side in [("parent","before"),("proposal","after")]:
            tally = contests[s["round"],s["line"],s[id_key]]
            require(all(tally[k]==s[side][k] for k in "WLD") and tally.total()==16, "Screen mismatch")
            win_points.append(tally["W"] + tally["D"]/2)
        require(s["accept"] == (win_points[1] > win_points[0]), "Selection mismatch")
        if s["accept"]:
            current[i] = s["proposal"]
    for f in d["finalists"]:
        t = f["id"]
        require(t == current[f["line"]-1] and scores[t].total()==132 and all(scores[t][k]==f[k] for k in "WLD"), "Standings")
        require([brings[t][i] for i in range(1,7)]==f["brings"], "Bring counts")
        for foe, total in f["opponents"].items():
            require(all(matchups[t,int(foe)][k] == total[k] for k in "WLD") and sum(total.values())==12, "Matchup")
    for v in d["holdout"].values():
        total = collections.Counter()
        for b, sub in zip(d["held"],v["byOpponent"],strict=True):
            c = hold[v["id"],b]
            require(c.total()==84 and all(c[k]==sub[k] for k in "WLD"), "Holdout opponent")
            total.update(c)
        require(total.total()==1008 and all(total[k]==v[k] for k in "WLD"), "Holdout total")
    return counts


def report(d, counts):
    teams, finalists, held = d["archive"], d["finalists"], d["holdout"]
    leader, second = finalists[:2]
    selected = teams[leader["id"]]
    accepted = collections.Counter(s["kind"] for s in d["screen"] if s["accept"])
    won = held["winner"]
    def fmt(x):
        return f"{100*x:.1f}"
    def rates(label):
        return [s["W"]/84 for s in held[label]["byOpponent"]]
    lo, hi = interval(rates("winner"))
    uplift = [a-b for a,b in zip(rates("winner"),rates("original"))]
    low_diff, high_diff = interval(uplift)
    rows = [
        "# MetaLab Top 20 doubles experiment", "",
        f"Team {leader['line']} led the 12-team league at {leader['W']}–{leader['L']}. "
        f"It scored {won['W']}–{won['L']} ({fmt(won['W']/1008)}%) against 12 previously unused rosters. "
        f"The original version of its team scored {held['original']['W']}–{held['original']['L']} against those same opponents.", "",
        "## Final standings", "",
        "Each team played every other finalist 12 times, six mechanics seeds with both seat assignments. "
        "Both pilots selected four from six at preview. Mega names indicate the equipped stone.", "",
        "| Place | Team | W–L–D | Win rate | Registered six |","|---:|---:|---|---:|---|",
    ]
    for i,f in enumerate(finalists):
        roster = ", ".join(name(p) for p in teams[f["id"]])
        rows.append(f"| {i+1} | {f['line']} | {f['W']}–{f['L']}–{f['D']} | {fmt(f['W']/132)}% | {roster} |")
    rows += ["", "Ties in total score are listed by team number.", "", f"## Team {leader['line']} build", "",
             "| Pokémon | Held item | Nature | Champions points | Brought / 132 | Moves |","|---|---|---|---|---:|---|"]
    for p,n in zip(selected,leader["brings"]):
        rows.append(f"| {name(p)} | {p['item']} | {p['nature']} | {points(p)} | {n} | {', '.join(p['moves'])} |")
    rows += ["","### Changes retained in the winning lineage",""]
    for s in d["screen"]:
        if s["line"] != leader["line"] or not s["accept"]:
            continue
        differences = []
        for before, after in zip(teams[s["parent"]],teams[s["proposal"]]):
            if before["species"] != after["species"]:
                differences.append(f"{name(before)} replaced by {name(after)}")
            else:
                for key in ["nature","item","evs"]:
                    if before[key] != after[key]:
                        a,b = (points(before),points(after)) if key=="evs" else (before[key],after[key])
                        differences.append(f"{name(after)} {key if key!='evs' else 'points'} changed from {a} to {b}")
        rows.append(f"- Round {s['round']}. " + ". ".join(differences) + f". Screen wins went from {s['before']['W']} to {s['after']['W']} in 16 paired games per build.")
    rows += ["", "### League matchups for the leader","", "| Opponent team | Wins | Losses | Draws |","|---:|---:|---:|---:|"]
    for i,t in sorted(leader["opponents"].items(),key=lambda x:int(x[0])):
        rows.append(f"| {i} | {t['W']} | {t['L']} | {t['D']} |")
    rows += ["","## Held-out evaluation","",
             "The league winner, runner-up and winner’s original roster played the same 12 fresh teams on the same seeds and pilot styles, 84 games per opponent. Outcomes from this stage did not affect selection.","",
             "| Build | Wins | Losses | Draws | Win rate |","|---|---:|---:|---:|---:|"]
    for label,title in [("winner",f"Team {leader['line']}"),("runnerUp",f"Team {second['line']}"),("original",f"Original Team {leader['line']}")]:
        v = held[label]
        rows.append(f"| {title} | {v['W']} | {v['L']} | {v['D']} | {fmt(v['W']/1008)}% |")
    rows += ["",f"Resampling the 12 opposing rosters gave a 95% opponent-bootstrap interval of {fmt(lo)}–{fmt(hi)}% for the winner. "
             f"The paired gain over its original roster was {fmt(mean(uplift))} percentage points, with an interval of {fmt(low_diff)} to {fmt(high_diff)} points. "
             "These intervals describe sensitivity to the sampled teams. They use 12,000 seeded resamples with entire opponent matchups kept together.","",
             "| Held-out opponent | Roster | Leader W–L | Runner-up W–L | Original W–L |","|---:|---|---:|---:|---:|"]
    for i, tid in enumerate(d["held"]):
        line=f"| {i+1} | {', '.join(name(p) for p in teams[tid])} |"
        for label in ["winner","runnerUp","original"]:
            x=held[label]["byOpponent"][i]
            line+=f" {x['W']}–{x['L']} |"
        rows.append(line)
    rows += ["","## Experiment scope","",
             f"- Completed {counts['screen']:,} search games, {counts['league']:,} league games and {counts['holdout']:,} held-out games. Four replay checks are counted separately. Completed games are tallied from engine terminal results. All scheduled games completed.",
             f"- Twelve starting rosters underwent 10 rounds of paired mutation testing against eight frozen training teams. Of 120 proposals, {sum(accepted.values())} improved their screen score and survived. Accepted counts were " + ", ".join(f"{k} {accepted[k]}" for k in ["member","item","nature","points","joint"]) + ". Joint proposals replaced a member and retuned another member.",
             "- The species pool was the December 4 MetaLab Doubles watchlist, positions 1–20. Both listed Garchomp forms were available. Each team could register up to two Mega Stones and Mega Evolve once per battle. Search used 62 legal item/form choices, five nature options per attacking category, and 66 integer stat points per set. Moves and abilities were fixed by form.",
             "- The two frozen heuristic pilot styles use public matchup information and separate seeded decision streams. The same style played both sides of each game. Teams, seeds and selection outcomes are recorded in the ledger. These are synthetic opponents and the league tests a finite set of builds.",
             f"- Format `{d['format']}`. Pokémon Showdown revision `{d['engine']}`. Experiment seed namespace `{d['prefix']}`.","",""]
    return "\n".join(rows)


def compare(primary, fingerprint, data):
    require(data["primaryLedger"] == fingerprint and data["engine"] == primary["engine"], "Comparison provenance")
    previous = {tuple(sorted(s["species"] for s in t)) for t in primary["archive"].values()}
    fresh = {tuple(sorted(s["species"] for s in data["archive"][i])) for i in data["opponents"]}
    require(len(fresh) == 12 and fresh.isdisjoint(previous), "Comparison opponents overlap")
    schedules = collections.defaultdict(list)
    stats = {}
    for label in [*data["variants"], "head-to-head"]:
        rows = [s for s in data["series"] if s["label"] == label]
        by_opponent = []
        total = collections.Counter()
        for r in rows:
            c = collections.Counter()
            require(len(r["games"]) == r["pairs"]*2, "Incomplete comparison")
            for idx,g in enumerate(r["games"]):
                require(g["outcome"] in "WLD" and g["turns"] > 0 and not g.get("error"), "Failed comparison")
                require(g["swap"] == bool(idx%2) and g["key"] == f"{r['key']}/{idx//2}", "Comparison seed")
                schedules[label].append((r["b"],g["key"],g["swap"],g["style"]))
                c[g["outcome"]] += 1
            by_opponent.append(c)
            total.update(c)
        if label != "head-to-head":
            require([r["b"] for r in rows] == data["opponents"] and all(r["a"] == data["variants"][label] for r in rows), "Panel")
        else:
            require((rows[0]["a"], rows[0]["b"]) == tuple(f["id"] for f in primary["finalists"][:2]), "Head-to-head entrants")
        require(total.total() == (120 if label == "head-to-head" else 1008), "Comparison total")
        require(all(total[x] == data["summary"][label][x] for x in "WLD"), "Comparison recount")
        stats[label] = total, [c["W"]/c.total() for c in by_opponent]
    require(all(schedules[k] == schedules["primarina-tuned"] for k in data["variants"]), "Unpaired comparisons")
    lines = ["", "## Controlled follow-up", "",
             "On a second panel of 12 fresh opponents, four builds each played 1,008 games. The six registration slots, seeds, side assignments and pilot styles were aligned. The member change exchanged the complete Mega Heatran and Primarina sets. The build change altered Kingambit and Farigiraf together.", "",
             "| Member tested | Kingambit and Farigiraf builds | Wins | Losses | Draws | Win rate |", "|---|---|---:|---:|---:|---:|"]
    for label in data["variants"]:
        member, build = label.split("-")
        c,_ = stats[label]
        lines.append(f"| {'Mega Heatran' if member=='heatran' else 'Primarina'} | {build.capitalize()} | {c['W']} | {c['L']} | {c['D']} | {c['W']/1008:.1%} |")
    for first,second,what in [("primarina-tuned","heatran-tuned","Replacing Mega Heatran with Primarina alongside the tuned partners"),
                              ("primarina-tuned","primarina-original","Tuning Kingambit and Farigiraf alongside Primarina")]:
        differences = [a-b for a,b in zip(stats[first][1],stats[second][1])]
        lo,hi = interval(differences)
        lines.extend(["", f"{what} changed the win rate by {mean(differences)*100:+.1f} percentage points. The paired 95% opponent-bootstrap interval was {lo*100:+.1f} to {hi*100:+.1f} points."])
    h = stats["head-to-head"][0]
    lines.extend(["",f"In 120 more direct games on fresh seeds, Team 8 went {h['W']}–{h['L']}–{h['D']} against Team 9. This direct matchup was chosen after the league.", ""])
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("ledger", type=Path)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--verify", action="store_true", help="Compare the ledger with the registered run")
    parser.add_argument("--comparison", type=Path, help="Audit and include the controlled follow-up")
    args = parser.parse_args()
    raw = gzip.decompress(args.ledger.read_bytes())
    fingerprint = hashlib.sha256(raw).hexdigest()
    if args.verify:
        expected = Path(__file__).with_name("ledger.sha256").read_text().strip()
        require(fingerprint == expected, "Full experiment ledger differs from registered run")
    d = json.loads(raw)
    counts = audit(d)
    args.directory.mkdir(parents=True,exist_ok=True)
    summary = report(d,counts)
    if args.comparison:
        followup = gzip.decompress(args.comparison.read_bytes())
        if args.verify:
            expected = Path(__file__).with_name("comparison.sha256").read_text().strip()
            require(hashlib.sha256(followup).hexdigest() == expected, "Comparison differs from registered run")
        summary += compare(d, fingerprint, json.loads(followup))
    (args.directory/"top20-results.md").write_text(summary,encoding="utf-8")
    sets = []
    for f in d["finalists"]:
        sets.append(f"=== [{d['format']}] Team {f['line']} ===\n\n"+paste(d["archive"][f["id"]]))
    (args.directory/"top20-teams.txt").write_text("\n".join(sets),encoding="utf-8")
    (args.directory/"top20-winner.txt").write_text(paste(d["archive"][d["finalists"][0]["id"]]),encoding="utf-8")
    print(dict(counts), "ledger content SHA-256", fingerprint)


if __name__ == "__main__":
    main()
