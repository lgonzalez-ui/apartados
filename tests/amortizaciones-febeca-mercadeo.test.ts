import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import {PGlite} from '@electric-sql/pglite';
import type {Q} from '../lib/db';
import * as AM from '../lib/amortizaciones';
const a={conta:true,areas:[],email:'pruebas@example.test'}, per='2026-12', key='CICOMP001414|J000033927', CC='01.01.080.01', CC2='01.01.089.01';
const PREP='1.2.1.01.1.006', AMORT='1.2.1.01.2.006';
async function main(){
 const [catalogo,mayor]=process.argv.slice(2); assert.ok(catalogo&&mayor);
 const pg=new PGlite();await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 const [e]=await q("INSERT INTO empresas(codigo,prefijo) VALUES('FEBECA','FEB') RETURNING id"),id=Number(e.id);
 for(const cc of ['00.00.000.00',CC,CC2,'01.01.082.01','01.01.086.01'])await q('INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2)',[id,cc]);
 await tx(t=>AM.importarCatalogoAmortizacion(t,id,a,fs.readFileSync(catalogo).toString('base64')));
 const inicial=await AM.leerCatalogoAmortizacion(q,id,a);
 const raw=fs.readFileSync(mayor).toString('base64');
 const procesar=(asiento:string,fecha='2026-12-21',data=raw)=>tx(t=>AM.procesarAmortizacion(t,id,a,{periodo:fecha.slice(0,7),fecha,asiento,mayor:data,semanal:true,alcanceMayor:'ejercicio'}));
 const antes=await procesar('CG99001');assert.equal(antes.cuadre.diferenciaBs,0);assert.equal(antes.cuadre.diferenciaUsd,0);
 const h=inicial.reglas.find(r=>r.febecaModo==='historico'&&r.tipo==='GASTO'&&r.documentosCount>1&&r.cc!==CC2&&antes.partidas.filter(p=>Object.hasOwn(r.documentos,p.clave)).length>1)!;assert.ok(h);
 const claves=new Set(Object.keys(h.documentos));const fuente=await q('SELECT * FROM amortizaciones_documentos WHERE empresa_id=$1 ORDER BY clave',[id]);
 await assert.rejects(tx(t=>AM.guardarReglaAmortizacion(t,id,a,h.id,{...h,cc:'99.99.999.99'})),/Centro/);
 await tx(t=>AM.guardarReglaAmortizacion(t,id,a,h.id,{...h,cc:CC2}));
 const despues=await tx(t=>AM.recalcularAmortizacion(t,id,a,per));
 const afectados=despues.partidas.filter(p=>claves.has(p.clave));assert.ok(afectados.length>1);for(const p of afectados){assert.equal(p.cc,CC2);assert.equal(p.inicio,antes.partidas.find(x=>x.clave===p.clave)?.inicio);assert.equal(p.meses,antes.partidas.find(x=>x.clave===p.clave)?.meses);}
 assert.deepEqual(await q('SELECT * FROM amortizaciones_documentos WHERE empresa_id=$1 ORDER BY clave',[id]),fuente);
 assert.equal(despues.totals.saldoContableBs,antes.totals.saldoContableBs);assert.equal(despues.totals.saldoContableUsd,antes.totals.saldoContableUsd);
 // Distinct account and explicit term update as one group; return to baseline before Mercadeo.
 const alternativa=inicial.plan.find(x=>x.cuenta.startsWith('7.')&&x.cuenta!==h.cuenta)!.cuenta;
 await tx(t=>AM.guardarReglaAmortizacion(t,id,a,h.id,{...h,cc:CC2,cuenta:alternativa,meses:6}));
 const cuenta=await tx(t=>AM.recalcularAmortizacion(t,id,a,per));
 assert.ok(cuenta.partidas.filter(p=>claves.has(p.clave)).every(p=>p.cuenta===alternativa&&p.meses===6));
 await tx(t=>AM.guardarReglaAmortizacion(t,id,a,h.id,{...h,cc:CC2}));

 // Disable without reclassifying; re-enable and restore original CC.
 await tx(t=>AM.guardarReglaAmortizacion(t,id,a,h.id,{...h,cc:CC2,activo:false}));
 const off=await tx(t=>AM.recalcularAmortizacion(t,id,a,per));assert.ok(off.partidas.filter(p=>claves.has(p.clave)).every(p=>!p.propuestoBs&&!p.propuestoUsd));
 await tx(t=>AM.guardarReglaAmortizacion(t,id,a,h.id,h));
 const r=await tx(t=>AM.recalcularAmortizacion(t,id,a,per));
 const merc=(result:typeof r)=>{const p=result.partidas.find(p=>p.clave===key)!;assert.ok(p?.manualMercadeo);return p;};
 const p=merc(r);assert.ok(p.esperaMercadeo&&!p.propuestoBs&&!p.propuestoUsd);assert.ok(p.saldoContableBs>2000&&p.saldoContableUsd>2);
 const f={clave:key,cc:CC,nota:'Prueba: unidades vendidas, soporte simulado',bs:1000,usd:1};
 const manual=(v:any)=>tx(t=>AM.guardarMercadeoManual(t,id,a,per,v));
 await assert.rejects(manual({...f,bs:Math.round(p.saldoContableBs*100)/100+100}),/supera/);
 await assert.rejects(manual({...f,cc:'00.00.000.00'}),/perfil válido/);
 await assert.rejects(manual({...f,nota:''}),/soporte/);
 await assert.rejects(manual({...f,bs:-1}),/montos positivos/);
 await assert.rejects(manual({...f,usd:'1.001'}),/dos decimales/);
 const m=await manual(f);assert.equal(merc(m).propuestoBs,1000);assert.equal(merc(m).propuestoUsd,1);
 assert.equal(merc(await manual(f)).propuestoBs,1000);
 const s=await tx(t=>AM.generarSemanaAmortizacion(t,id,a,per,'mercadeo'));assert.match(s.nombre,/MERCADEO/);
 const [env]=await q('SELECT datos FROM amortizaciones_envios WHERE id=$1',[s.id]);
 assert.equal(env.datos.registros.length,1);assert.equal(env.datos.registros[0].clave,key);assert.equal(env.datos.totals.bs,1000);assert.equal(env.datos.totals.usd,1);
 assert.deepEqual(new Set(env.datos.lineas.map((l:any)=>l.cuenta)),new Set(['7.1.3.19.1.012',AMORT]));
 for(const k of ['Bs','Usd'])assert.equal(env.datos.lineas.reduce((n:number,l:any)=>n+l['debe'+k]-l['haber'+k],0),0);
 await assert.rejects(manual({...f,bs:2000,usd:2}),/cargador pendiente/);
 await tx(t=>AM.confirmarSemanaAmortizacion(t,id,a,s.id,'CONFIRMADO'));
 const confirmado=await tx(t=>AM.recalcularAmortizacion(t,id,a,per));
 assert.equal(merc(confirmado).propuestoBs,0);assert.equal(merc(confirmado).propuestoUsd,0);
 assert.equal(merc(confirmado).amortizadoMesBs,1000);assert.equal(Math.round(merc(confirmado).saldoContableBs*100),Math.round((p.saldoContableBs-1000)*100));
 await assert.rejects(manual({...f,bs:999}),/menor/);
 assert.equal(merc(await manual(f)).propuestoBs,0);
 // Retomar otro asiento con mayor original: confirmación interna se reutiliza.
 const nuevo=await procesar('CG99002');assert.equal(merc(nuevo).propuestoBs,0);
 const mas=await manual({...f,bs:2000,usd:2});assert.equal(merc(mas).propuestoBs,1000);assert.equal(merc(mas).propuestoUsd,1);
 // Añadir al mayor real el crédito confirmado, tal como lo exportaría SFL.
 const wb=new ExcelJS.Workbook();await wb.xlsx.load(Buffer.from(raw,'base64') as any);
 const sh=wb.addWorksheet('Prueba crédito diciembre');
 sh.addRow(['Fecha','Cuenta Contable','Asiento','Fuente','Referencia','Nit','Débito VES','Crédito VES','Débito Dólar','Crédito Dólar']);
 const reg=env.datos.registros[0];sh.addRow([reg.fecha,reg.cuenta,reg.asiento,reg.fuente,env.datos.lineas.find((l:any)=>l.cuenta===AMORT).referencia,reg.nit,0,1000,0,1]);
 const conMayor=await procesar('CG99002','2026-12-21',Buffer.from(await wb.xlsx.writeBuffer()).toString('base64'));
 assert.equal(merc(conMayor).amortizadoMesBs,1000);assert.equal(merc(conMayor).propuestoBs,1000);assert.equal(conMayor.cuadre.diferenciaBs,0);
 const enero=await procesar('CG99003','2027-01-04',Buffer.from(await wb.xlsx.writeBuffer()).toString('base64'));
 assert.equal(merc(enero).propuestoBs,0);assert.equal(merc(enero).propuestoUsd,0);assert.ok(merc(enero).esperaMercadeo);
 console.log(JSON.stringify({reglas:inicial.reglas.length,grupo:h.nombre,afectados:afectados.length,saldoMercadeoBs:p.saldoContableBs,saldoMercadeoUsd:p.saldoContableUsd,manualBs:1000,manualUSD:1,duplicado:0,incrementoBs:1000,incrementoUSD:1,enero:0,cuadreBs:conMayor.cuadre.diferenciaBs,cuadreUsd:conMayor.cuadre.diferenciaUsd}));
 await pg.close();
}
main().catch(e=>{console.error(e);process.exitCode=1});
