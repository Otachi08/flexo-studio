import copy
import tempfile
import unittest
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from backend import Store, Problem, normalize, invoice

class BillingTest(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.store=Store(Path(self.tmp.name)/'qa.sqlite3')
  self.admin={'id':'qa','name':'QA','role':'admin'}
  self.state={'version':3,'settings':{'company':'','contact':'','theme':'light'},'profiles':[],'jobs':[]}
  self.response=self.store.save_workspace(self.admin,{'state':self.state,'revision':0})
 def draft(self,id='i1'):
  return {'id':id,'client':'Cliente QA','issued':'2026-11-11','due':'','status':'pending','discount':10,'taxRate':18,'lines':[{'description':'Preprensa','quantity':2.5,'price':100.25}]}
 def save(self,state,actor=None,revision=None,restore=False):
  self.response=self.store.save_workspace(actor or self.admin,{'state':state,'revision':self.response['revision'] if revision is None else revision,'restore':restore});return self.response['state']
 def test_totals_and_legacy(self):
  i=invoice(self.draft());self.assertEqual((i['subtotal'],i['tax'],i['total']),(250.63,43.31,283.94));self.assertEqual(normalize(self.state)['invoices'],[])
 def test_numbering_persistence_status_and_immutability(self):
  state=self.save({**self.response['state'],'invoices':[self.draft()]});self.assertEqual(state['invoices'][0]['number'],'FS-000001')
  state['invoices'].insert(0,self.draft('i2'));state=self.save(state);self.assertEqual(state['invoices'][0]['number'],'FS-000002')
  altered=copy.deepcopy(state);altered['invoices'][0]['lines'][0]['price']=42
  with self.assertRaises(Problem):self.save(altered)
  altered=copy.deepcopy(state);altered['invoices']=[]
  with self.assertRaises(Problem):self.save(altered)
  state['invoices'][0]['status']='paid';state=self.save(state);self.assertEqual(Store(self.store.path).get_workspace()['state']['invoices'][0]['status'],'paid')
  state['invoices'][0]['status']='pending'
  with self.assertRaises(Problem):self.save(state)
 def test_roles_revision_backup_and_validation(self):
  state={**self.response['state'],'invoices':[self.draft()]}
  with self.assertRaises(Problem):self.save(state,{'id':'op','name':'Operator','role':'operator'})
  state=self.save(state)
  with self.assertRaises(Problem):self.save(state,revision=0)
  restored=self.save(copy.deepcopy(state),restore=True);self.assertEqual(restored['invoices'],state['invoices'])
  for patch in [{'discount':300},{'taxRate':101},{'issued':'2026-02-30'},{'lines':[]},{'due':'2026-11-10'}]:
   with self.assertRaises(Problem):invoice({**self.draft(),**patch})
 def test_partial_payments_persist_and_settle(self):
  state=self.save({**self.response['state'],'invoices':[self.draft()]})
  inv=state['invoices'][0];self.assertEqual(inv['createdBy'],'QA');self.assertTrue(inv['createdAt'])
  inv['payments']=[{'id':'p1','date':'2026-11-12','amount':100,'method':'cash','reference':'Caja'}]
  state=self.save(state);inv=state['invoices'][0]
  self.assertEqual(inv['status'],'pending');self.assertEqual(inv['payments'][0]['by'],'QA')
  self.assertEqual(Store(self.store.path).get_workspace()['state']['invoices'][0]['payments'][0]['amount'],100)
  altered=copy.deepcopy(state);altered['invoices'][0]['payments'][0]['amount']=50
  with self.assertRaises(Problem):self.save(altered)
  altered=copy.deepcopy(state);altered['invoices'][0]['payments']=[]
  with self.assertRaises(Problem):self.save(altered)
  altered=copy.deepcopy(state);altered['invoices'][0]['status']='void';altered['invoices'][0]['voidReason']='Error'
  with self.assertRaises(Problem):self.save(altered)
  inv['payments'].append({'id':'p2','date':'2026-11-13','amount':183.94,'method':'transfer','reference':'Banco'})
  state=self.save(state);self.assertEqual(state['invoices'][0]['status'],'paid')
  restored=self.save(copy.deepcopy(state),restore=True);self.assertEqual(restored['invoices'],state['invoices'])
 def test_payment_validation_permissions_and_void_history(self):
  state=self.save({**self.response['state'],'invoices':[self.draft()]})
  payment={'id':'p1','date':'2026-11-12','amount':10,'method':'cash'}
  for change in [{'amount':284},{'amount':0},{'amount':-1},{'amount':0.001},{'date':'2026-02-30'},{'date':'2026-11-10'},{'method':'unknown'}]:
   bad=copy.deepcopy(state);bad['invoices'][0]['payments']=[{**payment,**change}]
   with self.assertRaises(Problem):self.save(bad)
  bad=copy.deepcopy(state);bad['invoices'][0]['payments']=[payment,payment]
  with self.assertRaises(Problem):self.save(bad)
  bad=copy.deepcopy(state);bad['invoices'][0]['payments']=[payment]
  with self.assertRaises(Problem):self.save(bad,{'id':'op','name':'Op','role':'operator'})
  with self.assertRaises(Problem):self.save(bad,revision=0)
  state['invoices'][0]['status']='void'
  with self.assertRaises(Problem):self.save(state)
  state['invoices'][0]['voidReason']='Duplicada';state=self.save(state)
  self.assertEqual(state['invoices'][0]['voidBy'],'QA');self.assertTrue(state['invoices'][0]['voidAt'])
  state['invoices'][0]['voidReason']='Alterada'
  with self.assertRaises(Problem):self.save(state)
 def test_legacy_invoice_can_be_read_and_saved_by_operator(self):
  state=self.save({**self.response['state'],'invoices':[self.draft()]})
  import json
  for key in ['payments','createdAt','createdBy','voidAt','voidBy','voidReason']:state['invoices'][0].pop(key,None)
  with self.store.db() as db:db.execute('UPDATE workspace SET data=? WHERE id=1',(json.dumps(state),))
  state=self.save(state,{'id':'op','name':'Op','role':'operator'})
  self.assertEqual(state['invoices'][0]['payments'],[])
 def test_numbers_not_reused_after_restoring_older_backup(self):
  state=self.save({**self.response['state'],'invoices':[self.draft()]})
  backup=copy.deepcopy(state)
  state['invoices'].insert(0,self.draft('i2'));state=self.save(state)
  state=self.save(backup,restore=True)
  state['invoices'].insert(0,self.draft('i3'));state=self.save(state)
  self.assertEqual(state['invoices'][0]['number'],'FS-000003')
