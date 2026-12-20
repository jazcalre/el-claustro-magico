// Duendecillo: criatura pequeña, azul violácea, voladora, de orejas enormes y sonrisa de dientes chuecos.
import { THREE, V, blob, build, canvasTex, capsule, normalTex, rng, rotTrack, posTrack, skeleton, smooth, tileNoise, tube, weigh, fbm } from './base.js';

export function duende() {
  const B = [
    { name: 'cadera', parent: null, pos: V(0, 0, 0) },
    { name: 'espalda', parent: 0, pos: V(0, 0.08, 0) },
    { name: 'pecho', parent: 1, pos: V(0, 0.16, 0) },
    { name: 'cuello', parent: 2, pos: V(0, 0.245, 0) },
    { name: 'cabeza', parent: 3, pos: V(0, 0.27, 0) },
  ];
  const add = (name, parent, pos) => { B.push({ name, parent: typeof parent === 'string' ? B.findIndex(b => b.name === parent) : parent, pos }); return B.length - 1; };
  for (const s of [1, -1]) {
    const L = s > 0 ? 'I' : 'D';
    add('brazo' + L, 'pecho', V(0.058 * s, 0.215, 0));
    add('antebrazo' + L, 'brazo' + L, V(0.125 * s, 0.155, 0.02));
    add('mano' + L, 'antebrazo' + L, V(0.168 * s, 0.098, 0.045));
    add('muslo' + L, 'cadera', V(0.032 * s, -0.025, 0));
    add('pierna' + L, 'muslo' + L, V(0.042 * s, -0.142, 0.02));
    add('pie' + L, 'pierna' + L, V(0.04 * s, -0.262, -0.008));
    add('ala1' + L, 'pecho', V(0.02 * s, 0.195, -0.045));
    add('ala2' + L, 'pecho', V(0.022 * s, 0.17, -0.05));
    add('antena' + L, 'cabeza', V(0.02 * s, 0.392, 0.012));
    add('oreja' + L, 'cabeza', V(0.058 * s, 0.338, -0.005));
  }
  const sk = skeleton(B);
  const ix = n => sk.byName[n];

  /* Texturas: piel azul violácea moteada, con relieve de arrugas */
  const R = 512;
  const piel = canvasTex(R, R, (d, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h;
      const n1 = tileNoise(u, v, 6, 4, 3), n2 = tileNoise(u, v, 22, 3, 9), n3 = tileNoise(u, v, 60, 2, 21);
      const k = 0.62 + n1 * 0.35 + n2 * 0.12 + n3 * 0.06;
      const i = (y * w + x) * 4;
      // azul violáceo con manchas lavanda y sombras índigo
      d[i] = Math.min(255, (112 + n1 * 40 + n2 * 22) * k + 30);
      d[i + 1] = Math.min(255, (108 + n2 * 20) * k + 22);
      d[i + 2] = Math.min(255, (210 + n1 * 25) * k + 30);
      d[i + 3] = 255;
    }
  });
  const pielN = normalTex(R, R, (u, v) => tileNoise(u, v, 30, 3, 5) * 0.6 + tileNoise(u, v, 90, 2, 8) * 0.25, 3.5);
  const alaTex = canvasTex(256, 256, (d, w, h) => {
    const r = rng(7);
    const venas = []; for (let k = 0; k < 7; k++) venas.push(0.12 + k * 0.12 + (r() - 0.5) * 0.04);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h, i = (y * w + x) * 4;
      // venas longitudinales y celdas transversales
      let vena = 0;
      for (const c of venas) vena = Math.max(vena, 1 - Math.min(1, Math.abs(v - c - Math.sin(u * 5 + c * 9) * 0.02) * 90));
      const celdas = 1 - Math.min(1, Math.abs(((u * 9 + Math.sin(v * 13) * 0.3) % 1) - 0.5) * 2 * 1) ;
      const borde = 1 - Math.min(1, Math.abs(celdas - 1) * 40);
      const n = tileNoise(u, v, 8, 3, 2);
      const tono = 0.5 + 0.5 * Math.sin(u * 6 + v * 4 + n * 3);
      const vv = Math.max(vena, borde * 0.6);
      d[i] = 60 + tono * 70 * (1 - vv); d[i + 1] = 70 + (1 - tono) * 80 * (1 - vv); d[i + 2] = 110 + tono * 100 * (1 - vv);
      d[i + 3] = Math.min(255, 105 + n * 30 + vv * 150);
    }
  }, { jpeg: false });

  const M = [
    new THREE.MeshStandardMaterial({ name: 'piel', map: piel, normalMap: pielN, roughness: 0.62, metalness: 0.0, normalScale: new THREE.Vector2(0.8, 0.8) }),
    new THREE.MeshStandardMaterial({ name: 'ojos', color: 0x090003, roughness: 0.08, metalness: 0.2, emissive: 0x200000 }),
    new THREE.MeshStandardMaterial({ name: 'iris', color: 0xb3121c, roughness: 0.2, emissive: 0x5a0306 }),
    new THREE.MeshStandardMaterial({ name: 'boca', color: 0x2a0410, roughness: 0.5 }),
    new THREE.MeshStandardMaterial({ name: 'dientes', color: 0xe8dcb0, roughness: 0.35 }),
    new THREE.MeshStandardMaterial({ name: 'alas', map: alaTex, transparent: true, side: THREE.DoubleSide, roughness: 0.25, metalness: 0.1, depthWrite: false }),
    new THREE.MeshStandardMaterial({ name: 'garras', color: 0x14101c, roughness: 0.3 }),
  ];
  const parts = [];
  const put = (g, mat, w) => parts.push({ g: weigh(g, w), mat });

  /* Torso */
  const prof = [[-0.046, 0.0], [-0.04, 0.028], [-0.022, 0.044], [0.01, 0.042], [0.05, 0.036], [0.085, 0.043], [0.12, 0.049], [0.16, 0.056], [0.195, 0.055], [0.222, 0.042], [0.24, 0.022], [0.262, 0.016], [0.29, 0.017]];
  const torso = new THREE.LatheGeometry(prof.map(([y, r]) => new THREE.Vector2(r, y)), 28);
  { const p = torso.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      v.z *= 0.78;
      if (v.z > 0 && v.y > 0.04 && v.y < 0.13) v.z += 0.012 * Math.sin(((v.y - 0.04) / 0.09) * Math.PI);      // panza
      if (v.y > 0.12 && v.y < 0.2) v.x *= 1 + 0.06 * Math.sin(v.y * 160) * (Math.abs(v.x) > 0.03 ? 1 : 0);    // costillas
      v.addScaledVector(v.clone().setY(0).normalize(), fbm(v.x * 40, v.y * 40, v.z * 40, 2) * 0.003);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    torso.computeVertexNormals(); }
  put(torso, 0, v => {
    if (v.y > 0.235) return [[ix('cuello'), 1]];
    if (v.y > 0.16) return [[ix('pecho'), 1]];
    if (v.y > 0.08) { const t = smooth(0.08, 0.16, v.y); return [[ix('espalda'), 1 - t], [ix('pecho'), t]]; }
    const t = smooth(0.0, 0.08, v.y); return [[ix('cadera'), 1 - t], [ix('espalda'), t]];
  });

  /* Cabeza: cráneo alargado, mentón en punta, ceño marcado */
  const C = V(0, 0.332, 0.004);
  const cabeza = blob(C, 0.07, v => {
    v.x *= 0.9; v.y *= 1.04; v.z *= 0.96;
    if (v.y > 0) { v.y *= 1.12; v.z -= 0.012 * (v.y / 0.07); }
    if (v.y < 0) { const t = -v.y / 0.07; v.x *= 1 - 0.5 * t * t; v.z *= 1 - 0.25 * t; if (v.z > 0) v.z += 0.02 * t; v.y *= 1.2; }
    if (v.z > 0.035 && v.y > 0.004 && v.y < 0.026) v.z += 0.008 * Math.sin(((v.y - 0.004) / 0.022) * Math.PI);   // ceño
    for (const s of [1, -1]) { const d = Math.hypot(v.x - 0.027 * s, v.y - 0.004, v.z - 0.058); if (d < 0.022) v.z -= 0.009 * (1 - d / 0.022); } // cuencas
    if (v.z > 0.04 && v.y < -0.012 && v.y > -0.04) v.z += 0.006;   // pómulos de la sonrisa
    v.multiplyScalar(1 + fbm(v.x * 60, v.y * 60, v.z * 60, 2) * 0.02);
  }, 36, 28);
  put(cabeza, 0, ix('cabeza'));
  // Ojos: iris rojo con pupila negra brillante
  for (const s of [1, -1]) {
    put(blob(V(0.026 * s, 0.336, 0.05), 0.0165, v => { v.z *= 0.7; }, 16, 12), 2, ix('cabeza'));
    put(blob(V(0.026 * s, 0.336, 0.056), 0.0125, v => { v.z *= 0.65; }, 16, 12), 1, ix('cabeza'));
  }
  // Sonrisa: boca oscura en media luna + dientes irregulares
  const boca = new THREE.TorusGeometry(0.032, 0.0075, 8, 24, Math.PI * 0.95);
  boca.rotateZ(Math.PI + Math.PI * 0.025); boca.scale(1, 0.62, 0.9); boca.translate(0, 0.318, 0.073);
  { const p = boca.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - Math.pow(p.getX(i) / 0.032, 2) * 0.02); boca.computeVertexNormals(); }
  put(boca, 3, ix('cabeza'));
  { const r = rng(3);
    for (let k = 0; k < 13; k++) {
      const a = Math.PI + (k + 0.5) / 13 * Math.PI * 0.95 + Math.PI * 0.025;
      const x = Math.cos(a) * 0.031, y = 0.318 + Math.sin(a) * 0.031 * 0.5, z = 0.077 - Math.pow(x / 0.031, 2) * 0.02;
      const d = new THREE.ConeGeometry(0.0034, 0.008 + r() * 0.004, 4);
      d.rotateZ(Math.PI + (r() - 0.5) * 0.4); d.translate(x, y + 0.0055, z);
      put(d, 4, ix('cabeza'));
    } }
  // Orejas enormes en punta, curvadas y con volumen
  for (const s of [1, -1]) {
    const sh = new THREE.Shape();
    sh.moveTo(0, -0.026); sh.bezierCurveTo(0.05, -0.03, 0.1, -0.012, 0.15, 0.012); sh.bezierCurveTo(0.1, 0.012, 0.05, 0.032, 0, 0.026); sh.lineTo(0, -0.026);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 2, curveSegments: 14 });
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, p.getZ(i) - 0.5 * x * x - 0.012 * Math.cos((p.getY(i) / 0.03) * Math.PI / 2)); }
    g.computeVertexNormals();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, s > 0 ? -0.35 : Math.PI + 0.35, s > 0 ? 0.42 : -0.42 + 0, 'YXZ'));
    g.applyQuaternion(q);
    if (s < 0) g.rotateZ(0); // ya espejada por la rotación
    g.translate(0.052 * s, 0.338, -0.006);
    put(g, 0, ix('oreja' + (s > 0 ? 'I' : 'D')));
  }
  // Antenas
  for (const s of [1, -1]) {
    const pts = [V(0.018 * s, 0.385, 0.012), V(0.028 * s, 0.43, 0.02), V(0.05 * s, 0.47, 0.03), V(0.07 * s, 0.49, 0.045)];
    put(tube(pts, [0.0045, 0.0035, 0.003, 0.0025], { radial: 6 }), 0, ix('antena' + (s > 0 ? 'I' : 'D')));
    put(blob(V(0.072 * s, 0.492, 0.047), 0.0065, null, 10, 8), 0, ix('antena' + (s > 0 ? 'I' : 'D')));
  }
  /* Brazos largos y flacos con manos de tres dedos */
  for (const s of [1, -1]) {
    const L = s > 0 ? 'I' : 'D';
    const sh = B[ix('brazo' + L)].pos, el = B[ix('antebrazo' + L)].pos, wr = B[ix('mano' + L)].pos;
    put(capsule(sh, el, 0.0145, 0.0105), 0, ix('brazo' + L));
    put(capsule(el, wr, 0.0105, 0.0075), 0, ix('antebrazo' + L));
    put(blob(el, 0.0102, null, 10, 8), 0, ix('antebrazo' + L));
    const dir = wr.clone().sub(el).normalize();
    const palma = blob(wr.clone().addScaledVector(dir, 0.01), 0.012, v => { v.y *= 0.6; v.multiplyScalar(1); }, 12, 10);
    put(palma, 0, ix('mano' + L));
    for (let f = 0; f < 4; f++) {
      const ang = (f - 1.5) * 0.45 + (f === 0 ? -0.5 : 0);
      const fd = dir.clone().applyAxisAngle(V(0, 1, 0), ang * s).normalize();
      const a = wr.clone().addScaledVector(dir, 0.022).addScaledVector(fd, 0.004);
      const m = a.clone().addScaledVector(fd, f === 0 ? 0.018 : 0.026).add(V(0, -0.004, 0));
      const b = m.clone().addScaledVector(fd, f === 0 ? 0.012 : 0.02).add(V(0, -0.01, 0));
      put(tube([a, m, b], [0.0042, 0.0034, 0.0022], { radial: 6 }), 0, ix('mano' + L));
      const g = new THREE.ConeGeometry(0.0024, 0.009, 5); g.translate(0, 0.0045, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(m).normalize())); g.translate(b.x, b.y, b.z);
      put(g, 6, ix('mano' + L));
    }
    /* Piernas de pies largos */
    const hp = B[ix('muslo' + L)].pos, kn = B[ix('pierna' + L)].pos, an = B[ix('pie' + L)].pos;
    put(capsule(hp, kn, 0.019, 0.0135), 0, ix('muslo' + L));
    put(capsule(kn, an, 0.013, 0.0085), 0, ix('pierna' + L));
    put(blob(kn, 0.0128, null, 10, 8), 0, ix('pierna' + L));
    const toe = an.clone().add(V(0.004 * s, -0.012, 0.05));
    put(tube([an, an.clone().add(V(0, -0.009, 0.02)), toe], [0.009, 0.008, 0.006], { radial: 8 }), 0, ix('pie' + L));
    for (let f = 0; f < 3; f++) {
      const fd = V((f - 1) * 0.35 * s, -0.25, 1).normalize();
      const a = toe.clone(), b = a.clone().addScaledVector(fd, 0.028);
      put(tube([a, a.clone().lerp(b, 0.5).add(V(0, 0.003, 0)), b], [0.0042, 0.0034, 0.002], { radial: 6 }), 0, ix('pie' + L));
      const g = new THREE.ConeGeometry(0.0022, 0.008, 5); g.translate(0, 0.004, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), fd)); g.translate(b.x, b.y, b.z);
      put(g, 6, ix('pie' + L));
    }
    /* Alas de insecto: dos por lado, translúcidas con venas */
    for (const [k, len, wdt, dir] of [[1, 0.2, 0.05, V(0.55 * s, 0.75, -0.38)], [2, 0.15, 0.04, V(0.75 * s, 0.25, -0.45)]]) {
      const shp = new THREE.Shape();
      shp.moveTo(0, 0); shp.bezierCurveTo(len * 0.25, wdt * 0.9, len * 0.8, wdt * 1.1, len, wdt * 0.15);
      shp.bezierCurveTo(len * 0.85, -wdt * 0.5, len * 0.3, -wdt * 0.45, 0, 0);
      const g = new THREE.ShapeGeometry(shp, 16);
      // UV a la caja de la forma (u a lo largo del ala)
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) { uv.setXY(i, p.getX(i) / len, (p.getY(i) + wdt * 0.6) / (wdt * 1.8)); p.setZ(i, Math.sin((p.getX(i) / len) * Math.PI) * 0.01); }
      const d = dir.clone().normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), d);
      g.applyQuaternion(q);
      // gira sobre su eje para que la membrana mire hacia atrás/afuera
      const n = V(0, 0, 1).applyQuaternion(q); const want = V(0.25 * s, 0, -1).normalize();
      const proj = want.clone().addScaledVector(d, -want.dot(d)).normalize();
      const ang = Math.atan2(V().crossVectors(n, proj).dot(d), n.dot(proj));
      g.applyAxisAngle ? g.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(d, ang)) : 0;
      const o = B[ix('ala' + k + L)].pos; g.translate(o.x, o.y, o.z);
      g.computeVertexNormals();
      put(g, 5, ix('ala' + k + L));
    }
  }
  const { root, tris } = build('duendecillo', parts, M, sk);

  /* ── Animaciones ── */
  const fps = 30, Z = V(0, 0, 1), X = V(1, 0, 0), Y = V(0, 1, 0);
  const aleteo = (t, s, k, amp = 0.75) => [0, 0, s * (Math.sin(t * Math.PI * 2 * 8.33 + k * 0.9) * amp - 0.1)];
  const alas = (dur, extra = () => 1) => ['I', 'D'].flatMap(L => { const s = L === 'I' ? 1 : -1; return [1, 2].map(k => rotTrack('ala' + k + L, dur, 60, t => aleteo(t, s, k, 0.75 * extra(t)))); });
  const vuelo = (() => {
    const d = 1.2, tr = [...alas(d)];
    tr.push(posTrack('cadera', B[0].pos, d, fps, t => [0, Math.sin((t / d) * Math.PI * 2) * 0.012, 0]));
    tr.push(rotTrack('cadera', d, fps, t => [0.25 + Math.sin((t / d) * Math.PI * 2) * 0.05, 0, Math.sin((t / d) * Math.PI * 2 * 1) * 0.04]));
    tr.push(rotTrack('pecho', d, fps, t => [-0.1 + Math.sin((t / d) * Math.PI * 2 + 1) * 0.05, 0, 0]));
    tr.push(rotTrack('cabeza', d, fps, t => [-0.15 + Math.sin((t / d) * Math.PI * 2 + 2) * 0.06, Math.sin((t / d) * Math.PI * 2) * 0.15, 0]));
    for (const [L, s] of [['I', 1], ['D', -1]]) {
      tr.push(rotTrack('brazo' + L, d, fps, t => [-0.5 + Math.sin((t / d) * Math.PI * 2 + s) * 0.15, 0, s * (-0.45 + Math.sin((t / d) * Math.PI * 2) * 0.1)]));
      tr.push(rotTrack('antebrazo' + L, d, fps, t => [-0.5 + Math.sin((t / d) * Math.PI * 2 + 1 + s) * 0.2, 0, 0]));
      tr.push(rotTrack('muslo' + L, d, fps, t => [0.35 + Math.sin((t / d) * Math.PI * 2 + s * 1.5) * 0.2, 0, s * 0.05]));
      tr.push(rotTrack('pierna' + L, d, fps, t => [0.6 + Math.sin((t / d) * Math.PI * 2 + s * 1.5 + 0.8) * 0.25, 0, 0]));
      tr.push(rotTrack('pie' + L, d, fps, t => [0.4, 0, 0]));
      tr.push(rotTrack('antena' + L, d, fps, t => [Math.sin((t / d) * Math.PI * 4 + s) * 0.12, 0, s * Math.sin((t / d) * Math.PI * 2) * 0.1]));
      tr.push(rotTrack('oreja' + L, d, fps, t => [0, 0, s * Math.sin((t / d) * Math.PI * 2 * 2) * 0.06]));
    }
    return new THREE.AnimationClip('volar', d, tr);
  })();
  const ataque = (() => {
    const d = 0.9, tr = [...alas(d, t => 1.3)];
    const e = t => Math.sin(Math.min(1, t / d) * Math.PI);           // 0 → 1 → 0
    const w = t => smooth(0, 0.35, t) - smooth(0.45, 0.8, t);       // carga y zarpazo
    tr.push(rotTrack('cadera', d, fps, t => [0.25 + 0.15 * w(t), 0, 0]));
    tr.push(rotTrack('pecho', d, fps, t => [-0.1 - 0.3 * smooth(0, 0.3, t) + 0.5 * smooth(0.35, 0.5, t) - 0.2 * smooth(0.6, 0.9, t), 0, 0]));
    tr.push(rotTrack('cabeza', d, fps, t => [0.25 * e(t), 0, 0]));
    for (const [L, s] of [['I', 1], ['D', -1]]) {
      tr.push(rotTrack('brazo' + L, d, fps, t => [-0.5 - 1.5 * smooth(0, 0.35, t) + 1.3 * smooth(0.38, 0.55, t) + 0.7 * smooth(0.6, 0.9, t), 0, s * (-0.45 + 0.7 * smooth(0, 0.35, t) - 0.7 * smooth(0.6, 0.9, t))]));
      tr.push(rotTrack('antebrazo' + L, d, fps, t => [-0.5 - 0.9 * smooth(0, 0.35, t) + 1.1 * smooth(0.38, 0.55, t) + 0.3 * smooth(0.6, 0.9, t), 0, 0]));
      tr.push(rotTrack('muslo' + L, d, fps, t => [0.35 - 0.5 * e(t), 0, s * 0.1 * e(t)]));
      tr.push(rotTrack('pierna' + L, d, fps, t => [0.6 + 0.3 * e(t), 0, 0]));
      tr.push(rotTrack('oreja' + L, d, fps, t => [0, -s * 0.3 * e(t), -s * 0.25 * e(t)]));
    }
    return new THREE.AnimationClip('atacar', d, tr);
  })();
  const golpe = (() => {
    const d = 0.45, tr = [...alas(d, () => 0.4)];
    const k = t => Math.sin(Math.min(1, t / d) * Math.PI) * Math.exp(-t * 3);
    tr.push(rotTrack('cadera', d, fps, t => [0.25 - 0.8 * k(t), 0, 0.3 * k(t)]));
    tr.push(rotTrack('cabeza', d, fps, t => [-0.6 * k(t), 0.3 * k(t), 0]));
    for (const [L, s] of [['I', 1], ['D', -1]]) {
      tr.push(rotTrack('brazo' + L, d, fps, t => [-0.5 - 1.2 * k(t), 0, s * (-0.45 + 0.9 * k(t))]));
      tr.push(rotTrack('muslo' + L, d, fps, t => [0.35 - 0.6 * k(t), 0, s * 0.3 * k(t)]));
    }
    return new THREE.AnimationClip('golpe', d, tr);
  })();
  return { root, clips: [vuelo, ataque, golpe], tris };
}
