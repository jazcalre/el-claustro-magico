// Escenas propias para las portadas del Examen de los TIMOS y el artefacto de la pregunta 18 (sin modelos ni texturas de terceros).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mat = (color, roughness = .5, metalness = 0, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness, ...o });
const oro = (r = .28) => mat('#d79a3a', r, 1);
const mesh = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; return o; };
const lienzo = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const torno = (pts, m, s = 96) => mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), s), m);
let semilla = 7; const rnd = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
const veta = (a, b) => lienzo(512, 512, (c, w, h) => { c.fillStyle = a; c.fillRect(0, 0, w, h); for (let i = 0; i < 420; i++) { c.strokeStyle = b; c.globalAlpha = .05 + rnd() * .16; c.lineWidth = .5 + rnd() * 2.5; const y = rnd() * h; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(w * .3, y + rnd() * 16 - 8, w * .6, y + rnd() * 16 - 8, w, y + rnd() * 10 - 5); c.stroke(); } });
const mesa = () => { const m = mesh(new THREE.BoxGeometry(16, .5, 5), mat('#ffffff', .42, 0, { map: veta('#4a2a14', '#180a02'), clearcoat: .35, clearcoatRoughness: .35 }), 0, -.25, 0); return m; };

/** Pelota de 32 gajos de cuero: cada punto se pinta según el gajo más cercano. */
function pelota(r, claro, oscuro) {
  const p = (1 + Math.sqrt(5)) / 2, pent = [], hex = [];
  for (const a of [-1, 1]) for (const b of [-p, p]) pent.push(V(0, a, b), V(a, b, 0), V(b, 0, a));
  for (const a of [-1, 1]) for (const b of [-1, 1]) { for (const c of [-1, 1]) hex.push(V(a, b, c)); hex.push(V(0, a / p, b * p), V(a / p, b * p, 0), V(a * p, 0, b / p)); }
  const cs = [...pent.map(v => [v.normalize(), 1]), ...hex.map(v => [v.normalize(), 0])];
  const W = 1024, H = 512, col = new Uint8Array(W * H * 4), alt = new Uint8Array(W * H * 4), A = new THREE.Color(claro), B = new THREE.Color(oscuro), d = V(0, 0, 0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const th = (1 - y / (H - 1)) * Math.PI, ph = x / W * Math.PI * 2; d.set(-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th));
    let m1 = 9, m2 = 9, t = 0; for (const [v, k] of cs) { const a = Math.acos(Math.min(1, d.dot(v))) + (k ? .055 : 0); if (a < m1) { m2 = m1; m1 = a; t = k; } else if (a < m2) m2 = a; }
    const s = Math.min(1, (m2 - m1) / .035), c = t ? B : A, n = .86 + rnd() * .14, i = (y * W + x) * 4;
    for (let k = 0; k < 3; k++) col[i + k] = 255 * Math.pow([c.r, c.g, c.b][k], 1 / 2.2) * n * (.35 + .65 * s); col[i + 3] = 255; alt[i] = alt[i + 1] = alt[i + 2] = 40 + 200 * Math.sqrt(s) + rnd() * 15; alt[i + 3] = 255;
  }
  const T = a => { const t = new THREE.DataTexture(a, W, H); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const map = T(col); map.colorSpace = THREE.SRGBColorSpace;
  return mesh(new THREE.SphereGeometry(r, 96, 64), mat('#ffffff', .55, 0, { map, bumpMap: T(alt), bumpScale: 2.2, clearcoat: .25, clearcoatRoughness: .5 }));
}
const libro = (w, h, d, c) => { const g = new THREE.Group(); g.add(mesh(new RoundedBoxGeometry(w, h, d, 3, .03), mat(c, .6)), mesh(new THREE.BoxGeometry(w * .97, h * .74, d * .98), mat('#d9c08c', .9), .05, 0, .03)); for (const x of [-.36, .36]) g.add(mesh(new THREE.BoxGeometry(.05, h * 1.015, d * 1.005), oro(.4), x * w, 0, 0)); return g; };

const ESCENAS = {
  deportes(s) {
    s.add(mesa());
    const copa = new THREE.Group(), o = oro(.2);
    copa.add(mesh(new RoundedBoxGeometry(1.5, .5, 1.5, 4, .05), mat('#1c0f08', .25, 0, { clearcoat: 1 }), 0, .25, 0), mesh(new THREE.BoxGeometry(.8, .24, .02), oro(.35), 0, .25, .76));
    const c = torno([[0, 0], [.55, 0], [.55, .08], [.3, .16], [.13, .36], [.11, .6], [.2, .7], [.2, .78], [.12, .86], [.2, .98], [.55, 1.25], [.82, 1.7], [.92, 2.25], [1, 2.5], [1.03, 2.54], [.97, 2.54], [.88, 2.24], [.76, 1.74], [.4, 1.3], [0, 1.2]], o); c.position.y = .5; copa.add(c);
    for (const l of [-1, 1]) { const curva = new THREE.CatmullRomCurve3([V(l * .86, 2.62, 0), V(l * 1.3, 2.82, 0), V(l * 1.52, 2.45, 0), V(l * 1.25, 1.98, 0), V(l * .62, 1.74, 0)]); copa.add(mesh(new THREE.TubeGeometry(curva, 60, .065, 14), o)); }
    const lau = new THREE.Group(); for (const l of [-1, 1]) for (let i = 0; i < 9; i++) { const a = -1.2 + i * .27, h = mesh(new THREE.SphereGeometry(.09, 16, 10), oro(.35), l * Math.cos(a) * .42, Math.sin(a) * .42, 0, 0, 0, l * (a + .5)); h.scale.set(.42, 1, .3); lau.add(h); } lau.position.set(0, 2.3, .82); lau.rotation.x = -.22; copa.add(lau);
    copa.position.set(-.5, 0, -.4); s.add(copa);
    const p = pelota(.85, '#a8642c', '#3a1c0c'); p.position.set(1.35, .85, .7); p.rotation.set(.4, .5, .2); s.add(p);
    const t = mesh(new THREE.SphereGeometry(.34, 48, 32), mat('#c9d64a', .95, 0, { sheen: 1, sheenColor: new THREE.Color('#f2ff9a') }), -1.75, .34, 1.1); s.add(t);
    const cur = []; for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 2; cur.push(V(Math.cos(a) * (.27 + .07 * Math.cos(2 * a)), .22 * Math.sin(2 * a) * 0 + .2 * Math.sin(3 * a) * .55, Math.sin(a) * .27).normalize().multiplyScalar(.342)); }
    const seam = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cur, true), 120, .014, 8), mat('#fffbe8', .8), -1.75, .34, 1.1, .9, .4, .5); s.add(seam);
    return { cam: [0, 1.95, 8.2], mira: [0, 1.5, 0] };
  },
  farandula(s) {
    s.add(mesa());
    const g = new THREE.PlaneGeometry(13, 8, 420, 60), a = g.attributes.position;
    for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i); a.setZ(i, .28 * Math.sin(x * 5.2 + .5 * Math.sin(y * .5 + x)) + .1 * Math.sin(x * 11 + 1)); }
    g.computeVertexNormals(); s.add(mesh(g, mat('#3f060a', .7, 0, { sheen: 1, sheenRoughness: .35, sheenColor: new THREE.Color('#a8281c') }), 0, 3.4, -2.6));
    const mic = new THREE.Group(), cr = mat('#e8d3a6', .16, 1);
    mic.add(torno([[0, 0], [.75, 0], [.78, .06], [.7, .13], [.14, .2], [.07, .3], [.07, 1.35], [.12, 1.4], [.12, 1.55], [0, 1.55]], cr));
    const cab = new THREE.Group(); cab.add(mesh(new RoundedBoxGeometry(.98, 1.45, .72, 10, .33), mat('#1a1210', .5, .6)));
    for (let i = -3; i <= 3; i++) cab.add(mesh(new RoundedBoxGeometry(.05, 1.46 - Math.abs(i) * .05, .76, 3, .02), cr, i * .125, 0, 0));
    cab.add(mesh(new RoundedBoxGeometry(1.03, .17, .79, 4, .05), cr), mesh(new RoundedBoxGeometry(.26, 1.5, .78, 4, .06), cr)); cab.position.set(0, 2.25, 0); cab.rotation.set(-.12, -.42, 0); mic.add(cab);
    mic.position.set(-.35, 0, .5); s.add(mic);
    const f = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .36 : .86, q = Math.PI / 2 + i * Math.PI / 5; f[i ? 'lineTo' : 'moveTo'](Math.cos(q) * r, Math.sin(q) * r); }
    const st = new THREE.Group(); st.add(mesh(new THREE.ExtrudeGeometry(f, { depth: .16, bevelEnabled: true, bevelSize: .07, bevelThickness: .08, bevelSegments: 5 }), oro(.2), 0, 1.5, -.08), torno([[0, 0], [.5, 0], [.5, .22], [.12, .34], [.1, .85], [0, .9]], mat('#1c0f08', .25, 0, { clearcoat: 1 }))); st.position.set(1.75, 0, -.2); st.rotation.y = -.35; s.add(st);
    const di = new THREE.IcosahedronGeometry(.62, 5); const b = mesh(di.toNonIndexed(), mat('#f4e2ba', .06, 1, { flatShading: true }), -2.05, .62, -.3); s.add(b);
    return { cam: [0, 1.95, 8.2], mira: [0, 1.6, 0], foco: true };
  },
  historia(s) {
    s.add(mesa());
    const tv = new THREE.Group();
    tv.add(mesh(new RoundedBoxGeometry(3.3, 2.45, 1.7, 6, .13), mat('#ffffff', .42, 0, { map: veta('#7a4520', '#2a1206'), clearcoat: .5, clearcoatRoughness: .3 })), mesh(new RoundedBoxGeometry(2.42, 2.05, .12, 6, .1), mat('#15100d', .45), -.33, 0, .84));
    const pan = lienzo(512, 420, (c, w, h) => { const cs = ['#d8d2c0', '#d3b83a', '#3aa8a4', '#4a9a40', '#a84a9a', '#b8362c', '#2f4aa8']; cs.forEach((k, i) => { c.fillStyle = k; c.fillRect(i * w / 7, 0, w / 7 + 1, h * .72); }); ['#2f4aa8', '#151515', '#a84a9a', '#151515', '#3aa8a4', '#151515', '#d8d2c0'].forEach((k, i) => { c.fillStyle = k; c.fillRect(i * w / 7, h * .72, w / 7 + 1, h * .1); }); c.fillStyle = '#1b1b1e'; c.fillRect(0, h * .82, w, h * .18); for (let i = 0; i < 7000; i++) { c.fillStyle = rnd() < .5 ? 'rgba(255,255,255,.13)' : 'rgba(0,0,0,.16)'; c.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 5, 1.5); } c.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1.5); const v = c.createRadialGradient(w / 2, h / 2, h * .3, w / 2, h / 2, h * .82); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.75)'); c.fillStyle = v; c.fillRect(0, 0, w, h); });
    const pg = new THREE.PlaneGeometry(2.16, 1.78, 40, 40), a = pg.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i) / 1.08, y = a.getY(i) / .89; a.setZ(i, .13 * (1 - x * x * .5 - y * y * .5)); } pg.computeVertexNormals();
    tv.add(mesh(pg, mat('#000000', .08, 0, { emissive: '#ffffff', emissiveMap: pan, emissiveIntensity: .85, clearcoat: 1 }), -.33, 0, .86));
    for (const y of [.72, .18]) { tv.add(mesh(new THREE.CylinderGeometry(.19, .21, .16, 40), mat('#d8c08c', .25, 1), 1.25, y, .92, Math.PI / 2), mesh(new THREE.BoxGeometry(.035, .3, .04), mat('#3a1c0c', .5), 1.25, y, 1.01, 0, 0, y)); }
    for (let i = 0; i < 7; i++) tv.add(mesh(new THREE.BoxGeometry(.5, .035, .03), mat('#160c06', .6), 1.25, -.3 - i * .1, .86));
    for (const l of [-1, 1]) { tv.add(mesh(new THREE.CylinderGeometry(.018, .026, 1.75, 12), mat('#e8dcc0', .2, 1), l * .52, 1.98, -.1, 0, 0, -l * .55), mesh(new THREE.SphereGeometry(.05, 16, 12), oro(), l * .98, 2.72, -.1)); }
    tv.add(mesh(new THREE.SphereGeometry(.24, 32, 16, 0, 7, 0, 1.57), mat('#15100d', .4), 0, 1.2, -.1));
    for (const x of [-1.3, 1.3]) tv.add(mesh(new THREE.CylinderGeometry(.07, .05, .3, 16), mat('#15100d', .4), x, -1.32, .3));
    tv.position.set(-.1, 1.46, -.5); tv.rotation.y = .16; s.add(tv);
    const cas = (c, x, y, z, rx, ry) => { const g = new THREE.Group(); g.add(mesh(new RoundedBoxGeometry(1.12, .72, .14, 4, .04), mat(c, .35)), mesh(new RoundedBoxGeometry(.94, .42, .01, 2, .003), mat('#ead9ae', .8), 0, .07, .073), mesh(new RoundedBoxGeometry(.52, .17, .012, 2, .003), mat('#1a1210', .3), 0, .04, .077)); for (const l of [-1, 1]) g.add(mesh(new THREE.TorusGeometry(.055, .022, 10, 24), mat('#f3ead2', .5), l * .17, .04, .085)); for (let i = 0; i < 2; i++) g.add(mesh(new THREE.BoxGeometry(.8, .012, .01), mat('#8a2a1a', .8), 0, .2 + i * .04, .078)); g.position.set(x, y, z); g.rotation.set(rx, ry, 0, 'YXZ'); return g; };
    s.add(cas('#2a2320', 1.25, .08, 1.35, -Math.PI / 2, .35), cas('#8a2a1a', 1.35, .5, 1.02, -.42, -.12));
    s.add(mesh(new THREE.TorusGeometry(.29, .2, 2, 80), mat('#f2f2ff', .12, 1, { iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessRange: [180, 700] }), -1.5, .1, 1.3, -Math.PI / 2 + .1, .12));
    return { cam: [0, 2, 9], mira: [0, 1.75, 0] };
  },
  universal(s) {
    s.add(mesa());
    const l1 = libro(2.6, .34, 1.8, '#5a1810'), l2 = libro(2.3, .3, 1.6, '#1e3324'); l1.position.set(-.1, .17, 0); l1.rotation.y = .12; l2.position.set(-.05, .49, 0); l2.rotation.y = -.14; s.add(l1, l2);
    const g = new THREE.Group(), o = oro(.22); g.add(torno([[0, 0], [.6, 0], [.6, .06], [.3, .14], [.09, .28], [.07, .5], [.14, .56], [.06, .64], [0, .64]], o));
    const e = new THREE.Group(), aro = (r, w, rx, ry) => mesh(new THREE.TorusGeometry(r, w, 10, 160).scale(1, 1, 2.1), o, 0, 0, 0, rx, ry);
    e.add(aro(1.32, .028, 0, 0), aro(1.27, .024, 0, Math.PI / 2), aro(1.24, .036, Math.PI / 2, 0), aro(1.17, .022, 1.2, .5), aro(1.02, .02, .5, .9), mesh(new THREE.CylinderGeometry(.016, .016, 2.75, 10), o));
    const gl = lienzo(1024, 512, (c, w, h) => { c.fillStyle = '#1f4a63'; c.fillRect(0, 0, w, h); for (let k = 0; k < 16; k++) { let x = rnd() * w, y = h * (.2 + rnd() * .6); for (let i = 0; i < 90; i++) { x += rnd() * 26 - 13; y += rnd() * 18 - 9; c.fillStyle = ['#a88242', '#8f7a3a', '#6d6a34'][i % 3]; c.beginPath(); c.arc(x, y, 5 + rnd() * 15, 0, 7); c.fill(); } } c.strokeStyle = 'rgba(240,215,150,.35)'; for (let i = 0; i <= 12; i++) { c.beginPath(); c.moveTo(i * w / 12, 0); c.lineTo(i * w / 12, h); c.stroke(); if (i < 7) { c.beginPath(); c.moveTo(0, i * h / 6); c.lineTo(w, i * h / 6); c.stroke(); } } });
    e.add(mesh(new THREE.SphereGeometry(.56, 64, 48), mat('#ffffff', .4, 0, { map: gl, clearcoat: .7 }), 0, 0, 0, 0, 2.2)); e.position.y = 1.95; e.rotation.set(.12, .5, .38); g.add(e); g.position.set(-.05, .64, 0); s.add(g);
    for (const [x, y, z, r, c, an] of [[-2.05, 2.7, -.4, .23, '#c98a4a'], [2.05, 3.3, -.5, .3, '#d9b878', 1], [2.2, 1.55, .3, .15, '#7a93a8'], [-1.95, 1.35, .5, .12, '#b85a34']]) { s.add(mesh(new THREE.SphereGeometry(r, 48, 32), mat(c, .55, .1, { clearcoat: .4 }), x, y, z)); if (an) { const t = mesh(new THREE.RingGeometry(r * 1.35, r * 2.05, 96), mat('#e0c288', .5, .3, { side: 2, transparent: true, opacity: .85 }), x, y, z, 1.25, .25, 0); s.add(t); } }
    const lup = new THREE.Group(); lup.add(mesh(new THREE.TorusGeometry(.4, .05, 14, 80), o), mesh(new THREE.CircleGeometry(.39, 64), mat('#ffffff', .02, 0, { transparent: true, opacity: .16, clearcoat: 1 })), mesh(new THREE.CylinderGeometry(.06, .08, .8, 24), mat('#2a1206', .3, 0, { clearcoat: 1 }), 0, -.84, 0)); lup.position.set(1.75, .09, 1.25); lup.rotation.set(-Math.PI / 2 + .05, 0, 1.1); s.add(lup);
    return { cam: [0, 2.1, 9.6], mira: [0, 1.85, 0] };
  },
  // Pregunta 18: el juguete, sin marca, sin textos y con un bicho de píxeles inventado.
  artefacto(s) {
    s.add(mesa());
    const g = new THREE.Group(), pla = c => mat(c, .3, 0, { clearcoat: 1, clearcoatRoughness: .12 });
    const huevo = (r, m, k = .55) => { const e = new THREE.SphereGeometry(r, 128, 96), a = e.attributes.position; for (let i = 0; i < a.count; i++) { const y = a.getY(i) / r; a.setX(i, a.getX(i) * (1 - .13 * y) * .92); a.setY(i, a.getY(i) * 1.13); a.setZ(i, a.getZ(i) * k); } e.computeVertexNormals(); return mesh(e, m); };
    g.add(huevo(1.5, pla('#0f7f92')));
    const junta = huevo(1.512, pla('#1f7886'), .06); g.add(junta);
    const zig = new THREE.Shape(), n = 26, R = i => (i % 2 ? .99 : 1.11); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; zig[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R(i), Math.sin(a) * R(i) * .94); }
    const hueco = new THREE.Path(); const q = .66, k = .12; hueco.moveTo(-q + k, -q); hueco.lineTo(q - k, -q); hueco.quadraticCurveTo(q, -q, q, -q + k); hueco.lineTo(q, q - k); hueco.quadraticCurveTo(q, q, q - k, q); hueco.lineTo(-q + k, q); hueco.quadraticCurveTo(-q, q, -q, q - k); hueco.lineTo(-q, -q + k); hueco.quadraticCurveTo(-q, -q, -q + k, -q); zig.holes.push(hueco);
    g.add(mesh(new THREE.ExtrudeGeometry(zig, { depth: .1, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 4 }), pla('#e0a51c'), 0, .2, .75));
    const bicho = ['................', '......####......', '....##....##....', '...#........#...', '..#..#....#..#..', '..#..#....#..#..', '..#..........#..', '.#.....##.....#.', '.#....#..#....#.', '..#....##....#..', '...#........#...', '....########....', '....#..##..#....', '...##..##..##...', '................', '................'];
    const lcd = lienzo(640, 640, (c, w) => { c.fillStyle = '#b9c4a0'; c.fillRect(0, 0, w, w); const p = w / 24; c.strokeStyle = 'rgba(60,70,50,.09)'; for (let i = 0; i <= 24; i++) { c.beginPath(); c.moveTo(i * p, 0); c.lineTo(i * p, w); c.moveTo(0, i * p); c.lineTo(w, i * p); c.stroke(); } c.fillStyle = '#23291c'; bicho.forEach((l, y) => [...l].forEach((x, i) => x === '#' && c.fillRect((i + 4) * p + 1, (y + 5) * p + 1, p - 2, p - 2))); const s = c.createLinearGradient(0, 0, 0, w * .22); s.addColorStop(0, 'rgba(0,0,0,.35)'); s.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = s; c.fillRect(0, 0, w, w * .22); });
    g.add(mesh(new THREE.PlaneGeometry(1.36, 1.36), mat('#ffffff', .25, 0, { map: lcd, clearcoat: 1, clearcoatRoughness: .05 }), 0, .2, .845));
    for (const [x, y] of [[-.46, -1.08], [0, -1.17], [.46, -1.08]]) g.add(mesh(new THREE.SphereGeometry(.135, 40, 24), pla('#e0a51c'), x, y, .5 - Math.abs(x) * .12 + .04));
    g.add(mesh(new THREE.TorusGeometry(.13, .05, 14, 40), pla('#2f9fae'), 0, 1.77, 0, 0, Math.PI / 2));
    for (let i = 0; i < 9; i++) { const a = i / 8; g.add(mesh(new THREE.TorusGeometry(.085, .02, 10, 28), mat('#dcdcdc', .18, 1), .06 + a * .95, 1.92 + Math.sin(a * 2.6) * .22 - a * .1, -.04 - a * .25, 0, i % 2 ? 1.3 : .2, .4 + a)); }
    g.add(mesh(new THREE.TorusGeometry(.3, .028, 12, 60), mat('#dcdcdc', .18, 1), 1.3, 1.78, -.35, .3, .4, 0));
    g.position.set(-.1, 1.72, 0); g.rotation.set(-.1, -.3, .05); s.add(g);
    return { cam: [0, 2.2, 8.9], mira: [.1, 1.74, 0], claro: true };
  },
};

window.dibujar = (nombre, w, h) => {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(w, h); r.setPixelRatio(1); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = .92;
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(r); s.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
  const o = ESCENAS[nombre](s); s.environmentIntensity = o.claro ? .55 : .32;
  const luz = (c, i, x, y, z, sombra) => { const l = new THREE.SpotLight(c, i, 40, .75, .7, 1.6); l.position.set(x, y, z); l.target.position.set(0, 1, 0); if (sombra) { l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -.0006; l.shadow.normalBias = .02; l.shadow.radius = 7; } s.add(l, l.target); };
  luz('#ffc37a', o.claro ? 110 : 190, -5, 7, 6, true); luz('#ff8f3a', 90, 6, 3.5, 3); luz('#ffd9b0', 45, 3, 6, -6); if (o.foco) luz('#ffe2b0', 160, 0, 9, 4);
  const c = new THREE.PerspectiveCamera(30, w / h, .1, 60); c.position.set(...o.cam); c.lookAt(...o.mira);
  r.render(s, c); const u = r.domElement.toDataURL('image/png'); r.dispose(); return u;
};
