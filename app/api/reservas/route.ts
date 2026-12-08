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
      ejercicio: String(body.ejercicio || ''),
      tasaApartados: Number(body.tasaApartados)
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
    resultado.lineas.forEach((l: any) => wsN.addRow([resultado.asiento, l.consecutivo, l.nit, l.cc, l.cuenta, l.fuente || 'APARTADO RESERVA', l.referencia, l.debV || null, l.debU || null, l.creV || null, l.creU || null]));
    [14, 12, 14, 18, 20, 22, 42, 16, 16, 16, 16].forEach((w, i) => wsN.getColumn(i + 1).width = w);
    for (let c = 8; c <= 11; c++) wsN.getColumn(c).numFmt = '#,##0.00';
    const loader = Buffer.from(await wb.xlsx.writeBuffer()).toString('base64');

    const wr = new ExcelJS.Workbook();
    wr.creator = 'Centro de Control de Apartados y Liberaciones';
    wr.subject = 'Reporte de reservas e impuestos semanales';
    wr.created = new Date();
    // Identidad corporativa por filial: mismos colores definidos en MARCAS del portal.
    const brand = ({
      FEBECA: { main: 'FF009EE3', dark: 'FF006591', soft: 'FFF0F9FD', border: 'FFBFE7F8', ink: 'FFFFFFFF' },
      BEVAL:  { main: 'FFCCDB2A', dark: 'FF5B640F', soft: 'FFF8FBE6', border: 'FFE5F095', ink: 'FF172000' },
      SILLACA:{ main: 'FFE5007D', dark: 'FF940051', soft: 'FFFDF0F7', border: 'FFF9BCD9', ink: 'FFFFFFFF' },
      PRISMA: { main: 'FFC6C6C6', dark: 'FF4A4A4A', soft: 'FFF9FAFB', border: 'FFE2E2E2', ink: 'FF202A34' }
    } as Record<string, {main:string;dark:string;soft:string;border:string;ink:string}>)[resultado.empresa.toUpperCase()] || { main: 'FF24445C', dark: 'FF24445C', soft: 'FFEAF0F5', border: 'FFD5DCE3', ink: 'FFFFFFFF' };
    const titleStyle = { font: { name: 'Arial', size: 12, bold: true, color: { argb: brand.ink } }, fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: brand.main } }, alignment: { horizontal: 'center', vertical: 'middle' as const } };
    const subtitleStyle = { font: { name: 'Arial', size: 10, bold: true, color: { argb: brand.dark } }, fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: brand.soft } }, alignment: { horizontal: 'center', vertical: 'middle' as const } };
    const cellBorder = { top: { style: 'thin' as const, color: { argb: brand.border } }, bottom: { style: 'thin' as const, color: { argb: brand.border } }, left: { style: 'thin' as const, color: { argb: brand.border } }, right: { style: 'thin' as const, color: { argb: brand.border } } };
    const headerStyle = { font: { name: 'Arial', size: 9, bold: true, color: { argb: brand.ink } }, fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: brand.main } }, alignment: { horizontal: 'center', vertical: 'middle' as const, wrapText: true }, border: cellBorder };
    const totalStyle = { font: { name: 'Arial', size: 9, bold: true, color: { argb: brand.dark } }, fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: brand.soft } }, border: cellBorder };
    const prepareSheet = (ws: any, title: string, widths: number[]) => {
      ws.mergeCells(1, 1, 1, widths.length); ws.getCell(1, 1).value = `${resultado.empresa}, C.A.`; ws.getCell(1, 1).style = titleStyle;
      ws.mergeCells(2, 1, 2, widths.length); ws.getCell(2, 1).value = title; ws.getCell(2, 1).style = titleStyle;
      ws.mergeCells(3, 1, 3, widths.length); ws.getCell(3, 1).value = `EJERCICIO ${resultado.ejercicio || ''} · AL ${new Date(`${resultado.fecha}T00:00:00Z`).toLocaleDateString('es-VE', { timeZone: 'UTC', day: '2-digit', month: 'long', year: 'numeric' }).toUpperCase()}`; ws.getCell(3, 1).style = subtitleStyle;
      ws.getRow(1).height = 25; ws.getRow(2).height = 25; ws.getRow(3).height = 22;
      widths.forEach((w, i) => ws.getColumn(i + 1).width = w);
      ws.views = [{ state: 'frozen', ySplit: 5 }];
    };
    const styleHeader = (row: any) => { row.height = 30; row.eachCell({ includeEmpty: true }, (c: any) => c.style = headerStyle); };
    const styleTotalRow = (ws: any, row: any, columnCount: number) => {
      row.height = 22;
      for (let ci = 1; ci <= columnCount; ci++) {
        const c = row.getCell(ci);
        c.font = { name: 'Arial', size: 9, bold: true, color: { argb: brand.dark } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: brand.soft } };
        c.border = { ...cellBorder, top: { style: 'medium', color: { argb: brand.main } } };
        c.alignment = ci === 1 ? { horizontal: 'left', vertical: 'middle' } : { horizontal: 'right', vertical: 'middle' };
      }
    };
    const styleBody = (ws: any, from: number, to: number, numericFrom: number) => {
      for (let ri = from; ri <= to; ri++) {
        const row = ws.getRow(ri);
        row.eachCell({ includeEmpty: true }, (c: any, ci: number) => {
          c.font = { name: 'Arial', size: 9, color: { argb: 'FF202A34' } };
          c.border = cellBorder;
          if (ci >= numericFrom && typeof c.value === 'number') { c.numFmt = '#,##0.00;[Red](#,##0.00);-'; c.alignment = { horizontal: 'right' }; }
          if (ri % 2 === 0) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFCFD' } };
        });
      }
    };
    const esPrisma = /PRISMA/i.test(resultado.empresa);
    if (!esPrisma) {
    const f = wr.addWorksheet('RESERVAS FIJAS');
    prepareSheet(f, 'REPORTE DE RESERVAS FIJAS', [42, 23, 18, 19, 19, 19, 19]);
    const headersReservas = ['CONCEPTO', 'ALÍCUOTA', 'PROVISIÓN', 'CONTABILIZADO', 'ACUM. ANTERIOR', 'RESERVA (714.01)', 'ACUM. ACTUAL'];
    const addCurrencyBlock = (label: string, ventas: number, rows: any[]) => {
      const band = f.addRow([label]); f.mergeCells(band.number, 1, band.number, 7);
      band.getCell(1).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF202A34' } };
      band.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: brand.soft } };
      const sales = f.addRow(['VENTAS NETAS (BASE 100%)', null, ventas]);
      sales.height = 23;
      sales.eachCell((c: any) => {
        c.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF202A34' } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: brand.soft } };
        c.border = cellBorder;
        c.alignment = { vertical: 'middle' };
      });
      sales.getCell(3).numFmt = '#,##0.00;[Red](#,##0.00);-';
      // Espacio visual entre el importe de ventas y los encabezados del detalle.
      const spacer = f.addRow([]); spacer.height = 7;
      const header = f.addRow(headersReservas); styleHeader(header);
      const first = f.rowCount + 1;
      rows.forEach((x: any) => f.addRow([x.nombre, x.alicuota, x.provision, x.contabilizado, x.acumuladoAnterior, x.delta, x.acumuladoActual]));
      const total = f.addRow(['TOTALES', '', ...['provision','contabilizado','acumuladoAnterior','delta','acumuladoActual'].map(k => rows.reduce((a: number, x: any) => a + (Number(x[k]) || 0), 0))]);
      if (first <= f.rowCount) styleBody(f, first, f.rowCount, 3);
      styleTotalRow(f, total, 7);
      // Reaplicar formato numérico después del estilo de totales para evitar
      // que Excel herede formatos personalizados de porcentaje.
      for (let ci = 3; ci <= 7; ci++) total.getCell(ci).numFmt = '#,##0.00;[Red](#,##0.00);-';
      for (let ri = first; ri < f.rowCount; ri++) f.getCell(ri, 2).alignment = { horizontal: 'center' };
      f.addRow([]);
    };
    addCurrencyBlock('DETALLE EN BOLÍVARES', resultado.ventas.ves, resultado.reservasReporteBs || []);
    addCurrencyBlock('DETALLE EN DÓLARES', resultado.ventas.usd, resultado.reservasReporteUsd || []);
    f.getColumn(2).width = 24;
    f.getColumn(2).alignment = { horizontal: 'center' };
    f.getColumn(2).numFmt = '@';
    f.views = [{ state: 'frozen', ySplit: 5 }];

    const p = wr.addWorksheet('BASE PRUDENCIAL');
    prepareSheet(p, 'CÁLCULO DE RESERVA PRUDENCIAL', [52, 22, 22, 22]);
    p.addRow([]); p.addRow(['DESCRIPCIÓN', 'MONTO BS.', 'MONTO USD']); styleHeader(p.getRow(5));
    (resultado.prudencialDetalle || []).forEach((x: any) => {
      const row = p.addRow([x.descripcion, x.ves, x.usd]);
      if (x.total) styleTotalRow(p, row, 3);
    });
    const prudDetailEnd = p.rowCount;
    const distTitle = p.addRow([]); p.mergeCells(distTitle.number, 1, distTitle.number, 4);
    distTitle.getCell(1).value = 'DISTRIBUCIÓN POR DEPARTAMENTO';
    distTitle.getCell(1).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF202A34' } };
    distTitle.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: brand.soft } };
    p.addRow(['DEPARTAMENTO', 'DISTRIBUCIÓN %', 'MONTO BS.', 'MONTO USD']); styleHeader(p.getRow(p.rowCount));
    const distDataStart = p.rowCount + 1;
    resultado.prudencial.forEach((x: any) => p.addRow([x.cc, x.pct, x.deltaV, x.deltaU]));
    const distTotal = p.addRow(['TOTAL', resultado.prudencial.reduce((a: number,x: any)=>a+x.pct,0), resultado.prudencialTotal.ves, resultado.prudencialTotal.usd]);
    styleTotalRow(p, distTotal, 4);
    styleBody(p, 6, prudDetailEnd, 2);
    styleBody(p, distDataStart, p.rowCount, 2);
    for (let ri = 6; ri <= prudDetailEnd; ri++) {
      if ((resultado.prudencialDetalle || [])[ri - 6]?.total) {
        p.getRow(ri).eachCell((c: any) => c.style = totalStyle);
        p.getCell(ri, 2).numFmt = '#,##0.00;[Red](#,##0.00);-';
        p.getCell(ri, 3).numFmt = '#,##0.00;[Red](#,##0.00);-';
      }
    }
    styleTotalRow(p, p.getRow(p.rowCount), 4);
    p.getCell(p.rowCount, 2).numFmt = '0.00"%"';
    p.getCell(p.rowCount, 3).numFmt = '#,##0.00;[Red](#,##0.00);-';
    p.getCell(p.rowCount, 4).numFmt = '#,##0.00;[Red](#,##0.00);-';
    for (let ri = distDataStart; ri < p.rowCount; ri++) p.getCell(ri, 2).numFmt = '0.00"%"';

    } // PRISMA no genera hojas ni reportes de reservas.

    const al = wr.addWorksheet('APARTADOS LEGALES');
    prepareSheet(al, 'REPORTE DE APARTADOS LEGALES', [38, 20, 22, 22, 24]);
    al.addRow(['CONCEPTO', 'ALÍCUOTA', 'BASE / VENTAS USD', 'MONTO BS.', 'MONTO USD']); styleHeader(al.getRow(4));
    al.addRow([]); // separación entre encabezados y detalle
    const legal = resultado.apartadosLegales;
    const legalRows = [
      ['PATENTE', legal.patente.tasa / 100, legal.baseV, legal.patente.ves, legal.patente.usd],
      ['LOCTI', legal.locti.tasa / 100, legal.baseV, legal.locti.ves, legal.locti.usd],
      ['SERVICIOS PRESTADOS PRISMA', legal.servicios.tasa / 100, legal.servicios.ventasUsd, legal.servicios.ves, legal.servicios.usd]
    ];
    legalRows.forEach(row => al.addRow(row));
    styleBody(al, 6, al.rowCount, 3);
    for (let ri = 6; ri <= al.rowCount; ri++) {
      al.getCell(ri, 2).alignment = { horizontal: 'center', vertical: 'middle' };
      al.getCell(ri, 2).numFmt = '0.00%';
      for (let ci = 3; ci <= 5; ci++) al.getCell(ri, ci).numFmt = '#,##0.00;[Red](#,##0.00);-';
    }
    const legalTotal = al.addRow(['TOTALES', '', '', legal.patente.ves + legal.locti.ves + legal.servicios.ves, legal.patente.usd + legal.locti.usd + legal.servicios.usd]);
    styleTotalRow(al, legalTotal, 5);
    legalTotal.getCell(4).numFmt = '#,##0.00;[Red](#,##0.00);-'; legalTotal.getCell(5).numFmt = '#,##0.00;[Red](#,##0.00);-';
    al.addRow([]);
    const tasaRow = al.addRow(['TASA DE CONVERSIÓN PATENTE / LOCTI', legal.tasa]);
    tasaRow.height = 21; tasaRow.getCell(1).font = { name: 'Arial', size: 9, bold: true, color: { argb: brand.dark } }; tasaRow.getCell(2).numFmt = '#,##0.0000'; tasaRow.getCell(2).font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF202A34' } };
    const salesUsdRow = al.addRow(['VENTAS DEL MES USD', legal.servicios.ventasUsd]);
    salesUsdRow.height = 21; salesUsdRow.getCell(1).font = { name: 'Arial', size: 9, bold: true, color: { argb: brand.dark } }; salesUsdRow.getCell(2).numFmt = '#,##0.00;[Red](#,##0.00);-'; salesUsdRow.getCell(2).font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF202A34' } };

    const report = Buffer.from(await wr.xlsx.writeBuffer()).toString('base64');

    return NextResponse.json({ ok: true, r: { ...resultado, loader, report } });
  } catch (err: any) {
    console.error('[reservas]', err);
    return NextResponse.json({ ok: false, error: err?.message || String(err) }, { status: 400 });
  }
}
