# V61.3.1 — Ahorro temporal de Neon

- Base V61.3, sin cambios de reglas contables ni migración de datos.
- Inicialización histórica transaccional una sola vez, marcador de versión compatible con V62, candado de concurrencia, sin marcar una instalación fallida.
- Consulta de configuración/remitentes del robot mediante dos consultas por casa y sin cargar catálogos, centros de costo, cuentas ni terceros. Procesamiento de correos reusa configuración y omite lotes vacíos o ya revisados.
- Tarea de correo semanal de provisión evita cargar el contexto los días no aplicables (lunes y ejecución manual se conservan).
- Robot con sondeos cada 30 minutos (salida) y cada hora (entrada), en horario configurable de lunes a viernes, con exclusiones/inclusiones explícitas y modo normal reversible. Tarea diaria y ejecuciones manuales sin restricción.
- El modo ahorro se activa en Apps Script, no en Vercel. Los valores de conexión y credenciales se conservan.
- Ver GUIA_AHORRO_NEON_V61_3_1.md para instalar y PRUEBAS_AHORRO_NEON.md para resultados y alcance.
