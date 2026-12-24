-- Ceremonia final de la Copa de las Casas: recuerdos, distinciones y modo de ensayo (viernes 25/12/2026).
-- Solo AGREGA una tabla nueva: no modifica ni borra perfiles, casas, puntos, misiones, Diario ni resultados.
-- Se puede correr más de una vez sin problema: conserva el estado y la configuración.

create extension if not exists pgcrypto;

-- Una fila para la ceremonia oficial y otra para el ensayo: nunca comparten estado.
create table if not exists public.ceremonia_estado (
  modo text primary key check (modo in ('oficial', 'ensayo')),
  clave text not null default substr(translate(encode(gen_random_bytes(16), 'hex'), '01', 'xy'), 1, 12),  -- enlace de proyección del ensayo (la oficial usa la clave de siempre)
  activo boolean not null default true,                                    -- ensayo: iniciado o finalizado
  escena text not null default 'bienvenida' check (escena in ('bienvenida', 'recuerdos', 'custodia', 'distinciones', 'cuenta', 'revelacion', 'campeon')),
  escena_at timestamptz not null default now(),
  cuenta_seg int not null default 10 check (cuenta_seg in (5, 10, 30)),
  sonido boolean not null default true,
  recuerdos jsonb not null default '{"seg":6,"base":0,"desde":null,"pausada":false}',
  galeria_at timestamptz,                                                  -- último «Actualizar galería»
  distinciones jsonb,                                                      -- títulos, orden y selección (null = las cinco de siempre)
  distincion text,                                                         -- la que está en pantalla
  reveladas jsonb not null default '{}',                                   -- {distinción: {ganadores, dato}} desde que se revela
  omitidas text[] not null default '{}',
  pulso int not null default 0,                                            -- cada «Repetir animación» lo sube
  semilla int not null default 1,                                          -- resultados ficticios del ensayo
  visto_at timestamptz,                                                    -- última señal del proyector
  precarga text,                                                           -- cromos ya descargados por el proyector
  version int not null default 1,                                          -- cada cambio la sube: un doble toque no saltea nada
  updated_at timestamptz not null default now()
);

insert into public.ceremonia_estado (modo, escena, escena_at, cuenta_seg, sonido)
  select 'oficial', escena, escena_at, cuenta_seg, sonido from public.copa_config where id = 1 on conflict (modo) do nothing;
insert into public.ceremonia_estado (modo, activo) values ('ensayo', false) on conflict (modo) do nothing;

alter table public.ceremonia_estado enable row level security;
revoke all on public.ceremonia_estado from anon, authenticated;
grant select, insert, update, delete on public.ceremonia_estado to service_role;

-- Comprobación: dos filas, oficial y ensayo.
select modo, activo, escena, cuenta_seg, sonido from public.ceremonia_estado order by modo desc;
