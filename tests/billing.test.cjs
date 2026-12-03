const {test}=require('node:test');const assert=require('node:assert/strict');const C=require('../core.js');
const draft=()=>({id:'i1',client:'Cliente QA',issued:'2026-11-11',due:'',status:'pending',discount:10,taxRate:18,lines:[{description:'Preprensa',quantity:2.5,price:100.25}]});
test('Importes DOP redondeados por concepto e impuesto sobre base descontada',()=>{const i=C.invoice(draft());assert.equal(i.subtotal,250.63);assert.equal(i.tax,43.31);assert.equal(i.total,283.94);});
test('Respaldo conserva facturas y admite respaldos anteriores',()=>{const s=C.initial();s.invoices=[draft()];assert.equal(C.validate(s).invoices[0].total,283.94);delete s.invoices;assert.deepEqual(C.validate(s).invoices,[]);});
test('Rechaza descuentos, fechas, precisión y conceptos inválidos',()=>{for(const change of [{discount:300},{taxRate:101},{due:'2026-11-10'},{issued:'2026-02-30'},{lines:[]},{lines:[{description:'X',quantity:1,price:.001}]}])assert.throws(()=>C.invoice({...draft(),...change}));});
test('Pagos: valida precisión, saldo, duplicados, fechas y compatibilidad',()=>{
 const p={id:'p1',date:'2026-11-12',amount:100,method:'transfer',reference:'Abono'};
 const i=C.invoice({...draft(),payments:[p]});assert.equal(i.payments[0].amount,100);assert.equal(C.invoice(draft()).payments.length,0);
 for(const patch of [{amount:284},{amount:0},{amount:-1},{amount:.001},{date:'2026-11-10'},{method:'unknown'}])assert.throws(()=>C.invoice({...draft(),payments:[{...p,...patch}]}));
 assert.throws(()=>C.invoice({...draft(),payments:[p,p]}));assert.throws(()=>C.invoice({...draft(),status:'void',payments:[p]}));assert.throws(()=>C.invoice({...draft(),status:'paid',payments:[p]}));
 assert.equal(C.invoice({...draft(),status:'paid',payments:[{...p,amount:283.94}]}).total,283.94);
});
test('Descuento completo de siete centavos no falla por punto flotante',()=>{const i=C.invoice({...draft(),discount:.07,taxRate:0,lines:[{description:'Prueba',quantity:1,price:.07}]});assert.equal(i.total,0);});
