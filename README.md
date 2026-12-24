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

## Correspondencia mágica (notificaciones)

- `supabase/07-correspondencia.sql` (solo agrega): tablas `notificaciones`, `notif_eventos`, `notif_suscripciones`, `notif_config`, columna `responde_a` en comentarios del Diario y de la Copa, y un reloj de Supabase (pg_cron + pg_net) que cada 2 minutos llama a `/api/notificaciones?tick=…`.
- `api/_correo.ts`: guarda las cartas (sin duplicar, nunca por acciones propias) y reparte los avisos del Ministerio a partir de las mismas fechas de la Copa (misiones, votaciones, comunicados, presenciales, Umbral). Las misiones secretas solo le llegan a su profesor.
- `api/notificaciones.ts`: bandeja, leer / leer todas, suscribir el celular (Web Push).
- Front: `src/correo/` (campana con contador, centro «Correspondencia mágica», «Responder» comentarios, badge del ícono). `public/sw.js` recibe los push: actualiza el número del ícono y muestra un único aviso silencioso que se reemplaza.
- Variables en Vercel: `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` (Secret). Sin ellas todo funciona menos los avisos al celular.

## El Legado Mágico (Gero y Emma)

- Experiencia aparte en `/legado/gero` y `/legado/emma`, con su propia página (`legado.html`, entrada `src/legado/main.tsx`), manifiesto, íconos y service worker en `public/legado/` (alcance `/legado/`). No toca el manifiesto ni el `sw.js` del Claustro.
- `supabase/09-legado.sql` (solo agrega): `legado_config`, `legado_alumnos` (con la llave secreta de cada enlace), `legado_misiones`, `legado_progreso` (una fila por misión aprobada: no hay acreditaciones dobles y los puntos se recalculan) y `legado_log`.
- `api/legado.ts`: vista del alumno (las misiones bloqueadas viajan solo con número y fecha), bienvenida + Sombrero (acredita la misión 1 una vez), reclamo de la capa; y para la directora: aprobar/quitar, editar, desbloquear, ceremonia y reiniciar (pruebas).
- Enlace personal: `/legado/<alumno>?k=<llave>`. La llave queda guardada en el celular y en la dirección (así la app instalada entra sola).
- Admin: pestaña «El Legado Mágico» del panel (mismo login de administradora).

## Los Cromos Perdidos (misión secreta)

- `supabase/11-cromos.sql` (solo agrega): `cromos_perdidos_config`, `cromos_perdidos` (una fila por cromo, con el código del QR y quién lo descubrió) y `cromos_perdidos_vistos`.
- `api/cromos.ts`: el QR abre `/cromo?q=<código>` y reclama el cromo; gana uno solo (`update … where prof is null`). Los puntos son un movimiento derivado de esa fila en `api/_copa.ts` (`bonosCromos`): no hay sumas dobles y anular los revierte solo.
- El primer descubrimiento fija `desbloqueada_at`: recién ahí la misión viaja a los celulares (solo el contador), con aviso en la Correspondencia y punto rojo en «Copa».
- La anfitriona honoraria y la sesión de administradora nunca reclaman: al escanear ven el modo prueba.
- Front: `src/cromos/`. Admin: pestaña «Cromos Perdidos». Los QR descargados apuntan siempre a la web de producción.

## Examen extraordinario de los TIMOS (Prueba II presencial)

- `supabase/13-timos.sql` (solo agrega, necesita el 12): `timos_config`, `timos_preguntas` (banco oficial, de ensayo y de desempate), `timos_partidas` (una fila por examen, con `version`), `timos_respuestas` (una por profesor y pregunta), `timos_presencia` y `timos_pantallas`.
- `api/_timos.ts`, atendido por `/api/ceremonia?timos=1` (el plan Hobby de Vercel admite 12 funciones y ya están todas). El cierre de cada pregunta, los puntajes, los títulos y el podio se derivan de las respuestas y de la hora del servidor; las preguntas futuras y las respuestas correctas nunca viajan antes de tiempo.
- Los 10 puntos son un movimiento derivado de la partida oficial confirmada en `api/_copa.ts` (`pruebaTimos`): no hay sumas dobles y anular los revierte solo. Un ensayo no puede acreditar puntos (restricción en la base).
- Pantallas: `/tv` (televisor, se vincula con un código desde el panel), el examen en los celulares se abre solo, y `/timos?como=s1` maneja un participante ficticio de un ensayo (requiere sesión de administradora).
- Front: `src/timos/`. Admin: pestaña «Examen de los TIMOS» (Dirigir, Ensayo, Preguntas, Pantalla).
- Portadas: `public/timos/`, generadas con `herramientas/timos/`.

## Torneo de Quidditch (Prueba III presencial)

- `supabase/14-quidditch.sql` (solo agrega, necesita el 13 para las pantallas vinculadas): `quidditch_config`, `quidditch_invitados`, `quidditch_partidas`, `quidditch_jugadores` y `quidditch_capturas` (clave primaria por Snitch: no se cuenta dos veces).
- `api/_snitch.ts`: reglas puras compartidas por el celular y el servidor. El vuelo sale de la semilla, así todos persiguen las mismas Snitches y el servidor comprueba dónde estaba cada una al capturarla. `api/_quidditch.ts` va dentro de `/api/defensa?quidditch=1` por el tope de 12 funciones de Vercel.
- El motor (`src/quidditch/motor.ts`) extiende el de Defensa sin modificarlo. La Snitch es un modelo propio generado por `herramientas/criaturas/snitch.js`.
- Los 10 puntos no se cargan a mano: la Copa los deriva de la partida oficial confirmada. Los ensayos no pueden tener puntos (lo impide la base). Si gana un mago visitante o la anfitriona honoraria, ninguna casa suma.
- Pantalla: las vinculadas en `/tv` muestran el torneo al abrir una sala; también `/quidditch/tv?k=CLAVE`. Admin: pestaña «Torneo de Quidditch».
- Los identificadores de las pruebas no cambiaron (`p1` runas, `p3` TIMOS, `p2` Quidditch); el orden de la noche está en `ORDEN_PRUEBAS` (`api/_copa.ts`).

## Ceremonia final de la Copa

- `supabase/15-ceremonia.sql` (solo agrega, necesita el 14): `ceremonia_estado`, con una fila para la pantalla oficial y otra para el ensayo. Sin este SQL la ceremonia de cinco escenas sigue funcionando como antes.
- Todo pasa por `/api/ceremonia` (tope de 12 funciones); el estado, la galería, los cromos y el cálculo de las distinciones están en `api/_ceremonia.ts`. Las distinciones se calculan de los resultados oficiales confirmados y no suman puntos.
- Pantallas: `/gran-comedor?k=CLAVE` (oficial) y `/ensayo?k=CLAVE` (prueba, con datos ficticios). Son de solo lectura y solo reciben un ganador o un puntaje después de revelarse. El ensayo solo escribe en su propia fila.
- Recuerdos: las fotografías del Diario Encantado (el álbum de Google Fotos es de solo subida y no se puede leer).
- Cromos animados: los GIF cargados en Administración → Fotos. Si falta uno, aparece el escudo de la casa y el panel avisa.
- Admin: Copa de las Casas → Ceremonia (`src/copa/ControlCeremonia.tsx`).
