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

## Etapa 2: Supabase

- `supabase/01-etapa2.sql`: tablas, seguridad (RLS) y funciones. Se pega en Supabase → SQL Editor.
- Variables (ver `.env.example`): `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`. Son públicas; la clave secreta no se usa nunca en la app.
- Sin esas variables la app funciona como prototipo local (así se arma la vista previa de Claude).
- Cada invitado entra con su enlace personal `/?c=CODIGO` (después irá grabado en el NFC). Sin código puede mirar la galería pero no responder por nadie.
- Selfies, cromos y Diario siguen guardándose solo en el navegador hasta las Etapas 4 y 5.

## Etapa 4: selfies y cromos privados

- `supabase/02-etapa4-fotos.sql`: depósito privado `retratos`, columnas de fotos/avatar y función `elegir_avatar`.
- `api/fotos.ts`: función de Vercel que sube, borra y entrega links temporales (1 h). Necesita la variable **`SUPABASE_SECRET_KEY`** (tipo Secret, sin prefijo `VITE_`), que solo existe en Vercel.
- Invitados: suben solo su selfie (con su código). Admin: cromos, descargas y todo lo demás.

## Etapa 5: Diario compartido + Google Fotos

- `supabase/03-etapa5-diario.sql`: publicaciones, me gusta, comentarios, depósito privado `diario` (50 MB por archivo) y tabla `google_conexion`.
- `api/diario.ts`: feed con links temporales, subida directa de archivos (permiso por archivo), me gusta, comentarios y borrado (autor o admin).
- `api/google.ts` + `api/_google.ts`: conexión OAuth con Google Fotos (permisos `photoslibrary.appendonly` y `photoslibrary.edit.appcreateddata`). Cada foto/video nuevo del Diario se suma al álbum «El Claustro Mágico»; al borrar la publicación sale del álbum.
- Variables en Vercel: `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` (Secret). La dirección autorizada en Google Cloud es `https://<dominio>/api/google` (el panel de admin la muestra).
