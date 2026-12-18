-- La Llegada del Búho Ministerial (sábado 19/12/2026, 23:30 hora de Argentina).
-- Solo AGREGA tablas nuevas: no modifica ni borra perfiles, casas, Copa, Diario ni Umbral.
-- Se puede correr más de una vez sin problema.

create table if not exists public.buho (
  id int primary key default 1 check (id = 1),
  activa_at timestamptz not null default '2026-12-19 23:30:00-03',  -- antes de esta hora no aparece nada
  bono int not null default 10 check (bono between 0 and 1000),      -- bonificación secreta para el primero
  cerrada boolean not null default false,                             -- la Dirección cerró el overlay para todos
  ronda int not null default 1,                                       -- sube al restablecer la dinámica
  excluidos text[] not null default '{}',                             -- profesores fuera de esta dinámica
  primero text,                                                       -- se fija UNA sola vez (primer reclamo que compite)
  primero_at timestamptz,
  completada_at timestamptz,                                          -- desde acá el bono cuenta en la Copa
  updated_at timestamptz not null default now()
);
insert into public.buho (id) values (1) on conflict (id) do nothing;

-- Un reclamo por profesor y por ronda: la clave primaria impide duplicados aunque toquen mil veces.
create table if not exists public.buho_reclamos (
  ronda int not null,
  prof text not null references public.profesores (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (ronda, prof)
);

-- Quién ya tocó «Reclamar al Ministerio» (no se le vuelve a mostrar el overlay).
create table if not exists public.buho_vistos (
  ronda int not null,
  prof text not null references public.profesores (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (ronda, prof)
);

alter table public.buho enable row level security;
alter table public.buho_reclamos enable row level security;
alter table public.buho_vistos enable row level security;
revoke all on public.buho, public.buho_reclamos, public.buho_vistos from anon, authenticated;
grant select, insert, update, delete on public.buho, public.buho_reclamos, public.buho_vistos to service_role;

-- Comprobación: debería mostrar una fila con activa_at = 2026-12-20 02:30 UTC (19/12 23:30 en Argentina) y bono 10.
select id, activa_at, bono, cerrada, ronda, primero, completada_at from public.buho;
