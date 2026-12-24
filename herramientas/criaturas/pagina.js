// Página que se abre en Chromium (sin pantalla) para generar los GLB y renderizar vistas de control.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { duende } from './duende.js';
import { arana } from './arana.js';
import { dementor } from './dementor.js';
import { snitch } from './snitch.js';
import { entorno } from '../../src/quidditch/entorno.ts';

const GEN = { duendecillo: duende, acromantula: arana, dementor, snitch };
window.exportar = async (name) => {
  const { root, clips, tris } = GEN[name]();
  const buf = await new GLTFExporter().parseAsync(root, { binary: true, animations: clips, onlyVisible: true });
  const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return { b64: btoa(s), tris, clips: clips.map(c => c.name) };
};
window.vista = async (b64, opts) => {
  const { clip = 0, t = 0, yaw = 0, pitch = 0.1, dist = 1, h = 0.5, w = 640, hh = 640, bg = '#3a3430', look, metal } = opts;
  const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const gltf = await new GLTFLoader().parseAsync(bin.buffer, '');
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: !!metal });
  r.setSize(w, hh); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
  const sc = new THREE.Scene(); if (!metal) sc.background = new THREE.Color(bg); else { r.setClearColor(0, 0); sc.environment = entorno(r); }
  sc.add(new THREE.HemisphereLight(0xbfd0ff, 0x302018, 1.2));
  const d = new THREE.DirectionalLight(0xfff0dd, 2.4); d.position.set(2, 3, 2.5); sc.add(d);
  const d2 = new THREE.DirectionalLight(0x8090ff, 1.0); d2.position.set(-2, 1, -2); sc.add(d2);
  sc.add(gltf.scene);
  const mx = new THREE.AnimationMixer(gltf.scene);
  if (gltf.animations[clip]) { mx.clipAction(gltf.animations[clip]).play(); mx.update(t); }
  const cam = new THREE.PerspectiveCamera(35, w / hh, 0.01, 50);
  const tgt = new THREE.Vector3(...(look || [0, h, 0]));
  cam.position.set(Math.sin(yaw) * dist * Math.cos(pitch), tgt.y + Math.sin(pitch) * dist, Math.cos(yaw) * dist * Math.cos(pitch)); cam.lookAt(tgt);
  r.render(sc, cam);
  const url = r.domElement.toDataURL(metal ? 'image/webp' : 'image/jpeg', metal ? 0.9 : 0.85); r.dispose();
  return { url, anims: gltf.animations.map(a => a.name) };
};
