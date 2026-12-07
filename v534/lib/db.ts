/**
 * Acceso a la base de datos.
 *  - Producción (Vercel): Neon, con DATABASE_URL=postgresql://...
 *  - Pruebas locales: PGlite (Postgres dentro del proceso), con DATABASE_URL=pglite:./.pglite
 * Todas las consultas son SQL normal con parámetros $1, $2...
 */
import path from 'node:path';
import { ESQUEMA } from './esquema';

export type Q = (text: string, params?: unknown[]) => Promise<any[]>;
export interface Db {
  q: Q;
  tx<T>(fn: (q: Q) => Promise<T>): Promise<T>;
  script(sql: string): Promise<void>;
}

// Una sola conexión por proceso (las rutas y las acciones del servidor se empaquetan por separado).
const G = globalThis as unknown as { __apartadosDb?: Promise<Db> | null };

export function db(): Promise<Db> {
  if (!G.__apartadosDb) G.__apartadosDb = crear().catch(e => { G.__apartadosDb = null; throw e; });
  return G.__apartadosDb;
}

async function crear(): Promise<Db> {
  const url = process.env.DATABASE_URL || '';
  if (!url) throw new Error('Falta DATABASE_URL (la cadena de conexión de Neon).');
  return url.startsWith('pglite:') ? crearPglite(url.slice(7)) : crearNeon(url);
}

/**
 * Neon (o cualquier Postgres) con el controlador estándar "pg" por TCP.
 * Se quita "channel_binding=require" de la cadena: Neon la incluye, pero algunos controladores cortan la conexión con ella.
 */
async function crearNeon(url: string): Promise<Db> {
  const { Pool } = (await import('pg')).default as typeof import('pg');
  // pg-connection-string (incluido en pg) advierte que los modos legacy
  // prefer/require/verify-ca ahora son alias de verify-full. Normalizamos
  // explícitamente la URL para mantener validación de certificado y hostname,
  // sin cambiar el nivel de seguridad ni depender de cómo lo interprete pg.
  const segura = url.replace(/([?&]sslmode=)(prefer|require|verify-ca)(?=(&|#|$))/ig, '$1verify-full');
  const limpia = segura.replace(/([?&])channel_binding=[^&]*&?/i, '$1').replace(/[?&]$/, '');
  const pool = new Pool({ connectionString: limpia, max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 15000 });
  pool.on('error', () => { /* conexión inactiva cerrada por el servidor: el pool abre otra */ });
  // Al arrancar, crea las tablas que falten (las versiones nuevas de la app pueden agregar tablas). Si falla, sigue igual.
  try { await pool.query(esquema()); } catch { /* otra instancia la está creando al mismo tiempo */ }
  const q: Q = async (text, params = []) => (await pool.query(text, params as any[])).rows;
  return {
    q,
    tx: async fn => {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        try {
          // Una transacción usa una sola conexión: las consultas se ponen en fila (aunque se pidan a la vez).
          let fila: Promise<unknown> = Promise.resolve();
          const qtx: Q = (t, p = []) => {
            const r = fila.then(() => c.query(t, p as any[])).then(x => x.rows);
            fila = r.catch(() => { });
            return r;
          };
          const r = await fn(qtx);
          await c.query('COMMIT');
          return r;
        } catch (e) { await c.query('ROLLBACK').catch(() => { }); throw e; }
      } finally { c.release(); }
    },
    script: async sql => { await pool.query(sql); }
  };
}

async function crearPglite(dir: string): Promise<Db> {
  const nombre = '@electric-sql/pglite';
  const { PGlite } = await import(/* webpackIgnore: true */ nombre);
  const pg = dir === 'memoria' ? new PGlite() : new PGlite(path.resolve(dir));
  await pg.waitReady;
  await pg.exec(esquema());   // crea lo que falte
  return {
    q: async (t, p = []) => (await pg.query(t, p as any[])).rows as any[],
    tx: fn => pg.transaction(async (tx: any) => fn(async (t: string, p: unknown[] = []) => (await tx.query(t, p)).rows)),
    script: async sql => { await pg.exec(sql); }
  };
}

export function esquema(): string { return ESQUEMA; }
