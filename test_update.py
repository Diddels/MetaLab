import unittest, datetime as dt
from unittest.mock import patch
import update
class DataTests(unittest.TestCase):
    def test_seed_dates(self):
        self.assertEqual(update.season_at(dt.datetime(2026,12,7,tzinfo=update.UTC)),'M9')
        with self.assertRaises(ValueError): update.season_at(dt.datetime(2027,1,6,2,tzinfo=update.UTC))
    @patch('update.fetch')
    def test_cbd(self,f):
        f.return_value={'season':'M9','format':'Doubles','rankings':[{'position':1,'name':'Rillaboom','showdownId':'rillaboom'}]}
        self.assertIsNone(update.cbd('Doubles','M9')[0][0]['usage'])
        f.return_value['season']='M8'
        with self.assertRaises(ValueError): update.cbd('Doubles','M9')
    @patch('update.fetch')
    def test_metaroll(self,f):
        f.return_value={'season':'M-9','format':'doubles','capturedAt':'2026-12-03T00:00:00Z','entries':[{'id':'rillaboom','name':'Rillaboom','rank':1,'previousRank':3}]}
        self.assertEqual(update.metaroll('M9')[0][0]['previous'],3)
    @patch('update.fetch')
    def test_smogon(self,f):
        f.side_effect=['<a href="2026-12/">December</a>','<a href="gen9championsvgc2026regmd-0.txt">file</a>','| 1 | Rillaboom | 44.52% | 5 |']
        self.assertEqual(update.smogon('Doubles',update.START)[0][0]['usage'],44.52)
    @patch('update.fetch')
    def test_old_smogon_rejected(self,f):
        f.return_value='<a href="2026-11/">November</a>'
        with self.assertRaises(ValueError): update.smogon('Doubles',update.START)
    @patch('update.time.sleep')
    @patch('update.fetch')
    def test_limitless(self,f,sleep):
        team=['Rillaboom','Heatran','Sneasler','Whimsicott','Regidrago','Regieleki']
        f.side_effect=[[{'id':'VGC','formats':{'MD':'Regulation M-D'}}],[{'id':'1','date':'2026-12-03T00:00:00Z','format':'MD','players':20,'name':'Cup'}],[{'decklist':{'pokemon':[{'name':n} for n in team]}}]]
        rows,note,_=update.limitless(dt.datetime(2026,12,7,tzinfo=update.UTC));self.assertEqual(len(rows),6);self.assertEqual(rows[0]['usage'],100);self.assertIn('1 submitted teams',note)
if __name__=='__main__': unittest.main()
