/** Importa el libro de una casa (.xlsx descargado de Google Sheets). Solo administradores o Contabilidad de esa casa. */
import { db } from '@/lib/db';
import { usuarioActual } from '@/lib/auth';
import { importarLibro, leerXlsx, empresaLibro } from '@/lib/importar';
import * as S from '@/lib/servicio';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const email = await usuarioActual();
    const form = await req.formData();
    const f = form.get('archivo');
    if (!f || typeof f === 'string') throw new Error('Adjunte el archivo .xlsx del libro.');
    const movimientos = form.get('movimientos') === 'si', agregar = form.get('modo') === 'agregar';
    const libro = await leerXlsx(await (f as File).arrayBuffer());
    const d = await db();
    const empresa = empresaLibro(libro);
    const destino = String(form.get('destino') || '').trim().toUpperCase();
    if (destino && destino !== empresa) throw new Error('La empresa del archivo no coincide con el destino seleccionado.');
    if (!empresa) throw new Error('El archivo no tiene la hoja CONFIG con la EMPRESA.');
    const [e] = await d.q('SELECT id FROM empresas WHERE codigo = $1', [empresa]);
    if (!(await S.esAdministrador(d.q, email))) {
      if (!e) throw new Error('Solo un administrador puede registrar una casa nueva.');
      const a = await S.acceso(d.q, e.id, email);
      S.exigirConta(a);
    }
    const r = await d.tx(q => importarLibro(q, libro, { movimientos: movimientos && !agregar, agregar, usuario: email }));
    return Response.json({ ok: true, r });
  } catch (e: any) {
    return Response.json({ ok: false, error: e?.message || String(e) });
  }
}
