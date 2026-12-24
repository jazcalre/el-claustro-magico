// Motor del Torneo de Quidditch. Extiende el de Defensa (cámara de fondo, giroscopio, partículas y render) sin tocarlo:
// acá solo cambian el escenario, la Snitch y la captura.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { angulo, Captura, Dificultad, etapaDe, Partido, Q, Vuelo } from '../../api/_snitch';
import { Motor } from '../defensa/motor';
import { entorno } from './entorno';
import { S, Sq, vibrar } from './sonido';

export interface HudQ { ms: number; etapa: number; n: number; apuntando: boolean; flecha: { x: number; y: number; ang: number } | null; fin: boolean; radio: number }
export interface OpcionesQ {
  canvas: HTMLCanvasElement; seed: number; durMs: number; dificultad: Dificultad; previas: number[]; reloj: () => number; sinCamara: boolean;
  hud: (h: HudQ) => void; efecto: (t: 'captura' | 'fallo' | 'etapa' | 'fin') => void; alCapturar: () => void;
}

let modelo: Promise<GLTF> | null = null;
export function precargar(progreso?: (p: number) => void) {
  if (modelo) return modelo;
  const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder);
  modelo = new Promise<GLTF>((ok, mal) => l.load('/quidditch/snitch.glb', ok, e => { if (e.total) progreso?.(e.loaded / e.total); }, mal));
  modelo.catch(() => { modelo = null; });
  return modelo;
}

const ESCALA = 1.3, ORO = [0xffe9a8, 0xffc84a, 0xfff6da, 0xffa928].map(c => new THREE.Color(c));
const azarV = (k = 1) => new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(k);

export class MotorSnitch extends Motor {
  q: OpcionesQ; partido: Partido; cola: any[] = [];
  nave = new THREE.Group(); mezcla: THREE.AnimationMixer | null = null; alas: Record<string, THREE.AnimationAction> = {};
  vista = -1; atrapada: { t: number; desde: THREE.Vector3 } | null = null; pausaHasta = 0; msCuadro = -1; aleteoT = 0; tiempo = 0; previaPos = new THREE.Vector3(); lado = 0;

  constructor(q: OpcionesQ) {
    super({ canvas: q.canvas, seed: q.seed, durMs: q.durMs, reloj: q.reloj, sinCamara: q.sinCamara, emitir: () => { }, mensaje: () => { }, efecto: () => { }, hud: () => { } });
    this.q = q;
    this.partido = new Partido(new Vuelo(q.seed, q.durMs, q.dificultad), q.previas);
    this.escena.environment = entorno(this.renderer); this.escena.environmentIntensity = 1.35;
    this.nave.visible = false; this.escena.add(this.nave);
  }

  async cargar() {
    const g = await precargar();
    const obj = g.scene; obj.scale.setScalar(ESCALA);
    obj.traverse(n => { n.frustumCulled = false; });
    this.nave.clear(); this.nave.add(obj);
    this.mezcla = new THREE.AnimationMixer(obj);
    this.alas = Object.fromEntries(g.animations.map(a => [a.name, this.mezcla!.clipAction(a)]));
    this.alas.captura?.setLoop(THREE.LoopOnce, 1); if (this.alas.captura) this.alas.captura.clampWhenFinished = true;
    this.alas.volar?.play();
  }

  /** Sin cámara: el estadio al atardecer, con las tribunas de las cuatro casas y los tres aros. */
  crearFondo() {
    const W = 2048, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!;
    let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const g = x.createLinearGradient(0, 0, 0, H * 0.54);
    ([[0, '#1d2c58'], [0.4, '#7a5a86'], [0.72, '#e39a5a'], [1, '#ffd98a']] as [number, string][]).forEach(([k, v]) => g.addColorStop(k, v));
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 60; i++) { const a = r() * W, b = H * (0.16 + r() * 0.3), w = 90 + r() * 260, n = x.createRadialGradient(0, 0, 0, 0, 0, w); n.addColorStop(0, `rgba(255,${190 + r() * 50},${150 + r() * 40},.16)`); n.addColorStop(1, 'rgba(255,200,150,0)'); x.save(); x.translate(a, b); x.scale(1, 0.13); x.fillStyle = n; x.fillRect(-w, -w, 2 * w, 2 * w); x.restore(); }
    const h0 = H * 0.535, p = x.createLinearGradient(0, h0, 0, H); p.addColorStop(0, '#7d8a3c'); p.addColorStop(0.25, '#4a6a2c'); p.addColorStop(1, '#1f3316'); x.fillStyle = p; x.fillRect(0, h0, W, H - h0);
    for (let i = 0; i < 16; i += 2) { x.fillStyle = 'rgba(255,240,170,.05)'; x.fillRect(i * W / 16, h0, W / 16, H); }
    x.fillStyle = '#5b3a22'; x.fillRect(0, h0 - 40, W, 44); x.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < W; i += 12) x.fillRect(i, h0 - 40, 2, 44);
    for (let i = 0; i < 1500; i++) { x.fillStyle = ['#7a1418', '#d4a536', '#1b4a30', '#16244f', '#e2ae2e', '#e8c9a0'][Math.floor(r() * 6)]; x.fillRect(r() * W, h0 - 38 + r() * 26, 3, 5); }
    const casas = [['#8a1a1e', '#e0b440'], ['#1e5a38', '#ced4d0'], ['#1c3068', '#c8965a'], ['#e2ae2e', '#2b2420']];
    for (let i = 0; i < 12; i++) {
      const a = (i + 0.5) * W / 12, w = 62, h = 118 + (i % 3) * 22, [c1, c2] = casas[i % 4], top = h0 - 30 - h;
      x.fillStyle = '#3c2413'; x.fillRect(a - w / 2, top, w, h + 30);
      x.fillStyle = c1; x.fillRect(a - w / 2 - 5, top - 6, w + 10, 56); x.fillStyle = c2; for (let k = 0; k < 6; k++) { x.beginPath(); x.moveTo(a - w / 2 - 5 + k * 12, top + 50); x.lineTo(a - w / 2 + 7 + k * 12, top + 50); x.lineTo(a - w / 2 + 1 + k * 12, top + 62); x.fill(); }
      x.fillStyle = c1; x.beginPath(); x.moveTo(a - w / 2 - 9, top - 6); x.lineTo(a, top - 46); x.lineTo(a + w / 2 + 9, top - 6); x.fill();
      x.strokeStyle = '#2a180c'; x.lineWidth = 2; x.beginPath(); x.moveTo(a, top - 46); x.lineTo(a, top - 76); x.stroke(); x.fillStyle = c2; x.beginPath(); x.moveTo(a, top - 76); x.lineTo(a + 26, top - 69); x.lineTo(a, top - 61); x.fill();
    }
    for (const base of [W * 0.5, 40]) [-74, 0, 74].forEach((d, i) => { const y = h0 - (i === 1 ? 250 : 200); x.strokeStyle = '#d9b25f'; x.lineWidth = 6; x.beginPath(); x.moveTo(base + d, h0 + 20); x.lineTo(base + d, y + 32); x.stroke(); x.lineWidth = 8; x.beginPath(); x.arc(base + d, y, 32, 0, 7); x.stroke(); });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    this.fondo = new THREE.Mesh(new THREE.SphereGeometry(40, 48, 24), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, toneMapped: false }));
    this.fondo.scale.x = -1; this.escena.add(this.fondo);
  }

  punto(ms: number) { const p = this.partido.vuelo.pos(this.partido.actual, ms), c = Math.cos(p.el); return new THREE.Vector3(Math.sin(p.az) * c, Math.sin(p.el), -Math.cos(p.az) * c).multiplyScalar(p.dist); }
  apunta() { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion); return { az: Math.atan2(f.x, -f.z), el: Math.asin(Math.max(-1, Math.min(1, f.y))) }; }
  enMira() {
    const s = this.partido.actual, ms = Math.round(this.msCuadro);
    return !this.terminado && !!this.mezcla && ms >= s.t0 + Q.MIN_MS && ms < this.q.durMs && angulo(this.apunta(), this.partido.vuelo.pos(s, ms)) <= Q.MIRA * this.q.dificultad.mira;
  }

  /** Botón «Capturar». Se juzga con lo que el jugador estaba viendo: la posición del último cuadro dibujado. */
  capturar() {
    if (this.terminado || this.msCuadro < 0 || performance.now() < this.pausaHasta) return;
    if (!this.enMira()) { this.pausaHasta = performance.now() + Q.PAUSA_MS; Sq.fallo(); this.q.efecto('fallo'); return; }
    const a = this.apunta(), r = (x: number) => Math.round(x * 1e4) / 1e4;
    const c: Captura = { n: this.partido.actual.n, ct: Math.round(this.msCuadro), az: r(a.az), el: r(a.el) };
    this.atrapada = { t: performance.now(), desde: this.nave.position.clone() };
    this.partido.anotar(c.ct); this.cola.push(c);
    this.alas.volar?.fadeOut(0.1); this.alas.captura?.reset().play();
    const p = this.atrapada.desde;
    for (let i = 0; i < 170; i++) this.luz.emitir(p.clone().add(azarV(0.12)), azarV(0.5 + Math.random() * 3), ORO[i % 4], 0.025 + Math.random() * 0.05, 0.6 + Math.random() * 1.1, { drag: 2.2, grav: 0.5 });
    for (let i = 0; i < 14; i++) this.luz.emitir(p, azarV(0.4), ORO[1], 0.45 + Math.random() * 0.4, 0.55, { alfa: 0.16 });
    Sq.captura(); vibrar([25, 30, 60]); this.q.efecto('captura'); this.q.alCapturar();
  }
  /** Respuesta del servidor a un envío. Si no aceptó algo (o jugó otra pestaña), se vuelve a su cuenta. */
  confirmar(cts: number[], enviadas: Captura[]) {
    const igual = cts.every((c, i) => c === this.partido.cts[i]) && !enviadas.some(c => c.n >= cts.length);
    this.cola = igual ? this.cola.filter(c => c.n >= cts.length) : [];
    if (!igual) { this.partido = new Partido(this.partido.vuelo, cts); this.vista = -1; }
  }

  cuadro() {
    const t = performance.now(), dt = Math.min(0.05, (t - this.ultimo) / 1000); this.ultimo = t; this.tiempo += dt;
    if (this.sensor && !this.usarTactil) this.qDisp.slerp(this.qObjetivo, 0.45);
    else this.qDisp.setFromEuler(new THREE.Euler(this.tactil.pitch, -this.tactil.yaw, 0, 'YXZ'));
    this.cam.quaternion.copy(this.qDisp); this.cam.updateMatrixWorld();
    const ms = this.msCuadro = this.q.reloj(), dur = this.q.durMs, resta = dur - ms;
    if (ms >= 0 && ms < dur) {
      const e = etapaDe(dur, ms);
      if (e !== this.etapaPrev) { if (e > 0 && this.etapaPrev >= 0) { Sq.etapa(); vibrar([40, 60, 40]); this.q.efecto('etapa'); } this.etapaPrev = e; }
      if (resta <= 10_000) { const s = Math.ceil(resta / 1000); if (s !== this.tic) { this.tic = s; S.tic(s <= 3); if (s <= 3) vibrar(35); } }
    }
    if (ms >= dur && !this.terminado) { this.terminado = true; Sq.silbato(); vibrar([200, 80, 200]); this.q.efecto('fin'); }

    const s = this.partido.actual;
    if (this.atrapada) this.recoger(t);
    else if (this.mezcla && !this.terminado && ms >= s.t0) this.volar(s.n, ms, ms - s.t0, dt, t);
    else if (this.nave.visible) { this.nave.scale.multiplyScalar(Math.max(0, 1 - dt * 6)); if (this.nave.scale.x < 0.03) this.nave.visible = false; }
    this.mezcla?.update(dt); this.luz.actualizar(dt);
    this.renderer.render(this.escena, this.cam);
    if (t - this.hudT > 60) { this.hudT = t; this.q.hud(this.estado(ms)); }
  }

  private volar(n: number, ms: number, edad: number, dt: number, t: number) {
    const p = this.punto(ms), nv = this.nave;
    if (this.vista !== n) {
      this.vista = n; nv.visible = true; this.previaPos.copy(p); this.lado = 0;
      this.alas.captura?.stop(); this.alas.volar?.stop().play();
      nv.position.copy(p); Sq.aparece(this.panDe(p));
      for (let i = 0; i < 40; i++) this.luz.emitir(p.clone().add(azarV(0.1)), azarV(0.4 + Math.random()), ORO[i % 4], 0.02 + Math.random() * 0.035, 0.5 + Math.random() * 0.6, { drag: 2 });
    }
    const v = p.clone().sub(this.previaPos).divideScalar(Math.max(dt, 0.004)); this.previaPos.copy(p); nv.position.copy(p);
    nv.scale.setScalar(Math.min(1, 0.15 + edad / 260));
    // Mira hacia el jugador, gira hacia donde va y se inclina en las curvas
    nv.lookAt(0, p.y * 0.4, 0);
    const der = new THREE.Vector3(1, 0, 0).applyQuaternion(nv.quaternion), lat = Math.max(-1, Math.min(1, v.dot(der) / 3));
    this.lado += (lat - this.lado) * Math.min(1, dt * 8);
    nv.rotateY(this.lado * 0.9 + Math.sin(this.tiempo * 1.7) * 0.25); nv.rotateZ(-this.lado * 0.55); nv.rotateX(Math.max(-0.5, Math.min(0.5, -v.y * 0.15)));
    const vel = v.length();
    if (this.mezcla) this.mezcla.timeScale = 0.85 + Math.min(0.9, vel * 0.18);
    // Estela: más densa cuanto más rápido vuela
    for (let i = Math.random() < dt * (22 + vel * 20) ? 1 + Math.floor(vel * 0.5) : 0; i > 0; i--) this.luz.emitir(p.clone().add(azarV(0.06)), v.clone().multiplyScalar(-0.08).add(azarV(0.12)), ORO[Math.floor(Math.random() * 4)], 0.014 + Math.random() * 0.022, 0.5 + Math.random() * 0.7, { drag: 1.2, grav: 0.25 });
    if (t - this.aleteoT > 170) { this.aleteoT = t; const a = angulo(this.apunta(), this.partido.vuelo.pos(this.partido.actual, ms)); Sq.aleteo(this.panDe(p), 0.12 + 0.5 * Math.max(0, 1 - a / 1.6)); }
  }
  /** La Snitch atrapada pliega las alas, viene hacia la mano y se deshace en polvo dorado. */
  private recoger(t: number) {
    const a = this.atrapada!, k = Math.min(1, (t - a.t) / 620), e = k * k * (3 - 2 * k), nv = this.nave;
    const mano = new THREE.Vector3(0, -0.16, -0.75).applyMatrix4(this.cam.matrixWorld);
    nv.visible = true; nv.position.lerpVectors(a.desde, mano, e); nv.scale.setScalar(1 - 0.62 * e); nv.lookAt(this.cam.position); nv.rotateY(k * 5);
    if (this.mezcla) this.mezcla.timeScale = 1.2;
    if (Math.random() < 0.7) this.luz.emitir(nv.position.clone().add(azarV(0.04)), azarV(0.2), ORO[1], 0.018, 0.5);
    if (k >= 1) { for (let i = 0; i < 40; i++) this.luz.emitir(mano, azarV(0.2 + Math.random() * 0.8), ORO[i % 4], 0.01 + Math.random() * 0.014, 0.5, { drag: 2.5 }); this.atrapada = null; nv.visible = false; }
  }
  private panDe(p: THREE.Vector3) { const c = p.clone().applyMatrix4(this.cam.matrixWorldInverse); return Math.max(-1, Math.min(1, c.x / Math.max(0.8, Math.hypot(c.y, c.z)))); }

  private estado(ms: number): HudQ {
    let flecha: HudQ['flecha'] = null;
    if (this.nave.visible && !this.atrapada && !this.terminado) {
      const c = this.nave.position.clone().applyMatrix4(this.cam.matrixWorldInverse), p = this.nave.position.clone().project(this.cam);
      if (!(c.z < 0 && Math.abs(p.x) < 0.88 && Math.abs(p.y) < 0.9)) {
        // Detrás del jugador se indica solo el lado: así gira por el camino corto
        const ang = c.z > 0 ? Math.atan2(-c.y * 0.3, c.x || 0.01) : Math.atan2(-c.y, c.x || 0.01);
        flecha = { x: 0.5 + Math.cos(ang) * 0.42, y: 0.46 + Math.sin(ang) * 0.3, ang };
      }
    }
    return { ms, etapa: ms < 0 ? -1 : etapaDe(this.q.durMs, ms), n: this.partido.cts.length, apuntando: this.enMira(), flecha, fin: this.terminado,
      radio: Math.tan(Q.MIRA * this.q.dificultad.mira) / Math.tan(this.cam.fov * Math.PI / 360) * innerHeight / 2 };
  }
  destruir() { this.escena.environment?.dispose(); this.mezcla?.stopAllAction(); super.destruir(); }
}
