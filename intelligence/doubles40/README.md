# Doubles team search

This experiment searches legal bring-six, choose-four teams in Champions Regulation M-D. It retains the original 20 watchlist species and adds the 20 most frequently registered eligible species families outside that pool in two public tournament snapshots. A family counts once across forms. The original watchlist supplies two different Garchomp profiles. Each added family takes its first validated observed moveset and ability and up to four validated observed items. Tournament frequency chooses the pool. Actual seeded battles select each six and its build.

The published numbers below use the historical generator. It selected a template and pooled eligible items across sheets, which gave Team 9 Choice Specs with Blizzard, Encore, Protect and Aurora Veil. The current generator keeps the item-specific move package during both initial generation and item mutation. The Alolan Ninetales profiles also include two explicit Snow Warning roles, attacking Specs and Light Clay support. Legitimate observed Choice utility sets remain possible.

## Results

The completed search tested 4,352 builds spanning 4,199 different sixes. All 261,336 scheduled search, league and evaluation games completed, with zero draws or failures in the final run. Team 2 was nominated at 729–279 and reached 775–345 (69.2%) on the 70 additional confirmation sheets. Its 95% opponent-bootstrap interval on confirmation was 63.4–75.0%. Team 11 led confirmation at 783–337. Its paired advantage over Team 2 was +0.7 points, with an interval of −6.2 to +7.1. Team 9 led the league at 88–44. All 792 league traces and an 856-game evaluation sample reproduced locally. Individual simulated games with fixed pilots establish these results for the tested field. Human tournament performance and autonomous policy learning remain unverified.

The first diagnostic using the earlier pilots encountered 3,009 invalid decisions and two rejected switches among 32,768 attempts. Forced recharging could leave the other active slot without a joint choice, and a voluntary switch could be privately trapped. Version 2 handles mandatory recharge and avoids voluntary switches against visible trapping risks. The historical pilots remain available to reproduce their published experiments.

## Reproduction

From `intelligence/` with the pinned dependencies installed, the current search writes under `local-results/doubles40-paired-items/`. The first run downloads public tournament set facts. Each normalized snapshot must match its registered SHA-256.

```sh
npm run search:doubles
npm run report:doubles
```

To reproduce the published historical study and diagnostic replays, use the historical generator and its own output directory.

```sh
node doubles40/search.cjs --historical
node doubles40/confirm.cjs --historical
python doubles40/report.py --ledger local-results/doubles40-50
node doubles40/role-study.cjs
node doubles40/role-team.cjs
node doubles40/replay-sample.cjs
node doubles40/replay-league.cjs
```

The archive maps stable team hashes to six sets. A game identifies its two teams, seed namespace, within-match pair number, seats, pilot style, ordered four selected by each side, winner, turns and digest of the decision and observation traces. Replay one job by passing both archived teams and the recorded settings to `runJob` in `battle-runner.cjs`. Its deterministic mechanics and pilot seeds are derived from the recorded key. Core mechanics use the pinned Showdown revision in `pins.json`.

## Registered selection

The focused Team 9 correction is reproducible with `node doubles40/ninetales-study.cjs`. Its two new builds keep Snow Warning, the stat spread, nature and the other five Pokémon fixed. Each faced the same 12 primary evaluation rosters with both hidden point models and swapped seats. An experimental v3 pilot scores Aurora Veil in snow and Encore after certain observed protection moves. The opponent used its frozen v2 pilot in all 6,048 games. The archived and four-attack Specs builds won 742 and 745 of 1,008 games with either pilot. The Light Clay build won 689 with v2 and 699 with v3. Under v3 it established Veil 64 times and attempted Encore zero times. This comparison reused an evaluation panel previously seen by Team 9.

1. Generate 4,096 different legal compositions. Cycle through underrepresented profiles, permit up to two Mega Stones and sample items, natures and 66 Champions stat points. Sixty-four Kingambit teams start with the targeted Chople build. Exclude the training and primary evaluation compositions.
2. Give every six 50 games against 12 training sheets, using two possible hidden stat allocations and swapped seats. An additional matched pair brings 48 to 50. Use common seeds for all candidates. Break ties in wins plus half draws by stable team identifier.
3. Give each of 256 survivors a challenger. Rotate a one-Pokémon replacement, held item, nature, point allocation, and replacement with partner tuning. Test parent and challenger in 50 games each on a fresh seed schedule. Keep the parent on a tie.
4. Qualify 48 survivors in 96 games each. Freeze their top 12. Schedule every finalist pairing for 12 games. Evaluate all finalists on 12 new opposing sheets in 1,008 games per finalist. Nominate the highest scorer on this panel and freeze the nomination.
5. Confirm the nomination and evaluate the other finalists on every remaining eligible sheet in the two evaluation events, excluding every previous experimental composition and duplicates. Use an even number of seed pairs per hidden model with at least 1,000 confirmation games per finalist. The auditor independently reconstructs promotions, seat assignments, counts and confidence intervals.

Each training or primary evaluation event contributes the first six legal, distinct compositions in its API order. Source ordinals identify sheets. Player placement is unavailable on some records. Hidden point models assign 32 to offense and 32 to Speed with two HP, or 32 to HP and 32 to offense with two SpD. Iron Defense plus Body Press uses Defense as offense. Set records without supported moves, ability or nature are skipped. Unspecified genders use simulator defaults. The game loop simulates individual untimed games and uses two fixed heuristics. Confidence intervals resample complete opposing rosters within the fixed panel. Multiple sheets from the same event can be strategically similar.

The two training events provided 116 and 150 complete sheets. The evaluation events provided 38 and 60. The M-D engine validated each selected six. Indigo League #9 lists both M-D and M-C in its organizer rules, so its original results have unresolved regulation eligibility. It supplied 6 of 12 primary evaluation rosters and 45 of 70 confirmation rosters. Preserve those results as historical and exclude the event from a new verified M-D evaluation. [Replacement panel design](../REPLAY_INTELLIGENCE.md#replacement-md-evaluation) · [Alpensee Tour #86](https://play.limitlesstcg.com/tournament/6ad8f1978a8383117e3f0c28/details) · [Sitrus #85](https://play.limitlesstcg.com/tournament/6aff0e979c256f7bbd23ff05/details) · [London Corviknights #24](https://play.limitlesstcg.com/tournament/6ad7442e8a8383117e3efee1/details) · [Indigo League #9](https://play.limitlesstcg.com/tournament/6b0ae445ada8eea1c94d4ca6/details)

## Kingambit benchmark

The historical spread proposals were weighted random allocations. A 16-game matched training screen retained the faster Jolly spread by one extra win. A later one-factor comparison held its Lum Berry, moves, nature and the other five sets fixed. The original spread went 515–493 on 12 synthetic rosters and the faster spread went 538–470. Speed rose from 82 to 112, Defense fell from 151 to 142 and SpD fell from 137 to 112. The comparison measures this trade across those synthetic opponents.

The new objective uses a full-HP, level-50 Kingambit with Chople Berry, neutral uninvested Speed, and guaranteed survival against an unboosted Adamant Sneasler with 32 Attack, STAB Close Combat and White Herb. Among legal Adamant HP/Defense combinations meeting the requirement, maximize Attack, then HP, then SpD. The solution uses 14 HP / 21 Atk / 31 Def and reaches 189 HP / 193 Atk / 171 Def / 105 SpD / 70 Spe. Noncritical Adamant Close Combat deals 158–188 and Jolly deals 146–174. At +1 Attack, the respective ranges rise to 236–282 and 218–258. Even 32 HP / 32 Def Impish Kingambit takes at least 216 from +1 Adamant against 207 HP. White Herb clears stat drops and can activate Unburden. Unburden alone boosts Speed.

Against 32 HP / 0 Def neutral-Defense targets, Sucker Punch deals 134–158 to 194-HP Gholdengo if it attacks, and Iron Head deals 164–194 to 181-HP Mega Floette. Tests exercise Chople consumption, independent damage ranges over 512 battle positions, Iron Head turn order in and out of Trick Room, and Sucker Punch into attacking and setup choices.

With the previous winning six, changing only Kingambit's package from Jolly Lum to Adamant Chople gave 345–663 versus 334–674 on the primary tournament panel. Kingambit was selected in 860 of 1,008 games in each arm. The paired difference was +1.1 percentage points with a 95% opponent-bootstrap interval of −3.7 to +6.0 points. The survival constraint is reproducible. The impact on team wins remains uncertain.

Among the 64 opening teams seeded with that exact Chople build, the best initial screen was 31–19 for Gardevoir, Floette-Eternal, Kingambit, Rillaboom, Sneasler and Latios. This separate constrained nominee went 531–477 on the 12-sheet panel and 494–626 on the 70-sheet confirmation panel. The unrestricted Kingambit finalist, Team 8 with Lum Berry, went 724–396 on confirmation.
