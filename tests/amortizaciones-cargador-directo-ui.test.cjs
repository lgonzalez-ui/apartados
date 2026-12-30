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
 if(op==='amortizarRecalcular'){result={...result,fecha:args[1].fecha,asiento:args[1].asiento};return {ok:true,r:result};}
 if(op==='amortizarGenerarSemana'){
   if(fail)return {ok:false,error:'El asiento ya existe'};
   result={...result,fecha:args[2].fecha,asiento:args[2].asiento};
   if(refresh){result={...result,totals:{propuestoBs:250,propuestoUsd:25},lineas:result.lineas.map(l=>({...l,debeBs:250,debeUsd:25}))};return {ok:true,r:{actualizado:true,resultado:result}};}
   return {ok:true,r:{actualizado:false,archivo:{nombre:'AMORTIZACION_S4_'+result.asiento+'.xlsx',base64:'eA=='}}};
 }
 return {ok:false,error:'Operación inesperada'};
}};
const ctx={window,document:{querySelector:$,getElementById:id=>$('#'+id),querySelectorAll(){return []},addEventListener(){},documentElement:{},createElement(){return {click(){descargas.push(this.download)}}}},MutationObserver:class{observe(){}},localStorage:{getItem(){return null}},confirm:()=>true,console};
const page=fs.readFileSync('app/page.tsx','utf8'),src=fs.readFileSync('public/'+page.match(/src="\/(portal-v\d+\.js)\?v=\d+"/)[1],'utf8');
vm.runInNewContext(src.replace(/\}\)\(\);\s*$/, "S.emp='FEBECA';S.emps=[{empresa:'FEBECA',conta:true}];S.amortEmp=S.emp;S.amortPeriodo='2026-12';S.amortTab='mensual';window.renderAmort=()=>{S.amortResultado=null;return verAmort();};})();"),ctx);
(async()=>{
 await window.renderAmort();assert.match($('#amPanel').innerHTML,/id="amSflTop"/);assert.match($('#amBaseGuardada').textContent,/No necesita volver a cargarlo/);
 assert.equal($('#amFecha').value,'2026-12-28');assert.equal($('#amHistorialConfirmado').checked,true);
 $('#amFecha').value='2026-12-31';$('#amAsiento').value='CG00004095';
 fail=true;await $('#amSflTop').onclick();assert.match($('#msg').innerHTML,/El asiento ya existe/);assert.equal($('#amAsiento').value,'CG00004095');assert.equal($('#amSflTop').disabled,false);
 fail=false;refresh=true;await $('#amSflTop').onclick();assert.equal(descargas.length,0);assert.match($('#msg').innerHTML,/Revise los importes actualizados/);assert.equal($('#amFecha').value,'2026-12-31');assert.equal($('#amAsiento').value,'CG00004095');
 refresh=false;await $('#amSflTop').onclick();assert.deepEqual(descargas,['AMORTIZACION_S4_CG00004095.xlsx']);const g=calls.filter(c=>c[1]==='amortizarGenerarSemana');assert.equal(g[2][2][2].fecha,'2026-12-31');assert.equal(g[2][2][2].asiento,'CG00004095');assert.match(g[2][2][2].firma,/250,25/);
 $('#amAsiento').value='CG00004096';await $('#amProcesar').onclick();const c=calls.find(c=>c[1]==='amortizarRecalcular');assert.equal(c[2][1].asiento,'CG00004096');assert.equal(calls.some(c=>c[1]==='amortizarProcesar'),false);
 $('#amMayor').files=[{size:10}];const before=calls.length;await $('#amSflTop').onclick();assert.equal(calls.length,before);assert.match($('#msg').innerHTML,/archivo nuevo seleccionado/);
 console.log('UI: mayor guardado, encabezado actualizado, generación directa, actualización de previa sin emisión, error sin perder valores y recálculo sin archivo.');
})().catch(e=>{console.error(e);process.exitCode=1});
