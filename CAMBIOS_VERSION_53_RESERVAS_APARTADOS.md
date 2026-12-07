# Versión 53 – Reservas y Apartados integrados

## Objetivo
Ampliar el módulo existente para que el balance de comprobación se cargue una sola vez y sirva tanto para reservas como para Patente, LOCTI y servicios prestados PRISMA.

## Nuevos cálculos

- Base mensual en bolívares: movimiento neto (créditos menos débitos) de la cuenta `4.0.0.00.0.000` + movimiento neto de `6.0.0.00.0.000` − movimiento neto de `6.1.1.12.1.001`.
- Patente: 1,5% FEBECA/SILLACA y 2% BEVAL. El monto en Bs se convierte a USD dividiéndolo entre la tasa manual indicada por el usuario.
- LOCTI: 0,5% para las tres compañías. El monto en Bs se convierte a USD con la misma tasa manual.
- Servicios prestados PRISMA: ventas netas del mes en USD (créditos menos débitos de `4.0.0.00.0.000`) por 1,3% FEBECA y 1,1% SILLACA/BEVAL.

## Asientos ND

Todos los apartados legales utilizan el centro de costo `01.01.080.01`.

- Patente: gasto `7.1.3.04.1.003`, pasivo `2.1.2.09.2.001`, fuente `PATENTE`, referencia `PATENTE MMM.AA`.
- LOCTI: gasto `7.1.3.57.1.001`, pasivo `2.1.3.02.5.001`, fuente `LOCTI`, referencia `APARTADO LOCTI MMM.AA`.
- Servicios prestados: gasto `7.1.3.56.1.001`, pasivo `2.1.2.09.8.900`, fuente `APARTADO`, referencia `APARTADO SERVICIOS PRESTADOS PRISMA MMM.AA`. El NIT se toma de `RECUP_NIT` de la configuración de la filial; si no está configurado, se usa el NIT PRISMA predeterminado `J407240153`.

Las líneas de gasto y pasivo se generan en pares, con débito/crédito invertido si el cálculo arroja un monto negativo. Se conserva el comportamiento anterior de reservas fijas y reserva prudencial.

## Interfaz y reportes

- El título del módulo pasa a «Reservas y Apartados».
- Se incorpora el campo obligatorio de tasa manual para Patente y LOCTI.
- El balance se carga una sola vez y alimenta los cálculos existentes y los nuevos.
- Se añade una pestaña de resultados «Apartados legales» y una hoja Excel `APARTADOS LEGALES`.
- El cargador ND respeta fuente, referencia y NIT específicos de cada concepto.

## Validaciones realizadas

- `node --check public/portal.js`: correcto.
- Comprobaciones estáticas de fórmulas, porcentajes, cuentas, centro de costo, fuentes, referencias y NIT: correctas.
- Integridad del ZIP: verificada tras empaquetar.
- No fue posible ejecutar `next build` ni las pruebas automatizadas: la instalación de dependencias (`npm ci`) agotó el tiempo disponible y el entorno no quedó con Next.js/tsx instalados. Se requiere ejecutar build y validar con balances reales antes de producción.


## Corrección posterior de base de ventas en bolívares
- La base mensual en Bs utilizada para ventas netas y cálculos que dependen de esa base queda definida como movimiento neto de `4.0.0.00.0.000` + movimiento neto de `6.0.0.00.0.000` − movimiento neto de `6.1.1.12.1.001`.
- Cada movimiento mensual se calcula como créditos menos débitos (saldo final menos saldo inicial, según la estructura del balance importado).
- La base USD de servicios prestados continúa tomando únicamente el movimiento mensual de `4.0.0.00.0.000`, según la regla indicada para ese apartado.
