-- El misterio de las runas (misión presencial por casas, viernes 25/12/2026).
-- Solo AGREGA tablas nuevas con prefijo runas_: no modifica ni borra perfiles, casas, Copa, Diario, Umbral, Búho, Legado, Defensa ni Cromos.
-- Se puede correr más de una vez sin problema: conserva las palabras y la duración cambiadas, y las rondas jugadas.

-- Configuración general (una sola fila).
create table if not exists public.runas_config (
  id int primary key default 1 check (id = 1),
  habilitada_at timestamptz,                                               -- null = oculta para los profesores
  duracion_seg int not null default 900 check (duracion_seg between 60 and 7200),
  palabras text[] not null default array['RELOJ', 'LLAVE', 'LIBRO', 'ESPEJO'] check (cardinality(palabras) = 4),
  puntos int not null default 10 check (puntos between 0 and 500),
  ronda_actual uuid,                                                       -- la última iniciada (oficial o ensayo)
  oficial_id uuid,                                                         -- la única que cuenta para la Copa
  updated_at timestamptz not null default now()
);
insert into public.runas_config (id) values (1) on conflict (id) do nothing;

-- Una fila por ronda. La casa ganadora vive acá: hay un solo lugar para escribirla, así que no puede haber dos.
create table if not exists public.runas_rondas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('oficial', 'ensayo')),
  inicio_at timestamptz not null,
  fin_at timestamptz not null,                                             -- cuándo se agota el tiempo
  cerrada_at timestamptz,                                                  -- si la Dirección la finalizó antes
  anulada boolean not null default false,
  puntos int not null,
  ganadora text check (ganadora in ('gryffindor', 'hufflepuff', 'slytherin', 'ravenclaw')),
  gano_prof text references public.profesores (id) on delete set null,
  gano_at timestamptz,
  created_at timestamptz not null default now()
);

-- Casas que resolvieron el acertijo en cada ronda (una sola vez por casa).
create table if not exists public.runas_aciertos (
  ronda uuid not null references public.runas_rondas (id) on delete cascade,
  casa text not null check (casa in ('gryffindor', 'hufflepuff', 'slytherin', 'ravenclaw')),
  prof text references public.profesores (id) on delete set null,          -- null = la Dirección en un ensayo
  palabra text not null,
  at timestamptz not null,
  primary key (ronda, casa)
);

alter table public.runas_config enable row level security;
alter table public.runas_rondas enable row level security;
alter table public.runas_aciertos enable row level security;
revoke all on public.runas_config, public.runas_rondas, public.runas_aciertos from anon, authenticated;
grant select, insert, update, delete on public.runas_config, public.runas_rondas, public.runas_aciertos to service_role;

-- Comprobación: una fila, oculta, 15 minutos, 4 palabras y 10 puntos.
select case when habilitada_at is null then 'oculta' else 'habilitada' end as mision, duracion_seg / 60 as minutos, cardinality(palabras) as palabras, puntos from public.runas_config;
