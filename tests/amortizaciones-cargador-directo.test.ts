import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import type {Q} from '../lib/db';
import * as AM from '../lib/amortizaciones';
const a={conta:true,areas:[],email:'pruebas@example.test'};
const PREP='1.2.1.01.1.006',AC='1.2.1.01.2.006',G='7.1.3.18.1.006',CC='01.01.080.01',per='2026-12';
const firma=(r:any)=>JSON.stringify(r.lineas.map((l:any)=>[l.clave,l.cuenta,l.cc,l.nit,l.fuente,l.referencia,l.debeBs,l.debeUsd,l.haberBs,l.haberUsd]));
async function main(){
 const pg=new PGlite();try{
 await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 const [e]=await q("INSERT INTO empresas(codigo,prefijo) VALUES('FEBECA','FEB') RETURNING id"),id=Number(e.id);
 for(const c of [PREP,AC,G])await q('INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,$2,$2) ON CONFLICT DO NOTHING',[id,c]);
 await q('INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2)',[id,CC]);
 const w=new ExcelJS.Workbook(),s=w.addWorksheet('Mayor');s.addRow(['Fecha','Cuenta Contable','Asiento','Fuente','Referencia','Nit','Débito VES','Crédito VES','Débito Dólar','Crédito Dólar']);
 s.addRow(['2026-11-10',PREP,'CG7001','FAC7777','SERVICIO DIC.26','J99234567',800,0,80,0]);
 s.addRow(['2026-12-02',PREP,'CG7002','FAC8888','ETIQUETAS TERMICAS ENE.27','J99234568',8032447.34,0,8547.43,0]);
 const mayor=Buffer.from(await w.xlsx.writeBuffer()).toString('base64');
 const procesar=(periodo:string,fecha:string,asiento:string)=>tx(t=>AM.procesarAmortizacion(t,id,a,{periodo,fecha,asiento,mayor,semanal:true,alcanceMayor:'ejercicio',historialConfirmado:true}));
 await procesar('2026-11','2026-11-30','CG9554');
 const nov=(await q("SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo='2026-11'",[id]))[0];
 let r=await procesar(per,'2026-12-21','CG9555');
 r=await tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,per,[{clave:'7777|J99234567',tipo:'GASTO',cuenta:G,cc:CC,contrapartida:AC,inicio:per,meses:1,confirmarPlazo:true},{clave:'8888|J99234568',tipo:'GASTO',cuenta:G,cc:CC,contrapartida:AC,inicio:'2027-01',meses:1,confirmarPlazo:true}]));
 assert.equal(r.pendientes,0);assert.equal(r.totals.propuestoBs,600);assert.equal(r.totals.propuestoUsd,60);
 // Persist a confirmed S3 loading, then correct unrelated imported line.
 const prev=await tx(t=>AM.generarSemanaAmortizacion(t,id,a,per));
 await tx(t=>AM.confirmarSemanaAmortizacion(t,id,a,prev.id,'CONFIRMADO'));
 const hist=(await q('SELECT estado,datos FROM amortizaciones_envios WHERE id=$1',[prev.id]))[0];
 const l=await tx(t=>AM.leerCorreccionMayorAmortizacion(t,id,a,per));
 const v=l.movimientos.find(v=>v.asiento==='CG7002')!;
 r=await tx(t=>AM.corregirMayorAmortizacion(t,id,a,per,{huella:l.huella,confirmar:true,edicion:{i:v.i,bs:'6000000',usd:'6400'}}));
 assert.equal(r.totals.propuestoBs,0);
 const base=(await q("SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo=$2",[id,per]))[0].datos.entrada.movs;
 const directo=(f:any)=>tx(t=>AM.generarSemanaAmortizacionDirecta(t,id,a,per,'todos',f));
 await assert.rejects(directo({fecha:'2026-12-14',asiento:'CG4095',firma:firma(r)}),/anterior a una amortización/);
 await assert.rejects(directo({fecha:'2026-12-30',asiento:'CG4095',firma:firma(r)}),/lunes/);
 await assert.rejects(directo({fecha:'2027-01-01',asiento:'CG4095',firma:firma(r)}),/período/);
 // Different week: refresh, do not emit.
 const previa=await directo({fecha:'2026-12-28',asiento:'CG4095',firma:firma(r)});
 assert.equal(previa.actualizado,true);if(!previa.actualizado)throw Error('unexpected generation');
 r=previa.resultado;assert.equal(r.totals.propuestoBs,200);assert.equal(r.totals.propuestoUsd,20);
 assert.equal((await q('SELECT id FROM amortizaciones_envios WHERE empresa_id=$1',[id])).length,1);
 await assert.rejects(directo({fecha:'2026-12-31',asiento:'CG7001',firma:firma(r)}),/existe en el mayor/);
 await assert.rejects(directo({fecha:'2026-12-31',asiento:'CG9555',firma:firma(r)}),/historial semanal/);
 // Same S4, only header changes: one click, no re-upload.
 const res=await directo({fecha:'2026-12-31',asiento:' cg00004095 ',firma:firma(r)});
 if(res.actualizado)throw Error('unexpected review');assert.match(res.archivo.nombre,/_S4_CG00004095.xlsx$/);
 const row=(await q('SELECT fecha::text,asiento,semana,estado,datos FROM amortizaciones_envios WHERE id=$1',[res.archivo.id]))[0];
 assert.equal(row.fecha,'2026-12-31');assert.equal(row.asiento,'CG00004095');assert.equal(row.semana,4);assert.equal(row.datos.totals.bs,200);assert.equal(row.datos.totals.usd,20);
 const w2=new ExcelJS.Workbook();await w2.xlsx.load(Buffer.from(res.archivo.base64,'base64') as any);assert.ok(w2.worksheets[0].rowCount>1);
 const guardado=(await q("SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo=$2",[id,per]))[0].datos;
 assert.deepEqual(guardado.entrada.movs,base);assert.equal(guardado.entrada.fecha,'2026-12-31');assert.equal(guardado.entrada.asiento,'CG00004095');
 assert.deepEqual((await q('SELECT estado,datos FROM amortizaciones_envios WHERE id=$1',[prev.id]))[0],hist);assert.deepEqual((await q("SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo='2026-11'",[id]))[0],nov);
 await assert.rejects(directo({fecha:'2026-12-31',asiento:'CG4096',firma:firma(r)}),/cargador pendiente/);
 await tx(t=>AM.confirmarSemanaAmortizacion(t,id,a,res.archivo.id,'ANULADO'));
 const rec=await tx(t=>AM.recalcularAmortizacion(t,id,a,per,{fecha:'2026-12-31',asiento:'CG4096'}));assert.equal(rec.totals.propuestoBs,200);assert.equal(rec.asiento,'CG4096');
 assert.deepEqual((await q("SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo=$2",[id,per]))[0].datos.entrada.movs,base);
 console.log('OK: S3 confirmada, corrección persistente, S4 recalculada sin archivo, cambio de fecha 28 a 31 y correlativo en un clic, Excel, históricos intactos, duplicados y bloqueos.');
 }finally{await pg.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
