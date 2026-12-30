const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes=new Map(), selectBtns=[],editBtns=[];
const $=s=>{if(!nodes.has(s))nodes.set(s,{value:'',style:{},dataset:{},classList:{toggle(){}},addEventListener(){},setAttribute(){},querySelectorAll(sel){return s==='#amPartidas'?(sel==='[data-am-select]'?selectBtns:sel==='[data-am-edit]'?editBtns:[]):[];},scrollIntoView(){}});return nodes.get(s)};
const cat={tipos:['GASTO'],plan:[{cuenta:'7.1.3.18.1.006',descripcion:'Gasto'},{cuenta:'7.1.3.24.1.001',descripcion:'Membresía'}],centros:['01.01.080.01','01.01.089.01'],perfiles:['INTELIX'],detallePerfiles:[{codigo:'INTELIX',valida:true,filas:[{cc:'01.01.080.01',pct:12},{cc:'01.01.089.01',pct:88}]}]};
const partidas=Array.from({length:5},(_,i)=>({clave:'DOC'+i+'|J123',nit:'J123',proveedor:'Proveedor',referencia:'F/'+i+' servicio',mesOrigen:'2026-11',tipo:'GASTO',cuenta:'7.1.3.18.1.006',cc:'01.01.080.01',contrapartida:'1.2.1.01.2.006',inicio:'2026-12',meses:1,pendiente:true,clasificado:true,estado:'REVISAR',origen:'Regla aprobada',motivo:'Confirme',saldoContableBs:1000,saldoContableUsd:10,propuestoBs:0,propuestoUsd:0,saldoProyectadoBs:1000,saldoProyectadoUsd:10}));
partidas[2].revisionInicio=true;partidas[3].ajusteResidual={monto:33.49};partidas[4].manualMercadeo=true;
const r={periodo:'2026-12',fecha:'2026-12-21',asiento:'CG123',warnings:[],partidas,clasificados:5,pendientes:5,enEspera:1,envios:[],lineas:[],totals:{propuestoBs:0,propuestoUsd:0},cuadre:{cuentas:[],total:{},diferenciaBs:0,diferenciaUsd:0},semanal:{semana:3,origen:'Mayor',historialVerificado:true},versionResidualBs:6139,versionMercadeo:612,versionTraspasos:613,formatoAuxiliar:6004,reglaInicioVersion:6003};
for(let i=0;i<5;i++){editBtns.push({dataset:{amEdit:String(i)}});if(i<3)selectBtns.push({dataset:{amSelect:String(i)},checked:false});}
let fail=true;const calls=[],scroll=[];
const window={addEventListener(){},scrollY:550,scrollTo(x,y){scroll.push(y);},__rpc:async(emp,op,args)=>{calls.push([emp,op,args]);if(fail)return {ok:false,error:'DOC2: Centro inválido'};return {ok:true,r:{...r,pendientes:3,partidas:r.partidas.map(p=>args[1].some(f=>f.clave===p.clave)?{...p,pendiente:false}:p)}};}};
const ctx={window,document:{querySelector:$,getElementById:id=>$('#'+id),querySelectorAll(){return []},addEventListener(){},documentElement:{}},MutationObserver:class{observe(){}},localStorage:{getItem(){return null}},confirm:()=>true,console};
const page=fs.readFileSync('app/page.tsx','utf8'),src=fs.readFileSync('public/'+page.match(/src="\/(portal-v\d+\.js)\?v=\d+"/)[1],'utf8');
vm.runInNewContext(src.replace(/\}\)\(\);\s*$/, "S.emp='FEBECA'; S.amortTab='mensual'; S.amortPeriodo='2026-12'; window.testBatch=(r,cat)=>pintarAmResultado(r,cat,S.emp);})();"),ctx);
(async()=>{
 window.testBatch(r,cat);
 $('#amBusqueda').value='DOC';$('#amBusqueda').oninput();
 selectBtns[0].checked=true;selectBtns[0].onchange();selectBtns[2].checked=true;selectBtns[2].onchange();
 $('#amEditarVarias').onclick();
 assert.match($('#amEdicion').innerHTML,/Boletos al exterior/);
 for(const suffix of ['','_1']){
  for(const [k,v] of Object.entries({Tipo:'GASTO',Cuenta:'7.1.3.18.1.006',Cc:'01.01.080.01',Contra:'1.2.1.01.2.006',Inicio:'2027-01',Meses:'1'}))$('#ame'+k+suffix).value=v;
 }
 $('#ameFiscal').checked=true;$('#ameFiscal').onchange();
 assert.equal($('#ameCuenta').value,'7.1.3.43.1.003');
 assert.equal($('#ameNoDed').value,'7.1.3.43.1.998');
 assert.equal($('#ameCuenta').readOnly,true);assert.equal($('#ameFiscalCampos').hidden,false);
 // Turn off resets account and keeps the other document independent.
 $('#ameFiscal').checked=false;$('#ameFiscal').onchange();
 assert.equal($('#ameCuenta').value,'7.1.3.18.1.006');assert.equal($('#ameFiscalCampos').hidden,true);
 $('#ameFiscal').checked=true;$('#ameFiscal').onchange();
 $('#amePlazo_1').checked=true;fail=false;
 await $('#ameGuardar').onclick();
 assert.equal(calls.length,1);
 const fs=calls[0][2][1];assert.equal(fs[0].cuenta,'7.1.3.43.1.003');assert.equal(fs[0].cuentaNoDeducible,'7.1.3.43.1.998');assert.equal(fs[1].cuentaNoDeducible,'');
 console.log('UI: autocompleta cuentas FEBECA, permite desactivar, y guarda cada documento independientemente.');
})().catch(e=>{console.error(e);process.exitCode=1});
