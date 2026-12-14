import type { Q } from './db';
import { contexto } from './servicio';
import { num, MESES } from './util';
import { distribucion as obtenerDistribucion } from './motor';

export type Matrix = unknown[][];
type CC = { cc: string; pct: number; colaboradores: number; descripcion: string };
type Money = { ves: number; usd: number };
type Reserva = { nombre: string; cuentaReserva: string; cuentaCalculo: string; cuentaGasto: string; cuentaSfl: string; ccGasto: string; rate: number; tipo: 'A'|'P' };

const FIJAS: Reserva[] = [
  { nombre: 'Apartado P/Deudores Por Ventas', cuentaReserva: '1.1.3.09.6.001', cuentaCalculo: '7.1.3.01.1.001', cuentaGasto: '7.1.4.01.1.033', cuentaSfl: '1.1.3.09.6.001', ccGasto: '01.01.091.01', rate: .01, tipo: 'A' },
  { nombre: 'Reserva P/Merma', cuentaReserva: '1.1.5.09.1.002', cuentaCalculo: '5.1.1.14.1.998', cuentaGasto: '7.1.4.01.2.012', cuentaSfl: '1.1.5.09.1.002', ccGasto: '01.01.089.01', rate: .005, tipo: 'A' },
  { nombre: 'Reserva P/Liquidacion', cuentaReserva: '2.9.1.01.2.030', cuentaCalculo: '7.1.1.03.1.004', cuentaGasto: '7.1.4.01.1.045', cuentaSfl: '2.9.1.01.2.030', ccGasto: '01.01.080.01', rate: .003, tipo: 'P' },
  { nombre: 'Contingencias Gastos', cuentaReserva: '2.9.1.01.2.033', cuentaCalculo: '7.1.3.06.1.003', cuentaGasto: '7.1.4.01.1.037', cuentaSfl: '2.9.1.01.2.033', ccGasto: '01.01.080.01', rate: .0025, tipo: 'P' },
  { nombre: 'Reserva P/Reparac. Edificios', cuentaReserva: '2.9.1.01.3.001', cuentaCalculo: '7.1.3.11.0.000', cuentaGasto: '7.1.4.01.1.031', cuentaSfl: '2.9.1.01.3.001', ccGasto: '01.01.080.01', rate: .003, tipo: 'P' },
];
const digits = (v: unknown) => String(v ?? '').replace(/[^0-9]/g, '');
const text = (v: unknown) => String(v ?? '').trim();
const n = (v: unknown) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  let s = text(v).replace(/\s|\$/g, ''); if (!s || s === '-') return 0;
  const c = s.lastIndexOf(','), p = s.lastIndexOf('.');
  if (c >= 0 && p >= 0) s = c > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (c >= 0) s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  const x = Number(s); return Number.isFinite(x) ? x : 0;
};
const keyAccount = (v: unknown) => digits(v).replace(/^0+/, '');
function balanceMap(rows: Matrix) {
  const m = new Map<string, { openV: number; debitV: number; creditV: number; openU: number; debitU: number; creditU: number }>();
  for (const r of rows || []) {
    const k = keyAccount(r?.[0]); if (!k || k.length < 8) continue;
    const old = m.get(k) || { openV: 0, debitV: 0, creditV: 0, openU: 0, debitU: 0, creditU: 0 };
    old.openV += n(r[3]); old.debitV += n(r[4]); old.creditV += n(r[5]);
    old.openU += n(r[8]); old.debitU += n(r[9]); old.creditU += n(r[10]); m.set(k, old);
  }
  return m;
}
function getBal(m: ReturnType<typeof balanceMap>, account: string) {
  return m.get(keyAccount(account)) || { openV: 0, debitV: 0, creditV: 0, openU: 0, debitU: 0, creditU: 0 };
}
function calcDelta(provision: number, accounted: number, previous: number) {
  // Réplica exacta de calcular_reserva_714_01 del Streamlit original.
  if (provision > accounted) return provision - accounted;
  const dif = accounted - provision;
  const liberacion = dif < previous ? dif : previous;
  return -liberacion;
}
const normHeader = (s: unknown) => text(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
function headerIndex(rows: Matrix, needsCC: boolean) {
  // Los reportes de SFL pueden nombrar el centro como CC, C.Costo,
  // Código de Centro de Costo o Departamento, según el formato de salida.
  const accountNames = ['cuenta', 'cuentacontable', 'codigocuenta', 'codcuenta'];
  const ccNames = ['centrodecosto', 'centrocosto', 'codigocentrodecosto', 'codcentrocosto', 'ccosto', 'codcc', 'cc', 'departamento', 'codigodepartamento'];
  const containsAny = (values: string[], names: string[]) => values.some(v => names.some(n => v === n || (n.length > 2 && v.includes(n))));
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    const values = (rows[i] || []).map(normHeader).filter(Boolean);
    if (needsCC) {
      const hasCC = containsAny(values, ccNames) || values.some(v => v.includes('centrocostos'));
      const hasDebit = containsAny(values, ['debitolocal', 'debitoslocal', 'debitobolivares', 'debitosbolivares', 'debitobolivar', 'debitosbolivar', 'debitobs']);
      const hasCredit = containsAny(values, ['creditolocal', 'creditoslocal', 'creditobolivares', 'creditosbolivares', 'creditobolivar', 'creditosbolivar', 'creditobs']);
      if (hasCC && hasDebit && hasCredit) return i;
    } else if (containsAny(values, accountNames)) return i;
  }
  return -1;
}
function colIndex(headers: unknown[], candidates: string[]) {
  const h = headers.map(normHeader);
  for (const c of candidates.map(normHeader)) { const ix = h.findIndex(x => x === c || (c.length > 2 && x.includes(c))); if (ix >= 0) return ix; }
  return -1;
}
function mayorColumns(rows: Matrix, needsCC: boolean) {
  const i = headerIndex(rows, needsCC);
  if (i < 0) throw new Error(needsCC
    ? 'No se identificó el encabezado del Mayor 7.1.4. Se requiere Centro Costos y las columnas de débitos/créditos.'
    : 'No se identificó el encabezado del Mayor 7.1.3.19. Se busca una columna de Cuenta.');
  const h = rows[i] || [];
  const cuenta = needsCC ? -1 : colIndex(h, ['cuenta contable', 'cuenta', 'codigo cuenta', 'cod cuenta']);
  const cc = needsCC ? colIndex(h, ['centro costos', 'centro de costos', 'centro costo', 'centro de costo', 'codigo centro costos', 'codigo centro de costos', 'codigo centro de costo', 'cod centro costo', 'ccosto', 'cod cc', 'cc', 'departamento', 'codigo departamento']) : -1;
  const debV = colIndex(h, ['debito local', 'debitos local', 'debito locales', 'debitos locales', 'debito bolivares', 'debitos bolivares', 'debito bolivar', 'debitos bolivar', 'debito bs', 'debitos bs', 'debe local', 'debe bolivares', 'debito moneda local', 'debitos moneda local', 'debito']);
  const creV = colIndex(h, ['credito local', 'creditos local', 'credito locales', 'creditos locales', 'credito bolivares', 'creditos bolivares', 'credito bolivar', 'creditos bolivar', 'credito bs', 'creditos bs', 'haber local', 'haber bolivares', 'credito moneda local', 'creditos moneda local', 'credito']);
  const debU = colIndex(h, ['debito dolar', 'debitos dolar', 'debito dolares', 'debitos dolares', 'debito moneda extranjera', 'debitos moneda extranjera', 'debito usd', 'debitos usd']);
  const creU = colIndex(h, ['credito dolar', 'creditos dolar', 'credito dolares', 'creditos dolares', 'credito moneda extranjera', 'creditos moneda extranjera', 'credito usd', 'creditos usd']);
  if ((!needsCC && cuenta < 0) || (needsCC && cc < 0) || debV < 0 || creV < 0) throw new Error(needsCC
    ? 'El Mayor 7.1.4 debe incluir Centro Costos, Débitos y Créditos en moneda local (Bolívares/Bolívar/Local).'
    : 'El Mayor 7.1.3.19 debe incluir Cuenta, Débito Local y Crédito Local.');
  if (needsCC && (debU < 0 || creU < 0)) throw new Error('El Mayor 7.1.4 debe incluir también Débito Dólar y Crédito Dólar.');
  return { start: i + 1, cuenta, cc, debV, creV, debU, creU, headers: h };
}
function bonusFromMayor(rows?: Matrix | null): Money {
  if (!rows?.length) return { ves: 0, usd: 0 };
  const c = mayorColumns(rows, false);
  const ref = colIndex(c.headers, ['referencia']);
  const desc = colIndex(c.headers, ['descripcion', 'descripción']);
  // Streamlit utiliza Referencia si existe; solo si no existe utiliza Descripción.
  const markerCol = ref >= 0 ? ref : desc;
  let ves = 0, usd = 0;
  for (const r of rows.slice(c.start)) {
    const marker = markerCol >= 0 ? text(r[markerCol]) : '';
    if (!/EGRESO/i.test(marker)) continue;
    ves += n(r[c.debV]) - n(r[c.creV]);
    if (c.debU >= 0 && c.creU >= 0) usd += n(r[c.debU]) - n(r[c.creU]);
  }
  return { ves, usd };
}
export async function infoReservas(q: Q, empresaId: number) {
  const ctx = await contexto(q, empresaId);
  const esPrisma = /PRISMA/i.test(ctx.empresa);
  const activos = esPrisma ? [] : ctx.ccs.filter(c => c.participa && c.colab > 0);
  if (!esPrisma && !activos.length) throw new Error('No hay colaboradores cargados en Distribuciones por centro de costo para esta filial.');
  const pct = esPrisma ? [] : obtenerDistribucion(ctx, 'HC_TOTAL');
  const porCC = new Map<string, number>(pct.map(x => [x.cc, x.pct] as [string, number]));
  const nombres = new Map<string, string>((await q('SELECT cc, descripcion FROM centros_costo WHERE empresa_id = $1', [empresaId])).map(x => [String(x.cc), String(x.descripcion || '')] as [string, string]));
  return { empresa: ctx.empresa, periodo: ctx.per, centros: activos.map(c => ({ cc: c.cc, colaboradores: c.colab, descripcion: nombres.get(c.cc) || '', pct: (porCC.get(c.cc) || 0) * 100 })) };
}

export async function calcularReservas(q: Q, empresaId: number, input: { balance: Matrix; mayor714: Matrix; mayor713?: Matrix | null; fecha: string; asiento: string; moneda: 'USD'|'VES'|'AMBAS'; ejercicio: string; tasaApartados?: number; tasaBcvDia?: number }) {
  const ctx = await contexto(q, empresaId);
  if (!input.fecha || !/^\d{4}-\d{2}-\d{2}$/.test(input.fecha) || Number.isNaN(new Date(input.fecha + 'T00:00:00Z').getTime())) throw new Error('Indique una fecha válida para el asiento.');
  if (!String(input.asiento || '').trim()) throw new Error('Indique el número de asiento.');
  if (!input.balance?.length) throw new Error('El Balance de comprobación es obligatorio.');
  const esPrisma = /PRISMA/i.test(ctx.empresa);
  if (!esPrisma && !input.mayor714?.length) throw new Error('El Mayor analítico 7.1.4 es obligatorio.');
  const tasaApartados = Number(input.tasaApartados);
  if (!(tasaApartados > 0) || !Number.isFinite(tasaApartados)) throw new Error('Indique una tasa válida y mayor que cero para convertir Patente y LOCTI.');
  const tasaBcvDia = Number(input.tasaBcvDia);
  if (!(tasaBcvDia > 0) || !Number.isFinite(tasaBcvDia)) throw new Error('Indique una tasa BCV del día válida y mayor que cero.');
  const ccs = esPrisma ? [] : ctx.ccs.filter(c => c.participa && c.colab > 0);
  const totalColab = ccs.reduce((s, c) => s + c.colab, 0);
  if (!esPrisma && !(totalColab > 0)) throw new Error('No hay colaboradores cargados en Distribuciones por centro de costo para esta filial.');
  const pctExistente = esPrisma ? [] : obtenerDistribucion(ctx, 'HC_TOTAL');
  const pctPorCC = new Map<string, number>(pctExistente.map(x => [x.cc, x.pct] as [string, number]));
  const distrib = ccs.map(c => ({ cc: c.cc, descripcion: '', colaboradores: c.colab, pct: pctPorCC.get(c.cc) || 0 })).filter(c => c.pct > 0);
  const bal = balanceMap(input.balance);
  // La cuenta 4.0.0.00.0.000 puede no existir en el Balance de PRISMA.
  // Su ausencia no invalida el proceso: se toma como movimiento cero y se
  // continúan calculando Patente/LOCTI con las demás cuentas disponibles.
  // Se admite también la variante de nueve dígitos reportada en algunos balances.
  const movimientoMes = (...cuentas: string[]) => {
    const x = cuentas.map(c => bal.get(keyAccount(c))).find(Boolean)
      || { openV: 0, debitV: 0, creditV: 0, openU: 0, debitU: 0, creditU: 0 };
    return { ves: x.creditV - x.debitV, usd: x.creditU - x.debitU };
  };
  // Los apartados legales utilizan el movimiento neto del mes (créditos menos débitos),
  // no el saldo acumulado de apertura. La cuenta 4.0 es opcional.
  const movIngresos = movimientoMes('4.0.0.00.0.000', '4.0.0.00.0.00');
  const ventasU = movIngresos.usd;
  const movOtrosIngresos = movimientoMes('6.0.0.00.0.000');
  const movCuentaAjuste = movimientoMes('6.1.1.12.1.001');
  const baseLegalV = movIngresos.ves + movOtrosIngresos.ves - movCuentaAjuste.ves;
  const ventasV = baseLegalV;
  const patenteRate = /BEVAL/i.test(ctx.empresa) ? 0.02 : esPrisma ? 0.03 : 0.015;
  const patenteV = baseLegalV * patenteRate;
  const patenteU = patenteV / tasaApartados;
  const loctiV = baseLegalV * 0.005;
  const loctiU = loctiV / tasaApartados;
  const serviciosRate = /FEBECA/i.test(ctx.empresa) ? 0.013 : 0.011;
  const ventasMesUsd = ventasU;
  const serviciosUsd = ventasMesUsd * serviciosRate;
  const serviciosVes = Math.sign(serviciosUsd) * Math.round(Math.abs(serviciosUsd * tasaBcvDia) * 100) / 100; // Conversión local a BCV del día.
  const may714Cols = esPrisma ? null : mayorColumns(input.mayor714, true);
  const may714 = esPrisma ? [] : input.mayor714.slice(may714Cols!.start);
  const deptAccum = new Map<string, Money>();
  // El archivo Mayor 7.1.4 ya viene filtrado por esa cuenta; no contiene columna Cuenta.
  // Se acumulan directamente los movimientos por Centro Costos.
  for (const r of may714) {
    if (!may714Cols) continue;
    const cc = text(r[may714Cols.cc]);
    const m = deptAccum.get(cc) || { ves: 0, usd: 0 };
    m.ves += n(r[may714Cols.debV]) - n(r[may714Cols.creV]);
    if (may714Cols.debU >= 0 && may714Cols.creU >= 0) m.usd += n(r[may714Cols.debU]) - n(r[may714Cols.creU]);
    deptAccum.set(cc, m);
  }
  const bonus = bonusFromMayor(input.mayor713);
  const fixedDeltas: { def: Reserva; ves: number; usd: number; provisionV: number; provisionU: number; accountedV: number; accountedU: number; previousV: number; previousU: number }[] = [];
  for (const def of (esPrisma ? [] : FIJAS)) {
    const reserve = getBal(bal, def.cuentaReserva), exp = getBal(bal, def.cuentaCalculo);
    const provV = ventasV * def.rate, provU = ventasU * def.rate;
    const accV = exp.debitV - exp.creditV, accU = exp.debitU - exp.creditU;
    // Deudores por ventas y Merma son cuentas de naturaleza acreedora/contra-activo:
    // el saldo de apertura del balance viene con signo contrario al saldo de reserva.
    // Se invierte únicamente para estas dos reservas; las cuentas 2.9 mantienen su signo original.
    const previousV = def.tipo === 'A' ? -reserve.openV : reserve.openV;
    const previousU = def.tipo === 'A' ? -reserve.openU : reserve.openU;
    fixedDeltas.push({ def, ves: calcDelta(provV, accV, previousV), usd: calcDelta(provU, accU, previousU), provisionV: provV, provisionU: provU, accountedV: accV, accountedU: accU, previousV, previousU });
  }
  const liquidacionFija = fixedDeltas.find(x => x.def.cuentaReserva === '2.9.1.01.2.030');
  const cuentaSocial1 = getBal(bal, '7.1.1.03.1.001'), cuentaSocial4 = getBal(bal, '7.1.1.03.1.004'), cuentaSocial20 = getBal(bal, '7.1.1.03.1.020');
  const social1V = cuentaSocial1.debitV - cuentaSocial1.creditV, social1U = cuentaSocial1.debitU - cuentaSocial1.creditU;
  const social4V = cuentaSocial4.debitV - cuentaSocial4.creditV, social4U = cuentaSocial4.debitU - cuentaSocial4.creditU;
  const social20V = cuentaSocial20.debitV - cuentaSocial20.creditV, social20U = cuentaSocial20.debitU - cuentaSocial20.creditU;
  const base08V = ventasV * .008, base08U = ventasU * .008;
  const gastosPrestV = social1V + social4V + (liquidacionFija?.ves || 0) + social20V + bonus.ves;
  const gastosPrestU = social1U + social4U + (liquidacionFija?.usd || 0) + social20U + bonus.usd;
  const prudBaseV = base08V - gastosPrestV;
  const prudBaseU = base08U - gastosPrestU;
  const prudRows = (esPrisma ? [] : distrib).map(d => {
    const ccDeptRaw = d.cc.split('.').filter(Boolean).at(-2) || d.cc.replace(/\D/g, '').slice(-3);
    const ccDept = String(ccDeptRaw).replace(/^0+/, '') || '0';
    const ccExpense = `01.01.0${ccDept}.01`;
    const accumulated = deptAccum.get(ccExpense) || { ves: 0, usd: 0 };
    const pV = prudBaseV * d.pct, pU = prudBaseU * d.pct;
    // Streamlit compara la provisión distribuida contra contabilizado CERO.
    // El acumulado del Mayor 7.1.4 únicamente limita una eventual liberación.
    const deltaV = calcDelta(pV, 0, accumulated.ves);
    const deltaU = calcDelta(pU, 0, accumulated.usd);
    return { cc: d.cc, ccExpense, colaboradores: d.colaboradores, pct: d.pct * 100, provisionV: pV, provisionU: pU, acumuladoV: accumulated.ves, acumuladoU: accumulated.usd, deltaV, deltaU };
  });
  const filas: any[] = [];
  const incluir = (v: number, u: number) => input.moneda === 'AMBAS' ? [v, u] : input.moneda === 'USD' ? [0, u] : [v, 0];
  const addPair = (name: string, expense: string, liability: string, ccExpense: string, v: number, u: number) => {
    const [ves, usd] = incluir(v, u); if (Math.abs(ves) < .005 && Math.abs(usd) < .005) return;
    const positive = ves >= 0 && usd >= 0;
    const mixed = ves * usd < 0;
    const push = (cc: string, account: string, debit: boolean, amountV: number, amountU: number, desc: string) => filas.push({ nombre: desc, cc, cuenta: account, debV: debit ? Math.abs(amountV) : 0, debU: debit ? Math.abs(amountU) : 0, creV: debit ? 0 : Math.abs(amountV), creU: debit ? 0 : Math.abs(amountU) });
    if (mixed) {
      // Mantiene el signo independiente por moneda: cada moneda se contabiliza en su lado correspondiente.
      push(ccExpense, expense, ves >= 0, ves, 0, name);
      push('00.00.000.00', liability, ves < 0, ves, 0, name);
      push(ccExpense, expense, usd >= 0, 0, usd, name);
      push('00.00.000.00', liability, usd < 0, 0, usd, name);
    } else {
      push(ccExpense, expense, positive, ves, usd, name);
      push('00.00.000.00', liability, !positive, ves, usd, name);
    }
  };
  fixedDeltas.forEach(x => addPair(x.def.nombre, x.def.cuentaGasto, x.def.cuentaReserva, x.def.ccGasto, x.ves, x.usd));
  // La reserva prudencial se contabiliza por departamento en el gasto;
  // el pasivo se consolida por moneda en el centro de costo general. Así el cargador SFL conserva el desglose.
  const prudencialTotal = prudRows.reduce((acc, x) => ({ ves: acc.ves + x.deltaV, usd: acc.usd + x.deltaU }), { ves: 0, usd: 0 });
  // Gastos: una línea por departamento. Pasivo: una sola línea consolidada
  // por moneda, usando el centro de costo general.
  const pushPrudencial = (cc: string, cuenta: string, debit: boolean, amountV: number, amountU: number, desc: string) => {
    filas.push({ nombre: desc, cc, cuenta, debV: debit ? Math.abs(amountV) : 0, debU: debit ? Math.abs(amountU) : 0, creV: debit ? 0 : Math.abs(amountV), creU: debit ? 0 : Math.abs(amountU) });
  };
  const addPrudencialSigned = (cc: string, cuenta: string, ves: number, usd: number, desc: string, liability = false) => {
    const hasV = Math.abs(ves) >= .005, hasU = Math.abs(usd) >= .005;
    const debitV = liability ? ves < 0 : ves >= 0;
    const debitU = liability ? usd < 0 : usd >= 0;
    if (hasV && hasU && debitV !== debitU) {
      // Si las monedas tienen signos distintos, se separan para no mezclar débito/crédito.
      pushPrudencial(cc, cuenta, debitV, ves, 0, desc);
      pushPrudencial(cc, cuenta, debitU, 0, usd, desc);
    } else if (hasV || hasU) {
      pushPrudencial(cc, cuenta, hasV ? debitV : debitU, hasV ? ves : 0, hasU ? usd : 0, desc);
    }
  };
  prudRows.forEach(x => {
    const [ves, usd] = incluir(x.deltaV, x.deltaU);
    addPrudencialSigned(x.ccExpense, '7.1.4.01.1.032', ves, usd, `Reserva prudencial Dep. ${x.cc}`);
  });
  const [prudV, prudU] = incluir(prudencialTotal.ves, prudencialTotal.usd);
  addPrudencialSigned('00.00.000.00', '2.9.1.01.4.001', prudV, prudU, 'Pasivo reserva prudencial total', true);
  const periodoFecha = new Date(input.fecha + 'T00:00:00');
  const mesNombre = `${MESES[periodoFecha.getMonth()]}.${String(periodoFecha.getFullYear()).slice(-2)}`;
  const ccLegal = '01.01.080.01';
  const addLegalPair = (nombre: string, gasto: string, pasivo: string, fuente: string, referencia: string, ves: number, usd: number, nit = '') => {
    const [v, u] = incluir(ves, usd);
    if (Math.abs(v) < .005 && Math.abs(u) < .005) return;
    const debito = v >= 0 && u >= 0;
    const mixed = v * u < 0;
    const pushLegal = (cuenta: string, debit: boolean, av: number, au: number) => filas.push({ nombre, cc: ['2.1.2.09.2.001', '2.1.2.09.8.900'].includes(cuenta) ? '00.00.000.00' : ccLegal, cuenta, nit, fuente, referencia, debV: debit ? Math.abs(av) : 0, debU: debit ? Math.abs(au) : 0, creV: debit ? 0 : Math.abs(av), creU: debit ? 0 : Math.abs(au) });
    if (mixed) {
      pushLegal(gasto, v >= 0, v, 0); pushLegal(pasivo, v < 0, v, 0);
      pushLegal(gasto, u >= 0, 0, u); pushLegal(pasivo, u < 0, 0, u);
    } else {
      pushLegal(gasto, debito, v, u); pushLegal(pasivo, !debito, v, u);
    }
  };
  addLegalPair('Patente', '7.1.3.04.1.003', '2.1.2.09.2.001', 'PATENTE', `PATENTE ${mesNombre}`, patenteV, patenteU);
  addLegalPair('LOCTI', '7.1.3.57.1.001', '2.1.3.02.5.001', 'LOCTI', `APARTADO LOCTI ${mesNombre}`, loctiV, loctiU);
  const [cfgNit] = await q('SELECT valor FROM config WHERE empresa_id = $1 AND clave = $2', [empresaId, 'RECUP_NIT']);
  const nitPrisma = String(cfgNit?.valor || 'J407240153').trim().toUpperCase();
  if (esPrisma) {
    // En PRISMA los servicios prestados se reconocen como ingreso:
    // débito a cuentas por cobrar y crédito a ingresos, por el mismo monto
    // que resulta del cálculo vigente sobre el Mayor (ventas USD × alícuota).
    const [v, u] = incluir(serviciosVes, serviciosUsd);
    if (Math.abs(v) >= .005 || Math.abs(u) >= .005) {
      const mixed = v * u < 0;
      const pushIngreso = (cuenta: string, debit: boolean, av: number, au: number) => filas.push({
        nombre: 'Ingresos por servicios prestados PRISMA', cc: ccLegal, cuenta, nit: nitPrisma,
        fuente: 'INGRESOS SERVICIOS PRISMA', referencia: `SERVICIOS PRESTADOS PRISMA ${mesNombre}`,
        debV: debit ? Math.abs(av) : 0, debU: debit ? Math.abs(au) : 0,
        creV: debit ? 0 : Math.abs(av), creU: debit ? 0 : Math.abs(au)
      });
      if (mixed) {
        pushIngreso('1.1.3.01.6.901', v >= 0, v, 0);
        pushIngreso('6.1.1.20.1.900', v < 0, v, 0);
        pushIngreso('1.1.3.01.6.901', u >= 0, 0, u);
        pushIngreso('6.1.1.20.1.900', u < 0, 0, u);
      } else {
        const debit = v >= 0 && u >= 0;
        pushIngreso('1.1.3.01.6.901', debit, v, u);
        pushIngreso('6.1.1.20.1.900', !debit, v, u);
      }
    }
  } else {
    // Se conserva sin cambios el tratamiento histórico de las demás filiales.
    addLegalPair('Servicios prestados PRISMA', '7.1.3.56.1.001', '2.1.2.09.8.900', 'APARTADO', `APARTADO SERVICIOS PRESTADOS PRISMA ${mesNombre}`, serviciosVes, serviciosUsd, nitPrisma);
  }
  if (!filas.length) throw new Error('El cálculo no generó movimientos para el asiento. Verifique los saldos, el período y la distribución.');
  const fechaRef = new Date(input.fecha + 'T00:00:00');
  const ref = `APARTADO RESERVA ${MESES[fechaRef.getMonth()]}.${String(fechaRef.getFullYear()).slice(-2)}`.substring(0, 250);
  // El cargador ND requiere identificar explícitamente las líneas sin tercero: usar 'ND' en vez de dejar NIT vacío.
  // Las líneas de servicios prestados conservan el NIT real de PRISMA.
  const nd = filas.map((f, i) => ({ consecutivo: i + 1, nit: f.nit || 'ND', cc: f.cc, cuenta: f.cuenta, fuente: f.fuente || 'APARTADO RESERVA', referencia: f.referencia || ref, debV: f.debV, debU: f.debU, creV: f.creV, creU: f.creU }));
  return {
    empresa: ctx.empresa, periodo: ctx.per, ejercicio: input.ejercicio, fecha: input.fecha, asiento: input.asiento, referencia: ref, moneda: input.moneda,
    cabecera: { paquete: 'CG', tipo: 'CG', contabilidad: 'A' },
    ventas: { ves: ventasV, usd: ventasU }, apartadosLegales: { tasa: tasaApartados, tasaBcvDia, baseV: baseLegalV, patente: { tasa: patenteRate * 100, ves: patenteV, usd: patenteU }, locti: { tasa: 0.5, ves: loctiV, usd: loctiU }, servicios: { tasa: serviciosRate * 100, ventasUsd: ventasMesUsd, ves: serviciosVes, usd: serviciosUsd, nit: nitPrisma } }, bonus, prudBase: { ves: prudBaseV, usd: prudBaseU },
    prudencialDetalle: [
      { descripcion: 'VENTAS NETAS (BASE 100%)', ves: ventasV, usd: ventasU },
      { descripcion: 'Gastos 7.1.1.03.1.001', ves: social1V, usd: social1U },
      { descripcion: 'Gastos 7.1.1.03.1.004', ves: social4V, usd: social4U },
      { descripcion: 'Gastos 714.01.1045 (Valor de Reserva Fija)', ves: liquidacionFija?.ves || 0, usd: liquidacionFija?.usd || 0 },
      { descripcion: 'Gastos 7.1.1.03.1.020', ves: social20V, usd: social20U },
      { descripcion: 'Bonificación Egreso (Mayor 7.1.3.19)', ves: bonus.ves, usd: bonus.usd },
      { descripcion: '711.03.1 Gastos por Prestaciones Sociales Total', ves: gastosPrestV, usd: gastosPrestU, total: true },
      { descripcion: '714.01.1032 Reserva Prudencial (0,8%)', ves: base08V, usd: base08U },
      { descripcion: 'RESERVA PRUDENCIAL A CONTABILIZAR', ves: prudBaseV, usd: prudBaseU, total: true }
    ],
    distribucion: distrib.map(d => ({ cc: d.cc, colaboradores: d.colaboradores, pct: d.pct * 100 })),
    reservasFijas: fixedDeltas.map(x => ({ nombre: x.def.nombre, alicuota: x.def.rate * 100, provisionV: x.provisionV, provisionU: x.provisionU, contabilizadoV: x.accountedV, contabilizadoU: x.accountedU, acumuladoAnteriorV: x.previousV, acumuladoAnteriorU: x.previousU, deltaV: x.ves, deltaU: x.usd, acumuladoActualV: x.previousV + x.ves, acumuladoActualU: x.previousU + x.usd })),
    reservasReporteBs: [
      ...fixedDeltas.map(x => ({ nombre: x.def.nombre, alicuota: `${(x.def.rate * 100).toFixed(2)}%`, provision: x.provisionV, contabilizado: x.accountedV, acumuladoAnterior: x.previousV, delta: x.ves, acumuladoActual: x.previousV + x.ves })),
      ...prudRows.map(x => ({ nombre: `RESERVA PRUDENCIAL Dep. ${String(x.ccExpense.split('.').at(-2) || '').replace(/^0+/, '')}`, alicuota: `${x.pct.toFixed(2)}% RETROACTIVIDAD`, provision: x.provisionV, contabilizado: 0, acumuladoAnterior: x.acumuladoV, delta: x.deltaV, acumuladoActual: x.acumuladoV + x.deltaV }))
    ],
    reservasReporteUsd: [
      ...fixedDeltas.map(x => ({ nombre: x.def.nombre, alicuota: `${(x.def.rate * 100).toFixed(2)}%`, provision: x.provisionU, contabilizado: x.accountedU, acumuladoAnterior: x.previousU, delta: x.usd, acumuladoActual: x.previousU + x.usd })),
      ...prudRows.map(x => ({ nombre: `RESERVA PRUDENCIAL Dep. ${String(x.ccExpense.split('.').at(-2) || '').replace(/^0+/, '')}`, alicuota: `${x.pct.toFixed(2)}% RETROACTIVIDAD`, provision: x.provisionU, contabilizado: 0, acumuladoAnterior: x.acumuladoU, delta: x.deltaU, acumuladoActual: x.acumuladoU + x.deltaU }))
    ],
    prudencial: prudRows, prudencialTotal, lineas: nd
  };
}
