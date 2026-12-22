const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const page=fs.readFileSync('app/page.tsx','utf8');
const src=fs.readFileSync('public/'+page.match(/src="\/(portal-v\d+\.js)\?v=\d+"/)[1],'utf8');
const ini=src.indexOf("$('#amPrevia').onclick=async()=>{const f=$('#amCatalogoFile')");
const fin=src.indexOf('\n}\n// V61.1:',ini);assert.ok(ini>=0&&fin>ini);
const script=src.slice(ini,fin);
async function caso(inc,falloGuardado){
 const nodes=new Map(),$=k=>{if(!nodes.has(k))nodes.set(k,{disabled:false,checked:false,files:[],innerHTML:''});return nodes.get(k);};
 $('#amCatalogoFile').files=[{size:58219}];const ops=[],msgs=[];
 const S={emp:'BEVAL',amortTab:'catalogo',amortCatTab:'importar'};
 const x={empresa:'BEVAL',periodo:'2026-12',filas:91,vinculadas:67,sinCoincidencia:24,diferencias:0,cuentas:['7.1.3.39.1.001'],centros:['01.01.089.01'],perfilesPendientes:['DISTRIBUCION_INTELIX'],centroSinDefinir:20,huella:'hash'};
 const ctx={$: $,S,emp:'BEVAL',esc:String,amKpis:items=>JSON.stringify(items),archivoBase64:async()=> 'bytes',call:async(emp,op,...args)=>{
  ops.push([emp,op,...args]);
  if(op==='amortizarCatalogoPrevia')return {tipoImportacion:'maestrosAuxiliar',maestrosAuxiliar:x};
  if(op==='amortizarCatalogoImportar'){if(falloGuardado)throw Error('Servidor no guardó');return {tipoImportacion:'maestrosAuxiliar',cuentas:1,centrosIncorporados:inc?1:0};}
  return {total:0,documentos:[]};
 },pintarAmCatalogo:()=>{},msg:(m)=>msgs.push(m),fallo:e=>msgs.push(e.message),console};
 vm.runInNewContext(script,ctx);await $('#amPrevia').onclick();
 assert.match($('#amPreviaResultado').innerHTML,/Auxiliar generado/);
 assert.match($('#amPreviaResultado').innerHTML,/DISTRIBUCION_INTELIX/);
 assert.match($('#amPreviaResultado').innerHTML,/91/);assert.match($('#amPreviaResultado').innerHTML,/67/);
 $('#amConfirmarCentrosAux').checked=inc;
 await $('#amConfirmarMaestrosAux').onclick();
 assert.equal(ops[1][1],'amortizarCatalogoImportar');assert.equal(ops[1][3].huella,'hash');assert.equal(ops[1][3].incorporarCentros,inc);
 assert.equal($('#amConfirmarMaestrosAux').disabled,false);
 if(falloGuardado){assert.equal(ops.length,2);assert.match(msgs[0],/Servidor no guardó/);return;}
 assert.equal(ops[2][1],'amortizarCatalogoLeer');assert.match(msgs[0],/Maestros verificados/);assert.equal(S.amortCatTab,'reglas');
}
(async()=>{await caso(true,false);await caso(false,false);await caso(true,true);console.log('OK: interfaz del auxiliar, confirmación explícita de CC, recibo y error de escritura.');})().catch(e=>{console.error(e);process.exitCode=1});
