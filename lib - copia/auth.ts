/** Entrada con la cuenta Google corporativa (solo los dominios permitidos). */
import type { NextAuthOptions } from 'next-auth';
import { getServerSession } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import CredentialsProvider from 'next-auth/providers/credentials';
import { listaCorreos } from './util';

const dominios = () => String(process.env.DOMINIOS_PERMITIDOS || '').toLowerCase().split(/[,;\s]+/).filter(Boolean);
/** Entrada sin Google solo para probar en una computadora (nunca en Vercel). */
export const entradaLocal = () => (!process.env.VERCEL && process.env.ENTRADA_LOCAL ? process.env.ENTRADA_LOCAL.toLowerCase() : '');

export function correoPermitido(email: string): boolean {
  email = String(email || '').toLowerCase();
  if (listaCorreos(process.env.ADMINISTRADORES).indexOf(email) >= 0) return true;
  const d = dominios();
  return !!email && (!d.length || d.indexOf(email.split('@')[1]) >= 0);
}

const proveedores: NextAuthOptions['providers'] = [];
if (process.env.GOOGLE_CLIENT_ID) {
  proveedores.push(GoogleProvider({ clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET || '' }));
}
if (entradaLocal()) {
  proveedores.push(CredentialsProvider({
    id: 'local', name: 'Prueba local',
    credentials: { email: { label: 'Correo', type: 'email' } },
    async authorize(c) {
      const email = String(c?.email || entradaLocal()).toLowerCase();
      return correoPermitido(email) ? { id: email, email, name: email } : null;
    }
  }));
}

export const authOptions: NextAuthOptions = {
  providers: proveedores,
  session: { strategy: 'jwt', maxAge: 12 * 60 * 60 },
  pages: { signIn: '/entrar', error: '/entrar' },
  secret: process.env.NEXTAUTH_SECRET || (entradaLocal() ? 'solo-prueba-local' : undefined),
  callbacks: {
    async signIn({ user }) { return correoPermitido(user?.email || ''); }
  }
};

export async function usuarioActual(): Promise<string> {
  const s = await getServerSession(authOptions);
  const email = s?.user?.email?.toLowerCase();
  if (!email || !correoPermitido(email)) throw new Error('Su sesión venció. Vuelva a entrar.');
  return email;
}
