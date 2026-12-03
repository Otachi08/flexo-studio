"""Local authentication, workspace persistence and material review rules."""
import copy
import hashlib
import hmac
import json
import math
import re
import secrets
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path

ROLES = ('admin', 'supervisor', 'operator')
ITERATIONS = 600000
SESSION_SECONDS = 8 * 3600
REMEMBER_SECONDS = 30 * 24 * 3600
DEFAULT_APPEARANCE = {'theme':'light','accent':'#6554c0','background':'#f4f5fa','card':'#ffffff','ink':'#20263d','sidebar':'#171e38','density':'comfortable','radius':13,'fontScale':100}
class Problem(Exception):
    def __init__(self, message, status=400): super().__init__(message); self.status=status

def text(value, limit=300, required=False):
    if not isinstance(value,str) or len(value)>limit or (required and not value.strip()): raise Problem('Texto obligatorio, inválido o demasiado largo.')
    return value.strip()

def number(value, zero=False):
    if isinstance(value,bool) or not isinstance(value,(int,float,str)): raise Problem('Medida inválida.')
    try: n=float(str(value).replace(',','.'))
    except (TypeError,ValueError): raise Problem('Medida inválida.')
    if not math.isfinite(n) or n<0 or (n==0 and not zero) or n>1e7: raise Problem('Medida fuera del rango admitido.')
    return n

def timestamp(): return datetime.now(timezone.utc).isoformat()
def password_hash(password, salt): return hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(salt),ITERATIONS).hex()
def password_ok(password):
    if not isinstance(password,str) or not 12<=len(password)<=128: raise Problem('Usa una contraseña de entre 12 y 128 caracteres.')
    return password

def appearance(value):
    a={**DEFAULT_APPEARANCE, **value}
    if a['theme'] not in ('light','dark','custom') or a['density'] not in ('comfortable','compact'): raise Problem('Apariencia inválida.')
    for k in ('accent','background','card','ink','sidebar'):
        if not isinstance(a[k],str) or not re.fullmatch('#[0-9a-fA-F]{6}',a[k]): raise Problem('Color inválido.')
    if type(a['radius']) is not int or not 0<=a['radius']<=20 or type(a['fontScale']) is not int or not 90<=a['fontScale']<=115: raise Problem('Tamaño o radio inválido.')
    if a['theme']=='custom':
        def lum(c):
            rgb=[int(c[i:i+2],16)/255 for i in (1,3,5)]
            return sum(w*(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4) for w,v in zip((.2126,.7152,.0722),rgb))
        def contrast(x,y):
            l=sorted((lum(x),lum(y)));return (l[1]+.05)/(l[0]+.05)
        if min(contrast(a['ink'],a['card']),contrast(a['ink'],a['background']))<4.5: raise Problem('El texto necesita más contraste con el fondo y las tarjetas (mínimo 4,5:1).')
        if min(contrast(a['accent'],a['card']),contrast(a['accent'],a['background']))<3: raise Problem('El color principal necesita más contraste con los fondos (mínimo 3:1).')
    return {k:a[k] for k in DEFAULT_APPEARANCE}

def invoice(value):
    if not isinstance(value,dict) or not isinstance(value.get('lines'),list) or not 1<=len(value['lines'])<=50:raise Problem('La factura necesita entre 1 y 50 conceptos.')
    def fixed(v,digits,zero=False):
        n=number(v,zero)
        if abs(n*10**digits-round(n*10**digits))>0.000001:raise Problem('Demasiados decimales en la factura.')
        return n
    def day(v,optional=False):
        if optional and v=='':return ''
        try:
            if not isinstance(v,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',v):raise ValueError()
            datetime.strptime(v,'%Y-%m-%d')
        except ValueError:raise Problem('Fecha de factura inválida.')
        return v
    lines=[]
    for line in value['lines']:
        if not isinstance(line,dict):raise Problem('Concepto inválido.')
        lines.append({'description':text(line.get('description'),200,True),'quantity':fixed(line.get('quantity'),3),'price':fixed(line.get('price'),2,True)})
    subtotal=sum((round(l['price']*100)*round(l['quantity']*1000)+500)//1000 for l in lines)
    discount=fixed(value.get('discount'),2,True);rate=fixed(value.get('taxRate'),2,True)
    if subtotal>1e9 or round(discount*100)>subtotal or rate>100:raise Problem('Importes de factura fuera de rango.')
    base=subtotal-round(discount*100);tax=(base*round(rate*100)+5000)//10000
    if value.get('status') not in ('pending','paid','void'):raise Problem('Estado de factura inválido.')
    issued=day(value.get('issued'));due=day(value.get('due',''),True)
    if due and due<issued:raise Problem('El vencimiento no puede ser anterior a la emisión.')
    payments=value.get('payments',[])
    if not isinstance(payments,list) or len(payments)>200:raise Problem('Máximo 200 pagos por factura.')
    normalized_payments=[]
    for payment in payments:
        if not isinstance(payment,dict) or payment.get('method') not in ('cash','transfer','card','other'):raise Problem('Pago inválido.')
        paid_date=day(payment.get('date'))
        if paid_date<issued:raise Problem('El pago no puede ser anterior a la emisión.')
        normalized_payments.append({'id':text(payment.get('id'),100,True),'date':paid_date,'amount':fixed(payment.get('amount'),2),'method':payment['method'],'reference':text(payment.get('reference',''),200),'by':text(payment.get('by',''),100),'at':text(payment.get('at',''),60)})
    if len({p['id'] for p in normalized_payments})!=len(normalized_payments):raise Problem('Pagos duplicados.')
    paid_cents=sum(round(p['amount']*100) for p in normalized_payments)
    if paid_cents>base+tax or (value['status']=='void' and paid_cents):raise Problem('Los pagos superan el total o la factura está anulada.')
    if value['status']=='paid' and normalized_payments and paid_cents!=base+tax:raise Problem('La factura pagada debe estar saldada.')
    result={k:text(value.get(k,''),limit,k in ('id','client')) for k,limit in [('id',100),('number',40),('client',120),('taxId',40),('jobId',100),('notes',2000),('company',120),('contact',160),('createdAt',60),('createdBy',100),('voidReason',500),('voidAt',60),('voidBy',100)]}
    return {**result,'issued':issued,'due':due,'currency':'DOP','status':value['status'],'payments':normalized_payments,'lines':lines,'discount':discount,'taxRate':rate,'subtotal':subtotal/100,'tax':tax/100,'total':(base+tax)/100}

def normalize(data):
    if not isinstance(data,dict) or data.get('version') not in (2,3): raise Problem('Respaldo incompatible.')
    settings=data.get('settings'); profiles=data.get('profiles'); jobs=data.get('jobs')
    if not isinstance(settings,dict) or not isinstance(profiles,list) or not isinstance(jobs,list) or len(profiles)>200 or len(jobs)>2000: raise Problem('Estructura o tamaño de respaldo inválido.')
    out={'version':3,'settings':{'company':text(settings.get('company'),120),'contact':text(settings.get('contact'),160),'theme':settings.get('theme','light')},'profiles':[],'jobs':[]}
    if out['settings']['theme'] not in ('light','dark','custom'):raise Problem('Tema inválido.')
    for p in profiles:
        if not isinstance(p,dict):raise Problem('Material inválido.')
        out['profiles'].append({'id':text(p.get('id'),100,True),'name':text(p.get('name'),100,True),'thickness':number(p.get('thickness')),'k':number(p.get('k'),True),'source':text(p.get('source'),300,True),'supervisorOnly':p.get('supervisorOnly') is True})
    for j in jobs:
        if not isinstance(j,dict) or not isinstance(j.get('input'),dict):raise Problem('Trabajo inválido.')
        i=j['input']; method=i.get('method'); unit=i.get('unit'); axis=i.get('axis')
        if method not in ('directo','manga') or unit not in ('mm','in') or axis not in ('X','Y'):raise Problem('Entradas de trabajo inválidas.')
        n={'method':method,'unit':unit,'axis':axis,'thickness':number(i.get('thickness')),'k':number(i.get('k'),True),'repeat':'','diameter':'','tape':'','artwork':''}
        factor=25.4 if unit=='in' else 1
        if method=='directo':n['repeat']=number(i.get('repeat'));D=n['repeat']*factor;diameter=tape=None
        else:
            n['diameter']=number(i.get('diameter'));n['tape']=number(i.get('tape'),True)
            diameter=n['diameter']*factor;tape=n['tape']*factor;D=math.pi*(diameter+2*tape+2*n['thickness'])
        K=n['k']
        if K>=D:raise Problem('K debe ser menor que D.')
        art=i.get('artwork'); art=None if art is None or art=='' else number(art)
        if art is not None:n['artwork']=art;art*=factor
        r={'D':D,'K':K,'L':D-K,'scale':(D-K)/D*100,'reduction':K/D*100,'thickness':n['thickness'],'diameter':diameter,'tape':tape,'artwork':art,'corrected':None if art is None else art*(D-K)/D}
        created=text(j.get('created'),60,True)
        try:datetime.fromisoformat(created.replace('Z','+00:00'))
        except ValueError:raise Problem('Fecha inválida.')
        if j.get('status') not in ('borrador','revisado'):raise Problem('Estado inválido.')
        out['jobs'].append({**{k:text(j.get(k),limit,k in ('id','title','material','source')) for k,limit in [('id',100),('title',120),('client',120),('notes',2000),('material',100),('source',300)]},'created':created,'status':j['status'],'profileId':text(j.get('profileId',''),100),'input':n,'result':r})
    invoices=data.get('invoices',[])
    if not isinstance(invoices,list) or len(invoices)>2000:raise Problem('Lista de facturas inválida o superior a 2.000.')
    out['invoices']=[invoice(v) for v in invoices]
    for items in (out['profiles'],out['jobs'],out['invoices']):
        if len({v['id'] for v in items})!=len(items):raise Problem('Identificadores duplicados.')
    return out

class Store:
    def __init__(self, path):
        self.path=Path(path);self.path.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
        with self.db() as db:
            db.executescript('''CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, username TEXT UNIQUE, name TEXT, role TEXT, salt TEXT, hash TEXT, active INTEGER DEFAULT 1, appearance TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id TEXT,csrf TEXT,expires REAL);
CREATE TABLE IF NOT EXISTS workspace(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER,data TEXT);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT,created TEXT,actor TEXT,action TEXT,details TEXT);
CREATE TABLE IF NOT EXISTS invoice_sequence(id INTEGER PRIMARY KEY CHECK(id=1),value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS attempts(username TEXT PRIMARY KEY,count INTEGER,until REAL);''')
        self.path.chmod(0o600)
    def db(self):
        db=sqlite3.connect(self.path,timeout=10);db.row_factory=sqlite3.Row;return db
    def public(self,u):return {'id':u['id'],'username':u['username'],'name':u['name'],'role':u['role'],'active':bool(u['active']),'appearance':json.loads(u['appearance'])}
    def configured(self):
        with self.db() as db:return bool(db.execute('SELECT count(*) FROM users').fetchone()[0])
    def audit(self,db,user,action,details):db.execute('INSERT INTO audit(created,actor,action,details) VALUES(?,?,?,?)',(timestamp(),user['name'],action,details))
    def add_user(self,data,actor=None):
        username=text(data.get('username'),50,True).lower();name=text(data.get('name'),100,True);role=data.get('role','operator');password=password_ok(data.get('password'))
        if not re.fullmatch('[a-z0-9][a-z0-9._-]{2,49}',username):raise Problem('Usuario: 3–50 letras, números, puntos, guiones o guiones bajos.')
        if role not in ROLES:raise Problem('Rol inválido.')
        salt=secrets.token_hex(16);hashed=password_hash(password,salt)
        with self.db() as db:
            db.execute('BEGIN IMMEDIATE')
            count=db.execute('SELECT count(*) FROM users').fetchone()[0]
            if actor is None:
                if count:raise Problem('El administrador inicial ya existe.',409)
                role='admin'
            elif actor['role']!='admin':raise Problem('Solo el administrador gestiona usuarios.',403)
            if count>=100:raise Problem('Límite de 100 usuarios.')
            try:db.execute('INSERT INTO users VALUES(?,?,?,?,?,?,1,?)',(secrets.token_hex(16),username,name,role,salt,hashed,json.dumps(DEFAULT_APPEARANCE)))
            except sqlite3.IntegrityError:raise Problem('Ese nombre de usuario ya existe.',409)
            self.audit(db,actor or {'name':name},'usuario creado',username+' · '+role)
        return {'ok':True}
    def login(self,username,password,remember=False):
        if type(remember) is not bool:raise Problem('Preferencia de sesión inválida.')
        username=text(username,50,True).lower()
        if not isinstance(password,str) or len(password)>128:raise Problem('Usuario o contraseña incorrectos.',401)
        now=time.time()
        with self.db() as db:
            attempt=db.execute('SELECT * FROM attempts WHERE username=?',(username,)).fetchone()
            if attempt and attempt['until']>now and attempt['count']>=5:raise Problem('Demasiados intentos. Espera cinco minutos.',429)
            u=db.execute('SELECT * FROM users WHERE username=?',(username,)).fetchone()
            hashed=password_hash(password,u['salt'] if u else '0'*32)
            if not u or not u['active'] or not hmac.compare_digest(hashed,u['hash']):
                n=attempt['count']+1 if attempt and attempt['until']>now else 1
                db.execute('INSERT OR REPLACE INTO attempts VALUES(?,?,?)',(username,n,now+300));db.commit()
                raise Problem('Usuario o contraseña incorrectos.',401)
            db.execute('DELETE FROM attempts WHERE username=?',(username,));db.execute('DELETE FROM sessions WHERE expires<?',(now,))
            token=secrets.token_urlsafe(32);csrf=secrets.token_urlsafe(32)
            db.execute('INSERT INTO sessions VALUES(?,?,?,?)',(hashlib.sha256(token.encode()).hexdigest(),u['id'],csrf,now+(REMEMBER_SECONDS if remember else SESSION_SECONDS)))
            return token,{'user':self.public(u),'csrf':csrf}
    def session(self,token):
        digest=hashlib.sha256(token.encode()).hexdigest()
        with self.db() as db:
            u=db.execute('SELECT users.*,sessions.csrf FROM sessions JOIN users ON users.id=sessions.user_id WHERE token=? AND expires>? AND active=1',(digest,time.time())).fetchone()
            if not u:raise Problem('Inicia sesión para continuar.',401)
            return self.public(u),u['csrf']
    def logout(self,token):
        with self.db() as db:db.execute('DELETE FROM sessions WHERE token=?',(hashlib.sha256(token.encode()).hexdigest(),))
    def users(self,actor):
        if actor['role']!='admin':raise Problem('Acceso reservado al administrador.',403)
        with self.db() as db:return [self.public(u) for u in db.execute('SELECT * FROM users ORDER BY username')]
    def disable(self,actor,user_id,active):
        if actor['role']!='admin':raise Problem('Acceso reservado al administrador.',403)
        if user_id==actor['id']:raise Problem('No puedes desactivar tu propia cuenta.')
        if type(active) is not bool:raise Problem('Estado inválido.')
        with self.db() as db:
            db.execute('UPDATE users SET active=? WHERE id=?',(int(active),user_id));db.execute('DELETE FROM sessions WHERE user_id=?',(user_id,));self.audit(db,actor,'estado de usuario',user_id+': '+str(active))
        return {'ok':True}
    def change_password(self,actor,current,new):
        password_ok(new)
        with self.db() as db:
            u=db.execute('SELECT * FROM users WHERE id=?',(actor['id'],)).fetchone()
            if not isinstance(current,str) or len(current)>128 or not hmac.compare_digest(password_hash(current,u['salt']),u['hash']):raise Problem('Contraseña actual incorrecta.',403)
            salt=secrets.token_hex(16);db.execute('UPDATE users SET salt=?,hash=? WHERE id=?',(salt,password_hash(new,salt),actor['id']));db.execute('DELETE FROM sessions WHERE user_id=?',(actor['id'],));self.audit(db,actor,'contraseña cambiada',actor['username'])
        return {'ok':True}
    def reset_password_local(self,username,password):
        # Maintenance only: never exposed by the HTTP API. Requires write access to the local database.
        password_ok(password);username=text(username,50,True).lower()
        with self.db() as db:
            u=db.execute('SELECT * FROM users WHERE username=?',(username,)).fetchone()
            if not u:raise Problem('Usuario no encontrado.')
            salt=secrets.token_hex(16);db.execute('UPDATE users SET salt=?,hash=? WHERE id=?',(salt,password_hash(password,salt),u['id']))
            db.execute('DELETE FROM sessions WHERE user_id=?',(u['id'],))
            db.execute('DELETE FROM attempts WHERE username IN (?,?)',(username,'identity:'+u['id']))
            self.audit(db,{'name':'Mantenimiento local'},'acceso recuperado',username)
        return {'ok':True}
    def save_appearance(self,actor,value):
        value=appearance(value)
        with self.db() as db:db.execute('UPDATE users SET appearance=? WHERE id=?',(json.dumps(value),actor['id']))
        return value
    def get_workspace(self):
        with self.db() as db:
            row=db.execute('SELECT * FROM workspace WHERE id=1').fetchone()
            return {'state':json.loads(row['data']) if row else None,'revision':row['revision'] if row else 0}
    def verify_identity_password(self,db,actor,password):
        key='identity:'+actor['id'];now=time.time()
        attempt=db.execute('SELECT * FROM attempts WHERE username=?',(key,)).fetchone()
        if attempt and attempt['until']>now and attempt['count']>=5:raise Problem('Demasiados intentos. Espera cinco minutos para cambiar la empresa.',429)
        user=db.execute('SELECT * FROM users WHERE id=?',(actor['id'],)).fetchone()
        valid=isinstance(password,str) and len(password)<=128 and hmac.compare_digest(password_hash(password,user['salt']),user['hash'])
        if not valid:
            count=attempt['count']+1 if attempt and attempt['until']>now else 1
            db.execute('INSERT OR REPLACE INTO attempts VALUES(?,?,?)',(key,count,now+300));db.commit()
            raise Problem('Introduce tu contraseña de administrador correcta para modificar la empresa.',403)
        db.execute('DELETE FROM attempts WHERE username=?',(key,))
    def save_workspace(self,actor,payload):
        new=normalize(payload.get('state'));replace=payload.get('restore') is True
        with self.db() as db:
            db.execute('BEGIN IMMEDIATE');row=db.execute('SELECT * FROM workspace WHERE id=1').fetchone();revision=row['revision'] if row else 0
            if payload.get('revision')!=revision:raise Problem('Otro usuario modificó los datos. Recarga antes de guardar.',409)
            old=json.loads(row['data']) if row else None
            if (replace or old is None) and actor['role']!='admin':raise Problem('Solo el administrador puede inicializar o restaurar datos.',403)
            if old and not replace and new['settings']!=old['settings'] and actor['role']!='admin':raise Problem('Solo el administrador cambia la identidad del taller.',403)
            # A backup cannot replace the registered identity or remove its password protection.
            registered=bool(old and (old['settings'].get('company') or old['settings'].get('contact')))
            if replace and registered:
                for key in ('company','contact'):new['settings'][key]=old['settings'][key]
            identity_changed=any(new['settings'][key]!=(old['settings'][key] if old else '') for key in ('company','contact'))
            if identity_changed:
                if actor['role']!='admin':raise Problem('Solo el administrador cambia los datos de la empresa.',403)
                if registered:
                    self.verify_identity_password(db,actor,payload.get('currentPassword'))
                if not replace:
                    if not new['settings']['company']:raise Problem('Introduce el nombre de la empresa.')
                    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',new['settings']['contact']):raise Problem('Introduce un correo electrónico válido.')
                self.audit(db,actor,'identidad de empresa actualizada' if registered else 'empresa registrada',new['settings']['company'])
            oldinvoices={v['id']:invoice(v) for v in old.get('invoices',[])} if old and not replace else {}
            if old and not replace:
                if set(oldinvoices)-{v['id'] for v in new['invoices']}:raise Problem('Las facturas se anulan; no se eliminan.')
                if actor['role']=='operator' and new['invoices']!=[invoice(v) for v in old.get('invoices',[])]:raise Problem('Solo administradores o supervisores gestionan facturación.',403)
            sequence=db.execute('SELECT value FROM invoice_sequence WHERE id=1').fetchone()
            serial=max([sequence['value'] if sequence else 0]+[int(v['number'][3:]) for v in (old or {}).get('invoices',[]) if re.fullmatch(r'FS-\d+',v['number'])])
            for inv in new['invoices']:
                prev=oldinvoices.get(inv['id'])
                if prev:
                    if any(inv[k]!=prev.get(k) for k in inv if k not in ('status','payments','voidReason','voidAt','voidBy')):raise Problem('Las facturas guardadas son inmutables. Anula y crea otra para corregir.')
                    previous_payments=prev['payments']
                    if inv['payments'][:len(previous_payments)]!=previous_payments:raise Problem('Los pagos registrados no se modifican ni eliminan.')
                    added=inv['payments'][len(previous_payments):]
                    if added:
                        if prev['status']!='pending' or inv['status']=='void':raise Problem('Solo se cobra una factura pendiente.')
                        for payment in added:
                            payment['by']=actor['name'];payment['at']=timestamp()
                            self.audit(db,actor,'pago registrado',inv['number']+': '+str(payment['amount'])+' DOP')
                        if sum(round(p['amount']*100) for p in inv['payments'])==round(inv['total']*100):inv['status']='paid'
                    if inv['status']=='void' and prev['status']!='void':
                        if inv['payments']:raise Problem('No se puede anular una factura con pagos registrados.')
                        if not inv['voidReason']:raise Problem('Indica el motivo de anulación.')
                        inv['voidAt']=timestamp();inv['voidBy']=actor['name']
                    elif any(inv[k]!=prev[k] for k in ('voidReason','voidAt','voidBy')):raise Problem('No se puede modificar el registro de anulación.')
                    if inv['status']!=prev['status']:
                        if prev['status']!='pending' or inv['status'] not in ('paid','void'):raise Problem('Solo una factura pendiente puede marcarse pagada o anulada.')
                        self.audit(db,actor,'estado de factura',inv['number']+': '+inv['status'])
                elif not replace:
                    if actor['role']=='operator':raise Problem('Solo administradores o supervisores crean facturas.',403)
                    if inv['jobId'] and not any(j['id']==inv['jobId'] for j in new['jobs']):raise Problem('El trabajo vinculado no existe.')
                    if inv['payments'] or inv['voidReason'] or inv['voidAt'] or inv['voidBy']:raise Problem('Guarda la factura antes de registrar pagos o anularla.')
                    inv['createdAt']=timestamp();inv['createdBy']=actor['name']
                    serial+=1;inv['number']=f'FS-{serial:06d}';inv['status']='pending'
                    inv['company']=new['settings']['company'];inv['contact']=new['settings']['contact']
                    self.audit(db,actor,'factura creada',inv['number'])
            numbers=[v['number'] for v in new['invoices']]
            if any(not re.fullmatch(r'FS-\d{6,}',n) for n in numbers) or len(set(numbers))!=len(numbers):raise Problem('Numeración de facturas inválida o duplicada.')
            serial=max([serial]+[int(n[3:]) for n in numbers])
            db.execute('INSERT OR REPLACE INTO invoice_sequence(id,value) VALUES(1,?)',(serial,))
            oldprofiles={p['id']:p for p in old['profiles']} if old and not replace else {}
            if old and not replace and actor['role']=='operator' and set(oldprofiles)-{p['id'] for p in new['profiles']}:raise Problem('Solo un supervisor o administrador elimina materiales.',403)
            for p in new['profiles']:
                previous=oldprofiles.get(p['id']);p['supervisorOnly']=bool(p.get('supervisorOnly') or (previous or {}).get('supervisorOnly'));same=previous and all(p[k]==previous[k] for k in ('name','source','thickness','k'))
                p['approval']=copy.deepcopy(previous.get('approval',{'status':'draft'})) if same else {'status':'draft','history':copy.deepcopy(previous.get('approval',{}).get('history',[])) if previous else []}
                if previous and not same:
                    p['approval']['history'].append({'at':timestamp(),'by':actor['name'],'action':'edited','note':'Datos modificados; requiere nueva aprobación.'})
                    self.audit(db,actor,'material modificado',p['name'])
            oldjobs={j['id']:j for j in old['jobs']} if old and not replace else {}
            profiles={p['id']:p for p in new['profiles']}
            removed=set(oldjobs)-{j['id'] for j in new['jobs']}
            if actor['role']=='operator' and any(oldjobs[i]['status']=='revisado' for i in removed):raise Problem('Solo supervisores o administradores eliminan trabajos revisados.',403)
            for j in new['jobs']:
                prev=oldjobs.get(j['id'])
                if prev:
                    if any(j[k]!=prev.get(k,'' if k=='profileId' else None) for k in ('input','title','client','notes','material','source','created','profileId')):raise Problem('Las fichas guardadas son inmutables. Usa una copia nueva.')
                    j['materialApproval']=prev.get('materialApproval',{'status':'unverified'});j['createdBy']=prev.get('createdBy','');j['reviewedBy']=prev.get('reviewedBy','');j['reviewedAt']=prev.get('reviewedAt','')
                    if j['status']!=prev['status']:
                        if actor['role']=='operator':raise Problem('Solo un supervisor o administrador revisa trabajos.',403)
                        if j['status']=='revisado':
                            if j['materialApproval'].get('status')!='approved':
                                p=profiles.get(j['profileId'])
                                matches=p and p['thickness']==j['input']['thickness'] and p['k']==j['input']['k'] and p['source']==j['source'] and p['name']==j['material']
                                if not matches or p.get('approval',{}).get('status')!='approved':raise Problem('Aprueba primero el material de este trabajo. Sus datos técnicos deben coincidir con la ficha guardada.')
                                j['materialApproval']=copy.deepcopy(p['approval'])
                            j['reviewedBy']=actor['name'];j['reviewedAt']=timestamp()
                        else:j['reviewedBy']='';j['reviewedAt']=''
                        self.audit(db,actor,'estado de trabajo',j['title']+': '+j['status'])
                else:
                    j['status']='borrador';j['createdBy']=actor['name']
                    if not j['profileId'] and not replace:
                        if len(new['profiles'])>=200:raise Problem('La biblioteca alcanzó 200 materiales. Libera espacio antes de guardar un material personalizado.')
                        profile_id='custom-'+secrets.token_hex(16)
                        name=('Personalizado · '+j['title'])[:100]
                        event={'at':timestamp(),'by':actor['name'],'userId':actor['id'],'action':'request','note':'Ficha creada automáticamente al guardar el trabajo.'}
                        p={'id':profile_id,'name':name,'thickness':j['input']['thickness'],'k':j['input']['k'],'source':j['source'],'supervisorOnly':True,'approval':{'status':'pending','by':actor['name'],'at':event['at'],'note':event['note'],'history':[event]}}
                        new['profiles'].append(p);profiles[profile_id]=p;j['profileId']=profile_id;j['material']=name
                        self.audit(db,actor,'material personalizado creado',name)
                    p=profiles.get(j['profileId'])
                    matches=p and p['thickness']==j['input']['thickness'] and p['k']==j['input']['k'] and p['source']==j['source'] and p['name']==j['material']
                    j['materialApproval']=copy.deepcopy(p['approval']) if matches and not replace else {'status':'unverified'}
            if replace:
                self.audit(db,actor,'respaldo restaurado',f"{len(new['profiles'])} materiales; aprobaciones reiniciadas")
            db.execute('INSERT OR REPLACE INTO workspace VALUES(1,?,?)',(revision+1,json.dumps(new,ensure_ascii=False)))
            return {'state':new,'revision':revision+1}
    def review_material(self,actor,payload):
        action=payload.get('action');material_id=payload.get('id');note=text(payload.get('note',''),1000,True)
        if action not in ('request','approve','reject'):raise Problem('Acción inválida.')
        if action!='request' and actor['role'] not in ('admin','supervisor'):raise Problem('Solo supervisores y administradores aprueban o rechazan.',403)
        with self.db() as db:
            db.execute('BEGIN IMMEDIATE');row=db.execute('SELECT * FROM workspace WHERE id=1').fetchone()
            if not row or payload.get('revision')!=row['revision']:raise Problem('Los datos cambiaron. Recarga y vuelve a revisar.',409)
            state=json.loads(row['data']);p=next((p for p in state['profiles'] if p['id']==material_id),None)
            if not p:raise Problem('Material no encontrado.',404)
            if action=='approve' and p.get('supervisorOnly') and actor['role']!='supervisor':raise Problem('Esta ficha personalizada solo puede ser aprobada por un Supervisor.',403)
            previous=p.get('approval',{});status=previous.get('status','draft')
            if action=='request' and status not in ('draft','rejected'):raise Problem('Solo borradores o rechazados pueden enviarse a revisión.')
            if action!='request' and status!='pending':raise Problem('El material debe estar pendiente de revisión.')
            evidence=None
            if action=='approve':
                e=payload.get('evidence',{});evidence={'press':text(e.get('press'),120,True),'reference':text(e.get('reference'),160,True),'target':number(e.get('target')),'measured':number(e.get('measured')),'tolerance':number(e.get('tolerance'),True)}
                if evidence['tolerance']>4.9:raise Problem('La tolerancia debe estar entre 0 y 4,9 mm.')
                if abs(evidence['measured']-evidence['target'])>evidence['tolerance']+1e-9:raise Problem('La prueba está fuera de tolerancia. No se puede aprobar.')
            event={'at':timestamp(),'by':actor['name'],'userId':actor['id'],'action':action,'note':note}
            if evidence:event['evidence']=evidence
            p['approval']={'status':{'request':'pending','approve':'approved','reject':'rejected'}[action],'by':actor['name'],'at':event['at'],'note':note,'history':previous.get('history',[])+[event]}
            if evidence:p['approval']['evidence']=evidence
            self.audit(db,actor,'material '+action,p['name']+' · '+note)
            db.execute('UPDATE workspace SET data=?,revision=? WHERE id=1',(json.dumps(state,ensure_ascii=False),row['revision']+1))
            return {'state':state,'revision':row['revision']+1}
    def audit_log(self,actor):
        if actor['role']=='operator':raise Problem('Consulta reservada a supervisores.',403)
        with self.db() as db:return [dict(x) for x in db.execute('SELECT * FROM audit ORDER BY id DESC LIMIT 100')]
