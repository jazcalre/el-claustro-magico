// Snitch dorada: esfera de oro grabada con volutas y dos alas de plumas metálicas. Diseño propio, generado por código.
// El eje de las alas es X y el frente es +Z (hacia donde mira lookAt).
import { THREE, V, build, canvasTex, normalTex, rotTrack, skeleton, smooth, tileNoise, tube, weigh } from './base.js';

const R = 0.1;
/** Relieve del grabado: u da la vuelta al eje de las alas, v va de un ala a la otra. 1 = superficie, 0 = surco. */
function grabado(u, v) {
  let h = 1;
  const surco = (d, w) => { h = Math.min(h, smooth(w * 0.35, w, Math.abs(d))); };
  // Anillos alrededor de cada ala y doble costura en el ecuador
  for (const c of [0.1, 0.135, 0.29, 0.71, 0.865, 0.9]) surco(v - c, 0.009);
  for (const c of [0.482, 0.518]) surco(v - c, 0.007);
  // Rayos cortos entre los anillos interiores
  for (const [a, b] of [[0.15, 0.275], [0.725, 0.85]]) if (v > a && v < b) surco((((u * 22 + (v - a) * 6) % 1) + 1) % 1 - 0.5, 0.11);
  // Volutas en espiral, enfrentadas a cada lado del ecuador
  for (const [c, s] of [[0.385, 1], [0.615, -1]]) {
    const n = 7, uu = u * n + (s > 0 ? 0 : 0.5), k = Math.floor(uu), x = (uu - k - 0.5) * 2.1, y = ((v - c) / 0.088) * s;
    const r = Math.hypot(x, y), t = Math.atan2(y, x) * (k % 2 ? -1 : 1);
    if (r < 0.92) { const f = (((t / (Math.PI * 2) + r * 1.75) % 1) + 1) % 1; surco((f - 0.5) * 0.5, 0.075); }
    if (r < 0.13) h = 1;
  }
  return h;
}

export function snitch() {
  const sk = skeleton([
    { name: 'cuerpo', parent: null, pos: V(0, 0, 0) },
    { name: 'alaI', parent: 0, pos: V(R * 0.9, 0.012, -0.01) }, { name: 'puntaI', parent: 1, pos: V(R * 0.9 + 0.13, 0.062, -0.02) },
    { name: 'alaD', parent: 0, pos: V(-R * 0.9, 0.012, -0.01) }, { name: 'puntaD', parent: 3, pos: V(-R * 0.9 - 0.13, 0.062, -0.02) },
  ]);

  const oro = canvasTex(1024, 512, (d, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h, g = grabado(u, v), n = tileNoise(u, v, 9, 3, 4), i = (y * w + x) * 4, k = (0.3 + 0.7 * g) * (0.95 + n * 0.12);
      d[i] = 255 * k; d[i + 1] = (178 + 14 * g) * k; d[i + 2] = (62 + 26 * g) * k; d[i + 3] = 255;
    }
  });
  const oroN = normalTex(1024, 512, (u, v) => grabado(u, v) * 0.9 + tileNoise(u, v, 40, 2, 6) * 0.03, 2.6);
  // Pluma: raquis central y barbas oblicuas (u = ancho, v = largo)
  const barbas = (u, v) => { const c = Math.abs(u - 0.5) * 2; return c < 0.09 ? 1 : 0.45 + 0.28 * Math.sin((v * 30 - c * 5) * Math.PI * 2) - 0.12 * c; };
  const pluma = canvasTex(128, 512, (d, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, k = 0.72 + 0.28 * barbas(x / w, y / h); d[i] = 255 * k; d[i + 1] = 226 * k; d[i + 2] = 158 * k; d[i + 3] = 255; }
  });
  const plumaN = normalTex(128, 512, barbas, 1.6);
  const M = [
    new THREE.MeshStandardMaterial({ name: 'oro', map: oro, normalMap: oroN, metalness: 1, roughness: 0.2 }),
    new THREE.MeshStandardMaterial({ name: 'plumas', map: pluma, normalMap: plumaN, metalness: 0.82, roughness: 0.3, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ name: 'engarce', color: 0xd89a34, metalness: 1, roughness: 0.28 }),
  ];
  const parts = [], ix = n => sk.byName[n];

  const bola = new THREE.SphereGeometry(R, 56, 40); bola.rotateZ(-Math.PI / 2);
  parts.push({ g: weigh(bola, 0), mat: 0 });
  const costura = new THREE.TorusGeometry(R * 1.004, 0.0026, 8, 64); costura.rotateY(Math.PI / 2);
  parts.push({ g: weigh(costura, 0), mat: 2 });

  // Una pluma: lámina curva con quilla central. Nace en `a`, apunta a `dir`, mira a `n`.
  const hoja = (a, dir, n, largo, ancho, curva) => {
    const S = 9, X = dir.clone().normalize(), Z = n.clone().addScaledVector(X, -n.dot(X)).normalize(), Y = V().crossVectors(Z, X), pos = [], uv = [], idx = [];
    for (let i = 0; i <= S; i++) {
      const t = i / S, w = ancho * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.9) ** 0.72), 0.8) * (t === 1 ? 0.05 : 1);
      for (let j = -1; j <= 1; j++) {
        const p = a.clone().addScaledVector(X, t * largo).addScaledVector(Y, (j * w) / 2 - curva * t * t * largo).addScaledVector(Z, (j ? 0 : ancho * 0.09) - 0.1 * t * t * largo);
        pos.push(p.x, p.y, p.z); uv.push((j + 1) / 2, t);
      }
      if (i < S) for (let j = 0; j < 2; j++) { const q = i * 3 + j; idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  for (const s of [1, -1]) {
    const L = s > 0 ? 'I' : 'D', A = sk.defs[ix('ala' + L)].pos, P = sk.defs[ix('punta' + L)].pos;
    // La punta se dobla un poco después que la raíz: el aleteo ondula
    const peso = v => { const t = smooth(0.08, 0.2, Math.abs(v.x) - R * 0.9); return [[ix('ala' + L), 1 - t], [ix('punta' + L), t]]; };
    const hueso = new THREE.CatmullRomCurve3([A.clone().add(V(-0.012 * s, 0, 0)), A.clone().add(V(0.05 * s, 0.04, 0)), P.clone(), P.clone().add(V(0.085 * s, 0.008, -0.012))]);
    const pts = hueso.getPoints(14);
    parts.push({ g: weigh(tube(pts, pts.map((_, i) => 0.0085 * (1 - (i / 14) * 0.72)), { radial: 8 }), peso), mat: 2 });
    const aro = new THREE.TorusGeometry(0.021, 0.0055, 8, 24); aro.rotateY(Math.PI / 2); aro.translate(A.x + 0.004 * s, A.y, A.z);
    parts.push({ g: weigh(aro, 0), mat: 2 });
    const cara = V(0, 0.28, 1);
    // Tres capas: remeras largas, secundarias y cobertoras
    for (const [n, l0, l1, an, z, giro] of [[11, 0.085, 0.215, 0.026, 0, 0], [10, 0.055, 0.115, 0.023, 0.004, 0.06], [9, 0.03, 0.055, 0.019, 0.008, 0.1]]) for (let i = 0; i < n; i++) {
      const t = i / (n - 1), a = hueso.getPoint(0.1 + 0.9 * t).add(V(0, 0, z - i * 0.0004));
      const ang = -1.72 + giro + 1.78 * Math.pow(t, 1.25);                 // de casi vertical hacia abajo a casi horizontal
      parts.push({ g: weigh(hoja(a, V(Math.cos(ang) * s, Math.sin(ang), -0.16), cara, l0 + (l1 - l0) * Math.pow(t, 0.8), an, 0.12 * s), peso), mat: 1 });
    }
  }
  const { root, tris } = build('snitch', parts, M, sk);

  // Aleteo: cuatro ciclos en 0,4 s (el motor acelera la reproducción con la velocidad)
  const w = Math.PI * 2 * 10, d = 0.4;
  const alas = (dur, raiz, punta) => [['I', 1], ['D', -1]].flatMap(([L, s]) => [rotTrack('ala' + L, dur, 80, t => { const [y, z] = raiz(t); return [0, -s * y, s * z]; }), rotTrack('punta' + L, dur, 80, t => [0, 0, s * punta(t)])]);
  const volar = new THREE.AnimationClip('volar', d, alas(d, t => [0.18 + 0.2 * Math.cos(w * t), 0.12 + 0.62 * Math.sin(w * t)], t => 0.42 * Math.sin(w * t - 1.1)));
  // Captura: las alas se rinden y se pliegan contra el cuerpo
  const c = 0.6, captura = new THREE.AnimationClip('captura', c, alas(c, t => { const k = smooth(0.05, 0.5, t); return [0.18 + 1.25 * k, (1 - k) * 0.6 * Math.sin(w * t) - 0.35 * k]; }, t => -0.7 * smooth(0.1, 0.5, t)));
  return { root, clips: [volar, captura], tris };
}
