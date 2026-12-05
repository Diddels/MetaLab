# Top 20 team search

This bounded experiment searches the December 4 MetaLab Doubles watchlist under Champions M-D rules. The 12 finalists each play 132 complete league battles. The winner, runner-up and winner’s original roster then face a separate 12-team holdout. The report lists each finalist, the winning spreads, preview selection counts, per-opponent results and uncertainty.

Run the following commands from `intelligence/` after `npm run setup`.

```sh
node top20/search.cjs
node top20/comparison.cjs
python top20/report.py local-results/top20-ledger.json.gz local-results/top20 --comparison local-results/top20-comparison.json.gz --verify
```

The Python audit recounts wins, losses and draws from individual results, checks the proposal decisions, seed and roster separation, bring-four selections and mirrored seat assignments, and verifies the uncompressed ledger digests. It writes the report and two team exports. The Showdown export field named `EVs` holds Champions stat points. To import the winner, select the Champions M-D format and paste the contents of `top20-winner.txt`.

The follow-up compares four builds on a second roster-disjoint panel, crossing the Mega Heatran/Primarina substitution with the original/tuned partner sets. Registration order is aligned across the four builds. It also reruns the top two finalists against each other on 60 fresh side-swapped seed pairs.

The compressed JSON contains every starting, proposed, final and benchmark team, each paired seed key and style, each game's side assignment, both four-member selections, winner relative to contestant A, turn count and decision/event digest. In `battle.cjs`, the mechanics seed is `gen5,` plus the first 16 hex characters of SHA-256 of the UTF-8 seed key plus `/mechanics`. The two pilot streams use the same key with `/A` and `/B` across seat swaps. `runJob` and `play` reproduce a series or a game from these inputs.

The search changes species, items, natures and points. It holds each form's moves and ability fixed. The two battle pilots use the same scoring rules with different preferences for speed control and support. They see the open sheets, their own requests and public battle events. A separate set of eight synthetic training rosters scores candidates. Each proposal faces four of those rosters on two seeds in both seats, followed by its parent under the same conditions. A higher score keeps the proposal, and a tie keeps the parent. There are ten proposals per lineage. Neither the final league games nor the fresh holdout games feed back into selection. The league chooses the winner before the holdout runs.
