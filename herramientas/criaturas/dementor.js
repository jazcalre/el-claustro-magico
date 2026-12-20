// Dementor: figura espectral encapuchada, túnica negra húmeda y hecha jirones, manos grises y huesudas.
import { THREE, V, blob, build, canvasTex, normalTex, rng, rotTrack, posTrack, skeleton, smooth, tileNoise, tube, weigh, fbm, qAxis } from './base.js';

const NH = 8;          // huesos del ruedo (dos anillos)
const TIRAS = 26;      // jirones del ruedo
export function dementor() {
  const B = [
    { name: 'raiz', parent: null, pos: V(0, 1.0, 0) },
    { name: 'espalda', parent: 0, pos: V(0, 1.32, 0) },
    { name: 'pecho', parent: 1, pos: V(0, 1.58, 0) },
    { name: 'cabeza', parent: 2, pos: V(0, 1.8, 0.02) },
  ];
  const add = (name, parent, pos) => { B.push({ name, parent: typeof parent === 'string' ? B.findIndex(b => b.name === parent) : parent, pos }); return B.length - 1; };
  for (const s of [1, -1]) {
    const L = s > 0 ? 'I' : 'D';
    add('hombro' + L, 'pecho', V(0.25 * s, 1.6, 0));
    add('codo' + L, 'hombro' + L, V(0.46 * s, 1.44, 0.2));
    add('mano' + L, 'codo' + L, V(0.56 * s, 1.36, 0.47));
  }
  const ang = k => (k / NH) * Math.PI * 2;
  for (let k = 0; k < NH; k++) add('ruedo' + k, 'raiz', V(Math.sin(ang(k)) * 0.4, 0.55, Math.cos(ang(k)) * 0.4));
  for (let k = 0; k < NH; k++) add('jiron' + k, 'ruedo' + k, V(Math.sin(ang(k)) * 0.52, 0.18, Math.cos(ang(k)) * 0.52));
  const sk = skeleton(B);
  const ix = n => sk.byName[n];

  /* Textura de la túnica: negro húmedo con vetas, agujeros y ruedo deshilachado (alfa) */
  const r = rng(5);
  const fin = Array.from({ length: TIRAS }, () => 0.86 + r() * 0.14);
  const W = 512, H = 512;
  const tela = canvasTex(W, H, (d, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h, i = (y * w + x) * 4;
      const n = tileNoise(u, v, 10, 4, 1), veta = Math.pow(Math.abs(Math.sin(u * 140 + n * 6)), 3);
      const k = 16 + n * 12 + veta * 16;
      d[i] = k; d[i + 1] = k + 1; d[i + 2] = k + 5;
      // alfa: jirones verticales en la parte baja (v → 1) y algunos agujeros
      let a = 255;
      const tu = u * TIRAS, ti = Math.floor(tu), fr = tu - ti;
      const gap = 0.5 * smooth(0.66, 1.0, v + n * 0.05);
      if (fr < gap / 2 || fr > 1 - gap / 2) a = 0;
      if (v > fin[ti % TIRAS] + n * 0.03) a = 0;
      const hole = tileNoise(u, v, 18, 2, 7);
      if (v > 0.3 && v < 0.85 && hole > 0.34) a = 0;
      d[i + 3] = a;
    }
  }, { jpeg: false });
  const telaN = normalTex(256, 256, (u, v) => Math.pow(Math.abs(Math.sin(u * 140 + tileNoise(u, v, 10, 3, 1) * 6)), 2) * 0.5 + tileNoise(u, v, 24, 3, 3) * 0.6, 3);
  const M = [
    new THREE.MeshStandardMaterial({ name: 'tunica', map: tela, normalMap: telaN, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.08, normalScale: new THREE.Vector2(0.6, 0.6) }),
    new THREE.MeshStandardMaterial({ name: 'vacio', color: 0x000000, roughness: 1, metalness: 0 }),
    new THREE.MeshStandardMaterial({ name: 'manos', color: 0x9d9a93, roughness: 0.55, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ name: 'capucha', map: tela, normalMap: telaN, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.05, normalScale: new THREE.Vector2(0.6, 0.6) }),
  ];
  const parts = [];
  const put = (g, mat, w) => parts.push({ g: weigh(g, w), mat });

  /* Túnica: torno con pliegues, que se abre hacia abajo en jirones largos */
  const prof = new THREE.SplineCurve([[0.1, 1.74], [0.2, 1.68], [0.28, 1.6], [0.27, 1.48], [0.23, 1.3], [0.22, 1.12], [0.25, 0.9], [0.3, 0.65], [0.37, 0.4], [0.43, 0.18], [0.47, 0.0]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(46);
  const tunica = new THREE.LatheGeometry(prof.reverse().map(p => p), 64);   // v: 0 abajo → 1 arriba; se invierte abajo
  { const p = tunica.attributes.position, uv = tunica.attributes.uv, v3 = V(0, 0, 0);
    for (let i = 0; i < p.count; i++) {
      v3.fromBufferAttribute(p, i);
      const a = Math.atan2(v3.x, v3.z), y = v3.y;
      const uu = uv.getX(i);
      uv.setY(i, y / 1.74);                                    // la imagen se pinta con v=1 en el ruedo (flipY)
      const bajo = 1 - y / 1.74;
      const pl = Math.sin(a * 9 + fbm(a, y * 2, 0, 2) * 2.5) * (0.012 + 0.04 * bajo) + fbm(Math.cos(a) * 2, y * 3, Math.sin(a) * 2, 3) * 0.03 * bajo;
      const rad = Math.hypot(v3.x, v3.z) + pl;
      // Jirones: cada tira se estira hacia abajo un largo distinto
      const ti = Math.floor(uu * TIRAS) % TIRAS;
      const extra = y < 0.45 ? (0.15 + (fin[ti] - 0.86) * 4) * Math.pow(1 - y / 0.45, 1.6) : 0;
      const ny = y - extra;
      const nr = rad * (1 - 0.15 * Math.pow(Math.max(0, 1 - y / 0.45), 2));
      p.setXYZ(i, Math.sin(a) * nr, ny, Math.cos(a) * nr);
    }
    tunica.computeVertexNormals(); }
  const angW = (v) => {
    const a = (Math.atan2(v.x, v.z) + Math.PI * 2) % (Math.PI * 2);
    const f = a / (Math.PI * 2) * NH, k0 = Math.floor(f) % NH, k1 = (k0 + 1) % NH, t = f - Math.floor(f);
    return [k0, k1, t];
  };
  const pesoTunica = v => {
    if (v.y > 1.45) return [[ix('pecho'), 1]];
    if (v.y > 1.15) { const t = smooth(1.15, 1.45, v.y); return [[ix('espalda'), 1 - t], [ix('pecho'), t]]; }
    if (v.y > 0.8) { const t = smooth(0.8, 1.15, v.y); return [[ix('raiz'), 1 - t], [ix('espalda'), t]]; }
    const [k0, k1, t] = angW(v);
    if (v.y > 0.35) { const s = smooth(0.8, 0.35, v.y); return [[ix('raiz'), 1 - s], [ix('ruedo' + k0), s * (1 - t)], [ix('ruedo' + k1), s * t]]; }
    const s = smooth(0.35, -0.1, v.y);
    return [[ix('ruedo' + k0), (1 - s) * (1 - t)], [ix('ruedo' + k1), (1 - s) * t], [ix('jiron' + k0), s * (1 - t)], [ix('jiron' + k1), s * t]];
  };
  put(tunica, 0, pesoTunica);

  /* Capucha alta y puntiaguda con la cara en sombra */
  const HC = V(0, 1.84, 0.0);
  const cap = new THREE.SphereGeometry(0.2, 40, 30, Math.PI / 2 + 0.9 - Math.PI, Math.PI * 2 - 1.8, 0, 2.3);
  // abertura hacia +Z: SphereGeometry ubica phi=π/2 en +Z con x = -cos(phi)
  cap.rotateY(Math.PI);
  { const p = cap.attributes.position, v3 = V(0, 0, 0);
    for (let i = 0; i < p.count; i++) {
      v3.fromBufferAttribute(p, i);
      v3.y *= 1.25; v3.z *= 1.15;
      if (v3.y > 0.05 && v3.z < 0.05) { const t = (v3.y - 0.05) / 0.2; v3.z -= 0.09 * t * t; v3.y += 0.06 * t * t; }   // punta hacia atrás
      if (v3.y < -0.1) { const t = (-0.1 - v3.y) / 0.25; v3.x *= 1 + 0.5 * t; v3.z *= 1 + 0.35 * t; }                // cae sobre los hombros
      v3.multiplyScalar(1 + fbm(v3.x * 12, v3.y * 12, v3.z * 12, 2) * 0.05);
      v3.add(HC);
      p.setXYZ(i, v3.x, v3.y, v3.z);
    }
    cap.computeVertexNormals(); }
  put(cap, 3, v => v.y > 1.72 ? [[ix('cabeza'), 1]] : [[ix('cabeza'), 0.5], [ix('pecho'), 0.5]]);
  put(blob(V(0, 1.83, -0.01), 0.15, v => { v.y *= 1.15; }, 20, 16), 1, ix('cabeza'));

  /* Mangas anchas y raídas (usan el mismo ruedo deshilachado de la textura) */
  for (const s of [1, -1]) {
    const L = s > 0 ? 'I' : 'D';
    const a = B[ix('hombro' + L)].pos.clone().add(V(-0.05 * s, 0, 0)), b = B[ix('codo' + L)].pos, c = B[ix('mano' + L)].pos.clone().add(V(-0.02 * s, 0.02, -0.08));
    const pts = [a, a.clone().lerp(b, 0.5), b, b.clone().lerp(c, 0.5), c];
    const g = tube(pts, [0.12, 0.1, 0.095, 0.115, 0.15], { radial: 20, caps: false, v0: 0.5, v1: 0.0 });
    { const p = g.attributes.position, uv = g.attributes.uv, v3 = V(0, 0, 0);
      for (let i = 0; i < p.count; i++) {
        v3.fromBufferAttribute(p, i);
        const vv = 1 - uv.getY(i);
        const n = fbm(v3.x * 8, v3.y * 8, v3.z * 8, 3);
        v3.y -= Math.max(0, vv - 0.85) * 1.2 * (0.5 + n);          // la boca de la manga cuelga
        v3.addScaledVector(V(0, 1, 0), n * 0.02);
        p.setXYZ(i, v3.x, v3.y, v3.z);
      }
      g.computeVertexNormals(); }
    put(g, 0, v => {
      const d1 = v.distanceTo(B[ix('hombro' + L)].pos), d2 = v.distanceTo(B[ix('codo' + L)].pos), d3 = v.distanceTo(B[ix('mano' + L)].pos);
      if (d3 < 0.18) return [[ix('mano' + L), 1]];
      const t = smooth(-0.08, 0.08, d1 - d2);
      return [[ix('hombro' + L), 1 - t], [ix('codo' + L), t]];
    });
    /* Mano huesuda: palma, cuatro dedos largos de tres falanges y pulgar */
    const h = B[ix('mano' + L)].pos, fw = c.clone().sub(b).normalize();
    put(blob(h.clone().addScaledVector(fw, 0.03), 0.045, v => { v.y *= 0.4; v.z *= 1.2; }, 14, 10), 2, ix('mano' + L));
    put(tube([b.clone().lerp(h, 0.7), h], [0.028, 0.03], { radial: 10 }), 2, ix('mano' + L));
    for (let f = 0; f < 5; f++) {
      const pul = f === 4;
      const sp = pul ? -0.9 * s : (f - 1.5) * 0.16 * s;
      const d = fw.clone().applyAxisAngle(V(0, 1, 0), sp);
      let p0 = h.clone().addScaledVector(fw, 0.065).addScaledVector(V(1, 0, 0), (f - 1.5) * 0.018 * s);
      if (pul) p0 = h.clone().addScaledVector(fw, 0.025).add(V(-0.03 * s, -0.01, 0));
      const lens = pul ? [0.04, 0.03] : [0.06, 0.045, 0.035];
      const pts = [p0]; let dir = d.clone();
      lens.forEach(l => { dir = dir.clone().add(V(0, -0.35, 0)).normalize(); pts.push(pts[pts.length - 1].clone().addScaledVector(dir, l)); });
      put(tube(pts, pts.map((_, k) => 0.0105 - k * 0.0022), { radial: 8 }), 2, ix('mano' + L));
      pts.slice(1, -1).forEach(pp => put(blob(pp, 0.0115, null, 8, 6), 2, ix('mano' + L)));
    }
  }
  const { root, tris } = build('dementor', parts, M, sk);

  /* ── Animaciones ── */
  const fps = 24, X = V(1, 0, 0), Y = V(0, 1, 0);
  const tang = k => V(Math.cos(ang(k)), 0, -Math.sin(ang(k)));   // eje que abre el ruedo hacia afuera
  const ruedo = (d, amp, vel = 1) => {
    const tr = [];
    for (let k = 0; k < NH; k++) {
      tr.push(rotTrack('ruedo' + k, d, fps, t => qAxis(tang(k), (0.08 + Math.sin((t / d) * Math.PI * 2 * vel + k * 0.9) * 0.1) * amp).multiply(qAxis(Y, Math.sin((t / d) * Math.PI * 2 * vel + k) * 0.06 * amp))));
      tr.push(rotTrack('jiron' + k, d, fps, t => qAxis(tang(k), (0.1 + Math.sin((t / d) * Math.PI * 2 * vel + k * 0.9 - 1.2) * 0.22) * amp)));
    }
    return tr;
  };
  const flotar = (() => {
    const d = 3.2, tr = ruedo(d, 1);
    const w = t => (t / d) * Math.PI * 2;
    tr.push(posTrack('raiz', B[0].pos, d, fps, t => [0, Math.sin(w(t)) * 0.05, 0]));
    tr.push(rotTrack('raiz', d, fps, t => [0.08 + Math.sin(w(t) + 1) * 0.03, 0, Math.sin(w(t)) * 0.02]));
    tr.push(rotTrack('cabeza', d, fps, t => [0.1 + Math.sin(w(t) + 2) * 0.05, Math.sin(w(t)) * 0.12, 0]));
    for (const [L, s] of [['I', 1], ['D', -1]]) {
      tr.push(rotTrack('hombro' + L, d, fps, t => [Math.sin(w(t) + s) * 0.08, 0, s * (-0.15 + Math.sin(w(t) + s * 0.5) * 0.06)]));
      tr.push(rotTrack('codo' + L, d, fps, t => [Math.sin(w(t) + 1.5) * 0.12, 0, 0]));
      tr.push(rotTrack('mano' + L, d, fps, t => [0.2 + Math.sin(w(t) + 2.5) * 0.15, 0, 0]));
    }
    return new THREE.AnimationClip('flotar', d, tr);
  })();
  const absorber = (() => {
    const d = 2.0, tr = ruedo(d, 1.8, 2);
    const e = t => smooth(0, 0.6, t) - smooth(1.5, 2.0, t);
    tr.push(rotTrack('raiz', d, fps, t => [0.08 + 0.25 * e(t), 0, 0]));
    tr.push(rotTrack('cabeza', d, fps, t => [0.1 + 0.25 * e(t), 0, 0]));
    tr.push(posTrack('raiz', B[0].pos, d, fps, t => [0, 0.08 * e(t), 0.05 * e(t)]));
    for (const [L, s] of [['I', 1], ['D', -1]]) {
      tr.push(rotTrack('hombro' + L, d, fps, t => [-0.55 * e(t), -0.2 * s * e(t), s * (-0.15 + 0.25 * e(t))]));
      tr.push(rotTrack('codo' + L, d, fps, t => [-0.3 * e(t) + Math.sin(t * 9) * 0.03 * e(t), 0, 0]));
      tr.push(rotTrack('mano' + L, d, fps, t => [-0.2 * e(t), 0, s * 0.15 * Math.sin(t * 7) * e(t)]));
    }
    return new THREE.AnimationClip('absorber', d, tr);
  })();
  const golpe = (() => {
    const d = 0.6, tr = ruedo(d, 2.4, 1);
    const k = t => Math.sin(Math.min(1, t / d) * Math.PI) * Math.exp(-t * 2.5);
    tr.push(rotTrack('raiz', d, fps, t => [0.08 - 0.45 * k(t), 0, 0]));
    tr.push(rotTrack('cabeza', d, fps, t => [-0.4 * k(t), 0, 0]));
    for (const [L, s] of [['I', 1], ['D', -1]]) tr.push(rotTrack('hombro' + L, d, fps, t => [-0.9 * k(t), 0, s * (-0.15 + 0.6 * k(t))]));
    return new THREE.AnimationClip('golpe', d, tr);
  })();
  return { root, clips: [flotar, absorber, golpe], tris };
}
