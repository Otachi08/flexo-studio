import copy
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from backend import Store, Problem, DEFAULT_APPEARANCE

INITIAL={'version':2,'settings':{'company':'Taller','contact':'','theme':'light'},'profiles':[{'id':'p1','name':'Material prueba','thickness':1.7,'k':9.89,'source':'Ficha técnica QA'}],'jobs':[]}
class BackendTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=tempfile.TemporaryDirectory();cls.store=Store(Path(cls.tmp.name)/'auth.sqlite3')
        cls.store.add_user({'username':'admin','name':'Administración','password':'Test-only-password-123'})
        cls.token,response=cls.store.login('admin','Test-only-password-123');cls.admin=response['user']
        cls.store.add_user({'username':'operador','name':'Operación','password':'Other-test-password-123','role':'operator'},cls.admin)
        cls.operator=cls.store.login('operador','Other-test-password-123')[1]['user']
        cls.store.add_user({'username':'supervisor','name':'Supervisión','password':'Supervisor-test-123','role':'supervisor'},cls.admin)
        cls.supervisor=cls.store.login('supervisor','Supervisor-test-123')[1]['user']
    @classmethod
    def tearDownClass(cls):cls.tmp.cleanup()
    def setUp(self):
        rev=self.store.get_workspace()['revision'];self.saved=self.store.save_workspace(self.admin,{'state':copy.deepcopy(INITIAL),'revision':rev,'restore':True})
    def review(self,action,actor=None,**extra):return self.store.review_material(actor or self.admin,{'id':'p1','action':action,'note':'Prueba de aprobación','revision':self.store.get_workspace()['revision'],**extra})
    def test_auth_and_no_plaintext(self):
        user,csrf=self.store.session(self.token);self.assertEqual(user['role'],'admin');self.assertTrue(csrf)
        self.assertNotIn(b'Test-only-password-123',self.store.path.read_bytes())
        with self.assertRaises(Problem):self.store.session('forged')
        with self.assertRaises(Problem):self.store.add_user({'username':'admin2','name':'A','password':'Another-long-password'})
    def test_roles_and_setup_protection(self):
        with self.assertRaises(Problem):self.store.users(self.operator)
        with self.assertRaises(Problem):self.store.add_user({'username':'intruder','name':'I','password':'Another-long-password','role':'admin'},self.operator)
        with self.assertRaises(Problem):self.review('approve',self.operator)
        with self.assertRaises(Problem):self.store.disable(self.admin,self.admin['id'],False)
    def test_login_throttling(self):
        for _ in range(5):
            with self.assertRaises(Problem):self.store.login('missing','wrong')
        with self.assertRaises(Problem) as e:self.store.login('missing','wrong')
        self.assertEqual(e.exception.status,429)
    def test_revision_conflict(self):
        with self.assertRaises(Problem) as e:self.store.save_workspace(self.admin,{'state':INITIAL,'revision':0})
        self.assertEqual(e.exception.status,409)
    def test_server_ignores_forged_approval(self):
        state=copy.deepcopy(self.saved['state']);state['profiles'][0]['approval']={'status':'approved','by':'Inventado'}
        response=self.store.save_workspace(self.operator,{'state':state,'revision':self.saved['revision']})
        self.assertEqual(response['state']['profiles'][0]['approval']['status'],'draft')
    def test_workflow_evidence_and_edit_invalidation(self):
        self.review('request',self.operator)
        evidence={'press':'Máquina A','reference':'QA-001','target':100,'measured':101,'tolerance':.2}
        with self.assertRaises(Problem):self.review('approve',self.supervisor,evidence=evidence)
        evidence['measured']=100.1;r=self.review('approve',self.supervisor,evidence=evidence)
        self.assertEqual(r['state']['profiles'][0]['approval']['by'],'Supervisión')
        state=r['state'];state['profiles'][0]['k']=9.9
        r=self.store.save_workspace(self.operator,{'state':state,'revision':r['revision']})
        self.assertEqual(r['state']['profiles'][0]['approval']['status'],'draft');self.assertEqual(len(r['state']['profiles'][0]['approval']['history']),3)
    def test_rejection_requires_request_and_reason(self):
        with self.assertRaises(Problem):self.review('reject')
        self.review('request');r=self.review('reject');self.assertEqual(r['state']['profiles'][0]['approval']['status'],'rejected');self.review('request')
    def test_restore_drops_approvals_and_restricts_roles(self):
        self.review('request');evidence={'press':'M','reference':'QA','target':100,'measured':100,'tolerance':.1};r=self.review('approve',evidence=evidence)
        with self.assertRaises(Problem):self.store.save_workspace(self.operator,{'state':r['state'],'revision':r['revision'],'restore':True})
        restored=self.store.save_workspace(self.admin,{'state':r['state'],'revision':r['revision'],'restore':True});self.assertEqual(restored['state']['profiles'][0]['approval']['status'],'draft')
    def test_personal_appearance_and_contrast(self):
        dark={**DEFAULT_APPEARANCE,'theme':'dark'};self.store.save_appearance(self.admin,dark)
        self.assertEqual(self.store.session(self.token)[0]['appearance']['theme'],'dark')
        self.assertEqual(self.store.users(self.admin)[1]['appearance']['theme'],'light')
        with self.assertRaises(Problem):self.store.save_appearance(self.admin,{**DEFAULT_APPEARANCE,'theme':'custom','ink':'#ffffff'})
        custom={**DEFAULT_APPEARANCE,'theme':'custom','accent':'#563d90'};self.assertEqual(self.store.save_appearance(self.admin,custom)['theme'],'custom')
    def test_disabled_user_session_revoked(self):
        token,response=self.store.login('operador','Other-test-password-123');self.store.disable(self.admin,response['user']['id'],False)
        with self.assertRaises(Problem):self.store.session(token)
        self.store.disable(self.admin,response['user']['id'],True)
    def test_password_change_revokes_sessions(self):
        self.store.add_user({'username':'change','name':'Cambio','password':'Password-before-123','role':'operator'},self.admin)
        token,r=self.store.login('change','Password-before-123');self.store.change_password(r['user'],'Password-before-123','Password-after-123')
        with self.assertRaises(Problem):self.store.session(token)
        self.assertTrue(self.store.login('change','Password-after-123')[0])
    def test_approval_cannot_be_injected_into_job(self):
        state=copy.deepcopy(self.saved['state']);j={'id':'j1','created':'2026-10-27T12:00:00Z','title':'Etiqueta','client':'','notes':'','material':'Material prueba','source':'Ficha técnica QA','profileId':'p1','status':'revisado','input':{'method':'directo','unit':'mm','axis':'Y','repeat':400,'thickness':1.7,'k':9.89,'artwork':''},'materialApproval':{'status':'approved'}};state['jobs']=[j]
        response=self.store.save_workspace(self.operator,{'state':state,'revision':self.saved['revision']});job=response['state']['jobs'][0];self.assertEqual(job['status'],'borrador');self.assertEqual(job['materialApproval']['status'],'draft')
        job['status']='revisado'
        with self.assertRaises(Problem):self.store.save_workspace(self.admin,{'state':response['state'],'revision':response['revision']})
    def test_tolerance_limits(self):
        self.review('request')
        e={'press':'M','reference':'QA','target':100,'measured':100,'tolerance':'4,91'}
        with self.assertRaises(Problem):self.review('approve',evidence=e)
        e.update(tolerance='4,9',measured=104.9)
        self.assertEqual(self.review('approve',evidence=e)['state']['profiles'][0]['approval']['status'],'approved')
    def test_saved_job_accepts_later_material_approval(self):
        self.test_approval_cannot_be_injected_into_job()
        self.review('request');r=self.review('approve',evidence={'press':'M','reference':'QA','target':100,'measured':100,'tolerance':0})
        r['state']['jobs'][0]['status']='revisado'
        with self.assertRaises(Problem):self.store.save_workspace(self.operator,r)
        result=self.store.save_workspace(self.supervisor,r)['state']['jobs'][0]
        self.assertEqual(result['status'],'revisado');self.assertEqual(result['reviewedBy'],'Supervisión')
        self.assertEqual(result['materialApproval']['status'],'approved')
    def test_saved_job_rejects_changed_material(self):
        self.test_approval_cannot_be_injected_into_job()
        r=self.store.get_workspace();r['state']['profiles'][0]['k']=10
        self.store.save_workspace(self.admin,r)
        self.review('request');r=self.review('approve',evidence={'press':'M','reference':'QA','target':100,'measured':100,'tolerance':0})
        r['state']['jobs'][0]['status']='revisado'
        with self.assertRaises(Problem):self.store.save_workspace(self.supervisor,r)
    def test_custom_material_auto_created_and_supervisor_only(self):
        self.test_approval_cannot_be_injected_into_job()
        r=self.store.get_workspace();j=copy.deepcopy(r['state']['jobs'][0]);j.update(id='custom-job',profileId='',status='borrador');r['state']['jobs'].append(j)
        r=self.store.save_workspace(self.operator,r);job=r['state']['jobs'][-1];p=r['state']['profiles'][-1]
        self.assertEqual(job['profileId'],p['id']);self.assertTrue(p['supervisorOnly']);self.assertEqual(p['approval']['status'],'pending')
        self.assertEqual(p['k'],job['input']['k']);self.assertEqual(p['name'],job['material'])
        payload={'id':p['id'],'action':'approve','note':'Prueba física','revision':r['revision'],'evidence':{'press':'M','reference':'QA','target':100,'measured':100,'tolerance':0}}
        for actor in (self.operator,self.admin):
            with self.assertRaises(Problem):self.store.review_material(actor,payload)
        # Editing cannot remove the supervisor restriction.
        p['supervisorOnly']=False
        r=self.store.save_workspace(self.admin,r);self.assertTrue(r['state']['profiles'][-1]['supervisorOnly'])
        payload['revision']=r['revision'];r=self.store.review_material(self.supervisor,payload)
        self.assertEqual(r['state']['profiles'][-1]['approval']['status'],'approved')
        r['state']['jobs'][-1]['status']='revisado';r=self.store.save_workspace(self.supervisor,r)
        self.assertEqual(r['state']['jobs'][-1]['materialApproval']['status'],'approved')
        self.assertEqual(len(r['state']['profiles']),2)
    def test_local_recovery_revokes_sessions(self):
        self.store.add_user({'username':'recovery','name':'Recuperación','password':'Recovery-before-123','role':'operator'},self.admin)
        token,_=self.store.login('recovery','Recovery-before-123')
        self.store.reset_password_local('recovery','Recovery-after-123')
        with self.assertRaises(Problem):self.store.session(token)
        self.assertTrue(self.store.login('recovery','Recovery-after-123')[0])
    def test_nonfinite_measure_rejected(self):
        for value in [float('nan'),float('inf'),-1,True]:
            state=copy.deepcopy(INITIAL);state['profiles'][0]['k']=value
            with self.assertRaises(Problem):self.store.save_workspace(self.admin,{'state':state,'revision':self.saved['revision']})
if __name__=='__main__':unittest.main(verbosity=2)
