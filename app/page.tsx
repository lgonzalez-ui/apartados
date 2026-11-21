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
    {pruebas && <div className="ambiente">AMBIENTE DE PRUEBAS · los datos son una copia y los correos no se envían</div>}
    <header className={pruebas ? 'pruebas' : ''}>
      <img id="hLogo" className="h-logo" alt="" hidden />
      <h1>Apartados{pruebas ? ' · PRUEBAS' : ''}</h1>
      <select id="hEmp" className="sel-emp" title="Casa"></select>
      <span className="chip" id="hPer"></span>
      <span className="sp"></span>
      <span className="chip" id="hUser"></span>
      <a className="chip" href="/api/auth/signout" style={{ color: '#fff', textDecoration: 'none' }}>Salir</a>
    </header>
    <nav id="nav">
      <button data-v="inicio" className="on">Inicio</button>
      <button data-v="carga">Cargar apartados</button>
      <button data-v="vig">Vigentes y liberación</button>
      <button data-v="conta" id="navConta" style={{ display: 'none' }}>Contabilidad</button>
      <button data-v="carg">Cargadores SFL</button>
      <button data-v="dist" id="navDist" style={{ display: 'none' }}>Distribuciones</button>
      <button data-v="cfg" id="navCfg" style={{ display: 'none' }}>⚙ Configuración</button>
    </nav>
    <main>
      <div id="msg"></div>
      <section id="v-inicio"><div className="card empty">Cargando…</div></section>
      <section id="v-carga" hidden></section>
      <section id="v-vig" hidden></section>
      <section id="v-conta" hidden></section>
      <section id="v-carg" hidden></section>
      <section id="v-dist" hidden></section>
      <section id="v-cfg" hidden></section>
    </main>
    <div className="bar" id="bar" style={{ display: 'none' }}></div>
    <div className="modal-bg" id="modalBg"><div className="modal" id="modal"></div></div>
    <Puente />
    <Script src="/portal.js" strategy="afterInteractive" />
  </>);
}
