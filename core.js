/* FlexoCalc 2: calculation and backup validation, independent of the interface. */
(function (root) {
  'use strict';
  const VERSION = 3;
  function number(value, label, min = 0, inclusive = false) {
    const text = String(value ?? '').trim().replace(',', '.');
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) throw Error(`${label}: introduce un número válido, sin separadores de miles.`);
    const n = Number(text);
    if (!Number.isFinite(n) || (inclusive ? n < min : n <= min)) throw Error(`${label}: debe ser ${inclusive ? 'mayor o igual a' : 'mayor que'} ${min}.`);
    if (n > 1e7) throw Error(`${label}: valor fuera del rango admitido.`);
    return n;
  }
  function calculate(input) {
    if (!['directo', 'manga'].includes(input.method)) throw Error('Método de cálculo no válido.');
    if (!['mm', 'in'].includes(input.unit)) throw Error('Unidad no válida.');
    if (!['X', 'Y'].includes(input.axis)) throw Error('Selecciona el eje de avance.');
    const f = input.unit === 'in' ? 25.4 : 1;
    const thickness = number(input.thickness, 'Espesor del cliché');
    const K = number(input.k, 'Constante K', 0, true);
    let D, diameter = null, tape = null;
    if (input.method === 'directo') D = number(input.repeat, 'Desarrollo') * f;
    else {
      diameter = number(input.diameter, 'Diámetro de manga') * f;
      tape = number(input.tape, 'Cinta de montaje', 0, true) * f;
      D = Math.PI * (diameter + 2 * tape + 2 * thickness);
    }
    if (!Number.isFinite(D) || K >= D) throw Error('La constante K debe ser menor que el desarrollo de impresión.');
    const L = D - K, scale = L / D * 100;
    const artwork = String(input.artwork ?? '').trim() === '' ? null : number(input.artwork, 'Longitud del diseño') * f;
    return { D, K, L, scale, reduction: K / D * 100, thickness, diameter, tape, artwork, corrected: artwork === null ? null : artwork * scale / 100 };
  }
  function text(v, max, label, required = false) {
    if (typeof v !== 'string' || v.length > max || (required && !v.trim())) throw Error(`${label}: texto inválido.`);
    return v.trim();
  }
  function approval(a) {
    if (!a) return { status: 'draft', history: [] };
    if (!['draft','pending','approved','rejected','unverified'].includes(a.status)) throw Error('Estado de material inválido.');
    return JSON.parse(JSON.stringify(a));
  }
  function profile(p) {
    if (!p || typeof p !== 'object') throw Error('Perfil inválido.');
    return { id: text(p.id, 100, 'ID', true), name: text(p.name, 100, 'Material', true), thickness: number(p.thickness, 'Espesor'), k: number(p.k, 'K', 0, true), source: text(p.source, 300, 'Referencia', true), supervisorOnly: p.supervisorOnly === true, approval: approval(p.approval) };
  }
  function job(j) {
    if (!j || typeof j !== 'object' || !j.input) throw Error('Trabajo inválido.');
    const i = j.input;
    const input = { method: i.method, unit: i.unit, axis: i.axis, repeat: i.repeat, diameter: i.diameter, tape: i.tape, thickness: i.thickness, k: i.k, artwork: i.artwork };
    // Reject complex payloads and normalize numerical fields; irrelevant fields are cleared.
    input.thickness = number(i.thickness, 'Espesor'); input.k = number(i.k, 'K', 0, true);
    input.repeat = i.method === 'directo' ? number(i.repeat, 'Desarrollo') : '';
    input.diameter = i.method === 'manga' ? number(i.diameter, 'Manga') : '';
    input.tape = i.method === 'manga' ? number(i.tape, 'Cinta', 0, true) : '';
    input.artwork = i.artwork === null || i.artwork === '' || i.artwork === undefined ? '' : number(i.artwork, 'Diseño');
    const result = calculate(input);
    if (!['borrador', 'revisado'].includes(j.status)) throw Error('Estado del trabajo inválido.');
    if (typeof j.created !== 'string' || !Number.isFinite(Date.parse(j.created))) throw Error('Fecha inválida.');
    return { id: text(j.id, 100, 'ID', true), created: j.created, title: text(j.title, 120, 'Trabajo', true), client: text(j.client, 120, 'Cliente'), notes: text(j.notes, 2000, 'Notas'), material: text(j.material, 100, 'Material', true), source: text(j.source, 300, 'Referencia', true), status: j.status, profileId: text(j.profileId || '', 100, 'Perfil'), materialApproval: approval(j.materialApproval || {status:'unverified'}), createdBy: text(j.createdBy || '',100,'Autor'), reviewedBy: text(j.reviewedBy || '',100,'Revisor'), reviewedAt: text(j.reviewedAt || '',60,'Fecha de revisión'), input, result };
  }
  function invoice(value) {
    if (!value || typeof value !== 'object' || !Array.isArray(value.lines) || !value.lines.length || value.lines.length > 50) throw Error('La factura necesita entre 1 y 50 conceptos.');
    const day = (s, optional = false) => {
      if (optional && s === '') return '';
      if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s)) || new Date(s).toISOString().slice(0,10) !== s) throw Error('Fecha de factura inválida.');
      return s;
    };
    const fixed = (v, name, digits, zero = false) => {
      const n = number(v,name,0,zero), scale = 10 ** digits;
      if (Math.abs(n * scale - Math.round(n * scale)) > .000001) throw Error(`${name}: máximo ${digits} decimales.`);
      return n;
    };
    const lines = value.lines.map(l => ({description:text(l.description,200,'Concepto',true),quantity:fixed(l.quantity,'Cantidad',3),price:fixed(l.price,'Precio',2,true)}));
    const subtotal = lines.reduce((s,l) => s + Math.round(Math.round(l.price*100)*Math.round(l.quantity*1000)/1000),0);
    const discount = fixed(value.discount,'Descuento',2,true), taxRate = fixed(value.taxRate,'Impuesto',2,true);
    if (subtotal > 1e9 || Math.round(discount*100) > subtotal || taxRate > 100) throw Error('Revisa los importes: descuento mayor al subtotal, impuesto superior a 100 % o factura fuera de rango.');
    const base = subtotal-Math.round(discount*100), tax = Math.round(base*Math.round(taxRate*100)/10000);
    if (!['pending','paid','void'].includes(value.status)) throw Error('Estado de factura inválido.');
    const issued = day(value.issued), due = day(value.due || '',true);
    if (due && due < issued) throw Error('El vencimiento no puede ser anterior a la emisión.');
    const payments = value.payments ?? [];
    if (!Array.isArray(payments) || payments.length > 200) throw Error('Máximo 200 pagos por factura.');
    const normalizedPayments = payments.map(p => {
      if (!p || typeof p !== 'object' || !['cash','transfer','card','other'].includes(p.method)) throw Error('Pago inválido.');
      const date = day(p.date);
      if (date < issued) throw Error('El pago no puede ser anterior a la emisión.');
      return {id:text(p.id,100,'ID de pago',true),date,amount:fixed(p.amount,'Pago',2),method:p.method,reference:text(p.reference || '',200,'Referencia'),by:text(p.by || '',100,'Usuario'),at:text(p.at || '',60,'Registro')};
    });
    if (new Set(normalizedPayments.map(p=>p.id)).size !== normalizedPayments.length) throw Error('Pagos duplicados.');
    const paidCents = normalizedPayments.reduce((sum,p)=>sum+Math.round(p.amount*100),0);
    if (paidCents > base+tax || (value.status === 'void' && paidCents)) throw Error('Los pagos superan el total o pertenecen a una factura anulada.');
    if (value.status === 'paid' && normalizedPayments.length && paidCents !== base+tax) throw Error('La factura pagada debe estar saldada.');
    return {id:text(value.id,100,'ID',true),number:text(value.number || '',40,'Número'),client:text(value.client,120,'Cliente',true),taxId:text(value.taxId || '',40,'Identificación'),jobId:text(value.jobId || '',100,'Trabajo'),issued,due,currency:'DOP',status:value.status,payments:normalizedPayments,createdAt:text(value.createdAt || '',60,'Registro'),createdBy:text(value.createdBy || '',100,'Usuario'),voidReason:text(value.voidReason || '',500,'Motivo'),voidAt:text(value.voidAt || '',60,'Anulación'),voidBy:text(value.voidBy || '',100,'Usuario'),notes:text(value.notes || '',2000,'Notas'),company:text(value.company || '',120,'Empresa'),contact:text(value.contact || '',160,'Contacto'),lines,discount,taxRate,subtotal:subtotal/100,tax:tax/100,total:(base+tax)/100};
  }
  function initial() {
    return { version: VERSION, settings: { company: '', contact: '', theme: 'light' }, profiles: [
      { id: 'sample-114', name: 'Referencia · 1,14 mm', thickness: 1.14, k: 5.89, source: 'Valor heredado de FlexoCalc 1.0. Sin validar con fabricante.' },
      { id: 'sample-170', name: 'Referencia · 1,70 mm', thickness: 1.70, k: 9.89, source: 'Valor heredado de FlexoCalc 1.0. Sin validar con fabricante.' },
      { id: 'sample-254', name: 'Referencia · 2,54 mm', thickness: 2.54, k: 15.16, source: 'Valor heredado de FlexoCalc 1.0. Sin validar con fabricante.' }
     ], jobs: [], invoices: [] };
  }
  function validate(data) {
    if (!data || ![2, 3].includes(data.version) || !Array.isArray(data.profiles) || !Array.isArray(data.jobs) || !data.settings) throw Error('El archivo no es un respaldo compatible de FlexoCalc 2.');
    if (data.profiles.length > 200 || data.jobs.length > 2000) throw Error('El respaldo supera el límite de 200 perfiles o 2.000 trabajos.');
    if (data.invoices !== undefined && (!Array.isArray(data.invoices) || data.invoices.length > 2000)) throw Error("Límite de 2.000 facturas o lista inválida.");
    const invoices = (data.invoices || []).map(invoice);
    const profiles = data.profiles.map(profile), jobs = data.jobs.map(job);
    for (const list of [profiles, jobs, invoices]) if (new Set(list.map(v => v.id)).size !== list.length) throw Error('El respaldo contiene identificadores duplicados.');
    if (!['light', 'dark', 'custom'].includes(data.settings.theme)) throw Error('Tema inválido.');
    return { version: VERSION, profiles, jobs, invoices, settings: { company: text(data.settings.company, 120, 'Empresa'), contact: text(data.settings.contact, 160, 'Contacto'), theme: data.settings.theme } };
  }
  function csv(jobs) {
    const cell = v => '"' + String(v ?? '').replace(/^[\s]*[=+@-]/, m => "'" + m).replaceAll('"', '""') + '"';
    const rows = [['Trabajo', 'Cliente', 'Fecha', 'Estado', 'Material', 'Referencia K', 'Eje', 'Desarrollo mm', 'K mm', 'Plano mm', 'Escala %', 'Reducción %'], ...jobs.map(j => [j.title, j.client, j.created, j.status, j.material, j.source, j.input.axis, j.result.D, j.result.K, j.result.L, j.result.scale, j.result.reduction])];
    return '\uFEFF' + rows.map(r => r.map(cell).join(';')).join('\r\n');
  }
  const api = { VERSION, number, calculate, profile, job, invoice, initial, validate, csv };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FlexoCore = api;
})(globalThis);
