# V59.7 - Aplicación efectiva de clasificación AMORTIZACION BS

## Causa corregida
El auxiliar sí se leía, pero la clave de factura del mayor podía venir con ceros a la izquierda (por ejemplo `00034282|J000033870`) mientras AMORTIZACION BS tenía `34282|J000033870`. Por eso no se encontraba la clasificación y el motor caía en cuentas genéricas y DISTRIBUCION_GENERAL.

## Cambios
- Normaliza claves de documento + NIT eliminando ceros iniciales únicamente del consecutivo numérico.
- Aplica la normalización al importar AMORTIZACION BS, _PARTIDAS como respaldo, _HISTORIAL, las claves agrupadas del mayor y clasificaciones previamente guardadas en Neon.
- Mantiene AMORTIZACION BS como fuente maestra de tipo, cuenta, centro/perfil, fecha de inicio y meses.
- Mantiene AMORTIZACION USD como fuente de importes USD, sin sustituir la clasificación de Bs.
- La factura BECONSULT 34282 debe cruzar con el mayor aunque la fuente venga con ceros a la izquierda y conservar cuenta 7.1.3.18.1.006 y perfil DISTRIBUCION_INTELIX.

## Distribución Intelix
El auxiliar contiene el nombre del perfil `distribucion de intelix`, pero `_CONFIG_DISTRIBUCIONES` no contiene sus porcentajes. No se inventan porcentajes. La regla queda identificada para que la configuración porcentual se complete con los valores autorizados.

Validación: inspección de estructura del libro y normalización de ejemplos con/sin ceros a la izquierda. Build completo de Next.js pendiente de Vercel.
