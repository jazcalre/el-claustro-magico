// Recursos gráficos a partir de las láminas de referencia de Jaz (fondos eliminados).
import s0 from './img/silueta-0.webp';
import s1 from './img/silueta-1.webp';
import s2 from './img/silueta-2.webp';
import s3 from './img/silueta-3.webp';
import s4 from './img/silueta-4.webp';
import s5 from './img/silueta-5.webp';
import s6 from './img/silueta-6.webp';
import s7 from './img/silueta-7.webp';
import s8 from './img/silueta-8.webp';
import f0 from './img/marco-0.webp';
import f1 from './img/marco-1.webp';
import f2 from './img/marco-2.webp';
import hat from './img/sombrero.webp';

export const SILS: string[] = [s0, s1, s2, s3, s4, s5, s6, s7, s8];
// o = área interior del marco, en % del lienzo (360×500)
export const FRAMES: { src: string; o: { l: number; t: number; w: number; h: number } }[] = [
  { src: f0, o: {"l": 17.02, "t": 21.0, "w": 65.42, "h": 63.45} },
  { src: f1, o: {"l": 15.09, "t": 22.09, "w": 69.6, "h": 62.73} },
  { src: f2, o: {"l": 18.37, "t": 20.49, "w": 63.0, "h": 58.99} }
];
export const HAT_IMG = hat;
