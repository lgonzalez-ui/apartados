// Copia db/schema.sql dentro de lib/esquema.ts (así viaja con la app a Vercel).
import fs from 'node:fs';
const sql = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
fs.writeFileSync(new URL('../lib/esquema.ts', import.meta.url), '// Generado por scripts/esquema.mjs a partir de db/schema.sql. No editar a mano.\nexport const ESQUEMA = ' + JSON.stringify(sql) + ';\n');
