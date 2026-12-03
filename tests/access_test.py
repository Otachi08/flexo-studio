import copy
import hashlib
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch
from backend import Store, Problem, SESSION_SECONDS, REMEMBER_SECONDS
from iniciar import recover_access

class AccessTest(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
  self.path=Path(self.tmp.name)/'flexocalc.sqlite3';self.store=Store(self.path)
  self.store.add_user({'username':'admin','name':'QA','password':'Password-access-123'})
 def test_inactivity_expires_session_but_not_password(self):
  now=time.time();token,_=self.store.login('admin','Password-access-123')
  with patch('backend.time.time',return_value=now+5*86400):
   with self.assertRaises(Problem):self.store.session(token)
   fresh,response=Store(self.path).login(' ADMIN ','Password-access-123')
   self.assertEqual(response['user']['username'],'admin');self.assertTrue(self.store.session(fresh))
 def test_remembered_session_lasts_thirty_days_and_can_be_revoked(self):
  now=time.time();token,_=self.store.login('admin','Password-access-123',True)
  with patch('backend.time.time',return_value=now+20*86400):self.assertTrue(self.store.session(token))
  with patch('backend.time.time',return_value=now+31*86400):
   with self.assertRaises(Problem):self.store.session(token)
  self.store.logout(token)
  with self.assertRaises(Problem):self.store.session(token)
  for bad in ['yes',1,None]:
   with self.assertRaises(Problem):self.store.login('admin','Password-access-123',bad)
 def test_recovery_clears_lockout_preserves_workspace_and_revokes_sessions(self):
  token,response=self.store.login('admin','Password-access-123',True)
  state={'version':3,'settings':{'company':'','contact':'','theme':'light'},'profiles':[],'jobs':[],'invoices':[]}
  self.store.save_workspace(response['user'],{'state':state,'revision':0});before=copy.deepcopy(self.store.get_workspace())
  with self.store.db() as db:db.execute('INSERT INTO attempts VALUES(?,?,?)',('admin',5,time.time()+300))
  with patch('builtins.input',return_value='admin'),patch('getpass.getpass',side_effect=['New-password-123','New-password-123']),patch('builtins.print'):
   self.assertEqual(recover_access(self.path),0)
  self.assertEqual(self.store.get_workspace(),before)
  self.assertEqual(self.store.login('admin','New-password-123')[1]['user']['username'],'admin')
  with self.assertRaises(Problem):self.store.session(token)
 def test_recovery_cancel_mismatch_and_disabled_account_do_not_change_password(self):
  with patch('builtins.input',return_value=''),patch('builtins.print'):self.assertEqual(recover_access(self.path),0)
  with patch('builtins.input',return_value='admin'),patch('getpass.getpass',side_effect=['New-password-123','Different-password']),patch('builtins.print'):self.assertEqual(recover_access(self.path),1)
  self.assertTrue(self.store.login('admin','Password-access-123'))
  with self.store.db() as db:db.execute('UPDATE users SET active=0')
  with patch('builtins.input',return_value='admin'),patch('getpass.getpass') as password,patch('builtins.print'):
   self.assertEqual(recover_access(self.path),1);password.assert_not_called()
