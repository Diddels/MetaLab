# Board Awareness v0.1 research results

7 December 2026

## Decision

Keep `control-v3` as the Battle AI baseline. Board Awareness v0.1 improved the modeled aggregate on both registered panels but repeated material regressions in the Fake Out and Basculegion scenarios. The synthetic holdout reached 250 wins in 500 games. A new series- and roster-disjoint real evidence panel remains pending. The Team AI uses its existing code and fixtures.

## Registration and repeatability

The baseline and the experimental policy share the same fixed preview and legal adapter. The frozen manifest pins Showdown at `7aa073fb2e466ad984fa24619312f87e42543a46`, hashes the mechanics, baseline files and experiment, and freezes the modes and seeds. Baseline `control-v3` was evaluated against both `control-v3` and `pressure-v3`. An empty feature set copied the baseline’s outcomes and traces in 56 out of 56 matched starts, with 29 wins and 27 losses per arm. The engine code and baseline policy files match the protocol branch.

Each comparison used 250 fixed starts, both seats, a fixed opponent per start, and two policies, for 1,000 attempted games. The held-out panel uses different seed keys and a different selected reserve on each side. Its 13 distinct registered compositions are disjoint from the 13 development registrations. It shares the seven synthetic scenario motifs and is a check on modeled generalization across these variations. Players receive their own observations and legal actions. The runner restores the complete checkpoint before each arm, verifies exact serialization, and keeps the seed and both policy streams in the ledger. An action can change the subsequent mechanics RNG stream.

The four features were isolated before running the combined variant. The experimental policy reranks legal joint actions around the unchanged baseline, using observable partner exposure, reserves and Trick Room timing, Speed bounds, and denial. It makes no exact hidden damage predictions or terminal rollouts at decision time. All actual ordering, damage and choice resolution used the pinned engine.

## Simulated policy comparisons

| Panel and feature | Baseline W–L | Candidate W–L | Difference | Seed bootstrap 95% interval |
| --- | ---: | ---: | ---: | ---: |
| Development, partner safety | 268–232 | 292–208 | +4.8 pp | +1.8 to +7.6 pp |
| Development, position and room reset | 268–232 | 268–232 | 0.0 pp | 0.0 to 0.0 pp |
| Development, Speed control | 268–232 | 262–238 | −1.2 pp | −3.2 to +0.8 pp |
| Development, target denial | 268–232 | 266–234 | −0.4 pp | −2.0 to +1.2 pp |
| Development, combined | 268–232 | 288–212 | +4.0 pp | +0.6 to +7.6 pp |
| Synthetic holdout, combined | 219–281 | 250–250 | +6.2 pp | +2.4 to +10.0 pp |

All 6,000 primary attempts completed. Each arm had 500 completed games and zero draws, failures or unsupported decisions. The all-attempt and completed-game win rates are identical. The combined development rates were 53.6% and 57.6%, and the held-out rates were 43.8% and 50.0%. The intervals resample paired seeds by scenario and do not estimate uncertainty across tournament rosters.

| Scenario | Development baseline → candidate wins | Synthetic holdout baseline → candidate wins | Per-arm denominator |
| --- | ---: | ---: | ---: |
| TR-01 initial room | 60 → 62 | 2 → 40 | 72 |
| TR-02 room reset | 51 → 53 | 33 → 33 | 72 |
| SPD-01 snow and dynamic order | 56 → 54 | 61 → 70 | 72 |
| SPD-02 Veil and critical damage | 28 → 28 | 16 → 14 | 72 |
| TGT-01 Fake Out target | 6 → 4 | 16 → 6 | 72 |
| TGT-02 terrain and targeting | 45 → 70 | 67 → 70 | 70 |
| ROLE-01 Basculegion timing | 22 → 17 | 24 → 17 | 70 |

Partner safety was the strongest ablation. The position and room-reset rule produced byte-identical traces in all 500 development starts per arm, so this panel gives no evidence that the rule improves choices. The combined gain was concentrated in TGT-02 in development and TR-01 in the synthetic holdout. The held-out combined gain was 14 wins against `control-v3` and 17 against `pressure-v3`.

In TGT-01 the combined policy changed all 72 opening choices on each panel from Incineroar’s Flare Blitz into Whimsicott to Fake Out into Whimsicott. Espathra still selected Dazzling Gleam. Stopping Tailwind did not account for the difference between chipping and removing the setter or for Charizard’s response. The change cost 2 development wins and 10 holdout wins. ROLE-01 lost 5 and 7 wins respectively. Those regressions fail the promotion gate.

## Controlled interventions

All 272 forced opening paths completed under the fixed continuation policies, with 96 wins, 176 losses, zero draws, zero failures and zero unsupported decisions. Cells below show wins out of games and pool the stated replies. These are small, conditional branches with synthetic spreads.

| Scenario | Forced opening results | Mechanical check |
| --- | --- | --- |
| TR-01 | Deny 6/8. Pivot pressure, preserve, allow pivot and priority 0/8 each. | Taunt denied room in 8/8. Armor Tail blocked opposing priority. U-turn entered Camerupt before room. |
| TR-02 | Deny 4/8. Pressure attacker and preserve 0/8 each. | First room expired, and reset worked with Primarina and without Camerupt. Denial stopped the reset in 8/8. |
| SPD-01 | Veil 7/16, Protect 1/16, attack 2/16. | Tailwind changed the attack order. Protect could save the setter while Regieleki fainted before its intended action. |
| SPD-02 | Veil 7/8, Spikes 2/8. | Separate mechanics probe reproduced 128 starts per arm, noncritical 90–106 versus 135–159 damage, and all six critical hits KO’d Froslass in each branch. |
| TGT-01 | Setter 3/16, partner 3/16, pressure 1/16. | Protect blocked Fake Out on Charizard; targeting Whimsicott could deny Tailwind while leaving Espathra exposed. |
| TGT-02 | Switch-slot target 9/16, alternate target 9/16, spread 12/16. | Indeedee switch caused Ghost immunity. Grassy Terrain restored priority access and spread bypassed Follow Me. |
| ROLE-01 | Liquidation, Last Respects and Aqua Jet each 10/16. | Early and late branches expose a change to Last Respects after a faint and Aqua Jet acting in its priority bracket. |

Before registration, the validator rejected a duplicate item and two items absent from this Champions catalogue. The test pass also caught a wrong reserve index and revealed a Heat Wave miss and a partner faint before its intended Electroweb. The fixture and assertions were corrected before starting the registered runs.

## Associated Replay Intelligence review

PR #33 was updated separately to require a BO3 room link and game number in the same marker, reject conflicting game-type markers, and exclude Pledge order from Speed evidence. Its 53 tests passed. The private 25-VGC-game aggregate reproduced unchanged after the fixes. [PR #33](https://github.com/Diddels/MetaLab/pull/33) · [Repair CI](https://github.com/Diddels/MetaLab/actions/runs/47878072969)

## Reproduce and inspect

From `intelligence/` with the pinned dependencies installed.

```powershell
node --test --test-timeout=90000 test/*.test.cjs
node run.cjs --verify
node doubles40/replay-league.cjs
node doubles40/replay-sample.cjs
node scouting-runner.cjs baseline-repeat local-results/scouting-v01-registered
node scouting-runner.cjs interventions local-results/scouting-v01-registered
foreach ($mode in @('partner','position','speed','denial','combined','holdout')) {
  node scouting-runner.cjs $mode local-results/scouting-v01-registered
}
```

The historical checks reproduced 16 smoke games, 792 league traces, and 856 independent evaluation sample games. The last historical command requires the local frozen evaluation inputs. Each registered comparison writes a new ledger with per-game failure or outcome, checkpoints, action choices and trace hashes. Complete repeat ledgers were byte-identical for combined development and synthetic holdout. SHA-256 values were `ed59413f81575895b6f391772aff342310c25a805c795bf2394cf59c0100a5c4` and `bc5fb2d0b00d57f5d5243b85f3fd71e2b94730e14983cf69d79b62a9b4db2b23`.

The decision model leaves several effects unresolved, including conditional Speed abilities, some item and form transitions, unknown moves and HP, dynamic damage probabilities, and second-turn opponent intent. The test simulator handled the legal moves chosen here. No authoritative replay reconstruction, BO3 match orchestration, human-ladder win rate, or Team AI improvement was measured.

Prioritize a partner-safety follow-up with the two repeated regressions pinned as explicit gates. Replace the blanket setter reward with a comparison against removing the setter and the likely accompanying attack. Add coverage that exercises the room-reset feature, since the current ablation never changes a choice in this panel. Test a new frozen roster and series cohort before promoting either policy.
