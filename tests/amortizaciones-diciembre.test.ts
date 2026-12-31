import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import type {Q} from '../lib/db';
import * as AM from '../lib/amortizaciones';
const a={conta:true,areas:[],email:'pruebas@example.test'}, per='2026-12';
const PREP='1.2.1.01.1.006',AC='1.2.1.01.2.006';
const round=(n:number)=>Math.round(n*100)/100;
const headers=['Fecha','Cuenta Contable','Asiento','Fuente','Referencia','Nit','Débito VES','Crédito VES','Débito Dólar','Crédito Dólar'];
async function mayor(rows:any[][]=[]){const w=new ExcelJS.Workbook();const s=w.addWorksheet('Mayor');s.addRow(headers);rows.forEach(r=>s.addRow(r));return Buffer.from(await w.xlsx.writeBuffer()).toString('base64');}
async function main(){
 const [cat,real,output]=process.argv.slice(2);assert.ok(cat&&real,'Indique catálogo y mayor real hasta noviembre');
 const pg=new PGlite();await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 const [e]=await q("INSERT INTO empresas(codigo,prefijo) VALUES('FEBECA','FEB') RETURNING id");const id=Number(e.id);
 for(const cc of ['00.00.000.00','01.01.080.01','01.01.089.01','01.01.082.01','01.01.086.01'])await q("INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2)",[id,cc]);
 await tx(t=>AM.importarCatalogoAmortizacion(t,id,a,fs.readFileSync(cat).toString('base64')));
 const realBuffer=fs.readFileSync(real);const realWb=new ExcelJS.Workbook();await realWb.xlsx.load(realBuffer as any);
 const realMovs=AM.leerMayor(realWb,per,'2026-07',true).movs;
 assert.equal(realMovs.filter(v=>v.periodo===per).length,0,'Este escenario usa únicamente movimientos reales a noviembre; no se presupone diciembre');
 const nov=await tx(t=>AM.procesarAmortizacion(t,id,a,{periodo:'2026-11',fecha:'2026-11-30',asiento:'CG9900',mayor:realBuffer.toString('base64'),semanal:true,alcanceMayor:'ejercicio'}));
 assert.equal(nov.totals.saldoContableBs,227953927.80);assert.equal(nov.totals.saldoContableUsd,240628.82);
 assert.equal(nov.totals.propuestoBs,0);assert.equal(nov.totals.propuestoUsd,0);
 const procesar=async(fecha:string,asiento:string,rows:any[][]=[])=>tx(async t=>AM.procesarAmortizacion(t,id,a,{periodo:per,fecha,asiento,mayor:await mayor(rows),semanal:true,alcanceMayor:'mes'}));
 const s1=await procesar('2026-12-07','CG9901');
 assert.equal(s1.totals.saldoAnteriorBs,nov.totals.saldoContableBs);assert.equal(s1.totals.saldoAnteriorUsd,nov.totals.saldoContableUsd);
 assert.equal(s1.totals.saldoContableBs,nov.totals.saldoContableBs);assert.equal(s1.totals.saldoContableUsd,nov.totals.saldoContableUsd);
 assert.ok(s1.totals.propuestoBs>0);
 // PRUEBA AISLADA: incidencias del catálogo real impiden emitir el SFL completo.
 // Sólo los documentos elegibles se reflejan como una confirmación de prueba,
 // sin aprobar excepciones y sin registrar o conectar con producción.
 assert.ok(s1.pendientes>0);await assert.rejects(tx(t=>AM.generarSemanaAmortizacion(t,id,a,per)),/incidencias/);
 const filas:any[][]=[];
 const confirmar=async(r:typeof s1,semana:number)=>{
   const registros=r.partidas.filter(p=>p.propuestoBs||p.propuestoUsd).map(p=>({clave:p.clave,fecha:r.fecha,periodo:per,cuenta:p.contrapartida,asiento:r.asiento,fuente:p.fuente,nit:p.nit,ref:p.referencia,debBs:0,debUsd:0,creBs:p.propuestoBs,creUsd:p.propuestoUsd}));
   assert.ok(registros.length>0);
   const [env]=await q("INSERT INTO amortizaciones_envios(empresa_id,periodo,fecha,asiento,semana,datos,creado_por) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7) RETURNING id",[id,per,r.fecha,r.asiento,semana,JSON.stringify({registros,lineas:r.lineas,totals:{bs:r.totals.propuestoBs,usd:r.totals.propuestoUsd}}),a.email]);
   await tx(t=>AM.confirmarSemanaAmortizacion(t,id,a,env.id,'CONFIRMADO'));
   for(const l of r.lineas.filter(l=>l.cuenta===PREP||l.cuenta===AC))if(l.haberBs||l.haberUsd)filas.push([r.fecha,l.cuenta,r.asiento,l.fuente,l.referencia,l.nit,0,l.haberBs,0,l.haberUsd]);
 };
 const verificar=(r:typeof s1,base:typeof s1)=>{assert.equal(r.totals.saldoContableBs,base.totals.saldoContableBs);assert.equal(r.totals.saldoContableUsd,base.totals.saldoContableUsd);assert.equal(r.totals.propuestoBs,base.totals.propuestoBs);assert.equal(r.totals.propuestoUsd,base.totals.propuestoUsd);assert.equal(r.cuadre.diferenciaBs,0);assert.equal(r.cuadre.diferenciaUsd,0);};
 await confirmar(s1,1);
 const same=await AM.leerProcesoAmortizacion(q,id,a,per);assert.equal(same.totals.propuestoBs,0);assert.equal(same.totals.propuestoUsd,0);
 assert.equal(same.totals.saldoContableBs,round(nov.totals.saldoContableBs-s1.totals.propuestoBs));assert.equal(same.totals.saldoContableUsd,round(nov.totals.saldoContableUsd-s1.totals.propuestoUsd));
 const s3=await procesar('2026-12-21','CG9903');
 const inconsistente=filas.map(x=>[...x]);inconsistente[0][7]+=1;
 await assert.rejects(procesar('2026-12-21','CG9903',inconsistente),/mayor no coincide con el asiento confirmado/i);
 const alterado=filas.map(x=>[...x]);alterado[0][3]='FAC999999999';alterado[0][5]='J999999999';
 await assert.rejects(procesar('2026-12-21','CG9903',alterado),/mayor no coincide con el asiento confirmado/i);
 const duplicado=[...filas,filas[0]];
 await assert.rejects(procesar('2026-12-21','CG9903',duplicado),/mayor no coincide con el asiento confirmado/i);
 const s3Mayor=await procesar('2026-12-21','CG9903',filas);verificar(s3Mayor,s3);
 assert.equal(s3Mayor.cuadre.total.confirmadosBs,0);assert.equal(s3Mayor.cuadre.total.confirmadosUsd,0);
 assert.equal(s3Mayor.totals.creditosMesBs,s1.totals.propuestoBs);assert.equal(s3Mayor.totals.creditosMesUsd,s1.totals.propuestoUsd);
 for(const p of s3Mayor.partidas.filter(p=>p.propuestoBs||p.propuestoUsd)){const first=s1.partidas.find(x=>x.clave===p.clave)!;if(first.tipo==='GASTO'){assert.ok(Math.abs(p.propuestoBs-first.propuestoBs*2)<=.03,p.clave);assert.ok(Math.abs(p.propuestoUsd-first.propuestoUsd*2)<=.03,p.clave);}}
 console.log('SIMULACIÓN FEBECA',JSON.stringify({nov:nov.totals,s1:{bs:s1.totals.propuestoBs,usd:s1.totals.propuestoUsd},s3:{bs:s3Mayor.totals.propuestoBs,usd:s3Mayor.totals.propuestoUsd},incidencias:s3Mayor.pendientes,espera:s3Mayor.enEspera,partidas:s3Mayor.partidas.length}));
 const exportado=await AM.exportarCargadorAmortizacion(q,id,a,per,true);
 const wb=new ExcelJS.Workbook();await wb.xlsx.load(Buffer.from(exportado.base64,'base64') as any);
 assert.deepEqual(wb.worksheets.slice(0,5).map(s=>s.name),['Resumen','Por registrar','Por revisar','Auxiliar Bs','Auxiliar USD']);
 const sh=wb.getWorksheet('Resumen')!;
 assert.equal(sh.getCell('B4').value,nov.totals.saldoContableBs);assert.equal(sh.getCell('C4').value,nov.totals.saldoContableUsd);
 assert.equal(sh.getCell('B6').value,s1.totals.propuestoBs);assert.equal(sh.getCell('B7').value,s3Mayor.totals.saldoContableBs);assert.equal(sh.getCell('B9').value,s3Mayor.totals.propuestoBs);
 for(const [sheet,mon] of [['Auxiliar Bs','Bs'],['Auxiliar USD','Usd']] as const){const d=wb.getWorksheet(sheet)!;assert.equal(d.rowCount,s3Mayor.partidas.length+4);assert.equal(d.getCell('J3').value,s3Mayor.totals['saldoContable'+mon]);assert.equal(d.getCell('L3').value,s3Mayor.totals['propuesto'+mon]);assert.equal(d.views[0].state,'frozen');assert.ok(d.autoFilter);const sum=(col:string)=>{let x=0;d.eachRow((row,i)=>{if(i>4)x+=Number(row.getCell(col).value)});return round(x)};assert.equal(sum('J'),s3Mayor.totals['saldoContable'+mon]);assert.equal(sum('L'),s3Mayor.totals['propuesto'+mon]);}
 assert.equal(wb.getWorksheet('Por revisar')!.rowCount,s3Mayor.partidas.filter(p=>p.pendiente||p.esperaMercadeo||AM.gastoSinCuotaConSaldo(p,s3Mayor.periodo)).length+3);
 // Exportar una muestra claramente etiquetada; el origen y los registros de
 // diciembre son simulados. No se entrega un cargador de prueba como real.
 if(output){sh.getCell('A1').value='PRUEBA · NO CONTABILIZAR · FEBECA';sh.getCell('A2').value='Diciembre 2026 · Apertura real al 30/11 · S1 simulada · S3 por registrar (simulación)';for(const name of ['Auxiliar Bs','Auxiliar USD','Por revisar']){const d=wb.getWorksheet(name)!;d.getCell('A2').value='PRUEBA · Apertura real noviembre / movimientos de diciembre simulados';}await wb.xlsx.writeFile(output);}
 await confirmar(s3Mayor,3);
 const s3again=await procesar('2026-12-21','CG9903',filas);assert.equal(s3again.totals.propuestoBs,0);assert.equal(s3again.totals.propuestoUsd,0);assert.equal(s3again.cuadre.total.confirmadosBs,0);
 const cierre=await procesar('2026-12-31','CG9904',filas);assert.ok(cierre.totals.propuestoBs>0);
 await confirmar(cierre,4);const fin=await procesar('2026-12-31','CG9904',filas);
 assert.equal(fin.totals.propuestoBs,0);assert.equal(fin.totals.propuestoUsd,0);assert.equal(fin.cuadre.total.confirmadosBs,0);assert.equal(fin.cuadre.total.confirmadosUsd,0);
 assert.equal(fin.cuadre.diferenciaBs,0);assert.equal(fin.cuadre.diferenciaUsd,0);
 console.log('CIERRE SIMULADO',JSON.stringify({s4:{bs:cierre.totals.propuestoBs,usd:cierre.totals.propuestoUsd},totalRegistrado:{bs:fin.totals.creditosMesBs,usd:fin.totals.creditosMesUsd},pendiente:{bs:fin.totals.propuestoBs,usd:fin.totals.propuestoUsd},saldo:{bs:fin.totals.saldoContableBs,usd:fin.totals.saldoContableUsd}}));
 await pg.close();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
