# M-D battle simulation

This research package runs individual Pokémon Champions VGC Regulation M-D doubles games. Two synthetic teams opt into open sheets, register six and select four. Pokémon Showdown handles legality, turn order, RNG, damage and battle termination. The two fixed policies exercise the interface independently of the mechanics implementation.

## Reproduce the experiment

From the repository root, use Git and Node 24.22.3 with npm. Setup requires access to GitHub and the npm registry. Subsequent tests and battles run locally.

```sh
cd intelligence
npm run setup
npm test
npm run batch -- --verify
```

Setup fetches the two exact commits in `pins.json` into the ignored `.deps/` directory, checks the revisions and tracked source, and installs Showdown's locked runtime dependencies. It compiles the separate reference calculator directly from source with the same esbuild compiler. Each checkout retains its upstream MIT license. The simulator and the reference package share no battle execution code in this adapter. [Showdown source](https://github.com/smogon/pokemon-showdown/tree/7aa073fb2e466ad984fa24619312f87e42543a46) · [Calculator source](https://github.com/smogon/damage-calc/tree/70dfff311e16ec61a71c6d1cbf315b5e7cfb1a8b)

The batch compares fresh runs and checks the result against `fixtures/smoke-v1.json`. Its per-game ledger records the mechanics seed, policy seeds, assignment, terminal winner, turns, decisions and SHA-256 digest of the starting configuration, choices and both side-visible event streams. Wall-clock messages are excluded. Timeouts at the 256-decision cap are errors. The eight-minute research CI job uploads only `local-results/synthetic-smoke.json`, generated exclusively from the built-in synthetic teams.

## Adapter contract

The package entry point also exports `simulateGame`, `createTeamSpace`, `compareBuilds` and `searchTeam`. Both sides receive separate policy seeds and observations. A comparison fixes the opponents, pilots, mechanics seeds and seats across builds and reports changed fields, actual level-50 stats and results per opponent. The team search accepts only strict improvements in complete matched training games and evaluates the chosen build on a composition-disjoint panel.

Run `npm run compare` for the isolated historical Kingambit point allocation test. Run `npm run search:doubles` followed by `npm run report:doubles` for the 40-species tournament-inspired search. These use the shared team and battle code. See the [doubles study](doubles40/README.md) for the selection rules, event sources and hidden-set assumptions.

| Call | Behavior |
| --- | --- |
| `validateTeam(sets)` | Returns an array of errors, empty on success. Uses the pinned M-D validator on a copy. Accepts six Showdown-style sets with species, ability, nature, moves and a required `evs` object containing integer Champions stat points. Item, name, gender and level 50 are optional. Missing stats have zero points. The format allows 0–32 per stat and up to 66 total. |
| `createBattle({teams: {p1, p2}, seed})` | Validates both teams and starts at preview. Requires an explicit `gen5,` seed followed by 16 lowercase hex digits. Only `gen9championsvgc2026regmd` is playable. Startup also verifies the upstream `gen9championsvgc2026regmdbo3` rule, without scheduling a series. |
| `observe(side)` | Returns a detached copy of the side's request, turn, open sheets and channel-filtered protocol events. The sheets include nature. Exact HP and stats come through the owner's channel. The opponent's allocations, private request, unexecuted choices, simulator seed and decision history are excluded. |
| `legalActions(side)` | Enumerates canonical Showdown choices for the side's visible request. Includes ordered four-member selections, slot targets, voluntary and required switches, passes and Mega choices. Returns an empty list for waiting or terminal sides. Targets are protocol slots and Showdown handles retargeting. |
| `step({p1, p2})` | Takes both choices together, with explicit `null` for a waiting side. Validates both before submission. A late engine rejection restores the last decision boundary and fails the experiment. Policies receive only their own observation and action strings. |
| `terminalResult()` | Returns `null` until engine completion, then `{winner, turns}`. Winner is `p1`, `p2`, or `null` for an engine draw. |
| `serialize()` and `restore(serialized)` | Trusted research snapshots contain the initial seed, both private teams and accepted joint choices. Restoration replays the history under the exact engine revision into a new match. Policy RNG is separate. To reproduce a policy run, restart its stream with the recorded policy seed. |

The supported experiment uses the two published rosters in `teams.cjs`. Hidden trap/disable re-requests that invalidate a submitted choice fail the run. Revival Blessing replacement selection is unsupported. Broader legal-team coverage needs additional fixtures. The simulator runs individual untimed games. Tournament clocks, disconnects, concessions and BO3 series scoring are outside this runner.

## Validation record, 5 December 2026

| Evidence | Observed result and scope |
| --- | --- |
| Official Champions balance changes | The mod's Rock Slide accuracy and flinch values match 95% and 20%. Four other accuracy changes and Rotom-Wash's Psych Up legality match the December patch. A paired test activates Flash Fire before Heatran Mega Evolves. Its subsequent Flamethrower deals 102 HP versus 67 HP in the uncharged control at the fixture seed. The official source establishes persistence. The two exact numbers are regression anchors. [December balance adjustments](https://champions-news.pokemon-home.com/en/page/877.html) |
| Separate numerical implementation | All 72 raw stats across the 12 sets agree with the pinned Smogon Champions calculator. Across 128 seeds per case, Garchomp's Dragon Claw into Pelipper covers all distinct noncritical calculator rolls from 69 to 82 HP. Spread Earthquake into Shuca Berry Heatran covers all distinct noncritical rolls from 146 to 174 HP. Sampled critical hits are checked against the critical reference rolls with HP capping. Both packages come from the Smogon ecosystem. |
| Simulator regression fixtures | Mega Charizard Y's weather timing, Protect and spread damage, Focus Sash, Flying and Ground-type immunities, Tailwind and Trick Room move order, Grassy Glide priority, White Herb and Unburden, double KO replacements with one or two reserves. These tests use games started from validated teams. |
| Interface and information checks | Tested preview selection, side-specific HP, hidden point changes and bench selections, skipped opponent actions, invalid choices, isolated restore branches and terminal restore. Compared both active-slot choices for a Charizard/Garchomp lead against the upstream parser across 2,025 candidate commands. |
| Complete-battle smoke | Eight registered seeds, two policy assignments per seed, fixed rosters and random preview order. All 16 games completed and reproduced, with zero failures and zero draws. P1 won 7, P2 won 9. Attack-first won 13 and random-legal won 3. Decision traces and individual results are in the checked-in ledger. |

The legality gate caught an early double-KO scenario containing Magnezone, which this M-D build rejected. The permanent scenario uses slower Gengar and Heatran and verifies that changing their unexecuted choices leaves the opponent's observation identical.

The reference matrix has no direct cartridge damage captures. Its numerical coverage is confined to the stated sets and scenarios. Independent game evidence for remaining combinations, tournament timing and series behavior is pending. The batch establishes simulator operation and reproducibility. Competitive evaluation, learning and replay counterfactuals have separate gates in the handoff.

## Replay Stat Point estimation

The research package provides a deterministic solver for normalized M-D doubles observations. See the [Stat Point estimator contract](STAT_POINT_ESTIMATOR.md) for supported evidence, output fields and validation.
## Scouting counterfactuals

[Board Awareness v0.1](SCOUTING_COUNTERFACTUAL_RESULTS.md) records the seven controlled Battle AI scenarios, registered comparison results and reproduction commands.
