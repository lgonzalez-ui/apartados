import assert from 'node:assert/strict';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import { PGlite } from '@electric-sql/pglite';
import type { Q } from '../lib/db';
import * as AM from '../lib/amortizaciones';
import * as AJ from '../lib/ajustes';
import { contexto } from '../lib/servicio';
import { pesosRegla } from '../lib/motor';
const PREP='1.2.1.01.1.006', AMORT='1.2.1.01.2.006', GASTO='7.1.3.18.1.006';
const a={conta:true,areas:[],email:'pruebas@example.test'};
const b64=async(w:ExcelJS.Workbook)=>Buffer.from(await w.xlsx.writeBuffer()).toString('base64');
// Referencias del asiento: período de procesamiento, no de inicio del documento.
const ejemplos:[string,string][]=[
 ['INV.AC2020 LLC F/07085576 COMISION P/ COBRANZA S/F 1000-0027 OCT/MAY.26','INV.AC2020 LLC F/07085576 COMISION P/ COBRANZA S/F 1000-0027 DIC.26'],
 ['BECONSULT F/34448 SERV. DE TECNOLOGIA E INFRAESTRUCTURA DIC.26-FEB27','BECONSULT F/34448 SERV. DE TECNOLOGIA E INFRAESTRUCTURA DIC.26'],
 ['CESTATICKET F/4445424 BEE DIC.26 OLO (COMISION)','CESTATICKET F/4445424 BEE OLO (COMISION) DIC.26'],
 ['CESTATICKET F/4444513 BONO COMPLEMENTARIO DE UTILIDADES- DIC.26 (COMISION)','CESTATICKET F/4444513 BONO COMPLEMENTARIO DE UTILIDADES (COMISION) DIC.26'],
 ['ALQUILER - 15.NOV.26 AL 15.DIC.26','ALQUILER DIC.26'],
 ['COMBUSTIBLE PLACA A23AI6L SEM 30/11AL 11/12','COMBUSTIBLE PLACA A23AI6L DIC.26'],
 ['RECUPERACION GASTOS PRISMA AGO.26 (SEP/OCT.26)','RECUPERACION GASTOS PRISMA DIC.26'],
 ['SERVICIO NOV.26 MAR.27','SERVICIO DIC.26'],
 ['PAGO FACTURA 26-2582 S TRASPALETAS','PAGO FACTURA 26-2582 S TRASPALETAS DIC.26'],
 ['PWC REVISION DE EEFF AL 30.JUN.26','PWC REVISION DE EEFF AL 30.JUN.26 DIC.26'],
 ['COMPRA F/12-01-26 MODEL 22-850','COMPRA F/12-01-26 MODEL 22-850 DIC.26'],
 ['SERVICIO SIN PERIODO','SERVICIO SIN PERIODO DIC.26'],
];
for(const [ref,esperada] of ejemplos){
 assert.equal(AM.referenciaAsientoAmortizacion(ref,'2026-12'),esperada);
 assert.equal(AM.referenciaAsientoAmortizacion(esperada,'2026-12'),esperada);
}
assert.equal(AM.referenciaAsientoAmortizacion(ejemplos[0][0],'2027-01'),ejemplos[0][1].replace('DIC.26','ENE.27'));
async function main(){
 const pg=new PGlite();await pg.exec(fs.readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
 const q:Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
 const tx=<T>(f:(t:Q)=>Promise<T>)=>pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[]));
 const [e]=await q("INSERT INTO empresas(codigo,prefijo) VALUES('FEBECA','FEB') RETURNING id");const id=Number(e.id);
 const [e2]=await q("INSERT INTO empresas(codigo,prefijo) VALUES('BEVAL','BEV') RETURNING id");const id2=Number(e2.id);
 const [e3]=await q("INSERT INTO empresas(codigo,prefijo) VALUES('PRUEBA','PRU') RETURNING id");const sid=Number(e3.id);
 for (const c of ['00.00.000.00','01.01.080.01','01.01.089.01','01.01.082.01','01.01.086.01'])await q("INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2)",[id,c]);
 await q("INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,$2,'Descripción oficial preexistente')",[id,GASTO]);
 await q("INSERT INTO terceros(empresa_id,nit,razon_social) VALUES($1,'J000033870','Nombre oficial existente')",[id]);
 const realAux=process.argv[2],realMayor=process.argv[3];
 if(realAux&&realMayor){
  const file=fs.readFileSync(realAux).toString('base64'),mayor=fs.readFileSync(realMayor).toString('base64');
  const prev=await AM.previaCatalogoAmortizacion(q,id,a,file);
  assert.equal(prev.total,105);assert.equal(prev.proveedores.length,42);assert.equal(prev.cuentas.length,24);assert.deepEqual(prev.pendientesCentro,['DISTRIBUCION_INTELIX']);
  assert.equal((await AM.leerCatalogoAmortizacion(q,id,a)).total,0);
  await assert.rejects(AM.previaCatalogoAmortizacion(q,id2,a,file),/no a BEVAL/);
  await assert.rejects(AM.previaCatalogoAmortizacion(q,id,{...a,conta:false},file),/Solo Contabilidad/);
  const r=await tx(t=>AM.importarCatalogoAmortizacion(t,id,a,file));
  assert.equal(r.total,105);assert.equal(r.cuentas.length,24);assert.equal(r.cuentasFaltantes.length,0);
  assert.equal(r.cuentas.find(c=>c.cuenta===GASTO)?.descripcion,'Descripción oficial preexistente');
  assert.equal(r.proveedores.find(p=>p.nit==='J000033870')?.proveedor,'Nombre oficial existente');
  assert.equal(r.documentos.find(p=>p.clave==='34282|J000033870')?.cc,'DISTRIBUCION_INTELIX');
  assert.equal(r.documentos.find(p=>p.clave==='4404497|J003274445')?.tipo,'GASTO');
  assert.equal(r.documentos.find(p=>p.clave==='4404518|J003274445')?.tipo,'GASTO');
  await tx(t=>AM.importarCatalogoAmortizacion(t,id,a,file));
  assert.equal((await AM.leerCatalogoAmortizacion(q,id,a)).total,105);assert.equal((await AM.leerCatalogoAmortizacion(q,id2,a)).total,0);
  const res=await tx(t=>AM.procesarAmortizacion(t,id,a,{periodo:'2026-11',fecha:'2026-11-28',asiento:'CG00000001',mayor}));
  assert.equal(res.partidas.length,165);
  assert.equal(res.cruces.length,11);assert.ok(res.automaticos>=26);assert.equal(res.totals.propuestoBs,0);assert.equal(res.totals.propuestoUsd,0);
  
  assert.equal(res.clasificados,156);
  assert.equal(res.pendientes,9);assert.equal(res.enEspera,1);
  assert.equal(res.cruces.filter(c=>c.hacia==='883|J505843141').length,7);
  assert.ok(res.cruces.some(c=>c.desde==='CON000426|ND'&&c.hacia==='CICON000426|ND'));
  assert.ok(res.cruces.some(c=>c.desde==='3945|J304778597'&&c.hacia==='3945|J402783680'));
  assert.ok(res.cruces.some(c=>c.desde.startsWith('REF|INPROFUEGO')&&c.desde!==c.hacia));
  const linked=res.partidas.find(p=>p.clave==='6611|J304778597')!;
  assert.equal(linked.pendiente,false);assert.equal(linked.tipo,'ACTIVO FIJO');assert.equal(linked.propuestoBs,0);assert.equal(linked.cargosBs,4528466.16);assert.ok(linked.cruces[0].regla.includes('confirmado por Contabilidad'));
  const ccEdit={clave:linked.clave,tipo:linked.tipo,cuenta:linked.cuenta,cc:linked.cc,contrapartida:linked.contrapartida,inicio:linked.inicio,meses:linked.meses};
  await assert.rejects(tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,'2026-11',[{...ccEdit,tipo:'GASTO'}])),/confirmados como activo fijo/);
  assert.ok(res.cruces.every(c=>!res.partidas.some(p=>p.clave===c.desde)&&res.partidas.some(p=>p.clave===c.hacia)));
  const com=res.partidas.filter(p=>p.origen==='Regla Contabilidad CESTATICKET');
  assert.ok(com.length>=26);assert.equal(com.filter(p=>p.tipo==='GASTO'&&p.cuenta==='7.1.3.22.1.002').length,5);
  assert.equal(com.filter(p=>p.tipo==='GASTO'&&p.cuenta==='7.1.3.22.1.003').length,13);
  const veh=res.partidas.find(p=>p.clave==='4445369|J003274445')!;
  const gas=res.partidas.find(p=>p.clave==='424|J409976882')!;
  const herr=res.partidas.find(p=>p.clave==='CICOMP001414|J000033927')!;
  for(const p of [veh,gas]){assert.equal(p.cuenta,'7.1.3.35.1.001');assert.ok(p.pendiente);assert.equal(p.propuestoBs,0);assert.equal(p.propuestoUsd,0);}
  assert.equal(herr.cuenta,'7.1.3.19.1.012');assert.ok(herr.esperaMercadeo);assert.equal(herr.pendiente,false);assert.equal(herr.propuestoBs,0);assert.equal(herr.propuestoUsd,0);
  const miembro=['112868|J000701466','559|V006481996','560|V006481996','79450|J075037030'];
  for(const clave of miembro){const p=res.partidas.find(p=>p.clave===clave)!;assert.equal(p.cuenta,'7.1.3.24.1.001');assert.equal(p.pendiente,false);}
  for(const clave of ['13211303|J003439940','13551352|J003439940']){const p=res.partidas.find(p=>p.clave===clave)!;assert.equal(p.tipo,'TRANSITO');assert.equal(p.propuestoBs,0);assert.equal(p.pendiente,false);}
  const alquiler=res.partidas.find(p=>p.clave==='2572|J316639177')!;assert.equal(alquiler.meses,1);assert.equal(alquiler.inicio,'2026-12');assert.equal(alquiler.pendiente,false);
  assert.deepEqual(res.partidas.filter(p=>p.pendiente).map(p=>p.clave).sort(),['5188|J411134902','5210|J411134902','5225|J411134902','5242|J411134902','795|J314705849','802|J314705849','5098|J411134902',veh.clave,gas.clave].sort());
  assert.equal(res.lineas.some(l=>l.clave===herr.clave||l.clave===gas.clave||l.clave===veh.clave),false);
  const edit={clave:herr.clave,tipo:'GASTO',cuenta:herr.cuenta,cc:'01.01.080.01',contrapartida:AMORT,inicio:'2026-12',meses:1};
  await assert.rejects(tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,'2026-11',[edit])),/respuesta de Mercadeo/);
  await assert.rejects(tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,'2026-11',[{...edit,confirmarMercadeo:true,cc:'00.00.000.00'}])),/no neutra/);

  const mayorBook=new ExcelJS.Workbook();await mayorBook.xlsx.load(Buffer.from(mayor,'base64') as any);
  const movs=AM.leerMayor(mayorBook,'2026-11','2026-07').movs;
  for(const mon of ['Bs','Usd'] as const){
    const raw=movs.reduce((sum,v)=>sum+v['deb'+mon as 'debBs'|'debUsd']-v['cre'+mon as 'creBs'|'creUsd'],0);
    assert.ok(Math.abs(raw-res.totals['saldo'+mon]-res.totals['propuesto'+mon])<0.25,'Cuadre con mayor '+mon+': '+raw);
    assert.ok(Math.abs(res.lineas.reduce((sum,l)=>sum+l['debe'+mon as 'debeBs'|'debeUsd']-l['haber'+mon as 'haberBs'|'haberUsd'],0))<0.001);
  }
  assert.ok(res.noIdentificados>0);
  assert.ok(res.partidas.find(p=>p.clave==='34282|J000033870')?.clasificado);
  assert.ok(res.partidas.filter(p=>!p.clasificado).every(p=>p.propuestoBs===0&&p.propuestoUsd===0));
  assert.equal((await AM.leerProcesoAmortizacion(q,id,a,'2026-11')).partidas.length,res.partidas.length);
  assert.equal(await AM.leerProcesoAmortizacion(q,id2,a,'2026-11'),null);
  assert.ok(res.pendientes>0);
  await assert.rejects(AM.exportarCargadorAmortizacion(q,id,a,'2026-11'),/pendientes/);
  const aux=await AM.exportarCargadorAmortizacion(q,id,a,'2026-11',true);
  const out=new ExcelJS.Workbook();await out.xlsx.load(Buffer.from(aux.base64,'base64') as any);assert.deepEqual(out.worksheets.slice(0,4).map(s=>s.name),['Resumen','Auxiliar Bs','Auxiliar USD','Por revisar']);assert.equal(out.getWorksheet('Cuadre contable')!.getCell('F5').value,0);assert.equal(out.getWorksheet('Cruces')!.rowCount,12);assert.equal(out.getWorksheet('Auxiliar')!.rowCount,res.partidas.length+1);
  const confirmada=await tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,'2026-11',[ccEdit]));
  assert.equal(confirmada.partidas.find(p=>p.clave===linked.clave)?.pendiente,false);
  await tx(t=>AM.importarCatalogoAmortizacion(t,id,a,file));
  assert.equal((await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-11'))).partidas.find(p=>p.clave===linked.clave)?.pendiente,false);
  // El proceso anterior puede actualizarse sin subir nuevamente el mayor.
  await q("UPDATE amortizaciones_procesos SET datos=jsonb_set(datos,'{version}','5912'::jsonb) WHERE empresa_id=$1 AND periodo='2026-11'",[id]);
  assert.equal(await AM.leerProcesoAmortizacion(q,id,a,'2026-11'),null);
  const upgrade=await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-11'));assert.equal(upgrade.pendientes,9);
  const plan=await AM.leerCatalogoAmortizacion(q,id,a);
  for(const cuenta of ['7.1.3.35.1.001','7.1.3.19.1.012','7.1.3.24.1.001'])assert.ok(plan.plan.some(c=>c.cuenta===cuenta));
  assert.equal((await AM.leerCatalogoAmortizacion(q,id2,a)).plan.length,0);
  // Un cargo I.C.T. modificado no hereda esta aprobación excepcional.
  const ictMovs=movs.filter(v=>['CP00125197','CG00003952'].includes(v.asiento||'')&&v.fuente.includes('6611'));
  assert.equal(ictMovs.length,2);
  const masterICT={empresa:'FEBECA',cuentas:new Map(plan.plan.map(c=>[c.cuenta,c.descripcion])),centros:new Set(plan.centros),perfiles:new Map(),terceros:new Map()};
  const changed=ictMovs.map(v=>v.asiento==='CP00125197'?{...v,debBs:v.debBs+1}:v);
  const crit=AM.calcularAmortizacion({movs:changed,periodo:'2026-11',desde:'2026-07',asiento:'CG1',fecha:'2026-11-28',posteriores:0},plan.documentos,masterICT);
  assert.ok(crit.partidas.find(p=>p.clave===linked.clave)?.pendiente);
  // Perfil de prueba (no se guarda en el ZIP ni en producción).
  await q("INSERT INTO distribuciones(empresa_id,codigo,cc,pct) VALUES($1,'GASOIL','01.01.080.01',40)",[id]);
  const parcial=await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-11'));assert.ok(parcial.partidas.find(p=>p.clave===gas.clave)?.pendiente);
  await q("INSERT INTO distribuciones(empresa_id,codigo,cc,pct) VALUES($1,'GASOIL','01.01.089.01',60)",[id]);
  const distribuido=await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-11'));const fuel=distribuido.partidas.find(p=>p.clave===gas.clave)!;
  assert.equal(fuel.pendiente,true);assert.equal(fuel.revisionInicio,true);assert.equal(fuel.propuestoBs,0);assert.equal(fuel.propuestoUsd,0);
  const aprobada=await tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,'2026-11',[{clave:gas.clave,tipo:'GASTO',cuenta:gas.cuenta,cc:'GASOIL',contrapartida:gas.contrapartida,inicio:'2026-12',meses:1,confirmarPlazo:true}]));
  assert.equal(aprobada.partidas.find(p=>p.clave===gas.clave)?.pendiente,false);
  assert.equal(aprobada.partidas.find(p=>p.clave===gas.clave)?.propuestoBs,0);
  assert.equal(distribuido.partidas.find(p=>p.clave===herr.clave)?.propuestoBs,0);
  assert.equal(distribuido.partidas.find(p=>p.clave===veh.clave)?.pendiente,true);
  // El documento real de diciembre usa el mismo maestro que Apartados.
  const dec=await tx(t=>AM.procesarAmortizacion(t,id,a,{periodo:'2026-12',fecha:'2026-12-01',asiento:'CG00000002',mayor}));
  const fuelLines=dec.lineas.filter(l=>l.clave===gas.clave);assert.equal(fuelLines.length,3);assert.equal(fuelLines.filter(l=>l.debeBs).length,2);
  assert.equal(dec.partidas.find(p=>p.clave===gas.clave)?.propuestoBs,gas.saldoBs);
  // Diciembre: verificar cada componente desde el mayor sin usar los importes
  // de la clasificación agrupada antigua. Los 13 documentos tienen dos cargos.
  const facturasDic=['4444513','4444574','4444510','4444764','4444763','4444762','4445217','4445316','4445345','4445313','4445423','4445426','4445424'];
  const mDic=AM.leerMayor(mayorBook,'2026-12','2026-07').movs;
  const totNom:Record<string,{bs:number;usd:number}>={};
  for(const f of facturasDic){
    const principal=f.startsWith('44453')?'2.1.2.09.1.014':f.startsWith('44454')?'2.1.2.09.1.020':'2.1.2.09.1.006';
    const comision=principal==='2.1.2.09.1.014'?'7.1.3.22.1.002':'7.1.3.22.1.003';
    const ps=dec.partidas.filter(p=>p.fuente==='FACA'+f);
    assert.equal(ps.length,2,f);
    for(const cuenta of [principal,comision]){
      const esCom=cuenta===comision;
      const v=mDic.filter(v=>v.fuente==='FACA'+f&&/COMISION/i.test(v.ref)===esCom);
      assert.equal(v.length,1);
      const p=ps.find(p=>p.cuenta===cuenta)!;
      assert.equal(p.tipo==='GASTO',esCom);
      assert.equal(p.propuestoBs,Math.round(v[0].debBs*100)/100);
      assert.equal(p.propuestoUsd,Math.round(v[0].debUsd*100)/100);
      assert.equal(/COMISION/i.test(p.referencia),esCom);
      const ls=dec.lineas.filter(l=>l.clave===p.clave);
      assert.equal(ls.length,2);assert.equal(ls[0].cuenta,cuenta);assert.equal(ls[1].cuenta,PREP);
      assert.equal(ls[0].debeBs,p.propuestoBs);assert.equal(ls[0].debeUsd,p.propuestoUsd);
      assert.equal(ls[1].haberBs,p.propuestoBs);assert.equal(ls[1].haberUsd,p.propuestoUsd);
      const t=totNom[cuenta]||{bs:0,usd:0};t.bs+=p.propuestoBs;t.usd+=p.propuestoUsd;totNom[cuenta]=t;
    }
  }
  for(const mon of ['Bs','Usd'] as const){
    const raw=mDic.reduce((sum,v)=>sum+v['deb'+mon as 'debBs'|'debUsd']-v['cre'+mon as 'creBs'|'creUsd'],0);
    assert.ok(Math.abs(raw-dec.totals['saldo'+mon]-dec.totals['propuesto'+mon])<0.25);
  }
  console.log('DICIEMBRE NOMINA Y COMISION 13 facturas, 26 partidas:',JSON.stringify(totNom));
  const inv=dec.partidas.find(p=>p.clave==='7085576|E853416149')!;
  assert.match(inv.referencia,/OCT\/MAY\.26/);
  const invLines=dec.lineas.filter(l=>l.clave===inv.clave);
  assert.ok(invLines.length>=2);
  for(const l of invLines)assert.equal(l.referencia,ejemplos[0][1]);
  assert.ok(dec.lineas.every(l=>l.referencia.endsWith(' DIC.26')));
  assert.ok(res.lineas.every(l=>l.referencia.endsWith(' NOV.26')));
  console.log('FEBECA referencia INV.AC2020, débito y crédito:',invLines.map(l=>[l.cuenta,l.referencia,l.debeBs,l.haberBs]));
  const intelix=dec.partidas.find(p=>p.clave==='34448|J000033870')!;
  assert.ok(intelix?.pendiente);assert.equal(intelix.propuestoBs,0);
  // Centros/cantidades simulados exclusivamente en la base local de pruebas.
  await q("UPDATE centros_costo SET colaboradores=CASE cc WHEN '01.01.080.01' THEN 99 WHEN '01.01.089.01' THEN 10 WHEN '01.01.082.01' THEN 30 ELSE 0 END WHERE empresa_id=$1",[id]);
  await assert.rejects(tx(t=>AJ.guardarDistribucionMixta(t,id,a,'INTELIX',{cc:'00.00.000.00',pct:12},true)),/centro de costo fijo/);
  const mixtas=await tx(t=>AJ.guardarDistribucionMixta(t,id,a,'INTELIX',{cc:'01.01.080.01',pct:12},true));
  assert.deepEqual(mixtas.distribuciones.find(x=>x.codigo==='INTELIX')?.mixta,{cc:'01.01.080.01',pct:12});
  await assert.rejects(tx(t=>AJ.guardarDistribucionMixta(t,id,a,'INTELIX',{cc:'01.01.080.01',pct:12},true)),/Código en uso/);
  await assert.rejects(tx(t=>AJ.guardarDistribucion(t,id,a,'INTELIX',[{cc:'01.01.080.01',pct:100}])),/mixta/);
  await assert.rejects(tx(t=>AJ.guardarDistribucionMixta(t,id,{...a,conta:false},'OTRO',{cc:'01.01.080.01',pct:12},true)),/Solo Contabilidad/);
  const apart=pesosRegla(await contexto(q,id,false,true),{'Código distribución':'INTELIX'},2);
  assert.equal(apart.length,3);assert.equal(apart[0].pct,0.12);
  assert.equal((await AJ.leerDistribuciones(q,id2,a)).distribuciones.length,0);

  await q("UPDATE amortizaciones_procesos SET datos=jsonb_set(datos,'{version}','5916'::jsonb) WHERE empresa_id=$1 AND periodo='2026-12'",[id]);
  const decNew=await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-12'));
  const intel=decNew.partidas.find(p=>p.clave===intelix.clave)!;
  assert.equal(intel.cc,'INTELIX');assert.equal(intel.pendiente,false);assert.ok(intel.propuestoBs>0&&intel.propuestoUsd>0);
  const pesos=new Map(intel.distribucion!.map(x=>[x.cc,Math.round(x.pct*100)/100]));
  assert.equal(pesos.get('01.01.080.01'),12);assert.equal(pesos.get('01.01.089.01'),22);assert.equal(pesos.get('01.01.082.01'),66);
  assert.deepEqual(new Map(apart.map(x=>[x.cc,Math.round(x.pct*10000)/100])),pesos);

  const intelLines=decNew.lineas.filter(l=>l.clave===intel.clave);
  assert.equal(intelLines.length,4);
  assert.equal(intelLines.find(x=>x.cc==='01.01.080.01')?.debeBs,Math.round(intel.propuestoBs*12)/100);
  for(const m of ['Bs','Usd'] as const)assert.ok(Math.abs(intelLines.reduce((s,l)=>s+l['debe'+m as 'debeBs'|'debeUsd']-l['haber'+m as 'haberBs'|'haberUsd'],0))<0.001);
  const intelEdit={clave:intel.clave,tipo:intel.tipo,cuenta:intel.cuenta,cc:'INTELIX',contrapartida:intel.contrapartida,inicio:intel.inicio,meses:intel.meses};
  const decSaved=await tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,'2026-12',[intelEdit]));
  assert.equal(decSaved.partidas.find(p=>p.clave===intel.clave)?.cc,'INTELIX');
  assert.equal((await q('SELECT cc FROM amortizaciones_documentos WHERE empresa_id=$1 AND clave=$2',[id,intel.clave]))[0].cc,'INTELIX');
  await q("UPDATE centros_costo SET colaboradores=30 WHERE empresa_id=$1 AND cc='01.01.089.01'",[id]);
  const actual=await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-12'));
  const actualizado=actual.partidas.find(p=>p.clave===intel.clave)!;
  assert.ok(actualizado.distribucion!.some(x=>x.cc==='01.01.089.01'&&Math.abs(x.pct-44)<1e-8));assert.equal(actualizado.propuestoBs,intel.propuestoBs);
  await q("UPDATE centros_costo SET participa=false WHERE empresa_id=$1 AND cc IN ('01.01.089.01','01.01.082.01')",[id]);
  const bloqueado=await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-12'));
  assert.ok(bloqueado.partidas.find(p=>p.clave===intel.clave)?.pendiente);
  await q("UPDATE centros_costo SET participa=true WHERE empresa_id=$1",[id]);
  await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-12'));
  await assert.rejects(tx(t=>AJ.eliminarDistribucion(t,id,a,'INTELIX')),/Amortización/);
  console.log('FEBECA DICIEMBRE F/34448: perfil INTELIX, cuota Bs/USD, reparto y persistencia correctos',intel.propuestoBs,intel.propuestoUsd);
  // Solo tras autorización explícita, y con plazo/CC válidos, puede pasar de espera a gasto.
  const libre=await tx(t=>AM.guardarClasificacionAmortizacion(t,id,a,'2026-11',[{...edit,confirmarMercadeo:true}]));
  assert.equal(libre.enEspera,0);assert.equal(libre.partidas.find(p=>p.clave===herr.clave)?.propuestoBs,0);
  const herrDic=await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-12'));assert.equal(herrDic.partidas.find(p=>p.clave===herr.clave)?.propuestoBs,herr.saldoBs);
  await tx(t=>AM.importarCatalogoAmortizacion(t,id,a,file));
  assert.equal((await tx(t=>AM.recalcularAmortizacion(t,id,a,'2026-11'))).enEspera,0);
  console.log('V59.13: actualización de versión, I.C.T. alterado sin aprobación, combustible (40% bloqueado, 100% válido) y autorización HERRAGRO verificados en base de prueba.');
  console.log('PENDIENTES FEBECA:',res.partidas.filter(p=>p.pendiente).map(p=>[p.clave,p.motivo]).join(' | '));
  console.log('FEBECA REAL:',JSON.stringify({documentos:prev.total,nit:prev.proveedores.length,cuentas:prev.cuentas.length,gruposMayor:res.partidas.length,clasificados:res.clasificados,noIdentificados:res.noIdentificados,pendientes:res.pendientes,enEspera:res.enEspera,perfilPendiente:prev.pendientesCentro,automaticos:res.automaticos,cruces:res.cruces.length,totals:res.totals,warnings:res.warnings}));
 }
 // Reglas explícitas FEBECA: las comisiones tienen prioridad sobre conceptos de nómina.
 const rules=['7.1.3.22.1.002','7.1.3.22.1.003','2.1.2.09.1.014','2.1.2.09.1.020','2.1.2.09.1.006'];
 const refs=['COMISION TICKET DE ALIMENTACION','BEE COMISION','PAGO TICKET DE ALIMENTACION','BONO DE EMERGENCIA ECONOMICA','PAGO DE NOMINA','COMBUSTIBLE CAMIONETA'];
 const mov=(n:number,ref:string,nit='J003274445',bs=100,usd=10)=>({asiento:'CG000001',fecha:'2026-11-10',periodo:'2026-11',cuenta:PREP,fuente:'FAC'+n,nit,ref,debBs:bs,creBs:0,debUsd:usd,creUsd:0});
 const master={empresa:'FEBECA',cuentas:new Map([PREP,AMORT,...rules].map(c=>[c,c])),centros:new Set(['01.01.080.01']),perfiles:new Map(),terceros:new Map()};
 const hist=rules.slice(0,2).map((cuenta,i)=>({clave:(90+i)+'|J003274445',nit:'J003274445',proveedor:'CESTATICKET',referencia:'COMISION',tipo:'GASTO',cuenta,cc:'01.01.080.01',contrapartida:PREP,inicio:'2026-10',meses:1}));
 const inputRules={movs:refs.map((r,i)=>mov(i+1,'CESTATICKET '+r+' NOV.26')),periodo:'2026-11',desde:'2026-07',asiento:'CG00001',fecha:'2026-11-28',posteriores:0};
 const rulesRes=AM.calcularAmortizacion(inputRules,hist,master);
 for(let i=0;i<rules.length;i++){const p=rulesRes.partidas.find(p=>p.clave===(i+1)+'|J003274445')!;assert.equal(p.cuenta,rules[i]);assert.equal(p.pendiente,false);assert.equal(p.propuestoBs,100);}
 assert.equal(rulesRes.partidas.find(p=>p.clave==='6|J003274445')?.cuenta,'7.1.3.35.1.001');assert.equal(rulesRes.partidas.find(p=>p.clave==='6|J003274445')?.pendiente,true);
 assert.equal(AM.calcularAmortizacion(inputRules,hist,{...master,empresa:'BEVAL'}).clasificados,0);
 // Factura mixta: una revisión heredada incorrecta no debe imponer su cuenta a todo.
 const mixed=[mov(1000,'CESTATICKET BENEFICIO DE ALIMENTACION NOV.26','J003274445',1000,100),mov(1000,'CESTATICKET BENEFICIO DE ALIMENTACION NOV.26 (COMISIÓN)','J003274445',9,.9)];
 const heredada={...hist[0],clave:'1000|J003274445',referencia:mixed[1].ref,inicio:'2026-11'};
 const mixto=AM.calcularAmortizacion({...inputRules,movs:mixed},[...hist,heredada],master);
 assert.deepEqual(mixto.partidas.map(p=>[p.cuenta,p.propuestoBs,p.propuestoUsd]),[['2.1.2.09.1.014',1000,100],['7.1.3.22.1.002',9,.9]]);
 const abono={...mixed[0],debBs:0,debUsd:0,creBs:1000,creUsd:100,ref:'TRASPASO'};
 const parcial=AM.calcularAmortizacion({...inputRules,movs:[...mixed,abono]},hist,master);
 assert.equal(parcial.partidas.find(p=>p.cuenta===rules[2])?.propuestoBs,0);
 assert.equal(parcial.partidas.find(p=>p.cuenta===rules[0])?.propuestoBs,9);
 const ambiguo=AM.calcularAmortizacion({...inputRules,movs:[...mixed,{...abono,creBs:5,creUsd:.5}]},hist,master);
 assert.equal(ambiguo.pendientes,1);assert.equal(ambiguo.lineas.length,0);
 // AF con dos candidatos exactos o un importe diferente jamás se une por fuerza.
 const credit={...mov(555,'Activo: 1','J333',0,0),asiento:'AF000001',creBs:100,creUsd:10};
 const a1=mov(555,'Compra','J111'),a2=mov(555,'Compra','J222');
 const ambiguity=AM.calcularAmortizacion({...inputRules,movs:[a1,a2,credit]},[],master);
 assert.equal(ambiguity.cruces.length,0);
 assert.equal(AM.calcularAmortizacion({...inputRules,movs:[a1,{...credit,creUsd:9}]},[],master).cruces.length,0);
 assert.equal(AM.calcularAmortizacion({...inputRules,movs:[a1,credit]},[],master).cruces.length,1);
 const old={...hist[0],nit:'J444',clave:'7|J444',referencia:'Proveedor F/7 MANTENIMIENTO SISTEMA CONTROL OCT.26',cuenta:rules[0]};
 const nuevo=mov(8,'Proveedor F/8 MANTENIMIENTO SISTEMA CONTROL NOV.26','J444');
 const distinto=mov(9,'Proveedor F/9 SUMINISTRO DE MATERIALES NOV.26','J444');
 const exact=AM.calcularAmortizacion({...inputRules,movs:[nuevo,distinto]},[old],master);
 assert.equal(exact.partidas.find(p=>p.clave==='8|J444')?.cuenta,rules[0]);
 assert.equal(exact.partidas.find(p=>p.clave==='9|J444')?.clasificado,false);
 console.log('Reglas FEBECA: cinco cuentas, prioridad de comisiones, aislamiento y cruces ambiguos verificados.');
 // Fixture sintético con importe exacto, dos monedas y distribución autorizada SOLO en base de prueba.
 const wb=new ExcelJS.Workbook(),s=wb.addWorksheet('AMORTIZACION BS');
 s.addRow(['EMPRESA: PRUEBA']);s.addRow(['CLAVE','REFERENCIA','TIPO','CUENTA DESTINO','CENTRO DE COSTOS','CONTRAPARTIDA','NIT','NOMBRE DE NIT','INICIO','MESES A AMORTIZAR']);
 s.addRow(['100|J123','Factura A','GASTO',GASTO,'DISTRIBUCION_INTELIX',AMORT,'J123','Proveedor','2026-08',2]);
 s.addRow(['101|J123','Factura B','GASTO',GASTO,'01.01.080.01',AMORT,'J123','Proveedor','2026-08',2]);
 for(const cc of ['01.01.080.01','01.01.089.01'])await q("INSERT INTO centros_costo(empresa_id,cc) VALUES($1,$2)",[sid,cc]);
 const fixture=await b64(wb);await tx(t=>AM.importarCatalogoAmortizacion(t,sid,a,fixture));
 async function mayor(){
  const w=new ExcelJS.Workbook(),s=w.addWorksheet('Mayor');s.addRow(['Fecha','Cuenta Contable','Fuente','Referencia','Nit','Débito VES','Crédito VES','Débito Dólar','Crédito Dólar']);
  const add=(mo:number,cu:string,fu:string,db:number,cb:number,du:number,cU:number)=>s.addRow([new Date(Date.UTC(2026,mo-1,10)),cu,fu,'Ref','J123',db,cb,du,cU]);
  add(7,PREP,'FAC000100',1000,0,100,0);add(7,PREP,'FAC000101',500,0,50,0);add(8,AMORT,'FAC000101',0,250,0,25);add(9,PREP,'FAC000102',100,0,10,0);
  return b64(w);
 }
 const input={periodo:'2026-08',fecha:'2026-08-28',asiento:'CG00000001',mayor:await mayor()};
 let result=await tx(t=>AM.procesarAmortizacion(t,sid,a,input));
 assert.equal(result.pendientes,1);assert.equal(result.partidas.find(p=>p.clave==='100|J123')?.propuestoBs,0);
 await assert.rejects(AM.exportarCargadorAmortizacion(q,sid,a,'2026-08'),/pendientes/);
 await q("INSERT INTO distribuciones(empresa_id,codigo,cc,pct) VALUES($1,'INTELIX','01.01.080.01',0.4),($1,'INTELIX','01.01.089.01',0.6)",[sid]);
 result=await tx(t=>AM.recalcularAmortizacion(t,sid,a,'2026-08'));
 assert.equal(result.pendientes,0);assert.equal(result.partidas.length,2);assert.equal(result.partidas.find(p=>p.clave==='100|J123')?.propuestoBs,500);assert.equal(result.partidas.find(p=>p.clave==='101|J123')?.propuestoBs,0);
 assert.deepEqual(result.lineas.filter(l=>l.debeBs).map(l=>[l.cc,l.debeBs,l.debeUsd]),[['01.01.080.01',200,20],['01.01.089.01',300,30]]);
 const sfl=await AM.exportarCargadorAmortizacion(q,sid,a,'2026-08');const output=new ExcelJS.Workbook();await output.xlsx.load(Buffer.from(sfl.base64,'base64') as any);
 assert.deepEqual(output.worksheets.map(s=>s.name),['Asiento','CARGADO']);assert.equal(output.getWorksheet('CARGADO')!.rowCount,4);
 for(let row=2;row<=4;row++)assert.equal(output.getWorksheet('CARGADO')!.getCell('G'+row).value,'Ref AGO.26');
 await tx(t=>AJ.guardarDistribucion(t,sid,a,'INTELIX',[{cc:'01.01.080.01',pct:25},{cc:'01.01.089.01',pct:75}]));
 await assert.rejects(AM.exportarCargadorAmortizacion(q,sid,a,'2026-08'),/distribución cambió/);
 result=await tx(t=>AM.recalcularAmortizacion(t,sid,a,'2026-08'));
 assert.deepEqual(result.lineas.filter(l=>l.debeBs).map(l=>l.debeBs),[125,375]);
 await AM.exportarCargadorAmortizacion(q,sid,a,'2026-08');

 const edit={clave:'100|J123',tipo:'GASTO',cuenta:GASTO,cc:'INTELIX',contrapartida:AMORT,inicio:'2026-08',meses:4};
 await tx(t=>AJ.guardarDistribucion(t,sid,a,'DISTRIBUCION_DE_INTELIX',[{cc:'01.01.080.01',pct:100}]));
 let amb=await tx(t=>AM.recalcularAmortizacion(t,sid,a,'2026-08'));
 assert.match(amb.partidas.find(p=>p.clave===edit.clave)!.motivo,/Varios perfiles/);
 await tx(t=>AJ.guardarDistribucion(t,sid,a,'INTELIX_OTRO',[{cc:'01.01.080.01',pct:50},{cc:'01.01.089.01',pct:50}]));
 const other=await tx(t=>AM.guardarClasificacionAmortizacion(t,sid,a,'2026-08',[{...edit,cc:'INTELIX_OTRO'}]));
 assert.equal(other.partidas.find(p=>p.clave===edit.clave)?.cc,'INTELIX_OTRO');
 assert.deepEqual(other.lineas.filter(l=>l.debeBs).map(l=>l.debeBs),[125,125]);
 result=await tx(t=>AM.guardarClasificacionAmortizacion(t,sid,a,'2026-08',[edit]));
 assert.equal(result.partidas.find(p=>p.clave==='100|J123')?.propuestoBs,250);
 assert.equal((await AM.leerCatalogoAmortizacion(q,sid,a)).documentos.find(p=>p.clave==='100|J123')?.meses,4);
 await assert.rejects(tx(t=>AM.guardarClasificacionAmortizacion(t,sid,a,'2026-08',[{...edit,cuenta:'7.1.3.XX.X.XXX'}])),/Cuenta/);
 assert.equal((await AM.leerCatalogoAmortizacion(q,sid,a)).documentos.find(p=>p.clave==='100|J123')?.meses,4);
 await tx(t=>AM.importarCatalogoAmortizacion(t,sid,a,fixture));
 assert.equal((await AM.leerCatalogoAmortizacion(q,sid,a)).documentos.find(p=>p.clave==='100|J123')?.meses,4);
 result=await tx(t=>AM.procesarAmortizacion(t,sid,a,{...input,periodo:'2026-09',fecha:'2026-09-28'}));
 assert.equal(result.partidas.find(p=>p.clave==='102|J123')?.clasificado,false);
 assert.equal(result.partidas.find(p=>p.clave==='102|J123')?.propuestoBs,0);
 assert.ok(result.pendientes>0);
 await assert.rejects(tx(t=>AM.guardarClasificacionAmortizacion(t,sid,a,'2026-09',[{...edit,clave:'102|J123',inicio:'2026-09',cc:'01.01.080.01',meses:2}])),/posterior al mes del cargo/);
 result=await tx(t=>AM.guardarClasificacionAmortizacion(t,sid,a,'2026-09',[{...edit,clave:'102|J123',inicio:'2026-10',cc:'01.01.080.01',meses:2}]));
 assert.equal(result.partidas.find(p=>p.clave==='102|J123')?.propuestoBs,0);
 assert.equal(result.pendientes,0);
 assert.equal((await AM.leerCatalogoAmortizacion(q,sid,a)).total,3);
 result=await tx(t=>AM.procesarAmortizacion(t,sid,a,{...input,periodo:'2026-10',fecha:'2026-10-28'}));
 assert.equal(result.partidas.find(p=>p.clave==='102|J123')?.propuestoBs,50);
 await q("UPDATE centros_costo SET colaboradores=10 WHERE empresa_id=$1",[sid]);
 await tx(t=>AJ.guardarDistribucionMixta(t,sid,a,'MIXTA',{cc:'01.01.080.01',pct:12},true));
 result=await tx(t=>AM.guardarClasificacionAmortizacion(t,sid,a,'2026-10',[{...edit,clave:'102|J123',inicio:'2026-10',cc:'MIXTA',meses:2}]));
 assert.deepEqual(result.lineas.filter(l=>l.clave==='102|J123'&&l.debeBs).map(l=>[l.cc,l.debeBs,l.debeUsd]),[['01.01.080.01',6,.6],['01.01.089.01',44,4.4]]);
 const mixedSfl=await AM.exportarCargadorAmortizacion(q,sid,a,'2026-10');
 const mixedBook=new ExcelJS.Workbook();await mixedBook.xlsx.load(Buffer.from(mixedSfl.base64,'base64') as any);assert.equal(mixedBook.worksheets.length,2);
 await tx(t=>AJ.guardarDistribucionMixta(t,sid,a,'MIXTA',{cc:'01.01.080.01',pct:15},false));
 await assert.rejects(AM.exportarCargadorAmortizacion(q,sid,a,'2026-10'),/distribución cambió/);
 result=await tx(t=>AM.recalcularAmortizacion(t,sid,a,'2026-10'));
 assert.equal(result.lineas.find(l=>l.clave==='102|J123'&&l.cc==='01.01.080.01')?.debeBs,7.5);
 await AM.exportarCargadorAmortizacion(q,sid,a,'2026-10');
 console.log('Perfil mixto: cargador SFL de ambas monedas, actualización del porcentaje y bloqueo de versión desactualizada correctos.');

 console.log('Pruebas sintéticas correctas: persistencia, bloqueo, corte, distribución, reconocimiento contabilizado, recálculo y exportación.');
 await pg.close();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
