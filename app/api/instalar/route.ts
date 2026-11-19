/** Crea las tablas en la base (se puede repetir: solo crea lo que falte). Solo administradores. */
import { db, esquema } from '@/lib/db';
import { usuarioActual } from '@/lib/auth';
import * as S from '@/lib/servicio';

export const runtime = 'nodejs';

export async function POST() {
  try {
    const email = await usuarioActual();
    const d = await db();
    if (!(await S.esAdministrador(d.q, email))) throw new Error('Solo un administrador puede instalar la base.');
    await d.script(esquema());
    return Response.json({ ok: true });
  } catch (e: any) {
    return Response.json({ ok: false, error: e?.message || String(e) });
  }
}
