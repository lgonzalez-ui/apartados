/** ¿Es administrador de la aplicación? (variable ADMINISTRADORES de Vercel o tabla administradores) */
import type { Q } from './db';
import { listaCorreos } from './util';

export const adminsFijos = () => listaCorreos(process.env.ADMINISTRADORES);

export async function esAdministrador(q: Q, email: string): Promise<boolean> {
  email = String(email || '').toLowerCase();
  if (!email) return false;
  if (adminsFijos().indexOf(email) >= 0) return true;
  try { return (await q('SELECT 1 FROM administradores WHERE email = $1', [email])).length > 0; } catch { return false; }
}
