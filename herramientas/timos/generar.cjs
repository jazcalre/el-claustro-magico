// Genera public/timos/*.webp. Uso: node herramientas/timos/generar.cjs <carpeta con las referencias visuales de Jaz> [escena…]
// Necesita esbuild, playwright y python3 con Pillow. «magia» y «secretos» salen de las láminas de Jaz; el resto se dibuja en pagina.js.
const path = require('path'), fs = require('fs'), os = require('os'), { execFileSync } = require('child_process');
const { chromium } = require('playwright'), esbuild = require('esbuild');
(async () => {
  const [ref, ...solo] = process.argv.slice(2), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'timos-'));
  const out = await esbuild.build({ entryPoints: [path.join(__dirname, 'pagina.js')], bundle: true, write: false, format: 'iife' });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage(); p.on('pageerror', e => console.log('[err]', e.message));
  await p.setContent('<html><body></body></html>'); await p.addScriptTag({ content: out.outputFiles[0].text });
  for (const n of ['deportes', 'farandula', 'historia', 'universal', 'artefacto']) {
    if (solo.length && !solo.includes(n)) continue;
    const u = await p.evaluate(n => window.dibujar(n, ...(n === 'artefacto' ? [1200, 1200] : [1500, 1080])), n);
    fs.writeFileSync(path.join(tmp, n + '.png'), Buffer.from(u.split(',')[1], 'base64'));
  }
  await b.close();
  const dest = path.join(__dirname, '../../public/timos'); fs.mkdirSync(dest, { recursive: true });
  console.log(execFileSync('python3', [path.join(__dirname, 'componer.py'), ref, tmp, dest]).toString());
})();
