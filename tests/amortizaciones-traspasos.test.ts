import assert from 'node:assert/strict';
import {calcularAmortizacion} from '../lib/amortizaciones';
const PREP='1.2.1.01.1.006',AMORT='1.2.1.01.2.006',CUENTA='7.1.3.41.1.005',CC='01.01.082.01';
type Mov=Parameters<typeof calcularAmortizacion>[0]['movs'][number];
const v=(fuente:string,asiento:string,ref:string,bs:number,usd:number,cuenta=PREP,nit='J999999999',fecha='2026-11-15'):Mov=>({fuente,asiento,ref,nit,fecha,periodo:fecha.slice(0,7),cuenta,debBs:Math.max(bs,0),creBs:Math.max(-bs,0),debUsd:Math.max(usd,0),creUsd:Math.max(-usd,0)});
const doc=(id:string)=>({clave:id+'|J999999999',nit:'J999999999',proveedor:'PRUEBA',referencia:'Servicio DIC.26',tipo:'GASTO',cuenta:CUENTA,cc:CC,contrapartida:AMORT,inicio:'2026-12',meses:1});
for(const empresa of ['FEBECA','BEVAL','SILLACA','PRISMA']){
 const m={empresa,terceros:new Map(),perfiles:new Map(),cuentas:new Map([[PREP,'Anticipo'],[AMORT,'Amortización'],[CUENTA,'Gasto']]),centros:new Set([CC,'00.00.000.00']),reglas:[]};
 const calc=(movs:Mov[],ids:string[]=[])=>{const r=calcularAmortizacion({movs,periodo:'2026-12',desde:'2026-07',fecha:'2026-12-21',asiento:'CG12',posteriores:0},ids.map(doc),m);assert.equal(r.cuadre.diferenciaBs,0);assert.equal(r.cuadre.diferenciaUsd,0);for(const p of r.partidas.filter(x=>x.traspaso&&x.traspaso.estado!=='INTERNO')){assert.equal(p.propuestoBs,0);assert.equal(p.propuestoUsd,0);assert.ok(!r.lineas.some(l=>l.clave===p.clave));}return r};
 const base=v('FAC101','CP0011','SERVICIO DIC.26',100,10);
 const salida=v('FAC101','CG0012','TRASPASO A 212.05.7001',-100,-10);
 let r=calc([base,salida],['101']);assert.equal(r.partidas[0].traspaso?.estado,'CERRADO');assert.equal(r.partidas[0].pendiente,false);
 r=calc([base,salida,v('FAC101','CG0013','TRASPASO A 212.05.7001',100,10)],['101']);assert.equal(r.partidas[0].traspaso?.estado,'PENDIENTE');assert.equal(r.partidas[0].saldoContableBs,100);assert.equal(r.partidas[0].pendiente,true);
 r=calc([base,v('FAC101','CG0012','TRASPASO A 212.05.7001',-100,-9)],['101']);assert.equal(r.partidas[0].traspaso?.estado,'PENDIENTE');assert.equal(r.partidas[0].saldoContableUsd,1);
 // El traslado entre las dos cuentas conserva el saldo y no es una salida.
 r=calc([base,v('FAC101','CG0012','TRASPASO A 121.01.2006',-20,-2),v('FAC101','CG0012','TRASPASO DE 1.2.1.01.1.006',20,2,AMORT)],['101']);assert.equal(r.partidas[0].traspaso?.estado,'INTERNO');assert.equal(r.partidas[0].saldoContableBs,100);assert.equal(r.partidas[0].pendiente,false);assert.equal(r.partidas[0].cargosBs,100);assert.equal(r.partidas[0].amortizadoBs,0);
 const otro=v('FAC202','CG0012','RECLASIFICACIÓN DE CP000011 A 212.05.7001',-100,-10);
 r=calc([base,otro],['101']);assert.equal(r.partidas.length,1);assert.equal(r.partidas[0].traspaso?.estado,'CERRADO');assert.ok(r.cruces.some(c=>c.desde==='202|J999999999'&&c.hacia==='101|J999999999'));
 r=calc([base,otro,v('FAC303','CP0011','OTRO SERVICIO DIC.26',100,10)],['101','303']);assert.equal(r.partidas.length,3);assert.ok(r.partidas.some(p=>p.clave==='202|J999999999'&&p.pendiente)); // dos candidatos
 r=calc([base,{...otro,nit:'J888888888'}],['101']);assert.equal(r.partidas.length,2);assert.ok(r.partidas.some(p=>p.traspaso?.estado==='PENDIENTE'));
 r=calc([base,{...otro,creUsd:9}],['101']);assert.equal(r.partidas.length,2);assert.ok(r.partidas.some(p=>p.traspaso?.estado==='PENDIENTE'));
 r=calc([base,otro],['101','202']);assert.equal(r.partidas.length,2);assert.ok(r.partidas.some(p=>p.traspaso?.estado==='PENDIENTE')); // clave catalogada no se elimina
 r=calc([{...base,ref:'COMPRA DE TRASPALETAS DIC.26'}],['101']);assert.equal(r.partidas[0].traspaso,undefined);assert.equal(r.partidas[0].propuestoBs,100);
 console.log(empresa+': OK (cierre, saldo abierto, interno, ambigüedad, NIT, monedas, catálogo y texto similar)');
}
