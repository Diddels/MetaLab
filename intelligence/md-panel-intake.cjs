'use strict';
const fs = require('node:fs');
const { validateTeam, FORMAT } = require('./engine.cjs');
const { composition } = require('./team-intelligence-v01.cjs');
const { digest } = require('./seeds.cjs');

const DISPUTED_INDIGO = '6b0ae445ada8eea1c94d4ca6';
const HEX = /^[0-9a-f]{64}$/;
const TOKEN = /^[a-z0-9_-]+$/i;

function preparePanel(manifest, sources, excluded) {
  if (manifest.schemaVersion !== 1 || manifest.format !== FORMAT ||
      !Array.isArray(manifest.events) || !manifest.events.length) throw Error('Expected authorized M-D event inputs');
  const seen = new Set(excluded.map(composition));
  const events = new Set(), series = new Set(), panel = [];
  for (const event of manifest.events) {
    const eventKey = typeof event.id === 'string' ? event.id.toLowerCase() : '';
    if (!TOKEN.test(eventKey) || eventKey === DISPUTED_INDIGO || events.has(eventKey)) {
      throw Error('Disputed, invalid, or repeated event identifier');
    }
    if (event.format !== FORMAT || event.openSheets !== true || event.bestOf !== 3 ||
        typeof event.regulationEvidence !== 'string' || !event.regulationEvidence.startsWith('https://') ||
        typeof event.permission?.receipt !== 'string' || !event.permission.receipt.trim() ||
        event.permission.scope !== 'private-research-evaluation' || event.permission.confirmed !== true) {
      throw Error('Missing regulation evidence or documented source permission');
    }
    const bytes = sources.get(event.id);
    if (!Buffer.isBuffer(bytes) || !HEX.test(event.sha256) || digest(bytes) !== event.sha256) throw Error('Source digest mismatch');
    const rows = JSON.parse(String(bytes));
    if (!Array.isArray(rows) || !rows.length) throw Error('Expected team records in the authorized source');
    events.add(eventKey);
    for (const row of rows) {
      const seriesKey = typeof row.seriesId === 'string' ? row.seriesId.toLowerCase() : '';
      if (!TOKEN.test(seriesKey) || series.has(seriesKey)) throw Error('Unsupported or duplicate series record');
      if (!['verified','declared-model'].includes(row.statPointStatus) ||
          typeof row.statPointBasis !== 'string' || !row.statPointBasis.trim()) throw Error('Stat Point evidence is missing');
      const violations=validateTeam(row.team);
      if(violations.length)throw Error('Illegal roster: '+violations.join(' / '));
      const signature=composition(row.team);
      if(seen.has(signature))throw Error('Duplicate or research-overlapping composition');
      seen.add(signature); series.add(seriesKey);
      panel.push({ eventId:event.id, seriesId:row.seriesId, statPointStatus:row.statPointStatus,
        statPointBasis:row.statPointBasis, team:row.team });
    }
  }
  return { schemaVersion:1, format:FORMAT, permission:'private-research-evaluation',
    eventDigests:manifest.events.map(({id,sha256})=>({id,sha256})), panel };
}

if (require.main===module) {
  const [manifestPath, sourceDir, excludedPath, out]=process.argv.slice(2);
  if (!out) throw Error('Expected manifest, authorized source directory, exclusion roster array, and new private output path');
  const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
  const excluded=JSON.parse(fs.readFileSync(excludedPath,'utf8'));
  if (!Array.isArray(excluded)) throw Error('Expected exclusion rosters');
  const sources=new Map();
  for (const event of manifest.events || []) {
    if (!TOKEN.test(event.id??'')) throw Error('Invalid event identifier');
    sources.set(event.id,fs.readFileSync(require('node:path').join(sourceDir,event.id+'.json')));
  }
  const result=preparePanel(manifest,sources,excluded);
  fs.writeFileSync(out,JSON.stringify(result)+'\n',{flag:'wx'});
  console.log(JSON.stringify({format:result.format,rosters:result.panel.length,events:result.eventDigests.length}));
}

module.exports={preparePanel};
