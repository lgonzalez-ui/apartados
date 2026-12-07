'use client';
/** Expone las operaciones del servidor a la interfaz (public/portal.js). */
import { useEffect } from 'react';
import { rpc, misEmpresas, adminRpc } from './acciones';

export default function Puente() {
  useEffect(() => {
    const w = window as any;
    w.__rpc = rpc; w.__misEmpresas = misEmpresas; w.__adminRpc = adminRpc;
    if (typeof w.__alListo === 'function') w.__alListo();
  }, []);
  return null;
}
