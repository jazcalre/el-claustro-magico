// Genera public/defensa/*.glb (y public/quidditch/snitch.glb). Uso: node herramientas/criaturas/generar.cjs [nombre…] [--vistas carpeta]
const path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const esbuild = require('esbuild');
(async () => {
  const args = process.argv.slice(2);
  const vi = args.indexOf('--vistas'); const vistas = vi >= 0 ? args.splice(vi, 2)[1] : null;
  const names = args.length ? args : ['duendecillo', 'acromantula', 'dementor', 'snitch'];
  const out = await esbuild.build({ entryPoints: [path.join(__dirname, 'pagina.js')], bundle: true, write: false, format: 'iife' });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage();
  p.on('console', m => console.log('[page]', m.text())); p.on('pageerror', e => console.log('[err]', e.message));
  await p.setContent('<html><body></body></html>');
  await p.addScriptTag({ content: out.outputFiles[0].text });
    for (const n of names) {
    const r = await p.evaluate(n => window.exportar(n), n);
    const dest = path.join(__dirname, '../../public', n === 'snitch' ? 'quidditch' : 'defensa'); fs.mkdirSync(dest, { recursive: true });
    const buf = Buffer.from(r.b64, 'base64');
    fs.writeFileSync(path.join(dest, n + '.glb'), buf);
    console.log(n, (buf.length / 1024).toFixed(0) + ' KB', Math.round(r.tris) + ' triángulos', r.clips.join(','));
    if (vistas) {
      fs.mkdirSync(vistas, { recursive: true });
      const cfg = JSON.parse(process.env.VISTAS || '{}')[n] || [{}];
      for (let i = 0; i < cfg.length; i++) {
        const v = await p.evaluate(([b64, o]) => window.vista(b64, o), [r.b64, cfg[i]]);
        fs.writeFileSync(path.join(vistas, `${n}-${i}.${cfg[i].metal ? 'webp' : 'jpg'}`), Buffer.from(v.url.split(',')[1], 'base64'));
      }
    }
  }
  await b.close();
})();
