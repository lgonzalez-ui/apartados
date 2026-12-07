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
    wr.creator = 'Centro de Control de Apartados y Liberaciones';
    wr.subject = 'Reporte de reservas y contingencias';
    wr.created = new Date();
    const titleStyle = { font: { name: 'Arial', size: 12, bold: true, color: { argb: 'FF344B63' } }, alignment: { horizontal: 'center', vertical: 'middle' as const } };
    const subtitleStyle = { font: { name: 'Arial', size: 10, bold: true, color: { argb: 'FF52677D' } }, alignment: { horizontal: 'center', vertical: 'middle' as const } };
    const headerStyle = { font: { name: 'Arial', size: 9, bold: true, color: { argb: 'FF52677D' } }, fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFDCE7F0' } }, alignment: { horizontal: 'center', vertical: 'middle' as const, wrapText: true }, border: { bottom: { style: 'thin' as const, color: { argb: 'FFD4DEE8' } } } };
    const totalStyle = { font: { name: 'Arial', size: 9, bold: true, color: { argb: 'FF344B63' } }, fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFE8EEF4' } }, border: { top: { style: 'thin' as const, color: { argb: 'FFCBD7E2' } } } };
    const prepareSheet = (ws: any, title: string, widths: number[]) => {
      ws.mergeCells(1, 1, 1, widths.length); ws.getCell(1, 1).value = `${resultado.empresa}, C.A.`; ws.getCell(1, 1).style = titleStyle;
      ws.mergeCells(2, 1, 2, widths.length); ws.getCell(2, 1).value = title; ws.getCell(2, 1).style = titleStyle;
      ws.mergeCells(3, 1, 3, widths.length); ws.getCell(3, 1).value = `EJERCICIO ${resultado.ejercicio || ''} · AL ${new Date(`${resultado.fecha}T00:00:00Z`).toLocaleDateString('es-VE', { timeZone: 'UTC', day: '2-digit', month: 'long', year: 'numeric' }).toUpperCase()}`; ws.getCell(3, 1).style = subtitleStyle;
      ws.getRow(1).height = 22; ws.getRow(2).height = 22; ws.getRow(3).height = 20;
      widths.forEach((w, i) => ws.getColumn(i + 1).width = w);
      ws.views = [{ state: 'frozen', ySplit: 5 }];
    };
    const styleHeader = (row: any) => { row.height = 34; row.eachCell((c: any) => c.style = headerStyle); };
    const styleBody = (ws: any, from: number, to: number, numericFrom: number) => {
      for (let ri = from; ri <= to; ri++) {
        const row = ws.getRow(ri);
        row.eachCell((c: any, ci: number) => {
          c.font = { name: 'Arial', size: 9, color: { argb: 'FF303B46' } };
          c.border = { bottom: { style: 'hair' as const, color: { argb: 'FFE5EAF0' } } };
          if (ci >= numericFrom && typeof c.value === 'number') { c.numFmt = '#,##0.00;[Red](#,##0.00);-'; c.alignment = { horizontal: 'right' }; }
          if (ri % 2 === 0) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFCFD' } };
        });
      }
    };
    const f = wr.addWorksheet('RESERVAS FIJAS');
    prepareSheet(f, 'REPORTE DE RESERVAS FIJAS', [42, 17, 17, 19, 19, 18, 18]);
    f.addRow([]); f.addRow(['Reserva', 'Provisión Bs', 'Provisión USD', 'Contabilizado Bs', 'Contabilizado USD', 'Acum. anterior Bs', 'Acum. anterior USD']);
    styleHeader(f.getRow(5));
    resultado.reservasFijas.forEach((x: any) => f.addRow([x.nombre, x.provisionV, x.provisionU, x.contabilizadoV, x.contabilizadoU, x.acumuladoAnteriorV, x.acumuladoAnteriorU]));
    const totalF = f.addRow(['TOTALES', ...['provisionV','provisionU','contabilizadoV','contabilizadoU','acumuladoAnteriorV','acumuladoAnteriorU'].map(k => resultado.reservasFijas.reduce((a: number, x: any) => a + (Number(x[k]) || 0), 0))]);
    totalF.eachCell((c: any) => c.style = totalStyle);
    f.addRow([]); f.addRow(['Concepto', 'Variación Bs', 'Variación USD', 'Acumulado actual Bs', 'Acumulado actual USD']); const variacionHeaderRow = f.rowCount; styleHeader(f.getRow(variacionHeaderRow));
    resultado.reservasFijas.forEach((x: any) => f.addRow([x.nombre, x.deltaV, x.deltaU, x.acumuladoActualV, x.acumuladoActualU]));
    styleBody(f, 6, f.rowCount, 2);
    f.getRow(5).eachCell((c: any) => c.style = headerStyle);
    f.getRow(variacionHeaderRow).eachCell((c: any) => c.style = headerStyle);
    totalF.eachCell((c: any) => c.style = totalStyle);

    const p = wr.addWorksheet('BASE PRUDENCIAL');
    prepareSheet(p, 'CÁLCULO DE RESERVA PRUDENCIAL', [48, 18, 18, 18, 18, 20, 20, 20, 20]);
    p.addRow([]); p.addRow(['Descripción', 'Monto Bs.', 'Monto USD']); styleHeader(p.getRow(5));
    (resultado.prudencialDetalle || []).forEach((x: any) => {
      const row = p.addRow([x.descripcion, x.ves, x.usd]);
      if (x.total) row.eachCell((c: any) => c.style = totalStyle);
    });
    const prudDetailEnd = 5 + (resultado.prudencialDetalle || []).length;
    const distTitle = p.addRow([]); p.mergeCells(distTitle.number, 1, distTitle.number, 9); distTitle.getCell(1).value = 'DISTRIBUCIÓN POR DEPARTAMENTO'; distTitle.getCell(1).font = { bold: true, color: { argb: 'FF344B63' } }; distTitle.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F7FA' } };
    p.addRow(['Centro de costo', 'Colaboradores', 'Distribución %', 'Provisión Bs', 'Provisión USD', 'Acum. anterior Bs', 'Acum. anterior USD', 'Reserva Bs', 'Reserva USD']); styleHeader(p.getRow(p.rowCount));
    const distDataStart = p.rowCount + 1;
    resultado.prudencial.forEach((x: any) => p.addRow([x.cc, x.colaboradores, x.pct, x.provisionV, x.provisionU, x.acumuladoV, x.acumuladoU, x.deltaV, x.deltaU]));
    const distTotal = p.addRow(['TOTAL', resultado.prudencial.reduce((a: number,x: any)=>a+x.colaboradores,0), resultado.prudencial.reduce((a: number,x: any)=>a+x.pct,0), resultado.prudBase.ves, resultado.prudBase.usd, resultado.prudencial.reduce((a: number,x: any)=>a+x.acumuladoV,0), resultado.prudencial.reduce((a: number,x: any)=>a+x.acumuladoU,0), resultado.prudencial.reduce((a: number,x: any)=>a+x.deltaV,0), resultado.prudencial.reduce((a: number,x: any)=>a+x.deltaU,0)]);
    distTotal.eachCell((c: any) => c.style = totalStyle);
    styleBody(p, 6, prudDetailEnd, 2);
    styleBody(p, distDataStart, p.rowCount, 2);
    for (let ri = 6; ri <= prudDetailEnd; ri++) { if ((resultado.prudencialDetalle || [])[ri - 6]?.total) p.getRow(ri).eachCell((c: any) => c.style = totalStyle); }
    p.getRow(p.rowCount).eachCell((c: any) => c.style = totalStyle);
    for (let ri = distDataStart; ri <= p.rowCount; ri++) p.getCell(ri, 3).numFmt = '0.00"%"';
    const report = Buffer.from(await wr.xlsx.writeBuffer()).toString('base64');

    return NextResponse.json({ ok: true, r: { ...resultado, loader, report } });
  } catch (err: any) {
    console.error('[reservas]', err);
    return NextResponse.json({ ok: false, error: err?.message || String(err) }, { status: 400 });
  }
}
