import http.client
import json
import tempfile
import threading
import unittest
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from iniciar import create_server
class HttpTest(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.tmp=tempfile.TemporaryDirectory();cls.server=create_server(0,cls.tmp.name);cls.port=cls.server.server_port
  cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start()
 @classmethod
 def tearDownClass(cls):cls.server.shutdown();cls.server.server_close();cls.tmp.cleanup()
 def req(self,path,body=None,headers=None):
  h={'Origin':f'http://127.0.0.1:{self.port}','Content-Type':'application/json',**(headers or {})}
  c=http.client.HTTPConnection('127.0.0.1',self.port,timeout=10);c.request('POST' if body is not None else 'GET',path,None if body is None else json.dumps(body),h);r=c.getresponse();raw=r.read();status=r.status;head=dict(r.getheaders());c.close()
  try:data=json.loads(raw)
  except ValueError:data={}
  return status,head,data
 def test_01_setup_and_login(self):
  self.assertTrue(self.req('/api/session')[2]['setupRequired'])
  self.assertEqual(self.req('/api/setup',{'username':'qa-admin','name':'QA','password':'Http-test-password-123'})[0],201)
  code,headers,data=self.req('/api/login',{'username':'qa-admin','password':'Http-test-password-123'})
  self.assertEqual(code,200);self.assertIn('HttpOnly',headers['Set-Cookie']);self.assertIn('SameSite=Strict',headers['Set-Cookie']);self.assertEqual(headers['Cache-Control'],'no-store')
  type(self).cookie=headers['Set-Cookie'].split(';')[0];type(self).csrf=data['csrf']
 def test_02_unauthenticated_workspace(self):self.assertEqual(self.req('/api/workspace')[0],401)
 def test_03_cross_origin_setup_blocked(self):self.assertEqual(self.req('/api/setup',{}, {'Origin':'https://attacker.example'})[0],403)
 def test_04_cross_site_host_blocked(self):self.assertEqual(self.req('/api/session',headers={'Host':'attacker.example'})[0],403)
 def test_05_sqlite_and_source_not_served(self):
  for path in ['/data/flexocalc.sqlite3','/backend.py','/../data/flexocalc.sqlite3','/tests/backend_test.py']:
   self.assertEqual(self.req(path)[0],404)
 def test_06_csrf_required(self):self.assertEqual(self.req('/api/appearance',{}, {'Cookie':self.cookie})[0],403)
 def test_07_authenticated_settings(self):
  status,_,data=self.req('/api/appearance',{'theme':'dark'},{'Cookie':self.cookie,'X-CSRF-Token':self.csrf});self.assertEqual(status,200);self.assertEqual(data['appearance']['theme'],'dark')
 def test_08_logout_revokes_cookie(self):
  self.assertEqual(self.req('/api/logout',{}, {'Cookie':self.cookie,'X-CSRF-Token':self.csrf})[0],200)
  self.assertEqual(self.req('/api/workspace',headers={'Cookie':self.cookie})[0],401)
 def test_09_remember_cookie_and_expired_session_relogin(self):
  code,headers,data=self.req('/api/login',{'username':'qa-admin','password':'Http-test-password-123','remember':True})
  self.assertEqual(code,200);self.assertIn('Max-Age=2592000',headers['Set-Cookie'])
  cookie=headers['Set-Cookie'].split(';')[0]
  with self.server.store.db() as db:db.execute('UPDATE sessions SET expires=0')
  self.assertIsNone(self.req('/api/session',headers={'Cookie':cookie})[2]['user'])
  code,headers,data=self.req('/api/login',{'username':'qa-admin','password':'Http-test-password-123'})
  self.assertEqual(code,200);self.assertIn('Max-Age=28800',headers['Set-Cookie'])
  self.assertEqual(self.req('/api/login',{'username':'qa-admin','password':'Http-test-password-123','remember':'yes'})[0],400)
if __name__=='__main__':unittest.main(verbosity=2)
