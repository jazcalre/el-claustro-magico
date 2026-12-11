-- El Claustro Mágico · Etapa 2
-- Pegar completo en Supabase → SQL Editor → Run. Se puede volver a correr sin perder datos.
--
-- Seguridad:
--  * La tabla `profesores` NO es legible por el público. Solo la administradora (Supabase Auth + tabla `admins`).
--  * Los invitados leen una versión recortada con `profes_publicos()`: sin códigos, sin respuestas
--    y sin casas que todavía no se revelaron.
--  * Cada invitado solo puede modificar SU registro presentando su código personal (enlace / NFC).
--    Elegir el nombre de otra persona no alcanza.

-- ── Tablas ──────────────────────────────────────────────────────────────────
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.profesores (
  id text primary key,
  slot int not null unique,
  label text not null,
  name text not null default '',
  house text check (house in ('gryffindor', 'slytherin', 'ravenclaw', 'hufflepuff')),
  status text not null default 'pendiente' check (status in ('pendiente', 'confirmado', 'rechazado')),
  silhouette int not null default 0 check (silhouette between 0 and 8),
  frame int not null default 0 check (frame between 0 and 2),
  hat_answer int check (hat_answer between 0 and 3),
  house_revealed boolean not null default false,
  confirmed_at timestamptz,
  codigo text not null unique default replace(gen_random_uuid()::text, '-', ''),
  updated_at timestamptz not null default now()
);

alter table public.admins enable row level security;
alter table public.profesores enable row level security;

-- Nadie accede directo, salvo lo que se habilita abajo.
revoke all on public.admins from anon, authenticated;
revoke all on public.profesores from anon, authenticated;

-- ── ¿Es administradora? ─────────────────────────────────────────────────────
create or replace function public.es_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid());
$$;

-- La administradora lee y edita la tabla completa (incluye códigos y casas).
grant select, update on public.profesores to authenticated;
drop policy if exists "admin lee profesores" on public.profesores;
create policy "admin lee profesores" on public.profesores for select to authenticated using (public.es_admin());
drop policy if exists "admin edita profesores" on public.profesores;
create policy "admin edita profesores" on public.profesores for update to authenticated using (public.es_admin()) with check (public.es_admin());

create or replace function public.tocar_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists profesores_updated on public.profesores;
create trigger profesores_updated before update on public.profesores for each row execute function public.tocar_updated_at();

-- ── Lectura pública recortada ───────────────────────────────────────────────
create or replace function public.profes_publicos()
returns table (id text, slot int, label text, name text, status text, silhouette int, frame int,
               house text, house_revealed boolean, confirmed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.slot, p.label, p.name, p.status, p.silhouette, p.frame,
         case when p.house_revealed then p.house end, p.house_revealed, p.confirmed_at
  from public.profesores p order by p.slot;
$$;

-- ── Acciones del invitado (siempre con su código) ───────────────────────────
create or replace function public.mi_perfil(p_codigo text)
returns table (id text, slot int, label text, name text, status text, silhouette int, frame int,
               house text, house_revealed boolean, confirmed_at timestamptz, hat_answer int)
language sql stable security definer set search_path = '' as $$
  select p.id, p.slot, p.label, p.name, p.status, p.silhouette, p.frame,
         case when p.house_revealed then p.house end, p.house_revealed, p.confirmed_at, p.hat_answer
  from public.profesores p where p.codigo = p_codigo;
$$;

create or replace function public.confirmar_asistencia(p_codigo text, p_estado text)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.profesores;
begin
  if p_estado not in ('pendiente', 'confirmado', 'rechazado') then raise exception 'estado_invalido'; end if;
  select * into r from public.profesores where codigo = p_codigo for update;
  if not found then raise exception 'codigo_invalido'; end if;
  if r.house_revealed and p_estado <> 'confirmado' then raise exception 'ceremonia_hecha'; end if;
  update public.profesores
     set status = p_estado,
         confirmed_at = case when p_estado = 'confirmado' then coalesce(r.confirmed_at, now()) end
   where id = r.id;
end $$;

-- Guarda la respuesta (solo como dato) y revela la casa que asignó la administradora.
create or replace function public.responder_sombrero(p_codigo text, p_respuesta int)
returns text language plpgsql security definer set search_path = '' as $$
declare r public.profesores;
begin
  if p_respuesta is null or p_respuesta not between 0 and 3 then raise exception 'respuesta_invalida'; end if;
  select * into r from public.profesores where codigo = p_codigo for update;
  if not found then raise exception 'codigo_invalido'; end if;
  if r.status <> 'confirmado' then raise exception 'sin_confirmar'; end if;
  if r.house is null then raise exception 'casa_sin_asignar'; end if;
  if not r.house_revealed then
    update public.profesores set hat_answer = p_respuesta, house_revealed = true where id = r.id;
  end if;
  return r.house;
end $$;

-- ── Permisos de ejecución ───────────────────────────────────────────────────
revoke all on function public.es_admin() from public, anon, authenticated;
revoke all on function public.profes_publicos() from public, anon, authenticated;
revoke all on function public.mi_perfil(text) from public, anon, authenticated;
revoke all on function public.confirmar_asistencia(text, text) from public, anon, authenticated;
revoke all on function public.responder_sombrero(text, int) from public, anon, authenticated;
revoke all on function public.tocar_updated_at() from public, anon, authenticated;

grant execute on function public.es_admin() to authenticated;
grant execute on function public.profes_publicos() to anon, authenticated;
grant execute on function public.mi_perfil(text) to anon, authenticated;
grant execute on function public.confirmar_asistencia(text, text) to anon, authenticated;
grant execute on function public.responder_sombrero(text, int) to anon, authenticated;

-- ── Las nueve cátedras (nombres de ejemplo, casas SIN asignar) ──────────────
insert into public.profesores (id, slot, label, name, silhouette, frame) values
  ('p1', 0, 'Prof. Legislación Mágica',    'Valentina', 5, 0),
  ('p2', 1, 'Prof. Defensa Mágica',        'Tomás',     2, 1),
  ('p3', 2, 'Prof. Encantos Persuasivos',  'Camila',    3, 2),
  ('p4', 3, 'Prof. Runas Antiguas',        'Joaquín',   4, 0),
  ('p5', 4, 'Prof. Sanación Mágica',       'Lucía',     1, 1),
  ('p6', 5, 'Prof. Transformaciones',      'Martín',    8, 2),
  ('p7', 6, 'Prof. Artefactos Encantados', 'Sofía',     7, 0),
  ('p8', 7, 'Prof. Vuelo y Quidditch',     'Nicolás',   6, 1),
  ('p9', 8, 'Prof. Alquimia Dulce',        'Julieta',   0, 2)
on conflict (id) do nothing;
