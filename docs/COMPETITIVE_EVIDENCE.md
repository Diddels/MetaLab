# Preview 7 — competitive evidence and research register

## Approved product decisions (5 December 2026)

- Tournament results are the guideline for competitive builds; regular ladder play describes relevant threats and common alternatives.
- Collect every available team from a selected tournament, including lower placements and missing-sheet records. Use the actual top 20 placements of completed, standard-rule events as reference teams to evolve; never substitute rank 21 for a missing top-20 sheet. Provisional standings are not final reference teams.
- Keep historical regulation data separate and retain dated observations; never substitute older usage for M-D.
- Use evidence for items, abilities, natures, moves and genuinely published Stat Points. A calculated or estimated spread must be labeled separately, not attributed to the tournament player. In-game marginals must not be joined to fabricate a real set.
- Keep the interface unchanged until evidence QA is green. No arbitrary weighting or autonomous team changes.

## Sources reviewed / candidates (as of 2026-12-05)

| Source | Population and purpose | Decision |
| --- | --- | --- |
| [Official M-D rules](https://news.pokemon-home.com/en/page/878.html) | Regulation dates, roster and items | Primary rules reference. M-D Dec 2 02:00 UTC to Mar 3 02:00 UTC exclusive. |
| [Limitless developer API](https://docs.limitlesstcg.com/developer/tournaments) | Public tournament standings, available sheets, records | First collector; documented endpoints. Live Champions decklist schema confirmed: six-member arrays use name, ability, item, nature and attacks. |
| [M-D Kickoff Cup](https://play.limitlesstcg.com/tournament/6b0dab6ee0b5cca158bc0c77/details) | r/VGC practice tournament, standard M-D, BO3 OTS | Explicit event-ID override: provider format label M-C conflicts with organizer's M-D rules. Top cut was not yet populated in inspected standings. Keep provisional until final evidence. |
| [Pokemon Zone tournament index](https://www.pokemon-zone.com/champions/tournaments/) | Secondary display, largely Limitless online | Discovery/cross-check only; don't double-count. User-supplied M-B kickoff page is historical, not M-D. |
| [Showdown Tier M-D](https://showdowntier.com/formats/dmd/index.html) / [terms](https://showdowntier.com/terms-of-service.html) | Public replay sample, rating and matchup analysis | Research reference only; permission required before automated copying/redistribution. Dec 4 snapshot analyzed 39,852 games. |
| [MetaRoll documented API](https://metaroll.app/api/v1/docs) | In-game ranked Doubles, items, moves, abilities, nature and SP distributions | First ladder evidence adapter. Provider permits reuse with attribution and caching. One all.json request per run. Natures and spreads are separate marginals. |
| [Champions Battle Data](https://championsbattledata.com/api_guide) | Same in-game ranked population as MetaRoll | Existing ranking/scouting source; don't count twice. API rules apply. |
| [Showdown replay API](https://github.com/smogon/pokemon-showdown-client/blob/master/WEB-API.md) | Public replay sample (BO1/BO3 distinct) | Candidate independent collector; verify exact format IDs, ratings, deduplication, sampling and access before implementation. |
| [Smogon monthly stats](https://www.smogon.com/stats/) | Simulator population, paired nature/SP where published | M-D-only ingestion when published; do not relabel November M-C stats. |
| [Pikalytics](https://www.pikalytics.com/tournaments), [Suckerpunch](https://suckerpunch.gg/teams/events/), [PokemonHelper](https://www.pokemonhelper.com/en/tournaments), [TrainerOps](https://trainerops.app/en/tournaments) | Event discovery and cross-checks | Secondary; check upstream event IDs, permissions and rule eligibility before importing. |
| [Project Red data](https://github.com/jamesrcode/project-red-data), [MetaPulse](https://www.smogon.com/forums/threads/desktop-mobile-metapulse-champions-vgc-usage-stats-from-showdown-replays-reg-m-d-updated-every-10-min.3790120/) | Public simulator replay derivatives | Investigate methodology/licence and distinguish estimated spreads; not independent of overlapping replay sources. |
| [VGC History data](https://vgchistory.com/data), [Limitless VGC](https://limitlessvgc.com/) | Official/event archives | Candidate for future official competitive reference datasets; verify availability, coverage and reuse terms. |

Research is iterative, not a claim to have indexed every webpage. Record newly discovered sources with URL, population, access terms, scope, date and overlap before adding an adapter.

## Implementation and operation

- scripts/evidence-catalogue.cjs reuses the existing site catalogue for validation, pending catalogue extraction.
- scripts/competitive-evidence.cjs normalizes public team sheets, keeps missing data null, records legality issues, distinguishes an equipped Mega Stone from an observed Mega evolution, and creates a per-species benchmark index with separate final Top 20, other final, provisional and ladder marginal buckets.
- scripts/collect-evidence.cjs collects individually reviewed events via documented API; optional --discover searches a bounded set of recent M-D format listings. Other conflicting-format events require explicit verification. This is not yet a comprehensive event collector.
- Run node tests/competitive-evidence.test.cjs for offline regression fixtures. Run node scripts/collect-evidence.cjs --out=evidence-qa/M-D for a live snapshot, or add --discover for bounded discovery. GitHub Actions runs offline QA and a live reviewed-event/MetaRoll check. Snapshots are timestamped, retained for 30 days as workflow artifacts, and not deployed to Pages. Artifact visibility follows repository permissions.
- The collector recognizes explicit Stat Point units only. Unlabelled EV fields are not assumed to be SP; review actual API schema before mapping them. Unknown source fields and incomplete or questionable sets do not become training references.
- The live check fails if no validated final reference teams or no current ladder evidence is obtained. A provider refusal is recorded separately, not treated as an empty event. A green fixture check is not sufficient to assert live integration.

## Preview 7 follow-up: shared contract and discrepancy audit

The December 6 live run collected 344 sheets from three completed events, with 315 catalogue-validated teams and 56 of 60 actual Top 20 placements eligible. MetaRoll returned 288 recognized entries; kickoff remained unavailable. Reference: https://github.com/Diddels/MetaLab/actions/runs/47663950256. Catalogue validation is narrower than complete game legality.

The follow-up produces two QA artifacts: a dated `*-shared.json` (kind metalab-competitive-evidence, schemaVersion 1) and a dated `*-audit.json`. This replaces the earlier internal snapshot artifact; the original in-memory collector contract is unchanged. The shared file retains every source row, including quarantined or missing teams, with event ID, date, placement, source row ordinal, reference eligibility and joint member builds. Row ordinal is local to the dated snapshot, not a persistent player identity. Player IDs are omitted from this export, not a guarantee of anonymity. A SHA-256 digest covers the JSON body without contentDigest. The consumer must select only catalogue-validated rows with reference=true for Top 20 reference use; quarantined rows are never build recommendations. Ladder marginals stay separate. No modeled SP is imported. Both website and research consumers can use the format once their adapters have passed QA. Neither consumer is wired to it yet.

The audit groups discrepancies by exact affected species, submitted ability, expected starting and possible Mega abilities, moves, item and event where relevant. It is an investigation queue, not proof that a tournament submission is illegal. Issue occurrences may overlap within a team. Review top-20 exclusions first; any catalogue correction requires independent mechanics evidence and a regression fixture. No catalogue checks have been relaxed. No new historical storage, scheduling, redistribution or deployment is enabled.

## Remaining release blockers / decisions

- Inspect real provider payloads, resolve unknown source forms and team schemas, verify final-event status independently and validate sample counts against primary pages.
- Confirm criteria for standard tournament eligibility and event size/quality before pooling reference teams across many events.
- Confirm durable historical storage and permitted redistribution before adding scheduled evidence collection to the existing six-hour Pages updater. Current workflow artifacts are temporary, not a permanent archive.
- Independent in-game damage validation continues under Preview 6 QA. No simulator, automated evolution, numerical quality ranking, or UI integration is included here.


## Preview 8 — competitive build integration (local preview)

The approved UI offers individual published builds, highest-placement reviewed references first, and explicit choices for missing Stat Points in all three tools. It deliberately does not publish an automatically refreshed competitive data feed: redistribution permission, long-term storage and release scheduling are still unresolved. To test, download the latest successful `competitive-evidence-qa` workflow artifact from GitHub Actions, extract it, and select the dated matching `*-shared.json` and `*-validation.json` files in Load competitive build → Load validated evidence files. Do not select the audit file. No account data or uploads to a server are involved; the imported data is held in memory until reload. Files are locally user-selected and their checksum/sourceDigest pairing is checked, not cryptographically authenticated. Use only a trusted QA artifact.

- Team Builder: select a Pokémon, open its edit wizard, click Load competitive build. Select a source sheet and resolve missing fields; Use this build explicitly replaces that slot, checks duplicate species/item, and opens Review. Saved notes retain source and assumptions as an editable baseline.
- Damage Calculator and Build Optimizer: select a Pokémon (or browse all builds from an empty combatant), open the same picker, choose a source sheet, fill any missing ability/points and apply to the calculator. Results reset; the saved team does not change. Mega calculations assume the selected Mega form is active. The optimizer can subsequently refine the chosen spread.
- A source with unknown starting ability requires an explicit user assumption. Unknown Stat Points require either manual six-stat input or an explicitly estimated role template; there is no silent zero-point or guessed spread in a loaded build. Published SP are retained unchanged. Notes distinguish source and assumptions; subsequent edits are custom rather than a verified copy of the sheet.
- Only completed M-D Doubles rows accepted by the paired pinned validator are selectable. Original reviewed Top 20 references appear first; newly eligible candidates are labeled separately. Other accepted placements may be inspected. Placement describes the result of the entire team, not the isolated set's quality, win rate, or recommendation for every matchup. No automatic AI recommendations, learner or data publication.
- QA: reader fixtures, actual live accepted-member materialization, browser import in all three tools, source integrity, legal points, explicit estimates and no unauthorized team mutation. No production data integration or deployment is claimed until reviewed. The existing six-hour ranking updater is unchanged.
