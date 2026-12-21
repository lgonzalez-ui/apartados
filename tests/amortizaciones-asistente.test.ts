import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ExcelJS from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import type {Q} from '../lib/db';
import * as AM from '../lib/amortizaciones';
const a={conta:true,areas:[],email:'tests@example.test'}, PREP='1.2.1.01.1.006',AMORT='1.2.1.01.2.006', per='2026-11';
async function main(){
 const [cat,txt,...files]=process.argv.slice(2);assert.equal(files.length,3);
 const pg=new PGlite();await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 const insert=async(c:string)=>Number((await q('INSERT INTO empresas(codigo,prefijo) VALUES($1,$2) RETURNING id',[c,c.slice(0,3)]))[0].id);
 const feb=await insert('FEBECA');await tx(t=>AM.importarCatalogoAmortizacion(t,feb,a,fs.readFileSync(cat).toString('base64')));
 const before=await AM.leerCatalogoAmortizacion(q,feb,a);
 const js=fs.readFileSync(new URL('../public/portal-v6100.js',import.meta.url),'utf8');
 const parse=vm.runInNewContext(js.slice(js.indexOf('function leerNitAsistente'),js.indexOf('function pintarAsistenteAm'))+'\nleerNitAsistente');
 const inputTxt=fs.readFileSync(txt,'utf8');
 for(const [i,empresa] of ['BEVAL','SILLACA','PRISMA'].entries()){
   const id=await insert(empresa), raw=parse(inputTxt,empresa);
   assert.ok(raw.length>100);assert.equal(new Set(raw.map((x:any)=>x.nit)).size,raw.length);
   const valid=raw.find((x:any)=>x.nit==='J003274445')||raw[0];
   await q('INSERT INTO terceros(empresa_id,nit,razon_social) VALUES($1,$2,$3)',[id,valid.nit,'Nombre preexistente de prueba']);
   await assert.rejects(tx(t=>AM.importarNitAmortizacion(t,id,a,[{...raw[0],empresa:'FEBECA'}])),/otra empresa/);
   let agregados=0;for(let j=0;j<raw.length;j+=1000){const x=await tx(t=>AM.importarNitAmortizacion(t,id,a,raw.slice(j,j+1000)));agregados+=x.incorporados;}
   assert.equal(agregados,raw.length-1);
   assert.equal((await q('SELECT razon_social FROM terceros WHERE empresa_id=$1 AND nit=$2',[id,valid.nit]))[0].razon_social,'Nombre preexistente de prueba');
   const repetir=await tx(t=>AM.importarNitAmortizacion(t,id,a,raw.slice(0,1000)));assert.equal(repetir.incorporados,0);
   for(const c of [PREP,AMORT,'7.1.3.22.1.002','7.1.3.22.1.003','2.1.2.09.1.014','2.1.2.09.1.020','2.1.2.09.1.006','7.1.3.24.1.001','7.1.3.35.1.001'])await q('INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,$2,$3)',[id,c,'Cuenta de prueba']);
   await q("INSERT INTO centros_costo(empresa_id,cc) VALUES($1,'01.01.080.01')",[id]);
   const file=fs.readFileSync(files[i]),input={periodo:per,empresaConfirmada:true,mayor:file.toString('base64')};
   await assert.rejects(AM.previaAsistenteAmortizacion(q,id,a,{...input,empresaConfirmada:false}),/Confirme/);
   const res=await AM.previaAsistenteAmortizacion(q,id,a,input);
   const w=new ExcelJS.Workbook();await w.xlsx.load(file as any);
   const mv=AM.leerMayor(w,per,'2026-07',true).movs;
   const net=(k:'Bs'|'Usd')=>Math.round(mv.reduce((s,v)=>s+(k==='Bs'?v.debBs-v.creBs:v.debUsd-v.creUsd),0)*100)/100;
   assert.equal(res.saldoBs,net('Bs'));assert.equal(res.saldoUsd,net('Usd'));assert.equal(res.movimientos,mv.length);
   assert.equal((await AM.leerCatalogoAmortizacion(q,id,a)).total,0);
   assert.equal((await q('SELECT * FROM amortizaciones_procesos WHERE empresa_id=$1',[id])).length,0);
   const nombres=new Map(raw.map((x:any)=>[x.nit,x.nombre]));
   assert.ok(res.filas.every(r=>!r.proveedor||r.proveedor===(r.nit===valid.nit?'Nombre preexistente de prueba':(nombres.get(r.nit)||(empresa==='PRISMA'&&r.nit==='J505859617'?'KUENTRO ORG, C.A.':undefined)))));
   console.log(empresa,JSON.stringify({movimientos:res.movimientos,nitImportados:raw.length,documentos:res.filas.length,nombres:res.nombres,saldoBs:res.saldoBs,saldoUsd:res.saldoUsd,estados:Object.fromEntries(['SUGERENCIA','PENDIENTE','SIN SALDO','REVISAR'].map(x=>[x,res.filas.filter(r=>r.estado===x).length])),abiertos:res.filas.filter(r=>!r.sinSaldo).length,nominaSeparada:res.filas.filter(r=>r.clave.includes('|CTA:')).length,ambiguos:res.filas.filter(r=>r.motivo.includes('misma referencia')).length}));
   if(empresa==='BEVAL')assert.ok(res.filas.some(r=>r.clave.includes('|CTA:')&&r.cuenta==='7.1.3.22.1.002'));
   if(empresa==='SILLACA')assert.ok(res.filas.some(r=>r.motivo.includes('misma referencia')&&r.bloqueada));
   const candidate=res.filas.find(r=>!r.bloqueada&&r.cuenta&&['2.1.2.09.1.014','2.1.2.09.1.020','2.1.2.09.1.006'].includes(r.cuenta));
   if(candidate){
     const approval={...candidate,inicio:candidate.inicio>=candidate.mesOrigen?candidate.inicio:candidate.mesOrigen};
     const bad={...approval,cuenta:'9.9.9.99.9.999'};await assert.rejects(tx(t=>AM.guardarAsistenteAmortizacion(t,id,a,input,[bad])),/plan de la casa/);
     await assert.rejects(tx(t=>AM.guardarAsistenteAmortizacion(t,id,a,input,[approval,approval])),/no disponible/);
     assert.equal((await AM.leerCatalogoAmortizacion(q,id,a)).total,0);
     const saved=await tx(t=>AM.guardarAsistenteAmortizacion(t,id,a,input,[approval]));assert.equal(saved.guardados,1);
     const again=await AM.previaAsistenteAmortizacion(q,id,a,input);assert.equal(again.filas.find(r=>r.clave===candidate.clave)?.estado,'CATALOGADO');
     await assert.rejects(tx(t=>AM.guardarAsistenteAmortizacion(t,id,a,input,[approval])),/no disponible/);
     const exportado=await AM.exportarCatalogoAsistente(q,id,a),wb=new ExcelJS.Workbook();await wb.xlsx.load(Buffer.from(exportado.base64,'base64') as any);
     const catalogo=AM.leerHojaCatalogo(wb.getWorksheet('AMORTIZACION BS')!);assert.equal(catalogo.documentos[0].clave,candidate.clave);
     const calculo=await tx(t=>AM.procesarAmortizacion(t,id,a,{periodo:per,fecha:'2026-11-30',asiento:'CG9900',mayor:input.mayor,semanal:true,alcanceMayor:'ejercicio'}));
     assert.equal(calculo.totals.saldoContableBs,res.saldoBs);assert.equal(calculo.totals.saldoContableUsd,res.saldoUsd);assert.equal(calculo.partidas.find(x=>x.clave===candidate.clave)?.clasificado,true);
   }
 }
 // Contrapartidas históricas: prueba sintética, no se inventan líneas de los archivos reales.
 const id=Number((await q("SELECT id FROM empresas WHERE codigo='PRISMA'"))[0].id);
 const rows:any[][]=[['2026-08-01',PREP,'CP111','FAC987654','SERVICIO DE PRUEBA SEPT.26','J999999999',100,0,10,0,'00.00.000.00'],['2026-09-01',AMORT,'CG222','FAC987654','SERVICIO DE PRUEBA SEPT.26','J999999999',0,25,0,2.5,'00.00.000.00']];
 const excel=async(rows:any[][])=>{const w=new ExcelJS.Workbook(),s=w.addWorksheet('Mayor');s.addRow(['Fecha','Cuenta Contable','Asiento','Fuente','Referencia','NIT','Débito VES','Crédito VES','Débito Dólar','Crédito Dólar','Centro Costo']);rows.forEach(r=>s.addRow(r));return Buffer.from(await w.xlsx.writeBuffer()).toString('base64');};
 const offset=['2026-09-01','7.1.3.24.1.001','CG222','FAC987654','SERVICIO DE PRUEBA SEPT.26','J999999999',25,0,2.5,0,'01.01.080.01'];
 const auth={periodo:per,empresaConfirmada:true,mayor:await excel(rows),asientos:await excel([offset])};
 const r=await AM.previaAsistenteAmortizacion(q,id,a,auth);
 assert.equal(r.crucesAsientos,1);assert.equal(r.filas[0].cuenta,offset[1]);assert.equal(r.filas[0].cc,offset[10]);assert.equal(r.filas[0].saldoBs,75);
 const malo=[...offset];malo[8]=5;const bad=await AM.previaAsistenteAmortizacion(q,id,a,{...auth,asientos:await excel([malo])});assert.equal(bad.crucesAsientos,0);
 const otro=[...offset];otro[5]='J777777777';const badNit=await AM.previaAsistenteAmortizacion(q,id,a,{...auth,asientos:await excel([otro])});assert.equal(badNit.crucesAsientos,0);
 assert.deepEqual(await AM.leerCatalogoAmortizacion(q,feb,a),before);
 await pg.close();
 console.log('OK: 3 mayores reales, importación NIT por casa, saldos, aprobación validada, persistencia, exportación y catálogo FEBECA intacto.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
