# Team Intelligence v0.1

Keep the existing `createTeamSpace` generator and fixed `control-v3` and `pressure-v3` pilots as reference. The candidate uses three user-supplied, complete and stat-verified sheets. It retains observed items, abilities, moves, natures and Stat Points as a unit. It composes alternative legal sixes by preserving the paired core and filling two slots from the same existing pool. The three seeds are Heatran and Primarina with dual Speed modes, Floette and Tatsugiri setup, and Baxcalibur and Regieleki with Basculegion in reserve.

## Matched generator comparison

Both generators registered 18 candidates and received the same six synthetic screening opponents and budget. Six finalists per arm then played eight different composition-disjoint synthetic opponents, with the same seeds, both seats, same style schedule and unrestricted preview pilot. The synthetic opponents were frozen before any scores and excluded historical candidate compositions and the three source rosters. Indigo League data supplied zero opponents. The full 3,264-game ledger reproduced byte-for-byte.

| Stage | Baseline W–L | Guided W–L | Gain | Opponent-bootstrap 95% interval |
|---|---:|---:|---:|---:|
| Screening | 395–469 | 463–401 | +7.9 pp | +0.3 to +16.3 |
| Synthetic finalist holdout | 386–382 | 516–252 | +16.9 pp | +8.7 to +23.8 |

One of eight holdout opponents fell 6.25 pp. Best guided finalist e12 (Baxcalibur and Regieleki) recorded 106–22. Best reference finalist b17 recorded 85–43. Both arms had zero draws, failures and unsupported choices. The two generators can explore different species and coordinated builds; the experiment estimates the combined generator change. It cannot attribute the gain to a particular item, spread or synergy.

## Separate bring-four diagnostic

The guided generator registers two candidate bring-four modes for each of its sixes. The primary generator comparison used unrestricted preview. A separate diagnostic used the same six guided finalists and synthetic opponents with fresh seeds. It either allowed the fixed preview pilot to pick freely or restricted it to two plans with permutations within the lead and reserve pairs. The same seeded battle pilot ran after preview.

Unrestricted preview won 392–184. Planned preview won 424–152, a gain of 5.6 pp with an opponent-bootstrap interval of −3.5 to +14.6. Preview changed in 574 of 576 pairs. One opponent fell 19.4 pp, and the sample reused the now-inspected synthetic opponents. All 1,152 games completed. Keep unrestricted preview for the reference and test context-sensitive plan selection on new evidence.

## Authorized replacement panel intake

The [Friday Fight Night #84 organizer page](https://play.limitlesstcg.com/tournament/6b0a89e0e0b5cca158bbf696/details) currently displays Champions M-D, open team sheets and BO3. A cached version showed M-C, so retain a dated rules receipt and independently corroborate the regulation before admission. Indigo League #9 is excluded. No new provider roster was collected for this run.

`md-panel-intake.cjs` requires a confirmed private research permission receipt, rules evidence, raw authorized source digest, and legal sets with explicit verified or declared-model Stat Point provenance. It rejects duplicate series and compositions, prior research compositions supplied in the exclusion roster list, and the disputed Indigo source. The tool validates supplied receipts and records a frozen source digest. Source authorization and metadata corroboration require an independent review.

For intake, the local manifest has `schemaVersion: 1`, the simulator format ID, and an `events` array. Each event supplies `id`, `format`, `openSheets: true`, `bestOf: 3`, `regulationEvidence`, `sha256`, and `permission: {confirmed: true, scope: "private-research-evaluation", receipt}`. Each source file is named with the event ID and contains rows with `seriesId`, `team`, `statPointStatus` and `statPointBasis`. Pass a combined exclusion array containing all prior and active development rosters. The intake currently retains one comparison roster per unique series. A verified authorization and eligible roster delivery remain pending.

## Reproduction

Run from `intelligence/` with pinned dependencies. The screenshot data, frozen baseline profiles, historical roster archive and generated registration remain local research inputs. The primary registration's canonical digest is `aa6e25675e6aadd595a6914468a9d702120691c93f9a0fa351aeb114a18ee5ba`.

```sh
node team-intelligence-v01.cjs freeze /private/baseline-profiles.json /private/scouting-screenshot-sets.json /private/old-archive.json.gz /private/new-registration.json
node team-intelligence-v01.cjs run /private/new-registration.json /private/new-results.json
node team-preview-v01.cjs /private/new-registration.json /private/new-results.json /private/new-preview.json
node md-panel-intake.cjs /private/authorization.json /private/authorized-sources /private/excluded-rosters.json /private/md-panel.json
```
