// Run against an isolated QA server, never the production workspace.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH || '/usr/bin/brave-browser',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:8797');
 await page.locator('#auth-username').fill('billingqa');await page.locator('#auth-password').fill('Billing-QA-password-123');
 if(await page.locator('#setup-name-field').isVisible()){await page.locator('#auth-name').fill('QA Facturación');await page.locator('#auth-confirm').fill('Billing-QA-password-123');}
 await page.locator('#auth-submit').click();await page.locator('body:not(.locked)').waitFor();
 await page.locator('a[data-view=billing]').click();await page.locator('#invoice-client').fill('Cliente prueba');
 await page.locator('[data-invoice-field=description]').fill('Diseño y preprensa');await page.locator('[data-invoice-field=quantity]').fill('2.5');await page.locator('[data-invoice-field=price]').fill('100.25');await page.locator('#invoice-discount').fill('10');await page.locator('#invoice-tax').fill('18');
 await page.locator('#invoice-save').click();await page.locator('#invoice-dialog[open]').waitFor();assert.match(await page.locator('#invoice-detail').innerText(),/283.94/);
 await page.locator('#payment-amount').fill('100');await page.locator('#payment-save').click();await page.locator('#confirm-dialog button[value=ok]').click();await page.waitForFunction(()=>document.querySelector('#invoice-detail').textContent.includes('Registro de pagos'));
 assert.match(await page.locator('#invoice-detail').innerText(),/183.94/);
 await page.locator('#payment-save').click();await page.locator('#confirm-dialog button[value=ok]').click();await page.waitForFunction(()=>document.querySelector('#invoice-payment-form').hidden);
 assert.match(await page.locator('#invoice-detail').innerText(),/Pagada/);
 await page.evaluate(()=>{window.print=()=>{window.printCalled=true;};});await page.locator('#invoice-detail-print').click();assert.equal(await page.evaluate(()=>window.printCalled),true);
 await page.emulateMedia({media:'print'});assert.equal(await page.locator('#print-report').isVisible(),true);assert.equal(await page.locator('#invoice-dialog').isVisible(),false);await page.pdf({path:'/tmp/flexocalc-invoice-qa.pdf',format:'A4',printBackground:true});await page.emulateMedia({media:'screen'});
 await page.locator('#invoice-close').click();await page.reload();await page.locator('body:not(.locked)').waitFor();assert.match(await page.locator('#invoice-list').innerText(),/Pagada/);
 const download=page.waitForEvent('download');await page.locator('#invoice-export').click();assert.match((await download).suggestedFilename(),/facturas-/);
 await page.locator('#invoice-list button').first().click();await page.locator('#invoice-duplicate').click();assert.equal(await page.locator('#invoice-client').inputValue(),'Cliente prueba');await page.locator('#invoice-save').click();await page.locator('#invoice-dialog[open]').waitFor();await page.locator('#invoice-void-reason').fill('Prueba de duplicado');await page.locator('#invoice-void-save').click();await page.locator('#confirm-dialog button[value=ok]').click();await page.waitForFunction(()=>document.querySelector('#invoice-detail').textContent.includes('ANULADA'));
 await page.locator('#invoice-close').click();await page.locator('#invoice-filter').selectOption('void');assert.match(await page.locator('#invoice-list').innerText(),/Anulada/);assert.doesNotMatch(await page.locator('#invoice-list').innerText(),/Pagada/);
 await page.locator('#invoice-filter').selectOption('all');await page.screenshot({path:'/tmp/flexocalc-billing-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'/tmp/flexocalc-billing-mobile.png',fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.deepEqual(errors,[]);console.log('OK: creación, abonos, saldo, liquidación, persistencia, duplicado, anulación, CSV, impresión y móvil.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
