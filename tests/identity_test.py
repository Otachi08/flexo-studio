import copy
import tempfile
import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from backend import Store,Problem
class IdentityTest(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.tmp=tempfile.TemporaryDirectory();cls.path=Path(cls.tmp.name)/'db.sqlite';cls.store=Store(cls.path)
  cls.store.add_user({'username':'owner','name':'Dueño QA','password':'Identity-test-123'})
  cls.actor=cls.store.login('owner','Identity-test-123')[1]['user']
  cls.store.add_user({'username':'worker','name':'Operador','role':'operator','password':'Operator-test-123'},cls.actor)
  cls.worker=cls.store.login('worker','Operator-test-123')[1]['user']
 @classmethod
 def tearDownClass(cls):cls.tmp.cleanup()
 def test_01_first_registration_and_unchanged_save(self):
  data={'version':3,'settings':{'company':'Empresa QA','contact':'qa@example.test','theme':'light'},'profiles':[],'jobs':[]}
  response=self.store.save_workspace(self.actor,{'revision':0,'state':data})
  self.assertEqual(response['state']['settings']['company'],'Empresa QA')
  self.store.save_workspace(self.actor,{'revision':response['revision'],'state':response['state']})
 def test_02_change_requires_password_and_is_atomic(self):
  response=self.store.get_workspace();data=copy.deepcopy(response['state']);data['settings']['company']='Empresa nueva'
  for password in ('','wrong'):
   with self.assertRaises(Problem):self.store.save_workspace(self.actor,{'revision':response['revision'],'state':data,'currentPassword':password})
   self.assertEqual(self.store.get_workspace(),response)
 def test_03_correct_password_allows_edit(self):
  response=self.store.get_workspace();data=response['state'];data['settings']['company']='Empresa nueva';data['settings']['contact']='nuevo@example.test'
  result=self.store.save_workspace(self.actor,{'revision':response['revision'],'state':data,'currentPassword':'Identity-test-123'})
  self.assertEqual(result['state']['settings']['company'],'Empresa nueva')
 def test_04_restore_preserves_registered_identity(self):
  response=self.store.get_workspace();data=copy.deepcopy(response['state']);data['settings']['company']='';data['settings']['contact']=''
  result=self.store.save_workspace(self.actor,{'revision':response['revision'],'state':data,'restore':True})
  self.assertEqual(result['state']['settings'],response['state']['settings'])
 def test_05_operator_cannot_change_identity(self):
  response=self.store.get_workspace();data=response['state'];data['settings']['company']='No autorizado'
  with self.assertRaises(Problem):self.store.save_workspace(self.worker,{'revision':response['revision'],'state':data,'currentPassword':'Identity-test-123'})
 def test_06_restart_retains_protection(self):
  store=Store(self.path);response=store.get_workspace();response['state']['settings']['contact']='other@example.test'
  with self.assertRaises(Problem):store.save_workspace(self.actor,{'revision':response['revision'],'state':response['state']})
 def test_07_invalid_email_rejected(self):
  response=self.store.get_workspace();response['state']['settings']['contact']='invalid'
  with self.assertRaises(Problem):self.store.save_workspace(self.actor,{'revision':response['revision'],'state':response['state'],'currentPassword':'Identity-test-123'})
if __name__=='__main__':unittest.main(verbosity=2)
