import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import type {Q} from '../lib/db';
import * as A from '../lib/amortizaciones';
import {REGLAS_AMORT} from '../lib/amortizaciones-reglas';
const PREP='1.2.1.01.1.006',AMORT='1.2.1.01.2.006',AJ='7.1.3.55.1.001',GASTO='7.1.3.11.3.002',CC='01.01.080.01';
const per='2026-12',a={conta:true,areas:[],email:'test@example.test'};
const clave='573|J408081997';
const ref='DIESELECTRIC F/573 MTTO. PLANTA ELÉCTRICA';
const headers=['Fecha','Cuenta Contable','Asiento','Fuente','Referencia','Nit','Débito VES','Crédito VES','Débito Dólar','Crédito Dólar'];
// Three rows reproduce the BEVAL ledger exactly; the 4-decimal raw balance
// must be rounded once (not the debit and credit separately).
const rows:any[][]=[
 ['2026-07-30',PREP,'CG00003087','FAC0000573',ref,'J408081997',621473.2025,0,736.3534,0],
 ['2026-08-27',AMORT,'CG00003125','FAC0000573',ref,'J408081997',0,310753.3475,0,368.1766],
 ['2026-09-28',AMORT,'CG00003467','FAC0000573',ref+' SEP.26','J408081997',0,310753.3475,0,368.1766]
];
async function mayor(rr:any[][]){const w=new ExcelJS.Workbook();const s=w.addWorksheet('Mayor');s.addRow(headers);s.addRows(rr);return Buffer.from(await w.xlsx.writeBuffer()).toString('base64');}
async function main(){
 const pg=new PGlite();await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 for(const empresa of ['BEVAL','FEBECA','SILLACA','PRISMA']){
  const [e]=await q('INSERT INTO empresas(codigo,prefijo) VALUES($1,$2) RETURNING id',[empresa,empresa.slice(0,3)]),id=Number(e.id);
  for(const cuenta of new Set([PREP,AMORT,GASTO,...(REGLAS_AMORT[empresa]||[]).flatMap(x=>[x.cuenta,x.contrapartida]).filter(Boolean)]))await q('INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,cuenta,'Prueba']);
  await q('INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2)',[id,CC]);
  if(empresa!=='BEVAL'){
   const wb=new ExcelJS.Workbook(),s=wb.addWorksheet('AMORTIZACION BS');
   s.addRows([['EMPRESA: '+empresa],['CLAVE','REFERENCIA','TIPO','CUENTA DESTINO','CENTRO DE COSTOS','CONTRAPARTIDA','NIT','NOMBRE DE NIT','INICIO','MESES A AMORTIZAR'],[clave,ref,'GASTO',GASTO,CC,AMORT,'J408081997','DIESELECTRIC','2026-08',2]]);
   await tx(async t=>A.importarCatalogoAmortizacion(t,id,a,Buffer.from(await wb.xlsx.writeBuffer()).toString('base64')));
  }
  const input={periodo:per,fecha:'2026-12-21',asiento:'CG90001',semanal:true,alcanceMayor:'ejercicio'};
  const procesar=async(rr:any[][],extra:any={})=>tx(async t=>A.procesarAmortizacion(t,id,a,{...input,...extra,mayor:await mayor(rr)}));
  const p=(r:any)=>r.partidas.find((x:any)=>x.clave===clave);
  if(empresa==='BEVAL'&&process.argv[2]){
   const full=await tx(t=>A.procesarAmortizacion(t,id,a,{...input,mayor:fs.readFileSync(process.argv[2]).toString('base64')}));
   assert.equal(p(full).ajusteResidual?.monto,33.49,JSON.stringify(p(full)));
   assert.equal(full.cuadre.diferenciaBs,0);assert.equal(full.cuadre.diferenciaUsd,0);
   console.log('BEVAL mayor real completo:',JSON.stringify({partidas:full.partidas.length,pendientes:full.pendientes,ajuste:p(full).ajusteResidual?.monto}));
  }
  const otra=['2026-11-30',PREP,'CG999','FAC123456','Documento sin regla','J111111111',100,0,10,0];
  let r=await procesar([...rows,otra]);let aj=p(r).ajusteResidual;
  assert.equal(aj?.monto,33.49,JSON.stringify(p(r)));assert.equal(aj.autorizado,false);assert.equal(p(r).pendiente,true);
  assert.equal(p(r).propuestoBs,0);
  await assert.rejects(tx(t=>A.generarSemanaAmortizacion(t,id,a,per)),/incidencias/);
  const autoriza=(h:string=aj.huella,extra:any={})=>tx(t=>A.guardarAjusteResidualBs(t,id,a,per,{clave,huella:h,nota:'Exceso verificado en el mayor',confirmar:true,confirmarPlan:true,...extra}));
  await assert.rejects(autoriza('huella-invalida'),/cambió/);
  await assert.rejects(autoriza(aj.huella,{confirmar:false}),/Confirme el ajuste/);
  await assert.rejects(autoriza(aj.huella,{confirmarPlan:false}),/existe en SFL/);
  await assert.rejects(tx(t=>A.guardarAjusteResidualBs(t,id,{...a,conta:false},per,{clave,huella:aj.huella})),/Solo Contabilidad/);
  r=await autoriza();
  assert.equal(p(r).pendiente,false);assert.equal(p(r).propuestoBs,-33.49);assert.equal(p(r).propuestoUsd,0);
  assert.equal(r.pendientes,1,'Una excepción ajena sigue bloqueando');
  await assert.rejects(tx(t=>A.generarSemanaAmortizacion(t,id,a,per)),/incidencias/);
  r=await tx(t=>A.recalcularAmortizacion(t,id,a,per));assert.equal(p(r).ajusteResidual.autorizado,true);
  r=await autoriza(aj.huella,{retirar:true});assert.equal(p(r).pendiente,true);
  // A new upload intentionally requires fresh authorization.
  r=await procesar(rows);aj=p(r).ajusteResidual;assert.equal(aj.autorizado,false);
  r=await autoriza();assert.equal(r.pendientes,0);assert.equal(r.totals.saldoProyectadoBs,0);assert.equal(r.totals.saldoProyectadoUsd,0);
  assert.equal(r.cuadre.total.proyectadoBs,0);assert.equal(r.cuadre.total.proyectadoUsd,0);
  assert.deepEqual(r.lineas.map(l=>[l.cuenta,l.cc,l.debeBs,l.debeUsd,l.haberBs,l.haberUsd]),[[AMORT,'00.00.000.00',33.49,0,0,0],[AJ,CC,0,0,33.49,0]]);
  const aux=await A.exportarCargadorAmortizacion(q,id,a,per,true);const auxw=new ExcelJS.Workbook();await auxw.xlsx.load(Buffer.from(aux.base64,'base64') as any);assert.equal(auxw.getWorksheet('Ajustes residuales Bs')?.getCell('G2').value,33.49);
  let env=await tx(t=>A.generarSemanaAmortizacion(t,id,a,per));
  const wb=new ExcelJS.Workbook();await wb.xlsx.load(Buffer.from(env.base64,'base64') as any);
  const s=wb.getWorksheet('CARGADO')!;
  assert.equal(s.rowCount,3);assert.equal(s.getCell('E2').value,AMORT);assert.equal(s.getCell('H2').value,33.49);assert.equal(s.getCell('I2').value,0);
  assert.equal(s.getCell('E3').value,AJ);assert.equal(s.getCell('J3').value,33.49);assert.equal(s.getCell('K3').value,0);
  await assert.rejects(tx(t=>A.generarSemanaAmortizacion(t,id,a,per)),/pendiente/);
  await tx(t=>A.confirmarSemanaAmortizacion(t,id,a,env.id,'ANULADO'));
  assert.equal(p(await A.leerProcesoAmortizacion(q,id,a,per)).ajusteResidual.autorizado,true);
  env=await tx(t=>A.generarSemanaAmortizacion(t,id,a,per));
  await tx(t=>A.confirmarSemanaAmortizacion(t,id,a,env.id,'CONFIRMADO'));
  let confirmado=await A.leerProcesoAmortizacion(q,id,a,per);
  assert.equal(p(confirmado).ajusteResidual,undefined);assert.equal(p(confirmado).pendiente,false,JSON.stringify(p(confirmado)));
  assert.equal(confirmado.totals.saldoContableBs,0);assert.equal(confirmado.lineas.length,0);
  const [h]=await q('SELECT datos FROM amortizaciones_envios WHERE id=$1',[env.id]);assert.equal(h.datos.registros[0].debBs,33.49);assert.equal(h.datos.registros[0].creBs,0);assert.equal(h.datos.totals.bs,-33.49);
  const actual=[...rows,['2026-12-21',AMORT,'CG90001','FAC0000573',s.getCell('G2').value,'J408081997',33.49,0,0,0]];
  const re=await procesar(actual,{asiento:'CG90002'});assert.equal(re.totals.saldoContableBs,0);assert.equal(re.cuadre.cuentas[1].confirmadosBs,0);assert.equal(re.lineas.length,0);
  await assert.rejects(procesar([...rows,[...actual[3].slice(0,6),34.49,0,0,0]],{asiento:'CG90003'}),/no coincide/);
  const sinMayor=await procesar(rows,{asiento:'CG90003'});assert.equal(sinMayor.totals.saldoContableBs,0);assert.equal(sinMayor.cuadre.cuentas[1].confirmadosBs,33.49);assert.equal(sinMayor.lineas.length,0);
  // Other currency, unverified history, ambiguous original and transfers are excluded.
  const entrada={...input,movs:(await (async()=>{const w=new ExcelJS.Workbook();await w.xlsx.load(Buffer.from(await mayor(rows),'base64') as any);return A.leerMayor(w,per,'2026-07',true).movs})()),desde:'2026-07',posteriores:0,semanal:{semana:3,origen:'Prueba',historialVerificado:true,baseMayorVerificada:true}};
  const ds=[{clave,nit:'J408081997',proveedor:'DIESELECTRIC',referencia:ref,tipo:'GASTO',cuenta:GASTO,cc:CC,contrapartida:AMORT,inicio:'2026-08',meses:2}];
  const m={empresa,cuentas:new Map([[PREP,''],[AMORT,''],[GASTO,''],[AJ,'']]),centros:new Set([CC]),perfiles:new Map(),terceros:new Map()};
  for(const mv of [entrada.movs.map((x,i)=>i===2?{...x,creUsd:x.creUsd+1}:x),entrada.movs.map((x,i)=>i===0?{...x,creBs:1}:x)]){
   const x=A.calcularAmortizacion({...entrada,movs:mv},ds,m);assert.equal(p(x).ajusteResidual,undefined);assert.equal(p(x).pendiente,true);
  }
  assert.equal(p(A.calcularAmortizacion({...entrada,semanal:{...entrada.semanal,historialVerificado:false}},ds,m)).ajusteResidual,undefined);
  console.log(empresa+': autorización, anulación, SFL real, historial con y sin mayor actualizado, exclusión de otras incidencias OK');
 }
 await pg.close();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
