"""Offline regression fixtures for actual ranking and historical collectors."""
import datetime as dt
import json
import pathlib
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
import update
import history_items

class CollectorQA(unittest.TestCase):
    def test_season_guard(self):
        self.assertEqual(update.season_at(update.AUTO),'M9')
        with self.assertRaises(ValueError):
            update.season_at(dt.datetime(2027,1,6,2,tzinfo=update.UTC))

    def test_rank_only(self):
        with patch.object(update,'fetch',return_value={'season':'M9','format':'Doubles','rankings':[{'name':'Rillaboom','position':1}]}):
            self.assertIsNone(update.cbd('Doubles','M9')[0][0]['usage'])
            with self.assertRaises(ValueError):
                update.cbd('Singles','M9')
        with patch.object(update,'fetch',return_value={'season':'M9','format':'Doubles','entries':[{'name':'Rillaboom','rank':1,'id':'rillaboom'}]}):
            self.assertIsNone(update.metaroll('M9')[0][0]['usage'])
        for value in [-1,101,float('nan'),float('inf')]:
            with self.assertRaises(ValueError):
                update.row('Rillaboom',1,value)

    def test_cache_scope_and_failure(self):
        with tempfile.TemporaryDirectory() as folder:
            root=pathlib.Path(folder)
            (root/'site').mkdir()
            file=root/'site'/'data.json'
            old={'status':'ok','season':'M9','rows':[update.row('Rillaboom',1)]}
            def fail(*args):
                raise ValueError('Synthetic source unavailable')
            with patch.multiple(update,ROOT=root,cbd=fail,metaroll=fail,smogon=fail,limitless=fail,replay_usage=fail):
                for regulation,season,expected in [('M-C','M9','unavailable'),('M-D','M8','unavailable'),('M-D','M9','stale')]:
                    file.write_text(json.dumps({'regulation':regulation,'season':season,'sources':{'cbd-Doubles':old}}))
                    update.run(update.AUTO)
                    board=json.loads(file.read_text())
                    self.assertEqual(board['sources']['cbd-Doubles']['status'],expected)
                    self.assertEqual(len(board['sources']['cbd-Doubles']['rows']),int(expected=='stale'))
                    self.assertEqual(board['sources']['cbd-Singles']['rows'],[])

    def test_full_rankings(self):
        rows=[{'name':f'Pokemon{i}','position':i,'showdownId':f'pokemon{i}'} for i in range(1,281)]
        data={'season':'M9','format':'Doubles','total':280,'rankings':rows}
        with patch.object(update,'fetch',return_value=data) as get:
            result=update.cbd('Doubles','M9')[0]
            self.assertEqual(len(result),280)
            self.assertEqual(result[-1]['position'],280)
            self.assertNotIn('limit=',get.call_args.args[0])
            self.assertIsNone(result[30]['usage'])
        with patch.object(update,'fetch',return_value={**data,'total':281}):
            with self.assertRaises(ValueError): update.cbd('Doubles','M9')
        meta={'season':'M9','format':'Doubles','count':280,'entries':[{'name':r['name'],'rank':r['position'],'id':r['showdownId']} for r in rows]}
        with patch.object(update,'fetch',return_value=meta):
            self.assertEqual(update.metaroll('M9')[0][-1]['position'],280)
        with tempfile.TemporaryDirectory() as folder:
            root=pathlib.Path(folder); (root/'site').mkdir()
            def full(*args): return result,'synthetic',None
            with patch.multiple(update,ROOT=root,cbd=full,metaroll=full,smogon=full,limitless=full,replay_usage=full):
                update.run(update.AUTO)
            board=json.loads((root/'site'/'data.json').read_text())
            self.assertTrue(all(len(s['rows'])==280 for s in board['sources'].values()))

    def test_replay_sample(self):
        first=['Rillaboom','Charizard','Tatsugiri','Gholdengo','Incineroar','Regieleki']
        second=['Rillaboom','Pelipper','Primarina','Milotic','Sinistcha','Sneasler']
        lines=['|gametype|doubles','|tier|[Gen 9 Champions] VGC 2026 Reg M-D','|rated|']
        lines += [f'|poke|{side}|{name}, L50' for side,team in [('p1',first),('p2',second)] for name in team]
        lines += ['|teampreview|4','|start','|win|synthetic']
        log='\n'.join(lines)
        base={'formatid':update.REPLAY_FORMAT,'log':log}
        self.assertEqual(update.preview_teams(base),[first,second])
        for bad in [log.replace('|rated|',''),log.replace('Reg M-D','Reg M-C'),log.replace('|gametype|doubles','|gametype|singles'),log.replace('|poke|p1|Regieleki, L50',''),log.replace('|win|synthetic','')]:
            self.assertIsNone(update.preview_teams({**base,'log':bad}))
        now=update.AUTO+dt.timedelta(days=1)
        entries=[{'id':f'{update.REPLAY_FORMAT}-{i}','uploadtime':int(now.timestamp())-10} for i in range(21)]
        listing=entries[:20]+[entries[0],{**entries[20],'uploadtime':int(update.START.timestamp())-1}]
        def get(url):
            if 'search.json?' in url: return listing
            replay_id=url.rsplit('/',1)[1][:-5]
            return {**base,'id':replay_id,'private':0}
        with patch.object(update,'fetch',side_effect=get) as fetch, patch.object(update.time,'sleep') as sleep:
            rows,note,captured=update.replay_usage(now)
            self.assertEqual(fetch.call_count,21)
            self.assertEqual(sleep.call_count,21)
            rates={r['name']:r['usage'] for r in rows}
            self.assertEqual(rates['Rillaboom'],100)
            self.assertEqual(rates['Charizard'],50)
            self.assertNotIn('Charizard-Mega-X',rates)
            self.assertEqual(sum(rates.values()),600)
            self.assertIn('20 public rated M-D BO1 games',note)
            self.assertIn('not in-game usage',note)
        with patch.object(update,'fetch',return_value=entries[:1]), patch.object(update.time,'sleep'):
            with self.assertRaises(ValueError): update.replay_usage(now)

    def test_historical_item_denominator(self):
        sample={'data':{'Rillaboom':{'Raw count':30,'Items':{'Assault Vest':30,'Nothing':20,'Other':10}},'Sneasler':{'Raw count':19,'Items':{'Focus Sash':20}}}}
        self.assertEqual(history_items.extract(sample),{'Rillaboom':[['Assault Vest',50.0]]})

if __name__=='__main__':
    unittest.main()
