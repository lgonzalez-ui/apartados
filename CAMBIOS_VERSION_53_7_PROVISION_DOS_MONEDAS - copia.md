# Versión 53.7 · Provisión semanal en bolívares y en dólares

- La provisión semanal ya no es solo en dólares: **cada rubro se provisiona en su moneda del catálogo** (columna «Moneda»: VES o USD). Un rubro en Bs se calcula, se registra, se sube a SFL y se reversa en bolívares; uno en $ sigue igual que antes.
- Monto sugerido: el 25 % del apartado del mes anterior **en la moneda del rubro** (total en Bs para los VES, total en $ para los USD). Si el rubro no tuvo apartado el mes anterior, parte de su «Monto fijo» del catálogo, que está en esa misma moneda (antes esto solo funcionaba en dólares).
- Cargador SFL: cada línea lleva el importe en la moneda del rubro y un 0 en la otra, como ya se hacía con los dólares. El cargador cuadra por separado en Bs y en $, y un mismo cargador puede traer rubros en las dos monedas.
- Referencia y fuente: sin cambios (misma fuente y referencia del apartado, sin el monto), para que SFL siga sumando las semanas en un solo monto.
- Reparto por centro de costo: reglas 1 a 3 sin cambios. Para la regla 4 (lo indica el área) se usa el reparto del mes anterior en la moneda del rubro.
- Reverso en el apartado del mes (`PROV_SEM_REVERSO = SI`): invierte cada línea en Bs y en $ tal como se registró.
- Pantalla «Provisión semanal»: nueva columna Moneda; los totales de la semana, el acumulado y el pendiente por reversar se muestran por moneda («$ 925.00 + Bs 4,500.00»). La ventana «Ver líneas para SFL» y su CSV agregan las columnas Débito Bs / Crédito Bs cuando hay rubros en bolívares.
- Avisos de la vista previa del apartado (provisión sin anular y reverso incluido) y correo de los lunes: muestran los montos en cada moneda.
- Base de datos: `provisiones_semanales` agrega `moneda` (por defecto USD) y `monto_ves` (por defecto 0). Lo ya registrado queda como USD, sin tocar nada. Se aplica con «Instalar la base» o volviendo a ejecutar `db/schema.sql`; se puede repetir sin riesgo.
- Cómo usarlo: para que un rubro en Bs entre en la provisión semanal, en Distribuciones › Apartados y su reparto marque «Provisión semanal = Sí». Los rubros de la cuenta 7.1.3.41.1.900 siguen entrando solos, en la moneda que tengan en el catálogo.
- Pruebas: `npm run test:provision` (no necesita el script de Google Sheets).
