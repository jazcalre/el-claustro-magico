-- El Claustro Mágico · Copa de las Casas
-- Pegar completo en Supabase → SQL Editor → Run (después del 01, 02 y 03). Se puede volver a correr:
-- NO borra ni cambia profesores, casas, fotos ni publicaciones del Diario. Solo agrega tablas nuevas.
--
-- Cómo funciona:
--  * Los estados de cada misión (bloqueada, abierta, cerrada, votación, finalizada) y el modo Gran Final
--    salen de las fechas guardadas acá y de la hora del servidor: no dependen de que alguien tenga la app abierta.
--  * Los puntos NO se suman a mano: se calculan siempre a partir de entregas, votos, misiones secretas
--    aprobadas, pruebas presenciales y ajustes. Así nunca se duplican por recargas o reintentos.
--  * Todo pasa por las funciones del servidor (Vercel, llave secreta). Invitados y público no tienen
--    acceso directo a estas tablas ni al depósito "copa".

-- ── La Dirección (participa de forma honorífica: no suma ni vota) ──────────
alter table public.profesores add column if not exists honorario boolean not null default false;
update public.profesores set honorario = true where name ilike 'jazm%' and not honorario;

-- ── Configuración general de la Copa (una sola fila) ───────────────────────
create table if not exists public.copa_config (
  id int primary key default 1 check (id = 1),
  inicio_at timestamptz not null default '2026-12-14 08:30:00-03',         -- comunicado de inauguración
  secretas_unlock_at timestamptz not null default '2026-12-20 09:00:00-03',
  secretas_close_at timestamptz not null default '2026-12-24 23:59:59-03',
  final_at timestamptz not null default '2026-12-25 00:00:00-03',          -- modo Gran Final + pruebas presenciales
  puntos_secreta int not null default 20,
  escena text not null default 'bienvenida' check (escena in ('bienvenida', 'custodia', 'cuenta', 'revelacion', 'campeon')),
  cuenta_seg int not null default 10 check (cuenta_seg in (5, 10, 30)),
  escena_at timestamptz not null default now(),
  sonido boolean not null default true,
  proyector_clave text not null default replace(gen_random_uuid()::text, '-', ''),
  proyector_visto_at timestamptz,
  proclamado_at timestamptz,
  resultado jsonb,                                                         -- resultado final de la temporada 2026
  updated_at timestamptz not null default now()
);
insert into public.copa_config (id) values (1) on conflict (id) do nothing;

-- ── Misiones públicas ──────────────────────────────────────────────────────
create table if not exists public.misiones (
  id text primary key,
  num int not null,
  titulo text not null,
  departamento text not null default '',
  comunicado text not null default '',
  consigna text not null default '',
  nota text not null default '',
  galeria text not null default '',
  estilo text not null default 'generico',
  pregunta text not null default '',
  campos jsonb not null default '[]'::jsonb,
  unlock_at timestamptz not null,
  close_at timestamptz not null,
  vote_open_at timestamptz not null,
  vote_close_at timestamptz not null,
  puntos jsonb not null default '{"entrega":10,"voto":5,"recibido":2,"gana":5}'::jsonb,
  ejemplo jsonb,                 -- ejemplo de la Dirección (mismos campos que una entrega)
  activa boolean not null default true,
  updated_at timestamptz not null default now(),
  check (unlock_at < close_at and close_at <= vote_open_at and vote_open_at < vote_close_at)
);

insert into public.misiones (id, num, titulo, departamento, comunicado, consigna, nota, galeria, estilo, pregunta, campos, unlock_at, close_at, vote_open_at, vote_close_at) values
('m1', 1, 'El mercado negro de artefactos', 'Departamento de Artefactos Encantados',
 'El Ministerio ha detectado un creciente tráfico de objetos muggles comercializados como artefactos mágicos.',
 E'Para evaluar sus capacidades de persuasión, cada profesor deberá seleccionar un objeto cotidiano y ofrecerlo a la venta como si se tratara de una poderosa reliquia del mundo mágico.\n\nSe autoriza, excepcionalmente, la exageración de sus propiedades sobrenaturales.',
 '', 'Mercado mágico', 'mercado', '¿En qué artefacto gastarías tus galeones?',
 '[{"id":"foto","tipo":"imagen","etiqueta":"Fotografía del objeto","requerido":true},
   {"id":"nombre","tipo":"texto","etiqueta":"Nombre mágico del artefacto","requerido":true},
   {"id":"original","tipo":"texto","etiqueta":"Objeto muggle original","requerido":true},
   {"id":"propiedades","tipo":"largo","etiqueta":"Propiedades mágicas","requerido":true},
   {"id":"precio","tipo":"numero","etiqueta":"Precio en galeones","requerido":true},
   {"id":"advertencias","tipo":"largo","etiqueta":"Advertencias o efectos secundarios","requerido":false}]',
 '2026-12-14 09:00:00-03', '2026-12-15 23:59:59-03', '2026-12-16 09:00:00-03', '2026-12-16 23:00:00-03'),
('m2', 2, 'Pociones de media semana', 'Departamento de Pociones y Bienestar Mágico',
 'El Ministerio ha detectado elevados niveles de agotamiento entre los profesores que aún desempeñan sus funciones en el mundo muggle.',
 E'Por este motivo, se autoriza una pausa extraordinaria a mitad de semana para la elaboración y degustación de pociones revitalizantes.\n\nCada docente deberá preparar su bebida favorita, otorgarle un nombre mágico y compartir sus propiedades con el resto del Claustro.\n\nSe admiten pociones con y sin alcohol, infusiones y otras fórmulas de bienestar.\n\n¡Que ningún profesor olvide dedicar un momento a descansar y recuperar sus poderes!',
 'No es necesario consumir alcohol para participar.', 'El Caldero Chorreante', 'caldero', '¿Qué poción elegirías para sobrevivir al resto de la semana?',
 '[{"id":"foto","tipo":"imagen","etiqueta":"Fotografía de tu bebida real","requerido":true},
   {"id":"nombre","tipo":"texto","etiqueta":"Nombre mágico de la poción","requerido":true},
   {"id":"ingredientes","tipo":"largo","etiqueta":"Ingredientes","requerido":true},
   {"id":"propiedades","tipo":"largo","etiqueta":"Propiedades mágicas","requerido":true}]',
 '2026-12-16 09:00:00-03', '2026-12-17 23:59:59-03', '2026-12-18 09:00:00-03', '2026-12-18 23:00:00-03'),
('m3', 3, 'Registro de criaturas mágicas', 'Departamento de Regulación y Control de Criaturas Mágicas',
 'Ante la inminente reapertura de Hogwarts, el Ministerio solicita al profesorado registrar oficialmente a sus compañeros de aventuras mágicas.',
 E'Cada docente deberá presentar a su mascota y revelar las habilidades sobrenaturales que ha mantenido ocultas durante su estadía en el mundo muggle.\n\nAquellos que no posean una mascota podrán recurrir a su imaginación y presentar a la criatura que elegirían como compañera en el mundo mágico.\n\n¡Toda criatura será bienvenida, independientemente de su especie o procedencia!',
 '', 'Bestiario Mágico', 'bestiario', '¿Qué criatura elegirías como compañera de aventuras mágicas?',
 '[{"id":"tipo","tipo":"opciones","etiqueta":"Tipo de criatura","requerido":true,"opciones":["Mascota propia","Criatura inventada"]},
   {"id":"foto","tipo":"imagen","etiqueta":"Fotografía o imagen","requerido":true},
   {"id":"nombre","tipo":"texto","etiqueta":"Nombre de la criatura","requerido":true},
   {"id":"especie","tipo":"texto","etiqueta":"Especie mágica","requerido":true},
   {"id":"poderes","tipo":"largo","etiqueta":"Poderes mágicos","requerido":true},
   {"id":"peculiaridad","tipo":"largo","etiqueta":"Característica o comportamiento peculiar","requerido":true},
   {"id":"peligro","tipo":"opciones","etiqueta":"Nivel de peligrosidad","requerido":true,"opciones":["Inofensiva","Levemente traviesa","Impredecible","Altamente peligrosa","Amenaza ministerial"]}]',
 '2026-12-19 09:00:00-03', '2026-12-20 23:59:59-03', '2026-12-21 09:00:00-03', '2026-12-21 23:00:00-03'),
('m4', 4, 'Escándalo en El Profeta', 'Departamento de Información y Comunicaciones Mágicas',
 'A escasos días de la reapertura de Hogwarts, la redacción de El Profeta busca corresponsales extraordinarios.',
 E'Cada profesor deberá presentar una noticia ficticia, extraordinaria y humorística protagonizada por algún integrante del Claustro Mágico.\n\nSe admitirán acontecimientos inexplicables, escándalos ministeriales y sucesos absurdos.\n\nLa Dirección solicita mantener el sentido del humor y evitar conflictos diplomáticos entre las casas.',
 '', 'El Profeta', 'profeta', '¿Qué noticia merece ocupar la portada de El Profeta?',
 '[{"id":"titular","tipo":"texto","etiqueta":"Titular de la noticia","requerido":true},
   {"id":"protagonista","tipo":"profesor","etiqueta":"Profesor protagonista","requerido":true},
   {"id":"desarrollo","tipo":"largo","etiqueta":"Desarrollo de la noticia","requerido":true},
   {"id":"imagen","tipo":"imagen","etiqueta":"Imagen","requerido":false}]',
 '2026-12-22 09:00:00-03', '2026-12-23 23:59:59-03', '2026-12-24 09:00:00-03', '2026-12-24 23:00:00-03')
on conflict (id) do nothing;

-- ── Entregas, votos, me gusta y comentarios de las misiones (separados del Diario) ──
create table if not exists public.entregas (
  id uuid primary key default gen_random_uuid(),
  mision text not null references public.misiones (id) on delete cascade,
  prof text not null references public.profesores (id) on delete cascade,
  datos jsonb not null default '{}'::jsonb,
  invalida boolean not null default false,
  motivo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (mision, prof)
);

create table if not exists public.votos (
  mision text not null references public.misiones (id) on delete cascade,
  votante text not null references public.profesores (id) on delete cascade,
  entrega uuid not null references public.entregas (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (mision, votante)
);

-- objetivo = id de una entrega, o "ej:m1" para el ejemplo de la Dirección
create table if not exists public.copa_likes (
  objetivo text not null,
  prof text not null references public.profesores (id) on delete cascade,
  primary key (objetivo, prof)
);
create table if not exists public.copa_comentarios (
  id uuid primary key default gen_random_uuid(),
  objetivo text not null,
  autor text not null references public.profesores (id) on delete cascade,
  texto text not null check (char_length(texto) between 1 and 500),
  created_at timestamptz not null default now()
);

-- ── Misiones secretas individuales ─────────────────────────────────────────
create table if not exists public.secretas (
  prof text primary key references public.profesores (id) on delete cascade,
  operacion text not null default '',
  consigna text not null default '',
  campos jsonb not null default '[{"id":"texto","tipo":"largo","etiqueta":"Tu informe","requerido":true},{"id":"archivo","tipo":"imagen","etiqueta":"Imagen (opcional)","requerido":false}]'::jsonb,
  datos jsonb,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'enviada', 'aprobada', 'rechazada')),
  nota text,
  enviada_at timestamptz,
  revisada_at timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.secretas (prof, operacion, consigna, campos)
select p.id, s.operacion, s.consigna, coalesce(s.campos, '[{"id":"texto","tipo":"largo","etiqueta":"Tu informe","requerido":true},{"id":"archivo","tipo":"imagen","etiqueta":"Imagen (opcional)","requerido":false}]')::jsonb
from (values
  ('elis%'   ,   'Operación Decreto',          'Redactar un decreto ministerial absurdo que regule la convivencia entre magos.', null),
  ('fabri%'   , 'Operación Defensa Oscura',   'Elaborar la defensa jurídica de un villano del mundo mágico.', null),
  ('lautar%' ,  'Operación Reclamo',          'Crear una publicidad para un producto mágico completamente inútil.', null),
  ('juli_n%',   'Operación Snitch Muggle',    'Inventar una modalidad de Quidditch que pueda practicarse en el mundo muggle.', null),
  ('cint%'   ,   'Operación Fiebre de Dragón', 'Descubrir una enfermedad mágica, describir sus síntomas y proponer un tratamiento ficticio.', null),
  ('julieta%',  'Operación Metamorfomaga',    'Interpretar a un personaje mágico en un video de hasta 15 segundos.',
     '[{"id":"video","tipo":"video","etiqueta":"Tu video (hasta 15 segundos)","requerido":true},{"id":"texto","tipo":"texto","etiqueta":"¿Qué personaje interpretaste?","requerido":true}]'),
  ('santi%'   , 'Operación Varita Rota',      'Identificar un supuesto error en el funcionamiento de la magia y presentar un informe técnico.', null),
  ('luc_a%',    'Operación Postre Encantado', 'Diseñar un postre encantado con propiedades sobrenaturales.', null)
) as s(patron, operacion, consigna, campos)
join public.profesores p on p.name ilike s.patron
where not p.honorario
on conflict (prof) do nothing;

-- ── Pruebas presenciales (25/12) ───────────────────────────────────────────
-- puntos: {"gryffindor": null | número, ...}. null = sin cargar (distinto de 0).
create table if not exists public.presenciales (
  id text primary key,
  num int not null,
  titulo text not null,
  icono text not null default 'runas',
  descripcion text not null default '',
  maximo int not null default 30 check (maximo between 0 and 1000),
  puntos jsonb not null default '{"gryffindor":null,"hufflepuff":null,"slytherin":null,"ravenclaw":null}'::jsonb,
  finalizada boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.presenciales (id, num, titulo, icono, descripcion, maximo) values
('p1', 1, 'El misterio de las runas antiguas', 'runas',
 'Cada casa recibirá un pergamino con un mensaje escrito en runas y deberá descifrarlo durante la primera parte de la noche. Trabajo en equipo, sin bonificación por velocidad.', 20),
('p2', 2, 'Torneo de Quidditch', 'quidditch',
 'Prueba de puntería con aros y pelotas. Cada casa tendrá la misma cantidad de lanzamientos. Primer puesto 30, segundo 20, tercero 10 y cuarto 5 puntos.', 30),
('p3', 3, 'Examen extraordinario de los TIMOS', 'timos',
 'Competencia de conocimientos mágicos en equipos de dos profesores, un dispositivo por casa. Primer puesto 30, segundo 20, tercero 10 y cuarto 5 puntos.', 30)
on conflict (id) do nothing;

-- ── Ajustes manuales (con motivo obligatorio) e historial de acciones de la Dirección ──
create table if not exists public.copa_ajustes (
  id uuid primary key default gen_random_uuid(),
  prof text references public.profesores (id) on delete set null,
  casa text check (casa in ('gryffindor', 'slytherin', 'ravenclaw', 'hufflepuff')),
  puntos int not null check (puntos between -1000 and 1000 and puntos <> 0),
  motivo text not null check (char_length(trim(motivo)) >= 3),
  anulado boolean not null default false,
  created_at timestamptz not null default now(),
  check (prof is not null or casa is not null)
);
create table if not exists public.copa_log (
  id bigint generated always as identity primary key,
  accion text not null,
  detalle jsonb,
  created_at timestamptz not null default now()
);

-- ── Depósito privado para fotos y videos de las misiones ───────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('copa', 'copa', false, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ── Seguridad: solo el servidor ────────────────────────────────────────────
alter table public.copa_config enable row level security;
alter table public.misiones enable row level security;
alter table public.entregas enable row level security;
alter table public.votos enable row level security;
alter table public.copa_likes enable row level security;
alter table public.copa_comentarios enable row level security;
alter table public.secretas enable row level security;
alter table public.presenciales enable row level security;
alter table public.copa_ajustes enable row level security;
alter table public.copa_log enable row level security;

revoke all on public.copa_config, public.misiones, public.entregas, public.votos, public.copa_likes, public.copa_comentarios,
  public.secretas, public.presenciales, public.copa_ajustes, public.copa_log from anon, authenticated;
grant select, insert, update, delete on public.copa_config, public.misiones, public.entregas, public.votos, public.copa_likes,
  public.copa_comentarios, public.secretas, public.presenciales, public.copa_ajustes, public.copa_log to service_role;
grant usage, select on all sequences in schema public to service_role;
-- El servidor necesita leer la columna nueva de profesores (ya tenía permiso sobre la tabla).
grant select, update on public.profesores to service_role;

-- Comprobación: debería mostrar a Jazmín como honoraria y 8 misiones secretas.
select (select string_agg(name, ', ') from public.profesores where honorario) as direccion,
       (select count(*) from public.secretas) as misiones_secretas,
       (select count(*) from public.misiones) as misiones;
