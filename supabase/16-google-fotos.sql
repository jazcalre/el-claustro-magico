-- Google Fotos: registro de cada foto y video de las misiones y del Diario en el álbum «El Claustro Mágico».
-- Solo AGREGA una tabla, tres columnas a la conexión y un depósito privado: no modifica ni borra publicaciones, entregas, votos ni resultados.
-- Se puede correr más de una vez sin problema.

-- Una fila por archivo: la ruta es única, así que un mismo archivo nunca se registra dos veces.
create table if not exists public.google_fotos (
  id uuid primary key default gen_random_uuid(),
  ruta text not null unique,                                               -- depósito/ruta del archivo
  origen text not null check (origen in ('diario', 'mision', 'secreta')),
  tipo text not null check (tipo in ('image', 'video')),
  mime text,
  prof text,
  titulo text not null default '',                                         -- descripción que se ve en Google Fotos
  creada_at timestamptz not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'subiendo', 'subida', 'error', 'reservada', 'excluida', 'quitar')),
  google_id text,
  en_album boolean,                                                        -- lo que respondió Google la última vez que se leyó el álbum
  original boolean not null default false,                                 -- subió el archivo original y no la copia liviana de la web
  error text,
  intentos int not null default 0,
  tomada_at timestamptz,
  subida_at timestamptz
);

alter table public.google_conexion add column if not exists sync_hasta timestamptz;    -- una sola sincronización por vez
alter table public.google_conexion add column if not exists revisado_at timestamptz;   -- última lectura del álbum
alter table public.google_conexion add column if not exists sync_at timestamptz;       -- última sincronización terminada

alter table public.google_fotos enable row level security;
revoke all on public.google_fotos from anon, authenticated;
grant select, insert, update, delete on public.google_fotos to service_role;

-- Originales en espera de subir a Google Fotos. Cada uno se borra apenas entra al álbum. Privado, 50 MB por archivo.
insert into storage.buckets (id, name, public, file_size_limit)
  values ('originales', 'originales', false, 52428800) on conflict (id) do nothing;

-- Comprobación: una fila, con 0 archivos la primera vez.
select count(*) as archivos_registrados from public.google_fotos;
