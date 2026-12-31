/* Portal de apartados: interfaz del navegador. Habla con el servidor por window.__rpc (ver app/Puente.tsx). */
(function () {
'use strict';
/* ================= utilidades ================= */
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Números como en SFL: punto decimal y coma de miles (1,234,567.8900). Los cálculos y cargadores usan 4 decimales.
const fmt = (v, d = 2) => (v === '' || v == null || isNaN(v)) ? '' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtIn = v => (v === '' || v == null || isNaN(v)) ? '' : Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
/** Lee un monto escrito: 1,234.56 (como SFL). También entiende 1.234,56 o 12,5 por costumbre: el último separador con 1-2 o 4 decimales es el decimal. */
const parseNum = s => {
  if (typeof s === 'number') return s; s = String(s || '').trim().replace(/\s|\$|Bs/gi, ''); if (!s) return '';
  const tc = s.lastIndexOf(','), tp = s.lastIndexOf('.');
  if (tc >= 0 && tp >= 0) s = tc > tp ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (tc >= 0) s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (tp >= 0 && /^-?\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s); return isNaN(n) ? NaN : n; };
const sum = (a, f) => a.reduce((s, x) => s + (Number(f(x)) || 0), 0);
const fechaHora = t => { const d = new Date(t); return d.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' }); };
let pend = 0;
function cargando(d) { pend += d; $('#loading').style.display = pend > 0 ? 'block' : 'none'; }
async function unwrap(p) {
  cargando(1);
  try { const x = await p; if (!x || !x.ok) throw new Error((x && x.error) || 'Error'); return x.r; }
  catch (e) { if (/sesión venció|Unauthorized/i.test(e.message)) { location.href = '/entrar'; } throw e; }
  finally { cargando(-1); }
}
/* ---------- Columnas con ancho ajustable: arrastre el borde derecho del título. Se recuerda en este navegador. ---------- */
const clavesAncho = th => { const t = th.closest('table'), sec = th.closest('section'); return 'ancho:' + (sec ? sec.id : 'x') + ':' + (t.dataset.tabla || '') + ':' + [...th.parentNode.children].indexOf(th); };
function anchosGuardados() { try { return JSON.parse(localStorage.getItem('apartados.anchos') || '{}'); } catch { return {}; } }
function prepararColumnas(raiz) {
  const g = anchosGuardados();
  raiz.querySelectorAll('.tw table thead th').forEach(th => {
    if (th.querySelector('.rz')) return;
    const h = document.createElement('span'); h.className = 'rz'; h.title = 'Arrastre para cambiar el ancho'; th.appendChild(h);
    const w = g[clavesAncho(th)]; if (w) { th.style.width = w + 'px'; th.style.minWidth = w + 'px'; }
  });
}
document.addEventListener('mousedown', e => {
  const h = e.target.closest && e.target.closest('.rz'); if (!h) return;
  e.preventDefault(); const th = h.parentNode, x0 = e.clientX, w0 = th.getBoundingClientRect().width;
  const mover = ev => { const w = Math.max(50, Math.round(w0 + ev.clientX - x0)); th.style.width = w + 'px'; th.style.minWidth = w + 'px'; };
  const soltar = () => { document.removeEventListener('mousemove', mover); document.removeEventListener('mouseup', soltar);
    try { const g = anchosGuardados(); g[clavesAncho(th)] = Math.round(th.getBoundingClientRect().width); localStorage.setItem('apartados.anchos', JSON.stringify(g)); } catch { } };
  document.addEventListener('mousemove', mover); document.addEventListener('mouseup', soltar);
});
document.addEventListener('dblclick', e => { const h = e.target.closest && e.target.closest('.rz'); if (!h) return; const th = h.parentNode; th.style.width = ''; th.style.minWidth = '';
  try { const g = anchosGuardados(); delete g[clavesAncho(th)]; localStorage.setItem('apartados.anchos', JSON.stringify(g)); } catch { } });
new MutationObserver(() => { const m = document.querySelector('main'); if (m) prepararColumnas(m); }).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('input', e => { if (e.target.matches && e.target.matches('textarea.obs')) { e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 2 + 'px'; } });

/** Operaciones que solo leen: si la conexión falla se pueden repetir sin riesgo. */
const SOLO_LECTURA = ['inicio', 'carga', 'vigentes', 'previaApartado', 'previaLiberacion', 'asientos', 'distribuciones', 'catalogo', 'simularItem', 'cuentas', 'bandeja', 'parametros', 'responsables'];
const esFallaRed = e => /failed to fetch|fetch failed|networkerror|load failed|unexpected response|server action|network/i.test(String(e && e.message || e));
function mensajeRed(op) {
  return 'No se pudo comunicar con el servidor (se cortó la conexión o la aplicación se acaba de actualizar). Recargue la página con F5 y vuelva a intentarlo.' +
    (SOLO_LECTURA.indexOf(op) < 0 ? ' Antes de repetir, revise «Cargadores SFL» y «Vigentes» para confirmar que la operación no quedó hecha y no duplicarla.' : '');
}
/** Ejecuta una operación del servidor sobre una casa. Si falla la red: reintenta una vez las de solo lectura. */
const call = async (emp, op, ...args) => {
  try { return await unwrap(window.__rpc(emp, op, args)); }
  catch (e) {
    if (!esFallaRed(e)) throw e;
    if (SOLO_LECTURA.indexOf(op) >= 0) {
      await new Promise(r => setTimeout(r, 1500));
      try { return await unwrap(window.__rpc(emp, op, args)); } catch (e2) { if (!esFallaRed(e2)) throw e2; }
    }
    throw new Error(mensajeRed(op));
  }
};
/** Sin el aviso de "cargando" (para la vista previa mientras se escribe). */
const callSilencioso = async (emp, op, ...args) => { const x = await window.__rpc(emp, op, args); if (!x || !x.ok) throw new Error((x && x.error) || 'Error'); return x.r; };
/** La misma operación en varias casas a la vez. */
const callAll = (op, emps, ...args) => Promise.all(emps.map(emp => call(emp, op, ...args).then(r => ({ emp, r }), e => ({ emp, err: e.message }))));
/** Una tras otra (para generar asientos). */
async function callSeq(op, emps, ...args) { const out = []; for (const emp of emps) { try { out.push({ emp, r: await call(emp, op, ...args) }); } catch (e) { out.push({ emp, err: e.message }); } } return out; }
function msg(t, tipo = 'ok') { $('#msg').innerHTML = t ? `<div class="msg ${tipo}">${esc(t)}</div>` : ''; }
const fallo = e => msg(e.message || String(e), 'err');
function modal(html) { $('#modal').innerHTML = html; $('#modalBg').style.display = 'flex'; }
function cerrar() { $('#modalBg').style.display = 'none'; }
$('#modalBg').addEventListener('click', e => { if (e.target.id === 'modalBg') cerrar(); });
/** Identidad de cada filial (logos en /marcas y su color de marca). */
// Colores tomados de los Design System de cada filial: acento, hover, foco, suave, borde suave, texto sobre acento, texto de acento.
const MARCAS = {
  FEBECA: { k: 'febeca', acento: '#009ee3', hover: '#0082ba', foco: '#4dbbeb', suave: '#f0f9fd', suaveBorde: '#bfe7f8', sobre: '#ffffff', texto: '#006591' },
  BEVAL: { k: 'beval', acento: '#ccdb2a', hover: '#adba1f', foco: '#d3e23f', suave: '#f8fbe6', suaveBorde: '#e5f095', sobre: '#000000', texto: '#5b640f' },
  SILLACA: { k: 'sillaca', acento: '#e5007d', hover: '#bd0067', foco: '#ec4d9e', suave: '#fdf0f7', suaveBorde: '#f9bcd9', sobre: '#ffffff', texto: '#940051' },
  PRISMA: { k: 'prisma', acento: '#c6c6c6', hover: '#a8a8a8', foco: '#a8a8a8', suave: '#f9fafb', suaveBorde: '#e2e2e2', sobre: '#000000', texto: '#4a4a4a' }
};
MARCAS.COFERSA = {...MARCAS.FEBECA, k:'cofersa'};
MARCAS['MUNDIAL DE PARTES'] = {...MARCAS.BEVAL, k:'mundial'};
const NEUTRO = { acento: '#000000', hover: '#2b2b2b', foco: '#8a8a8a', suave: '#eeeeee', suaveBorde: '#c6c6c6', sobre: '#ffffff', texto: '#000000' };
const marca = emp => MARCAS[String(emp || '').toUpperCase()] || null;
const tag = emp => { const m = marca(emp); return `<span class="emp">${m ? `<img src="/marcas/${m.k}-isotipo.png" alt="">` : ''}${esc(emp)}</span>`; };
function aplicarMarca() {
  const m = marca(S.emp) || (!S.emp && S.unidad === 'MAYOREO' ? {...NEUTRO, k:'mayoreo'} : null), img = $('#hLogo'), c = m || NEUTRO, r = document.documentElement.style;
  if (img) { if (m) { img.src = `/marcas/${m.k}-color.png`; img.alt = S.emp || 'Mayoreo'; img.hidden = false; } else { img.hidden = true; img.removeAttribute('src'); } }
  document.body.classList.toggle('con-marca', !!m);
  [['--acento', c.acento], ['--acento-hover', c.hover], ['--acento-foco', c.foco], ['--acento-suave', c.suave], ['--acento-suave-borde', c.suaveBorde], ['--sobre-acento', c.sobre], ['--texto-acento', c.texto]].forEach(([k, v]) => r.setProperty(k, v));
}
const descarga = a => `<a target="_blank" href="/api/asientos/${a.id}">⬇ ${esc(a.numero)}</a>`;
function asientosHtml(r) {
  if (!r || !r.asientos || !r.asientos.length) return '';
  return '<p class="links">Cargador SFL: ' + r.asientos.map(a => descarga(a) + ` <span class="muted">(${a.lineas} líneas)</span>`).join(' · ') +
    '</p><p class="muted">También se envía por correo a Contabilidad.</p>';
}

/* ================= estado ================= */
const S = { emps: [], usuario: '', admin: false, emp: '', ini: {}, carga: null, cargaEmp: '', area: null, cambios: {}, nuevos: [], vig: [], vigMeta: {}, filtro: { emp: '', area: '', per: '', q: '', solo: false, mon: '', tipo: '', cta: '', antig: '' }, orden: { k: '', d: 1 }, contaEmp: '', amortResultado: null, amortPeriodo: '' };
const todas = () => S.emp === '';
const empsVista = () => todas() ? S.emps.map(e => e.empresa) : [S.emp];
const empInfo = emp => S.emps.find(e => e.empresa === emp) || { areas: [], conta: false };
const empsConta = () => empsVista().filter(e => empInfo(e).conta);
let vista = 'inicio';

$('#nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) ir(b.dataset.v); });
function ir(v) {
  if (vista === 'carga' && v !== 'carga' && hayCambios() && !confirm('Tiene cambios sin guardar en la carga. ¿Salir sin guardar?')) return;
  if (vista === 'dist' && v !== 'dist' && distSucio() && !confirm('Tiene cambios sin guardar en la distribución. ¿Salir sin guardar?')) return;
  vista = v; msg(''); aplicarMarca();
  document.querySelectorAll('#nav button').forEach(b => { b.classList.toggle('on', b.dataset.v === v); if (b.dataset.v === v && $('#hTitulo')) $('#hTitulo').textContent = b.textContent.trim(); });
  document.querySelectorAll('main section').forEach(s => s.hidden = s.id !== 'v-' + v);
  $('#bar').style.display = 'none'; $('#bar').dataset.modo = '';
  ({ inicio: verInicio, carga: verCarga, vig: verVig, conta: verConta, correos: verCorreos, prov: verProv, recup: verRecup, amort: verAmort, bit: verBit, ayuda: verAyuda, carg: verCarg, reservas: verReservas, dist: verDist, cfg: verCfg, roles: verRoles })[v]().catch(fallo);
}

async function arrancar() {
  let d;
  try { d = await unwrap(window.__misEmpresas()); }
  catch (e) {
    if (/does not exist|no existe/i.test(e.message)) { pantallaInstalar(true); return; }
    $('#v-inicio').innerHTML = `<div class="card empty">${esc(e.message)}</div>`; return;
  }
  S.usuario = d.usuario; S.admin = d.admin; S.allEmps = d.empresas; S.emps = d.empresas;
  $('#hUser').textContent = d.usuario;
  if (!S.emps.length) {
    if (d.admin) { pantallaInstalar(false); return; }
    $('#v-inicio').innerHTML = `<div class="card empty">Su usuario (${esc(d.usuario)}) no tiene casas asignadas.<br>Pida a Contabilidad que lo agregue como responsable de su área.</div>`;
    $('#hEmp').style.display = 'none'; return;
  }
  $('#hUnidad').onclick = () => { if (!confirmarSalidaUnidad()) return; location.href = '/?unidades=1'; };
  const u = new URLSearchParams(location.search).get('unidad');
  if (!u || !S.allEmps.some(e=>e.unidad===u)) { elegirUnidad(); return; }
  S.unidad = u; S.emps = S.allEmps.filter(e=>e.unidad===u);
  $('#hUnidad').textContent = NOMBRES_UNIDAD[u] + ' · Cambiar';
  const sel = $('#hEmp');
  sel.innerHTML = (S.emps.length > 1 ? '<option value="">Todas las casas de la unidad</option>' : '') + S.emps.map(e => `<option>${esc(e.empresa)}</option>`).join('');
  S.emp = S.emps.length > 1 ? '' : S.emps[0].empresa; sel.value = S.emp;
  sel.onchange = () => {
    if (!confirmarSalidaUnidad()) { sel.value = S.emp; return; }
    S.emp = sel.value; S.filtro.emp = ''; S.cambios = {}; S.nuevos = []; recordarCasa(S.emp); ir('inicio');
  };
  const previa = leerCasa();
  if (S.emps.length > 1 && (previa === null || (previa !== '' && !S.emps.some(e => e.empresa === previa)))) { elegirCasa(); return; }
  if (S.emps.length > 1) { S.emp = previa; sel.value = previa; }
  ir('inicio');
}
const NOMBRES_UNIDAD = {MAYOREO:'Mayoreo',MUNDIAL:'Mundial de Partes',COFERSA:'COFERSA'};
function confirmarSalidaUnidad() { return !((vista==='carga' && hayCambios()) || (vista==='dist' && distSucio())) || confirm('Tiene cambios sin guardar. ¿Salir?'); }
function elegirUnidad() {
  $('#nav').style.display='none'; $('#hEmp').style.display='none'; document.querySelector('.side-lbl').style.display='none'; $('#hUnidad').hidden=true;
  $('#hTitulo').textContent='Apartados Global';
  const us = Object.keys(NOMBRES_UNIDAD).filter(u=>S.allEmps.some(e=>e.unidad===u));
  $('#v-inicio').innerHTML = `<div class="elegir"><h2>Seleccione su unidad de negocio</h2><p class="muted">Solo se muestran las unidades autorizadas.</p><div class="casas-grid unidades-grid">${us.map(u=>`<button class="casa-card" data-unidad="${u}" aria-label="${esc(NOMBRES_UNIDAD[u])}" title="${esc(NOMBRES_UNIDAD[u])}" style="--acento-casa:${u==='COFERSA'?'#009EE3':u==='MUNDIAL'?'#CCDB2A':'#000000'}"><img class="casa-logo" src="/marcas/${u==='MAYOREO'?'mayoreo':u==='MUNDIAL'?'mundial':'cofersa'}-color.png" alt=""></button>`).join('')}</div></div>`;
  $('#v-inicio').querySelectorAll('[data-unidad]').forEach(b=>b.onclick=()=>location.href='/?unidad='+b.dataset.unidad);
}
document.addEventListener('click', e => { if (e.target.closest('a[href="/api/auth/signout"]')) try { Object.keys(sessionStorage).filter(k=>k.startsWith('apartados.casa')).forEach(k=>sessionStorage.removeItem(k)); } catch { } });
function leerCasa() { try { return sessionStorage.getItem('apartados.casa.'+S.unidad); } catch { return null; } }
function recordarCasa(c) { try { sessionStorage.setItem('apartados.casa.'+S.unidad, c); } catch { } }
function elegirCasa() {
  $('#nav').style.display = 'none'; $('#hEmp').style.display = 'none'; $('#hPer').style.display = 'none'; document.querySelector('.side-lbl').style.display = 'none'; if ($('#hTitulo')) $('#hTitulo').textContent = 'Elegir casa'; S.emp = ''; aplicarMarca(); $('#bar').style.display = 'none';
  document.querySelectorAll('main section').forEach(s => s.hidden = s.id !== 'v-inicio');
  const rol = e => e.conta ? 'Contabilidad' : e.areas.length === 1 ? 'Área ' + e.areas[0] : e.areas.length + ' áreas';
  $('#v-inicio').innerHTML = `<div class="elegir"><h2>¿Con qué casa va a trabajar?</h2><p class="muted">Puede cambiarla luego en el selector «Casa» de la izquierda.</p>
    <div class="casas-grid">${S.emps.map(e => `<button class="casa-card" data-casa="${esc(e.empresa)}"${marca(e.empresa) ? ` style="--acento-casa:${marca(e.empresa).acento}"` : ''}>${marca(e.empresa) ? `<img src="/marcas/${marca(e.empresa).k}-color.png" alt="${esc(e.empresa)}" class="casa-logo">` : `<b>${esc(e.empresa)}</b>`}<span class="muted">${esc(rol(e))}</span></button>`).join('')}</div>
    <p style="margin-top:22px"><button class="btn" data-casa="">Ver todas las casas juntas (consolidado)</button></p></div>`;
  $('#v-inicio').querySelectorAll('[data-casa]').forEach(b => b.onclick = () => {
    S.emp = b.dataset.casa; $('#hEmp').value = S.emp; recordarCasa(S.emp);
    $('#nav').style.display = ''; $('#hEmp').style.display = ''; $('#hPer').style.display = ''; document.querySelector('.side-lbl').style.display = ''; ir('inicio');
  });
}
function mostrarPendiente() {
  aplicarMarca(); $('#hTitulo').textContent=NOMBRES_UNIDAD[S.unidad]; $('#hPer').textContent=''; $('#bar').style.display='none';
  document.querySelectorAll('main section').forEach(s=>s.hidden=s.id!=='v-inicio');
  document.querySelectorAll('#nav button').forEach(b=>b.style.display=(b.dataset.v==='inicio'||(b.dataset.v==='cfg'&&S.emps.some(e=>e.adminUnidad)))?'':'none');
  $('#v-inicio').innerHTML=`<div class="card"><h2>${esc(NOMBRES_UNIDAD[S.unidad])}</h2><p>Unidad creada. Pendiente de carga y validación de datos contables. La generación de asientos y el robot están deshabilitados.</p>${S.emps.some(e=>e.conta)?formImportar():''}</div>`;
  ligarImportar();
}
function encabezado() {
  $('#navConta').style.display = empsConta().length || S.admin ? '' : 'none';
  $('#navCorreos').style.display = empsConta().length || S.admin ? '' : 'none';
  $('#navDist').style.display = S.emps.some(e => e.conta) ? '' : 'none';
  $('#navReservas').style.display = empsConta().length ? '' : 'none';
  $('#navProv').style.display = S.emps.some(e => e.conta) ? '' : 'none';
  $('#navRecup').style.display = S.unidad !== 'MAYOREO' ? (empsConta().length ? '' : 'none') : (S.emps.some(e => e.empresa === 'PRISMA' && e.conta) ? '' : 'none');
  $('#navRoles').style.display = S.admin ? '' : 'none';
  $('#navCfg').style.display = S.emps.some(e=>e.adminUnidad) ? '' : 'none';
  $('#navBit').style.display = empsConta().length ? '' : 'none';
  const pers = [...new Set(empsVista().map(e => S.ini[e] && S.ini[e].per).filter(Boolean))];
  $('#hPer').textContent = pers.length ? 'Mes ' + pers.join(' · ') : '';
  $('#hUser').textContent = S.usuario + (empsConta().length ? ' · Contabilidad' : '');
  aplicarMarca();
}

/* ================= instalación (base vacía) ================= */
function pantallaInstalar(sinTablas) {
  $('#hEmp').style.display = 'none';
  $('#v-inicio').innerHTML = `<div class="card" style="max-width:640px"><h2>Puesta en marcha</h2>
    ${sinTablas ? `<p>La base de datos todavía no tiene las tablas.</p><p><button class="btn pri" id="bInstalar">1 · Crear las tablas</button></p>` : '<p>La base de datos está lista.</p>'}
    <p>${sinTablas ? '2' : '1'} · Importe el libro de cada casa (en Google Sheets: Archivo › Descargar › Microsoft Excel).</p>
    ${formImportar()}</div>`;
  const b = $('#bInstalar');
  if (b) b.onclick = async () => { b.disabled = true; const r = await fetch('/api/instalar', { method: 'POST' }).then(x => x.json()); if (!r.ok) { msg(r.error, 'err'); b.disabled = false; return; } msg('Tablas creadas. Ahora importe los libros.'); pantallaInstalar(false); };
  ligarImportar();
}
function formImportar() {
  const casa = S.emp && empsConta().indexOf(S.emp) >= 0 ? S.emp : '';
  return `<div class="card" style="margin-bottom:12px"><h3>1. Descargue la plantilla</h3>
    <p class="muted" style="margin:0 0 10px">Excel con instrucciones, listas desplegables y notas en cada columna. Se llena y se vuelve a importar aquí abajo.</p>
    <div class="row" style="margin:0">${casa ? `<a class="btn pri" href="/api/plantilla?casa=${encodeURIComponent(casa)}">Descargar datos actuales de ${esc(casa)}</a>` : ''}<a class="btn" href="/api/plantilla">Descargar plantilla en blanco (casa nueva)</a></div>
    <p class="muted" style="margin:10px 0 0">La casa del archivo (<b>EMPRESA</b> en CONFIG) debe coincidir con la seleccionada si hay una casa activa. Cada pestaña que traiga el archivo reemplaza esos datos; si no quiere tocar una, bórrela del archivo.</p></div>
  <form id="fImp" class="card" style="background:#fafbfc"><h3>2. Importe el archivo</h3>
    <input type="file" id="iArch" accept=".xlsx" required>
    <div style="margin:10px 0" class="muted">
      <label style="display:block;margin:4px 0"><input type="radio" name="iModo" value="maestros" checked> <b>Solo maestros</b>: catálogo, centros, distribuciones, cuentas, RIF y responsables. Cada pestaña que traiga reemplaza la de la casa.</label>
      <label style="display:block;margin:4px 0"><input type="radio" name="iModo" value="agregar"> <b>Agregar sin borrar</b>: suma los apartados vigentes del archivo a los que ya hay y completa el catálogo (solo cambia las columnas que vengan llenas). No borra nada.</label>
      <label style="display:block;margin:4px 0"><input type="radio" name="iModo" value="completa" id="iMov"> <b>Carga inicial completa</b>: reemplaza TODOS los vigentes, liberados, cargas e historial de esa casa. Úsela solo al arrancar una casa.</label></div>
    <button class="btn pri" type="submit">Importar libro</button><div id="impRes" style="margin-top:10px"></div></form>`;
}
function ligarImportar() {
  const f = $('#fImp'); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault();
    const arch = $('#iArch').files[0]; if (!arch) return;
    if ($('#iMov').checked && !confirm('Se reemplazarán los vigentes, liberados y cargas de la casa del archivo. ¿Continuar?')) return;
    const fd = new FormData(); fd.append('archivo', arch); if (S.emp) fd.append('destino',S.emp); fd.append('movimientos', $('#iMov').checked ? 'si' : 'no'); fd.append('modo', (document.querySelector('[name=iModo]:checked') || {}).value || 'maestros');
    cargando(1);
    try {
      const r = await fetch('/api/importar', { method: 'POST', body: fd }).then(x => x.json());
      if (!r.ok) throw new Error(r.error);
      $('#impRes').innerHTML = `<div class="msg ok">${esc(r.r.empresa)} importada: ${Object.entries(r.r.conteo).map(([k, v]) => esc(k) + ' ' + v).join(' · ')}</div>` +
        (r.r.avisos.length ? `<div class="msg info">${r.r.avisos.slice(0, 20).map(esc).join('<br>')}</div>` : '') + '<p><a class="btn" href="/">Recargar el portal</a></p>';
    } catch (x) { $('#impRes').innerHTML = `<div class="msg err">${esc(x.message)}</div>`; }
    finally { cargando(-1); }
  };
}

/* ================= INICIO ================= */
async function verInicio() {
  encabezado();
  const rs = await callAll('inicio', empsVista());
  rs.forEach(x => { if (x.r) S.ini[x.emp] = x.r; });
  encabezado();
  let h = S.emps.some(e=>e.preparada===false) ? '<div class="msg info">Unidad en parametrización. Puede consultar y configurar los módulos. La generación contable y los correos automáticos permanecen bloqueados. Los cálculos y etiquetas de moneda requieren adaptación local.</div>' : '';
  const errs = rs.filter(x => x.err);
  if (errs.length) h += `<div class="msg err">${errs.map(x => esc(x.emp + ': ' + x.err)).join('<br>')}</div>`;
  const ok = rs.filter(x => x.r).map(x => x.r);
  const filaArea = (d, a, i) => `<tr><td>${i === 0 ? tag(d.empresa) + ' <span class="muted">' + esc(d.per) + '</span>' : ''}</td><td><b>${esc(a.area)}</b></td>
    <td>${a.faltan.length ? `<span class="pill p-red" title="${esc(a.faltan.join(', '))}">${a.faltan.length} por cargar</span>` : '<span class="pill p-green">al día</span>'}</td>
    <td class="num">${a.vigentes}</td><td class="num">${fmt(a.usd)}</td><td class="num">${fmt(a.ves)}</td><td class="num">${a.marcados || ''}</td>
    <td style="white-space:nowrap"><button class="btn sm pri" data-carga="${esc(d.empresa)}|${esc(a.area)}">Cargar</button> <button class="btn sm" data-vig="${esc(d.empresa)}|${esc(a.area)}">Vigentes</button></td></tr>`;
  if (todas()) {
    const A = ok.flatMap(d => d.areas);
    h += `<div class="grid" style="margin-bottom:18px">
      <div class="card"><div class="muted">Obligatorios por cargar</div><div class="big">${sum(A, a => a.faltan.length)}</div><div class="muted">${ok.map(d => esc(d.empresa) + ' ' + sum(d.areas, a => a.faltan.length)).join(' · ')}</div></div>
      <div class="card"><div class="muted">Apartados vigentes</div><div class="big">${sum(A, a => a.vigentes)}</div><div class="muted">$ ${fmt(sum(A, a => a.usd))} · Bs ${fmt(sum(A, a => a.ves))}</div></div>
      <div class="card"><div class="muted">Marcados para liberar</div><div class="big">${sum(A, a => a.marcados)}</div><div class="muted">en ${ok.filter(d => sum(d.areas, a => a.marcados)).length} casa(s)</div></div></div>`;
  }
  h += `<div class="tw sec"><table><thead><tr><th>Casa</th><th>Área</th><th>Por cargar</th><th class="num">Vigentes</th><th class="num">$</th><th class="num">Bs</th><th class="num">Marcados</th><th></th></tr></thead><tbody>`;
  ok.forEach(d => d.areas.forEach((a, i) => { h += filaArea(d, a, i); }));
  h += '</tbody></table></div>';
  if (!todas()) ok.forEach(d => d.areas.filter(a => a.faltan.length).forEach(a => {
    h += `<div class="card" style="margin-bottom:10px"><h3>${esc(a.area)} · obligatorios por cargar</h3><ul class="compact">${a.faltan.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  }));
  const dc = ok.filter(d => d.conta);
  if (dc.length) {
    h += `<div class="sec"><h2>Datos del mes</h2><div class="tw cfg"><table><thead><tr><th>Casa</th><th>Mes del asiento</th><th>Próximo asiento SFL</th><th>Tasa corporativa</th><th>Tasa BCV cierre</th></tr></thead><tbody>
      ${dc.map(d => `<tr data-emp="${esc(d.empresa)}"><td>${tag(d.empresa)}</td><td><input type="month" class="cPer" value="${esc(d.periodoISO)}"></td><td><input class="cAsi" value="${esc(d.asiento)}" placeholder="CG00003467"></td>
        <td><input class="cCorp" inputmode="decimal" value="${d.tasaCorp ? fmt(d.tasaCorp, 4) : ''}"></td><td><input class="cBcv" inputmode="decimal" value="${d.tasaBcv ? fmt(d.tasaBcv, 4) : ''}"></td></tr>`).join('')}
      </tbody></table></div><div class="row" style="margin-top:10px">${dc.length > 1 ? '<button class="btn" id="bCopiar">Copiar mes y tasas de la primera fila a todas</button>' : ''}<button class="btn pri" id="bCfg">Guardar datos del mes</button></div></div>`;
  }
  $('#v-inicio').innerHTML = h;
  $('#v-inicio').querySelectorAll('[data-carga]').forEach(b => b.onclick = () => { const [e, a] = b.dataset.carga.split('|'); S.cargaEmp = e; S.area = a; ir('carga'); });
  $('#v-inicio').querySelectorAll('[data-vig]').forEach(b => b.onclick = () => { const [e, a] = b.dataset.vig.split('|'); S.filtro.emp = todas() ? e : ''; S.filtro.area = a; ir('vig'); });
  if ($('#bCopiar')) $('#bCopiar').onclick = () => { const f = document.querySelectorAll('.cfg tbody tr'), p = f[0]; f.forEach(tr => ['.cPer', '.cCorp', '.cBcv'].forEach(c => tr.querySelector(c).value = p.querySelector(c).value)); };
  if ($('#bCfg')) $('#bCfg').onclick = () => guardarCfg().catch(fallo);
}
async function guardarCfg() {
  const out = [];
  for (const tr of document.querySelectorAll('.cfg tbody tr')) {
    const emp = tr.dataset.emp;
    try { await call(emp, 'guardarConfig', { periodo: tr.querySelector('.cPer').value, asiento: tr.querySelector('.cAsi').value, tasaCorp: tr.querySelector('.cCorp').value.trim() ? parseNum(tr.querySelector('.cCorp').value) : '', tasaBcv: tr.querySelector('.cBcv').value.trim() ? parseNum(tr.querySelector('.cBcv').value) : '' }); out.push(emp + ': guardado'); }
    catch (e) { out.push(emp + ': ERROR · ' + e.message); }
  }
  await verInicio();
  msg('Datos del mes:\n' + out.join('\n'), out.some(x => x.indexOf('ERROR') >= 0) ? 'err' : 'ok');
}

/* ================= CARGA ================= */
const COLS = {
  normal: [['monto', 'Monto'], ['ref_manual', 'Referencia (opcional)'], ['observaciones', 'Observaciones'], ['estado', 'Estado']],
  porCC: [['cc', 'Centro de costo'], ['monto', 'Monto'], ['cuenta_manual', 'Cuenta (opcional)'], ['observaciones', 'Observaciones'], ['estado', 'Estado']],
  nit: [['nit', 'NIT proveedor'], ['monto', 'Monto'], ['ref_manual', 'Referencia (opcional)'], ['observaciones', 'Observaciones'], ['estado', 'Estado']]
};
function hayCambios() { return Object.keys(S.cambios).length > 0 || S.nuevos.some(n => n.codigo); }
async function verCarga() {
  const emps = empsVista().filter(e => empInfo(e).areas.length);
  if (!emps.length) { $('#v-carga').innerHTML = '<div class="card empty">No tiene áreas asignadas.</div>'; return; }
  if (emps.indexOf(S.cargaEmp) < 0) S.cargaEmp = emps[0];
  const areas = empInfo(S.cargaEmp).areas;
  if (areas.indexOf(S.area) < 0) S.area = areas[0];
  S.carga = await call(S.cargaEmp, 'carga', S.area); S.cambios = {}; S.nuevos = []; S.hcmControl = null;
  const hcmOpt = (S.carga.opciones || []).find(o => String(o.cuentaAdicional || '').trim() === '1.1.4.01.1.015');
  if (hcmOpt) { try { const pv = await call(S.cargaEmp, 'provision', 0); const hf = (pv.filas || []).find(f => f.codigo === hcmOpt.cod && f.hcm); S.hcmControl = hf ? { codigo: hf.codigo, moneda: hf.moneda, monto: hf.hcmBase } : { codigo: hcmOpt.cod, moneda: hcmOpt.moneda || 'USD', monto: null }; } catch (_) { S.hcmControl = { codigo: hcmOpt.cod, moneda: hcmOpt.moneda || 'USD', monto: null }; } try { S.hcmAux = await call(S.cargaEmp, 'leerAuxiliarSegurosCaracas'); } catch (_) { S.hcmAux = []; }
    // El apartado mensual se alimenta del auxiliar: suma únicamente meses aún no facturados.
    const pendientes = (S.hcmAux || []).filter(x => !x.facturado);
    const anticipoAcum = pendientes.reduce((a,x) => a + Number(x.anticipo_usd || 0), 0);
    const retencionesAcum = pendientes.reduce((a,x) => a + Number(x.retenciones_hcm_usd || 0), 0);
    S.hcmAuxResumen = { anticipo: anticipoAcum, retenciones: retencionesAcum, gasto: anticipoAcum - retencionesAcum, meses: pendientes.length };
    const filaSeguro = (S.carga.filas || []).find(f => f.codigo === hcmOpt.cod);
    if (filaSeguro) {
      S.cambios['r' + filaSeguro.id] = Object.assign({}, S.cambios['r' + filaSeguro.id] || {}, { monto: anticipoAcum, monto_adicional: retencionesAcum });
    } else if (pendientes.length) {
      const nueva = { codigo: hcmOpt.cod, cc: '', nit: '', monto: anticipoAcum, monto_adicional: retencionesAcum, ref_manual: '', cuenta_manual: '', observaciones: 'Importes tomados del auxiliar mensual de Seguros Caracas', estado: 'PENDIENTE' };
      S.nuevos.push(nueva);
    }
  }
  S.utilCodigo = (S.area === 'PERSONAL' ? ((S.carga.opciones || []).find(o => /UTILIDAD/i.test(String(o.cod || '') + ' ' + String(o.cuenta || '') + ' ' + String(o.nombre || '')))?.cod || (S.carga.filas || []).find(f => /UTILIDAD/i.test(String(f.codigo || '') + ' ' + String(f.nombre || '') + ' ' + String(f.descripcion || '')))?.codigo || 'UTILIDADES CONVENCIONALES') : null) || null;
  S.utilAux = [];
  if (S.utilCodigo) { try { S.utilAux = await call(S.cargaEmp, 'leerAuxiliarUtilidades', S.utilCodigo); } catch (_) { S.utilAux = []; } }
  if (S.utilCodigo && (S.utilAux||[]).length) {
    const pendientes=(S.utilAux||[]).filter(x=>!x.facturado);
    for (const f of (S.carga.filas||[]).filter(x=>x.codigo===S.utilCodigo)) {
      const total=pendientes.filter(x=>x.cc===f.cc).reduce((a,x)=>a+Number(x.monto_usd||0),0);
      if(total>0) S.cambios['r'+f.id]=Object.assign({},S.cambios['r'+f.id]||{},{monto:total});
    }
  }
  pintarCarga();
}
function pintarCarga() {
  const d = S.carga, opts = d.opciones, emp = S.cargaEmp;
  const emps = empsVista().filter(e => empInfo(e).areas.length);
  const cols = d.porCC ? COLS.porCC : d.nit ? COLS.nit : COLS.normal;
  const thAnt = `<th class="num" title="Lo que se apartó en ${esc(d.perAnt || '')} (en la moneda del apartado). Debajo: el saldo que sigue vigente hoy, si es distinto.">Apartado ${esc(d.perAnt || 'mes anterior')}</th>`;
  // Referencia del mes anterior: monto apartado, saldo vigente hoy si cambió y aviso de acumulado del ejercicio.
  const celAnt = (f, nuevo) => {
    if (nuevo) { const o = opts.find(x => x.cod === f.codigo); if (!o) return '<td></td>'; f = { codigo: o.cod, ant: o.ant, antTotal: o.ant, vigente: o.vigente, acum: o.acum }; }
    const sim = /^VES$/i.test((opts.find(o => o.cod === f.codigo) || {}).moneda || '') ? 'Bs ' : '$ ';
    const vig = f.vigente != null && Math.abs((f.vigente || 0) - (f.antTotal || 0)) >= 0.005 ? `<div class="muted" style="font-size:12px" title="Saldo de este apartado que sigue vigente hoy">vigente hoy ${sim}${fmt(f.vigente)}</div>` : '';
    return `<td class="num" style="white-space:nowrap">${f.ant != null ? `<b>${sim}${fmt(f.ant)}</b>` : '<span class="muted" title="No se apartó el mes anterior">—</span>'}${f.acum ? '<div><span class="pill p-blue" title="Acumula en el ejercicio: este es el acumulado; escriba solo el monto del mes y la herramienta suma">acumulado</span></div>' : ''}${vig}</td>`;
  };
  let h = (emps.length > 1 ? `<div class="row tabs-area emps">${emps.map(e => `<button class="${e === emp ? 'on' : ''}" data-emp="${esc(e)}">${esc(e)}</button>`).join('')}</div>` : '') +
    `<div class="row tabs-area">${empInfo(emp).areas.map(a => `<button class="${a === d.area ? 'on' : ''}" data-area="${esc(a)}">${esc(a)}</button>`).join('')}</div>
    <h2>${tag(emp)} ${esc(d.area)}</h2>
    <p class="muted">Escriba el monto de cada apartado. Los marcados <span class="lock">Obligatorio</span> no se pueden quitar.${d.porCC ? ' En esta área cada apartado trae una fila por centro de costo: escriba el monto de cada centro y deje en blanco los que no apliquen.' : ''}${d.nit ? ' El NIT del proveedor es obligatorio.' : ''}</p>
    ${S.hcmControl ? `<details class="card" style="margin:14px 0;padding:12px 16px;border:1px solid #cbd5e1"><summary style="cursor:pointer;font-weight:700;padding:6px 0">Auxiliar mensual · Seguros Caracas <span class="muted" style="font-weight:400">— ver / editar meses y acumulados</span></summary><div style="padding-top:10px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><h3 style="margin:0">Control de anticipos y retenciones</h3><p class="muted" style="margin:4px 0">Puedes registrar varios meses, incluso anteriores al mes activo. Guarda cada mes por separado; el gasto neto se calcula automáticamente y queda guardado.</p></div><span class="badge">USD</span></div>
      <div class="tw"><table class="rv-report-table"><thead><tr><th>Mes</th><th class="num">Anticipo</th><th class="num">Retenciones HCM</th><th class="num">Gasto neto</th><th>Factura</th><th>Acción</th></tr></thead><tbody>${(S.hcmAux||[]).map((x,i)=>`<tr><td>${esc(x.periodo)}</td><td class="num">${fmt(Number(x.anticipo_usd))}</td><td class="num">${fmt(Number(x.retenciones_hcm_usd))}</td><td class="num"><b>${fmt(Number(x.gasto_neto_usd))}</b></td><td>${x.facturado?'Facturado':'Pendiente'}</td><td><button type="button" class="btn" data-sc-edit="${i}">Editar</button></td></tr>`).join('') || '<tr><td colspan="6">Aún no hay meses registrados.</td></tr>'}</tbody></table></div>
      <div style="display:grid;grid-template-columns:repeat(3,minmax(130px,1fr));gap:10px;margin:12px 0">
        <div class="card" style="padding:10px"><div class="muted">Anticipos pendientes</div><b>$${fmt(S.hcmAuxResumen?.anticipo || 0)}</b></div>
        <div class="card" style="padding:10px"><div class="muted">Retenciones pendientes</div><b>$${fmt(S.hcmAuxResumen?.retenciones || 0)}</b></div>
        <div class="card" style="padding:10px"><div class="muted">Gasto neto pendiente</div><b>$${fmt(S.hcmAuxResumen?.gasto || 0)}</b></div>
      </div>
      <p class="muted">Al preparar el apartado, estos acumulados se cargan automáticamente en SEG CCS MENSUAL: anticipo bruto y retenciones HCM. No tendrás que escribirlos otra vez.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:14px">
        <label>Mes a registrar<input id="scMes" type="month" value="" style="display:block;width:100%;padding:9px;border:1px solid #94a3b8;border-radius:7px"></label>
        <label>Anticipo USD<input id="scAnticipo" type="number" min="0" step="0.01" placeholder="0.00" style="display:block;width:100%;padding:9px;border:1px solid #94a3b8;border-radius:7px"></label>
        <label>Retenciones HCM USD<input id="scRetenciones" type="number" min="0" step="0.01" placeholder="0.00" style="display:block;width:100%;padding:9px;border:1px solid #94a3b8;border-radius:7px"></label>
        <label>Tasa cierre<input id="scTasa" type="number" min="0" step="0.000001" placeholder="Opcional" style="display:block;width:100%;padding:9px;border:1px solid #94a3b8;border-radius:7px"></label>
      </div>
      <label style="display:block;margin-top:10px">Observaciones<input id="scObs" type="text" placeholder="Factura pendiente, anticipo recibido..." style="display:block;width:100%;padding:9px;border:1px solid #94a3b8;border-radius:7px"></label>
      <label style="display:flex;gap:8px;align-items:center;margin:10px 0"><input id="scFacturado" type="checkbox"> Factura recibida para este mes</label>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><b id="scNeto">Gasto neto: $0.00</b><button class="btn pri" id="scGuardar" type="button">Guardar mes en auxiliar</button></div>
    </div></details>` : ''}
    ${d.area === 'PERSONAL' ? `<details class="card" style="margin:14px 0;padding:12px 16px;border:2px solid #009EE3;background:#f7fcff"><summary style="cursor:pointer;font-weight:700;padding:6px 0">Auxiliar de utilidades · Distribución por centros de costos <span class="muted" style="font-weight:400">— ver / editar distribución mensual</span></summary><div style="padding-top:10px">
      <h3 style="margin:0">Auxiliar de utilidades · Distribución por todos los centros de costos</h3>
      <p class="muted">Selecciona el mes y registra en una sola pantalla el importe de cada centro de costo. Los importes quedan guardados por mes y centro; no tienes que agregar los centros uno por uno.</p>
      <div style="max-width:260px;margin:12px 0"><label>Mes de reconocimiento<input id="uPeriodo" type="month" value="${esc(S.utilPeriodo || '')}" style="display:block;width:100%;padding:9px;border:1px solid #94a3b8;border-radius:7px"></label></div>
      <div class="tw"><table class="rv-report-table"><thead><tr><th>Centro de costo</th><th class="num">Importe mensual USD</th><th>Factura</th><th class="num">Acumulado pendiente USD</th></tr></thead><tbody>${(d.ccsInfo||[]).map(c=>{const rec=(S.utilAux||[]).find(x=>x.periodo===(S.utilPeriodo||'')&&x.cc===c.cc);const total=(S.utilAux||[]).filter(x=>x.cc===c.cc&&!x.facturado).reduce((a,x)=>a+Number(x.monto_usd||0),0);return `<tr><td><b>${esc(c.cc)}</b><div class="muted">${esc(c.nombre||'')}</div></td><td class="num"><input class="monto" data-u-monto="${esc(c.cc)}" type="number" min="0" step="0.01" placeholder="0.00" value="${rec?esc(rec.monto_usd):''}" style="max-width:180px;text-align:right"></td><td><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-u-facturado="${esc(c.cc)}" ${rec?.facturado?'checked':''}> Facturado</label></td><td class="num"><b>${fmt(total)}</b></td></tr>`;}).join('') || '<tr><td colspan="4">No hay centros de costos configurados para esta empresa.</td></tr>'}</tbody><tfoot><tr><th>Total del mes</th><th class="num" id="uTotalMes">0.00</th><th></th><th class="num" id="uTotalPendiente">${fmt((S.utilAux||[]).filter(x=>!x.facturado).reduce((a,x)=>a+Number(x.monto_usd||0),0))}</th></tr></tfoot></table></div>
      <label style="display:block;margin-top:10px">Observaciones generales<input id="uObs" placeholder="Detalle del cálculo o período" style="width:100%"></label>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px"><span class="muted">Puedes dejar en blanco los centros que no aplican. Solo se guardarán los importes que introduzcas.</span><button class="btn pri" id="uGuardar" type="button">Guardar distribución del mes</button></div>
    </div></details>` : ''}
    <datalist id="dlCod">${opts.map(o => `<option value="${esc(o.cod)}">${esc(o.moneda)} · ${esc(o.cuenta)}</option>`).join('')}</datalist>
    ${(d.ccsInfo || []).length ? `<datalist id="dlCC">${(d.ccsInfo || []).map(c => `<option value="${esc(c.cc)}">${esc(c.nombre)}</option>`).join('')}</datalist>` : ''}
    ${d.nit ? `<datalist id="dlNit">${d.terceros.map(t => `<option value="${esc(t.nit)}">${esc(t.nombre)}</option>`).join('')}</datalist>` : ''}
    <div class="tw"><table><thead><tr><th>Apartado</th>${thAnt}${cols.map(([k, t]) => `<th class="${k === 'monto' ? 'num' : ''}">${esc(t)}</th>`).join('')}<th>Moneda</th><th></th></tr></thead><tbody>`;
  const fila = (f, k, nuevo, cols) => {
    const ch = nuevo ? f : Object.assign({}, f, S.cambios[k] || {});
    const op = opts.find(o => o.cod === ch.codigo) || {};
    const lock = f.obligatorio && !d.conta && !nuevo;
    const borrado = S.cambios[k] && S.cambios[k]._borrar;
    let r = `<tr class="${(S.cambios[k] || nuevo) ? 'dirty' : ''}" ${borrado ? 'style="opacity:.4;text-decoration:line-through"' : ''}>
      <td>${lock ? `<b>${esc(ch.codigo)}</b><br><span class="lock">Obligatorio</span>` : `<input list="dlCod" value="${esc(ch.codigo)}" data-k="${k}" data-c="codigo" style="min-width:230px">${f.obligatorio ? '<br><span class="lock">Obligatorio</span>' : ''}`}</td>${celAnt(nuevo ? ch : f, nuevo)}`;
    cols.forEach(([c]) => {
      const v = ch[c];
      if (c === 'monto') {
        if (op.dobleMoneda) {
          r += `<td><div class="muted" style="font-size:11px">Bs</div><input class="monto" inputmode="decimal" value="${ch.monto_ves === '' || ch.monto_ves == null ? '' : esc(fmtIn(ch.monto_ves))}" data-k="${k}" data-c="monto_ves" placeholder="Importe Bs"><div class="muted" style="font-size:11px;margin-top:4px">USD</div><input class="monto" inputmode="decimal" value="${ch.monto_usd === '' || ch.monto_usd == null ? '' : esc(fmtIn(ch.monto_usd))}" data-k="${k}" data-c="monto_usd" placeholder="Importe USD"></td>`; return;
        }
        const primera = d.filas.find(x => x.codigo === ch.codigo);
        const esPrimera = nuevo ? !primera : (primera && primera.id === f.id);
        const ccAd = op.cuentaAdicional && esPrimera ? `<div style="margin-top:5px"><label class="muted" title="Línea única; no se distribuye por centro de costo">${esc(op.etiquetaAdicional || 'Retenciones HCM')} · ${esc(op.cuentaAdicional)}</label><input class="monto" inputmode="decimal" value="${f.monto_adicional === '' || f.monto_adicional == null ? '' : esc(fmtIn(f.monto_adicional))}" data-k="${k}" data-c="monto_adicional" placeholder="Monto único USD"></div>` : '';
        r += `<td><input class="monto" inputmode="decimal" value="${v === '' || v == null ? '' : esc(typeof v === 'number' ? fmtIn(v) : v)}" data-k="${k}" data-c="${c}" placeholder="0.00">${ccAd}</td>`;
      }
      else if (c === 'estado') r += `<td><select data-k="${k}" data-c="${c}">${['PENDIENTE', 'ANULADO'].map(o => `<option ${String(v || 'PENDIENTE').toUpperCase() === o ? 'selected' : ''} ${o === 'ANULADO' && lock ? 'disabled' : ''}>${o}</option>`).join('')}</select></td>`;
      else if (c === 'cc') { const ci = (d.ccsInfo || []).find(x => x.cc === v); r += `<td><input list="dlCC" value="${esc(v)}" data-k="${k}" data-c="${c}">${ci && ci.nombre ? `<div class="muted" style="font-size:12px">${esc(ci.nombre)}</div>` : ''}</td>`; }
      else if (c === 'nit') r += `<td><input list="dlNit" value="${esc(v)}" data-k="${k}" data-c="${c}" placeholder="J-00000000-0"></td>`;
      else if (c === 'observaciones') r += `<td><textarea class="obs" rows="2" data-k="${k}" data-c="${c}" title="${esc(v)}">${esc(v)}</textarea></td>`;
      else r += `<td><input value="${esc(v)}" data-k="${k}" data-c="${c}"></td>`;
    });
    return r + `<td class="muted">${esc(op.dobleMoneda ? 'Bs + USD' : op.moneda || '')}</td><td>${lock ? '' : `<button class="btn sm" title="Quitar" data-quitar="${k}">✕</button>`}</td></tr>`;
  };
  // Agrupado por apartado: encabezado con instrucciones y subtotal; los centros en el orden de la tabla de centros.
  const grupoCC = (filas, cols) => {
    const ordenCC = c => { const i = (d.ccsInfo || []).findIndex(x => x.cc === c); return i < 0 ? 999 : i; };
    let h = '';
    [...new Set(filas.map(f => f.codigo))].forEach(cod => {
      const op = opts.find(o => o.cod === cod) || {}, fs = d.filas.filter(f => f.codigo === cod).sort((a, b) => ordenCC(a.cc) - ordenCC(b.cc));
      const totGasto = sum(fs, f => { const c = S.cambios['r' + f.id] || {}; return c._borrar ? 0 : Number(c.monto !== undefined ? c.monto : f.monto || 0); });
      const totVES = sum(fs, f => { const c = S.cambios['r' + f.id] || {}; return c._borrar ? 0 : Number(c.monto_ves !== undefined ? c.monto_ves : f.monto_ves || 0); });
      const totUSD = sum(fs, f => { const c = S.cambios['r' + f.id] || {}; return c._borrar ? 0 : Number(c.monto_usd !== undefined ? c.monto_usd : f.monto_usd || 0); });
      const f0 = fs[0] || {}, c0 = S.cambios['r' + (f0.id || '')] || {};
      const ret = c0.monto_adicional !== undefined ? Number(c0.monto_adicional || 0) : Number(f0.monto_adicional || 0); const tot = totGasto + ret;
      const instr = op.instr || `Escriba en ${op.moneda === 'VES' ? 'bolívares' : 'dólares'} el monto de cada centro de costo. Deje en blanco los que no apliquen (no se toman en cuenta). Si una parte va a otra cuenta, escríbala en «Cuenta (opcional)». Al terminar pulse Guardar.`;
      const sm = op.moneda === 'VES' ? 'Bs ' : '$ ';
      h += `<tr class="grupo"><td colspan="${cols.length + 4}"><b>${esc(cod)}</b> <span class="muted">${op.dobleMoneda ? 'Doble moneda · gasto Bs ' + fmt(totVES) + ' / USD ' + fmt(totUSD) : esc(op.moneda === 'VES' ? 'Bs' : '$') + ' · gasto ' + fmt(totGasto)}${op.cuentaAdicional ? ` + ${esc(op.etiquetaAdicional || 'Retenciones HCM')} ${fmt(ret)} = total ${fmt(tot)}` : ` · total ${fmt(tot)}`}${f0.antTotal != null ? ` · en ${esc(d.perAnt)}: ${sm}${fmt(f0.antTotal)}` : ''}${f0.vigente != null && Math.abs((f0.vigente || 0) - (f0.antTotal || 0)) >= 0.005 ? ` · vigente hoy ${sm}${fmt(f0.vigente)}` : ''}</span><div class="instr">${esc(instr)}</div></td></tr>`;
      fs.forEach(f => h += fila(f, 'r' + f.id, false, cols));
    });
    return h;
  };
  // En áreas normales, los apartados de «monto por centro de costo» (regla 4) van aparte, con una fila por centro.
  const filasCC = d.porCC ? [] : d.filas.filter(f => f.r4), filasN = d.porCC ? [] : d.filas.filter(f => !f.r4);
  if (d.porCC) h += grupoCC(d.filas, cols);
  else filasN.forEach(f => h += fila(f, 'r' + f.id, false, cols));
  S.nuevos.forEach((f, i) => h += fila(f, 'n' + i, true, cols));
  if (!d.filas.length && !S.nuevos.length) h += `<tr><td colspan="${cols.length + 4}" class="empty">No hay apartados en esta área. Use "Agregar apartado".</td></tr>`;
  h += `</tbody></table></div>`;
  if (filasCC.length) h += `<h3 style="margin:18px 0 4px">Por centro de costo</h3><p class="muted">Estos apartados traen una fila por centro de costo: escriba el monto de cada centro y deje en blanco los que no apliquen.</p>
    <div class="tw"><table><thead><tr><th>Apartado</th>${thAnt}${COLS.porCC.map(([k, t]) => `<th class="${k === 'monto' ? 'num' : ''}">${esc(t)}</th>`).join('')}<th>Moneda</th><th></th></tr></thead><tbody>${grupoCC(filasCC, COLS.porCC)}</tbody></table></div>`;
  h += `<div class="row" style="margin-top:10px"><button class="btn" id="bAgregar">+ Agregar apartado</button>${(d.area === 'PERSONAL' || d.porCC || filasCC.length) ? '<button class="btn" id="bCompletar" title="Agrega los centros de costo faltantes a los apartados configurados">Completar centros de costo</button>' : ''}</div>`;
  const v = $('#v-carga'); v.innerHTML = h;
  const cargarUtilidadesMes = () => {
    const periodo = $('#uPeriodo')?.value || '';
    S.utilPeriodo = periodo;
    let total = 0;
    v.querySelectorAll('[data-u-monto]').forEach(inp => {
      const cc = inp.dataset.uMonto;
      const rec = (S.utilAux || []).find(x => x.periodo === periodo && x.cc === cc);
      inp.value = rec ? Number(rec.monto_usd || 0).toFixed(2) : '';
      const chk = v.querySelector(`[data-u-facturado="${CSS.escape(cc)}"]`);
      if (chk) chk.checked = !!rec?.facturado;
      if (rec) total += Number(rec.monto_usd || 0);
    });
    if ($('#uTotalMes')) $('#uTotalMes').textContent = fmt(total);
  };
  if ($('#uPeriodo')) $('#uPeriodo').onchange = cargarUtilidadesMes;
  v.querySelectorAll('[data-u-monto]').forEach(inp => inp.oninput = () => {
    const total = [...v.querySelectorAll('[data-u-monto]')].reduce((a,x)=>a+(Number(x.value)||0),0);
    if ($('#uTotalMes')) $('#uTotalMes').textContent = fmt(total);
  });
  if ($('#uGuardar')) $('#uGuardar').onclick = async () => {
    const periodo = $('#uPeriodo')?.value || '';
    if (!periodo) return msg('Seleccione el mes de reconocimiento.', 'err');
    const datos = [...v.querySelectorAll('[data-u-monto]')].filter(inp => String(inp.value ?? '').trim() !== '').map(inp => ({
      codigo: S.utilCodigo, periodo, cc: inp.dataset.uMonto, monto: Number(inp.value),
      facturado: !!v.querySelector(`[data-u-facturado="${CSS.escape(inp.dataset.uMonto)}"]`)?.checked,
      observaciones: $('#uObs')?.value || ''
    }));
    if (!datos.length) return msg('Introduzca al menos un importe por centro de costo.', 'err');
    if (datos.some(x => !Number.isFinite(x.monto) || x.monto < 0)) return msg('Revise los importes: deben ser números iguales o mayores que cero.', 'err');
    const b=$('#uGuardar'); b.disabled=true; b.textContent='Guardando distribución…';
    try {
      await call(S.cargaEmp,'guardarAuxiliarUtilidadesLote',datos);
      S.utilAux=await call(S.cargaEmp,'leerAuxiliarUtilidades',S.utilCodigo);
      msg(`Se guardaron ${datos.length} centros de costo para ${periodo}.`);
      pintarCarga();
    } catch(e) { fallo(e); }
    finally { const bb=$('#uGuardar'); if(bb){bb.disabled=false;bb.textContent='Guardar distribución del mes';} }
  };
  if ($('#acGuardar')) $('#acGuardar').onclick = async () => {
    const dato={concepto:$('#acConcepto')?.value||'',proveedor:$('#acProveedor')?.value||'',periodo:$('#acPeriodo')?.value||'',monto:Number($('#acMonto')?.value),moneda:$('#acMoneda')?.value||'USD',frecuencia:$('#acFrecuencia')?.value||'MENSUAL',momento:$('#acMomento')?.value||'VENCIDA',facturado:!!$('#acFacturado')?.checked,observaciones:$('#acObs')?.value||''};
    if(!dato.concepto.trim()||!dato.periodo||!Number.isFinite(dato.monto)||dato.monto<0)return msg('Indique concepto, mes e importe mensual válido.','err');
    const b=$('#acGuardar');b.disabled=true;b.textContent='Guardando…';
    try{await call(S.cargaEmp,'guardarAuxiliarCompromiso',dato);S.auxCompromisos=await call(S.cargaEmp,'leerAuxiliaresCompromisos');msg('Mes del compromiso guardado.');pintarCarga();}
    catch(e){fallo(e);}finally{const bb=$('#acGuardar');if(bb){bb.disabled=false;bb.textContent='Guardar mes del compromiso';}}
  };
  v.querySelectorAll('[data-sc-edit]').forEach(btn => btn.onclick = () => {
    const x = (S.hcmAux || [])[Number(btn.dataset.scEdit)]; if (!x) return;
    $('#scMes').value = String(x.periodo || '');
    $('#scAnticipo').value = Number(x.anticipo_usd || 0).toFixed(2);
    $('#scRetenciones').value = Number(x.retenciones_hcm_usd || 0).toFixed(2);
    $('#scTasa').value = x.tasa_cierre == null ? '' : x.tasa_cierre;
    $('#scObs').value = x.observaciones || '';
    $('#scFacturado').checked = !!x.facturado;
    $('#scGuardar').textContent = 'Actualizar mes del auxiliar';
    $('#scMes').scrollIntoView({behavior:'smooth',block:'center'});
  });
  v.querySelectorAll('[data-ac-edit]').forEach(btn => btn.onclick = () => {
    const x = (S.auxCompromisos || [])[Number(btn.dataset.acEdit)]; if (!x) return;
    $('#acConcepto').value=x.concepto||''; $('#acProveedor').value=x.proveedor||'';
    $('#acPeriodo').value=x.periodo||''; $('#acMonto').value=Number(x.monto_mensual||0);
    $('#acMoneda').value=x.moneda||'USD'; $('#acFrecuencia').value=x.frecuencia_facturacion||'MENSUAL';
    $('#acMomento').value=x.momento_facturacion||'VENCIDA'; $('#acFacturado').checked=!!x.facturado;
    $('#acObs').value=x.observaciones||''; $('#acGuardar').textContent='Actualizar compromiso';
    $('#acConcepto').scrollIntoView({behavior:'smooth',block:'center'});
  });
  const scAnt = $('#scAnticipo'), scRet = $('#scRetenciones');
  const scNeto = () => { const a = parseNum(scAnt?.value || '0') || 0, r = parseNum(scRet?.value || '0') || 0; if ($('#scNeto')) $('#scNeto').textContent = 'Gasto neto: $' + fmt(a-r); };
  if (scAnt) scAnt.oninput = scNeto; if (scRet) scRet.oninput = scNeto;
  if ($('#scGuardar')) $('#scGuardar').onclick = async () => {
    const periodoRaw = String($('#scMes')?.value || '').trim(); const periodo = (periodoRaw.match(/^(\d{4})[-/](0[1-9]|1[0-2])/) || [])[0]?.replace('/', '-').slice(0,7) || ''; const anticipo = parseNum(scAnt?.value || ''), retenciones = parseNum(scRet?.value || '');
    if (!periodo || !Number.isFinite(anticipo) || !Number.isFinite(retenciones) || anticipo < 0 || retenciones < 0 || retenciones > anticipo) return msg('Indique mes, anticipo y retenciones válidos. Las retenciones no pueden superar el anticipo.', 'err');
    const b = $('#scGuardar'); b.disabled = true; b.textContent = 'Guardando…';
    try { await call(S.cargaEmp, 'guardarAuxiliarSegurosCaracas', {periodo, anticipo, retenciones, tasa: parseNum($('#scTasa')?.value || '0') || null, facturado: !!$('#scFacturado')?.checked, observaciones: $('#scObs')?.value || ''}); S.hcmAux = await call(S.cargaEmp, 'leerAuxiliarSegurosCaracas'); msg('Mes guardado en el auxiliar de Seguros Caracas.'); pintarCarga(); }
    catch(e) { fallo(e); } finally { const bb=$('#scGuardar'); if(bb){bb.disabled=false;bb.textContent='Guardar mes en auxiliar';} }
  };
  v.querySelectorAll('input[data-k],select[data-k],textarea[data-k]').forEach(el => el.addEventListener('change', () => editar(el)));
  v.querySelectorAll('[data-quitar]').forEach(b => b.onclick = () => quitar(b.dataset.quitar));
  v.querySelectorAll('[data-emp]').forEach(b => b.onclick = () => cambiarCarga(b.dataset.emp, null));
  v.querySelectorAll('[data-area]').forEach(b => b.onclick = () => cambiarCarga(null, b.dataset.area));
  if ($('#bCompletar')) $('#bCompletar').onclick = async () => {
    if (hayCambios() && !confirm('Tiene cambios sin guardar: se descartarán. Pulse Cancelar y luego Guardar si quiere conservarlos.')) return;
    try { const r = await call(S.cargaEmp, 'completarCentros', S.area); S.carga = r.datos; S.cambios = {}; S.nuevos = []; pintarCarga(); msg(r.agregadas ? `Listo: ahora cada apartado tiene una fila por centro de costo (${r.agregadas} completadas).` : 'Ya estaban todos los centros de costo.'); } catch (x) { fallo(x); }
  };
  $('#bAgregar').onclick = () => { S.nuevos.push({ codigo: '', cc: '', nit: '', monto: '', ref_manual: '', cuenta_manual: '', observaciones: '', estado: 'PENDIENTE' }); pintarCarga(); };
  barraCarga();
}
function editar(el) {
  const k = el.dataset.k, c = el.dataset.c; let v = el.value;
  if (c === 'monto' || c === 'monto_ves' || c === 'monto_usd') { const n = parseNum(v); if (isNaN(n)) { msg('Monto inválido: ' + v, 'err'); el.focus(); return; } v = n; }
  if (k[0] === 'n') S.nuevos[+k.slice(1)][c] = v; else (S.cambios[k] = S.cambios[k] || {})[c] = v;
  el.closest('tr').classList.add('dirty'); barraCarga();
  if (c === 'codigo' && k[0] === 'n') pintarCarga();   // muestra lo apartado el mes anterior del apartado elegido
}
function quitar(k) {
  if (k[0] === 'n') S.nuevos.splice(+k.slice(1), 1);
  else { const c = S.cambios[k] = S.cambios[k] || {}; c._borrar = !c._borrar; if (!c._borrar && Object.keys(c).length === 1) delete S.cambios[k]; }
  pintarCarga();
}
function cambiarCarga(emp, area) {
  if (hayCambios() && !confirm('Tiene cambios sin guardar. ¿Continuar sin guardar?')) return;
  if (emp) S.cargaEmp = emp; if (area) S.area = area;
  verCarga().catch(fallo);
}
function barraCarga() {
  const n = Object.keys(S.cambios).length + S.nuevos.filter(x => x.codigo).length;
  const total = sum(S.carga.filas, f => { const c = S.cambios['r' + f.id] || {}; if (c._borrar) return 0; return Number(c.monto !== undefined ? c.monto || 0 : f.monto || 0) + Number(c.monto_ves !== undefined ? c.monto_ves || 0 : f.monto_ves || 0) + Number(c.monto_usd !== undefined ? c.monto_usd || 0 : f.monto_usd || 0) + Number(c.monto_adicional !== undefined ? c.monto_adicional || 0 : f.monto_adicional || 0); }) + sum(S.nuevos, f => Number(f.monto || 0) + Number(f.monto_ves || 0) + Number(f.monto_usd || 0) + Number(f.monto_adicional || 0));
  const bar = $('#bar'); bar.style.display = 'flex';
  // Se arma una sola vez: si se reconstruye al perder el foco un campo, el clic en "Guardar" se pierde.
  if (bar.dataset.modo !== 'carga') {
    bar.dataset.modo = 'carga';
    bar.innerHTML = `<span class="muted">Total cargado: <b id="bTot"></b></span><span class="sp"></span>
      <span class="pill p-amber" id="bPend"></span><button class="btn" id="bDesc">Descartar</button><button class="btn pri" id="bGuardar">Guardar</button>`;
    $('#bDesc').onclick = () => verCarga().catch(fallo);
    $('#bGuardar').onclick = () => guardarCarga().catch(fallo);
  }
  $('#bTot').textContent = fmt(total);
  $('#bPend').textContent = n + ' cambio(s) sin guardar';
  $('#bPend').style.display = $('#bDesc').style.display = n ? '' : 'none';
  $('#bGuardar').disabled = !n;
}
async function guardarCarga() {
  const scrollAntes = window.scrollY;
  const d = S.carga, lote = [];
  d.filas.forEach(f => { const c = S.cambios['r' + f.id]; if (!c) return; const v = Object.assign({}, c); delete v._borrar; lote.push({ id: f.id, original: f.codigo, valores: v, borrar: !!c._borrar }); });
  S.nuevos.forEach(f => { if (f.codigo) lote.push({ id: null, valores: f }); });
  const r = await call(S.cargaEmp, 'guardarCarga', d.area, lote);
  S.carga = r.datos; S.cambios = {}; S.nuevos = []; pintarCarga();
  msg(r.errores.length ? `Se guardaron ${r.guardados} cambio(s). No se guardaron:\n• ` + r.errores.join('\n• ') : `${S.cargaEmp} · ${d.area}: se guardaron ${r.guardados} cambio(s).`, r.errores.length ? 'err' : 'ok');
  requestAnimationFrame(() => window.scrollTo({ top: scrollAntes, behavior: 'auto' }));
}

/* ================= VIGENTES ================= */
let colaVig = Promise.resolve(), pendientesVig = 0, erroresVig = [];
async function verVig() {
  await colaVig;
  const rs = await callAll('vigentes', empsVista());
  S.vig = rs.filter(x => x.r).flatMap(x => x.r.filas.map(f => Object.assign({ emp: x.emp }, f)));
  S.vigMeta = {}; rs.forEach(x => { if (x.r) S.vigMeta[x.emp] = x.r; });
  const errs = rs.filter(x => x.err); if (errs.length) msg(errs.map(x => x.emp + ': ' + x.err).join('\n'), 'err');
  pintarVig();
}
/** Cuatro tarjetas: gastos e ingresos, en Bs y en $. Al pulsar una, filtra la tabla. */
function resumenVig(fs) {
  const F = S.filtro, c = (m, t) => { const x = fs.filter(f => f.moneda === m && (f.clase || 'GASTO') === t); return { n: x.length, usd: sum(x, f => f.usd), ves: sum(x, f => f.ves) }; };
  const caja = (m, t, tit) => { const r = c(m, t), on = F.mon === m && F.tipo === t;
    return `<button class="rcaja ${on ? 'on' : ''}" data-rf="${m}|${t}" title="Filtrar"><span class="muted">${tit}</span><b>${r.n}</b><span>${m === 'VES' ? 'Bs ' + fmt(r.ves) : '$ ' + fmt(r.usd)}</span></button>`; };
  return `<div class="rgrid">${caja('VES', 'GASTO', 'Gastos en Bs')}${caja('USD', 'GASTO', 'Gastos en $')}${caja('VES', 'INGRESO', 'Ingresos en Bs')}${caja('USD', 'INGRESO', 'Ingresos en $')}</div>`;
}
/** Saldo vigente por casa y cuenta de balance: para comparar con el saldo del mayor. Clic en una fila = filtrar. */
function saldosCuenta(fs, multi) {
  const F = S.filtro, g = new Map();
  fs.forEach(f => { const k = f.emp + '|' + (f.cuenta || '—'); const x = g.get(k) || { emp: f.emp, cuenta: f.cuenta || '—', nombre: f.cuentaNombre || '', mon: new Set(), n: 0, usd: 0, ves: 0 };
    x.n++; x.usd += f.usd || 0; x.ves += f.ves || 0; x.mon.add(f.moneda === 'VES' ? 'Bs' : '$'); g.set(k, x); });
  const filas = [...g.values()].sort((a, b) => a.emp.localeCompare(b.emp) || a.cuenta.localeCompare(b.cuenta));
  if (!filas.length) return '';
  const hayOfi = fs.some(f => f.ofis && f.ofis.length);
  const abierto = S.saldosAbierto !== false, modo = S.saldosModo === 'ofi' && !hayOfi ? 'pas' : (S.saldosModo || 'pas');
  const ec = empsConta(), casasRep = (F.emp ? [F.emp] : [...new Set(fs.map(f => f.emp))]).filter(e => ec.indexOf(e) >= 0);
  const rep = casasRep.length ? `<a class="btn sm pri" style="float:right" href="/api/reportes/cuadre?casas=${encodeURIComponent(casasRep.join(','))}" title="Excel con el saldo por cuenta, columnas para el saldo del mayor, movimiento del mes, antigüedad y detalle">Descargar cuadre (Excel)</a>` : '';
  const tabs = `<div class="row tabs-area" style="margin:6px 0"><button class="${modo === 'pas' ? 'on' : ''}" data-smodo="pas">Por cuenta del apartado</button><button class="${modo === 'gas' ? 'on' : ''}" data-smodo="gas">Por cuenta de gasto/ingreso</button>${hayOfi ? `<button class="${modo === 'ofi' ? 'on' : ''}" data-smodo="ofi">Por oficina</button>` : ''}</div>`;
  if (modo === 'ofi') {
    const om = new Map(), ap = [];
    fs.filter(f => f.ofis && f.ofis.length).forEach(f => { f.ofis.forEach(o => { const k = f.emp + '|' + o.ofi; const x = om.get(k) || { emp: f.emp, ofi: o.ofi, ids: new Set(), usd: 0, ves: 0 }; x.ids.add(f.id); x.usd += o.usd; x.ves += o.ves; om.set(k, x); }); ap.push(f); });
    const of = [...om.values()].sort((a, b) => a.emp.localeCompare(b.emp) || a.ofi.localeCompare(b.ofi)), nombres = [...new Set(of.map(x => x.ofi))];
    const celda = (f, o, k) => { const x = f.ofis.find(y => y.ofi === o); return x && x[k] ? fmt(x[k]) : ''; };
    return `<details class="saldos card" ${abierto ? 'open' : ''}><summary>${rep}<b>Saldo vigente por oficina</b> <span class="muted">· gasto de los apartados según los 2 primeros dígitos del centro de costo</span></summary>${tabs}
      <div class="tw"><table><thead><tr>${multi ? '<th>Casa</th>' : ''}<th>Oficina</th><th class="num">Apartados</th><th class="num">Gasto $</th><th class="num">Gasto Bs</th></tr></thead><tbody>
      ${of.map(x => `<tr>${multi ? `<td>${tag(x.emp)}</td>` : ''}<td><b>${esc(x.ofi)}</b></td><td class="num">${x.ids.size}</td><td class="num">${fmt(x.usd)}</td><td class="num">${fmt(x.ves)}</td></tr>`).join('')}
      </tbody></table></div>
      <details style="margin-top:8px"><summary class="muted">Ver cada apartado por oficina (${ap.length})</summary><div class="tw"><table><thead><tr><th>ID</th><th>Apartado</th><th>Mes</th>${nombres.map(o => `<th class="num">${esc(o)} $</th>`).join('')}${nombres.map(o => `<th class="num">${esc(o)} Bs</th>`).join('')}</tr></thead><tbody>
      ${ap.map(f => `<tr><td>${esc(f.id)}</td><td>${esc(f.apartado)}</td><td>${esc(f.per)}</td>${nombres.map(o => `<td class="num">${celda(f, o, 'usd')}</td>`).join('')}${nombres.map(o => `<td class="num">${celda(f, o, 'ves')}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div></details>
      <p class="muted" style="margin:6px 0 0">No incluye la cuenta del apartado ni los prepagados (cuentas 1.x y 2.x).</p></details>`;
  }
  if (modo === 'gas') {
    const gm = new Map();
    fs.forEach(f => (f.gastos || []).forEach(g => { const k = f.emp + '|' + g.cuenta; const x = gm.get(k) || { emp: f.emp, cuenta: g.cuenta, nombre: g.nombre, ids: new Set(), usd: 0, ves: 0, malos: new Set() };
      x.ids.add(f.id); x.usd += g.usd; x.ves += g.ves; if (f.cuentaCatalogo && f.cuentaCatalogo !== g.cuenta) x.malos.add(f.apartado); gm.set(k, x); }));
    const gf = [...gm.values()].sort((a, b) => a.emp.localeCompare(b.emp) || a.cuenta.localeCompare(b.cuenta));
    return `<details class="saldos card" ${abierto ? 'open' : ''}><summary>${rep}<b>Saldo vigente por cuenta</b> <span class="muted">· cuánto de lo apartado está en cada cuenta de gasto o ingreso</span></summary>${tabs}
      <div class="tw"><table><thead><tr>${multi ? '<th>Casa</th>' : ''}<th>Cuenta de gasto/ingreso</th><th>Nombre</th><th class="num">Apartados</th><th class="num">Saldo $</th><th class="num">Saldo Bs</th><th>Control</th></tr></thead><tbody>
      ${gf.map(x => `<tr>${multi ? `<td>${tag(x.emp)}</td>` : ''}<td style="white-space:nowrap"><b>${esc(x.cuenta)}</b></td><td>${esc(x.nombre)}</td><td class="num">${x.ids.size}</td><td class="num">${fmt(x.usd)}</td><td class="num">${fmt(x.ves)}</td>
        <td>${x.malos.size ? `<span class="pill p-red" title="Estos apartados tienen líneas en una cuenta distinta a la que hoy dice el catálogo">Revisar: ${esc([...x.malos].slice(0, 3).join(', '))}${x.malos.size > 3 ? '…' : ''}</span>` : '<span class="pill p-green">Correcta</span>'}</td></tr>`).join('') || `<tr><td colspan="7" class="empty">Sin líneas de gasto.</td></tr>`}
      </tbody></table></div></details>`;
  }
  return `<details class="saldos card" ${abierto ? 'open' : ''}><summary>${rep}<b>Saldo vigente por cuenta</b> <span class="muted">· para cuadrar con el mayor · clic en una fila para ver sus apartados</span></summary>${tabs}
    <div class="tw"><table><thead><tr>${multi ? '<th>Casa</th>' : ''}<th>Cuenta</th><th>Nombre</th><th>Moneda</th><th class="num">Apartados</th><th class="num">Saldo $</th><th class="num">Saldo Bs</th></tr></thead><tbody>
    ${filas.map(x => `<tr class="clic ${F.cta === x.cuenta && (!multi || F.emp === x.emp) ? 'marc' : ''}" data-sc="${esc(x.emp)}|${esc(x.cuenta)}">${multi ? `<td>${tag(x.emp)}</td>` : ''}<td style="white-space:nowrap"><b>${esc(x.cuenta)}</b></td><td>${esc(x.nombre)}</td><td>${[...x.mon].join(' y ')}</td>
      <td class="num">${x.n}</td><td class="num">${fmt(x.usd)}</td><td class="num">${fmt(x.ves)}</td></tr>`).join('')}
    </tbody></table></div></details>`;
}
function reemplazarVig(emp, r) { S.vig = S.vig.filter(f => f.emp !== emp).concat(r.filas.map(f => Object.assign({ emp }, f))); }
function edadApartado(per) {
  const meses = { ENE:0, FEB:1, MAR:2, ABR:3, MAY:4, JUN:5, JUL:6, AGO:7, SEP:8, OCT:9, NOV:10, DIC:11 };
  const p = String(per || '').toUpperCase().trim().split('.');
  if (p.length < 2 || meses[p[0]] === undefined || !/^\d{2,4}$/.test(p[1])) return null;
  let anio = Number(p[1]); if (anio < 100) anio += 2000;
  const hoy = new Date();
  return Math.max(0, (hoy.getFullYear() - anio) * 12 + (hoy.getMonth() - meses[p[0]]));
}
function resumenAntiguedad(fs) {
  const grupos = [
    { id: '0-1', titulo: '0–1 meses', test: n => n <= 1 },
    { id: '2', titulo: '2 meses', test: n => n === 2 },
    { id: '3+', titulo: '3 o más meses', test: n => n >= 3 }
  ];
  const datos = grupos.map(g => {
    const xs = fs.filter(f => f.edadMeses !== null && g.test(f.edadMeses));
    return { ...g, n: xs.length, usd: sum(xs, f => f.usd), ves: sum(xs, f => f.ves) };
  });
  return `<div class="card vig-box"><div class="vig-tit"><b>Antigüedad</b><span class="muted">· por mes calendario desde el período</span><button class="btn sm" data-age="" style="margin-left:auto">${S.filtro.antig ? 'Quitar filtro de antigüedad' : 'Ver todos'}</button></div><div class="rgrid">${datos.map(g => `<button class="rcaja ${S.filtro.antig === g.id ? 'on' : ''}" data-age="${g.id}" title="Filtrar por antigüedad"><span class="muted">${g.titulo}</span><b>${g.n}</b><span>$ ${fmt(g.usd)} · Bs ${fmt(g.ves)}</span></button>`).join('')}</div></div>`;
}
const ORDEN_VIG = [['', 'Orden original'], ['cuenta', 'Cuenta'], ['ref', 'Referencia'], ['id', 'ID Registro'], ['mes', 'Mes del apartado'], ['edad', 'Antigüedad'], ['apartado', 'Apartado'], ['usd', 'Monto $'], ['ves', 'Monto Bs']];
function claveMes(per) { const m = { ENE:1, FEB:2, MAR:3, ABR:4, MAY:5, JUN:6, JUL:7, AGO:8, SEP:9, OCT:10, NOV:11, DIC:12 }, p = String(per || '').toUpperCase().trim().split('.'); let y = Number(p[1] || 0); if (y && y < 100) y += 2000; return y * 100 + (m[p[0]] || 0); }
function ordenarVig(fs) {
  const k = S.orden.k, d = S.orden.d, txt = x => String(x == null ? '' : x);
  const val = { cuenta: f => txt(f.cuenta), ref: f => txt(f.ref), id: f => txt(f.id), apartado: f => txt(f.apartado), mes: f => claveMes(f.per), edad: f => f.edadMeses == null ? -1 : f.edadMeses, usd: f => Number(f.usd) || 0, ves: f => Number(f.ves) || 0 }[k];
  if (!val) return;
  fs.sort((a, b) => { const x = val(a), y = val(b); const c = typeof x === 'number' ? x - y : x.localeCompare(y, 'es', { numeric: true, sensitivity: 'base' }); return c * d; });
}
function thOrd(k, t, cls) { const on = S.orden.k === k; return `<th class="th-ord ${cls || ''} ${on ? 'on' : ''}" data-ord="${k}" title="Ordenar por ${t}">${t}<span class="ord-flecha">${on ? (S.orden.d > 0 ? '▲' : '▼') : '↕'}</span></th>`; }
function pintarVig(conservar = false) {
  const anterior = $('#v-vig .tabla-vig');
  const pos = conservar && anterior ? [anterior.scrollTop, anterior.scrollLeft, window.scrollX, window.scrollY] : null;
  const F = S.filtro, multi = todas(), q = F.q.toUpperCase();
  const baseFs = S.vig.map(f => Object.assign({}, f, { edadMeses: edadApartado(f.per) })).filter(f => (!F.emp || f.emp === F.emp) && (!F.area || f.area === F.area) && (!F.per || f.per === F.per) && (!F.solo || f.liberar) && (!F.mon || f.moneda === F.mon) && (!F.cta || f.cuenta === F.cta) && (!F.tipo || (f.clase || 'GASTO') === F.tipo) && (!q || (f.id + ' ' + f.apartado + ' ' + f.ref + ' ' + f.per).toUpperCase().indexOf(q) >= 0));
  const fs = baseFs.filter(f => !F.antig || (F.antig === '0-1' ? f.edadMeses !== null && f.edadMeses <= 1 : F.antig === '2' ? f.edadMeses === 2 : f.edadMeses !== null && f.edadMeses >= 3));
  if (S.orden.k) ordenarVig(fs);
  const ctas = [...new Map(S.vig.filter(f => f.cuenta).map(f => [f.cuenta, { cuenta: f.cuenta, nombre: f.cuentaNombre }])).values()].sort((a, b) => a.cuenta.localeCompare(b.cuenta));
  const emps = [...new Set(S.vig.map(f => f.emp))], areas = [...new Set(S.vig.map(f => f.area))].sort();
  const ordenMes = { ENE:1, FEB:2, MAR:3, ABR:4, MAY:5, JUN:6, JUL:7, AGO:8, SEP:9, OCT:10, NOV:11, DIC:12 };
  const periodos = [...new Set(S.vig.filter(f => !F.emp || f.emp === F.emp).map(f => f.per).filter(Boolean))].sort((a,b) => { const pa=String(a).toUpperCase().split('.'), pb=String(b).toUpperCase().split('.'); const ya=Number(pa[1] || 0), yb=Number(pb[1] || 0); return (ya-yb) || ((ordenMes[pa[0]] || 0)-(ordenMes[pb[0]] || 0)); });
  let h = `<h2>Apartados vigentes${multi ? ' · todas las casas' : ''}</h2>
    <div class="filtros">
      ${multi ? `<label class="fl"><span>Casa</span><select id="fEmp"><option value="">Todas las casas</option>${emps.map(e => `<option ${e === F.emp ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></label>` : ''}
      <label class="fl"><span>Área</span><select id="fArea"><option value="">Todas las áreas</option>${areas.map(a => `<option ${a === F.area ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></label>
      <label class="fl"><span>Mes</span><select id="fPer"><option value="">Todos los meses</option>${periodos.map(per => `<option value="${esc(per)}" ${per === F.per ? 'selected' : ''}>${esc(per)}</option>`).join('')}</select></label>
      <label class="fl"><span>Moneda</span><select id="fMon"><option value="">Bs y $</option><option value="VES" ${F.mon === 'VES' ? 'selected' : ''}>Solo apartados en Bs</option><option value="USD" ${F.mon === 'USD' ? 'selected' : ''}>Solo apartados en $</option></select></label>
      <label class="fl"><span>Tipo</span><select id="fTipo"><option value="">Gastos e ingresos</option><option value="GASTO" ${F.tipo === 'GASTO' ? 'selected' : ''}>Solo gastos</option><option value="INGRESO" ${F.tipo === 'INGRESO' ? 'selected' : ''}>Solo ingresos</option></select></label>
      <label class="fl fl-cta"><span>Cuenta</span><select id="fCta"><option value="">Todas las cuentas</option>${ctas.map(c => `<option value="${esc(c.cuenta)}" ${c.cuenta === F.cta ? 'selected' : ''}>${esc(c.cuenta)}${c.nombre ? ' · ' + esc(c.nombre) : ''}</option>`).join('')}</select></label>
      <label class="fl fl-q"><span>Buscar</span><input id="fQ" placeholder="ID, apartado, referencia, mes…" value="${esc(F.q)}"></label>
      <label class="fl"><span>Ordenar por</span><span class="fl-ord"><select id="fOrd">${ORDEN_VIG.map(([k, t]) => `<option value="${k}" ${S.orden.k === k ? 'selected' : ''}>${t}</option>`).join('')}</select><button type="button" class="btn sm" id="bDir" title="Invertir el orden">${S.orden.d > 0 ? '▲ Asc.' : '▼ Desc.'}</button></span></label>
      <label class="fl fl-chk"><input type="checkbox" id="fSolo" ${F.solo ? 'checked' : ''}> <span>Solo marcados</span></label>
      <span style="flex:1"></span>${empsConta().length ? `<button class="btn sm" id="bFijos">Marcar fijos del mes anterior${multi ? ' (todas)' : ''}</button>` : ''}</div>
    <div class="vig-top">
      <div class="card vig-box"><div class="vig-tit"><b>Gastos e ingresos</b><span class="muted">· clic en una caja para filtrar</span></div>${resumenVig(fs)}</div>
      ${resumenAntiguedad(baseFs)}
    </div>
    ${saldosCuenta(fs, multi)}
    <p class="muted">Marque lo que ya tiene factura o se pagó y pulse <b>Generar liberación</b>: cada casa sale con su propio cargador SFL y su número de asiento. Se revierte el monto original en Bs y en $.</p>
    <div class="tw tabla-vig"><table data-tabla="vig2"><thead><tr><th>Liberar</th>${multi ? '<th>Casa</th>' : ''}${thOrd('id', 'ID Registro')}<th>Área</th>${thOrd('mes', 'Mes')}${thOrd('edad', 'Antigüedad')}${thOrd('apartado', 'Apartado')}${thOrd('ref', 'Referencia')}${thOrd('cuenta', 'Cuenta')}${thOrd('usd', '$', 'num')}${thOrd('ves', 'Bs', 'num')}<th>Factura</th><th>Observaciones</th></tr></thead><tbody>`;
  fs.forEach((f, i) => {
    h += `<tr class="${f.liberar ? 'marc' : ''}" data-i="${i}"><td>${f.compensa ? (empsConta().indexOf(f.emp) >= 0 ? '<button class="btn sm bComp" title="La patente no se libera: se cierra con el pago en la cuenta de pasivo. No genera cargador.">Compensado con pago</button>' : '<span class="muted">Se compensa con el pago</span>') : `<input type="checkbox" class="cbLib" ${f.liberar ? 'checked' : ''}>`}</td>
      ${multi ? `<td>${tag(f.emp)}</td>` : ''}<td style="white-space:nowrap"><b>${esc(f.id)}</b>${f.auto ? ' <span class="pill p-amber" title="Se libera sola a fin de mes">auto</span>' : ''}</td><td>${esc(f.area)}</td><td>${esc(f.per)}</td><td>${f.edadMeses === null ? '—' : f.edadMeses === 0 ? 'Mes actual' : f.edadMeses + (f.edadMeses === 1 ? ' mes' : ' meses')}</td>
      <td>${esc(f.apartado)}${f.marcadoPor ? `<br><span class="muted">Marcó: ${esc(f.marcadoPor)}</span>` : ''}</td>
      <td class="td-ref">${esc(f.ref)}</td>
      <td style="white-space:nowrap">${esc(f.cuenta || '—')}<br><span class="muted">${f.moneda === 'VES' ? 'Bs' : '$'}</span>${f.clase === 'INGRESO' ? ' <span class="pill p-green">Ingreso</span>' : ''}</td><td class="num">${fmt(f.usd)}${f.area === 'FLETES' && f.moneda === 'USD' && empsConta().indexOf(f.emp) >= 0 && f.saldoParcialUsd > 0.005 ? `<br><span class="muted">Liberado: $ ${fmt(f.parcialUsd || 0)} · Saldo: $ ${fmt(f.saldoParcialUsd)}</span><br><button class="btn sm pri bParcial" title="Generar liberación parcial proporcional con tasa histórica">Liberación parcial</button>` : ''}${empsConta().indexOf(f.emp) >= 0 && !f.liberar && !String(f.apartado).startsWith('RECUP ') ? '<br><button class="btn sm bMonto" title="Cambiar el monto (decisión de gerencia)">Modificar</button>' : ''}</td><td class="num">${fmt(f.ves)}</td>
      <td><select class="sFac">${['PENDIENTE', 'RECIBIDA', 'PAGADA', 'EN DISPUTA'].map(o => `<option ${String(f.factura || 'PENDIENTE').toUpperCase() === o ? 'selected' : ''}>${o}</option>`).join('')}</select></td>
      <td><input class="iObs" value="${esc(f.obs)}" style="min-width:180px"></td></tr>`;
  });
  if (!fs.length) h += `<tr><td colspan="${multi ? 13 : 12}" class="empty">No hay apartados con ese filtro.</td></tr>`;
  h += `</tbody><tfoot><tr><th colspan="${multi ? 9 : 8}">${fs.length} apartado(s)</th><th class="num">${fmt(sum(fs, f => f.usd))}</th><th class="num">${fmt(sum(fs, f => f.ves))}</th><th colspan="2"></th></tr></tfoot></table></div>`;
  const v = $('#v-vig'); v.innerHTML = h;
  v.querySelectorAll('tbody tr[data-i]').forEach(tr => {
    const f = fs[+tr.dataset.i];
    if (tr.querySelector('.cbLib')) tr.querySelector('.cbLib').onchange = e => { tr.classList.toggle('marc', e.target.checked); marcar(f.emp, f.id, { liberar: e.target.checked }); };
    if (tr.querySelector('.bComp')) tr.querySelector('.bComp').onclick = () => compensarPatente(f);
    if (tr.querySelector('.bMonto')) tr.querySelector('.bMonto').onclick = () => modificarMonto(f).catch(fallo);
    if (tr.querySelector('.bParcial')) tr.querySelector('.bParcial').onclick = async () => {
      const max = Number(f.saldoParcialUsd || 0);
      const raw = prompt(`Liberación parcial de Fletes · ${f.id}\nSaldo disponible: $ ${fmt(max)}\n\nIndique el monto en USD:`);
      if (raw === null) return;
      const monto = parseNum(raw);
      if (!(monto > 0) || monto > max + 0.005) { msg('Monto inválido o superior al saldo pendiente.', 'err'); return; }
      if (!confirm(`Se generará un cargador de liberación por $ ${fmt(monto)}. Los Bs se calcularán con la tasa histórica de cada línea. El apartado seguirá vigente. ¿Continuar?`)) return;
      try { const r = await call(f.emp, 'liberarFletesParcial', f.id, monto); msg(r.mensaje, 'ok'); await verVig(); }
      catch (e) { fallo(e); }
    };
    tr.querySelector('.sFac').onchange = e => marcar(f.emp, f.id, { factura: e.target.value }, true);
    tr.querySelector('.iObs').onchange = e => marcar(f.emp, f.id, { obs: e.target.value }, true);
  });
  if ($('#fEmp')) $('#fEmp').onchange = e => { F.emp = e.target.value; F.per = ''; pintarVig(); };
  $('#fArea').onchange = e => { F.area = e.target.value; pintarVig(); };
  $('#fPer').onchange = e => { F.per = e.target.value; pintarVig(); };
  v.querySelectorAll('[data-age]').forEach(b => b.onclick = () => { F.antig = b.dataset.age || ''; pintarVig(); });
  $('#fQ').oninput = e => { F.q = e.target.value; clearTimeout(window._t); window._t = setTimeout(() => { pintarVig(); const i = $('#fQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
  $('#fSolo').onchange = e => { F.solo = e.target.checked; pintarVig(); };
  $('#fOrd').onchange = e => { S.orden.k = e.target.value; pintarVig(); };
  $('#bDir').onclick = () => { S.orden.d = -S.orden.d; pintarVig(); };
  v.querySelectorAll('th[data-ord]').forEach(th => th.onclick = e => { if (e.target.closest('.rz')) return; const k = th.dataset.ord; if (S.orden.k === k) S.orden.d = -S.orden.d; else { S.orden.k = k; S.orden.d = 1; } pintarVig(); });
  $('#fCta').onchange = e => { F.cta = e.target.value; pintarVig(); };
  v.querySelectorAll('[data-sc]').forEach(tr => tr.onclick = () => { const [e, c] = tr.dataset.sc.split('|'); const igual = F.cta === c && (!multi || F.emp === e); F.cta = igual ? '' : c; if (multi) F.emp = igual ? '' : e; pintarVig(); });
  const det = v.querySelector('details.saldos'); if (det) det.ontoggle = () => { S.saldosAbierto = det.open; };
  v.querySelectorAll('[data-smodo]').forEach(b => b.onclick = e => { e.preventDefault(); S.saldosModo = b.dataset.smodo; pintarVig(); });
  $('#fMon').onchange = e => { F.mon = e.target.value; pintarVig(); };
  $('#fTipo').onchange = e => { F.tipo = e.target.value; pintarVig(); };
  v.querySelectorAll('[data-rf]').forEach(b => b.onclick = () => { const [m, t] = b.dataset.rf.split('|'); const igual = F.mon === m && F.tipo === t; F.mon = igual ? '' : m; F.tipo = igual ? '' : t; pintarVig(); });
  if ($('#bFijos')) $('#bFijos').onclick = () => marcarFijos().catch(fallo);
  actualizarBarraVig();
  if (pos) {
    const tabla = v.querySelector('.tabla-vig');
    prepararColumnas(v);
    tabla.scrollTop = pos[0]; tabla.scrollLeft = pos[1];
    window.scrollTo({ left: pos[2], top: pos[3], behavior: 'instant' });
  }
}
function actualizarBarraVig() {
  const multi = todas();
  const m = S.vig.filter(f => f.liberar), me = [...new Set(m.map(f => f.emp))];
  $('#bar').style.display = 'flex'; $('#bar').dataset.modo = 'vig';
  $('#bar').innerHTML = `<span class="muted"><b>${m.length}</b> marcado(s)${multi && me.length ? ' en ' + me.join(', ') : ''} · $ ${fmt(sum(m, f => f.usd))} · Bs ${fmt(sum(m, f => f.ves))}${pendientesVig ? ' · Guardando…' : ''}</span><span class="sp"></span>
    <button class="btn warn" id="bLiberar" ${m.length && !pendientesVig ? '' : 'disabled'}>Generar liberación</button>`;
  $('#bLiberar').onclick = () => previaLiberar().catch(fallo);
}
const cambiosVig = [];
function marcar(emp, id, cambio, silencioso) {
  const tarea = { emp, id, cambio };
  cambiosVig.push(tarea); pendientesVig++;
  const aplicar = t => { const f = S.vig.find(x => x.emp === t.emp && x.id === t.id); if (f) Object.assign(f, t.cambio); };
  aplicar(tarea);
  if (vista === 'vig') actualizarBarraVig();
  colaVig = colaVig.then(async () => {
    try {
      const r = await call(emp, 'marcar', [Object.assign({ id }, cambio)]);
      reemplazarVig(emp, r.datos);
      if (r.errores.length) erroresVig.push(...r.errores);
    } catch (e) {
      erroresVig.push(id + ': ' + (e.message || String(e)));
      try { reemplazarVig(emp, await call(emp, 'vigentes')); }
      catch { erroresVig.push('No se pudo verificar el estado. Recargue Vigentes antes de liberar.'); }
    } finally {
      cambiosVig.shift(); pendientesVig--;
      cambiosVig.forEach(aplicar);
      if (vista === 'vig') {
        if (!pendientesVig) pintarVig(true);
        else actualizarBarraVig();
      }
      if (!pendientesVig && erroresVig.length) {
        const errores = erroresVig.splice(0);
        modal(`<h2>No se guardaron todos los cambios</h2><p>${esc(errores.join(' · '))}</p><div class="acts"><button class="btn" id="mCerrar">Cerrar</button></div>`);
        $('#mCerrar').onclick = cerrar;
        if (vista === 'vig' && errores.some(x => x.includes('No se pudo verificar'))) $('#bLiberar').disabled = true;
      }
    }
  });
  return colaVig;
}
async function marcarFijos() {
  await colaVig;
  const rs = await callAll('marcarFijos', empsConta());
  rs.forEach(x => { if (x.r) reemplazarVig(x.emp, x.r.datos); });
  pintarVig(); msg(rs.map(x => x.emp + ': ' + (x.r ? x.r.mensaje : x.err)).join('\n'), 'info');
}
async function previaLiberar() {
  await colaVig;
  const emps = [...new Set(S.vig.filter(f => f.liberar).map(f => f.emp))];
  const rs = await callAll('previaLiberacion', emps);
  let h = `<h2>Generar liberación</h2><p class="muted">Se revierte cada línea tal como se registró (mismo Bs y mismo $). Un cargador por casa.</p>`;
  rs.forEach(x => {
    h += `<div class="grp"><h3>${tag(x.emp)} ${x.r ? esc(x.r.per) : ''}</h3>`;
    if (x.err || x.r.errores.length) { h += `<div class="msg err">${esc(x.err || x.r.errores.join('\n'))}</div></div>`; return; }
    const mm = x.r.aps.filter(a => a.mismoMes).length;
    h += `<div class="tw"><table><thead><tr><th>ID</th><th>Apartado</th><th>Mes</th><th class="num">$</th><th class="num">Bs</th><th class="num">Líneas</th></tr></thead><tbody>
      ${x.r.aps.map(a => `<tr><td>${esc(a.id)}</td><td>${esc(a.apartado)}</td><td>${esc(a.per)}</td><td class="num">${fmt(a.usd)}</td><td class="num">${fmt(a.ves)}</td><td class="num">${a.lineas}</td></tr>`).join('')}
      </tbody></table></div><div class="muted" style="margin-top:6px">${esc(x.r.asiento)}</div>${mm ? `<div class="msg info" style="margin-top:6px">${mm} apartado(s) son del mismo mes ${esc(x.r.per)}.</div>` : ''}</div>`;
  });
  const listos = rs.filter(x => x.r && !x.r.errores.length && x.r.aps.length).map(x => x.emp);
  h += `<div class="acts"><button class="btn" id="mCancelar">Cancelar</button>${listos.length ? `<button class="btn warn" id="mOk">Confirmar y crear ${listos.length > 1 ? listos.length + ' cargadores' : 'cargador'}</button>` : ''}</div>`;
  modal(h);
  $('#mCancelar').onclick = cerrar;
  if ($('#mOk')) $('#mOk').onclick = () => liberar(listos).catch(fallo);
}
async function liberar(emps) {
  cerrar();
  const rs = await callSeq('liberar', emps);
  modal(`<h2>Liberación</h2>${rs.map(x => `<div class="grp"><h3>${tag(x.emp)} ${x.r ? '<span class="pill p-green">Listo</span>' : '<span class="pill p-red">Error</span>'}</h3>${x.r ? `<p>${esc(x.r.mensaje)}</p>${asientosHtml(x.r)}` : `<div class="msg err">${esc(x.err)}</div>`}</div>`).join('')}
    <div class="acts"><button class="btn pri" id="mCerrar">Cerrar</button></div>`);
  $('#mCerrar').onclick = cerrar;
  verVig().catch(fallo);
}

/* ================= CONTABILIDAD ================= */
const ACC = [
  { t: 'Preparar el mes', d: 'Coloca en cada área los fijos y obligatorios del mes, y en FIJOS los que se apartaron el mes anterior (no duplica).', op: 'prepararMes',
    res: r => r.total ? `Se colocaron ${r.total} apartados para ${r.per}: ${r.detalle.join(' · ')}` : `Ya estaban los fijos y obligatorios de ${r.per}.` },
  { t: 'Revisar y generar apartado', d: 'Revisa lo cargado por las áreas, muestra el detalle por casa y genera un cargador SFL por casa.', especial: () => previaApartado(), cls: 'warn' },
  { t: 'Preliminares a tasa de cierre', d: 'Actualiza los apartados generados este mes a las tasas de cierre de Datos del mes: los de $ a la tasa BCV y los de Bs a la corporativa. Luego cambie la fecha de esos asientos en SFL.', especial: () => previaCierre(), cls: '' },
  { t: 'Liberar nómina ahora', d: 'Libera bono, utilidades y seguros (liberación automática) de meses anteriores.', op: 'liberarNomina', seq: true,
    res: r => r.liberados ? r.mensaje : 'No había apartados de nómina de meses anteriores.', conf: '¿Liberar ahora los apartados de nómina de meses anteriores?' },
  { t: 'Enviar recordatorios', d: 'Deja en cola el recordatorio de todas las áreas activas; el robot de correo los envía.', op: 'recordatorios',
    res: r => r.enviados.length ? 'En cola: ' + r.enviados.join(' · ') : 'No hay áreas con recordatorio activo.', conf: '¿Enviar los recordatorios ahora a todas las áreas?' },
  { t: 'Probar recordatorios', d: 'Le envía SOLO A USTED un correo por casa con el recordatorio de cada área, tal como lo recibirían. No molesta a nadie más.', op: 'recordatoriosPrueba', cls: '',
    res: r => r.enviados.length ? r.enviados.join(' · ') + '. El robot lo envía en máximo 10 minutos; mire la bandeja abajo.' : 'No hay áreas configuradas.', luego: () => verBandeja() }
];
const contaEmps = () => S.contaEmp ? [S.contaEmp] : empsConta();
function omitidosHtml(r) {
  const om = (r && r.omitidos) || []; if (!om.length) return '';
  const g = (t, titulo, abierto) => { const xs = om.filter(o => o.tipo === t); return xs.length ? `<details ${abierto ? 'open' : ''} style="margin-top:6px"><summary><b>${titulo}</b> (${xs.length})</summary><div class="muted" style="margin-top:4px">${xs.map(o => esc(o.codigo + ' · ' + o.area + ' · ' + o.motivo)).join('<br>')}</div></details>` : ''; };
  return `<div class="msg info" style="margin-top:8px">${g('otro', 'Revisar en el catálogo', true)}${g('hecho', 'Fijos que no se colocaron porque ya se procesaron este mes', true)}${g('catalogo', 'Se apartaron el mes anterior pero no están en el catálogo (si se repiten, créelos)', false)}</div>`;
}
async function verConta() {
  const ec = empsConta();
  if (ec.indexOf(S.contaEmp) < 0) S.contaEmp = '';
  const v = $('#v-conta');
  v.innerHTML = `<h2>Contabilidad</h2>
    ${ec.length > 1 ? `<div class="row tabs-area emps"><span class="muted">Aplicar a:</span><button class="${S.contaEmp ? '' : 'on'}" data-ce="">Todas (${ec.length})</button>${ec.map(e => `<button class="${S.contaEmp === e ? 'on' : ''}" data-ce="${esc(e)}">${esc(e)}</button>`).join('')}</div>` : ''}
    <div class="grid acciones">${ACC.map((a, i) => `<div class="card"><h3>${esc(a.t)}</h3><p class="muted">${esc(a.d)}</p><div><button class="btn ${a.cls || 'pri'}" data-acc="${i}">${esc(a.t)}</button></div></div>`).join('')}
    <div class="card"><h3>Importar libro</h3><p class="muted">Actualiza catálogo, centros de costo, distribuciones, cuentas, terceros y responsables desde el Excel de una casa.</p><div><button class="btn" id="bImp">Importar libro</button></div></div></div>
    <div id="contaRes" style="margin-top:16px"></div>
    <div id="bandeja" style="margin-top:16px"></div>
    <p class="muted" style="margin-top:16px">La revisión del correo de pagos, los recordatorios diarios y la liberación de nómina a fin de mes los hace el robot de Apps Script.</p>`;
  v.querySelectorAll('[data-ce]').forEach(b => b.onclick = () => { S.contaEmp = b.dataset.ce; verConta(); });
  v.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => accion(+b.dataset.acc).catch(fallo));
  verBandeja().catch(fallo);
  $('#bImp').onclick = () => { modal('<h2>Importar libro</h2>' + formImportar() + '<div class="acts"><button class="btn" id="mCerrar">Cerrar</button></div>'); $('#mCerrar').onclick = cerrar; ligarImportar(); };
}
async function accion(i) {
  const a = ACC[i], emps = contaEmps();
  if (a.especial) return a.especial();
  if (a.conf && !confirm(a.conf + (emps.length > 1 ? '\nCasas: ' + emps.join(', ') : ''))) return;
  const rs = a.seq ? await callSeq(a.op, emps) : await callAll(a.op, emps);
  $('#contaRes').innerHTML = `<div class="card"><h3>${esc(a.t)}</h3>${rs.map(x => `<div class="grp"><h3>${tag(x.emp)}</h3>${x.err ? `<div class="msg err">${esc(x.err)}</div>` : `<div>${esc(a.res(x.r))}</div>${omitidosHtml(x.r)}${asientosHtml(x.r)}`}</div>`).join('')}</div>`;
  if (a.luego || a.op === 'recordatorios') verBandeja().catch(fallo);
}
const hace = t => { if (!t) return ''; const m = Math.round((Date.now() - new Date(t).getTime()) / 60000); return m < 1 ? 'hace un momento' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} día(s)`; };
const fechaCorreo = t => t ? new Date(t).toLocaleString('es-VE', { timeZone: 'America/Caracas', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
async function verBandeja(selector = '#bandeja', titulo = 'Correos · bandeja de salida') {
  const caja = $(selector); if (!caja) return;
  const rs = await callAll('bandeja', contaEmps());
  const ok = rs.filter(x => x.r), ult = ok.map(x => x.r.ultimoEnvio).filter(Boolean).sort().pop();
  const atasco = ok.filter(x => x.r.pendientes && x.r.minutosEnCola > 20);
  const pend = ok.reduce((s, x) => s + x.r.pendientes, 0);
  const estado = atasco.length
    ? `<div class="msg err">Hay correos esperando hace más de 20 minutos (${atasco.map(x => x.emp + ': ' + x.r.pendientes).join(', ')}). El robot no está enviando: en Apps Script ejecute <b>probarConexion</b> y luego <b>activarRobot</b>.</div>`
    : ult ? `<div class="msg ok">El robot de correo está funcionando · último envío ${hace(ult)}${pend ? ` · ${pend} en cola (sale en máximo 10 min)` : ''}</div>`
      : `<div class="msg info">Todavía no se ha enviado ningún correo. ${pend ? `Hay ${pend} en cola: si en 10 minutos no salen, revise el robot en Apps Script.` : 'Pruebe con «Probar recordatorios».'}</div>`;
  const filas = ok.flatMap(x => x.r.correos.map(c => Object.assign({ emp: x.emp }, c))).sort((a, b) => new Date(b.creado) - new Date(a.creado)).slice(0, 30);
  const pill = c => c.estado === 'ENVIADO' ? '<span class="pill p-green">Enviado</span>' : c.estado === 'ERROR' ? '<span class="pill p-red">Error</span>' : '<span class="pill p-amber">En cola</span>';
  caja.innerHTML = `<div class="card"><div class="row"><h3 style="margin:0">${esc(titulo)}</h3><span style="flex:1"></span><button class="btn sm" id="bBand">Actualizar</button></div>${estado}
    <div class="tw"><table><thead><tr>${todas() ? '<th>Casa</th>' : ''}<th>Creado</th><th>Para</th><th>Asunto</th><th>Estado</th><th>Enviado</th></tr></thead><tbody>
    ${filas.length ? filas.map(c => `<tr>${todas() ? `<td>${tag(c.emp)}</td>` : ''}<td style="white-space:nowrap">${fechaCorreo(c.creado)}</td><td>${esc(c.para).replace(/,/g, ', ')}</td><td>${esc(c.asunto)}${c.error ? `<br><span class="muted" style="color:#b3261e">${esc(c.error)}</span>` : ''}</td>
      <td>${pill(c)}${c.estado === 'ERROR' ? ` <button class="btn sm" data-rein="${esc(c.emp)}|${c.id}">Reintentar</button>` : ''}</td><td style="white-space:nowrap">${fechaCorreo(c.enviado)}</td></tr>`).join('') : `<tr><td colspan="6" class="empty">No hay correos.</td></tr>`}
    </tbody></table></div></div>`;
  $('#bBand').onclick = () => verBandeja(selector, titulo).catch(fallo);
  caja.querySelectorAll('[data-rein]').forEach(b => b.onclick = async () => { const [e, id] = b.dataset.rein.split('|'); await call(e, 'reintentarCorreo', +id); verBandeja(selector, titulo).catch(fallo); });
}
async function verControlLiberacionesAuto() {
  const caja = $('#controlLiberacionesAuto'); if (!caja) return;
  const rs = await callAll('liberacionesAutomaticas', contaEmps());
  const filas = rs.filter(x => x.r).flatMap(x => x.r.map(c => Object.assign({ emp: x.emp }, c)))
    .sort((a, b) => new Date(b.creado_en) - new Date(a.creado_en));
  caja.innerHTML = `<div class="card"><div class="row"><h3 style="margin:0">Control de liberaciones automáticas</h3><span style="flex:1"></span><button class="btn sm" id="bAutoRef">Actualizar</button></div>
    <p class="muted">Solo incluye cargadores de liberaciones ejecutadas por el robot. No incluye apartados ni cargadores manuales. El envío confirmado por Gmail y la incorporación al ERP se controlan por separado.</p>
    <div class="tw"><table><thead><tr>${todas() ? '<th>Casa</th>' : ''}<th>Fecha</th><th>Período / asiento</th><th>Destinatario</th><th>Envío Gmail</th><th>Incorporación ERP</th><th>Evidencia</th></tr></thead><tbody>
    ${filas.length ? filas.map(c => `<tr>${todas() ? `<td>${tag(c.emp)}</td>` : ''}<td style="white-space:nowrap">${fechaCorreo(c.creado_en)}</td><td>${esc(c.periodos || '—')}<br><b>${esc(c.asientos || '—')}</b></td><td>${esc(c.para).replace(/,/g, ', ')}</td>
      <td>${c.enviado_en ? '<span class="pill p-green">Enviado</span><br><span class="muted">' + fechaCorreo(c.enviado_en) + '</span>' : c.error ? '<span class="pill p-red">Error</span><br>' + esc(c.error) : '<span class="pill p-amber">Pendiente</span>'}</td>
      <td>${c.erp_confirmado_en ? '<span class="pill p-green">Confirmado</span><br><span class="muted">' + fechaCorreo(c.erp_confirmado_en) + '<br>' + esc(c.erp_confirmado_por) + '</span>' : '<span class="pill p-amber">Pendiente</span>' + (c.enviado_en ? `<br><button class="btn sm pri" data-erp="${esc(c.emp)}|${c.id}">Confirmar incorporación</button>` : '')}</td>
      <td>${c.gmail_message_id ? `<span class="muted">ID Gmail:<br>${esc(c.gmail_message_id)}</span>` : '<span class="muted">Sin ID de mensaje</span>'}</td></tr>`).join('') : `<tr><td colspan="7" class="empty">Todavía no hay liberaciones automáticas registradas.</td></tr>`}
    </tbody></table></div></div>`;
  $('#bAutoRef').onclick = () => verControlLiberacionesAuto().catch(fallo);
  caja.querySelectorAll('[data-erp]').forEach(b => b.onclick = async () => {
    const [emp, id] = b.dataset.erp.split('|');
    if (!confirm('¿Confirma que el cargador de esta liberación automática ya fue incorporado al ERP? Esta acción quedará registrada con su usuario y fecha.')) return;
    try { await call(emp, 'confirmarCargaERP', +id); msg('Incorporación al ERP confirmada y registrada.'); await verControlLiberacionesAuto(); }
    catch (e) { fallo(e); }
  });
}
async function verCorreos() {
  const v = $('#v-correos');
  v.innerHTML = `<h2>Correos enviados</h2><p class="muted">Historial de los correos generados por el sistema y gestionados por el robot. Aquí puede verificar destinatarios, asunto, estado, fecha de envío y errores. La vista incluye también los correos pendientes y fallidos para facilitar su seguimiento.</p><div id="correosListado"></div><div id="controlLiberacionesAuto" style="margin-top:22px"></div>`;
  await verBandeja('#correosListado', 'Historial de correos');
  await verControlLiberacionesAuto();
}
async function previaApartado() {
  const rs = await callAll('previaApartado', contaEmps());
  let h = '<h2>Generar apartado</h2>';
  rs.forEach(x => {
    h += `<div class="grp"><h3>${tag(x.emp)} ${x.r ? esc(x.r.per) : ''}</h3>`;
    if (x.err) { h += `<div class="msg err">${esc(x.err)}</div></div>`; return; }
    const p = x.r;
    if (p.faltanTasas) { h += '<div class="msg err">Faltan la tasa corporativa y la tasa BCV del mes (Inicio › Datos del mes).</div></div>'; return; }
    if (p.errores.length) h += `<div class="msg err">Corrija antes de generar:\n• ${p.errores.map(esc).join('\n• ')}</div>`;
    if (p.avisos.length) h += `<div class="msg info">${p.avisos.map(esc).join('<br>')}</div>`;
    if (p.sinMonto.length) h += `<div class="msg info">Sin monto (quedan pendientes): ${p.sinMonto.map(esc).join(', ')}</div>`;
    if (p.provSinAnular && p.provSinAnular.length) h += `<div class="msg err">Antes de subir el apartado final, anule en SFL la provisión semanal y márquela en «Provisión semanal»: ${p.provSinAnular.map(x => 'S' + x.semana + ' ' + esc(x.asiento) + ' (' + montoMon(x.usd, x.ves) + ')').join(', ')}.</div>`;
    if (p.reversoSemanal && p.reversoSemanal.n) h += `<div class="msg info">Este cargador incluye el reverso de la provisión semanal registrada en ${esc(p.per)}: ${p.reversoSemanal.n} rubro(s) por ${montoMon(p.reversoSemanal.total, p.reversoSemanal.totalVES)}.</div>`;
    if (p.aps.length) h += `<div class="tw"><table><thead><tr><th>Área</th><th>Apartado</th><th>Moneda</th><th class="num">$</th><th class="num">Bs</th><th class="num">Líneas</th></tr></thead><tbody>
      ${p.aps.map(a => `<tr><td>${esc(a.area)}</td><td>${esc(a.apartado)}<br><span class="muted">${esc(a.ref)}</span>${a.acum ? `<br><span class="pill p-blue" title="Se reversa ${esc(a.acum.reversa.join(', '))}">Acumulado: ${fmt(a.acum.anterior)} + ${fmt(a.acum.mes)} = ${fmt(a.acum.total)}</span>` : ''}</td><td>${esc(a.moneda)}</td><td class="num">${fmt(a.usd)}</td><td class="num">${fmt(a.ves)}</td><td class="num">${a.lineas}</td></tr>`).join('')}
      </tbody><tfoot><tr><th colspan="3">${p.aps.length} apartados</th><th class="num">${fmt(sum(p.aps, a => a.usd))}</th><th class="num">${fmt(sum(p.aps, a => a.ves))}</th><th></th></tr></tfoot></table></div>
      <div class="muted" style="margin-top:6px">${esc(p.asiento)} · ${(p.cuadre || []).map(c => esc(c.clase) + (c.cuadra ? ' cuadra' : ' NO cuadra')).join(' · ')}</div>
      ${(p.porCuenta || []).length ? `<details class="porcta" open><summary><b>Por cuenta de gasto/ingreso</b> <span class="muted">· revise que cada monto vaya a la cuenta correcta</span></summary>
        <div class="tw"><table><thead><tr><th>Cuenta</th><th>Nombre</th><th class="num">Apartados</th><th class="num">$</th><th class="num">Bs</th><th>Control</th></tr></thead><tbody>
        ${p.porCuenta.map(c => `<tr><td style="white-space:nowrap"><b>${esc(c.cuenta)}</b></td><td>${esc(c.nombre)}</td><td class="num" title="${esc(c.apartados.join(', '))}">${c.apartados.length}</td><td class="num">${fmt(c.usd)}</td><td class="num">${fmt(c.ves)}</td>
          <td>${c.distinta.length ? `<span class="pill p-red" title="La cuenta escrita en la carga no es la del catálogo">Revisar: ${esc(c.distinta.join(', '))}</span>` : '<span class="pill p-green">Correcta</span>'}</td></tr>`).join('')}
        </tbody></table></div></details>` : ''}`;
    else h += '<p class="muted">No hay apartados con monto.</p>';
    h += '</div>';
  });
  const listos = rs.filter(x => x.r && !x.r.faltanTasas && !x.r.errores.length && x.r.aps.length).map(x => x.emp);
  h += `<div class="acts"><button class="btn" id="mCerrar">Cerrar</button>${listos.length ? `<button class="btn warn" id="mOk">Generar ${listos.length > 1 ? listos.length + ' cargadores (' + listos.join(', ') + ')' : 'y crear cargador'}</button>` : ''}</div>`;
  modal(h);
  $('#mCerrar').onclick = cerrar;
  if ($('#mOk')) $('#mOk').onclick = () => generarAp(listos).catch(fallo);
}
async function previaCierre() {
  const rs = await callAll('cierrePrevia', contaEmps());
  let h = '<h2>Preliminares a tasa de cierre</h2><p class="muted">Apartados generados en el mes, vigentes y sin marcar para liberar (no incluye la recuperación PRISMA ni la provisión semanal). Los de <b>$</b> conservan los dólares y se recalculan los Bs a la <b>tasa BCV de cierre</b>; los de <b>Bs</b> conservan los bolívares y se recalculan los $ a la <b>tasa corporativa de cierre</b>. Se actualizan también los cargadores guardados.</p>';
  rs.forEach(x => {
    h += `<div class="grp"><h3>${tag(x.emp)} ${x.r ? esc(x.r.per) + ` <span class="muted" style="font-weight:400">· BCV ${fmt(x.r.tasaBcv, 4)} · corporativa ${fmt(x.r.tasaCorp, 4)}</span>` : ''}</h3>`;
    if (x.err) { h += `<div class="msg err">${esc(x.err)}</div></div>`; return; }
    const p = x.r;
    if (p.avisos.length) h += `<div class="msg ${p.avisos.some(a => a.startsWith('Faltan')) ? 'err' : 'info'}">${p.avisos.map(esc).join('<br>')}</div>`;
    const fs = p.filas.filter(f => f.cambia);
    if (!p.filas.length) h += '<p class="muted">No hay apartados preliminares en el mes.</p>';
    else if (!fs.length) h += `<p class="muted">Los ${p.filas.length} apartados del mes ya están a las tasas de cierre.</p>`;
    else h += `<div class="tw"><table><thead><tr><th>Asiento</th><th>Apartado</th><th>Mon.</th><th class="num">Monto</th><th class="num">Tasa antes</th><th class="num">Tasa cierre</th><th class="num">Antes</th><th class="num">Ahora</th><th class="num">Diferencia</th></tr></thead><tbody>
      ${fs.map(f => `<tr><td>${esc(f.asiento)}</td><td>${esc(f.codigo)} <span class="muted">${esc(f.idRegistro)}</span></td><td>${f.moneda === 'USD' ? '$' : 'Bs'}</td><td class="num">${fmt(f.montoFijo)}</td><td class="num">${fmt(f.tasaAntes, 4)}</td><td class="num">${fmt(f.tasa, 4)}</td>
        <td class="num">${f.moneda === 'USD' ? 'Bs ' : '$ '}${fmt(f.antes)}</td><td class="num"><b>${f.moneda === 'USD' ? 'Bs ' : '$ '}${fmt(f.despues)}</b></td><td class="num">${fmt(f.dif)}</td></tr>`).join('')}
      </tbody></table></div><div class="muted" style="margin-top:6px">${fs.length} apartado(s) cambian · diferencia total: Bs ${fmt(p.difVes)} (de los apartados en $) · $ ${fmt(p.difUsd)} (de los apartados en Bs)</div>`;
    h += '</div>';
  });
  const listos = rs.filter(x => x.r && x.r.cambian && !x.r.avisos.some(a => a.startsWith('Faltan'))).map(x => x.emp);
  h += `<div class="acts"><button class="btn" id="mCerrar">Cerrar</button>${listos.length ? `<button class="btn warn" id="mOk">Actualizar ${listos.join(', ')}</button>` : ''}</div>`;
  modal(h); $('#modal').style.maxWidth = '1180px';
  const cerrarAncho = () => { $('#modal').style.maxWidth = ''; cerrar(); };
  $('#mCerrar').onclick = cerrarAncho;
  if ($('#mOk')) $('#mOk').onclick = async () => {
    if (!confirm('¿Actualizar los apartados preliminares a las tasas de cierre? Después cambie la fecha de esos asientos en SFL y compare.')) return;
    cerrarAncho();
    try {
      const r = await callSeq('cierreAplicar', listos);
      modal(`<h2>Tasas de cierre aplicadas</h2>${r.map(x => `<div class="grp"><h3>${tag(x.emp)}</h3>${x.r ? `<p>${x.r.actualizados} apartado(s) actualizados · asientos ${esc(x.r.asientos.join(', ') || '—')}. Cambie la fecha de esos asientos en SFL y compare con el cargador (Cargadores SFL › descargar).</p>${x.r.avisos.length ? `<div class="msg info">${x.r.avisos.map(esc).join('<br>')}</div>` : ''}` : `<div class="msg err">${esc(x.err)}</div>`}</div>`).join('')}<div class="acts"><button class="btn pri" id="mCerrar">Cerrar</button></div>`);
      $('#mCerrar').onclick = cerrar;
    } catch (x) { fallo(x); }
  };
}
async function generarAp(emps) {
  cerrar();
  const rs = await callSeq('generarApartado', emps);
  modal(`<h2>Apartado generado</h2>${rs.map(x => `<div class="grp"><h3>${tag(x.emp)} ${x.r ? '<span class="pill p-green">Listo</span>' : '<span class="pill p-red">Error</span>'}</h3>${x.r ? `<p>${esc(x.r.mensaje)}</p>${asientosHtml(x.r)}` : `<div class="msg err">${esc(x.err)}</div>`}</div>`).join('')}
    <div class="acts"><button class="btn pri" id="mCerrar">Cerrar</button></div>`);
  $('#mCerrar').onclick = cerrar;
}

/* ---------- Patente: compensar con el pago real (con alcance si el pago fue distinto) ---------- */
function compensarPatente(f) {
  const mon = f.moneda === 'VES' ? 'Bs' : '$', apartado = f.moneda === 'VES' ? f.ves : f.usd;
  const pintar = () => {
    modal(`<h2>Compensado con pago · ${esc(f.apartado)}</h2>
      <p class="muted">${esc(f.id)} · ${esc(f.per)} · ${esc(f.ref)}<br>La patente no se libera: se cierra con el pago en la cuenta de pasivo. Si el pago real fue distinto, la herramienta genera un <b>alcance</b> por la diferencia con las mismas cuentas, centros y referencia.</p>
      <div class="kvs" style="grid-template-columns:minmax(0,1fr)">
        <div class="kv"><label>Apartado</label><b>${mon} ${fmt(apartado)}</b></div>
        <div class="kv"><label>Pago real (${mon})</label><input id="cpReal" inputmode="decimal" value="${fmtIn(apartado)}" style="max-width:220px"></div>
        <div class="kv"><label>Diferencia</label><b id="cpDif">—</b></div>
        <div class="kv"><label>Asiento o referencia del pago</label><input id="cpNota" placeholder="ej. CG00004020 / planilla municipal"></div>
      </div>
      <div class="acts"><button class="btn" id="mCerrar">Cancelar</button><button class="btn warn" id="cpOk">Compensar</button></div>`);
    const dif = () => { const n = parseNum($('#cpReal').value); const d = isNaN(n) || n === '' ? NaN : Math.round((n - apartado) * 100) / 100;
      $('#cpDif').textContent = isNaN(d) ? '—' : d === 0 ? 'Sin diferencia: no hace falta alcance' : `${d > 0 ? '+' : ''}${fmt(d)} · ${d > 0 ? 'pago mayor: alcance de más gasto' : 'pago menor: alcance que reversa gasto'}`; return n; };
    $('#cpReal').oninput = dif; dif();
    $('#mCerrar').onclick = cerrar;
    $('#cpOk').onclick = async () => {
      const n = dif(); if (!(n > 0)) { alert('Escriba el monto real pagado.'); return; }
      try { const r = await call(f.emp, 'compensarAlcance', f.id, n, $('#cpNota').value.trim()); cerrar(); msg(r.mensaje); await verVig(); } catch (x) { fallo(x); }
    };
  };
  pintar();
}

/* ---------- Cambiar el monto de un apartado vigente ---------- */
async function modificarMonto(f) {
  const mon = f.moneda === 'VES' ? 'Bs' : '$', actual = f.moneda === 'VES' ? f.ves : f.usd;
  const compuesto = !!f.cuentaAdicional;
  const adicionalActual = f.moneda === 'VES' ? (f.montoAdicionalVes || 0) : (f.montoAdicionalUsd || 0);
  const gastoActual = Math.max(0, actual - adicionalActual);
  const st = { nuevo: compuesto ? gastoActual : '', adicional: compuesto ? adicionalActual : 0, motivo: '', modo: '', prev: null };
  const pintar = () => {
    const p = st.prev;
    modal(`<h2>Modificar monto · ${esc(f.apartado)}</h2>
      <p class="muted">${esc(f.id)} · ${esc(f.per)} · ${esc(f.ref)}<br>Monto actual total: <b>${mon} ${fmt(actual)}</b>. ${compuesto ? 'El gasto se redistribuye entre los centros de costo y las retenciones se mantienen en una línea independiente.' : 'El monto nuevo se reparte en los mismos centros y cuentas, en la misma proporción y a la misma tasa.'}</p>
      <div class="kvs" style="grid-template-columns:minmax(0,1fr)">
        ${compuesto ? `<div class="kv"><label>Gasto HCM – distribución por personal (${mon})</label><input id="mmNuevo" inputmode="decimal" value="${fmtIn(st.nuevo)}" placeholder="0.00" style="max-width:240px"></div>
        <div class="kv"><label>${esc(f.etiquetaAdicional || 'Retenciones HCM')} – línea única (${mon})</label><input id="mmAdicional" inputmode="decimal" value="${fmtIn(st.adicional)}" placeholder="0.00" style="max-width:240px"><small class="muted">Cuenta contable: ${esc(f.cuentaAdicional)}</small></div>
        <div class="kv"><label>Nuevo total (${mon})</label><b id="mmTotal">${fmt(st.nuevo + st.adicional)}</b></div>` : `<div class="kv"><label>Monto nuevo (${mon})</label><input id="mmNuevo" inputmode="decimal" value="${st.nuevo === '' ? '' : fmtIn(st.nuevo)}" placeholder="0.00" style="max-width:220px"></div>`}
        <div class="kv"><label>Motivo</label><input id="mmMot" value="${esc(st.motivo)}" placeholder="ej. Decisión de gerencia, aprobado por …"></div>
        <div class="kv"><label>¿Dónde está el asiento en SFL?</label><div>
          <label class="chk" style="display:flex;gap:8px;align-items:flex-start;justify-content:flex-start;text-align:left;margin:4px 0"><input type="radio" name="mmModo" value="DIARIO" style="width:auto;flex:none" ${st.modo === 'DIARIO' ? 'checked' : ''}><span>En el <b>diario</b>: lo corrijo a mano en SFL (aquí se corrige el apartado y su cargador)</span></label>
          <label class="chk" style="display:flex;gap:8px;align-items:flex-start;justify-content:flex-start;text-align:left;margin:4px 0"><input type="radio" name="mmModo" value="MAYOR" style="width:auto;flex:none" ${st.modo === 'MAYOR' ? 'checked' : ''}><span>En el <b>mayor</b>: sale un cargador nuevo con el reverso de lo asentado y el monto correcto</span></label></div></div>
      </div>
      ${p ? `<div class="tw" style="margin-top:10px"><table><thead><tr><th>Cuenta</th><th>Centro</th><th class="num">Antes $</th><th class="num">Ahora $</th><th class="num">Antes Bs</th><th class="num">Ahora Bs</th></tr></thead><tbody>
        ${p.lineas.map(l => `<tr><td>${esc(l.cuenta)}</td><td>${esc(l.cc)}</td><td class="num">${fmt(l.antesUsd)}</td><td class="num"><b>${fmt(l.usd)}</b></td><td class="num">${fmt(l.antesVes)}</td><td class="num"><b>${fmt(l.ves)}</b></td></tr>`).join('')}</tbody></table></div>
        ${p.compuesto ? `<p><b>Gasto:</b> ${mon} ${fmt(p.gastoNuevo)} · <b>${esc(f.etiquetaAdicional || 'Retenciones HCM')}:</b> ${mon} ${fmt(p.adicionalNuevo)} · <b>Total:</b> ${mon} ${fmt(p.gastoNuevo + p.adicionalNuevo)}</p>` : ''}
        <p class="muted">Asiento original: ${esc(p.asiento)}${!p.puedeDiario ? ' · vino de la carga inicial: solo se puede con «reverso y nuevo asiento».' : ''}</p>` : ''}
      <div class="acts"><button class="btn" id="mCerrar">Cancelar</button><button class="btn" id="mmVer">Ver cálculo</button>${p ? '<button class="btn warn" id="mmOk">Aplicar</button>' : ''}</div>`);
    const leer = () => { const n = parseNum($('#mmNuevo').value); st.nuevo = isNaN(n) ? '' : n; if (compuesto) { const ad = parseNum($('#mmAdicional').value); st.adicional = isNaN(ad) ? 0 : ad; $('#mmTotal').textContent = fmt((Number(st.nuevo)||0) + st.adicional); } st.motivo = $('#mmMot').value.trim(); const r = document.querySelector('input[name=mmModo]:checked'); st.modo = r ? r.value : ''; };
    const invalidarPrevia = () => { leer(); st.prev = null; if ($('#mmOk')) $('#mmOk').disabled = true; };
    $('#mmNuevo').oninput = invalidarPrevia;
    if (compuesto) $('#mmAdicional').oninput = invalidarPrevia;
    document.querySelectorAll('input[name=mmModo]').forEach(r => r.onchange = leer); $('#mmMot').oninput = leer;
    $('#mCerrar').onclick = cerrar;
    $('#mmVer').onclick = async () => { leer(); if (!(st.nuevo > 0) || (compuesto && st.adicional < 0)) { msg('Revise el monto del gasto y las retenciones.', 'err'); return; } try { st.prev = await call(f.emp, 'montoPrevia', f.id, st.nuevo, compuesto ? st.adicional : 0); pintar(); } catch (x) { fallo(x); } };
    if ($('#mmOk')) $('#mmOk').onclick = async () => {
      leer();
      if (!st.modo) { alert('Elija si el asiento está en el diario o en el mayor de SFL.'); return; }
      if (!st.motivo) { alert('Escriba el motivo.'); return; }
      const totalNuevo = st.nuevo + (compuesto ? st.adicional : 0);
      if (!confirm(`¿Cambiar ${f.apartado} de ${mon} ${fmt(actual)} a ${mon} ${fmt(totalNuevo)}?`)) return;
      try { const r = await call(f.emp, 'montoAplicar', f.id, st.nuevo, compuesto ? st.adicional : 0, st.modo, st.motivo); cerrar(); msg(r.mensaje); await verVig(); } catch (x) { fallo(x); }
    };
  };
  pintar();
}

/* ================= CARGADORES ================= */
async function verCarg() {
  const rs = await callAll('asientos', empsVista());
  const fs = rs.filter(x => x.r).flatMap(x => x.r.map(a => Object.assign({ emp: x.emp }, a))).sort((a, b) => b.t - a.t);
  $('#v-carg').innerHTML = `<h2>Cargadores SFL</h2><p class="muted">Del más reciente al más antiguo. Cada archivo se arma al momento con las líneas guardadas del asiento.</p>
    <div class="tw"><table><thead><tr><th>Fecha</th><th>Casa</th><th>Asiento</th><th>Tipo</th><th>Mes</th><th class="num">Líneas</th><th class="num">Débitos $</th><th class="num">Débitos Bs</th><th>Generado por</th><th></th></tr></thead><tbody>
    ${fs.map(a => `<tr><td class="muted" style="white-space:nowrap">${esc(fechaHora(a.t))}</td><td>${tag(a.emp)}</td><td><b>${esc(a.numero)}</b></td><td>${esc(a.tipo)}${a.anulado ? ' <span class="pill p-red" title="' + esc(a.anulacion) + '">Anulado en SFL</span>' : ''}</td><td>${esc(a.per)}</td>
      <td class="num">${a.lineas}</td><td class="num">${fmt(a.usd)}</td><td class="num">${fmt(a.ves)}</td><td class="muted">${esc(a.por)}</td><td class="links">${descarga(a)}${(a.tipo === 'LIBERACION' || a.tipo === 'RECUPERACION' || a.tipo === 'AJUSTE') && !a.anulado && empsConta().indexOf(a.emp) >= 0 ? ` <button class="btn sm" data-anul="${a.id}" data-anemp="${esc(a.emp)}" data-anum="${esc(a.numero)}" title="Úselo si anuló este asiento en SFL: los apartados vuelven a vigentes para liberarlos de nuevo">Anulado en SFL</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="10" class="empty">Aún no hay cargadores.</td></tr>'}
    </tbody></table></div>`;
  $('#v-carg').querySelectorAll('[data-anul]').forEach(b => b.onclick = async () => {
    const ref = prompt(`¿Ya anuló en SFL la liberación ${b.dataset.anum}?\nSus apartados volverán a «Vigentes» y podrá liberarlos de nuevo.\n\nEscriba el N° o referencia de la anulación en SFL y pulse Aceptar:`, '');
    if (ref === null) return;
    try { const r = await call(b.dataset.anemp, 'anularCargador', +b.dataset.anul, ref); msg(r.mensaje); await verCarg(); } catch (x) { fallo(x); }
  });
}

/* ================= GENERADOR DE RESERVAS Y CONTINGENCIAS ================= */
const RV = { empresa: '', info: null, resultado: null };
async function verReservas() {
  if (S.emp === 'COFERSA') return verMerma();
  if (S.unidad !== 'MAYOREO') { $('#v-reservas').innerHTML = '<div class="card"><h2>Reservas e impuestos semanales</h2><p>Pendiente de definir las reglas fiscales y cuentas de esta unidad. No se aplicarán las reglas de Mayoreo.</p></div>'; return; }
  const opciones = S.emps.filter(e => e.conta).map(e => e.empresa);
  if (!opciones.length && !S.admin) { $('#v-reservas').innerHTML = '<div class="card empty">Esta sección es exclusiva de Contabilidad.</div>'; return; }
  if (!RV.empresa || !opciones.includes(RV.empresa)) RV.empresa = opciones.includes(S.emp) ? S.emp : (opciones[0] || S.emp);
  RV.resultado = null;
  await cargarXlsxLib();
  const hoy = new Date(); const fecha = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0') + '-' + String(hoy.getDate()).padStart(2, '0');
  const esPrisma = /PRISMA/i.test(RV.empresa);
  $('#v-reservas').innerHTML = `<div class="rv-head"><div><div class="rv-kicker">HERRAMIENTA CONTABLE</div><h2>Reservas e impuestos semanales</h2><p class="muted">${esPrisma ? 'PRISMA: servicios prestados, Patente y LOCTI. Esta filial no genera reservas.' : 'Carga el balance una sola vez para calcular reservas, Patente, LOCTI y servicios prestados, y generar sus cargadores SFL.'}</p></div><div class="rv-head-note"><b>Procesamiento temporal</b><span>Los archivos y resultados no se guardan en la base de datos.</span></div></div>
    <div class="card rv-panel"><div class="rv-section-title"><span class="rv-step">01</span><div><h3>Parámetros del cálculo</h3><p class="muted">Indique la filial, el período y los datos del asiento.</p></div></div><div class="grid rv-fields">
      <div><label>Filial</label><select id="rvEmpresa">${opciones.map(e => `<option ${e === RV.empresa ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></div>
      ${esPrisma ? '<div><label>Moneda del cargador</label><input value="Ambas monedas" disabled></div>' : `<div><label>Moneda del cargador</label><select id="rvMoneda"><option value="AMBAS">Ambas monedas</option><option value="USD">Solo dólares</option><option value="VES">Solo bolívares</option></select></div>`}
      <div><label>Ejercicio</label><input id="rvEjercicio" value="25/26" placeholder="25/26"></div>
      <div><label>Fecha del asiento</label><input id="rvFecha" type="date" value="${fecha}"></div>
      <div><label>Número de asiento</label><input id="rvAsiento" value="CG000000" placeholder="CG000000"></div><div><label>Tasa manual para Patente y LOCTI</label><input id="rvTasa" type="number" min="0.000001" step="0.0001" placeholder="Ej. 250.00" required><small>Los importes calculados en Bs se convierten a USD dividiéndolos entre esta tasa.</small></div>
      <div><label for="rvBcvDia">Tasa BCV del día (Bs/USD)</label><input id="rvBcvDia" type="number" min="0.000001" step="any" required><small>Convierte servicios PRISMA de USD a Bs.</small></div>
    </div></div>
    <div class="card rv-panel"><div class="rv-section-title"><span class="rv-step">02</span><div><h3>Archivos contables</h3><p class="muted">El balance se carga una sola vez y alimenta todos los cálculos. Cargue además los reportes exportados de SFL. Se utiliza la primera hoja de cada archivo. El Mayor 7.1.4 debe contener Centro Costos y débitos/créditos locales y en dólares; no requiere columna Cuenta. El Mayor 7.1.3.19 es opcional para la bonificación por egreso.</p></div></div><div class="grid rv-files">
      <div class="rv-file"><label>Balance de comprobación <span class="lock">Obligatorio</span></label><input id="rvBalance" type="file" accept=".xls,.xlsx,.xlsb"><small>Base de ventas y saldos contables.</small></div>
      ${esPrisma ? '' : `<div class="rv-file"><label>Mayor analítico 7.1.4 <span class="lock">Obligatorio</span></label><input id="rvMayor714" type="file" accept=".xls,.xlsx,.xlsb"><small>Centro Costos y débitos/créditos locales y en dólares. No requiere columna Cuenta.</small></div>`}
      ${esPrisma ? '' : `<div class="rv-file"><label>Mayor analítico 7.1.3.19 <span class="pill">Opcional</span></label><input id="rvMayor713" type="file" accept=".xls,.xlsx,.xlsb"><small>Si se omite, la bonificación por egreso se considera cero.</small></div>`}
    </div><div class="rv-actions"><button class="btn pri" id="rvProcesar">${esPrisma ? 'Calcular impuestos y servicios' : 'Calcular reservas y generar cargadores'}</button><span id="rvEstado" class="muted" role="status">Listo para procesar los archivos.</span></div></div>
    <div id="rvDistribucion"></div><div id="rvResultado"></div>`;
  $('#rvEmpresa').onchange = () => { RV.empresa = $('#rvEmpresa').value; verReservas().catch(fallo); };
  $('#rvProcesar').onclick = () => procesarReservas().catch(fallo);
  $('#v-reservas').querySelectorAll('input, select').forEach(el => { if (el.id !== 'rvEmpresa') el.addEventListener('change', () => { RV.resultado = null; const out = $('#rvResultado'); if (out) out.innerHTML = ''; }); });
  if (esPrisma) $('#rvDistribucion').innerHTML = ''; else await cargarDistribucionReservas();
}
async function verMerma() {
  const root = $('#v-reservas');
  if (!S.emps.some(e=>e.empresa==='COFERSA' && e.conta)) { root.innerHTML='<div class="card empty">Esta sección es exclusiva de Contabilidad.</div>'; return; }
  await cargarXlsxLib();
  root.innerHTML=`<div class="rv-head"><div><div class="rv-kicker">HERRAMIENTA CONTABLE</div><h2>Reservas e impuestos semanales</h2><p>COFERSA · RECU13 · Provisión por merma</p></div></div>
  <div class="card rv-panel"><div class="rv-section-title"><span class="rv-step">01</span><h3>Parámetros del cálculo</h3></div><div class="grid rv-fields">
  <div><label>Fecha del asiento</label><input id="mmFecha" type="date"></div><div><label>Número de asiento</label><input id="mmAsiento"></div><div><label>Tasa de cambio del dólar (CRC/USD)</label><input id="mmTasa" type="number" min="0.0001" step="any" required><small class="muted">Colones por dólar · cargador en USD</small></div><div><label>Devoluciones CRC</label><input id="mmDev" type="number" min="0" step="0.01" value="0"></div><div><label>Centro de costo de gasto</label><input id="mmCC" value="4-03-00" readonly></div><div><label>Centro de costo de contrapartida</label><input id="mmContra" value="0-00-00" readonly></div></div></div>
  <div class="card rv-panel"><div class="rv-section-title"><span class="rv-step">02</span><h3>Balance de comprobación</h3></div><input id="mmBalance" type="file" accept=".xls,.xlsx,.xlsb"><p class="muted">Moneda local · Cambio Neto (columna H). Se reconoce la hoja Balance comprobación.</p><button class="btn pri" id="mmProcesar">Calcular reserva y generar cargador</button><span id="mmEstado" role="status"></span></div><div id="mmResultado"></div>`;
  root.querySelectorAll('input').forEach(el=>el.onchange=()=>{$('#mmResultado').innerHTML='';});
  $('#mmProcesar').onclick=async()=>{
    const btn=$('#mmProcesar'), estado=$('#mmEstado'), out=$('#mmResultado'); btn.disabled=true; out.innerHTML=''; estado.textContent='Procesando…';
    try {
      const file=$('#mmBalance').files[0]; if(!file) throw Error('Seleccione el balance.');
      const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellFormula:false});
      const name=wb.SheetNames.find(n=>/balance.*comprobaci/i.test(n))||wb.SheetNames[0];
      const balance=XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,raw:true,defval:''});
      const body={empresa:'COFERSA',balance,fecha:$('#mmFecha').value,asiento:$('#mmAsiento').value,tasaApartados:Number($('#mmTasa').value),devoluciones:Number($('#mmDev').value)};
      const resp=await fetch('/api/reservas',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}); const x=await resp.json(); if(!x.ok)throw Error(x.error); const r=x.r;
      const rows=[...r.detalle.map(d=>[d.cuenta+' · '+d.nombre+(d.ausente?' (no figura: cero)':''),d.monto]),['Ventas brutas',r.brutas],['Devoluciones',r.devoluciones],['Descuentos en facturas',r.descuentos],['Otros descuentos',r.otros],['Ventas netas',r.netas],['Reserva 0,5%',r.reserva],['Mercadería dañada',r.danada],['Ajuste',r.ajuste]];
      out.innerHTML=`<div class="card rv-panel rv-result"><div class="rv-report-title"><div><div class="rv-kicker">COFERSA</div><h2>REPORTE DE RESERVA POR MERMA</h2><p>${esc(r.fecha)} · ${esc(r.asiento)}</p></div></div><div class="tw"><table class="rv-report-table"><thead><tr><th>Concepto</th><th class="num">Monto CRC</th></tr></thead><tbody>${rows.map(([n,v],i)=>`<tr class="${i===rows.length-1?'rv-total':''}"><td>${esc(n)}</td><td class="num">${fmt(v,2)}</td></tr>`).join('')}</tbody></table></div><p class="muted">Tasa CRC/USD: ${fmt(r.tasa,4)} · Cargador SFL exclusivamente en USD.</p><h3>${r.ajuste<0?'Reversión':r.ajuste>0?'Provisión adicional':'Sin ajuste'}</h3><div class="tw"><table class="rv-report-table"><thead><tr><th>Cuenta</th><th>CC</th><th>Débito CRC</th><th>Crédito CRC</th><th>Débito USD</th><th>Crédito USD</th></tr></thead><tbody>${r.lineas.map(l=>`<tr><td>${esc(l.cuenta)}</td><td>${esc(l.cc)}</td><td>${fmt(l.debV,2)}</td><td>${fmt(l.creV,2)}</td><td>${fmt(l.debU,2)}</td><td>${fmt(l.creU,2)}</td></tr>`).join('')}</tbody></table></div><div class="row rv-downloads">${r.loader?'<button class="btn pri" id="mmLoader">Descargar cargador SFL</button>':''}<button class="btn" id="mmReport">Descargar reporte Excel</button></div></div>`;
      if(r.loader)$('#mmLoader').onclick=()=>descargarBase64(r.loader,'Cargador_Merma_COFERSA.xlsx'); $('#mmReport').onclick=()=>descargarBase64(r.report,'Reporte_Merma_COFERSA.xlsx'); estado.textContent='Cálculo terminado.';
    } catch(e){estado.textContent=e.message||String(e);} finally{btn.disabled=false;}
  };
}
async function cargarDistribucionReservas() {
  const r = await fetch('/api/reservas?empresa=' + encodeURIComponent(RV.empresa), { cache: 'no-store' });
  const x = await r.json(); if (!x.ok) throw new Error(x.error || 'No se pudo leer la distribución de colaboradores.');
  RV.info = x.r;
  $('#rvDistribucion').innerHTML = `<div class="card rv-panel rv-dist"><div class="rv-section-title"><span class="rv-step">03</span><div><h3>Distribución prudencial · ${esc(RV.empresa)}</h3><p class="muted">Se reutiliza la distribución HC_TOTAL configurada en Distribuciones. Total de colaboradores: <b>${sum(RV.info.centros, c => c.colaboradores)}</b>.</p></div></div><div class="tw"><table><thead><tr><th>Centro de costo</th><th class="num">Colaboradores</th><th class="num">Distribución</th></tr></thead><tbody>${RV.info.centros.map(c => `<tr><td>${esc(c.cc)}</td><td class="num">${c.colaboradores}</td><td class="num">${fmt(c.pct, 4)}%</td></tr>`).join('')}</tbody></table></div></div>`;
}
async function leerMatrizReserva(file, label, obligatorio) {
  if (!file) { if (obligatorio) throw new Error('Debe seleccionar el archivo: ' + label + '.'); return null; }
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', dense: true, cellFormula: false, cellHTML: false, cellText: false });
  const sheet = wb.Sheets[wb.SheetNames[0]]; if (!sheet) throw new Error(label + ': el archivo no contiene hojas legibles.');
  return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });
}
function descargarBase64(base64, filename) {
  const bin = atob(base64), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
}
async function procesarReservas() {
  const btn = $('#rvProcesar'), estado = $('#rvEstado'); btn.disabled = true; estado.textContent = 'Leyendo archivos y ejecutando los cálculos…'; cargando(1);
  try {
    const [balance, mayor714, mayor713] = await Promise.all([
      leerMatrizReserva($('#rvBalance').files[0], 'Balance de comprobación', true),
      RV.empresa === 'PRISMA' ? Promise.resolve(null) : leerMatrizReserva($('#rvMayor714').files[0], 'Mayor analítico 7.1.4', true),
      RV.empresa === 'PRISMA' ? Promise.resolve(null) : leerMatrizReserva($('#rvMayor713').files[0], 'Mayor analítico 7.1.3.19', false)
    ]);
    const tasaApartados = Number($('#rvTasa').value);
    if (!(tasaApartados > 0) || !Number.isFinite(tasaApartados)) throw new Error('Indique una tasa manual válida para Patente y LOCTI.');
    const tasaBcvDia = Number($('#rvBcvDia').value);
    if (!(tasaBcvDia > 0) || !Number.isFinite(tasaBcvDia)) throw new Error('Indique una tasa BCV del día válida.');
    const body = { tasaBcvDia, empresa: RV.empresa, balance, mayor714: mayor714 || [], mayor713, fecha: $('#rvFecha').value, asiento: $('#rvAsiento').value.trim(), moneda: $('#rvMoneda')?.value || 'AMBAS', ejercicio: $('#rvEjercicio').value.trim(), tasaApartados };
    let payload = JSON.stringify(body), contentType = 'application/json';
    if (window.CompressionStream) {
      const stream = new Blob([payload]).stream().pipeThrough(new CompressionStream('gzip'));
      payload = await new Response(stream).arrayBuffer(); contentType = 'application/gzip';
    }
    const resp = await fetch('/api/reservas', { method: 'POST', headers: { 'Content-Type': contentType }, body: payload });
    const x = await resp.json(); if (!x.ok) throw new Error(x.error || 'No se pudo calcular la reserva.');
    RV.resultado = x.r; pintarResultadoReservas(); estado.textContent = x.r.prismaCorreo?.encolado ? 'Cálculo terminado. Cargador espejo PRISMA en cola de envío.' : x.r.prismaCorreo?.duplicado ? 'Cálculo terminado. El correo espejo ya había sido generado.' : 'Cálculo terminado. Los archivos de trabajo no se guardaron.';
  } finally { btn.disabled = false; cargando(-1); }
}
function pintarResultadoReservas() {
  const r = RV.resultado; if (!r) return;
  const moneda = r.moneda || 'AMBAS';
  const mostrarBs = moneda !== 'USD', mostrarUsd = moneda !== 'VES';
  const fecha = new Date(`${r.fecha}T00:00:00`);
  const meses = ['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
  const fechaTexto = `${fecha.getDate()} DE ${meses[fecha.getMonth()]} DE ${fecha.getFullYear()}`;
  const tablaFijas = (tipo) => {
    const usd = tipo === 'usd', simbolo = usd ? 'USD' : 'BS';
    const data = usd ? (r.reservasReporteUsd || []) : (r.reservasReporteBs || []);
    const filas = data.map(x => `<tr><td>${esc(x.nombre)}</td><td>${esc(x.alicuota || '')}</td><td class="num">${fmt(x.provision,2)}</td><td class="num">${fmt(x.contabilizado,2)}</td><td class="num">${fmt(x.acumuladoAnterior,2)}</td><td class="num rv-value">${fmt(x.delta,2)}</td><td class="num">${fmt(x.acumuladoActual,2)}</td></tr>`).join('');
    const sum = k => data.reduce((a,x)=>a+(Number(x[k])||0),0);
    return `<div class="rv-report-block"><div class="rv-report-band">${usd ? 'DETALLE EN DÓLARES' : 'DETALLE EN BOLÍVARES'}</div><div class="tw"><table class="rv-report-table"><thead><tr><th>Concepto</th><th>Alícuota</th><th class="num">Provisión ${simbolo}</th><th class="num">Contabilizado ${simbolo}</th><th class="num">Acum. anterior ${simbolo}</th><th class="num">Reserva / liberación ${simbolo}</th><th class="num">Acum. actual ${simbolo}</th></tr></thead><tbody>${filas}<tr class="rv-total"><td>TOTALES ${simbolo}</td><td></td><td class="num">${fmt(sum('provision'),2)}</td><td class="num">${fmt(sum('contabilizado'),2)}</td><td class="num">${fmt(sum('acumuladoAnterior'),2)}</td><td class="num">${fmt(sum('delta'),2)}</td><td class="num">${fmt(sum('acumuladoActual'),2)}</td></tr></tbody></table></div></div>`;
  };
  const detalleBase = `<div class="tw"><table class="rv-report-table"><thead><tr><th>Descripción</th>${mostrarBs?'<th class="num">Monto Bs.</th>':''}${mostrarUsd?'<th class="num">Monto USD</th>':''}</tr></thead><tbody>${(r.prudencialDetalle||[]).map(x=>`<tr class="${x.total?'rv-total':''}"><td>${esc(x.descripcion)}</td>${mostrarBs?`<td class="num">${fmt(x.ves,2)}</td>`:''}${mostrarUsd?`<td class="num">${fmt(x.usd,2)}</td>`:''}</tr>`).join('')}</tbody></table></div>`;
  const deptTable = `<div class="tw"><table class="rv-report-table"><thead><tr><th>Departamento</th><th class="num">Distribución %</th>${mostrarBs?'<th class="num">Monto Bs.</th>':''}${mostrarUsd?'<th class="num">Monto USD</th>':''}</tr></thead><tbody>${r.prudencial.map(x=>`<tr><td>${esc(x.cc)}</td><td class="num">${fmt(x.pct,2)}%</td>${mostrarBs?`<td class="num">${fmt(x.deltaV,2)}</td>`:''}${mostrarUsd?`<td class="num">${fmt(x.deltaU,2)}</td>`:''}</tr>`).join('')}<tr class="rv-total"><td>TOTAL</td><td class="num">${fmt(r.prudencial.reduce((a,x)=>a+x.pct,0),2)}%</td>${mostrarBs?`<td class="num">${fmt(r.prudencialTotal.ves,2)}</td>`:''}${mostrarUsd?`<td class="num">${fmt(r.prudencialTotal.usd,2)}</td>`:''}</tr></tbody></table></div>`;
  $('#rvResultado').innerHTML = `<div class="card rv-panel rv-result"><div class="rv-report-title"><div><div class="rv-kicker">${esc(r.empresa)}, C.A.</div><h2>${/PRISMA/i.test(r.empresa) ? 'IMPUESTOS Y SERVICIOS PRESTADOS' : 'REPORTE DE RESERVAS Y CONTINGENCIAS'}</h2><p>Ejercicio ${esc(r.ejercicio || '—')} · AL ${fechaTexto}</p></div><div class="rv-report-meta"><span>Asiento</span><b>${esc(r.asiento)}</b><span>Moneda del cargador</span><b>${moneda==='AMBAS'?'Ambas monedas':moneda==='USD'?'Dólares (USD)':'Bolívares (Bs.)'}</b></div></div>
    <div class="grid rv-kpis"><div class="rv-kpi"><span>Base legal · Bs</span><strong>${fmt(r.apartadosLegales.baseV,2)}</strong></div><div class="rv-kpi"><span>Servicios prestados · USD</span><strong>${fmt(r.apartadosLegales.servicios.usd,2)}</strong></div>${/PRISMA/i.test(r.empresa) ? '' : `<div class="rv-kpi"><span>Reserva prudencial · Bs</span><strong>${fmt(r.prudBase.ves,2)}</strong></div><div class="rv-kpi"><span>Reserva prudencial · USD</span><strong>${fmt(r.prudBase.usd,2)}</strong></div>`}</div>
    <div class="rv-tabs" role="tablist">${/PRISMA/i.test(r.empresa) ? '<button class="on" type="button" data-rvtab="legales">Impuestos y servicios</button>' : '<button class="on" type="button" data-rvtab="fijas">Reporte de reservas</button><button type="button" data-rvtab="prudencial">Base prudencial</button><button type="button" data-rvtab="legales">Apartados legales</button>'}</div>
    <section class="rv-tab-panel" data-rvpanel="fijas"><h3>Reporte de reservas</h3>${mostrarBs?tablaFijas('bs'):''}${mostrarUsd?tablaFijas('usd'):''}</section>
    ${/PRISMA/i.test(r.empresa) ? '' : `<section class="rv-tab-panel" data-rvpanel="prudencial" hidden><h3>Base de cálculo prudencial</h3>${detalleBase}<h3 class="rv-subheading">Distribución por departamento</h3>${deptTable}</section>`}
    <section class="rv-tab-panel" data-rvpanel="legales" ${/PRISMA/i.test(r.empresa) ? '' : 'hidden'}><h3>Patente, LOCTI y servicios prestados</h3><p class="muted">Base legal en Bs: movimientos netos del mes de 4.0.0.00.0.000 (si no existe en el Balance se toma como cero) + 6.0.0.00.0.000 − 6.1.1.12.1.001. Para PRISMA Patente es 3% y LOCTI 0,5%. Tasa manual: ${fmt(r.apartadosLegales.tasa,4)}. Tasa BCV del día: ${fmt(r.apartadosLegales.tasaBcvDia,4)}.</p><div class="tw"><table class="rv-report-table"><thead><tr><th>Concepto</th><th>Alícuota</th><th class="num">Base</th><th class="num">Monto Bs.</th><th class="num">Monto USD</th></tr></thead><tbody><tr><td>Patente</td><td>${fmt(r.apartadosLegales.patente.tasa,2)}%</td><td class="num">${fmt(r.apartadosLegales.baseV,2)}</td><td class="num">${fmt(r.apartadosLegales.patente.ves,2)}</td><td class="num">${fmt(r.apartadosLegales.patente.usd,2)}</td></tr><tr><td>LOCTI</td><td>0,50%</td><td class="num">${fmt(r.apartadosLegales.baseV,2)}</td><td class="num">${fmt(r.apartadosLegales.locti.ves,2)}</td><td class="num">${fmt(r.apartadosLegales.locti.usd,2)}</td></tr><tr><td>Servicios prestados PRISMA</td><td>${fmt(r.apartadosLegales.servicios.tasa,2)}%</td><td class="num">${fmt(r.apartadosLegales.servicios.ventasUsd,2)} USD</td><td class="num">${fmt(r.apartadosLegales.servicios.ves,2)}</td><td class="num">${fmt(r.apartadosLegales.servicios.usd,2)}</td></tr></tbody></table></div><p class="muted">NIT PRISMA usado en el cargador: ${esc(r.apartadosLegales.servicios.nit)}. En PRISMA, los servicios se contabilizan como débito a 1.1.3.01.6.901 y crédito a 6.1.1.20.1.900.</p></section>
    <p class="rv-report-foot">Cargador SFL: Paquete CG · Tipo de asiento CG · Contabilidad A · ${r.lineas.length} líneas. Los importes de la vista se muestran según la moneda seleccionada para el reporte.</p>
    ${r.prismaCorreo ? `<div class="msg ${r.prismaCorreo.encolado ? 'ok' : r.prismaCorreo.duplicado ? 'info' : 'err'}">${r.prismaCorreo.encolado ? `Cargador espejo PRISMA agregado a la bandeja de Contabilidad (${esc((r.prismaCorreo.para || []).join(', '))}). El robot lo enviará con el adjunto.` : r.prismaCorreo.duplicado ? 'Este cargador ya fue encolado anteriormente; no se duplicó el correo.' : esc(r.prismaCorreo.error || 'No se pudo encolar el cargador PRISMA.')}</div>` : ''}
    <div class="row rv-downloads"><button class="btn pri" id="rvDescargarCargador">Descargar cargador SFL</button><button class="btn" id="rvDescargarReporte">Descargar reporte Excel</button></div></div>`;
  $('#rvResultado').querySelectorAll('[data-rvtab]').forEach(b => b.onclick = () => {
    $('#rvResultado').querySelectorAll('[data-rvtab]').forEach(x=>x.classList.toggle('on',x===b));
    $('#rvResultado').querySelectorAll('[data-rvpanel]').forEach(x=>x.hidden=x.dataset.rvpanel!==b.dataset.rvtab);
  });
  $('#rvDescargarCargador').onclick = () => descargarBase64(r.loader, `Cargador_Reservas_Apartados_${r.empresa}_${r.asiento}.xlsx`);
  $('#rvDescargarReporte').onclick = () => descargarBase64(r.report, `Reporte_Reservas_Apartados_${r.empresa}_${r.asiento}.xlsx`);
}

/* ================= DISTRIBUCIONES POR CENTRO DE COSTO ================= */
const D = { emp: '', datos: null, sub: 'cat', sel: '', ed: null, ccEd: null, cat: null, catSel: '', catEd: null, catQ: '', catArea: '', catPrev: null };
const fmtP = v => (v === '' || v == null || isNaN(v)) ? '' : Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const distSucio = () => !!(D.ed && D.ed.sucio) || !!(D.ccEd && D.ccEd.sucio) || !!(D.catEd && D.catEd.sucio) || !!(D.ctaEd && D.ctaEd.sucio);
async function verDist() {
  const ec = S.emps.filter(e => e.conta).map(e => e.empresa).filter(e => todas() || e === S.emp);
  if (!ec.length) { $('#v-dist').innerHTML = '<div class="card empty">Solo Contabilidad o los administradores pueden ver las distribuciones.</div>'; return; }
  if (ec.indexOf(D.emp) < 0) D.emp = ec[0];
  D.datos = await call(D.emp, 'distribuciones'); D.ed = null; D.ccEd = null; D.catEd = null;
  if (D.sub === 'cat') { D.cat = await call(D.emp, 'catalogo'); if (D.catSel) abrirItem(D.catSel); }
  if (D.sub === 'ctas') { D.ctas = await call(D.emp, 'cuentas'); D.ctaEd = null; }
  if (D.sub === 'rif') { D.rifs = await call(D.emp, 'terceros'); D.rifEd = null; }
  if (!D.datos.distribuciones.find(x => x.codigo === D.sel)) D.sel = D.datos.distribuciones.length ? D.datos.distribuciones[0].codigo : '';
  if (D.sel) abrirDist(D.sel); else pintarDist();
}
function abrirDist(cod) {
  const d = D.datos.distribuciones.find(x => x.codigo === cod);
  D.sel = cod; D.ed = d ? { codigo: d.codigo, anterior: d.codigo, filas: d.filas.map(f => ({ ...f })), usos: d.usos, mixta:d.mixta?{...d.mixta}:null, error:d.error||'', nuevo: false, sucio: false } : null;
  pintarDist();
}
function pintarDist() {
  const ec = S.emps.filter(e => e.conta).map(e => e.empresa).filter(e => todas() || e === S.emp);
  const d = D.datos, ccNom = {}; d.ccs.forEach(c => ccNom[c.cc] = c.descripcion);
  let h = (ec.length > 1 ? `<div class="row tabs-area emps">${ec.map(e => `<button class="${e === D.emp ? 'on' : ''}" data-de="${esc(e)}">${esc(e)}</button>`).join('')}</div>` : '') +
    `<h2>${tag(D.emp)} Distribuciones por centro de costo</h2>
    <div class="row tabs-area"><button class="${D.sub === 'cat' ? 'on' : ''}" data-sub="cat">Apartados y su reparto</button><button class="${D.sub === 'pct' ? 'on' : ''}" data-sub="pct">Porcentajes por distribución</button><button class="${D.sub === 'cc' ? 'on' : ''}" data-sub="cc">Colaboradores por centro de costo</button><button class="${D.sub === 'ctas' ? 'on' : ''}" data-sub="ctas">Plan de cuentas</button><button class="${D.sub === 'rif' ? 'on' : ''}" data-sub="rif">Proveedores (RIF)</button></div>`;
  if (D.sub === 'pct') {
    h += `<p class="muted">Los perfiles se reutilizan en apartados y amortizaciones. Cree un reparto fijo o mixto (un porcentaje a un centro y el resto por colaboradores). Los asientos ya registrados no cambian.</p>
      ${d.sinDefinir.length ? `<div class="msg err">El catálogo usa distribuciones que no existen: ${d.sinDefinir.map(esc).join(', ')}. Créelas con «+ Nueva distribución».</div>` : ''}
      <div class="dist-wrap"><div class="dist-lista">${d.distribuciones.map(x => {
        const t = x.filas.reduce((s, f) => s + f.pct, 0), ok = Math.abs(t - 100) < 0.005;
        return `<button class="dist-item ${x.codigo === D.sel ? 'on' : ''}" data-cod="${esc(x.codigo)}"><b>${esc(x.codigo)}</b><span class="muted">${x.mixta?'Mixta · ':''}${x.filas.length} centro(s) · ${x.usos.length ? 'la usan ' + x.usos.length : 'sin uso'}</span><span class="pill ${ok ? 'p-green' : 'p-red'}">${fmtP(t)}%</span></button>`;
      }).join('') || '<div class="muted" style="padding:10px">Aún no hay distribuciones.</div>'}
      <button class="btn" id="bNuevaDist" style="width:100%;margin-top:8px">+ Nueva distribución fija</button><button class="btn pri" id="bNuevaMixta" style="width:100%;margin-top:8px">+ Nueva distribución mixta</button></div>
      <div class="card" id="distEd">${D.ed ? (D.ed.mixta?editorMixta(ccNom):editorDist(ccNom)) : '<div class="empty">Elija una distribución de la lista o cree una nueva.</div>'}</div></div>`;
  } else if (D.sub === 'cat') h += vistaCat();
  else if (D.sub === 'ctas') h += vistaCtas();
  else if (D.sub === 'rif') h += vistaRif();
  else h += editorCC();
  $('#v-dist').innerHTML = h;
  $('#v-dist').querySelectorAll('[data-de]').forEach(b => b.onclick = () => { if (distSucio() && !confirm('Hay cambios sin guardar. ¿Continuar?')) return; D.emp = b.dataset.de; D.sel = ''; verDist().catch(fallo); });
  $('#v-dist').querySelectorAll('[data-sub]').forEach(b => b.onclick = () => { if (distSucio() && !confirm('Hay cambios sin guardar. ¿Continuar?')) return; D.sub = b.dataset.sub; D.ccEd = null; D.catEd = null;
    if (D.sub === 'cat' || D.sub === 'ctas' || D.sub === 'rif') { verDist().catch(fallo); return; } if (D.sel) abrirDist(D.sel); else pintarDist(); });
  $('#v-dist').querySelectorAll('[data-cod]').forEach(b => b.onclick = () => { if (distSucio() && !confirm('Hay cambios sin guardar. ¿Continuar?')) return; abrirDist(b.dataset.cod); });
  if ($('#bNuevaDist')) $('#bNuevaDist').onclick = () => {
    if (distSucio() && !confirm('Hay cambios sin guardar. ¿Continuar?')) return;
    D.sel = ''; D.ed = { codigo: '', anterior: '', filas: [{ cc: '', pct: '' }], usos: [], nuevo: true, sucio: true }; pintarDist();
    const i = $('#dCod'); if (i) i.focus();
  };
  if ($('#bNuevaMixta')) $('#bNuevaMixta').onclick=()=>{
    if(distSucio()&&!confirm('Hay cambios sin guardar. ¿Continuar?'))return;
    const intelix=D.emp==='FEBECA'&&!d.distribuciones.some(x=>/^(DISTRIBUCION(_DE)?_)?INTELIX$/.test(x.codigo));
    D.sel='';D.ed={codigo:intelix?'INTELIX':'',anterior:'',filas:[],usos:[],mixta:{cc:'',pct:intelix?12:''},nuevo:true,sucio:true,error:''};pintarDist();
  };
  if (D.sub === 'pct' && D.ed) {if(D.ed.mixta)ligarMixta();else ligarEditorDist();} else if (D.sub === 'cc') ligarCC(); else if (D.sub === 'cat') ligarCat(); else if (D.sub === 'ctas') ligarCtas(); else if (D.sub === 'rif') ligarRif();
}
function editorMixta(ccNom){
  const e=D.ed,r=e.mixta,c=D.datos.ccs;
  const elegibles=c.filter(x=>x.cc!==r.cc&&x.cc!=='00.00.000.00'&&x.participa&&Number(x.colaboradores)>0);
  const n=elegibles.reduce((a,x)=>a+Number(x.colaboradores),0),p=Number(r.pct),ok=!!r.cc&&c.some(x=>x.cc===r.cc)&&p>0&&p<100&&n>0;
  const filas=!e.sucio?e.filas:ok?[{cc:r.cc,pct:p},...elegibles.map(x=>({cc:x.cc,pct:(100-p)*Number(x.colaboradores)/n}))]:[];
  return `<h3>Distribución mixta</h3><div class="row" style="gap:12px;align-items:end;flex-wrap:wrap">
   <label>Código<br><input id="dmCodigo" value="${esc(e.codigo)}" ${e.nuevo?'':'readonly'} placeholder="INTELIX"></label>
   <label>Centro con porcentaje fijo (ej. CD)<br><select id="dmCC"><option value="">Seleccione el centro</option>${c.filter(x=>x.cc!=='00.00.000.00').map(x=>`<option value="${esc(x.cc)}" ${x.cc===r.cc?'selected':''}>${esc(x.cc+' · '+x.descripcion)}</option>`).join('')}</select></label>
   <label>% fijo<br><input type="number" min="0.01" max="99.99" step="0.01" id="dmPct" value="${esc(r.pct)}" style="width:90px"></label></div>
   <p class="muted">El ${p>0&&p<100?fmtP(100-p)+'%':'resto'} se distribuye automáticamente por número de colaboradores de los otros centros participantes, excluyendo el centro fijo.</p>
   ${e.error&&!e.sucio?`<div class="msg err">${esc(e.error)}</div>`:''}
   ${filas.length?`<h4>${e.sucio?'Vista previa estimada (antes de guardar)':'Reparto vigente'}</h4>${amTabla(['Centro de costo','Departamento','%'],filas.map(x=>`<tr><td>${esc(x.cc)}</td><td>${esc(ccNom[x.cc]||'')}</td><td class="num">${fmtP(x.pct)}%</td></tr>`))}<p><b>Total: 100%</b></p>`:'<p class="muted">Seleccione el centro y asegúrese de contar con colaboradores en los demás centros.</p>'}
   <div class="row" style="justify-content:space-between"><div>${!e.nuevo&&!e.usos.length?'<button class="btn sm danger" id="dmEliminar">Eliminar distribución</button>':''}</div><div class="row"><button class="btn" id="dmCancelar">Cancelar</button><button class="btn pri" id="dmGuardar" ${ok&&e.sucio?'':'disabled'}>Guardar distribución</button></div></div>`;
}
function ligarMixta(){
 const e=D.ed,re=()=>{e.sucio=true;pintarDist();};
 $('#dmCodigo').oninput=ev=>{e.codigo=ev.target.value.trim().toUpperCase().replace(/\s+/g,'_');};
 $('#dmCC').onchange=ev=>{e.mixta.cc=ev.target.value;re();};
 $('#dmPct').onchange=ev=>{e.mixta.pct=ev.target.value;re();};
 $('#dmCancelar').onclick=()=>{if(e.nuevo){D.ed=null;pintarDist();}else abrirDist(e.anterior);};
 if($('#dmEliminar'))$('#dmEliminar').onclick=async()=>{if(!confirm('¿Eliminar '+e.codigo+'?'))return;try{D.datos=await call(D.emp,'eliminarDistribucion',e.codigo);D.ed=null;D.sel='';pintarDist();}catch(x){fallo(x);}};
 $('#dmGuardar').onclick=async()=>{const b=$('#dmGuardar');b.disabled=true;try{const codigo=$('#dmCodigo').value.trim().toUpperCase().replace(/\s+/g,'_');D.datos=await call(D.emp,'guardarDistribucionMixta',codigo,e.mixta,e.nuevo);msg('Distribución mixta guardada.');abrirDist(codigo);}catch(x){fallo(x);b.disabled=false;}};
}
function editorDist(ccNom) {
  const e = D.ed, tot = e.filas.reduce((s, f) => s + (Number(f.pct) || 0), 0), ok = Math.abs(tot - 100) < 0.005;
  const usadas = new Set(e.filas.map(f => f.cc));
  return `<div class="row" style="justify-content:space-between"><div><label class="muted">Código de la distribución</label><br><input id="dCod" value="${esc(e.codigo)}" placeholder="EJ: PARSALUD" style="min-width:220px;font-weight:600;text-transform:uppercase"></div>
      <div class="muted" style="max-width:340px">${e.usos.length ? 'La usan en el catálogo: <b>' + e.usos.map(esc).join(', ') + '</b>' : 'Ningún apartado del catálogo la usa todavía.'}</div></div>
    <datalist id="dlCCs">${D.datos.ccs.map(c => `<option value="${esc(c.cc)}">${esc(c.descripcion)}</option>`).join('')}</datalist>
    <div class="tw" style="margin-top:10px"><table><thead><tr><th>Centro de costo</th><th>Nombre</th><th class="num">%</th><th style="width:34%">Peso</th><th></th></tr></thead><tbody>
    ${e.filas.map((f, i) => `<tr><td><input list="dlCCs" class="dCC" data-i="${i}" value="${esc(f.cc)}" placeholder="01.01.089.01" style="min-width:130px"></td>
      <td class="muted">${esc(ccNom[f.cc] || (f.cc ? 'no existe' : ''))}</td>
      <td><input class="dPct monto" data-i="${i}" inputmode="decimal" value="${f.pct === '' ? '' : esc(fmtP(f.pct))}" style="min-width:90px"></td>
      <td><div class="bar-pct"><i style="width:${Math.min(100, Math.max(0, Number(f.pct) || 0))}%"></i></div></td>
      <td><button class="btn sm dQuitar" data-i="${i}" title="Quitar">✕</button></td></tr>`).join('')}
    </tbody></table></div>
    <div class="row" style="margin-top:10px"><button class="btn sm" id="dAgregar">+ Agregar centro de costo</button>
      <button class="btn sm" id="dAjustar" title="Multiplica todos por el mismo factor para que sumen 100%">Ajustar al 100%</button>
      <button class="btn sm" id="dIguales">Partes iguales</button></div>
    <div class="dist-total ${ok ? 'ok' : 'mal'}"><div><b>Total: ${fmtP(tot)}%</b> ${ok ? 'listo para guardar' : '· ' + (tot < 100 ? 'faltan ' + fmtP(100 - tot) : 'sobran ' + fmtP(tot - 100)) + ' puntos'}</div>
      <div class="bar-pct grande"><i style="width:${Math.min(100, tot)}%"></i></div></div>
    <div class="row" style="margin-top:12px;justify-content:space-between">
      <div>${!e.nuevo && !e.usos.length ? '<button class="btn sm" id="dEliminar" style="color:var(--red)">Eliminar distribución</button>' : ''}</div>
      <div class="row" style="margin:0">${e.sucio ? '<button class="btn" id="dDescartar">Descartar</button>' : ''}<button class="btn pri" id="dGuardar" ${ok && e.sucio ? '' : 'disabled'}>Guardar</button></div></div>`;
}
function ligarEditorDist() {
  const e = D.ed, re = () => { e.sucio = true; const y = window.scrollY; pintarDist(); window.scrollTo(0, y); };
  $('#dCod').onchange = ev => { e.codigo = ev.target.value.trim().toUpperCase().replace(/\s+/g, '_'); e.sucio = true; re(); };
  document.querySelectorAll('.dCC').forEach(i => i.onchange = () => { e.filas[+i.dataset.i].cc = i.value.trim(); re(); });
  document.querySelectorAll('.dPct').forEach(i => i.onchange = () => { const n = parseNum(i.value); if (isNaN(n)) { msg('Porcentaje inválido: ' + i.value, 'err'); return; } e.filas[+i.dataset.i].pct = n === '' ? '' : n; re(); });
  document.querySelectorAll('.dQuitar').forEach(b => b.onclick = () => { e.filas.splice(+b.dataset.i, 1); if (!e.filas.length) e.filas.push({ cc: '', pct: '' }); re(); });
  $('#dAgregar').onclick = () => { e.filas.push({ cc: '', pct: '' }); re(); };
  $('#dAjustar').onclick = () => {
    const t = e.filas.reduce((s, f) => s + (Number(f.pct) || 0), 0); if (!t) return;
    e.filas.forEach(f => f.pct = Math.round((Number(f.pct) || 0) * 100 / t * 10000) / 10000);
    const t2 = e.filas.reduce((s, f) => s + f.pct, 0), m = e.filas.reduce((a, f, i) => f.pct > e.filas[a].pct ? i : a, 0);
    e.filas[m].pct = Math.round((e.filas[m].pct + 100 - t2) * 10000) / 10000; re();
  };
  $('#dIguales').onclick = () => {
    const n = e.filas.filter(f => f.cc).length; if (!n) return;
    const b = Math.floor(10000 / n) / 100; let k = 0;
    e.filas.filter(f => f.cc).forEach(f => { f.pct = b; k++; }); e.filas.filter(f => f.cc)[0].pct = Math.round((100 - b * (n - 1)) * 100) / 100; re();
  };
  if ($('#dDescartar')) $('#dDescartar').onclick = () => { if (e.nuevo) { D.ed = null; pintarDist(); } else abrirDist(e.anterior); };
  if ($('#dEliminar')) $('#dEliminar').onclick = async () => {
    if (!confirm('¿Eliminar la distribución ' + e.anterior + '?')) return;
    try { D.datos = await call(D.emp, 'eliminarDistribucion', e.anterior); D.sel = ''; D.ed = null; msg('Distribución eliminada.'); pintarDist(); } catch (x) { fallo(x); }
  };
  $('#dGuardar').onclick = async () => {
    if (!e.codigo) { msg('Escriba el código de la distribución.', 'err'); return; }
    if (!e.nuevo && e.codigo !== e.anterior && !confirm('Va a renombrar ' + e.anterior + ' a ' + e.codigo + '. Los apartados del catálogo que la usan se actualizan solos. ¿Continuar?')) return;
    try {
      D.datos = await call(D.emp, 'guardarDistribucion', e.codigo, e.filas.filter(f => f.cc || f.pct), e.nuevo ? '' : e.anterior);
      msg('Distribución ' + e.codigo + ' guardada.'); abrirDist(e.codigo);
    } catch (x) { fallo(x); }
  };
}

/* ---------- Catálogo: cada apartado con su regla de reparto, explicada y editable ---------- */
const REGLAS_UI = [
  { n: 1, t: 'Todo a un centro de costo', d: 'El 100 % va a un solo centro.' },
  { n: 2, t: 'Porcentajes de una distribución', d: 'Usa un perfil fijo, mixto o el reparto por colaboradores.' },
  { n: 3, t: 'Un % a Logística y el resto repartido', d: 'Ej. 75 % a Logística y el 25 % por colaboradores.' },
  { n: 4, t: 'El área indica el monto por centro', d: 'Al cargar, el área escribe cuánto va a cada centro.' }
];
const reglaN = d => parseInt(String(d['Regla distribución'] || '').charAt(0), 10) || 0;
const pctLog = v => { const p = Number(v) || 0; return p > 1 ? p : Math.round(p * 10000) / 100; };
function abrirItem(cod) {
  const it = D.cat.items.find(x => x.codigo === cod);
  D.catSel = cod;
  D.catEd = it ? { datos: Object.assign({}, it.datos, { 'Código': it.codigo, '% Logística': it.datos['% Logística'] === '' || it.datos['% Logística'] == null ? '' : pctLog(it.datos['% Logística']) }), anterior: it.codigo, nuevo: false, sucio: false, usado: it.usado, vigentes: it.vigentes, enCarga: it.enCarga } : null;
  D.catPrev = it ? { ok: !it.error, error: it.error, texto: it.texto, reparto: it.reparto, regla: it.regla } : null;
}
function vistaCat() {
  const c = D.cat; if (!c) return '<div class="empty">Cargando…</div>';
  const q = D.catQ.toUpperCase();
  const fs = c.items.filter(x => (!D.catFijos || String(x.datos['Recurrente (fijo)']).toUpperCase() === 'SI') && (!D.catArea || x.datos['Área'] === D.catArea) && (!q || (x.codigo + ' ' + x.texto).toUpperCase().indexOf(q) >= 0));
  const malos = c.items.filter(x => x.error && String(x.datos['Activo']).toUpperCase() !== 'NO');
  let h = `<p class="muted">Aquí se ve <b>cómo se reparte cada apartado</b> entre los centros de costo y se puede cambiar sin tocar la base de datos. Los cambios aplican a los apartados que se generen desde ahora; los ya registrados no cambian. Todo cambio queda en la bitácora.</p>
    ${malos.length ? `<div class="msg err">${malos.length} apartado(s) activos no se podrían generar hoy: ${malos.map(x => esc(x.codigo)).join(', ')}. Ábralos para ver el motivo.</div>` : ''}
    <div class="dist-wrap cat-wrap"><div class="dist-lista">
      <input id="catQ" placeholder="Buscar apartado…" value="${esc(D.catQ)}">
      <label class="chk muted"><input type="checkbox" id="catFijos" ${D.catFijos ? 'checked' : ''}> Solo los fijos (se colocan cada mes)</label>
      <select id="catArea"><option value="">Todas las áreas</option>${c.areas.map(a => `<option ${a === D.catArea ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
      <div class="cat-items">${fs.map(x => `<button class="dist-item ${x.codigo === D.catSel ? 'on' : ''}" data-it="${esc(x.codigo)}"><b>${esc(x.codigo)}</b><span class="muted">${esc(x.datos['Área'])}${String(x.datos['Recurrente (fijo)']).toUpperCase() === 'SI' ? ' · <b>fijo</b>' : ''}${x.vigentes ? ' · ' + x.vigentes + ' vigente(s)' : ''} · ${esc(x.texto)}</span>${x.error ? '<span class="pill p-red">revisar</span>' : String(x.datos['Activo']).toUpperCase() === 'NO' ? '<span class="pill">inactivo</span>' : `<span class="pill p-blue">${x.regla || '?'}</span>`}</button>`).join('') || '<div class="muted" style="padding:10px">Sin resultados.</div>'}</div>
      <button class="btn pri" id="bRapido" style="width:100%;margin-top:8px">+ Nuevo apartado</button>
      <div class="row" style="margin:6px 0 0;gap:6px"><button class="btn sm" id="bNuevoIt" style="flex:1" title="Todos los campos">Ficha completa</button><a class="btn sm" style="flex:1;text-align:center" href="/api/plantilla?tipo=nuevos&casa=${encodeURIComponent(D.emp)}" title="Excel sencillo para crear varios a la vez; se sube en Importar libro › Agregar sin borrar">Excel para varios</a></div></div>
      <div class="card" id="catEd">${D.catRapido ? formRapido() : D.catEd ? editorItem() : '<div class="empty">Elija un apartado de la lista para ver y cambiar su reparto.</div>'}</div></div>`;
  return h;
}
/* Alta rápida: solo lo necesario; el resto lo completa la herramienta (ver crearSimple en el servidor). */
function formRapido() {
  const c = D.cat, f = D.catRapido;
  const sel = (k, vals, labs) => `<select data-r="${k}">${vals.map((v, i) => `<option value="${esc(v)}" ${String(f[k]) === String(v) ? 'selected' : ''}>${esc(labs ? labs[i] : v)}</option>`).join('')}</select>`;
  const dests = f.donde === 'CC' ? c.ccs.map(x => [x.cc, x.cc + ' · ' + (x.nombre || '')]) : f.donde === 'DIST' ? c.distribuciones.map(x => [x.codigo, x.nombre]) : [];
  return `<h3 style="margin-top:0">Nuevo apartado</h3><p class="muted" style="margin-top:0">Solo lo necesario. La cuenta del apartado, la liberación, el responsable y la referencia los completa la herramienta (después se pueden cambiar en la ficha).</p>
    <datalist id="dlRif">${(c.terceros || []).map(x => `<option value="${esc(x.nit)}">${esc(x.nombre)}</option>`).join('')}</datalist>
    <datalist id="dlCtas">${c.cuentas.filter(x => /^[67]\./.test(x.cuenta)).map(x => `<option value="${esc(x.cuenta)}">${esc(x.nombre)}</option>`).join('')}</datalist>
    <datalist id="dlCods">${c.items.map(x => `<option value="${esc(x.codigo)}">`).join('')}</datalist>
    <div class="kvs" style="grid-template-columns:minmax(0,1fr);max-width:720px">
      <div class="kv"><label>1. Nombre del apartado</label><input data-r="codigo" value="${esc(f.codigo)}" placeholder="ej. NETUNO INTERNET" style="text-transform:uppercase"></div>
      <div class="kv"><label>¿Se parece a otro? <span class="muted">(opcional)</span></label><input data-r="copiaDe" list="dlCods" value="${esc(f.copiaDe)}" placeholder="Elija uno y se copian sus datos"></div>
      <div class="kv"><label>2. Área que lo carga</label>${sel('area', c.areas)}</div>
      <div class="kv"><label>3. Es un</label><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${sel('tipo', ['GASTO', 'INGRESO'], ['Gasto', 'Ingreso'])} ${sel('moneda', ['USD', 'VES'], ['en $', 'en Bs'])}</div></div>
      <div class="kv"><label>4. Cuenta de ${f.tipo === 'INGRESO' ? 'ingreso' : 'gasto'}</label><div><input data-r="cuenta" list="dlCtas" value="${esc(f.cuenta)}" placeholder="ej. 7.1.3.30.1.900"><div class="muted cta-nom">${esc((c.cuentas.find(x => x.cuenta === f.cuenta) || {}).nombre || '')}</div></div></div>
      <div class="kv"><label>5. ¿Dónde va?</label><div>${[['CC', 'A un solo centro de costo'], ['DIST', 'Repartido con una distribución'], ['POR_CC', 'El área escribe el monto de cada centro']].map(([v, t]) => `<label class="chk" style="display:flex;gap:8px;margin:3px 0;justify-content:flex-start;text-align:left;align-items:center"><input type="radio" style="width:auto;margin:0;flex:none" name="rDonde" value="${v}" ${f.donde === v ? 'checked' : ''}> ${t}</label>`).join('')}</div></div>
      ${dests.length ? `<div class="kv"><label>${f.donde === 'CC' ? 'Centro de costo' : 'Distribución'}</label><select data-r="ccODist"><option value="">— elija —</option>${dests.map(([v, t]) => `<option value="${esc(v)}" ${v === f.ccODist ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>` : ''}
      <div class="kv"><label>6. Proveedor (RIF) <span class="muted">(opcional)</span></label><div><input data-r="nit" list="dlRif" value="${esc(f.nit)}" placeholder="Escriba RIF o nombre"><div class="muted cta-nom">${esc(nomRif(c, f.nit))}</div></div></div>
      <div class="kv"><label>7. ¿Se repite cada mes?</label><div><label class="chk"><input type="checkbox" data-r="fijo" ${f.fijo ? 'checked' : ''}> Sí, «Preparar el mes» lo coloca todos los meses</label>
        <input data-r="montoFijo" type="number" step="0.01" min="0" value="${esc(f.montoFijo)}" placeholder="Monto fijo (opcional)" style="max-width:200px;margin-top:6px"></div></div>
      <div class="kv"><label>Instrucciones para el área <span class="muted">(opcional)</span></label><input data-r="instrucciones" value="${esc(f.instrucciones)}" placeholder="ej. Escriba el monto de la factura del mes"></div>
    </div>
    <div class="row" style="margin-top:12px"><button class="btn" id="bRapCan">Cancelar</button><span style="flex:1"></span><button class="btn pri" id="bRapOk">Crear apartado</button></div>`;
}
function editorItem() {
  const e = D.catEd, d = e.datos, c = D.cat, r = reglaN(d);
  const opt = (k, vals, lab) => `<select data-k="${k}">${vals.map((v, i) => `<option value="${esc(v)}" ${String(d[k] || '').toUpperCase() === String(v).toUpperCase() ? 'selected' : ''}>${esc(lab ? lab[i] : v)}</option>`).join('')}</select>`;
  const inp = (k, ph, extra = '') => `<input data-k="${k}" value="${esc(d[k] ?? '')}" placeholder="${esc(ph || '')}" ${extra}>`;
  const cta = k => `<input data-k="${k}" list="dlCtas" value="${esc(d[k] || '')}" placeholder="ej. 7.1.3.04.1.900"><div class="muted cta-nom" data-nom="${k}">${esc((c.cuentas.find(x => x.cuenta === d[k]) || {}).nombre || '')}</div>`;
  const oblig = ['NO', 'SI', 'MESES IMPARES', 'MESES PARES'], obv = String(d['Obligatorio'] || 'NO').toUpperCase();
  return `<div class="row" style="align-items:center"><h3 style="margin:0">${e.nuevo ? 'Nuevo apartado' : esc(e.anterior)}</h3><span style="flex:1"></span>
      <label class="chk"><input type="checkbox" data-k="Activo" ${String(d['Activo'] || 'SI').toUpperCase() !== 'NO' ? 'checked' : ''}> Activo</label></div>
    ${e.nuevo ? `<div class="kv"><label>Código</label>${inp('Código', 'ej. FOSPUCA')}</div>` : ''}
    <h4>¿Cómo se reparte entre los centros de costo?</h4>
    <div class="reglas">${REGLAS_UI.map(x => `<label class="regla ${r === x.n ? 'on' : ''}"><input type="radio" name="regla" value="${x.n}" ${r === x.n ? 'checked' : ''}><b>${x.t}</b><span class="muted">${x.d}</span></label>`).join('')}</div>
    <div class="kvs">
      ${r === 1 ? `<div class="kv"><label>Centro de costo</label><select data-k="CC único"><option value="">— elija —</option>${c.ccs.map(x => `<option value="${esc(x.cc)}" ${x.cc === d['CC único'] ? 'selected' : ''}>${esc(x.cc)} · ${esc(x.nombre)}</option>`).join('')}</select></div>` : ''}
      ${r === 3 ? `<div class="kv"><label>% para Logística</label><div class="chk"><input data-k="% Logística" type="number" min="0" max="100" step="0.01" value="${esc(d['% Logística'] ?? '')}" style="max-width:120px"> <span class="muted">%</span></div></div>` : ''}
      ${r === 2 || r === 3 ? `<div class="kv"><label>${r === 3 ? 'El resto se reparte según' : 'Distribución'}</label><select data-k="Código distribución">${r === 2 ? '<option value="">— elija —</option>' : ''}${c.distribuciones.map(x => `<option value="${esc(x.codigo)}" ${x.codigo === (d['Código distribución'] || (r === 3 ? 'HC_SIN_LOG' : '')) ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></div>` : ''}
    </div>
    <div id="catPrev">${previaItem()}</div>
    <h4>Cuentas</h4>
    <div class="kvs"><div class="kv"><label>Cuenta de ${String(d['Tipo']).toUpperCase() === 'INGRESO' ? 'ingreso' : 'gasto'}</label><div>${cta('Cuenta gasto/ingreso')}</div></div>
      <div class="kv"><label>Cuenta del apartado (contrapartida)</label><div>${cta('Cuenta contrapartida')}</div></div><div class="kv"><label>Cuenta de línea adicional (opcional)</label><div>${cta('Cuenta línea adicional')}</div><div class="muted">Ej. 1.1.4.01.1.015 para retenciones HCM</div></div><div class="kv"><label>Nombre de línea adicional</label>${inp('Etiqueta línea adicional', 'Retenciones HCM')}</div></div>
    <datalist id="dlRif">${(c.terceros || []).map(x => `<option value="${esc(x.nit)}">${esc(x.nombre)}</option>`).join('')}</datalist>
    <datalist id="dlCtas">${c.cuentas.map(x => `<option value="${esc(x.cuenta)}">${esc(x.nombre)}</option>`).join('')}</datalist>
    <h4>Datos del apartado</h4>
    <div class="kvs">
      <div class="kv"><label>Área</label>${opt('Área', c.areas)}</div>
      <div class="kv"><label>Tipo</label>${opt('Tipo', ['GASTO', 'INGRESO'], ['Gasto', 'Ingreso'])}</div>
      <div class="kv"><label>Moneda</label>${opt('Moneda', ['USD', 'VES'], ['$ (dólares)', 'Bs (bolívares)'])}</div>
      <div class="kv"><label>Tasa</label>${opt('Tasa', ['', 'CORPORATIVA', 'BCV'], [`Automática (${String(d['Moneda']).toUpperCase() === 'VES' ? 'corporativa' : 'BCV'})`, 'Corporativa', 'BCV'])}</div>
      <div class="kv"><label>Monto fijo</label>${inp('Monto fijo', 'vacío si varía cada mes', 'type="number" step="0.01" min="0" style="max-width:160px"')}</div>
      <div class="kv"><label>Registro en doble moneda</label><label class="chk"><input type="checkbox" data-k="Registro doble moneda" ${String(d['Registro doble moneda']).toUpperCase() === 'SI' ? 'checked' : ''}> Recibir importes independientes en Bs y USD; no convertirlos. SFL revaloriza el pasivo</label></div>
      <div class="kv"><label>Se repite cada mes</label><label class="chk"><input type="checkbox" data-k="Recurrente (fijo)" ${String(d['Recurrente (fijo)']).toUpperCase() === 'SI' ? 'checked' : ''}> Sí, es fijo</label></div>
      <div class="kv"><label>Acumula en el ejercicio</label><label class="chk"><input type="checkbox" data-k="Acumula en el ejercicio" ${String(d['Acumula en el ejercicio']).toUpperCase() === 'SI' ? 'checked' : ''}> Sí: cada mes se reversa lo apartado del ejercicio y se aparta el acumulado (ej. auditoría)</label></div>
      <div class="kv"><label>Obligatorio</label><select data-k="Obligatorio">${oblig.map(v => `<option ${v === obv ? 'selected' : ''}>${v}</option>`).join('')}${oblig.indexOf(obv) < 0 ? `<option selected>${esc(obv)}</option>` : ''}</select></div>
      <div class="kv"><label>Provisión semanal</label><select data-k="Provisión semanal">${[['', 'Automática (solo cuenta 7.1.3.41.1.900)'], ['SI', 'Sí, lleva provisión semanal'], ['NO', 'No']].map(([v, t]) => `<option value="${v}" ${String(d['Provisión semanal'] || '').toUpperCase() === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="kv"><label>Liberación</label>${opt('Liberación', ['MANUAL', 'AUTOMÁTICA', 'COMPENSA CON PAGO'], ['Manual (se marca a mano)', 'Automática a fin de mes', 'No se libera: se compensa con el pago (patente)'])}</div>
      <div class="kv"><label>RIF del proveedor</label><div><input data-k="NIT" list="dlRif" value="${esc(d['NIT'] || '')}" placeholder="Escriba RIF o nombre y elija"><div class="muted cta-nom" data-rifnom>${esc(nomRif(c, d['NIT']))}</div></div></div>
      <div class="kv"><label>Responsable</label>${inp('Responsable')}</div>
      <div class="kv kv-ancho"><label>Referencia del asiento</label><div>${inp('Plantilla referencia', 'ej. FOSPUCA {PER} ${USD}')}<div class="muted">{PER} = mes · {USD} = monto en $ · {VES} = monto en Bs · {NIT} · {PROVEEDOR}</div></div></div>
      <div class="kv kv-ancho"><label>Instrucciones para el área</label><div><textarea data-k="Instrucciones" rows="2" placeholder="Lo que verá el área al cargar este apartado (opcional)">${esc(d['Instrucciones'] || '')}</textarea></div></div>
      <div class="kv kv-ancho"><label>Observaciones</label>${inp('Observaciones')}</div>
    </div>
    <div class="acts" style="margin-top:14px">${e.nuevo ? '' : `<button class="btn" id="bDupIt">Duplicar como nuevo</button><button class="btn danger" id="bElimIt" ${e.vigentes ? `disabled title="Tiene ${e.vigentes} apartado(s) vigente(s): libérelos primero"` : ''}>Eliminar</button>`}<span style="flex:1"></span>
      <button class="btn" id="bDescIt" ${e.sucio ? '' : 'disabled'}>Descartar cambios</button><button class="btn pri" id="bGuardIt" ${e.sucio ? '' : 'disabled'}>Guardar</button></div>`;
}
function previaItem() {
  const p = D.catPrev, d = D.catEd.datos; if (!p) return '';
  const monto = Number(d['Monto fijo']) || 1000, mon = String(d['Moneda']).toUpperCase() === 'VES' ? 'Bs' : '$';
  let h = `<div class="previa ${p.ok === false ? 'mal' : ''}"><div><b>Así se reparte:</b> ${esc(p.texto || '')}</div>`;
  if (p.ok === false && p.error) h += `<div class="msg err" style="margin:8px 0 0">${esc(p.error)}</div>`;
  if (p.reparto && p.reparto.length) h += `<table style="margin-top:8px"><thead><tr><th>Centro de costo</th><th class="num">%</th><th class="num">Ejemplo sobre ${mon} ${fmt(monto)}</th></tr></thead><tbody>
    ${p.reparto.map(x => `<tr><td>${esc(x.cc)} <span class="muted">${esc(x.nombre)}</span></td><td class="num">${fmtP(x.pct * 100)}</td><td class="num">${fmt(monto * x.pct)}</td></tr>`).join('')}</tbody></table>`;
  else if (reglaN(d) === 4) h += '<div class="muted" style="margin-top:6px">No hay porcentajes: el área escribe el monto de cada centro de costo en «Cargar apartados».</div>';
  return h + '</div>';
}
function ligarCat() {
  const v = $('#v-dist');
  const repintar = () => { const y = window.scrollY; pintarDist(); window.scrollTo(0, y); };
  $('#catQ').oninput = e => { D.catQ = e.target.value; clearTimeout(window._tc); window._tc = setTimeout(() => { repintar(); const i = $('#catQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
  $('#catArea').onchange = e => { D.catArea = e.target.value; repintar(); };
  $('#catFijos').onchange = e => { D.catFijos = e.target.checked; repintar(); };
  v.querySelectorAll('[data-it]').forEach(b => b.onclick = () => { if (D.catEd && D.catEd.sucio && !confirm('Hay cambios sin guardar. ¿Continuar?')) return; D.catRapido = null; abrirItem(b.dataset.it); repintar(); });
  $('#bRapido').onclick = () => {
    if (D.catEd && D.catEd.sucio && !confirm('Hay cambios sin guardar. ¿Continuar?')) return;
    D.catSel = ''; D.catEd = null; D.catPrev = null;
    D.catRapido = { codigo: '', copiaDe: '', area: D.catArea || D.cat.areas[0], tipo: 'GASTO', moneda: 'USD', cuenta: '', donde: 'CC', ccODist: '', nit: '', fijo: false, montoFijo: '', instrucciones: '' };
    repintar(); const i = v.querySelector('[data-r="codigo"]'); if (i) i.focus();
  };
  if (D.catRapido) {
    const f = D.catRapido;
    v.querySelectorAll('#catEd [data-r]').forEach(x => x.onchange = () => {
      const k = x.dataset.r; f[k] = x.type === 'checkbox' ? x.checked : x.value.trim();
      if (k === 'codigo') f[k] = f[k].toUpperCase();
      if (k === 'copiaDe') { const it = D.cat.items.find(z => z.codigo === f.copiaDe); if (it) { const dd = it.datos, rg = String(dd['Regla distribución'] || '').charAt(0);
        Object.assign(f, { area: dd['Área'] || f.area, tipo: String(dd['Tipo'] || f.tipo).toUpperCase(), moneda: String(dd['Moneda'] || f.moneda).toUpperCase(), cuenta: dd['Cuenta gasto/ingreso'] || '', nit: dd['NIT'] || '',
          donde: rg === '1' ? 'CC' : rg === '4' ? 'POR_CC' : 'DIST', ccODist: rg === '1' ? dd['CC único'] || '' : dd['Código distribución'] || '', fijo: String(dd['Recurrente (fijo)']).toUpperCase() === 'SI', instrucciones: dd['Instrucciones'] || '' }); } }
      if (['tipo', 'copiaDe', 'cuenta', 'nit'].indexOf(k) >= 0) repintar();
    });
    v.querySelectorAll('input[name=rDonde]').forEach(x => x.onchange = () => { f.donde = x.value; f.ccODist = ''; repintar(); });
    $('#bRapCan').onclick = () => { D.catRapido = null; repintar(); };
    $('#bRapOk').onclick = async () => {
      if (!f.codigo) { msg('Escriba el nombre del apartado.', 'err'); return; }
      if (!f.cuenta) { msg('Elija la cuenta de ' + (f.tipo === 'INGRESO' ? 'ingreso' : 'gasto') + '.', 'err'); return; }
      if (f.donde !== 'POR_CC' && !f.ccODist) { msg(f.donde === 'CC' ? 'Elija el centro de costo.' : 'Elija la distribución.', 'err'); return; }
      try {
        D.cat = await call(D.emp, 'crearSimple', Object.assign({}, f, { montoFijo: f.montoFijo === '' ? '' : Number(f.montoFijo) }));
        const cod = f.codigo; D.catRapido = null; abrirItem(cod); repintar(); msg('Se creó ' + cod + '. Abajo está su ficha completa por si quiere ajustar algo.');
      } catch (x) { fallo(x); }
    };
  }
  $('#bNuevoIt').onclick = () => {
    if (D.catEd && D.catEd.sucio && !confirm('Hay cambios sin guardar. ¿Continuar?')) return;
    D.catRapido = null; D.catSel = ''; D.catEd = { datos: { 'Área': D.catArea || D.cat.areas[0], 'Tipo': 'GASTO', 'Moneda': 'USD', 'Tasa': '', 'Regla distribución': '3', '% Logística': 75, 'Código distribución': 'HC_SIN_LOG', 'Activo': 'SI', 'Obligatorio': 'NO', 'Liberación': 'MANUAL', 'Recurrente (fijo)': 'NO', 'Registro doble moneda': 'NO', 'Cuenta contrapartida': '2.1.2.09.6.900' }, anterior: '', nuevo: true, sucio: true };
    D.catPrev = null; repintar(); simular(); const i = v.querySelector('[data-k="Código"]'); if (i) i.focus();
  };
  if (!D.catEd) return;
  const e = D.catEd;
  const marcar = () => { e.sucio = true; $('#bGuardIt').disabled = false; $('#bDescIt').disabled = false; };
  v.querySelectorAll('input[name=regla]').forEach(x => x.onchange = () => { e.datos['Regla distribución'] = x.value; if (x.value === '3' && !e.datos['% Logística']) e.datos['% Logística'] = 75; marcar(); repintar(); simular(); });
  v.querySelectorAll('#catEd [data-k]').forEach(x => {
    const k = x.dataset.k;
    x.oninput = x.onchange = () => {
      e.datos[k] = x.type === 'checkbox' ? (x.checked ? 'SI' : 'NO') : x.value; marcar();
      if (k === 'NIT') { const r = v.querySelector('[data-rifnom]'); if (r) r.textContent = nomRif(D.cat, x.value); }
      const nom = v.querySelector(`[data-nom="${k}"]`); if (nom) nom.textContent = (D.cat.cuentas.find(c => c.cuenta === x.value.trim()) || {}).nombre || (x.value ? 'No existe: créela en «Plan de cuentas»' : '');
      if (k === 'Tipo' || k === 'Moneda') { repintar(); }
      clearTimeout(window._ts); window._ts = setTimeout(simular, 350);
    };
  });
  $('#bDescIt').onclick = () => { if (e.nuevo) { D.catEd = null; D.catPrev = null; } else abrirItem(e.anterior); repintar(); };
  if ($('#bDupIt')) $('#bDupIt').onclick = () => { D.catSel = ''; D.catEd = { datos: Object.assign({}, e.datos, { 'Código': e.anterior + ' 2' }), anterior: '', nuevo: true, sucio: true }; repintar(); const i = v.querySelector('[data-k="Código"]'); if (i) { i.focus(); i.select(); } };
  if ($('#bElimIt')) $('#bElimIt').onclick = async () => {
    const aviso = `¿Eliminar «${e.anterior}» del catálogo de ${D.emp}?\n\nYa no aparecerá en «Cargar apartados» ni se colocará cada mes.` +
      (e.enCarga ? '\n\nTiene un monto escrito en «Cargar apartados» que todavía no se ha generado: se perderá.' : '') +
      (e.usado ? '\n\nLos apartados ya liberados y sus asientos se conservan en el historial.' : '');
    if (!confirm(aviso)) return;
    try {
      D.cat = await call(D.emp, 'eliminarItem', e.anterior);
      const cod = e.anterior; D.catSel = ''; D.catEd = null; D.catPrev = null; repintar(); msg('Se eliminó ' + cod + ' del catálogo. Sus datos quedaron en la bitácora por si hay que volver a crearlo.');
    } catch (x) { fallo(x); }
  };
  $('#bGuardIt').onclick = async () => {
    try {
      const datos = Object.assign({}, e.datos);
      D.cat = await call(D.emp, 'guardarItem', datos, e.anterior);
      const cod = String(datos['Código']).trim().toUpperCase(); abrirItem(cod); repintar(); msg('Se guardó ' + cod + '. Aplica a los apartados que se generen desde ahora.');
    } catch (x) { fallo(x); }
  };
}
async function simular() {
  if (!D.catEd) return;
  try { D.catPrev = await callSilencioso(D.emp, 'simularItem', D.catEd.datos); } catch (x) { D.catPrev = { ok: false, error: x.message }; }
  const box = $('#catPrev'); if (box) box.innerHTML = previaItem();
}
/* ---------- Proveedores (RIF) ---------- */
const rifLimpio = x => String(x || '').toUpperCase().replace(/[\s.\-]/g, '');
function nomRif(c, nit) { const n = rifLimpio(nit); if (!n) return ''; const t = ((c && c.terceros) || []).find(x => x.nit === n); return t ? t.nombre : 'No existe: créelo en «Proveedores (RIF)»'; }
function vistaRif() {
  const d = D.rifs || { terceros: [], sinCrear: [] }, q = (D.rifQ || '').toUpperCase(), e = D.rifEd;
  const ls = d.terceros.filter(t => !q || (t.nit + ' ' + t.nombre + ' ' + t.apartados.join(' ')).toUpperCase().indexOf(q) >= 0);
  return `<p class="muted">Proveedores con su RIF. El RIF va en cada línea del cargador SFL y el nombre se puede usar en la referencia con {PROVEEDOR}. Escríbalo sin guiones, ej. J402566263.</p>
    ${d.sinCrear.length ? `<div class="msg err">Hay apartados con un RIF que no está creado aquí: ${d.sinCrear.map(x => `<a href="#" data-rifnew="${esc(x.nit)}">${esc(x.nit)}</a> (${esc(x.apartados.join(', '))})`).join(' · ')}. Pulse el RIF para crearlo.</div>` : ''}
    <div class="row"><input id="rifQ" placeholder="Buscar RIF, nombre o apartado…" value="${esc(D.rifQ || '')}" style="min-width:280px"><span class="muted">${ls.length} de ${d.terceros.length}</span><span style="flex:1"></span><button class="btn pri" id="bNuevoRif">+ Nuevo proveedor</button></div>
    ${e ? `<div class="card" style="margin:10px 0"><h3 style="margin-top:0">${e.nuevo ? 'Nuevo proveedor' : 'Cambiar nombre de ' + esc(e.nit)}</h3>
      <div class="kvs"><div class="kv"><label>RIF</label><input id="rifNit" value="${esc(e.nit)}" placeholder="ej. J402566263" ${e.nuevo ? '' : 'disabled'} style="text-transform:uppercase"></div>
      <div class="kv"><label>Nombre o razón social</label><input id="rifNom" value="${esc(e.nombre)}" placeholder="ej. THE FOREST SOLUTIONS C.A." style="text-transform:uppercase"></div></div>
      <div class="acts" style="margin-top:10px"><span style="flex:1"></span><button class="btn" id="bRifCanc">Cancelar</button><button class="btn pri" id="bRifOk">Guardar</button></div></div>` : ''}
    <div class="tw"><table><thead><tr><th>RIF</th><th>Nombre</th><th>Lo usan en el catálogo</th><th></th></tr></thead><tbody>
    ${ls.map(t => `<tr><td style="white-space:nowrap"><b>${esc(t.nit)}</b></td><td>${esc(t.nombre)}</td><td class="muted">${t.apartados.length ? esc(t.apartados.slice(0, 4).join(', ')) + (t.apartados.length > 4 ? ` y ${t.apartados.length - 4} más` : '') : (t.conMovimientos ? 'con movimientos' : '—')}</td>
      <td style="white-space:nowrap"><button class="btn sm" data-rifed="${esc(t.nit)}">Cambiar nombre</button> ${t.apartados.length || t.conMovimientos ? '' : `<button class="btn sm danger" data-rifdel="${esc(t.nit)}">Eliminar</button>`}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Sin resultados.</td></tr>'}
    </tbody></table></div>`;
}
function ligarRif() {
  const v = $('#v-dist'), rep = () => { const y = window.scrollY; pintarDist(); window.scrollTo(0, y); };
  $('#rifQ').oninput = e => { D.rifQ = e.target.value; clearTimeout(window._tq); window._tq = setTimeout(() => { rep(); const i = $('#rifQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
  $('#bNuevoRif').onclick = () => { D.rifEd = { nit: '', nombre: '', nuevo: true }; rep(); $('#rifNit').focus(); };
  v.querySelectorAll('[data-rifnew]').forEach(b => b.onclick = ev => { ev.preventDefault(); D.rifEd = { nit: b.dataset.rifnew, nombre: '', nuevo: true }; rep(); $('#rifNom').focus(); });
  v.querySelectorAll('[data-rifed]').forEach(b => b.onclick = () => { const t = D.rifs.terceros.find(x => x.nit === b.dataset.rifed); D.rifEd = { nit: t.nit, nombre: t.nombre, nuevo: false }; rep(); $('#rifNom').focus(); });
  v.querySelectorAll('[data-rifdel]').forEach(b => b.onclick = async () => {
    if (!confirm('¿Eliminar el proveedor ' + b.dataset.rifdel + ' de ' + D.emp + '?')) return;
    try { D.rifs = await call(D.emp, 'eliminarTercero', b.dataset.rifdel); rep(); msg('Proveedor eliminado.'); } catch (x) { fallo(x); }
  });
  if (!D.rifEd) return;
  $('#bRifCanc').onclick = () => { D.rifEd = null; rep(); };
  $('#bRifOk').onclick = async () => {
    const e = D.rifEd, nit = rifLimpio($('#rifNit').value), nombre = ($('#rifNom').value || '').trim();
    try { D.rifs = await call(D.emp, 'guardarTercero', nit, nombre, e.nuevo); D.rifEd = null; D.rifQ = nit; rep(); msg('Proveedor ' + nit + ' guardado.'); } catch (x) { fallo(x); }
  };
}
/* ---------- Plan de cuentas ---------- */
function vistaCtas() {
  const q = (D.ctaQ || '').toUpperCase(), ls = (D.ctas || []).filter(c => !q || (c.cuenta + ' ' + c.nombre).toUpperCase().indexOf(q) >= 0);
  const e = D.ctaEd;
  return `<p class="muted">Cuentas contables que puede usar un apartado. Cree aquí la cuenta antes de usarla en un apartado; debe existir igual en SFL.</p>
    <div class="row"><input id="ctaQ" placeholder="Buscar cuenta o nombre…" value="${esc(D.ctaQ || '')}" style="min-width:280px"><span class="muted">${ls.length} de ${(D.ctas || []).length}</span><span style="flex:1"></span><button class="btn pri" id="bNuevaCta">+ Nueva cuenta</button></div>
    ${e ? `<div class="card" style="margin:10px 0"><h3 style="margin-top:0">${e.nueva ? 'Nueva cuenta' : 'Cambiar nombre de ' + esc(e.cuenta)}</h3>
      <div class="kvs"><div class="kv"><label>Cuenta</label><input id="ctaNum" value="${esc(e.cuenta)}" placeholder="ej. 7.1.3.04.1.900" ${e.nueva ? '' : 'disabled'}></div>
      <div class="kv"><label>Nombre</label><input id="ctaNom" value="${esc(e.nombre)}" placeholder="ej. Contribuciones Gubernamentales - Estimado"></div></div>
      <div class="acts" style="margin-top:10px"><span style="flex:1"></span><button class="btn" id="bCtaCanc">Cancelar</button><button class="btn pri" id="bCtaOk">Guardar</button></div></div>` : ''}
    <div class="tw"><table><thead><tr><th>Cuenta</th><th>Nombre</th><th>La usan en el catálogo</th><th></th></tr></thead><tbody>
    ${ls.map(c => `<tr><td style="white-space:nowrap"><b>${esc(c.cuenta)}</b></td><td>${esc(c.nombre)}</td><td class="muted">${c.apartados.length ? esc(c.apartados.slice(0, 4).join(', ')) + (c.apartados.length > 4 ? ` y ${c.apartados.length - 4} más` : '') : (c.conMovimientos ? 'con movimientos' : '—')}</td>
      <td style="white-space:nowrap"><button class="btn sm" data-cted="${esc(c.cuenta)}">Cambiar nombre</button> ${c.apartados.length || c.conMovimientos ? '' : `<button class="btn sm danger" data-ctdel="${esc(c.cuenta)}">Eliminar</button>`}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Sin resultados.</td></tr>'}
    </tbody></table></div>`;
}
function ligarCtas() {
  const v = $('#v-dist'), rep = () => { const y = window.scrollY; pintarDist(); window.scrollTo(0, y); };
  $('#ctaQ').oninput = e => { D.ctaQ = e.target.value; clearTimeout(window._tq); window._tq = setTimeout(() => { rep(); const i = $('#ctaQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
  $('#bNuevaCta').onclick = () => { D.ctaEd = { cuenta: '', nombre: '', nueva: true, sucio: true }; rep(); $('#ctaNum').focus(); };
  v.querySelectorAll('[data-cted]').forEach(b => b.onclick = () => { const c = D.ctas.find(x => x.cuenta === b.dataset.cted); D.ctaEd = { cuenta: c.cuenta, nombre: c.nombre, nueva: false, sucio: true }; rep(); $('#ctaNom').focus(); });
  v.querySelectorAll('[data-ctdel]').forEach(b => b.onclick = async () => {
    if (!confirm('¿Eliminar la cuenta ' + b.dataset.ctdel + ' del plan de cuentas de ' + D.emp + '?')) return;
    try { D.ctas = await call(D.emp, 'eliminarCuenta', b.dataset.ctdel); rep(); msg('Cuenta eliminada.'); } catch (x) { fallo(x); }
  });
  if (!D.ctaEd) return;
  $('#bCtaCanc').onclick = () => { D.ctaEd = null; rep(); };
  $('#bCtaOk').onclick = async () => {
    const e = D.ctaEd, cuenta = ($('#ctaNum').value || '').trim(), nombre = ($('#ctaNom').value || '').trim();
    try { D.ctas = await call(D.emp, 'guardarCuenta', cuenta, nombre, e.nueva); D.ctaEd = null; D.ctaQ = cuenta; rep(); msg('Cuenta ' + cuenta + ' guardada.'); } catch (x) { fallo(x); }
  };
}
/* ---------- Provisión semanal (cada rubro en su moneda, Bs o $; se sube a SFL y se reversa en el apartado del mes) ---------- */
const montoMon = (u, v) => [u ? '$ ' + fmt(u) : '', v ? 'Bs ' + fmt(v) : ''].filter(Boolean).join(' + ') || '$ ' + fmt(0);
const totProv = (fs, get) => montoMon(sum(fs.filter(f => f.moneda !== 'VES'), get), sum(fs.filter(f => f.moneda === 'VES'), get));
const PV = { semana: 0, datos: null, montos: {}, grupo: 'FIJO' };
async function verProv() {
  const v = $('#v-prov');
  const casa = S.emp && empsConta().indexOf(S.emp) >= 0 ? S.emp : '';
  if (!casa) { v.innerHTML = '<div class="card empty">Elija una casa en el selector «Casa» de la izquierda para ver su provisión semanal.</div>'; return; }
  PV.datos = await call(casa, 'provision', PV.semana || 0); PV.semana = PV.datos.semana; PV.casa = casa;
  PV.tasas = { tasaCorp: PV.datos.tasaCorp, tasaBcv: PV.datos.tasaBcv }; PV.asiento = PV.datos.asiento; PV.montos = {}; PV.hcm = {}; PV.seleccion = new Set(); PV.datos.filas.forEach(f => { PV.montos[f.codigo] = f.registrado !== null ? f.registrado : f.sugerido; if(f.hcm) PV.hcm[f.codigo] = f.hcmBase; });
  pintarProv();
}
function pintarProv() {
  const d = PV.datos, v = $('#v-prov'), sem = d.semanas.find(x => x.semana === d.semana), reg = false;
  const grupos = [{ id: 'TESORERIA', nombre: 'Tesorería' }, { id: 'FIJO', nombre: 'Fijo' }, { id: 'FLETES', nombre: 'Fletes' }, { id: 'REBATE', nombre: 'Rebate' }];
  if (!grupos.some(g => g.id === PV.grupo && d.filas.some(f => f.grupo === g.id))) PV.grupo = grupos.find(g => d.filas.some(f => f.grupo === g.id))?.id || 'FIJO';
  const filasGrupo = d.filas.filter(f => f.grupo === PV.grupo);
  const pendientes = () => filasGrupo.filter(f => f.registrado === null && PV.seleccion.has(f.codigo));
  const montosElegidos = () => Object.fromEntries(pendientes().map(f => { const el = v.querySelector(`[data-pv-hcm=\"${CSS.escape(f.codigo)}\"]`); const raw = el ? String(el.value).trim() : ''; const hcm = raw === '' ? -1 : parseNum(raw); PV.hcm[f.codigo] = hcm < 0 ? null : hcm; return [f.codigo, f.hcm ? {monto: PV.montos[f.codigo], hcmMensual: hcm} : PV.montos[f.codigo]]; }));
  const tot = totProv(pendientes(), f => Number(PV.montos[f.codigo]) || 0);
  const montoGrupo = () => totProv(pendientes(), f => Number(PV.montos[f.codigo]) || 0);
  v.innerHTML = `<div class="sec"><h2>${tag(PV.casa)} Provisión semanal · ${esc(d.per)}</h2>
    <p class="muted">Cada rubro conserva su moneda base y genera ambas monedas. El monto sugerido es el ${Math.round(d.pct * 100)} % acumulado del apartado de ${esc(d.perAnt)}. Cada semana sale con su cargador SFL (misma fuente y referencia del apartado). Antes del apartado final, anule esos asientos en SFL y márquelos aquí con «Anulado en SFL».</p>
    <div class="row tabs-area">${d.semanas.map(x => `<button class="${x.semana === d.semana ? 'on' : ''}" data-sem="${x.semana}">Semana ${x.semana}${x.registrada ? (x.anulado ? ' · anulada' : x.asientoId ? ' · cargador' : ' · registrada') : ''}</button>`).join('')}</div>
    ${!reg ? `<div class="card"><b>Datos contables de la semana</b><div class="row"><label>Tasa corporativa <input id="pvCorp" value="${esc(PV.tasas.tasaCorp)}"></label><label>Tasa BCV <input id="pvBcv" value="${esc(PV.tasas.tasaBcv)}"></label><label>N.º asiento SFL <input id="pvAsiento" value="${esc(PV.asiento)}"></label></div></div>` : `<p class="muted">Tasas originales: Corporativa ${esc(sem.tasaCorp ?? 'No registrada')} · BCV ${esc(sem.tasaBcv ?? 'No registrada')} · ${sem.confirmado ? 'Contabilizado en SFL' : 'Sin confirmación'} ${sem.anulado ? ' · Anulación: '+esc(sem.anuladoEn) : ''}</p>`}
    ${!reg && d.semanas.some(x=>x.semana<d.semana && x.registrada && !x.anulado && !x.reversada) ? '<div class="msg info">Atención: hay provisiones anteriores pendientes de anular en SFL.</div>' : ''}
    <div class="row tabs-area">${grupos.map(g => `<button class="${g.id === PV.grupo ? 'on' : ''}" data-pv-grupo="${g.id}">${g.nombre} <span class="muted">(${d.filas.filter(f => f.grupo === g.id).length})</span></button>`).join('')}</div>
    ${reg ? `<div class="msg ok">Semana ${d.semana} ${sem.asientoId ? 'generada con el cargador ' + descarga({ id: sem.asientoId, numero: sem.asiento }) : 'registrada en SFL · asiento ' + esc(sem.asiento)} · ${montoMon(sem.totalUSD, sem.totalVES)} · por ${esc(sem.por)}${sem.anulado ? ' · <b>anulado en SFL</b>' + (sem.anulacionRef ? ' (' + esc(sem.anulacionRef) + ')' : '') + ' por ' + esc(sem.anuladoPor) : sem.asientoId ? ' · <b>pendiente por anular en SFL</b>' : ''}</div>` : ''}
    ${d.conReverso && (d.reversoPendiente || d.reversoPendienteVES) ? `<div class="msg info">Pendiente por reversar en el apartado de ${esc(d.per)}: ${montoMon(d.reversoPendiente, d.reversoPendienteVES)}</div>` : ''}
    ${filasGrupo.filter(f=>f.hcm).map(f=>`<div class="card"><b>${esc(f.codigo)} · Control de retenciones HCM</b><p class="muted">Referencia anterior / última estimación guardada: ${f.hcmBase == null ? 'Sin dato histórico; indique el monto mensual' : fmt(f.hcmBase)} ${f.moneda}. El importe se descuenta del anticipo bruto y queda guardado con cada provisión.</p><label>Estimación mensual informada por Nómina (${f.moneda}) <input class="pv-hcm-input" type="text" inputmode="decimal" autocomplete="off" data-pv-hcm="${esc(f.codigo)}" value="${PV.hcm[f.codigo] == null ? '' : Number(PV.hcm[f.codigo]).toFixed(2)}" placeholder="Ingrese el monto mensual" aria-label="Estimación mensual de retenciones HCM para ${esc(f.codigo)}"></label> <button class="btn pri" type="button" data-pv-hcm-save="${esc(f.codigo)}" style="display:inline-flex!important;visibility:visible!important;opacity:1!important;min-height:42px;padding:0 18px">Guardar retenciones HCM</button><p>Retención acumulada de semana ${d.semana} (${Math.round(d.pct*100)}%): <b data-hcm-total="${esc(f.codigo)}">${PV.hcm[f.codigo] == null ? 'Pendiente' : fmt(PV.hcm[f.codigo]*d.pct)}</b></p>${reg ? '<p class="muted">Para aplicar un cambio a esta semana: anule el cargador en SFL, márquelo como anulado aquí, deshaga el registro y genere nuevamente la semana. La estimación quedará conservada.</p>' : ''}</div>`).join('')}
    <div class="tw"><table><thead><tr><th>Rubro</th><th>Cuenta de gasto</th><th>Moneda</th><th class="num">Apartado ${esc(d.perAnt)}</th><th class="num">Semana ${d.semana}</th><th class="num">Saldo vigente registrado</th><th>Semanas</th></tr></thead><tbody>
    ${filasGrupo.map(f => `<tr><td>${f.registrado === null ? `<input type="checkbox" data-pv-sel="${esc(f.codigo)}" ${PV.seleccion.has(f.codigo) ? 'checked' : ''}>` : ''}<b>${esc(f.codigo)}</b>${f.sinBase ? '<br><span class="muted">Sin apartado el mes anterior: escriba el monto</span>' : ''}</td><td>${esc(f.cuenta)}</td><td>${f.moneda === 'VES' ? 'Bs' : '$'}</td><td class="num">${fmt(f.base)}</td>
      <td class="num">${f.registrado !== null ? fmt(f.registrado) + ' · Generado' : `<input class="monto" inputmode="decimal" data-pv="${esc(f.codigo)}" value="${fmt(PV.montos[f.codigo] || 0, 2)}">`}</td>
      <td class="num">${fmt(f.acumulado)}</td><td>${f.semanas.map(n => 'S' + n).join(', ') || '—'}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No hay rubros con provisión semanal. Se toman solos los de la cuenta 7.1.3.41.1.900; para otros, marque «Provisión semanal» en Distribuciones › Apartados y su reparto.</td></tr>'}
    </tbody><tfoot><tr><th colspan="4">${filasGrupo.length} rubros · total seleccionado</th><th class="num" id="pvTot">${montoGrupo()}</th><th></th><th></th></tr></tfoot></table></div>
    <div class="row" style="margin-top:14px"><button class="btn" id="pvTodos">Seleccionar pendientes del grupo</button></div>
    ${(d.lotes || []).filter(l => l.semana === d.semana).map(l => `<div class="msg info">${l.asientoId ? descarga({id:l.asientoId,numero:l.asiento}) : esc(l.asiento)} · ${l.codigos.map(esc).join(', ')} · ${montoMon(l.totalUSD,l.totalVES)} · ${l.reversada ? 'Reversado' : l.anulado ? 'Anulado' : l.confirmado ? 'Contabilizado' : 'Generado'} ${!l.reversada && l.asientoId && !l.anulado ? `${!l.confirmado ? `<button class="btn" data-pv-conf="${l.registroId}">Confirmar SFL</button>` : ''}<button class="btn" data-pv-anu="${l.registroId}">Anulado en SFL</button>` : !l.reversada && (l.anulado || !l.asientoId) ? `<button class="btn" data-pv-des="${l.registroId}">Deshacer registro</button>` : ''}</div>`).join('')}
    <div class="row" style="margin-top:14px">
      <button class="btn" id="bPvLin">Ver líneas para SFL</button>${reg && sem.asientoId && !sem.anulado && !sem.confirmado && !sem.reversada ? '<button class="btn" id="bPvConf">Confirmar contabilización SFL</button>' : ''}
      ${reg ? (sem.asientoId && !sem.anulado ? '<button class="btn pri" id="bPvAnu">Anulado en SFL</button>' : sem.reversada ? '' : '<button class="btn" id="bPvDes">Volver a generar esta semana</button>') : '<button class="btn pri" id="bPvCar">Generar cargador SFL</button>'}
      <span style="flex:1"></span><button class="btn" id="bPvMail" title="Envía ahora a Contabilidad el correo de la semana (el robot lo envía solo los lunes)">Enviar correo de la semana</button></div></div>`;
  v.querySelectorAll('[data-sem]').forEach(b => b.onclick = () => { PV.semana = +b.dataset.sem; verProv().catch(fallo); });
  v.querySelectorAll('[data-pv-grupo]').forEach(b => b.onclick = () => { PV.grupo = b.dataset.pvGrupo; pintarProv(); });
  v.querySelectorAll('[data-pv-hcm]').forEach(i => {
    const actualizarHcm = () => {
      const cod = i.dataset.pvHcm;
      const raw = String(i.value ?? '').trim();
      const valor = raw === '' ? null : parseNum(raw);
      PV.hcm[cod] = valor;
      const t = Array.from(v.querySelectorAll('[data-hcm-total]')).find(e => e.dataset.hcmTotal === cod);
      if (t) t.textContent = valor == null || !Number.isFinite(valor) ? 'Pendiente' : fmt(valor * d.pct);
    };
    i.addEventListener('input', actualizarHcm);
    i.addEventListener('change', actualizarHcm);
  });
  v.querySelectorAll('[data-pv-hcm-save]').forEach(b => b.onclick = async () => {
    const cod = b.dataset.pvHcmSave;
    const i = v.querySelector(`[data-pv-hcm=\"${CSS.escape(cod)}\"]`);
    const valor = i ? parseNum(String(i.value || '').trim()) : NaN;
    if (!Number.isFinite(valor) || valor < 0) return msg('Ingrese un monto HCM válido, igual o mayor que cero.', 'err');
    b.disabled = true; b.textContent = 'Guardando…';
    try { await call(PV.casa, 'guardarEstimacionHcm', cod, valor); PV.hcm[cod] = valor; msg('Estimación HCM guardada. Ya puede generar la provisión con este importe.'); await verProv(); }
    catch(e) { fallo(e); b.disabled = false; b.textContent = 'Guardar estimación'; }
  });
  v.querySelectorAll('[data-pv]').forEach(i => i.onchange = () => { PV.montos[i.dataset.pv] = parseNum(i.value); i.value = fmt(PV.montos[i.dataset.pv] || 0, 2); $('#pvTot').textContent = montoGrupo(); });
  if ($('#pvCorp')) { $('#pvCorp').oninput = e => PV.tasas.tasaCorp = parseNum(e.target.value); $('#pvBcv').oninput = e => PV.tasas.tasaBcv = parseNum(e.target.value); $('#pvAsiento').oninput = e => PV.asiento = e.target.value; }
  if ($('#bPvConf')) $('#bPvConf').onclick = async () => { if (!confirm('¿Confirma que el asiento fue contabilizado en SFL?')) return; try { PV.datos = await call(PV.casa, 'confirmarProvision', d.semana); pintarProv(); } catch(x) { fallo(x); } };
  v.querySelectorAll('[data-pv-sel]').forEach(i => i.onchange = () => { if(i.checked) PV.seleccion.add(i.dataset.pvSel); else PV.seleccion.delete(i.dataset.pvSel); $('#pvTot').textContent=montoGrupo(); });
  $('#pvTodos').onclick=()=>{ filasGrupo.filter(f=>f.registrado===null).forEach(f=>PV.seleccion.add(f.codigo)); pintarProv(); };
  for(const [attr,accion] of [['conf','confirmarProvision'],['anu','anularProvision'],['des','deshacerProvision']]) v.querySelectorAll('[data-pv-'+attr+']').forEach(b=>b.onclick=async()=>{ const id=Number(b.getAttribute('data-pv-'+attr)); const l=d.lotes.find(x=>x.registroId===id); let args=[d.semana,id]; if(attr==='anu'){const ref=prompt('Referencia de anulación en SFL del asiento '+l.asiento); if(!ref)return; args=[d.semana,ref,id];} else if(!confirm((attr==='conf'?'Confirmar contabilización de ':'Deshacer registro de ')+l.asiento+'?'))return; try{await call(PV.casa,accion,...args); await verProv();}catch(e){fallo(e);} });
  $('#bPvLin').onclick = () => lineasProv(montosElegidos()).catch(fallo);
  if ($('#bPvReg')) $('#bPvReg').onclick = async () => {
    const n = prompt(`Número de asiento que le dio SFL a la provisión de la semana ${d.semana} (${totProv(d.filas, f => Number(PV.montos[f.codigo]) || 0)}):`);
    if (!n) return;
    try { PV.datos = await call(PV.casa, 'registrarProvision', d.semana, PV.montos, n.trim()); pintarProv(); msg('Semana ' + d.semana + ' registrada. Se reversará en el apartado de ' + d.per + '.'); } catch (x) { fallo(x); }
  };
  if ($('#bPvCar')) $('#bPvCar').onclick = async () => {
    const elegidos = montosElegidos(); if (!Object.keys(elegidos).length) return msg("Seleccione los rubros pendientes del grupo.");
    const t = montoGrupo();
    if (!confirm(`¿Generar el cargador SFL de la provisión semana ${d.semana} de ${d.per} por ${t}? Usará el número ${PV.asiento}.`)) return;
    try { PV.datos = await call(PV.casa, 'cargadorProvision', d.semana, elegidos, PV.asiento, PV.tasas); const m = PV.datos.mensaje; await verProv(); msg(m); } catch (x) { fallo(x); }
  };
  if ($('#bPvAnu')) $('#bPvAnu').onclick = async () => {
    const r = prompt(`¿Ya anuló en SFL el asiento ${sem.asiento} (provisión semana ${d.semana})?\nEscriba el N° o referencia de la anulación en SFL y pulse Aceptar:`, '');
    if (r === null) return;
    try { PV.datos = await call(PV.casa, 'anularProvision', d.semana, r); pintarProv(); msg('Semana ' + d.semana + ' marcada como anulada en SFL.'); } catch (x) { fallo(x); }
  };
  if ($('#bPvDes')) $('#bPvDes').onclick = async () => {
    if (!confirm(`¿Volver a generar la semana ${d.semana}? Se borra el registro de la herramienta (el asiento anulado sigue en Cargadores SFL) y podrá generar un cargador nuevo.`)) return;
    try { PV.datos = await call(PV.casa, 'deshacerProvision', d.semana); verProv().catch(fallo); } catch (x) { fallo(x); }
  };
  $('#bPvMail').onclick = async () => { try { const r = await call(PV.casa, 'correoProvision'); msg(r.enviado ? 'Correo en cola para Contabilidad (sale en máximo 10 minutos).' : 'No se envió: ' + r.motivo); } catch (x) { fallo(x); } };
}
async function lineasProv(montos) {
  const d = PV.datos, sem = d.semanas.find(x => x.semana === d.semana);
  if (!Object.keys(montos).length) return msg("Seleccione los rubros pendientes del grupo.");
  const r = await call(PV.casa, 'lineasProvision', d.semana, montos, PV.tasas);
  const filas = r.items.flatMap(x => x.lineas.map(l => ({ ...l, rubro: x.codigo })));
  const hayU = filas.some(l => l.dUSD || l.cUSD), hayV = filas.some(l => l.dVES || l.cVES);
  const dU = sum(filas, l => l.dUSD), cU = sum(filas, l => l.cUSD), dV = sum(filas, l => l.dVES), cV = sum(filas, l => l.cVES);
  const cuadra = Math.abs(dU - cU) < 0.005 && Math.abs(dV - cV) < 0.005;
  modal(`<h2>Líneas para SFL · semana ${d.semana} · ${esc(d.per)}</h2>
    <p class="muted">Cada rubro se convierte a ambas monedas según su tasa. Los registros históricos conservan sus líneas originales. Transcríbalas en SFL con la fuente «${esc(filas[0] ? filas[0].fuente : '')}».</p>
    ${r.errores.length ? `<div class="msg err">${r.errores.map(esc).join('<br>')}</div>` : ''}
    <div class="tw"><table><thead><tr><th>Rubro</th><th>Cuenta</th><th>Centro de costo</th><th>NIT</th>${hayU ? '<th class="num">Débito $</th><th class="num">Crédito $</th>' : ''}${hayV ? '<th class="num">Débito Bs</th><th class="num">Crédito Bs</th>' : ''}<th>Referencia</th></tr></thead><tbody>
    ${filas.map(l => `<tr><td>${esc(l.rubro)}</td><td>${esc(l.cuenta)}</td><td>${esc(l.cc)}</td><td>${esc(l.nit)}</td>${hayU ? `<td class="num">${l.dUSD ? fmt(l.dUSD) : ''}</td><td class="num">${l.cUSD ? fmt(l.cUSD) : ''}</td>` : ''}${hayV ? `<td class="num">${l.dVES ? fmt(l.dVES) : ''}</td><td class="num">${l.cVES ? fmt(l.cVES) : ''}</td>` : ''}<td>${esc(l.ref)}</td></tr>`).join('')}
    </tbody><tfoot><tr><th colspan="4">${filas.length} líneas · ${cuadra ? 'cuadra' : 'NO cuadra'}</th>${hayU ? `<th class="num">${fmt(dU)}</th><th class="num">${fmt(cU)}</th>` : ''}${hayV ? `<th class="num">${fmt(dV)}</th><th class="num">${fmt(cV)}</th>` : ''}<th></th></tr></tfoot></table></div>
    <div class="acts"><button class="btn" id="bPvCsv">Descargar (Excel/CSV)</button><button class="btn pri" id="mCerrar">Cerrar</button></div>`);
  $('#mCerrar').onclick = cerrar;
  $('#bPvCsv').onclick = () => {
    const c = v => '"' + String(v ?? '').replace(/"/g, '""') + '"', n = x => x ? String(x.toFixed(2)).replace('.', ',') : '';
    const txt = '﻿' + ['Rubro;Cuenta;Centro de costo;NIT;Débito $;Crédito $;Débito Bs;Crédito Bs;Fuente;Referencia'].concat(filas.map(l => [c(l.rubro), c(l.cuenta), c(l.cc), c(l.nit), n(l.dUSD), n(l.cUSD), n(l.dVES), n(l.cVES), c(l.fuente), c(l.ref)].join(';'))).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' })); a.download = `Provision_semanal_S${d.semana}_${PV.casa}_${d.per}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
}
/* ---------- Recuperación PRISMA: real (desde la data de la oficina 01) y de estimados (desde el apartado de PRISMA) ---------- */
const RC = { per: '', d: null, filas: null, info: '', puntuales: [], ajustes: { REAL: [], EST: [] }, prev: {}, serv: {} };
const ajustesUsados = tipo => (RC.ajustes[tipo] || []).filter(x => x.usd && x.cuenta && x.cc);
const yaGenerada = tipo => RC.d && RC.d.generados.some(g => g.codigo === (tipo === 'REAL' ? 'RECUP PRISMA' : 'RECUP ESTIMADOS PRISMA') && g.estado !== 'ANULADO');
const notaComp = tipo => yaGenerada(tipo) ? `<div class="msg info">La recuperación ${tipo === 'REAL' ? 'real' : 'de estimados'} de ${esc(RC.per)} ya se generó. Lo que agregue aquí (${tipo === 'REAL' ? 'ajustes o gastos puntuales' : 'ajustes'}) sale como <b>complemento</b>: cuatro cargadores pequeños con la referencia «AJUSTE …», sin tocar lo ya generado. Para rehacerla completa, anule sus cargadores en Cargadores SFL.</div>` : '';
function tablaAjustes(tipo) {
  const P = RC.d.params, xs = RC.ajustes[tipo];
  return `<h4 style="margin:14px 0 6px">Ajustes manuales <span class="muted" style="font-weight:400">(para que el saldo quede igual a Contabilidad: se suman a la data en PRISMA y en las casas; use negativo para restar)</span></h4>
    <div class="tw"><table><thead><tr><th>Cuenta (de PRISMA)</th><th>Centro de costo</th><th>Reparto</th><th class="num">Monto $</th><th class="num">Monto Bs (opcional)</th><th>Motivo</th><th></th></tr></thead><tbody>
    ${xs.map((x, i) => `<tr data-ai="${i}" data-at="${tipo}"><td><input data-ak="cuenta" value="${esc(x.cuenta)}" placeholder="7.1.3.22.1.001"></td><td><input data-ak="cc" value="${esc(x.cc)}" placeholder="01.01.080.01"></td>
      <td><select data-ak="casa"><option value="">Según porcentajes</option>${P.casas.map(c => `<option ${c.codigo === x.casa ? 'selected' : ''}>${esc(c.codigo)}</option>`).join('')}</select></td>
      <td class="num"><input class="monto" data-ak="usd" inputmode="decimal" value="${x.usd ? fmtIn(x.usd) : ''}" placeholder="-4.11"></td><td class="num"><input class="monto" data-ak="ves" inputmode="decimal" value="${x.ves !== '' && x.ves != null ? fmtIn(x.ves) : ''}" placeholder="a la tasa de la data"></td>
      <td><input data-ak="nota" value="${esc(x.nota || '')}" placeholder="ej. error restado en SEP"></td><td><button class="btn sm danger" data-adel="${i}" data-at="${tipo}">Quitar</button></td></tr>`).join('') || '<tr><td colspan="7" class="empty">Sin ajustes.</td></tr>'}
    </tbody></table></div>
    <div class="row" style="margin-top:8px"><button class="btn sm" data-aadd="${tipo}">+ Agregar ajuste</button></div>`;
}
const MES3 = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
function mesesAtras(per, n) { const m = MES3.indexOf(per.slice(0, 3)), y = 2000 + +per.slice(-2), out = []; for (let i = 0; i < n; i++) { const d = new Date(y, m - i, 1); out.push(MES3[d.getMonth()] + '.' + String(d.getFullYear()).slice(-2)); } return out; }
/* ================= AMORTIZACIÓN DE CARGOS DIFERIDOS ================= */
function archivoBase64(file) { return new Promise((resolve,reject)=>{ const r=new FileReader(); r.onerror=()=>reject(new Error('No se pudo leer '+file.name)); r.onload=()=>resolve(String(r.result).split(',')[1]||''); r.readAsDataURL(file); }); }
async function verAmort() {
  const v=$('#v-amort'), emp=S.emp;
  if (!emp || !empInfo(emp).conta) {v.innerHTML='<div class="card empty">Seleccione una empresa con acceso de Contabilidad.</div>';return;}
  if(S.amortEmp!==emp){S.amortEmp=emp;S.amortResultado=null;S.amortPeriodo='';S.amortTab='catalogo';S.amortCatTab=emp==='FEBECA'?'documentos':'reglas';}
  const activo=String(S.ini[emp]?.per||'').match(/^([A-Z]{3})\.(\d{2})$/);
  const per=S.amortPeriodo||(activo&&MES3.includes(activo[1])?'20'+activo[2]+'-'+String(MES3.indexOf(activo[1])+1).padStart(2,'0'):new Date().toISOString().slice(0,7));
  try {
    const [cat,hist]=await Promise.all([call(emp,'amortizarCatalogoLeer'),call(emp,'amortizarHistorial')]);
    if(S.emp!==emp)return;
    S.amortCat=cat; S.amortPeriodo=per;
    if(!S.amortResultado||S.amortResultado.periodo!==per) S.amortResultado=await call(emp,'amortizarLeerProceso',per);
    if(S.emp!==emp)return;
    const tab=S.amortTab||'catalogo';
    v.innerHTML=`<div class="row" style="justify-content:space-between;align-items:center"><h2>Amortización de cargos diferidos</h2><span class="muted">${esc(emp)} · Ejercicio julio–junio · <b id="amVersion">v61.3.24</b></span></div>
    <div class="row" style="gap:8px;margin:12px 0;flex-wrap:wrap">${[['catalogo','Catálogo maestro'],['mensual','Amortización semanal'],['historial','Historial y cargadores SFL']].map(([id,label])=>`<button class="btn ${tab===id?'pri':''}" data-am-tab="${id}">${label}</button>`).join('')}</div><div id="amPanel"></div>`;
    v.querySelectorAll('[data-am-tab]').forEach(b=>b.onclick=()=>{S.amortTab=b.dataset.amTab;verAmort();});
    if(tab==='catalogo') pintarAmCatalogo(cat,emp);
    else if(tab==='mensual') pintarAmMensual(cat,emp,per);
    else pintarAmHistorial(hist,emp);
  } catch(e){v.innerHTML='<div class="card empty">No fue posible cargar amortizaciones. '+esc(e.message)+'</div>';fallo(e);}
}
function amKpis(items){return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin:10px 0">${items.map(([k,v])=>`<div class="card" style="padding:12px"><div class="muted">${esc(k)}</div><b style="font-size:18px">${esc(v)}</b></div>`).join('')}</div>`;}
function amTabla(headers,rows){return `<div class="tw"><table><thead><tr>${headers.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.join(''):`<tr><td colspan="${headers.length}" class="muted">Sin registros.</td></tr>`}</tbody></table></div>`;}
function pintarAmCatalogo(cat,emp){
 const p=$('#amPanel'),sub=S.amortCatTab||'documentos',cob=cat.cobertura;p.innerHTML=`<div class="row" style="gap:8px;margin:8px 0 12px;flex-wrap:wrap">${[['documentos','Documentos y proveedores'],['reglas','Reglas de amortización'],['importar','Importar / Asistente']].map(([k,t])=>`<button class="btn ${sub===k?'pri':''}" data-cat-am="${k}">${t}</button>`).join('')}</div><div id="amCatImport" style="display:${sub==='importar'?'block':'none'}"><div id="amAsistente"></div><div class="card" style="padding:15px"><div class="row" style="justify-content:space-between;align-items:center"><h3>Importación de catálogo o auxiliar generado <small class="muted">· v61.3.8</small></h3><button class="btn" id="amExportarCatalogo" ${cat.total?'':'disabled'}>Exportar documentos individuales</button></div><p class="muted">AMORTIZACION BS: guarda clasificaciones por documento. Resumen y Auxiliar: incorpora cuentas y centros respaldados por el catálogo vigente, sin guardar nuevos documentos. No importa montos. Si vuelve a importar, conserva las clasificaciones editadas manualmente.</p>
 <div class="row" style="gap:10px;align-items:end;flex-wrap:wrap"><label>Catálogo revisado o auxiliar generado (.xlsx)<input id="amCatalogoFile" type="file" accept=".xlsx" style="display:block;margin-top:5px"></label><button class="btn pri" id="amPrevia">Validar archivo</button></div><div id="amPreviaResultado"></div>
 ${amKpis([['Documentos guardados',cat.total],['NIT únicos',cat.proveedores.length],['Cuentas destino',cat.cuentas.length],['Centros/perfiles pendientes',cat.pendientesCentro.length]])}
 ${cat.total?'': '<p class="muted">Si viene de 59.10, importe una sola vez el auxiliar revisado para guardar clave, inicio y plazo. El catálogo anterior se conserva.</p>'}
 ${cat.pendientesCentro.length?`<div class="msg info">Configure en Distribuciones o Centros de costo: ${cat.pendientesCentro.map(esc).join(', ')}.</div>`:''}</div></div>
 <div id="amCatDocs" style="display:${sub==='documentos'?'block':'none'}"><div class="card" style="padding:15px;margin-top:12px"><div class="row" style="align-items:center;gap:8px"><h3 style="margin:0">Proveedores y documentos individuales</h3><input id="amBuscar" placeholder="Buscar NIT, proveedor, cuenta o factura" style="min-width:250px"></div>${emp!=='FEBECA'&&cob?`<div class="msg info">${cob.vinculados} partidas vinculadas a ${cob.reglas} reglas ya incorporadas. Esta tabla muestra los ${cat.total} documentos individuales, no todas las reglas. <button id="amVerReglas" class="btn">Ver catálogo completo de reglas</button></div>`:''}<div id="amCatTabla"></div></div>
 <div class="card" style="padding:15px;margin-top:12px"><h3>Cuentas destino del catálogo</h3>${amTabla(['Cuenta','Descripción en el plan','NIT relacionados','Estado'],cat.cuentas.map(x=>`<tr><td>${esc(x.cuenta)}</td><td>${esc(x.descripcion)}</td><td>${x.proveedores}</td><td>${x.registrada?'Registrada':'Pendiente'}</td></tr>`))}</div></div><div id="amCatReglas" style="display:${sub==='reglas'?'block':'none'}"></div>`;
 p.querySelectorAll('[data-cat-am]').forEach(b=>b.onclick=()=>{S.amortCatTab=b.dataset.catAm;pintarAmCatalogo(cat,emp);});
 pintarReglasAm(cat,emp);
 if($('#amVerReglas'))$('#amVerReglas').onclick=()=>{S.amortCatTab='reglas';pintarAmCatalogo(cat,emp);};
 function mostrar(){
  const term=($('#amBuscar').value||'').toUpperCase();const matches=d=>[d.clave,d.nit,d.proveedor,d.cuenta,d.cuentaNoDeducible,d.referencia].join(' ').toUpperCase().includes(term);
  $('#amCatTabla').innerHTML=cat.proveedores.filter(x=>[x.nit,x.proveedor].join(' ').toUpperCase().includes(term)||cat.documentos.some(d=>d.nit===x.nit&&matches(d))).map(x=>{
   const rows=cat.documentos.filter(d=>d.nit===x.nit&&(!term||matches(d)||[x.nit,x.proveedor].join(' ').toUpperCase().includes(term)));
   return `<details style="padding:9px;border-bottom:1px solid #ddd"><summary style="cursor:pointer"><b>${esc(x.proveedor||x.nit)}</b> · ${esc(x.nit)} · ${x.documentos} documento(s) · ${x.cuentas} cuenta(s)</summary>${amTabla(['Clave','Referencia','Tipo','Cuenta','Centro / perfil','Contrapartida','Inicio','Meses'],rows.map(d=>`<tr><td>${esc(d.clave)}</td><td>${esc(d.referencia)}</td><td>${esc(d.tipo)}</td><td>${esc(d.cuenta)}${d.cuentaNoDeducible?` (50%)<br>${esc(d.cuentaNoDeducible)} (50% no ded.)`: ''}</td><td>${esc(d.cc)}</td><td>${esc(d.contrapartida)}</td><td>${esc(d.inicio)}</td><td>${d.meses}</td></tr>`))}</details>`;
  }).join('')||'<p class="muted">Sin coincidencias.</p>';
 }
 $('#amBuscar').oninput=mostrar;mostrar();
 $('#amExportarCatalogo').onclick=async()=>{try{amBajarArchivo(await call(emp,'amortizarCatalogoExportar'));}catch(e){fallo(e);}};
 if(emp!=='FEBECA')pintarAsistenteAm(cat,emp);
 $('#amCatalogoFile').onchange=()=>{$('#amPreviaResultado').innerHTML='';};
 $('#amPrevia').onclick=async()=>{const f=$('#amCatalogoFile').files[0];if(!f)return msg('Seleccione el auxiliar revisado.','err');if(f.size>3*1024*1024)return msg('El archivo debe pesar menos de 3 MB.','err');
  const b=$('#amPrevia');b.disabled=true;
  try{const data=await archivoBase64(f),r=await call(emp,'amortizarCatalogoPrevia',data);if(S.emp!==emp||S.amortTab!=='catalogo')return;
   if(r.tipoImportacion==='maestrosAuxiliar'){
    const x=r.maestrosAuxiliar,lista=v=>v.length?v.map(esc).join(', '):'Ninguno';
    $('#amPreviaResultado').innerHTML=`<div class="card" style="padding:12px;margin-top:12px"><h4>Auxiliar generado · ${esc(x.empresa)} · ${esc(x.periodo)}</h4>
    ${amKpis([['Partidas leídas',x.filas],['Vinculadas al catálogo',x.vinculadas],['Cuentas faltantes',x.cuentas.length],['Centros fijos faltantes',x.centros.length]])}
    <p><b>Cuentas a incorporar:</b> ${lista(x.cuentas)}</p><p><b>Centros fijos a incorporar:</b> ${lista(x.centros)}</p>
    ${x.centros.length?`<label><input id="amConfirmarCentrosAux" type="checkbox"> Confirmo que estos centros pertenecen al plan oficial de ${esc(emp)}. Agregarlos sin personal ni participación en distribuciones, para validar posteriormente sus descripciones.</label>`:''}
    <p><b>Perfiles sin configurar:</b> ${lista(x.perfilesPendientes)}. ${x.centroSinDefinir} partidas sin centro definido (incluye partidas cerradas o sin saldo). Configure las distribuciones y reglas correspondientes, no se crearán perfiles vacíos.</p>
    <p class="muted">${x.sinCoincidencia} partidas sin clasificación válida en catálogo; ${x.diferencias} difieren del catálogo actual (prevalece el catálogo). No se guardan saldos, cuotas, nuevas reglas ni asientos. Se conservan los maestros existentes.</p>
    <button class="btn pri" id="amConfirmarMaestrosAux" ${x.cuentas.length||x.centros.length?'':'disabled'}>Incorporar códigos confirmados</button></div>`;
    $('#amConfirmarMaestrosAux').onclick=async()=>{
      const c=$('#amConfirmarMaestrosAux'),inc=$('#amConfirmarCentrosAux')?.checked===true;
      if(!x.cuentas.length&&!inc)return msg('No hay cuentas nuevas. Confirme los centros si desea incorporarlos.','info');
      c.disabled=true;let guardado=false;
      try{
        const recibo=await call(emp,'amortizarCatalogoImportar',data,{huella:x.huella,incorporarCentros:inc});
        if(recibo?.tipoImportacion!=='maestrosAuxiliar'||recibo.cuentas!==x.cuentas.length||recibo.centrosIncorporados!==(inc?x.centros.length:0))throw Error('No se verificaron todos los códigos.');
        guardado=true; if(S.emp!==emp)return;
        const actual=await call(emp,'amortizarCatalogoLeer');if(S.emp!==emp||S.amortTab!=='catalogo')return;
        S.amortCat=actual;S.amortResultado=null;S.amortCatTab='reglas';pintarAmCatalogo(actual,emp);
        msg('Maestros verificados: '+recibo.cuentas+' cuentas y '+recibo.centrosIncorporados+' centros incorporados. Abra Amortización semanal y pulse Recalcular.');
      }catch(e){if(S.emp===emp){if(guardado)msg('El servidor confirmó los códigos. Recargue la página antes de continuar.','info');else fallo(e);}}finally{c.disabled=false;}
    };
    return;
   }
   $('#amPreviaResultado').innerHTML=`<div class="msg info">Archivo válido: ${r.total} documentos, ${r.proveedores.length} NIT y ${r.cuentas.length} cuentas destino. ${r.cuentasFaltantes.length?'Cuentas a incorporar (descripción pendiente de validar): '+r.cuentasFaltantes.map(esc).join(', '):'Todas las cuentas existen en el plan.'} ${r.pendientesCentro.length?'Centros/perfiles pendientes: '+r.pendientesCentro.map(esc).join(', '):''}</div><button class="btn pri" id="amConfirmarImport">Confirmar y guardar catálogo</button>`;
   $('#amConfirmarImport').onclick=async()=>{
    const c=$('#amConfirmarImport');c.disabled=true;
    let guardado=false;
    try{
      const recibo=await call(emp,'amortizarCatalogoImportar',data);
      if(!recibo||recibo.total!==r.total||recibo.faltantes?.length)throw new Error('No se recibió la confirmación completa del guardado.');
      guardado=true;
      if(S.emp!==emp)return;
      // La respuesta de la acción del servidor llega después del COMMIT.
      const actual=await call(emp,'amortizarCatalogoLeer');
      if(S.emp!==emp||S.amortTab!=='catalogo')return;
      const claves=new Set(actual.documentos.map(x=>x.clave));
      if(r.documentos.some(x=>!claves.has(x.clave)))throw new Error('La lectura no muestra todas las claves confirmadas.');
      S.amortCat=actual;
      S.amortCatTab=emp==='FEBECA'?'documentos':'reglas';
      S.amortResultado=null;
      pintarAmCatalogo(actual,emp);
      msg('Catálogo guardado y verificado: '+recibo.total+' documentos del archivo. Total en '+emp+': '+actual.total+'.');
    }catch(e){
      if(S.emp!==emp)return;
      if(guardado){msg('El servidor confirmó el guardado de '+r.total+' documentos. No se pudo actualizar la vista: '+(e.message||String(e))+'. Recargue con F5; no repita la importación.','info');return;}
      fallo(new Error('No se confirmó el guardado del catálogo. '+(e.message||String(e))));
    }finally{c.disabled=false;}
   };
  }catch(e){fallo(e);}finally{b.disabled=false;}
 };
}
// V61.1: reglas por casa, independientes del catálogo de documentos.
function pintarReglasAm(cat,emp){
 const p=$('#amCatReglas'),rs=cat.reglas||[],cob=cat.cobertura;

 p.innerHTML=`<div class="card" style="padding:15px"><div class="row" style="gap:12px;align-items:center;flex-wrap:wrap"><h3 style="margin:0">Reglas de amortización de ${esc(emp)}</h3><input id="amRegBuscar" placeholder="Buscar regla o cuenta"><select id="amRegFiltro"><option value="">Todas</option><option value="pendiente">Pendientes de configuración</option><option value="activa">Activas</option><option value="inactiva">Inactivas</option></select></div><p class="muted">Estas reglas se aplican al recalcular. ${emp==='FEBECA'?'Las reglas históricas agrupan por NIT, cuenta, centro y contrapartida. El plazo 0 conserva el plazo de cada documento. El motor de nuevas coincidencias aparece por separado.':'Las decisiones por documento guardadas manualmente tienen prioridad.'} No cambia asientos confirmados ni catálogos de otras casas.</p>${amKpis([['Reglas',rs.length],['Partidas vinculadas',cob?cob.vinculados:rs.reduce((n,r)=>n+r.documentosCount,0)],['Por configurar',rs.filter(r=>r.activo&&/pendiente|revisión manual/i.test(r.validacion)).length]])}${emp!=='FEBECA'&&cob?`<div class="msg info">Reglas incorporadas en el sistema: ${cob.reglas} · partidas vinculadas: ${cob.vinculados}. No necesita importar estas reglas. ${cob.coincidentes} de las partidas tienen además un registro individual; ${cob.soloReglas} se gestionan directamente por regla. Los pendientes de centro, distribución o plazo no se amortizan hasta resolverlos.</div>
 ${cob.cuentasFaltantes.length?`<div class="card" style="padding:12px;margin:8px 0"><b>${cob.cuentasFaltantes.length} cuentas de reglas faltan en el plan</b><p class="muted">${cob.cuentasFaltantes.map(esc).join(', ')}. Se incorporan solo códigos confirmados; las descripciones existentes quedan intactas.</p><button class="btn" id="amIncorporarCuentasReglas">Incorporar cuentas faltantes</button></div>`:''}
 ${cob.pendientes.length?`<div class="card" style="padding:12px;margin:8px 0"><h4>Pendientes sin decisión</h4>${amTabla(['Clave','NIT','Proveedor','Estado'],cob.pendientes.map(d=>`<tr><td>${esc(d.clave)}</td><td>${esc(d.nit)}</td><td>${esc(d.proveedor||'')}</td><td>${d.registroIndividual?'Tiene registro individual; revisar':'No amortizar automáticamente'}</td></tr>`))}</div>`:''}`:''}
 <div id="amRegEdit"></div><div id="amRegTabla"></div></div>`;
 const render=()=>{const term=$('#amRegBuscar').value.toUpperCase(),f=$('#amRegFiltro').value;
 $('#amRegTabla').innerHTML=amTabla(['Regla y alcance','Tipo','Cuenta destino','Centro / perfil','Plazo','Estado',''],rs.filter(r=>[r.nombre,r.cuenta,r.cc,...(r.detalle||[]).flatMap(d=>[d.clave,d.nit,d.proveedor,d.referencia])].join(' ').toUpperCase().includes(term)&&(!f||f==='pendiente'&&r.activo&&/pendiente|revisión manual/i.test(r.validacion)||f==='activa'&&r.activo||f==='inactiva'&&!r.activo)).map(r=>`<tr><td><b>${esc(r.nombre)}</b><div class="muted">${r.documentosCount} documentos revisados · ${r.febecaModo==='historico'?'Grupo histórico y coincidencias compatibles':r.febecaModo==='mercadeo'?'Monto manual por mes':r.febecaModo==='motor'?'Motor de clasificación':r.recurrente?'Recurrente por concepto/NIT':'Solo documentos aprobados'}</div>${r.detalle?.length?`<details style="margin-top:6px"><summary style="cursor:pointer">Ver ${r.detalle.length} partidas</summary>${amTabla(['Clave / NIT','Proveedor / referencia','Inicio','Meses','Origen','Observación'],r.detalle.map(d=>`<tr><td>${esc(d.clave)}</td><td>${esc(d.proveedor||d.nit)}<div class="muted">${esc(d.referencia||'')}</div></td><td>${esc(d.inicio||'Por confirmar')}</td><td>${d.meses||'Por confirmar'}</td><td>${esc(d.fuente)}</td><td>${esc(d.revision||'—')}</td></tr>`))}</details>`:''}</td><td>${esc(r.tipo||'Revisión')}</td><td>${esc(r.cuenta||'—')}</td><td>${esc(r.cc||'Pendiente')}</td><td>${r.febecaModo==='mercadeo'?'Manual':r.meses?r.meses+' mes(es)':'Según documento'}</td><td>${esc(r.validacion)}</td><td><button class="btn" data-am-reg="${esc(r.id)}">Editar</button></td></tr>`));
 $('#amRegTabla').querySelectorAll('[data-am-reg]').forEach(b=>b.onclick=()=>editar(rs.find(r=>r.id===b.dataset.amReg)));};
 function editar(r){
 const sin=!r.tipo||['TRANSITO','ACTIVO FIJO'].includes(r.tipo),manual=r.febecaModo==='mercadeo',locked=sin||!!r.nomina||manual;
 const opts=(vals,actual)=>[...new Set([actual,...vals])].map(x=>`<option value="${esc(x)}" ${x===actual?'selected':''}>${esc(x||'Sin configurar')}</option>`).join('');
 const ccs=['',...(cat.centros||[]),...(cat.detallePerfiles||[]).filter(x=>x.valida).map(x=>x.codigo),'00.00.000.00'];
 $('#amRegEdit').innerHTML=`<div style="border:1px solid #ddd;border-radius:8px;padding:12px;margin:12px 0"><h4>${esc(r.nombre)}</h4><div class="row" style="gap:8px;align-items:end;flex-wrap:wrap"><label>Cuenta destino<br><select id="amRegCuenta" ${locked?'disabled':''}>${opts(cat.plan.map(x=>x.cuenta),r.cuenta)}</select></label><label>Centro / perfil<br><select id="amRegCc" ${sin||r.nomina&&r.tipo!=='GASTO'?'disabled':''}>${opts(ccs,r.cc)}</select></label><label>Contrapartida<br><select id="amRegContra" ${locked?'disabled':''}>${opts(['1.2.1.01.1.006','1.2.1.01.2.006'],r.contrapartida)}</select></label><label>Meses (0 = documento)<br><input id="amRegMeses" type="number" min="0" max="120" value="${r.meses}" ${locked?'disabled':''} style="width:100px"></label><label><input id="amRegActiva" type="checkbox" ${r.activo?'checked':''} ${manual?'disabled':''}> Activa</label><button class="btn pri" id="amRegGuardar">Guardar regla</button><button class="btn" id="amRegCancelar">Cancelar</button></div><p class="muted">${manual?'Mercadeo: solo se configura el centro/perfil predeterminado. Los montos se autorizan desde Amortización semanal.':sin?'No genera amortización; las excepciones conservan su saldo contable.':locked?'Las cuentas y plazos de nómina/comisión están protegidos según la referencia original.':'Afecta todas las coincidencias de esta regla al recalcular. Los asientos contabilizados no se modifican; confirme las excepciones de fechas en la partida individual.'}</p></div>`;
 $('#amRegCancelar').onclick=()=>$('#amRegEdit').innerHTML='';
 $('#amRegGuardar').onclick=async()=>{const b=$('#amRegGuardar');if(!confirm('¿Guardar esta regla solo para '+emp+'? Recalcule el período para aplicar los cambios.'))return;b.disabled=true;try{const c=await call(emp,'amortizarReglaGuardar',r.id,{cuenta:$('#amRegCuenta').value,cc:$('#amRegCc').value,contrapartida:$('#amRegContra').value,meses:Number($('#amRegMeses').value),activo:$('#amRegActiva').checked});if(S.emp!==emp)return;S.amortResultado=null;S.amortCat=c;pintarAmCatalogo(c,emp);msg('Regla actualizada. Recalcule el período.');}catch(e){fallo(e);b.disabled=false;}};
 }
 if($('#amIncorporarCuentasReglas'))$('#amIncorporarCuentasReglas').onclick=async()=>{const b=$('#amIncorporarCuentasReglas');if(!confirm('¿Incorporar solo las cuentas faltantes de las reglas de '+emp+'?'))return;b.disabled=true;try{const r=await call(emp,'amortizarCuentasReglas');const nuevo=await call(emp,'amortizarCatalogoLeer');if(S.emp!==emp)return;S.amortCat=nuevo;pintarAmCatalogo(nuevo,emp);msg('Cuentas incorporadas: '+r.incorporadas+'. Revise centros y plazos pendientes.');}catch(e){fallo(e);}finally{b.disabled=false;}};
 $('#amRegBuscar').oninput=render;$('#amRegFiltro').onchange=render;render();
}
// TXT SFL: conservar ceros iniciales, tildes y campos entre comillas.
function leerNitAsistente(texto,emp){
 const parse=line=>{let b='',out=[],q=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(q&&line[i+1]==='"'){b+='"';i++;}else q=!q;}else if(c==='|'&&!q){out.push(b.trim());b='';}else b+=c;}if(q)throw Error('Comillas incompletas en el TXT.');out.push(b.trim());return out;};
 const lines=texto.replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim());
 if(!lines.length)throw Error('El TXT está vacío.');
 const h=parse(lines.shift()).map(x=>x.toUpperCase()),e=h.indexOf('EMPRESA'),n=h.indexOf('NIT'),r=h.indexOf('RAZON_SOCIAL');
 if([e,n,r].some(x=>x<0))throw Error('Se requieren EMPRESA, NIT y RAZON_SOCIAL separados por |.');
 const map=new Map(),conflictos=new Set();for(const line of lines){const c=parse(line);if(c.length!==h.length)throw Error('Fila del TXT con número incorrecto de campos.');if(c[e].toUpperCase()!==emp)continue;
 const nit=c[n].normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,''),nombre=c[r];
 if(!nit||nit==='ND'||!nombre)continue;
 if(map.has(nit)&&map.get(nit).nombre!==nombre)conflictos.add(nit);
 map.set(nit,{empresa:emp,nit,nombre});
 }
 if(conflictos.size)throw Error('Hay '+conflictos.size+' NIT con razones sociales distintas en esta casa. Corrija el TXT antes de importar.');
 return [...map.values()];
}
function pintarAsistenteAm(cat,emp){
 const panel=$('#amAsistente'),per=S.amortPeriodo||new Date().toISOString().slice(0,7);
 panel.innerHTML=`<div class="card" style="padding:15px;margin-bottom:12px">
 <h3>Construir catálogo desde el mayor</h3>
 <p class="muted">1. Importa los NIT de la casa una sola vez. 2. Carga el mayor acumulado desde julio. 3. Revisa las sugerencias y aprueba por grupos. No genera asientos ni altera el historial.</p>
 <details><summary style="cursor:pointer;font-weight:600">Tabla de proveedores (NIT_VE.txt)</summary><div class="row" style="gap:10px;align-items:end;flex-wrap:wrap;margin:10px 0"><label>TXT de NIT <input type="file" id="aaNit" accept=".txt,.csv"></label><button class="btn" id="aaNitImport">Incorporar NIT de ${esc(emp)}</button></div><div class="muted" id="aaNitStatus">Se importan solo los NIT de esta casa y se conservan los nombres existentes. Puede repetir la carga.</div></details>
 <div class="row" style="align-items:end;gap:10px;flex-wrap:wrap;margin:12px 0"><label>Mes de corte<br><input type="month" id="aaPeriodo" value="${esc(per)}"></label><label>Mayor acumulado (.xlsx)<br><input id="aaMayor" type="file" accept=".xlsx"></label><label>Contrapartidas históricas (opcional)<br><input id="aaAsientos" type="file" accept=".xlsx"></label><button id="aaAnalizar" class="btn pri">Analizar mayor</button></div>
 <label><input type="checkbox" id="aaEmpresa"> Confirmo que el mayor corresponde a ${esc(emp)} y abarca el ejercicio desde julio.</label>
 <div id="aaResultado"></div></div>`;
 let base=null,filas=[],seleccion=new Set(),input=null,revision=0;
 const vivo=()=>S.emp===emp&&S.amortTab==='catalogo'&&document.getElementById('amAsistente')===panel;
 $('#aaNitImport').onclick=async()=>{
  const f=$('#aaNit').files[0],b=$('#aaNitImport');if(!f)return msg('Seleccione NIT_VE.txt.','err');
  const status=$('#aaNitStatus');b.disabled=true;try{
    let t=await f.text();if(t.includes('\uFFFD'))t=new TextDecoder('windows-1252').decode(await f.arrayBuffer());
    const rows=leerNitAsistente(t,emp);if(!rows.length)throw Error('No se encontraron NIT de '+emp+'.');
    if(!confirm('Incorporar '+rows.length+' NIT de '+emp+' sin reemplazar nombres existentes?'))return;
    let incorporados=0,conservados=0;for(let i=0;i<rows.length;i+=1000){
      if(!vivo())return;const res=await call(emp,'amortizarNitImportar',rows.slice(i,i+1000));incorporados+=res.incorporados;conservados+=res.conservados;
      if(vivo())status.textContent='Procesados '+Math.min(i+1000,rows.length)+' / '+rows.length;
    }
    if(vivo()){status.textContent='NIT incorporados: '+incorporados+' · existentes conservados: '+conservados+'. Vuelva a analizar el mayor.';base=null;filas=[];seleccion.clear();$('#aaResultado').innerHTML='';}
  }catch(e){if(vivo()){status.textContent='Importación interrumpida. Puede repetir sin duplicar los registros guardados.';fallo(e);}}finally{b.disabled=false;}
 };
 const reset=()=>{revision++;base=null;filas=[];seleccion.clear();$('#aaResultado').innerHTML='';};
 $('#aaMayor').onchange=reset;$('#aaAsientos').onchange=reset;$('#aaPeriodo').onchange=reset;$('#aaEmpresa').onchange=reset;
 $('#aaAnalizar').onclick=async()=>{
  const file=$('#aaMayor').files[0],b=$('#aaAnalizar');if(!file||!$('#aaEmpresa').checked)return msg('Seleccione el mayor y confirme la casa.','err');
  const asientos=$('#aaAsientos').files[0];if(file.size+(asientos?.size||0)>2.5*1024*1024)return msg('El total de archivos debe pesar menos de 2,5 MB.','err');
  const rev=++revision;b.disabled=true;try{const solicitud={periodo:$('#aaPeriodo').value,empresaConfirmada:true,mayor:await archivoBase64(file),asientos:asientos?await archivoBase64(asientos):''};const res=await call(emp,'amortizarAsistentePrevia',solicitud);
   if(!vivo()||revision!==rev)return;input=solicitud;base=res;filas=res.filas;seleccion.clear();pintar();
  }catch(e){fallo(e);}finally{b.disabled=false;}
 };
 const fmt=v=>Number(v||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 const opts=(ls,v,placeholder='Seleccionar...')=>`<option value="">${esc(placeholder)}</option>`+ls.map(x=>{const value=typeof x==='string'?x:x.value;return `<option value="${esc(value)}" ${value===v?'selected':''}>${esc(typeof x==='string'?x:x.label)}</option>`;}).join('');
 const centros=[...new Set(['00.00.000.00',...cat.centros,...(cat.detallePerfiles||[]).filter(x=>x.valida).map(x=>x.codigo)])];
 const cuentas=cat.plan.map(x=>({value:x.cuenta,label:x.cuenta+' · '+x.descripcion}));
 const contra=['1.2.1.01.1.006','1.2.1.01.2.006'];
 const fields=[['tipo','Tipo'],['cuenta','Cuenta destino'],['cc','Centro / perfil'],['contrapartida','Contrapartida'],['inicio','Inicio'],['meses','Meses']];
 const control=(key,val,id,bulk=false)=>{
   const attr=bulk?`id="aaBulk_${key}"`:`data-i="${id}" data-campo="${key}"`,actual=val??'';
   if(key==='tipo'||key==='cc'||key==='contrapartida'){const ls=key==='tipo'?cat.tipos:key==='cc'?centros:contra;const list=actual&&!ls.includes(actual)?[actual,...ls]:ls;return `<select ${attr} style="min-width:132px">${opts(list,actual,bulk?'Sin cambiar':'Seleccionar...')}</select>`;}
   if(key==='cuenta')return `<input ${attr} list="aaPlan" value="${esc(actual)}" placeholder="${bulk?'Sin cambiar':'Cuenta'}" style="width:135px">`;
   return `<input ${attr} type="${key==='inicio'?'month':'number'}" ${key==='meses'?'min="1" max="120"':''} value="${esc(actual||'')}" style="width:${key==='inicio'?145:70}px">`;
 };
 function pintar(){
   $('#aaResultado').innerHTML=amKpis([['Movimientos',base.movimientos],['Documentos / conceptos',filas.length],['Con nombre NIT',base.nombres],['Cruces de asientos',base.crucesAsientos||0],['Saldo Bs.',fmt(base.saldoBs)],['Saldo USD',fmt(base.saldoUsd)]])+`<p class="muted">Corte ${esc(base.periodo)} · Desde ${esc(base.desde)}. ${base.amortizacionIncluida?'Incluye movimientos de amortización registrados.':'El mayor no incluye la cuenta de amortización: los saldos son preliminares.'} ${base.posteriores?base.posteriores+' movimientos posteriores excluidos.':''}</p>
   <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center"><input id="aaBuscar" placeholder="Buscar proveedor, NIT, factura, referencia" style="min-width:250px"><select id="aaFiltro"><option value="abiertos">Con saldo por revisar</option><option value="sugerencias">Sugerencias</option><option value="pendientes">Sin regla / incidencias</option><option value="cerrados">Sin saldo</option><option value="catalogados">Ya catalogados</option><option value="todos">Todos</option></select><button id="aaSeleccionar" class="btn">Seleccionar visibles</button><button id="aaLimpiar" class="btn">Quitar selección</button><b id="aaCuenta"></b></div>
   <details style="margin:12px 0"><summary style="cursor:pointer;font-weight:600">Completar campos en bloque</summary><p class="muted">Aplica únicamente los campos informados a los documentos seleccionados. Revisa cada concepto antes de aprobar.</p><div class="row" style="gap:8px;flex-wrap:wrap;align-items:end">${fields.map(([k,label])=>`<label>${label}<br>${control(k,'',0,true)}</label>`).join('')}<button class="btn" id="aaAplicar">Aplicar a seleccionados</button></div></details>
   <datalist id="aaPlan">${cuentas.map(x=>`<option value="${esc(x.value)}">${esc(x.label)}</option>`).join('')}</datalist><div id="aaTabla"></div>
   <div class="row" style="align-items:center;gap:12px;flex-wrap:wrap;margin-top:12px"><label><input type="checkbox" id="aaConfirm"> Confirmo las cuentas, centros, contrapartidas e inicio/plazo de los seleccionados.</label><button class="btn pri" id="aaGuardar">Aprobar y guardar seleccionados</button></div>`;
   $('#aaBuscar').oninput=mostrar;$('#aaFiltro').onchange=mostrar;
   $('#aaSeleccionar').onclick=()=>{visibles().forEach(({r,i})=>{if(!r.bloqueada)seleccion.add(i);});$('#aaConfirm').checked=false;mostrar();};
   $('#aaLimpiar').onclick=()=>{seleccion.clear();$('#aaConfirm').checked=false;mostrar();};
   $('#aaAplicar').onclick=()=>{if(!seleccion.size)return msg('Seleccione documentos.','err');for(const [k] of fields){const v=$('#aaBulk_'+k).value;if(v!=='')for(const i of seleccion)filas[i][k]=k==='meses'?Number(v):v;}$('#aaConfirm').checked=false;mostrar();};
   $('#aaGuardar').onclick=async()=>{
     const b=$('#aaGuardar');if(!seleccion.size||!$('#aaConfirm').checked)return msg('Seleccione y confirme los documentos.','err');
     if(!confirm('Guardar '+seleccion.size+' documento(s) en el catálogo de '+emp+'? No se emitirán asientos.'))return;
     const elegidos=[...seleccion],rev=revision;b.disabled=true;try{const aprobadas=elegidos.map(i=>{const r=filas[i];return {clave:r.clave,...Object.fromEntries(fields.map(([k])=>[k,r[k]]))};});
       const res=await call(emp,'amortizarAsistenteGuardar',input,aprobadas);if(!vivo()||revision!==rev)return;
       for(const i of elegidos){filas[i].estado='CATALOGADO';filas[i].bloqueada=true;filas[i].origen='Catálogo aprobado';}seleccion.clear();$('#aaConfirm').checked=false;mostrar();
       S.amortResultado=null;$('#amExportarCatalogo').disabled=false;msg(res.guardados+' documentos incorporados. Puede seguir revisando este mayor; el catálogo completo se actualiza al volver a la pestaña.');
     }catch(e){fallo(e);}finally{b.disabled=false;}
   };
   mostrar();
 }
 function visibles(){
   const buscar=($('#aaBuscar').value||'').toUpperCase(),f=$('#aaFiltro').value;
   return filas.map((r,i)=>({r,i})).filter(({r})=>[r.nit,r.proveedor,r.clave,r.referencia,r.cuenta].join(' ').toUpperCase().includes(buscar)&&(
    f==='todos'||f==='abiertos'&&!r.sinSaldo&&r.estado!=='CATALOGADO'||f==='sugerencias'&&r.estado==='SUGERENCIA'||f==='pendientes'&&['PENDIENTE','REVISAR'].includes(r.estado)||f==='cerrados'&&r.sinSaldo||f==='catalogados'&&r.estado==='CATALOGADO'));
 }
 function mostrar(){
   $('#aaCuenta').textContent=seleccion.size+' seleccionados';
   $('#aaTabla').innerHTML=amTabla(['','Proveedor / documento','Saldo Bs. / USD','Amort. registrada Bs. / USD','Criterio y revisión',...fields.map(x=>x[1])],visibles().map(({r,i})=>`<tr><td><input aria-label="Seleccionar documento" type="checkbox" data-sel="${i}" ${seleccion.has(i)?'checked':''} ${r.bloqueada?'disabled':''}></td><td style="min-width:250px;white-space:normal"><b>${esc(r.proveedor||r.nit)}</b><div class="muted">${esc(r.clave)} · ${esc(r.fecha)}</div>${esc(r.referencia)}</td><td>${fmt(r.saldoBs)}<br>${fmt(r.saldoUsd)}</td><td>${fmt(r.amortizadoBs)}<br>${fmt(r.amortizadoUsd)}</td><td style="min-width:200px;white-space:normal"><b>${esc(r.estado)}</b><div>${esc(r.origen)}</div><small>${esc(r.motivo||'')}</small></td>${fields.map(([k])=>`<td>${r.bloqueada?esc(r[k]||'—'):control(k,r[k],i)}</td>`).join('')}</tr>`));
   $('#aaTabla').querySelectorAll('[data-sel]').forEach(el=>el.onchange=()=>{const i=Number(el.dataset.sel);if(el.checked)seleccion.add(i);else seleccion.delete(i);$('#aaCuenta').textContent=seleccion.size+' seleccionados';$('#aaConfirm').checked=false;});
   $('#aaTabla').querySelectorAll('[data-campo]').forEach(el=>el.onchange=()=>{filas[Number(el.dataset.i)][el.dataset.campo]=el.dataset.campo==='meses'?Number(el.value):el.value;$('#aaConfirm').checked=false;});
 }
}
function amFechaSugerida(per){
 const ahora=new Date(new Date().toLocaleString('en-US',{timeZone:'America/Caracas'}));
 const d=new Date(ahora.getFullYear(),ahora.getMonth(),ahora.getDate());d.setDate(d.getDate()+(8-d.getDay())%7);
 const iso=x=>x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
 if(iso(d).slice(0,7)===per)return iso(d);
 const [y,m]=per.split('-').map(Number);return iso(new Date(y,m,0));
}
function amBajarArchivo(x){const a=document.createElement('a');a.href='data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,'+x.base64;a.download=x.nombre;a.click();}
function amEncabezadoGuardado(){return {fecha:$('#amFecha').value,asiento:$('#amAsiento').value.trim().toUpperCase(),historialConfirmado:$('#amHistorialConfirmado').checked===true};}
function amSincronizarCabecera(r){
 if(!r?.semanal)return;
 $('#amFecha').value=r.fecha;$('#amAsiento').value=r.asiento||'';$('#amHistorialConfirmado').checked=r.semanal.historialVerificado===true;
}
// Un único flujo de preparación y emisión. La nueva carga se incorpora antes de
// considerar cualquier asiento; la firma del servidor protege la previa revisada.
function amFirma(r,modo){
 const claves=modo==='mercadeo'?new Set((r?.partidas||[]).filter(p=>p.manualMercadeo).map(p=>p.clave)):null;
 return JSON.stringify((r?.lineas||[]).filter(l=>!claves||claves.has(l.clave)).map(l=>[l.clave,l.cuenta,l.cc,l.nit,l.fuente,l.referencia,l.debeBs,l.debeUsd,l.haberBs,l.haberUsd]));
}
function amBloqueo(r,modo='todos'){
 if(!r?.semanal)return 'Cargue el mayor contable para preparar el período.';
 const abierto=r.envios?.find(e=>e.estado==='GENERADO');if(abierto)return 'Confirme en SFL o anule el cargador pendiente '+abierto.asiento+' antes de emitir otro.';
 if(r.semanal.historialVerificado===false)return 'Confirme que el historial de amortizaciones está completo en Opciones del mayor; después pulse Generar.';
 if(r.conciliaciones?.length)return 'Confirme '+r.conciliaciones.length+' asiento(s) ya registrados en Softland. No vuelva a clasificar las partidas.';
 if(!r.cuadre)return 'Actualice el cálculo para comprobar el saldo.';
 if(r.cuadre.diferenciaBs||r.cuadre.diferenciaUsd)return 'El saldo no cuadra con la base contable. Revise el cuadro de comprobación.';
 const pendientes=modo==='mercadeo'?(r.partidas||[]).filter(p=>p.manualMercadeo&&p.pendiente).length:r.pendientes;
 if(pendientes)return 'Resuelva '+pendientes+' partida(s) por revisar. Use el filtro Pendientes.';
 if(amFirma(r,modo)==='[]')return 'No hay diferencia para registrar en este corte. Si desea otra semana, cambie la fecha y pulse Generar.';
 return '';
}
function amEstadoPreparacion(r){
 const estado=$('#amEstadoPreparacion');if(!estado)return;
 const f=$('#amMayor')?.files?.[0],f2=$('#amMayorAmort')?.files?.[0];
 const nuevo=!!(f||f2), abierto=r?.envios?.some(e=>e.estado==='GENERADO'), fecha=$('#amFecha')?.value;
 const bloque=amBloqueo(r);
 const aviso=nuevo?'Archivo seleccionado: '+[f?.name,f2?.name].filter(Boolean).join(' + ')+'. Se incorporará al calcular o generar.':r?.semanal?'Mayor guardado · No necesita volver a cargarlo.':'Primera carga · Seleccione el mayor.';
 const resultado=abierto?bloque:nuevo?'':r?.semanal&&fecha!==r.fecha?' Corte '+fecha+' seleccionado. Pulse Generar para calcular la diferencia.':r?.semanal?(bloque||'Pendiente de registrar: Bs. '+fmt(r.totals.propuestoBs)+' / USD '+fmt(r.totals.propuestoUsd)+'. Pulse Generar para comprobar y descargar.'):'';
 estado.textContent=aviso+' '+resultado;
 const btn=$('#amSflTop');if(btn)btn.textContent=nuevo?'Actualizar mayor y generar SFL':'Generar cargador SFL';
 const ver=$('#amVerEnvio');if(ver)ver.hidden=!abierto;const vc=$('#amVerConciliacion');if(vc)vc.hidden=!r?.conciliaciones?.length;
}
function pintarAmMensual(cat,emp,per){
 const r=S.amortResultado, alcance=r?.semanal?.mayoresDefinitivos?.[per]?'cierre':r?.semanal?'mes':'ejercicio', inicioEjercicio=(Number(per.slice(5))<7?Number(per.slice(0,4))-1:Number(per.slice(0,4)))+'-07';
 $('#amPanel').innerHTML=`<div class="card am-flujo" style="padding:15px"><div class="row am-preparar-titulo"><h3>Generar amortización</h3><button class="btn am-correccion-acceso sm" id="amCorrPreparar" type="button">Corregir líneas importadas</button></div>
 <div class="row am-flujo-cabecera"><label>Período<br><input id="amPeriodo" type="month" value="${esc(per)}"></label><label>Fecha de asiento<br><input id="amFecha" type="date" value="${esc((r?.semanal?r.fecha:amFechaSugerida(per)))}"></label><label>N.º asiento SFL<br><input id="amAsiento" value="${esc(r?.asiento||'')}" placeholder="CG00000000"></label><button class="btn sm" id="amCierreMes" type="button">Cierre al 100%</button><button class="btn pri" id="amSflTop" type="button">Generar cargador SFL</button><button class="btn" id="amProcesar">Calcular diferencia</button></div>
 <div id="amEstadoPreparacion" class="am-flujo-estado" role="status"></div><button id="amVerEnvio" class="btn sm" type="button" hidden>Ver cargador pendiente</button><button id="amVerConciliacion" class="btn sm" type="button" hidden>Confirmar asiento registrado</button><p id="amBaseGuardada" hidden></p>
 <details id="amOpcionesMayor" ${r?.semanal&&r.semanal.historialVerificado!==false?'':'open'}><summary><b>Opciones del mayor / actualizar archivo</b></summary><div class="row am-flujo-cabecera" style="margin-top:12px"><label>Alcance del mayor<br><select id="amAlcance"><option value="ejercicio" ${alcance==='ejercicio'?'selected':''}>Ejercicio completo desde julio</option><option value="mes" ${alcance==='mes'?'selected':''}>Solo mes en curso</option><option value="cierre" ${alcance==='cierre'?'selected':''}>Mayor definitivo del mes</option></select></label><label>Mayor anticipos / combinado<br><input id="amMayor" type="file" accept=".xlsx"></label><label>Mayor amortizaciones (si separado)<br><input id="amMayorAmort" type="file" accept=".xlsx"></label><button class="btn sm" id="amQuitarArchivos" type="button">Quitar archivos</button><button class="btn sm" id="amProximoLunes" type="button">Siguiente lunes</button></div><p class="muted" id="amAlcanceInfo"></p><p class="muted">La cuenta 1.2.1.01.2.006 es opcional durante la semana; incluya ambas cuentas para un mayor definitivo.</p><p><label><input type="checkbox" id="amHistorialConfirmado"> El historial de amortizaciones registradas en Softland está completo (mayor e historial interno).</label></p>
 <details id="amOpcionesAuxiliar"><summary>Auxiliar de apertura (opcional; solo para modo mensual sin histórico)</summary><label>Auxiliar cerrado del mes anterior <input id="amApertura" type="file" accept=".xlsx"></label><p><label><input type="checkbox" id="amAperturaConfirmada"> Confirmo que corresponde a esta casa y al cierre anterior.</label></p><p><label><input type="checkbox" id="amPropuestasRegistradas"> Confirmo que TODAS las cuotas propuestas del auxiliar anterior fueron registradas realmente en SFL (si no, quedan excluidas).</label></p></details></details>${cat.total?'':'<p class="msg info">No hay catálogo maestro cargado: se aplicarán las reglas automáticas y podrá clasificar los documentos nuevos antes de emitir asientos.</p>'}</div><div id="amResultado"></div>`;
 const pintarAlcance=()=>{const cierre=$('#amAlcance').value==='cierre',completo=!cierre&&($('#amAlcance').value==='ejercicio'||per===inicioEjercicio);$('#amAlcanceInfo').textContent=cierre?'Cierre: seleccione el último día del mes y cargue las dos cuentas completas desde SFL, juntas o separadas. Se reemplaza solo este mes, incluyendo ajustes y cargos nuevos, sin duplicar las filas comunes. Los importes reales prevalecen sobre las confirmaciones anteriores del mes.':completo?'Para una nueva carga: mayor acumulado 1.2.1.01.1.006 desde '+inicioEjercicio+' hasta el corte. Saldo inicial cero; no necesita auxiliar anterior.':'Si hay movimientos nuevos, cargue el mayor 1.2.1.01.1.006 acumulado del mes (todas las líneas). Se reutilizará la base guardada del ejercicio.';$('#amOpcionesAuxiliar').style.display=completo?'none':'';};
 const principal=$('#amSflTop'), calcular=$('#amProcesar');
 const vigente=()=>S.emp===emp&&S.amortPeriodo===per&&S.amortTab==='mensual'&&$('#amSflTop')===principal;
 const limpiarArchivos=()=>{for(const id of ['#amMayor','#amMayorAmort','#amApertura']){const x=$(id);if(x)x.value='';}};
 const estado=()=>amEstadoPreparacion(S.amortResultado);
 $('#amCorrPreparar').onclick=()=>abrirCorreccionMayor(emp,per,x=>{S.amortResultado=x;pintarAmResultado(x,S.amortCat||cat,emp);});
 $('#amAlcance').value=alcance;$('#amAlcance').onchange=()=>{pintarAlcance();estado();};pintarAlcance();if(r)amSincronizarCabecera(r);
 $('#amProximoLunes').onclick=()=>{$('#amFecha').value=amFechaSugerida(per);$('#amAsiento').value='';estado();};
 $('#amCierreMes').onclick=()=>{const [y,m]=per.split('-').map(Number);$('#amFecha').value=per+'-'+String(new Date(y,m,0).getDate()).padStart(2,'0');estado();};
 $('#amVerConciliacion').onclick=()=>$('#amConciliaciones')?.scrollIntoView({block:'start',behavior:'smooth'});
 $('#amVerEnvio').onclick=()=>$('#amEnvios')?.scrollIntoView({block:'start',behavior:'smooth'});
 for(const id of ['#amMayor','#amMayorAmort','#amHistorialConfirmado','#amFecha'])$(id).onchange=estado;
 $('#amQuitarArchivos').onclick=()=>{limpiarArchivos();estado();};
 $('#amPeriodo').onchange=async()=>{const p=$('#amPeriodo').value;if(!p)return;S.amortPeriodo=p;S.amortResultado=null;await verAmort();};
 let ocupado=false;
 async function ejecutar(emitir,modo='todos',vista=null){
   if(ocupado||principal.dataset.amDisabled!==undefined||calcular.dataset.amDisabled!==undefined)return;
   const anterior=S.amortResultado, f=$('#amMayor').files?.[0],f2=$('#amMayorAmort').files?.[0],apertura=$('#amApertura').files?.[0],scope=$('#amAlcance').value;
   const cab=amEncabezadoGuardado(), firmaAnterior=amFirma(anterior,modo), aperturaConfirmada=$('#amAperturaConfirmada').checked, propuestasRegistradas=$('#amPropuestasRegistradas').checked;
   if(emitir&&!/^CG[0-9]+$/.test(cab.asiento))return msg('Indique un número de asiento CG válido.','err');
   if(anterior?.envios?.some(e=>e.estado==='GENERADO')){msg(amBloqueo(anterior),'err');$('#amEnvios')?.scrollIntoView({block:'start'});return;}
   if(apertura&&!f)return msg('Seleccione también el mayor contable para importar el auxiliar.','err');
   if(f2&&!f)return msg('Seleccione también el mayor de anticipos.','err');
   if(!f&&scope==='cierre'&&!anterior?.semanal?.mayoresDefinitivos?.[per])return msg('Adjunte los mayores completos para la primera conciliación definitiva del mes.','err');
   if(!f&&!anterior?.semanal)return msg('Seleccione el mayor contable para la primera carga del período.','err');
   if(f&&f.size+(f2?.size||0)>3*1024*1024)return msg('Los mayores juntos deben pesar menos de 3 MB.','err');
   const controles=[...new Set(['#amPeriodo','#amFecha','#amAsiento','#amAlcance','#amMayor','#amMayorAmort','#amApertura','#amHistorialConfirmado','#amAperturaConfirmada','#amPropuestasRegistradas','#amQuitarArchivos','#amProximoLunes','#amCierreMes','#amCorrPreparar','#amSflTop','#amProcesar','#amSfl','#amSflMerc','#amRecalcular','#amCorregirMayor','#amEditarVarias','#amAuxiliar'].map($).filter(Boolean).concat([...($('#amResultado')?.querySelectorAll('button,input,select,textarea')||[])]))];
   const prev=controles.map(x=>!!x.disabled);
   ocupado=true;controles.forEach(x=>x.disabled=true);principal.textContent=f?'Incorporando mayor…':'Comprobando cálculo…';$('#amEstadoPreparacion').textContent='Procesando. Espere un momento…';
   // La previa se pinta solo cuando el procesamiento acaba; restaurar los
   // controles de la cabecera (los resultados tienen su propio estado).
   let recalculado=null, revisado=false;
   const publicar=x=>{recalculado=x;S.amortResultado=x;S.amortPeriodo=x.periodo;amSincronizarCabecera(x);};
   const mostrar=x=>{pintarAmResultado(x,S.amortCat||cat,emp,vista||{});};
   const avisoPrevio=x=>{
     const motivo=amBloqueo(x,modo);
     if(motivo){msg(motivo,'info');return;}
     msg('Cálculo actualizado: revise los importes actualizados (Bs. '+fmt(x.totals.propuestoBs)+' / USD '+fmt(x.totals.propuestoUsd)+') y pulse Generar cargador SFL. No se ha emitido ningún asiento.','info');
   };
   try{
     if(f){
       const input={periodo:per,...cab,mayor:await archivoBase64(f),semanal:true,mayorAmort:f2?await archivoBase64(f2):'',mayorDefinitivo:scope==='cierre',alcanceMayor:scope==='cierre'?'mes':scope,auxiliar:scope!=='ejercicio'&&apertura?await archivoBase64(apertura):'',aperturaConfirmada,propuestasRegistradas};
       if(!vigente())return;
       const x=await call(emp,'amortizarProcesar',input);
       if(!vigente())return;
       publicar(x);limpiarArchivos();if($('#amOpcionesMayor')&&x.semanal?.historialVerificado!==false)$('#amOpcionesMayor').open=false;
       const c=await call(emp,'amortizarCatalogoLeer');if(!vigente())return;S.amortCat=c;
       // Si cambian las líneas o es la primera carga, la nueva previa se debe
       // revisar. No generamos desde una firma anterior al archivo.
       if(!emitir||!anterior?.semanal||firmaAnterior!==amFirma(x,modo)||amBloqueo(x,modo)){
         revisado=true;
         if(emitir)avisoPrevio(x);else msg('Cálculo guardado. '+x.pendientes+' pendientes; '+(x.enEspera||0)+' en espera de Mercadeo.');
         return;
       }
     }else if(!emitir){
       const x=await call(emp,'amortizarRecalcular',per,cab);if(!vigente())return;publicar(x);revisado=true;const c=await call(emp,'amortizarCatalogoLeer');if(!vigente())return;S.amortCat=c;msg('Cálculo guardado. '+x.pendientes+' pendientes; '+(x.enEspera||0)+' en espera de Mercadeo.');return;
     }
     const previa=recalculado||anterior;
     // Recalcula y verifica identidad de las líneas en el servidor dentro
     // de la transacción: sin saltar incidencias ni duplicar cargadores.
     const x=await call(emp,'amortizarGenerarSemana',per,modo,{...cab,firma:amFirma(previa,modo)});
     if(!vigente())return;
     if(x.actualizado){publicar(x.resultado);revisado=true;avisoPrevio(x.resultado);return;}
     amBajarArchivo(x.archivo);S.amortResultado=null;recalculado=null;await verAmort();msg('Cargador guardado. Confirme después del registro en SFL.');
   }catch(e){if(vigente())fallo(e);}
   finally{
     ocupado=false;
     if(vigente()){
       controles.forEach((x,i)=>x.disabled=prev[i]);
       if(recalculado)mostrar(recalculado);
       estado();
       if(!vista&&(revisado||recalculado))$('#amEstadoPreparacion')?.scrollIntoView({block:'nearest'});
     }
   }
 }
 principal.onclick=()=>ejecutar(true);principal.amGenerarModo=modo=>ejecutar(true,modo);
 calcular.onclick=()=>ejecutar(false);calcular.amConVista=vista=>ejecutar(false,'todos',vista);
 if(r)pintarAmResultado(r,cat,emp);
 else {$('#amBaseGuardada').textContent='Primera carga: seleccione el mayor para preparar el período.';$('#amResultado').innerHTML='<div class="card empty" style="margin-top:12px">Cargue el mayor desde julio para reconstruir el ejercicio sin auxiliar anterior. Los procesos antiguos pueden consultarse como referencia. <button class="btn" id="amActualizarGuardado">Actualizar proceso guardado</button></div>';$('#amActualizarGuardado').onclick=async()=>{const b=$('#amActualizarGuardado');b.disabled=true;try{const x=await call(emp,'amortizarRecalcular',per);const c=await call(emp,'amortizarCatalogoLeer');if(!vigente())return;S.amortResultado=x;S.amortCat=c;amSincronizarCabecera(x);pintarAmResultado(x,c,emp);msg('Proceso actualizado con las reglas vigentes.');}catch(e){fallo(e);b.disabled=false;}};}
 estado();
}
function amDescargar(emp,periodo,aux){
 return call(emp,'amortizarExportar',periodo,aux).then(x=>{const a=document.createElement('a');a.href='data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,'+x.base64;a.download=x.nombre;a.click();}).catch(fallo);
}
function pintarAmResultado(r,cat,emp,estado={}){
 const el=$('#amResultado'); if(!el)return;
 const moneda=v=>fmt(Math.abs(Number(v))<0.005?0:v);
 const abierto=!!r.envios?.some(e=>e.estado==='GENERADO');
 const editable=p=>!abierto&&!p.ajusteResidual&&!p.manualMercadeo&&!p.esperaMercadeo&&(!p.traspaso||p.traspaso.estado==='INTERNO');
 const seleccion=new Set((estado.seleccion||[]).filter(k=>r.partidas.some(p=>p.clave===k&&editable(p))));
 let visibles=[],editando=false;
 const fiscalImportes=new Map();
 for(const l of r.lineas||[]){const key=l.clave+'|'+l.cuenta;const total=fiscalImportes.get(key)||[0,0];total[0]+=Number(l.debeBs||0);total[1]+=Number(l.debeUsd||0);fiscalImportes.set(key,total);}
 const detalleFiscal=p=>p.cuentaNoDeducible&&(p.propuestoBs>0||p.propuestoUsd>0)?`<details><summary>Ver 50/50</summary>${[[p.cuenta,'Deducible'],[p.cuentaNoDeducible,'No deducible']].map(([cta,t])=>{const [bs,usd]=fiscalImportes.get(p.clave+'|'+cta)||[0,0];return `<small>${t} · Bs. ${fmt(bs)} / USD ${fmt(usd)}</small>`;}).join('<br>')}</details>`:'';
 const pareja=(bs,usd)=>`<div class="am-moneda"><small>Bs.</small><span>${bs}</span></div><div class="am-moneda"><small>USD</small><span>${usd}</span></div>`;
 // Los resultados históricos de 61.3.18 ya poseen los importes necesarios.
 // Mostrar el aviso al abrir el período, aun sin volver a importar o calcular.
 const cuotasCierre=r.cuotasCierre??(r.semanal?.semana===4?r.partidas.filter(p=>!p.ajusteResidual&&!p.pendiente&&(p.propuestoBs>0||p.propuestoUsd>0)).map(p=>{
   const faltaBs=Math.max(0,p.propuestoBs||0),faltaUsd=Math.max(0,p.propuestoUsd||0),registradoBs=p.amortizadoMesBs||0,registradoUsd=p.amortizadoMesUsd||0;
   return {...p,faltaBs,faltaUsd,registradoBs,registradoUsd,esperadoBs:registradoBs+faltaBs,esperadoUsd:registradoUsd+faltaUsd,estado:registradoBs>0||registradoUsd>0?'REGISTRADA POR MONTO MENOR':registradoBs<0||registradoUsd<0?'REVERSO NETO / CUOTA PENDIENTE':'SIN REGISTRO DE CUOTA'};
 }):[]);
 const clavesCierre=new Set(cuotasCierre.map(p=>p.clave));
 const diferenciasAsientos=r.diferenciasAsientos||[];
 const sumaCierre=k=>cuotasCierre.reduce((n,p)=>n+Number(p[k]||0),0);
 const cuotasAbiertas=r.partidas.filter(p=>!p.ajusteResidual&&!p.pendiente&&(p.propuestoBs>0||p.propuestoUsd>0));
 const confirmados=r.confirmacionesNoVisibles||[];
 const cuentasConfirmadas=(r.cuadre?.cuentas||[]).filter(c=>Math.abs(c.confirmadosBs||0)>.000001||Math.abs(c.confirmadosUsd||0)>.000001);
 const porConciliar=confirmados.length>0||cuentasConfirmadas.length>0||!!(r.cuadre?.total?.confirmadosBs||r.cuadre?.total?.confirmadosUsd);
 const baseVerificable=!!r.cuadre&&!r.cuadre.diferenciaBs&&!r.cuadre.diferenciaUsd&&r.semanal?.historialVerificado!==false&&!r.conciliaciones?.length;
 const sinCuota=r.partidas.filter(p=>{
   if(!p.clasificado||p.tipo!=='GASTO'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.inicio||'')||p.inicio>r.periodo||p.manualMercadeo||p.esperaMercadeo||p.ajusteResidual||p.propuestoBs||p.propuestoUsd||p.traspaso?.estado==='CERRADO')return false;
   const b=Math.round(Number(p.saldoContableBs)*100),u=Math.round(Number(p.saldoContableUsd)*100);
   if(b<=1&&u<=1)return false;
   return p.estado==='SIN CUOTA'||(p.pendiente&&(b>1&&Math.round(Number(p.amortizadoBs||0)*100)<=1||u>1&&Math.round(Number(p.amortizadoUsd||0)*100)<=1));
 });
 const clavesSinCuota=new Set(sinCuota.map(p=>p.clave));
 const pendienteAccion=p=>p.pendiente||clavesSinCuota.has(p.clave)||!!(p.propuestoBs||p.propuestoUsd);
 const fechaDetalle=(v,mes)=>{const f=v||mes||'';return /^\d{4}-\d{2}$/.test(f)?f+' (solo mes)':f||'Sin fecha disponible';};
 const alertaMayor=porConciliar?`<section class="am-control-aviso am-control-amber" role="status"><div class="am-control-texto"><h3>Confirmado en la aplicación · pendiente de conciliar con el mayor</h3><p>Incluido en el saldo contable; la confirmación interna no sustituye el mayor. No es una nueva cuota pendiente: no genere otro cargador por estos importes. Verifique el asiento en Softland y actualice el mayor cuando esté mayorizado.</p></div><div class="am-control-importes"><small>Efecto neto confirmado (créditos − débitos)</small><strong>Bs. ${fmt(-(r.cuadre?.total?.confirmadosBs||0))}</strong><strong>USD ${fmt(-(r.cuadre?.total?.confirmadosUsd||0))}</strong></div>${confirmados.length?`<details><summary>Ver asientos confirmados aún no visibles (${confirmados.length} grupos)</summary>${amTabla(['Asiento','Fecha','Cuenta','Componentes','Monto neto'],confirmados.map(c=>`<tr><td><b>${esc(c.asiento||'Sin correlativo')}</b></td><td>${esc(c.fecha)}</td><td>${esc(c.cuenta)}</td><td>${c.componentes}</td><td>${pareja(fmt(c.bs),fmt(c.usd))}</td></tr>`))}</details>`:cuentasConfirmadas.length?`<details><summary>Ver importe por cuenta</summary>${amTabla(['Cuenta','Monto neto'],cuentasConfirmadas.map(c=>`<tr><td>${esc(c.cuenta)}</td><td>${pareja(fmt(-c.confirmadosBs),fmt(-c.confirmadosUsd))}</td></tr>`))}</details>`:''}</section>`:baseVerificable?'<section class="am-control-aviso am-control-green" role="status"><div class="am-control-texto"><h3>Conciliado con el mayor importado</h3><p>El saldo del auxiliar coincide con la base importada, sin confirmaciones adicionales pendientes de reconocer. Revise por separado las cuotas del corte.</p></div></section>':'<section class="am-control-aviso am-control-amber" role="status"><div class="am-control-texto"><h3>Base contable por verificar</h3><p>Revise el cuadre, historial o coincidencias pendientes; todavía no se puede confirmar la conciliación con el mayor.</p></div></section>';
 const alertaSemana=!cuotasCierre.length&&cuotasAbiertas.length?`<section class="am-control-aviso am-control-red" role="alert"><div class="am-control-texto"><h3>Amortización pendiente del corte</h3><p>${cuotasAbiertas.length} partida(s) con cuota calculada por registrar. Revise las propuestas nuevas; no incluye ajustes residuales.</p><button type="button" class="btn" id="amVerCuotas">Ver cuotas pendientes</button></div><div class="am-control-importes"><small>Por amortizar</small><strong>Bs. ${fmt(cuotasAbiertas.reduce((n,p)=>n+Number(p.propuestoBs||0),0))}</strong><strong>USD ${fmt(cuotasAbiertas.reduce((n,p)=>n+Number(p.propuestoUsd||0),0))}</strong></div></section>`:'';
 const alertaSinCuota=sinCuota.length?`<section class="am-control-aviso am-control-red" role="alert"><div class="am-control-texto"><h3>Alerta crítica · Gastos con saldo y sin cuota calculada (${sinCuota.length})</h3><p>El gasto está clasificado y su inicio de amortización ya se alcanzó, pero no se calcula ninguna cuota. Revise el historial, la base amortizable y los traspasos antes de dar por terminado el cierre. El saldo expuesto no es el monto a registrar.</p><button type="button" class="btn" id="amVerSinCuota">Revisar gastos sin cuota</button></div><div class="am-control-importes"><small>Saldo expuesto · no cuota</small><strong>Bs. ${fmt(sinCuota.reduce((n,p)=>n+Math.max(0,Number(p.saldoContableBs)||0),0))}</strong><strong>USD ${fmt(sinCuota.reduce((n,p)=>n+Math.max(0,Number(p.saldoContableUsd)||0),0))}</strong></div></section>`:'';
 const alertaSinPendientes=baseVerificable&&!cuotasAbiertas.length&&!r.pendientes&&!sinCuota.length&&!r.enEspera?'<section class="am-control-aviso am-control-green" role="status"><div class="am-control-texto"><h3>Sin cuotas calculadas pendientes de registrar</h3><p>Las confirmaciones y ajustes autorizados se revisan por separado.</p></div></section>':'';

 const alertaCierre=cuotasCierre.length?`<section class="am-alerta-cierre" role="alert" aria-label="Amortización incompleta"><div class="am-alerta-encabezado"><div><h3>Amortización incompleta al 100%</h3><p>${cuotasCierre.length} ${cuotasCierre.length===1?'documento tiene':'documentos tienen'} cuotas pendientes de registrar. ${cuotasCierre.some(p=>p.estado==='REGISTRADA POR MONTO MENOR')?'Se reconocieron cuotas parciales del mes; se propone únicamente la diferencia para completar el cierre. ':''}El cuadre del mayor no implica que estén registradas todas las cuotas.</p></div><div class="am-alerta-importes"><small>Falta amortizar</small><strong>Bs. ${fmt(sumaCierre('faltaBs'))}</strong><strong>USD ${fmt(sumaCierre('faltaUsd'))}</strong></div></div>
 <details><summary>Detalle de cuotas pendientes (${cuotasCierre.length})</summary>${amTabla(['Documento / referencia','Cuota prevista al corte','Reconocido en el mes','Pendiente de registrar'],cuotasCierre.map(p=>`<tr><td><b>${esc(p.proveedor||p.clave)}${p.proveedor?' · '+esc(p.clave):''}</b><div class="am-alerta-concepto">${esc(p.referencia)}</div><b class="am-alerta-estado">${esc(p.estado)}${p.manualMercadeo?' · Mercadeo autorizado':''}</b>${diferenciasAsientos.filter(d=>d.clave===p.clave).map(d=>`<div class="muted">Asiento SFL ${esc(d.asiento)} · importe confirmado distinto al mayor</div>`).join('')}</td><td>${pareja(fmt(p.esperadoBs),fmt(p.esperadoUsd))}</td><td>${pareja(fmt(p.registradoBs),fmt(p.registradoUsd))}</td><td class="am-alerta-estado">${pareja(fmt(p.faltaBs),fmt(p.faltaUsd))}</td></tr>`))}</details>
 <div class="am-alerta-pie"><button class="btn" type="button" id="amVerFaltantes">Ver cuotas pendientes</button><span>${r.cuadre?.total?.confirmadosBs||r.cuadre?.total?.confirmadosUsd?'El registro del mes incluye confirmaciones internas aún no reflejadas en el mayor. ':''}Revise la diferencia y genere el cargador pendiente cuando no queden incidencias.</span></div></section>`:'';
 const evidenciaCierre=diferenciasAsientos.length?`<details class="card am-evidencia-cierre" style="padding:15px;margin-bottom:10px"><summary><b>Diferencias entre asientos confirmados y mayor SFL (${diferenciasAsientos.length})</b></summary><p class="muted">Importes diferentes del asiento original. Si la cuota fue completada con otro asiento, esta evidencia histórica no representa una nueva obligación.</p>${amTabla(['Documento','Asiento SFL','Confirmado original','Mayor SFL','Diferencia original'],diferenciasAsientos.map(v=>`<tr><td>${esc(v.clave)}<div class="muted">${esc(v.referencia)}</div></td><td>${esc(v.asiento)}<div class="muted">${esc(v.cuenta)}</div></td><td>${pareja(fmt(v.esperadoBs),fmt(v.esperadoUsd))}</td><td>${pareja(fmt(v.registradoBs),fmt(v.registradoUsd))}</td><td>${pareja(fmt(v.diferenciaBs),fmt(v.diferenciaUsd))}</td></tr>`))}</details>`:'';

 function capturar(){
   const t=$('#amRevisionTabla'), rect=t?.getBoundingClientRect?.(), ref=$('#amRevision')?.getBoundingClientRect?.();
   const filas=[...(t?.querySelectorAll?.('tbody tr[data-am-row]')||[])];
   const cab=t?.querySelector?.('thead')?.getBoundingClientRect?.();
   const i=rect?filas.findIndex(f=>f.getBoundingClientRect().bottom>rect.top+(cab?.height||0)):0;
   const primera=filas[Math.max(0,i)];
   return {filtro:$('#amFiltro').value,busqueda:$('#amBusqueda').value,seleccion:[...seleccion],top:t?.scrollTop||0,left:t?.scrollLeft||0,refTop:ref?.top,pageY:window.scrollY||0,claves:[...filas.slice(Math.max(0,i)),...filas.slice(0,Math.max(0,i)).reverse()].map(f=>f.dataset.amRow),offset:rect&&primera?primera.getBoundingClientRect().top-rect.top:0};
 }
 function restaurar(e){
   if(e.top===undefined)return;
   const t=$('#amRevisionTabla'),rev=$('#amRevision');
   const aplicar=()=>{if($('#amRevisionTabla')!==t||$('#amRevision')!==rev)return;
     if(t){t.scrollTop=e.top;t.scrollLeft=e.left;const rect=t.getBoundingClientRect?.();
       if(rect&&e.claves?.length){const fs=[...t.querySelectorAll('tbody tr[data-am-row]')];const k=e.claves.find(k=>fs.some(f=>f.dataset.amRow===k));const f=fs.find(f=>f.dataset.amRow===k);if(f)t.scrollTop+=f.getBoundingClientRect().top-rect.top-e.offset;}
     }
     const rect=rev?.getBoundingClientRect?.();
     window.scrollTo?.(0,rect&&Number.isFinite(e.refTop)?(window.scrollY||0)+rect.top-e.refTop:e.pageY||0);
   };
   if(typeof requestAnimationFrame==='function')requestAnimationFrame(aplicar);else aplicar();
 }
 function actualizarSeleccion(){
   const elegibles=visibles.filter(editable), n=elegibles.filter(p=>seleccion.has(p.clave)).length;
   const todo=$('#amSeleccionTodas');if(todo){todo.checked=!!elegibles.length&&n===elegibles.length;todo.indeterminate=n>0&&n<elegibles.length;todo.disabled=!elegibles.length;}
   $('#amSeleccionInfo').textContent=seleccion.size+' seleccionadas'+(seleccion.size>n?' · '+(seleccion.size-n)+' fuera del filtro':'');
   $('#amEditarVarias').disabled=!seleccion.size||editando;
   $('#amEditarVarias').textContent='Editar seleccionadas ('+seleccion.size+')';
   $('#amLimpiarSeleccion').disabled=!seleccion.size||editando;
 }

 el.innerHTML=`${alertaSinCuota}${alertaCierre}${alertaSemana}${alertaMayor}${alertaSinPendientes}${r.semanal?`<div class="card" style="padding:15px;margin-bottom:10px"><h3>Control semanal · S${r.semanal.semana} · ${r.semanal.semana*25}% acumulado</h3><p class="muted">${esc(r.semanal.origen)} · Fecha de registro: ${esc(r.fecha)}. Nómina, BEE y alimentación: 100%. Mercadeo: monto manual independiente del 25% semanal. Solo se genera la diferencia pendiente.</p>${r.semanal.historialVerificado===false?'<p class="msg info"><b>Cálculo preliminar.</b> Puede revisar y descargar el auxiliar. Para emitir SFL, marque el historial completo en Opciones del mayor y pulse Generar. No necesita volver a cargar el mayor.</p>':''}</div>`:''}${amKpis([['Documentos',r.partidas.length],['Clasificados',r.clasificados],['Nuevos automáticos',r.automaticos||0],['Cruces',r.cruces?.length||0],['Traspasos por revisar',r.partidas.filter(p=>p.traspaso?.estado==='PENDIENTE').length],['Pendientes de acción',r.partidas.filter(pendienteAccion).length],['Incidencias por resolver',r.pendientes],...(['Bs.','USD'].flatMap(mon=>{const ps=r.partidas.filter(p=>p.ajusteResidual&&(p.ajusteResidual.moneda||'Bs.')===mon);return ps.length?[['Ajustes '+mon+' autorizados',fmt(ps.reduce((n,p)=>n+(p.ajusteResidual.autorizado?p.ajusteResidual.monto:0),0))]]:[]})),['Espera Mercadeo',r.enEspera||0],[r.semanal?.historialVerificado===false?'Diferencia estimada Bs.':'Por registrar Bs.',fmt(r.totals.propuestoBs)],[r.semanal?.historialVerificado===false?'Diferencia estimada USD':'Por registrar USD',fmt(r.totals.propuestoUsd)],...(r.semanal?[['Reconocido mes Bs.',fmt(r.partidas.reduce((s,p)=>s+p.amortizadoMesBs,0))],['Reconocido mes USD',fmt(r.partidas.reduce((s,p)=>s+p.amortizadoMesUsd,0))]]:[])])}
 ${r.semanal?.mayoresDefinitivos?.[r.periodo]?(()=>{const c=r.semanal.mayoresDefinitivos[r.periodo];return `<div class="card" style="padding:15px;margin-bottom:10px"><h3>Mayor definitivo · ${esc(c.fecha)}</h3><p class="muted">${c.filas} líneas importadas · ${c.duplicadas} líneas comunes omitidas · ${c.nuevas} líneas nuevas o modificadas · ${c.retiradas} líneas anteriores sustituidas. Los ${c.envios.length} cargadores previamente confirmados del mes se conservan en el historial, pero no se vuelven a sumar al mayor.</p>${amTabla(['Cuenta','Débitos','Créditos'],c.cuentas.map(v=>`<tr><td>${esc(v.cuenta)}</td><td>${pareja(fmt(v.debBs),fmt(v.debUsd))}</td><td>${pareja(fmt(v.creBs),fmt(v.creUsd))}</td></tr>`))}</div>`;})():''}
 ${evidenciaCierre}
 ${r.cuadre?`<div class="card" style="padding:15px;margin-bottom:10px"><h3>Cuadre contable al corte</h3><p class="muted">Saldo contable = base importada + asientos confirmados no incluidos (ya descontados, no volver a registrar). Los importes reconocidos del mes incluyen ambas fuentes. Las cuotas propuestas solo afectan el saldo proyectado.${r.semanal?.historialVerificado===false?' Base preliminar: falta verificar el historial.':''}</p>${amTabla(['Cuenta','Mayor / base','Confirmado en app (efecto en saldo)','Saldo contable','Por registrar','Proyectado'],[...r.cuadre.cuentas,{cuenta:'TOTAL',...r.cuadre.total}].map(c=>`<tr><td><b>${esc(c.cuenta)}</b></td>${['mayor','confirmados','contable','propuesto','proyectado'].map(k=>`<td>${pareja(fmt(c[k+'Bs']),fmt(c[k+'Usd']))}</td>`).join('')}</tr>`))}<p class="muted">Diferencia partidas vs. base: Bs. ${fmt(r.cuadre.diferenciaBs)} · USD ${fmt(r.cuadre.diferenciaUsd)}. Totales calculados antes del redondeo de cada partida.</p></div>`:'<div class="msg info">Este proceso fue calculado con la versión anterior. Pulse Recalcular para ver el saldo contable y el proyectado por separado.</div>'}
 ${r.versionReclasificacionCargo!==61324?'<div class="msg info">Pulse Recalcular sin cargar otro mayor para aplicar la corrección de cargos reclasificados entre las cuentas 121.</div>':''}
 ${r.versionAlertas!==61323?'<p class="muted">Para ver las fechas exactas disponibles del cargo y el detalle por asiento confirmado, pulse Recalcular sin volver a cargar el mayor.</p>':''}
 ${r.reglaInicioVersion===6003&&r.formatoAuxiliar!==6004?'<div class="msg info">Pulse Recalcular para descargar el nuevo auxiliar con resumen y detalle separado por moneda.</div>':''}
 ${r.reglaInicioVersion!==6003?'<div class="msg info">Pulse Recalcular para aplicar la nueva regla: los gastos diferidos comienzan después del mes de origen del cargo. Revise los casos cuyo período coincide con el origen.</div>':''}
 ${r.warnings.length?`<div class="msg info">${r.warnings.map(esc).join('<br>')}</div>`:''}
 ${r.versionConciliacionSfl!==61322?'<p class="msg info">Pulse Recalcular para verificar las coincidencias entre el historial interno y Softland.</p>':''}
 ${r.conciliaciones?.length?`<div class="card" id="amConciliaciones" style="padding:15px;margin-bottom:10px"><h3>Conciliar asientos registrados en Softland</h3><p class="muted">Coincidencia por documento, concepto y los cuatro importes del debe/haber. Ya descontados una sola vez. Confirme el vínculo del asiento completo, sin editar las partidas ni emitir otro ajuste.</p>${amTabla(['Interno','Registrado SFL','Cuenta','Componentes','Bs.','USD','Acción'],r.conciliaciones.map((x,i)=>`<tr><td>${esc(x.interno)}</td><td><b>${esc(x.sfl)}</b><br><small>${esc(x.fechaSfl)}</small></td><td>${esc(x.cuenta)}${(x.traslados||[]).map(t=>`<div class="muted">Ajuste ${esc(t.clave)} · Bs. ${fmt(t.bs)} · SFL: ${esc(t.a)} (interno: ${esc(t.de)})</div>`).join('')}</td><td>${x.documentos}</td><td>${fmt(x.bs)}</td><td>${fmt(x.usd)}</td><td><button class="btn pri" data-am-conciliar="${i}" ${abierto?'disabled':''}>Confirmar coincidencia</button></td></tr>`))}</div>`:''}
  ${(r.conciliacionesReconocidas||[]).some(c=>c.traslados?.length)?`<div class="card" style="padding:15px;margin-bottom:10px"><h3>Ajustes residuales reconocidos en SFL</h3>${(r.conciliacionesReconocidas||[]).flatMap(c=>(c.traslados||[]).map(t=>`<p>${esc(c.sfl)} · ${esc(t.clave)} · Bs. ${fmt(t.bs)} · Cuenta real: ${esc(t.a)} (cargador original: ${esc(t.de)}). No se requiere repetir el ajuste.</p>`)).join('')}</div>`:''}
 ${r.envios?.length?`<div class="card" id="amEnvios" style="padding:15px;margin-bottom:10px"><h3>Cargadores y confirmaciones</h3>${amTabla(['Período / Semana','Fecha','Asiento','Bs.','USD','Estado','Correo','Acciones'],r.envios.map(e=>`<tr><td>${esc(e.periodo)} / S${e.semana}${e.modo==='mercadeo'?' · Mercadeo':''}</td><td>${esc(e.fecha)}</td><td>${esc(e.asiento)}${(e.conciliaciones_sfl||[]).map(c=>`<div class="muted">SFL: ${esc(c.sfl)} · ${esc(c.cuenta)}</div>`).join('')}</td><td>${fmt(e.totals.bs)}</td><td>${fmt(e.totals.usd)}</td><td>${esc(e.estado)}</td><td>${e.enviado_en?'Enviado':e.correo_error?'Error de envío':e.correo_id?'En cola':e.estado==='GENERADO'?'Programado':'—'}</td><td><button class="btn" data-am-down="${e.id}">Descargar</button> ${e.estado==='GENERADO'?`<button class="btn pri" data-am-confirm="${e.id}">Confirmar SFL</button> <button class="btn" data-am-cancel="${e.id}">Anular</button>`:''}</td></tr>`))}</div>`:''}
 <div class="card am-revision" id="amRevision" style="padding:12px"><div class="row am-revision-toolbar" style="gap:8px;flex-wrap:wrap;align-items:center"><h3 style="margin:0">Revisión · ${esc(r.periodo)}</h3><select id="amFiltro"><option value="pendientes">Pendientes (revisión y registro)</option><option value="espera">Mercadeo (manual)</option><option value="todos">Todos</option><option value="propuestos">Con cuota o ajuste</option><option value="cuotasCierre">Cuotas pendientes de cierre</option><option value="cuotasAbiertas">Cuotas pendientes del corte</option><option value="sinCuota">Gastos con saldo / sin cuota</option><option value="residuales">Ajustes residuales Bs. / USD</option><option value="nuevos">Sin clasificación</option><option value="automaticos">Clasificación automática</option><option value="cruces">Con cruces</option><option value="traspasos">Traspasos</option></select><input id="amBusqueda" placeholder="NIT, referencia, documento"><button class="btn" id="amRecalcular">Recalcular</button><button class="btn am-correccion-acceso" id="amCorregirMayor" type="button">Corregir líneas importadas</button><button class="btn" id="amAuxiliar" ${!r.cuadre||(r.versionMercadeo!==612||r.versionTraspasos!==613)||r.reglaInicioVersion!==6003||r.formatoAuxiliar!==6004?'disabled':''}>Auxiliar Excel</button><button class="btn pri" id="amSfl" ${r.conciliaciones?.length||r.versionResidualBs!==6139||!r.semanal||r.semanal.historialVerificado===false||(r.versionMercadeo!==612||r.versionTraspasos!==613)||r.reglaInicioVersion!==6003||!r.cuadre||r.cuadre.diferenciaBs||r.cuadre.diferenciaUsd||r.pendientes||!r.lineas.length||r.envios?.some(e=>e.estado==='GENERADO')?'disabled':''}>${r.semanal?'Generar cargador SFL':'Cargador SFL'}</button>${r.partidas.some(p=>p.manualMercadeo)?`<button class="btn" id="amSflMerc" ${r.conciliaciones?.length||!r.semanal||r.semanal.historialVerificado===false||(r.versionMercadeo!==612||r.versionTraspasos!==613)||!r.cuadre||r.cuadre.diferenciaBs||r.cuadre.diferenciaUsd||r.partidas.some(p=>p.manualMercadeo&&p.pendiente)||!r.partidas.some(p=>p.manualMercadeo&&(p.propuestoBs||p.propuestoUsd))||r.envios?.some(e=>e.estado==='GENERADO')?'disabled':''}>Cargador solo Mercadeo</button>`:''}</div>
 <p class="muted">Marque varias partidas para editarlas y recalcular una sola vez, o pulse Editar para revisar una. Los ajustes de saldo, Mercadeo y traspasos se revisan individualmente. Los cruces conservan los movimientos del mayor; los criterios y asientos están disponibles en el detalle. ${r.pendientes?'El cargador general exige resolver las incidencias. Mercadeo tiene su propio cargador.':''} ${r.enEspera?'Las partidas en espera de Mercadeo no generan cuota ni bloquean las demás amortizaciones.':''}</p>
 ${r.cruces?.length?`<details style="margin:12px 0"><summary>Detalle de cruces (${r.cruces.length})</summary>${amTabla(['Desde','Hacia','Regla','Bs.','USD','Asientos'],r.cruces.map(c=>`<tr><td>${esc(c.desde)}</td><td>${esc(c.hacia)}</td><td>${esc(c.regla)}</td><td class="num">${fmt(c.bs)}</td><td class="num">${fmt(c.usd)}</td><td>${esc(c.asientos.join(', '))}</td></tr>`))}</details>`:''}
 ${(r.versionMercadeo!==612||r.versionTraspasos!==613)?'<p class="msg info">Pulse Recalcular para actualizar las reglas y el control de traspasos.</p>':''} ${r.versionResidualBs!==6139||r.versionResidualUsd!==61313?'<p class="msg info">Pulse Recalcular para detectar ajustes residuales en bolívares y dólares.</p>':''}<div class="am-selection-bar"><span id="amSeleccionInfo" aria-live="polite"></span><button class="btn pri sm" id="amEditarVarias" disabled>Editar seleccionadas (0)</button><button class="btn sm" id="amLimpiarSeleccion" disabled>Limpiar selección</button><span class="muted am-selection-hint">La casilla del encabezado selecciona las partidas editables del filtro.</span></div><div id="amEdicion"></div><div id="amPartidas"></div></div>`;
 function tabla(){
 const filtro=$('#amFiltro').value, term=$('#amBusqueda').value.toUpperCase();const rows=r.partidas.filter(p=>(filtro==='todos'||filtro==='pendientes'&&pendienteAccion(p)||filtro==='espera'&&(p.manualMercadeo||p.esperaMercadeo)||filtro==='propuestos'&&(p.propuestoBs||p.propuestoUsd)||filtro==='cuotasCierre'&&clavesCierre.has(p.clave)||filtro==='cuotasAbiertas'&&cuotasAbiertas.includes(p)||filtro==='sinCuota'&&clavesSinCuota.has(p.clave)||filtro==='residuales'&&p.ajusteResidual||filtro==='nuevos'&&!p.clasificado||filtro==='automaticos'&&p.clasificado&&!p.esperaMercadeo&&!p.pendiente&&p.origen!=='Catálogo aprobado'||filtro==='cruces'&&p.cruces?.length||filtro==='traspasos'&&p.traspaso)&&[p.clave,p.nit,p.proveedor,p.referencia,p.cuenta,p.cuentaNoDeducible].join(' ').toUpperCase().includes(term));
 visibles=rows;
 const box=$('#amRevisionTabla'),top=box?.scrollTop||0,left=box?.scrollLeft||0;
 $('#amPartidas').innerHTML=`<div class="tw am-revision-table" id="amRevisionTabla"><table><colgroup><col class="am-col-accion"><col class="am-col-documento"><col class="am-col-cuenta"><col class="am-col-monto"><col class="am-col-monto"><col class="am-col-monto"><col class="am-col-estado"></colgroup><thead><tr><th class="am-accion"><label class="am-check"><input type="checkbox" id="amSeleccionTodas" aria-label="Seleccionar todas las partidas editables visibles"> Acción</label></th><th>Documento / referencia</th><th>Tipo / cuenta / CC</th><th>Saldo contable</th><th>Cuota / ajuste</th><th>Proyectado</th><th>Estado</th></tr></thead><tbody>${rows.length?rows.map(p=>`<tr data-am-row="${esc(p.clave)}" class="${seleccion.has(p.clave)?'am-selected':''}"><td class="am-accion"><div class="am-row-actions">${editable(p)?`<input type="checkbox" data-am-select="${r.partidas.indexOf(p)}" aria-label="Seleccionar ${esc(p.clave)}" ${seleccion.has(p.clave)?'checked':''}>`:''}<button class="btn sm" data-am-edit="${r.partidas.indexOf(p)}" ${abierto&&(!p.traspaso||p.traspaso.estado==='INTERNO')&&!p.ajusteResidual?'disabled':''}>${p.traspaso&&p.traspaso.estado!=='INTERNO'?'Ver traspaso':p.ajusteResidual?((p.ajusteResidual.autorizado?'Ver ajuste ':'Ajustar saldo ')+(p.ajusteResidual.moneda||'Bs.')):p.manualMercadeo||p.esperaMercadeo?'Monto manual':'Editar'}</button></div></td><td><b>${esc(p.clave)}</b><div class="muted">${esc(p.proveedor||p.nit)}</div><div class="muted am-fechas-origen">Primer movimiento: ${esc(fechaDetalle(p.fechaPrimerMovimiento,p.fecha))} · Primer débito 121.1.006: ${esc(fechaDetalle(p.fechaOrigenCargo,p.mesOrigen))}</div><div class="am-referencia">${esc(p.referencia)}</div></td><td><span class="am-tipo">${esc(p.tipo||'Sin clasificar')}</span><br><b>${esc(p.cuenta||'—')}</b>${p.cuentaNoDeducible?` <small>50% ded.</small><br><b>${esc(p.cuentaNoDeducible)}</b> <small>50% no ded.</small>`:''}<br><small>${esc(p.cc||'—')}</small>${p.distribucion?.length?`<details><summary>Ver reparto</summary>${p.distribucion.map(x=>`<small>${esc(x.cc)} · ${Number(x.pct).toLocaleString('es-VE',{maximumFractionDigits:4})}%</small>`).join('<br>')}</details>`:''}</td><td>${pareja(r.cuadre?moneda(p.saldoContableBs):'—',r.cuadre?moneda(p.saldoContableUsd):'—')}</td><td>${pareja(fmt(p.propuestoBs),fmt(p.propuestoUsd))}${detalleFiscal(p)}</td><td>${pareja(moneda(r.cuadre?p.saldoProyectadoBs:p.saldoBs),moneda(r.cuadre?p.saldoProyectadoUsd:p.saldoUsd))}</td><td><span class="pill ${clavesSinCuota.has(p.clave)||cuotasAbiertas.includes(p)?'p-red':p.pendiente||p.esperaMercadeo?'p-amber':'p-green'}">${esc(clavesSinCuota.has(p.clave)?'SIN CUOTA · REVISIÓN CRÍTICA':p.estado)}</span>${clavesCierre.has(p.clave)?'<div class="am-alerta-estado">Cuota pendiente de cierre</div>':''}<div class="am-origen">${esc(p.origen||'')}${p.cruces?.length?' · '+p.cruces.length+' cruces':''}</div><div class="am-motivo">${esc(p.motivo)}${clavesSinCuota.has(p.clave)?`<p>Inicio ${esc(p.inicio)} · ${p.meses||0} meses. Revisar base amortizable y traspasos.</p>`: ''}</div></td></tr>`).join(''):'<tr><td colspan="7" class="empty">Sin coincidencias en esta vista.</td></tr>'}</tbody></table></div>`;
 $('#amPartidas').querySelectorAll('[data-am-edit]').forEach(b=>b.onclick=()=>editar(r.partidas[Number(b.dataset.amEdit)]));
 $('#amPartidas').querySelectorAll('[data-am-select]').forEach(b=>b.onchange=()=>{const p=r.partidas[Number(b.dataset.amSelect)];if(!p||!editable(p))return;if(b.checked)seleccion.add(p.clave);else seleccion.delete(p.clave);b.closest?.('tr')?.classList.toggle('am-selected',b.checked);actualizarSeleccion();});
 $('#amSeleccionTodas').onchange=()=>{const marcar=$('#amSeleccionTodas').checked;for(const p of visibles.filter(editable)){if(marcar)seleccion.add(p.clave);else seleccion.delete(p.clave);}tabla();};
 const t=$('#amRevisionTabla');if(t){t.scrollTop=top;t.scrollLeft=left;}actualizarSeleccion();
 }
 function bloquearEditor(si){
   editando=si;$('#amPartidas').style.display=si?'none':'';
   for(const b of ['#amFiltro','#amBusqueda','#amRecalcular','#amCorregirMayor','#amCorrPreparar','#amAuxiliar','#amSfl','#amSflTop','#amSflMerc','#amProcesar']){
     const x=$(b);if(!x)continue;
     if(si){x.dataset.amDisabled=x.disabled?'1':'0';x.disabled=true;}else if(x.dataset.amDisabled!==undefined){x.disabled=x.dataset.amDisabled==='1';delete x.dataset.amDisabled;}
   }
   actualizarSeleccion();
 }
 function editarVarias(ps){
   if(!ps.length||editando||ps.some(p=>!editable(p)))return;
   const vista=capturar(), d=$('#amEdicion'), centros=[...new Set(['00.00.000.00',...(cat.centros||[])])], perfiles=cat.detallePerfiles||[], codigos=new Set([...centros,...(cat.perfiles||[])]);
   const opts=(cc)=>{const opt=x=>`<option value="${esc(x)}" ${x===cc?'selected':''}>${esc(x==='HC_TOTAL'?'HC_TOTAL · todos los colaboradores':x==='HC_SIN_LOG'?'HC_SIN_LOG · sin Logística':x)}${perfiles.some(y=>y.codigo===x&&!y.valida)?' (revisar)':''}</option>`;return `<option value="" ${codigos.has(cc)?'':'selected'}>${esc(cc&&!codigos.has(cc)?'No configurado: '+cc:'Seleccione')}</option><optgroup label="Distribuciones de ${esc(emp)}">${(cat.perfiles||[]).map(opt).join('')}</optgroup><optgroup label="Centros de costo">${centros.map(opt).join('')}</optgroup>`;};
   const fiscalCasa=['FEBECA','BEVAL','SILLACA','PRISMA'].includes(emp);
   const fiscalFebeca=emp==='FEBECA',pasajeDed='7.1.3.43.1.003',pasajeND='7.1.3.43.1.998';
   const id=(campo,i)=>'ame'+campo+(i?'_'+i:'');
   const campo=(k,i)=>$('#'+id(k,i));
   d.innerHTML=`<section class="am-editor"><div class="am-editor-title"><div><h3>Editar ${ps.length===1?'1 partida':ps.length+' partidas'}</h3><p class="muted">Cada documento conserva su propia clasificación. Revise los datos y confirme una sola vez.</p></div></div><datalist id="amPlan">${(cat.plan||[]).map(x=>`<option value="${esc(x.cuenta)}">${esc(x.descripcion)}</option>`).join('')}</datalist>${ps.length>1?`<div class="am-bulk-common"><label>Centro / perfil común (opcional)<select id="amCcComun">${opts('')}</select></label><button class="btn sm" id="amAplicarCc">Aplicar a las ${ps.length}</button><small class="muted">Solo cambia el centro si pulsas Aplicar.</small></div>`:''}<div class="am-editor-list">${ps.map((p,i)=>`<article class="am-edit-item"><div class="am-edit-heading"><div><b>${esc(p.clave)}</b> · ${esc(p.proveedor||p.nit)}<div>${esc(p.referencia)}</div></div><div class="am-edit-saldo">${pareja(moneda(r.cuadre?p.saldoContableBs:p.saldoBs),moneda(r.cuadre?p.saldoContableUsd:p.saldoUsd))}</div></div><div class="am-edit-fields"><label>Tipo<select id="${id('Tipo',i)}"><option value="">Seleccione</option>${cat.tipos.map(x=>`<option ${x===p.tipo?'selected':''}>${esc(x)}</option>`).join('')}</select></label><label><span id="${id('CuentaLabel',i)}">${p.cuentaNoDeducible?'Cuenta deducible (50%)':'Cuenta destino'}</span><input id="${id('Cuenta',i)}" list="amPlan" value="${esc(p.cuenta)}"></label><label>Centro / perfil<select id="${id('Cc',i)}">${opts(p.cc)}</select></label><label>Contrapartida<select id="${id('Contra',i)}"><option value="">Seleccione</option>${['1.2.1.01.1.006','1.2.1.01.2.006'].map(x=>`<option ${p.contrapartida===x?'selected':''}>${x}</option>`).join('')}</select></label><label>Inicio<input id="${id('Inicio',i)}" type="month" value="${esc(p.inicioSugerido||p.inicio)}"></label><label>Meses<input id="${id('Meses',i)}" type="number" min="1" max="120" value="${p.meses||''}"></label></div>${fiscalCasa?`<div class="am-fiscal"><label class="am-check"><input type="checkbox" id="${id('Fiscal',i)}" ${p.cuentaNoDeducible?'checked':''}> Boletos al exterior · 50% deducible / 50% no deducible</label><div id="${id('FiscalCampos',i)}" ${p.cuentaNoDeducible?'':'hidden'}><label>Cuenta no deducible (50%)<input id="${id('NoDed',i)}" list="amPlan" value="${esc(p.cuentaNoDeducible||'')}" placeholder="Seleccione del plan contable"></label><small class="muted">El sistema conserva una sola partida y reparte cada cuota en ambas monedas, con el mismo centro o perfil.</small></div></div>`:''}${p.revisionInicio?`<label class="am-check am-confirm"><input type="checkbox" id="${id('Plazo',i)}"> Confirmo el inicio y plazo (origen ${esc(p.mesOrigen)}, inicio anterior ${esc(p.inicio)}).</label>`:''}${p.motivo?.includes('confirmar si los cargos adicionales')?`<label class="am-check am-confirm"><input type="checkbox" id="${id('Cruce',i)}"> Confirmo que los cargos vinculados corresponden al mismo documento y deben conservarse.</label>`:''}<div id="${id('Distribucion',i)}" class="am-distribucion"></div></article>`).join('')}</div><div class="am-editor-footer"><div id="amEdicionError" role="alert"></div><button class="btn pri" id="ameGuardar">${ps.length===1?'Guardar y recalcular':'Guardar '+ps.length+' y recalcular'}</button><button class="btn" id="ameCancelar">Cancelar</button></div></section>`;
   const preview=i=>{const cc=campo('Cc',i).value,perf=perfiles.find(x=>x.codigo===cc);campo('Distribucion',i).innerHTML=perf?`<details><summary>Reparto · ${esc(perf.codigo)}${perf.valida?'':' (revisar)'}</summary>${perf.valida?'':'<p class="muted">'+esc(perf.motivo)+'</p>'}${amTabla(['Centro de costo','Porcentaje'],perf.filas.map(x=>`<tr><td>${esc(x.cc)}</td><td>${Number(x.pct).toLocaleString('es-VE',{maximumFractionDigits:4})}%</td></tr>`))}</details>`:cc?'<small>Centro de costo directo · 100%</small>':'<small>Seleccione un centro o perfil existente.</small>';};
   ps.forEach((p,i)=>{
     campo('Cc',i).onchange=()=>preview(i);preview(i);
     const chk=campo('Fiscal',i);if(chk){
       const cuenta=campo('Cuenta',i),nd=campo('NoDed',i);
       let cuentaAnterior=cuenta.value;
       const actualizar=()=>{campo('FiscalCampos',i).hidden=!chk.checked;campo('CuentaLabel',i).textContent=chk.checked?'Cuenta deducible (50%)':'Cuenta destino';if(fiscalFebeca){cuenta.readOnly=nd.readOnly=!!chk.checked;if(chk.checked){cuenta.value=pasajeDed;nd.value=pasajeND;}}};
       chk.onchange=()=>{if(chk.checked){cuentaAnterior=cuenta.value;campo('Tipo',i).value='GASTO';}else if(fiscalFebeca)cuenta.value=cuentaAnterior===pasajeDed?'':cuentaAnterior;actualizar();};
       campo('Tipo',i).onchange=()=>{if(campo('Tipo',i).value!=='GASTO'&&chk.checked){chk.checked=false;chk.onchange();}};
       actualizar();
     }
   });
   if(ps.length>1)$('#amAplicarCc').onclick=()=>{const cc=$('#amCcComun').value;if(!cc)return;ps.forEach((p,i)=>{campo('Cc',i).value=cc;preview(i);});};
   bloquearEditor(true);
   $('#ameCancelar').onclick=()=>{d.innerHTML='';bloquearEditor(false);restaurar(vista);};
   $('#ameGuardar').onclick=async()=>{const b=$('#ameGuardar'),cancel=$('#ameCancelar'),error=$('#amEdicionError');b.disabled=true;cancel.disabled=true;error.textContent='';try{
     const fs=ps.map((p,i)=>({clave:p.clave,tipo:campo('Tipo',i).value,cuenta:campo('Cuenta',i).value,...(campo('Fiscal',i)?{cuentaNoDeducible:campo('Fiscal',i).checked?campo('NoDed',i).value:''}:{}),cc:campo('Cc',i).value,contrapartida:campo('Contra',i).value,inicio:campo('Inicio',i).value,meses:Number(campo('Meses',i).value),confirmarPlazo:campo('Plazo',i)?.checked===true,confirmarCruce:campo('Cruce',i)?.checked===true}));
     for(let i=0;i<fs.length;i++)if(campo('Fiscal',i)?.checked&&!fs[i].cuentaNoDeducible?.trim())throw new Error(ps[i].clave+': seleccione la cuenta no deducible.');
     const x=await call(emp,'amortizarGuardarClasificacion',r.periodo,fs);
     if(S.emp!==emp||S.amortPeriodo!==r.periodo||S.amortTab!=='mensual')return;
     S.amortResultado=x;bloquearEditor(false);ps.forEach(p=>seleccion.delete(p.clave));msg(ps.length+' '+(ps.length===1?'clasificación guardada':'clasificaciones guardadas')+' · período recalculado.');
     pintarAmResultado(x,cat,emp,{...vista,seleccion:[...seleccion]});
   }catch(e){error.textContent=e?.message||String(e);b.disabled=false;cancel.disabled=false;}};
   d.scrollIntoView({block:'start'});
 }
 function editarMercadeo(p){
 const d=$('#amEdicion'),vista=capturar();
 if(!p.manualMercadeo||!r.semanal||(r.versionMercadeo!==612||r.versionTraspasos!==613)){d.innerHTML='<div class="msg info">Recalcule el período semanal para habilitar el monto manual de Mercadeo.</div>';return;}
 const perfiles=(cat.detallePerfiles||[]).filter(x=>x.valida&&!x.filas?.some(y=>y.cc==='00.00.000.00')).map(x=>x.codigo);
 const centros=[...new Set([...(cat.centros||[]),...perfiles])].filter(x=>x!=='00.00.000.00');
 const opt=centros.map(x=>`<option value="${esc(x)}" ${x===p.cc?'selected':''}>${esc(x)}</option>`).join('');
 const registradoBs=Math.max(0,p.amortizadoMesBs),registradoUsd=Math.max(0,p.amortizadoMesUsd);
 d.innerHTML=`<div class="card" style="padding:15px;margin:8px 0"><h3>Mercadeo · monto autorizado del mes</h3><b>${esc(p.clave)} · ${esc(p.referencia)}</b><p class="muted">Cuenta 7.1.3.19.1.012 / 1.2.1.01.2.006. Escriba el monto TOTAL autorizado del mes según unidades vendidas (no el adicional). No aplica el 25% semanal ni un plazo fijo.</p>${amKpis([['Saldo disponible Bs.',moneda(p.saldoContableBs)],['Saldo disponible USD',moneda(p.saldoContableUsd)],['Registrado este mes Bs.',fmt(registradoBs)],['Registrado este mes USD',fmt(registradoUsd)]])}<div class="row" style="gap:10px;align-items:end;flex-wrap:wrap"><label>Total autorizado Bs.<br><input id="ammBs" type="number" min="${registradoBs}" step="0.01" value="${Math.max(registradoBs,p.autorizadoMercadeoBs||0)}"></label><label>Total autorizado USD<br><input id="ammUsd" type="number" min="${registradoUsd}" step="0.01" value="${Math.max(registradoUsd,p.autorizadoMercadeoUsd||0)}"></label><label>Centro / perfil<br><select id="ammCc"><option value="">Seleccione</option>${opt}</select></label></div><label style="display:block;margin:10px 0">Soporte / unidades vendidas<br><textarea id="ammNota" maxlength="2000" rows="2" style="width:100%" placeholder="Ej. 120 unidades vendidas · soporte de Mercadeo">${esc(p.notaMercadeo||'')}</textarea></label><div id="ammDif" class="msg info"></div><button class="btn pri" id="ammGuardar">Guardar monto y recalcular</button> <button class="btn" id="ammCancelar">Cancelar</button></div>`;
 const dif=()=>{$('#ammDif').textContent='Por registrar: Bs. '+fmt(Math.max(0,Number($('#ammBs').value)-registradoBs))+' / USD '+fmt(Math.max(0,Number($('#ammUsd').value)-registradoUsd));};
 $('#ammBs').oninput=dif;$('#ammUsd').oninput=dif;dif();
 $('#ammCancelar').onclick=()=>d.innerHTML='';
 $('#ammGuardar').onclick=async()=>{const b=$('#ammGuardar');b.disabled=true;try{const f={clave:p.clave,bs:$('#ammBs').value,usd:$('#ammUsd').value,cc:$('#ammCc').value,nota:$('#ammNota').value};const x=await call(emp,'amortizarMercadeoGuardar',r.periodo,f);if(S.emp!==emp||S.amortPeriodo!==r.periodo||S.amortTab!=='mensual')return;S.amortResultado=x;msg('Monto autorizado guardado. Revise la diferencia de Mercadeo antes de generar.');pintarAmResultado(x,cat,emp,{...vista,filtro:'espera',busqueda:''});}catch(e){fallo(e);b.disabled=false;}};
 d.scrollIntoView({block:'nearest'});
 }
 function editarResidual(p){
 const d=$('#amEdicion'),aj=p.ajusteResidual,vista=capturar();
 const abierto=r.envios?.some(e=>e.estado==='GENERADO');
 const usd=aj.moneda==='USD',negativo=!usd||aj.saldo<0,origen=aj.cuentaOrigen||'1.2.1.01.2.006',mon=usd?'USD':'Bs.';
 const fila=(cta,cc,debe,haber)=>`<tr><td>${esc(cta)}</td><td>${esc(cc)}</td><td class="num">${fmt(usd?0:debe)}</td><td class="num">${fmt(usd?0:haber)}</td><td class="num">${fmt(usd?debe:0)}</td><td class="num">${fmt(usd?haber:0)}</td></tr>`;
 d.innerHTML=`<div class="card" style="padding:15px;margin:8px 0"><h3>Ajuste residual en ${usd?'dólares · diferencia en cambio':'bolívares'}</h3><b>${esc(p.clave)} · ${esc(p.referencia)}</b><p class="muted">${usd?'Los bolívares están conciliados. Este asiento ajusta únicamente la diferencia en USD contra 6.1.1.12.1.001.':'El USD está conciliado. Este ajuste corrige únicamente el exceso de amortización en Bs.'} No es una cuota semanal y no modifica el plazo ni la clasificación del documento.</p>${amKpis([['Saldo contable Bs.',moneda(p.saldoContableBs)],['Saldo contable USD',moneda(p.saldoContableUsd)],['Ajuste '+mon,fmt(aj.monto)],['Saldo proyectado '+mon,moneda(usd?p.saldoContableUsd-aj.saldo:p.saldoContableBs+aj.monto)]])}${amTabla(['Cuenta','Centro / perfil','Débito Bs.','Crédito Bs.','Débito USD','Crédito USD'],negativo?[fila(origen,'00.00.000.00',aj.monto,0),fila(aj.cuenta,aj.cc,0,aj.monto)]:[fila(aj.cuenta,aj.cc,aj.monto,0),fila(origen,'00.00.000.00',0,aj.monto)])}<p class="muted">Se conserva el centro o reparto configurado del documento. Confirme que corresponde a este ajuste.</p>${aj.bloqueo?`<p class="msg info">${esc(aj.bloqueo)}</p>`:''}${aj.autorizado?`<p><b>Autorizado:</b> ${esc(aj.usuario)} · ${esc(aj.nota)}</p><button class="btn" id="amrRetirar" ${abierto?'disabled':''}>Retirar autorización</button>`:`<label style="display:block;margin:12px 0">Observación / soporte <textarea id="amrNota" maxlength="1000" rows="2" style="width:100%" placeholder="Indique la causa o soporte de la diferencia"></textarea></label>${aj.cuentaEnPlan?'':`<label style="display:block;margin:8px 0"><input type="checkbox" id="amrPlan"> Confirmo que ${esc(aj.cuenta)} existe en SFL. Incorporar al plan local de ${esc(emp)} (no crea la cuenta en SFL).</label>`}<label style="display:block;margin:8px 0"><input type="checkbox" id="amrConfirmar"> Confirmo el ajuste, la cuenta y el centro de costo.</label><button class="btn pri" id="amrGuardar" ${abierto||aj.bloqueo?'disabled':''}>Autorizar y recalcular</button>`} <button class="btn" id="amrCancelar">Cerrar</button></div>`;
 $('#amrCancelar').onclick=()=>d.innerHTML='';
 const guardar=async(b,retirar)=>{b.disabled=true;try{
 const x=await call(emp,'amortizarAjusteResidualGuardar',r.periodo,{clave:p.clave,huella:aj.huella,retirar,nota:$('#amrNota')?.value||'',confirmar:$('#amrConfirmar')?.checked===true,confirmarPlan:$('#amrPlan')?.checked===true});
 if(S.emp!==emp||S.amortPeriodo!==r.periodo||S.amortTab!=='mensual')return;
 S.amortResultado=x;msg(retirar?'Autorización retirada.':'Ajuste autorizado. Revise y genere el cargador general cuando no queden otras incidencias.');pintarAmResultado(x,cat,emp,{...vista,filtro:'residuales',busqueda:''});
 }catch(e){fallo(e);b.disabled=false;}};
 if($('#amrGuardar'))$('#amrGuardar').onclick=()=>guardar($('#amrGuardar'),false);
 if($('#amrRetirar'))$('#amrRetirar').onclick=()=>guardar($('#amrRetirar'),true);
 d.scrollIntoView({block:'nearest'});
 }
 function editar(p){
 if(editando||!p)return;
 if(p.traspaso?.estado==='PENDIENTE'||p.traspaso?.estado==='CERRADO'){const d=$('#amEdicion');d.innerHTML='<div class="msg info">'+esc(p.traspaso.motivo)+' Revise los asientos en SFL y vuelva a cargar el mayor corregido si corresponde. No se debe modificar el saldo mediante una regla de gasto.</div>';return;}
 if(p.ajusteResidual)return editarResidual(p);
 if(p.manualMercadeo||p.esperaMercadeo)return editarMercadeo(p);
 return editarVarias([p]);
 }
 $('#amFiltro').value=estado.filtro||(r.partidas.some(pendienteAccion)?'pendientes':r.enEspera?'espera':'todos');$('#amBusqueda').value=estado.busqueda||'';$('#amFiltro').onchange=tabla;$('#amBusqueda').oninput=tabla;$('#amEditarVarias').onclick=()=>editarVarias(r.partidas.filter(p=>seleccion.has(p.clave)&&editable(p)));$('#amLimpiarSeleccion').onclick=()=>{seleccion.clear();tabla();};tabla();restaurar(estado);
 const verFiltro=(f)=>{$('#amFiltro').value=f;$('#amBusqueda').value='';seleccion.clear();tabla();$('#amRevision').scrollIntoView({block:'start',behavior:'smooth'});};
 if(cuotasCierre.length)$('#amVerFaltantes').onclick=()=>verFiltro('cuotasCierre');
 if(!cuotasCierre.length&&cuotasAbiertas.length)$('#amVerCuotas').onclick=()=>verFiltro('cuotasAbiertas');
 if(sinCuota.length)$('#amVerSinCuota').onclick=()=>verFiltro('sinCuota');
 $('#amAuxiliar').onclick=()=>amDescargar(emp,r.periodo,true);
 $('#amBaseGuardada').textContent=r.semanal?'Mayor guardado · No necesita volver a cargarlo. Seleccione archivo solo si hay movimientos nuevos.':'Proceso histórico · Cargue el mayor para iniciar el control semanal.';
 const general=$('#amSfl'),principal=$('#amSflTop');
 // El botón principal recalcula incluso cuando la previa (p. ej. S3 ya
 // registrada) no tiene líneas. La emisión sigue restringida en el servidor.
 principal.disabled=abierto;
 amEstadoPreparacion(r);
 const generar=modo=>principal.amGenerarModo?principal.amGenerarModo(modo):undefined;

 el.querySelectorAll('[data-am-conciliar]').forEach(b=>b.onclick=async()=>{const x=r.conciliaciones[Number(b.dataset.amConciliar)];if(!x||editando)return;if(!confirm('¿Confirma que '+x.interno+' y '+x.sfl+' son el mismo asiento contabilizado? Se reconocerán las cuentas reales en Softland; no se modifica el histórico ni se genera un nuevo asiento.'))return;b.disabled=true;try{const res=await call(emp,'amortizarConciliarSfl',r.periodo,{huella:x.huella,confirmar:true});if(S.emp!==emp||S.amortPeriodo!==r.periodo||S.amortTab!=='mensual')return;S.amortResultado=res;msg('Conciliación guardada. Se reconoció el crédito una sola vez.');pintarAmResultado(res,cat,emp);}catch(e){fallo(e);b.disabled=false;}});
 $('#amSfl').onclick=()=>generar('todos');if($('#amSflMerc'))$('#amSflMerc').onclick=()=>generar('mercadeo');
 el.querySelectorAll('[data-am-down]').forEach(b=>b.onclick=async()=>{try{amBajarArchivo(await call(emp,'amortizarDescargarSemana',Number(b.dataset.amDown)));}catch(e){fallo(e);}});
 const cambiar=async(b,id,estado)=>{if(!confirm(estado==='CONFIRMADO'?'¿Confirma que este asiento y sus importes ya están registrados en Softland?':'¿Confirma que el asiento NO está registrado en Softland, o fue reversado completamente?'))return;b.disabled=true;try{await call(emp,'amortizarConfirmarSemana',Number(id),estado);S.amortResultado=null;await verAmort();msg('Historial actualizado.');}catch(e){fallo(e);b.disabled=false;}};
 el.querySelectorAll('[data-am-confirm]').forEach(b=>b.onclick=()=>cambiar(b,b.dataset.amConfirm,'CONFIRMADO'));el.querySelectorAll('[data-am-cancel]').forEach(b=>b.onclick=()=>cambiar(b,b.dataset.amCancel,'ANULADO'));
 if($('#amCorregirMayor'))$('#amCorregirMayor').onclick=()=>{if(editando)return;const vista=capturar();return abrirCorreccionMayor(emp,r.periodo,x=>{S.amortResultado=x;pintarAmResultado(x,cat,emp,{...vista,seleccion:[]});});};
 $('#amRecalcular').onclick=()=>$('#amProcesar').amConVista?.(capturar());

}
// Corrección de datos importados: selección granular, no asiento ni reverso.
async function abrirCorreccionMayor(emp,per,alGuardar){
 const vigente=()=>S.emp===emp&&S.amortPeriodo===per&&S.amortTab==='mensual';
 modal('<h3>Corregir líneas importadas</h3><p>Consultando el mayor acumulado guardado…</p><div class="acts"><button class="btn" id="amCorrCerrar">Cerrar</button></div>');
 $('#amCorrCerrar').onclick=cerrar;
 let data;try{data=await call(emp,'amortizarMayorCorreccionLeer',per);}catch(e){
   if(!vigente()||$('#modalBg').style.display!=='flex')return;
   modal('<h3>Corregir líneas importadas · '+esc(emp)+' · '+esc(per)+'</h3><div class="msg err" role="alert">'+esc(e.message||String(e))+'</div><div class="acts"><button class="btn" id="amCorrCerrar">Cerrar</button></div>');
   $('#amCorrCerrar').onclick=cerrar;return;
 }
 if(!vigente()||$('#modalBg').style.display!=='flex')return;
 const elegidas=new Set(), net=(v,m)=>Number(v['deb'+m]||0)-Number(v['cre'+m]||0);
 modal(`<section class="am-corr"><h3>Corregir líneas importadas · ${esc(emp)} · ${esc(per)}</h3><p>Base acumulada desde ${esc(data.desde)} hasta ${esc(data.fecha)}. Usa <b>Editar monto</b> si Contabilidad cambió el importe en el diario de Softland. Marca las casillas solo para excluir líneas importadas por error. No se genera asiento ni reverso en SFL.</p><div id="amCorrEdicion" hidden></div><div id="amCorrListado"><div class="am-corr-controls"><label>Buscar asiento, fuente, NIT o referencia<input id="amCorrBuscar" placeholder="Escriba para filtrar"></label><label>Cuenta<select id="amCorrCuenta"><option value="">Ambas cuentas</option><option>1.2.1.01.1.006</option><option>1.2.1.01.2.006</option></select></label><label>Período de origen<select id="amCorrMes"><option value="">Todo el ejercicio</option>${[...new Set(data.movimientos.map(v=>v.periodo))].sort().map(p=>`<option>${esc(p)}</option>`).join('')}</select></label></div><p id="amCorrConteo" class="muted"></p><div id="amCorrTabla"></div><div id="amCorrResumen" class="am-corr-resumen"></div><label class="am-corr-motivo">Motivo de la corrección<textarea id="amCorrMotivo" maxlength="500" rows="2" placeholder="Ej. dos líneas de contabilidad corporativa importadas por error"></textarea></label><label class="am-check"><input type="checkbox" id="amCorrConfirmar"> Confirmo que las líneas seleccionadas fueron importadas por error. Las excluiré solo del mayor de esta aplicación.</label><p class="muted">Use el archivo correcto en las próximas cargas para no volver a incluirlas. Se conserva el catálogo y se registra la corrección en Bitácora.</p><div id="amCorrError" class="msg err" style="display:none"></div><div class="acts"><button class="btn" id="amCorrCancelar">Cancelar</button><button class="btn pri" id="amCorrGuardar" disabled>Excluir y recalcular</button></div></div></section>`);
 function resumen(){
   const filas=data.movimientos.filter(v=>elegidas.has(v.i));
   $('#amCorrConteo').textContent=elegidas.size+' líneas seleccionadas (incluye selección fuera del filtro)';
   $('#amCorrResumen').innerHTML=amTabla(['Cuenta','Saldo antes Bs. / USD','Neto a excluir Bs. / USD','Saldo después Bs. / USD'],data.cuentas.map(c=>{const vs=filas.filter(v=>v.cuenta===c.cuenta),b=vs.reduce((n,v)=>n+net(v,'Bs'),0),u=vs.reduce((n,v)=>n+net(v,'Usd'),0);return `<tr><td><b>${esc(c.cuenta)}</b></td><td class="num">${fmt(c.bs)}<br>${fmt(c.usd)}</td><td class="num">${fmt(b)}<br>${fmt(u)}</td><td class="num"><b>${fmt(c.bs-b)}<br>${fmt(c.usd-u)}</b></td></tr>`;}));
   $('#amCorrGuardar').disabled=!elegidas.size||elegidas.size>50||!$('#amCorrConfirmar').checked||$('#amCorrMotivo').value.trim().length<8;
 }
 function mostrar(){
   const term=$('#amCorrBuscar').value.trim().toUpperCase(),cuenta=$('#amCorrCuenta').value,mes=$('#amCorrMes').value;
   const rows=data.movimientos.filter(v=>(!cuenta||v.cuenta===cuenta)&&(!mes||v.periodo===mes)&&[v.asiento,v.fuente,v.nit,v.ref,v.fecha].join(' ').toUpperCase().includes(term));
   $('#amCorrTabla').innerHTML=amTabla(['','Fecha / asiento / cuenta','Fuente / NIT / referencia','Débito Bs. / USD','Crédito Bs. / USD','Acción'],rows.map(v=>`<tr><td><input type="checkbox" aria-label="Seleccionar línea ${v.i+1}" data-am-corr="${v.i}" ${elegidas.has(v.i)?'checked':''} ${v.bloqueo?'disabled':''}></td><td><b>${esc(v.asiento||'Sin asiento')}</b><br>${esc(v.fecha)}<br>${esc(v.cuenta)}</td><td><b>${esc(v.fuente)} · ${esc(v.nit)}</b><br>${esc(v.ref)}${v.bloqueo?`<div class="muted">🔒 ${esc(v.bloqueo)}</div>`:''}</td><td class="num">${fmt(v.debBs)}<br>${fmt(v.debUsd)}</td><td class="num">${fmt(v.creBs)}<br>${fmt(v.creUsd)}</td><td>${v.ladoEdicion&&!v.bloqueo?`<button class="btn sm am-corr-editar" data-am-corr-edit="${v.i}">Editar monto</button>`:''}</td></tr>`));
   $('#amCorrTabla').querySelectorAll('[data-am-corr-edit]').forEach(b=>b.onclick=()=>editarMonto(data.movimientos.find(v=>v.i===Number(b.dataset.amCorrEdit))));
   $('#amCorrTabla').querySelectorAll('[data-am-corr]').forEach(b=>b.onchange=()=>{const i=Number(b.dataset.amCorr);if(b.checked)elegidas.add(i);else elegidas.delete(i);$('#amCorrConfirmar').checked=false;resumen();});resumen();
 }
 function editarMonto(v){
   if(!v||v.bloqueo||!v.ladoEdicion)return;
   const lado=v.ladoEdicion,esDebito=lado==='deb',nombre=esDebito?'Débito':'Crédito',bs=Number(v[lado+'Bs']),usd=Number(v[lado+'Usd']);
   const d=$('#amCorrEdicion');$('#amCorrListado').hidden=true;d.hidden=false;
   d.innerHTML=`<div class="am-corr-edicion card"><h3>Editar monto · ${nombre}</h3><b>${esc(v.asiento)} · ${esc(v.cuenta)}</b><p class="muted">${esc(v.fecha)} · ${esc(v.fuente)} · ${esc(v.nit)}<br>${esc(v.ref)}</p>
   <div class="am-corr-edicion-grid"><div><label>Importe anterior Bs.</label><b>${esc(String(bs))}</b></div><div><label>Importe anterior USD</label><b>${esc(String(usd))}</b></div><label>Nuevo importe Bs.<input id="amCorrNuevoBs" type="number" min="0" step="any" value="${esc(String(bs))}"></label><label>Nuevo importe USD<input id="amCorrNuevoUsd" type="number" min="0" step="any" value="${esc(String(usd))}"></label></div>
   <p id="amCorrImpacto" class="muted" aria-live="polite"></p><p class="muted">Escribe los importes del diario ya corregido en Softland, sin separadores de miles. Se conserva la línea original, su documento y los demás movimientos.</p>
   <div id="amCorrEditError" class="msg err" style="display:none" role="alert"></div><div class="acts"><button class="btn" id="amCorrEditCancelar">Volver</button><button class="btn pri" id="amCorrEditGuardar" disabled>Guardar monto y recalcular</button></div></div>`;
   const inputBs=$('#amCorrNuevoBs'),inputUsd=$('#amCorrNuevoUsd'),guardar=$('#amCorrEditGuardar'),cancelar=$('#amCorrEditCancelar'),err=$('#amCorrEditError');
   const valido=(s,anterior)=>/^\d+(?:\.\d+)?$/.test(s)&&Number.isFinite(Number(s))&&(Number(s)===anterior||/^\d+(?:\.\d{1,4})?$/.test(s)&&Number.isSafeInteger(Math.round(Number(s)*10000)));
   function vista(){
     const b=inputBs.value,u=inputUsd.value,B=Number(b),U=Number(u),ok=valido(b,bs)&&valido(u,usd)&&(B!==0||U!==0)&&(B!==bs||U!==usd);
     guardar.disabled=!ok;
     $('#amCorrImpacto').textContent=ok?'Cambio del saldo: Bs. '+fmt((B-bs)*(esDebito?1:-1))+' / USD '+fmt((U-usd)*(esDebito?1:-1)):'Indica los dos nuevos importes (hasta cuatro decimales; al menos uno distinto de cero).';
   }
   inputBs.oninput=inputUsd.oninput=vista;
   cancelar.onclick=()=>{d.hidden=true;d.innerHTML='';$('#amCorrListado').hidden=false;};
   guardar.onclick=async()=>{
     if(!vigente()||guardar.disabled)return;guardar.disabled=cancelar.disabled=inputBs.disabled=inputUsd.disabled=true;err.style.display='none';
     try{
       const x=await call(emp,'amortizarMayorCorregir',per,{huella:data.huella,edicion:{i:v.i,bs:inputBs.value,usd:inputUsd.value},confirmar:true});
       if(!vigente())return;cerrar();msg('Monto actualizado. Saldo corregido: Bs. '+fmt(x.correccion.despues.bs)+' / USD '+fmt(x.correccion.despues.usd)+'. Sin generar asiento.');alGuardar(x);
     }catch(e){err.textContent=e.message||String(e);err.style.display='';cancelar.disabled=inputBs.disabled=inputUsd.disabled=false;vista();}
   };vista();inputBs.focus?.();
 }
 $('#amCorrBuscar').oninput=mostrar;$('#amCorrCuenta').onchange=mostrar;$('#amCorrMes').onchange=mostrar;$('#amCorrMotivo').oninput=resumen;$('#amCorrConfirmar').onchange=resumen;
 $('#amCorrCancelar').onclick=cerrar;
 $('#amCorrGuardar').onclick=async()=>{if(!vigente())return;const b=$('#amCorrGuardar'),c=$('#amCorrCancelar'),err=$('#amCorrError');b.disabled=true;c.disabled=true;err.style.display='none';try{
   const x=await call(emp,'amortizarMayorCorregir',per,{huella:data.huella,indices:[...elegidas],motivo:$('#amCorrMotivo').value,confirmar:$('#amCorrConfirmar').checked});
   if(!vigente())return;cerrar();msg(x.correccion.excluidas+' líneas excluidas del mayor importado. Saldo corregido: Bs. '+fmt(x.correccion.despues.bs)+' / USD '+fmt(x.correccion.despues.usd)+'. Sin generar asiento.');alGuardar(x);
 }catch(e){err.textContent=e.message||String(e);err.style.display='';c.disabled=false;resumen();}};
 mostrar();
}
function pintarAmHistorial(hist,emp){
 $('#amPanel').innerHTML=`<div class="card" style="padding:15px"><h3>Historial de períodos</h3>${amTabla(['Período','Actualizado por','Fecha','Estado','Acciones'],hist.map((x,i)=>`<tr><td>${esc(x.periodo)}</td><td>${esc(x.actualizado_por)}</td><td>${esc(fechaHora(x.actualizado_en))}</td><td>${['6000','5917'].includes(String(x.version))?'Procesado':'Versión anterior · reprocesar'}</td><td><button class="btn" data-am-hist="${i}">Abrir</button> ${['6000','5917'].includes(String(x.version))?`<button class="btn" data-am-hist-aux="${i}">Auxiliar</button>`:''}</td></tr>`))}</div>`;
 $('#amPanel').querySelectorAll('[data-am-hist]').forEach(b=>b.onclick=()=>{S.amortPeriodo=hist[Number(b.dataset.amHist)].periodo;S.amortResultado=null;S.amortTab='mensual';verAmort();});
 $('#amPanel').querySelectorAll('[data-am-hist-aux]').forEach(b=>b.onclick=()=>amDescargar(emp,hist[Number(b.dataset.amHistAux)].periodo,true));
}

async function verRecup() {
  const v = $('#v-recup');
  if (S.unidad !== 'MAYOREO') { v.innerHTML = '<div class="card"><h2>Recuperaciones</h2><p>Pendiente de definir el proceso de recuperación de esta unidad.</p></div>'; return; }
  if (!S.emps.some(e => e.empresa === 'PRISMA' && e.conta)) { v.innerHTML = '<div class="card empty">Esta sección es para Contabilidad de PRISMA.</div>'; return; }
  RC.d = await call('PRISMA', 'recupDatos', RC.per || ''); RC.per = RC.d.per;
  pintarRecup();
}
const servUsados = () => Object.entries(RC.serv).map(([casa, x]) => ({ casa, venta: x.venta || '', baseVes: x.baseVes || '' }));
function tablaServ(p) {
  return `<div class="tw" style="margin-top:8px"><table><thead><tr><th>Casa</th><th class="num">Venta $</th><th class="num">%</th><th class="num">Prestado $</th><th class="num">Base Bs</th><th class="num">%</th><th class="num">Admin. Bs</th><th class="num">Tasa BCV</th><th class="num">Admin. $</th></tr></thead><tbody>
    ${(p.calc || []).map(c => `<tr><td>${tag(c.casa)}</td><td class="num">${fmt(c.venta)}</td><td class="num">${fmt(c.pctPrestado, 2)}</td><td class="num"><b>${fmt(c.prestadoUsd)}</b></td><td class="num">${fmt(c.baseVes)}${!c.hayRecup && !c.baseVes ? ' <span class="pill p-amber">sin recuperación</span>' : ''}</td><td class="num">${fmt(c.pctAdmin, 2)}</td><td class="num">${fmt(c.adminVes)}</td><td class="num">${fmt(c.bcv, 4)}</td><td class="num"><b>${fmt(c.adminUsd)}</b></td></tr>`).join('')}
    </tbody></table></div>`;
}
function tablaPrevia(p, tipo) {
  if (!p) return '';
  const ok = x => x.cuadra ? '<span class="pill p-green">cuadra</span>' : '<span class="pill p-red">no cuadra</span>';
  const det = (ls, signo) => `<details><summary class="muted">por cuenta</summary>${ls.map(c => `<div class="muted" style="white-space:nowrap">${esc(c.cuenta)} · $ ${fmt(c.usd)}</div>`).join('')}</details>`;
  const bloqueado = !p.complemento && p.yaGenerado && p.yaGenerado.length;
  return `${p.complemento ? '<div class="msg info"><b>Complemento:</b> solo los ajustes y gastos puntuales, con referencia «AJUSTE …».</div>' : ''}${bloqueado ? `<div class="msg err">Ya se generó en ${esc(RC.per)}: ${p.yaGenerado.map(esc).join(', ')}. Para rehacerla, anule esos cargadores en SFL y márquelos en Cargadores SFL.</div>` : ''}
    ${p.avisos.length ? `<div class="msg info">${p.avisos.map(esc).join('<br>')}</div>` : ''}
    <div class="tw"><table><thead><tr><th>Dónde</th><th>Apartado</th><th>Referencia</th><th class="num">Líneas</th><th class="num">Total $</th><th class="num">Total Bs</th><th></th><th>Cuentas</th></tr></thead><tbody>
    ${p.prisma.map(x => `<tr><td>${tag('PRISMA')}</td><td>Por cobrar a ${esc(x.casa)}</td><td>${esc(x.ref)}</td><td class="num">${x.lineas}</td><td class="num">${fmt(x.usd)}</td><td class="num">${fmt(x.ves)}</td><td>${ok(x)}</td><td>${det(x.porCuenta)}</td></tr>`).join('')}
    ${p.casas.flatMap(c => c.aps.map(x => `<tr><td>${tag(c.casa)}</td><td>${esc(x.codigo)}</td><td>${esc(x.ref)}</td><td class="num">${x.lineas}</td><td class="num">${fmt(x.usd)}</td><td class="num">${fmt(x.ves)}</td><td>${ok(x)}</td><td>${det(x.porCuenta)}</td></tr>`)).join('')}
    </tbody></table></div>
    <div class="row" style="margin-top:10px"><span style="flex:1"></span><button class="btn pri" data-rgen="${tipo}" ${bloqueado ? 'disabled' : ''}>${p.complemento ? 'Generar complemento' : 'Generar cargadores'}</button></div>`;
}
function pintarRecup() {
  const d = RC.d, P = d.params, v = $('#v-recup');
  const meses = mesesAtras(d.perActual, 6);
  const pts = RC.puntuales;
  v.innerHTML = `<div class="sec"><h2>${tag('PRISMA')} Recuperación de gastos a las casas</h2>
    <p class="muted">PRISMA recupera los gastos de la oficina 01 y cada casa los registra como apartado. Se generan a la vez el cargador de PRISMA y el de cada casa; luego cada casa libera lo suyo cuando PRISMA facture.</p>
    <div class="row"><label class="muted">Mes</label><select id="rcMes">${meses.map(m => `<option ${m === RC.per ? 'selected' : ''}>${m}</option>`).join('')}</select>
      <span class="muted">Casas: ${P.casas.map(c => esc(c.codigo) + ' ' + Math.round((P.pct[c.codigo] || 0) * 100) + ' %').join(' · ')} · cuentas separadas en las casas: ${esc(P.separadas.join(', '))} · resto a ${esc(P.resto)} <a href="#" id="rcCfg">(cambiar)</a></span></div></div>

    <div class="card sec"><h3>1. Recuperación de gastos reales · ${esc(RC.per)}</h3>
      ${notaComp('REAL')}
      <p class="muted">Elija el archivo de facturación vinculado (Excel). Su navegador lee solo la hoja «DATOS OF.01», toma el mes ${esc(d.mesDato)} y los TIPO ${esc(P.tipos.join(', '))}, y envía las sumas por cuenta y centro de costo.</p>
      <div class="row"><input type="file" id="rcArch" accept=".xlsx,.xlsm"><span id="rcInfo" class="${RC.filas ? '' : 'muted'}">${RC.filas ? '<b>Data cargada:</b> ' + esc(RC.info) : 'Aún no ha elegido el archivo.'}</span></div>
      <h4 style="margin:14px 0 6px">Gastos puntuales <span class="muted" style="font-weight:400">(ej. IMPROFUEGO: un cargo solo a una casa; va como otro apartado en esa casa. Escriba el monto en $, en Bs o en ambos: el que falte se calcula a tasa BCV)</span></h4>
      <div class="tw"><table><thead><tr><th>Casa</th><th>Descripción</th><th>Cuenta</th><th>Centro de costo</th><th class="num">Monto $</th><th class="num">Monto Bs</th><th></th></tr></thead><tbody>
      ${pts.map((x, i) => `<tr data-pi="${i}"><td><select data-pk="casa">${P.casas.map(c => `<option ${c.codigo === x.casa ? 'selected' : ''}>${esc(c.codigo)}</option>`).join('')}</select></td>
        <td><input data-pk="desc" value="${esc(x.desc)}" placeholder="IMPROFUEGO SIST.CONTRA INCENDIO"></td><td><input data-pk="cuenta" value="${esc(x.cuenta)}" placeholder="7.1.3.11.1.900"></td>
        <td><input data-pk="cc" value="${esc(x.cc)}" placeholder="01.01.089.01"></td><td class="num"><input class="monto" data-pk="usd" inputmode="decimal" value="${x.usd ? fmtIn(x.usd) : ''}"></td><td class="num"><input class="monto" data-pk="ves" inputmode="decimal" value="${x.ves ? fmtIn(x.ves) : ''}" placeholder="a tasa BCV"></td><td><button class="btn sm danger" data-pdel="${i}">Quitar</button></td></tr>`).join('') || '<tr><td colspan="7" class="empty">Sin gastos puntuales.</td></tr>'}
      </tbody></table></div>
      <div class="row" style="margin-top:8px"><button class="btn sm" id="rcAddP">+ Agregar gasto puntual</button></div>
      ${tablaAjustes('REAL')}
      <div class="row" style="margin-top:8px"><span style="flex:1"></span><button class="btn" id="rcPrevReal">Ver cálculo</button></div>
      <div id="rcPrevR">${tablaPrevia(RC.prev.REAL, 'REAL')}</div></div>

    <div class="card sec"><h3>2. Recuperación de estimados · ${esc(RC.per)}</h3>
      ${notaComp('EST')}
      <p class="muted">Sale del apartado de ${esc(RC.per)} de PRISMA que ya está en la herramienta (gastos de centros 01, sin ${esc(P.excluirEst.join(', '))}), repartido según los porcentajes. Genérelo cuando el apartado del mes de PRISMA esté listo. No hay que subir nada.</p>
      ${tablaAjustes('EST')}
      <div class="row" style="margin-top:8px"><span style="flex:1"></span><button class="btn" id="rcPrevEst">Ver cálculo</button></div>
      <div id="rcPrevE">${tablaPrevia(RC.prev.EST, 'EST')}</div></div>

    <div class="card sec"><h3>3. Servicios de PRISMA a las casas · ${esc(RC.per)}</h3>
      <p class="muted"><b>Servicio prestado</b> = venta del mes en $ × el % de cada casa. <b>Servicio administrativo</b> = ${fmt(P.servAdminPct * 100, 2)} % de la recuperación real en Bs (la ya generada en ${esc(RC.per)}), dividido entre la tasa BCV de cierre de la casa. Van a ${esc(P.ctaServPrest)} y ${esc(P.ctaServAdmin)} contra ${esc(P.servContra)}, centro ${esc(P.servCC)}${P.pServCobrar ? `; en PRISMA, ${esc(P.pServCobrar)} (RIF de la casa) contra ${esc(P.pServCtaAdmin)} y ${esc(P.pServCtaPrest)}` : ''}. Genérelo después de la recuperación real.</p>
      <div class="tw"><table><thead><tr><th>Casa</th><th class="num">Venta del mes $</th><th class="num">% prestado</th><th class="num">Base admin. Bs <span class="muted">(vacío = la recuperación generada)</span></th></tr></thead><tbody>
      ${P.casas.map(c => { const x = RC.serv[c.codigo] || {}; return `<tr data-sv="${esc(c.codigo)}"><td>${tag(c.codigo)}</td><td class="num"><input class="monto" data-sk="venta" inputmode="decimal" value="${x.venta ? fmtIn(x.venta) : ''}" placeholder="0.00"></td>
        <td class="num">${fmt((P.servPrestPct[c.codigo] || 0) * 100, 2)} %</td><td class="num"><input class="monto" data-sk="baseVes" inputmode="decimal" value="${x.baseVes ? fmtIn(x.baseVes) : ''}" placeholder="automático"></td></tr>`; }).join('')}
      </tbody></table></div>
      <div class="row" style="margin-top:8px"><span style="flex:1"></span><button class="btn" id="rcPrevServ">Ver cálculo</button></div>
      <div id="rcPrevS">${RC.prev.SERV ? tablaServ(RC.prev.SERV) + tablaPrevia(RC.prev.SERV, 'SERV') : ''}</div></div>

    <div class="card sec"><h3>Generado en ${esc(RC.per)}</h3>
      <div class="tw"><table><thead><tr><th>Casa</th><th>ID</th><th>Apartado</th><th>Referencia</th><th class="num">$</th><th>Estado</th><th>Cargador</th></tr></thead><tbody>
      ${d.generados.map(g => `<tr><td>${tag(g.casa)}</td><td>${esc(g.id)}</td><td>${esc(g.codigo)}</td><td>${esc(g.ref)}</td><td class="num">${fmt(g.usd)}</td><td>${esc(g.estado)}${g.anulado ? ' <span class="pill p-red">anulado en SFL</span>' : ''}</td><td class="links">${g.asientoId ? descarga({ id: g.asientoId, numero: g.asiento }) : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Nada generado en este mes.</td></tr>'}
      </tbody></table></div></div>`;
  $('#rcMes').onchange = e => { RC.per = e.target.value; RC.filas = null; RC.info = ''; RC.prev = {}; RC.serv = {}; RC.ajustes = { REAL: [], EST: [] }; verRecup().catch(fallo); };
  $('#rcCfg').onclick = ev => { ev.preventDefault(); S.emp = 'PRISMA'; ir('cfg'); };
  $('#rcArch').onchange = e => { const f = e.target.files[0]; if (f) leerDataRecup(f).catch(fallo); };
  $('#rcAddP').onclick = () => { RC.puntuales.push({ casa: P.casas[0] ? P.casas[0].codigo : '', desc: '', cuenta: '', cc: '', usd: '', ves: '' }); pintarRecup(); };
  v.querySelectorAll('[data-pdel]').forEach(b => b.onclick = () => { RC.puntuales.splice(+b.dataset.pdel, 1); RC.prev.REAL = null; pintarRecup(); });
  v.querySelectorAll('[data-pi] [data-pk]').forEach(i => i.onchange = () => { const x = RC.puntuales[+i.closest('[data-pi]').dataset.pi], k = i.dataset.pk; x[k] = k === 'usd' || k === 'ves' ? (i.value.trim() === '' ? '' : parseNum(i.value)) : i.value.trim().toUpperCase(); RC.prev.REAL = null; $('#rcPrevR').innerHTML = ''; });
  v.querySelectorAll('[data-aadd]').forEach(b => b.onclick = () => { RC.ajustes[b.dataset.aadd].push({ cuenta: '', cc: '', casa: '', usd: 0, ves: '', nota: '' }); RC.prev[b.dataset.aadd] = null; pintarRecup(); });
  v.querySelectorAll('[data-adel]').forEach(b => b.onclick = () => { RC.ajustes[b.dataset.at].splice(+b.dataset.adel, 1); RC.prev[b.dataset.at] = null; pintarRecup(); });
  v.querySelectorAll('[data-ai] [data-ak]').forEach(i => i.onchange = () => {
    const tr = i.closest('[data-ai]'), t = tr.dataset.at, x = RC.ajustes[t][+tr.dataset.ai], k = i.dataset.ak;
    x[k] = k === 'usd' ? (parseNum(i.value) || 0) : k === 'ves' ? (i.value.trim() === '' ? '' : parseNum(i.value)) : k === 'nota' ? i.value.trim() : i.value.trim().toUpperCase();
    RC.prev[t] = null; $(t === 'REAL' ? '#rcPrevR' : '#rcPrevE').innerHTML = '';
  });
  $('#rcPrevReal').onclick = () => {
    if (yaGenerada('REAL')) { if (!ajustesUsados('REAL').length && !RC.puntuales.some(p => p.usd || p.ves)) { msg('La recuperación real de ' + RC.per + ' ya se generó. Agregue un ajuste o un gasto puntual para generar un complemento.', 'err'); return; } }
    else if (!RC.filas) { msg('Primero elija el archivo de facturación vinculado del mes (arriba, en «Elegir archivo»). Los ajustes se suman a esa data.', 'err'); return; }
    previaRecup('REAL').catch(fallo);
  };
  $('#rcPrevEst').onclick = () => previaRecup('EST').catch(fallo);
  v.querySelectorAll('[data-sv] [data-sk]').forEach(i => i.onchange = () => { const c = i.closest('[data-sv]').dataset.sv; (RC.serv[c] = RC.serv[c] || {})[i.dataset.sk] = i.value.trim() === '' ? '' : parseNum(i.value); RC.prev.SERV = null; $('#rcPrevS').innerHTML = ''; });
  $('#rcPrevServ').onclick = () => previaRecup('SERV').catch(fallo);
  v.querySelectorAll('[data-rgen]').forEach(b => b.onclick = () => generarRecup(b.dataset.rgen).catch(fallo));
}
async function previaRecup(tipo) {
  RC.prev[tipo] = await call('PRISMA', 'recupPrevia', tipo, RC.per, tipo === 'REAL' ? (RC.filas || []) : tipo === 'SERV' ? servUsados() : [], tipo === 'REAL' ? RC.puntuales.filter(p => p.usd || p.ves) : [], ajustesUsados(tipo), yaGenerada(tipo));
  pintarRecup(); const el = $(tipo === 'REAL' ? '#rcPrevR' : tipo === 'SERV' ? '#rcPrevS' : '#rcPrevE'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function generarRecup(tipo) {
  const p = RC.prev[tipo]; const n = p.prisma.length + p.casas.length;
  if (!confirm(`¿Generar ${tipo === 'SERV' ? 'los servicios de PRISMA' : 'la recuperación ' + (tipo === 'REAL' ? 'real' : 'de estimados')} de ${RC.per}? Se crean ${n} cargador(es) (PRISMA y cada casa), cada uno con el próximo número de asiento de su casa.`)) return;
  const r = await call('PRISMA', 'recupGenerar', tipo, RC.per, tipo === 'REAL' ? (RC.filas || []) : tipo === 'SERV' ? servUsados() : [], tipo === 'REAL' ? RC.puntuales.filter(x => x.usd || x.ves) : [], ajustesUsados(tipo), !!p.complemento);
  RC.prev[tipo] = null; if (RC.ajustes[tipo]) RC.ajustes[tipo] = []; if (tipo === 'REAL') RC.puntuales = []; if (tipo === 'SERV') RC.serv = {};
  await verRecup(); msg(r.mensaje);
}
function cargarXlsxLib() {
  if (window.XLSX) return Promise.resolve();
  return new Promise((ok, mal) => { const s = document.createElement('script'); s.src = '/vendor/xlsx-0.18.5.min.js'; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar el lector de Excel.')); document.head.appendChild(s); });
}
async function leerDataRecup(f) {
  const P = RC.d.params; $('#rcInfo').textContent = 'Leyendo ' + f.name + ' (' + Math.round(f.size / 1048576) + ' MB)…'; cargando(1);
  try {
    await cargarXlsxLib();
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', sheets: ['DATOS OF.01'], dense: true, cellFormula: false, cellHTML: false, cellText: false });
    const ws = wb.Sheets['DATOS OF.01']; if (!ws) throw new Error('El archivo no tiene la hoja «DATOS OF.01».');
    const filas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
    const h = (filas[0] || []).map(x => String(x == null ? '' : x).trim().toUpperCase()), ix = k => h.indexOf(k);
    const iC = ix('CUENTA_CONTABLE'), iCC = ix('CENTRO_COSTO'), iM = ix('AÑO_MES'), iT = ix('TIPO');
    if ([iC, iCC, iM, iT].some(i => i < 0)) throw new Error('A la hoja «DATOS OF.01» le falta alguna columna: CUENTA_CONTABLE, CENTRO_COSTO, AÑO_MES o TIPO.');
    const cols = P.casas.map(c => ({ c: c.codigo, bs: ix(c.codigo + ' BS'), us: ix(c.codigo + ' $') }));
    const faltan = cols.filter(x => x.bs < 0 || x.us < 0).map(x => x.c); if (faltan.length) throw new Error('No encuentro las columnas «' + faltan[0] + ' BS» y «' + faltan[0] + ' $» en la data.');
    const g = new Map(); let n = 0, usadas = 0; const tot = {};
    for (let i = 1; i < filas.length; i++) {
      const r = filas[i]; if (!r || r[iC] == null) continue; n++;
      if (String(r[iM]).slice(0, 7) !== RC.d.mesDato || P.tipos.indexOf(String(r[iT] || '').trim().toUpperCase()) < 0) continue;
      usadas++; const k = r[iC] + '|' + r[iCC];
      const x = g.get(k) || { cuenta: String(r[iC]).trim(), cc: String(r[iCC]).trim(), v: {} };
      cols.forEach(c => { const a = x.v[c.c] || [0, 0]; a[0] += +r[c.bs] || 0; a[1] += +r[c.us] || 0; x.v[c.c] = a; tot[c.c] = (tot[c.c] || 0) + (+r[c.us] || 0); });
      g.set(k, x);
    }
    if (!usadas) throw new Error(`La data no tiene movimientos de ${RC.d.mesDato} con TIPO ${P.tipos.join(', ')}.`);
    RC.filas = [...g.values()];
    RC.info = `${f.name}: ${usadas} de ${n} movimientos (${RC.d.mesDato}, TIPO ${P.tipos.join('/')}) · ` + Object.entries(tot).map(([c, u]) => c + ' $ ' + fmt(u)).join(' · ');
  } finally { cargando(-1); }
  await previaRecup('REAL');
}
function editorCC() {
  if (!D.ccEd) D.ccEd = { filas: D.datos.ccs.map(c => ({ ...c })), sucio: false };
  const f = D.ccEd.filas, part = f.filter(c => c.participa && Number(c.colaboradores) > 0);
  const tot = part.reduce((s, c) => s + Number(c.colaboradores), 0), sinLog = part.filter(c => !c.logistica).reduce((s, c) => s + Number(c.colaboradores), 0);
  return `<p class="muted">Las distribuciones <b>HC_TOTAL</b> (todos) y <b>HC_SIN_LOG</b> (sin logística) reparten según el número de colaboradores. Las reglas con «% Logística» usan el centro marcado como logística.</p>
    <div class="tw"><table><thead><tr><th>Centro de costo</th><th>Nombre</th><th class="num">N° colaboradores</th><th>Logística</th><th>Participa</th><th class="num">% HC_TOTAL</th><th class="num">% HC_SIN_LOG</th></tr></thead><tbody>
    ${f.map((c, i) => { const p = c.participa && Number(c.colaboradores) > 0;
      return `<tr><td>${c.nuevo ? `<input class="cCC" data-i="${i}" value="${esc(c.cc)}" placeholder="01.01.000.01">` : `<b>${esc(c.cc)}</b>`}</td>
      <td><input class="cNom" data-i="${i}" value="${esc(c.descripcion)}" style="min-width:160px"></td>
      <td><input class="cCol monto" data-i="${i}" inputmode="numeric" value="${esc(c.colaboradores)}" style="min-width:70px"></td>
      <td style="text-align:center"><input type="radio" name="cLog" class="cLog" data-i="${i}" ${c.logistica ? 'checked' : ''}></td>
      <td style="text-align:center"><input type="checkbox" class="cPar" data-i="${i}" ${c.participa ? 'checked' : ''}></td>
      <td class="num">${p && tot ? fmtP(Number(c.colaboradores) * 100 / tot) + '%' : '—'}</td><td class="num">${p && !c.logistica && sinLog ? fmtP(Number(c.colaboradores) * 100 / sinLog) + '%' : '—'}</td></tr>`; }).join('')}
    </tbody><tfoot><tr><th colspan="2">${f.length} centros de costo</th><th class="num">${tot}</th><th colspan="2"></th><th class="num">100%</th><th class="num">100%</th></tr></tfoot></table></div>
    <div class="row" style="margin-top:12px;justify-content:space-between"><button class="btn sm" id="cAgregar">+ Agregar centro de costo</button>
      <div class="row" style="margin:0">${D.ccEd.sucio ? '<button class="btn" id="cDescartar">Descartar</button>' : ''}<button class="btn pri" id="cGuardar" ${D.ccEd.sucio ? '' : 'disabled'}>Guardar</button></div></div>`;
}
function ligarCC() {
  const f = D.ccEd.filas, re = () => { D.ccEd.sucio = true; const y = window.scrollY; pintarDist(); window.scrollTo(0, y); };
  document.querySelectorAll('.cCC').forEach(i => i.onchange = () => { f[+i.dataset.i].cc = i.value.trim(); re(); });
  document.querySelectorAll('.cNom').forEach(i => i.onchange = () => { f[+i.dataset.i].descripcion = i.value; re(); });
  document.querySelectorAll('.cCol').forEach(i => i.onchange = () => { const n = parseNum(i.value); if (isNaN(n) || n < 0) { msg('Número inválido: ' + i.value, 'err'); return; } f[+i.dataset.i].colaboradores = n === '' ? 0 : Math.round(n); re(); });
  document.querySelectorAll('.cLog').forEach(i => i.onchange = () => { f.forEach((c, k) => c.logistica = k === +i.dataset.i); re(); });
  document.querySelectorAll('.cPar').forEach(i => i.onchange = () => { f[+i.dataset.i].participa = i.checked; re(); });
  $('#cAgregar').onclick = () => { f.push({ cc: '', descripcion: '', colaboradores: 0, logistica: false, participa: true, nuevo: true }); re(); };
  if ($('#cDescartar')) $('#cDescartar').onclick = () => { D.ccEd = null; pintarDist(); };
  $('#cGuardar').onclick = async () => {
    try { D.datos = await call(D.emp, 'guardarCentrosCosto', f.filter(c => c.cc)); D.ccEd = null; msg('Centros de costo guardados.'); pintarDist(); } catch (x) { fallo(x); }
  };
}

/* ================= CONFIGURACIÓN (solo administradores) ================= */
const C = { emp: '' };
const adminCall = (op, ...args) => unwrap(window.__adminRpc(op, args));
async function verCfg() {
  if (!S.emps.some(e=>e.adminUnidad)) { $('#v-cfg').innerHTML = '<div class="card empty">Esta sección es solo para administradores.</div>'; return; }
  const emps = S.emps.filter(e=>e.adminUnidad).map(e => e.empresa);
  if (emps.indexOf(C.emp) < 0) C.emp = emps.includes(S.emp) ? S.emp : emps[0];
  const [admins, params, resp] = await Promise.all([S.admin?adminCall('listar'):Promise.resolve([]), call(C.emp, 'parametros'), call(C.emp, 'responsables')]);
  let h = `<h2>Configuración</h2><p class="muted">Solo la ven los administradores de la aplicación.</p>
    <div class="card sec" ${S.admin?'':'hidden'}><h3>Administradores corporativos</h3><p class="muted">Ven todas las casas como Contabilidad, importan libros y entran a esta configuración.</p>
      <div class="tw"><table><thead><tr><th>Correo</th><th>Agregado por</th><th>Fecha</th><th></th></tr></thead><tbody>
      ${admins.map(a => `<tr><td><b>${esc(a.email)}</b>${a.email === S.usuario ? ' <span class="pill p-blue">usted</span>' : ''}</td><td class="muted">${esc(a.por)}</td><td class="muted">${esc(a.fecha)}</td>
        <td>${a.fijo ? '<span class="pill p-amber" title="Se cambia en Vercel › Settings › Environment Variables › ADMINISTRADORES">fijo</span>' : (a.email === S.usuario ? '' : `<button class="btn sm aQuitar" data-e="${esc(a.email)}">Quitar</button>`)}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="row" style="margin-top:10px"><input id="aNuevo" type="email" placeholder="correo@mayoreo.biz" style="min-width:260px"><button class="btn pri" id="aAgregar">Agregar administrador</button></div></div>
    ${S.emps.length > 1 ? `<div class="row tabs-area emps"><span class="muted">Casa:</span>${emps.map(e => `<button class="${e === C.emp ? 'on' : ''}" data-ce="${esc(e)}">${esc(e)}</button>`).join('')}</div>` : ''}
    <div class="card sec"><h3>${tag(C.emp)} Parámetros de la casa</h3>`;
  const grupos = [...new Set(params.map(p => p.grupo))];
  grupos.forEach(g => {
    h += `<h4 class="grupo">${esc(g)}</h4><div class="kv cfgkv">`;
    params.filter(p => p.grupo === g).forEach(p => {
      const id = 'p_' + p.clave;
      let inp;
      if (p.tipo === 'sino') inp = `<select id="${id}" data-k="${p.clave}"><option ${p.valor === 'SI' ? 'selected' : ''}>SI</option><option ${p.valor !== 'SI' ? 'selected' : ''}>NO</option></select>`;
      else if (p.tipo === 'mes') inp = `<input type="month" id="${id}" data-k="${p.clave}" value="${esc(p.valor)}">`;
      else if (p.tipo === 'correos') inp = `<textarea id="${id}" data-k="${p.clave}" rows="2" placeholder="correo1@mayoreo.biz, correo2@febeca.com">${esc(p.valor)}</textarea>`;
      else inp = `<input id="${id}" data-k="${p.clave}" value="${esc(p.valor)}" ${p.tipo === 'numero' ? 'inputmode="decimal"' : ''}>`;
      h += `<label for="${id}"><b>${esc(p.etiqueta)}</b><br><span class="muted">${esc(p.ayuda)}</span></label><div>${inp}</div>`;
    });
    h += '</div>';
  });
  h += `<div class="row" style="margin-top:12px;justify-content:flex-end"><button class="btn pri" id="pGuardar">Guardar parámetros</button></div></div>
    <div class="card sec"><h3>${tag(C.emp)} Responsables por área</h3>
      <p class="muted"><b>Usuarios del área</b>: quiénes entran a cargar y liberar esa área. <b>Correos recordatorio</b>: a quién le llega el aviso. <b>Días</b>: FIN (último día), FIN-2 (dos días antes) o un número, separados por coma.</p>
      <div class="tw"><table><thead><tr><th>Área</th><th>Responsable</th><th>Usuarios del área</th><th>Correos recordatorio</th><th>Días</th><th>Recordar</th></tr></thead><tbody>
      ${resp.map((r, i) => `<tr data-i="${i}"><td><b>${esc(r.area)}</b></td><td><input class="rResp" value="${esc(r.responsable)}"></td>
        <td><textarea class="rUsu" rows="2" style="min-width:220px">${esc(r.usuarios)}</textarea></td><td><textarea class="rCor" rows="2" style="min-width:200px">${esc(r.correos)}</textarea></td>
        <td><input class="rDias" value="${esc(r.dias)}" style="min-width:70px" placeholder="FIN"></td><td style="text-align:center"><input type="checkbox" class="rEnv" ${r.enviar ? 'checked' : ''}></td></tr>`).join('')}
      </tbody></table></div>
      <div class="row" style="margin-top:12px;justify-content:flex-end"><button class="btn pri" id="rGuardar">Guardar responsables</button></div></div>`;
  $('#v-cfg').innerHTML = h;
  $('#v-cfg').querySelectorAll('[data-ce]').forEach(b => b.onclick = () => { C.emp = b.dataset.ce; verCfg().catch(fallo); });
  $('#aAgregar').onclick = async () => {
    const e = $('#aNuevo').value.trim(); if (!e) return;
    if (!confirm('¿Dar acceso de administrador a ' + e + '? Podrá ver y cambiar todo, incluida esta configuración.')) return;
    try { await adminCall('agregar', e); msg('' + e + ' ahora es administrador.'); verCfg().catch(fallo); } catch (x) { fallo(x); }
  };
  $('#v-cfg').querySelectorAll('.aQuitar').forEach(b => b.onclick = async () => {
    if (!confirm('¿Quitar a ' + b.dataset.e + ' como administrador?')) return;
    try { await adminCall('quitar', b.dataset.e); msg('Se quitó a ' + b.dataset.e + '.'); verCfg().catch(fallo); } catch (x) { fallo(x); }
  });
  $('#pGuardar').onclick = async () => {
    const v = {}; $('#v-cfg').querySelectorAll('[data-k]').forEach(i => { v[i.dataset.k] = i.value; });
    try { const r = await call(C.emp, 'guardarParametros', v); msg(r.cambios.length ? 'Guardado: ' + r.cambios.join(', ') : 'No había cambios.'); S.ini = {}; } catch (x) { fallo(x); }
  };
  $('#rGuardar').onclick = async () => {
    const filas = [...$('#v-cfg').querySelectorAll('tbody tr[data-i]')].map(tr => ({ area: resp[+tr.dataset.i].area, responsable: tr.querySelector('.rResp').value, usuarios: tr.querySelector('.rUsu').value,
      correos: tr.querySelector('.rCor').value, dias: tr.querySelector('.rDias').value, enviar: tr.querySelector('.rEnv').checked }));
    try { await call(C.emp, 'guardarResponsables', filas); msg('Responsables de ' + C.emp + ' guardados. Los cambios de acceso se ven al volver a entrar.'); verCfg().catch(fallo); } catch (x) { fallo(x); }
  };
}

window.addEventListener('beforeunload', e => { if ((vista === 'carga' && hayCambios()) || (vista === 'dist' && distSucio())) { e.preventDefault(); e.returnValue = ''; } });
/* ---------- Menú plegable: el botón ‹ / › de la esquina del menú lo oculta o lo muestra; la elección se recuerda en este navegador ---------- */
(function menuPlegable() {
  const app = document.querySelector('.app'), b = document.getElementById('btnMenu');
  if (!app || !b) return;
  let plegado = false;
  try { plegado = localStorage.getItem('menuPlegado') === '1'; } catch (e) { /* sin almacenamiento: queda desplegado */ }
  const aplicar = () => {
    app.classList.toggle('plegado', plegado);
    const t = plegado ? 'Mostrar menú' : 'Plegar menú';
    b.textContent = plegado ? '›' : '‹'; b.title = t; b.setAttribute('aria-label', t); b.setAttribute('aria-expanded', String(!plegado));
  };
  b.onclick = () => { plegado = !plegado; aplicar(); try { localStorage.setItem('menuPlegado', plegado ? '1' : '0'); } catch (e) { /* idem */ } };
  aplicar();
})();
function esperar() { if (window.__rpc) arrancar().catch(fallo); else window.__alListo = () => arrancar().catch(fallo); }
esperar();

/* ================= BITÁCORA ================= */
const BT = { f: { desde: '', hasta: '', usuario: '', accion: '', texto: '' } };
async function verBit() {
  const emps = empsVista().filter(e => empsConta().indexOf(e) >= 0);
  const v = $('#v-bit');
  if (!emps.length) { v.innerHTML = '<div class="card empty">La bitácora es solo para Contabilidad.</div>'; return; }
  const rs = await callAll('bitacora', emps, BT.f);
  const filas = rs.filter(x => x.r).flatMap(x => x.r.filas.map(b => Object.assign({ emp: x.emp }, b))).sort((a, b) => b.t - a.t);
  const usuarios = [...new Set(rs.filter(x => x.r).flatMap(x => x.r.usuarios))].sort(), acciones = [...new Set(rs.filter(x => x.r).flatMap(x => x.r.acciones))].sort();
  const lim = rs.find(x => x.r) ? rs.find(x => x.r).r.limite : 300, F = BT.f;
  const sel = (id, lista, val, todos) => `<select id="${id}"><option value="">${todos}</option>${lista.map(x => `<option ${x === val ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
  v.innerHTML = `<h2>Bitácora de cambios</h2><p class="muted">Todo lo que se hace en la herramienta: quién, cuándo y qué cambió. Solo la ve Contabilidad.</p>
    <div class="card"><div class="row" style="gap:10px;flex-wrap:wrap;align-items:flex-end">
      <label>Desde<br><input type="date" id="btDesde" value="${esc(F.desde)}"></label><label>Hasta<br><input type="date" id="btHasta" value="${esc(F.hasta)}"></label>
      <label>Usuario<br>${sel('btUsu', usuarios, F.usuario, 'Todos')}</label><label>Acción<br>${sel('btAcc', acciones, F.accion, 'Todas')}</label>
      <label style="flex:1;min-width:200px">Buscar texto<br><input id="btTxt" value="${esc(F.texto)}" placeholder="código, cuenta, ID…" style="width:100%"></label>
      <button class="btn pri" id="btBus">Buscar</button><button class="btn" id="btLim">Limpiar</button></div></div>
    <p class="muted" style="margin:10px 0 4px">${filas.length} movimiento(s)${filas.length >= lim ? ' · se muestran los ' + lim + ' más recientes de cada casa: use los filtros para ver más atrás' : ''}</p>
    <div class="tw"><table><thead><tr><th>Fecha</th><th>Casa</th><th>Usuario</th><th>Acción</th><th>Detalle</th></tr></thead><tbody>
    ${filas.map(b => `<tr><td class="muted" style="white-space:nowrap">${esc(fechaHora(b.t))}</td><td>${tag(b.emp)}</td><td>${esc(b.usuario)}</td><td><b>${esc(b.accion)}</b></td><td style="white-space:pre-wrap">${esc(b.detalle)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Sin movimientos con esos filtros.</td></tr>'}
    </tbody></table></div>`;
  const leer = () => { BT.f = { desde: $('#btDesde').value, hasta: $('#btHasta').value, usuario: $('#btUsu').value, accion: $('#btAcc').value, texto: $('#btTxt').value.trim() }; verBit().catch(fallo); };
  $('#btBus').onclick = leer; $('#btTxt').onkeydown = e => { if (e.key === 'Enter') leer(); };
  $('#btLim').onclick = () => { BT.f = { desde: '', hasta: '', usuario: '', accion: '', texto: '' }; verBit().catch(fallo); };
}

/* ================= AYUDA (manual de usuario) ================= */
const AY = { q: '', sel: '' };
function cargarAyuda() {
  if (window.AYUDA) return Promise.resolve();
  return new Promise((ok, mal) => { const x = document.createElement('script'); x.src = '/ayuda-contenido.js?v=44'; x.onload = ok; x.onerror = () => mal(new Error('No se pudo cargar la ayuda.')); document.head.appendChild(x); });
}
const sinAcento = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
async function verAyuda() {
  await cargarAyuda();
  const conta = S.emps.some(e => e.conta) || S.admin;
  const secs = window.AYUDA.filter(x => x.para === 'todos' || conta);
  const q = sinAcento(AY.q).trim(), palabras = q.split(/\s+/).filter(Boolean);
  const texto = x => sinAcento(x.titulo + ' ' + x.grupo + ' ' + x.claves + ' ' + x.cuerpo.replace(/<[^>]+>/g, ' '));
  const vis = palabras.length ? secs.filter(x => palabras.every(p => texto(x).indexOf(p) >= 0)) : secs;
  const marcar = html => { if (!palabras.length) return html; return html.replace(/>([^<]+)</g, (m, t) => '>' + t.replace(new RegExp('(' + palabras.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi'), '<mark>$1</mark>') + '<'); };
  const grupos = [...new Set(vis.map(x => x.grupo))];
  const v = $('#v-ayuda');
  v.innerHTML = `<div class="sec"><h2>Manual de usuario</h2><p class="muted">Versión 58.13</p><p class="muted">Instrucciones paso a paso. Escriba lo que busca (ej. «liberar», «patente», «parcial») o elija un tema. El botón <b>?</b> de arriba abre la ayuda de la pantalla en la que esté.</p>
    <input id="ayQ" placeholder="Buscar en la ayuda…" value="${esc(AY.q)}" style="max-width:520px;width:100%"></div>
    <div class="ay-wrap"><div class="card ay-indice">${grupos.map(g => `<h4>${esc(g)}</h4>${vis.filter(x => x.grupo === g).map(x => `<button data-ay="${x.id}" class="${x.id === AY.sel ? 'on' : ''}">${esc(x.titulo)}</button>`).join('')}`).join('') || '<div class="muted">Sin resultados.</div>'}</div>
    <div>${vis.map(x => `<div class="card ay-sec" id="ay-${x.id}"><div class="ay-grupo">${esc(x.grupo)}${x.para === 'conta' ? ' · Contabilidad' : ''}</div><h3>${marcar("<span>" + esc(x.titulo) + "</span>")}</h3>${marcar(x.cuerpo)}</div>`).join('') || `<div class="card empty">No encontré nada con «${esc(AY.q)}». Pruebe con otra palabra.</div>`}</div></div>`;
  const i = $('#ayQ'); i.oninput = () => { AY.q = i.value; clearTimeout(window._tay); window._tay = setTimeout(() => { verAyuda().then(() => { const j = $('#ayQ'); j.focus(); j.setSelectionRange(j.value.length, j.value.length); }); }, 250); };
  v.querySelectorAll('[data-ay]').forEach(b => b.onclick = () => irAyuda(b.dataset.ay));
  if (AY.sel) { const el = $('#ay-' + AY.sel); if (el) el.scrollIntoView({ block: 'start' }); }
}
function irAyuda(id) {
  AY.sel = id;
  document.querySelectorAll('.ay-indice button').forEach(b => b.classList.toggle('on', b.dataset.ay === id));
  const el = $('#ay-' + id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
if ($('#hAyuda')) $('#hAyuda').onclick = async () => {
  try { await cargarAyuda(); } catch (x) { fallo(x); return; }
  const id = (window.AYUDA_PANTALLA || {})[vista] || 'que-es'; AY.q = ''; AY.sel = id;
  if (vista === 'ayuda') { verAyuda().catch(fallo); return; }
  ir('ayuda');
};
/* V58.3: administración corporativa de accesos existentes */
function validarFilasAccesos(rows) {
  const norm = x => String(x ?? '').normalize('NFKC').trim().replace(/\s+/g,' ').toUpperCase();
  const alias = new Map([['MAYOREO','MAYOREO'],['MUNDIAL','MUNDIAL'],['MUNDIAL DE PARTES','MUNDIAL'],['COFERSA','COFERSA']]);
  const roles = ['ADMIN','CONTABILIDAD','OPERATIVO','DENEGADO'];
  if (JSON.stringify((rows[0]||[]).slice(0,3).map(norm))!==JSON.stringify(['CORREO','UNIDAD','ROL'])) throw Error('Encabezados esperados: Correo, Unidad, Rol.');
  const vistos=new Map(), salida=[];
  for (const [i,r] of rows.slice(1).entries()) {
    if (!r.some(x=>String(x??'').trim())) continue;
    const n=i+2, email=String(r[0]??'').trim().toLowerCase(), unidad=alias.get(norm(r[1])), rol=norm(r[2]);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error(`Fila ${n}: correo inválido.`);
    if (!unidad) throw Error(`Fila ${n}: unidad inválida. Use Mayoreo, Mundial de Partes o COFERSA.`);
    if (!roles.includes(rol)) throw Error(`Fila ${n}: rol inválido. Use ${roles.join(', ')}.`);
    const k=email+'|'+unidad;
    if(vistos.has(k)) throw Error(`Fila ${n}: acceso duplicado con fila ${vistos.get(k)}.`);
    vistos.set(k,n); salida.push({email,unidad,rol});
  }
  if(!salida.length||salida.length>2000) throw Error('Importe entre 1 y 2000 filas.');
  return salida;
}
async function verRoles() {
  const v = $('#v-roles');
  if (!S.admin) { v.textContent = 'Solo administradores corporativos.'; return; }
  const datos = await adminCall('accesos');
  const roles = ['ADMIN','CONTABILIDAD','OPERATIVO','DENEGADO'];
  const unidades = Object.keys(NOMBRES_UNIDAD);
  const opciones = (arr, val) => arr.map(x=>`<option value="${esc(x)}" ${x===val?'selected':''}>${esc(x)}</option>`).join('');
  v.innerHTML = `<div class="card sec"><h2>Roles y accesos</h2><p class="muted">Accesos explícitos por unidad. Los permisos legados y administradores corporativos se conservan. Operativo requiere responsables por área.</p><div class="row"><input id="raBuscar" placeholder="Buscar correo, unidad o rol"><button class="btn" id="raExport">Exportar accesos</button></div><div class="tw"><table><thead><tr><th>Correo</th><th>Unidad</th><th>Rol</th><th>Acción</th></tr></thead><tbody id="raFilas"></tbody></table></div><h3>Asignar acceso</h3><div class="row"><input id="raCorreo" type="email" placeholder="Correo corporativo"><select id="raUnidad">${opciones(unidades,'')}</select><select id="raRol">${opciones(roles,'OPERATIVO')}</select><button class="btn pri" id="raGuardar">Guardar</button></div></div><div class="card sec"><h3>Carga masiva Excel</h3><p>Una fila por correo y unidad. No elimina accesos ausentes del archivo.</p><div class="row"><button class="btn" id="raPlantilla">Descargar plantilla</button><input type="file" id="raArchivo" accept=".xlsx"><button class="btn pri" id="raImportar" disabled>Confirmar importación</button></div><div id="raPrevia"></div></div>`;
  const pintar = () => { const f=$('#raBuscar').value.toLowerCase(); $('#raFilas').innerHTML=datos.filter(a=>[a.email,a.unidad,a.rol].join(' ').toLowerCase().includes(f)).map(a=>`<tr><td>${esc(a.email)}</td><td>${esc(a.unidad)}</td><td><select>${opciones(roles,a.rol)}</select></td><td><button class="btn sm" data-email="${esc(a.email)}" data-unidad="${esc(a.unidad)}">Guardar</button></td></tr>`).join(''); $('#raFilas').querySelectorAll('button').forEach(b=>b.onclick=async()=>{try{if(!confirm('¿Actualizar acceso?'))return;await adminCall('guardarAcceso',b.dataset.email,b.dataset.unidad,b.closest('tr').querySelector('select').value);await verRoles();}catch(e){fallo(e);}}); };
  pintar(); $('#raBuscar').oninput=pintar;
  $('#raGuardar').onclick=async()=>{try{await adminCall('guardarAcceso',$('#raCorreo').value,$('#raUnidad').value,$('#raRol').value);await verRoles();}catch(e){fallo(e);}};
  const exportar=async(filas,nombre)=>{await cargarXlsxLib();const X=window.XLSX,w=X.utils.book_new();X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([['Correo','Unidad','Rol'],...filas]),'ACCESOS');X.writeFile(w,nombre);};
  $('#raPlantilla').onclick=()=>exportar([],'Plantilla_accesos.xlsx').catch(fallo);
  $('#raExport').onclick=()=>exportar(datos.map(a=>[a.email,a.unidad,a.rol]),'Accesos.xlsx').catch(fallo);
  let pendientes=[];
  $('#raArchivo').onchange=async()=>{
    pendientes=[]; $('#raImportar').disabled=true; $('#raPrevia').textContent='';
    try {
      const f=$('#raArchivo').files[0]; if(!f)return;
      await cargarXlsxLib(); const X=window.XLSX,w=X.read(await f.arrayBuffer());
      const rows=X.utils.sheet_to_json(w.Sheets[w.SheetNames[0]],{header:1,defval:'',blankrows:true});
      pendientes=validarFilasAccesos(rows);
      $('#raPrevia').innerHTML=`<p>${pendientes.length} accesos válidos.</p><div class="tw"><table><tbody>${pendientes.map(a=>`<tr><td>${esc(a.email)}</td><td>${esc(a.unidad)}</td><td>${esc(a.rol)}</td><td>${datos.some(d=>d.email===a.email&&d.unidad===a.unidad)?'Actualizar':'Nuevo'}</td></tr>`).join('')}</tbody></table></div>`;
      $('#raImportar').disabled=false;
    } catch(e){pendientes=[];$('#raPrevia').textContent=e.message;}
  };
  $('#raImportar').onclick=async()=>{if(!confirm('¿Aplicar '+pendientes.length+' accesos?'))return;$('#raImportar').disabled=true;try{await adminCall('cargaAccesos',pendientes);await verRoles();msg('Accesos importados.');}catch(e){fallo(e);$('#raImportar').disabled=false;}};
}
})();
