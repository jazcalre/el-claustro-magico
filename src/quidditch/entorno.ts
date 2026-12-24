// Entorno pintado para los reflejos del oro: un atardecer sobre el estadio. El metal no se ve metálico si no tiene qué reflejar.
import * as THREE from 'three';

export function entorno(r: THREE.WebGLRenderer): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 256);
  for (const [k, col] of [[0, '#8fb0dc'], [0.34, '#f4dcae'], [0.47, '#ffd07a'], [0.52, '#8a5a30'], [0.7, '#3a2414'], [1, '#160d08']] as [number, string][]) g.addColorStop(k, col);
  x.fillStyle = g; x.fillRect(0, 0, 512, 256);
  // Torres oscuras en el horizonte: dan contraste al reflejo
  x.fillStyle = '#24150c'; for (const [a, w, h] of [[20, 26, 44], [120, 18, 60], [205, 30, 38], [310, 20, 66], [395, 28, 46], [470, 16, 56]]) x.fillRect(a, 134 - h, w, h);
  // Sol y dos ventanales de luz
  const luz = (a: number, b: number, rr: number, col: string) => { const s = x.createRadialGradient(a, b, 0, a, b, rr); s.addColorStop(0, '#fff'); s.addColorStop(0.35, col); s.addColorStop(1, 'rgba(255,230,170,0)'); x.fillStyle = s; x.fillRect(a - rr, b - rr, rr * 2, rr * 2); };
  luz(170, 52, 58, 'rgba(255,248,224,.95)'); luz(360, 66, 44, 'rgba(255,240,205,.85)'); luz(8, 40, 40, 'rgba(235,242,255,.8)');
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  const p = new THREE.PMREMGenerator(r), e = p.fromEquirectangular(t).texture;
  t.dispose(); p.dispose();
  return e;
}
