# V59.4 - Corrección de firmas de funciones y centro de costo

- Corrige la llamada a `accountFor`: se invocaba con dos argumentos aunque la función acepta uno.
- Define `ccFor`, que era utilizada por el motor pero no estaba declarada.
- Para Nómina, Alimentación, BEE, Tránsito y Activo fijo utiliza el centro neutro; para Gastos conserva el perfil DISTRIBUCION_GENERAL, pendiente de completar la selección de perfiles de distribución de Streamlit.
- No cambia el cálculo de cuotas ni los saldos históricos.
- Mantiene las correcciones V59.1, V59.2 y V59.3.

Nota: esta corrección atiende los errores de tipos identificados hasta Vercel 16:45:59. La compilación integral debe confirmarse en Vercel.
