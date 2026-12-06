# v0.5 Competitive Benchmarks beta — isolated experiment

Approved intent: an optional integration of existing tools, not a redesigned wizard, not a re-roll feature. Rollback means keep the stable Team Builder and discard this branch if the experiment does not satisfy the user's expectations.

Review step: a collapsed Competitive Benchmarks (Beta) panel. Choose an opponent, a visibly hypothetical role spread, an actually configured outgoing move and one legal opponent attack. Compare raw damage in both directions and equal-priority Speed using the same pinned calculator. No automatic changes. The user can explicitly open the existing calculator, optimizer or Team Check. Optimizer transfer retains the user's saved build copy and stale-apply protection. The primary wizard, team export, saved team structure and publication policy remain unchanged.

Default scenario is full HP and a neutral field; Mega forms are active, Doubles spread applies when appropriate. Opponent's nature, ability, item and SP are visible assumptions, not tournament observations. Raw damage does not guarantee a turn outcome. Existing mechanics limitations still apply. No win-rate claims, automatic recommendations, or replay-inferred points in this experiment.

QA exercises the panel with synthetic fixtures and captures desktop/mobile screenshots as the competitive-benchmarks-beta-preview artifact. User approval and actual candidate CI are required before merging. The beta is not deployed to production and no feature is removed from main. If rejected, close the PR and leave main untouched; if accepted, keep the optional panel and refine based on feedback. This is separate from the ranking-population PR.
