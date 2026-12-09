/* Manual de usuario de la herramienta de apartados (módulo «Ayuda»).
 * Cada sección: id, grupo, titulo, para ('todos' | 'conta'), claves (palabras extra para el buscador) y cuerpo (HTML sencillo).
 * Para corregir o agregar una instrucción basta con editar este archivo. */
window.AYUDA = [
  /* ============================================================ PRIMEROS PASOS */
  { id: 'que-es', grupo: 'Primeros pasos', titulo: '¿Qué hace la herramienta?', para: 'todos', claves: 'introducción resumen apartados contables',
    cuerpo: `<p>Reemplaza los Excel de apartados de cada casa (FEBECA, BEVAL, SILLACA y PRISMA). En un solo lugar:</p>
<ul><li>Cada área escribe los montos del mes (fijos, Tesorería, Personal, Fletes, Rebate).</li>
<li>Contabilidad revisa y genera el <b>cargador SFL</b> del apartado (el Excel que se sube a SFL).</li>
<li>Los apartados quedan en <b>Vigentes</b> hasta que llega la factura o el pago; ahí se marcan y se <b>liberan</b> (también con su cargador SFL).</li>
<li>Todo queda registrado: quién lo hizo y cuándo (Bitácora).</li></ul>
<p>Los montos, cuentas y centros de costo salen del <b>catálogo</b> de cada casa: allí se define cómo se reparte cada apartado.</p>` },

  { id: 'entrar', grupo: 'Primeros pasos', titulo: 'Entrar y elegir la casa', para: 'todos', claves: 'login google correo acceso permisos rol',
    cuerpo: `<ol><li>Entre con su correo de la empresa (botón de Google).</li>
<li>Arriba a la izquierda, en <b>Casa</b>, elija la casa en la que va a trabajar. Si tiene varias, puede ver «Todas».</li>
<li>El menú muestra solo lo que le corresponde:
<ul><li><b>Usuario de un área</b> (ej. Tesorería, Personal): Inicio, Cargar apartados (solo sus pestañas), Vigentes y Cargadores SFL.</li>
<li><b>Contabilidad</b>: además Contabilidad, Provisión semanal, Distribuciones, Bitácora y, en PRISMA, Recuperación PRISMA.</li>
<li><b>Administradores</b>: además Configuración.</li></ul></li></ol>
<p class="muted">Si no ve una casa o un área que debería ver, pida a Contabilidad que agregue su correo en Configuración › Responsables por área.</p>` },

  { id: 'inicio', grupo: 'Primeros pasos', titulo: 'La pantalla de Inicio', para: 'todos', claves: 'resumen pendientes obligatorios faltan',
    cuerpo: `<p>Muestra, por casa y área:</p>
<ul><li><b>Obligatorios por cargar</b>: lo que falta escribir este mes. Pulse el área para ir directo a cargarlo.</li>
<li><b>Vigentes</b>: cuántos apartados siguen abiertos y por cuánto.</li>
<li><b>Marcados para liberar</b>: lo que ya está ☑ esperando la liberación.</li></ul>
<p>Contabilidad ve además <b>Datos del mes</b> (mes del asiento, próximo número de SFL y tasas) para cambiarlos ahí mismo.</p>` },

  /* ============================================================ ÁREAS */
  { id: 'cargar', grupo: 'Cargar apartados (áreas)', titulo: 'Cargar los montos del mes', para: 'todos', claves: 'monto guardar escribir pestaña area tesoreria fijos personal fletes rebate observaciones anular quitar agregar',
    cuerpo: `<ol><li>Menú <b>Cargar apartados</b> → elija la pestaña de su área (FIJOS, TESORERIA, PERSONAL, FLETES, REBATE…).</li>
<li>Cada fila es un apartado. Las casillas de monto vienen <b>vacías</b>: en <b>Observaciones</b> verá de referencia el monto fijo o lo que se apartó el mes anterior.</li>
<li>La columna <b>«Apartado» del mes anterior</b> (ej. «Apartado OCT.26») muestra cuánto se apartó ese mes, en la moneda del apartado (en los de centro de costo, lo de cada centro). Si el saldo que sigue vigente hoy es distinto, aparece debajo como «vigente hoy». Los que acumulan en el ejercicio llevan la marca <b>acumulado</b>: ese monto es el acumulado y usted escribe solo lo del mes. «—» = no se apartó el mes anterior.</li>
<li>Escriba el monto (en la moneda que indica la columna Moneda: $ o Bs).</li>
<li>Pulse <b>Guardar</b> (barra de abajo). Hasta guardar, la fila se ve resaltada.</li></ol>
<ul><li><b>Obligatorio</b>: no se puede quitar ni anular (solo Contabilidad).</li>
<li><b>Referencia (opcional)</b>: si la deja vacía, se usa la del catálogo (ej. «HIDROVEN NOV.26»).</li>
<li><b>Estado ANULADO</b>: este mes no se aparta (queda en el historial para que no vuelva a salir).</li>
<li><b>✕</b> quita la fila; <b>+ Agregar apartado</b> agrega uno del catálogo que no esté en la lista.</li>
<li>Una fila en blanco <b>no se genera</b>: solo sale en el cargador lo que tiene monto.</li></ul>` },

  { id: 'por-cc', grupo: 'Cargar apartados (áreas)', titulo: 'Apartados por centro de costo', para: 'todos', claves: 'seguros caracas bono utilidades centro costo completar regla 4',
    cuerpo: `<p>Algunos apartados (ej. Seguros Caracas, bono bimestral, utilidades) se escriben <b>por centro de costo</b>: traen una fila por cada centro.</p>
<ul><li>Escriba el monto de cada centro y deje en blanco los que no apliquen.</li>
<li>Si falta algún centro, pulse <b>Completar centros de costo</b>.</li>
<li>Si una parte va a otra cuenta, escríbala en <b>Cuenta (opcional)</b>.</li>
<li>En PERSONAL todo va así; en las demás áreas estos apartados salen abajo, en la sección «Por centro de costo».</li>
<li>Lo ideal es generarlos cuando estén todos los centros: si se genera con algunos, los que falten salen después como otro apartado.</li></ul>` },

  { id: 'recordatorios', grupo: 'Cargar apartados (áreas)', titulo: 'Recordatorios por correo', para: 'todos', claves: 'correo aviso recordatorio dias',
    cuerpo: `<p>Cada área puede recibir un correo con lo que le falta cargar, en los días que defina Contabilidad (ej. FIN = último día; FIN-2 = dos días antes).</p>
<p>Los envía el robot de correo. Si no le llegan, avise a Contabilidad (ver «El robot de correos»).</p>` },

  /* ============================================================ CONTABILIDAD: CIERRE */
  { id: 'datos-mes', grupo: 'Contabilidad: el apartado del mes', titulo: 'Datos del mes: mes, tasas y número de asiento', para: 'conta', claves: 'tasa bcv corporativa periodo asiento sfl numero',
    cuerpo: `<p>En <b>Inicio › Datos del mes</b> (o en Configuración):</p>
<ul><li><b>Mes del asiento</b>: el mes que se está cerrando.</li>
<li><b>Próximo asiento SFL</b>: el número que sigue en SFL (ej. CG00004015). Sube solo cada vez que se genera un cargador. Revíselo si se hizo un asiento a mano en SFL.</li>
<li><b>Tasa corporativa</b> (para apartados en Bs) y <b>Tasa BCV de cierre</b> (para apartados en $).</li></ul>
<p>Sin tasas no se puede generar el apartado.</p>` },

  { id: 'preparar', grupo: 'Contabilidad: el apartado del mes', titulo: 'Preparar el mes', para: 'conta', claves: 'preparar fijos obligatorios omitidos no aparece',
    cuerpo: `<p><b>Contabilidad › Preparar el mes</b> coloca en cada área, <b>sin monto</b>:</p>
<ul><li>Los marcados «Se repite cada mes» (fijos) y los obligatorios del mes.</li>
<li>En FIJOS, además, lo que se apartó el mes anterior.</li></ul>
<p>No duplica: si un apartado ya está en la lista o ya se generó este mes, no lo vuelve a poner. Al terminar muestra la lista de <b>lo que no se colocó y por qué</b> (inactivo, ya generado, no está en el catálogo…).</p>
<p class="muted">Si un fijo no aparece, revise en el catálogo que esté activo, en el área correcta y marcado «Se repite cada mes».</p>` },

  { id: 'generar', grupo: 'Contabilidad: el apartado del mes', titulo: 'Revisar y generar el apartado (también parcial)', para: 'conta', claves: 'generar cargador apartado parcial previa errores sin monto',
    cuerpo: `<ol><li><b>Contabilidad › Revisar y generar apartado</b>.</li>
<li>La vista previa muestra por casa: lo que se va a generar, los <b>errores</b> (hay que corregirlos antes) y lo que está <b>sin monto</b> (queda pendiente).</li>
<li>Pulse <b>Generar</b>: sale un cargador SFL por casa con el próximo número de asiento. Lo generado pasa a Vigentes y sale de «Cargar apartados».</li></ol>
<p><b>Apartados parciales:</b> se puede generar varias veces en el mes. Escriba solo los montos validados (ej. todo Tesorería), genere, y lo demás queda para el siguiente cargador. <b>Ojo:</b> se genera todo lo que tenga monto en todas las áreas; si no quiere que algo salga todavía, déjelo en blanco.</p>` },

  { id: 'acumulado', grupo: 'Contabilidad: el apartado del mes', titulo: 'Apartados que acumulan en el ejercicio (ej. auditoría)', para: 'conta', claves: 'acumulado ejercicio anual auditoria honorarios reversa reaparta',
    cuerpo: `<p>Para gastos anuales que se apartan por mes (ej. honorarios de auditoría externa $4,500 mensuales desde julio):</p>
<ol><li>En el catálogo, marque <b>«Acumula en el ejercicio»</b> y ponga el monto fijo mensual. El mes de inicio del ejercicio está en Configuración (JUL).</li>
<li>Cada mes el área escribe <b>solo el monto del mes</b> (4,500). En Cargar apartados, la columna del mes anterior muestra el acumulado hasta ese mes (ej. $18,000) con la marca <b>acumulado</b>.</li>
<li>Al generar, la herramienta <b>reversa</b> lo vigente del ejercicio (ej. 18,000 de julio a octubre) y <b>aparta el acumulado</b> nuevo (22,500) en el mismo cargador. La vista previa lo muestra: «Acumulado: 18,000 + 4,500 = 22,500».</li>
<li>Cuando llega la factura, se libera el acumulado completo de una vez.</li></ol>
<p class="muted">Solo suma lo vigente del ejercicio en curso. Para que tome lo de la carga inicial, ese apartado debe tener el mismo código del catálogo.</p>` },

  { id: 'tasa-cierre', grupo: 'Contabilidad: el apartado del mes', titulo: 'Preliminares a tasa de cierre', para: 'conta', claves: 'preliminar tasa cierre bcv corporativa reexpresar actualizar fecha sfl',
    cuerpo: `<p>Los apartados que se generan durante el mes (preliminares) salen con la tasa de ese momento. Al cierre:</p>
<ol><li>Coloque las tasas finales en <b>Datos del mes</b>: BCV de cierre y corporativa de cierre.</li>
<li><b>Contabilidad › Preliminares a tasa de cierre</b>: la vista previa muestra cada apartado con el monto antes, el nuevo y la diferencia.</li>
<li>Confirme. Los apartados en <b>$</b> conservan los dólares y se recalculan los Bs a la <b>BCV de cierre</b>; los de <b>Bs</b> conservan los bolívares y se recalculan los $ a la <b>corporativa de cierre</b>. También se actualiza el cargador guardado.</li>
<li>En SFL cambie la fecha de esos asientos y compare con el cargador descargado de nuevo (Cargadores SFL).</li></ol>
<p class="muted">Solo toca los apartados del mes, vigentes y sin marcar para liberar. No incluye la recuperación PRISMA ni la provisión semanal. Se puede repetir si cambian las tasas: con las mismas tasas no cambia nada.</p>` },

  { id: 'cargadores', grupo: 'Contabilidad: el apartado del mes', titulo: 'Cargadores SFL: descargar y subir', para: 'todos', claves: 'cargador excel sfl descargar subir asiento numero correo',
    cuerpo: `<p>Menú <b>Cargadores SFL</b>: todos los cargadores generados (apartados, liberaciones, provisión semanal, recuperación PRISMA), con su número, mes, montos y quién lo generó.</p>
<ul><li>Pulse el número para <b>descargar</b> el Excel y súbalo en SFL tal cual (hojas «Asiento» y «CARGADO»).</li>
<li>También se envía por correo a quienes estén en «Reciben el cargador SFL».</li></ul>` },

  { id: 'anulado', grupo: 'Contabilidad: el apartado del mes', titulo: 'Si un asiento se anuló en SFL', para: 'conta', claves: 'anular anulado sfl rehacer liberacion recuperacion devolver vigentes',
    cuerpo: `<p>Si anuló en SFL un asiento de <b>liberación</b> o de <b>recuperación PRISMA</b>:</p>
<ol><li>Vaya a <b>Cargadores SFL</b> y busque ese número.</li>
<li>Pulse <b>Anulado en SFL</b> y escriba la referencia de la anulación.</li></ol>
<p>En una liberación, los apartados vuelven a Vigentes para liberarlos de nuevo. En una recuperación, se anula y se puede volver a generar.</p>
<p class="muted">Nunca cambie estados directamente en la base de datos: use siempre estos botones para que todo cuadre.</p>` },

  /* ============================================================ VIGENTES Y LIBERACIÓN */
  { id: 'vigentes', grupo: 'Vigentes y liberación', titulo: 'Ver los apartados vigentes y el saldo por cuenta', para: 'todos', claves: 'vigentes saldo cuenta cuadre mayor filtro oficina excel',
    cuerpo: `<p>Menú <b>Vigentes y liberación</b>: todos los apartados abiertos de sus casas y áreas.</p>
<ul><li>Las cuatro cajas de arriba (gastos e ingresos en Bs y en $) filtran la tabla al pulsarlas. También puede filtrar por casa, área, mes o texto.</li>
<li><b>Saldo vigente por cuenta</b>: para comparar con el mayor. Puede verlo por cuenta del apartado, por cuenta de gasto o, en PRISMA, por oficina.</li>
<li><b>Descargar cuadre (Excel)</b> (Contabilidad): saldo por cuenta con columnas para el saldo del mayor, antigüedad y detalle.</li></ul>` },

  { id: 'liberar', grupo: 'Vigentes y liberación', titulo: 'Marcar y liberar', para: 'todos', claves: 'liberar marcar factura pago generar liberacion',
    cuerpo: `<ol><li>Cuando llegue la factura o el pago, marque ☑ el apartado en <b>Vigentes</b> (cada área marca los suyos).</li>
<li>Pulse <b>Generar liberación</b>: revise la vista previa y confirme.</li>
<li>Sale el cargador SFL de la liberación (invierte las mismas líneas del apartado, con la misma referencia, para que al agrupar por referencia en SFL el monto cierre).</li></ol>
<p class="muted">Si se equivocó al marcar, desmarque antes de generar. Si ya se generó y se anuló en SFL, vea «Si un asiento se anuló en SFL».</p>` },

  { id: 'modificar-monto', grupo: 'Vigentes y liberación', titulo: 'Cambiar el monto de un apartado (decisión de gerencia)', para: 'conta', claves: 'modificar monto cambiar gerencia fletes forest reverso diario mayor ajuste',
    cuerpo: `<p>En <b>Vigentes</b>, botón <b>Modificar</b> (debajo del monto en $). Escriba el monto nuevo y el motivo, pulse <b>Ver cálculo</b> y elija dónde está el asiento en SFL:</p>
<ul><li><b>En el diario</b>: usted lo corrige a mano en SFL. Aquí se corrigen las líneas del apartado y su cargador guardado (sin asiento nuevo); descárguelo de nuevo para comparar.</li>
<li><b>En el mayor</b>: sale un <b>cargador nuevo</b> con el reverso de lo asentado y el monto correcto, con la misma referencia (fuente del mes en curso). Súbalo a SFL.</li></ul>
<p>El monto nuevo se reparte en los mismos centros y cuentas, en la misma proporción y a la misma tasa. Al liberar se revierte el monto nuevo. Queda en la bitácora y en las observaciones del apartado.</p>
<p class="muted">Si el cargador del ajuste se anula en SFL, márquelo «Anulado en SFL» en Cargadores SFL: el apartado vuelve al monto anterior. No aplica a la recuperación PRISMA ni a apartados marcados para liberar.</p>` },

  { id: 'patente', grupo: 'Vigentes y liberación', titulo: 'Patente: compensado con el pago (y alcance)', para: 'conta', claves: 'patente compensa compensado pago pasivo alcance diferencia mayor menor',
    cuerpo: `<p>La patente no se libera: se cierra con el pago en la cuenta de pasivo. En Vigentes, en lugar de la casilla ☑, tiene el botón <b>Compensado con pago</b>:</p>
<ol><li>Escriba el <b>pago real</b> (viene con el monto apartado) y el asiento o referencia del pago.</li>
<li>Si es igual, se compensa sin cargador.</li>
<li>Si es distinto, sale un <b>cargador de alcance</b> por la diferencia, con las mismas cuentas, centros y referencia: pago mayor = más gasto contra el pasivo; pago menor = se reversa gasto. Descárguelo en Cargadores SFL y súbalo.</li></ol>
<p class="muted">Si ese alcance se anula en SFL, márquelo «Anulado en SFL»: la patente vuelve a Vigentes sin compensar.</p>` },

  { id: 'nomina', grupo: 'Vigentes y liberación', titulo: 'Liberación automática (nómina) y avisos de pago', para: 'conta', claves: 'nomina bono utilidades seguros automatica correo pago robot',
    cuerpo: `<ul><li>Los apartados con liberación <b>automática</b> (bono, utilidades, seguros) se liberan solos el día configurado (ej. FIN). También puede hacerlo a mano en <b>Contabilidad › Liberar nómina ahora</b>.</li>
<li>El robot revisa el correo de avisos de pago: marca ☑ lo que se pagó (o lo libera solo, si así está configurado) y avisa a Contabilidad.</li></ul>` },

  /* ============================================================ PROVISIÓN SEMANAL */
  { id: 'provision', grupo: 'Provisión semanal', titulo: 'Provisión semanal', para: 'conta', claves: 'provision semanal semana anular cargador',
    cuerpo: `<ol><li>Menú <b>Provisión semanal</b> → elija la semana.</li>
<li>Revise los montos sugeridos (25 %, 50 %, 75 % o 100 % acumulado del apartado anterior, según la semana) y confirme las tasas corporativa y BCV y el número SFL. Pulse <b>Generar cargador SFL</b> y confirme su contabilización después de registrarlo en SFL. Lleva la misma fuente y referencia del apartado.</li>
<li>Antes de la siguiente provisión o del apartado final, <b>anule en SFL</b> los asientos de la provisión y márquelos aquí con <b>Anulado en SFL</b>. La herramienta avisa si alguno falta por anular.</li></ol>` },

  /* ============================================================ RECUPERACIÓN PRISMA */
  { id: 'recup-real', grupo: 'Recuperación PRISMA', titulo: 'Recuperación de gastos reales', para: 'conta', claves: 'prisma recuperacion real facturacion vinculado datos of.01',
    cuerpo: `<ol><li>Menú <b>Recuperación PRISMA</b> (con la casa PRISMA) → elija el mes.</li>
<li>En «1. Recuperación de gastos reales», elija el <b>archivo de facturación vinculado</b>. Su navegador lee la hoja «DATOS OF.01» (no se sube el archivo completo).</li>
<li>Pulse <b>Ver cálculo</b>: verá el cargador de PRISMA (por cobrar a cada casa) y el de cada casa, y si cuadran.</li>
<li>Pulse <b>Generar cargadores</b>: salen a la vez el de PRISMA y el de FEBECA, BEVAL y SILLACA.</li></ol>
<p><b>Gastos puntuales</b> (ej. IMPROFUEGO): un cargo solo a una casa; escriba el monto en $, en Bs o en ambos.</p>` },

  { id: 'recup-ajustes', grupo: 'Recuperación PRISMA', titulo: 'Ajustes manuales y complementos', para: 'conta', claves: 'ajuste complemento diferencia saldo contabilidad',
    cuerpo: `<ul><li><b>Ajustes manuales</b>: si la data trae un monto que Contabilidad corrigió a mano, agréguelo (cuenta, centro, monto; negativo para restar). Se reparte con los porcentajes o completo a una casa.</li>
<li>Si la recuperación ya se generó, lo que agregue sale como <b>complemento</b> con la referencia «AJUSTE …», sin tocar lo generado.</li>
<li>Para rehacerla completa: anule sus cargadores en SFL y márquelos «Anulado en SFL».</li></ul>` },

  { id: 'recup-est', grupo: 'Recuperación PRISMA', titulo: 'Recuperación de estimados', para: 'conta', claves: 'estimados porcentajes 60 20',
    cuerpo: `<p>Sale del apartado del mes de PRISMA que ya está en la herramienta (gastos de centros 01, sin personal), repartido con los porcentajes de cada casa (ej. 60/20/20; vigilancia 100 % FEBECA). No hay que subir nada: genérelo cuando el apartado de PRISMA del mes esté listo.</p>` },

  { id: 'recup-serv', grupo: 'Recuperación PRISMA', titulo: 'Servicios de PRISMA (prestado y administrativo)', para: 'conta', claves: 'servicio prestado administrativo venta 1.3 1.1 1.5',
    cuerpo: `<ul><li><b>Servicio prestado</b> = venta del mes en $ × el % de cada casa (FEBECA 1,3 %, BEVAL y SILLACA 1,1 %).</li>
<li><b>Servicio administrativo</b> = 1,5 % de la recuperación real en Bs ÷ tasa BCV de cierre.</li></ul>
<ol><li>Genere primero la recuperación real del mes.</li>
<li>En «3. Servicios de PRISMA», escriba la venta del mes de cada casa → <b>Ver cálculo</b> → <b>Generar cargadores</b> (PRISMA y cada casa).</li></ol>
<p class="muted">Porcentajes, cuentas y referencias se cambian en Configuración de PRISMA (grupo Recuperación PRISMA).</p>` },

  /* ============================================================ CATÁLOGO */
  { id: 'nuevo-apartado', grupo: 'Catálogo y maestros', titulo: 'Crear un apartado nuevo', para: 'conta', claves: 'nuevo crear apartado catalogo formulario excel varios plantilla',
    cuerpo: `<p><b>Distribuciones › Apartados y su reparto › + Nuevo apartado</b>. Son 7 preguntas: nombre, área, gasto/ingreso y moneda, cuenta, dónde va (un centro, una distribución o por centro de costo), proveedor y si se repite cada mes.</p>
<ul><li>Si se parece a otro, elíjalo en «¿Se parece a otro?» y se copian sus datos.</li>
<li>La herramienta completa la cuenta del apartado, la liberación, el responsable y la referencia. Al crearlo se abre la ficha completa por si quiere ajustar algo.</li>
<li><b>Excel para varios</b>: descarga una plantilla con listas desplegables. Llénela y súbala en <b>Importar libro › Agregar sin borrar</b>.</li></ul>` },

  { id: 'cambiar-apartado', grupo: 'Catálogo y maestros', titulo: 'Cambiar un apartado del catálogo', para: 'conta', claves: 'cambiar area reparto fijo desactivar eliminar ficha regla distribucion',
    cuerpo: `<p>En <b>Apartados y su reparto</b>, elija el apartado de la lista. Verá en palabras cómo se reparte y un ejemplo por centro de costo.</p>
<ul><li>Puede cambiar el área, la cuenta, el reparto, si se repite cada mes, el monto fijo, la liberación, el proveedor y las instrucciones para el área.</li>
<li>Si cambia el <b>área</b>, lo que ya estaba en «Cargar apartados» del mes se muda a la pestaña nueva.</li>
<li>Los cambios aplican a lo que se genere desde ahora; lo ya registrado no cambia.</li>
<li>Para dejar de usarlo: márquelo inactivo. «Eliminar» solo si no tiene vigentes.</li></ul>` },

  { id: 'maestros', grupo: 'Catálogo y maestros', titulo: 'Distribuciones, colaboradores, cuentas y proveedores', para: 'conta', claves: 'porcentajes distribucion colaboradores centros costo plan cuentas rif proveedores terceros',
    cuerpo: `<ul><li><b>Porcentajes por distribución</b>: tablas de reparto (ej. IMA, ODZ). Deben sumar 100 %.</li>
<li><b>Colaboradores por centro de costo</b>: base de las distribuciones «según colaboradores». Actualícelo cuando cambie la nómina.</li>
<li><b>Plan de cuentas</b>: cuentas que puede usar el catálogo.</li>
<li><b>Proveedores (RIF)</b>: RIF y razón social; se eligen al crear apartados.</li></ul>` },

  { id: 'importar', grupo: 'Catálogo y maestros', titulo: 'Importar un libro de Excel', para: 'conta', claves: 'importar libro excel carga inicial agregar sin borrar maestros',
    cuerpo: `<p><b>Contabilidad › Importar libro</b>. Hay tres modos:</p>
<ul><li><b>Solo maestros</b>: reemplaza catálogo, centros, distribuciones, cuentas, terceros y responsables con los del archivo.</li>
<li><b>Agregar sin borrar</b> (el más seguro): solo agrega lo que no existe; lo que ya está se salta y se avisa. Úselo para cargas iniciales y la plantilla de apartados nuevos.</li>
<li><b>Carga inicial completa</b>: reemplaza todos los vigentes, liberados, cargas e historial de la casa. Solo para el arranque de una casa.</li></ul>` },

  /* ============================================================ CONFIGURACIÓN */
  { id: 'bitacora', grupo: 'Configuración y control', titulo: 'Bitácora de cambios', para: 'conta', claves: 'bitacora quien cuando cambios historial auditoria',
    cuerpo: `<p>Menú <b>Bitácora</b>: todo lo que se hace en la herramienta (cargas, generaciones, liberaciones, cambios de catálogo, importaciones). Filtre por fechas, usuario, acción o texto (un código, una cuenta, un ID).</p>` },

  { id: 'configuracion', grupo: 'Configuración y control', titulo: 'Configuración de la casa y responsables', para: 'conta', claves: 'configuracion parametros responsables areas que no aplican correos contabilidad',
    cuerpo: `<p>Menú <b>Configuración</b> (administradores):</p>
<ul><li><b>Parámetros de la casa</b>: mes, tasas, número de asiento, correos de Contabilidad, textos del asiento, «Áreas que no aplican a esta casa» (ej. PRISMA no usa FLETES ni REBATE).</li>
<li><b>Responsables por área</b>: quién entra a cargar (usuarios del área), a quién le llega el recordatorio, en qué días y si se envía.</li></ul>` },

  { id: 'robot', grupo: 'Configuración y control', titulo: 'El robot de correos', para: 'conta', claves: 'robot apps script correo no sale cola probarconexion activarrobot',
    cuerpo: `<p>Los correos (cargadores, recordatorios) y la revisión de avisos de pago los hace un robot de Google Apps Script.</p>
<ul><li>En <b>Contabilidad</b>, abajo, en «Correos · bandeja de salida», se ven los correos en cola y enviados.</li>
<li>Si aparece «Hay correos esperando hace más de 20 minutos»: en Apps Script ejecute <b>probarConexion</b> y luego <b>activarRobot</b>. Se activa <b>una sola vez</b>; después trabaja solo.</li>
<li>En el ambiente de pruebas los correos se quedan en cola: es normal.</li></ul>` },

  /* ============================================================ PREGUNTAS FRECUENTES */
  { id: 'faq-no-aparece', grupo: 'Preguntas frecuentes', titulo: 'No me aparece un apartado para cargar', para: 'todos', claves: 'no aparece falta lista fijo eprac',
    cuerpo: `<ul><li>Use <b>+ Agregar apartado</b> en su pestaña: si está en el catálogo y activo para su área, aparece en la lista.</li>
<li>Si no está, pida a Contabilidad que lo cree o revise su área en el catálogo.</li>
<li>Contabilidad: al «Preparar el mes» se muestra lo que no se colocó y el motivo.</li></ul>` },

  { id: 'faq-no-cuadra', grupo: 'Preguntas frecuentes', titulo: 'El saldo no cuadra con el mayor', para: 'conta', claves: 'cuadre diferencia saldo mayor no cuadra',
    cuerpo: `<ol><li>En Vigentes, revise el <b>Saldo vigente por cuenta</b> y descargue el <b>cuadre (Excel)</b>.</li>
<li>Busque apartados liberados en SFL y no en la herramienta (márquelos y libere, o use «Compensado con pago» en la patente).</li>
<li>Busque liberaciones anuladas en SFL que no se marcaron «Anulado en SFL».</li>
<li>En la Bitácora puede ver quién movió qué y cuándo.</li></ol>` },

  { id: 'faq-error', grupo: 'Preguntas frecuentes', titulo: 'Me salió un error al generar', para: 'conta', claves: 'error falta tasa cuenta no existe centro costo',
    cuerpo: `<ul><li><b>Falta la tasa</b>: complete las tasas del mes en Datos del mes.</li>
<li><b>La cuenta no existe</b>: créela en Plan de cuentas.</li>
<li><b>Centro de costo o distribución</b>: revise el reparto del apartado en el catálogo (allí se ve el motivo en rojo).</li>
<li><b>No hay apartados con monto</b>: no hay nada escrito en «Cargar apartados».</li></ul>` }
];
/* Sección de ayuda que abre el botón «?» según la pantalla. */
window.AYUDA_PANTALLA = { inicio: 'inicio', carga: 'cargar', vig: 'vigentes', conta: 'generar', prov: 'provision', recup: 'recup-real', bit: 'bitacora', carg: 'cargadores', dist: 'nuevo-apartado', cfg: 'configuracion', ayuda: 'que-es' };
