// Defensa contra las Artes Oscuras: reglas puras (sin base de datos), compartidas por el servidor y el juego.
// El servidor es la autoridad: el poder mágico, la vitalidad, las caídas y los rescates salen siempre de
// volver a reproducir los eventos guardados, en el orden del reloj común. Un evento inválido se ignora.
// Este archivo no importa nada: el juego del celular lo usa tal cual para generar las mismas criaturas.

export type TipoCriatura = 'duende' | 'arana' | 'dementor';
export type Hechizo = 'stupefy' | 'patronum';
export const CRIATURAS: Record<TipoCriatura, { pm: number; dano: number; golpes: number; hechizo: Hechizo; nombre: string }> = {
  duende: { pm: 10, dano: 5, golpes: 1, hechizo: 'stupefy', nombre: 'Duendecillo' },
  arana: { pm: 25, dano: 15, golpes: 3, hechizo: 'stupefy', nombre: 'Acromántula' },
  dementor: { pm: 50, dano: 25, golpes: 1, hechizo: 'patronum', nombre: 'Dementor' },
};
export const R = {
  VIT: 100, REVIVE: 50, CAIDO_MS: 10_000, RESCATE_PM: 30, MAX_BONIF: 2,
  PROTEGO_MS: 2000, PROTEGO_CD: 5000, PATRONUM_CD: 2200, CUENTA_MS: 5000, MARGEN_MS: 1500,
  TOL_GOLPE: 1600,          // diferencia aceptada entre el momento del ataque y el reporte del celular
  TOL_RELOJ: 5000,          // un evento no puede venir con una hora muy distinta a la del servidor
  MS_POR_GOLPE: 180,        // tiempo mínimo entre la aparición y la derrota, por impacto
  GRACIA_FIN: 1200,         // la criatura que se va al terminar su etapa todavía puede caer un instante
};

/* ── Criaturas de la partida: iguales para todos los jugadores (misma semilla) ── */
export interface Criatura { id: number; tipo: TipoCriatura; t: number; az: number; el: number; dist: number; a0: number; per: number; fin: number; g: number }
export function azar(seed: number) {
  let s = seed | 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const etapas = (durMs: number) => { const e = Math.round(durMs / 3); return [{ tipo: 'duende' as const, desde: 0, hasta: e }, { tipo: 'arana' as const, desde: e, hasta: 2 * e }, { tipo: 'dementor' as const, desde: 2 * e, hasta: durMs }]; };
export const etapaEn = (durMs: number, ms: number) => etapas(durMs).findIndex(e => ms >= e.desde && ms < e.hasta);

export function plan(seed: number, durMs: number): Criatura[] {
  const r = azar(seed), out: Criatura[] = [];
  const entre = (a: number, b: number) => a + (b - a) * r();
  const P: Record<TipoCriatura, { primero: number; intervalo: [number, number]; a0: [number, number]; per: [number, number]; el: [number, number]; dist: [number, number]; cierre: number }> = {
    duende: { primero: 1400, intervalo: [1600, 2400], a0: [3600, 5000], per: [4300, 5300], el: [0.05, 0.5], dist: [3.5, 5.5], cierre: 2600 },
    arana: { primero: 900, intervalo: [2700, 3700], a0: [4600, 6000], per: [4800, 5800], el: [-0.5, -0.22], dist: [4.5, 6.5], cierre: 3600 },
    dementor: { primero: 3000, intervalo: [2900, 3700], a0: [4000, 5000], per: [3900, 4700], el: [-0.02, 0.22], dist: [6.5, 8.5], cierre: 4000 },
  };
  let id = 0;
  for (const e of etapas(durMs)) {
    const p = P[e.tipo];
    let t = e.desde + p.primero, n = 0;
    while (t < e.hasta - p.cierre) {
      // Dificultad creciente: a medida que avanza la etapa, aparecen más seguido y atacan antes.
      const prog = (t - e.desde) / (e.hasta - e.desde);
      const ritmo = 1 - (e.tipo === 'dementor' ? 0.45 : 0.3) * prog;
      // Las tres primeras aparecen por delante; después, en cualquier dirección.
      const az = n < 3 ? (r() - 0.5) * 1.6 : r() * Math.PI * 2 - Math.PI;
      // En la segunda mitad llegan dementores más poderosos que resisten el primer Patronum.
      const g = e.tipo === 'dementor' && prog > 0.45 ? 2 : CRIATURAS[e.tipo].golpes;
      out.push({ id: id++, tipo: e.tipo, t: Math.round(t), az, el: entre(...p.el), dist: entre(...p.dist), a0: Math.round(entre(...p.a0) * (0.6 + 0.4 * ritmo)), per: Math.round(entre(...p.per) * (0.6 + 0.4 * ritmo)), fin: e.hasta, g });
      t += entre(...p.intervalo) * ritmo; n++;
    }
  }
  return out;
}
/** Momento (ms de partida) del ataque número k de una criatura, o null si ya terminó su etapa. */
export const ataqueEn = (c: Criatura, k: number) => { const t = c.t + c.a0 + k * c.per; return k >= 0 && Number.isInteger(k) && t < c.fin ? t : null; };

/* ── Reproducción de eventos ── */
export interface Evento { id?: number; jugador: string; tipo: 'derrota' | 'golpe' | 'protego' | 'episkey'; clave: string; datos: any; ct: number }
export interface Stats {
  vit: number; pm: number; kills: number; dementores: number; rescates: number; dano: number; caidas: number; bonif: number;
  caido: number | null; protego: number; derrotadas: Set<number>; rescatadoPor: { por: string; ct: number } | null;
}
const nuevo = (): Stats => ({ vit: R.VIT, pm: 0, kills: 0, dementores: 0, rescates: 0, dano: 0, caidas: 0, bonif: 0, caido: null, protego: -1e9, derrotadas: new Set(), rescatadoPor: null });

export function simular(seed: number, durMs: number, jugadores: string[], eventos: Evento[], hasta = Infinity) {
  const C = plan(seed, durMs), byId = new Map(C.map(c => [c.id, c]));
  const st = new Map(jugadores.map(j => [j, nuevo()]));
  const limite = Math.min(hasta, durMs);
  const revivir = (ct: number) => { for (const s of st.values()) if (s.caido != null && ct >= s.caido + R.CAIDO_MS) { s.caido = null; s.vit = R.REVIVE; } };
  const ev = [...eventos].sort((a, b) => a.ct - b.ct || (a.id || 0) - (b.id || 0));
  const aceptados = new Set<string>();
  for (const e of ev) {
    if (e.ct > limite || e.ct < 0) continue;
    revivir(e.ct);
    const s = st.get(e.jugador);
    if (!s || s.caido != null) continue;           // incapacitado: no ataca, no recibe más daño, no rescata
    const d = e.datos || {};
    if (e.tipo === 'derrota') {
      const c = byId.get(Number(d.c));
      if (!c || s.derrotadas.has(c.id)) continue;
      const info = CRIATURAS[c.tipo];
      if (d.h !== info.hechizo) continue;
      if (e.ct < c.t + c.g * R.MS_POR_GOLPE || e.ct > c.fin + R.GRACIA_FIN) continue;
      s.derrotadas.add(c.id); s.kills++; s.pm += info.pm; if (c.tipo === 'dementor') s.dementores++;
      aceptados.add(e.clave);
    } else if (e.tipo === 'golpe') {
      const c = byId.get(Number(d.c));
      if (!c || s.derrotadas.has(c.id)) continue;
      const T = ataqueEn(c, Number(d.k));
      if (T == null || Math.abs(e.ct - T) > R.TOL_GOLPE) continue;
      if (T - s.protego <= R.PROTEGO_MS + 250 && T >= s.protego - 250) continue;   // Protego lo detuvo
      const dmg = CRIATURAS[c.tipo].dano;
      s.vit -= dmg; s.dano += dmg;
      if (s.vit <= 0) { s.vit = 0; s.caido = e.ct; s.caidas++; }
      aceptados.add(e.clave);
    } else if (e.tipo === 'protego') {
      if (e.ct - s.protego < R.PROTEGO_CD - 300) continue;
      s.protego = e.ct; aceptados.add(e.clave);
    } else if (e.tipo === 'episkey') {
      const o = st.get(String(d.obj));
      if (!o || o === s || o.caido == null || Number(d.n) !== o.caidas) continue;
      o.caido = null; o.vit = R.REVIVE; o.rescatadoPor = { por: e.jugador, ct: e.ct };
      s.rescates++;
      if (o.bonif < R.MAX_BONIF) { o.bonif++; s.pm += R.RESCATE_PM; }
      aceptados.add(e.clave);
    }
  }
  if (limite !== Infinity) revivir(limite);
  return { st, aceptados, criaturas: C };
}

/* ── Ranking, desempate y reconocimientos ── */
export interface Fila { id: string; nombre: string; label: string; casa: string | null; tipo: 'prof' | 'invitado' | 'admin'; sil?: number; pm: number; kills: number; dementores: number; rescates: number; dano: number; caidas: number }
export const ordenar = (a: Fila, b: Fila) => b.pm - a.pm || b.kills - a.kills || a.dano - b.dano;
export function consolidar(filas: Fila[]) {
  const ranking = [...filas].sort((a, b) => ordenar(a, b) || a.nombre.localeCompare(b.nombre));
  const top = ranking[0];
  const empatados = top ? ranking.filter(f => ordenar(f, top) === 0) : [];
  const mejor = (k: (f: Fila) => number, min = false, exigir = true) => {
    const vals = ranking.map(k); const v = min ? Math.min(...vals) : Math.max(...vals);
    if (!ranking.length || (exigir && !min && v <= 0)) return [];
    return ranking.filter(f => k(f) === v).map(f => f.id);   // ya vienen ordenados por poder mágico
  };
  return {
    ranking,
    ganador: empatados.length === 1 ? top.id : null,
    empate: empatados.length > 1 ? empatados.map(f => f.id) : null,
    honores: {
      maestro: empatados.length === 1 ? [top.id] : empatados.map(f => f.id),
      guardian: mejor(f => f.rescates),
      inquebrantable: mejor(f => f.dano, true),
      cazador: mejor(f => f.dementores),
    },
  };
}
export interface Resultado extends ReturnType<typeof consolidar> { at: string; tipo: string }
export interface PartidaMin { id: string; tipo: string; estado: string; resultado: Resultado | null; fin_at: string | null; desempate_de: string | null; created_at?: string }
/** Ganador final de la misión: el de la partida oficial o, si empató, el del último desempate resuelto. */
export function ganadorFinal(oficialId: string | null | undefined, partidas: PartidaMin[]): { id: string; fila: Fila; at: string; partida: string } | null {
  if (!oficialId) return null;
  const of = partidas.find(p => p.id === oficialId && p.estado === 'finalizada' && p.resultado);
  if (!of) return null;
  const desde = (p: PartidaMin) => ({ id: p.resultado!.ganador!, fila: p.resultado!.ranking.find(f => f.id === p.resultado!.ganador)!, at: p.fin_at || p.resultado!.at, partida: p.id });
  if (of.resultado!.ganador) return desde(of);
  const des = partidas.filter(p => p.tipo === 'desempate' && p.desempate_de === oficialId && p.estado === 'finalizada' && p.resultado?.ganador)
    .sort((a, b) => Date.parse(b.fin_at || '') - Date.parse(a.fin_at || ''));
  return des[0] ? desde(des[0]) : null;
}
