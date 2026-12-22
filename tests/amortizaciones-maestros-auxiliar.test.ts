import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import type {Q} from '../lib/db';
import * as AM from '../lib/amortizaciones';

const a={conta:true,areas:[],email:'pruebas@example.test'};
async function main(){
 const [archivo,mayor]=process.argv.slice(2);assert.ok(archivo&&mayor,'Indique auxiliar BEVAL y mayor real');
 const b64=fs.readFileSync(archivo).toString('base64');
 const pg=new PGlite();await pg.exec(fs.readFileSync('db/schema.sql','utf8'));
 const q:Q=async(s,p=[]) => (await pg.query(s,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 try{
 const id=Number((await q("INSERT INTO empresas(codigo,prefijo) VALUES('BEVAL','BEV') RETURNING id"))[0].id);
 const other=Number((await q("INSERT INTO empresas(codigo,prefijo) VALUES('PRISMA','PRI') RETURNING id"))[0].id);
 // Existing official descriptions and personnel are never overwritten.
 await q("INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,'7.1.3.39.1.001','EMBALAJES OFICIAL')",[id]);
 await q("INSERT INTO centros_costo(empresa_id,cc,descripcion,colaboradores,participa) VALUES($1,'01.01.089.01','CENTRO OFICIAL',35,true)",[id]);
 const base=await tx(t=>AM.procesarAmortizacion(t,id,a,{periodo:'2026-12',fecha:'2026-12-21',asiento:'CGPRUEBA',mayor:fs.readFileSync(mayor).toString('base64'),semanal:true,alcanceMayor:'ejercicio'}));
 assert.equal(base.partidas.length,91);assert.ok(base.partidas.some(p=>p.motivo.includes('Cuenta no registrada en el plan')));
 const snapshot=JSON.stringify(await q('SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1',[id]));
 const preview=async()=>{const p=await AM.previaCatalogoAmortizacion(q,id,a,b64);assert.equal(p.tipoImportacion,'maestrosAuxiliar');assert.ok(p.maestrosAuxiliar);return p.maestrosAuxiliar;};
 const x=await preview();console.log('Vista previa real:',JSON.stringify(x));
 assert.equal(x.filas,91);assert.equal(x.vinculadas,67);assert.equal(x.sinCoincidencia,24);assert.equal(x.diferencias,0);
 assert.equal(x.centroSinDefinir,20);assert.deepEqual(x.centros,['01.01.080.01','01.01.082.01']);
 assert.deepEqual(x.perfilesPendientes,['DISTRIBUCION_INTELIX']);assert.equal(x.cuentas.length,16);
 assert.equal((await q('SELECT COUNT(*)::int n FROM plan_cuentas WHERE empresa_id=$1',[id]))[0].n,1);
 await assert.rejects(AM.previaCatalogoAmortizacion(q,other,a,b64),/BEVAL, no a PRISMA/);
 await assert.rejects(tx(t=>AM.importarCatalogoAmortizacion(t,id,{...a,conta:false},b64,{huella:x.huella})),/Solo Contabilidad/);
 await assert.rejects(tx(t=>AM.importarCatalogoAmortizacion(t,id,a,b64,{huella:'obsoleta'})),/vista previa no está vigente/);
 const resp=await tx(t=>AM.importarCatalogoAmortizacion(t,id,a,b64,{huella:x.huella,incorporarCentros:false}));
 assert.equal(resp.cuentas,16);assert.equal((await q('SELECT count(*)::int n FROM centros_costo WHERE empresa_id=$1',[id]))[0].n,1);
 const y=await preview();assert.equal(y.cuentas.length,0);assert.deepEqual(y.centros,x.centros);
 await tx(t=>AM.importarCatalogoAmortizacion(t,id,a,b64,{huella:y.huella,incorporarCentros:true}));
 const z=await preview();assert.equal(z.cuentas.length,0);assert.equal(z.centros.length,0);
 await tx(t=>AM.importarCatalogoAmortizacion(t,id,a,b64,{huella:z.huella,incorporarCentros:true})); // repeat is idempotent
 assert.equal((await q('SELECT count(*)::int n FROM plan_cuentas WHERE empresa_id=$1',[id]))[0].n,17);
 const centros=await q('SELECT cc,descripcion,colaboradores,participa FROM centros_costo WHERE empresa_id=$1 ORDER BY cc',[id]);
 assert.equal(centros.length,3);assert.equal(centros[2].descripcion,'CENTRO OFICIAL');assert.equal(Number(centros[2].colaboradores),35);assert.equal(centros[2].participa,true);
 assert.ok(centros.slice(0,2).every(c=>!c.participa&&Number(c.colaboradores)===0));
 assert.equal((await q("SELECT descripcion FROM plan_cuentas WHERE empresa_id=$1 AND cuenta='7.1.3.39.1.001'",[id]))[0].descripcion,'EMBALAJES OFICIAL');
 for(const t of ['amortizaciones_documentos','amortizaciones_reglas','amortizaciones_envios','distribuciones'])assert.equal((await q('SELECT count(*)::int n FROM '+t))[0].n,0,t);
 assert.equal((await q('SELECT count(*)::int n FROM plan_cuentas WHERE empresa_id=$1',[other]))[0].n,0);
 // A modified report must not introduce arbitrary accounting codes or profile choices.
 const wb=new ExcelJS.Workbook();await wb.xlsx.load(fs.readFileSync(archivo) as any);
 const sh=wb.getWorksheet('Auxiliar')!;sh.getCell('G2').value='9.9.9.99.9.999';sh.getCell('H2').value='99.99.999.99';
 const changed=Buffer.from(await wb.xlsx.writeBuffer()).toString('base64');
 const tamper=await AM.previaCatalogoAmortizacion(q,id,a,changed);assert.equal(tamper.maestrosAuxiliar?.diferencias,1);assert.equal(tamper.maestrosAuxiliar?.cuentas.length,0);assert.equal(tamper.maestrosAuxiliar?.centros.length,0);
 // Synchronization did not touch saved period, balance, or entries.
 assert.equal(JSON.stringify(await q('SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1',[id])),snapshot);
 const r=await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-12'));
 assert.equal(r.totals.saldoContableBs,base.totals.saldoContableBs);assert.equal(r.totals.saldoContableUsd,base.totals.saldoContableUsd);
 assert.equal(r.partidas.length,91);assert.equal(r.cuadre.diferenciaBs,0);assert.equal(r.cuadre.diferenciaUsd,0);
 assert.equal(r.partidas.filter(p=>p.motivo.includes('Cuenta no registrada en el plan')).length,0);
 assert.ok(r.partidas.filter(p=>p.pendiente).every(p=>!p.propuestoBs&&!p.propuestoUsd));
 assert.ok(r.partidas.find(p=>p.clave==='34450|J000033870')?.pendiente);assert.ok(r.partidas.find(p=>p.clave==='1246|J500124732')?.propuestoBs);
 console.log('Después de sincronizar: ', JSON.stringify({partidas:r.partidas.length,pendientes:r.pendientes,bs:r.totals.saldoContableBs,usd:r.totals.saldoContableUsd,cuotaBs:r.totals.propuestoBs,cuotaUsd:r.totals.propuestoUsd}));
 console.log('OK: importación del auxiliar real, seguridad por casa, sin nuevas clasificaciones, incorp. idempotente, no alteración de centros, recálculo.');
 }finally{await pg.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
