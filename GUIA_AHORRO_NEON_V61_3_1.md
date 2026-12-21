# Apartados Global V61.3.1 · Optimización temporal de Neon

Versión de contingencia para el cierre de diciembre de 2026, mientras IT define la infraestructura corporativa. **No es una migración a Supabase.** Conserva el DATABASE_URL de Neon y las reglas contables de la versión 61.3. La V62 de migración queda aparte.

## 1. Acción inmediata: robot de correo (no requiere publicar el ZIP)

El robot anterior hacía una consulta de salida cada 10 minutos y solicitaba remitentes cada hora, todo el día, todos los días. Con el modo ahorro, se mantienen las operaciones de usuarios y la tarea diaria, pero se restringen los sondeos programados que no son indispensables fuera del horario.

1. Entra al proyecto Apps Script **existente** del robot con la cuenta que creó sus activadores. No crees un segundo robot.
2. Guarda una copia privada del código actual (contiene APP_URL y ROBOT_TOKEN). Espera a que terminen las ejecuciones en curso; preferiblemente después de la tarea diaria. Copia el código actualizado de robot/Robot.gs (también se entrega como Robot_Ahorro_Neon.gs). Conserva exactamente los valores actuales de APP_URL y ROBOT_TOKEN en las primeras líneas. No compartas ese archivo con valores reales.
3. En Configuración del proyecto → Propiedades de la secuencia de comandos (Script properties), agrega:

| Propiedad | Valor sugerido |
|---|---|
| MODO_AHORRO_NEON | SI |
| NEON_HORA_INICIO | 7 |
| NEON_HORA_FIN | 19 |
| NEON_DIAS_SIN_SONDEO | fechas confirmadas sin operación, separadas por coma, YYYY-MM-DD |
| NEON_DIAS_CON_SONDEO | fechas excepcionales de sábado/domingo con operación, YYYY-MM-DD |

Solo MODO_AHORRO_NEON es obligatoria. El horario predeterminado es 07:00–19:00 Caracas, lunes a viernes. Las fechas no se presuponen automáticamente. Por ejemplo, si confirmas que tu equipo no trabaja el 25 de diciembre, puedes poner 2026-12-25; agrega otros días únicamente cuando se confirme que no deben hacerse sondeos. Una fecha de pausa prevalece si aparece en ambas listas. No programes el 31 de diciembre como día sin sondeo si se hará cierre.

4. Guarda los cambios y ejecuta **activarRobot** una sola vez. Esta función reemplaza los disparadores del robot del usuario actual (no realiza envíos ni conexiones a la base). En Activadores comprueba que queden exactamente:
   - enviarCorreosProgramado: cada 30 min;
   - revisarCorreoProgramado: cada 1 hora;
   - tareaDiaria: todos los días alrededor de las 08:00, hora Caracas.
   Si otros usuarios también instalaron sus propios disparadores, coordina con ellos para evitar duplicados. No borres automatizaciones ajenas.
5. Ejecuta **estadoAhorroNeon** para ver el horario y los activadores (sin conexión a la base). Ejecuta **probarConexion** una vez en horario hábil para verificar el acceso y la cola. Si hay correos urgentes, utiliza **enviarCorreos** manualmente; para buscar pagos, **revisarCorreo** manualmente. Evita ejecutarlos en paralelo con el activador habitual.

### Qué continúa funcionando

- La aplicación puede utilizarse a cualquier hora, incluyendo feriados y fines de semana. No se restringen los servidores ni los usuarios.
- La tarea diaria se ejecuta SIEMPRE, incluyendo los días de pausa de sondeos. Contiene preparación mensual, liberación automática de nómina, recordatorios, provisión semanal, amortización semanal y salida de correos. No la desactives ni la ejecutes redundantemente.
- Fuera de horario no se consultan las colas desde los sondeos automáticos; los pendientes permanecen en cola para la siguiente ejecución. Se mantiene toda la configuración y la ventana de búsqueda de correo previa. Los envíos o revisiones urgentes disponen de ejecución manual. No hay garantía de entrega inmediata fuera de horario.
- No se modifican importes, cuentas, distribuciones, períodos, correos ya enviados ni estados de amortización.
- Para recuperar el funcionamiento anterior, cambia MODO_AHORRO_NEON a NO y vuelve a ejecutar activarRobot (10 min y 24/7). El código anterior también es compatible con el servidor de la V61.3.

## 2. Publicar la V61.3.1 en Vercel

El robot actualizado ya puede utilizarse con V61.3. Esta segunda etapa reduce las consultas y la carga de catálogos cuando sí se conecta a Neon.

1. Conserva un respaldo y un commit de V61.3. Si tienes que generar un respaldo adicional, hazlo durante una ventana de uso de la base.
2. Descomprime apartados_v61_3_1_ahorro_neon.zip y sube su contenido a tu rama de actualización de Apartados Global. No subas contraseñas ni archivos de entorno privado.
3. Verifica el build de Vercel. **Conserva todas las variables de entorno**, especialmente DATABASE_URL de Neon, Google y ROBOT_TOKEN. No apuntes a Supabase ni cambies las credenciales. Evita nuevos despliegues Preview que usen Neon productivo innecesariamente.
4. Despliega en una pausa corta de trabajo. El primer arranque realiza el mismo SQL de instalación histórica de la V61.3 una sola vez, de forma transaccional, y registra una marca técnica compatible con la V62. En arranques posteriores no repite la instalación. No debes ejecutar manualmente el SQL Editor de Neon.
5. Comprueba una vez: acceso, datos de mes, totales de vigentes, cargador histórico, historial de amortizaciones y permisos de las cuatro casas. Luego prueba la bandeja del robot sin generar duplicados ni cargar asientos de prueba en Softland.
6. Si el despliegue no funciona, vuelve al commit/despliegue V61.3 y conserva el modo ahorro del robot. No borrar ni modificar directamente los datos.

## 3. Efecto estimado (no medición real de CU)

El 80% de una cuota mensual de 100 CU-h deja 20 CU-h si el consumo aún no ha cambiado. Las horas CU no son horas de reloj. Si todo funcionara a 0.25 CU, equivaldrían a unas 80 horas activas; si el compute usa más CU, serán menos.

Sondeos programados sin contar tarea diaria, operaciones de usuario, correos efectivamente enviados ni otras automatizaciones:

| Sondeo | V61.3 / semana | Modo ahorro / semana sin feriados |
|---|---:|---:|
| Salida de correo | 1.008 | 120 |
| Remitentes (revisión cada hora) | 168 | 60 |
| Total | 1.176 | 180 |

Reducción teórica de sondeos: 84,7%. Los disparadores restringidos siguen ejecutándose en Apps Script pero salen antes de llamar a Vercel/Neon cuando están fuera del horario. La reducción de CU-h **no** es equivalente: depende del tiempo activo, las consultas, los usuarios, el escalado y el solapamiento entre sondeos. La tarea diaria sigue ejecutándose.

Neon Free suspende el cómputo al alcanzar el límite del proyecto; la inactividad permite escalado a cero después de aproximadamente cinco minutos. Comprueba Usage → cómputo y fin del ciclo de facturación, preferiblemente una vez al día. Si el consumo se aproxima al 90–95% y no está lista la alternativa corporativa, coordina un plan de pago temporal con IT para no paralizar el cierre. No borres datos, proyectos ni ramas.

Referencias: https://neon.com/pricing ; https://neon.com/docs/introduction/plans ; https://developers.google.com/apps-script/reference/script/clock-trigger-builder
