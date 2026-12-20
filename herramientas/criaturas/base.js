// Piezas comunes para modelar las criaturas: ruido, texturas pintadas en canvas, tubos, piel (skinning) y armado del GLB.
// Todo es original y se genera por código: no hay modelos ni texturas de terceros.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ── Azar con semilla y ruido ── */
export function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const P = new Uint8Array(512);
{ const r = rng(1234); const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
const fade = t => t * t * (3 - 2 * t);
const h3 = (x, y, z) => P[P[P[x & 255] + (y & 255)] + (z & 255)] / 255;
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = fade(x - xi), yf = fade(y - yi), zf = fade(z - zi);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(h3(xi, yi, zi), h3(xi + 1, yi, zi), xf), L(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), xf), yf),
    L(L(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), xf), L(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), xf), yf), zf) * 2 - 1;
}
export function fbm(x, y, z, oct = 4) { let a = 0.5, s = 0, f = 1; for (let i = 0; i < oct; i++) { s += a * noise3(x * f, y * f, z * f); f *= 2.03; a *= 0.5; } return s; }
/** Ruido 2D que se repite (para texturas sin costuras). */
export function tileNoise(u, v, scale, oct = 4, seed = 0) {
  // Se muestrea sobre un toro en 3D: continuo en los bordes de la textura.
  const a = u * Math.PI * 2, b = v * Math.PI * 2, R = scale / (2 * Math.PI);
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) {
    s += amp * noise3((Math.cos(a) * R) * f + seed, (Math.sin(a) * R) * f + seed * 0.7, (Math.cos(b) * R + Math.sin(b) * R * 0.37) * f + i * 17.3);
    f *= 2; amp *= 0.5;
  }
  return s;
}

/* ── Texturas ── */
export function canvasTex(w, h, paint, { jpeg = true, srgb = true, repeat = false } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  paint(img.data, w, h);
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.userData.mimeType = jpeg ? 'image/jpeg' : 'image/png';
  return t;
}
/** Mapa de relieve → mapa de normales (tangente), a partir de una función de altura. */
export function normalTex(w, h, height, strength = 2) {
  const H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = height(x / w, y / h);
  return canvasTex(w, h, (d) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const l = H[y * w + ((x - 1 + w) % w)], r = H[y * w + ((x + 1) % w)], u = H[((y - 1 + h) % h) * w + x], b = H[((y + 1) % h) * w + x];
      const nx = (l - r) * strength, ny = (b - u) * strength, nz = 1;
      const k = 1 / Math.hypot(nx, ny, nz), i = (y * w + x) * 4;
      d[i] = (nx * k * 0.5 + 0.5) * 255; d[i + 1] = (ny * k * 0.5 + 0.5) * 255; d[i + 2] = (nz * k * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  }, { srgb: false });
}

/* ── Geometría ── */
const UP = new THREE.Vector3(0, 1, 0);
/** Tubo con radio variable a lo largo de una lista de puntos, con tapas redondeadas. */
export function tube(points, radii, { radial = 10, caps = true, capSeg = 4, v0 = 0, v1 = 1, ovalX = 1 } = {}) {
  const pts = points.map(p => p.clone());
  const n = pts.length;
  const T = pts.map((p, i) => new THREE.Vector3().subVectors(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]).normalize());
  // Marco que no gira (transporte paralelo)
  let N0 = new THREE.Vector3().crossVectors(T[0], Math.abs(T[0].y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize();
  const Ns = [], Bs = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) { const ax = new THREE.Vector3().crossVectors(T[i - 1], T[i]); const s = ax.length(); if (s > 1e-6) { ax.normalize(); N0 = N0.clone().applyAxisAngle(ax, Math.asin(Math.min(1, s))); } }
    Ns.push(N0.clone()); Bs.push(new THREE.Vector3().crossVectors(T[i], N0).normalize());
  }
  const rings = []; // {c, N, B, r, v}
  let len = 0; const acc = [0];
  for (let i = 1; i < n; i++) { len += pts[i].distanceTo(pts[i - 1]); acc.push(len); }
  if (caps) for (let k = capSeg; k >= 1; k--) { const a = (k / capSeg) * Math.PI / 2; rings.push({ c: pts[0].clone().addScaledVector(T[0], -Math.sin(a) * radii[0]), N: Ns[0], B: Bs[0], r: Math.cos(a) * radii[0] + 1e-4, v: v0 }); }
  for (let i = 0; i < n; i++) rings.push({ c: pts[i], N: Ns[i], B: Bs[i], r: radii[i], v: v0 + (v1 - v0) * (acc[i] / (len || 1)) });
  if (caps) for (let k = 1; k <= capSeg; k++) { const a = (k / capSeg) * Math.PI / 2; rings.push({ c: pts[n - 1].clone().addScaledVector(T[n - 1], Math.sin(a) * radii[n - 1]), N: Ns[n - 1], B: Bs[n - 1], r: Math.cos(a) * radii[n - 1] + 1e-4, v: v1 }); }
  const pos = [], uv = [], idx = [];
  rings.forEach((R, j) => {
    for (let s = 0; s <= radial; s++) {
      const a = (s / radial) * Math.PI * 2;
      const p = R.c.clone().addScaledVector(R.N, Math.cos(a) * R.r * ovalX).addScaledVector(R.B, Math.sin(a) * R.r);
      pos.push(p.x, p.y, p.z); uv.push(s / radial, R.v);
    }
  });
  const W = radial + 1;
  for (let j = 0; j < rings.length - 1; j++) for (let s = 0; s < radial; s++) {
    const a = j * W + s, b = a + 1, c = a + W, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** Cápsula afinada entre dos puntos. */
export const capsule = (a, b, r0, r1, radial = 10) => tube([a, a.clone().lerp(b, 0.5), b], [r0, (r0 + r1) / 2, r1], { radial });
export const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Esfera deformada por una función (recibe el punto relativo y lo modifica). */
export function blob(center, r, deform, ws = 32, hs = 24) {
  const g = new THREE.SphereGeometry(r, ws, hs);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); deform && deform(v); v.add(center); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return g;
}

/* ── Esqueleto y pesos ── */
export function skeleton(defs) {
  // defs: [{ name, parent, pos: Vector3 (mundo) }] — todos los huesos sin rotación inicial: ejes locales = ejes del mundo.
  const bones = defs.map(d => { const b = new THREE.Bone(); b.name = d.name; return b; });
  defs.forEach((d, i) => {
    const pw = d.parent != null ? defs[d.parent].pos : V(0, 0, 0);
    bones[i].position.copy(d.pos).sub(pw);
    if (d.parent != null) bones[d.parent].add(bones[i]);
  });
  const byName = Object.fromEntries(defs.map((d, i) => [d.name, i]));
  return { bones, defs, byName, root: bones[0] };
}
/** Asigna pesos a una geometría: fn(posición) → [[hueso, peso], …] (hasta 4). */
export function weigh(g, fn) {
  const p = g.attributes.position, n = p.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(p, i);
    let w = typeof fn === 'number' ? [[fn, 1]] : fn(v);
    w = w.filter(x => x[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const s = w.reduce((a, x) => a + x[1], 0) || 1;
    w.forEach((x, k) => { si[i * 4 + k] = x[0]; sw[i * 4 + k] = x[1] / s; });
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return g;
}
function clean(g) {
  g = g.index ? g : g; // ya indexadas
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.index) { const a = []; for (let i = 0; i < g.attributes.position.count; i++) a.push(i); g.setIndex(a); }
  return g;
}
/** Une las piezas por material y arma la malla con esqueleto. parts: [{ g, mat }] */
export function build(name, parts, materials, sk) {
  const byMat = materials.map(() => []);
  for (const pt of parts) byMat[pt.mat].push(clean(pt.g));
  const used = [], geos = [];
  byMat.forEach((list, i) => { if (list.length) { geos.push(mergeGeometries(list, false)); used.push(materials[i]); } });
  const geo = mergeGeometries(geos, true);
  geo.computeBoundingSphere();
  const mesh = new THREE.SkinnedMesh(geo, used);
  mesh.name = name + '_malla';
  const skel = new THREE.Skeleton(sk.bones);
  const root = new THREE.Group(); root.name = name;
  root.add(sk.root); root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(skel);
  return { root, mesh, tris: geo.index.count / 3 };
}

/* ── Animación ── */
const Q = new THREE.Quaternion(), E = new THREE.Euler();
/** Pista de rotación: f(t) → [rx, ry, rz] en radianes (orden XYZ, ejes del mundo en reposo). */
export function rotTrack(bone, dur, fps, f) {
  const times = [], vals = [];
  const n = Math.max(2, Math.round(dur * fps));
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * dur; const r = f(t);
    if (r.isQuaternion) Q.copy(r); else Q.setFromEuler(E.set(r[0], r[1], r[2], r[3] || 'XYZ'));
    times.push(t); vals.push(Q.x, Q.y, Q.z, Q.w);
  }
  return new THREE.QuaternionKeyframeTrack(bone + '.quaternion', times, vals);
}
export function posTrack(bone, base, dur, fps, f) {
  const times = [], vals = [];
  const n = Math.max(2, Math.round(dur * fps));
  for (let i = 0; i <= n; i++) { const t = (i / n) * dur; const d = f(t); times.push(t); vals.push(base.x + d[0], base.y + d[1], base.z + d[2]); }
  return new THREE.VectorKeyframeTrack(bone + '.position', times, vals);
}
export const qAxis = (axis, ang) => new THREE.Quaternion().setFromAxisAngle(axis.clone().normalize(), ang);
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export { THREE };
