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
vm.runInNewContext(src.replace(/\}\)\(\);\s*$/, "S.emp='BEVAL'; S.amortTab='mensual'; S.amortPeriodo='2026-12'; window.testBatch=(r,cat)=>pintarAmResultado(r,cat,S.emp);})();"),ctx);
(async()=>{
 window.testBatch(r,cat);
 assert.match($('#amPartidas').innerHTML,/class="am-accion"/);assert.match($('#amPartidas').innerHTML,/data-am-select="0"/);assert.doesNotMatch($('#amPartidas').innerHTML,/data-am-select="[34]"/);
 assert.equal($('#amEditarVarias').disabled,true);
 $('#amBusqueda').value='DOC';$('#amBusqueda').oninput();
 for(const i of [0,2]){selectBtns[i].checked=true;selectBtns[i].onchange();}
 assert.equal($('#amSeleccionInfo').textContent,'2 seleccionadas');
 $('#amRevisionTabla').scrollTop=250;$('#amRevisionTabla').scrollLeft=24;
 $('#amEditarVarias').onclick();assert.equal($('#amProcesar').disabled,true);assert.equal($('#amCorrPreparar').disabled,true);assert.match($('#amEdicion').innerHTML,/Editar 2 partidas/);assert.match($('#amEdicion').innerHTML,/Guardar 2 y recalcular/);assert.match($('#amEdicion').innerHTML,/amePlazo_1/);
 $('#amCcComun').value='INTELIX';$('#amAplicarCc').onclick();assert.equal($('#ameCc').value,'INTELIX');assert.equal($('#ameCc_1').value,'INTELIX');
 for(const [i,cuenta,cc,meses] of [[0,'7.1.3.18.1.006','INTELIX','1'],[1,'7.1.3.24.1.001','01.01.089.01','3']]){const suffix=i?'_'+i:'';for(const [k,v] of Object.entries({Tipo:'GASTO',Cuenta:cuenta,Cc:cc,Contra:'1.2.1.01.2.006',Inicio:'2026-12',Meses:meses}))$('#ame'+k+suffix).value=v;}
 $('#amePlazo_1').checked=true;
 await $('#ameGuardar').onclick();assert.equal(calls.length,1);assert.match($('#amEdicionError').textContent,/DOC2/);assert.equal($('#ameMeses_1').value,'3');assert.equal($('#ameCancelar').disabled,false);
 fail=false;await $('#ameGuardar').onclick();assert.equal(calls.length,2);assert.equal(calls[1][1],'amortizarGuardarClasificacion');assert.equal(calls[1][2][1].length,2);assert.equal(calls[1][2][1][1].confirmarPlazo,true);assert.equal(calls[1][2][1][1].meses,3);assert.equal(calls[1][2][1][0].cc,'INTELIX');
 assert.equal($('#amProcesar').disabled,false);assert.equal($('#amCorrPreparar').disabled,false);assert.equal($('#amProcesar').dataset.amDisabled,undefined);
 assert.equal($('#amFiltro').value,'pendientes');assert.equal($('#amBusqueda').value,'DOC');assert.equal($('#amRevisionTabla').scrollTop,250);assert.equal($('#amRevisionTabla').scrollLeft,24);assert.equal(scroll.at(-1),550);assert.doesNotMatch($('#amPartidas').innerHTML,/DOC0\|J123|DOC2\|J123/);assert.equal($('#amSeleccionInfo').textContent,'0 seleccionadas');
 console.log('Edición múltiple UI: selección, exclusión de casos especiales, centro común, confirmación de plazo, error sin perder datos, lote, filtros y restauración de offsets OK');
})().catch(e=>{console.error(e);process.exitCode=1});
