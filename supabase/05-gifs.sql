-- El Claustro Mágico · Permitir GIF animados en el Diario, la Copa y los cromos
-- Pegar en Supabase → SQL Editor → Run. No borra nada: solo suma "image/gif" a los tipos permitidos.
update storage.buckets
set allowed_mime_types = array(select distinct unnest(allowed_mime_types || array['image/gif']))
where id in ('diario', 'copa', 'retratos');

select id, allowed_mime_types from storage.buckets where id in ('diario', 'copa', 'retratos');
