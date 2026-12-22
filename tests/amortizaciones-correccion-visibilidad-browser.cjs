const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const pageSrc=fs.readFileSync('app/page.tsx','utf8');
const asset=pageSrc.match(/src="\/(portal-v\d+\.js)\?v=\d+"/)[1];
assert.equal(asset,'portal-v61313.js');assert.match(pageSrc,/data-portal-version="61\.3\.13"/);
const src=fs.readFileSync('public/'+asset,'utf8').replace('\nesperar();','\n// En prueba no inicia sesión.')
.replace(/\}\)\(\);\s*$/, `window.renderAmort=async()=>{S.emp='SILLACA';S.emps=[{empresa:'SILLACA',conta:true,areas:[]}];S.amortEmp=S.emp;S.amortPeriodo='2026-12';S.amortTab='mensual';S.amortResultado=null;aplicarMarca();await verAmort();};})();`);
const cat={total:1,tipos:['GASTO'],plan:[],centros:[],perfiles:[]};
const r={periodo:'2026-12',fecha:'2026-12-21',asiento:'CG123',warnings:[],partidas:[],clasificados:0,pendientes:0,envios:[],lineas:[],totals:{propuestoBs:0,propuestoUsd:0},semanal:{semana:3,origen:'Mayor',historialVerificado:true},versionResidualBs:6139,versionMercadeo:612,versionTraspasos:613,formatoAuxiliar:6004,reglaInicioVersion:6003};
const data={huella:'h-sillaca',periodo:'2026-12',desde:'2026-07',fecha:'2026-12-21',cuentas:[{cuenta:'1.2.1.01.1.006',bs:1000,usd:100}],movimientos:[{i:0,fecha:'2026-11-03',periodo:'2026-11',asiento:'CG999',cuenta:'1.2.1.01.1.006',fuente:'FAC999',nit:'J123',ref:'Corporativa',debBs:200,creBs:0,debUsd:20,creUsd:0,bloqueo:''}]};
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
try {
const page=await browser.newPage({viewport:{width:1366,height:768}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
await page.setContent('<div id="loading" style="display:none"></div><div class="app"><aside class="side"><nav id="nav"></nav></aside><div class="cuerpo"><header class="top">Apartados Global</header><main><div id="msg"></div><section id="v-amort"></section></main></div></div><div id="modalBg" class="modal-bg"><div id="modal" class="modal"></div></div>');
await page.addStyleTag({content:fs.readFileSync('app/globals.css','utf8')});
await page.evaluate(({cat,r,data})=>{
  window.calls=[];window.saved=r;window.readError='';window.__rpc=async(emp,op,args)=>{
   window.calls.push({emp,op,args});
   if(op==='amortizarCatalogoLeer')return {ok:true,r:cat};
   if(op==='amortizarHistorial')return {ok:true,r:[]};
   if(op==='amortizarLeerProceso')return {ok:true,r:window.saved};
   if(op==='amortizarMayorCorreccionLeer')return window.readError?{ok:false,error:window.readError}:{ok:true,r:data};
   if(op==='amortizarMayorCorregir')return {ok:true,r:{...r,correccion:{excluidas:1,despues:{bs:800,usd:80}}}};
   return {ok:false,error:'Operación inesperada '+op};
  };
},{cat,r,data});
await page.addScriptTag({content:src});await page.evaluate(()=>window.renderAmort());
assert.equal(await page.locator('#amVersion').textContent(),'v61.3.13');
assert.ok(await page.locator('#amCorrPreparar').isVisible()); assert.ok(await page.locator('#amCorregirMayor').isVisible());
assert.ok(await page.locator('#amCorrPreparar').isEnabled());
const top=await page.locator('#amCorrPreparar').boundingBox();assert.ok(top.y<300,'Acceso superior visible sin desplazamiento');
if(process.env.SCREENSHOT)await page.screenshot({path:process.env.SCREENSHOT});
await page.locator('#amCorrPreparar').click();await page.locator('#amCorrBuscar').fill('CG999');await page.locator('[data-am-corr="0"]').check();
assert.match(await page.locator('#amCorrResumen').textContent(),/800\.00/);
await page.locator('#amCorrMotivo').fill('Importación corporativa errónea');await page.locator('#amCorrConfirmar').check();await page.locator('#amCorrGuardar').click();await page.locator('#modalBg').waitFor({state:'hidden'});
assert.match(await page.locator('#msg').textContent(),/1 líneas excluidas/);
let calls=await page.evaluate(()=>window.calls);assert.equal(calls.at(-1).op,'amortizarMayorCorregir');assert.equal(calls.at(-1).emp,'SILLACA');assert.deepEqual(calls.at(-1).args[1].indices,[0]);
await page.locator('#amCorregirMayor').click();await page.locator('#amCorrCancelar').click();
// Sin resultado guardado: acceso superior permanece visible y explica el bloqueo real.
await page.evaluate(()=>{window.saved=null;window.readError='Procese el mayor semanal antes de corregir una importación.';});await page.evaluate(()=>window.renderAmort());
assert.ok(await page.locator('#amCorrPreparar').isVisible());assert.equal(await page.locator('#amCorregirMayor').count(),0);
await page.locator('#amCorrPreparar').click();await page.locator('[role=alert]').waitFor();assert.match(await page.locator('[role=alert]').textContent(),/Procese el mayor semanal/);await page.locator('#amCorrCerrar').click();
// Proceso antiguo y proceso con cargador abierto: la acción sigue visible, servidor informa elegibilidad.
await page.evaluate(r=>{window.saved={...r,semanal:undefined};},r);await page.evaluate(()=>window.renderAmort());
assert.ok(await page.locator('#amCorregirMayor').isVisible());await page.locator('#amCorregirMayor').click();assert.match(await page.locator('[role=alert]').textContent(),/Procese el mayor/);await page.locator('#amCorrCerrar').click();
await page.evaluate(r=>{window.saved={...r,envios:[{id:1,estado:'GENERADO',periodo:'2026-12',semana:3,fecha:r.fecha,asiento:r.asiento,totals:{bs:0,usd:0}}]};window.readError='Hay un cargador pendiente; confirme o anule.';},r);
await page.evaluate(()=>window.renderAmort());await page.locator('#amCorrPreparar').click();assert.match(await page.locator('[role=alert]').textContent(),/cargador pendiente/);await page.locator('#amCorrCerrar').click();
await page.setViewportSize({width:950,height:768});assert.ok(await page.locator('#amCorrPreparar').isVisible());await page.locator('#amCorregirMayor').scrollIntoViewIfNeeded();assert.ok(await page.locator('#amCorregirMayor').isVisible());
assert.deepEqual(errors,[]);console.log('Chromium: bundle activo v61.3.13, acceso superior visible, revisión semanal/antigua, ausencia de proceso, cargador abierto, exclusión simulada y pantalla estrecha: OK.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
