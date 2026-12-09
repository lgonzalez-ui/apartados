import type { Q } from './db';
import { esAdministrador } from './admins';
export const UNIDADES = ['MAYOREO','MUNDIAL','COFERSA'];
export async function permisoUnidad(q: Q, id: number, email: string) {
  const [e] = await q('SELECT unidad, preparada, activo FROM empresas WHERE id=$1', [id]);
  if (!e || !e.activo) return { unidad: '', preparada: false, rol: 'DENEGADO' };
  if (await esAdministrador(q,email)) return { ...e, rol: 'CORPORATIVO' };
  const [p] = await q('SELECT rol FROM accesos_unidad WHERE email=$1 AND unidad=$2', [email.toLowerCase(),e.unidad]);
  return { ...e, rol: p?.rol || (e.unidad === 'MAYOREO' ? 'LEGADO' : 'DENEGADO') };
}
export async function exigirAdminUnidad(q: Q,id: number,email: string) {
  const p = await permisoUnidad(q,id,email);
  if (!['ADMIN','CORPORATIVO'].includes(p.rol)) throw new Error('Solo administradores de esta unidad.');
}
export async function guardarAcceso(q: Q, quien: string, correo: unknown, unidad: unknown, rol: unknown) {
  const email=String(correo||'').trim().toLowerCase(), u=String(unidad), r=String(rol);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !UNIDADES.includes(u) || !['ADMIN','CONTABILIDAD','OPERATIVO','DENEGADO'].includes(r)) throw new Error('Acceso inválido.');
  await q('INSERT INTO accesos_unidad(email,unidad,rol,actualizado_por) VALUES($1,$2,$3,$4) ON CONFLICT(email,unidad) DO UPDATE SET rol=EXCLUDED.rol, actualizado_por=EXCLUDED.actualizado_por, actualizado_en=now()', [email,u,r,quien]);
  await q('INSERT INTO bitacora(empresa_id,usuario,accion,detalle) VALUES(NULL,$1,$2,$3)',[quien,'ACCESO UNIDAD',email+' '+u+' '+r]);
  return true;
}
