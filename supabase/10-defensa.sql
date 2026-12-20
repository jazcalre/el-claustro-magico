-- Defensa contra las Artes Oscuras (misión extraordinaria, martes 22/12/2026 22:00 hora de Argentina).
-- Solo AGREGA tablas nuevas con prefijo defensa_: no modifica ni borra perfiles, casas, Copa, Diario, Umbral, Búho ni Legado.
-- Se puede correr más de una vez sin problema.
-- Las fechas se guardan con zona horaria; -03 = hora de Argentina.

create extension if not exists pgcrypto;

-- Configuración general (una sola fila).
create table if not exists public.defensa_config (
  id int primary key default 1 check (id = 1),
  habilitada boolean not null default false,                               -- la Dirección la habilita a mano
  disponible_at timestamptz not null default '2026-12-22 22:00:00-03',     -- antes de esta hora queda oculta aunque esté habilitada
  duracion_seg int not null default 180 check (duracion_seg between 30 and 900),
  excluidos text[] not null default '{}',                                  -- profesores fuera de esta misión (no afecta nada más)
  partida_actual uuid,                                                     -- la sala abierta (una a la vez)
  oficial_id uuid,                                                         -- la partida oficial que cuenta
  updated_at timestamptz not null default now()
);
insert into public.defensa_config (id) values (1) on conflict (id) do nothing;

-- Magos visitantes: un enlace por invitado (/defensa?i=TOKEN). prueba = solo para partidas de práctica.
create table if not exists public.defensa_invitados (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default encode(gen_random_bytes(12), 'hex'),
  etiqueta text not null default '',          -- nota de la Dirección (para quién es)
  nombre text,                                -- el que escribe el invitado al entrar
  prueba boolean not null default false,
  revocado boolean not null default false,
  created_at timestamptz not null default now()
);

-- Partidas: oficial, de prueba (sin puntos) o de desempate.
create table if not exists public.defensa_partidas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('oficial', 'prueba', 'desempate')),
  estado text not null default 'espera' check (estado in ('espera', 'en_curso', 'cancelada', 'finalizada', 'anulada')),
  seed int not null,
  duracion_seg int not null,
  entre text[],                               -- desempate: solo estos jugadores
  desempate_de uuid,
  participantes jsonb,                        -- se fija al iniciar: [{id, nombre, label, casa, tipo}]
  inicio_at timestamptz,                      -- fin de la cuenta regresiva (hora del servidor)
  fin_at timestamptz,
  resultado jsonb,                            -- se consolida una sola vez al terminar
  reemplaza uuid,                             -- reinicio de una partida cancelada
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Sala de espera: presencia y «listo» de cada jugador en cada partida.
create table if not exists public.defensa_jugadores (
  partida uuid not null references public.defensa_partidas (id) on delete cascade,
  jugador text not null,                      -- p:<profesor> · g:<invitado> · a (Dirección en prueba)
  listo boolean not null default false,
  permisos jsonb,                             -- cámara / orientación (para el panel)
  visto_at timestamptz not null default now(),
  primary key (partida, jugador)
);

-- Eventos del combate (solo se agregan). La clave única impide acreditar dos veces lo mismo:
-- d:<jugador>:<criatura>:<ct> (derrota; el juego no deja contar dos veces la misma criatura) · g:<jugador>:<criatura>:<ataque> (daño) · p:<jugador>:<n> (Protego) · r:<rescatado>:<caída> (Episkey, uno solo por caída).
create table if not exists public.defensa_eventos (
  id bigserial primary key,
  partida uuid not null references public.defensa_partidas (id) on delete cascade,
  jugador text not null,
  tipo text not null check (tipo in ('derrota', 'golpe', 'protego', 'episkey')),
  clave text not null,
  datos jsonb not null default '{}',
  ct int not null,                            -- milisegundos de partida (reloj común del servidor)
  created_at timestamptz not null default now(),
  unique (partida, clave)
);
create index if not exists defensa_eventos_partida on public.defensa_eventos (partida, ct);

alter table public.defensa_config enable row level security;
alter table public.defensa_invitados enable row level security;
alter table public.defensa_partidas enable row level security;
alter table public.defensa_jugadores enable row level security;
alter table public.defensa_eventos enable row level security;
revoke all on public.defensa_config, public.defensa_invitados, public.defensa_partidas, public.defensa_jugadores, public.defensa_eventos from anon, authenticated;
grant select, insert, update, delete on public.defensa_config, public.defensa_invitados, public.defensa_partidas, public.defensa_jugadores, public.defensa_eventos to service_role;
grant usage, select on sequence public.defensa_eventos_id_seq to service_role;

-- Comprobación: una fila, sin habilitar, disponible el 23/12 01:00 UTC (= 22/12 22:00 en Argentina), 180 segundos.
select id, habilitada, disponible_at, duracion_seg, partida_actual, oficial_id from public.defensa_config;
