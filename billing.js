'use strict';
const money = n => new Intl.NumberFormat('es-DO',{style:'currency',currency:'DOP',minimumFractionDigits:2}).format(n);
const invoiceStatus = {pending:'Pendiente',paid:'Pagada',void:'Anulada'};
let invoiceDirty = false, invoicePage = 0, detailInvoiceId = null;
const paymentMethods = {cash:'Efectivo',transfer:'Transferencia',card:'Tarjeta',other:'Otro'};
const paidAmount = i => i.status === 'paid' ? i.total : Math.round((i.payments || []).reduce((sum,p)=>sum+Math.round(p.amount*100),0))/100;
const balance = i => i.status === 'void' ? 0 : Math.round((i.total-paidAmount(i))*100)/100;
const overdue = i => i.status === 'pending' && i.due && i.due < localDay();
const statusLabel = i => i.status==='pending' ? (overdue(i)?'Vencida':paidAmount(i)>0?'Con abonos':'Pendiente') : invoiceStatus[i.status];
const displayDay = value => value ? value.split('-').reverse().join('/') : '—';
const localDay = () => {const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
function addInvoiceLine(description='',quantity='1',price='0') {
  if ($('invoice-lines').children.length >= 50) return notice('Máximo 50 conceptos por factura.');
  const row=el('div',undefined,'invoice-line'), rowId=uid();
  const field=(name,label,value)=>{
    const wrap=el('div',undefined,'field'), l=el('label',label), input=el('input');
    input.id=`${rowId}-${name}`;l.htmlFor=input.id;input.dataset.invoiceField=name;input.value=value;input.required=true;
    if(name==='description') input.maxLength=200;else input.inputMode='decimal';
    wrap.append(l,input);return wrap;
  };
  const pair=el('div',undefined,'two');pair.append(field('quantity','Cantidad',quantity),field('price','Precio unitario · DOP',price));
  row.append(field('description','Concepto',description),pair,button('Quitar concepto',()=>{if($('invoice-lines').children.length===1)return notice('Conserva al menos un concepto.');row.remove();invoiceDirty=true;previewInvoice();}));
  $('invoice-lines').append(row);
}
function invoiceDraft() {
  return C.invoice({id:uid(),number:'',client:$('invoice-client').value.trim() || 'Cliente',taxId:$('invoice-tax-id').value.trim(),jobId:$('invoice-job').value,issued:$('invoice-date').value,due:$('invoice-due').value,notes:$('invoice-notes').value.trim(),status:'pending',discount:$('invoice-discount').value,taxRate:$('invoice-tax').value,
    lines:[...$('invoice-lines').children].map(row=>Object.fromEntries([...row.querySelectorAll('input')].map(i=>[i.dataset.invoiceField,i.value || (i.dataset.invoiceField==='description'?'Concepto':'')])))});
}
function previewInvoice(){
  const root=$('invoice-preview');root.replaceChildren();
  try{const i=invoiceDraft();for(const [label,value] of [['Subtotal',i.subtotal],['Descuento',i.discount],['Impuesto',i.tax],['Total DOP',i.total]]){const p=el('p');p.append(el('span',label),el('span',money(value)));root.append(p);}}
  catch(e){root.append(el('p',e.message));}
}
function resetInvoice(){
  $('invoice-form').reset();$('invoice-date').value=localDay();$('invoice-lines').replaceChildren();addInvoiceLine();$('invoice-error').hidden=true;invoiceDirty=false;previewInvoice();
}
async function invoiceFromJob(j){
  if(currentUser?.role==='operator')return notice('La facturación la gestiona un administrador o supervisor.');
  if(invoiceDirty && !await ask('Se reemplazará el borrador de factura actual. ¿Continuar?','Preparar factura'))return;
  resetInvoice();$('invoice-job').value=j.id;$('invoice-client').value=j.client;$('invoice-lines').replaceChildren();addInvoiceLine(j.title);invoiceDirty=true;previewInvoice();location.hash='billing';$('invoice-client').focus();
}
function renderStudio(){
  const invoices=state.invoices || [];
  $('dash-jobs').textContent=state.jobs.length;$('dash-pending').textContent=state.jobs.filter(j=>j.status==='borrador').length;$('dash-invoices').textContent=invoices.filter(i=>i.status==='pending').length;
  const root=$('dashboard-jobs');root.replaceChildren();
  for(const j of state.jobs.slice(0,5)){const row=el('div',undefined,'activity-row'), info=el('div');info.append(el('strong',j.title),el('p',j.client || 'Sin cliente'));row.append(info,el('span',j.status==='revisado'?'Aprobado':'Por revisar'));root.append(row);}
  if(!state.jobs.length)root.append(el('p','Tu espacio está listo. Prepara tu primer trabajo para empezar a construir tu historial.','empty-list'));
  const selected=$('invoice-job').value;$('invoice-job').replaceChildren();const empty=el('option','Sin trabajo vinculado');empty.value='';$('invoice-job').append(empty);
  for(const j of state.jobs){const option=el('option',`${j.title} · ${j.client || 'Sin cliente'}`);option.value=j.id;$('invoice-job').append(option);}$('invoice-job').value=selected;
  $('billing-total').textContent=money(invoices.filter(i=>i.status!=='void').reduce((s,i)=>s+i.total,0));
  $('billing-pending').textContent=money(invoices.filter(i=>i.status==='pending').reduce((s,i)=>s+balance(i),0));
  $('billing-paid').textContent=money(invoices.filter(i=>i.status!=='void').reduce((s,i)=>s+paidAmount(i),0));
  $('invoice-form').querySelectorAll('input,select,textarea,button').forEach(e=>e.disabled=currentUser?.role==='operator');
  renderInvoices();
}
function filteredInvoices(){
  const query=$('invoice-search').value.trim().toLocaleLowerCase('es'), filter=$('invoice-filter').value;
  const from=$('invoice-from').value,to=$('invoice-to').value;
  return (state.invoices || []).filter(i=>(filter==='all'||i.status===filter||(filter==='partial'&&i.status==='pending'&&paidAmount(i)>0)||(filter==='overdue'&&overdue(i)))&&`${i.number} ${i.client} ${i.taxId}`.toLocaleLowerCase('es').includes(query)&&(!from||i.issued>=from)&&(!to||i.issued<=to)).sort((a,b)=>b.number.localeCompare(a.number,undefined,{numeric:true}));
}
function renderInvoices(){
  const root=$('invoice-list');root.replaceChildren();
  const invoices=filteredInvoices();invoicePage=Math.min(invoicePage,Math.max(0,Math.ceil(invoices.length/10)-1));
  $('invoice-count').textContent=`${invoices.length} facturas · Total ${money(invoices.filter(i=>i.status!=='void').reduce((s,i)=>s+i.total,0))} · Saldo ${money(invoices.reduce((s,i)=>s+balance(i),0))}`;
  if($('invoice-from').value && $('invoice-to').value && $('invoice-from').value>$('invoice-to').value)$('invoice-count').textContent='La fecha desde debe ser anterior o igual a la fecha hasta.';
  for(const i of invoices.slice(invoicePage*10,invoicePage*10+10)){
    const row=el('article',undefined,'invoice-entry'),head=el('div',undefined,'card-heading');head.append(el('h3',i.number),el('span',statusLabel(i),`invoice-status ${overdue(i)?'overdue':i.status}`));
    row.append(head,el('strong',i.client),el('p',`${displayDay(i.issued)}${i.due?' · Vence '+displayDay(i.due):''}`));
    const amounts=el('div',undefined,'invoice-amounts');amounts.append(el('strong',money(i.total)),el('span',i.status==='void'?'Sin saldo exigible':`Saldo ${money(balance(i))}`));row.append(amounts);
    const actions=el('div',undefined,'result-actions');actions.append(button('Ver detalle / pagos',()=>openInvoice(i.id)),button('Imprimir / PDF',()=>printInvoice(i)));row.append(actions);root.append(row);
  }
  if(!invoices.length)root.append(el('p',state.invoices?.length?'No hay facturas con esos filtros.':'Aquí aparecerán tus facturas. Crea la primera o selecciona “Facturar” en un trabajo guardado.','empty-list'));
  const pages=$('invoice-pages');pages.replaceChildren();
  if(invoices.length>10){const prev=button('Anterior',()=>{invoicePage--;renderInvoices();}),next=button('Siguiente',()=>{invoicePage++;renderInvoices();});prev.disabled=invoicePage===0;next.disabled=(invoicePage+1)*10>=invoices.length;pages.append(prev,el('span',`${invoicePage+1} / ${Math.ceil(invoices.length/10)}`),next);}
}
function invoiceTable(i){
  const table=el('table',undefined,'invoice-print-table'),thead=el('thead'),tr=el('tr');
  for(const title of ['Concepto','Cantidad','Precio','Importe'])tr.append(el('th',title));thead.append(tr);table.append(thead);
  const body=el('tbody');for(const l of i.lines){const r=el('tr');for(const value of [l.description,String(l.quantity),money(l.price),money(Math.round(Math.round(l.price*100)*Math.round(l.quantity*1000)/1000)/100)])r.append(el('td',value));body.append(r);}table.append(body);return table;
}
function invoiceDocument(root,i){
  root.replaceChildren();
  const header=el('div',undefined,'invoice-document-head');header.append(el('div',i.company || 'Flexo Studio','report-brand'),el('p',i.contact),el('h1',`Factura ${i.number}`),el('span',statusLabel(i),`invoice-status ${i.status}`));root.append(header);
  root.append(el('p','Comprobante interno · DOP · Sin validez como comprobante fiscal','hint'));
  const info=el('div',undefined,'invoice-document-info');info.append(el('p',`Cliente: ${i.client}${i.taxId?' · RNC / identificación: '+i.taxId:''}`),el('p',`Emisión: ${displayDay(i.issued)}${i.due?' · Vencimiento: '+displayDay(i.due):''}`));root.append(info);
  const tableWrap=el('div',undefined,'invoice-table-wrap');tableWrap.append(invoiceTable(i));root.append(tableWrap);
  const totals=el('div',undefined,'invoice-preview invoice-document-totals');
  for(const [label,value] of [['Subtotal',i.subtotal],['Descuento',i.discount],[`Impuesto (${i.taxRate} %)`,i.tax],['Total DOP',i.total],['Pagado',paidAmount(i)],['Saldo pendiente',balance(i)]]){const row=el('p');row.append(el('span',label),el('strong',money(value)));totals.append(row);}root.append(totals);
  if(i.notes)root.append(el('p',i.notes,'report-notes'));
  if(i.createdAt)root.append(el('p',`Registrada por ${i.createdBy} · ${date(i.createdAt)}`,'hint'));
  if(i.payments?.length){root.append(el('h3','Registro de pagos'));for(const p of i.payments)root.append(el('p',`${displayDay(p.date)} · ${money(p.amount)} · ${paymentMethods[p.method]}${p.reference?' · '+p.reference:''}${p.by?' · '+p.by:''}`,'invoice-payment-entry'));}
  else if(i.status==='paid')root.append(el('p',i.total===0?'Factura sin importe pendiente.':'Factura saldada sin desglose de pagos (registro anterior).','hint'));
  if(i.status==='void')root.append(el('p',`ANULADA · ${i.voidReason || 'Registro anterior'}${i.voidBy?' · '+i.voidBy:''}${i.voidAt?' · '+date(i.voidAt):''}`,'notice'));
  root.append(el('p','Generado con Flexo Studio · Conserva este documento para tu control de pagos.','report-foot'));
}
function openInvoice(id){
  const i=state.invoices.find(i=>i.id===id);if(!i)return;
  detailInvoiceId=id;$('invoice-detail-title').textContent=i.number;invoiceDocument($('invoice-detail'),i);
  $('invoice-detail-error').hidden=true;const canManage=currentUser?.role!=='operator';
  $('invoice-payment-form').hidden=!canManage||i.status!=='pending'||balance(i)<=0;
  $('invoice-void-form').hidden=!canManage||i.status!=='pending'||paidAmount(i)>0;
  $('invoice-duplicate').hidden=!canManage;
  $('invoice-payment-form').reset();$('payment-amount').value=balance(i).toFixed(2);$('payment-date').value=localDay();$('payment-date').min=i.issued;
  $('invoice-void-form').reset();if(!$('invoice-dialog').open)$('invoice-dialog').showModal();
}
function printInvoice(i){
  invoiceDocument($('print-report'),i);
  const title=document.title;document.title=`Factura ${i.number}`;
  window.print();document.title=title;
}
$('invoice-form').addEventListener('input',()=>{invoiceDirty=true;previewInvoice();});
$('invoice-reset').addEventListener('click',async()=>{if(!invoiceDirty || await ask('Se descartará el borrador de factura.','Limpiar borrador'))resetInvoice();});
$('invoice-add').addEventListener('click',()=>{addInvoiceLine();invoiceDirty=true;previewInvoice();});
$('invoice-job').addEventListener('change',()=>{const j=state.jobs.find(j=>j.id===$('invoice-job').value);if(j){$('invoice-client').value=j.client;const first=$('invoice-lines').querySelector('[data-invoice-field=description]');if(!first.value)first.value=j.title;}invoiceDirty=true;previewInvoice();});
// Ignore implicit form submissions (for example Enter in an input).
$('invoice-form').addEventListener('submit',e=>e.preventDefault());
async function saveInvoice(e,print=false){
  e.preventDefault();
  if (!$('invoice-form').reportValidity()) return;
  if(saving)return;
  $('invoice-error').hidden=true;$('invoice-save').disabled=$('invoice-save-print').disabled=true;
  try{
    if(state.invoices.length>=2000)throw Error('Límite de 2.000 facturas.');
    const draft=invoiceDraft();draft.client=$('invoice-client').value.trim();if(!draft.client)throw Error('Introduce el cliente.');
    if([...$('invoice-lines').querySelectorAll('[data-invoice-field=description]')].some(i=>!i.value.trim()))throw Error('Describe todos los conceptos.');
    if(await commit({...state,invoices:[draft,...state.invoices]})){resetInvoice();invoicePage=0;renderInvoices();const saved=state.invoices.find(i=>i.id===draft.id);notice(`Factura ${saved.number} guardada.`);if(print)printInvoice(saved);else openInvoice(saved.id);}
    else error('invoice-error','No se guardó la factura. Revisa el aviso superior; tu borrador se conserva.');
  }catch(e){error('invoice-error',e.message);}finally{$('invoice-save').disabled=$('invoice-save-print').disabled=currentUser?.role==='operator';}
}
$('invoice-save').addEventListener('click',e=>saveInvoice(e));
$('invoice-save-print').addEventListener('click',e=>saveInvoice(e,true));
for(const id of ['invoice-search','invoice-filter','invoice-from','invoice-to'])$(id).addEventListener('input',()=>{invoicePage=0;renderInvoices();});
window.addEventListener('beforeunload',e=>{if(invoiceDirty){e.preventDefault();e.returnValue='';}});
resetInvoice();

$('invoice-close').addEventListener('click',()=>$('invoice-dialog').close());
$('invoice-detail-print').addEventListener('click',()=>{const i=state.invoices.find(i=>i.id===detailInvoiceId);if(i)printInvoice(i);});
$('invoice-duplicate').addEventListener('click',async()=>{
  if(invoiceDirty&&!await ask('Se reemplazará el borrador actual.','Usar como nueva'))return;
  const i=state.invoices.find(i=>i.id===detailInvoiceId);if(!i)return;resetInvoice();
  for(const [field,key] of [['client','client'],['tax-id','taxId'],['notes','notes'],['discount','discount'],['tax','taxRate']])$('invoice-'+field).value=i[key];
  if(state.jobs.some(j=>j.id===i.jobId))$('invoice-job').value=i.jobId;
  $('invoice-lines').replaceChildren();for(const l of i.lines)addInvoiceLine(l.description,l.quantity,l.price);invoiceDirty=true;previewInvoice();$('invoice-dialog').close();$('invoice-client').focus();
});
$('invoice-payment-form').addEventListener('submit',async e=>{
  e.preventDefault();if(saving)return;$('invoice-detail-error').hidden=true;
  try{
    const i=state.invoices.find(i=>i.id===detailInvoiceId);if(!i||i.status!=='pending')throw Error('La factura ya no está pendiente.');
    const payment={id:uid(),date:$('payment-date').value,amount:$('payment-amount').value,method:$('payment-method').value,reference:$('payment-reference').value.trim()};
    const updated=C.invoice({...i,payments:[...i.payments,payment]});
    if(!await ask(`Registrar ${money(updated.payments.at(-1).amount)} en ${i.number}. El pago quedará guardado.`, 'Confirmar pago'))return;
    $('payment-save').disabled=true;
    if(await commit({...state,invoices:state.invoices.map(v=>v.id===i.id?updated:v)})){openInvoice(i.id);notice('Pago registrado.');}
    else error('invoice-detail-error','No se guardó el pago. Revisa el aviso superior y vuelve a intentar.');
  }catch(e){error('invoice-detail-error',e.message);}finally{$('payment-save').disabled=false;}
});
$('invoice-void-form').addEventListener('submit',async e=>{
  e.preventDefault();if(saving)return;const i=state.invoices.find(i=>i.id===detailInvoiceId);const reason=$('invoice-void-reason').value.trim();
  if(!reason)return error('invoice-detail-error','Indica el motivo de anulación.');
  if(!i||!await ask(`Anular ${i.number}: ${reason}. Se conservará el documento y no podrá reactivarse.`,'Confirmar anulación'))return;
  $('invoice-void-save').disabled=true;
  try{if(await commit({...state,invoices:state.invoices.map(v=>v.id===i.id?{...v,status:'void',voidReason:reason}:v)})){openInvoice(i.id);notice('Factura anulada; registro conservado.');}else error('invoice-detail-error','No se pudo anular. Revisa el aviso superior.');}
  finally{$('invoice-void-save').disabled=false;}
});
$('invoice-export').addEventListener('click',()=>{
  const invoices=filteredInvoices();if(!invoices.length)return notice('No hay facturas para exportar.');
  const cell=v=>'"'+String(v??'').replace(/^[\s]*[=+@-]/,m=>"'"+m).replaceAll('"','""')+'"';
  const rows=[['Número','Cliente','Identificación','Emisión','Vencimiento','Estado','Subtotal DOP','Descuento DOP','Impuesto DOP','Total DOP','Pagado DOP','Saldo DOP'],...invoices.map(i=>[i.number,i.client,i.taxId,i.issued,i.due,statusLabel(i),i.subtotal,i.discount,i.tax,i.total,paidAmount(i),balance(i)])];
  download('\uFEFF'+rows.map(row=>row.map(cell).join(';')).join('\r\n'),`facturas-${localDay()}.csv`,'text/csv;charset=utf-8');
});
