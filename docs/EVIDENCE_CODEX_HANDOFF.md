# Codex handoff — shared tournament evidence validation (2026-12-06)

Website PR #22 now generates a versioned shared evidence snapshot plus a separate multi-level legality comparison. The website CI invokes the exact existing research adapter at research commit 091a4629d4c1cbb4948b1082bf451ed25b0eca18, with Showdown pinned to 7aa073fb2e466ad984fa24619312f87e42543a46. No copy of the mechanics implementation or change to the research branch is needed.

## Contract for future research consumers

- Read a dated *-shared.json artifact (kind metalab-competitive-evidence, schemaVersion 1) and its matching *-validation.json (kind metalab-evidence-validation, schemaVersion 1). Validate that sourceDigest equals contentDigest and recompute the SHA-256 over JSON.stringify of the original shared body without contentDigest. Event ID plus row ordinal identifies a sheet within that snapshot, not an enduring player identity.
- Preserve the exact submitted item and four moves as a package; never form synthetic observations from independent marginals.
- Cross-check results retain both submittedAbility and startingAbility. A post-Mega-only ability does not establish a starting ability. Unknown starting abilities and points remain null. The legality probe tries supported starting ability candidates and zero points only as a witness to possible legality. Those hypothetical values never enter the observed builds or become recommended simulation inputs.
- Validation levels: battle-ready (known points and starting abilities, no unresolved catalogue issues, passes pinned engine; gender and other unrecorded conditions still not observed), competitive-evidence (at least one tested legal completion, no unresolved catalogue issue apart from explicitly identified Mega-only ability; missing ability/points), requires-review (unresolved issue or untestable/inconclusive/disagreement), rule-conflict (both validators support a duplicate-item rule conflict). A conflict is a statement about the sheet, not player conduct.
- referenceCandidate is restricted to actual final Top 20 and the two accepted levels. Original reference flags are unchanged; do not silently expand the training set until reviewed. A battle model using unknown values must declare and vary its assumptions and preserve snapshot provenance.
- No direct deployment. Existing historical experiments remain pinned and reproducible; do not replace their opponent fields or claim new results without rerunning the applicable tests.

## Review requested of Codex

Review PR #22 and scripts/validate-evidence.cjs against the research validator contract. Identify engine/catalogue disagreement patterns, particularly post-Mega ability entries, gender/form-specific abilities, moves in other languages, and any hidden-SP assumptions. Propose tests for these cases; do not loosen validation to meet a coverage target. If a translation or catalogue defect is confirmed, preserve original data, cite the source, add a regression, and report effect on the four excluded Top 20 sheets. Coordinate future research ingestion through the shared contract rather than independently collecting a conflicting second version of the same observations. Keep research and live website release gates separate.


## Complete tournament and replay handoff — Dec 6, 2026

Product request: maintain one shared M-D tournament evidence inventory for the website, Team AI and Battle AI. Backfill earlier M-D events from the official regulation start (2026-12-02T02:00:00Z) and discover new events on the six-hour schedule. Cover all available entrant sheets, not only winners and Top 20. Prioritize Top 20 from completed reviewed standard events as reference teams; keep the other rows for matchup evaluation and coverage. Do not mix in M-C or earlier regulations. Retain source IDs, dates, source links, match format (BO1/BO3, Swiss/top cut), final status and basis for that status, actual placement/record, coverage, snapshot and validator digests. Preserve incomplete rows and unresolved conflicts. A date and a title mentioning M-D are not sufficient if organizer rules conflict.

For the requested local handoff ZIP, include every available normalized tournament snapshot, replay and extracted observable battle event, source/permission manifest, paired validation reports, versioned schema and import instructions, plus a manifest of missing files. Keep original provider observations, derived features, hypothetical hidden-state models, simulated results and educational annotations in separate directories and namespaces. Include old and new M-D evidence, both complete and partial. Deduplicate tournaments by provider + event ID; treat refreshed standings as versions, not additional entrants. Source row ordinal is only meaningful within the same dated snapshot; identical sixes registered by distinct entrants are not necessarily duplicates. Deduplicate replay IDs and series/game IDs; preserve game sequence and grouped train/evaluation splits. Do not infer hidden choices, points or player intent. Retain the source cohort and whether it was previously used for training or held-out evaluation. All raw/private inputs and large research files remain local; no private replay content or bulk provider mirror is to be committed to this public repository. Respect redistribution and storage terms.

The new source-reviewed events are:
- MetaVGC Arena #6 (114 participants): https://play.limitlesstcg.com/tournament/6b101d30ada8eea1c94d7699/details — organizer specifies M-D, BO1 Swiss and BO3 playoffs despite M-C directory label.
- Friday Fight Night #84 (176 participants): https://play.limitlesstcg.com/tournament/6b0a89e0e0b5cca158bbf696/details — organizer specifies M-D open sheets and BO3 Swiss/top cut.
- Sitrus-Series #85 (150 participants): https://play.limitlesstcg.com/tournament/6aff0e979c256f7bbd23ff05/details — title identifies Champions MD, open sheets and BO3; organizer links the Champions rules.
- London Corviknights #24 (38 participants): https://play.limitlesstcg.com/tournament/6ad7442e8a8383117e3efee1/details — organizer explicitly specifies Champions M-D open sheets and BO3 Swiss despite M-C directory label.
- Completion and participant counts: https://play.limitlesstcg.com/tournaments/completed?game=VGC&page=1 and https://play.limitlesstcg.com/tournaments/completed?game=VGC&page=2, inspected Dec 6. The public editorial panel uses these source facts, not a bulk copy of sheets.
- IMPORTANT: Indigo League #9 (60 participants), https://play.limitlesstcg.com/tournament/6b0ae445ada8eea1c94d4ca6/details, contains both M-D and M-C in organizer rules. It is not approved for shared observed evidence until the organizer clarifies. Codex previously used it in the doubles study; preserve those published experiments but label the eligibility uncertainty, do not claim clean M-D evaluation, and propose a replacement independent evaluation panel. Re-check actual source files, not just this document.

The site may show a curated spotlight, winner/record and small source-linked event statistics, independently of the disabled full-build publication gate. Expand into a versioned event-summary feed only after permission and validation review. This is separate from the latest ladder rankings. New evidence collector coverage and independent legality results must be confirmed by CI before claiming these additional sheets are usable. The website and both research agents should consume the same verified snapshot, not scrape competing copies or silently replace archived experiments.


## Preferred additional reference sources (user decision)

- Pokémon Zone tournament pages: https://www.pokemon-zone.com/champions/tournaments/ — primary editorial reference for event results, usage, cores, and trends. Terms https://www.pokemon-zone.com/terms/ explicitly prohibit automated access; do not write or run a scraper without express authorization. Link to the pages and cross-check through authorized sources.
- PokéBase tournaments: https://pokebase.app/pokemon-champions/tournaments — primary reference for published builds, moves, items, natures and Stat Points. No documented reusable bulk export/API permission was established in this review. Seek permission for authorized import, caching, AI research and possible commercial use. Public team sheets usually do not include points; PokéBase also has user-published builds and featured-team summaries. Do not equate aggregate point recommendations or calculator defaults with exact tournament allocations. Preserve the observed source, unit (Champions SP), regulation, sample denominator, and whether a spread is published, modeled, or unknown.
- Both websites report the same Limitless events in many cases. Match the upstream Limitless event ID rather than treating PokéBase's distinct event IDs or Pokémon Zone slugs as extra entrants. For the two featured tournaments, see the sourcePages mapping in site/tournament-spotlight.js. Do not sum overlapping provider counts.
- Authorized underlying Limitless API collection and the paired shared/validation contract remain the current machine-readable path. `node scripts/track-evidence.cjs OUT.json SNAPSHOT-shared.json [...]` generates local/QA statistics for each latest unique completed event and an aggregate, with separate reviewed Top 20 distributions. Includes species usage, form, items, moves, nature, starting ability, explicitly published SP, and joint packages. Denominators are accepted teams or members with known fields, not every entrant or the ranked ladder. Retain the original dated snapshots separately for future longitudinal work. Report partial coverage and missing points. This report is not a permanent archive or public feed.
- Include this tracking report and the original source-linked inputs in the complete local handoff package when authorized. Never export private replay files to public GitHub. Do not train on a mixture of simulated and real observations without provenance and separate evaluation cohorts.


## Preview 8.4 — spotlight rotation, archive, and PokéBase intake

The Pages workflow can now derive a compact, checksummed tournament summary from its fully validated competitive feed. It stages that summary only when the existing publication permission gate is open. The Stats panel requests the same-origin summary and selects the two most recent reviewed large events (100+ entrants, or the latest available reviewed events when fewer qualify). Usage in the dynamic panel is among accepted teams, explicitly not all entrants or the ranked ladder. Existing source-reviewed editorial cards remain the fallback when the feed is absent, expired, forbidden, or corrupt. A transient outage retains the last valid session summary with its timestamp; a removed/forbidden feed clears it. Winners' public names only carry over from matching editorial records, and winning compositions are shown only when the sole first-place sheet was accepted. This does not auto-approve unreviewed tournaments, and the publication policy remains disabled.

### Persistent local archive

Use a persistent private folder **outside the GitHub checkout**, on a filesystem that supports hard links. The archive is append-only, with separate immutable content-addressed records for paired shared/validation snapshots and permission receipts. Identical pairs are a no-op, later observations are separate historical versions, and modified files fail integrity checks. Statistics select the latest unique event snapshots rather than counting repeated standings as new entrants. The archive records partial and quarantined observations too; accepted statistics remain separate. This is a local storage foundation, not a provisioned hosted database, backup service, or automatic remote writer. Protect the directory, maintain backups and obey the providers' retention/deletion terms.

```sh
node scripts/archive-evidence.cjs add ARCHIVE_DIR SNAPSHOT-shared.json SNAPSHOT-validation.json PERMISSION.json
node scripts/archive-evidence.cjs index ARCHIVE_DIR
node scripts/archive-evidence.cjs stats ARCHIVE_DIR OUTSIDE_REPO_STATS.json
```

The local permission file uses schemaVersion 1, source "Limitless", localStorageConfirmed and researchUseConfirmed (both true only after actual confirmation), and a permissionReference. If the original paired shared snapshot includes MetaRoll ladder data, include a separate permission record for source "MetaRoll" in additionalSources. No example or test grants permission. Never commit permission correspondence or credentials. Automated long-term remote storage is pending an approved location, access control, and retention policy.

### PokéBase local import contract

The public tournament listing at https://pokebase.app/pokemon-champions/tournaments supplies useful event and build references; an authorized machine-readable export interface has not been verified. Do not scrape it or invent undocumented endpoints. Once we have permission and a supplied export, normalize its contents to our own schema, **not an asserted native PokéBase API**:

- Envelope: schemaVersion 1, kind "metalab-pokebase-export", source "PokéBase", regulation "M-D", format "Doubles", retrievedAt, records.
- Records: recordId, sourceURL (HTTPS PokéBase Champions page), observationType ("published-build" or "tournament-member"), species, item, ability, nature, four moves, spreadStatus ("published" or "unknown"), statPointUnit ("champions-sp" for known points), statPoints (six explicitly published values in HP/Atk/Def/SpA/SpD/Spe order or named stats; null for unknown).
- For tournament-member only, target contains the upstream Limitless eventId, exact archived sourceDigest, row, member (1–6), and matchEvidence describing verified identity. Set similarity alone is not evidence that the spread belongs to the same tournament entrant.
- Independent builds remain separate from tournament populations; modeled spreads, ambiguous EV units, incomplete/unsupported sets, conflicting moves and duplicate targets do not qualify. Preserve unsupported inputs separately pending review.

```sh
node scripts/import-pokebase-evidence.cjs ARCHIVE_DIR LOCAL_EXPORT.json PERMISSION.json
```

The permission record uses source "PokéBase" and the same explicit local storage/research authorization fields. Import produces immutable local supplements and proposed exact-match review results, not changes to original tournament observations. Confirm source identity and revalidate the complete six with the pinned engine before any promotion. No automatically merged spread, no fabricated points, no website publication and no new counted entrant. Both AIs should consume approved, provenance-preserving data and keep their original evaluation splits frozen.

QA uses clearly synthetic permission records and export fixtures. Live QA derives the summary from the existing authorized collection path; no live PokéBase collection or real permission-enabled deployment is claimed.
