// Torneo de Quidditch: reglas puras (sin base de datos), compartidas por el servidor y el juego del celular.
// El vuelo de cada Snitch sale de una fórmula cerrada: misma semilla, misma dificultad y mismo momento → misma posición.
// Así todos persiguen las mismas Snitches y el servidor puede comprobar dónde estaba cada una al momento de capturarla.
import { azar } from './_defensa.js';

export interface Dificultad { velocidad: number; mira: number; evasion: number }
export const NORMAL: Dificultad = { velocidad: 1, mira: 1, evasion: 1 };
export const Q = {
  CUENTA_MS: 5000, ANTICIPO_MS: 1500,   // cuenta regresiva y tiempo para que el aviso llegue a todos los celulares
  CIERRE_MS: 2500,                      // después del final se esperan las capturas que estaban en viaje
  PRIMERA_MS: 500, REAPARECE_MS: 900, MIN_MS: 200, PAUSA_MS: 450,
  MIRA: 0.105,                          // radio del área de captura, en radianes (unos 6°)
  TOL: 0.02,                            // margen por redondeos
  ADELANTO_MS: 400,
};
export const limpiarDificultad = (x: any): Dificultad => {
  const n = (v: any) => (Number.isFinite(Number(v)) && v !== null ? Math.round(Math.min(1.6, Math.max(0.5, Number(v))) * 100) / 100 : 1);
  return { velocidad: n(x?.velocidad), mira: n(x?.mira), evasion: n(x?.evasion) };
};
export const etapaDe = (durMs: number, ms: number) => Math.min(2, Math.max(0, Math.floor(ms / (durMs / 3))));

const suave = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const TRAMO = 1.9;                      // segundos de vuelo entre un cambio de rumbo y el siguiente

export interface Snitch { n: number; t0: number; f0: number; az0: number; el0: number; ruta: { az: number; el: number; dist: number }[]; fase: number }
export interface Punto { az: number; el: number; dist: number }

export class Vuelo {
  constructor(public seed: number, public durMs: number, public dif: Dificultad) { }

  /** Tiempo de vuelo acumulado: crece más rápido en cada etapa y sigue acelerando durante la última. */
  avance(ms: number) {
    const e = this.durMs / 3, a = Math.min(ms, e), b = Math.min(Math.max(ms - e, 0), e), c = Math.max(ms - 2 * e, 0);
    return (a * 0.85 + b * 1.55 + c * 1.75 + 0.3 * c * c / (2 * e)) / 1000 * this.dif.velocidad;
  }

  /** La Snitch número n nace siempre al mismo ángulo de la captura anterior: todos tienen que girar lo mismo. */
  crear(n: number, previa: { az: number; ct: number } | null): Snitch {
    const r = azar(this.seed ^ Math.imul(n + 1, 0x9E3779B1));
    const giro = n === 0 ? (r() - 0.5) * 0.9 : (r() < 0.5 ? -1 : 1) * (0.7 + 1.5 * r());
    const t0 = previa ? previa.ct + Q.REAPARECE_MS : Q.PRIMERA_MS, f0 = this.avance(t0);
    const ev = 0.7 + 0.3 * this.dif.evasion;
    const ruta: Punto[] = [{ az: 0, el: 0.02 + r() * 0.42, dist: 2.7 + r() * 0.9 }];
    let s = r() < 0.5 ? -1 : 1;
    for (let i = Math.ceil((this.avance(this.durMs) - f0) / TRAMO) + 2; i > 0; i--) {
      const a = ruta[ruta.length - 1];
      if (r() < 0.55) s = -s;
      ruta.push({ az: a.az + s * (0.34 + 0.42 * r()) * ev, el: -0.12 + 0.64 * r(), dist: 2.5 + 1.4 * r() });
    }
    return { n, t0, f0, az0: (previa?.az ?? 0) + giro, el0: ruta[0].el, ruta, fase: r() * 6.28 };
  }

  pos(s: Snitch, ms: number): Punto {
    const e = this.durMs / 3, m = Math.max(ms, s.t0);
    const v = this.avance(m) - s.f0, k = Math.min(s.ruta.length - 2, Math.floor(v / TRAMO)), f = v / TRAMO - k;
    // Etapa 1: vuelo parejo. Etapa 2: cambios de rumbo repentinos. Etapa 3: fintas cortas y vibración evasiva.
    const w2 = suave((m - e) / 1500), w3 = suave((m - 2 * e) / 1500);
    const p = suave(f / (1 - 0.42 * w2 - 0.08 * w3)), a = s.ruta[k], b = s.ruta[k + 1];
    const j = (0.012 + 0.03 * w3) * this.dif.evasion;
    return {
      az: s.az0 + a.az + (b.az - a.az) * p + Math.sin(v * 2.1 + s.fase) * 0.03 + Math.sin(v * 6.3 + s.fase * 2) * j,
      el: a.el + (b.el - a.el) * p + Math.sin(v * 2.9 + s.fase) * 0.035 + Math.cos(v * 5.1 + s.fase) * j,
      dist: a.dist + (b.dist - a.dist) * p,
    };
  }
}
export const angulo = (a: { az: number; el: number }, b: { az: number; el: number }) =>
  Math.acos(Math.min(1, Math.max(-1, Math.sin(a.el) * Math.sin(b.el) + Math.cos(a.el) * Math.cos(b.el) * Math.cos(a.az - b.az))));

export interface Captura { n: number; ct: number; az: number; el: number }

/** Lleva la cuenta de un jugador. `probar` valida una captura; `anotar` la suma y hace nacer la Snitch siguiente. */
export class Partido {
  cts: number[] = []; actual: Snitch;
  constructor(public vuelo: Vuelo, previas: number[] = []) { this.actual = vuelo.crear(0, null); previas.forEach(c => this.anotar(c)); }
  probar(c: Captura) {
    const s = this.actual;
    return c.n === s.n && Number.isInteger(c.ct) && c.ct >= s.t0 + Q.MIN_MS && c.ct < this.vuelo.durMs
      && Number.isFinite(c.az) && Number.isFinite(c.el) && angulo(c, this.vuelo.pos(s, c.ct)) <= Q.MIRA * this.vuelo.dif.mira + Q.TOL;
  }
  anotar(ct: number) { this.actual = this.vuelo.crear(this.actual.n + 1, { az: this.vuelo.pos(this.actual, ct).az, ct }); this.cts.push(ct); }
}

/** Capturas de un participante simulado de los ensayos: siempre las mismas para la misma partida. */
export function capturasSimuladas(seed: number, i: number, durMs: number) {
  const r = azar(seed ^ Math.imul(i + 11, 0x5bd1e995)), out: number[] = [], mano = 0.8 + r() * 0.7;
  for (let t = 1500 + r() * 2500; t < durMs; t += (2300 + r() * 3900) * mano) out.push(Math.round(t));
  return out;
}

/* ── Ranking ── */
export type Tipo = 'prof' | 'invitado' | 'admin' | 'simulado';
export interface Jug { id: string; nombre: string; label: string; casa: string | null; tipo: Tipo; sil?: number; prof?: string }
export interface Fila extends Jug { capturas: number; promedio: number | null; des?: { capturas: number; promedio: number | null } }
export interface Resultado { ranking: Fila[]; ganador: string | null; empate: string[] | null }

/** Tiempo promedio entre capturas (con una sola, lo que tardó en llegar). En centésimas: es lo que se muestra y lo que desempata. */
export const promedio = (cts: number[]) => (!cts.length ? null : Math.round((cts.length === 1 ? cts[0] : (cts[cts.length - 1] - cts[0]) / (cts.length - 1)) / 10) * 10);
const comparar = (a: { capturas: number; promedio: number | null }, b: { capturas: number; promedio: number | null }) => b.capturas - a.capturas || (a.promedio ?? 1e9) - (b.promedio ?? 1e9);

/** `base` es el ranking que terminó empatado: en un desempate solo se reordena la cima; el resto conserva su puesto. */
export function consolidar(jugs: Jug[], cts: Map<string, number[]>, base?: Fila[]): Resultado {
  const mide = (id: string) => { const c = [...(cts.get(id) || [])].sort((a, b) => a - b); return { capturas: c.length, promedio: promedio(c) }; };
  const juegan = new Set(jugs.map(j => j.id));
  const cima: Fila[] = base ? base.filter(f => juegan.has(f.id)).map(f => ({ ...f, des: mide(f.id) })) : jugs.map(j => ({ ...j, ...mide(j.id) }));
  const ord = (a: Fila, b: Fila) => (base ? comparar(a.des!, b.des!) : comparar(a, b));
  cima.sort((a, b) => ord(a, b) || a.nombre.localeCompare(b.nombre));
  const top = cima.filter(f => ord(f, cima[0]) === 0);
  return { ranking: [...cima, ...(base || []).filter(f => !juegan.has(f.id))], ganador: top.length === 1 ? top[0].id : null, empate: top.length > 1 ? top.map(f => f.id) : null };
}

/** Pasos de la revelación: 1 tercer puesto · 2 segundo · 3 ganador (o empate) · 4 ranking · 5 puntos. */
export function siguientePaso(r: Resultado, paso: number): number | null {
  if (r.empate) return paso < 3 ? 3 : null;
  for (let p = paso + 1; p <= 4; p++) if (p > 2 || r.ranking.length >= 4 - p) return p;
  return null;
}
