"""MetaLab data collection. Standard library only. Never substitutes old-regulation data."""
import collections, datetime as dt, json, pathlib, re, urllib.request, urllib.parse, argparse, time, urllib.error
ROOT=pathlib.Path(__file__).resolve().parent
UTC=dt.timezone.utc
START=dt.datetime(2026,12,2,2,tzinfo=UTC); END=dt.datetime(2027,3,3,2,tzinfo=UTC)
AUTO=dt.datetime(2026,12,6,23,tzinfo=UTC)
CBD='https://championsbattledata.com/api'; META='https://metaroll.app/api/v1'; SMOGON='https://www.smogon.com/stats'; LIMIT='https://play.limitlesstcg.com/api'
def norm(s): return re.sub(r'[^a-z0-9]','',str(s).lower())
def stamp(): return dt.datetime.now(UTC).isoformat()
def fetch(url, as_json=True):
    req=urllib.request.Request(url,headers={'User-Agent':'MetaLab/0.2 (community teambuilder; six-hour refresh)','Accept':'application/json' if as_json else 'text/plain, text/html'})
    with urllib.request.urlopen(req,timeout=25) as r: data=r.read(15_000_001)
    if len(data)>15_000_000: raise ValueError('Response too large')
    return json.loads(data) if as_json else data.decode('utf-8')
def row(name,rank,usage=None,ident=None,previous=None):
    if not isinstance(name,str) or not name.strip(): raise ValueError('Missing name')
    if int(rank)<1: raise ValueError('Invalid rank')
    if usage is not None and not 0<=float(usage)<=100: raise ValueError('Invalid usage')
    return dict(name=name,position=int(rank),showdownId=norm(ident or name),usage=usage,previous=previous)
def season_at(now):
    # Only M9 dates are explicitly confirmed. Later seasons require official verification.
    if START<=now<dt.datetime(2027,1,6,2,tzinfo=UTC): return 'M9'
    raise ValueError('Season M9 ended or has not begun; verify next official season before changing season configuration')
def cbd(fmt,season):
    d=fetch(CBD+'/rankings?'+urllib.parse.urlencode(dict(season=season,format=fmt)))
    if norm(d['season'])!=norm(season) or norm(d['format'])!=norm(fmt): raise ValueError('Wrong season or format')
    rows=[row(r.get('battleName') or r['name'],r['position'],ident=r.get('showdownId')) for r in d['rankings']]
    if d.get('total') is not None and d['total']!=len(rows): raise ValueError('Incomplete provider ranking')
    return rows, f'{season} · {fmt}; {len(rows)} supplied ranks; retrieval time, source capture time not supplied',None

def metaroll(season):
    d=fetch(META+'/ranking.json')
    if norm(d['season'])!=norm(season) or norm(d['format'])!='doubles': raise ValueError('Wrong season or format')
    if d.get('count') is not None and d['count']!=len(d['entries']): raise ValueError('Incomplete provider ranking')
    return [row(r['name'],r['rank'],ident=r['id'],previous=r.get('previousRank')) for r in d['entries']],'In-game doubles · same underlying ladder as Battle Data',d.get('capturedAt')
def smogon(fmt,now):
    mode='vgc' if fmt=='Doubles' else 'bss'; prefix=f'gen9champions{mode}'+('2026' if mode=='vgc' else '')+'regmd'
    index=fetch(SMOGON+'/',False)
    months=sorted(set(re.findall(r'\b(20\d\d-\d\d)/',index)),reverse=True)
    for month in months:
        if month<'2026-12': break
        listing=fetch(f'{SMOGON}/{month}/',False)
        candidates=re.findall(r'href=[\"\']([^\"\']+\.txt)[\"\']',listing)
        filename=next((x for x in candidates if re.fullmatch(r'gen9champions'+mode+r'(?:2026|2027)?regmd-0\.txt',x)),None)
        if not filename: continue
        text=fetch(f'{SMOGON}/{month}/{filename}',False); rows=[]
        for line in text.splitlines():
            m=re.match(r'\s*\|\s*(\d+)\s*\|\s*([^|]+?)\s*\|\s*([\d.]+)%\s*\|',line)
            if m: rows.append(row(m[2].strip(),int(m[1]),float(m[3])))
        if rows:return rows,f'{month} · all ratings (0 cutoff) · simulator weighted usage',None
    raise ValueError('No published M-D monthly file found yet')
# Public, rated BO1 replay sample only; not official in-game usage, not all ladder games.
# No log, player identity, replay ID or team composition is published or cached.
REPLAY='https://replay.pokemonshowdown.com'
REPLAY_FORMAT='gen9championsvgc2026regmd'
def preview_teams(replay):
    if not isinstance(replay,dict) or not isinstance(replay.get('log'),str): return None
    if replay.get('formatid') not in (None,REPLAY_FORMAT): return None
    log=replay['log'].splitlines()
    if '|gametype|doubles' not in log or '|rated|' not in log and '|rated' not in log: return None
    if not any(x.startswith('|tier|') and 'regmd' in norm(x) and '@@@' not in x for x in log): return None
    teams={'p1':[],'p2':[]}; started=False
    for line in log:
        if line=='|start' or line.startswith('|start|'): started=True; break
        if not line.startswith('|poke|'): continue
        parts=line.split('|')
        if len(parts)<4 or parts[2] not in teams: return None
        name=parts[3].split(',',1)[0].strip()
        if not name or not norm(name): return None
        teams[parts[2]].append(name)
    if not started or any(len(t)!=6 or len({norm(n) for n in t})!=6 for t in teams.values()): return None
    if not any(x.startswith('|win|') or x.startswith('|tie|') for x in log): return None
    return list(teams.values())
def replay_usage(now):
    # At most 52 requests (one search, up to 50 replay logs); sequential, at least
    # 1.1s between requests. Stop immediately on access/rate-limit/transport errors.
    # This intentionally favors a modest, transparent snapshot over bulk harvesting.
    def get(url):
        time.sleep(1.1)
        return fetch(url)
    listing=get(REPLAY+'/search.json?'+urllib.parse.urlencode(dict(format=REPLAY_FORMAT)))
    if not isinstance(listing,list): raise ValueError('Unexpected public replay search response')
    counts=collections.Counter(); names={}; ids=set(); times=[]; n=0
    for entry in listing[:50]:
        if not isinstance(entry,dict): continue
        replay_id=entry.get('id'); uploaded=entry.get('uploadtime')
        if not isinstance(replay_id,str) or not re.fullmatch(REPLAY_FORMAT+r'-\d+',replay_id): continue
        if replay_id in ids or not isinstance(uploaded,(int,float)): continue
        date=dt.datetime.fromtimestamp(uploaded,UTC)
        if not max(START,now-dt.timedelta(days=7))<=date<=now: continue
        ids.add(replay_id)
        try:
            d=get(REPLAY+'/'+replay_id+'.json')
        except urllib.error.HTTPError as exc:
            if exc.code==404: continue
            raise
        if d.get('id')!=replay_id or d.get('private') not in (None,0,False): continue
        teams=preview_teams(d)
        if not teams: continue
        times.append(date)
        for team in teams:
            n+=1
            for name in team:
                k=norm(name); names.setdefault(k,name); counts[k]+=1
    if n<40: raise ValueError('Too few eligible public rated BO1 replays (minimum 20 games)')
    rows=[row(names[k],i,round(v/n*100,4),k) for i,(k,v) in enumerate(sorted(counts.items(),key=lambda x:(-x[1],x[0])),1)]
    note=f'{n//2} public rated M-D BO1 games · {n} six-Pokémon previews · {min(times).isoformat()} to {max(times).isoformat()} · unweighted team-preview frequency; base/forms as registered; not in-game usage or Mega usage; upload bias'
    return rows,note,max(times).isoformat()
def extract_team(deck):
    if isinstance(deck,dict): deck=deck.get('pokemon') or deck.get('team') or deck.get('list') or deck.get('paste')
    if isinstance(deck,str):
        sets=re.split(r'\n\s*\n',deck.strip()); out=[]
        for s in sets:
            first=s.splitlines()[0].split(' @ ')[0].strip(); first=re.sub(r'\s+\([MF]\)$','',first); m=re.search(r'\(([^()]+)\)$',first)
            out.append(m[1] if m else first)
        deck=out
    if not isinstance(deck,list): return []
    names=[]
    for p in deck:
        name=p if isinstance(p,str) else (p.get('pokemon') or p.get('species') or p.get('name')) if isinstance(p,dict) else None
        if not isinstance(name,str) or not re.fullmatch(r"[\w .:'’♀♂-]+",name): return []
        names.append(name)
    return names if len(names)==6 and len(set(map(norm,names)))==6 else []
def limitless(now):
    games=fetch(LIMIT+'/games'); formats=[]
    for g in games:
        if norm(g.get('id'))!='vgc' and 'champions' not in norm(g.get('name')): continue
        for k,v in g.get('formats',{}).items():
            if re.search(r'(?:reg(?:ulation)?(?:set)?)?md$',norm(v)) or norm(k) in ('md','regmd','championsregmd'): formats.append((g['id'],k))
    if not formats: raise ValueError('M-D format not found in Limitless games directory')
    events={}
    for game,fmt in formats:
        # Bounded sample of recent completed listings, not all tournaments worldwide.
        for e in fetch(LIMIT+'/tournaments?'+urllib.parse.urlencode(dict(game=game,format=fmt,limit=20))):
            date=dt.datetime.fromisoformat(e['date'].replace('Z','+00:00'))
            if START<=date<min(END,now) and e.get('format')==fmt and e.get('players',0)>=16: events[e['id']]=e
    counts=collections.Counter(); names={}; n=0; used=0; failed=0
    for e in sorted(events.values(),key=lambda x:x['date'],reverse=True)[:12]:
        try:
            # Avoid custom-rule events explicitly labelled as such.
            if re.search(r'off.?meta|monotype|draft|banlist|restricted|random|cheese',e.get('name',''),re.I): continue
            standings=fetch(LIMIT+'/tournaments/'+urllib.parse.quote(e['id'],safe='')+'/standings'); valid=0
            for p in standings:
                team=extract_team(p.get('decklist'))
                if not team: continue
                for name in team: k=norm(name); names.setdefault(k,name); counts[k]+=1
                n+=1;valid+=1
            if valid: used+=1
        except Exception: failed+=1
        time.sleep(.25)
    if not n: raise ValueError('No recognized six-Pokémon submitted teams from recent M-D events')
    rows=[row(names[k],i,round(c/n*100,2),k) for i,(k,c) in enumerate(sorted(counts.items(),key=lambda x:(-x[1],x[0])),1)]
    return rows,f'{n} submitted teams · {used} recent events · {failed} failed requests · species as submitted, Mega forms not inferred',None

def run(now):
    season=season_at(now); path=ROOT/'site'/'data.json'; old={}
    if path.exists():
        try:
            cached=json.loads(path.read_text(encoding='utf8'))
            if cached.get('regulation')=='M-D' and cached.get('season')==season and isinstance(cached.get('sources'),dict):
                old=cached['sources']
        except Exception: pass
    sources={}; jobs={'cbd-Doubles':lambda:cbd('Doubles',season),'cbd-Singles':lambda:cbd('Singles',season),'metaroll-Doubles':lambda:metaroll(season),'smogon-Doubles':lambda:smogon('Doubles',now),'smogon-Singles':lambda:smogon('Singles',now),'limitless-Doubles':lambda:limitless(now),'replay-Doubles':lambda:replay_usage(now)}
    for key,fn in jobs.items():
        checked=stamp()
        try:
            rows,note,captured=fn(); rows=sorted(rows,key=lambda r:r['position'])
            if len(rows)<1 or len({r['position'] for r in rows})!=len(rows) or len({r['showdownId'] for r in rows})!=len(rows): raise ValueError('Empty or duplicate ranking')
            prev=old.get(key,{})
            if prev.get('season')==season and prev.get('rows')!=rows:
                positions={r['showdownId']:r['position'] for r in prev.get('rows',[])}
                for r in rows:
                    if r.get('previous') is None: r['previous']=positions.get(r['showdownId'])
            sources[key]=dict(status='ok',rows=rows,note=note,captured=captured,checked=checked,season=season,retrieved=stamp())
        except Exception as exc:
            prior=old.get(key,{})
            sources[key]={**(prior if prior.get('season')==season else {'rows':[],'season':season}),'status':'stale' if prior.get('season')==season and prior.get('rows') else 'unavailable','checked':checked,'error':str(exc)[:220]}
        print(key,sources[key]['status'],sources[key].get('error',''),flush=True)
    out=dict(regulation='M-D',season=season,checked=stamp(),sources=sources)
    tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf8');tmp.replace(path)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--force',action='store_true',help='Test manually before automatic start');args=p.parse_args();now=dt.datetime.now(UTC)
    if not args.force and now<AUTO: print('Automatic updates begin December 7 at 00:00 CET.')
    else: run(now)
