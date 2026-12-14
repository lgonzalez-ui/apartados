/** Descarga del reporte de cuadre: /api/reportes/cuadre?casas=FEBECA,BEVAL (solo Contabilidad de cada casa). */
import { db } from '@/lib/db';
import { usuarioActual } from '@/lib/auth';
import * as S from '@/lib/servicio';
import { reporteCuadre } from '@/lib/reportes';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    const email = await usuarioActual();
    const d = await db();
    const pedidas = (new URL(req.url).searchParams.get('casas') || '').split(',').map(x => x.trim()).filter(Boolean);
    if (!pedidas.length) return new Response('Indique las casas.', { status: 400 });
    const ids: number[] = [];
    let unidad: string | undefined;
    for (const c of pedidas) {
      const e = await S.empresaPorCodigo(d.q, c);
      const a = await S.acceso(d.q,e.id,email);
      if (!a.conta || a.preparada === false) return new Response('El reporte de cuadre es solo para Contabilidad (' + e.codigo + ').', { status: 403 });
      if (unidad && unidad !== a.unidad) return new Response('Seleccione casas de una sola unidad.', {status:400});
      unidad = a.unidad; ids.push(e.id);
    }
    const { buf, nombre } = await reporteCuadre(d.q, ids, email);
    return new Response(new Uint8Array(buf), { headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nombre}"`, 'Cache-Control': 'no-store' } });
  } catch (e: any) {
    return new Response(e?.message || 'Error', { status: 400 });
  }
}
