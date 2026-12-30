import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import { PGlite } from '@electric-sql/pglite';
import type { Q } from '../lib/db';
import * as AM from '../lib/amortizaciones';
const PREP='1.2.1.01.1.006',AMORT='1.2.1.01.2.006',per='2026-12';
const a={conta:true,areas:[],email:'pruebas@example.test'};
const num=(x:any)=>Number(x||0),str=(x:any)=>String(x||''),round=(x:number)=>Math.round((x+Number.EPSILON)*100)/100;
const [auxFile,mayorFile]=process.argv.slice(2);
async function main(){
 const wb=new ExcelJS.Workbook(),mayor=new ExcelJS.Workbook();
 const abrir=async(w:ExcelJS.Workbook,path:string)=>w.xlsx.load(fs.readFileSync(path) as any);
 // Caso sintético reproducible sin datos privados; opcionalmente se usa
 // el auxiliar S3 real y el mayor de diciembre real aportados por Contabilidad.
 const rows:any[]=[];
 let actual:any[];
 if(auxFile&&mayorFile){
   await abrir(wb,auxFile);await abrir(mayor,mayorFile);
   const sh=wb.getWorksheet('Auxiliar')!;
   sh.eachRow((r,i)=>{if(i>1&&str(r.getCell(4).value)==='J003274445'&&num(r.getCell(18).value)>0&&str(r.getCell(9).value)===PREP)rows.push(r.values);});
   actual=AM.leerMayor(mayor,per,per,true).movs.filter(x=>x.asiento==='CG00004095');
   assert.equal(rows.length,26);assert.equal(actual.length,26);
 }else{
   const mk=(n:string,ref:string,c:string,cc:string,t:string,b:number,u:number,pb:number,pu:number)=>{const r:any[]=[];Object.assign(r,{1:n+'|J003274445'+(ref.includes('COMISION')?'|CTA:'+c:''),2:'2026-11-30',3:'FACA'+n,4:'J003274445',5:ref,6:t,7:c,8:cc,9:PREP,10:per,11:1,12:b,13:u,18:pb,19:pu,20:b,21:u});return r;};
   rows.push(mk('100','CESTATICKET F/100 BEE DIC.26','2.1.2.09.1.020','00.00.000.00','BEE (BONIFICACION ESPECIAL)',1200,12,1200,12));
   rows.push(mk('100','CESTATICKET F/100 BEE DIC.26 (COMISION)','7.1.3.22.1.003','01.01.080.01','GASTO',120,1.2,90,.9));
   actual=rows.map(r=>({asiento:'CG00004095',fecha:'2026-12-19',periodo:per,cuenta:PREP,fuente:r[3],nit:r[4],ref:AM.referenciaAsientoAmortizacion(r[5],per),debBs:0,debUsd:0,creBs:r[18],creUsd:r[19]}));
 }
 const cargos=rows.map(r=>({asiento:'CP'+str(r[3]).replace(/[^0-9]/g,''),fecha:str(r[2]),periodo:'2026-11',cuenta:PREP,fuente:str(r[3]),nit:str(r[4]),ref:str(r[5]),debBs:num(r[12]),debUsd:num(r[13]),creBs:0,creUsd:0}));
 const ds=rows.map(r=>({clave:str(r[1]),nit:str(r[4]),proveedor:'Proveedor',referencia:str(r[5]),tipo:str(r[6]),cuenta:str(r[7]),cc:str(r[8]),contrapartida:PREP,inicio:per,meses:1}));
 // Clave principal y sufijos del motor se conservan en el auxiliar.
 const registros=rows.map(r=>({clave:str(r[1]),asiento:'CG99999999',fecha:'2026-12-21',periodo:per,cuenta:PREP,fuente:str(r[3]),nit:str(r[4]),ref:str(r[5]),debBs:0,debUsd:0,creBs:num(r[18]),creUsd:num(r[19]),envioId:1}));
 const cfg={empresa:'FEBECA',cuentas:new Map([PREP,AMORT,...ds.map(x=>x.cuenta)].map(c=>[c,c])),centros:new Set(ds.map(x=>x.cc)),perfiles:new Map(),terceros:new Map()};
 const entrada={movs:[...cargos,...actual],periodo:per,desde:'2026-07',fecha:'2026-12-31',asiento:'CG00004110',posteriores:0,semanal:{semana:4,origen:'Caso de prueba',alcance:'ejercicio' as const,historialVerificado:true,baseMayorVerificada:true}};
 const r=AM.calcularAmortizacion({...entrada,registros},ds,cfg);
 assert.equal(r.conciliaciones.length,1,JSON.stringify(r.partidas.map(p=>[p.clave,p.motivo,p.saldoContableBs])));
 assert.equal(r.conciliaciones[0].sfl,'CG00004095');assert.equal(r.conciliaciones[0].documentos,rows.length);
 assert.equal(r.pendientes,0);
 assert.equal(r.cuadre.diferenciaBs,0);assert.equal(r.cuadre.diferenciaUsd,0);
 assert.equal(r.cuadre.total.confirmadosBs,0);assert.equal(r.cuadre.total.confirmadosUsd,0);
 const bs=round(cargos.reduce((n,x)=>n+x.debBs,0)-actual.reduce((n,x)=>n+x.creBs,0)),usd=round(cargos.reduce((n,x)=>n+x.debUsd,0)-actual.reduce((n,x)=>n+x.creUsd,0));
 assert.equal(r.totals.propuestoBs,bs);assert.equal(r.totals.propuestoUsd,usd);
 assert.ok(r.partidas.filter(x=>x.tipo!=='GASTO').every(x=>x.propuestoBs===0&&x.propuestoUsd===0));
 if(auxFile){assert.equal(r.conciliaciones[0].bs,95097219.21);assert.equal(r.conciliaciones[0].usd,87562.96);assert.equal(bs,223579.24);assert.equal(usd,205.82);}
 // No se concilia por total, por una sola moneda, ni por subconjunto.
 const diff=[...actual];diff[0]={...diff[0],creUsd:diff[0].creUsd+.02};
 assert.equal(AM.calcularAmortizacion({...entrada,movs:[...cargos,...diff],registros},ds,cfg).conciliaciones.length,0);
 assert.equal(AM.calcularAmortizacion({...entrada,movs:[...cargos,...actual.slice(1)],registros},ds,cfg).conciliaciones.length,0);
 assert.equal(AM.calcularAmortizacion({...entrada,movs:[...cargos,...actual,...actual.map(v=>({...v,asiento:'CG00004096'}))],registros},ds,cfg).conciliaciones.length,0);
 const mismo=AM.calcularAmortizacion({...entrada,movs:[...cargos,...actual.map(v=>({...v,asiento:'CG99999999'}))],registros},ds,cfg);
 assert.equal(mismo.conciliaciones.length,0);assert.equal(mismo.totals.propuestoBs,r.totals.propuestoBs);
 // Persistencia de la aprobación, idempotencia y guardas del servidor.
 const pg=new PGlite();await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 const [e]=await q("INSERT INTO empresas(codigo,prefijo) VALUES('FEBECA','FEB') RETURNING id");const id=Number(e.id);
 for(const cc of cfg.centros)await q("INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2)",[id,cc]);
 for(const c of cfg.cuentas.keys())await q("INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,$2,$2) ON CONFLICT DO NOTHING",[id,c]);
 for(const c of ds)await q("INSERT INTO amortizaciones_documentos(empresa_id,clave,nit,proveedor,referencia,tipo,cuenta,cc,contrapartida,inicio,meses,fuente) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'REVISION CONTABILIDAD')",[id,c.clave,c.nit,c.proveedor,c.referencia,c.tipo,c.cuenta,c.cc,c.contrapartida,c.inicio,c.meses]);
 await q("INSERT INTO amortizaciones_envios(empresa_id,periodo,fecha,asiento,semana,estado,datos,creado_por) VALUES($1,$2,'2026-12-21','CG99999999',3,'CONFIRMADO',$3::jsonb,$4)",[id,per,JSON.stringify({registros:registros.map(({envioId,...v})=>v),totals:{bs:0,usd:0}}),a.email]);
 await q("INSERT INTO amortizaciones_procesos(empresa_id,periodo,datos,actualizado_por) VALUES($1,$2,$3::jsonb,$4)",[id,per,JSON.stringify({version:6000,entrada,result:r}),a.email]);
 const previo=await tx(t=>AM.recalcularAmortizacion(t,id,a,per));assert.equal(previo.conciliaciones.length,1);
 await assert.rejects(tx(t=>AM.generarSemanaAmortizacion(t,id,a,per)),/Confirme las conciliaciones/);
 await assert.rejects(tx(t=>AM.confirmarConciliacionSfl(t,id,a,per,{huella:previo.conciliaciones[0].huella})),/Confirme/);
 const confirmado=await tx(t=>AM.confirmarConciliacionSfl(t,id,a,per,{huella:previo.conciliaciones[0].huella,confirmar:true}));
 assert.equal(confirmado.conciliaciones.length,0);assert.equal(confirmado.totals.propuestoBs,bs);assert.equal(confirmado.totals.propuestoUsd,usd);
 const again=await tx(t=>AM.recalcularAmortizacion(t,id,a,per));assert.equal(again.conciliaciones.length,0);assert.equal(again.totals.propuestoBs,bs);
 const archivo=await AM.exportarCargadorAmortizacion(q,id,a,per,true);
 const out=new ExcelJS.Workbook();await out.xlsx.load(Buffer.from(archivo.base64,'base64') as any);
 assert.equal(out.getWorksheet('Conciliación SFL')?.getCell('A2').value,'CONFIRMADA');
 assert.equal(out.getWorksheet('Conciliación SFL')?.getCell('C2').value,'CG00004095');
 const [guardado]=await q('SELECT datos FROM amortizaciones_envios WHERE empresa_id=$1',[id]);assert.equal(guardado.datos.conciliacionesSfl[0].sfl,'CG00004095');assert.equal(guardado.datos.registros[0].asiento,'CG99999999');
 await assert.rejects(tx(t=>AM.confirmarConciliacionSfl(t,id,a,per,{huella:previo.conciliaciones[0].huella,confirmar:true})),/coincidencia cambió/);
 console.log('Conciliación correcta',JSON.stringify({componentes:rows.length,bsDuplicado:r.conciliaciones[0].bs,usdDuplicado:r.conciliaciones[0].usd,bsS4:bs,usdS4:usd}));
 await pg.close();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
