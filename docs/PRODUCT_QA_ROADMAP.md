# MetaLab — product vision, development roadmap and QA

## Product vision (Wisp discussion, 5 December 2026)

MetaLab is a simple, accessible Pokémon Champions competitive toolbox and intelligent teambuilder. A beginner should be able to use it without understanding the mechanics engine; an experienced VGC player should be able to inspect the numbers, assumptions and sources. Recommendations must be calculation-backed and explainable, with optional technical depth. The player chooses objectives and retains control of all team changes. Accuracy takes precedence over speed of feature delivery.

## Roadmap

1. Reliable damage calculations and shared mechanics (P0).
2. Verified stat optimization with selected objectives and before/after benchmarks (P0).
3. Moveset-aware team analysis and its tests.
4. Current, regulation-specific metagame database; distinguish observed usage, historical usage and estimated builds.
5. Deeper synergy and matchup analysis.
6. Unified mechanics engine and reusable battle state.
7. Rule-based Battle AI.
8. Automated simulations.
9. Interactive battle simulator.
10. Self-learning AI.

These are dependency stages rather than promises of dates. The Battle AI is a later milestone, not part of current releases. Keep the existing calculator and optimizer separate. No stat locking or automatic changes to player builds; no unsupported AI advice.

## QA framework

| Gate | Required evidence |
| --- | --- |
| Mechanical accuracy | Permanent reference scenarios with exact results where independently established; modifier interactions, stat math, legal move/item checks, honest unsupported states. Compare critical cases with external game/reference evidence. |
| Algorithm accuracy | Legal budgets, deterministic solutions, nonmutation, verification through the actual damage engine, exhaustive or independent search comparisons where feasible. State the actual search scope. |
| Integration | Real production engine and catalogue wired into each tool, browser flows, deployment asset loading and input changes. |
| Data integrity | Form-specific types, learnsets, item eligibility, source provenance and timestamps; current regulation and format. No invented usage data or silently substituted outdated sets. |
| UX | Simple primary workflow; advanced details optional; clear feedback, reset, comparison and explicit application; mobile and desktop usability. |
| Competitive intelligence | Realistic, documented competitive benchmarks and moveset-aware matchup coverage; separate evidence from heuristic inference. |

Every confirmed defect should become a permanent regression test. Tests based on previous output from the same engine are regression anchors, not independent proof of game accuracy. Use independent review and external battle/reference validation for critical numerical behavior. Release reports should distinguish automated passes, manual passes, pending checks, failures and limitations.

## Release gate

- Run GitHub Actions for the actual proposed commit; do not merge on a failed or missing required check.
- Review code and assumptions, not just test status.
- Check browser flows and a deployed preview; verify both desktop and mobile layouts where relevant.
- Document changed behavior and unresolved issues. Do not silently skip a failing scenario.
- Preserve the working release on main until verification is complete.

## Preview 6 focus

Extract the existing damage adapter from the browser UI, keep the same pinned Smogon Champions mechanics, and verify shared usage by headless and browser callers. Extend regression fixtures for field modifiers, immunities, invalid inputs and the reported Floette benchmark; independently enumerate the relevant HP/SpD space for that benchmark. Add a Chromium integration smoke test for item/nature recalculation, legal attacks, transfers, reset and non-destructive recommendations.

Still pending: independent game/reference validation of the mechanics matrix, shared catalogue extraction, special-move and ability edge cases, multi-objective optimization beyond role templates, full responsive/accessibility review, deployed preview verification and independent review. This is not a claim that every possible interaction has been validated.
