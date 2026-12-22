import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import Script from 'next/script';
import { authOptions } from '@/lib/auth';
import Puente from './Puente';

export const dynamic = 'force-dynamic';
// Las acciones del servidor (generar, liberar…) pueden tardar: hasta 60 s antes de cortarlas.
export const maxDuration = 60;

export default async function Inicio() {
  const s = await getServerSession(authOptions);
  if (!s?.user?.email) redirect('/entrar');
  const pruebas = String(process.env.AMBIENTE || '').toUpperCase() === 'PRUEBAS';
  return (<>
    <div className="loading" id="loading">Procesando…</div>
    {pruebas && <div className="ambiente">Ambiente de pruebas · los datos son una copia y los correos no se envían</div>}
    <div className="app" data-portal-version="61.3.12">
      <aside className="side">
        <button type="button" id="btnMenu" className="side-toggle" aria-controls="nav" aria-expanded="true" title="Plegar menú" aria-label="Plegar menú">‹</button>
        <div className="side-marca">
          <img id="hLogo" className="h-logo" alt="" hidden />
          <span className="side-app">Apartados Global</span>
        </div>
        <button id="hUnidad" className="btn unidad-switch" type="button">Cambiar unidad</button>
        <label className="side-lbl" htmlFor="hEmp">Casa</label>
        <select id="hEmp" className="sel-emp" title="Casa"></select>
        <nav id="nav">
          <button data-v="inicio" className="on" title="Inicio" aria-label="Inicio"><img className="nav-icon" src="/icons/icon-32.png" alt="" aria-hidden="true" /><span className="nav-label">Inicio</span></button>
          <button data-v="carga" title="Cargar apartados" aria-label="Cargar apartados"><img className="nav-icon" src="/icons/icon-67.png" alt="" aria-hidden="true" /><span className="nav-label">Cargar apartados</span></button>
          <button data-v="vig" title="Vigentes y liberación" aria-label="Vigentes y liberación"><img className="nav-icon" src="/icons/icon-234.png" alt="" aria-hidden="true" /><span className="nav-label">Vigentes y liberación</span></button>
          <button data-v="conta" id="navConta" style={{ display: 'none' }} title="Contabilidad" aria-label="Contabilidad"><img className="nav-icon" src="/icons/icon-51.png" alt="" aria-hidden="true" /><span className="nav-label">Contabilidad</span></button>
          <button data-v="correos" id="navCorreos" style={{ display: 'none' }} title="Correos enviados" aria-label="Correos enviados"><img className="nav-icon" src="/icons/icon-34.png" alt="" aria-hidden="true" /><span className="nav-label">Correos enviados</span></button>
          <button data-v="prov" id="navProv" style={{ display: 'none' }} title="Provisión semanal" aria-label="Provisión semanal"><img className="nav-icon" src="/icons/icon-54.png" alt="" aria-hidden="true" /><span className="nav-label">Provisión semanal</span></button>
          <button data-v="amort" id="navAmort" title="Amortización de cargos diferidos" aria-label="Amortización de cargos diferidos"><img className="nav-icon" src="/icons/icon-76.png" alt="" aria-hidden="true" /><span className="nav-label">Amortización de cargos diferidos</span></button>
          <button data-v="recup" id="navRecup" style={{ display: 'none' }} title="Recuperación PRISMA" aria-label="Recuperación PRISMA"><img className="nav-icon" src="/icons/icon-65.png" alt="" aria-hidden="true" /><span className="nav-label">Recuperación PRISMA</span></button>
          <button data-v="carg" title="Cargadores SFL" aria-label="Cargadores SFL"><img className="nav-icon" src="/icons/icon-123.png" alt="" aria-hidden="true" /><span className="nav-label">Cargadores SFL</span></button>
          <button data-v="reservas" id="navReservas" style={{ display: 'none' }} title="Reservas e impuestos semanales" aria-label="Reservas e impuestos semanales"><img className="nav-icon" src="/icons/icon-76.png" alt="" aria-hidden="true" /><span className="nav-label">Reservas e impuestos semanales</span></button>
          <button data-v="dist" id="navDist" style={{ display: 'none' }} title="Distribuciones" aria-label="Distribuciones"><img className="nav-icon" src="/icons/icon-157.png" alt="" aria-hidden="true" /><span className="nav-label">Distribuciones</span></button>
          <button data-v="bit" id="navBit" style={{ display: 'none' }} title="Bitácora" aria-label="Bitácora"><img className="nav-icon" src="/icons/icon-87.png" alt="" aria-hidden="true" /><span className="nav-label">Bitácora</span></button>
          <button data-v="cfg" id="navCfg" style={{ display: 'none' }} title="Configuración" aria-label="Configuración"><img className="nav-icon" src="/icons/icon-71.png" alt="" aria-hidden="true" /><span className="nav-label">Configuración</span></button>
          <button data-v="roles" id="navRoles" style={{ display: 'none' }}><span className="nav-label">Roles y accesos</span></button>
          <button data-v="ayuda" id="navAyuda" title="Ayuda" aria-label="Ayuda"><img className="nav-icon" src="/icons/icon-41.png" alt="" aria-hidden="true" /><span className="nav-label">Ayuda</span></button>
        </nav>
        <div className="side-user">
          <span id="hUser"></span>
          <a href="/api/auth/signout">Salir</a>
        </div>
      </aside>
      <div className="cuerpo">
        <header className={pruebas ? 'top pruebas' : 'top'}>
          <h1 id="hTitulo">Inicio</h1>
          <span className="sp"></span>
          {pruebas && <span className="chip chip-pruebas">Pruebas</span>}
          <span className="chip" id="hPer"></span>
          <button className="btn-ayuda" id="hAyuda" title="Ayuda de esta pantalla" aria-label="Ayuda de esta pantalla">?</button>
        </header>
        <main>
          <div id="msg"></div>
          <section id="v-inicio"><div className="card empty">Cargando…</div></section>
          <section id="v-carga" hidden></section>
          <section id="v-vig" hidden></section>
          <section id="v-conta" hidden></section>
          <section id="v-correos" hidden></section>
          <section id="v-prov" hidden></section>
          <section id="v-recup" hidden></section>
          <section id="v-amort" hidden></section>
          <section id="v-bit" hidden></section>
          <section id="v-carg" hidden></section>
          <section id="v-reservas" hidden></section>
          <section id="v-dist" hidden></section>
          <section id="v-cfg" hidden></section>
          <section id="v-roles" hidden></section>
          <section id="v-ayuda" hidden></section>
        </main>
      </div>
    </div>
    <div className="bar" id="bar" style={{ display: 'none' }}></div>
    <div className="modal-bg" id="modalBg"><div className="modal" id="modal"></div></div>
    <Puente />
    <Script src="/portal-v61312.js?v=61312" strategy="afterInteractive" />
  </>);
}
