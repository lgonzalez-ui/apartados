# V58.32 - Auxiliar Utilidades visible de forma explícita en Personal

Diagnóstico:
- Las versiones anteriores condicionaban la tarjeta a encontrar una coincidencia del texto UTILIDAD en `opciones.cod` o `filas.codigo`. Esa suposición puede fallar porque el catálogo no expone el nombre visible como un campo independiente en la carga.
- Además, `app/page.tsx` debe cargar el bundle exacto de esta versión.

Correcciones:
- La tarjeta del auxiliar se muestra siempre que el área sea PERSONAL; ya no depende de la condición de detección.
- El código del apartado se obtiene de opciones/filas y, si no se encuentra, utiliza el código visible confirmado en la pantalla: `UTILIDADES CONVENCIONALES`.
- `app/page.tsx` referencia explícitamente `portal-v5832.js?v=5832`.
- El auxiliar continúa guardando por empresa, código, mes y centro de costo.
- Seguros Caracas conserva su auxiliar plegable y no se modifica su lógica.
