import assert from 'node:assert/strict';
import {calcularAmortizacion,gastoSinCuotaConSaldo} from '../lib/amortizaciones';
const PREP='1.2.1.01.1.006',AMORT='1.2.1.01.2.006',G='7.1.3.41.1.005',CC='01.01.082.01';
const ref='PRODUSOFT F/3394109 SUSCRIP. ANUAL 15/06/2026 AL 14/06/2027 S/F 25',clave='3394109|E005013485';
type Mov=Parameters<typeof calcularAmortizacion>[0]['movs'][number];
const v=(fecha:string,asiento:string,cuenta:string,bs:number,usd:number,referencia=ref):Mov=>({fecha,periodo:fecha.slice(0,7),asiento,cuenta,ref:referencia,fuente:'FAC03394109',nit:'E005013485',debBs:Math.max(0,bs),creBs:Math.max(0,-bs),debUsd:Math.max(0,usd),creUsd:Math.max(0,-usd)});
const clasif={clave,nit:'E005013485',proveedor:'PRODUSOFT',referencia:ref,tipo:'GASTO',cuenta:G,cc:CC,contrapartida:AMORT,inicio:'2026-09',meses:10};
// El débito original es la reconstrucción de la cadena descrita en el
// auxiliar y las capturas, no una importación completa del mayor del ejercicio.
const base=[
 v('2026-08-27','CP00082540',AMORT,1256110.88,1600),
 v('2026-09-10','CG00003448',PREP,1256110.88,1600),
 v('2026-09-10','CG00003448',AMORT,-1256110.88,-1600,'TRASPASO CP82540 A 121.01.1006'),
 v('2026-09-28','CG00003467',AMORT,-125611.09,-160,ref+' SEP.26'),
 v('2026-10-21','CG00003851',AMORT,-125611.09,-160,ref+' SEP.26'),
 v('2026-11-10','CG00003916',AMORT,-125611.09,-160,ref+' NOV.26')
];
for(const empresa of ['FEBECA','BEVAL','SILLACA','PRISMA']){
 const m={empresa,cuentas:new Map([PREP,AMORT,G].map(x=>[x,x])),centros:new Set([CC]),perfiles:new Map(),terceros:new Map(),reglas:[]};
 const calc=(movs:Mov[],semana=4,registros:any[]=[])=>calcularAmortizacion({movs,periodo:'2026-12',desde:'2026-07',fecha:'2026-12-31',asiento:'CG99999',posteriores:0,semanal:{semana,origen:'Mayor prueba',alcance:'ejercicio',historialVerificado:true,baseMayorVerificada:true},registros},[clasif],m);
 const r=calc(base),p=r.partidas[0];
 assert.equal(p.clave,clave);assert.equal(p.estado,'PROPUESTO',p.motivo);assert.equal(p.pendiente,false);
 assert.equal(p.cargosBs,1256110.88);assert.equal(p.cargosUsd,1600);
 assert.equal(p.amortizadoBs,376833.27);assert.equal(p.amortizadoUsd,480);
 assert.equal(p.amortizadoMesUsd,0);assert.equal(p.saldoContableUsd,1120);
 assert.equal(r.cuadre.total.contableBs,879277.61);assert.equal(r.cuadre.diferenciaBs,0);assert.equal(r.cuadre.diferenciaUsd,0);
 assert.equal(p.propuestoBs,125611.08);assert.equal(p.propuestoUsd,160);assert.equal(p.saldoProyectadoUsd,960);
 assert.equal(r.cuotasCierre.length,1);assert.equal(gastoSinCuotaConSaldo(p,'2026-12'),false);
 assert.match(p.motivo,/Base amortizable recuperada/);
 assert.equal(r.lineas.length,2);assert.ok(r.lineas.some(l=>l.cuenta===G&&l.cc===CC&&l.debeUsd===160));assert.ok(r.lineas.some(l=>l.cuenta===AMORT&&l.haberUsd===160));
 const s1=calc(base,1);assert.equal(s1.partidas[0].propuestoUsd,40);assert.equal(s1.cuadre.total.contableUsd,1120);
 const posted=v('2026-12-31','CG99998',AMORT,-125611.08,-160,ref+' DIC.26');
 const registro={...posted,clave,envioId:1};
 const confirmado=calc(base,4,[registro]);assert.equal(confirmado.partidas[0].propuestoUsd,0);assert.equal(confirmado.cuadre.total.contableUsd,960);
 const conciliado=calc([...base,posted],4,[registro]);assert.equal(conciliado.partidas[0].propuestoUsd,0);assert.equal(conciliado.cuadre.total.contableUsd,960);assert.equal(conciliado.confirmacionesNoVisibles.length,0);
 const parcial=calc([...base,v('2026-12-14','CG99997',AMORT,-31402.77,-40)]);
 assert.equal(parcial.partidas[0].propuestoUsd,120);assert.equal(parcial.partidas[0].propuestoBs,94208.31);
 const ambigua=calc([...base.slice(0,1),v('2026-08-28','CP99999',AMORT,10,1),...base.slice(1)]);
 assert.equal(ambigua.partidas[0].propuestoUsd,0);assert.ok(gastoSinCuotaConSaldo(ambigua.partidas[0],'2026-12'));
 console.log(empresa+': base restituida, 3 cuotas anteriores reconocidas, diciembre USD 160, cuadre, cierre, asiento y reimportación sin duplicado; ambigüedad no inventa cuota.');
}
