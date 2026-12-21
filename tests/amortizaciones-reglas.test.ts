import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import type {Q} from '../lib/db';
import * as AM from '../lib/amortizaciones';
import {REGLAS_AMORT,PENDIENTES_AMORT} from '../lib/amortizaciones-reglas';
const a={conta:true,areas:[],email:'pruebas@example.test'}, PREP='1.2.1.01.1.006',AMORT='1.2.1.01.2.006';
const red=(x:number)=>Math.round(x*100)/100;
async function main(){
 const [cat,...files]=process.argv.slice(2);assert.equal(files.length,4);
 const pg=new PGlite();await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 const summary:any[]=[];
 for(const [i,empresa] of ['FEBECA','BEVAL','SILLACA','PRISMA'].entries()){
   const [ee]=await q('INSERT INTO empresas(codigo,prefijo) VALUES($1,$2) RETURNING id',[empresa,empresa.slice(0,3)]),id=Number(ee.id);
   const reglas=REGLAS_AMORT[empresa]||[];
   // Plan/CC de prueba: no se afirma que estén configurados en producción.
   for(const cuenta of new Set([PREP,AMORT,...reglas.flatMap(r=>[r.cuenta,r.contrapartida]).filter(Boolean)]))await q('INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,$2,$3)',[id,cuenta,'Cuenta de prueba']);
   for(const cc of ['00.00.000.00','01.01.080.01','01.01.089.01','01.01.082.01','01.01.086.01'])await q('INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2)',[id,cc]);
   if(empresa==='FEBECA')await tx(t=>AM.importarCatalogoAmortizacion(t,id,a,fs.readFileSync(cat).toString('base64')));
   const raw=fs.readFileSync(files[i]),w=new ExcelJS.Workbook();await w.xlsx.load(raw as any);
   const mv=AM.leerMayor(w,'2026-11','2026-07',true).movs;
   const net=(k:'Bs'|'Usd')=>red(mv.reduce((s,v)=>s+(k==='Bs'?v.debBs-v.creBs:v.debUsd-v.creUsd),0));
   const procesar=(per:string,fecha:string)=>tx(t=>AM.procesarAmortizacion(t,id,a,{periodo:per,fecha,asiento:'CG9900'+(per==='2026-11'?'1':'2'),mayor:raw.toString('base64'),semanal:true,alcanceMayor:'ejercicio'}));
   const nov=await procesar('2026-11','2026-11-30');
   const dec=await procesar('2026-12','2026-12-21');
   for(const r of [nov,dec]){
     for(const p of r.partidas.filter(p=>p.traspaso&&p.traspaso.estado!=='INTERNO')){assert.ok(!p.propuestoBs&&!p.propuestoUsd);assert.equal(p.pendiente,p.traspaso?.estado==='PENDIENTE');assert.ok(!r.lineas.some(l=>l.clave===p.clave));}
     if(empresa==='PRISMA'){const nord=r.partidas.find(p=>p.clave==='868|E851599364')!,kuentro=r.partidas.find(p=>p.clave==='662|J505859617')!;assert.equal(nord.traspaso?.estado,'PENDIENTE');assert.equal(red(nord.saldoContableBs),475114.62);assert.equal(red(nord.saldoContableUsd),615);assert.equal(kuentro.pendiente,true);assert.equal(red(kuentro.saldoContableBs),529179);assert.equal(red(kuentro.saldoContableUsd),529.18);}
     assert.equal(r.totals.saldoContableBs,net('Bs'));assert.equal(r.totals.saldoContableUsd,net('Usd'));assert.equal(r.cuadre.diferenciaBs,0);assert.equal(r.cuadre.diferenciaUsd,0);
     assert.ok(r.partidas.filter(p=>p.pendiente).every(p=>!p.propuestoBs&&!p.propuestoUsd));
     assert.ok(r.partidas.filter(p=>p.origen.startsWith('Regla aprobada')&&Math.abs(p.saldoContableBs)<=.01&&Math.abs(p.saldoContableUsd)<=.01).every(p=>!p.pendiente&&!p.propuestoBs&&!p.propuestoUsd));
     for(const k of PENDIENTES_AMORT[empresa]||[]){const p=r.partidas.find(p=>p.clave===k);assert.ok(p,k);assert.ok(!p.propuestoBs&&!p.propuestoUsd,k);assert.equal(p.clasificado,false,k);}
     for(const rule of reglas)for(const k of Object.keys(rule.documentos)){
       const p=r.partidas.find(p=>p.clave===k);assert.ok(p,empresa+' '+k);
       assert.ok(p.origen.startsWith('Regla aprobada'),empresa+' '+k+' '+p.origen);
       if(rule.tipo){assert.equal(p.tipo,rule.tipo,k);assert.equal(p.cuenta,rule.cuenta,k);}
       if(['TRANSITO','ACTIVO FIJO',''].includes(rule.tipo)||rule.documentos[k].revision)assert.ok(!p.propuestoBs&&!p.propuestoUsd,k);
     }
     for(const k of ['Bs','Usd'] as const){const sum=(c:'debe'|'haber')=>red(r.lineas.reduce((n,l)=>n+l[(c+k) as 'debeBs'],0));assert.equal(sum('debe'),sum('haber'));}
   }
   const init=await AM.leerCatalogoAmortizacion(q,id,a);if(empresa==='FEBECA')assert.ok(init.reglas.length>10);else assert.equal(init.reglas.length,reglas.length);
   if(empresa!=='FEBECA'){
     const rule=init.reglas.find(r=>r.id==='nomina_713221003')!;
     // Reglas con centros ausentes no generan gasto. Probar edición, recálculo
     // y que no altere los parámetros de otras empresas.
     assert.ok(rule);assert.ok(dec.partidas.filter(p=>p.cuenta===rule.cuenta&&p.origen.startsWith('Regla aprobada')).every(p=>!p.propuestoBs&&!p.propuestoUsd));
     await assert.rejects(tx(t=>AM.guardarReglaAmortizacion(t,id,a,rule.id,{...rule,cuenta:'7.1.3.22.1.002'})),/por línea original/);
     await assert.rejects(tx(t=>AM.guardarReglaAmortizacion(t,id,a,rule.id,{...rule,cc:'99.99.999.99'})),/Centro/);
     const saved=await tx(t=>AM.guardarReglaAmortizacion(t,id,a,rule.id,{...rule,cc:'01.01.080.01'}));
     assert.equal(saved.reglas.find(r=>r.id===rule.id)?.cc,'01.01.080.01');
     assert.equal((await q('SELECT count(*)::int AS n FROM amortizaciones_reglas WHERE empresa_id=$1',[id]))[0].n,1);
     const rec=await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-12'));assert.equal(rec.totals.saldoContableBs,dec.totals.saldoContableBs);
     assert.ok(rec.partidas.filter(p=>p.origen.startsWith('Regla aprobada')&&p.cuenta===rule.cuenta).every(p=>p.cc==='01.01.080.01'));
     const intel=init.reglas.find(r=>r.id==='intelix');
     if(intel){const p=dec.partidas.find(p=>Object.hasOwn(intel.documentos,p.clave))!;assert.ok(p.pendiente&&!p.propuestoBs&&!p.propuestoUsd);
       // The profile is made available in the test only (production requires real CC).
       await q("INSERT INTO distribuciones(empresa_id,codigo,cc,pct) VALUES($1,'DISTRIBUCION_INTELIX','01.01.089.01',0.12),($1,'DISTRIBUCION_INTELIX','01.01.080.01',0.88)",[id]);
       // May already be a configured mixed default; verify only if valid.
       const cp=await AM.leerCatalogoAmortizacion(q,id,a);assert.ok(cp.detallePerfiles.find(x=>x.codigo==='DISTRIBUCION_INTELIX')?.valida);
       const recIntel=await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-12'));
       const pi=recIntel.partidas.find(x=>x.clave===p.clave)!;
       assert.equal(pi.pendiente,false);assert.ok(pi.propuestoBs>0&&pi.propuestoUsd>0);
       assert.deepEqual(pi.distribucion?.map(d=>Math.round(d.pct)).sort((a,b)=>a-b),[12,88]);
       const deb=recIntel.lineas.filter(l=>l.clave===p.clave&&l.cuenta===intel.cuenta);
       assert.equal(red(deb.reduce((s,l)=>s+l.debeBs,0)),pi.propuestoBs);
       assert.equal(red(deb.reduce((s,l)=>s+l.debeUsd,0)),pi.propuestoUsd);
     }
     await tx(t=>AM.guardarReglaAmortizacion(t,id,a,rule.id,{...rule,activo:false}));
     const off=await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-12'));
     assert.ok(off.partidas.filter(p=>p.cuenta===rule.cuenta).every(p=>!p.propuestoBs&&!p.propuestoUsd));
   }
   summary.push({empresa,movimientos:mv.length,documentos:nov.partidas.length,reglas:reglas.length,documentosAprobados:reglas.reduce((n,r)=>n+Object.keys(r.documentos).length,0),traspasos:Object.fromEntries(['CERRADO','INTERNO','PENDIENTE'].map(e=>[e,nov.partidas.filter(p=>p.traspaso?.estado===e).length])),pendientesDecision:(PENDIENTES_AMORT[empresa]||[]).length,saldoBs:nov.totals.saldoContableBs,saldoUsd:nov.totals.saldoContableUsd,nov:{bs:nov.totals.propuestoBs,usd:nov.totals.propuestoUsd,pendientes:nov.pendientes},dec:{bs:dec.totals.propuestoBs,usd:dec.totals.propuestoUsd,pendientes:dec.pendientes},validaciones:dec.partidas.filter(p=>p.pendiente||p.esperaMercadeo||p.estado==='NO AMORTIZA'&&p.origen.startsWith('Regla aprobada')&&/verificar|falta identificar/i.test(p.motivo)).map(p=>({clave:p.clave,referencia:p.referencia,proveedor:p.proveedor,nit:p.nit,cuenta:p.cuenta,cc:p.cc,inicio:p.inicio,meses:p.meses,saldoBs:p.saldoContableBs,saldoUsd:p.saldoContableUsd,motivo:p.motivo,estado:p.estado,origen:p.origen}))});
   console.log(empresa,JSON.stringify({...summary.at(-1),validaciones:undefined}));
 }
 if(process.env.REPORTE_REGLAS)fs.writeFileSync(process.env.REPORTE_REGLAS,JSON.stringify(summary,null,2));
 await pg.close();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
