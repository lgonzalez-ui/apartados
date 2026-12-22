const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes=new Map(),btns=[{dataset:{amCorr:'0'},checked:false},{dataset:{amCorr:'1'},checked:false}];
const $=s=>{if(!nodes.has(s))nodes.set(s,{value:'',style:{},dataset:{},classList:{toggle(){}},addEventListener(){},setAttribute(){},querySelectorAll(sel){return s==='#amCorrTabla'&&sel==='[data-am-corr]'?btns:[]},scrollIntoView(){}});return nodes.get(s)};
const data={huella:'huella',periodo:'2026-12',desde:'2026-07',fecha:'2026-12-21',cuentas:[{cuenta:'1.2.1.01.1.006',bs:1000,usd:100},{cuenta:'1.2.1.01.2.006',bs:-50,usd:-5}],movimientos:[
 {i:0,fecha:'2026-11-03',periodo:'2026-11',asiento:'CG9991',cuenta:'1.2.1.01.1.006',fuente:'FAC9901',nit:'J123',ref:'Corporativa cargo',debBs:200,creBs:0,debUsd:20,creUsd:0,bloqueo:''},
 {i:1,fecha:'2026-12-03',periodo:'2026-12',asiento:'CG9992',cuenta:'1.2.1.01.2.006',fuente:'FAC9902',nit:'J124',ref:'Corporativa abono',debBs:0,creBs:10,debUsd:0,creUsd:1,bloqueo:''},
 {i:2,fecha:'2026-11-01',periodo:'2026-11',asiento:'CG9993',cuenta:'1.2.1.01.1.006',fuente:'FAC9903',nit:'J125',ref:'Protegida',debBs:100,creBs:0,debUsd:10,creUsd:0,bloqueo:'Documento asociado a amortización confirmada.'}
]};
let fail=true,saved=null;const calls=[];
const window={addEventListener(){},scrollTo(){},__rpc:async(emp,op,args)=>{calls.push([emp,op,args]);if(op==='amortizarMayorCorreccionLeer')return {ok:true,r:data};if(fail)return {ok:false,error:'La base cambió'};return {ok:true,r:{correccion:{excluidas:2,despues:{bs:760,usd:76}}}};}};
const ctx={window,document:{querySelector:$,getElementById:id=>$('#'+id),querySelectorAll(){return []},addEventListener(){},documentElement:{}},MutationObserver:class{observe(){}},localStorage:{getItem(){return null}},confirm:()=>true,console};
const page=fs.readFileSync('app/page.tsx','utf8'),src=fs.readFileSync('public/'+page.match(/src="\/(portal-v\d+\.js)\?v=\d+"/)[1],'utf8');
vm.runInNewContext(src.replace(/\}\)\(\);\s*$/, "S.emp='SILLACA'; S.amortTab='mensual'; S.amortPeriodo='2026-12'; window.testCorr=(cb)=>abrirCorreccionMayor(S.emp,S.amortPeriodo,cb);})();"),ctx);
(async()=>{
 await window.testCorr(x=>saved=x);
 assert.equal(calls[0][0],'SILLACA');assert.equal(calls[0][1],'amortizarMayorCorreccionLeer');
 assert.match($('#amCorrTabla').innerHTML,/data-am-corr="2"[^>]*disabled/);
 assert.equal($('#amCorrGuardar').disabled,true);
 btns.forEach(b=>{b.checked=true;b.onchange()});
 assert.match($('#amCorrResumen').innerHTML,/800\.00/);assert.match($('#amCorrResumen').innerHTML,/-40\.00/);
 $('#amCorrBuscar').value='CG9992';$('#amCorrBuscar').oninput();assert.doesNotMatch($('#amCorrTabla').innerHTML,/CG9991/);assert.match($('#amCorrConteo').textContent,/2 líneas seleccionadas/);
 $('#amCorrMotivo').value='Líneas de otra contabilidad';$('#amCorrMotivo').oninput();assert.equal($('#amCorrGuardar').disabled,true);
 $('#amCorrConfirmar').checked=true;$('#amCorrConfirmar').onchange();assert.equal($('#amCorrGuardar').disabled,false);
 await $('#amCorrGuardar').onclick();assert.match($('#amCorrError').textContent,/base cambió/);assert.equal(saved,null);assert.equal($('#amCorrGuardar').disabled,false);
 fail=false;await $('#amCorrGuardar').onclick();assert.equal(calls[2][1],'amortizarMayorCorregir');assert.deepEqual(Array.from(calls[2][2][1].indices),[0,1]);assert.equal(calls[2][2][1].confirmar,true);assert.equal(calls[2][2][1].huella,'huella');assert.equal(saved.correccion.excluidas,2);assert.equal($('#modalBg').style.display,'none');
 console.log('Corrección UI: filtros, selección, dos signos, vista previa, confirmación, bloqueo de línea protegida, error sin cerrar, RPC y refresco OK');
})().catch(e=>{console.error(e);process.exitCode=1});
