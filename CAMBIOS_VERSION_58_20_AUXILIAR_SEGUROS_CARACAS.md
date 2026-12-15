# V58.20 - Auxiliar mensual Seguros Caracas

- Agrega tabla persistente `seguros_caracas_auxiliar` por empresa y período.
- Desde Cargar apartados, permite registrar anticipo USD, retenciones HCM USD, tasa de cierre opcional, estado de factura y observaciones.
- Calcula gasto neto como anticipo menos retenciones.
- Permite consultar el histórico mensual guardado.
- No modifica el flujo acumulativo de provisión semanal; su estimación HCM editable continúa independiente.
- La tabla se crea mediante el esquema automático de la aplicación.

Validaciones: revisar sintaxis JavaScript e integridad del ZIP. Ejecutar build y pruebas de persistencia en Vercel/Neon antes de producción.
