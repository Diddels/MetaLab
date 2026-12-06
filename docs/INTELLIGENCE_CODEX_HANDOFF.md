# MetaLab Intelligence — Codex handoff

## Mission

Build our own cooperating Team AI and Battle AI for Pokémon Champions VGC Regulation M-D. Wisp is not a dependency, product, or training target. The two agents may share verified mechanics, knowledge and results; they remain independently testable. The metagame is an opponent benchmark, not a restriction on discoveries. The existing website remains stable; this branch is research only. Read docs/PRODUCT_QA_ROADMAP.md first. Do not merge to main, deploy, alter site/ or change existing website workflows for this milestone.

## Status at handoff (5 December 2026)

- Research collection reported in ChatGPT: 23 educational transcripts, 4 professional match benchmark candidates, 25 M-D VGC replay games and 1 M-D singles replay. Not all transcripts were archived as separate files. The attached/private research bundle is optional local input, not committed to this public repository.
- v0.1 independent Python prototype: 27 provisional knowledge entries, toy one-unit training environment, first-visit Monte Carlo learner, frozen checkpoints, unit tests. 60,000 toy training episodes were reported. No real Pokémon learning proven.
- Replay dataset v0.2: 25 VGC games and 1 singles game, open sheets and chronological public/observable events; hidden stats, selected-but-unexecuted actions and player intentions unknown. Some games ended by concession or timeout. Private replays must not be published.
- Battle Critic v0.1: rule-based screening of 454 executed VGC moves; 14 candidate flags, not proven mistakes.
- Counterfactual screen: generated possible alternative actions and evaluated conditional fixed-event Protect cases. It did not simulate complete real battles. Legal action assumptions require validation.
- Restricted doubles proxy: reported 5,750 simulated games and a 73.8% combined held-out proxy score for a manually seeded Mega Delphox/Garchomp/Primarina/Rillaboom/Farigiraf/Heatran build. Neither this model nor the result is validated Champions performance; do not train on it as ground truth. The policy was fixed and variants predefined; this is optimization, not autonomous discovery. Stop expanding the proxy.
- Nothing here establishes a competitive 60% win rate or a complete battle engine. The prior execution environment could not install the full simulator. Reproduce earlier experiments only if useful for infrastructure tests.

## P0 implementation update (5 December 2026)

The research branch now runs real, seeded individual M-D doubles games with Pokémon Showdown at `7aa073fb2e466ad984fa24619312f87e42543a46`. The two M-D IDs resolve to the Champions doubles mod. The adapter verifies six registered, four picked, level 50 and a 66-point budget. Open-sheet observation, simultaneous decisions, forced switches, replayable snapshots and separate fixed policies are implemented under `intelligence/`.

The first bounded batch completed 16 games on two synthetic rosters over eight seeds with swapped policies. All 16 repeated decision/event digests matched, with zero failures and zero draws. A separate pinned calculator agreed on 72 stats and two damage scenarios over 128 seeds each. Official December patch checks cover selected move data and Flash Fire persistence through Mega Evolution. Further interactions require external game or reference evidence. BO3 orchestration, live clocks, private replay import and learning remain pending.

Run `npm run setup`, `npm test` and `npm run batch -- --verify` from `intelligence/`. Consult the [research validation record](../intelligence/README.md) and [per-game seed and result ledger](../intelligence/fixtures/smoke-v1.json). Treat the seed-specific fixtures as regressions; the separate numerical comparator and official patch sources have the narrower scope documented there.

## Top 20 team experiment (5 December 2026)

The requested first team search now runs under [intelligence/top20](../intelligence/top20/README.md). Twelve lineages tested 120 mutations to their six, items, natures and Champions points. There were 3,840 search games and 792 fresh league games. Each finalist played 132 times. Team 8 placed first at 89–43. Team 9 went 12–0 against Team 8. The winner then went 523–485 against a separate 12-team field, versus 464–544 for its original six on the same seeds. The 60% held-out target remains open. This experiment used fixed movesets and heuristic pilots.

A follow-up tested the Heatran/Primarina substitution and partner-build changes in a four-cell comparison on a second roster-disjoint panel, 1,008 games per cell. The tuned team with Heatran won 513, and the tuned team with Primarina won 493. Team 8 also lost 98 of 120 fresh head-to-head games to Team 9. See the [experiment report](../intelligence/top20/RESULTS.md) for all 12 standings, sets for the winning six, and paired uncertainty estimates.

## Reusable team search and 40-species doubles study

The base research package now shares its battle loop, tactical policies, team mutations and paired build comparisons across experiments. The 40-species search uses the original watchlist plus 20 additions derived from 266 tournament sheets. It screens 4,096 different sixes in 50 games each, tests 256 challengers and qualifies 12 individual teams. Source checksums, hidden-stat assumptions, elimination rules, a separate confirmation panel and reproduction commands are in the [doubles study](../intelligence/doubles40/README.md).

The new Kingambit target yields 14 HP / 21 Atk / 31 Def Adamant with Chople Berry. It survives unboosted max-Attack Adamant Sneasler's noncritical Close Combat at full HP, while +1 Adamant exceeds the maximum legal physical bulk even with Chople. A separate damage implementation and 512 seeded battle positions exercise this distinction. Its complete-team comparison was 345–663 against 334–674 for the existing Jolly Lum build on the same tournament opponents. Replay import, human comparison, best-of-three adaptation and independently learned Battle AI policies remain open.

The final audit counted 261,336 completed games, including 1,008 primary and 1,120 confirmation games per finalist. Team 2 led the primary sample at 729–279. Its 775–345 confirmation record passed the 60% benchmark on these modeled opponents with a 95% roster-bootstrap interval of 63.4–75.0%. The primary and confirmation events were distinct from training. Actual tournament or ladder performance remains open.

## Open-sheet tournament lessons and Team 9 correction

Team 9 exposed a source-data defect in hypothetical team generation. An item's moves could be borrowed from another tournament set. The corrected item-specific profiles and matched [Ninetales experiment](../intelligence/doubles40/README.md) keep distinct versions of the search reproducible. The archived six remains the reference for its historical scores.

Two synthetic exercises translate tournament reasoning into mechanics checks. A maximum-Speed Jolly Choice Scarf Basculegion at 20 Atk / 14 Def / 32 Spe survives unboosted, noncritical Sucker Punch and terrain-boosted Grassy Glide from the specified max-Attack opponents at full HP. The independent calculator and 256 seeded positions agree on the distinct noncritical rolls. Run `node tailwind-study.cjs` from `intelligence/` for the response-conditioned, 512-game last-turn Tailwind experiment. Both actions start at the same seeded decision boundary. These exercises use modeled teams and do not reconstruct a tournament game.

The Assault Vest Heatran benchmark in `intelligence/heatran-role.cjs` enumerates speed and special attack trade-offs under guaranteed noncritical Earth Power survival. Against level-50 Modest 32-SpA Choice Specs Regidrago, Timid 11 HP / 3 SpA / 28 SpD / 24 Spe reaches 133 Speed and 153 SpA. The 148–176 HP range leaves at least 1 HP from 177. Specs, Life Orb and unboosted damage endpoints were checked against 128 simulator seeds each. Run `node heatran-role.cjs` from the package directory for the full frontiers.

## First task: a real, reproducible simulation substrate

1. Inspect upstream Pokémon Showdown simulator and verify the actual format IDs (candidate: gen9championsvgc2026regmd and gen9championsvgc2026regmdbo3), current support for Champions stat points, species, items, Mega Evolution and doubles rules. Inspect source and pin an exact upstream revision or package version; respect licenses. If no compatible build is available, document the missing features, fail closed, and do not silently substitute Scarlet/Violet mechanics. This uses a mechanics dependency, not an external battle AI.
2. Keep implementation under intelligence/ with its own tests and documented commands. Build an adapter for validateTeam, createBattle, observe(side), legalActions(side), step(jointActions), terminalResult, serialize/restore and seed management. Interface names may vary, but document contract. Test per-side observation against hidden-information leaks. Separate open-sheet information from unknown opponent stats and selected actions. Handle forced switch requests and battle completion. Simulator—not policy—resolves mechanics.
3. Create deterministic smoke and reference fixtures: bring-six/select-four, Mega timing/weather, damage and immunity, Protect, spread moves, speed/order/Tailwind/Trick Room, terrain, abilities/items (Focus Sash, White Herb, Unburden), forced switches, simultaneous KOs. Verify Champions-specific interactions against independent evidence where possible. Clearly distinguish upstream agreement, regression-only, and independent validation. Unknown mechanics remain unsupported.
4. Implement baseline random-legal and simple heuristic policies, independent from the simulator. Both players choose from their own observation, not future replay events. Run a small seeded batch of actual complete doubles battles, confirm deterministic reproduction and state isolation; report games completed, failed, draws, error reasons, exact engine revision, seeds and results. Do not present proxy results as engine results.
5. Add a research-only CI workflow or documented command, with bounded runtime, fail-on-test-error and output artifacts that exclude private data. Do not modify website release pipelines. Include regression tests and an honest status report. First milestone is reached only when the format is supported and actual complete battles execute.

## Next stages (only after P0 gates)

### Replay import / Battle Critic
- Local data import schema, retain event order, source ID, format, BO3 series/game index, open sheets and provenance. Deduplicate IDs. Keep singles separate, treat concessions/timeouts separately, use whole series/team splits to avoid leakage. Never claim replay reveals RNG seed, hidden stat allocation, intent, or moves prevented from executing.
- Counterfactual branches: sample plausible hidden states consistent with what was known at decision time; retain own available team/known stats, sample opponent response policies, vary moves/targets/switches/Mega timing, compare paired baseline and alternatives with common random seeds where valid. Both players adapt after a changed action. Report uncertainty, unsupported cases and alternative coverage. If a legal state cannot be reconstructed, label the case unsupported; do not invent a result.
- First target: 100 complete counterfactual games per eligible VGC replay (25 × 100 = up to 2,500). Track actual completed, skipped, errored and terminated counts. Do not treat 100 arbitrary variations as 100 independent estimates of a single policy. Good decisions can lose; distinguish RNG, reasonable reads, mechanical mistakes, and strategic errors. Never train directly on unvalidated flags.
- Seed tactical benchmarks from transcript #23: stop Trick Room via Taunt + Protect under stated assumptions; double Protect on final Trick Room turn where no bypass or profitable setup/switch; remove the remaining Trick Room setter before pursuing a tempting KO. Verify assumptions before using as fixtures.

### Team AI
- Generate legal variants autonomously: species/forms, moves, items, abilities, natures, stat point allocations, archetypes. Preserve player restrictions and legality. Use both usage-weighted benchmarks and diverse/unconventional opponents. Maintain a diverse candidate archive; meta does not constrain search. Validate exact Champions point rules; no old EV system substitutions.
- Begin with the historical six-slot candidate as one baseline, not a prescribed winning team. Freeze an opponent roster, reference policies and seed registry; report results per matchup. Use evolutionary search with explicit budgets and selection criteria. Proposed exploration: 40% established, 40% niche, 20% new concepts; tune based on evidence, not fixed requirements.
- Objective: >=60% wins against a defined held-out opponent population, with at least 1,000 completed held-out games per final evaluation, wins/losses/draws separately and confidence intervals. Prefer lower confidence bound >=60% as stronger evidence; if target is not reached, report actual result, not a fabricated success. Real ladder performance is separate.

### Battle AI / cooperative improvement
- Build stronger policies with tactical search over legal joint actions, candidate opponent responses, and state evaluation tied to win conditions, speed, risk and future board states. Use replay imitation only with correct information boundaries. Self-play with frozen older policies and external benchmark styles. Train and evaluate with independent seed/team/opponent sets.
- Add learning updates/checkpoints and compare new and old policies on paired evaluations. Freeze Team AI while Battle AI improves and vice versa. Keep policy, mechanics and data versions in each run. Prevent reward hacking (win/loss primary, no optimizing damage alone), overfitting and forgetting.
- A discovery is a testable hypothesis, not verified until replicated. No automatic deployment or player build changes. Preserve evidence and explainable trade-offs.

## Research and privacy

This repository is public. Do not commit raw/private replay logs, replay access tokens, names, chat logs, transcripts or training datasets from the user's archive without explicit permission. Put local input under intelligence/local-data/ and generated private outputs under intelligence/local-results/. Do not include them in workflow artifacts or logs. Use synthetic, licensed or explicitly approved redacted fixtures in Git. If local input is unavailable, build/test the adapter with legal synthetic teams and report the gap; do not block P0 on replay imports.

## Codex execution instructions

Start with the first task only. Inspect current tree and upstream availability, implement and test the smallest compatible engine adapter and runner, then report actual evidence and blockers. Use a separate worktree/branch based on research/intelligence-core. Preserve main, do not merge. Make progress within a bounded run; do not run endless simulations or claim targets achieved without actual output. If network is blocked, report the exact dependency and what setting or installation is required; do not bypass security controls. Keep docs/INTELLIGENCE_CODEX_HANDOFF.md current as implementation advances. Later stages depend on passing the engine gates above.
