import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import type {Q} from '../lib/db';
import * as AM from '../lib/amortizaciones';
const a={conta:true,areas:[],email:'pruebas@example.test'};
const P='1.2.1.01.1.006',A='1.2.1.01.2.006',G='7.1.3.18.1.006',CC='01.01.080.01',per='2026-12';
const row=(fecha:string,cuenta:string,asiento:string,fact:string,db:number,cr:number,du:number,cu:number)=>[fecha,cuenta,asiento,fact,'SERVICIO DIC.26','J99234567',db,cr,du,cu];
async function libro(rows:any[][]){const w=new ExcelJS.Workbook(),s=w.addWorksheet('Mayor');s.addRow(['Fecha','Cuenta Contable','Asiento','Fuente','Referencia','Nit','Débito VES','Crédito VES','Débito Dólar','Crédito Dólar']);rows.forEach(v=>s.addRow(v));return Buffer.from(await w.xlsx.writeBuffer()).toString('base64');}
async function main(){
 const pg=new PGlite();try{
 await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 const [e]=await q("INSERT INTO empresas(codigo,prefijo) VALUES('FEBECA','FEB') RETURNING id"),id=Number(e.id);
 for(const c of [P,A,G])await q('INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,$2,$2) ON CONFLICT DO NOTHING',[id,c]);
 await q('INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2)',[id,CC]);
 const apertura=row('2026-11-10',P,'CG1001','FAC7777',800,0,80,0);
 const antiguo=row('2026-12-02',P,'CG1002','FAC8888',200,0,20,0);
 const nuevo=row('2026-12-29',P,'CG1003','FAC9999',100,0,10,0);
 const corregido=row('2026-12-02',P,'CG1002','FAC8888',120,0,12,0);
 const prev=await libro([apertura,antiguo]);
 const cargar=(input:any)=>tx(t=>AM.procesarAmortizacion(t,id,a,{periodo:per,fecha:'2026-12-31',asiento:'CG9556',semanal:true,alcanceMayor:'mes',...input}));
 await cargar({periodo:'2026-11',fecha:'2026-11-30',mayor:prev,alcanceMayor:'ejercicio',historialConfirmado:true});
 const nov=(await q("SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo='2026-11'",[id]))[0];
 let r=await cargar({fecha:'2026-12-21',asiento:'CG9555',mayor:prev,alcanceMayor:'ejercicio',historialConfirmado:true});
 r=await tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,per,[{clave:'7777|J99234567',tipo:'GASTO',cuenta:G,cc:CC,contrapartida:A,inicio:per,meses:1,confirmarPlazo:true},{clave:'8888|J99234567',tipo:'GASTO',cuenta:G,cc:CC,contrapartida:A,inicio:'2027-01',meses:1,confirmarPlazo:true}]));
 assert.equal(r.totals.propuestoBs,600);
 const envio=await tx(t=>AM.generarSemanaAmortizacion(t,id,a,per));
 await tx(t=>AM.confirmarSemanaAmortizacion(t,id,a,envio.id,'CONFIRMADO'));
 const hist=(await q('SELECT estado,datos FROM amortizaciones_envios WHERE id=$1',[envio.id]))[0];
 // Contabilidad modifica el importe confirmado y un cargo, incorpora otro.
 const real=row('2026-12-21',A,'CG9555','FAC7777',0,200,0,20);
 const m1=await libro([corregido,nuevo]),m2=await libro([real,nuevo]);
 await assert.rejects(cargar({mayor:m1,mayorAmort:m2}),/Faltan movimientos/);
 await assert.rejects(cargar({mayor:m1,mayorDefinitivo:true}),/ambas cuentas/);
 await assert.rejects(cargar({mayor:m1,mayorAmort:m2,mayorDefinitivo:true,fecha:'2026-12-28'}),/último día/);
 r=await cargar({mayor:m1,mayorAmort:m2,mayorDefinitivo:true});
 assert.equal(r.cuadre.total.contableBs,820);assert.equal(r.cuadre.total.contableUsd,82);
 assert.equal(r.cuadre.total.confirmadosBs,0);assert.equal(r.cuadre.diferenciaBs,0);
 assert.equal(r.semanal!.mayoresDefinitivos![per].duplicadas,1);
 assert.equal(r.semanal!.mayoresDefinitivos![per].filas,3);
 assert.equal(r.partidas.find(p=>p.clave==='9999|J99234567')!.cargosBs,100);
 assert.equal(r.partidas.find(p=>p.clave==='8888|J99234567')!.cargosBs,120);
 assert.equal(r.partidas.find(p=>p.clave==='7777|J99234567')!.amortizadoBs,200);
 assert.equal(r.partidas.find(p=>p.clave==='7777|J99234567')!.propuestoBs,600);
 assert.equal(r.cuotasCierre.length,1);
 const cuota=r.cuotasCierre[0];
 assert.equal(cuota.estado,'REGISTRADA POR MONTO MENOR');
 assert.equal(cuota.esperadoBs,800);assert.equal(cuota.registradoBs,200);assert.equal(cuota.faltaBs,600);
 assert.equal(cuota.esperadoUsd,80);assert.equal(cuota.registradoUsd,20);assert.equal(cuota.faltaUsd,60);
 assert.deepEqual(r.diferenciasAsientos.map(d=>[d.asiento,d.esperadoBs,d.registradoBs,d.diferenciaBs]),[['CG9555',600,200,400]]);
 const exportPend=await tx(t=>AM.exportarCargadorAmortizacion(t,id,a,per,true));const wp=new ExcelJS.Workbook();await wp.xlsx.load(Buffer.from(exportPend.base64,'base64') as any);
 assert.equal(wp.getWorksheet('Cuotas pendientes cierre')?.getCell('G2').value,600);
 assert.equal(wp.getWorksheet('Diferencias asientos SFL')?.getCell('F2').value,400);
 // La nueva presentación no modifica el esquema importable ni los resultados.
 assert.deepEqual(wp.worksheets.filter(s=>s.state==='visible').map(s=>s.name),['Resumen','Por registrar','Por revisar','Auxiliar Bs','Auxiliar USD','Cuadre contable']);
 assert.equal(wp.getWorksheet('Auxiliar')!.state,'hidden');
 assert.equal(wp.getWorksheet('Auxiliar')!.getCell('A1').value,'CLAVE');
 assert.equal(wp.getWorksheet('Resumen')!.getCell('A1').value,'Amortización de cargos diferidos');
 assert.match(String(wp.getWorksheet('Resumen')!.getCell('A2').value),/^FEBECA\s*\|\s*2026-12\s*\|/);
 assert.equal(wp.getWorksheet('Resumen')!.getCell('B7').value,820);
 assert.equal(wp.getWorksheet('Resumen')!.getCell('B9').value,600);
 assert.equal(wp.getWorksheet('Resumen')!.getCell('C9').value,60);
 const pr=wp.getWorksheet('Por registrar')!;
 assert.deepEqual(['D5','E5','F5','G5','H5','I5'].map(c=>pr.getCell(c).value),[800,200,600,80,20,60]);
 assert.equal(pr.getCell('C5').value,'REGISTRADA POR MONTO MENOR');
 assert.equal(pr.getCell('F5').fill.type,'pattern');
 assert.equal(pr.getCell('F8').value,600);
 assert.equal(pr.getCell('I8').value,60);
 assert.equal(wp.getWorksheet('Auxiliar Bs')!.getColumn(8).hidden,true);
 assert.equal(wp.getWorksheet('Auxiliar Bs')!.getColumn(10).hidden,false);
 assert.equal(wp.getWorksheet('Auxiliar Bs')!.getCell('J3').value,820);
 const preview=await AM.previaCatalogoAmortizacion(q,id,a,exportPend.base64);assert.equal(preview.tipoImportacion,'maestrosAuxiliar');assert.equal(preview.maestrosAuxiliar?.filas,r.partidas.length);
 if(process.env.MUESTRA_AUXILIAR)await wp.xlsx.writeFile(process.env.MUESTRA_AUXILIAR);


 assert.deepEqual((await q('SELECT estado,datos FROM amortizaciones_envios WHERE id=$1',[envio.id]))[0],hist);
 assert.deepEqual((await q("SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo='2026-11'",[id]))[0],nov);
 // Clasificar el nuevo cargo en enero, generar la diferencia de diciembre.
 r=await tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,per,[{clave:'9999|J99234567',tipo:'GASTO',cuenta:G,cc:CC,contrapartida:A,inicio:'2027-01',meses:1,confirmarPlazo:true}]));
 assert.equal(r.pendientes,0);
 const siguiente=await tx(t=>AM.generarSemanaAmortizacion(t,id,a,per));
 await tx(t=>AM.confirmarSemanaAmortizacion(t,id,a,siguiente.id,'CONFIRMADO'));
 r=await tx(t=>AM.recalcularAmortizacion(t,id,a,per));
 assert.equal(r.cuadre.total.contableBs,220);assert.equal(r.cuadre.total.confirmadosBs,-600);
 assert.equal(r.totals.propuestoBs,0);assert.equal(r.cuotasCierre.length,0);assert.equal(r.diferenciasAsientos.length,1);
 // Recarga definitiva con el asiento nuevo ya en SFL: no se duplica.
 const m3=await libro([real,nuevo,row('2026-12-31',A,'CG9556','FAC7777',0,600,0,60)]);
 r=await cargar({mayor:m1,mayorAmort:m3,mayorDefinitivo:true,asiento:'CG9557'});
 assert.equal(r.cuadre.total.contableBs,220);assert.equal(r.cuadre.total.confirmadosBs,0);
 assert.equal(r.semanal!.mayoresDefinitivos![per].envios.length,2);assert.equal(r.cuotasCierre.length,0);assert.equal(r.diferenciasAsientos.length,1);
 const exportado=await tx(t=>AM.exportarCargadorAmortizacion(t,id,a,per,true));const xw=new ExcelJS.Workbook();await xw.xlsx.load(Buffer.from(exportado.base64,'base64') as any);assert.ok(xw.getWorksheet('Mayor definitivo'));assert.equal(xw.getWorksheet('Por registrar')!.getCell('A5').value,'Sin cuotas ni ajustes pendientes al corte.');assert.equal(xw.getWorksheet('Por registrar')!.getCell('F8').value,0);
 r=await cargar({periodo:'2027-01',fecha:'2027-01-04',asiento:'CG9558',mayor:await libro([row('2027-01-04',P,'CG1004','FAC9990',40,0,4,0)])});
 assert.equal(r.cuadre.total.contableBs,260);assert.equal(r.cuadre.total.confirmadosBs,0);
 assert.equal(r.semanal!.mayoresDefinitivos![per].envios.length,2);
 assert.equal(r.cuotasCierre.length,0);assert.equal(r.diferenciasAsientos.length,0);
 console.log('OK: alerta por cuota parcial, evidencia de asiento, Excel, cierre completado, mayor mensual definitivo, importes corregidos y cargos nuevos, solapamiento, confirmación posterior, reimportación idempotente, auxiliar y arrastre enero; histórico intacto.');
 }finally{await pg.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
