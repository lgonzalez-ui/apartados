# Apartados Global — V61.3.21
## Amortización semanal: generación simplificada

**Base:** V61.3.20 (auxiliar Excel). Se mantiene la presentación del auxiliar, los cálculos, las reglas contables, el esquema de Neon, el histórico y el formato SFL.

### Incidencia corregida
Tras guardar la clasificación de una o varias partidas, los controles de la cabecera podían permanecer deshabilitados: el panel del editor se reemplazaba sin liberar «Calcular diferencia» ni «Corregir líneas importadas». Si simultáneamente se seleccionaba otro mayor, la antigua acción «Generar cargador SFL» exigía calcular primero mediante un botón que ya no era utilizable. También se impedía en algunos casos generar desde la cabecera cuando el corte anterior ya no tenía cuotas pendientes.

### Nuevo flujo
1. Seleccione el período y la fecha del asiento (o «Cierre al 100%» para el último día del mes).
2. Escriba el correlativo CG de Softland.
3. Si existen movimientos nuevos o corregidos, abra «Opciones del mayor / actualizar archivo» y seleccione el archivo. Si no, se reutilizará el mayor guardado.
4. Pulse «Generar cargador SFL». La aplicación incorpora el archivo, si lo hay, y comprueba el cálculo automáticamente sin exigir un recálculo manual previo. Si cambia el detalle de las líneas, muestra la previa actualizada para revisión y pide pulsar Generar una vez más; no emite un asiento con datos antiguos o no revisados.
5. Una vez registrado en Softland, confirme el cargador en el panel Cargadores y confirmaciones. Si no se registró, anúlelo antes de generar otro.

Si el asiento contabilizado fue modificado, para el mayor definitivo del mes cargue el informe completo de ambas cuentas 1.2.1.01.1.006 y 1.2.1.01.2.006 juntos o separados, al último día del mes. Se conservan los requisitos de conciliación y trazabilidad. «Solo mes en curso» se usa para actualizaciones semanales normales.

### Controles
- Se libera el bloqueo de la cabecera tras guardar las clasificaciones.
- Se distingue entre una previa sin diferencia en el corte anterior y la posibilidad de generar en un corte nuevo.
- Se informa si hay archivo pendiente, mayor guardado, corte cambiado, incidencias o envío pendiente.
- El archivo seleccionado se limpia tras incorporarse correctamente; si falla la importación se conserva para reintentar.
- El servidor conserva la comprobación transaccional de firma, historial, duplicados, conciliaciones, saldos, partidas pendientes y asientos generados aún no confirmados.
- Se mantiene la alerta de cierre incompleto, con total de ambas monedas y detalle desplegable de cuotas.

### Pruebas
- Regresión UI: guardado de clasificación, desbloqueo de botones, nueva carga, recálculo y generación en un solo flujo, actualización de propuesta y confirmación, error de importación sin perder archivo.
- Escenario de BEVAL simulado con 17 partidas, 75% confirmado y 25% restante en las dos monedas mediante mayor definitivo corregido, contabilización posterior, prevención de duplicados e historial intacto.
- Se reutiliza el motor contable existente sin cambios. No requiere migración de base de datos.
- La prueba no empleó el mayor real de BEVAL ni accedió a producción; sus cifras deben validarse al desplegar.

### Despliegue
Sustituya el código del repositorio por el contenido del ZIP completo y despliegue en Vercel, manteniendo las variables de entorno y la base Neon existentes.
