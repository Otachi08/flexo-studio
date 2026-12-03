#!/usr/bin/env python3
"""FlexoCalc local server. Python 3.8+, no third-party dependencies."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from http.cookies import SimpleCookie
from pathlib import Path
from urllib.parse import urlsplit, unquote
import argparse
import json
import webbrowser
from backend import Store, Problem, SESSION_SECONDS, REMEMBER_SECONDS

ROOT=Path(__file__).resolve().parent
STATIC={'index.html','styles.css','core.js','app.js','account.js','billing.js','manifest.json','icon.svg','sw.js','icons/icon-192.png','icons/icon-512.png'}
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(ROOT),**kwargs)
    def log_message(self,format,*args):pass  # Never log credentials, session tokens or request bodies.
    def end_headers(self):
        self.send_header('X-Content-Type-Options','nosniff');self.send_header('X-Frame-Options','DENY');self.send_header('Cache-Control','no-store');self.send_header('Referrer-Policy','no-referrer')
        super().end_headers()
    def host_ok(self):
        return self.headers.get('Host') in (f'127.0.0.1:{self.server.server_port}',f'localhost:{self.server.server_port}')
    def respond(self,data,status=200,cookie=None):
        body=json.dumps(data,ensure_ascii=False).encode();self.send_response(status);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Content-Length',str(len(body)))
        if cookie:self.send_header('Set-Cookie',cookie)
        self.end_headers();self.wfile.write(body)
    def token(self):
        try:c=SimpleCookie(self.headers.get('Cookie',''));return c['fc_session'].value if 'fc_session' in c else ''
        except Exception:return ''
    def do_HEAD(self):
        path=unquote(urlsplit(self.path).path).lstrip('/') or 'index.html'
        if not self.host_ok() or path not in STATIC:self.send_error(404);return
        super().do_HEAD()
    def do_GET(self):
        if not self.host_ok():self.respond({'error':'Host no autorizado.'},403);return
        path=urlsplit(self.path).path
        if path.startswith('/api/'):
            try:
                store=self.server.store
                if path=='/api/health':return self.respond({'app':'FlexoCalc','version':'2.5.1'})
                if path=='/api/session':
                    try:user,csrf=store.session(self.token())
                    except Problem:user=csrf=None
                    return self.respond({'setupRequired':not store.configured(),'user':user,'csrf':csrf})
                user,csrf=store.session(self.token())
                if path=='/api/workspace':return self.respond(store.get_workspace())
                if path=='/api/users':return self.respond({'users':store.users(user)})
                if path=='/api/audit':return self.respond({'events':store.audit_log(user)})
                raise Problem('Ruta no encontrada.',404)
            except Problem as e:self.respond({'error':str(e)},e.status)
            return
        if (unquote(path).lstrip('/') or 'index.html') not in STATIC:self.send_error(404);return
        super().do_GET()
    def do_POST(self):
        try:
            if not self.host_ok() or self.headers.get('Origin')!=f'http://{self.headers.get("Host")}':raise Problem('Origen no autorizado.',403)
            if self.headers.get('Content-Type','').split(';')[0]!='application/json':raise Problem('Se requiere JSON.',415)
            size=int(self.headers.get('Content-Length','0'))
            if size<=0 or size>10000000:raise Problem('Tamaño de solicitud inválido.',413)
            data=json.loads(self.rfile.read(size))
            if not isinstance(data,dict):raise Problem('Solicitud inválida.')
            path=urlsplit(self.path).path;store=self.server.store
            if path=='/api/setup':return self.respond(store.add_user(data),201)
            if path=='/api/login':
                token,response=store.login(data.get('username'),data.get('password'),data.get('remember',False))
                return self.respond(response,cookie=f'fc_session={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={REMEMBER_SECONDS if data.get("remember",False) else SESSION_SECONDS}')
            user,csrf=store.session(self.token())
            import hmac
            if not hmac.compare_digest(self.headers.get('X-CSRF-Token',''),csrf):raise Problem('Token de sesión inválido. Recarga la página.',403)
            if path=='/api/logout':
                store.logout(self.token());return self.respond({'ok':True},cookie='fc_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')
            if path=='/api/workspace':return self.respond(store.save_workspace(user,data))
            if path=='/api/material-review':return self.respond(store.review_material(user,data))
            if path=='/api/users':return self.respond(store.add_user(data,user),201)
            if path=='/api/user-status':return self.respond(store.disable(user,data.get('id'),data.get('active')))
            if path=='/api/password':return self.respond(store.change_password(user,data.get('current'),data.get('password')),cookie='fc_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')
            if path=='/api/appearance':return self.respond({'appearance':store.save_appearance(user,data)})
            raise Problem('Ruta no encontrada.',404)
        except Problem as e:self.respond({'error':str(e)},e.status)
        except (ValueError,TypeError,KeyError):self.respond({'error':'Solicitud inválida.'},400)
        except Exception:self.respond({'error':'No se pudo completar la operación. Revisa el espacio y permisos del equipo.'},500)

def create_server(port=8765,data_dir=None):
    store=Store(Path(data_dir or ROOT/'data')/'flexocalc.sqlite3')
    server=ThreadingHTTPServer(('127.0.0.1',port),Handler);server.store=store;return server

def recover_access(database):
    """Interactive, local maintenance only; no recovery route is exposed over HTTP."""
    from getpass import getpass
    if not database.exists():
        print('No se encontró la base local. Abre la recuperación desde la carpeta de tu taller.')
        return 1
    store=Store(database)
    with store.db() as db:
        users=db.execute('SELECT username,name,active FROM users ORDER BY username').fetchall()
    print('RECUPERAR ACCESO · FLEXO STUDIO')
    print('Esta operación requiere acceso autorizado al equipo. No borra trabajos ni facturas.')
    print('Base local: '+str(database.resolve()))
    for user in users:
        print('  '+user['username']+' · '+user['name']+(' (cuenta desactivada)' if not user['active'] else ''))
    try:
        username=input('Usuario que deseas recuperar (vacío para cancelar): ').strip().lower()
        if not username:return 0
        user=next((u for u in users if u['username']==username),None)
        if not user:raise Problem('Ese usuario no existe en esta copia del taller.')
        if not user['active']:raise Problem('La cuenta está desactivada. Un administrador debe habilitarla.')
        password=getpass('Nueva contraseña (mínimo 12 caracteres; no se muestra al escribir): ')
        if password!=getpass('Repite la nueva contraseña: '):raise Problem('Las contraseñas no coinciden; no se modificó el acceso.')
        store.reset_password_local(username,password)
        print('Acceso recuperado para '+username+'. Entra con tu nueva contraseña. Tus datos se conservan.')
        return 0
    except (EOFError,KeyboardInterrupt):
        print('\nRecuperación cancelada.');return 1
    except Problem as error:
        print(str(error));return 1

def main():
    parser=argparse.ArgumentParser(description='FlexoCalc local, sin internet.');parser.add_argument('--port',type=int,default=8765);parser.add_argument('--data-dir',type=Path);parser.add_argument('--no-browser',action='store_true');parser.add_argument('--reset-password',metavar='USUARIO');parser.add_argument('--recover-access',action='store_true');args=parser.parse_args()
    if args.recover_access:
        result=recover_access(Path(args.data_dir or ROOT/'data')/'flexocalc.sqlite3')
        try:input('Pulsa Enter para cerrar. ')
        except (EOFError,KeyboardInterrupt):pass
        return result
    if args.reset_password:
        from getpass import getpass
        database=Path(args.data_dir or ROOT/'data')/'flexocalc.sqlite3'
        if not database.exists():print('No se encontró la base de datos local.');return 1
        print('Recuperación local: cerrará todas las sesiones de ese usuario. Requiere acceso autorizado a la base del equipo.')
        password=getpass('Nueva contraseña (mínimo 12 caracteres): ')
        if password!=getpass('Repetir contraseña: '):print('Las contraseñas no coinciden.');return 1
        try:Store(database).reset_password_local(args.reset_password,password)
        except Problem as error:print(str(error));return 1
        print('Contraseña actualizada; sesiones anteriores cerradas.');return 0
    try:server=create_server(args.port,args.data_dir)
    except OSError as error:
        import errno
        if error.errno==errno.EADDRINUSE:
            from urllib.request import build_opener,ProxyHandler
            try:
                with build_opener(ProxyHandler({})).open(f'http://127.0.0.1:{args.port}/api/health',timeout=2) as response:
                    health=json.load(response)
                if health.get('app')=='FlexoCalc' and health.get('version')=='2.5.1':
                    url=f'http://127.0.0.1:{args.port}/index.html?v=2.5.1'
                    if not args.no_browser:webbrowser.open(url)
                    print('FlexoCalc ya está abierto: '+url);return 0
            except Exception:pass
        print('No se pudo iniciar. Revisa el puerto o los permisos de la carpeta de datos. Cierra el lanzador anterior antes de actualizar.');return 1
    url=f'http://127.0.0.1:{server.server_port}/index.html?v=2.5.1'
    print(f'FlexoCalc Pro 2.2: {url}\nMantén esta ventana abierta. Ctrl+C para cerrar. No requiere internet.')
    if not args.no_browser:webbrowser.open(url)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()
    return 0
if __name__=='__main__':raise SystemExit(main())
