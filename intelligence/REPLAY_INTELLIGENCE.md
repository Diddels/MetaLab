# Replay Intelligence v0.2

Public replay evaluation accepts percent HP. Other HP encodings are classified as unverified, and the parser discards their numeric payload. For known simulator fixtures, explicitly pass `{ synthetic: true }` to either replay entry point. Such traces retain exact HP, with synthetic provenance. Split logs are rejected in both modes.

The order gate excludes both sides of comparisons involving a Grass Pledge swamp while it persists. An unmodeled successful Skill Swap, Speed Swap, Power Split or Guard Split leaves later state unresolved. The current parser lacks the attribution and expiry needed to resume confidence after these changes.

## Interfaces

`parseReplay(bytes)` reads the original Showdown replay JSON for Champions M-D doubles or Battle Stadium Singles. It verifies the format and game type, hashes the exact input bytes, and keeps distinct `observed` protocol events and `derived` action state. BO3 game indices and series IDs come from the explicit Showdown room marker. Missing or conflicting markers remain unresolved. The output is versioned and local. It omits passwords, access tokens, player names and in-battle aliases, and retains canonical replay and series IDs for local linking.

Observed events carry source line and turn. They include registered open-sheet fields, active slots and forms, HP text units and colour, moves, visible damage and healing, items, abilities, status, stages, weather, terrain, Trick Room, Tailwind and other field or side conditions. Opening sheets disclose natures in this pinned Champions protocol and leave Stat Points unknown. Current battle state derived from a registered sheet is marked as such. Known Mega abilities drawn from the active-form catalogue carry a separate label. Unsupported persistent events invalidate later order evidence instead of silently assuming the previous state still applies.

`evaluateReplay(bytes)` generates constraints and records each exclusion reason. It keeps Singles in a separate cohort. Exact HP can constrain the active form’s maximum HP. A public HP percentage alone leaves maximum HP uncertain. The order gate requires recognized action brackets, an established active form, timing, item and ability, and known effective Speed modifiers. It supports tracked Speed stages, Tailwind and Trick Room in the verified subset, and keeps ties possible. Unmodeled priority, action-order effects, state changes between actions, and unknown modifiers produce unsupported rows. Incoming damage is separately classified. No hidden attacker allocation is substituted into the archive evaluation.

`estimateStatPoints` intersects observations on the same actor and active form. A caller can supply `alternatives: [{ id: 'hyp-1', observations: [...] }]` to represent coherent hidden-state hypotheses across turns. Shared observations apply to every hypothesis. The solver retains a candidate if one whole alternative is consistent, counts overlapping candidates once, and records alternative viability and skipped observations. Unknown or truncated searches retain uncertainty. The serialized estimate retains the shared and alternative queries needed to replay the calculation. An exact count describes only the supplied domain and hypotheses.

## Private replay evaluation

Run from `intelligence/` using the pinned dependencies. The command verifies each raw replay against the local manifest in the ZIP and prints aggregate counts and candidate-space changes. It never writes a raw log, player identifier, replay ID or series ID to stdout.

```powershell
python audit-replay-corpus.py 'C:/MetaLab/MetaLab-Codex-Handoff-2026-12-06.zip'
```

The audit verified 26 raw members and evaluated 25 VGC games while keeping the one singles game separate. The VGC parser retained 2,143 direct events, including all 454 executed moves. There were 24 linked BO3 games in 20 series, with zero duplicate game indices. The other VGC game is BO1. Both available archives reproduced the same aggregate results.

| Candidate evidence | Usable | Unsupported | Inconclusive |
| --- | ---: | ---: | ---: |
| Maximum HP | 0 | 0 | 646 |
| Incoming damage | 0 | 388 | 1 |
| Directional move order | 4 | 362 | 0 |
| **Total** | **4** | **750** | **647** |

Each cross-side action-order comparison contributes two directional candidates, one for each subject. The four usable directions came from two games. Each began with 136,663,185 legal allocations for its registered nature and eliminated zero. Their full-domain result is expected when the broad opponent Speed interval already permits every subject candidate. That observation does not establish a hidden spread. Linked raw game metadata was recoverable even though the previous normalized checkpoint omitted it.

All 646 living HP readings in the maximum-HP cohort were percentages. Of the 389 damage rows, 192 involved residual damage or lacked a clean single-hit link, 185 used an unsupported damage move, 11 lacked established context, and one eligible-looking hit still lacked attacker points. Test fixtures cover exact HP from real pinned simulator events, a synthetic known spread that remains feasible, same-turn Tailwind and Trick Room, overlapping alternate builds and ambiguous timing. None of the private replays has an independently confirmed hidden spread in this handoff. No real-world recovery accuracy is estimated.

The local suite passed 51 tests, including the 41 tests on merged PR #32. Smoke, league and evaluation runs reproduced 16 games, 792 traces and 856 evaluation outcomes, selections and trace hashes respectively. The prior engines and frozen inputs were retained.

## Replacement M-D evaluation

Keep the frozen Indigo League #9 results and label their conflict. The organizer’s format section lists M-D and its rules list M-C. The M-D validator checks submitted sets against the simulator format and cannot settle which rules governed the tournament. Exclude Indigo #9 from new clean M-D evaluation. [Organizer rules](https://play.limitlesstcg.com/tournament/6b0ae445ada8eea1c94d4ca6/details)

Friday Fight Night #84 is the first replacement candidate. The organizer publishes M-D open team sheets, BO3 Swiss and a BO3 top cut. It was outside the two training and two evaluation events in the archived 40-species study. MetaVGC Arena #6 has an organizer M-D announcement and a conflicting directory label. Hold that candidate out pending source reconciliation. [Friday Fight Night #84](https://play.limitlesstcg.com/tournament/6b0a89e0e0b5cca158bbf696/details) · [MetaVGC Arena #6](https://play.limitlesstcg.com/tournament/6b101d30ada8eea1c94d7699/details)

1. Establish durable research permission for the tournament snapshot and any secondary source. Verify the event rules and completion independently before admitting it.
2. Require the paired shared snapshot and validation report. Recompute the shared SHA-256, compare source digests and engine pins, and require M-D doubles and accepted validation. Keep each submitted item with its four moves and preserve the original unknown points. Begin with Friday #84. Add a second reviewed event only if more eligible unique rosters are needed.
3. Canonicalize all six species by pinned catalogue base identity and sort them into a roster signature. Reject exact signature overlap with every available training, tuning, previous evaluation and calibration roster and between accepted holdout rows. Keep forms, sets and placing attached to accepted original rows. Keep replay series together and reserve entire events from any later tuning.
4. Before observing any candidate scores, freeze 51 qualifying distinct replacements if coverage permits (six primary and 45 confirmation), to match the number of Indigo rosters in the frozen panels. Commit the selection policy, snapshot digest and review criteria. Report any shortfall and roster exclusions. Keep the new evaluation separate even though the non-Indigo historical results remain archived.

The public rules supported candidate screening. The research-permitted snapshot pair is still unavailable, so roster disjointness and the replacement panel are pending data validation.
