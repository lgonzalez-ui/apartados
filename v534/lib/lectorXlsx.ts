/**
 * Lector de .xlsx que solo toma los valores de las celdas (texto, números, verdadero/falso y el
 * resultado de las fórmulas). No le afectan notas, validaciones ni formatos del archivo.
 * Las fechas llegan como número de serie de Excel; el importador las convierte donde corresponde.
 */
import JSZip from 'jszip';

const ent = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (m, e) => {
  const t: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
  if (t[e]) return t[e];
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  return m;
});
const textos = (xml: string) => { let s = ''; xml.replace(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t\s*\/>/g, (_m, t) => { s += t ? ent(t) : ''; return ''; }); return s; };
const col = (ref: string) => { const m = ref.match(/^[A-Z]+/)!; return m[0].split('').reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1; };

export async function leerXlsxValores(buf: ArrayBuffer | Buffer): Promise<Record<string, unknown[][]>> {
  const zip = await JSZip.loadAsync(buf as any);
  const leer = async (p: string) => { const f = zip.file(p.replace(/^\//, '')); return f ? f.async('string') : ''; };
  const compartidos: string[] = [];
  const ss = await leer('xl/sharedStrings.xml');
  ss.replace(/<si>([\s\S]*?)<\/si>/g, (_m, si) => { compartidos.push(textos(si)); return ''; });
  const wbXml = await leer('xl/workbook.xml'), rels = await leer('xl/_rels/workbook.xml.rels');
  const destino: Record<string, string> = {};
  rels.replace(/<Relationship\b([^>]*)\/?>/g, (_m, a) => {
    const id = (a.match(/\bId="([^"]+)"/) || [])[1], t = (a.match(/\bTarget="([^"]+)"/) || [])[1];
    if (id && t) destino[id] = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
    return '';
  });
  const out: Record<string, unknown[][]> = {};
  const hojas: { nombre: string; ruta: string }[] = [];
  wbXml.replace(/<sheet\b([^>]*)\/?>/g, (_m, a) => {
    const nombre = ent((a.match(/\bname="([^"]*)"/) || [])[1] || ''), rid = (a.match(/\br:id="([^"]+)"/) || [])[1];
    if (nombre && rid && destino[rid]) hojas.push({ nombre, ruta: destino[rid] });
    return '';
  });
  for (const h of hojas) {
    const xml = await leer(h.ruta);
    const filas: unknown[][] = [];
    xml.replace(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, (_m, ra, cuerpo) => {
      const r = parseInt((ra.match(/\br="(\d+)"/) || [])[1] || String(filas.length + 1), 10) - 1;
      const fila: unknown[] = [];
      (cuerpo || '').replace(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, (_c: string, ca: string, cc: string) => {
        const ref = (ca.match(/\br="([A-Z]+\d+)"/) || [])[1];
        const j = ref ? col(ref) : fila.length;
        const t = (ca.match(/\bt="([^"]+)"/) || [])[1] || 'n';
        const v = cc ? (cc.match(/<v>([\s\S]*?)<\/v>/) || [])[1] : undefined;
        let val: unknown = '';
        if (t === 's') val = v !== undefined ? compartidos[parseInt(v, 10)] ?? '' : '';
        else if (t === 'inlineStr') val = textos(cc || '');
        else if (t === 'str') val = v !== undefined ? ent(v) : '';
        else if (t === 'b') val = v === '1';
        else if (t === 'e') val = v !== undefined ? ent(v) : '';
        else val = v !== undefined && v !== '' ? Number(v) : '';
        fila[j] = val;
        return '';
      });
      for (let k = 0; k < fila.length; k++) if (fila[k] === undefined) fila[k] = '';
      filas[r] = fila;
      return '';
    });
    for (let i = 0; i < filas.length; i++) if (!filas[i]) filas[i] = [];
    out[h.nombre] = filas;
  }
  return out;
}
