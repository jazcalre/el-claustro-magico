// Sonidos originales, sintetizados en el momento con Web Audio (no hay archivos de terceros).
type Ctx = AudioContext;
let ctx: Ctx | null = null, master: GainNode | null = null, ruido: AudioBuffer | null = null, ambiente: { stop: () => void; set: (frio: number) => void } | null = null;
let activo = true;

export function iniciarAudio() {
  try {
    if (!ctx) {
      const A = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!A) return;
      ctx = new A() as Ctx;
      master = ctx.createGain(); master.gain.value = 0.8;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
      master.connect(comp).connect(ctx.destination);
      ruido = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = ruido.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch { /* sin audio */ }
}
export const silenciar = (b: boolean) => { activo = !b; if (master) master.gain.value = b ? 0 : 0.8; };
export function cerrarAudio() { try { ambiente?.stop(); ambiente = null; ctx?.close(); } catch { } ctx = null; master = null; }

const ok = () => !!(ctx && master && activo);
function salida(pan = 0, vol = 1) {
  const g = ctx!.createGain(); g.gain.value = vol;
  if (typeof (ctx as any).createStereoPanner === 'function') { const p = ctx!.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p).connect(master!); }
  else g.connect(master!);
  return g;
}
function env(g: GainNode, t: number, a: number, d: number, peak = 1, sus = 0) {
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sus), t + a + d);
}
function osc(type: OscillatorType, f0: number, f1: number, dur: number, out: AudioNode, vol = 0.4, a = 0.005, t0 = 0) {
  const t = ctx!.currentTime + t0, o = ctx!.createOscillator(), g = ctx!.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, a, dur, vol); o.connect(g).connect(out); o.start(t); o.stop(t + a + dur + 0.05);
  return o;
}
function soplo(dur: number, out: AudioNode, { f0 = 800, f1 = 3000, q = 1.5, vol = 0.4, a = 0.01, tipo = 'bandpass' as BiquadFilterType, t0 = 0 } = {}) {
  const t = ctx!.currentTime + t0, s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain();
  s.buffer = ruido; s.loop = true; f.type = tipo; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  env(g, t, a, dur, vol); s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + a + dur + 0.05);
}

export const S = {
  stupefy() { if (!ok()) return; const o = salida(0, 0.9); soplo(0.28, o, { f0: 600, f1: 4200, q: 3, vol: 0.5 }); osc('sawtooth', 900, 140, 0.25, o, 0.18); osc('sine', 1800, 400, 0.18, o, 0.2); },
  impacto(pan = 0) { if (!ok()) return; const o = salida(pan, 0.9); soplo(0.18, o, { f0: 2500, f1: 300, q: 0.8, vol: 0.55, tipo: 'lowpass' }); osc('sine', 180, 50, 0.22, o, 0.6); },
  derrota(pan = 0) { if (!ok()) return; const o = salida(pan, 0.8); [880, 1175, 1568, 2093].forEach((f, i) => osc('sine', f, f * 1.01, 0.4, o, 0.18, 0.004, i * 0.05)); soplo(0.7, o, { f0: 6000, f1: 1500, q: 0.6, vol: 0.25, tipo: 'highpass' }); },
  protego() { if (!ok()) return; const o = salida(0, 0.7); [523, 659, 784, 1047].forEach((f, i) => { osc('triangle', f, f * 1.003, 1.6, o, 0.12, 0.08, i * 0.02); osc('sine', f * 2.01, f * 2, 1.2, o, 0.05, 0.1); }); soplo(0.6, o, { f0: 3000, f1: 8000, q: 2, vol: 0.15 }); },
  bloqueo(pan = 0) { if (!ok()) return; const o = salida(pan, 0.8); osc('triangle', 1400, 1300, 0.35, o, 0.3); osc('sine', 700, 690, 0.5, o, 0.25); },
  patronum() { if (!ok()) return; const o = salida(0, 1); soplo(1.4, o, { f0: 300, f1: 6000, q: 0.7, vol: 0.4, a: 0.05 }); [392, 523, 659, 784, 1046].forEach((f, i) => osc('sine', f, f, 1.8, o, 0.14, 0.12, i * 0.06)); osc('triangle', 196, 196, 2, o, 0.2, 0.2); },
  aviso(tipo: string, pan = 0) {
    if (!ok()) return; const o = salida(pan, 0.9);
    if (tipo === 'duende') { for (let i = 0; i < 5; i++) osc('square', 1800 + Math.random() * 900, 2600 + Math.random() * 600, 0.05, o, 0.08, 0.002, i * 0.07); }
    else if (tipo === 'arana') { soplo(0.7, o, { f0: 5000, f1: 2500, q: 4, vol: 0.35 }); for (let i = 0; i < 8; i++) soplo(0.02, o, { f0: 3000, f1: 2000, q: 8, vol: 0.4, t0: 0.06 * i }); }
    else { soplo(1.2, o, { f0: 300, f1: 120, q: 6, vol: 0.5, a: 0.3 }); osc('sawtooth', 70, 55, 1.2, o, 0.12, 0.3); soplo(1.0, o, { f0: 1800, f1: 900, q: 9, vol: 0.18, a: 0.4 }); }
  },
  dano() { if (!ok()) return; const o = salida(0, 1); osc('sine', 110, 40, 0.4, o, 0.8); soplo(0.3, o, { f0: 1200, f1: 200, q: 0.5, vol: 0.5, tipo: 'lowpass' }); osc('square', 80, 60, 0.15, o, 0.15); },
  caida() { if (!ok()) return; const o = salida(0, 0.9); osc('sawtooth', 220, 55, 2.2, o, 0.18, 0.05); osc('sine', 330, 82, 2.4, o, 0.2, 0.05); soplo(2, o, { f0: 900, f1: 120, q: 3, vol: 0.2 }); },
  rescate() { if (!ok()) return; const o = salida(0, 0.9); [659, 880, 1109, 1319, 1760].forEach((f, i) => osc('sine', f, f, 1.3, o, 0.16, 0.01, i * 0.08)); soplo(1.2, o, { f0: 2000, f1: 7000, q: 1, vol: 0.18, a: 0.2 }); },
  alerta() { if (!ok()) return; const o = salida(0, 0.7); [0, 0.22].forEach(t => osc('triangle', 988, 988, 0.16, o, 0.25, 0.005, t)); },
  boton() { if (!ok()) return; osc('sine', 660, 990, 0.08, salida(0, 0.4), 0.2); },
  cuenta(n: number) { if (!ok()) return; const o = salida(0, 0.8); osc('triangle', n ? 440 : 880, n ? 440 : 880, n ? 0.2 : 0.7, o, 0.35); if (!n) soplo(0.8, o, { f0: 400, f1: 4000, q: 0.8, vol: 0.3 }); },
  tic(fuerte = false) { if (!ok()) return; const o = salida(0, 0.6); osc('square', fuerte ? 1500 : 1100, fuerte ? 1500 : 1100, 0.03, o, 0.15); osc('sine', 60, 40, 0.18, o, fuerte ? 0.6 : 0.35, 0.005, 0.05); },
  llegadaDementores() {
    if (!ok()) return; const o = salida(0, 1);
    soplo(3.5, o, { f0: 120, f1: 2400, q: 1.2, vol: 0.5, a: 2.5, tipo: 'bandpass' });
    osc('sawtooth', 55, 41, 4, o, 0.22, 1.2); osc('sine', 82, 61, 4, o, 0.3, 1.5);
    for (let i = 0; i < 6; i++) soplo(0.9, o, { f0: 2500 + Math.random() * 2000, f1: 900, q: 12, vol: 0.12, a: 0.3, t0: 0.4 + i * 0.45 });
  },
  fin() { if (!ok()) return; const o = salida(0, 1); [261, 392, 523, 659, 784].forEach((f, i) => osc('triangle', f, f, 2.6, o, 0.14, 0.3, i * 0.12)); soplo(2.5, o, { f0: 200, f1: 5000, q: 0.6, vol: 0.2, a: 0.8 }); },
  ambiente(frio = 0) {
    if (!ok() || ambiente) { ambiente?.set(frio); return; }
    const t = ctx!.currentTime, g = ctx!.createGain(); g.gain.value = 0; g.connect(master!);
    g.gain.linearRampToValueAtTime(0.16, t + 3);
    const a = ctx!.createOscillator(), b = ctx!.createOscillator(), f = ctx!.createBiquadFilter();
    a.type = 'sawtooth'; b.type = 'sawtooth'; a.frequency.value = 55; b.frequency.value = 55.4; f.type = 'lowpass'; f.frequency.value = 260; f.Q.value = 2;
    const s = ctx!.createBufferSource(); s.buffer = ruido; s.loop = true; const fn = ctx!.createBiquadFilter(); fn.type = 'bandpass'; fn.frequency.value = 500; fn.Q.value = 0.7;
    const gn = ctx!.createGain(); gn.gain.value = 0.15;
    a.connect(f); b.connect(f); f.connect(g); s.connect(fn).connect(gn).connect(g);
    a.start(); b.start(); s.start();
    ambiente = {
      stop: () => { try { g.gain.linearRampToValueAtTime(0, ctx!.currentTime + 1.2); setTimeout(() => { a.stop(); b.stop(); s.stop(); }, 1400); } catch { } },
      set: (x: number) => { try { f.frequency.linearRampToValueAtTime(260 - x * 140, ctx!.currentTime + 2); fn.frequency.linearRampToValueAtTime(500 + x * 1400, ctx!.currentTime + 2); gn.gain.linearRampToValueAtTime(0.15 + x * 0.35, ctx!.currentTime + 2); a.frequency.linearRampToValueAtTime(55 - x * 14, ctx!.currentTime + 3); b.frequency.linearRampToValueAtTime(55.4 - x * 14, ctx!.currentTime + 3); } catch { } },
    };
    ambiente.set(frio);
  },
  pararAmbiente() { ambiente?.stop(); ambiente = null; },
};
export const vibrar = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { } };
/** Piezas para los sonidos de otras experiencias (Torneo de Quidditch). */
export { ok as hayAudio, osc, salida, soplo };
