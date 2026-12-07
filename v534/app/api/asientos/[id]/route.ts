/** Descarga del cargador SFL (.xlsx) de un asiento. Lo pueden bajar Contabilidad, el área (liberaciones) o el robot. */
import { db } from '@/lib/db';
import { usuarioActual } from '@/lib/auth';
import { esRobot } from '@/lib/robot';
import * as S from '@/lib/servicio';
import { cargadorXlsx, nombreCargador } from '@/lib/sfl';

export const runtime = 'nodejs';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const id = parseInt((await ctx.params).id, 10);
    const d = await db();
    const { asiento, lineas } = await S.lineasAsiento(d.q, id);
    if (!esRobot(req)) {
      const email = await usuarioActual();
      const a = await S.acceso(d.q, asiento.empresa_id, email);
      if (!a.conta && !(asiento.tipo === 'LIBERACION' && a.areas.length)) return new Response('Sin acceso a este cargador.', { status: 403 });
    }
    const buf = await cargadorXlsx(asiento, lineas);
    const nombre = nombreCargador({ numero: asiento.numero, tipo: asiento.tipo, periodo: asiento.periodo, empresa: asiento.empresa });
    return new Response(new Uint8Array(buf), { headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nombre}"`, 'Cache-Control': 'no-store' } });
  } catch (e: any) {
    return new Response(e?.message || 'Error', { status: 400 });
  }
}
