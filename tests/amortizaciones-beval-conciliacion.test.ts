import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import * as A from '../lib/amortizaciones';
import type {Q} from '../lib/db';
const P='1.2.1.01.1.006',B='1.2.1.01.2.006',G='7.1.3.11.3.002',CC='01.01.080.01',per='2026-12',a={conta:true,areas:[],email:'pruebas@example.test'};
const [file,aux]=process.argv.slice(2);
type V=ReturnType<typeof A.leerMayor>['movs'][number];
const num=(x:any)=>Number(x||0),str=(x:any)=>String(x||''),round=(x:number)=>Math.round(x*100)/100||0;
const row=(clave:string,ref:string,fuente:string,nit:string,fecha:string,cuenta:string,debBs:number,creBs:number,debUsd:number,creUsd:number,asiento:string)=>({clave,ref,fuente,nit,fecha,periodo:fecha.slice(0,7),cuenta,debBs,creBs,debUsd,creUsd,asiento});
async function main(){
 const ds:any[]=[],base:V[]=[],hist:any[]=[],real:V[]=[];
 const ref='DIESELECTRIC F/573 MTTO. PLANTA ELÉCTRICA',c573='573|J408081997';
 if(file&&aux){
  const w=new ExcelJS.Workbook(),x=new ExcelJS.Workbook();await w.xlsx.load(fs.readFileSync(file) as any);await x.xlsx.load(fs.readFileSync(aux) as any);
  real.push(...A.leerMayor(w,per,per,true,false,true).movs);
  const sh=x.getWorksheet('Auxiliar')!,prevBs=new Map<string,number>(),prevUsd=new Map<string,number>();
  x.getWorksheet('Auxiliar Bs')!.eachRow((r,i)=>{if(i>=5)prevBs.set(str(r.getCell(1).value),num(r.getCell(6).value));});
  x.getWorksheet('Auxiliar USD')!.eachRow((r,i)=>{if(i>=5)prevUsd.set(str(r.getCell(1).value),num(r.getCell(6).value));});
  const tok=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  const d=(s:string)=>tok(s).replace(/^(FACVAL|FACA|FACB|FAC|OC)(?=\d)/,'').replace(/^0+(?=\d)/,'');
  const cols=sh.getRows(2,sh.rowCount-1)!;
  for(const v of real){
   let candidates=cols.filter(r=>str(r.getCell(4).value)===v.nit&&d(str(r.getCell(3).value))===d(v.fuente));
   if(candidates.length>1)candidates=candidates.filter(r=>tok(A.referenciaAsientoAmortizacion(str(r.getCell(5).value),per))===tok(A.referenciaAsientoAmortizacion(v.ref,per))&&!str(r.getCell(1).value).endsWith('DIC26|ND'));
   assert.equal(candidates.length,1,JSON.stringify([v,candidates.map(r=>r.values)]));
   const r=candidates[0],key=str(r.getCell(1).value),ref0=str(r.getCell(5).value),fecha=str(r.getCell(2).value),cuenta=str(r.getCell(7).value),contra=str(r.getCell(9).value),refA=key===c573?ref:ref0;
   const clasif={clave:key,nit:v.nit,proveedor:'',referencia:refA,tipo:str(r.getCell(6).value),cuenta,cc:str(r.getCell(8).value)||CC,contrapartida:contra,inicio:str(r.getCell(10).value),meses:num(r.getCell(11).value)};
   ds.push(clasif);
   if(key===c573){
    base.push(row(key,ref,v.fuente,v.nit,'2026-07-30',P,621473.2025,0,736.3534,0,'CG3087'));
    base.push(row(key,ref,v.fuente,v.nit,'2026-08-27',B,0,310753.3475,0,368.1766,'CG3125'));
    base.push(row(key,ref,v.fuente,v.nit,'2026-09-28',B,0,310753.3475,0,368.1766,'CG3467'));
   }else{
    const cb=num(r.getCell(12).value),cu=num(r.getCell(13).value),pb=prevBs.get(key)||0,pu=prevUsd.get(key)||0;
    base.push(row(key,refA,v.fuente,v.nit,fecha,P,cb,0,cu,0,'CP'+(ds.length+60000)));
    if(cb-pb||cu-pu)base.push(row(key,refA,v.fuente,v.nit,'2026-11-30',contra,0,cb-pb,0,cu-pu,'CG'+(ds.length+70000)));
   }
   // Historical numbers not provided by Neon; reconstruct exactly from the
   // actual report and the auxiliary evidence, using a distinct internal ID.
   hist.push({...v,clave:key,asiento:'CG90000001',cuenta:key===c573?B:v.cuenta,ref:key===c573?v.ref:refA,envioId:1,...(key===c573?{ajusteResidual:true}:{})});
  }
 }else{
  const v=(k:string,r:string,f:string,n:string,dt:string,c:string,db:number,cr:number,du:number,cu:number,nro:string)=>row(k,r,f,n,dt,c,db,cr,du,cu,nro);
  base.push(v(c573,ref,'FAC0000573','J408081997','2026-07-30',P,621473.2025,0,736.3534,0,'CG3087'),v(c573,ref,'FAC0000573','J408081997','2026-08-27',B,0,310753.3475,0,368.1766,'CG3125'),v(c573,ref,'FAC0000573','J408081997','2026-09-28',B,0,310753.3475,0,368.1766,'CG3467'));
  const k='REF|PLZAHCMYPRESTAMONOCOBRADADIC26JUN27|ND',rf='PLZA HCM Y PRESTAMO NO COBRADA DIC.26/JUN.27';
  base.push(v(k,rf,'PLZA HCM Y PRESTAMO NO COBRADA','ND','2026-11-30',P,1719608.03,0,1851.92,0,'CG8000'));
  ds.push({clave:c573,nit:'J408081997',referencia:ref,tipo:'GASTO',cuenta:G,cc:CC,contrapartida:B,inicio:'2026-08',meses:2},{clave:k,nit:'ND',referencia:rf,tipo:'GASTO',cuenta:G,cc:CC,contrapartida:B,inicio:per,meses:7});
  real.push(v(c573,ref+' DIC.26 (AJUSTE RESIDUAL BS)','FAC0000573','J408081997','2026-12-21',P,33.49,0,0,0,'CG00003981'),v(k,'PLZA HCM Y PRESTAMO NO COBRADA DIC.26','PLZA HCM Y PRESTAMO NO COBRADA','ND','2026-12-21',B,0,184243.72,0,198.42,'CG00003981'));
  hist.push({...real[0],clave:c573,ajusteResidual:true,cuenta:B,asiento:'CG90000001',envioId:1},{...real[1],clave:k,ref:rf,asiento:'CG90000001',envioId:1});
 }
 const cuentas=new Set([P,B,G,...ds.map(x=>x.cuenta)]),centros=new Set([CC,...ds.map(x=>x.cc)]);
 const m={empresa:'BEVAL',cuentas:new Map([...cuentas].map(c=>[c,c])),centros,perfiles:new Map(),terceros:new Map()};
 const entrada={movs:[...base,...real],periodo:per,desde:'2026-07',fecha:'2026-12-31',asiento:'CG4000',posteriores:0,semanal:{semana:4,origen:'Prueba',alcance:'mes' as const,historialVerificado:true,baseMayorVerificada:true}};
 const r=A.calcularAmortizacion({...entrada,registros:hist},ds,m);
 assert.equal(r.conciliaciones.length,1,JSON.stringify(r.partidas.map(p=>[p.clave,p.saldoContableBs,p.motivo])));
 assert.equal(r.conciliaciones[0].completo,true);assert.equal(r.conciliaciones[0].traslados?.length,1);
 assert.equal(r.conciliaciones[0].traslados?.[0].bs,33.49);
 assert.equal(r.cuadre.total.confirmadosBs,0);assert.equal(r.cuadre.total.confirmadosUsd,0);assert.equal(r.cuadre.diferenciaBs,0);assert.equal(r.cuadre.diferenciaUsd,0);
 const p=r.partidas.find(v=>v.clave===c573)!;assert.equal(round(p.saldoContableBs),0);assert.equal(p.pendiente,false);assert.equal(p.ajusteResidual,undefined);assert.equal(p.cargosBs,621473.2);assert.equal(p.propuestoBs,0);
 assert.ok(!r.partidas.some(v=>v.clave==='REF|PLZAHCMYPRESTAMONOCOBRADADIC26|ND'));
 const sim=A.calcularAmortizacion({...entrada,registros:hist.map(h=>({...h,conciliacionCompleta:r.conciliaciones[0]}))},ds,m);assert.equal(sim.conciliaciones.length,0);assert.equal(sim.totals.saldoContableBs,r.totals.saldoContableBs);
 const changed=real.map((v,i)=>i===real.length-1?{...v,creUsd:v.creUsd+.02}:v);
 assert.equal(A.calcularAmortizacion({...entrada,movs:[...base,...changed],registros:hist},ds,m).conciliaciones.filter(x=>x.completo).length,0);
 console.log('BEVAL '+(file?'24 líneas reales, apertura reconstruida del auxiliar':'sintético')+':',JSON.stringify({documentos:r.conciliaciones[0].documentos,bs:r.conciliaciones[0].bs,usd:r.conciliaciones[0].usd,residual:p.saldoContableBs,pendientes:r.pendientes,saldos:r.cuadre.total,propuesto:r.totals.propuestoBs}));
 // Persistence, recalculation and audit evidence of account change.
 if(!file){
  const pg=new PGlite();try{
   await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
   const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
   const [e]=await q("INSERT INTO empresas(codigo,prefijo) VALUES('BEVAL','BEV') RETURNING id"),id=Number(e.id);
   for(const c of cuentas)await q('INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,$2,$2) ON CONFLICT DO NOTHING',[id,c]);
   for(const cc of centros)await q('INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,cc]);
   for(const d of ds)await q("INSERT INTO amortizaciones_documentos(empresa_id,clave,nit,proveedor,referencia,tipo,cuenta,cc,contrapartida,inicio,meses,fuente) VALUES($1,$2,$3,'Prueba',$4,$5,$6,$7,$8,$9,$10,'REVISION CONTABILIDAD')",[id,d.clave,d.nit,d.referencia,d.tipo,d.cuenta,d.cc,d.contrapartida,d.inicio,d.meses]);
   const [env]=await q("INSERT INTO amortizaciones_envios(empresa_id,periodo,fecha,asiento,semana,estado,datos,creado_por) VALUES($1,$2,'2026-12-21','CG90000001',3,'CONFIRMADO',$3::jsonb,$4) RETURNING id",[id,per,JSON.stringify({registros:hist.map(({envioId,...h})=>h),totals:{bs:r.conciliaciones[0].bs,usd:r.conciliaciones[0].usd}}),a.email]);
   await q("INSERT INTO amortizaciones_procesos(empresa_id,periodo,datos,actualizado_por) VALUES($1,$2,$3::jsonb,$4)",[id,per,JSON.stringify({version:6000,entrada,result:r}),a.email]);
   const rr=await tx(t=>A.recalcularAmortizacion(t,id,a,per));assert.equal(rr.conciliaciones.length,1);
   const conf=await tx(t=>A.confirmarConciliacionSfl(t,id,a,per,{huella:rr.conciliaciones[0].huella,confirmar:true}));assert.equal(conf.conciliaciones.length,0);assert.equal(conf.cuadre.total.confirmadosBs,0);assert.equal(conf.partidas.find(p=>p.clave===c573)!.pendiente,false);
   const [saved]=await q('SELECT datos FROM amortizaciones_envios WHERE id=$1',[env.id]);assert.equal(saved.datos.registros[0].cuenta,B);assert.equal(saved.datos.conciliacionesSfl[0].traslados[0].a,P);
   const again=await tx(t=>A.recalcularAmortizacion(t,id,a,per));assert.equal(again.conciliaciones.length,0);assert.equal(again.totals.saldoContableBs,conf.totals.saldoContableBs);
  }finally{await pg.close();}
 }
}
main().catch(e=>{console.error(e);process.exitCode=1});
