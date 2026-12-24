// Sonidos de la ceremonia, sintetizados en el navegador (sin archivos de terceros).
class Sonido {
  ctx?: AudioContext; on = true; drone?: { stop: () => void };
  unlock() { try { this.ctx ||= new (window.AudioContext || (window as any).webkitAudioContext)(); this.ctx.resume(); this.tone(660, 0.25, 0.05); } catch { } }
  tone(f: number, dur: number, vol = 0.12, type: OscillatorType = 'sine', at = 0) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + dur + 0.05);
  }
  tick(last: boolean) { this.tone(last ? 880 : 440, 0.35, 0.18, 'triangle'); }
  suspense() {
    if (!this.ctx || !this.on || this.drone) return;
    const t = this.ctx.currentTime, g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 2);
    const os = [55, 82.4, 110.5].map(f => { const o = this.ctx!.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const lp = this.ctx!.createBiquadFilter(); lp.frequency.value = 420; o.connect(lp).connect(g); o.start(); return o; });
    g.connect(this.ctx.destination);
    this.drone = { stop: () => { const n = this.ctx!.currentTime; g.gain.linearRampToValueAtTime(0, n + 0.6); os.forEach(o => o.stop(n + 0.7)); this.drone = undefined; } };
  }
  stopDrone() { this.drone?.stop(); }
  chimes() { [0, 0.18, 0.36, 0.54, 0.9].forEach((at, i) => this.tone([784, 988, 1175, 1568, 1319][i], 1.4, 0.1, 'sine', at)); }
  fanfare() {
    const n = [[523, 0], [659, 0.18], [784, 0.36], [1047, 0.6], [784, 0.95], [1047, 1.15], [1319, 1.5]];
    n.forEach(([f, at]) => { this.tone(f, 0.9, 0.13, 'square', at); this.tone(f / 2, 0.9, 0.08, 'triangle', at); });
  }
  /* Distinciones */
  presentacion() { [392, 494, 587, 784].forEach((f, i) => this.tone(f, 1.6, 0.07, 'sine', i * 0.16)); }
  redoble(seg: number) { const n = Math.floor(seg / 0.075); for (let i = 0; i < n; i++) this.tone(98 + (i % 2) * 10, 0.12, 0.05 + 0.13 * (i / n), 'triangle', i * 0.075); }
  gloria(mayor: boolean) {
    [[587, 0], [784, 0.14], [988, 0.28], [1175, 0.46]].forEach(([f, at]) => { this.tone(f, mayor ? 1.6 : 1.1, 0.12, 'square', at); this.tone(f / 2, 1.2, 0.08, 'triangle', at); });
    [1568, 1976, 2349, 1976].forEach((f, i) => this.tone(f, 1.5, 0.05, 'sine', 0.6 + i * 0.14));
    if (mayor) [[988, 1.1], [1175, 1.3], [1568, 1.55]].forEach(([f, at]) => { this.tone(f, 1.7, 0.12, 'square', at); this.tone(f / 2, 1.7, 0.08, 'triangle', at); });
  }
}
export const sonido = new Sonido();
