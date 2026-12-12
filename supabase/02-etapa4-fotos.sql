-- El Claustro Mágico · Etapa 4: selfies y cromos privados
-- Pegar completo en Supabase → SQL Editor → Run (después del 01). Se puede volver a correr.
--
-- Las imágenes van a un depósito PRIVADO ("retratos"). No tiene políticas de acceso:
-- ni el público ni los invitados pueden leerlo directo. Solo la función del servidor
-- (en Vercel, con la llave secreta) sube archivos y entrega links que vencen en 1 hora.

-- ── Depósito privado ────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('retratos', 'retratos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ── Columnas nuevas ─────────────────────────────────────────────────────────
alter table public.profesores add column if not exists selfie_path text;
alter table public.profesores add column if not exists cromo_path text;
alter table public.profesores add column if not exists avatar text not null default 'selfie';
alter table public.profesores add column if not exists cromo_focus jsonb;
do $$ begin
  alter table public.profesores add constraint profesores_avatar_chk check (avatar in ('selfie', 'cromo'));
exception when duplicate_object then null; end $$;

-- ── Lecturas (ahora incluyen avatar y encuadre; nunca las rutas de archivo) ──
drop function if exists public.profes_publicos();
create function public.profes_publicos()
returns table (id text, slot int, label text, name text, status text, silhouette int, frame int,
               house text, house_revealed boolean, confirmed_at timestamptz,
               avatar text, cromo_focus jsonb, tiene_selfie boolean, tiene_cromo boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.slot, p.label, p.name, p.status, p.silhouette, p.frame,
         case when p.house_revealed then p.house end, p.house_revealed, p.confirmed_at,
         p.avatar, p.cromo_focus, p.selfie_path is not null, p.cromo_path is not null
  from public.profesores p order by p.slot;
$$;

drop function if exists public.mi_perfil(text);
create function public.mi_perfil(p_codigo text)
returns table (id text, slot int, label text, name text, status text, silhouette int, frame int,
               house text, house_revealed boolean, confirmed_at timestamptz, hat_answer int,
               avatar text, cromo_focus jsonb, tiene_selfie boolean, tiene_cromo boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.slot, p.label, p.name, p.status, p.silhouette, p.frame,
         case when p.house_revealed then p.house end, p.house_revealed, p.confirmed_at, p.hat_answer,
         p.avatar, p.cromo_focus, p.selfie_path is not null, p.cromo_path is not null
  from public.profesores p where p.codigo = p_codigo;
$$;

-- ── El invitado elige si su imagen de perfil es la selfie o el cromo ────────
create or replace function public.elegir_avatar(p_codigo text, p_avatar text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_avatar not in ('selfie', 'cromo') then raise exception 'avatar_invalido'; end if;
  update public.profesores set avatar = p_avatar where codigo = p_codigo;
  if not found then raise exception 'codigo_invalido'; end if;
end $$;

revoke all on function public.profes_publicos() from public, anon, authenticated;
revoke all on function public.mi_perfil(text) from public, anon, authenticated;
revoke all on function public.elegir_avatar(text, text) from public, anon, authenticated;
grant execute on function public.profes_publicos() to anon, authenticated;
grant execute on function public.mi_perfil(text) to anon, authenticated;
grant execute on function public.elegir_avatar(text, text) to anon, authenticated;

-- ── Permisos para la función del servidor (llave secreta = rol service_role) ──
-- Hace falta porque el proyecto se creó sin "dar acceso automático a tablas nuevas".
grant select, update on public.profesores to service_role;
grant select on public.admins to service_role;
