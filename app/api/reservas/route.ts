import { NextRequest, NextResponse } from 'next/server';
import { gunzipSync } from 'node:zlib';
import { usuarioActual } from '@/lib/auth';
import { db } from '@/lib/db';
import { acceso, empresaPorCodigo, exigirConta } from '@/lib/servicio';
import { calcularReservas, infoReservas, type Matrix } from '@/lib/reservas';

export const runtime = 'nodejs';
export const maxDuration = 60;

async function contextoUsuario(empresa: string) {
  const email = await usuarioActual();
  const d = await db();
  const e = await empresaPorCodigo(d.q, empresa);
  const a = await acceso(d.q, e.id, email);
  exigirConta(a);
  return { d, e, email };
}

export async function GET(req: NextRequest) {
  try {
    const empresa = String(req.nextUrl.searchParams.get('empresa') || '').toUpperCase();
    if (!empresa) throw new Error('Seleccione una filial.');
    const { d, e } = await contextoUsuario(empresa);
    return NextResponse.json({ ok: true, r: await infoReservas(d.q, e.id) });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || String(err) }, { status: 400 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const raw = Buffer.from(await req.arrayBuffer());
    const bodyText = req.headers.get('content-type') === 'application/gzip' ? gunzipSync(raw).toString('utf8') : raw.toString('utf8');
    const body = JSON.parse(bodyText);
    const empresa = String(body.empresa || '').toUpperCase();
    if (!empresa) throw new Error('Seleccione una filial.');
    const { d, e } = await contextoUsuario(empresa);
    const resultado = await calcularReservas(d.q, e.id, {
      balance: (body.balance || []) as Matrix,
      mayor714: (body.mayor714 || []) as Matrix,
      mayor713: body.mayor713 ? body.mayor713 as Matrix : null,
      fecha: String(body.fecha || ''),
      asiento: String(body.asiento || 'CG000000'),
      moneda: body.moneda === 'USD' || body.moneda === 'VES' ? body.moneda : 'AMBAS',
      ejercicio: String(body.ejercicio || '')
    });

    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const wsA = wb.addWorksheet('Asiento');
    wsA.addRow(['Asiento', 'Paquete', 'Tipo Asiento', 'Fecha', 'Contabilidad']);
    wsA.addRow([resultado.asiento, 'CG', 'CG', new Date(`${resultado.fecha}T00:00:00Z`), 'A']);
    wsA.getCell('D2').numFmt = 'mm-dd-yy';
    wsA.getRow(1).font = { bold: true };
    const wsN = wb.addWorksheet('ND');
    wsN.addRow(['Asiento', 'Consecutivo', 'Nit', 'Centro De Costo', 'Cuenta Contable', 'Fuente', 'Referencia', 'Débito Local', 'Débito Dólar', 'Crédito Local', 'Crédito Dólar']);
    wsN.getRow(1).font = { bold: true };
    resultado.lineas.forEach((l: any) => wsN.addRow([resultado.asiento, l.consecutivo, l.nit, l.cc, l.cuenta, 'APARTADO RESERVA', l.referencia, l.debV || null, l.debU || null, l.creV || null, l.creU || null]));
    [14, 12, 14, 18, 20, 22, 42, 16, 16, 16, 16].forEach((w, i) => wsN.getColumn(i + 1).width = w);
    for (let c = 8; c <= 11; c++) wsN.getColumn(c).numFmt = '#,##0.00';
    const loader = Buffer.from(await wb.xlsx.writeBuffer()).toString('base64');

    const wr = new ExcelJS.Workbook();
    const f = wr.addWorksheet('RESERVAS FIJAS');
    f.addRow(['Reserva', 'Provisión Bs', 'Provisión USD', 'Contabilizado Bs', 'Contabilizado USD', 'Variación Bs', 'Variación USD']);
    resultado.reservasFijas.forEach((x: any) => f.addRow([x.nombre, x.provisionV, x.provisionU, x.contabilizadoV, x.contabilizadoU, x.deltaV, x.deltaU]));
    const p = wr.addWorksheet('BASE PRUDENCIAL');
    p.addRow(['Centro de costo', 'Colaboradores', 'Distribución %', 'Provisión Bs', 'Provisión USD', 'Acumulado Bs', 'Acumulado USD', 'Apartado/Liberación Bs', 'Apartado/Liberación USD']);
    p.addRow(['Base prudencial', '', '', resultado.prudBase.ves, resultado.prudBase.usd, '', '', '', '']);
    resultado.prudencial.forEach((x: any) => p.addRow([x.cc, x.colaboradores, x.pct, x.provisionV, x.provisionU, x.acumuladoV, x.acumuladoU, x.deltaV, x.deltaU]));
    [34, 18, 18, 20, 20, 20, 20, 24, 24].forEach((w, i) => p.getColumn(i + 1).width = w);
    [18, 18, 18, 20, 20, 20, 20].forEach((w, i) => f.getColumn(i + 1).width = w);
    const report = Buffer.from(await wr.xlsx.writeBuffer()).toString('base64');

    return NextResponse.json({ ok: true, r: { ...resultado, loader, report } });
  } catch (err: any) {
    console.error('[reservas]', err);
    return NextResponse.json({ ok: false, error: err?.message || String(err) }, { status: 400 });
  }
}
