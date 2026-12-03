'use strict';
const DEFAULT_APPEARANCE = {theme:'light',accent:'#6554c0',background:'#f4f5fa',card:'#ffffff',ink:'#20263d',sidebar:'#171e38',density:'comfortable',radius:13,fontScale:100};
const roleLabel = role => ({admin:'Administrador',supervisor:'Supervisor',operator:'Operador'})[role];
let setupRequired = false, reviewTarget = null;
function lockSession(message = 'La sesión terminó. Inicia sesión para continuar.') {
  resetInvoice(); detailInvoiceId=null; $('invoice-detail').replaceChildren(); $('invoice-payment-form').reset(); $('invoice-void-form').reset(); $('invoice-detail-error').hidden=true; $('invoice-list').replaceChildren(); $('dashboard-jobs').replaceChildren();
  currentUser = null; csrf = ''; identityEditing=false; state = C.initial(); revision = 0; result = snapshot = null; dirty = false;
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  document.body.classList.add('locked'); $('auth-screen').hidden = false; $('auth-form').reset(); $('auth-password').type='password'; $('auth-confirm').type='password'; $('auth-caps').hidden=true; $('print-report').replaceChildren();
  $('jobs-list').replaceChildren(); $('profiles-list').replaceChildren(); $('users-list').replaceChildren(); $('audit-list').replaceChildren(); $('calc-form').reset();
  $('identity-password').value=''; $('settings-form').reset(); $('profile-form').reset(); $('user-form').reset(); $('password-form').reset(); $('toast').hidden = true;
  document.documentElement.removeAttribute('style'); document.documentElement.dataset.theme = 'light';
  $('auth-title').textContent = setupRequired ? 'Prepara tu taller' : 'Iniciar sesión';
  if (message) error('auth-error', message);
}
async function initializeSession(response) {
  currentUser = response.user; csrf = response.csrf;
  const workspace = await api('workspace'); revision = workspace.revision;
  if (workspace.state) state = C.validate(workspace.state);
  else {
    state = C.initial();
    if (currentUser.role === 'admin') {
      const initial = await api('workspace', {state, revision}); state = C.validate(initial.state); revision = initial.revision;
    } else throw Error('El administrador debe inicializar el taller.');
  }
  $('auth-password').type=$('auth-confirm').type='password'; $('auth-caps').hidden=true;
  document.body.classList.remove('locked'); $('auth-screen').hidden = true; $('auth-form').reset(); $('auth-error').hidden = true;
  refresh(); clearForm(); loadAppearanceForm(); route();
  try { originalRaw = localStorage.getItem(KEY); } catch { originalRaw = null; }
  $('migration-alert').hidden = !originalRaw || currentUser.role !== 'admin';
  if (currentUser.role === 'admin') await loadUsers();
}
async function bootstrap() {
  try {
    const response = await api('session'); setupRequired = response.setupRequired;
    $('auth-title').textContent = setupRequired ? 'Prepara tu taller' : 'Iniciar sesión';
    $('auth-description').textContent = setupRequired ? 'Crea tu cuenta de administrador. Después podrás incorporar a tu equipo.' : 'Accede al espacio de preprensa de este equipo.';
    $('setup-name-field').hidden = $('setup-confirm-field').hidden = !setupRequired;
    $('auth-name').required = $('auth-confirm').required = setupRequired;
    $('auth-password').minLength = setupRequired ? 12 : 1;
    $('auth-password').autocomplete = setupRequired ? 'new-password' : 'current-password';
    $('auth-submit').textContent = setupRequired ? 'Crear mi cuenta de administrador' : 'Entrar';
    if (response.user) await initializeSession(response);
    else if(currentUser)lockSession('Tu sesión venció. Vuelve a entrar con tu usuario y contraseña.');
  } catch (e) { lockSession('No se pudo conectar al taller. Abre Iniciar-FlexoCalc y vuelve a cargar esta página. ' + e.message); }
}
$('auth-show-password').addEventListener('change',()=>{for(const id of ['auth-password','auth-confirm'])$(id).type=$('auth-show-password').checked?'text':'password';});
for(const event of ['keyup','keydown'])$('auth-password').addEventListener(event,e=>{$('auth-caps').hidden=!e.getModifierState('CapsLock');});
$('auth-password').addEventListener('blur',()=>{$('auth-caps').hidden=true;});
$('auth-form').addEventListener('submit', async e => {
  e.preventDefault(); $('auth-error').hidden = true; $('auth-submit').disabled = true;
  try {
    const username = $('auth-username').value.trim(), password = $('auth-password').value;
    if (setupRequired) {
      if (password !== $('auth-confirm').value) throw Error('Las contraseñas no coinciden.');
      await api('setup', {username, password, name:$('auth-name').value.trim()});
      setupRequired = false; $('auth-title').textContent = 'Iniciar sesión'; $('auth-submit').textContent = 'Entrar'; $('auth-description').textContent = 'Accede al espacio de preprensa de este equipo.'; $('setup-name-field').hidden = $('setup-confirm-field').hidden = true; $('auth-name').required = $('auth-confirm').required = false;
    }
    await initializeSession(await api('login', {username, password,remember:$('auth-remember').checked}));
  } catch (e) { error('auth-error', e.message); $('auth-password').value = $('auth-confirm').value = ''; $('auth-password').focus(); }
  finally { $('auth-submit').disabled = false; }
});
$('logout').addEventListener('click', async () => {
  if ((dirty || invoiceDirty) && !await ask('Se descartarán las medidas y el borrador de factura que no hayas guardado. ¿Cerrar sesión?', 'Cerrar sesión')) return;
  try { await api('logout', {}); lockSession(''); await bootstrap(); }
  catch (e) { notice('No se pudo cerrar la sesión del servidor. ' + e.message); }
});
function applyPermissions() {
  $('session-label').textContent = `${currentUser.name} · ${roleLabel(currentUser.role)}`;
  $('users-card').hidden = currentUser.role !== 'admin'; $('audit-card').hidden = currentUser.role === 'operator';
  $('restore').disabled = currentUser.role !== 'admin';
  $('settings-form').querySelectorAll('input,button').forEach(e => e.disabled = currentUser.role !== 'admin');
}
async function loadUsers() {
  try {
    const response = await api('users'), root = $('users-list'); root.replaceChildren();
    for (const u of response.users) {
      const row = el('div', undefined, 'list-item'); row.append(el('strong', u.name), el('p', `${u.username} · ${roleLabel(u.role)} · ${u.active ? 'Activo' : 'Desactivado'}`));
      if (u.id !== currentUser.id) row.append(button(u.active ? 'Desactivar acceso' : 'Reactivar acceso', async () => {
        if (!await ask(`${u.active ? 'Desactivar' : 'Reactivar'} el acceso de ${u.name}. Las sesiones de ese usuario se cerrarán.`, 'Acceso de usuario')) return;
        try { await api('user-status',{id:u.id,active:!u.active}); await loadUsers(); notice('Acceso actualizado.'); } catch(e) {notice(e.message);}
      })); root.append(row);
    }
  } catch(e) {notice(e.message);}
}
$('user-form').addEventListener('submit', async e => {
  e.preventDefault(); $('user-error').hidden = true;
  const submit=e.submitter; submit.disabled=true;
  try { await api('users',{name:$('user-name').value.trim(),username:$('user-username').value.trim(),role:$('user-role').value,password:$('user-password').value}); $('user-form').reset(); await loadUsers(); notice('Usuario creado. Comparte su contraseña inicial por un medio privado.'); }
  catch(e){error('user-error',e.message);} finally{submit.disabled=false;}
});
$('password-form').addEventListener('submit',async e=>{
  e.preventDefault();$('password-error').hidden=true;
  try { if($('password-new').value!==$('password-confirm').value)throw Error('Las contraseñas nuevas no coinciden.');
    await api('password',{current:$('password-current').value,password:$('password-new').value});lockSession('Contraseña cambiada. Inicia sesión con la nueva contraseña.');
  } catch(e){error('password-error',e.message);}
});
$('load-audit').addEventListener('click', async ()=>{
  try { const {events}=await api('audit'); const root=$('audit-list');root.replaceChildren();for(const event of events){const row=el('div',undefined,'list-item');row.append(el('strong',event.action),el('p',`${date(event.created)} · ${event.actor} · ${event.details}`));root.append(row);} }
  catch(e){notice(e.message);}
});
function openReview(p, action) {
  reviewTarget={id:p.id,action,revision};$('review-form').reset();$('review-error').hidden=true;
  $('review-title').textContent=({request:'Solicitar aprobación',approve:'Aprobar material con prueba',reject:'Rechazar material'})[action];
  $('review-material').textContent=`${p.name} · ${fmt(p.thickness)} mm · K ${fmt(p.k)} mm · ${p.source}`;
  $('review-evidence').hidden=action!=='approve';$('review-evidence').querySelectorAll('input').forEach(e=>e.required=action==='approve');
  $('review-submit').textContent=({request:'Enviar a revisión',approve:'Aprobar material',reject:'Registrar rechazo'})[action];$('review-dialog').showModal();
}
$('review-cancel').addEventListener('click',()=>$('review-dialog').close());
$('review-form').addEventListener('submit',async e=>{
  e.preventDefault();$('review-error').hidden=true;$('review-submit').disabled=true;
  try {
    const payload={...reviewTarget,note:$('review-note').value.trim()};
    if(payload.action==='approve') payload.evidence={press:$('review-press').value.trim(),reference:$('review-reference').value.trim(),target:C.number($('review-target').value,'Objetivo'),measured:C.number($('review-measured').value,'Medido'),tolerance:C.number($('review-tolerance').value,'Tolerancia',0,true)};
    if(payload.evidence?.tolerance>4.9) throw Error('La tolerancia debe estar entre 0 y 4,9 mm.');
    const response=await api('material-review',payload);state=C.validate(response.state);revision=response.revision;refresh();applyMaterial();const wasDirty=dirty;invalidate();dirty=wasDirty;$('review-dialog').close();notice('Revisión registrada con usuario y fecha.');
  }catch(e){error('review-error',e.message);}finally{$('review-submit').disabled=false;}
});
$('download-legacy').addEventListener('click',()=>{if(originalRaw)download(originalRaw,'flexocalc-respaldo-anterior.json','application/json');});
$('migrate-local').addEventListener('click',async()=>{
  if(!originalRaw)return;
  try {
    const data=C.validate(JSON.parse(originalRaw));
    if(!await ask(`Importar ${data.jobs.length} trabajos y ${data.profiles.length} materiales de la versión anterior reemplazará los datos actuales. Las aprobaciones se reinician. Se conservará una copia en el navegador.`, 'Importar versión anterior'))return;
    if(await commit(data,true)){clearForm();$('migration-alert').hidden=true;notice('Datos importados. El respaldo anterior permanece en el navegador.');}
  }catch(e){notice('No se importaron datos: '+e.message);}
});
function luminance(color){const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255);return rgb.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);}
function contrast(a,b){const x=[luminance(a),luminance(b)].sort((a,b)=>a-b);return(x[1]+.05)/(x[0]+.05);}
function applyAppearance(value){
  const a={...DEFAULT_APPEARANCE,...value},root=document.documentElement;
  root.removeAttribute('style');root.dataset.theme=a.theme;root.dataset.density=a.density;
  root.style.setProperty('--radius',a.radius+'px');root.style.setProperty('--font-scale',a.fontScale/100);
  if(a.theme==='custom'){
    for(const [key,name] of Object.entries({accent:'--accent',background:'--bg',card:'--card',ink:'--ink',sidebar:'--sidebar-bg'}))root.style.setProperty(name,a[key]);
    root.style.setProperty('--muted',a.ink);root.style.setProperty('--field',a.card);root.style.setProperty('--soft',a.background);
    root.style.setProperty('--line',`color-mix(in srgb, ${a.ink} 24%, ${a.card})`);
    root.style.setProperty('--on-accent',contrast(a.accent,'#ffffff')>=contrast(a.accent,'#10251f')?'#ffffff':'#10251f');
    root.style.setProperty('--sidebar-ink',contrast(a.sidebar,'#ffffff')>=contrast(a.sidebar,'#10251f')?'#ffffff':'#10251f');
  }
}
function loadAppearanceForm(value=currentUser?.appearance||DEFAULT_APPEARANCE){
  const a={...DEFAULT_APPEARANCE,...value};document.querySelectorAll('[name="appearance-theme"]').forEach(e=>e.checked=e.value===a.theme);
  for(const key of ['accent','background','card','ink','sidebar'])$('color-'+key).value=a[key];
  $('appearance-density').value=a.density;$('appearance-radius').value=a.radius;$('appearance-font').value=a.fontScale;previewAppearance();
}
function readAppearance(){return {theme:document.querySelector('[name="appearance-theme"]:checked').value,accent:$('color-accent').value,background:$('color-background').value,card:$('color-card').value,ink:$('color-ink').value,sidebar:$('color-sidebar').value,density:$('appearance-density').value,radius:Number($('appearance-radius').value),fontScale:Number($('appearance-font').value)};}
function previewAppearance(){
  const a=readAppearance();$('custom-colors').hidden=a.theme!=='custom';$('radius-output').textContent=a.radius+' px';$('font-output').textContent=a.fontScale+' %';$('appearance-error').hidden=true;
  if(a.theme==='custom' && (Math.min(contrast(a.ink,a.card),contrast(a.ink,a.background))<4.5||Math.min(contrast(a.accent,a.card),contrast(a.accent,a.background))<3)){error('appearance-error','Aumenta el contraste: texto mínimo 4,5:1 y color principal mínimo 3:1 con ambos fondos. La vista previa conserva el último tema legible.');return;}
  applyAppearance(a);
}
$('appearance-form').addEventListener('input',previewAppearance);
$('appearance-form').addEventListener('change',previewAppearance);
$('appearance-form').addEventListener('submit',async e=>{
  e.preventDefault();try{const response=await api('appearance',readAppearance());currentUser.appearance=response.appearance;applyAppearance(response.appearance);notice('Apariencia guardada en tu cuenta.');}catch(e){error('appearance-error',e.message);}
});
$('appearance-reset').addEventListener('click',()=>loadAppearanceForm(DEFAULT_APPEARANCE));
$('appearance-cancel').addEventListener('click',()=>loadAppearanceForm());
let sessionCheckPending=false,lastSessionCheck=0;
async function checkResumedSession(){
  if(!currentUser||saving||sessionCheckPending||document.visibilityState==='hidden'||Date.now()-lastSessionCheck<5000)return;
  sessionCheckPending=true;lastSessionCheck=Date.now();const userId=currentUser.id;
  try{
    const response=await api('session');
    if(currentUser?.id!==userId)return;
    if(!response.user)lockSession('Tu sesión venció. Vuelve a entrar con tu usuario y contraseña; tus registros guardados se conservan.');
    else if(response.user.id!==userId)lockSession('La cuenta cambió en otra ventana. Vuelve a iniciar sesión.');
    else csrf=response.csrf;
  }catch(e){notice(e.message);}finally{sessionCheckPending=false;}
}
window.addEventListener('focus',checkResumedSession);
window.addEventListener('pageshow',checkResumedSession);
document.addEventListener('visibilitychange',checkResumedSession);
bootstrap();
