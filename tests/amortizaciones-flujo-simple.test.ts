import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import type {Q} from '../lib/db';
import * as AM from '../lib/amortizaciones';
const a={conta:true,areas:[],email:'pruebas@example.test'};
const P='1.2.1.01.1.006',A='1.2.1.01.2.006',G='7.1.3.18.1.006',CC='01.01.080.01',per='2026-12';
const firma=(r:any)=>JSON.stringify(r.lineas.map((l:any)=>[l.clave,l.cuenta,l.cc,l.nit,l.fuente,l.referencia,l.debeBs,l.debeUsd,l.haberBs,l.haberUsd]));
const row=(fecha:string,cuenta:string,asiento:string,fact:number,db:number,cr:number,du:number,cu:number)=>[fecha,cuenta,asiento,'FAC'+fact,'SERVICIO DIC.26','J99234567',db,cr,du,cu];
async function libro(rows:any[][]){const w=new ExcelJS.Workbook(),s=w.addWorksheet('Mayor');s.addRow(['Fecha','Cuenta Contable','Asiento','Fuente','Referencia','Nit','Débito VES','Crédito VES','Débito Dólar','Crédito Dólar']);rows.forEach(v=>s.addRow(v));return Buffer.from(await w.xlsx.writeBuffer()).toString('base64');}
async function main(){
 const pg=new PGlite();try{
 await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 const [e]=await q("INSERT INTO empresas(codigo,prefijo) VALUES('BEVAL','BEV') RETURNING id"),id=Number(e.id);
 for(const c of [P,A,G])await q('INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,$2,$2) ON CONFLICT DO NOTHING',[id,c]);
 await q('INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2)',[id,CC]);
 const docs=Array.from({length:17},(_,i)=>7777+i);
 const apertura=docs.map((f,i)=>row('2026-11-10',P,'CG'+(7001+i),f,800,0,80,0));
 const cargo=row('2026-12-02',P,'CG8000',8888,200,0,20,0);
 const mayor=await libro([...apertura,cargo]);
 const cargar=(input:any)=>tx(t=>AM.procesarAmortizacion(t,id,a,{periodo:per,fecha:'2026-12-31',asiento:'CG00003981',semanal:true,alcanceMayor:'mes',historialConfirmado:true,...input}));
 await cargar({periodo:'2026-11',fecha:'2026-11-30',mayor,alcanceMayor:'ejercicio'});
 let r=await cargar({fecha:'2026-12-21',asiento:'CG9555',mayor,alcanceMayor:'ejercicio'});
 r=await tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,per,[...docs.map(f=>({clave:f+'|J99234567',tipo:'GASTO',cuenta:G,cc:CC,contrapartida:A,inicio:per,meses:1,confirmarPlazo:true})),{clave:'8888|J99234567',tipo:'GASTO',cuenta:G,cc:CC,contrapartida:A,inicio:'2027-01',meses:1,confirmarPlazo:true}]));
 assert.equal(r.pendientes,0);assert.equal(r.totals.propuestoBs,10200);assert.equal(r.totals.propuestoUsd,1020);
 const prev=await tx(t=>AM.generarSemanaAmortizacion(t,id,a,per));
 await tx(t=>AM.confirmarSemanaAmortizacion(t,id,a,prev.id,'CONFIRMADO'));
 const hist=(await q('SELECT estado,datos FROM amortizaciones_envios WHERE id=$1',[prev.id]))[0];
 const s3=await tx(t=>AM.recalcularAmortizacion(t,id,a,per));assert.equal(s3.totals.propuestoBs,0);
 const directo=(f:any)=>tx(t=>AM.generarSemanaAmortizacionDirecta(t,id,a,per,'todos',f));
 const nuevos=docs.map(f=>row('2026-12-21',A,'CG9555',f,0,600,0,60));
 const corrected=await libro([row('2026-12-02',P,'CG8000',8888,120,0,12,0),...nuevos]);
 r=await cargar({mayor:corrected,mayorDefinitivo:true});
 assert.equal(r.pendientes,0);assert.equal(r.cuotasCierre.length,17);
 assert.equal(r.totals.propuestoBs,3400);assert.equal(r.totals.propuestoUsd,340);
 assert.equal(r.cuadre.diferenciaBs,0);assert.equal(r.cuadre.diferenciaUsd,0);
 assert.equal(r.cuadre.total.confirmadosBs,0);
 const generated=await directo({fecha:'2026-12-31',asiento:'CG00003981',firma:firma(r)});
 if(generated.actualizado)throw Error('La previa ya revisada no debería volver a solicitar cálculo');
 assert.match(generated.archivo.nombre,/_S4_CG00003981.xlsx$/);
 const envio=(await q('SELECT datos FROM amortizaciones_envios WHERE id=$1',[generated.archivo.id]))[0];
 assert.equal(envio.datos.totals.bs,3400);assert.equal(envio.datos.totals.usd,340);
 assert.deepEqual((await q('SELECT estado,datos FROM amortizaciones_envios WHERE id=$1',[prev.id]))[0],hist);
 await assert.rejects(directo({fecha:'2026-12-31',asiento:'CG00003982',firma:firma(r)}),/cargador pendiente/);
 await tx(t=>AM.confirmarSemanaAmortizacion(t,id,a,generated.archivo.id,'CONFIRMADO'));
 r=await tx(t=>AM.recalcularAmortizacion(t,id,a,per));
 assert.equal(r.totals.propuestoBs,0);assert.equal(r.totals.propuestoUsd,0);
 console.log('OK: BEVAL simulado, 17 partidas, S3 al 75%, mayor definitivo corregido, diferencia exacta del 25% en ambas monedas, cargador S4, historial intacto, sin doble emisión ni saldo al confirmar.');
 }finally{await pg.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
