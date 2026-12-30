import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import type {Q} from '../lib/db';
import * as AM from '../lib/amortizaciones';
const a={conta:true,areas:[],email:'pruebas@example.test'};
const PREP='1.2.1.01.1.006',AC='1.2.1.01.2.006',G='7.1.3.18.1.006',CC='01.01.080.01',per='2026-12';
const headers=['Fecha','Cuenta Contable','Asiento','Fuente','Referencia','Nit','Débito VES','Crédito VES','Débito Dólar','Crédito Dólar'];
async function mayor(rows:any[][]){const w=new ExcelJS.Workbook();const s=w.addWorksheet('Mayor');s.addRow(headers);rows.forEach(r=>s.addRow(r));return Buffer.from(await w.xlsx.writeBuffer()).toString('base64');}
async function main(){
 const pg=new PGlite();try{
 await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 const [e]=await q("INSERT INTO empresas(codigo,prefijo) VALUES('FEBECA','FEB') RETURNING id"),id=Number(e.id);
 for(const c of [PREP,AC,G])await q('INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,$2,$2) ON CONFLICT DO NOTHING',[id,c]);
 await q('INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2)',[id,CC]);
 const nov=['2026-11-10',PREP,'CP7777','FAC7777','SERVICIO NOVIEMBRE','J99234567',800,0,80,0];
 const dic=['2026-12-02',PREP,'CP8888','FAC8888','ETIQUETAS TERMICAS ENE.27','J99234568',8032447.34,0,8547.43,0];
 const credito=['2026-12-03',AC,'CG9991','FAC8888','ETIQUETAS TERMICAS ENE.27','J99234568',0,500,0,5];
 const proc=async(per:string,fecha:string,asiento:string,rows:any[][],alcanceMayor='ejercicio')=>tx(async t=>AM.procesarAmortizacion(t,id,a,{periodo:per,fecha,asiento,mayor:await mayor(rows),semanal:true,alcanceMayor,historialConfirmado:true}));
 await proc('2026-11','2026-11-30','CG9554',[nov]);
 const novAntes=(await q("SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo='2026-11'",[id]))[0];
 const r=await proc(per,'2026-12-28','CG9555',[nov,dic,credito]);
 const clave=r.partidas.find(p=>p.clave==='7777|J99234567')!.clave;
 await tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,per,[{clave,tipo:'GASTO',cuenta:G,cc:CC,contrapartida:AC,inicio:per,meses:1,confirmarPlazo:true}]));
 // Confirm unrelated November-origin document; it remains immutable.
 // The new December document is still unclassified, so first classify it as
 // deferred to January to allow registering the unrelated older document.
 await tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,per,[{clave:'8888|J99234568',tipo:'GASTO',cuenta:G,cc:CC,contrapartida:AC,inicio:'2027-01',meses:1,confirmarPlazo:true}]));
 const env=await tx(t=>AM.generarSemanaAmortizacion(t,id,a,per));
 await assert.rejects(tx(t=>AM.leerCorreccionMayorAmortizacion(t,id,a,per)),/cargador pendiente/);
 await tx(t=>AM.confirmarSemanaAmortizacion(t,id,a,env.id,'CONFIRMADO'));
 const historial=(await q('SELECT estado,datos FROM amortizaciones_envios WHERE id=$1',[env.id]))[0];
 const leer=()=>tx(t=>AM.leerCorreccionMayorAmortizacion(t,id,a,per));
 const l=await leer(),v=l.movimientos.find(v=>v.asiento==='CP8888')!,c=l.movimientos.find(v=>v.asiento==='CG9991')!,n=l.movimientos.find(v=>v.asiento==='CP7777')!;
 assert.equal(v.ladoEdicion,'deb');assert.equal(c.ladoEdicion,'cre');assert.equal(n.ladoEdicion,null);
 const f={huella:l.huella,edicion:{i:v.i,bs:'6000000.1234',usd:'6400.99'},confirmar:true};
 const guardar=(f:any)=>tx(t=>AM.corregirMayorAmortizacion(t,id,a,per,f));
 await assert.rejects(guardar({...f,confirmar:false}),/Confirme/);
 await assert.rejects(guardar({...f,edicion:{...f.edicion,bs:'-1'}}),/positivo/);
 await assert.rejects(guardar({...f,edicion:{...f.edicion,bs:'0',usd:'0'}}),/cero/);
 await assert.rejects(guardar({...f,edicion:{...f.edicion,bs:'1.23456'}}),/cuatro decimales/);
 await assert.rejects(guardar({...f,edicion:{...f.edicion,bs:'8032447.34',usd:'8547.43'}}),/no cambió/);
 await assert.rejects(guardar({...f,edicion:{...f.edicion,i:n.i}}),/confirmada/);
 await assert.rejects(guardar({...f,indices:[c.i]}),/una sola/);
 const res=await guardar(f);
 assert.equal(res.correccion.editadas,1);assert.equal(res.correccion.excluidas,0);
 assert.equal(res.cuadre.diferenciaBs,0);assert.equal(res.cuadre.diferenciaUsd,0);
 const updated=await leer();
 assert.equal(updated.movimientos.length,l.movimientos.length);
 const v2=updated.movimientos.find(x=>x.i===v.i)!;
 assert.deepEqual(v2,{...v,debBs:6000000.1234,debUsd:6400.99});
 assert.deepEqual(updated.movimientos.filter(x=>x.i!==v.i),l.movimientos.filter(x=>x.i!==v.i));
 await assert.rejects(guardar(f),/base cambió/);
 const res2=await guardar({huella:updated.huella,edicion:{i:c.i,bs:'300',usd:'3.5'},confirmar:true});
 assert.equal(res2.correccion.editadas,1);
 assert.equal(res2.cuadre.diferenciaBs,0);assert.equal(res2.cuadre.diferenciaUsd,0);
 assert.equal(res2.partidas.find(p=>p.clave==='8888|J99234568')?.saldoContableUsd,6397.49);
 const audit=await q("SELECT detalle FROM bitacora WHERE empresa_id=$1 AND accion='EDICION MONTO MAYOR AMORTIZACION' ORDER BY id",[id]);
 assert.equal(audit.length,2);assert.equal(JSON.parse(audit[0].detalle).antes.debBs,8032447.34);assert.equal(JSON.parse(audit[0].detalle).despues.debBs,6000000.1234);assert.equal(JSON.parse(audit[1].detalle).despues.creUsd,3.5);
 assert.deepEqual((await q('SELECT estado,datos FROM amortizaciones_envios WHERE id=$1',[env.id]))[0],historial);
 assert.deepEqual((await q("SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo='2026-11'",[id]))[0],novAntes);
 assert.equal((await tx(t=>AM.recalcularAmortizacion(t,id,a,per))).totals.saldoContableUsd,res2.totals.saldoContableUsd);
 const dicNuevo=[...dic];dicNuevo[6]=6000000.1234;dicNuevo[8]=6400.99;const credNuevo=[...credito];credNuevo[7]=300;credNuevo[9]=3.5;
 const recarga=await proc(per,'2026-12-31','CG9556',[dicNuevo,credNuevo],'mes');
 assert.equal(recarga.totals.saldoContableUsd,res2.totals.saldoContableUsd);
 assert.equal(recarga.cuadre.diferenciaUsd,0);
 console.log('OK: importes corregidos de débito y crédito, cuatro decimales, recarga mensual, historial confirmado intacto, noviembre intacto, bitácora y cuadre.');
 }finally{await pg.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
