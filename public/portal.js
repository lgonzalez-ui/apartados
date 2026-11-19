/* Portal de apartados: interfaz del navegador. Habla con el servidor por window.__rpc (ver app/Puente.tsx). */
(function () {
'use strict';
/* ================= utilidades ================= */
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 2) => (v === '' || v == null || isNaN(v)) ? '' : Number(v).toLocaleString('es-VE', { minimumFractionDigits: d, maximumFractionDigits: d });
const parseNum = s => { if (typeof s === 'number') return s; s = String(s || '').trim(); if (!s) return ''; if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); const n = Number(s); return isNaN(n) ? NaN : n; };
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
/** Ejecuta una operación del servidor sobre una casa. */
const call = (emp, op, ...args) => unwrap(window.__rpc(emp, op, args));
/** La misma operación en varias casas a la vez. */
const callAll = (op, emps, ...args) => Promise.all(emps.map(emp => call(emp, op, ...args).then(r => ({ emp, r }), e => ({ emp, err: e.message }))));
/** Una tras otra (para generar asientos). */
async function callSeq(op, emps, ...args) { const out = []; for (const emp of emps) { try { out.push({ emp, r: await call(emp, op, ...args) }); } catch (e) { out.push({ emp, err: e.message }); } } return out; }
function msg(t, tipo = 'ok') { $('#msg').innerHTML = t ? `<div class="msg ${tipo}">${esc(t)}</div>` : ''; if (t) window.scrollTo({ top: 0, behavior: 'smooth' }); }
const fallo = e => msg(e.message || String(e), 'err');
function modal(html) { $('#modal').innerHTML = html; $('#modalBg').style.display = 'flex'; }
function cerrar() { $('#modalBg').style.display = 'none'; }
$('#modalBg').addEventListener('click', e => { if (e.target.id === 'modalBg') cerrar(); });
const tag = emp => `<span class="emp">${esc(emp)}</span>`;
const descarga = a => `<a target="_blank" href="/api/asientos/${a.id}">⬇ ${esc(a.numero)}</a>`;
function asientosHtml(r) {
  if (!r || !r.asientos || !r.asientos.length) return '';
  return '<p class="links">Cargador SFL: ' + r.asientos.map(a => descarga(a) + ` <span class="muted">(${a.lineas} líneas)</span>`).join(' · ') +
    '</p><p class="muted">También se envía por correo a Contabilidad.</p>';
}

/* ================= estado ================= */
const S = { emps: [], usuario: '', admin: false, emp: '', ini: {}, carga: null, cargaEmp: '', area: null, cambios: {}, nuevos: [], vig: [], vigMeta: {}, filtro: { emp: '', area: '', q: '', solo: false }, contaEmp: '' };
const todas = () => S.emp === '';
const empsVista = () => todas() ? S.emps.map(e => e.empresa) : [S.emp];
const empInfo = emp => S.emps.find(e => e.empresa === emp) || { areas: [], conta: false };
const empsConta = () => empsVista().filter(e => empInfo(e).conta);
let vista = 'inicio';

$('#nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) ir(b.dataset.v); });
function ir(v) {
  if (vista === 'carga' && v !== 'carga' && hayCambios() && !confirm('Tiene cambios sin guardar en la carga. ¿Salir sin guardar?')) return;
  vista = v; msg('');
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  document.querySelectorAll('main section').forEach(s => s.hidden = s.id !== 'v-' + v);
  $('#bar').style.display = 'none'; $('#bar').dataset.modo = '';
  ({ inicio: verInicio, carga: verCarga, vig: verVig, conta: verConta, carg: verCarg })[v]().catch(fallo);
}

async function arrancar() {
  let d;
  try { d = await unwrap(window.__misEmpresas()); }
  catch (e) {
    if (/does not exist|no existe/i.test(e.message)) { pantallaInstalar(true); return; }
    $('#v-inicio').innerHTML = `<div class="card empty">${esc(e.message)}</div>`; return;
  }
  S.usuario = d.usuario; S.admin = d.admin; S.emps = d.empresas;
  $('#hUser').textContent = d.usuario;
  if (!S.emps.length) {
    if (d.admin) { pantallaInstalar(false); return; }
    $('#v-inicio').innerHTML = `<div class="card empty">Su usuario (${esc(d.usuario)}) no tiene casas asignadas.<br>Pida a Contabilidad que lo agregue como responsable de su área.</div>`;
    $('#hEmp').style.display = 'none'; return;
  }
  const sel = $('#hEmp');
  sel.innerHTML = (S.emps.length > 1 ? '<option value="">Todas las casas</option>' : '') + S.emps.map(e => `<option>${esc(e.empresa)}</option>`).join('');
  S.emp = S.emps.length > 1 ? '' : S.emps[0].empresa; sel.value = S.emp;
  sel.onchange = () => {
    if (vista === 'carga' && hayCambios() && !confirm('Tiene cambios sin guardar. ¿Cambiar de casa sin guardar?')) { sel.value = S.emp; return; }
    S.emp = sel.value; S.filtro.emp = ''; S.cambios = {}; S.nuevos = []; ir(vista);
  };
  ir('inicio');
}
function encabezado() {
  $('#navConta').style.display = empsConta().length || S.admin ? '' : 'none';
  const pers = [...new Set(empsVista().map(e => S.ini[e] && S.ini[e].per).filter(Boolean))];
  $('#hPer').textContent = pers.length ? 'Mes ' + pers.join(' · ') : '';
  $('#hUser').textContent = S.usuario + (empsConta().length ? ' · Contabilidad' : '');
}

/* ================= instalación (base vacía) ================= */
function pantallaInstalar(sinTablas) {
  $('#hEmp').style.display = 'none';
  $('#v-inicio').innerHTML = `<div class="card" style="max-width:640px"><h2>Puesta en marcha</h2>
    ${sinTablas ? `<p>La base de datos todavía no tiene las tablas.</p><p><button class="btn pri" id="bInstalar">1 · Crear las tablas</button></p>` : '<p>✔ La base de datos está lista.</p>'}
    <p>${sinTablas ? '2' : '1'} · Importe el libro de cada casa (en Google Sheets: Archivo › Descargar › Microsoft Excel).</p>
    ${formImportar()}</div>`;
  const b = $('#bInstalar');
  if (b) b.onclick = async () => { b.disabled = true; const r = await fetch('/api/instalar', { method: 'POST' }).then(x => x.json()); if (!r.ok) { msg(r.error, 'err'); b.disabled = false; return; } msg('Tablas creadas. Ahora importe los libros.'); pantallaInstalar(false); };
  ligarImportar();
}
function formImportar() {
  return `<form id="fImp" class="card" style="background:#fafbfc">
    <input type="file" id="iArch" accept=".xlsx" required>
    <label style="display:block;margin:10px 0" class="muted"><input type="checkbox" id="iMov"> Incluir movimientos (vigentes, sus líneas, liberados, historial y lo que esté cargado en las pestañas). Úselo solo al arrancar: reemplaza los de esa casa.</label>
    <button class="btn pri" type="submit">Importar libro</button><div id="impRes" style="margin-top:10px"></div></form>`;
}
function ligarImportar() {
  const f = $('#fImp'); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault();
    const arch = $('#iArch').files[0]; if (!arch) return;
    if ($('#iMov').checked && !confirm('Se reemplazarán los vigentes, liberados y cargas de la casa del archivo. ¿Continuar?')) return;
    const fd = new FormData(); fd.append('archivo', arch); fd.append('movimientos', $('#iMov').checked ? 'si' : 'no');
    cargando(1);
    try {
      const r = await fetch('/api/importar', { method: 'POST', body: fd }).then(x => x.json());
      if (!r.ok) throw new Error(r.error);
      $('#impRes').innerHTML = `<div class="msg ok">✔ ${esc(r.r.empresa)} importada: ${Object.entries(r.r.conteo).map(([k, v]) => esc(k) + ' ' + v).join(' · ')}</div>` +
        (r.r.avisos.length ? `<div class="msg info">${r.r.avisos.slice(0, 20).map(esc).join('<br>')}</div>` : '') + '<p><a class="btn" href="/">Recargar el portal</a></p>';
    } catch (x) { $('#impRes').innerHTML = `<div class="msg err">${esc(x.message)}</div>`; }
    finally { cargando(-1); }
  };
}

/* ================= INICIO ================= */
async function verInicio() {
  const rs = await callAll('inicio', empsVista());
  rs.forEach(x => { if (x.r) S.ini[x.emp] = x.r; });
  encabezado();
  let h = '';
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
      <div class="card"><div class="muted">Marcados ☑ para liberar</div><div class="big">${sum(A, a => a.marcados)}</div><div class="muted">en ${ok.filter(d => sum(d.areas, a => a.marcados)).length} casa(s)</div></div></div>`;
  }
  h += `<div class="tw sec"><table><thead><tr><th>Casa</th><th>Área</th><th>Por cargar</th><th class="num">Vigentes</th><th class="num">$</th><th class="num">Bs</th><th class="num">☑</th><th></th></tr></thead><tbody>`;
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
    const bit = dc.flatMap(d => d.bitacora.map(b => Object.assign({ emp: d.empresa }, b))).sort((a, b) => b.t - a.t).slice(0, 14);
    h += `<div class="sec card"><h3>Últimos movimientos</h3><table><tbody>${bit.map(b => `<tr><td class="muted" style="white-space:nowrap">${esc(fechaHora(b.t))}</td><td>${tag(b.emp)}</td><td><b>${esc(b.accion)}</b> <span class="muted">${esc(b.usuario)}</span><br>${esc(b.detalle)}</td></tr>`).join('') || '<tr><td class="muted">Sin movimientos.</td></tr>'}</tbody></table></div>`;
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
    try { await call(emp, 'guardarConfig', { periodo: tr.querySelector('.cPer').value, asiento: tr.querySelector('.cAsi').value, tasaCorp: parseNum(tr.querySelector('.cCorp').value), tasaBcv: parseNum(tr.querySelector('.cBcv').value) }); out.push('✔ ' + emp); }
    catch (e) { out.push('✖ ' + emp + ': ' + e.message); }
  }
  await verInicio();
  msg('Datos del mes:\n' + out.join('\n'), out.some(x => x[0] === '✖') ? 'err' : 'ok');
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
  S.carga = await call(S.cargaEmp, 'carga', S.area); S.cambios = {}; S.nuevos = [];
  pintarCarga();
}
function pintarCarga() {
  const d = S.carga, opts = d.opciones, emp = S.cargaEmp;
  const emps = empsVista().filter(e => empInfo(e).areas.length);
  const cols = d.porCC ? COLS.porCC : d.nit ? COLS.nit : COLS.normal;
  let h = (emps.length > 1 ? `<div class="row tabs-area emps">${emps.map(e => `<button class="${e === emp ? 'on' : ''}" data-emp="${esc(e)}">${esc(e)}</button>`).join('')}</div>` : '') +
    `<div class="row tabs-area">${empInfo(emp).areas.map(a => `<button class="${a === d.area ? 'on' : ''}" data-area="${esc(a)}">${esc(a)}</button>`).join('')}</div>
    <h2>${tag(emp)} ${esc(d.area)}</h2>
    <p class="muted">Escriba el monto de cada apartado. Los marcados <span class="lock">OBLIGATORIO</span> no se pueden quitar.${d.porCC ? ' Se reparte por centro de costo: una fila por centro.' : ''}${d.nit ? ' El NIT del proveedor es obligatorio.' : ''}</p>
    <datalist id="dlCod">${opts.map(o => `<option value="${esc(o.cod)}">${esc(o.moneda)} · ${esc(o.cuenta)}</option>`).join('')}</datalist>
    ${d.porCC ? `<datalist id="dlCC">${d.ccs.map(c => `<option value="${esc(c)}">`).join('')}</datalist>` : ''}
    ${d.nit ? `<datalist id="dlNit">${d.terceros.map(t => `<option value="${esc(t.nit)}">${esc(t.nombre)}</option>`).join('')}</datalist>` : ''}
    <div class="tw"><table><thead><tr><th>Apartado</th>${cols.map(([k, t]) => `<th class="${k === 'monto' ? 'num' : ''}">${esc(t)}</th>`).join('')}<th>Moneda</th><th></th></tr></thead><tbody>`;
  const fila = (f, k, nuevo) => {
    const ch = nuevo ? f : Object.assign({}, f, S.cambios[k] || {});
    const op = opts.find(o => o.cod === ch.codigo) || {};
    const lock = f.obligatorio && !d.conta && !nuevo;
    const borrado = S.cambios[k] && S.cambios[k]._borrar;
    let r = `<tr class="${(S.cambios[k] || nuevo) ? 'dirty' : ''}" ${borrado ? 'style="opacity:.4;text-decoration:line-through"' : ''}>
      <td>${lock ? `<b>${esc(ch.codigo)}</b><br><span class="lock">OBLIGATORIO</span>` : `<input list="dlCod" value="${esc(ch.codigo)}" data-k="${k}" data-c="codigo" style="min-width:230px">${f.obligatorio ? '<br><span class="lock">OBLIGATORIO</span>' : ''}`}</td>`;
    cols.forEach(([c]) => {
      const v = ch[c];
      if (c === 'monto') r += `<td><input class="monto" inputmode="decimal" value="${v === '' || v == null ? '' : esc(typeof v === 'number' ? fmt(v, 2) : v)}" data-k="${k}" data-c="${c}" placeholder="0,00"></td>`;
      else if (c === 'estado') r += `<td><select data-k="${k}" data-c="${c}">${['PENDIENTE', 'ANULADO'].map(o => `<option ${String(v || 'PENDIENTE').toUpperCase() === o ? 'selected' : ''} ${o === 'ANULADO' && lock ? 'disabled' : ''}>${o}</option>`).join('')}</select></td>`;
      else if (c === 'cc') r += `<td><input list="dlCC" value="${esc(v)}" data-k="${k}" data-c="${c}"></td>`;
      else if (c === 'nit') r += `<td><input list="dlNit" value="${esc(v)}" data-k="${k}" data-c="${c}" placeholder="J-00000000-0"></td>`;
      else r += `<td><input value="${esc(v)}" data-k="${k}" data-c="${c}"></td>`;
    });
    return r + `<td class="muted">${esc(op.moneda || '')}</td><td>${lock ? '' : `<button class="btn sm" title="Quitar" data-quitar="${k}">✕</button>`}</td></tr>`;
  };
  d.filas.forEach(f => h += fila(f, 'r' + f.id, false));
  S.nuevos.forEach((f, i) => h += fila(f, 'n' + i, true));
  if (!d.filas.length && !S.nuevos.length) h += `<tr><td colspan="${cols.length + 3}" class="empty">No hay apartados en esta área. Use "Agregar apartado".</td></tr>`;
  h += `</tbody></table></div><div class="row" style="margin-top:10px"><button class="btn" id="bAgregar">+ Agregar apartado</button></div>`;
  const v = $('#v-carga'); v.innerHTML = h;
  v.querySelectorAll('input[data-k],select[data-k]').forEach(el => el.addEventListener('change', () => editar(el)));
  v.querySelectorAll('[data-quitar]').forEach(b => b.onclick = () => quitar(b.dataset.quitar));
  v.querySelectorAll('[data-emp]').forEach(b => b.onclick = () => cambiarCarga(b.dataset.emp, null));
  v.querySelectorAll('[data-area]').forEach(b => b.onclick = () => cambiarCarga(null, b.dataset.area));
  $('#bAgregar').onclick = () => { S.nuevos.push({ codigo: '', cc: '', nit: '', monto: '', ref_manual: '', cuenta_manual: '', observaciones: '', estado: 'PENDIENTE' }); pintarCarga(); };
  barraCarga();
}
function editar(el) {
  const k = el.dataset.k, c = el.dataset.c; let v = el.value;
  if (c === 'monto') { const n = parseNum(v); if (isNaN(n)) { msg('Monto inválido: ' + v, 'err'); el.focus(); return; } v = n; }
  if (k[0] === 'n') S.nuevos[+k.slice(1)][c] = v; else (S.cambios[k] = S.cambios[k] || {})[c] = v;
  el.closest('tr').classList.add('dirty'); barraCarga();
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
  const total = sum(S.carga.filas, f => { const c = S.cambios['r' + f.id] || {}; if (c._borrar) return 0; return c.monto !== undefined ? c.monto : f.monto; }) + sum(S.nuevos, f => f.monto);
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
  const d = S.carga, lote = [];
  d.filas.forEach(f => { const c = S.cambios['r' + f.id]; if (!c) return; const v = Object.assign({}, c); delete v._borrar; lote.push({ id: f.id, original: f.codigo, valores: v, borrar: !!c._borrar }); });
  S.nuevos.forEach(f => { if (f.codigo) lote.push({ id: null, valores: f }); });
  const r = await call(S.cargaEmp, 'guardarCarga', d.area, lote);
  S.carga = r.datos; S.cambios = {}; S.nuevos = []; pintarCarga();
  msg(r.errores.length ? `Se guardaron ${r.guardados} cambio(s). No se guardaron:\n• ` + r.errores.join('\n• ') : `✔ ${S.cargaEmp} · ${d.area}: se guardaron ${r.guardados} cambio(s).`, r.errores.length ? 'err' : 'ok');
}

/* ================= VIGENTES ================= */
async function verVig() {
  const rs = await callAll('vigentes', empsVista());
  S.vig = rs.filter(x => x.r).flatMap(x => x.r.filas.map(f => Object.assign({ emp: x.emp }, f)));
  S.vigMeta = {}; rs.forEach(x => { if (x.r) S.vigMeta[x.emp] = x.r; });
  const errs = rs.filter(x => x.err); if (errs.length) msg(errs.map(x => x.emp + ': ' + x.err).join('\n'), 'err');
  pintarVig();
}
function reemplazarVig(emp, r) { S.vig = S.vig.filter(f => f.emp !== emp).concat(r.filas.map(f => Object.assign({ emp }, f))); }
function pintarVig() {
  const F = S.filtro, multi = todas(), q = F.q.toUpperCase();
  const fs = S.vig.filter(f => (!F.emp || f.emp === F.emp) && (!F.area || f.area === F.area) && (!F.solo || f.liberar) && (!q || (f.id + ' ' + f.apartado + ' ' + f.ref + ' ' + f.per).toUpperCase().indexOf(q) >= 0));
  const emps = [...new Set(S.vig.map(f => f.emp))], areas = [...new Set(S.vig.map(f => f.area))].sort();
  let h = `<h2>Apartados vigentes${multi ? ' · todas las casas' : ''}</h2>
    <div class="row">${multi ? `<select id="fEmp"><option value="">Todas las casas</option>${emps.map(e => `<option ${e === F.emp ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select>` : ''}
    <select id="fArea"><option value="">Todas las áreas</option>${areas.map(a => `<option ${a === F.area ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
    <input id="fQ" placeholder="Buscar ID, apartado, mes…" value="${esc(F.q)}" style="min-width:220px">
    <label class="muted"><input type="checkbox" id="fSolo" ${F.solo ? 'checked' : ''}> Solo marcados ☑</label>
    <span style="flex:1"></span>${empsConta().length ? `<button class="btn sm" id="bFijos">☑ Marcar fijos del mes anterior${multi ? ' (todas)' : ''}</button>` : ''}</div>
    <p class="muted">Marque ☑ lo que ya tiene factura o se pagó y pulse <b>Generar liberación</b>: cada casa sale con su propio cargador SFL y su número de asiento. Se revierte el monto original en Bs y en $.</p>
    <div class="tw"><table><thead><tr><th>☑</th>${multi ? '<th>Casa</th>' : ''}<th>ID Registro</th><th>Área</th><th>Mes</th><th>Apartado</th><th class="num">$</th><th class="num">Bs</th><th>Factura</th><th>Observaciones</th></tr></thead><tbody>`;
  fs.forEach((f, i) => {
    h += `<tr class="${f.liberar ? 'marc' : ''}" data-i="${i}"><td><input type="checkbox" class="cbLib" ${f.liberar ? 'checked' : ''}></td>
      ${multi ? `<td>${tag(f.emp)}</td>` : ''}<td style="white-space:nowrap"><b>${esc(f.id)}</b>${f.auto ? ' <span class="pill p-amber" title="Se libera sola a fin de mes">auto</span>' : ''}</td><td>${esc(f.area)}</td><td>${esc(f.per)}</td>
      <td>${esc(f.apartado)}<br><span class="muted">${esc(f.ref)}</span>${f.marcadoPor ? `<br><span class="muted">☑ ${esc(f.marcadoPor)}</span>` : ''}</td>
      <td class="num">${fmt(f.usd)}</td><td class="num">${fmt(f.ves)}</td>
      <td><select class="sFac">${['PENDIENTE', 'RECIBIDA', 'PAGADA', 'EN DISPUTA'].map(o => `<option ${String(f.factura || 'PENDIENTE').toUpperCase() === o ? 'selected' : ''}>${o}</option>`).join('')}</select></td>
      <td><input class="iObs" value="${esc(f.obs)}" style="min-width:180px"></td></tr>`;
  });
  if (!fs.length) h += `<tr><td colspan="${multi ? 10 : 9}" class="empty">No hay apartados con ese filtro.</td></tr>`;
  h += `</tbody><tfoot><tr><th colspan="${multi ? 6 : 5}">${fs.length} apartado(s)</th><th class="num">${fmt(sum(fs, f => f.usd))}</th><th class="num">${fmt(sum(fs, f => f.ves))}</th><th colspan="2"></th></tr></tfoot></table></div>`;
  const v = $('#v-vig'); v.innerHTML = h;
  v.querySelectorAll('tbody tr[data-i]').forEach(tr => {
    const f = fs[+tr.dataset.i];
    tr.querySelector('.cbLib').onchange = e => marcar(f.emp, f.id, { liberar: e.target.checked });
    tr.querySelector('.sFac').onchange = e => marcar(f.emp, f.id, { factura: e.target.value }, true);
    tr.querySelector('.iObs').onchange = e => marcar(f.emp, f.id, { obs: e.target.value }, true);
  });
  if ($('#fEmp')) $('#fEmp').onchange = e => { F.emp = e.target.value; pintarVig(); };
  $('#fArea').onchange = e => { F.area = e.target.value; pintarVig(); };
  $('#fQ').oninput = e => { F.q = e.target.value; clearTimeout(window._t); window._t = setTimeout(() => { pintarVig(); const i = $('#fQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
  $('#fSolo').onchange = e => { F.solo = e.target.checked; pintarVig(); };
  if ($('#bFijos')) $('#bFijos').onclick = () => marcarFijos().catch(fallo);
  const m = S.vig.filter(f => f.liberar), me = [...new Set(m.map(f => f.emp))];
  $('#bar').style.display = 'flex'; $('#bar').dataset.modo = 'vig';
  $('#bar').innerHTML = `<span class="muted"><b>${m.length}</b> marcado(s) ☑${multi && me.length ? ' en ' + me.join(', ') : ''} · $ ${fmt(sum(m, f => f.usd))} · Bs ${fmt(sum(m, f => f.ves))}</span><span class="sp"></span>
    <button class="btn warn" id="bLiberar" ${m.length ? '' : 'disabled'}>Generar liberación</button>`;
  $('#bLiberar').onclick = () => previaLiberar().catch(fallo);
}
async function marcar(emp, id, cambio, silencioso) {
  try { const r = await call(emp, 'marcar', [Object.assign({ id }, cambio)]); reemplazarVig(emp, r.datos); if (r.errores.length) msg(r.errores.join('\n'), 'err'); } catch (e) { fallo(e); }
  if (!silencioso) pintarVig();
}
async function marcarFijos() {
  const rs = await callAll('marcarFijos', empsConta());
  rs.forEach(x => { if (x.r) reemplazarVig(x.emp, x.r.datos); });
  pintarVig(); msg(rs.map(x => x.emp + ': ' + (x.r ? x.r.mensaje : x.err)).join('\n'), 'info');
}
async function previaLiberar() {
  const emps = [...new Set(S.vig.filter(f => f.liberar).map(f => f.emp))];
  const rs = await callAll('previaLiberacion', emps);
  let h = `<h2>Generar liberación</h2><p class="muted">Se revierte cada línea tal como se registró (mismo Bs y mismo $). Un cargador por casa.</p>`;
  rs.forEach(x => {
    h += `<div class="grp"><h3>${tag(x.emp)} ${x.r ? esc(x.r.per) : ''}</h3>`;
    if (x.err || x.r.errores.length) { h += `<div class="msg err">${esc(x.err || x.r.errores.join('\n'))}</div></div>`; return; }
    const mm = x.r.aps.filter(a => a.mismoMes).length;
    h += `<div class="tw"><table><thead><tr><th>ID</th><th>Apartado</th><th>Mes</th><th class="num">$</th><th class="num">Bs</th><th class="num">Líneas</th></tr></thead><tbody>
      ${x.r.aps.map(a => `<tr><td>${esc(a.id)}</td><td>${esc(a.apartado)}</td><td>${esc(a.per)}</td><td class="num">${fmt(a.usd)}</td><td class="num">${fmt(a.ves)}</td><td class="num">${a.lineas}</td></tr>`).join('')}
      </tbody></table></div><div class="muted" style="margin-top:6px">${esc(x.r.asiento)}</div>${mm ? `<div class="msg info" style="margin-top:6px">⚠ ${mm} apartado(s) son del mismo mes ${esc(x.r.per)}.</div>` : ''}</div>`;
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
  modal(`<h2>Liberación</h2>${rs.map(x => `<div class="grp"><h3>${tag(x.emp)} ${x.r ? '✔' : '✖'}</h3>${x.r ? `<p>${esc(x.r.mensaje)}</p>${asientosHtml(x.r)}` : `<div class="msg err">${esc(x.err)}</div>`}</div>`).join('')}
    <div class="acts"><button class="btn pri" id="mCerrar">Cerrar</button></div>`);
  $('#mCerrar').onclick = cerrar;
  verVig().catch(fallo);
}

/* ================= CONTABILIDAD ================= */
const ACC = [
  { t: 'Preparar el mes', d: 'Coloca en cada área los fijos y obligatorios del mes (no duplica).', op: 'prepararMes',
    res: r => r.total ? `Se colocaron ${r.total} apartados para ${r.per}: ${r.detalle.join(' · ')}` : `Ya estaban los fijos y obligatorios de ${r.per}.` },
  { t: 'Revisar y generar APARTADO', d: 'Revisa lo cargado por las áreas, muestra el detalle por casa y genera un cargador SFL por casa.', especial: () => previaApartado(), cls: 'warn' },
  { t: 'Liberar nómina ahora', d: 'Libera bono, utilidades y seguros (liberación automática) de meses anteriores.', op: 'liberarNomina', seq: true,
    res: r => r.liberados ? r.mensaje : 'No había apartados de nómina de meses anteriores.', conf: '¿Liberar ahora los apartados de nómina de meses anteriores?' },
  { t: 'Enviar recordatorios', d: 'Deja en cola el recordatorio de todas las áreas activas; el robot de correo los envía.', op: 'recordatorios',
    res: r => r.enviados.length ? 'En cola: ' + r.enviados.join(' · ') : 'No hay áreas con recordatorio activo.', conf: '¿Enviar los recordatorios ahora?' }
];
const contaEmps = () => S.contaEmp ? [S.contaEmp] : empsConta();
async function verConta() {
  const ec = empsConta();
  if (ec.indexOf(S.contaEmp) < 0) S.contaEmp = '';
  const v = $('#v-conta');
  v.innerHTML = `<h2>Contabilidad</h2>
    ${ec.length > 1 ? `<div class="row tabs-area emps"><span class="muted">Aplicar a:</span><button class="${S.contaEmp ? '' : 'on'}" data-ce="">Todas (${ec.length})</button>${ec.map(e => `<button class="${S.contaEmp === e ? 'on' : ''}" data-ce="${esc(e)}">${esc(e)}</button>`).join('')}</div>` : ''}
    <div class="grid acciones">${ACC.map((a, i) => `<div class="card"><h3>${esc(a.t)}</h3><p class="muted">${esc(a.d)}</p><div><button class="btn ${a.cls || 'pri'}" data-acc="${i}">${esc(a.t)}</button></div></div>`).join('')}
    <div class="card"><h3>Importar libro</h3><p class="muted">Actualiza catálogo, centros de costo, distribuciones, cuentas, terceros y responsables desde el Excel de una casa.</p><div><button class="btn" id="bImp">Importar libro</button></div></div></div>
    <div id="contaRes" style="margin-top:16px"></div>
    <p class="muted" style="margin-top:16px">La revisión del correo de pagos, los recordatorios diarios y la liberación de nómina a fin de mes los hace el robot de Apps Script.</p>`;
  v.querySelectorAll('[data-ce]').forEach(b => b.onclick = () => { S.contaEmp = b.dataset.ce; verConta(); });
  v.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => accion(+b.dataset.acc).catch(fallo));
  $('#bImp').onclick = () => { modal('<h2>Importar libro</h2>' + formImportar() + '<div class="acts"><button class="btn" id="mCerrar">Cerrar</button></div>'); $('#mCerrar').onclick = cerrar; ligarImportar(); };
}
async function accion(i) {
  const a = ACC[i], emps = contaEmps();
  if (a.especial) return a.especial();
  if (a.conf && !confirm(a.conf + (emps.length > 1 ? '\nCasas: ' + emps.join(', ') : ''))) return;
  const rs = a.seq ? await callSeq(a.op, emps) : await callAll(a.op, emps);
  $('#contaRes').innerHTML = `<div class="card"><h3>${esc(a.t)}</h3>${rs.map(x => `<div class="grp"><h3>${tag(x.emp)}</h3>${x.err ? `<div class="msg err">${esc(x.err)}</div>` : `<div>${esc(a.res(x.r))}</div>${asientosHtml(x.r)}`}</div>`).join('')}</div>`;
}
async function previaApartado() {
  const rs = await callAll('previaApartado', contaEmps());
  let h = '<h2>Generar APARTADO</h2>';
  rs.forEach(x => {
    h += `<div class="grp"><h3>${tag(x.emp)} ${x.r ? esc(x.r.per) : ''}</h3>`;
    if (x.err) { h += `<div class="msg err">${esc(x.err)}</div></div>`; return; }
    const p = x.r;
    if (p.faltanTasas) { h += '<div class="msg err">Faltan la tasa corporativa y la tasa BCV del mes (Inicio › Datos del mes).</div></div>'; return; }
    if (p.errores.length) h += `<div class="msg err">Corrija antes de generar:\n• ${p.errores.map(esc).join('\n• ')}</div>`;
    if (p.avisos.length) h += `<div class="msg info">⚠ ${p.avisos.map(esc).join('<br>')}</div>`;
    if (p.sinMonto.length) h += `<div class="msg info">Sin monto (quedan pendientes): ${p.sinMonto.map(esc).join(', ')}</div>`;
    if (p.aps.length) h += `<div class="tw"><table><thead><tr><th>Área</th><th>Apartado</th><th>Moneda</th><th class="num">$</th><th class="num">Bs</th><th class="num">Líneas</th></tr></thead><tbody>
      ${p.aps.map(a => `<tr><td>${esc(a.area)}</td><td>${esc(a.apartado)}<br><span class="muted">${esc(a.ref)}</span></td><td>${esc(a.moneda)}</td><td class="num">${fmt(a.usd)}</td><td class="num">${fmt(a.ves)}</td><td class="num">${a.lineas}</td></tr>`).join('')}
      </tbody><tfoot><tr><th colspan="3">${p.aps.length} apartados</th><th class="num">${fmt(sum(p.aps, a => a.usd))}</th><th class="num">${fmt(sum(p.aps, a => a.ves))}</th><th></th></tr></tfoot></table></div>
      <div class="muted" style="margin-top:6px">${esc(p.asiento)} · ${(p.cuadre || []).map(c => esc(c.clase) + (c.cuadra ? ' ✔ cuadra' : ' ✖ NO cuadra')).join(' · ')}</div>`;
    else h += '<p class="muted">No hay apartados con monto.</p>';
    h += '</div>';
  });
  const listos = rs.filter(x => x.r && !x.r.faltanTasas && !x.r.errores.length && x.r.aps.length).map(x => x.emp);
  h += `<div class="acts"><button class="btn" id="mCerrar">Cerrar</button>${listos.length ? `<button class="btn warn" id="mOk">Generar ${listos.length > 1 ? listos.length + ' cargadores (' + listos.join(', ') + ')' : 'y crear cargador'}</button>` : ''}</div>`;
  modal(h);
  $('#mCerrar').onclick = cerrar;
  if ($('#mOk')) $('#mOk').onclick = () => generarAp(listos).catch(fallo);
}
async function generarAp(emps) {
  cerrar();
  const rs = await callSeq('generarApartado', emps);
  modal(`<h2>Apartado generado</h2>${rs.map(x => `<div class="grp"><h3>${tag(x.emp)} ${x.r ? '✔' : '✖'}</h3>${x.r ? `<p>${esc(x.r.mensaje)}</p>${asientosHtml(x.r)}` : `<div class="msg err">${esc(x.err)}</div>`}</div>`).join('')}
    <div class="acts"><button class="btn pri" id="mCerrar">Cerrar</button></div>`);
  $('#mCerrar').onclick = cerrar;
}

/* ================= CARGADORES ================= */
async function verCarg() {
  const rs = await callAll('asientos', empsVista());
  const fs = rs.filter(x => x.r).flatMap(x => x.r.map(a => Object.assign({ emp: x.emp }, a))).sort((a, b) => b.t - a.t);
  $('#v-carg').innerHTML = `<h2>Cargadores SFL</h2><p class="muted">Del más reciente al más antiguo. Cada archivo se arma al momento con las líneas guardadas del asiento.</p>
    <div class="tw"><table><thead><tr><th>Fecha</th><th>Casa</th><th>Asiento</th><th>Tipo</th><th>Mes</th><th class="num">Líneas</th><th class="num">Débitos $</th><th class="num">Débitos Bs</th><th>Generado por</th><th></th></tr></thead><tbody>
    ${fs.map(a => `<tr><td class="muted" style="white-space:nowrap">${esc(fechaHora(a.t))}</td><td>${tag(a.emp)}</td><td><b>${esc(a.numero)}</b></td><td>${esc(a.tipo)}</td><td>${esc(a.per)}</td>
      <td class="num">${a.lineas}</td><td class="num">${fmt(a.usd)}</td><td class="num">${fmt(a.ves)}</td><td class="muted">${esc(a.por)}</td><td class="links">${descarga(a)}</td></tr>`).join('') || '<tr><td colspan="10" class="empty">Aún no hay cargadores.</td></tr>'}
    </tbody></table></div>`;
}

window.addEventListener('beforeunload', e => { if (vista === 'carga' && hayCambios()) { e.preventDefault(); e.returnValue = ''; } });
function esperar() { if (window.__rpc) arrancar().catch(fallo); else window.__alListo = () => arrancar().catch(fallo); }
esperar();
})();
