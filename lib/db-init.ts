// Marcador compatible con el futuro migrador V62. No modifica reglas contables.
import type { Q } from './db';
export const VERSION_NEON = 62;
const MARCA = 'public.apartados_schema_version';
type Tx = (q: Q, script: (sql: string) => Promise<void>) => Promise<void>;
export async function asegurarEsquema(q: Q, tx: (fn: Tx) => Promise<void>, esquema: string) {
  const [tabla] = await q("SELECT to_regclass('public.apartados_schema_version') AS tabla");
  if (tabla?.tabla) {
    const [r] = await q('SELECT version FROM ' + MARCA + ' WHERE id=1');
    if (Number(r?.version) >= VERSION_NEON) return;
  }
  // Varias instancias serverless pueden arrancar a la vez. Solo una instala.
  await tx(async (consulta, script) => {
    await consulta('SELECT pg_advisory_xact_lock(6200613)');
    await script('CREATE TABLE IF NOT EXISTS ' + MARCA + '(id integer PRIMARY KEY CHECK(id=1), version integer NOT NULL)');
    const [r] = await consulta('SELECT version FROM ' + MARCA + ' WHERE id=1');
    if (Number(r?.version) >= VERSION_NEON) return;
    if (Number(r?.version) === 61) {
      await script("ALTER TABLE amortizaciones_documentos ADD COLUMN IF NOT EXISTS cuenta_no_deducible text");
    } else await script(esquema);
    await consulta('INSERT INTO ' + MARCA + '(id,version) VALUES(1,$1) ON CONFLICT(id) DO UPDATE SET version=EXCLUDED.version', [VERSION_NEON]);
  });
}
