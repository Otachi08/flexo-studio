'use strict';
const C = FlexoCore, $ = id => document.getElementById(id), KEY = 'flexocalc.workspace.v2';
const fmt = (n, digits = 3) => n.toLocaleString('es', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const date = s => new Date(s).toLocaleString('es');
const uid = () => globalThis.crypto?.randomUUID?.() || `fc-${Date.now()}-${Math.random().toString(36).slice(2)}`;
let currentUser = null, csrf = '', revision = 0, saving = false, identityEditing = false, reviewJobId = null;
let state = C.initial(), result = null, snapshot = null, dirty = false, originalRaw = null, blocked = false, toastTimer, oldUnit = 'mm';
function notice(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 5500); }
function error(id, message) { $(id).textContent = message; $(id).hidden = false; }
async function api(path, data) {
  const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),10000);
  let response;
  try { response = await fetch('/api/' + path, { method: data === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', signal:controller.signal, headers: data === undefined ? {} : {'Content-Type':'application/json', 'X-CSRF-Token':csrf}, body: data === undefined ? undefined : JSON.stringify(data) }); }
  catch { throw Error('No se pudo conectar al programa local. Abre Iniciar-FlexoCalc y vuelve a intentar.'); }
  finally { clearTimeout(timeout); }
  let body; try { body = await response.json(); } catch { throw Error('Inicia FlexoCalc con su lanzador local para utilizar las cuentas.'); }
  if (!response.ok) { if (response.status === 401 && currentUser) { lockSession(); } throw Error(body.error || 'No se pudo completar la operación.'); }
  return body;
}
async function commit(next, recovery = false, currentPassword = '') {
  if (saving) { notice('Espera a que termine el guardado actual.'); return false; }
  if (!currentUser) return false;
  saving = true;
  try {
    next = C.validate(next);
    const response = await api('workspace', {state: next, revision, restore: recovery, currentPassword});
    state = C.validate(response.state); revision = response.revision; blocked = false; $('storage-alert').hidden = true; refresh(); return true;
  } catch (e) { error('storage-alert', `No se guardaron los cambios. ${e.message}`); return false; }
  finally { saving = false; }
}
function el(tag, content, cls) { const e = document.createElement(tag); if (content !== undefined) e.textContent = content; if (cls) e.className = cls; return e; }
function button(label, action) { const b = el('button', label, 'secondary'); b.type = 'button'; b.addEventListener('click', action); return b; }
function ask(message, title = 'Confirmar acción') {
  $('confirm-title').textContent = title; $('confirm-message').textContent = message;
  const d = $('confirm-dialog'); d.returnValue = ''; d.showModal();
  return new Promise(resolve => d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true }));
}
function download(content, name, type) { const url = URL.createObjectURL(new Blob([content], { type })); const a = el('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500); }
function route() {
  const view = ['dashboard', 'calculator', 'jobs', 'billing', 'materials', 'settings', 'guide'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'dashboard';
  if (view !== 'settings' && currentUser) applyAppearance(currentUser.appearance);
  document.querySelectorAll('.view').forEach(s => s.hidden = s.id !== `view-${view}`);
  document.querySelectorAll('[data-view]').forEach(a => { if (a.dataset.view === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.title = `${$('view-' + view).querySelector('h1').textContent} · Flexo Studio`;
}
window.addEventListener('hashchange', () => { route(); $('main').focus(); });
function invalidate() { result = null; snapshot = null; dirty = true; $('result-filled').hidden = true; $('result-empty').hidden = false; $('result-status').textContent = 'POR PREPARAR'; $('calc-error').hidden = true; $('print-report').replaceChildren(); }
function methodVisibility() { $('direct-fields').hidden = $('method').value !== 'directo'; $('sleeve-fields').hidden = $('method').value !== 'manga'; }
function materialOptions() {
  const current = $('material').value; $('material').replaceChildren();
  for (const p of state.profiles) { const o = el('option', `${p.name} · ${approvalLabel(p.approval?.status)}`); o.value = p.id; $('material').append(o); }
  const custom = el('option', 'Configuración personalizada'); custom.value = 'custom'; $('material').append(custom);
  $('material').value = state.profiles.some(p => p.id === current) ? current : 'custom';
}
function applyMaterial() {
  const p = state.profiles.find(p => p.id === $('material').value);
  $('thickness').readOnly = !!p; $('k').readOnly = !!p;
  $('custom-source-field').hidden = !!p;
  if (p) { $('thickness').value = p.thickness; $('k').value = p.k; }
  $('material-approval-hint').textContent = p?.approval?.status === 'approved' ? `Material aprobado por ${p.approval.by} · ${date(p.approval.at)}` : 'Material sin aprobación vigente. Puedes calcular un borrador; la revisión del trabajo requiere un perfil aprobado.';
  $('material-source').textContent = p ? p.source : 'Introduce el espesor y la K en milímetros, aunque las medidas del trabajo estén en pulgadas.';
}
function readInput() { return { method: $('method').value, unit: $('unit').value, repeat: $('repeat').value, diameter: $('diameter').value, tape: $('tape').value, thickness: $('thickness').value, k: $('k').value, axis: $('axis').value, artwork: $('artwork').value }; }
function buildJob() {
  if (!result || !snapshot) throw Error('Calcula de nuevo antes de guardar.');
  return C.job({ ...snapshot, id: uid(), created: new Date().toISOString(), title: $('job-title').value.trim() || 'Cálculo sin nombre', client: $('client').value.trim(), notes: $('notes').value.trim(), status: 'borrador' });
}
function displayResult(r) {
  $('result-filled').hidden = false; $('result-empty').hidden = true; $('result-status').textContent = 'CALCULADO';
  $('result-axis').textContent = snapshot.input.axis; $('result-scale').textContent = fmt(r.scale) + '%';
  $('result-instruction').textContent = `Aplica esta escala en ${snapshot.input.axis}. Conserva el otro eje al 100 %. Confirma la orientación del archivo.`;
  $('result-d').textContent = fmt(r.D) + ' mm'; $('result-l').textContent = fmt(r.L) + ' mm'; $('result-k').textContent = fmt(r.K) + ' mm'; $('result-reduction').textContent = fmt(r.reduction) + '%';
  $('artwork-result').hidden = r.artwork === null;
  if (r.artwork !== null) $('artwork-result').textContent = `Diseño: ${fmt(r.artwork)} mm → ${fmt(r.corrected)} mm en el eje ${snapshot.input.axis}.`;
  $('save-job').disabled = false; $('save-job').textContent = 'Guardar trabajo';
}
$('calc-form').addEventListener('input', invalidate);
$('calc-form').addEventListener('change', invalidate);
$('method').addEventListener('change', methodVisibility);
$('material').addEventListener('change', applyMaterial);
$('unit').addEventListener('change', e => {
  e.stopPropagation(); invalidate();
  const next = $('unit').value;
  const converted = {};
  try { for (const id of ['repeat','diameter','tape','artwork']) if ($(id).value.trim()) converted[id] = C.number($(id).value, 'Medida', 0, true) * (oldUnit === 'mm' ? 1 / 25.4 : 25.4); }
  catch (e) { $('unit').value = oldUnit; error('calc-error', 'Corrige las medidas antes de cambiar de unidad.'); return; }
  for (const [id, v] of Object.entries(converted)) $(id).value = String(Number(v.toFixed(10)));
  oldUnit = next; document.querySelectorAll('[data-unit]').forEach(e => e.textContent = next);
});
$('calc-form').addEventListener('submit', e => {
  e.preventDefault();
  try {
    const input = readInput(), r = C.calculate(input), profile = state.profiles.find(p => p.id === $('material').value);
    const source = profile?.source || $('custom-source').value.trim() || 'K personalizada sin referencia; pendiente de validar.';
    snapshot = { input, material: profile?.name || 'Material personalizado', source, profileId: profile?.id || '', materialApproval: profile?.approval || {status:'unverified'} };
    result = r; $('calc-error').hidden = true; displayResult(r); renderReport(buildJob());
  } catch (e) { result = null; snapshot = null; $('result-filled').hidden = true; $('result-empty').hidden = false; error('calc-error', e.message); }
});
function clearForm() {
  $('calc-form').reset(); oldUnit = 'mm'; document.querySelectorAll('[data-unit]').forEach(e => e.textContent = 'mm');
  $('material').value = state.profiles.find(p => p.id === 'sample-170')?.id || state.profiles[0]?.id || 'custom'; applyMaterial(); methodVisibility(); invalidate(); dirty = false;
}
$('reset').addEventListener('click', async () => { if (dirty && !await ask('Se limpiarán los datos de el formulario de preprensa que no hayas guardado.', 'Limpiar calculadora')) return; clearForm(); });
$('example').addEventListener('click', async () => {
  if (dirty && !await ask('El ejemplo reemplazará las medidas de el formulario de preprensa.', 'Cargar ejemplo')) return;
  clearForm(); $('job-title').value = 'Ejemplo · etiqueta de café'; $('repeat').value = '400'; $('artwork').value = '100';
  $('material').value = 'custom'; applyMaterial(); $('thickness').value = '1.70'; $('k').value = '9.89'; $('custom-source').value = 'Ejemplo didáctico. Validar K antes de producción.'; dirty = true; $('calc-form').requestSubmit();
});
$('save-job').addEventListener('click', async () => {
  try {
    if (!$('job-title').value.trim()) { error('calc-error', 'Asigna un nombre al trabajo antes de guardarlo.'); $('job-title').focus(); return; }
    if (state.jobs.length >= 2000) throw Error('Límite de 2.000 trabajos. Exporta un respaldo y elimina los que ya no necesites.');
    const j = buildJob();
    if (await commit({ ...state, jobs: [j, ...state.jobs] })) { dirty = false; $('save-job').disabled = true; $('save-job').textContent = 'Trabajo guardado'; const saved=state.jobs.find(x=>x.id===j.id); if(saved)renderReport(saved); notice(j.profileId?'Trabajo guardado en el taller.':'Trabajo y ficha base creados. El nuevo material está pendiente de aprobación por un Supervisor.'); }
  } catch (e) { error('calc-error', e.message); }
});
$('copy').addEventListener('click', async () => {
  if (!result) return;
  const r = result, text = `Flexo Studio | ${$('job-title').value || 'Cálculo'} | D=${fmt(r.D)} mm | K=${fmt(r.K)} mm | L=${fmt(r.L)} mm | Escala ${snapshot.input.axis}=${fmt(r.scale)}% | Reducción=${fmt(r.reduction)}% | ${snapshot.source}`;
  try { await navigator.clipboard.writeText(text); notice('Resultado copiado.'); }
  catch { download(text, 'flexocalc-resultado.txt', 'text/plain;charset=utf-8'); notice('Portapapeles no disponible. Se descargó el resultado en texto.'); }
});
function renderReport(j, target = 'print-report') {
  const root = $(target); root.replaceChildren();
  root.append(el('div', state.settings.company || 'Flexo Studio', 'report-brand'), el('p', state.settings.contact), el('h1', 'Ficha de preprensa'), el('p', `${j.title} · ${j.client || 'Sin cliente especificado'}`), el('p', `${date(j.created)} · ${j.status === 'revisado' ? 'Aprobado' : 'Pendiente de aprobación'}`));
  const table = el('table');
  const rows = [['Trabajo / ID', j.id], ['Estado', j.status === 'revisado' ? 'Aprobado' : 'Pendiente de aprobación'], ['Aprobado por', j.reviewedBy || '—'], ['Fecha de aprobación', j.reviewedAt ? date(j.reviewedAt) : '—'], ['Autor', j.createdBy || currentUser?.name || ''], ['Material', j.material], ['Aprobación del material', approvalLabel(j.materialApproval?.status) + (j.materialApproval?.by ? ' · ' + j.materialApproval.by + ' · ' + date(j.materialApproval.at) : '')], ['Procedencia de K', j.source], ['Método', j.input.method === 'directo' ? 'Desarrollo final de impresión' : 'Diámetro exterior de manga vacía'], ['Unidad de entrada', j.input.unit], ['Espesor del cliché', fmt(j.result.thickness) + ' mm']];
  if (j.input.method === 'manga') rows.push(['Diámetro de manga', fmt(j.result.diameter) + ' mm'], ['Cinta de montaje', fmt(j.result.tape) + ' mm']);
  rows.push(['Desarrollo final D', fmt(j.result.D) + ' mm'], ['Constante K', fmt(j.result.K) + ' mm'], ['Repetición plana L', fmt(j.result.L) + ' mm'], ['Reducción', fmt(j.result.reduction) + '%']);
  if (j.result.artwork !== null) rows.push(['Diseño original → compensado', `${fmt(j.result.artwork)} mm → ${fmt(j.result.corrected)} mm`]);
  for (const row of rows) { const tr = el('tr'); row.forEach(value => tr.append(el('td', value))); table.append(tr); }
  root.append(table); const section = el('section'); section.append(el('h2', `Escala del eje ${j.input.axis}`), el('div', fmt(j.result.scale) + '%', 'report-scale'), el('p', 'Conservar el otro eje al 100 %. Confirmar el eje de avance; evitar doble compensación en el RIP.')); root.append(section);
  if (j.notes) root.append(el('h2', 'Observaciones'), el('p', j.notes, 'report-notes'));
  root.append(el('p', 'L = D − K · Escala = (L / D) × 100. En manga: D = π × (Ø + 2 × cinta + 2 × cliché). Validar K y resultado con el montaje real antes de producción. La repetición plana no especifica corte ni junta. Flexo Studio 2.4.2.', 'report-foot'));
}
$('print').addEventListener('click', () => { if (result) { renderReport(buildJob()); window.print(); } });
window.addEventListener('beforeprint', () => { if (!$('print-report').childElementCount) { $('print-report').append(el('h1', 'Flexo Studio'), el('p', 'Calcula un resultado o abre la ficha de un trabajo guardado para imprimirla.')); } });
async function reuse(j) {
  if (dirty && !await ask('El trabajo guardado reemplazará los datos actuales de el formulario de preprensa.', 'Cargar una copia')) return;
  clearForm(); $('job-title').value = j.title; $('client').value = j.client; $('notes').value = j.notes;
  for (const key of ['method', 'unit', 'repeat', 'diameter', 'tape', 'thickness', 'k', 'axis', 'artwork']) $(key).value = j.input[key] ?? '';
  oldUnit = j.input.unit; document.querySelectorAll('[data-unit]').forEach(e => e.textContent = oldUnit);
  $('material').value = 'custom'; applyMaterial(); $('custom-source').value = j.source; methodVisibility();
  snapshot = { input: { ...j.input }, material: j.material, source: j.source, profileId: '', materialApproval: {status:'unverified'} };
  const match = state.profiles.find(p => p.id === j.profileId && p.k === j.input.k && p.thickness === j.input.thickness && p.source === j.source && p.name === j.material);
  if (match) { $('material').value = match.id; applyMaterial(); snapshot.profileId = match.id; snapshot.materialApproval = match.approval; } result = C.calculate(j.input); displayResult(result); renderReport(j); dirty = true; location.hash = 'calculator';
}
function renderJobs() {
  const root = $('jobs-list'), query = $('search').value.toLocaleLowerCase('es').trim(), filter = $('status-filter').value; root.replaceChildren();
  const jobs = state.jobs.filter(j => `${j.title} ${j.client}`.toLocaleLowerCase('es').includes(query) && (filter === 'all' || j.status === filter));
  if (!jobs.length) root.append(el('div', state.jobs.length ? 'No hay trabajos con esos filtros.' : 'Tu primer trabajo empieza en Preprensa. Guarda un resultado para verlo aquí.', 'empty-list'));
  for (const j of jobs) {
    const card = el('article', undefined, 'list-item'), header = el('div', undefined, 'job-header'); header.append(el('h3', j.title), el('span', j.status === 'revisado' ? 'Aprobado' : 'Pendiente de aprobación', 'status'));
    card.append(header, el('p', `${j.client || 'Sin cliente'} · ${date(j.created)} · ${j.material}`), el('p', `D ${fmt(j.result.D)} mm · K ${fmt(j.result.K)} mm · Escala ${j.input.axis}: ${fmt(j.result.scale)}%`));
    const actions = el('div', undefined, 'result-actions');
    actions.append(button('Facturar', () => invoiceFromJob(j)), button('Usar como base', () => reuse(j)), button(j.status === 'revisado' ? 'Ver comprobante aprobado' : 'Revisar y aprobar trabajo', () => openJobReview(j.id)), button('Ficha / PDF', () => { renderReport(j); window.print(); }));
    if (j.status === 'revisado' && currentUser.role !== 'operator') actions.append(button('Volver a pendiente', async () => {
      if (!await ask('Se retirará la aprobación de este trabajo. La acción quedará registrada.', 'Retirar aprobación')) return;
      await commit({ ...state, jobs: state.jobs.map(x => x.id === j.id ? { ...x, status:'borrador' } : x) });
    }));
    actions.append(button('Eliminar', async () => { if (await ask(`Se eliminará “${j.title}”. Puedes conservarlo primero en un respaldo.`, 'Eliminar trabajo')) if (await commit({ ...state, jobs: state.jobs.filter(x => x.id !== j.id) })) notice('Trabajo eliminado.'); })); card.append(actions); root.append(card);
  }
}
$('search').addEventListener('input', renderJobs); $('status-filter').addEventListener('change', renderJobs);
$('export-csv').addEventListener('click', () => { if (!state.jobs.length) return notice('No hay trabajos para exportar.'); download(C.csv(state.jobs), 'flexocalc-trabajos.csv', 'text/csv;charset=utf-8'); });
function resetProfile() { $('profile-form').reset(); $('profile-id').value = ''; $('profile-heading').textContent = 'Nuevo perfil'; $('profile-error').hidden = true; }
function approvalLabel(status) { return ({draft:'Borrador',pending:'Pendiente de revisión',approved:'Aprobado',rejected:'Rechazado',unverified:'Sin verificar'})[status] || 'Borrador'; }
function renderProfiles() {
  const root = $('profiles-list'); root.replaceChildren();
  const filter = $('material-status-filter').value;
  const profiles = state.profiles.filter(p => filter === 'all' || (p.approval?.status || 'draft') === filter);
  if (!profiles.length) root.append(el('p', 'No hay materiales en este estado.'));
  for (const p of profiles) {
    const a = p.approval || {status:'draft'}, card = el('article', undefined, 'list-item'), heading = el('div', undefined, 'job-header');
    heading.append(el('h3', p.name), el('span', approvalLabel(a.status), 'status approval-' + a.status));
    card.append(heading, el('p', `${fmt(p.thickness)} mm · K ${fmt(p.k)} mm`), el('p', p.source));
    if (a.by) card.append(el('p', `${a.by} · ${date(a.at)} · ${a.note}`, 'hint'));
    if (a.evidence) card.append(el('p', `${a.evidence.press} · ${a.evidence.reference} · Objetivo ${fmt(a.evidence.target)} / Medido ${fmt(a.evidence.measured)} mm · Tolerancia ±${fmt(a.evidence.tolerance)} mm`, 'hint'));
    const actions = el('div', undefined, 'result-actions');
    actions.append(button('Editar', () => { $('profile-id').value = p.id; $('profile-name').value = p.name; $('profile-thickness').value = p.thickness; $('profile-k').value = p.k; $('profile-source').value = p.source; $('profile-heading').textContent = 'Editar perfil · requiere nueva aprobación si cambia'; $('profile-error').hidden = true; $('profile-name').focus(); }));
    if (['draft','rejected'].includes(a.status)) actions.append(button('Solicitar aprobación', () => openReview(p, 'request')));
    if(p.supervisorOnly) card.append(el('p','Ficha base personalizada · aprobación exclusiva de Supervisor','hint'));
    if (a.status === 'pending' && currentUser?.role !== 'operator') {
      if(!p.supervisorOnly || currentUser.role==='supervisor') actions.append(button('Aprobar con prueba', () => openReview(p, 'approve')));
      actions.append(button('Rechazar', () => openReview(p, 'reject')));
    }
    if (currentUser?.role !== 'operator') actions.append(button('Eliminar', async () => {
      if (!await ask(`Eliminar “${p.name}” de la biblioteca. Las fichas guardadas conservarán sus datos.`, 'Eliminar material')) return;
      const selected = $('material').value === p.id;
      if (await commit({ ...state, profiles: state.profiles.filter(x => x.id !== p.id) })) { if (selected) { $('material').value = 'custom'; $('custom-source').value = p.source; applyMaterial(); invalidate(); } resetProfile(); notice('Perfil eliminado.'); }
    }));
    card.append(actions);
    if (a.history?.length) { const details = el('details'), summary = el('summary', `Historial de revisión (${a.history.length})`); details.append(summary); for (const h of [...a.history].reverse()) details.append(el('p', `${date(h.at)} · ${h.by} · ${({request:'Solicitud',approve:'Aprobación',reject:'Rechazo',edited:'Edición'})[h.action] || h.action}: ${h.note}`, 'hint')); card.append(details); }
    root.append(card);
  }
}
$('material-status-filter').addEventListener('change', renderProfiles);
$('profile-cancel').addEventListener('click', resetProfile);
$('profile-form').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    const id = $('profile-id').value || uid(), editing = !!$('profile-id').value;
    if (!editing && state.profiles.length >= 200) throw Error('Límite de 200 perfiles alcanzado.');
    const p = C.profile({ id, name: $('profile-name').value, thickness: $('profile-thickness').value, k: $('profile-k').value, source: $('profile-source').value });
    const selected = $('material').value === id;
    if (await commit({ ...state, profiles: editing ? state.profiles.map(x => x.id === id ? p : x) : [...state.profiles, p] })) { if (selected) { applyMaterial(); invalidate(); } resetProfile(); notice('Perfil guardado. Las fichas anteriores conservan sus valores.'); }
  } catch (e) { error('profile-error', e.message); }
});
function renderIdentity() {
  const registered=Boolean(state.settings.company || state.settings.contact), admin=currentUser?.role==='admin';
  $('company').readOnly=$('contact').readOnly=registered&&!identityEditing;
  $('identity-status').textContent=registered ? 'Empresa registrada. Para cambiar el nombre o correo necesitas tu contraseña de administrador.' : 'Registra el nombre y correo de la empresa una sola vez. Después quedarán protegidos.';
  $('identity-save').hidden=registered&&!identityEditing;
  $('identity-edit').hidden=!registered||identityEditing||!admin;
  $('identity-cancel').hidden=!identityEditing;
  $('identity-password-field').hidden=!registered||!identityEditing;
  $('identity-password').required=registered&&identityEditing;
  $('identity-save').textContent=registered?'Guardar cambios':'Registrar empresa';
}
$('identity-edit').addEventListener('click',()=>{identityEditing=true;renderIdentity();$('company').focus();});
$('identity-cancel').addEventListener('click',()=>{identityEditing=false;$('company').value=state.settings.company;$('contact').value=state.settings.contact;$('identity-password').value='';$('identity-error').hidden=true;renderIdentity();});
$('settings-form').addEventListener('submit',async e=>{
  e.preventDefault();$('identity-error').hidden=true;$('identity-save').disabled=true;
  try {
    const saved=await commit({...state,settings:{...state.settings,company:$('company').value.trim(),contact:$('contact').value.trim()}},false,$('identity-password').value);
    if(saved){identityEditing=false;renderIdentity();notice('Datos de la empresa guardados y protegidos.');}
    else error('identity-error',$('storage-alert').textContent);
  } finally {$('identity-password').value='';$('identity-save').disabled=currentUser?.role!=='admin';}
});
function openJobReview(id) {
  reviewJobId=id; updateJobReceipt(); $('job-review-dialog').showModal();
}
function updateJobReceipt() {
  const job=state.jobs.find(j=>j.id===reviewJobId); if(!job)return;
  renderReport(job,'job-review-receipt');
  const approved=job.status==='revisado',allowed=currentUser?.role!=='operator',materialOK=job.materialApproval?.status==='approved'||state.profiles.some(p=>p.id===job.profileId&&p.approval?.status==='approved'&&p.thickness===job.input.thickness&&p.k===job.input.k&&p.source===job.source&&p.name===job.material);
  $('job-review-title').textContent=approved?'Comprobante aprobado':'Revisar comprobante';
  $('job-review-check').checked=false;$('job-review-check-field').hidden=approved||!allowed||!materialOK;
  $('job-review-accept').hidden=approved||!allowed||!materialOK;$('job-review-accept').disabled=true;
  $('job-review-help').textContent=approved?`Aprobado por ${job.reviewedBy || 'el taller'}${job.reviewedAt?' · '+date(job.reviewedAt):''}.`:!allowed?'Solo un supervisor o administrador puede aprobar este trabajo.':!materialOK?'Aprueba primero su material en Materiales y vuelve a esta ficha. Si cambiaste sus datos técnicos, crea una copia del trabajo con el perfil actualizado.':'Comprueba la ficha antes de aceptarla. La aprobación registrará tu nombre y la fecha.';
  $('job-review-error').hidden=true;
}
$('job-review-close').addEventListener('click',()=>$('job-review-dialog').close());
$('job-review-check').addEventListener('change',()=>{$('job-review-accept').disabled=!$('job-review-check').checked;});
$('job-review-print').addEventListener('click',()=>{const j=state.jobs.find(j=>j.id===reviewJobId);if(j){renderReport(j);window.print();}});
$('job-review-accept').addEventListener('click',async()=>{
  if(!$('job-review-check').checked)return;
  $('job-review-accept').disabled=true;
  const saved=await commit({...state,jobs:state.jobs.map(j=>j.id===reviewJobId?{...j,status:'revisado'}:j)});
  if(saved){updateJobReceipt();renderReport(state.jobs.find(j=>j.id===reviewJobId));notice('Trabajo aprobado. Comprobante actualizado.');}
  else{error('job-review-error',$('storage-alert').textContent);$('job-review-accept').disabled=false;}
});
$('theme').addEventListener('click', () => { location.hash = 'settings'; route(); $('appearance-form').scrollIntoView({block:'center'}); });
$('backup').addEventListener('click', () => { download(JSON.stringify(state, null, 2), `flexocalc-respaldo-${new Date().toISOString().slice(0, 10)}.json`, 'application/json'); notice('Respaldo descargado. Guárdalo fuera de este equipo.'); });
$('recovery').addEventListener('click', () => { if (originalRaw) download(originalRaw, 'flexocalc-datos-originales.txt', 'text/plain'); });
$('restore').addEventListener('click', () => $('restore-file').click());
$('restore-file').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    if (file.size > 10000000) throw Error('El respaldo supera 10 MB.');
    const restored = C.validate(JSON.parse(await file.text()));
    if (!await ask(`Se reemplazarán ${state.jobs.length} trabajos, ${state.profiles.length} perfiles y ${state.invoices.length} facturas por ${restored.jobs.length} trabajos, ${restored.profiles.length} perfiles y ${restored.invoices.length} facturas. Descarga antes un respaldo si necesitas conservar lo actual. Las aprobaciones se reiniciarán y se limpiará el formulario de preprensa.`, 'Restaurar respaldo')) return;
    if (await commit(restored, true)) { originalRaw = null; $('recovery').hidden = true; clearForm(); resetProfile(); notice('Respaldo restaurado y verificado.'); }
  } catch (e) { notice('No se restauraron datos: ' + e.message); }
});
function refresh() {
  $('nav-count').textContent = state.jobs.length; $('company-label').textContent = state.settings.company || 'Mi taller de preprensa'; $('company').value = state.settings.company; $('contact').value = state.settings.contact;
  if (currentUser) applyAppearance(currentUser.appearance);
  $('data-summary').textContent = `${state.jobs.length} trabajos · ${state.profiles.length} perfiles · Datos en la base local del taller`;
  renderStudio(); materialOptions(); renderJobs(); renderProfiles(); if (currentUser) applyPermissions(); renderIdentity();
}

window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
let installPrompt;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; $('install').hidden = false; });
$('install').addEventListener('click', async () => { if (!installPrompt) return; await installPrompt.prompt(); installPrompt = null; $('install').hidden = true; });
window.addEventListener('appinstalled', () => { $('install').hidden = true; notice('FlexoCalc instalado.'); });
function connection() { $('connection').textContent = navigator.onLine ? 'Datos locales' : 'Sin conexión'; }
window.addEventListener('online', connection); window.addEventListener('offline', connection);
// Updates never reload another tab or discard an unfinished calculation.
if ('serviceWorker' in navigator && ['https:', 'http:'].includes(location.protocol)) {
  let registration = null, updating = false;
  const showUpdate = () => {
    if (registration?.waiting) $('update-alert').hidden = false;
  };
  $('update-later').addEventListener('click', () => { $('update-alert').hidden = true; });
  $('update-app').addEventListener('click', async () => {
    if (updating) return;
    if (dirty || (typeof invoiceDirty !== 'undefined' && invoiceDirty) || document.querySelector('dialog[open]')) {
      $('update-message').textContent = 'Guarda o descarta los cambios pendientes y cierra la ficha abierta antes de actualizar. Puedes seguir trabajando.';
      return;
    }
    updating = true; $('update-app').disabled = true; $('update-app').textContent = 'Actualizando…';
    try {
      const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 5000);
      let response;
      try { response = await fetch('/api/health', {cache:'no-store',signal:controller.signal}); }
      finally { clearTimeout(timeout); }
      if (!response.ok) throw Error('No responde el lanzador local.');
      const health = await response.json();
      if (health.app !== 'FlexoCalc' || !/^\d+\.\d+\.\d+$/.test(health.version)) throw Error('No se pudo verificar la versión.');
      const worker = registration?.waiting;
      if (worker) await new Promise(resolve => {
        const finish = () => { clearTimeout(timer); worker.removeEventListener('statechange', changed); resolve(); };
        const changed = () => { if (['activated','redundant'].includes(worker.state)) finish(); };
        const timer = setTimeout(finish, 4000);
        worker.addEventListener('statechange', changed); worker.postMessage({type:'ACTIVATE'}); changed();
      });
      const url = new URL(location.href); url.searchParams.set('v', health.version); url.searchParams.set('refresh', Date.now());
      location.replace(url.href);
    } catch (e) {
      $('update-message').textContent = 'No se pudo actualizar. Abre FlexoCalc desde el Escritorio y vuelve a intentarlo. Tus datos siguen guardados.';
    } finally {
      updating = false; $('update-app').disabled = false; $('update-app').textContent = 'Actualizar ahora';
    }
  });
  navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'}).then(reg => {
    registration = reg; showUpdate();
    reg.addEventListener('updatefound', () => { reg.installing?.addEventListener('statechange', showUpdate); });
    reg.update().catch(() => {});
  }).catch(() => notice('No se pudo preparar la actualización. Puedes seguir trabajando y reabrir FlexoCalc desde el Escritorio.'));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!updating) { $('update-message').textContent = 'La nueva versión está lista. Actualiza cuando hayas guardado tus cambios.'; $('update-alert').hidden = false; }
  });
}
route(); connection();
