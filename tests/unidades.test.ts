import assert from 'node:assert/strict';
import { permisoUnidad, exigirAdminUnidad, guardarAcceso } from '../lib/unidades';
import { acceso, misEmpresas } from '../lib/servicio';
import type { Q } from '../lib/db';
const empresas = [{id:1,codigo:'FEBECA',unidad:'MAYOREO',preparada:true,activo:true},{id:2,codigo:'COFERSA',unidad:'COFERSA',preparada:false,activo:true},{id:3,codigo:'MUNDIAL DE PARTES',unidad:'MUNDIAL',preparada:false,activo:true}];
const roles = new Map<string,string>();
const q: Q = async (sql,p=[])=>{
  if(sql.includes('FROM administradores')) return p[0]==='global@test.com'?[{}]:[];
  if(sql.includes('SELECT unidad, preparada, activo')) return empresas.filter(e=>e.id===p[0]);
  if(sql.includes('FROM accesos_unidad')) return roles.has(p.join('|'))?[{rol:roles.get(p.join('|'))}]:[];
  if(sql.includes('INSERT INTO accesos_unidad')) {roles.set(p.slice(0,2).join('|'),String(p[2]));return [];}
  if(sql.includes('INSERT INTO bitacora')) return [];
  if(sql.includes('FROM empresas WHERE activo')) return empresas;
  if(sql.includes('CORREOS_CONTABILIDAD')) return [{valor:'legacy@test.com'}];
  if(sql.includes('FROM responsables')) return [{area:'FIJOS',usuarios:'oper@test.com',correos:''}];
  if(sql.includes('FROM catalogo')) return [{area:'FIJOS'}];
  if(sql.includes('AREAS_OCULTAS')) return [];
  throw Error('Consulta inesperada: '+sql);
};
async function main(){
  assert.equal((await acceso(q,1,'legacy@test.com')).conta,true);
  assert.equal((await acceso(q,2,'legacy@test.com')).conta,false);
  assert.deepEqual((await misEmpresas(q,'legacy@test.com')).map(e=>e.empresa),['FEBECA']);
  assert.equal((await misEmpresas(q,'global@test.com')).length,3);
  await guardarAcceso(q,'global@test.com','multi@test.com','COFERSA','ADMIN');
  await guardarAcceso(q,'global@test.com','multi@test.com','MUNDIAL','CONTABILIDAD');
  assert.equal((await misEmpresas(q,'multi@test.com')).length,2);
  assert.equal((await acceso(q,2,'multi@test.com')).preparada,false);
  await exigirAdminUnidad(q,2,'multi@test.com');
  await assert.rejects(exigirAdminUnidad(q,3,'multi@test.com'));
  await assert.rejects(exigirAdminUnidad(q,1,'multi@test.com'));
  await guardarAcceso(q,'global@test.com','legacy@test.com','MAYOREO','DENEGADO');
  assert.equal((await misEmpresas(q,'legacy@test.com')).length,0);
  await guardarAcceso(q,'global@test.com','oper@test.com','COFERSA','OPERATIVO');
  assert.equal((await acceso(q,2,'oper@test.com')).conta,false);
  assert.ok((await acceso(q,2,'oper@test.com')).areas.includes('FIJOS'));
  await assert.rejects(guardarAcceso(q,'global@test.com','oper@test.com','COFERSA','CORPORATIVO'));
  assert.equal((await permisoUnidad(q,99,'global@test.com')).rol,'DENEGADO');
  console.log('V58: 14 comprobaciones de permisos correctas (consultas simuladas).');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
