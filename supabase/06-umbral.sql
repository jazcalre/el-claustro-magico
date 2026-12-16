-- El Umbral de Hogwarts (ceremonia del 25/12 antes de entrar a la fiesta).
-- Solo AGREGA dos tablas nuevas: no modifica ni borra perfiles, casas, Copa ni fotos.
-- Se puede correr más de una vez sin problema.

create table if not exists public.umbral (
  id int primary key default 1 check (id = 1),
  abre_at timestamptz not null default '2026-12-25 21:30:00-03',   -- antes de esta hora: puertas selladas
  habilitada boolean not null default false,                       -- la Dirección abre la ceremonia
  estado text not null default 'abierta'
    check (estado in ('abierta', 'casas', 'ruleta', 'decisiones', 'puntos', 'finalizada')),
  ronda int not null default 1,
  casas text[],                 -- las dos casas elegidas (congeladas al iniciar la selección)
  desempate boolean not null default false,
  salteadas text[],             -- casas sin profesores disponibles que se saltearon
  candidatos jsonb,             -- { casa: [ids] } congelado al iniciar
  elegidos text[],              -- un profesor por casa, sorteado UNA vez en el servidor
  ruleta_at timestamptz,
  decisiones jsonb not null default '{}'::jsonb,   -- { prof: 'acepta' | 'rechaza' }
  cumplido jsonb not null default '{}'::jsonb,     -- { prof: true }
  puntos_at timestamptz,        -- desde acá los bonos cuentan en la Copa (una sola vez)
  bono_acepta int not null default 20 check (bono_acepta between 0 and 1000),
  bono_cumple int not null default 80 check (bono_cumple between 0 and 1000),
  updated_at timestamptz not null default now()
);
insert into public.umbral (id) values (1) on conflict (id) do nothing;

create table if not exists public.umbral_escaneos (
  prof text primary key references public.profesores (id) on delete cascade,
  primero_at timestamptz not null default now(),
  ultimo_at timestamptz not null default now(),
  veces int not null default 1
);

alter table public.umbral enable row level security;
alter table public.umbral_escaneos enable row level security;
revoke all on public.umbral, public.umbral_escaneos from anon, authenticated;
grant select, insert, update, delete on public.umbral, public.umbral_escaneos to service_role;

-- Comprobación: debería mostrar una fila con estado 'abierta' y habilitada = false.
select id, abre_at, habilitada, estado, bono_acepta, bono_cumple from public.umbral;
