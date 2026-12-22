import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import type {Q} from '../lib/db';
import * as AM from '../lib/amortizaciones';
const a={conta:true,areas:[],email:'pruebas@example.test'}, PREP='1.2.1.01.1.006',AC='1.2.1.01.2.006',G1='7.1.3.18.1.006',G2='7.1.3.24.1.001',C1='01.01.080.01',C2='01.01.089.01';
async function main(){
 const pg=new PGlite();await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 let escrituras=0,procesos=0;
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => {if(s.startsWith('INSERT INTO amortizaciones_documentos'))escrituras++;if(s.startsWith('INSERT INTO amortizaciones_procesos'))procesos++;return (await t.query(s,p as any[])).rows as any[];}));
 for(const emp of ['FEBECA','BEVAL','SILLACA','PRISMA']){
  const [e]=await q('INSERT INTO empresas(codigo,prefijo) VALUES($1,$2) RETURNING id',[emp,emp.slice(0,3)]),id=Number(e.id);
  for(const cuenta of [PREP,AC,G1,G2])await q('INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,cuenta,'Prueba']);
  for(const cc of [C1,C2])await q('INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,cc]);
  const w=new ExcelJS.Workbook(),s=w.addWorksheet('Mayor');s.addRow(['Fecha','Cuenta Contable','Asiento','Fuente','Referencia','Nit','Débito VES','Crédito VES','Débito Dólar','Crédito Dólar']);
  for(let i=1;i<=3;i++)s.addRow(['2026-11-01',PREP,'CP'+i,'FAC'+(8000+i),'PROVEEDOR PRUEBA F/'+(8000+i),'J99123456',i*1000,0,i*100,0]);
  // La carga real del mayor se realiza con el libro construido para el test.
  const mayor=Buffer.from(await w.xlsx.writeBuffer()).toString('base64');
  const base=await tx(t=>AM.procesarAmortizacion(t,id,a,{periodo:'2026-12',fecha:'2026-12-21',asiento:'CG9001',mayor,semanal:true,alcanceMayor:'ejercicio',historialConfirmado:true}));
  assert.equal(base.partidas.length,3);assert.equal(base.pendientes,3);
  const filas=base.partidas.map((p,i)=>({clave:p.clave,tipo:'GASTO',cuenta:i===1?G2:G1,cc:i===1?C2:C1,contrapartida:AC,inicio:'2026-12',meses:i+1,confirmarPlazo:true}));
  escrituras=procesos=0;
  await assert.rejects(tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,'2026-12',[filas[0],{...filas[1],cc:'99.99.999.99'}])),new RegExp(filas[1].clave.replace('|','\\|')));
  assert.equal(escrituras,0);assert.equal(procesos,0);
  await assert.rejects(tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,'2026-12',[filas[0],filas[0]])),/duplicado/);
  assert.equal(escrituras,0);
  const res=await tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,'2026-12',filas));
  assert.equal(escrituras,1);assert.equal(procesos,1);assert.equal(res.pendientes,0);
  for(const f of filas){const p=res.partidas.find(p=>p.clave===f.clave)!;assert.equal(p.cc,f.cc);assert.equal(p.cuenta,f.cuenta);assert.equal(p.meses,f.meses);}
  assert.equal(res.totals.saldoContableBs,6000);assert.equal(res.totals.saldoContableUsd,600);
  assert.equal(res.cuadre.diferenciaBs,0);assert.equal(res.cuadre.diferenciaUsd,0);
  const persisted=await q('SELECT clave,cc,cuenta,meses FROM amortizaciones_documentos WHERE empresa_id=$1 ORDER BY clave',[id]);assert.equal(persisted.length,3);
  for(const f of filas)assert.ok(persisted.some(p=>p.clave===f.clave&&p.cc===f.cc&&p.cuenta===f.cuenta&&p.meses===f.meses));
  const recal=await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-12'));assert.deepEqual(recal.totals,res.totals);
  console.log(emp+': 3 documentos, datos distintos, validación atómica, una escritura y un recálculo, persistencia y cuadre OK');
 }
 await pg.close();
}
main().catch(e=>{console.error(e);process.exitCode=1});
