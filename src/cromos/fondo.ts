// Prepara la imagen de un cromo en el navegador: la achica y vuelve transparente el fondo negro.
const NEGRO = 42;       // hasta acá un píxel cuenta como fondo (los JPG no guardan negro puro)

/** Borra el negro conectado con los bordes (el negro de adentro del retrato queda). Devuelve false si no había fondo negro. */
export function quitarNegro(d: Uint8ClampedArray, w: number, h: number): boolean {
  const luz = (i: number) => Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  const fondo = (i: number) => d[i * 4 + 3] > 200 && luz(i) <= NEGRO;
  if (![0, w - 1, (h - 1) * w, h * w - 1].every(fondo)) return false;
  const n = w * h, zona = new Int32Array(n), pila = new Int32Array(n);   // zona: 1 = fondo, ≥2 = partes del cromo
  const llenar = (semillas: number[], marca: number, entra: (i: number) => boolean) => {
    let p = 0, total = 0;
    const poner = (i: number) => { if (!zona[i] && entra(i)) { zona[i] = marca; pila[p++] = i; total++; } };
    semillas.forEach(poner);
    while (p) { const i = pila[--p], x = i % w; if (x) poner(i - 1); if (x < w - 1) poner(i + 1); if (i >= w) poner(i - w); if (i < n - w) poner(i + w); }
    return total;
  };
  const borde: number[] = [];
  for (let x = 0; x < w; x++) borde.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) borde.push(y * w, y * w + w - 1);
  llenar(borde, 1, fondo);
  // Manchitas sueltas sobre el fondo: también se van.
  const partes: number[] = [0, 0];
  for (let i = 0; i < n; i++) if (!zona[i]) partes.push(llenar([i], partes.length, () => true));
  for (let i = 0; i < n; i++) if (zona[i] === 1 || partes[zona[i]] < n * 0.005) { d[i * 4 + 3] = 0; zona[i] = 1; }
  // Contorno suave: los píxeles del borde mezclados con negro se vuelven semitransparentes, sin halo oscuro.
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    const orilla: number[] = [];
    for (let i = 0; i < n; i++) {
      if (zona[i] === 1) continue;
      const x = i % w;
      if ((x && zona[i - 1] === 1) || (x < w - 1 && zona[i + 1] === 1) || (i >= w && zona[i - w] === 1) || (i < n - w && zona[i + w] === 1)) orilla.push(i);
    }
    for (const i of orilla) {
      const a = Math.min(1, luz(i) / 130);
      if (a < 1) { for (let k = 0; k < 3; k++) d[i * 4 + k] = d[i * 4 + k] / Math.max(a, 0.05); d[i * 4 + 3] = a * 255; zona[i] = 1; }
    }
  }
  return true;
}

/** Imagen lista para subir (WebP con transparencia, o PNG si el navegador no sabe hacer WebP). */
export async function prepararCromo(origen: Blob, max = 1100): Promise<{ blob: Blob; sinFondo: boolean }> {
  const url = URL.createObjectURL(origen);
  try {
    const img = new Image();
    await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error('No pudimos leer esa imagen.')); img.src = url; });
    const r = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height);
    const sinFondo = quitarNegro(px.data, c.width, c.height);
    if (sinFondo) g.putImageData(px, 0, 0);
    const blob = await new Promise<Blob>((ok, bad) => c.toBlob(b => (b ? ok(b) : bad(new Error('No pudimos leer esa imagen.'))), 'image/webp', 0.9));
    return { blob, sinFondo };
  } finally { URL.revokeObjectURL(url); }
}
