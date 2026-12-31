import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import type {Q} from '../lib/db';
import * as A from '../lib/amortizaciones';
import {REGLAS_AMORT} from '../lib/amortizaciones-reglas';
const PREP='1.2.1.01.1.006',AMORT='1.2.1.01.2.006',AJ='6.1.1.12.1.001',GASTO='7.1.3.11.3.002',CC='01.01.080.01',NEUTRO='00.00.000.00';
const per='2026-12',a={conta:true,areas:[],email:'test@example.test'},clave='7307|J298390336';
const headers=['Fecha','Cuenta Contable','Asiento','Fuente','Referencia','Nit','Débito VES','Crédito VES','Débito Dólar','Crédito Dólar'];
// Fixture from SILLACA ledger. Two duplicated asset applications are excluded
// through the actual correction API before proposing the residual.
const original:any[][]=[
 ['2026-11-13',PREP,'AF00000160','FACA007307','Activo : 059-001929','J298390336',0,99366.58,0,109],
 ['2026-11-13',PREP,'AF00000162','FACA007307','Activo : 059-001930','J298390336',0,99366.58,0,109],
 ['2026-11-13',PREP,'AF00000159','FACA007307','Activo : 059-001929','J298390336',0,99366.58,0,109],
 ['2026-11-13',PREP,'AF00000161','FACA007307','Activo : 059-001930','J298390336',0,99366.58,0,109],
 ['2026-11-13',PREP,'CP00049757','FACA007307','METROPOLIS DIGITAL F/007307 MONITOR A. BELLAIS NOV.26','J298390336',198733.16,0,186.25,0]
];
async function mayor(rr:any[][]){const w=new ExcelJS.Workbook();const s=w.addWorksheet('Mayor');s.addRow(headers);s.addRows(rr);return Buffer.from(await w.xlsx.writeBuffer()).toString('base64');}
async function main(){
 const pg=new PGlite();await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 let realRows=original, fullRows:any[][]=[];
 if(process.argv[2]){
   const w=new ExcelJS.Workbook();await w.xlsx.load(fs.readFileSync(process.argv[2]) as any);
   const {movs}=A.leerMayor(w,per,'2026-07',true);
   fullRows=movs.map(v=>[v.fecha,v.cuenta,v.asiento,v.fuente,v.ref,v.nit,v.debBs,v.creBs,v.debUsd,v.creUsd]);
   const filas=movs.filter(v=>v.nit==='J298390336'&&v.fuente==='FACA007307');
   realRows=filas.map(v=>[v.fecha,v.cuenta,v.asiento,v.fuente,v.ref,v.nit,v.debBs,v.creBs,v.debUsd,v.creUsd]);
   assert.equal(realRows.length,5);
 }
 for(const empresa of ['SILLACA','FEBECA','BEVAL','PRISMA']){
  const [e]=await q('INSERT INTO empresas(codigo,prefijo) VALUES($1,$2) RETURNING id',[empresa,empresa.slice(0,3)]),id=Number(e.id);
  for(const cuenta of new Set([PREP,AMORT,GASTO,...(REGLAS_AMORT[empresa]||[]).flatMap(x=>[x.cuenta,x.contrapartida]).filter(Boolean)]))await q('INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,cuenta,'Prueba']);
  await q('INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2)',[id,CC]);
  const sillaca=empresa==='SILLACA',cuenta=sillaca?PREP:AMORT,cc=sillaca?NEUTRO:CC;
  let rows=realRows.filter(v=>!['AF00000160','AF00000162'].includes(v[2]));
  if(!sillaca){
    rows=[['2026-07-30',PREP,'CP88888','FACA007307','PRUEBA SERVICIO JUL.26','J298390336',10000,0,186.25,0],
      ['2026-08-30',AMORT,'CG88889','FACA007307','PRUEBA SERVICIO AGO.26','J298390336',0,10000,0,218]];
    const w=new ExcelJS.Workbook(),s=w.addWorksheet('AMORTIZACION BS');
    s.addRows([['EMPRESA: '+empresa],['CLAVE','REFERENCIA','TIPO','CUENTA DESTINO','CENTRO DE COSTOS','CONTRAPARTIDA','NIT','NOMBRE DE NIT','INICIO','MESES A AMORTIZAR'],[clave,'PRUEBA SERVICIO','GASTO',GASTO,CC,AMORT,'J298390336','PRUEBA','2026-08',1]]);
    await tx(async t=>A.importarCatalogoAmortizacion(t,id,a,Buffer.from(await w.xlsx.writeBuffer()).toString('base64')));
  }
  const input={periodo:per,fecha:'2026-12-21',asiento:'CG90001',semanal:true,alcanceMayor:'ejercicio',historialConfirmado:true};
  const proc=async(rr:any[][],extra:any={})=>tx(async t=>A.procesarAmortizacion(t,id,a,{...input,...extra,mayor:await mayor(rr)}));
  const p=(r:any)=>r.partidas.find((x:any)=>x.clave===clave);
  if(sillaca){
    if(fullRows.length){
      const full=await proc(fullRows);
      const previo=await tx(t=>A.leerCorreccionMayorAmortizacion(t,id,a,per));
      const indices=previo.movimientos.filter(v=>v.nit==='J298390336'&&['AF00000160','AF00000162'].includes(v.asiento||'')).map(v=>v.i);
      assert.equal(indices.length,2);
      const corregido=await tx(t=>A.corregirMayorAmortizacion(t,id,a,per,{huella:previo.huella,indices,motivo:'Prueba completa de exclusión',confirmar:true}));
      assert.equal(p(corregido).ajusteResidual?.monto,31.75,JSON.stringify(p(corregido)));
      assert.equal(corregido.cuadre.diferenciaBs,0);assert.equal(corregido.cuadre.diferenciaUsd,0);
      console.log('SILLACA mayor histórico completo:',full.partidas.length,'documentos; saldo del monitor Bs. 0 / USD -31,75; cuadre exacto.');
      // Reset the disposable period before the isolated test; PREP-only imports intentionally preserve previously loaded real AMORT movements.
      await q('DELETE FROM amortizaciones_procesos WHERE empresa_id=$1',[id]);
    }
    let v=await proc(realRows);assert.equal(p(v).ajusteResidual,undefined);
    const previa=await tx(t=>A.leerCorreccionMayorAmortizacion(t,id,a,per));
    const indices=previa.movimientos.filter(v=>['AF00000160','AF00000162'].includes(v.asiento||'')).map(v=>v.i);
    v=await tx(t=>A.corregirMayorAmortizacion(t,id,a,per,{huella:previa.huella,indices,motivo:'Simular exclusión de las dos duplicadas',confirmar:true}));
    assert.equal(p(v).ajusteResidual?.monto,31.75,JSON.stringify(p(v)));
    // Unverified history is visible as a candidate but cannot be authorized.
    const prelim=await proc(rows,{historialConfirmado:false});assert.ok(p(prelim).ajusteResidual.bloqueo);
    await assert.rejects(tx(t=>A.guardarAjusteResidualBs(t,id,a,per,{clave,huella:p(prelim).ajusteResidual.huella,confirmar:true,nota:'Prueba',confirmarPlan:true})),/Verifique el mayor/);
  }
  let r=await proc(rows);let aj=p(r).ajusteResidual;
  assert.equal(aj?.monto,31.75,JSON.stringify(p(r)));assert.equal(aj.moneda,'USD');assert.equal(aj.cuentaOrigen,cuenta);assert.equal(p(r).pendiente,true);
  assert.equal(p(r).saldoContableBs,0);assert.equal(p(r).saldoContableUsd,-31.75);
  if(sillaca){assert.equal(p(r).tipo,'ACTIVO FIJO');assert.equal(p(r).contrapartida,AMORT);}
  await assert.rejects(tx(t=>A.generarSemanaAmortizacion(t,id,a,per)),/incidencias/);
  const autoriza=(extra:any={})=>tx(t=>A.guardarAjusteResidualBs(t,id,a,per,{clave,huella:aj.huella,nota:'Diferencia verificada',confirmar:true,confirmarPlan:true,...extra}));
  await assert.rejects(autoriza({huella:'incorrecta'}),/cambió/);
  await assert.rejects(autoriza({confirmar:false}),/Confirme el ajuste/);
  await assert.rejects(autoriza({confirmarPlan:false}),/existe en SFL/);
  r=await autoriza();assert.equal(p(r).pendiente,false);assert.equal(p(r).propuestoBs,0);assert.equal(p(r).propuestoUsd,-31.75);
  assert.equal(r.cuadre.total.proyectadoBs,0);assert.equal(r.cuadre.total.proyectadoUsd,0);
  assert.equal(r.cuadre.cuentas.find(v=>v.cuenta===cuenta)?.propuestoUsd,-31.75);
  assert.deepEqual(r.lineas.map(l=>[l.cuenta,l.cc,l.debeBs,l.debeUsd,l.haberBs,l.haberUsd]),[[cuenta,NEUTRO,0,31.75,0,0],[AJ,cc,0,0,0,31.75]]);
  const aux=await A.exportarCargadorAmortizacion(q,id,a,per,true);const auxw=new ExcelJS.Workbook();await auxw.xlsx.load(Buffer.from(aux.base64,'base64') as any);
  assert.equal(auxw.getWorksheet('Ajustes residuales USD')?.getCell('G2').value,31.75);
  assert.equal(auxw.getWorksheet('Ajustes residuales Bs'),undefined);
  const propuesta=auxw.getWorksheet('Por registrar')!;
  assert.equal(propuesta.getCell('C5').value,'AJUSTE AUTORIZADO');
  assert.equal(propuesta.getCell('G5').value,null);
  assert.equal(propuesta.getCell('H5').value,null);
  assert.equal(propuesta.getCell('I5').value,-31.75);
  assert.equal(propuesta.getCell('I6').value,0);
  assert.equal(propuesta.getCell('I7').value,-31.75);
  assert.equal(propuesta.getCell('I8').value,-31.75);
  let env=await tx(t=>A.generarSemanaAmortizacion(t,id,a,per));
  const w=new ExcelJS.Workbook();await w.xlsx.load(Buffer.from(env.base64,'base64') as any);
  const s=w.getWorksheet('CARGADO')!;
  assert.equal(s.rowCount,3);assert.equal(s.getCell('E2').value,cuenta);assert.equal(s.getCell('H2').value,0);assert.equal(s.getCell('I2').value,31.75);
  assert.equal(s.getCell('E3').value,AJ);assert.equal(s.getCell('J3').value,0);assert.equal(s.getCell('K3').value,31.75);
  await assert.rejects(tx(t=>A.generarSemanaAmortizacion(t,id,a,per)),/pendiente/);
  await tx(t=>A.confirmarSemanaAmortizacion(t,id,a,env.id,'ANULADO'));
  assert.equal(p(await A.leerProcesoAmortizacion(q,id,a,per)).ajusteResidual.autorizado,true);
  env=await tx(t=>A.generarSemanaAmortizacion(t,id,a,per));
  await tx(t=>A.confirmarSemanaAmortizacion(t,id,a,env.id,'CONFIRMADO'));
  const confirmado=await A.leerProcesoAmortizacion(q,id,a,per);
  assert.equal(p(confirmado).ajusteResidual,undefined);assert.equal(p(confirmado).pendiente,false,JSON.stringify(p(confirmado)));
  assert.equal(confirmado.totals.saldoContableUsd,0);assert.equal(confirmado.lineas.length,0);
  const [h]=await q('SELECT datos FROM amortizaciones_envios WHERE id=$1',[env.id]);assert.equal(h.datos.registros[0].cuenta,cuenta);assert.equal(h.datos.registros[0].debUsd,31.75);assert.equal(h.datos.registros[0].creUsd,0);
  const actual=[...rows,['2026-12-21',cuenta,'CG90001','FACA007307',s.getCell('G2').value,'J298390336',0,0,31.75,0]];
  const re=await proc(actual,{asiento:'CG90002'});assert.equal(re.totals.saldoContableUsd,0);assert.equal(re.cuadre.cuentas.find(v=>v.cuenta===cuenta)?.confirmadosUsd,0);assert.equal(re.lineas.length,0);
  const sinMayor=await proc(rows,{asiento:'CG90003'});assert.equal(sinMayor.totals.saldoContableUsd,0);assert.equal(sinMayor.cuadre.cuentas.find(v=>v.cuenta===cuenta)?.confirmadosUsd,31.75);assert.equal(sinMayor.lineas.length,0);
  // Isolated alternate positive residual, no confirmed history.
  const wb=new ExcelJS.Workbook();await wb.xlsx.load(Buffer.from(await mayor(rows),'base64') as any);
  const movs=A.leerMayor(wb,per,'2026-07',true).movs;
  const positive=movs.map(v=>v.creUsd>0?{...v,creUsd:v.creUsd*(180/218)}:v);
  const entrada={periodo:per,fecha:input.fecha,asiento:'CG99998',desde:'2026-07',posteriores:0,semanal:{semana:3,origen:'Prueba',historialVerificado:true,baseMayorVerificada:true},movs:positive};
  const ds=sillaca?[]:[{clave,nit:'J298390336',proveedor:'PRUEBA',referencia:'PRUEBA SERVICIO',tipo:'GASTO',cuenta:GASTO,cc:CC,contrapartida:AMORT,inicio:'2026-08',meses:1}];
  const m={empresa,cuentas:new Map([[PREP,''],[AMORT,''],[GASTO,''],[AJ,'']]),centros:new Set([CC]),perfiles:new Map(),terceros:new Map(),reglas:sillaca?REGLAS_AMORT.SILLACA:[]};
  const pos=A.calcularAmortizacion(entrada,ds,m);assert.equal(p(pos).ajusteResidual?.saldo,6.25,JSON.stringify(p(pos)));
  const auth=A.calcularAmortizacion({...entrada,residuales:[{clave,huella:p(pos).ajusteResidual.huella,nota:'Prueba',usuario:a.email,fecha:'2026-12-21'}]},ds,m);
  assert.deepEqual(auth.lineas.map(l=>[l.cuenta,l.debeUsd,l.haberUsd]),[[cuenta,0,6.25],[AJ,6.25,0]]);
  assert.equal(auth.totals.saldoProyectadoUsd,0);
  const ambiguo=A.calcularAmortizacion({...entrada,movs:positive.map(v=>v.debBs>0?{...v,debBs:v.debBs+1}:v)},ds,m);assert.equal(p(ambiguo).ajusteResidual,undefined);
  console.log(empresa+': USD -31,75 / +6,25, cuenta real '+cuenta+', autorización, Excel SFL, anulación, confirmación y no duplicación OK');
 }
 await pg.close();
}
main().catch(e=>{console.error(e);process.exitCode=1});
