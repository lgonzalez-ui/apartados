# V59.8 - Catálogo maestro de clasificación contable de amortizaciones

- Nueva tabla Neon `amortizaciones_catalogo`, separada por empresa.
- Nueva sección en Amortización de cargos diferidos para importar el libro revisado.
- La importación lee exclusivamente `AMORTIZACION BS` y extrae NIT, proveedor, tipo, cuenta destino, centro/perfil, contrapartida y referencia.
- Actualiza el maestro existente `terceros` con NIT y razón social sin borrar datos previos cuando el nombre venga vacío.
- Valida la existencia de cuentas en `plan_cuentas` y centros en `centros_costo`; no crea cuentas contables ficticias. Devuelve listas de códigos pendientes de validar.
- Conserva perfiles como DISTRIBUCION_INTELIX como perfiles de distribución, no como centros de costo.
- El catálogo es por empresa y no modifica todavía el motor de cálculo ni los cruces.
- Se muestran las primeras 12 reglas en la interfaz; el total completo permanece guardado en Neon.
