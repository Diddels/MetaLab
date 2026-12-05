# Battle AI — offline Strategy Lab
Development track separate from the deployed site and Preview 7 evidence collection. The public Battle AI page is an honest Coming Soon notice, not an available service.

## Goal
Learn transferable competitive concepts from tournament sheets, ladder statistics, expert analysis and verified mechanics. The first prototype uses deterministic rule-based candidate recognition, not a trained model. No chat API, hidden battle state, autonomous team changes or simulated win rates.

## Local usage
Export a six-slot M-D team from MetaLab; then run:
`node strategy/run.cjs exported-team.json`

Run regression tests:
`node tests/strategy-reasoning.test.cjs`

Output is research-only. Each candidate contains original claim ID, source video URL, timestamp, observed team capabilities, limitations and required battle tests. No candidate is an endorsed recommendation. Original team input is not modified. Doubles only.

## Initial case
Source: https://www.youtube.com/watch?v=YGUr0kP3Wjc (user-provided auto-transcript, case ML-K001). Five rule families are derived from claims K001-01, 05, 06, 09, 17: defensive setup with Body Press, potential Fake Out setup windows, Mega allocation, Tailwind with HP-dependent attacks, and priority-blocking support. These are generalized patterns, not species-only shortcuts. The full knowledge file remains a separate research input; no verbatim transcript is published.

## Roadmap and release gates
1. Continue knowledge collection in a separate research conversation and review each claim, timestamp, conditions, counterexamples and evidence status.
2. Connect curated rules to validated tournament references (Preview 7), current ladder context and shared mechanics. Avoid leakage from future results, duplicate teams and unofficial rule variants.
3. Build explicit doubles battle state, legal actions, turn order, resource tracking, and tests for ability, item and field interactions.
4. Evaluate candidate action choices against counterexamples and independent replay benchmarks. Split training/reference and held-out event data. No claim of competitive strength without meaningful validation.
5. Develop simulation and compare rule-based policies with baselines; keep human review of recommended decisions.
6. Only expose features publicly after mechanics, strategy, integration and UX gates pass. No guaranteed launch date.

Questions before later architecture decisions: should the first useful AI output focus on team improvements or battle decisions, and should we use exclusively deterministic rules first or later add a language-model explanation layer? Neither choice is necessary for this offline prototype.
