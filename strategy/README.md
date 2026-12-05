# Battle AI — offline Strategy Lab
Development track separate from the deployed site and Preview 7 evidence collection. The public Battle AI page is an honest Coming Soon notice, not an available service.

## Goal
Learn transferable competitive concepts from tournament sheets, ladder statistics, expert analysis and verified mechanics. The first prototype uses deterministic rule-based candidate recognition, not a trained model. No chat API, hidden battle state, autonomous team changes or simulated win rates.

## Approved architecture: two cooperating AI systems, one shared foundation

Team AI and Battle AI are distinct decision-making systems. They share the same versioned catalogue, mechanics, competitive evidence, curated knowledge and eventual battle simulator. Do not fork the rules, maintain duplicate datasets or assume the two systems must use the same model or algorithm.

| System | Responsibility | Inputs | Outputs |
| --- | --- | --- | --- |
| Team AI | Improve team composition, moves, items, natures, Stat Points, synergy and matchup preparation | Player objectives, existing builds, tournament reference teams (final Top 20), current meta and verified knowledge | Candidate teams or targeted changes, explicit assumptions, trade-offs and benchmark requests |
| Battle AI | Evaluate legal decisions in a particular battle state, including selection, leads, attacks, switches and resource use | Candidate team, opponent information, field state, legal actions and information available at decision time | Candidate actions or plans, matchup findings and eventually reproducible simulation evaluations |

Both systems use common interfaces for team/build data, battle state, rules, evidence provenance and evaluation results. Team AI requests matchup evaluations from Battle AI; Battle AI reports concrete failure cases and successful plans back to Team AI. Team AI proposes revisions, verifies their legality and compares them against the original team and independent opponents. Neither system silently rewrites a player's team or treats an untested hypothesis as verified knowledge.

Feedback records must include team version, mechanics/data version, opponent, conditions, assumptions, source, evaluation method and outcome. Separate observed results, deterministic calculations, simulations and strategic hypotheses. Prevent circular self-confirmation: evaluate proposed improvements on held-out opponents and scenarios, not only the cases that inspired them. New knowledge is curated and validated before promotion into shared rules. No automatic self-training or claims of learning from wins until the evaluation pipeline is implemented.

The existing offline candidate detector is an early shared reasoning component, not a finished Team AI or Battle AI. Build the shared contracts and test harness first; then add distinct team-optimization and battle-decision modules. Public access remains Coming Soon until the relevant release gates pass.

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

Remaining design questions before later implementation: which capability should be released first, and whether a language-model explanation layer is useful after deterministic reasoning and simulation are reliable. The two-system architecture is agreed; these choices do not require changing it.
