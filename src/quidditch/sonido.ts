// Sonidos del torneo, sintetizados en el momento con las piezas de Defensa (no hay archivos de terceros).
import { hayAudio, osc, salida, soplo } from '../defensa/sonido';

export { cerrarAudio, iniciarAudio, S, silenciar, vibrar } from '../defensa/sonido';
export const Sq = {
  /** Batir de alas: se oye del lado donde está la Snitch y más fuerte cuanto más cerca de la mira. */
  aleteo(pan: number, vol: number) { if (!hayAudio()) return; const o = salida(pan, vol); for (let i = 0; i < 3; i++) soplo(0.022, o, { f0: 2600, f1: 1300, q: 2.4, vol: 0.5, a: 0.006, t0: i * 0.045 }); osc('sine', 3100, 3300, 0.1, o, 0.02, 0.02); },
  aparece(pan: number) { if (!hayAudio()) return; const o = salida(pan, 0.6); [1568, 2093, 2637].forEach((f, i) => osc('sine', f, f, 0.3, o, 0.1, 0.004, i * 0.05)); },
  captura() { if (!hayAudio()) return; const o = salida(0, 0.95); [784, 988, 1175, 1568, 2349].forEach((f, i) => { osc('triangle', f, f, 0.55, o, 0.17, 0.004, i * 0.045); osc('sine', f * 2, f * 2, 0.4, o, 0.06, 0.004, i * 0.045); }); soplo(0.5, o, { f0: 5000, f1: 9000, q: 0.8, vol: 0.16, tipo: 'highpass' }); osc('sine', 150, 70, 0.16, o, 0.5); },
  fallo() { if (!hayAudio()) return; soplo(0.16, salida(0, 0.6), { f0: 1100, f1: 350, q: 1, vol: 0.4 }); },
  etapa() { if (!hayAudio()) return; const o = salida(0, 0.8); [523, 784].forEach((f, i) => osc('sawtooth', f, f, 0.35, o, 0.07, 0.03, i * 0.16)); soplo(0.9, o, { f0: 500, f1: 4500, q: 0.9, vol: 0.22, a: 0.2 }); },
  silbato() { if (!hayAudio()) return; const o = salida(0, 0.8); for (let i = 0; i < 9; i++) osc('triangle', 2350 + (i % 2) * 130, 2350 + (i % 2) * 130, 0.05, o, 0.22, 0.004, i * 0.05); osc('triangle', 2400, 2350, 0.6, o, 0.2, 0.01, 0.46); },
  redoble() { if (!hayAudio()) return; const o = salida(0, 0.7); for (let i = 0; i < 34; i++) soplo(0.035, o, { f0: 260, f1: 160, q: 0.8, vol: 0.12 + i * 0.012, t0: i * 0.05 }); },
  fanfarria() { if (!hayAudio()) return; const o = salida(0, 0.9); ([[523, 0], [523, 0.16], [523, 0.32], [784, 0.48], [659, 0.86], [784, 1.04], [1047, 1.22]] as const).forEach(([f, t]) => { osc('sawtooth', f, f, t > 1.2 ? 1.6 : 0.3, o, 0.11, 0.02, t); osc('triangle', f / 2, f / 2, t > 1.2 ? 1.6 : 0.3, o, 0.16, 0.02, t); }); soplo(2.4, o, { f0: 700, f1: 1800, q: 0.4, vol: 0.2, a: 0.9, t0: 1.2 }); },
};
