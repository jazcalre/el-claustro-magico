-- Los Cromos Perdidos (misión secreta con 10 cromos físicos y QR).
-- Solo AGREGA tablas nuevas con prefijo cromos_perdidos: no modifica ni borra perfiles, casas, Copa, Diario, Umbral, Búho, Legado ni Defensa.
-- Se puede correr más de una vez sin problema: conserva los QR ya impresos, los puntos cambiados y los descubrimientos.

create extension if not exists pgcrypto;

-- Configuración general (una sola fila).
create table if not exists public.cromos_perdidos_config (
  id int primary key default 1 check (id = 1),
  activa boolean not null default false,      -- la Dirección la activa cuando los cromos ya están escondidos
  desbloqueada_at timestamptz,                -- la fija el primer descubrimiento: desde acá la misión aparece para todos
  updated_at timestamptz not null default now()
);
insert into public.cromos_perdidos_config (id) values (1) on conflict (id) do nothing;

-- Un cromo por fila. El descubrimiento vive en la misma fila: un cromo no puede tener dos dueños ni sumar dos veces.
create table if not exists public.cromos_perdidos (
  id text primary key,
  num int not null unique,
  nombre text not null,
  maldicion boolean not null default false,
  puntos int not null check (puntos between 0 and 500),            -- siempre positivo; si es maldición, se restan
  token text not null unique default encode(gen_random_bytes(12), 'hex'),   -- lo que lleva el QR (no dice qué personaje es)
  imagen text,                                                     -- ruta en el depósito privado «copa»
  prof text references public.profesores (id) on delete set null,  -- quién lo descubrió
  reclamado_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.cromos_perdidos (id, num, nombre, maldicion, puntos) values
  ('dumbledore', 1, 'Albus Dumbledore', false, 30),
  ('harry', 2, 'Harry Potter', false, 25),
  ('mcgonagall', 3, 'Minerva McGonagall', false, 25),
  ('hermione', 4, 'Hermione Granger', false, 20),
  ('dobby', 5, 'Dobby', false, 20),
  ('luna', 6, 'Luna Lovegood', false, 15),
  ('sirius', 7, 'Sirius Black', false, 15),
  ('umbridge', 8, 'Dolores Umbridge', true, 10),
  ('voldemort', 9, 'Lord Voldemort', true, 10),
  ('bellatrix', 10, 'Bellatrix Lestrange', true, 10)
on conflict (id) do nothing;

-- Quién ya abrió la misión (para apagar el indicador «Nueva» en todos sus dispositivos).
create table if not exists public.cromos_perdidos_vistos (
  prof text primary key references public.profesores (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.cromos_perdidos_config enable row level security;
alter table public.cromos_perdidos enable row level security;
alter table public.cromos_perdidos_vistos enable row level security;
revoke all on public.cromos_perdidos_config, public.cromos_perdidos, public.cromos_perdidos_vistos from anon, authenticated;
grant select, insert, update, delete on public.cromos_perdidos_config, public.cromos_perdidos, public.cromos_perdidos_vistos to service_role;

-- Comprobación: 10 filas (7 aliados y 3 maldiciones), sin dueño.
select num, nombre, case when maldicion then -puntos else puntos end as puntos, prof from public.cromos_perdidos order by num;
