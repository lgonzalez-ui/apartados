import ExcelJS from 'exceljs';
import type { Q } from './db';
import type { Acceso } from './servicio';

const PREP = '1.2.1.01.1.006';
const AMORT = '1.2.1.01.2.006';
const CC_NEUTRO = '00.00.000.00';
const NOMINA: Record<string,string> = { NOMINA:'2.1.2.09.1.006', 'BENEFICIO ALIMENTACION':'2.1.2.09.1.014', 'BEE (BONIFICACION ESPECIAL)':'2.1.2.09.1.020' };
const SIN = new Set(['TRANSITO','ACTIVO FIJO']);
const norm = (v:any) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
const n = (v:any) => { if(typeof v==='number') return v; let s=String(v??'').trim().replace(/\s/g,''); if(!s) return 0; if(s.includes(',')&&s.includes('.')) s=s.lastIndexOf(',')>s.lastIndexOf('.')?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,''); else if(s.includes(',')) s=s.replace(',','.'); const x=Number(s); return Number.isFinite(x)?x:0; };
const str=(v:any)=>String(v??'').trim();
function normalizePartidaKey(v:any){ const raw=str(v); const parts=raw.split('|'); if(parts.length<2)return raw.toUpperCase(); const doc=parts[0].trim().toUpperCase(); const canonicalDoc=/^\d+$/.test(doc)?doc.replace(/^0+(?=\d)/,''):doc; return `${canonicalDoc}|${parts.slice(1).join('|').trim().toUpperCase()}`; }
function excelDate(v:any): Date|null { if(v instanceof Date) return v; if(typeof v==='number'){ const d=new Date(Date.UTC(1899,11,30)+v*86400000); return Number.isNaN(d.getTime())?null:d; } const d=new Date(String(v??'')); return Number.isNaN(d.getTime())?null:d; }
function periodo(d:Date){ return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`; }
function addMonths(p:string,k:number){ const [y,m]=p.split('-').map(Number); const d=new Date(Date.UTC(y,m-1+k,1)); return periodo(d); }
function diffMonths(a:string,b:string){ const [y1,m1]=a.split('-').map(Number),[y2,m2]=b.split('-').map(Number); return (y1-y2)*12+m1-m2; }
function parseHeader(rows:any[][]){
  const normRow=(r:any[])=>r.map(x=>norm(x));
  for(let i=0;i<Math.min(rows.length,25);i++){ const r=normRow(rows[i]||[]); const joined=r.join('|'); if(joined.includes('FECHA')&&joined.includes('FUENTE')&&joined.includes('NIT')&&(joined.includes('DEBIT')||joined.includes('DEBE'))) return i; }
  return -1;
}
function findCol(h:string[], terms:string[], excludes:string[]=[]){ return h.findIndex(x=>terms.every(t=>x.includes(t))&&!excludes.some(t=>x.includes(t))); }
function findCurrencyCol(h:string[], operation:'DEBIT'|'CREDIT', currency:'BS'|'USD'){
  const op = operation === 'DEBIT' ? ['DEBIT','DEBE','CARGO'] : ['CREDIT','HABER','ABONO'];
  const isBs = (x:string) => /(^|[^A-Z])(BS|VES)([^A-Z]|$)/.test(x)
    || /\bBOLIVAR(ES)?\b/.test(x) || /\bBOLIVARIAN(OS|AS)?\b/.test(x)
    || /\bLOCAL\b/.test(x) || /\bMONEDA LOCAL\b/.test(x);
  const isUsd = (x:string) => /(^|[^A-Z])USD([^A-Z]|$)/.test(x)
    || /\bDOLAR(ES)?\b/.test(x) || /(^|[^A-Z])DOL([^A-Z]|$)/.test(x)
    || /US\\$/.test(x) || /\bDIVISA\b/.test(x);
  return h.findIndex(x => op.some(term => x.includes(term)) && (currency === 'BS' ? isBs(x) : isUsd(x)));
}

function money(row:any[], idx:number){ return idx>=0?n(row[idx]):0; }
function classify(ref:string, fuente:string){ const s=norm(ref+' '+fuente); if(/COMISION/.test(s)&&/CESTATICKET|\bBEE\b|ALIMENTACION|MOVILIDAD|BONIFICACION/.test(s)) return 'GASTO'; if(/\bBEE\b|BONIFICACION ESPECIAL/.test(s)) return 'BEE (BONIFICACION ESPECIAL)'; if(/MOVILIDAD|NOMINA/.test(s)) return 'NOMINA'; if(/CESTATICKET|ALIMENTACION/.test(s)) return 'BENEFICIO ALIMENTACION'; if(/ORIANDES|VIGILANCIA|PRISMA|RECUPERACION GASTOS/.test(s)) return 'TRANSITO'; if(/ACTIVO|MAQUINARIA|VEHICULO|MOBILIARIO|EQUIPO|TABLET|LAPTOP|IMPRESORA/.test(s)) return 'ACTIVO FIJO'; return 'GASTO'; }
function accountFor(tipo:string){ return NOMINA[tipo] || '7.1.3.XX.X.XXX'; }
function ccFor(tipo:string, _ref:string){ return (tipo in NOMINA || SIN.has(tipo)) ? CC_NEUTRO : 'DISTRIBUCION_GENERAL'; }

function readSheetRows(ws: ExcelJS.Worksheet | undefined): any[][] {
  if (!ws) return [];
  const rows: any[][] = [];
  ws.eachRow({ includeEmpty: false }, r => {
    const values = r.values;
    rows.push(Array.isArray(values) ? values.slice(1).map((x:any) => x?.result ?? x?.text ?? x) : []);
  });
  return rows;
}

function parseAuxiliarWorkbook(wb: ExcelJS.Workbook, mayorDesde: string) {
  const meta: Record<string, any> = {};
  const history: Record<string, { AMORT: { BS:number; USD:number }; ABONO: { BS:number; USD:number } }> = {};

  // Fuente maestra: hoja AMORTIZACION BS revisada por Contabilidad.
  // Sus NIT, cuentas y centros prevalecen sobre _PARTIDAS y sobre cualquier inferencia.
  const wsBs = wb.getWorksheet('AMORTIZACION BS');
  const bsRows = readSheetRows(wsBs);
  let bsCount = 0;
  if (bsRows.length) {
    let headerIndex = -1;
    for (let i=0; i<Math.min(bsRows.length,15); i++) {
      const h=(bsRows[i]||[]).map(norm);
      if (h.includes('CLAVE') && h.includes('NIT') && h.includes('TIPO') && h.some(x=>x.includes('CUENTA DESTINO')) && h.some(x=>x.includes('CENTRO DE COSTOS'))) { headerIndex=i; break; }
    }
    if (headerIndex >= 0) {
      const h=(bsRows[headerIndex]||[]).map(norm);
      const ix=(...names:string[])=>h.findIndex(x=>names.some(name=>x===norm(name)));
      const keyIx=ix('CLAVE'), tipoIx=ix('TIPO'), cuentaIx=ix('CUENTA DESTINO'), ccIx=ix('CENTRO DE COSTOS');
      const inicioIx=ix('INICIO'), mesesIx=ix('MESES A AMORTIZAR'), nitIx=ix('NIT'), proveedorIx=ix('NOMBRE DE NIT');
      for (const row of bsRows.slice(headerIndex+1)) {
        const key=normalizePartidaKey(row[keyIx]); if (!key || key==='|') continue;
        const ccRaw=str(row[ccIx]);
        const ccProfile=/INTELIX/i.test(ccRaw) ? 'DISTRIBUCION_INTELIX' : ccRaw;
        meta[key]={tipo:str(row[tipoIx]),cuenta:str(row[cuentaIx]),cc:ccProfile,inicio:str(row[inicioIx]),meses:n(row[mesesIx]),nit:str(row[nitIx]),proveedor:str(row[proveedorIx]),fuenteClasificacion:'AMORTIZACION BS'};
        bsCount++;
      }
    }
  }

  // Compatibilidad hacia atrás: _PARTIDAS solo completa claves que no existan en AMORTIZACION BS.
  const wsMeta=wb.getWorksheet('_PARTIDAS');
  const rowsMeta=readSheetRows(wsMeta);
  if (rowsMeta.length) {
    const h=(rowsMeta[0]||[]).map(norm); const ix=(name:string)=>h.indexOf(norm(name));
    for (const row of rowsMeta.slice(1)) {
      const key=normalizePartidaKey(row[ix('CLAVE')]); if (!key || meta[key]) continue;
      meta[key]={tipo:str(row[ix('TIPO')]),cuenta:str(row[ix('CUENTA DESTINO')]),cc:str(row[ix('CENTRO DE COSTOS')]),inicio:str(row[ix('INICIO')]),meses:n(row[ix('MESES A AMORTIZAR')]),fuenteClasificacion:'_PARTIDAS (respaldo)'};
    }
  }

  const wsHist=wb.getWorksheet('_HISTORIAL');
  const rowsHist=readSheetRows(wsHist);
  if (rowsHist.length) {
    const h=(rowsHist[0]||[]).map(norm); const ix=(name:string)=>h.indexOf(norm(name));
    for (const row of rowsHist.slice(1)) {
      const key=normalizePartidaKey(row[ix('CLAVE')]), mon=norm(row[ix('MONEDA')]), per=str(row[ix('PERIODO')]).slice(0,7), concepto=norm(row[ix('CONCEPTO')]);
      if (!key || per>=mayorDesde || !['AMORT','ABONO'].includes(concepto) || !['BS','USD'].includes(mon)) continue;
      const obj=history[key] || (history[key]={AMORT:{BS:0,USD:0},ABONO:{BS:0,USD:0}});
      obj[concepto as 'AMORT'|'ABONO'][mon as 'BS'|'USD'] += n(row[ix('MONTO')]);
    }
  }
  return {meta,history,completo:!!wsHist && (bsCount>0 || !!wsMeta),clasificacionDesde:bsCount?'AMORTIZACION BS':'_PARTIDAS',partidasMaestras:bsCount};
}



/** Importa el catálogo contable desde la hoja AMORTIZACION BS revisada por Contabilidad. */
export async function importarCatalogoAmortizacion(q:Q, empresaId:number, acceso:Acceso, archivoB64:string) {
  if (!acceso.conta) throw new Error('Solo Contabilidad puede importar el catálogo.');
  if (!archivoB64) throw new Error('Seleccione el auxiliar revisado en Excel.');
  const wb=new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(archivoB64,'base64') as unknown as Parameters<typeof wb.xlsx.load>[0]);
  const ws=wb.getWorksheet('AMORTIZACION BS');
  if(!ws) throw new Error('El archivo no contiene la hoja AMORTIZACION BS.');
  const rows=readSheetRows(ws);
  let hi=-1;
  for(let i=0;i<Math.min(rows.length,20);i++){
    const h=(rows[i]||[]).map(norm);
    if(h.includes('NIT')&&h.includes('TIPO')&&h.some(x=>x.includes('CUENTA DESTINO'))&&h.some(x=>x.includes('CENTRO DE COSTOS'))){hi=i;break;}
  }
  if(hi<0) throw new Error('No se encontró el encabezado de AMORTIZACION BS.');
  const h=rows[hi].map(norm), ix=(name:string)=>h.findIndex(x=>x===norm(name));
  const col={ref:ix('REFERENCIA'),tipo:ix('TIPO'),cuenta:ix('CUENTA DESTINO'),cc:ix('CENTRO DE COSTOS'),contra:ix('CONTRAPARTIDA'),nit:ix('NIT'),proveedor:ix('NOMBRE DE NIT')};
  const rules=new Map<string,any>();
  for(const row of rows.slice(hi+1)){
    const nit=str(row[col.nit]).toUpperCase(), proveedor=str(row[col.proveedor]), tipo=norm(row[col.tipo])||'GASTO';
    const cuenta=str(row[col.cuenta]), cc=str(row[col.cc]), contra=str(row[col.contra]), ref=str(row[col.ref]);
    if(!nit||!cuenta||!cc) continue;
    const patron=ref.replace(/\s+/g,' ').trim();
    const key=[nit,cuenta,cc,tipo,patron].join('|');
    rules.set(key,{nit,proveedor,tipo,cuenta,cc,contra,patron});
  }
  if(!rules.size) throw new Error('La hoja AMORTIZACION BS no contiene reglas completas para importar.');
  let importadas=0, tercerosActualizados=0;
  const cuentasNoEncontradas=new Set<string>(), centrosNoEncontrados=new Set<string>();
  for(const r of rules.values()){
    await q(`INSERT INTO terceros (empresa_id,nit,razon_social) VALUES($1,$2,$3)
      ON CONFLICT(empresa_id,nit) DO UPDATE SET razon_social=CASE WHEN EXCLUDED.razon_social<>'' THEN EXCLUDED.razon_social ELSE terceros.razon_social END`,
      [empresaId,r.nit,r.proveedor]);
    tercerosActualizados++;
    const [cuentaExiste]=await q('SELECT cuenta,descripcion FROM plan_cuentas WHERE empresa_id=$1 AND cuenta=$2',[empresaId,r.cuenta]);
    if(!cuentaExiste){
      await q(`INSERT INTO plan_cuentas (empresa_id,cuenta,descripcion)
        VALUES($1,$2,$3) ON CONFLICT(empresa_id,cuenta) DO NOTHING`,
        [empresaId,r.cuenta,`Cuenta de gasto ${r.cuenta} - descripción pendiente de validar`]);
    }
    if(!/^DISTRIBUCION_/i.test(r.cc) && r.cc!==CC_NEUTRO){
      const [ccExiste]=await q('SELECT cc FROM centros_costo WHERE empresa_id=$1 AND cc=$2',[empresaId,r.cc]);
      if(!ccExiste) centrosNoEncontrados.add(r.cc);
    }
    await q(`INSERT INTO amortizaciones_catalogo
      (empresa_id,nit,proveedor,tipo,cuenta_gasto,centro_costo,contrapartida,referencia_patron,fuente,activo,actualizado_por,actualizado_en)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,'AMORTIZACION BS',true,$9,now())
      ON CONFLICT(empresa_id,nit,cuenta_gasto,centro_costo,tipo,referencia_patron)
      DO UPDATE SET proveedor=EXCLUDED.proveedor,contrapartida=EXCLUDED.contrapartida,activo=true,fuente='AMORTIZACION BS',actualizado_por=EXCLUDED.actualizado_por,actualizado_en=now()`,
      [empresaId,r.nit,r.proveedor,r.tipo,r.cuenta,r.cc,r.contra,r.patron,acceso.email]);
    importadas++;
  }
  return {importadas,proveedores:new Set([...rules.values()].map(x=>x.nit)).size,tercerosActualizados,cuentas:new Set([...rules.values()].map(x=>x.cuenta)).size,centros:new Set([...rules.values()].map(x=>x.cc)).size,cuentasNoEncontradas:[...cuentasNoEncontradas],centrosNoEncontrados:[...centrosNoEncontrados],cuentasRegistradasEnPlan:true};
}
export async function leerCatalogoAmortizacion(q:Q,empresaId:number,acceso:Acceso){
  if(!acceso.conta) throw new Error('Solo Contabilidad.');
  return q(`SELECT id,nit,proveedor,tipo,cuenta_gasto,centro_costo,contrapartida,referencia_patron,activo
    FROM amortizaciones_catalogo WHERE empresa_id=$1 ORDER BY proveedor,nit,cuenta_gasto,centro_costo`,[empresaId]);
}

export async function procesarAmortizacion(q:Q, empresaId:number, acceso:Acceso, input:any){
  if(!acceso.conta) throw new Error('El módulo de amortizaciones es exclusivo de Contabilidad.');
  const per=str(input.periodo); if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(per)) throw new Error('Seleccione un período válido.');
  const asiento=str(input.asiento||'');
  const mayorB64=str(input.mayor||''); if(!mayorB64) throw new Error('Cargue el mayor contable.');
  const auxB64=str(input.auxiliar||'');
  const wb=new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(mayorB64,'base64') as unknown as Parameters<typeof wb.xlsx.load>[0]);
  const movs:any[]=[]; const warnings:string[]=[];
  for(const ws of wb.worksheets){
    const rows:any[][]=[]; ws.eachRow({includeEmpty:false},r=>{ const values=r.values; rows.push((Array.isArray(values)?values.slice(1):[]).map((x:any)=>x?.result??x?.text??x)); });
    if(!rows.length) continue;
    const hi=parseHeader(rows); if(hi<0){warnings.push(`Hoja ${ws.name}: no se reconoció el encabezado.`);continue;}
    const h=(rows[hi]||[]).map(norm);
    const idx={fecha:findCol(h,['FECHA']),fuente:findCol(h,['FUENTE']),nit:findCol(h,['NIT'],['DESCRIP']),ref:findCol(h,['REFERENCIA']),cuenta:findCol(h,['CUENTA'],['DESCRIP','CENTRO']),debBs:findCurrencyCol(h,'DEBIT','BS'),creBs:findCurrencyCol(h,'CREDIT','BS'),debUsd:findCurrencyCol(h,'DEBIT','USD'),creUsd:findCurrencyCol(h,'CREDIT','USD')};
    const moneyCols=[idx.debBs,idx.creBs,idx.debUsd,idx.creUsd];
    if(moneyCols.some(i=>i<0)) throw new Error(`Hoja ${ws.name}: no se identificaron las cuatro columnas de importes. Se requieren Débito/Crédito en moneda local (Bs, bolívares, VES o local) y en dólares (USD o dólar). Encabezados: ${h.join(' | ')}`);
    if(new Set(moneyCols).size!==4) throw new Error(`Hoja ${ws.name}: una columna de importe fue asignada a más de una moneda. Revise los encabezados del mayor.`);
    const sheetAcct=norm(ws.name).includes(PREP)?'PREP':norm(ws.name).includes(AMORT)?'AMORT':'';
    for(const row of rows.slice(hi+1)){
      const date=excelDate(row[idx.fecha]); if(!date) continue;
      const acct=sheetAcct || (str(row[idx.cuenta]).replace(/[^0-9.]/g,'')===PREP?'PREP':str(row[idx.cuenta]).replace(/[^0-9.]/g,'')===AMORT?'AMORT':'');
      if(!acct) continue;
      movs.push({periodo:periodo(date),cuenta:acct,fecha:date,fuente:str(row[idx.fuente]),nit:str(row[idx.nit])||'ND',ref:str(row[idx.ref]),debBs:money(row,idx.debBs),creBs:money(row,idx.creBs),debUsd:money(row,idx.debUsd),creUsd:money(row,idx.creUsd)});
    }
  }
  if(!movs.length) throw new Error(`No se encontraron movimientos de ${PREP} / ${AMORT}. Verifique los encabezados y las cuentas.`);
  const mayorDesde=movs.map(x=>x.periodo).sort()[0];
  let auxMeta: Record<string,any> = {}, auxHistory: ReturnType<typeof parseAuxiliarWorkbook>['history'] = {}, auxCompleto=false;
  if(auxB64){ const auxWb=new ExcelJS.Workbook(); await auxWb.xlsx.load(Buffer.from(auxB64,'base64') as unknown as Parameters<typeof auxWb.xlsx.load>[0]); const parsed=parseAuxiliarWorkbook(auxWb,mayorDesde); auxMeta=parsed.meta; auxHistory=parsed.history; auxCompleto=parsed.completo; }
  const grouped=new Map<string,any>();
  for(const m of movs){ const doc=m.fuente.replace(/[^A-Z0-9]/gi,'').replace(/^(FACVAL|FACA|FACB|FAC|OC)(?=\d)/i,''); const key=normalizePartidaKey(doc?`${doc}|${m.nit}`:`REF|${norm(m.ref).replace(/[^A-Z0-9]/g,'').slice(0,40)}|${m.nit}`); let g=grouped.get(key); if(!g){g={clave:key,fecha:m.fecha,fuente:m.fuente,nit:m.nit,ref:m.ref,cargosBs:0,cargosUsd:0,abonosBs:0,abonosUsd:0,amortBs:0,amortUsd:0,amortBsByPeriod:{},amortUsdByPeriod:{},abonoBsByPeriod:{},abonoUsdByPeriod:{}};grouped.set(key,g);} if(m.cuenta==='PREP'){g.cargosBs+=m.debBs;g.cargosUsd+=m.debUsd;g.abonosBs+=m.creBs;g.abonosUsd+=m.creUsd;g.abonoBsByPeriod[m.periodo]=(g.abonoBsByPeriod[m.periodo]||0)+m.creBs;g.abonoUsdByPeriod[m.periodo]=(g.abonoUsdByPeriod[m.periodo]||0)+m.creUsd;} else {const ab=m.creBs-m.debBs, au=m.creUsd-m.debUsd;g.amortBs+=ab;g.amortUsd+=au;g.amortBsByPeriod[m.periodo]=(g.amortBsByPeriod[m.periodo]||0)+ab;g.amortUsdByPeriod[m.periodo]=(g.amortUsdByPeriod[m.periodo]||0)+au;} }
  const [saved]=await q('SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo=$2',[empresaId,per]);
  const savedData=saved?.datos||{}; const savedPartRaw=savedData.partidas||{}; const savedPart=Object.fromEntries(Object.entries(savedPartRaw).map(([k,v])=>[normalizePartidaKey(k),v]));
  const partidas:any[]=[]; const propuestas:any[]=[]; const lineas:any[]=[];
  for(const g of grouped.values()){
    const prior=auxMeta[g.clave]||savedPart[g.clave]||{}; const tipo=prior.tipo||classify(g.ref,g.fuente); const viaPrep=!!NOMINA[tipo]; const inicio=prior.inicio||addMonths(periodo(g.fecha),1); const meses=Math.max(1,Number(prior.meses)||inferMonths(g.ref)); const cuenta=prior.cuenta||accountFor(tipo); const cc=prior.cc||ccFor(tipo,g.ref); const viaPrepFinal=viaPrep||(/COMISION/.test(norm(g.ref))&&/CESTATICKET|BEE|ALIMENTACION|MOVILIDAD|BONIFICACION/.test(norm(g.ref))); const contra=SIN.has(tipo)?AMORT: (viaPrepFinal?PREP:AMORT);
    const cargoBs=viaPrepFinal?g.cargosBs:g.cargosBs-g.abonosBs, cargoUsd=viaPrepFinal?g.cargosUsd:g.cargosUsd-g.abonosUsd;
    const histBs=auxHistory[g.clave]?.[viaPrepFinal?'ABONO':'AMORT']?.BS||0, histUsd=auxHistory[g.clave]?.[viaPrepFinal?'ABONO':'AMORT']?.USD||0;
    const serieBs=viaPrepFinal?g.abonoBsByPeriod:g.amortBsByPeriod, serieUsd=viaPrepFinal?g.abonoUsdByPeriod:g.amortUsdByPeriod;
    const amortPrevBs=histBs+Object.entries(serieBs).filter(([k])=>k<per).reduce((a,[,v])=>a+Number(v),0);
    const amortPrevUsd=histUsd+Object.entries(serieUsd).filter(([k])=>k<per).reduce((a,[,v])=>a+Number(v),0);
    const amortMesBs=Number(serieBs[per]||0), amortMesUsd=Number(serieUsd[per]||0);
    const amortPostBs=Object.entries(serieBs).filter(([k])=>k>per).reduce((a,[,v])=>a+Number(v),0);
    const amortPostUsd=Object.entries(serieUsd).filter(([k])=>k>per).reduce((a,[,v])=>a+Number(v),0);
    const contabilizadoMes=Math.abs(amortMesBs)>0.01||Math.abs(amortMesUsd)>0.01;
    const elapsed=Math.max(0,diffMonths(per,inicio)+1);
    const cuota=(cargo:number,amortPrev:number,amortMes:number,amortPost:number)=>{
      if(SIN.has(tipo)||per<inicio||contabilizadoMes||cargo-amortPrev-amortMes-amortPost<=0.01)return 0;
      const objetivo=cargo*Math.min(elapsed,meses)/meses;
      let v=Math.max(0,Math.min(cargo-amortPrev-amortMes-amortPost,Math.round((objetivo-amortPrev)*100)/100));
      if(cargo-amortPrev-amortMes-amortPost-v<=0.01)v=Math.round((cargo-amortPrev-amortMes-amortPost)*100)/100;
      return v;
    };
    const propBs=cuota(cargoBs,amortPrevBs,amortMesBs,amortPostBs), propUsd=cuota(cargoUsd,amortPrevUsd,amortMesUsd,amortPostUsd);
    const estado=SIN.has(tipo)?'NO AMORTIZA':(contabilizadoMes?'CONTABILIZADO':(per<inicio?`INICIA ${inicio}`:(propBs||propUsd?'PROPUESTO':(cargoBs-amortPrevBs<=0.01&&cargoUsd-amortPrevUsd<=0.01?'AMORTIZADO':'SIN CUOTA'))));
    const p={clave:g.clave,fecha:g.fecha.toISOString().slice(0,10),fuente:g.fuente,nit:g.nit,referencia:g.ref,tipo,cuenta,cc,contrapartida:contra,inicio,meses,cargosBs:g.cargosBs,cargosUsd:g.cargosUsd,ajustesBs:g.abonosBs,ajustesUsd:g.abonosUsd,amortizadoBs:amortPrevBs+amortMesBs,amortizadoUsd:amortPrevUsd+amortMesUsd,amortizadoMesBs:amortMesBs,amortizadoMesUsd:amortMesUsd,saldoBs:cargoBs-amortPrevBs-amortMesBs-amortPostBs-propBs,saldoUsd:cargoUsd-amortPrevUsd-amortMesUsd-amortPostUsd-propUsd,propuestoBs:propBs,propuestoUsd:propUsd,estado}; partidas.push(p);
    if(propBs||propUsd){ propuestas.push({clave:g.clave,bs:propBs,usd:propUsd}); lineas.push({cuenta,cc,nit:g.nit,fuente:g.fuente,referencia:g.ref,debeBs:propBs,debeUsd:propUsd,haberBs:0,haberUsd:0}); lineas.push({cuenta:contra,cc:CC_NEUTRO,nit:g.nit,fuente:g.fuente,referencia:g.ref,debeBs:0,debeUsd:0,haberBs:propBs,haberUsd:propUsd}); }
  }
  if(auxB64 && !auxCompleto) warnings.push('El auxiliar fue leído, pero no contiene las hojas internas _PARTIDAS / _HISTORIAL de la versión V2. Se conservará la clasificación guardada en Neon y no se incorporarán saldos históricos desde ese archivo.');
  if (partidas.some(p => p.cc === 'DISTRIBUCION_INTELIX')) warnings.push('Se identificó la distribución de Intelix desde AMORTIZACION BS. Configure sus porcentajes por centro de costo en el perfil DISTRIBUCION_INTELIX antes de generar el cargador; no se asignarán porcentajes automáticamente.');
  if(movs.some(x=>x.cuenta==='AMORT'&&x.periodo>per)) warnings.push('El mayor contiene amortizaciones posteriores al período seleccionado; revise el corte del archivo.');
  if(mayorDesde>addMonths(per,-11)) warnings.push(`El mayor inicia en ${mayorDesde}; los movimientos anteriores a esa fecha no están disponibles para conciliar.`);
  const totals={cargosBs:sum(partidas,'cargosBs'),cargosUsd:sum(partidas,'cargosUsd'),amortBs:sum(partidas,'amortizadoBs'),amortUsd:sum(partidas,'amortizadoUsd'),propuestoBs:sum(partidas,'propuestoBs'),propuestoUsd:sum(partidas,'propuestoUsd'),saldoBs:sum(partidas,'saldoBs'),saldoUsd:sum(partidas,'saldoUsd')};
  const datos={partidas:Object.fromEntries(partidas.map(p=>[p.clave,{tipo:p.tipo,cuenta:p.cuenta,cc:p.cc,inicio:p.inicio,meses:p.meses}])),resultados:partidas,mayorDesde,asiento,fecha:str(input.fecha||`${per}-01`),auxiliarRecibido:!!auxB64, auxiliarCompleto:auxCompleto, clasificacionDesde: auxB64 ? (auxCompleto ? 'AMORTIZACION BS / historial' : 'Auxiliar parcial') : 'Sin auxiliar', partidasMaestras: Object.keys(auxMeta).length};
  await q(`INSERT INTO amortizaciones_procesos(empresa_id,periodo,datos,actualizado_por,actualizado_en) VALUES($1,$2,$3::jsonb,$4,now()) ON CONFLICT(empresa_id,periodo) DO UPDATE SET datos=EXCLUDED.datos,actualizado_por=EXCLUDED.actualizado_por,actualizado_en=now()`,[empresaId,per,JSON.stringify(datos),acceso.email]);
  return {periodo:per,mayorDesde,partidas,propuestas,lineas,totals,warnings,asiento,auxiliarRecibido:!!auxB64, auxiliarCompleto:auxCompleto};
}
function inferMonths(ref:string){ const s=norm(ref); const m=s.match(/(\d{1,2})\s*MESES?/); return m?Math.min(60,Math.max(1,Number(m[1]))):1; }
function sum(rows:any[],k:string){return rows.reduce((a,r)=>a+Number(r[k]||0),0);}

export async function guardarClasificacionAmortizacion(q:Q, empresaId:number, acceso:Acceso, periodo:string, filas:any[]){
  if(!acceso.conta) throw new Error('Solo Contabilidad puede modificar clasificaciones.');
  const [row]=await q('SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo=$2',[empresaId,periodo]); if(!row) throw new Error('Procese primero el mayor.');
  const data=row.datos||{}; const map=data.partidas||{};
  for(const f of filas||[]){ if(!map[f.clave]) continue; const tipo=str(f.tipo), cuenta=str(f.cuenta), cc=str(f.cc), inicio=str(f.inicio), meses=Math.max(1,Number(f.meses)||1); map[f.clave]={tipo,cuenta,cc,inicio,meses};
    const r=(data.resultados||[]).find((x:any)=>x.clave===f.clave); if(r){ r.tipo=tipo; r.cuenta=cuenta; r.cc=cc; r.inicio=inicio; r.meses=meses; const viaPrep=NOMINA[tipo]||(/COMISION/.test(norm(r.referencia))&&/CESTATICKET|BEE|ALIMENTACION|MOVILIDAD|BONIFICACION/.test(norm(r.referencia))); r.contrapartida=SIN.has(tipo)?AMORT:(viaPrep?PREP:AMORT); if(SIN.has(tipo)){r.propuestoBs=0;r.propuestoUsd=0;r.estado='NO AMORTIZA';} }
  }
  data.partidas=map; await q('UPDATE amortizaciones_procesos SET datos=$3::jsonb,actualizado_por=$4,actualizado_en=now() WHERE empresa_id=$1 AND periodo=$2',[empresaId,periodo,JSON.stringify(data),acceso.email]);
  return {actualizadas:(filas||[]).length};
}
export async function leerHistorialAmortizacion(q:Q,empresaId:number,acceso:Acceso){ if(!acceso.conta) throw new Error('Solo Contabilidad.'); return q('SELECT periodo,actualizado_por,actualizado_en FROM amortizaciones_procesos WHERE empresa_id=$1 ORDER BY periodo DESC',[empresaId]); }

export async function exportarCargadorAmortizacion(q:Q,empresaId:number,acceso:Acceso,periodo:string){
  if(!acceso.conta) throw new Error('Solo Contabilidad puede descargar el cargador.');
  const [row]=await q('SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo=$2',[empresaId,periodo]);
  if(!row) throw new Error('No existe un proceso para ese período.');
  const datos=row.datos||{}; const partidas=datos.resultados||[];
  const wb=new ExcelJS.Workbook(); wb.creator='Apartados Global';
  const cab=wb.addWorksheet('Asiento'); cab.addRow(['Asiento','Paquete','Tipo Asiento','Fecha','Contabilidad']); cab.addRow([datos.asiento||'','CG','CG',new Date(`${datos.fecha||periodo+'-01'}T00:00:00`),'A']);
  const ws=wb.addWorksheet('ND');
  ws.addRow(['Asiento','Consecutivo','Nit','Centro De Costo','Cuenta Contable','Fuente','Referencia','Débito Local','Débito Dólar','Crédito Local','Crédito Dólar']);
  let c=1;
  for(const p of partidas){ if(Number(p.propuestoBs)>0||Number(p.propuestoUsd)>0){
    ws.addRow([datos.asiento||'',c++,p.nit,p.cc,p.cuenta,p.fuente,p.referencia,p.propuestoBs||null,p.propuestoUsd||null,null,null]);
    ws.addRow([datos.asiento||'',c++,p.nit,CC_NEUTRO,p.contrapartida,p.fuente,p.referencia,null,null,p.propuestoBs||null,p.propuestoUsd||null]);
  }}
  const aux=wb.addWorksheet('Auxiliar'); aux.addRow(['CLAVE','FECHA','FUENTE','NIT','REFERENCIA','TIPO','CUENTA DESTINO','CENTRO DE COSTOS','CONTRAPARTIDA','INICIO','MESES','CARGOS BS','CARGOS USD','AMORTIZADO BS','AMORTIZADO USD','PROPUESTO BS','PROPUESTO USD','SALDO BS','SALDO USD','ESTADO']);
  for(const p of partidas) aux.addRow([p.clave,p.fecha,p.fuente,p.nit,p.referencia,p.tipo,p.cuenta,p.cc,p.contrapartida,p.inicio,p.meses,p.cargosBs,p.cargosUsd,p.amortizadoBs,p.amortizadoUsd,p.propuestoBs,p.propuestoUsd,p.saldoBs,p.saldoUsd,p.estado]);
  for(const sh of [ws,aux]){ sh.views=[{state:'frozen',ySplit:1}]; sh.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}}; sh.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF009EE3'}}; sh.columns.forEach(col=>col.width=Math.min(38,Math.max(14,...(col.values||[]).slice(1,12).map(v=>String(v??'').length+2)))); }
  const buf=await wb.xlsx.writeBuffer(); return {nombre:`AMORTIZACION_SOFTLAND_${periodo.replace('-','')}.xlsx`,base64:Buffer.from(buf).toString('base64')};
}
