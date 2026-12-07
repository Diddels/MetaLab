# Board Awareness v0.2

The reference policy remains `control-v3`. This study uses synthetic bring-six, choose-four board positions and the pinned M-D simulator. The panel is composition-disjoint from both Board Awareness v0.1 panels. Each registered comparison has 250 fixed starts, two seats and two policies, with fixed opponent per start. All attempts below completed. The paired intervals bootstrap seeds within the registered scenarios.

| Candidate | Reference W–L | Candidate W–L | Difference | Paired 95% interval |
|---|---:|---:|---:|---:|
| v0.1 partner safety | 260–240 | 212–288 | −9.6 pp | −14.4 to −4.8 |
| Residual survival guard | 260–240 | 212–288 | −9.6 pp | −14.4 to −4.8 |
| Future position and room reset | 260–240 | 202–298 | −11.6 pp | −15.2 to −7.6 |
| Target denial guard | 260–240 | 260–240 | 0.0 pp | 0.0 to 0.0 |
| Combined | 260–240 | 208–292 | −10.4 pp | −15.2 to −5.4 |
| Incoming partner safety audit | 260–240 | 270–230 | +2.0 pp | −3.0 to +7.0 |

The first five comparisons use the same frozen panel and fresh aligned policy streams. The combined comparison reproduced byte-for-byte. The last row is a sensitivity audit on the already inspected board panel. It cannot establish independent efficacy. Across the six listed comparisons there were zero draws, failures or unsupported choices. These counts describe the selected exercise, and the position heuristic still abstains under unhandled Speed effects. Terrain, ability transients and opponent intent lack a full lookahead model.

| Scenario | Games per arm | Baseline | Partner | Position | Combined | Switch-safety audit |
|---|---:|---:|---:|---:|---:|---:|
| TR-01 | 64 | 38 | 28 | 38 | 28 | 28 |
| SPD-01 | 64 | 48 | 50 | 48 | 50 | 50 |
| SPD-02 | 62 | 24 | 32 | 24 | 32 | 32 |
| TGT-01 | 62 | 6 | 16 | 6 | 16 | 16 |
| TGT-02 | 62 | 57 | 59 | 57 | 59 | 59 |
| ROLE-01 | 62 | 15 | 15 | 15 | 15 | 15 |
| POSITION | 62 | 40 | 8 | 14 | 8 | 42 |
| RESET | 62 | 32 | 4 | 0 | 0 | 28 |

## What changed the decisions

- **Fake Out.** The v0.1 opening awarded support for flinching a visible setter even when that turn's larger threat came from the other slot. In held-out seed 18, Fake Out left Whimsicott standing and Charizard still KO'd Espathra with Heat Wave. The opponent's selected reply was held constant in the branch check. Under fixed continuation, 7 of the 14 selected v0.1 holdout regression starts won with the original first differing action and 1 won with the replacement. Double Protect replies produced different branches, so preserving the original attack is a narrow guard against the blanket reward.
- **Basculegion.** In held-out seed 6, Salamence KO'd Gengar and Basculegion could KO Tyranitar with Liquidation before succumbing to sand. The Protect branch blocked Crunch but died to the same sand, leaving Tyranitar alive. Across the nine selected v0.1 regression starts, the fixed continuation won nine reference branches and one changed branch under the same opponent reply. The residual guard restores the attacking option in the regression. It changed no full-game results on the new panel.
- **Incoming partner.** In POSITION seed 6, v0.1 partner safety switched Farigiraf out for Primarina while Garchomp kept Earthquake. Its collateral penalty had implicitly treated a switch as protection. Primarina dropped to 36 of 187 HP after allied Earthquake and fainted to Thunderbolt. The reference left Farigiraf in, withstood allied damage, and combined Psychic and Earthquake to remove Raichu. The separate switch-safety guard checks the incoming partner against the chosen spread move. It restores this choice and improves POSITION from 8 to 42 wins compared with the unguarded candidate. TR-01 still regresses.
- **Room position and reset.** POSITION and RESET changed all 124 opening decisions across the two targeted scenarios. In POSITION, voluntarily replacing Garchomp with the slower Primarina sometimes surrendered pressure on a Sash Raichu. In RESET seed 23, Energy Ball and Thunderbolt removed Primarina before it could act. Farigiraf then established a room that could no longer benefit its intended attacker. The reference used that action to damage Sceptile. The policy's guaranteed Speed inversion test gave insufficient weight to survival and pressure.

## Reproduction

Run the test suite from `intelligence/`. The diagnostic reader takes the original v0.1 holdout ledger and an explicit new output file. For the five aligned comparisons, use the historical preregistered runner commit before the switch-safety commit. The current runner authenticates the switch-audit registration and can rerun that comparison in a new directory.

```sh
node --test --test-timeout=90000 test/*.test.cjs
node scouting-v02-diagnostics.cjs /path/to/v01/holdout.json /new/path/counterfactuals.json
node scouting-v02-runner.cjs switch-safety local-results/scouting-v02-repeat
```

An initial run exposed an RNG bookkeeping error where one wrapper skipped advancing its own seeded baseline on some forced requests. Its original registration and local ledgers are retained. The corrected registration calls relevant wrappers at every request and uses fresh seeds. Test the switch-safety guard on a newly registered panel and require regression gates for TR-01 and RESET before reconsidering promotion.
