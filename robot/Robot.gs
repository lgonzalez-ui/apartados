/**
 * ===================================================================
 *  ROBOT DE CORREO · APARTADOS CONTABLES
 * -------------------------------------------------------------------
 *  Proyecto de Apps Script independiente (script.google.com › Nuevo proyecto),
 *  creado con la cuenta de Google desde la que deben salir los correos
 *  (por ejemplo, la del analista de Contabilidad).
 *
 *  Hace tres cosas por la app de Vercel, que no tiene acceso a Gmail:
 *   1. Envía los correos que la app deja en cola (cargadores SFL adjuntos,
 *      recordatorios, avisos).                                   → cada 10 minutos
 *   2. Lee el correo de pagos: si Tesorería, un área o Contabilidad
 *      menciona un ID Registro (ej. FEB-2611-0003), la app lo marca ☑.  → cada hora
 *   3. Tarea diaria: prepara el mes, libera nómina el último día y
 *      deja los recordatorios en cola.                           → cada día ~8:00
 *
 *  Puesta en marcha:
 *   a) Complete APP_URL y ROBOT_TOKEN (el mismo valor de la variable ROBOT_TOKEN en Vercel).
 *   b) Ejecute "probarConexion" y acepte los permisos.
 *   c) Ejecute "activarRobot".
 * ===================================================================
 */
var APP_URL = 'https://SU-APP.vercel.app';   // sin barra al final
var ROBOT_TOKEN = '';                          // pegue aquí la clave del robot
var ETIQUETA = 'Apartados/procesado';

function api_(metodo, ruta, cuerpo) {
  if (!ROBOT_TOKEN || APP_URL.indexOf('SU-APP') >= 0) throw new Error('Complete APP_URL y ROBOT_TOKEN al inicio del archivo.');
  var op = { method: metodo, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ROBOT_TOKEN } };
  if (cuerpo) { op.contentType = 'application/json'; op.payload = JSON.stringify(cuerpo); }
  var r = UrlFetchApp.fetch(APP_URL + '/api/robot/' + ruta, op);
  var j = {};
  try { j = JSON.parse(r.getContentText()); } catch (e) { throw new Error('Respuesta inesperada de la app (' + r.getResponseCode() + ').'); }
  if (!j.ok) throw new Error('La app respondió: ' + (j.error || r.getResponseCode()));
  return j;
}

/* ---------------------------------------------------------------- 1. enviar correos en cola */
function enviarCorreos() {
  var j = api_('get', 'salida');
  j.correos.forEach(function (c) {
    try {
      var adjuntos = (c.adjuntos || []).map(function (a) {
        var r = UrlFetchApp.fetch(APP_URL + '/api/asientos/' + a.asiento, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ROBOT_TOKEN } });
        if (r.getResponseCode() !== 200) throw new Error('No se pudo bajar el cargador ' + a.nombre);
        return r.getBlob().setName(a.nombre);
      });
      (c.adjuntosExtra || []).forEach(function (a) {
        var bytes = Utilities.base64Decode(a.base64 || '');
        adjuntos.push(Utilities.newBlob(bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', a.nombre || 'CARGADOR_PRISMA.xlsx'));
      });
      GmailApp.sendEmail(c.para, c.asunto, 'Este correo requiere un lector con HTML.', { htmlBody: c.html, attachments: adjuntos, name: 'Apartados contables' });
      // Recupera el ID real del mensaje en Enviados para vincular evidencia Gmail al registro.
      var messageId = '';
      try {
        var consulta = 'in:sent newer_than:2d subject:\"' + String(c.asunto).replace(/\"/g, '') + '\"';
        var hilos = GmailApp.search(consulta, 0, 10), mejor = null;
        hilos.forEach(function (h) { h.getMessages().forEach(function (m) {
          if (m.getSubject() === c.asunto && m.getDate().getTime() >= Date.now() - 5 * 60 * 1000 && (!mejor || m.getDate().getTime() > mejor.getDate().getTime())) mejor = m;
        }); });
        if (mejor) messageId = mejor.getId();
      } catch (idError) { Logger.log('No se pudo recuperar el ID Gmail del correo #' + c.id + ': ' + idError); }
      api_('post', 'salida', { id: c.id, messageId: messageId });
    } catch (e) {
      api_('post', 'salida', { id: c.id, error: String(e.message || e).substring(0, 500) });
    }
  });
  if (j.correos.length) Logger.log('Correos enviados: ' + j.correos.length);
}

/* ---------------------------------------------------------------- 2. leer notificaciones de pago */
function revisarCorreo() {
  var cfg = api_('get', 'remitentes');
  var remitentes = [], dias = 30, extra = '';
  cfg.empresas.forEach(function (e) {
    e.remitentes.forEach(function (x) { if (remitentes.indexOf(x) < 0) remitentes.push(x); });
    dias = Math.max(dias, e.dias || 30);
    if (e.busquedaExtra) extra = e.busquedaExtra;
  });
  if (!remitentes.length) return;
  var etiqueta = GmailApp.getUserLabelByName(ETIQUETA) || GmailApp.createLabel(ETIQUETA);
  var q = 'newer_than:' + dias + 'd from:(' + remitentes.join(' OR ') + ') -label:"' + ETIQUETA + '" ' + extra;
  var hilos = GmailApp.search(q, 0, 100), mensajes = [];
  hilos.forEach(function (h) {
    h.getMessages().forEach(function (m) {
      mensajes.push({ id: m.getId(), de: m.getFrom(), asunto: m.getSubject(), cuerpo: m.getPlainBody().substring(0, 8000), fecha: m.getDate().toISOString() });
    });
  });
  for (var i = 0; i < mensajes.length; i += 40) {
    var r = api_('post', 'correo', { mensajes: mensajes.slice(i, i + 40) });
    Object.keys(r.resultado).forEach(function (emp) {
      var x = r.resultado[emp];
      if (x.marcados.length) Logger.log(emp + ': marcados ' + x.marcados.join(', ') + (x.liberados ? ' · liberados ' + x.liberados : ''));
    });
  }
  hilos.forEach(function (h) { h.addLabel(etiqueta); });
}

/* ---------------------------------------------------------------- 3. tarea diaria */
function tareaDiaria() {
  var r = api_('post', 'diario', {});
  Logger.log(JSON.stringify(r.resultado));
  enviarCorreos();
}

/* ---------------------------------------------------------------- activadores */
function activarRobot() {
  desactivarRobot();
  ScriptApp.newTrigger('enviarCorreos').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('revisarCorreo').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('tareaDiaria').timeBased().everyDays(1).atHour(8).create();
  Logger.log('Robot activado: correos cada 10 min, revisión del correo cada hora y tarea diaria ~8:00.');
}
function desactivarRobot() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['enviarCorreos', 'revisarCorreo', 'tareaDiaria'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
}

/** Ejecútela una vez: pide los permisos y comprueba que la app responde. */
function probarConexion() {
  var r = api_('get', 'remitentes');
  Logger.log('✔ Conectado. Casas: ' + r.empresas.map(function (e) { return e.empresa + ' (' + e.remitentes.length + ' remitentes)'; }).join(', '));
  Logger.log('Correos en cola: ' + api_('get', 'salida').correos.length);
  GmailApp.getInboxUnreadCount();
}
