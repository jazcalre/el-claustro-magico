// Copia para TV (1920×1080): el retrato en su marco dorado, con nombre, cátedra y casa.
// Se genera en el navegador de la administradora; no se sube a ningún lado.
import { DEFAULT_FOCUS, HOUSE, Prof } from './data';
import { FRAMES } from './assets/art2';

const W = 1920, H = 1080;

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    if (!src.startsWith('data:') && !src.startsWith('/') && !src.startsWith(location.origin)) i.crossOrigin = 'anonymous';
    i.onload = () => res(i); i.onerror = () => rej(new Error('No se pudo cargar la imagen.'));
    i.src = src;
  });
}

/** Imagen que conviene para la TV: el cromo si existe; si no, la selfie. */
export const tvSource = (p: Prof) => (p.portrait ? { src: p.portrait, cromo: true } : p.photo ? { src: p.photo, cromo: false } : undefined);

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const words = text.split(' '); const lines: string[] = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  return lines;
}

export async function tvCopy(p: Prof): Promise<Blob> {
  const srcInfo = tvSource(p);
  if (!srcInfo) throw new Error(`${p.name} todavía no tiene selfie ni cromo.`);
  await Promise.all(['110px "IM Fell English"', '44px "IM Fell English SC"', 'italic 50px "EB Garamond"', '40px "EB Garamond"'].map(f => document.fonts?.load(f).catch(() => null)));
  const [photo, frame] = await Promise.all([load(srcInfo.src), load(FRAMES[p.frame % FRAMES.length].src)]);

  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const house = p.houseRevealed && !p.houseUnset ? HOUSE[p.house] : undefined;

  // Fondo: madera oscura con un halo cálido (o del color de la casa) detrás del retrato.
  ctx.fillStyle = '#140a05'; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(620, 540, 60, 620, 540, 760);
  glow.addColorStop(0, house ? house.primary : '#5a2c14'); glow.addColorStop(0.55, '#2a140a'); glow.addColorStop(1, '#0d0603');
  ctx.globalAlpha = 0.95; ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  const vig = ctx.createRadialGradient(W / 2, H / 2, 500, W / 2, H / 2, 1150);
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.6)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);

  // Marco (lienzo 360×500) escalado a 940 px de alto, centrado a la izquierda.
  const fh = 940, fw = fh * 360 / 500, fx = 620 - fw / 2, fy = (H - fh) / 2;
  const o = FRAMES[p.frame % FRAMES.length].o;
  const ox = fx + fw * o.l / 100, oy = fy + fh * o.t / 100, ow = fw * o.w / 100, oh = fh * o.h / 100;
  ctx.save();
  ctx.beginPath(); ctx.ellipse(ox + ow / 2, oy + oh / 2, ow / 2, oh / 2, 0, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#2a170c'; ctx.fillRect(ox, oy, ow, oh);
  const f = srcInfo.cromo ? (p.cromoFocus || DEFAULT_FOCUS) : { x: 50, y: 30 };
  const s = Math.max(ow / photo.width, oh / photo.height);
  const dw = photo.width * s, dh = photo.height * s;
  ctx.drawImage(photo, ox + (ow - dw) * f.x / 100, oy + (oh - dh) * f.y / 100, dw, dh);
  ctx.restore();
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 12;
  ctx.drawImage(frame, fx, fy, fw, fh);
  ctx.shadowColor = 'transparent';

  // Texto a la derecha.
  const tx = 1110, maxW = 720;
  const gold = '#d9b36a', paper = '#f3e4c2';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = gold; ctx.font = '44px "IM Fell English SC", Georgia, serif';
  ctx.fillText('El Claustro Mágico', tx, 330);
  ctx.strokeStyle = gold; ctx.globalAlpha = .7; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(tx, 362); ctx.lineTo(tx + 420, 362); ctx.stroke(); ctx.globalAlpha = 1;
  ctx.fillStyle = paper; ctx.font = '110px "IM Fell English", Georgia, serif';
  const nameLines = wrap(ctx, p.name || '', maxW).slice(0, 2);
  let y = 480;
  nameLines.forEach(l => { ctx.fillText(l, tx, y); y += 112; });
  ctx.fillStyle = '#e6cf9f'; ctx.font = 'italic 50px "EB Garamond", Georgia, serif';
  wrap(ctx, p.label, maxW).forEach(l => { ctx.fillText(l, tx, y); y += 60; });
  if (house) {
    y += 40;
    ctx.fillStyle = house.secondary; ctx.font = '44px "IM Fell English SC", Georgia, serif';
    ctx.fillText(`Casa ${house.name}`, tx, y);
  }
  ctx.fillStyle = gold; ctx.globalAlpha = .8; ctx.font = '34px "EB Garamond", Georgia, serif';
  ctx.fillText('Neuquén · 25 de diciembre de 2026', tx, 900); ctx.globalAlpha = 1;

  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('No se pudo generar la imagen.'))), 'image/jpeg', 0.92));
}

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
