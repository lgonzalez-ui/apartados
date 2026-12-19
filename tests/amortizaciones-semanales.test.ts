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
   await q('DELETE FROM amortizaciones_documentos WHERE empresa_id=$1',[id]);
 }
 const cat=new ExcelJS.Workbook();const c=cat.addWorksheet('AMORTIZACION BS');
 c.addRow(['EMPRESA: FEBECA']);c.addRow(['CLAVE','REFERENCIA','TIPO','CUENTA DESTINO','CENTRO DE COSTOS','CONTRAPARTIDA','NIT','NOMBRE DE NIT','INICIO','MESES A AMORTIZAR']);
 c.addRow(['100|J123','Factura anticipo DIC.26','GASTO',GASTO,'01.01.080.01',AC,'J123','Proveedor','2026-12',2]);
 c.addRow(['99|J003274445','CESTATICKET COMISION DIC.26','GASTO','7.1.3.22.1.003','01.01.080.01',PREP,'J003274445','CESTATICKET','2026-12',1]);
 await tx(async t=>AM.importarCatalogoAmortizacion(t,id,a,await b64(cat)));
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
 await pg.close();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
