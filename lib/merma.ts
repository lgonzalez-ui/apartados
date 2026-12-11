export const cuentasMerma = [
 ['4-01-01-01-00','Ventas gravadas'], ['4-01-01-02-00','Ventas exentas'], ['4-01-01-03-00','Ventas no deducibles'],
 ['4-01-03-01-00','Descuento sobre ventas gravadas'], ['4-01-03-02-00','Descuento sobre ventas exentas'],
 ['5-01-07-00-00','Otros descuentos'], ['5-02-10-05-00','Reparaciones en garantía'], ['5-03-03-01-00','Descuento por pronto pago'], ['5-02-10-07-00','Mercadería dañada']
];
export function calcularMerma(balance: unknown[][], devoluciones: number) {
 if (!Number.isFinite(devoluciones) || devoluciones < 0) throw Error('Devoluciones inválidas.');
 const norm = (x: unknown) => String(x ?? '').trim().toLowerCase();
 if (!balance.some(r => norm(r[0]) === 'cuenta' && norm(r[1]) === 'descripción') || !balance.some(r => r.some(x => norm(x) === 'cambio neto'))) throw Error('Seleccione el Balance de comprobación de COFERSA con Cambio Neto en la columna H.');
 const detalle = cuentasMerma.map(([cuenta, nombre], i) => {
  const rows = balance.filter(r => String(r[0] ?? '').trim() === cuenta);
  if (rows.length > 1) throw Error('Cuenta duplicada en balance: '+cuenta);
  if (!rows.length && i === 8) throw Error('Falta la cuenta de mercadería dañada: '+cuenta);
  const raw = rows[0]?.[7];
  if (rows.length && (typeof raw !== 'number' || !Number.isFinite(raw))) throw Error('Cambio Neto no numérico: '+cuenta);
  return {cuenta,nombre,monto: rows.length ? Number(raw) : 0, ausente: !rows.length};
 });
 if (detalle.slice(0,3).every(x=>x.ausente)) throw Error('No se encontraron cuentas de ventas.');
 const sum = (a:number,b:number) => detalle.slice(a,b).reduce((s,x)=>s+x.monto,0);
 const brutas=sum(0,3), descuentos=sum(3,5), otros=sum(5,8), netas=brutas-devoluciones-descuentos-otros, reserva=netas*0.005, danada=detalle[8].monto;
 const ajuste=Math.round((reserva-danada)*100)/100;
 return {detalle,brutas,devoluciones,descuentos,otros,netas,reserva,danada,ajuste};
}
