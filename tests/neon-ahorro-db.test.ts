import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { ESQUEMA } from '../lib/esquema';
import { asegurarEsquema } from '../lib/db-init';
import { contexto, configCorreoRobot, remitentesAutorizados, procesarCorreos } from '../lib/servicio';
import type { Q } from '../lib/db';

async function main() {
  const pg=new PGlite();
  let ejecuciones=0;
  const q: Q=async(t,p=[]) => (await pg.query(t,p as any[])).rows as any[];
  const tx: Parameters<typeof asegurarEsquema>[1] = async f=> {
    await pg.transaction(async t=>f(async(s,p=[]) => (await t.query(s,p as any[])).rows as any[], async s=>{if(s===ESQUEMA)ejecuciones++;await t.exec(s);}));
  };
  try {
    await pg.waitReady;
    // Fallo en una instalación nueva: no permite dejar una marca engañosa.
    await assert.rejects(()=>asegurarEsquema(q,tx,'CREATE TABLE fallo_prueba(id int); INVALID SQL;'));
    assert.equal((await q("SELECT to_regclass('public.apartados_schema_version') AS t"))[0].t,null);
    assert.equal((await q("SELECT to_regclass('public.fallo_prueba') AS t"))[0].t,null);
    await asegurarEsquema(q,tx,ESQUEMA);
    assert.equal(ejecuciones,1);
    const [e]=await q("INSERT INTO empresas(codigo,prefijo) VALUES('FEBECA','FEB') RETURNING id");
    // Datos de una instalación existente.
    await q("INSERT INTO config(empresa_id,clave,valor) VALUES($1,'PERIODO','2026-12-01'),($1,'CORREOS_CONTABILIDAD','Conta@ejemplo.test, compras@ejemplo.test'),($1,'CORREO_REMITENTES_EXTRA','Pagos@ejemplo.test'),($1,'CORREO_DIAS','45'),($1,'CORREO_BUSQUEDA_EXTRA','subject:pago') ON CONFLICT(empresa_id,clave) DO UPDATE SET valor=EXCLUDED.valor",[e.id]);
    await q("INSERT INTO responsables(empresa_id,area,correos,usuarios) VALUES($1,'FIJOS','compras@ejemplo.test','usuario@ejemplo.test') ON CONFLICT(empresa_id,area) DO UPDATE SET correos=EXCLUDED.correos,usuarios=EXCLUDED.usuarios",[e.id]);
    await q("INSERT INTO terceros(empresa_id,nit,razon_social) VALUES($1,'TEST','Prueba')",[e.id]);
    await asegurarEsquema(q,tx,ESQUEMA);
    assert.equal(ejecuciones,1,'no reejecutar SQL histórico');
    assert.equal((await q("SELECT razon_social FROM terceros WHERE empresa_id=$1 AND nit='TEST'",[e.id]))[0].razon_social,'Prueba');
    // Configuración ligera equivale a la previa y no consulta maestros.
    const ctx=await contexto(q,e.id);
    const llamadas:string[]=[];
    const ligero:Q=(s,p)=>{llamadas.push(s);return q(s,p);};
    const cfg=await configCorreoRobot(ligero,e.id);
    const remitentes=await remitentesAutorizados(ligero,e.id,cfg);
    const esperado=await remitentesAutorizados(q,e.id,ctx.cfg);
    assert.deepEqual(remitentes,esperado);
    assert.deepEqual(remitentes,['conta@ejemplo.test','compras@ejemplo.test','pagos@ejemplo.test','usuario@ejemplo.test']);
    assert.equal(cfg.CORREO_DIAS,ctx.cfg.CORREO_DIAS);
    assert.equal(cfg.CORREO_BUSQUEDA_EXTRA,ctx.cfg.CORREO_BUSQUEDA_EXTRA);
    assert.equal(llamadas.length,2);
    assert.ok(!llamadas.some(s=>/terceros|catalogo|centros_costo|plan_cuentas|distribuciones/i.test(s)));
    // Un correo permitido sigue marcando el mismo apartado y encolando el aviso.
    await q("INSERT INTO apartados(empresa_id,id_registro,area,periodo,codigo,moneda,total_ves,total_usd) VALUES($1,'FEB-2612-0001','FIJOS','DIC.26','TEST','USD',1200,100)",[e.id]);
    await q("INSERT INTO config(empresa_id,clave,valor) VALUES($1,'CORREOS_CARGADOR','cuadre@ejemplo.test')", [e.id]);
    const m={id:'GMAIL1',de:'Pagos <pagos@ejemplo.test>',asunto:'Pago FEB-2612-0001',cuerpo:'',fecha:'2026-12-21T15:00:00Z'};
    const salida=await pg.transaction(async t=>procesarCorreos(async (s,p=[]) => (await t.query(s,p as any[])).rows as any[],e.id,[m]));
    assert.equal(salida.marcados.length,1);
    assert.equal(salida.liberados,0);
    const [ap]=await q("SELECT liberar,total_ves,total_usd FROM apartados WHERE id_registro='FEB-2612-0001'");
    assert.equal(ap.liberar,true);assert.equal(Number(ap.total_ves),1200);assert.equal(Number(ap.total_usd),100);
    assert.equal((await q('SELECT count(*)::int AS n FROM correos_salida WHERE empresa_id=$1',[e.id]))[0].n,1);
    const rep=await pg.transaction(async t=>procesarCorreos(async (s,p=[]) => (await t.query(s,p as any[])).rows as any[],e.id,[m]));
    assert.equal(rep.marcados.length,0);
    assert.equal((await q('SELECT count(*)::int AS n FROM correos_salida WHERE empresa_id=$1',[e.id]))[0].n,1);
    // Simular una base V61.3 sin marcador, ya con datos: no pierde filas válidas.
    await q('DROP TABLE apartados_schema_version');
    const previo=await q('SELECT * FROM apartados ORDER BY id');
    await asegurarEsquema(q,tx,ESQUEMA);
    assert.deepEqual(await q('SELECT * FROM apartados ORDER BY id'),previo);
    assert.equal(ejecuciones,2);
    await asegurarEsquema(q,tx,ESQUEMA);
    assert.equal(ejecuciones,2);
    // Una versión superior no se degrada.
    await q('UPDATE apartados_schema_version SET version=62 WHERE id=1');
    await asegurarEsquema(q,tx,ESQUEMA);
    assert.equal((await q('SELECT version FROM apartados_schema_version'))[0].version,62);
    assert.equal(ejecuciones,2);
    console.log('OK: instalación única, rollback ante fallo, datos existentes, marcador V62, remitentes idénticos mediante solo 2 consultas.');
  } finally { await pg.close(); }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
