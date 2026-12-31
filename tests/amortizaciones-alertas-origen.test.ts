import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import type {Q} from '../lib/db';
import * as AM from '../lib/amortizaciones';
const PREP='1.2.1.01.1.006',AC='1.2.1.01.2.006',G='7.1.3.41.1.005',CC='01.01.082.01',per='2026-12';
const a={conta:true,areas:[],email:'pruebas@example.test'};
const v=(doc:string,fecha:string,asiento:string,cuenta:string,ref:string,debBs:number,creBs:number,debUsd:number,creUsd:number)=>({fecha,periodo:fecha.slice(0,7),asiento,cuenta,ref,fuente:'FAC'+doc,nit:'J999999999',debBs,creBs,debUsd,creUsd});
const cat=(doc:string,inicio:string,meses:number,referencia='LICENCIA SOFTWARE')=>({clave:doc+'|J999999999',nit:'J999999999',proveedor:'PROVEEDOR',referencia,tipo:'GASTO',cuenta:G,cc:CC,contrapartida:AC,inicio,meses});
const maestro={empresa:'BEVAL',cuentas:new Map([PREP,AC,G].map(c=>[c,c])),centros:new Set([CC]),perfiles:new Map(),terceros:new Map()};
const ref='PROVEEDOR PRUEBA SUSCRIPCION ANUAL';
// Caso análogo a PRODUSOFT: el cargo entró en otra cuenta 121; el traspaso
// posterior queda excluido de la base de cuotas. Se informa, no se fuerza un asiento.
const base=[
 v('3394109','2026-08-27','CP82540',AC,ref,879277.62,0,1120,0),
 v('3394109','2026-09-03','CG3448',PREP,'TRASPASO DE 1.2.1.01.2.006',879277.62,0,1120,0),
 v('3394109','2026-09-03','CG3448',AC,'TRASPASO A 1.2.1.01.1.006',0,879277.62,0,1120),
 v('1111','2026-11-14','CP1001',PREP,'LICENCIA SOFTWARE',800,0,80,0),
 v('2222','2026-11-01','',PREP,'APERTURA MENSUAL',100,0,10,0),
];
const ds=[cat('3394109','2026-10',10,ref),cat('1111',per,1),cat('2222','2027-01',1,'APERTURA MENSUAL')];
const real=v('1111','2026-12-21','CG1002',AC,'LICENCIA SOFTWARE',0,600,0,60);
const confirmado={...v('1111','2026-12-31','CG1003',AC,'LICENCIA SOFTWARE',0,200,0,20),clave:'1111|J999999999',envioId:3};
const calc=(movs:typeof base,registros:any[]=[])=>AM.calcularAmortizacion({movs,periodo:per,desde:'2026-07',asiento:'CG1004',fecha:'2026-12-31',posteriores:0,semanal:{semana:4,origen:'Mayor prueba',alcance:'ejercicio',historialVerificado:true,baseMayorVerificada:true},registros},ds,maestro);
async function main(){
 const pendiente=calc([...base,real]);
 const falta=pendiente.partidas.find(p=>p.clave===ds[1].clave)!;
 assert.equal(falta.propuestoBs,200);assert.equal(falta.propuestoUsd,20);assert.equal(pendiente.confirmacionesNoVisibles.length,0);
 const conf=calc([...base,real],[confirmado]);
 assert.equal(conf.cuotasCierre.length,0);assert.equal(conf.totals.propuestoBs,0);
 assert.deepEqual(conf.confirmacionesNoVisibles,[{asiento:'CG1003',fecha:'2026-12-31',cuenta:AC,componentes:1,bs:200,usd:20}]);
 assert.equal(conf.cuadre.total.confirmadosBs,-200);assert.equal(conf.cuadre.total.confirmadosUsd,-20);
 const conciliado=calc([...base,real,confirmado],[confirmado]);assert.equal(conciliado.confirmacionesNoVisibles.length,0);assert.equal(conciliado.cuadre.total.contableBs,conf.cuadre.total.contableBs);
 // El saldo del gasto sin cuota no se transforma en propuesta ni bloqueo.
 const p=conf.partidas.find(p=>p.clave===ds[0].clave)!;
 assert.equal(p.fechaPrimerMovimiento,'2026-08-27');assert.equal(p.fechaOrigenCargo,'2026-09-03');assert.equal(p.mesOrigen,'2026-09');
 assert.equal(p.traspaso?.estado,'INTERNO');assert.equal(p.estado,'SIN CUOTA',p.motivo);assert.ok(AM.gastoSinCuotaConSaldo(p,per));assert.equal(p.pendiente,false);assert.equal(p.propuestoBs,0);
 assert.equal(conf.partidas.find(p=>p.clave===ds[2].clave)!.fechaOrigenCargo,'2026-11');
 // Exportar resultados guardados (sin modificar histórico ni requerir una recarga).
 const pg=new PGlite();try{
   await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
   const q:Q=async(t,p=[])=> (await pg.query(t,p as any[])).rows as any[];
   const [e]=await q("INSERT INTO empresas(codigo,prefijo) VALUES('BEVAL','BEV') RETURNING id"),id=Number(e.id);
   for(const c of [PREP,AC,G])await q('INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,$2,$2)',[id,c]);
   await q('INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2)',[id,CC]);
   const revisar=async(result:typeof conf)=>{
     const datos={version:6000,entrada:{movs:[...base,real],periodo:per},result};
     await q("INSERT INTO amortizaciones_procesos(empresa_id,periodo,datos,actualizado_por) VALUES($1,$2,$3::jsonb,$4) ON CONFLICT(empresa_id,periodo) DO UPDATE SET datos=EXCLUDED.datos",[id,per,JSON.stringify(datos),a.email]);
     const out=await AM.exportarCargadorAmortizacion(q,id,a,per,true);
     const wb=new ExcelJS.Workbook();await wb.xlsx.load(Buffer.from(out.base64,'base64') as any);return wb;
   };
   const wb=await revisar(conf);const r=wb.getWorksheet('Resumen')!;
   const fila=(text:string)=>r.getRows(1,r.rowCount)!.find(v=>String(v.getCell(1).value).includes(text))!;
   assert.match(String(fila('ESTADO DE CONCILIACIÓN').getCell(2).value),/CONFIRMADO EN LA APP/);
   const f=fila('Confirmado en app / aún no visible en mayor');assert.equal(f.getCell(2).value,200);assert.equal((f.getCell(2).fill as any).fgColor.argb,'FFFFEBCB');assert.equal(fila('CG1003').getCell(3).value,20);
   assert.equal(wb.getWorksheet('Por registrar')!.getCell('A5').value,'Sin cuotas ni ajustes pendientes al corte.');
   const r2=wb.getWorksheet('Por revisar')!;const f2=r2.getRows(4,r2.rowCount-3)!.find(x=>x.getCell(1).value===ds[0].clave)!;assert.equal(f2.getCell(3).value,'SIN CUOTA · REVISIÓN CRÍTICA');assert.equal(f2.getCell(7).value,'2026-08-27');
   for(const nombre of ['Auxiliar Bs','Auxiliar USD']){
     const sh=wb.getWorksheet(nombre)!;const row=sh.getRows(5,sh.rowCount-4)!.find(x=>x.getCell(1).value===ds[0].clave)!;
     assert.deepEqual([3,4,5,6].map(i=>row.getCell(i).value),['2026-08-27','2026-09-03','2026-10',10]);
     for(const i of [3,4,5,6])assert.equal(sh.getColumn(i).hidden,false);
   }
   const cb=wb.getWorksheet('Cuadre contable')!.getRow(4).getCell(4);assert.equal((cb.fill as any).fgColor.argb,'FFFFEBCB');
   const w2=await revisar(pendiente);assert.equal(w2.getWorksheet('Resumen')!.getCell('B9').value,200);assert.equal((w2.getWorksheet('Resumen')!.getCell('B9').fill as any).fgColor.argb,'FFFDE8E7');
   const w3=await revisar(conciliado);assert.ok(w3.getWorksheet('Resumen')!.getRows(1,w3.getWorksheet('Resumen')!.rowCount)!.some(row=>String(row.getCell(2).value).includes('CONCILIADO CON LA BASE IMPORTADA')));
   // Legacy snapshots still export; the exact day of the debit is not invented.
   const antiguo=JSON.parse(JSON.stringify(conf));delete antiguo.confirmacionesNoVisibles;delete antiguo.versionAlertas;for(const p of antiguo.partidas){delete p.fechaPrimerMovimiento;delete p.fechaOrigenCargo;}
   const w4=await revisar(antiguo);const sh=w4.getWorksheet('Auxiliar Bs')!;const row=sh.getRows(5,sh.rowCount-4)!.find(x=>x.getCell(1).value===ds[0].clave)!;
   assert.equal(row.getCell(4).value,'2026-09 (solo mes)');
   console.log('OK: avisos independientes, confirmaciones no duplicadas, fecha del primer movimiento y débito, apertura sin fecha exacta, partida tipo PRODUSOFT sin cuota, Excel e histórico compatible.');
 }finally{await pg.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
