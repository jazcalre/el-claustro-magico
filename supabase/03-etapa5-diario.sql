-- El Claustro Mágico · Etapa 5: Diario compartido + conexión con Google Fotos
-- Pegar completo en Supabase → SQL Editor → Run (después del 01 y el 02). Se puede volver a correr.
--
-- Todo pasa por las funciones del servidor (Vercel, llave secreta). El público y los invitados
-- no tienen acceso directo a estas tablas ni al depósito "diario".

-- ── Depósito privado para fotos y videos del Diario (máx. 50 MB por archivo, el tope del plan gratis) ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('diario', 'diario', false, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ── Publicaciones, me gusta y comentarios ──────────────────────────────────
create table if not exists public.publicaciones (
  id uuid primary key default gen_random_uuid(),
  autor text not null references public.profesores (id) on delete cascade,
  texto text not null default '' check (char_length(texto) <= 2000),
  media jsonb not null default '[]'::jsonb,   -- [{ "type": "image"|"video", "path": "...", "google_id": "..." }]
  created_at timestamptz not null default now()
);
create index if not exists publicaciones_fecha on public.publicaciones (created_at desc);

create table if not exists public.me_gusta (
  publicacion uuid not null references public.publicaciones (id) on delete cascade,
  prof text not null references public.profesores (id) on delete cascade,
  primary key (publicacion, prof)
);

create table if not exists public.comentarios (
  id uuid primary key default gen_random_uuid(),
  publicacion uuid not null references public.publicaciones (id) on delete cascade,
  autor text not null references public.profesores (id) on delete cascade,
  texto text not null check (char_length(texto) between 1 and 500),
  created_at timestamptz not null default now()
);

-- Conexión con Google Fotos (una sola fila). Guarda el permiso de tu cuenta: nunca sale del servidor.
create table if not exists public.google_conexion (
  id int primary key default 1 check (id = 1),
  refresh_token text not null,
  album_id text,
  conectado_at timestamptz not null default now()
);

alter table public.publicaciones enable row level security;
alter table public.me_gusta enable row level security;
alter table public.comentarios enable row level security;
alter table public.google_conexion enable row level security;

revoke all on public.publicaciones, public.me_gusta, public.comentarios, public.google_conexion from anon, authenticated;
grant select, insert, update, delete on public.publicaciones, public.me_gusta, public.comentarios, public.google_conexion to service_role;
