# El Claustro Mágico

Experiencia web mobile-first para la convocatoria de los nueve profesores (fiesta del 25/12/2026, Neuquén).
React + TypeScript + Vite. Etapa actual: prototipo visual con datos de ejemplo guardados en el navegador (sin backend).

## Comandos

```bash
npm install
npm run dev             # desarrollo local en http://localhost:5173
npm run build           # build para Vercel → dist/
npm run build:artifact  # un solo HTML para la vista previa en Claude → dist-artifact/
```

## Publicación

- **Vercel** detecta Vite solo (ver `vercel.json`). Comando de build `npm run build`, salida `dist`.
- Rama `main` → producción (la URL que reciben los invitados).
- Rama `pruebas` → versión de prueba con URL propia, protegida por inicio de sesión de Vercel. Muestra la etiqueta «Versión de prueba».
- `vercel.json` redirige cualquier ruta (por ejemplo `/tv`) a la app y agrega cabeceras de seguridad.
- PWA: `public/manifest.webmanifest`, íconos y `public/sw.js` (solo se registra en Vercel).

## Datos y privacidad (etapa 1)

- No hay base de datos todavía: todo vive en `localStorage` de cada navegador.
- Panel de administración: `#admin` al final de la URL. Contraseña de prueba `claustro` (solo para el prototipo; se reemplaza por Supabase Auth en la etapa 2).
- No hay credenciales en este repositorio. Las futuras claves van en variables de entorno de Vercel (`.env*` está ignorado).

## Estructura

- `src/screens/` pantallas (bienvenida, galería, ceremonia, inicio, diario, perfil, admin).
- `src/ui/` piezas visuales: marcos, siluetas, sombrero animado, mapa de Confluencia, avatares.
- `src/assets/img/` siluetas, marcos y sombrero recortados de las láminas de referencia.
- Silueta de Confluencia: geoBoundaries (CC BY 4.0).
