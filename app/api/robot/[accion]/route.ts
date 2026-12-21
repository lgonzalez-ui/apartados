/**
 * API del robot de Apps Script (Robot.gs). Todas piden "Authorization: Bearer <ROBOT_TOKEN>".
 *   GET  /api/robot/salida       correos pendientes por enviar (con los asientos a adjuntar)
 *   POST /api/robot/salida       { id, error? } marca un correo como enviado (o con error)
 *   GET  /api/robot/remitentes   remitentes autorizados (para la búsqueda en Gmail)
 *   POST /api/robot/correo       { mensajes: [{ id, de, asunto, cuerpo, fecha }] } marca ☑ los ID Registro que aparezcan
 *   POST /api/robot/diario       preparar el mes, liberar nómina el día que toca y recordatorios
 */
import { db } from '@/lib/db';
import { esRobot } from '@/lib/robot';
import * as S from '@/lib/servicio';
import { nombreCargador } from '@/lib/sfl';
import { num } from '@/lib/util';

export const runtime = 'nodejs';
export const maxDuration = 300;

const no = () => Response.json({ ok: false, error: 'No autorizado' }, { status: 401 });

export async function GET(req: Request, ctx: { params: Promise<{ accion: string }> }) {
  if (!esRobot(req)) return no();
  const accion = (await ctx.params).accion;
  if (!['salida','remitentes'].includes(accion)) return Response.json({ ok: false, error: 'Acción desconocida' }, { status: 404 });
  const d = await db();
  if (accion === 'salida') {
    const filas = await d.q('SELECT c.*, e.codigo AS empresa FROM correos_salida c LEFT JOIN empresas e ON e.id = c.empresa_id WHERE enviado_en IS NULL AND error = \'\' ORDER BY id LIMIT 20');
    const out = [];
    for (const c of filas) {
      const ids: number[] = (c.asiento_ids || []).map((x: unknown) => num(x));
      const adj = ids.length ? await d.q('SELECT s.id, s.numero, s.tipo, s.periodo, e.codigo AS empresa FROM asientos s JOIN empresas e ON e.id = s.empresa_id WHERE s.id = ANY($1)', [ids]) : [];
      const extra = typeof c.adjuntos_json === 'string' ? JSON.parse(c.adjuntos_json) : (c.adjuntos_json || []);
      out.push({ id: c.id, para: c.para, asunto: c.asunto, html: c.html, empresa: c.empresa,
        adjuntos: adj.map(a => ({ asiento: a.id, nombre: nombreCargador({ numero: a.numero, tipo: a.tipo, periodo: a.periodo, empresa: a.empresa }) })),
        adjuntosExtra: extra });
    }
    return Response.json({ ok: true, correos: out });
  }
  if (accion === 'remitentes') {
    const es = await d.q('SELECT id, codigo, prefijo FROM empresas WHERE activo AND preparada ORDER BY id');
    const out = [];
    for (const e of es) {
      const cfg = await S.configCorreoRobot(d.q, e.id);
      out.push({ empresa: e.codigo, prefijo: e.prefijo, remitentes: await S.remitentesAutorizados(d.q, e.id, cfg), dias: num(cfg.CORREO_DIAS) || 30, busquedaExtra: cfg.CORREO_BUSQUEDA_EXTRA || '' });
    }
    return Response.json({ ok: true, empresas: out });
  }
  return Response.json({ ok: false, error: 'Acción desconocida' }, { status: 404 });
}

export async function POST(req: Request, ctx: { params: Promise<{ accion: string }> }) {
  if (!esRobot(req)) return no();
  const accion = (await ctx.params).accion;
  const body = await req.json().catch(() => ({}));
  if (!['salida','correo','diario'].includes(accion)) return Response.json({ ok: false, error: 'Acción desconocida' }, { status: 404 });
  if (accion === 'correo' && Array.isArray(body.mensajes) && !body.mensajes.length) return Response.json({ ok: true, revisados: 0, resultado: {} });
  try {
    const d = await db();
    if (accion === 'salida') {
      await d.q('UPDATE correos_salida SET enviado_en = CASE WHEN $2 = \'\' THEN now() ELSE NULL END, error = $2, gmail_message_id = CASE WHEN $3 <> \'\' THEN $3 ELSE gmail_message_id END WHERE id = $1', [body.id, String(body.error || ''), String(body.messageId || '')]);
      return Response.json({ ok: true });
    }
    if (accion === 'correo') {
      const mensajes = (body.mensajes || []) as { id: string; de: string; asunto: string; cuerpo: string; fecha: string }[];
      const vistos = new Set((await d.q('SELECT mensaje_id FROM correos_revisados WHERE mensaje_id = ANY($1)', [mensajes.map(m => String(m.id))])).map(r => r.mensaje_id));
      const nuevos = mensajes.filter(m => !vistos.has(String(m.id)));
      if (!nuevos.length) return Response.json({ ok: true, revisados: 0, resultado: {} });
      const res: Record<string, unknown> = {};
      for (const e of await d.q('SELECT id, codigo FROM empresas WHERE activo AND preparada ORDER BY id')) {
        res[e.codigo] = await d.tx(q => S.procesarCorreos(q, e.id, nuevos));
      }
      for (const m of nuevos) await d.q('INSERT INTO correos_revisados (mensaje_id) VALUES ($1) ON CONFLICT DO NOTHING', [String(m.id)]);
      return Response.json({ ok: true, revisados: nuevos.length, resultado: res });
    }
    if (accion === 'diario') {
      const url = process.env.NEXTAUTH_URL || '';
      const res: Record<string, unknown> = {};
      for (const e of await d.q('SELECT id, codigo FROM empresas WHERE activo AND preparada ORDER BY id')) {
        const r: Record<string, unknown> = {};
        try { r.preparar = await d.tx(q => S.prepararMes(q, e.id, 'robot')); } catch (x: any) { r.preparar = 'Error: ' + x.message; }
        try { r.nomina = await d.tx(q => S.liberarNomina(q, e.id, 'robot', false)); } catch (x: any) { r.nomina = 'Error: ' + x.message; await S.bitacora(d.q, e.id, 'robot', 'LIBERACION AUTOMATICA', 'Error: ' + x.message); }
        try { r.recordatorios = await d.tx(q => S.recordatorios(q, e.id, !!body.forzar, url)); } catch (x: any) { r.recordatorios = 'Error: ' + x.message; }
        try { r.provisionSemanal = await d.tx(async q => (await import('@/lib/provision')).correoSemanal(q, e.id, url)); } catch (x: any) { r.provisionSemanal = 'Error: ' + x.message; }
        try { r.amortizacionSemanal = await d.tx(async q => (await import('@/lib/amortizaciones')).correoAmortizacionSemanal(q,e.id,url)); } catch (x:any) { r.amortizacionSemanal = 'Error: '+x.message; }
        res[e.codigo] = r;
      }
      return Response.json({ ok: true, resultado: res });
    }
    return Response.json({ ok: false, error: 'Acción desconocida' }, { status: 404 });
  } catch (e: any) {
    return Response.json({ ok: false, error: e?.message || String(e) }, { status: 500 });
  }
}
