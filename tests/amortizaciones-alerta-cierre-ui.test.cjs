const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes=new Map(),$=s=>{if(!nodes.has(s))nodes.set(s,{value:'',checked:false,disabled:false,files:[],style:{},dataset:{},classList:{toggle(){}},addEventListener(){},setAttribute(){},querySelectorAll(){return []},scrollIntoView(){}});return nodes.get(s)};
const cat={total:1,tipos:['GASTO'],plan:[],centros:[],perfiles:[]};
let result={periodo:'2026-12',fecha:'2026-12-28',asiento:'CG123',warnings:[],partidas:[],clasificados:193,pendientes:0,envios:[],lineas:[{clave:'7777|J123',cuenta:'7.1.3.18.1.006',cc:'01.01.080.01',nit:'J123',fuente:'FAC7777',referencia:'Servicio',debeBs:200,debeUsd:20,haberBs:0,haberUsd:0}],totals:{propuestoBs:200,propuestoUsd:20},cuadre:{cuentas:[],total:{},diferenciaBs:0,diferenciaUsd:0},semanal:{semana:4,alcance:'mes',origen:'Mayor guardado',historialVerificado:true},versionResidualBs:6139,versionResidualUsd:61313,versionMercadeo:612,versionTraspasos:613,formatoAuxiliar:6004,reglaInicioVersion:6003,versionConciliacionSfl:61314,conciliaciones:[]};
const calls=[],descargas=[];let refresh=false,fail=false;
const window={addEventListener(){},scrollTo(){},__rpc:async(emp,op,args)=>{
 calls.push([emp,op,args]);
 if(op==='amortizarCatalogoLeer')return {ok:true,r:cat};
 if(op==='amortizarHistorial')return {ok:true,r:[]};
 if(op==='amortizarLeerProceso')return {ok:true,r:result};
 if(op==='amortizarProcesar'){
   const d=args[0];result={...result,fecha:d.fecha,asiento:d.asiento,semanal:{...result.semanal,mayoresDefinitivos:{'2026-12':{fecha:d.fecha,envios:[1],filas:84,duplicadas:28,nuevas:2,retiradas:1,cuentas:[]}}}};return {ok:true,r:result};
 }
 if(op==='amortizarRecalcular'){result={...result,fecha:args[1].fecha,asiento:args[1].asiento};return {ok:true,r:result};}
 if(op==='amortizarGenerarSemana'){
   if(fail)return {ok:false,error:'El asiento ya existe'};
   result={...result,fecha:args[2].fecha,asiento:args[2].asiento};
   if(refresh){result={...result,totals:{propuestoBs:250,propuestoUsd:25},lineas:result.lineas.map(l=>({...l,debeBs:250,debeUsd:25}))};return {ok:true,r:{actualizado:true,resultado:result}};}
   return {ok:true,r:{actualizado:false,archivo:{nombre:'AMORTIZACION_S4_'+result.asiento+'.xlsx',base64:'eA=='}}};
 }
 return {ok:false,error:'Operación inesperada'};
}};
const ctx={window,FileReader:class{readAsDataURL(f){this.result='data:application/octet-stream;base64,'+f.payload;this.onload()}},document:{querySelector:$,getElementById:id=>$('#'+id),querySelectorAll(){return []},addEventListener(){},documentElement:{},createElement(){return {click(){descargas.push(this.download)}}}},MutationObserver:class{observe(){}},localStorage:{getItem(){return null}},confirm:()=>true,console};
const page=fs.readFileSync('app/page.tsx','utf8'),src=fs.readFileSync('public/'+page.match(/src="\/(portal-v\d+\.js)\?v=\d+"/)[1],'utf8');
vm.runInNewContext(src.replace(/\}\)\(\);\s*$/, "S.emp='FEBECA';S.emps=[{empresa:'FEBECA',conta:true}];S.amortEmp=S.emp;S.amortPeriodo='2026-12';S.amortTab='mensual';window.renderAmort=()=>{S.amortResultado=null;return verAmort();};})();"),ctx);
const p={clave:'7777|J123',proveedor:'PROVEEDOR PRUEBA',nit:'J123',referencia:'Servicio de prueba',cuenta:'7.1.3.18.1.006',cc:'01.01.080.01',contrapartida:'1.2.1.01.2.006',tipo:'GASTO',clasificado:true,pendiente:false,amortizadoMesBs:200221.80,amortizadoMesUsd:203.89,propuestoBs:600665.38,propuestoUsd:611.68,saldoContableBs:600665.38,saldoContableUsd:611.68,saldoProyectadoBs:0,saldoProyectadoUsd:0,estado:'PROPUESTO',cruces:[]};
result.partidas=[p,{...p,clave:'AJUSTE',ajusteResidual:{moneda:'USD',autorizado:true,monto:0.01},propuestoBs:0,propuestoUsd:0.01,amortizadoMesBs:0,amortizadoMesUsd:0},{...p,clave:'PENDIENTE',pendiente:true,propuestoBs:0,propuestoUsd:0}];
result.totals={propuestoBs:600665.38,propuestoUsd:611.69};
(async()=>{
 // Activa de inmediato incluso con el cálculo anterior guardado.
 await window.renderAmort();
 const html=$('#amResultado').innerHTML;
 assert.match(html,/Amortización incompleta al 100%/);assert.match(html,/REGISTRADA POR MONTO MENOR/);
 assert.match(html,/600[,.]665[,.]38/);assert.match(html,/611[,.]68/);assert.match(html,/800[,.]887[,.]18/);assert.match(html,/200[,.]221[,.]80/);
 assert.ok(html.indexOf('Amortización incompleta')<html.indexOf('Control semanal'));
 $('#amVerFaltantes').onclick();assert.equal($('#amFiltro').value,'cuotasCierre');
 assert.match($('#amPartidas').innerHTML,/7777\|J123/);assert.doesNotMatch($('#amPartidas').innerHTML,/data-am-row="AJUSTE"/);
 // Historial nuevo con evidencia de importe confirmado distinto.
 result={...result,diferenciasAsientos:[{clave:p.clave,asiento:'CG123',cuenta:p.contrapartida,referencia:p.referencia,esperadoBs:800887.18,registradoBs:200221.80,diferenciaBs:600665.38,esperadoUsd:815.57,registradoUsd:203.89,diferenciaUsd:611.68}]};
 await window.renderAmort();assert.match($('#amResultado').innerHTML,/Asiento SFL CG123/);assert.match($('#amResultado').innerHTML,/Diferencias entre asientos confirmados y mayor SFL/);
 // Cuota completada: se quita la alerta aunque quede la evidencia histórica.
 result={...result,partidas:[{...p,propuestoBs:0,propuestoUsd:0,amortizadoMesBs:800887.18,amortizadoMesUsd:815.57}]};
 await window.renderAmort();assert.doesNotMatch($('#amResultado').innerHTML,/Amortización incompleta al 100%/);assert.match($('#amResultado').innerHTML,/Diferencias entre asientos confirmados y mayor SFL/);
 result={...result,semanal:{...result.semanal,semana:3},partidas:[p],diferenciasAsientos:[]};
 await window.renderAmort();assert.doesNotMatch($('#amResultado').innerHTML,/Amortización incompleta al 100%/);
 // Regresión 61.3.23: caso del cierre BEVAL con 25% confirmado en la app.
 result={...result,versionAlertas:61323,semanal:{...result.semanal,semana:4},partidas:[{...p,propuestoBs:0,propuestoUsd:0}],cuotasCierre:[],totals:{propuestoBs:0,propuestoUsd:0},cuadre:{cuentas:[{cuenta:'1.2.1.01.1.006',confirmadosBs:-71176.11,confirmadosUsd:-64.34},{cuenta:'1.2.1.01.2.006',confirmadosBs:-2074624.79,confirmadosUsd:-2340.71}],total:{confirmadosBs:-2145800.90,confirmadosUsd:-2405.05},diferenciaBs:0,diferenciaUsd:0},confirmacionesNoVisibles:[{asiento:'CGPRUEBA',fecha:'2026-12-31',cuenta:'1.2.1.01.1.006',componentes:5,bs:71176.11,usd:64.34},{asiento:'CGPRUEBA',fecha:'2026-12-31',cuenta:'1.2.1.01.2.006',componentes:12,bs:2074624.79,usd:2340.71}]};
 await window.renderAmort();let h=$('#amResultado').innerHTML;
 assert.match(h,/am-control-amber.*Confirmado en la aplicación · pendiente de conciliar con el mayor/);
 assert.match(h,/2[,.]145[,.]800[,.]90/);assert.match(h,/2[,.]405[,.]05/);assert.match(h,/CGPRUEBA/);
 assert.doesNotMatch(h,/Amortización incompleta al 100%|Amortización pendiente del corte/);
 // Dos avisos simultáneos, uno no sustituye al otro.
 result={...result,partidas:[p],cuotasCierre:undefined,totals:{propuestoBs:p.propuestoBs,propuestoUsd:p.propuestoUsd}};
 await window.renderAmort();h=$('#amResultado').innerHTML;assert.match(h,/Amortización incompleta al 100%/);assert.match(h,/Confirmado en la aplicación/);
 // Reimportación: la confirmación se retira de la alerta, la base se muestra conciliada.
 const prod={...p,clave:'3394109|E005013485',referencia:'PRODUSOFT SUSCRIPCION ANUAL',estado:'SIN CUOTA',inicio:'2026-09',meses:10,fecha:'2026-08-27',fechaPrimerMovimiento:'2026-08-27',fechaOrigenCargo:'2026-09-03',mesOrigen:'2026-09',saldoContableBs:879277.62,saldoContableUsd:1120,propuestoBs:0,propuestoUsd:0};
 result={...result,partidas:[prod],cuotasCierre:[],totals:{propuestoBs:0,propuestoUsd:0},cuadre:{cuentas:[],total:{confirmadosBs:0,confirmadosUsd:0},diferenciaBs:0,diferenciaUsd:0},confirmacionesNoVisibles:[]};
 await window.renderAmort();h=$('#amResultado').innerHTML;assert.match(h,/Conciliado con el mayor importado/);assert.match(h,/Gastos con saldo y sin cuota calculada/);
 assert.doesNotMatch(h,/Confirmado en la aplicación · pendiente de conciliar con el mayor|Amortización incompleta al 100%/);
 $('#amVerSinCuota').onclick();assert.equal($('#amFiltro').value,'sinCuota');const detalle=$('#amPartidas').innerHTML;assert.match(detalle,/PRODUSOFT/);assert.match(detalle,/2026-08-27/);assert.match(detalle,/2026-09-03/);assert.match(detalle,/SIN CUOTA · REVISIÓN CRÍTICA/);
 // Pendientes incluye tanto los gastos sin cuota como las cuotas nuevas.
 $('#amFiltro').value='pendientes';$('#amFiltro').onchange();assert.match($('#amPartidas').innerHTML,/PRODUSOFT/);
 result={...result,versionReclasificacionCargo:61324,partidas:[{...prod,estado:'PROPUESTO',propuestoBs:125611.08,propuestoUsd:160}],cuotasCierre:undefined};
 await window.renderAmort();$('#amFiltro').value='pendientes';$('#amFiltro').onchange();assert.match($('#amPartidas').innerHTML,/PRODUSOFT/);assert.match($('#amPartidas').innerHTML,/160[,.]00/);
 // El nuevo diseño también abre un resultado guardado en la versión previa.
 result={...result,versionAlertas:undefined,partidas:[{...prod,fechaPrimerMovimiento:undefined,fechaOrigenCargo:undefined}],cuadre:{cuentas:[],total:{confirmadosBs:-2145800.90,confirmadosUsd:-2405.05},diferenciaBs:0,diferenciaUsd:0}};
 await window.renderAmort();h=$('#amResultado').innerHTML;assert.match(h,/Confirmado en la aplicación/);assert.match($('#amPartidas').innerHTML,/2026-09 \(solo mes\)/);
 console.log('UI V61.3.23: alertas rojas y ámbar independientes, montos BEVAL, conciliación verde, aviso y filtro de gastos sin cuota, fechas y compatibilidad.');
 console.log('UI V61.3.19: alerta inmediata de cálculo anterior, importe menor, exclusión residual, filtro, evidencia de asiento, desaparición al completar y no alerta fuera de S4.');
})().catch(e=>{console.error(e);process.exitCode=1});
