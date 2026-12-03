const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function setup({dirty=false,offline=false,waiting=false}={}){
 const nodes={},events={},workerEvents={};const $=id=>nodes[id]??=( {hidden:true,disabled:false,textContent:'',addEventListener(n,f){this[n]=f;}} );
 const worker={state:'installed',addEventListener(n,f){workerEvents[n]=f;},removeEventListener(){},postMessage(){this.state='activated';workerEvents.statechange();}};
 const reg={waiting:waiting?worker:null,addEventListener(){},update:async()=>{}};
 const box={navigator:{serviceWorker:{register:async()=>reg,addEventListener(n,f){events[n]=f;}}},location:{protocol:'http:',href:'http://local/index.html?v=old#jobs',replace(url){box.destination=url;}},document:{querySelector:()=>null},dirty,$,notice(){},fetch:async()=>{if(offline)throw Error('offline');return{ok:true,json:async()=>({app:'FlexoCalc',version:'2.3.1'})};},URL,AbortController,setTimeout,clearTimeout,Date};
 const src=fs.readFileSync(require.resolve('../app.js'),'utf8');vm.runInNewContext(src.slice(src.indexOf('// Updates never'),src.indexOf('route(); connection();')),box);
 return{box,nodes,$,events};
}
test('Actualiza incluso sin worker pendiente',async()=>{const t=setup();await t.$('update-app').click();assert.match(t.box.destination,/v=2.3.1/);assert.match(t.box.destination,/#jobs$/);});
test('Espera activación y después navega',async()=>{const t=setup({waiting:true});await Promise.resolve();await t.$('update-app').click();assert.ok(t.box.destination);});
test('Fallo local permite reintentar sin bloquear la página',async()=>{const t=setup({offline:true});await t.$('update-app').click();assert.equal(t.$('update-app').disabled,false);assert.match(t.$('update-message').textContent,/No se pudo/);assert.ok(!t.box.destination);});
test('Cálculo pendiente impide perder cambios',async()=>{const t=setup({dirty:true});await t.$('update-app').click();assert.ok(!t.box.destination);assert.equal(t.$('update-app').disabled,false);});
test('Otra pestaña no fuerza recarga; aviso puede posponerse',()=>{const t=setup();t.events.controllerchange();assert.ok(!t.box.destination);assert.equal(t.$('update-alert').hidden,false);t.$('update-later').click();assert.equal(t.$('update-alert').hidden,true);});
