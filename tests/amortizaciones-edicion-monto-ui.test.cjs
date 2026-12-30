const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const editBtn={dataset:{amCorrEdit:'1'}},nodes=new Map(),btns=[{dataset:{amCorr:'0'},checked:false},{dataset:{amCorr:'1'},checked:false}];
const $=s=>{if(!nodes.has(s))nodes.set(s,{value:'',style:{},dataset:{},classList:{toggle(){}},addEventListener(){},setAttribute(){},querySelectorAll(sel){return s==='#amCorrTabla'&&sel==='[data-am-corr]'?btns:s==='#amCorrTabla'&&sel==='[data-am-corr-edit]'?[editBtn]:[]},scrollIntoView(){}});return nodes.get(s)};
const data={huella:'huella',periodo:'2026-12',desde:'2026-07',fecha:'2026-12-21',cuentas:[{cuenta:'1.2.1.01.1.006',bs:1000,usd:100},{cuenta:'1.2.1.01.2.006',bs:-50,usd:-5}],movimientos:[
 {i:0,fecha:'2026-11-03',periodo:'2026-11',asiento:'CG9991',cuenta:'1.2.1.01.1.006',fuente:'FAC9901',nit:'J123',ref:'Corporativa cargo',debBs:200,creBs:0,debUsd:20,creUsd:0,bloqueo:''},
 {i:1,fecha:'2026-12-03',periodo:'2026-12',asiento:'CG9992',cuenta:'1.2.1.01.2.006',fuente:'FAC9902',nit:'J124',ref:'Corporativa abono',debBs:0,creBs:10,debUsd:0,creUsd:1,bloqueo:'',ladoEdicion:'cre'},
 {i:2,fecha:'2026-11-01',periodo:'2026-11',asiento:'CG9993',cuenta:'1.2.1.01.1.006',fuente:'FAC9903',nit:'J125',ref:'Protegida',debBs:100,creBs:0,debUsd:10,creUsd:0,bloqueo:'Documento asociado a amortización confirmada.'}
]};
let fail=true,saved=null;const calls=[];
const window={addEventListener(){},scrollTo(){},__rpc:async(emp,op,args)=>{calls.push([emp,op,args]);if(op==='amortizarMayorCorreccionLeer')return {ok:true,r:data};if(fail)return {ok:false,error:'La base cambió'};return {ok:true,r:{correccion:{editadas:1,excluidas:0,despues:{bs:760,usd:76}}}};}};
const ctx={window,document:{querySelector:$,getElementById:id=>$('#'+id),querySelectorAll(){return []},addEventListener(){},documentElement:{}},MutationObserver:class{observe(){}},localStorage:{getItem(){return null}},confirm:()=>true,console};
const page=fs.readFileSync('app/page.tsx','utf8'),src=fs.readFileSync('public/'+page.match(/src="\/(portal-v\d+\.js)\?v=\d+"/)[1],'utf8');
vm.runInNewContext(src.replace(/\}\)\(\);\s*$/, "S.emp='SILLACA'; S.amortTab='mensual'; S.amortPeriodo='2026-12'; window.testCorr=(cb)=>abrirCorreccionMayor(S.emp,S.amortPeriodo,cb);})();"),ctx);
(async()=>{
 await window.testCorr(x=>saved=x);
 assert.match($('#amCorrTabla').innerHTML,/data-am-corr-edit="1"/);
 assert.doesNotMatch($('#amCorrTabla').innerHTML,/data-am-corr-edit="[02]"/);
 await editBtn.onclick();
 assert.equal($('#amCorrListado').hidden,true);
 assert.match($('#amCorrEdicion').innerHTML,/Editar monto · Crédito/);
 assert.match($('#amCorrEdicion').innerHTML,/value="10"/);
 $('#amCorrNuevoBs').value='10';$('#amCorrNuevoUsd').value='1';$('#amCorrNuevoBs').oninput();
 assert.equal($('#amCorrEditGuardar').disabled,true);
 $('#amCorrNuevoBs').value='-1';$('#amCorrNuevoBs').oninput();assert.equal($('#amCorrEditGuardar').disabled,true);
 $('#amCorrNuevoBs').value='5.25';$('#amCorrNuevoUsd').value='0.5';$('#amCorrNuevoUsd').oninput();
 assert.equal($('#amCorrEditGuardar').disabled,false);
 assert.match($('#amCorrImpacto').textContent,/4\.75/);
 $('#amCorrEditCancelar').onclick();assert.equal($('#amCorrListado').hidden,false);
 await editBtn.onclick();$('#amCorrNuevoBs').value='5.25';$('#amCorrNuevoUsd').value='0.5';$('#amCorrNuevoUsd').oninput();
 await $('#amCorrEditGuardar').onclick();assert.match($('#amCorrEditError').textContent,/base cambió/);assert.equal(saved,null);
 fail=false;await $('#amCorrEditGuardar').onclick();
 assert.equal(calls[2][1],'amortizarMayorCorregir');const f=calls[2][2][1];assert.equal(f.edicion.i,1);assert.equal(f.edicion.bs,'5.25');assert.equal(f.edicion.usd,'0.5');assert.equal(f.confirmar,true);assert.equal(f.huella,'huella');assert.equal(saved.correccion.editadas,1);assert.equal($('#modalBg').style.display,'none');
 console.log('Edición UI: importe anterior, edición del crédito, vista de impacto, cancelar, error sin perder valores, guardar directo y recalcular.');
})().catch(e=>{console.error(e);process.exitCode=1});
