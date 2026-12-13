import { useEffect, useState } from 'react';
import { Prof, Post, seedProfs, SIL } from './data';
import { PHOTOS } from './assets/photos';

export type Stage = 'welcome' | 'gallery' | 'confirm' | 'declined' | 'sorting' | 'portrait' | 'done' | 'app';
export type Tab = 'inicio' | 'diario' | 'copa' | 'perfil';

export interface State {
  v: 2;
  profs: Prof[];
  me?: string;
  stage: Stage;
  tab: Tab;
  posts: Post[];
  reduce: boolean;
  eventStarted: boolean;
  justArrived?: string;
}

const now = Date.now();
export const seedPosts = (): Post[] => [
  { id: 'd1', by: 'p3', media: [{ type: 'image', src: PHOTOS.castle }], text: 'Se acerca la reapertura. Ya estoy practicando mi cara de profesora seria.', ago: 'Hace 2 h', t: now - 2 * 36e5, likes: ['p1', 'p2', 'p5', 'p7', 'p8', 'p9'], comments: [
    { by: 'p2', text: '¿Cara seria? Te doy diez minutos.' },
    { by: 'p9', text: 'Llevo los caramelos de Alquimia Dulce, avisen alergias.' },
    { by: 'p5', text: 'La enfermería ya está abierta por las dudas.' },
  ] },
  { id: 'd2', by: 'p8', media: [{ type: 'image', src: PHOTOS.hat }, { type: 'image', src: PHOTOS.candles }], text: 'Me dijeron que el Sombrero no acepta sobornos. Lo vamos a comprobar el 25.', ago: 'Hace 5 h', t: now - 5 * 36e5, likes: ['p3', 'p4'], comments: [
    { by: 'p6', text: 'Yo le ofrecería empanadas. Nadie se resiste.' },
  ] },
  { id: 'd3', by: 'p1', media: [], text: '¿Alguien sabe si en Hogwarts hay que llevar algo? Yo llevo el fernet y la vajilla que no combina.', ago: 'Ayer', t: now - 26 * 36e5, likes: ['p2', 'p3', 'p4', 'p6', 'p7'], comments: [
    { by: 'p7', text: 'Llevá también un vaso que no se rompa con hechizos.' },
    { by: 'p4', text: 'Las runas dicen que sí.' },
  ] },
  { id: 'd4', by: 'p6', media: [{ type: 'image', src: PHOTOS.candles }], text: 'Ensayo general de iluminación. Las velas son reales; el presupuesto, no tanto.', ago: 'Hace 2 días', t: now - 50 * 36e5, likes: ['p1', 'p9'], comments: [] },
];

export const initial = (): State => ({ v: 2, profs: seedProfs(), stage: 'welcome', tab: 'inicio', posts: seedPosts(), reduce: false, eventStarted: false });

const KEY = 'claustro-magico-v1';
function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as any;
      if (s && Array.isArray(s.profs)) {
        // v1 → v2: siluetas nuevas y marcos por perfil
        if (s.v === 1) s.profs = s.profs.map((p: Prof, i: number) => ({ ...p, silhouette: SIL[i % 9], frame: i % 3 }));
        return { ...initial(), ...s, v: 2 };
      }
    }
  } catch { /* sin almacenamiento: seguimos en memoria */ }
  return initial();
}

export function useStore() {
  const [s, set] = useState<State>(load);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* lleno o bloqueado */ }
  }, [s]);
  return [s, set] as const;
}

export const updProf = (s: State, id: string, p: Partial<Prof>): State => ({
  ...s, profs: s.profs.map(x => (x.id === id ? { ...x, ...p } : x)),
});

// Reduce una imagen elegida por el usuario a un tamaño razonable antes de guardarla en el navegador.
export function shrinkImage(file: File, max = 720): Promise<string> {
  return new Promise((res, rej) => {
    if (!file.type.startsWith('image/')) return rej(new Error('El archivo no es una imagen.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('No pudimos leer esa imagen.')); };
    img.src = url;
  });
}
