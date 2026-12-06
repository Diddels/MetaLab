'use strict';

const { readFileSync } = require('node:fs');
const { evaluateReplay } = require('./replay-evaluation.cjs');

const reported = JSON.parse(readFileSync(0, 'utf8'));
if (!Array.isArray(reported) || !reported.length) throw Error('Expected base64 replay records on stdin');
const games = new Set();
const series = new Map();
const aggregates = {
  vgcGames: 0, singlesGames: 0, vgcGamesWithUsableEvidence: 0, executedMoves: 0,
  directEvents: 0, parserIssues: 0, observations: {}, reasons: {}, estimates: {},
  usableObservationNarrowing: []
};
const increment = (map, key) => { map[key] = (map[key] ?? 0) + 1; };

for (const raw of reported) {
  const evaluation = evaluateReplay(Buffer.from(raw, 'base64'));
  const { source } = evaluation;
  if (games.has(source.gameId)) throw Error('Duplicate canonical replay identifier');
  games.add(source.gameId);
  if (source.gameType === 'singles') { aggregates.singlesGames++; continue; }
  aggregates.vgcGames++;
  if (source.seriesId) {
    if (!series.has(source.seriesId)) series.set(source.seriesId, new Set());
    const indices = series.get(source.seriesId);
    if (indices.has(source.gameIndex)) throw Error('Duplicate game index in protocol series');
    indices.add(source.gameIndex);
  }
  aggregates.executedMoves += evaluation.diagnostics.executedMoves;
  aggregates.directEvents += evaluation.diagnostics.directEvents;
  aggregates.parserIssues += evaluation.diagnostics.parserIssues;
  if (evaluation.counts.usable) aggregates.vgcGamesWithUsableEvidence++;
  for (const row of evaluation.observations) {
    aggregates.observations[row.kind] ??= { usable: 0, unsupported: 0, inconclusive: 0 };
    aggregates.observations[row.kind][row.status]++;
    if (row.reason) increment(aggregates.reasons, row.reason);
    if (row.status === 'usable') {
      aggregates.usableObservationNarrowing.push({
        kind: row.kind, domain: row.independentDomain, independentFeasible: row.independentFeasibleCount,
        before: row.remainingBefore, after: row.remainingAfter, eliminated: row.eliminated
      });
    }
  }
  for (const { estimate } of evaluation.estimates) increment(aggregates.estimates, estimate.status);
}
aggregates.linkedSeries = series.size;
aggregates.linkedGames = [...series.values()].reduce((sum, group) => sum + group.size, 0);
aggregates.seriesSizes = {};
for (const group of series.values()) increment(aggregates.seriesSizes, group.size);
console.log(JSON.stringify(aggregates, null, 2));
