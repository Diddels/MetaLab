# MetaLab v0.5 — release-candidate review (6 December 2026)

## Original vision and scope

Reconciled with the 4–5 December product discussions and docs/PRODUCT_QA_ROADMAP.md. MetaLab is a free-first, accessible competitive Pokémon Champions toolbox and intelligent teambuilder, in English, with a Doubles-first dark interface. Beginners get a simple guided workflow; advanced players can inspect data, calculations, source dates and assumptions within a few clicks. Accuracy before additional features. Players choose their goals and explicitly approve changes. Retain separate Damage Calculator and Build Optimizer, no stat locking, and no unsupported AI advice in those tools. Actual selected moves, typing and relevant conditions matter in Team Check. High-level tournament evidence first, ranked gameplay second; support unusual and meta strategies. Team AI and Battle AI research remain independently testable and separate from production until approved.

## Baseline reviewed

- Main: 28ae4a06b5eead820f39c62b32ccc88618cb845e, merged PR #28.
- Evidence QA: https://github.com/Diddels/MetaLab/actions/runs/47677786650 (success).
- Mechanics / browser QA: https://github.com/Diddels/MetaLab/actions/runs/47677786613 (success).
- Pages deployment: https://github.com/Diddels/MetaLab/actions/runs/47678015194. First attempt failed at deploy-pages: upload and REST artifact visibility succeeded but deploy-pages reported zero artifacts. Retried failed job; second attempt succeeded for the merged main SHA. This is a recurring deployment risk, not proof of a permanent fix.
- Research branch pinned for production legality QA: 091a4629d4c1cbb4948b1082bf451ed25b0eca18; strategy PR #21 remains separate/unmerged. Do not equate research simulations with production AI.
- Latest actual live QA: 7 events, 822 collected teams, 787 accepted competitive-evidence teams, 31 requires-review, 4 rule-conflict, 4,722 accepted member observations. Actual final Top 20: 137 accepted candidates / 140; 130 original reviewed references. 172 species in accepted-team statistics. No fully observed battle-ready teams established by this report. Accepted means at least one tested legal completion, not a reconstruction of actual hidden SP or all other hidden state.
- Pinned damage engine regression: Aerodactyl Rock Slide vs Mega Clefable 86–104 HP; Gholdengo Make It Rain vs Eternal Floette 179–213 HP, optimized 151–179 HP; independent search oracle for that scenario enumerated 1,086 feasible HP/SpD allocations, minimum 59 HP+SpD points. These are pinned-engine results, not independently captured cartridge results.
- Browser QA verified empty calculator, reset, changing items/natures, calculator/optimizer transfer, no unapproved team edits, shared competitive picker, source/format-specific usage, spotlight and mobile navigation. Historical archive and PokéBase tests use synthetic permission/export fixtures. Live QA confirms Limitless collection and compact summary preparation, not permission-enabled publication.

## Vision alignment and observations

| Area | Assessment | Note |
| --- | --- | --- |
| Team Builder | Aligned in direction | Six-slot guided selection, forms, items, ability, SP and moves. Competitive selection still requires local import. Too many optional paths can grow clutter. |
| Damage Calculator | Good regression coverage | Separate, empty start and explicit Calculate. Actual current item and nature affect results. Default role builds are editable hypothetical starting points. Independent cartridge and special-mechanics matrix remain incomplete. |
| Build Optimizer | Partially aligned | Single-objective search uses the shared engine; SP budget and nonmutation tested. Multi-benchmark search is role-template limited, item and nature search scope differs by objective. Not globally optimal. |
| Team Check | Partially aligned | Actual selected legal-in-catalogue moves, typing, weather/terrain and setup signals. Type coverage is not damage, Speed, ability immunity or turn-level matchup simulation. Heuristic synergy isn't demonstrated win probability. |
| Rankings / usage | Partially aligned | In-game sources are rank-only in current adapters; Showdown and tournament usage represent different populations. Seed list has 274 form rows, including catalogue entries: it is not a verified rank list. Grouped forms use the best-listed form's percentage, not total family usage. |
| Tournament references | Strong QA foundation, not live service | 7 reviewed events and paired validated evidence. Metadata discovery is bounded and candidates require review. Spotlight is curated unless publication gate opens. |
| Historical data / PokéBase | Infrastructure only | Local archive and local export importer tested with fixtures; no provisioned durable shared storage or approved PokéBase bulk export. Do not promote unknown SP or overlap sources. |
| AI | Deliberately separate | Website Team Check is rule-based. No integrated self-learning or real-player win-rate claim. Codex handoff pending, frozen evaluations must stay separate. |
| UX / accessibility | Partially tested | Real Chromium smoke at desktop and mobile, but no comprehensive visual/usability review, keyboard/screen-reader review, Firefox/Safari matrix or verified novice completion study. |
| Operations | Release risk | Midnight Dec 7 schedule configured; first scheduled run not yet observed. Deployment failed once on merged SHA, succeeded on retry. Node 20 action deprecation warnings remain. |

## Confirmed improvements in this release candidate

- Clarify watchlist order vs actual ranks; use same source-specific usage column in Stats and Builder. Preserve form labels and unavailable values.
- Label calculator default/template assumptions; format-specific historical loading no longer hardcodes Doubles for Singles.
- Guard applying optimizer results to a team member that has changed since the saved build was loaded; require reload/recalculation rather than overwriting newer edits.
- Reject a cached ranking board from the wrong regulation or season even when its inner source entry claims M9.
- Add browser regression scenarios for the above and offline Python fixtures for source scope, missing usage, stale-cache isolation, historical sample denominator. Run the existing full website QA workflows again on the candidate. Keep research pinned and avoid extra data publishing.

## Prioritized v0.5 gates after the review

P0: reliable deployment, verified first scheduled updates, truthful source/assumption display, current data permission, reproducible calculator/optimizer regressions. Recheck all actual candidate CI and deployed preview; review manually. Do not call a green CI result a completed production feature.
P1: integrated competitive workflow, actual damage and Speed benchmarks against published builds or clearly declared scenarios, evidence-backed moveset-aware matchup and synergy analysis, before/after comparison. Add accessible optional details without adding an AI chat inside the calculator. Respect selected Mega and battle state; no hidden assumptions.
P2: authorized durable history, PokéBase published-build enrichment, Codex handoff import with deduplication and separate held-out cohorts. Improve coverage and verify real SP when available. Gate public sharing on permission.
P3: advanced AI research integration only after independent evaluation, including failure and uncertainty reporting. Keep all existing tools free for now.

## Product decisions requested

1. Rankings: keep ladder popularity as the main Top 20 (even when only rank is supplied), with a separate tournament-usage leaderboard; or make tournament results the default? Recommendation: separate populations, keep ladder default.
2. Missing SP: retain fast labelled template scenarios in calculator, or require choosing a spread before every calculation against incomplete observed sets? Recommendation: explicit choices for competitive builds; editable template for ordinary calculator use, clearly labelled.
3. Integrated Builder workflow: add a compact per-slot competitive benchmark summary linking to existing Calculator/Optimizer/Team Check, or replace the step-by-step wizard with a single advanced screen? Recommendation: retain wizard and add optional benchmark summary.
4. v0.5 completion: ship stable toolbox and integrated evidence/benchmarks first, or wait until automatic public feed, permanent storage and live PokéBase authorization are available? Recommendation: distinguish beta release from data activation, do not claim blocked features are live.

Do not finalize v0.5 or expand AI scope before reviewing these decisions. No need to re-ask already agreed preferences (dark mode, beginner-friendly, separate tools, no stat locking, free-first).
