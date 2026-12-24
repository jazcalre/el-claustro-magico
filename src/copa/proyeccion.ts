// Datos de la ceremonia para el proyector y el control: tipos, consulta, avisos en tiempo real y precarga de imágenes.
import { useEffect, useRef, useState } from 'react';
import { sb } from '../remote';
import type { HouseId } from '../data';
import { call } from './api';

export type Modo = 'oficial' | 'ensayo';
export type Escena = 'bienvenida' | 'recuerdos' | 'custodia' | 'distinciones' | 'cuenta' | 'revelacion' | 'campeon';
export interface Ganador { id: string; nombre: string; label: string; casa: HouseId | null }
export interface Dist { id: string; titulo: string; descripcion: string; pulso: number; revelada: { ganadores: Ganador[]; dato: string } | null }
export interface Recuerdos { seg: number; base: number; desde: number | null; pausada: boolean }
export interface Lista { id: string; titulo: string; descripcion: string; activa: boolean; empatados: Ganador[]; ganadores: Ganador[]; dato: string; detalle?: string; falta?: string }
export interface Def { id: string; titulo: string; descripcion: string; activa: boolean; sin?: string[]; ids?: string[]; motivo?: string }
export interface Cer {
  server_now: number; modo?: Modo; ensayo?: boolean; activo?: boolean; escena: Escena; escena_at: number; cuenta_seg: number; fin_cuenta: number | null; revela_desde: number | null; sonido: boolean;
  casas: Record<HouseId, number> | null; campeon: { casas: HouseId[]; puntos: number; empate: boolean; nombres: string[]; profes: string[] } | null;
  dist: Dist | null; recuerdos: Recuerdos; galeria_at: string | null;
}
/** Lo que además recibe la Dirección. Las últimas cuatro llegan solo en la consulta completa. */
export interface CerAdmin extends Cer {
  version: number; proyector_visto_at: string | null; precarga: string | null; clave: string; proclamado_at: string | null;
  distincion: string | null; reveladas: string[]; omitidas: string[]; falta_sql: boolean;
  distinciones?: Lista[]; definiciones?: Def[]; pruebas?: { listas: number; total: number }; profes?: { id: string; nombre: string }[];
}
export interface Foto { id: string; src: string }
export interface Cromo { id: string; nombre: string; src: string | null; animado: boolean }
export interface Recursos { fotos: Foto[]; cromos: Record<string, string>; lista: Cromo[]; listo: boolean; fuente?: 'album' | 'diario'; pendientes?: number }

/** Consulta del proyector: sin credenciales, solo con su clave, y con corte para que una red colgada no lo deje mudo. */
export async function verProyector(q: Record<string, string | undefined>): Promise<any> {
  const qs = new URLSearchParams(); for (const [k, v] of Object.entries(q)) if (v) qs.set(k, v);
  const ctl = new AbortController(), corte = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch('/api/ceremonia?' + qs, { signal: ctl.signal, cache: 'no-store' }), j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || String(r.status)), { code: j.error });
    return j;
  } finally { clearTimeout(corte); }
}
/** Avisos en tiempo real, sin datos. El sondeo cubre si fallan. */
export function escuchar(cb: () => void): () => void {
  if (!sb) return () => { };
  try {
    const ch = sb.channel('claustro-ceremonia').on('broadcast', { event: 'cambio' }, cb);
    ch.subscribe();
    return () => { try { sb!.removeChannel(ch); } catch { /* ya cerrado */ } };
  } catch { return () => { }; }
}

export const fotoEn = (r: Recuerdos, t: number) => (r.pausada || !r.desde ? r.base : r.base + Math.max(0, Math.floor((t - r.desde) / (r.seg * 1000))));
export const fotoDe = (fotos: Foto[], i: number) => (fotos.length ? fotos[((i % fotos.length) + fotos.length) % fotos.length] : undefined);

const RENUEVA_MS = 4 * 3600e3;   // los links duran 6 h
/**
 * Fotografías y cromos. Los links cambian en cada consulta: se conserva el primero para no volver a descargar lo mismo.
 * Con `precargar` (el proyector) los cromos se bajan enteros antes de la ceremonia y ya no dependen de la conexión.
 */
export function useRecursos(o: { modo: Modo; k?: string; galeria_at?: string | null; enRecuerdos: boolean; precargar?: boolean; activo: boolean }) {
  const [r, setR] = useState<Recursos>({ fotos: [], cromos: {}, lista: [], listo: false });
  const urls = useRef(new Map<string, { src: string; t: number }>()), blobs = useRef(new Map<string, string>()), sig = useRef(0);
  useEffect(() => () => { blobs.current.forEach(u => URL.revokeObjectURL(u)); blobs.current.clear(); }, []);
  useEffect(() => {
    if (!o.activo) return;
    let vivo = true, timer = 0;
    const estable = (src: string) => { const c = src.split('?')[0], a = urls.current.get(c); if (a && Date.now() - a.t < RENUEVA_MS) return a.src; urls.current.set(c, { src, t: Date.now() }); return src; };
    const pedir = async () => {
      const n = ++sig.current; let ok = false;
      try {
        const j: { fotos: Foto[]; cromos: Cromo[]; fuente?: 'album' | 'diario'; pendientes?: number } = o.k ? await verProyector({ k: o.k, modo: o.modo, recursos: '1' }) : await call('/api/ceremonia', 'GET', undefined, undefined, `?modo=${o.modo}&recursos=1`);
        if (!vivo || n !== sig.current) return;
        ok = true;
        const lista = j.cromos.map(c => ({ ...c, src: c.src && estable(c.src) }));
        const deCromos = () => Object.fromEntries(lista.filter(c => c.src).map(c => [c.id, blobs.current.get(c.src!.split('?')[0]) || c.src!]));
        setR({ fotos: j.fotos.map(f => ({ id: f.id, src: estable(f.src) })), lista, cromos: deCromos(), listo: true, fuente: j.fuente, pendientes: j.pendientes });
        if (o.precargar) for (const c of lista) {
          const id = c.src?.split('?')[0];
          if (!id || blobs.current.has(id)) continue;
          try { const b = await (await fetch(c.src!)).blob(); if (!vivo) return; blobs.current.set(id, URL.createObjectURL(b)); setR(x => ({ ...x, cromos: deCromos() })); } catch { ok = false; /* se reintenta en la próxima vuelta; mientras tanto se usa el link */ }
        }
      } catch { /* sin conexión: queda lo que ya estaba */ }
      if (vivo) timer = window.setTimeout(pedir, !ok ? 8000 : o.enRecuerdos ? 45_000 : 180_000);
    };
    pedir();
    return () => { vivo = false; clearTimeout(timer); };
  }, [o.modo, o.k, o.galeria_at, o.enRecuerdos, o.activo]);
  const con = r.lista.filter(c => c.src);
  return { ...r, precarga: `${con.filter(c => blobs.current.has(c.src!.split('?')[0])).length}/${con.length}` };
}
