'use client';
import { signIn } from 'next-auth/react';
import { useState } from 'react';

export default function BotonEntrar({ google, local }: { google: boolean; local: string }) {
  const [email, setEmail] = useState(local);
  return (<>
    {google ? <button className="btn pri google" onClick={() => signIn('google', { callbackUrl: '/' })}>Entrar con Google</button> : null}
    {local ? <form onSubmit={e => { e.preventDefault(); signIn('local', { email, callbackUrl: '/' }); }} style={{ marginTop: 18 }}>
      <p className="muted">Entrada de prueba (solo en esta computadora)</p>
      <input value={email} onChange={e => setEmail(e.target.value)} style={{ width: '100%' }} />
      <button className="btn google" type="submit">Entrar como este correo</button>
    </form> : null}
  </>);
}
