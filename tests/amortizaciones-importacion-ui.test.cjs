const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const page=fs.readFileSync('app/page.tsx','utf8');
const script=page.match(/src="\/(portal-v\d+\.js)\?v=\d+"/)[1];
assert.equal(script,'portal-v6136.js');
const src=fs.readFileSync('public/'+script,'utf8');
assert.match(src,/v61\.3\.6/);
// Ejecutar literalmente el manejador servido a Vercel, con acciones y DOM simulados.
const ini=src.indexOf("$('#amConfirmarImport').onclick=async()=>{");
const fin=src.indexOf("\n  }catch(e){fallo(e);}",ini);
assert.ok(ini>=0&&fin>ini);
const handler=src.slice(ini,fin);
async function caso(tipo){
 const recibo={total:1,faltantes:[]},r={total:1,documentos:[{clave:'A'}]};
 const actual={total:1,documentos:[{clave:'A'}]},btn={disabled:false};
 const S={emp:'BEVAL',amortTab:'catalogo',amortCatTab:'importar'};
 const msgs=[],ops=[],renders=[];
 const ctx={$:()=>btn,emp:'BEVAL',S,r,data:'base64',call:async(e,op,arg)=>{
  assert.equal(e,'BEVAL');ops.push(op);
  if(op==='amortizarCatalogoImportar'){
   assert.equal(arg,'base64');if(tipo==='error')throw Error('Excel no válido');return recibo;
  }
  if(tipo==='refresco')throw Error('fallo de lectura');return actual;
 },pintarAmCatalogo:(a,e)=>renders.push([a,e]),msg:(m,t)=>msgs.push([m,t]),fallo:e=>msgs.push([e.message,'err'])};
 vm.runInNewContext(handler,ctx);
 await btn.onclick();assert.equal(btn.disabled,false);
 if(tipo==='ok'){assert.equal(S.amortCat,actual);assert.equal(S.amortCatTab,'documentos');assert.deepEqual(ops,['amortizarCatalogoImportar','amortizarCatalogoLeer']);assert.match(msgs[0][0],/guardado y verificado/);assert.equal(renders.length,1);}
 if(tipo==='refresco'){assert.match(msgs[0][0],/confirmó el guardado/);assert.equal(msgs[0][1],'info');assert.equal(renders.length,0);}
 if(tipo==='error'){assert.match(msgs[0][0],/No se confirmó el guardado/);assert.equal(msgs[0][1],'err');assert.deepEqual(ops,['amortizarCatalogoImportar']);}
}
(async()=>{await caso('ok');await caso('refresco');await caso('error');console.log('OK: bundle activo, confirmación, recarga y error de escritura diferenciados.');})().catch(e=>{console.error(e);process.exitCode=1;});
