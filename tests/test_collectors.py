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
            with patch.multiple(update,ROOT=root,cbd=fail,metaroll=fail,smogon=fail,limitless=fail):
                for regulation,season,expected in [('M-C','M9','unavailable'),('M-D','M8','unavailable'),('M-D','M9','stale')]:
                    file.write_text(json.dumps({'regulation':regulation,'season':season,'sources':{'cbd-Doubles':old}}))
                    update.run(update.AUTO)
                    board=json.loads(file.read_text())
                    self.assertEqual(board['sources']['cbd-Doubles']['status'],expected)
                    self.assertEqual(len(board['sources']['cbd-Doubles']['rows']),int(expected=='stale'))
                    self.assertEqual(board['sources']['cbd-Singles']['rows'],[])

    def test_historical_item_denominator(self):
        sample={'data':{'Rillaboom':{'Raw count':30,'Items':{'Assault Vest':30,'Nothing':20,'Other':10}},'Sneasler':{'Raw count':19,'Items':{'Focus Sash':20}}}}
        self.assertEqual(history_items.extract(sample),{'Rillaboom':[['Assault Vest',50.0]]})

if __name__=='__main__':
    unittest.main()
