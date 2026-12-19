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
