# V59 - Primer módulo de pruebas: Amortización de cargos diferidos

## Incorporado
- Nuevo acceso lateral Amortización de cargos diferidos, disponible solo para Contabilidad.
- Carga del mayor Excel y lectura de las cuentas 1.2.1.01.1.006 y 1.2.1.01.2.006.
- Detección de encabezados por columnas, agrupación por fuente/NIT y cálculo inicial Bs/USD.
- Inicio de ejercicio julio y cuota lineal desde el mes siguiente al registro.
- Clasificación editable por tipo, cuenta, centro de costo, inicio y meses.
- Reconocimiento de amortización contabilizada en el mes para evitar proponerla otra vez.
- Lectura de hojas internas _PARTIDAS y _HISTORIAL del auxiliar V2 cuando están presentes.
- Persistencia por empresa/período en Neon y exportación Excel de revisión/cargador.

## Límites expresos de esta primera prueba
- No genera ni registra asientos en Softland; solo prepara un Excel descargable para revisión.
- No aplica todavía perfiles porcentuales de distribución de centros de costo ni todas las reglas de clasificación del script V2.
- No importa el formato legado del auxiliar Streamlit; se soportan sus hojas internas V2.
- No se debe utilizar para contabilizar cierres reales hasta completar las reglas restantes y validar con mayores reales.
