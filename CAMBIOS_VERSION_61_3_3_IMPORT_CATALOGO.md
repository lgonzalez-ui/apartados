# V61.3.3 · Corrección de confirmación del catálogo de amortizaciones

## Causa abordada
La importación reconstruía el catálogo completo (maestros, perfiles y reglas) dentro de la misma transacción que guarda el Excel. Esa lectura secundaria no es necesaria para confirmar la persistencia y podía provocar un error posterior al guardado, confundiendo el resultado de la importación.

## Cambios
- La transacción guarda cuentas, terceros y documentos, y verifica directamente las claves persistidas en `amortizaciones_documentos`.
- La respuesta de la transacción es un resumen simple, serializable; no devuelve Maps, Sets ni estructuras de vista.
- La consulta completa del catálogo y el refresco visual quedan después del COMMIT.
- Si falla la actualización visual, se informa que el guardado fue confirmado y se prohíbe repetir la importación a ciegas.
- La operación sigue siendo idempotente por clave documental mediante `ON CONFLICT`.

## Seguridad de datos
No se eliminan documentos, reglas, históricos ni registros existentes. Las claves presentes se actualizan conforme a la lógica actual; las claves ausentes se insertan. No se modifican cálculos contables.

## Verificación pendiente
El código fue revisado estáticamente. La instalación `npm ci` del ZIP no terminó dentro del tiempo disponible, por lo que no se certifica una compilación Next.js ni pruebas de integración contra Neon. Debe desplegarse primero en la rama `pruebas`; no publicar en producción hasta que Vercel complete el build y se valide la importación en Preview.
