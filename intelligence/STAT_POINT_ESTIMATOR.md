# Replay Stat Point estimator

`estimateStatPoints` accepts a normalized observation set for one known active species or form in level-50 Champions M-D doubles. It returns compatible allocations and search coverage for the supplied hypotheses. The output is inferred evidence and has its own schema. Published tournament values, original replay observations and simulated outcomes keep their existing representations.

## Example

```js
const { FORMAT, estimateStatPoints } = require('./index.cjs');

const estimate = estimateStatPoints({
  schemaVersion: 1,
  format: FORMAT,
  source: { kind: 'synthetic', digest: '0'.repeat(64) },
  subject: { species: 'Garchomp', level: 50, natures: ['Jolly'] },
  observations: [{
    id: 'obs-1',
    kind: 'move-order',
    context: 'verified-same-order-bracket',
    priorities: [0, 0],
    subjectFirst: true,
    opponentEffectiveSpeed: [156, 156],
    trickRoom: false
  }]
}, { sampleLimit: 3 });

// estimate.statPointRanges.spe is [20, 32] because a tie at 156 is possible.
```

Use `showdown-replay`, `cartridge-replay` or `synthetic` for the source kind. The digest is the SHA-256 of the source bytes supplied by the caller. An optional `expectedSourceDigest` rejects disagreement with a caller-provided digest. Capture anonymous observation IDs as `obs-1`, `obs-2` and so on. The estimator accepts normalized observations in memory and has no access to the original source bytes.

The subject may specify canonical nature names and inclusive `statPointRanges` by stat. The default domain includes all 25 nature names and 0–32 points in each stat with at most 66 assigned. Counted candidates are nature-and-allocation pairs. Legality here covers point allocation and active-form eligibility for the format. Registered moves, abilities, items and the rest of the team still need full validation.

## Supported observations

| Kind | Required evidence |
| --- | --- |
| `raw-stat` | Unmodified stat for the known form, as `stat` and inclusive `range`. |
| `move-order` | `context: 'verified-same-order-bracket'`, equal `priorities`, `subjectFirst`, an inclusive `opponentEffectiveSpeed` interval before Trick Room inversion, and `trickRoom`. Optional `subjectSpeed: {stage, tailwind}` applies a known Speed stage and Tailwind, otherwise the subject's Speed is unmodified. Both actions must use the same ordering bracket with no other relative-order effects. Ties stay feasible. |
| `incoming-damage` | `context: 'verified-neutral-single-hit'`, a known non-battle-only form for both sides, Dragon Claw or Earth Power, a known `critical` flag, a fully specified `attacker`, known `defender` ability and item, and immediate `before` and `after` HP readings. The caller establishes the neutral state, including absence of stat stages, field/side modifiers, timing changes and HP survival or recovery effects other than the modeled held items. |
| `unsupported` | An observed event the caller cannot reduce to a supported constraint. |

Damage uses the independently pinned calculator for the rolls and the pinned simulator for the raw stats. `attacker` requires `species`, `nature`, `item`, `ability` and six `statPoints`. `defender` requires `item` and `ability`. An empty item string represents known absence, while `null` remains unknown. Version 1 accepts Rough Skin, Pressure, Flash Fire, Dragon’s Maw, Clear Body, Cursed Body and Armor Tail for supported species. It accepts Soft Sand, Choice Band, Choice Specs and Life Orb for the attacker, and Assault Vest and an intact Shuca Berry for the defender. The stat, item and ability hypotheses must hold at the moment of damage.

Use `{ unit: 'exact', value, max }` or `{ unit: 'showdown-percent', value }`. The Champions simulator floors percentages and gives a living Pokémon at least 1%. A zero reading means fainting. The estimator ignores optional colour hints, preserving every HP value consistent with the number. For a KO it clips the loss at the remaining HP. Cartridge damage and percent displays lack an independent calibration fixture and are unsupported in version 1.

Unresolved items, unknown order modifiers, unsupported Speed changes, multi-hit moves, spread damage and complex field effects stay unsupported. Caller-certified context is a hypothesis. The separate replay parser collects observable state. Optional `alternatives` allow up to 16 explicitly declared opponent hypotheses, each with its own coherent group of observations. Shared observations always apply, and a candidate is counted once if at least one complete alternative is compatible. An unresolved alternative prevents a precise count unless all candidates are already ruled out by supported evidence.

## Result and search limits

The search visits assignments only for points touched by supported constraints. It counts every legal completion of the other points with a budget table. `coverage.work` counts visited projected assignments. The default cap is 100,000, configurable with `maxWork` from 1 to 250,000. `sampleLimit` defaults to 0 and accepts up to 100. Samples are the first compatible witnesses found in deterministic search order.

- `compatible` means the complete search found at least one spread satisfying all supplied observations.
- `conflict` means the domain or the supported evidence rules out every candidate.
- `inconclusive` covers an empty input, a truncated search or a nonempty result under only the supported subset of observations.
- `unsupported` means none of the supplied observations contributes a supported constraint.

A truncated search returns no exact count or marginal ranges. Skipped observations yield a null feasible count unless supported evidence already proves conflict. Completed ranges under partial evidence are outer bounds. Each marginal endpoint is possible somewhere in the searched domain, and endpoints from different stats may be mutually exclusive. Copies of `source`, `domain`, `assumptions`, `observations` and the engine revisions retain the result's provenance.

## Reproduce a recorded estimate

Input schema 1 continues to reproduce PR #32 results with result schema 2. Input schema 2 enables alternative hypotheses and explicit stage or Tailwind modifiers, and returns result schema 3. Both retain the executable query in `reproduction.input` and effective search limits in `reproduction.options`. The query includes the expanded nature and point domains, observed numeric values and units, order conditions, and the explicit hidden-state hypotheses. An ignored input becomes an unsupported marker with its anonymous ID, original kind and a fixed reason. Skipped values do not affect the search, and arbitrary caller text is excluded from that marker.

The `queryDigest` is the SHA-256 of the UTF-8 JSON encoding of `reproduction` with object keys sorted recursively and array order preserved. To reproduce a result, use the same result schema and the recorded simulator and calculator revisions.

```js
const assert = require('node:assert/strict');
const { pins } = require('./dependencies.cjs');
const { estimateStatPoints } = require('./index.cjs');

assert.equal(saved.engineRevision, pins.showdown.revision);
assert.equal(saved.calculatorRevision, pins.calc.revision);
const { input, options } = saved.reproduction;
assert.deepEqual(estimateStatPoints(input, options), saved);
```

The original source digest still identifies the source bytes. Reproducing the calculation checks the recorded hypotheses and search, while verifying those hypotheses against a replay requires access to the original source. Earlier estimates containing IDs and digests alone require the original query to reproduce.

## Validation and remaining work

Run from `intelligence/` with the pinned dependencies available.

```sh
node --test --test-timeout=90000 test/*.test.cjs
node run.cjs --verify
node doubles40/replay-league.cjs
node doubles40/replay-sample.cjs
```

The last command requires the local historical evaluation ledger. The provenance revision adds two regressions to the previously passing 39-test suite. All 16 smoke games, 792 league traces and 856 evaluation sample games reproduced exactly. The smoke games had zero failures and zero draws. Local runs used Node 24.22.3 and the existing verified dependency pins.

Estimator regressions compare counts and ranges with an independent exhaustive oracle, test the 32/66 caps against the team validator, and use actual seeded simulator logs for exact and rounded Dragon Claw damage and exact Earth Power damage through Shuca Berry. They also cover possible ties, Trick Room, conflicting input, ambiguous observations, digest mismatch, nonmutation and a bounded search.

The local manifest matched the archive digest and all 54 archived members. The 26 raw games and normalized games agree on format, turn count and result. The raw sample has 24 BO3 games grouped by Showdown room links into 20 apparent series. The old normalized checkpoint lacks those identifiers and game indices. Preserve the checkpoint and use grouped series for a future parser and evaluation. Historical Indigo League #9 games keep their original ledger and have unresolved format eligibility. [Organizer rules](https://play.limitlesstcg.com/tournament/6b0ae445ada8eea1c94d4ca6/details)

The shared evidence contract passed synthetic checks for paired digests, unknown values, provenance and intact item/move packages. The live tournament artifacts are permission-dependent. Held-out replays with independently confirmed spreads, parser coverage, modifier coverage and cartridge accuracy remain open. No real-game spread recovery rate has been measured.
