import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import type { Q } from '../lib/db';
import * as AM from '../lib/amortizaciones';
const PREP='1.2.1.01.1.006',AC='1.2.1.01.2.006',GASTO='7.1.3.18.1.006';
const a={conta:true,areas:[],email:'pruebas@example.test'};
const b64=async(w:ExcelJS.Workbook)=>Buffer.from(await w.xlsx.writeBuffer()).toString('base64');
const headers=['Fecha','Cuenta Contable','Asiento','Fuente','Referencia','Nit','Débito VES','Crédito VES','Débito Dólar','Crédito Dólar'];
async function mayor(rows:any[][]=[]){const w=new ExcelJS.Workbook();const s=w.addWorksheet('Mayor');s.addRow(headers);rows.forEach(r=>s.addRow(r));return b64(w);}
async function main(){
 const pg=new PGlite();await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 const [e]=await q("INSERT INTO empresas(codigo,prefijo) VALUES('FEBECA','FEB') RETURNING id");const id=Number(e.id);
 assert.deepEqual(['2026-12-07','2026-12-14','2026-12-21','2026-12-28','2026-12-31','2026-08-31'].map(AM.semanaAmortizacion),[1,2,3,4,4,4]);
 assert.throws(()=>AM.semanaAmortizacion('2026-12-19'),/lunes/);
 for(const cc of ['00.00.000.00','01.01.080.01','01.01.089.01','01.01.082.01','01.01.086.01'])await q("INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2)",[id,cc]);
 const aux=process.argv[2],file=process.argv[3];
 if(aux&&file){
   const wb=new ExcelJS.Workbook();await wb.xlsx.load(fs.readFileSync(aux) as any);
   const apertura=AM.leerAuxiliarApertura(wb,'2026-11','FEBECA');
   const conPropuestas=AM.leerAuxiliarApertura(wb,'2026-11','FEBECA',true);
   assert.equal(apertura.propuestas,50);assert.ok(conPropuestas.movs.length>apertura.movs.length);
   await tx(t=>AM.importarCatalogoAmortizacion(t,id,a,fs.readFileSync(aux).toString('base64')));
   const mayorReal=fs.readFileSync(file).toString('base64');
   const nov=await tx(t=>AM.procesarAmortizacion(t,id,a,{periodo:'2026-11',fecha:'2026-11-30',asiento:'CG9001',mayor:mayorReal}));
   const dec=await tx(t=>AM.procesarAmortizacion(t,id,a,{periodo:'2026-12',fecha:'2026-12-01',asiento:'CG9002',mayor:mayorReal}));
   const empty=await mayor(); // mayor real termina el 30/11: diciembre sin movimientos aportados.
   const sem=await tx(t=>AM.procesarAmortizacion(t,id,a,{periodo:'2026-12',fecha:'2026-12-21',asiento:'CG9003',mayor:empty,semanal:true}));
   assert.equal(sem.semanal?.semana,3);assert.equal(sem.partidas.length,dec.partidas.length);
   for(const p of dec.partidas.filter(x=>!x.pendiente&&(x.propuestoBs||x.propuestoUsd))){
     const x=sem.partidas.find(y=>y.clave===p.clave)!;const factor=p.tipo==='GASTO'?.75:1;
     assert.ok(Math.abs(x.propuestoBs-p.propuestoBs*factor)<=.01,p.clave);assert.ok(Math.abs(x.propuestoUsd-p.propuestoUsd*factor)<=.01,p.clave);
   }
   assert.equal(sem.partidas.filter(p=>p.tipo==='NOMINA'||p.tipo==='BENEFICIO ALIMENTACION'||p.tipo.startsWith('BEE')).reduce((s,p)=>s+p.propuestoBs,0),dec.partidas.filter(p=>p.tipo==='NOMINA'||p.tipo==='BENEFICIO ALIMENTACION'||p.tipo.startsWith('BEE')).reduce((s,p)=>s+p.propuestoBs,0));
   console.log('FEBECA REAL S3 (0 movimientos diciembre, base mayor real al 30/11):',JSON.stringify({partidas:sem.partidas.length,pendientes:sem.pendientes,espera:sem.enEspera,bs:sem.totals.propuestoBs,usd:sem.totals.propuestoUsd,propuestasAuxiliar:apertura.propuestas}));
   // Primera carga exclusivamente desde el auxiliar histórico (sin mayor de amortización).
   await q('DELETE FROM amortizaciones_procesos WHERE empresa_id=$1',[id]);
   const inicial=await tx(t=>AM.procesarAmortizacion(t,id,a,{periodo:'2026-12',fecha:'2026-12-21',asiento:'CG9004',mayor:empty,semanal:true,auxiliar:fs.readFileSync(aux).toString('base64'),aperturaConfirmada:true}));
   assert.ok(inicial.semanal?.origen.includes('50 líneas propuestas excluidas'));assert.ok(inicial.partidas.length>0);
   console.log('FEBECA apertura auxiliar histórico sin cuenta AMORT:',JSON.stringify({partidas:inicial.partidas.length,pendientes:inicial.pendientes}));
   await q('DELETE FROM amortizaciones_procesos WHERE empresa_id=$1',[id]);
   // Reconstruir directamente desde julio: el auxiliar histórico anterior NO
   // interviene, ni es obligatorio el mayor de la segunda cuenta para calcular.
   const fullInput={periodo:'2026-11',fecha:'2026-11-30',asiento:'CG9010',mayor:mayorReal,semanal:true,alcanceMayor:'ejercicio'};
   const realWb=new ExcelJS.Workbook();await realWb.xlsx.load(fs.readFileSync(file) as any);
   const realMovs=AM.leerMayor(realWb,'2026-11','2026-07',true).movs;
   const prep=await mayor(realMovs.filter(v=>v.cuenta===PREP).map(v=>[v.fecha,v.cuenta,v.asiento,v.fuente,v.ref,v.nit,v.debBs,v.creBs,v.debUsd,v.creUsd]));
   const prelim=await tx(t=>AM.procesarAmortizacion(t,id,a,{...fullInput,mayor:prep,auxiliar:'archivo_invalido_ignorado'}));
   assert.equal(prelim.semanal?.historialVerificado,false);
   assert.equal(prelim.desde,'2026-07');assert.match(prelim.semanal!.origen,/apertura cero/);
   await assert.rejects(tx(t=>AM.generarSemanaAmortizacion(t,id,a,'2026-11')),/Historial de amortización pendiente/);
   const auxPrelim=await AM.exportarCargadorAmortizacion(q,id,a,'2026-11',true);
   const wbPrelim=new ExcelJS.Workbook();await wbPrelim.xlsx.load(Buffer.from(auxPrelim.base64,'base64') as any);
   assert.equal(wbPrelim.getWorksheet('Control')?.getCell('B4').value,'PRELIMINAR / NO CONTABILIZAR');
   assert.equal(wbPrelim.getWorksheet('Plan del ejercicio')?.getCell('H1').value,'2026-07 PLAN BS');
   assert.equal(wbPrelim.getWorksheet('Plan del ejercicio')?.getCell('P1').value,'2026-11 PLAN BS');
   const full=await tx(t=>AM.procesarAmortizacion(t,id,a,fullInput));
   assert.equal(full.semanal?.historialVerificado,true);
   assert.equal(full.partidas.length,nov.partidas.length);
   assert.equal(full.totals.saldoContableBs,227953927.80);
   assert.equal(full.totals.saldoContableUsd,240628.82);
   assert.equal(full.cuadre.diferenciaBs,0);assert.equal(full.cuadre.diferenciaUsd,0);
   assert.ok(Math.abs(full.cuadre.cuentas[0].mayorBs-306840732.3872)<.001);
   assert.ok(Math.abs(full.cuadre.cuentas[1].mayorBs+78886804.59)<.001);
   assert.equal(full.cuadre.total.contableBs,full.totals.saldoContableBs);
   assert.equal(full.cuadre.total.contableUsd,full.totals.saldoContableUsd);
   assert.equal(full.totals.saldoProyectadoBs,full.cuadre.total.proyectadoBs);
   assert.equal(full.totals.saldoProyectadoUsd,full.cuadre.total.proyectadoUsd);
   assert.equal(full.totals.saldoProyectadoBs,Math.round((full.totals.saldoContableBs-full.totals.propuestoBs)*100)/100);
   const gas=full.partidas.find(p=>p.clave==='424|J409976882')!,toyo=full.partidas.find(p=>p.clave==='5098|J411134902')!,refr=full.partidas.find(p=>p.clave==='152|J502729410')!;
   console.log('REVISIÓN DE INICIO NOVIEMBRE',JSON.stringify(full.partidas.filter(p=>p.revisionInicio).map(p=>({clave:p.clave,origen:p.mesOrigen,inicio:p.inicio,meses:p.meses,sugerido:p.inicioSugerido,cargos:p.cargosBs}))));
   for(const p of [gas,toyo]){assert.equal(p.mesOrigen,'2026-11');assert.equal(p.revisionInicio,true);assert.equal(p.inicioSugerido,'2026-12');assert.equal(p.propuestoBs,0);assert.equal(p.propuestoUsd,0);assert.ok(p.pendiente);}
   assert.equal(refr.mesOrigen,'2026-10');assert.equal(refr.revisionInicio,false);assert.equal(refr.propuestoBs,0);assert.equal(refr.propuestoUsd,0);assert.equal(refr.estado,'CONTABILIZADO');
   // Reproduce la decisión previa de CC del auxiliar sin aprobar un inicio prematuro.
   const edit={clave:gas.clave,tipo:'GASTO',cuenta:'7.1.3.35.1.001',cc:'01.01.080.01',contrapartida:AC,inicio:'2026-11',meses:1};
   await assert.rejects(tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,'2026-11',[edit])),/Confirme expresamente el inicio/);
   await assert.rejects(tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,'2026-11',[{...edit,confirmarPlazo:true}])),/posterior al mes del cargo/);
   const realConfig=await tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,'2026-11',[{...edit,inicio:'2026-12',confirmarPlazo:true}]));
   assert.equal(realConfig.partidas.find(p=>p.clave===gas.clave)?.pendiente,false);
   assert.equal(realConfig.totals.propuestoBs,0);assert.equal(realConfig.totals.propuestoUsd,0);
   assert.equal(realConfig.totals.saldoContableBs,227953927.80);assert.equal(realConfig.totals.saldoContableUsd,240628.82);
   assert.equal(realConfig.totals.saldoProyectadoBs,227953927.80);assert.equal(realConfig.totals.saldoProyectadoUsd,240628.82);
   console.log('NOVIEMBRE SIN PROPUESTAS',JSON.stringify(realConfig.totals));
   await q("UPDATE amortizaciones_procesos SET datos=datos#-'{result,reglaInicioVersion}' WHERE empresa_id=$1 AND periodo='2026-11'",[id]);
   await assert.rejects(AM.exportarCargadorAmortizacion(q,id,a,'2026-11',true),/Recalcular/);
   await assert.rejects(tx(t=>AM.generarSemanaAmortizacion(t,id,a,'2026-11')),/Recalcule/);
   await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-11'));
   const exported=await AM.exportarCargadorAmortizacion(q,id,a,'2026-11',true);
   const out=new ExcelJS.Workbook();await out.xlsx.load(Buffer.from(exported.base64,'base64') as any);
   const sh=out.getWorksheet('Cuadre contable')!, dt=out.getWorksheet('Auxiliar')!;
   assert.equal(sh.getCell('F4').value,227953927.80);assert.equal(sh.getCell('G4').value,240628.82);
   assert.equal(sh.getCell('J4').value,227953927.80);assert.equal(sh.getCell('K4').value,240628.82);assert.equal(sh.getCell('F5').value,0);assert.equal(sh.getCell('G5').value,0);
   assert.equal(dt.getCell('T1').value,'SALDO CONTABLE BS');assert.equal(dt.getCell('V1').value,'SALDO PROYECTADO BS');
   const sum=(col:string)=>{let x=0;dt.eachRow((row,i)=>{if(i>1)x+=Number(row.getCell(col).value)});return Math.round(x*100)/100;};
   assert.equal(sum('T'),227953927.80);assert.equal(sum('U'),240628.82);
   console.log('CUADRE REAL NOVIEMBRE',JSON.stringify(full.cuadre));
   assert.equal(full.totals.amortizadoBs,nov.totals.amortizadoBs);
   assert.equal(full.totals.amortizadoUsd,nov.totals.amortizadoUsd);
   const reFull=await tx(t=>AM.procesarAmortizacion(t,id,a,{...fullInput,mayor:prep,historialConfirmado:true}));
   assert.equal(reFull.totals.amortizadoBs,full.totals.amortizadoBs);
   assert.equal(reFull.totals.propuestoBs,realConfig.totals.propuestoBs);
   const dic=await tx(t=>AM.procesarAmortizacion(t,id,a,{...fullInput,periodo:'2026-12',fecha:'2026-12-07',asiento:'CG9011',mayor:mayorReal}));
   const gDic=dic.partidas.find(p=>p.clave===gas.clave)!;assert.equal(gDic.propuestoBs,800773.75);assert.equal(gDic.propuestoUsd,864.44);assert.equal(gDic.inicio,'2026-12');
   const toyDic=dic.partidas.find(p=>p.clave===toyo.clave)!;assert.equal(toyDic.propuestoBs,0);assert.equal(toyDic.revisionInicio,true);
   const refDic=dic.partidas.find(p=>p.clave===refr.clave)!;assert.equal(refDic.amortizadoBs,1736143.55);assert.ok(refDic.propuestoBs>0);
   console.log('FEBECA ejercicio real julio-noviembre sin auxiliar:',JSON.stringify({movimientos:realMovs.length,partidas:full.partidas.length,pendientes:full.pendientes,espera:full.enEspera,bs:full.totals.propuestoBs,usd:full.totals.propuestoUsd,prepSoloPreliminar:prelim.partidas.length,amortizadoBs:full.totals.amortizadoBs,amortizadoUsd:full.totals.amortizadoUsd}));
   await q('DELETE FROM amortizaciones_procesos WHERE empresa_id=$1',[id]);
   await q('DELETE FROM amortizaciones_documentos WHERE empresa_id=$1',[id]);
 }
 // Una casa que está comenzando puede calcular sin auxiliar ni catálogo;
 // las excepciones no clasificadas bloquean la generación, no la revisión.
 const sinCatalogo=await tx(async t=>AM.procesarAmortizacion(t,id,a,{periodo:'2026-07',fecha:'2026-07-31',asiento:'CG0001',mayor:await mayor([['2026-07-03',PREP,'CP1','FAC1','Proveedor nuevo','J99999',100,0,10,0]]),semanal:true,alcanceMayor:'ejercicio',historialConfirmado:true}));
 assert.equal(sinCatalogo.partidas.length,1);assert.equal(sinCatalogo.pendientes,1);
 await assert.rejects(tx(t=>AM.generarSemanaAmortizacion(t,id,a,'2026-07')),/incidencias/);
 await q('DELETE FROM amortizaciones_procesos WHERE empresa_id=$1',[id]);
 const cat=new ExcelJS.Workbook();const c=cat.addWorksheet('AMORTIZACION BS');
 c.addRow(['EMPRESA: FEBECA']);c.addRow(['CLAVE','REFERENCIA','TIPO','CUENTA DESTINO','CENTRO DE COSTOS','CONTRAPARTIDA','NIT','NOMBRE DE NIT','INICIO','MESES A AMORTIZAR']);
 c.addRow(['100|J123','Factura anticipo DIC.26','GASTO',GASTO,'01.01.080.01',AC,'J123','Proveedor','2026-12',2]);
 c.addRow(['200|J123','Factura julio AGO-NOV.26','GASTO',GASTO,'01.01.080.01',AC,'J123','Proveedor','2026-08',4]);
 c.addRow(['99|J003274445','CESTATICKET COMISION DIC.26','GASTO','7.1.3.22.1.003','01.01.080.01',PREP,'J003274445','CESTATICKET','2026-12',1]);
 await tx(async t=>AM.importarCatalogoAmortizacion(t,id,a,await b64(cat)));
 // Julio: apertura cero sin arrastrar junio. Agosto: 25% semanal,
 // luego reconstrucción acumulada desde julio con historial confirmado.
 const cargoJulio=['2026-07-03',PREP,'CP0200','FAC200','Factura julio AGO-NOV.26','J123',400,0,40,0];
 const cargoJunio=['2026-06-30',PREP,'CP0300','FAC300','Ejercicio anterior','J123',999,0,99,0];
 const reconstruir=async(per:string,fecha:string,asiento:string,rows:any[][],historialConfirmado=false)=>tx(async t=>AM.procesarAmortizacion(t,id,a,{periodo:per,fecha,asiento,mayor:await mayor(rows),semanal:true,alcanceMayor:'ejercicio',historialConfirmado}));
 const julio=await reconstruir('2026-07','2026-07-31','CG2000',[cargoJunio,cargoJulio],true);
 assert.equal(julio.partidas.length,1);assert.equal(julio.totals.cargosBs,400);assert.equal(julio.totals.propuestoBs,0);
 const agosto=await reconstruir('2026-08','2026-08-03','CG2001',[cargoJulio],true);
 assert.equal(agosto.totals.propuestoBs,25);assert.equal(agosto.totals.saldoContableBs,400);assert.equal(agosto.totals.saldoProyectadoBs,375);
 const a1=await tx(t=>AM.generarSemanaAmortizacion(t,id,a,'2026-08'));
 await tx(t=>AM.confirmarSemanaAmortizacion(t,id,a,a1.id,'CONFIRMADO'));
 const agosto3=await reconstruir('2026-08','2026-08-17','CG2003',[cargoJulio],true);
 assert.equal(agosto3.totals.propuestoBs,50);assert.equal(agosto3.totals.saldoContableBs,375);assert.equal(agosto3.cuadre.cuentas[1].confirmadosBs,-25);assert.equal(agosto3.totals.saldoProyectadoBs,325);assert.equal(agosto3.totals.amortizadoBs,25);
 const realAbono=['2026-08-03',AC,'CG2001','FAC200','Factura julio AGO-NOV.26','J123',0,25,0,2.5];
 const ago3Mayor=await reconstruir('2026-08','2026-08-17','CG2003',[cargoJulio,realAbono]);
 assert.equal(ago3Mayor.totals.propuestoBs,50);assert.equal(ago3Mayor.totals.saldoContableBs,375);assert.equal(ago3Mayor.cuadre.cuentas[1].confirmadosBs,0);assert.equal(ago3Mayor.totals.amortizadoBs,25);assert.equal(ago3Mayor.semanal?.historialVerificado,true);
 // Sin segundo mayor, la reconstrucción protege asientos confirmados y conserva
 // los movimientos de amortización reales ya importados.
 const ago3Solo=await reconstruir('2026-08','2026-08-17','CG2003',[cargoJulio],true);
 assert.equal(ago3Solo.totals.propuestoBs,50);assert.equal(ago3Solo.totals.amortizadoBs,25);
 const cierreAgo=await reconstruir('2026-08','2026-08-31','CG2004',[cargoJulio],true);
 assert.equal(cierreAgo.totals.propuestoBs,75);
 const ag4=await tx(t=>AM.generarSemanaAmortizacion(t,id,a,'2026-08'));
 await tx(t=>AM.confirmarSemanaAmortizacion(t,id,a,ag4.id,'CONFIRMADO'));
 const sep=await tx(async t=>AM.procesarAmortizacion(t,id,a,{periodo:'2026-09',fecha:'2026-09-07',asiento:'CG2005',mayor:await mayor(),semanal:true,alcanceMayor:'mes'}));
 assert.equal(sep.totals.propuestoBs,25);assert.equal(sep.totals.amortizadoBs,100);
 await q('DELETE FROM amortizaciones_envios WHERE empresa_id=$1',[id]);
 await q('DELETE FROM amortizaciones_procesos WHERE empresa_id=$1',[id]);
 console.log('Julio apertura cero, agosto S1/S3/S4, septiembre con solo mayor mensual y no duplicación de asientos verificados.');
 const apertura=new ExcelJS.Workbook();
 const meta=apertura.addWorksheet('_META');meta.addRows([['FILIAL','FEBECA'],['PERIODO','2026-11']]);
 const p=apertura.addWorksheet('_PARTIDAS');p.addRows([['CLAVE','FECHA','FUENTE','NIT','REFERENCIA','TIPO','CUENTA DESTINO','CENTRO','CONTRAPARTIDA'],['100|J123','2026-11-01','FAC100','J123','Factura anticipo DIC.26','GASTO',GASTO,'01.01.080.01',AC]]);
 const h=apertura.addWorksheet('_HISTORIAL');h.addRows([['CLAVE','MONEDA','PERIODO','CONCEPTO','MONTO'],['100|J123','BS','2026-11','CARGO',800],['100|J123','USD','2026-11','CARGO',80]]);
 const arch=await b64(apertura);
 const payroll=[['2026-12-01',PREP,'CP0001','FAC101','CESTATICKET BEE DIC.26','J003274445',120,0,12,0],['2026-12-01',PREP,'CP0001','FAC101','CESTATICKET BEE DIC.26 COMISION','J003274445',40,0,4,0]];
 const input={periodo:'2026-12',fecha:'2026-12-07',asiento:'CG1001',mayor:await mayor(payroll),semanal:true,auxiliar:arch,aperturaConfirmada:true};
 const r1=await tx(t=>AM.procesarAmortizacion(t,id,a,input));assert.equal(r1.pendientes,0);
 const val=(r:any,c:string)=>r.partidas.find((x:any)=>x.cuenta===c)?.propuestoBs;
 assert.equal(val(r1,GASTO),100);assert.equal(val(r1,'2.1.2.09.1.020'),120);assert.equal(val(r1,'7.1.3.22.1.003'),10);
 const x=await tx(t=>AM.generarSemanaAmortizacion(t,id,a,'2026-12'));
 assert.equal((await AM.descargarSemanaAmortizacion(q,id,a,x.id)).base64,x.base64);
 await assert.rejects(tx(t=>AM.generarSemanaAmortizacion(t,id,a,'2026-12')),/pendiente/);
 await assert.rejects(tx(t=>AM.procesarAmortizacion(t,id,a,{...input,fecha:'2026-12-21'})),/pendiente/);
 await q("INSERT INTO config(empresa_id,clave,valor) VALUES($1,'CORREOS_CONTABILIDAD','conta@example.test') ON CONFLICT(empresa_id,clave) DO UPDATE SET valor=EXCLUDED.valor",[id]);
 assert.equal((await tx(t=>AM.correoAmortizacionSemanal(t,id,'',new Date(2026,11,6)))).encolado,false);
 assert.equal((await tx(t=>AM.correoAmortizacionSemanal(t,id,'',new Date(2026,11,7)))).encolado,true);
 assert.equal((await tx(t=>AM.correoAmortizacionSemanal(t,id,'',new Date(2026,11,7)))).encolado,false);
 const [mail]=await q("SELECT adjuntos_json FROM correos_salida WHERE empresa_id=$1",[id]);assert.equal(mail.adjuntos_json[0].base64,x.base64);
 await tx(t=>AM.confirmarSemanaAmortizacion(t,id,a,x.id,'CONFIRMADO'));
 const rec=await AM.leerProcesoAmortizacion(q,id,a,'2026-12');assert.equal(rec.totals.propuestoBs,0);
 // Mayor PREP actualizado: ya contiene créditos de nómina de S1, pero no los de AMORT.
 const actual=[...payroll,['2026-12-07',PREP,'CG1001','FAC101','CESTATICKET BEE DIC.26','J003274445',0,120,0,12],['2026-12-07',PREP,'CG1001','FAC101','CESTATICKET BEE COMISION DIC.26','J003274445',0,10,0,1]];
 const r3=await tx(async t=>AM.procesarAmortizacion(t,id,a,{...input,fecha:'2026-12-21',asiento:'CG1003',mayor:await mayor(actual),auxiliar:''}));
 assert.equal(val(r3,GASTO),200);assert.equal(val(r3,'2.1.2.09.1.020'),0);assert.equal(val(r3,'7.1.3.22.1.003'),20);
 const x3=await tx(t=>AM.generarSemanaAmortizacion(t,id,a,'2026-12'));await tx(t=>AM.confirmarSemanaAmortizacion(t,id,a,x3.id,'CONFIRMADO'));
 const r4=await tx(async t=>AM.procesarAmortizacion(t,id,a,{...input,fecha:'2026-12-31',asiento:'CG1004',mayor:await mayor(actual),auxiliar:''}));
 assert.equal(val(r4,GASTO),100);assert.equal(val(r4,'7.1.3.22.1.003'),10);assert.equal(val(r4,'2.1.2.09.1.020'),0);
 const x4=await tx(t=>AM.generarSemanaAmortizacion(t,id,a,'2026-12'));await tx(t=>AM.confirmarSemanaAmortizacion(t,id,a,x4.id,'CONFIRMADO'));
 const enero=await tx(async t=>AM.procesarAmortizacion(t,id,a,{...input,periodo:'2027-01',fecha:'2027-01-04',asiento:'CG2001',mayor:await mayor(),auxiliar:''}));
 assert.equal(val(enero,GASTO),100);assert.equal(val(enero,'2.1.2.09.1.020'),0);assert.equal(val(enero,'7.1.3.22.1.003'),0);
 console.log('S1, S3 acumulada, cierre S4, enero, envío único, deduplicación y nómina 100% verificados.');
 const julioSiguiente=await reconstruir('2027-07','2027-07-31','CG3001',[],true);
 assert.equal(julioSiguiente.partidas.length,0);assert.equal(julioSiguiente.totals.amortizadoBs,0);
 assert.equal(julioSiguiente.desde,'2027-07');
 console.log('Nuevo ejercicio julio 2027: no arrastra confirmaciones de julio 2026-junio 2027.');

 await pg.close();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
