# V59.15 – Distribuciones mixtas reutilizables

## Configuración FEBECA
En Distribuciones → Porcentajes por distribución → Nueva distribución mixta:
- Código INTELIX; porcentaje fijo 12%.
- Seleccionar el centro de costo real de CD (no se presupone su código).
- El 88% restante se calcula por colaboradores de los demás centros participantes, con personal positivo, excluyendo el centro fijo y el centro neutro.
- Guardar el perfil. En Amortización mensual, recalcular o actualizar proceso guardado; DISTRIBUCION_INTELIX se enlaza al perfil INTELIX. También se puede elegir INTELIX manualmente en Centro/perfil.
- Para reutilizarlo en Apartados, seleccionar regla 2 (distribución por porcentaje) y el perfil INTELIX; no sumar otra regla fija sobre este reparto.

Los porcentajes se recalculan desde el maestro de personal de la empresa cada vez que se obtiene el contexto. Se conservan las distribuciones fijas y las reglas contables confirmadas. No requiere migración SQL. Si no hay colaboradores elegibles, o hay conflicto de nombre con un perfil fijo, se bloquea el uso del perfil y no se inventa una distribución.

## Verificaciones
- Compilación Next.js de producción y comprobación TypeScript.
- Pruebas de interfaz, roles/unidades y amortizaciones con PGlite. La prueba histórica de motor depende de un archivo externo v3/mock.js ausente en el ZIP base; no se pudo ejecutar. La prueba de provisión semanal conserva una falla preexistente de vista histórica de tasas (reproducida sin cambios en V59.14).
- Mayor real FEBECA diciembre: 147 grupos; documento BECONSULT F/34448 con cuota mensual Bs 5.605.722,20 / USD 5.550,22. Simulación con centros y colaboradores de prueba: 12/22/66%; al cambiar el personal: 12/44/44%.
- Cargador de ambas monedas: reparto mixto, cambio de perfil y rechazo de exportación desactualizada.
- No se modificó ni consultó la base productiva. Los centros de prueba y sus cantidades no representan la distribución real de FEBECA.
- El gasoil y otras partidas sin reglas confirmadas conservan sus validaciones existentes.
