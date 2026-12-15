# V58.21 - Auxiliar Seguros Caracas: carga de meses históricos

- Corrige la validación del período YYYY-MM: el patrón anterior tenía escape duplicado y rechazaba valores válidos como 2026-09.
- El auxiliar permite registrar meses anteriores al período activo, sin restringir la captura al mes seleccionado en Inicio.
- Permite guardar los meses de forma sucesiva; cada guardado actualiza el registro de ese mes (empresa + período) sin duplicarlo.
- La tabla histórica muestra todos los meses guardados.
- Se aclara en la interfaz que pueden registrarse varios meses, incluso históricos.
- No se modifica el control editable ni el cálculo acumulativo de la provisión semanal.

Validación: `node --check` sobre el JavaScript. Pendiente build integral y prueba real de inserción/actualización en Neon.
