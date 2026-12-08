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
    <div className="app">
      <aside className="side">
        <button type="button" id="btnMenu" className="side-toggle" aria-controls="nav" aria-expanded="true" title="Plegar menú" aria-label="Plegar menú">‹</button>
        <div className="side-marca">
          <img id="hLogo" className="h-logo" alt="" hidden />
          <span className="side-app">Apartados contables</span>
        </div>
        <label className="side-lbl" htmlFor="hEmp">Casa</label>
        <select id="hEmp" className="sel-emp" title="Casa"></select>
        <nav id="nav">
          <button data-v="inicio" className="on">Inicio</button>
          <button data-v="carga">Cargar apartados</button>
          <button data-v="vig">Vigentes y liberación</button>
          <button data-v="conta" id="navConta" style={{ display: 'none' }}>Contabilidad</button>
          <button data-v="correos" id="navCorreos" style={{ display: 'none' }}>Correos enviados</button>
          <button data-v="prov" id="navProv" style={{ display: 'none' }}>Provisión semanal</button>
          <button data-v="recup" id="navRecup" style={{ display: 'none' }}>Recuperación PRISMA</button>
          <button data-v="carg">Cargadores SFL</button>
          <button data-v="reservas" id="navReservas" style={{ display: 'none' }}>Reservas e impuestos semanales</button>
          <button data-v="dist" id="navDist" style={{ display: 'none' }}>Distribuciones</button>
          <button data-v="bit" id="navBit" style={{ display: 'none' }}>Bitácora</button>
          <button data-v="cfg" id="navCfg" style={{ display: 'none' }}>Configuración</button>
          <button data-v="ayuda" id="navAyuda">Ayuda</button>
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
          <section id="v-bit" hidden></section>
          <section id="v-carg" hidden></section>
          <section id="v-reservas" hidden></section>
          <section id="v-dist" hidden></section>
          <section id="v-cfg" hidden></section>
          <section id="v-ayuda" hidden></section>
        </main>
      </div>
    </div>
    <div className="bar" id="bar" style={{ display: 'none' }}></div>
    <div className="modal-bg" id="modalBg"><div className="modal" id="modal"></div></div>
    <Puente />
    <Script src="/portal.js?v=53" strategy="afterInteractive" />
  </>);
}
