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
