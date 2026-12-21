# Apartados Global — V58

Base: V57 (provisión acumulativa en ambas monedas). No se modifican sus cálculos.

## Despliegue seguro
1. Hacer respaldo o rama de prueba de Neon. Conservar el proyecto Vercel y el repositorio actuales. No crear otra base ni cambiar DATABASE_URL, NEXTAUTH_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET o ROBOT_TOKEN.
2. Ejecutar `db/migracion_v58.sql` en Neon SQL Editor (base existente V57). Es aditiva e idempotente: agrega clasificación y estado a empresas, registra dos empresas vacías y crea accesos_unidad. Los IDs actuales no cambian. El esquema completo también incorpora la migración para instalaciones nuevas.
3. Subir los archivos del ZIP al repositorio existente y probar en Preview con una rama de Neon. Revisar la compilación y probar con usuarios de distintos roles. No usar producción hasta validar.
4. En Vercel > Settings > Domains, agregar `apartados-global.vercel.app` al mismo proyecto si está disponible. Mantener dominio anterior durante la transición. No es necesario renombrar el repositorio ni el proyecto.
5. En Google Cloud Console > cliente OAuth web, agregar origen autorizado `https://apartados-global.vercel.app` y URI de redirección `https://apartados-global.vercel.app/api/auth/callback/google`. Mantener los anteriores durante la transición.
6. En Vercel > Settings > Environment Variables actualizar NEXTAUTH_URL a `https://apartados-global.vercel.app` (Production); conservar las otras variables. Agregar los dominios de correo reales de las nuevas empresas a DOMINIOS_PERMITIDOS cuando se conozcan, sin eliminar los actuales. No inventar dominios de correo. Redeploy.
7. En Apps Script del robot, cambiar APP_URL a `https://apartados-global.vercel.app`, sin cambiar ROBOT_TOKEN. No crear un segundo robot ni duplicar disparadores. Probar inicio de sesión, descarga de cargador y correo de prueba. Retirar dominio anterior solo después de verificar.

## Permisos
- Administradores previos (variable ADMINISTRADORES y tabla administradores) pasan a ser corporativos. Revisar esa lista antes de habilitar usuarios nuevos. Solo corporativos pueden asignar accesos por unidad.
- Mayoreo mantiene permisos anteriores si no hay asignación explícita. Nuevas unidades deniegan por defecto. ADMIN y CONTABILIDAD conceden acceso a todas las casas de la unidad; OPERATIVO requiere asignación en Responsables por área de la empresa. DENEGADO revoca el acceso legado, excepto administradores corporativos. Para retirar acceso corporativo, quitarlo de la tabla y/o variable de entorno correspondiente.
- Configuración > Accesos por unidad permite guardar una asignación por correo y unidad. Repetir para cada unidad. Recargar el portal después de cambios. El servidor valida cada operación; las descargas y reportes también consultan los permisos. Los reportes consolidados se limitan a una unidad. Recuperaciones PRISMA conserva su flujo Mayoreo, exige acceso contable a las casas involucradas.
- Mundial y COFERSA quedan con preparada=false. Se puede configurar y cargar maestros, pero no operar asientos ni ejecutar robot. No se activan automáticamente al importar. La activación queda para una versión posterior, tras validar moneda, cuentas, reglas, cargador y legislación. Reservas específicas de Mayoreo no se habilitan en nuevas unidades.
- Importación: se exige una sola fila EMPRESA en CONFIG y coincidencia con casa seleccionada si hay una. No usar carga completa en una casa con movimientos existentes sin respaldo.

## Identidad
COFERSA #009EE3 (guía tipográfica p.12); logo recortado de esa página, provisional. Myriad Pro no incluida por licencia; se conserva fuente del portal. Mundial de Partes: logo WebP suministrado convertido a PNG, verde BEVAL #CCDB2A provisional. No se altera identidad de Mayoreo.

## Validaciones
Sintaxis JS y transpilación TS/TSX verificadas. Pruebas de permisos con consultas simuladas: `npm run test:unidades`. No se ejecutó compilación completa, pruebas PGlite/Neon ni despliegue: npm ci offline no pudo recuperar zip-stream y otras dependencias no están instaladas. Probar con datos de copia y usuarios reales antes de producción. No se modificó Neon, Vercel, GitHub, Google OAuth ni Apps Script en vivo.
