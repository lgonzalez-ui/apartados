# Versión 52.8 – Consolidación del pasivo y formato del reporte

## Asiento de reserva prudencial
- Se conserva una línea de gasto por cada departamento, imputada a su centro de costo.
- La contrapartida de pasivo se consolida: una línea para el total en bolívares y una línea para el total en dólares, según la moneda seleccionada.
- Las líneas consolidadas usan la cuenta `2.9.1.01.4.001` y el centro de costo general `00.00.000.00`.
- Se conserva el tratamiento del signo de cada moneda para que débitos y créditos queden correctamente ubicados.

## Reporte Excel
- Se añadió separación visual entre el importe de ventas y los encabezados de detalle.
- Las filas de totales mantienen negrita, fondo y bordes.
- Se reaplican formatos numéricos explícitos a los importes de las filas de totales para evitar que queden con formato porcentual.
- En la distribución departamental, el total de distribución permanece expresado como porcentaje y los importes de Bs/USD como números.

No se modificaron las fórmulas de cálculo de la reserva ni la distribución departamental.
