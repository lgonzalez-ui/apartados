-- =====================================================================
--  APARTADOS CONTABLES · esquema de la base de datos (PostgreSQL / Neon)
--  Pegue este archivo completo en Neon › SQL Editor › Run. Se puede
--  volver a ejecutar: solo crea lo que falte.
-- =====================================================================

CREATE TABLE IF NOT EXISTS empresas (
  id          serial PRIMARY KEY,
  codigo      text NOT NULL UNIQUE,            -- FEBECA, BEVAL, SILLACA, PRISMA, OLO VE
  prefijo     text NOT NULL,                   -- FEB, BEV, SIL, PRI, OLO (para los ID Registro)
  activo      boolean NOT NULL DEFAULT true,
  creado_en   timestamptz NOT NULL DEFAULT now()
);

-- V58: aditiva, sin modificar movimientos existentes.
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS unidad text NOT NULL DEFAULT 'MAYOREO';
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS preparada boolean NOT NULL DEFAULT true;
INSERT INTO empresas (codigo,prefijo,unidad,preparada) VALUES
 ('MUNDIAL DE PARTES','MUN','MUNDIAL',false),('COFERSA','COF','COFERSA',false)
 ON CONFLICT (codigo) DO NOTHING;
CREATE TABLE IF NOT EXISTS accesos_unidad (
 email text NOT NULL, unidad text NOT NULL CHECK (unidad IN ('MAYOREO','MUNDIAL','COFERSA')),
 rol text NOT NULL CHECK (rol IN ('ADMIN','CONTABILIDAD','OPERATIVO','DENEGADO')),
 actualizado_por text NOT NULL, actualizado_en timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(email,unidad)
);

-- Parámetros por casa (mismas claves de la hoja CONFIG: PERIODO, TASA_CORPORATIVA, SFL_ASIENTO, ...)
CREATE TABLE IF NOT EXISTS config (
  empresa_id  int  NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  clave       text NOT NULL,
  valor       text NOT NULL DEFAULT '',
  PRIMARY KEY (empresa_id, clave)
);

-- Catálogo de apartados. "datos" guarda la fila completa con los mismos títulos de la hoja CATALOGO.
CREATE TABLE IF NOT EXISTS catalogo (
  empresa_id  int  NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  codigo      text NOT NULL,
  area        text NOT NULL,
  activo      boolean NOT NULL DEFAULT true,
  datos       jsonb NOT NULL,
  PRIMARY KEY (empresa_id, codigo)
);

CREATE TABLE IF NOT EXISTS centros_costo (
  empresa_id    int  NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  cc            text NOT NULL,
  descripcion   text NOT NULL DEFAULT '',
  colaboradores numeric NOT NULL DEFAULT 0,
  es_logistica  boolean NOT NULL DEFAULT false,
  participa     boolean NOT NULL DEFAULT true,
  orden         int  NOT NULL DEFAULT 0,
  PRIMARY KEY (empresa_id, cc)
);

CREATE TABLE IF NOT EXISTS distribuciones (
  empresa_id  int  NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  codigo      text NOT NULL,
  cc          text NOT NULL,
  pct         numeric NOT NULL,
  orden       int  NOT NULL DEFAULT 0,
  PRIMARY KEY (empresa_id, codigo, cc)
);

CREATE TABLE IF NOT EXISTS plan_cuentas (
  empresa_id  int  NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  cuenta      text NOT NULL,
  descripcion text NOT NULL,
  PRIMARY KEY (empresa_id, cuenta)
);

CREATE TABLE IF NOT EXISTS terceros (
  empresa_id   int  NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  nit          text NOT NULL,
  razon_social text NOT NULL DEFAULT '',
  PRIMARY KEY (empresa_id, nit)
);

-- Áreas, quién carga y a quién se le recuerda
CREATE TABLE IF NOT EXISTS responsables (
  empresa_id   int  NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  area         text NOT NULL,
  responsable  text NOT NULL DEFAULT '',
  correos      text NOT NULL DEFAULT '',         -- correos del recordatorio
  usuarios     text NOT NULL DEFAULT '',         -- correos que pueden entrar y cargar
  dias         text NOT NULL DEFAULT '',         -- FIN, FIN-2, 25 ...
  enviar       boolean NOT NULL DEFAULT false,
  PRIMARY KEY (empresa_id, area)
);

-- Lo que cada área carga en el mes (equivale a las pestañas CARGA_*)
CREATE TABLE IF NOT EXISTS cargas (
  id             serial PRIMARY KEY,
  empresa_id     int  NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  area           text NOT NULL,
  codigo         text NOT NULL,
  cc             text NOT NULL DEFAULT '',
  nit            text NOT NULL DEFAULT '',
  monto          numeric,
  ref_manual     text NOT NULL DEFAULT '',
  cuenta_manual  text NOT NULL DEFAULT '',
  observaciones  text NOT NULL DEFAULT '',
  sugerencia_fijo numeric,              -- componente fijo incluido en el monto sugerido; permite evitar duplicarlo al mes siguiente
  monto_adicional numeric,              -- importe manual de una línea adicional única configurada en el catálogo
  estado         text NOT NULL DEFAULT 'PENDIENTE',   -- PENDIENTE | ANULADO
  orden          int  NOT NULL DEFAULT 0,
  actualizado_por text NOT NULL DEFAULT '',
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cargas_emp_area ON cargas (empresa_id, area);
ALTER TABLE cargas ADD COLUMN IF NOT EXISTS sugerencia_fijo numeric;
ALTER TABLE cargas ADD COLUMN IF NOT EXISTS monto_adicional numeric;
ALTER TABLE cargas ADD COLUMN IF NOT EXISTS monto_ves numeric;
ALTER TABLE cargas ADD COLUMN IF NOT EXISTS monto_usd numeric;


-- Trazabilidad de sugerencias mensuales: separa componente variable y fijo
-- para no volver a sumar el fijo sobre un total que ya lo contiene.
CREATE TABLE IF NOT EXISTS sugerencias_apartado (
  empresa_id       int NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  periodo          text NOT NULL,
  codigo           text NOT NULL,
  monto_variable   numeric NOT NULL DEFAULT 0,
  monto_fijo       numeric NOT NULL DEFAULT 0,
  monto_sugerido   numeric NOT NULL DEFAULT 0,
  moneda           text NOT NULL DEFAULT 'USD',
  creado_por       text NOT NULL DEFAULT '',
  creado_en        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa_id, periodo, codigo)
);
CREATE INDEX IF NOT EXISTS sugerencias_apartado_periodo ON sugerencias_apartado (empresa_id, periodo);

-- Asientos generados (uno por número SFL). Sus líneas son las del cargador.
CREATE TABLE IF NOT EXISTS asientos (
  id          serial PRIMARY KEY,
  empresa_id  int  NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  numero      text NOT NULL,
  tipo        text NOT NULL,                    -- APARTADO | LIBERACION
  periodo     text NOT NULL,                    -- NOV.26
  fecha       date NOT NULL,
  grupo       text NOT NULL DEFAULT 'TODO',     -- TODO | GASTO | INGRESO
  lote        text NOT NULL,
  creado_por  text NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  paquete     text NOT NULL DEFAULT 'CG',
  tipo_asiento text NOT NULL DEFAULT 'CG',
  contabilidad text NOT NULL DEFAULT 'A'
);
CREATE INDEX IF NOT EXISTS asientos_emp ON asientos (empresa_id, creado_en DESC);

CREATE TABLE IF NOT EXISTS asiento_lineas (
  id          serial PRIMARY KEY,
  asiento_id  int  NOT NULL REFERENCES asientos(id) ON DELETE CASCADE,
  consecutivo int  NOT NULL,
  nit         text NOT NULL,
  cc          text NOT NULL,
  cuenta      text NOT NULL,
  fuente      text NOT NULL,
  referencia  text NOT NULL,
  d_ves       numeric NOT NULL DEFAULT 0,
  d_usd       numeric NOT NULL DEFAULT 0,
  c_ves       numeric NOT NULL DEFAULT 0,
  c_usd       numeric NOT NULL DEFAULT 0,
  clase       text NOT NULL DEFAULT '',
  codigo      text NOT NULL DEFAULT '',
  descripcion text NOT NULL DEFAULT '',
  razon_social text NOT NULL DEFAULT '',
  id_registro text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS asiento_lineas_asiento ON asiento_lineas (asiento_id, consecutivo);

-- Cada apartado registrado. Liberar no borra nada: cambia el estado a LIBERADO.
CREATE TABLE IF NOT EXISTS apartados (
  id              serial PRIMARY KEY,
  empresa_id      int  NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  id_registro     text NOT NULL,
  area            text NOT NULL,
  periodo         text NOT NULL,
  codigo          text NOT NULL,
  referencia      text NOT NULL DEFAULT '',
  moneda          text NOT NULL,
  clase           text NOT NULL DEFAULT 'GASTO',
  tasa            numeric,
  total_ves       numeric NOT NULL DEFAULT 0,
  total_usd       numeric NOT NULL DEFAULT 0,
  responsable     text NOT NULL DEFAULT '',
  estatus_factura text NOT NULL DEFAULT 'PENDIENTE',
  observaciones   text NOT NULL DEFAULT '',
  liberar         boolean NOT NULL DEFAULT false,
  marcado_por     text NOT NULL DEFAULT '',
  fecha_marca     timestamptz,
  estado          text NOT NULL DEFAULT 'VIGENTE',   -- VIGENTE | LIBERADO
  asiento_id      int REFERENCES asientos(id),       -- asiento del apartado (vacío si vino importado)
  lib_asiento_id  int REFERENCES asientos(id),       -- asiento de la liberación
  lib_periodo     text NOT NULL DEFAULT '',
  lib_fecha       timestamptz,
  lib_por         text NOT NULL DEFAULT '',
  lote            text NOT NULL DEFAULT '',
  creado_en       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, id_registro)
);
CREATE INDEX IF NOT EXISTS apartados_vig ON apartados (empresa_id, estado);

-- Líneas originales de cada apartado (con su Bs y su $): la liberación las invierte tal cual.
CREATE TABLE IF NOT EXISTS lineas (
  id          serial PRIMARY KEY,
  apartado_id int  NOT NULL REFERENCES apartados(id) ON DELETE CASCADE,
  n           int  NOT NULL,
  nit         text NOT NULL DEFAULT '',
  cc          text NOT NULL DEFAULT '',
  cuenta      text NOT NULL,
  descripcion text NOT NULL DEFAULT '',
  fuente      text NOT NULL DEFAULT '',
  referencia  text NOT NULL DEFAULT '',
  d_ves       numeric NOT NULL DEFAULT 0,
  d_usd       numeric NOT NULL DEFAULT 0,
  c_ves       numeric NOT NULL DEFAULT 0,
  c_usd       numeric NOT NULL DEFAULT 0,
  tasa        numeric
);
CREATE INDEX IF NOT EXISTS lineas_apartado ON lineas (apartado_id, n);

-- Historial de lo cargado por las áreas (incluye ANULADOS): evita volver a colocar lo ya gestionado del mes.
CREATE TABLE IF NOT EXISTS historial_cargas (
  id            serial PRIMARY KEY,
  empresa_id    int  NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  periodo       text NOT NULL,
  area          text NOT NULL,
  codigo        text NOT NULL,
  cc            text NOT NULL DEFAULT '',
  nit           text NOT NULL DEFAULT '',
  monto         numeric,
  ref_manual    text NOT NULL DEFAULT '',
  cuenta_manual text NOT NULL DEFAULT '',
  observaciones text NOT NULL DEFAULT '',
  sugerencia_fijo numeric,              -- componente fijo que quedó incluido en el monto final del período
  id_registro   text NOT NULL,                  -- o ANULADO
  usuario       text NOT NULL DEFAULT '',
  fecha         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS historial_emp_per ON historial_cargas (empresa_id, periodo);
ALTER TABLE historial_cargas ADD COLUMN IF NOT EXISTS sugerencia_fijo numeric;
ALTER TABLE historial_cargas ADD COLUMN IF NOT EXISTS monto_ves numeric;
ALTER TABLE historial_cargas ADD COLUMN IF NOT EXISTS monto_usd numeric;

CREATE TABLE IF NOT EXISTS bitacora (
  id          serial PRIMARY KEY,
  empresa_id  int REFERENCES empresas(id) ON DELETE CASCADE,
  fecha       timestamptz NOT NULL DEFAULT now(),
  usuario     text NOT NULL,
  accion      text NOT NULL,
  detalle     text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS bitacora_emp ON bitacora (empresa_id, fecha DESC);

-- Correos por enviar: los envía el robot de Apps Script desde Gmail (con el cargador adjunto).
CREATE TABLE IF NOT EXISTS correos_salida (
  id          serial PRIMARY KEY,
  empresa_id  int REFERENCES empresas(id) ON DELETE CASCADE,
  para        text NOT NULL,
  asunto      text NOT NULL,
  html        text NOT NULL,
  asiento_ids int[] NOT NULL DEFAULT '{}',
  creado_en   timestamptz NOT NULL DEFAULT now(),
  enviado_en  timestamptz,
  error       text NOT NULL DEFAULT '',
  auto_liberacion boolean NOT NULL DEFAULT false,
  gmail_message_id text NOT NULL DEFAULT '',
  erp_confirmado_en timestamptz,
  erp_confirmado_por text NOT NULL DEFAULT ''
);
ALTER TABLE correos_salida ADD COLUMN IF NOT EXISTS auto_liberacion boolean NOT NULL DEFAULT false;
ALTER TABLE correos_salida ADD COLUMN IF NOT EXISTS gmail_message_id text NOT NULL DEFAULT '';
ALTER TABLE correos_salida ADD COLUMN IF NOT EXISTS erp_confirmado_en timestamptz;
ALTER TABLE correos_salida ADD COLUMN IF NOT EXISTS erp_confirmado_por text NOT NULL DEFAULT '';
-- Reconoce liberaciones automáticas históricas ya generadas por el robot.
UPDATE correos_salida SET auto_liberacion = true WHERE auto_liberacion = false AND asunto ILIKE '%CARGADOR SFL LIBERACIÓN%' AND html ILIKE '%Generado por: robot%';
CREATE INDEX IF NOT EXISTS correos_auto_liberacion ON correos_salida (empresa_id, creado_en DESC) WHERE auto_liberacion = true;
CREATE INDEX IF NOT EXISTS correos_pend ON correos_salida (enviado_en) WHERE enviado_en IS NULL;

-- Correos ya revisados por el robot (para no procesarlos dos veces)
CREATE TABLE IF NOT EXISTS correos_revisados (
  mensaje_id  text PRIMARY KEY,
  fecha       timestamptz NOT NULL DEFAULT now()
);

-- Administradores agregados desde la app (además de los de la variable ADMINISTRADORES de Vercel)
CREATE TABLE IF NOT EXISTS administradores (
  email        text PRIMARY KEY,
  agregado_por text NOT NULL DEFAULT '',
  agregado_en  timestamptz NOT NULL DEFAULT now()
);

-- Provisión semanal (en la moneda de cada rubro, Bs o $; se sube a SFL con su cargador y se reversa en el apartado del mes)
CREATE TABLE IF NOT EXISTS provisiones_semanales (
  id serial PRIMARY KEY,
  empresa_id int NOT NULL REFERENCES empresas(id),
  periodo text NOT NULL,
  semana int NOT NULL,
  codigo text NOT NULL,
  monto_usd numeric(18,2) NOT NULL,
  lineas jsonb NOT NULL,
  asiento_sfl text NOT NULL DEFAULT '',
  registrada_por text NOT NULL DEFAULT '',
  registrada_en timestamptz NOT NULL DEFAULT now(),
  reversada boolean NOT NULL DEFAULT false,
  reverso_asiento_id int,
  UNIQUE (empresa_id, periodo, semana, codigo)
);
ALTER TABLE provisiones_semanales ADD COLUMN IF NOT EXISTS asiento_id int;
-- v53.7: provisión también en bolívares. monto_usd queda en 0 si el rubro es en Bs; monto_ves en 0 si es en $. Lo anterior sigue siendo USD.
ALTER TABLE provisiones_semanales ADD COLUMN IF NOT EXISTS moneda text NOT NULL DEFAULT 'USD';
ALTER TABLE provisiones_semanales ADD COLUMN IF NOT EXISTS monto_ves numeric(18,2) NOT NULL DEFAULT 0;
ALTER TABLE asientos ADD COLUMN IF NOT EXISTS anulado_en timestamptz;
-- Arreglo de estados escritos a mano en la base (minúsculas o espacios: «vigente », «Liberado»…)
UPDATE apartados SET estado = UPPER(regexp_replace(estado, '[^A-Za-z]', '', 'g')) WHERE estado !~ '^[A-Z]+$';   -- quita espacios, saltos de línea, tabs, espacios duros
-- Devueltos a VIGENTE a mano después de liberarlos: se limpian los datos de la liberación
UPDATE apartados SET lib_asiento_id = NULL, lib_periodo = '', lib_fecha = NULL, lib_por = '', liberar = false WHERE estado = 'VIGENTE' AND lib_asiento_id IS NOT NULL;
ALTER TABLE asientos ADD COLUMN IF NOT EXISTS anulado_por text NOT NULL DEFAULT '';
ALTER TABLE asientos ADD COLUMN IF NOT EXISTS anulacion_ref text NOT NULL DEFAULT '';
-- Pestaña REBATE (una sola vez por casa): los ingresos por rebate del catálogo pasan del área FIJOS a REBATE, responsable COMPRAS.
WITH pend AS (SELECT id FROM empresas e WHERE e.unidad = 'MAYOREO' AND NOT EXISTS (SELECT 1 FROM config c WHERE c.empresa_id = e.id AND c.clave = 'MIGRADO_REBATE')),
reb AS (
  UPDATE catalogo SET area = 'REBATE', datos = datos || '{"Área": "REBATE", "Responsable": "COMPRAS"}'::jsonb
  WHERE empresa_id IN (SELECT id FROM pend) AND codigo ILIKE '%REBATE%' AND UPPER(TRIM(area)) = 'FIJOS' AND UPPER(COALESCE(datos->>'Tipo', '')) = 'INGRESO'
  RETURNING empresa_id, codigo
),
car AS (UPDATE cargas c SET area = 'REBATE' FROM reb WHERE c.empresa_id = reb.empresa_id AND c.codigo = reb.codigo AND c.area = 'FIJOS' RETURNING c.id),
vig AS (UPDATE apartados a SET area = 'REBATE' FROM reb WHERE a.empresa_id = reb.empresa_id AND a.codigo = reb.codigo AND a.estado = 'VIGENTE' AND a.area = 'FIJOS' RETURNING a.id),
res AS (INSERT INTO responsables (empresa_id, area, responsable) SELECT DISTINCT empresa_id, 'REBATE', 'Compras' FROM reb ON CONFLICT DO NOTHING RETURNING empresa_id)
INSERT INTO config (empresa_id, clave, valor) SELECT id, 'MIGRADO_REBATE', 'SI' FROM pend ON CONFLICT DO NOTHING;
-- PRISMA no usa las áreas de transporte (FLETES) ni REBATE (se puede cambiar en Configuración › «Áreas que no aplican»).
INSERT INTO config (empresa_id, clave, valor) SELECT id, 'AREAS_OCULTAS', 'FLETES, REBATE' FROM empresas WHERE codigo = 'PRISMA' ON CONFLICT DO NOTHING;
-- El área INTERESES pasa a llamarse TESORERIA (se puede volver a ejecutar: solo cambia lo que aún diga INTERESES).
UPDATE catalogo SET area = 'TESORERIA', datos = datos || '{"Área": "TESORERIA"}'::jsonb WHERE UPPER(TRIM(area)) = 'INTERESES' OR UPPER(TRIM(datos->>'Área')) = 'INTERESES';
UPDATE cargas SET area = 'TESORERIA' WHERE area = 'INTERESES';
UPDATE apartados SET area = 'TESORERIA' WHERE area = 'INTERESES';
UPDATE historial_cargas SET area = 'TESORERIA' WHERE area = 'INTERESES';
UPDATE responsables r SET area = 'TESORERIA' WHERE area = 'INTERESES' AND NOT EXISTS (SELECT 1 FROM responsables x WHERE x.empresa_id = r.empresa_id AND x.area = 'TESORERIA');
DELETE FROM responsables WHERE area = 'INTERESES';
UPDATE config SET valor = regexp_replace(valor, 'INTERESES', 'TESORERIA', 'gi') WHERE clave = 'AREAS_OCULTAS' AND valor ILIKE '%INTERESES%';
-- Cambios de monto de un apartado vigente (decisión de gerencia): «corregido en el diario» o «reverso y nuevo asiento».
CREATE TABLE IF NOT EXISTS ajustes_apartado (
  id serial PRIMARY KEY,
  empresa_id int NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  apartado_id int NOT NULL REFERENCES apartados(id) ON DELETE CASCADE,
  modo text NOT NULL,                 -- DIARIO | MAYOR
  asiento_id int REFERENCES asientos(id),
  monto_antes numeric NOT NULL,
  monto_nuevo numeric NOT NULL,
  lineas_antes jsonb NOT NULL,
  totales_antes jsonb NOT NULL,
  motivo text NOT NULL DEFAULT '',
  usuario text NOT NULL DEFAULT '',
  fecha timestamptz NOT NULL DEFAULT now(),
  revertido boolean NOT NULL DEFAULT false
);
-- Patentes: la cuenta del apartado y del gasto real es 7.1.3.04.1.003 (una sola vez por casa; corrige catálogo y líneas de patentes vigentes que quedaron en .900).
WITH pend AS (SELECT id FROM empresas e WHERE e.unidad = 'MAYOREO' AND NOT EXISTS (SELECT 1 FROM config c WHERE c.empresa_id = e.id AND c.clave = 'MIGRADO_PATENTE_003')),
cat AS (UPDATE catalogo SET datos = datos || '{"Cuenta gasto/ingreso": "7.1.3.04.1.003"}'::jsonb
  WHERE empresa_id IN (SELECT id FROM pend) AND codigo ILIKE '%PATENTE%' AND datos->>'Cuenta gasto/ingreso' = '7.1.3.04.1.900' RETURNING empresa_id),
lin AS (UPDATE lineas l SET cuenta = '7.1.3.04.1.003', descripcion = COALESCE((SELECT p.descripcion FROM plan_cuentas p JOIN apartados a2 ON a2.empresa_id = p.empresa_id WHERE a2.id = l.apartado_id AND p.cuenta = '7.1.3.04.1.003'), l.descripcion)
  FROM apartados a WHERE a.id = l.apartado_id AND a.empresa_id IN (SELECT id FROM pend) AND a.codigo ILIKE '%PATENTE%' AND a.estado = 'VIGENTE' AND l.cuenta = '7.1.3.04.1.900' RETURNING l.id),
pc AS (INSERT INTO plan_cuentas (empresa_id, cuenta, descripcion) SELECT id, '7.1.3.04.1.003', 'Impuestos Munic. (Ptte e Inmobiliario)' FROM pend ON CONFLICT DO NOTHING RETURNING empresa_id)
INSERT INTO config (empresa_id, clave, valor) SELECT id, 'MIGRADO_PATENTE_003', 'SI' FROM pend ON CONFLICT DO NOTHING;


-- Liberaciones parciales de Fletes: cada operación conserva el detalle histórico por línea.
CREATE TABLE IF NOT EXISTS liberaciones_fletes_parciales (
  id serial PRIMARY KEY,
  empresa_id int NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  apartado_id int NOT NULL REFERENCES apartados(id) ON DELETE CASCADE,
  monto_usd numeric(18,2) NOT NULL,
  lineas jsonb NOT NULL,
  asiento_id int,
  creado_por text NOT NULL DEFAULT '',
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS liberaciones_fletes_parciales_ap ON liberaciones_fletes_parciales (empresa_id, apartado_id, creado_en);
ALTER TABLE correos_salida ADD COLUMN IF NOT EXISTS adjuntos_json jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE TABLE IF NOT EXISTS reservas_prisma_envios (
  id serial PRIMARY KEY,
  empresa_id int NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  asiento_origen text NOT NULL,
  fecha date NOT NULL,
  correo_id int REFERENCES correos_salida(id) ON DELETE SET NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, asiento_origen, fecha)
);

-- V57: tasas históricas y confirmación SFL
ALTER TABLE provisiones_semanales ADD COLUMN IF NOT EXISTS tasa_corp numeric;
ALTER TABLE provisiones_semanales ADD COLUMN IF NOT EXISTS tasa_bcv numeric;
ALTER TABLE provisiones_semanales ADD COLUMN IF NOT EXISTS confirmado_en timestamptz;
ALTER TABLE provisiones_semanales ADD COLUMN IF NOT EXISTS confirmado_por text;


-- V58.20/V58.22: Auxiliar mensual de anticipos y retenciones de Seguros Caracas.
CREATE TABLE IF NOT EXISTS seguros_caracas_auxiliar (
  id bigserial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  periodo text NOT NULL,
  anticipo_usd numeric(18,2) NOT NULL DEFAULT 0,
  retenciones_hcm_usd numeric(18,2) NOT NULL DEFAULT 0,
  tasa_cierre numeric(18,6),
  facturado boolean NOT NULL DEFAULT false,
  observaciones text NOT NULL DEFAULT '',
  actualizado_por text NOT NULL DEFAULT '',
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, periodo)
);
CREATE INDEX IF NOT EXISTS seguros_caracas_auxiliar_empresa_periodo
  ON seguros_caracas_auxiliar (empresa_id, periodo);


-- V58.26: Auxiliares genéricos de compromisos acumulativos por mes.
CREATE TABLE IF NOT EXISTS auxiliares_compromisos (
  id bigserial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  concepto text NOT NULL,
  proveedor text NOT NULL DEFAULT '',
  periodo text NOT NULL,
  monto_mensual numeric(18,2) NOT NULL DEFAULT 0,
  moneda text NOT NULL DEFAULT 'USD',
  frecuencia_facturacion text NOT NULL DEFAULT 'MENSUAL',
  momento_facturacion text NOT NULL DEFAULT 'VENCIDA',
  facturado boolean NOT NULL DEFAULT false,
  observaciones text NOT NULL DEFAULT '',
  actualizado_por text NOT NULL DEFAULT '',
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, concepto, periodo)
);
CREATE INDEX IF NOT EXISTS auxiliares_compromisos_empresa_periodo
  ON auxiliares_compromisos (empresa_id, periodo, facturado);


-- V58.29: Auxiliar acumulativo de utilidades por centro de costo y mes.
CREATE TABLE IF NOT EXISTS utilidades_auxiliar (
  id bigserial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  codigo text NOT NULL,
  periodo text NOT NULL,
  cc text NOT NULL,
  monto_usd numeric(18,2) NOT NULL DEFAULT 0,
  facturado boolean NOT NULL DEFAULT false,
  observaciones text NOT NULL DEFAULT '',
  actualizado_por text NOT NULL DEFAULT '',
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, codigo, periodo, cc)
);
CREATE INDEX IF NOT EXISTS utilidades_auxiliar_empresa_periodo
  ON utilidades_auxiliar (empresa_id, periodo, codigo);


-- Módulo de amortización de cargos diferidos (pruebas iniciales).
CREATE TABLE IF NOT EXISTS amortizaciones_procesos (
  id bigserial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  periodo text NOT NULL CHECK (periodo ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  datos jsonb NOT NULL DEFAULT '{}'::jsonb,
  actualizado_por text NOT NULL DEFAULT '',
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, periodo)
);
CREATE INDEX IF NOT EXISTS amortizaciones_procesos_empresa_periodo ON amortizaciones_procesos(empresa_id,periodo DESC);


-- V59.8: catálogo maestro de clasificación de amortizaciones, alimentado desde AMORTIZACION BS revisada.
CREATE TABLE IF NOT EXISTS amortizaciones_catalogo (
  id bigserial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  nit text NOT NULL,
  proveedor text NOT NULL DEFAULT '',
  tipo text NOT NULL DEFAULT 'GASTO',
  cuenta_gasto text NOT NULL DEFAULT '',
  centro_costo text NOT NULL DEFAULT '',
  contrapartida text NOT NULL DEFAULT '',
  referencia_patron text NOT NULL DEFAULT '',
  fuente text NOT NULL DEFAULT 'AMORTIZACION BS',
  activo boolean NOT NULL DEFAULT true,
  actualizado_por text NOT NULL DEFAULT '',
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, nit, cuenta_gasto, centro_costo, tipo, referencia_patron)
);
CREATE INDEX IF NOT EXISTS amortizaciones_catalogo_empresa_nit
 ON amortizaciones_catalogo (empresa_id, nit);
-- Migración aditiva: conserva el catálogo anterior como histórico.
CREATE TABLE IF NOT EXISTS amortizaciones_documentos (
  empresa_id integer NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  clave text NOT NULL,
  nit text NOT NULL,
  proveedor text NOT NULL DEFAULT '',
  referencia text NOT NULL DEFAULT '',
  tipo text NOT NULL,
  cuenta text NOT NULL,
  cc text NOT NULL,
  contrapartida text NOT NULL,
  inicio text NOT NULL CHECK (inicio ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  meses integer NOT NULL CHECK (meses BETWEEN 1 AND 120),
  fuente text NOT NULL DEFAULT 'AMORTIZACION BS',
  actualizado_por text NOT NULL DEFAULT '',
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa_id, clave)
);
CREATE INDEX IF NOT EXISTS amortizaciones_documentos_nit ON amortizaciones_documentos(empresa_id,nit);
-- V61.3.15: una segunda cuenta opcional para reparto fiscal 50/50.
ALTER TABLE amortizaciones_documentos ADD COLUMN IF NOT EXISTS cuenta_no_deducible text;

-- Compatibilidad con la provisión semanal HCM (columna ya utilizada por lib/provision.ts).
ALTER TABLE provisiones_semanales ADD COLUMN IF NOT EXISTS hcm_mensual numeric;

-- V60: historial inmutable de cargadores semanales; no se considera registrado hasta confirmación SFL.
CREATE TABLE IF NOT EXISTS amortizaciones_envios (
  id bigserial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  periodo text NOT NULL, fecha date NOT NULL, asiento text NOT NULL,
  semana integer NOT NULL CHECK (semana BETWEEN 1 AND 4),
  estado text NOT NULL DEFAULT 'GENERADO' CHECK (estado IN ('GENERADO','CONFIRMADO','ANULADO')),
  datos jsonb NOT NULL, creado_por text NOT NULL, creado_en timestamptz NOT NULL DEFAULT now(),
  confirmado_por text, confirmado_en timestamptz, correo_id int REFERENCES correos_salida(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS amortizaciones_envios_asiento ON amortizaciones_envios(empresa_id,asiento) WHERE estado <> 'ANULADO';
CREATE UNIQUE INDEX IF NOT EXISTS amortizaciones_envios_abierto ON amortizaciones_envios(empresa_id) WHERE estado='GENERADO';

-- V61.1: reglas de amortización por empresa, configuraciones editables.
CREATE TABLE IF NOT EXISTS amortizaciones_reglas (
  empresa_id int NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  codigo text NOT NULL,
  cambios jsonb NOT NULL DEFAULT '{}'::jsonb,
  actualizado_por text NOT NULL DEFAULT '',
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa_id,codigo)
);

-- V61.2: autorización manual acumulada por documento y período, sin cuota automática.
CREATE TABLE IF NOT EXISTS amortizaciones_mercadeo (
 empresa_id integer NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
 periodo text NOT NULL CHECK (periodo ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 clave text NOT NULL, bs numeric(20,2) NOT NULL CHECK (bs>=0),
 usd numeric(20,2) NOT NULL CHECK (usd>=0), cc text NOT NULL DEFAULT '',
 nota text NOT NULL DEFAULT '', actualizado_por text NOT NULL DEFAULT '',
 actualizado_en timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (empresa_id,periodo,clave)
);
