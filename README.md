# MetaLab — v0.5 release candidate · Pokémon Champions M-D

Free-first, unofficial competitive toolbox with a guided Team Builder, Stats, separate Damage Calculator and Build Optimizer, and moveset-aware Team Check. Default focus is VGC Doubles; selected tools also support Singles. Team AI and Battle AI are separate research projects, not live website features.

## Current state

- M-D / M-9 ranking sources, source-specific usage when supplied, and an explicitly labelled offline watchlist fallback.
- Six-slot team editing, forms, abilities, natures, items, moves and Champions Stat Points (0–32 per stat, 66 total).
- Pinned Champions damage engine, editable matchup inputs, explicit calculation and benchmark optimization. Assumptions are labelled; results are not cartridge-validated for every interaction.
- Rule-based Team Check and source-linked tournament spotlight.
- Shared tournament evidence and legality reports, manual competitive build import, local historical archive and authorized-export PokéBase importer. Automatic full-build and dynamic spotlight delivery remain disabled until the publication permission gate is approved. No permanent hosted archive or live PokéBase API yet.

See [v0.5 release review](docs/V0_5_RELEASE_AUDIT.md), [vision and QA](docs/PRODUCT_QA_ROADMAP.md), [competitive evidence](docs/COMPETITIVE_EVIDENCE.md) and [Codex handoff](docs/EVIDENCE_CODEX_HANDOFF.md).

## Hosting

GitHub Pages is published by `.github/workflows/metalab.yml`. Ranking and candidate discovery checks start December 7, 2026 at 00:00 CET, then 06:00, 12:00 and 18:00 CET (winter UTC schedule). The browser reads the hosted ranking board; the collector's frequency is distinct from provider publishing frequency. A missed run or failed source can leave cached data, and the UI reports source status. The verified M-9 ranking period ends January 6, 2027 at 02:00 UTC; M-D ends March 3, 2027 at 02:00 UTC. Verify new season metadata before changing guards.

## Local development and QA

Use Python 3.12 and Node 22 for local website checks (pinned research validator uses its documented Node version). Build the pinned browser engine with `bash build_damage_engine.sh`, then serve `site` via `python -m http.server 8000 --directory site`. Opening HTML alone does not run a background collector. User teams are saved locally per browser/origin; export a JSON backup before migrating.

Run `python tests/test_collectors.py`, `node tests/team-intelligence.test.cjs`, `node tests/competitive-evidence.test.cjs`, `node tests/discover-evidence.test.cjs` and the browser smoke test with the pinned Playwright toolchain from the CI workflow. The engine build runs damage/optimizer regressions. Live evidence QA uses documented sources and a pinned research validator; synthetic fixtures are not real tournament observations. Keep private replay data and permission correspondence outside the public repository.

## Sources and evidence boundaries

Champions Battle Data and MetaRoll report overlapping in-game ladder populations; rank-only data has no invented usage. The collector retains every supplied rank (the Top 20 view remains a presentation filter). When available, a separately labeled public rated Showdown M-D BO1 preview sample supplements exact base-form usage beside the in-game ranks. It is an unweighted, upload-biased snapshot of up to 50 recent games, requires at least 20 eligible complete games, and does not infer Mega usage, report unobserved species as zero, or substitute simulator rank for in-game rank. It uses the documented [Showdown replay API](https://github.com/smogon/pokemon-showdown-client/blob/master/WEB-API.md), with sequential requests spaced at least 1.1 seconds apart and immediate stop on access or rate-limit errors. Only normalized aggregate usage rows are retained; stale samples are not used in the supplemental column. The full standalone sample can be selected in Advanced sources. Live ranking QA checks the current API payload before release; a failed check must not be interpreted as verified coverage. Smogon simulator statistics and tournament samples are separate populations. Limitless supports the reviewed tournament collection; the older ranking adapter is provisional, not comprehensive. Pokémon Zone and PokéBase are preferred reference sources, not permission to scrape. Historic M-C or older item/move samples are labelled as such, never current M-D usage. Unknown published Stat Points stay unknown in the observed evidence. Links, API scope and permission requirements are documented in the competitive evidence and handoff files.
