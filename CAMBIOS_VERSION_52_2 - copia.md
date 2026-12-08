# Versión 52.2 · Mayor 7.1.4 y mejora visual

## Corrección del Mayor 7.1.4
- El Mayor 7.1.4 no contiene columna Cuenta; por tanto, ya no se solicita ni se valida.
- Se identifica la fila de encabezados mediante Centro Costos y las columnas de débitos/créditos locales.
- Se acumula el saldo real por Centro Costos como débitos menos créditos, de forma independiente en moneda local y USD.
- Se admiten encabezados como Débito Dólar, Crédito Dólar, Débitos local(es), Créditos local(es), Bolívar(es), Bs y moneda local.
- Se mantiene la lectura del Mayor 7.1.3.19 con su lógica propia y como archivo opcional.

## Mejora visual
- El módulo se divide en cuatro etapas numeradas: parámetros, archivos contables, distribución prudencial y resultados.
- Se ordenaron los campos y archivos en tarjetas con descripciones breves.
- Los indicadores principales del cálculo se muestran en tarjetas compactas.
- Se conserva el diseño sobrio del resto del sistema.

## Se mantiene sin cambios
- Distribución existente HC_TOTAL por colaboradores/centro de costo.
- Cálculos de reservas fijas y reserva prudencial.
- Formato del cargador SFL: Paquete CG, Tipo CG, Contabilidad A.
- Procesamiento temporal de archivos, sin persistirlos en base de datos.
