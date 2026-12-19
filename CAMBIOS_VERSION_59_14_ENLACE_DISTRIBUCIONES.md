# V59.14 — Enlace al maestro de distribuciones

- Amortización utiliza los perfiles guardados en Distribuciones de la misma casa.
- Conserva el código exacto elegido por Contabilidad; no sustituye los perfiles que contienen INTELIX.
- Cuando el código histórico no existe, reconoce alias equivalentes de INTELIX y GASOIL si hay una coincidencia única. Si hay varias, pide selección; los códigos existentes tienen prioridad y no se sustituyen si son inválidos.
- El editor ofrece centros de costo y perfiles existentes, con vista de porcentajes y detalle del reparto aplicado.
- Bloquea perfiles inválidos y recalcula con porcentajes vigentes; el exportador SFL exige revisar si la distribución cambió después del cálculo.
- Permite actualizar procesos V59.12 y V59.13 sin cargar otra vez el mayor. No requiere migración ni crear apartados ficticios.
- Mantiene intactas las reglas contables aprobadas en V59.13.

## Pruebas
- Mayor y auxiliar reales FEBECA: 147 documentos, 11 cruces. F/34448 de BECONSULT, período diciembre con mayor disponible hasta noviembre: cuota 5.605.722,20 Bs y 5.550,22 USD con perfil INTELIX de prueba al 40/60, debe/haber cuadrado.
- Gasoil: perfil GASOIL de prueba incompleto 40% bloqueado y completo 100% válido.
- Selección exacta de INTELIX_OTRO, alias ambiguos, modificación de porcentajes, bloqueo SFL desactualizado y recálculo.
- Compilación Next.js, pruebas UI de amortizaciones y roles, 14 validaciones de unidades/permiso: correctas.
- Los porcentajes usados en las pruebas son ficticios; no se incluyen en la base ni se modificó producción.
