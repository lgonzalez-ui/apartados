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

async function crearNeon(url: string): Promise<Db> {
  const mod = await import('@neondatabase/serverless');
  const ws = (await import('ws')).default;
  mod.neonConfig.webSocketConstructor = ws as any;
  const http = mod.neon(url, { fullResults: false });
  const q: Q = async (text, params = []) => (await http.query(text, params as any[])) as any[];
  const conCliente = async <T>(fn: (c: any) => Promise<T>) => {
    const pool = new mod.Pool({ connectionString: url });
    const c = await pool.connect();
    try { return await fn(c); } finally { c.release(); await pool.end(); }
  };
  return {
    q,
    tx: fn => conCliente(async c => {
      await c.query('BEGIN');
      try {
        const r = await fn(async (t, p = []) => (await c.query(t, p)).rows);
        await c.query('COMMIT');
        return r;
      } catch (e) { await c.query('ROLLBACK'); throw e; }
    }),
    script: sql => conCliente(async c => { await c.query(sql); })
  };
}

async function crearPglite(dir: string): Promise<Db> {
  const nombre = '@electric-sql/pglite';
  const { PGlite } = await import(/* webpackIgnore: true */ nombre);
  const pg = dir === 'memoria' ? new PGlite() : new PGlite(path.resolve(dir));
  await pg.waitReady;
  const existe = await pg.query("SELECT to_regclass('public.empresas') AS t");
  if (!(existe.rows[0] as any).t) await pg.exec(esquema());
  return {
    q: async (t, p = []) => (await pg.query(t, p as any[])).rows as any[],
    tx: fn => pg.transaction(async (tx: any) => fn(async (t: string, p: unknown[] = []) => (await tx.query(t, p)).rows)),
    script: async sql => { await pg.exec(sql); }
  };
}

export function esquema(): string { return ESQUEMA; }
