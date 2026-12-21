# Apartados contables · app web (Vercel + Neon)

Portal único para las cinco casas (FEBECA, BEVAL, SILLACA, PRISMA y OLO VE):
- las áreas cargan sus apartados;
- Contabilidad genera el apartado del mes;
- se liberan los apartados con ☑;
- cada asiento sale como cargador dinámico de SFL (.xlsx), listo para subir.

El motor de cálculo es el mismo del script de Google Sheets. Se probó con los mismos datos de las cuatro casas y da las mismas líneas al céntimo, tanto en el apartado como en la liberación.

| Pieza | Dónde vive | Costo |
|---|---|---|
| App (pantallas y cálculo) | Vercel, plan Hobby | gratis |
| Base de datos | Neon (Postgres), plan Free | gratis |
| Entrada | Cuenta Google corporativa | gratis |
| Robot de correo (envía cargadores y recordatorios, lee pagos) | Apps Script, en la cuenta de quien envía los correos | gratis |

> Plan Hobby de Vercel: según los términos de Vercel, Hobby es para uso personal y no comercial. Si Vercel lo objetara, se pasa a Pro sin cambiar nada del código.

---

## 1. Base de datos en Neon (10 min)

1. Entre a **neon.com** y cree una cuenta con su correo.
2. Cree un proyecto con estos datos:
   - Nombre: `apartados`.
   - Región: la más cercana. *AWS US East* funciona bien desde Venezuela.
3. Pulse **Connect** y copie la *connection string*. Empieza por `postgresql://` y termina en `?sslmode=verify-full`. La necesitará en el paso 3.
4. Cree las tablas: en **SQL Editor**, pegue todo el archivo `db/schema.sql` y pulse **Run**. También puede hacerlo después, desde la app, con el botón **Crear las tablas**.

## 2. Entrada con Google (15 min)

1. Entre a **console.cloud.google.com** con su cuenta corporativa y cree un proyecto, por ejemplo `apartados`.
2. Vaya a **APIs y servicios › Pantalla de consentimiento de OAuth**:
   - Tipo **Interno** si todos los usuarios son de la misma organización de Google Workspace.
   - Tipo **Externo** si también entran cuentas de otro dominio, por ejemplo febeca.com. En ese caso, pulse **Publicar**: con los permisos básicos de correo no hace falta verificación.
3. Vaya a **Credenciales › Crear credenciales › ID de cliente de OAuth**:
   - Tipo: **Aplicación web**.
   - En **URI de redireccionamiento autorizados** agregue `https://SU-APP.vercel.app/api/auth/callback/google`. Cuando Vercel le asigne la dirección definitiva, actualícela aquí.
4. Copie el **ID de cliente** y el **Secreto**.

## 3. Publicar en Vercel (15 min)

Hay dos caminos. Elija uno.

**A. Con un GitHub que usted controle (recomendado)**
1. Cree en github.com una cuenta, o una organización, a su nombre. No tiene que ser la corporativa.
2. Cree un repositorio privado y suba esta carpeta. Se puede arrastrar desde la web: *Add file › Upload files*.
3. En **vercel.com**, cree una cuenta Hobby con ese GitHub.
4. Pulse **Add New › Project** y elija el repositorio.

**B. Sin GitHub, desde su computadora**
1. Instale Node.js 20 o superior.
2. Abra una terminal en esta carpeta.
3. Ejecute `npx vercel` y siga las preguntas.
4. Luego ejecute `npx vercel --prod`.

En los dos casos, cargue estas variables en **Settings › Environment Variables**. El archivo `.env.example` trae la lista completa.

| Variable | Valor |
|---|---|
| `DATABASE_URL` | La connection string de Neon. |
| `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` | Las del paso 2. |
| `NEXTAUTH_SECRET` | Una frase larga al azar. |
| `NEXTAUTH_URL` | La dirección de la app, por ejemplo `https://apartados-xyz.vercel.app`. |
| `DOMINIOS_PERMITIDOS` | `mayoreo.biz,febeca.com` |
| `ADMINISTRADORES` | Su correo. Ve todas las casas como Contabilidad y puede importar. |
| `ROBOT_TOKEN` | Otra frase larga al azar. La usa el robot del paso 5. |

Después de cargar las variables, vuelva a publicar: **Deployments › Redeploy**.

## 4. Cargar las casas (5 min por casa)

1. Abra cada libro de apartados en Google Sheets y vaya a **Archivo › Descargar › Microsoft Excel (.xlsx)**.
2. Entre a la app con su cuenta. Verá **Puesta en marcha**.
3. Suba cada archivo con **Incluir movimientos** marcado. Así se importan:
   - el catálogo, los centros de costo, las distribuciones, el plan de cuentas, los terceros y los responsables;
   - la configuración del mes;
   - los vigentes con sus líneas originales, los liberados y el historial.
4. En **Inicio › Datos del mes**, coloque para cada casa el mes, el próximo asiento SFL y las dos tasas.

Más adelante, para actualizar solo el catálogo o los responsables, vaya a **Contabilidad › Importar libro** y deje sin marcar *Incluir movimientos*.

## 5. Robot de correo (10 min)

La app no tiene acceso a Gmail. Un pequeño Apps Script, en la cuenta desde la que deben salir los correos, hace de cartero.

1. Entre a **script.google.com › Nuevo proyecto** y pegue `robot/Robot.gs`.
2. Arriba del archivo, complete `APP_URL` (la dirección de la app) y `ROBOT_TOKEN` (la misma de Vercel).
3. Ejecute **probarConexion** y acepte los permisos. En el registro debe aparecer `✔ Conectado`.
4. Ejecute **activarRobot**. Desde ese momento, el robot:
   - cada 10 minutos envía los correos en cola: cargadores SFL adjuntos, recordatorios y avisos;
   - cada hora lee los avisos de pago y marca ☑ los ID Registro mencionados;
   - cada día cerca de las 8:00 prepara el mes, libera la nómina el último día y deja los recordatorios en cola.
5. En los libros de Google Sheets, desactive los recordatorios y la revisión del correo (menú 📒 Apartados) para que no lleguen correos dobles.

---

## Qué ve cada persona

- **Contabilidad** (los correos de `CORREOS_CONTABILIDAD` de cada casa) y los **administradores**:
  - todas las casas y todas las áreas;
  - datos del mes y generación del apartado;
  - importación de libros y todos los cargadores.
- **Áreas** (los correos de la tabla de responsables de cada casa):
  - solo sus áreas, en las casas donde aparecen;
  - cargan montos y marcan ☑ lo que se pagó;
  - generan su propia liberación y descargan sus cargadores de liberación;
  - no pueden quitar ni anular un apartado obligatorio.

## Probar en una computadora (opcional)

```bash
npm install
cp .env.example .env.local      # y ajuste:
# DATABASE_URL=pglite:./.pglite   (base local dentro de la carpeta, sin Neon)
# ENTRADA_LOCAL=su-correo@mayoreo.biz   (entra sin Google; nunca funciona en Vercel)
npm run dev                     # http://localhost:3000
```

## Estructura

| Archivo | Contenido |
|---|---|
| `lib/motor.ts` | Reparto por centro de costo, conversión Bs/$, líneas y liberación (igual al script). |
| `lib/servicio.ts` | Operaciones: carga, apartado, vigentes, liberación, recordatorios, correo. |
| `lib/importar.ts` y `lib/lectorXlsx.ts` | Importación de los libros de Google Sheets. |
| `lib/sfl.ts` | Cargador dinámico SFL (.xlsx): hojas *Asiento* y *CARGADO*. |
| `app/acciones.ts` | Operaciones del navegador, con usuario y permisos. |
| `app/api/robot/...` | API del robot de correo. |
| `app/api/asientos/[id]` | Descarga del cargador. |
| `public/portal.js` | Pantallas. |
| `db/schema.sql` | Tablas. |
| `tests/motor.test.ts` | Comparación contra el script de Google Sheets. |

## Sugerencia de apartado con componente fijo (actualización v45)

Al ejecutar **Preparar mes**, los códigos del catálogo que tengan un **Monto fijo** configurado pueden recibir un monto sugerido en la carga mensual:

- Componente variable: monto del apartado del mes anterior, menos el componente fijo que ya se había incorporado mediante esta función.
- Componente fijo: valor vigente de `Monto fijo` en el catálogo.
- Monto sugerido: componente variable + componente fijo vigente.

La carga queda precargada, pero no genera asientos por sí sola. Contabilidad puede revisar o modificar el importe antes de ejecutar **Generar apartado**. La observación de la fila identifica la composición del importe sugerido.

Para evitar que el fijo se sume repetidamente, la aplicación conserva el componente fijo aplicado en `cargas.sugerencia_fijo` y `historial_cargas.sugerencia_fijo`. Si se modifica el monto sugerido manualmente, se conserva el fijo configurado y el siguiente período toma como variable la diferencia entre el monto final y ese fijo. Si se cambia el código de una fila, se limpia esa metadata.

En códigos distribuidos por centro de costo, el componente fijo se reparte según la participación de los montos del período anterior; si no hay distribución anterior disponible, se reparte en partes iguales. No se cambia la regla contable, las cuentas, las tasas, la generación de asientos ni el mecanismo de liberación.

La base de datos aplica las columnas nuevas automáticamente al iniciar la aplicación, mediante el esquema idempotente de `lib/db.ts`.

## Cambio de pruebas: Seguros Caracas / HCM

Esta versión incorpora una línea adicional única y configurable para apartados de gasto:

1. En **Distribuciones → Catálogo**, edite el código de Seguros Caracas.
2. Configure **Regla distribución** como `2-DISTRIBUCIÓN FIJA` y **Código distribución** como `HC_TOTAL` para distribuir el gasto según colaboradores de todos los centros participantes (o `HC_SIN_LOG` si Logística debe excluirse).
3. En **Cuenta de línea adicional**, indique `1.1.4.01.1.015` y en **Nombre de línea adicional**, `Retenciones HCM`.
4. Verifique que esa cuenta exista en **Plan de cuentas**.
5. En **Cargar apartados**, introduzca el importe total del gasto en el campo **Monto**. En el campo **Retenciones HCM** introduzca el importe único en dólares informado por Nómina.
6. La vista previa y el asiento deben mostrar el gasto distribuido por colaboradores, una sola línea de retenciones y la contrapartida por el total combinado. La liberación invierte las líneas guardadas del apartado.

Al guardar el catálogo con `HC_TOTAL` o `HC_SIN_LOG`, si el código tenía filas antiguas por centro de costo, la aplicación consolida esas filas en una sola carga y suma los importes existentes de gasto para conservar el total previo. Revise la carga resultante antes de generar el asiento.

## Novedad de la versión 48 · Antigüedad de apartados vigentes

En **Apartados vigentes** se incorpora un resumen interactivo de antigüedad, calculado por diferencia de meses calendario entre el período del apartado y el mes actual del navegador:
- 0–1 meses
- 2 meses
- 3 o más meses

Cada tarjeta muestra cantidad de apartados y saldos en USD y Bs. Al seleccionarla, filtra la tabla sin perder los demás filtros activos (casa, área, período, moneda, tipo, cuenta y búsqueda). La tabla también muestra la antigüedad individual. El filtro es solo de consulta: no modifica estados, importes ni liberaciones.

## Versión 51: registro independiente en Bs y USD

Consulte `CAMBIOS_VERSION_51.md`. La opción se activa por concepto desde Catálogo → Registro en doble moneda. Al activarla, la pantalla de carga presenta campos separados para Bs y USD; ambos importes se distribuyen de forma independiente con los mismos porcentajes y se conservan en el gasto, la contrapartida y la liberación. SFL mantiene la responsabilidad de revalorizar el pasivo.

## Nueva sección · Reservas y contingencias (versión 52)

La sección **Reservas y contingencias** permite cargar el Balance de comprobación y el Mayor analítico 7.1.4; el Mayor 7.1.3.19 es opcional. La distribución de la reserva prudencial se toma directamente del motor existente `HC_TOTAL`, alimentado por **Distribuciones → Colaboradores por centro de costo**. No se mantienen porcentajes paralelos ni se guardan archivos o resultados de procesamiento en la base de datos.

El módulo genera un reporte Excel y un cargador SFL con hojas `Asiento` y `ND`. La cabecera del cargador siempre utiliza `CG / CG / A`, incluso para BEVAL en USD. Consulte `CAMBIOS_VERSION_52_RESERVAS.md` para el detalle y las limitaciones de validación.


### Versión 52.1 · Lector de Mayor
Se amplió la detección de encabezados del Mayor para admitir variantes de Cuenta y Centro de Costo/CC/Departamento, títulos previos y nombres habituales de columnas de débitos y créditos. No se modificó la lógica contable.

### Versión 52.2 · Ajuste del Mayor 7.1.4 y presentación del módulo
- El lector del Mayor 7.1.4 ya no exige ni busca una columna Cuenta: el archivo se procesa como un reporte previamente filtrado.
- El acumulado real de la reserva prudencial se obtiene sumando débitos menos créditos por Centro Costos, tanto en moneda local como en USD.
- Se reconocen variantes de encabezados de moneda local que incluyen Local, Bolívar, Bolívares o Bs, además de Débito/Crédito Dólar.
- Se reorganizó la interfaz del módulo en pasos, con parámetros, archivos de entrada, distribución automática y resultados mejor jerarquizados.
- Se mantienen la distribución HC_TOTAL existente, los cálculos de reservas fijas y la generación de cargadores SFL.

## Versión 52.3 — Reporte de Reservas y Contingencias

El módulo presenta el reporte en dos vistas (reservas fijas y base prudencial), incluye los acumulados anterior/actual y muestra el desglose de la base prudencial. El diseño utiliza una paleta corporativa azul grisácea y pastel, con contraste moderado. El Mayor 7.1.4 se interpreta por Centro Costos y columnas de débitos/créditos en ambas monedas; no requiere columna Cuenta.

Ver `CAMBIOS_VERSION_52_3_REPORTE_RESERVAS.md` para el detalle.


## Actualización 5.6.1: correo espejo PRISMA y liberación parcial de Fletes

Consulte `CAMBIOS_VERSION_56_1_PRISMA_CORREO_FLETES_PARCIALES.md` para el alcance, configuración de `CORREOS_CONTABILIDAD` en PRISMA y actualización requerida de `robot/Robot.gs`.

## V58 — Apartados Global
Ver [CAMBIOS_VERSION_58.md](CAMBIOS_VERSION_58.md) para migración, permisos y dominio.

## V61.3.1 — Ahorro temporal Neon

Ver [GUIA_AHORRO_NEON_V61_3_1.md](GUIA_AHORRO_NEON_V61_3_1.md). La aplicación sigue conectada a Neon y no requiere migración ni nuevas variables en Vercel. El modo ahorro se configura en Apps Script.


## V61.3.2 — Corrección de confirmación del catálogo de amortizaciones

- La confirmación separa el guardado de la actualización visual posterior.
- Si la pantalla falla después de guardar, vuelve a consultar el catálogo y verifica las claves antes de permitir repetir la importación.
- La importación informa en qué etapa falló (lectura, cuentas, proveedores, documentos o verificación).
- El guardado sigue siendo idempotente por clave documental; no crea duplicados al repetir una importación válida.
- No modifica reglas contables, montos ni asientos.
