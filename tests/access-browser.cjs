const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH || '/usr/bin/brave-browser',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:8798');await page.locator('#auth-username').fill('accessqa');await page.locator('#auth-password').fill('Access-QA-password-123');
  await page.locator('#auth-show-password').check();assert.equal(await page.locator('#auth-password').getAttribute('type'),'text');await page.locator('#auth-show-password').uncheck();
  if(await page.locator('#setup-name-field').isVisible()){await page.locator('#auth-name').fill('QA Acceso');await page.locator('#auth-confirm').fill('Access-QA-password-123');}
  await page.locator('#auth-remember').check();await page.locator('#auth-submit').click();await page.locator('body:not(.locked)').waitFor();
  const cookie=(await context.cookies()).find(c=>c.name==='fc_session');assert.ok(cookie.expires-Date.now()/1000>29*86400);assert.equal(cookie.httpOnly,true);
  await page.reload();await page.locator('body:not(.locked)').waitFor();
  await page.locator('#logout').click();await page.locator('body.locked').waitFor();
  await page.locator('#auth-username').fill('accessqa');await page.locator('#auth-password').fill('incorrect-password');await page.locator('#auth-submit').click();await page.locator('#auth-error:not([hidden])').waitFor();assert.match(await page.locator('#auth-error').innerText(),/incorrectos/);
  assert.equal(await page.locator('#auth-submit').isEnabled(),true);await page.locator('#auth-password').fill('Access-QA-password-123');await page.locator('#auth-submit').click();await page.locator('body:not(.locked)').waitFor();
  await context.clearCookies();await page.evaluate(()=>{lastSessionCheck=0;window.dispatchEvent(new Event('focus'));});await page.locator('body.locked').waitFor();assert.match(await page.locator('#auth-error').innerText(),/venció/);
  await page.locator('#auth-help summary').click();assert.match(await page.locator('#auth-help').innerText(),/Recuperar-acceso/);
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:'/tmp/flexocalc-access-mobile.png',fullPage:true});
  assert.deepEqual(errors,[]);console.log('OK: mostrar contraseña, recordar sesión, recargar, cerrar sesión, reintentar credenciales, sesión vencida y ayuda móvil.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
