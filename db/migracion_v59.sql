-- V59: persistencia del módulo de amortización de cargos diferidos.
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
