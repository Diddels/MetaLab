'use strict';
const { DatabaseSync } = require('node:sqlite');
const { randomUUID } = require('node:crypto');
const { digest } = require('../seeds.cjs');

const json = JSON.stringify;
const parse = JSON.parse;
const hash = value => digest(json(value));
const OUTCOMES = ['W', 'L', 'D', 'F', 'U'];

class Store {
  constructor(file) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA synchronous=FULL;
      PRAGMA busy_timeout=5000;
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS runner(id INTEGER PRIMARY KEY CHECK(id=1), pid INTEGER, token TEXT);
      CREATE TABLE IF NOT EXISTS experiments(
        seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, stage TEXT NOT NULL, round INTEGER NOT NULL,
        category TEXT NOT NULL, track TEXT NOT NULL, config TEXT NOT NULL, decision TEXT NOT NULL,
        finding TEXT
      );
      CREATE TABLE IF NOT EXISTS games(
        exp TEXT NOT NULL REFERENCES experiments(id), idx INTEGER NOT NULL, uid TEXT UNIQUE NOT NULL,
        state TEXT NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','leased','done')),
        claims INTEGER NOT NULL DEFAULT 0, owner TEXT, result TEXT,
        PRIMARY KEY(exp,idx)
      );
      CREATE INDEX IF NOT EXISTS game_queue ON games(exp,state,idx);
      CREATE TABLE IF NOT EXISTS resource_runs(
        seq INTEGER PRIMARY KEY, stage TEXT, band TEXT, workers INTEGER, finished INTEGER, metrics TEXT
      );
    `);
  }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  meta(key) {
    const row = this.db.prepare('SELECT value FROM meta WHERE key=?').get(key);
    return row && parse(row.value);
  }
  save(key, value) { this.db.prepare('INSERT INTO meta VALUES (?,?)').run(key, json(value)); }
  lock() {
    return this.transaction(() => {
      const current = this.db.prepare('SELECT pid FROM runner WHERE id=1').get();
      if (current) {
        let alive = true;
        try { process.kill(current.pid, 0); } catch (error) { if (error.code === 'ESRCH') alive = false; }
        if (alive) throw Error('A live process owns this campaign (PID '+current.pid+')');
      }
      this.token = randomUUID();
      this.db.prepare('INSERT OR REPLACE INTO runner VALUES (1,?,?)').run(process.pid, this.token);
      return this.token;
    });
  }
  unlock() { this.db.prepare('DELETE FROM runner WHERE token=?').run(this.token); }
  register(specs, config) {
    this.transaction(() => {
      const used = Object.fromEntries(this.db.prepare(`SELECT category,count(*) n
        FROM games JOIN experiments ON exp=id GROUP BY category`).all().map(row=>[row.category,row.n]));
      const insert = this.db.prepare('INSERT INTO experiments(id,stage,round,category,track,config,decision) VALUES (?,?,?,?,?,?,?)');
      const job = this.db.prepare('INSERT INTO games(exp,idx,uid) VALUES (?,?,?)');
      for (const {stage,round,category,track,spec,decision} of specs) {
        const { games } = spec;
        if (!Number.isSafeInteger(games) || games <= 0 || games % 4) throw Error('Expected whole matched four-game seed blocks');
        const total = (used[category] ?? 0) + games;
        if (total > config.budgets[category] || !(category in config.budgets)) throw Error('Category budget exceeded: '+category);
        const { seedKey, ...treatment } = spec;
        const id = hash([config.id, category, track, treatment]);
        insert.run(id,stage,round,category,track,json(spec),json(decision));
        for(let i=0;i<games;i++) job.run(id,i,hash([id,seedKey,i]));
        used[category]=total;
      }
    });
  }
  experiments(stage, completedOnly = false) {
    return this.db.prepare('SELECT * FROM experiments WHERE stage=? '+(completedOnly?'AND finding IS NOT NULL ':'')+'ORDER BY seq')
      .all(stage).map(row=>({ ...row, config:parse(row.config), decision:parse(row.decision), finding:row.finding && parse(row.finding) }));
  }
  claim(stage, limit) {
    return this.transaction(() => {
      const owned = this.db.prepare('SELECT token FROM runner WHERE id=1').get();
      if (!this.token || owned?.token !== this.token) throw Error('Campaign lease lost');
      const next = this.db.prepare(`SELECT g.exp,g.idx,g.uid,g.claims,e.config FROM games g
        JOIN experiments e ON e.id=g.exp WHERE e.stage=? AND g.state!='done'
        ORDER BY e.seq,g.idx LIMIT ?`).all(stage,limit);
      const leased = this.db.prepare("UPDATE games SET state='leased',claims=claims+1,owner=? WHERE uid=?");
      const failed = this.db.prepare("UPDATE games SET state='done',owner=NULL,result=? WHERE uid=?");
      const pending=[];
      for(const row of next) {
        if(row.claims >= 3) failed.run(json({o:'F', reason:'worker-interruption-retry-limit'}),row.uid);
        else {
          leased.run(this.token,row.uid);
          pending.push({...row,spec:parse(row.config),claims:row.claims+1});
        }
      }
      return {jobs:pending, examined:next.length};
    });
  }
  complete(jobs, results) {
    this.transaction(() => {
      if(results.length!==jobs.length) throw Error('Worker returned the wrong number of results');
      const update = this.db.prepare("UPDATE games SET state='done',owner=NULL,result=? WHERE uid=? AND state='leased' AND owner=?");
      for(let i=0;i<jobs.length;i++){
        const {uid,result}=results[i];
        if(uid!==jobs[i].uid || !OUTCOMES.includes(result?.o))throw Error('Mismatched worker result');
        if(update.run(json(result),uid,this.token).changes!==1)throw Error('Result already committed or lease lost');
      }
    });
  }
  ready(stage) {
    return this.db.prepare(`SELECT id FROM experiments e WHERE stage=? AND finding IS NULL
      AND NOT EXISTS(SELECT 1 FROM games g WHERE g.exp=e.id AND state!='done') ORDER BY seq`).all(stage);
  }
  rows(id) { return this.db.prepare('SELECT idx,uid,result FROM games WHERE exp=? ORDER BY idx').all(id).map(r=>({...r,result:r.result && parse(r.result)})); }
  finding(id,value) {
    if(this.db.prepare('UPDATE experiments SET finding=? WHERE id=? AND finding IS NULL').run(json(value),id).changes!==1) {
      throw Error('Finding already exists');
    }
  }
  usage() {
    return this.db.prepare(`SELECT stage,category,count(*) registered,
      sum(claims>0) attempted,sum(state='queued') unstarted,sum(state='leased') leased,
      sum(max(0,claims-1)) retries,
      sum(json_extract(result,'$.o')='W') W,sum(json_extract(result,'$.o')='L') L,
      sum(json_extract(result,'$.o')='D') D,sum(json_extract(result,'$.o')='F') F,
      sum(json_extract(result,'$.o')='U') U
      FROM games JOIN experiments ON exp=id GROUP BY stage,category ORDER BY stage,category`).all();
  }
  close() { this.db.close(); }
}

module.exports = { Store, hash, OUTCOMES };
