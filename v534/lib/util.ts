/** Utilidades comunes (las mismas reglas del script de Google Sheets). */

export const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
export const ZONA = 'America/Caracas';

/** Fecha y hora actuales en Caracas (como Date "local" para usar getFullYear/getMonth/getDate). */
export function ahoraCaracas(): Date {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    .formatToParts(new Date()).reduce((o, x) => { o[x.type] = x.value; return o; }, {} as Record<string, string>);
  return new Date(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
}
export function etiquetaFecha(d: Date): string { return MESES[d.getMonth()] + '.' + String(d.getFullYear()).slice(-2); }
/** '2026-11-01' → Date(2026, 10, 1) */
export function fechaISO(s: string): Date | null {
  const m = String(s || '').match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  return m ? new Date(+m[1], +m[2] - 1, m[3] ? +m[3] : 1) : null;
}
export function iso(d: Date): string { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

export function num(v: unknown): number {
  if (typeof v === 'number') return v;
  if (v === '' || v === null || v === undefined) return 0;
  let s = String(v).replace(/[\s$]/g, '');
  if (/,\d{1,4}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  const n = parseFloat(s); return isNaN(n) ? 0 : n;
}
/** Redondeo bancario (mitad al par), igual al del asiento: 43,53125 → 43,5312 */
export function redondear(v: number, d: number): number {
  const f = Math.pow(10, d), x = v * f, n = Math.floor(x), r = x - n;
  if (Math.abs(r - 0.5) < 1e-6) return (n % 2 === 0 ? n : n + 1) / f;
  return Math.round(x) / f;
}
export const suma = (a: number[]) => a.reduce((s, x) => s + x, 0);
export function esSi(v: unknown): boolean { const s = String(v ?? '').trim().toUpperCase(); return v === true || s === 'SI' || s === 'SÍ' || s === 'TRUE'; }
export function listaCorreos(v: unknown): string[] {
  return String(v || '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(x => x.indexOf('@') > 0);
}
export function prefijoEmpresa(emp: string): string { return String(emp || 'AP').toUpperCase().replace(/[^A-Z]/g, '').substring(0, 3) || 'AP'; }
export function fmtNum(v: number): string { return String(redondear(v, 4)); }
export function fmtEs(v: number): string { const p = String(redondear(v, 4)).split('.'); return p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (p[1] ? ',' + p[1] : ''); }
export function fmtMiles(v: number): string { const p = (Math.round(v * 100) / 100).toFixed(2).split('.'); return p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + p[1]; }   // como SFL: 1,234.56
export function plantilla(t: unknown, subs: Record<string, string>): string {
  return String(t ?? '').replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(subs, k) ? subs[k] : m));
}
export function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

/**
 * ¿El apartado es obligatorio en el mes? Columna "Obligatorio" del catálogo:
 *   SI · NO · MESES IMPARES · MESES PARES · o una lista "ENE, MAR, NOV" / "1, 3, 11"
 */
export function obligatorioEnMes(it: Record<string, any> | undefined, fecha: Date): boolean {
  const v = String(it?.['Obligatorio'] || '').trim().toUpperCase();
  if (v === 'SI' || v === 'SÍ') return true;
  if (!v || v === 'NO') return false;
  const m = fecha.getMonth() + 1;
  if (v.indexOf('IMPAR') >= 0) return m % 2 === 1;
  if (v.indexOf('PAR') >= 0) return m % 2 === 0;
  return v.split(/[,;\s]+/).some(x => {
    if (!x) return false;
    const n = parseInt(x, 10);
    return isNaN(n) ? MESES.indexOf(x.substring(0, 3)) === m - 1 : n === m;
  });
}
/** La PATENTE no se libera: se compensa con el pago en la cuenta de pasivo. «Liberación» = COMPENSA CON PAGO, o automático si el código dice PATENTE. */
/** Oficinas de una casa según los 2 primeros dígitos del centro de costo. Config OFICINAS = «01=Recuperación de gastos;99=Gastos propios». */
export function leerOficinas(v: unknown): { pre: string; nombre: string }[] {
  return String(v || '').split(/[;\n]/).map(x => x.trim()).filter(Boolean).map(x => { const [p, ...n] = x.split('='); return { pre: p.trim(), nombre: n.join('=').trim() || p.trim() }; }).filter(o => o.pre);
}
export function oficinaDe(cc: string, ofs: { pre: string; nombre: string }[]): string {
  const o = ofs.find(x => String(cc || '').startsWith(x.pre));
  return o ? o.pre + ' ' + o.nombre : (String(cc || '').slice(0, 2) || '—');
}
export function compensaConPago(it: Record<string, any> | undefined, codigo = ''): boolean {
  const l = String(it?.['Liberación'] || '').toUpperCase();
  return l.indexOf('COMPENS') >= 0 || /PATENTE/i.test(String(codigo || it?.['Código'] || ''));
}
export function liberacionAutomatica(it: Record<string, any> | undefined): boolean { return String(it?.['Liberación'] || '').toUpperCase().indexOf('AUTOM') >= 0; }

/** ¿Toca hoy? FIN = último día · FIN-2 = dos días antes · 25 = día 25 (separados por coma) */
export function tocaHoy(expr: unknown, d: Date): boolean {
  const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return String(expr || '').toUpperCase().split(/[,;]+/).some(x => {
    x = x.replace(/\s+/g, '');
    if (!x) return false;
    const m = x.match(/^FIN(?:-(\d+))?$/);
    const dia = m ? ultimo - (m[1] ? parseInt(m[1], 10) : 0) : parseInt(x, 10);
    if (!(dia > 0)) return false;
    return d.getDate() === Math.min(dia, ultimo);
  });
}

export function siguienteNumero(s: string): string {
  const m = String(s).match(/^(.*?)(\d+)$/);
  if (!m) throw new Error('El número de asiento debe terminar en dígitos (ej. CG00003467).');
  let n = String(parseInt(m[2], 10) + 1);
  while (n.length < m[2].length) n = '0' + n;
  return m[1] + n;
}
