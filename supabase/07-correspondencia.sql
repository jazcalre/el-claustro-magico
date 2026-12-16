-- El Claustro Mágico · Correspondencia mágica (notificaciones)
-- Antes de pegar: VACIÁ el SQL Editor (Ctrl+A y borrar) para no re-ejecutar SQL viejos.
-- Pegar completo en Supabase → SQL Editor → Run. Se puede volver a correr sin problema.
--
-- Solo AGREGA tablas y columnas nuevas. No borra ni cambia profesores, casas, Diario, Copa, puntos ni Umbral.
--  * notificaciones: la correspondencia de cada profesor (individual y persistente).
--  * notif_eventos: qué avisos del Ministerio ya se repartieron (misiones, votaciones, comunicados…), para no duplicar.
--  * notif_suscripciones: los celulares que activaron los avisos (Web Push).
--  * notif_config: desde cuándo se reparte correspondencia y la clave del reloj automático.
--  * responde_a (columna nueva, vacía) en comentarios del Diario y de la Copa: para «Responder» un comentario.

create table if not exists public.notificaciones (
  id uuid primary key default gen_random_uuid(),
  para text not null references public.profesores (id) on delete cascade,
  de text references public.profesores (id) on delete set null,      -- vacío = Ministerio de Magia
  tipo text not null check (tipo in ('comentario', 'respuesta', 'reaccion', 'publicacion', 'mision', 'votacion', 'comunicado', 'presencial')),
  clave text not null,                                              -- evita duplicados
  texto text not null check (char_length(texto) <= 400),
  extracto text check (char_length(extracto) <= 600),
  destino text not null default '',
  publicacion uuid references public.publicaciones (id) on delete cascade,   -- si se borra la publicación, se va su aviso
  created_at timestamptz not null default now(),
  leida_at timestamptz,
  unique (para, clave)
);
create index if not exists notificaciones_para on public.notificaciones (para, created_at desc);

create table if not exists public.notif_eventos (
  clave text primary key,
  creado_at timestamptz not null default now()
);

create table if not exists public.notif_suscripciones (
  endpoint text primary key,
  prof text not null references public.profesores (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  dispositivo text,
  created_at timestamptz not null default now(),
  ultimo_ok_at timestamptz
);

create table if not exists public.notif_config (
  id int primary key default 1 check (id = 1),
  desde timestamptz not null default now(),        -- los avisos del Ministerio empiezan desde acá (no se reparten los viejos)
  tick_clave text not null default replace(gen_random_uuid()::text, '-', ''),
  sync_at timestamptz
);
insert into public.notif_config (id) values (1) on conflict (id) do nothing;

alter table public.comentarios add column if not exists responde_a uuid references public.comentarios (id) on delete set null;
alter table public.copa_comentarios add column if not exists responde_a uuid references public.copa_comentarios (id) on delete set null;

alter table public.notificaciones enable row level security;
alter table public.notif_eventos enable row level security;
alter table public.notif_suscripciones enable row level security;
alter table public.notif_config enable row level security;
revoke all on public.notificaciones, public.notif_eventos, public.notif_suscripciones, public.notif_config from anon, authenticated;
grant select, insert, update, delete on public.notificaciones, public.notif_eventos, public.notif_suscripciones, public.notif_config to service_role;

-- ── Reloj automático: cada 2 minutos le avisa a la web que reparta la correspondencia del Ministerio
--    (misiones que se habilitan, votaciones, comunicados), aunque nadie tenga la app abierta.
--    Si tu proyecto no permite activarlo, no pasa nada: se reparte igual cuando alguien abre la app.
do $$
begin
  begin execute 'create extension if not exists pg_net'; exception when others then execute 'create extension if not exists pg_net with schema extensions'; end;
  execute 'create extension if not exists pg_cron with schema pg_catalog';
  execute $cmd$
    select cron.schedule('claustro-correspondencia', '*/2 * * * *',
      $job$ select net.http_get(
        url := 'https://el-claustro-magico.vercel.app/api/notificaciones?tick=' || (select tick_clave from public.notif_config where id = 1),
        timeout_milliseconds := 20000) $job$)
  $cmd$;
exception when others then
  raise notice 'Reloj automático no activado: %', sqlerrm;
end $$;

-- Comprobación: debería mostrar la hora desde la que se reparte correspondencia y si el reloj quedó activo.
select desde,
       (select count(*) from public.notificaciones) as notificaciones,
       exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_extension where extname = 'pg_net') as reloj_automatico
from public.notif_config;
