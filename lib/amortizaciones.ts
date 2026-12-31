import ExcelJS from 'exceljs';
import { REGLAS_AMORT, PENDIENTES_AMORT, type ReglaAmort } from './amortizaciones-reglas';
import { createHash } from 'node:crypto';
import type { Q } from './db';
import { contexto, bitacora, type Acceso } from './servicio';
import { distribucion, reglasMixtas } from './motor';
import { cargadorXlsx } from './sfl';
import { ahoraCaracas, listaCorreos } from './util';

const PREP = '1.2.1.01.1.006', AMORT = '1.2.1.01.2.006', NEUTRO = '00.00.000.00';
const PASAJE_DED='7.1.3.43.1.003', PASAJE_ND='7.1.3.43.1.998';
const CUENTA_RESIDUAL_BS='7.1.3.55.1.001', CUENTA_RESIDUAL_USD='6.1.1.12.1.001';
const COMBUSTIBLE='7.1.3.35.1.001', HERRAGRO='7.1.3.19.1.012', MEMBRESIA='7.1.3.24.1.001', AUT_MERCADEO='REVISION CONTABILIDAD MERCADEO', AUT_ICT='confirmado por Contabilidad (V59.13)';
const TIPOS = ['GASTO','ACTIVO FIJO','TRANSITO','BENEFICIO ALIMENTACION','BEE (BONIFICACION ESPECIAL)','NOMINA'];
const SIN = new Set(['TRANSITO','ACTIVO FIJO']);
const str = (v: unknown) => String(v ?? '').trim();
const norm = (v: unknown) => str(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const asientoCanonico = (v: unknown) => norm(v).replace(/^CG\s*0*(\d+)$/,(_,n:string)=>'CG'+n.replace(/^0+(?=\d)/,''));
const token = (v: unknown) => norm(v).replace(/[^A-Z0-9]/g,'');
const cuentaValida = (v: string) => /^\d+(\.\d+){4,5}$/.test(v);
const periodoValido = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const red = (v:number) => {const n=Math.round((v + Number.EPSILON)*100)/100;return Object.is(n,-0)?0:n;};
const periodo = (d:Date) => d.toISOString().slice(0,7);
const addMonths = (p:string,k:number) => {const [y,m]=p.split('-').map(Number);return periodo(new Date(Date.UTC(y,m-1+k,1)));};
const diffMonths = (a:string,b:string) => {const [y,m]=a.split('-').map(Number),[z,n]=b.split('-').map(Number);return (y-z)*12+m-n;};
function exigir(a:Acceso){if(!a.conta)throw new Error('Solo Contabilidad puede utilizar amortizaciones.');}
function nit(v:unknown){return token(v)||'ND';}
function doc(v:unknown){const t=token(v).replace(/^(FACVAL|FACA|FACB|FAC|OC)(?=\d)/,'');return /^\d+$/.test(t)?t.replace(/^0+(?=\d)/,''):t;}
function claveRef(ref:unknown,n:unknown){return 'REF|'+token(ref)+'|'+nit(n);}
export function normalizarClave(v:unknown):string{const partes=str(v).split('|');if(partes.length>2&&/^CTA:/.test(partes[partes.length-1])){const suf=partes.pop()!,base=normalizarClave(partes.join('|'));return base&&CUENTAS_NOMINA.includes(suf.slice(4))?base+'|'+suf:'';}if(partes.length===3&&norm(partes[0])==='REF')return claveRef(partes[1],partes[2]);if(partes.length===2&&doc(partes[0]))return doc(partes[0])+'|'+nit(partes[1]);return '';}
function centro(v:unknown){const s=norm(v);return s==='DISTRIBUCION DE INTELIX'?'DISTRIBUCION_INTELIX':s.replace(/\s+/g,'_');}
function fecha(v:unknown):Date|null{
  let d:Date;
  if(v instanceof Date)d=v;
  else if(typeof v==='number')d=new Date(Date.UTC(1899,11,30)+v*86400000);
  else {const s=str(v), m=s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);d=m?new Date(Date.UTC(+m[3],+m[2]-1,+m[1])):new Date(s);}
  return Number.isFinite(d.getTime())?d:null;
}
function monto(v:unknown, contexto:string){
  if(v===null||v===undefined||str(v)==='')return 0;
  if(typeof v==='number'&&Number.isFinite(v))return v;
  let s=str(v).replace(/\s/g,'');
  if(s.includes(',')&&s.includes('.'))s=s.lastIndexOf(',')>s.lastIndexOf('.')?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'');
  else if(s.includes(','))s=s.replace(',','.');
  if(!/^[+-]?\d+(\.\d+)?$/.test(s)||!Number.isFinite(Number(s)))throw new Error('Importe inválido en '+contexto+': '+str(v));
  return Number(s);
}
function cell(v:any):any {if(v&&typeof v==='object'&&!(v instanceof Date)){if('result'in v)return cell(v.result);if('text'in v)return v.text;if(Array.isArray(v.richText))return v.richText.map((p:any)=>p.text).join('');}return v;}
function filas(ws:ExcelJS.Worksheet):any[][]{const r:any[][]=[];ws.eachRow({includeEmpty:false},x=>{const v=x.values;r.push(Array.isArray(v)?v.slice(1).map(cell):[]);});return r;}
async function libro(b64:string,soloCatalogo=false){
  if(!b64)throw new Error('Seleccione un archivo Excel.');
  const b=new ExcelJS.Workbook();
  // Catálogo: solo necesitamos los valores de las celdas, no las tablas estructuradas.
  // ExcelJS 4.4.0 puede resolver tableParts a undefined en libros válidos de Excel
  // (worksheet.js:920, lectura de table.name). Omitir ese nodo evita el fallo
  // tanto en la vista previa como en la confirmación, sin modificar el archivo.
  await b.xlsx.load(Buffer.from(b64,'base64') as unknown as Parameters<typeof b.xlsx.load>[0],
    soloCatalogo?{ignoreNodes:['tableParts']}:undefined);
  return b;
}
type Clasif={clave:string;nit:string;proveedor:string;referencia:string;tipo:string;cuenta:string;cc:string;contrapartida:string;inicio:string;meses:number;origenGuardado?:string;cuentaNoDeducible?:string};
type Maestro={empresa:string;cuentas:Map<string,string>;centros:Set<string>;perfiles:Map<string,{cc:string;pct:number}[]>;terceros:Map<string,string>;reglas?:ReglaAmort[]};
const CUENTAS_NOMINA=['7.1.3.22.1.002','7.1.3.22.1.003','2.1.2.09.1.014','2.1.2.09.1.020','2.1.2.09.1.006'];
// Sólo el texto ORIGINAL del movimiento puede identificar una comisión.
function reglaNomina(n:string,referencia:string){
  const ref=norm(referencia);
  if(n!=='J003274445'&&!(n==='ND'&&/^CESTATICKET\b/.test(ref)))return null;
  const com=/\bCOMISION(?:ES)?\b/.test(ref);
  if(/COMBUSTIBLE|GASOIL/.test(ref)&&!com)return null;
  const ali=/\bALIMENTACION\b|\bALEMENTACION\b|\bALIMENTARI[OA]S?\b/.test(ref);
  const bee=/\bBEE\b|BONO DE EMERGENCIA ECONOMICA/.test(ref);
  const nom=/UTILIDAD|MOVILIDAD|NOMINA|BONIFICACION|BONO|PAGO DE TICKET|VACACION|SALARI|SUELDO|PRESTACION|AGUINALDO|QUINCENA|PENSION|COMPENSACION/.test(ref);
  if(!com&&!ali&&!bee&&!nom)return null;
  const cuenta=com?(ali&&!bee?CUENTAS_NOMINA[0]:CUENTAS_NOMINA[1]):bee?CUENTAS_NOMINA[3]:ali?CUENTAS_NOMINA[2]:CUENTAS_NOMINA[4];
  return {cuenta,tipo:com?'GASTO':bee?'BEE (BONIFICACION ESPECIAL)':ali?'BENEFICIO ALIMENTACION':'NOMINA'};
}
function tipoComisionHistorica(c:Clasif):Clasif{
  const r=norm(c.referencia);if((c.nit==='J003274445'||c.nit==='ND'&&/^CESTATICKET\b/.test(r))&&/\bCOMISION(?:ES)?\b/.test(r)&&['7.1.3.22.1.002','7.1.3.22.1.003'].includes(c.cuenta))return {...c,tipo:'GASTO'};
  return c;
}
function validar(c:Clasif){const errors:string[]=[];
  if(!TIPOS.includes(c.tipo))errors.push('Tipo inválido');
  if(!cuentaValida(c.cuenta))errors.push('Cuenta destino inválida');
  if(c.cuentaNoDeducible){
    if(c.tipo!=='GASTO')errors.push('El reparto fiscal solo aplica a gastos');
    if(!cuentaValida(c.cuentaNoDeducible)||c.cuentaNoDeducible===c.cuenta)errors.push('Indique dos cuentas destino distintas y válidas');
    if([PREP,AMORT].some(x=>x===c.cuenta||x===c.cuentaNoDeducible))errors.push('Las dos cuentas deben ser de gasto, no cuentas de cargos diferidos');
    if(!c.cuenta.startsWith('7.')||!c.cuentaNoDeducible.startsWith('7.'))errors.push('Seleccione dos cuentas de gasto del plan contable');
    if(reglaNomina(c.nit,c.referencia))errors.push('El reparto de pasajes no aplica a la nómina ni a las comisiones de nómina');
  }
  if(!c.cc)errors.push('Centro o perfil requerido');
  if(![PREP,AMORT].includes(c.contrapartida))errors.push('Contrapartida inválida');
  if(!periodoValido(c.inicio))errors.push('Inicio inválido');
  if(!Number.isInteger(c.meses)||c.meses<1||c.meses>120)errors.push('Plazo inválido (1 a 120 meses)');
  return errors;
}
export function leerHojaCatalogo(ws:ExcelJS.Worksheet){
  const rows=filas(ws);
  const header=rows.findIndex(r=>{const h=r.map(norm);return ['CLAVE','NIT','TIPO','CUENTA DESTINO','CENTRO DE COSTOS','CONTRAPARTIDA','INICIO','MESES A AMORTIZAR','REFERENCIA','NOMBRE DE NIT'].every(x=>h.includes(x));});
  if(header<0)throw new Error('AMORTIZACION BS no contiene todos los encabezados requeridos.');
  const h=rows[header].map(norm), ix=(s:string)=>h.indexOf(s);
  const documentos=new Map<string,Clasif>();
  for(const row of rows.slice(header+1)){
    if(!str(row[ix('NIT')])&&(!str(row[ix('CLAVE')])||/^TOTAL(?:ES)?$/.test(norm(row[ix('CLAVE')]))))continue;
    const clave=normalizarClave(row[ix('CLAVE')]), n=nit(row[ix('NIT')]);
    if(!clave||!clave.replace(/\|CTA:[^|]+$/,'').endsWith('|'+n))throw new Error('Clave/NIT inválido: '+str(row[ix('CLAVE')]));
    const ini=row[ix('INICIO')];
    const c:Clasif={clave,nit:n,proveedor:str(row[ix('NOMBRE DE NIT')]),referencia:str(row[ix('REFERENCIA')]),tipo:norm(row[ix('TIPO')]),cuenta:str(row[ix('CUENTA DESTINO')]),cc:centro(row[ix('CENTRO DE COSTOS')]),contrapartida:str(row[ix('CONTRAPARTIDA')]),inicio:ini instanceof Date?periodo(ini):str(ini),meses:Number(row[ix('MESES A AMORTIZAR')]),...(str(row[ix('CUENTA NO DEDUCIBLE')])?{cuentaNoDeducible:str(row[ix('CUENTA NO DEDUCIBLE')])}:{})};
    const e=validar(c);if(e.length)throw new Error(clave+': '+e.join('; '));
    const prev=documentos.get(clave);if(prev&&JSON.stringify(prev)!==JSON.stringify(c))throw new Error('Clasificaciones distintas para la misma clave: '+clave);
    documentos.set(clave,c);
  }
  if(!documentos.size)throw new Error('No hay documentos válidos en AMORTIZACION BS.');
  const empresa=rows.slice(0,header).flat().map(str).find(x=>/^EMPRESA\s*:/i.test(x))||'';
  return {documentos:[...documentos.values()],empresa};
}
async function asegurarCuentasFebeca(q:Q,id:number){
  // Códigos indicados por Contabilidad; no sobrescribir el plan oficial.
  const cuentas=[MEMBRESIA,COMBUSTIBLE,HERRAGRO,...CUENTAS_NOMINA].map(cuenta=>[cuenta,'Cuenta '+cuenta+' - descripción pendiente de validar']);
  cuentas.push([PASAJE_DED,'Gastos de Pasajes al Exterior (Pte ded.)'],[PASAJE_ND,'Gastos de Viajes ND']);
  await q("INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) SELECT $1,r.key,r.value FROM jsonb_each_text($2::jsonb) r WHERE EXISTS(SELECT 1 FROM empresas WHERE id=$1 AND codigo='FEBECA') ON CONFLICT(empresa_id,cuenta) DO NOTHING",[id,JSON.stringify(Object.fromEntries(cuentas))]);
}
// Reglas de FEBECA derivadas del catálogo existente, sin modificar las facturas fuente.
function reglasFebeca(ds:Clasif[]):ReglaAmort[]{
  const base=(id:string,nombre:string,tipo:string,cuenta:string,cc:string,contrapartida:string,modo:ReglaAmort['febecaModo'],origen='',nomina=''):ReglaAmort=>({id,nombre,tipo,cuenta,cc,contrapartida,meses:0,activo:true,nomina,nits:[],terminos:[],recurrente:true,documentos:{},febecaModo:modo,febecaOrigen:origen,febecaBase:{cuenta,cc,contrapartida}});
  const reglas=[
    ...CUENTAS_NOMINA.map((cuenta,i)=>base('feb_nomina_'+token(cuenta),['Comisión de alimentación','Otras comisiones','Pago de alimentación','BEE','Demás nómina'][i],i<2?'GASTO':i===2?'BENEFICIO ALIMENTACION':i===3?'BEE (BONIFICACION ESPECIAL)':'NOMINA',cuenta,i<2?'':NEUTRO,PREP,'motor','Regla Contabilidad CESTATICKET',cuenta)),
    base('feb_membresias','Membresías y cuotas · nuevas coincidencias','GASTO',MEMBRESIA,'',AMORT,'motor','Regla Contabilidad membresías y cuotas'),
    base('feb_embarques','Embarques · tránsito','TRANSITO',PREP,NEUTRO,AMORT,'motor','Regla Contabilidad embarques'),
    base('feb_venruedas','VENRUEDAS · alquiler','GASTO','7.1.3.47.1.001','01.01.089.01',AMORT,'motor','Regla Contabilidad alquiler VENRUEDAS'),
    base('feb_gasoil','Gasoil de planta eléctrica','GASTO',COMBUSTIBLE,'DISTRIBUCION_GASOIL',AMORT,'motor','Regla Contabilidad gasoil'),
    base('feb_combustible','Combustible de vehículos','GASTO',COMBUSTIBLE,'',AMORT,'motor','Regla Contabilidad combustible vehículos'),
    base('feb_mercadeo','HERRAGRO · amortización manual Mercadeo','GASTO',HERRAGRO,'',AMORT,'mercadeo')
  ];
  for(const r of reglas.filter(r=>r.nomina&&r.tipo==='GASTO')){
    const ccs=[...new Set(ds.filter(d=>d.nit==='J003274445'&&d.cuenta===r.nomina&&d.cc&&d.cc!==NEUTRO).map(d=>d.cc))];
    if(ccs.length===1)r.cc=ccs[0];
  }
  const mapa=new Map(reglas.map(r=>[r.id,r]));
  for(const d of ds){
    if(d.cuentaNoDeducible)continue; // excepción por documento: no convertir su mitad en regla de cuenta única
    if(d.clave==='CICOMP001414|J000033927'&&/OBSEQUIO.*HERRAGRO/.test(norm(d.referencia)))continue;
    const nom=reglaNomina(d.nit,d.referencia);
    if(nom){const r=reglas.find(x=>x.nomina===nom.cuenta)!;r.documentos[d.clave]={inicio:d.inicio,meses:d.meses,revision:''};continue;}
    const key='feb_hist_'+createHash('sha256').update(JSON.stringify([d.nit==='ND'?d.clave:d.nit,d.tipo,d.cuenta,d.cc,d.contrapartida])).digest('hex').slice(0,24);
    let r=mapa.get(key);
    if(!r){r=base(key,(d.proveedor||d.nit)+' · '+d.nit+' · '+d.cuenta+' / '+d.cc,d.tipo,d.cuenta,d.cc,d.contrapartida,'historico');r.nits=[d.nit];mapa.set(key,r);}
    r.documentos[d.clave]={inicio:d.inicio,meses:d.meses,revision:''};
  }
  return [...mapa.values()];
}
function reglaFebecaPara(g:Grupo,c:Clasif,guardada:Clasif|undefined,auto:{origen:string}|null,m:Maestro){
  if(m.empresa!=='FEBECA'||c.cuentaNoDeducible)return undefined;
  const rs=m.reglas||[];
  if(g.nomina)return rs.find(r=>r.nomina===g.nomina!.cuenta);
  // Las excepciones individuales conservan prioridad respecto a la regla del grupo original.
  if(guardada)return rs.find(r=>r.febecaModo==='historico'&&Object.hasOwn(r.documentos,guardada.clave));
  const motor=rs.find(r=>r.febecaModo==='motor'&&!r.nomina&&r.febecaOrigen===auto?.origen);
  if(motor)return motor;
  if(!auto?.origen.startsWith('Histórico:')||g.nit==='ND')return undefined;
  const hist=rs.filter(r=>r.febecaModo==='historico'&&r.nits.includes(g.nit)&&r.tipo===c.tipo&&r.febecaBase?.cuenta===c.cuenta&&resolverCentro(r.febecaBase.cc,m).codigo===resolverCentro(c.cc,m).codigo&&r.febecaBase.contrapartida===c.contrapartida);
  return hist.length===1?hist[0]:undefined;
}
async function maestros(q:Q,id:number):Promise<Maestro>{
  const cuentas=new Map<string,string>((await q('SELECT cuenta,descripcion FROM plan_cuentas WHERE empresa_id=$1',[id])).map(r=>[r.cuenta,r.descripcion]));
  const centros=new Set<string>((await q('SELECT cc FROM centros_costo WHERE empresa_id=$1',[id])).map(r=>r.cc));
  const terceros=new Map<string,string>();const nombres=await q('SELECT nit,razon_social FROM terceros WHERE empresa_id=$1',[id]);
  for(const row of nombres)if(row.nit===nit(row.nit)&&row.razon_social)terceros.set(row.nit,row.razon_social);
  for(const row of nombres)if(!terceros.has(nit(row.nit))&&row.razon_social)terceros.set(nit(row.nit),row.razon_social);
  const perfiles=new Map<string,{cc:string;pct:number}[]>();
  for(const r of await q('SELECT codigo,cc,pct FROM distribuciones WHERE empresa_id=$1 ORDER BY codigo,orden,cc',[id])){
    const arr=perfiles.get(r.codigo)||[];arr.push({cc:r.cc,pct:Number(r.pct)});perfiles.set(r.codigo,arr);
  }
  const ctx=await contexto(q,id,false,true);
  for(const codigo of ['HC_TOTAL','HC_SIN_LOG',...Object.keys(reglasMixtas(ctx.cfg))]){
    try{perfiles.set(codigo,distribucion(ctx,codigo).filter(x=>x.pct>0));}catch{perfiles.set(codigo,[]);}
  }
  const [empresa]=await q('SELECT codigo FROM empresas WHERE id=$1',[id]);
  const codigo=empresa?.codigo||'';
  if(codigo==='PRISMA'&&!terceros.has('J505859617'))terceros.set('J505859617','KUENTRO ORG, C.A.');
  const overrides=new Map((await q('SELECT codigo,cambios FROM amortizaciones_reglas WHERE empresa_id=$1',[id])).map(r=>[r.codigo,r.cambios]));
  const base=codigo==='FEBECA'?reglasFebeca(await docs(q,id)):REGLAS_AMORT[codigo]||[];
  const reglas=base.map(r=>({...r,...(overrides.get(r.id)||{}),...(codigo==='FEBECA'?{febecaCampos:Object.keys(overrides.get(r.id)||{})}:{})})) as ReglaAmort[];
  return {empresa:codigo,cuentas,centros,perfiles,terceros,reglas};
}
function reparto(cc:string,m:Maestro):{cc:string;pct:number}[]|null{
  if(m.centros.has(cc)||cc===NEUTRO)return [{cc,pct:1}];
  const p=m.perfiles.get(cc);if(!p?.length||new Set(p.map(x=>x.cc)).size!==p.length||p.some(x=>!m.centros.has(x.cc)||!Number.isFinite(x.pct)||!(x.pct>0)))return null;
  const total=p.reduce((s,x)=>s+x.pct,0);
  if(Math.abs(total-1)>0.00005&&Math.abs(total-100)>0.005)return null;
  return p.map(x=>({cc:x.cc,pct:x.pct/total}));
}
// El maestro es la fuente única. Solo resolver alias históricos conocidos;
 // nunca elegir arbitrariamente entre dos perfiles ni reemplazar un código existente.
function resolverCentro(cc:string,m:Maestro){
  if(m.centros.has(cc)||cc===NEUTRO||m.perfiles.has(cc))return {codigo:cc,motivo:''};
  const alias=token(cc);
  const familia= /^(?:DISTRIBUCION(?:DE)?)?INTELIX$/.test(alias)?'INTELIX':/^(?:DISTRIBUCION(?:DE)?)?GASOIL$/.test(alias)?'GASOIL':'';
  if(!familia)return {codigo:cc,motivo:''};
  const nombres=[...m.perfiles.keys()].filter(k=>new RegExp('^(?:DISTRIBUCION(?:DE)?)?'+familia+'$').test(token(k)));
  if(nombres.length===1)return {codigo:nombres[0],motivo:''};
  return {codigo:cc,motivo:nombres.length>1?'Varios perfiles coinciden: '+nombres.join(', ')+'; seleccione el correcto':'Perfil '+cc+' no encontrado en Distribuciones de '+m.empresa};
}
function explicarCentro(cc:string,m:Maestro){
  return m.perfiles.has(cc)?'Perfil '+cc+' inválido: revise centros y suma al 100% en Distribuciones':'Centro/perfil '+(cc||'(sin seleccionar)')+' no existe en '+m.empresa;
}
async function leerArchivo(q:Q,id:number,b64:string,workbook?:ExcelJS.Workbook){
  const b=workbook||await libro(b64,true),ws=b.getWorksheet('AMORTIZACION BS');if(!ws)throw new Error('Seleccione el auxiliar revisado con la hoja AMORTIZACION BS.');
  const r=leerHojaCatalogo(ws);
  const [emp]=await q('SELECT codigo FROM empresas WHERE id=$1',[id]);
  // Los tres catálogos importables identifican la casa en LEEME, no sobre sus encabezados.
  const titulo = norm(cell(b.getWorksheet('LEEME')?.getCell('A1').value));
  const casaLeeme = titulo.match(/^CATALOGO DE AMORTIZACIONES\s*-\s*(FEBECA|BEVAL|SILLACA|PRISMA)$/)?.[1];
  if(r.empresa&&emp&&!token(r.empresa.replace(/^EMPRESA\s*:/i,'')).startsWith(token(emp.codigo)))throw new Error('El auxiliar corresponde a '+r.empresa+', no a '+emp.codigo+'.');
  if(casaLeeme&&emp&&casaLeeme!==emp.codigo)throw new Error('El auxiliar corresponde a '+casaLeeme+', no a '+emp.codigo+'.');
  if(emp?.codigo==='FEBECA'&&r.documentos.some(d=>d.cuentaNoDeducible&&(d.cuenta!==PASAJE_DED||d.cuentaNoDeducible!==PASAJE_ND)))throw new Error('FEBECA: utilice las cuentas de pasajes al exterior aprobadas.');
  if(r.documentos.some(d=>d.cuentaNoDeducible)&&!['FEBECA','BEVAL','SILLACA','PRISMA'].includes(emp?.codigo))throw new Error('Reparto fiscal 50/50 disponible solo para las casas venezolanas.');
  return emp?.codigo==='FEBECA'?r.documentos.map(tipoComisionHistorica):r.documentos;
}
// Una copia exacta de la regla semilla importada desde los Excel anteriores no
// es una decisión individual nueva. Dejar la regla editable como fuente única.
function copiaReglaBase(empresa:string,d:Clasif){
  if(d.cuentaNoDeducible||d.origenGuardado!=='AMORTIZACION BS')return false;
  const coincidencias=(REGLAS_AMORT[empresa]||[]).filter(r=>Object.hasOwn(r.documentos,d.clave));
  if(coincidencias.length!==1)return false;
  const r=coincidencias[0],x=r.documentos[d.clave];
  return !x.revision&&r.tipo===d.tipo&&r.cuenta===d.cuenta&&r.cc===d.cc&&r.contrapartida===d.contrapartida&&x.inicio===d.inicio&&(r.meses||x.meses)===d.meses;
}
function coberturaReglas(ds:Clasif[],m:Maestro){
  const importados=new Map(ds.map(d=>[d.clave,d]));
  const claves=new Set<string>();
  const reglas=(m.reglas||[]).map(r=>{
    const detalle=Object.entries(r.documentos).map(([clave,x])=>{
      claves.add(clave);
      const d=importados.get(clave),n=clave.replace(/\|CTA:[^|]+$/,'').split('|').at(-1)||'ND';
      const copia=d&&copiaReglaBase(m.empresa,d);
      return {clave,nit:n,proveedor:m.terceros.get(n)||d?.proveedor||'',referencia:d?.referencia||'',inicio:x.inicio,meses:r.meses||x.meses,revision:x.revision,
        fuente:d?(m.empresa==='FEBECA'?'Catálogo histórico':copia?'Regla · copia importada':'Registro individual'):'Regla incorporada'};
    });
    return {...r,documentosCount:detalle.length,validacion:validacionRegla(r,m),detalle};
  });
  const pendientes=(PENDIENTES_AMORT[m.empresa]||[]).map(clave=>({clave,nit:clave.split('|').at(-1)||'ND'})).map(x=>({...x,proveedor:m.terceros.get(x.nit)||'',registroIndividual:importados.has(x.clave)}));
  const cuentasFaltantes=[...new Set(reglas.filter(r=>r.tipo).flatMap(r=>[r.cuenta,r.contrapartida]).filter(c=>cuentaValida(c)&&!m.cuentas.has(c)))].sort();
  return {reglas,cobertura:{reglas:reglas.length,vinculados:claves.size,importados:ds.length,coincidentes:ds.filter(d=>claves.has(d.clave)).length,soloReglas:[...claves].filter(k=>!importados.has(k)).length,
    soloIndividuales:ds.filter(d=>!claves.has(d.clave)).length,pendientes,cuentasFaltantes}};
}
// Incorporar únicamente códigos ya confirmados; nunca inventar CC ni modificar
// descripciones oficiales del plan. Operación voluntaria, idempotente por casa.
export async function incorporarCuentasReglasAmortizacion(q:Q,id:number,a:Acceso){
  exigir(a);const m=await maestros(q,id);
  if(!Object.hasOwn(REGLAS_AMORT,m.empresa))throw new Error('Esta función corresponde a BEVAL, SILLACA o PRISMA.');
  const cuentas=coberturaReglas([],m).cobertura.cuentasFaltantes;
  if(cuentas.length)await q(`INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion)
    SELECT $1,x.cuenta,'Cuenta '||x.cuenta||' - descripción pendiente de validar'
    FROM jsonb_array_elements_text($2::jsonb) AS x(cuenta)
    ON CONFLICT(empresa_id,cuenta) DO NOTHING`,[id,JSON.stringify(cuentas)]);
  if(cuentas.length)await bitacora(q,id,a.email,'CUENTAS REGLAS AMORTIZACION',cuentas.join(', '));
  return {incorporadas:cuentas.length};
}
function resumen(ds:Clasif[],m:Maestro){
  ds=ds.map(d=>({...d,cc:resolverCentro(d.cc,m).codigo}));
  const proveedores=new Map<string,{nit:string;proveedor:string;documentos:number;cuentas:Set<string>}>();
  const cuentas=new Map<string,Set<string>>();
  for(const d of ds){
    const p=proveedores.get(d.nit)||{nit:d.nit,proveedor:m.terceros.get(d.nit)||d.proveedor,documentos:0,cuentas:new Set<string>()};
    p.documentos++;proveedores.set(d.nit,p);
    for(const cuenta of [d.cuenta,d.cuentaNoDeducible].filter((x):x is string=>!!x)){
      p.cuentas.add(cuenta);
      const ns=cuentas.get(cuenta)||new Set<string>();ns.add(d.nit);cuentas.set(cuenta,ns);
    }
  }
  return {...coberturaReglas(ds,m),total:ds.length,proveedores:[...proveedores.values()].map(p=>({...p,cuentas:p.cuentas.size})).sort((a,b)=>a.proveedor.localeCompare(b.proveedor)),
    cuentas:[...cuentas.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([cuenta,ns])=>({cuenta,descripcion:m.cuentas.get(cuenta)||'Pendiente de incorporar',proveedores:ns.size,registrada:m.cuentas.has(cuenta)})),
    documentos:ds.sort((a,b)=>a.nit.localeCompare(b.nit)||a.clave.localeCompare(b.clave)),pendientesCentro:[...new Set(ds.filter(d=>!SIN.has(d.tipo)&&!reparto(d.cc,m)).map(d=>d.cc))],
    cuentasFaltantes:[...new Set(ds.flatMap(d=>[d.cuenta,d.contrapartida,d.cuentaNoDeducible||'']).filter(c=>c&&!m.cuentas.has(c)))].sort(),centros:[...m.centros],perfiles:[...m.perfiles.keys()],detallePerfiles:[...m.perfiles].map(([codigo,filas])=>{const p=reparto(codigo,m),total=filas.reduce((sum,x)=>sum+x.pct,0);return {codigo,valida:!!p,filas:p?p.map(x=>({...x,pct:x.pct*100})):filas.map(x=>({...x,pct:total<=1.01?x.pct*100:x.pct})),motivo:p?'':explicarCentro(codigo,m)};}),plan:[...m.cuentas].map(([cuenta,descripcion])=>({cuenta,descripcion})),tipos:TIPOS};
}
async function guardarDocs(q:Q,id:number,a:Acceso,ds:Clasif[],fuente:string){
  await q(`INSERT INTO amortizaciones_documentos(empresa_id,clave,nit,proveedor,referencia,tipo,cuenta,cc,contrapartida,inicio,meses,cuenta_no_deducible,fuente,actualizado_por)
    SELECT $1,r.clave,r.nit,r.proveedor,r.referencia,r.tipo,r.cuenta,r.cc,r.contrapartida,r.inicio,r.meses,NULLIF(r."cuentaNoDeducible",''),$3,$4
    FROM jsonb_to_recordset($2::jsonb) AS r(clave text,nit text,proveedor text,referencia text,tipo text,cuenta text,cc text,contrapartida text,inicio text,meses int,"cuentaNoDeducible" text)
    ON CONFLICT(empresa_id,clave) DO UPDATE SET nit=EXCLUDED.nit,proveedor=EXCLUDED.proveedor,referencia=EXCLUDED.referencia,tipo=EXCLUDED.tipo,cuenta=EXCLUDED.cuenta,cc=EXCLUDED.cc,contrapartida=EXCLUDED.contrapartida,inicio=EXCLUDED.inicio,meses=EXCLUDED.meses,cuenta_no_deducible=EXCLUDED.cuenta_no_deducible,fuente=EXCLUDED.fuente,actualizado_por=EXCLUDED.actualizado_por,actualizado_en=now()
    WHERE EXCLUDED.fuente <> 'REVISION CONTABILIDAD ASISTENTE' AND (EXCLUDED.fuente <> 'AMORTIZACION BS' OR (amortizaciones_documentos.fuente NOT LIKE 'REVISION CONTABILIDAD%' AND (amortizaciones_documentos.cuenta_no_deducible IS NULL OR EXCLUDED.cuenta_no_deducible IS NOT DISTINCT FROM amortizaciones_documentos.cuenta_no_deducible)))`,[id,JSON.stringify(ds),fuente,a.email]);
}
async function docs(q:Q,id:number):Promise<Clasif[]>{const rows:Clasif[]=await q('SELECT clave,nit,proveedor,referencia,tipo,cuenta,cc,contrapartida,inicio,meses,cuenta_no_deducible AS "cuentaNoDeducible",fuente AS "origenGuardado" FROM amortizaciones_documentos WHERE empresa_id=$1 ORDER BY clave',[id]);const [emp]=await q('SELECT codigo FROM empresas WHERE id=$1',[id]);const ds=rows.map(({cuentaNoDeducible,...d})=>cuentaNoDeducible?{...d,cuentaNoDeducible}:d);return emp?.codigo==='FEBECA'?ds.map(tipoComisionHistorica):ds;}
// El auxiliar de salida es un reporte, no un catálogo revisado. Usarlo como
// lista de claves para incorporar códigos respaldados por el catálogo vigente,
// sin guardar clasificaciones, montos, plazos ni asientos desde un reporte.
type MaestroAuxiliar={empresa:string;periodo:string;filas:number;vinculadas:number;sinCoincidencia:number;diferencias:number;cuentas:string[];centros:string[];perfilesPendientes:string[];centroSinDefinir:number;huella:string};
const ccFijo=(cc:string)=>/^\d{2}\.\d{2}\.\d{3}\.\d{2}$/.test(cc)&&cc!==NEUTRO;
async function maestrosDesdeAuxiliar(q:Q,id:number,b:ExcelJS.Workbook,m:Maestro):Promise<MaestroAuxiliar|null>{
  if(b.getWorksheet('AMORTIZACION BS'))return null;
  const sh=b.getWorksheet('Auxiliar'),summary=b.getWorksheet('Resumen');
  if(!sh||!summary||norm(cell(summary.getCell('A1').value))!=='AMORTIZACION DE CARGOS DIFERIDOS')return null;
  const match=str(cell(summary.getCell('A2').value)).match(/^\s*([^|]+?)\s*\|\s*(\d{4}-\d{2})\s*\|/);
  if(!match||!periodoValido(match[2]))throw new Error('No se pudo identificar la casa y período del auxiliar generado.');
  if(norm(match[1])!==norm(m.empresa))throw new Error('El auxiliar corresponde a '+match[1]+', no a '+m.empresa+'.');
  const rows=filas(sh),h=rows[0]?.map(norm)||[],ix=(k:string)=>h.indexOf(k);
  if(!['CLAVE','NIT','FECHA','REFERENCIA','TIPO','CUENTA DESTINO','CENTRO DE COSTOS','CONTRAPARTIDA','ESTADO'].every(k=>h.includes(k)))throw new Error('La hoja Auxiliar no contiene las columnas originales de la aplicación.');
  const cat=new Map((await docs(q,id)).map(d=>[d.clave,d])),rs=m.reglas||[];
  const cuentas=new Set<string>(),centros=new Set<string>(),perfilesPendientes=new Set<string>(),vistas=new Set<string>();
  let vinculadas=0,sinCoincidencia=0,diferencias=0,centroSinDefinir=0;
  for(const row of rows.slice(1)){
    const key=normalizarClave(row[ix('CLAVE')]),n=nit(row[ix('NIT')]),ref=str(row[ix('REFERENCIA')]);
    if(!key||!key.replace(/\|CTA:[^|]+$/,'').endsWith('|'+n))throw new Error('Clave/NIT inválido en Auxiliar: '+str(row[ix('CLAVE')]));
    if(vistas.has(key))throw new Error('Clave repetida en Auxiliar: '+key);vistas.add(key);
    const f=str(row[ix('FECHA')]),ejercicio=f>='2026-07-01'&&f<'2027-07-01';
    if(ejercicio&&(PENDIENTES_AMORT[m.empresa]||[]).includes(key)){sinCoincidencia++;continue;}
    const base=key.replace(/\|CTA:[^|]+$/,''),nom=reglaNomina(n,ref);
    const exact=rs.filter(r=>(ejercicio||m.empresa==='FEBECA')&&(Object.hasOwn(r.documentos,key)||Object.hasOwn(r.documentos,base)&&!r.nomina));
    const recurrentes=rs.filter(r=>r.recurrente&&(r.nomina?nom?.cuenta===r.nomina:m.empresa!=='FEBECA'&&r.nits.includes(n)&&r.terminos.every(t=>norm(ref).includes(t))));
    const candidates=exact.length?exact:recurrentes;
    const guardada=cat.get(key);
    // La misma prioridad que el motor de las otras casas. Para FEBECA
    // sólo se aceptan documentos históricos o coincidencias inequívocas de nómina.
    const c=guardada&&!(ejercicio&&copiaReglaBase(m.empresa,guardada))&&m.empresa!=='FEBECA'?guardada:
      candidates.length===1&&candidates[0].activo?candidates[0]:m.empresa==='FEBECA'&&!candidates.length?guardada:undefined;
    if(!c||!TIPOS.includes(c.tipo)||!cuentaValida(c.cuenta)||![PREP,AMORT].includes(c.contrapartida)){sinCoincidencia++;continue;}
    const cc=resolverCentro(c.cc,m).codigo;
    vinculadas++;
    // Las cuentas y centros provienen de c (catálogo), jamás de una celda
    // desconocida del reporte. Diferencias sólo se informan en la vista previa.
    if(str(row[ix('CUENTA DESTINO')])!==c.cuenta||centro(row[ix('CENTRO DE COSTOS')])!==cc||str(row[ix('CONTRAPARTIDA')])!==c.contrapartida)diferencias++;
    for(const cuenta of [c.cuenta,c.contrapartida,...('cuentaNoDeducible' in c&&typeof c.cuentaNoDeducible==='string'&&c.cuentaNoDeducible?[c.cuentaNoDeducible]:[])])if(!m.cuentas.has(cuenta))cuentas.add(cuenta);
    if(!cc){if(!SIN.has(c.tipo))centroSinDefinir++;}
    else if(m.perfiles.has(cc)){if(!reparto(cc,m))perfilesPendientes.add(cc);}
    else if(ccFijo(cc)){if(!m.centros.has(cc))centros.add(cc);}
    else if(cc!==NEUTRO&&!reparto(cc,m))perfilesPendientes.add(cc);
  }
  if(!vistas.size)throw new Error('El auxiliar no contiene partidas.');
  const datos={empresa:m.empresa,periodo:match[2],filas:vistas.size,vinculadas,sinCoincidencia,diferencias,cuentas:[...cuentas].sort(),centros:[...centros].sort(),perfilesPendientes:[...perfilesPendientes].sort(),centroSinDefinir};
  return {...datos,huella:createHash('sha256').update(JSON.stringify(datos)).digest('hex')};
}
async function guardarMaestrosAuxiliar(q:Q,id:number,a:Acceso,x:MaestroAuxiliar,opciones:any){
  if(opciones?.huella!==x.huella)throw new Error('La vista previa no está vigente. Valide el auxiliar nuevamente antes de confirmar.');
  const centros=opciones?.incorporarCentros===true?x.centros:[];
  await q(`INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion)
    SELECT $1,c,'Cuenta '||c||' - descripción pendiente de validar'
    FROM jsonb_array_elements_text($2::jsonb) AS v(c)
    ON CONFLICT(empresa_id,cuenta) DO NOTHING`,[id,JSON.stringify(x.cuentas)]);
  // No activar centros nuevos para distribuciones de personal sin conocer
  // colaboradores reales ni atributos. Sólo quedan disponibles como CC directos.
  await q(`INSERT INTO centros_costo(empresa_id,cc,descripcion,colaboradores,es_logistica,participa)
    SELECT $1,c,'Centro '||c||' - descripción pendiente de validar',0,false,false
    FROM jsonb_array_elements_text($2::jsonb) AS v(c)
    ON CONFLICT(empresa_id,cc) DO NOTHING`,[id,JSON.stringify(centros)]);
  const cuentasOk=await q('SELECT cuenta FROM plan_cuentas WHERE empresa_id=$1 AND cuenta=ANY($2::text[])',[id,x.cuentas]);
  const centrosOk=await q('SELECT cc FROM centros_costo WHERE empresa_id=$1 AND cc=ANY($2::text[])',[id,centros]);
  if(cuentasOk.length!==x.cuentas.length||centrosOk.length!==centros.length)throw new Error('No se verificó la incorporación de todos los códigos.');
  await bitacora(q,id,a.email,'MAESTROS DESDE AUXILIAR AMORTIZACION',x.periodo+' · cuentas '+x.cuentas.join(', ')+' · centros '+centros.join(', '));
  return {total:0,documentos:[],proveedores:0,cuentas:cuentasOk.length,faltantes:[],cuentasFaltantes:[],tipoImportacion:'maestrosAuxiliar',centrosIncorporados:centrosOk.length};
}
export async function previaCatalogoAmortizacion(q:Q,id:number,a:Acceso,b64:string){
  exigir(a);const b=await libro(b64,true),m=await maestros(q,id);
  const x=await maestrosDesdeAuxiliar(q,id,b,m);
  if(x)return {...resumen([],m),tipoImportacion:'maestrosAuxiliar',maestrosAuxiliar:x};
  return {...resumen(await leerArchivo(q,id,b64,b),m),tipoImportacion:'catalogo',maestrosAuxiliar:undefined};
}
export async function importarCatalogoAmortizacion(q:Q,id:number,a:Acceso,b64:string,opciones?:any){
  exigir(a);
  let etapa='lectura y validación del Excel';
  try{
    const libroExcel=await libro(b64,true);
    if(!libroExcel.getWorksheet('AMORTIZACION BS')){
      await bloquearSemana(q,id);
      const x=await maestrosDesdeAuxiliar(q,id,libroExcel,await maestros(q,id));
      if(x){etapa='incorporación de maestros a partir del auxiliar';await sinAbierto(q,id);return await guardarMaestrosAuxiliar(q,id,a,x,opciones);}
    }
    const ds=await leerArchivo(q,id,b64,libroExcel);
    if(!ds.length)throw new Error('El archivo no contiene documentos para importar.');
    if(ds.some(d=>d.cuentaNoDeducible)){
      await bloquearSemana(q,id);await sinAbierto(q,id);
      const existentes=new Map((await docs(q,id)).map(d=>[d.clave,d]));
      for(const d of ds.filter(d=>d.cuentaNoDeducible)){
        const previo=existentes.get(d.clave);
        if(previo&&(previo.cuentaNoDeducible!==d.cuentaNoDeducible||previo.cuenta!==d.cuenta))throw new Error(d.clave+': configure o cambie el reparto desde Amortización semanal para validar el historial.');
      }
    }
    const cuentas=[...new Set(ds.flatMap(d=>[d.cuenta,d.contrapartida,d.cuentaNoDeducible||'']).filter(Boolean))];
    const proveedores=new Map<string,string>();for(const d of ds)if(d.nit!=='ND'&&d.proveedor)proveedores.set(d.nit,d.proveedor);
    etapa='incorporación de cuentas';
    await q(`INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion)
         SELECT $1, x.cuenta, 'Cuenta '||x.cuenta||' - descripción pendiente de validar'
         FROM jsonb_array_elements_text($2::jsonb) AS x(cuenta)
         ON CONFLICT(empresa_id,cuenta) DO NOTHING`,[id,JSON.stringify(cuentas)]);
    etapa='incorporación de proveedores';
    await q(`INSERT INTO terceros(empresa_id,nit,razon_social)
         SELECT $1, kv.key, kv.value FROM jsonb_each_text($2::jsonb) AS kv(key,value)
         ON CONFLICT(empresa_id,nit) DO UPDATE SET razon_social=EXCLUDED.razon_social
         WHERE terceros.razon_social=''`,[id,JSON.stringify(Object.fromEntries(proveedores))]);
    etapa='guardado de documentos';
    await guardarDocs(q,id,a,ds,'AMORTIZACION BS');
    // Verificación deliberadamente ligera dentro de la transacción. No llamar aquí
    // a leerCatalogoAmortizacion/maestros/contexto: una incidencia en centros,
    // distribuciones o reglas no debe revertir la importación del catálogo.
    etapa='verificación directa de documentos';
    const claves=ds.map(d=>d.clave);
    const guardadas=await q(`SELECT clave FROM amortizaciones_documentos
      WHERE empresa_id=$1 AND clave = ANY($2::text[])`,[id,claves]);
    const setGuardadas=new Set(guardadas.map((r:any)=>String(r.clave)));
    const faltantes=claves.filter(k=>!setGuardadas.has(k));
    if(faltantes.length)throw new Error('No se verificaron '+faltantes.length+' documentos: '+faltantes.slice(0,10).join(', '));
    etapa='verificación directa de cuentas';
    const cuentasGuardadas=await q(`SELECT cuenta FROM plan_cuentas
      WHERE empresa_id=$1 AND cuenta = ANY($2::text[])`,[id,cuentas]);
    const setCuentas=new Set(cuentasGuardadas.map((r:any)=>String(r.cuenta)));
    const cuentasFaltantes=cuentas.filter(c=>!setCuentas.has(c));
    if(cuentasFaltantes.length)throw new Error('Quedaron cuentas sin incorporar: '+cuentasFaltantes.join(', '));
    const proveedoresGuardados=await q(`SELECT nit FROM terceros
      WHERE empresa_id=$1 AND nit = ANY($2::text[])`,[id,[...proveedores.keys()]]);
    return {total:ds.length,documentos:ds.map(d=>({clave:d.clave,nit:d.nit})),
      proveedores:proveedoresGuardados.length,cuentas:cuentasGuardadas.length,
      faltantes:[],cuentasFaltantes:[]};
  }catch(e:any){
    const detalle=e?.message||String(e);
    throw new Error('No se pudo completar la importación del catálogo durante '+etapa+'. '+detalle);
  }
}
export async function leerCatalogoAmortizacion(q:Q,id:number,a:Acceso){exigir(a);const ds=await docs(q,id);return resumen(ds,await maestros(q,id));}

const esResidualImportado=(v:{ref:string})=>/\bAJUSTE RESIDUAL (?:BS|USD)\b/.test(norm(v.ref));
type Movimiento={asiento?:string;cc?:string;fecha:string;periodo:string;cuenta:string;fuente:string;nit:string;ref:string;debBs:number;creBs:number;debUsd:number;creUsd:number};
function moneda(h:string[],op:'D'|'C',usd:boolean){return h.findIndex(x=>(op==='D'?/DEBIT|DEBE|CARGO/:/CREDIT|HABER|ABONO/).test(x)&&(usd?/DOLAR|\bUSD\b|\bDIVISA\b|US\$/:/\bBS\b|\bVES\b|BOLIVAR|LOCAL/).test(x));}
export function leerMayor(wb:ExcelJS.Workbook,per:string,desde:string,soloPrep=false,todasCuentas=false,permitirSoloAmort=false){
  const movs:Movimiento[]=[];let posteriores=0;const hojas:string[]=[];const cuentas=new Set<string>();
  for(const ws of wb.worksheets){
    const rows=filas(ws);const hi=rows.findIndex(r=>{const h=r.map(norm);return h.includes('FECHA')&&h.some(x=>x.includes('FUENTE'))&&h.some(x=>x==='NIT'||x==='N.I.T.');});
    if(hi<0)continue;
    const h=rows[hi].map(norm), ix=(s:string)=>h.findIndex(x=>x===s||x.startsWith(s+' '));
    const c={fecha:ix('FECHA'),asiento:ix('ASIENTO'),cc:ix('CENTRO DE COSTO')>=0?ix('CENTRO DE COSTO'):ix('CENTRO COSTO'),fuente:ix('FUENTE'),nit:h.indexOf('NIT')>=0?h.indexOf('NIT'):h.indexOf('N.I.T.'),ref:ix('REFERENCIA'),cuenta:ix('CUENTA CONTABLE')>=0?ix('CUENTA CONTABLE'):h.indexOf('CUENTA'),db:moneda(h,'D',false),cb:moneda(h,'C',false),du:moneda(h,'D',true),cu:moneda(h,'C',true)};
    const sheetAccount=[PREP,AMORT].find(a=>token(ws.name)===token(a));
    if(soloPrep&&c.asiento<0)throw new Error('El mayor semanal debe incluir la columna Asiento para evitar duplicar registros.');
    if([c.fecha,c.fuente,c.nit,c.ref,c.db,c.cb,c.du,c.cu].some(i=>i<0)||new Set([c.db,c.cb,c.du,c.cu]).size!==4||(c.cuenta<0&&!sheetAccount))throw new Error('Encabezados incompletos en '+ws.name+'. Se requiere la cuenta, fecha, fuente, NIT, referencia y las cuatro columnas Bs/USD.');
    hojas.push(ws.name);
    for(const r of rows.slice(hi+1)){
      const ac=str(r[c.cuenta])||sheetAccount||'';if(todasCuentas?!cuentaValida(ac):![PREP,AMORT].includes(ac))continue;
      const d=fecha(r[c.fecha]);if(!d)throw new Error('Fecha inválida en '+ws.name+' / '+str(r[c.fuente]));
      const p=periodo(d);if(p>per){posteriores++;continue;}if(p<desde)continue;
      cuentas.add(ac);
      const ctx=ws.name+' / '+str(r[c.fuente]);
      movs.push({asiento:str(r[c.asiento]),...((todasCuentas||permitirSoloAmort)?{cc:str(r[c.cc])}:{}),fecha:d.toISOString().slice(0,10),periodo:p,cuenta:ac,fuente:str(r[c.fuente]),nit:nit(r[c.nit]),ref:str(r[c.ref]),debBs:monto(r[c.db],ctx),creBs:monto(r[c.cb],ctx),debUsd:monto(r[c.du],ctx),creUsd:monto(r[c.cu],ctx)});
    }
  }
  if(!movs.length&&!soloPrep)throw new Error('No se encontraron movimientos de las cuentas '+PREP+' y '+AMORT+' en el ejercicio seleccionado.');
  if(!permitirSoloAmort&&!todasCuentas&&soloPrep&&movs.length&&!cuentas.has(PREP)&&!wb.worksheets.some(w=>token(w.name)===token(PREP)))throw new Error('Incluya la cuenta de anticipos 1.2.1.01.1.006, o un mayor vacío con encabezados si no hubo movimientos.');
  if(soloPrep&&!hojas.length)throw new Error('No hay una hoja de mayor válida.');
  if(!todasCuentas&&!soloPrep&&cuentas.size!==2)throw new Error('El mayor debe contener movimientos de ambas cuentas de prepagados y amortización. Revise el archivo.');
  return {movs,posteriores,hojas};
}
// Unión multiconjunto: los dos reportes pueden solaparse. Se conserva la
// mayor multiplicidad de cada movimiento entre reportes, no se elimina una
// repetición legítima que aparece dentro de un mismo mayor.
function firmaMayor(v:Movimiento,conCentro=false){return JSON.stringify([v.asiento,v.fecha,v.cuenta,v.fuente,v.nit,v.ref,v.debBs,v.creBs,v.debUsd,v.creUsd,...(conCentro?[v.cc||'']:[])]);}
function faltanMayor(base:Movimiento[],comparar:Movimiento[],conCentro=false){
  const n=new Map<string,number>();for(const v of comparar){const k=firmaMayor(v,conCentro);n.set(k,(n.get(k)||0)+1);}
  return base.filter(v=>{const k=firmaMayor(v,conCentro),c=n.get(k)||0;if(!c)return true;n.set(k,c-1);return false;});
}
export function unirMayores(a:Movimiento[],b:Movimiento[]){
  const nuevas=faltanMayor(b,a,true);return {movs:[...a,...nuevas],duplicadas:b.length-nuevas.length};
}
function totalesMayorMes(movs:Movimiento[]){
  return [PREP,AMORT].map(cuenta=>({cuenta,...Object.fromEntries(['debBs','creBs','debUsd','creUsd'].map(k=>[k,movs.filter(v=>v.cuenta===cuenta).reduce((n,v)=>n+Number(v[k as keyof Movimiento]||0),0)]))})) as {cuenta:string;debBs:number;creBs:number;debUsd:number;creUsd:number}[];
}
function inicial(m:Movimiento,clave:string){return {clave,nit:m.nit,fuente:m.fuente,referencia:m.ref,fecha:m.fecha,movs:[] as Movimiento[],cruces:[] as Cruce[], nomina:undefined as ReturnType<typeof reglaNomina>|undefined, claveOriginal:undefined as string|undefined, incidenciaNomina:undefined as string|undefined};}
type Grupo=ReturnType<typeof inicial>;
function agrupar(movs:Movimiento[],ds:Clasif[],clavesForzadas=new Map<Movimiento,string>()):Grupo[]{
  const refs=new Set(ds.filter(d=>d.clave.startsWith('REF|')).map(d=>d.clave));const map=new Map<string,Grupo>();
  for(const m of movs){
    const kref=claveRef(m.ref,m.nit), d=doc(m.fuente);
    // Una referencia aprobada permite agrupar apartados/liberaciones sin número de factura.
    // Fuentes genéricas sin documento identificable se separan por referencia.
    const generica=!d||!/[0-9]/.test(d)||/^(APARTADO|LIBERACION)/.test(d);
    const k=clavesForzadas.get(m)||(generica&&refs.has(kref)?kref:generica?kref:d+'|'+m.nit);
    const g=map.get(k)||inicial(m,k);g.movs.push(m);
    if(m.fecha<g.fecha)g.fecha=m.fecha;
    if(m.cuenta===PREP&&(m.debBs>0||m.debUsd>0)&&!esResidualImportado(m)){g.fuente=m.fuente;g.referencia=m.ref;}
    map.set(k,g);
  }
  return [...map.values()];
}
// Separar cargos antes de clasificar. Los abonos siguen su referencia; si no
// identifica un componente, sólo se enlazan por importe exacto en ambas monedas
// a un componente único. Ante ambigüedad se bloquea toda la factura.
function separarNomina(grupos:Grupo[]):Grupo[]{
  return grupos.flatMap(g=>{
    const cargos=g.movs.filter(v=>v.cuenta===PREP&&!esResidualImportado(v)&&(v.debBs>0||v.debUsd>0));
    const clases=cargos.map(v=>reglaNomina(v.nit,v.ref));
    if(!clases.some(Boolean))return [g];
    const bloquear=()=>[{...g,incidenciaNomina:'Factura de nómina con movimientos sin concepto identificable o abono ambiguo; revisar mayor antes de contabilizar'}];
    if(clases.some(x=>!x))return bloquear();
    const cuentas=[...new Set(clases.map(x=>x!.cuenta))].sort((a,b)=>a.localeCompare(b));
    const partes=new Map<string,Grupo>();
    for(const [i,v] of cargos.entries()){
      const r=clases[i]!, k=r.cuenta;
      // El concepto principal conserva la clave anterior; los demás tienen clave propia.
      const p=partes.get(k)||{...inicial(v,k===cuentas[0]?g.clave:g.clave+'|CTA:'+k),nomina:r,claveOriginal:g.clave};
      p.movs.push(v);if(v.fecha<p.fecha)p.fecha=v.fecha;partes.set(k,p);
    }
    for(const v of g.movs){
      if(cargos.includes(v))continue;
      const r=reglaNomina(v.nit,v.ref);
      let p=r?partes.get(r.cuenta):undefined;
      if(r&&!p)return bloquear();
      if(!p&&partes.size===1)p=[...partes.values()][0];
      if(!p){
        const matches=[...partes.values()].filter(x=>{
          const b=v.creBs||v.debBs,u=v.creUsd||v.debUsd;
          if(!b&&!u)return false;
          return x.movs.some(c=>cargos.includes(c)&&Math.abs(c.debBs-b)<=.015&&Math.abs(c.debUsd-u)<=.015);
        });
        if(matches.length===1)p=matches[0];
      }
      if(!p)return bloquear();
      p.movs.push(v);
    }
    return [...partes.values()];
  });
}

// V59.12: los cruces solo agrupan movimientos originales; nunca crean ni eliminan importes.
type Cruce={desde:string;hacia:string;regla:string;bs:number;usd:number;asientos:string[]};
function firmaCargo(cruces:Cruce[]){const relevantes=cruces.filter(c=>c.regla.includes('sin compensar cargos adicionales'));return relevantes.length?'REVISION CONTABILIDAD CRUCE '+createHash('sha256').update(JSON.stringify(relevantes.map(c=>[c.desde,c.hacia,c.bs,c.usd,[...c.asientos].sort()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))))).digest('hex'):'';}
function autorizadoICT(g:Grupo){
  if(g.clave!=='6611|J304778597'||g.cruces.length!==1)return false;
  const c=g.cruces[0], deb=g.movs.filter(v=>v.debBs>0||v.debUsd>0);
  return c.desde==='6611|ND'&&c.regla.includes('sin compensar cargos adicionales')&&deb.length===2
    &&deb.some(v=>v.cuenta===PREP&&v.asiento==='CP00125197'&&v.nit==='J304778597'&&red(v.debBs)===3018977.50&&red(v.debUsd)===3537.17)
    &&deb.some(v=>v.cuenta===PREP&&v.asiento==='CG00003952'&&v.nit==='ND'&&red(v.debBs)===1509488.66&&red(v.debUsd)===1768.59);
}
function esperaMercadeo(g:Grupo){return g.clave==='CICOMP001414|J000033927'&&/OBSEQUIO.*HERRAGRO/.test(norm(g.referencia));}
function netoGrupo(g:Grupo){return {bs:g.movs.reduce((s,v)=>s+v.debBs-v.creBs,0),usd:g.movs.reduce((s,v)=>s+v.debUsd-v.creUsd,0)};}
function igualImporte(a:{bs:number;usd:number},b:{bs:number;usd:number}){return Math.abs(a.bs+b.bs)<=0.015&&Math.abs(a.usd+b.usd)<=0.015&&(Math.abs(a.bs)>0.01||Math.abs(a.usd)>0.01);}
function positivo(g:Grupo){const v=netoGrupo(g);return v.bs>=-0.01&&v.usd>=-0.01&&(v.bs>0.01||v.usd>0.01);}
function creditoAF(g:Grupo){return g.movs.every(x=>x.cuenta===PREP&&/^AF\d+$/i.test(x.asiento||'')&&/^ACTIVO\s*:/i.test(x.ref)&&x.debBs===0&&x.debUsd===0)&&(netoGrupo(g).bs< -0.01||netoGrupo(g).usd< -0.01);}
function concepto(s:string){return norm(s).replace(/\bF\s*\/\s*\d+[A-Z]?\b/g,' ').replace(/\b(?:ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|SEPT|OCT|NOV|DIC)\.?\s*\d{0,4}\b/g,' ').replace(/[^A-Z0-9]+/g,' ').trim();}
function cruceGrupos(grupos:Grupo[],ds:Clasif[]){
  const map=new Map(grupos.map(g=>[g.clave,g])), catalogo=new Map(ds.map(d=>[d.clave,d]));
  const list=()=>[...map.values()];
  const unir=(g:Grupo,t:Grupo,regla:string)=>{const n=netoGrupo(g);t.cruces.push({desde:g.clave,hacia:t.clave,regla,bs:red(n.bs),usd:red(n.usd),asientos:[...new Set(g.movs.map(x=>x.asiento||'').filter(Boolean))]});t.movs.push(...g.movs);map.delete(g.clave);};
  // AF con documento exacto (incluye prefijo CI-CON) y montos completos en ambas monedas.
  const ident=(g:Grupo)=>g.clave.startsWith('REF|')?'':g.clave.split('|')[0].replace(/^CICON(?=\d)/,'CON');
  for(const g of list()){
    if(!map.has(g.clave)||catalogo.has(g.clave)||!creditoAF(g)||!ident(g))continue;
    const cand=list().filter(t=>t!==g&&positivo(t)&&t.movs.every(v=>v.cuenta===PREP)&&ident(t)===ident(g)&&igualImporte(netoGrupo(g),netoGrupo(t))&&(!catalogo.has(t.clave)||catalogo.get(t.clave)!.tipo==='ACTIVO FIJO'));
    if(cand.length===1)unir(g,cand[0],'Incorporación AF: documento y saldo exactos en Bs/USD'+(g.nit!==cand[0].nit?' (NIT diferente)':''));
  }
  // AF sin factura: conjunto del mismo NIT y día; solo un activo catalogado cuyo saldo cuadra totalmente.
  const lotes=new Map<string,Grupo[]>();
  for(const g of list())if(!catalogo.has(g.clave)&&creditoAF(g)&&!ident(g)&&g.nit!=='ND'){
    const key=g.nit+'|'+g.fecha;const arr=lotes.get(key)||[];arr.push(g);lotes.set(key,arr);
  }
  for(const gs of lotes.values()){
    const n=gs.reduce((s,g)=>{const v=netoGrupo(g);return {bs:s.bs+v.bs,usd:s.usd+v.usd}},{bs:0,usd:0});
    const cand=list().filter(t=>t.nit===gs[0].nit&&catalogo.get(t.clave)?.tipo==='ACTIVO FIJO'&&t.movs.every(v=>v.cuenta===PREP)&&positivo(t)&&igualImporte(n,netoGrupo(t))&&t.movs.some(v=>v.fecha<=gs[0].fecha&&(v.debBs>0||v.debUsd>0)));
    if(cand.length===1)for(const g of gs)unir(g,cand[0],'Incorporaciones AF sin factura: NIT, lote y saldo exacto en ambas monedas');
  }
  // Apartado/liberación: referencia íntegra, signo opuesto, cuenta y monto exactos; candidato único.
  for(const g of list()){
    if(catalogo.has(g.clave)||!g.movs.every(v=>v.cuenta===PREP&&/^LIBERACION\b/.test(norm(v.fuente))&&v.debBs===0&&v.debUsd===0)||token(g.referencia).length<10)continue;
    const cand=list().filter(t=>t!==g&&catalogo.get(t.clave)?.tipo==='TRANSITO'&&positivo(t)&&token(t.referencia)===token(g.referencia)&&t.movs.every(v=>v.cuenta===PREP)&&t.movs.some(v=>/^APARTADO\b/.test(norm(v.fuente))&&v.fecha<=g.fecha)&&igualImporte(netoGrupo(g),netoGrupo(t)));
    if(cand.length===1)unir(g,cand[0],'Apartado/liberación: referencia y saldo exactos en Bs/USD'+(g.nit!==cand[0].nit?' (NIT diferente)':''));
  }
  // ND y factura idéntica: vincular únicamente cuando el concepto es exacto y el titular es único.
  // Los dos débitos permanecen; no se simula una liberación ni se compensa un saldo inexistente.
  for(const g of list()){
    if(catalogo.has(g.clave)||g.nit!=='ND'||!/^\d+$/.test(ident(g))||!g.movs.every(v=>v.cuenta===PREP&&/^CG\d+$/i.test(v.asiento||'')&&v.creBs===0&&v.creUsd===0)||!positivo(g))continue;
    const cand=list().filter(t=>t.nit!=='ND'&&ident(t)===ident(g)&&catalogo.get(t.clave)?.tipo==='ACTIVO FIJO'&&concepto(t.referencia)===concepto(g.referencia)&&t.movs.every(v=>v.cuenta===PREP));
    if(cand.length===1)unir(g,cand[0],'Factura y concepto idénticos con ND: vinculado sin compensar cargos adicionales');
  }
  return list();
}
// V61.3: control contable de traspasos común a todas las casas.
const esTraspaso=(v:Movimiento)=>/\b(?:TRASP(?:ASO|ASAD[OA]S?)?|RECLASIF(?:ICACION|ICAD[OA]S?|ICAR)?)\b/.test(norm(v.ref));
const claveAsientoTrasp=(v:unknown)=>norm(v).replace(/\b(CP|CG|AF)0+(?=\d)/g,'$1');
const asientosReferidos=(ref:string)=>[...norm(ref).matchAll(/\b(?:CP|CG|AF)\s*\d+\b/g)].map(x=>claveAsientoTrasp(x[0].replace(/\s/g,'')));
function cruzarTraspasos(grupos:Grupo[],protegidas:Set<string>){
  const map=new Map(grupos.map(g=>[g.clave,g]));
  const candidatas=grupos.filter(g=>g.nit!=='ND'&&!g.nomina&&!g.incidenciaNomina&&!protegidas.has(g.clave)&&g.movs.every(esTraspaso)&&g.movs.every(v=>v.debBs===0&&v.debUsd===0&&(v.creBs>0||v.creUsd>0)));
  const opciones=new Map<Grupo,Grupo[]>();
  for(const g of candidatas){
    const cuenta=g.movs[0].cuenta;
    if(!g.movs.every(v=>v.cuenta===cuenta&&asientosReferidos(v.ref).length))continue;
    opciones.set(g,grupos.filter(t=>t!==g&&t.nit===g.nit&&!t.nomina&&!t.incidenciaNomina&&!t.movs.some(esTraspaso)&&t.movs.every(v=>v.cuenta===cuenta)&&positivo(t)&&igualImporte(netoGrupo(g),netoGrupo(t))&&g.movs.every(v=>t.movs.some(w=>w.cuenta===v.cuenta&&w.fecha<=v.fecha&&asientosReferidos(v.ref).includes(claveAsientoTrasp(w.asiento))&&(w.debBs>0||w.debUsd>0)))));
  }
  for(const [g,ts] of opciones){
    if(ts.length!==1||[...opciones.values()].filter(xs=>xs.includes(ts[0])).length!==1)continue;
    const t=ts[0],n=netoGrupo(g);
    t.cruces.push({desde:g.clave,hacia:t.clave,regla:'Traspaso vinculado: NIT, asiento citado, cuenta y saldo exactos Bs/USD; movimientos intactos',bs:red(n.bs),usd:red(n.usd),asientos:[...new Set([...g.movs,...t.movs].map(v=>v.asiento||'').filter(Boolean))]});
    t.movs.push(...g.movs);map.delete(g.clave);
  }
  return [...map.values()];
}
type EstadoTraspaso={estado:'CERRADO'|'INTERNO'|'PENDIENTE';motivo:string;asientos:string[]};
function controlarTraspaso(g:Grupo):EstadoTraspaso|undefined{
  const trs=g.movs.filter(esTraspaso);
  if(!trs.length)return;
  const n=netoGrupo(g),asientos=[...new Set([...g.movs.map(v=>v.asiento||''),...trs.flatMap(v=>asientosReferidos(v.ref))].filter(Boolean))];
  const cuentasRef=(ref:string)=>norm(ref).match(/\b\d{3}\.\d{2}\.\d{4}\b|\b\d(?:\.\d){2}\.\d{2}\.\d\.\d{3}\b/g)||[];
  const cuentasCitadas=[...new Set(trs.flatMap(v=>cuentasRef(v.ref)))];
  const resumen='Asientos: '+asientos.join(', ')+(cuentasCitadas.length?' · Cuenta citada: '+cuentasCitadas.join(', '):'');
  if(Math.abs(n.bs)<=.01&&Math.abs(n.usd)<=.01&&g.movs.some(v=>v.debBs>0||v.debUsd>0)&&g.movs.some(v=>v.creBs>0||v.creUsd>0))
    return {estado:'CERRADO',motivo:'Traspaso conciliado: saldo neto cero en Bs. y USD dentro de las cuentas 121. '+resumen,asientos};
  // Un traspaso interno NO cierra el saldo del documento. Verificar toda la
  // contrapartida del asiento, misma fecha/documento/NIT, otra cuenta 121 y signos opuestos.
  const internos=new Map<string,Movimiento[]>();
  for(const v of trs){
    const k=[v.fecha,v.asiento,v.cuenta].join('|'),a=internos.get(k)||[];a.push(v);internos.set(k,a);
  }
  const net=(vs:Movimiento[])=>({bs:vs.reduce((a,v)=>a+v.debBs-v.creBs,0),usd:vs.reduce((a,v)=>a+v.debUsd-v.creUsd,0)});
  const esInterno=[...internos.values()].every(vs=>{
    const v=vs[0],otra=v.cuenta===PREP?AMORT:PREP;
    const cod=otra===PREP?'121011006':'121012006';
    if(!v.asiento||!vs.every(w=>cuentasRef(w.ref).some(a=>token(a)===cod)))return false;
    const contras=g.movs.filter(w=>w.asiento===v.asiento&&w.fecha===v.fecha&&w.cuenta===otra&&w.nit===v.nit);
    const mismoAsiento=g.movs.filter(w=>w.asiento===v.asiento&&w.fecha===v.fecha);
    const total=net(mismoAsiento);
    return contras.length>0&&igualImporte(net(vs),net(contras))&&Math.abs(total.bs)<=.01&&Math.abs(total.usd)<=.01;
  });
  if(esInterno)return {estado:'INTERNO',motivo:'Traspaso interno verificado entre las cuentas 121; conserva el saldo para su clasificación normal. '+resumen,asientos};
  return {estado:'PENDIENTE',motivo:'Traspaso pendiente de conciliación: saldo abierto en Bs. o USD. Verificar contrapartida y sentido contable; no amortizar. '+resumen,asientos};
}
// V61.3.24: un cargo inicialmente debitado en amortizaciones y luego
// reclasificado íntegramente a prepagados sí constituye base amortizable.
// No confundir el débito original con una reversión de cuota. Solo aceptar
// cadena exacta y unívoca de documento, NIT, asientos y ambas monedas.
// No modificar los movimientos ni el saldo del mayor.
function recuperarCargoReclasificado(g:Grupo,pares:Set<string>){
  const id=(v:Movimiento)=>v.fecha+'|'+v.asiento;
  const debito=(v:Movimiento)=>v.creBs===0&&v.creUsd===0&&v.debBs>=0&&v.debUsd>=0&&(v.debBs>0.01||v.debUsd>0.01);
  const credito=(v:Movimiento)=>v.debBs===0&&v.debUsd===0&&v.creBs>=0&&v.creUsd>=0&&(v.creBs>0.01||v.creUsd>0.01);
  const mismo=(a:Movimiento,b:Movimiento)=>!!a.fuente&&/^\d+$/.test(doc(a.fuente))&&doc(a.fuente)===doc(b.fuente)&&!!a.nit&&a.nit!=='ND'&&a.nit===b.nit;
  const iguales=(a:Movimiento,b:Movimiento)=>Math.abs(a.debBs-b.debBs)<=.015&&Math.abs(a.debUsd-b.debUsd)<=.015;
  const origenes=new Set<Movimiento>(),cargos=new Set<Movimiento>();
  const opciones:{cargo:Movimiento;origen:Movimiento}[]=[];
  for(const par of pares){
    const vs=g.movs.filter(v=>id(v)===par);
    if(vs.length!==2)continue;
    const cargo=vs.find(v=>v.cuenta===PREP&&debito(v)),abono=vs.find(v=>v.cuenta===AMORT&&credito(v));
    if(!cargo||!abono||!mismo(cargo,abono)||!igualImporte({bs:cargo.debBs,usd:cargo.debUsd},{bs:-abono.creBs,usd:-abono.creUsd}))continue;
    const anteriores=g.movs.filter(v=>v.fecha<cargo.fecha&&!pares.has(id(v))&&mismo(v,cargo));
    const candidatos=anteriores.filter(v=>v.cuenta===AMORT&&!!v.asiento&&debito(v)&&!esTraspaso(v)&&!esResidualImportado(v)&&iguales(v,cargo));
    // No reconstruir si hay otra aplicación previa o una base ya reconocida.
    if(candidatos.length!==1||anteriores.some(v=>v!==candidatos[0]&&((v.cuenta===AMORT&&(v.creBs!==0||v.creUsd!==0||v.debBs!==0||v.debUsd!==0))||(v.cuenta===PREP&&(v.debBs!==0||v.debUsd!==0)))))continue;
    opciones.push({cargo,origen:candidatos[0]});
  }
  for(const o of opciones){
    if(opciones.filter(x=>x.origen===o.origen).length!==1)continue;
    origenes.add(o.origen);cargos.add(o.cargo);
  }
  return {origenes,cargos};
}
// En las casas nuevas, separar por concepto original; conservar las claves de
// catálogos anteriores. Los casos ambiguos quedan bloqueados, nunca se adivina comisión.
function gruposCalculo(movs:Movimiento[],ds:Clasif[],m:Maestro,registros:RegistroAmort[]=[],clavesForzadas=new Map<Movimiento,string>()):Grupo[]{
  const grupos=agrupar(movs,ds,clavesForzadas);
  const protegidas=new Set([...ds.map(d=>d.clave),...registros.map(r=>r.clave),...(m.reglas||[]).flatMap(r=>Object.keys(r.documentos)),...(PENDIENTES_AMORT[m.empresa]||[])]);
  if(m.empresa==='FEBECA')return cruzarTraspasos(cruceGrupos(separarNomina(grupos),ds),protegidas);
  const porClave=new Map(ds.map(d=>[d.clave,d]));
  return cruzarTraspasos(grupos.flatMap(g=>{
    if(porClave.has(g.clave)&&!porClave.get(g.clave)?.origenGuardado?.startsWith('REVISION CONTABILIDAD ASISTENTE')&&!ds.some(d=>d.clave.startsWith(g.clave+'|CTA:')))return [g];
    const cargos=g.movs.filter(v=>v.cuenta===PREP&&!esResidualImportado(v)&&(v.debBs>0||v.debUsd>0));
    const clases=cargos.map(v=>reglaNomina(v.nit,v.ref));
    const sospecha=cargos.some((v,i)=>clases[i]&&clases[i]?.tipo!=='GASTO'&&cargos.some((w,j)=>i!==j&&clases[j]?.cuenta===clases[i]?.cuenta&&v.asiento===w.asiento&&token(v.ref)===token(w.ref)&&(Math.abs(v.debBs-w.debBs)>.01||Math.abs(v.debUsd-w.debUsd)>.01)));
    if(sospecha)return [{...g,incidenciaNomina:'Varias líneas de nómina con la misma referencia y distinto importe: confirmar si alguna es comisión; no se presume por el monto.'}];
    return separarNomina([g]).map(p=>p.nomina?{...p,clave:g.clave+'|CTA:'+p.nomina.cuenta,claveOriginal:g.clave}:p);
  }),protegidas);
}
const MESES_REF=['ENE','FEB','MAR','ABR','MAY','JUN','JUL','AGO','SEP','OCT','NOV','DIC'];
function plazoReferencia(ref:string,fecha:string){
  const base=fecha.slice(0,7),[y,m]=base.split('-').map(Number),s=norm(ref);
  if(/\b\d{1,2}[./-](?:ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|OCT|NOV|DIC|\d{1,2})\b.*(?:-|AL|A)\s*\d{1,2}[./-]/.test(s))return {inicio:addMonths(base,1),meses:0,motivo:'Rango por días: confirmar período de reconocimiento'};
  const ms=[...s.matchAll(/\b(ENE(?:RO)?|FEB(?:RERO)?|MAR(?:ZO)?|ABR(?:IL)?|MAY(?:O)?|JUN(?:IO)?|JUL(?:IO)?|AGO(?:STO)?|SEP(?:T(?:IEMBRE)?)?|OCT(?:UBRE)?|NOV(?:IEMBRE)?|DIC(?:IEMBRE)?)(?:\.?\s*(\d{4}|\d{2})(?!\d))?\b/g)].map(x=>({m:MESES_REF.indexOf(x[1].slice(0,3))+1,y:x[2]?Number(x[2])+(x[2].length===2?2000:0):0}));
  if(!ms.length)return {inicio:addMonths(base,1),meses:0,motivo:'Sin plazo explícito'};
  if(ms.length>2)return {inicio:addMonths(base,1),meses:0,motivo:'Más de dos meses en la referencia'};
  const a=ms[0],b=ms[1];if(!a.y)a.y=b?.y?b.y-(a.m>b.m?1:0):y+(a.m<m-1?1:0);
  if(b&&!b.y)b.y=a.y+(b.m<a.m?1:0);
  const inicio=a.y+'-'+String(a.m).padStart(2,'0'),fin=b?b.y+'-'+String(b.m).padStart(2,'0'):inicio,meses=diffMonths(fin,inicio)+1;
  if(diffMonths(inicio,base)<-1||diffMonths(inicio,base)>12||meses<1||meses>120)return {inicio:addMonths(base,1),meses:0,motivo:'Período escrito inconsistente con fecha contable: confirmar inicio y plazo'};
  return {inicio,meses,motivo:''};
}
// Reglas aprobadas por casa. Las referencias ambiguas y las excepciones
// históricas no se convierten por importe ni por coincidencia parcial.
function validacionRegla(r:ReglaAmort,m:Maestro){
  if(!r.activo)return 'Inactiva';
  if(r.febecaModo==='mercadeo')return 'Monto manual por período';
  if(!r.tipo)return 'Revisión manual';
  if(SIN.has(r.tipo))return 'No amortiza';
  const e:string[]=[];
  if(!m.cuentas.has(r.cuenta)||!m.cuentas.has(r.contrapartida))e.push('Cuenta pendiente en plan');
  if(!r.cc||!reparto(resolverCentro(r.cc,m).codigo,m)||r.tipo==='GASTO'&&r.cc===NEUTRO)e.push('Centro/perfil pendiente');
  return e.join('; ')||'Configurada';
}
export async function guardarReglaAmortizacion(q:Q,id:number,a:Acceso,codigo:string,f:any){
  exigir(a);await bloquearSemana(q,id);await sinAbierto(q,id);
  const m=await maestros(q,id),r=m.reglas?.find(x=>x.id===codigo);
  if(!r)throw new Error('Regla no encontrada para esta casa.');
  const cambios={activo:f.activo===true,cuenta:str(f.cuenta),cc:centro(f.cc),contrapartida:str(f.contrapartida),meses:Number(f.meses)};
  if(r.febecaModo==='mercadeo'&&(!cambios.activo||cambios.cuenta!==r.cuenta||cambios.contrapartida!==r.contrapartida||cambios.meses!==0))throw new Error('Mercadeo conserva su cuenta y amortización manual.');
  if(r.nomina&&(cambios.cuenta!==r.cuenta||cambios.contrapartida!==PREP||cambios.meses!==0&&cambios.meses!==1||r.tipo!=='GASTO'&&cambios.cc!==NEUTRO))throw new Error('La cuenta y el plazo de nómina/comisión se determinan por línea original.');
  if(!r.tipo||SIN.has(r.tipo)){
    if(cambios.cuenta!==r.cuenta||cambios.cc!==r.cc||cambios.contrapartida!==r.contrapartida||cambios.meses!==r.meses)throw new Error('La regla de no amortizar conserva su tratamiento. Edite la partida individual si corresponde.');
  }else{
    if(cambios.cuenta!==r.cuenta&&!m.cuentas.has(cambios.cuenta))throw new Error('Cuenta no registrada en el plan de esta casa.');
    if(![PREP,AMORT].includes(cambios.contrapartida)||cambios.contrapartida!==r.contrapartida&&!m.cuentas.has(cambios.contrapartida))throw new Error('Contrapartida inválida.');
    if(cambios.cc!==r.cc&&cambios.cc&&(!reparto(resolverCentro(cambios.cc,m).codigo,m)||r.tipo==='GASTO'&&cambios.cc===NEUTRO))throw new Error('Centro/perfil inválido o no configurado al 100%.');
    if(!Number.isInteger(cambios.meses)||cambios.meses<0||cambios.meses>120)throw new Error('Plazo inválido (0 según documento; 1 a 120 meses fijo).');
  }
  const guardados=m.empresa==='FEBECA'?Object.fromEntries(Object.entries(cambios).filter(([k,v])=>r.febecaCampos?.includes(k)||v!==r[k as keyof ReglaAmort])):cambios;
  await q('INSERT INTO amortizaciones_reglas(empresa_id,codigo,cambios,actualizado_por) VALUES($1,$2,$3::jsonb,$4) ON CONFLICT(empresa_id,codigo) DO UPDATE SET cambios=EXCLUDED.cambios,actualizado_por=EXCLUDED.actualizado_por,actualizado_en=now()',[id,codigo,JSON.stringify(guardados),a.email]);
  await bitacora(q,id,a.email,'REGLA AMORTIZACION',r.nombre+' · '+JSON.stringify(cambios));
  return leerCatalogoAmortizacion(q,id,a);
}
function reglaAprobada(g:Grupo,m:Maestro,grupos?:Grupo[]):{clasif:Clasif;origen:string;motivo:string;nota?:string}|null{
  if(!m.reglas?.length)return null;
  const key=g.clave,base=g.claveOriginal||key;
  const ejercicio=g.fecha>='2026-07-01'&&g.fecha<'2027-07-01';
  if(ejercicio&&(PENDIENTES_AMORT[m.empresa]||[]).includes(key))return null;
  const p=plazoReferencia(g.referencia,g.fecha),ref=norm(g.referencia);
  const exact=ejercicio?m.reglas.filter(r=>Object.hasOwn(r.documentos,key)||Object.hasOwn(r.documentos,base)&&!r.nomina):[];
  const recurrentes=m.reglas.filter(r=>r.recurrente&&(r.nomina?g.nomina?.cuenta===r.nomina:r.nits.includes(g.nit)&&r.terminos.every(t=>ref.includes(t))));
  const candidatos=exact.length?exact:recurrentes;
  if(candidatos.length!==1||!candidatos[0].activo)return null;
  const r=candidatos[0],d=exact.length?(r.documentos[key]||r.documentos[base]):undefined,sin=SIN.has(r.tipo);
  // El 0 en la configuración mantiene el plazo aprobado por documento; para
  // nuevas referencias exige período inequívoco (nómina: siguiente mes si no indica).
  const inicio=d?.inicio||p.inicio,meses=r.meses||d?.meses||(r.nomina&&p.motivo==='Sin plazo explícito'?1:p.meses);
  const c:Clasif={clave:key,nit:g.nit,proveedor:m.terceros.get(g.nit)||'',referencia:g.referencia,tipo:r.tipo,cuenta:r.cuenta,cc:r.cc,contrapartida:r.contrapartida,inicio,meses};
  let motivo=d?.revision||'',nota='';
  const net=netoGrupo(g);
  if(sin){
    if(r.id.includes('cruce')||r.id==='inprofuego'||r.id==='activo_fijo'){
      const set=(grupos||[g]).filter(x=>Object.hasOwn(r.documentos,x.clave));
      const completo=set.length===Object.keys(r.documentos).length;
      const b=red(set.reduce((n,x)=>n+netoGrupo(x).bs,0)),u=red(set.reduce((n,x)=>n+netoGrupo(x).usd,0));
      const porNit=[...new Set(set.map(x=>x.nit))].every(n=>{const a=set.filter(x=>x.nit===n);return Math.abs(red(a.reduce((s,x)=>s+netoGrupo(x).bs,0)))<=.01&&Math.abs(red(a.reduce((s,x)=>s+netoGrupo(x).usd,0)))<=.01;});
      const conciliado=completo&&Math.abs(b)<=.01&&Math.abs(u)<=.01&&(r.id!=='activo_fijo'||porNit);
      nota=conciliado?'Cruce aprobado: saldo conjunto conciliado en ambas monedas; movimientos intactos.':'Cruce aprobado: verificar saldo conjunto o documentos faltantes; sin amortizar.';
    }else nota=motivo||'Tránsito / activo fijo: no amortizar.';
    if(r.id==='activo_fijo_exceso')motivo=nota;
    else motivo='';
  }else if(!r.tipo){motivo=motivo||'Partida no amortizable sin revisar concepto';}
  else {
    if(!meses)motivo=motivo||p.motivo||'Confirmar plazo';
    if(!r.cc||!reparto(resolverCentro(r.cc,m).codigo,m)||r.tipo==='GASTO'&&r.cc===NEUTRO)
      motivo=[motivo,explicarCentro(r.cc,m)].filter(Boolean).join('; ');
    if(c.contrapartida===PREP&&g.movs.some(v=>v.cuenta===AMORT&&(v.creBs>0||v.creUsd>0)))motivo=[motivo,'Créditos históricos en amortización: verificar contrapartida'].filter(Boolean).join('; ');
    if(g.incidenciaNomina)motivo=g.incidenciaNomina;
  }
  return {clasif:c,origen:'Regla aprobada · '+r.nombre,motivo,nota};
}
function claseAuto(g:Grupo,ds:Clasif[],m:Maestro):{clasif:Clasif;origen:string;motivo:string}|null{
  const ref=norm(g.referencia), fecha=g.fecha, plazo=plazoReferencia(ref,fecha);
  const base={clave:g.clave,nit:g.nit,proveedor:m.terceros.get(g.nit)||'',referencia:g.referencia};
  // Un AF completamente incorporado, confirmado por cruce exacto, no genera gasto de amortización.
  if(g.cruces.some(c=>c.regla.startsWith('Incorporaci'))&&Math.abs(netoGrupo(g).bs)<=0.015&&Math.abs(netoGrupo(g).usd)<=0.015){return {clasif:{...base,tipo:'ACTIVO FIJO',cuenta:PREP,cc:NEUTRO,contrapartida:AMORT,inicio:addMonths(fecha.slice(0,7),1),meses:1},origen:'Cruce de activo fijo',motivo:''};}
  if(!positivo(g))return null;
  // Reglas confirmadas FEBECA: no extrapolar TOYO o INMACECA ni inventar distribuciones.
  if(/\bGENERAD[AO]\s+PARA\s+EMBARQUE\b|\bEMBARQUE\s+E\d+\b/.test(ref)){
    return {clasif:{...base,tipo:'TRANSITO',cuenta:PREP,cc:NEUTRO,contrapartida:AMORT,inicio:plazo.inicio,meses:1},origen:'Regla Contabilidad embarques',motivo:''};
  }
  const miembro=/\bMEMBRESIA\b|\bAFILIACION\b/.test(ref)
    ||g.nit==='V006481996'&&/\bCUOTA\b/.test(ref)&&/MTTO|DECEMBRINA/.test(ref)
    ||g.nit==='J075037030'&&/CUOTA MENSUAL/.test(ref);
  if(miembro&&!/COMISION|COMBUSTIBLE/.test(ref)){
    const conocidos=['J000701466','V006481996','J075037030'].includes(g.nit);
    const historicos=ds.filter(d=>d.nit===g.nit&&d.cuenta===MEMBRESIA),ccs=[...new Set(historicos.map(d=>d.cc))];
    const cc=ccs.length===1?ccs[0]:conocidos&&!ccs.length?'01.01.080.01':'';
    const meses=plazo.meses||(plazo.motivo==='Sin plazo explícito'&&conocidos?1:0);
    return {clasif:{...base,tipo:'GASTO',cuenta:MEMBRESIA,cc,contrapartida:AMORT,inicio:plazo.inicio,meses},origen:'Regla Contabilidad membresías y cuotas',motivo:meses?'':plazo.motivo};
  }
  if(g.nit==='J316639177'&&/\bALQ\w*\b.*TRANSPALET/.test(ref)){
    const dias=[...ref.matchAll(/\b(\d{1,2})[./-](ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|OCT|NOV|DIC)[./-](\d{2}|\d{4})\b/g)];
    const period=(x:RegExpMatchArray)=>(x[3].length===2?2000+Number(x[3]):Number(x[3]))+'-'+String(MESES_REF.indexOf(x[2])+1).padStart(2,'0');
    const unMes=dias.length===2&&dias.every(x=>Number(x[1])>=1&&Number(x[1])<=new Date(Date.UTC(Number(period(x).slice(0,4)),Number(period(x).slice(5)),0)).getUTCDate())&&Number(dias[0][1])===Number(dias[1][1])&&diffMonths(period(dias[1]),period(dias[0]))===1&&Math.abs(diffMonths(period(dias[1]),fecha.slice(0,7)))<=1;
    const inicio=unMes?period(dias[1]):plazo.inicio,meses=unMes||plazo.meses===1||plazo.motivo==='Sin plazo explícito'?1:0;
    return {clasif:{...base,tipo:'GASTO',cuenta:'7.1.3.47.1.001',cc:'01.01.089.01',contrapartida:AMORT,inicio,meses},origen:'Regla Contabilidad alquiler VENRUEDAS',motivo:meses?'':'Confirmar período de alquiler'};
  }
  const gasoil=/GASOIL/.test(ref)&&/PLANTA.*ELECTRICA/.test(ref), vehiculo=/COMBUSTIBLE|GASOIL/.test(ref)&&/CAMIONETA|VEHICULO/.test(ref);
  if((gasoil||vehiculo)&&!/COMISION|PRISMA|CXC/.test(ref)){
    return {clasif:{...base,tipo:'GASTO',cuenta:COMBUSTIBLE,cc:gasoil?'DISTRIBUCION_GASOIL':'',contrapartida:AMORT,inicio:plazo.inicio,meses:1},origen:gasoil?'Regla Contabilidad gasoil':'Regla Contabilidad combustible vehículos',motivo:''};
  }
  // Una revisión histórica se reutiliza si el mismo NIT repite el concepto exacto y la clasificación es unívoca.
  const mismo=concepto(g.referencia);
  if(g.nit!=='ND'&&mismo.length>=18&&mismo.split(' ').length>=3){
    const coincidencias=ds.filter(d=>d.nit===g.nit&&d.tipo==='GASTO'&&concepto(d.referencia)===mismo);
    if(coincidencias.length&&new Set(coincidencias.map(d=>[d.tipo,d.cuenta,d.cc,d.contrapartida].join('|'))).size===1){
      const d=coincidencias[0], meses=plazo.meses||(plazo.motivo==='Sin plazo explícito'&&coincidencias.every(x=>x.meses===1)?1:0);
      return {clasif:{...base,proveedor:base.proveedor||d.proveedor,tipo:d.tipo,cuenta:d.cuenta,cc:d.cc,contrapartida:d.contrapartida,inicio:plazo.inicio,meses},origen:'Histórico: concepto exacto y mismo NIT',motivo:meses?'':plazo.motivo+'; confirmar duración'};
    }
  }
  // Aprender familias de conceptos del histórico. No generalizar solo por proveedor.
  const familias=[
    {re:/TECNOLOGIA|INFRAESTRUCTURA/,misma:true},
    {re:/MONTACARG|CAUCHO|TREN DIRECCIONAL|POLIURETANO|CAMBIO DE RUEDAS/,misma:true},
    {re:/\bALQ\w*\b.*TRANSPALET/,misma:true},
    {re:/PARQ\w*.*CASUPO|CASUPO.*PARQ\w*/,misma:true},
    {re:/STRE?TCH\s+FILM|STRECH\s+FILM/,misma:false},
    {re:/\bBOLSAS\b.*IMPRES/,misma:true},
  ];
  for(const f of familias){
    if(!f.re.test(ref))continue;
    const candidatos=ds.filter(d=>d.tipo==='GASTO'&&(!f.misma||d.nit===g.nit)&&f.re.test(norm(d.referencia)));
    if(!candidatos.length||(!f.misma&&new Set(candidatos.map(d=>d.nit)).size<2))continue;
    const conjunto=new Set(candidatos.map(d=>[d.tipo,d.cuenta,d.cc,d.contrapartida].join('|')));if(conjunto.size!==1)continue;
    const d=candidatos[0],plazos=new Set(candidatos.map(d=>d.meses));
    const meses=plazo.meses||(plazo.motivo==='Sin plazo explícito'&&plazos.size===1&&plazos.has(1)?1:0);
    return {clasif:{...base,proveedor:base.proveedor||d.nit===g.nit&&d.proveedor||'',tipo:d.tipo,cuenta:d.cuenta,cc:d.cc,contrapartida:d.contrapartida,inicio:plazo.inicio,meses},origen:f.misma?'Histórico: '+g.nit:'Histórico: concepto coincidente en varios proveedores',motivo:meses?'':plazo.motivo+'; confirmar duración'};
  }
  return null;
}

// La referencia de SFL es la del cargo original, con el período del asiento.
// No se modifica el texto histórico del catálogo / auxiliar ni el plazo.
export function referenciaAsientoAmortizacion(ref:string,per:string){
  const [y,m]=per.split('-');
  const etiqueta=MESES_REF[Number(m)-1]+'.'+y.slice(-2);
  // Sólo patrones de períodos explícitos; los números de documento, modelo y
  // referencias numéricas aisladas no se interpretan como fechas.
  const mes='(?:ENE(?:RO)?|FEB(?:RERO)?|MAR(?:ZO)?|ABR(?:IL)?|MAY(?:O)?|JUN(?:IO)?|JUL(?:IO)?|AGO(?:STO)?|SEP(?:T(?:IEMBRE)?)?|OCT(?:UBRE)?|NOV(?:IEMBRE)?|DIC(?:IEMBRE)?)';
  const anio='(?:20[0-9]{2}|[0-9]{2})(?![0-9])';
  const conAnio=mes+'[.\\s/-]*'+anio;
  const sinAnio=mes+'\\.?';
  const union='\\s*(?:/|[-–—]|\\bAL?\\b|\\bHASTA\\b)\\s*';
  const dia='(?:0?[1-9]|[12][0-9]|3[01])';
  const limite='(?<![\\p{L}\\d.])';
  const fin='(?![\\p{L}\\d])';
  const diaTexto=dia+'[. /-]'+conAnio;
  const diaNum=dia+'[./-](?:0?[1-9]|1[0-2])(?:[./-]'+anio+')?';
  const patrones=[
    // Un rango de días expresa un período; una fecha individual, p.ej. EEFF
    // AL 30.JUN.26, se conserva por ser parte del concepto original.
    '(?:\\bSEM(?:ANA)?\\.?\\s+)?'+diaTexto+union+diaTexto,
    '\\bSEM(?:ANA)?\\.?\\s+'+diaNum+'\\s*(?:AL|A|HASTA|[-–—])\\s*'+diaNum,
    diaNum+'\\s+(?:AL|A|HASTA)\\s+'+diaNum,
    '\\bD/\\s*'+diaNum+'\\s+H/\\s*'+diaNum,
    '(?:'+conAnio+'|'+sinAnio+')'+union+conAnio,
    conAnio+'\\s+'+conAnio,
    conAnio,
  ];
  let base=str(ref);
  for(const patron of patrones){
    // Se preservan paréntesis con conceptos como COMISION y PRISMA; se
    // eliminan los que contenían exclusivamente el período.
    const re=new RegExp(limite+'(?:'+patron+')'+fin,'giu');
    base=base.replace(re,'\u0001');
  }
  base=base.replace(/\(\s*(?:\u0001\s*)+\)/g,'\u0001')
    .replace(/\s*[-–—]\s*(?=\u0001)/g,' ')
    .replace(/\s+\/\s*(?=\u0001)/g,' ')
    .replace(/\s*\u0001\s*/g,' ')
    .replace(/\s{2,}/g,' ').replace(/\(\s+/g,'(').replace(/\s+\)/g,')').trim();
  return base?base+' '+etiqueta:etiqueta;
}

type RegistroAmort=Movimiento & {clave:string;ajusteResidual?:boolean;envioId?:number;asientoOriginal?:string;conciliacionCompleta?:ConciliacionSfl};
type ConciliacionSfl={huella:string;envioId:number;periodo:string;cuenta:string;interno:string;sfl:string;fechaSfl:string;documentos:number;bs:number;usd:number;completo?:boolean;traslados?:{clave:string;de:string;a:string;bs:number;usd:number}[]};
const llaveAsiento=(v:Movimiento)=>[v.periodo,asientoCanonico(v.asiento),v.cuenta].join('|');
// Conciliar el asiento íntegro (ambas cuentas). Identidad por fuente, NIT,
// concepto normalizado, cuatro importes y cuenta. Solo el ajuste residual
// Bs explícito puede aparecer en la otra cuenta 121: se conserva su cuenta
// real y se informa el cambio, sin alterar el mayor ni volver a sumarlo.
// El caso REF/ND se enlaza únicamente dentro de una coincidencia completa.
function conciliarAsientosCompletos(movs:Movimiento[],registros:RegistroAmort[],autoritativos:Set<number>){
  type Bolsa={clave:string;vs:Movimiento[];montos:number[]};
  const firma=(vs:Movimiento[],hist:boolean)=>{
    const map=new Map<string,Bolsa>();
    for(const v of vs){
      const residual=/\bAJUSTE RESIDUAL (BS|USD)\b/.exec(norm(v.ref))?.[1];
      const nums=[v.debBs,v.creBs,v.debUsd,v.creUsd];
      if(![PREP,AMORT].includes(v.cuenta)||!v.asiento||!v.fuente||!v.ref||nums.some(x=>!Number.isFinite(x)||x<0)||!nums.some(x=>x>0))return null;
      if(hist&&!!residual!==!!(v as RegistroAmort).ajusteResidual)return null;
      if((v.debBs||v.debUsd)&&!residual)return null;
      if(residual==='BS'&&(!v.debBs||v.creBs||v.debUsd||v.creUsd))return null;
      if(residual==='USD'&&(v.debBs||v.creBs||!!v.debUsd===!!v.creUsd))return null;
      const ref=token(referenciaAsientoAmortizacion(v.ref,v.periodo));
      if(!ref||!doc(v.fuente))return null;
      if(v.nit==='ND'&&(hist&&!(v as RegistroAmort).clave.startsWith('REF|')))return null;
      const k=JSON.stringify([residual==='BS'?'RESIDUAL BS':v.cuenta,doc(v.fuente),v.nit,ref]);
      const clave=hist?(v as RegistroAmort).clave:'',a=map.get(k)||{clave,vs:[],montos:[0,0,0,0]};
      if(hist&&a.clave!==clave)return null;
      a.vs.push(v);nums.forEach((x,i)=>a.montos[i]+=x);map.set(k,a);
    }
    return {map,firma:JSON.stringify([...map].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,...v.montos.map(red)]))};
  };
  const reales=new Map<string,Movimiento[]>(),envios=new Map<number,RegistroAmort[]>();
  for(const v of movs){if(!/^CG[0-9]+$/i.test(asientoCanonico(v.asiento)))continue;const k=v.periodo+'|'+asientoCanonico(v.asiento),a=reales.get(k)||[];a.push(v);reales.set(k,a);}
  for(const h of registros){if(!h.envioId)continue;const a=envios.get(h.envioId)||[];a.push(h);envios.set(h.envioId,a);}
  const candidatos:{c:ConciliacionSfl;hs:RegistroAmort[];vs:Movimiento[];claves:Map<Movimiento,string>;confirmado:boolean;real:string}[]=[];
  for(const [id,hs] of envios){
    const h=hs[0],anterior=h.conciliacionCompleta;
    if(hs.some(v=>v.periodo!==h.periodo||asientoCanonico(v.asiento)!==asientoCanonico(h.asiento)||v.asientoOriginal&&!v.conciliacionCompleta)||new Set(hs.map(v=>v.clave)).size<2&&!hs.every(v=>v.ajusteResidual))continue;
    const f=firma(hs,true);if(!f)continue;
    for(const [real,vs] of reales){
      if(vs[0].periodo!==h.periodo||!vs.every(v=>v.fecha===vs[0].fecha)||anterior&&asientoCanonico(vs[0].asiento)!==asientoCanonico(anterior.sfl))continue;
      // No usar un asiento asignado a otro envío por número o vínculo previo.
      if(registros.some(v=>v.envioId!==id&&v.periodo===h.periodo&&(asientoCanonico(v.asiento)===asientoCanonico(vs[0].asiento)||v.conciliacionCompleta&&asientoCanonico(v.conciliacionCompleta.sfl)===asientoCanonico(vs[0].asiento))))continue;
      const r=firma(vs,false);if(!r||r.firma!==f.firma)continue;
      const claves=new Map<Movimiento,string>(),traslados:NonNullable<ConciliacionSfl['traslados']>=[];
      for(const [k,b] of f.map){
        const actual=r.map.get(k)!;
        for(const v of actual.vs)if(b.clave.startsWith('REF|'))claves.set(v,b.clave);
        if(k.startsWith('["RESIDUAL BS"')){
          const de=[...new Set(b.vs.map(v=>v.cuenta))],a=[...new Set(actual.vs.map(v=>v.cuenta))];
          if(de.length!==1||a.length!==1){traslados.length=0;claves.clear();break;}
          if(de[0]!==a[0])traslados.push({clave:b.clave,de:de[0],a:a[0],bs:red(actual.montos[0]),usd:0});
        }
      }
      const ambiguo=[...f.map].some(([k,b])=>k.startsWith('["RESIDUAL BS"')&&(new Set(b.vs.map(v=>v.cuenta)).size!==1||new Set(r.map.get(k)!.vs.map(v=>v.cuenta)).size!==1));
      if(ambiguo)continue;
      const mismo=asientoCanonico(h.asiento)===asientoCanonico(vs[0].asiento);
      // Si es el mismo correlativo sin cambio de cuenta ni referencia
      // genérica, la validación ordinaria existente sigue siendo suficiente.
      if(mismo&&!traslados.length&&!claves.size&&!anterior)continue;
      const c:ConciliacionSfl={huella:createHash('sha256').update(JSON.stringify([id,real,f.firma,vs.map(v=>JSON.stringify(v)).sort()])).digest('hex'),envioId:id,periodo:h.periodo,cuenta:'Ambas cuentas / asiento completo',interno:h.asiento!,sfl:vs[0].asiento!,fechaSfl:vs[0].fecha,documentos:new Set(hs.map(v=>v.clave)).size,bs:red(hs.reduce((n,v)=>n+v.creBs-v.debBs,0)),usd:red(hs.reduce((n,v)=>n+v.creUsd-v.debUsd,0)),completo:true,traslados};
      candidatos.push({c,hs,vs,claves,confirmado:!!anterior||autoritativos.has(id)||mismo,real});
    }
  }
  const seleccion=candidatos.filter(x=>candidatos.filter(y=>y.c.envioId===x.c.envioId).length===1&&candidatos.filter(y=>y.real===x.real).length===1);
  const omitidos=new Set(seleccion.map(x=>x.c.envioId)),claves=new Map<Movimiento,string>(),conciliaciones:ConciliacionSfl[]=[],reconocidos:ConciliacionSfl[]=[];
  for(const x of seleccion){for(const [v,k] of x.claves)claves.set(v,k);if(!x.confirmado)conciliaciones.push(x.c);else reconocidos.push(x.c);}
  for(const [id,hs] of envios){const anterior=hs[0].conciliacionCompleta;if(anterior&&!omitidos.has(id)&&!autoritativos.has(id)&&reales.has(anterior.periodo+'|'+asientoCanonico(anterior.sfl)))throw new Error('El asiento conciliado '+anterior.sfl+' cambió en Softland. Cargue el mayor definitivo completo del mes para reconocer los importes reales.');}
  return {omitidos,claves,conciliaciones,reconocidos};
}
// El mismo cargador puede contabilizarse con otro correlativo o fecha dentro
// del mes. Solo proponemos un enlace cuando coincide TODA la cuenta del asiento,
// por documento/componente, fuente, NIT, concepto y ambos importes. Nunca por
// total, fecha, proveedor o una factura aislada. No se modifica ningún mayor.
function detectarConciliaciones(movs:Movimiento[],registros:RegistroAmort[],grupos:Grupo[]):ConciliacionSfl[]{
  const porMov=new Map<Movimiento,string>();for(const g of grupos)for(const v of g.movs)porMov.set(v,g.clave);
  const agruparAsientos=<T extends Movimiento>(vs:T[])=>{const map=new Map<string,T[]>();for(const v of vs){const k=llaveAsiento(v),a=map.get(k)||[];a.push(v);map.set(k,a);}return map;};
  const reales=agruparAsientos(movs),hist=agruparAsientos(registros);
  const marcador=(v:Movimiento)=>/\bAJUSTE RESIDUAL (BS|USD)\b/.exec(norm(v.ref))?.[1]||'';
  const firma=(vs:Movimiento[],claves:(v:Movimiento)=>string|undefined,interno=false)=>{
    const map=new Map<string,[number,number,number,number]>();
    for(const v of vs){
      const clave=claves(v),ajuste=marcador(v);
      const montos=[v.debBs,v.creBs,v.debUsd,v.creUsd] as [number,number,number,number];
      if(!clave||!v.asiento||!v.fuente||v.nit==='ND'||!v.ref||montos.some(n=>!Number.isFinite(n)||n<0)||!montos.some(n=>n>0))return null;
      // Admitir débitos únicamente de ajustes residuales explícitos; no
      // confundir un reverso con una amortización. En el historial exigimos
      // además la marca registrada al autorizar/generar el ajuste.
      if((v.debBs||v.debUsd)&&!ajuste)return null;
      if(interno&&!!(v as RegistroAmort).ajusteResidual!==!!ajuste)return null;
      if(ajuste==='BS'&&(!(v.debBs>0)||v.creBs||v.debUsd||v.creUsd))return null;
      if(ajuste==='USD'&&(v.debBs||v.creBs||!!v.debUsd===!!v.creUsd))return null;
      const k=JSON.stringify([clave,doc(v.fuente),v.nit,norm(referenciaAsientoAmortizacion(v.ref,v.periodo)),ajuste]);
      const a=map.get(k)||[0,0,0,0];montos.forEach((n,i)=>a[i]+=n);map.set(k,a);
    }
    return JSON.stringify([...map].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,...v.map(red)]));
  };
  const pares:ConciliacionSfl[]=[];
  for(const [k,hs] of hist){
    const h=hs[0];
    // Una cuota ordinaria aislada sigue sin ser evidencia suficiente. Un
    // ajuste explícito autorizado sí puede conciliarse si es el asiento
    // completo, único e idéntico por documento, concepto y DEBE/HABER.
    if(reales.has(k)||hs.some(v=>v.asientoOriginal||!v.envioId||v.envioId!==h.envioId)||new Set(hs.map(v=>v.clave)).size<2&&!hs.every(v=>v.ajusteResidual))continue;
    const f=firma(hs,v=>(v as RegistroAmort).clave,true);if(!f)continue;
    for(const [real,vs] of reales){
      const v=vs[0];
      if(hist.has(real)||v.periodo!==h.periodo||v.cuenta!==h.cuenta||!/^CG[0-9]+$/i.test(v.asiento||'')||!vs.every(x=>x.fecha===v.fecha))continue;
      if(firma(vs,x=>porMov.get(x))!==f)continue;
      const huella=createHash('sha256').update(JSON.stringify([h.envioId,k,real,v.fecha,f,vs.map(x=>JSON.stringify(x)).sort()])).digest('hex');
      pares.push({huella,envioId:h.envioId!,periodo:h.periodo,cuenta:h.cuenta,interno:h.asiento!,sfl:v.asiento!,fechaSfl:v.fecha,documentos:new Set(hs.map(x=>x.clave)).size,bs:red(hs.reduce((n,x)=>n+x.creBs-x.debBs,0)),usd:red(hs.reduce((n,x)=>n+x.creUsd-x.debUsd,0))});
    }
  }
  // Una relación ambigua no se adopta: no se consume el mismo asiento real
  // por dos confirmaciones ni se elige entre varios asientos iguales.
  return pares.filter(p=>pares.filter(x=>x.envioId===p.envioId&&x.cuenta===p.cuenta).length===1&&pares.filter(x=>x.periodo===p.periodo&&asientoCanonico(x.sfl)===asientoCanonico(p.sfl)&&x.cuenta===p.cuenta).length===1);
}
type AutorizacionResidual={clave:string;huella:string;nota:string;usuario:string;fecha:string};
type ResidualBs={moneda?:'USD';saldo?:number;cuentaOrigen?:string;bloqueo?:string;monto:number;cuenta:string;cc:string;huella:string;cuentaEnPlan:boolean;autorizado:boolean;nota?:string;usuario?:string};
export function semanaAmortizacion(date:string){
  const d=new Date(date+'T00:00:00Z');
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)throw new Error('Fecha semanal inválida.');
  const fin=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  if(d.getUTCDate()===fin)return 4;
  if(d.getUTCDay()!==1)throw new Error('Seleccione un lunes o el último día del mes para el cierre.');
  return Math.min(4,Math.ceil(d.getUTCDate()/7));
}
type CorteMayor={fecha:string;envios:number[];filas:number;duplicadas:number;nuevas:number;retiradas:number;cuentas:ReturnType<typeof totalesMayorMes>};
type Semanal={mayoresDefinitivos?:Record<string,CorteMayor>;semana:number;origen:string;alcance?:"ejercicio"|"mes";historialVerificado?:boolean;baseMayorVerificada?:boolean};
type Linea={clave:string;cuenta:string;cc:string;nit:string;fuente:string;referencia:string;debeBs:number;debeUsd:number;haberBs:number;haberUsd:number};
type ManualMercadeo={clave:string;bs:number;usd:number;cc:string;nota:string};
type Partida=Clasif&{ajusteResidual?:ResidualBs;traspaso?:EstadoTraspaso;manualMercadeo?:boolean;autorizadoMercadeoBs?:number;autorizadoMercadeoUsd?:number;notaMercadeo?:string;saldoAnteriorBs:number;saldoAnteriorUsd:number;debitosMesBs:number;debitosMesUsd:number;creditosMesBs:number;creditosMesUsd:number;fecha:string;fechaPrimerMovimiento?:string;fechaOrigenCargo?:string;mesOrigen?:string;revisionInicio?:boolean;inicioSugerido?:string;fuente:string;cargosBs:number;cargosUsd:number;ajustesBs:number;ajustesUsd:number;amortizadoBs:number;amortizadoUsd:number;amortizadoMesBs:number;amortizadoMesUsd:number;saldoBs:number;saldoUsd:number;saldoContableBs:number;saldoContableUsd:number;saldoProyectadoBs:number;saldoProyectadoUsd:number;propuestoBs:number;propuestoUsd:number;estado:string;motivo:string;clasificado:boolean;pendiente:boolean;esperaMercadeo:boolean;origen:string;cruces:Cruce[];distribucion?:{cc:string;pct:number}[]};
// Cuotas de cierre pendientes: separar las amortizaciones de los ajustes
// residuales (que pueden tener signo contrario). Es un aviso operativo, no un
// bloqueo ni otra línea contable. Usa la cuota vigente calculada del documento.
export function cuotasPendientesCierre(partidas:Partida[],semanal?:Semanal){
  if(semanal?.semana!==4)return [];
  return partidas.filter(p=>!p.ajusteResidual&&!p.pendiente&&(p.propuestoBs>0||p.propuestoUsd>0)).map(p=>{
    const faltaBs=red(Math.max(0,p.propuestoBs)),faltaUsd=red(Math.max(0,p.propuestoUsd));
    const registradoBs=red(p.amortizadoMesBs),registradoUsd=red(p.amortizadoMesUsd);
    const estado=registradoBs>0||registradoUsd>0?'REGISTRADA POR MONTO MENOR':registradoBs<0||registradoUsd<0?'REVERSO NETO / CUOTA PENDIENTE':'SIN REGISTRO DE CUOTA';
    return {clave:p.clave,proveedor:p.proveedor,referencia:p.referencia,cuenta:p.contrapartida,manualMercadeo:!!p.manualMercadeo,estado,esperadoBs:red(registradoBs+faltaBs),esperadoUsd:red(registradoUsd+faltaUsd),registradoBs,registradoUsd,faltaBs,faltaUsd};
  }).sort((a,b)=>Number(b.estado==='REGISTRADA POR MONTO MENOR')-Number(a.estado==='REGISTRADA POR MONTO MENOR')||b.faltaBs-a.faltaBs||b.faltaUsd-a.faltaUsd||a.clave.localeCompare(b.clave));
}
// Evidencia de una edición en SFL: comparar solo el mismo asiento (incluido
// el correlativo enlazado previamente), cuenta y documento agrupado. Si otro
// correlativo pudiera corresponder, NO inferimos que hubo un error manual.
function diferenciasAsientosCierre(registros:RegistroAmort[],movs:Movimiento[],grupos:Grupo[],periodo:string){
  const porMov=new Map<Movimiento,string>();for(const g of grupos)for(const v of g.movs)porMov.set(v,g.clave);
  const porLlave=new Map<string,RegistroAmort[]>();
  for(const h of registros){
    if(h.periodo!==periodo||!h.asiento||h.ajusteResidual||h.debBs||h.debUsd||h.creBs<0||h.creUsd<0||(!h.creBs&&!h.creUsd))continue;
    const k=JSON.stringify([llaveAsiento(h),h.clave]);const a=porLlave.get(k)||[];a.push(h);porLlave.set(k,a);
  }
  const dif=[];
  for(const hs of porLlave.values()){
    const h=hs[0],g=grupos.find(x=>x.clave===h.clave);
    if(!g||!movs.some(v=>llaveAsiento(v)===llaveAsiento(h)))continue;
    const reales=movs.filter(v=>llaveAsiento(v)===llaveAsiento(h)&&porMov.get(v)===h.clave);
    // No etiquetar como menor una fuente que no se pudo localizar. La
    // diferencia de cuota sigue visible aunque no tenga enlace inequívoco.
    if(!reales.length||!reales.some(v=>v.creBs>0||v.creUsd>0))continue;
    const esperadoBs=red(hs.reduce((n,v)=>n+v.creBs,0)),esperadoUsd=red(hs.reduce((n,v)=>n+v.creUsd,0));
    const registradoBs=red(reales.reduce((n,v)=>n+v.creBs-v.debBs,0)),registradoUsd=red(reales.reduce((n,v)=>n+v.creUsd-v.debUsd,0));
    const diferenciaBs=red(esperadoBs-registradoBs),diferenciaUsd=red(esperadoUsd-registradoUsd);
    // Un céntimo de diferencia de redondeo no se atribuye a una edición.
    if(Math.abs(diferenciaBs)<=.01&&Math.abs(diferenciaUsd)<=.01)continue;
    dif.push({clave:h.clave,asiento:h.asiento||'',cuenta:h.cuenta,referencia:g.referencia,esperadoBs,esperadoUsd,registradoBs,registradoUsd,diferenciaBs,diferenciaUsd});
  }
  return dif;
}
function distribuir(v:number,ds:{cc:string;pct:number}[]){const cents=Math.round(v*100);let prev=0,weight=0;return ds.map((d,i)=>{weight+=d.pct;const acum=i===ds.length-1?cents:Math.round(cents*weight);const p=(acum-prev)/100;prev=acum;return p;});}
export function calcularAmortizacion(qdata:{movs:Movimiento[];periodo:string;desde:string;asiento:string;fecha:string;posteriores:number;semanal?:Semanal;registros?:RegistroAmort[];manuales?:ManualMercadeo[];residuales?:AutorizacionResidual[]},ds:Clasif[],m:Maestro){
  // Solo se dejan de sumar las confirmaciones que ya existían al importar
  // un mayor definitivo de su mes. Las nuevas confirmaciones siguen vigentes.
  const registrosOriginales=qdata.registros||[];
  const sustituidos=registrosOriginales.filter(h=>h.envioId&&qdata.semanal?.mayoresDefinitivos?.[h.periodo]?.envios.includes(h.envioId));
  const completos=conciliarAsientosCompletos(qdata.movs,qdata.registros||[],new Set(sustituidos.map(h=>h.envioId!)));
  qdata={...qdata,registros:qdata.registros?.filter(h=>!h.envioId||!completos.omitidos.has(h.envioId)&&!qdata.semanal?.mayoresDefinitivos?.[h.periodo]?.envios.includes(h.envioId))};
  ds=ds.map(d=>({...d,cc:resolverCentro(d.cc,m).codigo}));
  const per=qdata.periodo,grupos=gruposCalculo(qdata.movs,ds,m,registrosOriginales,completos.claves),catalogo=new Map(ds.map(d=>[d.clave,d])),partidas:Partida[]=[],lineas:Linea[]=[];
  // Las confirmaciones se aplican DESPUÉS de clasificar/cruzar los movimientos.
  // No se suman si la misma partida/asiento ya consta en el mayor.
  // La vista previa usa el mayor real una sola vez. El cargador queda
  // bloqueado hasta que Contabilidad confirme la correspondencia.
  const diferenciasAsientos=qdata.semanal?.mayoresDefinitivos?.[per]?diferenciasAsientosCierre(sustituidos,qdata.movs,grupos,per):[];
  const conciliaciones=[...completos.conciliaciones,...detectarConciliaciones(qdata.movs,qdata.registros||[],grupos)];
  if(conciliaciones.length)qdata={...qdata,registros:qdata.registros?.map(h=>{
    const p=conciliaciones.find(x=>!x.completo&&x.envioId===h.envioId&&x.cuenta===h.cuenta&&x.periodo===h.periodo&&asientoCanonico(x.interno)===asientoCanonico(h.asiento));
    return p?{...h,asiento:p.sfl}:h;
  })};
  const perdidos:string[]=[], confirmacionesAgregadas:Movimiento[]=[];
  // Si el asiento/cuenta ya está en el mayor, debe poder identificarse cada
  // partida y cuadrar el total. Un crédito con fuente o NIT alterado no se
  // puede sumar una segunda vez como si el asiento estuviera ausente.
  const claveAsiento=llaveAsiento;
  const entradasConfirmadas=new Map<string,RegistroAmort[]>();
  for(const h of qdata.registros||[]){const k=claveAsiento(h),ls=entradasConfirmadas.get(k)||[];ls.push(h);entradasConfirmadas.set(k,ls);}
  const visibles=new Set<string>();
  for(const [k,confirmados] of entradasConfirmadas){
    const reales=qdata.movs.filter(v=>claveAsiento(v)===k);if(!reales.length)continue;
    visibles.add(k);
    const neto=(ms:Movimiento[],mon:'Bs'|'Usd')=>red(ms.reduce((s,v)=>s+(mon==='Bs'?v.creBs-v.debBs:v.creUsd-v.debUsd),0));
    if(Math.abs(neto(reales,'Bs')-neto(confirmados,'Bs'))>.01||Math.abs(neto(reales,'Usd')-neto(confirmados,'Usd'))>.01)
      throw new Error('El mayor no coincide con el asiento confirmado '+confirmados[0].asiento+' / '+confirmados[0].cuenta+'. Verifique que estén todas las partidas y no existan líneas duplicadas.');
  }
  for(const h of qdata.registros||[]){
    const g=grupos.find(x=>x.clave===h.clave);
    const criterio=reglaNomina(h.nit,h.ref);
    if(!g||(criterio&&g.nomina?.cuenta!==criterio.cuenta)){perdidos.push(h.clave);continue;}
    const existentes=g.movs.filter(v=>asientoCanonico(v.asiento)===asientoCanonico(h.asiento)&&v.cuenta===h.cuenta&&v.periodo===h.periodo);
    const b=red(existentes.reduce((sum,v)=>sum+v.creBs-v.debBs,0)),u=red(existentes.reduce((sum,v)=>sum+v.creUsd-v.debUsd,0));
    if(existentes.length&&(Math.abs(b-red(h.creBs-h.debBs))>.01||Math.abs(u-red(h.creUsd-h.debUsd))>.01))throw new Error('El mayor no coincide con el asiento confirmado '+h.asiento+' / '+h.clave+'. Revise antes de continuar.');
    if(!existentes.length){
      if(visibles.has(claveAsiento(h)))throw new Error('El mayor no coincide con el asiento confirmado '+h.asiento+' / '+h.clave+'. El asiento está en el mayor pero no se identifica la partida: revise fuente, NIT y referencia.');
      g.movs.push(h);confirmacionesAgregadas.push(h);
    }
  }
  if(perdidos.length)throw new Error('Faltan documentos del historial confirmado: '+[...new Set(perdidos)].join(', ')+'. Revise el auxiliar de apertura o mayor.');
  const dsAuto=ds.filter(d=>!d.cuentaNoDeducible);
  for(const g of grupos){
    const traspaso=controlarTraspaso(g);
    if(traspaso&&traspaso.estado!=='PENDIENTE'&&!g.cruces.some(c=>c.regla.startsWith('Traspaso vinculado:'))){
      const tm=g.movs.filter(esTraspaso);
      g.cruces.push({desde:g.clave,hacia:g.clave,regla:traspaso.motivo,bs:red(tm.reduce((a,v)=>a+v.debBs-v.creBs,0)),usd:red(tm.reduce((a,v)=>a+v.debUsd-v.creUsd,0)),asientos:traspaso.asientos});
    }
    const guardada=catalogo.get(g.clave);
    const anterior=catalogo.get(g.claveOriginal||g.clave);
    const r=m.empresa==='FEBECA'?g.nomina:undefined;
    const compatible=r?[guardada,anterior].find(x=>x?.cuenta===r.cuenta&&x.contrapartida===PREP):undefined;
    const copia=guardada&&g.fecha>='2026-07-01'&&g.fecha<'2027-07-01'&&copiaReglaBase(m.empresa,guardada);
    const c=r||copia?undefined:guardada;
    const espera=m.empresa==='FEBECA'&&esperaMercadeo(g);
    const manual=espera?qdata.manuales?.find(x=>x.clave===g.clave):undefined;
    const ict=m.empresa==='FEBECA'&&c?.tipo==='ACTIVO FIJO'&&autorizadoICT(g);
    if(ict)g.cruces[0].regla+=' · '+AUT_ICT;
    const auto=r?(()=>{
      const plazo=plazoReferencia(g.referencia,g.fecha);
      const candidatos=ds.filter(d=>d.nit==='J003274445'&&d.cuenta===r.cuenta&&d.cc!==NEUTRO&&d.cc);
      const ccs=[...new Set(candidatos.map(d=>d.cc))];
      const cc=r.tipo==='GASTO'?(compatible?.cc&&compatible.cc!==NEUTRO?compatible.cc:ccs.length===1?ccs[0]:''):NEUTRO;
      const inicio=compatible?.inicio||plazo.inicio,meses=compatible?.meses||(plazo.meses|| (plazo.motivo==='Sin plazo explícito'?1:0));
      return {clasif:{clave:g.clave,nit:g.nit,proveedor:m.terceros.get(g.nit)||compatible?.proveedor||'',referencia:g.referencia,...r,cc,contrapartida:PREP,inicio,meses},origen:'Regla Contabilidad CESTATICKET',motivo:meses?'':plazo.motivo};
    })():!c&&m.empresa==='FEBECA'&&!espera&&!g.incidenciaNomina?claseAuto(g,dsAuto,m):!c&&m.empresa!=='FEBECA'?reglaAprobada(g,m,grupos):null;const clasificado=!!c||!!auto||espera;
    let original:Clasif=espera?{clave:g.clave,nit:g.nit,proveedor:m.terceros.get(g.nit)||c?.proveedor||'',referencia:g.referencia,tipo:'GASTO',cuenta:HERRAGRO,cc:manual?.cc||m.reglas?.find(x=>x.febecaModo==='mercadeo')?.cc||c?.cc||'',contrapartida:AMORT,inicio:'',meses:0}:c||auto?.clasif||{clave:g.clave,nit:g.nit,proveedor:m.terceros.get(g.nit)||'',referencia:g.referencia,tipo:'',cuenta:'',cc:'',contrapartida:'',inicio:addMonths(g.fecha.slice(0,7),1),meses:0};
    const rf=!espera&&clasificado?reglaFebecaPara(g,original,c,auto,m):undefined;
    const campos=rf?.febecaCampos||[];
    if(rf&&rf.activo&&campos.length){
      original={...original,...Object.fromEntries(['cuenta','cc','contrapartida'].filter(k=>campos.includes(k)).map(k=>[k,rf[k as keyof ReglaAmort]])),meses:campos.includes('meses')&&rf.meses>0?rf.meses:original.meses};
    }
    const enlace=resolverCentro(original.cc,m),clasif={...original,cc:enlace.codigo};
    const viaPrep=clasif.contrapartida===PREP && !SIN.has(clasif.tipo);
    // Las dos caras verificadas de un traspaso interno no son cargos
    // nuevos ni cuotas registradas. Excluirlas de la base teórica, no del mayor.
    const paresInternos=new Set(traspaso?.estado==='INTERNO'?g.movs.filter(esTraspaso).map(v=>v.fecha+'|'+v.asiento):[]);
    const recuperados=clasificado&&clasif.tipo==='GASTO'&&clasif.contrapartida===AMORT&&!espera
      ?recuperarCargoReclasificado(g,paresInternos):{origenes:new Set<Movimiento>(),cargos:new Set<Movimiento>()};
    if(traspaso&&recuperados.cargos.size){
      const nota=' · Base amortizable recuperada por reclasificación íntegra .2.006 → .1.006: '+[...recuperados.origenes].map(v=>v.asiento).join(', ')+' → '+[...recuperados.cargos].map(v=>v.asiento).join(', ')+'. No es una cuota registrada.';
      traspaso.motivo+=nota;
      const cruce=g.cruces.find(c=>c.regla.startsWith('Traspaso interno verificado'));if(cruce)cruce.regla+=nota;
    }
    const valores=(mon:'Bs'|'Usd')=>{
      let cargos=0,ajustes=0,prev=0,mes=0;
      for(const v of g.movs){if(recuperados.origenes.has(v)||(paresInternos.has(v.fecha+'|'+v.asiento)&&!recuperados.cargos.has(v)))continue;const deb=v['deb'+mon as 'debBs'|'debUsd'],cre=v['cre'+mon as 'creBs'|'creUsd'];
        if(v.cuenta===PREP&&esResidualImportado(v)&&!viaPrep){const ab=cre-deb;if(v.periodo<per)prev+=ab;else if(v.periodo===per)mes+=ab;continue;}
        if(v.cuenta===PREP){cargos+=deb;if(!viaPrep)ajustes+=cre;}
        if(viaPrep?v.cuenta===PREP:v.cuenta===AMORT){
          const ab=viaPrep?cre:cre-deb;if(v.periodo<per)prev+=ab;else if(v.periodo===per)mes+=ab;
        }
      }
      return {cargos:red(cargos),ajustes:red(ajustes),prev:red(prev),mes:red(mes)};
    };
    const bs=valores('Bs'),usd=valores('Usd');
    const errs=espera?[]:clasificado?validar(clasif):['Clasificación pendiente'];
    if(rf&&campos.includes('contrapartida')&&rf.febecaBase?.contrapartida!==clasif.contrapartida&&g.movs.some(v=>v.cuenta===rf.febecaBase?.contrapartida&&(v.creBs>0||v.creUsd>0)))errs.push('Contrapartida histórica con créditos registrados: revisar la reclasificación.');
    if(qdata.registros?.some(h=>h.clave===g.clave&&!h.ajusteResidual&&h.cuenta!==clasif.contrapartida))errs.push('La contrapartida cambió después de registrar un asiento; revise el historial antes de continuar.');
    if(rf&&!rf.activo)errs.push('Regla FEBECA inactiva: '+rf.nombre);
    if(auto?.motivo&&!(rf?.activo&&campos.includes('meses')&&rf.meses>0&&auto.clasif.meses===0)){
      const neto=netoGrupo(g);
      if(auto.motivo==='Saldo negativo en Bs.; conciliar exceso de aplicación antes de amortizar.'&&red(neto.bs)>=0){
        if(red(neto.bs)>0&&red(neto.usd)===0)errs.push('Saldo positivo en Bs. con USD conciliado: verifique si el ajuste residual se registró más de una vez.');
      }else errs.push(auto.motivo);
    }
    if(m.empresa!=='FEBECA'&&g.nomina&&clasificado&&(clasif.cuenta!==g.nomina.cuenta||clasif.tipo!==g.nomina.tipo||clasif.meses!==1))errs.push('Nómina/comisión incompatible con referencia original');
    if(g.incidenciaNomina)errs.push(g.incidenciaNomina);
    if(!r&&['7.1.3.22.1.002','7.1.3.22.1.003'].includes(clasif.cuenta)&&(g.nit==='J003274445'||g.movs.some(v=>/^CESTATICKET\b/.test(norm(v.ref))))&&!g.movs.some(v=>v.cuenta===PREP&&!esResidualImportado(v)&&(v.debBs>0||v.debUsd>0)&&/\bCOMISION(?:ES)?\b/.test(norm(v.ref))))errs.push('La referencia original del cargo no identifica comisión: revisar antes de contabilizar');
    if(traspaso?.estado==='PENDIENTE')errs.push(traspaso.motivo);
    const noAmort=traspaso?.estado==='CERRADO'||espera||clasificado&&SIN.has(clasif.tipo)||!!(auto?.origen.startsWith('Regla aprobada')&&!clasif.tipo&&Math.abs(netoGrupo(g).bs)<=.01&&Math.abs(netoGrupo(g).usd)<=.01);
    // Fecha de origen = primer cargo real del documento en prepagados, no
    // el mes de la referencia ni la fecha de un abono. Nómina y pagos directos
    // contra PREP mantienen su tratamiento contable previamente aprobado.
    const origenes=g.movs.filter(v=>v.cuenta===PREP&&!esResidualImportado(v)&&(v.debBs>0||v.debUsd>0)).sort((a,b)=>a.fecha.localeCompare(b.fecha));
    const mesOrigen=origenes.map(v=>v.periodo).sort()[0];
    // El auxiliar de apertura mensual sintetiza el día 01 y no trae asiento.
    // Mostrar solo el mes en ese caso; no inventar una fecha contable exacta.
    const fechaDetalle=(v?:Movimiento)=>v?(!v.asiento&&v.fecha.endsWith('-01')?v.periodo:v.fecha):undefined;
    const fechaPrimerMovimiento=fechaDetalle([...g.movs].sort((a,b)=>a.fecha.localeCompare(b.fecha))[0]);
    const fechaOrigenCargo=fechaDetalle(origenes[0]);
    const diferido=clasificado&&!noAmort&&clasif.tipo==='GASTO'&&clasif.contrapartida===AMORT;
    const origenRegistrado=mesOrigen?g.movs.filter(v=>v.cuenta===AMORT&&v.periodo<=mesOrigen):[];
    const historiaOrigen=origenRegistrado.reduce((s,v)=>s+v.creBs-v.debBs,0)>0.01||origenRegistrado.reduce((s,v)=>s+v.creUsd-v.debUsd,0)>0.01;
    const revisionInicio=!!(diferido&&mesOrigen&&periodoValido(clasif.inicio)&&clasif.inicio<=mesOrigen&&!historiaOrigen);
    const inicioSugerido=revisionInicio?addMonths(mesOrigen!,1):undefined;
    if(revisionInicio)errs.push('Inicio '+clasif.inicio+' coincide o precede al cargo original '+mesOrigen+'. Confirmar inicio y meses; sugerido desde '+inicioSugerido+'. No amortizar automáticamente.');

    if(!espera&&!ict&&firmaCargo(g.cruces)&&c?.origenGuardado!==firmaCargo(g.cruces))errs.push('Factura vinculada: confirmar si los cargos adicionales son correctos');
    const saldo=(x:typeof bs)=>red(x.cargos-x.ajustes-x.prev-x.mes);
    const saldoBs=saldo(bs),saldoUsd=saldo(usd);
    if(clasificado&&!noAmort&&(!m.cuentas.has(clasif.cuenta)||!m.cuentas.has(clasif.contrapartida)))errs.push('Cuenta no registrada en el plan');
    if(clasif.cuentaNoDeducible){
      if(m.empresa==='FEBECA'&&(clasif.cuenta!==PASAJE_DED||clasif.cuentaNoDeducible!==PASAJE_ND))errs.push('FEBECA: utilice las dos cuentas de pasajes al exterior aprobadas');
      if(!m.cuentas.has(clasif.cuentaNoDeducible))errs.push('Cuenta no deducible no registrada en el plan');
      if(!['FEBECA','BEVAL','SILLACA','PRISMA'].includes(m.empresa))errs.push('El reparto fiscal solo aplica a casas venezolanas');
    }
    const distribución=clasificado?reparto(clasif.cc,m):null;
    if(m.empresa==='FEBECA'&&!noAmort&&(clasif.cuenta===COMBUSTIBLE||c?.origenGuardado===AUT_MERCADEO)&&(!distribución||distribución.some(d=>d.cc===NEUTRO)))errs.push(enlace.motivo||'Configurar centro o distribución autorizada al 100% (no neutra)');
    const cuota=(x:typeof bs)=>{
      if(!clasificado||noAmort||errs.length||(diferido&&mesOrigen&&per<=mesOrigen)||per<clasif.inicio||(!qdata.semanal&&Math.abs(x.mes)>0.01))return 0;
      const neto=red(x.cargos-x.ajustes),restante=saldo(x),elapsed=Math.min(clasif.meses,Math.max(0,diffMonths(per,clasif.inicio)+1));
      if(neto<=0||restante<=0.01)return 0;
      const mensual=Math.max(0,Math.min(neto-x.prev,red(neto*elapsed/clasif.meses-x.prev)));
      const factor=qdata.semanal&&clasif.tipo==='GASTO'?qdata.semanal.semana/4:1;
      const diferencia=red(Math.max(0,Math.min(restante,red(mensual*factor)-x.mes)));
      // No emitir un asiento adicional de un céntimo por redondeo de una
      // cuota ya registrada antes de su último mes. Se conserva el saldo.
      if(diferido&&x.mes>0.01&&diferencia<=0.01&&elapsed<clasif.meses)return 0;
      return diferencia;
    };
    if(clasificado&&!noAmort&&(saldoBs < -0.01||saldoUsd < -0.01))errs.push('Saldo negativo: revisar cruce o saldo inicial');
    let propuestoBs=cuota(bs),propuestoUsd=cuota(usd);
    if(espera&&manual){
      propuestoBs=red(Math.max(0,manual.bs-bs.mes));propuestoUsd=red(Math.max(0,manual.usd-usd.mes));
      if(bs.mes<-.01||usd.mes<-.01)errs.push('Hay un reverso neto de Mercadeo en el mes: revise el histórico.');
      if(!qdata.semanal)errs.push('Use el control semanal para amortizar Mercadeo.');
      if((propuestoBs>saldoBs+.001&&propuestoBs>0)||(propuestoUsd>saldoUsd+.001&&propuestoUsd>0))errs.push('Monto autorizado supera el saldo disponible; ajuste Mercadeo.');
      if((propuestoBs||propuestoUsd)&&(!distribución||distribución.some(d=>d.cc===NEUTRO)||!m.cuentas.has(HERRAGRO)||!m.cuentas.has(AMORT)))errs.push('Configure cuenta y distribución de Mercadeo antes de registrar.');
    }
    if(!qdata.semanal&&((propuestoBs&&Math.abs(usd.mes)>0.01)||(propuestoUsd&&Math.abs(bs.mes)>0.01)))errs.push('Amortización contabilizada en una sola moneda: revisar antes de proponer otra línea');
    if((propuestoBs||propuestoUsd)&&!distribución)errs.push(enlace.motivo||explicarCentro(clasif.cc,m));
    const sinSaldo=Math.abs(saldoBs)<=0.01&&Math.abs(saldoUsd)<=0.01;
    // Documentos nuevos sin saldo no necesitan asiento, pero permanecen visibles para revisión.
    const netoReal=netoGrupo(g);
    const cerradaRegla=!!auto?.origen.startsWith('Regla aprobada')&&Math.abs(netoReal.bs)<=.01&&Math.abs(netoReal.usd)<=.01;
    // V61.3.9: un exceso de amortización en Bs., con USD cancelado, no
    // es una cuota ni exige inventar un plazo. No cambiar el mayor ni el catálogo.
    // Exigir historial verificado, origen identificable, cuenta/CC válidos y
    // ningún otro problema de clasificación, traspaso, nómina o cruce.
    const erroresResidual=new Set(['Plazo inválido (1 a 120 meses)','Saldo negativo: revisar cruce o saldo inicial','Saldo negativo en Bs.; conciliar exceso de aplicación antes de amortizar.']);
    const cargoOriginal=g.movs.filter(v=>v.cuenta===PREP&&!esResidualImportado(v)&&(v.debBs>0||v.debUsd>0));
    const aplicaciones=g.movs.filter(v=>v.cuenta===AMORT);
    const baseResidual=red(netoReal.bs);
    const netoAmortUsd=aplicaciones.reduce((n,v)=>n+v.creUsd-v.debUsd,0);
    let ajusteResidual:ResidualBs|undefined;
    if(qdata.semanal?.historialVerificado===true&&qdata.semanal.baseMayorVerificada===true&&
      ['FEBECA','BEVAL','SILLACA','PRISMA'].includes(m.empresa)&&clasificado&&!noAmort&&
      clasif.tipo==='GASTO'&&clasif.contrapartida===AMORT&&!g.nomina&&!traspaso&&!g.cruces.length&&
      g.nit!=='ND'&&!g.clave.startsWith('REF|')&&!!g.fuente&&cargoOriginal.length>0&&
      cargoOriginal.every(v=>v.asiento&&v.debBs>=0&&v.debUsd>=0)&&
      g.movs.every(v=>v.asiento&&[PREP,AMORT].includes(v.cuenta))&&
      !g.movs.some(v=>v.cuenta===PREP&&(v.creBs!==0||v.creUsd!==0))&&
      cargoOriginal.reduce((n,v)=>n+v.debUsd,0)>.01&&netoAmortUsd>.01&&
      m.cuentas.has(AMORT)&&m.cuentas.has(clasif.cuenta)&&distribución?.length&&
      !distribución.some(d=>d.cc===NEUTRO)&&
      baseResidual<0&&red(netoReal.usd)===0&&
      errs.every(e=>erroresResidual.has(e))){
      const huella=createHash('sha256').update(JSON.stringify([m.empresa,per,g.clave,baseResidual,clasif,distribución,g.movs.map(v=>JSON.stringify([v.fecha,v.periodo,v.asiento,v.cuenta,v.nit,v.fuente,v.ref,v.debBs,v.creBs,v.debUsd,v.creUsd])).sort()])).digest('hex');
      const aut=qdata.residuales?.find(x=>x.clave===g.clave&&x.huella===huella);
      const cuentaEnPlan=m.cuentas.has(CUENTA_RESIDUAL_BS);
      ajusteResidual={monto:-baseResidual,cuenta:CUENTA_RESIDUAL_BS,cc:clasif.cc,huella,cuentaEnPlan,autorizado:!!aut&&cuentaEnPlan,nota:aut?.nota,usuario:aut?.usuario};
    }
    // V61.3.13: diferencia cambiaria en USD con Bs. conciliado.
    // No reclasificar activos ni inventar cuotas; usar la cuenta real del abono.
    const saldoUSD=red(netoReal.usd);
    const cargosUSD=cargoOriginal.filter(v=>v.debBs>0&&v.debUsd>0);
    const creditosUSD=g.movs.filter(v=>v.creBs>0||v.creUsd>0);
    const cuentasAbono=[...new Set(creditosUSD.map(v=>v.cuenta))];
    const cuentaOrigenUSD=cuentasAbono.length===1?cuentasAbono[0]:'';
    const activo=clasif.tipo==='ACTIVO FIJO'&&cuentaOrigenUSD===PREP&&
      creditosUSD.every(v=>/^AF[0-9]+$/i.test(v.asiento||'')&&/^ACTIVO\s*:/i.test(v.ref))&&
      g.movs.every(v=>v.cuenta===PREP)&&
      new Set(creditosUSD.map(v=>norm(v.ref))).size===creditosUSD.length;
    const gasto=clasif.tipo==='GASTO'&&cuentaOrigenUSD===clasif.contrapartida&&
      m.cuentas.has(clasif.cuenta)&&distribución?.every(d=>d.cc!==NEUTRO)&&
      (cuentaOrigenUSD===AMORT||g.movs.every(v=>v.cuenta===PREP));
    const erroresUSD=new Set(['Plazo inválido (1 a 120 meses)','Saldo negativo: revisar cruce o saldo inicial',
      'Saldo negativo en USD; conciliar exceso de aplicación antes de amortizar.',
      'Saldo negativo en USD.; conciliar exceso de aplicación antes de amortizar.',
      ...(activo?['Conciliar doble aplicación de activo fijo; no amortizar.']:[])]);
    if(!ajusteResidual&&qdata.semanal&&clasificado&&!espera&&!g.nomina&&!g.incidenciaNomina&&!traspaso&&!g.cruces.length&&
      ['FEBECA','BEVAL','SILLACA','PRISMA'].includes(m.empresa)&&(activo||gasto)&&
      g.nit!=='ND'&&!g.clave.startsWith('REF|')&&!!g.fuente&&
      cargosUSD.length===1&&creditosUSD.some(v=>v.creBs>0&&v.creUsd>0)&&
      g.movs.every(v=>v.asiento&&[PREP,AMORT].includes(v.cuenta)&&[v.debBs,v.debUsd,v.creBs,v.creUsd].every(n=>n>=0))&&
      m.cuentas.has(cuentaOrigenUSD)&&distribución?.length&&red(netoReal.bs)===0&&saldoUSD!==0&&errs.every(e=>erroresUSD.has(e))){
      const huella=createHash('sha256').update(JSON.stringify(['USD',m.empresa,per,g.clave,saldoUSD,cuentaOrigenUSD,clasif,distribución,g.movs.map(v=>JSON.stringify([v.fecha,v.periodo,v.asiento,v.cuenta,v.nit,v.fuente,v.ref,v.debBs,v.creBs,v.debUsd,v.creUsd])).sort()])).digest('hex');
      const aut=qdata.residuales?.find(x=>x.clave===g.clave&&x.huella===huella);
      const cuentaEnPlan=m.cuentas.has(CUENTA_RESIDUAL_USD);
      const bloqueo=qdata.semanal.historialVerificado!==true||qdata.semanal.baseMayorVerificada!==true?'Verifique el mayor del ejercicio y confirme el historial de amortizaciones antes de autorizar.':undefined;
      ajusteResidual={moneda:'USD',saldo:saldoUSD,cuentaOrigen:cuentaOrigenUSD,monto:Math.abs(saldoUSD),cuenta:CUENTA_RESIDUAL_USD,cc:clasif.cc,huella,cuentaEnPlan,autorizado:!!aut&&cuentaEnPlan&&!bloqueo,nota:aut?.nota,usuario:aut?.usuario,bloqueo};
    }
    let pendiente=traspaso?.estado==='PENDIENTE'?true:traspaso?.estado==='CERRADO'?false:espera?!!manual&&errs.length>0:!cerradaRegla&&errs.length>0&&(!sinSaldo||clasificado&&!noAmort);
    if(errs.length||cerradaRegla||traspaso?.estado==='CERRADO'||traspaso?.estado==='PENDIENTE'){propuestoBs=0;propuestoUsd=0;}
    if(ajusteResidual){
      propuestoBs=ajusteResidual.autorizado&&ajusteResidual.moneda!=='USD'?-ajusteResidual.monto:0;propuestoUsd=ajusteResidual.autorizado&&ajusteResidual.moneda==='USD'?ajusteResidual.saldo!:0;
      pendiente=!ajusteResidual.autorizado;
    }
    const enEspera=espera&&traspaso?.estado!=='CERRADO'&&!pendiente&&!sinSaldo&&!propuestoBs&&!propuestoUsd;
    const estado=ajusteResidual?('AJUSTE '+(ajusteResidual.moneda||'BS')+(ajusteResidual.autorizado?' AUTORIZADO':' PENDIENTE')):traspaso?.estado==='CERRADO'?'TRASPASO CONCILIADO':traspaso?.estado==='PENDIENTE'?'REVISAR TRASPASO':espera?(pendiente?'REVISAR MERCADEO':propuestoBs||propuestoUsd?'MANUAL MERCADEO':sinSaldo?'AMORTIZADO':'ESPERA MERCADEO'):pendiente?'REVISAR':noAmort?'NO AMORTIZA':cerradaRegla?'AMORTIZADO':!clasificado?'SIN SALDO / SIN CLASIFICAR':propuestoBs||propuestoUsd?'PROPUESTO':Math.abs(bs.mes)>0.01||Math.abs(usd.mes)>0.01?'CONTABILIZADO':per<clasif.inicio?'NO INICIADO':sinSaldo?'AMORTIZADO':'SIN CUOTA';
    // El saldo contable viene de los movimientos, no de la cuota teórica ni
    // de componentes redondeados a centavos. Las propuestas son una proyección.
    const prevReal=netoGrupo({...g,movs:g.movs.filter(v=>v.periodo<per)});
    const movMes=g.movs.filter(v=>v.periodo===per);
    const p:Partida={...clasif,traspaso,ajusteResidual,...(espera?{manualMercadeo:true,autorizadoMercadeoBs:manual?.bs??Math.max(0,bs.mes),autorizadoMercadeoUsd:manual?.usd??Math.max(0,usd.mes),notaMercadeo:manual?.nota||''}:{}),saldoAnteriorBs:prevReal.bs,saldoAnteriorUsd:prevReal.usd,debitosMesBs:movMes.reduce((s,v)=>s+v.debBs,0),debitosMesUsd:movMes.reduce((s,v)=>s+v.debUsd,0),creditosMesBs:movMes.reduce((s,v)=>s+v.creBs,0),creditosMesUsd:movMes.reduce((s,v)=>s+v.creUsd,0),mesOrigen,fechaPrimerMovimiento,fechaOrigenCargo,revisionInicio,inicioSugerido,saldoContableBs:netoReal.bs,saldoContableUsd:netoReal.usd,saldoProyectadoBs:netoReal.bs-propuestoBs,saldoProyectadoUsd:netoReal.usd-propuestoUsd,fecha:g.fecha,fuente:g.fuente,referencia:clasif.referencia||g.referencia,cargosBs:bs.cargos,cargosUsd:usd.cargos,ajustesBs:bs.ajustes,ajustesUsd:usd.ajustes,amortizadoBs:red(bs.prev+bs.mes),amortizadoUsd:red(usd.prev+usd.mes),amortizadoMesBs:bs.mes,amortizadoMesUsd:usd.mes,saldoBs:red((ajusteResidual?netoReal.bs:saldoBs)-propuestoBs),saldoUsd:red((ajusteResidual?netoReal.usd:saldoUsd)-propuestoUsd),propuestoBs,propuestoUsd,estado,motivo:ajusteResidual?.moneda==='USD'?(ajusteResidual.autorizado?'Ajuste residual USD autorizado · '+ajusteResidual.nota+' · '+ajusteResidual.usuario:'Bs. conciliados. Confirme la diferencia en cambio; no es amortización ni modifica la clasificación.')+' · '+CUENTA_RESIDUAL_USD+(ajusteResidual.cuentaEnPlan?'':' · Cuenta pendiente en plan local.')+(ajusteResidual.bloqueo?' · '+ajusteResidual.bloqueo:''):ajusteResidual?(ajusteResidual.autorizado?'Ajuste residual solo Bs. autorizado · '+CUENTA_RESIDUAL_BS+' · '+ajusteResidual.nota+' · '+ajusteResidual.usuario:'Exceso de amortización en Bs. con USD conciliado. Confirme ajuste residual; no requiere plazo.')+(ajusteResidual.cuentaEnPlan?'':' · Cuenta '+CUENTA_RESIDUAL_BS+' pendiente en plan local.'):traspaso?.estado==='CERRADO'||traspaso?.estado==='PENDIENTE'?traspaso.motivo:espera?(errs.join('; ')||(propuestoBs||propuestoUsd?'Monto manual autorizado; solo diferencia pendiente'+(manual?.nota?' · '+manual.nota:''):sinSaldo?'Sin saldo disponible':'Sin diferencia autorizada; esperar ventas de Mercadeo')):[errs.join('; ')||('nota' in (auto||{})?(auto as {nota?:string}).nota||'':''),traspaso?.motivo].filter(Boolean).join('; '),clasificado,pendiente,esperaMercadeo:enEspera,origen:espera?'Regla Contabilidad · Mercadeo manual':rf&&campos.length?'Regla FEBECA · '+rf.nombre:c?'Catálogo aprobado':auto?.origen||(traspaso?'Control de traspasos':'Sin clasificación'),cruces:g.cruces,distribucion:m.perfiles.has(clasif.cc)&&distribución?distribución.map(d=>({...d,pct:d.pct*100})):undefined};
    partidas.push(p);
    if(ajusteResidual?.autorizado&&ajusteResidual.moneda==='USD'&&distribución){
      const u=distribuir(ajusteResidual.monto,distribución),negativo=ajusteResidual.saldo!<0;
      const base={clave:g.clave,nit:g.nit,fuente:g.fuente,referencia:referenciaAsientoAmortizacion(g.referencia||p.referencia,per)+' (AJUSTE RESIDUAL USD)',debeBs:0,haberBs:0};
      lineas.push({...base,cuenta:ajusteResidual.cuentaOrigen!,cc:NEUTRO,debeUsd:negativo?ajusteResidual.monto:0,haberUsd:negativo?0:ajusteResidual.monto});
      distribución.forEach((d,i)=>{if(u[i])lineas.push({...base,cuenta:CUENTA_RESIDUAL_USD,cc:d.cc,debeUsd:negativo?0:u[i],haberUsd:negativo?u[i]:0});});
    }else if(ajusteResidual?.autorizado&&distribución){
      const b=distribuir(ajusteResidual.monto,distribución);
      const base={clave:g.clave,nit:g.nit,fuente:g.fuente,referencia:referenciaAsientoAmortizacion(g.referencia||p.referencia,per)+' (AJUSTE RESIDUAL BS)'};
      lineas.push({...base,cuenta:AMORT,cc:NEUTRO,debeBs:ajusteResidual.monto,debeUsd:0,haberBs:0,haberUsd:0});
      distribución.forEach((d,i)=>{if(b[i])lineas.push({...base,cuenta:CUENTA_RESIDUAL_BS,cc:d.cc,debeBs:0,debeUsd:0,haberBs:b[i],haberUsd:0});});
    }else if((propuestoBs||propuestoUsd)&&distribución){
      const b=distribuir(propuestoBs,distribución),u=distribuir(propuestoUsd,distribución),base={clave:g.clave,nit:g.nit,fuente:g.fuente,referencia:referenciaAsientoAmortizacion(g.referencia||p.referencia,per)};
      if(clasif.cuentaNoDeducible){
        const dividir=(importes:number[],previo:number)=>{
          let acum=Math.round(previo*100);
          return importes.map(v=>{const cents=Math.round(v*100),mitad=Math.round((acum+cents)/2)-Math.round(acum/2);acum+=cents;return [mitad/100,(cents-mitad)/100];});
        };
        const db=dividir(b,p.amortizadoBs),du=dividir(u,p.amortizadoUsd);
        distribución.forEach((d,i)=>[clasif.cuenta,clasif.cuentaNoDeducible!].forEach((cuenta,j)=>{
          if(db[i][j]||du[i][j])lineas.push({...base,cuenta,cc:d.cc,debeBs:db[i][j],debeUsd:du[i][j],haberBs:0,haberUsd:0});
        }));
      }else distribución.forEach((d,i)=>{if(b[i]||u[i])lineas.push({...base,cuenta:clasif.cuenta,cc:d.cc,debeBs:b[i],debeUsd:u[i],haberBs:0,haberUsd:0});});
      lineas.push({...base,cuenta:clasif.contrapartida,cc:NEUTRO,debeBs:0,debeUsd:0,haberBs:propuestoBs,haberUsd:propuestoUsd});
    }
  }
  partidas.sort((a,b)=>Number(b.pendiente)-Number(a.pendiente)||a.fecha.localeCompare(b.fecha)||a.clave.localeCompare(b.clave));
  const totals=Object.fromEntries(['saldoAnteriorBs','saldoAnteriorUsd','debitosMesBs','debitosMesUsd','creditosMesBs','creditosMesUsd','amortizadoMesBs','amortizadoMesUsd','cargosBs','cargosUsd','amortizadoBs','amortizadoUsd','propuestoBs','propuestoUsd','saldoBs','saldoUsd','saldoContableBs','saldoContableUsd','saldoProyectadoBs','saldoProyectadoUsd'].map(k=>[k,red(partidas.reduce((s,p)=>s+Number(p[k as keyof Partida]||0),0))]));
  // Cuadre independiente con las cuentas originales, sin reasignarlas a la
  // contrapartida de la cuota propuesta. Confirmaciones no duplicadas aparte.
  const cuentasCuadre=[PREP,AMORT].map(cuenta=>{
    const mv=qdata.movs.filter(v=>v.cuenta===cuenta), hs=confirmacionesAgregadas.filter(v=>v.cuenta===cuenta);
    const net=(ms:Movimiento[],mon:'Bs'|'Usd')=>ms.reduce((sum,v)=>sum+(mon==='Bs'?v.debBs-v.creBs:v.debUsd-v.creUsd),0);
    const mayorBs=net(mv,'Bs'),mayorUsd=net(mv,'Usd'),confirmadosBs=net(hs,'Bs'),confirmadosUsd=net(hs,'Usd');
    const contableBs=mayorBs+confirmadosBs,contableUsd=mayorUsd+confirmadosUsd;
    const propuestoBs=partidas.filter(p=>(p.ajusteResidual?.cuentaOrigen||p.contrapartida)===cuenta).reduce((s,p)=>s+p.propuestoBs,0),propuestoUsd=partidas.filter(p=>(p.ajusteResidual?.cuentaOrigen||p.contrapartida)===cuenta).reduce((s,p)=>s+p.propuestoUsd,0);
    return {cuenta,mayorBs,mayorUsd,confirmadosBs,confirmadosUsd,contableBs,contableUsd,propuestoBs,propuestoUsd,proyectadoBs:contableBs-propuestoBs,proyectadoUsd:contableUsd-propuestoUsd};
  });
  const totalCuadre=Object.fromEntries(Object.keys(cuentasCuadre[0]).filter(k=>k!=='cuenta').map(k=>[k,red(cuentasCuadre.reduce((sum,c)=>sum+Number(c[k as keyof typeof c]),0))])) as Omit<typeof cuentasCuadre[number],'cuenta'>;
  const cuadre={cuentas:cuentasCuadre,total:totalCuadre,diferenciaBs:red(totals.saldoContableBs-totalCuadre.contableBs),diferenciaUsd:red(totals.saldoContableUsd-totalCuadre.contableUsd)};
  const warnings:string[]=[];if(conciliaciones.length)warnings.push('Conciliación SFL pendiente: revise y confirme la coincidencia exacta de los asientos. La vista previa no duplica sus créditos; la emisión queda bloqueada.');if(qdata.semanal?.historialVerificado===false)warnings.push('Reconstrucción preliminar: puede incluir cuotas de meses anteriores ya contabilizadas fuera de la aplicación. Revise el histórico real de amortización antes de generar un cargador. Puede calcular y descargar el auxiliar sin cargar otro archivo.');if(qdata.semanal?.origen.startsWith('Auxiliar '))warnings.push('Base de apertura importada: confirme que incluya todos los anticipos y amortizaciones efectivamente registrados al cierre anterior. Las propuestas no marcadas como registradas no se suman al histórico.');if(qdata.posteriores)warnings.push(qdata.posteriores+' movimientos posteriores al corte fueron excluidos.');
  if(cuadre.diferenciaBs||cuadre.diferenciaUsd)warnings.push('El saldo de las partidas no coincide con la base contable. Revise el cuadre antes de emitir un asiento.');
  const faltantes=ds.filter(d=>!grupos.some(g=>g.clave===d.clave));if(faltantes.length)warnings.push(faltantes.length+' documentos del catálogo no aparecen en el mayor del período.');
  const mayorDesde=qdata.movs.map(m=>m.periodo).sort()[0];
  if(mayorDesde&&mayorDesde!==qdata.desde)warnings.push('Primer movimiento disponible: '+mayorDesde+'. Verifique que el mayor abarque desde '+qdata.desde+'; puede no haber movimientos en julio.');
  const cuotasCierre=cuotasPendientesCierre(partidas,qdata.semanal);
  const confirmadosPorAsiento=new Map<string,{asiento:string;fecha:string;cuenta:string;componentes:number;bs:number;usd:number}>();
  for(const v of confirmacionesAgregadas){
    const k=JSON.stringify([v.asiento,v.fecha,v.cuenta]);
    const item=confirmadosPorAsiento.get(k)||{asiento:v.asiento||'',fecha:v.fecha,cuenta:v.cuenta,componentes:0,bs:0,usd:0};
    item.componentes++;item.bs+=v.creBs-v.debBs;item.usd+=v.creUsd-v.debUsd;confirmadosPorAsiento.set(k,item);
  }
  const confirmacionesNoVisibles=[...confirmadosPorAsiento.values()].map(v=>({...v,bs:red(v.bs),usd:red(v.usd)}));
  return {versionReclasificacionCargo:61324,versionAlertas:61323,confirmacionesNoVisibles,versionControlCierre:61319,cuotasCierre,diferenciasAsientos,versionRepartoFiscal:61315,versionConciliacionSfl:61322,conciliaciones,conciliacionesReconocidas:completos.reconocidos,versionResidualUsd:61313,versionResidualBs:6139,reglaInicioVersion:6003,versionMercadeo:612,versionTraspasos:613,formatoAuxiliar:6004,semanal:qdata.semanal,periodo:per,mayorDesde,asiento:qdata.asiento,fecha:qdata.fecha,desde:qdata.desde,partidas,lineas,totals,cuadre,warnings,clasificados:partidas.filter(p=>p.clasificado).length,noIdentificados:partidas.filter(p=>!p.clasificado).length,pendientes:partidas.filter(p=>p.pendiente).length,enEspera:partidas.filter(p=>p.esperaMercadeo).length,documentosCatalogo:ds.length,automaticos:partidas.filter(p=>p.origen!=='Catálogo aprobado'&&p.clasificado&&!p.pendiente&&!p.esperaMercadeo).length,cruces:partidas.flatMap(p=>p.cruces)};
}
type Entrada=Parameters<typeof calcularAmortizacion>[0];
async function guardarProceso(q:Q,id:number,a:Acceso,entrada:Entrada,result:ReturnType<typeof calcularAmortizacion>){
  await q(`INSERT INTO amortizaciones_procesos(empresa_id,periodo,datos,actualizado_por,actualizado_en) VALUES($1,$2,$3::jsonb,$4,now())
    ON CONFLICT(empresa_id,periodo) DO UPDATE SET datos=EXCLUDED.datos,actualizado_por=EXCLUDED.actualizado_por,actualizado_en=now()`,[id,entrada.periodo,JSON.stringify({version:entrada.semanal?6000:5917,entrada,result}),a.email]);
}
// El auxiliar de cierre contiene movimientos reales por período, no solo el saldo final.
export function leerAuxiliarApertura(wb:ExcelJS.Workbook,per:string,empresa:string,propuestasRegistradas=false){
  const meta=wb.getWorksheet('_META'),part=wb.getWorksheet('_PARTIDAS'),hist=wb.getWorksheet('_HISTORIAL');
  if(!meta||!part||!hist)throw new Error('El auxiliar de apertura debe contener _META, _PARTIDAS y _HISTORIAL. Use el Excel histórico revisado o un período guardado.');
  const md=new Map(filas(meta).map(r=>[norm(r[0]),str(r[1])]));
  if(norm(md.get('FILIAL'))!==norm(empresa)||md.get('PERIODO')!==per)throw new Error('El auxiliar debe corresponder a '+empresa+' y al mes anterior '+per+'.');
  const docs=new Map(filas(part).slice(1).map(r=>[normalizarClave(r[0]),{fuente:str(r[2]),nit:nit(r[3]),ref:str(r[4]),contra:str(r[8])}]));
  const movs=new Map<string,Movimiento>();let propuestas=0;
  for(const r of filas(hist).slice(1)){
    const clave=normalizarClave(r[0]),d=docs.get(clave),p=str(r[2]),concepto=norm(r[3]),mon=norm(r[1]);
    if(!d||!periodoValido(p)||!['BS','USD'].includes(mon)||!['CARGO','ABONO','AMORT','PROPUESTO'].includes(concepto))throw new Error('Historial de apertura inválido: '+r.join(' / '));
    if(p>per)continue;
    if(concepto==='PROPUESTO'){propuestas++;if(!propuestasRegistradas)continue;}
    const cuenta=concepto==='AMORT'||concepto==='PROPUESTO'?d.contra:PREP;
    if(![PREP,AMORT].includes(cuenta))throw new Error('Contrapartida inválida en apertura: '+clave);
    const k=[clave,p,cuenta,concepto].join('|');
    const m=movs.get(k)||{fecha:p+'-01',periodo:p,cuenta,fuente:d.fuente,nit:d.nit,ref:d.ref,debBs:0,debUsd:0,creBs:0,creUsd:0};
    const col=(concepto==='CARGO'?'deb':'cre')+(mon==='BS'?'Bs':'Usd') as 'debBs'|'debUsd'|'creBs'|'creUsd';
    m[col]+=monto(r[4],clave);movs.set(k,m);
  }
  if(!movs.size)throw new Error('El auxiliar no contiene movimientos históricos.');
  return {movs:[...movs.values()],propuestas};
}
async function bloquearSemana(q:Q,id:number){await q('SELECT id FROM empresas WHERE id=$1 FOR UPDATE',[id]);}
async function registrosSemana(q:Q,id:number,per:string,desde:string,corte:string):Promise<RegistroAmort[]>{
  return (await q("SELECT id,datos FROM amortizaciones_envios WHERE empresa_id=$1 AND estado='CONFIRMADO' AND periodo<=$2 AND periodo>=$3 AND fecha<=$4::date ORDER BY id",[id,per,desde,corte])).flatMap(r=>(r.datos.registros||[]).map((h:RegistroAmort)=>{
    const completo=(r.datos.conciliacionesSfl||[]).find((x:ConciliacionSfl)=>x.completo);
    if(completo)return {...h,envioId:Number(r.id),conciliacionCompleta:completo};
    const enlace=(r.datos.conciliacionesSfl||[]).find((x:ConciliacionSfl)=>x.cuenta===h.cuenta&&x.periodo===h.periodo&&asientoCanonico(x.interno)===asientoCanonico(h.asiento));
    return {...h,envioId:Number(r.id),...(enlace?{asientoOriginal:h.asiento,asiento:enlace.sfl}:{})};
  }));
}
async function calcularGuardado(q:Q,id:number,entrada:Entrada,ds:Clasif[],m:Maestro){
  const manuales:ManualMercadeo[]=m.empresa==='FEBECA'?(await q('SELECT clave,bs,usd,cc,nota FROM amortizaciones_mercadeo WHERE empresa_id=$1 AND periodo=$2',[id,entrada.periodo])).map(x=>({...x,bs:Number(x.bs),usd:Number(x.usd)})):[];
  return calcularAmortizacion({...entrada,manuales,registros:entrada.semanal?await registrosSemana(q,id,entrada.periodo,entrada.desde,entrada.fecha):undefined},ds,m);
}
async function estadoEnvios(q:Q,id:number,per:string){
  return q(`SELECT e.id,e.periodo,e.fecha::text,e.asiento,e.semana,e.estado,e.creado_por,e.confirmado_por,e.confirmado_en,e.correo_id,c.enviado_en,c.error AS correo_error,e.datos->'totals' AS totals,e.datos->>'modo' AS modo,e.datos->'conciliacionesSfl' AS conciliaciones_sfl FROM amortizaciones_envios e LEFT JOIN correos_salida c ON c.id=e.correo_id WHERE e.empresa_id=$1 AND (e.periodo=$2 OR e.estado='GENERADO') ORDER BY e.id DESC`,[id,per]);
}
async function sinAbierto(q:Q,id:number){const [r]=await q("SELECT asiento FROM amortizaciones_envios WHERE empresa_id=$1 AND estado='GENERADO'",[id]);if(r)throw new Error('Confirme en SFL o anule el cargador pendiente '+r.asiento+' antes de calcular otro.');}
export async function procesarAmortizacion(q:Q,id:number,a:Acceso,input:any){
  exigir(a);const per=str(input.periodo);if(!periodoValido(per))throw new Error('Seleccione un período válido.');
  const date=str(input.fecha),asiento=str(input.asiento);if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!fecha(date)||fecha(date)!.toISOString().slice(0,10)!==date||date.slice(0,7)!==per)throw new Error('La fecha del asiento debe pertenecer al período.');
  const ds=await docs(q,id);if(!ds.length&&input.semanal!==true)throw new Error('Importe primero el catálogo revisado AMORTIZACION BS (V59.13).');
  const [y,m]=per.split('-').map(Number);const desde=(m<7?y-1:y)+'-07';
  await bloquearSemana(q,id);await sinAbierto(q,id);
  if(input.mayorDefinitivo===true&&input.semanal!==true)throw new Error('Utilice Amortización semanal para conciliar el mayor definitivo.');
  const wb=await libro(str(input.mayor));
  let entrada:Entrada;
  if(input.semanal===true){
    const [futuro]=await q("SELECT id FROM amortizaciones_envios WHERE empresa_id=$1 AND estado='CONFIRMADO' AND periodo>$2 LIMIT 1",[id,per]);if(futuro)throw new Error('Hay registros confirmados en períodos posteriores; no se puede cambiar el histórico.');
    const [masReciente]=await q("SELECT id FROM amortizaciones_envios WHERE empresa_id=$1 AND estado='CONFIRMADO' AND fecha>$2::date LIMIT 1",[id,date]);if(masReciente)throw new Error('La fecha es anterior a una amortización confirmada.');
    const semana=semanaAmortizacion(date),prev=addMonths(per,-1),actual=await proceso(q,id,per),anterior=await proceso(q,id,prev);
    if(input.alcanceMayor!==undefined&&!['ejercicio','mes'].includes(input.alcanceMayor))throw new Error('Seleccione el alcance del mayor.');
    // La apertura fiscal es cero en julio. El mayor completo sustituye cualquier
    // auxiliar anterior, pero NUNCA modifica/elimina los asientos confirmados.
    const mismoEjercicio=(p:any)=>p?.entrada?.desde===desde;
    const definitivo=input.mayorDefinitivo===true;
    if(definitivo){
      if(date!==new Date(Date.UTC(y,m,0)).toISOString().slice(0,10))throw new Error('Para el mayor definitivo, seleccione el último día del mes.');
      if(input.alcanceMayor!=='mes')throw new Error('El mayor definitivo debe corresponder solamente al mes seleccionado.');
      const [posterior]=await q('SELECT periodo FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo>$2 ORDER BY periodo DESC LIMIT 1',[id,per]);
      if(posterior)throw new Error('Existe un período posterior guardado. No se puede sustituir este mes.');
    }
    const baseGuardada=mismoEjercicio(actual)?actual:mismoEjercicio(anterior)?anterior:undefined;
    const cortes:Record<string,CorteMayor>={...baseGuardada?.entrada?.semanal?.mayoresDefinitivos};
    const alcance:'ejercicio'|'mes'=input.alcanceMayor||(per===desde||(!actual?.entrada?.semanal&&!mismoEjercicio(anterior)&&!input.auxiliar)?'ejercicio':'mes');
    let base:Movimiento[]=[],origen:string,verificado:boolean|undefined,baseMayorVerificada:boolean|undefined;
    const dosArchivos=!!str(input.mayorAmort);
    const inicioLectura=definitivo?desde:alcance==='ejercicio'?desde:per;
    let {movs,posteriores}=leerMayor(wb,per,inicioLectura,true,false,definitivo||dosArchivos);
    let duplicadas=0;
    if(dosArchivos){
      const otro=leerMayor(await libro(str(input.mayorAmort)),per,inicioLectura,true,false,true);
      const union=unirMayores(movs,otro.movs);movs=union.movs;duplicadas=union.duplicadas;posteriores+=otro.posteriores;
    }
    if(definitivo){
      if(posteriores||movs.some(v=>v.periodo!==per))throw new Error('Los mayores definitivos deben contener solamente movimientos del mes seleccionado.');
      if(![PREP,AMORT].every(c=>movs.some(v=>v.cuenta===c)))throw new Error('Para cerrar con el mayor definitivo, incluya movimientos de ambas cuentas (.1.006 y .2.006) en uno o dos archivos. Si alguna cuenta no tiene movimientos, mantenga la carga semanal normal.');
    }
    if(!definitivo&&cortes[per])throw new Error('Este mes tiene un mayor definitivo guardado. Para incorporar o sustituir líneas, importe nuevamente ambos mayores en modo definitivo.');

    if(alcance==='ejercicio'||per===desde){
      origen='Ejercicio '+desde+' a '+per+' · apertura cero en julio';
      // Si solo se carga PREP, conservar únicamente datos del mayor real
      // reconstruido previamente (jamás movimientos de un auxiliar de apertura).
      const incluyeAmort=movs.some(v=>v.cuenta===AMORT);
      const [previoMayor]=await q("SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo BETWEEN $2 AND $3 AND datos->'entrada'->'semanal'->>'baseMayorVerificada'='true' ORDER BY periodo DESC LIMIT 1",[id,desde,per]);
      if(!definitivo&&!incluyeAmort&&previoMayor){
        movs.push(...(previoMayor.datos.entrada.movs as Movimiento[]).filter(v=>v.cuenta===AMORT&&v.fecha<=date&&v.periodo>=desde));
      }
      // La presencia de movimientos AMORT en el archivo completo constituye
      // una fuente real; si se omite esa cuenta, la revisión es preliminar hasta
      // confirmar que todos los asientos externos están incluidos en la base.
      verificado=incluyeAmort||input.historialConfirmado===true;
      baseMayorVerificada=true;
    }else{
      if(actual?.entrada?.semanal&&mismoEjercicio(actual)){base=actual.entrada.movs.filter((v:Movimiento)=>v.periodo>=desde&&v.periodo<per);origen=actual.entrada.semanal.origen;verificado=actual.entrada.semanal.historialVerificado;baseMayorVerificada=actual.entrada.semanal.baseMayorVerificada;}
      else if(mismoEjercicio(anterior)&&anterior?.entrada?.movs&&(!input.auxiliar||anterior.entrada.semanal)){
        if(anterior.entrada.semanal&&(anterior.entrada.semanal.semana!==4||anterior.result.lineas.length))throw new Error('Complete y confirme el cierre del mes anterior o seleccione Ejercicio completo.');
        base=anterior.entrada.movs.filter((v:Movimiento)=>v.periodo>=desde&&v.periodo<per);origen='Historial interno '+prev;verificado=anterior.entrada.semanal?.historialVerificado;baseMayorVerificada=anterior.entrada.semanal?.baseMayorVerificada;
      }else{
        if(!input.auxiliar||input.aperturaConfirmada!==true)throw new Error('No existe base del mes anterior. Seleccione Ejercicio completo y cargue el mayor desde julio, sin auxiliar.');
        const [previo]=await q("SELECT id FROM amortizaciones_envios WHERE empresa_id=$1 AND estado='CONFIRMADO' AND periodo>=$3 AND periodo<$2 LIMIT 1",[id,per,desde]);if(previo)throw new Error('Hay asientos confirmados sin base anterior. Seleccione Ejercicio completo para reconstruir sin duplicarlos.');
        const empresa=(await maestros(q,id)).empresa;
        const apertura=leerAuxiliarApertura(await libro(str(input.auxiliar)),prev,empresa,input.propuestasRegistradas===true);
        base=apertura.movs.filter(v=>v.periodo>=desde);origen='Auxiliar '+prev+' · '+apertura.propuestas+' líneas propuestas '+(input.propuestasRegistradas===true?'confirmadas por usuario':'excluidas');
      }
      // En modo mensual el archivo debe preservar los movimientos ya cargados.
      if(!definitivo&&actual?.entrada?.semanal&&mismoEjercicio(actual)&&!movs.some(v=>v.cuenta===AMORT))movs.push(...actual.entrada.movs.filter((v:Movimiento)=>v.periodo===per&&v.cuenta===AMORT));
      if(!definitivo&&actual?.entrada?.semanal&&mismoEjercicio(actual)){
        const firma=(v:Movimiento)=>JSON.stringify([v.asiento,v.fecha,v.cuenta,v.fuente,v.nit,v.ref,v.debBs,v.creBs,v.debUsd,v.creUsd]);
        const cuentaMovs=new Map<string,number>();for(const v of movs){const k=firma(v);cuentaMovs.set(k,(cuentaMovs.get(k)||0)+1);}
        for(const v of actual.entrada.movs.filter((v:Movimiento)=>v.periodo===per)){const k=firma(v),n=cuentaMovs.get(k)||0;if(!n)throw new Error('Faltan movimientos de la última carga acumulada: '+v.asiento+' / '+v.fuente+'. Cargue el mayor completo acumulado del mes (no solo líneas adicionales). Si Softland cambió los importes, al cierre seleccione Mayor definitivo del mes. Si importó otra casa por error, use Corregir líneas importadas.');cuentaMovs.set(k,n-1);}
      }
      // Una carga mensual no puede certificar un histórico preliminar incompleto.
      // Para resolverlo, reconstruir el ejercicio o confirmarlo explícitamente.
      if(verificado===false&&input.historialConfirmado===true)verificado=true;
    }
    // No reconstruir un mes ya conciliado a partir de un mayor parcial.
    if(alcance==='ejercicio'&&!definitivo){
      for(const p of Object.keys(cortes)){
        if(faltanMayor(baseGuardada.entrada.movs.filter((v:Movimiento)=>v.periodo===p),movs).length||faltanMayor(movs.filter(v=>v.periodo===p),baseGuardada.entrada.movs.filter((v:Movimiento)=>v.periodo===p)).length)
          throw new Error('El ejercicio no coincide con el mayor definitivo de '+p+'. Use la carga mensual para preservar ese cierre.');
      }
    }
    if(definitivo){
      const prevMovs:Movimiento[]=mismoEjercicio(actual)?actual.entrada.movs.filter((v:Movimiento)=>v.periodo===per):[];
      const registros=await registrosSemana(q,id,per,desde,date);
      cortes[per]={fecha:date,envios:[...new Set(registros.filter(v=>v.periodo===per&&v.envioId).map(v=>v.envioId!))],filas:movs.length,duplicadas,nuevas:faltanMayor(movs,prevMovs).length,retiradas:faltanMayor(prevMovs,movs).length,cuentas:totalesMayorMes(movs)};
    }
    if(movs.some(v=>!v.asiento))throw new Error('Hay movimientos sin número de asiento en el mayor semanal.');
    if(movs.some(v=>v.fecha>date))throw new Error('El mayor contiene movimientos posteriores a la fecha del asiento semanal.');
    entrada={movs:[...base,...movs],periodo:per,desde,asiento,fecha:date,posteriores,semanal:{...(Object.keys(cortes).length?{mayoresDefinitivos:cortes}:{}),semana,origen,alcance:per===desde?'ejercicio':alcance,historialVerificado:verificado,baseMayorVerificada}};
  }else{
    const [h]=await q('SELECT id FROM amortizaciones_envios WHERE empresa_id=$1 LIMIT 1',[id]);if(h)throw new Error('Use el modo semanal, incluido el cierre al 100%, para conservar el historial.');
    const {movs,posteriores}=leerMayor(wb,per,desde);
    entrada={movs,periodo:per,desde,asiento,fecha:date,posteriores};
  }
  await asegurarCuentasFebeca(q,id);const result=await calcularGuardado(q,id,entrada,ds,await maestros(q,id));await guardarProceso(q,id,a,entrada,result);
  if(input.mayorDefinitivo===true)await bitacora(q,id,a.email,'MAYOR DEFINITIVO AMORTIZACION',JSON.stringify({periodo:per,...entrada.semanal?.mayoresDefinitivos?.[per],saldoBs:result.totals.saldoContableBs,saldoUsd:result.totals.saldoContableUsd}));
  return {...result,envios:await estadoEnvios(q,id,per)};
}
async function proceso(q:Q,id:number,per:string){const [r]=await q('SELECT datos FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo=$2',[id,per]);return r?.datos;}
// Corrección de una importación equivocada (no es reverso contable ni asiento SFL).
// Siempre opera sobre la base más reciente del ejercicio; no cambia el catálogo
// ni sobrescribe los cargadores confirmados. Identidad de fila: posición dentro
// de una instantánea exacta, sellada para evitar modificar otra carga concurrente.
async function datosCorreccionMayor(q:Q,id:number,a:Acceso,per:string){
  exigir(a);if(!periodoValido(per))throw new Error('Seleccione un período válido.');
  await bloquearSemana(q,id);await sinAbierto(q,id);
  const d=await proceso(q,id,per);
  if(d?.version!==6000||!d.entrada?.semanal||!Array.isArray(d.entrada.movs))throw new Error('Procese el mayor semanal antes de corregir una importación.');
  const entrada:Entrada=d.entrada;
  const [posterior]=await q('SELECT periodo FROM amortizaciones_procesos WHERE empresa_id=$1 AND periodo>$2 ORDER BY periodo DESC LIMIT 1',[id,per]);
  if(posterior)throw new Error('Abra el período más reciente guardado ('+posterior.periodo+') para corregir las líneas de su base acumulada.');
  const [futuro]=await q("SELECT id FROM amortizaciones_envios WHERE empresa_id=$1 AND estado='CONFIRMADO' AND fecha>$2::date LIMIT 1",[id,entrada.fecha]);
  if(futuro)throw new Error('Hay amortizaciones confirmadas posteriores al corte; no puede cambiar esta base.');
  const ds=await docs(q,id),m=await maestros(q,id),registros=await registrosSemana(q,id,per,entrada.desde,entrada.fecha);
  const clavesConfirmadas=new Set(registros.map(v=>v.clave.replace(/\|CTA:[^|]+$/,'')));
  const asientosConfirmados=new Set(registros.map(v=>v.periodo+'|'+asientoCanonico(v.asiento)));
  const protegidos=new Set<Movimiento>();
  // Protege también los cargos/documentos asociados a un asiento confirmado,
  // aunque la línea original provenga de otro asiento o haya sido cruzada.
  for(const g of gruposCalculo(entrada.movs,ds,m,registros)){
    if(clavesConfirmadas.has(g.clave.replace(/\|CTA:[^|]+$/,''))||g.cruces.some(c=>clavesConfirmadas.has(c.desde.replace(/\|CTA:[^|]+$/,''))||clavesConfirmadas.has(c.hacia.replace(/\|CTA:[^|]+$/,''))))for(const v of g.movs)protegidos.add(v);
  }
  const bloqueos=entrada.movs.map(v=>entrada.semanal?.mayoresDefinitivos?.[v.periodo]?'Mayor definitivo: actualice ambos reportes de Softland.':!v.asiento?'Movimiento agregado de auxiliar: corrija su archivo de apertura.':protegidos.has(v)||asientosConfirmados.has(v.periodo+'|'+asientoCanonico(v.asiento))?'Documento o asiento asociado a amortización confirmada.':'');
  const huella=createHash('sha256').update(JSON.stringify([id,per,entrada.fecha,entrada.asiento,entrada.movs,registros,bloqueos])).digest('hex');
  const calculado=await calcularGuardado(q,id,entrada,ds,m);
  if(calculado.cuadre.diferenciaBs||calculado.cuadre.diferenciaUsd)throw new Error('La base ya presenta diferencias de cuadre: revise el mayor antes de corregir líneas.');
  return {entrada,ds,m,huella,bloqueos,calculado};
}
// Solo se corrigen importes de movimientos del mes abierto, manteniendo el
// lado original del mayor. No se editan datos de identificación ni meses cerrados.
function ladoEdicionMayor(v:Movimiento,per:string):'deb'|'cre'|null{
  if(v.periodo!==per||![PREP,AMORT].includes(v.cuenta)||[v.debBs,v.debUsd,v.creBs,v.creUsd].some(n=>!Number.isFinite(n)||n<0))return null;
  const d=!!(v.debBs||v.debUsd),c=!!(v.creBs||v.creUsd);
  return d===c?null:d?'deb':'cre';
}
function importeEdicionMayor(v:unknown,anterior:number){
  const t=str(v);
  if(!t||!/^\d+(?:\.\d+)?$/.test(t)||!Number.isFinite(Number(t)))throw new Error('Indique el importe de ambas monedas, positivo o cero.');
  const n=Number(t);
  if(n===anterior)return anterior; // conserva precisión original si no cambió
  if(!/^\d+(?:\.\d{1,4})?$/.test(t)||!Number.isSafeInteger(Math.round(n*10000)))throw new Error('El nuevo importe admite hasta cuatro decimales, sin separadores de miles.');
  return n;
}
export async function leerCorreccionMayorAmortizacion(q:Q,id:number,a:Acceso,per:string){
  const x=await datosCorreccionMayor(q,id,a,per);
  return {huella:x.huella,periodo:per,desde:x.entrada.desde,fecha:x.entrada.fecha,cuentas:x.calculado.cuadre.cuentas.map(c=>({cuenta:c.cuenta,bs:c.contableBs,usd:c.contableUsd})),movimientos:x.entrada.movs.map((v,i)=>({...v,i,bloqueo:x.bloqueos[i],ladoEdicion:x.bloqueos[i]?null:ladoEdicionMayor(v,per)}))};
}
export async function corregirMayorAmortizacion(q:Q,id:number,a:Acceso,per:string,f:any){
  exigir(a);
  const editar=f?.edicion!==undefined;
  if(f?.confirmar!==true)throw new Error(editar?'Confirme que el nuevo importe corresponde al diario corregido en Softland.':'Confirme que las líneas fueron importadas por error y no pertenecen al mayor de esta casa.');
  const motivo=editar?'Actualización del importe según el diario corregido en Softland':str(f.motivo);
  if(!editar&&(motivo.length<8||motivo.length>500))throw new Error('Indique el motivo de la corrección (entre 8 y 500 caracteres).');
  if(editar){
    if(!f.edicion||f.indices!==undefined||!Number.isSafeInteger(f.edicion.i)||f.edicion.i<0)throw new Error('Seleccione una sola línea para editar el importe.');
  }else if(!Array.isArray(f.indices)||!f.indices.length||f.indices.length>50||!f.indices.every((i:unknown)=>typeof i==='number'&&Number.isSafeInteger(i)&&i>=0)||new Set(f.indices).size!==f.indices.length)throw new Error('Seleccione entre 1 y 50 líneas distintas.');
  const x=await datosCorreccionMayor(q,id,a,per);
  if(f.huella!==x.huella)throw new Error('La base cambió desde que abrió la revisión. Cierre y vuelva a consultar las líneas.');
  const indices=new Set<number>(editar?[f.edicion.i]:f.indices);
  for(const i of indices){if(i>=x.entrada.movs.length)throw new Error('Línea no encontrada en la base.');if(x.bloqueos[i])throw new Error(x.bloqueos[i]);}
  const anteriores=x.entrada.movs.filter((_,i)=>indices.has(i));
  let nuevaLinea:Movimiento|undefined;
  if(editar){
    const v=anteriores[0],lado=ladoEdicionMayor(v,per);
    if(!lado)throw new Error('Solo se pueden editar importes de líneas de un solo lado (débito o crédito) del período en revisión.');
    const bs=importeEdicionMayor(f.edicion.bs,v[lado+'Bs' as 'debBs'|'creBs']),usd=importeEdicionMayor(f.edicion.usd,v[lado+'Usd' as 'debUsd'|'creUsd']);
    if(!bs&&!usd)throw new Error('Una línea no puede quedar en cero en ambas monedas. Si corresponde excluirla, use la opción existente.');
    if(bs===v[lado+'Bs' as 'debBs'|'creBs']&&usd===v[lado+'Usd' as 'debUsd'|'creUsd'])throw new Error('El importe no cambió.');
    nuevaLinea={...v,...(lado==='deb'?{debBs:bs,debUsd:usd}:{creBs:bs,creUsd:usd})};
  }
  const excluidas=editar?[]:anteriores;
  const entrada:Entrada={...x.entrada,movs:editar?x.entrada.movs.map((v,i)=>indices.has(i)?nuevaLinea!:v):x.entrada.movs.filter((_,i)=>!indices.has(i))};
  const result=await calcularGuardado(q,id,entrada,x.ds,x.m);
  // Validación independiente por cuenta y moneda; conserva los créditos
  // confirmados y verifica el efecto exacto del reemplazo (o exclusión).
  for(const anterior of x.calculado.cuadre.cuentas){
    const nueva=result.cuadre.cuentas.find(c=>c.cuenta===anterior.cuenta)!;
    const neto=(ms:Movimiento[],mon:'Bs'|'Usd')=>ms.filter(v=>v.cuenta===anterior.cuenta).reduce((n,v)=>n+v['deb'+mon as 'debBs'|'debUsd']-v['cre'+mon as 'creBs'|'creUsd'],0);
    const delta=(mon:'Bs'|'Usd')=>neto(nuevaLinea?[nuevaLinea]:[],mon)-neto(anteriores,mon);
    if(Math.abs(red(anterior.contableBs+delta('Bs'))-red(nueva.contableBs))>.011||Math.abs(red(anterior.contableUsd+delta('Usd'))-red(nueva.contableUsd))>.011||Math.abs(anterior.confirmadosBs-nueva.confirmadosBs)>.000001||Math.abs(anterior.confirmadosUsd-nueva.confirmadosUsd)>.000001)
      throw new Error('La corrección alteraría el histórico confirmado o el saldo de '+anterior.cuenta+'. Revise las líneas seleccionadas.');
  }
  if(result.cuadre.diferenciaBs||result.cuadre.diferenciaUsd)throw new Error('La corrección no cuadra en ambas monedas. No se guardaron cambios.');
  await guardarProceso(q,id,a,entrada,result);
  if(nuevaLinea){const v=anteriores[0];await bitacora(q,id,a.email,'EDICION MONTO MAYOR AMORTIZACION',JSON.stringify({periodo:per,motivo,fecha:v.fecha,asiento:v.asiento,cuenta:v.cuenta,fuente:v.fuente,nit:v.nit,referencia:v.ref,antes:{debBs:v.debBs,creBs:v.creBs,debUsd:v.debUsd,creUsd:v.creUsd},despues:{debBs:nuevaLinea.debBs,creBs:nuevaLinea.creBs,debUsd:nuevaLinea.debUsd,creUsd:nuevaLinea.creUsd}}));}
  for(const v of excluidas)await bitacora(q,id,a.email,'CORRECCION MAYOR AMORTIZACION',JSON.stringify({periodo:per,motivo,fecha:v.fecha,asiento:v.asiento,cuenta:v.cuenta,fuente:v.fuente,nit:v.nit,referencia:v.ref,debBs:v.debBs,creBs:v.creBs,debUsd:v.debUsd,creUsd:v.creUsd}));
  return {...result,envios:await estadoEnvios(q,id,per),correccion:{excluidas:excluidas.length,editadas:editar?1:0,antes:{bs:x.calculado.totals.saldoContableBs,usd:x.calculado.totals.saldoContableUsd},despues:{bs:result.totals.saldoContableBs,usd:result.totals.saldoContableUsd}}};
}
// Cambiar el encabezado no requiere importar de nuevo. Conserva exactamente la
// base corregida, los catálogos y las autorizaciones del período guardado.
async function prepararEntradaGuardada(q:Q,id:number,per:string,d:any,f:any):Promise<Entrada>{
  if(!periodoValido(per)||d?.version!==6000||!d.entrada?.semanal||!Array.isArray(d.entrada.movs))throw new Error('Cargue el mayor semanal por primera vez para este período.');
  const anterior:Entrada=d.entrada,fechaNueva=str(f?.fecha),asiento=str(f?.asiento).toUpperCase();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(fechaNueva)||fechaNueva.slice(0,7)!==per)throw new Error('La fecha del asiento debe pertenecer al período.');
  const semana=semanaAmortizacion(fechaNueva);
  if(anterior.semanal?.mayoresDefinitivos?.[per]&&fechaNueva<anterior.semanal.mayoresDefinitivos[per].fecha)throw new Error('El corte no puede ser anterior al mayor definitivo guardado.');
  if(asiento&&!/^CG[0-9]+$/.test(asiento))throw new Error('Indique un número de asiento CG válido.');
  if(anterior.movs.some(v=>v.fecha>fechaNueva))throw new Error('El mayor guardado contiene movimientos posteriores a la fecha elegida. Seleccione un corte compatible.');
  const [posterior]=await q("SELECT id FROM amortizaciones_envios WHERE empresa_id=$1 AND estado='CONFIRMADO' AND fecha>$2::date LIMIT 1",[id,fechaNueva]);
  if(posterior)throw new Error('La fecha es anterior a una amortización confirmada.');
  return {...anterior,fecha:fechaNueva,asiento,semanal:{...anterior.semanal!,semana,historialVerificado:f?.historialConfirmado===true?true:anterior.semanal!.historialVerificado}};
}
export async function recalcularAmortizacion(q:Q,id:number,a:Acceso,per:string,f?:any){
  exigir(a);await bloquearSemana(q,id);const d=await proceso(q,id,per);if(![5912,5913,5914,5915,5916,5917,6000].includes(d?.version))throw new Error('Procese primero el mayor con esta versión.');
  if(f!==undefined)await sinAbierto(q,id);
  const entrada=f===undefined?d.entrada:await prepararEntradaGuardada(q,id,per,d,f);
  await asegurarCuentasFebeca(q,id);
  const result=await calcularGuardado(q,id,entrada,await docs(q,id),await maestros(q,id));
  await guardarProceso(q,id,a,entrada,result);return {...result,envios:await estadoEnvios(q,id,per)};
}
// Guarda solo la correspondencia y su evidencia; no altera importes, estados,
 // archivos SFL ni movimientos históricos. Una vista previa obsoleta se rechaza.
export async function confirmarConciliacionSfl(q:Q,id:number,a:Acceso,per:string,f:any){
  exigir(a);await bloquearSemana(q,id);await sinAbierto(q,id);
  if(f?.confirmar!==true)throw new Error('Confirme que ambos números corresponden al mismo asiento de Softland.');
  const d=await proceso(q,id,per);
  if(d?.version!==6000||!d.entrada?.semanal)throw new Error('Procese el mayor semanal antes de conciliar.');
  const [posterior]=await q("SELECT id FROM amortizaciones_envios WHERE empresa_id=$1 AND estado='CONFIRMADO' AND fecha>$2::date LIMIT 1",[id,d.entrada.fecha]);if(posterior)throw new Error('Existen confirmaciones posteriores; abra el período más reciente para conciliar.');
  const ds=await docs(q,id),m=await maestros(q,id),r=await calcularGuardado(q,id,d.entrada,ds,m);
  const c=r.conciliaciones.find(x=>x.huella===str(f.huella));
  if(!c||r.cuadre.diferenciaBs||r.cuadre.diferenciaUsd)throw new Error('La coincidencia cambió o no es inequívoca; recalcule y revise el mayor.');
  const [e]=await q("SELECT datos FROM amortizaciones_envios WHERE empresa_id=$1 AND id=$2 AND estado='CONFIRMADO'",[id,c.envioId]);
  if(!e)throw new Error('No existe la confirmación interna.');
  const anteriores=e.datos.conciliacionesSfl||[];
  if(anteriores.some((x:ConciliacionSfl)=>x.completo||x.cuenta===c.cuenta||c.completo))throw new Error('Esta cuenta ya está conciliada.');
  const evidencia={...c,usuario:a.email,confirmadoEn:new Date().toISOString()};
  await q('UPDATE amortizaciones_envios SET datos=$3::jsonb WHERE empresa_id=$1 AND id=$2',[id,c.envioId,JSON.stringify({...e.datos,conciliacionesSfl:[...anteriores,evidencia]})]);
  await bitacora(q,id,a.email,'CONCILIACION ASIENTO AMORTIZACION',JSON.stringify(evidencia));
  const result=await calcularGuardado(q,id,d.entrada,ds,m);
  await guardarProceso(q,id,a,d.entrada,result);
  return {...result,envios:await estadoEnvios(q,id,per)};
}
export async function leerProcesoAmortizacion(q:Q,id:number,a:Acceso,per:string){exigir(a);const d=await proceso(q,id,per);return [5917,6000].includes(d?.version)?{...d.result,envios:await estadoEnvios(q,id,per)}:null;}
export async function guardarClasificacionAmortizacion(q:Q,id:number,a:Acceso,per:string,filas:any[]){
  exigir(a);await bloquearSemana(q,id);await sinAbierto(q,id);const d=await proceso(q,id,per);if(![5917,6000].includes(d?.version))throw new Error('Procese el mayor nuevamente con esta versión.');
  if(d.result.reglaInicioVersion!==6003||d.result.versionTraspasos!==613)throw new Error('Recalcule el período antes de editar la clasificación con las reglas vigentes.');
  if(filas?.some?.(f=>f.cuentaNoDeducible===PASAJE_ND))await asegurarCuentasFebeca(q,id);
  const m=await maestros(q,id), ds=await docs(q,id), prev=new Map<string,Clasif>(ds.map(x=>[x.clave,x])), actuales=new Map<string,Partida>(d.result.partidas.map((p:Partida)=>[p.clave,p]));
  if(!Array.isArray(filas)||!filas.length)throw new Error('Seleccione una clasificación para guardar.');
  const cambios:Clasif[]=[], vistos=new Set<string>();
  for(const f of filas){const clave=str(f?.clave);if(vistos.has(clave))throw new Error(clave+': documento duplicado en la selección.');vistos.add(clave);const p=actuales.get(clave);if(!p)throw new Error(clave+': Documento ajeno a este período.');
    try{
    if(p.ajusteResidual)throw new Error('Ajuste residual: utilice la autorización individual de saldo Bs. o USD.');
    if(p.traspaso?.estado==='PENDIENTE'||p.traspaso?.estado==='CERRADO')throw new Error('Traspaso: revise el mayor y recalcule; no se resuelve cambiando una cuenta de gasto.');
    const firma=firmaCargo(p.cruces||[]);if(firma&&!p.cruces.some(c=>c.regla.includes(AUT_ICT))&&prev.get(p.clave)?.origenGuardado!==firma&&f.confirmarCruce!==true)throw new Error('Confirme expresamente los cargos vinculados antes de guardar.');
    if(m.empresa==='FEBECA'&&(p.manualMercadeo||p.esperaMercadeo||prev.get(p.clave)?.origenGuardado===AUT_MERCADEO))throw new Error('Mercadeo: utilice Monto manual, no un plazo fijo.');
    const c:Clasif={origenGuardado:p.cruces.some(c=>c.regla.includes(AUT_ICT))?'REVISION CONTABILIDAD':firma||'REVISION CONTABILIDAD',clave:p.clave,nit:p.nit,proveedor:m.terceros.get(p.nit)||p.proveedor,referencia:p.referencia,tipo:norm(f.tipo),cuenta:str(f.cuenta),cc:str(f.cc),contrapartida:str(f.contrapartida),inicio:str(f.inicio),meses:Number(f.meses)};
    const previaNoDeducible=prev.get(p.clave)?.cuentaNoDeducible||'';
    const noDeducible=f.cuentaNoDeducible===undefined?previaNoDeducible:str(f.cuentaNoDeducible);
    if(noDeducible)c.cuentaNoDeducible=noDeducible;
    if(noDeducible){
      if(!['FEBECA','BEVAL','SILLACA','PRISMA'].includes(m.empresa))throw new Error('Reparto fiscal 50/50 disponible solo para casas venezolanas');
      if(m.empresa==='FEBECA'&&(c.cuenta!==PASAJE_DED||noDeducible!==PASAJE_ND))throw new Error('FEBECA: seleccione las dos cuentas de pasajes al exterior aprobadas');
      if(!m.cuentas.has(noDeducible))throw new Error('Cuenta no deducible no registrada en el plan');
    }
    if((noDeducible!==previaNoDeducible||(previaNoDeducible&&c.cuenta!==prev.get(p.clave)?.cuenta))&&[p.amortizadoBs,p.amortizadoUsd,p.ajustesBs,p.ajustesUsd].some(x=>Math.abs(x)>0.01))throw new Error('Hay créditos o amortizaciones históricos. Revise su distribución contable antes de cambiar el reparto fiscal.');
    const regla=reglaNomina(p.nit,p.referencia);
    if(regla&&(c.cuenta!==regla.cuenta||c.tipo!==regla.tipo||c.contrapartida!==PREP||c.meses!==1))throw new Error('Respete la clasificación de nómina y comisión según la referencia original.');
    if(p.revisionInicio&&c.tipo==='GASTO'&&c.contrapartida===AMORT){
      if(f.confirmarPlazo!==true)throw new Error('Confirme expresamente el inicio y los meses de amortización.');
      if(!p.mesOrigen||c.inicio<=p.mesOrigen)throw new Error('El inicio de amortización debe ser posterior al mes del cargo original '+p.mesOrigen+'.');
    }
    // Evitar introducir un inicio anticipado al editar también otras partidas.
    if(c.tipo==='GASTO'&&c.contrapartida===AMORT&&p.mesOrigen&&c.inicio<=p.mesOrigen&&c.inicio!==p.inicio)throw new Error('El inicio debe ser posterior al mes del cargo original.');
    const errors=validar(c);if(!m.cuentas.has(c.cuenta)||!m.cuentas.has(c.contrapartida))errors.push('Cuenta no registrada');if(!SIN.has(c.tipo)&&!reparto(c.cc,m))errors.push(explicarCentro(c.cc,m));
    if(m.empresa!=='FEBECA'&&c.tipo==='GASTO'&&c.cc===NEUTRO)errors.push('Seleccione centro o distribución de gasto no neutra');
    if(m.empresa==='FEBECA'&&c.cuenta===COMBUSTIBLE&&reparto(c.cc,m)?.some(d=>d.cc===NEUTRO))errors.push('Indique un centro o distribución no neutra autorizada');
    if(p.cruces.some(c=>c.regla.includes(AUT_ICT))&&c.tipo!=='ACTIVO FIJO')errors.push('Los dos cargos I.C.T. fueron confirmados como activo fijo');
    if(errors.length)throw new Error(errors.join('; '));cambios.push(c);prev.set(c.clave,c);
    }catch(e){throw new Error(clave+': '+(e instanceof Error?e.message:String(e)));}
  }
  const porOrigen=new Map<string,Clasif[]>();
  for(const c of cambios){const origen=c.origenGuardado!;const lote=porOrigen.get(origen)||[];lote.push(c);porOrigen.set(origen,lote);}
  for(const [origen,lote] of porOrigen)await guardarDocs(q,id,a,lote,origen);
  const fiscales=cambios.filter(c=>c.cuentaNoDeducible);
  if(fiscales.length)await bitacora(q,id,a.email,'REPARTO FISCAL AMORTIZACION',per+' · '+fiscales.map(c=>c.clave+' · '+c.cuenta+' 50% / '+c.cuentaNoDeducible+' 50%').join('; '));
  const result=await calcularGuardado(q,id,d.entrada,[...prev.values()],m);await guardarProceso(q,id,a,d.entrada,result);return {...result,envios:await estadoEnvios(q,id,per)};
}
// Monto ACUMULADO del mes, no una nueva cuota. Las confirmaciones no se editan.
export async function guardarMercadeoManual(q:Q,id:number,a:Acceso,per:string,f:any){
  exigir(a);await bloquearSemana(q,id);await sinAbierto(q,id);
  const d=await proceso(q,id,per),m=await maestros(q,id);
  if(m.empresa!=='FEBECA'||!d?.entrada?.semanal)throw new Error('Prepare el período semanal de FEBECA.');
  const [post]=await q("SELECT id FROM amortizaciones_envios WHERE empresa_id=$1 AND estado='CONFIRMADO' AND fecha>$2::date LIMIT 1",[id,d.entrada.fecha]);if(post)throw new Error('Existen asientos confirmados posteriores al corte.');
  const ds=await docs(q,id),r=await calcularGuardado(q,id,d.entrada,ds,m),p=r.partidas.find(x=>x.clave===str(f.clave)&&x.manualMercadeo);
  if(!p)throw new Error('Partida de Mercadeo no encontrada.');
  if(p.traspaso&&p.traspaso.estado!=='INTERNO')throw new Error('Revise el traspaso antes de autorizar Mercadeo.');
  const importe=(v:unknown)=>{if(v===null||v===undefined||str(v)===''||!/^\d+(?:\.\d{1,2})?$/.test(str(v))||!Number.isSafeInteger(Math.round(Number(v)*100)))throw new Error('Indique ambos montos positivos o cero, con hasta dos decimales.');return Number(v);};
  const bs=importe(f.bs),usd=importe(f.usd),cc=resolverCentro(centro(f.cc),m).codigo,nota=str(f.nota);
  if(p.amortizadoMesBs<-.01||p.amortizadoMesUsd<-.01)throw new Error('Hay un reverso neto de Mercadeo en el mes: revise el histórico.');
  if(bs<Math.max(0,p.amortizadoMesBs)||usd<Math.max(0,p.amortizadoMesUsd))throw new Error('El monto acumulado no puede ser menor a lo ya contabilizado.');
  const maxBs=red(p.amortizadoMesBs+p.saldoContableBs),maxUsd=red(p.amortizadoMesUsd+p.saldoContableUsd);
  if(bs>maxBs||usd>maxUsd)throw new Error('El monto autorizado supera el saldo disponible del documento.');
  const diferencia=bs>p.amortizadoMesBs||usd>p.amortizadoMesUsd;
  const dist=reparto(cc,m);
  if(diferencia&&(!dist||dist.some(x=>x.cc===NEUTRO)))throw new Error('Seleccione un centro o perfil válido y no neutro.');
  if(diferencia&&!nota)throw new Error('Indique el soporte de Mercadeo o las unidades vendidas.');
  if(nota.length>2000)throw new Error('La observación admite hasta 2000 caracteres.');
  await q('INSERT INTO amortizaciones_mercadeo(empresa_id,periodo,clave,bs,usd,cc,nota,actualizado_por) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(empresa_id,periodo,clave) DO UPDATE SET bs=EXCLUDED.bs,usd=EXCLUDED.usd,cc=EXCLUDED.cc,nota=EXCLUDED.nota,actualizado_por=EXCLUDED.actualizado_por,actualizado_en=now()',[id,per,p.clave,bs,usd,cc,nota,a.email]);
  await bitacora(q,id,a.email,'MONTO MANUAL MERCADEO',per+' · '+p.clave+' · Bs. '+bs+' / USD '+usd+' · '+cc+' · '+nota);
  const result=await calcularGuardado(q,id,d.entrada,ds,m);await guardarProceso(q,id,a,d.entrada,result);return {...result,envios:await estadoEnvios(q,id,per)};
}
// Autorización por documento y corte; no se altera el plazo ni la regla.
export async function guardarAjusteResidualBs(q:Q,id:number,a:Acceso,per:string,f:any){
  exigir(a);await bloquearSemana(q,id);await sinAbierto(q,id);
  const d=await proceso(q,id,per);
  if(!d?.entrada?.semanal||d.result.versionResidualBs!==6139)throw new Error('Recalcule el período semanal antes de autorizar un ajuste.');
  const [post]=await q("SELECT id FROM amortizaciones_envios WHERE empresa_id=$1 AND estado='CONFIRMADO' AND fecha>$2::date LIMIT 1",[id,d.entrada.fecha]);
  if(post)throw new Error('Existen asientos confirmados posteriores al corte.');
  const ds=await docs(q,id),m=await maestros(q,id),r=await calcularGuardado(q,id,d.entrada,ds,m);
  const p=r.partidas.find(x=>x.clave===str(f?.clave)),aj=p?.ajusteResidual;
  if(!p||!aj||aj.huella!==str(f?.huella))throw new Error('El saldo o la clasificación cambió. Recalcule y revise el ajuste.');
  if(aj.moneda==='USD'&&d.result.versionResidualUsd!==61313)throw new Error('Recalcule antes de autorizar el ajuste en USD.');
  if(aj.bloqueo)throw new Error(aj.bloqueo);
  if(r.cuadre.diferenciaBs||r.cuadre.diferenciaUsd)throw new Error('El saldo no coincide con la base contable.');
  const entrada:Entrada={...d.entrada,residuales:(d.entrada.residuales||[]).filter((x:AutorizacionResidual)=>x.clave!==p.clave)};
  const retirar=f?.retirar===true;
  if(!retirar){
    const nota=str(f?.nota);
    if(f?.confirmar!==true||!nota||nota.length>1000)throw new Error('Confirme el ajuste e indique un soporte u observación (hasta 1000 caracteres).');
    if(!aj.cuentaEnPlan){
      if(f?.confirmarPlan!==true)throw new Error('Confirme que la cuenta '+aj.cuenta+' existe en SFL para incorporarla al plan local.');
      await q('INSERT INTO plan_cuentas(empresa_id,cuenta,descripcion) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,aj.cuenta,aj.moneda==='USD'?'Diferencia en cambio':'Ajustes residuales de amortización (Bs.)']);
      m.cuentas.set(aj.cuenta,aj.moneda==='USD'?'Diferencia en cambio':'Ajustes residuales de amortización (Bs.)');
    }
    entrada.residuales!.push({clave:p.clave,huella:aj.huella,nota,usuario:a.email,fecha:new Date().toISOString()});
  }
  const result=await calcularGuardado(q,id,entrada,ds,m);
  if(!retirar&&!result.partidas.find(x=>x.clave===p.clave)?.ajusteResidual?.autorizado)throw new Error('No se pudo aplicar la autorización; revise el saldo.');
  await bitacora(q,id,a.email,(retirar?'RETIRAR':'AUTORIZAR')+' AJUSTE RESIDUAL '+(aj.moneda||'BS'),per+' · '+p.clave+' · '+(aj.moneda||'Bs.')+' '+(aj.saldo??aj.monto)+' · '+aj.cuenta+' · '+aj.cc+(retirar?'':' · '+str(f?.nota)));
  await guardarProceso(q,id,a,entrada,result);return {...result,envios:await estadoEnvios(q,id,per)};
}
export async function leerHistorialAmortizacion(q:Q,id:number,a:Acceso){exigir(a);return q('SELECT periodo,actualizado_por,actualizado_en,datos->>\'version\' AS version FROM amortizaciones_procesos WHERE empresa_id=$1 ORDER BY periodo DESC',[id]);}
// Avisos informativos: no modifican la propuesta ni las condiciones de emisión.
export function gastoSinCuotaConSaldo(p:Partida,periodo:string){
  if(!p.clasificado||p.tipo!=='GASTO'||!periodoValido(p.inicio)||p.inicio>periodo||
    p.manualMercadeo||p.esperaMercadeo||p.ajusteResidual||p.propuestoBs||p.propuestoUsd||
    p.traspaso?.estado==='CERRADO')return false;
  const saldoBs=red(p.saldoContableBs),saldoUsd=red(p.saldoContableUsd);
  if(saldoBs<=.01&&saldoUsd<=.01)return false;
  return p.estado==='SIN CUOTA'||(p.pendiente&&(
    saldoBs>.01&&red(p.amortizadoBs)<=.01||saldoUsd>.01&&red(p.amortizadoUsd)<=.01));

}
const motivoSinCuota='ALERTA CRÍTICA: gasto clasificado con inicio alcanzado y saldo positivo sin cuota calculada. Revisar la base amortizable, traspasos e historial antes de dar el cierre por terminado. El saldo no es el importe de una cuota.';
function fechaAuxiliar(valor?:string,mes?:string){
  const v=valor||mes||'';return /^\d{4}-\d{2}$/.test(v)?v+' (solo mes)':v||'Sin fecha disponible';
}
// V61.3.20: presentación operativa del auxiliar; el resultado contable no cambia.
// Las hojas de respaldo conservan los valores y el esquema importable.
function crearVistasAuxiliar(wb:ExcelJS.Workbook,r:ReturnType<typeof calcularAmortizacion>,empresa:string){
  const accent=({'FEBECA':'FF009EE3','COFERSA':'FF009EE3','SILLACA':'FFE5007D','BEVAL':'FFCCDB2A','MUNDIAL DE PARTES':'FFCCDB2A','PRISMA':'FFC6C6C6'} as Record<string,string>)[empresa]||'FF344854';
  const onAccent=['BEVAL','MUNDIAL DE PARTES','PRISMA'].includes(empresa)?'FF000000':'FFFFFFFF';
  const dark='FF233A49', pale='FFEAF5FA', line='FFD9E2E7', gray='FFF5F7F8', ink='FF172B36';
  const redBg='FFFDE8E7',redInk='FF9B201B', amber='FFFFEBCB',amberInk='FF805000',green='FFE4F5E9';
  const money='#,##0.00;[Red](#,##0.00);0.00';
  const fill=(argb:string):ExcelJS.Fill=>({type:'pattern',pattern:'solid',fgColor:{argb}});
  const borders:Partial<ExcelJS.Borders>={top:{style:'thin',color:{argb:line}},left:{style:'thin',color:{argb:line}},bottom:{style:'thin',color:{argb:line}},right:{style:'thin',color:{argb:line}}};
  const paint=(c:ExcelJS.Cell,bg:string,fg=ink,bold=true)=>{c.fill=fill(bg);c.font={name:'Calibri',size:11,bold,color:{argb:fg}};};
  const header=(row:ExcelJS.Row)=>{row.height=35;row.eachCell({includeEmpty:true},c=>{paint(c,dark,'FFFFFFFF');c.alignment={vertical:'middle',wrapText:true};c.border=borders;});};
  const body=(row:ExcelJS.Row,alt=false)=>{row.eachCell({includeEmpty:true},c=>{paint(c,alt?gray:'FFFFFFFF',ink,false);c.alignment={vertical:'middle',wrapText:typeof c.value==='string'};c.border=borders;});};
  const widths=(sh:ExcelJS.Worksheet,w:number[])=>{w.forEach((v,i)=>sh.getColumn(i+1).width=v);sh.properties.defaultRowHeight=21;sh.properties.tabColor={argb:accent};};
  const banner=(sh:ExcelJS.Worksheet,n:number,title:string,sub:string)=>{
    sh.mergeCells(1,1,1,n);const a=sh.getCell('A1');a.value=title;a.font={name:'Calibri',size:17,bold:true,color:{argb:onAccent}};a.fill=fill(accent);a.alignment={vertical:'middle',indent:1};sh.getRow(1).height=34;
    sh.mergeCells(2,1,2,n);const b=sh.getCell('A2');b.value=sub;b.font={name:'Calibri',size:11,color:{argb:dark}};b.alignment={vertical:'middle',wrapText:true,indent:1};b.fill=fill(pale);sh.getRow(2).height=30;
  };
  const detailView=(sh:ExcelJS.Worksheet,n:number,y:number,last=sh.rowCount)=>{sh.autoFilter={from:{row:y,column:1},to:{row:Math.max(y,last),column:n}};sh.views=[{state:'frozen',xSplit:2,ySplit:y,showGridLines:false,zoomScale:85}];};
  const ocultarColumnas=(sh:ExcelJS.Worksheet,grupos:number[][])=>{for(const g of grupos)for(const i of g)sh.getColumn(i).hidden=true;};
  const corte=empresa+'  |  '+r.periodo+'  |  Corte: '+r.fecha+(r.semanal?'  |  S'+r.semanal.semana+' · '+r.semanal.semana*25+'% acumulado de gastos':'  |  Cierre mensual');
  const propuestas=r.partidas.filter(p=>p.propuestoBs||p.propuestoUsd);
  const cuotas=propuestas.filter(p=>!p.ajusteResidual);
  const ajustes=propuestas.filter(p=>p.ajusteResidual);
  const sum=(partidas:Partida[],mon:'Bs'|'Usd')=>red(partidas.reduce((s,p)=>s+p['propuesto'+mon as 'propuestoBs'|'propuestoUsd'],0));
  const tieneCuadre=!(r.cuadre.diferenciaBs||r.cuadre.diferenciaUsd);
  const confirmaciones=r.confirmacionesNoVisibles||[];
  const porConciliar=confirmaciones.length>0||!!(r.cuadre.total.confirmadosBs||r.cuadre.total.confirmadosUsd)||r.cuadre.cuentas.some(c=>Math.abs(c.confirmadosBs)>.000001||Math.abs(c.confirmadosUsd)>.000001);
  const sinCuota=r.partidas.filter(p=>gastoSinCuotaConSaldo(p,r.periodo));
  const preliminar=r.semanal?.historialVerificado===false||!!r.conciliaciones?.length||!tieneCuadre;
  const estado=preliminar?'NO CONTABILIZAR · Revise la base / conciliación SFL.':r.pendientes?'REVISIÓN PENDIENTE · Cargador bloqueado.'+(cuotas.length?' También hay '+cuotas.length+' partida(s) con cuota pendiente.':''):cuotas.length?'FALTA REGISTRAR · '+cuotas.length+' partida(s) con cuota pendiente.':ajustes.length?'AJUSTES AUTORIZADOS PENDIENTES · Ver Por registrar.':sinCuota.length?'ALERTA CRÍTICA · '+sinCuota.length+' gasto(s) con inicio alcanzado y saldo sin cuota calculada. Ver Por revisar.':r.enEspera?'REVISIÓN DEL CÁLCULO · Ver Por revisar.':'Sin cuotas ni ajustes pendientes al corte.';
  const estadoMayor=preliminar?'BASE POR VERIFICAR · Revisar cuadre, historial o coincidencias de asientos.':porConciliar?'CONFIRMADO EN LA APP · Pendiente de reconocer en el mayor; ya incluido en saldo. No duplicar asiento.':'CONCILIADO CON LA BASE IMPORTADA · Sin confirmaciones adicionales pendientes. No certifica un mayor más reciente.';
  const resumen=wb.addWorksheet('Resumen');widths(resumen,[49,22,22,64]);banner(resumen,4,'Amortización de cargos diferidos',corte);
  resumen.addRow(['Concepto','Bolívares (Bs.)','Dólares (USD)','Interpretación']);header(resumen.getRow(3));
  const conceptos:[string,string,string][]=[
    ['Saldo anterior','saldoAnterior','Cierre del mes anterior.'],
    ['+ Cargos / débitos del mes','debitosMes','Movimientos de ambas cuentas.'],
    ['− Créditos del mes','creditosMes','Incluyen amortizaciones y aplicaciones.'],
    ['= SALDO CONTABLE AL CORTE','saldoContable','Saldo real según la base y confirmaciones.'],
    ['Reconocido en el mes','amortizadoMes','Mayor + confirmaciones internas; incluido en créditos. No restarlo otra vez.'],
    ['PENDIENTE POR REGISTRAR (neto)','propuesto',propuestas.length?'Solo propuestas nuevas; incluye ajustes autorizados.':'No hay propuestas pendientes.'],
    ['SALDO PROYECTADO','saldoProyectado','Saldo estimado después de contabilizar.']
  ];
  conceptos.forEach(([et,k,n],i)=>{const row=resumen.addRow([et,r.totals[k+'Bs'],r.totals[k+'Usd'],n]);body(row,i%2===0);row.height=29;for(const j of [2,3])row.getCell(j).numFmt=money;if(i===3||i===5||i===6){const alerta=i===5&&cuotas.length>0, soloAjuste=i===5&&!cuotas.length&&ajustes.length>0;row.eachCell(c=>paint(c,alerta?redBg:soloAjuste?amber:pale,alerta?redInk:soloAjuste?amberInk:dark));}});
  const nota=(titulo:string,descripcion:string,bg?:string,fg=dark)=>{const row=resumen.addRow([titulo,descripcion]);resumen.mergeCells(row.number,2,row.number,4);body(row);row.height=Math.min(400,Math.max(28,15*Math.ceil(descripcion.length/95)+14));row.getCell(2).alignment={wrapText:true,vertical:'middle'};row.getCell(1).font={name:'Calibri',size:11,bold:true,color:{argb:dark}};if(bg)row.eachCell({includeEmpty:true},c=>paint(c,bg,fg));};
  nota('ESTADO DE AMORTIZACIÓN',estado,cuotas.length||sinCuota.length?redBg:r.pendientes||preliminar||ajustes.length||r.enEspera||sinCuota.length?amber:green,cuotas.length||sinCuota.length?redInk:r.pendientes||preliminar||ajustes.length||r.enEspera||sinCuota.length?amberInk:dark);
  nota('ESTADO DE CONCILIACIÓN CON MAYOR',estadoMayor,preliminar||porConciliar?amber:green,preliminar||porConciliar?amberInk:dark);
  header(resumen.addRow(['Acciones de cierre','Bs.','USD','Qué hacer']));
  const accion=(label:string,bs:number,usd:number|string,info:string,alerta=false,ajuste=false)=>{const row=resumen.addRow([label,bs,usd,info]);body(row);row.height=Math.max(30,15*Math.ceil(Math.max(label.length/45,info.length/60))+10);if(typeof usd==='number'){row.getCell(2).numFmt=money;row.getCell(3).numFmt=money;}for(const j of [2,3])if(alerta)paint(row.getCell(j),ajuste?amber:redBg,ajuste?amberInk:redInk);return row;};
  accion('Cuotas / aplicaciones pendientes ('+cuotas.length+')',sum(cuotas,'Bs'),sum(cuotas,'Usd'),'Por registrar → diferencia por documento.',!!cuotas.length);
  accion('Ajustes autorizados ('+ajustes.length+')',sum(ajustes,'Bs'),sum(ajustes,'Usd'),'Por registrar → ajustes netos, no cuotas.',!!ajustes.length,true);
  const conteo=(label:string,n:number,info:string,ajuste=false)=>{const row=resumen.addRow([label+' ('+n+')','','',info]);body(row);row.height=30;if(n){paint(row.getCell(1),ajuste?amber:redBg,ajuste?amberInk:redInk);paint(row.getCell(4),ajuste?amber:redBg,ajuste?amberInk:redInk);}};
  conteo('Partidas por revisar',r.pendientes,'Por revisar → resolver incidencias.');
  conteo('En espera de Mercadeo',r.enEspera,'Por revisar → esperar autorización.',true);
  if(sinCuota.length)accion('ALERTA CRÍTICA · Gastos sin cuota ('+sinCuota.length+')',red(sinCuota.reduce((t,p)=>t+Math.max(0,p.saldoContableBs),0)),red(sinCuota.reduce((t,p)=>t+Math.max(0,p.saldoContableUsd),0)),'Saldo expuesto (no cuota). Inicio alcanzado. Abrir Por revisar; comprobar historial y base amortizable.',true);
  header(resumen.addRow(['Control contable','Bs.','USD','Validación']));
  const qr=accion('Diferencia partidas vs. base',r.cuadre.diferenciaBs,r.cuadre.diferenciaUsd,tieneCuadre?'Cuadrado en ambas monedas.':'No cuadra. Revisar antes de contabilizar.',!tieneCuadre);
  if(tieneCuadre)for(const j of [2,3])paint(qr.getCell(j),green,dark);
  accion('Confirmado en app / aún no visible en mayor',-r.cuadre.total.confirmadosBs,-r.cuadre.total.confirmadosUsd,porConciliar?'Ya incluido en saldo (neto de créditos menos débitos). Verificar SFL; no generar otro cargador.':'Sin confirmaciones adicionales.',porConciliar,true);
  for(const c of confirmaciones)accion(c.asiento+' · '+c.cuenta,c.bs,c.usd,c.fecha+' · '+c.componentes+' componente(s) confirmado(s). No volver a registrar.',true,true);
  nota('Base utilizada',r.semanal?.origen||'Mayor del ejercicio');
  nota('Cómo consultar','Por registrar: propuestas de ambas monedas. Por revisar: incidencias. Auxiliar Bs y Auxiliar USD: detalle por documento. Cuadre contable: saldos por cuenta. Se muestran el primer movimiento, primer débito del cargo, inicio y plazo. Las columnas y hojas de respaldo siguen disponibles con Mostrar en Excel.');
  const redondeo=(mon:'Bs'|'Usd')=>red(r.totals['saldoContable'+mon]-r.totals['saldoAnterior'+mon]-r.totals['debitosMes'+mon]+r.totals['creditosMes'+mon]);
  const rb=redondeo('Bs'),ru=redondeo('Usd');
  nota('Precisión','Los totales conservan la precisión original del mayor y se redondean al final. Las propuestas no son registros reales.'+(rb||ru?' Redondeo de presentación: Bs. '+rb.toFixed(2)+' / USD '+ru.toFixed(2)+'. No constituye un asiento.':''));
  for(const aviso of r.warnings)nota('Aviso',aviso,amber,amberInk);
  resumen.views=[{state:'frozen',ySplit:3,showGridLines:false,zoomScale:90}];

  // Una sola lista de trabajo para las dos monedas; importes leídos del motor.
  const porRegistrar=wb.addWorksheet('Por registrar');widths(porRegistrar,[25,43,29,19,19,19,17,17,17]);
  banner(porRegistrar,9,'Pendientes por registrar',corte+'  |  Solo propuestas; los ajustes no son cuotas.');
  porRegistrar.addRow(['Documento','','','BOLÍVARES (Bs.)','','','DÓLARES (USD)','','']);header(porRegistrar.getRow(3));
  for(const [start,end] of [[1,3],[4,6],[7,9]]){porRegistrar.mergeCells(3,start,3,end);porRegistrar.getCell(3,start).alignment={vertical:'middle',horizontal:'center'};}
  header(porRegistrar.addRow(['Documento / NIT','Referencia','Estado','Previsto al corte','Reconocido mes','Por registrar','Previsto al corte','Reconocido mes','Por registrar']));
  const cierre=new Map((r.cuotasCierre??cuotasPendientesCierre(r.partidas,r.semanal)).map(p=>[p.clave,p]));
  const ordenPropuesta=[...cuotas].sort((a,b)=>Number(cierre.get(b.clave)?.estado==='REGISTRADA POR MONTO MENOR')-Number(cierre.get(a.clave)?.estado==='REGISTRADA POR MONTO MENOR')||b.propuestoBs-a.propuestoBs||b.propuestoUsd-a.propuestoUsd||a.clave.localeCompare(b.clave));
  [...ordenPropuesta,...ajustes].forEach((p,i)=>{
    const aj=!!p.ajusteResidual,c=cierre.get(p.clave);
    const estado=aj?'AJUSTE AUTORIZADO':(c?.estado||'Diferencia pendiente')+(p.manualMercadeo?' · Mercadeo':'');
    const row=porRegistrar.addRow([p.clave,p.referencia,estado,aj?null:c?.esperadoBs??red(p.amortizadoMesBs+p.propuestoBs),aj?null:p.amortizadoMesBs,p.propuestoBs,aj?null:c?.esperadoUsd??red(p.amortizadoMesUsd+p.propuestoUsd),aj?null:p.amortizadoMesUsd,p.propuestoUsd]);
    body(row,i%2===1);row.height=Math.min(400,Math.max(32,15*Math.ceil(Math.max(p.clave.length/23,p.referencia.length/40,estado.length/26))+8));
    for(const j of [3,6,9])paint(row.getCell(j),aj?amber:redBg,aj?amberInk:redInk);
  });
  const ultimo=porRegistrar.rowCount;
  if(!propuestas.length){const row=porRegistrar.addRow(['Sin cuotas ni ajustes pendientes al corte.']);porRegistrar.mergeCells(row.number,1,row.number,9);body(row);row.height=29;paint(row.getCell(1),green,dark);}
  for(const [label,bs,usd,bg,fg] of [['Cuotas / aplicaciones pendientes',sum(cuotas,'Bs'),sum(cuotas,'Usd'),cuotas.length?redBg:pale,cuotas.length?redInk:dark],['Ajustes autorizados (neto)',sum(ajustes,'Bs'),sum(ajustes,'Usd'),ajustes.length?amber:pale,ajustes.length?amberInk:dark],['TOTAL POR REGISTRAR (neto)',r.totals.propuestoBs,r.totals.propuestoUsd,dark,'FFFFFFFF']] as const){
    const row=porRegistrar.addRow([label,'','','','',bs,'','',usd]);porRegistrar.mergeCells(row.number,1,row.number,5);porRegistrar.mergeCells(row.number,7,row.number,8);body(row);row.height=28;row.eachCell({includeEmpty:true},c=>paint(c,bg,fg));
  }
  for(let i=4;i<=9;i++)porRegistrar.getColumn(i).numFmt=money;
  detailView(porRegistrar,9,4,ultimo);

  const rev=wb.addWorksheet('Por revisar');
  const cols=['Documento / NIT','Referencia del documento','Fecha primer movimiento','Fecha primer débito 121.1.006','Inicio amortización','Meses','Saldo anterior','Débitos del mes','Créditos del mes','Saldo contable','Reconocido mes¹','Por registrar (neto)','Saldo proyectado','Estado','Cuenta destino','Centro / perfil','Contrapartida','Observación'];
  const orden=[...r.partidas].sort((a,b)=>(Number(b.pendiente)-Number(a.pendiente))||(Number(b.esperaMercadeo)-Number(a.esperaMercadeo))||(Number(!!(b.propuestoBs||b.propuestoUsd))-Number(!!(a.propuestoBs||a.propuestoUsd)))||(Number(!!(b.saldoContableBs||b.saldoContableUsd))-Number(!!(a.saldoContableBs||a.saldoContableUsd)))||a.clave.localeCompare(b.clave));
  const keys=['saldoAnterior','debitosMes','creditosMes','saldoContable','amortizadoMes','propuesto','saldoProyectado'] as const;
  for(const mon of ['Bs','Usd'] as const){
    const sh=wb.addWorksheet(mon==='Bs'?'Auxiliar Bs':'Auxiliar USD');widths(sh,[25,46,17,19,15,8,18,18,18,19,19,19,19,25,24,25,21,60]);banner(sh,cols.length,'Detalle de amortización · '+(mon==='Bs'?'Bolívares (Bs.)':'Dólares (USD)'),corte+'  |  ¹ Reconocido incluye mayor y confirmaciones; no restarlo de nuevo. Fecha de débito según mayor; primer movimiento puede ser distinto.');
    const total=sh.addRow(['TOTAL DEL PERÍODO','','','','','',...keys.map(k=>r.totals[k+mon]),'','','','','']);body(total);total.height=27;total.eachCell({includeEmpty:true},c=>paint(c,pale,dark));
    header(sh.addRow(cols));
    orden.forEach((p,i)=>{const row=sh.addRow([p.clave,p.referencia,fechaAuxiliar(p.fechaPrimerMovimiento,p.fecha),fechaAuxiliar(p.fechaOrigenCargo,p.mesOrigen),p.inicio,p.meses,...keys.map(k=>p[(k+mon) as keyof Partida]),gastoSinCuotaConSaldo(p,r.periodo)?'SIN CUOTA · REVISIÓN CRÍTICA':p.estado,p.cuentaNoDeducible?p.cuenta+' (50%) / '+p.cuentaNoDeducible+' (50%)':p.cuenta,p.cc,p.contrapartida,[p.motivo,gastoSinCuotaConSaldo(p,r.periodo)?motivoSinCuota:''].filter(Boolean).join(' · ')]);body(row,i%2===1);row.height=Math.min(400,Math.max(26,15*Math.ceil(Math.max(p.clave.length/23,p.referencia.length/43,p.estado.length/23))+8));
      paint(row.getCell(10),pale,dark);paint(row.getCell(13),gray,dark);
      if(gastoSinCuotaConSaldo(p,r.periodo))paint(row.getCell(14),redBg,redInk);else if(p.pendiente||p.esperaMercadeo)paint(row.getCell(14),amber,amberInk);
      if(p['propuesto'+mon as 'propuestoBs'|'propuestoUsd'])paint(row.getCell(12),p.ajusteResidual?amber:redBg,p.ajusteResidual?amberInk:redInk);
    });
    for(let i=7;i<=13;i++)sh.getColumn(i).numFmt=money;
    ocultarColumnas(sh,[[8,9],[15,16,17,18]]);
    detailView(sh,cols.length,4);
  }
  widths(rev,[25,46,24,19,19,65,17,19,15,14,24,25]);banner(rev,12,'Partidas que requieren atención',corte+'  |  Incidencias, esperas y gastos con saldo sin cuota (aviso informativo).');
  header(rev.addRow(['Documento / NIT','Referencia','Estado','Saldo Bs.','Saldo USD','Motivo / acción requerida','Fecha primer movimiento','Fecha primer débito 121.1.006','Inicio catálogo','Inicio sugerido','Cuenta destino','Centro / perfil']));
  const pendientes=orden.filter(p=>p.pendiente||p.esperaMercadeo||gastoSinCuotaConSaldo(p,r.periodo));pendientes.forEach((p,i)=>{const sin=gastoSinCuotaConSaldo(p,r.periodo);const motivo=[p.motivo,sin?motivoSinCuota:''].filter(Boolean).join(' · ');const row=rev.addRow([p.clave,p.referencia,sin?'SIN CUOTA · REVISIÓN CRÍTICA':p.estado,p.saldoContableBs,p.saldoContableUsd,motivo,fechaAuxiliar(p.fechaPrimerMovimiento,p.fecha),fechaAuxiliar(p.fechaOrigenCargo,p.mesOrigen),p.inicio,p.inicioSugerido||'',p.cuentaNoDeducible?p.cuenta+' / '+p.cuentaNoDeducible:p.cuenta,p.cc]);body(row,i%2===1);row.height=Math.min(400,Math.max(32,15*Math.ceil(Math.max(p.clave.length/23,p.referencia.length/43,p.estado.length/22,motivo.length/60))+8));paint(row.getCell(3),sin?redBg:amber,sin?redInk:amberInk);});
  const ultimoRev=rev.rowCount;
  if(!pendientes.length){const row=rev.addRow(['Sin partidas pendientes ni en espera.']);rev.mergeCells(row.number,1,row.number,6);body(row);paint(row.getCell(1),green,dark);row.height=28;}
  rev.getColumn(4).numFmt=money;rev.getColumn(5).numFmt=money;ocultarColumnas(rev,[[10,11,12]]);detailView(rev,12,3,ultimoRev);
}

// Diseño del cuadro de comprobación: se conservan celdas y saldos originales.
function estilizarCuadreAuxiliar(sh:ExcelJS.Worksheet){
  const fill=(argb:string):ExcelJS.Fill=>({type:'pattern',pattern:'solid',fgColor:{argb}});
  const border:Partial<ExcelJS.Borders>={top:{style:'thin',color:{argb:'FFD9E2E7'}},bottom:{style:'thin',color:{argb:'FFD9E2E7'}},left:{style:'thin',color:{argb:'FFD9E2E7'}},right:{style:'thin',color:{argb:'FFD9E2E7'}}};
  const nombres=['Cuenta','Base Bs.','Base USD','Confirmado no incluido Bs.','Confirmado no incluido USD','Saldo contable Bs.','Saldo contable USD','Por registrar Bs.','Por registrar USD','Proyectado Bs.','Proyectado USD'];
  nombres.forEach((v,i)=>sh.getCell(1,i+1).value=v);
  sh.columns.forEach((c,i)=>c.width=i===0?32:19);
  sh.properties.tabColor={argb:'FF233A49'};
  sh.getRow(1).height=44;
  for(let i=1;i<=sh.rowCount;i++){
    const row=sh.getRow(i);
    if(i>5){sh.mergeCells(i,2,i,11);row.height=30;}else row.height=i===1?44:29;
    for(let j=1;j<=(i>5?2:11);j++){
      const c=row.getCell(j);
      const alerta=i===5&&[6,7].includes(j)&&Number(c.value)!==0;
      const confirmacion=i>1&&i<=4&&[4,5].includes(j)&&Math.abs(Number(c.value)||0)>.000001;
      const bg=i===1?'FF233A49':alerta?'FFFDE8E7':confirmacion?'FFFFEBCB':i===5&&[6,7].includes(j)?'FFE4F5E9':i===4?'FFEAF5FA':j===6||j===7?'FFEAF5FA':i%2?'FFF5F7F8':'FFFFFFFF';
      c.fill=fill(bg);c.font={name:'Calibri',size:11,bold:i===1||i===4||i===5||j===1||j===6||j===7,color:{argb:i===1?'FFFFFFFF':alerta?'FF9B201B':confirmacion?'FF805000':'FF172B36'}};
      c.alignment={vertical:'middle',wrapText:true};c.border=border;
    }
  }
  sh.views=[{state:'frozen',xSplit:1,ySplit:1,zoomScale:80,showGridLines:false}];
}

export async function exportarCargadorAmortizacion(q:Q,id:number,a:Acceso,per:string,soloAuxiliar=false){
  exigir(a);const d=await proceso(q,id,per);if(![5917,6000].includes(d?.version))throw new Error('Procese nuevamente el período.');
  const result:ReturnType<typeof calcularAmortizacion>=soloAuxiliar?d.result:await calcularGuardado(q,id,d.entrada,await docs(q,id),await maestros(q,id));
  if(d.result.versionMercadeo!==612||d.result.versionTraspasos!==613)throw new Error('Abra el período y pulse Recalcular para actualizar las reglas y los controles de traspasos y Mercadeo.');
  if(d.result.reglaInicioVersion!==6003)throw new Error('Abra el período y pulse Recalcular para aplicar la regla de inicio y actualizar el auxiliar.');
  if(!soloAuxiliar){
    if(result.cuadre.diferenciaBs||result.cuadre.diferenciaUsd)throw new Error('El saldo no coincide con la base contable.');
    if(d.entrada.semanal||(await q('SELECT id FROM amortizaciones_envios WHERE empresa_id=$1 LIMIT 1',[id])).length)throw new Error('Genere el cargador desde el control semanal para conservar el historial.');
    if(result.pendientes)throw new Error('Hay '+result.pendientes+' partidas pendientes de revisión. Descargue el auxiliar y resuelva las incidencias antes de generar el cargador.');
    if(!result.asiento)throw new Error('Indique el número de asiento y procese el período.');
    if(!result.lineas.length)throw new Error('No hay cuotas para contabilizar.');
    const firma=(ls:Linea[])=>JSON.stringify(ls.map(l=>[l.clave,l.cuenta,l.cc,l.nit,l.fuente,l.referencia,l.debeBs,l.debeUsd,l.haberBs,l.haberUsd]));
    if(firma(result.lineas)!==firma(d.result.lineas))throw new Error('La clasificación o distribución cambió. Procese nuevamente para revisar los importes.');
    for(const mon of ['Bs','Usd'] as const){const total=red(result.lineas.reduce((s,l)=>s+l['debe'+mon as 'debeBs'|'debeUsd']-l['haber'+mon as 'haberBs'|'haberUsd'],0));if(total!==0)throw new Error('El asiento no cuadra en '+mon);}
  }
  if(!soloAuxiliar){
    const buffer=await cargadorXlsx({numero:result.asiento,fecha:result.fecha,paquete:'CG',tipo_asiento:'CG',contabilidad:'A'},result.lineas.map((l,i)=>({consecutivo:i+1,nit:l.nit,cc:l.cc,cuenta:l.cuenta,fuente:l.fuente,referencia:l.referencia,d_ves:l.debeBs,d_usd:l.debeUsd,c_ves:l.haberBs,c_usd:l.haberUsd})));
    return {nombre:'AMORTIZACION_SOFTLAND_'+per.replace('-','')+'.xlsx',base64:buffer.toString('base64')};
  }
  if(result.formatoAuxiliar!==6004)throw new Error('Pulse Recalcular para actualizar los datos del nuevo auxiliar.');
  const wb=new ExcelJS.Workbook();wb.creator='Apartados Global';
  const empresa=(await maestros(q,id)).empresa;
  crearVistasAuxiliar(wb,result,empresa);
  const aux=wb.addWorksheet('Auxiliar');aux.addRow(['CLAVE','FECHA','FUENTE','NIT','REFERENCIA','TIPO','CUENTA DESTINO','CENTRO DE COSTOS','CONTRAPARTIDA','INICIO','MESES','CARGOS BS','CARGOS USD','AJUSTES BS','AJUSTES USD','AMORTIZADO BS','AMORTIZADO USD','PROPUESTO BS','PROPUESTO USD','SALDO CONTABLE BS','SALDO CONTABLE USD','SALDO PROYECTADO BS','SALDO PROYECTADO USD','ESTADO','MOTIVO','ORIGEN','MES ORIGEN CARGO','INICIO SUGERIDO','CUENTA NO DEDUCIBLE','FECHA PRIMER MOVIMIENTO','FECHA PRIMER DEBITO 121.1.006']);
  result.partidas.forEach(p=>aux.addRow([p.clave,p.fecha,p.fuente,p.nit,p.referencia,p.tipo,p.cuenta,p.cc,p.contrapartida,p.inicio,p.meses,p.cargosBs,p.cargosUsd,p.ajustesBs,p.ajustesUsd,p.amortizadoBs,p.amortizadoUsd,p.propuestoBs,p.propuestoUsd,p.saldoContableBs,p.saldoContableUsd,p.saldoProyectadoBs,p.saldoProyectadoUsd,p.estado,p.motivo,p.origen,p.mesOrigen||'',p.inicioSugerido||'',p.cuentaNoDeducible||'',p.fechaPrimerMovimiento||p.fecha,p.fechaOrigenCargo||p.mesOrigen||'']));
  for(let i=12;i<=19;i++)aux.getColumn(i).numFmt='#,##0.00';
  // Precisión original del mayor; los totales se redondean una sola vez.
  for(let i=20;i<=23;i++)aux.getColumn(i).numFmt='#,##0.0000';
  const fiscales=result.partidas.filter(p=>p.cuentaNoDeducible);
  if(fiscales.length){
    const sh=wb.addWorksheet('Reparto fiscal 50-50');
    sh.addRow(['DOCUMENTO / NIT','REFERENCIA','CLASIFICACIÓN','CUENTA','CENTRO DE COSTOS','DÉBITO BS','DÉBITO USD','ESTADO']);
    for(const p of fiscales){
      const ls=result.lineas.filter(l=>l.clave===p.clave&&(l.cuenta===p.cuenta||l.cuenta===p.cuentaNoDeducible)&&(l.debeBs||l.debeUsd));
      if(ls.length)for(const l of ls)sh.addRow([p.clave,p.referencia,l.cuenta===p.cuenta?'DEDUCIBLE 50%':'NO DEDUCIBLE 50%',l.cuenta,l.cc,l.debeBs,l.debeUsd,p.estado]);
      else for(const cuenta of [p.cuenta,p.cuentaNoDeducible])sh.addRow([p.clave,p.referencia,cuenta===p.cuenta?'DEDUCIBLE 50%':'NO DEDUCIBLE 50%',cuenta,p.cc,0,0,p.estado]);
    }
    sh.columns.forEach((c,i)=>{c.width=[29,57,24,24,24,19,19,25][i];});sh.getRow(1).font={bold:true};
    sh.getColumn(6).numFmt='#,##0.00';sh.getColumn(7).numFmt='#,##0.00';sh.views=[{state:'frozen',ySplit:1}];
  }
  const conciliacionesGuardadas=(await estadoEnvios(q,id,per)).flatMap(e=>(e.conciliaciones_sfl||[]).map((x:any)=>({...x,estado:'CONFIRMADA'})));
  const conciliacionesExcel=[...(result.conciliaciones||[]).map(x=>({...x,estado:'PENDIENTE',usuario:'',confirmadoEn:''})),...conciliacionesGuardadas];
  if(conciliacionesExcel.length){
    const sh=wb.addWorksheet('Conciliación SFL');sh.addRow(['ESTADO','ASIENTO INTERNO','ASIENTO SFL','CUENTA','FECHA SFL','COMPONENTES','BS','USD','USUARIO','CONFIRMADO EN','CAMBIO DE CUENTA EN SFL']);
    for(const x of conciliacionesExcel)sh.addRow([x.estado,x.interno,x.sfl,x.cuenta,x.fechaSfl,x.documentos,x.bs,x.usd,x.usuario,x.confirmadoEn,(x.traslados||[]).map((t:any)=>t.clave+' · '+t.de+' → '+t.a+' · Bs. '+t.bs).join('; ')]);
    sh.getColumn(7).numFmt='#,##0.00';sh.getColumn(8).numFmt='#,##0.00';
  }
  const cj=wb.addWorksheet('Cuadre contable');
  cj.addRow(['CUENTA','BASE BS','BASE USD','CONFIRMADO NO INCLUIDO BS','CONFIRMADO NO INCLUIDO USD','SALDO CONTABLE BS','SALDO CONTABLE USD','PROPUESTO BS','PROPUESTO USD','PROYECTADO BS','PROYECTADO USD']);
  const filaCuadre=(nombre:string,c:typeof result.cuadre.total)=>[nombre,c.mayorBs,c.mayorUsd,c.confirmadosBs,c.confirmadosUsd,c.contableBs,c.contableUsd,c.propuestoBs,c.propuestoUsd,c.proyectadoBs,c.proyectadoUsd];
  for(const c of result.cuadre.cuentas)cj.addRow(filaCuadre(c.cuenta,c));
  cj.addRow(filaCuadre('TOTAL',result.cuadre.total));cj.getRow(4).font={bold:true};
  cj.addRow(['DIFERENCIA PARTIDAS VS BASE','','','','',result.cuadre.diferenciaBs,result.cuadre.diferenciaUsd]);
  cj.addRow(['BASE','Movimientos del mayor y/o apertura disponible al corte; no incluye cuotas propuestas.']);
  cj.addRow(['CONFIRMADO','Asientos confirmados en la aplicación, aún no incluidos en la base importada (neto). Ya forman parte del saldo; no son cuotas por registrar. No duplicar.']);
  cj.addRow(['PROYECTADO','Saldo contable menos cuotas propuestas, no necesariamente registradas en SFL.']);
  cj.addRow(['ORIGEN',result.semanal?.origen||'Mayor del ejercicio']);
  if(result.semanal?.historialVerificado===false)cj.addRow(['AVISO','Historial preliminar: falta verificar la totalidad de los movimientos registrados.']);
  cj.addRow(['PRECISIÓN','Se conservan cuatro decimales en detalle; el total se redondea una vez a dos decimales.']);
  for(let i=2;i<=11;i++)cj.getColumn(i).numFmt='#,##0.0000';
  for(let i=2;i<=11;i++)cj.getRow(4).getCell(i).numFmt='#,##0.00';
  const corte=result.semanal?.mayoresDefinitivos?.[per];
  if(corte){
    const sh=wb.addWorksheet('Mayor definitivo');
    sh.addRow(['CUENTA','DÉBITOS BS','CRÉDITOS BS','DÉBITOS USD','CRÉDITOS USD']);
    for(const c of corte.cuentas)sh.addRow([c.cuenta,c.debBs,c.creBs,c.debUsd,c.creUsd]);
    sh.addRow(['CORTE',corte.fecha]);sh.addRow(['FILAS',corte.filas]);sh.addRow(['SOLAPADAS ENTRE ARCHIVOS',corte.duplicadas]);
    sh.addRow(['FILAS NUEVAS O MODIFICADAS',corte.nuevas]);sh.addRow(['FILAS ANTERIORES SUSTITUIDAS',corte.retiradas]);
    sh.addRow(['ENVÍOS SUSTITUIDOS POR MAYOR',corte.envios.join(', ')]);
    sh.addRow(['CRITERIO','El mayor definitivo sustituye los registros del mes; no modifica los cargadores históricos.']);
    sh.getRow(1).font={bold:true};sh.columns.forEach((c,i)=>{c.width=i===0?38:24;});
    for(let i=2;i<=5;i++)sh.getColumn(i).numFmt='#,##0.0000';
  }
  // Compatible con resultados 61.3.18 ya guardados: las cuotas ya existen
  // en las partidas aunque aún no se haya recalculado con la versión nueva.
  const cuotas=result.cuotasCierre??cuotasPendientesCierre(result.partidas,result.semanal);
  if(cuotas.length){
    const sh=wb.addWorksheet('Cuotas pendientes cierre');
    sh.addRow(['DOCUMENTO / NIT','REFERENCIA','ESTADO','CONTRAPARTIDA','CUOTA PREVISTA BS','REGISTRADO MES BS','PENDIENTE BS','CUOTA PREVISTA USD','REGISTRADO MES USD','PENDIENTE USD']);
    for(const p of cuotas)sh.addRow([p.clave,p.referencia,p.estado,p.cuenta,p.esperadoBs,p.registradoBs,p.faltaBs,p.esperadoUsd,p.registradoUsd,p.faltaUsd]);
    const suma=(k:'faltaBs'|'faltaUsd')=>red(cuotas.reduce((n,p)=>n+p[k],0));
    sh.addRow(['TOTAL PENDIENTE','','','','','',suma('faltaBs'),'','',suma('faltaUsd')]).font={bold:true};
    sh.columns.forEach((c,i)=>{c.width=[26,60,35,23,22,22,22,22,22,22][i];});sh.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};sh.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFB42318'}};
    for(let i=5;i<=10;i++)sh.getColumn(i).numFmt='#,##0.00';
    sh.views=[{state:'frozen',ySplit:1}];
  }
  if(result.diferenciasAsientos?.length){
    const sh=wb.addWorksheet('Diferencias asientos SFL');
    sh.addRow(['DOCUMENTO / NIT','ASIENTO SFL','CUENTA','CONFIRMADO ORIGINAL BS','MAYOR BS','DIFERENCIA BS','CONFIRMADO ORIGINAL USD','MAYOR USD','DIFERENCIA USD']);
    for(const v of result.diferenciasAsientos)sh.addRow([v.clave,v.asiento,v.cuenta,v.esperadoBs,v.registradoBs,v.diferenciaBs,v.esperadoUsd,v.registradoUsd,v.diferenciaUsd]);
    sh.addRow(['Diferencia histórica de asiento; puede haberse compensado con otro asiento. Consultar cuotas pendientes.']);
    sh.getRow(1).font={bold:true};sh.columns.forEach((c,i)=>{c.width=i<3?27:25;});for(let i=4;i<=9;i++)sh.getColumn(i).numFmt='#,##0.00';
  }
  if(result.cruces.length){const sh=wb.addWorksheet('Cruces');sh.addRow(['ORIGEN','DESTINO','REGLA','NETO BS','NETO USD','ASIENTOS']);result.cruces.forEach(c=>sh.addRow([c.desde,c.hacia,c.regla,c.bs,c.usd,c.asientos.join(', ')]));sh.getColumn(4).numFmt='#,##0.00';sh.getColumn(5).numFmt='#,##0.00';}
  const residuales=result.partidas.filter(p=>p.ajusteResidual&&p.ajusteResidual.moneda!=='USD');
  if(residuales.length){
    const sh=wb.addWorksheet('Ajustes residuales Bs');sh.addRow(['DOCUMENTO / NIT','REFERENCIA','ESTADO','DÉBITO AMORTIZACIÓN','CRÉDITO AJUSTE','CENTRO / PERFIL','IMPORTE BS','USD','AUTORIZADO POR','SOPORTE']);
    for(const p of residuales){const aj=p.ajusteResidual!;sh.addRow([p.clave,p.referencia,p.estado,AMORT,aj.cuenta,aj.cc,aj.monto,0,aj.usuario||'',aj.nota||'']);}
    sh.getColumn(7).numFmt='#,##0.00';sh.getColumn(8).numFmt='#,##0.00';
  }
  const residualesUSD=result.partidas.filter(p=>p.ajusteResidual?.moneda==='USD');
  if(residualesUSD.length){
    const sh=wb.addWorksheet('Ajustes residuales USD');sh.addRow(['DOCUMENTO / NIT','REFERENCIA','ESTADO','DÉBITO','CRÉDITO','CENTRO / PERFIL','IMPORTE USD','BS','AUTORIZADO POR','SOPORTE']);
    for(const p of residualesUSD){const aj=p.ajusteResidual!;sh.addRow([p.clave,p.referencia,p.estado,aj.saldo!<0?aj.cuentaOrigen:aj.cuenta,aj.saldo!<0?aj.cuenta:aj.cuentaOrigen,aj.cc,aj.monto,0,aj.usuario||'',aj.nota||aj.bloqueo||'']);}
    sh.getColumn(7).numFmt='#,##0.00';sh.getColumn(8).numFmt='#,##0.00';
  }
  const traspasos=result.partidas.filter(p=>p.traspaso);
  if(traspasos.length){const sh=wb.addWorksheet('Traspasos');sh.addRow(['DOCUMENTO / NIT','PROVEEDOR','REFERENCIA ORIGINAL','ESTADO','SALDO BS','SALDO USD','ASIENTOS','VALIDACIÓN']);
    for(const p of traspasos)sh.addRow([p.clave,p.proveedor,p.referencia,p.traspaso!.estado,p.saldoContableBs,p.saldoContableUsd,p.traspaso!.asientos.join(', '),p.traspaso!.motivo]);
    sh.getColumn(5).numFmt='#,##0.00';sh.getColumn(6).numFmt='#,##0.00';sh.autoFilter={from:{row:1,column:1},to:{row:sh.rowCount,column:8}};
  }
  if(result.semanal?.alcance){
    // Plan mensual informativo, recalculado con los cargos/ajustes conocidos al
    // corte. No supone que las cuotas históricas hayan sido registradas.
    const meses=Array.from({length:diffMonths(result.periodo,result.desde)+1},(_,i)=>addMonths(result.desde,i));
    const plan=wb.addWorksheet('Plan del ejercicio');plan.addRow(['CLAVE','NIT','REFERENCIA','CUENTA DESTINO','INICIO','MESES','ESTADO',...meses.flatMap(m=>[m+' PLAN BS',m+' PLAN USD'])]);
    for(const p of result.partidas){
      const valor=(m:string,neto:number)=>{
        if(!p.clasificado||p.pendiente||p.ajusteResidual||p.esperaMercadeo||p.traspaso?.estado==='CERRADO'||SIN.has(p.tipo)||!p.meses||neto<=0)return null;
        const acum=(d:string)=>red(neto*Math.min(p.meses,Math.max(0,diffMonths(d,p.inicio)+1))/p.meses);
        return red(acum(m)-acum(addMonths(m,-1)));
      };
      plan.addRow([p.clave,p.nit,p.referencia,p.cuentaNoDeducible?p.cuenta+' / '+p.cuentaNoDeducible:p.cuenta,p.inicio,p.meses,p.estado,...meses.flatMap(m=>[valor(m,red(p.cargosBs-p.ajustesBs)),valor(m,red(p.cargosUsd-p.ajustesUsd))])]);
    }
    for(let i=8;i<8+meses.length*2;i++)plan.getColumn(i).numFmt='#,##0.00';
    const control=wb.addWorksheet('Control');control.addRows([['PERIODO',result.periodo],['INICIO DEL EJERCICIO',result.desde],['ORIGEN',result.semanal.origen],['ESTADO',result.semanal.historialVerificado===false||result.conciliaciones?.length?'PRELIMINAR / NO CONTABILIZAR':'Revisado según datos disponibles'],['OBSERVACIONES',result.warnings.join(' | ')],['PLAN DEL EJERCICIO','Cuotas mensuales teóricas al 100%, recalculadas con el neto conocido al corte. No son asientos contabilizados ni sustituyen el mayor. Partidas pendientes, tránsito, activo fijo y espera Mercadeo se omiten del plan numérico.']]);
  }
  estilizarCuadreAuxiliar(cj);
  const visibles=new Set(['Resumen','Por registrar','Por revisar','Auxiliar Bs','Auxiliar USD','Cuadre contable']);
  for(const sh of wb.worksheets.filter(s=>!visibles.has(s.name))){
    // Ocultas normales, recuperables desde Excel. No se elimina ningún dato ni se cambia el esquema técnico.
    sh.state='hidden';sh.views=[{state:'frozen',ySplit:1}];
    sh.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};sh.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF323232'}};
    sh.columns.forEach(col=>col.width=Math.min(45,Math.max(14,...(col.values||[]).slice(1,20).map(v=>String(v??'').length+2))));
  }
  wb.views=[{x:0,y:0,width:18000,height:10000,firstSheet:0,activeTab:0,visibility:'visible'}];
  const buffer=await wb.xlsx.writeBuffer();return {nombre:(soloAuxiliar?'AUXILIAR_AMORTIZACION_':'AMORTIZACION_SOFTLAND_')+per.replace('-','')+'.xlsx',base64:Buffer.from(buffer).toString('base64')};
}

// El cargador semanal es una fotografía inmutable. Descargarlo otra vez no crea un asiento.
type ResultadoAmort=ReturnType<typeof calcularAmortizacion>;
const firmaLineasAmort=(ls:Linea[])=>JSON.stringify(ls.map(l=>[l.clave,l.cuenta,l.cc,l.nit,l.fuente,l.referencia,l.debeBs,l.debeUsd,l.haberBs,l.haberUsd]));
function lineasModoAmort(r:ResultadoAmort,modo:string){
  const pp=modo==='mercadeo'?r.partidas.filter(p=>p.manualMercadeo):r.partidas;
  const claves=new Set(pp.map(p=>p.clave));
  return {pp,lineas:r.lineas.filter(l=>claves.has(l.clave))};
}
export async function generarSemanaAmortizacion(q:Q,id:number,a:Acceso,per:string,modo='todos'){
  exigir(a);await bloquearSemana(q,id);await sinAbierto(q,id);
  if(!['todos','mercadeo'].includes(modo))throw new Error('Modo inválido.');
  const d=await proceso(q,id,per);
  if(!d?.entrada?.semanal)throw new Error('Prepare el período semanal.');
  if(d.result.reglaInicioVersion!==6003||d.result.versionMercadeo!==612||d.result.versionTraspasos!==613)throw new Error('Recalcule el período con las reglas vigentes antes de generar el cargador.');
  const r=await calcularGuardado(q,id,d.entrada,await docs(q,id),await maestros(q,id));
  return emitirSemanaAmort(q,id,a,per,modo,d.entrada,r,d.result);
}
// V61.3.17: el botón de generar toma fecha/correlativo de la pantalla.
// Si el corte o las reglas cambian los importes, guarda la nueva previa y no
// emite nada hasta que el usuario vea y acepte el resultado actualizado.
export async function generarSemanaAmortizacionDirecta(q:Q,id:number,a:Acceso,per:string,modo:string,f:any){
  exigir(a);await bloquearSemana(q,id);await sinAbierto(q,id);
  if(!['todos','mercadeo'].includes(modo))throw new Error('Modo inválido.');
  const d=await proceso(q,id,per);
  const entrada=await prepararEntradaGuardada(q,id,per,d,f);
  if(!entrada.asiento)throw new Error('Indique un número de asiento CG válido.');
  await asegurarCuentasFebeca(q,id);
  const r=await calcularGuardado(q,id,entrada,await docs(q,id),await maestros(q,id));
  const {pp,lineas}=lineasModoAmort(r,modo);
  // Comparar con lo que realmente vio el usuario, no solo con la última
  // versión guardada (otro colaborador pudo modificarla entretanto).
  const cambia=f?.firma!==firmaLineasAmort(lineas)||r.conciliaciones.length>0||pp.some(p=>p.pendiente)||!lineas.length||r.semanal?.historialVerificado===false||!!(r.cuadre.diferenciaBs||r.cuadre.diferenciaUsd);
  if(cambia){
    await guardarProceso(q,id,a,entrada,r);
    return {actualizado:true as const,resultado:{...r,envios:await estadoEnvios(q,id,per)}};
  }
  const archivo=await emitirSemanaAmort(q,id,a,per,modo,entrada,r,r);
  await guardarProceso(q,id,a,entrada,r);
  return {actualizado:false as const,archivo};
}
async function emitirSemanaAmort(q:Q,id:number,a:Acceso,per:string,modo:string,entrada:Entrada,r:ResultadoAmort,previo:ResultadoAmort){
  if(r.conciliaciones.length)throw new Error('Confirme las conciliaciones SFL pendientes antes de generar un cargador.');
  const [posterior]=await q("SELECT id FROM amortizaciones_envios WHERE empresa_id=$1 AND estado='CONFIRMADO' AND fecha>$2::date LIMIT 1",[id,r.fecha]);if(posterior)throw new Error('No genere asientos anteriores a la última confirmación.');
  if(r.semanal?.historialVerificado===false)throw new Error('Historial de amortización pendiente de verificar. Revise los registros externos antes de emitir el cargador.');
  if(r.cuadre.diferenciaBs||r.cuadre.diferenciaUsd)throw new Error('El saldo no coincide con la base contable.');
  const {pp,lineas}=lineasModoAmort(r,modo);
  const claves=new Set(pp.map(p=>p.clave));
  if(pp.some(p=>p.pendiente)||!lineas.length||!r.asiento)throw new Error('Resuelva las incidencias, indique el asiento y verifique que exista diferencia para registrar.');
  if(!/^CG[0-9]+$/i.test(r.asiento))throw new Error('Indique un número de asiento CG válido.');
  if(firmaLineasAmort(lineas)!==firmaLineasAmort(previo.lineas.filter(l=>claves.has(l.clave))))throw new Error('Recalcule y revise los importes antes de generar.');
  for(const mon of ['Bs','Usd'] as const)if(red(lineas.reduce((s,l)=>s+l['debe'+mon as 'debeBs'|'debeUsd']-l['haber'+mon as 'haberBs'|'haberUsd'],0)))throw new Error('El asiento no cuadra en '+mon);
  const [duplicado]=await q("SELECT id FROM amortizaciones_envios WHERE empresa_id=$1 AND estado<>'ANULADO' AND regexp_replace(upper(trim(asiento)), '^CG[[:space:]]*0*([0-9]+)$', 'CG\\1')= $2",[id,asientoCanonico(r.asiento)]);
  if(duplicado)throw new Error('El número de asiento ya existe en el historial semanal.');
  if(entrada.movs.some((v:Movimiento)=>asientoCanonico(v.asiento)===asientoCanonico(r.asiento)))throw new Error('El número de asiento ya existe en el mayor cargado. Utilice un nuevo correlativo SFL.');
  const buffer=await cargadorXlsx({numero:r.asiento,fecha:r.fecha,paquete:'CG',tipo_asiento:'CG',contabilidad:'A'},lineas.map((l,i)=>({consecutivo:i+1,nit:l.nit,cc:l.cc,cuenta:l.cuenta,fuente:l.fuente,referencia:l.referencia,d_ves:l.debeBs,d_usd:l.debeUsd,c_ves:l.haberBs,c_usd:l.haberUsd})));
  const registros:RegistroAmort[]=pp.filter(p=>p.propuestoBs||p.propuestoUsd).map(p=>({clave:p.clave,fecha:r.fecha,periodo:per,cuenta:p.ajusteResidual?.cuentaOrigen||p.contrapartida,asiento:r.asiento,fuente:p.fuente,nit:p.nit,ref:p.ajusteResidual?.autorizado?lineas.find(l=>l.clave===p.clave&&l.cuenta===(p.ajusteResidual?.cuentaOrigen||AMORT))!.referencia:p.referencia,debBs:Math.max(0,-p.propuestoBs),debUsd:Math.max(0,-p.propuestoUsd),creBs:Math.max(0,p.propuestoBs),creUsd:Math.max(0,p.propuestoUsd),...(p.ajusteResidual?.autorizado?{ajusteResidual:true}:{})}));
  const archivo={nombre:(modo==='mercadeo'?'AMORTIZACION_MERCADEO_':'AMORTIZACION_')+per.replace('-','')+'_S'+r.semanal!.semana+'_'+r.asiento+'.xlsx',base64:buffer.toString('base64')};
  const [env]=await q("INSERT INTO amortizaciones_envios(empresa_id,periodo,fecha,asiento,semana,datos,creado_por) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7) RETURNING id",[id,per,r.fecha,r.asiento,r.semanal!.semana,JSON.stringify({archivo,registros,lineas,modo,mercadeo:pp.filter(p=>p.manualMercadeo&&(p.propuestoBs||p.propuestoUsd)).map(p=>({clave:p.clave,bs:p.autorizadoMercadeoBs,usd:p.autorizadoMercadeoUsd,cc:p.cc,nota:p.notaMercadeo})),residuales:pp.filter(p=>p.ajusteResidual?.autorizado).map(p=>({clave:p.clave,...p.ajusteResidual})),totals:{bs:red(registros.reduce((n,x)=>n+x.creBs-x.debBs,0)),usd:red(registros.reduce((n,x)=>n+x.creUsd-x.debUsd,0))}}),a.email]);
  return {...archivo,id:env.id};
}
export async function descargarSemanaAmortizacion(q:Q,id:number,a:Acceso,envio:number){
  exigir(a);const [r]=await q('SELECT datos FROM amortizaciones_envios WHERE empresa_id=$1 AND id=$2',[id,envio]);
  if(!r)throw new Error('Cargador no encontrado.');return r.datos.archivo;
}
export async function confirmarSemanaAmortizacion(q:Q,id:number,a:Acceso,envio:number,accion:string){
  exigir(a);await bloquearSemana(q,id);
  const [r]=await q("SELECT e.*,c.enviado_en,c.error AS correo_error FROM amortizaciones_envios e LEFT JOIN correos_salida c ON c.id=e.correo_id WHERE e.empresa_id=$1 AND e.id=$2",[id,envio]);
  if(!r||r.estado!=='GENERADO')throw new Error('El cargador no está pendiente de confirmación.');
  if(!['CONFIRMADO','ANULADO'].includes(accion))throw new Error('Acción inválida.');
  if(accion==='ANULADO'&&r.correo_id&&!r.enviado_en)throw new Error('El correo está en cola. Resuelva su envío antes de anular.');
  await q('UPDATE amortizaciones_envios SET estado=$3,confirmado_por=$4,confirmado_en=now() WHERE empresa_id=$1 AND id=$2',[id,envio,accion,a.email]);
  const d=await proceso(q,id,r.periodo);
  if(d?.entrada?.semanal){
    const entrada:Entrada=d.entrada;
    if(accion==='CONFIRMADO'){
      const aplicados=new Set((r.datos.registros||[]).filter((h:RegistroAmort)=>h.ajusteResidual).map((h:RegistroAmort)=>h.clave));
      entrada.residuales=(entrada.residuales||[]).filter(x=>!aplicados.has(x.clave));
    }
    const result=await calcularGuardado(q,id,entrada,await docs(q,id),await maestros(q,id));await guardarProceso(q,id,a,entrada,result);
  }
  return {ok:true};
}
export async function correoAmortizacionSemanal(q:Q,id:number,appUrl:string,hoy=ahoraCaracas()){
  await bloquearSemana(q,id);
  const date=hoy.getFullYear()+'-'+String(hoy.getMonth()+1).padStart(2,'0')+'-'+String(hoy.getDate()).padStart(2,'0');
  const [r]=await q("SELECT * FROM amortizaciones_envios WHERE empresa_id=$1 AND estado='GENERADO' AND correo_id IS NULL AND fecha<=$2::date ORDER BY id LIMIT 1",[id,date]);
  const [cfg]=await q("SELECT valor FROM config WHERE empresa_id=$1 AND clave='CORREOS_CONTABILIDAD'",[id]);const [em]=await q('SELECT codigo FROM empresas WHERE id=$1',[id]);const para=listaCorreos(cfg?.valor);
  if(!para.length)return {encolado:false,motivo:'Configurar CORREOS_CONTABILIDAD'};
  if(!r){
    if(hoy.getDay()!==1)return {encolado:false};
    const per=date.slice(0,7),d=await proceso(q,id,per);
    if(!d?.entrada?.semanal||d.entrada.fecha>date)return {encolado:false};
    const [abierto]=await q("SELECT id FROM amortizaciones_envios WHERE empresa_id=$1 AND estado='GENERADO'",[id]);if(abierto)return {encolado:false};
    const sem=semanaAmortizacion(date);
    if(d.entrada.semanal.semana>=sem&&!d.result.lineas.length&&!d.result.pendientes)return {encolado:false};
    const clave='AMORT_SEM_RECORDATORIO_'+date;const [v]=await q('SELECT valor FROM config WHERE empresa_id=$1 AND clave=$2',[id,clave]);if(v)return {encolado:false};
    await q('INSERT INTO correos_salida(empresa_id,para,asunto,html) VALUES($1,$2,$3,$4)',[id,para.join(','),'Recordatorio amortización semanal S'+sem+' · '+em.codigo+' · '+per,'<p>Actualice los movimientos acumulados de anticipos, revise las excepciones y genere el cargador semanal pendiente desde Apartados Global.</p>']);
    await q('INSERT INTO config(empresa_id,clave,valor) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,clave,'SI']);return {encolado:true,motivo:'Recordatorio sin cargador'};
  }
  const html='<p>Cargador de amortización semanal preparado para '+date+'. '+(r.datos.modo==='mercadeo'?'Monto manual autorizado por Mercadeo, independiente de la cuota semanal.':'Objetivo acumulado: '+(r.semana*25)+'% del gasto mensual; nómina, BEE y alimentación al 100%; Mercadeo según monto manual autorizado.')+' Registre el asiento '+r.asiento+' en Softland y confirme el registro en Amortización de cargos diferidos.</p><p>Importes del cargador: Bs. '+r.datos.totals.bs+' / USD '+r.datos.totals.usd+'.</p>';
  const [c]=await q('INSERT INTO correos_salida(empresa_id,para,asunto,html,adjuntos_json) VALUES($1,$2,$3,$4,$5::jsonb) RETURNING id',[id,para.join(','),'Amortización semanal S'+r.semana+' · '+em.codigo+' · '+r.periodo+' · '+r.asiento,html,JSON.stringify([r.datos.archivo])]);
  await q('UPDATE amortizaciones_envios SET correo_id=$2 WHERE id=$1',[r.id,c.id]);return {encolado:true};
}

// V61 · catálogo guiado: el mayor es evidencia de movimientos, no de la
// contrapartida de gasto. No se guardan las sugerencias ni los procesos.
const CATALOGO_ASISTENTE='REVISION CONTABILIDAD ASISTENTE';
export async function importarNitAmortizacion(q:Q,id:number,a:Acceso,filas:any[]){
  exigir(a);const [e]=await q('SELECT codigo FROM empresas WHERE id=$1',[id]);
  if(!Array.isArray(filas)||!filas.length||filas.length>1000)throw new Error('Envíe entre 1 y 1000 NIT de la casa seleccionada.');
  const map=new Map<string,string>();
  for(const r of filas){
    if(norm(r.empresa)!==e?.codigo)throw new Error('El TXT contiene un registro de otra empresa.');
    const n=nit(r.nit),nombre=str(r.nombre);
    if(n==='ND'||!nombre||n.length>80||nombre.length>500)continue;
    if(map.has(n)&&map.get(n)!==nombre)throw new Error('Razones sociales distintas para un NIT normalizado. Revise la tabla.');
    map.set(n,nombre);
  }
  const preservados=await q(`SELECT DISTINCT regexp_replace(upper(nit),'[^A-Z0-9]','','g') AS nit FROM terceros
       WHERE empresa_id=$1 AND btrim(razon_social)<>'' AND regexp_replace(upper(nit),'[^A-Z0-9]','','g') IN (SELECT jsonb_array_elements_text($2::jsonb))`,[id,JSON.stringify([...map.keys()])]);
  const recibidos=map.size;for(const r of preservados)map.delete(r.nit);
  const guardados=await q(`INSERT INTO terceros(empresa_id,nit,razon_social)
    SELECT $1,k,v FROM jsonb_each_text($2::jsonb) AS x(k,v)
    ON CONFLICT(empresa_id,nit) DO UPDATE SET razon_social=EXCLUDED.razon_social
    WHERE btrim(terceros.razon_social)='' RETURNING nit`,[id,JSON.stringify(Object.fromEntries(map))]);
  return {recibidos,incorporados:guardados.length,conservados:recibidos-guardados.length};
}
const FAMILIAS_ASISTENTE=[
  /TECNOLOGIA|INFRAESTRUCTURA/,/VIGILANCIA|SEGURIDAD FISICA/,/\bBOLSAS?\b/,/ETIQUETA/,/COMISION.*COBRANZA/,/LICENCIAS?|SUSCRIPCION/,/MONTACARG|CAUCHO|TREN DIRECCIONAL|POLIURETANO|CAMBIO DE RUEDAS/,/\bALQ\w*\b.*TRANSPALET/,/STRE?TCH\s+FILM/
];
function coincidenciasAsistente(g:Grupo,ds:Clasif[]){
  if(g.nit==='ND')return [];
  const c=concepto(g.referencia), propio=ds.filter(d=>d.nit===g.nit);
  const exactos=c.length>=15?propio.filter(d=>concepto(d.referencia)===c):[];
  if(exactos.length)return exactos;
  const f=FAMILIAS_ASISTENTE.find(r=>r.test(norm(g.referencia)));
  return f?propio.filter(d=>f.test(norm(d.referencia))):[];
}
function sugerirAsistente(g:Grupo,m:Maestro,ds:Clasif[],feb:Clasif[],grupos?:Grupo[]){
  const ref=norm(g.referencia),p=plazoReferencia(g.referencia,g.fecha);
  const mesOrigen=g.movs.filter(v=>v.cuenta===PREP&&!esResidualImportado(v)&&(v.debBs>0||v.debUsd>0)).map(v=>v.periodo).sort()[0]||'';
  const creditoAM=g.movs.filter(v=>v.cuenta===AMORT).reduce((s,v)=>s+v.creBs-v.debBs,0);
  const creditoAU=g.movs.filter(v=>v.cuenta===AMORT).reduce((s,v)=>s+v.creUsd-v.debUsd,0);
  const historiaAM=creditoAM>.01||creditoAU>.01;
  const base={clave:g.clave,nit:g.nit,proveedor:m.terceros.get(g.nit)||'',referencia:g.referencia,fecha:g.fecha,mesOrigen,tipo:'',cuenta:'',cc:'',contrapartida:AMORT,inicio:p.inicio,meses:p.meses,origen:'Sin regla',motivo:p.motivo};
  if(g.fecha>='2026-07-01'&&g.fecha<'2027-07-01'&&(PENDIENTES_AMORT[m.empresa]||[]).includes(g.clave))return {...base,motivo:'Pendiente de decisión de Contabilidad (revisión noviembre 2026)'};
  const aprobada=reglaAprobada(g,m,grupos);
  if(aprobada)return {...base,...aprobada.clasif,origen:aprobada.origen,motivo:aprobada.motivo||aprobada.nota||''};
  if(g.incidenciaNomina)return {...base,motivo:g.incidenciaNomina};
  const nom=g.nomina||reglaNomina(g.nit,g.referencia);
  if(nom)return {...base,...nom,cc:nom.tipo==='GASTO'?'':NEUTRO,contrapartida:historiaAM?AMORT:PREP,meses:1,inicio:mesOrigen&&p.inicio<mesOrigen?addMonths(mesOrigen,1):p.meses===1?p.inicio:addMonths(g.fecha.slice(0,7),1),origen:'Reglas de nómina FEBECA · sugerencia',motivo:(p.motivo||'')+(historiaAM?'; hay créditos históricos en amortización: confirmar contrapartida':'; confirmar mes y centro')};
  if(/\bGENERAD[AO]\s+PARA\s+EMBARQUE\b|\bEMBARQUE\s+E\d+\b/.test(ref))return {...base,tipo:'TRANSITO',cuenta:PREP,cc:NEUTRO,meses:1,origen:'Regla FEBECA · embarques',motivo:'Confirmar tratamiento de tránsito'};
  if(/RECUPERACI[OÓ]N|RECOBRO|\bCXC\b/.test(ref)&&m.empresa==='PRISMA')return {...base,tipo:'TRANSITO',cuenta:PREP,cc:NEUTRO,meses:1,origen:'Recuperación intercompañía',motivo:'Confirmar que es tránsito/recuperación; no compensar entre NIT distintos'};
  if(/\bPALETAS?\b|\bTOYO\b/.test(ref)||/HERRAGRO/.test(ref))return {...base,motivo:'Caso requiere criterio de Contabilidad; no trasladar decisiones automáticamente'};
  if(/\bMEMBRESIA\b|\bAFILIACION\b/.test(ref))return {...base,tipo:'GASTO',cuenta:MEMBRESIA,origen:'Regla FEBECA · membresías',motivo:p.motivo||'Confirmar centro y período'};
  if(/COMBUSTIBLE|GASOIL/.test(ref)&&!/COMISION/.test(ref))return {...base,tipo:'GASTO',cuenta:COMBUSTIBLE,origen:'Regla FEBECA · combustible',motivo:'Confirmar centro/distribución y período'};
  for(const [nombre,datos] of [['Catálogo de la casa',ds],['Histórico FEBECA (NIT y concepto)',feb]] as const){
    const candidatos=coincidenciasAsistente(g,datos.filter(d=>!d.cuentaNoDeducible));
    const clases=new Set(candidatos.map(d=>[d.tipo,d.cuenta,d.contrapartida].join('|')));
    if(clases.size>1)return {...base,motivo:'Histórico con varias clasificaciones; confirmar cuenta y tipo'};
    if(clases.size===1){
      const d=candidatos[0],ccs=new Set(candidatos.map(x=>x.cc)),cc=nombre==='Catálogo de la casa'&&ccs.size===1&&reparto(d.cc,m)?d.cc:'';
      return {...base,tipo:d.tipo,cuenta:d.cuenta,cc,contrapartida:historiaAM?AMORT:d.contrapartida,meses:p.meses|| (p.motivo==='Sin plazo explícito'&&candidatos.every(x=>x.meses===1)?1:0),origen:nombre+' · sugerencia',motivo:p.motivo||'Confirmar centro y período'};
    }
  }
  return base;
}
// Opcional: un mayor de contrapartidas CG con el mismo formato. Aprender
// únicamente cuando asiento, fecha, fuente, NIT, referencia y los dos montos
// coinciden. Una coincidencia no significa que un plazo esté probado.
function evidenciaAsistente(g:Grupo,otros:Movimiento[],m:Maestro){
  const llave=(v:Movimiento)=>[v.fecha,norm(v.asiento),doc(v.fuente),v.nit,token(v.ref)].join('|');
  const abonos=g.movs.filter(v=>v.asiento&&v.fuente&&v.nit!=='ND'&&v.debBs===0&&v.debUsd===0&&(v.creBs>0||v.creUsd>0));
  const claves=[...new Set(abonos.map(llave))];
  const evidencia:{cuenta:string;cc:string;contra:string}[]=[];
  for(const k of claves){
    const src=abonos.filter(v=>llave(v)===k),dst=otros.filter(v=>llave(v)===k&&![PREP,AMORT].includes(v.cuenta));
    if(!dst.length||dst.some(v=>v.creBs!==0||v.creUsd!==0||v.debBs<0||v.debUsd<0))continue;
    const suma=(fs:Movimiento[],campo:'debBs'|'debUsd'|'creBs'|'creUsd')=>fs.reduce((s,v)=>s+v[campo],0);
    if(Math.abs(suma(src,'creBs')-suma(dst,'debBs'))>.015||Math.abs(suma(src,'creUsd')-suma(dst,'debUsd'))>.015)continue;
    const cuentas=new Set(dst.map(v=>v.cuenta)),contra=new Set(src.map(v=>v.cuenta)),ccs=new Set(dst.map(v=>v.cc||''));
    if(cuentas.size!==1||contra.size!==1)continue;
    const cc=ccs.size===1?dst[0].cc||'':'';
    evidencia.push({cuenta:dst[0].cuenta,cc:cc&&reparto(cc,m)?cc:'',contra:src[0].cuenta});
  }
  if(!evidencia.length)return null;
  if(new Set(evidencia.map(v=>v.cuenta+'|'+v.contra)).size!==1)return {conflicto:true,cuenta:'',cc:'',contra:'',cantidad:evidencia.length};
  return {conflicto:false,cuenta:evidencia[0].cuenta,cc:new Set(evidencia.map(v=>v.cc)).size===1?evidencia[0].cc:'',contra:evidencia[0].contra,cantidad:evidencia.length};
}
async function datosAsistente(q:Q,id:number,input:any){
  const per=str(input?.periodo);if(!periodoValido(per))throw new Error('Seleccione el mes de corte.');
  if(input?.empresaConfirmada!==true)throw new Error('Confirme que el mayor corresponde a la casa seleccionada.');
  const desde=(Number(per.slice(5))<7?Number(per.slice(0,4))-1:Number(per.slice(0,4)))+'-07';
  const m=await maestros(q,id);if(m.empresa==='FEBECA')throw new Error('FEBECA ya tiene su catálogo y reglas vigentes. Use la importación de auxiliar revisado.');
  const ds=await docs(q,id);
  const [f]=await q("SELECT id FROM empresas WHERE codigo='FEBECA'");
  // Sólo se exponen códigos y criterios sugeridos, no documentos de otra casa.
  const feb:Clasif[]=f?await docs(q,Number(f.id)):[];
  const b=await libro(str(input?.mayor));
  const leido=leerMayor(b,per,desde,true);
  if(!leido.movs.length)throw new Error('No se encontraron movimientos del ejercicio seleccionado.');
  const otros=input?.asientos?leerMayor(await libro(str(input.asientos)),per,desde,true,true).movs:[];
  const grupos=gruposCalculo(leido.movs,ds,m),map=new Map(ds.map(d=>[d.clave,d]));
  const filas=grupos.map(g=>{
    const s=sugerirAsistente(g,m,ds,feb,grupos),d=map.get(g.clave),saldo=netoGrupo(g),traspaso=controlarTraspaso(g);
    const ev=evidenciaAsistente(g,otros,m),reg=g.nomina||reglaNomina(g.nit,g.referencia);
    if(ev&&(!traspaso||traspaso.estado==='INTERNO')&&!g.incidenciaNomina&&!s.origen.startsWith('Regla aprobada')&&!(PENDIENTES_AMORT[m.empresa]||[]).includes(g.clave)){
      if(ev.conflicto||reg&&ev.cuenta!==reg.cuenta){s.motivo='Contrapartidas históricas distintas o incompatibles con nómina: revisar';s.origen='Asientos históricos · conflicto';s.cuenta='';s.cc='';}
      else {s.tipo=reg?.tipo||(ev.cuenta.startsWith('7.')?'GASTO':'');s.cuenta=ev.cuenta;s.cc=ev.cc;s.contrapartida=ev.contra;s.origen='Asiento histórico conciliado · '+ev.cantidad+' cruce(s)';s.motivo='Confirmar inicio, plazo y centro; cuenta histórica conciliada en ambas monedas.';}
    }
    const neto=(ac:string,k:'Bs'|'Usd')=>g.movs.filter(v=>v.cuenta===ac).reduce((sum,v)=>sum+(k==='Bs'?v.creBs-v.debBs:v.creUsd-v.debUsd),0);
    const amortizadoBs=neto(AMORT,'Bs'),amortizadoUsd=neto(AMORT,'Usd');
    const sinSaldo=Math.abs(saldo.bs)<=.01&&Math.abs(saldo.usd)<=.01;
    const negativos=saldo.bs<-.01||saldo.usd<-.01;
    const bloqueada=!!g.incidenciaNomina||negativos||!s.mesOrigen||!!traspaso&&traspaso.estado!=='INTERNO';
    const periodoOrigen=s.mesOrigen||g.fecha.slice(0,7);
    // Si la referencia apunta al origen, no proponer amortizar un gasto diferido
    // en el mismo mes. Se conserva la fecha de origen visible.
    if(!s.origen.startsWith('Regla aprobada')&&s.tipo==='GASTO'&&s.contrapartida===AMORT&&s.inicio<=periodoOrigen){s.inicio=addMonths(periodoOrigen,1);s.motivo=(s.motivo?s.motivo+'; ':'')+'Inicio posterior al cargo: confirmar plazo';}
    const origen=s.origen;
    return {...s,...(d||{}),proveedor:m.terceros.get(g.nit)||d?.proveedor||s.proveedor,origen:d?'Catálogo aprobado':origen,traspaso,estado:traspaso?.estado==='PENDIENTE'?'REVISAR':traspaso?.estado==='CERRADO'?'SIN SALDO':d?'CATALOGADO':bloqueada?'REVISAR':sinSaldo?'SIN SALDO':s.cuenta?'SUGERENCIA':'PENDIENTE',bloqueada:bloqueada||!!d,negativos,sinSaldo,saldoBs:saldo.bs,saldoUsd:saldo.usd,amortizadoBs,amortizadoUsd,creditosPrepBs:neto(PREP,'Bs'),asientos:[...new Set(g.movs.map(v=>v.asiento).filter(Boolean))].length,motivo:traspaso?.estado==='PENDIENTE'||traspaso?.estado==='CERRADO'?[traspaso.motivo,g.incidenciaNomina].filter(Boolean).join('; '):g.incidenciaNomina|| (negativos?'Saldo negativo: revisar cruces y registro original':!s.mesOrigen?'No se encontró cargo original en el mayor':s.motivo)};
  });
  const netoMov=(k:'Bs'|'Usd')=>red(leido.movs.reduce((sum,v)=>sum+(k==='Bs'?v.debBs-v.creBs:v.debUsd-v.creUsd),0));
  const saldoBs=netoMov('Bs'),saldoUsd=netoMov('Usd');
  if(red(filas.reduce((s,x)=>s+x.saldoBs,0))!==saldoBs||red(filas.reduce((s,x)=>s+x.saldoUsd,0))!==saldoUsd)throw new Error('El agrupamiento no cuadra con el mayor.');
  return {m,ds,filas,info:{empresa:m.empresa,desde,periodo:per,movimientos:leido.movs.length,posteriores:leido.posteriores,saldoBs,saldoUsd,nombres:filas.filter(x=>x.proveedor).length,sinNombres:filas.filter(x=>!x.proveedor).length,amortizacionIncluida:leido.movs.some(x=>x.cuenta===AMORT),crucesAsientos:filas.filter(x=>x.origen.startsWith('Asiento histórico conciliado')).length}};
}
export async function previaAsistenteAmortizacion(q:Q,id:number,a:Acceso,input:any){
  exigir(a);const {filas,info}=await datosAsistente(q,id,input);return {...info,filas};
}
export async function guardarAsistenteAmortizacion(q:Q,id:number,a:Acceso,input:any,aprobadas:any[]){
  exigir(a);await bloquearSemana(q,id);await sinAbierto(q,id);
  if(!Array.isArray(aprobadas)||!aprobadas.length)throw new Error('Seleccione al menos un documento para aprobar.');
  const {m,ds,filas}=await datosAsistente(q,id,input);
  const map=new Map(filas.map(r=>[r.clave,r])),usadas=new Set<string>(),cambios:Clasif[]=[];
  for(const f of aprobadas){
    const r=map.get(str(f.clave));if(!r||r.bloqueada||usadas.has(r.clave))throw new Error('Documento no disponible para aprobar: '+str(f.clave)+'. Actualice la vista.');
    usadas.add(r.clave);
    const c:Clasif={clave:r.clave,nit:r.nit,proveedor:r.proveedor,referencia:r.referencia,tipo:norm(f.tipo),cuenta:str(f.cuenta),cc:str(f.cc),contrapartida:str(f.contrapartida),inicio:str(f.inicio),meses:Number(f.meses)};
    const errors=validar(c);
    if(!m.cuentas.has(c.cuenta)||!m.cuentas.has(c.contrapartida))errors.push('Cuenta no registrada en el plan de la casa');
    if(!SIN.has(c.tipo)&&!reparto(c.cc,m))errors.push(explicarCentro(c.cc,m));
    if(c.tipo==='GASTO'&&c.cc===NEUTRO)errors.push('Seleccione centro o distribución de gasto');
    if(c.tipo==='GASTO'&&c.contrapartida===AMORT&&r.mesOrigen&&c.inicio<=r.mesOrigen)errors.push('El inicio debe ser posterior al cargo original');
    if(c.inicio<r.mesOrigen)errors.push('Inicio anterior al cargo original');
    if(!SIN.has(c.tipo)&&c.contrapartida===PREP&&(r.amortizadoBs>.01||r.amortizadoUsd>.01))errors.push('La partida tiene créditos en amortización; revise contrapartida antes de confirmar');
    const reg=reglaNomina(r.nit,r.referencia);
    if(reg&&(c.tipo!==reg.tipo||c.cuenta!==reg.cuenta||c.meses!==1))errors.push('Respete el concepto de nómina/comisión según la línea original');
    if(errors.length)throw new Error(c.clave+': '+errors.join('; '));cambios.push(c);
  }
  // No cambiar claves asociadas a confirmaciones existentes ni generar asientos.
  const registros=await q("SELECT datos FROM amortizaciones_envios WHERE empresa_id=$1 AND estado='CONFIRMADO'",[id]);
  const bases=new Set(cambios.map(c=>c.clave.replace(/\|CTA:[^|]+$/,'')));
  if(registros.some(x=>(x.datos?.registros||[]).some((r:any)=>bases.has(str(r.clave).replace(/\|CTA:[^|]+$/,'')))))throw new Error('Hay historial confirmado para una partida seleccionada. Revise desde Amortización semanal.');
  await guardarDocs(q,id,a,cambios,CATALOGO_ASISTENTE);
  return {guardados:cambios.length,total:ds.length+cambios.length};
}
export async function exportarCatalogoAsistente(q:Q,id:number,a:Acceso){
  exigir(a);const m=await maestros(q,id),ds=await docs(q,id),wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('AMORTIZACION BS');
  ws.addRow(['EMPRESA: '+m.empresa]);ws.addRow(['CLAVE','NIT','NOMBRE DE NIT','REFERENCIA','TIPO','CUENTA DESTINO','CENTRO DE COSTOS','CONTRAPARTIDA','INICIO','MESES A AMORTIZAR','CUENTA NO DEDUCIBLE']);
  for(const d of ds)ws.addRow([d.clave,d.nit,m.terceros.get(d.nit)||d.proveedor,d.referencia,d.tipo,d.cuenta,d.cc,d.contrapartida,d.inicio,d.meses,d.cuentaNoDeducible||'']);
  ws.columns.forEach((c,i)=>{c.width=[30,17,35,65,28,22,24,22,15,21,24][i];});
  ws.getRow(2).font={bold:true,color:{argb:'FFFFFFFF'}};ws.getRow(2).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF333333'}};
  ws.views=[{state:'frozen',ySplit:2}];ws.autoFilter={from:'A2',to:'K2'};
  return {nombre:'CATALOGO_AMORTIZACIONES_'+m.empresa+'.xlsx',base64:Buffer.from(await wb.xlsx.writeBuffer()).toString('base64')};
}
