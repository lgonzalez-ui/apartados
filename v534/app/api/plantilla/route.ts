/** Descarga la plantilla de datos: /api/plantilla (en blanco, casa nueva) o /api/plantilla?casa=FEBECA (con sus datos actuales). */
import { db } from '@/lib/db';
import { usuarioActual } from '@/lib/auth';
import * as S from '@/lib/servicio';
import { plantillaCasa, plantillaNuevos } from '@/lib/plantilla';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    const email = await usuarioActual();
    const d = await db();
    const casa = (new URL(req.url).searchParams.get('casa') || '').trim().toUpperCase();
    let id: number | null = null;
    if (casa) {
      const e = await S.empresaPorCodigo(d.q, casa);
      if (!(await S.acceso(d.q, e.id, email)).conta) return new Response('Solo Contabilidad de ' + e.codigo + ' puede descargar sus datos.', { status: 403 });
      id = e.id;
    } else {
      const misCasas = (await S.misEmpresas(d.q, email)).filter((x: any) => x.conta);
      if (!misCasas.length && !(await S.esAdministrador(d.q, email))) return new Response('Solo Contabilidad puede descargar la plantilla.', { status: 403 });
    }
    const nuevos = new URL(req.url).searchParams.get('tipo') === 'nuevos';
    if (nuevos && !id) return new Response('Indique la casa.', { status: 400 });
    const { buf, nombre } = nuevos ? await plantillaNuevos(d.q, id as number, casa) : await plantillaCasa(d.q, id, casa);
    return new Response(new Uint8Array(buf), { headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nombre}"`, 'Cache-Control': 'no-store' } });
  } catch (e: any) { return new Response(e?.message || 'Error', { status: 400 }); }
}
