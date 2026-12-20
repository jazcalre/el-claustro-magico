-- El Legado Mágico (Gero y Emma, semana del 21 al 27/12/2026).
-- Solo AGREGA tablas nuevas con prefijo legado_: no toca profesores, Copa, Diario, Umbral, Búho ni notificaciones.
-- Se puede correr más de una vez sin problema (no borra ni pisa nada que ya exista).
-- Las fechas se guardan con zona horaria; -03 = hora de Argentina (America/Argentina/Salta, sin horario de verano).

create extension if not exists pgcrypto;

-- Configuración general (una sola fila).
create table if not exists public.legado_config (
  id int primary key default 1 check (id = 1),
  ceremonia_at timestamptz not null default '2026-12-27 18:00:00-03',   -- hora configurable desde el admin
  ceremonia_lugar text not null default '',
  ceremonia_info text not null default 'Presentate con tu capa y tu kit escolar para recibir tu diploma de admisión.',
  updated_at timestamptz not null default now()
);
insert into public.legado_config (id) values (1) on conflict (id) do nothing;

-- Los dos alumnos. La clave es secreta y va en el enlace personal (/legado/gero?k=…).
create table if not exists public.legado_alumnos (
  id text primary key check (id ~ '^[a-z]+$'),
  nombre text not null,
  profesor text not null,                 -- «El profesor Gera» / «La profesora Vicky»
  materia text not null,
  clave text not null unique default encode(gen_random_bytes(12), 'hex'),
  asistencia_at timestamptz,              -- confirmó la ceremonia del domingo
  sombrero_respuesta int,
  bienvenida_at timestamptz,              -- terminó bienvenida + Sombrero (no se repite)
  capa_reclamada_at timestamptz,          -- tocó «Reclamar mi capa»
  created_at timestamptz not null default now()
);
insert into public.legado_alumnos (id, nombre, profesor, materia) values
  ('gero', 'Gero', 'El profesor Gera', 'Sanación Mágica'),
  ('emma', 'Emma', 'La profesora Vicky', 'Restauración Mágica')
on conflict (id) do nothing;

-- Las seis misiones. Los puntos son fijos (suman 100).
create table if not exists public.legado_misiones (
  n int primary key check (n between 1 and 6),
  titulo text not null,
  texto text not null,
  puntos int not null check (puntos between 0 and 100),
  imagen text,                            -- null = ilustración propia de la misión; si no, imagen subida desde el admin
  revela_at timestamptz not null,
  updated_at timestamptz not null default now()
);
insert into public.legado_misiones (n, titulo, texto, puntos, revela_at) values
  (1, 'El comienzo de tu aventura', E'¡Felicitaciones! Recibiste tu carta de admisión, el Sombrero Seleccionador reveló tu casa y ahora sos el guardián de una llave secreta.\nGuardala muy bien, porque muy pronto descubrirás qué misterio esconde.\n¡Tu aventura en El Legado Mágico acaba de comenzar!', 10, '2026-12-21 18:00:00-03'),
  (2, 'El misterio de las runas', E'Ha llegado un mensaje escrito en un antiguo idioma mágico.\nPedile a tu profesor acompañante el pergamino y utilizá las runas para descubrir qué dice.', 20, '2026-12-22 18:00:00-03'),
  (3, 'Preparativos para la escuela', E'¡Llegó el momento de descubrir el secreto de tu llave!\nBuscá a tu profesor acompañante y utilizala para abrir el cofre que contiene tus útiles escolares mágicos.\nConservalos muy bien y recordá llevarlos a la ceremonia de admisión del domingo.', 10, '2026-12-23 18:00:00-03'),
  (4, 'La poción multijugos', E'Una misteriosa poción ha sido preparada especialmente para vos.\nDurante Nochebuena deberás encontrar a la directora del colegio, quien te entregará tu poción mágica.\n¿Estás preparado para descubrir sus poderes?', 20, '2026-12-24 18:00:00-03'),
  (5, 'Los magos legendarios', E'Recibirás una rana de chocolate que esconde el retrato de un mago o una bruja.\nDescubrí quién te ha tocado y compartí tu hallazgo con tu profesor acompañante.', 15, '2026-12-25 18:00:00-03'),
  (6, 'Una criatura extraordinaria', E'El Ministerio de Magia sospecha que Timón podría esconder poderes extraordinarios.\nCon ayuda de tu profesor acompañante, utilizá inteligencia artificial para descubrir su verdadera forma mágica:\n• Imaginá cómo sería Timón si fuera una criatura mágica.\n• Elegí qué poderes tendría.\n• Inventale un nombre.\n• Creá una imagen de la criatura utilizando IA.\nPedile a tu profesor acompañante que envíe tu creación a la directora por WhatsApp para que pueda aprobar tu última misión.', 25, '2026-12-26 18:00:00-03')
on conflict (n) do nothing;

-- Las misiones se revelan a las 18:00 (hora de Argentina) de su día.
-- Si este archivo ya se había corrido con la hora anterior (00:00), se corrige acá; las fechas que la directora ya cambió no se tocan.
update public.legado_misiones set revela_at = revela_at + interval '18 hours'
where (n, revela_at) in ((1, '2026-12-21 00:00:00-03'::timestamptz), (2, '2026-12-22 00:00:00-03'::timestamptz), (3, '2026-12-23 00:00:00-03'::timestamptz),
                         (4, '2026-12-24 00:00:00-03'::timestamptz), (5, '2026-12-25 00:00:00-03'::timestamptz), (6, '2026-12-26 00:00:00-03'::timestamptz));

-- Misiones completadas: una fila por alumno y misión (la clave primaria impide acreditar dos veces).
-- Los puntos no se guardan: se recalculan siempre a partir de estas filas.
create table if not exists public.legado_progreso (
  alumno text not null references public.legado_alumnos (id) on delete cascade,
  mision int not null references public.legado_misiones (n) on delete cascade,
  por text not null default 'directora' check (por in ('auto', 'directora')),
  created_at timestamptz not null default now(),
  primary key (alumno, mision)
);

-- Registro de cambios de la directora (para poder revisar qué pasó).
create table if not exists public.legado_log (
  id bigint generated always as identity primary key,
  accion text not null,
  detalle jsonb,
  created_at timestamptz not null default now()
);

alter table public.legado_config enable row level security;
alter table public.legado_alumnos enable row level security;
alter table public.legado_misiones enable row level security;
alter table public.legado_progreso enable row level security;
alter table public.legado_log enable row level security;
-- Nadie entra directo desde el navegador: todo pasa por /api/legado con la clave del servidor.
revoke all on public.legado_config, public.legado_alumnos, public.legado_misiones, public.legado_progreso, public.legado_log from anon, authenticated;
grant select, insert, update, delete on public.legado_config, public.legado_alumnos, public.legado_misiones, public.legado_progreso, public.legado_log to service_role;
grant usage, select on sequence public.legado_log_id_seq to service_role;

-- Comprobación: dos alumnos (gero, emma), seis misiones que suman 100 y la ceremonia el 27/12.
select (select count(*) from public.legado_alumnos) as alumnos,
       (select count(*) from public.legado_misiones) as misiones,
       (select sum(puntos) from public.legado_misiones) as puntos_totales,
       (select ceremonia_at from public.legado_config) as ceremonia,
       (select string_agg(n || ': ' || to_char(revela_at at time zone 'America/Argentina/Salta', 'DD/MM HH24:MI'), ' · ' order by n) from public.legado_misiones) as revelan;
