// Acromántula: araña gigante, negra y peluda, con articulaciones rojas encendidas, ocho ojos violáceos y quelíceros brillantes.
import { THREE, V, blob, build, canvasTex, capsule, normalTex, rng, rotTrack, posTrack, skeleton, smooth, tileNoise, tube, weigh, fbm, qAxis } from './base.js';

export function arana() {
  const CEF = V(0, 0.34, 0.14);   // cefalotórax
  const B = [
    { name: 'raiz', parent: null, pos: V(0, 0.34, 0) },
    { name: 'cefalo', parent: 0, pos: CEF.clone() },
    { name: 'abdomen', parent: 0, pos: V(0, 0.38, -0.08) },
  ];
  const add = (name, parent, pos) => { B.push({ name, parent: typeof parent === 'string' ? B.findIndex(b => b.name === parent) : parent, pos }); return B.length - 1; };
  add('queliceroI', 'cefalo', V(0.04, 0.3, 0.31)); add('queliceroD', 'cefalo', V(-0.04, 0.3, 0.31));
  add('palpoI', 'cefalo', V(0.07, 0.3, 0.29)); add('palpoD', 'cefalo', V(-0.07, 0.3, 0.29));
  const legs = [];
  const ANG = [0.55, 1.15, 1.85, 2.45];   // ángulo desde el frente, en radianes
  for (const s of [1, -1]) for (let i = 0; i < 4; i++) {
    const L = (s > 0 ? 'I' : 'D') + i;
    const a = ANG[i];
    const dir = V(s * Math.sin(a), 0, Math.cos(a));
    const root = CEF.clone().add(V(s * Math.sin(a) * 0.12, -0.01, Math.cos(a) * 0.15 - 0.02));
    const reach = [0.78, 0.86, 0.84, 0.9][i];
    const knee = root.clone().addScaledVector(dir, reach * 0.42).add(V(0, 0.2, 0));
    const ankle = root.clone().addScaledVector(dir, reach * 0.78).add(V(0, 0.07, 0));
    const foot = root.clone().addScaledVector(dir, reach).setY(0.0);
    legs.push({ L, s, i, dir, root, knee, ankle, foot });
    add('fem' + L, 'cefalo', root); add('tib' + L, 'fem' + L, knee); add('tar' + L, 'tib' + L, ankle);
  }
  const sk = skeleton(B);
  const ix = n => sk.byName[n];

  /* Texturas: quitina negra con reflejo violáceo, pelaje en vetas */
  const R = 512;
  const cuerpoTex = canvasTex(R, R, (d, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h, i = (y * w + x) * 4;
      const n = tileNoise(u, v, 8, 4, 4), f = tileNoise(u * 1, v, 120, 2, 11);
      const pelo = Math.pow(Math.abs(Math.sin((u * 220 + n * 9 + f * 3))), 6);
      const k = 22 + n * 14 + pelo * 26;
      d[i] = k + 6 + Math.max(0, n) * 18; d[i + 1] = k - 4; d[i + 2] = k + 10 + Math.max(0, n) * 14; d[i + 3] = 255;
    }
  });
  const cuerpoN = normalTex(R, R, (u, v) => Math.pow(Math.abs(Math.sin(u * 220 + tileNoise(u, v, 8, 3, 4) * 9)), 4) * 0.4 + tileNoise(u, v, 40, 3, 2) * 0.4, 3);
  const M = [
    new THREE.MeshStandardMaterial({ name: 'quitina', map: cuerpoTex, normalMap: cuerpoN, roughness: 0.5, metalness: 0.15 }),
    new THREE.MeshStandardMaterial({ name: 'articulacion', color: 0xd0142e, roughness: 0.3, emissive: 0x6a0010, emissiveIntensity: 1 }),
    new THREE.MeshStandardMaterial({ name: 'ojos', color: 0xb070ff, roughness: 0.05, metalness: 0.3, emissive: 0x7a2ab0, emissiveIntensity: 1 }),
    new THREE.MeshStandardMaterial({ name: 'queliceros', color: 0x3a0f4e, roughness: 0.18, metalness: 0.35, emissive: 0x12001c }),
    new THREE.MeshStandardMaterial({ name: 'pelos', color: 0x1c1720, roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ name: 'patas', color: 0x121014, roughness: 0.22, metalness: 0.35 }),
  ];
  const parts = [];
  const put = (g, mat, w) => parts.push({ g: weigh(g, w), mat });
  const r = rng(11);

  /* Abdomen grande, ovalado e inclinado */
  const AB = V(0, 0.44, -0.34);
  const abd = blob(AB, 1, v => {
    v.set(v.x * 0.3, v.y * 0.27, v.z * 0.38);
    v.applyAxisAngle(V(1, 0, 0), -0.25);
    v.multiplyScalar(1 + fbm(v.x * 9, v.y * 9, v.z * 9, 3) * 0.06);
  }, 40, 30);
  put(abd, 0, ix('abdomen'));
  // pedicelo
  put(capsule(V(0, 0.36, -0.02), V(0, 0.4, -0.12), 0.06, 0.08), 0, ix('abdomen'));
  // Pelos largos sobre el abdomen
  { const p = abd.attributes.position, nrm = abd.attributes.normal;
    for (let k = 0; k < 340; k++) {
      const i = Math.floor(r() * p.count);
      const o = V(p.getX(i), p.getY(i), p.getZ(i)), n = V(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
      if (n.y < -0.5) continue;
      const len = 0.03 + r() * 0.07;
      const d = n.clone().add(V(0, 0.15, -0.6)).normalize();
      const g = new THREE.ConeGeometry(0.0035, len, 3, 1, true); g.translate(0, len / 2, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d)); g.translate(o.x, o.y, o.z);
      put(g, 4, ix('abdomen'));
    } }
  /* Cefalotórax */
  const cef = blob(CEF.clone().add(V(0, 0.01, 0.04)), 1, v => {
    v.set(v.x * 0.15, v.y * 0.095, v.z * 0.2);
    if (v.y > 0) v.y *= 1 + 0.3 * Math.max(0, -v.z / 0.2);
    v.multiplyScalar(1 + fbm(v.x * 14, v.y * 14, v.z * 14, 2) * 0.04);
  }, 32, 22);
  put(cef, 0, ix('cefalo'));
  // Ocho ojos
  const OJOS = [[0.032, 0.395, 0.315, 0.021], [-0.032, 0.395, 0.315, 0.021], [0.07, 0.395, 0.28, 0.013], [-0.07, 0.395, 0.28, 0.013], [0.022, 0.425, 0.29, 0.012], [-0.022, 0.425, 0.29, 0.012], [0.055, 0.418, 0.25, 0.01], [-0.055, 0.418, 0.25, 0.01]];
  for (const [x, y, z, rr] of OJOS) put(blob(V(x, y, z), rr, null, 12, 10), 2, ix('cefalo'));
  // Quelíceros gruesos con colmillos curvos
  for (const s of [1, -1]) {
    const L = s > 0 ? 'I' : 'D';
    const a = V(0.04 * s, 0.33, 0.3), b = V(0.038 * s, 0.24, 0.37), c = V(0.03 * s, 0.17, 0.38);
    put(tube([a, b, c], [0.036, 0.03, 0.022], { radial: 12 }), 3, ix('quelicero' + L));
    const f0 = c.clone(), f1 = c.clone().add(V(-0.012 * s, -0.035, 0.0)), f2 = c.clone().add(V(-0.03 * s, -0.05, -0.02));
    put(tube([f0, f1, f2], [0.012, 0.007, 0.002], { radial: 8 }), 3, ix('quelicero' + L));
    // Pedipalpos
    const pa = V(0.07 * s, 0.3, 0.29), pb = V(0.11 * s, 0.31, 0.39), pc = V(0.12 * s, 0.17, 0.46);
    put(tube([pa, pb, pc], [0.02, 0.017, 0.013], { radial: 8 }), 5, ix('palpo' + L));
  }
  /* Patas: coxa roja encendida, fémur alto, tibia y tarso afilado; pelos cortos */
  for (const g of legs) {
    const { L, root, knee, ankle, foot, dir } = g;
    const coxa = root.clone().addScaledVector(knee.clone().sub(root).normalize(), 0.09);
    put(capsule(root, coxa, 0.046, 0.042, 12), 1, ix('fem' + L));
    put(tube([coxa, coxa.clone().lerp(knee, 0.5).add(V(0, 0.02, 0)), knee], [0.042, 0.04, 0.033], { radial: 12 }), 5, ix('fem' + L));
    put(blob(knee, 0.034, null, 12, 10), 5, ix('tib' + L));
    { const kb = knee.clone().lerp(ankle, 0.12); put(capsule(knee.clone().lerp(ankle, 0.04), kb, 0.033, 0.031, 12), 1, ix('tib' + L)); }
    put(tube([knee, knee.clone().lerp(ankle, 0.5).addScaledVector(dir, 0.02), ankle], [0.031, 0.027, 0.022], { radial: 12 }), 5, ix('tib' + L));
    put(blob(ankle, 0.02, null, 10, 8), 5, ix('tar' + L));
    put(tube([ankle, ankle.clone().lerp(foot, 0.6).addScaledVector(dir, 0.015), foot], [0.021, 0.014, 0.005], { radial: 10 }), 5, ix('tar' + L));
    for (const [a, b, bone] of [[coxa, knee, 'fem'], [knee, ankle, 'tib']]) {
      for (let k = 0; k < 9; k++) {
        const t = r(), o = a.clone().lerp(b, t);
        const side = V(r() - 0.5, r() - 0.2, r() - 0.5).normalize();
        const len = 0.025 + r() * 0.035;
        const d = side.clone().addScaledVector(b.clone().sub(a).normalize(), 0.7).normalize();
        const h = new THREE.ConeGeometry(0.003, len, 3, 1, true); h.translate(0, len / 2, 0);
        h.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d)); h.translate(o.x + side.x * 0.02, o.y + side.y * 0.02, o.z + side.z * 0.02);
        put(h, 4, ix(bone + L));
      }
    }
  }
  const { root, tris } = build('acromantula', parts, M, sk);

  /* ── Animaciones (ejes del mundo en reposo; la araña mira hacia +Z) ── */
  const fps = 30, Y = V(0, 1, 0), X = V(1, 0, 0);
  const levanta = g => V().crossVectors(g.dir, Y).normalize();   // girar sobre este eje sube la pata
  const pata = (g, swing, lift, tib = 0) => (t) => qAxis(Y, swing(t)).multiply(qAxis(levanta(g), -lift(t) * 1)).multiply(qAxis(levanta(g), 0));
  const caminar = (() => {
    const d = 0.8, tr = [];
    for (const g of legs) {
      const grupo = (g.i + (g.s > 0 ? 0 : 1)) % 2;     // trípode alternado
      const ph = t => (t / d) * Math.PI * 2 + grupo * Math.PI;
      tr.push(rotTrack('fem' + g.L, d, fps, t => qAxis(Y, Math.sin(ph(t)) * 0.28 * g.s).multiply(qAxis(levanta(g), Math.max(0, Math.cos(ph(t))) * 0.32))));
      tr.push(rotTrack('tib' + g.L, d, fps, t => qAxis(levanta(g), -Math.max(0, Math.cos(ph(t))) * 0.25)));
    }
    tr.push(posTrack('raiz', B[0].pos, d, fps, t => [0, Math.abs(Math.sin((t / d) * Math.PI * 2)) * 0.012, 0]));
    tr.push(rotTrack('abdomen', d, fps, t => [Math.sin((t / d) * Math.PI * 4) * 0.03, Math.sin((t / d) * Math.PI * 2) * 0.06, 0]));
    tr.push(rotTrack('palpoI', d, fps, t => [Math.sin((t / d) * Math.PI * 2) * 0.2, 0, 0]));
    tr.push(rotTrack('palpoD', d, fps, t => [-Math.sin((t / d) * Math.PI * 2) * 0.2, 0, 0]));
    return new THREE.AnimationClip('caminar', d, tr);
  })();
  const saltar = (() => {
    const d = 0.9, tr = [];
    const agach = t => smooth(0, 0.3, t) - smooth(0.3, 0.42, t);   // se agacha y se impulsa
    const aire = t => smooth(0.36, 0.5, t) - smooth(0.7, 0.88, t);
    for (const g of legs) {
      tr.push(rotTrack('fem' + g.L, d, fps, t => qAxis(levanta(g), -0.25 * agach(t) + 0.45 * aire(t) * (g.i < 2 ? 1.4 : 0.6))));
      tr.push(rotTrack('tib' + g.L, d, fps, t => qAxis(levanta(g), 0.2 * agach(t) - 0.5 * aire(t))));
    }
    tr.push(posTrack('raiz', B[0].pos, d, fps, t => [0, -0.07 * agach(t) + 0.0 * aire(t), 0]));
    tr.push(rotTrack('raiz', d, fps, t => [-0.25 * aire(t), 0, 0]));
    tr.push(rotTrack('queliceroI', d, fps, t => [0, 0, -0.3 * aire(t)]));
    tr.push(rotTrack('queliceroD', d, fps, t => [0, 0, 0.3 * aire(t)]));
    return new THREE.AnimationClip('saltar', d, tr);
  })();
  const atacar = (() => {
    const d = 0.85, tr = [];
    const sube = t => smooth(0, 0.35, t) - smooth(0.62, 0.85, t);
    const muerde = t => smooth(0.38, 0.48, t) - smooth(0.5, 0.62, t);
    for (const g of legs) {
      const front = g.i < 2;
      tr.push(rotTrack('fem' + g.L, d, fps, t => qAxis(levanta(g), front ? 0.9 * sube(t) : -0.15 * sube(t)).multiply(qAxis(Y, front ? -0.3 * g.s * muerde(t) : 0))));
      tr.push(rotTrack('tib' + g.L, d, fps, t => qAxis(levanta(g), front ? -0.6 * sube(t) : 0)));
    }
    tr.push(rotTrack('raiz', d, fps, t => [-0.55 * sube(t), 0, 0]));
    tr.push(posTrack('raiz', B[0].pos, d, fps, t => [0, 0.05 * sube(t), 0.06 * muerde(t)]));
    tr.push(rotTrack('abdomen', d, fps, t => [0.45 * sube(t), 0, 0]));
    tr.push(rotTrack('queliceroI', d, fps, t => [-0.4 * muerde(t), 0, -0.35 * sube(t) + 0.5 * muerde(t)]));
    tr.push(rotTrack('queliceroD', d, fps, t => [-0.4 * muerde(t), 0, 0.35 * sube(t) - 0.5 * muerde(t)]));
    tr.push(rotTrack('palpoI', d, fps, t => [-0.8 * sube(t), 0, 0]));
    tr.push(rotTrack('palpoD', d, fps, t => [-0.8 * sube(t), 0, 0]));
    return new THREE.AnimationClip('atacar', d, tr);
  })();
  const golpe = (() => {
    const d = 0.4, tr = [];
    const k = t => Math.sin(Math.min(1, t / d) * Math.PI) * Math.exp(-t * 4);
    tr.push(rotTrack('raiz', d, fps, t => [0.35 * k(t), 0, 0.2 * k(t)]));
    tr.push(posTrack('raiz', B[0].pos, d, fps, t => [0, 0, -0.06 * k(t)]));
    for (const g of legs) tr.push(rotTrack('fem' + g.L, d, fps, t => qAxis(levanta(g), 0.35 * k(t) * (g.i % 2 ? 1 : -0.5))));
    return new THREE.AnimationClip('golpe', d, tr);
  })();
  return { root, clips: [caminar, saltar, atacar, golpe], tris };
}
