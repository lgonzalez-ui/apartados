import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions, entradaLocal } from '@/lib/auth';
import BotonEntrar from './BotonEntrar';

export const dynamic = 'force-dynamic';

export default async function Entrar({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const s = await getServerSession(authOptions);
  if (s?.user?.email) redirect('/');
  const { error } = await searchParams;
  const google = !!process.env.GOOGLE_CLIENT_ID;
  return (
    <div className="entrar"><div className="card">
      <h1>Apartados Global</h1>
      <p className="muted">Entre con su cuenta de la empresa.</p>
      <div className="logos-entrar">
        {['febeca', 'beval', 'sillaca', 'prisma', 'mundial', 'cofersa'].map(k => <img key={k} src={`/marcas/${k}-color.png`} alt={k.toUpperCase()} />)}
      </div>
      {error ? <div className="msg err" style={{ marginTop: 12 }}>{error === 'AccessDenied' ? 'Ese correo no tiene acceso. Use su cuenta de la empresa.' : 'No se pudo entrar. Intente de nuevo.'}</div> : null}
      <BotonEntrar google={google} local={entradaLocal()} />
      {!google && !entradaLocal() ? <p className="msg err" style={{ marginTop: 12 }}>Falta configurar la entrada con Google (GOOGLE_CLIENT_ID).</p> : null}
    </div></div>
  );
}
