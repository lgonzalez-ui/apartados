/** Cargador dinámico de SFL (.xlsx): hoja "Asiento" (encabezado) y hoja "CARGADO" (líneas). */
import { num } from './util';

export const SFL_LINEAS = ['Asiento', 'Consecutivo', 'Nit', 'Centro De Costo', 'Cuenta Contable', 'Fuente', 'Referencia', 'Débito Local', 'Débito Dólar', 'Crédito Local', 'Crédito Dólar'];
export const SFL_ENCABEZADO = ['Asiento', 'Paquete', 'Tipo Asiento', 'Fecha', 'Contabilidad'];

export function nombreCargador(a: { numero: string; tipo: string; periodo: string; empresa: string }) {
  return `cargador_dinamico_${a.numero}_${a.tipo}_${a.periodo}_${a.empresa}.xlsx`.replace(/\s+/g, '_');
}

export async function cargadorXlsx(asiento: any, lineas: any[]): Promise<Buffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const a = wb.addWorksheet('Asiento');
  a.addRow(SFL_ENCABEZADO);
  const f = new Date(asiento.fecha);
  const fecha = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate()));
  a.addRow([asiento.numero, asiento.paquete || 'CG', asiento.tipo_asiento || 'CG', fecha, asiento.contabilidad || 'A']);
  a.getCell('D2').numFmt = 'mm-dd-yy';
  a.getRow(1).font = { bold: true };
  const c = wb.addWorksheet('CARGADO');
  c.addRow(SFL_LINEAS);
  c.getRow(1).font = { bold: true };
  // Del lado que se usa (débito o crédito) van las dos monedas, con 0 en la que falte; el otro lado queda en blanco.
  const lado = (ves: unknown, usd: unknown) => (num(ves) || num(usd) ? [num(ves), num(usd)] : [null, null]);
  lineas.forEach(l => c.addRow([asiento.numero, l.consecutivo, l.nit, l.cc, l.cuenta, l.fuente, l.referencia, ...lado(l.d_ves, l.d_usd), ...lado(l.c_ves, l.c_usd)]));
  for (let col = 8; col <= 11; col++) c.getColumn(col).numFmt = '#,##0.00';
  [14, 12, 14, 16, 18, 18, 48, 16, 14, 16, 14].forEach((w, i) => { c.getColumn(i + 1).width = w; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
