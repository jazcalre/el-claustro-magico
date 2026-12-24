-- Torneo de Quidditch (misión presencial 3, viernes 25/12/2026).
-- Solo AGREGA tablas nuevas con prefijo quidditch_: no modifica ni borra perfiles, casas, Copa, Defensa, Runas ni TIMOS.
-- Se puede correr más de una vez sin problema: conserva la configuración, los invitados y las partidas jugadas.

create extension if not exists pgcrypto;

-- Configuración general (una sola fila).
create table if not exists public.quidditch_config (
  id int primary key default 1 check (id = 1),
  habilitada_at timestamptz,                                               -- null = oculta para los profesores
  duracion_seg int not null default 90 check (duracion_seg between 30 and 600),
  ensayo_seg int not null default 30 check (ensayo_seg between 15 and 600),
  dificultad jsonb not null default '{"velocidad":1,"mira":1,"evasion":1}',
  puntos int not null default 10 check (puntos between 0 and 500),
  excluidos text[] not null default '{}',                                  -- profesores ausentes (solo para este torneo)
  partida_actual uuid,                                                     -- la sala abierta (una a la vez)
  oficial_id uuid,                                                         -- la partida oficial jugada que cuenta para la Copa
  proyectar boolean not null default false,                                -- las pantallas vinculadas en /tv muestran el torneo
  updated_at timestamptz not null default now()
);
insert into public.quidditch_config (id) values (1) on conflict (id) do nothing;

-- Magos visitantes: un enlace por invitado (/quidditch?i=TOKEN). prueba = solo para ensayos.
create table if not exists public.quidditch_invitados (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default encode(gen_random_bytes(12), 'hex'),
  etiqueta text not null default '',
  nombre text,
  prueba boolean not null default false,
  revocado boolean not null default false,
  created_at timestamptz not null default now()
);

-- Una fila por partida. desempate_de apunta a la primera partida (los desempates conservan su tipo).
create table if not exists public.quidditch_partidas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('oficial', 'ensayo')),
  estado text not null default 'espera' check (estado in ('espera', 'en_curso', 'finalizada', 'cancelada', 'anulada')),
  seed int not null,
  duracion_seg int not null,
  dificultad jsonb not null,
  convocados jsonb not null default '{}',                                  -- solo ensayos: {reales: [...], simulados: n}
  desempate_de uuid references public.quidditch_partidas (id) on delete cascade,
  entre text[],                                                            -- desempate: solo estos jugadores
  participantes jsonb,                                                     -- se fija al iniciar
  inicio_at timestamptz,                                                   -- fin de la cuenta regresiva (hora del servidor)
  fin_at timestamptz,
  resultado jsonb,                                                         -- se consolida una sola vez al terminar
  paso int not null default 0 check (paso between 0 and 5),                -- avance de la revelación
  casa_ganadora text check (casa_ganadora in ('gryffindor', 'hufflepuff', 'slytherin', 'ravenclaw')),
  puntos int not null default 0,
  confirmada_at timestamptz,
  created_at timestamptz not null default now(),
  check (tipo = 'oficial' or (casa_ganadora is null and puntos = 0))       -- un ensayo no puede tener puntos oficiales
);
-- Una única acreditación oficial vigente, aunque dos personas toquen «Confirmar» a la vez.
create unique index if not exists quidditch_una_acreditacion on public.quidditch_partidas (tipo)
  where tipo = 'oficial' and estado = 'finalizada' and confirmada_at is not null;

create table if not exists public.quidditch_jugadores (
  partida uuid not null references public.quidditch_partidas (id) on delete cascade,
  jugador text not null,                                                   -- p:<profesor> · g:<invitado> · a (Dirección en un ensayo)
  listo boolean not null default false,
  permisos jsonb,
  visto_at timestamptz not null default now(),
  primary key (partida, jugador)
);

-- La clave primaria impide contar dos veces la misma Snitch.
create table if not exists public.quidditch_capturas (
  partida uuid not null references public.quidditch_partidas (id) on delete cascade,
  jugador text not null,
  n int not null check (n >= 0),
  ct int not null,                                                         -- milisegundos de partida (reloj común)
  created_at timestamptz not null default now(),
  primary key (partida, jugador, n)
);

alter table public.quidditch_config enable row level security;
alter table public.quidditch_invitados enable row level security;
alter table public.quidditch_partidas enable row level security;
alter table public.quidditch_jugadores enable row level security;
alter table public.quidditch_capturas enable row level security;
revoke all on public.quidditch_config, public.quidditch_invitados, public.quidditch_partidas, public.quidditch_jugadores, public.quidditch_capturas from anon, authenticated;
grant select, insert, update, delete on public.quidditch_config, public.quidditch_invitados, public.quidditch_partidas, public.quidditch_jugadores, public.quidditch_capturas to service_role;

-- Comprobación: una fila, sin habilitar, 90 segundos, 10 puntos.
select id, habilitada_at, duracion_seg, ensayo_seg, puntos, partida_actual, oficial_id from public.quidditch_config;
