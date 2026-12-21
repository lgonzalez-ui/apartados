/** Regresión de ExcelJS 4.4.0: una tabla con relación absoluta /xl/tables/table1.xml.
 * Opcional: directorio de archivos reales IMPORTABLE.xlsx y catálogo FEBECA.
 * npm run test:catalogo-importacion -- /ruta/catalogos "/ruta/FEBECA.xlsx"
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {PGlite} from '@electric-sql/pglite';
import type {Q} from '../lib/db';
import * as AM from '../lib/amortizaciones';

const a={conta:true,areas:[],email:'prueba@example.test'};
const header=['CLAVE','NIT','TIPO','CUENTA DESTINO','CENTRO DE COSTOS','CONTRAPARTIDA','INICIO','MESES A AMORTIZAR','REFERENCIA','NOMBRE DE NIT'];
async function fixture():Promise<Buffer>{
 const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('AMORTIZACION BS');
 ws.addTable({name:'CatalogoTest',ref:'A1',columns:header.map(name=>({name})),rows:[['00123|J123','J123','GASTO','7.1.3.24.1.001','00.00.000.00','1.2.1.01.2.006','2026-12',3,'Servicio de prueba','Proveedor de prueba']]});
 wb.addWorksheet('LEEME').getCell('A1').value='CATALOGO DE AMORTIZACIONES - BEVAL';
 const zip=await JSZip.loadAsync(await wb.xlsx.writeBuffer());
 const nombre='xl/worksheets/_rels/sheet1.xml.rels';
 const xml=await zip.file(nombre)!.async('string');
 assert.match(xml,/Target="\.\.\/tables\/table1\.xml"/);
 zip.file(nombre,xml.replace('Target="../tables/table1.xml"','Target="/xl/tables/table1.xml"'));
 return zip.generateAsync({type:'nodebuffer'});
}
async function main(){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'amort-catalogo-'));
 let pg=new PGlite(tmp);
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 const ids=new Map<string,number>();
 const datos=new Map<string,{data:string,total:number}>();
 const [dir,feb]=process.argv.slice(2);
 const casos=dir ? [['BEVAL',5],['SILLACA',9],['PRISMA',8]] as const : [['BEVAL',1]] as const;
 try{
  await pg.exec(fs.readFileSync('db/schema.sql','utf8'));
  for(const e of ['BEVAL','SILLACA','PRISMA','FEBECA']){
   ids.set(e,Number((await q('INSERT INTO empresas(codigo,prefijo) VALUES($1,$2) RETURNING id',[e,e.slice(0,3)]))[0].id));
  }
  for(const [empresa,total] of casos){
   const bytes=dir?fs.readFileSync(path.join(dir,'CATALOGO_AMORTIZACIONES_'+empresa+'_IMPORTABLE.xlsx')):await fixture();
   const original=new ExcelJS.Workbook();
   await assert.rejects(original.xlsx.load(bytes as any),/Cannot read properties of undefined \(reading 'name'\)/);
   const data=bytes.toString('base64'),id=ids.get(empresa)!;
   datos.set(empresa,{data,total});
   const previa=await AM.previaCatalogoAmortizacion(q,id,a,data);
   assert.equal(previa.total,total);assert.equal((await AM.leerCatalogoAmortizacion(q,id,a)).total,0);
   await assert.rejects(tx(t=>AM.importarCatalogoAmortizacion(t,ids.get('FEBECA')!,a,data)),/no a FEBECA/);
   await assert.rejects(tx(t=>AM.importarCatalogoAmortizacion(t,id,{...a,conta:false},data)),/Solo Contabilidad/);
   const recibo=await tx(t=>AM.importarCatalogoAmortizacion(t,id,a,data));
   assert.equal(recibo.total,total);assert.equal(recibo.faltantes.length,0);
   const guardado=await AM.leerCatalogoAmortizacion(q,id,a);
   const fields=(d:any)=>[d.clave,d.nit,d.proveedor,d.referencia,d.tipo,d.cuenta,d.cc,d.contrapartida,d.inicio,d.meses];
   assert.deepEqual(guardado.documentos.map(fields),previa.documentos.map(fields));
   const d=guardado.documentos[0];
   await q("UPDATE amortizaciones_documentos SET fuente='REVISION CONTABILIDAD PRUEBA', meses=17 WHERE empresa_id=$1 AND clave=$2",[id,d.clave]);
   await tx(t=>AM.importarCatalogoAmortizacion(t,id,a,data));
   const r=await AM.leerCatalogoAmortizacion(q,id,a);assert.equal(r.total,total);assert.equal(r.documentos.find(x=>x.clave===d.clave)?.meses,17);
   console.log(empresa+': error reproducido / previa '+total+' / guardado '+total+' / reimportación sin duplicados / revisión manual conservada');
  }
  if(feb){
   const data=fs.readFileSync(feb).toString('base64'),id=ids.get('FEBECA')!;
   const p=await AM.previaCatalogoAmortizacion(q,id,a,data);
   const r=await tx(t=>AM.importarCatalogoAmortizacion(t,id,a,data));
   assert.equal(r.total,p.total);datos.set('FEBECA',{data,total:p.total});
   console.log('FEBECA: catálogo previo compatible; '+r.total+' documentos');
  }
  // Reiniciar PostgreSQL local y releer: no basta con una respuesta en memoria.
  await pg.close();pg=new PGlite(tmp);
  for(const [empresa,{total}] of datos)assert.equal((await AM.leerCatalogoAmortizacion(q,ids.get(empresa)!,a)).total,total);
  assert.equal((await q('SELECT count(*)::int n FROM amortizaciones_procesos'))[0].n,0);
  console.log('OK: persistencia después de cerrar/reabrir la base, aislamiento por casa, sin crear procesos ni asientos.');
 }finally{await pg.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
