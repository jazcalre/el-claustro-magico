// Motor del combate: cámara en vivo de fondo + escena Three.js orientada con el giroscopio.
// Cada jugador ve su propio escenario, pero las criaturas, sus momentos de aparición y de ataque salen de la
// misma semilla para todos (api/_defensa.ts). La imagen de la cámara nunca se procesa ni se envía: solo se muestra.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as clonarEsqueleto } from 'three/addons/utils/SkeletonUtils.js';
import { ataqueEn, Criatura, CRIATURAS, etapaEn, etapas, plan, R, TipoCriatura } from '../../api/_defensa';
import type { EventoJuego } from './api';
import { S, vibrar } from './sonido';

export interface Indicador { x: number; y: number; ang: number; urg: boolean; tipo: TipoCriatura }
export interface Hud {
  ms: number; etapa: number; vit: number; pm: number; caidoHasta: number | null; hechizo: 'stupefy' | 'patronum';
  protego: { activo: boolean; listo: number }; carga: number; indicadores: Indicador[]; fin: boolean; apuntando: boolean;
}
export interface Opciones {
  canvas: HTMLCanvasElement; seed: number; durMs: number; reloj: () => number; derrotadas?: number[];
  emitir: (e: EventoJuego) => void; mensaje: (t: string, tipo?: string) => void; efecto: (tipo: string) => void; hud: (h: Hud) => void;
  sinCamara: boolean; reduce?: boolean;
}

/* ── Modelos ── */
const ARCH: Record<TipoCriatura, string> = { duende: '/defensa/duendecillo.glb', arana: '/defensa/acromantula.glb', dementor: '/defensa/dementor.glb' };
const ESCALA: Record<TipoCriatura, number> = { duende: 1.25, arana: 1.35, dementor: 1.0 };
const CENTRO: Record<TipoCriatura, number> = { duende: 0.12, arana: 0.0, dementor: 1.05 };   // altura del centro del modelo
const RADIO: Record<TipoCriatura, number> = { duende: 0.42, arana: 0.7, dementor: 0.75 };
const CERCA: Record<TipoCriatura, number> = { duende: 2.3, arana: 2.9, dementor: 3.1 };
const ALTURA_OJOS = 1.35;
let modelos: Promise<Record<TipoCriatura, GLTF>> | null = null;
export function precargar(progreso?: (p: number) => void) {
  if (modelos) return modelos;
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const tipos = Object.keys(ARCH) as TipoCriatura[];
  const prog: Record<string, number> = {};
  modelos = Promise.all(tipos.map(t => new Promise<GLTF>((ok, mal) => loader.load(ARCH[t], ok, e => { if (e.total) { prog[t] = e.loaded / e.total; progreso?.(tipos.reduce((a, k) => a + (prog[k] || 0), 0) / tipos.length); } }, mal))))
    .then(gs => Object.fromEntries(tipos.map((t, i) => [t, gs[i]])) as Record<TipoCriatura, GLTF>);
  modelos.catch(() => { modelos = null; });
  return modelos;
}

/* ── Material con disolución, destello de impacto y brillo de amenaza ── */
const NOISE = `float h3(vec3 p){p=fract(p*0.3183099+.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
interface U { uDis: { value: number }; uFlash: { value: number }; uGlow: { value: THREE.Color }; uEdge: { value: THREE.Color } }
function magico(m: THREE.Material, u: U) {
  const mm = m.clone() as THREE.MeshStandardMaterial;
  mm.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObjP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vObjP;\nuniform float uDis;uniform float uFlash;uniform vec3 uGlow;uniform vec3 uEdge;\n${NOISE}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nfloat nz = vn(vObjP*14.0)*0.65+vn(vObjP*41.0)*0.35;\nif(uDis>0.0 && nz<uDis) discard;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGlow + vec3(1.0,0.85,0.7)*uFlash;\nif(uDis>0.0) totalEmissiveRadiance += uEdge*4.0*(1.0-smoothstep(uDis,uDis+0.09,nz));`);
  };
  mm.customProgramCacheKey = () => 'defensa-magico';
  return mm;
}

/* ── Partículas (luz aditiva y humo) ── */
// Luz que se suma sobre el video de la cámara: el lienzo es transparente, así que el alfa también tiene que
// sumarse en proporción al brillo. Si el alfa fuera 1, cada punto taparía la cámara con un cuadrado negro.
const sumaLuz = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor } as const;
const ALFA_LUZ = 'gl_FragColor.a=clamp(max(gl_FragColor.r,max(gl_FragColor.g,gl_FragColor.b)),0.0,1.0);';
class Particulas {
  n: number; pos: Float32Array; vel: Float32Array; col: Float32Array; alfa: Float32Array; size: Float32Array; vida: Float32Array; max: Float32Array; drag: Float32Array; grav: Float32Array; i = 0;
  geo = new THREE.BufferGeometry(); obj: THREE.Points;
  constructor(n: number, aditivo: boolean) {
    this.n = n;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.alfa = new Float32Array(n);
    this.size = new Float32Array(n); this.vida = new Float32Array(n); this.max = new Float32Array(n); this.drag = new Float32Array(n); this.grav = new Float32Array(n);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 400 } }, transparent: true, depthWrite: false,
      ...(aditivo ? sumaLuz : { blending: THREE.NormalBlending }),
      vertexShader: `attribute float size; attribute vec4 color; varying vec4 vC; varying float vS; uniform float uScale;
        void main(){ vC=color; vS=size; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*uScale/max(0.1,-mv.z); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: aditivo
        ? `varying vec4 vC; varying float vS; void main(){ vec2 d=gl_PointCoord-0.5; float r=length(d); float a=smoothstep(0.5,0.0,r); a=a*a;
            float est=step(vS,0.09)*(exp(-abs(d.x)*38.0)*exp(-abs(d.y)*7.0)+exp(-abs(d.y)*38.0)*exp(-abs(d.x)*7.0))*0.9;
            vec3 c=vC.rgb*(a+est)+vec3(1.0)*pow(a,6.0)*0.35; gl_FragColor=vec4(c*vC.a*1.6, 1.0); ${ALFA_LUZ} }`
        : `varying vec4 vC; void main(){ vec2 d=gl_PointCoord-0.5; float r=length(d); float a=smoothstep(0.5,0.05,r); gl_FragColor=vec4(vC.rgb, a*vC.a); }`,
    });
    this.obj = new THREE.Points(this.geo, mat); this.obj.frustumCulled = false; this.obj.renderOrder = aditivo ? 10 : 9;
  }
  emitir(p: THREE.Vector3, v: THREE.Vector3, c: THREE.Color, size: number, vida: number, { drag = 1.5, grav = 0, alfa = 1 } = {}) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    this.pos.set([p.x, p.y, p.z], i * 3); this.vel.set([v.x, v.y, v.z], i * 3); this.col.set([c.r, c.g, c.b, alfa], i * 4); this.alfa[i] = alfa;
    this.size[i] = size; this.vida[i] = vida; this.max[i] = vida; this.drag[i] = drag; this.grav[i] = grav;
  }
  actualizar(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.vida[i] <= 0) { this.col[i * 4 + 3] = 0; continue; }
      this.vida[i] -= dt;
      const k = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.grav[i] * dt; this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const t = this.vida[i] / this.max[i];
      this.col[i * 4 + 3] = Math.min(1, t * 2.2) * this.alfa[i];
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.size as THREE.BufferAttribute).needsUpdate = true;
  }
}

/* ── Criatura en escena ── */
interface Viva {
  c: Criatura; obj: THREE.Group; mixer: THREE.AnimationMixer; acciones: Record<string, THREE.AnimationAction>; base: THREE.AnimationAction;
  u: U; mats: THREE.Material[]; golpes: number; muerta: number | null; huye: number | null; aviso: number; ultimoAtaque: number; aparecio: number;
}
const rnd = (seed: number) => { const x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x); };
const ease = (x: number) => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);

export class Motor {
  o: Opciones;
  renderer: THREE.WebGLRenderer; escena = new THREE.Scene(); cam: THREE.PerspectiveCamera;
  luz = new Particulas(1400, true); humo = new Particulas(420, false);
  criaturas: Criatura[]; vivas = new Map<number, Viva>(); derrotadas = new Set<number>();
  gltf: Record<TipoCriatura, GLTF> | null = null;
  // orientación
  qDisp = new THREE.Quaternion(); qObjetivo = new THREE.Quaternion(); yaw0: number | null = null; tactil = { yaw: 0, pitch: 0 }; usarTactil = false; sensor = false;
  sacudon = 0;
  // estado local (el servidor confirma)
  base = { vit: R.VIT, pm: 0 }; pendientes: { vit: number; pm: number }[] = []; enVuelo: { vit: number; pm: number }[] = [];
  caidoHasta: number | null = null; protegoAt = -1e9; cargaHasta = 0; proyectiles: { p: THREE.Vector3; d: THREE.Vector3; resta: number; obj?: number; core: THREE.Sprite }[] = [];
  escudo: THREE.Mesh; ondas: { m: THREE.Mesh; t: number }[] = []; niebla: THREE.Group;
  raf = 0; ultimo = performance.now(); hudT = 0; terminado = false; etapaPrev = -1; tic = -1; avisoMsg = 0; fondo?: THREE.Mesh;
  vec = new THREE.Vector3(); spriteTex: THREE.Texture;

  constructor(o: Opciones) {
    this.o = o;
    this.criaturas = plan(o.seed, o.durMs);
    (o.derrotadas || []).forEach(id => this.derrotadas.add(id));
    this.renderer = new THREE.WebGLRenderer({ canvas: o.canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace; this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.15;
    this.renderer.setClearColor(0x000000, 0);
    this.cam = new THREE.PerspectiveCamera(62, 1, 0.05, 80);
    this.cam.rotation.order = 'YXZ';
    this.escena.add(this.cam);
    this.escena.add(new THREE.HemisphereLight(0xc8d4ff, 0x3a2a1c, 1.6));
    const key = new THREE.DirectionalLight(0xffe6c0, 2.6); key.position.set(1.5, 3, 1); this.cam.add(key); this.cam.add(key.target); key.target.position.set(0, 0, -5);
    const rim = new THREE.DirectionalLight(0x7f9cff, 1.4); rim.position.set(-2, 1, -6); this.escena.add(rim);
    this.escena.add(this.luz.obj, this.humo.obj);
    this.spriteTex = this.texturaBrillo();
    // Escudo Protego (esfera que rodea al jugador)
    this.escudo = new THREE.Mesh(new THREE.SphereGeometry(1.1, 48, 32), new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uA: { value: 0 }, uHit: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.BackSide, ...sumaLuz,
      vertexShader: `varying vec3 vN; varying vec3 vP; void main(){ vN=normalize(normalMatrix*normal); vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: `varying vec3 vN; varying vec3 vP; uniform float uT; uniform float uA; uniform float uHit;
        void main(){ float f=pow(1.0-abs(vN.z),2.2); vec2 q=vec2(atan(vP.x,vP.z)*6.0, vP.y*9.0); vec2 g=abs(fract(q+vec2(0.0,uT*0.4))-0.5);
          float hex=smoothstep(0.46,0.5,max(g.x,g.y)); float wave=0.5+0.5*sin(vP.y*14.0-uT*6.0);
          vec3 c=mix(vec3(0.55,0.8,1.0),vec3(1.0,0.92,0.6),uHit); gl_FragColor=vec4(c*(f*0.9+hex*0.35+wave*0.08+uHit*0.6)*uA,1.0); ${ALFA_LUZ} } `,
    }));
    this.escudo.visible = false; this.cam.add(this.escudo);
    // Niebla de los dementores
    this.niebla = new THREE.Group(); this.niebla.visible = false; this.escena.add(this.niebla);
    const tn = this.texturaNiebla();
    for (let i = 0; i < 26; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tn, color: 0x8fb4e0, transparent: true, opacity: 0.0, depthWrite: false }));
      const a = (i / 26) * Math.PI * 2, d = 4 + rnd(i) * 7;
      s.position.set(Math.sin(a) * d, -1.2 + rnd(i + 5) * 2.4, -Math.cos(a) * d); s.scale.setScalar(4 + rnd(i + 9) * 5);
      s.userData = { a, d, v: 0.03 + rnd(i + 3) * 0.05, o: 0.16 + rnd(i + 7) * 0.18 };
      this.niebla.add(s);
    }
    if (o.sinCamara) this.crearFondo();
    this.redimensionar();
    addEventListener('resize', this.redimensionar);
  }

  /* ── Texturas pintadas para efectos ── */
  texturaBrillo() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!;
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); return t;
  }
  texturaNiebla() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!;
    for (let i = 0; i < 18; i++) { const px = 30 + Math.random() * 68, py = 30 + Math.random() * 68, r = 18 + Math.random() * 34; const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
    return new THREE.CanvasTexture(c);
  }
  /** Escenario virtual si no hay cámara: un patio del castillo de noche, con bruma y velas. */
  crearFondo() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d')!;
    const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#05060f'); g.addColorStop(0.45, '#141a33'); g.addColorStop(0.55, '#2a2018'); g.addColorStop(1, '#0b0806');
    x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(255,255,240,${Math.random() * 0.8})`; x.fillRect(Math.random() * 1024, Math.random() * 220, 1.3, 1.3); }
    x.fillStyle = '#07060a';
    for (let k = 0; k < 9; k++) { const cx = k * 128 + 20, w = 70 + (k % 3) * 18, h = 120 + (k % 4) * 30; x.fillRect(cx, 270 - h, w, h + 40); x.beginPath(); x.moveTo(cx - 6, 270 - h); x.lineTo(cx + w / 2, 200 - h); x.lineTo(cx + w + 6, 270 - h); x.fill();
      x.fillStyle = 'rgba(255,190,90,.75)'; for (let j = 0; j < 3; j++) x.fillRect(cx + 12 + j * 18, 270 - h + 30 + (j % 2) * 26, 5, 9); x.fillStyle = '#07060a'; }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    this.fondo = new THREE.Mesh(new THREE.SphereGeometry(40, 48, 24), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false }));
    this.escena.add(this.fondo);
    const suelo = new THREE.Mesh(new THREE.CircleGeometry(30, 48), new THREE.MeshStandardMaterial({ color: 0x1a1612, roughness: 0.95 }));
    suelo.rotation.x = -Math.PI / 2; suelo.position.y = -ALTURA_OJOS - 0.02; this.escena.add(suelo);
    this.escena.fog = new THREE.FogExp2(0x0d0f1a, 0.035);
  }

  redimensionar = () => {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    // Campo visual parecido al de la cámara trasera de un celular (más angosto en horizontal)
    this.cam.fov = w < h ? 64 : 44;
    this.cam.updateProjectionMatrix();
    (this.luz.obj.material as THREE.ShaderMaterial).uniforms.uScale.value = h * 0.9;
    (this.humo.obj.material as THREE.ShaderMaterial).uniforms.uScale.value = h * 0.9;
  };

  /* ── Sensores ── */
  private q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); private zee = new THREE.Vector3(0, 0, 1); private eu = new THREE.Euler();
  orientacion = (e: DeviceOrientationEvent) => {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    // Si el giroscopio empieza a responder (aunque al principio no lo hiciera), mover el celular manda sobre el dedo.
    if (!this.sensor) { this.sensor = true; this.usarTactil = false; this.yaw0 = null; }
    const D = THREE.MathUtils.DEG2RAD;
    const orient = ((screen.orientation?.angle ?? (window as any).orientation ?? 0) as number) * D;
    this.eu.set(e.beta * D, e.alpha * D, -e.gamma * D, 'YXZ');
    const q = new THREE.Quaternion().setFromEuler(this.eu).multiply(this.q1).multiply(new THREE.Quaternion().setFromAxisAngle(this.zee, -orient));
    if (this.yaw0 == null) { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q); this.yaw0 = Math.atan2(-f.x, -f.z); }
    this.qObjetivo.copy(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -this.yaw0).multiply(q));
  };
  centrar() { this.yaw0 = null; this.tactil.yaw = 0; this.tactil.pitch = 0; }
  arrastrar(dx: number, dy: number) {
    this.tactil.yaw += dx * 0.005; this.tactil.pitch = Math.max(-1.2, Math.min(1.2, this.tactil.pitch + dy * 0.005));
  }

  async cargar() { this.gltf = await precargar(); }
  iniciar() { this.ultimo = performance.now(); const loop = () => { this.raf = requestAnimationFrame(loop); this.cuadro(); }; loop(); }

  /* ── Estado propio (predicción local + confirmación del servidor) ── */
  get vit() { return Math.max(0, this.base.vit + [...this.enVuelo, ...this.pendientes].reduce((a, x) => a + x.vit, 0)); }
  get pm() { return this.base.pm + [...this.enVuelo, ...this.pendientes].reduce((a, x) => a + x.pm, 0); }
  cola: EventoJuego[] = [];
  private emitir(e: EventoJuego, efecto = { vit: 0, pm: 0 }) { this.cola.push(e); this.pendientes.push(efecto); }
  /** El ciclo de sincronización toma los eventos pendientes para enviarlos. */
  tomarEventos() { const e = this.cola; this.cola = []; this.enVuelo.push(...this.pendientes); this.pendientes = []; return e; }
  /** Respuesta del servidor: ya incluye todo lo enviado. */
  servidor(s: { vit: number; pm: number; caido: number | null; derrotadas: number[] }, ok = true) {
    if (!ok) { this.pendientes.unshift(...this.enVuelo); this.enVuelo = []; return; }
    this.enVuelo = [];
    this.base = { vit: s.vit, pm: s.pm };
    s.derrotadas.forEach(id => this.derrotadas.add(id));
    if (s.caido != null) this.caidoHasta = s.caido + R.CAIDO_MS;
    else if (this.caidoHasta != null && !this.pendientes.length) this.caidoHasta = null;
  }
  revivir() { this.caidoHasta = null; }

  /* ── Hechizos ── */
  hechizoActual(ms = this.o.reloj()): 'stupefy' | 'patronum' { return etapaEn(this.o.durMs, ms) === 2 ? 'patronum' : 'stupefy'; }
  puedeAtacar(ms: number) { return !this.terminado && this.caidoHasta == null && ms >= 0 && ms < this.o.durMs; }
  varita() { return new THREE.Vector3(0.16, -0.26, -0.55).applyMatrix4(this.cam.matrixWorld); }
  objetivo(maxAng = 0.06, tipo?: TipoCriatura) {
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion);
    let mejor: Viva | null = null, mA = Infinity;
    for (const v of this.vivas.values()) {
      if (v.muerta != null || v.huye != null || (tipo && v.c.tipo !== tipo)) continue;
      const p = this.centroDe(v); const d = p.length(); const ang = f.angleTo(p);
      const lim = Math.atan((RADIO[v.c.tipo] * ESCALA[v.c.tipo]) / d) + maxAng;
      if (ang < lim && ang < mA) { mA = ang; mejor = v; }
    }
    return mejor;
  }
  centroDe(v: Viva) { return v.obj.position.clone().add(new THREE.Vector3(0, v.c.tipo === 'arana' ? 0.35 : 0, 0)); }
  lanzar() {
    const ms = this.o.reloj();
    if (!this.puedeAtacar(ms) || performance.now() < this.cargaHasta) return false;
    const h = this.hechizoActual(ms);
    if (h === 'patronum') return this.patronum(ms);
    this.cargaHasta = performance.now() + 380;
    S.stupefy(); vibrar(12);
    const t = this.objetivo();
    const desde = this.varita();
    const hacia = t ? this.centroDe(t) : new THREE.Vector3(0, 0, -25).applyQuaternion(this.cam.quaternion);
    const d = hacia.clone().sub(desde);
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.spriteTex, color: 0xff3b2a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    core.scale.setScalar(0.22); core.position.copy(desde); this.escena.add(core);
    this.proyectiles.push({ p: desde, d: d.clone().normalize(), resta: d.length(), obj: t?.c.id, core });
    return true;
  }
  patronum(ms: number) {
    this.cargaHasta = performance.now() + R.PATRONUM_CD;
    S.patronum(); vibrar([30, 40, 60]); this.o.efecto('patronum');
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion);
    const desde = this.varita();
    // Onda expansiva de luz blanca y azul
    const anillo = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.06, 12, 64), new THREE.MeshBasicMaterial({ color: 0xcfe6ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    anillo.position.copy(desde.clone().addScaledVector(f, 0.6)); anillo.quaternion.copy(this.cam.quaternion);
    this.escena.add(anillo); this.ondas.push({ m: anillo, t: 0 });
    const c1 = new THREE.Color(0xe8f4ff), c2 = new THREE.Color(0x7fb6ff);
    for (let i = 0; i < 160; i++) {
      const dir = f.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.7)).normalize();
      this.luz.emitir(desde, dir.multiplyScalar(4 + Math.random() * 9), Math.random() < 0.5 ? c1 : c2, 0.05 + Math.random() * 0.08, 0.9 + Math.random() * 0.8, { drag: 1.2 });
    }
    // Derrota a los dementores dentro del cono
    for (const v of this.vivas.values()) {
      if (v.c.tipo !== 'dementor' || v.muerta != null || v.huye != null) continue;
      const p = this.centroDe(v);
      if (f.angleTo(p) < 0.24 + Math.atan(0.7 / p.length())) setTimeout(() => {
        if (v.muerta != null || v.huye != null || this.caidoHasta != null || this.terminado) return;
        v.golpes++; v.u.uFlash.value = 1;
        if (v.golpes >= v.c.g) return this.derrotar(v, 'patronum', this.o.reloj());
        // Dementor poderoso: retrocede, pero vuelve. Hace falta otro Patronum.
        S.impacto(this.pan(v)); this.o.mensaje('¡Resiste! Otro Patronum', 'aviso');
        const g = v.acciones.golpe; if (g) { v.base.fadeOut(0.08); g.reset().setLoop(THREE.LoopOnce, 1).fadeIn(0.08).play(); }
      }, Math.min(500, p.length() * 45));
    }
    return true;
  }
  protego() {
    const ms = this.o.reloj();
    if (this.terminado || this.caidoHasta != null || ms < 0 || ms >= this.o.durMs) return false;
    if (ms - this.protegoAt < R.PROTEGO_CD) return false;
    this.protegoAt = ms; S.protego(); vibrar(20);
    this.emitir({ tipo: 'protego', ct: Math.round(ms) });
    this.o.mensaje('¡Protego!', 'protego');
    return true;
  }
  protegido(ms: number) { return ms - this.protegoAt <= R.PROTEGO_MS && ms >= this.protegoAt; }

  derrotar(v: Viva, h: 'stupefy' | 'patronum', ms: number) {
    if (v.muerta != null || this.derrotadas.has(v.c.id)) return;
    v.muerta = performance.now(); this.derrotadas.add(v.c.id);
    const info = CRIATURAS[v.c.tipo];
    this.emitir({ tipo: 'derrota', c: v.c.id, h, ct: Math.round(ms) }, { vit: 0, pm: info.pm });
    this.o.mensaje(`+${info.pm} PM`, 'pm');
    S.derrota(this.pan(v)); vibrar(25);
    const p = this.centroDe(v);
    const col = v.c.tipo === 'duende' ? [0x9fa8ff, 0xffe9a8] : v.c.tipo === 'arana' ? [0xff3a4a, 0xffc08a] : [0xd8ecff, 0x7aa6ff];
    for (let i = 0; i < 120; i++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize();
      this.luz.emitir(p.clone().addScaledVector(dir, Math.random() * 0.3), dir.multiplyScalar(0.6 + Math.random() * 2.2), new THREE.Color(col[i % 2]), 0.03 + Math.random() * 0.05, 0.6 + Math.random() * 1.0, { drag: 1.8, grav: -0.4 });
    }
    if (v.c.tipo === 'dementor') for (let i = 0; i < 30; i++) this.luz.emitir(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.6)), new THREE.Vector3((Math.random() - 0.5), Math.random() * 0.8, (Math.random() - 0.5)), new THREE.Color(i % 2 ? 0x6a8ad8 : 0xb8d4ff), 0.35 + Math.random() * 0.4, 1.4, { alfa: 0.12 });
  }

  pan(v: Viva) { const p = v.obj.position.clone().applyMatrix4(this.cam.matrixWorldInverse); return Math.max(-1, Math.min(1, p.x / Math.max(1, Math.abs(p.z)))); }

  /* ── Aparición y comportamiento de cada criatura (todo en función del tiempo de partida) ── */
  crear(c: Criatura) {
    const g = this.gltf![c.tipo];
    const obj = clonarEsqueleto(g.scene) as THREE.Group;
    const u: U = { uDis: { value: 1 }, uFlash: { value: 0 }, uGlow: { value: new THREE.Color(0, 0, 0) }, uEdge: { value: new THREE.Color(c.tipo === 'dementor' ? 0x9fd0ff : c.tipo === 'arana' ? 0xff5030 : 0xffe08a) } };
    const mats: THREE.Material[] = [];
    obj.traverse((n: any) => {
      if (n.isMesh) { n.frustumCulled = false; n.material = Array.isArray(n.material) ? n.material.map((m: THREE.Material) => { const x = magico(m, u); mats.push(x); return x; }) : (() => { const x = magico(n.material, u); mats.push(x); return x; })(); }
    });
    const cont = new THREE.Group(); obj.scale.setScalar(ESCALA[c.tipo]); obj.position.y = -CENTRO[c.tipo] * ESCALA[c.tipo]; cont.add(obj);
    const mixer = new THREE.AnimationMixer(obj);
    const acciones = Object.fromEntries(g.animations.map(a => [a.name, mixer.clipAction(a)]));
    const base = acciones[c.tipo === 'duende' ? 'volar' : c.tipo === 'arana' ? 'caminar' : 'flotar'];
    base.play(); base.time = rnd(c.id) * base.getClip().duration;
    mixer.addEventListener('finished', (e: any) => { e.action.fadeOut(0.25); base.reset().fadeIn(0.25).play(); });
    this.escena.add(cont);
    const v: Viva = { c, obj: cont, mixer, acciones, base, u, mats, golpes: 0, muerta: null, huye: null, aviso: -1, ultimoAtaque: -1, aparecio: performance.now() };
    this.vivas.set(c.id, v);
    // Aparición: bruma mágica de color y chispas doradas
    const p = this.posicion(c, c.t + 1, -1);
    const bruma = c.tipo === 'duende' ? [0x4a5cff, 0x8a7cff] : c.tipo === 'arana' ? [0x7a2cff, 0xc03a6a] : [0x5a7cc8, 0x9ab8ff];
    for (let i = 0; i < 16; i++) this.luz.emitir(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5)), new THREE.Vector3((Math.random() - 0.5) * 0.5, Math.random() * 0.4, (Math.random() - 0.5) * 0.5), new THREE.Color(bruma[i % 2]), 0.3 + Math.random() * 0.3, 1.1, { alfa: 0.12 });
    for (let i = 0; i < 36; i++) { const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); this.luz.emitir(p.clone().addScaledVector(d, 0.15), d.multiplyScalar(0.5 + Math.random() * 1.4), new THREE.Color(i % 3 ? 0xffd98a : bruma[1]), 0.03 + Math.random() * 0.04, 0.6 + Math.random() * 0.7, { drag: 2, grav: -0.3 }); }
    return v;
  }
  /** Posición de la criatura en el momento ms. k = ataque en curso (o -1). */
  posicion(c: Criatura, ms: number, k: number) {
    const s = ms - c.t, aproxFin = c.a0 - 1300;
    const cerca = CERCA[c.tipo];
    let dist = c.dist + (cerca - c.dist) * ease(s / Math.max(800, aproxFin));
    const w = c.tipo === 'duende' ? 1.3 : c.tipo === 'arana' ? 0.6 : 0.55;
    let az = c.az + Math.sin(s / 1000 * w + c.id) * (c.tipo === 'duende' ? 0.45 : c.tipo === 'arana' ? 0.22 : 0.32);
    let el = c.el;
    if (c.tipo === 'duende') {
      // Cambios bruscos de dirección: saltos suaves entre puntos al azar cada ~1,1 s
      const paso = Math.floor(s / 1100), f = ease((s % 1100) / 380);
      const A = (n: number) => (rnd(c.id * 31 + n) - 0.5) * 0.9, E = (n: number) => (rnd(c.id * 17 + n) - 0.5) * 0.5;
      az += A(paso) + (A(paso + 1) - A(paso)) * f; el += E(paso) + (E(paso + 1) - E(paso)) * f;
      el += Math.sin(s / 170 + c.id) * 0.03;
    }
    // Ataque: embestida hacia el jugador y regreso
    if (k >= 0) {
      const T = ataqueEn(c, k)!;
      const a = ms - (T - 320), r = ms - T;
      if (a > 0 && r < 0) dist = cerca + (0.85 - cerca) * ease(a / 320);
      else if (r >= 0 && r < 750) dist = 0.85 + (cerca - 0.85) * ease(r / 750);
      if (c.tipo === 'dementor' && a > -900 && r < 900) dist = Math.min(dist, cerca - 1.6 * Math.sin(Math.min(1, Math.max(0, (a + 900) / 1800)) * Math.PI));
    }
    const ce = Math.cos(el);
    const p = new THREE.Vector3(Math.sin(az) * ce * dist, Math.sin(el) * dist, -Math.cos(az) * ce * dist);
    if (c.tipo === 'arana') {
      const hz = Math.hypot(p.x, p.z) || 1; p.multiplyScalar(dist / hz); p.y = -ALTURA_OJOS;
      if (k >= 0) { const T = ataqueEn(c, k)!; const j = (ms - (T - 650)) / 900; if (j > 0 && j < 1) p.y += Math.sin(j * Math.PI) * 1.1; }
    }
    if (c.tipo === 'dementor') p.y += Math.sin(s / 900 + c.id) * 0.12;
    return p;
  }

  /* ── Cuadro ── */
  cuadro() {
    const ahora = performance.now(), dt = Math.min(0.05, (ahora - this.ultimo) / 1000); this.ultimo = ahora;
    const ms = this.o.reloj();
    // Cámara
    if (this.sensor && !this.usarTactil) this.qDisp.slerp(this.qObjetivo, 0.35);
    else this.qDisp.setFromEuler(new THREE.Euler(this.tactil.pitch, -this.tactil.yaw, 0, 'YXZ'));
    this.cam.quaternion.copy(this.qDisp);
    if (this.sacudon > 0) { this.sacudon = Math.max(0, this.sacudon - dt * 2.5); const k = this.sacudon * 0.03; this.cam.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.random() - 0.5) * k, (Math.random() - 0.5) * k, (Math.random() - 0.5) * k))); }
    this.cam.updateMatrixWorld();

    const etapa = ms < 0 ? -1 : etapaEn(this.o.durMs, Math.min(ms, this.o.durMs - 1));
    if (etapa !== this.etapaPrev && ms >= 0 && !this.terminado) {
      if (etapa === 2) { this.o.efecto('dementores'); this.o.mensaje('¡Los dementores han llegado!', 'dementores'); S.llegadaDementores(); vibrar([200, 120, 300, 120, 500]); S.ambiente(1); }
      else if (etapa === 1) { this.o.efecto('aranas'); S.ambiente(0.3); }
      else if (etapa === 0) S.ambiente(0);
      this.etapaPrev = etapa;
    }
    // Niebla de la tercera etapa
    this.niebla.visible = etapa === 2 || (this.terminado && this.niebla.visible);
    if (this.niebla.visible) this.niebla.children.forEach((s: any) => { const d = s.userData; d.a += d.v * dt * 0.2; s.position.x = Math.sin(d.a) * d.d; s.position.z = -Math.cos(d.a) * d.d; s.material.opacity += ((this.terminado ? 0 : d.o) - s.material.opacity) * dt * 0.6; });
    // Últimos 10 segundos
    const resta = this.o.durMs - ms;
    if (resta > 0 && resta <= 10_000 && !this.terminado) { const s = Math.ceil(resta / 1000); if (s !== this.tic) { this.tic = s; S.tic(s <= 3); if (s <= 3) vibrar(40); } }
    if (ms >= this.o.durMs && !this.terminado) this.terminar();

    // Criaturas que deberían estar
    if (this.gltf && !this.terminado && ms >= 0) {
      for (const c of this.criaturas) {
        if (c.t > ms || this.derrotadas.has(c.id) || this.vivas.has(c.id)) continue;
        if (ms < c.fin) this.crear(c);
      }
    }
    const caido = this.caidoHasta != null && ms < this.caidoHasta;
    if (this.caidoHasta != null && ms >= this.caidoHasta) { this.caidoHasta = null; this.base.vit = Math.max(this.base.vit, R.REVIVE); this.o.efecto('revive'); }
    for (const v of [...this.vivas.values()]) {
      const c = v.c;
      // Sale de escena: al terminar su etapa huye, o se disuelve si fue derrotada
      if (v.huye == null && v.muerta == null && (ms >= c.fin || this.terminado)) v.huye = ahora;
      let k = -1;
      for (let i = 0; i < 40; i++) { const T = ataqueEn(c, i); if (T == null || T - 1300 > ms) break; if (ms < T + 800) { k = i; break; } }
      const p = this.posicion(c, ms, v.muerta == null && v.huye == null ? k : -1);
      v.obj.position.lerp(p, v.muerta != null ? 0.02 : Math.min(1, dt * 9));
      const mira = c.tipo === 'arana' ? new THREE.Vector3(0, v.obj.position.y, 0) : new THREE.Vector3(0, v.obj.position.y * 0.6, 0);
      v.obj.lookAt(mira);
      v.mixer.update(dt);
      // Disolver al entrar y al salir
      const ent = Math.min(1, (ahora - v.aparecio) / 700);
      if (v.muerta != null) { v.u.uDis.value = Math.min(1, (ahora - v.muerta) / 950); v.u.uFlash.value = Math.max(0, 1 - (ahora - v.muerta) / 300); if (v.u.uDis.value >= 1) this.quitar(v); continue; }
      if (v.huye != null) { v.u.uDis.value = Math.min(1, (ahora - v.huye) / 1100); if (v.u.uDis.value >= 1) this.quitar(v); continue; }
      v.u.uDis.value = 1 - ent;
      v.u.uFlash.value = Math.max(0, v.u.uFlash.value - dt * 4);
      // Amenaza: aviso visual y sonoro antes de cada ataque
      if (k >= 0) {
        const T = ataqueEn(c, k)!;
        const tel = ms - (T - 1300);
        const glow = tel > 0 && ms < T ? 0.5 + 0.5 * Math.sin(tel / 70) : 0;
        v.u.uGlow.value.setRGB(c.tipo === 'dementor' ? glow * 0.1 : glow * 0.45, c.tipo === 'dementor' ? glow * 0.18 : glow * 0.02, c.tipo === 'dementor' ? glow * 0.35 : glow * 0.04);
        if (tel > 0 && v.aviso < k && ms < T) {
          v.aviso = k; S.aviso(c.tipo, this.pan(v));
          if (ahora - this.avisoMsg > 4500) { this.avisoMsg = ahora; this.o.mensaje('¡Una criatura se aproxima!', 'aviso'); }
          const ac = v.acciones[c.tipo === 'duende' ? 'atacar' : c.tipo === 'arana' ? (rnd(c.id + k) > 0.4 ? 'saltar' : 'atacar') : 'absorber'];
          if (ac) setTimeout(() => { if (v.muerta == null && v.huye == null) { v.base.fadeOut(0.2); ac.reset().setLoop(THREE.LoopOnce, 1).fadeIn(0.2).play(); } }, c.tipo === 'dementor' ? 100 : 700);
        }
        if (ms >= T && v.ultimoAtaque < k && ms < T + 900) { v.ultimoAtaque = k; this.ataque(v, k, T, ms, caido); }
      } else v.u.uGlow.value.setRGB(0, 0, 0);
      // Estela espectral de los dementores (bruma fría que brilla, nunca puntos negros) y destellos de las alas
      if (c.tipo === 'dementor' && Math.random() < dt * 14) {
        const b = v.obj.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, -0.6 - Math.random() * 0.9, (Math.random() - 0.5) * 0.7));
        const chispa = Math.random() < 0.35;
        this.luz.emitir(b, new THREE.Vector3((Math.random() - 0.5) * 0.3, -0.15 + Math.random() * 0.2, (Math.random() - 0.5) * 0.3), new THREE.Color(chispa ? 0xcfe2ff : 0x3a5a9a), chispa ? 0.025 : 0.3 + Math.random() * 0.3, chispa ? 1.2 : 1.8, { alfa: chispa ? 0.8 : 0.1, drag: 0.6 });
      }
      if (c.tipo === 'duende' && Math.random() < dt * 6) this.luz.emitir(v.obj.position.clone().add(new THREE.Vector3(0, 0.15, 0)), new THREE.Vector3((Math.random() - 0.5) * 0.3, -0.2, (Math.random() - 0.5) * 0.3), new THREE.Color(0x8890ff), 0.025, 0.7);
    }
    // Proyectiles de Stupefy
    for (const pr of [...this.proyectiles]) {
      const paso = 24 * dt;
      pr.p.addScaledVector(pr.d, paso); pr.resta -= paso; pr.core.position.copy(pr.p);
      for (let i = 0; i < 3; i++) this.luz.emitir(pr.p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.04)), pr.d.clone().multiplyScalar(-0.6).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4)), new THREE.Color(i ? 0xff6a3a : 0xff2a1a), 0.05, 0.35, { drag: 2 });
      if (pr.resta <= 0) {
        this.escena.remove(pr.core); (pr.core.material as THREE.Material).dispose();
        this.proyectiles.splice(this.proyectiles.indexOf(pr), 1);
        const v = pr.obj != null ? this.vivas.get(pr.obj) : undefined;
        for (let i = 0; i < 28; i++) this.luz.emitir(pr.p, new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(1 + Math.random() * 2.5), new THREE.Color(i % 2 ? 0xff5a2a : 0xffd08a), 0.04, 0.45, { drag: 3 });
        if (v && v.muerta == null && v.huye == null && this.caidoHasta == null && !this.terminado) {
          v.golpes++; v.u.uFlash.value = 1;
          S.impacto(this.pan(v));
          if (v.golpes >= v.c.g) this.derrotar(v, 'stupefy', this.o.reloj());
          else { const g = v.acciones.golpe; if (g) { v.base.fadeOut(0.08); g.reset().setLoop(THREE.LoopOnce, 1).fadeIn(0.08).play(); } }
        }
      }
    }
    for (const o of [...this.ondas]) {
      o.t += dt; const s = 1 + o.t * 14; o.m.scale.setScalar(s); o.m.position.addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(o.m.quaternion), dt * 9);
      (o.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - o.t / 0.9);
      if (o.t > 0.9) { this.escena.remove(o.m); o.m.geometry.dispose(); (o.m.material as THREE.Material).dispose(); this.ondas.splice(this.ondas.indexOf(o), 1); }
    }
    // Escudo
    const prot = this.protegido(ms);
    const em = this.escudo.material as THREE.ShaderMaterial;
    em.uniforms.uT.value += dt; em.uniforms.uA.value += ((prot ? 1 : 0) - em.uniforms.uA.value) * Math.min(1, dt * 10); em.uniforms.uHit.value = Math.max(0, em.uniforms.uHit.value - dt * 2.5);
    this.escudo.visible = em.uniforms.uA.value > 0.01;
    this.luz.actualizar(dt); this.humo.actualizar(dt);
    this.renderer.render(this.escena, this.cam);

    if (ahora - this.hudT > 90) { this.hudT = ahora; this.o.hud(this.hud(ms, etapa, caido)); }
  }

  ataque(v: Viva, k: number, T: number, ms: number, caido: boolean) {
    if (caido || this.terminado || this.caidoHasta != null) return;
    const dmg = CRIATURAS[v.c.tipo].dano;
    if (this.protegido(T)) {
      S.bloqueo(this.pan(v)); (this.escudo.material as THREE.ShaderMaterial).uniforms.uHit.value = 1; this.o.efecto('bloqueo');
      // El servidor igual recibe el intento: con el Protego registrado no descuenta
      this.emitir({ tipo: 'golpe', c: v.c.id, k, ct: Math.round(ms) });
      return;
    }
    this.emitir({ tipo: 'golpe', c: v.c.id, k, ct: Math.round(ms) }, { vit: -dmg, pm: 0 });
    S.dano(); vibrar(v.c.tipo === 'dementor' ? [80, 40, 160] : 140); this.sacudon = 1;
    this.o.efecto(v.c.tipo === 'dementor' ? 'drenaje' : 'dano');
    if (v.c.tipo === 'dementor') { const d = v.obj.position.clone(); for (let i = 0; i < 50; i++) { const p = new THREE.Vector3((Math.random() - 0.5) * 0.6, -0.3 + (Math.random() - 0.5) * 0.4, -0.7).applyMatrix4(this.cam.matrixWorld); this.luz.emitir(p, d.clone().sub(p).multiplyScalar(0.9 + Math.random() * 0.4), new THREE.Color(0xbfe0ff), 0.025, 1.1, { drag: 0.2 }); } }
    if (this.vit <= 0) { this.caidoHasta = ms + R.CAIDO_MS; S.caida(); this.o.efecto('caida'); vibrar([300, 100, 300]); }
  }

  terminar() {
    this.terminado = true;
    for (const v of this.vivas.values()) if (v.muerta == null && v.huye == null) v.huye = performance.now();
    for (const pr of this.proyectiles) this.escena.remove(pr.core);
    this.proyectiles = []; this.escudo.visible = false;
    S.pararAmbiente(); S.fin();
    this.o.efecto('fin');
  }

  quitar(v: Viva) {
    this.escena.remove(v.obj); v.mixer.stopAllAction(); v.mats.forEach(m => m.dispose());
    this.vivas.delete(v.c.id);
  }

  hud(ms: number, etapa: number, caido: boolean): Hud {
    const ind: Indicador[] = [];
    const w = innerWidth, h = innerHeight;
    for (const v of this.vivas.values()) {
      if (v.muerta != null || v.huye != null) continue;
      const p = this.centroDe(v).project(this.cam);
      const camP = this.centroDe(v).applyMatrix4(this.cam.matrixWorldInverse);
      const dentro = camP.z < 0 && Math.abs(p.x) < 0.92 && Math.abs(p.y) < 0.92;
      if (dentro) continue;
      let x = camP.x, y = camP.y; if (camP.z > 0 && Math.abs(x) < 0.01) x = 0.01;
      const ang = Math.atan2(-y, x);
      const k = this.proxAtaque(v.c, ms);
      ind.push({ x: 0.5 + Math.cos(ang) * 0.46, y: 0.5 + Math.sin(ang) * 0.44 * (w / h < 1 ? 1 : 0.9), ang, urg: k != null && k - ms < 1500, tipo: v.c.tipo });
    }
    return {
      ms, etapa, vit: this.vit, pm: this.pm, caidoHasta: caido ? this.caidoHasta : this.caidoHasta, hechizo: this.hechizoActual(ms),
      protego: { activo: this.protegido(ms), listo: Math.min(1, Math.max(0, (ms - this.protegoAt) / R.PROTEGO_CD)) },
      carga: Math.max(0, (this.cargaHasta - performance.now()) / (this.hechizoActual(ms) === 'patronum' ? 1500 : 380)),
      indicadores: ind.slice(0, 8), fin: this.terminado, apuntando: !!this.objetivo(0.02),
    };
  }
  proxAtaque(c: Criatura, ms: number) { for (let i = 0; i < 40; i++) { const T = ataqueEn(c, i); if (T == null) return null; if (T > ms) return T; } return null; }

  destruir() {
    cancelAnimationFrame(this.raf);
    removeEventListener('resize', this.redimensionar);
    for (const v of [...this.vivas.values()]) this.quitar(v);
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
  }
}
